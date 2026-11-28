/**
 * 3D mapping of a video surface: what a virtual projector sees of some
 * objects of the stage, with the content laid on them as seen from a
 * viewpoint in the audience. Loaded only when a surface needs it, in the
 * windows that have the 3D library.
 */

import * as THREE from 'three';
import { aspectRatio, type StageProjector } from '../../shared/stage/projector.js';
import type { ComposeMessage, Scene3d } from '../../shared/video/video-output-protocol.js';
import { useCustomModels } from '../stage/custom-models.js';
import { listModels, type ModelInfo } from '../stage/model-library.js';
import { imageAtOneMeter, projectorCamera } from '../stage/projector-optics.js';
import { StageScene } from '../stage/stage-scene.js';

const VERTEX = `
uniform mat4 viewpoint;
varying vec4 seen;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    seen = viewpoint * world;
    gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT = `
uniform sampler2D content;
varying vec4 seen;
void main() {
    vec2 at = seen.xy / seen.w * 0.5 + 0.5;
    bool inside = seen.w > 0.0 && at.x >= 0.0 && at.x <= 1.0 && at.y >= 0.0 && at.y <= 1.0;
    gl_FragColor = vec4(inside ? texture2D(content, at).rgb : vec3(0.0), 1.0);
}
`;

interface Target {
    scene: THREE.Scene;
    objects: StageScene;
    data: Scene3d;
    key: string;
}

export class ThreeMapping {
    private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
    private readonly material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { viewpoint: { value: new THREE.Matrix4() }, content: { value: null } },
        side: THREE.DoubleSide
    });
    private readonly targets = new Map<string, Target>();
    private readonly textures = new Map<HTMLCanvasElement, THREE.CanvasTexture>();
    private readonly models: Promise<Map<string, ModelInfo>> = listModels().then((list) => new Map(list.map((model) => [model.id, model])));
    private readonly camera = new THREE.PerspectiveCamera();
    private readonly eye = new THREE.PerspectiveCamera();

    /** Takes the objects and projectors of a message */
    async set(message: Pick<ComposeMessage, 'scenes3d' | 'models'>): Promise<void> {
        const models = await this.models;
        useCustomModels(models, message.models);
        for (const id of [...this.targets.keys()]) {
            if (message.scenes3d[id] === undefined) {
                this.targets.delete(id);
            }
        }
        for (const [id, data] of Object.entries(message.scenes3d)) {
            let target = this.targets.get(id);
            if (target === undefined) {
                const scene = new THREE.Scene();
                const objects = new StageScene(models, () => undefined);
                scene.add(objects.root);
                scene.overrideMaterial = this.material;
                target = { scene, objects, data, key: '' };
                this.targets.set(id, target);
            }
            target.data = data;
            const key = JSON.stringify(data.objects);
            if (key !== target.key) {
                target.key = key;
                void target.objects.sync(data.objects).catch(() => undefined);
            }
        }
    }

    /**
     * What the projector sees, drawn now: its canvas can only be read right
     * after. Null while there is nothing to draw.
     * @param content - Picture seen from the viewpoint
     * @param width - Size of the output, in pixels
     */
    draw(projectorId: string, content: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement | null {
        const target = this.targets.get(projectorId);
        const projector = target?.data.projector.projector;
        if (target === undefined || projector === null || projector === undefined || width < 1 || height < 1) {
            return null;
        }
        const box = new THREE.Box3().setFromObject(target.objects.root);
        if (box.isEmpty()) {
            return null;
        }
        this.lookFrom(new THREE.Vector3(...target.data.viewpoint), box, content.width / content.height);
        this.aim(target.data, projector, width / height);
        let texture = this.textures.get(content);
        if (texture === undefined) {
            texture = new THREE.CanvasTexture(content);
            texture.colorSpace = THREE.NoColorSpace;
            texture.generateMipmaps = false;
            texture.minFilter = THREE.LinearFilter;
            this.textures.set(content, texture);
        }
        // A content of another size takes a new texture on the card
        if (texture.userData.size !== `${content.width} ${content.height}`) {
            texture.userData.size = `${content.width} ${content.height}`;
            texture.dispose();
        }
        texture.needsUpdate = true;
        this.material.uniforms.content.value = texture;
        const size = this.renderer.getSize(new THREE.Vector2());
        if (size.x !== width || size.y !== height) {
            this.renderer.setSize(width, height, false);
        }
        this.renderer.render(target.scene, this.camera);
        return this.renderer.domElement;
    }

    destroy(): void {
        this.textures.forEach((texture) => texture.dispose());
        this.material.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
    }

    /**
     * Camera of the audience: the content, keeping its shape, covers the
     * rectangle that frames the objects, and what exceeds it is cut.
     */
    private lookFrom(viewpoint: THREE.Vector3, box: THREE.Box3, shape: number): void {
        this.eye.position.copy(viewpoint);
        this.eye.lookAt(box.getCenter(new THREE.Vector3()));
        this.eye.updateMatrixWorld(true);
        const seen = [0, 1, 2, 3, 4, 5, 6, 7].map((corner) => new THREE.Vector3(
            corner & 1 ? box.max.x : box.min.x,
            corner & 2 ? box.max.y : box.min.y,
            corner & 4 ? box.max.z : box.min.z
        ).applyMatrix4(this.eye.matrixWorldInverse));
        const xs = seen.map((point) => point.x / Math.max(0.1, -point.z));
        const ys = seen.map((point) => point.y / Math.max(0.1, -point.z));
        const near = 0.1;
        const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const width = Math.max(right - left, (top - bottom) * shape);
        const height = width / shape;
        const [x, y] = [(left + right) / 2, (bottom + top) / 2];
        const projection = new THREE.Matrix4().makePerspective((x - width / 2) * near, (x + width / 2) * near, (y + height / 2) * near, (y - height / 2) * near, near, 200);
        (this.material.uniforms.viewpoint.value as THREE.Matrix4).multiplyMatrices(projection, this.eye.matrixWorldInverse);
    }

    /**
     * Camera of the projector, narrowed to the part of its image the output
     * fills: an output of another shape is shown with bars.
     */
    private aim(data: Scene3d, projector: StageProjector, ratio: number): void {
        const node = new THREE.Object3D();
        node.position.set(...data.projector.position);
        node.rotation.set(...data.projector.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
        projectorCamera(this.camera, node, projector);
        const image = imageAtOneMeter(projector);
        const native = aspectRatio(projector.aspect);
        const halfWidth = ratio < native ? image.halfHeight * ratio : image.halfWidth;
        const halfHeight = ratio < native ? image.halfHeight : image.halfWidth / ratio;
        const { near, far } = this.camera;
        this.camera.projectionMatrix.makePerspective((image.x - halfWidth) * near, (image.x + halfWidth) * near, (image.y + halfHeight) * near, (image.y - halfHeight) * near, near, far);
        this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    }
}
