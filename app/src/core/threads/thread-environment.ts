/**
 * Environment of a show thread, given by the main thread. Imported first
 * by the entry point of the thread, so it is set before the other modules
 * of the core load.
 */

import { workerData } from 'node:worker_threads';
import { setEnvironment } from '../platform/environment';
import type { ShowThreadData } from './thread-messages';

setEnvironment((workerData as ShowThreadData).environment);
