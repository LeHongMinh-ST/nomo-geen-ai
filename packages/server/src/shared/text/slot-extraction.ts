import { readFileSync } from 'node:fs';
import {
  HOUSEHOLD_GOAL_CODES,
  SENSITIVE_GROUP_CODES,
} from '../household/household-profile.js';
import {
  addDaysToDateString,
  isValidDateString,
  toVietnamDateString,
} from '../time/vietnam-time.js';
import {
  normalizeText,
  parseVietnameseNumber,
  VI_NUMBER_TOKEN_SOURCE,
} from './text.util.js';

interface ExtractedSlotSet {
  slots: Record<string, unknown>;
  quotes: Record<string, string>;
}

export interface ExtractedProductionUnit extends ExtractedSlotSet {
  rawQuote: string;
}

interface AlignedText {
  normalized: string;
  raw(start: number, end: number): string;
  execRaw(
    pattern: RegExp,
    group?: number,
  ): { value: string; quote: string } | null;
}

interface AdminSeedProvince {
  code: string;
  name: string;
  wards: Array<{ code: string; name: string }>;
}

interface LocationAliasEntry {
  kind: 'province' | 'commune';
  code: string;
  parentCode?: string;
  tokens: string[];
}

const LOCATION_UNIT_PREFIX =
  /^(?:thanh pho|tinh|phuong|xa|thi tran|dac khu)\s+/;
const LOCATION_CUE =
  /(?:^|\s)(?:dang\s+o|song\s+tai|chuyen\s+ve|dia\s+chi|o|tai|ve|den)(?=\s|$)/;
const WORD_TOKEN = /[a-z0-9]+/g;
const ADMIN_PREFIXES: Array<{
  words: string[];
  display: string[];
  kind: 'province' | 'commune';
}> = [
  { words: ['thanh', 'pho'], display: ['thành', 'phố'], kind: 'province' },
  { words: ['thi', 'tran'], display: ['thị', 'trấn'], kind: 'commune' },
  { words: ['dac', 'khu'], display: ['đặc', 'khu'], kind: 'commune' },
  { words: ['tinh'], display: ['tỉnh'], kind: 'province' },
  { words: ['quan'], display: ['quận'], kind: 'commune' },
  { words: ['huyen'], display: ['huyện'], kind: 'commune' },
  { words: ['phuong'], display: ['phường'], kind: 'commune' },
  { words: ['xa'], display: ['xã'], kind: 'commune' },
];
const LOCATION_CONJUNCTIONS: Record<string, true> = {
  va: true,
  voi: true,
};
const SEGMENT_SEPARATOR =
  /[,;.!?]|\b(?:nhung|ma)\b|\bchi\s+(?:muon|co|can|thich)\b/g;
const NEGATION_CUE = /\b(?:khong|chua|chang|dung)\b/;
const NON_NEGATING_KHONG_CHI = /\bkhong\s+chi\b/g;
const GENERIC_SPECIES: Record<string, true> = {
  rau: true,
  'rau cai': true,
  'rau xanh': true,
  cay: true,
  'cay trong': true,
  'cay an qua': true,
  'cay an trai': true,
  hoa: true,
  co: true,
  'rau mau': true,
  con: true,
  'con vat': true,
  'vat nuoi': true,
  'thuy san': true,
  'gia suc': true,
  'gia cam': true,
  'dong vat': true,
  'loai cay': true,
  'loai con': true,
  gi: true,
  nao: true,
  vuon: true,
  nha: true,
  khu: true,
  ao: true,
  chuong: true,
  dat: true,
};
const PLANTING_NEXT_NON_SPECIES: Record<string, true> = {
  vuon: true,
  nha: true,
  khu: true,
  ao: true,
  chuong: true,
  be: true,
  ho: true,
  thung: true,
  khay: true,
  chau: true,
  vong: true,
  thoi: true,
  tuan: true,
  thang: true,
  nam: true,
  khi: true,
  hom: true,
  mang: true,
  song: true,
  lo: true,
  pham: true,
  so: true,
  dat: true,
  trong: true,
  thanh: true,
  tinh: true,
  quan: true,
  huyen: true,
  phuong: true,
  xa: true,
  ngoai: true,
  tren: true,
  duoi: true,
  canh: true,
  giua: true,
  long: true,
  vung: true,
  mien: true,
};
const SPECIES_BOUNDARY =
  /\b(?:dien tich|quy mo|so luong|nha toi|nha minh|gia dinh|hom nay|hom qua|tu luc|bat dau|xuong ao|trong chuong|thang tuoi|ngay tuoi|nam tuoi|chieu dai|dai|rong|sao|cong|mau|ha|hecta|met vuong|o|tai|ve|den|va|voi|xuong|trong|nuoi|tha|gieo)\b|[,.;:!?]|(?:\s|^)\d/;

type VnAreaRegion = 'BAC' | 'TRUNG' | 'NAM';

const AREA_UNIT_PATTERN = 'met vuong|m2|m²|hec ta|hecta|ha|sao|cong|mau';
const AREA_FACTORS: Record<
  VnAreaRegion,
  Record<'sao' | 'cong' | 'mau', number>
