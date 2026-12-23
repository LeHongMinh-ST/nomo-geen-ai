import { normalizeText } from '../../../shared/text/text.util.js';

/** Words of a spoken question that no document has to contain. */
const FILLER = new Set(
  'tôi mình em bạn anh chị ơi ạ à nhé nhỉ vậy bị thì là làm gì nào thế sao phải cần nên có không được cho của với và hay khi đang như để này đó kia rồi cách hỏi giúp biết muốn cây những các bao giờ mấy nhà vườn hôm nay'.split(
    ' ',
  ),
);

/**
 * The words to search for: every one must appear in a matching passage, so
 * "Lúa bị đạo ôn thì phải làm gì?" has to become "lua dao on". Compared with
 * accents, so "lá" survives while "là" does not.
 */
export function lexicalQuery(question: string): string {
  const words = question
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const kept = words.filter((word) => !FILLER.has(word));
  return normalizeText((kept.length > 0 ? kept : words).join(' '));
}
