/**
 * Open show: it is the only source of truth for the show data. It handles
 * creating, opening, saving, save as, closing and the periodic
 * recovery copy of unsaved changes.
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { environment } from '../platform/environment';
import { emptyHardwareMap, mapAudio, mapMixers, mapTimelines, mapVideo, type HardwareMap } from '../../shared/hardware/hardware-map';
import { readHardwareMap, writeHardwareMap } from '../hardware/hardware-map-store';
import type { ProjectContext } from '../../shared/show/contexts';
import { SHOW_FOLDER_EXTENSION, type ShowDocument } from '../../shared/show/show-document';
import type { ShowAudio } from '../../shared/audio/audio';
import type { ShowMemories } from '../../shared/console/memories';
import type { ShowEfx } from '../../shared/efx/efx';
import type { ShowGrid } from '../../shared/grid/grid';
import type { ShowTimelines } from '../../shared/timeline/timeline';
import type { ShowVideo } from '../../shared/video/video';
import type { ShowMixers } from '../../shared/mixers/mixers';
import type { ShowDirection } from '../../shared/direction/direction-clients';
import type { ShowRedundancy } from '../../shared/redundancy/redundancy';
import type { ShowMidi } from '../../shared/midi/midi';
import type { ShowOsc } from '../../shared/osc/osc';
import type { ShowHid } from '../../shared/hid/hid';
import type { ShowStage } from '../../shared/stage/stage';
import type { ShowOutput } from '../../shared/output/output-config';
import type { ShowPatch } from '../../shared/patch/patch';
import type { ShowOperator } from '../../shared/show/operators';
import { normalizeShowSettings, type ShowSettings } from '../../shared/show/show-settings';
import type { OpenShowResult, ShowSummary } from '../../shared/transport/engine-api';
import { copyFolder } from '../storage/copy-folder';
import { toFileName, uniquePath } from '../storage/file-names';
import { EngineError } from '../transport/engine-error';
import * as showFiles from './show-files';

// Interval of the recovery copy
const AUTOSAVE_INTERVAL_MS = 2 * 60 * 1000;

interface OpenShow {
    folder: string;
    document: ShowDocument;
    dirty: boolean;
}

/** Function called at every change of the open show */
export type ShowChangeListener = (show: ShowSummary | null) => void;

/** Result of opening a show, before the check of the missing resources */
export type SessionOpenResult = Omit<OpenShowResult, 'missingFixtures'>;

/** Part of the show content that changed; "all" when the show is opened, closed or recovered */
export type ContentPart = 'patch' | 'output' | 'memories' | 'grid' | 'efx' | 'audio' | 'video' | 'mixers' | 'direction' | 'redundancy' | 'midi' | 'osc' | 'hid' | 'timelines' | 'operators' | 'stage' | 'contexts' | 'all';

/** Function called when a part of the show content may have changed */
export type ContentChangeListener = (part: ContentPart) => void;

export class ShowSession {
    private current: OpenShow | null = null;
    private readonly listener: ShowChangeListener;
    private autosaveTimer: NodeJS.Timeout | null = null;
    private readonly contentListeners: ContentChangeListener[] = [];

    private map: HardwareMap | null = null;
    private merged = new WeakMap<object, object>();

    constructor(listener: ShowChangeListener) {
        this.listener = listener;
    }

    /**
     * Registers a listener for the changes of the show content (patch, output).
     */
    private readonly savedListeners: Array<() => void> = [];

    onContentChange(listener: ContentChangeListener): void {
        this.contentListeners.push(listener);
    }

    /** Open show, or null */
    summary(): ShowSummary | null {
        if (this.current === null) {
            return null;
        }
        return {
            id: this.current.document.id,
            name: this.current.document.name,
            folder: this.current.folder,
            modifiedAt: this.current.document.modifiedAt,
            contexts: [...this.current.document.contexts],
            dirty: this.current.dirty
        };
    }

    /** There are unsaved changes */
    get dirty(): boolean {
        return this.current?.dirty === true;
    }

