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
const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const PHONE_PATTERN =
  /(?<![\p{L}\p{N}])(?:\+?84|0)(?:[\s.-]?\d){9}(?![\p{L}\p{N}])/gu;
const LONG_ID_PATTERN = /\b\d{9,12}\b/g;
const NAME_INTRO_PATTERN =
  /\b((?:tôi|toi|mình|minh|em|cháu|chau)\s+(?:(?:tên|ten)\s+)?(?:là|la)\s+)([\p{Lu}][\p{L}.'-]*(?:\s+[\p{Lu}][\p{L}.'-]*){0,5})/gu;
const FULL_NAME_LABEL_PATTERN =
  /\b((?:họ\s*tên|ho\s*ten)\s+)[\p{Lu}][\p{L}.'-]*(?:\s+[\p{Lu}][\p{L}.'-]*){0,5}/gu;
const TITLED_NAME_PATTERN =
  /(?<![\p{L}])(?:chú|chu|cô|co|bác|bac|anh|chị|chi)\s+(?:nhà\s+)?[\p{Lu}][\p{L}]+(?:\s+[\p{Lu}][\p{L}]+)?/giu;
const ADDRESS_PARTS: RegExp[] = [
  /\b(?:số|so)\s*(?:nhà\s*)?\d+[A-Za-z0-9/.-]*[^,.;\n]*/giu,
  /\b(?:ngõ|ngo|ngách|ngach|hẻm|hem)\s*(?:số\s*)?\d+[^,.;\n]*/giu,
  /\b(?:đường|duong|phố|pho)\s+(?!(?:nào|nao|gì|gi|này|nay|kia|đi|di|về|ve)\b)[\p{L}\p{N}][\p{L}\p{N} '-]{1,40}/giu,
  /\b(?:thôn|thon|xóm|xom|ấp|ap)\s+(?!(?:nào|nao|gì|gi)\b)[\p{L}\p{N}][\p{L}\p{N} '-]{1,40}/giu,
  /\b(?:quận|quan|huyện|huyen|thị\s+xã|thi\s+xa)\s+(?!(?:nào|nao|gì|gi)\b)[\p{L}\p{N}][\p{L}\p{N} '-]{1,40}/giu,
  /\b(?:phường|phuong|xã|xa)\s+(?!(?:nào|nao|gì|gi|này|nay|kia|đó|do)\b)[\p{L}\p{N}][\p{L}\p{N} '-]{1,40}/giu,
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
  const placeholders: string[] = [];
  let output = value.replace(UUID_PATTERN, (uuid) => {
    const token = `__uuid_${placeholders.length}__`;
    placeholders.push(uuid);
    return token;
  });
  for (const rawName of options.names ?? []) {
    const name = rawName?.trim();
    if (!name || name.length < 2) continue;
    output = output.replace(new RegExp(escapeRegExp(name), 'giu'), '[name]');
  }
  output = output
    .replace(EMAIL_PATTERN, '[email]')
    .replace(PHONE_PATTERN, '[phone]')
    .replace(NAME_INTRO_PATTERN, '$1[name]')
    .replace(FULL_NAME_LABEL_PATTERN, '$1[name]')
    .replace(TITLED_NAME_PATTERN, '[name]');
  for (const pattern of ADDRESS_PARTS) {
    output = output.replace(pattern, '[address]');
  }
  output = output
    .replace(SENSITIVE_GROUP_PATTERN, '[sensitive_group]')
    .replace(LONG_ID_PATTERN, '[id]');
  return output.replace(/__uuid_(\d+)__/g, (_, index: string) => {
    return placeholders[Number(index)] ?? '';
  });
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
