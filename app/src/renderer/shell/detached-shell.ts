/**
 * Structure of the window of a detached section: the top bar of the
 * window and the section, kept in sync with the show like the main window.
 * The PIN, the close confirmation and the notices stay in the main window:
 * here a message says when there is no operator or the section is hidden.
 * The window closes when the show closes.
 */

import { Label, onShortcut, Stack } from '../../shared/framework/ts/index.js';
import type { DetachableSection } from '../../shared/window/detached-sections.js';
import { t } from '../i18n/i18n.js';
import { MAIN_SECTIONS } from '../sections/section-definitions.js';
import { followOperators, isLocked, isSectionVisible, onOperatorChange } from '../show/operator-store.js';
import { saveShow } from '../show/show-commands.js';
import { currentShow, onShowChange } from '../show/show-store.js';
import { SectionHost } from './section-host.js';
import { TopBar } from './top-bar.js';

export class DetachedShell extends Stack {
    private readonly section: DetachableSection;
    private readonly topBar: TopBar;
    private readonly message = new Label({ text: '', tone: 'secondary' });
    private host: SectionHost | null = null;

    constructor(section: DetachableSection) {
        super({ gap: 8, classes: ['app-shell', 'detached-shell'] });
        this.section = section;
        followOperators();
        this.topBar = new TopBar(section);
        this.append(this.topBar, this.message);
        this.track(() => this.host?.destroy());
        this.track(onOperatorChange(() => this.render()));
        this.track(onShowChange(() => this.render()));
        this.track(onShortcut('mod+s', () => void saveShow()));
        this.render();
    }

    private render(): void {
        const show = currentShow();
        this.topBar.setShow(show);
        const label = t(MAIN_SECTIONS.find((item) => item.id === this.section)?.labelKey ?? 'app.name');
        document.title = show === null ? `${label} - ${t('app.name')}` : `${label} - ${show.name}${show.dirty ? ' *' : ''}`;
        const reason = show === null ? null : isLocked() ? t('shell.detachedLocked') : isSectionVisible(this.section) ? null : t('shell.detachedDenied');
        this.message.setText(reason ?? '');
        this.message.element.hidden = reason === null;
        if (reason === null && show !== null && this.host === null) {
            this.host = new SectionHost({ section: this.section, onChange: () => () => undefined });
            this.append(this.host);
        } else if ((reason !== null || show === null) && this.host !== null) {
            this.host.destroy();
            this.host = null;
        }
    }
}
