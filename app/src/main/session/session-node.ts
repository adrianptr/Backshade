/**
 * The node side of a session: joins a master with the PIN of an operator and
 * keeps the connection, told who else is there. A connection lost is joined
 * again by itself, with the same operator, until the machine leaves or the
 * master refuses; the PIN is kept in memory only for that. Uses the WebSocket
 * of Node.js, no dependency.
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
/** Without anything from the master for this long the connection is lost, and joined again after this */
const SILENT_MS = 8 * 1000;
const REJOIN_MS = 3000;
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
    /** Why joining again was given up */
    refused: JoinError | null;
    /** Joined again: the outputs of before are being taken */
    rejoining: boolean;
    /** The master it came back to was started again */
    restarted: boolean;
}

/** Who joined which master, to join it again */
interface Credentials {
    address: string;
    port: number;
    machine: { id: string; name: string };
    pin: string;
    operator: string;
}

export type NodeJoin = { joined: true } | { choices: Array<{ id: string; name: string }> } | { error: JoinError | 'unreachable' };

const hostOf = (address: string, port: number): string => `${address.includes(':') ? `[${address}]` : address}:${port}`;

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
    private credentials: Credentials | null = null;
    /** Identifier of the opening of the session joined */
    private session = '';
    private rejoinTimer: NodeJS.Timeout | null = null;
    private lastReceived = 0;

    /**
     * @param changed - The state of the node changed
     * @param event - An event of the master
     * @param folder - Folder of the copy of a show
     * @param updated - Joining, the show had changed since the copy
     * @param activity - Another machine changed the show
     * @param replica - A message for the replica of this node
     * @param find - Address of the master of a session with this name, searched on the network
     */
    constructor(
        private readonly changed: () => void,
        private readonly event: (message: EventMessage) => void,
        private readonly folder: (showId: string) => string,
        private readonly updated: (savedAt: string) => void,
        private readonly activity: (activity: SessionActivity) => void,
        private readonly replica: (message: unknown) => void,
        private readonly find: (show: string) => Promise<{ address: string; port: number } | null>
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
        this.lastReceived = sessionTime();
        this.clockTimer = setInterval(() => {
            // A cable pulled does not close the connection by itself
            if (this.socket === socket && sessionTime() - this.lastReceived > SILENT_MS) {
                this.drop(socket, false);
                socket.close();
            }
            ask();
        }, CLOCK_MS);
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
        socket.send(JSON.stringify({ type: 'clock-report', latency: this.estimate.latency, offset: this.estimate.offset }));
        const before = this.current.clock;
        if (before === null || Math.abs(before.latency - clock.latency) >= 2 || Math.abs(before.offset - clock.offset) >= 5) {
            this.current = { ...this.current, clock };
            this.changed();
        }
    }

    /**
     * Sends a request to the master, answered with its response.
     * @param client - Connection of this machine that asks, for the edit locks
     */
    request(method: string, params: unknown, id: number, client?: string): Promise<ResponseMessage> {
        const socket = this.socket;
        const refused: ResponseMessage = { type: 'response', id, ok: false, error: { code: 'unreachable', message: 'The master does not answer' } };
        if (socket === null || socket.readyState !== WebSocket.OPEN) {
            return Promise.resolve(refused);
        }
        const own = this.nextId++;
        return new Promise((resolve) => {
            this.pending.set(own, (response) => resolve({ ...response, id }));
            socket.send(JSON.stringify({ type: 'request', id: own, method, params, ...(client === undefined ? {} : { client }) }));
        });
    }

    /** Null when this machine is not in a session */
    get state(): NodeState | null {
        return this.current;
    }

    async join(address: string, port: number, machine: { id: string; name: string }, pin: string, operator: string | undefined): Promise<NodeJoin> {
        const answer = await this.ask({ address, port, machine, pin, operator });
        if ('error' in answer || 'choices' in answer) {
            return answer;
        }
        this.leave();
        this.credentials = { address, port, machine, pin, operator: answer.operator.id };
        this.session = answer.session;
        // The show identifier names a folder: nothing but letters, digits and dashes
        const showId = String(answer.showId).replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) || 'show';
        this.current = { show: String(answer.show), showId, operator: answer.operator, machines: [], lost: false, connected: false, clock: null, outputs: [], free: [], ended: false, refused: null, rejoining: false, restarted: false, copy: { done: 0, total: 0, bytesDone: 0, bytesTotal: 0, file: '', savedAt: '', active: true, joining: true, attempt: 0, failed: false, problem: null } };
        this.connect(address, port, answer.token);
        this.changed();
        return { joined: true };
    }

    private async ask({ address, port, machine, pin, operator }: Omit<Credentials, 'operator'> & { operator: string | undefined }): Promise<JoinAnswer | { error: 'unreachable' }> {
        try {
            const response = await fetch(`http://${hostOf(address, port)}/api/session/join`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ machine, pin, operator }),
                signal: AbortSignal.timeout(JOIN_MS)
            });
            return await response.json() as JoinAnswer;
        } catch {
            return { error: 'unreachable' };
        }
    }

    private connect(address: string, port: number, token: string): void {
        const host = hostOf(address, port);
        this.base = `http://${host}`;
        this.token = token;
        const socket = new WebSocket(`ws://${host}/api/session/socket?token=${encodeURIComponent(token)}`);
        this.socket = socket;
        const waiting = setTimeout(() => {
            if (this.socket === socket && socket.readyState !== WebSocket.OPEN) {
                this.drop(socket, false);
                socket.close();
            }
        }, JOIN_MS);
        socket.addEventListener('message', (event) => this.receive(socket, String(event.data)));
        socket.addEventListener('open', () => {
            clearTimeout(waiting);
            if (this.socket === socket && this.current !== null) {
                this.current = { ...this.current, connected: true };
                this.changed();
                this.startClock(socket);
                void this.sync();
            }
        });
        socket.addEventListener('close', (event) => {
            clearTimeout(waiting);
            this.drop(socket, event.code === SESSION_ENDED);
        });
    }

    /** The connection is gone: joined again by itself unless the master ended it */
    private drop(socket: WebSocket, ended: boolean): void {
        if (this.socket !== socket) {
            return;
        }
        this.stopClock();
        this.socket = null;
        this.failPending();
        if (this.current !== null) {
            this.current = { ...this.current, machines: [], lost: true, connected: false, rejoining: false, ended };
            this.changed();
            if (!ended) {
                this.rejoinLater();
            }
        }
    }

    private rejoinLater(): void {
        clearTimeout(this.rejoinTimer ?? undefined);
        this.rejoinTimer = setTimeout(() => void this.rejoin(), REJOIN_MS);
    }

    private async rejoin(): Promise<void> {
        const credentials = this.credentials;
        const waiting = (): boolean => this.credentials === credentials && this.current?.lost === true;
        if (credentials === null || !waiting()) {
            return;
        }
        let answer = await this.ask(credentials);
        // The master may have got another address
        if ('error' in answer && answer.error === 'unreachable' && waiting()) {
            const found = await this.find(this.current?.show ?? '').catch(() => null);
            if (found !== null && waiting()) {
                Object.assign(credentials, found);
                answer = await this.ask(credentials);
            }
        }
        if (!waiting() || this.current === null) {
            return;
        }
        if ('error' in answer) {
            if (answer.error === 'wrong-pin' || answer.error === 'operator-busy') {
                this.current = { ...this.current, refused: answer.error };
                this.changed();
            } else {
                this.rejoinLater();
            }
            return;
        }
        // Another show under the same name is not the one of this session
        if ('choices' in answer || String(answer.showId).replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) !== this.current.showId) {
            this.rejoinLater();
            return;
        }
        const restarted = answer.session !== this.session;
        this.session = answer.session;
        this.current = { ...this.current, operator: answer.operator, lost: false, connected: false, refused: null, rejoining: true, restarted, outputs: [], free: [] };
        this.connect(credentials.address, credentials.port, answer.token);
        this.changed();
    }

    /** The outputs of before were asked again: the node goes on */
    rejoined(): void {
        if (this.current?.rejoining === true) {
            this.current = { ...this.current, rejoining: false };
            this.changed();
        }
    }

    /** @param onPurpose - False when the app quits: the master warns about its outputs */
    leave(onPurpose = true): void {
        this.stopClock();
        clearTimeout(this.rejoinTimer ?? undefined);
        this.credentials = null;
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
        this.lastReceived = back;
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
