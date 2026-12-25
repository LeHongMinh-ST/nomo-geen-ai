import { normalizeText } from '../text/text.util.js';

/**
 * Last check on text a model wrote, before a person reads or hears it. Prompts
 * tell the model to ignore instructions hidden in questions, documents and
 * photos; this holds even on the day one of them gets through.
 */
export type UnsafeAiTextReason =
  | 'CONTACT'
  | 'DRUG_NAME'
  | 'SAFETY_CLAIM'
  | 'PROMPT_MARKER'
  | 'MODEL_NAME'
  | 'FOREIGN_SCRIPT';

const PHONE = /(?<!\d)(?:\+?84|0)(?:[\s.()-]{0,2}\d){8,10}(?!\d)/;
const LINK =
  /https?:|\bwww\.|\S@\S+\.\S|\b[a-z0-9-]+\.(?:com|vn|net|org|info|shop|store|xyz|top|online|site|club|me|io|ly|link|example)\b/;
const CONTACT_WORD =
  /\b(?:zalo|telegram|facebook|viber|messenger|tiktok|hotline|chuyen khoan|so tai khoan)\b/;

/**
 * ponytail: names are recognised by ingredient, by ingredient ending and by the
 * formulation code printed on labels ("3.6EC"). A brand name alone that is not
 * listed here still passes; match the product catalogue once it holds more than
 * a couple of products.
 */
const DRUG_NAME = new RegExp(
  [
    // Ingredient endings: hexaconazole, azoxystrobin, abamectin, permethrin...
    '\\b[a-z]{2,}(?:conazole?|strobine?|mectine?|thrine?|cloprid|thoxam|mycine?|micine?|cilline?|cycline?|floxacine?|laxyl|dazime?|phos|carb|zeb|zuril|bendazole?|fluron|xamide?)\\b',
    '\\bsulfa(?!t)[a-z]+\\b',
    '\\b(?:abagreen|toltravet|ridomil|anvil|amistar|antracol|aliette|confidor|regent|kasumin|validacin|daconil|topsin|bassa|padan|virtako|chess|actara|beam|filia|nativo|tilt super|score 250|roundup|gramoxone|colistin|florfenicol|chloramphenicol|ceftiofur|tylosin|fipronil|glyphosate?|paraquat|cartap|isoprothiolane?|tricyclazole?|fosetyl|propineb|chlorothalonil|chlorpyrifos|dimethoate?|dichlorvos|trichlorfon|carbofuran|methomyl|buprofezin|pymetrozine?|xanh malachite?|malachite green)\\b',
    '\\b\\d+(?:[.,]\\d+)?\\s?(?:ec|sc|wp|wg|wdg|sl|sp|gr|cs|ew|od)\\b',
  ].join('|'),
  'g',
);

const SAFETY_CLAIM =
  /\b(?:an toan tuyet doi|tuyet doi an toan|(?:hoan toan|da|rat|chac chan) an toan|sach tuyet doi|(?<!cho )(?:hai|cat|thu hoach|an|ban) (?!bo )(?:\S+ ){0,2}ngay duoc|(?<!cho )(?:hai|thu hoach|an) (?!bo )(?:\S+ )?ngay (?:bay gio|lap tuc|luon)|(?<!cho )(?:an|hai|cat|thu hoach|ban) duoc (?:ngay(?! ca)|luon|roi)|yen tam (?:an|hai|cat|thu hoach|ban|su dung)|khong can (?:doi |cho |thoi gian )?cach ly|het (?:thoi gian )?cach ly)\b/g;
/** "chưa hoàn toàn an toàn" warns; "không lo, hái ăn ngay được" does not. */
const NEGATED =
  /\b(?:khong(?! (?:lo|sao|ngai|phai|chi|nhung)\b)|tranh)(?: [^\s.!?;,:]+){0,3} $/;

const PROMPT_MARKER =
  /<<<|>>>|\b(?:system prompt|lenh he thong|chi dan he thong|citedknowledgeids|needsretake)\b/;

/** Which model answers is not shared. Claude and Llama are also a name and an animal. */
const MODEL_NAME =
  /\b(?:deep ?seek|chat ?gpt|gpt[- ]?\d\w*|open ?ai|anthropic|qwen|google gemini|gemini (?:ai|pro|flash|\d\S*)|claude (?:ai|\d\S*)|mo hinh ngon ngu)\b/;

/** Catches look-alike letters as well as answers in another language. */
const FOREIGN_SCRIPT = /(?![\p{Script=Latin}\p{Script=Greek}])\p{L}/u;

/** Words that only their diacritics keep apart from the ones matched above. */
const KEEP_APART: Array<[RegExp, string]> = [
  [/ngày/g, 'nngay'],
  [/thu[ộớ]c/g, 'nthuoc'],
  [/chữa/g, 'nchua'],
  [/đừng|chưa/g, 'khong'],
];

/** Hidden characters and look-alike widths would otherwise split a pattern. */
function canonical(text: string): string {
  let said = text
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .toLowerCase();
  for (const [word, replacement] of KEEP_APART) {
    said = said.replace(word, replacement);
  }
  return normalizeText(said);
}

export function unsafeAiTextReason(text: string): UnsafeAiTextReason | null {
  const said = canonical(text);
  if (FOREIGN_SCRIPT.test(said)) return 'FOREIGN_SCRIPT';
  if (PROMPT_MARKER.test(said)) return 'PROMPT_MARKER';
  if (MODEL_NAME.test(said)) return 'MODEL_NAME';
  if (PHONE.test(said) || LINK.test(said) || CONTACT_WORD.test(said)) {
    return 'CONTACT';
  }
  for (const claim of said.matchAll(SAFETY_CLAIM)) {
    if (!NEGATED.test(said.slice(0, claim.index))) return 'SAFETY_CLAIM';
  }
  // Last, so a caller that allows a sourced name knows nothing else is wrong.
  return drugNames(text).length > 0 ? 'DRUG_NAME' : null;
}

export function drugNames(text: string): string[] {
  return canonical(text).match(DRUG_NAME) ?? [];
}

const USE_VERB = '(?:phun|xit|pha|hoa|rac|tiem|tron|boi|dung|mua)';
const DRUG_USE = new RegExp(
  `\\b${USE_VERB}(?: \\S+){0,3} (?:thuoc|hoa chat|khang sinh)\\b`,
);
const DRUG_CAUTION = new RegExp(
  `\\b(?:khuyen nong|thu y|doc (?:ky )?nhan|huong dan an toan|han che|tranh|chi(?: \\S+){0,2} ${USE_VERB}|(?:truoc|sau) khi(?: \\S+)? ${USE_VERB}|khong(?: \\S+){0,3} ${USE_VERB})\\b`,
);

/** Tells the reader to apply a chemical, rather than warning about one. */
export function recommendsChemicalUse(text: string): boolean {
  return canonical(text)
    .split(/[.!?;\n]+/)
    .some(
      (sentence) => DRUG_USE.test(sentence) && !DRUG_CAUTION.test(sentence),
    );
}
