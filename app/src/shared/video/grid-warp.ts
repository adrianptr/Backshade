/**
 * Where a projector grid takes every place of the picture. The base is the
 * perspective of its four corners, so a flat wall stays in perspective; the
 * outline is followed exactly, rounded where asked; inside, the differences
 * from the base are spread smoothly through the outline and the inner points
 * (thin plate spline), which stay unchanged when a point is added where the
 * picture already goes.
 */

import { homography, project, type Corners, type MappingPoint } from './mapping.js';
import { borderUv, type OutlinePoint, type ProjectorGrid } from './projector-grid.js';

/** Places of each side of the picture that hold the inside to the outline */
const SIDE_SAMPLES = 16;

export interface GridWarp {
    /** Place on the output of a position along the border, 0 to 4 */
    border(p: number): MappingPoint;
    /** Place on the output of a place of the picture */
    at(u: number, v: number): MappingPoint;
}

const lerp = (a: MappingPoint, b: MappingPoint, t: number): MappingPoint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function baseOf(corners: Corners): (u: number, v: number) => MappingPoint {
    const matrix = homography(corners);
    // Corners that make no perspective are joined by straight lines
    return matrix === null
        ? (u, v) => lerp(lerp(corners[0], corners[1], u), lerp(corners[3], corners[2], u), v)
        : (u, v) => project(matrix, [u, v]);
}

function borderOf(outline: readonly OutlinePoint[], base: (u: number, v: number) => MappingPoint): (p: number) => MappingPoint {
    const count = outline.length;
    const wrap = (p: number): number => ((p % 4) + 4) % 4;
    const baseAt = (p: number): MappingPoint => base(...borderUv(p));
    // Positions of the neighbours of a point, going round
    const before = (index: number): number => index === 0 ? outline[count - 1].p - 4 : outline[index - 1].p;
    const after = (index: number): number => index === count - 1 ? outline[0].p + 4 : outline[index + 1].p;
    const straight = (position: number): MappingPoint => {
        const p = wrap(position);
        let index = count - 1;
        while (index > 0 && outline[index].p > p) {
            index--;
        }
        const from = outline[index];
        const to = outline[(index + 1) % count];
        const end = after(index);
        const a = baseAt(from.p);
        const b = baseAt(end);
        const here = baseAt(p);
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // As far along the side as the base is, to keep its perspective
        const t = length > 1e-9 ? Math.hypot(here[0] - a[0], here[1] - a[1]) / length : (p - from.p) / (end - from.p);
        return lerp(from.at, to.at, t);
    };
    return (position) => {
        const p = wrap(position);
        for (let index = 0; index < count; index++) {
            const point = outline[index];
            if (point.radius <= 0) {
                continue;
            }
            // At most half of each side, so two roundings never meet
            const entry = (point.p - before(index)) * point.radius / 2;
            const exit = (after(index) - point.p) * point.radius / 2;
            // The first corner is also at 4
            const offset = wrap(p - point.p + 2) - 2;
            if (offset >= -entry && offset <= exit) {
                const t = offset <= 0 ? 0.5 * (offset + entry) / entry : 0.5 + 0.5 * offset / exit;
                return lerp(lerp(straight(point.p - entry), point.at, t), lerp(point.at, straight(point.p + exit), t), t);
            }
        }
        return straight(p);
    };
}

/** Positions along the border that hold the inside */
function borderSamples(outline: readonly OutlinePoint[]): number[] {
    const wanted = outline.map((point) => point.p);
    outline.forEach((point, index) => {
        if (point.radius > 0) {
            const next = index === outline.length - 1 ? outline[0].p + 4 : outline[index + 1].p;
            const previous = index === 0 ? outline[outline.length - 1].p - 4 : outline[index - 1].p;
            for (const part of [0.25, 0.5]) {
                wanted.push(point.p + (next - point.p) * point.radius * part, point.p - (point.p - previous) * point.radius * part);
            }
        }
    });
    for (let index = 0; index < 4 * SIDE_SAMPLES; index++) {
        wanted.push(index / SIDE_SAMPLES);
    }
    const result: number[] = [];
    // Places too close to each other cannot be solved: the first ones win
    for (const value of wanted) {
        const p = ((value % 4) + 4) % 4;
        if (result.every((other) => Math.min(Math.abs(other - p), 4 - Math.abs(other - p)) >= 0.01)) {
            result.push(p);
        }
    }
    return result;
}

