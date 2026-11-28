/**
 * Checks an anime entry's IMDb mapping against Cinemeta before the request is
 * resolved in it.
 */
import {
  isContinuationEntry,
  reconcileImdbMapping,
  type AnimeEntry,
  type ImdbVideo,
} from '../anime-database/index.js';
import type { ParsedId } from '../utils/id-parser.js';
import { createLogger } from '../logging/logger.js';
import { IMDBMetadata } from './imdb.js';

const logger = createLogger('metadata:anime-mapping');

/**
 * The entry to resolve `parsedId` with: `entry` itself, or a copy with its
 * IMDb season corrected when the mapping is stale, in which case `parsedId`
 * is renumbered to match. Only continuation entries are checked, as the
 * mapping places them by counting episodes and drifts when IMDb splits them
 * off into a season of their own.
 */
export async function verifyAnimeImdbMapping(
  parsedId: ParsedId,
  entry: AnimeEntry | null
): Promise<AnimeEntry | null> {
  if (!entry?.imdb?.id || !parsedId.entryEpisode) return entry;
  if (!isContinuationEntry(entry) || entry.imdb.seasonNumber === undefined) {
    return entry;
  }
  try {
    // shares Cinemeta's cache with the metadata lookup that follows
    const meta = await new IMDBMetadata().getCinemetaData(
      entry.imdb.id,
      'series'
    );
    const videos: ImdbVideo[] = (meta?.videos ?? []).map((video) => ({
      season: video.season,
      episode:
        video.episode ?? (video as { number?: number | null }).number ?? null,
      released: video.released,
    }));
    return reconcileImdbMapping(parsedId, entry, videos) ?? entry;
  } catch (error) {
    logger.debug(
      {
        id: parsedId.fullId,
        err: error instanceof Error ? error.message : String(error),
      },
      'could not check imdb mapping'
    );
    return entry;
  }
}
