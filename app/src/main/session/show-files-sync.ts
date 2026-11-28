/**
 * Files of a show shared with the nodes: the master lists them with size,
 * time and hash; the node keeps a copy in its "Sessions" folder and takes
 * only what changed, also what changed while it was off. A replaced or
 * removed file is kept in history/ under the date of the copy it belonged to
 * (decided by the human: versions by timestamp).
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { AUTOSAVE_FOLDER, HISTORY_FOLDER } from '../shows/show-files';

/** Index of a copy: what it holds and from which save of the master */
const INDEX_FILE = 'session-index.json';
/** Versions kept in history/ */
const KEPT_VERSIONS = 10;

export interface SharedFile {
    /** Path in the show folder, with "/" */
    path: string;
    size: number;
    hash: string;
}

export interface ShowManifest {
    show: string;
    name: string;
    /** Date of the last save on the master */
    savedAt: string;
    files: SharedFile[];
}

const hashes = new Map<string, { size: number; mtime: number; hash: string }>();

async function hashOf(file: string): Promise<string> {
    const hash = createHash('sha256');
    await pipeline(fs.createReadStream(file), hash);
    return hash.digest('hex');
}

/** Files of a show folder, without its history, autosave and hidden files */
export async function listFiles(folder: string): Promise<SharedFile[]> {
    const result: SharedFile[] = [];
    const walk = async (relative: string): Promise<void> => {
        for (const entry of await fs.promises.readdir(path.join(folder, relative), { withFileTypes: true })) {
            const name = relative === '' ? entry.name : `${relative}/${entry.name}`;
            if (entry.name.startsWith('.') || name === HISTORY_FOLDER || name === AUTOSAVE_FOLDER || name === INDEX_FILE) {
                continue;
            }
            if (entry.isDirectory()) {
                await walk(name);
            } else if (entry.isFile()) {
                const file = path.join(folder, name);
                const { size, mtimeMs } = await fs.promises.stat(file);
                // Hashing large media takes time: kept until the file changes
                let known = hashes.get(file);
                if (known === undefined || known.size !== size || known.mtime !== mtimeMs) {
                    known = { size, mtime: mtimeMs, hash: await hashOf(file) };
                    hashes.set(file, known);
                }
                result.push({ path: name, size, hash: known.hash });
            }
        }
    };
    await walk('');
    return result;
}

/** Path of a shared file inside a folder; null when it would leave it */
export function insideFolder(folder: string, name: string): string | null {
    const file = path.resolve(folder, name);
    return name !== '' && file.startsWith(path.resolve(folder) + path.sep) ? file : null;
}

function readIndex(folder: string): ShowManifest | null {
    try {
        return JSON.parse(fs.readFileSync(path.join(folder, INDEX_FILE), 'utf8')) as ShowManifest;
    } catch {
        return null;
    }
}

/** Moves a file of the copy into the version of a date */
function keep(folder: string, name: string, version: string): void {
    const file = insideFolder(folder, name);
    const kept = insideFolder(path.join(folder, HISTORY_FOLDER, version), name);
    if (file !== null && kept !== null && fs.existsSync(file)) {
        fs.mkdirSync(path.dirname(kept), { recursive: true });
        fs.renameSync(file, kept);
    }
}

function prune(folder: string): void {
    const history = path.join(folder, HISTORY_FOLDER);
    if (fs.existsSync(history)) {
        const versions = fs.readdirSync(history).sort();
        versions.slice(0, Math.max(0, versions.length - KEPT_VERSIONS)).forEach((version) => fs.rmSync(path.join(history, version), { recursive: true, force: true }));
    }
}

/**
 * Brings a copy up to the manifest of the master.
 * @param download - Content of a file of the master
 * @param progress - Files taken so far, of those to take
 * @returns what changed since the copy before, none for the first copy
 */
export async function updateCopy(folder: string, manifest: ShowManifest, download: (name: string) => Promise<ReadableStream>, progress: (done: number, total: number) => void): Promise<string[]> {
    fs.mkdirSync(folder, { recursive: true });
    const before = readIndex(folder);
    const known = new Map(before?.files.map((file) => [file.path, file]));
    // Version of the files that are about to be replaced: the save they came from
    const version = (before?.savedAt ?? manifest.savedAt).replace(/[:.]/g, '-');
    const wanted = manifest.files.filter((file) => {
        const target = insideFolder(folder, file.path);
        return target !== null && (known.get(file.path)?.hash !== file.hash || !fs.existsSync(target) || fs.statSync(target).size !== file.size);
    });
    let done = 0;
    const changed: string[] = [];
    progress(done, wanted.length);
    for (const file of wanted) {
        const target = insideFolder(folder, file.path) as string;
        const part = `${target}.part`;
        fs.mkdirSync(path.dirname(target), { recursive: true });
        await pipeline(Readable.fromWeb(await download(file.path) as Parameters<typeof Readable.fromWeb>[0]), fs.createWriteStream(part));
        if (await hashOf(part) !== file.hash) {
            fs.rmSync(part, { force: true });
            // Changed on the master meanwhile: the next update takes it
            continue;
        }
        keep(folder, file.path, version);
        fs.renameSync(part, target);
        changed.push(file.path);
        progress(++done, wanted.length);
    }
    const present = new Set(manifest.files.map((file) => file.path));
    for (const file of before?.files.filter((item) => !present.has(item.path)) ?? []) {
        keep(folder, file.path, version);
        changed.push(file.path);
    }
    // The index names only what was really taken
    const taken = manifest.files.filter((file) => {
        const target = insideFolder(folder, file.path);
        return target !== null && fs.existsSync(target) && fs.statSync(target).size === file.size;
    });
    fs.writeFileSync(path.join(folder, INDEX_FILE), JSON.stringify({ ...manifest, files: taken }, null, 2));
    prune(folder);
    return before === null ? [] : changed;
}