> = {
  BAC: { sao: 360, cong: 360, mau: 3600 },
  TRUNG: { sao: 500, cong: 500, mau: 5000 },
  NAM: { sao: 1000, cong: 1000, mau: 10000 },
};
const DEFAULT_AREA_FACTORS: Record<'sao' | 'cong' | 'mau', number> = {
  sao: 360,
  cong: 1000,
  mau: 3600,
};
const PROVINCE_AREA_REGIONS: Record<string, VnAreaRegion> = {
  'ha noi': 'BAC',
  'cao bang': 'BAC',
  'tuyen quang': 'BAC',
  'dien bien': 'BAC',
  'lai chau': 'BAC',
  'son la': 'BAC',
  'lao cai': 'BAC',
  'thai nguyen': 'BAC',
  'lang son': 'BAC',
  'quang ninh': 'BAC',
  'bac ninh': 'BAC',
  'phu tho': 'BAC',
  'hai phong': 'BAC',
  'hung yen': 'BAC',
  'ninh binh': 'BAC',
  'thanh hoa': 'TRUNG',
  'nghe an': 'TRUNG',
  'ha tinh': 'TRUNG',
  'quang tri': 'TRUNG',
  hue: 'TRUNG',
  'da nang': 'TRUNG',
  'quang ngai': 'TRUNG',
  'gia lai': 'TRUNG',
  'khanh hoa': 'TRUNG',
  'dak lak': 'TRUNG',
  'lam dong': 'TRUNG',
  'dong nai': 'NAM',
  'ho chi minh': 'NAM',
  'tay ninh': 'NAM',
  'dong thap': 'NAM',
  'vinh long': 'NAM',
  'an giang': 'NAM',
  'can tho': 'NAM',
  'ca mau': 'NAM',
};

function areaRegionFromText(text: string): VnAreaRegion | null {
  const normalized = normalizeText(text);
  if (/\b(?:mien nam|nam bo|dong bang song cuu long)\b/.test(normalized)) {
    return 'NAM';
  }
  if (/\b(?:mien trung|trung bo|tay nguyen)\b/.test(normalized)) {
    return 'TRUNG';
  }
  if (/\b(?:mien bac|bac bo|dong bang song hong)\b/.test(normalized)) {
    return 'BAC';
  }
  for (const [province, region] of Object.entries(PROVINCE_AREA_REGIONS)) {
    if (new RegExp(`\\b${province}\\b`).test(normalized)) return region;
  }
  return null;
}

function normalizeAreaUnit(unit: string): string {
  const normalized = normalizeText(unit);
  if (
    normalized === 'm2' ||
    normalized === 'm²' ||
    normalized === 'met vuong'
  ) {
    return 'm2';
  }
  if (
    normalized === 'ha' ||
    normalized === 'hecta' ||
    normalized === 'hec ta'
  ) {
    return 'ha';
  }
  return normalized;
}
const AGE_PATTERNS: Array<{
  key: 'ageDays' | 'ageMonths';
  pattern: RegExp;
  factor: number;
}> = [
  { key: 'ageDays', pattern: /\b(\d+)\s*ngay\s*tuoi\b/, factor: 1 },
  { key: 'ageMonths', pattern: /\b(\d+)\s*thang\s*tuoi\b/, factor: 1 },
  { key: 'ageMonths', pattern: /\b(\d+)\s*nam\s*tuoi\b/, factor: 12 },
];
const AQUA_WORDS: Record<string, true> = {
  ca: true,
  tom: true,
  cua: true,
  oc: true,
  ech: true,
  luon: true,
  ngao: true,
  so: true,
  hai: true,
};
const LIVESTOCK_WORDS: Record<string, true> = {
  ga: true,
  vit: true,
  lon: true,
  heo: true,
  bo: true,
  trau: true,
  de: true,
  tho: true,
  cho: true,
  meo: true,
  chim: true,
  ngong: true,
  ngan: true,
  cuu: true,
  ngua: true,
  ong: true,
  tam: true,
};
const SITE_TYPE_CUES: Array<[RegExp, string]> = [
  [/\bnha mang\b/, 'NHA_MANG'],
  [/\bchuong\b/, 'CHUONG'],
  [/(?<!\b(?:so|san|chat) )\bluong\b/, 'LUONG'],
  [/\bchau\b/, 'CHAU'],
  [/(?<!\bthoi )\bgian\b/, 'GIAN'],
  [/\bruong\b/, 'RUONG'],
  [/\bao\b/, 'AO'],
];

/** Loại khu vực người dùng nói thẳng trong câu ("1 luống", "2 chậu"). */
export function siteTypeFromText(text: string): string | undefined {
  const normalized = normalizeText(text);
  return SITE_TYPE_CUES.find(([pattern]) => pattern.test(normalized))?.[1];
}

function alignText(text: string): AlignedText {
  let normalized = '';
  const origins: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const mapped = (text[index] ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
    for (const char of mapped) {
      normalized += char;
      origins.push(index);
    }
  }
  const raw = (start: number, end: number): string => {
    if (start >= end || start < 0 || end > origins.length) return '';
    const from = origins[start] ?? 0;
    const to = (origins[end - 1] ?? from) + 1;
    return text.slice(from, to).trim();
  };
  const execRaw = (
    pattern: RegExp,
    group = 0,
  ): { value: string; quote: string } | null => {
    const flags = pattern.flags.includes('d')
      ? pattern.flags
      : `${pattern.flags}d`;
    const scan = new RegExp(pattern.source, flags);
    const match = scan.exec(normalized);
    if (!match) return null;
    const span = match.indices?.[group];
    const value = match[group];
    if (!span || value === undefined) return null;
    return { value, quote: raw(span[0], span[1]) };
  };
  return { normalized, raw, execRaw };
}

