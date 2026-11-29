/**
 * Season/episode matching for anime entries that share show ids with other
 * entries. A continuation is resolved in the parent show's numbering, while
 * releases named after the entry itself count from its own first episode, and
 * the parent show's titles also name its earlier seasons. The parent show, in
 * turn, is often named in its sequels' titles, whose releases count from 1 too.
 */
import { ratio } from 'fuzzball';
import type { AnimeContinuation } from './context.js';
import {
  getEntryStart,
  type AnimeEntry,
  type AnimeSibling,
} from '../anime-database/index.js';
import { normaliseTitle } from '../parser/utils.js';

/**
 * - `own`: the requested entry's own names
 * - `related`: names the request is also released under in the show's
 *   numbering: the show's own name and the earlier cours of its season
 * - `other`: another season, cour or special of the show
 */
export type ContinuationSide = 'own' | 'related' | 'other';

/**
 * Sort the names of an anime entry and the entries it shares a show with.
 * A continuation (a sequel or later cour) is released under the show's name
 * in the show's numbering too, so that name, and the earlier cours of its own
 * season, are `related`. Every other sibling, for a continuation or for the
 * show itself, is `other`: a release named after it is not this request.
 * Names more than one side claims belong to none.
 */
export function buildContinuation(options: {
  entry: Pick<AnimeEntry, 'title' | 'synonyms' | 'imdb' | 'tvdb'>;
  siblings: AnimeSibling[];
  continues: boolean;
  laterSeason: boolean;
  entryEpisode?: number;
  year?: number;
}): AnimeContinuation | undefined {
  const { entry, siblings, continues } = options;
  const normalise = (titles: (string | null | undefined)[]) =>
    new Set(
      titles
        .filter((title): title is string => !!title)
        .map(normaliseTitle)
        .filter(Boolean)
    );
  const { season, fromEpisode = 1 } = getEntryStart(entry);
  const related = new Set<string>();
  const other = new Set<string>();
  if (continues) {
    for (const title of normalise([entry.imdb?.title])) related.add(title);
  }
  for (const sibling of siblings) {
    const start = sibling.fromEpisode ?? 1;
    const isRelated =
      continues &&
      // the show's first cour carries its name
      (((sibling.season === 1 || sibling.absolute) && start <= 1) ||
        // an earlier cour of the same season
        (sibling.season !== undefined &&
          sibling.season === season &&
          start < fromEpisode));
    for (const title of normalise(sibling.titles)) {
      (isRelated ? related : other).add(title);
    }
  }
  const entryTitles = normalise([entry.title, ...(entry.synonyms ?? [])]);
  // a sequel gives way to the show on shared names, the show keeps them
  const ownTitles = [...entryTitles].filter(
    (title) => !continues || !related.has(title)
  );
  const relatedTitles = [...related].filter(
    (title) => !ownTitles.includes(title)
  );
  const otherTitles = [...other].filter(
    (title) => !entryTitles.has(title) && !related.has(title)
  );
  if (!ownTitles.length || (!relatedTitles.length && !otherTitles.length)) {
    return undefined;
  }
  return {
    continues,
    entryEpisode: options.entryEpisode,
    ownTitles,
    relatedTitles,
    otherTitles,
    laterSeason: options.laterSeason,
    year: options.year,
  };
}

function bestScore(title: string, titles: readonly string[]): number {
  let best = 0;
  for (const candidate of titles) {
    if (candidate === title) return 100;
    const score = ratio(title, candidate, { full_process: false });
    if (score > best) best = score;
  }
  return best;
}

interface SideScores {
  own: number;
  related: number;
  other: number;
}

function scoreSides(
  title: string,
  continuation: AnimeContinuation
): SideScores {
  return {
    own: bestScore(title, continuation.ownTitles),
    related: bestScore(title, continuation.relatedTitles),
    other: bestScore(title, continuation.otherTitles),
  };
}

