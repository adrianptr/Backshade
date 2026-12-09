/**
 * Media permission (cameras, capture cards, names of the audio and video
 * devices), MIDI permission (controllers, Phase 16.2) and HID permission
 * (Stream Deck, Phase 16.3.2, only the devices of Elgato): granted only to
 * the windows of the application, the ones on the internal protocol (system
 * exclusive messages are read only for MIDI Show Control). Every other
 * permission keeps the default behavior.
 */

import { session, type WebContents } from 'electron';
import * as appProtocol from '../protocol/app-protocol';
import { STREAM_DECK_VENDOR as ELGATO_VENDOR } from '../../shared/hid/stream-deck';

function isInternal(contents: WebContents | null): boolean {
    return contents !== null && appProtocol.isInternalUrl(contents.getURL());
}

// Recent Chromium asks "midiSysex" for every Web MIDI access; system exclusive also brings MIDI Show Control
const INTERNAL_ONLY = new Set(['media', 'midi', 'midiSysex', 'hid']);

/**
 * Media and MIDI only for the windows of the application; the other
 * permissions keep the default behavior.
 */
function allowed(permission: string, contents: WebContents | null): boolean {
    return !INTERNAL_ONLY.has(permission) || isInternal(contents);
}

/**
 * Installs the permission rules. To be called after app.whenReady().
 */
export function install(): void {
    session.defaultSession.setPermissionCheckHandler((contents, permission) => allowed(permission, contents));
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(allowed(permission, contents)));
    // The window that hosts the devices lists the Stream Decks without asking: no other HID device is given
    session.defaultSession.setDevicePermissionHandler((details) => details.deviceType === 'hid'
        && details.origin !== undefined && appProtocol.isInternalUrl(details.origin)
        && (details.device as { vendorId?: number }).vendorId === ELGATO_VENDOR);
}
