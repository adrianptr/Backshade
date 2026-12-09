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
import { MAX_MESSAGE_LENGTH, type DirectionLinkInfo, type RefusalReason, type ToDirectionMessage } from '../../shared/direction/direction';
import { isValidPin } from '../../shared/show/operators';
import { matchesPin } from '../operators/operator-pin';
import { PinLock } from '../remote/pin-lock';
import type { WebSocketConnection } from '../remote/websocket';
import type { ShowSession } from '../shows/show-session';
import type { EventBus } from '../transport/event-bus';

/** The Direction must say who it is within this time, or the connection is closed */
const HELLO_MS = 5000;

interface Linked extends DirectionLinkInfo {
    connection: WebSocketConnection;
}

export class DirectionLink {
    private readonly pins = new PinLock();
    private linked: Linked | null = null;

    constructor(private readonly session: ShowSession, private readonly bus: EventBus) {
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

    /** A new connection on the path of the channel */
    add(connection: WebSocketConnection, address: string): void {
        let entered = false;
        const timeout = setTimeout(() => connection.close(4002), HELLO_MS);
        connection.onClose(() => {
            clearTimeout(timeout);
            if (this.linked?.connection === connection) {
                this.linked = null;
                this.bus.emit('direction.linkChanged', { direction: null });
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
        if (project === null) {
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
        connection.onMessage(() => connection.close(1008));
        const welcome: ToDirectionMessage = { type: 'welcome', project: { id: project.id, name: project.name, contexts: [...project.contexts] } };
        connection.send(JSON.stringify(welcome));
        this.sendDefinitions(connection);
        this.bus.emit('direction.linkChanged', { direction: this.current() });
    }

    private sendDefinitions(connection: WebSocketConnection): void {
        if (this.session.summary() === null) {
            return;
        }
        const message: ToDirectionMessage = { type: 'definitions', definitions: buildDefinitions(this.session.snapshot().document) };
        connection.send(JSON.stringify(message));
    }
}
