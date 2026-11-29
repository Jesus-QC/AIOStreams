/**
 * Helpers that apply anime-database knowledge to a parsed Stremio id, in place.
 */
import type { ParsedId } from '../utils/id-parser.js';
import { createLogger } from '../logging/logger.js';
import { AnimeSeason, type AnimeEntry } from './types.js';

const logger = createLogger('anime-database:enrich');

/** Id types whose episode numbers count within the anime entry. */
const ENTRY_EPISODE_ID_TYPES = ['malId', 'kitsuId', 'anilistId', 'anidbId'];

/**
 * Extract a season number from any anime synonym matching `Season N` or `S N`.
 * Returns the captured number as a string.
 */
export function getSeasonFromSynonyms(
  synonyms: readonly string[]
): string | undefined {
  const re = /(?:season|s)\s(\d+)/i;
  for (const s of synonyms) {
    const m = s.match(re);
    if (m) return m[1].toString().trim();
  }
  return undefined;
}

/**
 * Mutate `parsedId` so its `season` / `episode` reflect the best available
 * mapping from the anime database for the underlying id system.
 */
export function enrichParsedIdWithAnimeEntry(
  parsedId: ParsedId,
  animeEntry: AnimeEntry
): void {
  const original = { season: parsedId.season, episode: parsedId.episode };
  let enriched = false;
  if (parsedId.episode && ENTRY_EPISODE_ID_TYPES.includes(parsedId.type)) {
    parsedId.entryEpisode ??= parsedId.episode;
  }

  const imdbId = animeEntry.mappings?.imdbId;
  let episodeOffsetApplied = false;

  // Per-cour episode-range mapping for split-season anime via Anime-Lists XML.
  if (
    parsedId.episode &&
    ENTRY_EPISODE_ID_TYPES.includes(parsedId.type) &&
    animeEntry.episodeMappings &&
    animeEntry.episodeMappings.length > 0
  ) {
    const episodeNum = Number(parsedId.episode);
    const mapping = animeEntry.episodeMappings.find(
      (m) =>
        m.start !== undefined &&
        m.end !== undefined &&
        episodeNum >= m.start &&
        episodeNum <= m.end
    );

    if (mapping) {
      const mappedSeason = mapping.tvdbSeason;
      const shouldApplyEpisodeOffset = imdbId && ['tt1528406'].includes(imdbId);

      if (
        mappedSeason &&
        shouldApplyEpisodeOffset &&
        mapping.offset !== undefined
      ) {
        parsedId.season = mappedSeason.toString();
        parsedId.episode = (episodeNum + mapping.offset).toString();
        enriched = true;
        episodeOffsetApplied = true;
        logger.debug(
          {
            id: `${parsedId.type}:${parsedId.value}`,
            originalEpisode: episodeNum,
            mappedSeason: parsedId.season,
            mappedEpisode: parsedId.episode,
            ...mapping,
          },
          'applied episode mapping'
        );
      }
    }
  }

  if (!parsedId.season) {
    parsedId.season =
      animeEntry.imdb?.seasonNumber?.toString() ??
      (typeof animeEntry.tvdb?.seasonNumber === 'number'
        ? animeEntry.tvdb.seasonNumber.toString()
        : undefined) ??
      animeEntry.trakt?.seasonNumber?.toString() ??
      getSeasonFromSynonyms(animeEntry.synonyms ?? []) ??
      animeEntry.tmdb?.seasonNumber?.toString();

    if (parsedId.season) enriched = true;
  }

  // Apply the fromEpisode offset only if the per-cour episodeMappings pass
  // didn't already shift the episode.
  if (
    parsedId.episode &&
    ENTRY_EPISODE_ID_TYPES.includes(parsedId.type) &&
    !episodeOffsetApplied
  ) {
    const fromEpisode =
      animeEntry.imdb?.fromEpisode ?? animeEntry.tvdb?.fromEpisode;
    if (fromEpisode && fromEpisode !== 1) {
      parsedId.episode = (
        fromEpisode +
        Number(parsedId.episode) -
        1
      ).toString();
      enriched = true;
    }
  }

  if (enriched) {
    logger.debug(
      {
        original: `${parsedId.type}:${parsedId.value}${original.season ? `:${original.season}` : ''}${original.episode ? `:${original.episode}` : ''}`,
        enriched: `${parsedId.type}:${parsedId.value}${parsedId.season ? `:${parsedId.season}` : ''}${parsedId.episode ? `:${parsedId.episode}` : ''}`,
      },
      'enriched anime ID'
    );
  }
}

