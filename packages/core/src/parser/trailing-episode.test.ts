import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import '../index.js';
import FileParser from './file.js';
import { trailingEpisode } from './trailing-episode.js';

const entTitles = [
  'Kimetsu no Yaiba: Yuukaku-hen',
  'Demon Slayer: Kimetsu no Yaiba Entertainment District Arc',
];
const episodeOf = (name: string, titles: string[], known: string[] = []) =>
  trailingEpisode(FileParser.parse(name).title ?? '', titles, known);

describe('trailingEpisode', () => {
  it('reads the number a language tag hides from the parser', () => {
    assert.equal(
      episodeOf(
        'Kimetsu no Yaiba  Yuukaku hen  11  ENG 1080p WEB H 264 NanDesuKa (FUNi',
        entTitles
      ),
      11
    );
    assert.equal(
      episodeOf(
        'Kimetsu.no.Yaiba.Yuukaku.hen.03.ENG.720p.WEB.H.264-NanDesuKa.mkv',
        entTitles
      ),
      3
    );
  });

  it('leaves a number that belongs to the name', () => {
    assert.equal(
      trailingEpisode('Mob Psycho 100', ['Mob Psycho 100']),
      undefined
    );
    assert.equal(trailingEpisode('Kaiju No 8', ['Kaiju No. 8']), undefined);
    // a sibling season named by its number
    assert.equal(
      trailingEpisode(
        'Kono Subarashii Sekai ni Shukufuku wo 3',
        ['Kono Subarashii Sekai ni Shukufuku wo!'],
        ['Kono Subarashii Sekai ni Shukufuku wo! 3']
      ),
      undefined
    );
  });

  it('leaves titles that are not the requested show', () => {
    assert.equal(trailingEpisode('Kimetsu no Yaiba 11', entTitles), undefined);
    assert.equal(trailingEpisode('Frieren 2023', ['Frieren']), undefined);
    assert.equal(trailingEpisode('Frieren', ['Frieren']), undefined);
  });
});
