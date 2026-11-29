/**
 * Transitions of the video switcher (decided by the human on 2026-11-29):
 * cut, crossfade, through black or a color, wipe and slide with a direction.
 * Each one says, for a progress from 0 to 1, where the outgoing and the
 * incoming picture are, so that a timed Take and the T-bar look the same.
 */

import type { Crop } from './mapping.js';

export type TransitionKind = 'cut' | 'mix' | 'dip' | 'wipe' | 'slide';
export const TRANSITION_KINDS: readonly TransitionKind[] = ['cut', 'mix', 'dip', 'wipe', 'slide'];

/** Where a wipe or a slide moves to */
export type TransitionDirection = 'left' | 'right' | 'up' | 'down';
export const TRANSITION_DIRECTIONS: readonly TransitionDirection[] = ['left', 'right', 'up', 'down'];

export interface Transition {
    kind: TransitionKind;
    direction: TransitionDirection;
    /** Color gone through by "dip" */
    color: string;
}

/** What Take uses: the transition and its time */
export interface SwitcherSettings extends Transition {
    /** Seconds */
    duration: number;
}

export const MAX_TRANSITION_SECONDS = 60;
export const DEFAULT_TRANSITION: SwitcherSettings = { kind: 'mix', direction: 'right', color: '#000000', duration: 1 };

/** One of the two pictures during a transition */
export interface Deck {
    opacity: number;
    /** Moved from its place, in parts of the picture */
    x: number;
    y: number;
    /** Part of the output where it shows */
    clip: Crop;
}

export const FULL_DECK: Deck = { opacity: 1, x: 0, y: 0, clip: { x: 0, y: 0, width: 1, height: 1 } };

export interface TransitionFrame {
    outgoing: Deck;
    incoming: Deck;
    /** Opacity of the color over both */
    veil: number;
}

/** The part of the picture from one fraction to another, along a direction */
function band(direction: TransitionDirection, from: number, to: number): Crop {
    switch (direction) {
        case 'right': return { x: from, y: 0, width: to - from, height: 1 };
        case 'left': return { x: 1 - to, y: 0, width: to - from, height: 1 };
        case 'down': return { x: 0, y: from, width: 1, height: to - from };
        case 'up': return { x: 0, y: 1 - to, width: 1, height: to - from };
    }
}

export function transitionFrame({ kind, direction }: Transition, progress: number): TransitionFrame {
    const p = Math.max(0, Math.min(1, progress));
    const shown = (opacity: number): Deck => ({ ...FULL_DECK, opacity });
    switch (kind) {
        case 'cut': return { outgoing: shown(p < 1 ? 1 : 0), incoming: shown(p < 1 ? 0 : 1), veil: 0 };
        case 'mix': return { outgoing: shown(1 - p), incoming: shown(p), veil: 0 };
        case 'dip': return { outgoing: shown(p < 0.5 ? 1 : 0), incoming: shown(p < 0.5 ? 0 : 1), veil: 1 - Math.abs(2 * p - 1) };
        case 'wipe': return {
            outgoing: { ...FULL_DECK, clip: band(direction, p, 1) },
            incoming: { ...FULL_DECK, clip: band(direction, 0, p) },
            veil: 0
        };
        case 'slide': {
            // The new picture pushes the old one out
            const sign = direction === 'right' || direction === 'down' ? 1 : -1;
            const along = (offset: number): Partial<Deck> => direction === 'left' || direction === 'right' ? { x: sign * offset } : { y: sign * offset };
            return { outgoing: { ...FULL_DECK, ...along(p) }, incoming: { ...FULL_DECK, ...along(p - 1) }, veil: 0 };
        }
    }
}

export function normalizeTransition(value: unknown): SwitcherSettings {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof SwitcherSettings, unknown>>;
    const duration = typeof input.duration === 'number' && Number.isFinite(input.duration) ? input.duration : DEFAULT_TRANSITION.duration;
    return {
        kind: TRANSITION_KINDS.includes(input.kind as TransitionKind) ? input.kind as TransitionKind : DEFAULT_TRANSITION.kind,
        direction: TRANSITION_DIRECTIONS.includes(input.direction as TransitionDirection) ? input.direction as TransitionDirection : DEFAULT_TRANSITION.direction,
        color: typeof input.color === 'string' && /^#[0-9a-f]{6}$/i.test(input.color) ? input.color.toLowerCase() : DEFAULT_TRANSITION.color,
        duration: Math.max(0, Math.min(MAX_TRANSITION_SECONDS, duration))
    };
}
