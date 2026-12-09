/**
 * Video section: the switcher and the presets. Keys choose an output surface
 * and the outputs placed in it, with their settings. For the chosen surface
 * the preview (the preset prepared) and the program (what goes out) are shown
 * side by side, in its proportions. A preset is put in preview with its key
 * and Take or the T-bar bring it to program with the chosen transition. The
 * presets are composed below.
 * The same section serves the Gobo context (decided by the human on
 * 2026-11-29): only simple screens, no mapping nor layout, presets of colors,
 * text gobos and timers.
 */

import { Key, Label, Panel, Stack, } from '../../../shared/framework/ts/index.js';
import type { MediaItem } from '../../../shared/transport/engine-api.js';
import type { TimerState } from '../../../shared/video/show-timer.js';
import type { GoboContext } from '../../../shared/video/text-gobo.js';
import type { OutputComposition, ShowVideo, VideoInput, VideoOutputConfig } from '../../../shared/video/video.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { markEdit } from '../../show/edit-access.js';
import { showCovers } from '../../show/operator-store.js';
import { engine, isRemote } from '../../transport/engine.js';
import { CompositionView } from '../../video/composition-view.js';
import { GoboPanel } from './gobo-panel.js';
import { SwitchedComposition } from '../../video/switched-composition.js';
import { LayoutEditor } from './layout-editor.js';
import { PresetPanel } from './preset-panel.js';
import { SwitcherControls } from './switcher-controls.js';
import { openMappingDialog } from './mapping-dialog.js';
import { TimerPanel } from './timer-panel.js';
import { openOutputDialog } from './output-dialog.js';
import { openSurfaceDialog } from './surface-dialog.js';
import { openSimpleSurfaceDialog } from './simple-surface-dialog.js';
import type { VideoSurface } from '../../../shared/video/surface.js';

interface Monitor {
    title: Label;
}

export class VideoSection extends Stack {
    private readonly surfaceKeys = new Stack({ direction: 'row', gap: 8, wrap: true });
    private readonly surfaceSettings: Key;
    private readonly outputKeys = new Stack({ direction: 'row', gap: 8, wrap: true });
    private readonly outputRow: Stack;
    private readonly addOutput: Key;
    private readonly settings: Key;
    private readonly mapping: Key;
    private readonly empty: Label;
    private readonly body = new Stack({ gap: 8 });
    private readonly switcher = new SwitcherControls();
    private keys: Key[] = [];
    private monitors: { preview: Monitor & { view: CompositionView }; program: Monitor & { view: SwitchedComposition } } | null = null;
    private grid: Stack | null = null;
    private video: ShowVideo = { surfaces: [], outputs: [], presets: [], gobos: [], timers: [] };
    private presetPanel: PresetPanel | null = null;
    private readonly layout = new LayoutEditor();
    private sendKeys: Array<{ id: string | null; key: Key }> = [];
    private timerStates: Record<string, TimerState> = {};
    private timerPanel: TimerPanel | null = null;
    private context: GoboContext = { cue: '', song: '' };
    private goboPanel: GoboPanel | null = null;
    private compositions: Record<string, OutputComposition> = {};
    private media: MediaItem[] = [];
    private inputs: VideoInput[] = [];
    /** Chosen surface, and chosen output in it */
    private selected: string | null = null;
    private selectedOutput: string | null = null;
    private outputButtons: Key[] = [];

