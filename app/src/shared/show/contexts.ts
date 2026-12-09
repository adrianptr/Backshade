/**
 * Contexts of a project (decided by the human on 2026-11-29): what the
 * computer does with it. They choose the sections shown and the outputs
 * that run; the data of a context taken away stays in the project. Lights,
 * Audio, Video, Gobo and Direction can be combined, Redundancy is chosen
 * alone.
 */

import type { OperatorSection } from './operators.js';

/** Contexts, in the order they are offered */
export const PROJECT_CONTEXTS = ['lights', 'audio', 'video', 'gobo', 'direction', 'redundancy'] as const;

export type ProjectContext = typeof PROJECT_CONTEXTS[number];

/** Contexts that already work: the others are shown but cannot be chosen yet */
export const AVAILABLE_CONTEXTS: readonly ProjectContext[] = ['lights', 'audio', 'video', 'gobo', 'direction', 'redundancy'];

/** Redundancy is chosen alone: with it every other context is dropped */
export function aloneContexts(contexts: readonly ProjectContext[]): ProjectContext[] {
    return contexts.includes('redundancy') ? ['redundancy'] : [...contexts];
}

/** Contexts of a project made before they existed */
export const DEFAULT_CONTEXTS: readonly ProjectContext[] = ['lights', 'audio', 'video'];

/** Contexts each section belongs to; a section without contexts is always shown */
const SECTION_CONTEXTS: Record<OperatorSection, readonly ProjectContext[]> = {
    console: ['lights'],
    patch: ['lights'],
    matrices: ['lights'],
    stage: ['lights'],
    audio: ['audio'],
    video: ['video'],
    gobo: ['gobo'],
    timeline: ['direction'],
    redundancy: ['redundancy'],
    // The hardware map of every context is here
    output: [],
    media: ['lights', 'audio', 'video', 'gobo'],
    virtualConsole: []
};

/** The section is part of a project with these contexts */
export function sectionInContexts(section: OperatorSection, contexts: readonly ProjectContext[]): boolean {
    const needed = SECTION_CONTEXTS[section];
    return needed.length === 0 || needed.some((context) => contexts.includes(context));
}

/** Contexts of a list, each once and in order; unknown ones are dropped */
export function listContexts(value: unknown): ProjectContext[] {
    return Array.isArray(value) ? PROJECT_CONTEXTS.filter((context) => value.includes(context)) : [];
}

/** Contexts read from a project file: a file without any takes the default ones */
export function normalizeContexts(value: unknown): ProjectContext[] {
    const contexts = listContexts(value);
    return contexts.length === 0 ? [...DEFAULT_CONTEXTS] : contexts;
}
