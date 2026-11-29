/**
 * Mapping of a projector: its grid, its masks and its edge blending. It is
 * the calibration of the projector, not changed during the show.
 */

import { noBlend, normalizeBlend, type OutputBlend } from './blend.js';
import { normalizeMasks, type OutputMask } from './mask.js';
import { flatGrid, normalizeGrid, type ProjectorGrid } from './projector-grid.js';

export interface OutputMapping {
    grid: ProjectorGrid;
    masks: OutputMask[];
    blend: OutputBlend;
}

/** Only the mapping of something that has more, copied */
export function mappingOf({ grid, masks, blend }: OutputMapping): OutputMapping {
    return structuredClone({ grid, masks, blend });
}

/** Mapping that shows the picture as it is */
export function noMapping(): OutputMapping {
    return { grid: flatGrid(), masks: [], blend: noBlend() };
}

export function normalizeMapping(value: unknown): OutputMapping {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof OutputMapping, unknown>>;
    return { grid: normalizeGrid(input.grid), masks: normalizeMasks(input.masks), blend: normalizeBlend(input.blend) };
}
