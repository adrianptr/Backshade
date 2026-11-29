/**
 * Handles over the picture of a preset for the chosen layer: its box is
 * dragged to move it, the corner changes its size keeping the opposite one,
 * the knob above turns it. With the keyboard the arrows move it, with Shift
 * by larger steps.
 */

import { Component, create, trackPointerDrag } from '../../../shared/framework/ts/index.js';
import { FRAME_LIMITS, type LayerFrame } from '../../../shared/video/layer-adjust.js';
import { t } from '../../i18n/i18n.js';

/** Distance within which a moved box is caught by the middle and the edges, in parts of the output */
const REACH = 0.012;
/** Angles caught while turning, and how close */
const ANGLE_STEP = 45;
const ANGLE_REACH = 3;

const round = (value: number): number => Math.round(value * 10000) / 10000;
const within = (value: number, { min, max }: { min: number; max: number }): number => round(Math.max(min, Math.min(max, value)));

/** The middle, or the edge of a box of this size, close to the output's */
function caught(center: number, size: number): number {
    const target = [0.5, size / 2, 1 - size / 2].find((at) => Math.abs(at - center) < REACH);
    return target ?? center;
}

export class LayerHandles extends Component<HTMLDivElement> {
    private readonly box: HTMLDivElement;
    private frame: LayerFrame | null = null;
    private changed: (frame: LayerFrame) => void = () => undefined;

    constructor() {
        const handle = (kind: string, label: string): HTMLButtonElement =>
            create('button', { classes: [`layer-handles__${kind}`], attributes: { type: 'button', 'aria-label': label } });
        const size = handle('size', t('video.sizeHandle'));
        const turn = handle('turn', t('video.turnHandle'));
        const move = handle('move', t('video.moveHandle'));
        const box = create('div', { classes: ['layer-handles__box'], children: [move, turn, size] });
        super(create('div', { classes: ['layer-handles'], children: [box] }));
        this.box = box;
        this.listen(move, 'pointerdown', (event) => this.drag(move, event, (frame, dx, dy) => ({
            ...frame,
            x: within(caught(frame.x + dx, frame.width), FRAME_LIMITS.position),
            y: within(caught(frame.y + dy, frame.height), FRAME_LIMITS.position)
        })));
        this.listen(size, 'pointerdown', (event) => this.drag(size, event, (frame, dx, dy) => this.resized(frame, dx, dy)));
        this.listen(turn, 'pointerdown', (event) => this.drag(turn, event, (frame, dx, dy) => this.turned(frame, dx, dy)));
        this.listen(move, 'keydown', (event) => {
            const step = event.shiftKey ? 0.05 : 0.005;
            const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
            const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
            if (this.frame !== null && (dx !== 0 || dy !== 0)) {
                event.preventDefault();
                this.apply({ ...this.frame, x: within(this.frame.x + dx, FRAME_LIMITS.position), y: within(this.frame.y + dy, FRAME_LIMITS.position) });
            }
        });
    }

    onChange(listener: (frame: LayerFrame) => void): void {
        this.changed = listener;
    }

    /** Shows the box of a layer; null hides the handles */
    show(frame: LayerFrame | null): void {
        this.frame = frame;
        this.element.hidden = frame === null;
        if (frame !== null) {
            const style = this.box.style;
            style.left = `${(frame.x - frame.width / 2) * 100}%`;
            style.top = `${(frame.y - frame.height / 2) * 100}%`;
            style.width = `${frame.width * 100}%`;
            style.height = `${frame.height * 100}%`;
            style.transform = `rotate(${frame.rotation}deg)`;
        }
    }

    private apply(frame: LayerFrame): void {
        this.show(frame);
        this.changed(frame);
    }

    /** @param change - New box from the one at the start and the movement, in parts of the output */
    private drag(handle: HTMLElement, event: PointerEvent, change: (start: LayerFrame, dx: number, dy: number) => LayerFrame): void {
        const start = this.frame;
        if (event.button !== 0 || start === null) {
            return;
        }
        event.preventDefault();
        handle.focus({ preventScroll: true });
        const area = this.element.getBoundingClientRect();
        trackPointerDrag(handle, event, {
            move: (move) => this.apply(change(start, (move.clientX - event.clientX) / area.width, (move.clientY - event.clientY) / area.height))
        });
    }

    /** The bottom right corner follows the pointer, the top left one stays */
    private resized(frame: LayerFrame, dx: number, dy: number): LayerFrame {
        const { clientWidth: width, clientHeight: height } = this.element;
        const angle = frame.rotation * Math.PI / 180;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        // Movement seen along the sides of the box, in pixels
        const along = dx * width * cos + dy * height * sin;
        const across = -dx * width * sin + dy * height * cos;
        const next = {
            width: within(frame.width + along / width, FRAME_LIMITS.size),
            height: within(frame.height + across / height, FRAME_LIMITS.size)
        };
        // The centre moves by half of what was added, turned back
        const addedX = (next.width - frame.width) * width / 2;
        const addedY = (next.height - frame.height) * height / 2;
        return {
            ...frame,
            ...next,
            x: within(frame.x + (addedX * cos - addedY * sin) / width, FRAME_LIMITS.position),
            y: within(frame.y + (addedX * sin + addedY * cos) / height, FRAME_LIMITS.position)
        };
    }

    /** The knob above the box follows the pointer around the centre */
    private turned(frame: LayerFrame, dx: number, dy: number): LayerFrame {
        const { clientWidth: width, clientHeight: height } = this.element;
        const angle = frame.rotation * Math.PI / 180;
        const radius = frame.height * height / 2;
        const x = Math.sin(angle) * radius + dx * width;
        const y = -Math.cos(angle) * radius + dy * height;
        let rotation = Math.round(Math.atan2(x, -y) * 180 / Math.PI);
        const step = Math.round(rotation / ANGLE_STEP) * ANGLE_STEP;
        if (Math.abs(rotation - step) <= ANGLE_REACH) {
            rotation = step;
        }
        return { ...frame, rotation: rotation === -180 ? 180 : rotation };
    }
}
