/**
 * Structure of the show.json file, shared between engine and interface.
 * The next phases add their own sections here (patch, scenes,
 * timeline); every incompatible change increases SHOW_FORMAT_VERSION.
 */

import type { ShowAudio } from '../audio/audio.js';
import type { ShowMemories } from '../console/memories.js';
import type { ShowEfx } from '../efx/efx.js';
import type { ShowGrid } from '../grid/grid.js';
import type { ShowTimelines } from '../timeline/timeline.js';
import type { ShowVideo } from '../video/video.js';
import type { ShowMixers } from '../mixers/mixers.js';
import type { ShowDirection } from '../direction/direction-clients.js';
import type { ShowRedundancy } from '../redundancy/redundancy.js';
import type { ShowMidi } from '../midi/midi.js';
import type { ShowOsc } from '../osc/osc.js';
import type { ShowHid } from '../hid/hid.js';
import type { ShowOutput } from '../output/output-config.js';
import type { ShowPatch } from '../patch/patch.js';
import type { ProjectContext } from './contexts.js';
import type { ShowOperator } from './operators.js';
import type { ShowSettings } from './show-settings.js';
import type { ShowStage } from '../stage/stage.js';

/** Format version of show.json */
export const SHOW_FORMAT_VERSION = 1;

/** Extension of a show folder */
export const SHOW_FOLDER_EXTENSION = '.backshade';

/** Content of show.json */
export interface ShowDocument {
    /** Format version of the file */
    formatVersion: number;
    /** Unique identifier of the show */
    id: string;
    /** Show name */
    name: string;
    /** Creation date, ISO 8601 */
    createdAt: string;
    /** Date of the last save, ISO 8601 */
    modifiedAt: string;
    /** Backshade version that created the show */
    createdWith: string;
    /** What the project covers; missing in older files, completed when reading */
    contexts: ProjectContext[];
    /** Show settings; missing in older files, completed when reading */
    settings: ShowSettings;
    /** Fixtures placed on the DMX universes; missing in older files, completed when reading */
    patch: ShowPatch;
    /** Frame rate and Art-Net destinations of the universes; missing in older files, completed when reading */
    output: ShowOutput;
    /** Scenes and chasers of the simple console; missing in older files, completed when reading */
    memories: ShowMemories;
    /** Pages of the virtual console; missing in older files, completed when reading */
    grid: ShowGrid;
    /** Movement effects of the moving heads; missing in older files, completed when reading */
    efx: ShowEfx;
    /** Audio player and playlist; missing in older files, completed when reading */
    audio: ShowAudio;
    /** Video outputs; missing in older files, completed when reading */
    video: ShowVideo;
    /** External audio mixers recalled over OSC; missing in older files, completed when reading */
    mixers: ShowMixers;
    /** Projects a Direction directs; missing in older files, completed when reading */
    direction: ShowDirection;
    /** The client a redundancy is associated to; missing in older files, completed when reading */
    redundancy: ShowRedundancy;
    /** MIDI mappings of the controllers, with the name of their device; missing in older files, completed when reading */
    midi: ShowMidi;
    /** OSC control surfaces and their mappings; missing in older files, completed when reading */
    osc: ShowOsc;
    /** Mappings of the keys of devices of keys (Stream Deck); missing in older files, completed when reading */
    hid: ShowHid;
    /** Timelines of tracks; missing in older files, completed when reading */
    timelines: ShowTimelines;
    /** Layout of the 3D stage; missing in older files, completed when reading */
    stage: ShowStage;
    /** Operators with their PIN and sections; missing in older files, completed when reading */
    operators: ShowOperator[];
}
