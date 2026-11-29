/**
 * Remote clients connected with a WebSocket, one per tab of a browser:
 * their requests run through the router like the ones of the windows, each
 * with its own operator, and the engine events reach them. Without a show
 * open there are no operators: one remote client at a time uses the
 * computer (decided by the human), the others wait until it leaves or a
 * show is opened.
 */

import { isRequestMessage, type ResponseMessage } from '../../shared/transport/protocol';
import type { EngineEvent, EngineMethod } from '../../shared/transport/engine-api';
import type { EventBus } from '../transport/event-bus';
import type { RequestRouter } from '../transport/request-router';
import { HeldControls } from './held-controls';
import { LOCAL_ONLY_EVENTS, LOCAL_ONLY_METHODS } from './remote-methods';
import type { WebSocketConnection } from './websocket';

/** What a client waiting for the computer can ask */
const WAITING_METHODS: ReadonlySet<string> = new Set<EngineMethod>(['app.getInfo', 'remote.claim', 'show.getCurrent', 'operators.getState', 'settings.get']);

interface Client {
    /** Key of the connection: it has its own operator and edit locks */
    id: string;
    connection: WebSocketConnection;
    /** Network address, for the PIN guesses and the media */
    address: string;
    held: HeldControls;
}

export class RemoteClients {
    private readonly router: RequestRouter;
    private readonly showOpen: () => boolean;
    private readonly clients = new Set<Client>();
    private nextId = 1;
    /** Remote client using the computer while no show is open */
    private holder: Client | null = null;

    /**
     * @param showOpen - A show is open on the computer
     */
    constructor(router: RequestRouter, bus: EventBus, showOpen: () => boolean) {
        this.router = router;
        this.showOpen = showOpen;
        bus.addSink((message) => {
            if (LOCAL_ONLY_EVENTS.has(message.event as EngineEvent)) {
                return;
            }
            const text = JSON.stringify(message);
            this.clients.forEach((client) => client.connection.send(text));
        });
    }

    /** A remote client is connected from this address */
    hasAddress(address: string): boolean {
        return [...this.clients].some((client) => client.address === address);
    }

    /** Adds the connection of a tab */
    add(connection: WebSocketConnection, address: string): void {
        const client: Client = { id: `remote:${this.nextId++}`, connection, address, held: new HeldControls() };
        this.clients.add(client);
        connection.onMessage((text) => void this.receive(client, text));
        connection.onClose(() => {
            this.clients.delete(client);
            if (this.holder === client) {
                this.holder = null;
            }
            // Released by the engine itself: what the client held stays at no level
            for (const release of client.held.releases()) {
                void this.router.handle({ type: 'request', id: 0, ...release }, { transport: 'internal' });
            }
            this.router.clientGone(client.id);
        });
    }

    closeAll(): void {
        for (const client of [...this.clients]) {
            client.connection.close(1001);
        }
    }

    /**
     * The client may use the computer: always with a show open, otherwise
     * only the first one that asks, until it leaves.
     */
    private claim(client: Client): boolean {
        if (this.showOpen()) {
            return true;
        }
        if (this.holder === null || !this.clients.has(this.holder)) {
            this.holder = client;
        }
        return this.holder === client;
    }

    private async receive(client: Client, text: string): Promise<void> {
        let message: unknown;
        try {
            message = JSON.parse(text);
        } catch {
            client.connection.close(1003);
            return;
        }
        if (!isRequestMessage(message)) {
            client.connection.close(1003);
            return;
        }
        const answer = (response: ResponseMessage): void => client.connection.send(JSON.stringify(response));
        const refuse = (code: string, reason: string): void => answer({ type: 'response', id: (message as { id: number }).id, ok: false, error: { code, message: reason } });
        if (LOCAL_ONLY_METHODS.has(message.method as EngineMethod)) {
            refuse('desktop-only', 'Not available to remote clients');
            return;
        }
        const granted = this.claim(client);
        if (message.method === 'remote.claim') {
            answer({ type: 'response', id: message.id, ok: true, result: { granted } });
            return;
        }
        if (!granted && !WAITING_METHODS.has(message.method)) {
            refuse('computer-busy', 'Another device is using this computer');
            return;
        }
        // Followed before it runs: a disconnection while it runs releases it too
        client.held.follow(message.method, message.params);
        answer(await this.router.handle(message, { transport: 'remote', client: client.id, address: client.address }));
    }
}
