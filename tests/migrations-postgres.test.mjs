import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createTranslationRepo } from '../server/db/translations-postgres.js';
import { createDiscoverListing } from '../server/db/discover-postgres.js';
import { createDiscoverProjectionRepo } from '../server/db/discover-projection-postgres.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createPool } from '../server/db/postgres.js';
import { createAccountSeenRepo } from '../server/db/account-seen-postgres.js';
import { createAdminCustomersRepo } from '../server/db/admin-customers-postgres.js';
import { createStatsRepo } from '../server/db/stats-postgres.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { createShareShowPendingRepo } from '../server/db/share-show-pending-postgres.js';
import { createVideoAutoTagsRepo, VIDEO_AUTO_TAG_RETRY_MS } from '../server/db/video-auto-tags-postgres.js';
import { b14WireKey, SCOUT_CATALOG_VERSION } from '../server/scout-draft.js';

/**
 * 실제 PostgreSQL에서만 도는 migration 실행 시험.
 * 빈 DB에 schema.sql + migrations/*.sql 을 순서대로 적용하고,
 * 한 번 더 적용(재실행 안전성)해도 같은 결과가 되는지 확인한다.
 * LOVETREE_TEST_DATABASE_URL이 없으면 스킵한다 —
 * CI의 migration job은 skip을 실패로 다루므로 여기 테스트가 건너뛴 채 통과하지 못한다.
 */
const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : '격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';

const MIGRATIONS_DIR = fileURLToPath(new URL('../server/db/migrations/', import.meta.url));
const SCHEMA_PATH = fileURLToPath(new URL('../server/db/schema.sql', import.meta.url));

async function listMigrationFiles() {
  const names = await readdir(MIGRATIONS_DIR);
  return names
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => fileURLToPath(new URL(`../server/db/migrations/${name}`, import.meta.url)));
}

async function applyAllMigrations(pool) {
  for (const file of await listMigrationFiles()) {
    const sql = await readFile(file, 'utf8');
    await pool.query(sql);
  }
}

// 2026-11-30 공개 아이디(핸들) 표 — 이전 파일이 표를 만들고, 되돌리기·재적용이 같은 모양으로 돌아온다.
test('핸들 표: 마이그레이션 재실행에 같고, 같은 핸들은 겹치지 않으며, 되돌리기 뒤 다시 적용된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-handle-' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    const migration = await readFile(new URL('../server/db/migrations/account-handles-261130.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/account-handles-261130-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    // #3213: 그 뒤의 마이그레이션이 캐릭터 칸을 더한다. 빈 DB 든 schema.sql 을 적용한 DB 든 같은 모양이 되게 여기서도 적용한다.
    await pool.query(await readFile(new URL('../server/db/migrations/account-handles-character-261225.sql', import.meta.url), 'utf8'));
    const columns = await pool.query(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_account_handles' ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map(value => value.column_name), ['product_id', 'subject_id', 'handle', 'source', 'created_at', 'changed_at', 'character_id']);
    const index = await pool.query(`SELECT indexdef FROM pg_indexes WHERE tablename = 'lovetree_account_handles' AND indexname = 'lovetree_account_handles_handle_key'`);
    assert.match(String(index.rows[0]?.indexdef), /lower\(handle\)/, '대소문자 무시 unique 색인이 있어야 한다');

    await pool.query(
      `INSERT INTO lovetree_account_handles (product_id, subject_id, handle, source)
       VALUES ($1, 'owner-a', 'gardener_4821', 'random')`,
      [productId]
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO lovetree_account_handles (product_id, subject_id, handle, source)
         VALUES ($1, 'owner-b', 'gardener_4821', 'chosen')`,
        [productId]
      ),
      /unique|duplicate/i,
      '같은 핸들은 다른 계정도 쓸 수 없다'
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO lovetree_account_handles (product_id, subject_id, handle, source)
         VALUES ($1, 'owner-c', 'Bad-Handle', 'chosen')`,
        [productId]
      ),
      /check|violates/i,
      '모양을 벗어난 핸들은 저장되지 않는다'
    );

    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    assert.equal((await pool.query(`SELECT to_regclass('public.lovetree_account_handles') AS t`)).rows[0].t, null);
    await pool.query(migration);
    assert.ok((await pool.query(`SELECT to_regclass('public.lovetree_account_handles') AS t`)).rows[0].t, '다시 적용하면 표가 돌아온다');
  } finally {
    await pool.query('DELETE FROM lovetree_account_handles WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

test('#1211: 기존 답글 표에 수신 마이그레이션만 두 번 적용할 수 있다',{skip},async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:1});
  const schema='ingest_'+randomUUID().replaceAll('-','');
  try{
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET LOCAL search_path TO ${schema}`);
      await client.query('CREATE TABLE lovetree_feedback_replies (id bigint PRIMARY KEY)');
      await client.query('INSERT INTO lovetree_feedback_replies(id) VALUES (1)');
      const sql=await readFile(new URL('../server/db/migrations/feedback-ingest-261123.sql',import.meta.url),'utf8');
      await client.query(sql);await client.query(sql);
      assert.equal((await client.query('SELECT ops_reply_id FROM lovetree_feedback_replies WHERE id=1')).rows[0].ops_reply_id,null);
      assert.equal((await client.query('INSERT INTO lovetree_feedback_ingest_events(product_id,event_key) VALUES ($1,$2) RETURNING event_key',['lt','ops_migration_123456'])).rows[0].event_key,'ops_migration_123456');
    }finally{await client.query('ROLLBACK');client.release();}
  }finally{await pool.end();}
});

test('member-tiers-plus-pro-max migration widens an old beta-only CHECK idempotently; rollback refuses while plus/pro/max rows exist', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-tiers-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const insertTier = (subjectId, tier) => pool.query(
    'INSERT INTO lovetree_product_tiers (product_id, subject_id, tier) VALUES ($1, $2, $3)',
    [productId, subjectId, tier],
  );
  try {
    const widen = await readFile(new URL('../server/db/migrations/member-tiers-plus-pro-max-261211.sql', import.meta.url), 'utf8');
    const widenBack = await readFile(new URL('../server/db/rollbacks/member-tiers-plus-pro-max-261211-rollback.sql', import.meta.url), 'utf8');
    await pool.query('DROP TABLE IF EXISTS lovetree_product_tiers');
    await pool.query(`
      CREATE TABLE lovetree_product_tiers (
        product_id text NOT NULL,
        subject_id text NOT NULL,
        tier text NOT NULL CHECK (tier IN ('beta')),
        granted_by text,
        expires_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (product_id, subject_id)
      )`);
    await insertTier('subject-old-beta', 'beta');
    await assert.rejects(insertTier('subject-plus', 'plus'), /lovetree_product_tiers_tier_check/);
    await pool.query(widen);
    await pool.query(widen); // 두 번째 실행도 오류 없이 지나간다
    await insertTier('subject-plus', 'plus');
    await insertTier('subject-pro', 'pro');
    await insertTier('subject-max', 'max');
    const tiers = await pool.query(
      'SELECT subject_id, tier FROM lovetree_product_tiers WHERE product_id = $1 ORDER BY subject_id',
      [productId],
    );
    assert.deepEqual(tiers.rows, [
      { subject_id: 'subject-max', tier: 'max' },
      { subject_id: 'subject-old-beta', tier: 'beta' },
      { subject_id: 'subject-plus', tier: 'plus' },
      { subject_id: 'subject-pro', tier: 'pro' },
    ]);
    await assert.rejects(pool.query(widenBack), /plus\/pro\/max 행이/);
    await pool.query(
      "DELETE FROM lovetree_product_tiers WHERE product_id = $1 AND tier IN ('plus', 'pro', 'max')",
      [productId],
    );
    await pool.query(widenBack);
    await pool.query(widenBack); // 되돌리기도 두 번 안전하다
    await assert.rejects(insertTier('subject-plus', 'plus'), /lovetree_product_tiers_tier_check/);
    const surviving = await pool.query(
      'SELECT tier FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2',
      [productId, 'subject-old-beta'],
    );
    assert.deepEqual(surviving.rows, [{ tier: 'beta' }]);
  } finally {
    await pool.query('DROP TABLE IF EXISTS lovetree_product_tiers').catch(() => {});
    await pool.end();
  }
});

test('migrations apply cleanly to empty DB and are re-runnable', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  try {
    // 빈 DB에 migrations 전체를 순서대로 적용 (schema.sql 선행 — migrations는 기존 테이블을 가정한다)
    const schemaSql = await readFile(SCHEMA_PATH, 'utf8');
    await pool.query(schemaSql);
    await applyAllMigrations(pool);

    const ingestColumns=await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name='lovetree_feedback_ingest_events' ORDER BY ordinal_position`);
    assert.deepEqual(ingestColumns.rows.map(row=>row.column_name),['product_id','event_key','created_at']);
    const replyIdColumn=await pool.query(`SELECT data_type FROM information_schema.columns WHERE table_name='lovetree_feedback_replies' AND column_name='ops_reply_id'`);
    assert.equal(replyIdColumn.rows[0]?.data_type,'text');
    const ingestProduct='lt-migrate-'+randomUUID();
    const insertIngest='INSERT INTO lovetree_feedback_ingest_events(product_id,event_key) VALUES ($1,$2)';
    await pool.query(insertIngest,[ingestProduct,'ops_migration_123456']);
    await assert.rejects(pool.query(insertIngest,[ingestProduct,'ops_migration_123456']),e=>e.code==='23505');
    await assert.rejects(pool.query(insertIngest,[ingestProduct,'short']),e=>e.code==='23514');

    // 재실행 안전성: 두 번째 적용도 실패 없이 같은 상태여야 한다
    await pool.query(schemaSql);
    await applyAllMigrations(pool);

    // 운영 DB 상태와 동등한 결과 확인:
    // ① 반응 CHECK: heart/like/love/laugh/wow/sad/angry 7종
    const check = await pool.query(
      `SELECT pg_get_constraintdef(oid) AS def
         FROM pg_constraint
        WHERE conname = 'lovetree_community_reactions_kind_check'`
    );
    assert.equal(check.rows.length, 1, '반응 kind CHECK가 존재해야 한다');
    const def = String(check.rows[0].def);
    for (const kind of ['heart', 'like', 'love', 'laugh', 'wow', 'sad', 'angry']) {
      assert.match(def, new RegExp(kind), `CHECK에 ${kind}가 포함돼야 한다: ${def}`);
    }

    // ② 댓글 edited_at 칸 존재
    const col = await pool.query(
      `SELECT data_type
         FROM information_schema.columns
        WHERE table_name = 'lovetree_community_comments' AND column_name = 'edited_at'`
    );
    assert.equal(col.rows.length, 1, 'lovetree_community_comments.edited_at 칸이 있어야 한다');
    assert.equal(col.rows[0].data_type, 'timestamp with time zone');

    // ③ 신규 kind 삽입이 허용되고, 허용 외 kind는 거부される (CHECK가 실제로 동작)
    const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    const productId = ('lt-' + tag).slice(0, 32);
    const shareId = ('s' + tag).padEnd(24, 'x').slice(0, 24);
    await pool.query(
      `INSERT INTO lovetree_shares(product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, discoverable)
       VALUES ($1, $2, 'owner', 'tree', 'moment', 'book', true)`,
      [productId, shareId]
    );
    await pool.query(
      `INSERT INTO lovetree_community_reactions(product_id, share_id, subject_id, kind)
       VALUES ($1, $2, 'reader', 'wow')`,
      [productId, shareId]
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO lovetree_community_reactions(product_id, share_id, subject_id, kind)
         VALUES ($1, $2, 'reader', 'not-allowed')`,
        [productId, shareId]
      ),
      /check|violates/i
    );

    // ③-2 #1098 2단계: 반응·댓글 표의 대상 칸(덧붙이기만) — 기존 방식 INSERT는 'tree'로 채워지고,
    // 순간 행은 대상 조합이 PK/유일 제약으로 하나만 남는다(같은 요청 두 번 막기). 신고 표에는
    // 순간 댓글 신고가 어떤 댓글인지 comment_id 칸으로 남는다.
    const targetColumns = await pool.query(
      `SELECT table_name, column_name
         FROM information_schema.columns
        WHERE table_name IN ('lovetree_community_reactions','lovetree_community_comments')
          AND column_name IN ('target_kind','moment_id')
        ORDER BY table_name, column_name`
    );
    assert.equal(targetColumns.rows.length, 4, '반응·댓글 표에 대상 칸(target_kind·moment_id)이 있어야 한다');
    const reportColumn = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'lovetree_community_reports' AND column_name = 'comment_id'`
    );
    assert.equal(reportColumn.rows.length, 1, '신고 표에 comment_id 칸이 있어야 한다(순간 댓글 신고용)');
    const momentPrimaryKey = await pool.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conname = 'lovetree_community_reactions_pkey'`
    );
    assert.match(String(momentPrimaryKey.rows[0]?.def), /moment_id/, '반응 PK는 moment_id를 포함해야 한다');
    const seededTreeRow = await pool.query(
      `INSERT INTO lovetree_community_reactions(product_id, share_id, subject_id, kind)
       VALUES ($1, $2, 'reader', 'heart') RETURNING target_kind, moment_id`,
      [productId, shareId]
    );
    assert.equal(seededTreeRow.rows[0].target_kind, 'tree', '기존 방식 INSERT(대상 칸 없음)는 tree로 채워진다');
    assert.equal(seededTreeRow.rows[0].moment_id, '');
    await pool.query(
      `INSERT INTO lovetree_community_reactions(product_id, share_id, subject_id, kind, target_kind, moment_id)
       VALUES ($1, $2, 'reader', 'heart', 'moment', 'm1')`,
      [productId, shareId]
    );
    const momentReplay = await pool.query(
      `INSERT INTO lovetree_community_reactions(product_id, share_id, subject_id, kind, target_kind, moment_id)
       VALUES ($1, $2, 'reader', 'heart', 'moment', 'm1') ON CONFLICT DO NOTHING`,
      [productId, shareId]
    );
    assert.equal(momentReplay.rowCount, 0, '같은 대상의 반응 재삽입은 무시되어야 한다(한 칸)');
    await assert.rejects(
      pool.query(
        `INSERT INTO lovetree_community_reactions(product_id, share_id, subject_id, kind, target_kind, moment_id)
         VALUES ($1, $2, 'reader', 'heart', 'moment', '')`,
        [productId, shareId]
      ),
      /check|violates/i,
      '순간 행에 빈 moment_id는 받지 않는다'
    );
    const commentInsert = `INSERT INTO lovetree_community_comments(product_id, comment_id, share_id, subject_id, body, client_key, target_kind, moment_id)
      VALUES ($1, $2, $3, 'reader', $4, $5, $6, $7)`;
    await pool.query(commentInsert, [productId, 'c-tree', shareId, '트리 댓글', 'dup-key', 'tree', '']);
    await pool.query(commentInsert, [productId, 'c-moment', shareId, '순간 댓글', 'dup-key', 'moment', 'm1']);
    await assert.rejects(
      pool.query(commentInsert, [productId, 'c-moment-2', shareId, '같은 순간 같은 키', 'dup-key', 'moment', 'm1']),
      /duplicate|unique/i,
      '같은 대상·같은 키의 댓글은 한 행만 허용된다'
    );
    // ③-3 옛 3칸 유일 제약(UNIQUE (product_id, subject_id, client_key))은 남아 있으면 안 된다.
    //    새로 깐 DB에서는 애초에 없어 이 단정이 자명하지만, 기존 표를 업그레이드하는 경로(아래 옛 모양 시험)가
    //    진짜 검증이다. 여기서는 재적용 안전성까지 함께 단정한다.
    const legacyUnique = await pool.query(
      `SELECT conname FROM pg_constraint
        WHERE conrelid = 'lovetree_community_comments'::regclass AND contype = 'u'
          AND pg_get_constraintdef(oid) ~ '^UNIQUE \\(product_id, subject_id, client_key\\)$'`
    );
    assert.equal(legacyUnique.rows.length, 0, '옛 3칸 유일 제약은 지워져야 한다(남으면 같은 키의 트리·순간 댓글이 충돌한다)');

    // ③-2-2 #1846 2단계: 답글의 부모 칸(parent_id) — 비어 있으면 일반 댓글이고, 같은 표의 부모 댓글을
    // 가리킨다. 없는 부모는 받지 않고, 기존 행은 그대로 비어 있다(자기 자신도 부모가 될 수 없다).
    const parentColumn = await pool.query(
      `SELECT data_type, is_nullable FROM information_schema.columns
        WHERE table_schema='public' AND table_name='lovetree_community_comments' AND column_name='parent_id'`
    );
    assert.equal(parentColumn.rows.length, 1, '댓글 표에 parent_id 칸이 있어야 한다');
    assert.equal(parentColumn.rows[0].data_type, 'text');
    assert.equal(parentColumn.rows[0].is_nullable, 'YES');
    assert.equal(
      (await pool.query(`SELECT parent_id FROM lovetree_community_comments WHERE product_id=$1 AND comment_id='c-tree'`, [productId])).rows[0].parent_id,
      null,
      '기존 댓글은 parent_id가 비어 있다(일반 댓글)'
    );
    const replyInsert = `INSERT INTO lovetree_community_comments(product_id, comment_id, share_id, subject_id, body, client_key, target_kind, moment_id, parent_id)
      VALUES ($1, $2, $3, 'reader', $4, $5, $6, $7, $8)`;
    await pool.query(replyInsert, [productId, 'c-reply', shareId, '답글', 'reply-key', 'tree', '', 'c-tree']);
    await assert.rejects(
      pool.query(replyInsert, [productId, 'c-reply-missing', shareId, '없는 부모', 'reply-key-2', 'tree', '', 'missing-parent']),
      /foreign key|violates/i,
      '없는 부모 댓글은 받지 않는다'
    );
    await assert.rejects(
      pool.query(replyInsert, [productId, 'c-reply-self', shareId, '자기 자신', 'reply-key-3', 'tree', '', 'c-reply-self']),
      /check|violates|foreign key/i,
      '자기 자신을 부모로 두지 못한다'
    );

    // ③-4 #1098 3단계: 내 소식 읽음 시각 표(새 표 — 덧붙이기만). 계정당 한 줄이고 기존 표는 한 칸도 바뀌지 않는다.
    const readColumns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_community_my_news_reads'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(readColumns.rows.map((row) => row.column_name),
      ['product_id', 'subject_id', 'last_read_at', 'updated_at'], '내 소식 읽음 표의 칸이 있어야 한다');
    const readUpsert = `INSERT INTO lovetree_community_my_news_reads(product_id, subject_id, last_read_at)
      VALUES ($1, $2, $3::timestamptz)
      ON CONFLICT (product_id, subject_id) DO UPDATE
        SET last_read_at = GREATEST(lovetree_community_my_news_reads.last_read_at, EXCLUDED.last_read_at), updated_at = now()
      RETURNING last_read_at`;
    await pool.query(readUpsert, [productId, 'news-subject', '2026-11-21T00:00:00Z']);
    const replayedRead = await pool.query(readUpsert, [productId, 'news-subject', '2026-11-21T09:00:00Z']);
    assert.equal(replayedRead.rows[0].last_read_at.toISOString(), '2026-11-21T09:00:00.000Z', '같은 계정의 다시 읽음은 시각을 앞으로 옮긴다');
    const readRows = await pool.query(
      'SELECT count(*)::int AS n FROM lovetree_community_my_news_reads WHERE product_id = $1 AND subject_id = $2',
      [productId, 'news-subject']
    );
    assert.equal(readRows.rows[0].n, 1, '계정별 마지막 읽은 시각은 한 줄만 저장된다');

    // ④ 계정 이메일: 표가 스키마에 있고, 같은 계정에 다시 쓰면 덮어쓴다(업서트).
    const emailColumns = await pool.query(
      `SELECT column_name, is_nullable, data_type
         FROM information_schema.columns
        WHERE table_name = 'lovetree_account_emails'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(
      emailColumns.rows.map((row) => ({ column: row.column_name, nullable: row.is_nullable, type: row.data_type })),
      [
        { column: 'product_id', nullable: 'NO', type: 'text' },
        { column: 'subject_id', nullable: 'NO', type: 'text' },
        { column: 'email', nullable: 'NO', type: 'text' },
        { column: 'updated_at', nullable: 'NO', type: 'timestamp with time zone' },
        // 2026-11-15 (#655 2차): created_at = 러브트리 첫 로그인 시각(가입일)
        { column: 'created_at', nullable: 'NO', type: 'timestamp with time zone' }
      ],
      'lovetree_account_emails 컬럼이 스키마대로다'
    );
    await pool.query(
      `INSERT INTO lovetree_account_emails (product_id, subject_id, email) VALUES ($1, $2, $3)
       ON CONFLICT (product_id, subject_id) DO UPDATE SET email = EXCLUDED.email`,
      [productId, 'sub_owner', 'First@Example.test']
    );
    await pool.query(
      `INSERT INTO lovetree_account_emails (product_id, subject_id, email) VALUES ($1, $2, $3)
       ON CONFLICT (product_id, subject_id) DO UPDATE SET email = EXCLUDED.email`,
      [productId, 'sub_owner', 'second@example.test']
    );
    const emailRow = await pool.query(
      'SELECT email FROM lovetree_account_emails WHERE product_id = $1 AND subject_id = $2',
      [productId, 'sub_owner']
    );
    assert.equal(emailRow.rows[0].email, 'second@example.test');

    // ⑤-1 역할 CHECK 가 시험 계정 표식 'tester' 를 받는다(#671). 그 밖의 값은 거부한다.
    await pool.query(
      `INSERT INTO lovetree_product_roles(product_id, subject_id, role) VALUES ($1, 'sub_tester', 'tester')`,
      [productId]
    );
    await assert.rejects(
      pool.query(`INSERT INTO lovetree_product_roles(product_id, subject_id, role) VALUES ($1, 'sub_bad', 'tester_x')`, [productId]),
      /check|violates/i
    );
    await pool.query('DELETE FROM lovetree_product_roles WHERE product_id = $1', [productId]);

    // ⑤ 첫 로그인 시각은 한 번만 찍힌다 (#655 2차). 두 번째 로그인은 updated_at 만 바꾼다.
    const accountRepo = createAccountRepo(pool);
    const loginSubject = 'sub_login';
    await accountRepo.upsertEmail({ productId, subjectId: loginSubject, email: 'first@example.test' });
    const first = (await pool.query(
      'SELECT email, created_at, updated_at FROM lovetree_account_emails WHERE product_id = $1 AND subject_id = $2',
      [productId, loginSubject]
    )).rows[0];
    await new Promise((resolve) => setTimeout(resolve, 20));
    await accountRepo.upsertEmail({ productId, subjectId: loginSubject, email: 'second@example.test' });
    const second = (await pool.query(
      'SELECT email, created_at, updated_at FROM lovetree_account_emails WHERE product_id = $1 AND subject_id = $2',
      [productId, loginSubject]
    )).rows[0];
    assert.equal(second.email, 'second@example.test');
    assert.equal(second.created_at.getTime(), first.created_at.getTime(), 'created_at(가입일)은 그대로여야 한다');
    assert.ok(second.updated_at.getTime() > first.updated_at.getTime(), 'updated_at 은 두 번째 로그인 시각으로 바뀐다');
  } finally {
    await pool.end();
  }
});

