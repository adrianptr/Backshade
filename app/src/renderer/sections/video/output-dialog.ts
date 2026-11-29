/**
 * Changes a video output: name, kind, on or off, the surface it is part of
 * with its place and measures in it, order of stacking, mirroring and
 * turning; it can be removed. Its screen, window and pixel density are
 * chosen in the hardware map of the computer.
 */

import { ChoiceKeys, Dialog, Key, Label, NumberField, SelectField, Stack, TextField } from '../../../shared/framework/ts/index.js';
import { outputPixels, type VideoSurface } from '../../../shared/video/surface.js';
import { OUTPUT_KINDS, type OutputKind, type VideoOutputConfig } from '../../../shared/video/video.js';
import { lockKeys } from '../../../shared/locks/edit-locks.js';
import { askChoice } from '../../dialogs/ask-choice.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';
import { lockDialog } from '../../show/edit-lock.js';
import { LengthFields } from './length-fields.js';

export async function openOutputDialog(output: VideoOutputConfig, surfaces: readonly VideoSurface[]): Promise<void> {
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
    const surface = new SelectField<string>({ label: t('video.surface'), options: surfaces.filter((item) => item.simple === undefined || item.id === output.surface).map((item) => ({ value: item.id, label: item.name })), value: output.surface });
    const lengths = new LengthFields([
        { key: 'x', label: t('video.fromLeft'), value: output.area.x, position: true },
        { key: 'y', label: t('video.fromTop'), value: output.area.y, position: true },
        { key: 'width', label: t('video.width'), value: output.area.width },
        { key: 'height', label: t('video.height'), value: output.area.height }
    ]);
    const area = (): { x: number; y: number; width: number; height: number } =>
        ({ x: lengths.value('x'), y: lengths.value('y'), width: lengths.value('width'), height: lengths.value('height') });
    const pixels = new Label({ text: '', tone: 'secondary', size: 'small' });
    const showPixels = (): void => {
        pixels.element.textContent = t('video.outputPixels', outputPixels({ area: area(), density: output.density }));
    };
    lengths.onChange(showPixels);
    showPixels();
    const whole = new Key({ label: t('video.wholeSurface') });
    whole.onPress(() => {
        const chosen = surfaces.find((item) => item.id === surface.value);
        if (chosen !== undefined) {
            void engine().request('video.updateOutput', { id: output.id, surface: chosen.id, area: { x: 0, y: 0, width: chosen.width, height: chosen.height } })
                .then(() => dialog.close()).catch(showError);
        }
    });

    const hint = new Label({ text: '', tone: 'secondary', size: 'small' });
    const enabled = yesNo(t('video.enabled'), output.enabled);
    const mirror = yesNo(t('video.mirror'), output.mirror);
    const rotate = yesNo(t('video.rotate'), output.rotate);
    const stack = new NumberField({ label: t('video.stack'), value: output.stack, min: 0, max: 99 });

    // The output of a simple surface covers it: no place to choose
    const simple = surfaces.find((item) => item.id === output.surface)?.simple !== undefined;
    // A virtual output has no window
    const follow = (value: OutputKind): void => {
        const virtual = value === 'virtual';
        enabled.element.hidden = virtual;
        stack.element.hidden = virtual;
        hint.element.textContent = t(virtual ? 'video.virtualHint' : 'video.outputHint');
    };
    follow(output.kind);
    kind.onChange(follow);
    const placing = [
        new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [surface, lengths.unitKeys, whole] }),
        new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [...lengths.fields.values()] }),
        pixels
    ];
    placing.forEach((item) => {
        item.element.hidden = simple;
    });

    dialog.append(
        new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [name, enabled] }),
        kind,
        ...placing,
        new Stack({ direction: 'row', gap: 8, wrap: true, children: [stack, mirror, rotate] }),
        hint
    );

    const apply = async (): Promise<void> => {
        try {
            await engine().request('video.updateOutput', {
                id: output.id,
                name: name.value,
                kind: kind.value,
                ...(simple ? {} : { surface: surface.value, area: area() }),
                enabled: enabled.value === 'yes',
                stack: stack.value,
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
