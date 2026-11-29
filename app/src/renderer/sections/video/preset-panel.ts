/**
 * Presets of the video switcher: keys choose one, whose picture, name and
 * layers are edited below. Layers are dragged to move them in the stack, the
 * top one first. Changes are saved at once; what is on air stays as it was
 * sent.
 */

import { Key, Label, Panel, Stack, TextField, makeSortable } from '../../../shared/framework/ts/index.js';
import type { MediaItem } from '../../../shared/transport/engine-api.js';
import type { TimerState } from '../../../shared/video/show-timer.js';
import type { GoboContext } from '../../../shared/video/text-gobo.js';
import { MAX_VIDEO_PRESETS, PRESET_NAME_MAX_LENGTH, type VideoPreset } from '../../../shared/video/video-preset.js';
import { EMPTY_LAYER, MAX_VIDEO_LAYERS, type LayerState, type ShowVideo, type VideoInput } from '../../../shared/video/video.js';
import { askChoice } from '../../dialogs/ask-choice.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { markEdit } from '../../show/edit-access.js';
import { engine, isRemote } from '../../transport/engine.js';
import { CompositionView } from '../../video/composition-view.js';
import { LayerRow } from './layer-row.js';

export class PresetPanel extends Panel {
    private readonly keysRow = new Stack({ direction: 'row', gap: 8, wrap: true });
    private readonly editorHolder = new Stack({ gap: 8 });
    private readonly add: Key;
    private keys: Key[] = [];
    private editor: Stack | null = null;
    private preview: CompositionView | null = null;
    private video: ShowVideo | null = null;
    private media: MediaItem[] = [];
    private inputs: VideoInput[] = [];
    private timerStates: Record<string, TimerState> = {};
    private context: GoboContext = { cue: '', song: '' };
    private selected: string | null = null;
    /** Preset as edited, ahead of the engine while its changes are saved */
    private draft: VideoPreset | null = null;
    /** What the editor was built from, to build it again only when it changes */
    private built = '';

