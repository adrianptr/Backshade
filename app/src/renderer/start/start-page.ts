/**
 * Start page, like the Studio One Start page: actions and this computer on
 * the left, the open show on the right.
 */

import { Stack } from '../../shared/framework/ts/index.js';
import { CurrentShowPanel } from './current-show-panel.js';
import { InstancePanel } from './instance-panel.js';
import { StartActionsPanel } from './start-actions-panel.js';

export class StartPage extends Stack {
    constructor() {
        super({ direction: 'row', gap: 12, align: 'start', classes: ['start-page'] });
        this.append(
            new Stack({ gap: 12, classes: ['start-page__side'], children: [new StartActionsPanel(), new InstancePanel()] }),
            new CurrentShowPanel()
        );
    }
}
