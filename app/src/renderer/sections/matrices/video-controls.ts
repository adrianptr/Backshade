/**
 * Controls of the video effect of a matrix (pixel mapping): the video
 * output, the whole program or one layer, and the area of the picture.
 */

import { MAX_VIDEO_LAYERS } from '../../../shared/video/video.js';
import { Key, Label, SelectField, Stack } from '../../../shared/framework/ts/index.js';
import type { VideoArea } from '../../../shared/patch/matrix-effect.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';
import { openAreaDialog } from './area-dialog.js';

const WHOLE = { x: 0, y: 0, width: 1, height: 1 };

/**
 * @param current - What the effect shows, null before an output is chosen
 * @param change - Called with every change
 */
export function videoControls(current: VideoArea | null, change: (video: VideoArea) => void): Stack {
    let value = current;
    const output = new SelectField<string>({ label: t('timeline.videoOutput'), options: [], value: '' });
    const layer = new SelectField<string>({ label: t('mapping.source'), options: [], value: '' });
    const area = new Key({ label: t('matrices.chooseArea') });
    const note = new Label({ text: '', tone: 'secondary', size: 'small' });
    const set = (next: VideoArea): void => {
        value = next;
        change(next);
    };
    void engine().request('video.get').then(({ outputs }) => {
        if (outputs.length === 0) {
            note.setText(t('matrices.noOutputs'));
            area.setDisabled(true);
            return;
        }
        const chosen = (): typeof outputs[number] => outputs.find((item) => item.id === value?.output) ?? outputs[0];
        const showLayers = (): void => {
            layer.setOptions(
                [{ value: '', label: t('mapping.program') }, ...Array.from({ length: MAX_VIDEO_LAYERS }, (_, index) => ({ value: String(index), label: t('mapping.layer', { number: index + 1 }) }))],
                value?.layer === null || value === null ? '' : String(value.layer)
            );
        };
        output.setOptions(outputs.map((item) => ({ value: item.id, label: item.name })), chosen().id);
        // The first output is taken until another one is chosen
        if (value === null || chosen().id !== value.output) {
            set({ output: chosen().id, layer: null, area: { ...WHOLE } });
        }
        showLayers();
        output.onChange((id) => {
            set({ output: id, layer: null, area: value?.area ?? { ...WHOLE } });
            showLayers();
        });
        layer.onChange((index) => {
            if (value !== null) {
                set({ ...value, layer: index === '' ? null : Number(index) });
            }
        });
        area.onPress(() => {
            if (value !== null) {
                void openAreaDialog(value, (chosenArea) => {
                    if (value !== null) {
                        set({ ...value, area: chosenArea });
                    }
                }).catch(showError);
            }
        });
    }).catch(showError);
    return new Stack({ gap: 8, children: [new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [output, layer, area] }), note] });
}
