/**
 * Changes an output surface: name and measures; it can be removed with its
 * outputs. A simple one shows its resolution and can become a measured one.
 */

import { Dialog, Key, Label, Stack, TextField } from '../../../shared/framework/ts/index.js';
import { simplePixels, SURFACE_NAME_MAX_LENGTH, surfacePixels, type VideoSurface } from '../../../shared/video/surface.js';
import type { VideoOutputConfig } from '../../../shared/video/video.js';
import { askChoice } from '../../dialogs/ask-choice.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';
import { LengthFields } from './length-fields.js';

export function openSurfaceDialog(surface: VideoSurface, outputs: readonly VideoOutputConfig[]): void {
    const dialog = new Dialog({ title: t('video.surfaceTitle'), size: 'wide' });
    const name = new TextField({ label: t('patch.name'), value: surface.name, maxLength: SURFACE_NAME_MAX_LENGTH });
    const lengths = new LengthFields([
        { key: 'width', label: t('video.width'), value: surface.width },
        { key: 'height', label: t('video.height'), value: surface.height }
    ]);
    const pixels = new Label({ text: '', tone: 'secondary', size: 'small' });
    const show = (): void => {
        pixels.element.textContent = t('video.surfacePixels', surfacePixels({ ...surface, width: lengths.value('width'), height: lengths.value('height') }, outputs));
    };
    lengths.onChange(show);
    const simple = surface.simple !== undefined;
    if (simple) {
        pixels.element.textContent = t(surface.simple === 'screen' ? 'video.followsScreen' : 'video.fixedPixels', { ...simplePixels(surface) });
        const measure = new Key({ label: t('video.makeMeasured') });
        measure.onPress(() => void engine().request('video.updateSurface', { id: surface.id, measured: true }).then(() => dialog.close()).catch(showError));
        dialog.append(name, pixels, new Stack({ direction: 'row', gap: 8, children: [measure] }));
    } else {
        show();
        dialog.append(name, new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [lengths.unitKeys, ...lengths.fields.values()] }), pixels);
    }

    const apply = async (): Promise<void> => {
        try {
            await engine().request('video.updateSurface', { id: surface.id, name: name.value, ...(simple ? {} : { width: lengths.value('width'), height: lengths.value('height') }) });
            dialog.close();
        } catch (error) {
            await showError(error);
        }
    };
    const remove = new Key({ label: t('video.removeSurface'), icon: 'trash-2', armed: true });
    remove.onPress(() => void askChoice(t('video.removeSurface'), t('video.removeSurfaceConfirm', { name: surface.name }), [
        { id: 'cancel', label: t('common.cancel') },
        { id: 'remove', label: t('patch.remove'), destructive: true, primary: true }
    ]).then((choice) => {
        if (choice === 'remove') {
            void engine().request('video.removeSurface', { id: surface.id }).then(() => dialog.close()).catch(showError);
        }
    }));
    const cancel = new Key({ label: t('common.cancel') });
    const applyKey = new Key({ label: t('common.apply'), state: 'active' });
    cancel.onPress(() => dialog.close());
    applyKey.onPress(() => void apply());
    dialog.addActions(remove, cancel, applyKey);
    dialog.onCancel(() => dialog.close());
    dialog.open();
    name.focus();
}
