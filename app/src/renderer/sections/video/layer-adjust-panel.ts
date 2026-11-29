/**
 * Values of the chosen layer of a preset: box, rotation, crop, picture
 * corrections and chroma key, all typed. The box follows the handles on the
 * picture.
 */

import { ChoiceKeys, Key, Label, NumberField, Stack } from '../../../shared/framework/ts/index.js';
import {
    DEFAULT_KEY, FRAME_LIMITS, FULL_FRAME, MAX_CROP, MAX_PICTURE_LEVEL, NO_ADJUST, normalizeAdjust, normalizeFrame,
    type ChromaKey, type LayerAdjust, type LayerFrame
} from '../../../shared/video/layer-adjust.js';
import type { LayerState } from '../../../shared/video/video.js';
import { t } from '../../i18n/i18n.js';
import { ColorSwatch } from '../matrices/color-swatch.js';

const FRAME_FIELDS = ['x', 'y', 'width', 'height'] as const;
const CROP_FIELDS = ['cropLeft', 'cropTop', 'cropRight', 'cropBottom'] as const;
const PICTURE_FIELDS = ['brightness', 'contrast', 'saturation'] as const;

const percent = (value: number): number => Math.round(value * 1000) / 10;

export class LayerAdjustPanel extends Stack {
    private layer: LayerState;
    private content: Stack | null = null;
    private readonly frameFields = new Map<keyof LayerFrame, NumberField>();

    /** @param changed - Told the layer after every change */
    constructor(layer: LayerState, private readonly changed: (layer: LayerState) => void) {
        super({ gap: 8, classes: ['layer-adjust'] });
        this.layer = layer;
        this.build();
    }

    get frame(): LayerFrame {
        return this.layer.frame ?? FULL_FRAME;
    }

    /** A box moved by the handles */
    setFrame(frame: LayerFrame): void {
        this.update({ frame: normalizeFrame(frame) });
        this.frameFields.forEach((field, key) => field.setValue(key === 'rotation' ? frame.rotation : percent(frame[key])));
    }

    private update(change: Partial<LayerState>): void {
        const next = { ...this.layer, ...change };
        // What changes nothing is not kept
        if (next.frame === undefined) {
            delete next.frame;
        }
        if (next.adjust === undefined) {
            delete next.adjust;
        }
        this.layer = next;
        this.changed(next);
    }

    private adjust(change: Partial<LayerAdjust>): void {
        this.update({ adjust: normalizeAdjust({ ...(this.layer.adjust ?? NO_ADJUST), ...change }) });
    }

    private build(): void {
        const adjust = this.layer.adjust ?? NO_ADJUST;
        const box = FRAME_FIELDS.map((key) => {
            const limits = key === 'x' || key === 'y' ? FRAME_LIMITS.position : FRAME_LIMITS.size;
            const field = new NumberField({ label: t(`video.frame.${key}`), unit: '%', value: percent(this.frame[key]), min: limits.min * 100, max: limits.max * 100, decimals: 1 });
            field.onChange((value) => this.update({ frame: normalizeFrame({ ...this.frame, [key]: value / 100 }) }));
            this.frameFields.set(key, field);
            return field;
        });
        const rotation = new NumberField({ label: t('video.frame.rotation'), unit: t('matrices.degrees'), value: this.frame.rotation, min: -180, max: 180 });
        rotation.onChange((value) => this.update({ frame: normalizeFrame({ ...this.frame, rotation: value }) }));
        this.frameFields.set('rotation', rotation);

        const crop = CROP_FIELDS.map((key) => {
            const field = new NumberField({ label: t(`video.crop.${key}`), unit: '%', value: percent(adjust[key]), min: 0, max: MAX_CROP * 100, decimals: 1 });
            field.onChange((value) => this.adjust({ [key]: value / 100 }));
            return field;
        });
        const picture = PICTURE_FIELDS.map((key) => {
            const field = new NumberField({ label: t(`video.picture.${key}`), unit: '%', value: percent(adjust[key]), min: 0, max: MAX_PICTURE_LEVEL * 100 });
            field.onChange((value) => this.adjust({ [key]: value / 100 }));
            return field;
        });

        let key: ChromaKey = adjust.key ?? DEFAULT_KEY;
        const changeKey = (change: Partial<ChromaKey>): void => {
            key = { ...key, ...change };
            this.adjust({ key });
        };
        const color = new ColorSwatch(t('video.keyColor'), key.color);
        color.onChange((value) => changeKey({ color: value }));
        const level = (name: 'threshold' | 'smoothness'): NumberField => {
            const field = new NumberField({ label: t(`video.key.${name}`), unit: '%', value: percent(key[name]), min: 0, max: 100 });
            field.onChange((value) => changeKey({ [name]: value / 100 }));
            return field;
        };
        const keyFields = new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [color, level('threshold'), level('smoothness')] });
        keyFields.element.hidden = adjust.key === null;
        const keyed = new ChoiceKeys<'no' | 'yes'>({
            label: t('video.chromaKey'),
            options: [{ value: 'no', label: t('matrix.snakeNo') }, { value: 'yes', label: t('matrix.snakeYes') }],
            value: adjust.key === null ? 'no' : 'yes'
        });
        keyed.onChange((value) => {
            keyFields.element.hidden = value === 'no';
            this.adjust({ key: value === 'yes' ? key : null });
        });

        const reset = new Key({ label: t('video.resetLayer') });
        reset.onPress(() => {
            this.update({ frame: undefined, adjust: undefined });
            this.clear();
            this.build();
        });

        const row = (...children: Array<NumberField | Stack | ChoiceKeys<'no' | 'yes'>>): Stack => new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children });
        this.content = new Stack({
            gap: 8,
            children: [
                row(...box, rotation),
                new Label({ text: t('video.cropTitle'), size: 'small' }),
                row(...crop),
                row(...picture),
                row(keyed, keyFields),
                new Stack({ direction: 'row', gap: 8, children: [reset] })
            ]
        });
        this.append(this.content);
    }

    private clear(): void {
        this.content?.destroy();
        this.frameFields.clear();
    }
}
