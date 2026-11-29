/**
 * Part of the inspector for a screen or LED wall: modules and curve, and the
 * fabric of a projection screen.
 */

import { Label, NumberField, SelectField, Stack } from '../../shared/framework/ts/index.js';
import { SCREEN_FABRICS, SCREEN_LIMITS, type ScreenFabric, type StageScreen } from '../../shared/stage/screen.js';
import { t } from '../i18n/i18n.js';
import { moduleFields, screenSize } from './screen-dialog.js';

export function screenControls(model: string, screen: StageScreen, change: (screen: StageScreen) => void): Stack {
    let current = screen;
    const set = (part: Partial<StageScreen>): void => {
        current = { ...current, ...part };
        change(current);
    };
    const curve = new NumberField({ label: t('stage.screen.curve'), unit: t('matrices.degrees'), value: screen.curve, min: SCREEN_LIMITS.curve.min, max: SCREEN_LIMITS.curve.max });
    curve.onChange((value) => set({ curve: value }));
    // LED walls give their own light: only projection screens have a fabric
    const fabric = new SelectField<ScreenFabric>({
        label: t('stage.screen.fabric'),
        options: SCREEN_FABRICS.map((value) => ({ value, label: t(`stage.screen.fabrics.${value}`) })),
        value: screen.fabric
    });
    fabric.onChange((value) => set({ fabric: value }));
    fabric.element.hidden = model !== 'projection-screen';
    return new Stack({
        gap: 8,
        children: [new Label({ text: screenSize(screen), size: 'small', tone: 'secondary' }), fabric, moduleFields(screen, set), curve]
    });
}
