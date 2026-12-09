/**
 * timeline.* methods: the timelines of the open show (saved in the show,
 * timeline.changed) and the transport of the player (running session,
 * timeline.stateChanged). The interface edits a copy of a timeline and
 * sends it whole; the engine checks it.
 */

import { randomUUID } from 'node:crypto';
import type { RampTarget } from '../../shared/direction/direction';
import type { GridMaster } from '../../shared/grid/grid';
import { newTimeline, normalizeTimeline, readTarget, TIMELINE_LIMITS, type ShowTimelines, type Timeline } from '../../shared/timeline/timeline';
import type { MemoryPlayer } from '../console/memory-player';
import type { PresetDesk } from '../console/preset-desk';
import type { OutputEngine } from '../output/output-engine';
import type { Playback } from '../platform/hardware';
import type { ShowSession } from '../shows/show-session';
import { Ramps } from '../timeline/ramps';
import { TimelineAudio } from '../timeline/timeline-audio';
import type { EfxPlayer } from '../efx/efx-player';
import { TimelinePlayer } from '../timeline/timeline-player';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { optionalBoolean, requireChoice, requireNumber, requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';
import type { VideoEngine } from '../video/video-engine';
import type { GroupLevelAccess } from './group-service';
import type { MixerRecaller } from './mixer-service';

const ACTIONS = ['play', 'pause', 'toggle', 'stop', 'locate', 'go', 'back'] as const;

/** Parts of the engine played by the timelines */
export interface TimelineTargets {
    memory: MemoryPlayer;
    video: VideoEngine;
    playback: Playback;
    desk: PresetDesk;
    output: OutputEngine;
    groupLevels: GroupLevelAccess;
    /** External mixers, recalled by the mixer tracks */
    mixers: MixerRecaller;
    /** Movement effects, started by the EFX clips */
    efx: Pick<EfxPlayer, 'setActive'>;
}

/**
 * Registers the methods of the service.
 */
export function registerTimelineService(router: RequestRouter, bus: EventBus, session: ShowSession, targets: TimelineTargets): TimelinePlayer {
    const timelinesOf = (): ShowTimelines | null => session.summary() === null ? null : session.timelines();
    const audio = new TimelineAudio(targets.playback, () => session.covers('audio'));
    const automation = {
        // The masters move in every window too
        master: (master: GridMaster, level: number): void => {
            if (master === 'grand') {
                targets.output.setGrandMaster(level);
                bus.emit('output.stateChanged', { state: targets.output.state() });
            } else {
                targets.desk.setMaster(master, level);
                bus.emit('console.stateChanged', { state: targets.desk.getState() });
            }
        },
        group: (id: string, level: number): void => targets.groupLevels.set(id, level),
        scene: (id: string, level: number): void => targets.memory.setLevel('scene', id, level)
    };
    const player = new TimelinePlayer({
        timelines: timelinesOf,
        memory: targets.memory,
        video: targets.video,
        audio,
        automation,
        onState: (state) => bus.emit('timeline.stateChanged', { state }),
        setEfx: (id, on) => targets.efx.setActive(id, on),
        recallMixer: (mixer, number) => {
            if (session.covers('audio')) {
                targets.mixers.recall({ mixer, number });
            }
        }
    });
    targets.memory.setClipTarget((id) => player.clipTarget(id));
    targets.memory.setTempoSource(() => player.tempo());

    session.onContentChange((part) => {
        if (part === 'all') {
            player.load(session.summary() === null ? null : session.timelines().timelines[0]?.id ?? null);
            bus.emit('timeline.changed', {});
        } else if (part === 'timelines') {
            player.timelinesChanged();
            bus.emit('timeline.changed', {});
        } else if (part === 'contexts' && !session.covers('audio')) {
            audio.stopAll();
        }
    });

    const update = (change: (timelines: Timeline[]) => Timeline[]): ShowTimelines => {
        session.setTimelines({ timelines: change(session.timelines().timelines) });
        return session.timelines();
    };

    router.register('timeline.list', () => session.timelines());
    router.register('timeline.getState', () => player.state());

    router.register('timeline.create', (params) => {
        const name = requireString(requireObject(params), 'name').trim().slice(0, 60) || 'Timeline';
        if (session.timelines().timelines.length >= TIMELINE_LIMITS.timelines) {
            throw new EngineError('too-many-timelines', 'No more timelines');
        }
        const timeline = newTimeline(randomUUID(), name);
        const result = update((timelines) => [...timelines, timeline]);
        player.load(timeline.id);
        return result;
    });

    router.register('timeline.save', (params) => {
        const input = requireObject(params);
        const others = new Set<string>();
        const id = typeof (input.timeline as { id?: unknown } | undefined)?.id === 'string' ? (input.timeline as { id: string }).id : '';
        // Identifiers of the other timelines must stay unique
        for (const timeline of session.timelines().timelines) {
            if (timeline.id !== id) {
                others.add(timeline.id);
            }
        }
        const timeline = normalizeTimeline(input.timeline, others);
        if (timeline === null) {
            throw new EngineError('invalid-params', 'Invalid timeline');
        }
        return update((timelines) => timelines.some((item) => item.id === timeline.id)
            ? timelines.map((item) => item.id === timeline.id ? timeline : item)
            : [...timelines, timeline]);
    });

    router.register('timeline.delete', (params) => {
        const id = requireString(requireObject(params), 'id');
        return update((timelines) => timelines.filter((item) => item.id !== id));
    });

    router.register('timeline.load', (params) => {
        const id = requireString(requireObject(params), 'id');
        if (!session.timelines().timelines.some((item) => item.id === id)) {
            throw new EngineError('timeline-not-found', `Timeline not found: ${id}`);
        }
        player.load(id);
        return player.state();
    });

    router.register('timeline.transport', (params) => {
        const input = requireObject(params);
        const action = requireChoice(input, 'action', ACTIONS);
        switch (action) {
            case 'play': player.play(); break;
            case 'pause': player.pause(); break;
            case 'toggle': player.toggle(); break;
            case 'stop': player.stop(); break;
            case 'locate': player.locate(requireNumber(input, 'time')); break;
            case 'go': player.go(); break;
            case 'back': player.back(); break;
        }
        return player.state();
    });

    router.register('timeline.setOptions', (params) => {
        const input = requireObject(params);
        if (input.loop === null) {
            player.setLoop(null);
        } else if (input.loop !== undefined) {
            const loop = requireObject(input.loop);
            player.setLoop({ start: requireNumber(loop, 'start'), end: requireNumber(loop, 'end') });
        }
        const goMode = optionalBoolean(input, 'goMode');
        if (goMode !== undefined) {
            player.setGoMode(goMode);
        }
        return player.state();
    });

    // Ramps asked by a Direction for the tracks of this client (25.4.1)
    const ramps = new Ramps();
    const move = (target: RampTarget, level: number): void => {
        if (target.kind === 'master') {
            automation.master(target.master, level);
        } else if (target.kind === 'group') {
            automation.group(target.id, level);
        } else if (target.kind === 'scene') {
            automation.scene(target.id, level);
        } else {
            targets.memory.setLevel('chaser', target.id, level);
        }
    };
    router.register('automation.ramp', (params) => {
        const input = requireObject(params);
        const raw = typeof input.target === 'object' && input.target !== null ? input.target as { kind?: unknown; id?: unknown } : {};
        const target: RampTarget | null = raw.kind === 'chaser' && typeof raw.id === 'string' && raw.id !== '' ? { kind: 'chaser', id: raw.id } : readTarget(input.target);
        if (target === null) {
            throw new EngineError('invalid-params', 'Invalid target');
        }
        const level = (name: string): number => Math.max(0, Math.min(1, requireNumber(input, name)));
        const seconds = Math.max(0, Math.min(3600, requireNumber(input, 'seconds')));
        ramps.start(JSON.stringify(target), level('from'), level('to'), seconds, (value) => move(target, value));
        return undefined;
    });
    router.register('automation.stop', () => {
        ramps.stopAll();
        return undefined;
    });

    return player;
}
