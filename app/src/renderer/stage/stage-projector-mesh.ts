/**
 * Shape of a video projector: a box with its lens towards -Z, standing on
 * its origin.
 */

import * as THREE from 'three';
import { LENS_AT } from './projector-optics.js';
import { stageMaterial } from './stage-materials.js';

export function projectorMesh(): THREE.Group {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.45), stageMaterial('panel'));
    body.position.y = 0.11;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 24), stageMaterial('body'));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, LENS_AT.y, LENS_AT.z + 0.02);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), stageMaterial('lens'));
    glass.rotation.y = Math.PI;
    glass.position.set(0, LENS_AT.y, LENS_AT.z - 0.006);
    const group = new THREE.Group();
    group.add(body, barrel, glass);
    return group;
}
