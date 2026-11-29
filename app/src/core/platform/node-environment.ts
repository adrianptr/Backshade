/**
 * Environment of the core alone, on Node.js. Imported first by its entry
 * point, so it is set before the other modules of the core load. The data
 * folder is the one of the system for the applications, or the one given
 * with --data; the resources are those of the package the core comes from.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setEnvironment } from './environment';

const NAME = 'Backshade';
const DATA_FOLDER = 'Backshade Core';

/** Value of an option of the command line: --name value or --name=value */
export function option(name: string): string | null {
    const args = process.argv.slice(2);
    for (const [index, arg] of args.entries()) {
        if (arg === `--${name}`) {
            return args[index + 1] ?? null;
        }
        if (arg.startsWith(`--${name}=`)) {
            return arg.slice(name.length + 3);
        }
    }
    return null;
}

/** Folder of the data of the applications, on each system */
function systemDataDir(): string {
    const home = os.homedir();
    if (process.platform === 'win32') {
        return process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
    }
    if (process.platform === 'darwin') {
        return path.join(home, 'Library', 'Application Support');
    }
    return process.env.XDG_CONFIG_HOME ?? path.join(home, '.config');
}

/** Documents folder of the user, also when it has another name (XDG) */
function documentsDir(): string {
    return process.env.XDG_DOCUMENTS_DIR ?? path.join(os.homedir(), 'Documents');
}

// This module is compiled into dist/node/core/platform: the package is four folders above
const resourcesDir = path.resolve(option('resources') ?? path.join(__dirname, '..', '..', '..', '..'));
const version = (JSON.parse(fs.readFileSync(path.join(resourcesDir, 'package.json'), 'utf8')) as { version: string }).version;

setEnvironment({
    name: NAME,
    version,
    dataDir: path.resolve(option('data') ?? path.join(systemDataDir(), DATA_FOLDER)),
    documentsDir: documentsDir(),
    resourcesDir
});