    /**
     * Creates a show by copying a template and opens it.
     * @param templateFolder - Template folder
     * @param exclude - Template entries not to copy (for example template.json)
     * @param operator - First operator of the show: the operators of a template never pass to a new show
     * @param contexts - What the project covers
     */
    create(name: string, parentFolder: string, templateFolder: string, exclude: readonly string[], operator: ShowOperator | null, contexts: ProjectContext[] | null): SessionOpenResult {
        this.requireClosedOrSaved();
        fs.mkdirSync(parentFolder, { recursive: true });
        const folder = uniquePath(parentFolder, toFileName(name), SHOW_FOLDER_EXTENSION);

        copyFolder(templateFolder, folder, [...showFiles.TRANSIENT_ENTRIES, ...exclude]);
        const now = new Date().toISOString();
        const template = showFiles.readShow(folder);
        const document: ShowDocument = {
            ...template,
            // A template that keeps its identity gives its id, contexts and operators to the project
            ...(operator === null || contexts === null ? {} : { id: randomUUID(), contexts, operators: [operator] }),
            name: name.trim(),
            createdAt: now,
            modifiedAt: now,
            createdWith: environment().version
        };
        showFiles.writeShow(folder, document, false);

        return this.open(folder);
    }

    /**
     * Opens the show of a folder.
     */
    open(folder: string): SessionOpenResult {
        this.requireClosedOrSaved();
        const document = showFiles.readShow(folder);
        const recoveryAvailable = showFiles.hasNewerAutosave(folder);

        this.closeQuietly();
        this.current = { folder, document, dirty: false };
        this.map = readHardwareMap(document.id);
        this.merged = new WeakMap();
        this.startAutosave();
        this.notify();
        this.notifyContent('all');

        return { show: this.requireSummary(), recoveryAvailable };
    }

    /**
     * Saves the open show.
     */
    save(): ShowSummary {
        const show = this.requireOpen();
        show.document = { ...show.document, modifiedAt: new Date().toISOString() };
        showFiles.writeShow(show.folder, show.document);
        showFiles.removeAutosave(show.folder);
        show.dirty = false;
        this.notify();
        this.savedListeners.forEach((listener) => listener());
        return this.requireSummary();
    }

    /** Tells every time the show is saved */
    onSaved(listener: () => void): void {
        this.savedListeners.push(listener);
    }

    /**
     * Saves the open show as a new show, with a new name and identifier,
     * and opens the copy.
     */
    saveAs(name: string, parentFolder: string): ShowSummary {
        const show = this.requireOpen();
        fs.mkdirSync(parentFolder, { recursive: true });
        const folder = uniquePath(parentFolder, toFileName(name), SHOW_FOLDER_EXTENSION);

        copyFolder(show.folder, folder, showFiles.TRANSIENT_ENTRIES);
        const now = new Date().toISOString();
        const document: ShowDocument = { ...show.document, id: randomUUID(), name: name.trim(), createdAt: now, modifiedAt: now };
        showFiles.writeShow(folder, document, false);

        this.current = { folder, document, dirty: false };
        this.notify();
        return this.requireSummary();
    }

    /**
     * Renames the open show; the change must be saved.
     */
    rename(name: string): ShowSummary {
        const show = this.requireOpen();
        const trimmed = name.trim();
        if (trimmed === '') {
            throw new EngineError('invalid-name', 'Empty name');
        }
        show.document = { ...show.document, name: trimmed };
        show.dirty = true;
        this.notify();
        return this.requireSummary();
    }

    /**
     * Changes what the project covers; the data of a context taken away stays.
     */
    setContexts(contexts: ProjectContext[]): ShowSummary {
        const show = this.requireOpen();
        if (JSON.stringify(contexts) !== JSON.stringify(show.document.contexts)) {
            show.document = { ...show.document, contexts };
            show.dirty = true;
            this.notify();
            this.notifyContent('contexts');
        }
        return this.requireSummary();
    }

    /** Tells whether the open project covers a context */
    covers(context: ProjectContext): boolean {
        return this.current?.document.contexts.includes(context) === true;
    }

    /** The open project drives video outputs: Video, or Gobo (text on simple screens) */
    coversVideo(): boolean {
        return this.covers('video') || this.covers('gobo');
    }

    /**
     * Folder of the open show.
     * @throws EngineError "no-show"
     */
    folder(): string {
        return this.requireOpen().folder;
    }

