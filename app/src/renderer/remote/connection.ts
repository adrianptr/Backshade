/**
 * Connection of a remote client: open the WebSocket and, when it ends (Wi-Fi
 * lost, application closed), tell it and reload the page as soon as the
 * computer answers again, so every section reads its state anew. With no
 * show open the client then waits its turn to use the computer.
 */

import { Dialog, Label } from '../../shared/framework/ts/index.js';
import { t } from '../i18n/i18n.js';
import { engine, useChannel } from '../transport/engine.js';
import { createWebSocketChannel } from '../transport/websocket-channel.js';
import { claimComputer } from './busy-screen.js';

const RETRY_MS = 2000;

/** The computer answers */
async function reachable(): Promise<boolean> {
    try {
        return (await fetch('/api/status', { cache: 'no-store' })).ok;
    } catch {
        return false;
    }
}

/** Opens the socket; null when it closes before opening */
function openSocket(): Promise<WebSocket | null> {
    return new Promise((resolve) => {
        const socket = new WebSocket(`ws://${window.location.host}/api/socket`);
        socket.addEventListener('open', () => resolve(socket), { once: true });
        socket.addEventListener('close', () => resolve(null), { once: true });
    });
}

/** Tells the connection ended and reloads when the computer answers again */
function reconnect(): void {
    const dialog = new Dialog({ title: t('remote.title') });
    dialog.append(new Label({ text: t('remote.connectionLost') }));
    dialog.open();
    const timer = window.setInterval(() => void reachable().then((up) => {
        if (up) {
            window.clearInterval(timer);
            window.location.reload();
        }
    }), RETRY_MS);
}

/**
 * Connects the remote client and sets the channel of the engine; resolves
 * once connected and allowed to use the computer.
 */
export async function connectRemote(): Promise<void> {
    for (;;) {
        const socket = await reachable() ? await openSocket() : null;
        if (socket !== null) {
            useChannel(createWebSocketChannel(socket));
            socket.addEventListener('close', () => reconnect());
            await claimComputer();
            // A show closed leaves the computer to one remote client at a time again
            engine().on('show.changed', ({ show }) => {
                if (show === null) {
                    void claimComputer();
                }
            });
            return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
    }
}