    constructor() {
        super({ title: t('video.presets'), classes: ['preset-panel'] });
        this.add = new Key({ label: t('video.addPreset'), icon: 'plus' });
        this.add.onPress(() => this.create({ name: t('video.presetDefault', { number: (this.video?.presets.length ?? 0) + 1 }), layers: [{ ...EMPTY_LAYER }] }));
        markEdit(this.add);
        this.append(new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [this.keysRow, this.add] }), this.editorHolder);
    }

    show(video: ShowVideo, media: readonly MediaItem[], inputs: readonly VideoInput[], timerStates: Record<string, TimerState>, context: GoboContext): void {
        this.video = video;
        this.media = [...media];
        this.inputs = [...inputs];
        this.timerStates = timerStates;
        this.context = context;
        const chosen = video.presets.find((preset) => preset.id === this.selected) ?? video.presets[0] ?? null;
        this.selected = chosen?.id ?? null;
        this.keys.forEach((key) => key.destroy());
        this.keys = video.presets.map((preset) => {
            const key = new Key({ label: preset.name, state: preset.id === this.selected ? 'active' : 'normal' });
            key.onPress(() => {
                this.selected = preset.id;
                this.show(video, this.media, this.inputs, this.timerStates, this.context);
            });
            return key;
        });
        this.keysRow.append(...this.keys);
        this.add.setDisabled(video.presets.length >= MAX_VIDEO_PRESETS);
        // The change just made here keeps the editor, with the focus where it is
        const signature = JSON.stringify([chosen, video.gobos, video.timers, this.media, this.inputs]);
        if (signature !== this.built) {
            this.built = signature;
            this.build(chosen);
        }
    }

    setTimerStates(states: Record<string, TimerState>): void {
        this.timerStates = states;
        this.preview?.setTimers(this.video?.timers ?? [], states);
    }

    private create(preset: Omit<VideoPreset, 'id'>): void {
        const id = crypto.randomUUID();
        this.selected = id;
        void engine().request('video.savePreset', { preset: { ...preset, id } }).catch(showError);
    }

    private save(change: Partial<VideoPreset>): void {
        if (this.draft === null || this.video === null) {
            return;
        }
        const preset = { ...this.draft, ...change };
        this.draft = preset;
        // Built from what it will be: coming back from the engine it is the same
        this.built = JSON.stringify([preset, this.video.gobos, this.video.timers, this.media, this.inputs]);
        this.preview?.show(preset.layers, 0);
        void engine().request('video.savePreset', { preset }).catch(showError);
    }

    private build(preset: VideoPreset | null): void {
        this.editor?.destroy();
        this.editor = null;
        this.preview = null;
        this.draft = preset === null ? null : structuredClone(preset);
        const video = this.video;
        if (preset === null || video === null) {
            this.editor = new Stack({ children: [new Label({ text: t('video.noPresets'), size: 'small', tone: 'secondary' })] });
            this.editorHolder.append(this.editor);
            return;
        }
        const preview = new CompositionView(['gobo-panel__preview'], isRemote());
        preview.setGobos(video.gobos, this.context);
        preview.setTimers(video.timers, this.timerStates);
        preview.show(preset.layers, 0);
        this.preview = preview;

        const layers = (): LayerState[] => this.draft?.layers ?? preset.layers;
        const rebuild = (next: LayerState[]): void => {
            this.save({ layers: next });
            this.build(this.draft);
        };
        const rows = preset.layers.map((layer, index) => new LayerRow(index, layer, this.media, this.inputs, video.gobos, video.timers,
            (changed) => this.save({ layers: layers().map((item, at) => at === index ? changed : item) })));
        // Top layer first, as they are stacked
        const list = new Stack({ children: [...rows].reverse() });
        makeSortable({
            container: list.element,
            items: () => [...rows].reverse().map((row) => row.element),
            onDrop: ({ from, to }) => {
                // The list shows the top layer first
                const next = [...layers()].reverse();
                const [moved] = next.splice(from, 1);
                next.splice(to, 0, moved);
                rebuild(next.reverse());
            }
        });

        const name = new TextField({ label: t('video.presetName'), value: preset.name, maxLength: PRESET_NAME_MAX_LENGTH });
        name.onChange((value) => this.save({ name: value.trim() || preset.name }));
        const addLayer = new Key({ label: t('video.addLayer'), icon: 'plus' });
        addLayer.setDisabled(preset.layers.length >= MAX_VIDEO_LAYERS);
        addLayer.onPress(() => rebuild([...layers(), { ...EMPTY_LAYER }]));
        const removeLayer = new Key({ label: t('video.removeLayer'), icon: 'trash-2' });
        removeLayer.setDisabled(preset.layers.length <= 1);
        removeLayer.onPress(() => rebuild(layers().slice(0, -1)));
        const duplicate = new Key({ label: t('video.duplicatePreset') });
        duplicate.onPress(() => this.create({ name: this.draft?.name ?? preset.name, layers: structuredClone(layers()) }));
        const remove = new Key({ label: t('common.delete'), icon: 'trash-2', armed: true });
        remove.onPress(() => void askChoice(t('video.deletePresetTitle'), t('video.deletePresetConfirm', { name: preset.name }), [
            { id: 'cancel', label: t('common.cancel') },
            { id: 'delete', label: t('common.delete'), destructive: true, primary: true }
        ]).then((answer) => {
            if (answer === 'delete') {
                this.selected = null;
                void engine().request('video.deletePreset', { id: preset.id }).catch(showError);
            }
        }));

        this.editor = new Stack({
            direction: 'row',
            gap: 12,
            align: 'start',
            classes: ['gobo-panel__editor'],
            children: [
                new Stack({ gap: 8, classes: ['gobo-panel__side'], children: [preview, new Label({ text: t('video.presetHint'), size: 'small', tone: 'secondary' })] }),
                new Stack({
                    gap: 8,
                    classes: ['gobo-panel__fields'],
                    children: [name, list, new Stack({ direction: 'row', gap: 8, wrap: true, children: [addLayer, removeLayer, duplicate, remove] })]
                })
            ]
        });
        markEdit(...this.editor.element.querySelectorAll<HTMLElement>('.gobo-panel__fields'));
        this.editorHolder.append(this.editor);
    }
}
