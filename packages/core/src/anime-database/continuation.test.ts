import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the module graph.
import '../index.js';
import {
  enrichParsedIdWithAnimeEntry,
  getTmdbEpisode,
  isContinuationEntry,
  reconcileImdbMapping,
  type ImdbVideo,
} from './enrich.js';
import { AnimeSeason, AnimeType, type AnimeEntry } from './types.js';
import { IdParser } from '../utils/id-parser.js';
import { normaliseTitle } from '../parser/utils.js';
import {
  getContinuationSide,
  matchContinuationRelease,
} from '../streams/continuation.js';
import type { AnimeContinuation } from '../streams/context.js';

// New PANTY & STOCKING with GARTERBELT (2025), as the merged sources describe
// it: kitsu-imdb-mapping.json places it at tt1727444 S1E14, counting on from
// the 2010 show's 13 episodes, Fribb and the Anime-Lists XML at TVDB season 2.
const newPantyAndStocking: AnimeEntry = {
  mappings: {
    anidbId: 17493,
    anilistId: 151799,
    kitsuId: 46227,
    malId: 52293,
    themoviedbId: 246862,
    thetvdbId: 188551,
  },
  type: AnimeType.TV,
  imdb: {
    id: 'tt1727444',
    seasonNumber: 1,
    fromEpisode: 14,
    title: 'Panty & Stocking with Garterbelt',
  },
  tmdb: { seasonNumber: 1, seasonId: null, fromEpisode: null },
  tvdb: { seasonNumber: 2, seasonId: null, fromEpisode: null },
  title: 'New Panty & Stocking with Garterbelt',
  animeSeason: { season: AnimeSeason.SUMMER, year: 2025 },
  synonyms: [
    'NEW PSG',
    'NPSG',
    'New PANTY & STOCKING with GARTERBELT',
    'New PANTY&STOCKING with GARTERBELT',
    'New PanSto',
    'New Panty and Stocking',
    'New Panty and Stocking with Garterbelt',
    'New Panty&Stocking with Garterbelt',
    'P&SWG2',
    'PSG2',
    'Panty & Stocking with Garterbelt 2nd Season',
    'Panty & Stocking with Garterbelt Season 2',
    'Panty and Stocking Season 2',
    'psg s2',
  ],
  episodeMappings: [
    {
      anidbSeason: 1,
      tvdbSeason: 2,
      episodes:
        ';1-1;2-2+3;3-4+5+6;4-7+8+9;5-10+11+12;6-13;7-14+15;8-16+17+18;9-19+20+21;10-22+23;11-24+25+26;12-27+28;13-29+30;',
    },
  ],
};

// The 2010 show (kitsu 5497), the sequel's sibling under tt1727444.
const originalTitles = [
  'Panty & Stocking with Garterbelt',
  'P&SWG',
  'PSG',
  'PanSto',
  'Panty & Stocking',
  'Panty and Stocking with Garterbelt',
  'Panty&Stocking with Garterbelt',
  'pansuto',
];