    /**
     * Settings of the open show.
     */
    settings(): ShowSettings {
        return this.requireOpen().document.settings;
    }

    /**
     * Changes the settings of the open show; the change must be saved.
     * Invalid values are corrected.
     */
    updateSettings(changes: Partial<ShowSettings>): ShowSettings {
        const show = this.requireOpen();
        const next = normalizeShowSettings({ ...show.document.settings, ...changes });
        if (JSON.stringify(next) !== JSON.stringify(show.document.settings)) {
            show.document = { ...show.document, settings: next };
            show.dirty = true;
            this.notify();
        }
        return next;
    }

    /**
     * Patch of the open show.
     */
    patch(): ShowPatch {
        return this.requireOpen().document.patch;
    }

    /**
     * Replaces the patch of the open show; the change must be saved.
     */
    setPatch(patch: ShowPatch): void {
        const show = this.requireOpen();
        if (patch === show.document.patch) {
            return;
        }
        show.document = { ...show.document, patch };
        show.dirty = true;
        this.notify();
        this.notifyContent('patch');
    }

    /**
     * Output configuration of the open show.
     */
    output(): ShowOutput {
        return this.requireOpen().document.output;
    }

    /**
     * Replaces the output configuration of the open show; the change must be saved.
     */
    setOutput(output: ShowOutput): void {
        const show = this.requireOpen();
        if (JSON.stringify(output) === JSON.stringify(show.document.output)) {
            return;
        }
        show.document = { ...show.document, output };
        show.dirty = true;
        this.notify();
        this.notifyContent('output');
    }

    /**
     * Scenes and chasers of the open show.
     */
    memories(): ShowMemories {
        return this.requireOpen().document.memories;
    }

    /**
     * Replaces the scenes and chasers of the open show; the change must be saved.
     */
    setMemories(memories: ShowMemories): void {
        const show = this.requireOpen();
        if (memories === show.document.memories) {
            return;
        }
        show.document = { ...show.document, memories };
        show.dirty = true;
        this.notify();
        this.notifyContent('memories');
    }

    /**
     * Audio player and playlist of the open show, with the devices of this computer.
     */
    audio(): ShowAudio {
        return this.mapped(this.requireOpen().document.audio, mapAudio);
    }

    /**
     * Replaces the audio player and playlist; the change must be saved.
     */
    setAudio(audio: ShowAudio): void {
        const show = this.requireOpen();
        if (JSON.stringify(audio) === JSON.stringify(this.audio())) {
            return;
        }
        show.document = { ...show.document, audio };
        show.dirty = true;
        this.notify();
        this.notifyContent('audio');
    }

    /**
     * Video outputs of the open show.
     */
    video(): ShowVideo {
        return this.mapped(this.requireOpen().document.video, mapVideo);
    }

    /**
     * Replaces the video outputs; the change must be saved.
     */
    setVideo(video: ShowVideo): void {
        const show = this.requireOpen();
        if (JSON.stringify(video) === JSON.stringify(this.video())) {
            return;
        }
        show.document = { ...show.document, video };
        show.dirty = true;
        this.notify();
        this.notifyContent('video');
    }

    /**
     * External mixers of the open show.
     */
    mixers(): ShowMixers {
        return this.mapped(this.requireOpen().document.mixers, mapMixers);
    }

    /**
     * Replaces the mixers; the change must be saved.
     */
    setMixers(mixers: ShowMixers): void {
        const show = this.requireOpen();
        if (JSON.stringify(mixers) === JSON.stringify(this.mixers())) {
            return;
        }
        show.document = { ...show.document, mixers };
        show.dirty = true;
        this.notify();
        this.notifyContent('mixers');
    }

    /**
     * Projects the open show directs (a Direction).
     */
    direction(): ShowDirection {
        return this.requireOpen().document.direction;
    }

    /**
     * Replaces the directed projects; the change must be saved.
     */
    setDirection(direction: ShowDirection): void {
        const show = this.requireOpen();
        if (JSON.stringify(direction) === JSON.stringify(this.direction())) {
            return;
        }
        show.document = { ...show.document, direction };
        show.dirty = true;
        this.notify();
        this.notifyContent('direction');
    }

