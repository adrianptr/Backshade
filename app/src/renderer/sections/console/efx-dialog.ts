/**
 * Creates or changes an EFX (a movement effect of moving heads): the shape,
 * the fixtures and groups it moves, size, rotation, speed (or beats of the
 * shared tempo), direction, mode, the offset between fixtures, the centre
 * and the fades, with a preview of the path where the heads run. Presets save
 * the parameters to reuse them; the shapes of the user have their own dialog.
 */

import { Checkbox, ChoiceKeys, Dialog, Key, Label, NumberField, PathEditor, Panel, SelectField, Stack, TextField } from '../../../shared/framework/ts/index.js';
import {
    EFX_DIRECTIONS,
    EFX_MODES,
    EFX_NAME_MAX_LENGTH,
    EFX_RANGES,
    EFX_SHAPES,
    newEfx,
    type Efx,
    type EfxPreset,
    type ShowEfx
} from '../../../shared/efx/efx.js';
import { cyclesRun, efxOffset, pathPosition } from '../../../shared/efx/efx-math.js';
import type { FixtureGroup } from '../../../shared/patch/groups.js';
import type { PatchEntry } from '../../../shared/transport/engine-api.js';
import { lockKeys } from '../../../shared/locks/edit-locks.js';
import { askChoice } from '../../dialogs/ask-choice.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { lockDialog } from '../../show/edit-lock.js';
import { engine } from '../../transport/engine.js';
import { openEfxShapesDialog } from './efx-shapes-dialog.js';

/** Preview refresh, in milliseconds */
const PREVIEW_MS = 50;
/** Most heads drawn on the preview */
const PREVIEW_MARKS = 16;

const SHAPES_NEW = '__new__';

/**
 * Opens the dialog.
 * @param slot - Place of the EFX
 * @param efx - EFX to change, or null to create one
 */
export function openEfxDialog(slot: number, efx: Efx | null): void {
    void Promise.all([engine().request('efx.get'), engine().request('patch.get'), engine().request('patch.getGroups')])
        .then(([show, fixtures, groups]) => build(slot, efx, show, fixtures, groups))
        .catch(showError);
}