function normalizedNameAliases(name: string): string[][] {
  const normalized = normalizeText(name).match(WORD_TOKEN)?.join(' ') ?? '';
  const stripped = normalized.replace(LOCATION_UNIT_PREFIX, '');
  const variants = [normalized, stripped].filter(Boolean);
  return [...new Set(variants)].map(
    (variant) => variant.match(WORD_TOKEN) ?? [],
  );
}

interface LocationAliasIndex {
  byFirst: Map<string, LocationAliasEntry[]>;
}

interface LocationToken {
  norm: string;
  start: number;
  end: number;
}

interface LocationAliasMatch {
  kind: LocationAliasEntry['kind'];
  entry: LocationAliasEntry;
}

interface LocationMention {
  aliases: LocationAliasMatch[];
  quote: string;
  hint?: LocationAliasEntry['kind'];
  nextIndex: number;
}

interface LocationSlotPick {
  entry: LocationAliasEntry;
  quote: string;
}

let cachedLocationAliases: LocationAliasIndex | null = null;

function locationAliasIndex(): LocationAliasIndex {
  if (cachedLocationAliases) return cachedLocationAliases;
  const provinces = JSON.parse(
    readFileSync(
      new URL('../../../prisma/seed-data/vn-admin-units.json', import.meta.url),
      'utf8',
    ),
  ) as AdminSeedProvince[];
  const byFirst = new Map<string, LocationAliasEntry[]>();
  const add = (entry: LocationAliasEntry): void => {
    const first = entry.tokens[0];
    if (!first) return;
    const list = byFirst.get(first) ?? [];
    list.push(entry);
    byFirst.set(first, list);
  };
  for (const province of provinces) {
    for (const tokens of normalizedNameAliases(province.name)) {
      add({ kind: 'province', code: province.code, tokens });
    }
    for (const ward of province.wards) {
      for (const tokens of normalizedNameAliases(ward.name)) {
        add({
          kind: 'commune',
          code: ward.code,
          parentCode: province.code,
          tokens,
        });
      }
    }
  }
  cachedLocationAliases = { byFirst };
  return cachedLocationAliases;
}

function hasOnlyWhitespaceBetween(
  aligned: AlignedText,
  tokens: LocationToken[],
  start: number,
  end: number,
): boolean {
  for (let index = start; index < end; index += 1) {
    const previous = tokens[index];
    const next = tokens[index + 1];
    if (!previous || !next) return false;
    if (!/^[\s-]+$/.test(aligned.normalized.slice(previous.end, next.start))) {
      return false;
    }
  }
  return true;
}

function matchesAdminPrefixWord(
  aligned: AlignedText,
  token: LocationToken,
  expectedNormalized: string,
  expectedDisplay: string,
): boolean {
  if (token.norm !== expectedNormalized) return false;
  const raw = aligned
    .raw(token.start, token.end)
    .normalize('NFC')
    .toLowerCase();
  const hasDiacritics = raw !== expectedNormalized;
  return !hasDiacritics || raw === expectedDisplay;
}

function adminPrefixAt(
  aligned: AlignedText,
  tokens: LocationToken[],
  index: number,
): { length: number; kind: LocationAliasEntry['kind'] } | null {
  for (const prefix of ADMIN_PREFIXES) {
    if (index + prefix.words.length > tokens.length) continue;
    if (
      !hasOnlyWhitespaceBetween(
        aligned,
        tokens,
        index,
        index + prefix.words.length - 1,
      )
    ) {
      continue;
    }
    const matched = prefix.words.every((word, offset) => {
      const token = tokens[index + offset];
      const display = prefix.display[offset] ?? word;
      return token
        ? matchesAdminPrefixWord(aligned, token, word, display)
        : false;
    });
    if (matched) return { length: prefix.words.length, kind: prefix.kind };
  }
  return null;
}

function aliasesAt(
  aligned: AlignedText,
  tokens: LocationToken[],
  index: number,
): { aliases: LocationAliasEntry[]; length: number; quote: string } | null {
  const first = tokens[index];
  if (!first) return null;
  const { byFirst } = locationAliasIndex();
  let bestLength = 0;
  let entries: LocationAliasEntry[] = [];
  for (const entry of byFirst.get(first.norm) ?? []) {
    const length = entry.tokens.length;
    if (index + length > tokens.length) continue;
    if (!hasOnlyWhitespaceBetween(aligned, tokens, index, index + length - 1)) {
      continue;
    }
    const matched = entry.tokens.every(
      (part, offset) => tokens[index + offset]?.norm === part,
    );
    if (!matched) continue;
    if (length > bestLength) {
      bestLength = length;
      entries = [entry];
    } else if (length === bestLength) {
      entries.push(entry);
    }
  }
  if (entries.length === 0) return null;
  const last = tokens[index + bestLength - 1];
  if (!last) return null;
  return {
    aliases: entries,
    length: bestLength,
    quote: aligned.raw(first.start, last.end),
  };
}