    /** The client the open show is a redundancy of */
    redundancy(): ShowRedundancy {
        return this.requireOpen().document.redundancy;
    }

    /** Replaces the client the show is a redundancy of; the change must be saved */
    setRedundancy(redundancy: ShowRedundancy): void {
        const show = this.requireOpen();
        if (JSON.stringify(redundancy) === JSON.stringify(this.redundancy())) {
            return;
        }
        show.document = { ...show.document, redundancy };
        show.dirty = true;
        this.notify();
        this.notifyContent('redundancy');
    }

    /**
     * MIDI mappings of the open show.
     */
    midi(): ShowMidi {
        return this.requireOpen().document.midi;
    }

    /**
     * Replaces the MIDI mappings; the change must be saved.
     */
    setMidi(midi: ShowMidi): void {
        const show = this.requireOpen();
        if (JSON.stringify(midi) === JSON.stringify(show.document.midi)) {
            return;
        }
        show.document = { ...show.document, midi };
        show.dirty = true;
        this.notify();
        this.notifyContent('midi');
    }

    /**
     * OSC surfaces and mappings of the open show.
     */
    osc(): ShowOsc {
        return this.requireOpen().document.osc;
    }

    /**
     * Replaces the OSC surfaces and mappings; the change must be saved.
     */
    setOsc(osc: ShowOsc): void {
        const show = this.requireOpen();
        if (JSON.stringify(osc) === JSON.stringify(show.document.osc)) {
            return;
        }
        show.document = { ...show.document, osc };
        show.dirty = true;
        this.notify();
        this.notifyContent('osc');
    }

    /**
     * Mappings of the keys of devices of keys in the open show.
     */
    hid(): ShowHid {
        return this.requireOpen().document.hid;
    }

    /**
     * Replaces the mappings of the keys; the change must be saved.
     */
    setHid(hid: ShowHid): void {
        const show = this.requireOpen();
        if (JSON.stringify(hid) === JSON.stringify(show.document.hid)) {
            return;
        }
        show.document = { ...show.document, hid };
        show.dirty = true;
        this.notify();
        this.notifyContent('hid');
    }

    /**
     * Timelines of the open show.
     */
    timelines(): ShowTimelines {
        return this.mapped(this.requireOpen().document.timelines, mapTimelines);
    }

    /** Hardware map of the open show on this computer, empty without one */
    hardwareMap(): HardwareMap {
        return this.map ?? emptyHardwareMap();
    }

    /** The open show has a hardware map on this computer */
    get hasHardwareMap(): boolean {
        return this.map !== null;
    }

    /**
     * Sets the hardware map of the open show on this computer and saves it;
     * the show itself does not change.
     */
    setHardwareMap(map: HardwareMap): void {
        const show = this.requireOpen();
        writeHardwareMap(show.document.id, map);
        this.map = map;
        this.merged = new WeakMap();
        for (const part of ['output', 'video', 'audio', 'mixers', 'timelines'] as const) {
            this.notifyContent(part);
        }
    }

    /** A part of the show with this computer's map over it, computed once for each version */
    private mapped<T extends object>(part: T, apply: (part: T, map: HardwareMap) => T): T {
        if (this.map === null) {
            return part;
        }
        let result = this.merged.get(part) as T | undefined;
        if (result === undefined) {
            result = apply(part, this.map);
            this.merged.set(part, result);
        }
        return result;
    }

    /**
     * Replaces the timelines of the open show; the change must be saved.
     */
    setTimelines(timelines: ShowTimelines): void {
        const show = this.requireOpen();
        show.document = { ...show.document, timelines };
        show.dirty = true;
        this.notify();
        this.notifyContent('timelines');
    }

    /**
     * Folder and content of the open show.
     */
    snapshot(): { folder: string; document: ShowDocument } {
        const show = this.requireOpen();
        return { folder: show.folder, document: show.document };
    }

    /**
     * Operators of the open show, or an empty list without a show.
     */
    operators(): ShowOperator[] {
        return this.current?.document.operators ?? [];
    }

    /**
     * Replaces the operators of the open show; the change must be saved.
     */
    setOperators(operators: ShowOperator[]): void {
        const show = this.requireOpen();
        show.document = { ...show.document, operators };
        show.dirty = true;
        this.notify();
        this.notifyContent('operators');
    }

