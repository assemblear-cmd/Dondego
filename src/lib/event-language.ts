// Which listings are in English: a talk given in it, a film heard in it, a
// stand-up set told in it.
//
// The question is whether someone with no Spanish could follow the event, so
// the bar is evidence, not a foreign name. A band called The Human League and
// a tour called "The Last King" say nothing about the language of the evening,
// and a play in Spanish with English surtitles is still a play in Spanish.
//
// Read in order of how directly each one answers, and the first that does wins:
//
//   1. the language the source states ("Idioma: inglés"), which also settles a
//      no: "Idioma: Español" outranks everything below it;
//   2. a listing that says so in words ("charla en inglés", "English talk");
//   3. a film made in English and not dubbed;
//   4. a listing written in English. Nobody in Santiago advertises an evening
//      in English to an audience that would not understand it.

export type LanguageSignals = {
  title?: string | null;
  description?: string | null;
  /** Whether the listing is filed under `cine`: only a film can be dubbed. */
  film?: boolean;
};

/**
 * "Idioma: inglés", "Idioma.Texto hablado en…", "Idioma/s hablado/s: …".
 *
 * No word boundary in front, here or in FILM_COUNTRY: film archives' credits
 * arrive with their labels run together ("ColorIdioma/s hablado/s: Español").
 * The capital is what tells the label from the word at the end of a sentence.
 */
const STATED_LANGUAGE =
  /(?:Idioma|IDIOMA)(?:\/?[sS])?(?:\s+(?:original|hablado(?:\/?s)?))?\s*[:.]\s*([^\n]{2,80})/;

/**
 * The first language named is the one the event is in; the rest are what else
 * is heard in it. "Polaco, inglés" is a play in Polish.
 */
const ENGLISH_FIRST = /^(?:ingl[eé]s|english)(?![a-záéíóúñ])/i;

/** true or false when the source states the language, null when it does not. */
function statedInEnglish(text: string): boolean | null {
  const stated = text.match(STATED_LANGUAGE)?.[1].trim();
  return stated ? ENGLISH_FIRST.test(stated) : null;
}

const IN_ENGLISH = /\b(?:en\s+ingl[eé]s|in\s+english)(?![a-záéíóúñ])/gi;

/**
 * What can be in English without the event being so: its subtitles, a few of
 * its lines, the songs in it, the name it travels under.
 */
const ONLY_A_PART =
  /(?:sub|sobre)t[ií]tul|surtitle|subtitle|traducci|translat|\btextos?\b|\bfrases?\b|\bpalabras?\b|\bcanciones\b|\btemas\b|\bcantad|\bt[ií]tulo|\bmaterial/i;

/** How far back from "en inglés" the thing it describes is looked for. */
const CONTEXT_CHARS = 45;

/** "English talk", "English-speaking", "English Stand Up Comedy". */
const ENGLISH_EVENT =
  /\benglish[\s-]+(?:speaking|friendly|talks?|clubs?|conversations?|sessions?|tours?|shows?|comedy|stand[\s-]?up|open\s+mic|improv|theat(?:re|er)|version)\b/i;

function saysInEnglish(text: string): boolean {
  if (ENGLISH_EVENT.test(text)) return true;
  return [...text.matchAll(IN_ENGLISH)].some(
    ({ index }) => !ONLY_A_PART.test(text.slice(Math.max(0, index - CONTEXT_CHARS), index))
  );
}

/**
 * Where a film was made, off its credits ("País: Reino Unido") or the line an
 * arthouse prints under the title: "(James Gray / 2026 / Estados Unidos / 115′)".
 */
const FILM_COUNTRY =
  /pa[ií]s(?:\/es|es)?(?:\s+de\s+producci[oó]n)?\s*:\s*([^\n]{3,40})|\/\s*(?:19|20)\d{2}\s*\/\s*([^/\n]{3,40})\//i;

