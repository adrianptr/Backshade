/**
 * Video of the show in performance: one window per enabled output, stacked in
 * their order, each showing its part of a surface. Every surface has its
 * program (what goes out) and the preset in preview, as on a vision mixer:
 * Take sends the preview to program with a transition. Scenes and cues send their presets with their
 * fades and, when they turn off, bring back what was there before. Video
 * clips of a timeline put their preset over the program while they play. The pixel mapping
 * samples the outputs, opening a window that is not shown for those off. In a
 * session each machine opens the windows of its own outputs only.
 */

import {
    MAX_VIDEO_LAYERS,
    normalizeLayers,
    type LayerState,
    type OutputComposition,
    type ShowVideo,
    type VideoOutputConfig
} from '../../shared/video/video';
import { mappingOf, noMapping } from '../../shared/video/output-mapping';
import type { TimerState } from '../../shared/video/show-timer';
import { portOf, type VideoSurface } from '../../shared/video/surface';
import { DEFAULT_TRANSITION, type SwitcherSettings, type Transition } from '../../shared/video/transition';
import type { ProgramState, VideoSnapshot } from '../../shared/live/live-snapshot';
import type { GoboContext } from '../../shared/video/text-gobo';
import type { ComposeMessage, SampleRequest } from '../../shared/video/video-output-protocol';
import { hardware as machineHardware, type Hardware, type VideoWindow } from '../platform/hardware';
import { videoSamples } from '../matrix/video-samples';

interface SurfaceRuntime {
    /** On air: a copy of the preset sent, which later changes of the preset leave as it is */
    program: ProgramState;
    /** Preset prepared for the next Take */
    preview: string | null;
    /** How the surface goes to what was sent last */
    style: Transition;
    /** T-bar: the end it rests at, and what it is moving to while between the ends */
    rest: 0 | 1;
    bar: { next: ProgramState; position: number; since: number[] } | null;
    /** Scene or cue that set the program, with the program it replaced */
    owner: { key: string; before: ProgramState } | null;
    /** Time of the last change of the layers, in seconds */
    transition: number;
    /** Source of each layer on air, and when it was put on */
    sources: Array<{ key: string; since: number }>;
}

/** Crossfade, as scenes, cues and timelines use */
const MIX: Transition = { kind: 'mix', direction: 'right', color: '#000000' };

export class VideoEngine {
    /** Transition of Take and of the T-bar, for the running session */
    private chosen: SwitcherSettings = DEFAULT_TRANSITION;

    private readonly video: () => ShowVideo | null;
    private readonly onState: (compositions: Record<string, OutputComposition>) => void;
    private readonly runtime = new Map<string, SurfaceRuntime>();
    private readonly windows = new Map<string, VideoWindow>();
    /** Outputs showing their test image */
    private readonly tests = new Set<string>();
    /** Areas sampled for the pixel mapping, by output */
    private samples = new Map<string, SampleRequest[]>();
    /** Outputs sampled since the show is open: their hidden window stays, so videos go on */
    private readonly sampled = new Set<string>();
    private context: GoboContext = { cue: '', song: '' };
    /** Layers taken by the timeline: "output:index" -> layer */
    private readonly timeline = new Map<string, ProgramState>();

    /**
     * @param video - Video outputs of the open show, null when no show is open
     * @param onState - Called when program or preview change
     */
    private readonly timerStates: () => Record<string, TimerState>;
    /** Outputs of this machine, and where each one goes on it */
    private allows: (id: string) => boolean = () => true;
    private place: (output: VideoOutputConfig) => VideoOutputConfig = (output) => output;
    private readonly stopSampling: () => void;

    /**
     * @param timerStates - Live states of the timer screens
     */
    /** @param hardware - Where the output windows come from: the machine, unless the engine is a standby one */
    constructor(video: () => ShowVideo | null, onState: (compositions: Record<string, OutputComposition>) => void, timerStates: () => Record<string, TimerState>, private readonly hardware: () => Hardware = machineHardware) {
        this.video = video;
        this.onState = onState;
        this.timerStates = timerStates;
        this.stopSampling = videoSamples.onChange((requests) => this.setSamples(requests));
    }

    /**
     * Chooses the outputs shown on this machine and their place on it; the
     * windows follow at the next sync.
     */
    setHardware(allows: (id: string) => boolean, place: (output: VideoOutputConfig) => VideoOutputConfig = (output) => output): void {
        this.allows = allows;
        this.place = place;
    }

