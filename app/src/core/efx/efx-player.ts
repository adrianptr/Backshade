/**
 * Player of the movement effects (Phase 17): while an EFX is on, every few
 * milliseconds it writes the pan and the tilt (16-bit where the fixture has
 * the low byte) of the fixtures it moves into a source of its own of the
 * DMX mixer. Pan and tilt are merged last-written-wins, so a running EFX
 * holds them; when it stops, the fixtures go back to the position the other
 * sources give. Its size grows when it starts and shrinks when it stops, so
 * nothing jumps; an EFX centred on the current position starts from where
 * the fixtures are.
 */

import { attributeLevels, attributeValue, type AttributeChannel, type AttributeLayout } from '../../shared/console/fixture-attributes';
import type { SharedTempo } from '../../shared/console/memories';
import type { CustomShape, Efx, EfxState, ShowEfx } from '../../shared/efx/efx';
import type { PatchedFixture, ShowPatch } from '../../shared/patch/patch';
import type { DmxMixer } from '../output/dmx-mixer';
import type { UniverseMapLookup } from '../console/preset-desk';
import { cyclesRun, efxOffset, pathPosition } from '../../shared/efx/efx-math';

/** Prefix of the sources of the mixer written by the EFX */
export const EFX_SOURCE_PREFIX = 'efx:';

/** Time between two steps, in milliseconds */
const STEP_MS = 25;

export interface EfxPlayerContext {
    mixer: DmxMixer;
    mapOf: UniverseMapLookup;
    /** The EFX of the open show, null when no show is open */
    efx: () => ShowEfx | null;
    patch: () => ShowPatch | null;
    /** Channels of a patched fixture, null when its definition is missing */
    layoutOf: (fixture: PatchedFixture) => AttributeLayout | null;
    onState: (state: EfxState) => void;
    /** Current time in milliseconds */
    now?: () => number;
}

/** A fixture an EFX moves, with its channels */
interface Moved {
    fixture: PatchedFixture;
    pan: AttributeChannel | null;
    tilt: AttributeChannel | null;
    /** Where it pointed when the EFX started, 0 to 1 */
    from: { pan: number; tilt: number };
}

interface Running {
    efx: Efx;
    began: number;
    /** Told to stop: the size shrinks to nothing and it is dropped */
    leaving: boolean;
    /** Fraction of its size it has now, 0 to 1 */
    size: number;
    /** When the size was last moved */
    sized: number;
    moved: Moved[];
}

export class EfxPlayer {
    private readonly context: EfxPlayerContext;
    private readonly now: () => number;
    private readonly running: Running[] = [];
    private timer: NodeJS.Timeout | null = null;
    private tempoSource: (() => SharedTempo | null) | null = null;

    constructor(context: EfxPlayerContext) {
        this.context = context;
        this.now = context.now ?? (() => performance.now());
    }

    /** Where the shared tempo comes from: the timeline playing */
    setTempoSource(source: () => SharedTempo | null): void {
        this.tempoSource = source;
    }

    state(): EfxState {
        return { active: this.running.filter((item) => !item.leaving).map((item) => ({ id: item.efx.id })) };
    }

    /** Turns an EFX on, or off with its fade out */
    setActive(id: string, on: boolean): void {
        const existing = this.running.find((item) => item.efx.id === id);
        if (on) {
            if (existing !== undefined && !existing.leaving) {
                return;
            }
            const efx = this.context.efx()?.efx.find((item) => item.id === id);
            if (efx === undefined) {
                return;
            }
            if (existing !== undefined) {
                // It was on its way out: it grows again from there
                existing.leaving = false;
                existing.efx = efx;
            } else {
                const began = this.now();
                this.running.push({ efx, began, leaving: false, size: efx.fadeIn <= 0 ? 1 : 0, sized: began, moved: this.movedBy(efx) });
            }
        } else if (existing !== undefined && !existing.leaving) {
            if (existing.efx.fadeOut <= 0) {
                this.drop(existing);
            } else {
                existing.leaving = true;
            }
        }
        this.follow();
        this.announce();
    }

    /** Identifiers of the EFX on, for the picture of the running show */
    snapshot(): string[] {
        return this.state().active.map((item) => item.id);
    }

    /**
     * Takes the EFX of another machine as they are: the ones on start at full size, the others stop.
     * The path begins again from its start (the picture carries no phase).
     */
    restore(ids: readonly string[]): void {
        for (const item of [...this.running]) {
            if (!ids.includes(item.efx.id)) {
                this.drop(item);
            }
        }
        for (const id of ids) {
            const efx = this.context.efx()?.efx.find((entry) => entry.id === id);
            if (efx !== undefined && !this.running.some((item) => item.efx.id === id)) {
                const began = this.now();
                this.running.push({ efx, began, leaving: false, size: 1, sized: began, moved: this.movedBy(efx) });
            }
        }
        this.follow();
        this.announce();
    }

