import { readFileSync } from 'node:fs';
import {
  addDaysToDateString,
  isValidDateString,
  toVietnamDateString,
} from '../time/vietnam-time.js';
import { normalizeText } from './text.util.js';

interface ExtractedSlotSet {
  slots: Record<string, unknown>;
  quotes: Record<string, string>;
}

interface ExtractedProductionUnit extends ExtractedSlotSet {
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
  /(?:^|\s)(?:o|tai|ve|den|song tai|dang o|chuyen ve)(?:\s|$)/;
const WORD_TOKEN = /[a-z0-9]+/g;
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
const PLANTING_SUBJECT_HINTS: Record<string, true> = {
  toi: true,
  minh: true,
  em: true,
  anh: true,
  chi: true,
  ong: true,
  ba: true,
  me: true,
  bo: true,
  nha: true,
  nay: true,
  qua: true,
  kia: true,
  vua: true,
  moi: true,
  da: true,
  muon: true,
  dinh: true,
  bat: true,
  dau: true,
  se: true,
  sang: true,
  chieu: true,
  trua: true,
  can: true,
  nen: true,
  khong: true,
  chua: true,
  dang: true,
  hom: true,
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
};
const SPECIES_BOUNDARY =
  /\b(?:dien tich|quy mo|so luong|nha toi|nha minh|gia dinh|hom nay|hom qua|tu luc|bat dau|xuong ao|trong chuong|thang tuoi|ngay tuoi|nam tuoi|o|tai|ve|den|va|voi|xuong|trong|nuoi|tha|gieo)\b|[,.;:!?]|(?:\s|^)\d/;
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
  [/nha mang/, 'NHA_MANG'],
  [/chuong/, 'CHUONG'],
  [/luong/, 'LUONG'],
  [/chau/, 'CHAU'],
  [/gian/, 'GIAN'],
  [/ruong/, 'RUONG'],
  [/ao/, 'AO'],
];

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

export function extractLocationTexts(text: string): ExtractedSlotSet {
  const aligned = alignText(text);
  const slots: Record<string, unknown> = {};
  const quotes: Record<string, string> = {};
  if (!LOCATION_CUE.test(aligned.normalized)) return { slots, quotes };

  const tokens: Array<{ norm: string; start: number; end: number }> = [];
  for (const match of aligned.normalized.matchAll(WORD_TOKEN)) {
    const start = match.index ?? 0;
    tokens.push({
      norm: match[0],
      start,
      end: start + match[0].length,
    });
  }
  const { byFirst } = locationAliasIndex();
  let province: { entry: LocationAliasEntry; quote: string } | null = null;
  let commune: { entry: LocationAliasEntry; quote: string } | null = null;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) continue;
    for (const entry of byFirst.get(token.norm) ?? []) {
      if (index + entry.tokens.length > tokens.length) continue;
      const matched = entry.tokens.every(
        (part, offset) => tokens[index + offset]?.norm === part,
      );
      if (!matched) continue;
      const last = tokens[index + entry.tokens.length - 1];
      if (!last) continue;
      const quote = aligned.raw(token.start, last.end);
      if (entry.kind === 'province') {
        if (!province || entry.tokens.length > province.entry.tokens.length) {
          province = { entry, quote };
        }
      } else if (
        !commune ||
        entry.tokens.length > commune.entry.tokens.length
      ) {
        commune = { entry, quote };
      }
    }
  }
  if (province) {
    slots.provinceText = province.quote;
    quotes.provinceText = province.quote;
  }
  if (commune) {
    slots.communeText = commune.quote;
    quotes.communeText = commune.quote;
  }
  return { slots, quotes };
}

