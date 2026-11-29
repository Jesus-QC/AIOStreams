/**
 * Files that ride along with an episode but are not one, such as the
 * creditless opening and ending (`NCOP 01`, `NCED`, `Creditless Opening`).
 * Their numbering counts openings, not episodes, so `NCOP 01` would otherwise
 * pass as episode 1.
 */
const CREDITLESS =
  /(?:^|[^a-z0-9])(?:nc[ ._-]?(?:op|ed)|creditless[ ._-]?(?:op|ed|opening|ending))(?:[ ._-]?v?\d+)?(?=[^a-z0-9]|$)/i;

export function isEpisodeExtra(filename: string | undefined): boolean {
  return !!filename && CREDITLESS.test(filename);
}
