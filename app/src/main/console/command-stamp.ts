/**
 * Instant of the live command being run, the same on the master and on the
 * nodes of a session. What would depend on chance is drawn from it, so every
 * machine draws the same.
 */

let stamp: number | null = null;

/** Runs something as the command of an instant */
export function withStamp<T>(at: number, run: () => T): T {
    stamp = at;
    try {
        return run();
    } finally {
        stamp = null;
    }
}

/** Seed of what starts now with this name */
export function seedFor(name: string): number {
    const text = `${name}:${stamp === null ? Math.random() : Math.round(stamp)}`;
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    }
    return hash >>> 0;
}

/** Number from 0 (included) to 1 (excluded) of a seed and a count, always the same */
export function seeded(seed: number, count: number): number {
    let value = (seed + Math.imul(count + 1, 0x6d2b79f5)) >>> 0;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}