// 기존 행 채우기: created_at 칸이 생기기 전에 있던 계정은 그 계정의 가장 이른 흔적으로 한 번 채운다.
// 흔적(문서 안 트리·순간 createdAt, 공유 행 시각, 고객 글 시각)이 하나도 없으면 updated_at 을 쓴다.
const CREATED_AT_MIGRATION = 'account-emails-created-at-261115.sql';

test('계정 가입일 채우기: 기존 행은 가장 이른 흔적으로, 근거가 없으면 updated_at 으로 채운다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    // 이 migration 만 빼고 적용한 뒤, 칸이 생기기 전 상태를 만든다.
    const pending = fileURLToPath(new URL(`../server/db/migrations/${CREATED_AT_MIGRATION}`, import.meta.url));
    for (const file of await listMigrationFiles()) {
      if (file !== pending) await pool.query(await readFile(file, 'utf8'));
    }
    await pool.query('ALTER TABLE lovetree_account_emails DROP COLUMN IF EXISTS created_at');

    const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    const productId = ('lt-' + tag).slice(0, 32);
    const docSubject = 'sub_doc', shareSubject = 'sub_share', feedbackSubject = 'sub_feedback', emptySubject = 'sub_empty';
    const doc = {
      version: 1,
      trees: [{
        id: 't1', createdAt: '2026-03-02T00:00:00.000Z', title: '나무', moments: [
          { id: 't1-m0', createdAt: '2026-03-09T00:00:00.000Z' },
          { id: 't1-m1', createdAt: '2026-03-05T00:00:00.000Z' }
        ]
      }]
    };
    await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3::jsonb)', [productId, docSubject, JSON.stringify(doc)]);
    await pool.query(
      `INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,created_at)
       VALUES($1,$2,$3,'t2','t2-m0','book','2026-06-01T00:00:00.000Z')`,
      [productId, ('s' + tag + 'x'.repeat(24)).slice(0, 24), shareSubject]
    );
    await pool.query(
      `INSERT INTO lovetree_feedback(product_id,subject_id,kind,category,body,created_at)
       VALUES($1,$2,'opinion','bug','글','2026-04-04T00:00:00.000Z')`,
      [productId, feedbackSubject]
    );
    for (const [subjectId, updatedAt] of [[docSubject, '2026-09-09T00:00:00.000Z'], [shareSubject, '2026-09-09T00:00:00.000Z'], [feedbackSubject, '2026-09-09T00:00:00.000Z'], [emptySubject, '2026-07-07T00:00:00.000Z']]) {
      await pool.query(
        `INSERT INTO lovetree_account_emails(product_id,subject_id,email,updated_at) VALUES($1,$2,$3,$4)`,
        [productId, subjectId, subjectId + '@example.test', updatedAt]
      );
    }

    await pool.query(await readFile(pending, 'utf8'));
    const rows = new Map((await pool.query(
      'SELECT subject_id, created_at, updated_at FROM lovetree_account_emails WHERE product_id = $1',
      [productId]
    )).rows.map((row) => [row.subject_id, row]));
    // 문서 안 트리(03-02)·순간(03-05) 중 가장 이른 03-02 이 updated_at(09-09)보다 이르다.
    assert.equal(rows.get(docSubject).created_at.toISOString(), '2026-03-02T00:00:00.000Z');
    assert.equal(rows.get(shareSubject).created_at.toISOString(), '2026-06-01T00:00:00.000Z');
    assert.equal(rows.get(feedbackSubject).created_at.toISOString(), '2026-04-04T00:00:00.000Z');
    // 흔적이 하나도 없으면 지금 updated_at 을 쓴다(근거 없이 더 이른 시각을 지어내지 않는다).
    assert.equal(rows.get(emptySubject).created_at.toISOString(), '2026-07-07T00:00:00.000Z');
    assert.equal(rows.get(emptySubject).updated_at.toISOString(), '2026-07-07T00:00:00.000Z');
  } finally {
    await pool.end();
  }
});

// 2026-11-16 대표 결정: 둘러보기 소개 기본 꺼짐. 지금 둘러보기에 나오던 트리(active + moment_count>=3
// + auto/discoverable + 비공개 아님 + 숨김 없음)만 켜짐으로 채운다 — 재실행 안전, 고객 데이터 불변.
const DISCOVER_MIGRATION = 'tree-discover-optin-261116.sql';

