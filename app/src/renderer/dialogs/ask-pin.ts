/**
 * Asks for a PIN of 4 digits on the keypad: returns it, or null when the
 * dialog is cancelled.
 */

import { Dialog, Key } from '../../shared/framework/ts/index.js';
import { t } from '../i18n/i18n.js';
import { PinPad } from './pin-pad.js';

export function askPin(title: string, hint: string): Promise<string | null> {
    return new Promise((resolve) => {
        const dialog = new Dialog({ title });
        dialog.element.classList.add('pin-dialog');
        const pad = new PinPad(hint, dialog.element);
        const finish = (pin: string | null): void => {
            dialog.close();
            resolve(pin);
        };
        pad.onComplete((pin) => finish(pin));
        dialog.append(pad);
        const cancel = new Key({ label: t('common.cancel') });
        cancel.onPress(() => finish(null));
        dialog.addActions(cancel);
        dialog.onCancel(() => finish(null));
        dialog.open();
    });
}
