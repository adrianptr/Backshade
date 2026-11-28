/**
 * Editor of the stage of the open show: the toolbar, what can be added on
 * the left, the 3D view and the selected object on the right. It follows the
 * patch and the access of the operator.
 */

import { ChoiceKeys, Key, Label, Spacer, Stack } from '../../framework/ts/index.js';
import type { CustomModel } from '../../shared/stage/custom-model.js';
import { MAX_PROJECTORS, PROJECTOR_MODEL, newProjector } from '../../shared/stage/projector.js';
import { isScreenModel, screenWidth, type StageScreen } from '../../shared/stage/screen.js';
import type { StageObject, StageVector } from '../../shared/stage/stage.js';
import type { VideoOutputConfig } from '../../shared/video/video.js';
import type { PatchEntry } from '../../shared/transport/engine-api.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';
import { editCustomModel, importCustomModel } from './custom-model-actions.js';
import { useCustomModels } from './custom-models.js';
import { defaultModel } from './default-model.js';
import type { ModelInfo } from './model-library.js';
import { StageDocument } from './stage-document.js';
import * as edits from './stage-edits.js';
import { StageHandles, type HandleMode } from './stage-handles.js';
import { StageInspector, type InspectorAction } from './stage-inspector.js';
import { StageLibraryPanel } from './stage-library-panel.js';
import { StageLiveBar } from './stage-live-bar.js';
import { HAZE_STRENGTH, readLiveSettings } from './stage-live-settings.js';
import { StageLive } from './stage-live.js';
import { StageScene } from './stage-scene.js';
import { StageScreens } from './stage-screens.js';
import { StageProjectors } from './stage-projectors.js';
import { askChoice } from '../dialogs/ask-choice.js';
import { askScreen } from './screen-dialog.js';
import { STAGE_CAMERAS, StageView, VIEW_TOOLS, type StageCamera, type ViewTool } from './stage-view.js';

/** Setting up the stage, or watching it follow the output */
type StageMode = 'setup' | 'live';

export class StageEditor extends Stack {
    /** Bundled models and those imported into the show */
    private readonly models: Map<string, ModelInfo>;
    private readonly document = new StageDocument();
    private readonly view = new StageView();
    private readonly scene: StageScene;
    private readonly handles: StageHandles;
    private readonly library: StageLibraryPanel;
    private readonly inspector: StageInspector;
    private readonly undoKey = new Key({ label: t('stage.undo') });
    private readonly redoKey = new Key({ label: t('stage.redo') });
    private readonly modeKeys: ChoiceKeys<HandleMode>;
    private readonly tools: ChoiceKeys<ViewTool>;
    private readonly readOnly = new Label({ text: t('stage.readOnly'), tone: 'secondary' });
    private fixtures: PatchEntry[] = [];
    private readonly live: StageLive;
    private readonly screens: StageScreens;
    private readonly projectors: StageProjectors;
    private outputs: VideoOutputConfig[] = [];
    private readonly liveBar: StageLiveBar;
    private mode: StageMode = 'setup';
    /** Brightness of the pyramids of the projectors in the live view */
    private haze = 0;
    private editable = false;
    /** Personal library of imported models */
    private libraryModels: CustomModel[] = [];
    private camera: StageCamera = 'free';