function locationMentionAt(
  aligned: AlignedText,
  tokens: LocationToken[],
  index: number,
): LocationMention | null {
  const prefix = adminPrefixAt(aligned, tokens, index);
  if (prefix) {
    const aliasIndex = index + prefix.length;
    const prefixed = aliasesAt(aligned, tokens, aliasIndex);
    if (
      prefixed &&
      (aliasIndex === index ||
        hasOnlyWhitespaceBetween(aligned, tokens, aliasIndex - 1, aliasIndex))
    ) {
      return {
        aliases: prefixed.aliases.map((entry) => ({
          kind: entry.kind,
          entry,
        })),
        quote: prefixed.quote,
        hint: prefix.kind,
        nextIndex: aliasIndex + prefixed.length,
      };
    }
  }
  const direct = aliasesAt(aligned, tokens, index);
  if (!direct) return null;
  return {
    aliases: direct.aliases.map((entry) => ({ kind: entry.kind, entry })),
    quote: direct.quote,
    nextIndex: index + direct.length,
  };
}

function findLocationCueEnd(aligned: AlignedText): number | null {
  const match = LOCATION_CUE.exec(aligned.normalized);
  return match ? (match.index ?? 0) + match[0].length : null;
}

function resolveLocationMentions(mentions: LocationMention[]): {
  province: LocationSlotPick | null;
  commune: LocationSlotPick | null;
} {
  let province: LocationSlotPick | null = null;
  let commune: LocationSlotPick | null = null;
  for (const mention of mentions) {
    const provinceAlias = mention.aliases.find(
      (alias) => alias.kind === 'province',
    );
    const communeAliases = mention.aliases.filter(
      (alias) => alias.kind === 'commune',
    );
    const treatAsCommune =
      mention.hint === 'commune' ||
      (!mention.hint && !provinceAlias && communeAliases.length > 0);
    if (treatAsCommune) {
      if (!commune) {
        if (!province) {
          const first = communeAliases[0];
          if (first) commune = { entry: first.entry, quote: mention.quote };
        } else {
          const compatible = communeAliases.find(
            (alias) => alias.entry.parentCode === province?.entry.code,
          );
          if (compatible) {
            commune = { entry: compatible.entry, quote: mention.quote };
          }
        }
      }
      continue;
    }
    if (provinceAlias) {
      if (!province) {
        province = { entry: provinceAlias.entry, quote: mention.quote };
        if (commune && commune.entry.parentCode !== province.entry.code) {
          commune = null;
        }
      } else if (!commune) {
        const compatible = communeAliases.find(
          (alias) => alias.entry.parentCode === province?.entry.code,
        );
        if (compatible) {
          commune = { entry: compatible.entry, quote: mention.quote };
        }
      }
    }
  }
  if (province && commune && commune.entry.parentCode !== province.entry.code) {
    commune = null;
  }
  return { province, commune };
}

export function extractLocationTexts(text: string): ExtractedSlotSet {
  const aligned = alignText(text);
  const slots: Record<string, unknown> = {};
  const quotes: Record<string, string> = {};
  const tokens: LocationToken[] = [];
  for (const match of aligned.normalized.matchAll(WORD_TOKEN)) {
    const start = match.index ?? 0;
    tokens.push({ norm: match[0], start, end: start + match[0].length });
  }
  if (tokens.length === 0) return { slots, quotes };

  const cueEnd = findLocationCueEnd(aligned);
  let cursor = -1;
  if (cueEnd !== null) {
    cursor = tokens.findIndex((token) => token.start >= cueEnd);
  } else if (locationMentionAt(aligned, tokens, 0)) {
    cursor = 0;
  } else {
    for (const match of aligned.normalized.matchAll(/,/g)) {
      const commaEnd = (match.index ?? 0) + match[0].length;
      const candidate = tokens.findIndex((token) => token.start >= commaEnd);
      if (candidate >= 0 && locationMentionAt(aligned, tokens, candidate)) {
        cursor = candidate;
        break;
      }
    }
  }
  if (cursor < 0) return { slots, quotes };
  const mentions: LocationMention[] = [];
  while (cursor < tokens.length) {
    const token = tokens[cursor];
    if (token && LOCATION_CONJUNCTIONS[token.norm]) {
      cursor += 1;
      continue;
    }
    const mention = locationMentionAt(aligned, tokens, cursor);
    if (!mention) break;
    mentions.push(mention);
    cursor = mention.nextIndex;
  }
  const resolved = resolveLocationMentions(mentions);
  if (resolved.province) {
    slots.provinceText = resolved.province.quote;
    quotes.provinceText = resolved.province.quote;
  }
  if (resolved.commune) {
    slots.communeText = resolved.commune.quote;
    quotes.communeText = resolved.commune.quote;
  }
  return { slots, quotes };
}

interface NormalizedSegment {
  start: number;
  end: number;
  text: string;
}

