/**
 * Warnings about the outputs of a session. A node that lost its master is
 * told by a notice that stays while it tries to join it again. On the master, a node that went
 * away holding outputs is told by a notice that stays until its operator is
 * back, saying which outputs are free and who took them over. On a node, a
 * dialog tells the outputs it had that it could not take again, or that what
 * it took cannot be sent as it should. Opening a show after an unexpected
 * end, the master asks whether to wait for the nodes that had outputs.
 */

import { Dialog, Key, Label, createAlertCard, showToast, type AlertCard, type Unsubscribe } from '../../shared/framework/ts/index.js';
import type { OutputProblem } from '../../shared/session/replica.js';
import type { SessionState } from '../../shared/session/session.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { onOperatorChange, operatorState } from '../show/operator-store.js';
import { currentShow } from '../show/show-store.js';
import { engine } from '../transport/engine.js';
import { outputNames } from './output-names.js';

const cards = new Map<string, AlertCard>();
let latest: SessionState | null = null;
let dock: HTMLElement = document.body;

/** Node: the connection with the master is lost */
let own: AlertCard | null = null;

function connection(state: SessionState): void {
    if (state.role !== 'node' || !state.lost || state.ended) {
        own?.remove();
        own = null;
        return;
    }
    own ??= createAlertCard({ minimizeLabel: t('machineOutputs.minimize'), dock });
    own.update(
        t('session.lostTitle'),
        t(state.refused === null ? 'session.lostTrying' : state.refused === 'operator-busy' ? 'session.lostBusy' : 'session.lostPin')
    );
}

/** Machines going on by themselves already told */
const apart = new Set<string>();
let toldRestarted = false;
/** Show already asked about the outputs left to the nodes */
let asked = '';

/** After a restart of the master: the machines that go on with their own show */
function restarted(state: SessionState): void {
    for (const machine of state.machines) {
        if (machine.apart === true && !apart.has(machine.id)) {
            apart.add(machine.id);
            showToast(`apart ${machine.id}`, t('session.apartTitle', { name: machine.name }), t('session.apartMaster'));
        } else if (machine.apart !== true) {
            apart.delete(machine.id);
        }
    }
    if (state.role === 'node' && state.restarted && !state.lost && !toldRestarted) {
        showToast('restarted', t('session.restartedTitle'), t('session.restartedNode'));
    }
    toldRestarted = state.role === 'node' && state.restarted;
}

/** Master, show just opened: outputs the nodes had when the program ended unexpectedly */
async function held(state: SessionState): Promise<void> {
    const show = currentShow()?.id ?? '';
    if (state.role !== 'none') {
        // In the session the I/O section tells them
        asked = show;
        return;
    }
    if (state.free.length === 0 || show === '' || asked === show || operatorState().operator === null) {
        return;
    }
    asked = show;
    const names = await outputNames();
    const dialog = new Dialog({ title: t('machineOutputs.heldTitle') });
    dialog.append(
        new Label({ text: t('machineOutputs.heldText') }),
        ...state.free.map((key) => new Label({ text: names.get(key) ?? key, weight: 'medium' }))
    );
    const wait = new Key({ label: t('machineOutputs.heldWait'), state: 'active' });
    wait.onPress(() => dialog.close());
    const forget = new Key({ label: t('machineOutputs.heldForget') });
    forget.onPress(() => {
        dialog.close();
        void engine().request('hardware.forget').catch(showError);
    });
    dialog.addActions(forget, wait);
    dialog.onCancel(() => dialog.close());
    dialog.open();
}

async function follow(state: SessionState): Promise<void> {
    latest = state;
    connection(state);
    restarted(state);
    void held(state);
    const names = state.away.length === 0 ? new Map<string, string>() : await outputNames();
    // A newer state arrived while the names were read
    if (latest !== state) {
        return;
    }
    for (const [key, card] of cards) {
        if (!state.away.some((lost) => lost.operator === key)) {
            card.remove();
            cards.delete(key);
        }
    }
    for (const lost of state.away) {
        let card = cards.get(lost.operator);
        if (card === undefined) {
            card = createAlertCard({ minimizeLabel: t('machineOutputs.minimize'), dock });
            cards.set(lost.operator, card);
        }
        const lines = lost.outputs.map((key) => {
            const holder = state.outputs.find((item) => item.key === key);
            const name = names.get(key) ?? key;
            return holder === undefined
                ? t('machineOutputs.lostFree', { name })
                : t('machineOutputs.lostTaken', { name, operator: holder.operator, machine: holder.machine });
        });
        card.update(
            t('machineOutputs.lostTitle', { machine: lost.machine }),
            [t('machineOutputs.lostText', { operator: lost.operator }), ...lines].join('\n')
        );
    }
}

async function refused(keys: string[]): Promise<void> {
    const names = await outputNames();
    const dialog = new Dialog({ title: t('machineOutputs.refusedTitle') });
    dialog.append(
        new Label({ text: t('machineOutputs.refusedText') }),
        ...keys.map((key) => new Label({ text: names.get(key) ?? key, weight: 'medium' }))
    );
    const seen = new Key({ label: t('session.updateSeen'), state: 'active' });
    seen.onPress(() => dialog.close());
    dialog.addActions(seen);
    dialog.onCancel(() => dialog.close());
    dialog.open();
}

/** @param reducedDock - Where the keys of the reduced notices go */
/** Node: the universes taken cannot be sent as they should */
function problem(kind: OutputProblem, detail: string): void {
    const dialog = new Dialog({ title: t('machineOutputs.problemTitle') });
    dialog.append(
        new Label({ text: t(`machineOutputs.problems.${kind}` as 'machineOutputs.problems.off') }),
        ...(detail === '' ? [] : [new Label({ text: detail, tone: 'secondary', size: 'small' })])
    );
    const seen = new Key({ label: t('session.updateSeen'), state: 'active' });
    seen.onPress(() => dialog.close());
    dialog.addActions(seen);
    dialog.onCancel(() => dialog.close());
    dialog.open();
}

export function startOutputAlerts(reducedDock: HTMLElement): Unsubscribe {
    dock = reducedDock;
    const stop = [
        engine().on('session.changed', ({ state }) => void follow(state)),
        engine().on('session.outputsRefused', ({ keys }) => void refused(keys)),
        engine().on('session.outputProblem', (event) => problem(event.problem, event.detail))
    ];
    void engine().request('session.getState').then(follow).catch(() => undefined);
    // The question waits for an operator to have entered
    stop.push(onOperatorChange(() => {
        if (latest !== null) {
            void held(latest);
        }
    }));
    return () => stop.forEach((unsubscribe) => unsubscribe());
}
