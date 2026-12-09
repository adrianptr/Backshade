/**
 * Redundancy section (26.1): a dormant project that follows the client of
 * another project. It shows the client it is associated to and the state of
 * the link, and lets the operator choose among the instances found on the
 * network (entering with the PIN of one of their operators) or leave it.
 */

import { Key, Label, Panel, Stack } from '../../../shared/framework/ts/index.js';
import type { ClientPlace } from '../../../shared/direction/direction-clients.js';
import type { RedundancyState } from '../../../shared/redundancy/redundancy-state.js';
import { askPin } from '../../dialogs/ask-pin.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { engine } from '../../transport/engine.js';

/** Names of the contexts of a project, in one line */
function contextNames(contexts: readonly string[]): string {
    return contexts.map((context) => t(`contexts.names.${context}` as never)).join(', ');
}

export class RedundancySection extends Stack {
    private readonly follows = new Panel({ title: t('redundancy.follows') });
    private readonly available = new Panel({ title: t('redundancy.available') });
    private readonly back: Key;
    private readonly hint = new Label({ text: t('redundancy.returnHint'), size: 'small', tone: 'secondary' });
    constructor() {
        super({ gap: 12 });
        const search = new Key({ label: t('redundancy.search'), icon: 'radar' });
        search.onPress(() => {
            search.setDisabled(true);
            void engine().request('redundancy.search').then((next) => this.show(next)).catch(showError).finally(() => search.setDisabled(false));
        });
        this.back = new Key({ label: t('redundancy.becomeClient'), icon: 'skip-back' });
        this.back.element.hidden = true;
        this.back.onPress(() => void engine().request('redundancy.becomeClient').catch(showError));
        this.append(this.follows, this.available, new Stack({ direction: 'row', gap: 8, children: [search, this.back] }), this.hint);
        this.track(engine().on('redundancy.stateChanged', ({ state }) => this.show(state)));
        void engine().request('redundancy.getState').then((state) => this.show(state)).catch(() => undefined);
    }

    /** Enters a client with a PIN and follows its project */
    private async associate(place: ClientPlace): Promise<void> {
        const pin = await askPin(t('redundancy.associateTitle', { name: place.name }), t('redundancy.pinHint'));
        if (pin !== null) {
            try {
                this.show(await engine().request('redundancy.associate', { address: place.address, port: place.port, name: place.name, pin }));
            } catch (error) {
                await showError(error);
            }
        }
    }

    private show(state: RedundancyState): void {
        this.back.element.hidden = !state.canReturn;
        this.hint.element.hidden = !state.canReturn;
        for (const panel of [this.follows, this.available]) {
            panel.element.querySelectorAll('.redundancy-row').forEach((row) => row.remove());
        }
        const target = state.target;
        const rows: Stack[] = [];
        if (target === null) {
            this.follows.append(this.row([new Label({ text: t('redundancy.noTarget'), size: 'small', tone: 'secondary' })]));
        } else {
            const reason = state.state === 'refused' && state.reason !== undefined ? ` (${t(`redundancy.reasons.${state.reason}` as never)})` : '';
            const latency = state.latency === undefined ? '' : ` - ${state.latency} ms`;
            const keys: Key[] = [];
            // Several instances of the project: the operator chooses which one
            if (state.state !== 'linked' && state.state !== 'connecting') {
                for (const candidate of state.candidates) {
                    const key = new Key({ label: state.candidates.length > 1 ? t('redundancy.followWith', { name: candidate.name }) : t('redundancy.follow') });
                    key.onPress(() => void this.associate(candidate));
                    keys.push(key);
                }
            }
            const leave = new Key({ label: t('redundancy.leave') });
            leave.onPress(() => void engine().request('redundancy.dissociate').then((next) => this.show(next)).catch(showError));
            this.follows.append(this.row([
                new Stack({ children: [
                    new Label({ text: target.name || target.id, weight: 'medium' }),
                    new Label({ text: `${contextNames(target.contexts)} - ${t(`redundancy.states.${state.state}` as never, { name: target.client.name })}${reason}${latency}`, size: 'small', tone: 'secondary' }),
                    ...(state.state === 'linked' ? [new Label({ text: this.copyText(state), size: 'small', tone: state.copy.state === 'failed' ? 'accent' : 'secondary' })] : [])
                ] }),
                ...keys,
                leave
            ]));
        }
        const free = state.available.filter((instance) => instance.project !== undefined && instance.project.id !== target?.id);
        for (const instance of free) {
            const project = instance.project;
            if (project === undefined) {
                continue;
            }
            const key = new Key({ label: t('redundancy.follow') });
            key.onPress(() => void this.associate({ name: instance.name, address: instance.address, port: instance.port }));
            rows.push(this.row([
                new Stack({ children: [
                    new Label({ text: `${instance.name} - ${project.name}`, weight: 'medium' }),
                    new Label({ text: contextNames(project.contexts), size: 'small', tone: 'secondary' })
                ] }),
                key
            ]));
        }
        if (rows.length === 0) {
            rows.push(this.row([new Label({ text: t('redundancy.noneFound'), size: 'small', tone: 'secondary' })]));
        }
        rows.forEach((row) => this.available.append(row));
    }

    /** What the copy of the project and the live state are doing */
    private copyText(state: RedundancyState): string {
        const copy = state.copy;
        const text = copy.state === 'syncing' ? t('redundancy.copy.syncing', { done: String(copy.done), total: String(copy.total) })
            : copy.state === 'failed' ? t('redundancy.copy.failed', { problem: copy.problem ?? '' })
                : copy.state === 'ready' ? t('redundancy.copy.ready') : t('redundancy.copy.none');
        return `${text} - ${t(copy.live ? 'redundancy.copy.live' : 'redundancy.copy.noLive')}`;
    }

    private row(children: Array<Label | Key | Stack>): Stack {
        const row = new Stack({ direction: 'row', gap: 8, align: 'center', wrap: true, children });
        row.element.classList.add('redundancy-row');
        return row;
    }
}
