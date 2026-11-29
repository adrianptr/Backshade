/**
 * The shows of the core, each in a thread of its own, and the clients in
 * them. A client is in one show at a time: its requests go to the thread of
 * that show and the events of the show come back to it; a client in no
 * show talks with the engine of the main thread (start page, folders,
 * templates, settings). Opening a show already open enters it. A show lives
 * while it has clients: the last one leaving on purpose ends it (asked to
 * save first), and when the last one is lost the show stays on air for a
 * while, so whoever comes back finds it as it was.
 */

import path from 'node:path';
import type { OpenShowInfo, OpenShowResult, ShowSummary } from '../../shared/transport/engine-api';
import type { EventMessage, RequestMessage, ResponseMessage } from '../../shared/transport/protocol';
import type { EventBus } from '../transport/event-bus';
import type { RequestContext, RequestRouter } from '../transport/request-router';
import { setShowMediaResolver } from '../web/show-media-route';
import { ShowWorker } from './show-worker';

/** Time a show stays on air after its last client was lost */
export const GRACE_MS = 60 * 1000;

/** Requests that bring a client into a show */
const ENTERING = new Set(['show.open', 'show.create', 'show.import']);

interface OpenShow {
    worker: ShowWorker;
    openedAt: string;
    clients: Set<string>;
    /** Timer that ends the show without clients, null while it has some */
    grace: NodeJS.Timeout | null;
}

interface Client {
    send: (message: EventMessage) => void;
    /** Show the client is in, by its id */
    show: string | null;
}

function failure(id: number, code: string, message: string): ResponseMessage {
    return { type: 'response', id, ok: false, error: { code, message } };
}

function event<P>(name: string, payload: P): EventMessage {
    return { type: 'event', event: name, payload };
}

export class ShowHub {
    private readonly router: RequestRouter;
    private readonly shows = new Map<string, OpenShow>();
    private readonly clients = new Map<string, Client>();
    private readonly graceMs: number;

    /**
     * @param router - Engine of the main thread, for the clients in no show
     * @param bus - Its events reach every client
     */
    constructor(router: RequestRouter, bus: EventBus, graceMs = GRACE_MS) {
        this.router = router;
        this.graceMs = graceMs;
        bus.addSink((message) => this.clients.forEach((client) => client.send(message)));
        setShowMediaResolver((id) => this.shows.get(id)?.worker.summary?.folder ?? null);
    }

    /** Shows open on the core */
    list(): OpenShowInfo[] {
        return [...this.shows.entries()].flatMap(([id, show]) => {
            const summary = show.worker.summary;
            return summary === null ? [] : [{ id, name: summary.name, folder: summary.folder, openedAt: show.openedAt, clients: show.clients.size }];
        });
    }

    /** A client connected, in no show */
    addClient(client: string, send: (message: EventMessage) => void): void {
        this.clients.set(client, { send, show: null });
    }

    /** A client went away: its show waits for it a while if it was the last one */
    removeClient(client: string): void {
        const entry = this.clients.get(client);
        this.clients.delete(client);
        if (entry !== undefined && entry.show !== null) {
            void this.release(client, entry.show, false);
        }
        this.router.clientGone(client);
    }

    /** Runs a request of a client */
    async handle(client: string, message: RequestMessage, context: RequestContext): Promise<ResponseMessage> {
        const entry = this.clients.get(client);
        if (entry === undefined) {
            return failure(message.id, 'invalid-message', 'Unknown client');
        }
        if (message.method === 'show.list') {
            return { type: 'response', id: message.id, ok: true, result: this.list() };
        }
        if (ENTERING.has(message.method)) {
            return this.enter(client, entry, message, context);
        }
        const show = entry.show === null ? undefined : this.shows.get(entry.show);
        if (show === undefined) {
            return this.router.handle(message, context);
        }
        if (message.method === 'show.close') {
            return this.leave(client, entry, show, message, context);
        }
        return show.worker.request(message, context);
    }

    /** Ends every show, keeping their recovery copies (the core stops) */
    async stopAll(): Promise<void> {
        await Promise.all([...this.shows.values()].map((show) => show.worker.stop()));
        this.shows.clear();
    }

