/**
 * Sessions of the remote clients. A client enters with the PIN of the
 * operator entered on this instance and acts as that operator: the session
 * lasts only while that operator, with that PIN, stays entered. Wrong PINs
 * lock the address that typed them, and many of them lock every address.
 */

import { randomBytes } from 'node:crypto';
import { isValidPin } from '../../shared/show/operators';
import { matchesPin } from '../operators/operator-pin';
import type { OperatorSessionInfo } from '../services/operator-service';
import { PinLock } from './pin-lock';

const MAX_SESSIONS = 64;

/** Why entering failed */
export type LoginError = 'no-operator' | 'wrong-pin' | 'pin-locked';

/** Result of a login: the session token, or why it failed */
export type LoginResult = { token: string } | { error: LoginError };

export class RemoteAuth {
    private readonly operators: OperatorSessionInfo;
    private readonly sessions = new Map<string, { operatorId: string; pinHash: string }>();
    /** Sessions of clients that opened or closed a show and may enter again */
    readonly waiting = new Set<string>();
    private readonly pins = new PinLock();

    constructor(operators: OperatorSessionInfo) {
        this.operators = operators;
    }

    /** An operator is entered on the instance: remote clients may enter */
    get open(): boolean {
        return this.operators.current() !== null;
    }

    async login(address: string, pin: unknown): Promise<LoginResult> {
        if (this.pins.isLocked(address)) {
            return { error: 'pin-locked' };
        }
        const current = this.operators.current();
        if (current === null) {
            return { error: 'no-operator' };
        }
        if (!isValidPin(pin) || !matchesPin(pin, current.operator)) {
            await this.pins.fail(address);
            return { error: 'wrong-pin' };
        }
        this.pins.succeed(address);
        this.revokeEnded();
        if (this.sessions.size >= MAX_SESSIONS) {
            this.sessions.delete(this.sessions.keys().next().value as string);
        }
        const token = randomBytes(32).toString('hex');
        this.sessions.set(token, { operatorId: current.operator.id, pinHash: current.operator.pinHash });
        return { token };
    }

    /** The session belongs to the operator entered now */
    isValid(token: string | null): boolean {
        const session = token === null ? undefined : this.sessions.get(token);
        const current = this.operators.current();
        return session !== undefined && current !== null
            && current.operator.id === session.operatorId && current.operator.pinHash === session.pinHash;
    }

    /** Binds a session to the operator entered now (a client that entered again from remote) */
    rebind(token: string): void {
        const current = this.operators.current();
        if (current !== null && this.sessions.has(token)) {
            this.sessions.set(token, { operatorId: current.operator.id, pinHash: current.operator.pinHash });
        }
    }

    logout(token: string): void {
        this.sessions.delete(token);
    }

    /**
     * Forgets the sessions of operators no longer entered, unless they wait
     * to enter again: once an operator left, coming back asks the PIN anew.
     */
    revokeEnded(): void {
        for (const token of [...this.sessions.keys()]) {
            if (!this.isValid(token) && !this.waiting.has(token)) {
                this.sessions.delete(token);
            }
        }
    }
}
