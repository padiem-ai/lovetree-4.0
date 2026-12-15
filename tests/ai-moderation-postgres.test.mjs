import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { addMoment, createTree } from '../src/domain.js';
import { AI_MODERATION_ACTOR, createAutoModerator } from '../server/ai-auto-moderation.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createMyNewsRepo } from '../server/db/my-news-postgres.js';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : '격리 PostgreSQL 시험 주소 없음';
const deferred = () => Promise.withResolvers();
const testOptions = { skip, timeout: 10_000 };
const shortWaitMs = 1_000;

async function scenario(onLock, testCase) {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 3, statement_timeout: 3_000 });
  let schemaReady = false;
  const observed = {
    query: (...args) => pool.query(...args),
    async connect() {
      const client = await pool.connect();
      return {
        release: () => client.release(),
        async query(sql, args) {
          const locking = /FOR UPDATE\b/i.test(sql);
          const result = client.query(sql, args);
          if (locking) onLock?.('started', client.processID, sql);
          const rows = await result;
          if (locking) await onLock?.('acquired', client.processID, sql);
          return rows;
        }
      };
    }
  };
  const productId = 'moderation-lock-' + randomUUID();
  const subjectId = 'owner';
  const shareId = 'moderation-share-0000001';
  const requested = deferred(), respond = deferred();
  let moderator;
  try {
    await applySchema(pool);
    schemaReady = true;
    let tree = createTree({ subject: '트리', title: '첫째', note: '첫째 본문' });
    tree = addMoment(tree, { title: '둘째', note: '둘째 본문' }, tree.moments[0].id);
    const doc = { version: 1, trees: [tree] };
    await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES ($1,$2,$3)', [productId, subjectId, doc]);
    const shareRepo = createShareRepo(pool), workspaceRepo = createWorkspaceRepo(pool);
    const visibilityRepo = createTreeVisibilityRepo(pool);
    await visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
    await shareRepo.create({ productId, shareId, subjectId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length });
    const communityRepo = createMyNewsRepo(createMomentCommunityRepo(createCommunityRepo(observed), observed), observed);
    moderator = createAutoModerator({
      productId, communityRepo, shareRepo, workspaceRepo, visibilityRepo, enabled: true, autoHide: true,
      judge: async ({ target }) => {
        requested.resolve(target);
        await respond.promise;
        return { status: 'ok', decision: { target_id: target.target_id, verdict: 'hide', category: 'spam', confidence: 0.99 } };
      }
    });
    await testCase({ pool, communityRepo, workspaceRepo, visibilityRepo, moderator, productId, subjectId, shareId, tree, doc, requested, respond });
  } finally {
    respond.resolve();
    try {
      await moderator?.waitForIdle();
      // 다음 파일의 스키마 재적용이 이 시험의 순간 숨김 감사에 막히지 않도록 시험 제품만 지운다.
      if (schemaReady) await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1', [productId]);
    } finally {
      await pool.end();
    }
  }
}

async function seesBlock(connection, waiterId, ownerId) {
  const until = performance.now() + shortWaitMs;
  do {
    const { rows: [row] } = await connection.query('SELECT $2::int = ANY(pg_blocking_pids($1::int)) AS waiting', [waiterId, ownerId]);
    if (row.waiting) return true;
    await delay(10);
  } while (performance.now() < until);
  return false;
}

async function within(promise, explanation) {
  const controller = new AbortController();
  try {
    return await Promise.race([promise, delay(shortWaitMs, null, { signal: controller.signal }).then(() => assert.fail(explanation))]);
  } finally {
    controller.abort();
  }
}

function nextSave({ workspaceRepo, productId, subjectId, doc }, expectedRevision, suffix) {
  const requestHash = createHash('sha256').update(JSON.stringify({ expectedRevision, doc })).digest('hex');
  return workspaceRepo.commit({ productId, subjectId, doc, expectedRevision, clientKey: 'moderation-' + suffix, requestHash });
}

function reviewMoment({ moderator, shareId }, momentId) {
  assert.equal(moderator.reviewReport({ shareId, targetKind: 'moment', momentId }), true);
}

