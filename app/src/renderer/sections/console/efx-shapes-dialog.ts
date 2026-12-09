/**
 * Shapes of the user for the movement effects: a closed path drawn with
 * points on the square of pan and tilt, straight or as a smooth curve. A
 * shape is chosen in the dialog of an EFX like the ready ones.
 */

import { Checkbox, Dialog, Key, Label, PathEditor, SelectField, Stack, TextField, type PathEditorPoint } from '../../../shared/framework/ts/index.js';
import { EFX_NAME_MAX_LENGTH, MAX_SHAPE_POINTS, type CustomShape, type ShowEfx } from '../../../shared/efx/efx.js';
import { smoothed } from '../../../shared/efx/efx-math.js';
import { lockKeys } from '../../../shared/locks/edit-locks.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { lockDialog } from '../../show/edit-lock.js';
import { engine } from '../../transport/engine.js';

/** Points of a new shape: a square with its corners rounded by the curve */
const NEW_POINTS: PathEditorPoint[] = [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]];

/**
 * Opens the dialog.
 * @param first - Identifier of the shape shown at the start, null for a new one
 * @param onSaved - Called with the identifier of the shape saved or deleted
 */
export function openEfxShapesDialog(first: string | null, onSaved: (id: string | null) => void): void {
    void engine().request('efx.get').then((show) => build(show, first, onSaved)).catch(showError);
}

function build(show: ShowEfx, first: string | null, onSaved: (id: string | null) => void): void {
    const dialog = new Dialog({ title: t('efx.shapesTitle') });
    let shapes = show.shapes.map((shape) => ({ ...shape, points: shape.points.map(([x, y]): [number, number] => [x, y]) }));
    let current: CustomShape | null = shapes.find((shape) => shape.id === first) ?? null;
    let isNew = current === null;
    let points: PathEditorPoint[] = current?.points ?? NEW_POINTS.map(([x, y]) => [x, y]);

    const chooser = new SelectField<string>({ label: t('efx.shape'), options: [], value: '' });
    const name = new TextField({ label: t('efx.name'), value: current?.name ?? t('efx.newShapeName'), maxLength: EFX_NAME_MAX_LENGTH });
    const smooth = new Checkbox({ label: t('efx.smooth'), checked: current?.smooth ?? true });
    const editor = new PathEditor({ label: t('efx.pathEditor'), maxPoints: MAX_SHAPE_POINTS });
    const draw = (): void => {
        editor.setLine(smooth.checked ? smoothed(points) : points);
        editor.setHandles(points);
    };
    const options = (): Array<{ value: string; label: string }> => [
        { value: '', label: t('efx.newShape') },
        ...shapes.map((shape) => ({ value: shape.id, label: shape.name }))
    ];
    chooser.setOptions(options(), current?.id ?? '');
    chooser.onChange((id) => {
        current = shapes.find((shape) => shape.id === id) ?? null;
        isNew = current === null;
        points = current?.points.map(([x, y]): PathEditorPoint => [x, y]) ?? NEW_POINTS.map(([x, y]) => [x, y]);
        name.setValue(current?.name ?? t('efx.newShapeName'));
        smooth.setChecked(current?.smooth ?? true);
        remove.setDisabled(isNew);
        draw();
    });
    editor.onChange((next) => {
        points = next;
        draw();
    });
    smooth.onChange(draw);

    const remove = new Key({ label: t('common.delete'), icon: 'trash-2', armed: true });
    const close = new Key({ label: t('common.cancel') });
    const save = new Key({ label: t('common.apply'), state: 'active' });
    remove.setDisabled(isNew);
    const store = async (next: CustomShape[], shown: string | null): Promise<void> => {
        try {
            const latest = await engine().request('efx.get');
            // Efx that used a shape deleted go back to the circle
            const efx = latest.efx.map((item) => next.some((shape) => shape.id === item.shape) || !latest.shapes.some((shape) => shape.id === item.shape) ? item : { ...item, shape: 'circle' });
            await engine().request('efx.set', { efx: { ...latest, efx, shapes: next } });
            shapes = next;
            onSaved(shown);
            dialog.close();
        } catch (error) {
            await showError(error);
        }
    };
    save.onPress(() => {
        const shape: CustomShape = { id: current?.id ?? crypto.randomUUID(), name: name.value.trim() || t('efx.newShapeName'), points: points.map(([x, y]) => [x, y]), smooth: smooth.checked };
        void store(isNew ? [...shapes, shape] : shapes.map((item) => item.id === shape.id ? shape : item), shape.id);
    });
    remove.onPress(() => {
        if (current !== null) {
            const id = current.id;
            void store(shapes.filter((item) => item.id !== id), null);
        }
    });
    close.onPress(() => dialog.close());

    dialog.append(
        new Stack({ direction: 'row', gap: 8, wrap: true, children: [chooser, name] }),
        smooth,
        editor,
        new Label({ text: t('efx.pathHint'), tone: 'secondary', size: 'small' })
    );
    draw();
    dialog.addActions(remove, close, save);
    dialog.onCancel(() => dialog.close());
    dialog.open();
    lockDialog(dialog, lockKeys.efx('shapes'), [close]);
}
