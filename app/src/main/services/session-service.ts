/**
 * session.* methods: opening and closing a session on the master, joining
 * and leaving it from a node, and who is in it (session.changed). A node
 * mirrors the master: its interface sends the requests of the show to the
 * master and receives its events, and keeps a copy of the show files.
 * Opening another show closes the session of a master and takes a node out
 * of it. The show is run by each machine for its own outputs (main/replica);
 * the hardware of a node stays its own.
 */

import path from 'node:path';
import { app, screen } from 'electron';
import { effectiveAccess } from '../../shared/show/operators';
import { isLocalEvent, isLocalMethod, isRefusedToNodes } from '../../shared/session/local-methods';
import type { ActivityMessage, SessionActivity, SessionState } from '../../shared/session/session';
import { OUTPUT_KEY } from '../../shared/session/hardware';
import { outputUniverse } from '../../shared/output/output-config';
import type { AudioDevice } from '../../shared/audio/audio';
import type { VideoOutputConfig } from '../../shared/video/video';
import type { OutputState, ShowSummary } from '../../shared/transport/engine-api';
import { isRequestMessage, type EventMessage, type ResponseMessage } from '../../shared/transport/protocol';
import { METHOD_RULES } from '../../core/operators/method-rules';
import { Discovery } from '../../core/network/discovery';
import { setShowMediaFolder } from '../../core/web/show-media-route';
import { HeldControls } from '../../core/remote/held-controls';
import { machineIdentity } from '../../core/session/machine';
import { readSettings, updateSettings } from '../../core/settings/app-settings';
import { SessionMaster } from '../../core/session/session-master';
import { SessionNode, type NodeState } from '../../core/session/session-node';
import { CommandRelay } from '../../core/replica/command-relay';
import { NodeReplica } from '../../core/replica/node-replica';
import type { LiveParts } from '../../core/replica/live-parts';
import { listDisplays } from '../video/output-window';
import { hardware, type Playback } from '../../core/platform/hardware';
import type { MixerRuntime } from '../../core/services/mixer-service';
import type { ShowSession } from '../../core/shows/show-session';
import { EngineError } from '../../core/transport/engine-error';
import type { EventBus } from '../../core/transport/event-bus';
import { optionalString, requireInteger, requireObject, requireString } from '../../core/transport/params';
import type { RequestRouter } from '../../core/transport/request-router';
import type { OperatorSessionInfo } from '../../core/services/operator-service';
import type { OutputRuntime } from '../../core/services/output-service';

/** Pause after the last change of the files before the nodes are told */
const FILES_MS = 800;

