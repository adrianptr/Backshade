/**
 * One layer of a video preset: source (a video or an image of the project
 * media, a video input of the computer, a solid color, or nothing), quality and frame rate
 * of an input, color of a solid color, opacity, fit and repeat. Every change
 * is told to the preset editor at once.
 */

import { ChoiceKeys, Key, Label, LinearSlider, SelectField, Stack } from '../../../shared/framework/ts/index.js';
import type { MediaItem } from '../../../shared/transport/engine-api.js';
import type { ShowTimer } from '../../../shared/video/show-timer.js';
import type { TextGobo } from '../../../shared/video/text-gobo.js';
import {
    INPUT_FRAME_RATES,
    INPUT_QUALITIES,
    LAYER_FITS,
    type InputQuality,
    type LayerFit,
    type LayerSource,
    type LayerState,
    type VideoInput
} from '../../../shared/video/video.js';
import { t } from '../../i18n/i18n.js';
import { ColorSwatch } from '../matrices/color-swatch.js';

/** Value of the source select: "video:file", "image:file", "input:device" or empty */
function sourceValue(source: LayerSource | null): string {
    if (source === null) {
        return '';
    }
    switch (source.kind) {
        case 'input': return `input:${source.device}`;
        case 'gobo': return `gobo:${source.gobo}`;
        case 'timer': return `timer:${source.timer}`;
        case 'color': return 'color:';
        default: return `${source.kind}:${source.file}`;
    }
}

export class LayerRow extends Stack {
    private readonly source: SelectField<string>;
    private readonly quality: SelectField<InputQuality>;
    private readonly frameRate: SelectField<string>;
    private readonly inputRow: Stack;
    private readonly opacity: LinearSlider;
    private readonly fit: SelectField<LayerFit>;
    private readonly loop: ChoiceKeys<'no' | 'yes'>;
    private readonly color: ColorSwatch;
    private layer: LayerState;
    /** Chooses this layer for the handles and the values below */
    readonly place: Key;

