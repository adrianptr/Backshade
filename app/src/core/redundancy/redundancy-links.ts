/**
 * Redundancies linked to this client (26.1). A redundancy connects on the
 * web server on a path of its own and enters with the PIN of an operator of
 * the open project, as a Direction does; the client keeps them in the order
 * they linked (the order of takeover), answers their pings and tells the
 * interface when the list changes. A browser never gets here: its
 * connection carries an Origin.
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_MESSAGE_LENGTH, type RefusalReason, type ToClientMessage, type ToDirectionMessage } from '../../shared/direction/direction';
import type { LiveSnapshot } from '../../shared/live/live-snapshot';
import { MAX_REDUNDANCIES, REDUNDANCY_FILES_PATH, REDUNDANCY_TICKET_HEADER, type RedundancyLinkInfo, type RedundancyNotice } from '../../shared/redundancy/redundancy';
import { isValidPin } from '../../shared/show/operators';
import { sessionTime } from '../network/clock';
import { writePin } from '../direction/direction-pins';
import { matchesPin } from '../operators/operator-pin';
import { PinLock } from '../remote/pin-lock';
import type { WebSocketConnection } from '../remote/websocket';
import { insideFolder, listFiles, type ShowManifest } from '../network/show-files-sync';
import type { ShowSession } from '../shows/show-session';
import type { EventBus } from '../transport/event-bus';

/** Time between two pictures of the live state sent to the redundancies */
const LIVE_EVERY_MS = 1000;
/** Time between two reminders to look at the files again (media may change without a save) */
const FILES_EVERY_MS = 15000;

/** The redundancy must say who it is within this time, or the connection is closed */
const HELLO_MS = 5000;

interface Linked {
    id: string;
    name: string;
    address: string;
    connection: WebSocketConnection;
    /** Ticket the redundancy takes the files with */
    ticket: string;
}

export class RedundancyLinks {
    private readonly pins = new PinLock();
    private linked: Linked[] = [];
    private collect: (() => LiveSnapshot) | null = null;
    private pinsOf: (() => Record<string, string>) | null = null;
    private timer: NodeJS.Timeout | null = null;
    private ticks = 0;

    constructor(private readonly session: ShowSession, private readonly bus: EventBus) {
        // The project changes under the redundancies: they enter again for the new one
        session.onContentChange((part) => {
            if (part === 'all') {
                this.goodbye();
                [...this.linked].forEach((item) => item.connection.close(4001));
            }
        });
        // The redundancies take the new version at once
        session.onSaved(() => this.notify({ kind: 'files' }));
    }

    /** Where the picture of the live state comes from, set once the engine is up */
    setLive(collect: (() => LiveSnapshot) | null): void {
        this.collect = collect;
    }

    /** Where the PINs of the clients of a Direction come from (a Direction only) */
    setPins(pins: (() => Record<string, string>) | null): void {
        this.pinsOf = pins;
    }

    /** Tells every redundancy that its files may have changed, or sends the live state */
    private notify(what: { kind: 'files' } | { kind: 'live' }): void {
        for (const item of this.linked) {
            const notice: RedundancyNotice | null = what.kind === 'files'
                ? { type: 'files', ticket: item.ticket }
                : this.collect === null ? null : { type: 'live', snapshot: this.collect() };
            if (what.kind === 'files' && this.pinsOf !== null && this.session.covers('direction')) {
                item.connection.send(JSON.stringify({ type: 'pins', pins: this.pinsOf() } satisfies RedundancyNotice));
            }
            if (notice !== null) {
                item.connection.send(JSON.stringify(notice));
            }
        }
    }

