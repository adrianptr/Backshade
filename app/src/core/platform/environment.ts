/**
 * What the core needs from the place where it runs: its name and version
 * and its folders. The entry point sets it once, before the rest of the
 * core is loaded, since some modules read it as they load.
 */

export interface Environment {
    /** Name of the application */
    name: string;
    /** Version of the application */
    version: string;
    /** Folder of the data of this computer (settings, user libraries) */
    dataDir: string;
    /** Documents folder of the user, where shows and copies go by default */
    documentsDir: string;
    /** Folder of the bundled resources (the one containing package.json) */
    resourcesDir: string;
}

let current: Environment | null = null;

/**
 * Sets the environment. To be called once, by the entry point.
 */
export function setEnvironment(environment: Environment): void {
    if (current !== null) {
        throw new Error('The environment of the core is already set');
    }
    current = { ...environment };
}

/** The environment set by the entry point */
export function environment(): Environment {
    if (current === null) {
        throw new Error('The environment of the core is not set');
    }
    return current;
}