export function extractHouseholdSlots(text: string): ExtractedSlotSet {
  const aligned = alignText(text);
  const slots: Record<string, unknown> = {};
  const quotes: Record<string, string> = {};
  const goals: string[] = [];
  let goalsStart = Number.POSITIVE_INFINITY;
  let goalsEnd = -1;
  const goalPatterns: Array<[string, RegExp]> = [
    ['market_sale', /\b(?:ban ra thi truong|ban ra cho|thuong mai|ban hang)\b/],
    ['family_food', /\b(?:tu cung tu cap|gia dinh an|cho gia dinh|tu an)\b/],
    [
      'safe_produce',
      /\b(?:san xuat an toan|vietgap|huu co|an toan thuc pham)\b/,
    ],
    ['cost_saving', /\b(?:tiet kiem chi phi|giam chi phi|tiet kiem)\b/],
  ];
  for (const [code, pattern] of goalPatterns) {
    const match = pattern.exec(aligned.normalized);
    if (!match) continue;
    if (!goals.includes(code)) goals.push(code);
    goalsStart = Math.min(goalsStart, match.index);
    goalsEnd = Math.max(goalsEnd, match.index + match[0].length);
  }
  if (goals.length > 0) {
    slots.goals = goals;
    quotes.goals = aligned.raw(goalsStart, goalsEnd);
  }

  const groups: string[] = [];
  let groupsStart = Number.POSITIVE_INFINITY;
  let groupsEnd = -1;
  const groupRules: Array<[string, RegExp, RegExp]> = [
    [
      'children',
      /\b(?:tre nho|tre em|con nho|co tre)\b/,
      /\b(?:khong|chua)\s+(?:co\s+|phai\s+)?(?:tre nho|tre em|con nho|co tre)\b/,
    ],
    [
      'elderly',
      /\b(?:nguoi cao tuoi|ong ba|co ong ba)\b/,
      /\b(?:khong|chua)\s+(?:co\s+|phai\s+)?(?:nguoi cao tuoi|ong ba|co ong ba)\b/,
    ],
    [
      'pregnant',
      /\b(?:mang thai|co bau|phu nu mang thai|ba bau)\b/,
      /\b(?:khong|chua)\s+(?:co\s+|phai\s+)?(?:mang thai|co bau|phu nu mang thai|ba bau)\b/,
    ],
  ];
  for (const [code, positive, negative] of groupRules) {
    const match = positive.exec(aligned.normalized);
    if (!match || negative.test(aligned.normalized)) continue;
    groups.push(code);
    groupsStart = Math.min(groupsStart, match.index);
    groupsEnd = Math.max(groupsEnd, match.index + match[0].length);
  }
  if (groups.length > 0) {
    slots.sensitiveGroups = groups;
    quotes.sensitiveGroups = aligned.raw(groupsStart, groupsEnd);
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

export function extractProfileSlots(text: string): ExtractedSlotSet {
  const aligned = alignText(text);
  const slots: Record<string, unknown> = {};
  const quotes: Record<string, string> = {};

  const areaMatch = aligned.execRaw(
    /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong)(?![a-z0-9])/d,
    1,
  );
  if (areaMatch) {
    const value = Number(areaMatch.value.replace(',', '.'));
    if (Number.isFinite(value) && value > 0) {
      slots.areaM2 = value;
      quotes.areaM2 = areaMatch.quote;
    }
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
  const purpose = aligned.execRaw(
    /\b(trong rau|trong an trai|trong hoa|nuoi ca|chan nuoi|tu cung tu cap)\b/d,
  );
  if (purpose) {
    slots.purpose = purpose.quote.toLowerCase();
    quotes.purpose = purpose.quote;
  }
  const nameMatch = aligned.execRaw(
    /(?:ten\s+(?:ho\s+so\s+)?vuon|dat\s+ten(?:\s+vuon)?)\s*(?:la|:|=)?\s*([^,.;\n]+)/d,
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

function parseAreaFromText(
  text: string,
): { value: number; quote: string } | null {
  const match = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong|mét vuông)/i.exec(text);
  if (!match?.[1]) return null;
  const value = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, quote: match[0] };
}

function parseCountFromText(
  text: string,
): { value: number; quote: string } | null {
  const match = /\b(\d+)\s*(?:con|dan)\b/i.exec(normalizeText(text));
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  if (!Number.isInteger(value) || value <= 0) return null;
  const rawMatch = /(\d+)\s*(?:con|đàn|dan)/i.exec(text);
  return { value, quote: rawMatch?.[0] ?? match[0] };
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
  normalized: string,
  candidate: { verb: string; start: number; end: number },
): boolean {
  if (candidate.verb !== 'trong') return true;
  const previous = wordAt(normalized, candidate.start, 'before');
  const next = wordAt(normalized, candidate.end, 'after');
  if (next && PLANTING_NEXT_NON_SPECIES[next]) return false;
  if (!previous) return true;
  return Boolean(PLANTING_SUBJECT_HINTS[previous]);
}

function speciesPhrase(
  aligned: AlignedText,
  tailStart: number,
  tailEnd: number,
): { value: string; quote: string; normalized: string } | null {
  const tail = aligned.normalized.slice(tailStart, tailEnd);
  const strip =
    /^\s*(?:\d+(?:[.,]\d+)?\s*)?(?:(?:luong|chau|gian|nha mang|ruong|manh|thung|khay|con|dan|ao|chuong|be|ho)\s+)?/.exec(
      tail,
    );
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
    isPlantingVerbPosition(aligned.normalized, candidate),
  );
  if (candidates.length === 0) return [];
  const units: ExtractedProductionUnit[] = [];
  const startDate = parseStartDate(text, now);
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (!candidate) continue;
    const next = candidates[index + 1];
    let segmentEnd = next?.start ?? aligned.normalized.length;
    const punctuation = /[.;!?]/.exec(
      aligned.normalized.slice(candidate.end, segmentEnd),
    );
    if (punctuation) {
      segmentEnd = Math.min(segmentEnd, candidate.end + punctuation.index);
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
    const area = parseAreaFromText(rawSegment);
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
    const siteType = SITE_TYPE_CUES.find(([pattern]) =>
      pattern.test(lowerSegment),
    )?.[1];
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
