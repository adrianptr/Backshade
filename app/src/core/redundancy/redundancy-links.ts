/**
 * Redundancies linked to this client (26.1). A redundancy connects on the
 * web server on a path of its own and enters with the PIN of an operator of
 * the open project, as a Direction does; the client keeps them in the order
 * they linked (the order of takeover), answers their pings and tells the
 * interface when the list changes. A browser never gets here: its
 * connection carries an Origin.
 */

import { MAX_MESSAGE_LENGTH, type RefusalReason, type ToClientMessage, type ToDirectionMessage } from '../../shared/direction/direction';
import { MAX_REDUNDANCIES, type RedundancyLinkInfo } from '../../shared/redundancy/redundancy';
import { isValidPin } from '../../shared/show/operators';
import { sessionTime } from '../network/clock';
import { matchesPin } from '../operators/operator-pin';
import { PinLock } from '../remote/pin-lock';
import type { WebSocketConnection } from '../remote/websocket';
import type { ShowSession } from '../shows/show-session';
import type { EventBus } from '../transport/event-bus';

/** The redundancy must say who it is within this time, or the connection is closed */
const HELLO_MS = 5000;

interface Linked {
    id: string;
    name: string;
    address: string;
    connection: WebSocketConnection;
}

export class RedundancyLinks {
    private readonly pins = new PinLock();
    private linked: Linked[] = [];

    constructor(private readonly session: ShowSession, private readonly bus: EventBus) {
        // The project changes under the redundancies: they enter again for the new one
        session.onContentChange((part) => {
            if (part === 'all') {
                [...this.linked].forEach((item) => item.connection.close(4001));
            }
        });
    }

    /** Redundancies linked now, in order of takeover */
    list(): RedundancyLinkInfo[] {
        return this.linked.map((item, index) => ({ id: item.id, name: item.name, address: item.address, rank: index + 1 }));
    }

    /** The web server stops: the redundancies are told */
    close(): void {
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
        before?.connection.close(4003);
        const item: Linked = { id, name: name.slice(0, 40), address, connection };
        this.linked = before === undefined ? [...this.linked, item] : this.linked.map((other) => other.id === id ? item : other);
        const welcome: ToDirectionMessage = { type: 'welcome', project: { id: project.id, name: project.name, contexts: [...project.contexts] } };
        connection.send(JSON.stringify(welcome));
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
