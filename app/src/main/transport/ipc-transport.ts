/**
 * IPC transport for the Electron windows: receives the requests from the preload
 * and sends the events to all pages of the internal interface.
 * Accepts only messages from pages served by the app:// protocol.
 */

import { ipcMain, webContents, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { EVENT_CHANNEL, REQUEST_CHANNEL } from '../../shared/transport/ipc-channels';
import type { ResponseMessage } from '../../shared/transport/protocol';
import * as appProtocol from '../protocol/app-protocol';
import type { EventBus } from '../../core/transport/event-bus';
import type { RequestRouter } from '../../core/transport/request-router';

/**
 * Tells whether the request comes from a page of the internal interface.
 */
function isTrustedSender(event: IpcMainInvokeEvent): boolean {
    return event.senderFrame !== null && appProtocol.isInternalUrl(event.senderFrame.url);
}

/**
 * Connects the IPC transport to the request router and to the event bus.
 */
export function attachIpcTransport(router: RequestRouter, bus: EventBus): () => void {
    // Every page is a client of its own: what it holds is released when it closes or loads again
    const followed = new Set<number>();
    const clientOf = (contents: WebContents): string => {
        const client = `ipc:${contents.id}`;
        if (!followed.has(contents.id)) {
            followed.add(contents.id);
            const navigation = (details: { isMainFrame: boolean; isSameDocument: boolean }): void => {
                if (details.isMainFrame && !details.isSameDocument) {
                    gone();
                }
            };
            const gone = (): void => {
                contents.off('did-start-navigation', navigation);
                contents.off('render-process-gone', gone);
                if (!contents.isDestroyed()) {
                    contents.off('destroyed', gone);
                }
                if (followed.delete(contents.id)) {
                    router.clientGone(client);
                }
            };
            contents.once('destroyed', gone);
            contents.on('render-process-gone', gone);
            contents.on('did-start-navigation', navigation);
        }
        return client;
    };

    ipcMain.handle(REQUEST_CHANNEL, (event, message: unknown): Promise<ResponseMessage> | ResponseMessage => {
        if (!isTrustedSender(event)) {
            return { type: 'response', id: -1, ok: false, error: { code: 'forbidden', message: 'Origin not allowed' } };
        }
        return router.handle(message, { transport: 'ipc', client: clientOf(event.sender) });
    });

    const removeSink = bus.addSink((message) => {
        for (const contents of webContents.getAllWebContents()) {
            if (!contents.isDestroyed() && appProtocol.isInternalUrl(contents.getURL())) {
                contents.send(EVENT_CHANNEL, message);
            }
        }
    });

    return () => {
        ipcMain.removeHandler(REQUEST_CHANNEL);
        removeSink();
    };
}
