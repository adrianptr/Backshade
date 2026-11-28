/**
 * Part of the inspector for a video projector: the video output it projects,
 * the projection screen it lights and the rectangle of it that it covers.
 */

import { Key, Label, SelectField, Stack } from '../../shared/framework/ts/index.js';
import { MAX_SCREEN_PROJECTORS, PROJECTOR_ASPECTS, coveredRect, type ProjectorAspect, type StageProjector } from '../../shared/stage/projector.js';
import { screenHeight, screenWidth } from '../../shared/stage/screen.js';
import type { StageObject } from '../../shared/stage/stage.js';
import type { VideoOutputConfig } from '../../shared/video/video.js';
import { currentLocale, t } from '../i18n/i18n.js';
import { openScreenRectDialog } from './screen-rect-dialog.js';
import { modelName } from './stage-library-panel.js';

/**
 * @param objects - Objects of the stage, for the screens and the other projectors
 */
export function projectorControls(
    id: string,
    projector: StageProjector,
    objects: readonly StageObject[],
    outputs: readonly VideoOutputConfig[],
    change: (projector: StageProjector) => void
): Stack {
    const format = new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1 });
    const output = new SelectField<string>({
        label: t('timeline.videoOutput'),
        options: [{ value: '', label: t('timeline.noOutput') }, ...outputs.map((item) => ({ value: item.id, label: item.name }))],
        value: outputs.some((item) => item.id === projector.output) ? projector.output : ''
    });
    output.onChange((value) => change({ ...projector, output: value }));
    const others = (screen: string): StageObject[] => objects.filter((object) => object.id !== id && object.projector?.onto === screen);
    // A full screen of projectors takes no more
    const screens = objects.filter((object) => object.model === 'projection-screen' && (object.id === projector.onto || others(object.id).length < MAX_SCREEN_PROJECTORS));
    const onto = new SelectField<string>({
        label: t('stage.projector.onto'),
        options: [{ value: '', label: t('stage.projector.noScreen') }, ...screens.map((screen) => ({
            value: screen.id,
            label: `${modelName(screen.model)} (${screen.position.map((value) => format.format(value)).join(' / ')})`
        }))],
        value: projector.onto ?? ''
    });
    onto.onChange((value) => change({ ...projector, onto: value === '' ? null : value }));
    const aspect = new SelectField<ProjectorAspect>({
        label: t('stage.projector.aspect'),
        options: PROJECTOR_ASPECTS.map((value) => ({ value, label: value })),
        value: projector.aspect
    });
    aspect.onChange((value) => change({ ...projector, aspect: value }));
    const screen = screens.find((object) => object.id === projector.onto)?.screen;
    const rect = new Key({ label: t('stage.projector.rect') });
    rect.setDisabled(!screen);
    rect.onPress(() => {
        if (screen && projector.onto !== null) {
            const width = screenWidth(screen);
            const height = screenHeight(screen);
            openScreenRectDialog(
                { width, height },
                projector,
                others(projector.onto).flatMap((object) => object.projector === null ? [] : [coveredRect(object.projector, width, height)]),
                (next) => change({ ...projector, rect: next })
            );
        }
    });
    return new Stack({
        gap: 8,
        children: [output, aspect, onto, rect, ...(projector.onto === null ? [new Label({ text: t('stage.projector.notDrawn'), size: 'small', tone: 'secondary' })] : [])]
    });
}
