/**
 * hardware.* methods: the hardware map of the open show on this computer.
 * The map returned has an entry for every logical output of the show, with
 * what applies now; saving it stores it on the computer only.
 */

import {
    destinationOf,
    emptyHardwareMap,
    normalizeHardwareMap,
    PLAYER_BUS_KEY,
    trackBusKey,
    type HardwareMap
} from '../../shared/hardware/hardware-map';
import { simplePixels } from '../../shared/video/surface';
import { matrixSegments } from '../../shared/patch/matrix';
import type { ShowSession } from '../shows/show-session';
import type { EventBus } from '../transport/event-bus';
import { requireObject } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';

/** Every logical output of the open show, with what applies on this computer */
export function currentHardwareMap(session: ShowSession): HardwareMap {
    const map = emptyHardwareMap();
    for (const output of session.video().outputs) {
        const { display, fullscreen, x, y, density } = output;
        map.video[output.id] = { display, fullscreen, x, y, density: { ...density } };
        const surface = session.video().surfaces.find((item) => item.id === output.surface);
        if (surface?.simple === 'screen') {
            map.video[output.id].size = simplePixels(surface);
        }
    }
    map.audio[PLAYER_BUS_KEY] = session.audio().device;
    for (const track of session.timelines().timelines.flatMap((timeline) => timeline.tracks)) {
        if (track.kind === 'audio') {
            map.audio[trackBusKey(track.id)] = track.device;
        }
    }
    const output = session.output();
    const places = session.hardwareMap().universes;
    const patch = session.patch();
    const universes = new Set([
        ...output.universes.map((item) => item.universe),
        ...patch.fixtures.map((item) => item.universe),
        ...patch.matrices.flatMap((matrix) => matrixSegments(matrix).map((segment) => segment.universe)),
        ...Object.keys(places).map(Number)
    ]);
    for (const universe of [...universes].sort((a, b) => a - b)) {
        const { portAddress, transport, targets } = destinationOf(output, places, universe);
        map.universes[String(universe)] = { portAddress, transport, targets: [...targets] };
    }
    for (const mixer of session.mixers().mixers) {
        const { host, port, midiDevice } = mixer;
        map.mixers[mixer.id] = { host, port, midiDevice };
    }
    return map;
}

/** The show has hardware this computer was never told about */
function needsMap(session: ShowSession): boolean {
    if (session.summary() === null || session.hasHardwareMap) {
        return false;
    }
    const map = currentHardwareMap(session);
    const contexts = session.summary()?.contexts ?? [];
    // Only what the contexts of the project drive: the player alone counts with audio
    return ((contexts.includes('video') || contexts.includes('gobo')) && Object.keys(map.video).length > 0)
        || (contexts.includes('audio') && (Object.keys(map.mixers).length > 0 || session.audio().items.length > 0 || Object.keys(map.audio).length > 1))
        || (contexts.includes('lights') && Object.keys(map.universes).length > 0);
}

/**
 * Registers the methods of the service.
 */
export function registerHardwareService(router: RequestRouter, bus: EventBus, session: ShowSession): void {
    const changed = (): void => bus.emit('hardware.changed', {});
    session.onContentChange((part) => {
        if (part === 'all') {
            changed();
        }
    });

    router.register('hardware.getMap', () => ({ map: currentHardwareMap(session), needed: needsMap(session) }));

    router.register('hardware.setMap', (params) => {
        session.setHardwareMap(normalizeHardwareMap(requireObject(params).map));
        changed();
        return { map: currentHardwareMap(session), needed: false };
    });
}
