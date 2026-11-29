/**
 * Keeps the edit lock of one object while an editor wants it (the timeline
 * shown, the stage in setup). When another operator holds it, it is told
 * once and taken as soon as that operator leaves it.
 */

import type { Unsubscribe } from '../../shared/framework/ts/index.js';
import type { EditLock } from '../../shared/locks/edit-locks.js';
import { engine } from '../transport/engine.js';
import { takeEditLock, tellLocked, type EditLockHandle } from './edit-lock.js';

export class LockKeeper {
    readonly key: string;
    private readonly changed: () => void;
    private readonly stop: Unsubscribe;
    private lock: EditLockHandle | null = null;
    private other: EditLock | null = null;
    private wanted = false;
    private asking = false;

    /**
     * @param changed - Called when the lock is taken, refused or released
     */
    constructor(key: string, changed: () => void) {
        this.key = key;
        this.changed = changed;
        this.stop = engine().on('locks.changed', ({ locks }) => {
            if (this.wanted && this.lock === null && this.other !== null && !locks.some((lock) => lock.key === key)) {
                void this.ask(false);
            }
        });
    }

    /** The editor may change the object */
    get held(): boolean {
        return this.lock !== null;
    }

    /** Who else holds it, null when nobody else */
    get holder(): EditLock | null {
        return this.other;
    }

    /** Asks the lock, or releases it */
    want(wanted: boolean): void {
        if (wanted === this.wanted) {
            return;
        }
        this.wanted = wanted;
        if (wanted) {
            void this.ask(true);
        } else if (this.release()) {
            this.changed();
        }
    }

    /** Releases the lock for good */
    dispose(): void {
        this.wanted = false;
        this.release();
        this.stop();
    }

    private release(): boolean {
        const before = this.lock !== null || this.other !== null;
        this.lock?.release();
        this.lock = null;
        this.other = null;
        return before;
    }

    private async ask(tell: boolean): Promise<void> {
        if (this.asking) {
            return;
        }
        this.asking = true;
        const lock = await takeEditLock(this.key);
        this.asking = false;
        if (!this.wanted) {
            lock.release();
            return;
        }
        this.lock = lock.held ? lock : null;
        this.other = lock.holder;
        if (tell && lock.holder !== null) {
            tellLocked(lock.holder);
        }
        this.changed();
    }
}
