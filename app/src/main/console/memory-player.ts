/**
 * Playback of the memories of the simple console. Several scenes and
 * chasers can be on at the same time (decided by the human): each one is
 * a source of the mixer, written in order of activation, so intensity
 * channels merge HTP and the other channels follow the memory turned on
 * last (LTP). Every channel follows the fade times of the scene: intensity
 * channels fade from and to zero and are scaled by the scene master, the
 * other channels move between the output without the scene and their
 * values (decided by the human). A chaser plays its scenes one per beat, with a crossfade between
 * steps as a part of the step time. Cues of the cue list are played the
 * same way as scenes, with the fades of the cue, and can be paused. A
 * fader of the grid can set the level of a scene or chaser by hand: the
 * intensity follows the fader, the other channels take their values as
 * soon as the fader leaves zero.
 */

import type { CueTiming } from '../../shared/console/cue-stack';
import type { Chaser, MemoriesState, MemoryKind, Scene, SharedTempo, ShowMemories } from '../../shared/console/memories';
import type { PatchedMatrix } from '../../shared/patch/matrix';
import { renderMatrixEffect } from '../matrix/render-effect';
import type { DmxMixer } from '../output/dmx-mixer';
import type { PlayerSnapshot } from '../../shared/session/live-snapshot';
import { seeded, seedFor } from './command-stamp';
import { nextStep, type SequencePosition } from './chaser-sequence';
import { IntensityMap, mixLevels, type ChannelValues } from './intensity-map';
import type { UniverseMapLookup } from './preset-desk';

/** What the scenes and cues do with the audio player and the video outputs */
export interface SceneMedia {
    /** Scene or cue on: its audio item and video program, with its fade in (seconds) */
    start(key: string, scene: Scene, fadeIn: number, level: number): void;
    /** Scene or cue off: its media fade out (seconds) */
    stop(key: string, fadeOut: number): void;
    /** Fader of the scene: volume of its audio item */
    level(key: string, level: number): void;
}

/** Prefix of the mixer sources of the memories */
export const MEMORY_SOURCE_PREFIX = 'memory:';

// Interval of the playback updates while memories are on (40 per second)
const TICK_MS = 25;

/** What the player needs from the rest of the engine */
export interface MemoryPlayerContext {
    mixer: DmxMixer;
    mapOf: UniverseMapLookup;
    /** Memories of the open show, null when no show is open */
    memories: () => ShowMemories | null;
    /** LED matrices of the patch, for the matrix effects of the scenes */
    matrices: () => readonly PatchedMatrix[];
    /** Scene or chaser played by a light clip of a timeline */
    clipTarget?: (id: string) => { kind: MemoryKind; id: string } | null;
    /** Audio player and video outputs, for the scenes and cues that use them */
    media?: SceneMedia;
    /** Position of the scene master, 0 to 1 */
    sceneMaster: () => number;
    /** Called when memories turn on or off, a chaser changes step or the selected chaser changes */
    onState: (state: MemoriesState) => void;
    /** Current time in milliseconds */
    now?: () => number;
}

/** Scene or chaser on stage, for the timeline recorder */
export interface LivePlayback {
    /** Identifier of the playback: the memory, or the cue that plays the scene */
    key: string;
    kind: MemoryKind;
    /** Scene or chaser */
    id: string;
    /** Fades in seconds */
    fadeIn: number;
    fadeOut: number;
    /** Level set by a fader, null when the fades decide */
    manual: number | null;
}

/** What a playback plays: a memory key, or a cue of the cue list */
type PlaybackKind = MemoryKind | 'cue' | 'clip';

