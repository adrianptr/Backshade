/**
 * Keeps the videos of the layers on the clock of the engine, so that every
 * copy of an output shows the same frame: a video starts from the time its
 * source was put on, is nudged when it drifts a little and moved when it is
 * far off.
 */

/** Drift left alone and drift beyond which the video jumps, in seconds */
const CLOSE = 0.03;
const FAR = 0.4;

/** @param since - When the source was put on, in milliseconds of the system clock */
export function followClock(video: HTMLVideoElement, since: number): void {
    const { duration } = video;
    // A live input or a file without length plays on its own
    if (video.srcObject !== null || !Number.isFinite(duration) || duration <= 0 || video.seeking) {
        return;
    }
    const elapsed = Math.max(0, (Date.now() - since) / 1000);
    if (!video.loop && elapsed >= duration) {
        return;
    }
    let behind = (video.loop ? elapsed % duration : elapsed) - video.currentTime;
    // The short way round a loop
    if (video.loop && Math.abs(behind) > duration / 2) {
        behind -= Math.sign(behind) * duration;
    }
    if (Math.abs(behind) > FAR) {
        video.currentTime = video.loop ? elapsed % duration : elapsed;
        video.playbackRate = 1;
    } else {
        video.playbackRate = Math.abs(behind) > CLOSE ? 1 + Math.max(-0.08, Math.min(0.08, behind * 0.5)) : 1;
    }
}
