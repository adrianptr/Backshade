/**
 * Multi-device session (Phase 15): a master with a show open, and the nodes
 * joined to it, each with its own operator. Shared between engine and
 * interface.
 */

import type { HeldOutput, LostNode } from './hardware.js';
import type { OperatorProfile } from '../show/operators.js';

/** A machine of a session */
export interface SessionMachine {
    /** Stable identifier of the machine */
    id: string;
    /** Name given to the machine */
    name: string;
    /** Operator on it, null on a master where nobody entered */
    operator: string | null;
    master: boolean;
    /** One way delay to the master in milliseconds, absent on the master and until measured */
    latency?: number;
    /** Master time minus its time, in milliseconds; as the latency */
    offset?: number;
    /** A node computing outputs: preparing them, or ready */
    replica?: 'wanted' | 'ready';
    /** A node back to a master started again: it goes on with its own show */
    apart?: boolean;
}

/** Sent by a node that leaves on purpose, so nobody is warned about it */
export const LEAVING = '{"type":"leaving"}';

/** Latency beyond which the network is told as slow, in milliseconds */
export const SLOW_LATENCY = 30;

/** Clock of a node against the master's */
export interface ClockState {
    /** One way delay, in milliseconds */
    latency: number;
    /** Master time minus node time, in milliseconds */
    offset: number;
}

/** Exchange of the clocks: the node asks, the master answers, the node reports */
export type ClockMessage =
    | { type: 'clock'; sent: number; received?: number; answered?: number }
    | { type: 'clock-report'; latency: number; offset: number };

/** Session as one machine sees it */
export interface SessionState {
    role: 'none' | 'master' | 'node';
    /** Name of the show of the session, empty without one */
    show: string;
    /** The master first, then the nodes */
    machines: SessionMachine[];
    /** Identifier of this machine */
    machine: string;
    /** Node: the operator it entered as */
    operator: OperatorProfile | null;
    /** Node: the master went away or closed the session */
    lost: boolean;
    /** Node, lost: the master closed the session, so it is not joined again */
    ended: boolean;
    /** Node, lost: why joining again was refused and given up, null while it tries */
    refused: JoinError | null;
    /** Node: state of its copy of the show */
    copy: CopyState | null;
    /** Node: its clock against the master's, null until measured */
    clock: ClockState | null;
    /** Outputs taken by the nodes */
    outputs: HeldOutput[];
    /** Outputs of fallen nodes, driven by nobody */
    free: string[];
    /** Master: of those, the ones it can drive itself: the network reaches them */
    reclaimable: string[];
    /** Node: it came back to a master started again, so it goes on with its own show */
    restarted: boolean;
    /** Master: nodes that went away holding outputs */
    away: LostNode[];
}

/** Copy of the show of the master kept by a node */
export interface CopyState {
    /** Files taken, of those to take */
    done: number;
    total: number;
    /** Bytes taken, of those to take */
    bytesDone: number;
    bytesTotal: number;
    /** File being taken, empty while the master lists them */
    file: string;
    /** Date of the save of the master the copy comes from, empty before the first */
    savedAt: string;
    /** The copy is being brought up to date */
    active: boolean;
    /** It is the one made on joining */
    joining: boolean;
    /** Automatic attempt after an interruption, 0 on the first try */
    attempt: number;
    /** The automatic attempts are over: only trying again by hand */
    failed: boolean;
    /** Why it failed, null when it did not */
    problem: CopyProblem | null;
}

/**
 * Why a copy stopped: the disk of the node (full, protected, failing), the
 * master (not answering, refusing a file) or the transfer (silent, cut,
 * content not as expected).
 */
export type CopyProblemKind = 'disk-full' | 'no-permission' | 'disk-error' | 'unreachable' | 'refused' | 'stalled' | 'interrupted' | 'changed' | 'unknown';

/**
 * Problems of the connection, the only ones tried again by themselves
 * (decided by the human); the others are told at once.
 */
export const CONNECTION_PROBLEMS: readonly CopyProblemKind[] = ['unreachable', 'stalled', 'interrupted'];

/** What stopped a copy of the show */
export interface CopyProblem {
    kind: CopyProblemKind;
    /** File being taken, empty while the master lists them */
    file: string;
    /** Code or message of the system, for who helps */
    detail: string;
    /** Folder of the copy */
    folder: string;
    /** Bytes needed and free, when known before starting */
    needed?: number;
    free?: number;
}

/** Automatic attempts after a copy is interrupted, and the wait before each */
export const COPY_RETRIES = 3;

/** Answer of a master to a machine that asks to join */
export type JoinAnswer =
    | { token: string; show: string; showId: string; operator: OperatorProfile; session: string }
    /** Several operators have the PIN: one is chosen */
    | { choices: Array<{ id: string; name: string }> }
    | { error: JoinError };

export type JoinError = 'no-session' | 'wrong-pin' | 'pin-locked' | 'operator-busy';

/** Changes made by an operator, told to the other machines of the session */
export interface SessionActivity {
    operator: string;
    /** Name of the machine of the operator */
    machine: string;
    master: boolean;
    /** Parts of the show changed */
    parts: string[];
    /** The show was saved */
    saved: boolean;
}

/** Message of the changes of an operator, sent by the master to its nodes */
export interface ActivityMessage {
    type: 'activity';
    activity: SessionActivity;
}

/** Message that tells the nodes the files of the show changed */
export interface FilesMessage {
    type: 'files';
}

/** Message the master sends to its nodes */
export interface SessionMessage {
    type: 'session';
    show: string;
    machines: SessionMachine[];
    outputs: HeldOutput[];
    free: string[];
}
