/**
 * Draws a part of a composition on a canvas, before any videomapping: used
 * by the pixel mapping and by the screens of the 3D stage.
 */

import type { Crop } from '../../shared/video/mapping.js';
import { decksOf, veilOf } from './deck.js';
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
    // Places in parts of the picture, seen from the area
    const atX = (x: number): number => (x - area.x) / area.width * width;
    const atY = (y: number): number => (y - area.y) / area.height * height;
    for (const { element, deck } of decksOf(composition)) {
        context.save();
        context.beginPath();
        context.rect(atX(deck.clip.x), atY(deck.clip.y), deck.clip.width / area.width * width, deck.clip.height / area.height * height);
        context.clip();
        const layers = [...element.querySelectorAll(':scope > .composition__layer')];
        for (const holder of layer === null ? layers : layers.slice(layer, layer + 1)) {
            for (const picture of holder.querySelectorAll<Picture>('video, img, canvas')) {
                const [pictureWidth, pictureHeight] = pictureSize(picture);
                const opacity = Number(getComputedStyle(picture).opacity) * deck.opacity;
                if (pictureWidth === 0 || pictureHeight === 0 || opacity <= 0.001) {
                    continue;
                }
                const [sx, sy] = fitScale(picture, pictureWidth / pictureHeight, ratio);
                context.globalAlpha = opacity;
                context.drawImage(picture, atX(0.5 - 0.5 / sx + deck.x), atY(0.5 - 0.5 / sy + deck.y),
                    width / (sx * area.width), height / (sy * area.height));
            }
        }
        context.restore();
    }
    const veil = veilOf(composition);
    if (veil !== null) {
        context.globalAlpha = veil.alpha;
        context.fillStyle = veil.color;
        context.fillRect(0, 0, width, height);
    }
    context.globalAlpha = 1;
}
