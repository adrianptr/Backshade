/**
 * multiview.open method: the multiview window, on this computer only.
 */

import type { RequestRouter } from '../../core/transport/request-router';
import { requireDesktop } from '../../core/transport/require-desktop';
import { openMultiview } from '../window/multiview-window';

/**
 * Registers the methods of the service.
 */
export function registerMultiviewWindowService(router: RequestRouter): void {
    router.register('multiview.open', (_params, context) => {
        requireDesktop(context);
        openMultiview();
        return undefined;
    });
}