/** The IMDb show an id's enriched season and episode are numbered in. */
export function getEnrichedImdbId(
  parsedId: ParsedId,
  entry: AnimeEntry | null
): string | undefined {
  if (ENTRY_EPISODE_ID_TYPES.includes(parsedId.type) && entry?.imdb?.id) {
    return entry.imdb.id;
  }
  return entry?.mappings?.imdbId?.toString();
}

type SeasonCounts = { season_number: number; episode_count: number }[];

/** An IMDb-numbered or enriched episode counted from the entry's first. */
function getEntryEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry,
  seasons: SeasonCounts
): number | undefined {
  const start =
    entry.imdb?.seasonNumber ??
    entry.tvdb?.seasonNumber ??
    entry.trakt?.seasonNumber ??
    entry.tmdb?.seasonNumber;
  if (!start || !parsedId.season || !parsedId.episode) return undefined;
  // the request already counted it in the entry
  if (parsedId.entryEpisode && ENTRY_EPISODE_ID_TYPES.includes(parsedId.type)) {
    return Number(parsedId.entryEpisode);
  }
  const season = Number(parsedId.season);
  const episode = Number(parsedId.episode);

  let before = 0;
  for (const s of seasons) {
    if (s.season_number === 0 || s.season_number < start) continue;
    if (String(s.season_number) === parsedId.season) break;
    before += s.episode_count;
  }
  const from =
    (parsedId.type === 'imdbId'
      ? entry.imdb?.seasonNumber != null
        ? entry.imdb.fromEpisode
        : undefined
      : (entry.imdb?.fromEpisode ?? entry.tvdb?.fromEpisode)) ?? 1;
  const offset =
    from > 1 && (season > start || (season === start && episode >= from))
      ? from - 1
      : 0;
  return before + episode - offset;
}

function getProviderEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry | null,
  seasons: SeasonCounts,
  hints: { seasonNumber?: number | 'a' | null; fromEpisode?: number | null }
): { seasonNumber: number; episodeNumber: number } {
  const season = Number(parsedId.season);
  let episodeNumber = Number(parsedId.episode);
  if (!entry) return { seasonNumber: season, episodeNumber };
  const seasonNumber =
    typeof hints.seasonNumber === 'number' ? hints.seasonNumber : season;
  const fromEpisode = hints.fromEpisode ?? undefined;
  if (seasonNumber !== season) {
    const local =
      parsedId.type === 'imdbId' ||
      ENTRY_EPISODE_ID_TYPES.includes(parsedId.type)
        ? (getEntryEpisode(parsedId, entry, seasons) ?? episodeNumber)
        : episodeNumber;
    episodeNumber = (fromEpisode ?? 1) + local - 1;
  } else if (fromEpisode && episodeNumber < fromEpisode) {
    episodeNumber = fromEpisode + episodeNumber - 1;
  }
  return { seasonNumber, episodeNumber };
}

export function getTmdbEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry | null,
  seasons: SeasonCounts
): { seasonNumber: number; episodeNumber: number } {
  return getProviderEpisode(parsedId, entry, seasons, entry?.tmdb ?? {});
}

const SEASON_START_MONTH: Record<string, number> = {
  [AnimeSeason.WINTER]: 0,
  [AnimeSeason.SPRING]: 3,
  [AnimeSeason.SUMMER]: 6,
  [AnimeSeason.FALL]: 9,
};

