/**
 * Player of the timelines: the shared clock of light, audio and video
 * (Phase 8.5). One timeline is loaded at a time; while it plays, at every
 * tick the light clips set the level of their scene or chaser, the audio
 * clips play on their tracks, the video clips put their preset on their output, and the
 * automation curves set masters, groups and scenes. Loop, go mode (pause
 * at the stop markers, Go and Back between markers) and the end of the
 * timeline are handled here.
 */

import type { TimelineSnapshot } from '../../shared/live/live-snapshot';
import type { SharedTempo } from '../../shared/console/memories';
import { beatLength, clipLevel, curveValue, type Clip, type ShowTimelines, type Timeline, type TimelineState, type Track } from '../../shared/timeline/timeline';
import type { GridMaster } from '../../shared/grid/grid';
import type { MemoryPlayer } from '../console/memory-player';
import type { VideoEngine } from '../video/video-engine';
import { RemoteClips, type RemoteSink } from './remote-clips';
import type { TimelineAudio } from './timeline-audio';

/** Where the automation curves send their values */
export interface AutomationSink {
    master(master: GridMaster, level: number): void;
    group(id: string, level: number): void;
    scene(id: string, level: number): void;
}

/** What the player needs from the rest of the engine */
export interface TimelinePlayerContext {
    timelines: () => ShowTimelines | null;
    memory: MemoryPlayer;
    video: VideoEngine;
    audio: TimelineAudio;
    automation: AutomationSink;
    onState: (state: TimelineState) => void;
    /** Recalls a scene of an external mixer (mixer tracks) */
    recallMixer?: (mixer: string, number: number) => void;
    /** Starts and stops a movement effect (EFX clips of the light tracks) */
    setEfx?: (id: string, on: boolean) => void;
}

const TICK_MS = 25;
// While playing, Back goes to the marker before the one just passed within this time
const BACK_GRACE = 1;

export class TimelinePlayer {
    private readonly context: TimelinePlayerContext;
    private timelineId: string | null = null;
    private playing = false;
    /** Position when playback started, and the clock time of the start */
    private basePosition = 0;
    private startedAt = 0;
    private lastPosition = 0;
    private loop: { start: number; end: number } | null = null;
    private goMode = false;
    private timer: NodeJS.Timeout | null = null;
    private readonly lightClips = new Set<string>();
    /** EFX started by the clips under the playhead: clip to EFX */
    private readonly efxClips = new Map<string, string>();
    /** Video clip on air on each track */
    private readonly videoTracks = new Map<string, { clip: string; output: string; fadeOut: number }>();
    private readonly automation = new Map<string, number>();
    /** Clips of the tracks of the directed clients */
    private readonly remote = new RemoteClips();

    constructor(context: TimelinePlayerContext) {
        this.context = context;
    }

    /** Link to the clients of a Direction, set once the engine is up */
    setRemote(sink: RemoteSink | null): void {
        this.remote.setSink(sink);
    }

    /** Tracks of the clients that play something: not muted, not folders */
    private remoteTracks(): Track[] {
        const timeline = this.context.timelines()?.timelines.find((item) => item.id === this.timelineId) ?? null;
        return timeline === null ? [] : timeline.tracks.filter((track) => track.client !== '' && track.kind !== 'folder' && !this.muted(timeline, track));
    }

    state(): TimelineState {
        return {
            timeline: this.timelineId,
            playing: this.playing,
            position: this.position(),
            sentAt: Date.now(),
            loop: this.loop,
            goMode: this.goMode
        };
    }

    /**
     * Timeline loaded, with the tracks this computer plays: those of this
     * project. The tracks of the clients are sent to them (25.4).
     */
    current(): Timeline | null {
        const timeline = this.context.timelines()?.timelines.find((item) => item.id === this.timelineId) ?? null;
        return timeline === null ? null : { ...timeline, tracks: timeline.tracks.filter((track) => track.client === '') };
    }

    /** Scene or chaser played by a light clip of the loaded timeline */
    clipTarget(id: string): { kind: 'scene' | 'chaser'; id: string } | null {
        for (const track of this.current()?.tracks ?? []) {
            const clip = track.clips.find((item) => item.id === id);
            if (clip !== undefined && (clip.source.kind === 'scene' || clip.source.kind === 'chaser')) {
                return { kind: clip.source.kind, id: clip.source.id };
            }
        }
        return null;
    }

