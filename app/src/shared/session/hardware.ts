/**
 * Outputs of a show that the machines of a session can take: DMX universes,
 * video outputs, the audio player, the audio tracks of the timelines and the
 * external mixers. Each one is driven by one machine at a time; those nobody
 * took are the master's. When the machine holding some goes away they are
 * free at once, so a spare machine can take them. An output is named by a key, for example
 * "universe:2", "video:<id>", "player", "track:<id>" or "mixer:<id>".
 */

export const OUTPUT_KEY = /^(universe:\d{1,5}|video:[\w-]{1,64}|player|track:[\w-]{1,64}|mixer:[\w-]{1,64})$/;

/** An output taken by the operator of a connected machine */
export interface HeldOutput {
    key: string;
    operator: string;
    /** Name of the machine */
    machine: string;
}

/**
 * What the master remembers of the outputs of the nodes of a show, so that
 * after an unexpected end it does not send over a node still running them
 */
export interface HeldMemory {
    keys: string[];
    /** Of those, the universes a node sends through its own USB interfaces */
    usb: string[];
}

/** A node that went away holding outputs, told until its operator is back */
export interface LostNode {
    operator: string;
    machine: string;
    outputs: string[];
}