function normalizedSegments(normalized: string): NormalizedSegment[] {
  const segments: NormalizedSegment[] = [];
  let start = 0;
  for (const match of normalized.matchAll(SEGMENT_SEPARATOR)) {
    const index = match.index ?? 0;
    if (index > start) {
      segments.push({
        start,
        end: index,
        text: normalized.slice(start, index),
      });
    }
    start = index + match[0].length;
  }
  if (start < normalized.length) {
    segments.push({
      start,
      end: normalized.length,
      text: normalized.slice(start),
    });
  }
  return segments;
}

function positiveMentionRanges(
  normalized: string,
  pattern: RegExp,
): Array<{ start: number; end: number }> {
  const flags = pattern.flags.includes('g')
    ? pattern.flags
    : `${pattern.flags}g`;
  const scan = new RegExp(pattern.source, flags);
  const ranges: Array<{ start: number; end: number }> = [];
  for (const segment of normalizedSegments(normalized)) {
    scan.lastIndex = 0;
    for (const match of segment.text.matchAll(scan)) {
      const localIndex = match.index ?? 0;
      const prefix = segment.text.slice(0, localIndex);
      const withoutNonNegation = prefix.replace(NON_NEGATING_KHONG_CHI, ' ');
      if (NEGATION_CUE.test(withoutNonNegation)) continue;
      const start = segment.start + localIndex;
      ranges.push({ start, end: start + match[0].length });
    }
  }
  return ranges;
}

export function extractHouseholdSlots(text: string): ExtractedSlotSet {
  const aligned = alignText(text);
  const slots: Record<string, unknown> = {};
  const quotes: Record<string, string> = {};
  const rangesForCode = (
    entries: Array<[string, RegExp]>,
  ): Array<{ code: string; start: number; end: number }> => {
    const found: Array<{ code: string; start: number; end: number }> = [];
    for (const [code, pattern] of entries) {
      const mention = positiveMentionRanges(aligned.normalized, pattern)[0];
      if (mention) found.push({ code, ...mention });
    }
    return found;
  };
  const goalMentions = rangesForCode([
    [
      HOUSEHOLD_GOAL_CODES.marketSale,
      /\b(?:ban ra thi truong|ban ra cho|thuong mai|ban hang)\b/,
    ],
    [
      HOUSEHOLD_GOAL_CODES.familyFood,
      /\b(?:tu cung tu cap|gia dinh an|cho gia dinh|tu an)\b/,
    ],
    [
      HOUSEHOLD_GOAL_CODES.safeProduce,
      /\b(?:san xuat an toan|vietgap|huu co|an toan thuc pham)\b/,
    ],
    [
      HOUSEHOLD_GOAL_CODES.costSaving,
      /\b(?:tiet kiem chi phi|giam chi phi|tiet kiem)\b/,
    ],
  ]);
  if (goalMentions.length > 0) {
    slots.goals = goalMentions.map((entry) => entry.code);
    const start = Math.min(...goalMentions.map((entry) => entry.start));
    const end = Math.max(...goalMentions.map((entry) => entry.end));
    quotes.goals = aligned.raw(start, end);
  }

  const groupMentions = rangesForCode([
    [SENSITIVE_GROUP_CODES.children, /\b(?:tre nho|tre em|con nho|co tre)\b/],
    [SENSITIVE_GROUP_CODES.elderly, /\b(?:nguoi cao tuoi|ong ba|co ong ba)\b/],
    [
      SENSITIVE_GROUP_CODES.pregnant,
      /\b(?:mang thai|co bau|phu nu mang thai|ba bau)\b/,
    ],
  ]);
  if (groupMentions.length > 0) {
    slots.sensitiveGroups = groupMentions.map((entry) => entry.code);
    const start = Math.min(...groupMentions.map((entry) => entry.start));
    const end = Math.max(...groupMentions.map((entry) => entry.end));
    quotes.sensitiveGroups = aligned.raw(start, end);
  }

  const nameMatch = aligned.execRaw(
    /(?:sua\s+)?(?:ho\s+ten|ho\s+va\s+ten|ten\s+(?:toi|ho|nguoi dung|ca nhan)|ten)\s*(?:la|thanh|:|=)\s*([^,.;\n]+)/d,
    1,
  );
  if (nameMatch) {
    const candidate = nameMatch.quote;
    if (
      candidate &&
      normalizeText(candidate).length >= 2 &&
      !/\bvuon\b/.test(normalizeText(candidate))
    ) {
      slots.displayName = candidate;
      quotes.displayName = candidate;
    }
  }
  return { slots, quotes };
}

