/**
 * Multiview key of the top bar: opens the multiview window of the video
 * surfaces. Shown in the application (a remote client cannot open windows of
 * the computer), for a project with the Video context and an operator who
 * sees the video section.
 */

import { Key } from '../../shared/framework/ts/index.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { accessTo, onOperatorChange, showCovers } from '../show/operator-store.js';
import { currentShow, onShowChange } from '../show/show-store.js';
import { engine, isRemote } from '../transport/engine.js';

export class MultiviewKey extends Key {
    constructor() {
        super({ label: t('multiview.open'), icon: 'grid-3x2', iconOnly: true });
        this.onPress(() => void engine().request('multiview.open').catch(showError));
        this.track(onShowChange(() => this.visibility()));
        this.track(onOperatorChange(() => this.visibility()));
        this.visibility();
    }

    private visibility(): void {
        this.element.hidden = isRemote() || currentShow() === null || (!showCovers('video') && !showCovers('gobo')) || (accessTo('video') === 'hidden' && accessTo('gobo') === 'hidden');
    }
}
