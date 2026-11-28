/**
 * The node side of a session: joins a master with the PIN of an operator and
 * keeps the connection, told who else is there. Uses the WebSocket of
 * Node.js, no dependency.
 */

import type { OperatorProfile } from '../../shared/show/operators';
import type { CopyState, JoinAnswer, JoinError, SessionMachine, SessionMessage, ActivityMessage, SessionActivity } from '../../shared/session/session';
import type { EventMessage, ResponseMessage } from '../../shared/transport/protocol';
import { updateCopy, type ShowManifest } from './show-files-sync';

const JOIN_MS = 8 * 1000;

export interface NodeState {
    show: string;
    showId: string;
    copy: CopyState;
    operator: OperatorProfile;
    machines: SessionMachine[];
    lost: boolean;
    /** The connection is open: requests can go to the master */
    connected: boolean;
}

export type NodeJoin = { joined: true } | { choices: Array<{ id: string; name: string }> } | { error: JoinError | 'unreachable' };

export class SessionNode {
    private socket: WebSocket | null = null;
    private current: NodeState | null = null;
    private readonly pending = new Map<number, (response: ResponseMessage) => void>();
    private nextId = 1;
    private base = '';
    private token = '';
    private syncing = false;
    private again = false;
    /** The copy has not been brought up to date since joining */
    private first = false;

    /**
     * @param changed - The state of the node changed
     * @param event - An event of the master
     * @param folder - Folder of the copy of a show
     * @param updated - Joining, the show had changed since the copy
     * @param activity - Another machine changed the show
     */
    constructor(
        private readonly changed: () => void,
        private readonly event: (message: EventMessage) => void,
        private readonly folder: (showId: string) => string,
        private readonly updated: (savedAt: string) => void,
        private readonly activity: (activity: SessionActivity) => void
    ) {}

    /** Folder of the copy of the show of the session, null out of one */
    get copyFolder(): string | null {
        return this.current === null ? null : this.folder(this.current.showId);
    }

    /** Sends a request to the master, answered with its response */
    request(method: string, params: unknown, id: number): Promise<ResponseMessage> {
        const socket = this.socket;
        const refused: ResponseMessage = { type: 'response', id, ok: false, error: { code: 'unreachable', message: 'The master does not answer' } };
        if (socket === null || socket.readyState !== WebSocket.OPEN) {
            return Promise.resolve(refused);
        }
        const own = this.nextId++;
        return new Promise((resolve) => {
            this.pending.set(own, (response) => resolve({ ...response, id }));
            socket.send(JSON.stringify({ type: 'request', id: own, method, params }));
        });
    }

    /** Null when this machine is not in a session */
    get state(): NodeState | null {
        return this.current;
    }

    async join(address: string, port: number, machine: { id: string; name: string }, pin: string, operator: string | undefined): Promise<NodeJoin> {
        const host = `${address.includes(':') ? `[${address}]` : address}:${port}`;
        let answer: JoinAnswer;
        try {
            const response = await fetch(`http://${host}/api/session/join`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ machine, pin, operator }),
                signal: AbortSignal.timeout(JOIN_MS)
            });
            answer = await response.json() as JoinAnswer;
        } catch {
            return { error: 'unreachable' };
        }
        if ('error' in answer || 'choices' in answer) {
            return answer;
        }
        this.leave();
        // The show identifier names a folder: nothing but letters, digits and dashes
        const showId = String(answer.showId).replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) || 'show';
        this.base = `http://${host}`;
        this.first = true;
        this.token = answer.token;
        this.current = { show: String(answer.show), showId, operator: answer.operator, machines: [], lost: false, connected: false, copy: { done: 0, total: 0, savedAt: '', failed: false } };
        const socket = new WebSocket(`ws://${host}/api/session/socket?token=${encodeURIComponent(answer.token)}`);
        this.socket = socket;
        socket.addEventListener('message', (event) => this.receive(socket, String(event.data)));
        socket.addEventListener('open', () => {
            if (this.socket === socket && this.current !== null) {
                this.current = { ...this.current, connected: true };
            }
            this.changed();
            void this.sync();
        });
        socket.addEventListener('close', () => {
            this.failPending();
            if (this.socket === socket && this.current !== null) {
                this.socket = null;
                this.current = { ...this.current, machines: [], lost: true, connected: false };
                this.changed();
            }
        });
        this.changed();
        return { joined: true };
    }

    leave(): void {
        const socket = this.socket;
        this.socket = null;
        this.current = null;
        socket?.close();
        this.failPending();
        this.changed();
    }

    private receive(socket: WebSocket, text: string): void {
        if (this.socket !== socket || this.current === null) {
            return;
        }
        let message: { type?: unknown };
        try {
            message = JSON.parse(text) as typeof message;
        } catch {
            return;
        }
        if (message.type === 'session' && Array.isArray((message as SessionMessage).machines)) {
            const { show, machines } = message as SessionMessage;
            this.current = { ...this.current, show: String(show), machines };
            this.changed();
        } else if (message.type === 'activity') {
            this.activity((message as ActivityMessage).activity);
        } else if (message.type === 'files') {
            void this.sync();
        } else if (message.type === 'event') {
            this.event(message as EventMessage);
        } else if (message.type === 'response') {
            const response = message as ResponseMessage;
            this.pending.get(response.id)?.(response);
            this.pending.delete(response.id);
        }
    }

    private failPending(): void {
        this.pending.forEach((answer) => answer({ type: 'response', id: 0, ok: false, error: { code: 'unreachable', message: 'The master does not answer' } }));
        this.pending.clear();
    }

    /** Brings the copy of the show up to date; a change meanwhile starts it again */
    private async sync(): Promise<void> {
        if (this.syncing) {
            this.again = true;
            return;
        }
        this.syncing = true;
        const state = this.current;
        const token = this.token;
        if (state !== null) {
            const copy = (part: Partial<CopyState>): void => {
                if (this.current !== null && this.token === token) {
                    this.current = { ...this.current, copy: { ...this.current.copy, ...part } };
                    this.changed();
                }
            };
            const get = async (route: string): Promise<Response> => {
                const response = await fetch(`${this.base}/api/session/${route}`, { headers: { 'x-session-token': token } });
                if (!response.ok || response.body === null) {
                    throw new Error(`Session file not given: ${response.status}`);
                }
                return response;
            };
            try {
                const manifest = await (await get('manifest')).json() as ShowManifest;
                const files = await updateCopy(this.folder(state.showId), manifest,
                    async (name) => (await get(`file?path=${encodeURIComponent(name)}`)).body as ReadableStream,
                    (done, total) => copy({ done, total, failed: false }));
                copy({ savedAt: manifest.savedAt, failed: false });
                // Only what changed while this machine was off: later changes are told as they are made
                if (this.first && files.length > 0 && this.token === token) {
                    this.updated(manifest.savedAt);
                }
                this.first = false;
            } catch (error) {
                console.warn('Copy of the show not updated', error);
                copy({ failed: true });
            }
        }
        this.syncing = false;
        if (this.again) {
            this.again = false;
            void this.sync();
        }
    }
}
