/**
 * Surfaces of keys on HID devices (Phase 16.3.2: the Stream Deck). The
 * playback window owns the device (WebHID), reports its keys and shows on
 * each key a face (a text and whether the key is on). A mapping ties a key of
 * a device to a target, the same targets as the MIDI mappings, learned with
 * the MIDI learn of the top bar. Mappings are saved in show.json under "hid",
 * with the name of the device and the number of the key (from 0, row by row
 * from the top left). Shared between engine, playback window and interface.
 */

import { normalizeTarget, type MidiTarget } from '../midi/midi.js';

/** Device of keys connected to the workstation */
export interface HidDevice {
    /** Name shown in the lists and stored in the mappings */
    name: string;
    keys: number;
    columns: number;
    rows: number;
}

/** What a key shows */
export interface KeyFace {
    key: number;
    /** Short text of what the key drives; empty for a key without a mapping */
    text: string;
    on: boolean;
}

/** Mapping of a key to a target */
export interface HidMapping {
    id: string;
    device: string;
    /** From 0, row by row from the top left */
    key: number;
    target: MidiTarget;
}

/** HID section of show.json */
export interface ShowHid {
    mappings: HidMapping[];
}

export const EMPTY_HID: ShowHid = { mappings: [] };

/** Most mappings of a show */
export const MAX_HID_MAPPINGS = 1000;

/** Same key of a mapping */
export function sameKey(a: Pick<HidMapping, 'device' | 'key'>, b: Pick<HidMapping, 'device' | 'key'>): boolean {
    return a.device === b.device && a.key === b.key;
}

/** Reads the HID section of a file; what is not valid is dropped, a missing section is an empty one */
export function normalizeHid(value: unknown): ShowHid {
    const input = (typeof value === 'object' && value !== null ? value : {}) as { mappings?: unknown };
    const ids = new Set<string>();
    const mappings: HidMapping[] = [];
    for (const raw of Array.isArray(input.mappings) ? input.mappings.slice(0, MAX_HID_MAPPINGS) : []) {
        const entry = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof HidMapping, unknown>>;
        const target = normalizeTarget(entry.target);
        if (typeof entry.id !== 'string' || entry.id === '' || ids.has(entry.id) || typeof entry.device !== 'string' || entry.device === ''
            || typeof entry.key !== 'number' || !Number.isInteger(entry.key) || entry.key < 0 || entry.key > 255 || target === null) {
            continue;
        }
        const candidate = { device: entry.device.slice(0, 200), key: entry.key };
        if (mappings.some((item) => sameKey(item, candidate))) {
            continue;
        }
        ids.add(entry.id);
        mappings.push({ id: entry.id, ...candidate, target });
    }
    return { mappings };
}
