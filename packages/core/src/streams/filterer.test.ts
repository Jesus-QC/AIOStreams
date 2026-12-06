import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import StreamFilterer, { requestMatchesTypes } from './filterer.js';
import type { StreamContext, ExtendedMetadata } from './context.js';
import type { ParsedStream, UserData } from '../db/schemas.js';
import FileParser from '../parser/file.js';
import { processStreams } from '../main/resources.js';
import type { AIOStreamsContext } from '../main/types.js';
import StreamDeduplicator from './deduplicator.js';
import StreamPrecomputer from './precomputer.js';
import StreamSorter from './sorter.js';
import StreamLimiter from './limiter.js';
import StreamProxifier from './proxifier.js';
import StreamFetcher from './fetcher.js';

const CHIIKAWA_MOVIE_META: ExtendedMetadata = {
  title: 'Chiikawa the Movie: The Secret of Mermaid Island',
  titles: [
    { title: 'Chiikawa the Movie: The Secret of Mermaid Island' },
    { title: 'Chiikawa Movie: Ningyo no Shima no Himitsu' },
    { title: 'Chiikawa Movie' },
    { title: 'Chiikawa: Siren Arc' },
  ],
  year: 2026,
  originalLanguage: 'ja',
  runtime: 99,
};

function makeContext(overrides: {
  type?: string;
  id?: string;
  isAnime?: boolean;
  metadata?: ExtendedMetadata;
}): StreamContext {
  const type = overrides.type ?? 'movie';
  const id = overrides.id ?? 'tt39026173';
  const isAnime = overrides.isAnime ?? true;
  const metadata = overrides.metadata ?? CHIIKAWA_MOVIE_META;
  return {
    type,
    id,
    isAnime,
    queryType: isAnime ? `anime.${type}` : type,
    parsedId: {
      type: 'imdbId',
      value: id,
      fullId: id,
      mediaType: type,
    },
    animeEntry: null,
    getPermittedPatterns: async () => new Set<string>(),
    getMetadata: async () => metadata,
    getReleaseDates: async () => undefined,
    getEpisodeAirDate: async () => undefined,
    getEpisodeRuntime: async () => undefined,
    getSeaDex: async () => undefined,
    toExpressionContext: () => ({
      type,
      id,
      isAnime,
      queryType: isAnime ? `anime.${type}` : type,
    }),
  } as unknown as StreamContext;
}

function makeStream(
  id: string,
  filename: string,
  overrides: Partial<ParsedStream> = {}
): ParsedStream {
  const parsedFile = FileParser.parse(filename);
  return {
    id,
    type: 'debrid',
    filename,
    url: `https://example.com/${id}`,
    service: { id: 'torbox', cached: true },
    parsedFile,
    addon: {
      name: 'StremThru Torz',
      instanceId: 'torz-1',
      manifestUrl: 'https://stremthru.example/manifest.json',
      enabled: true,
      resultPassthrough: false,
      preset: { id: 'torz-1', type: 'stremthruTorz', options: {} },
    },
    ...overrides,
  } as unknown as ParsedStream;
}

function makePipelineCtx(
  userData: UserData,
  filterer: StreamFilterer
): AIOStreamsContext {
  filterer.filterBlocklisted = async (streams) => streams;
  const precomputer = new StreamPrecomputer(userData);
  return {
    userData,
    addons: [],
    addonInitialisationErrors: [],
    manifests: {},
    resources: [],
    filterer,
    precomputer,
    deduplicator: new StreamDeduplicator(userData),
    sorter: new StreamSorter(userData),
    limiter: new StreamLimiter(userData),
    proxifier: new StreamProxifier(userData),
    fetcher: new StreamFetcher(userData, filterer, precomputer),
  } as unknown as AIOStreamsContext;
}

const EPISODE_FILENAME =
  '[Gecko] Chiikawa - S01E324 [VIU.WEB-DL 1080P AVC, AAC, SUB][8E1054D4].mkv';
const MOVIE_CAM_FILENAME =
  '[WonderhoyRips] Chiikawa the Movie - The Secret of Mermaid Island (2026) [1080p CAM V1.1][H.264][AAC][Dual JPN+VIE][ENG Sub].mkv';
const MOVIE_WEBDL_FILENAME =
  '[SubsPlease] Chiikawa the Movie - The Secret of Mermaid Island (2026) [1080p WEB-DL].mkv';

describe('requestMatchesTypes', () => {
  it('matches anime movies whether requestTypes names anime or movie', () => {
    assert.equal(requestMatchesTypes(undefined, 'movie', true), true);
    assert.equal(requestMatchesTypes([], 'movie', true), true);
    assert.equal(requestMatchesTypes(['anime'], 'movie', true), true);
    assert.equal(requestMatchesTypes(['movie'], 'movie', true), true);
    assert.equal(requestMatchesTypes(['series', 'anime'], 'movie', true), true);
    assert.equal(requestMatchesTypes(['movie', 'series'], 'movie', true), true);
    assert.equal(requestMatchesTypes(['series'], 'movie', true), false);
  });

  it('requires anime for anime series so movie/series lists still skip them', () => {
    assert.equal(requestMatchesTypes(['anime'], 'series', true), true);
    assert.equal(
      requestMatchesTypes(['series', 'anime'], 'series', true),
      true
    );
    assert.equal(
      requestMatchesTypes(['movie', 'series'], 'series', true),
      false
    );
  });

  it('matches non-anime requests by type', () => {
    assert.equal(requestMatchesTypes(['movie'], 'movie', false), true);
    assert.equal(requestMatchesTypes(['series'], 'movie', false), false);
    assert.equal(requestMatchesTypes(['anime'], 'movie', false), false);
    assert.equal(requestMatchesTypes(['series'], 'series', false), true);
  });
});

