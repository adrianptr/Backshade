/**
 * Virtual projectors of the stage: their images on every surface, with the
 * shadows of what stands in the way, and their pyramids. The pictures come
 * from the same copy of the video outputs as the screens. The shadow maps
 * are drawn again only when the stage changes.
 */

import * as THREE from 'three';
import { MAX_PROJECTORS, type StageProjector } from '../../shared/stage/projector.js';
import type { StageObject } from '../../shared/stage/stage.js';
import { aspectRatio } from '../../shared/stage/projector.js';
import { ProjectorCone } from './projector-cone.js';
import { PROJECTION_FAR, projectorCamera } from './projector-optics.js';
import { projectionMaterial, projectionUniforms, type ProjectionUniforms } from './projection-material.js';
import type { StageScene } from './stage-scene.js';
import type { StageView } from './stage-view.js';

/** Side of the shadow map of a projector */
const SHADOW_MAP = 2048;
/** Length of the pyramid when it meets nothing, in meters */
const OPEN_DISTANCE = 8;

interface Unit {
    target: THREE.WebGLRenderTarget;
    camera: THREE.PerspectiveCamera;
    cone: ProjectorCone;
    /** Distance to what the middle of the image meets, null for nothing */
    distance: number | null;
}

export class StageProjectors {
    private objects: Array<StageObject & { projector: StageProjector }> = [];
    private readonly units = new Map<string, Unit>();
    private readonly overlays = new Set<THREE.Mesh>();
    private readonly materials = new Map<string, THREE.ShaderMaterial>();
    private readonly empty = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    private readonly uniforms: ProjectionUniforms;
    private live = false;
    private haze = 0;

    constructor(private readonly view: StageView, private readonly scene: StageScene, private readonly picture: (id: string) => THREE.Texture | null) {
        this.empty.needsUpdate = true;
        this.uniforms = projectionUniforms(this.empty);
    }

    update(objects: readonly StageObject[]): void {
        this.objects = objects.filter((object): object is StageObject & { projector: StageProjector } => object.projector !== null).slice(0, MAX_PROJECTORS);
        this.refresh();
    }

    /** @param haze - Brightness of the pyramids in the live view, 0 to hide them */
    setLive(live: boolean, haze: number): void {
        this.live = live;
        this.haze = haze;
        this.refresh();
    }

    /** Distance of the surface in front of a projector, null for none */
    distance(id: string): number | null {
        return this.units.get(id)?.distance ?? null;
    }

    /** Follows the stage: positions, surfaces and shadows */
    refresh(): void {
        this.attach();
        const ids = new Set(this.objects.map((object) => object.id));
        for (const [id, unit] of this.units) {
            if (!ids.has(id)) {
                this.remove(unit);
                this.units.delete(id);
            }
        }
        const { matrices, origins, axes, powers } = this.uniforms as Record<string, { value: never }>;
        for (let index = 0; index < MAX_PROJECTORS; index++) {
            const object = this.objects[index];
            const node = object === undefined ? undefined : this.scene.node(object.id);
            (powers.value as number[])[index] = 0;
            if (object === undefined || node === undefined) {
                continue;
            }
            const unit = this.unit(object.id);
            const { projector } = object;
            const camera = projectorCamera(unit.camera, node, projector);
            this.shadows(unit, node);
            const axis = camera.getWorldDirection(new THREE.Vector3());
            unit.distance = this.reach(camera, node, projector);
            unit.cone.root.position.copy(camera.position);
            unit.cone.root.quaternion.copy(camera.quaternion);
            unit.cone.shape(projector, unit.distance ?? OPEN_DISTANCE);
            const map = this.picture(object.id);
            unit.cone.show(map, this.live, this.haze);
            (matrices.value as THREE.Matrix4[])[index].multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            (origins.value as THREE.Vector3[])[index].copy(camera.position);
            (axes.value as THREE.Vector3[])[index].copy(axis);
            // Lumens over the area of the image one meter away
            (powers.value as number[])[index] = map === null ? 0 : projector.lumens * projector.throwRatio ** 2 * aspectRatio(projector.aspect);
            this.uniforms[`image${index}`].value = map ?? this.empty;
            this.uniforms[`depth${index}`].value = unit.target.depthTexture;
        }
        const lit = (powers.value as number[]).some((value) => value > 0);
        this.overlays.forEach((overlay) => {
            overlay.visible = lit;
        });
        this.view.draw();
    }

