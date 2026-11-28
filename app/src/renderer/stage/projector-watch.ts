/**
 * Follows the projectors associated with a screen: when one passes behind or
 * in front of it, or turns upside down or upright, asks whether to mirror or
 * turn the image of the video output of the projector.
 */

import { Checkbox, Dialog, Key, Label } from '../../shared/framework/ts/index.js';
import type { StageObject } from '../../shared/stage/stage.js';
import type { VideoOutputConfig } from '../../shared/video/video.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';
import { turnFor, type ImageTurn } from './projector-side.js';

function ask(output: VideoOutputConfig, needed: ImageTurn): void {
    const dialog = new Dialog({ title: t('stage.projector.turnTitle') });
    const chosen: ImageTurn = { ...needed };
    // Only what differs from the output now is asked
    const boxes = (['mirror', 'rotate'] as const).filter((key) => output[key] !== needed[key]).map((key) => {
        const reason = t(`stage.projector.${key}${needed[key] ? 'On' : 'Off'}`);
        const box = new Checkbox({ label: t(`video.${key}`), checked: needed[key] });
        box.onChange((on) => {
            chosen[key] = on;
        });
        return [new Label({ text: reason, size: 'small' }), box];
    });
    dialog.append(new Label({ text: t('stage.projector.turnOutput', { name: output.name }) }), ...boxes.flat());
    const keep = new Key({ label: t('stage.projector.keep') });
    const apply = new Key({ label: t('common.apply'), state: 'active' });
    keep.onPress(() => dialog.close());
    apply.onPress(() => {
        dialog.close();
        void engine().request('video.updateOutput', { id: output.id, mirror: chosen.mirror, rotate: chosen.rotate }).catch(showError);
    });
    dialog.addActions(keep, apply);
    dialog.onCancel(() => dialog.close());
    dialog.open();
}

export class ProjectorWatch {
    /** How each projector stood the last time */
    private seen = new Map<string, string>();

    /**
     * @param outputs - Video outputs of the show now
     * @param quiet - Only take note, as for a show just opened
     */
    check(objects: readonly StageObject[], outputs: readonly VideoOutputConfig[], quiet: boolean): void {
        const seen = new Map<string, string>();
        for (const projector of objects) {
            const screen = objects.find((object) => object.id === projector.projector?.onto);
            const output = outputs.find((item) => item.id === projector.projector?.output);
            if (screen === undefined || output === undefined) {
                continue;
            }
            const needed = turnFor(projector, screen);
            const state = `${screen.id} ${output.id} ${needed.mirror} ${needed.rotate}`;
            seen.set(projector.id, state);
            if (!quiet && this.seen.get(projector.id) !== state && (output.mirror !== needed.mirror || output.rotate !== needed.rotate)) {
                ask(output, needed);
            }
        }
        this.seen = seen;
    }
}
