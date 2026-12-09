/**
 * Second engine of a redundancy (26.3.1, decided by the human on
 * 2026-12-09: the takeover must have no break). It opens the copy of the
 * project of the client and drives nothing: the hardware is the empty one,
 * the output is silenced and the mixers are not reached. It follows the live
 * state of the client with the pictures that come over the channel, each
 * put back with its age, so that when the client is lost it is already where
 * the client was and only has to be given the outputs (26.3.2).
 */

import { createEngine, type EngineParts } from '../engine/engine';
import { restoreLive } from '../live/live-parts';
import type { LiveSnapshot } from '../../shared/live/live-snapshot';

export class StandbyEngine {
    /** @param machineName - Name of this computer, for the edit locks */
    constructor(private readonly machineName: () => string) {}

    private engine: EngineParts | null = null;
    /** Folder of the copy the engine has open */
    private folder: string | null = null;
    /** Save of the client the open copy is from */
    private version: string | null = null;

    /** The engine, once a copy is open */
    parts(): EngineParts | null {
        return this.engine;
    }

    /**
     * Opens the copy, or opens it again when the client saved a newer version.
     * @returns true when the project was (re)opened
     */
    ensure(folder: string, version: string): boolean {
        if (this.engine !== null && this.folder === folder && this.version === version) {
            return false;
        }
        this.engine ??= createEngine(this.machineName, false, { standby: true });
        this.engine.session.open(folder);
        this.folder = folder;
        this.version = version;
        return true;
    }

    /**
     * Puts the engine where the client was.
     * @param age - Milliseconds passed since the picture was taken
     */
    follow(snapshot: LiveSnapshot, age: number): void {
        if (this.engine !== null && this.engine.session.summary() !== null) {
            restoreLive(this.engine.live, snapshot, age);
        }
    }

    /**
     * The client is lost: the engine is handed over to the machine, which
     * calls its wake() once the hardware is free (the engine of the machine
     * has to let it go first).
     * @returns the engine, null when no copy was open
     */
    takeOver(): EngineParts | null {
        const engine = this.engine;
        if (engine === null || engine.session.summary() === null) {
            return null;
        }
        this.engine = null;
        this.folder = null;
        this.version = null;
        return engine;
    }

    /** Drops the engine, as when the redundancy leaves its client */
    stop(): void {
        this.engine?.stop();
        this.engine = null;
        this.folder = null;
        this.version = null;
    }
}
