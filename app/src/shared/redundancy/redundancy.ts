/**
 * Redundancy (Phase 26, decided by the human on 2026-11-29 and 2026-12-09):
 * a dormant project (the Redundancy context, chosen alone) associated to the
 * client of another project with the PIN of one of its operators. It links
 * to the client on a channel of its own, on the web server of the client,
 * with the same messages as the channel of a Direction (hello with an id and
 * a name, then welcome or refused, then ping and pong). A client may have
 * several redundancies, in the order they linked.
 */

import type { LiveSnapshot } from '../live/live-snapshot.js';
import { listContexts, type ProjectContext } from '../show/contexts.js';
import { normalizePlace, type ClientPlace } from '../direction/direction-clients.js';

/** Path of the channel on the web server of a client */
export const REDUNDANCY_PATH = '/api/redundancy';

/** Routes of the HTTP server a redundancy takes the files of the project from, with the ticket of its link */
export const REDUNDANCY_FILES_PATH = '/api/redundancy-files/';
export const REDUNDANCY_TICKET_HEADER = 'x-redundancy-ticket';

/** What a client tells a linked redundancy besides the answers: the files changed, the live state */
export type RedundancyNotice =
    | { type: 'files'; ticket: string }
    | { type: 'live'; snapshot: LiveSnapshot }
    /** Place in the order of takeover (1 is the first), told again when a redundancy comes or goes */
    | { type: 'rank'; rank: number }
    /** PINs of the clients a Direction directs, by project id, so that a redundancy of the Direction can link them when it takes over (26.4) */
    | { type: 'pins'; pins: Record<string, string> }
    /** The client closes its project or quits on purpose: the redundancy stays dormant instead of taking over */
    | { type: 'bye' };

/** Most redundancies a client keeps linked */
export const MAX_REDUNDANCIES = 4;

/** Redundancy linked to a client, as the client tells it */
export interface RedundancyLinkInfo {
    /** Identifier of the redundancy (its project) and its name on the network */
    id: string;
    name: string;
    address: string;
    /** Order of takeover, 1 is the first */
    rank: number;
}

/** The client a redundancy is associated to */
export interface RedundancyTarget {
    /** Unique identifier of the project of the client, its name and contexts */
    id: string;
    name: string;
    contexts: ProjectContext[];
    /** Where the client was last found */
    client: ClientPlace;
}

/** What a redundancy keeps in its project, saved in show.bsd under "redundancy" */
export interface ShowRedundancy {
    target: RedundancyTarget | null;
    /** Contexts the project had before it became a redundancy by itself, to go back to being a client; absent when it was created as a redundancy */
    returnContexts?: ProjectContext[];
}

/** Reads what a file holds */
export function normalizeRedundancy(value: unknown): ShowRedundancy {
    const returning = typeof value === 'object' && value !== null ? listContexts((value as Record<string, unknown>).returnContexts).filter((context) => context !== 'redundancy') : [];
    const input = typeof value === 'object' && value !== null ? (value as Record<string, unknown>).target : null;
    const target = typeof input === 'object' && input !== null ? input as Record<string, unknown> : null;
    const client = target === null ? null : normalizePlace(target.client);
    if (target === null || client === null || typeof target.id !== 'string' || target.id === '') {
        return { ...(returning.length > 0 ? { returnContexts: returning } : {}), target: null };
    }
    return {
        ...(returning.length > 0 ? { returnContexts: returning } : {}),
        target: {
            id: target.id,
            name: typeof target.name === 'string' ? target.name.slice(0, 100) : '',
            contexts: listContexts(target.contexts),
            client
        }
    };
}
