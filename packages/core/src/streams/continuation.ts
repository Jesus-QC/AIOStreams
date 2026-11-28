/**
 * Season/episode matching for anime entries that share show ids with other
 * entries. A continuation is resolved in the parent show's numbering, while
 * releases named after the entry itself count from its own first episode, and
 * the parent show's titles also name its earlier seasons. The parent show, in
 * turn, is often named in its sequels' titles, whose releases count from 1 too.
 */
import { ratio } from 'fuzzball';
import type { AnimeContinuation } from './context.js';

export type ContinuationSide = 'own' | 'related';

function bestScore(title: string, titles: readonly string[]): number {
  let best = 0;
  for (const candidate of titles) {
    if (candidate === title) return 100;
    const score = ratio(title, candidate, { full_process: false });
    if (score > best) best = score;
  }
  return best;
}

/**
 * Whether a normalised release title names the entry itself or the show it
 * continues, or `undefined` when it names neither closely enough.
 */
export function getContinuationSide(
  title: string,
  continuation: AnimeContinuation,
  threshold: number
): ContinuationSide | undefined {
  if (!title) return undefined;
  const own = bestScore(title, continuation.ownTitles);
  const related = bestScore(title, continuation.relatedTitles);
  // a continuation gives way to its parent show on a tie, the show does not
  const ownWins = continuation.continues ? own > related : own >= related;
  if (ownWins) return own / 100 >= threshold ? 'own' : undefined;
  return related / 100 >= threshold ? 'related' : undefined;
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
 * - For the parent show itself, a release under a sequel's title belongs to
 *   the sequel, unless its year places it in the show.
 */
export function matchContinuationRelease(
  release: ContinuationRelease,
  side: ContinuationSide | undefined,
  continuation: AnimeContinuation
): boolean | undefined {
  if (!side) return undefined;
  if (!continuation.continues) {
    return side === 'related' && !yearOverlaps(release.year, continuation.year)
      ? false
      : undefined;
  }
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
