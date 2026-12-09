/**
 * Connection of a Direction to one client (25.2.2): the WebSocket on the
 * channel of the client, the entry with a PIN, and what the client tells:
 * its project and its definitions. It does not reconnect by itself: the
 * manager decides when to try again.
 */

import { DIRECTION_PATH, MAX_MESSAGE_LENGTH, type AnnouncedProject, type RefusalReason, type ToClientMessage, type ToDirectionMessage } from '../../shared/direction/direction';
import { normalizeDefinitions, type ProjectDefinitions } from '../../shared/definitions/definitions';
import { listContexts } from '../../shared/show/contexts';

/** Seconds to wait for the client before giving up */
const CONNECT_MS = 5000;

export type ClientState = 'connecting' | 'linked' | 'refused' | 'closed';

export interface ClientHandlers {
    welcome(project: AnnouncedProject): void;
    definitions(definitions: ProjectDefinitions): void;
    /** The state changed; the reason is given for a refusal */
    state(state: ClientState, reason?: RefusalReason | 'unreachable'): void;
}

export class DirectionClient {
    private socket: WebSocket | null = null;
    private timeout: NodeJS.Timeout | null = null;
    private ended = false;
    state: ClientState = 'connecting';
    reason: RefusalReason | 'unreachable' | null = null;

    constructor(
        readonly address: string,
        readonly port: number,
        private readonly direction: { id: string; name: string },
        private readonly pin: string,
        private readonly handlers: ClientHandlers
    ) {
        this.open();
    }

    private change(state: ClientState, reason?: RefusalReason | 'unreachable'): void {
        if (this.ended) {
            return;
        }
        this.state = state;
        this.reason = reason ?? null;
        if (state === 'refused' || state === 'closed') {
            this.close();
        }
        this.handlers.state(state, reason);
    }

    private open(): void {
        // An IPv6 address needs its brackets
        const host = this.address.includes(':') ? `[${this.address.replace(/^::ffff:/, '')}]` : this.address;
        let socket: WebSocket;
        try {
            socket = new WebSocket(`ws://${host.replace(/^\[(\d+\.\d+\.\d+\.\d+)\]$/, '$1')}:${this.port}${DIRECTION_PATH}`);
        } catch {
            this.change('closed', 'unreachable');
            return;
        }
        this.socket = socket;
        this.timeout = setTimeout(() => this.change('closed', 'unreachable'), CONNECT_MS);
        socket.onopen = () => {
            const hello: ToClientMessage = { type: 'hello', direction: this.direction, pin: this.pin };
            socket.send(JSON.stringify(hello));
        };
        socket.onmessage = (event) => this.receive(String(event.data));
        socket.onerror = () => this.change('closed', this.state === 'linked' ? undefined : 'unreachable');
        socket.onclose = () => this.change(this.state === 'refused' ? 'refused' : 'closed', this.state === 'linked' ? undefined : this.reason ?? 'unreachable');
    }

    private receive(text: string): void {
        if (text.length > MAX_MESSAGE_LENGTH) {
            this.change('closed');
            return;
        }
        let message: ToDirectionMessage;
        try {
            message = JSON.parse(text) as ToDirectionMessage;
        } catch {
            return;
        }
        if (message.type === 'refused') {
            this.change('refused', message.reason);
        } else if (message.type === 'welcome') {
            if (this.timeout !== null) {
                clearTimeout(this.timeout);
                this.timeout = null;
            }
            this.state = 'linked';
            this.handlers.welcome({ id: String(message.project.id), name: String(message.project.name), contexts: listContexts(message.project.contexts) });
            this.handlers.state('linked');
        } else if (message.type === 'definitions') {
            const definitions = normalizeDefinitions(message.definitions);
            if (definitions !== null) {
                this.handlers.definitions(definitions);
            }
        }
    }

    /** Closes without telling */
    close(): void {
        this.ended = this.ended || this.state === 'closed' || this.state === 'refused';
        if (this.timeout !== null) {
            clearTimeout(this.timeout);
            this.timeout = null;
        }
        const socket = this.socket;
        this.socket = null;
        if (socket !== null) {
            socket.onclose = null;
            socket.onerror = null;
            socket.onmessage = null;
            try {
                socket.close();
            } catch {
                // Already closed
            }
        }
    }

    /** Leaves for good: nothing more is told */
    stop(): void {
        this.ended = true;
        this.close();
    }
}
