/**
 * The thread of one show, seen from the main thread of the core: it passes
 * requests and gone clients, receives answers and events, and keeps the
 * last picture of the show. A thread that crashes, or sends no picture for
 * a while (it hangs), is started again from that picture; the requests it
 * had not answered get an error.
 */

import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { ShowDocument } from '../../shared/show/show-document';
import type { ShowSummary } from '../../shared/transport/engine-api';
import type { EventMessage, RequestMessage, ResponseMessage } from '../../shared/transport/protocol';
import { environment } from '../platform/environment';
import type { RequestContext } from '../transport/request-router';
import type { FromShowThread, ShowPicture, ShowThreadData, ToShowThread } from './thread-messages';

/** A thread without a picture for this long hangs */
const HANG_MS = 10 * 1000;
/** Time given to a thread to stop by itself */
const STOP_MS = 5 * 1000;
/** Restarts allowed in a row, within this time */
const RESTARTS = 3;
const RESTART_WINDOW_MS = 60 * 1000;

const ENTRY = path.join(__dirname, 'show-thread.js');

export interface ShowWorkerListener {
    event(message: EventMessage): void;
    /** The thread was started again from its last picture */
    restarted(): void;
    /** The thread stopped for good: ended on purpose, or crashing again and again */
    ended(failed: boolean): void;
}

export class ShowWorker {
    private worker: Worker;
    private readonly listener: ShowWorkerListener;
    private readonly pending = new Map<number, { request: number; resolve: (response: ResponseMessage) => void }>();
    private nextId = 1;
    private stopping = false;
    private restarts: number[] = [];
    private watchdog: NodeJS.Timeout | null = null;
    /** The show of the thread, as the last picture told */
    summary: ShowSummary | null = null;
    private folder: string | null = null;
    private document: ShowDocument | null = null;
    private picture: ShowPicture | null = null;

    constructor(listener: ShowWorkerListener) {
        this.listener = listener;
        this.worker = this.start(null);
    }

    /** Runs a request in the show */
    request(message: RequestMessage, context: RequestContext): Promise<ResponseMessage> {
        if (this.stopping) {
            return Promise.resolve({ type: 'response', id: message.id, ok: false, error: { code: 'no-show', message: 'The show is ending' } });
        }
        const id = this.nextId++;
        return new Promise((resolve) => {
            this.pending.set(id, { request: message.id, resolve });
            this.send({ type: 'request', id, message, context });
        });
    }

    /** A client left the show or went away */
    gone(client: string): void {
        this.send({ type: 'gone', client });
    }

    /** Ends the show: the thread keeps its recovery copy if needed and stops */
    stop(): Promise<void> {
        if (this.stopping) {
            return Promise.resolve();
        }
        this.stopping = true;
        this.clearWatchdog();
        const worker = this.worker;
        return new Promise((resolve) => {
            const done = (): void => {
                clearTimeout(timer);
                void worker.terminate().finally(resolve);
            };
            const timer = setTimeout(done, STOP_MS);
            worker.on('message', (message: FromShowThread) => {
                if (message.type === 'stopped') {
                    done();
                }
            });
            this.send({ type: 'stop' });
        });
    }

    private send(message: ToShowThread): void {
        this.worker.postMessage(message);
    }

    private start(resume: ShowPicture | null): Worker {
        const data: ShowThreadData = { environment: environment(), resume };
        const worker = new Worker(ENTRY, { workerData: data });
        worker.on('message', (message: FromShowThread) => {
            if (worker === this.worker) {
                this.receive(message);
            }
        });
        worker.on('error', (error) => console.error('Show thread failed:', error));
        worker.on('exit', () => {
            if (worker === this.worker && !this.stopping) {
                this.crashed();
            }
        });
        this.armWatchdog();
        return worker;
    }

    private receive(message: FromShowThread): void {
        switch (message.type) {
            case 'response':
                this.pending.get(message.id)?.resolve(message.response);
                this.pending.delete(message.id);
                break;
            case 'event':
                this.listener.event(message.message);
                break;
            case 'state':
                this.armWatchdog();
                this.summary = message.summary;
                if (message.folder !== this.folder) {
                    this.folder = message.folder;
                    this.document = null;
                }
                if (message.document !== null) {
                    this.document = message.document;
                }
                this.picture = this.folder !== null && this.document !== null && message.live !== null
                    ? { folder: this.folder, document: this.document, dirty: message.dirty, live: message.live, entered: message.entered }
                    : null;
                break;
            case 'stopped':
                break;
        }
    }

    /** No picture for a while: the thread hangs and is started again */
    private armWatchdog(): void {
        this.clearWatchdog();
        if (!this.stopping) {
            this.watchdog = setTimeout(() => {
                console.error('Show thread not answering: started again');
                const worker = this.worker;
                // Started again at once: the exit of the old thread is then ignored
                this.crashed();
                void worker.terminate();
            }, HANG_MS);
        }
    }

    private clearWatchdog(): void {
        if (this.watchdog !== null) {
            clearTimeout(this.watchdog);
            this.watchdog = null;
        }
    }

    private crashed(): void {
        for (const { request, resolve } of this.pending.values()) {
            resolve({ type: 'response', id: request, ok: false, error: { code: 'show-restarting', message: 'The show is starting again' } });
        }
        this.pending.clear();
        const now = Date.now();
        this.restarts = [...this.restarts.filter((time) => now - time < RESTART_WINDOW_MS), now];
        if (this.picture === null || this.restarts.length > RESTARTS) {
            this.stopping = true;
            this.clearWatchdog();
            this.listener.ended(true);
            return;
        }
        this.worker = this.start(this.picture);
        this.listener.restarted();
    }
}
