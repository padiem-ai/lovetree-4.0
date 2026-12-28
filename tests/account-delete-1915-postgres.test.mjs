import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { ACCOUNT_USER_TABLES, DELETED_COMMENT_BODY, DELETED_COMMENT_SUBJECT, createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

// #1915 27번 — 실제 PostgreSQL(실제 schema.sql, 부모 참조 제약 포함)에서 '남의 답글이 달린 댓글을 쓴 사람'의 탈퇴.
// 메모리 대역에는 참조 제약이 없어 이 경우가 시험을 지나쳐 왔다. 이 파일은 tests/*-postgres.test.mjs 묶음으로 CI 의
// 'PostgreSQL 저장·로그인 상태 검증'에서 돈다(연결 문자열이 없으면 건너뛴다).
const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const suffix = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const COMMENTS = 'lovetree_community_comments';

async function fixture() {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  await applySchema(pool);
  const tag = suffix();
  const productId = 'lt-' + tag;
  const who = { leaver: 'leaver-' + tag, replier: 'replier-' + tag, bystander: 'bystander-' + tag };
  const shareId = ('s' + tag).padEnd(24, 'x').slice(0, 24);
  const community = createMomentCommunityRepo(createCommunityRepo(pool), pool);
  await pool.query(
    "INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,discoverable,moment_count) VALUES($1,$2,$3,'tree','moment','book',true,3)",
    [productId, shareId, who.bystander]
  );
  const say = (id, subjectId, parentId = null, momentId = '') => {
    const input = { productId, commentId: id, shareId, subjectId, body: id + ' ' + subjectId, clientKey: 'key-' + id, parentId };
    return momentId ? community.createMomentComment({ ...input, momentId }) : community.createComment(input);
  };
  // 트리 댓글
  await say('t-replied', who.leaver);                          // 남의 답글이 둘 달렸다
  await say('t-reply-1', who.replier, 't-replied');
  await say('t-reply-2', who.bystander, 't-replied');
  await say('t-alone', who.leaver);                            // 답글 없음
  await say('t-self', who.leaver);                             // 자기 답글만 있다
  await say('t-self-reply', who.leaver, 't-self');
  await say('t-other', who.replier);                           // 남의 댓글
  await say('t-on-other', who.leaver, 't-other');              // 탈퇴하는 사람이 남의 댓글에 단 답글
  await say('t-hidden', who.leaver);                           // 숨겨진 댓글 — 지워진 답글만 달려 있다
  await say('t-hidden-reply', who.replier, 't-hidden');
  await pool.query("UPDATE " + COMMENTS + " SET status='hidden' WHERE product_id=$1 AND comment_id='t-hidden'", [productId]);
  await pool.query("UPDATE " + COMMENTS + " SET status='deleted' WHERE product_id=$1 AND comment_id='t-hidden-reply'", [productId]);
  // 순간 댓글
  await say('m-replied', who.leaver, null, 'm1');
  await say('m-reply', who.replier, 'm-replied', 'm1');
  await say('m-alone', who.leaver, null, 'm1');
  // 그 밖의 계정 자료
  const accounts = createAccountRepo(pool);
  await community.setFavorite({ productId, shareId, subjectId: who.leaver, enabled: true });
  await community.setReaction({ productId, shareId, subjectId: who.leaver, enabled: true });
  await accounts.upsertEmail({ productId, subjectId: who.leaver, email: who.leaver + '@example.invalid' });
  await pool.query("INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{\"version\":1,\"trees\":[]}'::jsonb)", [productId, who.leaver]);
  const leave = (subjectId) => accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  const commentRows = async () => new Map((await pool.query(
    'SELECT comment_id, subject_id, body, status, parent_id, client_key FROM ' + COMMENTS + ' WHERE product_id = $1', [productId]
  )).rows.map((row) => [row.comment_id, row]));
  // 문서가 지운다고 한 표마다, 이 사람의 자료가 몇 줄 남았는지 센다(ACCOUNT_USER_TABLES 의 조건을 그대로 쓴다).
  const remaining = async (subjectId) => {
    const counts = {};
    for (const entry of ACCOUNT_USER_TABLES) {
      const exists = (await pool.query('SELECT to_regclass($1) AS name', [entry.table])).rows[0].name;
      if (!exists) continue;
      counts[entry.table] = (await pool.query(
        'SELECT count(*)::int AS n FROM ' + entry.table + ' WHERE product_id = $1 AND (' + entry.where + ')', [productId, subjectId]
      )).rows[0].n;
    }
    return counts;
  };
  return { pool, productId, shareId, who, community, accounts, leave, commentRows, remaining };
}

test('#1915 27번: 답글이 달린 댓글의 주인은 실제 PostgreSQL 에서도 탈퇴하고, 남의 답글은 지워진 댓글 자리 아래에 남는다', { skip }, async () => {
  const { pool, productId, shareId, who, community, leave, commentRows, remaining } = await fixture();
  try {
    // 재현(대조): 고치기 전의 삭제문. 답글이 부모를 가리키는 참조 제약에 삭제 규칙이 없어 23503 으로 막힌다.
    const probe = await pool.connect();
    try {
      await probe.query('BEGIN');
      await assert.rejects(
        probe.query('DELETE FROM ' + COMMENTS + ' WHERE product_id = $1 AND subject_id = $2', [productId, who.leaver]),
        (error) => error.code === '23503'
      );
    } finally { await probe.query('ROLLBACK').catch(() => {}); probe.release(); }

    const before = await remaining(who.leaver);
    for (const table of [COMMENTS, 'lovetree_community_favorites', 'lovetree_community_reactions', 'lovetree_account_emails', 'lovetree_workspaces']) {
      assert.ok(before[table] > 0, table + ' 에 시험 자료가 없어 확인이 헛돌 수 있다');
    }

    const outcome = await leave(who.leaver);
    assert.equal(outcome.deleted, true);

    // 탈퇴 뒤 문서가 지운다고 한 표마다 이 사람의 자료가 0이다.
    const after = await remaining(who.leaver);
    for (const [table, count] of Object.entries(after)) assert.equal(count, 0, table + ' 에 탈퇴자의 자료가 남았다');
    assert.equal((await pool.query('SELECT 1 FROM lovetree_account_deletions WHERE product_id=$1 AND subject_hash=$2', [productId, subjectHash(who.leaver)])).rowCount, 1);

    const rows = await commentRows();
    // 남의 답글이 달린 댓글 셋(남은 답글이 지워진 것뿐인 숨김 댓글 포함)만 지워진 댓글 자리로 남고, 나머지 탈퇴자의 댓글은 지워진다.
    for (const id of ['t-replied', 't-hidden', 'm-replied']) {
      const place = rows.get(id);
      assert.ok(place, id + ' 자리가 없어졌다');
      assert.equal(place.subject_id, DELETED_COMMENT_SUBJECT, id);
      assert.equal(place.status, 'deleted', id);
      assert.equal(place.body, DELETED_COMMENT_BODY, id);
      assert.equal(place.parent_id, null, id);
      assert.equal(place.client_key, id, id);
    }
    for (const id of ['t-alone', 't-self', 't-self-reply', 't-on-other', 'm-alone']) assert.equal(rows.has(id), false, id + ' 는 탈퇴자의 자료라 지워져야 한다');
    for (const [id, parent, owner] of [['t-reply-1', 't-replied', who.replier], ['t-reply-2', 't-replied', who.bystander], ['t-hidden-reply', 't-hidden', who.replier], ['m-reply', 'm-replied', who.replier]]) {
      assert.equal(rows.get(id)?.parent_id, parent, id + ' 의 부모');
      assert.equal(rows.get(id)?.subject_id, owner, id + ' 의 주인');
      assert.equal(rows.get(id)?.body, id + ' ' + owner, id + ' 의 본문은 그대로여야 한다');
    }
    assert.equal(rows.get('t-other')?.subject_id, who.replier);
    for (const row of rows.values()) {
      assert.ok(!row.body.includes(who.leaver) && !row.subject_id.includes(who.leaver) && !row.client_key.includes(who.leaver), row.comment_id + ' 에 탈퇴자 흔적이 남았다');
    }

    // 읽는 쪽: 지워진 부모는 자리 표시로, 보이는 답글은 그 아래에 그대로 나온다. 지워진 답글뿐인 부모는 나오지 않는다.
    const tree = await community.listComments({ productId, shareId });
    const shape = (list) => list.map((row) => [row.id, row.status, row.parentId]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    assert.deepEqual(shape(tree), [
      ['t-other', 'visible', ''], ['t-replied', 'deleted', ''], ['t-reply-1', 'visible', 't-replied'], ['t-reply-2', 'visible', 't-replied']
    ]);
    assert.ok(!tree.some((row) => row.id === 't-hidden'));
    const moment = await community.listMomentComments({ productId, shareId, momentId: 'm1' });
    assert.deepEqual(shape(moment), [['m-replied', 'deleted', ''], ['m-reply', 'visible', 'm-replied']]);
    assert.equal((await community.stats({ productId, shareId, viewerSubjectId: who.bystander })).comments, 3, '보이는 댓글 수에 지워진 댓글 자리는 들어가지 않는다');

    // 같은 계정으로 다시 불러도 멈추지 않고, 다른 사람의 자료는 건드리지 않는다.
    await leave(who.leaver);
    assert.equal((await commentRows()).size, rows.size);
    assert.equal((await remaining(who.bystander))[COMMENTS], 1);
  } finally { await pool.end(); }
});

test('#1915 27번: 답글을 쓴 사람이 이어서 탈퇴해도 멈추지 않고, 지워진 자리 아래 다른 사람의 답글은 남는다', { skip }, async () => {
  const { pool, productId, shareId, who, community, leave, commentRows, remaining } = await fixture();
  try {
    await leave(who.leaver);
    await leave(who.replier);
    for (const [table, count] of Object.entries(await remaining(who.replier))) assert.equal(count, 0, table + ' 에 탈퇴자의 자료가 남았다');
    const rows = await commentRows();
    for (const id of ['t-reply-1', 't-other', 't-hidden-reply', 'm-reply']) assert.equal(rows.has(id), false, id);
    assert.equal(rows.get('t-reply-2')?.parent_id, 't-replied', '남은 사람의 답글은 그대로다');
    assert.deepEqual((await community.listComments({ productId, shareId })).map((row) => row.id), ['t-replied', 't-reply-2']);
    assert.deepEqual(await community.listMomentComments({ productId, shareId, momentId: 'm1' }), [], '답글이 모두 사라진 자리는 목록에 나오지 않는다');
  } finally { await pool.end(); }
});

test('#2441 번역·언어 판별 행은 작성자가 지운 댓글과 같은 처리에서, 탈퇴와 같은 트랜잭션에서 지워진다 — 운영 숨김은 지우지 않는다', { skip }, async () => {
  const { pool, productId, shareId, who, community, leave, remaining } = await fixture();
  try {
    const hash = 'a'.repeat(64);
    const translation = (author, kind, id) => pool.query(
      "INSERT INTO lovetree_text_translations (product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, status, translated_text, source_language) VALUES ($1, $2, $3, $4, $5, 'ko', 'ready', '번역', 'en')",
      [productId, author, kind, id, hash]
    );
    const detection = (author, kind, id) => pool.query(
      "INSERT INTO lovetree_text_language_detections (product_id, author_subject_id, source_kind, source_id, source_hash, source_language, confidence) VALUES ($1, $2, $3, $4, $5, 'ja', 0.97)",
      [productId, author, kind, id, hash]
    );
    const usage = (subjectId, used) => pool.query(
      "INSERT INTO lovetree_translation_daily_usage (product_id, usage_day, scope, subject_hash, used_calls) VALUES ($1, '2026-12-10', 'requester', $2, $3)",
      [productId, subjectHash(subjectId), used]
    );
    const count = async (table, where = '', params = []) => (await pool.query(
      'SELECT count(*)::int AS n FROM ' + table + ' WHERE product_id = $1' + where, [productId, ...params]
    )).rows[0].n;
    const say = (id, subjectId) => community.createComment({ productId, commentId: id, shareId, subjectId, body: 'hello ' + id, clientKey: 'key-' + id, parentId: null });

    // ① 작성자가 지운 댓글: 번역·판별이 같은 트랜잭션에서 사라지고, 운영 숨김은 지우지 않는다(읽을 때 다시 확인하고 30일 뒤 정리).
    await say('tr-mine', who.replier);
    await say('tr-hidden', who.replier);
    for (const id of ['tr-mine', 'tr-hidden']) { await translation(who.replier, 'comment', id); await detection(who.replier, 'comment', id); }
    assert.equal((await community.deleteComment({ productId, commentId: 'tr-mine', subjectId: who.replier })).status, 'deleted');
    assert.equal(await count('lovetree_text_translations', " AND source_id = 'tr-mine'"), 0, '지운 댓글의 번역');
    assert.equal(await count('lovetree_text_language_detections', " AND source_id = 'tr-mine'"), 0, '지운 댓글의 판별');
    assert.equal((await community.deleteComment({ productId, commentId: 'tr-hidden', subjectId: who.bystander, admin: true })).status, 'hidden');
    assert.equal(await count('lovetree_text_translations', " AND source_id = 'tr-hidden'"), 1, '운영 숨김의 번역은 남는다');

    // ② 탈퇴: 글쓴이 키 두 표와 요청자 요약값 횟수 표가 같은 처리에서 지워지고, 다른 사람 것은 그대로다.
    await translation(who.leaver, 'tree_title', 'tree');
    await translation(who.leaver, 'moment_title', 'm1');
    await translation(who.leaver, 'comment', 'tr-leaver-comment');
    await detection(who.leaver, 'moment_title', 'm1');
    await translation(who.bystander, 'tree_title', 'tree-other');
    await usage(who.leaver, 3);
    await usage(who.bystander, 2);
    const before = await remaining(who.leaver);
    for (const table of ['lovetree_text_translations', 'lovetree_text_language_detections', 'lovetree_translation_daily_usage']) assert.ok(before[table] > 0, table + ' 에 시험 자료가 없어 확인이 헛돌 수 있다');
    assert.equal((await leave(who.leaver)).deleted, true);
    const after = await remaining(who.leaver);
    for (const table of ['lovetree_text_translations', 'lovetree_text_language_detections', 'lovetree_translation_daily_usage']) assert.equal(after[table], 0, table + ' 에 탈퇴자의 자료가 남았다');
    assert.equal(await count('lovetree_text_translations', ' AND author_subject_id = $2', [who.bystander]), 1, '다른 사람의 번역은 그대로');
    assert.equal(await count('lovetree_text_translations', " AND source_id = 'tr-hidden'"), 1);
    assert.equal(await count('lovetree_translation_daily_usage', ' AND subject_hash = $2', [subjectHash(who.leaver)]), 0, '탈퇴자의 하루 횟수');
    assert.equal(await count('lovetree_translation_daily_usage', ' AND subject_hash = $2', [subjectHash(who.bystander)]), 1, '다른 사람의 하루 횟수');
  } finally { await pool.end(); }
});

// #3063: 이야기책 표가 아직 없어도 탈퇴 트랜잭션은 커밋된다. 그 표만 없고, 작업 공간과 메일은 실제로 삭제된다.
test('#3063: 이야기책 표가 없어도 탈퇴는 커밋되고 다른 표의 행은 삭제된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const tag = suffix();
  const productId = 'lt-' + tag;
  const subjectId = 'leaver-' + tag;
  const accounts = createAccountRepo(pool);
  try {
    await applySchema(pool);
    await pool.query(
      "INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{\"version\":1,\"trees\":[]}'::jsonb)",
      [productId, subjectId]
    );
    await accounts.upsertEmail({ productId, subjectId, email: subjectId + '@example.invalid' });
    assert.equal((await pool.query('SELECT to_regclass($1) AS name', ['lovetree_v5_story_books'])).rows[0].name, 'lovetree_v5_story_books');
    await pool.query('DROP TABLE lovetree_v5_story_books');
    assert.equal((await pool.query('SELECT to_regclass($1) AS name', ['lovetree_v5_story_books'])).rows[0].name, null);
    const outcome = await accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
    assert.equal(outcome.deleted, true);
    assert.equal(outcome.tables.lovetree_v5_story_books, 0);
    assert.equal((await pool.query('SELECT 1 FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=$2', [productId, subjectId])).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM lovetree_account_emails WHERE product_id=$1 AND subject_id=$2', [productId, subjectId])).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM lovetree_account_deletions WHERE product_id=$1 AND subject_hash=$2', [productId, subjectHash(subjectId)])).rowCount, 1);
  } finally {
    try { await applySchema(pool); }
    finally { await pool.end(); }
  }
});

