/**
 * Engine startup in the Electron application: the engine of the core,
 * with the windows of this computer, the IPC transport, the sessions with
 * other machines and the web server of the remote control.
 */

import { app } from 'electron';
import { createEngine } from '../../core/engine/engine';
import { registerRemoteService } from '../../core/services/remote-service';
import { machineIdentity } from '../../core/session/machine';
import type { SessionMaster } from '../../core/session/session-master';
import { startCloseGuard } from '../services/close-guard-service';
import { registerRemoteViewService } from '../services/remote-view-service';
import { registerSessionService } from '../services/session-service';
import { registerStageWindowService } from '../services/stage-window-service';
import { registerWindowService } from '../services/window-service';
import { attachIpcTransport } from '../transport/ipc-transport';

/**
 * Starts the engine. To be called once, after app.whenReady().
 */
export function startEngine(): void {
    let master: SessionMaster | null = null;
    const engine = createEngine((context) => context.node === undefined || master === null ? machineIdentity().name : master.machineName(context.node));
    const { router, bus, session } = engine;

    registerWindowService(router, bus);
    registerStageWindowService(router);
    registerRemoteViewService(router);
    startCloseGuard(bus, session);
    attachIpcTransport(router, bus);
    const sessions = registerSessionService(router, bus, session, engine.operators, engine.output, { playback: engine.playback, mixers: engine.mixers }, engine.live);
    master = sessions.master;
    const remoteAccess = registerRemoteService(router, bus, engine.operators, engine.uploads, sessions.master, () => session.summary()?.name ?? null);

    // At quit the recovery copy stays only if there are unsaved changes
    app.on('before-quit', () => {
        sessions.stop();
        remoteAccess.stop();
        engine.stop();
    });
}
