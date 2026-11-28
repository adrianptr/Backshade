/**
 * The node side of a session: joins a master with the PIN of an operator and
 * keeps the connection, told who else is there. Uses the WebSocket of
 * Node.js, no dependency.
 */

import type { OperatorProfile } from '../../shared/show/operators';
import { COPY_RETRIES, CONNECTION_PROBLEMS, type CopyState, JoinAnswer, JoinError, SessionMachine, SessionMessage, ActivityMessage, SessionActivity, ClockMessage, ClockState } from '../../shared/session/session';
import type { EventMessage, ResponseMessage } from '../../shared/transport/protocol';
import type { HeldOutput } from '../../shared/session/hardware';
import { LEAVING } from '../../shared/session/session';
import { SESSION_ENDED } from '../remote/remote-clients';
import { ClockEstimate, sessionTime } from './clock';
import { copyProblem, TransferError, updateCopy, type CopyProgress, type ShowManifest } from './show-files-sync';

const JOIN_MS = 8 * 1000;
/** Time between two measures of the clock */
const CLOCK_MS = 2000;
/** Wait before an automatic attempt of the copy, and time between two reports of its progress */
const RETRY_MS = 3000;
const PROGRESS_MS = 200;

export interface NodeState {
    show: string;
    showId: string;
    copy: CopyState;
    operator: OperatorProfile;
    machines: SessionMachine[];
    lost: boolean;
    /** The connection is open: requests can go to the master */
    connected: boolean;
    clock: ClockState | null;
    outputs: HeldOutput[];
    free: string[];
    /** The master put this machine out, or closed the session */
    ended: boolean;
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
    private estimate = new ClockEstimate();
    private clockTimer: NodeJS.Timeout | null = null;

    /**
     * @param changed - The state of the node changed
     * @param event - An event of the master
     * @param folder - Folder of the copy of a show
     * @param updated - Joining, the show had changed since the copy
     * @param activity - Another machine changed the show
     * @param replica - A message for the light engine of this node
     */
    constructor(
        private readonly changed: () => void,
        private readonly event: (message: EventMessage) => void,
        private readonly folder: (showId: string) => string,
        private readonly updated: (savedAt: string) => void,
        private readonly activity: (activity: SessionActivity) => void,
        private readonly replica: (message: unknown) => void
    ) {}