    /** Opens, creates or imports a show, or enters the one already open in that folder */
    private async enter(client: string, entry: Client, message: RequestMessage, context: RequestContext): Promise<ResponseMessage> {
        // A client in a show leaves it first; the last one with unsaved changes is asked to save
        if (entry.show !== null) {
            const current = this.shows.get(entry.show);
            if (current !== undefined) {
                if (current.clients.size === 1 && current.worker.summary?.dirty === true) {
                    return failure(message.id, 'unsaved-changes', 'The open show has unsaved changes');
                }
                await this.release(client, entry.show, true);
            }
            entry.show = null;
            entry.send(event('show.changed', { show: null }));
        }
        const folder = message.method === 'show.open' ? requestedFolder(message.params) : null;
        const open = folder === null ? undefined : [...this.shows.entries()].find(([, show]) => show.worker.summary?.folder === folder);
        if (open !== undefined) {
            const [id, show] = open;
            this.join(client, entry, id, show);
            const result: OpenShowResult = { show: show.worker.summary as ShowSummary, recoveryAvailable: false, missingFixtures: [] };
            return { type: 'response', id: message.id, ok: true, result };
        }

        let id: string | null = null;
        const worker = new ShowWorker({
            event: (next) => this.fromShow(id, next),
            restarted: () => this.toClientsOf(id, event('show.restarted', {})),
            ended: () => {
                if (id !== null) {
                    this.end(id);
                }
            }
        });
        const response = await worker.request(message, context);
        if (!response.ok) {
            void worker.stop();
            return response;
        }
        const summary = (response.result as OpenShowResult).show;
        if (this.shows.has(summary.id)) {
            // Two folders with the same show (a copy made by hand): the one already open is kept
            await worker.stop();
            return failure(message.id, 'show-already-open', 'A copy of this show is already open on the core');
        }
        id = summary.id;
        worker.summary = summary;
        const show: OpenShow = { worker, openedAt: new Date().toISOString(), clients: new Set(), grace: null };
        this.shows.set(id, show);
        this.join(client, entry, id, show);
        return response;
    }

    /** Leaves the show; the last client ends it, if nothing is left unsaved */
    private async leave(client: string, entry: Client, show: OpenShow, message: RequestMessage, context: RequestContext): Promise<ResponseMessage> {
        const id = entry.show as string;
        if (show.clients.size === 1) {
            // The question about the unsaved changes comes from the show itself
            const response = await show.worker.request(message, context);
            if (!response.ok) {
                return response;
            }
        }
        await this.release(client, id, true);
        entry.show = null;
        return { type: 'response', id: message.id, ok: true, result: undefined };
    }

    private join(client: string, entry: Client, id: string, show: OpenShow): void {
        if (show.grace !== null) {
            clearTimeout(show.grace);
            show.grace = null;
        }
        show.clients.add(client);
        entry.show = id;
        this.listChanged();
    }

    /**
     * Takes a client out of its show. A show left without clients ends at
     * once when its last client left on purpose, otherwise after the grace.
     */
    private async release(client: string, id: string, onPurpose: boolean): Promise<void> {
        const show = this.shows.get(id);
        if (show === undefined) {
            return;
        }
        show.clients.delete(client);
        show.worker.gone(client);
        if (show.clients.size === 0) {
            if (onPurpose) {
                await this.finish(id);
            } else {
                show.grace = setTimeout(() => void this.finish(id), this.graceMs);
            }
        }
        this.listChanged();
    }

    /** Stops the thread of a show without clients */
    private async finish(id: string): Promise<void> {
        const show = this.shows.get(id);
        if (show === undefined || show.clients.size > 0) {
            return;
        }
        this.shows.delete(id);
        await show.worker.stop();
        this.listChanged();
    }

    /** A show ended by itself (its thread kept crashing): its clients go back to the start page */
    private end(id: string): void {
        const show = this.shows.get(id);
        if (show === undefined) {
            return;
        }
        this.shows.delete(id);
        for (const client of show.clients) {
            const entry = this.clients.get(client);
            if (entry !== undefined) {
                entry.show = null;
                entry.send(event('show.changed', { show: null }));
            }
        }
        this.listChanged();
    }

    private fromShow(id: string | null, message: EventMessage): void {
        if (id === null) {
            return;
        }
        const show = this.shows.get(id);
        if (message.event === 'show.changed' && show !== undefined) {
            const summary = (message.payload as { show: ShowSummary | null }).show;
            if (summary !== null) {
                const renamed = summary.name !== show.worker.summary?.name || summary.folder !== show.worker.summary?.folder;
                show.worker.summary = summary;
                if (renamed) {
                    this.listChanged();
                }
            }
        }
        // The list of a show thread is only its own show: the core tells the whole list
        if (message.event === 'show.listChanged') {
            return;
        }
        this.toClientsOf(id, message);
    }

    private toClientsOf(id: string | null, message: EventMessage): void {
        const show = id === null ? undefined : this.shows.get(id);
        show?.clients.forEach((client) => this.clients.get(client)?.send(message));
    }

    private listChanged(): void {
        const message = event('show.listChanged', { shows: this.list() });
        this.clients.forEach((client) => client.send(message));
    }
}

/** Folder asked by show.open, as an absolute path; null when it is not given */
function requestedFolder(params: unknown): string | null {
    const folder = typeof params === 'object' && params !== null ? (params as { folder?: unknown }).folder : undefined;
    return typeof folder === 'string' && folder !== '' ? path.resolve(folder) : null;
}
