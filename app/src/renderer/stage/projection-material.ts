/**
 * Material of the pass that lays the images of the projectors over the
 * surfaces: additive light, reflected by the colour of the surface, weaker
 * with the area it covers, and stopped by what stands in the way.
 */

import * as THREE from 'three';
import { MAX_PROJECTORS } from '../../shared/stage/projector.js';

const SLOTS = Array.from({ length: MAX_PROJECTORS }, (_, index) => index);

const VERTEX = `
varying vec3 worldPosition;
varying vec3 worldNormal;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    worldPosition = world.xyz;
    worldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
}
`;

// Samplers cannot be chosen by a variable: the shader repeats its code for each projector
const FRAGMENT = `
${SLOTS.map((index) => `uniform sampler2D image${index};
uniform sampler2D depth${index};`).join('\n')}
uniform mat4 matrices[${MAX_PROJECTORS}];
uniform vec3 origins[${MAX_PROJECTORS}];
uniform vec3 axes[${MAX_PROJECTORS}];
uniform float powers[${MAX_PROJECTORS}];
uniform vec3 albedo;
varying vec3 worldPosition;
varying vec3 worldNormal;

vec3 light(int index, sampler2D image, sampler2D depth, vec3 normal) {
    if (powers[index] <= 0.0) {
        return vec3(0.0);
    }
    vec3 towards = origins[index] - worldPosition;
    float facing = dot(normal, normalize(towards));
    if (facing <= 0.0) {
        return vec3(0.0);
    }
    // A little off the surface, so it does not shade itself
    vec4 clip = matrices[index] * vec4(worldPosition + normal * 0.02, 1.0);
    if (clip.w <= 0.0) {
        return vec3(0.0);
    }
    vec3 at = clip.xyz / clip.w * 0.5 + 0.5;
    if (at.x <= 0.0 || at.x >= 1.0 || at.y <= 0.0 || at.y >= 1.0 || at.z >= 1.0) {
        return vec3(0.0);
    }
    if (at.z - 0.00015 > texture2D(depth, at.xy).r) {
        return vec3(0.0);
    }
    // Lux: the lumens spread over the image at this distance, along the axis of the lens
    float distance = dot(-towards, axes[index]);
    float lux = powers[index] / max(distance * distance, 0.25) * facing;
    return texture2D(image, at.xy).rgb * (1.0 - exp(-lux / 220.0));
}

void main() {
    vec3 normal = normalize(worldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 total = ${SLOTS.map((index) => `light(${index}, image${index}, depth${index}, normal)`).join(' + ')};
    gl_FragColor = vec4(total * albedo, 1.0);
}
`;

export type ProjectionUniforms = Record<string, { value: unknown }>;

/** Values shared by every surface */
export function projectionUniforms(empty: THREE.Texture): ProjectionUniforms {
    return {
        ...Object.fromEntries(SLOTS.flatMap((index) => [[`image${index}`, { value: empty }], [`depth${index}`, { value: empty }]])),
        matrices: { value: SLOTS.map(() => new THREE.Matrix4()) },
        origins: { value: SLOTS.map(() => new THREE.Vector3()) },
        axes: { value: SLOTS.map(() => new THREE.Vector3(0, 0, -1)) },
        powers: { value: SLOTS.map(() => 0) }
    };
}

/** Material for the surfaces of a colour */
export function projectionMaterial(shared: ProjectionUniforms, albedo: THREE.Color): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { ...shared, albedo: { value: albedo } },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        // Drawn over the surface itself
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide
    });
}
