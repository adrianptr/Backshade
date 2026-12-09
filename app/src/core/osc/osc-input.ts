/**
 * UDP ports of the OSC surfaces: one socket for each surface that has a
 * listening port, opened and closed as the surfaces of the show change. The
 * feedback is sent from the same socket, so a surface that answers to the
 * sender of its messages (TouchOSC does) finds the same port.
 */

import dgram from 'node:dgram';
import type { OscSurface, OscSurfaceStatus } from '../../shared/osc/osc';
import { parseOsc, type OscReceived } from './osc-parse';

interface Open {
    port: number;
    socket: dgram.Socket;
    status: OscSurfaceStatus;
}

export class OscInput {
    private readonly open = new Map<string, Open>();
    private readonly onMessage: (surface: string, message: OscReceived) => void;
    private readonly onStatus: () => void;

    /**
     * @param onMessage - Called with the identifier of the surface and each message received
     * @param onStatus - Called when a port opens, closes or fails
     */
    constructor(onMessage: (surface: string, message: OscReceived) => void, onStatus: () => void) {
        this.onMessage = onMessage;
        this.onStatus = onStatus;
    }

    /** Opens the ports of the surfaces and closes the others */
    configure(surfaces: readonly OscSurface[]): void {
        const wanted = new Map(surfaces.filter((surface) => surface.listenPort > 0).map((surface) => [surface.id, surface]));
        for (const [id, entry] of [...this.open]) {
            if (wanted.get(id)?.listenPort !== entry.port) {
                entry.socket.close();
                this.open.delete(id);
            }
        }
        for (const surface of wanted.values()) {
            if (!this.open.has(surface.id)) {
                this.listen(surface);
            }
        }
        this.onStatus();
    }

    /** Status of the surfaces that listen or failed to */
    statuses(): OscSurfaceStatus[] {
        return [...this.open.values()].map((entry) => entry.status);
    }

    /** Sends a packet from the port of a surface; false when it does not listen */
    send(surface: string, host: string, port: number, packet: Buffer): boolean {
        const entry = this.open.get(surface);
        if (entry === undefined || !entry.status.listening) {
            return false;
        }
        entry.socket.send(packet, port, host, (error) => {
            if (error !== null) {
                console.warn('OSC feedback failed:', error.message);
            }
        });
        return true;
    }

    close(): void {
        this.open.forEach((entry) => entry.socket.close());
        this.open.clear();
    }

    private listen(surface: OscSurface): void {
        const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        const status: OscSurfaceStatus = { id: surface.id, listening: false, error: '' };
        socket.unref();
        socket.on('message', (data) => parseOsc(data).forEach((message) => this.onMessage(surface.id, message)));
        socket.on('error', (error) => {
            console.warn(`OSC port ${surface.listenPort} failed:`, error.message);
            status.listening = false;
            status.error = error.message;
            this.onStatus();
        });
        socket.bind(surface.listenPort, () => {
            status.listening = true;
            this.onStatus();
        });
        this.open.set(surface.id, { port: surface.listenPort, socket, status });
    }
}
