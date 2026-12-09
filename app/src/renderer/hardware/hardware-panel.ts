/**
 * Hardware map of the open project on this computer: the screen of each
 * video output, the device of the audio player and tracks, the Art-Net
 * destination of the universes and the address of the mixers. Only the
 * outputs of the contexts of the project are listed. Every change is saved
 * on the computer at once.
 */

import { ChoiceKeys, Component, create, Key, Label, NumberField, SelectField, Stack, TextField } from '../../shared/framework/ts/index.js';
import { PLAYER_BUS_KEY, trackBusKey, type HardwareMap, type MixerPlace, type VideoPlace } from '../../shared/hardware/hardware-map.js';
import { formatPortAddress } from '../../shared/output/output-config.js';
import { DENSITY_LIMITS, DENSITY_UNITS, outputPixels, type DensityUnit } from '../../shared/video/surface.js';
import type { VideoOutputConfig } from '../../shared/video/video.js';
import type { ShowMixer } from '../../shared/mixers/mixers.js';
import { showError } from '../dialogs/show-error.js';
import { t } from '../i18n/i18n.js';
import { openDestinationDialog } from '../sections/output/universe-dialog.js';
import { showCovers } from '../show/operator-store.js';
import { engine } from '../transport/engine.js';

interface Names {
    video: VideoOutputConfig[];
    audio: Array<{ id: string; name: string }>;
    mixers: ShowMixer[];
}

/** One row of the map: its name and its fields */
function row(name: string, fields: Component[]): Stack {
    return new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', classes: ['hardware-row'], children: [new Label({ text: name, weight: 'medium' }), ...fields] });
}

function group(title: string, rows: Stack[]): Stack {
    return new Stack({ gap: 8, children: [new Label({ text: title, tone: 'secondary', size: 'small' }), ...rows] });
}

export class HardwarePanel extends Component<HTMLDivElement> {
    private content: Stack | null = null;
    private map: HardwareMap | null = null;
    /** Simple surfaces */
    private simple = new Set<string>();
    private version = 0;

    constructor() {
        super(create('div', { classes: ['hardware-panel'] }));
        this.track(engine().on('hardware.changed', () => void this.load()));
        for (const event of ['video.changed', 'audio.changed', 'timeline.changed', 'mixers.changed', 'patch.changed', 'output.configChanged', 'show.changed'] as const) {
            this.track(engine().on(event, () => void this.load()));
        }
        // Devices plugged in or out: the missing ones are told at once
        const devicesChanged = (): void => void this.load();
        navigator.mediaDevices?.addEventListener('devicechange', devicesChanged);
        this.track(() => navigator.mediaDevices?.removeEventListener('devicechange', devicesChanged));
        this.track(() => this.content?.destroy());
        void this.load();
    }

    /** The map shown, to save it as it is */
    async confirm(): Promise<void> {
        if (this.map !== null) {
            await engine().request('hardware.setMap', { map: this.map });
        }
    }

    private async load(): Promise<void> {
        const version = ++this.version;
        try {
            const [{ map }, video, timelines, mixers] = await Promise.all([
                engine().request('hardware.getMap'),
                engine().request('video.get'),
                engine().request('timeline.list'),
                engine().request('mixers.get')
            ]);
            const [displays, devices, midi] = await Promise.all([
                engine().request('video.listDisplays'),
                engine().request('audio.listDevices'),
                engine().request('midi.getState')
            ]);
            if (version !== this.version) {
                return;
            }
            const tracks = timelines.timelines.flatMap((timeline) => timeline.tracks.filter((track) => track.kind === 'audio')
                .map((track) => ({ id: trackBusKey(track.id), name: `${timeline.name}: ${track.name}` })));
            this.map = map;
            this.simple = new Set(video.surfaces.filter((surface) => surface.simple !== undefined).map((surface) => surface.id));
            this.render(map, {
                video: video.outputs,
                audio: [{ id: PLAYER_BUS_KEY, name: t('hardware.player') }, ...tracks],
                mixers: mixers.mixers
            }, {
                displays: [{ value: '', label: t('video.mainDisplay') }, ...displays.map((item) => ({ value: item.id, label: `${item.label} (${item.width} x ${item.height})` }))],
                devices: [{ value: '', label: t('audio.defaultOutput') }, ...devices.map((item) => ({ value: item.id, label: item.label || item.id }))],
                midi: [...new Set(midi.devices.filter((device) => device.kind === 'output').map((device) => device.name))]
            });
        } catch (error) {
            await showError(error);
        }
    }

    private async save(change: (map: HardwareMap) => void): Promise<void> {
        if (this.map === null) {
            return;
        }
        change(this.map);
        try {
            await engine().request('hardware.setMap', { map: this.map });
        } catch (error) {
            await showError(error);
        }
    }

