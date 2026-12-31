// #3376 5.1 종의 발견 소식: 발견 두 개·다른 날 반응·차단·정지·지운 발견·다른 종류 소식이 섞일 때의 SQL을 실제 PostgreSQL에서 확인한다.
// DB가 없으면 건너뛴다(CI의 격리 PostgreSQL 잡에서 돈다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createMyNewsRepo } from '../server/db/my-news-postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const suffix = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const VIDEO_A = 'dQw4w9WgXcQ', VIDEO_B = 'abcdef12345';

test('#3376 PostgreSQL: 5.1 발견 소식은 발견 하나에 한 줄, 4.1·5 쿼리는 예전 묶음 그대로다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  try {
    await applySchema(pool);
    const community = createCommunityRepo(pool), moments = createMomentCommunityRepo(community, pool), news = createMyNewsRepo(moments, pool);
    const tag = suffix(), productId = 'lt-' + tag;
    const owner = 'owner-' + tag, actorA = 'actor-a-' + tag, actorB = 'actor-b-' + tag, actorC = 'actor-c-' + tag, follower = 'follower-' + tag;
    for (const subjectId of [owner, actorA, actorB, actorC, follower]) {
      await pool.query(`INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{"version":1,"trees":[]}'::jsonb)`, [productId, subjectId]);
    }
    const discA = ('discA' + tag).padEnd(24, 'a').slice(0, 24), discB = ('discB' + tag).padEnd(24, 'b').slice(0, 24);
    const treeId = 'tree-' + tag, momentId = 'moment-' + tag;
    const T1 = '2026-12-01T10:00:00.000Z', T2 = '2026-12-02T10:00:00.000Z', T3 = '2026-12-03T10:00:00.000Z';
    // 발견 둘: A는 순간에서 만든 발견(트리·순간 번호), B는 링크 발견(갈 곳 없음).
    for (const [id, source, tree, moment, video, title, at] of [
      [discA, 'moment', treeId, momentId, VIDEO_A, '첫 번째 발견', T1],
      [discB, 'link', '', '', VIDEO_B, '두 번째 발견', T2]
    ]) {
      await pool.query(
        `INSERT INTO lovetree_v5_discoveries(product_id,discovery_id,subject_id,source,tree_id,moment_id,video_id,start_sec,end_sec,title,subject_name,subject_type,reason,visibility,created_at,updated_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,0,12,$8,'','etc','','public',$9,$9)`,
        [productId, id, owner, source, tree, moment, video, title, at]
      );
    }
    // 다른 날의 반응: A는 T1·T2, B는 T3. 다른 종류의 소식(팔로우)도 T1에 섞는다.
    for (const [id, actor, at] of [
      [discA, actorA, T1], [discA, actorB, T2], [discA, actorC, T2], [discB, actorA, T3]
    ]) {
      await pool.query(`INSERT INTO lovetree_v5_discovery_reactions(product_id,discovery_id,subject_id,kind,created_at) VALUES($1,$2,$3,'fell',$4)`, [productId, id, actor, at]);
    }
    await pool.query(`INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id,created_at) VALUES($1,$2,$3,$4)`, [productId, follower, owner, T1]);

    const list = (v51) => news.listMyNewsLines({ productId, subjectId: owner, limit: 50, targets: {}, v51 });
    const unread = (v51, after = null) => news.unreadNewsCount({ productId, subjectId: owner, after, targets: {}, v51 });
    const unreadKinds = (v51, after = null) => news.unreadNewsByKind({ productId, subjectId: owner, after, targets: {}, v51 });
    const sortById = (rows) => rows.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));

    // v51=true: 발견 하나에 한 줄(다른 날 반응을 합침), 제목·영상·발견 번호·순간 주소, 다른 종류 소식도 섞임.
    const v51 = await list(true);
    const v51Discovery = v51.filter((line) => line.kind === 'discovery');
    assert.equal(v51Discovery.length, 2, '발견 하나에 소식은 한 줄');
    const a = v51Discovery.find((line) => line.discoveryId === discA), b = v51Discovery.find((line) => line.discoveryId === discB);
    assert.deepEqual([a.id, a.count, a.title, a.video, a.source, a.treeId, a.momentId], ['discovery|' + discA, 3, '첫 번째 발견', VIDEO_A, 'moment', treeId, momentId]);
    assert.deepEqual(a.actorSubjectIds.slice().sort(), [actorA, actorB, actorC].sort(), '차단·정지 전에는 세 사람 모두 센다');
    assert.deepEqual([b.id, b.count, b.title, b.video, b.source, b.treeId, b.momentId], ['discovery|' + discB, 1, '두 번째 발견', VIDEO_B, 'link', '', '']);
    assert.deepEqual(v51.filter((line) => line.kind === 'follow').map((line) => [line.count, line.targetKind]), [[1, 'member']], '다른 종류의 소식이 섞인다');
    assert.deepEqual(await unread(true), 3, '안 읽은 수: 발견 둘 + 팔로우 하나');
    assert.deepEqual(await unreadKinds(true), { discovery: 2, follow: 1 });
    assert.deepEqual(await unread(true, T1), 2, 'T1 뒤 새로 생긴 줄만 센다');
    assert.deepEqual(await unreadKinds(true, T1), { discovery: 2 });

    // v51=false(4.1·5): 예전 하루 묶음 그대로, 새 필드 없음.
    const old = await list(false);
    const oldDiscovery = old.filter((line) => line.kind === 'discovery');
    assert.deepEqual(oldDiscovery.map((line) => line.count).sort((x, y) => x - y), [1, 1, 2], '예전에는 날짜마다 줄이 나뉘고 같은 날 발견은 합쳐진다');
    assert.ok(oldDiscovery.every((line) => !('discoveryId' in line) && !('title' in line) && !('video' in line) && !('source' in line) && line.treeId === '' && line.momentId === ''), '4.1·5 응답 모양은 그대로');
    assert.equal(old.filter((line) => line.kind === 'follow').length, 1);
    assert.equal(await unread(false), 4, '예전 안 읽은 수: 날짜별 발견 셋 + 팔로우 하나');
    assert.deepEqual(await unreadKinds(false), { discovery: 3, follow: 1 });

    // 차단: A의 actorA가 빠져 A는 2명, B는 남은 사람이 없어 줄이 사라진다. v51=false도 같은 사람 기준으로 빠진다.
    await community.blockOwner({ productId, blockerSubjectId: owner, blockedSubjectId: actorA });
    for (const v51Mode of [true, false]) {
      const rows = (await list(v51Mode)).filter((line) => line.kind === 'discovery');
      if (v51Mode) {
        assert.deepEqual(rows.map((line) => [line.discoveryId, line.count]), [[discA, 2]], 'v51 차단: A는 2명, B는 줄이 없다');
        assert.deepEqual(rows[0].actorSubjectIds.slice().sort(), [actorB, actorC].sort());
        assert.deepEqual(await unreadKinds(true), { discovery: 1, follow: 1 });
        assert.equal(await unread(true), 2);
      } else {
        assert.deepEqual(rows.map((line) => line.count).sort((x, y) => x - y), [2], 'v51=false 차단: 남은 사람이 있는 날짜 줄만 남는다');
        assert.equal(await unread(false), 2);
        assert.deepEqual(await unreadKinds(false), { discovery: 1, follow: 1 });
      }
    }
    await community.unblockOwner({ productId, blockerSubjectId: owner, blockedSubjectId: actorA });
    assert.deepEqual(sortById((await list(true)).filter((line) => line.kind === 'discovery')).map((line) => [line.discoveryId, line.count]), [[discA, 3], [discB, 1]].sort((x, y) => String(x[0]).localeCompare(String(y[0]))), '차단을 풀면 돌아온다');

    // 정지: actorC가 빠져 A는 2명, B는 1명 그대로.
    await community.applySanction({ productId, subjectId: actorC, kind: 'suspend', reason: '시험', endsAt: new Date(Date.now() + 86400000).toISOString(), actorSubjectId: 'admin-' + tag });
    for (const v51Mode of [true, false]) {
      const rows = (await list(v51Mode)).filter((line) => line.kind === 'discovery');
      if (v51Mode) {
        assert.deepEqual(sortById(rows).map((line) => [line.discoveryId, line.count]), [[discA, 2], [discB, 1]].sort((x, y) => String(x[0]).localeCompare(String(y[0]))), 'v51 정지: A는 2명, B는 1명');
        assert.deepEqual(rows.find((line) => line.discoveryId === discA).actorSubjectIds.slice().sort(), [actorA, actorB].sort());
        assert.equal(await unread(true), 3);
        assert.deepEqual(await unreadKinds(true), { discovery: 2, follow: 1 });
      } else {
        assert.equal(rows.length, 3, 'v51=false 정지: 날짜별 세 줄');
        assert.equal(await unread(false), 4);
        assert.deepEqual(await unreadKinds(false), { discovery: 3, follow: 1 });
      }
    }

    // 지운 발견: 반응이 연쇄 삭제되어 두 모드 모두 발견 소식이 사라진다.
    await pool.query(`DELETE FROM lovetree_v5_discoveries WHERE product_id=$1 AND discovery_id=$2`, [productId, discA]);
    const afterOne = (await list(true)).filter((line) => line.kind === 'discovery');
    assert.deepEqual(afterOne.map((line) => [line.discoveryId, line.count]), [[discB, 1]], 'v51: A를 지우면 A 소식만 사라진다');
    assert.deepEqual((await list(false)).filter((line) => line.kind === 'discovery').map((line) => line.count), [1], 'v51=false: A를 지우면 A가 있던 날짜 줄도 사라진다');
    await pool.query(`DELETE FROM lovetree_v5_discoveries WHERE product_id=$1 AND discovery_id=$2`, [productId, discB]);
    for (const v51Mode of [true, false]) {
      const left = await list(v51Mode);
      assert.deepEqual(left.filter((line) => line.kind === 'discovery'), [], '지운 발견의 소식은 사라진다');
      assert.equal(left.filter((line) => line.kind === 'follow').length, 1, '다른 종류의 소식은 남는다');
      assert.equal(await unread(v51Mode), 1);
      assert.deepEqual(await unreadKinds(v51Mode), { follow: 1 });
    }
  } finally {
    for (const table of ['lovetree_community_moderation_audit', 'lovetree_community_member_sanctions', 'lovetree_community_blocks', 'lovetree_community_follows', 'lovetree_v5_discoveries', 'lovetree_workspaces']) await pool.query('DELETE FROM ' + table + ' WHERE product_id=$1', [productId]).catch(() => {});
    await pool.end();
  }
});
