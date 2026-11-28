/**
 * The master side of a session: the machines that joined, each with the PIN
 * of an operator of the open show. An operator is on one machine at a time
 * (decided by the human), the master included. A node stays while its
 * connection is open and its operator keeps the same PIN; the outputs it
 * took are free as soon as it goes away. Those of a node that fell are driven
 * by nobody until another takes them (decided by the human). The master may
 * take back only those it really reaches, over the network. Which outputs are
 * of the nodes is remembered, so after an unexpected end the master does not
 * send over a node still running them.
 */

import { randomBytes } from 'node:crypto';
import { effectiveAccess, isValidPin, operatorProfile, type ShowOperator } from '../../shared/show/operators';
import type { ReplicaMessage } from '../../shared/session/replica';
import type { HeldMemory, HeldOutput, LostNode } from '../../shared/session/hardware';
import { LEAVING, type ClockMessage, type JoinAnswer, SessionMachine, SessionMessage } from '../../shared/session/session';
import { sessionTime } from './clock';
import { matchesPin } from '../operators/operator-pin';
import { PinLock } from '../remote/pin-lock';
import type { WebSocketConnection } from '../remote/websocket';
import { listFiles, type ShowManifest } from './show-files-sync';

/** Time a machine has to connect after joining */
const CONNECT_MS = 15 * 1000;
const MAX_NODES = 32;
/** Close codes: the node is put out of the session, or the master goes away */
const PUT_OUT = 4001;
const GOING_AWAY = 1001;

interface Node {
    id: string;
    name: string;
    operatorId: string;
    pinHash: string;
    token: string;
    connection: WebSocketConnection | null;
    /** One way delay the node measured, null until then */
    latency: number | null;
    offset: number;
    /** Ends a join that never connected */
    waiting: NodeJS.Timeout | null;
    /** It said it is leaving on purpose */
    leaving: boolean;
    /** Its replica engine */
    replica: 'off' | 'wanted' | 'ready';
    apart: boolean;
}

export interface SessionMasterContext {
    /** Name of the open show, null without one */
    show: () => string | null;
    showId: () => string | null;
    /** Date of the last save of the show */
    savedAt: () => string;
    operators: () => readonly ShowOperator[];
    /** Operator entered on the master, null for none */
    masterOperator: () => string | null;
    /** This machine */
    machine: () => { id: string; name: string };
    changed: () => void;
    /** Runs a request of a node as its operator, and gives the response as text */
    request: (text: string, operatorId: string, node: string) => Promise<string | null>;
    /** The node went away: what it held is released */
    gone: (node: string) => void;
    /** Folder of the open show, null without one */
    folder: () => string | null;
    /** A node asks for the picture of the running show, to compute its outputs */
    wanted: (node: string) => void;
    /** Keeps what the nodes have of a show */
    remember: (showId: string, memory: HeldMemory) => void;
    /** The network reaches what is behind an output, so the master can drive it */
    network: (key: string) => boolean;
}

export class SessionMaster {
    private readonly nodes = new Map<string, Node>();
    /** Outputs taken, by key: the node holding each one */
    private readonly taken = new Map<string, Node>();
    /** Nodes that went away holding outputs, by operator */
    private readonly lost = new Map<string, LostNode>();
    /** Outputs of the fallen nodes, driven by nobody */
    private readonly orphaned = new Set<string>();
    /** Universes a node sends through its own USB interfaces */
    private readonly usb = new Set<string>();
    /** Distinguishes this opening of the session from one before a restart */
    private sessionId = '';
    /** Show whose outputs are remembered, null with nothing to remember */
    private remembered: string | null = null;
    private closing = false;
    private readonly pins = new PinLock();
    private opened = false;

    constructor(private readonly context: SessionMasterContext) {}

    get isOpen(): boolean {
        return this.opened && this.context.show() !== null;
    }

    open(): void {
        this.sessionId = randomBytes(8).toString('hex');
        this.remembered = this.context.showId();
        this.opened = true;
        this.context.changed();
    }

