/**
 * Presets of the video switcher (decided by the human on 2026-11-29): the
 * contents made of layers of sources that the switcher sends to the outputs.
 * Saved in show.json under "video.presets".
 */

import { MAX_VIDEO_LAYERS, normalizeLayer, type LayerState } from './video.js';

export const MAX_VIDEO_PRESETS = 100;
export const PRESET_NAME_MAX_LENGTH = 60;

export interface VideoPreset {
    id: string;
    name: string;
    /** Surface the preset belongs to (decided by the human on 2026-11-29); empty in older files, given one when the project is read */
    surface: string;
    /** From the bottom */
    layers: LayerState[];
}

/** Reads a preset; null without identifier */
export function normalizeVideoPreset(value: unknown): VideoPreset | null {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof VideoPreset, unknown>>;
    if (typeof input.id !== 'string' || input.id === '') {
        return null;
    }
    const layers = Array.isArray(input.layers) ? input.layers.slice(0, MAX_VIDEO_LAYERS) : [];
    return {
        id: input.id,
        name: typeof input.name === 'string' ? input.name.slice(0, PRESET_NAME_MAX_LENGTH) : 'Preset',
        surface: typeof input.surface === 'string' ? input.surface.slice(0, 100) : '',
        layers: (layers.length === 0 ? [undefined] : layers).map(normalizeLayer)
    };
}

export function normalizeVideoPresets(value: unknown): VideoPreset[] {
    const ids = new Set<string>();
    const result: VideoPreset[] = [];
    for (const raw of Array.isArray(value) ? value.slice(0, MAX_VIDEO_PRESETS) : []) {
        const preset = normalizeVideoPreset(raw);
        if (preset !== null && !ids.has(preset.id)) {
            ids.add(preset.id);
            result.push(preset);
        }
    }
    return result;
}
