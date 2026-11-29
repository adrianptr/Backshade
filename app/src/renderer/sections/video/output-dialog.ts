/**
 * Adds or changes a video output: name, kind, on or off, order of stacking,
 * number of layers, mirroring and turning, and the resolution of a virtual
 * one; an existing output can be removed. The screen and window of the other
 * kinds are chosen in the hardware map of the computer.
 */

import { ChoiceKeys, Dialog, Key, Label, NumberField, Stack, TextField } from '../../../shared/framework/ts/index.js';
import { MAX_VIDEO_LAYERS, OUTPUT_KINDS, type OutputKind, type VideoOutputConfig } from '../../../shared/video/video.js';
import { lockKeys } from '../../../shared/locks/edit-locks.js';
import { askChoice } from '../../dialogs/ask-choice.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';
import { lockDialog } from '../../show/edit-lock.js';

export async function openOutputDialog(output: VideoOutputConfig): Promise<void> {
    const dialog = new Dialog({ title: t('video.outputTitle'), size: 'wide' });
    const name = new TextField({ label: t('patch.name'), value: output.name, maxLength: 60 });
    const yesNo = (label: string, value: boolean): ChoiceKeys<'no' | 'yes'> => new ChoiceKeys<'no' | 'yes'>({
        label,
        options: [{ value: 'no', label: t('matrix.snakeNo') }, { value: 'yes', label: t('matrix.snakeYes') }],
        value: value ? 'yes' : 'no'
    });
    const kind = new ChoiceKeys<OutputKind>({
        label: t('video.kind'),
        options: OUTPUT_KINDS.map((value) => ({ value, label: t(`video.kinds.${value}`) })),
        value: output.kind
    });
    const width = new NumberField({ label: t('video.width'), value: output.width, min: 64, max: 16384 });
    const height = new NumberField({ label: t('video.height'), value: output.height, min: 64, max: 16384 });
    const hint = new Label({ text: '', tone: 'secondary', size: 'small' });
    const enabled = yesNo(t('video.enabled'), output.enabled);
    const mirror = yesNo(t('video.mirror'), output.mirror);
    const rotate = yesNo(t('video.rotate'), output.rotate);
    const stack = new NumberField({ label: t('video.stack'), value: output.stack, min: 0, max: 99 });
    const layers = new NumberField({ label: t('video.layers'), value: output.layers, min: 1, max: MAX_VIDEO_LAYERS });

    // A virtual output has a resolution instead of a window
    const follow = (value: OutputKind): void => {
        const virtual = value === 'virtual';
        enabled.element.hidden = virtual;
        stack.element.hidden = virtual;
        width.element.hidden = !virtual;
        height.element.hidden = !virtual;
        hint.element.textContent = t(virtual ? 'video.virtualHint' : 'video.outputHint');
    };
    follow(output.kind);
    kind.onChange(follow);

    dialog.append(
        new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [name, enabled] }),
        kind,
        new Stack({ direction: 'row', gap: 8, wrap: true, children: [width, height, stack, layers, mirror, rotate] }),
        hint
    );

    const apply = async (): Promise<void> => {
        try {
            await engine().request('video.updateOutput', {
                id: output.id,
                name: name.value,
                kind: kind.value,
                ...(kind.value === 'virtual' ? { width: Math.round(width.value), height: Math.round(height.value) } : {}),
                enabled: enabled.value === 'yes',
                stack: stack.value,
                layers: layers.value,
                mirror: mirror.value === 'yes',
                rotate: rotate.value === 'yes'
            });
            dialog.close();
        } catch (error) {
            await showError(error);
        }
    };
    const remove = new Key({ label: t('video.removeOutput'), icon: 'trash-2', armed: true });
    remove.onPress(() => void askChoice(t('video.removeOutput'), t('video.removeConfirm', { name: output.name }), [
        { id: 'cancel', label: t('common.cancel') },
        { id: 'remove', label: t('patch.remove'), destructive: true, primary: true }
    ]).then((choice) => {
        if (choice === 'remove') {
            void engine().request('video.removeOutput', { id: output.id }).then(() => dialog.close()).catch(showError);
        }
    }));
    const cancel = new Key({ label: t('common.cancel') });
    const applyKey = new Key({ label: t('common.apply'), state: 'active' });
    cancel.onPress(() => dialog.close());
    applyKey.onPress(() => void apply());
    dialog.addActions(remove, cancel, applyKey);
    dialog.onCancel(() => dialog.close());
    dialog.open();
    lockDialog(dialog, lockKeys.video(output.id), [cancel]);
    name.focus();
}
