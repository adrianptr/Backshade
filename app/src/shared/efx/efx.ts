/**
 * Movement effects (EFX, Phase 17, requested by the human on 2026-11-28,
 * decided on 2026-12-09): the pan and tilt of moving heads follow a closed
 * path. An EFX names the fixtures it moves (patched fixtures and groups),
 * the shape of the path, its size, rotation and speed, the offset between
 * fixtures and its centre. Saved in show.json under "efx". Shared between
 * engine and interface.
 */

/** Ready shapes, in presentation order */
export const EFX_SHAPES = ['circle', 'eight', 'line', 'square', 'triangle', 'diamond', 'lissajous'] as const;

export type EfxShape = typeof EFX_SHAPES[number];

/** Direction the path is run */
export const EFX_DIRECTIONS = ['forward', 'backward'] as const;

export type EfxDirection = typeof EFX_DIRECTIONS[number];

/** What happens at the end of a cycle: starts again, goes back, or stops there */
export const EFX_MODES = ['loop', 'bounce', 'oneShot'] as const;

export type EfxMode = typeof EFX_MODES[number];

/** EFX places, in one bank like the chasers */
export const EFX_SLOTS = 12;

/** Longest name of an EFX */
export const EFX_NAME_MAX_LENGTH = 60;

/** Most EFX in a show, and most fixtures and groups in one */
export const EFX_LIMITS = { efx: 100, fixtures: 128, groups: 32, presets: 32 } as const;

/** Limits of the parameters */
export const EFX_RANGES = {
    /** Cycles per minute */
    speed: { min: 0.1, max: 600 },
    /** Beats of a cycle when it follows the shared tempo */
    beats: { min: 0.25, max: 64 },
    /** Fraction of the whole travel of pan and tilt */
    size: { min: 0, max: 1 },
    /** Degrees */
    rotation: { min: -180, max: 180 },
    /** Fraction of a cycle spread over the fixtures: 0 all together, 1 a whole cycle */
    spread: { min: 0, max: 1 },
    /** Seconds the size takes to grow or to shrink */
    fade: { min: 0, max: 60 },
    /** Whole numbers of the Lissajous curve */
    lissajous: { min: 1, max: 9 }
} as const;

/** Where the path is centred: around the position the fixtures have when the EFX starts, or a position of its own (0 to 1 of the travel) */
export interface EfxCentre {
    mode: 'current' | 'fixed';
    pan: number;
    tilt: number;
}

/** Lissajous curve: x = sin(a t + phase), y = sin(b t) */
export interface EfxLissajous {
    a: number;
    b: number;
    /** Degrees */
    phase: number;
}

/** Shape of the user, 17.3: a closed path of points on the square from -1 to 1 */
export interface CustomShape {
    id: string;
    name: string;
    points: Array<[number, number]>;
    /** The corners are rounded: a smooth curve through the points */
    smooth: boolean;
}

export interface Efx {
    id: string;
    /** Place, 1 to EFX_SLOTS */
    slot: number;
    name: string;
    /** One of the ready shapes, or the identifier of a shape of the user */
    shape: string;
    lissajous: EfxLissajous;
    /** Patched fixtures and groups moved, in order: the order of the offset */
    fixtures: string[];
    groups: string[];
    /** Size of the path in pan and in tilt, as a fraction of the whole travel */
    width: number;
    height: number;
    /** Degrees */
    rotation: number;
    /** Cycles per minute */
    speed: number;
    /** The cycle follows the shared tempo of the timeline playing: it lasts `beats` beats */
    followTempo: boolean;
    beats: number;
    direction: EfxDirection;
    mode: EfxMode;
    spread: number;
    centre: EfxCentre;
    /** Seconds the size takes to grow when it starts and to shrink when it stops */
    fadeIn: number;
    fadeOut: number;
}

/** Parameters of an EFX saved to be reused, 17.3: everything but the place and the fixtures */
export interface EfxPreset extends Omit<Efx, 'slot' | 'fixtures' | 'groups'> {}

/** Efx section of show.json */
export interface ShowEfx {
    efx: Efx[];
    shapes: CustomShape[];
    presets: EfxPreset[];
}

/** An EFX being played */
export interface EfxPlayback {
    id: string;
}

/** Playback state of the EFX */
export interface EfxState {
    /** EFX on, in order of activation; the ones fading out are not listed */
    active: EfxPlayback[];
}

const num = (value: unknown, min: number, max: number, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

const text = (value: unknown, max: number, fallback: string): string =>
    typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, max) : fallback;

const ids = (value: unknown, max: number): string[] =>
    Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string' && item !== ''))].slice(0, max) : [];

/** An EFX with the parameters of a new one */
export function newEfx(id: string, slot: number, name: string): Efx {
    return {
        id,
        slot,
        name,
        shape: 'circle',
        lissajous: { a: 3, b: 2, phase: 90 },
        fixtures: [],
        groups: [],
        width: 0.3,
        height: 0.3,
        rotation: 0,
        speed: 12,
        followTempo: false,
        beats: 4,
        direction: 'forward',
        mode: 'loop',
        spread: 0,
        centre: { mode: 'current', pan: 0.5, tilt: 0.5 },
        fadeIn: 1,
        fadeOut: 1
    };
}

