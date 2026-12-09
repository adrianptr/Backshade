/**
 * Definitions of the open project (25.1): built from the project when asked
 * and told when they may have changed, exported to a file for the Direction
 * and read from such a file.
 */

import { buildDefinitions, DEFINITIONS_EXTENSION, normalizeDefinitions } from '../../shared/definitions/definitions';
import { pickedFile, pickedTarget } from '../files/picked-paths';
import type { ShowSession } from '../shows/show-session';
import { readBsonFile, writeBsonFileAtomic } from '../storage/project-file';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';

/** Time a change waits for others before it is told, so that a drag is told once */
const TELL_DELAY_MS = 250;

/**
 * Registers the methods of the service.
 */
export function registerDefinitionsService(router: RequestRouter, bus: EventBus, session: ShowSession): void {
    let timer: NodeJS.Timeout | null = null;
    session.onContentChange((part) => {
        // What the definitions are made of
        if (!['patch', 'memories', 'audio', 'video', 'mixers', 'contexts', 'all'].includes(part)) {
            return;
        }
        if (timer !== null) {
            clearTimeout(timer);
        }
        timer = setTimeout(() => {
            timer = null;
            bus.emit('definitions.changed', {});
        }, TELL_DELAY_MS);
    });

    const current = (): ReturnType<typeof buildDefinitions> => {
        if (session.summary() === null) {
            throw new EngineError('no-show', 'No show open');
        }
        return buildDefinitions(session.snapshot().document);
    };

    router.register('definitions.get', () => current());

    router.register('definitions.export', (params) => {
        const target = pickedTarget(requireString(requireObject(params), 'file'), DEFINITIONS_EXTENSION, session);
        writeBsonFileAtomic(target, current());
        return target;
    });

    router.register('definitions.read', (params) => {
        const file = pickedFile(requireString(requireObject(params), 'file'), session);
        let data: unknown;
        try {
            data = readBsonFile(file);
        } catch {
            throw new EngineError('invalid-definitions', `Unreadable file of definitions: ${file}`);
        }
        const definitions = normalizeDefinitions(data);
        if (definitions === null) {
            throw new EngineError('invalid-definitions', `Not a file of definitions, or of a newer version: ${file}`);
        }
        return definitions;
    });
}
