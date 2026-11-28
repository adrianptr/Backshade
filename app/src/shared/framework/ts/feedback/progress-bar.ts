/** Flat bar that shows how much of a task is done */

import { Component } from '../core/component.js';
import { create } from '../dom/create.js';

export class ProgressBar extends Component<HTMLDivElement> {
    private readonly fill: HTMLDivElement;

    /** @param label - Name for assistive technologies, already translated */
    constructor(label: string) {
        const fill = create('div', { classes: ['progress-bar__fill'] });
        super(create('div', { classes: ['progress-bar'], attributes: { role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100' }, children: [fill] }));
        this.fill = fill;
    }

    /** @param share - Part done, 0 to 1 */
    set(share: number): void {
        const percent = Math.round(Math.max(0, Math.min(1, share)) * 100);
        this.fill.style.width = `${percent}%`;
        this.element.setAttribute('aria-valuenow', String(percent));
    }
}