test('둘러보기 소개 백필: 나오던 트리만 켜짐으로 채우고 재실행에도 같다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const pending = fileURLToPath(new URL(`../server/db/migrations/${DISCOVER_MIGRATION}`, import.meta.url));
    for (const file of await listMigrationFiles()) {
      if (file !== pending) await pool.query(await readFile(file, 'utf8'));
    }
    const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    const productId = ('lt-' + tag).slice(0, 32);
    const sid = (p) => (p + tag).padEnd(24, 'x').slice(0, 24);
    const share = (p, subjectId, treeId, momentCount, origin = 'auto') => pool.query(
      `INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,origin,moment_count)
       VALUES($1,$2,$3,$4,$5,'book',$6,$7)`,
      [productId, sid(p), subjectId, treeId, treeId + '-m0', origin, momentCount]
    );
    // 옛 규칙에서 나오던 트리: auto 3개 / 옛 스위치 행 3개 / auto 3개(공개) — 셋 다 켜짐으로 채운다.
    // 나오지 않던 트리: 2개(tree-c)·비공개(tree-e) — 채우지 않는다. (옛 규칙에는 트리별 '꺼짐'이 없었다.)
    await share('sa', 'own-a', 'tree-a', 3);
    await share('sb', 'own-b', 'tree-b', 3, 'owner');
    await pool.query(`UPDATE lovetree_shares SET discoverable=true WHERE product_id=$1 AND share_id=$2`, [productId, sid('sb')]);
    await share('sc', 'own-c', 'tree-c', 2);
    await share('sd', 'own-d', 'tree-d', 3);
    await share('se', 'own-e', 'tree-e', 3);
    await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES($1,'own-e','tree-e','private')`, [productId]);
    const discoverRows = async () => new Map((await pool.query(
      'SELECT subject_id, tree_id FROM lovetree_tree_discover WHERE product_id=$1 AND discover=true', [productId]
    )).rows.map((row) => [row.subject_id + '/' + row.tree_id, true]));

    await pool.query(await readFile(pending, 'utf8'));
    let filled = await discoverRows();
    assert.deepEqual([...filled.keys()].sort(), ['own-a/tree-a', 'own-b/tree-b', 'own-d/tree-d'], '나오던 트리만 켜짐으로 채운다(2개·비공개는 그대로)');
    // 재실행 안전: 다시 돌려도 같은 상태(중복 행 없음).
    await pool.query(await readFile(pending, 'utf8'));
    filled = await discoverRows();
    assert.deepEqual([...filled.keys()].sort(), ['own-a/tree-a', 'own-b/tree-b', 'own-d/tree-d'], '재실행해도 같은 상태다');
  } finally {
    await pool.end();
  }
});

// 2026-11-30 #1813 새 트리는 나만 보기: 자동 공유 행을 거두고(주인 행으로 바꾸는 것은 소개 켠 트리만), 공개 행은 옛 공개 트리에만 넣는다.
const PRIVATE_DEFAULT_MIGRATION = 'tree-private-default-261130.sql';

test('나만 보기 기본 전환(#1813): 자동 행은 소개 켠 것만 주인 행으로, 나머지는 거두고, 공개 행은 옛 공개 트리에만 넣는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  // 공유 테이블을 함께 쓰는 다른 시험을 건드리지 않도록 이 시험만의 스키마에서 돌린다(migration 은 전역 문장이다).
  const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  const schema = ('mig_' + tag).replace(/[^a-z0-9_]/g, '').slice(0, 40);
  try {
    await pool.query(`CREATE SCHEMA ${schema}`);
    await pool.query(`SET search_path TO ${schema}`);
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const pending = fileURLToPath(new URL(`../server/db/migrations/${PRIVATE_DEFAULT_MIGRATION}`, import.meta.url));
    for (const file of await listMigrationFiles()) {
      if (file !== pending) await pool.query(await readFile(file, 'utf8'));
    }
    const productId = ('lt-' + tag).slice(0, 32);
    const sid = (p) => (p + tag).padEnd(24, 'x').slice(0, 24);
    const share = (p, subjectId, treeId, origin, status = 'active') => pool.query(
      `INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,origin,status,moment_count,revoked_at)
       VALUES($1,$2,$3,$4,$5,'book',$6,$7,3,$8)`,
      [productId, sid(p), subjectId, treeId, treeId + '-m0', origin, status, status === 'revoked' ? '2026-01-01T00:00:00Z' : null]
    );
    // a: 소개 켠 자동 행 → 주인 행으로 바꾸고 공개 행을 넣는다.
    await share('sa', 'own-a', 'tree-a', 'auto');
    await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,'own-a','tree-a',true)`, [productId]);
    // b: 소개 없는 자동 행 → 거둔다(공개 행 없음).
    await share('sb', 'own-b', 'tree-b', 'auto');
    // c: 자동 행과 주인 행이 함께 살아 있다 → 자동 행을 거두고 주인 행을 남기며 공개 행을 넣는다.
    await share('sc1', 'own-c', 'tree-c', 'auto');
    await share('sc2', 'own-c', 'tree-c', 'owner');
    // d: 주인 행만 있다 → 공개 행을 넣는다.
    await share('sd', 'own-d', 'tree-d', 'owner');
    // e: 주인 행과 나만 보기 행이 있다 → 공개 행을 넣지 않는다.
    await share('se', 'own-e', 'tree-e', 'owner');
    await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES($1,'own-e','tree-e','private')`, [productId]);
    // f: 이미 거둔 자동 행 → 그대로 둔다.
    await share('sf', 'own-f', 'tree-f', 'auto', 'revoked');

    const rowsOf = async () => (await pool.query(
      'SELECT tree_id, origin, status FROM lovetree_shares WHERE product_id=$1 ORDER BY tree_id, origin, status', [productId]
    )).rows.map((row) => `${row.tree_id}|${row.origin}|${row.status}`);
    const publicOf = async () => (await pool.query(
      "SELECT subject_id, tree_id FROM lovetree_tree_visibility WHERE product_id=$1 AND visibility='public' ORDER BY subject_id, tree_id", [productId]
    )).rows.map((row) => `${row.subject_id}/${row.tree_id}`);

    await pool.query(await readFile(pending, 'utf8'));
    assert.deepEqual(await rowsOf(), [
      'tree-a|owner|active',
      'tree-b|auto|revoked',
      'tree-c|auto|revoked',
      'tree-c|owner|active',
      'tree-d|owner|active',
      'tree-e|owner|active',
      'tree-f|auto|revoked'
    ], '자동 행: 소개 켠 것만 주인 행이 되고 나머지는 거둬진다');
    assert.deepEqual(await publicOf(), ['own-a/tree-a', 'own-c/tree-c', 'own-d/tree-d'], '공개 행은 옛 공개 트리에만 있다(나만 보기 행이 있던 트리는 없다)');
    const privateRows = await pool.query("SELECT count(*)::int AS n FROM lovetree_tree_visibility WHERE product_id=$1 AND visibility='private'", [productId]);
    assert.equal(privateRows.rows[0].n, 1, "'private' 행은 그대로 남는다(나만 보기와 같다)");
    const newlyRevoked = await pool.query("SELECT count(*)::int AS n FROM lovetree_shares WHERE product_id=$1 AND status='revoked' AND revoked_at > '2026-06-01T00:00:00Z'", [productId]);
    assert.equal(newlyRevoked.rows[0].n, 2, '이번 적용으로 거둔 자동 행은 둘(b·c)이다');

    // 재실행해도 같은 상태다.
    const once = [await rowsOf(), await publicOf()];
    await pool.query(await readFile(pending, 'utf8'));
    assert.deepEqual([await rowsOf(), await publicOf()], once, '재실행해도 같은 상태다');

    // 되돌리기(migration 주석의 세 문장): T는 이번 적용의 시각이다.
    const at = (await pool.query("SELECT MAX(revoked_at)::text AS t FROM lovetree_shares WHERE product_id=$1 AND revoked_at > '2026-06-01T00:00:00Z'", [productId])).rows[0].t;
    await pool.query("DELETE FROM lovetree_tree_visibility WHERE product_id=$1 AND visibility='public' AND updated_at = $2::timestamptz", [productId, at]);
    await pool.query("UPDATE lovetree_shares SET origin='auto', updated_at=now() WHERE product_id=$1 AND origin='owner' AND updated_at = $2::timestamptz", [productId, at]);
    await pool.query("UPDATE lovetree_shares SET status='active', revoked_at=NULL WHERE product_id=$1 AND status='revoked' AND revoked_at = $2::timestamptz", [productId, at]);
    assert.deepEqual(await publicOf(), [], '되돌리면 적용이 넣은 공개 행이 사라진다');
    const restored = await rowsOf();
    for (const line of ['tree-a|auto|active', 'tree-b|auto|active', 'tree-c|auto|active', 'tree-f|auto|revoked']) {
      assert.ok(restored.includes(line), `되돌리면 ${line}`);
    }
  } finally {
    await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
    await pool.end();
  }
});

for (const install of ['schema.sql', 'stage-schema-261119.sql']) {
  test(`무대 저장 구조 — ${install} 설치·재실행과 키 제약`, { skip }, async (t) => {
    assertIsolatedTestDatabase(DATABASE_URL);
    const pool = await createPool(DATABASE_URL, { max: 1 });
    const client = await pool.connect();
    const dbSchema = 'stage_test_' + randomUUID().replaceAll('-', '');
    t.after(async () => {
      try { await client.query(`DROP SCHEMA IF EXISTS ${dbSchema} CASCADE`); }
      finally { client.release(); await pool.end(); }
    });
    await client.query(`CREATE SCHEMA ${dbSchema}`);
    await client.query(`SET search_path TO ${dbSchema}`);
    const migration = await readFile(new URL('../server/db/migrations/stage-schema-261119.sql', import.meta.url), 'utf8');
    const schemaSql = await readFile(SCHEMA_PATH, 'utf8');
    if (install === 'schema.sql') {
      await client.query(schemaSql);
    } else {
      // 기존 두 표만 둔다. 신규 표·함수는 이 migration 자체가 만들어야 한다.
      await client.query(`
        CREATE TABLE lovetree_workspaces (product_id text, subject_id text, doc jsonb NOT NULL,
          revision bigint NOT NULL DEFAULT 1, PRIMARY KEY (product_id, subject_id));
        CREATE TABLE lovetree_community_votes (product_id text, target_kind text, target_id text,
          subject_id text, voted_at timestamptz NOT NULL, PRIMARY KEY (product_id, target_kind, target_id, subject_id))`);
    }
    const video = 'AbC123xyZ_0';
    const originalTime = '2026-11-15T14:59:59.123Z';
    await client.query(`INSERT INTO lovetree_workspaces(product_id, subject_id, doc)
      VALUES ('p','owner',$1)`, [{ trees: [{ id: 'tree', moments: [{ id: 'm', url: 'https://youtu.be/' + video }] }] }]);
    await client.query(`INSERT INTO lovetree_community_votes(product_id,target_kind,target_id,subject_id,voted_at)
      VALUES ('p','tree','tree','reader',$1)`, [originalTime]);
    if (install !== 'schema.sql') await client.query(migration);
    for (const table of ['lovetree_stages', 'lovetree_stage_assignments', 'lovetree_stage_moments', 'lovetree_stage_saves']) {
      assert.equal((await client.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n, 0, table);
    }

    const addAnchor = (kind, start, end) => client.query(`INSERT INTO lovetree_stages
      (product_id,platform,video_id,kind,start_seconds,end_seconds) VALUES ('p','youtube',$1,$2,$3,$4)
      RETURNING stage_id, registration_order`, [video, kind, start, end]);
    const assign = (id, kind, start, end, { product = 'p', videoId = video, version = 1, platform = 'youtube' } = {}) => client.query(`INSERT INTO lovetree_stage_assignments
      (product_id,key_version,platform,video_id,kind,start_seconds,end_seconds,stage_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [product, version, platform, videoId, kind, start, end, id]);
    let previousOrder = 0;
    for (const [kind, start, end] of [['whole', null, null], ['bookmark', 0, null], ['range', 0, 43200]]) {
      const anchor = (await addAnchor(kind, start, end)).rows[0];
      assert.ok(anchor.stage_id && anchor.registration_order > previousOrder);
      previousOrder = anchor.registration_order;
      await assign(anchor.stage_id, kind, start, end);
      await assert.rejects(addAnchor(kind, start, end), { code: '23505' });
      await assert.rejects(assign(anchor.stage_id, kind, start, end), { code: '23505' });
    }

    const range = (await addAnchor('range', 10, 22)).rows[0];
    await assign(range.stage_id, 'range', 14, 26);
    for (const mismatch of [{ product: 'elsewhere' }, { videoId: video.toLowerCase() }, { version: 2 }, { platform: 'other' }]) {
      await assert.rejects(assign(range.stage_id, 'range', 14, 26, mismatch), { code: '23503' });
    }
    await assert.rejects(assign(range.stage_id, 'bookmark', 10, null), { code: '23503' });
    for (const [kind, start, end] of [['whole', 0, null], ['bookmark', null, null], ['bookmark', -1, null],
      ['range', null, 5], ['range', 1, null], ['range', 5, 5], ['range', 0, 43201]]) {
      await assert.rejects(addAnchor(kind, start, end), { code: '23514' });
      await assert.rejects(assign(range.stage_id, kind, start, end), { code: '23514' });
    }

    const addMoment = (owner, revision, stageId = range.stage_id) => client.query(`INSERT INTO lovetree_stage_moments
      (product_id,subject_id,tree_id,moment_id,stage_id,source_revision)
      VALUES ('p',$1,'tree','m',$2,$3)`, [owner, stageId, revision]);
    const save = (stageId = range.stage_id) => client.query(`INSERT INTO lovetree_stage_saves(product_id,stage_id,subject_id)
      VALUES ('p',$1,'reader')`, [stageId]);
    await assert.rejects(save('missing'), { code: '23503' });
    await assert.rejects(addMoment('owner', 1, 'missing'), { code: '23503' });
    await assert.rejects(addMoment('other', 1), { code: '23503' });
    await assert.rejects(addMoment('owner', 0), { code: '23514' });
    await addMoment('owner', 1);
    await assert.rejects(addMoment('owner', 1), { code: '23505' });
    await save();
    await assert.rejects(save(), { code: '23505' });

    await client.query(install === 'schema.sql' ? schemaSql : migration);
    for (const table of ['lovetree_stages', 'lovetree_stage_assignments']) {
      await assert.rejects(client.query(`UPDATE ${table} SET video_id=$1 WHERE stage_id=$2`, [video.toLowerCase(), range.stage_id]), { code: '55000' });
      await assert.rejects(client.query(`DELETE FROM ${table} WHERE stage_id=$1`, [range.stage_id]), { code: '55000' });
    }
    const preserved = await client.query(`SELECT s.stage_id,s.registration_order FROM lovetree_stages s
      JOIN lovetree_stage_assignments a USING (product_id,stage_id)
      JOIN lovetree_stage_moments m USING (product_id,stage_id)
      JOIN lovetree_stage_saves f USING (product_id,stage_id)
      WHERE a.start_seconds=14 AND a.end_seconds=26 AND m.source_revision=1`);
    assert.deepEqual(preserved.rows, [range]);
    const votes = await client.query('SELECT target_kind, target_id, voted_at FROM lovetree_community_votes');
    assert.deepEqual(votes.rows, [{ target_kind: 'tree', target_id: 'tree', voted_at: new Date(originalTime) }]);
  });
}

