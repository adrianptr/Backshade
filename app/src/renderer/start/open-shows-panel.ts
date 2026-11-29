/**
 * Shows open on the core, on the start page: name, since when it is open,
 * how many clients are in it and its folder; one click enters it (the PIN
 * of an operator is then asked). The show of this window is marked.
 */

import { Label, ListItem, Panel, Stack, type Component } from '../../shared/framework/ts/index.js';
import type { OpenShowInfo } from '../../shared/transport/engine-api.js';
import { showError } from '../dialogs/show-error.js';
import { formatDateTime } from '../i18n/format-date.js';
import { t } from '../i18n/i18n.js';
import { enterShow } from '../show/show-commands.js';
import { currentShow, onShowChange } from '../show/show-store.js';
import { engine } from '../transport/engine.js';

export class OpenShowsPanel extends Panel {
    private rows: Component[] = [];
    private shows: OpenShowInfo[] = [];

    constructor() {
        super({ title: t('start.openShows'), classes: ['open-shows'] });

        this.track(engine().on('show.listChanged', ({ shows }) => this.show(shows)));
        this.track(onShowChange(() => this.show(this.shows)));
        void engine().request('show.list').then((shows) => this.show(shows)).catch(showError);
    }

    private show(shows: OpenShowInfo[]): void {
        this.shows = shows;
        this.rows.forEach((row) => row.destroy());
        this.rows = shows.length === 0
            ? [new Label({ text: t('start.noOpenShows'), tone: 'secondary' })]
            : shows.map((show) => this.row(show));
        this.append(...this.rows);
    }

    private row(show: OpenShowInfo): Component {
        const item = new ListItem({
            label: show.name,
            children: [new Stack({
                gap: 8,
                classes: ['open-shows__text'],
                children: [
                    new Label({ text: show.name, weight: 'medium' }),
                    new Label({ text: `${t('start.openedAt', { date: formatDateTime(show.openedAt) })}, ${t('start.clients', { count: show.clients })}`, tone: 'secondary', size: 'small' }),
                    new Label({ text: show.folder, tone: 'secondary', size: 'small' })
                ]
            })]
        });
        item.setSelected(currentShow()?.id === show.id);
        item.onPress(() => void enterShow(show.folder));
        return item;
    }
}
