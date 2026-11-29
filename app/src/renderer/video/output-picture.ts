/**
 * The picture of a video output window, from what the engine sends: the
 * layers through the videomapping, with masks, edge blending and test image.
 * The output windows show it, and the 3D stage copies it for its screens.
 */

import type { ComposeMessage } from '../../shared/video/video-output-protocol.js';
import type { Crop } from '../../shared/video/mapping.js';
import { drawComposition } from './draw-composition.js';
import { SwitchedComposition } from './switched-composition.js';
import { MappedComposition } from './mapped-composition.js';

/** How often the videos are brought back to the clock */
const SYNC_MS = 500;

export class OutputPicture {
    readonly view: SwitchedComposition;
    private readonly mapping: MappedComposition;
    private readonly timer: number;

    /**
     * @param holder - Element with the proportions of the output, that the picture fills
     * @param classes - Classes of the composition
     */
    constructor(private readonly holder: HTMLElement, classes: string[] = []) {
        this.view = new SwitchedComposition(classes);
        this.view.mount(holder);
        this.mapping = new MappedComposition(this.view, holder);
        this.timer = window.setInterval(() => this.view.sync(), SYNC_MS);
    }

    apply(message: ComposeMessage): void {
        this.view.setGobos(message.gobos, message.context);
        this.view.setTimers(message.timers, message.timerStates);
        this.view.show({ layers: message.layers, since: message.since, seconds: message.transition, style: message.style, bar: message.bar });
        this.mapping.apply({ grid: message.grid, masks: message.masks, blend: message.blend, testPattern: message.testPattern, mirror: message.mirror, rotate: message.rotate, name: message.name });
    }

    /** Copies the picture as it goes out on a whole canvas */
    copy(context: CanvasRenderingContext2D): void {
        const { width, height } = context.canvas;
        // The mapping is drawn now: its canvas can only be read right after
        const mapped = this.mapping.render();
        if (mapped === null) {
            this.copyProgram(context, { x: 0, y: 0, width: 1, height: 1 });
        } else {
            context.fillStyle = '#000';
            context.fillRect(0, 0, width, height);
            context.drawImage(mapped, 0, 0, width, height);
        }
        for (const layer of this.holder.querySelectorAll<HTMLCanvasElement>(':scope > .mask-layer, :scope > .blend-layer')) {
            if (layer.width > 0 && layer.height > 0) {
                context.drawImage(layer, 0, 0, width, height);
            }
        }
    }

    /** Copies an area of the clean program, before the videomapping */
    copyProgram(context: CanvasRenderingContext2D, area: Crop): void {
        drawComposition(context, this.view.element, null, area);
    }

    destroy(): void {
        window.clearInterval(this.timer);
        this.mapping.destroy();
        this.view.destroy();
    }
}
