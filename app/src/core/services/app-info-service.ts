/**
 * app.getInfo method: name, version, license and component versions.
 */

import { environment } from '../platform/environment';
import type { AppInfo } from '../../shared/transport/engine-api';
import type { RequestRouter } from '../transport/request-router';

const LICENSE = 'GPL-3.0';

/**
 * Collects the information about the application.
 */
function readAppInfo(): AppInfo {
    return {
        name: environment().name,
        version: environment().version,
        license: LICENSE,
        // Empty without Electron (a headless engine runs on Node.js only)
        electron: process.versions.electron ?? '',
        chrome: process.versions.chrome ?? '',
        node: process.versions.node,
        platform: process.platform,
        arch: process.arch
    };
}

/**
 * Registers the methods of the service.
 */
export function registerAppInfoService(router: RequestRouter): void {
    router.register('app.getInfo', () => readAppInfo());
}
