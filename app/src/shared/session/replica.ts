/**
 * Replication of the running show on the nodes of a session. The master sends
 * the live commands with the instant to run them, the content of the show
 * when it changes and a picture of what is going on to who starts later; each
 * node computes its outputs with its own engine, so no frame crosses the
 * network between the machines.
 */

import type { ShowDocument } from '../show/show-document';
import type { LiveSnapshot } from './live-snapshot';

/** Methods that act on the outputs of the running show */
export const REPLICA_COMMANDS: ReadonlySet<string> = new Set([
    'output.setGrandMaster', 'output.setBlackout',
    'console.setFader', 'console.setMaster', 'console.setFlash', 'console.setMode', 'console.setBlind', 'console.setFullOn', 'console.home',
    'console.setAttributes', 'console.setGroupLevel', 'console.flashGroup',
    'matrices.setLive',
    'memories.setActive', 'memories.setLevel', 'memories.selectChaser', 'memories.releaseAll',
    'cues.go', 'cues.back', 'cues.pause', 'cues.release', 'cues.setNext',
    'timeline.load', 'timeline.transport', 'timeline.setOptions',
    'audio.play', 'audio.stop', 'audio.pause', 'audio.next', 'audio.previous',
    'video.setLayer', 'video.moveLayer', 'video.take', 'video.recallPreset', 'video.setTestPattern', 'video.timerCommand',
    // The change of the mapping comes with the show: here it only ends the recalled preset
    'video.setMapping'
]);

/** Longest time the master holds a command back for the nodes, in milliseconds */
export const MAX_LEAD_MS = 50;

/** Master: run this at this instant of the session */
export interface CommandMessage {
    type: 'command';
    method: string;
    params: unknown;
    at: number;
}

/** Master: the content of the show changed */
export interface DocumentMessage {
    type: 'document';
    document: ShowDocument;
}

/** Master: what is going on, asked by a node that starts */
export interface SnapshotMessage {
    type: 'snapshot';
    document: ShowDocument;
    live: LiveSnapshot;
    /** Asked by the operator of the master: a node going on by itself takes it */
    align?: boolean;
}

/** Master: where its timeline is, so the nodes do not drift away */
export interface SyncMessage {
    type: 'sync';
    at: number;
    timeline: string | null;
    playing: boolean;
    position: number;
}

/** Node: what its replica is doing */
export interface ReplicaMessage {
    type: 'replica';
    state: 'wanted' | 'ready' | 'stopped';
    /** Ready, but going on with its own show */
    apart?: boolean;
}

/** Problems of the outputs of a node, told to its operator */
export type OutputProblem = 'start' | 'off' | 'no-network' | 'network' | 'usb' | 'display' | 'audio';
