/**
 * Devices of keys (Stream Deck) of the workstation, hosted by the playback
 * window like the MIDI ports: the list of devices (sent again at every plug or
 * unplug), the keys pressed and released, and the faces the engine asks for,
 * drawn here as small images (a text on a dark key, amber when the key is on)
 * and sent to the device. Without WebHID, or without a device, the list stays
 * empty. The device must not be held by another program (the Elgato software).
 */

import type { PlaybackStatus } from '../../shared/audio/playback-protocol.js';
import type { HidDevice, KeyFace } from '../../shared/hid/hid.js';
import {
    FEATURE_REPORT_ID,
    IMAGE_REPORT_ID,
    STREAM_DECK_MODELS,
    STREAM_DECK_VENDOR,
    brightnessReport,
    imageReports,
    keyCount,
    parseKeys,
    resetReport,
    type StreamDeckModel
} from '../../shared/hid/stream-deck.js';

/** Brightness of the keys, in percent */
const BRIGHTNESS = 70;

/** The little of WebHID that is used (the TypeScript library has no types for it) */
interface HIDDevice {
    readonly vendorId: number;
    readonly productId: number;
    readonly opened: boolean;
    open(): Promise<void>;
    sendReport(reportId: number, data: Uint8Array): Promise<void>;
    sendFeatureReport(reportId: number, data: Uint8Array): Promise<void>;
    addEventListener(type: 'inputreport', listener: (event: { reportId: number; data: DataView }) => void): void;
}

interface HID {
    getDevices(): Promise<HIDDevice[]>;
    addEventListener(type: 'connect', listener: () => void): void;
    addEventListener(type: 'disconnect', listener: (event: { device: HIDDevice }) => void): void;
}

interface Open {
    name: string;
    hid: HIDDevice;
    model: StreamDeckModel;
    pressed: boolean[];
    /** Faces sent, by key, so only what changes is drawn again */
    shown: Map<number, string>;
    /** The images go out one at a time */
    queue: Promise<void>;
}

const devices = new Map<HIDDevice, Open>();

/** Colors of the keys, from the palette of the application */
const KEY_OFF = '#2b2d31';
const KEY_ON = '#e8b420';
const TEXT_OFF = '#e6e7ea';
const TEXT_ON = '#16171a';

/** Lines of a text that fit a width, at most three */
function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/).filter((item) => item !== '')) {
        const next = line === '' ? word : `${line} ${word}`;
        if (context.measureText(next).width <= width || line === '') {
            line = next;
        } else {
            lines.push(line);
            line = word;
        }
    }
    if (line !== '') {
        lines.push(line);
    }
    return lines.slice(0, 3);
}

/** JPEG of a face, turned by 180 degrees as the device wants it */
async function render(face: KeyFace, size: number): Promise<Uint8Array> {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (context === null) {
        return new Uint8Array();
    }
    context.translate(size, size);
    context.rotate(Math.PI);
    context.fillStyle = face.text === '' ? '#000000' : face.on ? KEY_ON : KEY_OFF;
    context.fillRect(0, 0, size, size);
    if (face.text !== '') {
        context.fillStyle = face.on ? TEXT_ON : TEXT_OFF;
        context.font = `600 ${Math.round(size / 5)}px sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        const lines = wrap(context, face.text, size - 8);
        const height = Math.round(size / 4.5);
        lines.forEach((line, index) => context.fillText(line, size / 2, size / 2 + (index - (lines.length - 1) / 2) * height, size - 8));
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob === null ? new Uint8Array() : new Uint8Array(await blob.arrayBuffer());
}

/** Faces asked by the engine for a device, by its name */
export function showFaces(name: string, faces: readonly KeyFace[]): void {
    const open = [...devices.values()].find((item) => item.name === name);
    if (open === undefined) {
        return;
    }
    for (const face of faces) {
        const text = `${face.on ? 1 : 0}|${face.text}`;
        if (face.key < 0 || face.key >= keyCount(open.model) || open.shown.get(face.key) === text) {
            continue;
        }
        open.shown.set(face.key, text);
        open.queue = open.queue
            .then(async () => {
                const jpeg = await render(face, open.model.iconSize);
                for (const data of imageReports(face.key, jpeg)) {
                    await open.hid.sendReport(IMAGE_REPORT_ID, data);
                }
            })
            .catch((error: unknown) => console.warn('Stream Deck image failed:', error instanceof Error ? error.message : error));
    }
}

/**
 * Starts listening to the devices of keys.
 * @param report - Sends a report to the engine
 */
export function startHidHost(report: (status: PlaybackStatus) => void): void {
    const hidApi = (navigator as Navigator & { hid?: HID }).hid;
    if (hidApi === undefined) {
        report({ type: 'hidDevices', devices: [] });
        return;
    }
    const announce = (): void => {
        const list: HidDevice[] = [...devices.values()].map((item) => ({ name: item.name, keys: keyCount(item.model), columns: item.model.columns, rows: item.model.rows }));
        report({ type: 'hidDevices', devices: list });
    };
    const forget = (hid: HIDDevice): void => {
        if (devices.delete(hid)) {
            announce();
        }
    };
    const open = async (hid: HIDDevice): Promise<void> => {
        const model = STREAM_DECK_MODELS[hid.productId];
        if (hid.vendorId !== STREAM_DECK_VENDOR || model === undefined || devices.has(hid)) {
            return;
        }
        try {
            if (!hid.opened) {
                await hid.open();
            }
        } catch (error) {
            console.warn('Stream Deck not opened:', error instanceof Error ? error.message : error);
            return;
        }
        // Two devices of the same model are told apart by a number, in the order they were found
        const same = [...devices.values()].filter((item) => item.model.name === model.name).length;
        const name = same === 0 ? model.name : `${model.name} ${same + 1}`;
        const entry: Open = { name, hid, model, pressed: Array.from({ length: keyCount(model) }, () => false), shown: new Map(), queue: Promise.resolve() };
        devices.set(hid, entry);
        hid.addEventListener('inputreport', (event) => {
            const states = parseKeys(model, event.reportId, new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength));
            if (states === null) {
                return;
            }
            states.forEach((down, key) => {
                if (down !== entry.pressed[key]) {
                    entry.pressed[key] = down;
                    report({ type: 'hidKey', device: name, key, down });
                }
            });
        });
        try {
            await hid.sendFeatureReport(FEATURE_REPORT_ID, resetReport());
            await hid.sendFeatureReport(FEATURE_REPORT_ID, brightnessReport(BRIGHTNESS));
        } catch (error) {
            console.warn('Stream Deck not set up:', error instanceof Error ? error.message : error);
        }
        announce();
    };
    const scan = (): void => {
        void hidApi.getDevices().then((found) => Promise.all(found.map(open))).catch((error: unknown) => console.warn('HID not available:', error instanceof Error ? error.message : error));
    };
    hidApi.addEventListener('connect', scan);
    hidApi.addEventListener('disconnect', (event) => forget(event.device));
    announce();
    scan();
}