const kernel = (a: MappingPoint, b: MappingPoint): number => {
    const squared = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    return squared === 0 ? 0 : squared * Math.log(squared);
};

/** Solves a linear system with two right sides, in place; null when it has no answer */
function solve(rows: number[][]): Array<[number, number]> | null {
    const size = rows.length;
    for (let column = 0; column < size; column++) {
        let pivot = column;
        for (let row = column + 1; row < size; row++) {
            if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) {
                pivot = row;
            }
        }
        if (Math.abs(rows[pivot][column]) < 1e-12) {
            return null;
        }
        [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
        for (let row = column + 1; row < size; row++) {
            const factor = rows[row][column] / rows[column][column];
            if (factor !== 0) {
                for (let at = column; at < size + 2; at++) {
                    rows[row][at] -= factor * rows[column][at];
                }
            }
        }
    }
    const result: Array<[number, number]> = Array.from({ length: size }, () => [0, 0]);
    for (let row = size - 1; row >= 0; row--) {
        for (const side of [0, 1] as const) {
            let value = rows[row][size + side];
            for (let column = row + 1; column < size; column++) {
                value -= rows[row][column] * result[column][side];
            }
            result[row][side] = value / rows[row][row];
        }
    }
    return result;
}

/** Smooth field through the differences given at some places of the picture */
function spread(places: readonly MappingPoint[], values: readonly MappingPoint[]): (here: MappingPoint) => MappingPoint {
    const count = places.length;
    const rows = places.map((place, index) => [...places.map((other) => kernel(place, other)), 1, place[0], place[1], values[index][0], values[index][1]]);
    for (const term of [() => 1, (place: MappingPoint) => place[0], (place: MappingPoint) => place[1]]) {
        rows.push([...places.map(term), 0, 0, 0, 0, 0]);
    }
    const weights = solve(rows);
    if (weights === null) {
        return () => [0, 0];
    }
    return (here) => {
        const result: MappingPoint = [0, 0];
        for (const side of [0, 1] as const) {
            let value = weights[count][side] + weights[count + 1][side] * here[0] + weights[count + 2][side] * here[1];
            for (let index = 0; index < count; index++) {
                value += weights[index][side] * kernel(here, places[index]);
            }
            result[side] = value;
        }
        return result;
    };
}

export function gridWarp({ outline, inner }: ProjectorGrid): GridWarp {
    const corners = [0, 1, 2, 3].map((p) => outline.find((point) => point.p === p)?.at ?? borderUv(p)) as Corners;
    const base = baseOf(corners);
    const border = borderOf(outline, base);
    const places = [...borderSamples(outline).map((p) => ({ uv: borderUv(p), at: border(p) })), ...inner];
    const differences = places.map(({ uv, at }): MappingPoint => {
        const from = base(...uv);
        return [at[0] - from[0], at[1] - from[1]];
    });
    // Nothing to spread: the perspective alone
    const field = differences.every(([x, y]) => Math.abs(x) < 1e-7 && Math.abs(y) < 1e-7)
        ? null
        : spread(places.map((place) => place.uv), differences);
    return {
        border,
        at: (u, v) => {
            if (v <= 0) {
                return border(u);
            }
            if (u >= 1) {
                return border(1 + v);
            }
            if (v >= 1) {
                return border(3 - u);
            }
            if (u <= 0) {
                return border(4 - v);
            }
            const [x, y] = base(u, v);
            const [dx, dy] = field === null ? [0, 0] : field([u, v]);
            return [x + dx, y + dy];
        }
    };
}
