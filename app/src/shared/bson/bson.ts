/**
 * Encoder and decoder of BSON (bsonspec.org), written for the project files
 * and the definitions of the project (decided by the human on 2026-11-29: no
 * library). They handle what a project holds: documents, arrays, texts,
 * numbers, booleans, null and binary data. Integers that fit are written as
 * int32 or int64, the other numbers as double; a value that is undefined is
 * left out of a document and becomes null in an array, like in JSON. Works in
 * Node.js and in browsers, on Uint8Array.
 */

const TYPE_DOUBLE = 0x01;
const TYPE_STRING = 0x02;
const TYPE_DOCUMENT = 0x03;
const TYPE_ARRAY = 0x04;
const TYPE_BINARY = 0x05;
const TYPE_BOOLEAN = 0x08;
const TYPE_NULL = 0x0a;
const TYPE_INT32 = 0x10;
const TYPE_INT64 = 0x12;

const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;

/** What can be written: a document at the top */
export type BsonValue = null | boolean | number | string | Uint8Array | BsonValue[] | { [key: string]: BsonValue | undefined };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** A growing buffer of bytes */
class Writer {
    private bytes = new Uint8Array(1024);
    private view = new DataView(this.bytes.buffer);
    length = 0;

    private room(extra: number): void {
        if (this.length + extra > this.bytes.length) {
            const next = new Uint8Array(Math.max(this.bytes.length * 2, this.length + extra));
            next.set(this.bytes.subarray(0, this.length));
            this.bytes = next;
            this.view = new DataView(next.buffer);
        }
    }

    byte(value: number): void {
        this.room(1);
        this.bytes[this.length++] = value;
    }

    int32(value: number): void {
        this.room(4);
        this.view.setInt32(this.length, value, true);
        this.length += 4;
    }

    int64(value: number): void {
        this.room(8);
        this.view.setBigInt64(this.length, BigInt(value), true);
        this.length += 8;
    }

    double(value: number): void {
        this.room(8);
        this.view.setFloat64(this.length, value, true);
        this.length += 8;
    }

    raw(data: Uint8Array): void {
        this.room(data.length);
        this.bytes.set(data, this.length);
        this.length += data.length;
    }

    /** Overwrites a length written before the content was known */
    patchInt32(at: number, value: number): void {
        this.view.setInt32(at, value, true);
    }

    result(): Uint8Array {
        return this.bytes.slice(0, this.length);
    }
}

function writeName(writer: Writer, name: string): void {
    if (name.includes('\0')) {
        throw new Error('A BSON name cannot hold a null character');
    }
    writer.raw(encoder.encode(name));
    writer.byte(0);
}

function writeElement(writer: Writer, name: string, value: BsonValue | undefined, inArray: boolean): void {
    if (value === undefined) {
        // Left out of a document, null in an array (the positions count)
        if (!inArray) {
            return;
        }
        value = null;
    }
    if (value === null) {
        writer.byte(TYPE_NULL);
        writeName(writer, name);
    } else if (typeof value === 'boolean') {
        writer.byte(TYPE_BOOLEAN);
        writeName(writer, name);
        writer.byte(value ? 1 : 0);
    } else if (typeof value === 'number') {
        if (Number.isInteger(value) && value >= INT32_MIN && value <= INT32_MAX && !Object.is(value, -0)) {
            writer.byte(TYPE_INT32);
            writeName(writer, name);
            writer.int32(value);
        } else if (Number.isSafeInteger(value) && !Object.is(value, -0)) {
            writer.byte(TYPE_INT64);
            writeName(writer, name);
            writer.int64(value);
        } else {
            writer.byte(TYPE_DOUBLE);
            writeName(writer, name);
            writer.double(value);
        }
    } else if (typeof value === 'string') {
        const text = encoder.encode(value);
        writer.byte(TYPE_STRING);
        writeName(writer, name);
        writer.int32(text.length + 1);
        writer.raw(text);
        writer.byte(0);
    } else if (value instanceof Uint8Array) {
        writer.byte(TYPE_BINARY);
        writeName(writer, name);
        writer.int32(value.length);
        // Generic binary
        writer.byte(0);
        writer.raw(value);
    } else if (Array.isArray(value)) {
        writer.byte(TYPE_ARRAY);
        writeName(writer, name);
        writeDocument(writer, value.map((item, index) => [String(index), item] as const), true);
    } else if (typeof value === 'object') {
        writer.byte(TYPE_DOCUMENT);
        writeName(writer, name);
        writeDocument(writer, Object.entries(value), false);
    } else {
        throw new Error(`A ${typeof value} cannot be written as BSON`);
    }
}

