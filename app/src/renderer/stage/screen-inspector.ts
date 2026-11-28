/**
 * Part of the inspector for a screen or LED wall: modules, curve, the video
 * output it shows and the area of its program.
 */

import { Key, Label, NumberField, SelectField, Stack } from '../../framework/ts/index.js';
import { SCREEN_LIMITS, type StageScreen } from '../../shared/stage/screen.js';
import type { VideoOutputConfig } from '../../shared/video/video.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { openAreaDialog } from '../sections/matrices/area-dialog.js';
import { moduleFields, screenSize } from './screen-dialog.js';

export function screenControls(screen: StageScreen, outputs: readonly VideoOutputConfig[], change: (screen: StageScreen) => void): Stack {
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
        }, () => set({ area: chosen }), true).catch(showError);
    });
    return new Stack({
        gap: 8,
        children: [new Label({ text: screenSize(screen), size: 'small', tone: 'secondary' }), moduleFields(screen, set), curve, output, area]
    });
}
