/**
 * Controls of the video switcher: the transition (kind, direction, color and
 * time), shared by every window, Take on the chosen surface or on all, and the
 * T-bar of the chosen surface, moved by hand. Take and T-bar can be driven by
 * MIDI.
 */

import { ChoiceKeys, Fader, Key, NumberField, Panel, RangeInput, Stack } from '../../../shared/framework/ts/index.js';
import { MAX_TRANSITION_SECONDS, TRANSITION_DIRECTIONS, TRANSITION_KINDS, DEFAULT_TRANSITION, type SwitcherSettings, type TransitionDirection, type TransitionKind } from '../../../shared/video/transition.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { markMidi } from '../../midi/midi-target.js';
import { bindControlValue } from '../../preferences/control-values.js';
import { engine } from '../../transport/engine.js';
import { ColorSwatch } from '../matrices/color-swatch.js';

export class SwitcherControls extends Panel {
    private settings: SwitcherSettings = DEFAULT_TRANSITION;
    private readonly kind: ChoiceKeys<TransitionKind>;
    private readonly direction: ChoiceKeys<TransitionDirection>;
    private readonly color: ColorSwatch;
    private readonly duration: NumberField;
    private readonly take: Key;
    private readonly bar: Fader;
    private surface: string | null = null;

    constructor() {
        super({ title: t('video.transition'), classes: ['switcher-controls'] });
        this.kind = new ChoiceKeys<TransitionKind>({
            ariaLabel: t('video.transition'),
            options: TRANSITION_KINDS.map((value) => ({ value, label: t(`video.transitions.${value}`) })),
            value: this.settings.kind
        });
        this.direction = new ChoiceKeys<TransitionDirection>({
            ariaLabel: t('matrices.direction'),
            options: TRANSITION_DIRECTIONS.map((value) => ({ value, label: t(`matrices.directions.${value}`) })),
            value: this.settings.direction
        });
        this.color = new ColorSwatch(t('video.dipColor'), this.settings.color);
        this.duration = new NumberField({ ariaLabel: t('video.transitionTime'), value: this.settings.duration, min: 0, max: MAX_TRANSITION_SECONDS, decimals: 1, unit: 's' });
        this.kind.onChange((kind) => this.change({ kind }));
        this.direction.onChange((direction) => this.change({ direction }));
        this.color.onChange((color) => this.change({ color }));
        this.duration.onChange((duration) => this.change({ duration }));

        this.take = new Key({ label: t('video.take'), size: 'large' });
        this.take.onPress(() => this.sendTake(this.surface));
        const takeAll = new Key({ label: t('video.takeAll') });
        takeAll.onPress(() => this.sendTake(null));
        markMidi(takeAll, { kind: 'switcher', action: 'take', surface: '' }, 'button');

        this.bar = new Fader({ label: t('video.tbar'), value: 0, size: 'compact' });
        const input = new RangeInput(this.bar, { label: t('video.tbar') });
        this.track(bindControlValue('fader', this.bar, { input }));
        this.track(this.bar.onChange((position) => {
            if (this.surface !== null) {
                void engine().request('video.setBar', { surface: this.surface, position }).catch(showError);
            }
        }));

        this.append(new Stack({
            direction: 'row',
            gap: 12,
            align: 'end',
            wrap: true,
            children: [
                new Stack({ gap: 8, children: [this.kind, this.direction, new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [this.color, this.duration] })] }),
                new Stack({ direction: 'row', gap: 8, align: 'end', children: [takeAll, this.take] }),
                new Stack({ gap: 4, align: 'center', children: [this.bar, input] })
            ]
        }));
        this.track(engine().on('video.transitionChanged', ({ settings }) => this.apply(settings)));
        void engine().request('video.getTransition').then((settings) => this.apply(settings)).catch(showError);
    }

    /** Chooses the surface of Take and of the T-bar */
    setSurface(surface: string | null, position: number): void {
        if (surface !== this.surface && surface !== null) {
            markMidi(this.take, { kind: 'switcher', action: 'take', surface }, 'button');
            markMidi(this.bar, { kind: 'switcher', action: 'bar', surface }, 'level');
        }
        this.surface = surface;
        this.element.hidden = surface === null;
        this.setPosition(position);
    }

    /** Position of the T-bar of the surface, also moved by MIDI or another window */
    setPosition(position: number): void {
        if (Math.abs(this.bar.value - position) > 0.004) {
            this.bar.setValue(position);
        }
    }

    private apply(settings: SwitcherSettings): void {
        this.settings = settings;
        this.kind.setValue(settings.kind);
        this.direction.setValue(settings.direction);
        this.color.setColor(settings.color);
        if (Math.abs(this.duration.value - settings.duration) > 0.05) {
            this.duration.setValue(settings.duration);
        }
        this.direction.element.hidden = settings.kind !== 'wipe' && settings.kind !== 'slide';
        this.color.element.hidden = settings.kind !== 'dip';
        this.duration.element.hidden = settings.kind === 'cut';
    }

    private change(update: Partial<SwitcherSettings>): void {
        this.apply({ ...this.settings, ...update });
        void engine().request('video.setTransition', { settings: this.settings }).catch(showError);
    }

    private sendTake(surface: string | null): void {
        void engine().request('video.take', surface === null ? {} : { surface }).catch(showError);
    }
}
