/**
 * Adds a surface that is all one output, for a simple video device: a
 * screen of the computer, whose pixels it follows, or a fixed resolution.
 */

import { ChoiceKeys, Dialog, Key, Label, NumberField, SelectField, Stack, TextField } from '../../../shared/framework/ts/index.js';
import { SURFACE_NAME_MAX_LENGTH } from '../../../shared/video/surface.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';

const FIXED = 'fixed';

/** @param added - Called with the identifier of the new surface */
export async function openSimpleSurfaceDialog(name: string, added: (surface: string) => void): Promise<void> {
    const displays = await engine().request('video.listDisplays');
    const dialog = new Dialog({ title: t('video.simpleTitle'), size: 'wide' });
    const nameField = new TextField({ label: t('patch.name'), value: name, maxLength: SURFACE_NAME_MAX_LENGTH });
    const kind = new ChoiceKeys<'screen' | 'projector' | 'ledwall'>({
        label: t('video.kind'),
        options: (['screen', 'projector', 'ledwall'] as const).map((value) => ({ value, label: t(`video.kinds.${value}`) })),
        value: 'screen'
    });
    const source = new SelectField<string>({
        label: t('video.simpleSize'),
        options: [
            ...displays.map((item) => ({ value: item.id, label: `${item.label} (${item.width} x ${item.height})` })),
            { value: FIXED, label: t('video.fixedResolution') }
        ],
        // The screen for the show is usually not the one of the console
        value: displays.find((item) => !item.primary)?.id ?? displays[0]?.id ?? FIXED
    });
    const width = new NumberField({ label: t('video.width'), value: 1920, min: 64, max: 16384, unit: 'px' });
    const height = new NumberField({ label: t('video.height'), value: 1080, min: 64, max: 16384, unit: 'px' });
    const resolution = new Stack({ direction: 'row', gap: 8, wrap: true, children: [width, height] });
    const follow = (value: string): void => {
        resolution.element.hidden = value !== FIXED;
    };
    follow(source.value);
    source.onChange(follow);
    dialog.append(nameField, kind, source, resolution, new Label({ text: t('video.simpleHint'), tone: 'secondary', size: 'small' }));

    const add = async (): Promise<void> => {
        try {
            const fixed = source.value === FIXED;
            const video = await engine().request('video.addSimpleSurface', {
                name: nameField.value,
                kind: kind.value,
                display: fixed ? null : source.value,
                ...(fixed ? { width: Math.round(width.value), height: Math.round(height.value) } : {})
            });
            dialog.close();
            added(video.surfaces[video.surfaces.length - 1]?.id ?? '');
        } catch (error) {
            await showError(error);
        }
    };
    const cancel = new Key({ label: t('common.cancel') });
    const confirm = new Key({ label: t('common.apply'), state: 'active' });
    cancel.onPress(() => dialog.close());
    confirm.onPress(() => void add());
    dialog.addActions(cancel, confirm);
    dialog.onCancel(() => dialog.close());
    dialog.open();
    nameField.focus();
}
