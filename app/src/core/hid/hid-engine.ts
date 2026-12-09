/**
 * HID layer of the engine: devices of keys (Stream Deck) reported by the
 * playback window, the mappings of their keys and the faces on the keys. A key
 * pressed runs the action of its mapping (momentary targets act while it is
 * held); in learn mode it is tied to the control chosen in the interface
 * (the learn mode is the one of the MIDI layer). About five times per second
 * the face of every key is computed (the text of what it drives, lit when the
 * target is on) and only the faces that changed are sent to the device.
 */

import { sameKey, type HidDevice, type HidMapping, type KeyFace, type ShowHid } from '../../shared/hid/hid';
import type { MidiTarget } from '../../shared/midi/midi';
import type { MidiActions } from '../midi/midi-actions';

const REFRESH_MS = 200;

/** What the engine needs from the rest */
export interface HidEngineContext {
    show: () => ShowHid;
    takePending: () => { target: MidiTarget; mode: string } | null;
    isLearning: () => boolean;
    /** Adds a mapping learned; the one of the same key is replaced */
    learned: (device: string, key: number, target: MidiTarget) => void;
    /** Text of a target for the face of a key */
    label: (target: MidiTarget) => string;
    /** Sends the faces to the device */
    send: (device: string, faces: KeyFace[]) => void;
    /** The devices or the mappings changed */
    changed: () => void;
}

export class HidEngine {
    private readonly actions: MidiActions;
    private readonly context: HidEngineContext;
    private devices: HidDevice[] = [];
    private readonly sent = new Map<string, string>();
    private timer: NodeJS.Timeout | null = null;
    private busy = false;
    private queue: Promise<void> = Promise.resolve();

    constructor(actions: MidiActions, context: HidEngineContext) {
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

    /** Devices reported by the playback window */
    setDevices(devices: HidDevice[]): void {
        this.devices = devices;
        this.reset();
        this.context.changed();
    }

    list(): HidDevice[] {
        return this.devices;
    }

    /** Sends every face again: mappings changed, a device was plugged */
    reset(): void {
        this.sent.clear();
    }

    /** Key of a device pressed or released */
    receive(device: string, key: number, down: boolean): void {
        if (this.context.isLearning()) {
            // A key is learned when pressed, not when released
            const pending = down ? this.context.takePending() : null;
            if (pending !== null) {
                this.context.learned(device, key, pending.target);
                this.reset();
            }
            return;
        }
        const mapping = this.context.show().mappings.find((item) => sameKey(item, { device, key }));
        if (mapping === undefined) {
            return;
        }
        this.queue = this.queue
            .then(() => this.actions.press(mapping.target, down))
            .catch((error: unknown) => console.warn('Key action failed:', error instanceof Error ? error.message : error));
    }

    private async refresh(): Promise<void> {
        if (this.busy || this.devices.length === 0) {
            return;
        }
        this.busy = true;
        try {
            const mappings = this.context.show().mappings;
            await this.actions.batch(async () => {
                for (const device of this.devices) {
                    const faces: KeyFace[] = [];
                    for (let key = 0; key < device.keys; key++) {
                        const mapping: HidMapping | undefined = mappings.find((item) => sameKey(item, { device: device.name, key }));
                        const active = mapping === undefined ? null : await this.actions.active(mapping.target);
                        const face: KeyFace = { key, text: mapping === undefined ? '' : this.context.label(mapping.target), on: active === true };
                        const text = `${face.on ? 1 : 0}|${face.text}`;
                        if (this.sent.get(`${device.name}#${key}`) !== text) {
                            this.sent.set(`${device.name}#${key}`, text);
                            faces.push(face);
                        }
                    }
                    if (faces.length > 0) {
                        this.context.send(device.name, faces);
                    }
                }
            });
        } catch (error) {
            console.warn('Key faces failed:', error instanceof Error ? error.message : error);
        } finally {
            this.busy = false;
        }
    }
}
