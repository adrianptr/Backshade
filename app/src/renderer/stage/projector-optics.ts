/**
 * Optics of a virtual projector: the pyramid its lens throws, and its aim
 * as pan and tilt.
 */

import * as THREE from 'three';
import { aspectRatio, type StageProjector } from '../../shared/stage/projector.js';
import type { StageVector } from '../../shared/stage/stage.js';

/** Place of the lens in the model, which looks towards -Z */
export const LENS_AT = new THREE.Vector3(0, 0.11, -0.25);

/** Nearest and farthest distance the image reaches, in meters */
export const PROJECTION_NEAR = 0.4;
export const PROJECTION_FAR = 60;

/** Half width, half height and centre of the image one meter from the lens */
export function imageAtOneMeter(projector: StageProjector): { halfWidth: number; halfHeight: number; x: number; y: number } {
    const halfWidth = 0.5 / projector.throwRatio;
    const halfHeight = halfWidth / aspectRatio(projector.aspect);
    return { halfWidth, halfHeight, x: projector.shiftX * 2 * halfWidth, y: projector.shiftY * 2 * halfHeight };
}

/** Camera that sees what the projector lights */
export function projectorCamera(camera: THREE.PerspectiveCamera, node: THREE.Object3D, projector: StageProjector): THREE.PerspectiveCamera {
    const { halfWidth, halfHeight, x, y } = imageAtOneMeter(projector);
    const near = PROJECTION_NEAR;
    camera.near = near;
    camera.far = PROJECTION_FAR;
    camera.projectionMatrix.makePerspective((x - halfWidth) * near, (x + halfWidth) * near, (y + halfHeight) * near, (y - halfHeight) * near, near, PROJECTION_FAR);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    node.updateWorldMatrix(true, false);
    camera.position.copy(LENS_AT).applyMatrix4(node.matrixWorld);
    node.getWorldQuaternion(camera.quaternion);
    camera.updateMatrixWorld(true);
    return camera;
}

const round = (value: number): number => Math.round(value * 100) / 100 || 0;

/** Pan (towards the left of the projector above 0) and tilt (up above 0), in degrees */
export function aimOf(rotation: StageVector): { pan: number; tilt: number } {
    const [x, y, z] = rotation.map(THREE.MathUtils.degToRad);
    const euler = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)), 'YXZ');
    return { pan: round(THREE.MathUtils.radToDeg(euler.y)), tilt: round(THREE.MathUtils.radToDeg(euler.x)) };
}

/** Rotation of the object for an aim, without roll */
export function rotationFor(pan: number, tilt: number): StageVector {
    const aim = new THREE.Euler(THREE.MathUtils.degToRad(tilt), THREE.MathUtils.degToRad(pan), 0, 'YXZ');
    const euler = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(aim), 'XYZ');
    return [euler.x, euler.y, euler.z].map((angle) => round(THREE.MathUtils.radToDeg(angle))) as StageVector;
}
