/**
 * Text of what a MIDI or OSC mapping drives, for the lists of the settings.
 */

import type { MemoriesSummary } from '../../shared/console/memories.js';
import type { MidiTarget } from '../../shared/midi/midi.js';
import { t } from '../i18n/i18n.js';

/**
 * Name of a target; scenes and chasers are named from the memories of the show.
 */
export function midiTargetText(target: MidiTarget, memories: MemoriesSummary): string {
    switch (target.kind) {
        case 'scene': return t('midi.targets.scene', { name: memories.scenes.find((scene) => scene.id === target.id)?.name ?? t('grid.missing') });
        case 'chaser': return t('midi.targets.chaser', { name: memories.chasers.find((chaser) => chaser.id === target.id)?.name ?? t('grid.missing') });
        case 'efx': return t('midi.targets.efx');
        case 'cue': return t(`grid.cueActions.${target.action}`);
        case 'master': return t(`grid.masters.${target.master}`);
        case 'group': return t('midi.targets.group');
        case 'channel': return t('grid.channelName', { universe: target.universe, channel: target.channel });
        case 'desk': return t(`grid.deskActions.${target.action}`);
        case 'audio': return t(`grid.audioActions.${target.action}`);
        case 'timer': return t('midi.targets.timer');
        case 'timeline': return t(`midi.timeline.${target.action}`);
        case 'switcher': return t(`midi.switcher.${target.action}`);
        case 'none': return '';
    }
}
