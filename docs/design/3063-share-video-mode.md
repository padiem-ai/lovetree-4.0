# #3063 공유 링크를 방식마다 하나씩

이 문서는 적용 초안이다. 여기 SQL 은 운영에 적용하지 않는다. `server/db/schema.sql` 과 `server/db/migrations/` 에는 넣지 않는다. 그 폴더가 바뀌면 운영 자동 배포가 멈춘다.

## 정한 방식

트리마다 진행 중인 주인 링크를 방식별로 하나씩, 모두 둘까지 둔다.

- `memo`: 지금 방식. 칸이 없거나 비어 있으면 이 방식이다. 메모는 트리의 memoOpen 을 그대로 따른다.
- `video`: 영상만. 트리가 memoOpen 이어도 공개로 읽는 메모를 빼 준다.

이미 만든 링크는 주소를 바꾸지 않고 지금 방식(memo)으로 남긴다. 한쪽을 취소해도 다른 쪽은 그대로다. 트리를 비공개로 돌리거나, 숨김·정지·영구 정지·강제 탈퇴로 막히면 두 주소 모두 지금 공개 규칙을 따른다. 비공개여도 링크 자체로 여는 읽기·방문은 지금처럼 열리고, 전용 값·공유 상태·소셜은 403 이다. 숨김과 정지 종류는 두 주소 모두 404 다. 링크 취소는 그 주소만 410 이다.

서버가 새로 만드는 같은 방식의 두 번째 진행 중 링크는 409 `share_mode_taken` 이다. 직접 넣어 둔 옛 행은 건드리지 않는다. 방식 칸이 없는 서버에서 영상만 만들기는 503 `share_mode_unavailable` 이고, 메모 방식 만들기는 진행 중인 링크가 이미 있으면 막는다.

## 칸

`lovetree_shares.mode text NOT NULL DEFAULT 'memo'`, 값은 `memo` 또는 `video`.

트리마다 자동 행 하나인 `lovetree_shares_auto_unique_idx` 는 바꾸지 않는다. 자동 행은 새로 만들지 않는다.

주인 행에는 원래 트리마다 하나라는 고유 제약이 없다. 진행 중 주인 행이 방식마다 하나인 고유 색인은, 아래 확인에서 같은 방식의 중복이 0일 때만 더한다. 중복이 있으면 색인은 만들지 않고 서버 검사만 둔다.

방식 칸을 넣은 뒤 프로세스를 다시 띄워야 둘러보기 정렬이 영상만 링크보다 메모 링크를 앞에 둔다. 칸이 있는지 살펴 본 결과는 프로세스 안에 남기 때문이다. 칸이 없으면 지금과 같은 정렬이다.

## 적용 순서

1. 적용 앞 확인. 진행 중인 주인 링크가 트리에 둘 이상인 곳을 본다. 주소는 바꾸지 않는다.

```sql
SELECT product_id, subject_id, tree_id, count(*) AS n
FROM lovetree_shares
WHERE status = 'active' AND origin = 'owner'
GROUP BY 1, 2, 3
HAVING count(*) > 1;
```

2. 칸과 값 검사. 기존 행은 기본값 `memo` 가 채워진다. 행을 고치는 UPDATE 는 하지 않는다.

```sql
ALTER TABLE lovetree_shares
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'memo';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_shares_mode_check') THEN
    ALTER TABLE lovetree_shares
      ADD CONSTRAINT lovetree_shares_mode_check CHECK (mode IN ('memo', 'video'));
  END IF;
END
$$;
```

3. 같은 방식 중복 확인. 0행일 때만 다음 색인을 만든다.

```sql
SELECT product_id, subject_id, tree_id, mode, count(*) AS n
FROM lovetree_shares
WHERE status = 'active' AND origin = 'owner'
GROUP BY 1, 2, 3, 4
HAVING count(*) > 1;
```

```sql
CREATE UNIQUE INDEX IF NOT EXISTS lovetree_shares_owner_mode_unique_idx
  ON lovetree_shares (product_id, subject_id, tree_id, mode)
  WHERE status = 'active' AND origin = 'owner';
```

4. 적용 뒤 확인.

```sql
SELECT column_name, column_default, is_nullable
FROM information_schema.columns
WHERE table_name = 'lovetree_shares' AND column_name = 'mode';

SELECT mode, count(*) FROM lovetree_shares GROUP BY 1 ORDER BY 1;

SELECT indexname FROM pg_indexes
WHERE tablename = 'lovetree_shares'
  AND indexname IN ('lovetree_shares_owner_mode_unique_idx', 'lovetree_shares_auto_unique_idx');
```

`mode` 는 `NOT NULL`, 기본값 `memo` 이다. 기존 행 집계는 `memo` 만 나와야 한다. 자동 행 색인은 그대로다. 주인 방식 색인은 3번이 0행이었을 때만 있다.

## 되돌리기

색인을 만들었으면 색인부터 없애고, 값 검사, 칸 순서로 되돌린다.

```sql
DROP INDEX IF EXISTS lovetree_shares_owner_mode_unique_idx;
ALTER TABLE lovetree_shares DROP CONSTRAINT IF EXISTS lovetree_shares_mode_check;
ALTER TABLE lovetree_shares DROP COLUMN IF EXISTS mode;
```

되돌린 뒤 확인.

```sql
SELECT column_name FROM information_schema.columns
WHERE table_name = 'lovetree_shares' AND column_name = 'mode';

SELECT indexname FROM pg_indexes
WHERE indexname = 'lovetree_shares_auto_unique_idx';
```

`mode` 칸 조회는 0행이다. 자동 행 색인은 남아 있다.

## 적용 앞 서버와 적용 뒤 서버

- 새 서버 + 칸 없음: 메모 방식 INSERT 는 지금 칸 목록 그대로다. 영상만 INSERT 는 칸이 없으면 503 으로 끝내고, 그 거래는 롤백된다. 읽기는 칸이 없으면 memo 로 본다.
- 옛 서버 + 칸 있음: 옛 INSERT 는 mode 를 넣지 않으므로 기본값 `memo` 가 들어간다. 옛 읽기는 늘어난 칸을 쓰지 않는다.
- 칸을 넣은 뒤에는 서버 프로세스를 다시 띄운다. 띄우기 전에는 둘러보기 정렬이 칸이 없을 때의 순서를 유지할 수 있다.

운영에는 이 초안을 적용하지 않는다.
