import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Use the normal core entry point to initialise the module graph.
import '../index.js';
import { getEntryStart, isContinuationEntry } from './enrich.js';
import type { AnimeEntry } from './types.js';
import FileParser from '../parser/file.js';
import { normaliseTitle, preprocessTitle } from '../parser/utils.js';
import {
  buildContinuation,
  getReleaseContinuationSide,
  matchContinuationRelease,
} from '../streams/continuation.js';

// Every entry the anime database numbers in each show's IMDb page, as the
// live database had them on 2026-11-29 (Latin-script names only).
interface FixtureRecord {
  kitsuId?: number;
  title: string;
  synonyms: string[];
  year?: number;
  imdb: { title?: string; fromSeason?: number; fromEpisode?: number };
  tvdb: { seasonNumber?: number | 'a' | null; fromEpisode?: number | null };
}
const fixtures: Record<string, { records: FixtureRecord[] }> = JSON.parse(
  readFileSync(new URL('./fixtures/siblings.json', import.meta.url), 'utf8')
);

/** The verdict for each release name on a request for `kitsuId`'s episode. */
function request(show: string, kitsuId: number, entryEpisode = 1) {
  const records = fixtures[show].records;
  const self = records.find((record) => record.kitsuId === kitsuId);
  assert.ok(self, `${show} has no kitsu:${kitsuId}`);
  const entry = {
    title: self.title,
    synonyms: self.synonyms,
    imdb: { ...self.imdb, seasonNumber: self.imdb.fromSeason },
    tvdb: self.tvdb,
  } as unknown as AnimeEntry;
  const continues = isContinuationEntry(entry);
  const { season } = getEntryStart(entry);
  const continuation = buildContinuation({
    entry,
    siblings: records
      .filter((record) => record !== self)
      .map((record) => ({
        titles: [record.title, ...record.synonyms],
        ...getEntryStart(record),
      })),
    continues,
    laterSeason: (season ?? 1) > 1,
    entryEpisode,
    year: self.year,
  });
  assert.ok(continuation, `no continuation for kitsu:${kitsuId}`);
  const requested = [self.title, self.imdb.title ?? '', ...self.synonyms];
  return (filename: string) => {
    const parsed = FileParser.parse(filename);
    const full = normaliseTitle(parsed.title ?? '');
    const trimmed = normaliseTitle(
      preprocessTitle(parsed.title ?? '', [filename], requested)
    );
    return matchContinuationRelease(
      parsed,
      getReleaseContinuationSide({ full, trimmed }, continuation, 0.85),
      continuation
    );
  };
}

const kept = (
  verdict: (name: string) => boolean | undefined,
  names: string[]
) => {
  for (const name of names) assert.notEqual(verdict(name), false, name);
};
const dropped = (
  verdict: (name: string) => boolean | undefined,
  names: string[]
) => {
  for (const name of names) assert.equal(verdict(name), false, name);
};

