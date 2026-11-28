/**
 * The parts of an engine that hold the running light show, and the picture of
 * it taken from the master and given to a node.
 */

import type { LiveSnapshot } from '../../shared/session/live-snapshot';
import type { CueStack } from '../console/cue-stack';
import type { GroupLevels } from '../console/group-levels';
import type { MemoryPlayer } from '../console/memory-player';
import type { PresetDesk } from '../console/preset-desk';
import type { MatrixLive } from '../matrix/matrix-live';
import type { OutputEngine } from '../output/output-engine';
import type { TimelinePlayer } from '../timeline/timeline-player';

export interface LightParts {
    output: OutputEngine;
    desk: PresetDesk;
    groups: GroupLevels;
    matrices: MatrixLive;
    player: MemoryPlayer;
    cues: CueStack;
    timeline: TimelinePlayer;
}

export function collectLive(parts: LightParts, at: number): LiveSnapshot {
    return {
        at,
        output: parts.output.levels(),
        mixer: parts.output.mixer.snapshot(),
        desk: parts.desk.snapshot(),
        groups: parts.groups.snapshot(),
        matrices: parts.matrices.snapshot(),
        player: parts.player.snapshot(),
        cues: parts.cues.snapshot(),
        timeline: parts.timeline.snapshot()
    };
}

/** @param age - Milliseconds passed since the picture */
export function restoreLive(parts: LightParts, live: LiveSnapshot, age: number): void {
    parts.output.setGrandMaster(live.output.grandMaster);
    parts.output.setBlackout(live.output.blackout);
    parts.output.setFullOn(live.output.fullOn);
    parts.desk.restore(live.desk);
    parts.groups.restore(live.groups);
    // Before the mixer: what draws at once is then put back in its order
    parts.timeline.restore(live.timeline, age);
    parts.matrices.restore(live.matrices, age);
    parts.output.mixer.restore(live.mixer);
    parts.player.restore(live.player, age);
    parts.cues.restore(live.cues, age);
}
