/**
 * Video section: the switcher and the presets. Keys choose an output and
 * open its settings; for the chosen output the preview (the preset prepared)
 * and the program (what goes out) are shown side by side. A preset is put in
 * preview with its key and Take brings it to program with the transition
 * time, on this output or on all. The presets are composed below.
 */

import { Key, Label, NumberField, Panel, Spacer, Stack, } from '../../../shared/framework/ts/index.js';
import type { MediaItem } from '../../../shared/transport/engine-api.js';
import type { TimerState } from '../../../shared/video/show-timer.js';
import type { GoboContext } from '../../../shared/video/text-gobo.js';
import type { OutputComposition, ShowVideo, VideoInput, VideoOutputConfig } from '../../../shared/video/video.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { markEdit } from '../../show/edit-access.js';
import { engine, isRemote } from '../../transport/engine.js';
import { CompositionView } from '../../video/composition-view.js';
import { GoboPanel } from './gobo-panel.js';
import { PresetPanel } from './preset-panel.js';
import { openMappingDialog } from './mapping-dialog.js';
import { TimerPanel } from './timer-panel.js';
import { openOutputDialog } from './output-dialog.js';

interface Monitor {
    view: CompositionView;
    title: Label;
}

export class VideoSection extends Stack {
    private readonly outputKeys = new Stack({ direction: 'row', gap: 8, wrap: true });
    private readonly settings: Key;
    private readonly mapping: Key;
    private readonly empty: Label;
    private readonly body = new Stack({ gap: 8 });
    private readonly transition: NumberField;
    private keys: Key[] = [];
    private monitors: { preview: Monitor; program: Monitor } | null = null;
    private grid: Stack | null = null;
    private video: ShowVideo = { outputs: [], presets: [], gobos: [], timers: [] };
    private presetPanel: PresetPanel | null = null;
    private sendKeys: Array<{ id: string | null; key: Key }> = [];
    private timerStates: Record<string, TimerState> = {};
    private timerPanel: TimerPanel | null = null;
    private context: GoboContext = { cue: '', song: '' };
    private goboPanel: GoboPanel | null = null;
    private compositions: Record<string, OutputComposition> = {};
    private media: MediaItem[] = [];
    private inputs: VideoInput[] = [];
    private selected: string | null = null;

    constructor() {
        super({ gap: 12, classes: ['video-section'] });
        const add = new Key({ label: t('video.addOutput'), icon: 'plus' });
        add.onPress(() => void engine().request('video.addOutput', { name: t('video.defaultName', { number: this.video.outputs.length + 1 }) }).catch(showError));
        this.settings = new Key({ label: t('video.settings'), icon: 'settings' });
        this.settings.onPress(() => {
            const output = this.output();
            if (output !== null) {
                void openOutputDialog(output);
            }
        });
        this.transition = new NumberField({ ariaLabel: t('video.transition'), value: 1, min: 0, max: 60, decimals: 1, unit: 's' });
        this.mapping = new Key({ label: t('mapping.open'), icon: 'grid-3x3' });
        this.mapping.onPress(() => {
            const output = this.output();
            if (output !== null) {
                void openMappingDialog(output).catch(showError);
            }
        });
        markEdit(add, this.settings, this.mapping);
        const take = new Key({ label: t('video.take'), size: 'large' });
        const takeAll = new Key({ label: t('video.takeAll') });
        take.onPress(() => this.take(this.selected));
        takeAll.onPress(() => this.take(null));
        this.empty = new Label({ text: t('video.empty'), tone: 'secondary' });

        const header = new Panel({ title: t('video.outputs') });
        header.append(new Stack({
            direction: 'row',
            gap: 8,
            align: 'center',
            wrap: true,
            children: [this.outputKeys, add, this.settings, this.mapping, new Spacer(), new Label({ text: t('video.transition'), size: 'small' }), this.transition, takeAll, take]
        }), this.empty);
        this.append(header, this.body);
        this.presetPanel = new PresetPanel();
        this.append(this.presetPanel);
        this.timerPanel = new TimerPanel();
        this.goboPanel = new GoboPanel();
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

    private output(): VideoOutputConfig | null {
        return this.video.outputs.find((item) => item.id === this.selected) ?? this.video.outputs[0] ?? null;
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
        const output = this.output();
        this.selected = output?.id ?? null;
        this.keys.forEach((key) => key.destroy());
        this.keys = this.video.outputs.map((item) => {
            const key = new Key({ label: item.name, icon: 'video', state: item.id === this.selected ? 'active' : 'normal' });
            key.setArmed(item.enabled && item.kind !== 'virtual');
            key.onPress(() => {
                this.selected = item.id;
                this.render();
            });
            return key;
        });
        this.outputKeys.append(...this.keys);
        this.presetPanel?.show(this.video, this.media, this.inputs, this.timerStates, this.context);
        this.goboPanel?.show(this.video.gobos, this.media);
        this.timerPanel?.show(this.video.timers, this.timerStates);
        this.settings.element.hidden = output === null;
        this.mapping.element.hidden = output?.kind !== 'projector';
        this.empty.element.hidden = output !== null;

        this.grid?.destroy();
        this.grid = null;
        this.monitors = null;
        if (output === null) {
            return;
        }
        const composition = this.compositions[output.id];
        const monitor = (target: 'preview' | 'program'): { panel: Panel; monitor: Monitor } => {
            const panel = new Panel({ title: t(`video.${target}`), classes: ['video-monitor', `video-monitor--${target}`] });
            const view = new CompositionView([], isRemote());
            view.element.style.setProperty('--output-ratio', `${output.width} / ${output.height}`);
            view.setGobos(this.video.gobos, this.context);
            view.setTimers(this.video.timers, this.timerStates);
            view.show(composition?.[target] ?? [], 0);
            const title = new Label({ text: this.presetName(composition?.[`${target}Preset`] ?? null), size: 'small', tone: 'secondary' });
            panel.append(view, title);
            return { panel, monitor: { view, title } };
        };
        const preview = monitor('preview');
        const program = monitor('program');
        this.monitors = { preview: preview.monitor, program: program.monitor };
        // The presets to prepare on this output, under the monitors
        this.sendKeys = [null, ...this.video.presets.map((preset) => preset.id)].map((id) => {
            const key = new Key({ label: this.presetName(id), state: composition?.previewPreset === id ? 'active' : 'normal' });
            key.onPress(() => void engine().request('video.setPreview', { output: output.id, preset: id }).catch(showError));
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
        const output = this.output();
        this.compositions = compositions;
        const composition = output === null ? undefined : compositions[output.id];
        if (composition === undefined || this.monitors === null) {
            this.render();
            return;
        }
        for (const target of ['preview', 'program'] as const) {
            this.monitors[target].view.show(composition[target], target === 'program' ? 0.3 : 0);
            this.monitors[target].title.element.textContent = this.presetName(composition[`${target}Preset`]);
        }
        this.sendKeys.forEach(({ id, key }) => key.setState(id === composition.previewPreset ? 'active' : 'normal'));
    }

    private take(outputId: string | null): void {
        const duration = this.transition.value;
        void engine().request('video.take', { ...(outputId === null ? {} : { output: outputId }), duration }).catch(showError);
    }
}
