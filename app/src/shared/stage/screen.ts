/**
 * Screens and LED walls of the 3D stage: a grid of modules drawn as one
 * object, flat or curved, showing a video output or an area of its program.
 */

import type { Crop } from '../video/mapping.js';

/** Models of the library that are screens */
export const SCREEN_MODELS = ['led-wall', 'projection-screen'] as const;
export type ScreenModel = typeof SCREEN_MODELS[number];

/** What a projection screen is made of: an opaque cloth, or a tulle partly clear */
export type ScreenFabric = 'cloth' | 'tulle';
export const SCREEN_FABRICS: readonly ScreenFabric[] = ['cloth', 'tulle'];

export interface StageScreen {
    /** Projection screens only; LED walls are always "cloth" */
    fabric: ScreenFabric;
    /** Modules across and up */
    columns: number;
    rows: number;
    /** Size of a module, in meters */
    moduleWidth: number;
    moduleHeight: number;
    /** Degrees of arc from one side to the other: above 0 concave towards the audience, below convex */
    curve: number;
    /** Video output of a LED wall, empty for none; projection screens are lit by projectors */
    output: string;
    /** Part of its program */
    area: Crop;
}

export const SCREEN_LIMITS = {
    columns: { min: 1, max: 64 },
    rows: { min: 1, max: 32 },
    module: { min: 0.1, max: 5 },
    curve: { min: -180, max: 180 }
} as const;

export function isScreenModel(model: string): model is ScreenModel {
    return (SCREEN_MODELS as readonly string[]).includes(model);
}

export function newScreen(model: ScreenModel): StageScreen {
    const led = model === 'led-wall';
    return {
        fabric: 'cloth',
        columns: led ? 8 : 4,
        rows: led ? 4 : 2,
        moduleWidth: led ? 0.5 : 1,
        moduleHeight: led ? 0.5 : 1,
        curve: 0,
        output: '',
        area: { x: 0, y: 0, width: 1, height: 1 }
    };
}

export const screenWidth = (screen: StageScreen): number => screen.columns * screen.moduleWidth;
export const screenHeight = (screen: StageScreen): number => screen.rows * screen.moduleHeight;

export function normalizeScreen(value: unknown, model: ScreenModel): StageScreen {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof StageScreen, unknown>>;
    const base = newScreen(model);
    const within = (item: unknown, limits: { min: number; max: number }, fallback: number): number =>
        typeof item === 'number' && Number.isFinite(item) ? Math.round(Math.max(limits.min, Math.min(limits.max, item)) * 100000) / 100000 : fallback;
    const area = (typeof input.area === 'object' && input.area !== null ? input.area : {}) as Partial<Record<keyof Crop, unknown>>;
    const x = within(area.x, { min: 0, max: 0.99 }, 0);
    const y = within(area.y, { min: 0, max: 0.99 }, 0);
    return {
        fabric: model === 'projection-screen' && SCREEN_FABRICS.includes(input.fabric as ScreenFabric) ? input.fabric as ScreenFabric : 'cloth',
        columns: Math.round(within(input.columns, SCREEN_LIMITS.columns, base.columns)),
        rows: Math.round(within(input.rows, SCREEN_LIMITS.rows, base.rows)),
        moduleWidth: within(input.moduleWidth, SCREEN_LIMITS.module, base.moduleWidth),
        moduleHeight: within(input.moduleHeight, SCREEN_LIMITS.module, base.moduleHeight),
        curve: within(input.curve, SCREEN_LIMITS.curve, 0),
        // A projection screen is lit by projectors only (decided by the human)
        output: model === 'led-wall' && typeof input.output === 'string' ? input.output.slice(0, 100) : '',
        area: { x, y, width: within(area.width, { min: 0.01, max: 1 - x }, 1 - x), height: within(area.height, { min: 0.01, max: 1 - y }, 1 - y) }
    };
}
