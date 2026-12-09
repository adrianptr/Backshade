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

import type { DirectedCommand } from '../../shared/direction/direction';
import type { Clip, Track } from '../../shared/timeline/timeline';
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

interface Plan {
    start: DirectedCommand[];
    /** At the end of the clip */
    end: DirectedCommand[];
    /** When playback is paused or stopped while the clip is on air */
    release: DirectedCommand[];
}

/** Commands of a clip, nothing when the client cannot play it */
function plan(track: Track, clip: Clip): Plan | null {
    const source = clip.source;
    if (source.kind === 'scene' || source.kind === 'chaser') {
        const off: DirectedCommand[] = [{ method: 'memories.setActive', params: { kind: source.kind, id: source.id, on: false } }];
        return { start: [{ method: 'memories.setActive', params: { kind: source.kind, id: source.id, on: true } }], end: off, release: off };
    }
    if (source.kind === 'item') {
        // The item ends by itself; only a stop in the middle needs a command
        return { start: [{ method: 'audio.play', params: { id: source.item } }], end: [], release: [{ method: 'audio.stop' }] };
    }
    if (source.kind === 'preset' && track.output !== '') {
        const off: DirectedCommand[] = [
            { method: 'video.setPreview', params: { surface: track.output, preset: null } },
            { method: 'video.take', params: { surface: track.output, duration: clip.fadeOut } }
        ];
        return {
            start: [
                { method: 'video.setPreview', params: { surface: track.output, preset: source.preset } },
                { method: 'video.take', params: { surface: track.output, duration: clip.fadeIn } }
            ],
            end: off,
            release: off
        };
    }
    if (source.kind === 'mixer' && track.mixer !== '') {
        return { start: [{ method: 'mixers.recall', params: { mixer: track.mixer, number: source.number } }], end: [], release: [] };
    }
    return null;
}

export class RemoteClips {
    private sink: RemoteSink | null = null;
    /** Position up to which the commands were sent */
    private horizon = 0;
    /** Clips started and not ended, with what to do if playback stops */
    private readonly active = new Map<string, { client: string; release: DirectedCommand[] }>();
    /** Clients that were sent something since the last release */
    private readonly touched = new Set<string>();

    setSink(sink: RemoteSink | null): void {
        this.sink = sink;
    }

    /** Playback starts or jumps: the clips under the playhead start at once */
    jump(tracks: Track[], position: number): void {
        this.horizon = position;
        for (const track of tracks) {
            for (const clip of track.clips) {
                if (clip.start <= position && position < clip.start + clip.duration) {
                    const clipPlan = plan(track, clip);
                    if (clipPlan !== null) {
                        this.dispatch(track.client, 0, clipPlan.start);
                        this.active.set(clip.id, { client: track.client, release: clipPlan.release });
                    }
                }
            }
        }
    }

    /** Playback goes on: sends the starts and ends that fall within the lead */
    advance(tracks: Track[], position: number): void {
        const until = position + LEAD;
        const now = sessionTime();
        const events: Array<{ time: number; client: string; clip: string; commands: DirectedCommand[]; starts: Plan | null }> = [];
        for (const track of tracks) {
            for (const clip of track.clips) {
                const clipPlan = plan(track, clip);
                if (clipPlan === null) {
                    continue;
                }
                if (clip.start > this.horizon && clip.start <= until) {
                    events.push({ time: clip.start, client: track.client, clip: clip.id, commands: clipPlan.start, starts: clipPlan });
                }
                const end = clip.start + clip.duration;
                if (end > this.horizon && end <= until && (this.active.has(clip.id) || clip.start > this.horizon)) {
                    events.push({ time: end, client: track.client, clip: clip.id, commands: clipPlan.end, starts: null });
                }
            }
        }
        this.horizon = until;
        events.sort((a, b) => a.time - b.time);
        for (const event of events) {
            if (event.starts !== null) {
                this.active.set(event.clip, { client: event.client, release: event.starts.release });
            } else {
                this.active.delete(event.clip);
            }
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
