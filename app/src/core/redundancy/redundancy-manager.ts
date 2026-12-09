/**
 * Redundancy side (26.1): a project with the Redundancy context is
 * associated to the client of another project. It looks for the client on
 * the network every few seconds, links to it with the PIN kept on this
 * computer (entering again by itself when it comes back) and tells its
 * interface the state of the link. The client it follows is saved in the
 * project, the PIN only on this computer.
 */

import path from 'node:path';
import type { AnnouncedProject, RefusalReason } from '../../shared/direction/direction';
import type { LiveSnapshot } from '../../shared/live/live-snapshot';
import { REDUNDANCY_FILES_PATH, REDUNDANCY_PATH, REDUNDANCY_TICKET_HEADER, type RedundancyTarget } from '../../shared/redundancy/redundancy';
import type { RedundancyCopy, RedundancyState } from '../../shared/redundancy/redundancy-state';
import type { DiscoveredInstance } from '../../shared/remote/instance';
import { sessionTime } from '../network/clock';
import { copyProblem, updateCopy, type Download, type ShowManifest } from '../network/show-files-sync';
import { environment } from '../platform/environment';
import { StandbyEngine } from './standby-engine';
import { DirectionClient } from '../direction/direction-client';
import { readPin, removePin, writePin } from '../direction/direction-pins';
import type { EngineParts } from '../engine/engine';
import type { ShowSession } from '../shows/show-session';
import { isValidPin } from '../../shared/show/operators';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';

/** Time between two searches of the network */
const SEARCH_EVERY_MS = 5000;
/** Silence of a linked client (after its own heartbeat is missed) before the redundancy takes over */
const TAKEOVER_MS = 2000;
/** Each place after the first waits this much longer, so that the first one is up and can be found (26.3.4) */
const RANK_STEP_MS = 4000;
/** A better place told by the client counts after the link has lasted this long */
const RANK_SETTLE_MS = 3000;
/** Heartbeat of the link to the client: a faster one than a Direction's, so the takeover comes sooner (about 5 s from a cable pulled) */
const LINK_TIMING = { pingEveryMs: 1000, silenceMs: 3000 };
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

/** Folder of the copy of a project of a client, in the documents of the user */
export function copyFolderOf(projectId: string): string {
    return path.join(environment().documentsDir, 'Sessions', projectId.replace(/[^A-Za-z0-9_-]/g, '_'));
}

/** Checks a manifest sent by a client */
function readManifest(value: unknown): ShowManifest | null {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    if (typeof input.show !== 'string' || typeof input.savedAt !== 'string' || !Array.isArray(input.files)) {
        return null;
    }
    const files: ShowManifest['files'] = [];
    for (const raw of input.files) {
        const file = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
        if (typeof file.path === 'string' && typeof file.size === 'number' && typeof file.hash === 'string' && /^[0-9a-f]{64}$/.test(file.hash)) {
            files.push({ path: file.path, size: file.size, hash: file.hash });
        }
    }
    return { show: input.show, name: typeof input.name === 'string' ? input.name : '', savedAt: input.savedAt, files };
}

