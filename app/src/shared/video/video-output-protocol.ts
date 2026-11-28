/**
 * Messages from the engine to the video output windows: the layers to
 * show, the time of the transition to them and their videomapping; and the
 * areas sampled for the pixel mapping, with their pixels back.
 */

import type { CustomModel } from '../stage/custom-model.js';
import type { StageObject } from '../stage/stage.js';
import type { OutputBlend } from './blend.js';
import type { Crop, MappingSurface } from './mapping.js';
import type { OutputMask } from './mask.js';
import type { ShowTimer, TimerState } from './show-timer.js';
import type { GoboContext, TextGobo } from './text-gobo.js';
import type { LayerState } from './video.js';

/** Composition to show */
export interface ComposeMessage {
    layers: LayerState[];
    /** When the source of each layer was put on, in milliseconds: videos and animated texts follow it */
    since: number[];
    /** Transition time in seconds; zero is a cut */
    transition: number;
    /** Text gobo presets of the show, for the gobo layers */
    gobos: TextGobo[];
    /** Live data of the dynamic texts */
    context: GoboContext;
    /** Timer presets of the show and their live states */
    timers: ShowTimer[];
    timerStates: Record<string, TimerState>;
    /** Videomapping of the output */
    surfaces: MappingSurface[];
    masks: OutputMask[];
    blend: OutputBlend;
    /** Seconds to move to this mapping from the one shown */
    morph: number;
    /** 3D mapping: for each projector of the surfaces, what it maps; and the imported models of the show */
    scenes3d: Record<string, Scene3d>;
    models: CustomModel[];
    /** A test image is shown on every surface instead of the program */
    testPattern: boolean;
    /** Name of the output, written on the test image */
    name: string;
}

/** Objects mapped in 3D from a projector */
export interface Scene3d {
    projector: StageObject;
    objects: StageObject[];
    viewpoint: [number, number, number];
}

/** IPC channel on which an output window reads an imported model */
export const VIDEO_MODEL_CHANNEL = 'backshade:video-model';

/** Area of the composition to sample for the pixel mapping */
export interface SampleRequest {
    key: string;
    /** Layer sampled, null for the whole program */
    layer: number | null;
    area: Crop;
    /** Pixels of the matrix */
    width: number;
    height: number;
}

/** Pixels of an area: red, green and blue by rows */
export interface SampleFrame {
    key: string;
    data: Uint8Array;
}

/** IPC channels of the areas to sample and of their pixels */
export const VIDEO_SAMPLE_CHANNEL = 'backshade:video-sample';
export const VIDEO_PIXELS_CHANNEL = 'backshade:video-pixels';

/** IPC channel of the video output windows */
export const VIDEO_OUTPUT_CHANNEL = 'backshade:video-output';

/** Bridge exposed by the preload to a video output window */
export interface VideoOutputBridge {
    onCompose(listener: (message: ComposeMessage) => void): void;
    onSample(listener: (requests: SampleRequest[]) => void): void;
    sendPixels(frames: SampleFrame[]): void;
    readModel(id: string): Promise<{ obj: string; mtl: string | null }>;
}
