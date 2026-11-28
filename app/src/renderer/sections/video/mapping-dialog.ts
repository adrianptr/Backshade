/**
 * Videomapping editor of an output: its surfaces (corners, grid, what they
 * show and the part of the picture they take), its masks, its edge blending
 * and the test image. Every change is sent at once, so it is seen on the
 * output; Cancel puts back the mapping of before. Presets are saved at once
 * and are not undone by Cancel.
 */

import { Checkbox, ChoiceKeys, Dialog, Key, Label, ListItem, NumberField, SelectField, Stack, TextField } from '../../../framework/ts/index.js';
import { CORNER_MARGIN, FULL_CORNERS, FULL_CROP, MAX_SURFACES, MESH_POINTS, homography, normalizeSurfaces, regularMesh, resampleMesh, unproject, type Crop, type MappingPoint, type MappingSurface, type Mesh } from '../../../shared/video/mapping.js';
import { mappingOf, type OutputMapping } from '../../../shared/video/mapping-preset.js';
import type { OutputComposition, ShowVideo, VideoOutputConfig } from '../../../shared/video/video.js';
import type { StageObject } from '../../../shared/stage/stage.js';
import type { TimerState } from '../../../shared/video/show-timer.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';
import { CompositionView } from '../../video/composition-view.js';
import { MappedComposition } from '../../video/mapped-composition.js';
import { MappingBlend } from './mapping-blend.js';
import { projectorAdjust } from './mapping-projector.js';
import { MappingMasks } from './mapping-masks.js';
import { MappingPresets } from './mapping-presets.js';
import { EMPTY_OVERLAY, MappingStage } from './mapping-stage.js';
import { surfaceOverlay, surfacePoints, type MappingHandles } from './mapping-surface-overlay.js';
import { mappingViewBar } from './mapping-view-bar.js';

/** Corners of a new surface: smaller than the output and a little aside of the one before */
function newCorners(index: number): MappingSurface['corners'] {
    const shift = 0.05 * (index % 5);
    return FULL_CORNERS.map(([x, y]) => [0.2 + x * 0.5 + shift, 0.2 + y * 0.5 + shift]) as MappingSurface['corners'];
}

export async function openMappingDialog(output: VideoOutputConfig): Promise<void> {
    const [video, compositions, timers, tests, current, stage] = await Promise.all([
        engine().request('video.get'),
        engine().request('video.getState'),
        engine().request('video.getTimers'),
        engine().request('video.getTestPatterns'),
        engine().request('video.getMapping', { id: output.id }),
        engine().request('stage.get')
    ]);
    show(video.outputs.find((item) => item.id === output.id) ?? output, current, video, compositions[output.id], timers, tests.includes(output.id), stage.objects);
}