function readEfx(value: unknown, used: Set<number>, ids_: Set<string>, shapeIds: ReadonlySet<string>, preset = false): Efx | null {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    if (typeof input.id !== 'string' || input.id === '' || ids_.has(input.id)) {
        return null;
    }
    const slot = preset ? 1 : Number.isInteger(input.slot) ? input.slot as number : 0;
    if (slot < 1 || slot > EFX_SLOTS || used.has(slot)) {
        return null;
    }
    used.add(slot);
    ids_.add(input.id);
    const base = newEfx(input.id, slot, text(input.name, EFX_NAME_MAX_LENGTH, 'EFX'));
    const shape = typeof input.shape === 'string' && ((EFX_SHAPES as readonly string[]).includes(input.shape) || shapeIds.has(input.shape)) ? input.shape : base.shape;
    const lissajous = (typeof input.lissajous === 'object' && input.lissajous !== null ? input.lissajous : {}) as Record<string, unknown>;
    const centre = (typeof input.centre === 'object' && input.centre !== null ? input.centre : {}) as Record<string, unknown>;
    return {
        ...base,
        shape,
        lissajous: {
            a: Math.round(num(lissajous.a, EFX_RANGES.lissajous.min, EFX_RANGES.lissajous.max, base.lissajous.a)),
            b: Math.round(num(lissajous.b, EFX_RANGES.lissajous.min, EFX_RANGES.lissajous.max, base.lissajous.b)),
            phase: num(lissajous.phase, 0, 360, base.lissajous.phase)
        },
        fixtures: ids(input.fixtures, EFX_LIMITS.fixtures),
        groups: ids(input.groups, EFX_LIMITS.groups),
        width: num(input.width, EFX_RANGES.size.min, EFX_RANGES.size.max, base.width),
        height: num(input.height, EFX_RANGES.size.min, EFX_RANGES.size.max, base.height),
        rotation: num(input.rotation, EFX_RANGES.rotation.min, EFX_RANGES.rotation.max, 0),
        speed: num(input.speed, EFX_RANGES.speed.min, EFX_RANGES.speed.max, base.speed),
        followTempo: input.followTempo === true,
        beats: num(input.beats, EFX_RANGES.beats.min, EFX_RANGES.beats.max, base.beats),
        direction: (EFX_DIRECTIONS as readonly unknown[]).includes(input.direction) ? input.direction as EfxDirection : 'forward',
        mode: (EFX_MODES as readonly unknown[]).includes(input.mode) ? input.mode as EfxMode : 'loop',
        spread: num(input.spread, EFX_RANGES.spread.min, EFX_RANGES.spread.max, 0),
        centre: {
            mode: centre.mode === 'fixed' ? 'fixed' : 'current',
            pan: num(centre.pan, 0, 1, 0.5),
            tilt: num(centre.tilt, 0, 1, 0.5)
        },
        fadeIn: num(input.fadeIn, EFX_RANGES.fade.min, EFX_RANGES.fade.max, base.fadeIn),
        fadeOut: num(input.fadeOut, EFX_RANGES.fade.min, EFX_RANGES.fade.max, base.fadeOut)
    };
}

/** Most points of a shape of the user */
export const MAX_SHAPE_POINTS = 64;

function readShape(value: unknown, used: Set<string>): CustomShape | null {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    if (typeof input.id !== 'string' || input.id === '' || used.has(input.id) || (EFX_SHAPES as readonly string[]).includes(input.id)) {
        return null;
    }
    const points: Array<[number, number]> = [];
    if (Array.isArray(input.points)) {
        for (const point of input.points.slice(0, MAX_SHAPE_POINTS)) {
            if (Array.isArray(point) && typeof point[0] === 'number' && typeof point[1] === 'number' && Number.isFinite(point[0]) && Number.isFinite(point[1])) {
                points.push([Math.min(1, Math.max(-1, point[0])), Math.min(1, Math.max(-1, point[1]))]);
            }
        }
    }
    if (points.length < 3) {
        return null;
    }
    used.add(input.id);
    return { id: input.id, name: text(input.name, EFX_NAME_MAX_LENGTH, 'Shape'), points, smooth: input.smooth === true };
}

/** Reads the efx section: what is not valid is dropped; a missing section is an empty one */
export function normalizeEfx(value: unknown): ShowEfx {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    const shapeIds = new Set<string>();
    const shapes = (Array.isArray(input.shapes) ? input.shapes : []).flatMap((item) => {
        const shape = readShape(item, shapeIds);
        return shape === null ? [] : [shape];
    });
    const slots = new Set<number>();
    const efxIds = new Set<string>();
    const efx = (Array.isArray(input.efx) ? input.efx.slice(0, EFX_LIMITS.efx) : []).flatMap((item) => {
        const read = readEfx(item, slots, efxIds, shapeIds);
        return read === null ? [] : [read];
    });
    const presetIds = new Set<string>();
    const presets = (Array.isArray(input.presets) ? input.presets.slice(0, EFX_LIMITS.presets) : []).flatMap((item) => {
        const read = readEfx(item, new Set<number>(), presetIds, shapeIds, true);
        if (read === null) {
            return [];
        }
        const { slot: _slot, fixtures: _fixtures, groups: _groups, ...preset } = read;
        return [preset];
    });
    return { efx: efx.sort((a, b) => a.slot - b.slot), shapes, presets };
}
