/**
 * Geometry shared by the videomapping, the masks and the pixel mapping:
 * points and areas in parts of a picture, and the perspective transform.
 */

/** Farthest a point can go outside the output, in parts of its size */
export const CORNER_MARGIN = 0.5;

/** Point in parts of the output or of the picture, from the top left */
export type MappingPoint = [number, number];

/** Corners from the top left, clockwise */
export type Corners = [MappingPoint, MappingPoint, MappingPoint, MappingPoint];

export interface Crop {
    x: number;
    y: number;
    width: number;
    height: number;
}

export const FULL_CROP: Crop = { x: 0, y: 0, width: 1, height: 1 };

/**
 * Perspective transform taking the unit square onto the corners, as the
 * rows of a 3x3 matrix: [x, y, w] = matrix x [u, v, 1], the point being
 * x/w, y/w. Null when the corners do not make a drawable shape.
 */
export function homography(corners: Corners): [number, number, number, number, number, number, number, number, number] | null {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const dy3 = y0 - y1 + y2 - y3;
    const determinant = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(determinant) < 1e-9) {
        return null;
    }
    const g = (dx3 * dy2 - dx2 * dy3) / determinant;
    const h = (dx1 * dy3 - dx3 * dy1) / determinant;
    // A shape folded over itself would cross the horizon
    if (1 + g <= 0.01 || 1 + h <= 0.01 || 1 + g + h <= 0.01) {
        return null;
    }
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

/** Point of the output where a point of the square falls */
export function project(matrix: NonNullable<ReturnType<typeof homography>>, [u, v]: MappingPoint): MappingPoint {
    const [a, b, c, d, e, f, g, h, i] = matrix;
    const w = g * u + h * v + i;
    return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
}
