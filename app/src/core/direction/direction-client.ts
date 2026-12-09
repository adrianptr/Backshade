/**
 * Connection of a Direction to one client (25.2.2): the WebSocket on the
 * channel of the client, the entry with a PIN, and what the client tells:
 * its project and its definitions. It does not reconnect by itself: the
 * manager decides when to try again.
 */

import { DIRECTION_PATH, MAX_MESSAGE_LENGTH, type AnnouncedProject, type DirectedCommand, type RefusalReason, type ToClientMessage, type ToDirectionMessage } from '../../shared/direction/direction';
import { normalizeDefinitions, type ProjectDefinitions } from '../../shared/definitions/definitions';
import { listContexts } from '../../shared/show/contexts';
import { ClockEstimate, sessionTime } from '../network/clock';

/** Seconds to wait for the client before giving up */
const CONNECT_MS = 5000;
/** Time between two measures of the latency of the link */
const PING_EVERY_MS = 2000;
/** A linked client that does not answer for this long is taken as lost (cable pulled, computer off) */
const SILENCE_MS = 7000;

/** Timing of the heartbeat of a link */
export interface LinkTiming {
    pingEveryMs: number;
    silenceMs: number;
}

export type ClientState = 'connecting' | 'linked' | 'refused' | 'closed';

export interface ClientHandlers {
    welcome(project: AnnouncedProject): void;
    definitions(definitions: ProjectDefinitions): void;
    /** Any other message of the client (a redundancy gets its files and live state) */
    other?(message: { type: string }): void;
    /** The state changed; the reason is given for a refusal */
    state(state: ClientState, reason?: RefusalReason | 'unreachable'): void;
}

export class DirectionClient {
    private socket: WebSocket | null = null;
    private timeout: NodeJS.Timeout | null = null;
    private ended = false;
    private pinger: NodeJS.Timeout | null = null;
    private pings = 0;
    private lastHeard = 0;
    /** Latency and difference between the clock of the client and ours, measured while linked */
    readonly clock = new ClockEstimate();
    state: ClientState = 'connecting';
    reason: RefusalReason | 'unreachable' | null = null;

    constructor(
        readonly address: string,
        readonly port: number,
        private readonly direction: { id: string; name: string },
        private readonly pin: string,
        private readonly handlers: ClientHandlers,
        /** Path of the channel: the one of a Direction, or of a redundancy */
        private readonly path: string = DIRECTION_PATH,
        private readonly timing: LinkTiming = { pingEveryMs: PING_EVERY_MS, silenceMs: SILENCE_MS }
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
            socket = new WebSocket(`ws://${host.replace(/^\[(\d+\.\d+\.\d+\.\d+)\]$/, '$1')}:${this.port}${this.path}`);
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

    /** HTTP address of the web server of the client, for a path on it */
    url(path: string): string {
        const address = this.address.replace(/^::ffff:/, '');
        return `http://${address.includes(':') ? `[${address}]` : address}:${this.port}${path}`;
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
            this.startPings();
            this.handlers.welcome({ id: String(message.project.id), name: String(message.project.name), contexts: listContexts(message.project.contexts) });
            this.handlers.state('linked');
        } else if (message.type === 'pong') {
            this.lastHeard = Date.now();
            this.clock.add(message.sent, message.received, message.answered, sessionTime());
        } else if (message.type === 'definitions') {
            const definitions = normalizeDefinitions(message.definitions);
            if (definitions !== null) {
                this.handlers.definitions(definitions);
            }
        } else if (typeof (message as { type?: unknown }).type === 'string') {
            this.handlers.other?.(message as { type: string });
        }
    }

    private startPings(): void {
        this.lastHeard = Date.now();
        const ping = (): void => {
            if (Date.now() - this.lastHeard > this.timing.silenceMs) {
                this.change('closed');
                return;
            }
            void this.send({ type: 'ping', id: this.pings++, sent: sessionTime() });
        };
        // A few quick ones at first, to know the clock before the first command
        ping();
        setTimeout(ping, 100).unref();
        setTimeout(ping, 300).unref();
        this.pinger = setInterval(ping, this.timing.pingEveryMs);
        this.pinger.unref();
    }

    private send(message: ToClientMessage): boolean {
        if (this.socket === null || this.socket.readyState !== WebSocket.OPEN) {
            return false;
        }
        this.socket.send(JSON.stringify(message));
        return true;
    }

    /**
     * Sends commands to run on the client at an instant of our session time
     * (0 for at once). The time is turned into the one of the client with the
     * difference measured between the two clocks; without a measure yet the
     * commands go at once. False when the client is not linked.
     */
    command(at: number, commands: DirectedCommand[]): boolean {
        if (this.state !== 'linked') {
            return false;
        }
        const instant = at > 0 && this.clock.known ? at + this.clock.offset : 0;
        return this.send({ type: 'commands', at: instant, commands });
    }

    /** The client forgets the commands waiting for their instant */
    cancel(): void {
        this.send({ type: 'cancel' });
    }

    /** Closes without telling */
    close(): void {
        if (this.pinger !== null) {
            clearInterval(this.pinger);
            this.pinger = null;
        }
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