// Cinemeta's tt1727444: the 2010 show's 13 episodes split in halves as
// S1E1-26, the sequel as S2E1-30 in TVDB's numbering.
const s1Dates = [
  '2010-10-01',
  '2010-10-01',
  '2010-10-08',
  '2010-10-08',
  '2010-10-15',
  '2010-10-15',
  '2010-10-22',
  '2010-10-22',
  '2010-10-29',
  '2010-10-29',
  '2010-11-05',
  '2010-11-12',
  '2010-11-12',
  '2010-10-19',
  '2010-10-19',
  '2010-11-26',
  '2010-11-26',
  '2010-12-03',
  '2010-12-03',
  '2010-12-03',
  '2010-12-10',
  '2010-12-10',
  '2010-12-17',
  '2010-12-17',
  '2010-12-24',
  '2010-12-24',
];
const s2Dates = [
  '2025-07-09',
  '2025-07-16',
  '2025-07-16',
  '2025-07-23',
  '2025-07-23',
  '2025-07-23',
  '2025-07-30',
  '2025-07-30',
  '2025-07-30',
  '2025-08-06',
  '2025-08-06',
  '2025-08-06',
  '2025-08-13',
  '2025-08-20',
  '2025-08-20',
  '2025-08-27',
  '2025-08-27',
  '2025-08-27',
  '2025-09-03',
  '2025-09-03',
  '2025-09-03',
  '2025-09-10',
  '2025-09-10',
  '2025-09-17',
  '2025-09-17',
  '2025-09-17',
  '2025-09-24',
  '2025-09-24',
  '2025-09-24',
  '2025-09-24',
];
const videos: ImdbVideo[] = [
  { season: 0, episode: 1, released: '2011-04-27T16:00:00.000Z' },
  ...s1Dates.map((date, i) => ({
    season: 1,
    episode: i + 1,
    released: `${date}T16:00:00.000Z`,
  })),
  ...s2Dates.map((date, i) => ({
    season: 2,
    episode: i + 1,
    released: `${date}T16:00:00.000Z`,
  })),
];

function resolve(id: string) {
  const parsedId = IdParser.parse(id, 'series')!;
  enrichParsedIdWithAnimeEntry(parsedId, newPantyAndStocking);
  const entry = reconcileImdbMapping(parsedId, newPantyAndStocking, videos);
  return { parsedId, entry };
}

describe('stale imdb continuation mappings', () => {
  it('keeps the entry episode through enrichment', () => {
    const parsedId = IdParser.parse('kitsu:46227:1', 'series')!;
    enrichParsedIdWithAnimeEntry(parsedId, newPantyAndStocking);
    assert.equal(parsedId.season, '1');
    assert.equal(parsedId.episode, '14');
    assert.equal(parsedId.entryEpisode, '1');
    assert.ok(isContinuationEntry(newPantyAndStocking));
  });

  it('moves a sequel IMDb gave its own season into it', () => {
    const { parsedId, entry } = resolve('kitsu:46227:1');
    assert.equal(parsedId.season, '2');
    assert.equal(parsedId.episode, '1');
    assert.equal(entry?.imdb?.seasonNumber, 2);
    assert.equal(entry?.imdb?.fromEpisode, 1);
  });

  it("follows TVDB's split numbering into that season", () => {
    const { parsedId } = resolve('kitsu:46227:5');
    assert.equal(parsedId.season, '2');
    assert.equal(parsedId.episode, '10');
  });

  it('counts the TMDB episode from the entry', () => {
    const { parsedId, entry } = resolve('kitsu:46227:5');
    assert.deepEqual(
      getTmdbEpisode(parsedId, entry!, [
        { season_number: 1, episode_count: 26 },
        { season_number: 2, episode_count: 30 },
      ]),
      { seasonNumber: 1, episodeNumber: 5 }
    );
  });

  it('leaves a mapping whose episode aired in the cour', () => {
    // a second cour IMDb counts on in the same season
    const splitCour: AnimeEntry = {
      ...newPantyAndStocking,
      tvdb: { seasonNumber: 1, seasonId: null, fromEpisode: 14 },
      animeSeason: { season: AnimeSeason.FALL, year: 2010 },
      episodeMappings: undefined,
    };
    const parsedId = IdParser.parse('kitsu:46227:1', 'series')!;
    enrichParsedIdWithAnimeEntry(parsedId, splitCour);
    assert.equal(reconcileImdbMapping(parsedId, splitCour, videos), undefined);
    assert.equal(parsedId.season, '1');
    assert.equal(parsedId.episode, '14');
  });

  it('leaves imdb requests alone', () => {
    const parsedId = IdParser.parse('tt1727444:1:14', 'series')!;
    assert.equal(
      reconcileImdbMapping(parsedId, newPantyAndStocking, videos),
      undefined
    );
  });
});

