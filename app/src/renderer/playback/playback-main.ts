/**
 * Entry of the playback window: receives the commands of the engine and
 * plays the sound on the buses: one audio output with its volume each. Voices finish by themselves; the window keeps the ones playing.
 */

import type { AudioDevice } from '../../shared/audio/audio.js';
import type { PlaybackBridge } from '../../shared/audio/playback-bridge.js';
import type { PlaybackCommand } from '../../shared/audio/playback-protocol.js';
import { AudioBus } from './audio-bus.js';
import { AudioVoice } from './audio-voice.js';
import { showFaces, startHidHost } from './hid-host.js';
import { sendMidi, startMidiHost } from './midi-host.js';

declare global {
    interface Window {
        backshadePlayback: PlaybackBridge;
    }
    interface AudioContext {
        setSinkId(id: string): Promise<void>;
    }
}

const bridge = window.backshadePlayback;
const voices = new Map<string, AudioVoice>();

const buses = new Map<string, AudioBus>();

/** @param volume - Volume of a bus made now */
function busOf(id: string, volume = 1): AudioBus {
    let bus = buses.get(id);
    if (bus === undefined) {
        bus = new AudioBus(volume);
        buses.set(id, bus);
    }
    return bus;
}

async function listDevices(): Promise<AudioDevice[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
        .filter((device) => device.kind === 'audiooutput' && device.deviceId !== 'default' && device.deviceId !== 'communications')
        .map((device) => ({ id: device.deviceId, label: device.label }));
}

function handle(command: PlaybackCommand): void {
    switch (command.type) {
        case 'play': {
            const bus = busOf(command.bus);
            const voice = new AudioVoice(command, bus.context, bus.master, (status) => {
                if (status.type === 'ended' || status.type === 'error') {
                    voices.delete(status.voice);
                }
                bridge.report(status);
            });
            voices.set(voice.id, voice);
            break;
        }
        case 'stop':
            voices.get(command.voice)?.stop(command.fade);
            voices.delete(command.voice);
            break;
        case 'pause':
            voices.get(command.voice)?.pause();
            break;
        case 'resume':
            voices.get(command.voice)?.resume();
            break;
        case 'volume':
            voices.get(command.voice)?.setVolume(command.volume, command.ramp);
            break;
        case 'output': {
            const bus = busOf(command.bus, command.volume);
            bus.setVolume(command.volume);
            bus.setDevice(command.device);
            break;
        }
        case 'listVideoInputs':
            void navigator.mediaDevices.enumerateDevices()
                .then((devices) => devices.filter((device) => device.kind === 'videoinput').map((device) => ({ id: device.deviceId, label: device.label })))
                .catch(() => [])
                .then((inputs) => bridge.report({ type: 'videoInputs', request: command.request, inputs }));
            break;
        case 'midiSend':
            sendMidi(command.device, command.data);
            break;
        case 'hidFaces':
            showFaces(command.device, command.faces);
            break;
        case 'listDevices':
            void listDevices().catch(() => []).then((devices) => bridge.report({ type: 'devices', request: command.request, devices }));
            break;
    }
}

// Devices plugged in or out: every bus goes to its own one when it is there
navigator.mediaDevices.addEventListener('devicechange', () => {
    void listDevices().then((devices) => {
        const present = new Set(devices.map((device) => device.id));
        buses.forEach((bus) => bus.follow(present));
    }).catch((error: unknown) => console.warn('Audio devices not listed', error));
});

bridge.onCommand(handle);
bridge.report({ type: 'ready' });
startMidiHost((status) => bridge.report(status));
startHidHost((status) => bridge.report(status));
