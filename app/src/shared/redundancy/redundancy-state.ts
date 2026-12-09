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

/** The copy of the project of the client kept by the redundancy (26.2) */
export interface RedundancyCopy {
    /** none: nothing taken yet; syncing: files are being taken; ready: the copy is the project as last saved; failed: see problem */
    state: 'none' | 'syncing' | 'ready' | 'failed';
    /** Save of the client the copy comes from */
    savedAt?: string;
    done: number;
    total: number;
    problem?: string;
    /** The live state of the client is being received */
    live: boolean;
}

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
    copy: RedundancyCopy;
    /** A PIN is kept on this computer to enter by itself */
    pinKnown: boolean;
    /** The project was a client before and can go back to being one */
    canReturn: boolean;
}