export function extractProfileSlots(
  text: string,
  regionHint = '',
): ExtractedSlotSet {
  const aligned = alignText(text);
  const slots: Record<string, unknown> = {};
  const quotes: Record<string, string> = {};

  // "từ 100 m2 thành 180 m2": the new value is the one after the connector.
  const changedTo =
    /(?<!\p{L})(?:từ|tu)\s.+?\s(?:thành|thanh|lên|len|xuống|xuong)\s+(.+)$/iu.exec(
      text.normalize('NFC'),
    )?.[1];
  const area =
    (changedTo ? parseAreaFromText(changedTo, regionHint) : null) ??
    parseAreaFromText(text, regionHint);
  if (area) {
    slots.areaM2 = area.value;
    quotes.areaM2 = area.quote;
  }
  const soil = aligned.execRaw(
    /\b(dat thit|dat set|dat cat|dat phu sa|dat bazan|dat man|dat phen)\b/d,
  );
  if (soil) {
    slots.soilType = soil.quote.toLowerCase();
    quotes.soilType = soil.quote;
  }
  const water = aligned.execRaw(
    /\b(gieng khoan|nuoc ao|nuoc mua|nuoc may|kenh muong|song suoi)\b/d,
  );
  if (water) {
    slots.waterSource = water.quote.toLowerCase();
    quotes.waterSource = water.quote;
  }
  const statedPurpose = aligned.execRaw(
    /\bmuc dich\b[^,.;\n]*?\b(?:la|thanh|sang)\s+(.+?)(?=[,.;\n]|\s+va\s+(?:dien tich|nguon nuoc|loai dat|ten|dia chi)\b|$)/d,
    1,
  );
  const purpose =
    statedPurpose && statedPurpose.quote.trim().length <= 160
      ? statedPurpose
      : aligned.execRaw(
          /\b(trong rau|trong an trai|trong hoa|nuoi ca|chan nuoi|tu cung tu cap)\b/d,
        );
  const forFamily = aligned.execRaw(
    /\b(?:gia dinh|ca nha|nha) (?:minh |toi )?(?:an|dung|su dung)\b/d,
  );
  // "trồng rau cải để gia đình ăn": the reason is the family, not "trồng rau".
  if (forFamily && purpose !== statedPurpose) {
    slots.purpose = 'family_food';
    quotes.purpose = forFamily.quote;
  } else if (purpose) {
    slots.purpose = purpose.quote.toLowerCase();
    quotes.purpose = purpose.quote;
  }
  const nameMatch = aligned.execRaw(
    /(?:ten\s+(?:ho\s+so\s+)?vuon|dat\s+ten(?:\s+vuon)?)\s*(?:tu\s+[^,.;\n]+?\s+(?=thanh\s))?(?:moi\s+)?(?:lai\s+)?(?:la|thanh|sang|:|=)?\s*([^,.;\n]+)/d,
    1,
  );
  if (nameMatch) {
    const candidate = nameMatch.quote;
    if (candidate && normalizeText(candidate).length >= 2) {
      slots.displayName = candidate;
      quotes.displayName = candidate;
    }
  }
  return { slots, quotes };
}

/** Units whose size depends on the region: 1 sào is 360 or 500 m². */
export function usesRegionalAreaUnit(text: string): boolean {
  return new RegExp(
    `\\b(?:${VI_NUMBER_TOKEN_SOURCE})\\s*(?:sao|cong|mau)\\b`,
  ).test(normalizeText(text));
}

const APPROX_BEFORE =
  /(?:[~≈]|(?<!\p{L})(?:khoảng|khoang|chừng|chung|tầm|cỡ|ước|độ|gần|hơn|xấp xỉ))\s*$/iu;

/** "khoảng 10 m²" is an estimate; "10 m²" is not. */
export function saidApprox(text: string, quote: string): boolean {
  const source = text.normalize('NFC');
  const at = source.indexOf(quote.normalize('NFC'));
  if (at < 0) return false;
  return (
    APPROX_BEFORE.test(source.slice(0, at)) ||
    /^(?:[~≈]|(?:khoảng|khoang|chừng|tầm)\s)/iu.test(source.slice(at))
  );
}

/** `regionHint` is the farm's province; a place named in the text wins. */
export function parseAreaFromText(
  text: string,
  regionHint = '',
): { value: number; quote: string } | null {
  const aligned = alignText(text);
  const number = VI_NUMBER_TOKEN_SOURCE;
  const dimensionPatterns = [
    new RegExp(
      `\\b(?:chieu\\s+)?dai\\s+(${number})\\s*(?:m|met)?\\s*,?\\s*(?:chieu\\s+)?rong\\s+(${number})\\s*(?:m|met)?`,
      'd',
    ),
    new RegExp(
      `\\b(${number})\\s*(?:m|met)?\\s*(?:x|×|\\*)\\s*(${number})\\s*(?:m|met)?\\b`,
      'd',
    ),
  ];
  for (const pattern of dimensionPatterns) {
    const match = pattern.exec(aligned.normalized);
    const first = match?.indices?.[1];
    const second = match?.indices?.[2];
    if (!match || !first || !second) continue;
    const length = parseVietnameseNumber(match[1] ?? '');
    const width = parseVietnameseNumber(match[2] ?? '');
    if (
      length === null ||
      width === null ||
      length <= 0 ||
      width <= 0 ||
      !Number.isFinite(length * width)
    ) {
      continue;
    }
    const span = match.indices?.[0];
    return {
      value: length * width,
      quote: span ? aligned.raw(span[0], span[1]) : match[0],
    };
  }
  const areaMatch = new RegExp(
    `\\b(${number})\\s*(${AREA_UNIT_PATTERN})(?![a-z0-9])`,
    'd',
  ).exec(aligned.normalized);
  if (
    !areaMatch?.[1] ||
    !areaMatch[2] ||
    !areaMatch.indices?.[0] ||
    !areaMatch.indices[1]
  ) {
    return null;
  }
  const value = parseVietnameseNumber(areaMatch[1]);
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  const unit = normalizeAreaUnit(areaMatch[2]);
  let areaM2: number | null = null;
  if (unit === 'm2') areaM2 = value;
  else if (unit === 'ha') areaM2 = value * 10000;
  else if (unit === 'sao' || unit === 'cong' || unit === 'mau') {
    const region = areaRegionFromText(text) ?? areaRegionFromText(regionHint);
    const factor = region
      ? AREA_FACTORS[region][unit]
      : DEFAULT_AREA_FACTORS[unit];
    areaM2 = value * factor;
  }
  if (areaM2 === null || !Number.isFinite(areaM2) || areaM2 <= 0) return null;
  const span = areaMatch.indices[0];
  return {
    value: areaM2,
    quote: aligned.raw(span[0], span[1]),
  };
}

