/**
 * Node: runs the replica engine for the outputs it took.
 * It starts from a picture of the master once the copy of the show is
 * complete, runs the commands at their instant, and holds what is on the
 * outputs when the master is lost, while what is heard goes on.
 */

import type { VideoOutputConfig } from '../../shared/video/video';
import type { CommandMessage, DocumentMessage, OutputProblem, ReplicaMessage, SnapshotMessage, SyncMessage } from '../../shared/session/replica';
import type { OutputEngine } from '../output/output-engine';
import type { PlaybackWindow } from '../playback/playback-window';
import { ReplicaEngine } from './replica-engine';

export interface NodeReplicaContext {
    createOutput: () => OutputEngine;
    createPlayback: () => PlaybackWindow;
    /** Device of this machine chosen for a bus of the sound */
    device: (bus: string, show: string) => string;
    /** A device chosen for a sound output taken is not there */
    missingDevice: (buses: ReadonlySet<string>) => boolean;
    /** Workstation settings of the output now */
    workstation: () => { enabled: boolean; artNetInterface: string };
    /** Folder of the copy of the show, null out of a session */
    folder: () => string | null;
    masterTime: () => number;
    send: (message: ReplicaMessage) => void;
    /** Where a video output goes on this machine */
    place: (output: VideoOutputConfig) => VideoOutputConfig;
    /** A screen chosen for a video output taken is not there */
    missingScreen: (outputs: ReadonlySet<string>) => boolean;
    /** The outputs taken cannot be sent as they should */
    problem: (problem: OutputProblem, detail: string) => void;
}

type MasterMessage = CommandMessage | DocumentMessage | SnapshotMessage | SyncMessage;

export class NodeReplica {
    private engine: ReplicaEngine | null = null;
    private output: OutputEngine | null = null;
    private state: 'off' | 'wanted' | 'on' | 'frozen' = 'off';
    private universes: ReadonlySet<number> = new Set();
    private videos: ReadonlySet<string> = new Set();
    /** Everything taken, as keys of outputs */
    private keys: ReadonlySet<string> = new Set();
    /** Commands come while waiting for the picture */
    private waiting: CommandMessage[] = [];
    private readonly timers = new Set<NodeJS.Timeout>();
    private lastCommand = 0;
    private settings = '';
    private told = '';

    constructor(private readonly context: NodeReplicaContext) {}

    /**
     * Follows what the node took, as keys of outputs.
     * @param ready - The copy of the show is complete
     */
    update(keys: readonly string[], ready: boolean): void {
        const of = (kind: string): string[] => keys.filter((key) => key.startsWith(`${kind}:`)).map((key) => key.slice(kind.length + 1));
        const videos = new Set(of('video'));
        const changed = [...videos].sort().join() !== [...this.videos].sort().join();
        const moved = [...keys].sort().join() !== [...this.keys].sort().join();
        this.universes = new Set(of('universe').map(Number));
        this.videos = videos;
        this.keys = new Set(keys);
        if (keys.length === 0) {
            this.stop();
            return;
        }
        if (this.state === 'off' && ready) {
            this.state = 'wanted';
            this.context.send({ type: 'replica', state: 'wanted' });
        }
        if (changed) {
            this.engine?.syncScreens();
        }
        if (moved) {
            this.engine?.syncSound();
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
            console.error('Replica failed', error);
            this.stop();
            this.tell('start', error instanceof Error ? error.message : String(error));
        }
    }

    /** The master is lost: what is sent stays as it is */
    freeze(): void {
        if (this.state === 'on') {
            this.engine?.hold([...this.keys].some((key) => this.isSound(key)));
            this.output?.freeze();
            this.clearTimers();
            this.state = 'frozen';
        } else if (this.state === 'wanted') {
            this.stop();
        }
    }

    /** The screens of the machine, or those chosen, changed: the windows move */
    screensChanged(): void {
        this.engine?.syncScreens();
        this.told = '';
        this.check();
    }

    /** The devices chosen for the sound changed */
    soundChanged(): void {
        this.engine?.syncSound();
        this.told = '';
        this.check();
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
        this.engine = new ReplicaEngine(folder, document, this.output, this.context.createPlayback(), {
            video: (id) => this.videos.has(id),
            place: this.context.place,
            mixer: (id) => this.keys.has(`mixer:${id}`),
            bus: (bus, device) => ({ device: this.context.device(bus, device), audible: this.keys.has(bus) })
        });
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

    /** The audio player and the audio tracks are buses of the sound */
    private isSound(key: string): boolean {
        return key === 'player' || key.startsWith('track:');
    }

    private clearTimers(): void {
        this.timers.forEach(clearTimeout);
        this.timers.clear();
    }

    private check(): void {
        if (this.output === null) {
            return;
        }
        if (this.context.missingDevice(new Set([...this.keys].filter((key) => this.isSound(key))))) {
            this.tell('audio', '');
            return;
        }
        if (this.context.missingScreen(this.videos)) {
            this.tell('display', '');
            return;
        }
        if (this.universes.size === 0) {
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
