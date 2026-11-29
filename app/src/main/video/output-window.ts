/**
 * Window of a video output: on the chosen display, fullscreen or at a
 * position and size, without frame. It shows the composition sent by the
 * engine; the last one is sent again when the page is ready. An output that
 * is off but sampled by the pixel mapping has a window that is never shown.
 */

import { BrowserWindow, screen, type Display } from 'electron';
import { VIDEO_OUTPUT_CHANNEL, VIDEO_PIXELS_CHANNEL, VIDEO_SAMPLE_CHANNEL, type ComposeMessage, type SampleRequest } from '../../shared/video/video-output-protocol';
import { outputPixels } from '../../shared/video/surface';
import type { VideoOutputConfig, VideoDisplay } from '../../shared/video/video';
import type { VideoWindow } from '../../core/platform/hardware';
import { VIDEO_OUTPUT_PRELOAD_FILE } from '../paths';
import * as appProtocol from '../protocol/app-protocol';

const PAGE = 'renderer/video-output.html';

/**
 * Displays of the computer.
 */
export function listDisplays(): VideoDisplay[] {
    const primary = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((display, index) => ({
        id: String(display.id),
        label: display.label !== '' ? display.label : `Display ${index + 1}`,
        // The real pixels, also on a scaled desktop
        width: Math.round(display.size.width * display.scaleFactor),
        height: Math.round(display.size.height * display.scaleFactor),
        primary: display.id === primary
    }));
}

function displayOf(id: string): Display {
    return screen.getAllDisplays().find((display) => String(display.id) === id) ?? screen.getPrimaryDisplay();
}

export class OutputWindow implements VideoWindow {
    private readonly window: BrowserWindow;
    private ready = false;
    private last: ComposeMessage | null = null;
    private samples: SampleRequest[] = [];

    /**
     * @param shown - The output is on; otherwise it only gives pixels
     * @param pixels - Called with the frames of the sampled areas
     */
    constructor(config: VideoOutputConfig, readonly shown: boolean, pixels: (frames: unknown) => void) {
        this.window = new BrowserWindow({
            show: false,
            frame: false,
            backgroundColor: '#000000',
            title: config.name,
            skipTaskbar: true,
            webPreferences: {
                preload: VIDEO_OUTPUT_PRELOAD_FILE,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true,
                autoplayPolicy: 'no-user-gesture-required',
                backgroundThrottling: false
            }
        });
        this.window.webContents.ipc.on(VIDEO_PIXELS_CHANNEL, (_event, frames: unknown) => pixels(frames));
        this.window.webContents.on('did-finish-load', () => {
            this.ready = true;
            this.sample(this.samples);
            if (this.last !== null) {
                this.compose(this.last);
            }
        });
        this.apply(config);
        void this.window.loadURL(appProtocol.pageUrl(PAGE));
        if (shown) {
            this.window.showInactive();
        }
    }

    /** Areas to sample for the pixel mapping */
    sample(requests: SampleRequest[]): void {
        this.samples = requests;
        if (this.ready && !this.window.isDestroyed()) {
            this.window.webContents.send(VIDEO_SAMPLE_CHANNEL, requests);
        }
    }

    /**
     * Places the window on its display, fullscreen or at its position and size.
     */
    apply(config: VideoOutputConfig): void {
        const bounds = displayOf(config.display).bounds;
        this.window.setTitle(config.name);
        const pixels = outputPixels(config);
        if (!this.shown) {
            // Never on screen: only the proportions of the output matter
            this.window.setContentSize(640, Math.max(64, Math.round(640 * pixels.height / pixels.width)));
            return;
        }
        if (config.fullscreen) {
            this.window.setFullScreen(false);
            this.window.setBounds(bounds);
            this.window.setFullScreen(true);
        } else {
            this.window.setFullScreen(false);
            // The pixels of the output, whatever the scaling of the screen
            const scale = displayOf(config.display).scaleFactor;
            this.window.setBounds({
                x: bounds.x + config.x,
                y: bounds.y + config.y,
                width: Math.round(pixels.width / scale),
                height: Math.round(pixels.height / scale)
            });
        }
    }

    /** Brings the window above the other windows */
    raise(): void {
        this.window.moveTop();
    }

    compose(message: ComposeMessage): void {
        this.last = message;
        if (this.ready && !this.window.isDestroyed()) {
            this.window.webContents.send(VIDEO_OUTPUT_CHANNEL, message);
        }
    }

    close(): void {
        if (!this.window.isDestroyed()) {
            this.window.destroy();
        }
    }
}
