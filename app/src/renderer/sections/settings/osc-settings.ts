/**
 * OSC panel of the show settings: the control surfaces (a tablet with
 * TouchOSC for example) with the port they send to on this workstation and,
 * when the surface should show the state of the show, the address and port it
 * listens on; the mappings of their controls to targets, each one with a key to
 * delete it; and the monitor of the messages. Mappings are made with the MIDI
 * learn of the top bar: choose a control of the show, then move the control on
 * the surface.
 */

import { Key, Label, NumberField, Panel, Stack, TextField } from '../../../shared/framework/ts/index.js';
import type { MemoriesSummary } from '../../../shared/console/memories.js';
import { OSC_LIMITS, type OscMonitorEntry, type OscSurface, type OscSurfaceStatus, type ShowOsc } from '../../../shared/osc/osc.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { midiTargetText } from '../../midi/target-text.js';
import { engine } from '../../transport/engine.js';

export class OscSettings extends Panel {
    private readonly surfaceList = new Stack({ gap: 8 });
    private readonly mappingList = new Stack({ gap: 8 });
    private readonly monitorList = new Stack({ classes: ['midi-monitor'] });
    private readonly monitorKey: Key;
    private readonly add: Key;
    private surfaces: OscSurface[] = [];
    private statuses: OscSurfaceStatus[] = [];
    private memories: MemoriesSummary = { scenes: [], chasers: [], cues: [] };
    private monitoring = false;

    constructor() {
        super({ title: t('osc.title') });
        this.add = new Key({ label: t('osc.addSurface'), icon: 'plus' });
        this.add.onPress(() => this.save([...this.surfaces, { id: crypto.randomUUID(), name: t('osc.defaultName', { number: this.surfaces.length + 1 }), listenPort: 8000 + this.surfaces.length, host: '', port: 0 }]));
        this.monitorKey = new Key({ label: t('midi.monitor'), icon: 'activity' });
        this.monitorKey.onPress(() => this.setMonitor(!this.monitoring));
        this.append(
            new Label({ text: t('osc.hint'), tone: 'secondary', size: 'small' }),
            new Label({ text: t('osc.surfaces'), weight: 'medium', size: 'small' }),
            this.surfaceList,
            this.add,
            new Label({ text: t('osc.mappings'), weight: 'medium', size: 'small' }),
            this.mappingList,
            new Stack({ direction: 'row', gap: 8, align: 'center', children: [new Label({ text: t('midi.monitorTitle'), weight: 'medium', size: 'small' }), this.monitorKey] }),
            this.monitorList
        );
        this.track(engine().on('osc.changed', () => void this.load()));
        this.track(engine().on('osc.stateChanged', ({ state }) => {
            this.statuses = state.surfaces;
            this.showSurfaces();
        }));
        this.track(engine().on('osc.monitor', ({ entries }) => this.showTraffic(entries)));
        this.track(() => {
            if (this.monitoring) {
                void engine().request('osc.setMonitor', { on: false }).catch(() => undefined);
            }
        });
        void engine().request('osc.getState').then((state) => {
            this.statuses = state.surfaces;
            this.showSurfaces();
        }).catch(showError);
        void this.load();
    }

    private save(surfaces: OscSurface[]): void {
        void engine().request('osc.setSurfaces', { surfaces }).catch(showError);
    }

    private async load(): Promise<void> {
        let osc: ShowOsc;
        try {
            [osc, this.memories] = await Promise.all([engine().request('osc.get'), engine().request('memories.get')]);
        } catch (error) {
            await showError(error);
            return;
        }
        // A field being typed in is not rebuilt under the hand
        if (JSON.stringify(osc.surfaces) !== JSON.stringify(this.surfaces)) {
            this.surfaces = osc.surfaces;
            this.showSurfaces();
        }
        this.add.setDisabled(this.surfaces.length >= OSC_LIMITS.surfaces);
        this.showMappings(osc);
    }