    /**
     * Loads a timeline, stopped at its start.
     */
    load(id: string | null): void {
        this.stop();
        this.timelineId = id;
        this.basePosition = 0;
        this.lastPosition = 0;
        this.loop = null;
        this.announce();
    }

    play(): void {
        const timeline = this.current();
        if (timeline === null || this.playing) {
            return;
        }
        if (this.basePosition >= timeline.length) {
            this.basePosition = 0;
        }
        this.playing = true;
        this.startedAt = performance.now();
        this.lastPosition = this.basePosition;
        this.context.audio.applyOutputs(timeline, (track) => this.muted(timeline, track));
        this.timer = setInterval(() => this.tick(), TICK_MS);
        this.apply(this.basePosition, true);
        this.recallClips(timeline, this.basePosition, this.basePosition, true);
        this.remote.jump(this.remoteTracks(), this.basePosition);
        this.announce();
    }

    /**
     * Playback goes on from a picture of another player and the clients
     * already run what is under the playhead (a Direction that takes over):
     * only what comes next is sent to them.
     */
    adoptRemote(): void {
        if (this.playing) {
            this.remote.adopt(this.remoteTracks(), this.position());
        }
    }

    /** Pauses at the current position: lights and video stay as they are */
    pause(): void {
        if (!this.playing) {
            return;
        }
        this.basePosition = this.position();
        this.playing = false;
        this.stopTimer();
        this.context.audio.stopAll();
        this.remote.release();
        this.announce();
    }

    /**
     * Go: playback continues (in go mode up to the next stop marker).
     * Pressed while playing it does nothing, so a double press never skips
     * a part of the show.
     */
    go(): void {
        this.play();
    }

    /**
     * Back: the playhead goes to the previous marker (to the start when
     * there is none), playing or paused as it was.
     */
    back(): void {
        const timeline = this.current();
        if (timeline === null) {
            return;
        }
        const before = this.position() - (this.playing ? BACK_GRACE : 0.001);
        const previous = timeline.markers.filter((marker) => marker.time < before).pop();
        this.locate(previous?.time ?? 0);
    }

    toggle(): void {
        if (this.playing) {
            this.pause();
        } else {
            this.play();
        }
    }

    /** Stops and goes back to the start: the clips of the timeline leave the outputs */
    stop(): void {
        this.playing = false;
        this.stopTimer();
        this.basePosition = 0;
        this.lastPosition = 0;
        this.release();
        this.announce();
    }

    /**
     * Moves the playhead; playback goes on from there.
     */
    locate(time: number): void {
        const timeline = this.current();
        const position = Math.max(0, Math.min(timeline?.length ?? 0, time));
        this.context.audio.stopAll();
        this.remote.release();
        this.basePosition = position;
        this.startedAt = performance.now();
        this.lastPosition = position;
        if (this.playing && timeline !== null) {
            this.apply(position, true);
            this.recallClips(timeline, position, position, true);
            this.remote.jump(this.remoteTracks(), position);
        }
        this.announce();
    }

    setLoop(loop: { start: number; end: number } | null): void {
        this.loop = loop !== null && loop.end > loop.start ? loop : null;
        this.announce();
    }

    setGoMode(on: boolean): void {
        this.goMode = on;
        this.announce();
    }

    /**
     * Follows a change of the timelines: a deleted timeline is unloaded, the
     * outputs of the audio tracks are applied again.
     */
    timelinesChanged(): void {
        const timeline = this.current();
        if (timeline === null && this.timelineId !== null) {
            this.load(null);
            return;
        }
        if (timeline !== null && this.playing) {
            this.context.audio.applyOutputs(timeline, (track) => this.muted(timeline, track));
            this.apply(this.position(), false);
        }
    }

    /**
     * Shared tempo for the chasers that follow it: tempo and beats of the
     * timeline while it plays, null otherwise.
     */
    tempo(): SharedTempo | null {
        const timeline = this.current();
        if (!this.playing || timeline === null) {
            return null;
        }
        return { bpm: timeline.bpm, beats: this.position() / beatLength(timeline) };
    }

    /** Position of the playhead, in seconds */
    position(): number {
        return this.playing ? this.basePosition + (performance.now() - this.startedAt) / 1000 : this.basePosition;
    }