/** The first country of a co-production is the one whose language it is in. */
const ENGLISH_SPEAKING_COUNTRY =
  /^(?:estados\s+unidos|ee\.?\s?uu|usa\b|reino\s+unido|inglaterra|escocia|irlanda|australia|nueva\s+zeland)/i;

const ORIGINAL_TITLE = /t[ií]tulo\s+original\s*:\s*([^\n]{2,80})/i;

/**
 * Everyday English that film titles are made of and no Spanish, French or
 * Italian one contains. Asked only of a film whose credits leave the country
 * out, and only when it is also shown with subtitles.
 */
const ENGLISH_TITLE_WORD =
  /\b(?:the|of|and|with|my|your|you|part|two|three|seven|eight|nine|ten|day|days|night|man|men|woman|girl|boy|love|life|world|house|home|war|king|queen|black|white|dead|death|last|first|new|old|good|bad|big|little|wild|dark|horse|fire|water|street|road)\b/i;

// The screenings themselves are marked "20hrs SUB" and "17,15 DOB", so those
// two are read in capitals only: "Festival SUB-25" is an age, not a version.
const SUBTITLED = /\bSUB\b(?!-)|\bVOSE?\b|[Ss]ubtitulad|[Vv]ersi[oó]n original/;
const DUBBED = /\bDOB\b|[Dd]oblad[ao]|DOBLAD[AO]/;
const ANIMATED = /animaci[oó]n|animad[ao]/i;

function filmInEnglish(description: string): boolean {
  const subtitled = SUBTITLED.test(description);
  // A cinema that shows it both ways lists both. One that says only "doblada"
  // has said the English is gone.
  if (!subtitled && DUBBED.test(description)) return false;

  const country = description.match(FILM_COUNTRY);
  if (country) {
    if (!ENGLISH_SPEAKING_COUNTRY.test((country[1] ?? country[2]).trim())) return false;
    // Film archives and arthouses show the original and say so when they do
    // not. Cartoons are the exception: they are dubbed as a matter of course.
    return subtitled || !ANIMATED.test(description);
  }

  const title = description.match(ORIGINAL_TITLE)?.[1];
  return subtitled && !!title && ENGLISH_TITLE_WORD.test(title);
}

// Function words, because a listing in any language is full of English names
// but only one written in English is held together by these. None of them is
// also a Spanish word.
const ENGLISH_WORDS = new Set(
  (
    'the and of with for to is are will be you your we our this that it from an on in at by or ' +
    'about how what who where when their its can not all have join'
  ).split(' ')
);

/**
 * The ones a sentence needs and a line-up does not. "Bragolin and Carrellee at
 * The Clinic" is how Songkick writes every concert in the city.
 */
const SENTENCE_WORDS = new Set(
  'for to is are will be you your we our this that it from an by about how what who can join'.split(
    ' '
  )
);

const SPANISH_WORDS = new Set(
  'de la el en que y los las un una con por para del se su sus al es más lo como este esta'.split(
    ' '
  )
);

const MIN_ENGLISH_WORDS = 3;

function writtenInEnglish(text: string): boolean {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const english = words.filter((word) => ENGLISH_WORDS.has(word));
  const spanish = words.filter((word) => SPANISH_WORDS.has(word));

  return (
    new Set(english).size >= MIN_ENGLISH_WORDS &&
    english.some((word) => SENTENCE_WORDS.has(word)) &&
    // A bilingual notice is written for both; it does not promise the event is
    // in one of them.
    english.length > spanish.length * 2
  );
}

/** Whether the event itself is in English, as far as its listing says. */
export function isInEnglish({ title, description, film = false }: LanguageSignals): boolean {
  const body = description ?? '';

  const stated = statedInEnglish(body);
  if (stated !== null) return stated;

  if (saysInEnglish(title ?? '') || saysInEnglish(body)) return true;
  if (film) return filmInEnglish(body);
  return writtenInEnglish(body);
}
