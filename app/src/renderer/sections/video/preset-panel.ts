/**
 * Presets of the video switcher on the chosen surface: keys choose one, whose
 * picture (in the proportions of the surface), name and layers are edited
 * below. A preset belongs to one surface and can be copied to another. Layers are dragged to move them in the stack, the
 * top one first. The layer chosen with "Place and adjust" has handles on the
 * picture and its values below. Changes are saved at once; what is on air
 * stays as it was sent.
 */

import { Key, Label, Panel, Stack, TextField, makeSortable } from '../../../shared/framework/ts/index.js';
import type { MediaItem } from '../../../shared/transport/engine-api.js';
import type { VideoSurface } from '../../../shared/video/surface.js';
import type { TimerState } from '../../../shared/video/show-timer.js';
import type { GoboContext } from '../../../shared/video/text-gobo.js';
import { MAX_VIDEO_PRESETS, normalizeVideoPreset, PRESET_NAME_MAX_LENGTH, type VideoPreset } from '../../../shared/video/video-preset.js';
import { EMPTY_LAYER, MAX_VIDEO_LAYERS, type LayerState, type ShowVideo, type VideoInput } from '../../../shared/video/video.js';
import { askChoice } from '../../dialogs/ask-choice.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { markEdit } from '../../show/edit-access.js';
import { engine, isRemote } from '../../transport/engine.js';
import { CompositionView } from '../../video/composition-view.js';
import { FULL_FRAME } from '../../../shared/video/layer-adjust.js';
import { LayerAdjustPanel } from './layer-adjust-panel.js';
import { LayerHandles } from './layer-handles.js';
import { LayerRow } from './layer-row.js';

// Time without changes before a change is saved: a drag is not sent at every step
const SAVE_DELAY_MS = 120;

export class PresetPanel extends Panel {
    private readonly keysRow = new Stack({ direction: 'row', gap: 8, wrap: true });
    private readonly editorHolder = new Stack({ gap: 8 });
    private readonly add: Key;
    private keys: Key[] = [];
    private editor: Stack | null = null;
    private preview: CompositionView | null = null;
    private video: ShowVideo | null = null;
    private surface: VideoSurface | null = null;
    private media: MediaItem[] = [];
    private inputs: VideoInput[] = [];
    private timerStates: Record<string, TimerState> = {};
    private context: GoboContext = { cue: '', song: '' };
    private selected: string | null = null;
    /** Layer with the handles, from the bottom; null for none */
    private placing: number | null = null;
    /** Preset as edited, ahead of the engine while its changes are saved */
    private draft: VideoPreset | null = null;
    /** What the editor was built from, to build it again only when it changes */
    private built = '';
    /** Change waiting to be saved, and saves not answered yet */
    private timer: number | null = null;
    private saving = 0;

