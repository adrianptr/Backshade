/**
 * Files of a project shared with its redundancies: the client lists them with
 * size, time and hash; the redundancy keeps a copy in its "Sessions" folder and takes
 * only what changed, also what changed while it was off. A replaced or
 * removed file is kept in history/ under the date of the copy it belonged to
 * (decided by the human: versions by timestamp).
 */

import type { CopyProblem, CopyProblemKind } from '../../shared/network/copy-problem';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { HISTORY_FOLDER, TRANSIENT_ENTRIES } from '../shows/show-files';

/** Index of a copy: what it holds and from which save of the client */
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
    /** Date of the last save on the client */
    savedAt: string;
    files: SharedFile[];
}

const hashes = new Map<string, { size: number; mtime: number; hash: string }>();

async function hashOf(file: string): Promise<string> {
    const hash = createHash('sha256');
    await pipeline(fs.createReadStream(file), hash);
    return hash.digest('hex');
}

/** Files of a show folder, without its history, autosave, trash and hidden files */
export async function listFiles(folder: string): Promise<SharedFile[]> {
    const result: SharedFile[] = [];
    const walk = async (relative: string): Promise<void> => {
        for (const entry of await fs.promises.readdir(path.join(folder, relative), { withFileTypes: true })) {
            const name = relative === '' ? entry.name : `${relative}/${entry.name}`;
            if (entry.name.startsWith('.') || /\.part-[0-9a-f]+$/.test(entry.name) || TRANSIENT_ENTRIES.includes(name) || name === INDEX_FILE) {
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

/** Pause without data after which a transfer is taken as interrupted */
const STALL_MS = 15 * 1000;

/** Progress of the files to take */
export interface CopyProgress {
    done: number;
    total: number;
    bytesDone: number;
    bytesTotal: number;
    file: string;
}

/** Not enough room on the disk for what is to be taken */
export class DiskFullError extends Error {
    constructor(readonly needed: number, readonly free: number) {
        super('Not enough room for the copy');
    }
}

/** A failure of the transfer whose reason is known */
export class TransferError extends Error {
    constructor(readonly kind: 'refused' | 'stalled' | 'interrupted' | 'changed', message: string) {
        super(message);
    }
}

const DISK_CODES: Readonly<Record<string, CopyProblemKind>> = {
    ENOSPC: 'disk-full', EDQUOT: 'disk-full',
    EACCES: 'no-permission', EPERM: 'no-permission', EROFS: 'no-permission',
    EIO: 'disk-error', EFBIG: 'disk-error', ENODEV: 'disk-error', ENXIO: 'disk-error', ENOTDIR: 'disk-error', ENAMETOOLONG: 'disk-error', EMFILE: 'disk-error'
};

/** Why a copy stopped, as told to the operator */
export function copyProblem(error: unknown, folder: string, file: string): CopyProblem {
    const problem = (kind: CopyProblemKind, detail: string): CopyProblem => ({ kind, folder, file, detail });
    if (error instanceof DiskFullError) {
        return { ...problem('disk-full', ''), needed: error.needed, free: error.free };
    }
    if (error instanceof TransferError) {
        return problem(error.kind, error.message);
    }
    const { code, message, cause } = (error ?? {}) as NodeJS.ErrnoException & { cause?: NodeJS.ErrnoException };
    if (code !== undefined && code in DISK_CODES) {
        return problem(DISK_CODES[code], code);
    }
    // The network, as fetch reports it
    const network = cause?.code ?? cause?.message ?? message ?? '';
    if (message === 'fetch failed') {
        return problem('unreachable', network);
    }
    return message === 'terminated' || /ECONNRESET|EPIPE|ERR_STREAM|UND_ERR/.test(`${code} ${cause?.code}`)
        ? problem('interrupted', network)
        : problem('unknown', code ?? message ?? String(error));
}

/** Content of a file of the client, from a byte on */
export type Download = (name: string, from: number) => Promise<{ body: ReadableStream<Uint8Array>; from: number }>;

/** Pieces of a transfer; a long silence interrupts it */
async function* chunks(body: ReadableStream<Uint8Array>, taken: (bytes: number) => void): AsyncGenerator<Uint8Array> {
    const reader = body.getReader();
    try {
        for (;;) {
            let timer: NodeJS.Timeout | undefined;
            const stalled = new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new TransferError('stalled', `No data for ${STALL_MS / 1000} s`)), STALL_MS);
            });
            const { done, value } = await Promise.race([reader.read(), stalled]).finally(() => clearTimeout(timer));
            if (done) {
                return;
            }
            yield value;
            taken(value.length);
        }
    } finally {
        void reader.cancel().catch(() => undefined);
    }
}

