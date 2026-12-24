// #3115: 최근 삭제에 있는 동안 5 의 값을 지키는 흐름. 메모리 저장소와 PostgreSQL 저장소가 같은 시나리오를 돈다.
import { createWorkspaceService } from '../../server/workspace-service.js';
import { createWorkspaceAfterCommit } from '../../server/workspace-after-commit.js';
import { createV5TreeExtrasService } from '../../server/v5-tree-extras-service.js';
import { createV5PlayService } from '../../server/v5-play-service.js';

export const PRODUCT = 'lovetree', DAY = 86400000, START = Date.parse('2026-12-10T00:00:00.000Z');
const AT = '2026-12-01T00:00:00.000Z';
const url = (n) => 'https://www.youtube.com/watch?v=keptVideo' + String(n).padStart(2, '0');
export const mo = (n, parent = null) => ({ id: 'mo' + n, parentId: parent === null ? null : 'mo' + parent, links: [], createdAt: AT, title: '순간 ' + n, note: '한마디 ' + n, emotion: '설렘', date: '2026-12-01', relation: parent === null ? '' : '이어', url: url(n) });
export const treeOf = (id, moments) => ({ id, subject: '가', title: id, openView: 'tree', coverMomentId: '', coverDesign: '', inbox: false, createdAt: AT, updatedAt: AT, moments });
export const TREE = () => treeOf('keptTree', [mo(1), mo(2, 1), mo(3, 1), mo(4, 3)]);
export const VALUES = () => ({
  kind: 'basic', skin: 'board', genre: 'music', memoOpen: true, anniversaryDate: '2026-11-01', stayMomentKey: 'mo3', loose: [{ memoKey: 'loose1', text: '떼어 둔 메모', from: 'mo2' }],
  looks: { shown: ['mo1', 'mo4', 'mo3', 'mo2'], shownFrom: ['mo1', 'mo2', 'mo3', 'mo4'], dayNotes: { '2026-11-03': [{ t: '날짜 메모지', c: 2 }] },
    board: { spots: { mo3: [1, 2, 3] }, ties: [{ a: 'mo1', b: 'mo3', why: '셋째와 이은 까닭' }, { a: 'mo1', b: 'mo2', why: '둘째와 이은 까닭' }] } },
  moments: Object.fromEntries([1, 2, 3, 4].map((n) => ['mo' + n, { start: n, hit: n + 1, end: n + 5, whole: false, memo: '메모 ' + n, shape: '별' }]))
});
export const play = (clientKey, treeId) => ({ clientKey, treeId, game: 'cup', version: 1, mode: '', result: '한 판의 결과', score: 3, big: 1, custom: false, turns: [], visibility: 'public' });
export const quiet = (x) => { if (!x) return null; const { updatedAt, ...rest } = structuredClone(x); return rest; };