    /** Stops every EFX at once (the show closes or changes) */
    stopAll(): void {
        [...this.running].forEach((item) => this.drop(item));
        this.follow();
        this.announce();
    }

    /** The EFX of the show changed: the ones running that are gone stop, the others take the new parameters */
    efxChanged(): void {
        const known = this.context.efx()?.efx ?? [];
        for (const item of [...this.running]) {
            const efx = known.find((entry) => entry.id === item.efx.id);
            if (efx === undefined) {
                this.drop(item);
            } else {
                item.efx = efx;
                item.moved = this.movedBy(efx, item.moved);
            }
        }
        this.follow();
        this.announce();
    }

    private announce(): void {
        this.context.onState(this.state());
    }

    private drop(item: Running): void {
        this.running.splice(this.running.indexOf(item), 1);
        this.context.mixer.clearSource(EFX_SOURCE_PREFIX + item.efx.id);
    }

    private follow(): void {
        if (this.running.length > 0 && this.timer === null) {
            this.timer = setInterval(() => this.step(), STEP_MS);
            this.timer.unref();
        } else if (this.running.length === 0 && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    /** Fixtures an EFX moves: the groups first, then the fixtures, each once, and only the ones that have pan or tilt */
    private movedBy(efx: Efx, before: readonly Moved[] = []): Moved[] {
        const patch = this.context.patch();
        if (patch === null) {
            return [];
        }
        const ids: string[] = [];
        for (const group of efx.groups) {
            ids.push(...(patch.groups.find((item) => item.id === group)?.fixtures ?? []));
        }
        ids.push(...efx.fixtures);
        const result: Moved[] = [];
        for (const id of new Set(ids)) {
            const fixture = patch.fixtures.find((item) => item.id === id);
            const layout = fixture === undefined ? null : this.context.layoutOf(fixture);
            if (fixture === undefined || layout === null) {
                continue;
            }
            const pan = layout.channels.find((channel) => channel.attribute === 'pan') ?? null;
            const tilt = layout.channels.find((channel) => channel.attribute === 'tilt') ?? null;
            if (pan === null && tilt === null) {
                continue;
            }
            const known = before.find((item) => item.fixture.id === id);
            result.push({ fixture, pan, tilt, from: known?.from ?? this.positionOf(fixture, pan, tilt, EFX_SOURCE_PREFIX + efx.id) });
        }
        return result;
    }

    /** Pan and tilt of a fixture as the other sources give them, 0 to 1 */
    private positionOf(fixture: PatchedFixture, pan: AttributeChannel | null, tilt: AttributeChannel | null, exclude: string): { pan: number; tilt: number } {
        const levels = this.context.mixer.compose(fixture.universe, this.context.mapOf(fixture.universe), 1, exclude);
        return {
            pan: pan === null ? 0.5 : attributeValue(levels, fixture.address, pan),
            tilt: tilt === null ? 0.5 : attributeValue(levels, fixture.address, tilt)
        };
    }

    private step(): void {
        const now = this.now();
        const tempo = this.tempoSource?.() ?? null;
        const shapes = this.context.efx()?.shapes ?? [];
        for (const item of [...this.running]) {
            const { efx } = item;
            const grow = this.grow(item, now);
            if (item.leaving && grow <= 0) {
                this.drop(item);
                continue;
            }
            const custom: CustomShape | undefined = shapes.find((shape) => shape.id === efx.shape);
            const cycles = cyclesRun(efx, (now - item.began) / 1000, tempo);
            const output = new Map<number, Array<[number, number]>>();
            item.moved.forEach((moved, index) => {
                const phase = cycles + (efx.spread * index) / Math.max(1, item.moved.length);
                const { u } = pathPosition(efx, phase);
                const [x, y] = efxOffset(efx, custom, u, grow);
                const centre = efx.centre.mode === 'fixed' ? { pan: efx.centre.pan, tilt: efx.centre.tilt } : moved.from;
                const levels = output.get(moved.fixture.universe) ?? [];
                output.set(moved.fixture.universe, levels);
                if (moved.pan !== null) {
                    levels.push(...attributeLevels(moved.fixture.address, moved.pan, centre.pan + x));
                }
                if (moved.tilt !== null) {
                    levels.push(...attributeLevels(moved.fixture.address, moved.tilt, centre.tilt + y));
                }
            });
            this.context.mixer.replaceSource(EFX_SOURCE_PREFIX + efx.id, output);
        }
        this.follow();
    }

    /** Fraction of its size an EFX has now: it grows when it starts, shrinks when it stops, at the speed of its fades */
    private grow(item: Running, now: number): number {
        const { efx } = item;
        const seconds = item.leaving ? efx.fadeOut : efx.fadeIn;
        const moved = seconds <= 0 ? 1 : (now - item.sized) / (seconds * 1000);
        item.size = Math.max(0, Math.min(1, item.size + (item.leaving ? -moved : moved)));
        item.sized = now;
        return item.size;
    }
}