// 삭제 목록을 시험의 정답으로 재사용하지 않는다. 아래 순서는 자식 표가 부모 표보다 먼저다.
const memberTables = [
  'lovetree_agreements', 'lovetree_v5_collects', 'lovetree_v5_falls', 'lovetree_v5_tree_extras',
  'lovetree_v5_country_consents', 'lovetree_v5_match_prefs', 'lovetree_v5_share_state',
  'lovetree_v5_plays', 'lovetree_v5_play_counts', 'lovetree_v5_story_books',
  'lovetree_v5_discovery_reactions', 'lovetree_v5_discoveries', 'lovetree_v5_cup_plays', 'lovetree_v5_cups',
  'lovetree_v5_show_say_hearts', 'lovetree_v5_show_says', 'lovetree_v5_picks', 'lovetree_v5_show_asks', 'lovetree_v5_fan_seats',
  'lovetree_v5_edit_hearts', 'lovetree_v5_edits', 'lovetree_v5_dances'
];

async function addMemberRows(pool, productId, subject, mark, count) {
  const share = mark.repeat(24);
  const book = 'sb.' + mark.repeat(43);
  const run = (sql, ...extra) => pool.query(sql, [productId, subject, ...extra]);
  await run(`INSERT INTO lovetree_workspaces(product_id, subject_id, doc)
             VALUES ($1, $2, '{"version":1,"trees":[]}')`);
  await run(`INSERT INTO lovetree_shares(product_id, subject_id, share_id, tree_id, entry_moment_id, initial_view)
             VALUES ($1, $2, $3, 'tree', 'moment', 'book')`, share);
  await run(`INSERT INTO lovetree_agreements(product_id, subject_id, terms_version, privacy_version, age14)
             VALUES ($1, $2, 't1', 'p1', true)`);
  await run(`INSERT INTO lovetree_v5_collects(product_id, subject_id, person_id) VALUES ($1, $2, 'star')`);
  await run(`INSERT INTO lovetree_v5_falls(product_id, subject_id, person_id, day) VALUES ($1, $2, 'star', '2026-12-20')`);
  await run(`INSERT INTO lovetree_v5_tree_extras(product_id, subject_id, tree_id) VALUES ($1, $2, 'tree')`);
  await run(`INSERT INTO lovetree_v5_country_consents(product_id, subject_id, country_public) VALUES ($1, $2, true)`);
  await run(`INSERT INTO lovetree_v5_match_prefs(product_id, subject_id, match_on) VALUES ($1, $2, true)`);
  await run(`INSERT INTO lovetree_v5_share_state(product_id, subject_id, share_id) VALUES ($1, $2, $3)`, share);
  await run(`INSERT INTO lovetree_v5_plays(product_id, subject_id, play_id, client_key, game_id, result)
             VALUES ($1, $2, $3, $3, 'cup', 'done')`, share);
  await run(`INSERT INTO lovetree_v5_play_counts(product_id, subject_id, game_id, day)
             VALUES ($1, $2, 'cup', '2026-12-20')`);
  await run(`INSERT INTO lovetree_v5_story_books(product_id, subject_id, book_id, tree_id, book)
             VALUES ($1, $2, $3, 'tree', '{"title":"book"}')`, book);
  await run(`INSERT INTO lovetree_v5_discoveries(product_id, subject_id, discovery_id, source, tree_id, moment_id, title)
             VALUES ($1, $2, $3, 'moment', 'tree', 'moment', 'title')`, share);
  await run(`INSERT INTO lovetree_v5_discovery_reactions(product_id, subject_id, discovery_id, kind)
             VALUES ($1, $2, $3, 'saved')`, share);
  await run(`INSERT INTO lovetree_v5_cups(product_id, subject_id, cup_id, title, candidates)
             VALUES ($1, $2, $3, 'cup', '[{"key":"c1"},{"key":"c2"},{"key":"c3"},{"key":"c4"}]')`, share);
  await run(`INSERT INTO lovetree_v5_cup_plays(product_id, subject_id, cup_id, winner) VALUES ($1, $2, $3, 'c1')`, share);
  await run(`INSERT INTO lovetree_v5_show_says(product_id, subject_id, say_id, show_key, body) VALUES ($1, $2, $3, 'song|tv|day', 'say')`, 'sy.' + share);
  await run(`INSERT INTO lovetree_v5_show_say_hearts(product_id, subject_id, say_id) VALUES ($1, $2, $3)`, 'sy.' + share);
  await run(`INSERT INTO lovetree_v5_picks(product_id, subject_id, kind, item) VALUES ($1, $2, 'pal', 'wave')`);
  await run(`INSERT INTO lovetree_v5_show_asks(product_id, subject_id, ask_id, kind, what) VALUES ($1, $2, $3, 'open', 'show')`, 'ak.' + share);
  await run(`INSERT INTO lovetree_v5_fan_seats(product_id, subject_id, seat_id, stage_video, seat_video) VALUES ($1, $2, $3, 'stage0video', $4)`, 'fs.' + share, mark.repeat(11));
  await run(`INSERT INTO lovetree_v5_edits(product_id, subject_id, edit_id, stage_video, cut) VALUES ($1, $2, $3, 'stage0video', '0~stage0video.90')`, 'ed.' + share);
  await run(`INSERT INTO lovetree_v5_edit_hearts(product_id, subject_id, edit_id) VALUES ($1, $2, $3)`, 'ed.' + share);
  await run(`INSERT INTO lovetree_v5_dances(product_id, subject_id, dance_id, name, people, bytes, digest, pack) VALUES ($1, $2, $3, 'dance', 1, 3, 'd', 'abc'::bytea)`, 'dn.' + share);
  await pool.query(`INSERT INTO lovetree_share_flow(product_id, day, surface, step, audience, share_id, count)
                    VALUES ($1, '2026-12-20', 'v51', 'open', 'guest', $2, $3)`, [productId, share, count]);
  return share;
}