describe('anime movie filtering and CAM fallback', () => {
  it('drops show episodes on an anime movie even with requestTypes ["series", "anime"] or ["movie", "series"]', async () => {
    for (const requestTypes of [
      ['series', 'anime'],
      ['movie', 'series'],
      ['anime'],
    ]) {
      const userData = {
        seasonEpisodeMatching: { enabled: true, requestTypes },
      } as unknown as UserData;
      const filterer = new StreamFilterer(userData);
      const context = makeContext({});
      const episode = makeStream('ep-324', EPISODE_FILENAME);
      const kept = await filterer.filter([episode], context);
      assert.deepEqual(
        kept.map((s) => s.id),
        [],
        `expected episode dropped for requestTypes=${JSON.stringify(requestTypes)}`
      );
    }
  });

  it('does not let includedLanguages or includedQualities rescue a TV episode on a movie request', async () => {
    const userData = {
      seasonEpisodeMatching: { enabled: true },
      titleMatching: { enabled: true, mode: 'exact' },
      includedLanguages: ['Japanese'],
      includedQualities: ['WEB-DL'],
    } as unknown as UserData;
    const filterer = new StreamFilterer(userData);
    const context = makeContext({});
    const episode = makeStream('ep-324', EPISODE_FILENAME);
    episode.parsedFile!.languages = ['Japanese'];
    const kept = await filterer.filter([episode], context);
    assert.deepEqual(kept, []);
  });

  it('falls back to a matching CAM movie when all non-CAM streams are absent or dropped', async () => {
    const userData = {
      seasonEpisodeMatching: {
        enabled: true,
        requestTypes: ['series', 'anime'],
      },
      titleMatching: { enabled: true, mode: 'exact' },
      yearMatching: { enabled: true, strict: true },
      excludedQualities: ['CAM', 'TS', 'TC', 'SCR'],
      deduplicator: { enabled: false },
      sortCriteria: { global: [] },
    } as unknown as UserData;
    const filterer = new StreamFilterer(userData);
    const context = makeContext({});
    const episode = makeStream('ep-324', EPISODE_FILENAME);
    const cam = makeStream('movie-cam', MOVIE_CAM_FILENAME);

    const afterFilter = await filterer.filter([episode, cam], context);
    assert.deepEqual(afterFilter, []);
    assert.equal(filterer.hasCamFallbackStreams(context), true);

    const ctx = makePipelineCtx(userData, filterer);
    const result = await processStreams(ctx, afterFilter, context);
    assert.deepEqual(
      result.streams.map((s) => s.id),
      ['movie-cam']
    );
  });

  it('keeps CAM hidden when a non-CAM release exists', async () => {
    const userData = {
      seasonEpisodeMatching: { enabled: true },
      titleMatching: { enabled: true, mode: 'exact' },
      yearMatching: { enabled: true, strict: true },
      excludedQualities: ['CAM', 'TS', 'TC', 'SCR'],
      deduplicator: { enabled: false },
      sortCriteria: { global: [] },
    } as unknown as UserData;
    const filterer = new StreamFilterer(userData);
    const context = makeContext({});
    const cam = makeStream('movie-cam', MOVIE_CAM_FILENAME);
    const webdl = makeStream('movie-webdl', MOVIE_WEBDL_FILENAME);

    const afterFilter = await filterer.filter([cam, webdl], context);
    assert.deepEqual(
      afterFilter.map((s) => s.id),
      ['movie-webdl']
    );

    const ctx = makePipelineCtx(userData, filterer);
    const result = await processStreams(ctx, afterFilter, context);
    assert.deepEqual(
      result.streams.map((s) => s.id),
      ['movie-webdl']
    );
  });

  it('does not record a CAM stream as fallback when it fails another filter', async () => {
    const userData = {
      titleMatching: { enabled: true, mode: 'exact' },
      yearMatching: { enabled: true, strict: true },
      excludedQualities: ['CAM'],
      excludeUncached: true,
    } as unknown as UserData;
    const filterer = new StreamFilterer(userData);
    const context = makeContext({});
    const uncachedCam = makeStream('uncached-cam', MOVIE_CAM_FILENAME, {
      service: { id: 'torbox', cached: false },
    });
    const wrongTitleCam = makeStream(
      'wrong-cam',
      'Some Other Movie (2026) 1080p CAM.mkv'
    );

    const kept = await filterer.filter([uncachedCam, wrongTitleCam], context);
    assert.deepEqual(kept, []);
    assert.equal(filterer.hasCamFallbackStreams(context), false);
  });
});
