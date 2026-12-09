/**
 * Measures the length of the files of the playlist items that have none, and
 * saves it in the project (decided by the human on 2026-11-29): the
 * Direction needs it to size the clips of its timeline. Done by the main
 * window of the application, whatever section is open; a remote client or a
 * window of a section leaves it to it.
 */

import { onShowChange, currentShow } from '../show/show-store.js';
import { showCovers } from '../show/operator-store.js';
import { mediaUrl } from '../show/show-media.js';
import { engine } from '../transport/engine.js';

/** Length of an audio file in seconds; null when it cannot be read */
function measure(file: string): Promise<number | null> {
    return new Promise((resolve) => {
        const element = document.createElement('audio');
        element.preload = 'metadata';
        element.onloadedmetadata = () => resolve(Number.isFinite(element.duration) && element.duration > 0 ? element.duration : null);
        element.onerror = () => resolve(null);
        element.src = mediaUrl(file);
    });
}

let running = false;
let again = false;

async function fill(): Promise<void> {
    if (running) {
        again = true;
        return;
    }
    running = true;
    try {
        do {
            again = false;
            if (currentShow() === null || !showCovers('audio')) {
                continue;
            }
            const audio = await engine().request('audio.get');
            const lengths: Record<string, number> = {};
            for (const item of audio.items.filter((entry) => entry.length === null)) {
                const length = await measure(item.file);
                if (length !== null) {
                    lengths[item.id] = length;
                }
            }
            if (Object.keys(lengths).length > 0) {
                await engine().request('audio.setLengths', { lengths });
            }
        } while (again);
    } catch {
        // Measured again at the next change
    } finally {
        running = false;
    }
}

/** Starts to follow the playlist of the open project */
export function followAudioLengths(): void {
    onShowChange(() => void fill());
    engine().on('audio.changed', () => void fill());
    void fill();
}
