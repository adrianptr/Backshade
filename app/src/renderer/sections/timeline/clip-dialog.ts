/**
 * Adds or changes a clip: what it plays (by kind of track), name, start,
 * length, offset into the file, fades and, for audio, the volume. A video
 * clip sends a preset, its fades being the transitions in and out. A new
 * audio clip takes the length of its file.
 */

import { MIXER_PROFILES } from '../../../shared/mixers/mixers.js';
import { Dialog, Key, Label, LinearSlider, NumberField, SelectField, Stack, TextField } from '../../../shared/framework/ts/index.js';
import { mediaUrl } from '../../show/show-media.js';
import type { Clip, ClipSource, Track } from '../../../shared/timeline/timeline.js';
import { t } from '../../i18n/i18n.js';
import type { EditorContext } from './editor-context.js';

/** Result of the dialog */
export type ClipDialogResult = { action: 'save'; clip: Clip } | { action: 'delete' };

/**
 * Length of a media file, in seconds; null when it cannot be read.
 */
export function mediaDuration(file: string, kind: 'audio'): Promise<number | null> {
    return new Promise((resolve) => {
        const element = document.createElement(kind);
        element.preload = 'metadata';
        element.onloadedmetadata = () => resolve(Number.isFinite(element.duration) ? element.duration : null);
        element.onerror = () => resolve(null);
        element.src = mediaUrl(file);
    });
}

/** Value of the source select of a clip */
function sourceValue(source: ClipSource): string {
    switch (source.kind) {
        case 'scene': return `scene:${source.id}`;
        case 'chaser': return `chaser:${source.id}`;
        case 'efx': return `efx:${source.id}`;
        case 'audio': return `audio:${source.file}`;
        case 'item': return `item:${source.item}`;
        case 'mixer': return `mixer:${source.number}`;
        case 'preset': return `preset:${source.preset}`;
    }
}

/**
 * Opens the dialog.
 * @param isNew - The clip is being added
 */
