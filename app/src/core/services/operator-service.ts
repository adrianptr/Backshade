/**
 * Operators of the open show: entering with the PIN, leaving, managing the
 * operators and the check before every engine method. Every client has its
 * own operator: the windows of the computer share one, each remote client
 * (a tab of a browser) has its own. All the operators have the same
 * permissions. Who entered is forgotten when a show is opened or closed,
 * and when its operator is deleted or gets another PIN.
 */

import { randomUUID } from 'node:crypto';
import { isValidPin, operatorProfile, sameOperatorName, type OperatorProfile, type OperatorState, type ShowOperator } from '../../shared/show/operators';
import { METHOD_RULES } from '../operators/method-rules';
import { operatorName } from '../operators/new-operator';
import { hashPin, matchesPin } from '../operators/operator-pin';
import { PinLock } from '../remote/pin-lock';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { optionalString, requireObject, requireString } from '../transport/params';
import type { RequestContext, RequestRouter } from '../transport/request-router';

// Wrong PINs in a row on the computer before the PIN is refused for a while
const MAX_ATTEMPTS = 5;
const LOCK_MS = 30 * 1000;
// Wait after a wrong PIN on the computer, so that PINs cannot be tried quickly
const WRONG_PIN_DELAY_MS = 400;

/** Client whose operator a request uses: the computer, or one remote client */
function clientOf(context: RequestContext): string {
    return context.transport === 'remote' ? context.client ?? 'remote' : 'local';
}

/** Operator who entered on a client, with the PIN typed (kept only in memory) */
interface Entered {
    id: string;
    pin: string;
    /** Hash of the PIN when it entered: a new PIN puts it out */
    pinHash: string;
}

export interface OperatorSessionInfo {
    /** Operator who entered on the client of a request */
    current(context: RequestContext): { operator: ShowOperator; pin: string } | null;
    /** Enters the client of a request as an operator of the open show, for example who just created it */
    signIn(context: RequestContext, id: string, pin: string): void;
}