// #1098 2단계 뒷수습 — 운영에서 발견된 것의 재현 시험.
// 옛 모양(자동 이름 유일 제약 — PostgreSQL이 63자로 잘라 '…_client_ke…'가 됨)의 댓글 표에
// 마이그레이션 전체를 적용하면 옛 제약이 정의로 지워지는지 단정한다.
// 이름을 추측해 지우던 첫 판은 이 경로에서 'does not exist, skipping'으로 넘어가 남았다.
// 이 파일은 CI 전용 잡(빈 DB, --test-concurrency=1)에서 혼자 도니까 표를 다시 만들어도 안전하다.
test('옛 모양 댓글 표에 마이그레이션을 적용하면 잘린 이름의 옛 유일 제약도 정의로 지워진다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  try {
    await pool.query('DROP TABLE IF EXISTS lovetree_community_comments');
    await pool.query(`CREATE TABLE lovetree_community_comments (
      product_id text NOT NULL,
      comment_id text NOT NULL,
      share_id text NOT NULL,
      subject_id text NOT NULL,
      body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
      client_key text NOT NULL,
      status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','deleted','hidden')),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      edited_at timestamptz,
      PRIMARY KEY (product_id, comment_id),
      UNIQUE (product_id, subject_id, client_key)
    )`);
    const legacyDef = `SELECT conname FROM pg_constraint
      WHERE conrelid = 'lovetree_community_comments'::regclass AND contype = 'u'
        AND pg_get_constraintdef(oid) ~ '^UNIQUE \\(product_id, subject_id, client_key\\)$'`;
    const before = await pool.query(legacyDef);
    assert.equal(before.rows.length, 1, '옛 모양 표에는 3칸 유일 제약이 하나 있다');
    assert.ok(before.rows[0].conname.startsWith('lovetree_community_comments_product_id_subject_id_client_'),
      '자동 이름은 63자에 잘려 문서와 달라진다 — 이름이 아니라 정의로 찾아야 한다');

    // 운영과 같은 순서: schema.sql(표가 있으니 CREATE는 건너뛰고 업그레이드 블록이 돈다) → migrations 전부.
    const schemaSql = await readFile(SCHEMA_PATH, 'utf8');
    await pool.query(schemaSql);
    await applyAllMigrations(pool);

    // 단정: 3칸 유일 제약 0개, 새 대상 제약 존재.
    const after = await pool.query(legacyDef);
    assert.equal(after.rows.length, 0, '옛 3칸 유일 제약은 정의로 지워져야 한다');
    const target = await pool.query(`SELECT 1 FROM pg_constraint
      WHERE conrelid = 'lovetree_community_comments'::regclass AND conname = 'lovetree_community_comments_client_target_key'`);
    assert.equal(target.rows.length, 1, '대상 5칸 유일 제약이 있어야 한다');

    // 같은 client_key로 트리·순간에 각각 쓰면 둘 다 저장된다(옛 제약이 남으면 두 번째가 유일 위반으로 실패한다).
    const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    const productId = ('lt-' + tag).slice(0, 32);
    const shareId = ('s' + tag).padEnd(24, 'x').slice(0, 24);
    const both = `INSERT INTO lovetree_community_comments
      (product_id, comment_id, share_id, subject_id, body, client_key, target_kind, moment_id)
      VALUES ($1, $2, $3, 'reader', $4, 'same-key', $5, $6)`;
    await pool.query(both, [productId, 'legacy-fix-tree', shareId, '트리 댓글', 'tree', '']);
    await pool.query(both, [productId, 'legacy-fix-moment', shareId, '순간 댓글', 'moment', 'm1']);
    const saved = await pool.query(
      `SELECT count(*)::int AS n FROM lovetree_community_comments
        WHERE product_id=$1 AND subject_id='reader' AND client_key='same-key'`,
      [productId]
    );
    assert.equal(saved.rows[0].n, 2, '같은 키라도 대상이 다르면 둘 다 저장된다');

    // 뒷정리: 표준 모양으로 되돌려 놓는다(같은 DB를 이어 쓰는 실행 보호).
    await pool.query('DROP TABLE lovetree_community_comments');
    await pool.query(schemaSql);
    await applyAllMigrations(pool);
  } finally {
    await pool.end();
  }
});

// #1098 3단계 — 내 소식 읽음 시각 표: 재실행 안전과 되돌리기 SQL 실행까지 확인한다.
// 되돌리기는 이 마이그레이션이 만든 표 하나만 삭제한다(잘린 자동 이름을 추측할 일이 없다 — #1146 교훈).
test('내 소식 읽음 표 — 마이그레이션 재실행에도 같고, 되돌리기 SQL이 실행된 뒤 다시 적용된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  try {
    const migrationPath = fileURLToPath(new URL('../server/db/migrations/community-my-news-reads-261122.sql', import.meta.url));
    const rollbackPath = fileURLToPath(new URL('../server/db/rollbacks/community-my-news-reads-261122-rollback.sql', import.meta.url));
    const migration = await readFile(migrationPath, 'utf8');
    const rollback = await readFile(rollbackPath, 'utf8');

    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    await pool.query(migration);
    await pool.query(migration); // 재실행 안전 — 두 번 적용해도 같은 상태다.

    const columns = await pool.query(
      `SELECT column_name, data_type, is_nullable
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_community_my_news_reads'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(
      columns.rows.map((row) => ({ column: row.column_name, type: row.data_type, nullable: row.is_nullable })),
      [
        { column: 'product_id', type: 'text', nullable: 'NO' },
        { column: 'subject_id', type: 'text', nullable: 'NO' },
        { column: 'last_read_at', type: 'timestamp with time zone', nullable: 'NO' },
        { column: 'updated_at', type: 'timestamp with time zone', nullable: 'NO' }
      ],
      '내 소식 읽음 표의 칸이 마이그레이션대로다'
    );
    const primaryKey = await pool.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'lovetree_community_my_news_reads'::regclass AND contype = 'p'`
    );
    assert.match(String(primaryKey.rows[0]?.def), /PRIMARY KEY \(product_id, subject_id\)/, '계정당 한 줄이다');

    // 읽음 표시의 실제 쓰기 — 계정당 한 줄, 시각은 뒤로 가지 않는다(서비스의 GREATEST 업서트).
    const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    const productId = ('lt-' + tag).slice(0, 32);
    const upsert = `INSERT INTO lovetree_community_my_news_reads(product_id, subject_id, last_read_at)
      VALUES ($1, $2, $3::timestamptz)
      ON CONFLICT (product_id, subject_id) DO UPDATE
        SET last_read_at = GREATEST(lovetree_community_my_news_reads.last_read_at, EXCLUDED.last_read_at),
            updated_at = now()
      RETURNING last_read_at`;
    await pool.query(upsert, [productId, 'news-owner', '2026-11-22T00:00:00Z']);
    const later = await pool.query(upsert, [productId, 'news-owner', '2026-11-22T09:00:00Z']);
    const earlier = await pool.query(upsert, [productId, 'news-owner', '2026-11-22T01:00:00Z']);
    assert.equal(later.rows[0].last_read_at.toISOString(), '2026-11-22T09:00:00.000Z');
    assert.equal(earlier.rows[0].last_read_at.toISOString(), '2026-11-22T09:00:00.000Z', '읽음 시각은 뒤로 가지 않는다');
    await pool.query(upsert, [productId, 'news-other', '2026-11-22T00:00:00Z']);
    const both = await pool.query('SELECT count(*)::int AS n FROM lovetree_community_my_news_reads WHERE product_id = $1', [productId]);
    assert.equal(both.rows[0].n, 2, '계정끼리는 줄이 따로다');

    // 되돌리기: 표가 사라지고, 마이그레이션을 다시 적용하면 같은 모양으로 돌아온다.
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(`SELECT to_regclass('public.lovetree_community_my_news_reads') AS t`);
    assert.equal(gone.rows[0].t, null, '되돌리기 뒤에는 표가 없다');
    await pool.query(migration);
    const back = await pool.query(`SELECT to_regclass('public.lovetree_community_my_news_reads') AS t`);
    assert.ok(back.rows[0].t, '다시 적용하면 표가 돌아온다');
  } finally {
    await pool.end();
  }
});

// #1163(#1068 2단계) — 보임 동기화 실패 표식 표: 재실행 안전과 되돌리기 SQL 실행까지 확인한다.
// 되돌리기는 이 마이그레이션이 만든 표 하나만 삭제한다(잘린 자동 이름을 추측할 일이 없다 — #1146 교훈).
test('보임 동기화 표식 표 — 마이그레이션 재실행에도 같고, 되돌리기 SQL이 실행된 뒤 다시 적용된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  try {
    const migrationPath = fileURLToPath(new URL('../server/db/migrations/share-show-pending-261122.sql', import.meta.url));
    const rollbackPath = fileURLToPath(new URL('../server/db/rollbacks/share-show-pending-261122-rollback.sql', import.meta.url));
    const migration = await readFile(migrationPath, 'utf8');
    const rollback = await readFile(rollbackPath, 'utf8');

    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    await pool.query(migration);
    await pool.query(migration); // 재실행 안전 — 두 번 적용해도 같은 상태다.

    const columns = await pool.query(
      `SELECT column_name, data_type, is_nullable
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_share_show_pending'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(
      columns.rows.map((row) => ({ column: row.column_name, type: row.data_type, nullable: row.is_nullable })),
      [
        { column: 'product_id', type: 'text', nullable: 'NO' },
        { column: 'subject_id', type: 'text', nullable: 'NO' },
        { column: 'created_at', type: 'timestamp with time zone', nullable: 'NO' }
      ],
      '보임 동기화 표식 표의 칸이 마이그레이션대로다'
    );

    // 표식 저장소의 실제 쓰기 — 계정당 한 줄, 재표식은 무시, 해제 뒤 다시 남길 수 있다.
    const pending = createShareShowPendingRepo(pool);
    const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    const productId = 'lt-' + tag;
    await pending.mark({ productId, subjectId: 'sync-owner' });
    await pending.mark({ productId, subjectId: 'sync-owner' });
    assert.equal(await pending.has({ productId, subjectId: 'sync-owner' }), true);
    await pending.clear({ productId, subjectId: 'sync-owner' });
    assert.equal(await pending.has({ productId, subjectId: 'sync-owner' }), false, '성공하면 표식을 해제한다');
    await pending.mark({ productId, subjectId: 'sync-owner' });
    assert.equal(await pending.has({ productId, subjectId: 'sync-owner' }), true, '해제 뒤 다시 남길 수 있다');
    await pending.mark({ productId, subjectId: 'sync-other' });
    assert.equal(await pending.has({ productId, subjectId: 'sync-other' }), true, '계정끼리는 줄이 따로다');

    // 되돌리기: 표가 사라지고, 마이그레이션을 다시 적용하면 같은 모양으로 돌아온다.
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(`SELECT to_regclass('public.lovetree_share_show_pending') AS t`);
    assert.equal(gone.rows[0].t, null, '되돌리기 뒤에는 표가 없다');
    await pool.query(migration);
    const back = await pool.query(`SELECT to_regclass('public.lovetree_share_show_pending') AS t`);
    assert.ok(back.rows[0].t, '다시 적용하면 표가 돌아온다');
  } finally {
    await pool.end();
  }
});

test('공지 표 — 재실행에 같고, 띠 종료 시각·영수증·감사 제약이 맞으며 되돌리기도 된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-notice-' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/notices-261130.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/notices-261130-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_notices' ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map((row) => row.column_name), [
      'id','product_id','kind','priority','title','body','link_label','link_path','audience','channels',
      'pinned','dismissible','starts_at','ends_at','status','created_by','created_at','updated_at'
    ]);
    const unique = await pool.query(`SELECT 1 FROM pg_constraint
       WHERE conrelid = 'lovetree_notices'::regclass AND contype = 'u'
         AND pg_get_constraintdef(oid) ~ 'UNIQUE \\(product_id, id\\)'`);
    assert.equal(unique.rows.length, 1, '영수증 외래 키가 참조할 유일 제약이 있다');
    const insert = `INSERT INTO lovetree_notices (id, product_id, kind, priority, title, body, audience, channels, ends_at, created_by)
      VALUES ($1, $2, 'guide', 'important', '공지', '안내 글', 'members', $3::jsonb, $4, $5)`;
    await assert.rejects(
      pool.query(insert, ['n-banner', productId, '["list","banner"]', null, 'a'.repeat(64)]),
      /check|violates/i,
      '띠 공지에는 종료 시각이 필요하다'
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO lovetree_notices (id, product_id, kind, priority, title, body, audience, channels, dismissible, created_by)
         VALUES ('n-lock', $1, 'guide', 'important', '공지', '안내 글', 'members', '["list"]'::jsonb, false, $2)`,
        [productId, 'a'.repeat(64)]
      ),
      /check|violates/i,
      '중요 공지가 아니면 닫기를 막을 수 없다'
    );
    await pool.query(insert, ['n-live', productId, '["list"]', null, 'a'.repeat(64)]);
    await pool.query(
      `INSERT INTO lovetree_notice_receipts (product_id, notice_id, subject_id, seen_at)
       VALUES ($1, 'n-live', 'reader', now())`,
      [productId]
    );
    const receipt = await pool.query(
      'SELECT seen_at FROM lovetree_notice_receipts WHERE product_id = $1 AND notice_id = $2 AND subject_id = $3',
      [productId, 'n-live', 'reader']
    );
    assert.equal(receipt.rows.length, 1);
    await pool.query(
      `INSERT INTO lovetree_notice_audit (product_id, notice_id, action, actor_hash) VALUES ($1, 'n-live', 'create', $2)`,
      [productId, 'a'.repeat(64)]
    );
    await pool.query('DELETE FROM lovetree_notices WHERE product_id = $1 AND id = $2', [productId, 'n-live']);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_notice_receipts WHERE product_id = $1', [productId])).rows[0].n, 0, '공지를 지우면 영수증도 함께 지워진다');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_notice_audit WHERE product_id = $1', [productId])).rows[0].n, 1, '감사는 남는다');
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    for (const table of ['lovetree_notices','lovetree_notice_receipts','lovetree_notice_audit']) {
      assert.equal((await pool.query('SELECT to_regclass($1) AS t', ['public.' + table])).rows[0].t, null, table + '가 되돌려졌다');
    }
    await pool.query(migration);
    assert.ok((await pool.query(`SELECT to_regclass('public.lovetree_notices') AS t`)).rows[0].t, '다시 적용하면 돌아온다');
  } finally {
    await pool.query('DELETE FROM lovetree_notice_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

test('#1876 둘러보기 표의 이전, 되돌리기, 재적용과 기존 조회 복귀', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-discover-' + randomUUID();
  const subjectId = 'sub_' + 'a'.repeat(20);
  const shareId = 'discover-' + 'b'.repeat(20);
  const migration = await readFile(new URL('../server/db/migrations/discover-projection-261202.sql',import.meta.url),'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/discover-projection-261202-rollback.sql',import.meta.url),'utf8');
  const listing = createDiscoverListing(pool);
  const projection = createDiscoverProjectionRepo(pool);
  const scope = { productId, viewerSubjectId:null, sort:'latest', weekSince:'2026-12-01T00:00:00Z', limit:12 };
  try {
    await pool.query(await readFile(SCHEMA_PATH,'utf8'));
    await pool.query(rollback);
    const active = () => createCommunityRepo(pool).listDiscoverableSummaries({productId,limit:12});
    const original = async ()=>(await pool.query('SELECT * FROM lovetree_shares WHERE product_id=$1 AND share_id=$2',[productId,shareId])).rows[0];
    await pool.query(`INSERT INTO lovetree_shares(product_id,subject_id,share_id,tree_id,entry_moment_id,initial_view,moment_count)
      VALUES($1,$2,$3,'tree','moment','book',3)`,[productId,subjectId,shareId]);
    await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility)
      VALUES($1,$2,'tree','public')`,[productId,subjectId]);
    await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id) VALUES($1,$2,'tree')`,[productId,subjectId]);
    const before = await original();
    assert.equal((await active()).length,1);
    assert.equal(await listing.list(scope),null);
    assert.equal((await projection.refreshSubject({productId,subjectId})).available,false);
    await pool.query(migration);
    await pool.query(migration);
    assert.equal(await listing.list(scope),null);
    const { rows:[tables] } = await pool.query(`SELECT to_regclass('lovetree_discover_projection') AS cards,
      to_regclass('lovetree_discover_week_rank') AS ranks,
      to_regclass('lovetree_discover_real_popular_idx') AS popular,
      to_regclass('lovetree_discover_search_idx') AS search`);
    assert.ok(Object.values(tables).every(Boolean));
    await projection.backfill({ productId,apply:true });
    assert.deepEqual(await listing.list(scope),{items:[],nextCursor:null,totalVisible:0,ownerTreeCount:0,groups:[],groupsAll:[]});
    await pool.query(rollback);
    await pool.query(rollback);
    assert.equal(await listing.list(scope),null);
    assert.deepEqual(await original(),before);
    assert.equal((await active()).length,1);
    await createAccountRepo(pool).deleteAll({productId,subjectId,subjectHash:'a'.repeat(64)});
    assert.equal(await original(),undefined,'되돌린 설치에서도 계정 삭제가 동작한다');
    await pool.query(migration);
    assert.equal(await listing.list(scope),null);
  } finally {
    await pool.query(migration).catch(()=>{});
    await pool.end();
  }
});