function writeDocument(writer: Writer, entries: ReadonlyArray<readonly [string, BsonValue | undefined]>, inArray: boolean): void {
    const start = writer.length;
    writer.int32(0);
    for (const [name, value] of entries) {
        writeElement(writer, name, value, inArray);
    }
    writer.byte(0);
    writer.patchInt32(start, writer.length - start);
}

/**
 * Writes a document.
 * @throws if the value is not an object, or holds something that BSON cannot
 */
export function encodeBson(value: { [key: string]: BsonValue | undefined }): Uint8Array {
    if (typeof value !== 'object' || value === null || Array.isArray(value) || value instanceof Uint8Array) {
        throw new Error('A BSON file holds a document');
    }
    const writer = new Writer();
    writeDocument(writer, Object.entries(value), false);
    return writer.result();
}

/** Reads from a buffer, checking every length so that a damaged file fails */
class Reader {
    private readonly view: DataView;
    position = 0;

    constructor(private readonly bytes: Uint8Array) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }

    private need(count: number): void {
        if (count < 0 || this.position + count > this.bytes.length) {
            throw new Error('Damaged BSON: the data ends too soon');
        }
    }

    byte(): number {
        this.need(1);
        return this.bytes[this.position++];
    }

    int32(): number {
        this.need(4);
        const value = this.view.getInt32(this.position, true);
        this.position += 4;
        return value;
    }

    int64(): number {
        this.need(8);
        const value = this.view.getBigInt64(this.position, true);
        this.position += 8;
        if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
            throw new Error('A BSON integer is too large');
        }
        return Number(value);
    }

    double(): number {
        this.need(8);
        const value = this.view.getFloat64(this.position, true);
        this.position += 8;
        return value;
    }

    slice(count: number): Uint8Array {
        this.need(count);
        const part = this.bytes.slice(this.position, this.position + count);
        this.position += count;
        return part;
    }

    /** A name ending with a null byte */
    name(): string {
        const end = this.bytes.indexOf(0, this.position);
        if (end < 0) {
            throw new Error('Damaged BSON: a name does not end');
        }
        const text = decoder.decode(this.bytes.subarray(this.position, end));
        this.position = end + 1;
        return text;
    }
}

function readValue(reader: Reader, type: number): BsonValue {
    switch (type) {
        case TYPE_DOUBLE: return reader.double();
        case TYPE_STRING: {
            const length = reader.int32();
            if (length < 1) {
                throw new Error('Damaged BSON: a text has no end');
            }
            const bytes = reader.slice(length);
            if (bytes[length - 1] !== 0) {
                throw new Error('Damaged BSON: a text does not end');
            }
            return decoder.decode(bytes.subarray(0, length - 1));
        }
        case TYPE_DOCUMENT: return readDocument(reader);
        case TYPE_ARRAY: return Object.values(readDocument(reader)) as BsonValue[];
        case TYPE_BINARY: {
            const length = reader.int32();
            // Subtype
            reader.byte();
            return reader.slice(length);
        }
        case TYPE_BOOLEAN: return reader.byte() !== 0;
        case TYPE_NULL: return null;
        case TYPE_INT32: return reader.int32();
        case TYPE_INT64: return reader.int64();
        default: throw new Error(`BSON type not supported: ${type}`);
    }
}

function readDocument(reader: Reader): { [key: string]: BsonValue } {
    const start = reader.position;
    const size = reader.int32();
    if (size < 5) {
        throw new Error('Damaged BSON: a document is too short');
    }
    const result: { [key: string]: BsonValue } = {};
    for (let type = reader.byte(); type !== 0; type = reader.byte()) {
        const name = reader.name();
        // A name like "__proto__" is a plain key, never the prototype
        Object.defineProperty(result, name, { value: readValue(reader, type), enumerable: true, writable: true, configurable: true });
    }
    if (reader.position - start !== size) {
        throw new Error('Damaged BSON: a document has the wrong size');
    }
    return result;
}

/**
 * Reads a document.
 * @throws if the data is damaged or holds a type that is not supported
 */
export function decodeBson(bytes: Uint8Array): { [key: string]: BsonValue } {
    const reader = new Reader(bytes);
    const document = readDocument(reader);
    if (reader.position !== bytes.length) {
        throw new Error('Damaged BSON: data after the document');
    }
    return document;
}
