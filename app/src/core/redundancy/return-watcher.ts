/**
 * A client that comes back (26.3.3, decided by the human on 2026-12-09): if
 * it had a redundancy and it finds, on the network, another instance that is
 * directing the same project, that instance took over while it was away.
 * The project of the client then becomes a redundancy of it, by itself, with
 * the PIN the redundancy used to enter (kept on this computer by the link of
 * the redundancy). The contexts it had stay in the project, as for any
 * change of contexts.
 */

import type { DiscoveredInstance } from '../../shared/remote/instance';
import { readPin } from '../direction/direction-pins';
import type { ShowSession } from '../shows/show-session';

/** Time between two searches of the network */
const SEARCH_EVERY_MS = 5000;

export class ReturnWatcher {
    private timer: NodeJS.Timeout | null = null;
    private searching = false;

    constructor(
        private readonly session: ShowSession,
        private readonly search: () => Promise<DiscoveredInstance[]>
    ) {
        session.onContentChange((part) => {
            if (part === 'all' || part === 'contexts') {
                this.follow();
            }
        });
        this.follow();
    }

    /** A project that is a client or a Direction, and not a redundancy, is looked after */
    private watching(): boolean {
        const show = this.session.summary();
        return show !== null && !show.contexts.includes('redundancy') && readPin(show.id, show.id) !== null;
    }

    private follow(): void {
        if (this.watching() && this.timer === null) {
            this.timer = setInterval(() => void this.look(), SEARCH_EVERY_MS);
            this.timer.unref();
            void this.look();
        } else if (!this.watching() && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    stop(): void {
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    /** Looks for the instance that took over the project, and follows it as a redundancy */
    async look(): Promise<void> {
        if (this.searching || !this.watching()) {
            return;
        }
        this.searching = true;
        let found: DiscoveredInstance[];
        try {
            found = await this.search();
        } finally {
            this.searching = false;
        }
        const show = this.session.summary();
        if (show === null || !this.watching()) {
            return;
        }
        const taken = found.filter((item) => item.project?.id === show.id && item.directing === true && item.project.contexts.includes('redundancy') === false);
        if (taken.length !== 1) {
            return;
        }
        const [place] = taken;
        // The PIN is known (watching() checked) and the manager of the redundancy takes the link from here
        const before = show.contexts;
        this.session.setContexts(['redundancy']);
        this.session.setRedundancy({ returnContexts: [...before], target: { id: show.id, name: place.project?.name ?? show.name, contexts: place.project?.contexts ?? [], client: { name: place.name, address: place.address, port: place.port } } });
    }
}
