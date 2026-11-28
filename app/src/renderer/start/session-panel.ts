/**
 * Multi-device session on the start page: opening and closing it with a show
 * open, joining one without a show, and the machines in it.
 */

import { Key, Label, Panel, Stack } from '../../shared/framework/ts/index.js';
import { SLOW_LATENCY, type CopyState, type SessionState } from '../../shared/session/session.js';
import { showError } from '../dialogs/show-error.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { openJoinDialog } from '../session/join-dialog.js';
import { onOperatorChange, operatorState } from '../show/operator-store.js';
import { currentShow, onShowChange } from '../show/show-store.js';
import { engine } from '../transport/engine.js';

export class SessionPanel extends Panel {
    private content = new Stack({ gap: 8 });
    private session: SessionState | null = null;

    constructor() {
        super({ title: t('session.title'), classes: ['session-panel'] });
        this.append(this.content);
        this.track(engine().on('session.changed', ({ state }) => this.show(state)));
        this.track(onShowChange(() => this.render()));
        this.track(onOperatorChange(() => this.render()));
        void engine().request('session.getState').then((state) => this.show(state)).catch(showError);
    }

    private show(state: SessionState): void {
        this.session = state;
        this.render();
    }

    private render(): void {
        this.content.destroy();
        this.content = new Stack({ gap: 8 });
        this.append(this.content);
        const state = this.session;
        if (state === null) {
            return;
        }
        const note = (text: string): Label => new Label({ text, tone: 'secondary', size: 'small' });
        const key = (label: string, press: () => void): Key => {
            const result = new Key({ label });
            result.onPress(press);
            return result;
        };
        const request = (method: 'session.open' | 'session.close' | 'session.leave'): void => {
            void engine().request(method).then((next) => this.show(next)).catch(showError);
        };
        if (state.role === 'node') {
            this.content.append(
                new Label({ text: t('session.joined', { show: state.show, operator: state.operator?.name ?? '' }), weight: 'medium' }),
                ...(state.lost ? [new Label({ text: t(state.ended ? 'session.lost' : 'session.lostShort'), tone: 'accent' })] : this.machines(state)),
                ...(state.copy === null ? [] : [note(this.copyText(state.copy))]),
                ...(state.clock === null || state.lost ? [] : [note(t('session.clock', { latency: state.clock.latency, offset: state.clock.offset }))]),
                key(t('session.leave'), () => request('session.leave'))
            );
            return;
        }
        if (state.role === 'master') {
            this.content.append(
                new Label({ text: t('session.open', { show: state.show }), weight: 'medium' }),
                ...this.machines(state),
                ...(state.machines.length === 1 ? [note(t('session.waiting'))] : [])
            );
        } else if (currentShow() === null) {
            this.content.append(note(t('session.joinHint')), key(t('session.join'), () => openJoinDialog()));
            return;
        }
        // Only an administrator opens or closes the session
        if (operatorState().operator?.admin === true) {
            this.content.append(state.role === 'master' ? key(t('session.closeSession'), () => request('session.close')) : key(t('session.openSession'), () => request('session.open')));
        } else if (state.role === 'none') {
            this.content.append(note(t('session.adminOnly')));
        }
    }

    private copyText(copy: CopyState): string {
        if (copy.failed) {
            return t('session.copyFailed');
        }
        if (copy.active || copy.savedAt === '') {
            return t('session.copying', { done: copy.done, total: copy.total });
        }
        return t('session.copyReady', { date: new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(copy.savedAt)) });
    }

    private machines(state: SessionState): Label[] {
        return state.machines.flatMap((machine) => {
            const line = t(machine.master ? 'session.masterLine' : 'session.nodeLine', {
                name: machine.id === state.machine ? t('session.thisMachine', { name: machine.name }) : machine.name,
                operator: machine.operator ?? t('session.nobody')
            });
            const slow = (machine.latency ?? 0) > SLOW_LATENCY;
            const text = machine.latency === undefined ? line : `${line} - ${t('session.latency', { value: machine.latency })}`;
            return [
                new Label({ text, size: 'small' }),
                ...(slow ? [new Label({ text: t('session.slow'), size: 'small', tone: 'accent' })] : [])
            ];
        });
    }
}