interface Playback {
    kind: PlaybackKind;
    id: string;
    /** Time it was turned on */
    started: number;
    /** Time it was turned off, null while on */
    released: number | null;
    /** Level when it was turned off, the fade out starts from it */
    releaseLevel: number;
    /** Chasers: current and previous step, start of the current step */
    position: SequencePosition;
    previous: number | null;
    /** Chasers following the shared tempo: last whole beat seen, null before the first */
    beat: number | null;
    stepStarted: number;
    /** Chance of a random chaser: its seed and the steps drawn */
    seed: number;
    steps: number;
    /** Level set by a fader, 0 to 1, null when the fades decide */
    manual: number | null;
    /** Level set by a timeline clip, as a fade of every channel; null for other playbacks */
    driven: number | null;
    /** Time the playback was paused (cues only), null while running */
    pausedAt: number | null;
    /**
     * Scenes, cues and light clips fading in: the output when they started,
     * per universe, and the fade level they started at; what is not intensity
     * moves from it
     */
    from: { values: Map<number, Uint8Array>; level: number } | null;
    /** Released during its fade in: the values it had reached, index = address - 1 */
    held: Map<number, Map<number, number>> | null;
    /** Levels written at the last update */
    written: Map<number, Array<[number, number]>>;
    /**
     * Fading out: per universe, the addresses where the memory still gave the
     * output when it was turned off; other sources keep the rest
     */
    owned: Map<number, Set<number>> | null;
}

/** Levels of a scene ready for playback: universe -> index -> value */
type SceneValues = Map<number, ChannelValues>;

export class MemoryPlayer {
    private readonly context: MemoryPlayerContext;
    private readonly now: () => number;
    private readonly playbacks: Playback[] = [];
    private readonly values = new WeakMap<Scene, SceneValues>();
    private selected: string | null = null;
    private clipResolver: ((id: string) => { kind: MemoryKind; id: string } | null) | null = null;
    private tempoSource: (() => SharedTempo | null) | null = null;
    private timer: NodeJS.Timeout | null = null;

    constructor(context: MemoryPlayerContext) {
        this.context = context;
        this.now = context.now ?? (() => performance.now());
    }

    state(): MemoriesState {
        return {
            active: this.playbacks
                .filter((playback): playback is Playback & { kind: MemoryKind } => playback.released === null && playback.kind !== 'cue' && playback.kind !== 'clip')
                .map((playback) => ({
                    kind: playback.kind,
                    id: playback.id,
                    step: playback.kind === 'chaser' ? playback.position.step : null,
                    level: playback.manual
                })),
            selectedChaser: this.selected
        };
    }

    /**
     * Scenes and chasers on stage now, turned on by a memory key, a fader or
     * a cue (a cue gives its scene, with the fades of the cue); timeline
     * clips and memories fading out are left out. Read by the timeline recorder.
     */
    livePlaybacks(): LivePlayback[] {
        const memories = this.context.memories();
        const result: LivePlayback[] = [];
        for (const playback of this.playbacks) {
            if (playback.released !== null || playback.kind === 'clip') {
                continue;
            }
            const target = this.find(playback.kind, playback.id, memories);
            if (target === undefined) {
                continue;
            }
            result.push({
                key: playback.id,
                kind: playback.kind === 'chaser' ? 'chaser' : 'scene',
                id: target.id,
                fadeIn: this.fadeIn(playback.kind, playback.id) / 1000,
                fadeOut: this.fadeOut(playback.kind, playback.id) / 1000,
                manual: playback.manual
            });
        }
        return result;
    }

    /**
     * Turns a memory on (with its fade in) or off (with its fade out).
     */
    setActive(kind: MemoryKind, id: string, on: boolean): void {
        if (on && kind === 'chaser') {
            this.selected = id;
        }
        this.switch(kind, id, on);
        this.update();
        this.announce();
    }

    /**
     * Sets the level of a scene or chaser from a fader: above zero it is on
     * at that level, at zero it stops at once.
     */
    setLevel(kind: MemoryKind, id: string, level: number): void {
        const value = Math.max(0, Math.min(1, level));
        const existing = this.playbacks.find((playback) => playback.id === id);
        if (value <= 0) {
            if (existing !== undefined) {
                this.remove(existing);
            }
        } else if (existing !== undefined) {
            this.context.media?.level(id, value);
            existing.manual = value;
            existing.released = null;
            existing.owned = null;
        } else {
            if (kind === 'chaser') {
                this.selected = id;
            }
            this.add(kind, id, this.now(), value);
            this.playbacks[this.playbacks.length - 1].manual = value;
        }
        this.update();
        this.announce();
    }

