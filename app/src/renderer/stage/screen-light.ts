/**
 * Light of the projectors on a projection screen: a pass over its face that
 * adds their pictures, each on its rectangle, so black adds nothing and a
 * tulle stays clear there. The pictures are summed as light, so the edge
 * blending of two projectors adds up as on a real screen.
 */

import * as THREE from 'three';
import { MAX_SCREEN_PROJECTORS } from '../../shared/stage/projector.js';
import type { Crop } from '../../shared/video/mapping.js';
import type { ImageTurn } from './projector-side.js';

const SLOTS = Array.from({ length: MAX_SCREEN_PROJECTORS }, (_, index) => index);

const VERTEX = `
varying vec2 face;
void main() {
    face = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Samplers cannot be chosen by a variable: the shader repeats its code for each projector
const FRAGMENT = `
${SLOTS.map((index) => `uniform sampler2D picture${index};`).join('\n')}
uniform vec4 rects[${MAX_SCREEN_PROJECTORS}];
uniform vec2 flips[${MAX_SCREEN_PROJECTORS}];
uniform int count;
varying vec2 face;

vec3 light(int index, sampler2D picture) {
    if (index >= count) {
        return vec3(0.0);
    }
    // Rectangles are measured from the top
    vec2 at = (vec2(face.x, 1.0 - face.y) - rects[index].xy) / rects[index].zw;
    if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) {
        return vec3(0.0);
    }
    at = mix(at, 1.0 - at, flips[index]);
    return pow(texture2D(picture, vec2(at.x, 1.0 - at.y)).rgb, vec3(2.2));
}

void main() {
    vec3 total = ${SLOTS.map((index) => `light(${index}, picture${index})`).join(' + ')};
    gl_FragColor = vec4(pow(min(total, vec3(1.0)), vec3(1.0 / 2.2)), 1.0);
}
`;

/** A projector as a screen shows it */
export interface ScreenImage {
    texture: THREE.Texture;
    rect: Crop;
    /** Flips of the picture on the screen, given by where the projector stands */
    turn: ImageTurn;
}

const EMPTY = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
EMPTY.needsUpdate = true;

export function screenLightMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
            ...Object.fromEntries(SLOTS.map((index) => [`picture${index}`, { value: EMPTY }])),
            rects: { value: SLOTS.map(() => new THREE.Vector4(0, 0, 1, 1)) },
            flips: { value: SLOTS.map(() => new THREE.Vector2()) },
            count: { value: 0 }
        },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        // Drawn over the fabric
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide
    });
}

export function showOnScreen(material: THREE.ShaderMaterial, images: readonly ScreenImage[]): void {
    const { uniforms } = material;
    uniforms.count.value = Math.min(images.length, MAX_SCREEN_PROJECTORS);
    SLOTS.forEach((index) => {
        const image = images[index];
        uniforms[`picture${index}`].value = image?.texture ?? EMPTY;
        if (image !== undefined) {
            const { x, y, width, height } = image.rect;
            (uniforms.rects.value as THREE.Vector4[])[index].set(x, y, width, height);
            // A mirrored picture flips sideways; one turned by 180 degrees flips both ways
            (uniforms.flips.value as THREE.Vector2[])[index].set(image.turn.mirror !== image.turn.rotate ? 1 : 0, image.turn.rotate ? 1 : 0);
        }
    });
}
