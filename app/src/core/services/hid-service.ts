/**
 * hid.* methods: the devices of keys of the workstation (Stream Deck), and
 * the mappings of their keys saved in the open show. The devices and their
 * keys go through the playback window, which hosts WebHID; the mappings are
 * learned with the MIDI learn mode.
 */

import { randomUUID } from 'node:crypto';
import { EMPTY_HID, MAX_HID_MAPPINGS, sameKey, type ShowHid } from '../../shared/hid/hid';
import { HidEngine } from '../hid/hid-engine';
import { targetLabel } from '../hid/hid-labels';
import type { MidiEngine } from '../midi/midi-engine';
import { MidiActions } from '../midi/midi-actions';
import type { Playback } from '../platform/hardware';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';

/**
 * Registers the methods of the service.
 * @param midi - The MIDI layer, whose learn mode the keys share
 * @returns the function that stops it
 */
export function registerHidService(router: RequestRouter, bus: EventBus, session: ShowSession, playback: Playback, midi: MidiEngine): () => void {
    const hidOf = (): ShowHid => session.summary() === null ? EMPTY_HID : session.hid();
    const engine = new HidEngine(new MidiActions(router), {
        show: hidOf,
        takePending: () => midi.takePending(),
        isLearning: () => midi.isLearning(),
        learned: (device, key, target) => {
            if (session.summary() === null) {
                return;
            }
            const hid = session.hid();
            const others = hid.mappings.filter((mapping) => !sameKey(mapping, { device, key }));
            if (others.length < MAX_HID_MAPPINGS) {
                session.setHid({ mappings: [...others, { id: randomUUID(), device, key, target }] });
            }
        },
        label: (target) => session.summary() === null ? '' : targetLabel(target, session.snapshot().document),
        send: (device, faces) => playback.send({ type: 'hidFaces', device, faces }),
        changed: () => bus.emit('hid.stateChanged', { devices: engine.list() })
    });
    engine.start();

    playback.onStatus((status) => {
        if (status.type === 'hidDevices') {
            engine.setDevices(status.devices);
        } else if (status.type === 'hidKey') {
            engine.receive(status.device, status.key, status.down);
        }
    });

    session.onContentChange((part) => {
        if (part === 'hid' || part === 'all') {
            engine.reset();
            bus.emit('hid.changed', {});
        }
    });

    const change = (edit: (hid: ShowHid) => ShowHid): ShowHid => {
        if (session.summary() === null) {
            throw new EngineError('no-show', 'No show open');
        }
        session.setHid(edit(session.hid()));
        return session.hid();
    };

    router.register('hid.get', () => hidOf());
    router.register('hid.getDevices', () => engine.list());
    router.register('hid.deleteMapping', (params) => {
        const id = requireString(requireObject(params), 'id');
        return change((hid) => ({ mappings: hid.mappings.filter((mapping) => mapping.id !== id) }));
    });
    router.register('hid.clearMappings', (params) => {
        const device = typeof (params as { device?: unknown } | undefined)?.device === 'string' ? (params as { device: string }).device : null;
        return change((hid) => ({ mappings: device === null ? [] : hid.mappings.filter((mapping) => mapping.device !== device) }));
    });

    return () => engine.stop();
}
