/**
 * stage.open method: the window of the 3D stage, on this computer only.
 */

import type { RequestRouter } from '../../core/transport/request-router';
import { requireDesktop } from '../../core/transport/require-desktop';
import { openStage } from '../window/stage-window';

/**
 * Registers the methods of the service.
 */
export function registerStageWindowService(router: RequestRouter): void {
    router.register('stage.open', (_params, context) => {
        requireDesktop(context);
        openStage();
        return undefined;
    });
}