    /**
     * Sets how light clips find their scene or chaser (the timeline player).
     */
    setTempoSource(source: () => SharedTempo | null): void {
        this.tempoSource = source;
    }

    setClipTarget(resolver: (id: string) => { kind: MemoryKind; id: string } | null): void {
        this.clipResolver = resolver;
    }

    /**
     * Level of a light clip of a timeline, with its fades: above zero its
     * scene or chaser plays at that level, at zero it stops at once.
     */
    setClipLevel(id: string, level: number): void {
        const value = Math.max(0, Math.min(1, level));
        const existing = this.playbacks.find((playback) => playback.id === id && playback.kind === 'clip');
        if (value <= 0) {
            if (existing !== undefined) {
                this.remove(existing);
            }
            return;
        }
        if (existing === undefined) {
            this.add('clip', id, this.now());
            this.playbacks[this.playbacks.length - 1].driven = value;
            this.update();
        } else {
            existing.driven = value;
        }
    }

    /**
     * Plays a cue with its fade in, or fades it out.
     */
    setCue(id: string, on: boolean): void {
        this.switch('cue', id, on);
        this.update();
    }

    /**
     * Stops or restarts the fades of the cues.
     */
    setCuesPaused(paused: boolean): void {
        const now = this.now();
        for (const playback of this.playbacks) {
            if (playback.kind !== 'cue') {
                continue;
            }
            if (paused && playback.pausedAt === null) {
                playback.pausedAt = now;
            } else if (!paused && playback.pausedAt !== null) {
                // The fades go on from where they stopped
                const pause = now - playback.pausedAt;
                playback.started += pause;
                if (playback.released !== null) {
                    playback.released += pause;
                }
                playback.pausedAt = null;
            }
        }
        this.update();
    }

    /**
     * Fade in of a cue being played, null when it is complete or the cue is not on.
     */
    cueFade(id: string): CueTiming | null {
        const playback = this.playbacks.find((item) => item.id === id && item.kind === 'cue' && item.released === null);
        if (playback === undefined) {
            return null;
        }
        const duration = this.fadeIn('cue', id);
        const elapsed = (playback.pausedAt ?? this.now()) - playback.started;
        return elapsed >= duration ? null : { elapsed: Math.max(0, elapsed), duration };
    }

    private switch(kind: PlaybackKind, id: string, on: boolean): void {
        const now = this.now();
        const existing = this.playbacks.find((playback) => playback.id === id);
        if (on) {
            if (existing !== undefined && existing.released === null) {
                return;
            }
            if (existing !== undefined) {
                // Turned on again during its fade out: the fade in continues from the current level
                const level = this.level(existing, now);
                const from = this.startOf(kind, id, level);
                this.remove(existing);
                this.add(kind, id, now - level * this.fadeIn(kind, id), null, from);
            } else {
                this.add(kind, id, now);
            }
        } else if (existing !== undefined && existing.released === null) {
            this.release(existing, now);
        }
    }

    /**
     * Chooses the chaser that the tempo controls act on.
     */
    selectChaser(id: string | null): void {
        this.selected = id;
        this.announce();
    }

    /**
     * Turns every memory key off with its fade out; the cue list keeps its cue.
     */
    releaseAll(): void {
        const now = this.now();
        for (const playback of this.playbacks) {
            if (playback.released === null && playback.kind !== 'cue' && playback.kind !== 'clip') {
                this.release(playback, now);
            }
        }
        this.update();
        this.announce();
    }

