/**
 * Paths of the core: the bundled resources and the libraries of the user,
 * from the folders of the environment.
 */

import path from 'node:path';
import { environment } from './platform/environment';

const { resourcesDir, dataDir } = environment();

/** Folder with the compiled interface, served to the windows and to the browsers */
export const WEB_ROOT = path.join(resourcesDir, 'dist', 'web');

/** Language packs included in the application */
export const BUNDLED_LOCALES_DIR = path.join(WEB_ROOT, 'locales');

/** Language packs installed by the user, in the data folder */
export const USER_LOCALES_DIR = path.join(dataDir, 'locales');

/** Show templates included in the application */
export const BUNDLED_TEMPLATES_DIR = path.join(resourcesDir, 'templates');

/** Show templates created by the user */
export const USER_TEMPLATES_DIR = path.join(dataDir, 'templates');

/** Fixture definitions included in the application */
export const BUNDLED_FIXTURES_DIR = path.join(resourcesDir, 'assets', 'fixtures');

/** Fixture definitions created or imported by the user */
export const USER_FIXTURES_DIR = path.join(dataDir, 'fixtures');

/** Personal library of imported 3D models, for all the shows */
export const USER_MODELS_DIR = path.join(dataDir, 'models');

/**
 * Path of a file of the compiled interface, null when it would be outside of it.
 * @param pathname - Path of the address, for example '/renderer/index.html'
 */
export function resolveWebFile(pathname: string): string | null {
    const filePath = path.normalize(path.join(WEB_ROOT, decodeURIComponent(pathname)));
    if (filePath !== WEB_ROOT && !filePath.startsWith(WEB_ROOT + path.sep)) {
        return null;
    }
    return filePath;
}
