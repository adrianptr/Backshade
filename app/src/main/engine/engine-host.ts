/**
 * Engine startup in the Electron application: the engine of the project,
 * with the windows of this computer, the IPC transport and the web server
 * of the remote clients. When a redundancy takes over (26.3.2) the engine
 * of the machine is replaced by the standby one, which already has the
 * project and its live state: everything that is bound to an engine is
 * bound again to the new one.
 */

import { app, webContents } from 'electron';
import { createEngine, type EngineParts } from '../../core/engine/engine';
import { machineIdentity } from '../../core/network/machine';
import { registerDirectionService } from '../../core/services/direction-service';
import { collectLive } from '../../core/live/live-parts';
import { sessionTime } from '../../core/network/clock';
import { registerRedundancyService } from '../../core/services/redundancy-service';
import { registerRemoteService } from '../../core/services/remote-service';
import { startCloseGuard } from '../services/close-guard-service';
import { registerRemoteViewService } from '../services/remote-view-service';
import { registerMultiviewWindowService } from '../services/multiview-window-service';
import { registerStageWindowService } from '../services/stage-window-service';
import { registerWindowService } from '../services/window-service';
import * as appProtocol from '../protocol/app-protocol';
import { attachIpcTransport } from '../transport/ipc-transport';

/** What is bound to an engine, to be released when the engine is replaced */
interface Bound {
    engine: EngineParts;
    stop: () => void;
}

/**
 * Binds an engine to the windows, the IPC transport and the network of this computer.
 * @param takeOver - Called when the redundancy in this engine takes over from its client
 */
function bind(engine: EngineParts, takeOver: (standby: EngineParts) => void): Bound {
    const { router, bus, session } = engine;

    registerWindowService(router, bus);
    registerStageWindowService(router);
    registerMultiviewWindowService(router);
    registerRemoteViewService(router);
    startCloseGuard(bus, session);
    const detachIpc = attachIpcTransport(router, bus);
    const remoteAccess = registerRemoteService(router, bus, session, engine.uploads);
    const direction = registerDirectionService(router, bus, session, remoteAccess.search, () => machineIdentity().name);

    const redundancy = registerRedundancyService(router, bus, session, remoteAccess.search, () => machineIdentity().name);
    redundancy.onTakeover(takeOver);
    engine.live.timeline.setRemote(direction.sink);
    remoteAccess.setDirecting(direction.directing);
    remoteAccess.redundancies.setPins(direction.pins);
    remoteAccess.redundancies.setLive(() => collectLive(engine.live, sessionTime()));

    return {
        engine,
        stop: () => {
            detachIpc();
            direction.stop();
            redundancy.stop();
            remoteAccess.stop();
        }
    };
}

/** The pages load again, as when a project is opened: they ask the new engine for everything */
function reloadPages(): void {
    for (const contents of webContents.getAllWebContents()) {
        if (!contents.isDestroyed() && appProtocol.isInternalUrl(contents.getURL())) {
            contents.reload();
        }
    }
}

/**
 * Starts the engine. To be called once, after app.whenReady().
 */
export function startEngine(): void {
    let bound: Bound;
    const takeOver = (standby: EngineParts): void => {
        // The machine lets go of what the new engine needs (web server port, USB interfaces, sound) before it takes it
        bound.stop();
        bound.engine.stop();
        standby.wake();
        bound = bind(standby, takeOver);
        reloadPages();
    };
    bound = bind(createEngine(() => machineIdentity().name), takeOver);

    // At quit the recovery copy stays only if there are unsaved changes
    app.on('before-quit', () => {
        bound.stop();
        bound.engine.stop();
    });
}
