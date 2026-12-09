/**
 * osc.* methods: the surfaces of the open show (listening port and feedback
 * address), their mappings (saved in show.json, learned with the MIDI learn
 * mode) and the monitor of the messages.
 */

import { randomUUID } from 'node:crypto';
import { EMPTY_OSC, OSC_LIMITS, normalizeOsc, sameControl, type OscMonitorEntry, type ShowOsc } from '../../shared/osc/osc';
import type { MidiEngine } from '../midi/midi-engine';
import { MidiActions } from '../midi/midi-actions';
import { OscEngine } from '../osc/osc-engine';
import { OscInput } from '../osc/osc-input';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { requireBoolean, requireObject, requireString } from '../transport/params';
import type { RequestRouter } from '../transport/request-router';

// Monitor: messages sent to the interface together, and the most kept between two sends
const MONITOR_MS = 150;
const MONITOR_MAX = 200;

/**
 * Registers the methods of the service.
 * @param midi - The MIDI layer, whose learn mode the OSC mappings share
 * @param active - The ports are opened now; a standby engine opens them at the takeover
 * @returns the switch of the ports and the function that closes them
 */
export function registerOscService(router: RequestRouter, bus: EventBus, session: ShowSession, midi: MidiEngine, active: boolean): { enable: (on: boolean) => void; close: () => void } {
    let enabled = active;
    const oscOf = (): ShowOsc => session.summary() === null ? EMPTY_OSC : session.osc();
    let monitoring = false;
    let entries: OscMonitorEntry[] = [];
    const monitorTimer = setInterval(() => {
        if (entries.length > 0) {
            bus.emit('osc.monitor', { entries });
            entries = [];
        }
    }, MONITOR_MS);
    monitorTimer.unref();

    const input = new OscInput((surface, message) => engine.receive(surface, message), () => bus.emit('osc.stateChanged', { state: { surfaces: input.statuses() } }));
    const engine = new OscEngine(new MidiActions(router), {
        show: oscOf,
        takePending: () => midi.takePending(),
        isLearning: () => midi.isLearning(),
        learned: (surface, address, target, mode) => {
            if (session.summary() === null) {
                return;
            }
            const osc = session.osc();
            const others = osc.mappings.filter((mapping) => !sameControl(mapping, { surface, address }));
            if (others.length < OSC_LIMITS.mappings) {
                session.setOsc({ ...osc, mappings: [...others, { id: randomUUID(), surface, address, target, mode }] });
            }
        },
        traffic: (entry) => {
            if (monitoring) {
                entries.push(entry);
                entries = entries.slice(-MONITOR_MAX);
            }
        },
        send: (surface, host, port, packet) => input.send(surface, host, port, packet)
    });
    engine.start();

    const apply = (): void => {
        input.configure(enabled ? oscOf().surfaces : []);
        engine.reset();
    };
    apply();
    session.onContentChange((part) => {
        if (part === 'osc' || part === 'all') {
            apply();
            bus.emit('osc.changed', {});
        }
    });

    const change = (edit: (osc: ShowOsc) => ShowOsc): ShowOsc => {
        if (session.summary() === null) {
            throw new EngineError('no-show', 'No show open');
        }
        session.setOsc(edit(session.osc()));
        return session.osc();
    };

    router.register('osc.get', () => oscOf());
    router.register('osc.getState', () => ({ surfaces: input.statuses() }));

    // The surfaces of the dialog; the mappings of a surface that is gone are removed
    router.register('osc.setSurfaces', (params) => {
        const next = normalizeOsc({ surfaces: requireObject(params).surfaces, mappings: [] }).surfaces;
        return change((osc) => normalizeOsc({ surfaces: next, mappings: osc.mappings }));
    });

    router.register('osc.deleteMapping', (params) => {
        const id = requireString(requireObject(params), 'id');
        return change((osc) => ({ ...osc, mappings: osc.mappings.filter((mapping) => mapping.id !== id) }));
    });

    router.register('osc.clearMappings', (params) => {
        const surface = typeof (params as { surface?: unknown } | undefined)?.surface === 'string' ? (params as { surface: string }).surface : null;
        return change((osc) => ({ ...osc, mappings: surface === null ? [] : osc.mappings.filter((mapping) => mapping.surface !== surface) }));
    });

    router.register('osc.setMonitor', (params) => {
        monitoring = requireBoolean(requireObject(params), 'on');
        entries = [];
        return undefined;
    });

    return {
        enable: (on) => {
            enabled = on;
            apply();
        },
        close: () => {
            engine.stop();
            input.close();
            clearInterval(monitorTimer);
        }
    };
}
