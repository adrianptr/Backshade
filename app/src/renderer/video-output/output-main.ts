/**
 * Entry of a video output window: shows the compositions sent by the
 * engine over the whole window, through the videomapping of the output, and
 * samples the areas asked by the pixel mapping.
 */

import type { VideoOutputBridge } from '../../shared/video/video-output-protocol.js';
import { OutputPicture } from '../video/output-picture.js';
import { PixelSampler } from '../video/pixel-sampler.js';

declare global {
    interface Window {
        backshadeVideoOutput: VideoOutputBridge;
    }
}

// The dates of the timers follow the language chosen in the interface (same origin, same storage)
document.documentElement.lang = localStorage.getItem('backshade.locale') ?? navigator.language;
const picture = new OutputPicture(document.body, ['composition--output'], async () => {
    // The imported models of a 3D mapping come through the bridge of this window
    (await import('../stage/custom-model-loader.js')).setModelReader((id) => window.backshadeVideoOutput.readModel(id));
});
const sampler = new PixelSampler(picture.view.element, (frames) => window.backshadeVideoOutput.sendPixels(frames));
window.backshadeVideoOutput.onSample((requests) => sampler.set(requests));
window.backshadeVideoOutput.onCompose((message) => picture.apply(message));