/**
 * Whether `date` falls in the cour an entry's anime season names, allowing
 * for early premieres and cours that run on.
 */
export function airsInAnimeSeason(
  date: string | undefined,
  animeSeason: AnimeEntry['animeSeason']
): boolean {
  if (!date || !animeSeason?.year) return false;
  const month = SEASON_START_MONTH[animeSeason.season];
  if (month === undefined) return false;
  const aired = new Date(date).getTime();
  if (Number.isNaN(aired)) return false;
  const start = Date.UTC(animeSeason.year, month, 1);
  const days = (aired - start) / (24 * 60 * 60 * 1000);
  return days >= -45 && days <= 135;
}

/**
 * The requested episode as TVDB numbers it, when TVDB counts this cour in a
 * season of its parent show. Only a different season is returned: within the
 * requested season the two numberings cannot be told apart.
 */
export function getTvdbEpisode(
  parsedId: ParsedId,
  entry: AnimeEntry | null,
  seasons: SeasonCounts
): { seasonNumber: number; episodeNumber: number } | undefined {
  if (typeof entry?.tvdb?.seasonNumber !== 'number') return undefined;
  if (!parsedId.season || !parsedId.episode) return undefined;
  const season = Number(parsedId.season);
  // specials numbering differs everywhere, so a mapping there can't be trusted
  if (season < 1 || entry.tvdb.seasonNumber < 1) return undefined;
  if (entry.tvdb.seasonNumber === season) return undefined;
  return getProviderEpisode(parsedId, entry, seasons, entry.tvdb);
}

/** An episode of the IMDb show, as Cinemeta lists it. */
export interface ImdbVideo {
  season?: number | null;
  episode?: number | null;
  released?: string | null;
}

/**
 * The episode the Anime-Lists XML maps entry episode `episode` to in
 * `tvdbSeason`, from an explicit `;entry-tvdb[+tvdb…];` list or an offset.
 */
function getMappedEpisode(
  entry: AnimeEntry,
  tvdbSeason: number,
  episode: number
): number | undefined {
  for (const mapping of entry.episodeMappings ?? []) {
    if (mapping.anidbSeason !== 1 || mapping.tvdbSeason !== tvdbSeason) {
      continue;
    }
    for (const pair of mapping.episodes?.split(';') ?? []) {
      const [from, to] = pair.split('-');
      if (Number(from) !== episode || !to) continue;
      const targets = to
        .split('+')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0);
      if (targets.length) return Math.min(...targets);
    }
    const inRange =
      (mapping.start === undefined || episode >= mapping.start) &&
      (mapping.end === undefined || episode <= mapping.end);
    if (mapping.offset !== undefined && inRange) {
      return episode + mapping.offset;
    }
  }
  return undefined;
}

/**
 * Check an entry's IMDb mapping against the episodes IMDb lists. A mapping
 * that places this cour on an episode that aired outside it is stale, as
 * happens when IMDb moves a sequel into a season of its own. The season that
 * premiered in the cour then replaces it, and `parsedId` is renumbered into it.
 *
 * Returns the corrected entry, or `undefined` when the mapping holds or no
 * replacement can be trusted.
 */
