/**
 * The picture of a video output window, from what the engine sends: its part
 * of the surface, in the proportions of the output and never stretched,
 * through the videomapping, with masks, edge blending and test image.
 */

import type { ComposeMessage } from '../../shared/video/video-output-protocol.js';
import { create } from '../../shared/framework/ts/index.js';
import type { Crop } from '../../shared/video/mapping.js';
import { SwitchedComposition } from './switched-composition.js';
import { MappedComposition } from './mapped-composition.js';
import { placePort, WHOLE_PORT } from './port.js';

/** How often the videos are brought back to the clock */
const SYNC_MS = 500;

export class OutputPicture {
    readonly view: SwitchedComposition;
    /** Part of the surface shown, for the pixel mapping */
    port: Crop = WHOLE_PORT;
    private readonly holder = create('div', { classes: ['output-port'] });
    private readonly mapping: MappedComposition;
    private readonly timer: number;

    /** @param parent - Element the picture is centred in */
    constructor(parent: HTMLElement) {
        parent.append(this.holder);
        this.view = new SwitchedComposition();
        this.view.mount(this.holder);
        this.mapping = new MappedComposition(this.view, this.holder);
        this.timer = window.setInterval(() => this.view.sync(), SYNC_MS);
    }

    apply(message: ComposeMessage): void {
        this.port = message.port;
        this.holder.style.setProperty('--output-ratio', String(message.ratio));
        placePort(this.view.element, message.port);
        this.view.setGobos(message.gobos, message.context);
        this.view.setTimers(message.timers, message.timerStates);
        this.view.show({ layers: message.layers, since: message.since, seconds: message.transition, style: message.style, bar: message.bar });
        this.mapping.apply({ grid: message.grid, masks: message.masks, blend: message.blend, testPattern: message.testPattern, mirror: message.mirror, rotate: message.rotate, name: message.name, port: message.port });
    }

    destroy(): void {
        window.clearInterval(this.timer);
        this.mapping.destroy();
        this.view.destroy();
        this.holder.remove();
    }
}
