/**
 * Edit locks held on this engine, each by one client: a window of this
 * computer, a remote client, or a client of a node (its key starts with the
 * key of the node and a slash). Kept in memory only, for the open show.
 */

import type { EditLock } from '../../shared/locks/edit-locks';

interface Held {
    lock: EditLock;
    client: string;
}

export class EditLockRegistry {
    private readonly held = new Map<string, Held>();
    private readonly changed: () => void;

    constructor(changed: () => void) {
        this.changed = changed;
    }

    /**
     * Gives the lock to the client, or tells who else holds it.
     * @returns null when taken, otherwise the lock of the other holder
     */
    take(lock: EditLock, client: string): EditLock | null {
        const current = this.held.get(lock.key);
        if (current !== undefined && current.client !== client) {
            return current.lock;
        }
        this.held.set(lock.key, { lock, client });
        if (current === undefined) {
            this.changed();
        }
        return null;
    }

    /** Releases a lock of the client */
    release(key: string, client: string): void {
        if (this.held.get(key)?.client === client) {
            this.held.delete(key);
            this.changed();
        }
    }

    /** Releases the locks of a client, and of the clients inside it (those of a node) */
    releaseClient(client: string): void {
        this.releaseWhere((holder) => holder === client || holder.startsWith(`${client}/`));
    }

    /** Releases the locks of the clients that match */
    releaseWhere(match: (client: string) => boolean): void {
        let any = false;
        for (const [key, item] of this.held) {
            if (match(item.client)) {
                this.held.delete(key);
                any = true;
            }
        }
        if (any) {
            this.changed();
        }
    }

    clear(): void {
        if (this.held.size > 0) {
            this.held.clear();
            this.changed();
        }
    }

    /** The first of the keys locked by another client; a request without client is not the holder of any */
    blocking(keys: readonly string[], client: string | undefined): EditLock | null {
        for (const key of keys) {
            const item = this.held.get(key);
            if (item !== undefined && item.client !== client) {
                return item.lock;
            }
        }
        return null;
    }

    list(): EditLock[] {
        return [...this.held.values()].map((item) => item.lock);
    }
}
