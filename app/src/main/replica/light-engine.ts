/**
 * A second engine for the lights only, working on a copy of a show: the same
 * services of the main one, with no window, sound, video, mixer or MIDI. A
 * node of a session runs it to compute the universes it took.
 */

import type { LiveSnapshot } from '../../shared/session/live-snapshot';
import type { ShowDocument } from '../../shared/show/show-document';
import type { AudioEngine } from '../audio/audio-engine';
import { withStamp } from '../console/command-stamp';
import { FixtureLibrary } from '../fixtures/fixture-library';
import type { OutputEngine } from '../output/output-engine';
import type { PlaybackWindow } from '../playback/playback-window';
import { registerAttributeService } from '../services/attribute-service';
import { registerConsoleService } from '../services/console-service';
import { registerCueService } from '../services/cue-service';
import { registerGroupService } from '../services/group-service';
import { registerMatrixService } from '../services/matrix-service';
import { registerMemoryService } from '../services/memory-service';
import { registerTimelineService } from '../services/timeline-service';
import { ShowSession } from '../shows/show-session';
import { EventBus } from '../transport/event-bus';
import { requireObject, requireNumber, optionalBoolean } from '../transport/params';
import { RequestRouter } from '../transport/request-router';
import type { VideoEngine } from '../video/video-engine';
import { collectLive, restoreLive, type LightParts } from './live-parts';

/** Parts that do nothing: on this machine only the lights run */
const silent = <T>(members: object = {}): T => new Proxy(members, {
    get: (target, name) => name in target ? (target as Record<PropertyKey, unknown>)[name] : () => undefined
}) as T;

export class LightEngine {
    private readonly router = new RequestRouter();
    private readonly session = new ShowSession(() => undefined);
    private readonly parts: LightParts;

    constructor(folder: string, document: ShowDocument, private readonly output: OutputEngine) {
        const bus = new EventBus();
        const session = this.session;
        const router = this.router;
        const library = new FixtureLibrary(() => session.summary()?.folder ?? null);
        session.onContentChange((part) => {
            if (part === 'all' || part === 'patch' || part === 'output') {
                this.output.setContent(session.summary() === null
                    ? null
                    : { patch: session.patch(), output: session.output(), lookup: (id) => library.find(id)?.definition });
            }
        });
        router.register('output.setGrandMaster', (params) => {
            output.setGrandMaster(requireNumber(requireObject(params), 'level'));
            return output.state();
        });
        router.register('output.setBlackout', (params) => {
            output.setBlackout(optionalBoolean(requireObject(params), 'on') === true);
            return output.state();
        });
        const desk = registerConsoleService(router, bus, session, library, output);
        registerAttributeService(router, bus, session, library, desk);
        const groups = registerGroupService(router, bus, session, output, desk);
        const matrices = registerMatrixService(router, bus, session, output, desk);
        const audio = silent<AudioEngine>({ state: () => ({ item: null }), videoInputs: () => [] });
        const video = silent<VideoEngine>({ programs: () => ({}) });
        const mixers = silent<{ recall: () => void }>();
        const player = registerMemoryService(router, bus, session, desk, output, matrices, audio, video, mixers);
        const cues = registerCueService(router, bus, session, player);
        const playback = silent<PlaybackWindow>();
        const timeline = registerTimelineService(router, bus, session, { memory: player, video, playback, desk, output, groupLevels: groups, audio, mixers });
        this.parts = { output, desk, groups: groups.levels, matrices, player, cues, timeline };
        session.open(folder);
        session.adopt(document);
    }

    /** Takes the content of the show of the master */
    adopt(document: ShowDocument): void {
        this.session.adopt(document);
    }

    restore(live: LiveSnapshot, age: number): void {
        restoreLive(this.parts, live, age);
    }

    collect(at: number): LiveSnapshot {
        return collectLive(this.parts, at);
    }

    /** Runs a command of the master, as of its instant */
    run(method: string, params: unknown, at: number): void {
        void withStamp(at, () => this.router.handle({ type: 'request', id: 0, method, params }, { transport: 'internal' }))
            .then((response) => {
                if (!response.ok) {
                    console.warn('Replicated command refused', method, response.error);
                }
            });
    }

    /** Follows the timeline of the master when it drifted away */
    follow(timeline: string | null, playing: boolean, position: number): void {
        const player = this.parts.timeline;
        const state = player.state();
        if (timeline === null) {
            return;
        }
        if (state.timeline !== timeline) {
            player.load(timeline);
        }
        if (!playing && state.playing) {
            if (position === 0) {
                player.stop();
                return;
            }
            player.pause();
        }
        if (Math.abs(player.position() - position) > 0.05) {
            player.locate(position);
        }
        if (playing && !player.state().playing) {
            player.play();
        }
    }

    dispose(): void {
        this.parts.timeline.stop();
        this.parts.cues.reset();
        this.parts.matrices.clear();
        this.parts.player.stopAll();
        this.output.setContent(null);
        this.session.dispose();
    }
}
