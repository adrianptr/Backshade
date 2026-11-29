/**
 * Places the composition of a whole surface inside the element of one of its
 * outputs, so that the element shows the part the output covers.
 */

import type { Crop } from '../../shared/video/mapping.js';

export const WHOLE_PORT: Crop = { x: 0, y: 0, width: 1, height: 1 };

const percent = (value: number): string => `${Math.round(value * 1000000) / 10000}%`;

/** @param port - Part of the surface shown, in parts of it */
export function placePort(element: HTMLElement, port: Crop): void {
    Object.assign(element.style, {
        position: 'absolute',
        left: percent(-port.x / port.width),
        top: percent(-port.y / port.height),
        right: 'auto',
        bottom: 'auto',
        width: percent(1 / port.width),
        height: percent(1 / port.height)
    });
}
