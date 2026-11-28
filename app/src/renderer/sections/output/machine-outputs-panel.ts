/**
 * I/O section, in a session: which machine has each output of the show. A
 * node takes and leaves them; those nobody took are the master's, and an
 * output taken must be left before another machine takes it. Those of a node
 * that fell are driven by nobody until taken, or taken back by the master.
 */

import { Key, Label, Panel, Stack } from '../../../shared/framework/ts/index.js';
import type { SessionState } from '../../../shared/session/session.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { outputNames } from '../../session/output-names.js';
import { canEdit } from '../../show/edit-access.js';
import { engine } from '../../transport/engine.js';

export class MachineOutputsPanel extends Panel {
    private list = new Stack({ classes: ['output-table__list'] });
    private session: SessionState | null = null;
    private names = new Map<string, string>();

    constructor() {
        super({ title: t('machineOutputs.title'), classes: ['machine-outputs-panel'] });
        this.element.hidden = true;
        this.append(new Label({ text: t('machineOutputs.hint'), tone: 'secondary', size: 'small' }), this.list);
        this.track(engine().on('session.changed', ({ state }) => {
            this.session = state;
            this.render();
        }));
        this.track(engine().on('mixers.changed', () => void this.load()));
        this.track(engine().on('timeline.changed', () => void this.load()));
        void engine().request('session.getState').then((state) => {
            this.session = state;
            this.render();
        }).catch(showError);
    }

    /** Reads the outputs of the show again */
    async load(): Promise<void> {
        this.names = await outputNames();
        this.render();
    }

    private render(): void {
        const state = this.session;
        this.element.hidden = state === null || state.role === 'none';
        this.list.destroy();
        this.list = new Stack({ classes: ['output-table__list'] });
        this.append(this.list);
        if (state === null || state.role === 'none') {
            return;
        }
        for (const [key, name] of this.names) {
            this.list.append(this.row(state, key, name));
        }
    }

    private row(state: SessionState, key: string, name: string): Stack {
        const holder = state.outputs.find((item) => item.key === key);
        const own = state.role === 'node' && holder !== undefined && holder.operator === state.operator?.name;
        const lost = holder === undefined && state.free.includes(key);
        const place = holder !== undefined
            ? own ? t('machineOutputs.here') : t('machineOutputs.heldBy', { operator: holder.operator, machine: holder.machine })
            : lost ? t('machineOutputs.free') : t('machineOutputs.master');
        const cells = [
            new Label({ text: name, size: 'small' }),
            new Label({ text: place, size: 'small', tone: holder === undefined && !lost ? 'secondary' : 'accent' })
        ];
        const row = new Stack({ direction: 'row', classes: ['output-table__row', 'machine-table__row'], children: cells });
        if (state.role === 'node' && !state.lost && (holder === undefined || own) && canEdit('output')) {
            const press = new Key({ label: t(own ? 'machineOutputs.leave' : 'machineOutputs.take'), ...(own ? { state: 'active' as const } : {}) });
            press.onPress(() => void engine().request('hardware.take', { key, take: !own }).catch(showError));
            row.append(press);
        } else if (state.role === 'master' && lost && canEdit('output')) {
            const press = new Key({ label: t('machineOutputs.reclaim') });
            press.onPress(() => void engine().request('hardware.reclaim', { key }).catch(showError));
            row.append(press);
        }
        return row;
    }
}
