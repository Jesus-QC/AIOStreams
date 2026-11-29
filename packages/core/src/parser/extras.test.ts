import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import { isEpisodeExtra } from './extras.js';

describe('episode extras', () => {
  it('spots creditless openings and endings', () => {
    for (const name of [
      'Re Zero S01 - NCOP 01 [1080p][X265][10BITS][SR-71].mkv',
      'Re Zero S01 - NCED 01 [1080p][X265][10BITS][SR-71].mkv',
      '[Group] Show - NCOP1 (BD 1080p).mkv',
      '[Group] Show - NC_ED_02v2.mkv',
      'Show.S01.NCED.1080p.BluRay.mkv',
      'Show - Creditless Opening [1080p].mkv',
      'Show - Creditless ED 2.mkv',
    ]) {
      assert.equal(isEpisodeExtra(name), true, name);
    }
  });

  it('leaves episodes alone', () => {
    for (const name of [
      'Re.Zero.Starting.Life.in.Another.World.S01E01.1080p.BluRay.mkv',
      '[SubsPlease] Dungeon Meshi - 01 (1080p).mkv',
      'Advanced.Show.S01E01.1080p.mkv',
      'One Piece - 1001 [1080p].mkv',
      'Sync.Ed.S01E02.mkv',
      undefined,
    ]) {
      assert.equal(isEpisodeExtra(name), false, String(name));
    }
  });
});