    send(message: object): void {
        if (this.socket?.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify(message));
        }
    }

    /** Folder of the copy of the show of the session, null out of one */
    get copyFolder(): string | null {
        return this.current === null ? null : this.folder(this.current.showId);
    }

    /** Time of the master now, as this node reckons it */
    masterTime(): number {
        return sessionTime() + this.estimate.offset;
    }

    /** Asks the master its time now and then; a few quick questions at the start */
    private startClock(socket: WebSocket): void {
        this.estimate = new ClockEstimate();
        const ask = (): void => {
            if (this.socket === socket && socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: 'clock', sent: sessionTime() }));
            }
        };
        for (let index = 0; index < 5; index++) {
            setTimeout(ask, index * 100);
        }
        this.clockTimer = setInterval(ask, CLOCK_MS);
    }

    private stopClock(): void {
        clearInterval(this.clockTimer ?? undefined);
        this.clockTimer = null;
    }

    private clockAnswer(socket: WebSocket, message: ClockMessage, back: number): void {
        if (message.type !== 'clock' || message.received === undefined || message.answered === undefined || this.current === null) {
            return;
        }
        this.estimate.add(message.sent, message.received, message.answered, back);
        const clock = { latency: Math.round(this.estimate.latency), offset: Math.round(this.estimate.offset) };
        socket.send(JSON.stringify({ type: 'clock-report', latency: this.estimate.latency }));
        const before = this.current.clock;
        if (before === null || Math.abs(before.latency - clock.latency) >= 2 || Math.abs(before.offset - clock.offset) >= 5) {
            this.current = { ...this.current, clock };
            this.changed();
        }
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
        this.token = answer.token;
        this.current = { show: String(answer.show), showId, operator: answer.operator, machines: [], lost: false, connected: false, clock: null, outputs: [], free: [], ended: false, copy: { done: 0, total: 0, bytesDone: 0, bytesTotal: 0, file: '', savedAt: '', active: true, joining: true, attempt: 0, failed: false, problem: null } };
        const socket = new WebSocket(`ws://${host}/api/session/socket?token=${encodeURIComponent(answer.token)}`);
        this.socket = socket;
        socket.addEventListener('message', (event) => this.receive(socket, String(event.data)));
        socket.addEventListener('open', () => {
            if (this.socket === socket && this.current !== null) {
                this.current = { ...this.current, connected: true };
            }
            this.changed();
            this.startClock(socket);
            void this.sync();
        });
        socket.addEventListener('close', (event) => {
            if (this.socket === socket) {
                this.stopClock();
            }
            this.failPending();
            if (this.socket === socket && this.current !== null) {
                this.socket = null;
                this.current = { ...this.current, machines: [], lost: true, connected: false, ended: event.code === SESSION_ENDED };
                this.changed();
            }
        });
        this.changed();
        return { joined: true };
    }

    /** @param onPurpose - False when the app quits: the master warns about its outputs */
    leave(onPurpose = true): void {
        this.stopClock();
        const socket = this.socket;
        this.socket = null;
        this.current = null;
        if (onPurpose && socket?.readyState === WebSocket.OPEN) {
            socket.send(LEAVING);
        }
        socket?.close();
        this.failPending();
        this.changed();
    }

    private receive(socket: WebSocket, text: string): void {
        const back = sessionTime();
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
            const { show, machines, outputs, free } = message as SessionMessage;
            this.current = { ...this.current, show: String(show), machines, outputs: Array.isArray(outputs) ? outputs : [], free: Array.isArray(free) ? free : [] };
            this.changed();
        } else if (message.type === 'command' || message.type === 'document' || message.type === 'snapshot' || message.type === 'sync') {
            this.replica(message);
        } else if (message.type === 'activity') {
            this.activity((message as ActivityMessage).activity);
        } else if (message.type === 'clock') {
            this.clockAnswer(socket, message as ClockMessage, back);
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

    /** Tries the copy again after its automatic attempts failed */
    retry(): void {
        if (this.current?.copy.failed === true) {
            this.setCopy({ failed: false, problem: null, attempt: 0, active: true });
            void this.sync();
        }
    }

    private setCopy(part: Partial<CopyState>, token = this.token): void {
        if (this.current !== null && this.token === token) {
            this.current = { ...this.current, copy: { ...this.current.copy, ...part } };
            this.changed();
        }
    }

    /**
     * Brings the copy of the show up to date, trying a few times when it is
     * interrupted; a change of the master meanwhile starts it again.
     */
    private async sync(): Promise<void> {
        if (this.syncing) {
            this.again = true;
            return;
        }
        this.syncing = true;
        this.again = false;
        const token = this.token;
        const still = (): boolean => this.current !== null && this.token === token && !this.current.lost;
        for (let attempt = 0; still(); attempt++) {
            // The reason of the last interruption stays on screen while trying again
            this.setCopy({ active: true, attempt, failed: false, ...(attempt === 0 ? { problem: null } : {}), file: '', done: 0, total: 0, bytesDone: 0, bytesTotal: 0 }, token);
            try {
                await this.copyOnce(token);
                break;
            } catch (error) {
                console.warn('Copy of the show interrupted', error);
                const problem = copyProblem(error, this.current === null ? '' : this.folder(this.current.showId), this.current?.copy.file ?? '');
                // Only the connection may come back by itself
                if (attempt >= COPY_RETRIES || !CONNECTION_PROBLEMS.includes(problem.kind)) {
                    this.setCopy({ active: false, failed: true, problem }, token);
                    break;
                }
                this.setCopy({ problem }, token);
                await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
            }
        }
        this.syncing = false;
        // A newer save, or another session, waits for its turn
        if (this.again || (this.token !== token && this.current !== null)) {
            void this.sync();
        }
    }

    private async copyOnce(token: string): Promise<void> {
        const state = this.current;
        if (state === null || this.token !== token) {
            return;
        }
        const get = async (route: string, headers: Record<string, string> = {}): Promise<Response> => {
            const response = await fetch(`${this.base}/api/session/${route}`, { headers: { ...headers, 'x-session-token': token } });
            if (!response.ok || response.body === null) {
                throw new TransferError('refused', `The master answered ${response.status}`);
            }
            return response;
        };
        const manifest = await (await get('manifest')).json() as ShowManifest;
        let told = 0;
        let last = null as CopyProgress | null;
        let files: string[];
        try {
            files = await updateCopy(this.folder(state.showId), manifest, async (name, from) => {
                const response = await get(`file?path=${encodeURIComponent(name)}`, from > 0 ? { range: `bytes=${from}-` } : {});
                return { body: response.body as ReadableStream<Uint8Array>, from: response.status === 206 ? from : 0 };
            }, (progress) => {
                // Leaving the session stops the copy
                if (this.token !== token || this.current === null) {
                    throw new Error('Session left');
                }
                const another = last?.file !== progress.file;
                last = progress;
                if (another || Date.now() - told > PROGRESS_MS) {
                    told = Date.now();
                    this.setCopy(progress, token);
                }
            });
        } finally {
            // The numbers of the end are shown, also when it stops with an error
            if (last !== null) {
                this.setCopy(last, token);
            }
        }
        const joining = this.current?.copy.joining === true;
        this.setCopy({ ...(last ?? {}), savedAt: manifest.savedAt, active: false, joining: false, attempt: 0 }, token);
        // Only what changed while this machine was off: later changes are told as they are made
        if (joining && files.length > 0 && this.token === token) {
            this.updated(manifest.savedAt);
        }
    }
}
