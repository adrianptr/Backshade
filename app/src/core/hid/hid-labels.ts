/**
 * Short text on a key of a device of keys (Stream Deck): the name of the
 * scene, chaser, EFX, group or timer a key drives, or the name of its action.
 * The keys have no room for long texts, and the engine has no language
 * files, so the actions are named in English.
 */

import type { MidiTarget } from '../../shared/midi/midi';
import type { ShowDocument } from '../../shared/show/show-document';

const CAPITALS = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Text of a target.
 * @param document - The open show, whose names are used
 */
export function targetLabel(target: MidiTarget, document: ShowDocument): string {
    switch (target.kind) {
        case 'scene': return document.memories.scenes.find((item) => item.id === target.id)?.name ?? '?';
        case 'chaser': return document.memories.chasers.find((item) => item.id === target.id)?.name ?? '?';
        case 'efx': return document.efx.efx.find((item) => item.id === target.id)?.name ?? '?';
        case 'group': return document.patch.groups.find((item) => item.id === target.id)?.name ?? '?';
        case 'timer': return document.video.timers.find((item) => item.id === target.id)?.name ?? '?';
        case 'master': return target.master === 'grand' ? 'Grand master' : `Master ${target.master}`;
        case 'channel': return `Ch ${target.universe}.${target.channel}`;
        case 'desk': return target.action === 'fullOn' ? 'Full on' : CAPITALS(target.action);
        case 'cue': return `Cue ${target.action}`;
        case 'audio': return `Audio ${target.action}`;
        case 'timeline': return `Timeline ${target.action}`;
        case 'switcher': return target.action === 'take' ? 'Take' : 'T-bar';
        case 'none': return '';
    }
}
