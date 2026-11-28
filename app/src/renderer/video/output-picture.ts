/**
 * The picture of a video output made from what the engine sends: the layers
 * through the videomapping, with masks, edge blending and test image. The
 * output windows show it, and the screens of the 3D stage copy it, so both
 * are the same.
 */

import type { ComposeMessage } from '../../shared/video/video-output-protocol.js';
import type { Crop } from '../../shared/video/mapping.js';
import { CompositionView } from './composition-view.js';
import { drawComposition } from './draw-composition.js';
import { MappedComposition } from './mapped-composition.js';
import type { ThreeMapping } from './three-mapping.js';

/** How often the videos are brought back to the clock */
const SYNC_MS = 500;

export class OutputPicture {
    readonly view: CompositionView;
    private readonly mapping: MappedComposition;
    private readonly timer: number;
    /** Drawing of the 3D surfaces, loaded when the first one comes */
    private three: Promise<ThreeMapping> | null = null;

    /**
     * @param holder - Element with the proportions of the output, that the picture fills
     * @param classes - Classes of the composition
     * @param before3d - Called before the 3D library is first used
     */
    constructor(private readonly holder: HTMLElement, classes: string[] = [], private readonly before3d: () => Promise<void> = () => Promise.resolve()) {
        this.view = new CompositionView(classes);
        this.view.mount(holder);
        this.mapping = new MappedComposition(this.view, holder);
        this.timer = window.setInterval(() => this.view.sync(), SYNC_MS);
    }

    apply(message: ComposeMessage): void {
        if (Object.keys(message.scenes3d).length > 0 && this.three === null) {
            this.three = this.before3d().then(() => import('./three-mapping.js')).then(({ ThreeMapping }) => {
                const three = new ThreeMapping();
                this.mapping.setThree(three);
                return three;
            });
        }
        void this.three?.then((three) => three.set(message)).catch((error: unknown) => console.error('3D mapping not drawn', error));
        this.view.setGobos(message.gobos, message.context);
        this.view.setTimers(message.timers, message.timerStates);
        this.view.show(message.layers, message.transition, message.since);
        this.mapping.apply({ surfaces: message.surfaces, masks: message.masks, blend: message.blend, testPattern: message.testPattern, name: message.name }, message.morph);
    }

    /** Copies an area of the picture as it is now on a whole canvas */
    copy(context: CanvasRenderingContext2D, area: Crop): void {
        const { width, height } = context.canvas;
        const over = (canvas: HTMLCanvasElement | null): void => {
            if (canvas !== null && canvas.width > 0 && canvas.height > 0) {
                context.drawImage(canvas, -area.x / area.width * width, -area.y / area.height * height, width / area.width, height / area.height);
            }
        };
        // The mapping is drawn now: its canvas can only be read right after
        const mapped = this.mapping.render();
        if (mapped === null) {
            drawComposition(context, this.view.element, null, area);
        } else {
            context.fillStyle = '#000';
            context.fillRect(0, 0, width, height);
            over(mapped);
        }
        over(this.holder.querySelector<HTMLCanvasElement>(':scope > .mask-layer'));
        over(this.holder.querySelector<HTMLCanvasElement>(':scope > .blend-layer'));
    }

    destroy(): void {
        window.clearInterval(this.timer);
        this.mapping.destroy();
        void this.three?.then((three) => three.destroy());
        this.view.destroy();
    }
}