    /** Closes everything of an engine no longer used */
    dispose(): void {
        this.stopSampling();
        this.reset();
    }

    /** The output is on, has a screen and is shown by this machine */
    private shows(output: VideoOutputConfig): boolean {
        return output.kind !== 'virtual' && output.enabled && this.allows(output.id);
    }

    /** Program and preview of every surface */
    compositions(): Record<string, OutputComposition> {
        const result: Record<string, OutputComposition> = {};
        for (const { id } of this.surfaces()) {
            const state = this.state(id);
            const preview = this.fromPreset(state.preview, id);
            result[id] = {
                program: structuredClone(state.program.layers),
                preview: preview.layers,
                programPreset: state.program.preset,
                previewPreset: preview.preset,
                bar: state.bar === null ? state.rest : state.rest === 0 ? state.bar.position : 1 - state.bar.position,
                progress: state.bar?.position ?? 0,
                style: state.style,
                seconds: state.style.kind === 'cut' ? 0 : state.transition
            };
        }
        return result;
    }

    /** What every output shows now, as sent to its window: also for the outputs that are off */
    onAir(): Record<string, ComposeMessage> {
        return Object.fromEntries(this.outputs().map((output) => {
            const state = this.state(output.surface);
            return [output.id, structuredClone(this.message(output, this.onAirLayers(output.surface), state.transition))];
        }));
    }

    /** Preset on air on each surface that shows something, as a scene records it */
    programs(): Record<string, string> {
        return Object.fromEntries(this.surfaces().flatMap(({ id }) => {
            const { preset, layers } = this.state(id).program;
            return preset !== null && layers.some((layer) => layer.source !== null) ? [[id, preset]] : [];
        }));
    }

    /**
     * Opens, places and stacks the windows after a change of the outputs.
     */
    sync(): void {
        const outputs = this.outputs();
        const ids = new Set(outputs.filter((output) => this.shows(output) || this.sampled.has(output.id)).map((output) => output.id));
        for (const [id, window] of this.windows) {
            // A window turned on or off is made again, shown or not
            const output = outputs.find((item) => item.id === id);
            if (!ids.has(id) || output === undefined || window.shown !== this.shows(output)) {
                window.close();
                this.windows.delete(id);
            }
        }
        for (const output of outputs) {
            const state = this.state(output.surface);
            if (!ids.has(output.id)) {
                continue;
            }
            let window = this.windows.get(output.id);
            if (window === undefined) {
                // Without displays (the core alone) nothing is shown
                const opened = this.hardware().createVideoWindow(this.place(output), this.shows(output), (frames) => videoSamples.receive(output.id, frames));
                if (opened === null) {
                    continue;
                }
                window = opened;
                this.windows.set(output.id, window);
                window.compose(this.message(output, this.onAirLayers(output.surface), state.transition));
            } else {
                window.apply(this.place(output));
            }
            window.sample(this.samples.get(output.id) ?? []);
        }
        // Lower stack first, so the highest ends on top
        [...outputs].filter((output) => this.shows(output)).sort((a, b) => a.stack - b.stack).forEach((output) => this.windows.get(output.id)?.raise());
        for (const id of [...this.runtime.keys()]) {
            if (!this.surfaces().some((surface) => surface.id === id)) {
                this.runtime.delete(id);
            }
        }
        this.announce();
    }

    private setSamples(requests: Map<string, SampleRequest[]>): void {
        this.samples = requests;
        const known = this.outputs();
        let opened = false;
        for (const id of requests.keys()) {
            if (!this.sampled.has(id) && known.some((output) => output.id === id)) {
                this.sampled.add(id);
                opened = true;
            }
        }
        if (opened) {
            this.sync();
        } else {
            this.windows.forEach((window, id) => window.sample(requests.get(id) ?? []));
        }
    }

    /** Prepares a preset on a surface, or nothing */
    setPreview(surfaceId: string, presetId: string | null): void {
        const preset = this.video()?.presets.find((item) => item.id === presetId);
        // Only the presets of the surface can be prepared on it
        if (this.surfaces().some((surface) => surface.id === surfaceId) && (presetId === null || preset?.surface === surfaceId)) {
            this.state(surfaceId).preview = presetId;
            this.announce();
        }
    }

    settings(): SwitcherSettings {
        return this.chosen;
    }

    setSettings(settings: SwitcherSettings): void {
        this.chosen = settings;
    }

