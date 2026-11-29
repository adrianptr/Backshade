/**
 * Projects saved before the video presets: the programs recorded in scenes
 * and the layers of the video clips of the timelines become presets, one for
 * each different content.
 */

import { MAX_VIDEO_LAYERS, normalizeLayer, type LayerState } from './video.js';
import { MAX_VIDEO_PRESETS } from './video-preset.js';

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

/** Name of a new preset: its first file or input, or a number */
function presetName(layers: LayerState[], number: number): string {
    for (const { source } of layers) {
        if (source?.kind === 'video' || source?.kind === 'image') {
            return (source.file.split('/').pop() ?? source.file).replace(/\.[^.]+$/, '').slice(0, 60);
        }
        if (source?.kind === 'input' && source.label !== '') {
            return source.label.slice(0, 60);
        }
    }
    return `Preset ${number}`;
}

/** The document with presets instead of layers; unchanged when it has none to convert */
export function upgradeVideoPresets<T>(document: T): T {
    const source = record(document);
    const video = record(source.video);
    const presets = [...list(video.presets)];
    const known = new Map<string, string>();
    let added = 0;

    // Layers of a content, without the empty ones above the last used
    const presetFor = (raw: unknown[]): string | null => {
        const layers = raw.slice(0, MAX_VIDEO_LAYERS).map(normalizeLayer);
        while (layers.length > 0 && layers[layers.length - 1].source === null) {
            layers.pop();
        }
        if (layers.length === 0) {
            return null;
        }
        const key = JSON.stringify(layers);
        let id = known.get(key);
        if (id === undefined && presets.length < MAX_VIDEO_PRESETS) {
            added++;
            id = `legacy-preset-${added}`;
            known.set(key, id);
            presets.push({ id, name: presetName(layers, added), layers });
        }
        return id ?? null;
    };

    const memories = record(source.memories);
    let scenesChanged = false;
    const scenes = list(memories.scenes).map((value) => {
        const scene = record(value);
        const entries = Object.entries(record(scene.video));
        if (!entries.some(([, program]) => Array.isArray(program))) {
            return value;
        }
        scenesChanged = true;
        return {
            ...scene,
            video: Object.fromEntries(entries.flatMap(([output, program]) => {
                const id = Array.isArray(program) ? presetFor(program) : program;
                return typeof id === 'string' ? [[output, id]] : [];
            }))
        };
    });

    const timelines = record(source.timelines);
    let clipsChanged = false;
    const upgraded = list(timelines.timelines).map((value) => {
        const timeline = record(value);
        return {
            ...timeline,
            tracks: list(timeline.tracks).map((item) => {
                const track = record(item);
                return {
                    ...track,
                    clips: list(track.clips).flatMap((entry) => {
                        const clip = record(entry);
                        const from = record(clip.source);
                        if (from.kind !== 'layer') {
                            return [entry];
                        }
                        clipsChanged = true;
                        const id = presetFor([from.layer]);
                        return id === null ? [] : [{ ...clip, source: { kind: 'preset', preset: id } }];
                    })
                };
            })
        };
    });

    if (!scenesChanged && !clipsChanged) {
        return document;
    }
    return {
        ...source,
        video: { ...video, presets },
        ...(scenesChanged ? { memories: { ...memories, scenes } } : {}),
        ...(clipsChanged ? { timelines: { ...timelines, timelines: upgraded } } : {})
    } as T;
}
