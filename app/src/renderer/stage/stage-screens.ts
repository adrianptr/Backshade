/**
 * Pictures of the stage. A LED wall shows the clean program of its video
 * output, or an area of it. A projection screen shows the projectors
 * associated with it, each with its whole output as it goes out, with
 * videomapping, masks and edge blending, on its rectangle. Setting up, test
 * cards place them; the live view plays the outputs in this window, out of
 * sight.
 */

import * as THREE from 'three';
import { create } from '../../shared/framework/ts/index.js';
import { aspectRatio, coveredRect } from '../../shared/stage/projector.js';
import { screenHeight, screenWidth } from '../../shared/stage/screen.js';
import type { StageObject } from '../../shared/stage/stage.js';
import type { Crop } from '../../shared/video/mapping.js';
import { noBlend } from '../../shared/video/blend.js';
import type { ShowVideo, VideoOutputConfig } from '../../shared/video/video.js';
import { showError } from '../dialogs/show-error.js';
import { engine } from '../transport/engine.js';
import { testCard } from '../video/mapping-test-card.js';
import { OutputPicture } from '../video/output-picture.js';
import { turnFor } from './projector-side.js';
import { screenLightMaterial, showOnScreen, type ScreenImage } from './screen-light.js';
import { SCREEN_FACE, SCREEN_LIGHT } from './stage-screen-mesh.js';
import type { StageScene } from './stage-scene.js';
import type { StageView } from './stage-view.js';

/** Time between two pictures of the live view (15 a second), and between two readings of what is on air */
const FRAME_MS = 66;
const READ_MS = 100;
/** Longest side of a picture, in pixels */
const PICTURE = 512;

interface Player {
    holder: HTMLDivElement;
    output: OutputPicture;
    /** Message shown now, to apply changes only */
    shown: string;
}

interface Picture {
    key: string;
    texture: THREE.CanvasTexture;
}

/** A picture to draw: of a LED wall (an area of the clean program) or of a projector (the whole output) */
interface Wanted {
    id: string;
    output: string;
    /** Width and height of the canvas, in any unit */
    shape: [number, number];
    /** Area of a LED wall, null for a projector */
    area: Crop | null;
}

export class StageScreens {
    private video: ShowVideo | null = null;
    private objects: readonly StageObject[] = [];
    private live = false;
    private readonly players = new Map<string, Player>();
    private readonly pictures = new Map<string, Picture>();
    private readonly lights = new WeakMap<THREE.Mesh, THREE.ShaderMaterial>();
    private frameTimer = 0;
    private readTimer = 0;
    private readonly scratch = create('canvas');

    constructor(private readonly view: StageView, private readonly scene: StageScene) {}

    /** Reads the video outputs of the show again */
    async load(): Promise<void> {
        this.video = await engine().request('video.get');
        this.refresh();
        if (this.live) {
            await this.read();
        }
    }

    /** The objects or their 3D shapes changed */
    update(objects: readonly StageObject[]): void {
        this.objects = objects;
        this.refresh();
    }

    setLive(live: boolean): void {
        if (live === this.live) {
            return;
        }
        this.live = live;
        window.clearInterval(this.frameTimer);
        window.clearInterval(this.readTimer);
        if (live) {
            this.frameTimer = window.setInterval(() => this.draw(), FRAME_MS);
            this.readTimer = window.setInterval(() => void this.read().catch(() => undefined), READ_MS);
            void this.read().catch(showError);
        } else {
            this.players.forEach((player) => this.remove(player));
            this.players.clear();
        }
        this.refresh();
    }

    private output(id: string): VideoOutputConfig | undefined {
        return this.video?.outputs.find((output) => output.id === id);
    }

    /** Projectors that light a screen, with their output */
    private projectorsOf(screen: string): StageObject[] {
        return this.objects.filter((object) => object.projector?.onto === screen && this.output(object.projector.output) !== undefined);
    }

    private wanted(): Wanted[] {
        return this.objects.flatMap((object): Wanted[] => {
            const { screen, projector } = object;
            if (screen !== null && object.model === 'led-wall') {
                return [{ id: object.id, output: screen.output, shape: [screenWidth(screen), screenHeight(screen)], area: screen.area }];
            }
            const output = projector === null || projector.onto === null ? undefined : this.output(projector.output);
            return projector === null || output === undefined ? [] : [{ id: object.id, output: output.id, shape: [aspectRatio(projector.aspect), 1], area: null }];
        });
    }

    /** Makes the pictures and puts them on the screens */
    private refresh(): void {
        const used = new Set<string>();
        this.wanted().forEach(({ id, output: outputId, shape, area }, index) => {
            const output = this.output(outputId);
            const key = this.live ? `live ${shape} ${output?.id ?? ''}` : `card ${index} ${shape} ${output?.name ?? ''}`;
            used.add(id);
            if (this.pictures.get(id)?.key === key) {
                return;
            }
            this.pictures.get(id)?.texture.dispose();
            this.pictures.delete(id);
            if (this.live && output === undefined) {
                return;
            }
            const canvas = this.live ? create('canvas') : testCard(index + 1, area === null ? '' : `${shape[0]} x ${shape[1]} m`, output?.name ?? '');
            if (this.live) {
                const scale = PICTURE / Math.max(...shape);
                canvas.width = Math.max(1, Math.round(shape[0] * scale));
                canvas.height = Math.max(1, Math.round(shape[1] * scale));
            }
            const texture = new THREE.CanvasTexture(canvas);
            // LED walls are drawn by the library; the projectors add their values on their own
            texture.colorSpace = area === null ? THREE.NoColorSpace : THREE.SRGBColorSpace;
            this.pictures.set(id, { key, texture });
        });
        for (const [id, picture] of this.pictures) {
            if (!used.has(id)) {
                picture.texture.dispose();
                this.pictures.delete(id);
            }
        }
        this.dress();
        this.view.draw();
    }

