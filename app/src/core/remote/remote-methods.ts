/**
 * What a remote client cannot do: act on the windows of the computer.
 * Everything else is allowed, with the operator the client entered with.
 */

import type { EngineEvent, EngineMethod } from '../../shared/transport/engine-api';

export const LOCAL_ONLY_METHODS: ReadonlySet<EngineMethod> = new Set<EngineMethod>([
    'app.confirmClose',
    'window.openAbout',
    'window.isFullScreen',
    'window.toggleFullScreen',
    'window.getSections',
    'window.detachSection',
    'window.attachSection',
    'window.focusSection',
    'remoteView.open',
    'remoteView.close',
    'stage.open'
]);

/** Events meant only for the windows of the computer */
export const LOCAL_ONLY_EVENTS: ReadonlySet<EngineEvent> = new Set<EngineEvent>(['app.closeRequested', 'window.fullScreenChanged', 'window.sectionsChanged']);
