/**
 * remote.* methods and the web server of the remote control: it starts with
 * the application, tells the addresses where it can be reached, and finds
 * the other instances of the network.
 */

import os from 'node:os';
import { DirectionLink } from '../direction/direction-link';
import { RedundancyLinks } from '../redundancy/redundancy-links';
import { Discovery } from '../network/discovery';
import { RemoteClients } from '../remote/remote-clients';
import type { DiscoveredInstance } from '../../shared/remote/instance';
import type { Uploads } from '../remote/uploads';
import { WebServer } from '../remote/web-server';
import { readSettings } from '../settings/app-settings';
import type { ShowSession } from '../shows/show-session';
import type { EventBus } from '../transport/event-bus';
import type { RequestRouter } from '../transport/request-router';

/** Addresses of this computer on its networks */
function localAddresses(): string[] {
    return Object.values(os.networkInterfaces())
        .flatMap((items) => items ?? [])
        .filter((item) => item.family === 'IPv4' && !item.internal)
        .map((item) => item.address);
}

/**
 * Registers the service and starts the web server.
 */
export function registerRemoteService(router: RequestRouter, bus: EventBus, session: ShowSession, uploads: Uploads): { stop: () => void; search: () => Promise<DiscoveredInstance[]>; setDirecting: (directing: () => boolean) => void; redundancies: RedundancyLinks } {
    const direction = new DirectionLink(session, bus, router);
    const redundancies = new RedundancyLinks(session, bus);
    const server = new WebServer(new RemoteClients(router, bus, () => session.summary() !== null), uploads, direction, redundancies);
    router.register('direction.getLink', () => direction.current());
    router.register('redundancy.getLinks', () => redundancies.list());
    // The windows of the computer always use it; remote clients ask their connection
    router.register('remote.claim', () => ({ granted: true }));
    router.register('remote.getInfo', () => ({
        port: server.port,
        addresses: server.port === null ? [] : localAddresses().map((address) => `http://${address}:${server.port}`)
    }));
    const discovery = new Discovery(() => readSettings().instanceName, () => server.port, () => {
        const show = session.summary();
        return show === null ? null : { id: show.id, name: show.name, contexts: [...show.contexts] };
    });
    router.register('remote.discover', () => discovery.search());
    server.start();
    discovery.start();
    return {
        search: () => discovery.search(),
        redundancies,
        setDirecting: (directing) => {
            discovery.directing = directing;
        },
        stop: () => {
            discovery.stop();
            direction.close();
            redundancies.close();
            server.stop();
        }
    };
}
