/**
 * Output surfaces (decided by the human on 2026-11-29): the rectangles the
 * switcher works on, measured in centimetres, with video outputs placed
 * inside them. The pixels of an output are its size by its pixel density,
 * set in the hardware of the computer; a surface is composed at the highest
 * density of its outputs.
 */

import type { Crop } from './mapping.js';

export interface VideoSurface {
    id: string;
    name: string;
    /** Centimetres */
    width: number;
    height: number;
    /**
     * A surface that is all one output, for simple video devices (decided by
     * the human on 2026-11-29): measured by the pixels of its screen, which
     * it follows, or by a fixed resolution; no centimetres nor density to set.
     */
    simple?: SimpleKind;
}

export type SimpleKind = 'screen' | 'fixed';

export interface PixelSize {
    width: number;
    height: number;
}

export type DensityUnit = 'ppmm' | 'ppcm' | 'ppi';
export const DENSITY_UNITS: readonly DensityUnit[] = ['ppmm', 'ppcm', 'ppi'];

export interface Density {
    value: number;
    unit: DensityUnit;
}

export const MAX_SURFACES = 16;
export const SURFACE_NAME_MAX_LENGTH = 60;
/** Sizes in centimetres: surfaces and outputs, and how far outside an output can start */
export const LENGTH_LIMITS = { size: { min: 1, max: 100000 }, position: { min: -100000, max: 100000 } } as const;
export const DENSITY_LIMITS = { min: 0.001, max: 1000 } as const;

/** Density of an output not told: a surface of 192 x 108 cm is then 1920 x 1080 */
export const DEFAULT_DENSITY: Density = { value: 10, unit: 'ppcm' };
/** Size of a new surface, in centimetres */
export const NEW_SURFACE = { width: 192, height: 108 } as const;

const MIN_PIXELS = 16;
const MAX_PIXELS = 16384;

export function pixelsPerCm({ value, unit }: Density): number {
    return unit === 'ppmm' ? value * 10 : unit === 'ppi' ? value / 2.54 : value;
}

const pixels = (length: number, density: number): number => Math.max(MIN_PIXELS, Math.min(MAX_PIXELS, Math.round(length * density)));

/** Measures of a simple surface of these pixels, at the default density */
export function simpleMeasures({ width, height }: PixelSize): PixelSize {
    const density = pixelsPerCm(DEFAULT_DENSITY);
    return { width: width / density, height: height / density };
}

/** Pixels of a simple surface */
export function simplePixels(surface: { width: number; height: number }): PixelSize {
    const density = pixelsPerCm(DEFAULT_DENSITY);
    return { width: Math.round(surface.width * density), height: Math.round(surface.height * density) };
}

/** The output of a simple surface covers it, at the default density */
export function coverSurface<T extends { area: Crop; density: Density }>(output: T, surface: { width: number; height: number }): T {
    return { ...output, area: { x: 0, y: 0, width: surface.width, height: surface.height }, density: { ...DEFAULT_DENSITY } };
}

/** Resolution of an output: its size by its density */
export function outputPixels(output: { area: Crop; density: Density }): { width: number; height: number } {
    const density = pixelsPerCm(output.density);
    return { width: pixels(output.area.width, density), height: pixels(output.area.height, density) };
}

/** Resolution of a surface: the densest of its outputs, in its proportions */
export function surfacePixels(surface: VideoSurface, outputs: ReadonlyArray<{ surface: string; density: Density }>): { width: number; height: number } {
    const densities = outputs.filter((output) => output.surface === surface.id).map((output) => pixelsPerCm(output.density));
    const wanted = densities.length === 0 ? pixelsPerCm(DEFAULT_DENSITY) : Math.max(...densities);
    // Reduced as a whole when too large, to keep the proportions
    const density = Math.min(wanted, MAX_PIXELS / Math.max(surface.width, surface.height));
    return { width: pixels(surface.width, density), height: pixels(surface.height, density) };
}

/** The part of its surface an output shows, in parts of the surface */
export function portOf(output: { area: Crop }, surface: { width: number; height: number }): Crop {
    const { x, y, width, height } = output.area;
    return { x: x / surface.width, y: y / surface.height, width: width / surface.width, height: height / surface.height };
}

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
const clamp = (value: unknown, { min, max }: { min: number; max: number }, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(min, Math.min(max, value)) * 1000) / 1000 : fallback;

export function normalizeDensity(value: unknown): Density {
    const input = record(value);
    return {
        value: clamp(input.value, DENSITY_LIMITS, DEFAULT_DENSITY.value),
        unit: DENSITY_UNITS.includes(input.unit as DensityUnit) ? input.unit as DensityUnit : DEFAULT_DENSITY.unit
    };
}

/** Area of an output inside its surface; without one it covers the whole of it */
export function normalizeArea(value: unknown, surface: { width: number; height: number }): Crop {
    const input = record(value);
    return {
        x: clamp(input.x, LENGTH_LIMITS.position, 0),
        y: clamp(input.y, LENGTH_LIMITS.position, 0),
        width: clamp(input.width, LENGTH_LIMITS.size, surface.width),
        height: clamp(input.height, LENGTH_LIMITS.size, surface.height)
    };
}

/** Reads a surface; null without identifier */
export function normalizeSurface(value: unknown): VideoSurface | null {
    const input = record(value);
    if (typeof input.id !== 'string' || input.id === '') {
        return null;
    }
    return {
        ...(input.simple === 'screen' || input.simple === 'fixed' ? { simple: input.simple } : {}),
        id: input.id,
        name: typeof input.name === 'string' ? input.name.slice(0, SURFACE_NAME_MAX_LENGTH) : 'Surface',
        width: clamp(input.width, LENGTH_LIMITS.size, NEW_SURFACE.width),
        height: clamp(input.height, LENGTH_LIMITS.size, NEW_SURFACE.height)
    };
}