    /**
     * Brings the preview to program with the chosen transition; the preview stays.
     * @param surfaceId - One surface, or null for all
     * @param duration - Seconds instead of the chosen time
     */
    take(surfaceId: string | null, duration: number | null = null): void {
        const seconds = this.chosen.kind === 'cut' ? 0 : duration ?? this.chosen.duration;
        for (const { id } of this.surfaces()) {
            if (surfaceId !== null && id !== surfaceId) {
                continue;
            }
            const state = this.state(id);
            state.program = this.fromPreset(state.preview, id);
            state.owner = null;
            state.bar = null;
            this.send(id, seconds, this.chosen);
        }
        this.announce();
    }

    /**
     * Moves the T-bar of a surface: from the end it rests at to the other one
     * the preview goes to air, and the lever then works back the other way.
     * @param position - Lever, 0 to 1
     */
    setBar(surfaceId: string, position: number): void {
        if (!this.surfaces().some((surface) => surface.id === surfaceId)) {
            return;
        }
        const state = this.state(surfaceId);
        const progress = state.rest === 0 ? position : 1 - position;
        state.style = this.chosen;
        if (progress <= 0.001) {
            state.bar = null;
        } else if (progress >= 0.999) {
            const next = state.bar?.next ?? this.fromPreset(state.preview, surfaceId);
            // The videos of the new picture go on from where they are
            state.sources = next.layers.map((layer, index) => ({ key: JSON.stringify(layer.source), since: state.bar?.since[index] ?? Date.now() }));
            state.program = next;
            state.owner = null;
            state.bar = null;
            state.rest = state.rest === 0 ? 1 : 0;
        } else {
            const next = state.bar?.next ?? this.fromPreset(state.preview, surfaceId);
            state.bar = { next, position: progress, since: state.bar?.since ?? next.layers.map(() => Date.now()) };
        }
        this.send(surfaceId, 0, this.chosen);
        this.announce();
    }

    /** Scene or cue on: its presets on the surfaces, with its fade in (seconds) */
    startFromScene(key: string, programs: Record<string, string>, fadeIn: number): void {
        for (const { id } of this.surfaces()) {
            const program = this.fromPreset(programs[id] ?? null, id);
            if (program.preset === null) {
                continue;
            }
            const state = this.state(id);
            state.owner = { key, before: state.owner?.before ?? structuredClone(state.program) };
            state.program = program;
            state.bar = null;
            this.send(id, fadeIn, MIX);
        }
        this.announce();
    }

    /** Scene or cue off: brings back the program it replaced, where it is still its own */
    stopFromScene(key: string, fadeOut: number): void {
        for (const { id } of this.surfaces()) {
            const state = this.state(id);
            if (state.owner?.key === key) {
                state.program = state.owner.before;
                state.owner = null;
                state.bar = null;
                this.send(id, fadeOut, MIX);
            }
        }
        this.announce();
    }

    /**
     * Closes the windows and forgets the layers, when the show is closed.
     */
    reset(): void {
        this.chosen = DEFAULT_TRANSITION;
        this.windows.forEach((window) => window.close());
        this.windows.clear();
        this.runtime.clear();
        this.timeline.clear();
        this.tests.clear();
        this.sampled.clear();
        this.announce();
    }

    /** What is on the outputs, for a node that starts */
    snapshot(): VideoSnapshot {
        const now = Date.now();
        return {
            outputs: [...this.runtime].map(([id, { sources, ...state }]) => [id, { ...structuredClone(state), sources: sources.map(({ key, since }) => ({ key, age: now - since })) }]),
            timeline: [...this.timeline],
            tests: [...this.tests],
            context: this.context
        };
    }

    restore(snapshot: VideoSnapshot, age: number): void {
        const now = Date.now();
        this.runtime.clear();
        for (const [id, { sources, ...state }] of snapshot.outputs) {
            this.runtime.set(id, { ...state, sources: sources.map((item) => ({ key: item.key, since: now - item.age - age })) });
        }
        this.timeline.clear();
        snapshot.timeline.forEach(([key, layer]) => this.timeline.set(key, layer));
        this.tests.clear();
        snapshot.tests.forEach((id) => this.tests.add(id));
        this.context = snapshot.context;
        this.sync();
        this.refresh();
    }

    private outputs(): VideoOutputConfig[] {
        return this.video()?.outputs ?? [];
    }

    private surfaces(): VideoSurface[] {
        return this.video()?.surfaces ?? [];
    }

