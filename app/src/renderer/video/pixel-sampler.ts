/**
 * Samples areas of a composition at the size of LED matrices, for the pixel
 * mapping: the program as it is, before the videomapping. It draws with a
 * timer, which also runs in an output window that is not shown.
 */

import type { SampleFrame, SampleRequest } from '../../shared/video/video-output-protocol.js';
import type { Crop } from '../../shared/video/mapping.js';
import { drawComposition } from './draw-composition.js';

const PERIOD_MS = 33;

export class PixelSampler {
    private requests: SampleRequest[] = [];
    private timer = 0;
    private readonly canvas = document.createElement('canvas');

    /**
     * @param composition - Element of the composition sampled
     * @param send - Called with the frames of every area
     */
    constructor(private readonly composition: HTMLElement, private readonly port: () => Crop, private readonly send: (frames: SampleFrame[]) => void) {}

    set(requests: SampleRequest[]): void {
        this.requests = requests;
        if (requests.length === 0) {
            window.clearInterval(this.timer);
            this.timer = 0;
        } else if (this.timer === 0) {
            this.timer = window.setInterval(() => this.send(this.requests.map((request) => this.sample(request))), PERIOD_MS);
        }
    }

    private sample({ key, layer, area, width, height }: SampleRequest): SampleFrame {
        this.canvas.width = width;
        this.canvas.height = height;
        const context = this.canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        context.imageSmoothingQuality = 'high';
        // The area is of the output: seen in the surface the composition is
        const port = this.port();
        drawComposition(context, this.composition, layer, {
            x: port.x + area.x * port.width,
            y: port.y + area.y * port.height,
            width: area.width * port.width,
            height: area.height * port.height
        });
        const rgba = context.getImageData(0, 0, width, height).data;
        const data = new Uint8Array(width * height * 3);
        for (let pixel = 0; pixel < width * height; pixel++) {
            data.set(rgba.subarray(pixel * 4, pixel * 4 + 3), pixel * 3);
        }
        return { key, data };
    }
}
