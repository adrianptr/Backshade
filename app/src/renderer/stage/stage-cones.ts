/**
 * Cones of the projectors, shown on request as a guide to place them: one
 * plain yellow pyramid each, from the lens to the rectangle of the screen the
 * projector covers, with the rays that meet an object of the stage drawn red
 * up to it. Nothing is animated: they change only with the stage, to spare the
 * graphics card (decided by the human).
 */

import * as THREE from 'three';
import { LocalPreference } from '../../shared/framework/ts/index.js';
import { coveredRect } from '../../shared/stage/projector.js';
import { screenHeight, screenWidth } from '../../shared/stage/screen.js';
import type { StageObject } from '../../shared/stage/stage.js';
import { lensOf } from './projector-side.js';
import { screenPoint } from './stage-screen-mesh.js';
import type { StageScene } from './stage-scene.js';
import type { StageView } from './stage-view.js';

/** Pieces of each edge, so it follows a curved screen */
const PIECES = 16;
/** Points of each side of the rectangle where the way to the screen is checked */
const CHECKS = 9;
/** Room left before the screen, so the screen itself does not count */
const SHORT = 0.05;

const preference = new LocalPreference('backshade.stageCones');

export class StageCones {
    private readonly root = new THREE.Group();
    private readonly beam = new THREE.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    private readonly edges = new THREE.LineBasicMaterial({ color: 0xffd21f });
    private readonly blocked = new THREE.LineBasicMaterial({ color: 0xe5484d });
    private objects: readonly StageObject[] = [];
    private visible = preference.get() === 'true';

    constructor(private readonly view: StageView, private readonly scene: StageScene) {
        view.scene.add(this.root);
    }

    get shown(): boolean {
        return this.visible;
    }

    show(visible: boolean): void {
        this.visible = visible;
        preference.set(String(visible));
        this.update(this.objects);
    }

    /** Follows the stage: positions of projectors, screens and objects */
    update(objects: readonly StageObject[]): void {
        this.objects = objects;
        this.clear();
        if (this.visible) {
            for (const projector of objects) {
                this.add(projector);
            }
            this.root.traverse((object) => {
                object.raycast = () => undefined;
            });
        }
        this.view.draw();
    }

    dispose(): void {
        this.clear();
        this.root.removeFromParent();
        [this.beam, this.edges, this.blocked].forEach((material) => material.dispose());
    }

    private add(projector: StageObject): void {
        const settings = projector.projector;
        const screen = this.objects.find((object) => object.id === settings?.onto);
        const node = screen === undefined ? undefined : this.scene.node(screen.id);
        const shape = screen?.screen;
        if (settings === null || !shape || node === undefined) {
            return;
        }
        node.updateWorldMatrix(true, false);
        const lens = lensOf(projector);
        const rect = coveredRect(settings, screenWidth(shape), screenHeight(shape));
        // Point of the screen at u and v of the rectangle, from its top left
        const point = (u: number, v: number): THREE.Vector3 => screenPoint(shape, rect.x + u * rect.width, rect.y + v * rect.height).applyMatrix4(node.matrixWorld);

        const sides: Array<(t: number) => THREE.Vector3> = [(t) => point(t, 0), (t) => point(1, t), (t) => point(1 - t, 1), (t) => point(0, 1 - t)];
        const faces: THREE.Vector3[] = [];
        const lines: THREE.Vector3[] = [];
        for (const side of sides) {
            lines.push(lens, side(0));
            for (let index = 0; index < PIECES; index++) {
                const first = side(index / PIECES);
                const second = side((index + 1) / PIECES);
                faces.push(lens, first, second);
                lines.push(first, second);
            }
        }
        this.root.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(faces), this.beam));
        this.root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), this.edges));

        // What stands between the lens and the screen
        const others = this.scene.root.children.filter((child) => child !== node && child.userData.stageId !== projector.id);
        const ray = new THREE.Raycaster();
        const hits: THREE.Vector3[] = [];
        for (let across = 0; across < CHECKS; across++) {
            for (let down = 0; down < CHECKS; down++) {
                const target = point(across / (CHECKS - 1), down / (CHECKS - 1));
                ray.set(lens, target.clone().sub(lens).normalize());
                ray.far = lens.distanceTo(target) - SHORT;
                const hit = ray.intersectObjects(others, true)[0];
                if (hit !== undefined) {
                    hits.push(lens, hit.point);
                }
            }
        }
        if (hits.length > 0) {
            this.root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(hits), this.blocked));
        }
    }

    private clear(): void {
        for (const child of [...this.root.children]) {
            (child as THREE.Mesh).geometry.dispose();
            this.root.remove(child);
        }
    }
}
