/**
 * Pictures of the screens and LED walls of the stage. Setting up, each shows
 * a test card to place it; in the live view it shows the program of its video
 * output, without videomapping (decided by the human: the mapping is only in
 * the real world), played in this window out of sight.
 */

import * as THREE from 'three';
import { create } from '../../framework/ts/index.js';
import { screenHeight, screenWidth, type StageScreen } from '../../shared/stage/screen.js';
import type { StageObject } from '../../shared/stage/stage.js';
import type { ShowVideo, VideoOutputConfig } from '../../shared/video/video.js';
import { showError } from '../dialogs/show-error.js';
import { engine } from '../transport/engine.js';
import { CompositionView } from '../video/composition-view.js';
import { drawComposition } from '../video/draw-composition.js';
import { testCard } from '../video/mapping-test-card.js';
import { SCREEN_FACE } from './stage-screen-mesh.js';
import type { StageScene } from './stage-scene.js';
import type { StageView } from './stage-view.js';

/** Time between two pictures of the live view, and between two readings of what is on air */
const FRAME_MS = 40;
const READ_MS = 100;
/** How often the videos are brought back to the clock */
const SYNC_MS = 500;
/** Longest side of the picture of a screen, in pixels */
const PICTURE = 1024;

interface Player {
    holder: HTMLDivElement;
    view: CompositionView;
    /** Layers shown now, to show changes only */
    shown: string;
    /** Timer that keeps the videos on the clock of the engine */
    sync: number;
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

    private output(screen: StageScreen): VideoOutputConfig | undefined {
        return this.video?.outputs.find((output) => output.id === screen.output);
    }

    private screens(): Array<{ object: StageObject; screen: StageScreen; face: THREE.Mesh }> {
        return this.objects.flatMap((object) => {
            const face = this.scene.node(object.id)?.getObjectByName(SCREEN_FACE);
            return object.screen !== null && face instanceof THREE.Mesh ? [{ object, screen: object.screen, face }] : [];
        });
    }

    /** Gives every screen face the material of the mode */
    private refresh(): void {
        const used = new Set<string>();
        this.screens().forEach(({ object, screen, face }, index) => {
            used.add(object.id);
            const material = face.material as THREE.MeshStandardMaterial;
            const output = this.output(screen);
            const width = screenWidth(screen);
            const height = screenHeight(screen);
            const key = this.live ? `live ${width} ${height} ${output?.id ?? ''}` : `card ${index} ${width} ${height} ${output?.name ?? ''}`;
            let picture = this.pictures.get(object.id);
            if (picture?.key !== key) {
                picture?.texture.dispose();
                picture = undefined;
                if (!this.live || output !== undefined) {
                    const scale = PICTURE / Math.max(width, height);
                    const canvas = this.live ? create('canvas') : testCard(index + 1, `${width} x ${height} m`, output?.name ?? '');
                    if (this.live) {
                        canvas.width = Math.max(1, Math.round(width * scale));
                        canvas.height = Math.max(1, Math.round(height * scale));
                    }
                    const texture = new THREE.CanvasTexture(canvas);
                    texture.colorSpace = THREE.SRGBColorSpace;
                    picture = { key, texture };
                    this.pictures.set(object.id, picture);
                } else {
                    this.pictures.delete(object.id);
                }
            }
            const texture = picture?.texture ?? null;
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
        });
        for (const [id, picture] of this.pictures) {
            if (!used.has(id)) {
                picture.texture.dispose();
                this.pictures.delete(id);
            }
        }
        this.view.draw();
    }

    /** Reads what is on air and shows it in the compositions of the outputs used */
    private async read(): Promise<void> {
        const wanted = new Set(this.objects.flatMap((object) => object.screen !== null && this.output(object.screen) !== undefined ? [object.screen.output] : []));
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
                const view = new CompositionView();
                view.mount(holder);
                document.body.append(holder);
                player = { holder, view, shown: '', sync: window.setInterval(() => view.sync(), SYNC_MS) };
                this.players.set(output.id, player);
            }
            // A fullscreen output has the proportions of its display
            const display = displays.find((item) => String(item.id) === output.display) ?? displays.find((item) => item.primary);
            const size = output.fullscreen && display !== undefined ? display : output;
            player.holder.style.setProperty('--ratio', `${size.width} / ${size.height}`);
            player.view.setGobos(message.gobos, message.context);
            player.view.setTimers(message.timers, message.timerStates);
            const shown = JSON.stringify([message.layers, message.since]);
            if (shown !== player.shown) {
                player.view.show(message.layers, player.shown === '' ? 0 : message.transition, message.since);
                player.shown = shown;
            }
        }
    }

    private draw(): void {
        let drawn = false;
        for (const { object, screen } of this.screens()) {
            const player = this.players.get(screen.output);
            const picture = this.pictures.get(object.id);
            const context = (picture?.texture.image as HTMLCanvasElement | undefined)?.getContext('2d');
            if (player !== undefined && picture !== undefined && context) {
                drawComposition(context, player.view.element, null, screen.area);
                picture.texture.needsUpdate = true;
                drawn = true;
            }
        }
        if (drawn) {
            this.view.draw();
        }
    }

    private remove(player: Player): void {
        window.clearInterval(player.sync);
        player.view.destroy();
        player.holder.remove();
    }
}
