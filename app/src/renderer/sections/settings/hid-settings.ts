/**
 * Keys panel of the show settings: the devices of keys connected to this
 * workstation (Stream Deck) and the mappings of their keys, each one with a
 * key to delete it. Mappings are made with the MIDI learn of the top bar:
 * choose a control of the show, then press a key of the device. The face of a
 * key shows the name of what it drives and lights when it is on.
 */

import { Key, Label, Panel, Stack } from '../../../shared/framework/ts/index.js';
import type { MemoriesSummary } from '../../../shared/console/memories.js';
import type { HidDevice, ShowHid } from '../../../shared/hid/hid.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { midiTargetText } from '../../midi/target-text.js';
import { engine } from '../../transport/engine.js';

export class HidSettings extends Panel {
    private readonly devices = new Stack({ gap: 8 });
    private readonly list = new Stack({ gap: 8 });
    private memories: MemoriesSummary = { scenes: [], chasers: [], cues: [] };

    constructor() {
        super({ title: t('hid.title') });
        this.append(
            new Label({ text: t('hid.hint'), tone: 'secondary', size: 'small' }),
            new Label({ text: t('hid.devices'), weight: 'medium', size: 'small' }),
            this.devices,
            new Label({ text: t('hid.mappings'), weight: 'medium', size: 'small' }),
            this.list
        );
        this.track(engine().on('hid.stateChanged', ({ devices }) => this.showDevices(devices)));
        this.track(engine().on('hid.changed', () => void this.load()));
        void engine().request('hid.getDevices').then((devices) => this.showDevices(devices)).catch(showError);
        void this.load();
    }

    private showDevices(devices: HidDevice[]): void {
        this.devices.element.replaceChildren();
        if (devices.length === 0) {
            this.devices.append(new Label({ text: t('hid.noDevices'), tone: 'secondary', size: 'small' }));
            return;
        }
        for (const device of devices) {
            this.devices.append(new Label({ text: t('hid.device', { name: device.name, keys: device.keys, columns: device.columns, rows: device.rows }), size: 'small' }));
        }
    }

    private async load(): Promise<void> {
        let hid: ShowHid;
        try {
            [hid, this.memories] = await Promise.all([engine().request('hid.get'), engine().request('memories.get')]);
        } catch (error) {
            await showError(error);
            return;
        }
        this.list.element.replaceChildren();
        if (hid.mappings.length === 0) {
            this.list.append(new Label({ text: t('hid.noMappings'), tone: 'secondary', size: 'small' }));
            return;
        }
        for (const device of [...new Set(hid.mappings.map((mapping) => mapping.device))]) {
            const clear = new Key({ label: t('hid.clearDevice'), icon: 'trash-2' });
            clear.onPress(() => void engine().request('hid.clearMappings', { device }).catch(showError));
            this.list.append(new Stack({ direction: 'row', gap: 8, align: 'center', children: [new Label({ text: device, weight: 'medium' }), clear] }));
            for (const mapping of hid.mappings.filter((item) => item.device === device).sort((a, b) => a.key - b.key)) {
                const remove = new Key({ label: t('midi.deleteMapping'), icon: 'trash-2', iconOnly: true });
                remove.onPress(() => void engine().request('hid.deleteMapping', { id: mapping.id }).catch(showError));
                this.list.append(new Stack({
                    direction: 'row',
                    gap: 8,
                    align: 'center',
                    classes: ['midi-mapping-row'],
                    children: [
                        new Label({ text: t('hid.key', { number: mapping.key + 1 }), size: 'small' }),
                        new Label({ text: midiTargetText(mapping.target, this.memories), size: 'small', tone: 'secondary' }),
                        remove
                    ]
                }));
            }
        }
    }
}
