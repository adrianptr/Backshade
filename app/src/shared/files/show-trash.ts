/**
 * Trash of a show: what is moved to the trash inside a show folder goes
 * to its trash folder. Outside a show there is no trash, only the delete for
 * good. Paths are compared as text, so the interface can tell it too.
 */

import { SHOW_FOLDER_EXTENSION } from '../show/show-document.js';

/** Name of the trash folder inside a show folder */
export const SHOW_TRASH_FOLDER = 'trash';

/**
 * Trash folder for a file or folder: the one of the show folder that holds
 * it, null when it is not inside a show or is already in its trash.
 */
export function showTrashFor(target: string): string | null {
    const parts = target.split(/[\\/]/);
    const separator = target.includes('\\') && !target.includes('/') ? '\\' : '/';
    // The innermost show folder holding the target, never the target itself
    for (let index = parts.length - 2; index >= 0; index -= 1) {
        if (parts[index].toLowerCase().endsWith(SHOW_FOLDER_EXTENSION)) {
            if (parts[index + 1] === SHOW_TRASH_FOLDER) {
                return null;
            }
            return [...parts.slice(0, index + 1), SHOW_TRASH_FOLDER].join(separator);
        }
    }
    return null;
}
