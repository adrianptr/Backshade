/**
 * I/O section: grand master and blackout, Art-Net settings, Art-Net
 * destinations of the universes, USB DMX interfaces, mixers and DMX monitor.
 * Without an open show only the master and the workstation settings are
 * shown. The panels follow the contexts of the project: lights, and the
 * mixers with audio.
 */

import { Panel, Stack } from '../../../shared/framework/ts/index.js';
import type { PatchEntry } from '../../../shared/transport/engine-api.js';
import { showError } from '../../dialogs/show-error.js';
import { showCovers } from '../../show/operator-store.js';
import { currentShow, onShowChange } from '../../show/show-store.js';
import { HardwarePanel } from '../../hardware/hardware-panel.js';
import { t } from '../../i18n/i18n.js';
import { engine, isRemote } from '../../transport/engine.js';
import { MasterPanel } from './master-panel.js';
import { MonitorPanel } from './monitor-panel.js';
import { NetworkPanel } from './network-panel.js';
import { UniversesPanel } from './universes-panel.js';
import { UsbPanel } from './usb-panel.js';
import { MixersPanel } from './mixers-panel.js';

export class OutputSection extends Stack {
    private readonly network = new NetworkPanel();
    private readonly universes = new UniversesPanel();
    private readonly monitor = new MonitorPanel();
    private readonly master = new MasterPanel();
    private readonly usb = new UsbPanel();
    private readonly mixers = new MixersPanel();
    private readonly hardware = new Panel({ title: t('hardware.title') });

    constructor() {
        super({ gap: 12, classes: ['output-section'] });
        this.hardware.append(new HardwarePanel());
        this.append(
            this.hardware,
            new Stack({ direction: 'row', gap: 12, align: 'stretch', children: [this.master, new Stack({ gap: 12, classes: ['output-section__main'], children: [this.network, this.universes, this.usb, this.mixers] })] }),
            this.monitor
        );

        void this.load();
        this.track(engine().on('patch.changed', () => void this.load()));
        this.track(engine().on('output.configChanged', () => void this.load()));
        this.track(onShowChange(() => void this.load()));
    }

    private async load(): Promise<void> {
        const open = currentShow() !== null;
        const lights = showCovers('lights');
        this.network.setShowOpen(open);
        // A browser works on the patch, not on the hardware of the computer
        this.hardware.element.hidden = !open || isRemote();
        this.master.element.hidden = !lights;
        this.network.element.hidden = !lights || isRemote();
        this.usb.element.hidden = !lights || isRemote();
        this.mixers.element.hidden = !showCovers('audio');
        this.universes.element.hidden = !open || !lights;
        this.monitor.element.hidden = !open || !lights;
        if (!open || !lights) {
            return;
        }
        let entries: PatchEntry[];
        try {
            const [patch, output] = await Promise.all([engine().request('patch.get'), engine().request('output.getConfig')]);
            entries = patch;
            this.network.setFrameRate(output.frameRate);
            this.universes.show(output, entries);
            const numbers = new Set([...entries.map((entry) => entry.universe), ...output.universes.map((item) => item.universe)]);
            this.monitor.show([...numbers].sort((a, b) => a - b), entries);
        } catch (error) {
            await showError(error);
        }
    }
}
