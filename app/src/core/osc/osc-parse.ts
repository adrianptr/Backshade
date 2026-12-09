/**
 * Decoding of OSC 1.0 messages received from a control surface: the address
 * and the value of the first argument (integers, floats, doubles, true and
 * false), also inside a bundle. Strings and other arguments are skipped.
 * Native Node.js, no dependency; the counterpart of `osc-message.ts`.
 */

/** Message decoded: the value is null when the message has no numeric argument */
export interface OscReceived {
    address: string;
    value: number | null;
}

/** Reads an OSC string at an offset: the text and the offset of what follows it */
function readString(data: Buffer, offset: number): { text: string; next: number } | null {
    const end = data.indexOf(0, offset);
    if (end < 0) {
        return null;
    }
    return { text: data.toString('ascii', offset, end), next: offset + Math.ceil((end - offset + 1) / 4) * 4 };
}

function parseMessage(data: Buffer): OscReceived | null {
    const address = readString(data, 0);
    if (address === null || !address.text.startsWith('/')) {
        return null;
    }
    // A message without type tags (old software) has no arguments
    const tags = address.next < data.length ? readString(data, address.next) : null;
    if (tags === null || !tags.text.startsWith(',')) {
        return { address: address.text, value: null };
    }
    let offset = tags.next;
    for (const tag of tags.text.slice(1)) {
        switch (tag) {
            case 'i':
                return offset + 4 <= data.length ? { address: address.text, value: data.readInt32BE(offset) } : null;
            case 'f':
                return offset + 4 <= data.length ? { address: address.text, value: data.readFloatBE(offset) } : null;
            case 'd':
                return offset + 8 <= data.length ? { address: address.text, value: data.readDoubleBE(offset) } : null;
            case 'T':
                return { address: address.text, value: 1 };
            case 'F':
                return { address: address.text, value: 0 };
            case 's': {
                const skipped = readString(data, offset);
                if (skipped === null) {
                    return null;
                }
                offset = skipped.next;
                break;
            }
            case 'h':
                offset += 8;
                break;
            case 'N':
            case 'I':
                break;
            default:
                offset += 4;
        }
    }
    return { address: address.text, value: null };
}

/**
 * Decodes a packet: a message, or the messages of a bundle in order.
 * What is not OSC gives an empty list.
 */
export function parseOsc(data: Buffer): OscReceived[] {
    if (data.length >= 16 && data.toString('ascii', 0, 8) === '#bundle\0') {
        const result: OscReceived[] = [];
        let offset = 16;
        while (offset + 4 <= data.length) {
            const size = data.readInt32BE(offset);
            offset += 4;
            if (size <= 0 || offset + size > data.length) {
                break;
            }
            result.push(...parseOsc(data.subarray(offset, offset + size)));
            offset += size;
        }
        return result;
    }
    const message = parseMessage(data);
    return message === null ? [] : [message];
}
