/**
 * Draws the videomapping of a projector on a canvas: every frame the
 * pictures the composition is showing (videos, images, texts and timers) are
 * put on its grid, in the order of the layers and with their opacity, so
 * transitions work as without mapping. The composition keeps playing them
 * out of sight.
 */

import { FULL_DECK, type Deck } from '../../shared/video/transition.js';
import { decksOf, veilOf } from './deck.js';
import { WHOLE_PORT } from './port.js';
import { fitScale, pictureSize, type Picture } from './picture.js';
import type { Crop } from '../../shared/video/mapping.js';
import { gridWarp } from '../../shared/video/grid-warp.js';
import { borderUv, flatGrid, isFlatGrid, type ProjectorGrid } from '../../shared/video/projector-grid.js';
import { createMappingProgram, type MappingProgram } from './mapping-shader.js';
import { testCard } from './mapping-test-card.js';

/** Pieces of each side of a bent picture; a flat one is a single piece */
const PIECES = 48;

/** Pieces of a side, with a line through every vertex of the outline so corners stay sharp */
function lines(pieces: number, extra: number[]): number[] {
    const even = Array.from({ length: pieces + 1 }, (_, index) => index / pieces);
    const kept = even.filter((value) => value === 0 || value === 1 || extra.every((other) => Math.abs(other - value) > 0.005));
    return [...new Set([...kept, ...extra])].sort((a, b) => a - b);
}

/** Two triangles for every piece of the picture: each vertex flat and on the output */
function triangles(grid: ProjectorGrid): Float32Array {
    const warp = gridWarp(grid);
    const count = isFlatGrid(grid) ? 1 : PIECES;
    const uvs = grid.outline.map((point) => borderUv(point.p));
    const columns = lines(count, uvs.map(([u]) => u).filter((u) => u > 0 && u < 1));
    const rows = lines(count, uvs.map(([, v]) => v).filter((v) => v > 0 && v < 1));
    const vertices = rows.map((v) => columns.map((u) => [u, v, ...warp.at(u, v)]));
    const data: number[] = [];
    for (let row = 0; row + 1 < rows.length; row++) {
        for (let column = 0; column + 1 < columns.length; column++) {
            const [a, b, c, d] = [vertices[row][column], vertices[row][column + 1], vertices[row + 1][column], vertices[row + 1][column + 1]];
            data.push(...a, ...b, ...c, ...c, ...b, ...d);
        }
    }
    return new Float32Array(data);
}

export interface MappingScene {
    grid: ProjectorGrid;
    testPattern: boolean;
    /** Pictures mirrored, for a projector behind its screen */
    mirror: boolean;
    /** Pictures turned by 180 degrees, for a projector upside down */
    rotate: boolean;
    /** Name of the output */
    name: string;
    /** Part of the surface the output shows, in parts of it */
    port: Crop;
}

interface Texture {
    texture: WebGLTexture;
    /** The picture does not change: it is sent to the card once */
    still: boolean;
    sent: boolean;
}

export class MappingRenderer {
    readonly canvas = document.createElement('canvas');
    private readonly gl: WebGL2RenderingContext;
    private readonly program: MappingProgram;
    private readonly textures = new Map<Picture, Texture>();
    private card: HTMLCanvasElement | null = null;
    private scene: MappingScene = { grid: flatGrid(), testPattern: false, mirror: false, rotate: false, name: '', port: WHOLE_PORT };
    /** Vertices of the grid of the scene, computed when it changes */
    private shape = '';
    /** Vertices sent to the card */
    private count = 0;
    private frame = 0;

