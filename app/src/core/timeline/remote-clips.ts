/**
 * Clips of the tracks of the directed clients (25.4, decided by the human on
 * 2026-12-09: the Direction sends the clips one by one, at the exact instant
 * on the common clock). A little ahead of the playhead it sends each client
 * the commands of the clips that are about to start or end, with the instant
 * on the clock of this computer; the link turns it into the clock of the
 * client, so the latency of the network does not matter as long as the
 * command arrives before its instant. Pause, stop and jump make the clients
 * forget what was waiting and release what is on air.
 */

import type { DirectedCommand, RampTarget } from '../../shared/direction/direction';
import type { AutomationPoint, Clip, Track } from '../../shared/timeline/timeline';
import { clipLevel, curveValue } from '../../shared/timeline/timeline';
import { sessionTime } from '../network/clock';

/** What the Direction can do with the clients */
export interface RemoteSink {
    /** Sends commands to run at an instant of the session time of this computer (0: at once); false when the client is not linked */
    send(project: string, at: number, commands: DirectedCommand[]): boolean;
    /** The client forgets the commands waiting for their instant */
    cancel(project: string): void;
}

/** How far ahead of the playhead the commands are sent, in seconds */
const LEAD = 1;

/** A level that moves on the client in some seconds (25.4.1: fades of light clips, automation tracks) */
function ramp(target: RampTarget, from: number, to: number, seconds: number): DirectedCommand {
    return { method: 'automation.ramp', params: { target, from, to, seconds } };
}

/** What a clip or a piece of a curve asks of its client */
interface Plan {
    /** Where it begins and ends on the timeline, in seconds */
    start: number;
    end: number;
    /** Commands at instants of the timeline, in order */
    steps: Array<{ time: number; commands: DirectedCommand[] }>;
    /** Commands for a playhead that is already inside it */
    now(position: number): DirectedCommand[];
    /** When playback is paused or stopped while it is on air */
    release: DirectedCommand[];
}

/** Plan of a clip that plays the same from its start to its end, nothing when the client cannot play it */
function simple(clip: Clip, start: DirectedCommand[], end: DirectedCommand[], release: DirectedCommand[]): Plan {
    const stop = clip.start + clip.duration;
    return { start: clip.start, end: stop, steps: [{ time: clip.start, commands: start }, ...(end.length > 0 ? [{ time: stop, commands: end }] : [])], now: () => start, release };
}

/** Plan of a scene or chaser clip: with fades its level is ramped */
function light(clip: Clip, kind: 'scene' | 'chaser', id: string): Plan {
    const target: RampTarget = { kind, id };
    const stop = clip.start + clip.duration;
    if (clip.fadeIn <= 0 && clip.fadeOut <= 0) {
        const off: DirectedCommand[] = [{ method: 'memories.setActive', params: { kind, id, on: false } }];
        return simple(clip, [{ method: 'memories.setActive', params: { kind, id, on: true } }], off, off);
    }
    const off = [ramp(target, 0, 0, 0)];
    const steps: Plan['steps'] = [{ time: clip.start, commands: [clip.fadeIn > 0 ? ramp(target, 0, 1, clip.fadeIn) : ramp(target, 1, 1, 0)] }];
    if (clip.fadeOut > 0) {
        steps.push({ time: stop - clip.fadeOut, commands: [ramp(target, 1, 0, clip.fadeOut)] });
    }
    steps.push({ time: stop, commands: off });
    return {
        start: clip.start,
        end: stop,
        steps,
        now: (position) => {
            const level = clipLevel(clip, position);
            if (clip.fadeIn > 0 && position < clip.start + clip.fadeIn) {
                return [ramp(target, level, 1, clip.start + clip.fadeIn - position)];
            }
            if (clip.fadeOut > 0 && position >= stop - clip.fadeOut) {
                return [ramp(target, level, 0, stop - position)];
            }
            return [ramp(target, 1, 1, 0)];
        },
        release: off
    };
}

/** Commands of a clip, nothing when the client cannot play it */
function plan(track: Track, clip: Clip): Plan | null {
    const source = clip.source;
    if (source.kind === 'scene' || source.kind === 'chaser') {
        return light(clip, source.kind, source.id);
    }
    if (source.kind === 'efx') {
        const off: DirectedCommand[] = [{ method: 'efx.setActive', params: { id: source.id, on: false } }];
        return simple(clip, [{ method: 'efx.setActive', params: { id: source.id, on: true } }], off, off);
    }
    if (source.kind === 'item') {
        // The item ends by itself; only a stop in the middle needs a command
        return simple(clip, [{ method: 'audio.play', params: { id: source.item } }], [], [{ method: 'audio.stop' }]);
    }
    if (source.kind === 'preset' && track.output !== '') {
        const off: DirectedCommand[] = [
            { method: 'video.setPreview', params: { surface: track.output, preset: null } },
            { method: 'video.take', params: { surface: track.output, duration: clip.fadeOut } }
        ];
        return simple(clip, [
            { method: 'video.setPreview', params: { surface: track.output, preset: source.preset } },
            { method: 'video.take', params: { surface: track.output, duration: clip.fadeIn } }
        ], off, off);
    }
    if (source.kind === 'mixer' && track.mixer !== '') {
        return simple(clip, [{ method: 'mixers.recall', params: { mixer: track.mixer, number: source.number } }], [], []);
    }
    return null;
}

