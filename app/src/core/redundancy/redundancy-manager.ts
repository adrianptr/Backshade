/**
 * Redundancy side (26.1): a project with the Redundancy context is
 * associated to the client of another project. It looks for the client on
 * the network every few seconds, links to it with the PIN kept on this
 * computer (entering again by itself when it comes back) and tells its
 * interface the state of the link. The client it follows is saved in the
 * project, the PIN only on this computer.
 */

import type { AnnouncedProject, RefusalReason } from '../../shared/direction/direction';
import { REDUNDANCY_PATH, type RedundancyTarget } from '../../shared/redundancy/redundancy';
import type { RedundancyState } from '../../shared/redundancy/redundancy-state';
import type { DiscoveredInstance } from '../../shared/remote/instance';
import { DirectionClient } from '../direction/direction-client';
import { readPin, removePin, writePin } from '../direction/direction-pins';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';

/** Time between two searches of the network */
const SEARCH_EVERY_MS = 5000;
/** Time to wait for a client that was asked to link */
const LINK_WAIT_MS = 6000;

const ERRORS: Record<RefusalReason | 'unreachable', [string, string]> = {
    'wrong-pin': ['wrong-pin', 'Wrong PIN'],
    locked: ['pin-locked', 'Too many wrong PINs, wait'],
    busy: ['redundancy-busy', 'The client has all its redundancies'],
    'no-project': ['client-without-project', 'The client has no project open, or is a redundancy'],
    'bad-message': ['unreachable', 'The client did not understand'],
    unreachable: ['unreachable', 'The client cannot be reached']
};

export class RedundancyManager {
    private link: DirectionClient | null = null;
    private found: DiscoveredInstance[] = [];
    private timer: NodeJS.Timeout | null = null;
    private searching = false;

    constructor(
        private readonly session: ShowSession,
        private readonly bus: EventBus,
        private readonly search: () => Promise<DiscoveredInstance[]>,
        private readonly instanceName: () => string
    ) {
        session.onContentChange((part) => {
            if (part === 'all' || part === 'contexts') {
                this.follow();
            }
        });
        this.follow();
    }

    private active(): boolean {
        return this.session.summary() !== null && this.session.covers('redundancy');
    }

    /** Starts or stops looking for the client, as the open project is a redundancy or not */
    private follow(): void {
        const target = this.active() ? this.session.redundancy().target : null;
        if (this.link !== null && (target === null || this.link.address !== target.client.address)) {
            // The link is of another project, or of a place the client left
            this.link.stop();
            this.link = null;
        }
        if (this.active() && this.timer === null) {
            this.timer = setInterval(() => void this.look(), SEARCH_EVERY_MS);
            this.timer.unref();
            void this.look();
        } else if (!this.active() && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
            this.found = [];
        }
        this.told();
    }

    stop(): void {
        this.link?.stop();
        this.link = null;
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    private ownId(): string {
        return this.session.summary()?.id ?? '';
    }

    private told(): void {
        this.bus.emit('redundancy.stateChanged', { state: this.state() });
    }

    private target(): RedundancyTarget | null {
        return this.active() ? this.session.redundancy().target : null;
    }

    /** Instances of the network that have the project of the client open */
    private candidates(): DiscoveredInstance[] {
        const id = this.target()?.id;
        return id === undefined ? [] : this.found.filter((item) => item.project?.id === id);
    }

    /** Searches the network and links the client if it can be */
    async look(): Promise<void> {
        if (this.searching || !this.active()) {
            return;
        }
        this.searching = true;
        try {
            // Other redundancies and Directions are not clients to follow
            this.found = (await this.search()).filter((item) => item.project !== undefined && item.direction !== true && !item.project.contexts.includes('redundancy'));
        } finally {
            this.searching = false;
        }
        const target = this.target();
        if (target !== null && (this.link === null || this.link.state === 'closed')) {
            const candidates = this.candidates();
            const pin = readPin(this.ownId(), target.id);
            const place = candidates.length === 1 ? candidates[0] : candidates.find((item) => item.address === target.client.address && item.port === target.client.port);
            if (place !== undefined && pin !== null) {
                this.connect(target.id, place.address, place.port, place.name, pin);
            }
        }
        this.told();
    }

    private connect(projectId: string, address: string, port: number, name: string, pin: string): void {
        this.link?.stop();
        this.link = new DirectionClient(address, port, { id: this.ownId(), name: this.instanceName() }, pin, {
            welcome: (project) => {
                const target = this.target();
                if (project.id === projectId && target !== null) {
                    this.session.setRedundancy({ target: { ...target, name: project.name, contexts: project.contexts, client: { name, address, port } } });
                }
            },
            definitions: () => undefined,
            state: () => this.told()
        }, REDUNDANCY_PATH);
    }

    /** Links to the client of an instance with the PIN of one of its operators, and follows its project */
    async associate(address: string, port: number, name: string, pin: string): Promise<void> {
        if (!this.active()) {
            throw new EngineError('no-redundancy', 'The project is not a redundancy');
        }
        const project = await new Promise<AnnouncedProject>((resolve, reject) => {
            let temporary: DirectionClient | null = null;
            const wait = setTimeout(() => {
                temporary?.stop();
                reject(new EngineError('unreachable', 'The client cannot be reached'));
            }, LINK_WAIT_MS);
            temporary = new DirectionClient(address, port, { id: this.ownId(), name: this.instanceName() }, pin, {
                welcome: (announced) => {
                    clearTimeout(wait);
                    temporary?.stop();
                    resolve(announced);
                },
                definitions: () => undefined,
                state: (state, reason) => {
                    if (state === 'refused' || (state === 'closed' && reason !== undefined)) {
                        clearTimeout(wait);
                        const [code, message] = ERRORS[reason ?? 'unreachable'];
                        reject(new EngineError(code, message));
                    }
                }
            }, REDUNDANCY_PATH);
        });
        const previous = this.target();
        if (previous !== null && previous.id !== project.id) {
            removePin(this.ownId(), previous.id);
        }
        this.session.setRedundancy({ target: { id: project.id, name: project.name, contexts: project.contexts, client: { name, address, port } } });
        writePin(this.ownId(), project.id, pin);
        this.connect(project.id, address, port, name, pin);
        this.told();
    }

    /** Leaves the client */
    dissociate(): void {
        const target = this.target();
        this.link?.stop();
        this.link = null;
        if (target !== null) {
            removePin(this.ownId(), target.id);
        }
        this.session.setRedundancy({ target: null });
        this.told();
    }

    /** The client it follows and the state of the link */
    state(): RedundancyState {
        const target = this.target();
        const candidates = this.candidates();
        const link = this.link;
        return {
            target,
            state: link?.state === 'linked' ? 'linked' : link?.state === 'connecting' ? 'connecting' : link?.state === 'refused' ? 'refused' : candidates.length > 1 ? 'ambiguous' : candidates.length === 1 ? 'found' : 'absent',
            ...(link?.reason === null || link?.reason === undefined ? {} : { reason: link.reason }),
            ...(link?.state === 'linked' && link.clock.known ? { latency: Math.round(link.clock.latency * 10) / 10 } : {}),
            candidates: candidates.map((item) => ({ name: item.name, address: item.address, port: item.port })),
            available: this.found,
            pinKnown: target !== null && readPin(this.ownId(), target.id) !== null
        };
    }
}
