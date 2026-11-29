import { normaliseTitle } from './utils.js';

/**
 * The episode a release names only by a number after the show's title, when
 * a tag between that number and the quality hides it from the parser
 * (`Kimetsu no Yaiba Yuukaku hen 11 ENG 1080p`).
 *
 * The number counts as the episode only when the title without it is one of
 * `titles` (the requested show's names) and the title with it is none of
 * `titles` or `knownNames` (a name that ends in a number, `Mob Psycho 100`,
 * or another season named by one, `Konosuba 3`).
 */
export function trailingEpisode(
  title: string,
  titles: string[],
  knownNames: string[] = []
): number | undefined {
  const match = title.match(/^(.*[^\s\d])\s+(\d{1,4})$/u);
  if (!match) return undefined;
  const episode = Number(match[2]);
  // a year, not an episode
  if (episode >= 1900 && episode <= 2100) return undefined;
  const base = normaliseTitle(match[1]);
  const full = normaliseTitle(title);
  if (!base) return undefined;
  const names = new Set(titles.map(normaliseTitle).filter(Boolean));
  if (!names.has(base)) return undefined;
  if (names.has(full)) return undefined;
  if (knownNames.some((name) => normaliseTitle(name) === full)) {
    return undefined;
  }
  return episode;
}
