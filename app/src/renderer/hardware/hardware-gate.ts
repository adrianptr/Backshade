/**
 * A project opened on a computer without its hardware map asks to assign
 * it before going on: the dialog stays until it is confirmed, or the
 * project is closed. Only on the computer: the browsers do not manage its
 * hardware.
 */

import { Dialog, Key, Label } from '../../shared/framework/ts/index.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { isLocked, onOperatorChange } from '../show/operator-store.js';
import { closeShow } from '../show/show-commands.js';
import { currentShow } from '../show/show-store.js';
import { engine, isRemote } from '../transport/engine.js';
import { HardwarePanel } from './hardware-panel.js';

let open: { dialog: Dialog; panel: HardwarePanel } | null = null;

function close(): void {
    open?.dialog.close();
    open?.panel.destroy();
    open = null;
}

async function check(): Promise<void> {
    if (currentShow() === null || isLocked()) {
        close();
        return;
    }
    const { needed } = await engine().request('hardware.getMap');
    if (!needed) {
        close();
        return;
    }
    if (open !== null || currentShow() === null) {
        return;
    }
    const dialog = new Dialog({ title: t('hardware.neededTitle'), size: 'wide' });
    const panel = new HardwarePanel();
    dialog.append(new Label({ text: t('hardware.neededText'), tone: 'secondary', size: 'small' }), panel);
    const leave = new Key({ label: t('operators.closeShow') });
    leave.onPress(() => void closeShow());
    const confirm = new Key({ label: t('hardware.confirm'), state: 'active' });
    confirm.onPress(() => void panel.confirm().then(close).catch(showError));
    dialog.addActions(leave, confirm);
    open = { dialog, panel };
    dialog.open();
}

/** Starts asking for the hardware map; called once by the shell */
export function startHardwareGate(): void {
    if (isRemote()) {
        return;
    }
    const run = (): void => void check().catch(() => undefined);
    onOperatorChange(run);
    engine().on('hardware.changed', run);
    run();
}
