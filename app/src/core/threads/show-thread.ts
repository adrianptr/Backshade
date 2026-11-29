/**
 * Entry point of the thread of a show: an engine of its own, which opens
 * one show and runs it. Requests and events pass through the main thread
 * of the core; every second the thread sends a picture of itself, so it
 * can be started again as it was.
 */

// The environment is set before any other module of the core loads
import './thread-environment';
import { parentPort, workerData } from 'node:worker_threads';
import { createEngine } from '../engine/engine';
import { collectLive, restoreLive } from '../replica/live-parts';
import { machineIdentity } from '../session/machine';
import type { FromShowThread, ShowThreadData, ToShowThread } from './thread-messages';

/** Interval of the pictures of the show */
const PICTURE_MS = 1000;

const port = parentPort;
if (port === null) {
    throw new Error('The show thread runs only as a worker');
}
const post = (message: FromShowThread): void => port.postMessage(message);
const engine = createEngine(() => machineIdentity().name, false);
const { router, bus, session } = engine;

bus.addSink((message) => post({ type: 'event', message }));

// The document is sent again only when it changed
let changed = true;
session.onContentChange(() => {
    changed = true;
});

const resume = (workerData as ShowThreadData).resume;
if (resume !== null) {
    session.open(resume.folder);
    session.resume(resume.document, resume.dirty);
    restoreLive(engine.live, resume.live, Math.max(0, Date.now() - resume.live.at));
    if (resume.entered !== null) {
        engine.operators.signIn(resume.entered.id, resume.entered.pin);
    }
}

const picture = setInterval(() => {
    const summary = session.summary();
    const snapshot = summary === null ? null : session.snapshot();
    const entered = engine.operators.current();
    post({
        type: 'state',
        summary,
        folder: snapshot?.folder ?? null,
        document: snapshot !== null && changed ? snapshot.document : null,
        dirty: summary?.dirty ?? false,
        live: snapshot === null ? null : collectLive(engine.live, Date.now()),
        entered: entered === null ? null : { id: entered.operator.id, pin: entered.pin }
    });
    if (snapshot !== null) {
        changed = false;
    }
}, PICTURE_MS);

port.on('message', (message: ToShowThread) => {
    switch (message.type) {
        case 'request':
            void router.handle(message.message, message.context).then((response) => post({ type: 'response', id: message.id, response }));
            break;
        case 'gone':
            router.clientGone(message.client);
            break;
        case 'stop':
            clearInterval(picture);
            engine.stop();
            post({ type: 'stopped' });
            port.close();
            break;
    }
});
