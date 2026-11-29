/**
 * Edit locks in the interface: an editor takes the lock of its object when
 * it opens and releases it when it closes. When another operator holds it,
 * the editor opens read only and says who is editing it, and where.
 */

import { create, icon, showToast, type Component, type Dialog } from '../../shared/framework/ts/index.js';
import type { EditLock } from '../../shared/locks/edit-locks.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

/** Lock asked by an editor */
export interface EditLockHandle {
    /** The editor may change its object */
    readonly held: boolean;
    /** Who else holds it; null when held here, or when this operator cannot edit it */
    readonly holder: EditLock | null;
    /** Releases it, when held */
    release(): void;
}

const nothing = (): void => undefined;

/** Who is editing, as a text */
export function lockText(holder: EditLock | null): string {
    if (holder === null) {
        return t('locks.readOnly');
    }
    return t(holder.remote ? 'locks.heldByRemote' : 'locks.heldBy', { operator: holder.operator, machine: holder.machine });
}

/** Tells with a notice at the top that another operator is editing an object */
export function tellLocked(holder: EditLock): void {
    showToast(`lock ${holder.key}`, t('locks.title'), lockText(holder));
}

/**
 * Asks the lock of an object. An operator who cannot edit it, or an engine
 * that does not answer, gives a lock not held without a holder.
 */
export async function takeEditLock(key: string): Promise<EditLockHandle> {
    try {
        const answer = await engine().request('locks.take', { key });
        if (answer.taken) {
            let held = true;
            return {
                held: true,
                holder: null,
                release: () => {
                    if (held) {
                        held = false;
                        void engine().request('locks.release', { key }).catch(nothing);
                    }
                }
            };
        }
        return { held: false, holder: answer.holder, release: nothing };
    } catch {
        return { held: false, holder: null, release: nothing };
    }
}

/** Notice above the content of a read-only editor */
export function lockNotice(holder: EditLock | null): HTMLElement {
    return create('p', { classes: ['lock-notice'], children: [icon('lock'), create('span', { text: lockText(holder) })] });
}

/**
 * Takes the lock of the object of a dialog just opened; without it the
 * dialog becomes read only, with only the keys given. The lock is released
 * when the dialog closes.
 * @param keep - Action keys that stay in a read-only dialog (the one that closes it)
 */
export function lockDialog(dialog: Dialog, key: string, keep: readonly Component[]): void {
    let release = nothing;
    let closed = false;
    dialog.onClose(() => {
        closed = true;
        release();
    });
    void takeEditLock(key).then((lock) => {
        if (closed) {
            lock.release();
        } else if (lock.held) {
            release = () => lock.release();
        } else {
            dialog.setReadOnly(lockNotice(lock.holder), keep);
        }
    });
}
