/**
 * Settings of a track: name, folder, height, the client it directs (a
 * Direction) and, by kind, the audio output and volume, the video surface,
 * or the target of the automation;
 * the track can be deleted (a folder gives its tracks to its own parent).
 */

import { Dialog, Key, LinearSlider, NumberField, SelectField, Stack, TextField, Label } from '../../../shared/framework/ts/index.js';
import { TRACK_HEIGHT, type AutomationTarget, type Timeline, type Track } from '../../../shared/timeline/timeline.js';
import { t } from '../../i18n/i18n.js';
import type { EditorContext } from './editor-context.js';

/** Result of the dialog */
export type TrackDialogResult = { action: 'save'; track: Track } | { action: 'delete' };

function targetValue(target: AutomationTarget | null): string {
    if (target === null) {
        return '';
    }
    return target.kind === 'master' ? `master:${target.master}` : `${target.kind}:${target.id}`;
}

export function openTrackDialog(track: Track, timeline: Timeline, context: EditorContext): Promise<TrackDialogResult | null> {
    return new Promise((resolve) => {
        const dialog = new Dialog({ title: t('timeline.trackTitle', { kind: t(`timeline.kinds.${track.kind}`) }) });
        const name = new TextField({ label: t('patch.name'), value: track.name, maxLength: 60 });
        // A folder cannot go inside itself or one of its tracks
        const inside = (folderId: string): boolean => {
            let current: Track | undefined = timeline.tracks.find((item) => item.id === folderId);
            while (current !== undefined) {
                if (current.id === track.id) {
                    return true;
                }
                current = current.parent === null ? undefined : timeline.tracks.find((item) => item.id === current?.parent);
            }
            return false;
        };
        const folders = timeline.tracks.filter((item) => item.kind === 'folder' && !inside(item.id));
        const parent = new SelectField<string>({
            label: t('timeline.folder'),
            options: [{ value: '', label: t('timeline.noFolder') }, ...folders.map((folder) => ({ value: folder.id, label: folder.name }))],
            value: track.parent ?? ''
        });
        const height = new NumberField({ label: t('timeline.height'), value: track.height, min: TRACK_HEIGHT.min, max: TRACK_HEIGHT.max, unit: 'px' });
        const fields: Stack[] = [new Stack({ direction: 'row', gap: 8, wrap: true, children: [name, parent, height] })];

        const volume = new LinearSlider({ label: t('audio.volume'), value: track.volume });
        // What the track can use: this project, or what its client told
        const surfaceOptions = (client: string): Array<{ value: string; label: string }> => {
            const told = context.directed.find((project) => project.id === client)?.definitions?.video;
            return [{ value: '', label: t('timeline.noSurface') }, ...(client === '' ? context.video.surfaces : told?.surfaces ?? []).map((item) => ({ value: item.id, label: item.name }))];
        };
        const targetOptions = (client: string): Array<{ value: string; label: string }> => {
            const told = context.directed.find((project) => project.id === client)?.definitions?.lights;
            const groups = client === '' ? context.groups : told?.groups ?? [];
            const scenes = client === '' ? context.memories.scenes : told?.scenes ?? [];
            return [
                { value: '', label: t('timeline.noTarget') },
                // The masters are those of the desk of the client, always the same
                ...(['a', 'b', 'scene', 'grand'] as const).map((master) => ({ value: `master:${master}`, label: t(`grid.masters.${master}`) })),
                ...groups.map((group) => ({ value: `group:${group.id}`, label: t('timeline.groupTarget', { name: group.name }) })),
                ...scenes.map((scene) => ({ value: `scene:${scene.id}`, label: t('timeline.sceneTarget', { name: scene.name }) }))
            ];
        };
        const mixerOptions = (client: string): Array<{ value: string; label: string }> => {
            const told = context.directed.find((project) => project.id === client)?.definitions?.audio;
            return [{ value: '', label: t('mixers.none') }, ...(client === '' ? context.mixers : told?.mixers ?? []).map((item) => ({ value: item.id, label: item.name }))];
        };
        const output = new SelectField<string>({ label: t('video.surface'), options: surfaceOptions(track.client), value: track.output });
        const target = new SelectField<string>({ label: t('timeline.target'), options: targetOptions(track.client), value: targetValue(track.target) });
        const mixer = new SelectField<string>({ label: t('mixers.mixer'), options: mixerOptions(track.client), value: track.mixer });
        // The client the track directs: a folder has none; with no client directed there is nothing to choose
        const client = new SelectField<string>({
            label: t('timeline.client'),
            options: [{ value: '', label: t('timeline.ownProject') }, ...context.directed.map((project) => ({ value: project.id, label: project.name || project.id }))],
            value: context.directed.some((project) => project.id === track.client) ? track.client : ''
        });
        client.onChange((chosen) => {
            // What was chosen belongs to the other client
            output.setOptions(surfaceOptions(chosen), '');
            target.setOptions(targetOptions(chosen), '');
            mixer.setOptions(mixerOptions(chosen), '');
            volume.element.hidden = chosen !== '';
        });
        if (track.kind !== 'folder' && context.directed.length > 0) {
            fields.push(new Stack({ children: [client] }));
        }
        if (track.kind === 'mixer') {
            fields.push(new Stack({ children: [mixer] }));
        } else if (track.kind === 'audio') {
            fields.push(new Stack({ direction: 'row', gap: 8, wrap: true, align: 'end', children: [new Stack({ gap: 8, classes: ['clip-dialog__slider'], children: [new Label({ text: t('audio.volume'), size: 'small' }), volume] })] }));
        } else if (track.kind === 'video') {
            fields.push(new Stack({ children: [output] }));
        } else if (track.kind === 'automation') {
            fields.push(new Stack({ children: [target] }));
        }
        dialog.append(...fields);

        const finish = (result: TrackDialogResult | null): void => {
            dialog.close();
            resolve(result);
        };
        const readTarget = (): AutomationTarget | null => {
            const [kind, id] = target.value.split(':');
            if (kind === 'master') {
                return { kind: 'master', master: id as 'a' | 'b' | 'scene' | 'grand' };
            }
            return kind === 'group' || kind === 'scene' ? { kind, id } : null;
        };
        const remove = new Key({ label: t('timeline.deleteTrack'), icon: 'trash-2', armed: true });
        const cancel = new Key({ label: t('common.cancel') });
        const apply = new Key({ label: t('common.apply'), state: 'active' });
        remove.onPress(() => finish({ action: 'delete' }));
        cancel.onPress(() => finish(null));
        apply.onPress(() => finish({
            action: 'save',
            track: {
                ...track,
                name: name.value.trim() || track.name,
                parent: parent.value === '' ? null : parent.value,
                height: Math.round(height.value / 8) * 8,
                volume: volume.value,
                client: track.kind === 'folder' ? '' : client.value,
                output: output.value,
                mixer: track.kind === 'mixer' ? mixer.value : track.mixer,
                target: track.kind === 'automation' ? readTarget() : track.target
            }
        }));
        dialog.addActions(remove, cancel, apply);
        dialog.onCancel(() => finish(null));
        dialog.open();
        name.focus();
    });
}