    /**
     * Stops every memory at once, for example when the show is closed.
     */
    stopAll(): void {
        for (const playback of [...this.playbacks]) {
            this.remove(playback);
        }
        this.selected = null;
        this.stopTimer();
        this.announce();
    }

    /**
     * Follows a change of the memories: deleted memories stop at once.
     */
    memoriesChanged(): void {
        const memories = this.context.memories();
        for (const playback of [...this.playbacks]) {
            if (this.find(playback.kind, playback.id, memories) === undefined) {
                this.remove(playback);
            }
        }
        if (this.selected !== null && memories?.chasers.some((chaser) => chaser.id === this.selected) !== true) {
            this.selected = null;
        }
        this.update();
        this.announce();
    }

    private add(kind: PlaybackKind, id: string, started: number, level: number | null = null, from = this.startOf(kind, id, 0)): void {
        // Timeline clips play lights only: audio and video have their own tracks
        const memory = kind === 'chaser' || kind === 'clip' ? undefined : this.find(kind, id);
        const scene = memory !== undefined && !('steps' in memory) ? memory : undefined;
        if (scene !== undefined) {
            this.context.media?.start(id, scene, level === null ? this.fadeIn(kind, id) / 1000 : 0, level ?? 1);
        }
        this.playbacks.push({
            kind,
            id,
            started,
            released: null,
            releaseLevel: 1,
            position: { step: 0, heading: 1 },
            previous: null,
            stepStarted: this.now(),
            seed: seedFor(id),
            steps: 0,
            beat: null,
            manual: null,
            driven: null,
            pausedAt: null,
            // A fader sets its level at once: nothing fades from anywhere
            from: level === null ? from : null,
            held: null,
            written: new Map(),
            owned: null
        });
        this.startTimer();
    }

    /** The output of the universes of a scene about to fade in (key, cue or light clip), null otherwise */
    private startOf(kind: PlaybackKind, id: string, level: number): Playback['from'] {
        // The fades of a clip are on the timeline, not known here
        if (kind === 'chaser' || (kind !== 'clip' && this.fadeIn(kind, id) <= 0)) {
            return null;
        }
        const scene = this.find(kind, id);
        if (scene === undefined || 'steps' in scene) {
            return null;
        }
        const values = new Map([...this.sceneValues(scene).keys()].map((universe) => [universe, this.context.mixer.compose(universe, this.context.mapOf(universe), 1)]));
        return { values, level };
    }

    /**
     * Starts the fade out of a memory. Only the channels where it still gives
     * the output fade back; channels taken since by other sources stay theirs.
     */
    private release(playback: Playback, now: number): void {
        playback.releaseLevel = this.level(playback, now);
        // Stopped half way: it goes back from where it arrived
        playback.held = playback.releaseLevel < 1 && playback.manual === null
            ? new Map([...playback.written].map(([universe, levels]) => [universe, new Map(levels.map(([address, value]) => [address - 1, value]))]))
            : null;
        playback.from = null;
        playback.released = now;
        playback.manual = null;
        this.context.media?.stop(playback.id, this.fadeOut(playback.kind, playback.id) / 1000);
        playback.owned = new Map();
        for (const [universe, levels] of playback.written) {
            const frame = this.context.mixer.compose(universe, this.context.mapOf(universe), 1);
            playback.owned.set(universe, new Set(levels.filter(([address, value]) => frame[address - 1] === value).map(([address]) => address)));
        }
    }

    private remove(playback: Playback): void {
        this.context.media?.stop(playback.id, 0);
        this.playbacks.splice(this.playbacks.indexOf(playback), 1);
        this.context.mixer.clearSource(MEMORY_SOURCE_PREFIX + playback.id);
    }

