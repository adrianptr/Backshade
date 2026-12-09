/**
 * direction.* methods of a Direction (25.2.2): the projects it directs, the
 * clients on the network, association and definitions read from files.
 */

import { normalizeDefinitions } from '../../shared/definitions/definitions';
import type { DiscoveredInstance } from '../../shared/remote/instance';
import { DIRECTED_METHODS, type DirectedCommand } from '../../shared/direction/direction';
import type { RemoteSink } from '../timeline/remote-clips';
import { sessionTime } from '../network/clock';
import { DirectedProjects } from '../direction/directed-projects';
import { pickedFile } from '../files/picked-paths';
import type { ShowSession } from '../shows/show-session';
import { readBsonFile } from '../storage/project-file';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { requireNumber, requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';

/**
 * Registers the methods of the service.
 * @param search - Looks for the instances on the network
 * @param instanceName - Name of this computer on the network
 */
export function registerDirectionService(router: RequestRouter, bus: EventBus, session: ShowSession, search: () => Promise<DiscoveredInstance[]>, instanceName: () => string): { stop: () => void; sink: RemoteSink; directing: () => boolean; pins: () => Record<string, string> } {
    const projects = new DirectedProjects(session, bus, search, instanceName);

    router.register('direction.getClients', () => projects.list());
    router.register('direction.getProjects', () => session.summary() !== null && session.covers('direction') ? session.direction() : { projects: [] });
    router.register('direction.search', async () => {
        await projects.look();
        return projects.list();
    });
    router.register('direction.associate', async (params) => {
        const input = requireObject(params);
        const port = requireNumber(input, 'port');
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new EngineError('invalid-params', 'Invalid port');
        }
        await projects.associate(requireString(input, 'address'), port, requireString(input, 'name'), requireString(input, 'pin'));
        return projects.list();
    });
    router.register('direction.dissociate', (params) => {
        projects.dissociate(requireString(requireObject(params), 'id'));
        return projects.list();
    });
    router.register('direction.remove', (params) => {
        projects.remove(requireString(requireObject(params), 'id'));
        return projects.list();
    });
    router.register('direction.importDefinitions', (params) => {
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
        projects.importDefinitions(definitions);
        return projects.list();
    });
    // Commands to a client: its own project, a method that plays the show; `delay` in milliseconds
    router.register('direction.send', (params) => {
        const input = requireObject(params);
        const method = requireString(input, 'method');
        if (!(DIRECTED_METHODS as readonly string[]).includes(method)) {
            throw new EngineError('invalid-params', 'Method not allowed on a client');
        }
        const delay = input.delay === undefined ? 0 : requireNumber(input, 'delay');
        const sent = projects.send(requireString(input, 'project'), delay > 0 ? sessionTime() + Math.min(delay, 60_000) : 0, [{ method, params: input.params } as DirectedCommand]);
        if (!sent) {
            throw new EngineError('client-not-linked', 'The client is not linked');
        }
        return undefined;
    });
    return {
        stop: () => projects.stop(),
        directing: () => projects.directing(),
        pins: () => projects.pins(),
        sink: { send: (project, at, commands) => projects.send(project, at, commands), cancel: (project) => projects.cancel(project) }
    };
}
