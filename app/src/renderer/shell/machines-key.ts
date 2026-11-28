/**
 * Key of the top bar of the master of a session: how many machines are in it,
 * armed while one that had outputs is gone or goes on by itself. Pressing it shows every machine
 * with its operator, network, outputs and state.
 */

import { Key } from '../../shared/framework/ts/index.js';
import type { SessionState } from '../../shared/session/session.js';
import { t } from '../i18n/i18n.js';
import { openMachinesDialog } from '../session/machines-dialog.js';
import { engine } from '../transport/engine.js';

export class MachinesKey extends Key {
    constructor() {
        super({ label: '', icon: 'activity' });
        this.element.classList.add('machines-key');
        this.element.hidden = true;
        this.onPress(() => openMachinesDialog());
        this.track(engine().on('session.changed', ({ state }) => this.render(state)));
        void engine().request('session.getState').then((state) => this.render(state)).catch(() => undefined);
    }

    private render(state: SessionState): void {
        this.element.hidden = state.role !== 'master';
        this.setLabel(String(state.machines.length));
        this.setArmed(state.away.length > 0 || state.machines.some((machine) => machine.apart === true));
        const name = t('session.monitorKey', { count: state.machines.length });
        this.element.setAttribute('aria-label', name);
        this.element.title = name;
    }
}
