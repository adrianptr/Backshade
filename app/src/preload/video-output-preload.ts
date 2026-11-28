/**
 * Bridge of a video output window: it receives the compositions sent by
 * the engine and the areas to sample, and sends back their pixels. Nothing
 * else of Electron is exposed.
 */

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ComposeMessage, SampleRequest, VideoOutputBridge } from '../shared/video/video-output-protocol';

// Equal to shared/video/video-output-protocol.ts: the sandboxed preload cannot import other files
const CHANNEL = 'backshade:video-output';
const SAMPLE_CHANNEL = 'backshade:video-sample';
const PIXELS_CHANNEL = 'backshade:video-pixels';
const MODEL_CHANNEL = 'backshade:video-model';

const bridge: VideoOutputBridge = {
    onCompose: (listener) => {
        ipcRenderer.on(CHANNEL, (_event: IpcRendererEvent, message: ComposeMessage) => listener(message));
    },
    onSample: (listener) => {
        ipcRenderer.on(SAMPLE_CHANNEL, (_event: IpcRendererEvent, requests: SampleRequest[]) => listener(requests));
    },
    sendPixels: (frames) => ipcRenderer.send(PIXELS_CHANNEL, frames),
    readModel: (id) => ipcRenderer.invoke(MODEL_CHANNEL, id)
};

contextBridge.exposeInMainWorld('backshadeVideoOutput', bridge);
