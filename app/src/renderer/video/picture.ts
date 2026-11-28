/**
 * Pictures of the layers of a composition: their size and how they fill it.
 */

export type Picture = (HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) & { dataset: DOMStringMap };

/** Size of a picture, zero while it is not ready */
export function pictureSize(picture: Picture): [number, number] {
    if (picture instanceof HTMLVideoElement) {
        return picture.readyState >= 2 ? [picture.videoWidth, picture.videoHeight] : [0, 0];
    }
    return picture instanceof HTMLImageElement ? [picture.complete ? picture.naturalWidth : 0, picture.naturalHeight] : [picture.width, picture.height];
}

/** Scale from composition to picture coordinates, around the middle, as the fit of the layer asks */
export function fitScale(picture: Picture, pictureRatio: number, outputRatio: number): [number, number] {
    const mode = picture.dataset.fit;
    // Texts and timers are drawn at the size of the composition
    if (picture instanceof HTMLCanvasElement || mode === 'stretch') {
        return [1, 1];
    }
    const wider = pictureRatio > outputRatio;
    const cover = mode !== 'fit';
    return wider === cover ? [outputRatio / pictureRatio, 1] : [1, pictureRatio / outputRatio];
}
