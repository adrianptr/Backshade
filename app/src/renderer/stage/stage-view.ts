/**
 * 3D view of the stage: floor with its grid (squares of 20 cm, stronger
 * lines every meter), lights, camera with the front, top, side and free
 * views. The middle button of the mouse orbits (with Shift it pans), the
 * wheel zooms towards the pointer and a double press of the middle button
 * centres the view there; the left button selects, or orbits, pans or zooms
 * with the tool chosen. One finger orbits, two pan and zoom. It draws only
 * when something changes.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Component, create } from '../../framework/ts/index.js';
import { STAGE_GRID } from '../../shared/stage/stage.js';

/** Camera view */
export type StageCamera = 'front' | 'top' | 'side' | 'free';
export const STAGE_CAMERAS: readonly StageCamera[] = ['front', 'top', 'side', 'free'];

/** What the left button of the mouse does */
export type ViewTool = 'select' | 'orbit' | 'pan' | 'zoom';
export const VIEW_TOOLS: readonly ViewTool[] = ['select', 'orbit', 'pan', 'zoom'];

/** Longest time between the two presses of a double press, in milliseconds */
const DOUBLE_PRESS = 400;

/** Side of the floor grid, in meters */
const FLOOR = 20;

// Direction from the centre towards the camera of each view
const DIRECTIONS: Readonly<Record<StageCamera, [number, number, number]>> = {
    front: [0, 0.12, 1],
    top: [0, 1, 0.001],
    side: [1, 0.12, 0],
    free: [0.45, 0.5, 1]
};

