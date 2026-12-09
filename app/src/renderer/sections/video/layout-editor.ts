/**
 * Layout editor of an output surface (23.8.3): the surface is drawn in its
 * proportions and the outputs placed in it are boxes, dragged to move them
 * and resized with the corner. They may overlap, leave parts uncovered and
 * go partly outside. Edges and middles are caught by the edges and middles of
 * the surface and of the other outputs; with the keyboard the arrows move the
 * chosen output by one centimetre, with Shift by ten. The change is saved
 * when the drag ends.
 */

import { Label, Panel, Stack, create, trackPointerDrag } from '../../../shared/framework/ts/index.js';
import { LENGTH_LIMITS, outputPixels, type VideoSurface } from '../../../shared/video/surface.js';
import type { VideoOutputConfig } from '../../../shared/video/video.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { canEdit } from '../../show/edit-access.js';
import { engine } from '../../transport/engine.js';

/** Distance within which an edge or a middle is caught, in parts of the surface width */
const REACH = 0.012;
/** Space left around the surface to see outputs going outside, in parts of its size */
const MARGIN = 0.15;

interface Area {
    x: number;
    y: number;
    width: number;
    height: number;
}

const round = (value: number): number => Math.round(value * 10) / 10;
const limited = (value: number, { min, max }: { min: number; max: number }): number => round(Math.max(min, Math.min(max, value)));

/** The shift that brings one of the points close to one of the targets, 0 for none */
function pull(points: readonly number[], targets: readonly number[], reach: number): number {
    let best = 0;
    let distance = reach;
    for (const point of points) {
        for (const target of targets) {
            if (Math.abs(target - point) < distance) {
                distance = Math.abs(target - point);
                best = target - point;
            }
        }
    }
    return best;
}

export class LayoutEditor extends Panel {
    private readonly stage: HTMLDivElement;
    private readonly frame: HTMLDivElement;
    private readonly info = new Label({ text: '', size: 'small', tone: 'secondary' });
    private boxes = new Map<string, HTMLDivElement>();
    private surface: VideoSurface | null = null;
    private outputs: VideoOutputConfig[] = [];
    private chosen: string | null = null;
    private selectListener: (id: string) => void = () => undefined;
    /** While an output is dragged the engine does not redraw the boxes */
    private dragging = false;

    constructor() {
        super({ title: t('video.layout'), classes: ['layout-editor'] });
        this.frame = create('div', { classes: ['layout-editor__surface'] });
        this.stage = create('div', { classes: ['layout-editor__stage'], children: [this.frame] });
        const content = new Stack({ gap: 8, children: [this.info, new Label({ text: t('video.layoutHint'), size: 'small', tone: 'secondary' })] });
        content.element.prepend(this.stage);
        this.append(content);
    }

    /** Called when an output is chosen by pressing it */
    onSelect(listener: (id: string) => void): void {
        this.selectListener = listener;
    }

    /**
     * Draws the surface and the outputs in it; nothing while one is dragged.
     * @param surface - null hides the editor
     */
    show(surface: VideoSurface | null, outputs: readonly VideoOutputConfig[], chosen: string | null): void {
        // A simple surface is all one output: nothing to place
        this.element.hidden = surface === null || surface.simple !== undefined;
        if (this.dragging) {
            return;
        }
        this.surface = surface;
        this.outputs = outputs.filter((output) => output.surface === surface?.id);
        this.chosen = chosen;
        this.build();
    }

    private build(): void {
        const surface = this.surface;
        this.boxes.forEach((box) => box.remove());
        this.boxes = new Map();
        if (surface === null) {
            return;
        }
        // The surface in its proportions, with room around it
        this.stage.style.setProperty('--surface-number', String(surface.width / surface.height));
        this.stage.style.setProperty('--surface-margin', `${MARGIN * 100}%`);
        for (const output of this.outputs) {
            const box = this.box(output);
            this.boxes.set(output.id, box);
            this.frame.append(box);
        }
        this.describe();
    }

    private describe(): void {
        const output = this.outputs.find((item) => item.id === this.chosen);
        const area = output?.area;
        this.info.element.textContent = output === undefined || area === undefined
            ? t('video.layoutNone')
            : t('video.layoutInfo', { name: output.name, x: round(area.x), y: round(area.y), width: round(area.width), height: round(area.height), pixelsWide: outputPixels(output).width, pixelsHigh: outputPixels(output).height });
    }

    private place(box: HTMLElement, area: Area): void {
        const surface = this.surface;
        if (surface === null) {
            return;
        }
        box.style.left = `${area.x / surface.width * 100}%`;
        box.style.top = `${area.y / surface.height * 100}%`;
        box.style.width = `${area.width / surface.width * 100}%`;
        box.style.height = `${area.height / surface.height * 100}%`;
    }

