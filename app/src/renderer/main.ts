/**
 * Entry point of the interface (ES module): prepares the localization,
 * reads the open show from the engine, mounts the application structure and
 * follows MIDI learn. A remote client first enters with the PIN and connects.
 * The window of a detached section mounts only that section.
 */

import { followAudioLengths } from './audio/audio-lengths.js';
import { initI18n, t } from './i18n/i18n.js';
import { followMidiLearn } from './midi/midi-learn.js';
import { initTouchMode } from './preferences/touch-mode.js';
import { AppShell } from './shell/app-shell.js';
import { DetachedShell } from './shell/detached-shell.js';
import { initDetachedSections, ownSection } from './shell/detached-sections.js';
import { initShowStore } from './show/show-store.js';
import { installBrowserCompat } from './remote/browser-compat.js';
import { connectRemote } from './remote/connection.js';
import { isRemote } from './transport/engine.js';

initTouchMode();
await initI18n();
if (isRemote()) {
    installBrowserCompat();
    await connectRemote();
}
await initShowStore();
await initDetachedSections();
document.title = t('app.name');
const section = ownSection();
(section === null ? new AppShell() : new DetachedShell(section)).mount(document.body);
followMidiLearn();
// The main window of the application measures the files of the playlist
if (!isRemote() && section === null) {
    followAudioLengths();
}

document.documentElement.dataset.ready = 'true';
