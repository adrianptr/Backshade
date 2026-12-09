/**
 * Common time of a session. The clock used between the machines is monotonic
 * (it does not jump when the system clock is corrected). A machine asks
 * another one (a Direction its client, a redundancy its client) the time over and over: from the four instants of each exchange come
 * the latency and the difference of the two clocks, as in NTP. The fastest
 * recent exchange gives the difference, since it was delayed the least.
 */

/** Time of this machine for the session, in milliseconds */
export const sessionTime = (): number => performance.timeOrigin + performance.now();

/** Exchanges kept: about half a minute */
const KEPT = 15;

export class ClockEstimate {
    private samples: Array<{ delay: number; offset: number }> = [];

    /**
     * @param sent - Node: when it asked
     * @param received - Master: when the question came
     * @param answered - Master: when it answered
     * @param back - Node: when the answer came
     */
    add(sent: number, received: number, answered: number, back: number): void {
        const delay = (back - sent) - (answered - received);
        const offset = ((received - sent) + (answered - back)) / 2;
        if (Number.isFinite(delay) && Number.isFinite(offset) && delay >= 0) {
            this.samples = [...this.samples, { delay, offset }].slice(-KEPT);
        }
    }

    get known(): boolean {
        return this.samples.length > 0;
    }

    /** One way delay, the middle one of the recent exchanges, in milliseconds */
    get latency(): number {
        const delays = this.samples.map((sample) => sample.delay).sort((a, b) => a - b);
        return (delays[Math.floor(delays.length / 2)] ?? 0) / 2;
    }

    /** Time of the machine asked minus time of this one, in milliseconds */
    get offset(): number {
        return this.samples.reduce((best, sample) => sample.delay < best.delay ? sample : best, this.samples[0] ?? { delay: 0, offset: 0 }).offset;
    }
}
