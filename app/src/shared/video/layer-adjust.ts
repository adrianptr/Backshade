/**
 * Placing and adjusting of a layer of a video preset (decided by the human
 * on 2026-11-29): where its box is on the output, with its size and
 * rotation, the part of the source cut away, and the picture adjustments
 * with the chroma key. A layer without them fills the output as it is.
 */

/** Box of a layer, in parts of the output */
export interface LayerFrame {
    /** Centre */
    x: number;
    y: number;
    width: number;
    height: number;
    /** Degrees, clockwise */
    rotation: number;
}

export interface ChromaKey {
    /** Color taken away */
    color: string;
    /** How far from the color a pixel can be and still go, 0 to 1 */
    threshold: number;
    /** Width of the soft edge, 0 to 1 */
    smoothness: number;
}

export interface LayerAdjust {
    /** Parts of the source cut from each side */
    cropLeft: number;
    cropTop: number;
    cropRight: number;
    cropBottom: number;
    /** 1 leaves the picture as it is */
    brightness: number;
    contrast: number;
    saturation: number;
    key: ChromaKey | null;
}

export const FULL_FRAME: LayerFrame = { x: 0.5, y: 0.5, width: 1, height: 1, rotation: 0 };
export const NO_ADJUST: LayerAdjust = { cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0, brightness: 1, contrast: 1, saturation: 1, key: null };
export const DEFAULT_KEY: ChromaKey = { color: '#00ff00', threshold: 0.4, smoothness: 0.1 };

export const FRAME_LIMITS = { position: { min: -1, max: 2 }, size: { min: 0.02, max: 4 } } as const;
/** Most cut from a side, leaving something with the opposite one */
export const MAX_CROP = 0.95;
export const MAX_PICTURE_LEVEL = 2;

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
const clamp = (value: unknown, low: number, high: number, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(low, Math.min(high, value)) * 10000) / 10000 : fallback;

/** Reads a box; undefined when it is the whole output */
export function normalizeFrame(value: unknown): LayerFrame | undefined {
    const input = record(value);
    const { position, size } = FRAME_LIMITS;
    const frame: LayerFrame = {
        x: clamp(input.x, position.min, position.max, FULL_FRAME.x),
        y: clamp(input.y, position.min, position.max, FULL_FRAME.y),
        width: clamp(input.width, size.min, size.max, FULL_FRAME.width),
        height: clamp(input.height, size.min, size.max, FULL_FRAME.height),
        rotation: clamp(input.rotation, -180, 180, 0)
    };
    return JSON.stringify(frame) === JSON.stringify(FULL_FRAME) ? undefined : frame;
}

/** Reads the adjustments; undefined when they change nothing */
export function normalizeAdjust(value: unknown): LayerAdjust | undefined {
    const input = record(value);
    const cropLeft = clamp(input.cropLeft, 0, MAX_CROP, 0);
    const cropTop = clamp(input.cropTop, 0, MAX_CROP, 0);
    const key = typeof input.key === 'object' && input.key !== null ? record(input.key) : null;
    const adjust: LayerAdjust = {
        cropLeft,
        cropTop,
        cropRight: clamp(input.cropRight, 0, MAX_CROP - cropLeft, 0),
        cropBottom: clamp(input.cropBottom, 0, MAX_CROP - cropTop, 0),
        brightness: clamp(input.brightness, 0, MAX_PICTURE_LEVEL, 1),
        contrast: clamp(input.contrast, 0, MAX_PICTURE_LEVEL, 1),
        saturation: clamp(input.saturation, 0, MAX_PICTURE_LEVEL, 1),
        key: key === null ? null : {
            color: typeof key.color === 'string' && /^#[0-9a-f]{6}$/i.test(key.color) ? key.color.toLowerCase() : DEFAULT_KEY.color,
            threshold: clamp(key.threshold, 0, 1, DEFAULT_KEY.threshold),
            smoothness: clamp(key.smoothness, 0, 1, DEFAULT_KEY.smoothness)
        }
    };
    return JSON.stringify(adjust) === JSON.stringify(NO_ADJUST) ? undefined : adjust;
}

export interface Placed {
    /** Part of the source drawn, in its pixels */
    source: { x: number; y: number; width: number; height: number };
    /** Size drawn around the centre of the box, in pixels of the output */
    width: number;
    height: number;
}

/** Where a source of a size goes in a box of a size, as the fit of the layer asks */
export function placeSource(sourceWidth: number, sourceHeight: number, boxWidth: number, boxHeight: number, fit: 'fill' | 'fit' | 'stretch', adjust: LayerAdjust): Placed {
    const source = {
        x: sourceWidth * adjust.cropLeft,
        y: sourceHeight * adjust.cropTop,
        width: sourceWidth * (1 - adjust.cropLeft - adjust.cropRight),
        height: sourceHeight * (1 - adjust.cropTop - adjust.cropBottom)
    };
    if (fit === 'stretch') {
        return { source, width: boxWidth, height: boxHeight };
    }
    const scales = [boxWidth / source.width, boxHeight / source.height];
    if (fit === 'fit') {
        const scale = Math.min(...scales);
        return { source, width: source.width * scale, height: source.height * scale };
    }
    // Filling: the middle of the source, in the proportions of the box
    const scale = Math.max(...scales);
    const width = boxWidth / scale;
    const height = boxHeight / scale;
    return { source: { x: source.x + (source.width - width) / 2, y: source.y + (source.height - height) / 2, width, height }, width: boxWidth, height: boxHeight };
}
