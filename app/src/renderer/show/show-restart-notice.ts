/**
 * Notice of a show started again by the core after its thread stopped: the
 * unsaved changes and what was going on came back.
 */

import { showToast } from '../../shared/framework/ts/index.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

/** Starts telling the restarts of the show; called once by the interface */
export function followShowRestarts(): void {
    engine().on('show.restarted', () => showToast('show-restarted', t('start.restartedTitle'), t('start.restartedText')));
}