    constructor(models: readonly ModelInfo[]) {
        super({ gap: 12, classes: ['stage-editor'] });
        this.models = new Map(models.map((model) => [model.id, model]));
        this.scene = new StageScene(this.models, () => {
            this.handles.refresh();
            this.screens.update(this.document.objects);
            this.projectors.update(this.document.objects);
            // The distance of a projector from its surface is known now
            if (this.document.objects.some((object) => object.id === this.handles.selection && object.projector !== null)) {
                this.render();
            }
        });
        this.view.scene.add(this.scene.root);
        this.handles = new StageHandles(this.view, this.scene);
        this.screens = new StageScreens(this.view, this.scene);
        this.projectors = new StageProjectors(this.view, this.scene, (id) => this.screens.picture(id));
        this.screens.onChange(() => this.projectors.refresh());
        this.track(() => this.projectors.dispose());
        this.track(() => this.screens.setLive(false));
        this.track(engine().on('video.changed', () => void this.loadOutputs().catch(showError)));
        this.library = new StageLibraryPanel(models);
        this.inspector = new StageInspector(models);
        const settings = readLiveSettings();
        this.live = new StageLive(this.view, this.scene, this.models, settings);
        this.liveBar = new StageLiveBar(settings);
        this.haze = settings.beams ? HAZE_STRENGTH[settings.haze] : 0;
        this.liveBar.onChange((next) => {
            this.live.configure(next);
            this.haze = next.beams ? HAZE_STRENGTH[next.haze] : 0;
            this.showProjectors();
        });
        this.live.onRate(({ rate, level }) => this.liveBar.showRate(rate, level));
        const modes = new ChoiceKeys<StageMode>({
            ariaLabel: t('stage.mode'),
            options: [{ value: 'setup', label: t('stage.setup') }, { value: 'live', label: t('stage.live') }],
            value: this.mode
        });
        modes.onChange((mode) => this.setStageMode(mode));
        this.track(() => this.live.stop());
        this.track(engine().on('fixtures.changed', () => this.live.forgetDefinitions()));

        const cameras = new ChoiceKeys<StageCamera>({
            ariaLabel: t('stage.camera'),
            options: STAGE_CAMERAS.map((value) => ({ value, label: t(`stage.cameras.${value}`) })),
            value: this.camera
        });
        cameras.onChange((camera) => {
            this.camera = camera;
            this.view.setCamera(camera, this.scene.root);
        });
        this.tools = new ChoiceKeys<ViewTool>({
            ariaLabel: t('stage.tool'),
            options: VIEW_TOOLS.map((value) => ({ value, label: t(`stage.tools.${value}`) })),
            value: 'select'
        });
        this.tools.onChange((tool) => this.applyTool(tool));
        this.modeKeys = new ChoiceKeys<HandleMode>({
            ariaLabel: t('stage.handles'),
            options: [{ value: 'translate', label: t('stage.move') }, { value: 'rotate', label: t('stage.rotate') }],
            value: 'translate'
        });
        this.modeKeys.onChange((mode) => this.handles.setMode(mode));

        this.append(
            new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [modes, cameras, this.tools, new Spacer(), this.readOnly, this.liveBar, this.modeKeys, this.undoKey, this.redoKey] }),
            new Stack({ direction: 'row', gap: 8, classes: ['stage-editor__body'], children: [this.library, this.view, this.inspector] })
        );
        this.bind();
    }

    /** Reads the stage and the patch of the open show; a new show frames its content */
    async load(newShow: boolean): Promise<void> {
        this.fixtures = await engine().request('patch.get');
        await this.document.load(newShow);
        this.libraryModels = await engine().request('stage.listLibraryModels');
        this.showImported();
        await this.live.update(this.document.objects, this.fixtures);
        await this.loadOutputs();
        if (newShow) {
            this.handles.select(null);
            await this.scene.sync(this.document.objects);
            this.view.setCamera(this.camera, this.scene.root);
        }
    }

    private showProjectors(): void {
        this.projectors.setLive(this.mode === 'live', this.haze * 0.5);
    }

    private async loadOutputs(): Promise<void> {
        this.outputs = (await engine().request('video.get')).outputs;
        await this.screens.load();
        this.render();
    }

    setEditable(editable: boolean): void {
        this.editable = editable;
        this.handles.setEditable(editable && this.mode === 'setup');
        this.render();
    }

    /** Stops the live view, when the editor is not shown */
    suspend(): void {
        this.live.stop();
        this.screens.setLive(false);
    }

    /** Takes the live view up again, if it was chosen */
    resume(): void {
        if (this.mode === 'live') {
            this.live.start();
            this.screens.setLive(true);
        }
    }

    private setStageMode(mode: StageMode): void {
        this.mode = mode;
        this.handles.select(null);
        this.handles.setEditable(this.editable && mode === 'setup');
        if (mode === 'live') {
            this.live.start();
        } else {
            this.live.stop();
        }
        this.screens.setLive(mode === 'live');
        this.showProjectors();
        this.render();
    }

    private bind(): void {
        this.track(this.document.onChange(() => {
            this.showImported();
            void this.scene.sync(this.document.objects)
                .then(() => this.live.update(this.document.objects, this.fixtures))
                .catch(showError);
            if (this.handles.selection !== null && !this.document.objects.some((object) => object.id === this.handles.selection)) {
                this.handles.select(null);
            }
            this.render();
        }));
        this.handles.onSelect((id) => {
            if (id !== null && this.mode === 'live') {
                this.handles.select(null);
                return;
            }
            this.render();
        });
        // While dragging, what hangs from a truss follows it
        this.handles.onMove((change) => {
            queueMicrotask(() => this.projectors.refresh());
            for (const object of edits.transform(this.document.objects, change.id, change.position, change.rotation)) {
                if (object.hungOn === change.id) {
                    this.scene.place(object);
                }
            }
        });
        this.handles.onRelease((change) => this.document.apply(edits.transform(this.document.objects, change.id, change.position, change.rotation)));
        this.handles.setHeights((id) => {
            const object = this.document.objects.find((item) => item.id === id);
            return object === undefined ? null : edits.liftOf(object, this.models);
        });
        // While the arrow is dragged, the stand and what is on it follow
        this.handles.onLift((change) => {
            for (const object of edits.setHeight(this.document.objects, change.id, change.height, this.models)) {
                if (object.id === change.id || object.hungOn === change.id) {
                    this.scene.place(object);
                }
            }
            this.handles.refresh();
        });
        this.handles.onLifted((change) => this.document.apply(edits.setHeight(this.document.objects, change.id, change.height, this.models)));
        this.library.onAdd((model) => void this.addModel(model).catch(showError));
        this.library.onImport(() => void importCustomModel());
        this.library.onEdit((id) => {
            const there = this.document.models.find((item) => item.id === id);
            const model = there ?? this.libraryModels.find((item) => item.id === id);
            if (model !== undefined) {
                void editCustomModel(model, there === undefined ? 'library' : 'show');
            }
        });
        this.library.onPlace((fixture) => void defaultModel(fixture).then((model) => this.add(model, fixture.id)));
        this.inspector.onAction((action) => this.act(action));
        this.inspector.onScreen((screen) => this.change((objects, id) => objects.map((object) => object.id === id ? { ...object, screen } : object)));
        this.inspector.onProjector((part) => this.change((objects, id) => objects.map((object) => object.id !== id ? object : {
            ...object,
            projector: part.projector ?? object.projector,
            rotation: part.rotation ?? object.rotation
        })));
        this.inspector.onModel((model) => this.change((objects, id) => objects.map((object) => object.id === id ? { ...object, model } : object)));
        this.undoKey.onPress(() => this.document.undo());
        this.redoKey.onPress(() => this.document.redo());
        this.listen(document, 'keydown', (event) => this.shortcut(event));
    }

    private showImported(): void {
        useCustomModels(this.models, this.document.models);
        this.library.setImported(this.document.models, this.libraryModels);
    }

    /** Places a model; one of the personal library is first copied into the show */
    private async addModel(id: string): Promise<void> {
        if (this.editable && !this.document.models.some((item) => item.id === id) && this.libraryModels.some((item) => item.id === id)) {
            await engine().request('stage.useLibraryModel', { id });
            await this.document.load(false);
        }
        if (id === PROJECTOR_MODEL) {
            this.addProjector();
            return;
        }
        if (isScreenModel(id)) {
            const screen = this.editable ? await askScreen(id) : null;
            if (screen !== null) {
                this.add(id, null, screen);
            }
            return;
        }
        this.add(id, null);
    }

    /** No more projectors than those that can be drawn */
    private fullOfProjectors(): boolean {
        const full = this.document.objects.filter((object) => object.projector !== null).length >= MAX_PROJECTORS;
        if (full) {
            void askChoice(t('stage.models.projector'), t('stage.projector.tooMany', { count: MAX_PROJECTORS }), [{ id: 'ok', label: t('common.ok'), primary: true }]);
        }
        return full;
    }

    private addProjector(): void {
        if (this.editable && !this.fullOfProjectors()) {
            const object = { ...edits.newObject(PROJECTOR_MODEL, edits.freeSpot(this.document.objects, this.view.centre, 0.5)), projector: newProjector() };
            // In front of the stage, looking at it from above the floor
            const [x, , z] = object.position;
            this.document.apply([...this.document.objects, { ...object, position: [x, 1.4, edits.snap(z + 4)] }]);
            this.handles.select(object.id);
        }
    }

    private add(model: string, fixture: string | null, screen: StageScreen | null = null): void {
        if (!this.editable || (fixture !== null && this.document.objects.some((object) => object.fixture === fixture))) {
            return;
        }
        const width = screen === null ? this.models.get(model)?.width ?? 0.6 : screenWidth(screen);
        const object = { ...edits.newObject(model, edits.freeSpot(this.document.objects, this.view.centre, width), fixture), screen };
        this.document.apply([...this.document.objects, object]);
        this.handles.select(object.id);
    }

    private change(operation: (objects: readonly StageObject[], id: string) => StageObject[]): void {
        const id = this.handles.selection;
        if (this.editable && id !== null) {
            this.document.apply(operation(this.document.objects, id));
        }
    }

    private act(action: InspectorAction): void {
        const source = this.document.objects.find((object) => object.id === this.handles.selection);
        if (action === 'duplicate' && source !== undefined && source.fixture === null) {
            if (source.projector !== null && this.fullOfProjectors()) {
                return;
            }
            const [x, y, z] = source.position;
            const copy = { ...edits.newObject(source.model, [x, y, edits.snap(z + 0.6)]), rotation: source.rotation, height: source.height, screen: source.screen, projector: source.projector };
            this.document.apply([...this.document.objects, copy]);
            this.handles.select(copy.id);
        } else if (action === 'remove') {
            this.change(edits.remove);
        } else if (action === 'hang') {
            this.change((objects, id) => edits.hang(objects, id, this.models));
        } else if (action === 'mount') {
            this.change((objects, id) => edits.mount(objects, id, this.models));
        } else if (action === 'detach') {
            this.change(edits.detach);
        }
    }

    private applyTool(tool: ViewTool): void {
        this.tools.setValue(tool);
        this.view.setTool(tool);
        this.handles.setSelecting(tool === 'select');
    }

    /** Keys of the view, also with a read only or live stage: O, H, Z, Space and Shift+Z */
    private viewShortcut(event: KeyboardEvent, key: string): boolean {
        const tool = ({ o: 'orbit', h: 'pan', z: 'zoom', ' ': 'select' } as const)[key as 'o' | 'h' | 'z' | ' '];
        if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) {
            return false;
        }
        if (key === 'z' && event.shiftKey) {
            this.view.frameContent(this.scene.root);
        } else if (tool !== undefined) {
            this.applyTool(tool);
        } else if (key === 'escape' && this.view.surface.dataset.tool !== 'select') {
            this.applyTool('select');
        } else {
            return false;
        }
        event.preventDefault();
        return true;
    }

    private shortcut(event: KeyboardEvent): void {
        const key = event.key.toLowerCase();
        const command = event.ctrlKey || event.metaKey;
        if (this.viewShortcut(event, key)) {
            return;
        }
        if (command && key === 's') {
            event.preventDefault();
            void engine().request('show.save').catch(showError);
        } else if (event.target instanceof HTMLSelectElement || !this.editable || this.mode === 'live') {
            return;
        } else if (command && (key === 'y' || (key === 'z' && event.shiftKey))) {
            this.document.redo();
        } else if (command && key === 'z') {
            this.document.undo();
        } else if (key === 'delete' || key === 'backspace') {
            this.act('remove');
        } else if (key === 'escape') {
            this.handles.select(null);
        }
    }

    private render(): void {
        const objects = this.document.objects;
        const placed = new Set(objects.map((object) => object.fixture));
        const selected = objects.find((object) => object.id === this.handles.selection) ?? null;
        const editing = this.editable && this.mode === 'setup';
        this.library.element.hidden = !editing;
        this.inspector.element.hidden = this.mode === 'live';
        this.liveBar.element.hidden = this.mode !== 'live';
        this.library.setFixtures(this.fixtures.filter((fixture) => !placed.has(fixture.id)));
        this.inspector.show({
            outputs: this.outputs,
            distance: selected === null ? null : this.projectors.distance(selected.id),
            mappable: objects.filter((object) => object.fixture === null && object.projector === null),
            view: () => this.view.camera.position.toArray().map((value) => Math.round(value * 100) / 100) as StageVector,
            object: selected,
            fixture: this.fixtures.find((fixture) => fixture.id === selected?.fixture) ?? null,
            editable: this.editable,
            hasTruss: objects.some((object) => edits.canHang(this.models.get(object.model))),
            hasStand: objects.some((object) => edits.topOf(object, this.models) !== null),
            height: selected === null ? null : edits.liftOf(selected, this.models),
            mounted: objects.some((object) => object.id === selected?.hungOn && selected !== null && edits.topOf(object, this.models) !== null
                && Math.abs(selected.position[0] - object.position[0]) < 0.01 && Math.abs(selected.position[2] - object.position[2]) < 0.01)
        });
        this.readOnly.element.hidden = this.editable || this.mode === 'live';
        this.modeKeys.element.hidden = !editing;
        this.undoKey.element.hidden = !editing;
        this.redoKey.element.hidden = !editing;
        this.undoKey.setDisabled(!this.document.canUndo);
        this.redoKey.setDisabled(!this.document.canRedo);
    }
}