    /** Gives every screen its pictures */
    private dress(): void {
        for (const object of this.objects) {
            const node = this.scene.node(object.id);
            const face = node?.getObjectByName(SCREEN_FACE);
            if (object.screen === null || !(face instanceof THREE.Mesh)) {
                continue;
            }
            const material = face.material as THREE.MeshStandardMaterial;
            material.userData.base ??= material.color.getHex();
            if (object.model === 'led-wall') {
                const texture = this.pictures.get(object.id)?.texture ?? null;
                // The picture gives its own light; the base colour is left to the lights of the stage only without it
                this.paint(material, this.live ? null : texture, this.live ? texture : null);
                continue;
            }
            const images = this.projectorsOf(object.id).flatMap((projector): ScreenImage[] => {
                const texture = this.pictures.get(projector.id)?.texture;
                return texture === undefined || projector.projector === null || object.screen === null ? []
                    : [{ texture, rect: coveredRect(projector.projector, screenWidth(object.screen), screenHeight(object.screen)), turn: turnFor(projector, object) }];
            });
            // A lit fabric is darker, so the light on it reads
            material.color.set(images.length > 0 ? 0x2c2c2c : material.userData.base as number);
            const light = node?.getObjectByName(SCREEN_LIGHT);
            if (light instanceof THREE.Mesh) {
                let shader = this.lights.get(light);
                if (shader === undefined) {
                    shader = screenLightMaterial();
                    this.lights.set(light, shader);
                    light.material = shader;
                }
                light.visible = images.length > 0;
                showOnScreen(shader, images);
            }
        }
    }

    private paint(material: THREE.MeshStandardMaterial, map: THREE.Texture | null, emissiveMap: THREE.Texture | null): void {
        if (material.map !== map || material.emissiveMap !== emissiveMap) {
            material.map = map;
            material.emissiveMap = emissiveMap;
            material.emissive.set(emissiveMap === null ? 0x000000 : 0xffffff);
            material.color.set(map !== null ? 0xffffff : emissiveMap !== null ? 0x222222 : material.userData.base as number);
            material.needsUpdate = true;
        }
    }

    /** Reads what is on air and shows it in the compositions of the outputs used */
    private async read(): Promise<void> {
        const wanted = this.wanted().filter((item) => this.output(item.output) !== undefined);
        if (!this.live || this.video === null) {
            return;
        }
        const [onAir, displays] = await Promise.all([engine().request('video.getOnAir'), engine().request('video.listDisplays')]);
        if (!this.live) {
            return;
        }
        for (const [id, player] of this.players) {
            if (!wanted.some((item) => item.output === id)) {
                this.remove(player);
                this.players.delete(id);
            }
        }
        for (const output of this.video.outputs.filter((item) => wanted.some((entry) => entry.output === item.id))) {
            const message = onAir[output.id];
            if (message === undefined) {
                continue;
            }
            let player = this.players.get(output.id);
            if (player === undefined) {
                const holder = create('div', { classes: ['stage-composition'] });
                document.body.append(holder);
                player = { holder, output: new OutputPicture(holder), shown: '' };
                this.players.set(output.id, player);
            }
            // A fullscreen output has the proportions of its display
            const display = displays.find((item) => String(item.id) === output.display) ?? displays.find((item) => item.primary);
            const size = output.fullscreen && display !== undefined ? display : output;
            player.holder.style.setProperty('--ratio', `${size.width} / ${size.height}`);
            // The videomapping is made only for the projectors that show it
            const mapped = wanted.some((item) => item.output === output.id && item.area === null);
            const applied = mapped ? message : { ...message, surfaces: [], masks: [], blend: noBlend(), testPattern: false, mirror: false, rotate: false };
            const shown = JSON.stringify(applied);
            if (shown !== player.shown) {
                player.output.apply(player.shown === '' ? { ...applied, transition: 0, morph: 0 } : applied);
                player.shown = shown;
            }
        }
    }

    private draw(): void {
        let drawn = false;
        for (const { id, output, area } of this.wanted()) {
            const player = this.players.get(output);
            const picture = this.pictures.get(id);
            const context = (picture?.texture.image as HTMLCanvasElement | undefined)?.getContext('2d');
            if (player !== undefined && picture !== undefined && context) {
                if (area === null) {
                    this.letterbox(context, player);
                } else {
                    player.output.copyProgram(context, area);
                }
                picture.texture.needsUpdate = true;
                drawn = true;
            }
        }
        if (drawn) {
            this.view.draw();
        }
    }

    /** The whole output inside the image of the projector, with black bars when their shapes differ */
    private letterbox(context: CanvasRenderingContext2D, player: Player): void {
        const { width, height } = context.canvas;
        const ratio = player.holder.clientWidth / Math.max(1, player.holder.clientHeight);
        const fit = Math.min(width, height * ratio);
        this.scratch.width = Math.max(1, Math.round(fit));
        this.scratch.height = Math.max(1, Math.round(fit / ratio));
        const inner = this.scratch.getContext('2d');
        if (inner !== null) {
            player.output.copy(inner);
            context.fillStyle = '#000';
            context.fillRect(0, 0, width, height);
            context.drawImage(this.scratch, (width - this.scratch.width) / 2, (height - this.scratch.height) / 2);
        }
    }

    private remove(player: Player): void {
        player.output.destroy();
        player.holder.remove();
    }
}