function sideOf(
  scores: SideScores,
  threshold: number
): ContinuationSide | undefined {
  // a name as close to another entry's as to this one's is not this one's:
  // `Final Season Part 1` and `Part 3` are one letter from `Part 2` alike
  if (scores.other >= scores.own && scores.other > scores.related) {
    return scores.other / 100 >= threshold ? 'other' : undefined;
  }
  // a continuation gives way to the show it continues on a tie
  if (scores.own > scores.related) {
    return scores.own / 100 >= threshold ? 'own' : undefined;
  }
  return scores.related / 100 >= threshold ? 'related' : undefined;
}

/**
 * Whether a normalised release title names the entry itself, a name it is
 * also released under, another entry of the show, or none closely enough.
 */
export function getContinuationSide(
  title: string,
  continuation: AnimeContinuation,
  threshold: number
): ContinuationSide | undefined {
  if (!title) return undefined;
  return sideOf(scoreSides(title, continuation), threshold);
}

/**
 * The side of a release from its title both in full and with a trailing
 * segment cut off (`Show - Episode Title` → `Show`). The cut makes an episode
 * title harmless, but also turns `Dr Stone - Science Future` into the show's
 * name, so another entry's name is looked for in the full title too, unless
 * the cut title names this entry outright.
 */
export function getReleaseContinuationSide(
  titles: { full: string; trimmed: string },
  continuation: AnimeContinuation,
  threshold: number
): ContinuationSide | undefined {
  const trimmed = titles.trimmed
    ? scoreSides(titles.trimmed, continuation)
    : undefined;
  if (titles.full && titles.full !== titles.trimmed) {
    const full = scoreSides(titles.full, continuation);
    if (
      sideOf(full, threshold) === 'other' &&
      full.other > (trimmed?.own ?? 0)
    ) {
      return 'other';
    }
  }
  return trimmed ? sideOf(trimmed, threshold) : undefined;
}

export interface ContinuationRelease {
  seasons?: number[];
  episodes?: number[];
  year?: string;
}

function yearOverlaps(year: string | undefined, target?: number): boolean {
  if (!year || target === undefined) return false;
  const [start, end] = year.split('-').map(Number);
  if (Number.isNaN(start)) return false;
  return (
    start <= target &&
    (end === undefined || Number.isNaN(end) ? start : end) >= target
  );
}

/**
 * The verdict for a release of a continuation entry: `true` to keep it,
 * `false` to drop it, or `undefined` to leave it to the usual numbering checks.
 *
 * - Under the entry's own title, a release without a later season counts in
 *   the entry: its batches and its own episode number match.
 * - Under the parent show's title, a release with no season, episode or year
 *   to place it is a batch of the earlier seasons when the entry falls past
 *   the first.
 * - A release under another season's, cour's or special's name belongs to
 *   it, unless its year places it in this entry.
 */
export function matchContinuationRelease(
  release: ContinuationRelease,
  side: ContinuationSide | undefined,
  continuation: AnimeContinuation
): boolean | undefined {
  if (!side) return undefined;
  if (side === 'other') {
    return yearOverlaps(release.year, continuation.year) ? undefined : false;
  }
  if (!continuation.continues) return undefined;
  const seasons = release.seasons ?? [];
  const episodes = release.episodes ?? [];
  if (side === 'own') {
    const ownNumbering =
      seasons.length === 0 || (seasons.length === 1 && seasons[0] === 1);
    if (!ownNumbering) return undefined;
    if (!episodes.length) return true;
    if (
      continuation.entryEpisode !== undefined &&
      episodes.includes(continuation.entryEpisode)
    ) {
      return true;
    }
    return undefined;
  }
  if (
    continuation.laterSeason &&
    !seasons.length &&
    !episodes.length &&
    !yearOverlaps(release.year, continuation.year)
  ) {
    return false;
  }
  return undefined;
}