    /** @param quitting - The program is closing: the nodes lose the master, they are not put out */
    close(quitting = false): void {
        // What is remembered stays as it is while the nodes go
        this.closing = true;
        this.opened = false;
        for (const node of [...this.nodes.values()]) {
            node.leaving = true;
            this.remove(node, quitting ? GOING_AWAY : PUT_OUT);
        }
        this.lost.clear();
        if (!quitting) {
            // Closing on purpose stops the nodes: nothing is theirs any more
            this.orphaned.clear();
            this.usb.clear();
            this.closing = false;
            this.persist();
            this.remembered = null;
            this.context.changed();
        }
    }

    /** After an unexpected end: the outputs the nodes had are left to them */
    restore(showId: string, memory: HeldMemory): void {
        this.remembered = showId;
        memory.keys.forEach((key) => this.orphaned.add(key));
        memory.usb.forEach((key) => this.usb.add(key));
        this.context.changed();
    }

    /** The operator does not wait for the nodes: the master drives everything */
    forget(): void {
        this.orphaned.clear();
        this.context.changed();
    }

    /** Saves which outputs are of the nodes */
    persist(): void {
        if (this.remembered !== null && !this.closing) {
            this.context.remember(this.remembered, { keys: [...new Set([...this.orphaned, ...this.taken.keys()])].sort(), usb: [...this.usb].sort() });
        }
    }

    /** The operator is on a node: it cannot enter elsewhere */
    holds(operatorId: string): boolean {
        return [...this.nodes.values()].some((node) => node.operatorId === operatorId);
    }

    /** The master first, then the nodes connected */
    machines(): SessionMachine[] {
        const operators = this.context.operators();
        const name = (id: string | null): string | null => operators.find((operator) => operator.id === id)?.name ?? null;
        return [
            { ...this.context.machine(), operator: name(this.context.masterOperator()), master: true },
            ...[...this.nodes.values()].filter((node) => node.connection !== null)
                .map((node) => ({ id: node.id, name: node.name, operator: name(node.operatorId), master: false, ...(node.latency === null ? {} : { latency: node.latency, offset: node.offset }), ...(node.replica === 'off' ? {} : { replica: node.replica }), ...(node.apart && node.replica === 'ready' ? { apart: true } : {}) }))
        ];
    }

    /**
     * A machine asks to join with the PIN of an operator.
     * @param operatorId - Chosen operator, when several have the PIN
     */
    async join(address: string, machine: { id: string; name: string }, pin: unknown, operatorId: unknown): Promise<JoinAnswer> {
        if (!this.isOpen) {
            return { error: 'no-session' };
        }
        if (this.pins.isLocked(address)) {
            return { error: 'pin-locked' };
        }
        let matches = isValidPin(pin) ? this.context.operators().filter((operator) => matchesPin(pin, operator)) : [];
        if (typeof operatorId === 'string') {
            matches = matches.filter((operator) => operator.id === operatorId);
        }
        if (matches.length === 0) {
            await this.pins.fail(address);
            return { error: 'wrong-pin' };
        }
        this.pins.succeed(address);
        if (matches.length > 1) {
            return { choices: matches.map(({ id, name }) => ({ id, name })) };
        }
        const operator = matches[0];
        const elsewhere = [...this.nodes.values()].some((node) => node.operatorId === operator.id && node.id !== machine.id);
        if (elsewhere || this.context.masterOperator() === operator.id || machine.id === this.context.machine().id) {
            return { error: 'operator-busy' };
        }
        const before = this.nodes.get(machine.id);
        if (before !== undefined) {
            this.remove(before);
        }
        if (this.nodes.size >= MAX_NODES) {
            return { error: 'no-session' };
        }
        const node: Node = { ...machine, operatorId: operator.id, pinHash: operator.pinHash, token: randomBytes(32).toString('hex'), connection: null, waiting: null, latency: null, offset: 0, leaving: false, replica: 'off', apart: false };
        node.waiting = setTimeout(() => this.remove(node), CONNECT_MS);
        this.nodes.set(machine.id, node);
        return { token: node.token, show: this.context.show() ?? '', showId: this.context.showId() ?? '', operator: { ...operatorProfile(operator), access: effectiveAccess(operator) }, session: this.sessionId };
    }