    /** @param gobo - The section of the Gobo context */
    constructor(private readonly gobo = false) {
        super({ gap: 12, classes: ['video-section'] });
        const addSimple = new Key({ label: t('video.addSimple'), icon: 'plus' });
        addSimple.onPress(() => void openSimpleSurfaceDialog(t('video.surfaceName', { number: this.video.surfaces.length + 1 }), (surface) => {
            this.selected = surface;
        }).catch(showError));
        const addSurface = new Key({ label: t('video.addSurface'), icon: 'plus' });
        addSurface.onPress(() => void engine().request('video.addSurface', { name: t('video.surfaceName', { number: this.video.surfaces.length + 1 }) })
            .then((video) => {
                this.selected = video.surfaces[video.surfaces.length - 1]?.id ?? null;
            }).catch(showError));
        this.surfaceSettings = new Key({ label: t('video.surfaceSettings'), icon: 'settings' });
        this.surfaceSettings.onPress(() => {
            const surface = this.surface();
            if (surface !== null) {
                openSurfaceDialog(surface, this.video.outputs);
            }
        });
        const add = new Key({ label: t('video.addOutput'), icon: 'plus' });
        add.onPress(() => {
            const surface = this.surface();
            if (surface !== null) {
                void engine().request('video.addOutput', { name: t('video.defaultName', { number: this.video.outputs.length + 1 }), surface: surface.id })
                    .then((video) => {
                        this.selectedOutput = video.outputs[video.outputs.length - 1]?.id ?? null;
                    }).catch(showError);
            }
        });
        this.settings = new Key({ label: t('video.settings'), icon: 'settings' });
        this.settings.onPress(() => {
            const output = this.output();
            if (output !== null) {
                void openOutputDialog(output, this.video.surfaces);
            }
        });
        this.mapping = new Key({ label: t('mapping.open'), icon: 'grid-3x3' });
        this.mapping.onPress(() => {
            const output = this.output();
            if (output !== null) {
                void openMappingDialog(output).catch(showError);
            }
        });
        // Gobo: simple screens only
        addSurface.element.hidden = gobo;
        markEdit(addSimple, addSurface, this.surfaceSettings, add, this.settings, this.mapping);
        this.empty = new Label({ text: t('video.empty'), tone: 'secondary' });

        const header = new Panel({ title: t('video.surfaces') });
        this.addOutput = add;
        this.outputRow = new Stack({
            direction: 'row',
            gap: 8,
            align: 'center',
            wrap: true,
            children: [new Label({ text: t('video.outputs'), size: 'small', tone: 'secondary' }), this.outputKeys, add, this.settings, this.mapping]
        });
        header.append(new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [this.surfaceKeys, addSimple, addSurface, this.surfaceSettings] }), this.outputRow, this.empty);
        this.layout.onSelect((id) => {
            this.selectedOutput = id;
            this.render();
        });
        markEdit(this.layout.element);
        this.append(header, this.layout, this.body, this.switcher);
        this.presetPanel = new PresetPanel(gobo || showCovers('gobo'), gobo);
        this.append(this.presetPanel);
        this.timerPanel = new TimerPanel();
        this.goboPanel = new GoboPanel();
        this.goboPanel.element.hidden = !(gobo || showCovers('gobo'));
        this.append(this.timerPanel, this.goboPanel);
        this.track(engine().on('video.timersChanged', ({ states }) => {
            this.timerStates = states;
            this.monitors?.preview.view.setTimers(this.video.timers, states);
            this.monitors?.program.view.setTimers(this.video.timers, states);
            this.timerPanel?.applyStates(states);
            this.presetPanel?.setTimerStates(states);
        }));

        this.track(engine().on('video.changed', () => void this.load()));
        this.track(engine().on('video.stateChanged', ({ compositions }) => this.applyState(compositions)));
        this.track(engine().on('media.changed', () => void this.load()));
        void this.load();
    }

    private surface(): VideoSurface | null {
        const shown = this.surfaces();
        return shown.find((item) => item.id === this.selected) ?? shown[0] ?? null;
    }

    /** The Gobo section works on simple screens only */
    private surfaces(): VideoSurface[] {
        return this.gobo ? this.video.surfaces.filter((item) => item.simple !== undefined) : this.video.surfaces;
    }

    private outputsOfSurface(): VideoOutputConfig[] {
        const surface = this.surface();
        return this.video.outputs.filter((output) => output.surface === surface?.id);
    }

    private output(): VideoOutputConfig | null {
        const outputs = this.outputsOfSurface();
        return outputs.find((item) => item.id === this.selectedOutput) ?? outputs[0] ?? null;
    }

    private async load(): Promise<void> {
        try {
            [this.video, this.compositions, this.media, this.inputs, this.timerStates] = await Promise.all([
                engine().request('video.get'),
                engine().request('video.getState'),
                engine().request('media.list'),
                engine().request('video.listInputs'),
                engine().request('video.getTimers')
            ]);
        } catch (error) {
            await showError(error);
            return;
        }
        this.render();
    }

    private render(): void {
        const surface = this.surface();
        this.selected = surface?.id ?? null;
        const output = this.output();
        this.selectedOutput = output?.id ?? null;
        this.keys.forEach((key) => key.destroy());
        this.keys = this.surfaces().map((item) => {
            const key = new Key({ label: item.name, icon: 'video', state: item.id === this.selected ? 'active' : 'normal' });
            // Lit when an output of it is on
            key.setArmed(this.video.outputs.some((other) => other.surface === item.id && other.enabled && other.kind !== 'virtual'));
            key.onPress(() => {
                this.selected = item.id;
                this.render();
            });
            return key;
        });
        this.surfaceKeys.append(...this.keys);
        this.outputButtons.forEach((key) => key.destroy());
        this.outputButtons = this.outputsOfSurface().map((item) => {
            const key = new Key({ label: item.name, state: item.id === this.selectedOutput ? 'active' : 'normal' });
            key.setArmed(item.enabled && item.kind !== 'virtual');
            key.onPress(() => {
                this.selectedOutput = item.id;
                this.render();
            });
            return key;
        });
        this.outputKeys.append(...this.outputButtons);
        this.layout.show(this.gobo ? null : surface, this.video.outputs, this.selectedOutput);
        this.presetPanel?.show(this.video, surface, this.media, this.inputs, this.timerStates, this.context);
        this.goboPanel?.show(this.video.gobos, this.media);
        this.timerPanel?.show(this.video.timers, this.timerStates);
        this.surfaceSettings.element.hidden = surface === null;
        this.outputRow.element.hidden = surface === null;
        // A simple surface has its one output
        this.addOutput.element.hidden = surface?.simple !== undefined && this.outputsOfSurface().length > 0;
        this.settings.element.hidden = output === null;
        this.mapping.element.hidden = this.gobo || output?.kind !== 'projector';
        this.empty.element.hidden = surface !== null;

        this.switcher.setSurface(this.selected, surface === null ? 0 : this.compositions[surface.id]?.bar ?? 0);
        this.grid?.destroy();
        this.grid = null;
        this.monitors = null;
        if (surface === null) {
            return;
        }
        const composition = this.compositions[surface.id];
        const monitor = <T extends CompositionView | SwitchedComposition>(target: 'preview' | 'program', view: T): { panel: Panel; monitor: Monitor & { view: T } } => {
            const panel = new Panel({ title: t(`video.${target}`), classes: ['video-monitor', `video-monitor--${target}`] });
            view.element.style.setProperty('--output-ratio', `${surface.width} / ${surface.height}`);
            view.setGobos(this.video.gobos, this.context);
            view.setTimers(this.video.timers, this.timerStates);
            const title = new Label({ text: this.presetName(composition?.[`${target}Preset`] ?? null), size: 'small', tone: 'secondary' });
            panel.append(view, title);
            return { panel, monitor: { view, title } };
        };
        const preview = monitor('preview', new CompositionView([], isRemote()));
        const program = monitor('program', new SwitchedComposition([], isRemote()));
        preview.monitor.view.show(composition?.preview ?? [], 0);
        this.monitors = { preview: preview.monitor, program: program.monitor };
        this.showProgram(composition, true);
        // The presets to prepare on this surface, under the monitors
        this.sendKeys = [null, ...this.video.presets.filter((preset) => preset.surface === surface.id).map((preset) => preset.id)].map((id) => {
            const key = new Key({ label: this.presetName(id), state: composition?.previewPreset === id ? 'active' : 'normal' });
            key.onPress(() => void engine().request('video.setPreview', { surface: surface.id, preset: id }).catch(showError));
            return { id, key };
        });
        const send = new Panel({ title: t('video.toPreview') });
        send.append(new Stack({ direction: 'row', gap: 8, wrap: true, children: this.sendKeys.map((item) => item.key) }));
        this.grid = new Stack({ gap: 8, children: [new Stack({ classes: ['video-monitors'], children: [preview.panel, program.panel] }), send] });
        this.body.append(this.grid);
    }

    private presetName(id: string | null): string {
        return this.video.presets.find((preset) => preset.id === id)?.name ?? t('video.noSource');
    }

    private applyState(compositions: Record<string, OutputComposition>): void {
        const surface = this.surface();
        this.compositions = compositions;
        const composition = surface === null ? undefined : compositions[surface.id];
        if (composition === undefined || this.monitors === null) {
            this.render();
            return;
        }
        this.monitors.preview.view.show(composition.preview, 0);
        for (const target of ['preview', 'program'] as const) {
            this.monitors[target].title.element.textContent = this.presetName(composition[`${target}Preset`]);
        }
        this.showProgram(composition, false);
        this.sendKeys.forEach(({ id, key }) => key.setState(id === composition.previewPreset ? 'active' : 'normal'));
    }

    /** @param atOnce - A monitor just made shows what is there, without transition */
    private showProgram(composition: OutputComposition | undefined, atOnce: boolean): void {
        if (composition === undefined || this.monitors === null) {
            return;
        }
        this.monitors.program.view.show({
            layers: composition.program,
            seconds: atOnce ? 0 : composition.seconds,
            style: composition.style,
            bar: composition.progress > 0 ? { layers: composition.preview, position: composition.progress } : null
        });
        this.switcher.setPosition(composition.bar);
    }
}