    /**
     * @param gobos - The sources include the text gobos (a project with Gobo)
     * @param reduced - The Gobo section: only colors, gobos and timers as sources
     */
    constructor(private readonly gobos = true, private readonly reduced = false) {
        super({ title: t('video.presets'), classes: ['preset-panel'] });
        this.add = new Key({ label: t('video.addPreset'), icon: 'plus' });
        this.add.onPress(() => {
            if (this.surface !== null) {
                this.create({ name: t('video.presetDefault', { number: this.presets().length + 1 }), surface: this.surface.id, layers: [{ ...EMPTY_LAYER }] });
            }
        });
        markEdit(this.add);
        this.append(new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [this.keysRow, this.add] }), this.editorHolder);
        // A change still waiting is saved before leaving
        this.track(() => this.flush());
    }

    /** Presets of the chosen surface */
    private presets(): VideoPreset[] {
        return this.video?.presets.filter((preset) => preset.surface === this.surface?.id) ?? [];
    }

    /** @param surface - The surface whose presets are shown, null for none */
    show(video: ShowVideo, surface: VideoSurface | null, media: readonly MediaItem[], inputs: readonly VideoInput[], timerStates: Record<string, TimerState>, context: GoboContext): void {
        if (surface?.id !== this.surface?.id) {
            // Another surface has other presets
            this.flush();
            this.selected = null;
            this.placing = null;
            this.built = '';
        }
        this.video = video;
        this.surface = surface;
        const presets = this.presets();
        this.media = [...media];
        this.inputs = [...inputs];
        this.timerStates = timerStates;
        this.context = context;
        const chosen = presets.find((preset) => preset.id === this.selected) ?? presets[0] ?? null;
        this.selected = chosen?.id ?? null;
        this.keys.forEach((key) => key.destroy());
        this.keys = presets.map((preset) => {
            const key = new Key({ label: preset.name, state: preset.id === this.selected ? 'active' : 'normal' });
            key.onPress(() => {
                this.flush();
                this.selected = preset.id;
                this.placing = null;
                this.show(video, this.surface, this.media, this.inputs, this.timerStates, this.context);
            });
            return key;
        });
        this.keysRow.append(...this.keys);
        this.add.setDisabled(surface === null || video.presets.length >= MAX_VIDEO_PRESETS);
        // While changes are on their way the engine is behind the editor
        if ((this.timer !== null || this.saving > 0) && this.draft !== null && chosen?.id === this.draft.id) {
            return;
        }
        // The change just made here keeps the editor, with the focus where it is
        const signature = JSON.stringify([chosen, surface, video.surfaces.length, video.gobos, video.timers, this.media, this.inputs]);
        if (signature !== this.built) {
            this.built = signature;
            this.build(chosen);
        }
    }

    setTimerStates(states: Record<string, TimerState>): void {
        this.timerStates = states;
        this.preview?.setTimers(this.video?.timers ?? [], states);
    }

    private flush(): void {
        if (this.timer === null) {
            return;
        }
        window.clearTimeout(this.timer);
        this.timer = null;
        if (this.draft !== null) {
            this.saving++;
            void engine().request('video.savePreset', { preset: this.draft }).catch(showError).finally(() => this.saving--);
        }
    }

    private create(preset: Omit<VideoPreset, 'id'>): void {
        this.flush();
        const id = crypto.randomUUID();
        this.selected = id;
        void engine().request('video.savePreset', { preset: { ...preset, id } }).catch(showError);
    }

    private save(change: Partial<VideoPreset>): void {
        if (this.draft === null || this.video === null) {
            return;
        }
        // As the engine will keep it, so that coming back it is the same
        const preset = normalizeVideoPreset({ ...this.draft, ...change }) as VideoPreset;
        this.draft = preset;
        // Built from what it will be: coming back from the engine it is the same
        this.built = JSON.stringify([preset, this.surface, this.video.surfaces.length, this.video.gobos, this.video.timers, this.media, this.inputs]);
        this.preview?.show(preset.layers, 0);
        if (this.timer !== null) {
            window.clearTimeout(this.timer);
        }
        this.timer = window.setTimeout(() => this.flush(), SAVE_DELAY_MS);
    }

    private build(preset: VideoPreset | null): void {
        this.editor?.destroy();
        this.editor = null;
        this.preview = null;
        this.draft = preset === null ? null : structuredClone(preset);
        const video = this.video;
        if (preset === null || video === null) {
            this.editor = new Stack({ children: [new Label({ text: t('video.noPresets'), size: 'small', tone: 'secondary' })] });
            this.editorHolder.append(this.editor);
            return;
        }
        const preview = new CompositionView(['gobo-panel__preview'], isRemote());
        preview.element.style.setProperty('--output-ratio', `${this.surface?.width ?? 16} / ${this.surface?.height ?? 9}`);
        preview.setGobos(video.gobos, this.context);
        preview.setTimers(video.timers, this.timerStates);
        preview.show(preset.layers, 0);
        this.preview = preview;

        const layers = (): LayerState[] => this.draft?.layers ?? preset.layers;
        const rebuild = (next: LayerState[]): void => {
            this.save({ layers: next });
            this.build(this.draft);
        };
        const replace = (index: number, changed: LayerState): void => this.save({ layers: layers().map((item, at) => at === index ? changed : item) });
        const rows = preset.layers.map((layer, index) => new LayerRow(index, layer, this.media, this.inputs, this.gobos ? video.gobos : [], video.timers,
            (changed) => replace(index, changed), this.reduced));

        // Handles on the picture and values below for the chosen layer
        const handles = new LayerHandles();
        const placed = this.placing !== null && this.placing < preset.layers.length ? this.placing : null;
        let adjust: LayerAdjustPanel | null = null;
        if (placed !== null) {
            adjust = new LayerAdjustPanel(preset.layers[placed], (changed) => {
                rows[placed].setPlacing(changed);
                handles.show(changed.frame ?? FULL_FRAME);
                replace(placed, changed);
            });
            handles.onChange((frame) => adjust?.setFrame(frame));
        }
        handles.show(adjust === null ? null : adjust.frame);
        rows.forEach((row, index) => {
            row.place.setState(index === placed ? 'active' : 'normal');
            row.place.onPress(() => {
                this.placing = index === placed ? null : index;
                this.build(this.draft);
            });
        });
        // Top layer first, as they are stacked
        const list = new Stack({ children: [...rows].reverse() });
        makeSortable({
            container: list.element,
            items: () => [...rows].reverse().map((row) => row.element),
            onDrop: ({ from, to }) => {
                // The list shows the top layer first
                const next = [...layers()].reverse();
                const [moved] = next.splice(from, 1);
                next.splice(to, 0, moved);
                rebuild(next.reverse());
            }
        });

        const name = new TextField({ label: t('video.presetName'), value: preset.name, maxLength: PRESET_NAME_MAX_LENGTH });
        name.onChange((value) => this.save({ name: value.trim() || preset.name }));
        const addLayer = new Key({ label: t('video.addLayer'), icon: 'plus' });
        addLayer.setDisabled(preset.layers.length >= MAX_VIDEO_LAYERS);
        addLayer.onPress(() => rebuild([...layers(), { ...EMPTY_LAYER }]));
        const removeLayer = new Key({ label: t('video.removeLayer'), icon: 'trash-2' });
        removeLayer.setDisabled(preset.layers.length <= 1);
        removeLayer.onPress(() => rebuild(layers().slice(0, -1)));
        const duplicate = new Key({ label: t('video.duplicatePreset') });
        duplicate.onPress(() => this.create({ name: this.draft?.name ?? preset.name, surface: preset.surface, layers: structuredClone(layers()) }));
        // A copy on another surface keeps the layers, placed by the proportions of the picture
        const others = video.surfaces.filter((item) => item.id !== preset.surface);
        const copy = new Key({ label: t('video.copyPreset') });
        copy.setDisabled(others.length === 0);
        copy.onPress(() => void askChoice(t('video.copyPresetTitle'), t('video.copyPresetMessage', { name: preset.name }), [
            { id: 'cancel', label: t('common.cancel') },
            ...others.map((item) => ({ id: item.id, label: item.name }))
        ]).then((answer) => {
            const target = others.find((item) => item.id === answer);
            if (target !== undefined) {
                this.flush();
                void engine().request('video.savePreset', { preset: { id: crypto.randomUUID(), name: this.draft?.name ?? preset.name, surface: target.id, layers: structuredClone(layers()) } }).catch(showError);
            }
        }));
        const remove = new Key({ label: t('common.delete'), icon: 'trash-2', armed: true });
        remove.onPress(() => void askChoice(t('video.deletePresetTitle'), t('video.deletePresetConfirm', { name: preset.name }), [
            { id: 'cancel', label: t('common.cancel') },
            { id: 'delete', label: t('common.delete'), destructive: true, primary: true }
        ]).then((answer) => {
            if (answer === 'delete') {
                // A change waiting would bring the preset back
                if (this.timer !== null) {
                    window.clearTimeout(this.timer);
                    this.timer = null;
                }
                this.selected = null;
                void engine().request('video.deletePreset', { id: preset.id }).catch(showError);
            }
        }));

        const picture = new Stack({ classes: ['preset-panel__picture'], children: [preview, handles] });
        picture.element.style.setProperty('--output-number', String(this.surface === null ? 16 / 9 : this.surface.width / this.surface.height));
        markEdit(handles);

        this.editor = new Stack({
            direction: 'row',
            gap: 12,
            align: 'start',
            classes: ['gobo-panel__editor'],
            children: [
                new Stack({ gap: 8, classes: ['gobo-panel__side'], children: [picture, new Label({ text: t('video.presetHint'), size: 'small', tone: 'secondary' })] }),
                new Stack({
                    gap: 8,
                    classes: ['gobo-panel__fields'],
                    children: [name, list, ...(adjust === null ? [] : [adjust]), new Stack({ direction: 'row', gap: 8, wrap: true, children: [addLayer, removeLayer, duplicate, copy, remove] })]
                })
            ]
        });
        markEdit(...this.editor.element.querySelectorAll<HTMLElement>('.gobo-panel__fields'));
        this.editorHolder.append(this.editor);
    }
}
