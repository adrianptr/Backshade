/**
 * Mapping grid of a projector (decided by the human on 2026-11-29): a
 * polygon that starts as the rectangle of the output. Its outline takes
 * added vertices, each corner can be rounded, and inner points hold a place
 * of the picture somewhere on the output. A place of the outline is its
 * position along the border of the picture, from 0 to 4 clockwise from the
 * top left: the integers are the four corners, which stay.
 */

import { CORNER_MARGIN, homography, project, type Corners, type MappingPoint } from './mapping.js';

export interface OutlinePoint {
    /** Position along the border of the picture, 0 to 4 */
    p: number;
    /** Place on the output */
    at: MappingPoint;
    /** Rounding of the corner, 0 sharp to 1 */
    radius: number;
}

export interface InnerPoint {
    /** Place of the picture, in parts of it */
    uv: MappingPoint;
    /** Place on the output */
    at: MappingPoint;
}

export interface ProjectorGrid {
    /** By position along the border */
    outline: OutlinePoint[];
    inner: InnerPoint[];
}

export const MAX_OUTLINE_POINTS = 40;
export const MAX_INNER_POINTS = 64;

/** Closest two points of the picture can be, in parts of it */
export const MIN_POINT_GAP = 0.02;

const CORNERS: readonly number[] = [0, 1, 2, 3];

/** Place of the picture at a position along its border */
export function borderUv(position: number): MappingPoint {
    const p = ((position % 4) + 4) % 4;
    const side = Math.floor(p);
    const f = p - side;
    return side === 0 ? [f, 0] : side === 1 ? [1, f] : side === 2 ? [1 - f, 1] : [0, 1 - f];
}

/** Grid that leaves the picture as it is */
export function flatGrid(): ProjectorGrid {
    return { outline: CORNERS.map((p) => ({ p, at: borderUv(p), radius: 0 })), inner: [] };
}

/** The grid changes nothing */
export function isFlatGrid({ outline, inner }: ProjectorGrid): boolean {
    const near = (a: MappingPoint, b: MappingPoint): boolean => Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5;
    return outline.length === CORNERS.length
        && outline.every((point) => point.radius === 0 && near(point.at, borderUv(point.p)))
        && inner.every((point) => near(point.at, point.uv));
}

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const clamp = (value: unknown, low: number, high: number, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(low, Math.min(high, value)) * 100000) / 100000 : fallback;

function point(value: unknown, fallback: MappingPoint, low = -CORNER_MARGIN, high = 1 + CORNER_MARGIN): MappingPoint {
    const input = list(value);
    return [clamp(input[0], low, high, fallback[0]), clamp(input[1], low, high, fallback[1])];
}

/** Reads a grid of a file or of a request: points too close to others are dropped */
export function normalizeGrid(value: unknown): ProjectorGrid {
    const input = record(value);
    const outline: OutlinePoint[] = [];
    const given = list(input.outline).map(record).filter((entry) => typeof entry.p === 'number' && entry.p >= 0 && entry.p < 4);
    const read = (entry: Record<string, unknown>, p: number): OutlinePoint => ({ p, at: point(entry.at, borderUv(p)), radius: clamp(entry.radius, 0, 1, 0) });
    for (const p of CORNERS) {
        outline.push(read(given.find((entry) => entry.p === p) ?? {}, p));
    }
    for (const entry of given) {
        const p = clamp(entry.p, 0, 3.99999, 0);
        // The distance goes round: a point just before 4 is close to the first corner
        const free = outline.every((other) => Math.min(Math.abs(other.p - p), 4 - Math.abs(other.p - p)) >= MIN_POINT_GAP);
        if (free && outline.length < MAX_OUTLINE_POINTS) {
            outline.push(read(entry, p));
        }
    }
    outline.sort((a, b) => a.p - b.p);
    const inner: InnerPoint[] = [];
    for (const entry of list(input.inner).map(record)) {
        const uv = point(entry.uv, [0.5, 0.5], MIN_POINT_GAP, 1 - MIN_POINT_GAP);
        const free = inner.every((other) => Math.hypot(other.uv[0] - uv[0], other.uv[1] - uv[1]) >= MIN_POINT_GAP);
        if (free && inner.length < MAX_INNER_POINTS) {
            inner.push({ uv, at: point(entry.at, uv) });
        }
    }
    return { outline, inner };
}

/**
 * Grid of a project saved with surfaces: the corners of the first one, and
 * the points of its curved grid as vertices of the outline and inner points.
 */
export function gridFromSurface(value: unknown): ProjectorGrid {
    const surface = record(value);
    if (!Array.isArray(surface.corners)) {
        return flatGrid();
    }
    const corners = CORNERS.map((index) => point((surface.corners as unknown[])[index], borderUv(index))) as Corners;
    const matrix = homography(corners);
    const mesh = record(surface.mesh);
    const columns = Number(mesh.columns);
    const rows = Number(mesh.rows);
    const points = list(mesh.points);
    if (matrix === null || !Number.isInteger(columns) || !Number.isInteger(rows) || columns < 2 || rows < 2 || points.length !== columns * rows) {
        return normalizeGrid({ outline: corners.map((at, p) => ({ p, at })) });
    }
    const outline: unknown[] = [];
    const inner: unknown[] = [];
    points.forEach((entry, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const uv: MappingPoint = [column / (columns - 1), row / (rows - 1)];
        const at = project(matrix, point(entry, uv));
        const p = row === 0 ? uv[0] : column === columns - 1 ? 1 + uv[1] : row === rows - 1 ? 3 - uv[0] : column === 0 ? 4 - uv[1] : null;
        if (p === null) {
            inner.push({ uv, at });
        } else {
            outline.push({ p: p % 4, at });
        }
    });
    return normalizeGrid({ outline, inner });
}
