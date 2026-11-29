/**
 * Dispatch of requests to the engine methods. It is independent of the
 * transport: IPC and, in the future, WebSocket use the same router.
 */

import type { EngineMethod, EngineMethods } from '../../shared/transport/engine-api';
import { isRequestMessage, type ResponseMessage } from '../../shared/transport/protocol';
import { EngineError } from './engine-error';

/** Origin of a request */
export interface RequestContext {
    /**
     * Transport the request comes from; internal is the engine itself, without
     * permission checks
     */
    transport: 'ipc' | 'remote' | 'internal';
    /**
     * Connection the request comes from (a window, a remote client), to tell
     * apart who holds an edit lock
     */
    client?: string;
    /** Network address of a remote client, for the PIN guesses */
    address?: string;
}

/**
 * Check run before every method; it throws an EngineError when the method
 * is not allowed.
 */
export type RequestGuard = (method: EngineMethod, context: RequestContext, params: unknown) => void;

/** Handler of a method */
export type MethodHandler<M extends EngineMethod> = (
    params: unknown,
    context: RequestContext
) => EngineMethods[M]['result'] | Promise<EngineMethods[M]['result']>;

export class RequestRouter {
    private readonly handlers = new Map<string, MethodHandler<EngineMethod>>();
    private readonly guards: RequestGuard[] = [];
    private readonly goneListeners = new Set<(client: string) => void>();

    /**
     * Adds a check run before every method, in the order they were added
     * (the permissions of the operator, then the edit locks).
     */
    addGuard(guard: RequestGuard): void {
        this.guards.push(guard);
    }

    /** Tells that a connection ended: what it held is released */
    clientGone(client: string): void {
        for (const listener of [...this.goneListeners]) {
            listener(client);
        }
    }

    /** Registers a listener for the connections that end */
    onClientGone(listener: (client: string) => void): () => void {
        this.goneListeners.add(listener);
        return () => {
            this.goneListeners.delete(listener);
        };
    }

    /**
     * Registers the handler of a method. Parameters arrive as unknown:
     * the handler checks them before using them.
     */
    register<M extends EngineMethod>(method: M, handler: MethodHandler<M>): void {
        if (this.handlers.has(method)) {
            throw new Error(`Method already registered: ${method}`);
        }
        this.handlers.set(method, handler as MethodHandler<EngineMethod>);
    }

    /**
     * Runs a request and always returns a response, errors included.
     */
    async handle(message: unknown, context: RequestContext): Promise<ResponseMessage> {
        if (!isRequestMessage(message)) {
            return { type: 'response', id: -1, ok: false, error: { code: 'invalid-message', message: 'Invalid message' } };
        }

        const handler = this.handlers.get(message.method);
        if (handler === undefined) {
            return {
                type: 'response',
                id: message.id,
                ok: false,
                error: { code: 'unknown-method', message: `Unknown method: ${message.method}` }
            };
        }

        try {
            for (const guard of this.guards) {
                guard(message.method as EngineMethod, context, message.params);
            }
            const result = await handler(message.params, context);
            return { type: 'response', id: message.id, ok: true, result };
        } catch (error) {
            if (error instanceof EngineError) {
                return { type: 'response', id: message.id, ok: false, error: { code: error.code, message: error.message } };
            }
            console.error(`Error in method ${message.method}`, error);
            const description = error instanceof Error ? error.message : String(error);
            return { type: 'response', id: message.id, ok: false, error: { code: 'method-failed', message: description } };
        }
    }
}
