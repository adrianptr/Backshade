/**
 * Navigation state: open section and change notifications.
 * The last open working section is remembered on this device and
 * reopened when a show is opened. Sections hidden to the operator are
 * never opened: the first shown section opens instead, or the start page,
 * and the requested section opens as soon as the operator can see it.
 * A section detached in a window of its own brings that window to the
 * front instead; the main window then shows a section still attached, and
 * opens a section attached again.
 */

import { Emitter, LocalPreference, type Unsubscribe } from '../../shared/framework/ts/index.js';
import { isDetachableSection } from '../../shared/window/detached-sections.js';
import { DEFAULT_SECTION, isMainSectionId, MAIN_SECTIONS, type SectionId } from '../sections/section-definitions.js';
import { followOperators, isSectionVisible, onOperatorChange } from '../show/operator-store.js';
import { currentShow } from '../show/show-store.js';
import { focusSection, isDetached, onDetachedChange } from './detached-sections.js';

/** The first section the operator sees that is still in the main window */
function firstAttachedSection(): SectionId | null {
    return MAIN_SECTIONS.find((section) => isSectionVisible(section.id) && !isDetached(section.id))?.id ?? null;
}

export class SectionNavigation {
    private readonly preference = new LocalPreference('backshade.section');
    private readonly changes = new Emitter<SectionId>();
    private current: SectionId;
    // Section requested while hidden, opened when it becomes visible
    private wanted: SectionId | null = null;

    constructor(initial: SectionId) {
        this.current = initial;
        followOperators();
        onOperatorChange(() => {
            if (this.wanted !== null && isSectionVisible(this.wanted)) {
                this.show(this.wanted);
            } else if (!isSectionVisible(this.current)) {
                this.show(this.current);
            }
        });
        onDetachedChange((attached) => {
            if (attached !== null && isSectionVisible(attached) && currentShow() !== null) {
                this.open(attached);
            } else if (isDetached(this.current)) {
                this.show(firstAttachedSection() ?? 'start');
            }
        });
    }

    /** Open section */
    get section(): SectionId {
        return this.current;
    }

    /**
     * Last working section opened on this device.
     */
    lastMainSection(): SectionId {
        const saved = this.preference.get();
        const section = isMainSectionId(saved) ? saved : DEFAULT_SECTION;
        return isDetached(section) ? firstAttachedSection() ?? 'start' : section;
    }

    /**
     * Opens a section and notifies the change.
     */
    open(section: SectionId): void {
        if (isDetachableSection(section) && isDetached(section)) {
            focusSection(section);
            return;
        }
        this.wanted = null;
        this.show(section);
    }

    /**
     * Registers a listener for section changes.
     */
    onChange(listener: (section: SectionId) => void): Unsubscribe {
        return this.changes.subscribe(listener);
    }

    /**
     * Shows a section, or the first shown section when it is hidden.
     */
    private show(requested: SectionId): void {
        let section = requested;
        if (!isSectionVisible(requested)) {
            this.wanted = requested;
            section = firstAttachedSection() ?? 'start';
        } else if (requested === this.wanted) {
            this.wanted = null;
        }
        if (section === this.current) {
            return;
        }
        this.current = section;
        // A section opened in place of a hidden one is not remembered
        if (isMainSectionId(section) && this.wanted === null) {
            this.preference.set(section);
        }
        this.changes.emit(section);
    }
}
