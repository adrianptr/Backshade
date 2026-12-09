/**
 * OSC control surfaces (Phase 16.3), for example TouchOSC on a tablet. A
 * surface listens on a UDP port of the workstation; its controls send OSC
 * messages with an address and a value from 0 to 1. A mapping ties the
 * address of a surface to a target, the same targets as the MIDI mappings
 * and the widgets of the grid, and is learned the same way (MIDI learn of the
 * top bar, then moving the control on the surface). When the surface has a
 * feedback address, the state of the targets is sent back to it (the LEDs of
 * the keys, the position of the faders). Saved in show.json under "osc".
 * Shared between engine and interface.
 */

import { normalizeTarget, type MidiMode, type MidiTarget } from '../midi/midi.js';

/** Surface of the show */
export interface OscSurface {
    id: string;
    /** Name shown in the lists */
    name: string;
    /** UDP port the surface sends to, on this workstation; 0 for none */
    listenPort: number;
    /** Address and port the state is sent back to; an empty host or port 0 for no feedback */
    host: string;
    port: number;
}

/** Mapping of the address of a surface to a target */
export interface OscMapping {
    id: string;
    /** Identifier of the surface */
    surface: string;
    /** OSC address of the control, for example /1/fader1 */
    address: string;
    target: MidiTarget;
    mode: MidiMode;
}

/** OSC section of show.json */
export interface ShowOsc {
    surfaces: OscSurface[];
    mappings: OscMapping[];
}

export const EMPTY_OSC: ShowOsc = { surfaces: [], mappings: [] };

/** Limits */
export const OSC_LIMITS = { surfaces: 16, mappings: 2000, address: 200, name: 60 } as const;

/** Message received or sent, for the monitor */
export interface OscMonitorEntry {
    /** Wall clock time, milliseconds */
    time: number;
    direction: 'in' | 'out';
    /** Name of the surface */
    surface: string;
    address: string;
    /** First argument as a number, null when the message has none */
    value: number | null;
}

/** Whether a surface listens, or why it does not */
export interface OscSurfaceStatus {
    id: string;
    listening: boolean;
    /** Error of the port, empty when none */
    error: string;
}

/** State of the OSC layer, for the interface */
export interface OscState {
    surfaces: OscSurfaceStatus[];
}

const isPort = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 65535;

/** An OSC address: starts with "/" and has no spaces or control characters */
export function validAddress(value: unknown): value is string {
    return typeof value === 'string' && value.length > 1 && value.length <= OSC_LIMITS.address && value.startsWith('/') && /^[\x21-\x7e]+$/.test(value);
}

/** Same control of a mapping */
export function sameControl(a: Pick<OscMapping, 'surface' | 'address'>, b: Pick<OscMapping, 'surface' | 'address'>): boolean {
    return a.surface === b.surface && a.address === b.address;
}

/** Reads the OSC section of a file; what is not valid is dropped, a missing section is an empty one */
export function normalizeOsc(value: unknown): ShowOsc {
    const input = (typeof value === 'object' && value !== null ? value : {}) as { surfaces?: unknown; mappings?: unknown };
    const ids = new Set<string>();
    const ports = new Set<number>();
    const surfaces: OscSurface[] = [];
    for (const raw of Array.isArray(input.surfaces) ? input.surfaces.slice(0, OSC_LIMITS.surfaces) : []) {
        const entry = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof OscSurface, unknown>>;
        if (typeof entry.id !== 'string' || entry.id === '' || ids.has(entry.id)) {
            continue;
        }
        ids.add(entry.id);
        // Two surfaces cannot listen on the same port
        const listenPort = isPort(entry.listenPort) && !ports.has(entry.listenPort) ? entry.listenPort : 0;
        if (listenPort > 0) {
            ports.add(listenPort);
        }
        surfaces.push({
            id: entry.id,
            name: typeof entry.name === 'string' && entry.name.trim() !== '' ? entry.name.trim().slice(0, OSC_LIMITS.name) : 'OSC',
            listenPort,
            host: typeof entry.host === 'string' ? entry.host.trim().slice(0, 200) : '',
            port: isPort(entry.port) ? entry.port : 0
        });
    }
    const mappingIds = new Set<string>();
    const mappings: OscMapping[] = [];
    for (const raw of Array.isArray(input.mappings) ? input.mappings.slice(0, OSC_LIMITS.mappings) : []) {
        const entry = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof OscMapping, unknown>>;
        const target = normalizeTarget(entry.target);
        if (typeof entry.id !== 'string' || entry.id === '' || mappingIds.has(entry.id) || typeof entry.surface !== 'string' || !ids.has(entry.surface)
            || !validAddress(entry.address) || target === null) {
            continue;
        }
        const candidate = { surface: entry.surface, address: entry.address };
        if (mappings.some((item) => sameControl(item, candidate))) {
            continue;
        }
        mappingIds.add(entry.id);
        mappings.push({ id: entry.id, ...candidate, target, mode: entry.mode === 'level' ? 'level' : 'button' });
    }
    return { surfaces, mappings };
}
