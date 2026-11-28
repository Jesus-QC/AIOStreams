/**
 * Subtitle segments in release names, such as `+Subt Castellano-Ingles`,
 * `[Subs: eng, spa]`, `English Subs`, `VOSE` or `Multi-Subs`. The language
 * words in them name subtitle tracks, not audio, so they are cut out before
 * the audio languages are read and returned separately.
 */

/** Words that name a language, in the languages release names are written in. */
const LANGUAGE_WORDS: Record<string, string> = {};
const addWords = (language: string, words: string[]) => {
  for (const word of words) LANGUAGE_WORDS[word] = language;
};
addWords('English', [
  'english',
  'eng',
  'en',
  'ingles',
  'inglés',
  'anglais',
  'englisch',
  'inglese',
  'ing',
]);
addWords('Spanish', [
  'spanish',
  'spa',
  'esp',
  'es',
  'castellano',
  'cast',
  'espanol',
  'español',
  'espagnol',
  'spanisch',
  'spagnolo',
]);
addWords('Latino', ['latino', 'lat', 'latam', 'spa-la', 'es-la', 'es-419']);
addWords('Japanese', [
  'japanese',
  'jpn',
  'jap',
  'ja',
  'jp',
  'japones',
  'japonés',
  'japonais',
  'japanisch',
  'giapponese',
]);
addWords('French', [
  'french',
  'fre',
  'fra',
  'fr',
  'frances',
  'francés',
  'francais',
  'français',
  'franzosisch',
  'französisch',
  'francese',
]);
addWords('German', [
  'german',
  'ger',
  'deu',
  'de',
  'aleman',
  'alemán',
  'allemand',
  'deutsch',
  'tedesco',
]);
addWords('Italian', [
  'italian',
  'ita',
  'it',
  'italiano',
  'italien',
  'italienisch',
]);
addWords('Portuguese', [
  'portuguese',
  'por',
  'pt',
  'portugues',
  'portugués',
  'português',
]);
addWords('Portuguese (Brazil)', ['ptbr', 'pt-br', 'por-br', 'brazilian']);
addWords('Russian', ['russian', 'rus', 'ru', 'ruso']);
addWords('Chinese', ['chinese', 'chi', 'zho', 'zh', 'chino', 'chs', 'cht']);
addWords('Korean', ['korean', 'kor', 'ko', 'coreano']);
addWords('Arabic', ['arabic', 'ara', 'ar', 'arabe', 'árabe']);
addWords('Dutch', ['dutch', 'dut', 'nld', 'nl']);
addWords('Polish', ['polish', 'pol', 'pl']);
addWords('Turkish', ['turkish', 'tur', 'tr']);
addWords('Swedish', ['swedish', 'swe', 'sv']);
addWords('Danish', ['danish', 'dan']);
addWords('Norwegian', ['norwegian', 'nor']);
addWords('Finnish', ['finnish', 'fin']);
addWords('Greek', ['greek', 'ell', 'gre']);
addWords('Hebrew', ['hebrew', 'heb']);
addWords('Hindi', ['hindi', 'hin']);
addWords('Thai', ['thai', 'tha']);
addWords('Vietnamese', ['vietnamese', 'vie']);
addWords('Indonesian', ['indonesian']);
addWords('Ukrainian', ['ukrainian', 'ukr']);
addWords('Czech', ['czech', 'cze', 'ces']);
addWords('Hungarian', ['hungarian', 'hun']);
addWords('Romanian', ['romanian', 'rum', 'ron']);

/** Words a subtitle list carries besides languages, which do not end it. */
const FILLER_WORDS = new Set([
  'forced',
  'forzados',
  'forzado',
  'full',
  'completos',
  'completo',
  'sdh',
  'cc',
  'hi',
  'y',
  'and',
  'e',
  'et',
  'und',
  'subs',
  'sub',
]);

/**
 * Subtitle markers. `vose`/`vostfr` also name the subtitle language; the
 * others say only that subtitles follow (or precede).
 */
