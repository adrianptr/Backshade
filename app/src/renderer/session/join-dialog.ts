/**
 * "Join a session": the sessions found on the network, or an address typed,
 * then the PIN of an operator of that show.
 */

import { Dialog, Key, Label, ListItem, Stack, TextField, type Component } from '../../shared/framework/ts/index.js';
import type { DiscoveredInstance } from '../../shared/remote/instance.js';
import { PinPad } from '../dialogs/pin-pad.js';
import { errorMessage, showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

// Port of the web server when only the address is typed
const DEFAULT_PORT = 4747;

function typedInstance(value: string): DiscoveredInstance | null {
    const match = /^\s*(?:http:\/\/)?([^\s/:]+)(?::(\d{1,5}))?\/?\s*$/i.exec(value);
    return match === null ? null : { name: match[1], address: match[1], port: match[2] === undefined ? DEFAULT_PORT : Number(match[2]) };
}

function askPin(instance: DiscoveredInstance): void {
    const dialog = new Dialog({ title: t('session.joinTitle', { name: instance.session ?? instance.name }) });
    dialog.element.classList.add('pin-dialog');
    const pad = new PinPad(t('session.pinHint'), dialog.element);
    const choices = new Stack({ direction: 'row', gap: 8, wrap: true });
    let keys: Key[] = [];
    const send = async (pin: string, operator?: string): Promise<void> => {
        pad.setBusy(true);
        let message = t('session.pinHint');
        try {
            const result = await engine().request('session.join', { address: instance.address, port: instance.port, pin, operator });
            if (result.choices.length === 0) {
                dialog.close();
                return;
            }
            // Several operators have the PIN
            keys.forEach((key) => key.destroy());
            keys = result.choices.map((choice) => {
                const key = new Key({ label: choice.name, icon: 'user-round' });
                key.onPress(() => void send(pin, choice.id));
                return key;
            });
            choices.append(...keys);
            message = t('operators.chooseOperator');
        } catch (error) {
            message = errorMessage(error);
        }
        pad.setBusy(false);
        pad.reset(message);
    };
    pad.onComplete((pin) => void send(pin));
    dialog.append(pad, choices);
    const cancel = new Key({ label: t('common.cancel') });
    cancel.onPress(() => dialog.close());
    dialog.addActions(cancel);
    dialog.onCancel(() => dialog.close());
    dialog.open();
}

export function openJoinDialog(): void {
    const dialog = new Dialog({ title: t('session.join'), size: 'wide' });
    const status = new Label({ text: '', tone: 'secondary', size: 'small' });
    const list = new Stack({ gap: 8 });
    const address = new TextField({ label: t('instance.address'), value: '', maxLength: 260 });
    const connect = new Key({ label: t('instance.connect') });
    const again = new Key({ label: t('instance.searchAgain'), icon: 'search' });
    let rows: Component[] = [];

    const choose = (instance: DiscoveredInstance): void => {
        dialog.close();
        askPin(instance);
    };
    const search = async (): Promise<void> => {
        again.setDisabled(true);
        status.setText(t('instance.searching'));
        rows.forEach((row) => row.destroy());
        rows = [];
        try {
            const found = await engine().request('session.search');
            status.setText(found.length === 0 ? t('session.noneFound') : '');
            rows = found.map((instance) => {
                const item = new ListItem({
                    children: [new Stack({
                        children: [
                            new Label({ text: instance.session ?? '', weight: 'medium' }),
                            new Label({ text: `${instance.name} - ${instance.address}:${instance.port}`, tone: 'secondary', size: 'small' })
                        ]
                    })]
                });
                item.onPress(() => choose(instance));
                return item;
            });
            list.append(...rows);
        } catch (error) {
            status.setText('');
            await showError(error);
        }
        again.setDisabled(false);
    };
    connect.onPress(() => {
        const instance = typedInstance(address.value);
        if (instance !== null) {
            choose(instance);
        }
    });
    again.onPress(() => void search());
    dialog.append(status, list, new Stack({ direction: 'row', gap: 8, align: 'end', children: [address, connect] }));
    const close = new Key({ label: t('common.close') });
    close.onPress(() => dialog.close());
    dialog.addActions(again, close);
    dialog.onCancel(() => dialog.close());
    dialog.open();
    void search();
}