export function openClipDialog(track: Track, clip: Clip, isNew: boolean, context: EditorContext): Promise<ClipDialogResult | null> {
    return new Promise((resolve) => {
        const dialog = new Dialog({ title: isNew ? t('timeline.addClip') : t('timeline.clip') });
        const options: Array<{ value: string; label: string }> = [];
        // A track of a client offers what the client told in its definitions
        const remote = track.client !== '';
        const told = context.directed.find((project) => project.id === track.client)?.definitions ?? null;
        const items = told?.audio?.items ?? [];
        if (remote) {
            if (track.kind === 'light') {
                options.push(...(told?.lights?.scenes ?? []).map((scene) => ({ value: `scene:${scene.id}`, label: `S${scene.slot} ${scene.name}` })));
                options.push(...(told?.lights?.chasers ?? []).map((chaser) => ({ value: `chaser:${chaser.id}`, label: `C${chaser.slot} ${chaser.name}` })));
                options.push(...(told?.lights?.efx ?? []).map((item) => ({ value: `efx:${item.id}`, label: `E${item.slot} ${item.name}` })));
            } else if (track.kind === 'audio') {
                options.push(...items.map((item) => ({ value: `item:${item.id}`, label: item.name })));
            } else if (track.kind === 'video') {
                options.push(...(told?.video?.presets ?? []).filter((preset) => preset.surface === track.output).map((preset) => ({ value: `preset:${preset.id}`, label: preset.name })));
            }
        } else if (track.kind === 'light') {
            options.push(...context.memories.scenes.map((scene) => ({ value: `scene:${scene.id}`, label: `S${scene.slot} ${scene.name}` })));
            options.push(...context.memories.chasers.map((chaser) => ({ value: `chaser:${chaser.id}`, label: `C${chaser.slot} ${chaser.name}` })));
            options.push(...context.efx.map((item) => ({ value: `efx:${item.id}`, label: `E${item.slot} ${item.name}` })));
        } else if (track.kind === 'audio') {
            options.push(...context.media.filter((item) => item.kind === 'audio').map((item) => ({ value: `audio:${item.file}`, label: item.name })));
        } else if (track.kind === 'video') {
            options.push(...context.video.presets.filter((preset) => preset.surface === track.output).map((preset) => ({ value: `preset:${preset.id}`, label: preset.name })));
        }
        const source = new SelectField<string>({ label: t('timeline.source'), options, value: sourceValue(clip.source) || options[0]?.value || '' });
        // Mixer tracks: the number of the scene of the mixer of the track
        const model = (remote ? told?.audio?.mixers : context.mixers)?.find((item) => item.id === track.mixer)?.model ?? 'osc';
        const range = MIXER_PROFILES[model];
        const sceneNumber = new NumberField({
            label: t('mixers.scene'),
            value: Math.min(range.last, Math.max(range.first, clip.source.kind === 'mixer' ? clip.source.number : range.first)),
            min: range.first,
            max: range.last
        });
        const isMixer = track.kind === 'mixer';
        /** Clips that recall something at their start: no offset or fades */
        const recalls = isMixer;
        const hasSource = isMixer || options.length > 0;
        const name = new TextField({ label: t('patch.name'), value: clip.name, maxLength: 60 });
        const seconds = (label: string, value: number, min = 0): NumberField => new NumberField({ label, value, min, max: 4 * 3600, decimals: 2, unit: 's' });
        const start = seconds(t('timeline.start'), clip.start);
        const duration = seconds(t('timeline.length'), clip.duration, 0.05);
        const offset = seconds(t('timeline.offset'), clip.offset);
        const fadeIn = seconds(t('memories.fadeIn'), clip.fadeIn);
        const fadeOut = seconds(t('memories.fadeOut'), clip.fadeOut);
        const volume = new LinearSlider({ label: t('audio.volume'), value: clip.source.kind === 'audio' ? clip.source.volume : 1 });
        // The offset and volume of a client belong to its playlist item
        offset.element.hidden = track.kind !== 'audio' || remote;
        fadeIn.element.hidden = recalls;
        fadeOut.element.hidden = recalls;

        const slider = (label: string, control: LinearSlider): Stack => new Stack({ gap: 8, classes: ['clip-dialog__slider'], children: [new Label({ text: label, size: 'small' }), control] });
        dialog.append(
            isMixer ? sceneNumber : options.length === 0 ? new Label({ text: t(`timeline.noSources.${track.kind as 'light' | 'audio' | 'video'}`), tone: 'secondary', size: 'small' }) : source,
            name,
            new Stack({ direction: 'row', gap: 8, wrap: true, children: [start, duration, offset] }),
            new Stack({ direction: 'row', gap: 8, wrap: true, children: [fadeIn, fadeOut] }),
            ...(track.kind === 'audio' && !remote ? [slider(t('audio.volume'), volume)] : [])
        );

        // A new audio or video clip takes the length of its file
        // A new clip of a playlist item of a client takes the length of the item
        const itemLength = (value: string): void => {
            const length = items.find((item) => item.id === value.slice('item:'.length))?.duration;
            if (isNew && value.startsWith('item:') && length !== null && length !== undefined) {
                duration.setValue(length);
            }
        };
        source.onChange((value) => {
            itemLength(value);
            const [kind, ...rest] = value.split(':');
            if (isNew && kind === 'audio') {
                void mediaDuration(rest.join(':'), kind).then((length) => {
                    if (length !== null) {
                        duration.setValue(length);
                    }
                });
            }
        });
        if (isNew && options.length > 0) {
            itemLength(source.value);
            const [kind, ...rest] = source.value.split(':');
            if (kind === 'audio') {
                void mediaDuration(rest.join(':'), kind).then((length) => {
                    if (length !== null) {
                        duration.setValue(length);
                    }
                });
            }
        }

        const chosenSource = (): ClipSource | null => {
            if (isMixer) {
                return { kind: 'mixer', number: sceneNumber.value };
            }
            const value = source.value;
            const at = value.indexOf(':');
            const kind = value.slice(0, at);
            const rest = value.slice(at + 1);
            if (value === '') {
                return null;
            }
            if (kind === 'scene' || kind === 'chaser' || kind === 'efx') {
                return { kind, id: rest };
            }
            if (kind === 'audio') {
                return { kind: 'audio', file: rest, volume: volume.value };
            }
            if (kind === 'item') {
                return { kind: 'item', item: rest };
            }
            return { kind: 'preset', preset: rest };
        };

        const finish = (result: ClipDialogResult | null): void => {
            dialog.close();
            resolve(result);
        };
        const cancel = new Key({ label: t('common.cancel') });
        const apply = new Key({ label: isNew ? t('grid.add') : t('common.apply'), state: 'active' });
        apply.setDisabled(!hasSource);
        cancel.onPress(() => finish(null));
        apply.onPress(() => {
            const next = chosenSource();
            if (next === null) {
                return;
            }
            const length = Math.max(0.05, duration.value);
            finish({
                action: 'save',
                clip: {
                    ...clip,
                    source: next,
                    name: name.value.trim(),
                    start: start.value,
                    duration: length,
                    offset: offset.value,
                    fadeIn: Math.min(fadeIn.value, length),
                    fadeOut: Math.min(fadeOut.value, length)
                }
            });
        });
        if (!isNew) {
            const remove = new Key({ label: t('common.delete'), icon: 'trash-2', armed: true });
            remove.onPress(() => finish({ action: 'delete' }));
            dialog.addActions(remove);
        }
        dialog.addActions(cancel, apply);
        dialog.onCancel(() => finish(null));
        dialog.open();
    });
}
