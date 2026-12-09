/**
 * PINs a Direction uses to enter the projects it directs, kept on this
 * computer only (in the user data folder, never in the project, which is
 * shared), so that the links come back by themselves after a restart.
 */

import path from 'node:path';
import { environment } from '../platform/environment';
import { readJsonFile, writeJsonFileAtomic } from '../storage/json-file';

function storeFile(): string {
    return path.join(environment().dataDir, 'direction-pins.json');
}

function readAll(): Record<string, Record<string, string>> {
    try {
        const data = readJsonFile(storeFile());
        return typeof data === 'object' && data !== null ? data as Record<string, Record<string, string>> : {};
    } catch {
        return {};
    }
}

/** PIN saved for a project of a client, by the Direction that uses it; null for none */
export function readPin(direction: string, project: string): string | null {
    const pin = readAll()[direction]?.[project];
    return typeof pin === 'string' ? pin : null;
}

export function writePin(direction: string, project: string, pin: string): void {
    const all = readAll();
    writeJsonFileAtomic(storeFile(), { ...all, [direction]: { ...(all[direction] ?? {}), [project]: pin } });
}

export function removePin(direction: string, project: string): void {
    const all = readAll();
    const { [project]: _removed, ...rest } = all[direction] ?? {};
    writeJsonFileAtomic(storeFile(), { ...all, [direction]: rest });
}