    private render(map: HardwareMap, names: Names, choices: { displays: Array<{ value: string; label: string }>; devices: Array<{ value: string; label: string }>; midi: string[] }): void {
        this.content?.destroy();
        const groups: Stack[] = [];
        if ((showCovers('video') || showCovers('gobo')) && names.video.length > 0) {
            groups.push(group(t('hardware.video'), names.video.map((output) => this.videoRow(output, map.video[output.id], choices.displays))));
        }
        if (showCovers('audio')) {
            groups.push(group(t('hardware.audio'), names.audio.map(({ id, name }) => {
                // A device saved and not connected now stays listed, so it is not lost by looking
                const value = map.audio[id] ?? '';
                const options = choices.devices.some((item) => item.value === value) ? choices.devices : [...choices.devices, { value, label: t('hardware.missing') }];
                const select = new SelectField<string>({ ariaLabel: name, options, value });
                select.onChange((device) => void this.save((next) => {
                    next.audio[id] = device;
                }));
                return row(name, [select]);
            })));
        }
        const universes = Object.entries(map.universes);
        if (showCovers('lights') && universes.length > 0) {
            groups.push(group(t('hardware.universes'), universes.map(([universe, place]) => {
                const where = place.transport === 'unicast' ? place.targets.join(', ') : t('output.broadcast');
                const edit = new Key({ label: t('hardware.change'), icon: 'pencil' });
                edit.onPress(() => openDestinationDialog(Number(universe), place, (next) => void this.save((current) => {
                    current.universes[universe] = next;
                })));
                return row(t('output.universeTitle', { number: Number(universe) }), [new Label({ text: `${formatPortAddress(place.portAddress)}, ${where}`, tone: 'secondary', size: 'small' }), edit]);
            })));
        }
        if (showCovers('audio') && names.mixers.length > 0) {
            groups.push(group(t('hardware.mixers'), names.mixers.map((mixer) => this.mixerRow(mixer, map.mixers[mixer.id], choices.midi))));
        }
        this.content = new Stack({ gap: 12, children: groups.length > 0 ? groups : [new Label({ text: t('hardware.none'), tone: 'secondary', size: 'small' })] });
        this.content.mount(this.element);
    }

    /** Screen and window of an output, and its pixel density; a virtual one has the density only */
    private videoRow(output: VideoOutputConfig, place: VideoPlace | undefined, displays: Array<{ value: string; label: string }>): Stack {
        const current: VideoPlace = place ?? { display: '', fullscreen: true, x: 0, y: 0, density: output.density };
        const set = (changes: Partial<VideoPlace>): void => void this.save((map) => {
            map.video[output.id] = { ...(map.video[output.id] ?? current), ...changes };
        });
        const value = new NumberField({ label: t('hardware.density'), value: current.density.value, min: DENSITY_LIMITS.min, max: DENSITY_LIMITS.max, decimals: 3 });
        const unit = new SelectField<DensityUnit>({ label: t('hardware.densityUnit'), options: DENSITY_UNITS.map((item) => ({ value: item, label: t(`hardware.densityUnits.${item}`) })), value: current.density.unit });
        value.onChange((next) => set({ density: { value: next, unit: unit.value } }));
        unit.onChange((next) => set({ density: { value: value.value, unit: next } }));
        const pixels = outputPixels({ area: output.area, density: current.density });
        const result = new Label({ text: t('hardware.pixels', pixels), tone: 'secondary', size: 'small' });
        // A simple surface needs no density: only its screen
        const density: Component[] = this.simple.has(output.surface) ? [] : [value, unit, result];
        if (output.kind === 'virtual') {
            return row(output.name, density);
        }
        const options = displays.some((item) => item.value === current.display) ? displays : [...displays, { value: current.display, label: t('hardware.missing') }];
        const display = new SelectField<string>({ label: t('video.display'), options, value: current.display });
        display.onChange((next) => set({ display: next }));
        const fullscreen = new ChoiceKeys<'no' | 'yes'>({
            label: t('video.fullscreen'),
            options: [{ value: 'no', label: t('matrix.snakeNo') }, { value: 'yes', label: t('matrix.snakeYes') }],
            value: current.fullscreen ? 'yes' : 'no'
        });
        const fields: Component[] = [display, fullscreen, ...density];
        if (!current.fullscreen) {
            for (const [key, label] of [['x', 'X'], ['y', 'Y']] as const) {
                const field = new NumberField({ label, value: current[key], min: 0, max: 16384 });
                field.onChange((next) => set({ [key]: next }));
                fields.push(field);
            }
        }
        fullscreen.onChange((next) => set({ fullscreen: next === 'yes' }));
        return row(output.name, fields);
    }

    private mixerRow(mixer: ShowMixer, place: MixerPlace | undefined, midiPorts: string[]): Stack {
        const current: MixerPlace = place ?? { host: mixer.host, port: mixer.port, midiDevice: mixer.midiDevice };
        const set = (changes: Partial<MixerPlace>): void => void this.save((map) => {
            map.mixers[mixer.id] = { ...(map.mixers[mixer.id] ?? current), ...changes };
        });
        if (mixer.model === 'midi') {
            const names = current.midiDevice === '' || midiPorts.includes(current.midiDevice) ? midiPorts : [...midiPorts, current.midiDevice];
            const select = new SelectField<string>({ label: t('mixers.midiDevice'), options: ['', ...names].map((name) => ({ value: name, label: name })), value: current.midiDevice });
            select.onChange((midiDevice) => set({ midiDevice }));
            return row(mixer.name, [select]);
        }
        const host = new TextField({ label: t('mixers.host'), value: current.host, maxLength: 253 });
        host.onChange((value) => set({ host: value.trim() }));
        const port = new NumberField({ label: t('mixers.port'), value: current.port, min: 1, max: 65535 });
        port.onChange((value) => set({ port: Math.round(value) }));
        return row(mixer.name, [host, port]);
    }
}
