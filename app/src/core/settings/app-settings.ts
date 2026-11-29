/**
 * Global application settings, saved in the user data
 * folder and separate from the show settings.
 */

import os from 'node:os';
import { OUTPUT_KEY } from '../../shared/session/hardware';
import path from 'node:path';
import { environment } from '../platform/environment';
import { INSTANCE_NAME_LENGTH } from '../../shared/remote/instance';
import { normalizeUsbDmxDevice, type UsbDmxDevice } from '../../shared/output/usb-dmx';
import type { AppSettings } from '../../shared/transport/engine-api';
import { isDetachableSection, normalizeDetachedWindow, type DetachableSection, type DetachedWindow } from '../../shared/window/detached-sections';
import { readJsonFile, writeJsonFileAtomic } from '../storage/json-file';

function settingsFile(): string {
    return path.join(environment().dataDir, 'settings.json');
}

/**
 * Default values: new shows go to Documents/Backshade/Shows; DMX output
 * is on, with Art-Net on all the network interfaces.
 */
function defaults(): AppSettings {
    return {
        defaultShowsFolder: path.join(environment().documentsDir, 'Backshade', 'Shows'),
        artNetInterface: '',
        outputEnabled: true,
        usbDmxDevices: [],
        instanceName: os.hostname().slice(0, INSTANCE_NAME_LENGTH),
        machineId: '',
        sessionOutputs: {},
        videoDisplays: {},
        audioDevices: {},
        masterHeld: {},
        detachedSections: {}
    };
}

/**
 * Reads the settings; missing or invalid values take the default.
 */
export function readSettings(): AppSettings {
    const result = defaults();
    try {
        const data = readJsonFile(settingsFile()) as Partial<AppSettings> | undefined;
        if (typeof data?.defaultShowsFolder === 'string' && data.defaultShowsFolder !== '') {
            result.defaultShowsFolder = data.defaultShowsFolder;
        }
        if (typeof data?.artNetInterface === 'string') {
            result.artNetInterface = data.artNetInterface;
        }
        if (typeof data?.outputEnabled === 'boolean') {
            result.outputEnabled = data.outputEnabled;
        }
        if (typeof data?.instanceName === 'string' && data.instanceName.trim() !== '') {
            result.instanceName = data.instanceName.trim().slice(0, INSTANCE_NAME_LENGTH);
        }
        if (typeof data?.machineId === 'string') {
            result.machineId = data.machineId;
        }
        if (typeof data?.sessionOutputs === 'object' && data.sessionOutputs !== null) {
            result.sessionOutputs = Object.fromEntries(Object.entries(data.sessionOutputs)
                .filter((entry): entry is [string, string[]] => Array.isArray(entry[1]))
                .map(([show, keys]) => [show, keys.filter((key) => typeof key === 'string' && OUTPUT_KEY.test(key))]));
        }
        if (typeof data?.videoDisplays === 'object' && data.videoDisplays !== null) {
            result.videoDisplays = Object.fromEntries(Object.entries(data.videoDisplays)
                .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
        }
        if (typeof data?.audioDevices === 'object' && data.audioDevices !== null) {
            result.audioDevices = Object.fromEntries(Object.entries(data.audioDevices)
                .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
        }
        if (typeof data?.masterHeld === 'object' && data.masterHeld !== null) {
            const keys = (value: unknown): string[] => Array.isArray(value) ? value.filter((key) => typeof key === 'string' && OUTPUT_KEY.test(key)) : [];
            result.masterHeld = Object.fromEntries(Object.entries(data.masterHeld).map(([show, memory]) => [show, { keys: keys(memory?.keys), usb: keys(memory?.usb) }]));
        }
        if (typeof data?.detachedSections === 'object' && data.detachedSections !== null) {
            result.detachedSections = Object.fromEntries(Object.entries(data.detachedSections)
                .map(([section, place]) => [section, normalizeDetachedWindow(place)])
                .filter((entry): entry is [DetachableSection, DetachedWindow] => isDetachableSection(entry[0]) && entry[1] !== null));
        }
        if (Array.isArray(data?.usbDmxDevices)) {
            result.usbDmxDevices = data.usbDmxDevices
                .map(normalizeUsbDmxDevice)
                .filter((device): device is UsbDmxDevice => device !== null);
        }
    } catch (error) {
        console.warn('Unreadable settings, using the default values', error);
    }
    return result;
}

/**
 * Saves the given settings, keeping the others.
 */
export function updateSettings(changes: Partial<AppSettings>): AppSettings {
    const next = { ...readSettings(), ...changes };
    writeJsonFileAtomic(settingsFile(), next);
    return next;
}
