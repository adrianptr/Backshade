/**
 * The engine of the core: the request router, the event bus, the show
 * session, the fixture library and the services of the show. It is the only
 * place that knows all of them; the services do not know each other. The
 * place where it runs (the Electron application or a headless test) adds
 * its own services and transports to the parts it returns.
 */

import { FixtureLibrary } from '../fixtures/fixture-library';
import { hardware, SwitchableHardware, type Hardware, type Playback } from '../platform/hardware';
import type { LiveParts } from '../live/live-parts';
import { registerAppInfoService } from '../services/app-info-service';
import { registerAttributeService } from '../services/attribute-service';
import { registerAudioService } from '../services/audio-service';
import { registerConsoleService } from '../services/console-service';
import { registerCueService } from '../services/cue-service';
import { registerEfxService } from '../services/efx-service';
import { registerFileService } from '../services/file-service';
import { registerFixtureService } from '../services/fixture-service';
import { registerGridService } from '../services/grid-service';
import { registerHardwareService } from '../services/hardware-service';
import { registerGroupService } from '../services/group-service';
import { startLocaleService } from '../services/locale-service';
import { registerLockService } from '../services/lock-service';
import { registerMatrixService } from '../services/matrix-service';
import { registerMediaService } from '../services/media-service';
import { registerMemoryService } from '../services/memory-service';
import { registerMidiService } from '../services/midi-service';
import { registerHidService } from '../services/hid-service';
import { registerOscService } from '../services/osc-service';
import { registerMixerService, type MixerRuntime } from '../services/mixer-service';
import { registerOperatorService, type OperatorSessionInfo } from '../services/operator-service';
import { registerOutputService, type OutputRuntime } from '../services/output-service';
import { registerPatchService } from '../services/patch-service';
import { registerRecentService } from '../services/recent-service';
import { registerSettingsService } from '../services/settings-service';
import { registerShowImportService } from '../services/show-import-service';
import { registerShowService } from '../services/show-service';
import { registerDefinitionsService } from '../services/definitions-service';
import { registerStageService } from '../services/stage-service';
import { registerTemplateService } from '../services/template-service';
import { registerTimelineService } from '../services/timeline-service';
import { registerUploadService } from '../services/upload-service';
import { registerVideoService } from '../services/video-service';
import type { Uploads } from '../remote/uploads';
import { ShowSession } from '../shows/show-session';
import { EventBus } from '../transport/event-bus';
import type { RequestContext } from '../transport/request-router';
import { RequestRouter } from '../transport/request-router';

/** How an engine is made, besides the common case of the engine of the machine */
export interface EngineOptions {
    /** The hardware this engine drives, the one of the machine when missing */
    hardware?: Hardware;
    /** The engine follows the show and drives nothing: no output, no mixer (a redundancy waiting to take over) */
    standby?: boolean;
}

export interface EngineParts {
    router: RequestRouter;
    bus: EventBus;
    session: ShowSession;
    operators: OperatorSessionInfo;
    output: OutputRuntime;
    playback: Playback;
    mixers: MixerRuntime;
    uploads: Uploads;
    /** The live parts of the show, for the machines that run it too */
    live: LiveParts;
    /** A standby engine takes over: it gets the hardware of the machine and drives the outputs (26.3.2) */
    wake: () => void;
    /** Saves the recovery copy if needed and closes the show and the outputs */
    stop: () => void;
}

/**
 * Creates the engine and registers the services of the show.
 * @param machineName - Name of the machine a request comes from, for the edit locks
 * @param followLocales - Tells the changes of the language packs (a standby engine does not: it has no windows)
 */
export function createEngine(machineName: (context: RequestContext) => string, followLocales = true, options: EngineOptions = {}): EngineParts {
    const standby = options.standby === true;
    // A standby engine starts without hardware and is given the machine's at the takeover
    const switchable = standby ? new SwitchableHardware(options.hardware) : null;
    const machine = (): Hardware => switchable ?? options.hardware ?? hardware();
    const router = new RequestRouter();
    const bus = new EventBus();
    const session = new ShowSession((show) => bus.emit('show.changed', { show }));
    const library = new FixtureLibrary(() => session.summary()?.folder ?? null);

    registerAppInfoService(router);
    registerSettingsService(router);
    const operators = registerOperatorService(router, bus, session);
    registerShowService(router, bus, session, library, operators);
    registerFixtureService(router, bus, session, library);
    registerPatchService(router, bus, session, library);
    const output = registerOutputService(router, bus, session, library, machine, standby);
    const desk = registerConsoleService(router, bus, session, library, output.engine);
    registerAttributeService(router, bus, session, library, desk);
    const groupLevels = registerGroupService(router, bus, session, output.engine, desk);
    const playback = machine().createPlayback();
    const audio = registerAudioService(router, bus, session, playback);
    const videoRuntime = registerVideoService(router, bus, session, () => audio.videoInputs(), machine);
    const video = videoRuntime.engine;
    const efx = registerEfxService(router, bus, session, library, output.engine.mixer, (universe) => output.engine.universeMap(universe));
    const matrices = registerMatrixService(router, bus, session, output.engine, desk);
    const mixers = registerMixerService(router, bus, session, playback);
    if (standby) {
        // The mixers of the project are not reached while the engine only follows
        mixers.setHardware(() => false);
    }
    const player = registerMemoryService(router, bus, session, desk, output.engine, matrices, audio, video, mixers, efx);
    const cues = registerCueService(router, bus, session, player);
    const timeline = registerTimelineService(router, bus, session, { memory: player, video, playback, desk, output: output.engine, groupLevels, mixers, efx });
    efx.setTempoSource(() => timeline.tempo());
    registerGridService(router, bus, session);
    const midi = registerMidiService(router, bus, session, playback, timeline);
    const osc = registerOscService(router, bus, session, midi, !standby);
    const stopHid = registerHidService(router, bus, session, playback, midi);
    registerHardwareService(router, bus, session);
    registerRecentService(router, bus);
    registerTemplateService(router, bus, session);
    registerMediaService(router, bus, session);
    registerFileService(router, bus, session);
    registerShowImportService(router, bus, session, operators, library);
    registerStageService(router, bus, session);
    registerDefinitionsService(router, bus, session);
    registerLockService(router, bus, session, operators, machineName);
    const uploads = registerUploadService(router, bus, session);
    if (followLocales) {
        startLocaleService(bus);
    }

    return {
        router,
        bus,
        session,
        operators,
        output,
        playback,
        mixers,
        uploads,
        wake: () => {
            if (switchable === null) {
                return;
            }
            // The timeline of a Direction goes on from where it was; the clients already run what is under the playhead (26.4)
            timeline.adoptRemote();
            switchable.activate(hardware());
            audio.resume();
            mixers.setHardware(() => true);
            osc.enable(true);
            output.silence(false);
            video.sync();
            if (!followLocales) {
                startLocaleService(bus);
            }
        },
        live: { output: output.engine, desk, groups: groupLevels.levels, matrices, player, cues, timeline, efx, video, timers: videoRuntime.timers, audio },
        stop: () => {
            session.autosave();
            osc.close();
            stopHid();
            session.dispose();
            output.dispose();
            playback.close();
        }
    };
}
