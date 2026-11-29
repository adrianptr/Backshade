/**
 * Addresses of the media of the show of this page. The page of a window
 * that follows no show (a video output, the stage) uses the only show of
 * its engine.
 */

import { ANY_SHOW, showMediaUrl } from '../../shared/audio/playback-protocol.js';

let showId: string | null = null;

/** Sets the show of the page, null when it is in none */
export function setMediaShow(id: string | null): void {
    showId = id;
}

/**
 * Address of a file of the media of the show.
 * @param file - Path relative to the media folder, with / between folders
 */
export function mediaUrl(file: string): string {
    return showMediaUrl(showId ?? ANY_SHOW, file);
}