/** Writes a file of the client beside its place, continuing what an interruption left */
async function take(download: Download, file: SharedFile, part: string, taken: (bytes: number) => void): Promise<void> {
    const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    const start = have < file.size ? have : 0;
    const { body, from } = start === 0 && have === file.size && file.size > 0 ? { body: null, from: have } : await download(file.path, start);
    taken(from);
    if (body !== null) {
        // A pipeline reports the errors of the disk as well as those of the network
        await pipeline(chunks(body, taken), fs.createWriteStream(part, { flags: from > 0 ? 'a' : 'w' }));
    }
    if (fs.statSync(part).size < file.size) {
        // Kept: the next attempt goes on from here
        throw new TransferError('interrupted', 'The transfer ended before the whole file');
    }
    if (await hashOf(part) !== file.hash) {
        fs.rmSync(part, { force: true });
        throw new TransferError('changed', 'The content is not the one announced by the client');
    }
}

/** Removes the pieces left of other versions of a file */
function dropOtherParts(target: string, part: string): void {
    const folder = path.dirname(target);
    for (const name of fs.readdirSync(folder)) {
        const other = path.join(folder, name);
        if (name.startsWith(`${path.basename(target)}.part-`) && other !== part) {
            fs.rmSync(other, { force: true });
        }
    }
}

/**
 * Brings a copy up to the manifest of the client.
 * @param download - Content of a file of the client
 * @param progress - What is being taken
 * @returns what changed since the copy before, none for the first copy
 */
export async function updateCopy(folder: string, manifest: ShowManifest, download: Download, progress: (state: CopyProgress) => void): Promise<string[]> {
    fs.mkdirSync(folder, { recursive: true });
    const before = readIndex(folder);
    const known = new Map(before?.files.map((file) => [file.path, file]));
    // Version of the files that are about to be replaced: the save they came from
    const version = (before?.savedAt ?? manifest.savedAt).replace(/[:.]/g, '-');
    const wanted = manifest.files.filter((file) => {
        const target = insideFolder(folder, file.path);
        return target !== null && (known.get(file.path)?.hash !== file.hash || !fs.existsSync(target) || fs.statSync(target).size !== file.size);
    });
    const state: CopyProgress = { done: 0, total: wanted.length, bytesDone: 0, bytesTotal: wanted.reduce((sum, file) => sum + file.size, 0), file: '' };
    const changed: string[] = [];
    progress({ ...state });
    // Told before starting, rather than when the disk fills up half way
    const { bavail, bsize } = await fs.promises.statfs(folder);
    const needed = state.bytesTotal - wanted.reduce((sum, file) => {
        const part = insideFolder(folder, `${file.path}.part-${file.hash.slice(0, 16)}`);
        return sum + (part !== null && fs.existsSync(part) ? fs.statSync(part).size : 0);
    }, 0);
    if (needed > bavail * bsize) {
        throw new DiskFullError(needed, bavail * bsize);
    }
    // What was taken before an interruption of this same update counts as changed
    const present = new Set(manifest.files.map((file) => file.path));
    for (const file of wanted) {
        const target = insideFolder(folder, file.path) as string;
        const part = `${target}.part-${file.hash.slice(0, 16)}`;
        fs.mkdirSync(path.dirname(target), { recursive: true });
        dropOtherParts(target, part);
        state.file = file.path;
        // Told before asking for it, so a refusal names the right file
        progress({ ...state });
        // A file already in place from an interrupted update is not taken again
        if (fs.existsSync(target) && fs.statSync(target).size === file.size && await hashOf(target) === file.hash) {
            state.bytesDone += file.size;
        } else {
            await take(download, file, part, (bytes) => {
                state.bytesDone += bytes;
                progress({ ...state });
            });
            keep(folder, file.path, version);
            fs.renameSync(part, target);
        }
        changed.push(file.path);
        state.done += 1;
        progress({ ...state });
    }
    for (const file of before?.files.filter((item) => !present.has(item.path)) ?? []) {
        keep(folder, file.path, version);
        changed.push(file.path);
    }
    fs.writeFileSync(path.join(folder, INDEX_FILE), JSON.stringify(manifest, null, 2));
    prune(folder);
    return before === null ? [] : changed;
}