    /**
     * What a playback plays: the scene (also for a cue) or the chaser.
     */
    private find(kind: PlaybackKind, id: string, memories = this.context.memories()): Scene | Chaser | undefined {
        if (kind === 'clip') {
            const target = (this.clipResolver ?? this.context.clipTarget)?.(id) ?? null;
            return target === null ? undefined : this.find(target.kind, target.id, memories);
        }
        if (kind === 'chaser') {
            return memories?.chasers.find((chaser) => chaser.id === id);
        }
        const sceneId = kind === 'cue' ? memories?.cues.find((cue) => cue.id === id)?.scene : id;
        return memories?.scenes.find((scene) => scene.id === sceneId);
    }

    /**
     * Fade time of a playback in milliseconds: the time of the cue, or of
     * its scene when the cue has none; chasers start and stop at once.
     */
    private fadeTime(kind: PlaybackKind, id: string, field: 'fadeIn' | 'fadeOut'): number {
        if (kind === 'chaser' || kind === 'clip') {
            return 0;
        }
        const scene = this.find(kind, id) as Scene | undefined;
        const cue = kind === 'cue' ? this.context.memories()?.cues.find((item) => item.id === id) : undefined;
        return (cue?.[field] ?? scene?.[field] ?? 0) * 1000;
    }

    private fadeIn(kind: PlaybackKind, id: string): number {
        return this.fadeTime(kind, id, 'fadeIn');
    }

    private fadeOut(kind: PlaybackKind, id: string): number {
        return this.fadeTime(kind, id, 'fadeOut');
    }

    /**
     * Fade level of a memory, 0 to 1.
     */
    private level(playback: Playback, now: number): number {
        if (playback.manual !== null) {
            return playback.manual;
        }
        if (playback.driven !== null) {
            return playback.driven;
        }
        if (playback.released !== null) {
            const fadeOut = this.fadeOut(playback.kind, playback.id);
            const progress = fadeOut <= 0 ? 1 : (now - playback.released) / fadeOut;
            return Math.max(0, playback.releaseLevel * (1 - progress));
        }
        const fadeIn = this.fadeIn(playback.kind, playback.id);
        return fadeIn <= 0 ? 1 : Math.max(0, Math.min(1, (now - playback.started) / fadeIn));
    }

    /**
     * Writes the levels of every memory into the mixer, in order of activation.
     */
    private update(): void {
        const now = this.now();
        const master = this.context.sceneMaster();
        const maps = new Map<number, IntensityMap>();
        const intensityOf = (universe: number): IntensityMap => {
            let map = maps.get(universe);
            if (map === undefined) {
                map = new IntensityMap(this.context.mapOf(universe));
                maps.set(universe, map);
            }
            return map;
        };
        let changed = false;
        for (const playback of [...this.playbacks]) {
            const level = this.level(playback, playback.pausedAt ?? now);
            const memory = this.find(playback.kind, playback.id);
            if (memory === undefined || (playback.released !== null && level <= 0)) {
                this.remove(playback);
                continue;
            }
            let output: Map<number, Array<[number, number]>>;
            if (playback.released !== null) {
                this.takenOver(playback);
            }
            // Once a clip arrived, its fade out goes back to the output without it
            if (playback.kind === 'clip' && level >= 1) {
                playback.from = null;
            }
            if (!('steps' in memory)) {
                const values = this.valuesAt(memory as Scene, ((playback.pausedAt ?? now) - playback.started) / 1000);
                // A fader moves the intensity only: the other channels are already at their values
                const fade = level < 1 && playback.manual === null ? this.fadeBase(playback, level) : null;
                output = this.sceneOutput(this.held(playback, values), null, 1, level * master, fade);
            } else {
                const result = this.chaserOutput(playback, memory as Chaser, now, level * master);
                changed ||= result.stepChanged;
                if (result.finished) {
                    this.remove(playback);
                    changed = true;
                    continue;
                }
                output = result.output;
            }
            if (playback.owned !== null) {
                output = this.keepOwned(output, playback.owned, intensityOf);
            }
            if (playback.kind === 'clip') {
                output = this.leaveToLaterClips(playback, output, intensityOf);
            }
            playback.written = output;
            this.context.mixer.replaceSource(MEMORY_SOURCE_PREFIX + playback.id, output);
        }
        if (this.playbacks.length === 0) {
            this.stopTimer();
        }
        if (changed) {
            this.announce();
        }
    }