describe('continuation release matching', () => {
  const own = [newPantyAndStocking.title!, ...newPantyAndStocking.synonyms!]
    .map(normaliseTitle)
    .filter((t) => normaliseTitle(newPantyAndStocking.imdb!.title!) !== t);
  const continuation: AnimeContinuation = {
    continues: true,
    entryEpisode: 1,
    ownTitles: own,
    relatedTitles: [...originalTitles].map(normaliseTitle),
    otherTitles: [],
    laterSeason: true,
    year: 2025,
  };
  const verdict = (
    title: string,
    release: { seasons?: number[]; episodes?: number[]; year?: string }
  ) =>
    matchContinuationRelease(
      release,
      getContinuationSide(normaliseTitle(title), continuation, 0.85),
      continuation
    );

  it("accepts the entry's own numbering under its own title", () => {
    assert.equal(verdict('New Panty and Stocking', { episodes: [1] }), true);
    assert.equal(
      verdict('New Panty & Stocking with Garterbelt', {
        seasons: [1],
        episodes: [1],
      }),
      true
    );
    assert.equal(
      verdict('New Panty & Stocking with Garterbelt', { seasons: [1] }),
      true
    );
  });

  it('leaves other episodes to the usual checks', () => {
    assert.equal(
      verdict('New Panty and Stocking', { episodes: [2] }),
      undefined
    );
    assert.equal(
      verdict('Panty & Stocking with Garterbelt', {
        seasons: [2],
        episodes: [1],
      }),
      undefined
    );
    assert.equal(
      verdict('Panty & Stocking with Garterbelt', {
        seasons: [1],
        episodes: [1],
      }),
      undefined
    );
  });

  it("drops the parent show's unnumbered batches", () => {
    assert.equal(verdict('Panty & Stocking with Garterbelt', {}), false);
    assert.equal(verdict('Panty and Stocking', { year: '2010' }), false);
    assert.equal(
      verdict('Panty & Stocking with Garterbelt', { year: '2010-2025' }),
      undefined
    );
  });

  it('keeps batches when the entry shares the first season', () => {
    assert.equal(
      matchContinuationRelease({}, 'related', {
        ...continuation,
        laterSeason: false,
      }),
      undefined
    );
  });
});

describe("the parent show's release matching", () => {
  // tt1727444:1:1 resolves to the 2010 show, whose sibling is the sequel
  const ownTitles = originalTitles.map(normaliseTitle);
  const continuation: AnimeContinuation = {
    continues: false,
    entryEpisode: 1,
    ownTitles,
    relatedTitles: [],
    otherTitles: [newPantyAndStocking.title!, ...newPantyAndStocking.synonyms!]
      .map(normaliseTitle)
      .filter((title) => !ownTitles.includes(title)),
    laterSeason: false,
    year: 2010,
  };
  const verdict = (
    title: string,
    release: { seasons?: number[]; episodes?: number[]; year?: string }
  ) =>
    matchContinuationRelease(
      release,
      getContinuationSide(normaliseTitle(title), continuation, 0.85),
      continuation
    );

  it("drops the sequel's releases in its own numbering", () => {
    assert.equal(
      verdict('New Panty And Stocking With Garterbelt', {
        seasons: [1],
        episodes: [1],
      }),
      false
    );
    assert.equal(verdict('New Panty and Stocking', { episodes: [1] }), false);
    assert.equal(verdict('New PANTY & STOCKING with GARTERBELT', {}), false);
  });

  it("leaves the show's own releases to the usual checks", () => {
    for (const title of [
      'Panty & Stocking with Garterbelt',
      'Panty and Stocking with Garterbelt',
      'Panty & Stocking',
    ]) {
      assert.equal(verdict(title, { seasons: [1], episodes: [1] }), undefined);
      assert.equal(verdict(title, {}), undefined);
    }
    assert.equal(
      verdict('New Panty and Stocking', { episodes: [1], year: '2010' }),
      undefined
    );
  });
});
