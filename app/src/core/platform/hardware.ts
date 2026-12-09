/**
 * Hardware of the machine where the engine runs, as the engines see it:
 * the playback of sound (and MIDI), the windows of the video outputs, the
 * displays and the USB DMX interfaces. The Electron application sets its
 * own once, before the engine starts; a standby engine has none of them
 * until it takes over, and a headless engine has none: both keep the state
 * and drive only the network (Art-Net, mixers).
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

/** No hardware: nothing but the network */
export const NO_HARDWARE: Hardware = {
    createPlayback: () => new SilentPlayback(),
    createUsbDmx: () => new NoUsbDmx(),
    listSerialPorts: async () => [],
    listDisplays: () => [],
    createVideoWindow: () => null
};

/** Playback that gets its real player when the hardware is switched on, and keeps what was asked of it before */
class SwitchPlayback implements Playback {
    private real: Playback | null = null;
    private opened = false;
    private route: BusRoute | null = null;
    private readonly listeners: Array<(status: PlaybackStatus) => void> = [];

    open(): void {
        this.opened = true;
        this.real?.open();
    }

    send(command: PlaybackCommand): void {
        this.real?.send(command);
    }

    setRoute(route: BusRoute): void {
        this.route = route;
        this.real?.setRoute(route);
    }

    onStatus(listener: (status: PlaybackStatus) => void): void {
        this.listeners.push(listener);
        this.real?.onStatus(listener);
    }

    close(): void {
        this.opened = false;
        this.real?.close();
    }

    dispose(): void {
        this.real?.dispose();
    }

    /** Gives the real player what was asked while there was none */
    attach(real: Playback): void {
        this.real = real;
        this.listeners.forEach((listener) => real.onStatus(listener));
        if (this.route !== null) {
            real.setRoute(this.route);
        }
        if (this.opened) {
            real.open();
        }
    }
}

/** USB DMX interfaces that get the real ones when the hardware is switched on, with the devices chosen before */
class SwitchUsbDmx implements UsbDmxPorts {
    private real: UsbDmxPorts | null = null;
    private devices: readonly UsbDmxDevice[] = [];

    get available(): boolean {
        return this.real?.available ?? false;
    }

    configure(devices: readonly UsbDmxDevice[]): void {
        this.devices = devices;
        this.real?.configure(devices);
    }

    universes(): number[] {
        return this.real?.universes() ?? [];
    }

    send(universe: number, frame: Uint8Array): void {
        this.real?.send(universe, frame);
    }

    state(): UsbDmxDeviceState[] {
        return this.real?.state() ?? [];
    }

    async dispose(): Promise<void> {
        await this.real?.dispose();
    }

    attach(real: UsbDmxPorts): void {
        this.real = real;
        real.configure(this.devices);
    }
}

/**
 * Hardware of a standby engine (26.3.2): it is the empty one until the
 * engine takes over, then the machine's one. The sound player and the USB
 * interfaces are made with the engine, so they are given their real
 * counterparts at the switch; the windows of the video outputs are asked
 * every time, so they follow by themselves.
 */
export class SwitchableHardware implements Hardware {
    private target: Hardware;
    private readonly players: SwitchPlayback[] = [];
    private readonly usbs: Array<{ ports: SwitchUsbDmx; changed: () => void }> = [];
    private on = false;

    constructor(base: Hardware = NO_HARDWARE) {
        this.target = base;
    }

    createPlayback(): Playback {
        const player = new SwitchPlayback();
        this.players.push(player);
        return player;
    }

    createUsbDmx(changed: () => void): UsbDmxPorts {
        const ports = new SwitchUsbDmx();
        this.usbs.push({ ports, changed });
        return ports;
    }

    listSerialPorts(): Promise<SerialPortInfo[]> {
        return this.target.listSerialPorts();
    }

    listDisplays(): VideoDisplay[] {
        return this.target.listDisplays();
    }

    onDisplaysChanged(listener: () => void): void {
        this.target.onDisplaysChanged?.(listener);
    }

    createVideoWindow(config: VideoOutputConfig, shown: boolean, pixels: (frames: unknown) => void): VideoWindow | null {
        return this.target.createVideoWindow(config, shown, pixels);
    }

    /** Switches to the real hardware, once */
    activate(real: Hardware): void {
        if (this.on) {
            return;
        }
        this.on = true;
        this.target = real;
        this.players.forEach((player) => player.attach(real.createPlayback()));
        this.usbs.forEach((item) => item.ports.attach(real.createUsbDmx(item.changed)));
    }
}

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