    /** The connection of a machine that joined; false for an unknown token */
    connect(token: string, connection: WebSocketConnection): boolean {
        const node = [...this.nodes.values()].find((item) => item.token === token && item.connection === null);
        if (node === undefined) {
            return false;
        }
        if (node.waiting !== null) {
            clearTimeout(node.waiting);
            node.waiting = null;
        }
        node.connection = connection;
        // The operator is back, maybe on another machine
        this.lost.delete(node.operatorId);
        connection.onMessage((text) => {
            if (text === LEAVING) {
                node.leaving = true;
            } else if (text.startsWith('{"type":"replica"')) {
                this.replica(node, text);
            } else if (!this.clock(node, text, sessionTime())) {
                void this.context.request(text, node.operatorId, node.id).then((response) => {
                    if (response !== null) {
                        connection.send(response);
                    }
                });
            }
        });
        connection.onClose(() => {
            this.context.gone(node.id);
            this.release(node);
            if (this.nodes.get(node.id) === node) {
                this.nodes.delete(node.id);
                this.context.changed();
            }
        });
        this.context.changed();
        return true;
    }

    /** What the files of the show are now */
    async manifest(folder: string): Promise<ShowManifest> {
        return { show: this.context.showId() ?? '', name: this.context.show() ?? '', savedAt: this.context.savedAt(), files: await listFiles(folder) };
    }

    /** Show folder for a node connected with its token, null otherwise */
    folderFor(token: string): string | null {
        return [...this.nodes.values()].some((node) => node.token === token && node.connection !== null) ? this.context.folder() : null;
    }

    /**
     * A node takes or leaves an output.
     * @returns false when another node holds it
     */
    assign(nodeId: string, key: string, take: boolean, usb = false): boolean {
        const node = this.nodes.get(nodeId);
        if (node === undefined) {
            return false;
        }
        const holder = this.taken.get(key);
        if (holder !== undefined && holder !== node) {
            return false;
        }
        if (take && usb) {
            this.usb.add(key);
        } else {
            this.usb.delete(key);
        }
        if (take) {
            this.taken.set(key, node);
            if (node.replica === 'ready') {
                this.orphaned.delete(key);
            }
        } else {
            this.taken.delete(key);
        }
        this.context.changed();
        return true;
    }

    /** Frees the outputs of a node going away, and remembers it unless it left on purpose */
    private release(node: Node): void {
        const outputs = [...this.taken].filter(([, holder]) => holder === node).map(([key]) => key);
        if (outputs.length === 0) {
            return;
        }
        for (const key of outputs) {
            this.taken.delete(key);
        }
        if (!node.leaving) {
            outputs.forEach((key) => this.orphaned.add(key));
            const operator = this.context.operators().find((item) => item.id === node.operatorId);
            if (operator !== undefined) {
                this.lost.set(operator.id, { operator: operator.name, machine: node.name, outputs });
            }
        }
        this.context.changed();
    }

    /** The network reaches what is behind a free output: the master can drive it */
    reclaimable(): string[] {
        return this.free().filter((key) => !this.usb.has(key) && this.context.network(key));
    }

    /** The master takes back an output of a fallen node, one it reaches */
    reclaim(key: string): void {
        if (this.reclaimable().includes(key) && this.orphaned.delete(key)) {
            this.context.changed();
        }
    }

    /** Outputs of the fallen nodes nobody holds */
    free(): string[] {
        return [...this.orphaned].filter((key) => !this.taken.has(key));
    }

    /** Outputs the master does not drive: those computed by a node and those of the fallen ones */
    silenced(): Set<string> {
        return new Set([...this.orphaned, ...[...this.taken].filter(([, node]) => node.replica === 'ready').map(([key]) => key)]);
    }

    /** Nodes with a replica engine, with their latency in milliseconds */
    replicas(): Array<{ id: string; latency: number }> {
        return [...this.nodes.values()].filter((node) => node.replica !== 'off' && node.connection !== null)
            .map((node) => ({ id: node.id, latency: node.latency ?? 0 }));
    }

