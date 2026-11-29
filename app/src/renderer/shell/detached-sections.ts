/**
 * Sections detached from the main window, as the engine tells them, and the
 * section of this window when it is one of them. Outside the desktop
 * application nothing is detached.
 */

import { Emitter, type Unsubscribe } from '../../shared/framework/ts/index.js';
import { isDetachableSection, SECTION_PARAMETER, type DetachableSection } from '../../shared/window/detached-sections.js';
import { showError } from '../dialogs/show-error.js';
import { engine, isRemote } from '../transport/engine.js';

let detached: DetachableSection[] = [];
const changes = new Emitter<DetachableSection | null>();

/** The section this window shows on its own, null for the main window */
export function ownSection(): DetachableSection | null {
    const section = new URLSearchParams(window.location.search).get(SECTION_PARAMETER);
    return isDetachableSection(section) ? section : null;
}

/** Sections can be detached here: the desktop application only */
export function canDetach(): boolean {
    return !isRemote();
}

/** Reads the detached sections and follows them */
export async function initDetachedSections(): Promise<void> {
    if (!canDetach()) {
        return;
    }
    engine().on('window.sectionsChanged', (state) => {
        detached = state.detached;
        changes.emit(state.attached);
    });
    try {
        detached = (await engine().request('window.getSections')).detached;
    } catch {
        detached = [];
    }
}

export function isDetached(section: string): boolean {
    return detached.includes(section as DetachableSection);
}

/** Registers a listener for the changes; it receives the section that just came back, if any */
export function onDetachedChange(listener: (attached: DetachableSection | null) => void): Unsubscribe {
    return changes.subscribe(listener);
}

/**
 * Moves a section into a window of its own.
 * @param at - Top left corner on the screen, for a tab dragged out
 */
export function detachSection(section: DetachableSection, at?: { x: number; y: number }): void {
    void engine().request('window.detachSection', { section, ...(at ?? {}) }).catch(showError);
}

export function attachSection(section: DetachableSection): void {
    void engine().request('window.attachSection', { section }).catch(showError);
}

export function focusSection(section: DetachableSection): void {
    void engine().request('window.focusSection', { section }).catch(showError);
}