test('#1323 \ub2f4\uae34 \ud69f\uc218 \ud45c \ub2e4\uc12f \uc5f4\uacfc \uc7ac\uc801\uc6a9 \uc548\uc804', {skip}, async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:1});
  const productId='lt-count-'+randomUUID().replaceAll('-','').slice(0,12);
  try {
    const sql=await readFile(new URL('../server/db/migrations/tree-save-counts-261205.sql',import.meta.url),'utf8');
    await pool.query(sql);
    await pool.query(sql);
    const cols=await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_tree_save_counts' ORDER BY ordinal_position");
    assert.deepEqual(cols.rows.map(r=>r.column_name),[
      'product_id','subject_id','tree_id','save_count','updated_at'
    ],'visitor identity must not be stored');
    const keys=await pool.query(
      "SELECT a.attname FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid " +
      "JOIN unnest(c.conkey) WITH ORDINALITY k(attnum,ord) ON true " +
      "JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.attnum " +
      "WHERE t.relname='lovetree_tree_save_counts' AND c.contype='p' ORDER BY k.ord");
    assert.deepEqual(keys.rows.map(r=>r.attname),['product_id','subject_id','tree_id']);
    await pool.query(
      'INSERT INTO lovetree_tree_save_counts (product_id,subject_id,tree_id,save_count) VALUES ($1,$2,$3,1)',
      [productId,'test-owner','test-tree']);
    await pool.query(sql);
    const data=await pool.query(
      'SELECT save_count FROM lovetree_tree_save_counts WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3',
      [productId,'test-owner','test-tree']);
    assert.equal(Number(data.rows[0].save_count),1);
  } finally {
    await pool.query('DELETE FROM lovetree_tree_save_counts WHERE product_id=$1',[productId]).catch(()=>{});
    await pool.end();
  }
});

test('#2166 계정 관측 표는 두 번 적용해도 되고 24시간 간격으로 갱신하며 탈퇴 때 함께 정리한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'seen-test-' + randomUUID();
  const subjectId = 'sub_1234567890abcdef';
  const oldAccount = 'sub_2234567890abcdef';
  const first = new Date('2026-12-04T03:00:00.000Z');
  const next = new Date('2026-12-05T03:00:00.000Z');
  const legacy = new Date('2026-11-21T03:00:00.000Z');
  const principal = { productId, subjectId };
  const repo = createAccountSeenRepo(pool);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/account-seen-261205.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    await pool.query(
      'INSERT INTO lovetree_account_emails (product_id, subject_id, email, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)',
      [productId, oldAccount, ['legacy', 'example.test'].join('@'), legacy]
    );

    const requests = await Promise.all([
      repo.recordSeen({ ...principal, seenAt: first }),
      repo.recordSeen({ ...principal, seenAt: new Date(+first + 1) })
    ]);
    assert.equal(requests[0], requests[1], '동시에 요청해도 첫 관측 하나만 남는다');
    assert.equal(await repo.recordSeen({ ...principal, seenAt: new Date(+next - 1) }), requests[0]);
    await repo.recordSeen({ productId, subjectId: oldAccount, seenAt: first });
    assert.deepEqual(await repo.activityBetween({ productId, start: first, end: next }), { newAccounts: 1, emailWrites: 0 });

    const later = new Date(Date.parse(requests[0]) + 24 * 60 * 60 * 1000);
    assert.equal(await repo.recordSeen({ ...principal, seenAt: later }), later.toISOString());
    const recent = await repo.listRecent({ productId, since: first });
    assert.deepEqual(recent, [{
      subjectId, handle: null, email: null, role: null, firstSeenAt: requests[0], lastSeenAt: later.toISOString()
    }]);
    const admin = createAdminCustomersRepo(pool);
    assert.deepEqual((await admin.list({ productId })).map(row => row.subjectId), [subjectId, oldAccount]);
    assert.equal((await admin.detail(principal)).firstSeenAt, requests[0]);
    assert.equal((await createStatsRepo(pool).aggregate({ productId, since: first.toISOString() })).accountsNewReal, 1);
    assert.deepEqual(await repo.subjectsForPrefix({ productId, prefix: subjectId.slice(0, 12) }), [subjectId]);

    await createAccountRepo(pool).deleteAll({ ...principal, subjectHash: subjectHash(subjectId), at: later.toISOString() });
    assert.equal(await repo.recordSeen({ ...principal, seenAt: new Date(+later + 1) }), null);
    assert.equal(await admin.detail(principal), null);
  } finally {
    await pool.query('DELETE FROM lovetree_account_seen WHERE product_id = $1', [productId]);
    await pool.query('DELETE FROM lovetree_account_emails WHERE product_id = $1', [productId]);
    await pool.query('DELETE FROM lovetree_account_deletions WHERE product_id = $1', [productId]);

    await pool.end();
  }
});