    snapshot(): TimelineSnapshot {
        return { timeline: this.timelineId, playing: this.playing, position: this.position(), loop: this.loop, goMode: this.goMode, clips: [...this.lightClips], videoTracks: [...this.videoTracks] };
    }

    /** Takes the place of another player, its light clips already on the outputs */
    restore(snapshot: TimelineSnapshot, age: number): void {
        // Sound already playing at the right place goes on, as on a redundancy that took over
        if (!snapshot.playing || snapshot.timeline !== this.timelineId || Math.abs(snapshot.position + age / 1000 - this.position()) > 0.5) {
            this.context.audio.stopAll();
        }
        this.stopTimer();
        this.timelineId = snapshot.timeline;
        this.playing = snapshot.playing;
        this.loop = snapshot.loop;
        this.goMode = snapshot.goMode;
        this.basePosition = snapshot.position + (snapshot.playing ? age / 1000 : 0);
        this.startedAt = performance.now();
        this.lastPosition = this.basePosition;
        this.lightClips.clear();
        snapshot.clips.forEach((id) => this.lightClips.add(id));
        this.videoTracks.clear();
        snapshot.videoTracks.forEach(([track, place]) => this.videoTracks.set(track, place));
        const timeline = this.current();
        if (this.playing && timeline !== null) {
            // The clips of the sound start by themselves at the first tick
            this.context.audio.applyOutputs(timeline, (track) => this.muted(timeline, track));
            this.timer = setInterval(() => this.tick(), TICK_MS);
        }
    }

    private tick(): void {
        const timeline = this.current();
        if (timeline === null) {
            this.stop();
            return;
        }
        let position = this.position();
        if (this.loop !== null && position >= this.loop.end) {
            this.locate(this.loop.start);
            return;
        }
        if (this.goMode) {
            const marker = timeline.markers.find((item) => item.stop && item.time > this.lastPosition && item.time <= position);
            if (marker !== undefined) {
                // The clock starts again from the marker, so the pause keeps its time
                this.basePosition = marker.time;
                this.startedAt = performance.now();
                this.pause();
                return;
            }
        }
        if (position >= timeline.length) {
            position = timeline.length;
            this.apply(position, false);
            this.basePosition = position;
            this.playing = false;
            this.stopTimer();
            this.context.audio.stopAll();
            this.remote.release();
            this.announce();
            return;
        }
        this.recallClips(timeline, this.lastPosition, position, false);
        this.remote.advance(this.remoteTracks(), position);
        this.lastPosition = position;
        this.apply(position, false);
    }

    /**
     * Mixer tracks: a clip recalls its mixer scene when the playhead passes
     * its start; after a jump (play, locate, loop) the clip under the
     * playhead is recalled, so they follow the timeline.
     */
    private recallClips(timeline: Timeline, from: number, to: number, jumped: boolean): void {
        for (const track of timeline.tracks) {
            if (track.kind !== 'mixer' || this.muted(timeline, track)) {
                continue;
            }
            const clip = jumped
                ? track.clips.filter((item) => item.start <= to && to < item.start + item.duration).pop()
                : track.clips.filter((item) => item.start > from && item.start <= to).pop();
            if (clip?.source.kind === 'mixer' && track.mixer !== '') {
                this.context.recallMixer?.(track.mixer, clip.source.number);
            }
        }
    }

    /** A track is silent when it or one of its folders is muted */
    private muted(timeline: Timeline, track: Track): boolean {
        let current: Track | undefined = track;
        const seen = new Set<string>();
        while (current !== undefined && !seen.has(current.id)) {
            if (current.muted) {
                return true;
            }
            seen.add(current.id);
            current = current.parent === null ? undefined : timeline.tracks.find((item) => item.id === current?.parent);
        }
        return false;
    }

