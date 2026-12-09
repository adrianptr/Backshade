/**
 * What a Direction tells its interface about the projects it directs and the
 * clients found on the network (25.2.2).
 */

import type { ProjectContext } from '../show/contexts.js';
import type { DiscoveredInstance } from '../remote/instance.js';
import type { ClientPlace } from './direction-clients.js';
import type { RefusalReason } from './direction.js';

/** State of the link to the client of a directed project */
export type DirectedState =
    /** Linked and directing */
    | 'linked'
    /** Entering now */
    | 'connecting'
    /** The client refused (see the reason) */
    | 'refused'
    /** One instance of the project is on the network, not linked yet */
    | 'found'
    /** Several instances of the project are on the network: the operator chooses */
    | 'ambiguous'
    /** Nobody on the network has the project open */
    | 'absent';

export interface DirectedClientInfo {
    id: string;
    name: string;
    contexts: ProjectContext[];
    /** The definitions are known, from the client or from a file */
    hasDefinitions: boolean;
    /** The client it is associated to, null for none yet */
    client: ClientPlace | null;
    state: DirectedState;
    reason?: RefusalReason | 'unreachable';
    /** Instances of the network with the project open */
    candidates: ClientPlace[];
    /** One way latency of the link, in milliseconds; measured every few seconds while linked */
    latency?: number;
    /** A PIN is kept on this computer to enter it by itself */
    pinKnown: boolean;
}

export interface DirectedList {
    projects: DirectedClientInfo[];
    /** Instances found with a project that is not directed */
    available: DiscoveredInstance[];
    /** Another Direction is directing on the network (25.5): this one does not direct, it only shows it */
    otherDirection?: string;
}
