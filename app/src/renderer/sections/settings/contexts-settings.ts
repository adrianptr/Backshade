/**
 * Contexts of the open project, in the show settings. Every change goes to
 * the engine at once and becomes an unsaved change; the last context cannot
 * be taken away.
 */

import { Label, Panel } from '../../../shared/framework/ts/index.js';
import type { ProjectContext } from '../../../shared/show/contexts.js';
import { showError } from '../../dialogs/show-error.js';
import { t } from '../../i18n/i18n.js';
import { ContextChoice } from '../../show/context-choice.js';
import { currentShow, onShowChange } from '../../show/show-store.js';
import { engine } from '../../transport/engine.js';

export class ContextsSettings extends Panel {
    private readonly choice = new ContextChoice(currentShow()?.contexts ?? []);

    constructor() {
        super({ title: t('contexts.panel') });
        this.append(this.choice, new Label({ text: t('contexts.hint'), tone: 'secondary', size: 'small' }));
        this.choice.onChange((contexts) => void this.send(contexts));
        // Another window or client may change them too
        this.track(onShowChange((show) => {
            this.choice.value = show?.contexts ?? [];
        }));
    }

    private async send(contexts: ProjectContext[]): Promise<void> {
        try {
            await engine().request('show.setContexts', { contexts });
        } catch (error) {
            this.choice.value = currentShow()?.contexts ?? [];
            await showError(error);
        }
    }
}
