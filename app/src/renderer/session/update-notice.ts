/**
 * Notices of the changes made in a session. Joining a node whose copy was
 * behind, a dialog tells that the show changed while it was off, to be taken
 * note of. While in, a notice at the top tells which operator, on which
 * machine, changed what (both decided by the human).
 */

import { Dialog, Key, Label, hasToast, showToast, type Unsubscribe } from '../../shared/framework/ts/index.js';
import type { SessionActivity } from '../../shared/session/session.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

/** Changes told in the notice of each operator while it is on the page */
const pending = new Map<string, { parts: Set<string>; saved: boolean }>();

function joined(savedAt: string): void {
    const dialog = new Dialog({ title: t('session.updateTitle') });
    const date = new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(savedAt));
    dialog.append(new Label({ text: t('session.updateText', { date }) }));
    const seen = new Key({ label: t('session.updateSeen'), state: 'active' });
    seen.onPress(() => dialog.close());
    dialog.addActions(seen);
    dialog.onCancel(() => dialog.close());
    dialog.open();
}

function activity({ operator, machine, master, parts, saved }: SessionActivity): void {
    const key = `${operator} ${machine}`;
    let told = pending.get(key);
    // A notice gone starts anew
    if (told === undefined || !hasToast(key)) {
        told = { parts: new Set(), saved: false };
        pending.set(key, told);
    }
    parts.forEach((part) => told.parts.add(part));
    told.saved ||= saved;
    const areas = [...told.parts].map((part) => t(`session.parts.${part}` as 'session.parts.patch')).join(', ');
    const what = [
        ...(areas === '' ? [] : [t('session.changed', { parts: areas })]),
        ...(told.saved ? [t('session.savedShow')] : [])
    ].join('. ');
    showToast(key, t(master ? 'session.fromMaster' : 'session.fromNode', { operator, machine }), what);
}

export function startUpdateNotice(): Unsubscribe {
    const stop = [
        engine().on('session.updated', ({ savedAt }) => joined(savedAt)),
        engine().on('session.activity', ({ activity: item }) => activity(item))
    ];
    return () => stop.forEach((unsubscribe) => unsubscribe());
}