    /** Movement effects of the open show */
    efx(): ShowEfx {
        return this.requireOpen().document.efx;
    }

    /** Replaces the movement effects; the change must be saved */
    setEfx(efx: ShowEfx): void {
        const show = this.requireOpen();
        if (JSON.stringify(efx) === JSON.stringify(show.document.efx)) {
            return;
        }
        show.document = { ...show.document, efx };
        show.dirty = true;
        this.notify();
        this.notifyContent('efx');
    }

    /**
     * Pages of the virtual console of the open show.
     */
    grid(): ShowGrid {
        return this.requireOpen().document.grid;
    }

    /**
     * Replaces the pages of the virtual console; the change must be saved.
     */
    setGrid(grid: ShowGrid): void {
        const show = this.requireOpen();
        if (JSON.stringify(grid) === JSON.stringify(show.document.grid)) {
            return;
        }
        show.document = { ...show.document, grid };
        show.dirty = true;
        this.notify();
        this.notifyContent('grid');
    }

    /**
     * Layout of the 3D stage of the open show.
     */
    stage(): ShowStage {
        return this.requireOpen().document.stage;
    }

    /**
     * Replaces the layout of the 3D stage; the change must be saved.
     */
    setStage(stage: ShowStage): void {
        const show = this.requireOpen();
        if (JSON.stringify(stage) === JSON.stringify(show.document.stage)) {
            return;
        }
        show.document = { ...show.document, stage };
        show.dirty = true;
        this.notify();
        this.notifyContent('stage');
    }

    /**
     * Loads the recovery copy in place of the saved data.
     */
    recover(): ShowSummary {
        const show = this.requireOpen();
        show.document = showFiles.readAutosave(show.folder);
        show.dirty = true;
        this.notify();
        this.notifyContent('all');
        return this.requireSummary();
    }

    /**
     * Deletes the recovery copy.
     */
    discardRecovery(): void {
        showFiles.removeAutosave(this.requireOpen().folder);
    }

    /**
     * Closes the show. With unsaved changes discard is required, otherwise an error is thrown.
     */
    close(discard: boolean): void {
        if (this.current === null) {
            return;
        }
        if (this.current.dirty && !discard) {
            throw new EngineError('unsaved-changes', 'The show has unsaved changes');
        }
        showFiles.removeAutosave(this.current.folder);
        this.closeQuietly();
        this.notify();
        this.notifyContent('all');
    }

    /**
     * Stops the recovery copy, for example when the application quits.
     */
    dispose(): void {
        this.stopAutosave();
    }

    private closeQuietly(): void {
        this.stopAutosave();
        this.current = null;
        this.map = null;
        this.merged = new WeakMap();
    }

    private startAutosave(): void {
        this.stopAutosave();
        this.autosaveTimer = setInterval(() => this.autosave(), AUTOSAVE_INTERVAL_MS);
    }

    private stopAutosave(): void {
        if (this.autosaveTimer !== null) {
            clearInterval(this.autosaveTimer);
            this.autosaveTimer = null;
        }
    }

    /**
     * Writes the recovery copy if there are unsaved changes.
     */
    autosave(): void {
        if (this.current === null || !this.current.dirty) {
            return;
        }
        try {
            showFiles.writeAutosave(this.current.folder, this.current.document);
        } catch (error) {
            console.error('Recovery copy failed', error);
        }
    }

    /**
     * Prevents replacing a show with unsaved changes.
     */
    private requireClosedOrSaved(): void {
        if (this.current?.dirty === true) {
            throw new EngineError('unsaved-changes', 'The open show has unsaved changes');
        }
    }

    private requireOpen(): OpenShow {
        if (this.current === null) {
            throw new EngineError('no-show', 'No show open');
        }
        return this.current;
    }

    private requireSummary(): ShowSummary {
        const summary = this.summary();
        if (summary === null) {
            throw new EngineError('no-show', 'No show open');
        }
        return summary;
    }

    private notify(): void {
        this.listener(this.summary());
    }

    private notifyContent(part: ContentPart): void {
        for (const listener of this.contentListeners) {
            listener(part);
        }
    }
}
