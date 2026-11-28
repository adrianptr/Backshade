/**
 * A second engine for a node of a session, working on a copy of the show: the
 * same services of the main one for lights, video, sound and mixers, with no
 * MIDI input. It computes the universes, shows the video outputs, and plays
 * and recalls what the node took.
 */

import type { LiveSnapshot } from '../../shared/session/live-snapshot';
import type { ShowDocument } from '../../shared/show/show-document';
import type { VideoOutputConfig } from '../../shared/video/video';
import { withStamp } from '../console/command-stamp';
import { FixtureLibrary } from '../fixtures/fixture-library';
import type { OutputEngine } from '../output/output-engine';
import type { BusRoute, PlaybackWindow } from '../playback/playback-window';
import { registerAudioService } from '../services/audio-service';
import { registerMixerService } from '../services/mixer-service';
import { registerAttributeService } from '../services/attribute-service';
import { registerConsoleService } from '../services/console-service';
import { registerCueService } from '../services/cue-service';
import { registerGroupService } from '../services/group-service';
import { registerMatrixService } from '../services/matrix-service';
import { registerMemoryService } from '../services/memory-service';
import { registerTimelineService } from '../services/timeline-service';
import { registerVideoService } from '../services/video-service';
import { ShowSession } from '../shows/show-session';
import { EventBus } from '../transport/event-bus';
import { requireObject, requireNumber, requireString, optionalBoolean } from '../transport/params';
import { RequestRouter } from '../transport/request-router';
import { collectLive, restoreLive, type LiveParts } from './live-parts';

/** What of the show is of this machine, and where it goes on it */
export interface ReplicaHardware {
    video: (id: string) => boolean;
    place: (output: VideoOutputConfig) => VideoOutputConfig;
    mixer: (id: string) => boolean;
    bus: BusRoute;
}

export class ReplicaEngine {
    private readonly router = new RequestRouter();
    private readonly bus = new EventBus();
    private readonly session = new ShowSession(() => undefined);
    private readonly parts: LiveParts;
    private readonly mixers: ReturnType<typeof registerMixerService>;

    constructor(folder: string, document: ShowDocument, private readonly output: OutputEngine, private readonly playback: PlaybackWindow, private readonly hardware: ReplicaHardware) {
        const { bus, session, router } = this;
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
        // Before the show opens, so nothing of other machines is heard or seen
        playback.setRoute(hardware.bus);
        playback.open();
        const audio = registerAudioService(router, bus, session, playback);
        const video = registerVideoService(router, bus, session, () => audio.videoInputs());
        video.engine.setHardware(hardware.video, hardware.place);
        const mixers = registerMixerService(router, bus, session, playback);
        mixers.setHardware(hardware.mixer);
        this.mixers = mixers;
        const player = registerMemoryService(router, bus, session, desk, output, matrices, audio, video.engine, mixers);
        const cues = registerCueService(router, bus, session, player);
        const timeline = registerTimelineService(router, bus, session, { memory: player, video: video.engine, playback, desk, output, groupLevels: groups, audio, mixers });
        this.parts = { output, desk, groups: groups.levels, matrices, player, cues, timeline, video: video.engine, timers: video.timers, audio };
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
        if (method === 'video.setMapping') {
            this.parts.video.clearMapping(requireString(requireObject(params), 'id'));
            return;
        }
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

    /**
     * Nothing moves on its own any more: what is on the outputs stays. What
     * is heard goes on to its end (decided by the human).
     * @param sound - This machine plays something, so the timeline goes on
     */
    hold(sound: boolean): void {
        this.parts.audio.stopFollowing();
        if (!sound) {
            this.parts.timeline.pause();
        }
        const { current, paused } = this.parts.cues.state();
        if (current !== null && !paused) {
            this.parts.cues.pause();
        }
    }

    /** The windows follow the outputs taken and their screens */
    syncScreens(): void {
        this.parts.video.sync();
    }

    /** The sound follows the outputs taken and their devices */
    syncSound(): void {
        this.playback.setRoute(this.hardware.bus);
    }

    dispose(): void {
        this.parts.timeline.stop();
        this.parts.cues.reset();
        this.parts.matrices.clear();
        this.parts.player.stopAll();
        this.parts.video.dispose();
        this.parts.audio.reset();
        this.mixers.close();
        // Long enough for the fades to start before the window goes
        setTimeout(() => this.playback.dispose(), 200);
        this.output.setContent(null);
        this.session.dispose();
    }
}
