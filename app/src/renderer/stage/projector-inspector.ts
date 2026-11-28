/**
 * Part of the inspector for a projector: lens, shift, brightness, shape of
 * the image, aim and the video output it projects.
 */

import { Label, NumberField, SelectField, Stack } from '../../framework/ts/index.js';
import { LENS_PRESETS, PROJECTOR_ASPECTS, PROJECTOR_LIMITS, aspectRatio, type ProjectorAspect, type StageProjector } from '../../shared/stage/projector.js';
import type { StageVector } from '../../shared/stage/stage.js';
import type { VideoOutputConfig } from '../../shared/video/video.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { aimOf, rotationFor } from '../../shared/stage/aim.js';

export interface ProjectorState {
    projector: StageProjector;
    rotation: StageVector;
    /** Distance of the surface in front, null for none */
    distance: number | null;
    outputs: readonly VideoOutputConfig[];
}

export function projectorControls(state: ProjectorState, change: (part: { projector?: StageProjector; rotation?: StageVector }) => void): Stack {
    let projector = state.projector;
    let aim = aimOf(state.rotation);
    const set = (part: Partial<StageProjector>): void => {
        projector = { ...projector, ...part };
        change({ projector });
    };
    const lens = new SelectField<string>({
        label: t('stage.projector.lens'),
        options: [
            ...LENS_PRESETS.map((preset) => ({ value: String(preset.throwRatio), label: t(`stage.projector.lenses.${preset.id}`, { ratio: preset.throwRatio }) })),
            { value: '', label: t('stage.projector.lenses.custom') }
        ],
        value: LENS_PRESETS.some((preset) => preset.throwRatio === projector.throwRatio) ? String(projector.throwRatio) : ''
    });
    lens.onChange((value) => {
        if (value !== '') {
            set({ throwRatio: Number(value) });
        }
    });
    const ratio = new NumberField({ label: t('stage.projector.throwRatio'), value: projector.throwRatio, min: PROJECTOR_LIMITS.throwRatio.min, max: PROJECTOR_LIMITS.throwRatio.max, decimals: 2 });
    ratio.onChange((value) => set({ throwRatio: value }));
    const shift = (key: 'shiftX' | 'shiftY'): NumberField => {
        const field = new NumberField({ label: t(`stage.projector.${key}`), unit: '%', value: Math.round(projector[key] * 100), min: PROJECTOR_LIMITS[key].min * 100, max: PROJECTOR_LIMITS[key].max * 100 });
        field.onChange((value) => set({ [key]: value / 100 }));
        return field;
    };
    const lumens = new NumberField({ label: t('stage.projector.lumens'), value: projector.lumens, min: PROJECTOR_LIMITS.lumens.min, max: PROJECTOR_LIMITS.lumens.max });
    lumens.onChange((value) => set({ lumens: value }));
    const aspect = new SelectField<ProjectorAspect>({ label: t('stage.projector.aspect'), options: PROJECTOR_ASPECTS.map((value) => ({ value, label: value })), value: projector.aspect });
    aspect.onChange((value) => set({ aspect: value }));
    const turn = (key: 'pan' | 'tilt'): NumberField => {
        const field = new NumberField({ label: t(`stage.projector.${key}`), unit: t('matrices.degrees'), value: aim[key], min: key === 'pan' ? -180 : -90, max: key === 'pan' ? 180 : 90, decimals: 1 });
        field.onChange((value) => {
            aim = { ...aim, [key]: value };
            change({ rotation: rotationFor(aim.pan, aim.tilt) });
        });
        return field;
    };
    const output = new SelectField<string>({
        label: t('timeline.videoOutput'),
        options: [{ value: '', label: t('timeline.noOutput') }, ...state.outputs.map((item) => ({ value: item.id, label: item.name }))],
        value: state.outputs.some((item) => item.id === projector.output) ? projector.output : ''
    });
    output.onChange((value) => set({ output: value }));
    const format = new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 2 });
    const width = state.distance === null ? null : state.distance / projector.throwRatio;
    const row = (...children: NumberField[]): Stack => new Stack({ direction: 'row', gap: 8, wrap: true, children });
    return new Stack({
        gap: 8,
        children: [
            new Label({
                text: width === null ? t('stage.projector.noSurface') : t('stage.projector.image', { width: format.format(width), height: format.format(width / aspectRatio(projector.aspect)), distance: format.format(state.distance ?? 0) }),
                size: 'small',
                tone: 'secondary'
            }),
            output, lens, ratio, row(shift('shiftX'), shift('shiftY')), lumens, aspect, row(turn('pan'), turn('tilt'))
        ]
    });
}
