/**
 * Commands to the clients by hand (25.4.1, decided by the human on
 * 2026-12-09): the scenes, chasers, cues, audio items, video presets and
 * mixer scenes of a directed project, each a key that sends the command to
 * its client at once. Only the clients that are linked can be reached.
 */

import { Dialog, Key, Label, Panel, SelectField, Stack, type KeyOptions } from '../../../shared/framework/ts/index.js';
import type { DirectedProject } from '../../../shared/direction/direction-clients.js';
import type { DirectedMethod } from '../../../shared/direction/direction.js';
import { askText } from '../../dialogs/ask-text.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';

/** A key that sends a command to the project */
function sender(project: string, label: string, method: DirectedMethod, params?: unknown, icon?: KeyOptions['icon']): Key {
    const key = new Key({ label, ...(icon === undefined ? {} : { icon }) });
    key.onPress(() => void engine().request('direction.send', { project, method, params }).catch(showError));
    return key;
}

/** A row with a name and the keys that act on it */
function row(name: string, ...keys: Key[]): Stack {
    return new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [new Label({ text: name, weight: 'medium' }), ...keys] });
}

/** The keys of a project, by what it has */
function controls(project: DirectedProject): Panel[] {
    const id = project.id;
    const definitions = project.definitions;
    const panels: Panel[] = [];
    const lights = definitions?.lights;
    if (lights !== undefined) {
        const panel = new Panel({ title: t('direction.hand.lights') });
        for (const [kind, items] of [['scene', lights.scenes], ['chaser', lights.chasers]] as const) {
            for (const item of items) {
                panel.append(row(item.name, sender(id, t('direction.hand.on'), 'memories.setActive', { kind, id: item.id, on: true }), sender(id, t('direction.hand.off'), 'memories.setActive', { kind, id: item.id, on: false })));
            }
        }
        if (lights.cues.length > 0) {
            panel.append(row(t('direction.hand.cues'), sender(id, t('direction.hand.back'), 'cues.back'), sender(id, t('direction.hand.go'), 'cues.go'), sender(id, t('direction.hand.release'), 'cues.release')));
        }
        panels.push(panel);
    }
    const audio = definitions?.audio;
    if (audio !== undefined) {
        const panel = new Panel({ title: t('direction.hand.audio') });
        for (const item of audio.items) {
            panel.append(row(item.name, sender(id, t('direction.hand.play'), 'audio.play', { id: item.id })));
        }
        panel.append(row(t('direction.hand.transport'), sender(id, t('direction.hand.previous'), 'audio.previous'), sender(id, t('direction.hand.pause'), 'audio.pause'), sender(id, t('direction.hand.stop'), 'audio.stop'), sender(id, t('direction.hand.next'), 'audio.next')));
        for (const mixer of audio.mixers) {
            const key = new Key({ label: t('direction.hand.recall') });
            key.onPress(() => void askText(mixer.name, [{ label: t('direction.hand.sceneNumber', { first: mixer.first, last: mixer.last }), value: String(mixer.first), maxLength: 4 }], t('direction.hand.recall')).then(async (values) => {
                const number = Number(values?.[0]);
                if (values !== null && Number.isInteger(number) && number >= mixer.first && number <= mixer.last) {
                    await engine().request('direction.send', { project: id, method: 'mixers.recall', params: { mixer: mixer.id, number } });
                }
            }).catch(showError));
            panel.append(row(mixer.name, key));
        }
        panels.push(panel);
    }
    const video = definitions?.video;
    if (video !== undefined) {
        const panel = new Panel({ title: t('direction.hand.video') });
        for (const surface of video.surfaces) {
            const presets = video.presets.filter((preset) => preset.surface === surface.id);
            panel.append(row(surface.name, ...presets.map((preset) => sender(id, preset.name, 'video.setPreview', { surface: surface.id, preset: preset.id })), sender(id, t('direction.hand.take'), 'video.take', { surface: surface.id }, 'play')));
        }
        panels.push(panel);
    }
    return panels;
}

export function openHandDialog(): void {
    const dialog = new Dialog({ title: t('direction.hand.title'), size: 'wide' });
    let projects: DirectedProject[] = [];
    const body = new Stack({ gap: 8, children: [] });
    const empty = new Label({ text: t('direction.hand.none'), size: 'small', tone: 'secondary' });
    const choose = new SelectField<string>({ ariaLabel: t('direction.hand.project'), options: [], value: '' });

    const render = (): void => {
        body.element.replaceChildren();
        const project = projects.find((item) => item.id === choose.value);
        if (project === undefined) {
            body.append(empty);
            return;
        }
        controls(project).forEach((panel) => body.append(panel));
    };
    choose.onChange(render);
    const close = new Key({ label: t('common.close'), state: 'active' });
    close.onPress(() => dialog.close());
    dialog.append(choose, body);
    dialog.addActions(close);
    dialog.onCancel(() => dialog.close());
    dialog.open();
    void Promise.all([engine().request('direction.getProjects'), engine().request('direction.getClients')]).then(([direction, clients]) => {
        // Only the projects whose client is linked can be commanded
        const linked = new Set(clients.projects.filter((item) => item.state === 'linked').map((item) => item.id));
        projects = direction.projects.filter((project) => linked.has(project.id) && project.definitions !== null);
        choose.setOptions(projects.map((project) => ({ value: project.id, label: project.name || project.id })), projects[0]?.id ?? '');
        render();
    }).catch(showError);
}
