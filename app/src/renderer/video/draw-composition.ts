/**
 * Draws a part of a composition on a canvas, before any videomapping: used
 * by the pixel mapping and by the screens of the 3D stage.
 */

import type { Crop } from '../../shared/video/mapping.js';
import { fitScale, pictureSize, type Picture } from './picture.js';

/**
 * @param composition - Element of the composition, with its size on the page
 * @param layer - Layer drawn, null for all
 * @param area - Part of the picture stretched on the whole canvas
 */
export function drawComposition(context: CanvasRenderingContext2D, composition: HTMLElement, layer: number | null, area: Crop): void {
    const { width, height } = context.canvas;
    context.globalAlpha = 1;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    const ratio = composition.clientWidth / Math.max(1, composition.clientHeight);
    const layers = [...composition.querySelectorAll(':scope > .composition__layer')];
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
    context.globalAlpha = 1;
}
