/**
 * Start page, like the Studio One Start page: actions, open show and this
 * computer on the left, the shows open on the core on the right.
 */

import { Stack } from '../../shared/framework/ts/index.js';
import { showError } from '../dialogs/show-error.js';
import { engine } from '../transport/engine.js';
import { CurrentShowPanel } from './current-show-panel.js';
import { InstancePanel } from './instance-panel.js';
import { OpenShowsPanel } from './open-shows-panel.js';
import { SessionPanel } from './session-panel.js';
import { StartActionsPanel } from './start-actions-panel.js';

export class StartPage extends Stack {
    constructor() {
        super({ direction: 'row', gap: 12, align: 'start', classes: ['start-page'] });

        const actions = new StartActionsPanel();
        const shows = new OpenShowsPanel();
        this.append(
            new Stack({ gap: 12, classes: ['start-page__side'], children: [actions, new CurrentShowPanel(), new SessionPanel(), new InstancePanel()] }),
            shows
        );
        // A node works on the show of the master: it opens none of its own
        const mirror = (on: boolean): void => {
            actions.element.hidden = on;
            shows.element.hidden = on;
        };
        this.track(engine().on('session.changed', ({ state }) => mirror(state.role === 'node')));
        void engine().request('session.getState').then((state) => mirror(state.role === 'node')).catch(showError);
    }
}
