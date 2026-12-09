/**
 * Entry of the multiview window.
 */

import { Label } from '../../shared/framework/ts/index.js';
import { initI18n, t } from '../i18n/i18n.js';
import { initTouchMode } from '../preferences/touch-mode.js';
import { followOperators } from '../show/operator-store.js';
import { initShowStore } from '../show/show-store.js';
import { isRemote } from '../transport/engine.js';
import { MultiviewPage } from './multiview-page.js';

initTouchMode();
await initI18n();
document.title = `${t('multiview.title')} - ${t('app.name')}`;
await initShowStore();
followOperators();
// The window belongs to the computer of the application, never to devices connected to it
if (isRemote()) {
    new Label({ text: t('multiview.notRemote'), tone: 'secondary' }).mount(document.body);
} else {
    new MultiviewPage().mount(document.body);
}

document.documentElement.dataset.ready = 'true';
