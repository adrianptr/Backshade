/**
 * Rectangle of a screen a projector covers: dragged by two opposite corners
 * or moved by its middle over the face of the screen, with the rectangles of
 * the other projectors of the same screen, or typed in numbers. It keeps the
 * shape of the image of the projector.
 */

import { Dialog, Key, Label, NumberField, Stack } from '../../shared/framework/ts/index.js';
import { aspectRatio, coveredRect, type StageProjector } from '../../shared/stage/projector.js';
import type { Crop, MappingPoint } from '../../shared/video/mapping.js';
import { t } from '../i18n/i18n.js';
import { mappingViewBar } from '../sections/video/mapping-view-bar.js';
import { MappingStage } from '../sections/video/mapping-stage.js';

const KEYS = ['x', 'y', 'width'] as const;
const SMALLEST = 0.01;
const round = (value: number): number => Math.round(value * 100000) / 100000;
const within = (value: number, min: number, max: number): number => round(Math.max(min, Math.min(max, value)));
const outline = ({ x, y, width, height }: Crop): string => `M ${x} ${y} h ${width} v ${height} h ${-width} Z`;

/**
 * @param shape - Width and height of the screen
 * @param others - Rectangles of the other projectors of the screen
 * @param done - Called with the rectangle, null for the largest one in the middle
 */
export function openScreenRectDialog(shape: { width: number; height: number }, projector: StageProjector, others: readonly Crop[], done: (rect: Crop | null) => void): void {
    const dialog = new Dialog({ title: t('stage.projector.rectTitle'), size: 'large' });
    const covered = (rect: Crop | null): Crop => coveredRect({ ...projector, rect }, shape.width, shape.height);
    /** Width of the rectangle for a height, both in parts of the screen */
    const wide = (height: number): number => height * aspectRatio(projector.aspect) * shape.height / shape.width;
    let area = covered(projector.rect);
    /** The largest rectangle in the middle, as long as nothing else is chosen */
    let automatic = projector.rect === null;
    const stage = new MappingStage(Math.round(1000 * shape.width), Math.round(1000 * shape.height));
    const fields = new Map(KEYS.map((key) => [key, new NumberField({ label: t(`mapping.crop.${key}`), unit: '%', value: 0, min: 0, max: 100, decimals: 1 })]));
    const draw = (): void => {
        const { x, y, width, height } = area;
        const corner = (point: MappingPoint, number: number): { point: MappingPoint; style: 'corner'; text: string; label: string } =>
            ({ point, style: 'corner', text: String(number), label: t('mapping.corner', { number }) });
        stage.show({
            shapes: [...others.map((other, index) => ({ id: `other-${index}`, selected: false, path: outline(other) })), { id: 'rect', selected: true, path: outline(area) }],
            grid: [],
            guides: [],
            handles: [corner([x, y], 1), corner([x + width, y + height], 2), { point: [x + width / 2, y + height / 2], style: 'point', label: t('matrices.areaMove') }],
            snap: others.flatMap((other): MappingPoint[] => [[other.x, other.y], [other.x + other.width, other.y + other.height]])
        });
        fields.forEach((field, key) => field.setValue(Math.round(area[key] * 1000) / 10));
    };
    /** Takes a left, top and width: the height follows, inside the screen */
    const set = ({ x, y, width }: { x: number; y: number; width: number }): void => {
        const left = within(x, 0, 1 - SMALLEST);
        const top = within(y, 0, 1 - SMALLEST);
        area = covered({ x: left, y: top, width: within(width, SMALLEST, 1 - left), height: 0 });
        automatic = false;
        draw();
    };
    stage.onMove((index, [px, py]) => {
        if (index === 0) {
            // The opposite corner stays
            const right = area.x + area.width;
            const bottom = area.y + area.height;
            const width = within(right - px, SMALLEST, Math.min(right, wide(bottom)));
            set({ x: right - width, y: bottom - width / wide(1), width });
        } else if (index === 1) {
            set({ x: area.x, y: area.y, width: Math.max(px - area.x, wide(py - area.y)) });
        } else {
            set({ x: within(px - area.width / 2, 0, 1 - area.width), y: within(py - area.height / 2, 0, 1 - area.height), width: area.width });
        }
    });
    fields.forEach((field, key) => field.onChange((value) => set({ ...area, [key]: value / 100 })));
    const whole = new Key({ label: t('stage.projector.wholeScreen') });
    whole.onPress(() => {
        area = covered(null);
        automatic = true;
        draw();
    });
    dialog.append(new Stack({
        direction: 'row',
        gap: 12,
        align: 'start',
        classes: ['mapping-editor'],
        children: [
            new Stack({ gap: 8, classes: ['mapping-editor__picture'], children: [stage, mappingViewBar(stage), new Label({ text: t('stage.projector.rectHint'), size: 'small', tone: 'secondary' })] }),
            new Stack({ gap: 8, classes: ['mapping-editor__side'], children: [...fields.values(), whole] })
        ]
    }));
    const cancel = new Key({ label: t('common.cancel') });
    const apply = new Key({ label: t('common.apply'), state: 'active' });
    cancel.onPress(() => dialog.close());
    apply.onPress(() => {
        dialog.close();
        done(automatic ? null : area);
    });
    dialog.addActions(cancel, apply);
    dialog.onCancel(() => dialog.close());
    draw();
    dialog.open();
}