export function reconcileImdbMapping(
  parsedId: ParsedId,
  entry: AnimeEntry,
  videos: readonly ImdbVideo[]
): AnimeEntry | undefined {
  if (!ENTRY_EPISODE_ID_TYPES.includes(parsedId.type)) return undefined;
  if (!entry.imdb || entry.imdb.seasonNumber === undefined) return undefined;
  if (!entry.animeSeason?.year) return undefined;
  if (!parsedId.season || !parsedId.episode || !parsedId.entryEpisode) {
    return undefined;
  }
  const season = Number(parsedId.season);
  const episode = Number(parsedId.episode);
  const entryEpisode = Number(parsedId.entryEpisode);
  if (season < 1) return undefined;

  const find = (s: number, e: number) =>
    videos.find((v) => v.season === s && v.episode === e);
  const mapped = find(season, episode);
  // nothing to contradict the mapping with
  if (!mapped?.released) return undefined;
  if (airsInAnimeSeason(mapped.released, entry.animeSeason)) return undefined;

  const premieres = new Map<number, ImdbVideo>();
  for (const video of videos) {
    if (typeof video.season !== 'number' || video.season < 1) continue;
    if (typeof video.episode !== 'number') continue;
    const first = premieres.get(video.season);
    if (!first || video.episode < (first.episode ?? Infinity)) {
      premieres.set(video.season, video);
    }
  }
  const candidates = [...premieres.entries()]
    .filter(([, first]) =>
      airsInAnimeSeason(first.released ?? undefined, entry.animeSeason)
    )
    .map(([s]) => s)
    .sort((a, b) => a - b);
  if (!candidates.length) return undefined;
  const tvdbSeason = entry.tvdb?.seasonNumber;
  const newSeason =
    typeof tvdbSeason === 'number' && candidates.includes(tvdbSeason)
      ? tvdbSeason
      : candidates[0];

  // IMDb follows TVDB's numbering when the seasons line up, which the XML
  // spells out for cours TVDB splits or joins
  const locate = (n: number): number | undefined => {
    for (const e of [getMappedEpisode(entry, newSeason, n), n]) {
      if (e !== undefined && find(newSeason, e)) return e;
    }
    return undefined;
  };
  const newEpisode = locate(entryEpisode);
  if (newEpisode === undefined) return undefined;
  const fromEpisode = locate(1) ?? 1;

  logger.debug(
    {
      id: `${parsedId.type}:${parsedId.value}:${parsedId.entryEpisode}`,
      imdbId: entry.imdb.id,
      stale: `S${season}E${episode}`,
      corrected: `S${newSeason}E${newEpisode}`,
    },
    'corrected stale imdb mapping'
  );
  parsedId.season = newSeason.toString();
  parsedId.episode = newEpisode.toString();
  return {
    ...entry,
    imdb: { ...entry.imdb, seasonNumber: newSeason, fromEpisode },
  };
}

/**
 * Whether an entry continues a show it shares its IMDb or TVDB id with,
 * rather than starting it.
 */
export function isContinuationEntry(entry: AnimeEntry | null): boolean {
  if (!entry) return false;
  const imdbSeason = entry.imdb?.seasonNumber;
  const tvdbSeason = entry.tvdb?.seasonNumber;
  return (
    (imdbSeason !== undefined &&
      (imdbSeason > 1 || (entry.imdb?.fromEpisode ?? 1) > 1)) ||
    (typeof tvdbSeason === 'number' &&
      (tvdbSeason > 1 || (entry.tvdb?.fromEpisode ?? 1) > 1))
  );
}

/** The season an entry or record falls in (TVDB first) and its first episode there. */
export function getEntryStart(entry: {
  tvdb?: {
    seasonNumber?: number | 'a' | null;
    fromEpisode?: number | null;
    absoluteOrder?: boolean;
  } | null;
  imdb?: {
    seasonNumber?: number;
    fromSeason?: number;
    fromEpisode?: number;
  } | null;
}): { season?: number; fromEpisode?: number; absolute?: boolean } {
  const tvdb = entry.tvdb;
  // numbered absolutely: the show's run as one sequence, from its start
  if (tvdb?.seasonNumber === 'a' || tvdb?.absoluteOrder) {
    return { absolute: true, fromEpisode: tvdb.fromEpisode ?? 1 };
  }
  if (typeof tvdb?.seasonNumber === 'number') {
    return { season: tvdb.seasonNumber, fromEpisode: tvdb.fromEpisode ?? 1 };
  }
  return {
    season: entry.imdb?.fromSeason ?? entry.imdb?.seasonNumber,
    fromEpisode: entry.imdb?.fromEpisode,
  };
}
