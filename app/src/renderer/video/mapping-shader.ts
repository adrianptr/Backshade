/**
 * WebGL program of the videomapping: every vertex says which place of the
 * picture it holds and where the grid of the projector takes it on the
 * output. The picture is laid in the composition as the layers are (fill,
 * fit or stretch).
 */

const VERTEX = `#version 300 es
in vec2 point;
in vec2 bent;
out vec2 surface;
void main() {
    surface = point;
    gl_Position = vec4(bent.x * 2.0 - 1.0, 1.0 - bent.y * 2.0, 0.0, 1.0);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 fit;
uniform float opacity;
uniform vec2 flip;
// Part of the surface the output shows: position and size
uniform vec4 port;
// Place of the deck during a transition: movement and the part where it shows
uniform vec2 offset;
uniform vec4 clip;
// A color over everything, when its opacity is above zero
uniform vec4 veil;
in vec2 surface;
out vec4 color;
void main() {
    // Mirrored or turned within the shape, which stays where it is
    vec2 composition = port.xy + mix(surface, 1.0 - surface, flip) * port.zw;
    // Outside the surface there is nothing
    if (composition.x < 0.0 || composition.x > 1.0 || composition.y < 0.0 || composition.y > 1.0) {
        discard;
    }
    if (veil.a > 0.0) {
        color = veil;
        return;
    }
    if (composition.x < clip.x || composition.x > clip.z || composition.y < clip.y || composition.y > clip.w) {
        discard;
    }
    vec2 place = composition - offset;
    if (place.x < 0.0 || place.x > 1.0 || place.y < 0.0 || place.y > 1.0) {
        discard;
    }
    vec2 at = (place - 0.5) * fit + 0.5;
    if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) {
        discard;
    }
    vec4 pixel = texture(picture, at);
    color = vec4(pixel.rgb, pixel.a * opacity);
}
`;

export interface MappingProgram {
    program: WebGLProgram;
    fit: WebGLUniformLocation | null;
    opacity: WebGLUniformLocation | null;
    flip: WebGLUniformLocation | null;
    port: WebGLUniformLocation | null;
    offset: WebGLUniformLocation | null;
    clip: WebGLUniformLocation | null;
    veil: WebGLUniformLocation | null;
    /** Filled by the renderer: for every vertex, the point and where the grid takes it */
    vertices: WebGLBuffer;
}

function shader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
    const result = gl.createShader(type) as WebGLShader;
    gl.shaderSource(result, source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(result) ?? 'Shader not compiled');
    }
    return result;
}

export function createMappingProgram(gl: WebGL2RenderingContext): MappingProgram {
    const program = gl.createProgram() as WebGLProgram;
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) ?? 'Program not linked');
    }
    gl.useProgram(program);
    const vertices = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    for (const [name, offset] of [['point', 0], ['bent', 8]] as const) {
        const location = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 16, offset);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return {
        program,
        fit: gl.getUniformLocation(program, 'fit'),
        opacity: gl.getUniformLocation(program, 'opacity'),
        flip: gl.getUniformLocation(program, 'flip'),
        port: gl.getUniformLocation(program, 'port'),
        offset: gl.getUniformLocation(program, 'offset'),
        clip: gl.getUniformLocation(program, 'clip'),
        veil: gl.getUniformLocation(program, 'veil'),
        vertices
    };
}
