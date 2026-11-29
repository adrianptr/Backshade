/**
 * Area of a video output shown by a matrix or by a screen of the stage: a rectangle over the program,
 * dragged by two opposite corners or moved by its middle, or typed in
 * numbers. Changes are told at once; Cancel puts back the area of before.
 */

import { create, Dialog, Key, Label, NumberField, Stack } from '../../../shared/framework/ts/index.js';
import { outputPixels, portOf } from '../../../shared/video/surface.js';
import { placePort } from '../../video/port.js';
import type { VideoArea } from '../../../shared/patch/matrix-effect.js';
import type { Crop, MappingPoint } from '../../../shared/video/mapping.js';
import { t } from '../../i18n/i18n.js';
import { engine, isRemote } from '../../transport/engine.js';
import { CompositionView } from '../../video/composition-view.js';
import { mappingViewBar } from '../video/mapping-view-bar.js';
import { MappingStage } from '../video/mapping-stage.js';

const KEYS = ['x', 'y', 'width', 'height'] as const;
/** Smallest side of an area, in parts of the picture */
const SMALLEST = 0.01;

const round = (value: number): number => Math.round(value * 100000) / 100000;
const within = (value: number, min: number, max: number): number => round(Math.max(min, Math.min(max, value)));

export async function openAreaDialog(source: VideoArea, change: (area: Crop) => void, closed: () => void = () => undefined): Promise<void> {
    const [video, compositions, timers] = await Promise.all([
        engine().request('video.get'),
        engine().request('video.getState'),
        engine().request('video.getTimers')
    ]);
    const output = video.outputs.find((item) => item.id === source.output);
    if (output === undefined) {
        return;
    }
    const dialog = new Dialog({ title: t('matrices.areaTitle', { name: output.name }), size: 'large' });
    let area = { ...source.area };

    const pixels = outputPixels(output);
    const stage = new MappingStage(pixels.width, pixels.height);
    const view = new CompositionView([], isRemote());
    view.setGobos(video.gobos, { cue: '', song: '' });
    view.setTimers(video.timers, timers);
    // The part of the surface the output shows
    placePort(view.element, portOf(output, video.surfaces.find((item) => item.id === output.surface) ?? output.area));
    stage.output.prepend(create('div', { classes: ['mapping-stage__port'], children: [view.element] }));
    const layers = compositions[output.surface]?.program ?? [];
    const shown = source.layer === null ? layers : layers.map((layer, index) => index === source.layer ? layer : { ...layer, source: null });

    const fields = new Map(KEYS.map((key) => [key, new NumberField({ label: t(`mapping.crop.${key}`), unit: '%', value: 0, min: 0, max: 100, decimals: 1 })]));
    const draw = (): void => {
        const { x, y, width, height } = area;
        const corner = (point: MappingPoint, number: number): { point: MappingPoint; style: 'corner'; text: string; label: string } =>
            ({ point, style: 'corner', text: String(number), label: t('mapping.corner', { number }) });
        stage.show({
            shapes: [{ id: 'area', selected: true, path: `M ${x} ${y} h ${width} v ${height} h ${-width} Z` }],
            grid: [],
            guides: [],
            handles: [corner([x, y], 1), corner([x + width, y + height], 2), { point: [x + width / 2, y + height / 2], style: 'point', label: t('matrices.areaMove') }]
        });
        fields.forEach((field, key) => field.setValue(Math.round(area[key] * 1000) / 10));
    };
    const set = (next: Crop): void => {
        area = next;
        draw();
        change(area);
    };
    stage.onMove((index, [px, py]) => {
        const right = area.x + area.width;
        const bottom = area.y + area.height;
        if (index === 0) {
            const x = within(px, 0, right - SMALLEST);
            const y = within(py, 0, bottom - SMALLEST);
            set({ x, y, width: round(right - x), height: round(bottom - y) });
        } else if (index === 1) {
            set({ ...area, width: within(px - area.x, SMALLEST, 1 - area.x), height: within(py - area.y, SMALLEST, 1 - area.y) });
        } else {
            set({ ...area, x: within(px - area.width / 2, 0, 1 - area.width), y: within(py - area.height / 2, 0, 1 - area.height) });
        }
    });
    fields.forEach((field, key) => field.onChange((value) => {
        const next = { ...area, [key]: value / 100 };
        const x = within(next.x, 0, 1 - SMALLEST);
        const y = within(next.y, 0, 1 - SMALLEST);
        set({ x, y, width: within(next.width, SMALLEST, 1 - x), height: within(next.height, SMALLEST, 1 - y) });
    }));
    const whole = new Key({ label: t('matrices.areaWhole') });
    whole.onPress(() => set({ x: 0, y: 0, width: 1, height: 1 }));

    dialog.append(new Stack({
        direction: 'row',
        gap: 12,
        align: 'start',
        classes: ['mapping-editor'],
        children: [
            new Stack({ gap: 8, classes: ['mapping-editor__picture'], children: [stage, mappingViewBar(stage), new Label({ text: t('matrices.areaHint'), size: 'small', tone: 'secondary' })] }),
            new Stack({ gap: 8, classes: ['mapping-editor__side'], children: [...fields.values(), whole] })
        ]
    }));

    const finish = (restore: boolean): void => {
        if (restore) {
            change(source.area);
        }
        view.destroy();
        dialog.close();
        closed();
    };
    const cancel = new Key({ label: t('common.cancel') });
    const apply = new Key({ label: t('common.apply'), state: 'active' });
    cancel.onPress(() => finish(true));
    apply.onPress(() => finish(false));
    dialog.addActions(cancel, apply);
    dialog.onCancel(() => finish(false));
    draw();
    dialog.open();
    // The size of the picture is known once the dialog is shown
    view.show(shown, 0);
}
