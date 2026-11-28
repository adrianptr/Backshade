/**
 * Notice on a node that the master updated the show: after joining, when it
 * changed while the node was off, and at every save while it is in. The
 * operator only takes note (decided by the human).
 */

import { Dialog, Key, Label, Stack, type Unsubscribe } from '../../framework/ts/index.js';
import type { ShowUpdate } from '../../shared/session/session.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

/** Files named in the notice, the others only counted */
const NAMED = 6;

let open: Dialog | null = null;

function show({ savedAt, files }: ShowUpdate): void {
    // A newer update takes the place of one not read yet
    open?.close();
    const dialog = new Dialog({ title: t('session.updateTitle') });
    open = dialog;
    const date = new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(savedAt));
    const names = files.map((file) => file === 'show.json' ? t('session.updateShow') : file.split('/').pop() ?? file);
    dialog.append(
        new Label({ text: t('session.updateText', { date }) }),
        new Stack({ gap: 4, children: names.slice(0, NAMED).map((name) => new Label({ text: name, size: 'small', tone: 'secondary' })) }),
        ...(names.length > NAMED ? [new Label({ text: t('session.updateMore', { count: names.length - NAMED }), size: 'small', tone: 'secondary' })] : [])
    );
    const close = (): void => {
        dialog.close();
        if (open === dialog) {
            open = null;
        }
    };
    const seen = new Key({ label: t('session.updateSeen'), state: 'active' });
    seen.onPress(close);
    dialog.addActions(seen);
    dialog.onCancel(close);
    dialog.open();
}

export function startUpdateNotice(): Unsubscribe {
    return engine().on('session.updated', ({ update }) => show(update));
}