// #2351 1단계: 순간 숨김 판정 표와 처리 기록 사유·허용값. 재실행 안전 + 되돌리기 뒤 재적용 + 무대 거름.
test('#2351 순간 숨김 마이그레이션 — 재실행에 같고 사유·허용값이 맞으며 되돌릴 수 있다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-hide-' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/moderation-moment-hide-261208.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/moderation-moment-hide-261208-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const cols = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_community_hidden_moments' ORDER BY ordinal_position`);
    assert.deepEqual(cols.rows.map(r => r.column_name), ['product_id', 'subject_id', 'tree_id', 'moment_id', 'hidden_by', 'hidden_at']);
    const reason = await pool.query(
      `SELECT data_type,is_nullable FROM information_schema.columns WHERE table_schema='public'
        AND table_name='lovetree_community_moderation_audit' AND column_name='reason'`);
    assert.equal(reason.rows.length, 1);
    assert.equal(reason.rows[0].data_type, 'text');
    assert.equal(reason.rows[0].is_nullable, 'YES');
    // 새 허용값으로 숨김·보이기 기록이 들어가고, 옛 허용값도 그대로 들어간다.
    await pool.query(
      `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,'moment','m1','hide_moment','admin','사유')`, [productId]);
    await pool.query(
      `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,'comment','c1','restore_comment','admin',NULL)`, [productId]);
    await pool.query(
      `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id) VALUES($1,'share','s1','hide_share','admin')`, [productId]);
    const audits = await pool.query(
      `SELECT action,reason FROM lovetree_community_moderation_audit WHERE product_id=$1 ORDER BY id`, [productId]);
    assert.deepEqual(audits.rows.map(r => [r.action, r.reason]), [['hide_moment', '사유'], ['restore_comment', null], ['hide_share', null]]);
    // 되돌리면 표가 사라지고 제약이 옛 모양으로 돌아온다. 새 동작 행은 먼저 지운다(되돌리기 SQL 설명과 같다).
    await pool.query(`DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1 AND action IN ('hide_moment','restore_comment')`, [productId]);
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(`SELECT to_regclass('lovetree_community_hidden_moments') AS t`);
    assert.equal(gone.rows[0].t, null);
    await pool.query(migration);
    const back = await pool.query(`SELECT to_regclass('lovetree_community_hidden_moments') AS t`);
    assert.ok(back.rows[0].t, '되돌린 뒤 다시 적용하면 표가 돌아온다');
  } finally {
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_hidden_moments WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2351 1단계: 실제 저장소로 숨김·보이기와 무대 SQL 거름을 검증한다.
test('#2351 순간 숨김 저장소와 무대 거름 — 숨기면 무대에서 빠지고 보이기로 되돌아온다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const { createCommunityRepo } = await import('../server/db/community-postgres.js');
  const { visibleStageMomentsSql } = await import('../server/db/stage-visibility-sql.js');
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'lt-stage-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const repo = createCommunityRepo(pool);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    await pool.query(await readFile(new URL('../server/db/migrations/moderation-moment-hide-261208.sql', import.meta.url), 'utf8'));
    const hidden = await repo.setMomentHidden({ productId, subjectId: 'owner-2351', treeId: 'tree-2351', momentId: 'moment-2351', hidden: true, actorSubjectId: 'admin-2351', reason: '광고' });
    assert.equal(hidden.hidden, true);
    assert.equal(hidden.changed, true);
    const again = await repo.setMomentHidden({ productId, subjectId: 'owner-2351', treeId: 'tree-2351', momentId: 'moment-2351', hidden: true, actorSubjectId: 'admin-2351', reason: '광고' });
    assert.equal(again.changed, false);
    const listed = await repo.listHiddenMoments({ productId, trees: [{ subjectId: 'owner-2351', treeId: 'tree-2351' }] });
    assert.deepEqual(listed, [{ subjectId: 'owner-2351', treeId: 'tree-2351', momentId: 'moment-2351' }]);
    const counts = await repo.listHiddenMomentCounts({ productId, subjectId: 'owner-2351', treeIds: ['tree-2351'] });
    assert.deepEqual(counts, [{ treeId: 'tree-2351', count: 1 }]);
    // 무대 SQL에 NOT EXISTS 거름이 있고, 숨긴 행이 실제로 거름에 걸리는지 표로 확인한다.
    const sql = visibleStageMomentsSql();
    assert.ok(sql.includes('lovetree_community_hidden_moments'));
    const check = await pool.query(
      `SELECT count(*)::int AS n FROM lovetree_community_hidden_moments hm
        WHERE hm.product_id=$1 AND hm.subject_id='owner-2351' AND hm.tree_id='tree-2351' AND hm.moment_id='moment-2351'
          AND NOT EXISTS (SELECT 1 FROM lovetree_community_hidden_moments x WHERE x.product_id=hm.product_id AND x.subject_id=hm.subject_id AND x.tree_id=hm.tree_id AND x.moment_id=hm.moment_id)`,
      [productId]);
    assert.equal(check.rows[0].n, 0, '숨긴 순간은 NOT EXISTS 거름에 걸린다');
    const restored = await repo.setMomentHidden({ productId, subjectId: 'owner-2351', treeId: 'tree-2351', momentId: 'moment-2351', hidden: false, actorSubjectId: 'admin-2351', reason: '정상' });
    assert.equal(restored.hidden, false);
    assert.deepEqual(await repo.listHiddenMoments({ productId, trees: [{ subjectId: 'owner-2351', treeId: 'tree-2351' }] }), []);
    const audits = await pool.query(
      `SELECT action,reason FROM lovetree_community_moderation_audit WHERE product_id=$1 AND target_type='moment' ORDER BY id`, [productId]);
    assert.deepEqual(audits.rows.map(r => [r.action, r.reason]), [['hide_moment', '광고'], ['restore_moment', '정상']]);
  } finally {
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_hidden_moments WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2351 3단계: 회원 제재 표와 이메일 차단 표 — 재실행 안전 + 되돌리기 뒤 재적용.
test('#2351 회원 제재 마이그레이션 — 재실행에 같고 새 허용값이 맞으며 되돌릴 수 있다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-sanction-' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/member-sanctions-261208.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/member-sanctions-261208-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const sanctionCols = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_community_member_sanctions' ORDER BY ordinal_position`);
    assert.deepEqual(sanctionCols.rows.map(r => r.column_name), ['id', 'product_id', 'subject_id', 'kind', 'reason', 'ends_at', 'email_hash', 'created_by', 'created_at']);
    const emailCols = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_community_sanctioned_emails' ORDER BY ordinal_position`);
    assert.deepEqual(emailCols.rows.map(r => r.column_name), ['product_id', 'email_hash', 'blocked_by', 'blocked_at', 'lifted_at', 'lifted_by']);
    await pool.query(
      `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,'member','owner-sanction','suspend_member','admin-sanction','반복 위반')`, [productId]);
    await pool.query(
      `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,'member','owner-sanction','lift_sanction','admin-sanction',NULL)`, [productId]);
    await pool.query(`DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1 AND action IN ('suspend_member','lift_sanction')`, [productId]);
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(`SELECT to_regclass('lovetree_community_member_sanctions') AS t, to_regclass('lovetree_community_sanctioned_emails') AS e`);
    assert.equal(gone.rows[0].t, null);
    assert.equal(gone.rows[0].e, null);
    await pool.query(migration);
    const back = await pool.query(`SELECT to_regclass('lovetree_community_member_sanctions') AS t`);
    assert.ok(back.rows[0].t, '되돌린 뒤 다시 적용하면 표가 돌아온다');
  } finally {
    await pool.query('DELETE FROM lovetree_community_member_sanctions WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_sanctioned_emails WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2351 3단계 보완: 이의 신청 표 — 재실행 안전 + 한 제재에 한 번 + 새 허용값 + 되돌리기 뒤 재적용.
test('#2351 이의 신청 마이그레이션 — 재실행에 같고 한 제재에 한 번이며 되돌릴 수 있다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const { createCommunityRepo } = await import('../server/db/community-postgres.js');
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'lt-appeal-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const repo = createCommunityRepo(pool);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    await pool.query(await readFile(new URL('../server/db/migrations/member-sanctions-261208.sql', import.meta.url), 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/member-sanctions-appeals-261210.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/member-sanctions-appeals-261210-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const cols = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_community_sanction_appeals' ORDER BY ordinal_position`);
    assert.deepEqual(cols.rows.map(r => r.column_name), ['id', 'product_id', 'subject_id', 'sanction_id', 'body', 'status', 'decision_reason', 'decided_by', 'decided_at', 'created_at']);
    const sanction = await repo.applySanction({ productId, subjectId: 'owner-appeal', kind: 'suspend', reason: '반복 위반', endsAt: new Date(Date.now() + 30 * 86400000).toISOString(), actorSubjectId: 'admin-appeal' });
    const appeal = await repo.createAppeal({ productId, subjectId: 'owner-appeal', sanctionId: sanction.id, body: '오해가 있었어요' });
    assert.equal(appeal.status, 'open');
    assert.equal(await repo.createAppeal({ productId, subjectId: 'owner-appeal', sanctionId: sanction.id, body: '두 번째' }), null, '한 제재에 이의 신청은 한 번');
    assert.equal((await repo.listActiveSanctions({ productId })).length, 1);
    assert.equal((await repo.listAppeals({ productId }))[0].sanctionKind, 'suspend');
    const decided = await repo.decideAppeal({ productId, appealId: appeal.id, status: 'rejected', reason: '확인됨', actorSubjectId: 'admin-appeal' });
    assert.equal(decided.status, 'rejected');
    assert.equal(await repo.decideAppeal({ productId, appealId: appeal.id, status: 'accepted', actorSubjectId: 'admin-appeal' }), null, '결정은 한 번');
    const audit = await pool.query(`SELECT action FROM lovetree_community_moderation_audit WHERE product_id=$1 AND action='appeal_rejected'`, [productId]);
    assert.equal(audit.rowCount, 1);
    await pool.query(`DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1`, [productId]);
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    assert.equal((await pool.query(`SELECT to_regclass('lovetree_community_sanction_appeals') AS t`)).rows[0].t, null);
    await pool.query(migration);
    assert.ok((await pool.query(`SELECT to_regclass('lovetree_community_sanction_appeals') AS t`)).rows[0].t, '되돌린 뒤 다시 적용하면 표가 돌아온다');
  } finally {
    await pool.query('DELETE FROM lovetree_community_sanction_appeals WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_member_sanctions WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2351 3단계: 실제 저장소로 제재 걸기·이력·이메일 차단과 공개 거름 문구를 검증한다.
test('#2351 회원 제재 저장소 — 걸기·이력·이메일 차단이 남는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const { createCommunityRepo } = await import('../server/db/community-postgres.js');
  const { createAccountRepo } = await import('../server/db/account-postgres.js');
  const { publicUnhiddenTreeSql } = await import('../server/db/social-visibility-sql.js');
  const { visibleStageMomentsSql } = await import('../server/db/stage-visibility-sql.js');
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'lt-sanction-repo-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const repo = createCommunityRepo(pool);
  const accountRepo = createAccountRepo(pool);
  const at = new Date().toISOString();
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    await pool.query(await readFile(new URL('../server/db/migrations/member-sanctions-261208.sql', import.meta.url), 'utf8'));
    const applied = await repo.applySanction({ productId, subjectId: 'owner-sanction', kind: 'suspend', reason: '반복 위반', endsAt: new Date(Date.now() + 30 * 86400000).toISOString(), actorSubjectId: 'admin-sanction', at });
    assert.equal(applied.kind, 'suspend');
    assert.equal((await repo.currentSanction({ productId, subjectId: 'owner-sanction' })).kind, 'suspend');
    assert.equal((await repo.listSanctions({ productId, subjectId: 'owner-sanction' })).length, 1);
    assert.ok(publicUnhiddenTreeSql.includes('lovetree_community_member_sanctions'), '공개 트리 거름에 제재 판정이 있다');
    assert.ok(visibleStageMomentsSql().includes('lovetree_community_member_sanctions'), '무대 거름에 제재 판정이 있다');
    const emailHash = 'a'.repeat(64);
    assert.equal(await accountRepo.isSanctionedEmail({ productId, emailHash }), false);
    await accountRepo.blockSanctionedEmail({ productId, emailHash, blockedBy: 'admin-sanction', at });
    assert.equal(await accountRepo.isSanctionedEmail({ productId, emailHash }), true);
    await accountRepo.liftSanctionedEmail({ productId, emailHash, liftedBy: 'admin-sanction', at });
    assert.equal(await accountRepo.isSanctionedEmail({ productId, emailHash }), false);
    await repo.applySanction({ productId, subjectId: 'owner-sanction', kind: 'lift', actorSubjectId: 'admin-sanction', at });
    assert.equal((await repo.currentSanction({ productId, subjectId: 'owner-sanction' })).kind, 'lift');
    const audits = await pool.query(
      `SELECT action FROM lovetree_community_moderation_audit WHERE product_id=$1 AND target_type='member' ORDER BY id`, [productId]);
    assert.deepEqual(audits.rows.map(r => r.action), ['suspend_member', 'lift_sanction']);
    // #2351 보완: 90일이 지난 미해제 강제 탈퇴만 정리 대상으로 고르고, 1년이 지난 행은 지운다.
    const { listExpiredForceWithdrawSubjects, deleteExpiredSanctions } = await import('../server/db/access-log-retention-postgres.js');
    const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
    await repo.applySanction({ productId, subjectId: 'purge-old', kind: 'force_withdraw', actorSubjectId: 'admin-sanction', at: daysAgo(91) });
    await repo.applySanction({ productId, subjectId: 'purge-recent', kind: 'force_withdraw', actorSubjectId: 'admin-sanction', at: daysAgo(89) });
    await repo.applySanction({ productId, subjectId: 'purge-lifted', kind: 'force_withdraw', actorSubjectId: 'admin-sanction', at: daysAgo(91) });
    await repo.applySanction({ productId, subjectId: 'purge-lifted', kind: 'lift', actorSubjectId: 'admin-sanction', at: daysAgo(90) });
    assert.deepEqual((await listExpiredForceWithdrawSubjects(pool, { productId })).map(row => row.subjectId), ['purge-old'],
      '89일은 남고 해제된 사람은 빠진다');
    await repo.applySanction({ productId, subjectId: 'purge-history', kind: 'warn', actorSubjectId: 'admin-sanction', at: daysAgo(400) });
    await accountRepo.blockSanctionedEmail({ productId, emailHash: 'b'.repeat(64), blockedBy: 'admin-sanction', at: daysAgo(400) });
    const purged = await deleteExpiredSanctions(pool, {});
    assert.equal(purged.deletedSanctions, 1);
    assert.equal(purged.deletedEmails, 1);
    assert.equal(await accountRepo.isSanctionedEmail({ productId, emailHash: 'b'.repeat(64) }), false);
    assert.deepEqual(await repo.listSanctions({ productId, subjectId: 'purge-history' }), []);
  } finally {
    await pool.query('DELETE FROM lovetree_community_member_sanctions WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_sanctioned_emails WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2351 2단계: 순간 신고 moment_id 칸 — 재실행 안전 + 되돌리기 뒤 재적용 + 저장소 신고·처리·목록.
test('#2351b 순간 신고 마이그레이션과 저장소 — 신고·처리·목록이 순간을 가리킨다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'lt-mrep-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const shareId = 's'.repeat(24);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/moment-report-261208.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/moment-report-261208-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const col = await pool.query(
      `SELECT data_type,is_nullable FROM information_schema.columns WHERE table_schema='public'
        AND table_name='lovetree_community_reports' AND column_name='moment_id'`);
    assert.equal(col.rows.length, 1);
    assert.equal(col.rows[0].data_type, 'text');
    assert.equal(col.rows[0].is_nullable, 'YES');
    const { createCommunityRepo } = await import('../server/db/community-postgres.js');
    const repo = createCommunityRepo(pool);
    // 공유 행을 하나 깔아 순간 처리(순간 숨김)가 주인을 찾게 한다.
    await pool.query(
      `INSERT INTO lovetree_workspaces(product_id,subject_id,doc,revision) VALUES($1,'owner-2351b',$2::jsonb,1)
       ON CONFLICT(product_id,subject_id) DO NOTHING`,
      [productId, JSON.stringify({ version: 1, trees: [] })]);
    await pool.query(
      `INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,status,moment_count)
       VALUES($1,$2,'owner-2351b','tree-2351b','moment-2351b','book','active',1)
       ON CONFLICT(product_id,share_id) DO NOTHING`,
      [productId, shareId]);
    const made = await repo.createReport({ productId, reportId: 'rep-2351b-1', shareId, subjectId: 'bob-2351b', reason: '이상한 영상', clientKey: 'key-2351b-1', momentId: 'moment-2351b' });
    assert.equal(made.targetKind, 'moment');
    assert.equal(made.momentId, 'moment-2351b');
    // 같은 키 재요청은 한 번으로 센다.
    const again = await repo.createReport({ productId, reportId: 'rep-2351b-2', shareId, subjectId: 'bob-2351b', reason: '이상한 영상', clientKey: 'key-2351b-1', momentId: 'moment-2351b' });
    assert.equal(again.id, made.id);
    const listed = await repo.listReports({ productId, limit: 10 });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].targetKind, 'moment');
    assert.equal(listed[0].hidden, false);
    const done = await repo.moderateMomentReport({ productId, reportId: made.id, status: 'resolved', visibility: 'hidden', actorSubjectId: 'admin-2351b', reason: '광고 확인' });
    assert.equal(done.hidden, true);
    const hiddenRows = await pool.query(
      `SELECT count(*)::int AS n FROM lovetree_community_hidden_moments WHERE product_id=$1 AND moment_id='moment-2351b'`, [productId]);
    assert.equal(hiddenRows.rows[0].n, 1, '순간 신고 처리가 순간을 숨긴다');
    const audits = await pool.query(
      `SELECT action,reason FROM lovetree_community_moderation_audit WHERE product_id=$1 AND target_type='moment' ORDER BY id`, [productId]);
    assert.deepEqual(audits.rows.map(r => [r.action, r.reason]), [['hide_moment', '광고 확인']]);
    const listedAfter = await repo.listReports({ productId, limit: 10 });
    assert.equal(listedAfter[0].hidden, true, '목록의 숨김 여부가 순간 숨김을 보인다');
    // 되돌리기 뒤 다시 적용해도 같은 모양이다.
    await pool.query('DELETE FROM lovetree_community_reports WHERE product_id=$1', [productId]);
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1', [productId]);
    await pool.query('DELETE FROM lovetree_community_hidden_moments WHERE product_id=$1', [productId]);
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public'
        AND table_name='lovetree_community_reports' AND column_name='moment_id'`);
    assert.equal(gone.rows.length, 0);
    await pool.query(migration);
    const back = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public'
        AND table_name='lovetree_community_reports' AND column_name='moment_id'`);
    assert.equal(back.rows.length, 1);
  } finally {
    await pool.query('DELETE FROM lovetree_community_reports WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_hidden_moments WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_shares WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_workspaces WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2382: 일반 탈퇴 이메일 해시 표 — 재실행 안전 + 되돌리기 뒤 재적용 + 기록·세기·90일 정리.
test('#2382 탈퇴 이메일 해시 마이그레이션과 저장소 — 세 번 세고 90일 지난 행을 지운다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-whash-' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/account-delete-email-hash-261209.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/account-delete-email-hash-261209-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_account_delete_email_hashes'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map(row => row.column_name), ['id', 'product_id', 'email_hash', 'requested_at']);
    const repo = createAccountRepo(pool);
    const emailHash = 'c'.repeat(64);
    const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
    await repo.recordWithdrawalEmailHash({ productId, emailHash, at: daysAgo(89) });
    await repo.recordWithdrawalEmailHash({ productId, emailHash, at: daysAgo(10) });
    await repo.recordWithdrawalEmailHash({ productId, emailHash, at: daysAgo(1) });
    const since = new Date(Date.now() - 90 * 86400000).toISOString();
    assert.equal((await repo.withdrawalEmailHashCounts({ productId, emailHashes: [emailHash], since })).get(emailHash), 3);
    assert.equal(await repo.isSanctionedEmail({ productId, emailHash }), false, '세기 해시는 재가입을 막지 않는다');
    await repo.recordWithdrawalEmailHash({ productId, emailHash, at: daysAgo(91) });
    const { deleteExpiredWithdrawalEmailHashes } = await import('../server/db/access-log-retention-postgres.js');
    const purged = await deleteExpiredWithdrawalEmailHashes(pool, {});
    assert.equal(purged.deleted, 1, '91일 지난 해시만 지운다');
    assert.equal((await repo.withdrawalEmailHashCounts({ productId, emailHashes: [emailHash], since })).get(emailHash), 3, '89일 해시는 남는다');
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(
      `SELECT to_regclass('public.lovetree_account_delete_email_hashes') AS name`
    );
    assert.equal(gone.rows[0].name, null, '되돌리면 표가 없다');
    await pool.query(migration);
  } finally {
    await pool.query('DELETE FROM lovetree_account_delete_email_hashes WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2369 1단계: 영상별 자동 태그 표 — 재실행 안전, 읽고 쓰기, 실패 뒤 1분 대기, 카탈로그 변경 시 다시 묻기, 되돌리기.
test('#2369 영상 자동 태그 표와 저장소 — 저장·재시도 대기·카탈로그 변경·되돌리기', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const videoA = 'autoA' + suffix;
  const videoB = 'autoB' + suffix;
  const repo = createVideoAutoTagsRepo(pool);
  const now = new Date('2026-12-09T03:00:00.000Z');
  const wireTags = [
    { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' },
    { key: b14WireKey('song', '노래:Magnetic'), type: 'song', label: 'Magneti' + 'c' }
  ];
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    const migration = await readFile(new URL('../server/db/migrations/video-auto-tags-261209.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/video-auto-tags-261209-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const cols = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_video_auto_tags' ORDER BY ordinal_position`);
    assert.deepEqual(cols.rows.map(r => r.column_name), [
      'video_id', 'tags', 'status', 'attempts', 'catalog_version', 'next_attempt_at', 'checked_at', 'updated_at'
    ]);
    const idx = await pool.query(
      `SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='lovetree_video_auto_tags'`);
    assert.ok(idx.rows.some(r => r.indexdef.includes('(status, next_attempt_at)')), '일괄 처리용 색인이 있다');

    // 대기 행을 만들고, 성공 결과를 창구 모양 그대로 저장한다.
    const pending = await repo.ensurePending(videoA, { now });
    assert.equal(pending.status, 'pending');
    assert.equal(pending.catalogVersion, SCOUT_CATALOG_VERSION);
    const saved = await repo.saveResult({ videoId: videoA, tags: [...wireTags, { key: '노래:Super Shy', type: '노래', label: 'Super Shy' }], now });
    assert.equal(saved.status, 'done');
    assert.deepEqual(saved.tags, wireTags, '계약 밖 모양은 저장하지 않고 창구 모양만 남는다');
    assert.equal(saved.checkedAt, now.toISOString());
    assert.deepEqual(await repo.get(videoA), saved);
    assert.equal(await repo.get('없는영상' + suffix), null);
    const many = await repo.getMany([videoA, videoB]);
    assert.equal(many.get(videoA).status, 'done');
    assert.equal(many.has(videoB), false);

    // 실패하면 1분 뒤까지는 묻지 않고, 시각이 지나면 다시 묻는 목록에 들어간다.
    const failed = await repo.recordFailure({ videoId: videoB, now });
    assert.equal(failed.status, 'unavailable');
    assert.equal(failed.attempts, 1);
    assert.equal(failed.nextAttemptAt, new Date(+now + VIDEO_AUTO_TAG_RETRY_MS).toISOString());
    assert.deepEqual((await repo.listDue({ now, limit: 10 })).map(r => r.videoId), []);
    const dueLater = await repo.listDue({ now: new Date(+now + VIDEO_AUTO_TAG_RETRY_MS), limit: 10 });
    assert.deepEqual(dueLater.map(r => r.videoId), [videoB]);
    const failedAgain = await repo.recordFailure({ videoId: videoB, now: new Date(+now + VIDEO_AUTO_TAG_RETRY_MS) });
    assert.equal(failedAgain.attempts, 2);
    // attempts가 3을 넘으면 재시도 시각이 지나도 다시 묻지 않는다.
    await repo.recordFailure({ videoId: videoB, now: new Date(+now + 2 * VIDEO_AUTO_TAG_RETRY_MS) });
    const failedFourth = await repo.recordFailure({ videoId: videoB, now: new Date(+now + 3 * VIDEO_AUTO_TAG_RETRY_MS) });
    assert.equal(failedFourth.attempts, 4);
    assert.deepEqual((await repo.listDue({ now: new Date(+now + 60 * VIDEO_AUTO_TAG_RETRY_MS), limit: 10 })).map(r => r.videoId), []);

    // 카탈로그가 바뀌면 끝난 행도 다시 묻는 목록에 들어가고, 대기 행으로 되돌아간다.
    // #2958: 판 이름을 시험에 박지 않고 지금 상수(SCOUT_CATALOG_VERSION)에서 한 칸 올린 이름을 쓴다 — 상수가 올라가도 시험이 따라간다.
    const nextCatalog = SCOUT_CATALOG_VERSION + '-next';
    assert.deepEqual((await repo.listDue({ now, limit: 10, catalogVersion: nextCatalog })).map(r => r.videoId).sort(), [videoA, videoB].sort());
    const reset = await repo.ensurePending(videoA, { catalogVersion: nextCatalog, now: new Date(+now + 1000) });
    assert.equal(reset.status, 'pending');
    assert.equal(reset.catalogVersion, nextCatalog);
    assert.deepEqual(reset.tags, []);

    // 되돌리면 표가 사라지고, 다시 적용하면 돌아온다.
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(`SELECT to_regclass('public.lovetree_video_auto_tags') AS name`);
    assert.equal(gone.rows[0].name, null, '되돌리면 표가 없다');
    await pool.query(migration);
    const back = await pool.query(`SELECT to_regclass('public.lovetree_video_auto_tags') AS name`);
    assert.ok(back.rows[0].name, '되돌린 뒤 다시 적용하면 표가 돌아온다');
  } finally {
    await pool.query('DELETE FROM lovetree_video_auto_tags WHERE video_id IN ($1, $2)', [videoA, videoB]).catch(() => {});
    await pool.end();
  }
});

