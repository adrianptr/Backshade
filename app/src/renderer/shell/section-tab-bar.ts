/**
 * Tabs of the working sections of the show (console, grid, timeline,
 * patch, media), shown in the status bar. The tab of the open section is
 * active; without an open show the tabs are disabled. A section detached in
 * a window of its own carries a mark, and its tab brings that window to the
 * front. In the desktop application a tab dragged with the mouse and
 * released outside the window detaches its section there.
 */

import { TabBar } from '../../shared/framework/ts/index.js';
import { isDetachableSection } from '../../shared/window/detached-sections.js';
import { t } from '../i18n/i18n.js';
import { isMainSectionId, MAIN_SECTIONS, type SectionId } from '../sections/section-definitions.js';
import { isSectionVisible, onOperatorChange } from '../show/operator-store.js';
import { canDetach, detachSection, isDetached, onDetachedChange } from './detached-sections.js';
import type { SectionNavigation } from './section-navigation.js';

/** Distance a tab moves before it is being dragged */
const DRAG_THRESHOLD = 8;

export class SectionTabBar extends TabBar<SectionId> {
    constructor(navigation: SectionNavigation) {
        super({
            tabs: MAIN_SECTIONS.map((section) => ({ value: section.id, label: t(section.labelKey) })),
            value: isMainSectionId(navigation.section) ? navigation.section : null,
            label: t('shell.navigation')
        });
        this.onChange((section) => navigation.open(section));
        this.track(navigation.onChange((section) => this.setValue(isMainSectionId(section) ? section : null)));
        // Sections hidden to the operator have no tab
        const showTabs = (): void => MAIN_SECTIONS.forEach((section) => this.setHidden(section.id, !isSectionVisible(section.id)));
        this.track(onOperatorChange(showTabs));
        showTabs();
        if (canDetach()) {
            const showDetached = (): void => MAIN_SECTIONS.forEach((section) => this.setIcon(section.id, isDetached(section.id) ? 'square-arrow-out-up-right' : null));
            this.track(onDetachedChange(showDetached));
            showDetached();
            MAIN_SECTIONS.forEach((section) => this.followDrag(section.id));
        }
    }

    /** A tab released with the mouse outside the window detaches its section */
    private followDrag(section: SectionId): void {
        const tab = this.tabElement(section);
        if (tab === null || !isDetachableSection(section)) {
            return;
        }
        this.listen(tab, 'pointerdown', (event) => {
            if (event.pointerType !== 'mouse' || event.button !== 0 || tab.disabled || isDetached(section)) {
                return;
            }
            const startX = event.clientX;
            const startY = event.clientY;
            let dragging = false;
            tab.setPointerCapture(event.pointerId);
            const move = (next: PointerEvent): void => {
                if (!dragging && Math.hypot(next.clientX - startX, next.clientY - startY) > DRAG_THRESHOLD) {
                    dragging = true;
                    tab.classList.add('section-tab--dragging');
                }
            };
            const end = (next: PointerEvent): void => {
                tab.removeEventListener('pointermove', move);
                tab.removeEventListener('pointerup', end);
                tab.removeEventListener('pointercancel', end);
                tab.classList.remove('section-tab--dragging');
                const outside = next.clientX < 0 || next.clientY < 0 || next.clientX > window.innerWidth || next.clientY > window.innerHeight;
                if (dragging && outside && next.type === 'pointerup') {
                    detachSection(section, { x: next.screenX, y: next.screenY });
                }
            };
            tab.addEventListener('pointermove', move);
            tab.addEventListener('pointerup', end);
            tab.addEventListener('pointercancel', end);
        });
    }
}
