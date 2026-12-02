// #1916 35번 — 공유 행이 50개를 넘는 계정도 저장 뒤 순간 수가 모두 맞게 갱신된다.
// 운영 저장소 코드(server/db/shares-postgres.js)를 그대로 쓰고, 실제 DB 대신 질의문의 조건(상태·개수 상한·순서)을
// 따르는 가짜 풀을 끼운다. 실제 PostgreSQL 확인은 필수 검사 'PostgreSQL 저장·로그인 상태 검증'이 맡는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createShareService } from '../server/share-service.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareShowPendingRepo } from '../server/testing/memory-share-show-pending-repo.js';

const PRODUCT = 'lovetree-test', SUBJECT = 'alice', CLOCK = '2026-11-01T00:00:00.000Z';
const principal = { productId: PRODUCT, subjectId: SUBJECT };

function treeWithMoments(count) {
  let tree = createTree({ subject: '윤슬', title: '첫 장면', note: '기록', emotion: '설렘', date: '2026-11-01', url: '' }, CLOCK);
  for (let i = 1; i < count; i += 1) {
    tree = addMoment(tree, { subject: '윤슬', title: '순간 ' + (i + 1), note: '기록', emotion: '위로', date: '2026-11-02', url: '' }, tree.moments[0].id, CLOCK);
  }
  return tree;
}
const grow = (tree, extra) => {
  let next = tree;
  for (let i = 0; i < extra; i += 1) next = addMoment(next, { subject: '윤슬', title: '새 순간 ' + i, note: '기록', emotion: '위로', date: '2026-11-03', url: '' }, next.moments[0].id, CLOCK);
  return next;
};

// lovetree_shares 표 하나만 흉내 내는 풀. 알아보는 질의만 받고 모르는 질의는 시험을 실패시킨다.
function sharesPool(rows) {
  return {
    async query(sql, params) {
      const text = String(sql).replace(/\s+/g, ' ').trim();
      const [productId, subjectId] = params;
      const mine = rows.filter((row) => row.product_id === productId && row.subject_id === subjectId);
      if (/^SELECT \* FROM lovetree_shares WHERE product_id=\$1 AND subject_id=\$2 /.test(text) && /ORDER BY created_at DESC/.test(text)) {
        const wanted = /status='active'/.test(text) ? mine.filter((row) => row.status === 'active') : mine;
        const limit = /LIMIT (\d+)/.exec(text);
        const sorted = [...wanted].sort((a, b) => b.created_at - a.created_at);
        return { rows: limit ? sorted.slice(0, Number(limit[1])) : sorted };
      }
      if (/^UPDATE lovetree_shares SET moment_count=\$4/.test(text) && /tree_id=\$3 AND status='active'/.test(text)) {
        const hit = mine.filter((row) => row.tree_id === params[2] && row.status === 'active');
        for (const row of hit) row.moment_count = params[3];
        return { rowCount: hit.length, rows: [] };
      }
      if (/^UPDATE lovetree_shares SET status='revoked'/.test(text) && /NOT \(tree_id = ANY\(\$3\)\)/.test(text)) {
        const hit = mine.filter((row) => row.status === 'active' && !params[2].includes(row.tree_id));
        for (const row of hit) row.status = 'revoked';
        return { rowCount: hit.length, rows: [] };
      }
      throw new Error('가짜 풀이 모르는 질의: ' + text.slice(0, 90));
    }
  };
}
const shareRow = (index, tree, status = 'active') => ({
  product_id: PRODUCT, subject_id: SUBJECT, share_id: 'share' + String(index).padStart(19, '0'), tree_id: tree.id,
  entry_moment_id: tree.moments[0].id, initial_view: 'book', status, created_at: new Date(Date.UTC(2026, 10, 2, 0, 0, index)),
  revoked_at: null, discoverable: false, discoverable_at: null, origin: 'owner', moment_count: tree.moments.length
});

async function setup(rows) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  // withCurrentWorkspace 는 실제 DB 트랜잭션이 필요해서 빼고, 서비스의 저장소 읽기 길을 쓴다.
  const shareRepo = { ...createShareRepo(sharesPool(rows)), withCurrentWorkspace: undefined };
  const shareService = createShareService({ shareRepo, workspaceRepo, pendingShowSync: createMemoryShareShowPendingRepo(), productId: PRODUCT, makeId: () => 'x'.repeat(24) });
  const workspace = createWorkspaceService({
    repo: workspaceRepo, productId: PRODUCT,
    onCommit: ({ subjectId, changedTreeIds }) => shareService.afterSave(subjectId, changedTreeIds)
  });
  return { workspace, shareService, shareRepo };
}

test('#1916 35번 공유 행이 50개를 넘어도 오래된 공유의 순간 수까지 저장 뒤 갱신된다', async () => {
  // 공유 행은 링크를 만들 때마다 한 줄씩 쌓이고 취소해도 남는다 — 트리가 몇 개 없어도 행은 50개를 넘는다.
  const [a, b, c, d] = Array.from({ length: 4 }, () => treeWithMoments(3));
  const rows = [];
  const h = await setup(rows);
  await h.workspace.write(principal, { state: { version: 1, trees: [a, b, c, d] }, expectedRevision: 0, clientKey: 'seed-4' });
  await h.shareService.waitForShowSync();
  // 가장 오래된 행: 트리 a 의 살아 있는 공유. 그 뒤로 트리 b 의 취소된 공유 54개, b 의 살아 있는 공유, c 의 취소된 공유, d 의 살아 있는 공유.
  let at = 0;
  rows.push(shareRow(at++, a));
  for (let i = 0; i < 54; i += 1) rows.push(shareRow(at++, b, 'revoked'));
  rows.push(shareRow(at++, b));
  rows.push(shareRow(at++, c, 'revoked'));
  rows.push(shareRow(at++, d));
  assert.equal(rows.length, 58);
  const latest = await h.shareRepo.list({ productId: PRODUCT, subjectId: SUBJECT });
  assert.equal(latest.length, 50, '기본 목록은 그대로 최신 50개다');
  assert.equal(latest.some((row) => row.treeId === a.id), false, '트리 a 의 살아 있는 공유는 그 최신 50개 밖에 있다');

  await h.workspace.write(principal, {
    state: { version: 1, trees: [grow(a, 2), grow(b, 2), grow(c, 2), d] }, expectedRevision: 1, clientKey: 'grow-three'
  });
  await h.shareService.waitForShowSync();

  const active = (tree) => rows.find((row) => row.tree_id === tree.id && row.status === 'active');
  assert.equal(active(a).moment_count, 5, '최신 50개 밖의 살아 있는 공유도 순간 수가 5로 갱신된다');
  assert.equal(active(b).moment_count, 5, '최신 50개 안의 살아 있는 공유도 갱신된다');
  assert.equal(active(d).moment_count, 3, '바뀌지 않은 트리의 공유는 그대로다');
  assert.ok(rows.filter((row) => row.status === 'revoked').every((row) => row.moment_count === 3), '취소된 공유는 되살아나지도, 값이 바뀌지도 않는다');
  assert.equal(rows.filter((row) => row.status === 'active').length, 3, '살아 있는 공유는 하나도 줄지 않는다');
});
