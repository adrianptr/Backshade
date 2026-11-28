/**
 * Aim of an object that looks towards -Z, as pan and tilt, from and to the
 * rotation of the stage objects (degrees applied in X, Y, Z order).
 */

import type { StageVector } from './stage.js';

const RAD = Math.PI / 180;
const round = (value: number): number => Math.round(value * 100) / 100 || 0;

/** Pan (towards the left above 0) and tilt (up above 0), in degrees */
export function aimOf([x, y]: StageVector): { pan: number; tilt: number } {
    // Where -Z goes; a roll around it does not change it
    const forward = [-Math.sin(y * RAD), Math.sin(x * RAD) * Math.cos(y * RAD), -Math.cos(x * RAD) * Math.cos(y * RAD)];
    return {
        pan: round(Math.atan2(-forward[0], -forward[2]) / RAD),
        tilt: round(Math.asin(Math.max(-1, Math.min(1, forward[1]))) / RAD)
    };
}

/** Rotation of the object for an aim, without roll */
export function rotationFor(pan: number, tilt: number): StageVector {
    const [sp, cp, st, ct] = [Math.sin(pan * RAD), Math.cos(pan * RAD), Math.sin(tilt * RAD), Math.cos(tilt * RAD)];
    return [
        round(Math.atan2(st, cp * ct) / RAD),
        round(Math.asin(Math.max(-1, Math.min(1, sp * ct))) / RAD),
        round(Math.atan2(-sp * st, cp) / RAD)
    ];
}
