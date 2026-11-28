/**
 * Shape of a screen or LED wall: the face with the picture and a plain body
 * behind it, bent on an arc when curved. The origin is at the middle of the
 * bottom edge and the face looks towards the audience.
 */

import * as THREE from 'three';
import { screenHeight, screenWidth, type ScreenModel, type StageScreen } from '../../shared/stage/screen.js';
import { stageMaterial } from './stage-materials.js';

/** Name of the mesh that shows the picture */
export const SCREEN_FACE = 'screen-face';
/** Name of the pass over a projection screen that adds the light of its projectors */
export const SCREEN_LIGHT = 'screen-light';

/** Straight pieces of a curved screen */
const PIECES = 48;

/** Colour without picture: projection screens white, LED walls light grey */
const LOOKS: Readonly<Record<ScreenModel, number>> = { 'projection-screen': 0xe8e8e4, 'led-wall': 0x9a9da3 };

const DEPTH: Readonly<Record<ScreenModel, number>> = { 'projection-screen': 0.04, 'led-wall': 0.09 };

/** Thickness of the frame of a tulle */
const FRAME = 0.04;

/** Point of the face at a share u of its width, and the direction it looks to */
function arc(screen: StageScreen, u: number): { x: number; z: number; nx: number; nz: number } {
    const width = screenWidth(screen);
    const bend = THREE.MathUtils.degToRad(screen.curve);
    if (Math.abs(bend) < 0.001) {
        return { x: (u - 0.5) * width, z: 0, nx: 0, nz: 1 };
    }
    // The width stays that of the modules, laid along the arc
    const radius = width / bend;
    const angle = (u - 0.5) * bend;
    return { x: radius * Math.sin(angle), z: radius * (1 - Math.cos(angle)), nx: -Math.sin(angle), nz: Math.cos(angle) };
}

/** Strip along the width between two lines of points, as triangles looking one way */
function strip(from: (u: number) => THREE.Vector3, to: (u: number) => THREE.Vector3, pieces: number): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let index = 0; index <= pieces; index++) {
        const u = index / pieces;
        positions.push(...from(u).toArray(), ...to(u).toArray());
        uvs.push(u, 0, u, 1);
        if (index < pieces) {
            const at = index * 2;
            indices.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** Point of the face of a screen, u from its left side and v from its top, in its own measures */
export function screenPoint(screen: StageScreen, u: number, v: number): THREE.Vector3 {
    const { x, z } = arc(screen, u);
    return new THREE.Vector3(x, (1 - v) * screenHeight(screen), z);
}

export function screenMesh(screen: StageScreen, model: ScreenModel): THREE.Group {
    const height = screenHeight(screen);
    const pieces = screen.curve === 0 ? 1 : PIECES;
    const point = (u: number, y: number, back: number): THREE.Vector3 => {
        const { x, z, nx, nz } = arc(screen, u);
        return new THREE.Vector3(x - nx * back, y, z - nz * back);
    };
    const depth = DEPTH[model];
    const tulle = screen.fabric === 'tulle';
    const face = new THREE.Mesh(
        strip((u) => point(u, 0, 0), (u) => point(u, height, 0), pieces),
        new THREE.MeshStandardMaterial({
            color: LOOKS[model],
            roughness: 0.9,
            side: tulle ? THREE.DoubleSide : THREE.FrontSide,
            transparent: tulle,
            opacity: tulle ? 0.65 : 1,
            depthWrite: !tulle
        })
    );
    face.name = SCREEN_FACE;
    const body = stageMaterial('body');
    const group = new THREE.Group();
    group.add(face);
    if (model === 'projection-screen') {
        const light = new THREE.Mesh(face.geometry, new THREE.MeshBasicMaterial());
        light.name = SCREEN_LIGHT;
        light.visible = false;
        light.raycast = () => undefined;
        group.add(light);
    }
    if (tulle) {
        // Only a frame: nothing stands behind the net
        const rail = (from: number, to: number): THREE.Mesh => new THREE.Mesh(strip((u) => point(u, from, 0), (u) => point(u, to, 0), pieces), body);
        group.add(rail(height, height + FRAME), rail(-FRAME, 0));
        return group;
    }
    group.add(
        // Back, top and bottom
        new THREE.Mesh(strip((u) => point(u, 0, depth), (u) => point(u, height, depth), pieces), body),
        new THREE.Mesh(strip((u) => point(u, height, 0), (u) => point(u, height, depth), pieces), body),
        new THREE.Mesh(strip((u) => point(u, 0, depth), (u) => point(u, 0, 0), pieces), body),
        // Sides
        ...[0, 1].map((side) => new THREE.Mesh(strip((v) => point(side, v * height, 0), (v) => point(side, v * height, depth), 1), body))
    );
    return group;
}
