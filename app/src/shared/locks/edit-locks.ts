/**
 * Edit locks: an object of the show opened in an editor belongs to that
 * editor until it closes. The others see it and play it, but cannot change
 * it. A lock covers the unit the engine saves as a whole (a scene, a cue, a
 * patched fixture, a whole timeline, the grid, the stage, a video output with
 * its mapping).
 */

import { fixtureId } from '../fixtures/fixture-id.js';
import type { OperatorSection } from '../show/operators.js';

/** Who holds a lock, as told to the others */
export interface EditLock {
    key: string;
    /** Name of the operator */
    operator: string;
    /** Name of the machine */
    machine: string;
    /** Held from a browser or a remote control of that machine */
    remote: boolean;
}

/** Answer to a request of a lock */
export type LockAnswer = { taken: true } | { taken: false; holder: EditLock };

/** A lock key: a kind, and the identifier of the object when there are several */
export const LOCK_KEY = /^[a-z]+(:[A-Za-z0-9._/-]{1,160})?$/;

/** Keys of the lockable objects */
export const lockKeys = {
    fixture: (id: string): string => `fixture:${id}`,
    definition: (id: string): string => `definition:${id}`,
    group: (id: string): string => `group:${id}`,
    matrix: (id: string): string => `matrix:${id}`,
    scene: (id: string): string => `scene:${id}`,
    chaser: (id: string): string => `chaser:${id}`,
    cue: (id: string): string => `cue:${id}`,
    audio: (id: string): string => `audio:${id}`,
    video: (id: string): string => `video:${id}`,
    universe: (number: number): string => `universe:${number}`,
    mixer: (id: string): string => `mixer:${id}`,
    timeline: (id: string): string => `timeline:${id}`,
    grid: (): string => 'grid',
    stage: (): string => 'stage'
};

/** Section whose editing a kind of lock needs */
const SECTION_OF: Readonly<Record<string, OperatorSection>> = {
    fixture: 'patch',
    definition: 'patch',
    group: 'patch',
    matrix: 'patch',
    scene: 'console',
    chaser: 'console',
    cue: 'console',
    audio: 'audio',
    video: 'video',
    universe: 'output',
    mixer: 'output',
    timeline: 'timeline',
    grid: 'virtualConsole',
    stage: 'stage'
};

/** The section of a lock key, null for an unknown kind */
export function lockSection(key: string): OperatorSection | null {
    return SECTION_OF[key.split(':')[0]] ?? null;
}

type Input = Record<string, unknown>;

const text = (value: unknown): string | null => typeof value === 'string' && value !== '' ? value : null;
const field = (input: Input, name: string): Input => (typeof input[name] === 'object' && input[name] !== null ? input[name] : {}) as Input;

/** Methods that change one object, named by its id in the parameters */
const BY_ID: Readonly<Record<string, (id: string) => string>> = {
    'patch.update': lockKeys.fixture,
    'patch.updateMatrix': lockKeys.matrix,
    'patch.saveGroup': lockKeys.group,
    'patch.deleteGroup': lockKeys.group,
    'fixtures.delete': lockKeys.definition,
    'memories.updateScene': lockKeys.scene,
    'memories.deleteScene': lockKeys.scene,
    'memories.saveChaser': lockKeys.chaser,
    'memories.deleteChaser': lockKeys.chaser,
    'cues.update': lockKeys.cue,
    'cues.move': lockKeys.cue,
    'cues.delete': lockKeys.cue,
    'audio.updateItem': lockKeys.audio,
    'audio.removeItem': lockKeys.audio,
    'audio.moveItem': lockKeys.audio,
    'video.updateOutput': lockKeys.video,
    'video.removeOutput': lockKeys.video,
    'video.setMapping': lockKeys.video,
    'video.savePreset': lockKeys.video,
    'video.deletePreset': lockKeys.video,
    'mixers.delete': lockKeys.mixer,
    'timeline.delete': lockKeys.timeline
};

/** Methods that change the whole stage */
const STAGE: ReadonlySet<string> = new Set(['stage.set', 'stage.importModel', 'stage.updateModel', 'stage.removeModel', 'stage.useLibraryModel', 'stage.removeLibraryModel']);

/**
 * Keys of the objects a request changes; empty when it changes none that can be locked.
 */
export function changedKeys(method: string, params: unknown): string[] {
    const input = (typeof params === 'object' && params !== null ? params : {}) as Input;
    const byId = BY_ID[method];
    if (byId !== undefined) {
        const id = text(input.id);
        return id === null ? [] : [byId(id)];
    }
    if (STAGE.has(method)) {
        return [lockKeys.stage()];
    }
    const one = (key: string | null): string[] => key === null ? [] : [key];
    switch (method) {
        case 'grid.set':
            return [lockKeys.grid()];
        case 'patch.remove':
            return Array.isArray(input.ids) ? input.ids.filter((id): id is string => text(id) !== null).map(lockKeys.fixture) : [];
        case 'fixtures.save': {
            const definition = field(input, 'definition');
            const manufacturer = text(definition.manufacturer);
            const model = text(definition.model);
            const id = text(input.previousId) ?? (manufacturer === null || model === null ? null : fixtureId(manufacturer, model));
            return one(id === null ? null : lockKeys.definition(id));
        }
        case 'mixers.save': {
            const id = text(field(input, 'mixer').id);
            return one(id === null ? null : lockKeys.mixer(id));
        }
        case 'timeline.save': {
            const id = text(field(input, 'timeline').id);
            return one(id === null ? null : lockKeys.timeline(id));
        }
        case 'output.updateUniverse':
        case 'output.resetUniverse':
            return Number.isInteger(input.universe) ? [lockKeys.universe(input.universe as number)] : [];
        default:
            return [];
    }
}
