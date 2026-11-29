/**
 * Videomapping editor of a projector: its grid, its masks, its edge blending
 * and the test image. Every change is sent at once, so it is seen on the
 * output; Cancel puts back the mapping of before.
 */

import { Checkbox, ChoiceKeys, create, Dialog, Key, Label, Stack } from '../../../shared/framework/ts/index.js';
import { outputPixels, portOf } from '../../../shared/video/surface.js';
import { placePort } from '../../video/port.js';
import { mappingOf, type OutputMapping } from '../../../shared/video/output-mapping.js';
import type { OutputComposition, ShowVideo, VideoOutputConfig } from '../../../shared/video/video.js';
import type { TimerState } from '../../../shared/video/show-timer.js';
import { lockKeys } from '../../../shared/locks/edit-locks.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine, isRemote } from '../../transport/engine.js';
import { CompositionView } from '../../video/composition-view.js';
import { MappedComposition } from '../../video/mapped-composition.js';
import { MappingBlend } from './mapping-blend.js';
import { MappingGrid } from './mapping-grid.js';
import { MappingMasks } from './mapping-masks.js';
import { EMPTY_OVERLAY, MappingStage } from './mapping-stage.js';
import { mappingViewBar } from './mapping-view-bar.js';
import { lockDialog } from '../../show/edit-lock.js';

export async function openMappingDialog(output: VideoOutputConfig): Promise<void> {
    const [video, compositions, timers, tests] = await Promise.all([
        engine().request('video.get'),
        engine().request('video.getState'),
        engine().request('video.getTimers'),
        engine().request('video.getTestPatterns')
    ]);
    show(video.outputs.find((item) => item.id === output.id) ?? output, video, compositions[output.surface], timers, tests.includes(output.id));
}

function show(output: VideoOutputConfig, video: ShowVideo, composition: OutputComposition | undefined, timers: Record<string, TimerState>, testing: boolean): void {
    const dialog = new Dialog({ title: t('mapping.title', { name: output.name }), size: 'large' });
    const original = mappingOf(output);
    const grid = new MappingGrid(structuredClone(original.grid));
    const masks = new MappingMasks(structuredClone(original.masks));
    const blending = new MappingBlend(structuredClone(original.blend));
    /** What is edited */
    let editing: 'grid' | 'masks' | 'blend' = 'grid';
    /** Something was sent to the output, so Cancel has to put it back */
    let touched = false;
    let testPattern = testing;

    const pixels = outputPixels(output);
    const stage = new MappingStage(pixels.width, pixels.height);
    const view = new CompositionView([], isRemote());
    view.setGobos(video.gobos, { cue: '', song: '' });
    view.setTimers(video.timers, timers);
    // The part of the surface the output shows
    const port = portOf(output, video.surfaces.find((item) => item.id === output.surface) ?? output.area);
    const holder = create('div', { classes: ['mapping-stage__port'], children: [view.element] });
    placePort(view.element, port);
    stage.output.prepend(holder);
    view.show(composition?.program ?? [], 0);
    const mapping = new MappedComposition(view, holder);

    const now = (): OutputMapping => ({ grid: grid.grid, masks: masks.masks, blend: blending.blend });

    // One request at a time while dragging; the last change is never lost
    let sending = false;
    let waiting = false;
    const send = (): void => {
        touched = true;
        if (sending) {
            waiting = true;
            return;
        }
        sending = true;
        void engine().request('video.setMapping', { id: output.id, mapping: now() }).catch(showError).finally(() => {
            sending = false;
            if (waiting) {
                waiting = false;
                send();
            }
        });
    };

    const apply = (): void => mapping.apply({ ...now(), testPattern, mirror: output.mirror, rotate: output.rotate, name: output.name, port });

    const draw = (): void => {
        const overlay = editing === 'masks' ? masks.overlay() : editing === 'grid' ? grid.overlay() : EMPTY_OVERLAY;
        // Dragged points can catch the points of the other shapes
        const others = [
            ...(editing === 'grid' ? [] : grid.points()),
            ...masks.masks.filter((mask) => editing !== 'masks' || mask.id !== masks.selectedId).flatMap((mask) => mask.points.map((point) => point.at))
        ];
        stage.show({ ...overlay, snap: others });
        apply();
    };

    const test = new Checkbox({ label: t('mapping.testPattern'), checked: testPattern });
    test.onChange((on) => {
        testPattern = on;
        draw();
        void engine().request('video.setTestPattern', { id: output.id, on }).catch(showError);
    });
    for (const part of [grid, masks, blending]) {
        part.onChange(() => {
            draw();
            send();
        });
    }
    // Masks are drawn again at the new size of the picture
    stage.zoom.onChange(apply);
    stage.onPick((id, point) => editing === 'masks' ? masks.pick(id) : grid.pick(point));
    stage.onPress((index) => editing === 'masks' ? masks.press(index) : grid.press(index));
    stage.onMove((index, point) => editing === 'masks' ? masks.move(index, point) : grid.move(index, point));

    masks.element.element.hidden = true;
    blending.element.element.hidden = true;
    const sections = new ChoiceKeys<'grid' | 'masks' | 'blend'>({
        ariaLabel: t('mapping.editing'),
        options: [{ value: 'grid', label: t('mapping.grid') }, { value: 'masks', label: t('mapping.masks') }, { value: 'blend', label: t('mapping.blend') }],
        value: editing
    });
    const hint = new Label({ text: t('mapping.hint'), size: 'small', tone: 'secondary' });
    sections.onChange((value) => {
        editing = value;
        // The blending has no handles to drag
        hint.element.hidden = value === 'blend';
        grid.element.element.hidden = value !== 'grid';
        masks.element.element.hidden = value !== 'masks';
        blending.element.element.hidden = value !== 'blend';
        draw();
    });

    dialog.append(new Stack({
        direction: 'row',
        gap: 12,
        align: 'start',
        classes: ['mapping-editor'],
        children: [
            new Stack({ gap: 8, classes: ['mapping-editor__picture'], children: [stage, mappingViewBar(stage), hint] }),
            new Stack({ gap: 8, classes: ['mapping-editor__side'], children: [sections, test, grid.element, masks.element, blending.element] })
        ]
    }));

    const finish = (restore: boolean): void => {
        if (restore && touched) {
            void engine().request('video.setMapping', { id: output.id, mapping: original }).catch(showError);
        }
        // The test image is a help of the editor only
        if (testPattern) {
            void engine().request('video.setTestPattern', { id: output.id, on: false }).catch(showError);
        }
        mapping.destroy();
        view.destroy();
        dialog.close();
    };
    const cancel = new Key({ label: t('common.cancel') });
    const close = new Key({ label: t('common.apply'), state: 'active' });
    cancel.onPress(() => finish(true));
    close.onPress(() => finish(false));
    dialog.addActions(cancel, close);
    dialog.onCancel(() => finish(false));
    draw();
    dialog.open();
    lockDialog(dialog, lockKeys.video(output.id), [cancel]);
    // The size of the picture is known once the dialog is shown
    view.show(composition?.program ?? [], 0);
}
