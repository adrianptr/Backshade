/**
 * Node: runs the light engine for the universes it took. It starts from a
 * picture of the master once the copy of the show is complete, runs the
 * commands at their instant, and holds the last frames when the master is
 * lost.
 */

import type { CommandMessage, DocumentMessage, OutputProblem, ReplicaMessage, SnapshotMessage, SyncMessage } from '../../shared/session/replica';
import type { OutputEngine } from '../output/output-engine';
import { LightEngine } from './light-engine';

export interface LightReplicaContext {
    createOutput: () => OutputEngine;
    /** Workstation settings of the output now */
    workstation: () => { enabled: boolean; artNetInterface: string };
    /** Folder of the copy of the show, null out of a session */
    folder: () => string | null;
    masterTime: () => number;
    send: (message: ReplicaMessage) => void;
    /** The universes taken cannot be sent as they should */
    problem: (problem: OutputProblem, detail: string) => void;
}

type MasterMessage = CommandMessage | DocumentMessage | SnapshotMessage | SyncMessage;

export class LightReplica {
    private engine: LightEngine | null = null;
    private output: OutputEngine | null = null;
    private state: 'off' | 'wanted' | 'on' | 'frozen' = 'off';
    private universes: ReadonlySet<number> = new Set();
    /** Commands come while waiting for the picture */
    private waiting: CommandMessage[] = [];
    private readonly timers = new Set<NodeJS.Timeout>();
    private lastCommand = 0;
    private settings = '';
    private told = '';

    constructor(private readonly context: LightReplicaContext) {}

    /**
     * Follows what the node took.
     * @param ready - The copy of the show is complete
     */
    update(universes: ReadonlySet<number>, ready: boolean): void {
        this.universes = universes;
        if (universes.size === 0) {
            this.stop();
            return;
        }
        if (this.state === 'off' && ready) {
            this.state = 'wanted';
            this.context.send({ type: 'replica', state: 'wanted' });
        }
        this.check();
    }

    receive(message: MasterMessage): void {
        try {
            if (message.type === 'command') {
                if (this.state === 'wanted') {
                    this.waiting.push(message);
                } else if (this.state === 'on') {
                    this.schedule(message);
                }
            } else if (message.type === 'snapshot' && this.state === 'wanted') {
                this.start(message);
            } else if (message.type === 'document' && this.state === 'on') {
                this.engine?.adopt(message.document);
                this.check();
            } else if (message.type === 'sync' && this.state === 'on' && message.at >= this.lastCommand) {
                const age = message.playing ? (this.context.masterTime() - message.at) / 1000 : 0;
                this.engine?.follow(message.timeline, message.playing, message.position + age);
            }
        } catch (error) {
            console.error('Light replica failed', error);
            this.stop();
            this.tell('start', error instanceof Error ? error.message : String(error));
        }
    }

    /** The master is lost: what is sent stays as it is */
    freeze(): void {
        if (this.state === 'on') {
            this.output?.freeze();
            this.clearTimers();
            this.state = 'frozen';
        } else if (this.state === 'wanted') {
            this.stop();
        }
    }

    /** The workstation settings or the interfaces changed */
    hardwareChanged(): void {
        const next = this.context.workstation();
        const settings = JSON.stringify(next);
        if (this.output !== null && settings !== this.settings) {
            this.settings = settings;
            this.output.setWorkstation(next.enabled, next.artNetInterface);
        }
        this.check();
    }

    /** Universes this node is sending now */
    sending(): number[] {
        return this.output === null ? [] : this.output.state().universes.filter((universe) => this.universes.has(universe));
    }

    stop(): void {
        const was = this.state;
        this.state = 'off';
        this.clearTimers();
        this.waiting = [];
        this.engine?.dispose();
        this.output?.dispose();
        this.engine = null;
        this.output = null;
        this.told = '';
        if (was !== 'off') {
            this.context.send({ type: 'replica', state: 'stopped' });
        }
    }

    private start({ document, live }: SnapshotMessage): void {
        const folder = this.context.folder();
        if (folder === null) {
            return;
        }
        this.output = this.context.createOutput();
        this.settings = JSON.stringify(this.context.workstation());
        this.output.setUniverseFilter((universe) => this.universes.has(universe));
        this.engine = new LightEngine(folder, document, this.output);
        this.engine.restore(live, Math.max(0, this.context.masterTime() - live.at));
        this.state = 'on';
        for (const command of this.waiting.splice(0)) {
            if (command.at > live.at) {
                this.schedule(command);
            }
        }
        this.context.send({ type: 'replica', state: 'ready' });
        this.check();
    }

    private schedule({ method, params, at }: CommandMessage): void {
        const run = (): void => {
            this.lastCommand = at;
            this.engine?.run(method, params, at);
        };
        const delay = at - this.context.masterTime();
        // A late command runs at once; a far instant means the clocks are not measured yet
        if (delay <= 1 || delay > 1000) {
            run();
            return;
        }
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            run();
        }, delay);
        this.timers.add(timer);
    }

    private clearTimers(): void {
        this.timers.forEach(clearTimeout);
        this.timers.clear();
    }

    private check(): void {
        if (this.output === null || this.universes.size === 0) {
            return;
        }
        const state = this.output.state();
        const usb = state.usbDevices.find((device) => device.enabled && this.universes.has(device.universe) && device.error !== null);
        if (!state.enabled) {
            this.tell('off', '');
        } else if (usb !== undefined) {
            this.tell('usb', usb.error ?? '');
        } else if (this.output.broadcastAddresses.length === 0) {
            this.tell('no-network', '');
        } else if (state.error !== null) {
            this.tell('network', state.error);
        } else {
            this.told = '';
        }
    }

    /** A problem is told once, until it changes or goes away */
    private tell(problem: OutputProblem, detail: string): void {
        const key = `${problem} ${detail}`;
        if (key !== this.told) {
            this.told = key;
            this.context.problem(problem, detail);
        }
    }
}
