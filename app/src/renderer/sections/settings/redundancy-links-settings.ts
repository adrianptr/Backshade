/**
 * Redundancies panel of the project settings: the redundancies linked to
 * this project (a client or a Direction), in the order they take over. It
 * follows the event of the engine, and it is hidden in a project that is a
 * redundancy itself.
 */

import { Label, Panel, Stack } from '../../../shared/framework/ts/index.js';
import type { RedundancyLinkInfo } from '../../../shared/redundancy/redundancy.js';
import { t } from '../../i18n/i18n.js';
import { showCovers } from '../../show/operator-store.js';
import { onShowChange } from '../../show/show-store.js';
import { engine } from '../../transport/engine.js';

export class RedundancyLinksSettings extends Panel {
    private readonly list = new Stack({ gap: 4 });

    constructor() {
        super({ title: t('redundancy.links.title') });
        this.append(new Label({ text: t('redundancy.links.hint'), tone: 'secondary', size: 'small' }), this.list);
        const follow = (): void => {
            this.element.hidden = showCovers('redundancy');
        };
        this.track(onShowChange(follow));
        follow();
        this.track(engine().on('redundancy.linksChanged', ({ links }) => this.show(links)));
        void engine().request('redundancy.getLinks').then((links) => this.show(links)).catch(() => undefined);
    }

    private show(links: RedundancyLinkInfo[]): void {
        this.list.element.replaceChildren();
        if (links.length === 0) {
            this.list.append(new Label({ text: t('redundancy.links.none'), tone: 'secondary', size: 'small' }));
            return;
        }
        for (const link of links) {
            this.list.append(new Label({ text: t('redundancy.links.place', { rank: link.rank, name: link.name, address: link.address.replace(/^::ffff:/, '') }) }));
        }
    }
}
