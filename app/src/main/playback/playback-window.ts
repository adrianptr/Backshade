/**
 * Playback window: a hidden window that plays the sound of the show (and,
 * in the next steps, drives the video outputs). It keeps playing whatever
 * section the interface shows. The engine sends it commands and receives its
 * reports; commands sent before it is ready wait in a queue. In a session
 * every machine plays all the sound and makes silent the buses of the others,
 * so positions and ends are the same and a bus can change machine at once.
 */

import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import {
    PLAYBACK_COMMAND_CHANNEL,
    PLAYBACK_STATUS_CHANNEL,
    type PlaybackCommand,
    type PlaybackStatus
} from '../../shared/audio/playback-protocol';
import { PLAYBACK_PRELOAD_FILE } from '../paths';
import * as appProtocol from '../protocol/app-protocol';

const PAGE = 'renderer/playback.html';

/** What a bus does on this machine: the device it goes to, and whether it is heard */
export type BusRoute = (bus: string, device: string) => { device: string; audible: boolean };

type OutputCommand = Extract<PlaybackCommand, { type: 'output' }>;

export class PlaybackWindow {
    private window: BrowserWindow | null = null;
    private ready = false;
    private readonly queue: PlaybackCommand[] = [];
    private readonly listeners: Array<(status: PlaybackStatus) => void> = [];

    private route: BusRoute = (_bus, device) => ({ device, audible: true });
    /** Output asked for each bus, as asked */
    private readonly outputs = new Map<string, OutputCommand>();
    private readonly receive = (event: IpcMainEvent, status: PlaybackStatus): void => {
        if (this.window === null || event.sender !== this.window.webContents) {
            return;
        }
        if (status.type === 'ready') {
            this.ready = true;
            this.queue.splice(0).forEach((command) => this.deliver(command));
        }
        this.listeners.forEach((listener) => listener(status));
    };

    constructor() {
        ipcMain.on(PLAYBACK_STATUS_CHANNEL, this.receive);
    }

    /**
     * Opens the window, hidden, if it is not open.
     */
    open(): void {
        if (this.window !== null) {
            return;
        }
        const window = new BrowserWindow({
            show: false,
            width: 320,
            height: 200,
            skipTaskbar: true,
            title: 'Backshade playback',
            webPreferences: {
                preload: PLAYBACK_PRELOAD_FILE,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true,
                autoplayPolicy: 'no-user-gesture-required',
                // Sound must not slow down while the window is hidden
                backgroundThrottling: false
            }
        });
        window.on('closed', () => {
            // The buses of a new page start anew
            this.outputs.clear();
            this.window = null;
            this.ready = false;
        });
        void window.loadURL(appProtocol.pageUrl(PAGE));
        this.window = window;
    }

    /**
     * Sends a command; it waits in the queue until the window is ready.
     */
    send(command: PlaybackCommand): void {
        if (command.type === 'output') {
            this.outputs.set(command.bus, command);
        } else if (command.type === 'play' && !this.outputs.has(command.bus)) {
            // A bus is routed before anything sounds on it
            this.send({ type: 'output', bus: command.bus, device: '', volume: 1 });
        }
        this.deliver(command.type === 'output' ? this.routed(command) : command);
    }

    /** Chooses what each bus does on this machine, and applies it to those in use */
    setRoute(route: BusRoute): void {
        this.route = route;
        for (const command of this.outputs.values()) {
            this.deliver(this.routed(command));
        }
    }

    private routed(command: OutputCommand): OutputCommand {
        const { device, audible } = this.route(command.bus, command.device);
        return { ...command, device, volume: audible ? command.volume : 0 };
    }

    private deliver(command: PlaybackCommand): void {
        if (this.window === null) {
            this.open();
        }
        if (!this.ready || this.window === null) {
            this.queue.push(command);
            return;
        }
        this.window.webContents.send(PLAYBACK_COMMAND_CHANNEL, command);
    }

    /** Registers a listener for the reports of the window */
    onStatus(listener: (status: PlaybackStatus) => void): void {
        this.listeners.push(listener);
    }

    /** Closes the window, when the application quits */
    close(): void {
        this.window?.destroy();
        this.window = null;
    }

    /** Closes for good a window that is not used any more */
    dispose(): void {
        ipcMain.removeListener(PLAYBACK_STATUS_CHANNEL, this.receive);
        this.close();
    }
}