test('PostgreSQL: 판단 적용은 댓글 행 잠금을 기다리고 수정된 댓글은 사람 검토로 남긴다', testOptions, async () => {
  const lock = deferred();
  await scenario((phase, pid, sql) => {
    if (phase === 'started' && sql.includes('lovetree_community_comments')) lock.resolve(pid);
  }, async ({ pool, communityRepo, moderator, productId, shareId, requested, respond }) => {
    const commentId = 'comment-being-edited';
    await communityRepo.createComment({ productId, shareId, commentId, subjectId: 'reader', clientKey: 'first-comment', body: '수정 전 본문' });
    assert.equal(moderator.reviewComment({ id: commentId, shareId }), true);
    await within(requested.promise, '판단 요청이 시작되지 않았습니다');
    const editor = await pool.connect();
    try {
      await editor.query('BEGIN');
      await editor.query('UPDATE lovetree_community_comments SET body=$3, updated_at=clock_timestamp() WHERE product_id=$1 AND comment_id=$2', [productId, commentId, '수정한 본문']);
      respond.resolve();
      const applyingPid = await within(lock.promise, '판단 적용이 댓글 행을 잠그지 않았습니다');
      assert.notEqual(applyingPid, editor.processID);
      assert.equal(await seesBlock(editor, applyingPid, editor.processID), true);
      await editor.query('COMMIT');
    } finally {
      await editor.query('ROLLBACK');
      editor.release();
    }
    await moderator.waitForIdle();
    const comment = await communityRepo.getComment({ productId, commentId });
    assert.equal(comment.status, 'visible');
    assert.equal(comment.body, '수정한 본문');
    assert.equal((await moderator.listReviews()).find(row => row.targetId === commentId)?.state, 'review');
  });
});

test('PostgreSQL: 순간 판단 호출에는 잠금이 없고 적용 중 같은 주인의 저장 대기가 짧다', testOptions, async t => {
  let onAcquired;
  await scenario((phase, _pid, sql) => {
    if (phase === 'acquired' && sql.includes('lovetree_workspaces')) onAcquired?.();
  }, async ctx => {
    const { communityRepo, moderator, productId, subjectId, tree, requested, respond } = ctx;
    const momentId = tree.moments[0].id;
    reviewMoment(ctx, momentId);
    await within(requested.promise, '판단 요청이 시작되지 않았습니다');
    const first = performance.now();
    const saved = await within(nextSave(ctx, 1, 'while-judging'), 'AI 응답을 기다리는 동안 저장이 막혔습니다');
    t.diagnostic(`판단 응답 대기 중 같은 주인 저장: ${(performance.now() - first).toFixed(1)} ms`);
    assert.equal(saved.status, 'saved');
    const writer = deferred();
    onAcquired = () => {
      onAcquired = null;
      const start = performance.now();
      writer.resolve(nextSave(ctx, 2, 'while-applying').then(result => ({ result, elapsed: performance.now() - start })));
    };
    respond.resolve();
    const { result, elapsed } = await within(writer.promise, '적용 중 같은 주인 저장이 1초 안에 끝나지 않았습니다');
    t.diagnostic(`판단 적용과 겹친 같은 주인 저장: ${elapsed.toFixed(1)} ms (저장 전체, 잠금 대기 포함)`);
    assert.equal(result.status, 'saved');
    assert.equal(result.revision, 3);
    await moderator.waitForIdle();
    assert.equal((await moderator.listReviews()).find(row => row.targetId === momentId)?.state, 'review');
    assert.deepEqual(await communityRepo.listHiddenMoments({ productId, trees: [{ subjectId, treeId: tree.id }] }), []);
    const latest = await communityRepo.latestModerationAudit({ productId, targetType: 'moment', targetId: momentId });
    assert.equal(latest.actorSubjectId, AI_MODERATION_ACTOR);
    assert.equal(JSON.parse(latest.reason).state, 'review');
  });
});


