/**
 * What a node keeps for itself and what goes to the master. The computer, its
 * windows, files and settings are the node's; the show is the master's.
 */

import type { EngineEvent, EngineMethod } from '../transport/engine-api.js';

const LOCAL_AREAS: ReadonlySet<string> = new Set(['app', 'window', 'settings', 'session', 'remote', 'remoteView', 'fs', 'locales', 'recent', 'template', 'templates']);

/** Local methods of areas that otherwise belong to the show */
const LOCAL_METHODS: ReadonlySet<string> = new Set<EngineMethod>([
    'stage.open',
    'hardware.getDisplays', 'hardware.setDisplay', 'hardware.getAudio', 'hardware.setAudio',
    // The hardware of a node is its own
    'output.setWorkstation', 'output.listInterfaces', 'output.discover', 'output.listSerialPorts', 'output.setUsbDevice', 'output.removeUsbDevice'
]);

export function isLocalMethod(method: string): boolean {
    return LOCAL_METHODS.has(method) || LOCAL_AREAS.has(method.split('.')[0]);
}

/**
 * What a node cannot ask the master: opening and closing its show, managing
 * the operators, and everything that takes files of the node. Saving saves
 * the show on the master, for the operators who can edit something.
 */
export function isRefusedToNodes(method: string): boolean {
    const area = method.split('.')[0];
    if (isLocalMethod(method) || area === 'upload' || area === 'showImport') {
        return true;
    }
    if (area === 'show') {
        return method !== 'show.getCurrent' && method !== 'show.save';
    }
    if (area === 'operators') {
        return method !== 'operators.list';
    }
    return method === 'media.import' || method === 'stage.importModel';
}

/** Events of the node itself, shown to it also while it mirrors a master */
export function isLocalEvent(event: EngineEvent | string): boolean {
    return ['app', 'window', 'settings', 'session', 'locales', 'templates', 'recent'].includes(event.split('.')[0]);
}
