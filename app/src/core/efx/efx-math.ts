/**
 * Mathematics of the movement effects (Phase 17): the point of a closed
 * path at a moment of its cycle, and the offset of pan and tilt that an EFX
 * gives to one of its fixtures. Pure functions, no state.
 */

import type { CustomShape, Efx, EfxLissajous } from '../../shared/efx/efx';

type Point = readonly [number, number];

/** Point of a closed polygon at a fraction of its perimeter, so the speed along the sides is constant */
function polygonPoint(vertices: readonly Point[], u: number): Point {
    const count = vertices.length;
    let perimeter = 0;
    const lengths: number[] = [];
    for (let index = 0; index < count; index++) {
        const [x0, y0] = vertices[index];
        const [x1, y1] = vertices[(index + 1) % count];
        const length = Math.hypot(x1 - x0, y1 - y0);
        lengths.push(length);
        perimeter += length;
    }
    if (perimeter === 0) {
        return vertices[0];
    }
    let along = (((u % 1) + 1) % 1) * perimeter;
    for (let index = 0; index < count; index++) {
        if (along <= lengths[index] || index === count - 1) {
            const [x0, y0] = vertices[index];
            const [x1, y1] = vertices[(index + 1) % count];
            const part = lengths[index] === 0 ? 0 : along / lengths[index];
            return [x0 + (x1 - x0) * part, y0 + (y1 - y0) * part];
        }
        along -= lengths[index];
    }
    return vertices[0];
}

const TRIANGLE: readonly Point[] = [0, 1, 2].map((index): Point => {
    const angle = Math.PI / 2 + (index * 2 * Math.PI) / 3;
    return [Math.cos(angle), Math.sin(angle)];
});
const SQUARE: readonly Point[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const DIAMOND: readonly Point[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** Closed curve through the points, as a polygon of many sides (Catmull-Rom) */
export function smoothed(points: readonly Point[], perSegment = 12): Point[] {
    const count = points.length;
    const result: Point[] = [];
    for (let index = 0; index < count; index++) {
        const p0 = points[(index - 1 + count) % count];
        const p1 = points[index];
        const p2 = points[(index + 1) % count];
        const p3 = points[(index + 2) % count];
        for (let step = 0; step < perSegment; step++) {
            const t = step / perSegment;
            const t2 = t * t;
            const t3 = t2 * t;
            const at = (a: number, b: number, c: number, d: number): number =>
                0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
            result.push([Math.max(-1, Math.min(1, at(p0[0], p1[0], p2[0], p3[0]))), Math.max(-1, Math.min(1, at(p0[1], p1[1], p2[1], p3[1])))]);
        }
    }
    return result;
}

/**
 * Point of a shape at a fraction of its path, u from 0 to 1 (the end is the start again).
 * @returns x and y from -1 to 1
 */
export function shapePoint(shape: string, lissajous: EfxLissajous, custom: CustomShape | undefined, u: number): Point {
    const angle = 2 * Math.PI * u;
    switch (shape) {
        case 'circle': return [Math.cos(angle), Math.sin(angle)];
        case 'eight': return [Math.sin(angle), Math.sin(2 * angle)];
        case 'line': return [Math.sin(angle), 0];
        case 'square': return polygonPoint(SQUARE, u);
        case 'triangle': return polygonPoint(TRIANGLE, u);
        case 'diamond': return polygonPoint(DIAMOND, u);
        case 'lissajous': return [Math.sin(lissajous.a * angle + (lissajous.phase * Math.PI) / 180), Math.sin(lissajous.b * angle)];
        default:
            if (custom === undefined || custom.points.length < 3) {
                return [0, 0];
            }
            return polygonPoint(custom.smooth ? smoothed(custom.points) : custom.points, u);
    }
}

/**
 * Where a fixture is on the path.
 * @param phase - Cycles run, from the start of the EFX, offset of the fixture included
 * @returns the fraction of the path from 0 to 1, and whether a one shot is over
 */
export function pathPosition(efx: Pick<Efx, 'mode' | 'direction'>, phase: number): { u: number; finished: boolean } {
    let u: number;
    let finished = false;
    if (efx.mode === 'bounce') {
        const wrapped = ((phase % 2) + 2) % 2;
        u = wrapped <= 1 ? wrapped : 2 - wrapped;
    } else if (efx.mode === 'oneShot') {
        finished = phase >= 1;
        u = Math.max(0, Math.min(1, phase));
    } else {
        u = ((phase % 1) + 1) % 1;
    }
    return { u: efx.direction === 'backward' ? 1 - u : u, finished };
}

/**
 * Offset of pan and tilt from the centre, as a fraction of the whole travel, with the size and the rotation of the EFX.
 * @param grow - Fraction of the size reached, 0 to 1 (the fades)
 */
export function efxOffset(efx: Efx, custom: CustomShape | undefined, u: number, grow: number): Point {
    const [x, y] = shapePoint(efx.shape, efx.lissajous, custom, u);
    const scaledX = x * efx.width * 0.5 * grow;
    const scaledY = y * efx.height * 0.5 * grow;
    const turn = (efx.rotation * Math.PI) / 180;
    return [scaledX * Math.cos(turn) - scaledY * Math.sin(turn), scaledX * Math.sin(turn) + scaledY * Math.cos(turn)];
}

/**
 * Cycles run since the start of the EFX.
 * @param seconds - Seconds since it started
 * @param tempo - Shared tempo while a timeline plays, with the beats from its start; null otherwise
 */
export function cyclesRun(efx: Pick<Efx, 'speed' | 'followTempo' | 'beats'>, seconds: number, tempo: { bpm: number; beats: number } | null): number {
    if (efx.followTempo && tempo !== null) {
        return tempo.beats / efx.beats;
    }
    return (seconds * efx.speed) / 60;
}