/** Plans of the pieces of an automation curve: each one a ramp from a point to the next */
function curve(track: Track): Array<{ key: string; plan: Plan }> {
    const target = track.target;
    if (target === null) {
        return [];
    }
    const points: readonly AutomationPoint[] = track.points;
    const result: Array<{ key: string; plan: Plan }> = [];
    for (let index = 1; index < points.length; index++) {
        const [t0, v0] = points[index - 1];
        const [t1, v1] = points[index];
        if (t1 > t0) {
            result.push({
                key: `${track.id}:${index}`,
                plan: {
                    start: t0,
                    end: t1,
                    steps: [{ time: t0, commands: [ramp(target, v0, v1, t1 - t0)] }],
                    now: (position) => [ramp(target, curveValue(points, position) ?? v0, v1, t1 - position)],
                    release: [{ method: 'automation.stop' }]
                }
            });
        }
    }
    return result;
}

/** The pieces a track plays, each with a key that tells it from the others */
function pieces(track: Track): Array<{ key: string; plan: Plan }> {
    if (track.kind === 'automation') {
        return curve(track);
    }
    return track.clips.flatMap((clip) => {
        const clipPlan = plan(track, clip);
        return clipPlan === null ? [] : [{ key: clip.id, plan: clipPlan }];
    });
}

export class RemoteClips {
    private sink: RemoteSink | null = null;
    /** Position up to which the commands were sent */
    private horizon = 0;
    /** Pieces started and not ended, with what to do if playback stops */
    private readonly active = new Map<string, { client: string; release: DirectedCommand[] }>();
    /** Clients that were sent something since the last release */
    private readonly touched = new Set<string>();

    setSink(sink: RemoteSink | null): void {
        this.sink = sink;
    }

    /** Playback starts or jumps: what is under the playhead starts at once */
    jump(tracks: Track[], position: number): void {
        this.horizon = position;
        for (const track of tracks) {
            for (const { key, plan: piece } of pieces(track)) {
                if (piece.start <= position && position < piece.end) {
                    this.dispatch(track.client, 0, piece.now(position));
                    this.active.set(key, { client: track.client, release: piece.release });
                }
            }
            // Before the first point and after the last one a curve stays at the value of the point
            if (track.kind === 'automation' && track.target !== null && track.points.length > 0 && (position < track.points[0][0] || position >= track.points[track.points.length - 1][0])) {
                const value = curveValue(track.points, position) ?? 0;
                this.dispatch(track.client, 0, [ramp(track.target, value, value, 0)]);
            }
        }
    }

    /**
     * Playback is already running on the clients (a redundancy of the
     * Direction took over): nothing is sent for what is under the playhead,
     * but it is released when playback stops and what comes next goes out as usual.
     */
    adopt(tracks: Track[], position: number): void {
        this.horizon = position;
        for (const track of tracks) {
            for (const { key, plan: piece } of pieces(track)) {
                if (piece.start <= position && position < piece.end) {
                    this.active.set(key, { client: track.client, release: piece.release });
                }
            }
        }
    }

    /** Playback goes on: sends the starts and ends that fall within the lead */
    advance(tracks: Track[], position: number): void {
        const until = position + LEAD;
        const now = sessionTime();
        const events: Array<{ time: number; client: string; commands: DirectedCommand[] }> = [];
        for (const track of tracks) {
            for (const { key, plan: piece } of pieces(track)) {
                for (const step of piece.steps) {
                    if (step.time > this.horizon && step.time <= until) {
                        events.push({ time: step.time, client: track.client, commands: step.commands });
                    }
                }
                if (piece.start > this.horizon && piece.start <= until) {
                    this.active.set(key, { client: track.client, release: piece.release });
                }
                if (piece.end > this.horizon && piece.end <= until) {
                    this.active.delete(key);
                }
            }
        }
        this.horizon = until;
        events.sort((a, b) => a.time - b.time);
        for (const event of events) {
            this.dispatch(event.client, now + (event.time - position) * 1000, event.commands);
        }
    }

    /** Playback stops or moves: what was waiting is forgotten and what is on air is released */
    release(): void {
        this.touched.forEach((client) => this.sink?.cancel(client));
        for (const { client, release } of this.active.values()) {
            this.dispatch(client, 0, release);
        }
        this.active.clear();
        this.touched.clear();
    }

    private dispatch(client: string, at: number, commands: DirectedCommand[]): void {
        if (commands.length === 0 || this.sink === null) {
            return;
        }
        this.touched.add(client);
        this.sink.send(client, at, commands);
    }
}
