/**
 * Closed path on a square from -1 to 1 on both axes (across and up). It shows
 * a line and, when it has handles, lets the user shape the path: a press on
 * an empty place adds a point on the nearest side, points are dragged with
 * mouse, pen or finger, and a long press removes one. Marks show positions
 * (for example the heads moving along the path) and cannot be moved.
 */

import { Component } from '../core/component.js';
import { Emitter } from '../core/emitter.js';
import { create } from '../dom/create.js';
import type { Unsubscribe } from '../dom/events.js';
import { onLongPress } from '../dom/long-press.js';
import { trackPointerDrag } from './pointer-drag.js';

/** Point of the path: across and up, both from -1 to 1 */
export type PathEditorPoint = [number, number];

export interface PathEditorOptions {
    /** Name for assistive technologies, already translated */
    label: string;
    /** Most points that can be added */
    maxPoints?: number;
    /** Fewest points the path keeps */
    minPoints?: number;
}

const SVG = 'http://www.w3.org/2000/svg';
const SIZE = 100;
/** Distance, as a part of the half side of the area, within which a press takes a point */
const REACH = 0.16;

function node(name: string, classes: string): SVGElement {
    const element = document.createElementNS(SVG, name);
    element.setAttribute('class', classes);
    return element;
}

const toX = (x: number): number => ((x + 1) / 2) * SIZE;
const toY = (y: number): number => ((1 - y) / 2) * SIZE;

export class PathEditor extends Component<HTMLDivElement> {
    private readonly line = node('polyline', 'path-editor__line');
    private readonly dots = node('g', 'path-editor__points');
    private readonly marks = node('g', 'path-editor__marks');
    private readonly changes = new Emitter<PathEditorPoint[]>();
    private readonly max: number;
    private readonly min: number;
    private points: PathEditorPoint[] | null = null;

    constructor(options: PathEditorOptions) {
        super(create('div', { classes: ['path-editor'], attributes: { role: 'img', 'aria-label': options.label } }));
        this.max = options.maxPoints ?? 64;
        this.min = options.minPoints ?? 3;
        const svg = document.createElementNS(SVG, 'svg');
        svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
        const grid = node('path', 'path-editor__grid');
        grid.setAttribute('d', [25, 50, 75].map((at) => `M${at} 0V${SIZE}M0 ${at}H${SIZE}`).join(''));
        svg.append(grid, this.line, this.dots, this.marks);
        this.element.append(svg);

        this.listen(this.element, 'pointerdown', (event) => this.press(event));
        this.track(onLongPress(this.element, (event) => this.remove(event)));
        this.track(() => this.changes.clear());
    }

    /** Points of the path moved by the user */
    onChange(listener: (points: PathEditorPoint[]) => void): Unsubscribe {
        return this.changes.subscribe(listener);
    }

    /** Draws a closed line through the given points (the end joins the start) */
    setLine(line: ReadonlyArray<readonly [number, number]>): void {
        const points = line.length > 0 ? [...line, line[0]] : [];
        this.line.setAttribute('points', points.map(([x, y]) => `${toX(x)},${toY(y)}`).join(' '));
    }

    /** Positions drawn over the line, for example one for each head */
    setMarks(marks: ReadonlyArray<readonly [number, number]>): void {
        this.marks.replaceChildren(...marks.map(([x, y]) => this.dot('path-editor__mark', x, y)));
    }

    /** Makes the path editable through points, or not editable with null */
    setHandles(points: readonly PathEditorPoint[] | null): void {
        this.points = points === null ? null : points.map(([x, y]) => [x, y]);
        this.element.classList.toggle('path-editor--editable', points !== null);
        this.drawHandles();
    }

    private dot(classes: string, x: number, y: number): SVGElement {
        // A short line with round ends stays a circle when the area is stretched
        const dot = node('path', classes);
        dot.setAttribute('d', `M${toX(x)} ${toY(y)}h0.001`);
        return dot;
    }

    private drawHandles(): void {
        this.dots.replaceChildren(...(this.points ?? []).map(([x, y]) => this.dot('path-editor__point', x, y)));
    }

    private position(event: PointerEvent): PathEditorPoint {
        const area = (this.element.firstElementChild ?? this.element).getBoundingClientRect();
        const unit = (value: number): number => Math.round(Math.max(-1, Math.min(1, value)) * 100) / 100;
        return [unit(((event.clientX - area.left) / area.width) * 2 - 1), unit(1 - ((event.clientY - area.top) / area.height) * 2)];
    }

    private near([x, y]: PathEditorPoint): number {
        return (this.points ?? []).findIndex((point) => Math.hypot(point[0] - x, point[1] - y) < REACH);
    }

    /** Index where a new point goes: after the point that begins the nearest side */
    private sideAfter(at: PathEditorPoint, points: readonly PathEditorPoint[]): number {
        let best = points.length - 1;
        let bestDistance = Infinity;
        points.forEach(([x0, y0], index) => {
            const [x1, y1] = points[(index + 1) % points.length];
            const dx = x1 - x0;
            const dy = y1 - y0;
            const length = dx * dx + dy * dy;
            const along = length === 0 ? 0 : Math.max(0, Math.min(1, ((at[0] - x0) * dx + (at[1] - y0) * dy) / length));
            const distance = Math.hypot(at[0] - (x0 + along * dx), at[1] - (y0 + along * dy));
            if (distance < bestDistance) {
                bestDistance = distance;
                best = index;
            }
        });
        return best + 1;
    }

    private press(event: PointerEvent): void {
        const points = this.points;
        if (points === null || event.button !== 0) {
            return;
        }
        event.preventDefault();
        const at = this.position(event);
        let index = this.near(at);
        if (index < 0) {
            if (points.length >= this.max) {
                return;
            }
            index = points.length < 2 ? points.length : this.sideAfter(at, points);
            points.splice(index, 0, at);
            this.emit();
        }
        trackPointerDrag(this.element, event, {
            move: (moveEvent) => {
                points[index] = this.position(moveEvent);
                this.emit();
            }
        });
    }

    private remove(event: PointerEvent): void {
        const index = this.near(this.position(event));
        if (this.points !== null && index >= 0 && this.points.length > this.min) {
            this.points.splice(index, 1);
            this.emit();
        }
    }

    private emit(): void {
        this.drawHandles();
        this.changes.emit((this.points ?? []).map(([x, y]) => [x, y]));
    }
}
