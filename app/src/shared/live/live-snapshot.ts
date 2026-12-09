/**
 * Picture of the running show, from which a node starts. Times are
 * given as milliseconds already passed at the instant of the picture.
 */

import type { PresetDeskState } from '../console/preset-desk';
import type { TimerState } from '../video/show-timer';
import type { GoboContext } from '../video/text-gobo';
import type { Transition } from '../video/transition';
import type { LayerState } from '../video/video';
import type { MatrixEffect } from '../patch/matrix-effect';

/** Sources of the DMX mixer with the order of writing: source -> universe -> [index, value, stamp] */
export interface MixerSnapshot {
    stamp: number;
    sources: Array<[string, Array<[number, Array<[number, number, number]>]>]>;
}

export interface DeskSnapshot {
    state: PresetDeskState;
    levels: Array<{ universe: number; a: number[]; b: number[]; touched: number[]; lastRow: number[] }>;
    flashes: string[];
}

export interface GroupsSnapshot {
    levels: Array<[string, number]>;
    flashed: Array<[string, number]>;
}

export interface PlaybackSnapshot {
    kind: 'scene' | 'chaser' | 'cue' | 'clip';
    id: string;
    /** Milliseconds since it started, since it was released and since its step started */
    started: number;
    released: number | null;
    paused: number | null;
    stepStarted: number;
    releaseLevel: number;
    position: { step: number; heading: 1 | -1 };
    previous: number | null;
    beat: number | null;
    manual: number | null;
    driven: number | null;
    seed: number;
    steps: number;
    from: { level: number; values: Array<[number, number[]]> } | null;
    held: Array<[number, Array<[number, number]>]> | null;
    owned: Array<[number, number[]]> | null;
}

export interface PlayerSnapshot {
    selected: string | null;
    playbacks: PlaybackSnapshot[];
}

export interface CuesSnapshot {
    current: string | null;
    next: string | null;
    paused: boolean;
    /** Milliseconds since the pause started and since the Go */
    pausedFor: number;
    wentFor: number;
}

export interface TimelineSnapshot {
    timeline: string | null;
    playing: boolean;
    position: number;
    loop: { start: number; end: number } | null;
    goMode: boolean;
    clips: string[];
    videoTracks: Array<[string, { clip: string; output: string; fadeOut: number }]>;
}

export interface AudioSnapshot {
    item: string;
    scene: string | null;
    level: number;
    paused: boolean;
    /** Seconds in the file */
    position: number;
}

/** What is on air on an output: the layers as they were sent, and their preset */
export interface ProgramState {
    preset: string | null;
    layers: LayerState[];
}

export interface VideoSnapshot {
    outputs: Array<[string, {
        program: ProgramState;
        preview: string | null;
        style: Transition;
        /** T-bar: the end it rests at, and what it is moving to */
        rest: 0 | 1;
        bar: { next: ProgramState; position: number; since: number[] } | null;
        owner: { key: string; before: ProgramState } | null;
        transition: number;
        /** Source of each layer and the milliseconds since it was put on */
        sources: Array<{ key: string; age: number }>;
    }]>;
    timeline: Array<[string, ProgramState]>;
    tests: string[];
    context: GoboContext;
}

export interface LiveSnapshot {
    /** Instant of the picture, in session time */
    at: number;
    output: { grandMaster: number; blackout: boolean; fullOn: boolean };
    mixer: MixerSnapshot;
    desk: DeskSnapshot;
    groups: GroupsSnapshot;
    matrices: Array<{ id: string; effect: MatrixEffect; running: number }>;
    player: PlayerSnapshot;
    cues: CuesSnapshot;
    timeline: TimelineSnapshot;
    /** Movement effects on */
    efx: string[];
    video: VideoSnapshot;
    audio: AudioSnapshot | null;
    timers: Record<string, TimerState>;
}
