/**
 * Paths of the Electron application: preload scripts and icon, computed
 * from the root folder of the app (the one containing package.json), so
 * they do not depend on the location of the compiled files.
 */

import path from 'node:path';
import { app } from 'electron';

const appRoot = app.getAppPath();

/** Compiled preload script */
export const PRELOAD_FILE = path.join(appRoot, 'dist', 'node', 'preload', 'preload.js');

/** Compiled preload script of the playback window */
export const PLAYBACK_PRELOAD_FILE = path.join(appRoot, 'dist', 'node', 'preload', 'playback-preload.js');

/** Compiled preload script of the video output windows */
export const VIDEO_OUTPUT_PRELOAD_FILE = path.join(appRoot, 'dist', 'node', 'preload', 'video-output-preload.js');

/** Window icon */
export const ICON_FILE = path.join(appRoot, 'build', 'icon.png');
