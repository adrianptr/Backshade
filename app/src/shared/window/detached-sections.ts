/**
 * Working sections that can leave the main window and live in windows of
 * their own, and what the computer remembers of those windows.
 */

/** Sections that can be detached: those of the status bar */
export const DETACHABLE_SECTIONS = ['console', 'virtualConsole', 'timeline', 'patch', 'matrices', 'audio', 'video', 'gobo', 'redundancy', 'output', 'media'] as const;

export type DetachableSection = typeof DETACHABLE_SECTIONS[number];

/** Query parameter of the page of a detached window */
export const SECTION_PARAMETER = 'section';

/** Place of a detached window, remembered by the computer */
export interface DetachedWindow {
    x: number;
    y: number;
    width: number;
    height: number;
    fullScreen: boolean;
}

export function isDetachableSection(value: unknown): value is DetachableSection {
    return typeof value === 'string' && (DETACHABLE_SECTIONS as readonly string[]).includes(value);
}

/** A remembered window read from a file, or null when not valid */
export function normalizeDetachedWindow(value: unknown): DetachedWindow | null {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    const numbers = [input.x, input.y, input.width, input.height];
    if (!numbers.every((item) => Number.isInteger(item)) || (input.width as number) < 1 || (input.height as number) < 1) {
        return null;
    }
    return { x: input.x as number, y: input.y as number, width: input.width as number, height: input.height as number, fullScreen: input.fullScreen === true };
}
