/**
 * Master: passes the running show to the nodes that compute outputs. A live
 * command is given an instant a little ahead, by the latency of the slowest
 * of them, sent to them and run here at that instant too; the content of the
 * show follows its changes, and a node that starts is given a picture of what
 * is going on.
 */

import { REPLICA_COMMANDS, MAX_LEAD_MS, type CommandMessage, type DocumentMessage, type SnapshotMessage, type SyncMessage } from '../../shared/session/replica';
import { withStamp } from '../console/command-stamp';
import { sessionTime } from '../session/clock';
import type { SessionMaster } from '../session/session-master';
import type { ShowSession } from '../shows/show-session';
import type { RequestRouter } from '../transport/request-router';
import { collectLive, type LiveParts } from './live-parts';

/** Added to the latency, so the commands arrive before their instant */
const MARGIN_MS = 5;
const SYNC_MS = 1000;

export class CommandRelay {
    private last = 0;
    private stale = false;
    private readonly sync: NodeJS.Timeout;

    constructor(router: RequestRouter, private readonly session: ShowSession, private readonly master: () => SessionMaster, private readonly parts: LiveParts, private readonly song: () => string | null) {
        router.setRunner((method, params, run) => {
            const nodes = REPLICA_COMMANDS.has(method) ? this.master().replicas() : [];
            if (nodes.length === 0) {
                return run();
            }
            const now = sessionTime();
            const lead = Math.min(MAX_LEAD_MS, Math.max(...nodes.map((node) => node.latency)) + MARGIN_MS);
            // Never before the command sent last, so the order stays the same everywhere
            const at = Math.max(this.last, now + lead);
            this.last = at;
            this.flush();
            const message: CommandMessage = { type: 'command', method, params, at };
            this.send(nodes.map((node) => node.id), message);
            return new Promise((resolve, reject) => {
                setTimeout(() => {
                    try {
                        resolve(withStamp(at, run));
                    } catch (error) {
                        reject(error instanceof Error ? error : new Error(String(error)));
                    }
                }, at - now);
            });
        });
        session.onContentChange((part) => {
            if (part !== 'all' && this.master().replicas().length > 0 && !this.stale) {
                this.stale = true;
                setImmediate(() => this.flush());
            }
        });
        this.sync = setInterval(() => this.follow(), SYNC_MS);
    }

    /** A node asks to start: the picture is taken once the commands already sent have run */
    wanted(node: string): void {
        setTimeout(() => {
            if (this.session.summary() !== null) {
                const message: SnapshotMessage = { type: 'snapshot', document: this.session.snapshot().document, live: collectLive(this.parts, sessionTime()) };
                this.send([node], message);
            }
        }, MAX_LEAD_MS + MARGIN_MS);
    }

    stop(): void {
        clearInterval(this.sync);
    }

    private flush(): void {
        if (this.stale && this.session.summary() !== null) {
            this.stale = false;
            const message: DocumentMessage = { type: 'document', document: this.session.snapshot().document };
            this.send(this.master().replicas().map((node) => node.id), message);
        }
    }

    private follow(): void {
        const nodes = this.master().replicas();
        if (nodes.length > 0) {
            const { timeline, playing, position } = this.parts.timeline.state();
            const message: SyncMessage = { type: 'sync', at: sessionTime(), timeline, playing, position, song: this.song() };
            this.send(nodes.map((node) => node.id), message);
        }
    }

    private send(nodes: string[], message: object): void {
        const text = JSON.stringify(message);
        nodes.forEach((node) => this.master().sendTo(node, text));
    }
}
