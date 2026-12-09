/**
 * OSC layer of the engine: the messages of the surfaces run the actions of
 * their mappings (a key presses on a value above 0 and releases on 0, a
 * level sets its target with the value from 0 to 1), and in learn mode the
 * message is tied to the control chosen in the interface. The state of the
 * targets goes back to the surfaces that have a feedback address, about ten
 * times per second and only when it changes; a level moved from the surface
 * is not sent back for a moment, so a fader never fights the hand.
 */

import { sameControl, type OscMapping, type OscMonitorEntry, type OscSurface, type ShowOsc } from '../../shared/osc/osc';
import type { MidiMode, MidiTarget } from '../../shared/midi/midi';
import type { MidiActions } from '../midi/midi-actions';
import { encodeOscMessage } from './osc-message';
import type { OscReceived } from './osc-parse';

const REFRESH_MS = 100;
// Time after a message of the surface during which its level is not sent back
const TOUCH_MS = 400;

/** What the engine needs from the rest */
export interface OscEngineContext {
    show: () => ShowOsc;
    /** Control chosen in learn mode, taken (the learn mode of the MIDI layer is shared) */
    takePending: () => { target: MidiTarget; mode: MidiMode } | null;
    isLearning: () => boolean;
    /** Adds a mapping learned; the one of the same control is replaced */
    learned: (surface: string, address: string, target: MidiTarget, mode: MidiMode) => void;
    traffic: (entry: OscMonitorEntry) => void;
    /** Sends a packet from the port of a surface */
    send: (surface: string, host: string, port: number, packet: Buffer) => boolean;
}

export class OscEngine {
    private readonly actions: MidiActions;
    private readonly context: OscEngineContext;
    private readonly sent = new Map<string, number>();
    private readonly touched = new Map<string, number>();
    private timer: NodeJS.Timeout | null = null;
    private busy = false;
    /** Messages run one after the other, so a fast fader keeps its order */
    private queue: Promise<void> = Promise.resolve();

    constructor(actions: MidiActions, context: OscEngineContext) {
        this.actions = actions;
        this.context = context;
    }

    start(): void {
        if (this.timer === null) {
            this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
            this.timer.unref();
        }
    }

    stop(): void {
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    /** Sends everything again: mappings or surfaces changed */
    reset(): void {
        this.sent.clear();
    }

    /** Message received from a surface (by its identifier) */
    receive(surfaceId: string, message: OscReceived): void {
        const surface = this.context.show().surfaces.find((item) => item.id === surfaceId);
        if (surface === undefined) {
            return;
        }
        this.context.traffic({ time: Date.now(), direction: 'in', surface: surface.name, address: message.address, value: message.value });
        const control = { surface: surfaceId, address: message.address };
        if (this.context.isLearning()) {
            const pending = this.context.takePending();
            if (pending !== null) {
                this.context.learned(surfaceId, message.address, pending.target, pending.mode);
                this.reset();
            }
            return;
        }
        const mapping = this.context.show().mappings.find((item) => sameControl(item, control));
        if (mapping === undefined) {
            return;
        }
        this.touched.set(mapping.id, Date.now());
        this.queue = this.queue
            .then(() => this.run(mapping, message.value))
            .catch((error: unknown) => console.warn('OSC action failed:', error instanceof Error ? error.message : error));
    }

    private async run(mapping: OscMapping, value: number | null): Promise<void> {
        if (mapping.mode === 'level') {
            await this.actions.setLevel(mapping.target, Math.max(0, Math.min(1, value ?? 1)));
        } else if (value === null) {
            // A message without a value is a trigger: press and release
            await this.actions.press(mapping.target, true);
            await this.actions.press(mapping.target, false);
        } else {
            await this.actions.press(mapping.target, value > 0);
        }
    }

    private async refresh(): Promise<void> {
        if (this.busy) {
            return;
        }
        const show = this.context.show();
        const feedback = show.mappings.flatMap((mapping) => {
            const surface = show.surfaces.find((item) => item.id === mapping.surface);
            return surface !== undefined && surface.host !== '' && surface.port > 0 ? [{ mapping, surface }] : [];
        });
        if (feedback.length === 0) {
            return;
        }
        this.busy = true;
        try {
            await this.actions.batch(async () => {
                const now = Date.now();
                for (const { mapping, surface } of feedback) {
                    if (mapping.mode === 'level' && now - (this.touched.get(mapping.id) ?? 0) < TOUCH_MS) {
                        continue;
                    }
                    await this.show(mapping, surface);
                }
            });
        } catch (error) {
            console.warn('OSC feedback failed:', error instanceof Error ? error.message : error);
        } finally {
            this.busy = false;
        }
    }

    private async show(mapping: OscMapping, surface: OscSurface): Promise<void> {
        let value: number | null;
        if (mapping.mode === 'level') {
            value = await this.actions.level(mapping.target);
        } else {
            const active = await this.actions.active(mapping.target);
            value = active === null ? null : active ? 1 : 0;
        }
        if (value === null) {
            return;
        }
        const rounded = Math.round(value * 1000) / 1000;
        if (this.sent.get(mapping.id) === rounded) {
            return;
        }
        if (this.context.send(surface.id, surface.host, surface.port, encodeOscMessage(mapping.address, [{ type: 'f', value: rounded }]))) {
            this.sent.set(mapping.id, rounded);
            this.context.traffic({ time: Date.now(), direction: 'out', surface: surface.name, address: mapping.address, value: rounded });
        }
    }
}
