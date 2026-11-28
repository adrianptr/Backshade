/**
 * What is seen of a projector besides its image: setting up, the edges of
 * the pyramid it throws, to aim it; in the live view, its light in the haze,
 * coloured by the edges of the picture.
 */

import * as THREE from 'three';
import type { StageProjector } from '../../shared/stage/projector.js';
import { imageAtOneMeter } from './projector-optics.js';

const VERTEX = `
attribute float along;
varying vec2 at;
varying float far;
void main() {
    at = uv;
    far = along;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = `
uniform sampler2D map;
uniform float strength;
varying vec2 at;
varying float far;
void main() {
    gl_FragColor = vec4(texture2D(map, at).rgb * strength * (1.0 - far * 0.85), 1.0);
}
`;

/** Pieces of each side, so the colours of the edge of the picture show */
const PIECES = 16;

export class ProjectorCone {
    readonly root = new THREE.Group();
    private readonly haze: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    private readonly edges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf0b429, transparent: true, opacity: 0.7 }));

    constructor() {
        this.haze = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: { map: { value: null }, strength: { value: 0 } },
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        }));
        this.haze.raycast = () => undefined;
        this.edges.raycast = () => undefined;
        this.root.add(this.haze, this.edges);
    }

    /** Pyramid from the lens (the origin, looking towards -Z) to a distance */
    shape(projector: StageProjector, distance: number): void {
        const { halfWidth, halfHeight, x, y } = imageAtOneMeter(projector);
        // Point of the image, u and v from the bottom left
        const point = (u: number, v: number): [number, number, number] =>
            [(x + (u * 2 - 1) * halfWidth) * distance, (y + (v * 2 - 1) * halfHeight) * distance, -distance];
        const positions: number[] = [];
        const uvs: number[] = [];
        const along: number[] = [];
        const sides: Array<(t: number) => [number, number]> = [(t) => [t, 0], (t) => [t, 1], (t) => [0, t], (t) => [1, t]];
        for (const side of sides) {
            for (let index = 0; index < PIECES; index++) {
                const first = side(index / PIECES);
                const second = side((index + 1) / PIECES);
                positions.push(0, 0, 0, ...point(...first), ...point(...second));
                uvs.push(...first, ...first, ...second);
                along.push(0, 1, 1);
            }
        }
        this.haze.geometry.dispose();
        this.haze.geometry = new THREE.BufferGeometry()
            .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
            .setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
            .setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
        const corners = [point(0, 0), point(1, 0), point(1, 1), point(0, 1)];
        this.edges.geometry.dispose();
        this.edges.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
            corners.flatMap((corner, index) => [0, 0, 0, ...corner, ...corner, ...corners[(index + 1) % 4]]), 3));
    }

    /**
     * @param live - Light in the haze instead of the edges
     * @param strength - Brightness of the haze, 0 to hide it
     */
    show(map: THREE.Texture | null, live: boolean, strength: number): void {
        this.edges.visible = !live;
        this.haze.visible = live && map !== null && strength > 0;
        this.haze.material.uniforms.map.value = map;
        this.haze.material.uniforms.strength.value = strength;
    }

    dispose(): void {
        this.haze.geometry.dispose();
        this.haze.material.dispose();
        this.edges.geometry.dispose();
        this.edges.material.dispose();
        this.root.removeFromParent();
    }
}
