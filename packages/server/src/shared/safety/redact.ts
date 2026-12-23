/**
 * PII redaction for operational logs/audit rows (AiCallLog, AiAnswerLog,
 * CaptureTurn, CaptureCommit) and any persisted free-text log field.
 * Conversation history keeps user content as required by the product, while
 * logs/audit never receive raw phone/email/name/address or sensitive groups.
 */
export interface RedactPiiOptions {
  /** Known names (household/person) to mask anywhere they appear. */
  names?: Array<string | null | undefined>;
}

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_PATTERN =
  /(?<![\p{L}\p{N}])(?:\+?84|0)(?:[\s.-]?\d){9}(?![\p{L}\p{N}])/gu;
const LONG_ID_PATTERN = /(?<![\p{L}\p{N}-])\d{9,12}(?![\p{L}\p{N}-])/gu;
const NAME_STOPWORDS =
  'ở|o|tại|tai|sống|song|sinh|số|so|nhà|nha|có|co|đang|dang|muốn|muon|cần|can|bị|bi|và|va|với|voi|nhưng|nhung|trồng|trong|nuôi|nuoi|làm|lam|người|nguoi|nông|nong|dân|dan';
const NAME_TOKEN = String.raw`(?!(?:${NAME_STOPWORDS})(?![\p{L}]))[\p{L}][\p{L}.'-]*`;
const NAME_VALUE = String.raw`${NAME_TOKEN}(?:\s+${NAME_TOKEN}){0,4}`;
const TITLE_STOPWORDS =
  'ấy|ay|bảo|bao|hỏi|hoi|muốn|muon|cần|can|biết|biet|về|ve|làm|lam|trồng|trong|nuôi|nuoi|có|co|bị|bi|đang|dang|sẽ|se|đã|da|vừa|vua|mới|moi|rồi|roi|không|khong|chưa|chua|phải|phai|nên|nen|hay|hay|và|va|với|voi|cho|cho|ở|o|tại|tai|sao|vậy|vay|thì|thi|mà|ma|này|nay|kia|đó|do|gì|gi|nào|nao|thế|the|ơi|oi|ý|y|giáo|giao|sĩ|si|bộ|bo|đội|doi|nông|nong|dân|dan|con|em|bà|ba|ông|ong|chú|chu|cô|co|bác|bac|dì|di|anh|chị|chi|tôi|toi|tui';
const TITLE_TOKEN = String.raw`(?!(?:${TITLE_STOPWORDS})(?![\p{L}]))[\p{L}][\p{L}.'-]*`;
const TITLE_NAME_VALUE = String.raw`${TITLE_TOKEN}(?:\s+${TITLE_TOKEN}){0,3}`;
const ADDRESS_HARD_STOPWORDS =
  'nào|nao|gì|gi|này|nay|kia|đó|do|xử|xu|thế|the|biết|biet|hỏi|hoi|muốn|muon|bảo|bao|ấy|ay|và|va|với|voi|trên|tren|dưới|duoi|tại|tai|không|khong|có|co|bị|bi|đi|di|về|ve|xuất|xuat|đời|doi';
const ADDRESS_SOFT_STOPWORDS =
  'lý|ly|cần|can|hội|hoi|viên|vien|sản|san|xá|xa|kính|kinh|xuyên|xuyen|ống|ong';
