/**
 * Machines of a session, seen by the master: operator, latency and clock
 * difference, outputs taken and whether the machine is ready to drive them;
 * below, the machines gone that had outputs. A node going on by itself after
 * the master was started again can be aligned. Kept up to date while open.
 */

import { Dialog, Key, Label, Stack } from '../../shared/framework/ts/index.js';
import { SLOW_LATENCY, type SessionMachine, type SessionState } from '../../shared/session/session.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';
import { outputNames } from './output-names.js';

function machineBlock(state: SessionState, machine: SessionMachine, names: Map<string, string>): Stack {
    const outputs = state.outputs.filter((item) => !machine.master && item.operator === machine.operator).map((item) => names.get(item.key) ?? item.key);
    const slow = (machine.latency ?? 0) > SLOW_LATENCY;
    const network = machine.master ? null : machine.latency === undefined
        ? t('session.monitorMeasuring')
        : t('session.clock', { latency: machine.latency, offset: machine.offset ?? 0 });
    const status = machine.master ? null : t(machine.replica === 'ready' ? 'session.monitorReady' : machine.replica === 'wanted' ? 'session.monitorPreparing' : 'session.monitorIdle');
    return new Stack({ gap: 4, children: [
        new Label({ text: t(machine.master ? 'session.masterLine' : 'session.nodeLine', { name: machine.name, operator: machine.operator ?? t('session.nobody') }), weight: 'medium' }),
        ...(status === null ? [] : [new Label({ text: status, size: 'small' })]),
        ...(machine.apart === true ? [new Label({ text: t('session.apart'), size: 'small', tone: 'accent' }), alignKey(machine)] : []),
        ...(network === null ? [] : [new Label({ text: network, size: 'small', tone: slow ? 'accent' : 'secondary' })]),
        ...(slow ? [new Label({ text: t('session.slow'), size: 'small', tone: 'accent' })] : []),
        ...(outputs.length === 0 ? [] : [new Label({ text: t('session.monitorOutputs', { outputs: outputs.join(', ') }), size: 'small', tone: 'secondary' })])
    ] });
}

function alignKey(machine: SessionMachine): Key {
    const key = new Key({ label: t('session.align') });
    key.onPress(() => void engine().request('hardware.align', { machine: machine.id }).catch(showError));
    return key;
}

export function openMachinesDialog(): void {
    const dialog = new Dialog({ title: t('session.monitorTitle'), size: 'wide' });
    let content = new Stack({ gap: 16 });
    dialog.append(content);
    let names = new Map<string, string>();
    const show = (state: SessionState): void => {
        const next = new Stack({ gap: 16, children: [
            ...state.machines.map((machine) => machineBlock(state, machine, names)),
            ...state.away.map((lost) => new Stack({ gap: 4, children: [
                new Label({ text: t('session.monitorAway', { name: lost.machine, operator: lost.operator }), weight: 'medium', tone: 'accent' }),
                new Label({ text: t('session.monitorOutputs', { outputs: lost.outputs.map((key) => names.get(key) ?? key).join(', ') }), size: 'small', tone: 'secondary' })
            ] }))
        ] });
        content.element.replaceWith(next.element);
        content.destroy();
        content = next;
    };
    const stop = engine().on('session.changed', ({ state }) => show(state));
    void Promise.all([outputNames(), engine().request('session.getState')]).then(([read, state]) => {
        names = read;
        show(state);
    });
    const close = (): void => {
        stop();
        content.destroy();
        dialog.close();
    };
    const done = new Key({ label: t('common.close'), state: 'active' });
    done.onPress(close);
    dialog.addActions(done);
    dialog.onCancel(close);
    dialog.open();
}