export function parseCountFromText(
  text: string,
  nouns = 'con|dan',
): { value: number; quote: string } | null {
  const aligned = alignText(text);
  const pattern = new RegExp(
    `\\b(${VI_NUMBER_TOKEN_SOURCE})\\s*(?:${nouns})\\b`,
    'd',
  );
  const match = pattern.exec(aligned.normalized);
  if (!match?.[1] || !match.indices?.[0] || !match.indices[1]) return null;
  const value = parseVietnameseNumber(match[1]);
  if (value === null || !Number.isInteger(value) || value <= 0) return null;
  const span = match.indices[0];
  return {
    value,
    quote: aligned.raw(span[0], span[1]),
  };
}

/** "100 cây"; a density such as "10 cây/m²" is not a count. */
export function parsePlantCountFromText(
  text: string,
): { value: number; quote: string } | null {
  const normalized = normalizeText(text);
  if (
    /\b(?:cay|goc|khom|bui)\s*(?:\/|tren|moi|mot)\s*(?:m|met|hang|luong)/.test(
      normalized,
    ) ||
    /\bmoi\s+(?:m2|met|hang|luong|ho)\b/.test(normalized)
  ) {
    return null;
  }
  return parseCountFromText(text, 'cay|goc|khom|bui');
}

function parseStartDate(
  text: string,
  now: Date,
): { value: string; quote: string } | null {
  const aligned = alignText(text);
  const today = toVietnamDateString(now);
  const relativeMatchers: Array<[RegExp, number]> = [
    [/\bhom nay\b/d, 0],
    [/\bhom qua\b/d, -1],
    [/\bhom kia\b/d, -2],
  ];
  for (const [pattern, offset] of relativeMatchers) {
    const match = aligned.execRaw(pattern);
    if (!match) continue;
    return {
      value: addDaysToDateString(today, offset),
      quote: match.quote,
    };
  }
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1] && isValidDateString(iso[1])) {
    return { value: iso[1], quote: iso[0] };
  }
  return null;
}

function parseAge(
  text: string,
): { key: 'ageDays' | 'ageMonths'; value: number; quote: string } | null {
  const aligned = alignText(text);
  for (const entry of AGE_PATTERNS) {
    const flags = entry.pattern.flags.includes('d')
      ? entry.pattern.flags
      : `${entry.pattern.flags}d`;
    const match = aligned.execRaw(new RegExp(entry.pattern.source, flags));
    if (!match) continue;
    const digits = /(\d+)/.exec(match.value)?.[1];
    if (!digits) continue;
    const rawValue = Number(digits) * entry.factor;
    if (!Number.isFinite(rawValue) || rawValue <= 0) continue;
    return {
      key: entry.key,
      value: rawValue,
      quote: match.quote,
    };
  }
  return null;
}

function verbCandidates(
  normalized: string,
): Array<{ verb: string; start: number; end: number }> {
  const matches: Array<{ verb: string; start: number; end: number }> = [];
  const pattern = /\b(?:canh tac|trong|nuoi|tha|gieo)\b/g;
  for (const match of normalized.matchAll(pattern)) {
    matches.push({
      verb: match[0],
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
    });
  }
  return matches;
}

function wordAt(
  normalized: string,
  index: number,
  direction: 'before' | 'after',
): string | undefined {
  if (direction === 'before') {
    const prefix = normalized.slice(0, index).trimEnd();
    const found = /([a-z0-9]+)$/.exec(prefix);
    return found?.[1];
  }
  const suffix = normalized.slice(index).trimStart();
  const found = /^([a-z0-9]+)/.exec(suffix);
  return found?.[1];
}

function isPlantingVerbPosition(
  aligned: AlignedText,
  candidate: { verb: string; start: number; end: number },
): boolean {
  if (candidate.verb !== 'trong') return true;
  const raw = aligned.raw(candidate.start, candidate.end).toLowerCase();
  if (raw === 'trồng') return true;
  if (raw !== 'trong') return false;
  const next = wordAt(aligned.normalized, candidate.end, 'after');
  return !(next && PLANTING_NEXT_NON_SPECIES[next]);
}

