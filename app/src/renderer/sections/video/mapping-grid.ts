/**
 * Grid of the mapping editor: its outline and inner points, drawn and moved
 * on the picture, with the controls of the point chosen. Vertices are added
 * after the chosen one, corners rounded, and inner points put where the
 * picture is pressed.
 */

import { Key, Label, NumberField, Stack } from '../../../shared/framework/ts/index.js';
import { gridWarp, type GridWarp } from '../../../shared/video/grid-warp.js';
import { CORNER_MARGIN, type MappingPoint } from '../../../shared/video/mapping.js';
import { flatGrid, MAX_INNER_POINTS, MAX_OUTLINE_POINTS, MIN_POINT_GAP, normalizeGrid, type ProjectorGrid } from '../../../shared/video/projector-grid.js';
import { t } from '../../i18n/i18n.js';
import type { StageOverlay } from './mapping-stage.js';

/** Pieces of each line drawn, and lines of each direction inside */
const STEPS = 64;
const LINES = 8;
/** Places of each side tried to find the place of the picture pressed */
const SEARCH = 48;

const limit = ([x, y]: MappingPoint): MappingPoint =>
    [x, y].map((value) => Math.round(Math.max(-CORNER_MARGIN, Math.min(1 + CORNER_MARGIN, value)) * 100000) / 100000) as MappingPoint;

/** Place of the picture that the grid takes closest to a point of the output */
function placeAt(warp: GridWarp, [x, y]: MappingPoint): MappingPoint {
    let best: MappingPoint = [0.5, 0.5];
    let distance = Infinity;
    for (let row = 1; row < SEARCH; row++) {
        for (let column = 1; column < SEARCH; column++) {
            const uv: MappingPoint = [column / SEARCH, row / SEARCH];
            const at = warp.at(...uv);
            const here = Math.hypot(at[0] - x, at[1] - y);
            if (here < distance) {
                best = uv;
                distance = here;
            }
        }
    }
    return best;
}

export class MappingGrid {
    readonly element = new Stack({ gap: 8 });
    private content = new Stack({ gap: 8 });
    /** Point chosen: of the outline first, then the inner ones */
    private selected = 0;
    /** The next press on the picture adds an inner point */
    private adding = false;
    private changed: () => void = () => undefined;

    constructor(public grid: ProjectorGrid) {
        this.element.append(this.content);
        this.render();
    }

    onChange(listener: () => void): void {
        this.changed = listener;
    }

    /** Points that dragged points of other shapes can catch */
    points(): MappingPoint[] {
        return [...this.grid.outline, ...this.grid.inner].map((point) => point.at);
    }

    overlay(): StageOverlay {
        const warp = gridWarp(this.grid);
        const steps = Array.from({ length: STEPS + 1 }, (_, index) => index / STEPS);
        const path = (points: MappingPoint[]): string => `M ${points.map((point) => point.join(' ')).join(' L ')}`;
        const outline = [...new Set([...steps.flatMap((s) => [s, 1 + s, 2 + s, 3 + s]), ...this.grid.outline.map((point) => point.p)])].sort((a, b) => a - b);
        const inside = Array.from({ length: LINES - 1 }, (_, index) => (index + 1) / LINES);
        const corners = this.grid.outline.map((point) => Number.isInteger(point.p));
        return {
            shapes: [{ id: 'grid', selected: true, path: `${path(outline.map((p) => warp.border(p)))} Z` }],
            grid: [
                ...inside.map((u) => path(steps.map((v) => warp.at(u, v)))),
                ...inside.map((v) => path(steps.map((u) => warp.at(u, v))))
            ],
            guides: [],
            handles: [
                ...this.grid.outline.map((point, index) => ({
                    point: point.at,
                    style: corners[index] ? 'corner' as const : 'point' as const,
                    chosen: index === this.selected,
                    ...(corners[index] ? { text: String(point.p + 1) } : {}),
                    label: corners[index] ? t('mapping.corner', { number: point.p + 1 }) : t('mapping.vertex', { number: index + 1 })
                })),
                ...this.grid.inner.map((point, index) => ({
                    point: point.at,
                    style: 'point' as const,
                    chosen: this.grid.outline.length + index === this.selected,
                    label: t('mapping.innerPoint', { number: index + 1 })
                }))
            ]
        };
    }

    /** A handle was pressed */
    press(index: number): void {
        if (index !== this.selected) {
            this.selected = index;
            this.render();
            this.changed();
        }
    }

