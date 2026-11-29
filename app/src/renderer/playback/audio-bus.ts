/**
 * One audio output of the playback window with its own volume: the player,
 * or an audio track of a timeline. It keeps the device asked for, so it
 * plays on the default one while that device is gone and goes back to it
 * when it is plugged in again.
 */

export class AudioBus {
    readonly context = new AudioContext();
    readonly master: GainNode;
    /** Device asked for; empty is the default output of the system */
    private wanted = '';
    /** Device playing now */
    private applied = '';
    /** Changes of device are made one at a time, in order */
    private pending: Promise<void> = Promise.resolve();

    /** @param volume - Volume of a bus made now: a silent one never starts loud */
    constructor(volume: number) {
        this.master = this.context.createGain();
        this.master.gain.value = volume;
        this.master.connect(this.context.destination);
    }

    setVolume(volume: number): void {
        this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.02);
    }

    setDevice(device: string): void {
        this.wanted = device;
        this.queue(() => this.apply(device));
    }

    /**
     * Follows the devices plugged in and out.
     * @param present - Identifiers of the audio outputs of the computer now
     */
    follow(present: ReadonlySet<string>): void {
        this.queue(async () => {
            const device = present.has(this.wanted) ? this.wanted : '';
            if (device !== this.applied) {
                await this.apply(device);
            }
            // Losing its device can leave the context stopped
            if (this.context.state !== 'running') {
                await this.context.resume();
            }
        });
    }

    private async apply(device: string): Promise<void> {
        try {
            await this.context.setSinkId(device);
            this.applied = device;
        } catch {
            // An output that is gone falls back to the default one
            await this.context.setSinkId('');
            this.applied = '';
        }
    }

    private queue(task: () => Promise<void>): void {
        this.pending = this.pending.then(task).catch((error: unknown) => console.warn('Audio output not changed', error));
    }
}
