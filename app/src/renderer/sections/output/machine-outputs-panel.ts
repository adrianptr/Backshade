/**
 * I/O section, in a session: which machine has each output of the show. A
 * node takes and leaves them; those nobody took are the master's, and an
 * output taken must be left before another machine takes it. Those of a node
 * that fell are driven by nobody until taken, or taken back by the master
 * when the network reaches them (universes with Art-Net, network mixers).
 * A node chooses on which of its screens each video output it took goes, and
 * on which of its audio devices each sound output.
 */

import { Key, Label, Panel, SelectField, Stack } from '../../../shared/framework/ts/index.js';
import type { EngineMethods } from '../../../shared/transport/engine-api.js';
import type { SessionState } from '../../../shared/session/session.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { outputNames } from '../../session/output-names.js';
import { canEdit } from '../../show/edit-access.js';
import { engine } from '../../transport/engine.js';

/** The audio player and the audio tracks */
const isSound = (key: string): boolean => key === 'player' || key.startsWith('track:');

export class MachineOutputsPanel extends Panel {
    private list = new Stack({ classes: ['output-table__list'] });
    private session: SessionState | null = null;
    private names = new Map<string, string>();
    /** Video outputs that are off in the show */
    private off = new Set<string>();
    /** Node: its screens and those chosen */
    private screens: EngineMethods['hardware.getDisplays']['result'] = { displays: [], chosen: {} };
    private sound: EngineMethods['hardware.getAudio']['result'] = { devices: [], chosen: {} };
    /** What the rows show now, so they are made again only on a change */
    private shown = '';

    constructor() {
        super({ title: t('machineOutputs.title'), classes: ['machine-outputs-panel'] });
        this.element.hidden = true;
        this.append(new Label({ text: t('machineOutputs.hint'), tone: 'secondary', size: 'small' }), this.list);
        this.track(engine().on('session.changed', ({ state }) => {
            this.session = state;
            void this.loadScreens();
        }));
        this.track(engine().on('video.changed', () => void this.load()));
        this.track(engine().on('mixers.changed', () => void this.load()));
        this.track(engine().on('timeline.changed', () => void this.load()));
        void engine().request('session.getState').then((state) => {
            this.session = state;
            void this.loadScreens();
        }).catch(showError);
    }

    /** Reads the outputs of the show again */
    async load(): Promise<void> {
        this.names = await outputNames();
        // An operator who may not see the video does not know which are off
        const video = await engine().request('video.get').catch(() => null);
        this.off = new Set((video?.outputs ?? []).filter((output) => !output.enabled).map((output) => `video:${output.id}`));
        await this.loadScreens();
    }

    private async loadScreens(): Promise<void> {
        if (this.session?.role === 'node') {
            this.screens = await engine().request('hardware.getDisplays').catch(() => this.screens);
            // Listed only when a sound output is taken: it opens the player of the computer
            const operator = this.session.operator?.name;
            if (this.session.outputs.some((item) => item.operator === operator && isSound(item.key))) {
                this.sound = await engine().request('hardware.getAudio').catch(() => this.sound);
            }
        }
        this.render();
    }

    private render(): void {
        const state = this.session;
        this.element.hidden = state === null || state.role === 'none';
        // Not at every measure of the latency: an open list of screens stays open
        const next = JSON.stringify(state === null ? null : [state.role, state.outputs, state.free, state.reclaimable, state.lost, [...this.names], [...this.off], this.screens, this.sound]);
        if (next === this.shown) {
            return;
        }
        this.shown = next;
        this.list.destroy();
        this.list = new Stack({ classes: ['output-table__list'] });
        this.append(this.list);
        if (state === null || state.role === 'none') {
            return;
        }
        for (const [key, name] of this.names) {
            this.list.append(this.row(state, key, name));
        }
    }

    private row(state: SessionState, key: string, name: string): Stack {
        const holder = state.outputs.find((item) => item.key === key);
        const own = state.role === 'node' && holder !== undefined && holder.operator === state.operator?.name;
        const lost = holder === undefined && state.free.includes(key);
        const where = holder !== undefined
            ? own ? t('machineOutputs.here') : t('machineOutputs.heldBy', { operator: holder.operator, machine: holder.machine })
            : lost ? t('machineOutputs.free') : t('machineOutputs.master');
        const place = this.off.has(key) ? t('machineOutputs.off', { place: where }) : where;
        const cells = [
            new Label({ text: name, size: 'small' }),
            new Label({ text: place, size: 'small', tone: holder === undefined && !lost ? 'secondary' : 'accent' })
        ];
        const row = new Stack({ direction: 'row', classes: ['output-table__row', 'machine-table__row'], children: [
            cells[0],
            own && (key.startsWith('video:') || isSound(key)) && canEdit('output')
                ? new Stack({ direction: 'row', gap: 12, align: 'center', children: [cells[1], isSound(key) ? this.audioField(key) : this.screenField(key.slice('video:'.length))] })
                : cells[1]
        ] });
        if (state.role === 'node' && !state.lost && (holder === undefined || own) && canEdit('output')) {
            const press = new Key({ label: t(own ? 'machineOutputs.leave' : 'machineOutputs.take'), ...(own ? { state: 'active' as const } : {}) });
            press.onPress(() => void engine().request('hardware.take', { key, take: !own }).catch(showError));
            row.append(press);
        } else if (state.role === 'master' && state.reclaimable.includes(key) && canEdit('output')) {
            const press = new Key({ label: t('machineOutputs.reclaim') });
            press.onPress(() => void engine().request('hardware.reclaim', { key }).catch(showError));
            row.append(press);
        }
        return row;
    }

    /** Audio device of this node for a sound output it took */
    private audioField(output: string): SelectField<string> {
        const chosen = this.sound.chosen[output] ?? '';
        const options = [
            { value: '', label: t('machineOutputs.screenAuto') },
            ...this.sound.devices.map((device) => ({ value: device.id, label: device.label }))
        ];
        if (chosen !== '' && !this.sound.devices.some((device) => device.id === chosen)) {
            options.push({ value: chosen, label: t('machineOutputs.deviceMissing') });
        }
        const field = new SelectField<string>({ label: t('machineOutputs.deviceLabel'), options, value: chosen });
        field.onChange((device) => void engine().request('hardware.setAudio', { output, device }).then(() => this.loadScreens()).catch(showError));
        return field;
    }

    /** Screen of this node for a video output it took */
    private screenField(output: string): SelectField<string> {
        const chosen = this.screens.chosen[output] ?? '';
        const options = [
            { value: '', label: t('machineOutputs.screenAuto') },
            ...this.screens.displays.map((display) => ({ value: display.id, label: t('machineOutputs.screen', { name: display.label, width: display.width, height: display.height }) }))
        ];
        // A screen chosen and not connected stays listed
        if (chosen !== '' && !this.screens.displays.some((display) => display.id === chosen)) {
            options.push({ value: chosen, label: t('machineOutputs.screenMissing') });
        }
        const field = new SelectField<string>({ label: t('machineOutputs.screenLabel'), options, value: chosen });
        field.onChange((display) => void engine().request('hardware.setDisplay', { output, display }).then(() => this.loadScreens()).catch(showError));
        return field;
    }
}