function build(slot: number, original: Efx | null, show: ShowEfx, patch: PatchEntry[], groups: FixtureGroup[]): void {
    const base = original ?? newEfx(crypto.randomUUID(), slot, t('efx.defaultName', { slot }));
    const dialog = new Dialog({ title: t('efx.dialogTitle', { code: `E${slot}` }), size: 'wide' });
    let presets: EfxPreset[] = show.presets;
    let shapes = show.shapes;

    const name = new TextField({ label: t('efx.name'), value: base.name, maxLength: EFX_NAME_MAX_LENGTH });
    const shape = new SelectField<string>({ label: t('efx.shape'), options: [], value: base.shape });
    const editShapes = new Key({ label: t('efx.editShapes'), icon: 'pencil' });
    const lissajousA = new NumberField({ label: t('efx.lissajousA'), value: base.lissajous.a, min: EFX_RANGES.lissajous.min, max: EFX_RANGES.lissajous.max });
    const lissajousB = new NumberField({ label: t('efx.lissajousB'), value: base.lissajous.b, min: EFX_RANGES.lissajous.min, max: EFX_RANGES.lissajous.max });
    const lissajousPhase = new NumberField({ label: t('efx.lissajousPhase'), value: base.lissajous.phase, min: 0, max: 360, unit: t('efx.degrees') });
    const lissajous = new Stack({ direction: 'row', gap: 8, wrap: true, children: [lissajousA, lissajousB, lissajousPhase] });

    const percent = (value: number): number => Math.round(value * 100);
    const width = new NumberField({ label: t('efx.width'), value: percent(base.width), min: 0, max: 100, unit: '%' });
    const height = new NumberField({ label: t('efx.height'), value: percent(base.height), min: 0, max: 100, unit: '%' });
    const rotation = new NumberField({ label: t('efx.rotation'), value: base.rotation, min: EFX_RANGES.rotation.min, max: EFX_RANGES.rotation.max, unit: t('efx.degrees') });
    const spread = new NumberField({ label: t('efx.spread'), value: percent(base.spread), min: 0, max: 100, unit: '%' });
    const speed = new NumberField({ label: t('efx.speed'), value: base.speed, min: EFX_RANGES.speed.min, max: EFX_RANGES.speed.max, decimals: 1, unit: t('efx.cyclesUnit') });
    const beats = new NumberField({ label: t('efx.beats'), value: base.beats, min: EFX_RANGES.beats.min, max: EFX_RANGES.beats.max, decimals: 2 });
    const tempo = new ChoiceKeys<'own' | 'shared'>({
        label: t('efx.tempoSource'),
        options: [{ value: 'own', label: t('efx.tempoOwn') }, { value: 'shared', label: t('efx.tempoShared') }],
        value: base.followTempo ? 'shared' : 'own'
    });
    const direction = new SelectField<Efx['direction']>({ label: t('efx.directionLabel'), options: EFX_DIRECTIONS.map((item) => ({ value: item, label: t(`efx.direction.${item}`) })), value: base.direction });
    const mode = new SelectField<Efx['mode']>({ label: t('efx.modeLabel'), options: EFX_MODES.map((item) => ({ value: item, label: t(`efx.mode.${item}`) })), value: base.mode });
    const fadeIn = new NumberField({ label: t('efx.fadeIn'), value: base.fadeIn, min: EFX_RANGES.fade.min, max: EFX_RANGES.fade.max, decimals: 1, unit: t('efx.secondsUnit') });
    const fadeOut = new NumberField({ label: t('efx.fadeOut'), value: base.fadeOut, min: EFX_RANGES.fade.min, max: EFX_RANGES.fade.max, decimals: 1, unit: t('efx.secondsUnit') });
    const centre = new SelectField<'current' | 'fixed'>({
        label: t('efx.centre'),
        options: [{ value: 'current', label: t('efx.centreCurrent') }, { value: 'fixed', label: t('efx.centreFixed') }],
        value: base.centre.mode
    });
    const centrePan = new NumberField({ label: t('efx.centrePan'), value: percent(base.centre.pan), min: 0, max: 100, unit: '%' });
    const centreTilt = new NumberField({ label: t('efx.centreTilt'), value: percent(base.centre.tilt), min: 0, max: 100, unit: '%' });
    const centrePosition = new Stack({ direction: 'row', gap: 8, wrap: true, children: [centrePan, centreTilt] });

    // Fixtures and groups moved: only the heads (and the fixtures of a group)
    const movers = patch.filter((item) => item.category === 'movingHead' || item.category === 'scanner' || item.category === null);
    const chosenFixtures = new Set(base.fixtures);
    const chosenGroups = new Set(base.groups);
    const groupChecks = groups.map((group) => ({ id: group.id, check: new Checkbox({ label: `${group.number} ${group.name}`, checked: chosenGroups.has(group.id) }) }));
    const fixtureChecks = movers.map((item) => ({ id: item.id, check: new Checkbox({ label: item.name, checked: chosenFixtures.has(item.id) }) }));
    const targets = new Panel({ title: t('efx.fixtures'), classes: ['efx-targets'] });
    targets.append(
        ...(groupChecks.length > 0 ? [new Label({ text: t('efx.groups'), tone: 'secondary', size: 'small' }), ...groupChecks.map((item) => item.check)] : []),
        new Label({ text: t('efx.heads'), tone: 'secondary', size: 'small' }),
        ...(fixtureChecks.length > 0 ? fixtureChecks.map((item) => item.check) : [new Label({ text: t('efx.noHeads'), tone: 'secondary', size: 'small' })])
    );

    // Presets of parameters
    const preset = new SelectField<string>({ ariaLabel: t('efx.presets'), options: [], value: '' });
    const presetName = new TextField({ label: t('efx.presetName'), value: '', maxLength: EFX_NAME_MAX_LENGTH });
    const applyPreset = new Key({ label: t('efx.applyPreset') });
    const savePreset = new Key({ label: t('efx.savePreset'), icon: 'save' });
    const deletePreset = new Key({ label: t('efx.deletePreset'), icon: 'trash-2', armed: true });

    const preview = new PathEditor({ label: t('efx.preview') });

    /** The EFX as the fields show it (fixtures and groups as chosen) */
    const read = (): Efx => ({
        ...base,
        name: name.value.trim() || base.name,
        shape: shape.value,
        lissajous: { a: Math.round(lissajousA.value), b: Math.round(lissajousB.value), phase: lissajousPhase.value },
        fixtures: fixtureChecks.filter((item) => item.check.checked).map((item) => item.id),
        groups: groupChecks.filter((item) => item.check.checked).map((item) => item.id),
        width: width.value / 100,
        height: height.value / 100,
        rotation: rotation.value,
        speed: speed.value,
        followTempo: tempo.value === 'shared',
        beats: beats.value,
        direction: direction.value,
        mode: mode.value,
        spread: spread.value / 100,
        centre: { mode: centre.value, pan: centrePan.value / 100, tilt: centreTilt.value / 100 },
        fadeIn: fadeIn.value,
        fadeOut: fadeOut.value
    });

    const fill = (source: EfxPreset): void => {
        shape.setValue(source.shape);
        lissajousA.setValue(source.lissajous.a);
        lissajousB.setValue(source.lissajous.b);
        lissajousPhase.setValue(source.lissajous.phase);
        width.setValue(percent(source.width));
        height.setValue(percent(source.height));
        rotation.setValue(source.rotation);
        spread.setValue(percent(source.spread));
        speed.setValue(source.speed);
        beats.setValue(source.beats);
        tempo.setValue(source.followTempo ? 'shared' : 'own');
        direction.setValue(source.direction);
        mode.setValue(source.mode);
        fadeIn.setValue(source.fadeIn);
        fadeOut.setValue(source.fadeOut);
        centre.setValue(source.centre.mode);
        centrePan.setValue(percent(source.centre.pan));
        centreTilt.setValue(percent(source.centre.tilt));
        showParts();
    };

    const shapeOptions = (): Array<{ value: string; label: string }> => [
        ...EFX_SHAPES.map((item) => ({ value: item, label: t(`efx.shapes.${item}`) })),
        ...shapes.map((item) => ({ value: item.id, label: item.name })),
        { value: SHAPES_NEW, label: t('efx.newShape') }
    ];
    const presetOptions = (): Array<{ value: string; label: string }> => [
        { value: '', label: t('efx.noPreset') },
        ...presets.map((item) => ({ value: item.id, label: item.name }))
    ];
    const showParts = (): void => {
        lissajous.element.hidden = shape.value !== 'lissajous';
        speed.element.hidden = tempo.value === 'shared';
        beats.element.hidden = tempo.value === 'own';
        centrePosition.element.hidden = centre.value !== 'fixed';
        applyPreset.setDisabled(preset.value === '');
        deletePreset.setDisabled(preset.value === '');
    };
    shape.setOptions(shapeOptions(), base.shape);
    preset.setOptions(presetOptions(), '');
    showParts();

    const openShapes = (id: string | null): void => openEfxShapesDialog(id, (saved) => {
        void engine().request('efx.get').then((latest) => {
            shapes = latest.shapes;
            shape.setOptions(shapeOptions(), saved ?? 'circle');
            showParts();
        }).catch(showError);
    });
    shape.onChange((value) => {
        if (value === SHAPES_NEW) {
            shape.setValue(shapes[0]?.id ?? 'circle');
            openShapes(null);
            return;
        }
        showParts();
    });
    editShapes.onPress(() => openShapes(shapes.find((item) => item.id === shape.value)?.id ?? null));
    for (const field of [tempo, centre, preset]) {
        field.onChange(showParts);
    }
    applyPreset.onPress(() => {
        const chosen = presets.find((item) => item.id === preset.value);
        if (chosen !== undefined) {
            fill(chosen);
        }
    });
    const storePresets = async (next: EfxPreset[], shown: string): Promise<void> => {
        try {
            const latest = await engine().request('efx.get');
            await engine().request('efx.set', { efx: { ...latest, presets: next } });
            presets = next;
            preset.setOptions(presetOptions(), shown);
            showParts();
        } catch (error) {
            await showError(error);
        }
    };
    savePreset.onPress(() => {
        const { slot: _slot, fixtures: _fixtures, groups: _groups, ...parameters } = read();
        const label = presetName.value.trim() || t('efx.presetDefaultName', { number: presets.length + 1 });
        const saved: EfxPreset = { ...parameters, id: crypto.randomUUID(), name: label };
        presetName.setValue('');
        void storePresets([...presets, saved], saved.id);
    });
    deletePreset.onPress(() => {
        const id = preset.value;
        void storePresets(presets.filter((item) => item.id !== id), '');
    });

    // Preview: the path and the heads running along it
    const startedAt = performance.now();
    const draw = (): void => {
        const current = read();
        const custom = shapes.find((item) => item.id === current.shape);
        const outline = Array.from({ length: 96 }, (_, index) => efxOffset(current, custom, index / 96, 1)).map(([x, y]): [number, number] => [x * 2, y * 2]);
        preview.setLine(outline);
        const count = Math.min(PREVIEW_MARKS, Math.max(1, current.fixtures.length + current.groups.length === 0 ? 1 : current.fixtures.length + current.groups.length));
        const cycles = cyclesRun(current, (performance.now() - startedAt) / 1000, current.followTempo ? { bpm: 120, beats: ((performance.now() - startedAt) / 1000) * 2 } : null);
        preview.setMarks(Array.from({ length: count }, (_, index) => {
            const { u } = pathPosition(current, cycles - (index * current.spread) / count);
            const [x, y] = efxOffset(current, custom, u, 1);
            return [x * 2, y * 2] as const;
        }));
    };
    draw();
    const timer = window.setInterval(draw, PREVIEW_MS);
    dialog.onClose(() => window.clearInterval(timer));

    const remove = new Key({ label: t('common.delete'), icon: 'trash-2', armed: true });
    const cancel = new Key({ label: t('common.cancel') });
    const apply = new Key({ label: t('common.apply'), state: 'active' });
    remove.setDisabled(original === null);
    remove.onPress(() => void (async () => {
        const choice = await askChoice(t('efx.deleteTitle'), t('efx.deleteConfirm', { name: base.name }), [
            { id: 'cancel', label: t('common.cancel') },
            { id: 'delete', label: t('common.delete'), destructive: true, primary: true }
        ]);
        if (choice !== 'delete') {
            return;
        }
        try {
            const latest = await engine().request('efx.get');
            await engine().request('efx.set', { efx: { ...latest, efx: latest.efx.filter((item) => item.id !== base.id) } });
            dialog.close();
        } catch (error) {
            await showError(error);
        }
    })());
    cancel.onPress(() => dialog.close());
    apply.onPress(() => void (async () => {
        try {
            const latest = await engine().request('efx.get');
            const next = read();
            await engine().request('efx.set', { efx: { ...latest, efx: [...latest.efx.filter((item) => item.id !== next.id && item.slot !== next.slot), next] } });
            dialog.close();
        } catch (error) {
            await showError(error);
        }
    })());

    dialog.append(
        new Stack({
            direction: 'row',
            gap: 12,
            wrap: true,
            align: 'start',
            children: [
                new Stack({
                    gap: 8,
                    classes: ['efx-form'],
                    children: [
                        name,
                        new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [shape, editShapes] }),
                        lissajous,
                        new Stack({ direction: 'row', gap: 8, wrap: true, children: [width, height, rotation, spread] }),
                        tempo,
                        new Stack({ direction: 'row', gap: 8, wrap: true, children: [speed, beats, direction, mode] }),
                        new Stack({ direction: 'row', gap: 8, wrap: true, children: [fadeIn, fadeOut, centre] }),
                        centrePosition,
                        new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [preset, applyPreset, deletePreset] }),
                        new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [presetName, savePreset] })
                    ]
                }),
                new Stack({ gap: 8, children: [preview, new Label({ text: t('efx.previewHint'), tone: 'secondary', size: 'small' })] }),
                targets
            ]
        })
    );
    dialog.addActions(remove, cancel, apply);
    dialog.onCancel(() => dialog.close());
    dialog.open();
    name.focus();
    lockDialog(dialog, lockKeys.efx(base.id), [cancel]);
}
