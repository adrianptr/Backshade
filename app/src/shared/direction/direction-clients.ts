/**
 * What a Direction keeps of the projects it directs (25.2.2, decided by the
 * human on 2026-11-29): for each one the unique id of its project, its name
 * and contexts and its definitions, read from a file for the offline
 * programming or told by the client when linked, and where its client was
 * last found. Saved in show.bsd under "direction".
 */

import { normalizeDefinitions, type ProjectDefinitions } from '../definitions/definitions.js';
import { listContexts, type ProjectContext } from '../show/contexts.js';

/** Most projects a Direction directs */
export const MAX_DIRECTED_PROJECTS = 32;

/** Where the client of a project was found */
export interface ClientPlace {
    /** Name of the instance on the network, address and port of its web server */
    name: string;
    address: string;
    port: number;
}

export interface DirectedProject {
    /** Unique identifier of the project of the client */
    id: string;
    name: string;
    contexts: ProjectContext[];
    /** Definitions of the project as last known; null when only the client is known */
    definitions: ProjectDefinitions | null;
    /** The client the Direction is associated to, null for none yet */
    client: ClientPlace | null;
}

export interface ShowDirection {
    projects: DirectedProject[];
}

export const EMPTY_DIRECTION: ShowDirection = { projects: [] };

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Reads the place of a client; null when it is not valid */
export function normalizePlace(value: unknown): ClientPlace | null {
    const input = record(value);
    return typeof input.address === 'string' && input.address !== '' && typeof input.port === 'number' && Number.isInteger(input.port) && input.port > 0 && input.port < 65536
        ? { name: typeof input.name === 'string' ? input.name.slice(0, 40) : '', address: input.address.slice(0, 100), port: input.port }
        : null;
}

/** Reads what a file holds; invalid projects and repeated identifiers are dropped */
export function normalizeDirection(value: unknown): ShowDirection {
    const ids = new Set<string>();
    const projects: DirectedProject[] = [];
    const list = record(value).projects;
    for (const raw of Array.isArray(list) ? list.slice(0, MAX_DIRECTED_PROJECTS) : []) {
        const input = record(raw);
        if (typeof input.id !== 'string' || input.id === '' || ids.has(input.id)) {
            continue;
        }
        ids.add(input.id);
        projects.push({
            id: input.id,
            name: typeof input.name === 'string' ? input.name.slice(0, 100) : '',
            contexts: listContexts(input.contexts),
            definitions: input.definitions === null || input.definitions === undefined ? null : normalizeDefinitions(input.definitions),
            client: normalizePlace(input.client)
        });
    }
    return { projects };
}
