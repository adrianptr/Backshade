/**
 * efx.* methods: the movement effects of the Lights context. The interface
 * edits the section and sends it whole, which is checked and saved as an
 * unsaved change of the show (efx.changed); starting and stopping an EFX
 * is playback of the running session (efx.stateChanged).
 */

import { normalizeEfx, type ShowEfx } from '../../shared/efx/efx';
import type { FixtureLibrary } from '../fixtures/fixture-library';
import { attributeLayout } from '../console/attribute-layout';
import type { DmxMixer } from '../output/dmx-mixer';
import type { UniverseMapLookup } from '../console/preset-desk';
import { EfxPlayer } from '../efx/efx-player';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { requireBoolean, requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';

/**
 * Registers the methods of the service.
 * @returns the player, also used by the timeline and the scenes
 */
export function registerEfxService(router: RequestRouter, bus: EventBus, session: ShowSession, library: FixtureLibrary, mixer: DmxMixer, mapOf: UniverseMapLookup): EfxPlayer {
    // Only a project with the Lights context moves heads
    const efxOf = (): ShowEfx | null => session.summary() !== null && session.covers('lights') ? session.efx() : null;
    const player = new EfxPlayer({
        mixer,
        mapOf,
        efx: efxOf,
        patch: () => session.summary() === null ? null : session.patch(),
        layoutOf: (fixture) => attributeLayout(fixture, library.find(fixture.definition)?.definition),
        onState: (state) => bus.emit('efx.stateChanged', { state })
    });

    session.onContentChange((part) => {
        if (part === 'all' || part === 'contexts') {
            player.stopAll();
            bus.emit('efx.changed', {});
        } else if (part === 'efx' || part === 'patch') {
            player.efxChanged();
            bus.emit('efx.changed', {});
        }
    });

    router.register('efx.get', () => session.summary() === null ? normalizeEfx(null) : session.efx());

    router.register('efx.set', (params) => {
        const efx = normalizeEfx(requireObject(params).efx);
        session.setEfx(efx);
        return session.efx();
    });

    router.register('efx.getState', () => player.state());

    router.register('efx.setActive', (params) => {
        const input = requireObject(params);
        const id = requireString(input, 'id');
        const on = requireBoolean(input, 'on');
        if (efxOf()?.efx.some((item) => item.id === id) !== true) {
            throw new EngineError('efx-not-found', `EFX not found: ${id}`);
        }
        player.setActive(id, on);
        return player.state();
    });

    router.register('efx.stopAll', () => {
        player.state().active.forEach((item) => player.setActive(item.id, false));
        return player.state();
    });

    return player;
}
