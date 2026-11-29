/**
 * Windows of the detached sections: the interface page showing one working
 * section, beside the main window. Their place is remembered by the
 * computer while they are open; closing one by hand attaches its section
 * again and forgets it, while closing them all (show closed, application
 * quitting) keeps them for the next time.
 */

import { BrowserWindow, screen, type Rectangle } from 'electron';
import { SECTION_PARAMETER, type DetachableSection, type DetachedWindow } from '../../shared/window/detached-sections';
import { ICON_FILE, PRELOAD_FILE } from '../paths';
import * as appProtocol from '../protocol/app-protocol';
import { readSettings, updateSettings } from '../../core/settings/app-settings';
import * as mainWindow from './main-window';

const PAGE = 'renderer/index.html';
const DEFAULT_SIZE = { width: 1280, height: 800 };
/** Pause before the place of a moved or resized window is saved */
const SAVE_MS = 500;
/** A new window without a place opens this far from the corner of the main one */
const SHIFT = 48;

const windows = new Map<DetachableSection, BrowserWindow>();
const listeners: Array<(attached: DetachableSection | null) => void> = [];
const fullScreenListeners: Array<() => void> = [];
/** Windows closed together with the others: their sections stay remembered */
const keeping = new WeakSet<BrowserWindow>();
/** Main windows whose closing closes the section windows */
const followed = new WeakSet<BrowserWindow>();

/** Detached sections, in the order they were detached */
export function detached(): DetachableSection[] {
    return [...windows.keys()];
}

/** Registers a listener for the sections detached or attached again (that one is given) */
export function onChange(listener: (attached: DetachableSection | null) => void): void {
    listeners.push(listener);
}

/** Registers a listener for the fullscreen changes of the section windows */
export function onFullScreen(listener: () => void): void {
    fullScreenListeners.push(listener);
}

function changed(attached: DetachableSection | null): void {
    listeners.forEach((listener) => listener(attached));
}

function remember(section: DetachableSection, place: DetachedWindow | null): void {
    const all = { ...readSettings().detachedSections };
    if (place === null) {
        delete all[section];
    } else {
        all[section] = place;
    }
    updateSettings({ detachedSections: all });
}

/** A rectangle that shows at least a corner on one of the screens */
function onScreen(bounds: Rectangle): boolean {
    return screen.getAllDisplays().some(({ workArea }) => bounds.x < workArea.x + workArea.width - SHIFT && bounds.x + bounds.width > workArea.x + SHIFT
        && bounds.y >= workArea.y - SHIFT && bounds.y < workArea.y + workArea.height - SHIFT);
}

/** Where a window opens: its remembered place, the point asked, or near the main window */
function placeOf(remembered: DetachedWindow | undefined, at: { x: number; y: number } | null): Rectangle {
    const size = remembered === undefined ? DEFAULT_SIZE : { width: remembered.width, height: remembered.height };
    if (at !== null) {
        const asked = { x: Math.round(at.x), y: Math.round(at.y), ...size };
        if (onScreen(asked)) {
            return asked;
        }
    }
    if (remembered !== undefined && onScreen(remembered)) {
        return { x: remembered.x, y: remembered.y, ...size };
    }
    const main = mainWindow.current()?.getBounds();
    const area = (main === undefined ? screen.getPrimaryDisplay() : screen.getDisplayMatching(main)).workArea;
    const width = Math.min(size.width, area.width);
    const height = Math.min(size.height, area.height);
    return {
        x: Math.min(area.x + area.width - width, (main?.x ?? area.x) + SHIFT),
        y: Math.min(area.y + area.height - height, (main?.y ?? area.y) + SHIFT),
        width,
        height
    };
}

/**
 * Opens a section in a window of its own, or brings it to the front. The
 * main window leaves fullscreen, so the new window is seen.
 * @param at - Top left corner on the screen, for a tab dragged out of the main window
 */
export function detach(section: DetachableSection, at: { x: number; y: number } | null = null): void {
    const open = windows.get(section);
    if (open !== undefined) {
        focus(section);
        return;
    }
    const main = mainWindow.current();
    if (main?.isFullScreen() === true) {
        main.setFullScreen(false);
    }
    // They close with the main window, staying remembered
    if (main !== null && !followed.has(main)) {
        followed.add(main);
        main.once('closed', closeAll);
    }
    const remembered = readSettings().detachedSections[section];
    const place = placeOf(remembered, at);
    const fullScreen = remembered?.fullScreen === true && at === null;
    const window = new BrowserWindow({
        ...place,
        minWidth: 800,
        minHeight: 560,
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
    window.once('ready-to-show', () => {
        window.show();
        if (fullScreen) {
            window.setFullScreen(true);
        }
    });

    let timer: NodeJS.Timeout | null = null;
    const save = (): void => {
        if (timer !== null) {
            clearTimeout(timer);
        }
        timer = setTimeout(() => {
            timer = null;
            if (!window.isDestroyed() && windows.get(section) === window) {
                remember(section, { ...window.getNormalBounds(), fullScreen: window.isFullScreen() });
            }
        }, SAVE_MS);
    };
    window.on('moved', save);
    window.on('resized', save);
    for (const event of ['enter-full-screen', 'leave-full-screen'] as const) {
        window.on(event as 'enter-full-screen', () => {
            save();
            fullScreenListeners.forEach((listener) => listener());
        });
    }
    window.on('closed', () => {
        if (timer !== null) {
            clearTimeout(timer);
        }
        if (windows.get(section) === window) {
            windows.delete(section);
        }
        if (!keeping.has(window)) {
            remember(section, null);
            changed(section);
        }
    });

    const url = new URL(appProtocol.pageUrl(PAGE));
    url.searchParams.set(SECTION_PARAMETER, section);
    void window.loadURL(url.toString());
    windows.set(section, window);
    remember(section, { ...place, fullScreen });
    changed(null);
}

/** Closes the window of a section: the section goes back to the main window, which comes to the front */
export function attach(section: DetachableSection): void {
    windows.get(section)?.close();
    mainWindow.focus();
}

/** Brings the window of a detached section to the front */
export function focus(section: DetachableSection): void {
    const window = windows.get(section);
    if (window === undefined) {
        return;
    }
    if (window.isMinimized()) {
        window.restore();
    }
    window.focus();
}

/** Closes every section window, keeping them remembered for the next time */
export function closeAll(): void {
    if (windows.size === 0) {
        return;
    }
    const all = [...windows.values()];
    windows.clear();
    for (const window of all) {
        keeping.add(window);
        window.destroy();
    }
    changed(null);
}

/** Opens again the sections remembered as detached */
export function restore(): void {
    for (const section of Object.keys(readSettings().detachedSections) as DetachableSection[]) {
        if (!windows.has(section)) {
            detach(section);
        }
    }
}
