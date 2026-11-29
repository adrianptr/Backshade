/**
 * A show without operators (an older show, an imported archive) asks for
 * its first operator before anything else. The dialog cannot be cancelled:
 * the only other way out is closing the show.
 */

import { Dialog, Key } from '../../shared/framework/ts/index.js';
import { t } from '../i18n/i18n.js';
import { closeShow } from '../show/show-commands.js';
import { engine } from '../transport/engine.js';
import { FirstOperatorFields } from './first-operator-fields.js';
import { showError } from './show-error.js';

export class FirstOperatorDialog {
    private readonly dialog = new Dialog({ title: t('operators.firstOperator'), size: 'wide' });
    private readonly fields = new FirstOperatorFields();

    constructor() {
        this.dialog.append(this.fields);
        const close = new Key({ label: t('operators.closeShow') });
        close.onPress(() => void closeShow());
        const create = new Key({ label: t('operators.createFirst'), icon: 'user-round-plus', state: 'active' });
        create.onPress(() => void this.create());
        this.dialog.addActions(close, create);
    }

    open(): void {
        this.dialog.open();
    }

    close(): void {
        this.dialog.close();
    }

    private async create(): Promise<void> {
        const first = this.fields.read();
        if (first === null) {
            return;
        }
        try {
            // On success the operator state changes and the lock closes the dialog
            await engine().request('operators.save', first);
        } catch (error) {
            await showError(error);
        }
    }
}
