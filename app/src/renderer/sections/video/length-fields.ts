/**
 * Fields of lengths of surfaces and outputs, typed in centimetres or metres
 * as chosen, remembered on this device. Values are kept in centimetres.
 */

import { ChoiceKeys, NumberField } from '../../../shared/framework/ts/index.js';
import { LENGTH_LIMITS } from '../../../shared/video/surface.js';
import { t } from '../../i18n/i18n.js';

export type LengthUnit = 'cm' | 'm';

const PREFERENCE = 'backshade.lengthUnit';

export interface LengthField {
    key: string;
    label: string;
    /** Centimetres */
    value: number;
    /** A position can be negative, a size cannot */
    position?: boolean;
}

export class LengthFields {
    readonly unitKeys: ChoiceKeys<LengthUnit>;
    readonly fields = new Map<string, NumberField>();
    private unit: LengthUnit = localStorage.getItem(PREFERENCE) === 'm' ? 'm' : 'cm';
    private readonly values = new Map<string, number>();
    private changed: () => void = () => undefined;

    constructor(list: readonly LengthField[]) {
        this.unitKeys = new ChoiceKeys<LengthUnit>({
            label: t('video.lengthUnit'),
            options: [{ value: 'cm', label: 'cm' }, { value: 'm', label: 'm' }],
            value: this.unit
        });
        for (const { key, label, value, position } of list) {
            const limits = position === true ? LENGTH_LIMITS.position : LENGTH_LIMITS.size;
            this.values.set(key, value);
            // The widest limits of both units: the value is checked in centimetres
            const field = new NumberField({ label, value: this.shown(value), min: limits.min / 100, max: limits.max, decimals: 3 });
            field.onChange((typed) => {
                const length = this.unit === 'm' ? typed * 100 : typed;
                this.values.set(key, Math.max(limits.min, Math.min(limits.max, Math.round(length * 1000) / 1000)));
                this.changed();
            });
            this.fields.set(key, field);
        }
        this.unitKeys.onChange((unit) => {
            this.unit = unit;
            localStorage.setItem(PREFERENCE, unit);
            this.fields.forEach((field, key) => field.setValue(this.shown(this.value(key))));
        });
    }

    onChange(listener: () => void): void {
        this.changed = listener;
    }

    /** Centimetres */
    value(key: string): number {
        return this.values.get(key) ?? 0;
    }

    private shown(centimetres: number): number {
        return this.unit === 'm' ? centimetres / 100 : centimetres;
    }
}
