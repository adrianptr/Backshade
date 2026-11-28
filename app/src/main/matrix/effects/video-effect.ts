/**
 * Video effect (pixel mapping): the pixels of an area of a video output,
 * sampled by its window at the size of the matrix. Black until they come.
 */

import { videoSamples } from '../video-samples';
import { setPixel, type EffectDrawer } from './effect-tools';

export const drawVideo: EffectDrawer = (effect, frame) => {
    const source = effect.video;
    if (source === null) {
        return;
    }
    const data = videoSamples.demand(source.output, { layer: source.layer, area: source.area, width: frame.width, height: frame.height });
    if (data === null) {
        return;
    }
    for (let y = 0; y < frame.height; y++) {
        for (let x = 0; x < frame.width; x++) {
            const at = (y * frame.width + x) * 3;
            setPixel(frame, x, y, [data[at], data[at + 1], data[at + 2]]);
        }
    }
};