test('PostgreSQL: 정상 숨김 적용 뒤 잠금이 풀리면 대기하던 같은 주인 저장이 곧 끝난다', testOptions, async t => {
  const applying = deferred(), release = deferred();
  await scenario(async (phase, pid, sql) => {
    if (phase !== 'acquired' || !sql.includes('lovetree_workspaces')) return;
    applying.resolve(pid);
    await release.promise;
  }, async ctx => {
    const { pool, communityRepo, moderator, productId, subjectId, tree, requested, respond } = ctx;
    const momentId = tree.moments[0].id;
    let writer, saving;
    try {
      reviewMoment(ctx, momentId);
      await within(requested.promise, '판단 요청이 시작되지 않았습니다');
      respond.resolve();
      const applyingPid = await within(applying.promise, '순간 적용이 원본 행을 잠그지 않았습니다');
      writer = await pool.connect();
      const workspaceRepo = createWorkspaceRepo({ connect: async () => ({
        query: (...args) => writer.query(...args), release() {}
      }) });
      saving = nextSave({ ...ctx, workspaceRepo }, 1, 'while-hiding');
      assert.notEqual(writer.processID, applyingPid);
      assert.equal(await seesBlock(pool, writer.processID, applyingPid), true);
      const start = performance.now();
      release.resolve();
      const result = await within(saving, '숨김 적용 재개 뒤 같은 주인 저장이 1초 안에 끝나지 않았습니다');
      t.diagnostic(`잠금 확인 후 숨김 적용 재개부터 같은 주인 저장 완료까지: ${(performance.now() - start).toFixed(1)} ms`);
      assert.equal(result.status, 'saved');
      assert.equal(result.revision, 2);
    } finally {
      release.resolve();
      await saving?.catch(() => {});
      writer?.release();
    }
    await moderator.waitForIdle();
    assert.equal((await moderator.listReviews()).find(row => row.targetId === momentId)?.state, 'auto_hidden');
    const hidden = await communityRepo.listHiddenMoments({ productId, trees: [{ subjectId, treeId: tree.id }] });
    assert.deepEqual(hidden.map(row => row.momentId), [momentId]);
  });
});


test('PostgreSQL: 운영자가 신고를 통과하면 늦은 AI 숨김은 사람 검토에 남는다', testOptions, async () => {
  await scenario(null, async ({ communityRepo, moderator, productId, shareId, tree, requested, respond }) => {
    const report = { productId, reportId: 'moment-report', shareId, momentId: tree.moments[0].id,
      subjectId: 'reader', clientKey: 'report-1', reason: '검토 요청' };
    await communityRepo.createReport(report);
    reviewMoment({ moderator, shareId }, report.momentId);
    await within(requested.promise, '판단 요청이 시작되지 않았습니다');
    assert.equal((await communityRepo.moderateMomentReport({
      ...report, status: 'dismissed', visibility: 'visible', actorSubjectId: 'operator'
    })).status, 'dismissed');
    respond.resolve();
    await moderator.waitForIdle();
    assert.equal((await moderator.listReviews()).find(row => row.targetId === report.momentId)?.state, 'review');
    assert.equal((await communityRepo.getReport(report)).status, 'dismissed');
  });
});


test('PostgreSQL: 판단 중 주인이 비공개로 바꿨다가 공개해도 순간을 자동 숨기지 않는다', testOptions, async () => {
  await scenario(null, async ctx => {
    const { communityRepo, moderator, visibilityRepo, productId, subjectId, tree, requested, respond } = ctx;
    const momentId = tree.moments[0].id;
    reviewMoment(ctx, momentId);
    await within(requested.promise, '판단 요청이 시작되지 않았습니다');
    await within(visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'private' }), '판단 대기 중 공개 범위 변경이 막혔습니다');
    await visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
    respond.resolve();
    await moderator.waitForIdle();
    assert.deepEqual(await communityRepo.listHiddenMoments({ productId, trees: [{ subjectId, treeId: tree.id }] }), []);
    const latest = await communityRepo.latestModerationAudit({ productId, targetType: 'moment', targetId: momentId });
    assert.equal(JSON.parse(latest.reason).state, 'review');
  });
});
