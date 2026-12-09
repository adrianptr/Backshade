/**
 * What a redundancy tells its interface about its client and the link to it
 * (26.1).
 */

import type { RefusalReason } from '../direction/direction.js';
import type { ClientPlace } from '../direction/direction-clients.js';
import type { DiscoveredInstance } from '../remote/instance.js';
import type { RedundancyTarget } from './redundancy.js';

/** State of the link to the client */
export type RedundancyLinkState =
    /** Linked, dormant and following the client */
    | 'linked'
    /** Entering now */
    | 'connecting'
    /** The client refused (see the reason) */
    | 'refused'
    /** One instance of the project is on the network, not linked yet */
    | 'found'
    /** Several instances of the project are on the network: the operator chooses */
    | 'ambiguous'
    /** Nobody on the network has the project open, or no client is chosen */
    | 'absent';

export interface RedundancyState {
    /** The client it is associated to, null for none yet */
    target: RedundancyTarget | null;
    state: RedundancyLinkState;
    reason?: RefusalReason | 'unreachable';
    /** One way latency of the link in milliseconds, while linked */
    latency?: number;
    /** Instances of the network with the project of the client open */
    candidates: ClientPlace[];
    /** Instances of the network that can be chosen as the client */
    available: DiscoveredInstance[];
    /** A PIN is kept on this computer to enter by itself */
    pinKnown: boolean;
}
