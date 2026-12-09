/**
 * Indicator of the top bar: shown while this client is linked to a
 * Direction (decided by the human on 2026-11-29), with its name. The same
 * for the window of the application and for remote clients. When the link
 * is lost (25.4, decided on 2026-12-09) it says so, with the name of the
 * Direction, until the Direction comes back or the project changes; on a
 * Direction it says which directed client was lost. A short wait before
 * the notice spares the brief links that end by themselves, such as the one
 * made to associate a client.
 */

import { Label } from '../../shared/framework/ts/index.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

/** Time a link must stay lost before it is told, in milliseconds */
const GRACE_MS = 3000;

export class DirectionIndicator extends Label {
    private timer: number | null = null;
    /** Directed client lost, to tell when it is back */
    private lostClient: string | null = null;

    constructor() {
        super({ text: '', size: 'small', tone: 'secondary' });
        this.element.classList.add('top-bar__direction');
        this.element.hidden = true;
        this.track(engine().on('direction.linkChanged', ({ direction, lost }) => {
            if (direction !== null) {
                this.show(t('direction.linked', { name: direction.name }), false);
            } else if (lost !== undefined) {
                this.later(t('direction.lost', { name: lost }));
            } else {
                this.show('', false);
            }
        }));
        this.track(engine().on('direction.clientLost', ({ id, name }) => {
            this.lostClient = id;
            this.later(t('direction.clientLost', { name }));
        }));
        this.track(engine().on('direction.clientsChanged', () => {
            if (this.lostClient !== null) {
                void engine().request('direction.getClients').then((list) => {
                    if (list.projects.find((item) => item.id === this.lostClient)?.state === 'linked') {
                        this.lostClient = null;
                        this.show('', false);
                    }
                }).catch(() => undefined);
            }
        }));
        void engine().request('direction.getLink').then((link) => this.show(link === null ? '' : t('direction.linked', { name: link.name }), false)).catch(() => undefined);
    }

    /** Tells it after the grace time, unless the link comes back before */
    private later(text: string): void {
        this.cancel();
        this.timer = window.setTimeout(() => {
            this.timer = null;
            this.show(text, true);
        }, GRACE_MS);
    }

    private cancel(): void {
        if (this.timer !== null) {
            window.clearTimeout(this.timer);
            this.timer = null;
        }
    }

    private show(text: string, alert: boolean): void {
        this.cancel();
        this.element.hidden = text === '';
        this.element.classList.toggle('label--accent', alert);
        this.element.classList.toggle('label--secondary', !alert);
        this.setText(text);
    }
}
