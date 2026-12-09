/**
 * Movement effects (EFX) of the simple console: a bank of 12 keys. A key
 * turns its EFX on and off, several can run together. Edit arms every key:
 * the next key pressed opens its dialog; an empty key creates an EFX.
 */

import { Key, Label, Panel, Spacer, Stack } from '../../../shared/framework/ts/index.js';
import { EFX_SLOTS, type Efx, type EfxState, type ShowEfx } from '../../../shared/efx/efx.js';
import { markMidi, unmarkMidi } from '../../midi/midi-target.js';
import { canEdit, markEdit } from '../../show/edit-access.js';
import { showCovers } from '../../show/operator-store.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';
import { openEfxDialog } from './efx-dialog.js';

export class EfxPanel extends Panel {
    private readonly keys: Key[];
    private readonly edit: Key;
    private readonly hint: Label;
    private show: ShowEfx = { efx: [], shapes: [], presets: [] };
    private state: EfxState = { active: [] };
    private editing = false;

    constructor() {
        super({ title: t('efx.title'), classes: ['efx-panel'] });
        this.edit = new Key({ label: t('efx.edit'), icon: 'pencil' });
        const stop = new Key({ label: t('efx.stopAll'), icon: 'square' });
        this.edit.onPress(() => this.setEditing(!this.editing));
        markEdit(this.edit);
        stop.onPress(() => void engine().request('efx.stopAll').then((state) => this.applyState(state)).catch(showError));
        this.hint = new Label({ text: '', tone: 'accent', size: 'small' });
        this.keys = Array.from({ length: EFX_SLOTS }, (_, index) => {
            const key = new Key({ label: '' });
            key.onPress(() => this.press(index + 1));
            return key;
        });
        this.append(
            new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [this.hint, new Spacer(), this.edit, stop] }),
            new Stack({ direction: 'row', gap: 8, classes: ['memory-row__keys'], children: this.keys })
        );
        this.element.hidden = !showCovers('lights');

        this.track(engine().on('efx.changed', () => void this.load()));
        this.track(engine().on('efx.stateChanged', ({ state }) => this.applyState(state)));
        void this.load();
        void engine().request('efx.getState').then((state) => this.applyState(state)).catch(showError);
    }

    private async load(): Promise<void> {
        try {
            this.show = await engine().request('efx.get');
        } catch (error) {
            await showError(error);
            return;
        }
        this.render();
    }

    private applyState(state: EfxState): void {
        this.state = state;
        this.render();
    }

    private setEditing(editing: boolean): void {
        this.editing = editing;
        this.edit.setState(editing ? 'active' : 'normal');
        this.hint.setText(editing ? t('efx.editHint') : '');
    }

    private efx(slot: number): Efx | undefined {
        return this.show.efx.find((item) => item.slot === slot);
    }

    private render(): void {
        this.keys.forEach((key, index) => {
            const efx = this.efx(index + 1) ?? null;
            const code = `E${index + 1}`;
            key.setLabel(efx === null ? code : `${code} ${efx.name}`);
            key.element.title = efx === null ? code : `${code} ${efx.name}`;
            key.setState(efx !== null && this.state.active.some((item) => item.id === efx.id) ? 'active' : efx === null ? 'inactive' : 'normal');
            if (efx === null) {
                unmarkMidi(key);
            } else {
                markMidi(key, { kind: 'efx', id: efx.id }, 'button');
            }
        });
    }

    private press(slot: number): void {
        const efx = this.efx(slot);
        const editing = this.editing;
        if (editing) {
            this.setEditing(false);
        }
        if (editing || efx === undefined) {
            if (canEdit('console')) {
                openEfxDialog(slot, efx ?? null);
            }
        } else {
            void engine().request('efx.setActive', { id: efx.id, on: !this.state.active.some((item) => item.id === efx.id) })
                .then((state) => this.applyState(state)).catch(showError);
        }
    }
}
