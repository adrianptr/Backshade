/**
 * 3D mapping settings of a projector in the stage: the objects mapped from it
 * and the viewpoint of the audience the picture is made for.
 */

import { Checkbox, Dialog, Key, Label, Stack } from '../../framework/ts/index.js';
import type { StageProjector } from '../../shared/stage/projector.js';
import type { StageObject, StageVector } from '../../shared/stage/stage.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { modelName } from './stage-library-panel.js';

function chooseObjects(objects: readonly StageObject[], chosen: readonly string[], done: (ids: string[]) => void): void {
    const dialog = new Dialog({ title: t('stage.mapping3d.objectsTitle') });
    const format = new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1 });
    const selected = new Set(chosen);
    const rows = objects.map((object) => {
        const [x, y, z] = object.position.map((value) => format.format(value));
        const box = new Checkbox({ label: `${modelName(object.model)} (${t('stage.position', { x, y, z })})`, checked: selected.has(object.id) });
        box.onChange((on) => {
            if (on) {
                selected.add(object.id);
            } else {
                selected.delete(object.id);
            }
        });
        return box;
    });
    dialog.append(new Stack({ gap: 8, classes: ['stage-mapping__objects'], children: rows }));
    const cancel = new Key({ label: t('common.cancel') });
    const apply = new Key({ label: t('common.apply'), state: 'active' });
    cancel.onPress(() => dialog.close());
    apply.onPress(() => {
        dialog.close();
        done(objects.map((object) => object.id).filter((id) => selected.has(id)));
    });
    dialog.addActions(cancel, apply);
    dialog.onCancel(() => dialog.close());
    dialog.open();
}

/**
 * @param objects - Objects that can be mapped
 * @param view - Place of the camera of the 3D view now
 */
export function mappingControls(projector: StageProjector, objects: readonly StageObject[], view: () => StageVector, change: (part: Partial<StageProjector>) => void): Stack {
    const format = new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1 });
    const [x, y, z] = projector.viewpoint.map((value) => format.format(value));
    const mapped = projector.mapped.filter((id) => objects.some((object) => object.id === id));
    const choose = new Key({ label: t('stage.mapping3d.objects', { count: mapped.length }) });
    choose.onPress(() => chooseObjects(objects, mapped, (ids) => change({ mapped: ids })));
    const here = new Key({ label: t('stage.mapping3d.useView') });
    here.onPress(() => change({ viewpoint: view() }));
    return new Stack({
        gap: 8,
        children: [
            new Label({ text: t('stage.mapping3d.title'), weight: 'medium' }),
            choose,
            new Label({ text: t('stage.mapping3d.viewpoint', { x, y, z }), size: 'small', tone: 'secondary' }),
            here
        ]
    });
}
