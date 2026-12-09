/**
 * Messages between the engine and the playback window, which plays the
 * sound and hosts the MIDI ports (Web MIDI). The engine decides what plays; the window plays it and reports
 * positions, ends and errors. A voice is one playing file: during a
 * crossfade two voices sound together. Voices play on a bus, an audio output
 * with its own volume: the bus "player" of the audio player, one bus per
 * audio track of the timeline.
 */

import type { VideoInput } from '../video/video.js';
import type { AudioDevice } from './audio.js';
import type { MidiDevice } from '../midi/midi.js';
import type { HidDevice, KeyFace } from '../hid/hid.js';

/** Command from the engine to the playback window */
export type PlaybackCommand =
    | {
        type: 'play';
        voice: string;
        /** Bus of the voice */
        bus: string;
        /** Address of the file, served by the app protocol */
        url: string;
        start: number;
        end: number | null;
        loop: boolean;
        /** Volume of the voice, 0 to 1 */
        volume: number;
        /** Fade in at the start and fade out before the end, in seconds */
        fadeIn: number;
        fadeOut: number;
        /** Position to begin from, when it is not the start; loops go back to the start */
        from?: number;
        /**
         * Joining a file already playing: when the position was right, on the
         * clock of this computer, so the time spent loading is made up
         */
        since?: number;
        /** Ready but not playing yet */
        paused?: boolean;
    }
    | { type: 'stop'; voice: string; fade: number }
    | { type: 'pause'; voice: string }
    | { type: 'resume'; voice: string }
    | { type: 'volume'; voice: string; volume: number; ramp: number }
    | { type: 'output'; bus: string; device: string; volume: number }
    | { type: 'listDevices'; request: number }
    | { type: 'listVideoInputs'; request: number }
    // MIDI message to an output port, by its name (feedback to controllers)
    | { type: 'midiSend'; device: string; data: number[] }
    // Faces of the keys of a device of keys (Stream Deck), by its name
    | { type: 'hidFaces'; device: string; faces: KeyFace[] };

/** Report from the playback window to the engine */
export type PlaybackStatus =
    | { type: 'ready' }
    | { type: 'position'; voice: string; position: number; duration: number }
    | { type: 'ended'; voice: string }
    | { type: 'error'; voice: string; message: string }
    | { type: 'devices'; request: number; devices: AudioDevice[] }
    | { type: 'videoInputs'; request: number; inputs: VideoInput[] }
    // MIDI ports of the workstation, at the start and at every plug or unplug
    | { type: 'midiDevices'; devices: MidiDevice[] }
    // Message received from a MIDI input: name of the port and the bytes
    | { type: 'midiMessage'; device: string; data: number[] }
    // Devices of keys connected, at the start and at every plug or unplug
    | { type: 'hidDevices'; devices: HidDevice[] }
    // Key of a device of keys pressed or released
    | { type: 'hidKey'; device: string; key: number; down: boolean };

/** IPC channels of the playback window */
export const PLAYBACK_COMMAND_CHANNEL = 'backshade:playback-command';
export const PLAYBACK_STATUS_CHANNEL = 'backshade:playback-status';

/** Path of the show media, in the app protocol and on the web server: /show-media/<show id>/<file> */
export const SHOW_MEDIA_ROUTE = '/show-media/';

/** Show of the media address when the page does not know it: the only show of its engine */
export const ANY_SHOW = '-';

/**
 * Address of a file of the media of a show.
 * @param file - Path relative to the media folder, with / between folders
 */
export function showMediaUrl(showId: string, file: string): string {
    return `${SHOW_MEDIA_ROUTE}${encodeURIComponent(showId)}/${file.split('/').map(encodeURIComponent).join('/')}`;
}