const ADDRESS_TRAILING_STOPWORDS = `${ADDRESS_HARD_STOPWORDS}|cần|can`;
const ADDRESS_TOKEN = String.raw`[\p{L}\p{N}][\p{L}\p{N}'-]*`;
const ADDRESS_NON_STOP_TOKEN = String.raw`(?!(?:${ADDRESS_HARD_STOPWORDS}|${ADDRESS_SOFT_STOPWORDS})(?![\p{L}\p{N}]))${ADDRESS_TOKEN}`;
const ADDRESS_SOFT_TOKEN = String.raw`(?:${ADDRESS_SOFT_STOPWORDS})(?![\p{L}\p{N}])`;
const ADDRESS_TRAILING_TOKEN = String.raw`(?!(?:${ADDRESS_TRAILING_STOPWORDS})(?![\p{L}\p{N}]))${ADDRESS_TOKEN}`;
const ADDRESS_PHRASE = String.raw`(?:${ADDRESS_NON_STOP_TOKEN}(?:\s+${ADDRESS_TRAILING_TOKEN}){0,3}|${ADDRESS_SOFT_TOKEN}(?:\s+${ADDRESS_SOFT_TOKEN}){0,1}\s+${ADDRESS_NON_STOP_TOKEN}(?:\s+${ADDRESS_TRAILING_TOKEN}){0,3})`;
const NAME_INTRO_PATTERN = new RegExp(
  String.raw`\b((?:[Tt]ôi|[Tt]oi|[Mm]ình|[Mm]inh|[Ee]m|[Cc]háu|[Cc]hau)\s+(?:(?:[Tt]ên|[Tt]en)\s*(?:[Ll]à|[Ll]a)?|[Ll]à|[Ll]a)\s*:?\s+)(${NAME_VALUE})`,
  'gu',
);
const FULL_NAME_LABEL_PATTERN = new RegExp(
  String.raw`\b((?:[Hh]ọ|[Hh]o)\s+(?:(?:[Vv]à|[Vv]a)\s+)?(?:[Tt]ên|[Tt]en)\s*:?\s*(?:(?:[Ll]à|[Ll]a)\s+)?)(${NAME_VALUE})`,
  'gu',
);
const TITLED_NAME_PATTERN = new RegExp(
  String.raw`(?<![\p{L}])(?:chú|chu|cô|co|bác|bac|anh|chị|chi|dì|di|ông|ong|bà|ba)\s+(?:nhà\s+)?${TITLE_NAME_VALUE}`,
  'giu',
);
const ADDRESS_PARTS: RegExp[] = [
  /(?<![\p{L}\p{N}])(?:số|so)\s*(?:nhà\s*)?\d+[A-Za-z0-9/.-]*/giu,
  /(?<![\p{L}\p{N}])(?:ngõ|ngo|ngách|ngach|hẻm|hem)\s*(?:số\s*)?\d+[A-Za-z0-9/.-]*/giu,
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:đường|duong|phố|pho)\s+${ADDRESS_PHRASE}`,
    'giu',
  ),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:thôn|thon|xóm|xom|ấp|ap)\s+${ADDRESS_PHRASE}`,
    'giu',
  ),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:quận|quan|huyện|huyen|thị\s*xã|thi\s*xa)\s+${ADDRESS_PHRASE}`,
    'giu',
  ),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:phường|phuong|xã|xa)\s+${ADDRESS_PHRASE}`,
    'giu',
  ),
];
const SENSITIVE_GROUP_PATTERN =
  /(?:trẻ\s*(?:nhỏ|em|con)|tre\s*(?:nho|em|con)|con\s*nhỏ|con\s*nho|người\s*cao\s*tuổi|nguoi\s*cao\s*tuoi|ông\s*bà|ong\s*ba|phụ\s*nữ\s*mang\s*thai|phu\s*nu\s*mang\s*thai|bà\s*bầu|ba\s*bau|mang\s*thai|nhóm\s*(?:người\s*)?cần\s*chú\s*ý|nhom\s*(?:nguoi\s*)?can\s*chu\s*y|\bchildren\b|\belderly\b|\bpregnant\b)/giu;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactPii(
  value: string,
  options: RedactPiiOptions = {},
): string {
  let output = value
    .replace(NAME_INTRO_PATTERN, '$1[name]')
    .replace(FULL_NAME_LABEL_PATTERN, '$1[name]')
    .replace(TITLED_NAME_PATTERN, '[name]');
  for (const rawName of options.names ?? []) {
    const name = rawName?.trim();
    if (!name || name.length < 2) continue;
    // Multi-word and longer names are distinguishable enough to match
    // case-insensitively; short single words ("Lan", "Hoa") stay case-sensitive
    // so common words ("lây lan", "hoa màu") are not over-redacted.
    const flags = /\s/.test(name) || name.length >= 4 ? 'giu' : 'gu';
    output = output.replace(
      new RegExp(
        String.raw`(?<![\p{L}\p{N}])${escapeRegExp(name)}(?![\p{L}\p{N}])`,
        flags,
      ),
      '[name]',
    );
  }
  output = output
    .replace(EMAIL_PATTERN, '[email]')
    .replace(PHONE_PATTERN, '[phone]');
  for (const pattern of ADDRESS_PARTS) {
    output = output.replace(pattern, '[address]');
  }
  return output
    .replace(SENSITIVE_GROUP_PATTERN, '[sensitive_group]')
    .replace(LONG_ID_PATTERN, '[id]');
}

export function redactHouseholdForLog(input: {
  displayName?: string | null;
  provinceCode?: string | null;
  communeCode?: string | null;
  sensitiveGroups?: string[] | null;
}): Record<string, unknown> {
  return {
    hasDisplayName: Boolean(input.displayName?.trim()),
    location:
      input.provinceCode && input.communeCode
        ? `${input.communeCode}/${input.provinceCode}`
        : null,
    sensitiveGroupCount: Array.isArray(input.sensitiveGroups)
      ? input.sensitiveGroups.length
      : 0,
  };
}
