/**
 * locks.* methods: edit locks of the objects of the show. An editor takes
 * the lock of its object when it opens and releases it when it closes; while
 * another client holds it, the requests that change that object are refused
 * (object-locked). They are released also when their window, remote client
 * or node goes away, when the operator of this computer changes and when the
 * show changes. A node sends them to its master with the rest of the show.
 */

import { effectiveAccess } from '../../shared/show/operators';
import { changedKeys, lockSection, LOCK_KEY, type EditLock, type LockAnswer } from '../../shared/locks/edit-locks';
import { EditLockRegistry } from '../locks/edit-lock-registry';
import type { ShowSession } from '../shows/show-session';
import { EngineError } from '../transport/engine-error';
import type { EventBus } from '../transport/event-bus';
import { optionalString, requireObject, requireString } from '../transport/params';
import type { RequestContext, RequestRouter } from '../transport/request-router';
import type { OperatorSessionInfo } from './operator-service';

export function registerLockService(
    router: RequestRouter,
    bus: EventBus,
    session: ShowSession,
    operators: OperatorSessionInfo,
    machineName: (context: RequestContext) => string
): void {
    const locks = new EditLockRegistry(() => bus.emit('locks.changed', { locks: locks.list() }));

    /** The operator of a request: that of its node, or the one entered here */
    const operatorOf = (context: RequestContext): { name: string; admin: boolean; access: ReturnType<typeof effectiveAccess> } | null => {
        const operator = context.transport === 'node'
            ? session.operators().find((item) => item.id === context.operatorId)
            : operators.current()?.operator;
        return operator === undefined ? null : { name: operator.name, admin: operator.admin, access: effectiveAccess(operator) };
    };

    router.addGuard((method, context, params) => {
        if (context.transport === 'internal' || method.startsWith('locks.')) {
            return;
        }
        const holder = locks.blocking(changedKeys(method, params), context.client);
        if (holder !== null) {
            throw new EngineError('object-locked', `${holder.operator} is editing this on ${holder.machine}`);
        }
    });

    router.register('locks.take', (params, context): LockAnswer => {
        const key = requireString(requireObject(params), 'key');
        const section = lockSection(key);
        if (!LOCK_KEY.test(key) || section === null || context.client === undefined) {
            throw new EngineError('invalid-params', 'Invalid lock');
        }
        const operator = operatorOf(context);
        if (session.summary() === null || operator === null) {
            throw new EngineError('operator-required', 'Enter the PIN of an operator');
        }
        // Only who can change the object holds it: a read-only operator never stops the others
        if (operator.access[section] !== 'edit') {
            throw new EngineError('operator-not-allowed', 'This operator cannot edit it');
        }
        const lock: EditLock = { key, operator: operator.name, machine: machineName(context), remote: context.transport === 'remote' || (context.client.includes('/remote:')) };
        const holder = locks.take(lock, context.client);
        return holder === null ? { taken: true } : { taken: false, holder };
    });

    // Without a key, every lock of the client
    router.register('locks.release', (params, context) => {
        const key = optionalString(requireObject(params ?? {}), 'key');
        if (context.client !== undefined) {
            if (key === undefined) {
                locks.releaseClient(context.client);
            } else {
                locks.release(key, context.client);
            }
        }
        return undefined;
    });

    router.register('locks.list', () => locks.list());

    router.onClientGone((client) => locks.releaseClient(client));

    // Another show, or none
    session.onContentChange((part) => {
        if (part === 'all') {
            locks.clear();
        }
    });

    // Another operator on this computer: its windows and remote clients start again
    let entered: string | null = null;
    bus.addSink((message) => {
        if (message.event !== 'operators.changed') {
            return;
        }
        const now = operators.current()?.operator.id ?? null;
        if (now !== entered) {
            entered = now;
            locks.releaseWhere((client) => !client.startsWith('node:'));
        }
    });
}