    private showSurfaces(): void {
        this.surfaceList.element.replaceChildren();
        if (this.surfaces.length === 0) {
            this.surfaceList.append(new Label({ text: t('osc.noSurfaces'), tone: 'secondary', size: 'small' }));
            return;
        }
        for (const surface of this.surfaces) {
            const edit = (change: Partial<OscSurface>): void => this.save(this.surfaces.map((item) => item.id === surface.id ? { ...item, ...change } : item));
            const name = new TextField({ label: t('osc.name'), value: surface.name, maxLength: OSC_LIMITS.name });
            const listen = new NumberField({ label: t('osc.listenPort'), value: surface.listenPort, min: 0, max: 65535 });
            const host = new TextField({ label: t('osc.host'), value: surface.host, maxLength: 200 });
            const port = new NumberField({ label: t('osc.port'), value: surface.port, min: 0, max: 65535 });
            name.onChange((value) => edit({ name: value.trim() || surface.name }));
            listen.onChange((value) => edit({ listenPort: Math.round(value) }));
            host.onChange((value) => edit({ host: value.trim() }));
            port.onChange((value) => edit({ port: Math.round(value) }));
            const remove = new Key({ label: t('osc.deleteSurface'), icon: 'trash-2', iconOnly: true });
            remove.onPress(() => this.save(this.surfaces.filter((item) => item.id !== surface.id)));
            const status = this.statuses.find((item) => item.id === surface.id);
            const state = surface.listenPort === 0 ? t('osc.notListening')
                : status === undefined ? t('osc.notListening')
                    : status.listening ? t('osc.listening') : t('osc.failed', { error: status.error });
            this.surfaceList.append(new Stack({
                gap: 4,
                children: [
                    new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [name, listen, host, port, remove] }),
                    new Label({ text: state, tone: 'secondary', size: 'small' })
                ]
            }));
        }
    }

    private showMappings(osc: ShowOsc): void {
        this.mappingList.element.replaceChildren();
        if (osc.mappings.length === 0) {
            this.mappingList.append(new Label({ text: t('osc.noMappings'), tone: 'secondary', size: 'small' }));
            return;
        }
        for (const surface of osc.surfaces) {
            const mappings = osc.mappings.filter((mapping) => mapping.surface === surface.id);
            if (mappings.length === 0) {
                continue;
            }
            const clear = new Key({ label: t('osc.clearSurface'), icon: 'trash-2' });
            clear.onPress(() => void engine().request('osc.clearMappings', { surface: surface.id }).catch(showError));
            this.mappingList.append(new Stack({ direction: 'row', gap: 8, align: 'center', children: [new Label({ text: surface.name, weight: 'medium' }), clear] }));
            for (const mapping of mappings) {
                const remove = new Key({ label: t('midi.deleteMapping'), icon: 'trash-2', iconOnly: true });
                remove.onPress(() => void engine().request('osc.deleteMapping', { id: mapping.id }).catch(showError));
                this.mappingList.append(new Stack({
                    direction: 'row',
                    gap: 8,
                    align: 'center',
                    classes: ['midi-mapping-row'],
                    children: [
                        new Label({ text: mapping.address, size: 'small' }),
                        new Label({ text: midiTargetText(mapping.target, this.memories), size: 'small', tone: 'secondary' }),
                        remove
                    ]
                }));
            }
        }
    }

    private setMonitor(on: boolean): void {
        this.monitoring = on;
        this.monitorKey.setState(on ? 'active' : 'normal');
        if (!on) {
            this.monitorList.element.replaceChildren();
        }
        void engine().request('osc.setMonitor', { on }).catch(showError);
    }

    /** Last messages first, at most 40 */
    private showTraffic(entries: OscMonitorEntry[]): void {
        if (!this.monitoring) {
            return;
        }
        for (const entry of entries) {
            const time = new Date(entry.time).toLocaleTimeString(undefined, { hour12: false });
            const value = entry.value === null ? '' : `, ${Math.round(entry.value * 1000) / 1000}`;
            const row = new Label({
                text: `${time}  ${entry.direction === 'in' ? t('midi.received') : t('midi.sent')}  ${entry.surface}  ${entry.address}${value}`,
                size: 'small',
                tone: entry.direction === 'in' ? 'primary' : 'secondary'
            });
            this.monitorList.element.prepend(row.element);
        }
        while (this.monitorList.element.childElementCount > 40) {
            this.monitorList.element.lastElementChild?.remove();
        }
    }
}
