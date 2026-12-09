/**
 * The projects a Direction directs (25.2.2, decided by the human on
 * 2026-11-29): it looks for the clients on the network, keeps a link to each
 * associated one (entering again by itself when it comes back, with the PIN
 * kept on this computer), keeps the definitions it receives, and also holds
 * the definitions read from files, to program before the clients are there.
 * A client whose project has the id of a directed project is associated by
 * itself when the PIN is known; with two instances of the same project the
 * operator chooses (they can be a client and its redundancy).
 */

import type { DirectedProject, ShowDirection } from '../../shared/direction/direction-clients';
import { MAX_DIRECTED_PROJECTS } from '../../shared/direction/direction-clients';
import type { AnnouncedProject, DirectedCommand, RefusalReason } from '../../shared/direction/direction';
import type { ProjectDefinitions } from '../../shared/definitions/definitions';
import type { DiscoveredInstance } from '../../shared/remote/instance';
import type { DirectedClientInfo, DirectedList } from '../../shared/direction/direction-state';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { DirectionClient } from './direction-client';
import { readPin, removePin, writePin } from './direction-pins';

/** Time between two searches of the network */
const SEARCH_EVERY_MS = 5000;
/** Time to wait for a client that was asked to link */
const LINK_WAIT_MS = 6000;

const ERRORS: Record<RefusalReason | 'unreachable', [string, string]> = {
    'wrong-pin': ['wrong-pin', 'Wrong PIN'],
    locked: ['pin-locked', 'Too many wrong PINs, wait'],
    busy: ['direction-busy', 'The client is directed by another Direction'],
    'no-project': ['client-without-project', 'The client has no project open'],
    'bad-message': ['unreachable', 'The client did not understand'],
    unreachable: ['unreachable', 'The client cannot be reached']
};

export class DirectedProjects {
    private readonly links = new Map<string, DirectionClient>();
    private found: DiscoveredInstance[] = [];
    /** Other Directions that are directing now */
    private others: DiscoveredInstance[] = [];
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

    /** Starts or stops looking for clients, as the open project is a Direction or not */
    private follow(): void {
        const wanted = this.session.summary() !== null && this.session.covers('direction');
        this.links.forEach((link, id) => {
            // Links of another project are not ours any more
            if (!wanted || !this.session.direction().projects.some((item) => item.id === id)) {
                link.stop();
                this.links.delete(id);
            }
        });
        if (wanted && this.timer === null) {
            this.timer = setInterval(() => void this.look(), SEARCH_EVERY_MS);
            this.timer.unref();
            void this.look();
        } else if (!wanted && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
            this.found = [];
        }
        this.told();
    }

