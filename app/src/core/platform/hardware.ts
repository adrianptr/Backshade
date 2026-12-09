/**
 * Hardware of the machine where the engine runs, as the engines see it:
 * the playback of sound (and MIDI), the windows of the video outputs, the
 * displays and the USB DMX interfaces. The Electron application sets its
 * own once, before the engine starts; the core alone has none of them, so
 * its engines keep the state and drive only the network (Art-Net, mixers).
 */

import type { PlaybackCommand, PlaybackStatus } from '../../shared/audio/playback-protocol';
import type { UsbDmxDevice } from '../../shared/output/usb-dmx';
import type { SerialPortInfo, UsbDmxDeviceState } from '../../shared/transport/engine-api';
import type { VideoDisplay, VideoOutputConfig } from '../../shared/video/video';
import type { ComposeMessage, SampleRequest } from '../../shared/video/video-output-protocol';

/** What a bus does on this machine: the device it goes to, and whether it is heard */
export type BusRoute = (bus: string, device: string) => { device: string; audible: boolean };

/** Player of the sound and of the MIDI ports of the machine */
export interface Playback {
    open(): void;
    send(command: PlaybackCommand): void;
    setRoute(route: BusRoute): void;
    onStatus(listener: (status: PlaybackStatus) => void): void;
    close(): void;
    dispose(): void;
}

/** Window of a video output */
export interface VideoWindow {
    /** The output is on; otherwise the window only gives pixels */
    readonly shown: boolean;
    sample(requests: SampleRequest[]): void;
    apply(config: VideoOutputConfig): void;
    raise(): void;
    compose(message: ComposeMessage): void;
    close(): void;
}

/** USB DMX interfaces of the machine */
export interface UsbDmxPorts {
    /** The serial ports can be used on this machine */
    readonly available: boolean;
    configure(devices: readonly UsbDmxDevice[]): void;
    universes(): number[];
    send(universe: number, frame: Uint8Array): void;
    state(): UsbDmxDeviceState[];
    dispose(): Promise<void>;
}

export interface Hardware {
    createPlayback(): Playback;
    /** @param changed - Called when the connection of a device changes */
    createUsbDmx(changed: () => void): UsbDmxPorts;
    listSerialPorts(): Promise<SerialPortInfo[]>;
    listDisplays(): VideoDisplay[];
    /** Called when screens are plugged, unplugged or change resolution */
    onDisplaysChanged?(listener: () => void): void;
    /**
     * Opens the window of a video output, null without displays.
     * @param pixels - Called with the frames of the sampled areas
     */
    createVideoWindow(config: VideoOutputConfig, shown: boolean, pixels: (frames: unknown) => void): VideoWindow | null;
}

/** Playback that plays nothing: the sound is on the machines that have it */
class SilentPlayback implements Playback {
    open(): void {}
    send(): void {}
    setRoute(): void {}
    onStatus(): void {}
    close(): void {}
    dispose(): void {}
}

/** No USB DMX interfaces */
class NoUsbDmx implements UsbDmxPorts {
    readonly available = false;
    configure(): void {}
    universes(): number[] {
        return [];
    }
    send(): void {}
    state(): UsbDmxDeviceState[] {
        return [];
    }
    async dispose(): Promise<void> {}
}

/** The hardware of the core alone: nothing but the network */
export const NO_HARDWARE: Hardware = {
    createPlayback: () => new SilentPlayback(),
    createUsbDmx: () => new NoUsbDmx(),
    listSerialPorts: async () => [],
    listDisplays: () => [],
    createVideoWindow: () => null
};

let current: Hardware = NO_HARDWARE;

/**
 * Sets the hardware of the machine. To be called once, before the engine starts.
 */
export function setHardware(hardware: Hardware): void {
    current = hardware;
}

/** The hardware of the machine */
export function hardware(): Hardware {
    return current;
}
