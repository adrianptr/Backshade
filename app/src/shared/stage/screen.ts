/**
 * Screens and LED walls of the 3D stage: a grid of modules drawn as one
 * object, flat or curved. They are scenery: nothing of the video is shown on
 * them.
 */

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
        curve: 0
    };
}

export const screenWidth = (screen: StageScreen): number => screen.columns * screen.moduleWidth;
export const screenHeight = (screen: StageScreen): number => screen.rows * screen.moduleHeight;

export function normalizeScreen(value: unknown, model: ScreenModel): StageScreen {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof StageScreen, unknown>>;
    const base = newScreen(model);
    const within = (item: unknown, limits: { min: number; max: number }, fallback: number): number =>
        typeof item === 'number' && Number.isFinite(item) ? Math.round(Math.max(limits.min, Math.min(limits.max, item)) * 100000) / 100000 : fallback;
    return {
        fabric: model === 'projection-screen' && SCREEN_FABRICS.includes(input.fabric as ScreenFabric) ? input.fabric as ScreenFabric : 'cloth',
        columns: Math.round(within(input.columns, SCREEN_LIMITS.columns, base.columns)),
        rows: Math.round(within(input.rows, SCREEN_LIMITS.rows, base.rows)),
        moduleWidth: within(input.moduleWidth, SCREEN_LIMITS.module, base.moduleWidth),
        moduleHeight: within(input.moduleHeight, SCREEN_LIMITS.module, base.moduleHeight),
        curve: within(input.curve, SCREEN_LIMITS.curve, 0)
    };
}