    /**
     * @param composition - Element of the composition whose pictures are mapped
     */
    constructor(private readonly composition: HTMLElement) {
        this.canvas.classList.add('mapping-canvas');
        const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: true });
        if (gl === null) {
            throw new Error('WebGL not available');
        }
        this.gl = gl;
        this.program = createMappingProgram(gl);
    }

    setScene(scene: MappingScene): void {
        if (scene.name !== this.scene.name) {
            this.card = null;
        }
        this.scene = scene;
        const shape = JSON.stringify(scene.grid);
        if (shape !== this.shape) {
            this.shape = shape;
            const data = triangles(scene.grid);
            this.count = data.length / 4;
            this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.program.vertices);
            this.gl.bufferData(this.gl.ARRAY_BUFFER, data, this.gl.DYNAMIC_DRAW);
        }
    }

    start(): void {
        if (this.frame === 0) {
            const draw = (): void => {
                this.frame = requestAnimationFrame(draw);
                this.draw();
            };
            this.frame = requestAnimationFrame(draw);
        }
    }

    stop(): void {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.textures.forEach(({ texture }) => this.gl.deleteTexture(texture));
        this.textures.clear();
    }

    /** Draws a frame now; also done at every frame of the screen */
    draw(): void {
        const { gl, canvas, scene } = this;
        const width = Math.round(canvas.clientWidth * devicePixelRatio);
        const height = Math.round(canvas.clientHeight * devicePixelRatio);
        if (width === 0 || height === 0) {
            return;
        }
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const seen = new Set<Picture>();
        // Turning by 180 degrees flips both ways, so it undoes a mirroring sideways
        gl.uniform2f(this.program.flip, scene.mirror !== scene.rotate ? 1 : 0, scene.rotate ? 1 : 0);
        gl.uniform4f(this.program.veil, 0, 0, 0, 0);
        // The test image fills the output; the pictures are seen through its part of the surface
        const port = scene.testPattern ? WHOLE_PORT : scene.port;
        gl.uniform4f(this.program.port, port.x, port.y, port.width, port.height);
        // Fit of the layers, in the proportions of the whole surface
        const ratio = this.composition.clientWidth / Math.max(1, this.composition.clientHeight);
        if (scene.testPattern) {
            this.card ??= testCard(scene.name);
            seen.add(this.card);
            this.placeDeck(FULL_DECK);
            this.paint(this.card, [1, 1], 1, true);
        } else {
            for (const { element, deck } of decksOf(this.composition)) {
                this.placeDeck(deck);
                for (const layer of element.querySelectorAll(':scope > .composition__layer')) {
                    for (const picture of layer.querySelectorAll<Picture>('video, img, canvas')) {
                        const [pictureWidth, pictureHeight] = pictureSize(picture);
                        const opacity = Number(getComputedStyle(picture).opacity) * deck.opacity;
                        if (pictureWidth === 0 || pictureHeight === 0) {
                            continue;
                        }
                        // Kept while hidden too, so it is not sent again during a transition
                        seen.add(picture);
                        if (opacity > 0.001) {
                            this.paint(picture, fitScale(picture, pictureWidth / pictureHeight, ratio), opacity, picture instanceof HTMLImageElement);
                        }
                    }
                }
            }
            const veil = veilOf(this.composition);
            if (veil !== null) {
                const color = Number.parseInt(veil.color.slice(1), 16);
                gl.uniform4f(this.program.veil, (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, veil.alpha);
                gl.drawArrays(gl.TRIANGLES, 0, this.count);
            }
        }
        for (const [picture, entry] of this.textures) {
            if (!seen.has(picture)) {
                gl.deleteTexture(entry.texture);
                this.textures.delete(picture);
            }
        }
    }

    private placeDeck({ x, y, clip }: Deck): void {
        this.gl.uniform2f(this.program.offset, x, y);
        this.gl.uniform4f(this.program.clip, clip.x, clip.y, clip.x + clip.width, clip.y + clip.height);
    }

    private paint(picture: Picture, fit: [number, number], opacity: number, still: boolean): void {
        const { gl } = this;
        let entry = this.textures.get(picture);
        if (entry === undefined) {
            const texture = gl.createTexture() as WebGLTexture;
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            entry = { texture, still, sent: false };
            this.textures.set(picture, entry);
        } else {
            gl.bindTexture(gl.TEXTURE_2D, entry.texture);
        }
        if (!entry.still || !entry.sent) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
            entry.sent = true;
        }
        gl.uniform2f(this.program.fit, fit[0], fit[1]);
        gl.uniform1f(this.program.opacity, opacity);
        gl.drawArrays(gl.TRIANGLES, 0, this.count);
    }
}
