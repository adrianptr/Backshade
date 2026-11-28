/**
 * How a video projector stands with respect to the screen it is associated
 * with: behind it the image must be mirrored, upside down it must be turned
 * by 180 degrees. When this changes, the operator is asked about the output
 * of the screen.
 */

import * as THREE from 'three';
import type { StageObject, StageVector } from '../../shared/stage/stage.js';

/** Place of the lens in the model of the projector, in meters */
const LENS = [0, 0.11, -0.265] as const;

/** What the image of the output needs */
export interface ImageTurn {
    mirror: boolean;
    rotate: boolean;
}

const rotationOf = (rotation: StageVector): THREE.Quaternion =>
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map(THREE.MathUtils.degToRad) as [number, number, number]));

/** Place of the lens in the stage */
export function lensOf(projector: StageObject): THREE.Vector3 {
    return new THREE.Vector3(...LENS).applyQuaternion(rotationOf(projector.rotation)).add(new THREE.Vector3(...projector.position));
}

export function turnFor(projector: StageObject, screen: StageObject): ImageTurn {
    const turned = rotationOf(projector.rotation);
    const facing = rotationOf(screen.rotation);
    const lens = lensOf(projector);
    // The front of a screen is its +Z, towards the audience
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(facing);
    const up = new THREE.Vector3(0, 1, 0);
    return {
        mirror: lens.sub(new THREE.Vector3(...screen.position)).dot(front) < 0,
        rotate: up.clone().applyQuaternion(turned).dot(up.clone().applyQuaternion(facing)) < 0
    };
}
