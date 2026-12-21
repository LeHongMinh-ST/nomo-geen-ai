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
const ADDRESS_STOPWORDS =
  'nào|nao|gì|gi|này|nay|kia|đó|do|xử|xu|lý|ly|thế|the|cần|can|biết|biet|hội|hoi|viên|vien|sản|san|xuất|xuat|đời|doi|xá|xa|kính|kinh|xuyên|xuyen|ống|ong|đi|di|về|ve|không|khong|có|co|bị|bi|và|va|trên|tren|dưới|duoi|tại|tai';
const NAME_VALUE = String.raw`(?!(?:${NAME_STOPWORDS})(?![\p{L}]))[\p{L}][\p{L}.'-]*(?:\s+(?!(?:${NAME_STOPWORDS})(?![\p{L}]))[\p{L}][\p{L}.'-]*){0,4}`;
const ADDRESS_NAME = String.raw`(?!(?:${ADDRESS_STOPWORDS})(?![\p{L}\p{N}]))[\p{L}\p{N}][\p{L}\p{N}'-]*(?:\s+(?!(?:${ADDRESS_STOPWORDS})(?![\p{L}\p{N}]))[\p{L}\p{N}][\p{L}\p{N}'-]*){0,3}`;
const NAME_INTRO_PATTERN = new RegExp(
  String.raw`\b((?:[Tt]ôi|[Tt]oi|[Mm]ình|[Mm]inh|[Ee]m|[Cc]háu|[Cc]hau)\s+(?:(?:[Tt]ên|[Tt]en)\s+)?(?:[Ll]à|[Ll]a)\s*:?\s+)(${NAME_VALUE})`,
  'gu',
);
const FULL_NAME_LABEL_PATTERN = new RegExp(
  String.raw`\b((?:[Hh]ọ|[Hh]o)\s+(?:(?:[Vv]à|[Vv]a)\s+)?(?:[Tt]ên|[Tt]en)\s*:?\s*(?:(?:[Ll]à|[Ll]a)\s+)?)(${NAME_VALUE})`,
  'gu',
);
const TITLED_NAME_PATTERN =
  /(?<![\p{L}])(?:[Cc]hú|[Cc]hu|[Cc]ô|[Cc]o|[Bb]ác|[Bb]ac|[Aa]nh|[Cc]hị|[Cc]hi)\s+(?:[Nn]hà\s+)?[\p{Lu}][\p{L}]+(?:\s+[\p{Lu}][\p{L}]+)?/gu;
const ADDRESS_PARTS: RegExp[] = [
  /(?<![\p{L}\p{N}])(?:số|so)\s*(?:nhà\s*)?\d+[A-Za-z0-9/.-]*/giu,
  /(?<![\p{L}\p{N}])(?:ngõ|ngo|ngách|ngach|hẻm|hem)\s*(?:số\s*)?\d+[A-Za-z0-9/.-]*/giu,
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:đường|duong|phố|pho)\s+${ADDRESS_NAME}`,
    'giu',
  ),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:thôn|thon|xóm|xom|ấp|ap)\s+${ADDRESS_NAME}`,
    'giu',
  ),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:quận|quan|huyện|huyen|thị\s*xã|thi\s*xa)\s+${ADDRESS_NAME}`,
    'giu',
  ),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:phường|phuong|xã|xa)\s+${ADDRESS_NAME}`,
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
    output = output.replace(
      new RegExp(
        String.raw`(?<![\p{L}\p{N}])${escapeRegExp(name)}(?![\p{L}\p{N}])`,
        'gu',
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
