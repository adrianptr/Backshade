/**
 * New show dialog: name, folder, starting template, contexts (proposed by
 * the template, at least one) and the first operator of the show, which is
 * always asked.
 * Returns the chosen data, or null if the user cancels.
 */

import { Dialog, Key, Label, ListItem, Stack, TextField } from '../../../shared/framework/ts/index.js';
import type { ProjectContext } from '../../../shared/show/contexts.js';
import type { TemplateInfo } from '../../../shared/transport/engine-api.js';
import { FirstOperatorFields, type FirstOperatorChoice } from '../../dialogs/first-operator-fields.js';
import { t } from '../../i18n/i18n.js';
import { localized } from '../../templates/template-text.js';
import { ContextChoice } from '../context-choice.js';
import { FolderPicker } from './folder-picker.js';

/** New show data */
export interface NewShowChoice {
    name: string;
    folder: string;
    templateId: string;
    /** Absent for a template that keeps its identity: it brings its own contexts and operator */
    contexts?: ProjectContext[];
    operator?: FirstOperatorChoice;
}

/**
 * Shows the dialog and waits for the choice.
 */
export function askNewShow(templates: readonly TemplateInfo[], defaultFolder: string): Promise<NewShowChoice | null> {
    return new Promise((resolve) => {
        const dialog = new Dialog({ title: t('newShow.title'), size: 'wide' });
        const name = new TextField({ label: t('newShow.name'), value: t('newShow.defaultName'), maxLength: 100 });
        const folder = new FolderPicker(t('newShow.folder'), defaultFolder);
        const first = new FirstOperatorFields();

        let selected = templates[0]?.id ?? '';
        const contexts = new ContextChoice(templates[0]?.contexts ?? []);
        const keeps = new Label({ text: t('newShow.keepsIdentity'), tone: 'secondary', size: 'small' });
        const problem = new Label({ text: '', tone: 'accent', size: 'small' });
        problem.element.setAttribute('role', 'alert');
        contexts.onChange(() => problem.setText(''));
        /** A template that keeps its identity brings contexts and operator: they are not asked */
        const showChoices = (): void => {
            const keep = templates.find((template) => template.id === selected)?.keepIdentity === true;
            contexts.element.hidden = keep;
            first.element.hidden = keep;
            keeps.element.hidden = !keep;
        };
        const items = templates.map((template) => {
            const item = new ListItem({
                children: [new Stack({
                    gap: 8,
                    children: [
                        new Label({ text: localized(template.name), weight: 'medium' }),
                        new Label({ text: localized(template.description), tone: 'secondary', size: 'small' })
                    ]
                })]
            });
            item.setSelected(template.id === selected);
            item.onPress(() => {
                selected = template.id;
                contexts.value = template.contexts;
                problem.setText('');
                showChoices();
                items.forEach((other, index) => other.setSelected(templates[index].id === selected));
            });
            return item;
        });

        dialog.append(
            name,
            folder,
            new Stack({
                gap: 8,
                children: [
                    new Label({ text: t('newShow.template'), tone: 'secondary', size: 'small' }),
                    new Stack({ gap: 8, classes: ['template-choice'], children: items })
                ]
            }),
            keeps,
            contexts,
            problem,
            first
        );
        showChoices();

        const finish = (choice: NewShowChoice | null): void => {
            dialog.close();
            resolve(choice);
        };
        const cancel = new Key({ label: t('common.cancel') });
        const create = new Key({ label: t('newShow.create'), icon: 'file-plus', state: 'active' });
        cancel.onPress(() => finish(null));
        create.onPress(() => {
            if (templates.find((template) => template.id === selected)?.keepIdentity === true) {
                finish({ name: name.value.trim(), folder: folder.folder, templateId: selected });
                return;
            }
            if (contexts.value.length === 0) {
                problem.setText(t('errors.noContext'));
                return;
            }
            const operator = first.read();
            if (operator !== null) {
                finish({ name: name.value.trim(), folder: folder.folder, templateId: selected, contexts: contexts.value, operator });
            }
        });
        dialog.addActions(cancel, create);
        dialog.onCancel(() => finish(null));
        dialog.open();
        name.focus();
    });
}