// 회원 등급 표: 두 번 적용해도 멀쩡하고, free 행은 막히며, 되돌리면 사라졌다가 다시 적용된다.
test('회원 등급 migration은 재적용·되돌리기·재적용이 된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const migration = await readFile(new URL('../server/db/migrations/member-tiers-261209.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/member-tiers-261209-rollback.sql', import.meta.url), 'utf8');
  const productId = 'lt-tier-' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    await pool.query(migration);
    await pool.query(migration);
    await pool.query('INSERT INTO lovetree_product_tiers(product_id,subject_id,tier) VALUES ($1,$2,$3)', [productId, 'sub_tier', 'beta']);
    await assert.rejects(
      pool.query('INSERT INTO lovetree_product_tiers(product_id,subject_id,tier) VALUES ($1,$2,$3)', [productId, 'sub_free', 'free']),
      (error) => error.code === '23514',
      '등급 행은 beta 이상만 받는다'
    );
    await pool.query(
      'INSERT INTO lovetree_product_tier_audit(product_id,subject_id,action,previous_tier,tier,actor_subject_id,reason) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [productId, 'sub_tier', 'assign', 'free', 'beta', 'sub_admin', '시험 지정']
    );
    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(`SELECT to_regclass('public.lovetree_product_tiers') AS tiers, to_regclass('public.lovetree_product_tier_audit') AS audit`);
    assert.deepEqual([gone.rows[0].tiers, gone.rows[0].audit], [null, null], '되돌리면 두 표가 없다');
    await pool.query(migration);
    const back = await pool.query(`SELECT to_regclass('public.lovetree_product_tiers') AS tiers, to_regclass('public.lovetree_product_tier_audit') AS audit`);
    assert.ok(back.rows[0].tiers && back.rows[0].audit, '되돌린 뒤 다시 적용하면 두 표가 있다');
  } finally {
    await pool.query('DELETE FROM lovetree_product_tier_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_product_tiers WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2440: 공유 행 주인 나라 칸 — 기존 행은 NULL, 두 번 적용해도 멀쩡하고, 되돌리면 칸·색인이 사라졌다가 다시 적용된다.
test('#2440 공유 주인 나라 migration은 재적용·되돌리기·재적용이 되고 기존 행은 NULL이다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const migration = await readFile(new URL('../server/db/migrations/share-owner-country-261210.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/share-owner-country-261210-rollback.sql', import.meta.url), 'utf8');
  const productId = 'lt-country-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const shareId = 'country' + randomUUID().replaceAll('-', '').slice(0, 14);
  try {
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    await pool.query('DELETE FROM lovetree_shares WHERE product_id = $1', [productId]);
    await pool.query(
      'INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view) VALUES ($1,$2,$3,$4,$5,$6)',
      [productId, shareId, 'sub_country', 'tree_country', 'moment_country', 'book']
    );
    await pool.query(migration);
    await pool.query(migration);
    const col = await pool.query(
      `SELECT data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_shares' AND column_name='owner_country_code'`);
    assert.equal(col.rows[0]?.data_type, 'text', '나라 칸이 있다');
    assert.equal(col.rows[0]?.is_nullable, 'YES', '나라 칸은 NULL 허용(미설정)');
    const idx = await pool.query(
      `SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='lovetree_shares' AND indexname='lovetree_shares_country_idx'`);
    assert.ok(idx.rows[0]?.indexdef.includes('(product_id, owner_country_code)'), '지역 색인이 있다');
    assert.ok(idx.rows[0]?.indexdef.includes("WHERE (status = 'active'::text)"), '활성 행만 색인한다');
    const existing = await pool.query('SELECT owner_country_code FROM lovetree_shares WHERE product_id = $1 AND share_id = $2', [productId, shareId]);
    assert.equal(existing.rows[0].owner_country_code, null, '기존 행은 NULL 그대로다');
    await pool.query('UPDATE lovetree_shares SET owner_country_code = $3 WHERE product_id = $1 AND share_id = $2', [productId, shareId, 'kr']);
    const updated = await pool.query('SELECT owner_country_code FROM lovetree_shares WHERE product_id = $1 AND share_id = $2', [productId, shareId]);
    assert.equal(updated.rows[0].owner_country_code, 'kr');

    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(
      `SELECT to_regclass('public.lovetree_shares_country_idx') AS idx`);
    const goneCol = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='lovetree_shares' AND column_name='owner_country_code'`);
    assert.equal(gone.rows[0].idx, null, '되돌리면 색인이 없다');
    assert.equal(goneCol.rows.length, 0, '되돌리면 나라 칸이 없다');
    await pool.query(migration);
    const back = await pool.query(
      `SELECT to_regclass('public.lovetree_shares_country_idx') AS idx`);
    assert.ok(back.rows[0].idx, '되돌린 뒤 다시 적용하면 색인이 돌아온다');
  } finally {
    await pool.query('DELETE FROM lovetree_shares WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #2441 사용자 글 번역 표 3개: 두 번 적용해도 멀쩡하고, 줄 모양 제약이 막으며, 되돌리면 사라졌다가 다시 적용된다.
test('#2441 번역 표 3개 migration은 재적용·제약·되돌리기·재적용이 된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const migration = await readFile(new URL('../server/db/migrations/text-translations-261210.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/text-translations-261210-rollback.sql', import.meta.url), 'utf8');
  const productId = 'lt-translate-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const hash = 'a'.repeat(64);
  const tables = ['lovetree_text_language_detections', 'lovetree_text_translations', 'lovetree_translation_daily_usage'];
  const present = async () => (await pool.query(
    `SELECT to_regclass('public.lovetree_text_language_detections') AS d, to_regclass('public.lovetree_text_translations') AS t, to_regclass('public.lovetree_translation_daily_usage') AS u`
  )).rows[0];
  const insertTranslation = (values) => pool.query(
    `INSERT INTO lovetree_text_translations (product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, status, translated_text, source_language, lease_expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, values
  );
  try {
    await pool.query(migration);
    await pool.query(migration);
    // 만드는 중(pending)은 임대가 있어야 하고, 끝난(ready) 줄은 번역문·원문 언어가 있어야 한다.
    await insertTranslation([productId, 'sub_a', 'comment', 'c1', hash, 'ko', 'pending', null, null, new Date(Date.now() + 60_000)]);
    await assert.rejects(insertTranslation([productId, 'sub_a', 'comment', 'c2', hash, 'ko', 'pending', null, null, null]), (error) => error.code === '23514', '임대 없는 pending');
    await assert.rejects(insertTranslation([productId, 'sub_a', 'comment', 'c3', hash, 'ko', 'ready', null, 'en', null]), (error) => error.code === '23514', '번역문 없는 ready');
    await assert.rejects(insertTranslation([productId, 'sub_a', 'comment', 'c4', hash, 'ko', 'ready', '번역', null, null]), (error) => error.code === '23514', '원문 언어 없는 ready');
    await assert.rejects(insertTranslation([productId, 'sub_a', 'post', 'c5', hash, 'ko', 'ready', '번역', 'en', null]), (error) => error.code === '23514', '허용 밖 글 종류');
    await assert.rejects(insertTranslation([productId, 'sub_a', 'comment', 'c6', hash, 'KOR', 'ready', '번역', 'en', null]), (error) => error.code === '23514', '언어 코드는 소문자 2~3자');
    await insertTranslation([productId, 'sub_a', 'comment', 'c7', hash, 'ko', 'ready', '번역', 'en', null]);
    await assert.rejects(insertTranslation([productId, 'sub_a', 'comment', 'c7', hash, 'ko', 'ready', '또 번역', 'en', null]), (error) => error.code === '23505', '같은 키는 한 줄만');
    // 언어 판별: und 는 확신 없음, 그 밖은 0~1
    const detect = (language, confidence) => pool.query(
      'INSERT INTO lovetree_text_language_detections (product_id, author_subject_id, source_kind, source_id, source_hash, source_language, confidence) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [productId, 'sub_a', 'comment', 'd-' + language + '-' + confidence, hash, language, confidence]
    );
    await detect('ja', 0.97);
    await detect('und', null);
    await assert.rejects(detect('ja', 1.5), (error) => error.code === '23514', '확신은 0~1');
    await assert.rejects(detect('und', 0.5), (error) => error.code === '23514', 'und 는 확신 없음');
    // 하루 횟수: 요청자 줄은 SHA-256 요약값 64자
    const usage = (scope, subjectHash) => pool.query(
      'INSERT INTO lovetree_translation_daily_usage (product_id, usage_day, scope, subject_hash) VALUES ($1, $2, $3, $4)',
      [productId, '2026-12-10', scope, subjectHash]
    );
    await usage('requester', 'b'.repeat(64));
    await usage('site', '');
    await assert.rejects(usage('requester', 'short'), (error) => error.code === '23514', '요약값 64자');
    await assert.rejects(usage('site', 'b'.repeat(64)), (error) => error.code === '23514', '사이트 줄은 요약값이 없다');
    await assert.rejects(usage('team', ''), (error) => error.code === '23514', '허용 밖 범위');
    // 번역 키 저장소(실제 SQL): 임대 얻기·끝내기·하루 횟수 예약
    const repo = createTranslationRepo(pool);
    const key = { productId, authorSubjectId: 'sub_a', sourceKind: 'comment', sourceId: 'live', sourceHash: hash, targetLang: 'ko', translatorVersion: 'b14-translate-v1' };
    assert.deepEqual(await repo.claim(key), { claimed: true });
    assert.deepEqual(await repo.claim(key), { claimed: false, state: 'pending' });
    assert.equal(await repo.findReady(key), null);
    assert.equal(await repo.complete(key, { sourceLanguage: 'en', translatedText: '안녕' }), true);
    assert.deepEqual(await repo.findReady(key), { sourceLanguage: 'en', translatedText: '안녕' });
    assert.equal((await repo.claim(key)).state, 'ready');
    assert.equal(await repo.purgeStale({ productId, authorSubjectId: 'sub_a', sourceKind: 'comment', sourceId: 'live', keepHash: 'c'.repeat(64) }), 1);
    // 트리·순간을 지운 뒤의 정리: 목록(댓글 제외)과 종류·번호 쌍 삭제
    for (const [kind, id] of [['tree_title', 'tree-1'], ['moment_title', 'moment-1'], ['moment_title', 'moment-2']]) {
      const claimKey = { ...key, sourceKind: kind, sourceId: id };
      assert.equal((await repo.claim(claimKey)).claimed, true);
      await repo.complete(claimKey, { sourceLanguage: 'en', translatedText: '번역' });
    }
    const listed = await repo.listWorkspaceSources({ productId, authorSubjectId: 'sub_a' });
    assert.deepEqual(listed.map((s) => s.sourceKind + ':' + s.sourceId).sort(), ['moment_title:moment-1', 'moment_title:moment-2', 'tree_title:tree-1'], '댓글 줄은 목록에 없다');
    assert.equal(await repo.purgeSources({ productId, authorSubjectId: 'sub_a', sources: [{ sourceKind: 'moment_title', sourceId: 'moment-1' }, { sourceKind: 'tree_title', sourceId: 'tree-1' }] }), 2);
    assert.deepEqual((await repo.listWorkspaceSources({ productId, authorSubjectId: 'sub_a' })).map((s) => s.sourceId), ['moment-2']);
    assert.equal(await repo.purgeSources({ productId, authorSubjectId: 'sub_b', sources: [{ sourceKind: 'moment_title', sourceId: 'moment-2' }] }), 0, '다른 글쓴이 것은 지우지 않는다');
    const day = { productId, usageDay: '2026-12-10', subjectHash: 'd'.repeat(64) };
    assert.equal(await repo.reserveUsage({ ...day, limit: 2 }), true);
    assert.equal(await repo.reserveUsage({ ...day, limit: 2 }), true);
    assert.equal(await repo.reserveUsage({ ...day, limit: 2 }), false, '대기+사용이 상한이면 막는다');
    await repo.commitUsage(day);
    await repo.releaseUsage(day);
    assert.deepEqual(await repo.usageOf(day), { pending: 0, used: 1 });
    assert.equal(await repo.reserveUsage({ ...day, limit: 2 }), true);

    await pool.query(rollback);
    await pool.query(rollback); // 두 번 실행해도 안전하다
    assert.deepEqual(await present(), { d: null, t: null, u: null }, '되돌리면 세 표가 없다');
    await pool.query(migration);
    const back = await present();
    assert.ok(back.d && back.t && back.u, '되돌린 뒤 다시 적용하면 세 표가 있다');
  } finally {
    for (const table of tables) await pool.query('DELETE FROM ' + table + ' WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

test('#3135 viewer-hides-comment migration widens kind to comment idempotently and rollback refuses while comment rows exist', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-hides-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const insert = (kind, itemId) => pool.query(
    'INSERT INTO lovetree_viewer_hides(product_id, subject_id, kind, item_id, title) VALUES($1, $2, $3, $4, $5)',
    [productId, 'viewer-3135', kind, itemId, '시험 항목']
  );
  try {
    const migration = await readFile(new URL('../server/db/migrations/viewer-hides-comment-261223.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/viewer-hides-comment-261223-rollback.sql', import.meta.url), 'utf8');
    const schemaSql = await readFile(SCHEMA_PATH, 'utf8');
    await pool.query('DROP TABLE IF EXISTS lovetree_viewer_hides');
    await pool.query(`CREATE TABLE lovetree_viewer_hides (
      product_id text NOT NULL,
      subject_id text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('tree','moment','owner')),
      item_id text NOT NULL CHECK (length(item_id) BETWEEN 1 AND 256),
      title text NOT NULL DEFAULT '' CHECK (length(title) <= 120),
      hidden_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (product_id, subject_id, kind, item_id)
    )`);
    await insert('tree', 'old-tree');
    await insert('owner', 'old-owner');
    await assert.rejects(insert('comment', 'old-comment'), /lovetree_viewer_hides_kind_check/);
    await pool.query(migration);
    await pool.query(migration);
    await insert('comment', 'new-comment');
    const def = await pool.query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'lovetree_viewer_hides_kind_check' AND conrelid = 'lovetree_viewer_hides'::regclass`);
    assert.match(String(def.rows[0]?.def), /comment/);
    const kept = await pool.query('SELECT kind, item_id, title FROM lovetree_viewer_hides WHERE product_id = $1 ORDER BY kind, item_id', [productId]);
    assert.deepEqual(kept.rows.map((row) => [row.kind, row.item_id, row.title]), [
      ['comment', 'new-comment', '시험 항목'],
      ['owner', 'old-owner', '시험 항목'],
      ['tree', 'old-tree', '시험 항목']
    ], '있던 행은 바뀌지 않는다');
    await assert.rejects(pool.query(rollback), /comment 행이/);
    await pool.query('DELETE FROM lovetree_viewer_hides WHERE product_id = $1 AND kind = $2', [productId, 'comment']);
    await pool.query(rollback);
    await pool.query(rollback);
    await assert.rejects(insert('comment', 'after-rollback'), /lovetree_viewer_hides_kind_check/);
    assert.deepEqual((await pool.query('SELECT kind, item_id FROM lovetree_viewer_hides WHERE product_id = $1 ORDER BY kind, item_id', [productId])).rows.map((row) => [row.kind, row.item_id]), [['owner', 'old-owner'], ['tree', 'old-tree']]);
    await pool.query(migration);
    await insert('comment', 'reapplied');
    await pool.query(schemaSql);
    await pool.query(migration);
  } finally {
    await pool.query('DELETE FROM lovetree_viewer_hides WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #3135 되돌리기 파일 전수 점검: 아직 개별 시험이 없는 되돌리기 SQL도
// 현재 표 모양(모든 migration 적용 뒤)에서 두 번 연속 실행해도 오류가 없어야 한다.
// 각 파일은 트랜잭션 안에서 두 번 돌리고 ROLLBACK 하므로 다음 파일의 기준 모양을 깨지 않는다.
const UNCOVERED_ROLLBACKS = [
  'account-delete-pending-261208-rollback.sql',
  'account-seen-261205-rollback.sql',
  'ai-reaction-scope-261210-rollback.sql',
  'ai-reactions-261208-rollback.sql',
  'community-comment-replies-261201-rollback.sql',
  'community-comments-legacy-unique-261122-rollback.sql',
  'community-moment-targets-261122-rollback.sql',
  'community-votes-counted-261203-rollback.sql',
  'discover-min-two-261210-rollback.sql',
  'feedback-outbox-261122-rollback.sql',
  'share-flow-261223-rollback.sql',
  'share-visits-261127-rollback.sql',
  'v5-people-261220-rollback.sql',
  'viewer-hides-261203-rollback.sql',
  'usage-daily-261210.rollback.sql'
];

// 파일마다 따로 시험을 두어 첫 파일에서 멈추지 않고, 안 되는 파일 이름과 오류를 한꺼번에 보여 준다.
for (const name of UNCOVERED_ROLLBACKS) {
  test(`#3135 되돌리기 SQL 두 번 실행 — ${name}`, { skip }, async () => {
    assertIsolatedTestDatabase(DATABASE_URL);
    const dir = name.endsWith('.rollback.sql') ? 'migrations' : 'rollbacks';
    const sql = await readFile(new URL(`../server/db/${dir}/${name}`, import.meta.url), 'utf8');
    const pool = await createPool(DATABASE_URL, { max: 1 });
    try {
      await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
      await applyAllMigrations(pool);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(sql);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    } finally {
      await pool.end();
    }
  });
}

test('#3376 댓글 초 칸 마이그레이션은 옛 표에 덧붙이고 되돌리기 뒤 다시 덧붙인다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  try {
    await pool.query('DROP TABLE IF EXISTS lovetree_community_comments');
    await pool.query(`CREATE TABLE lovetree_community_comments (
      product_id text NOT NULL,
      comment_id text NOT NULL,
      share_id text NOT NULL,
      subject_id text NOT NULL,
      body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
      client_key text NOT NULL,
      status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','deleted','hidden')),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (product_id, comment_id)
    )`);
    await pool.query(`INSERT INTO lovetree_community_comments(product_id,comment_id,share_id,subject_id,body,client_key)
      VALUES('p','old','s','b','옛 댓글 0:12','k')`);
    const migration = await readFile(new URL('../server/db/migrations/community-comment-sec-261227.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/community-comment-sec-261227-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const columns = () => pool.query(`SELECT column_name, data_type, is_nullable FROM information_schema.columns
      WHERE table_schema='public' AND table_name='lovetree_community_comments' AND column_name='sec'`);
    const col = await columns();
    assert.equal(col.rows.length, 1, '댓글 표에 sec 칸이 있어야 한다');
    assert.equal(col.rows[0].data_type, 'double precision');
    assert.equal(col.rows[0].is_nullable, 'YES', '초는 비어 있어도 된다');
    assert.equal((await pool.query(`SELECT body, sec FROM lovetree_community_comments WHERE comment_id='old'`)).rows[0].sec, null, '옛 댓글은 글도 초도 그대로다');
    assert.equal((await pool.query(`SELECT body FROM lovetree_community_comments WHERE comment_id='old'`)).rows[0].body, '옛 댓글 0:12');
    await pool.query(`INSERT INTO lovetree_community_comments(product_id,comment_id,share_id,subject_id,body,client_key,sec)
      VALUES('p','new','s','b','새 댓글','k2',12.3)`);
    await assert.rejects(pool.query(`INSERT INTO lovetree_community_comments(product_id,comment_id,share_id,subject_id,body,client_key,sec)
      VALUES('p','bad','s','b','틀린 초','k3',-1)`), e => e.code === '23514', '음수 초는 받지 않는다');
    await pool.query(rollback);
    await pool.query(rollback);
    assert.equal((await columns()).rows.length, 0, '되돌리면 sec 칸이 없어진다');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_community_comments')).rows[0].n, 2, '되돌려도 댓글 행은 남는다');
    await pool.query(migration);
    assert.equal((await columns()).rows[0]?.column_name, 'sec', '다시 적용하면 sec 칸이 돌아온다');
    assert.equal((await pool.query(`SELECT body FROM lovetree_community_comments WHERE comment_id='old'`)).rows[0].body, '옛 댓글 0:12');
  } finally {
    await pool.query('DROP TABLE IF EXISTS lovetree_community_comments');
    await pool.query(await readFile(SCHEMA_PATH, 'utf8'));
    await applyAllMigrations(pool);
    await pool.end();
  }
});
