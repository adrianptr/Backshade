/**
 * What every engine method needs from the operator of a show with
 * operators: free methods work before entering, every other one needs an
 * operator who entered (all the operators have the same permissions). The
 * sections of play and edit rules tell which working sections a method
 * belongs to, for the contexts of the project. Methods not listed only
 * read the show.
 */

import type { OperatorSection } from '../../shared/show/operators';
import type { EngineMethod } from '../../shared/transport/engine-api';

/**
 * Rule of a method:
 * - free: allowed also before entering the PIN (application, windows, opening and closing shows);
 * - play: plays the show, in the sections given (none: the whole project);
 * - edit: changes the show, in the section given;
 * - operator: needs an operator, belongs to no section.
 */
export type MethodRule =
    | { kind: 'free' }
    | { kind: 'play'; sections: readonly OperatorSection[] }
    | { kind: 'edit'; section: OperatorSection }
    | { kind: 'operator' };

const FREE: MethodRule = { kind: 'free' };
const OPERATOR: MethodRule = { kind: 'operator' };

function play(...sections: OperatorSection[]): MethodRule {
    return { kind: 'play', sections };
}

function edit(section: OperatorSection): MethodRule {
    return { kind: 'edit', section };
}

const DESK = ['console', 'virtualConsole'] as const;

