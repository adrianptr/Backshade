/**
 * Elgato Stream Deck of the "second generation" family (MK.2, original v2,
 * XL and Neo), spoken to over HID: the models, how the keys are read from an
 * input report, how an image is cut into output reports, and the feature
 * reports for the brightness and the reset. Pure functions on bytes, so the
 * protocol is checked without a device; the window that owns the device sends
 * what these functions give. The images are JPEG, turned by 180 degrees, one
 * for each key.
 * Not covered: the Mini and the original v1 (images in BMP), the Plus (dials
 * and touch strip), the pedal.
 */

/** Vendor of Elgato */
export const STREAM_DECK_VENDOR = 0x0fd9;

/** Model of a Stream Deck */
export interface StreamDeckModel {
    name: string;
    columns: number;
    rows: number;
    /** Side of the square image of a key, in pixels */
    iconSize: number;
}

/** Models known by their product number */
export const STREAM_DECK_MODELS: Readonly<Record<number, StreamDeckModel>> = {
    0x006d: { name: 'Stream Deck', columns: 5, rows: 3, iconSize: 72 },
    0x0080: { name: 'Stream Deck MK.2', columns: 5, rows: 3, iconSize: 72 },
    0x00a5: { name: 'Stream Deck MK.2', columns: 5, rows: 3, iconSize: 72 },
    0x006c: { name: 'Stream Deck XL', columns: 8, rows: 4, iconSize: 96 },
    0x008f: { name: 'Stream Deck XL', columns: 8, rows: 4, iconSize: 96 },
    0x009a: { name: 'Stream Deck Neo', columns: 4, rows: 2, iconSize: 96 }
};

/** Keys of a model */
export const keyCount = (model: StreamDeckModel): number => model.columns * model.rows;

/** Report ids and sizes of the second generation */
const IMAGE_REPORT = 0x02;
const FEATURE_REPORT = 0x03;
const INPUT_REPORT = 0x01;
/** Size of an output report, report id included */
const PACKET_SIZE = 1024;
const IMAGE_HEADER = 8;
/** Size of the feature report of the brightness and the reset, report id included */
const FEATURE_SIZE = 32;

/**
 * Keys pressed in an input report.
 * @param reportId - Id of the report
 * @param data - Bytes of the report without the id: the kind of input (0 for the keys), the number of keys on two bytes, then one byte for each key
 * @returns the state of every key; null when the report is not about the keys
 */
export function parseKeys(model: StreamDeckModel, reportId: number, data: Uint8Array): boolean[] | null {
    if (reportId !== INPUT_REPORT || data.length < 3 || data[0] !== 0) {
        return null;
    }
    const count = keyCount(model);
    return Array.from({ length: count }, (_, key) => (data[3 + key] ?? 0) !== 0);
}

/**
 * Output reports that show a JPEG image on a key. Every report goes to
 * `sendReport(2, data)`: `data` is the report without its id, always 1023 bytes.
 */
export function imageReports(key: number, jpeg: Uint8Array): Uint8Array[] {
    const room = PACKET_SIZE - 1 - (IMAGE_HEADER - 1);
    const reports: Uint8Array[] = [];
    for (let page = 0, offset = 0; offset < jpeg.length || page === 0; page++, offset += room) {
        const chunk = jpeg.subarray(offset, offset + room);
        const last = offset + room >= jpeg.length;
        const data = new Uint8Array(PACKET_SIZE - 1);
        // Command to set an image, key, last page, length of the chunk and number of the page (two bytes each, low first)
        data.set([0x07, key, last ? 1 : 0, chunk.length & 0xff, chunk.length >> 8, page & 0xff, page >> 8], 0);
        data.set(chunk, IMAGE_HEADER - 1);
        reports.push(data);
    }
    return reports;
}

/** Id of the output report of the images */
export const IMAGE_REPORT_ID = IMAGE_REPORT;
/** Id of the feature reports */
export const FEATURE_REPORT_ID = FEATURE_REPORT;

/** Feature report (without id) that sets the brightness, 0 to 100 */
export function brightnessReport(percent: number): Uint8Array {
    const data = new Uint8Array(FEATURE_SIZE - 1);
    data.set([0x08, Math.max(0, Math.min(100, Math.round(percent)))], 0);
    return data;
}

/** Feature report (without id) that shows the logo again and clears the keys */
export function resetReport(): Uint8Array {
    const data = new Uint8Array(FEATURE_SIZE - 1);
    data[0] = 0x02;
    return data;
}
