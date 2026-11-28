/**
 * Pictures of the screens, LED walls and projectors of the stage. Setting
 * up, each shows a test card to place it; in the live view it shows an exact copy of its
 * video output, videomapping included, made in this window out of sight.
 */

import * as THREE from 'three';
import { create } from '../../framework/ts/index.js';
import { aspectRatio } from '../../shared/stage/projector.js';
import { screenHeight, screenWidth } from '../../shared/stage/screen.js';
import type { StageObject } from '../../shared/stage/stage.js';
import type { Crop } from '../../shared/video/mapping.js';
import type { ShowVideo, VideoOutputConfig } from '../../shared/video/video.js';
import { showError } from '../dialogs/show-error.js';
import { engine } from '../transport/engine.js';
import { testCard } from '../video/mapping-test-card.js';
import { OutputPicture } from '../video/output-picture.js';
import { SCREEN_FACE } from './stage-screen-mesh.js';
import type { StageScene } from './stage-scene.js';
import type { StageView } from './stage-view.js';

/** Time between two pictures of the live view, and between two readings of what is on air */
const FRAME_MS = 40;
const READ_MS = 100;
/** Longest side of the picture of a screen, in pixels */
const PICTURE = 1024;

interface Player {
    holder: HTMLDivElement;
    output: OutputPicture;
    /** Message shown now, to apply changes only */
    shown: string;
}

/** A screen or projector that shows an output */
interface Target {
    object: StageObject;
    output: string;
    /** Shape of the picture */
    width: number;
    height: number;
    /** Part of the output on a screen, null for the whole output on a projector */
    area: Crop | null;
    face: THREE.Mesh | null;
}

interface Picture {
    key: string;
    texture: THREE.CanvasTexture;
}

export class StageScreens {
    private video: ShowVideo | null = null;
    private objects: readonly StageObject[] = [];
    private live = false;
    private readonly players = new Map<string, Player>();
    private readonly pictures = new Map<string, Picture>();
    private frameTimer = 0;
    private readTimer = 0;
    private readonly scratch = create('canvas');
    private changed: () => void = () => undefined;

    constructor(private readonly view: StageView, private readonly scene: StageScene) {}

    /** Called when pictures are made again */
    onChange(listener: () => void): void {
        this.changed = listener;
    }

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

    /** Picture of a projector, null while it has nothing to show */
    picture(id: string): THREE.Texture | null {
        return this.pictures.get(id)?.texture ?? null;
    }

    private output(id: string): VideoOutputConfig | undefined {
        return this.video?.outputs.find((output) => output.id === id);
    }

    /** Screens and projectors, with the shape of their picture */
    private targets(): Target[] {
        return this.objects.flatMap((object): Target[] => {
            const { screen, projector } = object;
            if (projector !== null) {
                return [{ object, output: projector.output, width: aspectRatio(projector.aspect), height: 1, area: null, face: null }];
            }
            const face = this.scene.node(object.id)?.getObjectByName(SCREEN_FACE);
            return screen !== null && face instanceof THREE.Mesh ? [{ object, output: screen.output, width: screenWidth(screen), height: screenHeight(screen), area: screen.area, face }] : [];
        });
    }

