/**
 * Names of the outputs of the show that machines take, by key and in the
 * order they are listed: universes, video outputs, audio player, audio tracks
 * of the timelines and mixers. What the operator may not see is left out.
 */

import { t } from '../i18n/i18n.js';
import { engine } from '../transport/engine.js';

export async function outputNames(): Promise<Map<string, string>> {
    const [patch, output, video, timelines, mixers] = await Promise.allSettled([
        engine().request('patch.get'),
        engine().request('output.getConfig'),
        engine().request('video.get'),
        engine().request('timeline.list'),
        engine().request('mixers.get')
    ]);
    const universes = [...new Set([
        ...(patch.status === 'fulfilled' ? patch.value.map((entry) => entry.universe) : []),
        ...(output.status === 'fulfilled' ? output.value.universes.map((item) => item.universe) : [])
    ])].sort((a, b) => a - b);
    return new Map<string, string>([
        ...universes.map((number): [string, string] => [`universe:${number}`, t('output.universeTitle', { number })]),
        ...(video.status === 'fulfilled' ? video.value.outputs : []).map((item): [string, string] => [`video:${item.id}`, t('machineOutputs.video', { name: item.name })]),
        ['player', t('machineOutputs.player')],
        ...(timelines.status === 'fulfilled' ? timelines.value.timelines : []).flatMap((timeline) => timeline.tracks
            .filter((track) => track.kind === 'audio')
            .map((track): [string, string] => [`track:${track.id}`, t('machineOutputs.track', { timeline: timeline.name, track: track.name })])),
        ...(mixers.status === 'fulfilled' ? mixers.value.mixers : []).map((mixer): [string, string] => [`mixer:${mixer.id}`, t('machineOutputs.mixer', { name: mixer.name })])
    ]);
}
