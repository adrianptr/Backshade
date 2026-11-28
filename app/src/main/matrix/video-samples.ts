/**
 * Pixels of the video outputs asked by the video effects of the matrices
 * (pixel mapping). Drawing an effect asks for an area of an output at the
 * size of the matrix; the video engine has the window of that output sample
 * it and the frames come back here. An area no longer drawn is dropped.
 */

import type { SampleRequest, SampleFrame } from '../../shared/video/video-output-protocol';

/** An area not drawn for this long is not sampled any more, in milliseconds */
const KEEP_MS = 1000;
const CHECK_MS = 250;

interface Wanted {
    output: string;
    request: SampleRequest;
    used: number;
    frame: Uint8Array | null;
}

export class VideoSamples {
    private readonly wanted = new Map<string, Wanted>();
    /** Engines that sample, the last one at work */
    private readonly listeners: Array<(requests: Map<string, SampleRequest[]>) => void> = [];
    private timer: NodeJS.Timeout | null = null;
    private pending = false;

    /**
     * Called when the areas to sample change, by output. Only the last
     * registered is called; the function returned gives back the one before.
     */
    onChange(listener: (requests: Map<string, SampleRequest[]>) => void): () => void {
        this.listeners.push(listener);
        return () => {
            this.listeners.splice(this.listeners.indexOf(listener), 1);
        };
    }

    /** Latest pixels of an area (red, green, blue by rows), null while none came */
    demand(output: string, area: Omit<SampleRequest, 'key'>): Uint8Array | null {
        const key = JSON.stringify([output, area.layer, area.area, area.width, area.height]);
        let item = this.wanted.get(key);
        if (item === undefined) {
            item = { output, request: { ...area, key }, used: 0, frame: null };
            this.wanted.set(key, item);
            this.announce();
            this.timer ??= setInterval(() => this.drop(), CHECK_MS);
        }
        item.used = performance.now();
        return item.frame;
    }

    /** Takes frames sent by an output window; anything else is ignored */
    receive(output: string, frames: unknown): void {
        for (const frame of Array.isArray(frames) ? frames as Array<Partial<SampleFrame>> : []) {
            const item = this.wanted.get(String(frame?.key));
            if (item !== undefined && item.output === output && frame.data instanceof Uint8Array
                && frame.data.length === item.request.width * item.request.height * 3) {
                item.frame = frame.data;
            }
        }
    }

    private drop(): void {
        const limit = performance.now() - KEEP_MS;
        let changed = false;
        for (const [key, item] of this.wanted) {
            if (item.used < limit) {
                this.wanted.delete(key);
                changed = true;
            }
        }
        if (changed) {
            this.announce();
        }
        if (this.wanted.size === 0 && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    /** Once for all the changes of the same moment, outside the drawing of the effects */
    private announce(): void {
        if (this.pending) {
            return;
        }
        this.pending = true;
        setImmediate(() => {
            this.pending = false;
            const requests = new Map<string, SampleRequest[]>();
            for (const { output, request } of this.wanted.values()) {
                requests.set(output, [...(requests.get(output) ?? []), request]);
            }
            this.listeners.at(-1)?.(requests);
        });
    }
}

/** The one the effects and the video engine share */
export const videoSamples = new VideoSamples();
