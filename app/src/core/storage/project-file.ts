/**
 * Data files of a project (decided by the human on 2026-11-29): BSON with an
 * extension of their own, in place of JSON. A file written before is still
 * read from its JSON sibling and is replaced by the BSON one at the first
 * save. Writing is atomic like for the JSON files.
 */

import fs from 'node:fs';
import path from 'node:path';
import { decodeBson, encodeBson, type BsonValue } from '../../shared/bson/bson';

/** Extension of the data files of a project */
export const DATA_EXTENSION = '.bsd';
/** Extension of the files before the BSON ones */
export const LEGACY_EXTENSION = '.json';

/** The JSON file that came before a data file */
export function legacyFile(file: string): string {
    return `${file.slice(0, file.length - DATA_EXTENSION.length)}${LEGACY_EXTENSION}`;
}

/** The file that holds the data now: the BSON one, or the JSON one not yet replaced; null for none */
export function existingProjectFile(file: string): string | null {
    if (fs.existsSync(file)) {
        return file;
    }
    const legacy = legacyFile(file);
    return fs.existsSync(legacy) ? legacy : null;
}

/** The data file or its JSON sibling is there */
export function projectFileExists(file: string): boolean {
    return existingProjectFile(file) !== null;
}

/**
 * Reads a data file; returns undefined if neither it nor its JSON sibling exists.
 * @param file - Path with the extension of the data files
 * @throws if the file is damaged
 */
export function readProjectFile(file: string): unknown {
    const found = existingProjectFile(file);
    if (found === null) {
        return undefined;
    }
    const bytes = fs.readFileSync(found);
    return found === file ? decodeBson(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)) : JSON.parse(bytes.toString('utf8')) as unknown;
}

/**
 * Writes a data file, atomically, and removes the JSON sibling it replaces.
 * @param file - Path with the extension of the data files
 */
export function writeProjectFileAtomic(file: string, value: unknown): void {
    writeBsonFileAtomic(file, value);
    fs.rmSync(legacyFile(file), { force: true });
}

/** Writes a file of BSON, atomically, whatever its extension */
export function writeBsonFileAtomic(file: string, value: unknown): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, encodeBson(value as { [key: string]: BsonValue | undefined }));
    fs.renameSync(temporary, file);
}

/**
 * Reads a file of BSON, whatever its extension.
 * @throws if the file is damaged
 */
export function readBsonFile(file: string): unknown {
    const bytes = fs.readFileSync(file);
    return decodeBson(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
}
