/**
 * Projects saved before the presets belonged to a surface (decided by the
 * human on 2026-11-29): each preset goes to the surface where scenes and
 * clips use it; one used on several surfaces is duplicated, one for each
 * surface; one not used goes to the first surface.
 */

import type { ShowDocument } from '../show/show-document.js';
import { MAX_VIDEO_PRESETS, type VideoPreset } from './video-preset.js';

/** Identifier of the copy of a preset for another surface */
const copyId = (preset: string, surface: string): string => `${preset}@${surface}`;

/** The document with every preset on a surface; unchanged when they all are */
export function assignPresetSurfaces(document: ShowDocument): ShowDocument {
    const surfaces = new Set(document.video.surfaces.map((surface) => surface.id));
    const first = document.video.surfaces[0]?.id;
    const loose = new Set(document.video.presets.filter((preset) => !surfaces.has(preset.surface)).map((preset) => preset.id));
    if (first === undefined || loose.size === 0) {
        return document;
    }

    // Surfaces where each loose preset is used, in order of appearance
    const uses = new Map<string, string[]>();
    const use = (preset: string, surface: string): void => {
        if (loose.has(preset) && surfaces.has(surface)) {
            const list = uses.get(preset) ?? [];
            if (!list.includes(surface)) {
                list.push(surface);
                uses.set(preset, list);
            }
        }
    };
    for (const scene of document.memories.scenes) {
        Object.entries(scene.video).forEach(([surface, preset]) => use(preset, surface));
    }
    for (const timeline of document.timelines.timelines) {
        for (const track of timeline.tracks.filter((item) => item.kind === 'video')) {
            for (const clip of track.clips) {
                if (clip.source.kind === 'preset') {
                    use(clip.source.preset, track.output);
                }
            }
        }
    }

    // Presets, the copies of those used on more surfaces after them
    const presets: VideoPreset[] = [];
    const copies: VideoPreset[] = [];
    const moved = new Set<string>();
    for (const preset of document.video.presets) {
        if (!loose.has(preset.id)) {
            presets.push(preset);
            continue;
        }
        const [own = first, ...others] = uses.get(preset.id) ?? [];
        presets.push({ ...preset, surface: own });
        for (const surface of others) {
            if (document.video.presets.length + copies.length < MAX_VIDEO_PRESETS) {
                copies.push({ ...structuredClone(preset), id: copyId(preset.id, surface), surface });
                moved.add(`${preset.id}|${surface}`);
            }
        }
    }

    const replaced = (preset: string, surface: string): string => moved.has(`${preset}|${surface}`) ? copyId(preset, surface) : preset;
    return {
        ...document,
        video: { ...document.video, presets: [...presets, ...copies] },
        memories: {
            ...document.memories,
            scenes: document.memories.scenes.map((scene) => ({
                ...scene,
                video: Object.fromEntries(Object.entries(scene.video).map(([surface, preset]) => [surface, replaced(preset, surface)]))
            }))
        },
        timelines: {
            ...document.timelines,
            timelines: document.timelines.timelines.map((timeline) => ({
                ...timeline,
                tracks: timeline.tracks.map((track) => track.kind !== 'video' ? track : {
                    ...track,
                    clips: track.clips.map((clip) => clip.source.kind === 'preset' ? { ...clip, source: { ...clip.source, preset: replaced(clip.source.preset, track.output) } } : clip)
                })
            }))
        }
    };
}
