/**
 * Asked when a screen or LED wall is added: how many modules across and up,
 * and the size of a module.
 */

import { Dialog, Key, Label, NumberField, Stack } from '../../shared/framework/ts/index.js';
import { SCREEN_LIMITS, newScreen, screenHeight, screenWidth, type ScreenModel, type StageScreen } from '../../shared/stage/screen.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { modelName } from './stage-library-panel.js';

/** Fields of the modules of a screen, in modules and centimeters */
export function moduleFields(screen: StageScreen, change: (part: Partial<StageScreen>) => void): Stack {
    const field = (key: 'columns' | 'rows' | 'moduleWidth' | 'moduleHeight'): NumberField => {
        const size = key === 'moduleWidth' || key === 'moduleHeight';
        const limits = size ? SCREEN_LIMITS.module : SCREEN_LIMITS[key];
        const scale = size ? 100 : 1;
        const result = new NumberField({
            label: t(`stage.screen.${key}`),
            unit: size ? 'cm' : undefined,
            value: Math.round(screen[key] * scale * 10) / 10,
            min: limits.min * scale,
            max: limits.max * scale,
            decimals: size ? 1 : 0
        });
        result.onChange((value) => change({ [key]: size ? value / 100 : Math.round(value) }));
        return result;
    };
    return new Stack({
        gap: 8,
        children: [
            new Stack({ direction: 'row', gap: 8, wrap: true, children: [field('columns'), field('rows')] }),
            new Stack({ direction: 'row', gap: 8, wrap: true, children: [field('moduleWidth'), field('moduleHeight')] })
        ]
    });
}

/** Total size of a screen, as text */
export function screenSize(screen: StageScreen): string {
    const format = new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 2 });
    return t('stage.screen.size', { width: format.format(screenWidth(screen)), height: format.format(screenHeight(screen)) });
}

/** Resolves with the screen to add, null when cancelled */
export function askScreen(model: ScreenModel): Promise<StageScreen | null> {
    return new Promise((resolve) => {
        const dialog = new Dialog({ title: modelName(model) });
        let screen = newScreen(model);
        const size = new Label({ text: screenSize(screen), size: 'small', tone: 'secondary' });
        dialog.append(moduleFields(screen, (part) => {
            screen = { ...screen, ...part };
            size.setText(screenSize(screen));
        }), size);
        const finish = (result: StageScreen | null): void => {
            dialog.close();
            resolve(result);
        };
        const cancel = new Key({ label: t('common.cancel') });
        const add = new Key({ label: t('grid.add'), state: 'active' });
        cancel.onPress(() => finish(null));
        add.onPress(() => finish(screen));
        dialog.addActions(cancel, add);
        dialog.onCancel(() => finish(null));
        dialog.open();
    });
}
