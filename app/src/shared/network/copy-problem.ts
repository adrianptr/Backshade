/**
 * Problems of a copy of the files of a project taken from another machine
 * over the network (the copy a redundancy keeps of its client).
 */

/**
 * Why a copy stopped: the disk of the redundancy (full, protected, failing), the
 * client (not answering, refusing a file) or the transfer (silent, cut,
 * content not as expected).
 */
export type CopyProblemKind = 'disk-full' | 'no-permission' | 'disk-error' | 'unreachable' | 'refused' | 'stalled' | 'interrupted' | 'changed' | 'unknown';

/** What stopped a copy of the show */
export interface CopyProblem {
    kind: CopyProblemKind;
    /** File being taken, empty while the client lists them */
    file: string;
    /** Code or message of the system, for who helps */
    detail: string;
    /** Folder of the copy */
    folder: string;
    /** Bytes needed and free, when known before starting */
    needed?: number;
    free?: number;
}