export class RedundancyManager {
    private copy: RedundancyCopy = { state: 'none', done: 0, total: 0, live: false };
    /** Last picture of the live state of the client, with the instant it came (session time of this computer) */
    private latest: { snapshot: LiveSnapshot; receivedAt: number } | null = null;
    /** The copy open in a second engine, following the client */
    readonly standby: StandbyEngine;
    /** Gets the engine that takes over (still in standby: the receiver wakes it), to be put in place of the one of the machine (26.3.2) */
    handover: ((engine: EngineParts) => void) | null = null;
    private lostTimer: NodeJS.Timeout | null = null;
    /** Place in the order of takeover, as the client told it */
    private rank = 1;
    private rankTimer: NodeJS.Timeout | null = null;
    private syncing = false;
    private resync: string | null = null;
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
        this.standby = new StandbyEngine(instanceName);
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
        this.clearLost();
        if (this.rankTimer !== null) {
            clearTimeout(this.rankTimer);
            this.rankTimer = null;
        }
        this.standby.stop();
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
            this.found = (await this.search()).filter((item) => item.project !== undefined && !item.project.contexts.includes('redundancy'));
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
        let wasLinked = false;
        // The client said it goes away on purpose: no takeover
        let farewell = false;
        this.link?.stop();
        const link: DirectionClient = this.link = new DirectionClient(address, port, { id: this.ownId(), name: this.instanceName() }, pin, {
            welcome: (project) => {
                const target = this.target();
                if (project.id === projectId && target !== null) {
                    this.session.setRedundancy({ target: { ...target, name: project.name, contexts: project.contexts, client: { name, address, port } } });
                }
            },
            definitions: () => undefined,
            other: (message) => {
                if (message.type === 'bye') {
                    farewell = true;
                }
                this.notice(message);
            },
            state: (state) => {
                if (state === 'linked') {
                    wasLinked = true;
                    farewell = false;
                    this.clearLost();
                }
                if (state === 'closed' || state === 'refused') {
                    this.latest = null;
                    this.copy = { ...this.copy, live: false };
                }
                if (state === 'closed' && wasLinked && !farewell && link === this.link) {
                    this.armTakeover();
                }
                this.told();
            }
        }, REDUNDANCY_PATH, LINK_TIMING);
    }

    /**
     * A later place is taken at once; an earlier one only if the link lasts: a
     * client that stops closes its links one by one and each redundancy
     * would see itself move up just before losing it.
     */
    private setRank(rank: number): void {
        if (this.rankTimer !== null) {
            clearTimeout(this.rankTimer);
            this.rankTimer = null;
        }
        if (rank >= this.rank) {
            this.rank = rank;
            return;
        }
        const link = this.link;
        this.rankTimer = setTimeout(() => {
            this.rankTimer = null;
            if (link === this.link && link?.state === 'linked') {
                this.rank = rank;
            }
        }, RANK_SETTLE_MS);
        this.rankTimer.unref();
    }

    private clearLost(): void {
        if (this.lostTimer !== null) {
            clearTimeout(this.lostTimer);
            this.lostTimer = null;
        }
    }

    /** The client that was linked is silent: if it does not come back at once, the redundancy takes over */
    private armTakeover(): void {
        if (this.lostTimer !== null || this.handover === null || this.standby.parts() === null) {
            return;
        }
        this.lostTimer = setTimeout(() => void this.decide(), TAKEOVER_MS + (this.rank - 1) * RANK_STEP_MS);
        this.lostTimer.unref();
    }

    /**
     * The wait is over: the redundancy takes over, unless the project is
     * found on the network (the client is back, or a redundancy before this
     * one took over): then it follows it.
     */
    private async decide(): Promise<void> {
        this.lostTimer = null;
        if (!this.active() || this.link?.state === 'linked') {
            return;
        }
        await this.look();
        const now = (): string | undefined => this.link?.state;
        if (!this.active() || this.lostTimer !== null || now() === 'linked' || now() === 'connecting' || this.candidates().length > 0) {
            return;
        }
        const engine = this.standby.takeOver();
        if (engine !== null) {
            this.stop();
            this.handover?.(engine);
        }
    }

    /** The last live state of the client, and how old it is in milliseconds on the clock of the client */
    live(): { snapshot: LiveSnapshot; age: number } | null {
        if (this.latest === null || this.link === null) {
            return null;
        }
        return { snapshot: this.latest.snapshot, age: Math.max(0, sessionTime() - this.latest.receivedAt) };
    }

    /** What the client tells besides the answers */
    private notice(message: { type: string }): void {
        if (message.type === 'live') {
            const snapshot = (message as { snapshot?: LiveSnapshot }).snapshot;
            if (snapshot !== undefined && snapshot !== null && typeof snapshot === 'object') {
                const first = this.latest === null;
                this.latest = { snapshot, receivedAt: sessionTime() };
                // The standby engine follows the client, once the copy is open
                this.standby.follow(snapshot, this.link?.clock.latency ?? 0);
                if (first) {
                    this.copy = { ...this.copy, live: true };
                    this.told();
                }
            }
        } else if (message.type === 'pins') {
            this.keepPins((message as unknown as { pins?: unknown }).pins);
        } else if (message.type === 'rank' && typeof (message as { rank?: unknown }).rank === 'number') {
            this.setRank(Math.max(1, Math.floor((message as unknown as { rank: number }).rank)));
        } else if (message.type === 'files' && typeof (message as { ticket?: unknown }).ticket === 'string') {
            void this.sync((message as unknown as { ticket: string }).ticket);
        }
    }

    /**
     * The PINs of the clients a Direction directs: the copy, once it runs as
     * that Direction, links them with these (26.4).
     */
    private keepPins(value: unknown): void {
        const target = this.target();
        if (target === null || typeof value !== 'object' || value === null) {
            return;
        }
        for (const [project, pin] of Object.entries(value)) {
            if (typeof pin === 'string' && isValidPin(pin) && readPin(target.id, project) !== pin) {
                writePin(target.id, project, pin);
            }
        }
    }

    /** Brings the copy of the project of the client up to its last save, one update at a time */
    private async sync(ticket: string): Promise<void> {
        const target = this.target();
        const link = this.link;
        if (target === null || link === null) {
            return;
        }
        if (this.syncing) {
            this.resync = ticket;
            return;
        }
        this.syncing = true;
        const folder = copyFolderOf(target.id);
        const headers = { [REDUNDANCY_TICKET_HEADER]: ticket };
        try {
            const answer = await fetch(link.url(`${REDUNDANCY_FILES_PATH}manifest`), { headers });
            const manifest = answer.ok ? readManifest(await answer.json()) : null;
            if (manifest === null) {
                throw new Error(`Manifest refused (${answer.status})`);
            }
            const download: Download = async (name, from) => {
                const response = await fetch(link.url(`${REDUNDANCY_FILES_PATH}file?name=${encodeURIComponent(name)}`), { headers: { ...headers, ...(from > 0 ? { range: `bytes=${from}-` } : {}) } });
                if (!response.ok || response.body === null) {
                    throw new Error(`File refused (${response.status}): ${name}`);
                }
                return { body: response.body, from: response.status === 206 ? from : 0 };
            };
            let told = 0;
            // With nothing to take it only checks the index, without telling
            await updateCopy(folder, manifest, download, (progress) => {
                if (progress.total > 0) {
                    this.copy = { ...this.copy, state: 'syncing', done: progress.done, total: progress.total };
                    // Not at every piece of a large file
                    if (Date.now() - told > 500) {
                        told = Date.now();
                        this.told();
                    }
                }
            });
            this.copy = { ...this.copy, state: 'ready', savedAt: manifest.savedAt, done: 0, total: 0 };
            // The copy is open in the standby engine, again when the client saved a newer version
            if (this.standby.ensure(folder, manifest.savedAt) && this.latest !== null) {
                this.standby.follow(this.latest.snapshot, Math.max(0, sessionTime() - this.latest.receivedAt));
            }
            delete this.copy.problem;
        } catch (error) {
            const problem = copyProblem(error, folder, '');
            this.copy = { ...this.copy, state: 'failed', problem: `${problem.kind}${problem.detail === '' ? '' : `: ${problem.detail}`}` };
        } finally {
            this.syncing = false;
        }
        this.told();
        const again = this.resync;
        this.resync = null;
        if (again !== null) {
            void this.sync(again);
        }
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
        this.clearLost();
        this.link?.stop();
        this.link = null;
        this.standby.stop();
        if (target !== null) {
            removePin(this.ownId(), target.id);
        }
        const returnContexts = this.session.redundancy().returnContexts;
        this.session.setRedundancy({ ...(returnContexts === undefined ? {} : { returnContexts }), target: null });
        this.told();
    }

    /** Goes back to being a client with the contexts the project had before it followed the one that took over */
    becomeClient(): void {
        const contexts = this.session.redundancy().returnContexts;
        if (contexts === undefined || contexts.length === 0) {
            throw new EngineError('no-previous-contexts', 'The project was not a client before');
        }
        this.dissociate();
        this.session.setRedundancy({ target: null });
        this.session.setContexts([...contexts]);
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
            copy: this.copy,
            pinKnown: target !== null && readPin(this.ownId(), target.id) !== null,
            canReturn: (this.session.redundancy().returnContexts?.length ?? 0) > 0
        };
    }
}
