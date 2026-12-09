/**
 * Backshade instances on the local network: the name given to each computer
 * and what a search finds. Shared between engine and interface.
 */

/** Longest name of an instance */
export const INSTANCE_NAME_LENGTH = 40;

import type { AnnouncedProject } from '../direction/direction.js';

/** Instance found on the network */
export interface DiscoveredInstance {
    name: string;
    /** IP address it answered from */
    address: string;
    /** Port of its web server */
    port: number;
    /** Project it has open, absent without one */
    project?: AnnouncedProject;
    /** The project open is a Direction (it covers the Direction context) */
    direction?: boolean;
    /** It is directing now: at least one client is linked to it (25.5) */
    directing?: boolean;
}
