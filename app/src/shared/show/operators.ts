/**
 * Operators of a project: each one has a name, which tells who they are on
 * the network, and a 4 digit PIN, and all of them have the same
 * permissions on the project (decided by the human on 2026-11-29). Every
 * project has operators: older shows without them ask for the first one.
 */

/** Working sections of the interface, shown or not by the contexts of the project */
export const OPERATOR_SECTIONS = ['console', 'virtualConsole', 'timeline', 'patch', 'matrices', 'audio', 'video', 'gobo', 'redundancy', 'output', 'media', 'stage'] as const;

export type OperatorSection = typeof OPERATOR_SECTIONS[number];

/** Access to a section: hidden, read only (it can be seen and played) or editable */
export const SECTION_ACCESS = ['hidden', 'view', 'edit'] as const;

export type SectionAccess = typeof SECTION_ACCESS[number];

/** Digits of a PIN */
export const PIN_LENGTH = 4;

/** Maximum length of an operator name */
export const OPERATOR_NAME_LENGTH = 40;

/** Operator as saved in show.json: the PIN is kept only as a salted hash */
export interface ShowOperator {
    id: string;
    name: string;
    /** Random salt of the PIN hash, hexadecimal */
    pinSalt: string;
    /** Hash of the PIN, hexadecimal */
    pinHash: string;
}

/** Operator as the interface sees it, without the PIN */
export interface OperatorProfile {
    id: string;
    name: string;
}

/** Operator state of the open show */
export interface OperatorState {
    /** Identifier of the open show, null without a show */
    showId: string | null;
    /** The show has operators; false until the first operator of an older show is created */
    required: boolean;
    /** Operator who entered, null when nobody entered */
    operator: OperatorProfile | null;
}

/** A PIN is valid: exactly 4 digits */
export function isValidPin(pin: unknown): pin is string {
    return typeof pin === 'string' && new RegExp(`^[0-9]{${PIN_LENGTH}}$`).test(pin);
}

/** Checks the operators read from show.json; invalid entries are dropped */
export function normalizeOperators(value: unknown): ShowOperator[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const operators: ShowOperator[] = [];
    for (const item of value as unknown[]) {
        if (typeof item !== 'object' || item === null) {
            continue;
        }
        const input = item as Partial<ShowOperator>;
        if (typeof input.id !== 'string' || typeof input.name !== 'string' || typeof input.pinSalt !== 'string' || typeof input.pinHash !== 'string') {
            continue;
        }
        operators.push({
            id: input.id,
            name: input.name.slice(0, OPERATOR_NAME_LENGTH),
            pinSalt: input.pinSalt,
            pinHash: input.pinHash
        });
    }
    return operators;
}

/** Two operator names are the same, letter case ignored */
export function sameOperatorName(a: string, b: string): boolean {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Profile of an operator, without the PIN */
export function operatorProfile(operator: ShowOperator): OperatorProfile {
    return { id: operator.id, name: operator.name };
}