export function keptServer({ repo, extras, plays, owner = 'owner', handles = {}, shareRepo = null, visibilityRepo = null }) {
  let at = START, seq = 0;
  const now = () => at, who = { productId: PRODUCT, subjectId: owner };
  const extrasService = createV5TreeExtrasService({ repo: extras, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo: { isBlocked: async () => false }, productId: PRODUCT, now });
  const playService = createV5PlayService({ repo: plays, workspaceRepo: repo, productId: PRODUCT, now, handleRepo: { handlesFor: async ({ subjectIds }) => new Map(subjectIds.map((id) => [id, { handle: handles[id] || 'handle_' + id.length }])) } });
  const logs = [], none = async () => {};
  const after = createWorkspaceAfterCommit({
    translationService: { purgeDeletedWorkspaceSources: none }, v5PlayService: playService, v5TreeExtrasService: extrasService, log: (line) => logs.push(line),
    shareService: { hideStaleForSave: async () => false, refreshStagesForSave: none, syncVisibleAfterCommit: none, refreshStagesAfterCommit: none, reviewOwnerTreesAfterSave: none, retryPendingVisibleSyncNow: none }
  });
  const service = createWorkspaceService({ repo, productId: PRODUCT, treeExtras: extras, now, makeTrashId: () => 'gone' + (seq += 1), onCommit: after.onCommit, onTrashGone: after.onTrashGone });
  const rev = async (as) => (await repo.load({ ...who, ...as }))?.revision ?? 0;
  const patch = async (fields, as = {}) => { const out = await service.patch({ ...who, ...as }, { ...fields, expectedRevision: await rev(as), clientKey: 'kept-' + owner + '-' + (seq += 1) }); await after.waitForIdle(); return out; };
  return {
    who, repo, extras, plays, service, extrasService, playService, after, logs, patch,
    later: (ms) => { at += ms; }, idle: () => after.waitForIdle(),
    save: (...trees) => patch({ trees: { upsert: trees } }), drop: (...ids) => patch({ trees: { remove: ids } }),
    without: async (id, treeId = 'keptTree') => { const t = (await repo.load(who)).doc.trees.find((x) => x.id === treeId), out = t.moments.find((m) => m.id === id); return patch({ trees: { upsert: [{ ...t, moments: t.moments.filter((m) => m.id !== id).map((m) => (m.parentId === id ? { ...m, parentId: out.parentId } : m)) }] } }); },
    trash: async () => (await repo.load(who)).doc.trash || [],
    restore: (id) => patch({ trashAction: { kind: 'restore', id } }), purge: (...ids) => patch({ trashAction: ids.length > 1 ? { kind: 'purge', ids } : { kind: 'purge', id: ids[0] } }),
    write: (values, treeId = 'keptTree', subjectId = owner) => extrasService.write({ subjectId, body: { treeId, extras: values } }),
    read: async (treeId = 'keptTree', subjectId = owner) => quiet(await extrasService.readOwn({ subjectId, treeId })),
    raw: async (treeId = 'keptTree', subjectId = owner) => quiet(await extras.get({ productId: PRODUCT, subjectId, treeId })),
    keep: (clientKey, treeId = 'keptTree', subjectId = owner) => playService.save({ subjectId, body: play(clientKey, treeId) }),
    played: async (subjectId = owner) => (await plays.list({ productId: PRODUCT, subjectId, limit: 50 })).map((p) => p.clientKey + ' ' + p.treeId).sort()
  };
}

// 삭제 → 되돌리기 → 완전 삭제 → 기한 지남을 차례로 돌며 저장소에 남은 것을 적는다.
export async function keptScenario(parts, other) {
  const s = keptServer(parts), out = {};
  const also = { subjectId: other };
  await s.save(TREE(), treeOf('keptB', [mo(9)]));
  await s.patch({ trees: { upsert: [TREE()] } }, also);
  await s.write(VALUES()); await s.write(VALUES(), 'keptTree', other);
  await s.keep('play-a'); await s.keep('play-b', 'keptB'); await s.keep('play-a', 'keptTree', other);
  out.before = await s.read();
  // 순간: 삭제 · 5.1 이 차례를 다시 적음 · 되돌리기
  await s.without('mo3');
  await s.write({ looks: { shown: ['mo1', 'mo4', 'mo2'], shownFrom: ['mo1', 'mo2', 'mo4'], board: out.before.looks.board } });
  out.cutRead = await s.read(); out.cutRaw = await s.raw();
  await s.restore((await s.trash())[0].id); out.momentBack = await s.read();
  // 트리: 삭제 · 되돌리기
  await s.drop('keptTree'); out.dropRaw = await s.raw(); out.dropPlays = await s.played();
  await s.restore((await s.trash())[0].id); out.treeBack = await s.read(); out.backPlays = await s.played();
  // 순간을 완전히 삭제하면 그 값만 없어진다
  await s.without('mo2'); await s.purge((await s.trash())[0].id); out.momentPurged = await s.raw();
  // 따로 삭제한 순간이 남은 채 트리만 완전히 삭제하면 그 순간의 값만 남는다
  await s.without('mo4'); await s.drop('keptTree');
  await s.purge((await s.trash()).find((e) => e.kind === 'tree').id); out.shell = await s.raw(); out.shellPlays = await s.played();
  // 기한이 지나 읽을 때 빠지면 함께 없어진다
  s.later(31 * DAY); await s.service.read(s.who); await s.idle(); out.expired = await s.raw(); out.expiredTrash = (await s.trash()).length;
  out.other = [await s.read('keptTree', other), await s.played(other)]; out.logs = s.logs;
  return out;
}