    stop(): void {
        this.links.forEach((link) => link.stop());
        this.links.clear();
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    /** PINs kept for the directed projects, by project id */
    pins(): Record<string, string> {
        const pins: Record<string, string> = {};
        for (const project of this.projects()) {
            const pin = readPin(this.directionId(), project.id);
            if (pin !== null) {
                pins[project.id] = pin;
            }
        }
        return pins;
    }

    private directionId(): string {
        return this.session.summary()?.id ?? '';
    }

    private told(): void {
        this.bus.emit('direction.clientsChanged', {});
    }

    private projects(): DirectedProject[] {
        return this.session.summary() !== null && this.session.covers('direction') ? this.session.direction().projects : [];
    }

    /** Saves a change of a directed project */
    private update(id: string, change: (project: DirectedProject) => DirectedProject): void {
        const direction: ShowDirection = this.session.direction();
        this.session.setDirection({ projects: direction.projects.map((project) => project.id === id ? change(project) : project) });
    }

    /** Searches the network and links the clients that can be */
    async look(): Promise<void> {
        if (this.searching) {
            return;
        }
        this.searching = true;
        try {
            const all = await this.search();
            this.found = all.filter((item) => item.project !== undefined && item.direction !== true && !item.project.contexts.includes('redundancy'));
            this.others = all.filter((item) => item.directing === true);
        } finally {
            this.searching = false;
        }
        for (const project of this.projects()) {
            if (this.blocked()) {
                break;
            }
            const link = this.links.get(project.id);
            if (link !== undefined && link.state !== 'closed' && link.state !== 'refused') {
                continue;
            }
            const candidates = this.candidates(project.id);
            const pin = readPin(this.directionId(), project.id);
            // Only one instance of the project, or the one chosen before, and a PIN known
            const place = candidates.length === 1 ? candidates[0] : candidates.find((item) => item.address === project.client?.address && item.port === project.client?.port);
            if (place !== undefined && pin !== null && (link === undefined || link.state === 'closed')) {
                this.connect(project.id, place.address, place.port, place.name, pin);
            }
        }
        this.told();
    }

    /** This Direction is directing: a client is linked */
    directing(): boolean {
        return [...this.links.values()].some((link) => link.state === 'linked');
    }

    /** One Direction per network (25.5): another is directing and this one is not, so it does not direct */
    private blocked(): boolean {
        return this.others.length > 0 && !this.directing();
    }

    /** Instances of the network that have the project open */
    private candidates(projectId: string): DiscoveredInstance[] {
        return this.found.filter((item) => item.project?.id === projectId);
    }

    private connect(projectId: string, address: string, port: number, name: string, pin: string, onWelcome?: (project: AnnouncedProject) => void): DirectionClient {
        this.links.get(projectId)?.stop();
        let wasLinked = false;
        const link = new DirectionClient(address, port, { id: this.directionId(), name: this.instanceName() }, pin, {
            welcome: (project) => {
                wasLinked = true;
                if (project.id === projectId) {
                    this.update(projectId, (item) => ({ ...item, name: project.name, contexts: project.contexts, client: { name, address, port } }));
                }
                onWelcome?.(project);
            },
            definitions: (definitions) => {
                if (definitions.project.id === projectId) {
                    this.update(projectId, (item) => ({ ...item, name: definitions.project.name, contexts: definitions.project.contexts, definitions }));
                    this.told();
                }
            },
            state: (state) => {
                // A client that was linked and is not any more: the operator has to know
                if (wasLinked && (state === 'closed' || state === 'refused')) {
                    wasLinked = false;
                    this.bus.emit('direction.clientLost', { id: projectId, name: this.projects().find((item) => item.id === projectId)?.name ?? name });
                }
                this.told();
            }
        });
        this.links.set(projectId, link);
        return link;
    }

    /**
     * Links to the client of an instance with the PIN of one of its operators,
     * and directs its project (a new one, or the one of the same id).
     */
    async associate(address: string, port: number, name: string, pin: string): Promise<void> {
        if (this.session.summary() === null || !this.session.covers('direction')) {
            throw new EngineError('no-direction', 'The project is not a Direction');
        }
        if (this.blocked()) {
            throw new EngineError('other-direction', `${this.others[0]?.name ?? 'Another Direction'} is already directing on the network`);
        }
        const direction = this.session.direction();
        // The project is told once it enters, with its definitions
        const project = await new Promise<AnnouncedProject>((resolve, reject) => {
            let temporary: DirectionClient | null = null;
            const wait = setTimeout(() => {
                temporary?.stop();
                reject(new EngineError('unreachable', 'The client cannot be reached'));
            }, LINK_WAIT_MS);
            temporary = new DirectionClient(address, port, { id: this.directionId(), name: this.instanceName() }, pin, {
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
            });
        });
        if (!direction.projects.some((item) => item.id === project.id)) {
            if (direction.projects.length >= MAX_DIRECTED_PROJECTS) {
                throw new EngineError('too-many-projects', 'Too many projects');
            }
            this.session.setDirection({ projects: [...direction.projects, { id: project.id, name: project.name, contexts: project.contexts, definitions: null, client: { name, address, port } }] });
        }
        writePin(this.directionId(), project.id, pin);
        this.connect(project.id, address, port, name, pin);
        this.told();
    }

    /**
     * Sends commands to the client of a project, to run at an instant of the
     * session time of this computer (0 for at once). False when it is not linked.
     */
    send(projectId: string, at: number, commands: DirectedCommand[]): boolean {
        return this.links.get(projectId)?.command(at, commands) ?? false;
    }

    /** The client of a project forgets the commands waiting for their instant */
    cancel(projectId: string): void {
        this.links.get(projectId)?.cancel();
    }

    /** Latency of the link of a project, in milliseconds, null when not measured */
    latency(projectId: string): number | null {
        const link = this.links.get(projectId);
        return link?.state === 'linked' && link.clock.known ? link.clock.latency : null;
    }

    /** Leaves the client of a project; the definitions stay, to go on programming */
    dissociate(projectId: string): void {
        this.links.get(projectId)?.stop();
        this.links.delete(projectId);
        removePin(this.directionId(), projectId);
        this.update(projectId, (project) => ({ ...project, client: null }));
        this.told();
    }

    /** Takes a project away from the Direction, with its definitions */
    remove(projectId: string): void {
        this.links.get(projectId)?.stop();
        this.links.delete(projectId);
        removePin(this.directionId(), projectId);
        this.session.setDirection({ projects: this.session.direction().projects.filter((project) => project.id !== projectId) });
        this.told();
    }

    /** Directs a project from the definitions of a file, to program before its client is there */
    importDefinitions(definitions: ProjectDefinitions): void {
        if (this.session.summary() === null || !this.session.covers('direction')) {
            throw new EngineError('no-direction', 'The project is not a Direction');
        }
        const direction = this.session.direction();
        const known = direction.projects.find((project) => project.id === definitions.project.id);
        const project: DirectedProject = { id: definitions.project.id, name: definitions.project.name, contexts: definitions.project.contexts, definitions, client: known?.client ?? null };
        if (known === undefined && direction.projects.length >= MAX_DIRECTED_PROJECTS) {
            throw new EngineError('too-many-projects', 'Too many projects');
        }
        this.session.setDirection({ projects: known === undefined ? [...direction.projects, project] : direction.projects.map((item) => item.id === known.id ? project : item) });
        this.told();
    }

    /** The projects directed and the clients that can be associated */
    list(): DirectedList {
        const projects: DirectedClientInfo[] = this.projects().map((project) => {
            const link = this.links.get(project.id);
            const candidates = this.candidates(project.id);
            return {
                id: project.id,
                name: project.name,
                contexts: project.contexts,
                hasDefinitions: project.definitions !== null,
                client: project.client,
                state: link?.state === 'linked' ? 'linked' : link?.state === 'connecting' ? 'connecting' : link?.state === 'refused' ? 'refused' : candidates.length > 1 ? 'ambiguous' : candidates.length === 1 ? 'found' : 'absent',
                ...(link?.reason === null || link?.reason === undefined ? {} : { reason: link.reason }),
                ...(this.latency(project.id) === null ? {} : { latency: Math.round((this.latency(project.id) ?? 0) * 10) / 10 }),
                candidates: candidates.map((item) => ({ name: item.name, address: item.address, port: item.port })),
                pinKnown: readPin(this.directionId(), project.id) !== null
            };
        });
        const directed = new Set(projects.map((project) => project.id));
        return {
            projects,
            available: this.found.filter((item) => item.project !== undefined && !directed.has(item.project.id)),
            ...(this.blocked() ? { otherDirection: this.others[0]?.name ?? '' } : {})
        };
    }
}
