/**
 * Link of this client to a Direction (25.2, decided by the human on
 * 2026-11-29: a channel of its own, the client shows that it is linked). The
 * Direction connects to the web server on its own path and enters with the
 * PIN of an operator of the open project; it gets the definitions of the
 * project now and at every change. A client has one Direction at a time: a
 * second one is refused while the first is linked. A browser never gets
 * here: its connection carries an Origin.
 */

import { buildDefinitions } from '../../shared/definitions/definitions';
import { DIRECTED_METHODS, MAX_AHEAD_MS, MAX_MESSAGE_LENGTH, MAX_PENDING, type DirectedCommand, type DirectionLinkInfo, type RefusalReason, type ToClientMessage, type ToDirectionMessage } from '../../shared/direction/direction';
import { isValidPin } from '../../shared/show/operators';
import { sessionTime } from '../network/clock';
import { matchesPin } from '../operators/operator-pin';
import { PinLock } from '../remote/pin-lock';
import type { WebSocketConnection } from '../remote/websocket';
import type { ShowSession } from '../shows/show-session';
import type { EventBus } from '../transport/event-bus';
import type { RequestRouter } from '../transport/request-router';

/** The Direction must say who it is within this time, or the connection is closed */
const HELLO_MS = 5000;

interface Linked extends DirectionLinkInfo {
    connection: WebSocketConnection;
}

export class DirectionLink {
    private readonly pins = new PinLock();
    private linked: Linked | null = null;
    /** Commands waiting for their instant */
    private readonly pending = new Set<NodeJS.Timeout>();

    constructor(private readonly session: ShowSession, private readonly bus: EventBus, private readonly router: RequestRouter) {
        // The project changes under the Direction: it enters again for the new one
        session.onContentChange((part) => {
            if (part === 'all') {
                this.linked?.connection.close(4001);
            } else if (this.linked !== null && ['patch', 'memories', 'audio', 'video', 'mixers', 'contexts'].includes(part)) {
                this.sendDefinitions(this.linked.connection);
            }
        });
    }

    /** Direction linked now, null for none */
    current(): DirectionLinkInfo | null {
        return this.linked === null ? null : { id: this.linked.id, name: this.linked.name, address: this.linked.address };
    }

    /** The web server stops: the Direction is told */
    close(): void {
        this.linked?.connection.close(1001);
    }

    /** A new connection on the path of the channel */
    add(connection: WebSocketConnection, address: string): void {
        let entered = false;
        const timeout = setTimeout(() => connection.close(4002), HELLO_MS);
        connection.onClose(() => {
            clearTimeout(timeout);
            if (this.linked?.connection === connection) {
                const lost = this.linked;
                this.linked = null;
                // What was waiting for its instant is not run: the operator goes on by hand
                this.cancel();
                this.bus.emit('direction.linkChanged', { direction: null, lost: lost.name });
            }
        });
        connection.onMessage((text) => {
            if (entered || text.length > MAX_MESSAGE_LENGTH) {
                connection.close(1008);
                return;
            }
            entered = true;
            clearTimeout(timeout);
            void this.hello(connection, address, text);
        });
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
        // A second Direction waits for the first to leave; the same one connecting again takes its place
        if (this.linked !== null && this.linked.id !== id) {
            this.refuse(connection, 'busy');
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
        this.pins.succeed(address);
        this.linked?.connection.close(4003);
        this.linked = { id, name: name.slice(0, 40), address, connection };
        connection.onMessage((message) => this.receive(connection, message));
        const welcome: ToDirectionMessage = { type: 'welcome', project: { id: project.id, name: project.name, contexts: [...project.contexts] } };
        connection.send(JSON.stringify(welcome));
        this.sendDefinitions(connection);
        this.bus.emit('direction.linkChanged', { direction: this.current() });
    }

    /** A message of the linked Direction */
    private receive(connection: WebSocketConnection, text: string): void {
        if (text.length > MAX_MESSAGE_LENGTH) {
            connection.close(1008);
            return;
        }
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
        } else if (message.type === 'commands' && typeof message.at === 'number' && Array.isArray(message.commands)) {
            this.schedule(message.at, message.commands);
        } else if (message.type === 'cancel') {
            this.cancel();
        } else {
            connection.close(1008);
        }
    }

    /** Runs the commands when the clock reaches the instant, at once if it is past */
    private schedule(at: number, commands: DirectedCommand[]): void {
        const allowed = commands.filter((command) => (DIRECTED_METHODS as readonly string[]).includes(command?.method));
        const wait = Math.max(0, at - sessionTime());
        if (allowed.length === 0 || !Number.isFinite(wait) || wait > MAX_AHEAD_MS || this.pending.size >= MAX_PENDING) {
            return;
        }
        const run = (): void => {
            for (const command of allowed) {
                void this.router.handle({ type: 'request', id: 0, method: command.method, params: command.params }, { transport: 'internal' });
            }
        };
        if (wait === 0) {
            run();
            return;
        }
        const timer = setTimeout(() => {
            this.pending.delete(timer);
            run();
        }, wait);
        this.pending.add(timer);
    }

    private cancel(): void {
        this.pending.forEach((timer) => clearTimeout(timer));
        this.pending.clear();
    }

    private sendDefinitions(connection: WebSocketConnection): void {
        if (this.session.summary() === null) {
            return;
        }
        const message: ToDirectionMessage = { type: 'definitions', definitions: buildDefinitions(this.session.snapshot().document) };
        connection.send(JSON.stringify(message));
    }
}
