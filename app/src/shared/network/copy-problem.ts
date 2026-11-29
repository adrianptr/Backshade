/**
 * Problems of a copy of the files of a project taken from another machine
 * over the network (kept for the redundancy clients).
 */

/**
 * Why a copy stopped: the disk of the node (full, protected, failing), the
 * master (not answering, refusing a file) or the transfer (silent, cut,
 * content not as expected).
 */
export type CopyProblemKind = 'disk-full' | 'no-permission' | 'disk-error' | 'unreachable' | 'refused' | 'stalled' | 'interrupted' | 'changed' | 'unknown';

/**
 * Problems of the connection, the only ones tried again by themselves
 * (decided by the human); the others are told at once.
 */
export const CONNECTION_PROBLEMS: readonly CopyProblemKind[] = ['unreachable', 'stalled', 'interrupted'];

/** What stopped a copy of the show */
export interface CopyProblem {
    kind: CopyProblemKind;
    /** File being taken, empty while the master lists them */
    file: string;
    /** Code or message of the system, for who helps */
    detail: string;
    /** Folder of the copy */
    folder: string;
    /** Bytes needed and free, when known before starting */
    needed?: number;
    free?: number;
}

/** Automatic attempts after a copy is interrupted, and the wait before each */
export const COPY_RETRIES = 3;
