/**
 * Multiview window (23.6): the program of every surface, opened on request from the top bar,
 * on the screen and at the size the operator chooses, also fullscreen. Single
 * instance; it closes with the main window.
 */

import { BrowserWindow } from 'electron';
import { ICON_FILE, PRELOAD_FILE } from '../paths';
import * as appProtocol from '../protocol/app-protocol';
import * as mainWindow from './main-window';

const PAGE = 'renderer/multiview.html';

let instance: BrowserWindow | null = null;

/** Opens the multiview window, or brings it to the front */
export function openMultiview(): void {
    if (instance !== null) {
        if (instance.isMinimized()) {
            instance.restore();
        }
        instance.focus();
        return;
    }
    const window = new BrowserWindow({
        width: 1024,
        height: 640,
        minWidth: 320,
        minHeight: 240,
        show: false,
        backgroundColor: mainWindow.SURFACE_COLOR,
        icon: ICON_FILE,
        title: 'Backshade',
        autoHideMenuBar: true,
        webPreferences: {
            preload: PRELOAD_FILE,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    });
    window.once('ready-to-show', () => window.show());
    const closeWithMain = (): void => window.close();
    const main = mainWindow.current();
    main?.once('closed', closeWithMain);
    window.on('closed', () => {
        instance = null;
        main?.off('closed', closeWithMain);
    });
    void window.loadURL(appProtocol.pageUrl(PAGE));
    instance = window;
}
