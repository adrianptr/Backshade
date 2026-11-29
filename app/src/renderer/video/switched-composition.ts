/**
 * A composition that changes with the transitions of the switcher. A cut and
 * a crossfade are made by the layers, so a source in both goes on as it is;
 * the others keep the outgoing and the incoming composition together, moved
 * by time or by the T-bar.
 */

import { Component, create } from '../../shared/framework/ts/index.js';
import type { ShowTimer, TimerState } from '../../shared/video/show-timer.js';
import type { GoboContext, TextGobo } from '../../shared/video/text-gobo.js';
import { transitionFrame, type Transition } from '../../shared/video/transition.js';
import type { LayerState } from '../../shared/video/video.js';
import { CompositionView } from './composition-view.js';
import { placeDeck, setVeil } from './deck.js';

export interface SwitchedPicture {
    layers: readonly LayerState[];
    /** When the source of each layer was put on */
    since?: readonly number[];
    /** Seconds to go from the picture shown to a different one */
    seconds: number;
    style: Transition;
    /** The T-bar is between the program and another picture */
    bar?: { layers: readonly LayerState[]; since?: readonly number[]; position: number } | null;
}

interface Incoming {
    view: CompositionView;
    key: string;
}

export class SwitchedComposition extends Component<HTMLDivElement> {
    private readonly veil = create('div', { classes: ['switcher__veil'] });
    private base: CompositionView;
    private baseKey = '';
    private incoming: Incoming | null = null;
    private frame = 0;
    private gobos: [readonly TextGobo[], GoboContext] = [[], { cue: '', song: '' }];
    private timers: [readonly ShowTimer[], Record<string, TimerState>] = [[], {}];

    /** @param still - Still pictures, for a browser */
    constructor(classes: string[] = [], private readonly still = false) {
        super(create('div', { classes: ['switcher', ...classes] }));
        this.base = this.view();
        this.element.append(this.veil);
        this.track(() => {
            cancelAnimationFrame(this.frame);
            this.base.destroy();
            this.incoming?.view.destroy();
        });
    }

    setGobos(gobos: readonly TextGobo[], context: GoboContext): void {
        this.gobos = [gobos, context];
        this.base.setGobos(...this.gobos);
        this.incoming?.view.setGobos(...this.gobos);
    }

    setTimers(timers: readonly ShowTimer[], states: Record<string, TimerState>): void {
        this.timers = [timers, states];
        this.base.setTimers(...this.timers);
        this.incoming?.view.setTimers(...this.timers);
    }

    sync(): void {
        this.base.sync();
        this.incoming?.view.sync();
    }

    show({ layers, since = [], seconds, style, bar = null }: SwitchedPicture): void {
        const key = JSON.stringify(layers);
        if (bar !== null) {
            this.stop();
            if (key !== this.baseKey) {
                this.cut(layers, since, key);
            }
            this.prepare(bar.layers, bar.since ?? []);
            this.place(style, bar.position);
            return;
        }
        if (this.incoming?.key === key) {
            // Refreshed while it moves, or reached by the T-bar
            if (this.frame === 0) {
                this.arrive();
            }
            return;
        }
        if (key === this.baseKey || style.kind === 'cut' || style.kind === 'mix' || seconds <= 0) {
            this.stop();
            this.drop();
            this.baseKey = key;
            this.base.show(layers, style.kind === 'cut' ? 0 : seconds, since);
            return;
        }
        if (this.incoming !== null) {
            this.arrive();
        }
        this.prepare(layers, since);
        this.place(style, 0);
        const start = performance.now();
        const step = (): void => {
            const progress = Math.min(1, (performance.now() - start) / (seconds * 1000));
            this.place(style, progress);
            if (progress < 1) {
                this.frame = requestAnimationFrame(step);
            } else {
                this.arrive();
            }
        };
        this.frame = requestAnimationFrame(step);
    }

    private view(): CompositionView {
        const view = new CompositionView([], this.still);
        view.setGobos(...this.gobos);
        view.setTimers(...this.timers);
        view.mount(this.element);
        // Under the veil
        if (this.veil.parentElement === this.element) {
            this.element.append(this.veil);
        }
        return view;
    }

    private cut(layers: readonly LayerState[], since: readonly number[], key: string): void {
        this.drop();
        this.baseKey = key;
        this.base.show(layers, 0, since);
    }

    private prepare(layers: readonly LayerState[], since: readonly number[]): void {
        const key = JSON.stringify(layers);
        if (this.incoming?.key !== key) {
            this.drop();
            this.incoming = { view: this.view(), key };
            this.incoming.view.show(layers, 0, since);
        }
    }

    private place(style: Transition, progress: number): void {
        if (this.incoming === null) {
            return;
        }
        const { outgoing, incoming, veil } = transitionFrame(style, progress);
        placeDeck(this.base.element, outgoing);
        placeDeck(this.incoming.view.element, incoming);
        setVeil(this.element, this.veil, { color: style.color, alpha: veil });
    }

    private stop(): void {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
    }

    /** The incoming composition becomes the one shown */
    private arrive(): void {
        this.stop();
        if (this.incoming === null) {
            return;
        }
        this.base.destroy();
        this.base = this.incoming.view;
        this.baseKey = this.incoming.key;
        this.incoming = null;
        this.settle();
    }

    private drop(): void {
        this.incoming?.view.destroy();
        this.incoming = null;
        this.settle();
    }

    private settle(): void {
        placeDeck(this.base.element, null);
        setVeil(this.element, this.veil, { color: '#000000', alpha: 0 });
    }
}
