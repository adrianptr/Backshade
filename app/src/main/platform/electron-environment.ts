/**
 * Environment of the core inside the Electron application. Imported first
 * by the entry point, so it is set before the core modules load.
 */

import { app } from 'electron';
import { setEnvironment } from '../../core/platform/environment';

setEnvironment({
    name: app.getName(),
    version: app.getVersion(),
    dataDir: app.getPath('userData'),
    documentsDir: app.getPath('documents'),
    resourcesDir: app.getAppPath()
});