    sendTo(id: string, text: string): void {
        this.nodes.get(id)?.connection?.send(text);
    }

    private replica(node: Node, text: string): void {
        let state: unknown;
        try {
            state = (JSON.parse(text) as Partial<ReplicaMessage>).state;
        } catch {
            return;
        }
        const apart = (JSON.parse(text) as Partial<ReplicaMessage>).apart === true;
        if (state === 'ready' && node.replica === 'ready') {
            node.apart = apart;
            this.context.changed();
        } else if (state === 'wanted') {
            node.replica = 'wanted';
            this.context.changed();
            this.context.wanted(node.id);
        } else if (state === 'ready' && node.replica === 'wanted') {
            node.replica = 'ready';
            node.apart = apart;
            // From now on the node sends them, so they are not left still any more
            for (const [key, holder] of this.taken) {
                if (holder === node) {
                    this.orphaned.delete(key);
                }
            }
            this.context.changed();
        } else if (state === 'stopped') {
            node.replica = 'off';
            this.context.changed();
        }
    }

    /** Outputs taken, with who holds them */
    outputs(): HeldOutput[] {
        const operators = this.context.operators();
        return [...this.taken].map(([key, node]) => ({ key, operator: operators.find((item) => item.id === node.operatorId)?.name ?? '', machine: node.name }));
    }

    /** Nodes that went away with outputs and whose operator is not back */
    away(): LostNode[] {
        return [...this.lost.values()];
    }

    /** Name of the machine of a node */
    machineName(id: string): string {
        return this.nodes.get(id)?.name ?? '';
    }

    /** Sends a text to every node but one */
    broadcastBut(id: string | null, text: string): void {
        for (const node of this.nodes.values()) {
            if (node.id !== id) {
                node.connection?.send(text);
            }
        }
    }

    /** Sends a text to every node */
    broadcast(text: string): void {
        for (const node of this.nodes.values()) {
            node.connection?.send(text);
        }
    }

    /** Answers the clock questions and takes the latency reports; false for anything else */
    private clock(node: Node, text: string, received: number): boolean {
        if (!text.startsWith('{"type":"clock')) {
            return false;
        }
        try {
            const message = JSON.parse(text) as ClockMessage;
            if (message.type === 'clock') {
                node.connection?.send(JSON.stringify({ type: 'clock', sent: Number(message.sent), received, answered: sessionTime() }));
            } else if (message.type === 'clock-report' && Number.isFinite(message.latency)) {
                const latency = Math.round(Math.max(0, message.latency));
                const offset = Math.round(Number(message.offset) || 0);
                // Told only when it changes enough to matter, not at every measure
                if (node.latency === null || Math.abs(latency - node.latency) >= 2 || Math.abs(offset - node.offset) >= 5) {
                    node.latency = latency;
                    node.offset = offset;
                    this.context.changed();
                }
            }
        } catch {
            return true;
        }
        return true;
    }

    /** Drops the nodes whose operator is gone or changed PIN, and tells the others who is there */
    refresh(): void {
        const operators = this.context.operators();
        for (const node of [...this.nodes.values()]) {
            if (!operators.some((operator) => operator.id === node.operatorId && operator.pinHash === node.pinHash)) {
                this.remove(node);
            }
        }
        // Nobody waits for a deleted operator, or for one who entered on the master
        for (const id of this.lost.keys()) {
            if (id === this.context.masterOperator() || !operators.some((operator) => operator.id === id)) {
                this.lost.delete(id);
            }
        }
        const message: SessionMessage = { type: 'session', show: this.context.show() ?? '', machines: this.machines(), outputs: this.outputs(), free: this.free() };
        this.broadcast(JSON.stringify(message));
    }

    private remove(node: Node, code = PUT_OUT): void {
        if (this.nodes.get(node.id) === node) {
            this.nodes.delete(node.id);
        }
        if (node.waiting !== null) {
            clearTimeout(node.waiting);
        }
        node.connection?.close(code);
        this.release(node);
    }
}
