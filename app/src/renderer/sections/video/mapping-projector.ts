/**
 * Live adjustment of the virtual projector of a 3D surface in the mapping
 * editor: the same values as in the 3D stage, changed by small steps in the
 * venue. They are saved in the stage at once.
 */

import { NumberField, Stack, Label } from '../../../framework/ts/index.js';
import { aimOf, rotationFor } from '../../../shared/stage/aim.js';
import { PROJECTOR_LIMITS } from '../../../shared/stage/projector.js';
import type { StageObject, StageVector } from '../../../shared/stage/stage.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';

export function projectorAdjust(object: StageObject): Stack {
    const { projector } = object;
    if (projector === null) {
        return new Stack();
    }
    const position = [...object.position] as StageVector;
    const aim = aimOf(object.rotation);
    const lens = { throwRatio: projector.throwRatio, shiftX: projector.shiftX, shiftY: projector.shiftY };
    let turned = false;
    const send = (): void => {
        void engine().request('stage.adjustProjector', { id: object.id, position, rotation: turned ? rotationFor(aim.pan, aim.tilt) : object.rotation, ...lens }).catch(showError);
    };
    const field = (label: string, value: number, decimals: number, set: (value: number) => void, unit?: string, limits = { min: -500, max: 500 }): NumberField => {
        const result = new NumberField({ label, value: Math.round(value * 10 ** decimals) / 10 ** decimals, decimals, unit, ...limits });
        result.onChange((next) => {
            set(next);
            send();
        });
        return result;
    };
    const row = (...children: NumberField[]): Stack => new Stack({ direction: 'row', gap: 8, wrap: true, children });
    const axis = (index: 0 | 1 | 2, label: string): NumberField => field(label, position[index], 3, (value) => {
        position[index] = value;
    }, 'm', { min: -50, max: 50 });
    const turn = (key: 'pan' | 'tilt'): NumberField => field(t(`stage.projector.${key}`), aim[key], 2, (value) => {
        aim[key] = value;
        turned = true;
    }, t('matrices.degrees'), key === 'pan' ? { min: -180, max: 180 } : { min: -90, max: 90 });
    const shift = (key: 'shiftX' | 'shiftY'): NumberField => field(t(`stage.projector.${key}`), lens[key] * 100, 1, (value) => {
        lens[key] = value / 100;
    }, '%', { min: PROJECTOR_LIMITS[key].min * 100, max: PROJECTOR_LIMITS[key].max * 100 });
    return new Stack({
        gap: 8,
        children: [
            new Label({ text: t('mapping.projector'), size: 'small', weight: 'medium' }),
            row(axis(0, 'X'), axis(1, t('mapping.heightAxis')), axis(2, 'Z')),
            row(turn('pan'), turn('tilt')),
            field(t('stage.projector.throwRatio'), lens.throwRatio, 3, (value) => {
                lens.throwRatio = value;
            }, undefined, PROJECTOR_LIMITS.throwRatio),
            row(shift('shiftX'), shift('shiftY'))
        ]
    });
}
