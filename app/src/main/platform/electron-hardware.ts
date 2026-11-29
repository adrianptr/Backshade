/**
 * Hardware of the computer in the Electron application: the playback
 * window, the windows of the video outputs, the displays and the USB DMX
 * interfaces. Set before the engine starts.
 */

import { screen } from 'electron';
import { setHardware } from '../../core/platform/hardware';
import { PlaybackWindow } from '../playback/playback-window';
import { listSerialPorts } from '../usbdmx/serial-binding';
import { portId, UsbDmxManager } from '../usbdmx/usb-dmx-manager';
import { listDisplays, OutputWindow } from '../video/output-window';

/**
 * Gives the engine the hardware of this computer.
 */
export function installElectronHardware(): void {
    setHardware({
        createPlayback: () => new PlaybackWindow(),
        createUsbDmx: (changed) => new UsbDmxManager(changed),
        listSerialPorts: async () => (await listSerialPorts())
            .map((port) => ({
                path: port.path,
                serialNumber: port.serialNumber ?? null,
                manufacturer: port.manufacturer ?? null,
                vendorId: port.vendorId ?? null,
                productId: port.productId ?? null,
                id: portId(port),
                // FTDI, the chip of Enttec and of most compatible interfaces
                likelyDmx: port.vendorId?.toLowerCase() === '0403'
            }))
            .sort((a, b) => Number(b.likelyDmx) - Number(a.likelyDmx) || a.path.localeCompare(b.path)),
        listDisplays,
        onDisplaysChanged: (listener) => {
            for (const event of ['display-added', 'display-removed', 'display-metrics-changed'] as const) {
                screen.on(event as 'display-added', () => listener());
            }
        },
        createVideoWindow: (config, shown, pixels) => new OutputWindow(config, shown, pixels)
    });
}
