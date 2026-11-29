/**
 * Test pattern of the LED walls of the 3D stage, in the style of the
 * broadcast test cards (as asked by the human): checkered frame, grey grid,
 * circles in the corners, color columns and a central circle with color
 * bars, gratings and grey steps. Drawn to the proportions of the wall, so
 * the circles stay round; its number and size are in the upper black box.
 */

import { create } from '../../shared/framework/ts/index.js';

const HEIGHT = 720;
const MAX_WIDTH = 2560;
/** Side of a grid cell */
const CELL = HEIGHT / 20;

type Context = CanvasRenderingContext2D;

function fill(context: Context, color: string, x: number, y: number, width: number, height: number): void {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
}

/** Equal parts of a row, one for each color, from left to right */
function bars(context: Context, colors: readonly string[], x: number, y: number, width: number, height: number): void {
    colors.forEach((color, index) => fill(context, color, x + (index * width) / colors.length, y, width / colors.length + 1, height));
}

function circlePath(context: Context, x: number, y: number, radius: number): void {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
}

/** Grey field with white lines, centred on the picture */
function grid(context: Context, width: number): void {
    fill(context, '#808080', 0, 0, width, HEIGHT);
    for (let x = (width / 2) % CELL; x <= width; x += CELL) {
        fill(context, '#ffffff', x - 1, 0, 2, HEIGHT);
    }
    for (let y = (HEIGHT / 2) % CELL; y <= HEIGHT; y += CELL) {
        fill(context, '#ffffff', 0, y - 1, width, 2);
    }
}

/** Black and white blocks around the picture */
function frame(context: Context, width: number): void {
    const across = Math.max(2, Math.round(width / (CELL * 1.25)));
    const down = Math.max(2, Math.round(HEIGHT / (CELL * 1.25)));
    for (let index = 0; index < across; index++) {
        const color = index % 2 === 0 ? '#000000' : '#ffffff';
        fill(context, color, (index * width) / across, 0, width / across + 1, CELL);
        fill(context, color, (index * width) / across, HEIGHT - CELL, width / across + 1, CELL);
    }
    for (let index = 0; index < down; index++) {
        const color = index % 2 === 0 ? '#000000' : '#ffffff';
        fill(context, color, 0, (index * HEIGHT) / down, CELL, HEIGHT / down + 1);
        fill(context, color, width - CELL, (index * HEIGHT) / down, CELL, HEIGHT / down + 1);
    }
}

/** White circle with a black square split by a cross, near a corner */
function corner(context: Context, x: number, y: number): void {
    const radius = CELL * 2.2;
    context.fillStyle = '#ffffff';
    circlePath(context, x, y, radius);
    context.fill();
    fill(context, '#000000', x - CELL * 1.3, y - CELL * 1.3, CELL * 2.6, CELL * 2.6);
    fill(context, '#ffffff', x - 1, y - CELL * 1.3, 2, CELL * 2.6);
    fill(context, '#ffffff', x - CELL * 1.3, y - 1, CELL * 2.6, 2);
}

/** Two columns of colors on each side of the central circle */
function columns(context: Context, centre: number): void {
    const wide = CELL * 1.3;
    const top = CELL * 2.7;
    const long = HEIGHT / 2 - top;
    const short = CELL * 2.7;
    const outer = (side: number): number => centre + side * CELL * 10 - (side > 0 ? wide : 0);
    const inner = (side: number): number => outer(side) - side * wide;
    const bottom = HEIGHT - top - short;
    fill(context, '#00c597', outer(-1), top, wide, long);
    fill(context, '#c53366', outer(-1), HEIGHT / 2, wide, long);
    fill(context, '#6697ff', inner(-1), top, wide, short);
    fill(context, '#c56600', inner(-1), bottom, wide, short);
    fill(context, '#669733', outer(1), top, wide, long);
    fill(context, '#6666ff', outer(1), HEIGHT / 2, wide, long);
    fill(context, '#6697ff', inner(1), top, wide, short);
    fill(context, '#c56600', inner(1), bottom, wide, short);
}

/** Central circle: from the top, the label, ticks, color bars, gratings, grey steps and a yellow foot */
function dial(context: Context, centre: number, label: string): void {
    const radius = HEIGHT * 0.415;
    const left = centre - radius;
    const size = radius * 2;
    const top = HEIGHT / 2 - radius;
    const at = (share: number): number => top + share * size;
    const band = (color: string, from: number, to: number): void => fill(context, color, left, at(from), size, at(to) - at(from) + 1);

    context.save();
    circlePath(context, centre, HEIGHT / 2, radius);
    context.clip();

    band('#ffffff', 0, 0.2);
    fill(context, '#000000', centre - size * 0.19, at(0.055), size * 0.38, size * 0.09);
    band('#000000', 0.2, 0.27);
    for (let index = 0; index < 18; index += 2) {
        fill(context, '#c0c0c0', left + (index * size) / 18, at(0.2), size / 18, size * 0.07);
    }
    bars(context, ['#ffff00', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#0000ff'], left, at(0.27), size, size * 0.19);
    band('#000000', 0.46, 0.55);
    for (let x = left; x <= left + size; x += CELL) {
        fill(context, '#ffffff', x, at(0.46), 2, size * 0.09);
    }
    band('#ffffff', 0.5, 0.505);

    // Gratings finer and finer from left to right
    band('#000000', 0.55, 0.7);
    [8, 6, 5, 4, 3].forEach((step, index) => {
        const from = left + size * (0.1 + index * 0.16);
        for (let x = from; x < from + size * 0.16; x += step) {
            fill(context, '#ffffff', x, at(0.55), step / 2, size * 0.15);
        }
    });
    // The black mark in the middle of the picture
    fill(context, '#000000', centre - size * 0.02, at(0.4), size * 0.04, size * 0.2);

    bars(context, ['#000000', '#333333', '#666666', '#999999', '#cccccc', '#ffffff'], left + size * 0.02, at(0.7), size * 0.96, size * 0.09);
    band('#ffffff', 0.79, 0.87);
    fill(context, '#000000', centre - size * 0.26, at(0.79), size * 0.52, size * 0.08);
    band('#ffff00', 0.87, 1);
    fill(context, '#ff0000', centre - size * 0.04, at(0.87), size * 0.08, size * 0.13);

    context.fillStyle = '#ffffff';
    context.font = `${Math.round(size * 0.055)}px sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, centre, at(0.1), size * 0.36);
    context.restore();
}

/**
 * Test pattern of a LED wall.
 * @param ratio - Width of the wall divided by its height
 * @param label - Number and size of the wall
 */
export function stageTestPattern(ratio: number, label: string): HTMLCanvasElement {
    const canvas = create('canvas');
    canvas.width = Math.round(Math.min(MAX_WIDTH, Math.max(HEIGHT, HEIGHT * ratio)));
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d');
    if (context === null) {
        return canvas;
    }
    const centre = canvas.width / 2;
    grid(context, canvas.width);
    frame(context, canvas.width);
    // Narrow walls have no room for the sides of the picture
    if (canvas.width >= HEIGHT * 1.45) {
        const inset = CELL * 4;
        for (const x of [inset, canvas.width - inset]) {
            corner(context, x, inset);
            corner(context, x, HEIGHT - inset);
        }
        columns(context, centre);
    }
    dial(context, centre, label);
    return canvas;
}
