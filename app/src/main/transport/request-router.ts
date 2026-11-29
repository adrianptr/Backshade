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
     * permission checks; node is a machine of the session, with its operator
     */
    transport: 'ipc' | 'remote' | 'internal' | 'node';
    /** Operator of a node */
    operatorId?: string;
    /** Machine of a node */
    node?: string;
    /**
     * Connection the request comes from (a window, a remote client, a client
     * of a node), to tell apart who holds an edit lock
     */
    client?: string;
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

/** Takes a request elsewhere (a node sends it to the master); null to run it here */
export type RequestForwarder = (method: string, params: unknown, id: number, context: RequestContext) => Promise<ResponseMessage> | null;

/** Watches a request that runs here; what it returns is called when it ends */
export type RequestWatcher = (method: EngineMethod, context: RequestContext) => (ok: boolean) => void;

/** Runs a handler, maybe later or telling others */
export type RequestRunner = (method: EngineMethod, params: unknown, run: () => unknown) => unknown;

export class RequestRouter {
    private readonly handlers = new Map<string, MethodHandler<EngineMethod>>();
    private readonly guards: RequestGuard[] = [];
    private readonly goneListeners = new Set<(client: string) => void>();
    private forwarder: RequestForwarder | null = null;
    private watcher: RequestWatcher | null = null;

    private runner: RequestRunner | null = null;

    setRunner(runner: RequestRunner): void {
        this.runner = runner;
    }

    setWatcher(watcher: RequestWatcher): void {
        this.watcher = watcher;
    }

    setForwarder(forwarder: RequestForwarder): void {
        this.forwarder = forwarder;
    }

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

        const elsewhere = this.forwarder?.(message.method, message.params, message.id, context) ?? null;
        if (elsewhere !== null) {
            return elsewhere;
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

        let done: ((ok: boolean) => void) | null = null;
        try {
            for (const guard of this.guards) {
                guard(message.method as EngineMethod, context, message.params);
            }
            done = this.watcher?.(message.method as EngineMethod, context) ?? null;
            const run = (): ReturnType<MethodHandler<EngineMethod>> => handler(message.params, context);
            const result = await (this.runner === null ? run() : this.runner(message.method as EngineMethod, message.params, run) as ReturnType<typeof run>);
            done?.(true);
            return { type: 'response', id: message.id, ok: true, result };
        } catch (error) {
            done?.(false);
            if (error instanceof EngineError) {
                return { type: 'response', id: message.id, ok: false, error: { code: error.code, message: error.message } };
            }
            console.error(`Error in method ${message.method}`, error);
            const description = error instanceof Error ? error.message : String(error);
            return { type: 'response', id: message.id, ok: false, error: { code: 'method-failed', message: description } };
        }
    }
}