    dispose(): void {
        this.units.forEach((unit) => this.remove(unit));
        this.units.clear();
        this.overlays.forEach((overlay) => overlay.removeFromParent());
        this.materials.forEach((material) => material.dispose());
        this.empty.dispose();
    }

    private unit(id: string): Unit {
        let unit = this.units.get(id);
        if (unit === undefined) {
            const target = new THREE.WebGLRenderTarget(SHADOW_MAP, SHADOW_MAP, { depthTexture: new THREE.DepthTexture(SHADOW_MAP, SHADOW_MAP, THREE.UnsignedIntType) });
            unit = { target, camera: new THREE.PerspectiveCamera(), cone: new ProjectorCone(), distance: null };
            this.view.scene.add(unit.cone.root);
            this.units.set(id, unit);
        }
        return unit;
    }

    private remove(unit: Unit): void {
        unit.target.depthTexture?.dispose();
        unit.target.dispose();
        unit.cone.dispose();
    }

    /** Draws the depth of the stage as the projector sees it, without itself and the passes of light */
    private shadows(unit: Unit, own: THREE.Object3D): void {
        const hidden = [own, ...this.overlays].filter((object) => object.visible);
        hidden.forEach((object) => {
            object.visible = false;
        });
        this.view.drawDepth(unit.target, this.scene.root, unit.camera);
        hidden.forEach((object) => {
            object.visible = true;
        });
    }

    private reach(camera: THREE.PerspectiveCamera, own: THREE.Object3D, projector: StageProjector): number | null {
        // Along the middle of the image, moved by the lens shift
        const middle = new THREE.Vector3(projector.shiftX / projector.throwRatio, projector.shiftY / projector.throwRatio / aspectRatio(projector.aspect), -1);
        const length = middle.length();
        const ray = new THREE.Raycaster(camera.position, middle.normalize().applyQuaternion(camera.quaternion), 0, PROJECTION_FAR);
        const hit = ray.intersectObjects(this.scene.root.children.filter((child) => child !== own), true)[0];
        return hit === undefined ? null : hit.distance / length;
    }

    /** Lays the pass over every surface of the scene; screens reflect their own colour */
    private attach(): void {
        if (this.objects.length === 0) {
            return;
        }
        const surfaces: THREE.Mesh[] = [];
        this.view.scene.traverse((object) => {
            if (object instanceof THREE.Mesh && object.userData.beamed !== true && [object.material].flat().every((material) => material instanceof THREE.MeshStandardMaterial)) {
                surfaces.push(object);
            }
        });
        for (const surface of surfaces) {
            const material = [surface.material].flat()[0] as THREE.MeshStandardMaterial;
            const color = new THREE.Color(typeof material.userData.base === 'number' ? material.userData.base : material.color.getHex());
            let overlayMaterial = this.materials.get(color.getHexString());
            if (overlayMaterial === undefined) {
                overlayMaterial = projectionMaterial(this.uniforms, color);
                this.materials.set(color.getHexString(), overlayMaterial);
            }
            const overlay = new THREE.Mesh(surface.geometry, overlayMaterial);
            // Not an object of the stage: rays go through it
            overlay.raycast = () => undefined;
            overlay.visible = false;
            surface.userData.beamed = true;
            overlay.userData.beamed = true;
            surface.add(overlay);
            this.overlays.add(overlay);
        }
        for (const overlay of this.overlays) {
            let root: THREE.Object3D | null = overlay;
            while (root.parent !== null) {
                root = root.parent;
            }
            // Its surface left the stage
            if (root !== this.view.scene) {
                this.overlays.delete(overlay);
            }
        }
    }
}
