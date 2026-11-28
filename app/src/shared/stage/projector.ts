/**
 * Video projector of the stage: an object of the scene that carries the video
 * output it projects. Associated with a projection screen of the stage, the
 * screen shows that output on a rectangle of its face; without a screen the
 * output is still real, it is only not drawn (decided by the human).
 */

import type { Crop } from '../video/mapping.js';

/** Model of the video projector */
export const PROJECTOR_MODEL = 'projector';
/** Projectors a screen can show at once */
export const MAX_SCREEN_PROJECTORS = 4;

export type ProjectorAspect = '16:9' | '16:10' | '4:3';
export const PROJECTOR_ASPECTS: readonly ProjectorAspect[] = ['16:9', '16:10', '4:3'];

export const aspectRatio = (aspect: ProjectorAspect): number => {
    const [width, height] = aspect.split(':').map(Number);
    return width / height;
};

export interface StageProjector {
    /** Shape of the image of the projector */
    aspect: ProjectorAspect;
    /** Video output projected, empty for none */
    output: string;
    /** Projection screen it lights, null for none */
    onto: string | null;
    /**
     * Rectangle of the screen it covers, in parts of its face from the top
     * left; its height follows the shape of the image. Null for the largest
     * one of that shape, in the middle
     */
    rect: Crop | null;
}

export function newProjector(): StageProjector {
    return { aspect: '16:9', output: '', onto: null, rect: null };
}

export function normalizeProjector(value: unknown): StageProjector {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof StageProjector, unknown>>;
    const given = typeof input.rect === 'object' && input.rect !== null ? input.rect as Partial<Record<keyof Crop, unknown>> : null;
    const within = (item: unknown, min: number, max: number, fallback: number): number =>
        typeof item === 'number' && Number.isFinite(item) ? Math.round(Math.max(min, Math.min(max, item)) * 100000) / 100000 : fallback;
    let rect: Crop | null = null;
    if (given !== null) {
        const x = within(given.x, 0, 0.99, 0);
        const y = within(given.y, 0, 0.99, 0);
        rect = { x, y, width: within(given.width, 0.01, 1 - x, 1 - x), height: within(given.height, 0.01, 1 - y, 1 - y) };
    }
    return {
        aspect: PROJECTOR_ASPECTS.includes(input.aspect as ProjectorAspect) ? input.aspect as ProjectorAspect : '16:9',
        output: typeof input.output === 'string' ? input.output.slice(0, 100) : '',
        onto: typeof input.onto === 'string' && input.onto !== '' ? input.onto : null,
        rect
    };
}

/**
 * Rectangle a projector covers on a screen of these measures: it keeps the
 * shape of the image, with the chosen left, top and width, or is the largest
 * one in the middle.
 */
export function coveredRect(projector: StageProjector, width: number, height: number): Crop {
    // Height of the rectangle for a width, both in parts of the screen
    const tall = (part: number): number => part * width / (aspectRatio(projector.aspect) * height);
    const { rect } = projector;
    if (rect === null) {
        const part = Math.min(1, 1 / tall(1));
        return { x: (1 - part) / 2, y: (1 - tall(part)) / 2, width: part, height: tall(part) };
    }
    const part = Math.min(rect.width, (1 - rect.y) / tall(1));
    return { x: rect.x, y: rect.y, width: part, height: tall(part) };
}
