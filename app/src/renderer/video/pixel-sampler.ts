/**
 * Samples areas of a composition at the size of LED matrices, for the pixel
 * mapping: the program as it is, before the videomapping. It draws with a
 * timer, which also runs in an output window that is not shown.
 */

import type { SampleFrame, SampleRequest } from '../../shared/video/video-output-protocol.js';
import { fitScale, pictureSize, type Picture } from './picture.js';

const PERIOD_MS = 33;

export class PixelSampler {
    private requests: SampleRequest[] = [];
    private timer = 0;
    private readonly canvas = document.createElement('canvas');

    /**
     * @param composition - Element of the composition sampled
     * @param send - Called with the frames of every area
     */
    constructor(private readonly composition: HTMLElement, private readonly send: (frames: SampleFrame[]) => void) {}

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
        context.fillStyle = '#000';
        context.fillRect(0, 0, width, height);
        const ratio = this.composition.clientWidth / Math.max(1, this.composition.clientHeight);
        const layers = [...this.composition.querySelectorAll(':scope > .composition__layer')];
        for (const holder of layer === null ? layers : layers.slice(layer, layer + 1)) {
            for (const picture of holder.querySelectorAll<Picture>('video, img, canvas')) {
                const [pictureWidth, pictureHeight] = pictureSize(picture);
                const opacity = Number(getComputedStyle(picture).opacity);
                if (pictureWidth === 0 || pictureHeight === 0 || opacity <= 0.001) {
                    continue;
                }
                // Place of the picture in the composition, then seen from the area
                const [sx, sy] = fitScale(picture, pictureWidth / pictureHeight, ratio);
                context.globalAlpha = opacity;
                context.drawImage(picture,
                    (0.5 - 0.5 / sx - area.x) / area.width * width, (0.5 - 0.5 / sy - area.y) / area.height * height,
                    width / (sx * area.width), height / (sy * area.height));
            }
        }
        const rgba = context.getImageData(0, 0, width, height).data;
        const data = new Uint8Array(width * height * 3);
        for (let pixel = 0; pixel < width * height; pixel++) {
            data.set(rgba.subarray(pixel * 4, pixel * 4 + 3), pixel * 3);
        }
        return { key, data };
    }
}
