/**
 * Indicator of the top bar: shown while this client is linked to a
 * Direction (decided by the human on 2026-11-29), with its name. The same
 * for the window of the application and for remote clients.
 */

import { Label } from '../../shared/framework/ts/index.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

export class DirectionIndicator extends Label {
    constructor() {
        super({ text: '', size: 'small', tone: 'secondary' });
        this.element.classList.add('top-bar__direction');
        this.element.hidden = true;
        this.track(engine().on('direction.linkChanged', ({ direction }) => this.show(direction?.name ?? null)));
        void engine().request('direction.getLink').then((link) => this.show(link?.name ?? null)).catch(() => undefined);
    }

    private show(name: string | null): void {
        this.element.hidden = name === null;
        this.setText(name === null ? '' : t('direction.linked', { name }));
    }
}
