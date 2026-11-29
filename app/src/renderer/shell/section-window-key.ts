/**
 * Key of the top bar that moves a section between windows: in the main
 * window it detaches the working section shown into a window of its own, in
 * the window of a detached section it attaches it again. Hidden outside the
 * desktop application and where there is no working section.
 */

import { Key } from '../../shared/framework/ts/index.js';
import { isDetachableSection, type DetachableSection } from '../../shared/window/detached-sections.js';
import { t } from '../i18n/i18n.js';
import { currentShow, onShowChange } from '../show/show-store.js';
import { attachSection, canDetach, detachSection } from './detached-sections.js';
import type { SectionNavigation } from './section-navigation.js';

export class SectionWindowKey extends Key {
    /**
     * @param place - The navigation of the main window, or the section of a detached window
     */
    constructor(place: SectionNavigation | DetachableSection) {
        const own = typeof place === 'string';
        super({
            label: own ? t('shell.attachSection') : t('shell.detachSection'),
            icon: own ? 'square-arrow-down-left' : 'square-arrow-out-up-right',
            iconOnly: true
        });
        if (typeof place === 'string') {
            this.onPress(() => attachSection(place));
            this.element.hidden = !canDetach();
            return;
        }
        this.onPress(() => {
            if (isDetachableSection(place.section)) {
                detachSection(place.section);
            }
        });
        const follow = (): void => {
            this.element.hidden = !canDetach() || currentShow() === null || !isDetachableSection(place.section);
        };
        this.track(place.onChange(follow));
        this.track(onShowChange(follow));
        follow();
    }
}