    /** Runs while at least one redundancy is linked */
    private follow(): void {
        if (this.linked.length > 0 && this.timer === null) {
            this.timer = setInterval(() => {
                this.ticks += 1;
                this.notify({ kind: 'live' });
                if (this.ticks % (FILES_EVERY_MS / LIVE_EVERY_MS) === 0) {
                    this.notify({ kind: 'files' });
                }
            }, LIVE_EVERY_MS);
            this.timer.unref();
        } else if (this.linked.length === 0 && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    /**
     * Serves the manifest and the files of the project to a redundancy that
     * shows its ticket; false when the request is not for this channel.
     */
    async serve(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
        if (!url.pathname.startsWith(REDUNDANCY_FILES_PATH)) {
            return false;
        }
        const ticket = request.headers[REDUNDANCY_TICKET_HEADER];
        if (typeof ticket !== 'string' || !this.linked.some((item) => item.ticket === ticket) || this.session.summary() === null) {
            response.writeHead(401).end();
            return true;
        }
        const folder = this.session.folder();
        const route = url.pathname.slice(REDUNDANCY_FILES_PATH.length);
        if (route === 'manifest') {
            const manifest: ShowManifest = { show: this.session.summary()?.id ?? '', name: this.session.summary()?.name ?? '', savedAt: this.session.snapshot().document.modifiedAt, files: await listFiles(folder) };
            response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(manifest));
            return true;
        }
        const file = route === 'file' ? insideFolder(folder, url.searchParams.get('name') ?? '') : null;
        if (file === null || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
            response.writeHead(404).end();
            return true;
        }
        const size = fs.statSync(file).size;
        const from = Math.max(0, Math.min(size, Number(/^bytes=(\d+)-/.exec(request.headers.range ?? '')?.[1] ?? 0)));
        response.writeHead(from > 0 ? 206 : 200, { 'content-type': 'application/octet-stream', 'content-length': size - from, ...(from > 0 ? { 'content-range': `bytes ${from}-${size - 1}/${size}` } : {}) });
        fs.createReadStream(file, { start: from }).on('error', () => response.destroy()).pipe(response);
        return true;
    }

    /** Redundancies linked now, in order of takeover */
    list(): RedundancyLinkInfo[] {
        return this.linked.map((item, index) => ({ id: item.id, name: item.name, address: item.address, rank: index + 1 }));
    }

    /** Tells the redundancies that this client goes away on purpose, so that none of them takes over */
    private goodbye(): void {
        const notice: RedundancyNotice = { type: 'bye' };
        this.linked.forEach((item) => item.connection.send(JSON.stringify(notice)));
    }

    /** The web server stops: the redundancies are told */
    close(): void {
        this.goodbye();
        [...this.linked].forEach((item) => item.connection.close(1001));
    }

    /** A new connection on the path of the channel */
    add(connection: WebSocketConnection, address: string): void {
        let entered = false;
        const timeout = setTimeout(() => connection.close(4002), HELLO_MS);
        connection.onClose(() => {
            clearTimeout(timeout);
            if (this.linked.some((item) => item.connection === connection)) {
                this.linked = this.linked.filter((item) => item.connection !== connection);
                this.follow();
                this.told();
            }
        });
        connection.onMessage((text) => {
            if (text.length > MAX_MESSAGE_LENGTH) {
                connection.close(1008);
            } else if (!entered) {
                entered = true;
                clearTimeout(timeout);
                void this.hello(connection, address, text);
            } else {
                this.receive(connection, text);
            }
        });
    }

    private told(): void {
        this.linked.forEach((item, index) => {
            const notice: RedundancyNotice = { type: 'rank', rank: index + 1 };
            item.connection.send(JSON.stringify(notice));
        });
        this.bus.emit('redundancy.linksChanged', { links: this.list() });
    }

    private refuse(connection: WebSocketConnection, reason: RefusalReason): void {
        const message: ToDirectionMessage = { type: 'refused', reason };
        connection.send(JSON.stringify(message));
        connection.close(1008);
    }

    private async hello(connection: WebSocketConnection, address: string, text: string): Promise<void> {
        let hello: { type?: unknown; direction?: { id?: unknown; name?: unknown }; pin?: unknown };
        try {
            hello = JSON.parse(text) as typeof hello;
        } catch {
            this.refuse(connection, 'bad-message');
            return;
        }
        const id = hello.direction?.id;
        const name = hello.direction?.name;
        if (hello.type !== 'hello' || typeof id !== 'string' || id === '' || typeof name !== 'string' || typeof hello.pin !== 'string') {
            this.refuse(connection, 'bad-message');
            return;
        }
        const project = this.session.summary();
        if (project === null || project.contexts.includes('redundancy')) {
            this.refuse(connection, 'no-project');
            return;
        }
        if (this.pins.isLocked(address)) {
            this.refuse(connection, 'locked');
            return;
        }
        if (!isValidPin(hello.pin) || !this.session.operators().some((operator) => matchesPin(hello.pin as string, operator))) {
            await this.pins.fail(address);
            this.refuse(connection, 'wrong-pin');
            return;
        }
        // The same redundancy connecting again takes its own place
        const before = this.linked.find((item) => item.id === id);
        if (before === undefined && this.linked.length >= MAX_REDUNDANCIES) {
            this.refuse(connection, 'busy');
            return;
        }
        this.pins.succeed(address);
        // Kept on this computer: if this client is lost and comes back, it follows the one that took over with it (26.3.3)
        writePin(project.id, project.id, hello.pin);
        before?.connection.close(4003);
        const item: Linked = { id, name: name.slice(0, 40), address, connection, ticket: randomUUID() };
        this.linked = before === undefined ? [...this.linked, item] : this.linked.map((other) => other.id === id ? item : other);
        const welcome: ToDirectionMessage = { type: 'welcome', project: { id: project.id, name: project.name, contexts: [...project.contexts] } };
        connection.send(JSON.stringify(welcome));
        const files: RedundancyNotice = { type: 'files', ticket: item.ticket };
        connection.send(JSON.stringify(files));
        if (this.pinsOf !== null && this.session.covers('direction')) {
            connection.send(JSON.stringify({ type: 'pins', pins: this.pinsOf() } satisfies RedundancyNotice));
        }
        this.follow();
        this.told();
    }

    /** A message of a linked redundancy: only pings are answered */
    private receive(connection: WebSocketConnection, text: string): void {
        let message: ToClientMessage;
        try {
            message = JSON.parse(text) as ToClientMessage;
        } catch {
            connection.close(1008);
            return;
        }
        if (message.type === 'ping' && typeof message.id === 'number' && typeof message.sent === 'number') {
            const received = sessionTime();
            const pong: ToDirectionMessage = { type: 'pong', id: message.id, sent: message.sent, received, answered: sessionTime() };
            connection.send(JSON.stringify(pong));
        } else {
            connection.close(1008);
        }
    }
}
