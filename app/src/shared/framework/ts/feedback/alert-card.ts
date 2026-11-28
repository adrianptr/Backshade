/**
 * Serious notice that stays until its cause ends: it can be reduced to a red
 * key and opened again, never closed by the user. Open, it sits at the top
 * centre with the other notices, above the passing ones; reduced, its key
 * goes where the page says, so it covers nothing.
 */

import { create } from '../dom/create.js';
import { Key } from '../keys/key.js';
import { noticeHost } from './toast.js';

export interface AlertCardOptions {
    minimizeLabel: string;
    /** Where the key of the reduced notice goes, for example the top bar */
    dock: HTMLElement;
}

export interface AlertCard {
    update: (title: string, text: string) => void;
    remove: () => void;
}

export function createAlertCard(options: AlertCardOptions): AlertCard {
    const title = create('span', { classes: ['alert-card__title'] });
    const text = create('span', { classes: ['alert-card__text'] });
    const minimize = new Key({ label: options.minimizeLabel, icon: 'minimize', iconOnly: true });
    const head = create('div', { classes: ['alert-card__head'] });
    head.append(title, minimize.element);
    const element = create('div', { classes: ['alert-card'], attributes: { role: 'alert' } });
    element.append(head, text);

    const reduced = new Key({ label: options.minimizeLabel, icon: 'triangle-alert', iconOnly: true, armed: true });
    reduced.element.classList.add('alert-key');

    minimize.onPress(() => {
        element.hidden = true;
        options.dock.append(reduced.element);
    });
    reduced.onPress(() => {
        element.hidden = false;
        reduced.element.remove();
    });

    // After the cards already there, before the passing notices
    const host = noticeHost();
    host.insertBefore(element, host.querySelector(':scope > .toast'));
    return {
        update: (nextTitle, nextText) => {
            title.textContent = nextTitle;
            text.textContent = nextText;
            // The reduced key is named after its notice
            reduced.setLabel(nextTitle);
        },
        remove: () => {
            minimize.destroy();
            reduced.destroy();
            element.remove();
        }
    };
}