export function registerSessionService(
    router: RequestRouter,
    bus: EventBus,
    session: ShowSession,
    operators: OperatorSessionInfo,
    output: OutputRuntime,
    sound: { playback: Playback; mixers: MixerRuntime },
    parts: LiveParts
): { master: SessionMaster; stop: () => void } {
    const showName = (): string | null => session.summary()?.name ?? null;
    const state = (): SessionState => {
        const joined = node.state;
        const machine = machineIdentity().id;
        if (joined !== null) {
            return { role: 'node', show: joined.show, machines: joined.machines, machine, operator: joined.operator, lost: joined.lost, ended: joined.ended, refused: joined.refused, restarted: joined.restarted, reclaimable: [], copy: joined.copy, clock: joined.clock, outputs: joined.outputs, free: joined.free, away: [] };
        }
        return master.isOpen
            ? { role: 'master', show: showName() ?? '', machines: master.machines(), machine, operator: null, lost: false, ended: false, refused: null, restarted: false, reclaimable: master.reclaimable(), copy: null, clock: null, outputs: master.outputs(), free: master.free(), away: master.away() }
            : { role: 'none', show: '', machines: [], machine, operator: null, lost: false, ended: false, refused: null, restarted: false, reclaimable: master.reclaimable(), copy: null, clock: null, outputs: [], free: master.free(), away: [] };
    };
    const announce = (): void => bus.emit('session.changed', { state: state() });

    // Master side: the requests of the nodes run here, with their operators
    const held = new Map<string, HeldControls>();
    const run = async (text: string, operatorId: string, nodeId: string): Promise<string | null> => {
        let message: unknown;
        try {
            message = JSON.parse(text);
        } catch {
            return null;
        }
        if (!isRequestMessage(message)) {
            return null;
        }
        if (isRefusedToNodes(message.method)) {
            const refused: ResponseMessage = { type: 'response', id: message.id, ok: false, error: { code: 'master-only', message: 'Only on the master' } };
            return JSON.stringify(refused);
        }
        let controls = held.get(nodeId);
        if (controls === undefined) {
            controls = new HeldControls();
            held.set(nodeId, controls);
        }
        // Saving is an edit: only who can edit something saves the show of the master
        const operator = session.operators().find((item) => item.id === operatorId);
        if (message.method === 'show.save' && (operator === undefined || !Object.values(effectiveAccess(operator)).includes('edit'))) {
            const refused: ResponseMessage = { type: 'response', id: message.id, ok: false, error: { code: 'operator-not-allowed', message: 'This operator cannot edit' } };
            return JSON.stringify(refused);
        }
        controls.follow(message.method, message.params);
        // The connection of the node that asks: its window, or one of its remote clients
        const own = (message as { client?: unknown }).client;
        const client = `node:${nodeId}${typeof own === 'string' && own.length <= 64 ? `/${own}` : ''}`;
        return JSON.stringify(await router.handle(message, { transport: 'node', operatorId, node: nodeId, client }));
    };
    const master: SessionMaster = new SessionMaster({
        show: showName,
        showId: () => session.summary()?.id ?? null,
        savedAt: () => session.summary()?.modifiedAt ?? '',
        folder: () => session.summary()?.folder ?? null,
        operators: () => session.summary() === null ? [] : session.operators(),
        masterOperator: () => operators.current()?.operator.id ?? null,
        machine: machineIdentity,
        request: run,
        gone: (nodeId) => {
            // What the node held is released: no light stays at full
            for (const release of held.get(nodeId)?.releases() ?? []) {
                void router.handle({ type: 'request', id: 0, ...release }, { transport: 'internal' });
            }
            held.delete(nodeId);
            router.clientGone(`node:${nodeId}`);
        },
        remember: (showId, memory) => {
            const all = readSettings().masterHeld;
            if (JSON.stringify(all[showId] ?? { keys: [], usb: [] }) !== JSON.stringify(memory)) {
                const next = { ...all, [showId]: memory };
                if (memory.keys.length === 0) {
                    delete next[showId];
                }
                updateSettings({ masterHeld: next });
            }
        },
        network: (key) => {
            if (session.summary() === null) {
                return false;
            }
            if (key.startsWith('universe:')) {
                return outputUniverse(session.output(), Number(key.slice('universe:'.length))).enabled;
            }
            return session.mixers().mixers.some((mixer) => key === `mixer:${mixer.id}` && mixer.model !== 'midi');
        },
        changed: () => {
            master.persist();
            master.refresh();
            followSilenced();
            announce();
        },
        wanted: (nodeId) => relay.wanted(nodeId)
    });
    const relay: CommandRelay = new CommandRelay(router, session, () => master, parts);
    // The outputs passed to the nodes are not driven here
    let silenced = '';
    const followSilenced = (): void => {
        const keys = master.silenced();
        const next = [...keys].sort().join();
        if (next !== silenced) {
            silenced = next;
            output.engine.setUniverseFilter((universe) => !keys.has(`universe:${universe}`));
            parts.video.setHardware((id) => !keys.has(`video:${id}`));
            parts.video.sync();
            sound.playback.setRoute((bus, device) => ({ device, audible: !keys.has(bus) }));
            sound.mixers.setHardware((id) => !keys.has(`mixer:${id}`));
        }
    };

    router.register('hardware.forget', (_params, context) => {
        if (context.transport === 'node') {
            throw new EngineError('master-only', 'Only on the master');
        }
        master.forget();
        return undefined;
    });
    router.register('hardware.align', (params, context) => {
        const machine = requireString(requireObject(params), 'machine');
        if (context.transport === 'node') {
            throw new EngineError('master-only', 'Only on the master');
        }
        relay.wanted(machine, true);
        return undefined;
    });

    router.register('hardware.reclaim', (params, context) => {
        const key = requireString(requireObject(params), 'key');
        if (context.transport === 'node') {
            throw new EngineError('master-only', 'Only on the master');
        }
        master.reclaim(key);
        return undefined;
    });

    router.register('hardware.take', (params, context) => {
        const input = requireObject(params);
        const key = requireString(input, 'key');
        if (context.transport !== 'node' || context.node === undefined || !OUTPUT_KEY.test(key)) {
            throw new EngineError('invalid-params', 'Only a node takes the outputs of the show');
        }
        if (!master.assign(context.node, key, input.take === true, input.usb === true)) {
            throw new EngineError('output-taken', 'Another machine holds this output');
        }
        return undefined;
    });

    // Who changes the show is told to the other machines
    const watching = new Set<Set<string>>();
    router.setWatcher((method, context) => {
        const rule = METHOD_RULES[method];
        const changes = rule?.kind === 'edit' || rule?.kind === 'admin' || method === 'show.save' || method === 'show.rename' || method === 'show.updateSettings';
        if (!master.isOpen || context.transport === 'internal' || !changes) {
            return () => undefined;
        }
        const parts = new Set<string>();
        watching.add(parts);
        return (ok) => {
            watching.delete(parts);
            if (ok && (method === 'show.rename' || method === 'show.updateSettings')) {
                parts.add('settings');
            }
            const saved = method === 'show.save';
            const operator = context.transport === 'node' ? session.operators().find((item) => item.id === context.operatorId) : operators.current()?.operator;
            if (!ok || operator === undefined || (!saved && parts.size === 0)) {
                return;
            }
            const activity: SessionActivity = {
                operator: operator.name,
                machine: context.node === undefined ? machineIdentity().name : master.machineName(context.node),
                master: context.node === undefined,
                parts: [...parts],
                saved
            };
            const message: ActivityMessage = { type: 'activity', activity };
            master.broadcastBut(context.node ?? null, JSON.stringify(message));
            // The master is told of what the nodes do
            if (context.node !== undefined) {
                bus.emit('session.activity', { activity });
            }
        };
    });
    const changed = (part: string): void => watching.forEach((parts) => parts.add(part));

    // Node side: the interface works on the show of the master
    let mirroring = false;
    /** Outputs this node took */
    const taken = (joined: NodeState): string[] => joined.outputs.filter((item) => item.operator === joined.operator.name).map((item) => item.key);
    const followReplica = (): void => {
        const joined = node.state;
        if (joined === null || (joined.lost && joined.ended)) {
            replica.stop();
        } else if (joined.lost) {
            replica.alone();
        } else if (!joined.rejoining) {
            replica.update(taken(joined), joined.copy.savedAt !== '' && !joined.copy.joining, joined.restarted);
        }
    };
    const node: SessionNode = new SessionNode(
        () => {
            followReplica();
            const joined = node.state;
            if (joined !== null && !joined.lost) {
                // Media come from the copy of this machine
                setShowMediaFolder(node.copyFolder);
                // The show is asked once the connection can carry the request
                if (!mirroring && joined.connected) {
                    mirroring = true;
                    void enter();
                }
            } else if (joined === null && !mirroring && session.summary() === null) {
                setShowMediaFolder(null);
            } else if (mirroring) {
                mirroring = false;
                // Lost with its outputs still on, it keeps the media of its copy
                if (joined === null) {
                    setShowMediaFolder(null);
                }
                bus.deliver({ type: 'event', event: 'show.changed', payload: { show: null } });
                bus.deliver({ type: 'event', event: 'operators.changed', payload: { state: { showId: null, required: false, operator: null } } });
            }
            announce();
        },
        (message: EventMessage) => {
            if (message.event === 'output.stateChanged') {
                masterOutput = (message.payload as { state: OutputState }).state;
                deliverOutput();
            } else if (!isLocalEvent(message.event) && message.event !== 'operators.changed') {
                bus.deliver(message);
            }
        },
        (showId) => path.join(app.getPath('documents'), 'Backshade', 'Sessions', showId),
        (savedAt) => bus.emit('session.updated', { savedAt }),
        (activity) => bus.emit('session.activity', { activity }),
        (message) => replica.receive(message as Parameters<NodeReplica['receive']>[0]),
        async (show) => (await new Discovery(() => '', () => null).search()).find((instance) => instance.session === show) ?? null
    );
    /** The screen chosen for an output; otherwise that of the show when here, or one that is not the main one */
    const place = (config: VideoOutputConfig): VideoOutputConfig => {
        const displays = listDisplays();
        const chosen = [readSettings().videoDisplays[config.id], config.display].find((id) => displays.some((display) => display.id === id));
        return { ...config, display: chosen ?? displays.find((display) => !display.primary)?.id ?? '' };
    };
    /** Audio outputs of this computer as last listed, null before */
    let audioDevices: string[] | null = null;
    const listAudio = async (): Promise<AudioDevice[]> => {
        const devices = await parts.audio.devices();
        audioDevices = devices.map((device) => device.id);
        return devices;
    };
    const replica: NodeReplica = new NodeReplica({
        createPlayback: () => {
            // The devices are listed again, to tell a chosen one that is gone
            void listAudio().then(() => replica.soundChanged());
            return hardware().createPlayback();
        },
        device: (bus, show) => readSettings().audioDevices[bus] ?? show,
        missingDevice: (buses) => [...buses].some((bus) => {
            const chosen = readSettings().audioDevices[bus] ?? '';
            return chosen !== '' && audioDevices !== null && audioDevices.length > 0 && !audioDevices.includes(chosen);
        }),
        place,
        missingScreen: (outputs) => {
            const displays = listDisplays();
            return [...outputs].some((id) => {
                const chosen = readSettings().videoDisplays[id] ?? '';
                return chosen !== '' && !displays.some((display) => display.id === chosen);
            });
        },
        createOutput: () => output.replica(),
        workstation: () => ({ enabled: readSettings().outputEnabled, artNetInterface: readSettings().artNetInterface }),
        folder: () => node.copyFolder,
        masterTime: () => node.masterTime(),
        send: (message) => node.send(message),
        problem: (problem, detail) => bus.emit('session.outputProblem', { problem, detail })
    });
    // The state of the output of a node: the levels of the master, its own hardware
    let masterOutput: OutputState | null = null;
    const ownHardware = (state: OutputState): OutputState => {
        const own = output.engine.state();
        return { ...state, enabled: own.enabled, artNetInterface: own.artNetInterface, canDiscover: own.canDiscover, error: own.error, usbAvailable: own.usbAvailable, usbDevices: own.usbDevices, universes: replica.sending() };
    };
    const deliverOutput = (): void => {
        if (node.state !== null && masterOutput !== null) {
            bus.deliver({ type: 'event', event: 'output.stateChanged', payload: { state: ownHardware(masterOutput) } });
        }
    };
    router.register('hardware.getDisplays', () => ({ displays: listDisplays(), chosen: readSettings().videoDisplays }));
    router.register('hardware.setDisplay', (params) => {
        const input = requireObject(params);
        const id = requireString(input, 'output').slice(0, 64);
        const display = requireString(input, 'display').slice(0, 64);
        const chosen = { ...readSettings().videoDisplays, [id]: display };
        if (display === '') {
            delete chosen[id];
        }
        updateSettings({ videoDisplays: chosen });
        replica.screensChanged();
        return undefined;
    });
    router.register('hardware.getAudio', async () => ({ devices: await listAudio(), chosen: readSettings().audioDevices }));
    router.register('hardware.setAudio', (params) => {
        const input = requireObject(params);
        const key = requireString(input, 'output');
        const device = requireString(input, 'device').slice(0, 256);
        if (!OUTPUT_KEY.test(key)) {
            throw new EngineError('invalid-params', 'Invalid output');
        }
        const chosen = { ...readSettings().audioDevices, [key]: device };
        if (device === '') {
            delete chosen[key];
        }
        updateSettings({ audioDevices: chosen });
        replica.soundChanged();
        return undefined;
    });
    // A screen plugged or unplugged moves the windows of the node
    for (const event of ['display-added', 'display-removed'] as const) {
        screen.on(event as 'display-added', () => {
            if (node.state !== null) {
                replica.screensChanged();
                announce();
            }
        });
    }
    output.onState(() => {
        if (node.state !== null) {
            replica.hardwareChanged();
            deliverOutput();
        }
    });
    // While mirroring, the events of this engine about a show would hide the master's
    bus.setGate((event) => node.state === null || isLocalEvent(event));

    /** The outputs this machine had for the show, kept in its settings */
    const remember = (keys: string[]): void => {
        const show = node.state?.showId;
        if (show !== undefined) {
            updateSettings({ sessionOutputs: { ...readSettings().sessionOutputs, [show]: keys } });
        }
    };
    /** A universe this node sends through an interface of its own */
    const viaUsb = (key: string): boolean => readSettings().usbDmxDevices.some((device) => device.enabled && key === `universe:${device.universe}`);
    /** Takes again the outputs of before; those that cannot be taken are told */
    const takeAgain = async (): Promise<void> => {
        const refused: string[] = [];
        for (const key of readSettings().sessionOutputs[node.state?.showId ?? ''] ?? []) {
            const answer = await node.request('hardware.take', { key, take: true, usb: viaUsb(key) }, 0);
            if (!answer.ok) {
                refused.push(key);
            }
        }
        if (refused.length > 0) {
            bus.emit('session.outputsRefused', { keys: refused });
        }
    };

    const nodeOperator = (): unknown => ({ showId: node.state?.showId ?? null, required: true, operator: node.state?.operator ?? null });
    /** Shows the interface the show of the master */
    const enter = async (): Promise<void> => {
        const answer = await node.request('show.getCurrent', undefined, 0);
        if (answer.ok && node.state !== null) {
            bus.deliver({ type: 'event', event: 'show.changed', payload: { show: answer.result as ShowSummary } });
            bus.deliver({ type: 'event', event: 'operators.changed', payload: { state: nodeOperator() } });
            await takeAgain();
        }
        node.rejoined();
    };
    router.setForwarder((method, params, id, context) => {
        if (node.state === null || node.state.lost || context.transport === 'internal' || context.transport === 'node') {
            return null;
        }
        const answer = (result: unknown): Promise<ResponseMessage> => Promise.resolve({ type: 'response', id, ok: true, result });
        if (method === 'operators.getState') {
            return answer(nodeOperator());
        }
        // Leaving as operator leaves the session
        if (method === 'operators.logout') {
            node.leave();
            return answer(undefined);
        }
        if (method === 'hardware.take') {
            const asked = params as { key?: unknown };
            return node.request(method, { ...(params as object), usb: viaUsb(String(asked?.key)) }, id).then((response) => {
                const input = params as { key?: unknown; take?: unknown };
                if (response.ok && typeof input?.key === 'string') {
                    const show = node.state?.showId ?? '';
                    const kept = (readSettings().sessionOutputs[show] ?? []).filter((key) => key !== input.key);
                    remember(input.take === true ? [...kept, input.key] : kept);
                }
                return response;
            });
        }
        if (method === 'output.getState' || method === 'output.setGrandMaster' || method === 'output.setBlackout') {
            return node.request(method, params, id).then((response): ResponseMessage => {
                if (!response.ok) {
                    return response;
                }
                masterOutput = response.result as OutputState;
                return { ...response, result: ownHardware(masterOutput) };
            });
        }
        return isLocalMethod(method) ? null : node.request(method, params, id, context.client);
    });
    // A window or a remote client of this node that goes away releases its locks on the master
    router.onClientGone((client) => {
        if (node.state !== null && !node.state.lost && !client.startsWith('node:')) {
            void node.request('locks.release', {}, 0, client);
        }
    });
    operators.setBusy((id) => master.holds(id));

    let filesTimer: NodeJS.Timeout | null = null;
    const filesChanged = (): void => {
        if (master.isOpen) {
            clearTimeout(filesTimer ?? undefined);
            filesTimer = setTimeout(() => master.broadcast(JSON.stringify({ type: 'files' })), FILES_MS);
        }
    };
    let dirty = false;

    session.onContentChange((part) => {
        if (part !== 'all') {
            changed(part);
        }
        if (part === 'all') {
            // Another show, or none: the session was of the one before
            master.close();
            const show = session.summary();
            const held = show === null ? undefined : readSettings().masterHeld[show.id];
            if (show !== null && node.state === null && held !== undefined) {
                master.restore(show.id, held);
            }
            if (session.summary() !== null && node.state !== null) {
                node.leave();
            }
        } else if (part === 'operators' && master.isOpen) {
            master.refresh();
            announce();
        }
    });
    bus.addSink((message) => {
        if (!master.isOpen) {
            return;
        }
        if (message.event === 'operators.changed') {
            master.refresh();
            announce();
        } else if (!isLocalEvent(message.event)) {
            master.broadcast(JSON.stringify(message));
        }
        // The files change when the show is saved and when media come or go
        if (message.event === 'show.changed') {
            const next = session.summary()?.dirty === true;
            if (!next && dirty) {
                filesChanged();
            }
            dirty = next;
        } else if (message.event === 'media.changed') {
            changed('media');
            filesChanged();
        }
    });

    router.register('session.getState', () => state());
    router.register('session.open', () => {
        if (session.summary() === null) {
            throw new EngineError('invalid-params', 'No show is open');
        }
        if (node.state !== null) {
            throw new EngineError('invalid-params', 'This machine is in another session');
        }
        dirty = session.summary()?.dirty === true;
        master.open();
        return state();
    });
    router.register('session.close', () => {
        master.close();
        return state();
    });
    router.register('session.search', async () => {
        const found = await new Discovery(() => '', () => null).search();
        return found.filter((instance) => instance.session !== undefined);
    });
    router.register('session.join', async (params) => {
        const input = requireObject(params);
        if (session.summary() !== null) {
            throw new EngineError('show-open', 'Close the show before joining a session');
        }
        const result = await node.join(requireString(input, 'address'), requireInteger(input, 'port'), machineIdentity(), requireString(input, 'pin'), optionalString(input, 'operator'));
        if ('error' in result) {
            throw new EngineError(result.error, `Not joined: ${result.error}`);
        }
        return { choices: 'choices' in result ? result.choices : [] };
    });
    router.register('session.retryCopy', () => {
        node.retry();
        return state();
    });
    router.register('session.leave', () => {
        node.leave();
        return state();
    });

    return {
        master,
        stop: () => {
            clearTimeout(filesTimer ?? undefined);
            node.leave(false);
            // Quitting is not closing the session: the nodes go on by themselves
            master.close(true);
            relay.stop();
        }
    };
}
