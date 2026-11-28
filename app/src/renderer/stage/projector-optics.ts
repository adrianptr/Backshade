/**
 * Optics of a virtual projector: the pyramid its lens throws.
 */

import * as THREE from 'three';
import { aspectRatio, type StageProjector } from '../../shared/stage/projector.js';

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
