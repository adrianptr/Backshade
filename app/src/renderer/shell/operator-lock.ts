/**
 * Asks to enter when the open show has no operator entered: the PIN of an
 * operator, or the creation of the first operator for a show without
 * operators. The request closes as soon as an operator enters. A remote
 * client sees it only for a show it opened; otherwise it is disconnected.
 */

import { FirstOperatorDialog } from '../dialogs/first-operator-dialog.js';
import { PinDialog } from '../dialogs/pin-dialog.js';
import { onOperatorChange, operatorState } from '../show/operator-store.js';
import { currentShow } from '../show/show-store.js';

/** Which request is open */
type Request = 'pin' | 'first';

let open: { kind: Request; dialog: PinDialog | FirstOperatorDialog } | null = null;

function follow(): void {
    const state = operatorState();
    const show = currentShow();
    const locked = show !== null && state.showId === show.id && state.operator === null;
    const kind: Request | null = !locked ? null : state.required ? 'pin' : 'first';
    if (open !== null && open.kind !== kind) {
        open.dialog.close();
        open = null;
    }
    if (open === null && kind !== null) {
        open = { kind, dialog: kind === 'pin' ? new PinDialog() : new FirstOperatorDialog() };
        open.dialog.open();
    }
}

/**
 * Starts the lock; called once by the shell.
 */
export function startOperatorLock(): void {
    onOperatorChange(follow);
    follow();
}
