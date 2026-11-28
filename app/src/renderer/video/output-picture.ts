/**
 * The picture of a video output window, from what the engine sends: the
 * layers through the videomapping, with masks, edge blending and test image.
 */

import type { ComposeMessage } from '../../shared/video/video-output-protocol.js';
import { CompositionView } from './composition-view.js';
import { MappedComposition } from './mapped-composition.js';

/** How often the videos are brought back to the clock */
const SYNC_MS = 500;

export class OutputPicture {
    readonly view: CompositionView;
    private readonly mapping: MappedComposition;
    private readonly timer: number;

    /**
     * @param holder - Element with the proportions of the output, that the picture fills
     * @param classes - Classes of the composition
     */
    constructor(holder: HTMLElement, classes: string[] = []) {
        this.view = new CompositionView(classes);
        this.view.mount(holder);
        this.mapping = new MappedComposition(this.view, holder);
        this.timer = window.setInterval(() => this.view.sync(), SYNC_MS);
    }

    apply(message: ComposeMessage): void {
        this.view.setGobos(message.gobos, message.context);
        this.view.setTimers(message.timers, message.timerStates);
        this.view.show(message.layers, message.transition, message.since);
        this.mapping.apply({ surfaces: message.surfaces, masks: message.masks, blend: message.blend, testPattern: message.testPattern, mirror: message.mirror, name: message.name }, message.morph);
    }

    destroy(): void {
        window.clearInterval(this.timer);
        this.mapping.destroy();
        this.view.destroy();
    }
}
