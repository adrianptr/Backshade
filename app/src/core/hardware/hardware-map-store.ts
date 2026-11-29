/**
 * Hardware maps of this computer, one for each project it has opened (by
 * its identifier), saved in the user data folder.
 */

import path from 'node:path';
import { normalizeHardwareMap, type HardwareMap } from '../../shared/hardware/hardware-map';
import { environment } from '../platform/environment';
import { readJsonFile, writeJsonFileAtomic } from '../storage/json-file';

function storeFile(): string {
    return path.join(environment().dataDir, 'hardware-maps.json');
}

function readAll(): Record<string, unknown> {
    try {
        const data = readJsonFile(storeFile());
        return typeof data === 'object' && data !== null ? data as Record<string, unknown> : {};
    } catch {
        return {};
    }
}

/** Map of a project on this computer, null when it has none */
export function readHardwareMap(showId: string): HardwareMap | null {
    const all = readAll();
    return Object.hasOwn(all, showId) ? normalizeHardwareMap(all[showId]) : null;
}

export function writeHardwareMap(showId: string, map: HardwareMap): void {
    writeJsonFileAtomic(storeFile(), { ...readAll(), [showId]: map });
}
