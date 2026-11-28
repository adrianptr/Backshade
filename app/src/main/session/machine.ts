/**
 * Identity of this computer in the sessions: an identifier made once and
 * kept in the settings, and the name given to the instance.
 */

import { randomUUID } from 'node:crypto';
import { readSettings, updateSettings } from '../settings/app-settings';

export function machineIdentity(): { id: string; name: string } {
    let { machineId, instanceName } = readSettings();
    if (machineId === '') {
        machineId = randomUUID();
        updateSettings({ machineId });
    }
    return { id: machineId, name: instanceName };
}
