/**
 * Channel between a Direction and the clients it directs (decided by the
 * human on 2026-11-29: a channel of its own, and a client shows that it is
 * linked to a Direction). The Direction connects with a WebSocket to the web
 * server of the client, on a path of its own, and enters with the PIN of an
 * operator of the project of the client. Messages are JSON texts.
 */

import type { ProjectDefinitions } from '../definitions/definitions.js';
import type { ProjectContext } from '../show/contexts.js';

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

/** Messages from the Direction to the client */
export type ToClientMessage =
    | { type: 'hello'; direction: { id: string; name: string }; pin: string };

/** Messages from the client to the Direction */
export type ToDirectionMessage =
    | { type: 'welcome'; project: AnnouncedProject }
    | { type: 'refused'; reason: RefusalReason }
    | { type: 'definitions'; definitions: ProjectDefinitions };

/** Longest message accepted on the channel, in characters */
export const MAX_MESSAGE_LENGTH = 4 * 1024 * 1024;