    /**
     * What the channels that are not intensity fade from or back to. Fading
     * in, the output when the memory started, so nothing that moves meanwhile
     * pulls it; fading out, the output without the memory.
     */
    private fadeBase(playback: Playback, level: number): { values: (universe: number) => ArrayLike<number>; level: number } {
        const own = (universe: number): Uint8Array => this.context.mixer.compose(universe, this.context.mapOf(universe), 1, MEMORY_SOURCE_PREFIX + playback.id);
        const from = playback.released === null ? playback.from : null;
        if (from !== null) {
            return { values: (universe) => from.values.get(universe) ?? own(universe), level: from.level < 1 ? Math.max(0, (level - from.level) / (1 - from.level)) : 1 };
        }
        return { values: own, level: playback.held === null ? level : level / playback.releaseLevel };
    }

    /** The values of a scene, with what it had reached where it was stopped during its fade in */
    private held(playback: Playback, values: SceneValues): SceneValues {
        if (playback.held === null) {
            return values;
        }
        return new Map([...values].map(([universe, channels]) => {
            const intensity = new IntensityMap(this.context.mapOf(universe));
            const reached = playback.held?.get(universe);
            return [universe, new Map([...channels].map(([index, value]) => [index, intensity.scaled(index) ? value : reached?.get(index) ?? value]))];
        }));
    }

    /**
     * A memory fading out gives up the channels that are not intensity to the
     * memories turned on after it, for good: two of them fading on the same
     * channel would pull each other.
     */
    private takenOver(playback: Playback): void {
        if (playback.owned === null || playback.owned.size === 0) {
            return;
        }
        for (const later of this.playbacks.slice(this.playbacks.indexOf(playback) + 1)) {
            const memory = later.released === null ? this.find(later.kind, later.id) : undefined;
            if (memory === undefined) {
                continue;
            }
            for (const [universe, index] of this.channelsOf(memory)) {
                playback.owned.get(universe)?.delete(index + 1);
            }
        }
    }

    /**
     * Clips crossing on the timeline: what is not intensity is of the one
     * started last, while it is there.
     */
    private leaveToLaterClips(playback: Playback, output: Map<number, Array<[number, number]>>, intensityOf: (universe: number) => IntensityMap): Map<number, Array<[number, number]>> {
        const taken = new Set<string>();
        for (const later of this.playbacks.slice(this.playbacks.indexOf(playback) + 1)) {
            const memory = later.kind === 'clip' ? this.find(later.kind, later.id) : undefined;
            if (memory !== undefined) {
                for (const [universe, index] of this.channelsOf(memory)) {
                    taken.add(`${universe} ${index + 1}`);
                }
            }
        }
        if (taken.size === 0) {
            return output;
        }
        return new Map([...output].map(([universe, levels]) => {
            const intensity = intensityOf(universe);
            return [universe, levels.filter(([address]) => intensity.scaled(address - 1) || !taken.has(`${universe} ${address}`))];
        }));
    }

    /** Channels of a scene, or of the steps of a chaser: universe and index */
    private channelsOf(memory: Scene | Chaser): Array<[number, number]> {
        const scenes = 'steps' in memory
            ? memory.steps.map((id) => this.context.memories()?.scenes.find((scene) => scene.id === id)).filter((scene): scene is Scene => scene !== undefined)
            : [memory];
        return scenes.flatMap((scene) => [...this.sceneValues(scene)].flatMap(([universe, channels]) => [...channels.keys()].map((index): [number, number] => [universe, index])));
    }

