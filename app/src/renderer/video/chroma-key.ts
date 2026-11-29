/**
 * Chroma key of a picture on the graphics card: one WebGL canvas for the
 * whole page, whose result is drawn at once by the layer asking for it. The
 * distance from the key color is measured on the color only, so shadows of
 * the backdrop go too.
 */

import type { ChromaKey } from '../../shared/video/layer-adjust.js';
import type { Picture } from './picture.js';

const VERTEX = `#version 300 es
out vec2 at;
void main() {
    // One triangle over the whole canvas
    vec2 point = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    at = vec2(point.x, 1.0 - point.y);
    gl_Position = vec4(point * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec3 key;
uniform float threshold;
uniform float smoothness;
in vec2 at;
out vec4 color;
vec2 chroma(vec3 c) {
    return vec2(-0.1687 * c.r - 0.3313 * c.g + 0.5 * c.b, 0.5 * c.r - 0.4187 * c.g - 0.0813 * c.b);
}
void main() {
    vec4 pixel = texture(picture, at);
    float distance = length(chroma(pixel.rgb) - chroma(key));
    float alpha = pixel.a * smoothstep(threshold, threshold + smoothness + 0.001, distance);
    color = vec4(pixel.rgb * alpha, alpha);
}
`;

interface Keyer {
    canvas: HTMLCanvasElement;
    gl: WebGL2RenderingContext;
    key: WebGLUniformLocation | null;
    threshold: WebGLUniformLocation | null;
    smoothness: WebGLUniformLocation | null;
}

let keyer: Keyer | null | undefined;

function createKeyer(): Keyer | null {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true });
    if (gl === null) {
        return null;
    }
    const program = gl.createProgram() as WebGLProgram;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type) as WebGLShader;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.warn('Chroma key not available', gl.getProgramInfoLog(program));
        return null;
    }
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]] as const) {
        gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    return { canvas, gl, key: gl.getUniformLocation(program, 'key'), threshold: gl.getUniformLocation(program, 'threshold'), smoothness: gl.getUniformLocation(program, 'smoothness') };
}

/** The picture without its key color; the picture itself when the card cannot do it */
export function applyChromaKey(picture: Picture, width: number, height: number, settings: ChromaKey): CanvasImageSource {
    keyer ??= createKeyer();
    if (keyer === null) {
        return picture;
    }
    const { canvas, gl } = keyer;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    const color = Number.parseInt(settings.color.slice(1), 16);
    gl.uniform3f(keyer.key, (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
    // Half the largest distance between two colors is enough to take all
    gl.uniform1f(keyer.threshold, settings.threshold * 0.5);
    gl.uniform1f(keyer.smoothness, settings.smoothness * 0.25);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
}
