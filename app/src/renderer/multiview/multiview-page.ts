/**
 * Page of the multiview window (23.6): the program of every surface of the
 * project, in a grid, each in its proportions with its name and the preset on
 * air. It is a window of the system like the 3D stage: the operator puts it
 * on any screen, at any size, or in fullscreen with the key.
 */

import { Label, Panel, Stack } from '../../shared/framework/ts/index.js';
import type { TimerState } from '../../shared/video/show-timer.js';
import type { GoboContext } from '../../shared/video/text-gobo.js';
import type { OutputComposition, ShowVideo } from '../../shared/video/video.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { accessTo, isLocked, onOperatorChange } from '../show/operator-store.js';
import { currentShow } from '../show/show-store.js';
import { FullScreenKey } from '../shell/fullscreen-key.js';
import { engine } from '../transport/engine.js';
import { SwitchedComposition } from '../video/switched-composition.js';

interface Tile {
    title: Label;
    view: SwitchedComposition;
}

export class MultiviewPage extends Stack {
    private readonly message = new Label({ text: '', tone: 'secondary' });
    private readonly grid = new Stack({ classes: ['multiview__grid'] });
    private video: ShowVideo = { surfaces: [], outputs: [], presets: [], gobos: [], timers: [] };
    private compositions: Record<string, OutputComposition> = {};
    private timerStates: Record<string, TimerState> = {};
    private readonly context: GoboContext = { cue: '', song: '' };
    private tiles = new Map<string, Tile>();

    constructor() {
        super({ classes: ['multiview'] });
        this.append(new Stack({ direction: 'row', gap: 8, align: 'center', classes: ['multiview__bar'], children: [this.message, new FullScreenKey()] }), this.grid);
        this.track(onOperatorChange(() => void this.load().catch(showError)));
        this.track(engine().on('video.changed', () => void this.load().catch(showError)));
        this.track(engine().on('video.stateChanged', ({ compositions }) => this.apply(compositions)));
        this.track(engine().on('media.changed', () => void this.load().catch(showError)));
        this.track(engine().on('video.timersChanged', ({ states }) => {
            this.timerStates = states;
            this.tiles.forEach((tile) => tile.view.setTimers(this.video.timers, states));
        }));
        void this.load().catch(showError);
    }

    private async load(): Promise<void> {
        const show = currentShow();
        const reason = show === null ? t('multiview.noShow') : isLocked() ? t('multiview.locked') : accessTo('video') === 'hidden' && accessTo('gobo') === 'hidden' ? t('multiview.denied') : null;
        this.message.setText(reason ?? '');
        this.message.element.hidden = reason === null;
        if (reason !== null) {
            this.build([]);
            return;
        }
        [this.video, this.compositions, this.timerStates] = await Promise.all([
            engine().request('video.get'),
            engine().request('video.getState'),
            engine().request('video.getTimers')
        ]);
        this.build(this.video.surfaces.map((surface) => surface.id));
    }

    private build(ids: string[]): void {
        this.tiles.forEach((tile) => tile.view.destroy());
        this.tiles = new Map();
        this.grid.element.replaceChildren();
        const panels = ids.flatMap((id) => {
            const surface = this.video.surfaces.find((item) => item.id === id);
            if (surface === undefined) {
                return [];
            }
            const view = new SwitchedComposition([], false);
            view.element.style.setProperty('--output-ratio', `${surface.width} / ${surface.height}`);
            view.setGobos(this.video.gobos, this.context);
            view.setTimers(this.video.timers, this.timerStates);
            const title = new Label({ text: '', size: 'small', tone: 'secondary' });
            const panel = new Panel({ title: surface.name, classes: ['multiview__tile'] });
            panel.append(view, title);
            this.tiles.set(id, { title, view });
            return [panel];
        });
        this.grid.append(...panels);
        ids.forEach((id) => this.show(id, true));
    }

    private apply(compositions: Record<string, OutputComposition>): void {
        this.compositions = compositions;
        this.tiles.forEach((_tile, id) => this.show(id, false));
    }

    /** @param atOnce - A tile just made shows what is there, without transition */
    private show(id: string, atOnce: boolean): void {
        const tile = this.tiles.get(id);
        const composition = this.compositions[id];
        if (tile === undefined || composition === undefined) {
            return;
        }
        tile.title.setText(this.video.presets.find((preset) => preset.id === composition.programPreset)?.name ?? t('video.noSource'));
        tile.view.show({
            layers: composition.program,
            seconds: atOnce ? 0 : composition.seconds,
            style: composition.style,
            bar: composition.progress > 0 ? { layers: composition.preview, position: composition.progress } : null
        });
    }
}