    /**
     * Levels of a memory fading out: intensity channels, and the other
     * channels only where the memory still gave the output when turned off.
     */
    private keepOwned(output: Map<number, Array<[number, number]>>, owned: Map<number, Set<number>>, intensityOf: (universe: number) => IntensityMap): Map<number, Array<[number, number]>> {
        const kept = new Map<number, Array<[number, number]>>();
        for (const [universe, levels] of output) {
            const intensity = intensityOf(universe);
            const addresses = owned.get(universe);
            const result = levels.filter(([address]) => intensity.scaled(address - 1) || addresses?.has(address) === true);
            if (result.length > 0) {
                kept.set(universe, result);
            }
        }
        return kept;
    }

    private chaserOutput(playback: Playback, chaser: Chaser, now: number, factor: number): { output: Map<number, Array<[number, number]>>; stepChanged: boolean; finished: boolean } {
        const scenes = chaser.steps
            .map((id) => this.context.memories()?.scenes.find((scene) => scene.id === id))
            .filter((scene): scene is Scene => scene !== undefined);
        if (scenes.length === 0) {
            return { output: new Map(), stepChanged: false, finished: false };
        }
        const tempo = chaser.followTempo ? this.tempoSource?.() ?? null : null;
        const stepMs = 60000 / (tempo?.bpm ?? chaser.bpm);
        let stepChanged = false;
        if (playback.position.step >= scenes.length) {
            playback.position = { step: 0, heading: 1 };
            playback.previous = null;
            stepChanged = true;
        }
        if (tempo !== null) {
            // Shared tempo: one step for every beat of the timeline, on its beats
            const beat = Math.floor(tempo.beats);
            const passed = playback.beat === null ? 0 : beat - playback.beat;
            // A jump of the playhead (backwards or far) moves one step only
            for (let index = 0; index < (passed < 0 || passed > 4 ? 1 : passed) && playback.released === null; index++) {
                const next = nextStep(chaser.direction, playback.position, scenes.length, () => seeded(playback.seed, playback.steps++));
                if (next === null) {
                    return { output: new Map(), stepChanged: true, finished: true };
                }
                playback.previous = playback.position.step;
                playback.position = next;
                stepChanged = true;
            }
            playback.beat = beat;
            playback.stepStarted = now - (tempo.beats - beat) * stepMs;
        } else {
            playback.beat = null;
        }
        // After a long pause (or a much slower tempo) the chaser starts the next step now
        if (tempo === null && now - playback.stepStarted > stepMs * 4) {
            playback.stepStarted = now - stepMs;
        }
        while (playback.released === null && now - playback.stepStarted >= stepMs) {
            const next = nextStep(chaser.direction, playback.position, scenes.length, () => seeded(playback.seed, playback.steps++));
            if (next === null) {
                return { output: new Map(), stepChanged: true, finished: true };
            }
            playback.previous = playback.position.step;
            playback.position = next;
            playback.stepStarted += stepMs;
            stepChanged = true;
        }
        const fadeMs = chaser.fade * stepMs;
        const progress = playback.previous === null || fadeMs <= 0 ? 1 : Math.min(1, (now - playback.stepStarted) / fadeMs);
        const time = (now - playback.started) / 1000;
        const target = this.valuesAt(scenes[playback.position.step], time);
        const source = playback.previous === null || progress >= 1 ? null : this.valuesAt(scenes[playback.previous], time);
        return { output: this.sceneOutput(target, source, progress, factor), stepChanged, finished: false };
    }

    /**
     * Levels of a scene, or of a crossfade between two scenes.
     * @param fade - While the memory fades: what the channels that are not
     *   intensity fade from or back to, and the level of that movement
     */
    private sceneOutput(
        target: SceneValues,
        source: SceneValues | null,
        progress: number,
        factor: number,
        fade: { values: (universe: number) => ArrayLike<number>; level: number } | null = null
    ): Map<number, Array<[number, number]>> {
        const output = new Map<number, Array<[number, number]>>();
        const universes = new Set([...target.keys(), ...(source?.keys() ?? [])]);
        for (const universe of universes) {
            const map = this.context.mapOf(universe);
            const intensity = new IntensityMap(map);
            const base = fade === null ? null : { values: fade.values(universe), level: fade.level };
            const levels = mixLevels(source?.get(universe) ?? null, target.get(universe) ?? new Map(), source === null ? 1 : progress, factor, intensity, base);
            if (levels.length > 0) {
                output.set(universe, levels);
            }
        }
        return output;
    }

