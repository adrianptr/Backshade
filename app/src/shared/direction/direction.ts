/**
 * Channel between a Direction and the clients it directs (decided by the
 * human on 2026-11-29: a channel of its own, and a client shows that it is
 * linked to a Direction). The Direction connects with a WebSocket to the web
 * server of the client, on a path of its own, and enters with the PIN of an
 * operator of the project of the client. Messages are JSON texts.
 */

import type { ProjectDefinitions } from '../definitions/definitions.js';
import type { ProjectContext } from '../show/contexts.js';
import type { AutomationTarget } from '../timeline/timeline.js';

/** Path of the channel on the web server of a client */
export const DIRECTION_PATH = '/api/direction';

/** Project a client has open, as announced on the network and as told to the Direction */
export interface AnnouncedProject {
    id: string;
    name: string;
    contexts: ProjectContext[];
}

/** Direction a client is linked to */
export interface DirectionLinkInfo {
    /** Identifier of the Direction, and its name on the network */
    id: string;
    name: string;
    /** Address it connected from */
    address: string;
}

/** Why a client refuses a Direction */
export type RefusalReason = 'wrong-pin' | 'locked' | 'busy' | 'no-project' | 'bad-message';

/**
 * Methods of the engine a Direction may call on a client (25.4): the ones
 * that play the show. Nothing that edits the project is allowed.
 */
export const DIRECTED_METHODS = [
    'memories.setActive',
    'memories.setLevel',
    'cues.go',
    'cues.back',
    'cues.release',
    'audio.play',
    'audio.stop',
    'audio.pause',
    'audio.next',
    'audio.previous',
    'video.setPreview',
    'video.take',
    'video.setBar',
    'console.setGroupLevel',
    'mixers.recall',
    'automation.ramp',
    'automation.stop',
    'efx.setActive'
] as const;

/** What a ramp moves on a client: what an automation track moves, or the level of a chaser */
export type RampTarget =
    | AutomationTarget
    | { kind: 'chaser'; id: string };

export type DirectedMethod = (typeof DIRECTED_METHODS)[number];

/** Call of an engine method, sent by a Direction to be run on a client */
export interface DirectedCommand {
    method: DirectedMethod;
    params?: unknown;
}

/** Messages from the Direction to the client */
export type ToClientMessage =
    | { type: 'hello'; direction: { id: string; name: string }; pin: string }
    /** Asks the time of the client, to know the latency and the difference of the clocks */
    | { type: 'ping'; id: number; sent: number }
    /** Commands to run when the clock of the client (session time) reaches `at`; 0 or past: at once */
    | { type: 'commands'; at: number; commands: DirectedCommand[] }
    /** Forgets the commands waiting for their instant */
    | { type: 'cancel' };

/** Messages from the client to the Direction */
export type ToDirectionMessage =
    | { type: 'pong'; id: number; sent: number; received: number; answered: number }
    | { type: 'welcome'; project: AnnouncedProject }
    | { type: 'refused'; reason: RefusalReason }
    | { type: 'definitions'; definitions: ProjectDefinitions };

/** Longest message accepted on the channel, in characters */
export const MAX_MESSAGE_LENGTH = 4 * 1024 * 1024;

/** Instants further than this in the future are ignored by a client, in milliseconds */
export const MAX_AHEAD_MS = 60_000;
/** Commands a client keeps waiting for their instant */
export const MAX_PENDING = 512;