function show(output: VideoOutputConfig, current: { mapping: OutputMapping; preset: string | null }, video: ShowVideo, composition: OutputComposition | undefined, timers: Record<string, TimerState>, testing: boolean, objects: readonly StageObject[]): void {
    const projectors = objects.filter((object) => object.projector !== null);
    const dialog = new Dialog({ title: t('mapping.title', { name: output.name }), size: 'large' });
    // The mapping on the output: a recalled preset, or the one of the show
    const masks = new MappingMasks(structuredClone(current.mapping.masks));
    const blending = new MappingBlend(structuredClone(current.mapping.blend));
    /** What is edited */
    let editing: 'surfaces' | 'masks' | 'blend' | 'presets' = 'surfaces';
    let surfaces = structuredClone(current.mapping.surfaces);
    /** Something was sent to the output, so Cancel has to put it back */
    let touched = false;
    let selected: string | null = surfaces[0]?.id ?? null;
    let testPattern = testing;
    let handles: MappingHandles = 'corners';

    const stage = new MappingStage(output.width, output.height);
    const view = new CompositionView();
    view.setGobos(video.gobos, { cue: '', song: '' });
    view.setTimers(video.timers, timers);
    stage.output.append(view.element);
    view.show(composition?.program ?? [], 0);
    const mapping = new MappedComposition(view, stage.output);

    const list = new Stack({ gap: 4 });
    let rows = new Stack({ gap: 4 });
    let details = new Stack({ gap: 8 });
    const detailArea = new Stack();
    list.append(rows);

    const now = (): OutputMapping => ({ surfaces, masks: masks.masks, blend: blending.blend });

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

    const draw = (morph = 0): void => {
        const overlay = editing === 'masks' ? masks.overlay() : editing === 'surfaces' ? surfaceOverlay(surfaces, selected, handles) : EMPTY_OVERLAY;
        // Dragged points can catch the points of the other shapes
        const others = [
            ...surfaces.filter((surface) => editing !== 'surfaces' || surface.id !== selected).flatMap(surfacePoints),
            ...masks.masks.filter((mask) => editing !== 'masks' || mask.id !== masks.selectedId).flatMap((mask) => mask.points.map((point) => point.at))
        ];
        stage.show({ ...overlay, snap: others });
        mapping.apply({ ...now(), testPattern, name: output.name }, morph);
    };

    const presets = new MappingPresets(output.id, output.presets, current.preset, now);
    presets.onRecall((preset) => {
        touched = true;
        surfaces = structuredClone(preset.surfaces);
        masks.set(structuredClone(preset.masks));
        blending.set(structuredClone(preset.blend));
        selected = surfaces[0]?.id ?? null;
        handles = 'corners';
        refresh(preset.morph);
    });

    const change = (part: Partial<MappingSurface>): void => {
        surfaces = surfaces.map((surface) => surface.id === selected ? { ...surface, ...part } : surface);
        draw();
        send();
    };

    const renderList = (): void => {
        rows.destroy();
        rows = new Stack({
            gap: 4,
            children: surfaces.map((surface, index) => {
                const item = new ListItem({ children: [new Label({ text: `${index + 1}. ${surface.name}`, size: 'small' })] });
                item.setSelected(surface.id === selected);
                item.onPress(() => choose(surface.id));
                return item;
            })
        });
        list.append(rows);
        add.setDisabled(surfaces.length >= MAX_SURFACES);
    };

    const renderDetails = (): void => {
        details.destroy();
        details = new Stack({ gap: 8 });
        detailArea.append(details);
        const surface = surfaces.find((item) => item.id === selected);
        if (surface === undefined) {
            details.append(new Label({ text: t('mapping.none'), size: 'small', tone: 'secondary' }));
            return;
        }
        const name = new TextField({ label: t('mapping.name'), value: surface.name, maxLength: 60 });
        name.onInput((value) => {
            change({ name: value });
            renderList();
        });
        const source = new SelectField<string>({
            label: t('mapping.source'),
            options: [{ value: 'program', label: t('mapping.program') }, ...Array.from({ length: output.layers }, (_, index) => ({ value: String(index), label: t('mapping.layer', { number: index + 1 }) }))],
            value: String(surface.source)
        });
        source.onChange((value) => change({ source: value === 'program' ? 'program' : Number(value) }));
        const crop = (key: keyof Crop): NumberField => {
            const current = surfaces.find((item) => item.id === selected)?.crop ?? FULL_CROP;
            const field = new NumberField({ label: t(`mapping.crop.${key}`), unit: '%', value: Math.round(current[key] * 1000) / 10, min: 0, max: 100, decimals: 1 });
            field.onChange((value) => {
                const now = surfaces.find((item) => item.id === selected);
                if (now !== undefined) {
                    change({ crop: normalizeSurfaces([{ ...now, crop: { ...now.crop, [key]: value / 100 } }])[0].crop });
                }
            });
            return field;
        };
        const reset = new Key({ label: t(handles === 'mesh' ? 'mapping.resetMesh' : 'mapping.resetCorners') });
        reset.onPress(() => {
            const mesh = surfaces.find((item) => item.id === selected)?.mesh;
            change(handles === 'mesh' && mesh !== undefined ? { mesh: regularMesh(mesh.columns, mesh.rows) } : { corners: structuredClone(FULL_CORNERS) });
        });
        const grid = new Checkbox({ label: t('mapping.mesh'), checked: surface.mesh !== undefined });
        grid.onChange((on) => {
            handles = on ? 'mesh' : 'corners';
            change({ mesh: on ? resampleMesh(undefined, 4, 4) : undefined });
            renderDetails();
        });
        const meshControls = (mesh: Mesh): Stack => {
            const side = (key: 'columns' | 'rows'): SelectField<string> => {
                const field = new SelectField<string>({
                    label: t(`mapping.${key}`),
                    options: Array.from({ length: MESH_POINTS.max - MESH_POINTS.min + 1 }, (_, index) => ({ value: String(MESH_POINTS.min + index), label: String(MESH_POINTS.min + index) })),
                    value: String(mesh[key])
                });
                field.onChange((value) => {
                    const now = surfaces.find((item) => item.id === selected)?.mesh;
                    if (now !== undefined) {
                        change({ mesh: resampleMesh(now, key === 'columns' ? Number(value) : now.columns, key === 'rows' ? Number(value) : now.rows) });
                    }
                });
                return field;
            };
            const moving = new ChoiceKeys<MappingHandles>({
                ariaLabel: t('mapping.handles'),
                options: [{ value: 'corners', label: t('mapping.corners') }, { value: 'mesh', label: t('mapping.points') }],
                value: handles
            });
            moving.onChange((value) => {
                handles = value;
                refresh();
            });
            return new Stack({ gap: 8, children: [moving, new Stack({ direction: 'row', gap: 8, children: [side('columns'), side('rows')] })] });
        };
        const remove = new Key({ label: t('mapping.remove'), icon: 'trash-2' });
        remove.onPress(() => {
            surfaces = surfaces.filter((item) => item.id !== selected);
            selected = surfaces[0]?.id ?? null;
            handles = 'corners';
            refresh();
            send();
        });
        const three = surface.three === undefined ? [] : [
            new Label({ text: t('mapping.threeHint'), size: 'small', tone: 'secondary' }),
            ...projectors.filter((object) => object.id === surface.three?.projector).map((object) => projectorAdjust(object))
        ];
        details.append(
            name,
            source,
            ...three,
            grid,
            ...(surface.mesh === undefined ? [] : [meshControls(surface.mesh)]),
            new Label({ text: t('mapping.cropTitle'), size: 'small' }),
            new Stack({ direction: 'row', gap: 8, wrap: true, children: [crop('x'), crop('y'), crop('width'), crop('height')] }),
            new Stack({ direction: 'row', gap: 8, wrap: true, children: [reset, remove] })
        );
    };

    const refresh = (morph = 0): void => {
        renderList();
        renderDetails();
        draw(morph);
    };

    const choose = (id: string): void => {
        selected = id;
        if (surfaces.find((item) => item.id === id)?.mesh === undefined) {
            handles = 'corners';
        }
        refresh();
    };

    const add = new Key({ label: t('mapping.add'), icon: 'plus' });
    add.onPress(() => {
        // The first surface covers the output, as it was
        const surface: MappingSurface = {
            id: crypto.randomUUID(),
            name: t('mapping.surface', { number: surfaces.length + 1 }),
            source: 'program',
            corners: surfaces.length === 0 ? structuredClone(FULL_CORNERS) : newCorners(surfaces.length),
            crop: { ...FULL_CROP }
        };
        surfaces = [...surfaces, surface];
        selected = surface.id;
        handles = 'corners';
        refresh();
        send();
    });
    // Surfaces that show what a projector of the stage sees of its mapped objects
    const mappers = projectors.filter((object) => (object.projector?.mapped.length ?? 0) > 0);
    const addThree = new SelectField<string>({
        label: t('mapping.addThree'),
        options: [{ value: '', label: mappers.length === 0 ? t('mapping.noThree') : t('mapping.chooseProjector') }, ...mappers.map((object, index) => ({ value: object.id, label: t('mapping.projectorNumber', { number: index + 1, count: object.projector?.mapped.length ?? 0 }) }))],
        value: ''
    });
    addThree.onChange((id) => {
        if (id === '' || surfaces.length >= MAX_SURFACES) {
            return;
        }
        const surface: MappingSurface = {
            id: crypto.randomUUID(),
            name: t('mapping.threeSurface', { number: surfaces.length + 1 }),
            source: 'program',
            corners: structuredClone(FULL_CORNERS),
            crop: { ...FULL_CROP },
            three: { projector: id }
        };
        surfaces = [...surfaces, surface];
        selected = surface.id;
        handles = 'corners';
        addThree.setOptions([{ value: '', label: t('mapping.chooseProjector') }, ...mappers.map((object, index) => ({ value: object.id, label: t('mapping.projectorNumber', { number: index + 1, count: object.projector?.mapped.length ?? 0 }) }))], '');
        refresh();
        send();
    });
    const test = new Checkbox({ label: t('mapping.testPattern'), checked: testPattern });
    test.onChange((on) => {
        testPattern = on;
        draw();
        void engine().request('video.setTestPattern', { id: output.id, on }).catch(showError);
    });
    masks.onChange(() => {
        draw();
        send();
    });
    blending.onChange(() => {
        draw();
        send();
    });
    // Masks are drawn again at the new size of the picture
    stage.zoom.onChange(() => mapping.apply({ ...now(), testPattern, name: output.name }));
    stage.onPick((id) => editing === 'masks' ? masks.pick(id) : choose(id));
    stage.onPress((index) => {
        if (editing === 'masks') {
            masks.press(index);
        }
    });
    // A corner stays near the output; a point of the grid is kept in the surface it bends
    const limit = ([x, y]: MappingPoint): MappingPoint =>
        [x, y].map((value) => Math.round(Math.max(-CORNER_MARGIN, Math.min(1 + CORNER_MARGIN, value)) * 100000) / 100000) as MappingPoint;
    stage.onMove((index, point) => {
        if (editing === 'masks') {
            masks.move(index, point);
            return;
        }
        const surface = surfaces.find((item) => item.id === selected);
        if (surface === undefined) {
            return;
        }
        if (handles === 'corners') {
            change({ corners: surface.corners.map((corner, at) => at === index ? limit(point) : corner) as MappingSurface['corners'] });
            return;
        }
        const matrix = homography(surface.corners);
        const { mesh } = surface;
        if (matrix !== null && mesh !== undefined) {
            change({ mesh: { ...mesh, points: mesh.points.map((old, at) => at === index ? limit(unproject(matrix, point)) : old) } });
        }
    });

    const surfacePanel = new Stack({ gap: 8, children: [add, addThree, list, detailArea] });
    masks.element.element.hidden = true;
    blending.element.element.hidden = true;
    presets.element.element.hidden = true;
    const sections = new ChoiceKeys<'surfaces' | 'masks' | 'blend' | 'presets'>({
        ariaLabel: t('mapping.editing'),
        options: [{ value: 'surfaces', label: t('mapping.surfaces') }, { value: 'masks', label: t('mapping.masks') }, { value: 'blend', label: t('mapping.blend') }, { value: 'presets', label: t('mapping.presets') }],
        value: editing
    });
    const hint = new Label({ text: t('mapping.hint'), size: 'small', tone: 'secondary' });
    sections.onChange((value) => {
        editing = value;
        // The blending and the presets have no handles to drag
        hint.element.hidden = value === 'blend' || value === 'presets';
        presets.element.element.hidden = value !== 'presets';
        surfacePanel.element.hidden = value !== 'surfaces';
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
            new Stack({ gap: 8, classes: ['mapping-editor__side'], children: [sections, test, surfacePanel, masks.element, blending.element, presets.element] })
        ]
    }));

    const finish = (restore: boolean): void => {
        if (restore && touched) {
            void engine().request('video.setMapping', { id: output.id, mapping: mappingOf(output) })
                .then(() => current.preset === null ? undefined : engine().request('video.recallPreset', { id: output.id, preset: current.preset }))
                .catch(showError);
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
    refresh();
    dialog.open();
    // The size of the picture is known once the dialog is shown
    view.show(composition?.program ?? [], 0);
}