    /** Makes the pictures and gives every screen face the material of the mode */
    private refresh(): void {
        const used = new Set<string>();
        this.targets().forEach(({ object, output: outputId, width, height, face }, index) => {
            used.add(object.id);
            const output = this.output(outputId);
            const size = face === null ? '' : `${width} x ${height} m`;
            const key = this.live ? `live ${width} ${height} ${output?.id ?? ''}` : `card ${index} ${width} ${height} ${output?.name ?? ''}`;
            let picture = this.pictures.get(object.id);
            if (picture?.key !== key) {
                picture?.texture.dispose();
                picture = undefined;
                if (!this.live || output !== undefined) {
                    const scale = PICTURE / Math.max(width, height);
                    const canvas = this.live ? create('canvas') : testCard(index + 1, size, output?.name ?? '');
                    if (this.live) {
                        canvas.width = Math.max(1, Math.round(width * scale));
                        canvas.height = Math.max(1, Math.round(height * scale));
                    }
                    const texture = new THREE.CanvasTexture(canvas);
                    // Screens are drawn by the library; projectors add the values as they are
                    texture.colorSpace = face === null ? THREE.NoColorSpace : THREE.SRGBColorSpace;
                    picture = { key, texture };
                    this.pictures.set(object.id, picture);
                } else {
                    this.pictures.delete(object.id);
                }
            }
            if (face !== null) {
                this.dress(face.material as THREE.MeshStandardMaterial, picture?.texture ?? null);
            }
        });
        for (const [id, picture] of this.pictures) {
            if (!used.has(id)) {
                picture.texture.dispose();
                this.pictures.delete(id);
            }
        }
        this.changed();
        this.view.draw();
    }

    private dress(material: THREE.MeshStandardMaterial, texture: THREE.Texture | null): void {
        // The picture gives its own light; the base colour is left to the lights of the stage only without it
        const map = this.live ? null : texture;
        const emissiveMap = this.live ? texture : null;
        if (material.map !== map || material.emissiveMap !== emissiveMap || material.userData.base === undefined) {
            material.userData.base ??= material.color.getHex();
            material.map = map;
            material.emissiveMap = emissiveMap;
            material.emissive.set(emissiveMap === null ? 0x000000 : 0xffffff);
            material.color.set(map !== null ? 0xffffff : emissiveMap !== null ? 0x222222 : material.userData.base as number);
            material.needsUpdate = true;
        }
    }

    /** Reads what is on air and shows it in the compositions of the outputs used */
    private async read(): Promise<void> {
        const wanted = new Set(this.targets().flatMap((target) => this.output(target.output) !== undefined ? [target.output] : []));
        if (!this.live || this.video === null) {
            return;
        }
        const [onAir, displays] = await Promise.all([engine().request('video.getOnAir'), engine().request('video.listDisplays')]);
        if (!this.live) {
            return;
        }
        for (const [id, player] of this.players) {
            if (!wanted.has(id)) {
                this.remove(player);
                this.players.delete(id);
            }
        }
        for (const output of this.video.outputs.filter((item) => wanted.has(item.id))) {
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
            const shown = JSON.stringify(message);
            if (shown !== player.shown) {
                player.output.apply(player.shown === '' ? { ...message, transition: 0, morph: 0 } : message);
                player.shown = shown;
            }
        }
    }

    private draw(): void {
        let drawn = false;
        for (const { object, output, area } of this.targets()) {
            const player = this.players.get(output);
            const picture = this.pictures.get(object.id);
            const context = (picture?.texture.image as HTMLCanvasElement | undefined)?.getContext('2d');
            if (player === undefined || picture === undefined || !context) {
                continue;
            }
            if (area !== null) {
                player.output.copy(context, area);
            } else {
                this.letterbox(context, player);
            }
            picture.texture.needsUpdate = true;
            drawn = true;
        }
        if (drawn) {
            this.view.draw();
        }
    }

    /** The whole output inside the image of a projector, with black bars when their shapes differ */
    private letterbox(context: CanvasRenderingContext2D, player: Player): void {
        const { width, height } = context.canvas;
        const ratio = player.holder.clientWidth / Math.max(1, player.holder.clientHeight);
        const fit = Math.min(width, height * ratio);
        this.scratch.width = Math.max(1, Math.round(fit));
        this.scratch.height = Math.max(1, Math.round(fit / ratio));
        const inner = this.scratch.getContext('2d');
        if (inner === null) {
            return;
        }
        player.output.copy(inner, { x: 0, y: 0, width: 1, height: 1 });
        context.fillStyle = '#000';
        context.fillRect(0, 0, width, height);
        context.drawImage(this.scratch, (width - this.scratch.width) / 2, (height - this.scratch.height) / 2);
    }

    private remove(player: Player): void {
        player.output.destroy();
        player.holder.remove();
    }
}
