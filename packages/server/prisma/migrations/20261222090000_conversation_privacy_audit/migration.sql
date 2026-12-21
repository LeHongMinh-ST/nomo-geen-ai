-- P5.2 privacy & audit: actor attribution + policy/prompt/kb versions.
ALTER TABLE "Conversation" ADD COLUMN "accountId" UUID;
ALTER TABLE "AiAnswerLog" ADD COLUMN "accountId" UUID;
ALTER TABLE "AiAnswerLog" ADD COLUMN "policyVersion" VARCHAR(80);
ALTER TABLE "AiCallLog" ADD COLUMN "policyVersion" VARCHAR(80);
ALTER TABLE "AiCallLog" ADD COLUMN "kbVersion" VARCHAR(120);
ALTER TABLE "EntityDraft" ADD COLUMN "householdId" UUID;
ALTER TABLE "EntityDraft" ADD COLUMN "accountId" UUID;
ALTER TABLE "CaptureCommit" ADD COLUMN "accountId" UUID;
ALTER TABLE "CaptureCommit" ADD COLUMN "policyVersion" VARCHAR(80);
ALTER TABLE "CaptureCommit" ADD COLUMN "promptVersion" VARCHAR(80);
ALTER TABLE "CaptureCommit" ADD COLUMN "kbVersion" VARCHAR(120);

-- Backfill ownership/actor from existing relations. Version columns without
-- a trustworthy historical source (AiAnswerLog/AiCallLog policy/kb) stay NULL.
UPDATE "Conversation" c
SET "accountId" = h."ownerAccountId"
FROM "Household" h
WHERE c."householdId" = h."id" AND c."accountId" IS NULL;

UPDATE "AiAnswerLog" a
SET "accountId" = c."accountId"
FROM "Conversation" c
WHERE a."conversationId" = c."id" AND a."accountId" IS NULL;

UPDATE "AiAnswerLog" a
SET "accountId" = h."ownerAccountId"
FROM "Household" h
WHERE a."householdId" = h."id" AND a."accountId" IS NULL;

UPDATE "EntityDraft" d
SET "householdId" = s."householdId",
    "accountId" = s."accountId"
FROM "CaptureSession" s
WHERE d."sessionId" = s."id"
  AND (d."householdId" IS NULL OR d."accountId" IS NULL);

UPDATE "CaptureCommit" cc
SET "accountId" = s."accountId",
    "policyVersion" = COALESCE(cc."policyVersion", s."providerVersions"->>'policyVersion'),
    "promptVersion" = COALESCE(cc."promptVersion", s."providerVersions"->>'promptVersion'),
    "kbVersion" = COALESCE(cc."kbVersion", s."providerVersions"->>'kbVersion')
FROM "CaptureSession" s
WHERE cc."sessionId" = s."id"
  AND (
    cc."accountId" IS NULL
    OR cc."policyVersion" IS NULL
    OR cc."promptVersion" IS NULL
    OR cc."kbVersion" IS NULL
  );

-- Redact pre-existing UnansweredQuestion rows with the same PII classes as
-- shared/safety/redact.ts. Idempotent: placeholders match nothing on re-run.
DO $$
DECLARE
  v_word text := '[[:alpha:]][[:alpha:].''-]*';
  v_name_stop text := 'ở|o|tại|tai|sống|song|sinh|số|so|nhà|nha|có|co|đang|dang|muốn|muon|cần|can|bị|bi|và|va|với|voi|nhưng|nhung|trồng|trong|nuôi|nuoi|làm|lam|người|nguoi|nông|nong|dân|dan';
  v_name_token text;
  v_name_phrase text;
  v_intro text;
  v_label text;
  v_title_stop text := 'ấy|ay|bảo|bao|hỏi|hoi|muốn|muon|cần|can|biết|biet|về|ve|làm|lam|trồng|trong|nuôi|nuoi|có|co|bị|bi|đang|dang|sẽ|se|đã|da|vừa|vua|mới|moi|rồi|roi|không|khong|chưa|chua|phải|phai|nên|nen|hay|hay|và|va|với|voi|cho|cho|ở|o|tại|tai|sao|vậy|vay|thì|thi|mà|ma|này|nay|kia|đó|do|gì|gi|nào|nao|thế|the|ơi|oi|ý|y|giáo|giao|sĩ|si|bộ|bo|đội|doi|nông|nong|dân|dan|con|em|bà|ba|ông|ong|chú|chu|cô|co|bác|bac|dì|di|anh|chị|chi|tôi|toi|tui';
  v_title_token text;
  v_title_phrase text;
  v_title text;
  v_addr_hard text := 'nào|nao|gì|gi|này|nay|kia|đó|do|xử|xu|thế|the|biết|biet|hỏi|hoi|muốn|muon|bảo|bao|ấy|ay|và|va|với|voi|trên|tren|dưới|duoi|tại|tai|không|khong|có|co|bị|bi|đi|di|về|ve|xuất|xuat|đời|doi';
  v_addr_soft text := 'lý|ly|cần|can|hội|hoi|viên|vien|sản|san|xá|xa|kính|kinh|xuyên|xuyen|ống|ong';
  v_addr_trailing_stop text;
  v_addr_token text := '[[:alnum:]][[:alnum:]''-]*';
  v_addr_nonstop text;
  v_addr_soft_token text;
  v_addr_trailing text;
  v_addr_phrase text;
  v_addr_kw text;
  v_addr text;
  v_addr_number text := '\m(?:số|so)\s*(?:nhà\s*)?[0-9]+[A-Za-z0-9/.-]*';
  v_addr_alley text := '\m(?:ngõ|ngo|ngách|ngach|hẻm|hem)\s*(?:số\s*)?[0-9]+[A-Za-z0-9/.-]*';
  v_sensitive text := '(?:trẻ\s*(?:nhỏ|em|con)|tre\s*(?:nho|em|con)|con\s*nhỏ|con\s*nho|người\s*cao\s*tuổi|nguoi\s*cao\s*tuoi|ông\s*bà|ong\s*ba|phụ\s*nữ\s*mang\s*thai|phu\s*nu\s*mang\s*thai|bà\s*bầu|ba\s*bau|mang\s*thai|nhóm\s*(?:người\s*)?cần\s*chú\s*ý|nhom\s*(?:nguoi\s*)?can\s*chu\s*y|\mchildren\M|\melderly\M|\mpregnant\M)';
  r record;
  nh record;
  q text;
  nq text;