    move(index: number, point: MappingPoint): void {
        const outlineCount = this.grid.outline.length;
        const at = limit(point);
        this.grid = {
            outline: this.grid.outline.map((item, place) => place === index ? { ...item, at } : item),
            inner: this.grid.inner.map((item, place) => outlineCount + place === index ? { ...item, at } : item)
        };
        this.changed();
    }

    /** The picture was pressed */
    pick(point: MappingPoint): void {
        if (!this.adding) {
            return;
        }
        this.adding = false;
        const uv = placeAt(gridWarp(this.grid), point).map((value) => Math.max(MIN_POINT_GAP, Math.min(1 - MIN_POINT_GAP, value))) as MappingPoint;
        // Where the picture already goes, so nothing moves until it is dragged
        const at = limit(gridWarp(this.grid).at(...uv));
        this.grid = normalizeGrid({ ...this.grid, inner: [...this.grid.inner, { uv, at }] });
        this.selected = this.grid.outline.length + this.grid.inner.length - 1;
        this.render();
        this.changed();
    }

    private apply(grid: ProjectorGrid, selected = this.selected): void {
        this.grid = grid;
        this.selected = Math.max(0, Math.min(grid.outline.length + grid.inner.length - 1, selected));
        this.adding = false;
        this.render();
        this.changed();
    }

    /** New vertex half way to the next one, where the outline already goes */
    private addVertex(): void {
        const { outline } = this.grid;
        const from = outline[this.selected].p;
        const to = this.selected === outline.length - 1 ? 4 : outline[this.selected + 1].p;
        const p = (from + to) / 2;
        const at = limit(gridWarp(this.grid).border(p));
        this.apply(normalizeGrid({ ...this.grid, outline: [...outline, { p, at, radius: 0 }] }), this.selected + 1);
    }

    private render(): void {
        this.content.destroy();
        this.content = new Stack({ gap: 8 });
        const { outline, inner } = this.grid;
        const vertex = outline[this.selected];
        const corner = vertex !== undefined && Number.isInteger(vertex.p);
        const title = vertex === undefined
            ? t('mapping.innerPoint', { number: this.selected - outline.length + 1 })
            : corner ? t('mapping.corner', { number: vertex.p + 1 }) : t('mapping.vertex', { number: this.selected + 1 });
        this.content.append(new Label({ text: title, size: 'small' }));

        if (vertex !== undefined) {
            const radius = new NumberField({ label: t('mapping.radius'), unit: '%', value: Math.round(vertex.radius * 100), min: 0, max: 100 });
            radius.onChange((value) => {
                this.grid = { ...this.grid, outline: this.grid.outline.map((item, index) => index === this.selected ? { ...item, radius: value / 100 } : item) };
                this.changed();
            });
            const add = new Key({ label: t('mapping.addVertex'), icon: 'plus' });
            const next = this.selected === outline.length - 1 ? 4 : outline[this.selected + 1].p;
            add.setDisabled(outline.length >= MAX_OUTLINE_POINTS || next - vertex.p < MIN_POINT_GAP * 2);
            add.onPress(() => this.addVertex());
            this.content.append(radius, add);
        }
        if (!corner) {
            const remove = new Key({ label: t(vertex === undefined ? 'mapping.removePoint' : 'mapping.removeVertex'), icon: 'trash-2' });
            // Of the grid as it is now: points may have moved since the key was made
            remove.onPress(() => this.apply({
                outline: this.grid.outline.filter((_, index) => index !== this.selected),
                inner: this.grid.inner.filter((_, index) => this.grid.outline.length + index !== this.selected)
            }, this.selected - 1));
            this.content.append(remove);
        }

        const addInner = new Key({ label: t('mapping.addInner'), icon: 'plus', state: this.adding ? 'active' : 'normal' });
        addInner.setDisabled(inner.length >= MAX_INNER_POINTS);
        addInner.onPress(() => {
            this.adding = !this.adding;
            this.render();
        });
        const reset = new Key({ label: t('mapping.resetGrid') });
        reset.onPress(() => this.apply(flatGrid(), 0));
        this.content.append(new Stack({ direction: 'row', gap: 8, wrap: true, children: [addInner, reset] }));
        if (this.adding) {
            this.content.append(new Label({ text: t('mapping.addInnerHint'), size: 'small', tone: 'secondary' }));
        }
        this.element.append(this.content);
    }
}
