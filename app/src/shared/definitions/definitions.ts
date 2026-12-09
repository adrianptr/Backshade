/**
 * Definitions of a project (decided by the human on 2026-11-29): what the
 * Direction needs to know to program the timeline of a client, and nothing
 * more: the scenes, chasers, cues and groups of the lights, the playlist items
 * with their lengths and the scenes of the mixers, the surfaces, outputs,
 * presets and timers of the video, the text gobos. No levels, layers or
 * media. One format for all the clients, built from the project when asked
 * (never stored): given live to the associated Direction and exported to a
 * file of BSON with an extension of its own, to program offline. A
 * definition belongs to its project by the unique identifier of the project.
 */

import type { MixerModel } from '../mixers/mixers.js';
import type { ShowDocument } from '../show/show-document.js';
import { listContexts, type ProjectContext } from '../show/contexts.js';
import { MIXER_PROFILES } from '../mixers/mixers.js';
import { TIMER_MODES, type TimerMode } from '../video/show-timer.js';
import { OUTPUT_KINDS, type OutputKind } from '../video/video.js';

/** Format version of the definitions */
export const DEFINITIONS_FORMAT_VERSION = 1;

/** Extension of a file of definitions, without the dot */
export const DEFINITIONS_EXTENSION = 'bdefs';

export interface SceneDefinition {
    id: string;
    slot: number;
    name: string;
    fadeIn: number;
    fadeOut: number;
}

export interface ChaserDefinition {
    id: string;
    slot: number;
    name: string;
    steps: number;
    bpm: number;
}

export interface EfxDefinition {
    id: string;
    slot: number;
    name: string;
}

export interface CueDefinition {
    id: string;
    number: number;
    scene: string;
    note: string;
}

export interface GroupDefinition {
    id: string;
    number: number;
    name: string;
}

export interface LightsDefinitions {
    scenes: SceneDefinition[];
    chasers: ChaserDefinition[];
    efx: EfxDefinition[];
    cues: CueDefinition[];
    groups: GroupDefinition[];
}

export interface AudioItemDefinition {
    id: string;
    name: string;
    /** File name, to recognize the item */
    file: string;
    /** What the item plays, in seconds: from its start to its end or the end of the file; null while the file is not measured */
    duration: number | null;
    loop: boolean;
}

export interface MixerDefinition {
    id: string;
    name: string;
    model: MixerModel;
    /** Numbers of its scenes */
    first: number;
    last: number;
}

export interface AudioDefinitions {
    items: AudioItemDefinition[];
    mixers: MixerDefinition[];
}

export interface SurfaceDefinition {
    id: string;
    name: string;
    /** Centimetres */
    width: number;
    height: number;
}

export interface OutputDefinition {
    id: string;
    name: string;
    kind: OutputKind;
    surface: string;
}

export interface PresetDefinition {
    id: string;
    name: string;
    surface: string;
}

export interface TimerDefinition {
    id: string;
    name: string;
    mode: TimerMode;
}

export interface VideoDefinitions {
    surfaces: SurfaceDefinition[];
    outputs: OutputDefinition[];
    presets: PresetDefinition[];
    timers: TimerDefinition[];
    /** Text gobos, in projects with Gobo */
    gobos: Array<{ id: string; name: string }>;
}

export interface ProjectDefinitions {
    formatVersion: number;
    /** Unique identifier of the project, name and contexts */
    project: { id: string; name: string; contexts: ProjectContext[] };
    /** The parts of the contexts of the project */
    lights?: LightsDefinitions;
    audio?: AudioDefinitions;
    video?: VideoDefinitions;
}

/** What an audio item plays, in seconds */
function itemDuration(item: { start: number; end: number | null; length: number | null }): number | null {
    const end = item.end ?? item.length;
    return end === null ? null : Math.max(0, Math.round((end - item.start) * 1000) / 1000);
}

/**
 * Builds the definitions from the project: only the parts of its contexts.
 */