    /**
     * Levels of a scene at a time: the recorded levels, with the matrix
     * effects drawn over them.
     * @param time - Seconds since the scene started
     */
    private valuesAt(scene: Scene, time: number): SceneValues {
        const values = this.sceneValues(scene);
        const ids = Object.keys(scene.matrices);
        if (ids.length === 0) {
            return values;
        }
        const result: SceneValues = new Map([...values].map(([universe, channels]) => [universe, new Map(channels)]));
        for (const matrix of this.context.matrices()) {
            const effect = scene.matrices[matrix.id];
            if (effect === undefined) {
                continue;
            }
            for (const [universe, levels] of renderMatrixEffect(matrix, effect, time)) {
                const channels = (result.get(universe) ?? new Map<number, number>()) as Map<number, number>;
                result.set(universe, channels);
                for (const [address, value] of levels) {
                    channels.set(address - 1, value);
                }
            }
        }
        return result;
    }

    private sceneValues(scene: Scene): SceneValues {
        let values = this.values.get(scene);
        if (values === undefined) {
            values = new Map(scene.levels.map((item) => [item.universe, new Map(item.channels.map(([channel, value]) => [channel - 1, value]))]));
            this.values.set(scene, values);
        }
        return values;
    }

    snapshot(): PlayerSnapshot {
        const now = this.now();
        return {
            selected: this.selected,
            playbacks: this.playbacks.map((item) => ({
                kind: item.kind,
                id: item.id,
                started: now - item.started,
                released: item.released === null ? null : now - item.released,
                paused: item.pausedAt === null ? null : now - item.pausedAt,
                stepStarted: now - item.stepStarted,
                releaseLevel: item.releaseLevel,
                position: { ...item.position },
                previous: item.previous,
                beat: item.beat,
                manual: item.manual,
                driven: item.driven,
                seed: item.seed,
                steps: item.steps,
                from: item.from === null ? null : { level: item.from.level, values: [...item.from.values].map(([universe, frame]) => [universe, [...frame]]) },
                held: item.held === null ? null : [...item.held].map(([universe, channels]) => [universe, [...channels]]),
                owned: item.owned === null ? null : [...item.owned].map(([universe, addresses]) => [universe, [...addresses]])
            }))
        };
    }

    /** Takes the playbacks of another machine as they are, without starting their media */
    restore(snapshot: PlayerSnapshot, age: number): void {
        const now = this.now();
        const since = (value: number): number => now - value - age;
        this.selected = snapshot.selected;
        this.playbacks.splice(0, this.playbacks.length, ...snapshot.playbacks.map((item): Playback => ({
            ...item,
            started: since(item.started),
            released: item.released === null ? null : since(item.released),
            pausedAt: item.paused === null ? null : since(item.paused),
            stepStarted: since(item.stepStarted),
            from: item.from === null ? null : { level: item.from.level, values: new Map(item.from.values.map(([universe, frame]) => [universe, Uint8Array.from(frame)])) },
            held: item.held === null ? null : new Map(item.held.map(([universe, channels]) => [universe, new Map(channels)])),
            written: new Map(),
            owned: item.owned === null ? null : new Map(item.owned.map(([universe, addresses]) => [universe, new Set(addresses)]))
        })));
        if (this.playbacks.length > 0) {
            this.startTimer();
        }
        this.update();
    }

    private startTimer(): void {
        if (this.timer === null) {
            this.timer = setInterval(() => this.update(), TICK_MS);
        }
    }

    private stopTimer(): void {
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    private announce(): void {
        this.context.onState(this.state());
    }
}