export class StageView extends Component<HTMLDivElement> {
    readonly scene = new THREE.Scene();
    readonly camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);
    readonly orbit: OrbitControls;
    private readonly renderer: THREE.WebGLRenderer;
    private frame = 0;
    private readonly house: Array<{ light: THREE.Light; full: number; dim: number }>;
    private readonly grids: THREE.GridHelper[];
    private readonly floor: THREE.Mesh;

    constructor() {
        super(create('div', { classes: ['stage-view'] }));
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.element.append(this.renderer.domElement);

        this.scene.background = new THREE.Color(0x16171a);
        const sun = new THREE.DirectionalLight(0xffffff, 2);
        sun.position.set(4, 8, 6);
        // A second, weaker light from behind separates the shapes from the background
        const back = new THREE.DirectionalLight(0xffffff, 0.8);
        back.position.set(-6, 4, -5);
        const squares = new THREE.GridHelper(FLOOR, Math.round(FLOOR / STAGE_GRID), 0x24252a, 0x24252a);
        const meters = new THREE.GridHelper(FLOOR, FLOOR, 0x5a5d66, 0x3a3c43);
        meters.position.y = 0.001;
        const sky = new THREE.HemisphereLight(0xdfe3ea, 0x1b1c20, 1.8);
        // Surface that takes the light of the fixtures in the live view
        this.floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR * 2, FLOOR * 2), new THREE.MeshStandardMaterial({ color: 0x55565c, roughness: 0.95 }));
        this.floor.rotation.x = -Math.PI / 2;
        this.floor.position.y = -0.002;
        this.floor.visible = false;
        this.house = [{ light: sky, full: 1.8, dim: 0.14 }, { light: sun, full: 2, dim: 0.08 }, { light: back, full: 0.8, dim: 0.05 }];
        this.grids = [squares, meters];
        this.scene.add(sky, sun, back, squares, meters, this.floor);

        this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
        this.orbit.addEventListener('change', () => this.draw());
        // The middle button orbits; with Shift the controls pan instead
        this.orbit.zoomToCursor = true;
        this.setTool('select');
        let middle = 0;
        this.listen(this.renderer.domElement, 'pointerdown', (event) => {
            if (event.button === 1) {
                // The browser would start its own scrolling
                event.preventDefault();
                if (event.timeStamp - middle < DOUBLE_PRESS) {
                    this.centreOn(event);
                }
                middle = event.timeStamp;
            }
        });

        const observer = new ResizeObserver(() => this.resize());
        observer.observe(this.element);
        this.track(() => {
            observer.disconnect();
            cancelAnimationFrame(this.frame);
            this.orbit.dispose();
            this.renderer.dispose();
        });
    }

    setTool(tool: ViewTool): void {
        const left = { select: null, orbit: THREE.MOUSE.ROTATE, pan: THREE.MOUSE.PAN, zoom: THREE.MOUSE.DOLLY }[tool];
        this.orbit.mouseButtons = { LEFT: left, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: null };
        this.renderer.domElement.dataset.tool = tool;
    }

    /** Frames the whole content, keeping the direction the camera looks from */
    frameContent(content: THREE.Object3D): void {
        const direction = this.camera.position.clone().sub(this.orbit.target).normalize();
        const { centre, distance } = this.framing(content);
        this.camera.position.copy(centre).addScaledVector(direction, distance);
        this.orbit.target.copy(centre);
        this.orbit.update();
        this.draw();
    }

    /** Surface that receives mouse and touch */
    get surface(): HTMLCanvasElement {
        return this.renderer.domElement;
    }

    /** Point the camera looks at, on the floor */
    get centre(): { x: number; z: number } {
        return this.orbit.target;
    }

    /** Full work light with the grid, or a dark venue for the live view */
    setHouseLights(on: boolean): void {
        for (const { light, full, dim } of this.house) {
            light.intensity = on ? full : dim;
        }
        this.grids.forEach((grid) => {
            grid.visible = on;
        });
        this.floor.visible = !on;
        (this.scene.background as THREE.Color).set(on ? 0x16171a : 0x050506);
        this.draw();
    }

    /** Lets the lights that cast shadows draw them on and from every object */
    setShadows(on: boolean): void {
        const changed = this.renderer.shadowMap.enabled !== on;
        this.renderer.shadowMap.enabled = on;
        this.scene.traverse((object) => {
            if (object instanceof THREE.Mesh && !(object.material instanceof THREE.ShaderMaterial)) {
                const shadowChanged = object.receiveShadow !== on;
                object.castShadow = on && object !== this.floor;
                object.receiveShadow = on;
                if (changed || shadowChanged) {
                    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
                        (material as THREE.Material).needsUpdate = true;
                    }
                }
            }
        });
        this.draw();
    }

    /** Draws the depth of some objects as a camera sees them, for the shadows of the projectors */
    drawDepth(target: THREE.WebGLRenderTarget, content: THREE.Object3D, camera: THREE.Camera): void {
        const shadows = this.renderer.shadowMap.autoUpdate;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.setRenderTarget(target);
        this.renderer.clear();
        this.renderer.render(content, camera);
        this.renderer.setRenderTarget(null);
        this.renderer.shadowMap.autoUpdate = shadows;
    }

    /** Pixels drawn for each pixel of the screen, up to the density of the screen */
    setPixelRatio(limit: number): void {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, limit));
        this.resize();
    }

    /** Moves the camera to a view of the whole content */
    setCamera(view: StageCamera, content: THREE.Object3D): void {
        const { centre, distance } = this.framing(content);
        this.camera.position.copy(centre).add(new THREE.Vector3(...DIRECTIONS[view]).normalize().multiplyScalar(distance));
        this.orbit.target.copy(centre);
        this.orbit.update();
        this.draw();
    }

    private framing(content: THREE.Object3D): { centre: THREE.Vector3; distance: number } {
        const box = new THREE.Box3().setFromObject(content);
        const centre = box.isEmpty() ? new THREE.Vector3(0, 1, 0) : box.getCenter(new THREE.Vector3());
        const radius = box.isEmpty() ? 4 : Math.max(2, box.getSize(new THREE.Vector3()).length() / 2);
        return { centre, distance: radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov) / 2) };
    }

    /** Looks at the point of the floor or of an object under the pointer */
    private centreOn(event: PointerEvent): void {
        const area = this.renderer.domElement.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2((event.clientX - area.left) / area.width * 2 - 1, 1 - (event.clientY - area.top) / area.height * 2), this.camera);
        const objects = this.scene.children.filter((child) => child.type === 'Group');
        const point = ray.intersectObjects(objects, true)[0]?.point ?? ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
        if (point !== null) {
            this.camera.position.add(point.clone().sub(this.orbit.target));
            this.orbit.target.copy(point);
            this.orbit.update();
            this.draw();
        }
    }

    draw(): void {
        if (this.frame === 0) {
            this.frame = requestAnimationFrame(() => {
                this.frame = 0;
                this.renderer.render(this.scene, this.camera);
            });
        }
    }

    private resize(): void {
        const { clientWidth: width, clientHeight: height } = this.element;
        if (width === 0 || height === 0) {
            return;
        }
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.draw();
    }
}
