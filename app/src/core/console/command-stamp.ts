/**
 * What depends on chance in the live show (the random order of a chaser, for
 * example) is drawn from a seed, so the same seed always gives the same draw.
 */

/** Seed of what starts now with this name */
export function seedFor(name: string): number {
    const text = `${name}:${Math.random()}`;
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
