/**
 * Screen of a remote client while another device uses the computer: with
 * no show open, one remote client at a time can use it. It asks again
 * until the computer is free or a show is opened.
 */

import { Component, create, Label, Panel, Stack } from '../../shared/framework/ts/index.js';
import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

const CHECK_MS = 2000;

class BusyScreen extends Component<HTMLDivElement> {
    constructor() {
        super(create('div', { classes: ['remote-login'] }));
        const panel = new Panel({ title: t('remote.title') });
        panel.append(new Stack({ gap: 12, align: 'center', children: [new Label({ text: t('remote.busy'), tone: 'secondary' })] }));
        this.append(panel);
    }
}

let waiting: Promise<void> | null = null;

/** Asks to use the computer; while another device uses it, shows the screen and waits */
export function claimComputer(): Promise<void> {
    waiting ??= claim().finally(() => {
        waiting = null;
    });
    return waiting;
}

async function claim(): Promise<void> {
    if ((await engine().request('remote.claim')).granted) {
        return;
    }
    const screen = new BusyScreen();
    screen.mount(document.body);
    await new Promise<void>((resolve) => {
        const timer = window.setInterval(() => void engine().request('remote.claim').then(({ granted }) => {
            if (granted) {
                window.clearInterval(timer);
                resolve();
            }
        }).catch(() => undefined), CHECK_MS);
    });
    screen.destroy();
}
