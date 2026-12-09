/**
 * Clients of a Direction (25.2.2): the projects it directs, with the state of
 * the link to their clients, the instances found on the network that can be
 * directed (entering with the PIN of one of their operators), and the files
 * of definitions to program before the clients are there. A project whose
 * definitions have no client on the network is marked.
 */

import { Dialog, Key, Label, Panel, Stack } from '../../../shared/framework/ts/index.js';
import type { ClientPlace } from '../../../shared/direction/direction-clients.js';
import type { DirectedClientInfo, DirectedList } from '../../../shared/direction/direction-state.js';
import { askChoice } from '../../dialogs/ask-choice.js';
import { askPin } from '../../dialogs/ask-pin.js';
import { showError } from '../../dialogs/show-error.js';
import { pickFiles } from '../../files/file-dialogs.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';

/** Names of the contexts of a project, in one line */
function contextNames(contexts: readonly string[]): string {
    return contexts.map((context) => t(`contexts.names.${context}` as never)).join(', ');
}

export function openClientsDialog(): void {
    const dialog = new Dialog({ title: t('direction.clients'), size: 'wide' });
    const projects = new Panel({ title: t('direction.directed') });
    const available = new Panel({ title: t('direction.available') });
    let list: DirectedList = { projects: [], available: [] };
    let stopped = false;

    /** Enters a client with a PIN and directs its project */
    const associate = async (place: ClientPlace): Promise<void> => {
        const pin = await askPin(t('direction.associateTitle', { name: place.name }), t('direction.pinHint'));
        if (pin !== null) {
            try {
                list = await engine().request('direction.associate', { address: place.address, port: place.port, name: place.name, pin });
                render();
            } catch (error) {
                await showError(error);
            }
        }
    };

    const projectRow = (project: DirectedClientInfo): Stack => {
        const state = project.state === 'linked' ? t('direction.states.linked', { name: project.client?.name ?? '' })
            : t(`direction.states.${project.state}` as never, { name: project.client?.name ?? '' });
        const reason = project.state === 'refused' && project.reason !== undefined ? ` (${t(`direction.reasons.${project.reason}` as never)})` : '';
        const keys: Key[] = [];
        // Several instances of the project: the operator chooses which one
        if (project.state === 'found' || project.state === 'ambiguous' || project.state === 'refused' || (project.state === 'absent' && project.client !== null)) {
            for (const candidate of project.candidates) {
                const key = new Key({ label: project.candidates.length > 1 ? t('direction.associateWith', { name: candidate.name }) : t('direction.associate') });
                key.onPress(() => void associate(candidate));
                keys.push(key);
            }
        }
        if (project.client !== null) {
            const leave = new Key({ label: t('direction.dissociate') });
            leave.onPress(() => void engine().request('direction.dissociate', { id: project.id }).then((next) => {
                list = next;
                render();
            }).catch(showError));
            keys.push(leave);
        }
        const remove = new Key({ label: t('common.delete'), icon: 'trash-2', armed: true });
        remove.onPress(() => void askChoice(t('direction.removeTitle'), t('direction.removeConfirm', { name: project.name }), [
            { id: 'cancel', label: t('common.cancel') },
            { id: 'remove', label: t('common.delete'), destructive: true, primary: true }
        ]).then((answer) => answer === 'remove' ? engine().request('direction.remove', { id: project.id }).then((next) => {
            list = next;
            render();
        }) : undefined).catch(showError));
        keys.push(remove);
        const noClient = project.hasDefinitions && project.state !== 'linked';
        return new Stack({
            direction: 'row',
            gap: 8,
            align: 'center',
            wrap: true,
            children: [
                new Stack({ children: [
                    new Label({ text: project.name || project.id, weight: 'medium' }),
                    new Label({ text: `${contextNames(project.contexts)} - ${state}${reason}${project.latency === undefined ? '' : ` - ${project.latency} ms`}`, size: 'small', tone: 'secondary' }),
                    ...(noClient ? [new Label({ text: t(project.state === 'absent' || project.state === 'refused' ? 'direction.noClient' : 'direction.notLinked'), size: 'small', tone: 'secondary' })] : [])
                ] }),
                ...keys
            ]
        });
    };

    const render = (): void => {
        if (stopped) {
            return;
        }
        projects.element.querySelectorAll('.direction-row').forEach((row) => row.remove());
        available.element.querySelectorAll('.direction-row').forEach((row) => row.remove());
        const rows = list.projects.map(projectRow);
        const free = list.available.flatMap((instance) => {
            const project = instance.project;
            if (project === undefined) {
                return [];
            }
            const place: ClientPlace = { name: instance.name, address: instance.address, port: instance.port };
            const key = new Key({ label: t('direction.direct') });
            key.onPress(() => void associate(place));
            return [new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children: [
                new Stack({ children: [
                    new Label({ text: `${instance.name} - ${project.name}`, weight: 'medium' }),
                    new Label({ text: contextNames(project.contexts), size: 'small', tone: 'secondary' })
                ] }),
                key
            ] })];
        });
        rows.forEach((row) => {
            row.element.classList.add('direction-row');
            projects.append(row);
        });
        free.forEach((row) => {
            row.element.classList.add('direction-row');
            available.append(row);
        });
        other.setText(list.otherDirection === undefined ? '' : t('direction.otherDirection', { name: list.otherDirection }));
        other.element.hidden = list.otherDirection === undefined;
        empty.element.hidden = rows.length > 0;
        none.element.hidden = free.length > 0;
    };
    const other = new Label({ text: '', size: 'small', tone: 'accent' });
    other.element.hidden = true;
    const empty = new Label({ text: t('direction.noProjects'), size: 'small', tone: 'secondary' });
    const none = new Label({ text: t('direction.noneFound'), size: 'small', tone: 'secondary' });
    projects.append(empty);
    available.append(none);

    const search = new Key({ label: t('direction.search'), icon: 'radar' });
    search.onPress(() => {
        search.setDisabled(true);
        void engine().request('direction.search').then((next) => {
            list = next;
            render();
        }).catch(showError).finally(() => search.setDisabled(false));
    });
    const importKey = new Key({ label: t('direction.importDefinitions') });
    importKey.onPress(() => void pickFiles(t('direction.importDefinitions'), (entry) => entry.kind === 'definitions', false).then(async ([file]) => {
        if (file !== undefined) {
            list = await engine().request('direction.importDefinitions', { file });
            render();
        }
    }).catch(showError));
    const close = new Key({ label: t('common.close'), state: 'active' });
    close.onPress(() => dialog.close());
    dialog.append(other, projects, available);
    dialog.addActions(search, importKey, close);
    const stop = engine().on('direction.clientsChanged', () => void engine().request('direction.getClients').then((next) => {
        list = next;
        render();
    }).catch(() => undefined));
    dialog.onCancel(() => dialog.close());
    dialog.onClose?.(() => {
        stopped = true;
        stop();
    });
    dialog.open();
    void engine().request('direction.getClients').then((next) => {
        list = next;
        render();
    }).catch(showError);
}