describe('a show keeps its own releases and drops its sequels', () => {
  it('Panty & Stocking (2010)', () => {
    const verdict = request('panty', 5497);
    kept(verdict, [
      'Panty & Stocking with Garterbelt – 01 [BDRemux 1920x1080 x264 PCM].mkv',
      '[NH] Panty & Stocking - 01v2 (BD 1080p x264 10-bit FLAC) [39501C6C].mkv',
      '[Koten_Gars] Panty and Stocking with Garterbelt - 01 [JP.BD][Hi10][1080p][FLAC] [E60AD40E].mkv',
    ]);
    dropped(verdict, [
      'New.PANTY.and.STOCKING.with.GARTERBELT.S01E01.1.1080p.AMZN.WEB-DL.DUAL.DDP5.1.H.264.MSubs-ToonsHub.mkv',
      '[Shiniori-Raws] New Panty & Stocking with Garterbelt - 01 (BD 1920x1080 x265 10bit FLAC).mkv',
    ]);
  });

  it('Bleach (2004)', () => {
    const verdict = request('bleach', 244);
    kept(verdict, [
      'Bleach.S01e01.1080P-Dual-Lat.mkv',
      '[Judas] Bleach - 001.mkv',
      'Bleach - S01E01 - The Day I Became a Shinigami - [Bluray-1080p] [x265 AAC].mkv',
      'Bleach S01E01 2004 1080p Bluray REMUX AVC DTS-HD MA 2.0 Dual Audio -ZR-.mkv',
    ]);
    dropped(verdict, [
      '[WF] BLEACH꞉ Sennen Kessen-hen - 01 [BD 1080p x265 OPUS][DUAL][2CD02524].mkv',
      '[Cleo]Bleach_Sennen_Kessen-hen_-_01_(Dual Audio_10bit_BD1080p_x265).mkv',
    ]);
  });

  it('Demon Slayer season 1', () => {
    const verdict = request('demonSlayer', 41370);
    kept(verdict, [
      'Demon.Slayer.Kimetsu.no.Yaiba.S01E01.2019.1080p.WEB-DL.LAT.JAP.mkv',
      '[sam] Kimetsu no Yaiba - 01 [BD 1080p FLAC].mkv',
      '[Arid] Demon Slayer (Kimetsu no Yaiba) - 01 - Cruelty.mkv',
      '[Anime Time] Demon Slayer - Kimetsu no Yaiba - 01.mkv',
    ]);
    dropped(verdict, [
      '[DB]Kimetsu no Yaiba Mugen Ressha-hen_-_01_(Dual Audio_10bit_BD1080p_x265).mkv',
      '[VCB-Studio] Kimetsu no Yaiba - Yuukaku-hen - 01 [BDRip 1080p x265 FLAC].mkv',
    ]);
  });

  it('Mob Psycho 100 season 1', () => {
    const verdict = request('mobPsycho', 11578);
    kept(verdict, [
      '[Salieri] Mob Psycho 100 - 01 (1080p) (HDR) [Dual Audio].mkv',
      '[DB]Mob Psycho 100_-_01_(Dual Audio_10bit_BD1080p_x265).mkv',
      'Mob.Psycho.100.S01E01.Self-Proclaimed.Psychic.Reigen.Arataka.And.Mob.1080p.Blu-ray.Remux.AVC.mkv',
    ]);
    dropped(verdict, [
      '[DB]Mob Psycho 100 II_-_01_(Dual Audio_10bit_BD1080p_x265).mkv',
      '[RWX] Mob Psycho 100 II - 01 [9cdd574a].mkv',
      '[Fraud] Mob Psycho 100 III - 001 (BD 1080p HEVC).mkv',
    ]);
  });

  it('Konosuba season 1', () => {
    const verdict = request('konosuba', 10941);
    kept(verdict, [
      '[Kametsu] Kono Subarashii Sekai ni Shukufuku wo! - 01v2 (BD 1080p Hi10 FLAC).mkv',
      'KonoSuba.S01E01.1080p.Blu-Ray.10-Bit.Dual-Audio.LPCM.x265-iAHD.mkv',
      '[Beatrice-Raws] KonoSuba 01 [BDRip 1920x1080 x264 FLAC].mkv',
    ]);
    dropped(verdict, [
      '[Doki] Kono Subarashii Sekai ni Shukufuku wo! 2 - 01 (1920x1080 Hi10P BD FLAC) [1D564EF6].mkv',
      '[Erai-raws] Kono Subarashii Sekai ni Shukufuku wo 3 - 01 [720p][Multiple Subtitle].mkv',
    ]);
  });

  it('Kaguya-sama season 1', () => {
    const verdict = request('kaguya', 41373);
    kept(verdict, [
      '[Arukoru] Kaguya-sama wa Kokurasetai - Tensai-tachi no Ren`ai Zunousen (Kaguya-Sama Love is War) - Episode 01.mkv',
      '[MTBB] Kaguya-sama ~Love is War~ - 01 (BD 1080p).mkv',
      '[Flugel] Kaguya-sama wa Kokurasetai - S01E01 (BD 1080p HEVC) [Trial Audio].mkv',
    ]);
    // `Kaguya-sama wa Kokurasetai? 01`, season 2, normalises to season 1's
    // name: only its punctuation tells them apart, and that is not read
  });

  it('Spy x Family, first cour', () => {
    const verdict = request('spyFamily', 45398);
    kept(verdict, [
      '[Anime Time] Spy x Family - 01.mkv',
      'SPY.x.FAMILY.S01E01.1080p.BluRay.Dual-Audio.Opus.5.1.x265-YURASUKA.mkv',
    ]);
    // `S02 - 01` is left to the season check
    dropped(verdict, ['[AniPlague] Spy x Family Part Two - 01.mkv']);
  });
});

