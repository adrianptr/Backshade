/**
 * Draws a placed or adjusted layer on a canvas of the size of the
 * composition: its source cropped, keyed and corrected, in its box with its
 * rotation. What shows the composition sees a picture that fills it.
 */

import { FULL_FRAME, NO_ADJUST, placeSource, type LayerAdjust, type LayerFrame } from '../../shared/video/layer-adjust.js';
import type { LayerState } from '../../shared/video/video.js';
import { applyChromaKey } from './chroma-key.js';
import { pictureSize, type Picture } from './picture.js';

export function drawAdjusted(canvas: HTMLCanvasElement, picture: Picture, layer: LayerState): void {
    const context = canvas.getContext('2d');
    if (context === null) {
        return;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    const [sourceWidth, sourceHeight] = pictureSize(picture);
    if (sourceWidth === 0 || sourceHeight === 0 || canvas.width === 0 || canvas.height === 0) {
        return;
    }
    const frame: LayerFrame = layer.frame ?? FULL_FRAME;
    const adjust: LayerAdjust = layer.adjust ?? NO_ADJUST;
    const { source, width, height } = placeSource(sourceWidth, sourceHeight, frame.width * canvas.width, frame.height * canvas.height, layer.fit, adjust);
    const image = adjust.key === null ? picture : applyChromaKey(picture, sourceWidth, sourceHeight, adjust.key);
    context.save();
    context.translate(frame.x * canvas.width, frame.y * canvas.height);
    context.rotate(frame.rotation * Math.PI / 180);
    if (adjust.brightness !== 1 || adjust.contrast !== 1 || adjust.saturation !== 1) {
        context.filter = `brightness(${adjust.brightness}) contrast(${adjust.contrast}) saturate(${adjust.saturation})`;
    }
    context.drawImage(image, source.x, source.y, source.width, source.height, -width / 2, -height / 2, width, height);
    context.restore();
}
