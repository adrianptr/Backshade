/**
 * Top bar: brand and show, timecode and tempo displays, blackout key,
 * MIDI learn key, operator key, Start and Settings keys, the key that
 * detaches the section shown and the fullscreen key of the window. The tabs
 * of the working sections are in the status bar. The window of a detached
 * section has the same bar, without Start and Settings, and its key attaches
 * the section again.
 *
 * The displays show neutral values until the engine provides them
 * (Phase 8).
 */

import { Panel, ReadoutDisplay, Spacer, Stack } from '../../shared/framework/ts/index.js';
import type { ShowSummary } from '../../shared/transport/engine-api.js';
import type { DetachableSection } from '../../shared/window/detached-sections.js';
import { t } from '../i18n/i18n.js';
import { showCovers } from '../show/operator-store.js';
import { onShowChange } from '../show/show-store.js';
import { SETTINGS_SECTION, START_SECTION } from '../sections/section-definitions.js';
import { BlackoutKey } from './blackout-key.js';
import { BrandBlock } from './brand-block.js';
import { FullScreenKey } from './fullscreen-key.js';
import { MidiKey } from './midi-key.js';
import { OperatorKey } from './operator-key.js';
import { DirectionIndicator } from './direction-indicator.js';
import { MultiviewKey } from './multiview-key.js';
import { StageKey } from './stage-key.js';
import type { SectionNavigation } from './section-navigation.js';
import { SectionTabs } from './section-tabs.js';
import { SectionWindowKey } from './section-window-key.js';
import { followTempo } from './tempo-readout.js';
import { followTimecode } from './timecode-readout.js';

const EMPTY_TIMECODE = '00:00:00:00';
const EMPTY_TEMPO = '---.-';

export class TopBar extends Panel {
    readonly brand: BrandBlock;
    readonly timecode: ReadoutDisplay;
    readonly tempo: ReadoutDisplay;
    /** Keys of the reduced serious notices */

    /**
     * @param place - The navigation of the main window, or the section of a detached window
     */
    constructor(place: SectionNavigation | DetachableSection) {
        super({ classes: ['top-bar'] });

        this.brand = new BrandBlock();
        this.timecode = new ReadoutDisplay({ text: EMPTY_TIMECODE, label: t('console.timecode') });
        this.timecode.element.classList.add('top-bar__timecode');
        this.track(followTimecode(this.timecode));
        // The timecode belongs to the Direction
        const showTimecode = (): void => {
            this.timecode.element.hidden = !showCovers('direction');
        };
        this.track(onShowChange(showTimecode));
        showTimecode();
        this.tempo = new ReadoutDisplay({ text: EMPTY_TEMPO, label: t('console.tempo') });
        this.tempo.element.classList.add('top-bar__tempo');
        this.track(followTempo(this.tempo, EMPTY_TEMPO));

        this.append(new Stack({
            direction: 'row',
            gap: 8,
            align: 'center',
            children: [
                this.brand,
                new Spacer(),
                this.timecode,
                this.tempo,
                new BlackoutKey(),
                new MidiKey(),
                new DirectionIndicator(),
                new MultiviewKey(),
                new StageKey(),
                new OperatorKey(),
                ...(typeof place === 'string' ? [] : [new SectionTabs([START_SECTION, SETTINGS_SECTION], place)]),
                new SectionWindowKey(place),
                new FullScreenKey()
            ]
        }));
    }

    /**
     * Updates the show name.
     */
    setShow(show: ShowSummary | null): void {
        this.brand.setShow(show?.name ?? null, show?.dirty === true);
    }
}