describe('a continuation keeps its releases and drops other seasons', () => {
  it('Bleach: Thousand-Year Blood War', () => {
    const verdict = request('bleach', 43078);
    kept(verdict, [
      '[CameEsp] Bleach - Sennen Kessen-hen - 01 [1080p][ESP-LAT-ENG][mkv].mkv',
      'Bleach.S17E01.1080p.BluRay.Dual-Audio.Opus.2.0.x264-LGH.mkv',
      'Bleach - Thousand-Year Blood War - 001 - The Blood Warfare.mkv',
      '[Anime Time] Bleach - Thousand-Year Blood War - 01.mkv',
      'Bleach- Thousand-Year Blood War (2022) S01E01 - The Blood Warfare (1080p BluRay x265 SAMPA).mkv',
    ]);
  });

  it('Demon Slayer: Entertainment District Arc', () => {
    const verdict = request('demonSlayer', 44081);
    kept(verdict, [
      'Demon.Slayer.Kimetsu.no.Yaiba.S03E01.1080p.BluRay.10-Bit.Dual-Audio.FLAC.2.0.x265-8RM.mkv',
      '[VCB-Studio] Kimetsu no Yaiba - Yuukaku-hen - 01 [BDRip 1080p x265 FLAC].mkv',
      '[Anime Time] Demon Slayer - Kimetsu no Yaiba Entertainment District Arc - 01.mkv',
      'Demon Slayer꞉ Entertainment District Arc - S03E01 - Sound Hashira Tengen Uzui.mkv',
    ]);
    dropped(verdict, [
      '[Anime Time] Demon Slayer - Kimetsu no Yaiba Swordsmith Village Arc - 01.mkv',
      '[DB]Kimetsu no Yaiba Mugen Ressha-hen_-_01_(Dual Audio_10bit_BD1080p_x265).mkv',
    ]);
  });

  it('Mob Psycho 100 III', () => {
    const verdict = request('mobPsycho', 45338);
    kept(verdict, [
      '[Fraud] Mob Psycho 100 III - 001 (BD 1080p HEVC).mkv',
      '[ToonsHub] Mob Psycho 100 - S03E01 (WEB 1920x1080 x264 AAC) [Multi-Subs].mkv',
      '[DB]Mob Psycho 100 III_-_01_(Dual Audio_10bit_BD1080p_x265).mkv',
    ]);
    dropped(verdict, [
      '[RWX] Mob Psycho 100 II - 01 [9cdd574a].mkv',
      'Mob.Psycho.100.II.E01.ANiME.1080p.HEVC.x265-MeGusta',
      'Mob Psycho 100 + SP [10bit BD 720p]',
    ]);
  });

  it('Kaguya-sama season 2', () => {
    const verdict = request('kaguya', 42632);
    kept(verdict, [
      '[LostYears] Kaguya-sama Love is War - S02E01 (WEB 1080p x264 10-bit AAC).mkv',
      '[DB]Kaguya-sama wa Kokurasetai Tensai-tachi no Renai Zunousen 2nd Season_-_01_(Dual Audio_10bit_BD1080p_x265).mkv',
      '[MTBB] Kaguya-sama ~Love is War~ S2 - 01 (BD 1080p).mkv',
    ]);
  });

  it('Konosuba 3', () => {
    const verdict = request('konosuba', 44911);
    kept(verdict, [
      '[Salieri] Konosuba S3 EP- 01 (1080P) (HDR).mkv',
      'KonoSuba.Gods.Blessing.On.This.Wonderful.World.S03E01.v2.1080p.BluRay.Dual-Audio.Opus.2.0.x265.mkv',
      '[EMBER] Kono Subarashii Sekai ni Shukufuku wo! S3 - 01.mkv',
    ]);
    dropped(verdict, [
      '[KH] KonoSuba 2 - 01 - Give Me Deliverance from this Judicial Injustice!.mkv',
    ]);
  });

  it('Attack on Titan: The Final Season Part 2', () => {
    const verdict = request('aot', 44240);
    kept(verdict, [
      '[Salieri] Attack On Titan Final Season Part 2 - 01 (1080p) (HDR) [Dual Audio].mkv',
      '[SOFCJ-Raws] Shingeki no Kyojin - The Final Season Part 2 - 01 (WEBRip 1920x1080 x264 AAC).mkv',
      'Attack.on.Titan.S04E17.1080p.BluRay.MULTi.AV1.OPUS.2.0-GapMoe.mkv',
      '[Anime Time] Attack on Titan - 76.mkv',
      'Shingeki no Kyojin - The Final Season - S04E17 - Judgment.mkv',
    ]);
    // one letter from `Part 2`: the other cours' and the special's batches
    dropped(verdict, [
      'Attack on Titan Final season part 1 Complete 1080p',
      '[Cheetah-Raws] Shingeki no Kyojin The Final Season Part 1 (NHK G 1280x720 x264 AAC)',
      '[Erai-raws] Shingeki no Kyojin - The Final Season Part 3 - SP2 [1080p][Multiple Subtitle].mkv',
    ]);
  });

  it('Re:Zero season 2 part 2', () => {
    const verdict = request('reZero', 43247);
    kept(verdict, [
      '[Erai-raws] Re.Zero kara Hajimeru Isekai Seikatsu 2nd Season Part 2 - 01 [1080p][0B3EA7E3].mkv',
      'Re.ZERO.Starting.Life.in.Another.World.S02E14.MULTi.1080p.CR.WEB.x264-TenmaLand.mkv',
      '[VCB-Studio] Re Zero kara Hajimeru Isekai Seikatsu 39 [BDRip 1080p x265 FLAC].mkv',
    ]);
  });

  it('Dr. Stone: New World Part 2', () => {
    const verdict = request('drStone', 47246);
    kept(verdict, [
      '[sam] Dr. STONE - New World - 12 [BD 1080p FLAC] [34C78169].mkv',
      '[EMBER] Dr. Stone S3 - 12.mkv',
      'Dr.STONE.S03E12.The.Kingdom.of.Sciences.Counterattack.1080p.CR.WEB-DL.AAC2.0.H.264-VARYG.mkv',
      '[Erai-raws] Dr Stone - New World Part 2 - 01 [1080p][HEVC][A3E31C3F].mkv',
    ]);
    dropped(verdict, [
      '[Erai-Raws] Dr Stone - Science Future Part 3 - 12 [1080P Cr Web-Dl Avc Aac][EngHardSub][505Eb78F].mkv',
    ]);
  });

  it('Mushoku Tensei II Part 2', () => {
    const verdict = request('mushoku', 47694);
    kept(verdict, [
      'Mushoku Tensei II - Episode 13 - My Dream Home 1080p BDRip x265 PCM 2.0 Kira [SEV].mkv',
      'Mushoku.Tensei.S02E13.1080p.BluRay.MULTi.Opus2.0.x265-Fuchs.mkv',
      '[MTBB] Mushoku Tensei S2 - 13 (BD 1080p) [A1B16CFA].mkv',
      'Mushoku_Tensei_II_Isekai_Ittara_Honki_Dasu_-_13.mkv',
    ]);
  });

  it('Spy x Family Part 2', () => {
    const verdict = request('spyFamily', 45619);
    kept(verdict, [
      '[Erai-raws] Spy x Family Cour 2 - 01 [1080p][Multiple Subtitle][82D7A1A9].mkv',
      'SPY.x.FAMILY.S01E13.PROJECT.APPLE.1080p.CR.WEB-DL.H.264.DualAudio.AAC2.0-FiBERHD.mkv',
      '[Anime Time] Spy x Family - 13.mkv',
    ]);
  });
});
