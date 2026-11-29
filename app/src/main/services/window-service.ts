/**
 * Methods of the desktop application windows: About window, confirmed
 * close, fullscreen of the window that asks, and the sections detached in
 * windows of their own, which open with the show and close with it. They
 * are not available to remote clients, because they would act on the
 * workstation.
 */

import { app, BrowserWindow, webContents } from 'electron';
import { isDetachableSection, type DetachableSection } from '../../shared/window/detached-sections';
import { EngineError } from '../../core/transport/engine-error';
import type { EventBus } from '../../core/transport/event-bus';
import { requireObject } from '../../core/transport/params';
import type { RequestContext, RequestRouter } from '../../core/transport/request-router';
import { requireDesktop } from '../../core/transport/require-desktop';
import * as aboutWindow from '../window/about-window';
import * as mainWindow from '../window/main-window';
import * as sectionWindows from '../window/section-windows';

/** The window of the page that asks, the main one when unknown */
function senderWindow(context: RequestContext): BrowserWindow | null {
    const id = context.client?.startsWith('ipc:') === true ? Number(context.client.slice('ipc:'.length)) : NaN;
    const contents = Number.isInteger(id) ? webContents.fromId(id) : undefined;
    return (contents === undefined ? null : BrowserWindow.fromWebContents(contents)) ?? mainWindow.current();
}

function requireSection(params: unknown): DetachableSection {
    const section = requireObject(params).section;
    if (!isDetachableSection(section)) {
        throw new EngineError('invalid-params', 'This section cannot be detached');
    }
    return section;
}

/**
 * Registers the methods of the service.
 */
export function registerWindowService(router: RequestRouter, bus: EventBus): void {
    const fullScreenChanged = (on: boolean): void => bus.emit('window.fullScreenChanged', { on });
    mainWindow.onFullScreen(fullScreenChanged);
    sectionWindows.onFullScreen(() => fullScreenChanged(false));
    sectionWindows.onChange((attached) => bus.emit('window.sectionsChanged', { detached: sectionWindows.detached(), attached }));
    // Quitting keeps the detached sections for the next time
    app.on('before-quit', () => sectionWindows.closeAll());

    // The detached sections live with the show: they close with it and open again with the next one
    let showOpen = false;
    bus.addSink((message) => {
        if (message.event !== 'show.changed') {
            return;
        }
        const open = (message.payload as { show: unknown }).show !== null;
        if (open && !showOpen) {
            sectionWindows.restore();
        } else if (!open && showOpen) {
            sectionWindows.closeAll();
        }
        showOpen = open;
    });

    router.register('window.isFullScreen', (_params, context) => {
        requireDesktop(context);
        return senderWindow(context)?.isFullScreen() === true;
    });

    router.register('window.toggleFullScreen', (_params, context) => {
        requireDesktop(context);
        const window = senderWindow(context);
        if (window === null) {
            return false;
        }
        const on = !window.isFullScreen();
        window.setFullScreen(on);
        return on;
    });

    router.register('window.getSections', (_params, context) => {
        requireDesktop(context);
        return { detached: sectionWindows.detached() };
    });

    router.register('window.detachSection', (params, context) => {
        requireDesktop(context);
        const section = requireSection(params);
        const input = requireObject(params);
        const at = Number.isFinite(input.x) && Number.isFinite(input.y) ? { x: input.x as number, y: input.y as number } : null;
        sectionWindows.detach(section, at);
        return undefined;
    });

    router.register('window.attachSection', (params, context) => {
        requireDesktop(context);
        sectionWindows.attach(requireSection(params));
        return undefined;
    });

    router.register('window.focusSection', (params, context) => {
        requireDesktop(context);
        sectionWindows.focus(requireSection(params));
        return undefined;
    });

    router.register('window.openAbout', (_params, context) => {
        requireDesktop(context);
        aboutWindow.open();
        return undefined;
    });

    router.register('app.confirmClose', (_params, context) => {
        requireDesktop(context);
        mainWindow.closeConfirmed();
        return undefined;
    });
}