const MARKER =
  /^(?:(?:hard|soft)?subs?|subt|subtitles?|subtitled|subbed|subtitulos?|subtítulos?|subtitulad[oa]s?|subtitulos|legendas?|legendado|sottotitoli|sottotitolato|untertitel|ondertiteld|napisy|vos|vost|vose|vostfr|vosi)$/i;
const MARKER_LANGUAGE: Record<string, string> = {
  vose: 'Spanish',
  vostfr: 'French',
  vosi: 'English',
};
/** A language word glued to a marker: `EngSub`, `ESPsubs`. */
const GLUED = /^([a-z]+?)(?:hard|soft)?subs?$/i;
/** Words that are a multi-language marker in front of `subs`. */
const MULTI = /^multi(?:ple)?$/i;

/** Tokens with the separators kept, so spans map back onto the name. */
interface Token {
  text: string;
  start: number;
  end: number;
}

function tokenise(name: string): Token[] {
  const tokens: Token[] = [];
  const re = /[\p{L}\p{N}]+(?:-(?:br|la|419)\b)?/giu;
  let match: RegExpExecArray | null;
  while ((match = re.exec(name))) {
    tokens.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

const languageOf = (text: string): string | undefined =>
  LANGUAGE_WORDS[text.toLowerCase()];

export interface SubtitleSplit {
  /** The name with its subtitle segments blanked out. */
  audioName: string;
  /** Languages the subtitle segments name. */
  subtitles: string[];
}

/**
 * Split a release name into the part that describes audio and the languages
 * its subtitle segments name. A language word only counts as a subtitle when
 * it hangs off a marker: the list right after it (`Subt Castellano-Ingles`,
 * `Subs: eng, spa`), or, when nothing follows, the one word before it
 * (`English Subs`, `ENG-SUB`).
 */
export function splitSubtitleLanguages(name: string): SubtitleSplit {
  const tokens = tokenise(name);
  const subtitles = new Set<string>();
  const spans: [number, number][] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const text = token.text.toLowerCase();

    const glued = GLUED.exec(text);
    if (glued && !MARKER.test(text) && languageOf(glued[1])) {
      subtitles.add(languageOf(glued[1])!);
      spans.push([token.start, token.end]);
      continue;
    }
    if (!MARKER.test(text)) continue;

    let spanStart = token.start;
    let spanEnd = token.end;
    const markerLanguage = MARKER_LANGUAGE[text];
    if (markerLanguage) subtitles.add(markerLanguage);

    // the list that follows the marker
    let found = false;
    let j = i + 1;
    for (; j < tokens.length; j++) {
      const next = tokens[j].text.toLowerCase();
      const language = languageOf(next);
      if (language) {
        subtitles.add(language);
        found = true;
        spanEnd = tokens[j].end;
      } else if (FILLER_WORDS.has(next) && found) {
        spanEnd = tokens[j].end;
      } else {
        break;
      }
    }

    // `English Subs`: the word before, when no list follows
    const previous = tokens[i - 1];
    if (previous && !found && !markerLanguage) {
      const language = languageOf(previous.text);
      const gap = name.slice(previous.end, token.start);
      if (language && /^[\s._\-+]?$/.test(gap)) {
        subtitles.add(language);
        spanStart = previous.start;
      }
    }
    // `Multi-Subs`, `Multiple Subtitle`: not a multi-audio tag
    if (
      previous &&
      MULTI.test(previous.text) &&
      /^[\s._\-+]?$/.test(name.slice(previous.end, token.start))
    ) {
      spanStart = previous.start;
    }

    spans.push([spanStart, spanEnd]);
    i = Math.max(i, j - 1);
  }

  if (!spans.length) return { audioName: name, subtitles: [] };

  let audioName = '';
  let cursor = 0;
  for (const [start, end] of spans) {
    audioName += name.slice(cursor, start) + ' '.repeat(end - start);
    cursor = end;
  }
  audioName += name.slice(cursor);
  return { audioName, subtitles: [...subtitles] };
}
