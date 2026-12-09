/**
 * The parts of an engine that hold the running show, and the picture of it
 * taken from a client and given to its redundancy (26.2, 26.3).
 */

import type { LiveSnapshot } from '../../shared/live/live-snapshot';
import type { AudioEngine } from '../audio/audio-engine';
import type { CueStack } from '../console/cue-stack';
import type { GroupLevels } from '../console/group-levels';
import type { EfxPlayer } from '../efx/efx-player';
import type { MemoryPlayer } from '../console/memory-player';
import type { PresetDesk } from '../console/preset-desk';
import type { MatrixLive } from '../matrix/matrix-live';
import type { OutputEngine } from '../output/output-engine';
import type { TimelinePlayer } from '../timeline/timeline-player';
import type { TimerClock } from '../video/timer-clock';
import type { VideoEngine } from '../video/video-engine';

export interface LiveParts {
    output: OutputEngine;
    desk: PresetDesk;
    groups: GroupLevels;
    matrices: MatrixLive;
    player: MemoryPlayer;
    cues: CueStack;
    timeline: TimelinePlayer;
    efx: EfxPlayer;
    video: VideoEngine;
    timers: TimerClock;
    audio: AudioEngine;
}

export function collectLive(parts: LiveParts, at: number): LiveSnapshot {
    return {
        at,
        output: parts.output.levels(),
        mixer: parts.output.mixer.snapshot(),
        desk: parts.desk.snapshot(),
        groups: parts.groups.snapshot(),
        matrices: parts.matrices.snapshot(),
        player: parts.player.snapshot(),
        cues: parts.cues.snapshot(),
        timeline: parts.timeline.snapshot(),
        efx: parts.efx.snapshot(),
        video: parts.video.snapshot(),
        timers: parts.timers.snapshot(),
        audio: parts.audio.snapshot()
    };
}

/** @param age - Milliseconds passed since the picture */
export function restoreLive(parts: LiveParts, live: LiveSnapshot, age: number): void {
    parts.output.setGrandMaster(live.output.grandMaster);
    parts.output.setBlackout(live.output.blackout);
    parts.output.setFullOn(live.output.fullOn);
    parts.audio.restore(live.audio, age);
    parts.timers.restore(live.timers, age);
    parts.video.restore(live.video, age);
    parts.desk.restore(live.desk);
    parts.groups.restore(live.groups);
    // Before the mixer: what draws at once is then put back in its order
    parts.timeline.restore(live.timeline, age);
    parts.matrices.restore(live.matrices, age);
    parts.output.mixer.restore(live.mixer);
    parts.efx.restore(Array.isArray(live.efx) ? live.efx : []);
    parts.player.restore(live.player, age);
    parts.cues.restore(live.cues, age);
}