    /**
     * Applies the timeline at a position.
     * @param jumped - The playhead moved: audio clips start from their right point
     */
    private apply(position: number, jumped: boolean): void {
        const timeline = this.current();
        if (timeline === null) {
            return;
        }
        const lights = new Set<string>();
        const efx = new Map<string, string>();
        const audio = new Set<string>();
        const videoTracks = new Set<string>();
        for (const track of timeline.tracks) {
            if (track.kind === 'folder' || this.muted(timeline, track)) {
                continue;
            }
            if (track.kind === 'automation') {
                this.applyAutomation(track, position);
                continue;
            }
            if (track.kind === 'light') {
                for (const clip of track.clips) {
                    if (clip.source.kind === 'efx' && position >= clip.start && position < clip.start + clip.duration) {
                        efx.set(clip.id, clip.source.id);
                    }
                }
            }
            const active = track.clips.filter((clip) => clip.source.kind !== 'efx' && clipLevel(clip, position) > 0 || (clip.fadeIn === 0 && position >= clip.start && position < clip.start + clip.duration));
            if (track.kind === 'light') {
                for (const clip of active) {
                    lights.add(clip.id);
                    this.context.memory.setClipLevel(clip.id, Math.max(0.0001, clipLevel(clip, position)));
                }
            } else if (track.kind === 'audio') {
                for (const clip of active) {
                    audio.add(clip.id);
                    if (!this.context.audio.has(clip.id) || jumped) {
                        if (jumped) {
                            this.context.audio.stop(clip.id);
                        }
                        this.context.audio.start(track, clip, position);
                    }
                }
            } else if (track.kind === 'video' && track.output !== '') {
                const clip: Clip | undefined = track.clips.find((item) => position >= item.start && position < item.start + item.duration);
                // The fade out begins before the end, unless another clip follows at once
                const leaving = clip !== undefined && clip.fadeOut > 0 && position >= clip.start + clip.duration - clip.fadeOut
                    && !track.clips.some((item) => item !== clip && item.start <= clip.start + clip.duration + 0.05 && item.start >= clip.start + clip.duration - 0.05);
                if (clip?.source.kind === 'preset' && !leaving) {
                    videoTracks.add(track.id);
                    if (this.videoTracks.get(track.id)?.clip !== clip.id) {
                        this.context.video.setTimelinePreset(track.output, clip.source.preset, clip.fadeIn);
                    }
                    this.videoTracks.set(track.id, { clip: clip.id, output: track.output, fadeOut: clip.fadeOut });
                }
            }
        }
        for (const id of [...this.lightClips]) {
            if (!lights.has(id)) {
                this.context.memory.setClipLevel(id, 0);
            }
        }
        this.lightClips.clear();
        lights.forEach((id) => this.lightClips.add(id));
        this.applyEfx(efx);
        for (const id of this.context.audio.playing()) {
            if (!audio.has(id)) {
                this.context.audio.stop(id);
            }
        }
        for (const [trackId, shown] of [...this.videoTracks]) {
            if (!videoTracks.has(trackId)) {
                this.videoTracks.delete(trackId);
                // Another track may have taken the output meanwhile
                if (![...this.videoTracks].some(([other, item]) => videoTracks.has(other) && item.output === shown.output)) {
                    this.context.video.setTimelinePreset(shown.output, null, shown.fadeOut);
                }
            }
        }
    }

    /** Starts the EFX of the clips that came under the playhead and stops those whose clip is over */
    private applyEfx(now: Map<string, string>): void {
        for (const [clip, id] of [...this.efxClips]) {
            if (!now.has(clip)) {
                this.efxClips.delete(clip);
                // Another clip may keep the same EFX on
                if (![...now.values()].includes(id)) {
                    this.context.setEfx?.(id, false);
                }
            }
        }
        for (const [clip, id] of now) {
            if (!this.efxClips.has(clip)) {
                this.efxClips.set(clip, id);
                this.context.setEfx?.(id, true);
            }
        }
    }

    private applyAutomation(track: Track, position: number): void {
        const value = curveValue(track.points, position);
        const target = track.target;
        if (value === null || target === null) {
            return;
        }
        const last = this.automation.get(track.id);
        if (last !== undefined && Math.abs(last - value) < 0.002) {
            return;
        }
        this.automation.set(track.id, value);
        if (target.kind === 'master') {
            this.context.automation.master(target.master, value);
        } else if (target.kind === 'group') {
            this.context.automation.group(target.id, value);
        } else {
            this.context.automation.scene(target.id, value);
        }
    }

    /** Takes every clip of the timeline off the outputs */
    private release(): void {
        this.remote.release();
        for (const id of this.lightClips) {
            this.context.memory.setClipLevel(id, 0);
        }
        this.lightClips.clear();
        this.applyEfx(new Map());
        this.context.audio.stopAll();
        for (const { output } of this.videoTracks.values()) {
            this.context.video.setTimelinePreset(output, null, 0);
        }
        this.videoTracks.clear();
        this.automation.clear();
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
