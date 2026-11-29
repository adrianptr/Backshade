/**
 * Entry point of the core alone: the engine of the shows on Node.js,
 * without windows, reached by the clients through its web server. It runs
 * until it is stopped (Ctrl+C, or the service of the system).
 *
 * Options: --data <folder> for the data of the core, --resources <folder>
 * for the bundled resources (by default those of its package).
 */

// The environment is set before any other module of the core loads
import './platform/node-environment';
import { createEngine } from './engine/engine';
import { ensureUserDirectory } from './locales/locale-registry';
import { environment } from './platform/environment';
import { registerRemoteService } from './services/remote-service';
import { machineIdentity } from './session/machine';

ensureUserDirectory();
const engine = createEngine(() => machineIdentity().name);
const server = registerRemoteService(engine.router, engine.bus, engine.operators, engine.uploads, null, () => engine.session.summary()?.name ?? null);
console.log(`${environment().name} core ${environment().version}, data in ${environment().dataDir}`);

let stopping = false;
const stop = (): void => {
    if (stopping) {
        return;
    }
    stopping = true;
    server.stop();
    engine.stop();
    process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
