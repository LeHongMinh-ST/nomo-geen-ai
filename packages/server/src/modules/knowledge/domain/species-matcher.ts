import { normalizeText } from '../../../shared/text/text.util.js';

export interface SpeciesNames {
  name: string;
  aliases: string[];
  isGeneric: boolean;
  domain?: string;
}

export interface SpeciesMatch<T> {
  species: T;
  alias: string;
  /** Typed without diacritics or with other ones; may be another word. */
  uncertain: boolean;
}

/**
 * Bare group words ("tôm", "rau cải") name several species. They only widen a
 * search to the group and never select one species.
 */
const GROUP_WORDS =
  /(?<= )(?:cải(?! (?:tạo|thiện|tiến) )|tôm|cá(?! (?:nhân|thể) )|ong|dưa|khoai|chim|cua)(?= )/gu;

/** Words around "bị"/"trên" that do not name a particular crop or animal. */
const NEUTRAL_WORDS = new Set(
  (
    'cây con rau lá thân rễ gốc hoa quả trái củ cành ngọn vườn ruộng luống ' +
    'chuồng ao đàn bầy nhà tôi mình em nó này đó kia nuôi trồng đang đã lại ' +
    'có hay thường mới vừa sẽ khi nếu và thì là phải xử các những một toàn'
  ).split(' '),
);

/**
 * The question names a host we have no species for ("cà phê bị gỉ sắt").
 * ponytail: looks only at the word next to "bị"/"trên"; other phrasings rely on
 * the answer prompt until such crops are added to the catalog.
 */
export function namesUnknownHost(text: string): boolean {
  const sentence = wordsOf(text).join(' ');
  const hosts = [
    ...sentence.matchAll(/(\S+) (?:bị|mắc|nhiễm)(?= |$)/gu),
    ...sentence.matchAll(/(?:^| )(?:trên|ở)(?: cây| con)? (\S+)/gu),
  ].map((match) => match[1] ?? '');
  return hosts.some((word) => !NEUTRAL_WORDS.has(word));
}

/** One-syllable names that stay unambiguous when typed without diacritics. */
const CLEAR_ASCII_NAMES = new Set([
  'ga',
  'vit',
  'lua',
  'xoai',
  'chuoi',
  'chanh',
  'ech',
]);

function wordsOf(value: string): string[] {
  return value
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function phraseStarts(words: string[], phrase: string[]): number[] {
  if (phrase.length === 0) return [];
  return words.flatMap((_, start) =>
    phrase.every((word, offset) => words[start + offset] === word)
      ? [start]
      : [],
  );
}

function hasDiacritics(words: string[]): boolean {
  return words.some((word) => normalizeText(word) !== word);
}

export interface SpeciesMentionAnalysis<T extends SpeciesNames> {
  matches: SpeciesMatch<T>[];
  group: T[];
  unknownSpecies: boolean;
}

/** One call for reference-catalog species resolution and clarification scope. */
export function analyzeSpeciesMentions<T extends SpeciesNames>(
  text: string,
  catalog: T[],
): SpeciesMentionAnalysis<T> {
  const matches = matchSpecies(text, catalog);
  const group = speciesInMentionedGroups(text, catalog);
  return {
    matches,
    group,
    unknownSpecies:
      matches.length === 0 && group.length === 0 && namesUnknownHost(text),
  };
}

/**
 * Whole-word phrase check. Diacritics must agree unless the text has none, so
 * "bị đạo ôn" is never read as "bí đao".
 */
export function mentionsPhrase(text: string, phrase: string): boolean {
  const words = wordsOf(text);
  const target = wordsOf(phrase);
  return (
    phraseStarts(
      words,
      hasDiacritics(words) ? target : target.map(normalizeText),
    ).length > 0
  );
}

/** Like `mentionsPhrase`, but the words may be apart and in any order. */
export function mentionsEveryWord(text: string, phrase: string): boolean {
  const words = wordsOf(text);
  const accented = hasDiacritics(words);
  return wordsOf(phrase).every((word) =>
    words.includes(accented ? word : normalizeText(word)),
  );
}

/**
 * Species named in free text. Overlapping names keep the longest one ("gà tây"
 * over "gà"); separate names are all returned so callers can see ambiguity.
 * Uncertain matches are returned only when there is no certain one.
 */
export function matchSpecies<T extends SpeciesNames>(
  text: string,
  catalog: T[],
): SpeciesMatch<T>[] {
  const words = wordsOf(text);
  const accented = hasDiacritics(words);
  // "bi dao on" is the rice disease and "kiem tra" is "to check".
  const plain = words
    .map(normalizeText)
    .join(' ')
    .replace(/\bbi dao on\b/g, 'bi _ on')
    .replace(/\bkiem tra\b/g, 'kiem _')
    .split(' ');
  const found: Array<
    SpeciesMatch<T> & { start: number; end: number; length: number }
  > = [];

  for (const species of catalog) {
    for (const alias of [species.name, ...species.aliases]) {
      const exact = wordsOf(alias);
      const folded = exact.map(normalizeText);
      const single = exact.length === 1;
      const add = (start: number, uncertain: boolean) => {
        // "bón phân bò" talks about manure, not about the household's cattle.
        const manure =
          species.domain === 'LIVESTOCK' && plain[start - 1] === 'phan';
        found.push({
          species,
          alias,
          uncertain: uncertain || manure,
          start,
          end: start + exact.length,
          length: folded.join(' ').length,
        });
      };
      if (accented) {
        const exactStarts = phraseStarts(words, exact);
        for (const start of exactStarts) add(start, false);
        if (single) continue;
        for (const start of phraseStarts(plain, folded)) {
          if (exactStarts.includes(start)) continue;
          const typedPlain = !hasDiacritics(
            words.slice(start, start + exact.length),
          );
          add(start, !typedPlain);
        }
      } else {
        for (const start of phraseStarts(plain, folded)) {
          add(start, single && !CLEAR_ASCII_NAMES.has(folded[0] ?? ''));
        }
      }
    }
  }

  const certain = found.filter((match) => !match.uncertain);
  const candidates = certain.length > 0 ? certain : found;
  candidates.sort(
    (left, right) =>
      right.length - left.length ||
      Number(left.species.isGeneric) - Number(right.species.isGeneric) ||
      right.start - left.start,
  );
  const kept: typeof candidates = [];
  for (const match of candidates) {
    const overlaps = kept.some(
      (other) =>
        match.start < other.end &&
        other.start < match.end &&
        (match.start !== other.start || match.end !== other.end),
    );
    const known = kept.some((other) => other.species === match.species);
    if (!overlaps && !known) kept.push(match);
  }
  return kept.map(({ species, alias, uncertain }) => ({
    species,
    alias,
    uncertain,
  }));
}

/** Species belonging to the bare group words used in the text. */
export function speciesInMentionedGroups<T extends SpeciesNames>(
  text: string,
  catalog: T[],
): T[] {
  const groups = new Set(` ${wordsOf(text).join(' ')} `.match(GROUP_WORDS));
  if (groups.size === 0) return [];
  return catalog.filter(
    (species) =>
      !species.isGeneric &&
      [species.name, ...species.aliases].some((name) =>
        groups.has(wordsOf(name)[0] ?? ''),
      ),
  );
}
