/**
 * Adds or changes an operator of the show: name and PIN (all the operators
 * have the same permissions). The operator who entered here cannot be
 * deleted.
 */

import { Dialog, Key, Stack, TextField } from '../../../shared/framework/ts/index.js';
import { OPERATOR_NAME_LENGTH, PIN_LENGTH, type OperatorProfile } from '../../../shared/show/operators.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { operatorState } from '../../show/operator-store.js';
import { engine } from '../../transport/engine.js';

/**
 * Opens the dialog.
 * @param operator - Operator to change, or null for a new one
 */
export function openOperatorDialog(operator: OperatorProfile | null): void {
    const title = operator === null ? t('operators.newOperator') : t('operators.editOperator');
    const dialog = new Dialog({ title });
    const name = new TextField({ label: t('operators.name'), value: operator?.name ?? '', maxLength: OPERATOR_NAME_LENGTH });
    const pin = new TextField({
        label: operator === null ? t('operators.pin') : t('operators.pinKeep'),
        maxLength: PIN_LENGTH,
        secret: true,
        inputMode: 'numeric'
    });
    dialog.append(new Stack({ direction: 'row', gap: 8, wrap: true, children: [name, pin] }));

    const cancel = new Key({ label: t('common.cancel') });
    const save = new Key({ label: t('common.save'), state: 'active' });
    cancel.onPress(() => dialog.close());
    dialog.onCancel(() => dialog.close());
    save.onPress(() => void (async () => {
        try {
            const code = pin.value.trim();
            await engine().request('operators.save', {
                ...(operator === null ? {} : { id: operator.id }),
                name: name.value,
                ...(code === '' ? {} : { pin: code })
            });
            dialog.close();
        } catch (error) {
            await showError(error);
        }
    })());
    if (operator !== null && operator.id !== operatorState().operator?.id) {
        const remove = new Key({ label: t('common.delete'), icon: 'trash-2', armed: true });
        remove.onPress(() => void (async () => {
            try {
                await engine().request('operators.delete', { id: operator.id });
                dialog.close();
            } catch (error) {
                await showError(error);
            }
        })());
        dialog.addActions(remove);
    }
    dialog.addActions(cancel, save);
    dialog.open();
}