export function buildDefinitions(document: ShowDocument): ProjectDefinitions {
    const contexts = document.contexts;
    const result: ProjectDefinitions = { formatVersion: DEFINITIONS_FORMAT_VERSION, project: { id: document.id, name: document.name, contexts: [...contexts] } };
    if (contexts.includes('lights')) {
        result.lights = {
            scenes: document.memories.scenes.map((scene) => ({ id: scene.id, slot: scene.slot, name: scene.name, fadeIn: scene.fadeIn, fadeOut: scene.fadeOut })),
            chasers: document.memories.chasers.map((chaser) => ({ id: chaser.id, slot: chaser.slot, name: chaser.name, steps: chaser.steps.length, bpm: chaser.bpm })),
            efx: document.efx.efx.map((item) => ({ id: item.id, slot: item.slot, name: item.name })),
            cues: document.memories.cues.map((cue) => ({ id: cue.id, number: cue.number, scene: cue.scene, note: cue.note })),
            groups: document.patch.groups.map((group) => ({ id: group.id, number: group.number, name: group.name }))
        };
    }
    if (contexts.includes('audio')) {
        result.audio = {
            items: document.audio.items.map((item) => ({ id: item.id, name: item.name, file: item.file.split('/').pop() ?? item.file, duration: itemDuration(item), loop: item.loop })),
            mixers: document.mixers.mixers.map((mixer) => ({ id: mixer.id, name: mixer.name, model: mixer.model, first: MIXER_PROFILES[mixer.model].first, last: MIXER_PROFILES[mixer.model].last }))
        };
    }
    if (contexts.includes('video') || contexts.includes('gobo')) {
        const gobo = contexts.includes('gobo');
        // Gobo: the screens, the presets on them and the text gobos
        const surfaces = document.video.surfaces.filter((surface) => contexts.includes('video') || (gobo && surface.simple !== undefined));
        const ids = new Set(surfaces.map((surface) => surface.id));
        result.video = {
            surfaces: surfaces.map((surface) => ({ id: surface.id, name: surface.name, width: surface.width, height: surface.height })),
            outputs: document.video.outputs.filter((output) => ids.has(output.surface)).map((output) => ({ id: output.id, name: output.name, kind: output.kind, surface: output.surface })),
            presets: document.video.presets.filter((preset) => ids.has(preset.surface)).map((preset) => ({ id: preset.id, name: preset.name, surface: preset.surface })),
            timers: document.video.timers.map((timer) => ({ id: timer.id, name: timer.name, mode: timer.mode })),
            gobos: gobo ? document.video.gobos.map((item) => ({ id: item.id, name: item.name })) : []
        };
    }
    return result;
}

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
const list = (value: unknown): Array<Record<string, unknown>> => Array.isArray(value) ? value.map(record) : [];
const text = (value: unknown, max = 200): string => typeof value === 'string' ? value.slice(0, max) : '';
const number = (value: unknown, fallback = 0): number => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const id = (value: unknown): string => text(value, 100);

/**
 * Reads definitions from a file or from the network: what is not valid is
 * dropped. Null when it is not definitions, or of a newer format.
 */
export function normalizeDefinitions(value: unknown): ProjectDefinitions | null {
    const input = record(value);
    const project = record(input.project);
    if (typeof input.formatVersion !== 'number' || input.formatVersion > DEFINITIONS_FORMAT_VERSION || id(project.id) === '') {
        return null;
    }
    const known = (items: Array<Record<string, unknown>>): Array<Record<string, unknown>> => items.filter((item) => id(item.id) !== '');
    const result: ProjectDefinitions = {
        formatVersion: DEFINITIONS_FORMAT_VERSION,
        project: { id: id(project.id), name: text(project.name, 100), contexts: listContexts(project.contexts) }
    };
    if (input.lights !== undefined) {
        const lights = record(input.lights);
        result.lights = {
            scenes: known(list(lights.scenes)).map((item) => ({ id: id(item.id), slot: number(item.slot), name: text(item.name, 60), fadeIn: number(item.fadeIn), fadeOut: number(item.fadeOut) })),
            chasers: known(list(lights.chasers)).map((item) => ({ id: id(item.id), slot: number(item.slot), name: text(item.name, 60), steps: number(item.steps), bpm: number(item.bpm, 120) })),
            efx: known(list(lights.efx)).map((item) => ({ id: id(item.id), slot: number(item.slot), name: text(item.name, 60) })),
            cues: known(list(lights.cues)).map((item) => ({ id: id(item.id), number: number(item.number), scene: id(item.scene), note: text(item.note) })),
            groups: known(list(lights.groups)).map((item) => ({ id: id(item.id), number: number(item.number), name: text(item.name, 60) }))
        };
    }
    if (input.audio !== undefined) {
        const audio = record(input.audio);
        result.audio = {
            items: known(list(audio.items)).map((item) => ({
                id: id(item.id), name: text(item.name, 100), file: text(item.file, 200),
                duration: typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration >= 0 ? item.duration : null,
                loop: item.loop === true
            })),
            mixers: known(list(audio.mixers)).filter((item) => typeof item.model === 'string' && item.model in MIXER_PROFILES).map((item) => ({
                id: id(item.id), name: text(item.name, 60), model: item.model as MixerModel, first: number(item.first), last: number(item.last)
            }))
        };
    }
    if (input.video !== undefined) {
        const video = record(input.video);
        const surfaces = known(list(video.surfaces)).map((item) => ({ id: id(item.id), name: text(item.name, 60), width: number(item.width, 1), height: number(item.height, 1) }));
        result.video = {
            surfaces,
            outputs: known(list(video.outputs)).map((item) => ({ id: id(item.id), name: text(item.name, 60), kind: OUTPUT_KINDS.includes(item.kind as OutputKind) ? item.kind as OutputKind : 'screen', surface: id(item.surface) })),
            presets: known(list(video.presets)).map((item) => ({ id: id(item.id), name: text(item.name, 60), surface: id(item.surface) })),
            timers: known(list(video.timers)).map((item) => ({ id: id(item.id), name: text(item.name, 60), mode: TIMER_MODES.includes(item.mode as TimerMode) ? item.mode as TimerMode : 'clock' })),
            gobos: known(list(video.gobos)).map((item) => ({ id: id(item.id), name: text(item.name, 60) }))
        };
    }
    return result;
}
