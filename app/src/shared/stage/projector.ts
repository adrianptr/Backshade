/**
 * Virtual video projectors of the 3D stage: lens (throw ratio and shift, as
 * on the data sheets), brightness, shape of the image and the video output
 * that feeds them.
 */

export type ProjectorAspect = '16:9' | '16:10' | '4:3';
export const PROJECTOR_ASPECTS: readonly ProjectorAspect[] = ['16:9', '16:10', '4:3'];

export interface StageProjector {
    /** Distance divided by the width of the image */
    throwRatio: number;
    /** Lens shift, in widths and heights of the image */
    shiftX: number;
    shiftY: number;
    lumens: number;
    aspect: ProjectorAspect;
    /** Video output projected, empty for none */
    output: string;
    /** Objects of the stage mapped in 3D from this projector, and the viewpoint of the audience */
    mapped: string[];
    viewpoint: [number, number, number];
}

export const PROJECTOR_MODEL = 'projector';
/** Projectors drawn at once: each one keeps a map of its shadows */
export const MAX_PROJECTORS = 4;

export const PROJECTOR_LIMITS = {
    throwRatio: { min: 0.25, max: 10 },
    shiftX: { min: -1, max: 1 },
    shiftY: { min: -2, max: 2 },
    lumens: { min: 100, max: 50000 }
} as const;

/** Typical lenses to start from */
export const LENS_PRESETS = [
    { id: 'short', throwRatio: 0.5 },
    { id: 'standard', throwRatio: 1.5 },
    { id: 'long', throwRatio: 3 }
] as const;

export const aspectRatio = (aspect: ProjectorAspect): number => {
    const [width, height] = aspect.split(':').map(Number);
    return width / height;
};

export function newProjector(): StageProjector {
    return { throwRatio: 1.5, shiftX: 0, shiftY: 0, lumens: 6000, aspect: '16:9', output: '', mapped: [], viewpoint: [0, 1.7, 12] };
}

export function normalizeProjector(value: unknown): StageProjector {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof StageProjector, unknown>>;
    const base = newProjector();
    const within = (key: keyof typeof PROJECTOR_LIMITS): number => {
        const item = input[key];
        const { min, max } = PROJECTOR_LIMITS[key];
        return typeof item === 'number' && Number.isFinite(item) ? Math.round(Math.max(min, Math.min(max, item)) * 1000) / 1000 : base[key];
    };
    return {
        throwRatio: within('throwRatio'),
        shiftX: within('shiftX'),
        shiftY: within('shiftY'),
        lumens: within('lumens'),
        aspect: PROJECTOR_ASPECTS.includes(input.aspect as ProjectorAspect) ? input.aspect as ProjectorAspect : base.aspect,
        output: typeof input.output === 'string' ? input.output.slice(0, 100) : '',
        mapped: Array.isArray(input.mapped) ? input.mapped.filter((id): id is string => typeof id === 'string' && id !== '').slice(0, 200) : [],
        viewpoint: base.viewpoint.map((value, index) => {
            const item = Array.isArray(input.viewpoint) ? (input.viewpoint as unknown[])[index] : undefined;
            return typeof item === 'number' && Number.isFinite(item) ? Math.round(Math.max(-200, Math.min(200, item)) * 1000) / 1000 : value;
        }) as [number, number, number]
    };
}
