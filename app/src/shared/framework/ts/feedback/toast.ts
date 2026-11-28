/**
 * Short notices at the top centre of the page, over everything: each one has
 * a key, so a newer notice of the same subject takes its place and starts its
 * time again. They disappear by themselves or when pressed.
 */

import { create } from '../dom/create.js';

const SHOWN_MS = 7000;

interface Shown {
    element: HTMLDivElement;
    timer: number;
}

let host: HTMLDivElement | null = null;
const shown = new Map<string, Shown>();

/** Column of the notices at the top centre, made when first needed */
export function noticeHost(): HTMLDivElement {
    if (host === null) {
        host = create('div', { classes: ['toast-host'], attributes: { role: 'status', 'aria-live': 'polite' } });
        document.body.append(host);
    }
    return host;
}

function remove(key: string): void {
    const item = shown.get(key);
    if (item !== undefined) {
        window.clearTimeout(item.timer);
        item.element.remove();
        shown.delete(key);
    }
}

/** Tells whether the notice of a key is still on the page */
export const hasToast = (key: string): boolean => shown.has(key);

export function showToast(key: string, title: string, text: string): void {
    let item = shown.get(key);
    if (item === undefined) {
        const element = create('div', { classes: ['toast'] });
        element.addEventListener('click', () => remove(key));
        noticeHost().append(element);
        item = { element, timer: 0 };
        shown.set(key, item);
    }
    item.element.replaceChildren(create('span', { classes: ['toast__title'], text: title }), create('span', { classes: ['toast__text'], text }));
    window.clearTimeout(item.timer);
    item.timer = window.setTimeout(() => remove(key), SHOWN_MS);
}
