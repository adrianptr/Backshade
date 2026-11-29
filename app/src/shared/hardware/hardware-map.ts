/**
 * Hardware map of a project on one computer (decided by the human on
 * 2026-11-29): the project uses logical outputs (video outputs, audio
 * player and tracks, universes, mixers) and each computer keeps which of
 * its devices or network addresses stand behind them. The map is applied
 * over the project when it is read; the values still saved in the project
 * are only the suggestion for a computer that has no map yet.
 */

import type { ShowAudio } from '../audio/audio.js';
import type { ShowMixers } from '../mixers/mixers.js';
import { MAX_UNIVERSE } from '../patch/patch.js';
import { normalizeOutputUniverse, outputUniverse, type OutputTransport, type OutputUniverse, type ShowOutput } from '../output/output-config.js';
import type { ShowTimelines } from '../timeline/timeline.js';
import { coverSurface, normalizeDensity, simpleMeasures, type Density, type PixelSize } from '../video/surface.js';
import type { ShowVideo } from '../video/video.js';

/** Screen of a video output on this computer, with the place of its window and its pixel density */
export interface VideoPlace {
    display: string;
    fullscreen: boolean;
    x: number;
    y: number;
    density: Density;
    /** Pixels of the screen of this computer, for a simple surface that follows it */
    size?: PixelSize;
}

/** Art-Net destination of a universe from this computer */
export interface UniverseDestination {
    portAddress: number;
    transport: OutputTransport;
    targets: string[];
}

/** Where a mixer is: network address, or MIDI output port */
export interface MixerPlace {
    host: string;
    port: number;
    midiDevice: string;
}

export interface HardwareMap {
    /** By video output identifier */
    video: Record<string, VideoPlace>;
    /** By audio bus: "player", or "track:<id>"; empty text is the default output of the system */
    audio: Record<string, string>;
    /** By universe number */
    universes: Record<string, UniverseDestination>;
    /** By mixer identifier */
    mixers: Record<string, MixerPlace>;
}

/** Bus of the audio player */
export const PLAYER_BUS_KEY = 'player';

/** Bus of an audio track of a timeline */
export const trackBusKey = (trackId: string): string => `track:${trackId}`;

export const emptyHardwareMap = (): HardwareMap => ({ video: {}, audio: {}, universes: {}, mixers: {} });

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
const text = (value: unknown, max = 300): string => typeof value === 'string' ? value.slice(0, max) : '';
const whole = (value: unknown, fallback: number): number => Number.isInteger(value) ? value as number : fallback;

/** Checks a map read from disk or received from the interface: invalid entries are dropped */
export function normalizeHardwareMap(value: unknown): HardwareMap {
    const input = record(value);
    const map = emptyHardwareMap();
    for (const [id, entry] of Object.entries(record(input.video))) {
        const place = record(entry);
        map.video[id] = {
            display: text(place.display),
            fullscreen: place.fullscreen === true,
            x: whole(place.x, 0),
            y: whole(place.y, 0),
            density: normalizeDensity(place.density),
            ...(typeof place.size === 'object' && place.size !== null
                ? { size: { width: Math.max(16, whole(record(place.size).width, 1920)), height: Math.max(16, whole(record(place.size).height, 1080)) } }
                : {})
        };
    }
    for (const [bus, device] of Object.entries(record(input.audio))) {
        if (typeof device === 'string') {
            map.audio[bus] = text(device);
        }
    }
    for (const [universe, entry] of Object.entries(record(input.universes))) {
        const number = Number(universe);
        const checked = Number.isInteger(number) && number >= 1 && number <= MAX_UNIVERSE
            ? normalizeOutputUniverse({ ...record(entry), universe: number })
            : null;
        if (checked !== null) {
            map.universes[universe] = { portAddress: checked.portAddress, transport: checked.transport, targets: checked.targets };
        }
    }
    for (const [id, entry] of Object.entries(record(input.mixers))) {
        const place = record(entry);
        map.mixers[id] = { host: text(place.host), port: Math.min(65535, Math.max(1, whole(place.port, 1))), midiDevice: text(place.midiDevice) };
    }
    return map;
}

/** Art-Net destination of a universe on this computer: the map over the project */
export function destinationOf(output: ShowOutput, places: Record<string, UniverseDestination>, universe: number): OutputUniverse {
    return { ...outputUniverse(output, universe), ...(places[String(universe)] ?? {}) };
}

export function mapVideo(video: ShowVideo, map: HardwareMap): ShowVideo {
    // A simple surface takes the proportions of the screen of this computer, covered by its output
    const surfaces = video.surfaces.map((surface) => {
        const output = video.outputs.find((item) => item.surface === surface.id);
        const size = surface.simple === 'screen' && output !== undefined ? map.video[output.id]?.size : undefined;
        return size === undefined ? surface : { ...surface, ...simpleMeasures(size) };
    });
    const outputs = video.outputs.map((output) => {
        const { size, ...place } = map.video[output.id] ?? {};
        const placed = { ...output, ...place };
        const surface = surfaces.find((item) => item.id === output.surface);
        return surface?.simple === undefined ? placed : coverSurface(placed, surface);
    });
    return { ...video, surfaces, outputs };
}

export function mapAudio(audio: ShowAudio, map: HardwareMap): ShowAudio {
    return { ...audio, device: map.audio[PLAYER_BUS_KEY] ?? audio.device };
}

export function mapTimelines(timelines: ShowTimelines, map: HardwareMap): ShowTimelines {
    return {
        ...timelines,
        timelines: timelines.timelines.map((timeline) => ({
            ...timeline,
            tracks: timeline.tracks.map((track) => track.kind === 'audio'
                ? { ...track, device: map.audio[trackBusKey(track.id)] ?? track.device }
                : track)
        }))
    };
}

export function mapMixers(mixers: ShowMixers, map: HardwareMap): ShowMixers {
    return { ...mixers, mixers: mixers.mixers.map((mixer) => ({ ...mixer, ...(map.mixers[mixer.id] ?? {}) })) };
}
