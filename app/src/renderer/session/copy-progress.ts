/**
 * Progress of the copy of the show on a node: on joining always, during the
 * session only when an update takes more than a few seconds. It cannot be
 * closed: the operator waits (decided by the human). After the automatic
 * attempts its only key tries again.
 */

import { Dialog, Key, Label, ProgressBar, Stack, type Unsubscribe } from '../../shared/framework/ts/index.js';
import { COPY_RETRIES, CONNECTION_PROBLEMS, type CopyState, type SessionState } from '../../shared/session/session.js';
import { showError } from '../dialogs/show-error.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

/** Time an update during the session may take before the dialog appears */
const PATIENCE_MS = 3000;

const megabytes = (bytes: number): string => new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(bytes / 1048576);

class ProgressDialog {
    private readonly dialog = new Dialog({ title: t('session.progressTitle') });
    private readonly text = new Label({ text: '' });
    private readonly file = new Label({ text: '', size: 'small', tone: 'secondary' });
    private readonly bytes = new Label({ text: '', size: 'small', tone: 'secondary' });
    private readonly bar = new ProgressBar(t('session.progressTitle'));
    /** Why the copy stopped, standing out */
    private readonly reason = new Label({ text: '', size: 'large', weight: 'medium' });
    private readonly where = new Label({ text: '', size: 'small' });
    private readonly advice = new Label({ text: '', size: 'small' });
    private readonly detail = new Label({ text: '', size: 'small', tone: 'secondary' });
    private readonly problem = new Stack({ gap: 4, classes: ['copy-problem'], children: [this.reason, this.where, this.advice, this.detail] });
    private readonly retry = new Key({ label: t('session.retry'), state: 'active' });

    constructor() {
        this.retry.onPress(() => void engine().request('session.retryCopy').catch(showError));
        this.dialog.append(new Stack({ gap: 8, children: [this.problem, this.text, this.bar, this.file, this.bytes] }));
        this.dialog.addActions(this.retry);
        this.dialog.open();
    }

    show(copy: CopyState): void {
        this.retry.element.hidden = !copy.failed;
        const { problem } = copy;
        this.problem.element.hidden = problem === null;
        if (problem !== null) {
            this.reason.setText(t(`session.problems.${problem.kind}`));
            this.where.setText(problem.file === '' ? t('session.problemListing') : t('session.progressFile', { file: problem.file }));
            // What to do, only once the copy has stopped
            this.advice.element.hidden = !copy.failed;
            this.advice.setText([
                ...(problem.needed === undefined ? [] : [t('session.diskSpace', { needed: megabytes(problem.needed), free: megabytes(problem.free ?? 0) })]),
                t(`session.advice.${problem.kind}`, { folder: problem.folder }),
                t('session.keptFiles')
            ].join(' '));
            this.detail.element.hidden = problem.detail === '';
            this.detail.setText(t('session.problemDetail', { detail: problem.detail }));
        }
        if (copy.failed) {
            const tried = problem !== null && CONNECTION_PROBLEMS.includes(problem.kind);
            this.text.setText(t(tried ? 'session.progressGivenUp' : 'session.progressFailed', { total: COPY_RETRIES }));
        } else if (copy.attempt > 0) {
            this.text.setText(t('session.progressRetrying', { attempt: copy.attempt, total: COPY_RETRIES }));
        } else if (copy.total === 0) {
            this.text.setText(t('session.progressPreparing'));
        } else {
            this.text.setText(t('session.copying', { done: copy.done, total: copy.total }));
        }
        this.file.setText(copy.file === '' || copy.failed ? '' : t('session.progressFile', { file: copy.file }));
        this.bytes.setText(copy.bytesTotal === 0 ? '' : t('session.progressBytes', { done: megabytes(copy.bytesDone), total: megabytes(copy.bytesTotal) }));
        this.bar.set(copy.bytesTotal === 0 ? 0 : copy.bytesDone / copy.bytesTotal);
    }

    close(): void {
        this.dialog.close();
    }
}

export function startCopyProgress(): Unsubscribe {
    let dialog: ProgressDialog | null = null;
    let waiting = 0;
    let latest: CopyState | null = null;
    const hide = (): void => {
        window.clearTimeout(waiting);
        waiting = 0;
        dialog?.close();
        dialog = null;
    };
    const open = (): void => {
        waiting = 0;
        dialog ??= new ProgressDialog();
        if (latest !== null) {
            dialog.show(latest);
        }
    };
    const follow = (state: SessionState): void => {
        latest = state.role === 'node' && !state.lost ? state.copy : null;
        if (latest === null || (!latest.active && !latest.failed)) {
            hide();
        } else if (dialog !== null || latest.joining || latest.failed) {
            window.clearTimeout(waiting);
            open();
        } else if (waiting === 0) {
            waiting = window.setTimeout(open, PATIENCE_MS);
        }
    };
    const stop = engine().on('session.changed', ({ state }) => follow(state));
    void engine().request('session.getState').then(follow).catch(() => undefined);
    return () => {
        stop();
        hide();
    };
}