function speciesPhrase(
  aligned: AlignedText,
  tailStart: number,
  tailEnd: number,
): { value: string; quote: string; normalized: string } | null {
  const tail = aligned.normalized.slice(tailStart, tailEnd);
  const number = VI_NUMBER_TOKEN_SOURCE;
  const siteNoun =
    'luong|chau|gian|nha mang|ruong|manh|thung|khay|con|dan|ao|chuong|be|ho';
  const leadingPattern = new RegExp(
    `^\\s*(?:` +
      `(?:chieu\\s+)?dai\\s+${number}\\s*(?:m|met)?\\s*,?\\s*(?:chieu\\s+)?rong\\s+${number}\\s*(?:m|met)?` +
      `|${number}\\s*(?:m|met)?\\s*(?:x|×|\\*)\\s*${number}\\s*(?:m|met)?` +
      `|${number}\\s*(?:${AREA_UNIT_PATTERN})` +
      `|${number}\\s*(?:${siteNoun})` +
      `|(?:${siteNoun})` +
      `)\\s+`,
  );
  const strip = leadingPattern.exec(tail);
  const remainingStart = tailStart + (strip?.[0]?.length ?? 0);
  const remaining = aligned.normalized.slice(remainingStart, tailEnd);
  const lead = remaining.length - remaining.trimStart().length;
  const trimmedStart = remainingStart + lead;
  const trimmed = remaining.slice(lead);
  const boundary = SPECIES_BOUNDARY.exec(trimmed);
  const phrase = (boundary ? trimmed.slice(0, boundary.index) : trimmed).trim();
  const normalizedPhrase = phrase.replace(/\s+/g, ' ');
  if (!normalizedPhrase || GENERIC_SPECIES[normalizedPhrase]) return null;
  if (/[0-9]/.test(normalizedPhrase)) return null;
  const value = aligned.raw(
    trimmedStart,
    trimmedStart + normalizedPhrase.length,
  );
  return { value, quote: value, normalized: normalizedPhrase };
}

export function extractProductionUnits(
  text: string,
  now: Date = new Date(),
): ExtractedProductionUnit[] {
  const aligned = alignText(text);
  const candidates = verbCandidates(aligned.normalized).filter((candidate) =>
    isPlantingVerbPosition(aligned, candidate),
  );
  if (candidates.length === 0) return [];
  const units: ExtractedProductionUnit[] = [];
  const startDate = parseStartDate(text, now);
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (!candidate) continue;
    const next = candidates[index + 1];
    let segmentEnd = next?.start ?? aligned.normalized.length;
    const tail = aligned.normalized.slice(candidate.end, segmentEnd);
    for (let offset = 0; offset < tail.length; offset += 1) {
      const char = tail[offset];
      const decimalDot =
        char === '.' &&
        /\d/.test(tail[offset - 1] ?? '') &&
        /\d/.test(tail[offset + 1] ?? '');
      if (char === '.' && !decimalDot) {
        segmentEnd = candidate.end + offset;
        break;
      }
      if (char === ';' || char === '!' || char === '?') {
        segmentEnd = candidate.end + offset;
        break;
      }
    }
    const rawSegment = aligned
      .raw(candidate.start, segmentEnd)
      .replace(/\s+(?:và|va)\s*$/i, '')
      .trim();
    const lowerSegment = aligned.normalized
      .slice(candidate.start, segmentEnd)
      .replace(/\s+(?:va)\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const verb = candidate.verb;
    const isCropVerb =
      verb === 'trong' || verb === 'gieo' || verb === 'canh tac';
    const words = lowerSegment.match(WORD_TOKEN) ?? [];
    const hasAquaWord = words.some((word) => AQUA_WORDS[word]);
    const hasLivestockWord = words.some((word) => LIVESTOCK_WORDS[word]);
    const domain = isCropVerb
      ? 'CROP'
      : hasAquaWord
        ? 'AQUA'
        : hasLivestockWord
          ? 'LIVESTOCK'
          : verb === 'nuoi' || verb === 'tha'
            ? 'LIVESTOCK'
            : 'CROP';

    const species = speciesPhrase(aligned, candidate.end, segmentEnd);
    const slots: Record<string, unknown> = {};
    const quotes: Record<string, string> = {};
    if (species) {
      slots.speciesLabel = species.value;
      quotes.speciesLabel = species.quote;
    }
    if (isCropVerb || species || domain !== 'CROP') {
      slots.domain = domain;
      quotes.domain = aligned.raw(candidate.start, candidate.end);
    }
    const area =
      parseAreaFromText(rawSegment) ??
      (index === 0 ? parseAreaFromText(aligned.raw(0, candidate.start)) : null);
    if (area) {
      slots.areaM2 = area.value;
      quotes.areaM2 = area.quote;
    }
    const count = parseCountFromText(rawSegment);
    if (count) {
      slots.stockCount = count.value;
      quotes.stockCount = count.quote;
    }
    if (startDate) {
      slots.startDate = startDate.value;
      quotes.startDate = startDate.quote;
    }
    const age = parseAge(rawSegment);
    if (age) {
      slots[age.key] = age.value;
      quotes[age.key] = age.quote;
    }
    const siteType = siteTypeFromText(lowerSegment);
    if (siteType) {
      slots.siteType = siteType;
      quotes.siteType = rawSegment;
    } else if (domain === 'LIVESTOCK') {
      slots.siteType = 'CHUONG';
      quotes.siteType = aligned.raw(candidate.start, candidate.end);
    } else if (domain === 'AQUA') {
      slots.siteType = 'AO';
      quotes.siteType = aligned.raw(candidate.start, candidate.end);
    }
    if (Object.keys(slots).length === 0) continue;
    units.push({ slots, quotes, rawQuote: rawSegment });
  }
  return units;
}
