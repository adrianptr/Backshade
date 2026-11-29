/**
 * Pictures of the stage, lights only (decided by the human on 2026-11-29):
 * LED walls show a broadcast style test pattern with their number and size, both
 * setting up and live; projection screens stay white. Nothing of the video
 * is read.
 */

import * as THREE from 'three';
import { screenHeight, screenWidth } from '../../shared/stage/screen.js';
import type { StageObject } from '../../shared/stage/stage.js';
import { SCREEN_FACE } from './stage-screen-mesh.js';
import { stageTestPattern } from './stage-test-pattern.js';
import type { StageScene } from './stage-scene.js';
import type { StageView } from './stage-view.js';

interface Picture {
    key: string;
    texture: THREE.CanvasTexture;
}

export class StageScreens {
    private objects: readonly StageObject[] = [];
    private live = false;
    private readonly pictures = new Map<string, Picture>();

    constructor(private readonly view: StageView, private readonly scene: StageScene) {}

    /** The objects or their 3D shapes changed */
    update(objects: readonly StageObject[]): void {
        this.objects = objects;
        this.refresh();
    }

    /** Live, the test image gives its own light, so it shows in the dark venue */
    setLive(live: boolean): void {
        if (live !== this.live) {
            this.live = live;
            this.refresh();
        }
    }

    /** Frees the pictures */
    dispose(): void {
        this.pictures.forEach((picture) => picture.texture.dispose());
        this.pictures.clear();
    }

    /** Makes the pictures and puts them on the LED walls */
    private refresh(): void {
        const walls = this.objects.filter((object) => object.screen !== null && object.model === 'led-wall');
        const used = new Set<string>();
        walls.forEach((object, index) => {
            const screen = object.screen;
            if (screen === null) {
                return;
            }
            const size = `${screenWidth(screen)} x ${screenHeight(screen)} m`;
            const key = `${index} ${size}`;
            used.add(object.id);
            if (this.pictures.get(object.id)?.key !== key) {
                this.pictures.get(object.id)?.texture.dispose();
                const texture = new THREE.CanvasTexture(stageTestPattern(screenWidth(screen) / screenHeight(screen), `${index + 1} - ${size}`));
                texture.colorSpace = THREE.SRGBColorSpace;
                this.pictures.set(object.id, { key, texture });
            }
        });
        for (const [id, picture] of this.pictures) {
            if (!used.has(id)) {
                picture.texture.dispose();
                this.pictures.delete(id);
            }
        }
        for (const object of walls) {
            const face = this.scene.node(object.id)?.getObjectByName(SCREEN_FACE);
            const texture = this.pictures.get(object.id)?.texture;
            if (face instanceof THREE.Mesh && texture !== undefined) {
                this.paint(face.material as THREE.MeshStandardMaterial, texture);
            }
        }
        this.view.draw();
    }

    private paint(material: THREE.MeshStandardMaterial, texture: THREE.Texture): void {
        material.userData.base ??= material.color.getHex();
        material.map = this.live ? null : texture;
        material.emissiveMap = this.live ? texture : null;
        material.emissive.set(this.live ? 0xffffff : 0x000000);
        material.color.set(this.live ? 0x222222 : 0xffffff);
        material.needsUpdate = true;
    }
}