export const METHOD_RULES: Partial<Record<EngineMethod, MethodRule>> = {
    'app.getInfo': FREE,
    'remote.getInfo': FREE,
    'remote.claim': FREE,
    'remote.discover': FREE,
    'remoteView.open': FREE,
    'remoteView.close': FREE,
    'app.confirmClose': FREE,
    'window.openAbout': FREE,
    'window.isFullScreen': FREE,
    'window.toggleFullScreen': FREE,
    'window.getSections': FREE,
    'window.detachSection': FREE,
    'window.attachSection': FREE,
    'window.focusSection': FREE,
    // Browsing and new folders are needed to choose where to open, save and import
    'fs.roots': FREE,
    'fs.list': FREE,
    'fs.createFolder': FREE,
    'fs.rename': OPERATOR,
    'fs.copy': OPERATOR,
    'fs.move': OPERATOR,
    'fs.trash': OPERATOR,
    'fs.delete': OPERATOR,
    'show.getCurrent': FREE,
    'show.create': FREE,
    'show.open': FREE,
    'show.save': FREE,
    'show.close': FREE,
    'show.import': FREE,
    'show.recover': FREE,
    'show.discardRecovery': FREE,
    'recent.list': FREE,
    'recent.remove': FREE,
    'template.list': FREE,
    'template.update': FREE,
    'template.delete': FREE,
    'template.export': FREE,
    'template.import': FREE,
    'settings.get': FREE,
    'settings.update': FREE,
    'output.getState': FREE,
    'output.listInterfaces': FREE,
    'timeline.getState': FREE,
    'memories.getState': FREE,
    'operators.getState': FREE,
    'operators.login': FREE,
    'operators.logout': FREE,
    'operators.list': FREE,
    'operators.save': FREE,
    'operators.delete': FREE,

    'show.rename': OPERATOR,
    'show.updateSettings': OPERATOR,
    'show.setContexts': OPERATOR,
    'hardware.setMap': OPERATOR,
    'template.saveCurrent': OPERATOR,
    'showImport.inspect': OPERATOR,
    'showImport.apply': OPERATOR,

    'output.setGrandMaster': play(),
    'output.setBlackout': play(),
    'console.setFader': play('console'),
    'console.setFlash': play('console'),
    'console.setMode': play('console'),
    'console.setBank': play('console'),
    'console.setBlind': play('console'),
    'console.home': play('console'),
    'console.setAttributes': play('console'),
    'console.setMaster': play(...DESK),
    'console.setFullOn': play(...DESK),
    'console.setGroupLevel': play(...DESK),
    'console.flashGroup': play(...DESK),
    'memories.setBpm': play(...DESK),
    'memories.setActive': play(...DESK),
    'memories.setLevel': play(...DESK),
    'memories.selectChaser': play(...DESK),
    'memories.releaseAll': play(...DESK),
    'cues.go': play(...DESK),
    'cues.back': play(...DESK),
    'cues.pause': play(...DESK),
    'cues.release': play(...DESK),
    'cues.setNext': play(...DESK),
    'matrices.setLive': play('matrices'),
    'audio.setPlayer': play('audio', 'virtualConsole'),
    'audio.play': play('audio', 'virtualConsole'),
    'audio.stop': play('audio', 'virtualConsole'),
    'audio.pause': play('audio', 'virtualConsole'),
    'audio.next': play('audio', 'virtualConsole'),
    'audio.previous': play('audio', 'virtualConsole'),
    'video.setBar': play('video', 'virtualConsole'),
    'video.setTransition': play('video', 'virtualConsole'),
    'video.setPreview': play('video', 'virtualConsole'),
    'video.take': play('video', 'virtualConsole'),
    'video.timerCommand': play('video', 'virtualConsole'),
    'direction.send': play('timeline'),
    'timeline.load': play('timeline', 'virtualConsole'),
    'timeline.transport': play('timeline', 'virtualConsole'),
    'timeline.setOptions': play('timeline'),
    'mixers.recall': play('output', 'console', 'virtualConsole', 'timeline'),

    'patch.add': edit('patch'),
    'patch.update': edit('patch'),
    'patch.remove': edit('patch'),
    'patch.addMatrix': edit('patch'),
    'patch.updateMatrix': edit('patch'),
    'patch.saveGroup': edit('patch'),
    'patch.deleteGroup': edit('patch'),
    'fixtures.save': edit('patch'),
    'fixtures.delete': edit('patch'),
    'fixtures.import': edit('patch'),
    'fixtures.readImage': edit('patch'),
    'output.setWorkstation': edit('output'),
    'output.setFrameRate': edit('output'),
    'output.updateUniverse': edit('output'),
    'output.resetUniverse': edit('output'),
    'output.setUsbDevice': edit('output'),
    'output.removeUsbDevice': edit('output'),
    'mixers.save': edit('output'),
    'midi.setLearn': OPERATOR,
    'midi.choose': OPERATOR,
    'midi.deleteMapping': OPERATOR,
    'midi.clearMappings': OPERATOR,
    'midi.updateMapping': OPERATOR,
    'midi.setMsc': OPERATOR,
    'midi.addMappings': OPERATOR,
    'midi.setMtc': OPERATOR,
    'mixers.delete': edit('output'),
    'memories.recordScene': edit('console'),
    'memories.updateScene': edit('console'),
    'memories.deleteScene': edit('console'),
    'memories.saveChaser': edit('console'),
    'memories.deleteChaser': edit('console'),
    'cues.add': edit('console'),
    'cues.update': edit('console'),
    'cues.move': edit('console'),
    'cues.delete': edit('console'),
    'audio.addItems': edit('audio'),
    'audio.updateItem': edit('audio'),
    'audio.removeItem': edit('audio'),
    'audio.moveItem': edit('audio'),
    'video.addOutput': edit('video'),
    'video.updateOutput': edit('video'),
    'video.removeOutput': edit('video'),
    'video.addSimpleSurface': edit('video'),
    'video.addSurface': edit('video'),
    'video.updateSurface': edit('video'),
    'video.removeSurface': edit('video'),
    'video.savePreset': edit('video'),
    'video.deletePreset': edit('video'),
    'video.setMapping': edit('video'),
    'video.setTestPattern': edit('video'),
    'video.getTestPatterns': play('video'),
    'video.saveGobo': edit('video'),
    'audio.setLengths': edit('audio'),
    'definitions.get': OPERATOR,
    'direction.getLink': OPERATOR,
    'direction.getClients': OPERATOR,
    'direction.getProjects': OPERATOR,
    'direction.search': OPERATOR,
    'direction.associate': OPERATOR,
    'direction.dissociate': OPERATOR,
    'direction.remove': OPERATOR,
    'direction.importDefinitions': OPERATOR,
    'definitions.export': OPERATOR,
    'definitions.read': OPERATOR,
    'video.deleteGobo': edit('video'),
    'video.saveTimer': edit('video'),
    'video.deleteTimer': edit('video'),
    'timeline.create': edit('timeline'),
    'timeline.save': edit('timeline'),
    'timeline.delete': edit('timeline'),
    'grid.set': edit('virtualConsole'),
    'stage.open': play('stage'),
    'multiview.open': play('video'),
    'stage.get': play('stage'),
    'stage.set': edit('stage'),
    'stage.inspectModel': edit('stage'),
    'stage.importModel': edit('stage'),
    'stage.updateModel': edit('stage'),
    'stage.removeModel': edit('stage'),
    'stage.readModel': play('stage'),
    'stage.listLibraryModels': play('stage'),
    'stage.useLibraryModel': edit('stage'),
    'stage.removeLibraryModel': edit('stage'),
    'media.import': edit('media'),
    'media.remove': edit('media'),
    'upload.media': edit('media'),
    'upload.file': OPERATOR
};
