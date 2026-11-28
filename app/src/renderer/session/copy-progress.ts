/**
 * Progress of the copy of the show on a node: on joining always, during the
 * session only when an update takes more than a few seconds. It cannot be
 * closed: the operator waits (decided by the human). After the automatic
 * attempts its only key tries again.
 */

import { Dialog, Key, Label, ProgressBar, Stack, type Unsubscribe } from '../../shared/framework/ts/index.js';
import { COPY_RETRIES, type CopyState, type SessionState } from '../../shared/session/session.js';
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
    private readonly retry = new Key({ label: t('session.retry'), state: 'active' });

    constructor() {
        this.retry.onPress(() => void engine().request('session.retryCopy').catch(showError));
        this.dialog.append(new Stack({ gap: 8, children: [this.text, this.bar, this.file, this.bytes] }));
        this.dialog.addActions(this.retry);
        this.dialog.open();
    }

    show(copy: CopyState): void {
        this.retry.element.hidden = !copy.failed;
        if (copy.failed) {
            this.text.setText(t('session.progressFailed'));
        } else if (copy.attempt > 0) {
            this.text.setText(t('session.progressRetrying', { attempt: copy.attempt, total: COPY_RETRIES }));
        } else if (copy.total === 0) {
            this.text.setText(t('session.progressPreparing'));
        } else {
            this.text.setText(t('session.copying', { done: copy.done, total: copy.total }));
        }
        this.file.setText(copy.file === '' ? '' : t('session.progressFile', { file: copy.file }));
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