    constructor(
        index: number,
        layer: LayerState,
        media: readonly MediaItem[],
        inputs: readonly VideoInput[],
        gobos: readonly TextGobo[],
        timers: readonly ShowTimer[],
        changed: (layer: LayerState) => void,
        /** The Gobo section: no files nor inputs, only colors, gobos and timers (the one already there stays) */
        reduced = false
    ) {
        super({ direction: 'row', gap: 8, align: 'end', wrap: true, classes: ['video-layer'] });
        this.layer = layer;
        const current = layer.source;
        const files = reduced ? [] : media.filter((item) => item.kind === 'video' || (item.kind === 'image' && !item.file.toLowerCase().endsWith('.svg')));
        // An input not connected now stays in the list with its name
        const listed = reduced ? [] : inputs;
        const knownInputs = current?.kind === 'input' && !listed.some((input) => input.id === current.device)
            ? [...listed, { id: current.device, label: current.label }]
            : listed;
        this.source = new SelectField<string>({
            ariaLabel: t('video.layerSource', { number: index + 1 }),
            options: [
                { value: '', label: t('video.noSource') },
                { value: 'color:', label: t('video.solidColor') },
                ...files.map((item) => ({ value: `${item.kind}:${item.file}`, label: item.name })),
                ...(reduced && (current?.kind === 'video' || current?.kind === 'image') ? [{ value: `${current.kind}:${current.file}`, label: current.file }] : []),
                ...knownInputs.map((input) => ({ value: `input:${input.id}`, label: t('video.inputName', { name: input.label || input.id.slice(0, 8) }) })),
                ...gobos.map((gobo) => ({ value: `gobo:${gobo.id}`, label: t('video.goboName', { name: gobo.name }) })),
                ...timers.map((timer) => ({ value: `timer:${timer.id}`, label: t('video.timerName', { name: timer.name }) }))
            ],
            value: sourceValue(current)
        });
        this.quality = new SelectField<InputQuality>({
            ariaLabel: t('video.quality'),
            options: INPUT_QUALITIES.map((quality) => ({ value: quality, label: quality })),
            value: current?.kind === 'input' ? current.quality : '1080p'
        });
        this.frameRate = new SelectField<string>({
            ariaLabel: t('video.frameRate'),
            options: INPUT_FRAME_RATES.map((rate) => ({ value: String(rate), label: t('video.fps', { rate }) })),
            value: String(current?.kind === 'input' ? current.frameRate : 30)
        });
        this.inputRow = new Stack({ direction: 'row', gap: 8, children: [this.quality, this.frameRate] });
        this.opacity = new LinearSlider({ label: t('video.opacity'), value: layer.opacity });
        this.fit = new SelectField<LayerFit>({
            ariaLabel: t('video.fit'),
            options: LAYER_FITS.map((fit) => ({ value: fit, label: t(`matrices.fits.${fit}`) })),
            value: layer.fit
        });
        this.loop = new ChoiceKeys<'no' | 'yes'>({
            ariaLabel: t('audio.loop'),
            options: [{ value: 'no', label: t('video.once') }, { value: 'yes', label: t('audio.loop') }],
            value: layer.loop ? 'yes' : 'no'
        });

        this.color = new ColorSwatch(t('video.solidColor'), current?.kind === 'color' ? current.color : '#000000');
        let color = current?.kind === 'color' ? current.color : '#000000';
        this.place = new Key({ label: t('video.placeLayer') });
        const send = (change: Partial<LayerState>): void => {
            this.layer = { ...this.layer, ...change };
            this.showKind();
            changed(this.layer);
        };
        const chosenSource = (): LayerSource | null => {
            const value = this.source.value;
            const at = value.indexOf(':');
            const kind = value.slice(0, at);
            const rest = value.slice(at + 1);
            if (value === '') {
                return null;
            }
            if (kind === 'color') {
                return { kind, color };
            }
            if (kind === 'timer') {
                return { kind: 'timer', timer: rest };
            }
            if (kind === 'gobo') {
                return { kind: 'gobo', gobo: rest };
            }
            if (kind === 'input') {
                const input = knownInputs.find((item) => item.id === rest);
                return { kind: 'input', device: rest, label: input?.label ?? '', quality: this.quality.value, frameRate: Number(this.frameRate.value) };
            }
            return { kind: kind === 'video' ? 'video' : 'image', file: rest };
        };
        this.source.onChange(() => send({ source: chosenSource() }));
        this.quality.onChange(() => send({ source: chosenSource() }));
        this.frameRate.onChange(() => send({ source: chosenSource() }));
        this.color.onChange((next) => {
            color = next;
            send({ source: chosenSource() });
        });
        this.opacity.onChange((opacity) => send({ opacity }));
        this.fit.onChange((fit) => send({ fit }));
        this.loop.onChange((value) => send({ loop: value === 'yes' }));
        this.append(
            new Label({ text: t('video.layer', { number: index + 1 }), tone: 'secondary', size: 'small' }),
            this.source,
            this.color,
            this.inputRow,
            new Stack({ gap: 4, children: [new Label({ text: t('video.opacity'), size: 'small' }), this.opacity] }),
            this.fit,
            this.loop,
            this.place
        );
        this.showKind();
    }

    /** The layer placed or adjusted elsewhere: the row keeps it */
    setPlacing(layer: LayerState): void {
        const next = { ...this.layer };
        delete next.frame;
        delete next.adjust;
        this.layer = { ...next, ...(layer.frame === undefined ? {} : { frame: layer.frame }), ...(layer.adjust === undefined ? {} : { adjust: layer.adjust }) };
    }

    /** Input settings only for inputs, repeat only for videos */
    private showKind(): void {
        this.inputRow.element.hidden = this.layer.source?.kind !== 'input';
        this.color.element.hidden = this.layer.source?.kind !== 'color';
        this.loop.element.hidden = this.layer.source?.kind !== 'video';
    }
}