test('탈퇴 전후에 새 표 24개의 회원별 기록과 방 참여, 공유 합계를 실제 PostgreSQL에서 대조한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'lt-' + suffix();
  const a = 'first-' + productId;
  const b = 'next-' + productId;
  const read = async (sql) => (await pool.query(sql, [productId])).rows;
  const rooms = () => read(`SELECT host_subject_id, guest_subject_id FROM lovetree_v5_rooms
                            WHERE product_id=$1 ORDER BY room_key`);
  const totals = () => read(`SELECT share_id, count::int AS n FROM lovetree_share_flow
                             WHERE product_id=$1 ORDER BY share_id`);
  let started = false;
  try {
    await applySchema(pool);
    started = true;
    const first = await addMemberRows(pool, productId, a, 'a', 2);
    const next = await addMemberRows(pool, productId, b, 'b', 5);
    await pool.query(`INSERT INTO lovetree_share_flow(product_id, day, surface, step, audience, share_id, count)
                      VALUES ($1, '2026-12-20', 'v51', 'open', 'guest', '', 7)`, [productId]);
    await pool.query(`INSERT INTO lovetree_v5_rooms(product_id, room_key, game_id, host_subject_id, guest_subject_id, expires_at)
                      VALUES ($1, $2, 'duo', $5, $6, now() + interval '1 hour'),
                             ($1, $3, 'duo', $6, $5, now() + interval '1 hour'),
                             ($1, $4, 'duo', $6, NULL, now() + interval '1 hour')`,
                      [productId, first, next, 'c'.repeat(24), a, b]);

    const kept = new Map();
    for (const table of memberTables) {
      const rows = await read(`SELECT * FROM ${table} WHERE product_id=$1`);
      assert.deepEqual(rows.map(row => row.subject_id).sort(), [a, b].sort(), table);
      kept.set(table, rows.find(row => row.subject_id === b));
    }
    const otherRoom = { host_subject_id: b, guest_subject_id: null };
    assert.deepEqual(await rooms(), [
      { host_subject_id: a, guest_subject_id: b },
      { host_subject_id: b, guest_subject_id: a },
      otherRoom
    ]);
    const otherTotal = { share_id: next, n: 5 };
    assert.deepEqual(await totals(), [{ share_id: '', n: 7 }, { share_id: first, n: 2 }, otherTotal]);

    const result = await createAccountRepo(pool).deleteAll({ productId, subjectId: a, subjectHash: subjectHash(a) });
    assert.equal(result.deleted, true);
    // 부모 행의 연쇄 삭제로만 통과하지 않도록 회원별 직접 처리 건수도 확인한다.
    for (const [table, expected] of kept) {
      assert.equal(result.tables[table], 1, table);
      assert.deepEqual(await read(`SELECT * FROM ${table} WHERE product_id=$1`), [expected], table);
    }
    assert.equal(result.tables.lovetree_v5_rooms, 2);
    assert.equal(result.tables.lovetree_share_flow, 1);
    assert.deepEqual(await rooms(), [otherRoom]);
    assert.deepEqual(await totals(), [{ share_id: '', n: 9 }, otherTotal]);
  } finally {
    try {
      if (started) {
        const tables = [...memberTables, 'lovetree_v5_rooms', 'lovetree_share_flow', 'lovetree_shares',
          'lovetree_workspaces', 'lovetree_account_deletions'];
        for (const table of tables) {
          await pool.query(`DELETE FROM ${table} WHERE product_id=$1`, [productId]);
        }
      }
    } finally {
      await pool.end();
    }
  }
});