    private box(output: VideoOutputConfig): HTMLDivElement {
        const move = create('button', { classes: ['layout-editor__move'], attributes: { type: 'button', 'aria-label': output.name } });
        const size = create('button', { classes: ['layout-editor__size'], attributes: { type: 'button', 'aria-label': t('video.sizeHandle') } });
        const label = create('span', { classes: ['layout-editor__name'], text: output.name });
        const box = create('div', {
            classes: ['layout-editor__output', `layout-editor__output--${output.kind}`, ...(output.id === this.chosen ? ['layout-editor__output--chosen'] : [])],
            children: [move, label, size]
        });
        this.place(box, output.area);
        move.addEventListener('pointerdown', (event) => this.drag(output, box, move, event, (start, dx, dy) => this.moved(output, start, dx, dy)));
        size.addEventListener('pointerdown', (event) => this.drag(output, box, size, event, (start, dx, dy) => this.resized(output, start, dx, dy)));
        move.addEventListener('keydown', (event) => {
            const step = event.shiftKey ? 10 : 1;
            const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
            const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
            if ((dx !== 0 || dy !== 0) && canEdit('video')) {
                event.preventDefault();
                const area = { ...output.area, x: limited(output.area.x + dx, LENGTH_LIMITS.position), y: limited(output.area.y + dy, LENGTH_LIMITS.position) };
                output.area = area;
                this.place(box, area);
                this.describe();
                this.save(output, area);
            }
        });
        return box;
    }

    /** Edges and middle of the surface and of the other outputs, across and down */
    private targets(except: string): { across: number[]; down: number[] } {
        const surface = this.surface as VideoSurface;
        const across = [0, surface.width / 2, surface.width];
        const down = [0, surface.height / 2, surface.height];
        for (const other of this.outputs.filter((item) => item.id !== except)) {
            const { x, y, width, height } = other.area;
            across.push(x, x + width / 2, x + width);
            down.push(y, y + height / 2, y + height);
        }
        return { across, down };
    }

    private moved(output: VideoOutputConfig, start: Area, dx: number, dy: number): Area {
        const surface = this.surface as VideoSurface;
        const { across, down } = this.targets(output.id);
        const x = start.x + dx;
        const y = start.y + dy;
        const caughtX = pull([x, x + start.width / 2, x + start.width], across, REACH * surface.width);
        const caughtY = pull([y, y + start.height / 2, y + start.height], down, REACH * surface.width);
        return {
            ...start,
            x: limited(x + caughtX, LENGTH_LIMITS.position),
            y: limited(y + caughtY, LENGTH_LIMITS.position)
        };
    }

    /** The bottom right corner follows the pointer, the top left one stays */
    private resized(output: VideoOutputConfig, start: Area, dx: number, dy: number): Area {
        const surface = this.surface as VideoSurface;
        const { across, down } = this.targets(output.id);
        const right = start.x + start.width + dx;
        const bottom = start.y + start.height + dy;
        const caughtX = pull([right], across, REACH * surface.width);
        const caughtY = pull([bottom], down, REACH * surface.width);
        return {
            ...start,
            width: limited(right + caughtX - start.x, LENGTH_LIMITS.size),
            height: limited(bottom + caughtY - start.y, LENGTH_LIMITS.size)
        };
    }

    /** @param change - New area from the one at the start and the movement, in centimetres */
    private drag(output: VideoOutputConfig, box: HTMLElement, handle: HTMLElement, event: PointerEvent, change: (start: Area, dx: number, dy: number) => Area): void {
        if (event.button !== 0 || this.surface === null) {
            return;
        }
        if (!canEdit('video')) {
            this.select(output.id);
            return;
        }
        // Choosing the output redraws the section: not the boxes under the pointer
        this.dragging = true;
        this.select(output.id);
        event.preventDefault();
        handle.focus({ preventScroll: true });
        const start = { ...output.area };
        const frame = this.frame.getBoundingClientRect();
        const scale = this.surface.width / frame.width;
        trackPointerDrag(handle, event, {
            move: (move) => {
                output.area = change(start, (move.clientX - event.clientX) * scale, (move.clientY - event.clientY) * scale);
                this.place(box, output.area);
                this.describe();
            },
            end: () => {
                this.dragging = false;
                this.save(output, output.area);
            }
        });
    }

    private select(id: string): void {
        this.chosen = id;
        this.boxes.forEach((box, key) => box.classList.toggle('layout-editor__output--chosen', key === id));
        this.describe();
        this.selectListener(id);
    }

    private save(output: VideoOutputConfig, area: Area): void {
        void engine().request('video.updateOutput', { id: output.id, area }).catch(showError);
    }
}
