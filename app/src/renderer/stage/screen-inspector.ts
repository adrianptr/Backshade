/**
 * Part of the inspector for a screen or LED wall: modules and curve; the video
 * output and area of a LED wall, the fabric of a projection screen.
 */

import { Key, Label, NumberField, SelectField, Stack } from '../../shared/framework/ts/index.js';
import { SCREEN_FABRICS, SCREEN_LIMITS, type ScreenFabric, type StageScreen } from '../../shared/stage/screen.js';
import type { VideoOutputConfig } from '../../shared/video/video.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { openAreaDialog } from '../sections/matrices/area-dialog.js';
import { moduleFields, screenSize } from './screen-dialog.js';

export function screenControls(model: string, screen: StageScreen, outputs: readonly VideoOutputConfig[], change: (screen: StageScreen) => void): Stack {
    let current = screen;
    const set = (part: Partial<StageScreen>): void => {
        current = { ...current, ...part };
        change(current);
    };
    const curve = new NumberField({ label: t('stage.screen.curve'), unit: t('matrices.degrees'), value: screen.curve, min: SCREEN_LIMITS.curve.min, max: SCREEN_LIMITS.curve.max });
    curve.onChange((value) => set({ curve: value }));
    const output = new SelectField<string>({
        label: t('timeline.videoOutput'),
        options: [{ value: '', label: t('timeline.noOutput') }, ...outputs.map((item) => ({ value: item.id, label: item.name }))],
        value: outputs.some((item) => item.id === screen.output) ? screen.output : ''
    });
    output.onChange((value) => set({ output: value }));
    const area = new Key({ label: t('matrices.chooseArea') });
    area.setDisabled(!outputs.some((item) => item.id === screen.output));
    area.onPress(() => {
        // The dialog changes the area while it is dragged: the stage takes the last one
        let chosen = current.area;
        void openAreaDialog({ output: current.output, layer: null, area: current.area }, (next) => {
            chosen = next;
        }, () => set({ area: chosen })).catch(showError);
    });
    // LED walls give their own light: only projection screens have a fabric
    const fabric = new SelectField<ScreenFabric>({
        label: t('stage.screen.fabric'),
        options: SCREEN_FABRICS.map((value) => ({ value, label: t(`stage.screen.fabrics.${value}`) })),
        value: screen.fabric
    });
    fabric.onChange((value) => set({ fabric: value }));
    const projected = model === 'projection-screen';
    fabric.element.hidden = !projected;
    output.element.hidden = projected;
    area.element.hidden = projected;
    return new Stack({
        gap: 8,
        children: [new Label({ text: screenSize(screen), size: 'small', tone: 'secondary' }), fabric, moduleFields(screen, set), curve, output, area]
    });
}
