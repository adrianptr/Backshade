/**
 * redundancy.* methods of a redundancy (26.1): the client it follows, the
 * clients on the network, association with a PIN.
 */

import type { DiscoveredInstance } from '../../shared/remote/instance';
import type { EngineParts } from '../engine/engine';
import type { StandbyEngine } from '../redundancy/standby-engine';
import { RedundancyManager } from '../redundancy/redundancy-manager';
import { ReturnWatcher } from '../redundancy/return-watcher';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { requireNumber, requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';

/**
 * Registers the methods of the service.
 * @param search - Looks for the instances on the network
 * @param instanceName - Name of this computer on the network
 */
export function registerRedundancyService(router: RequestRouter, bus: EventBus, session: ShowSession, search: () => Promise<DiscoveredInstance[]>, instanceName: () => string): { stop: () => void; standby: StandbyEngine; onTakeover: (handover: (engine: EngineParts) => void) => void } {
    const manager = new RedundancyManager(session, bus, search, instanceName);
    const returning = new ReturnWatcher(session, search);
    router.register('redundancy.getState', () => manager.state());
    router.register('redundancy.search', async () => {
        await manager.look();
        return manager.state();
    });
    router.register('redundancy.associate', async (params) => {
        const input = requireObject(params);
        const port = requireNumber(input, 'port');
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new EngineError('invalid-params', 'Invalid port');
        }
        await manager.associate(requireString(input, 'address'), port, requireString(input, 'name'), requireString(input, 'pin'));
        return manager.state();
    });
    router.register('redundancy.dissociate', () => {
        manager.dissociate();
        return manager.state();
    });
    router.register('redundancy.becomeClient', () => {
        manager.becomeClient();
        return manager.state();
    });
    return {
        stop: () => {
            returning.stop();
            manager.stop();
        },
        standby: manager.standby,
        onTakeover: (handover) => {
            manager.handover = handover;
        }
    };
}
