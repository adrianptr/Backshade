/**
 * Operator of the open show on the interface side: who entered on this
 * client. All the operators have the same permissions; the contexts of the
 * project choose the working sections shown. Until an operator entered
 * (also while a show without operators waits for its first operator) none
 * is shown.
 */

import { Emitter, type Unsubscribe } from '../../shared/framework/ts/index.js';
import { sectionInContexts, type ProjectContext } from '../../shared/show/contexts.js';
import type { OperatorSection, OperatorState, SectionAccess } from '../../shared/show/operators.js';
import { MAIN_SECTIONS, type SectionId } from '../sections/section-definitions.js';
import { engine } from '../transport/engine.js';
import { currentShow, onShowChange } from './show-store.js';

let state: OperatorState = { showId: null, required: false, operator: null };
const changes = new Emitter<void>();
let started = false;

function apply(next: OperatorState): void {
    state = next;
    changes.emit();
}

/**
 * Starts following the operator state; called once by the shell.
 */
export function followOperators(): void {
    if (started) {
        return;
    }
    started = true;
    // Each client has its own operator: the event tells to ask again
    const read = (): void => void engine().request('operators.getState').then(apply).catch(() => undefined);
    engine().on('operators.changed', read);
    onShowChange(() => changes.emit());
    read();
}

/** Operator state as last told by the engine */
export function operatorState(): OperatorState {
    return state;
}

/** The open show waits for an operator to enter */
export function isLocked(): boolean {
    const show = currentShow();
    return show !== null && (state.showId !== show.id || state.operator === null);
}

/**
 * Access to a working section: hidden without an operator or outside the
 * contexts of the project, otherwise every operator edits it.
 */
export function accessTo(section: OperatorSection): SectionAccess {
    const show = currentShow();
    if (isLocked() || (show !== null && !sectionInContexts(section, show.contexts))) {
        return 'hidden';
    }
    return 'edit';
}

/** The open project covers a context; without a show, none is excluded */
export function showCovers(context: ProjectContext): boolean {
    return currentShow()?.contexts.includes(context) ?? true;
}

/** Access of the operator to a working section; settings and start page are always editable */
export function sectionAccess(id: SectionId): SectionAccess {
    return MAIN_SECTIONS.some((section) => section.id === id) ? accessTo(id as OperatorSection) : 'edit';
}

/** The working section is shown to the operator */
export function isSectionVisible(id: SectionId): boolean {
    return sectionAccess(id) !== 'hidden';
}

/** The settings of the show can be changed: an operator entered, or no show */
export function canManageShow(): boolean {
    return !isLocked();
}

/** Registers a listener for the changes of the operator or of the open show */
export function onOperatorChange(listener: () => void): Unsubscribe {
    return changes.subscribe(listener);
}
