/**
 * Web server of the application, always on while it is open: it serves the
 * same interface to browsers on the local network and the WebSocket of the
 * engine protocol (each tab then enters with the PIN of an operator); the
 * media of the show and the uploads only to devices with a tab connected. It answers only to its own address
 * (Host) and to pages it served (Origin), so a web site open in the same
 * browser cannot drive it.
 */

import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import os from 'node:os';
import type { Duplex } from 'node:stream';
import { handleLocaleRequest } from '../web/locale-routes';
import { handleShowMediaRequest } from '../web/show-media-route';
import { SHOW_MEDIA_ROUTE } from '../../shared/audio/playback-protocol';
import { DIRECTION_PATH } from '../../shared/direction/direction';
import { REDUNDANCY_PATH } from '../../shared/redundancy/redundancy';
import type { RedundancyLinks } from '../redundancy/redundancy-links';
import type { DirectionLink } from '../direction/direction-link';
import type { Uploads } from './uploads';
import type { RemoteClients } from './remote-clients';
import { sendFetchResponse, sendJson, sendStatus, sendWebFile } from './web-files';
import { WebSocketConnection } from './websocket';

/** First port tried; the next ones when it is busy */
export const FIRST_PORT = 4747;
const PORTS = 10;
const UPLOAD_PATH = '/api/upload/';
const INDEX_PAGE = '/renderer/index.html';

export class WebServer {
    private readonly clients: RemoteClients;
    private server: http.Server | null = null;
    /** Port listened, null until listening */
    port: number | null = null;

    private readonly uploads: Uploads;

    constructor(clients: RemoteClients, uploads: Uploads, private readonly direction: DirectionLink, private readonly redundancies: RedundancyLinks) {
        this.clients = clients;
        this.uploads = uploads;
    }

    /** Listens on the first free port */
    start(): void {
        this.listen(FIRST_PORT);
    }

    stop(): void {
        this.clients.closeAll();
        this.server?.close();
        this.server?.closeAllConnections();
        this.server = null;
        this.port = null;
    }

    private listen(port: number): void {
        const server = http.createServer((request, response) => void this.handle(request, response).catch((error: unknown) => {
            console.warn('Web server request failed:', error);
            response.destroy();
        }));
        // Large files take longer than the default limit of a request; a silent upload is cut anyway
        server.requestTimeout = 0;
        server.on('upgrade', (request, socket: Duplex) => this.upgrade(request, socket));
        server.once('error', (error: NodeJS.ErrnoException) => {
            if (error.code === 'EADDRINUSE' && port < FIRST_PORT + PORTS - 1) {
                this.listen(port + 1);
            } else {
                console.error('Web server not started:', error.message);
            }
        });
        server.listen(port, () => {
            this.server = server;
            this.port = port;
        });
    }

    private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
        if (!isOwnHost(request)) {
            sendStatus(response, 403);
            return;
        }
        const url = new URL(request.url ?? '/', 'http://localhost');
        const address = request.socket.remoteAddress ?? '';
        if (url.pathname.startsWith(UPLOAD_PATH)) {
            await this.upload(request, response, url.pathname.slice(UPLOAD_PATH.length), address);
            return;
        }
        if (await this.redundancies.serve(request, response, url)) {
            return;
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            sendStatus(response, 405);
            return;
        }
        if (url.pathname === '/api/status') {
            sendJson(response, 200, { app: 'Backshade' });
            return;
        }
        if (url.pathname === '/') {
            response.writeHead(302, { location: INDEX_PAGE });
            response.end();
            return;
        }
        const locale = handleLocaleRequest(url.pathname);
        if (locale !== null) {
            sendFetchResponse(request, response, await locale);
            return;
        }
        if (url.pathname.startsWith(SHOW_MEDIA_ROUTE)) {
            // Only to a device with a page of the interface connected
            if (!this.clients.hasAddress(address)) {
                sendStatus(response, 401);
                return;
            }
            const range = request.headers.range;
            const media = handleShowMediaRequest(url.pathname, new Request(url, { headers: range === undefined ? {} : { range } }));
            if (media !== null) {
                sendFetchResponse(request, response, media);
            } else {
                sendStatus(response, 404);
            }
            return;
        }
        sendWebFile(request, response, url.pathname);
    }

    /** A file of a client, sent with the ticket the engine gave it */
    private async upload(request: IncomingMessage, response: ServerResponse, ticket: string, address: string): Promise<void> {
        if (request.method !== 'POST' || !isOwnOrigin(request) || request.headers['content-type'] !== 'application/octet-stream' || !this.clients.hasAddress(address)) {
            response.setHeader('connection', 'close');
            sendStatus(response, 403);
            return;
        }
        const name = await this.uploads.receive(ticket, request, () => this.clients.hasAddress(address));
        if (name === null) {
            response.setHeader('connection', 'close');
            sendStatus(response, 400);
        } else {
            sendJson(response, 200, { name });
        }
    }

    private upgrade(request: IncomingMessage, socket: Duplex): void {
        const url = new URL(request.url ?? '/', 'http://localhost');
        // The channel of a Direction: another Backshade, never a page of a browser (which always sends an Origin)
        if (url.pathname === DIRECTION_PATH || url.pathname === REDUNDANCY_PATH) {
            const link = isOwnHost(request) && request.headers.origin === undefined ? WebSocketConnection.accept(request, socket) : null;
            if (link === null) {
                socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            } else if (url.pathname === DIRECTION_PATH) {
                this.direction.add(link, request.socket.remoteAddress ?? '');
            } else {
                this.redundancies.add(link, request.socket.remoteAddress ?? '');
            }
            return;
        }
        if (url.pathname !== '/api/socket' || !isOwnHost(request) || !isOwnOrigin(request)) {
            socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            return;
        }
        const connection = WebSocketConnection.accept(request, socket);
        if (connection === null) {
            socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
            return;
        }
        this.clients.add(connection, request.socket.remoteAddress ?? '');
    }
}

/** Host header naming this computer: an address, localhost or its name (against DNS rebinding) */
function isOwnHost(request: IncomingMessage): boolean {
    const host = (request.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
    const name = os.hostname().toLowerCase();
    return isIP(host.replace(/^\[|\]$/g, '')) !== 0 || host === 'localhost' || host === name || host === `${name}.local`;
}

/** The request comes from a page served by this server */
function isOwnOrigin(request: IncomingMessage): boolean {
    return request.headers.origin !== undefined && request.headers.origin.toLowerCase() === `http://${(request.headers.host ?? '').toLowerCase()}`;
}
