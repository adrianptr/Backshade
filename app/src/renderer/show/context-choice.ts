/**
 * Boxes of the contexts of a project: what the computer does with it. The
 * contexts that do not work yet are shown but cannot be chosen.
 */

import { Checkbox, Emitter, Label, Stack, type Unsubscribe } from '../../shared/framework/ts/index.js';
import { AVAILABLE_CONTEXTS, PROJECT_CONTEXTS, type ProjectContext } from '../../shared/show/contexts.js';
import { t } from '../i18n/i18n.js';

export class ContextChoice extends Stack {
    private readonly boxes = new Map<ProjectContext, Checkbox>();
    private readonly changes = new Emitter<ProjectContext[]>();

    constructor(contexts: readonly ProjectContext[]) {
        super({ gap: 4 });
        this.append(new Label({ text: t('contexts.title'), tone: 'secondary', size: 'small' }));
        const rows = new Stack({ direction: 'row', gap: 12, wrap: true });
        for (const context of PROJECT_CONTEXTS) {
            const available = AVAILABLE_CONTEXTS.includes(context);
            const name = t(`contexts.names.${context}`);
            const box = new Checkbox({
                label: available ? name : t('contexts.unavailable', { name }),
                checked: contexts.includes(context),
                disabled: !available
            });
            box.onChange(() => {
                // Redundancy is chosen alone: checking it clears the others, checking another clears it
                if (box.checked) {
                    this.boxes.forEach((other, name) => {
                        if (other !== box && (context === 'redundancy' || name === 'redundancy')) {
                            other.setChecked(false);
                        }
                    });
                }
                this.changes.emit(this.value);
            });
            this.boxes.set(context, box);
            rows.append(box);
        }
        this.append(rows);
        this.track(() => this.changes.clear());
    }

    /** Contexts checked */
    get value(): ProjectContext[] {
        return PROJECT_CONTEXTS.filter((context) => this.boxes.get(context)?.checked === true);
    }

    /** Checks the given contexts, without telling the listeners */
    set value(contexts: readonly ProjectContext[]) {
        this.boxes.forEach((box, context) => box.setChecked(contexts.includes(context)));
    }

    onChange(listener: (contexts: ProjectContext[]) => void): Unsubscribe {
        return this.changes.subscribe(listener);
    }
}
