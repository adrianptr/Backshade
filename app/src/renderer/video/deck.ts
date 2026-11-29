/**
 * Decks of a picture: during a transition the outgoing and the incoming
 * composition, each with its place, and a color over them. The page shows
 * them with styles; what draws on canvases reads them here.
 */

import { FULL_DECK, type Deck } from '../../shared/video/transition.js';

export interface Veil {
    color: string;
    alpha: number;
}

const decks = new WeakMap<Element, Deck>();
const veils = new WeakMap<Element, Veil>();

const percent = (value: number): string => `${Math.round(value * 10000) / 100}%`;

/** Puts a composition in its place during a transition; null for the whole picture */
export function placeDeck(element: HTMLElement, deck: Deck | null): void {
    if (deck === null) {
        decks.delete(element);
        element.style.removeProperty('opacity');
        element.style.removeProperty('transform');
        element.style.removeProperty('clip-path');
        return;
    }
    decks.set(element, deck);
    const { clip, x, y } = deck;
    element.style.opacity = String(deck.opacity);
    element.style.transform = `translate(${percent(x)}, ${percent(y)})`;
    // The clip is on the output: taken back by the movement
    element.style.clipPath = `inset(${percent(clip.y - y)} ${percent(1 - clip.x - clip.width + x)} ${percent(1 - clip.y - clip.height + y)} ${percent(clip.x - x)})`;
}

export function setVeil(root: HTMLElement, element: HTMLElement, veil: Veil): void {
    veils.set(root, veil);
    element.style.background = veil.color;
    element.style.opacity = String(veil.alpha);
}

/** Compositions of a picture, bottom first, each with its place; a composition alone is its only deck */
export function decksOf(root: HTMLElement): Array<{ element: Element; deck: Deck }> {
    const inside = [...root.querySelectorAll(':scope > .composition')];
    return (inside.length === 0 ? [root] : inside).map((element) => ({ element, deck: decks.get(element) ?? FULL_DECK }));
}

export function veilOf(root: HTMLElement): Veil | null {
    const veil = veils.get(root);
    return veil === undefined || veil.alpha <= 0 ? null : veil;
}