export function registerOperatorService(router: RequestRouter, bus: EventBus, session: ShowSession): OperatorSessionInfo {
    const entered = new Map<string, Entered>();
    const remotePins = new PinLock();
    let failures = 0;
    let lockedUntil = 0;

    const operatorOf = (client: string): ShowOperator | undefined => {
        const entry = entered.get(client);
        return entry === undefined ? undefined : session.operators().find((operator) => operator.id === entry.id);
    };
    const state = (context: RequestContext): OperatorState => {
        const operator = operatorOf(clientOf(context));
        return {
            showId: session.summary()?.id ?? null,
            required: session.operators().length > 0,
            operator: operator === undefined ? null : operatorProfile(operator)
        };
    };
    const profiles = (): OperatorProfile[] => session.operators().map(operatorProfile);
    // Each client asks again for its own state
    const changed = (): void => bus.emit('operators.changed', {});
    const enter = (client: string, operator: ShowOperator, pin: string): void => {
        entered.set(client, { id: operator.id, pin, pinHash: operator.pinHash });
    };

    /** Any operator who entered, or anyone while the show waits for its first operator */
    const requireManager = (context: RequestContext): void => {
        if (session.operators().length > 0 && operatorOf(clientOf(context)) === undefined) {
            throw new EngineError('operator-required', 'Enter the PIN of an operator');
        }
    };

    session.onContentChange((part) => {
        if (part === 'all') {
            entered.clear();
            failures = 0;
            changed();
        } else if (part === 'operators') {
            // Who lost its operator, or its PIN, is out
            for (const [client, entry] of entered) {
                const operator = session.operators().find((item) => item.id === entry.id);
                if (operator === undefined || operator.pinHash !== entry.pinHash) {
                    entered.delete(client);
                }
            }
            changed();
        }
    });
    // A remote client that goes away forgets its operator
    router.onClientGone((client) => {
        if (entered.delete(client)) {
            changed();
        }
    });

    router.addGuard((method, context) => {
        if (context.transport === 'internal') {
            return;
        }
        // Without a show there are no operators; with a show, only free methods work until an operator entered
        // (a show without operators first creates its first operator, with the free operators.save)
        if (session.summary() === null || METHOD_RULES[method]?.kind === 'free') {
            return;
        }
        if (operatorOf(clientOf(context)) === undefined) {
            throw new EngineError('operator-required', 'Enter the PIN of an operator');
        }
    });

    router.register('operators.getState', (_params, context) => state(context));

    router.register('operators.login', async (params, context) => {
        const input = requireObject(params);
        const pin = requireString(input, 'pin');
        const address = context.address ?? '';
        const remote = context.transport === 'remote';
        if (remote ? remotePins.isLocked(address) : Date.now() < lockedUntil) {
            throw new EngineError('pin-locked', 'Too many wrong PINs, wait');
        }
        const operator = isValidPin(pin) ? session.operators().find((item) => matchesPin(pin, item)) : undefined;
        if (operator === undefined) {
            if (remote) {
                await remotePins.fail(address);
            } else {
                failures += 1;
                if (failures >= MAX_ATTEMPTS) {
                    failures = 0;
                    lockedUntil = Date.now() + LOCK_MS;
                }
                await new Promise((resolve) => setTimeout(resolve, WRONG_PIN_DELAY_MS));
            }
            throw new EngineError('wrong-pin', 'Wrong PIN');
        }
        if (remote) {
            remotePins.succeed(address);
        } else {
            failures = 0;
        }
        enter(clientOf(context), operator, pin);
        changed();
        return { state: state(context), choices: [] };
    });

    router.register('operators.logout', (_params, context) => {
        entered.delete(clientOf(context));
        changed();
        return state(context);
    });

    router.register('operators.list', (_params, context) => {
        requireManager(context);
        return profiles();
    });

    router.register('operators.save', (params, context) => {
        requireManager(context);
        const input = requireObject(params);
        const operators = session.operators();
        const id = optionalString(input, 'id');
        const name = operatorName(requireString(input, 'name'));
        const pin = optionalString(input, 'pin');
        if (pin !== undefined && !isValidPin(pin)) {
            throw new EngineError('invalid-pin', 'The PIN has 4 digits');
        }
        const existing = id === undefined ? undefined : operators.find((operator) => operator.id === id);
        if (id !== undefined && existing === undefined) {
            throw new EngineError('operator-not-found', `Operator not found: ${id}`);
        }
        // One enters with the PIN alone, and the name tells who it is on the network: both are unique
        if (pin !== undefined && operators.some((operator) => operator.id !== id && matchesPin(pin, operator))) {
            throw new EngineError('pin-in-use', 'Another operator has this PIN');
        }
        if (operators.some((operator) => operator.id !== id && sameOperatorName(operator.name, name))) {
            throw new EngineError('name-in-use', 'Another operator has this name');
        }
        let operator: ShowOperator;
        if (existing !== undefined) {
            operator = { ...existing, name, ...(pin === undefined ? {} : hashPin(pin)) };
        } else if (pin !== undefined) {
            operator = { id: randomUUID(), name, ...hashPin(pin) };
        } else {
            throw new EngineError('invalid-pin', 'A new operator needs a PIN');
        }
        const client = clientOf(context);
        // The first operator protects the show and enters at once; who changes its own PIN stays in.
        // Set before the change is told, so the check of the PINs keeps them
        if (pin !== undefined && (operators.length === 0 || entered.get(client)?.id === operator.id)) {
            enter(client, operator, pin);
        }
        session.setOperators(existing === undefined ? [...operators, operator] : operators.map((item) => item.id === operator.id ? operator : item));
        return profiles();
    });

    router.register('operators.delete', (params, context) => {
        requireManager(context);
        const id = requireString(requireObject(params), 'id');
        const operators = session.operators();
        if (entered.get(clientOf(context))?.id === id) {
            throw new EngineError('operator-in-use', 'The operator who entered here cannot be deleted');
        }
        if (operators.length === 1 && operators[0].id === id) {
            throw new EngineError('last-operator', 'The show needs an operator');
        }
        session.setOperators(operators.filter((operator) => operator.id !== id));
        return profiles();
    });

    return {
        current: (context) => {
            const client = clientOf(context);
            const operator = operatorOf(client);
            const entry = entered.get(client);
            return operator === undefined || entry === undefined ? null : { operator, pin: entry.pin };
        },
        signIn: (context, id, pin) => {
            const operator = session.operators().find((item) => item.id === id);
            if (operator !== undefined) {
                enter(clientOf(context), operator, pin);
                changed();
            }
        }
    };
}
