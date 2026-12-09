/**
 * Engine startup in the Electron application: the engine of the project,
 * with the windows of this computer, the IPC transport and the web server
 * of the remote clients.
 */

import { app } from 'electron';
import { createEngine } from '../../core/engine/engine';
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
import { attachIpcTransport } from '../transport/ipc-transport';

/**
 * Starts the engine. To be called once, after app.whenReady().
 */
export function startEngine(): void {
    const engine = createEngine(() => machineIdentity().name);
    const { router, bus, session } = engine;

    registerWindowService(router, bus);
    registerStageWindowService(router);
    registerMultiviewWindowService(router);
    registerRemoteViewService(router);
    startCloseGuard(bus, session);
    attachIpcTransport(router, bus);
    const remoteAccess = registerRemoteService(router, bus, session, engine.uploads);
    const direction = registerDirectionService(router, bus, session, remoteAccess.search, () => machineIdentity().name);

    const redundancy = registerRedundancyService(router, bus, session, remoteAccess.search, () => machineIdentity().name);
    engine.live.timeline.setRemote(direction.sink);
    remoteAccess.setDirecting(direction.directing);
    remoteAccess.redundancies.setLive(() => collectLive(engine.live, sessionTime()));

    // At quit the recovery copy stays only if there are unsaved changes
    app.on('before-quit', () => {
        direction.stop();
        redundancy.stop();
        remoteAccess.stop();
        engine.stop();
    });
}
