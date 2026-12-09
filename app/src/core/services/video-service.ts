/**
 * video.* methods: the video outputs of the open show (configuration saved
 * in the show, video.changed) and their layers in program and preview
 * (running session, video.stateChanged), shown by the output windows.
 */

import { randomUUID } from 'node:crypto';
import { noBlend } from '../../shared/video/blend';
import { flatGrid } from '../../shared/video/projector-grid';
import { normalizeMapping } from '../../shared/video/output-mapping';
import { currentHardwareMap } from './hardware-service';
import { MAX_VIDEO_OUTPUTS, OUTPUT_KINDS, type OutputKind, type ShowVideo, type VideoInput, type VideoOutputConfig } from '../../shared/video/video';
import { MAX_VIDEO_PRESETS, normalizeVideoPreset } from '../../shared/video/video-preset';
import { MAX_TRANSITION_SECONDS, normalizeTransition } from '../../shared/video/transition';
import { coverSurface, DEFAULT_DENSITY, MAX_SURFACES, simpleMeasures, NEW_SURFACE, normalizeArea, normalizeSurface, type VideoSurface } from '../../shared/video/surface';
import { MAX_TIMERS, normalizeTimer, TIMER_ACTIONS, type TimerState } from '../../shared/video/show-timer';
import { MAX_GOBOS, normalizeGobo } from '../../shared/video/text-gobo';
import { TimerClock } from '../video/timer-clock';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { optionalString, requireChoice, requireInteger, requireNumber, requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';
import { hardware as machineHardware, type Hardware } from '../platform/hardware';
import { VideoEngine } from '../video/video-engine';

/** What runs of the video */
export interface VideoRuntime {
    engine: VideoEngine;
    timers: TimerClock;
}

/**
 * Registers the methods of the service.
 * @returns the video engine, also used by the scenes and cues, and its timers
 */
export function registerVideoService(router: RequestRouter, bus: EventBus, session: ShowSession, inputs: () => Promise<VideoInput[]>, hardware: () => Hardware = machineHardware): VideoRuntime {
    // A project without video has no outputs to open: they stay in the project, unused
    const videoOf = (): ShowVideo | null => session.coversVideo() ? session.video() : null;
    const clock = new TimerClock();
    const engine = new VideoEngine(videoOf, (compositions) => bus.emit('video.stateChanged', { compositions }), () => clock.snapshot(), hardware);
    const timersChanged = (): Record<string, TimerState> => {
        const states = clock.snapshot();
        bus.emit('video.timersChanged', { states });
        engine.refresh();
        return states;
    };

    session.onContentChange((part) => {
        if (part === 'all') {
            clock.clear();
            engine.reset();
            engine.sync();
            bus.emit('video.changed', {});
        } else if (part === 'video' || part === 'contexts') {
            clock.keep(new Set(session.video().timers.map((timer) => timer.id)));
            engine.sync();
            engine.refresh();
            bus.emit('video.changed', {});
        }
    });

    // Live data of the dynamic texts: current cue and song playing
    let cueId: string | null = null;
    let songId: string | null = null;
    const updateContext = (): void => {
        if (session.summary() === null) {
            engine.setContext({ cue: '', song: '' });
            return;
        }
        const memories = session.memories();
        const cue = memories.cues.find((item) => item.id === cueId);
        const scene = memories.scenes.find((item) => item.id === cue?.scene);
        engine.setContext({
            cue: cue === undefined ? '' : cue.note !== '' ? cue.note : scene?.name ?? '',
            song: session.audio().items.find((item) => item.id === songId)?.name ?? ''
        });
    };
    bus.addSink((message) => {
        if (message.event === 'cues.stateChanged') {
            cueId = (message.payload as { state: { current: string | null } }).state.current;
            updateContext();
        } else if (message.event === 'audio.stateChanged') {
            songId = (message.payload as { state: { item: string | null } }).state.item;
            updateContext();
        } else if (message.event === 'memories.changed' || message.event === 'audio.changed') {
            updateContext();
        }
    });

    const update = (change: (video: ShowVideo) => ShowVideo): ShowVideo => {
        session.setVideo(change(session.video()));
        return session.video();
    };
    const outputData = (input: Record<string, unknown>, current: VideoOutputConfig): VideoOutputConfig => {
        const value = (field: 'x' | 'y' | 'stack', min: number, max: number): number => {
            if (input[field] === undefined) {
                return current[field];
            }
            const number = requireInteger(input, field);
            if (number < min || number > max) {
                throw new EngineError('invalid-params', `Invalid field "${field}"`);
            }
            return number;
        };
        const name = optionalString(input, 'name');
        const kind = optionalString(input, 'kind') as OutputKind | undefined;
        if (kind !== undefined && !OUTPUT_KINDS.includes(kind)) {
            throw new EngineError('invalid-params', 'Invalid field "kind"');
        }
        const surface = knownSurface(optionalString(input, 'surface') ?? current.surface);
        if (surface.id !== current.surface && (surface.simple !== undefined || knownSurface(current.surface).simple !== undefined)) {
            throw new EngineError('invalid-params', 'A simple surface has its one output');
        }
        return {
            ...current,
            kind: kind ?? current.kind,
            name: name === undefined ? current.name : name.trim().slice(0, 60) || current.name,
            enabled: typeof input.enabled === 'boolean' ? input.enabled : current.enabled,
            display: optionalString(input, 'display') ?? current.display,
            fullscreen: typeof input.fullscreen === 'boolean' ? input.fullscreen : current.fullscreen,
            x: value('x', 0, 16384),
            y: value('y', 0, 16384),
            surface: surface.id,
            area: input.area === undefined ? current.area : normalizeArea(input.area, surface),
            stack: value('stack', 0, 99),
            mirror: typeof input.mirror === 'boolean' ? input.mirror : current.mirror,
            rotate: typeof input.rotate === 'boolean' ? input.rotate : current.rotate
        };
    };
    const knownSurface = (id: string): VideoSurface => {
        const surface = session.video().surfaces.find((item) => item.id === id);
        if (surface === undefined) {
            throw new EngineError('invalid-params', `Video surface not found: ${id}`);
        }
        return surface;
    };

    // A surface all on one output: its screen, or a fixed resolution
    router.register('video.addSimpleSurface', (params) => {
        const input = requireObject(params);
        const name = requireString(input, 'name').trim().slice(0, 60) || 'Surface';
        const kind = requireChoice(input, 'kind', ['screen', 'projector', 'ledwall'] as const);
        const display = input.display === null ? null : optionalString(input, 'display') ?? '';
        const video = session.video();
        if (video.surfaces.length >= MAX_SURFACES || video.outputs.length >= MAX_VIDEO_OUTPUTS) {
            throw new EngineError('too-many-outputs', 'No more video outputs');
        }
        const pixels = display === null
            ? { width: requireInteger(input, 'width'), height: requireInteger(input, 'height') }
            : screenPixels(display) ?? { width: 1920, height: 1080 };
        if (pixels.width < 64 || pixels.height < 64 || pixels.width > 16384 || pixels.height > 16384) {
            throw new EngineError('invalid-params', 'Invalid resolution');
        }
        const surface = normalizeSurface({ id: randomUUID(), name, ...simpleMeasures(pixels), simple: display === null ? 'fixed' : 'screen' }) as VideoSurface;
        const output = coverSurface<VideoOutputConfig>({
            id: randomUUID(), name, kind, enabled: false, display: display ?? '', fullscreen: true, x: 0, y: 0, surface: surface.id,
            area: normalizeArea(undefined, surface), density: { ...DEFAULT_DENSITY }, stack: video.outputs.length,
            grid: flatGrid(), masks: [], blend: noBlend(), mirror: false, rotate: false
        }, surface);
        // In a project with a map of this computer the screen chosen goes into it
        const result = update((current) => ({ ...current, surfaces: [...current.surfaces, surface], outputs: [...current.outputs, output] }));
        followDisplays();
        return result;
    });

    router.register('video.addSurface', (params) => {
        const name = requireString(requireObject(params), 'name');
        if (session.video().surfaces.length >= MAX_SURFACES) {
            throw new EngineError('invalid-params', 'No more video surfaces');
        }
        const surface = normalizeSurface({ id: randomUUID(), name, ...NEW_SURFACE }) as VideoSurface;
        return update((video) => ({ ...video, surfaces: [...video.surfaces, surface] }));
    });

    router.register('video.updateSurface', (params) => {
        const input = requireObject(params);
        // A copy: the one of the session is not changed in place
        const current = { ...knownSurface(requireString(input, 'id')) };
        // "measured" turns a simple surface into one measured by hand
        if (input.measured === true) {
            delete current.simple;
        }
        const surface = normalizeSurface({ ...current, name: optionalString(input, 'name')?.trim() || current.name, width: input.width ?? current.width, height: input.height ?? current.height }) as VideoSurface;
        return update((video) => ({ ...video, surfaces: video.surfaces.map((item) => item.id === surface.id ? surface : item) }));
    });

    // The outputs and the presets of a surface go away with it
    router.register('video.removeSurface', (params) => {
        const { id } = knownSurface(requireString(requireObject(params), 'id'));
        return update((video) => ({ ...video, surfaces: video.surfaces.filter((item) => item.id !== id), outputs: video.outputs.filter((output) => output.surface !== id), presets: video.presets.filter((preset) => preset.surface !== id) }));
    });

    const screenPixels = (id: string): { width: number; height: number } | null => {
        const displays = hardware().listDisplays();
        const display = displays.find((item) => item.id === id) ?? displays.find((item) => item.primary);
        return display === undefined ? null : { width: display.width, height: display.height };
    };
    /**
     * Brings the simple surfaces that follow a screen to its pixels, in the map
     * of this computer: the project is not changed by the screens plugged in.
     */
    function followDisplays(): void {
        if (session.summary() === null || !session.hasHardwareMap) {
            return;
        }
        const map = currentHardwareMap(session);
        let changed = false;
        for (const surface of session.video().surfaces.filter((item) => item.simple === 'screen')) {
            const output = session.video().outputs.find((item) => item.surface === surface.id);
            const pixels = output === undefined ? null : screenPixels(map.video[output.id]?.display ?? '');
            const stored = session.hardwareMap().video[output?.id ?? '']?.size;
            if (output !== undefined && pixels !== null && (stored?.width !== pixels.width || stored.height !== pixels.height)) {
                map.video[output.id] = { ...map.video[output.id], size: pixels };
                changed = true;
            }
        }
        if (changed) {
            session.setHardwareMap(map);
            bus.emit('hardware.changed', {});
        }
    }
    hardware().onDisplaysChanged?.(followDisplays);
    session.onContentChange((part) => {
        // Also after another screen is chosen in the map; once up to date nothing changes
        if (part === 'all' || part === 'video') {
            queueMicrotask(followDisplays);
        }
    });

    router.register('video.get', () => session.video());
    router.register('video.getState', () => engine.compositions());
    router.register('video.getOnAir', () => engine.onAir());
    router.register('video.listDisplays', () => hardware().listDisplays());
    router.register('video.listInputs', () => inputs());

    router.register('video.addOutput', (params) => {
        const input = requireObject(params);
        if (session.video().outputs.length >= MAX_VIDEO_OUTPUTS) {
            throw new EngineError('too-many-outputs', 'No more video outputs');
        }
        const surface = knownSurface(requireString(input, 'surface'));
        if (surface.simple !== undefined) {
            throw new EngineError('invalid-params', 'A simple surface has its one output');
        }
        const base: VideoOutputConfig = {
            id: randomUUID(), name: requireString(input, 'name'), kind: 'screen', enabled: false, display: '', fullscreen: true,
            x: 0, y: 0, surface: surface.id, area: normalizeArea(undefined, surface), density: { ...DEFAULT_DENSITY }, stack: session.video().outputs.length, grid: flatGrid(), masks: [], blend: noBlend(), mirror: false, rotate: false
        };
        const output = outputData(input, base);
        return update((video) => ({ ...video, outputs: [...video.outputs, output] }));
    });

    router.register('video.updateOutput', (params) => {
        const input = requireObject(params);
        const id = requireString(input, 'id');
        const current = session.video().outputs.find((output) => output.id === id);
        if (current === undefined) {
            throw new EngineError('video-output-not-found', `Video output not found: ${id}`);
        }
        const output = outputData(input, current);
        return update((video) => ({ ...video, outputs: video.outputs.map((item) => item.id === id ? output : item) }));
    });

    const knownOutput = (id: string): VideoOutputConfig => {
        const output = session.video().outputs.find((item) => item.id === id);
        if (output === undefined) {
            throw new EngineError('video-output-not-found', `Video output not found: ${id}`);
        }
        return output;
    };

    router.register('video.setMapping', (params) => {
        const input = requireObject(params);
        const { id } = knownOutput(requireString(input, 'id'));
        const mapping = normalizeMapping(input.mapping);
        update((video) => ({ ...video, outputs: video.outputs.map((item) => item.id === id ? { ...item, ...mapping } : item) }));
        return undefined;
    });

    router.register('video.setTestPattern', (params) => {
        const input = requireObject(params);
        engine.setTestPattern(knownOutput(requireString(input, 'id')).id, input.on === true);
        return undefined;
    });

    router.register('video.getTestPatterns', () => engine.testPatterns());

    router.register('video.removeOutput', (params) => {
        const id = requireString(requireObject(params), 'id');
        return update((video) => ({ ...video, outputs: video.outputs.filter((output) => output.id !== id) }));
    });

    router.register('video.saveGobo', (params) => {
        const input = requireObject(params);
        const gobo = normalizeGobo(input.gobo);
        if (gobo === null) {
            throw new EngineError('invalid-params', 'Invalid text gobo');
        }
        return update((video) => {
            const exists = video.gobos.some((item) => item.id === gobo.id);
            if (!exists && video.gobos.length >= MAX_GOBOS) {
                throw new EngineError('too-many-gobos', 'No more text gobos');
            }
            return { ...video, gobos: exists ? video.gobos.map((item) => item.id === gobo.id ? gobo : item) : [...video.gobos, gobo] };
        });
    });

    router.register('video.deleteGobo', (params) => {
        const id = requireString(requireObject(params), 'id');
        return update((video) => ({ ...video, gobos: video.gobos.filter((item) => item.id !== id) }));
    });

    router.register('video.saveTimer', (params) => {
        const timer = normalizeTimer(requireObject(params).timer);
        if (timer === null) {
            throw new EngineError('invalid-params', 'Invalid timer');
        }
        return update((video) => {
            const exists = video.timers.some((item) => item.id === timer.id);
            if (!exists && video.timers.length >= MAX_TIMERS) {
                throw new EngineError('too-many-timers', 'No more timers');
            }
            return { ...video, timers: exists ? video.timers.map((item) => item.id === timer.id ? timer : item) : [...video.timers, timer] };
        });
    });

    router.register('video.deleteTimer', (params) => {
        const id = requireString(requireObject(params), 'id');
        return update((video) => ({ ...video, timers: video.timers.filter((item) => item.id !== id) }));
    });

    router.register('video.getTimers', () => clock.snapshot());

    router.register('video.timerCommand', (params) => {
        const input = requireObject(params);
        const id = requireString(input, 'id');
        if (!session.video().timers.some((timer) => timer.id === id)) {
            throw new EngineError('timer-not-found', `Timer not found: ${id}`);
        }
        clock.command(id, requireChoice(input, 'action', TIMER_ACTIONS));
        return timersChanged();
    });

    router.register('video.savePreset', (params) => {
        const preset = normalizeVideoPreset(requireObject(params).preset);
        if (preset === null) {
            throw new EngineError('invalid-params', 'Invalid video preset');
        }
        return update((video) => {
            if (!video.surfaces.some((surface) => surface.id === preset.surface)) {
                throw new EngineError('surface-not-found', `Surface not found: ${preset.surface}`);
            }
            const exists = video.presets.some((item) => item.id === preset.id);
            if (!exists && video.presets.length >= MAX_VIDEO_PRESETS) {
                throw new EngineError('invalid-params', 'No more video presets');
            }
            return { ...video, presets: exists ? video.presets.map((item) => item.id === preset.id ? preset : item) : [...video.presets, preset] };
        });
    });

    router.register('video.deletePreset', (params) => {
        const id = requireString(requireObject(params), 'id');
        return update((video) => ({ ...video, presets: video.presets.filter((item) => item.id !== id) }));
    });

    router.register('video.setPreview', (params) => {
        const input = requireObject(params);
        const { preset } = input;
        engine.setPreview(requireString(input, 'surface'), preset === null ? null : requireString(input, 'preset'));
        return undefined;
    });

    router.register('video.take', (params) => {
        const input = requireObject(params ?? {});
        const duration = input.duration === undefined ? null : requireNumber(input, 'duration');
        if (duration !== null && (duration < 0 || duration > MAX_TRANSITION_SECONDS)) {
            throw new EngineError('invalid-params', 'Invalid field "duration"');
        }
        engine.take(optionalString(input, 'surface') ?? null, duration);
        return undefined;
    });

    router.register('video.setBar', (params) => {
        const input = requireObject(params);
        const position = requireNumber(input, 'position');
        engine.setBar(requireString(input, 'surface'), Math.max(0, Math.min(1, position)));
        return undefined;
    });

    router.register('video.getTransition', () => engine.settings());

    router.register('video.setTransition', (params) => {
        const settings = normalizeTransition(requireObject(params).settings);
        engine.setSettings(settings);
        bus.emit('video.transitionChanged', { settings });
        return settings;
    });

    return { engine, timers: clock };
}
