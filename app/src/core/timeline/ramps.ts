/**
 * Ramps of a level from a value to another in a time (25.4.1, decided by the
 * human on 2026-12-09): a Direction sends "bring this to X in N seconds" at
 * the exact instant and the client runs the ramp with its own timer, so the
 * network carries one command per ramp and not one value per step.
 */

/** Time between two steps of a ramp, in milliseconds */
const STEP_MS = 40;

interface Running {
    from: number;
    to: number;
    seconds: number;
    began: number;
    apply: (level: number) => void;
}

export class Ramps {
    private readonly running = new Map<string, Running>();
    private timer: NodeJS.Timeout | null = null;

    /**
     * Starts a ramp, in the place of the one that was moving the same thing.
     * @param key - What is moved
     * @param seconds - Zero or less: the value is set at once
     */
    start(key: string, from: number, to: number, seconds: number, apply: (level: number) => void): void {
        this.running.delete(key);
        if (seconds <= 0 || from === to) {
            apply(to);
        } else {
            apply(from);
            this.running.set(key, { from, to, seconds, began: Date.now(), apply });
        }
        this.follow();
    }

    /** Stops every ramp where it is */
    stopAll(): void {
        this.running.clear();
        this.follow();
    }

    private follow(): void {
        if (this.running.size > 0 && this.timer === null) {
            this.timer = setInterval(() => this.step(), STEP_MS);
            this.timer.unref();
        } else if (this.running.size === 0 && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    private step(): void {
        const now = Date.now();
        for (const [key, ramp] of [...this.running]) {
            const done = Math.min(1, (now - ramp.began) / (ramp.seconds * 1000));
            if (done >= 1) {
                this.running.delete(key);
            }
            ramp.apply(ramp.from + (ramp.to - ramp.from) * done);
        }
        this.follow();
    }
}