    private state(surfaceId: string): SurfaceRuntime {
        let state = this.runtime.get(surfaceId);
        if (state === undefined) {
            state = { program: this.fromPreset(null, surfaceId), preview: null, style: MIX, rest: 0, bar: null, owner: null, transition: 0, sources: [] };
            this.runtime.set(surfaceId, state);
        }
        return state;
    }

    /** @param style - Transition to what is sent; without it, the one of before goes on */
    private send(surfaceId: string, transition: number, style?: Transition): void {
        const state = this.runtime.get(surfaceId);
        if (state === undefined) {
            return;
        }
        state.style = style ?? state.style;
        if (style !== undefined || transition > 0) {
            state.transition = transition;
        }
        // Noted also for a surface without windows
        this.track(surfaceId, this.onAirLayers(surfaceId));
        for (const output of this.outputs().filter((item) => item.surface === surfaceId)) {
            this.windows.get(output.id)?.compose(this.message(output, this.onAirLayers(surfaceId), transition));
        }
    }

    /** A copy of a preset as it is now; empty for none, for one that is gone or one of another surface */
    private fromPreset(presetId: string | null, surfaceId: string): ProgramState {
        const preset = this.video()?.presets.find((item) => item.id === presetId && item.surface === surfaceId);
        return { preset: preset?.id ?? null, layers: normalizeLayers(preset?.layers, MAX_VIDEO_LAYERS) };
    }

    /**
     * Puts a preset of the timeline over the program of a surface, or gives
     * the surface back to its program with null.
     */
    setTimelinePreset(surfaceId: string, presetId: string | null, transition: number): void {
        if (presetId === null) {
            if (!this.timeline.delete(surfaceId)) {
                return;
            }
        } else {
            this.timeline.set(surfaceId, this.fromPreset(presetId, surfaceId));
        }
        this.send(surfaceId, transition, MIX);
    }

    /**
     * Changes the live data of the dynamic texts and sends it to the outputs.
     */
    setContext(context: GoboContext): void {
        if (context.cue === this.context.cue && context.song === this.context.song) {
            return;
        }
        this.context = context;
        this.refresh();
    }

    /**
     * Sends again the program of every surface, after a change of the gobo presets.
     */
    refresh(): void {
        for (const { id } of this.surfaces()) {
            this.send(id, 0);
        }
    }

    /** Layers a surface shows: those of the timeline, or of its program */
    private onAirLayers(surfaceId: string): LayerState[] {
        return (this.timeline.get(surfaceId) ?? this.state(surfaceId).program).layers;
    }

    /** Test image of an output on or off */
    setTestPattern(outputId: string, on: boolean): void {
        if (on) {
            this.tests.add(outputId);
        } else {
            this.tests.delete(outputId);
        }
        const output = this.outputs().find((item) => item.id === outputId);
        if (output !== undefined) {
            this.send(output.surface, 0);
        }
    }

    /** Outputs showing their test image */
    testPatterns(): string[] {
        return [...this.tests];
    }

    /** Notes when the source of each layer changes */
    private track(surfaceId: string, layers: readonly LayerState[]): number[] {
        const { sources } = this.state(surfaceId);
        return layers.map((layer, index) => {
            const key = JSON.stringify(layer.source);
            if (sources[index]?.key !== key) {
                sources[index] = { key, since: Date.now() };
            }
            return sources[index].since;
        });
    }

    /** T-bar of a surface as its windows show it; the timeline covers it */
    private barOf(surfaceId: string): ComposeMessage['bar'] {
        const bar = this.runtime.get(surfaceId)?.bar ?? null;
        return bar === null || this.timeline.has(surfaceId) ? null : { layers: bar.next.layers, since: bar.since, position: bar.position };
    }

    private message(output: VideoOutputConfig, layers: LayerState[], transition: number): ComposeMessage {
        const surface = this.surfaces().find((item) => item.id === output.surface) ?? { width: output.area.width, height: output.area.height };
        return {
            layers, since: this.track(output.surface, layers), transition, style: this.state(output.surface).style, bar: this.barOf(output.surface),
            port: portOf(output, surface), ratio: output.area.width / output.area.height, surfaceRatio: surface.width / surface.height,
            gobos: this.video()?.gobos ?? [], context: this.context, timers: this.video()?.timers ?? [], timerStates: this.timerStates(),
            // Only a projector is mapped: the others keep their mapping unused
            ...(output.kind === 'projector' ? mappingOf(output) : noMapping()), testPattern: this.tests.has(output.id), name: output.name, mirror: output.mirror, rotate: output.rotate
        };
    }

    private announce(): void {
        this.onState(this.compositions());
    }
}
