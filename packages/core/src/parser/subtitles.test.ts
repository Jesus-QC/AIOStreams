import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Use the normal core entry point to initialise the module graph.
import '../index.js';
import FileParser from './file.js';
import { splitSubtitleLanguages } from './subtitles.js';

const languagesOf = (name: string) => {
  const parsed = FileParser.parse(name);
  return {
    audio: [...parsed.languages].sort(),
    subtitles: [...parsed.subtitles].sort(),
  };
};

describe('subtitle languages in release names', () => {
  it('reads languages after a subtitle marker as subtitles', () => {
    assert.deepEqual(
      languagesOf(
        'Chainsaw Man - La película El arco de Reze Castellano-Japones+Subt Castellano-Ingles-Japones +forzados+completos H264 E-AC3 5.1 BD-Rip hd 1080p.mkv'
      ),
      {
        audio: ['Japanese', 'Spanish'],
        subtitles: ['English', 'Japanese', 'Spanish'],
      }
    );
    assert.deepEqual(languagesOf('Show S01E01 1080p [Subs: eng, spa].mkv'), {
      audio: [],
      subtitles: ['English', 'Spanish'],
    });
    assert.deepEqual(
      languagesOf('Movie 2023 Latino-Ingles Subtitulado Español 1080p.mkv'),
      { audio: ['English', 'Latino'], subtitles: ['Spanish'] }
    );
    assert.deepEqual(
      languagesOf(
        '[Erai-raws] Show - 01 [1080p][Multiple Subtitle][ENG][POR-BR][SPA-LA].mkv'
      ),
      {
        audio: [],
        subtitles: ['English', 'Latino', 'Portuguese (Brazil)'],
      }
    );
  });

  it('reads the word before a bare marker as a subtitle language', () => {
    assert.deepEqual(languagesOf('Show.S01E01.1080p.WEB.H264.ENG.SUB.mkv'), {
      audio: [],
      subtitles: ['English'],
    });
    assert.deepEqual(languagesOf('Movie.2023.1080p.Spanish.Subs.mkv'), {
      audio: [],
      subtitles: ['Spanish'],
    });
    assert.deepEqual(languagesOf('Movie.2023.Japanese.1080p.EngSub.mkv'), {
      audio: ['Japanese'],
      subtitles: ['English'],
    });
    assert.deepEqual(languagesOf('Show.S01E01.VOSE.1080p.mkv'), {
      audio: [],
      subtitles: ['Spanish'],
    });
  });

  it('keeps a language named for both audio and subtitles', () => {
    assert.deepEqual(
      languagesOf('Movie (2023) [1080p] [Dual Audio] [Eng+Jpn] [Subs Eng].mkv'),
      {
        audio: ['Dual Audio', 'English', 'Japanese'],
        subtitles: ['English'],
      }
    );
  });

  it('does not take multi-subs for multi audio', () => {
    assert.deepEqual(languagesOf('Show.S01E01.Multi-Subs.1080p.mkv'), {
      audio: [],
      subtitles: [],
    });
  });

  it('leaves audio-only names alone', () => {
    assert.deepEqual(
      languagesOf('Movie.2023.1080p.BluRay.x264.[spa, eng, jpn].mkv').audio,
      ['English', 'Japanese', 'Spanish']
    );
    assert.deepEqual(
      languagesOf('Movie 2023 1080p WEB-DL Dual-Lat.mkv').audio,
      ['Dual Audio', 'Latino']
    );
    assert.deepEqual(
      languagesOf('Movie.2023.Castellano-Japones.1080p.mkv').audio,
      ['Japanese', 'Spanish']
    );
    assert.deepEqual(
      languagesOf('Movie.2023.MULTi.1080p.WEB.H264-GROUP.mkv').audio,
      ['Multi']
    );
    assert.deepEqual(
      languagesOf('Movie.2023.MULTi.VFF.1080p.BluRay.x264-GROUP.mkv').audio,
      ['French', 'Multi']
    );
  });

  it('ignores marker-like words inside other words', () => {
    assert.deepEqual(
      splitSubtitleLanguages('[SubsPlease] Show - 01 (1080p).mkv'),
      { audioName: '[SubsPlease] Show - 01 (1080p).mkv', subtitles: [] }
    );
  });
});