BEGIN
  v_name_token := '(?!\m(?:' || v_name_stop || ')\M)' || v_word;
  v_name_phrase := v_name_token || '(?:\s+' || v_name_token || '){0,4}';
  v_intro := '(\m(?:tôi|toi|mình|minh|em|cháu|chau)\s+(?:(?:tên|ten)\s+)?(?:là|la)\s*:?\s*)(' || v_name_phrase || ')';
  v_label := '(\m(?:họ|ho)\s+(?:(?:và|va)\s+)?(?:tên|ten)\s*:?\s*(?:(?:là|la)\s+)?)(' || v_name_phrase || ')';
  v_title_token := '(?!\m(?:' || v_title_stop || ')\M)' || v_word;
  v_title_phrase := v_title_token || '(?:\s+' || v_title_token || '){0,3}';
  v_title := '\m(?:chú|chu|cô|co|bác|bac|anh|chị|chi|dì|di|ông|ong|bà|ba)\s+(?:nhà\s+)?' || v_title_phrase;
  v_addr_trailing_stop := v_addr_hard || '|cần|can';
  v_addr_nonstop := '(?!\m(?:' || v_addr_hard || '|' || v_addr_soft || ')\M)' || v_addr_token;
  v_addr_soft_token := '\m(?:' || v_addr_soft || ')\M';
  v_addr_trailing := '(?!\m(?:' || v_addr_trailing_stop || ')\M)' || v_addr_token;
  v_addr_phrase := '(?:' || v_addr_nonstop || '(?:\s+' || v_addr_trailing || '){0,3}|' || v_addr_soft_token || '(?:\s+' || v_addr_soft_token || ')?\s+' || v_addr_nonstop || '(?:\s+' || v_addr_trailing || '){0,3})';
  v_addr_kw := '\m(?:đường|duong|phố|pho|thôn|thon|xóm|xom|ấp|ap|quận|quan|huyện|huyen|thị\s*xã|thi\s*xa|phường|phuong|xã|xa)\s+';
  v_addr := '(' || v_addr_kw || ')(' || v_addr_phrase || ')';

  FOR r IN
    SELECT u.id, u.question, u."normalizedQuestion"
    FROM "UnansweredQuestion" u
  LOOP
    q := r.question;
    q := regexp_replace(q, v_intro, '\1[name]', 'gi');
    q := regexp_replace(q, v_label, '\1[name]', 'gi');
    q := regexp_replace(q, v_title, '[name]', 'gi');
    FOR nh IN
      SELECT btrim("displayName") AS name
      FROM "Household"
      WHERE length(btrim("displayName")) >= 2
    LOOP
      q := regexp_replace(
        q,
        regexp_replace(nh.name, '([.^$*+?()[\]{}|\\])', '\\\1', 'g'),
        '[name]',
        CASE WHEN nh.name ~ '\s' OR length(nh.name) >= 4 THEN 'gi' ELSE 'g' END
      );
    END LOOP;
    q := regexp_replace(q, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
    q := regexp_replace(q, '\m(?:\+?84|0)(?:[ .-]?[0-9]){9}\M', '[phone]', 'g');
    q := regexp_replace(q, v_addr_number, '[address]', 'gi');
    q := regexp_replace(q, v_addr_alley, '[address]', 'gi');
    q := regexp_replace(q, v_addr, '\1[address]', 'gi');
    q := regexp_replace(q, v_sensitive, '[sensitive_group]', 'gi');
    q := regexp_replace(q, '\m[0-9]{9,12}\M', '[id]', 'g');

    nq := lower(btrim(regexp_replace(
      translate(normalize(q, NFD), 'đĐ', 'dD'),
      E'[\\u0300-\\u036f]',
      '',
      'g'
    )));
    nq := regexp_replace(nq, '\s+', ' ', 'g');
    nq := left(nq, 400);

    IF q IS DISTINCT FROM r.question
      OR nq IS DISTINCT FROM r."normalizedQuestion" THEN
      UPDATE "UnansweredQuestion"
      SET question = q, "normalizedQuestion" = nq
      WHERE id = r.id;
    END IF;
  END LOOP;
END
$$;
