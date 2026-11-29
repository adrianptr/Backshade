/**
 * Messages between the main thread of the core and the thread of a show.
 * The main thread passes the requests of the clients in the show and the
 * clients that went away; the thread of the show answers, passes its
 * events and, every second, a picture of itself that lets the main thread
 * start it again as it was if it crashes or hangs.
 */

import type { LiveSnapshot } from '../../shared/session/live-snapshot';
import type { ShowDocument } from '../../shared/show/show-document';
import type { ShowSummary } from '../../shared/transport/engine-api';
import type { EventMessage, RequestMessage, ResponseMessage } from '../../shared/transport/protocol';
import type { Environment } from '../platform/environment';
import type { RequestContext } from '../transport/request-router';

/** What a show thread is given when it starts */
export interface ShowThreadData {
    environment: Environment;
    /** Picture of the show to take back, when it is started again */
    resume: ShowPicture | null;
}

/** The show as it was at the last picture */
export interface ShowPicture {
    folder: string;
    document: ShowDocument;
    dirty: boolean;
    live: LiveSnapshot;
    /** Operator who entered the show, with the PIN typed (kept only in memory) */
    entered: EnteredOperator | null;
}

export interface EnteredOperator {
    id: string;
    pin: string;
}

/** From the main thread to the thread of a show */
export type ToShowThread =
    | { type: 'request'; id: number; message: RequestMessage; context: RequestContext }
    /** A client left the show or went away: what it held is released */
    | { type: 'gone'; client: string }
    /** The show ends: its recovery copy is kept if it has unsaved changes */
    | { type: 'stop' };

/** From the thread of a show to the main thread */
export type FromShowThread =
    | { type: 'response'; id: number; response: ResponseMessage }
    | { type: 'event'; message: EventMessage }
    /**
     * Every second: the summary of the show, and its picture (the document
     * only when it changed since the last one)
     */
    | { type: 'state'; summary: ShowSummary | null; folder: string | null; document: ShowDocument | null; dirty: boolean; live: LiveSnapshot | null; entered: EnteredOperator | null }
    | { type: 'stopped' };
