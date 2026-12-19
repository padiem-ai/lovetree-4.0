// #1929 시험 도우미 — 진짜 서버 처리기(공유·커뮤니티·내 소식·저장)를 메모리 저장소에 올려 놓고
// 빌드한 화면(dist 또는 public)을 같은 주소에서 내준다. 로그인은 가짜 쿠키 하나(lt_fake=<이름>)로 나눈다.
// 운영 주소·운영 DB는 건드리지 않는다. 이 파일은 시험 전용이다.
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTree, addMoment } from '../../src/domain.js';
import { createWorkspaceService } from '../../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../../server/testing/memory-community-repo.js';
import { createMemoryTreeVisibilityRepo } from '../../server/testing/memory-tree-visibility-repo.js';
import { createMemoryAccountRepo } from '../../server/testing/memory-account-repo.js';
import { createMemoryFollowRepo } from '../../server/testing/memory-follow-repo.js';
import { createShareHandler, createShareService } from '../../server/share-service.js';
import { createCommunityHandler, createCommunityService } from '../../server/community-service.js';
import { createMomentCommunityHandler, createMomentCommunityService } from '../../server/moment-community-service.js';
import { createMyNewsHandler, createMyNewsService } from '../../server/my-news-service.js';
import { createAccountService } from '../../server/account-service.js';
import { createApiHandler, createNodeHandler } from '../../server/http.js';
import { handlerForPath } from '../../server/route-handler.mjs';
import { createRateLimiter } from '../../server/rate-limit.js';
import { ApiError } from '../../server/errors.js';
import { createTreePreview } from '../../functions/_lib/tree-preview.mjs';
import { listenOnSafePort } from './safe-port.mjs';
import { distOrPublic } from './screen-audit.mjs';

const REPO = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const PRODUCT = 'lovetree-test';
const DAY = 24 * 60 * 60 * 1000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
export const WORLD_ACCOUNTS = Object.freeze({
  owner: { handle: 'owner-garden', signupDaysAgo: 90, email: 'owner@example.test' },
  visitor: { handle: 'visitor_pearl', signupDaysAgo: 30, email: 'visitor@example.test' },
  newbie: { handle: 'newbie-leaf', signupDaysAgo: 0, email: 'newbie@example.test' },
  third: { handle: 'third_moon', signupDaysAgo: 30, email: 'third@example.test' }
});

// dist(빌드 결과)가 있으면 그것을, 없으면 public 을 낸다 — 다른 화면 시험(screen-audit)과 같은 판정이다.
export function builtRoot() { return distOrPublic(); }

// peopleList:false — 사람 목록 API가 아직 없는 서버처럼 404로 답한다(#2824). 그러면 둘러보기가 트리 목록으로 돌아가므로,
// 한 사람의 공개 트리 여러 장을 한 화면에 놓고 카드 자체를 보는 시험이 쓴다. 기본값은 실제 서버처럼 사람 목록으로 답한다.
export async function startVisitWorld({ root = builtRoot(), createPreview = createTreePreview, extraPublicTrees = [], aiAccounts = [], ownerShelf = [], peopleList = true } = {}) {
  let clock = Date.now();
  const nowMs = () => clock;
  const workspaceRepo = createMemoryWorkspaceRepo();
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const accountRepo = createMemoryAccountRepo();
  const handles = new Map(Object.entries(WORLD_ACCOUNTS).map(([name, row]) => [name, { handle: row.handle, source: 'auto', changedAt: null }]));
  const handleRepo = {
    get: async ({ subjectId }) => handles.get(subjectId) || null,
    handlesFor: async ({ subjectIds }) => new Map(subjectIds.filter(id => handles.has(id)).map(id => [id, handles.get(id)])),
    // #2948: 방문 화면 팔로우 시험 — 공개 아이디로 주인 계정을 찾는다.
    subjectForHandle: async ({ handle }) => {
      const wanted = String(handle || '').toLowerCase();
      for (const [subjectId, row] of handles) if (String(row.handle || '').toLowerCase() === wanted) return subjectId;
      return null;
    }
  };
  const handleService = { get: async subjectId => handles.get(subjectId) || null, chooseHandle: async () => { throw new ApiError(503, 'handle_unavailable', '이 시험에서는 바꾸지 않아요.'); } };
  const roleFor = async ({ subjectId }) => aiAccounts.includes(subjectId) ? 'ai_customer' : null;
  // #2130 시험: 필요한 계정만 AI 명예회원 역할로 심는다(옵션으로만 — 기본은 기존과 같다).
  const admin = { roleFor, rolesFor: async ({ subjectIds }) => new Map(subjectIds.map(id => [id, aiAccounts.includes(id) ? 'ai_customer' : null])) };
  const communityRepo = createMemoryCommunityRepo({ now: () => new Date(nowMs()).toISOString(), roleFor, isPrivateTree: visibilityRepo.isPrivate });
  const rateLimiter = createRateLimiter({ now: nowMs });
  let idCounter = 0;
  const makeId = () => String(++idCounter).padStart(24, 'w');

  const shareService = createShareService({ shareRepo, workspaceRepo, visibilityRepo, communityRepo, productId: PRODUCT, admin, makeId, rateLimiter, now: nowMs, handleRepo });
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT, onCommit: ({ subjectId, changedTreeIds }) => shareService.afterSave(subjectId, changedTreeIds), rateLimiter });
  const accountService = createAccountService({ repo: accountRepo, productId: PRODUCT, admin });
  for (const [name, row] of Object.entries(WORLD_ACCOUNTS)) {
    await accountRepo.upsertEmail({ productId: PRODUCT, subjectId: name, email: row.email, at: new Date(nowMs() - row.signupDaysAgo * DAY).toISOString() });
  }

  const authenticate = async request => {
    const match = /(?:^|;\s*)lt_fake=([a-z]+)/.exec(String(request.headers?.cookie || ''));
    const subjectId = match && WORLD_ACCOUNTS[match[1]] ? match[1] : '';
    if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: PRODUCT, subjectId, email: WORLD_ACCOUNTS[subjectId].email };
  };
  const storageHandler = createApiHandler({ authenticate, service: workspace, productId: PRODUCT, admin, account: accountService, handleService, allowedOrigins: [] });
  const shareHandler = createShareHandler({ authenticate, service: shareService, workspace, productId: PRODUCT, visitProxyTrusted: () => true, proxyProofTrusted: () => true });
  const momentService = createMomentCommunityService({ rateLimiter, communityRepo, shareRepo, workspaceRepo, visibilityRepo, productId: PRODUCT, admin, handleRepo, makeId, now: nowMs });
  const followRepo = createMemoryFollowRepo({ communityRepo, handleRepo, now: () => new Date(nowMs()).toISOString() });
  const treeService = createCommunityService({
    rateLimiter, communityRepo, shareRepo, workspaceRepo, visibilityRepo, productId: PRODUCT, admin, handleRepo, followRepo, makeId, now: nowMs,
    stageVoteRepo: { resolveMoment: async input => ({ stageId: 'stub', ...input }), popular: async () => [], detail: async input => ({ stageId: 'stub', ...input }) },
    signupAtFor: ({ productId, subjectId }) => accountRepo.accountCreatedAt({ productId, subjectId })
  });
  const newsService = createMyNewsService({ communityRepo, workspaceRepo, productId: PRODUCT, now: nowMs, shareRepo, handleRepo });
  const communityHandler = createMyNewsHandler({
    authenticate, service: newsService, productId: PRODUCT,
    fallback: createMomentCommunityHandler({ authenticate, service: momentService, productId: PRODUCT, fallback: createCommunityHandler({ authenticate, service: treeService, productId: PRODUCT }) })
  });
  const handlers = {
    auth: async () => ({ status: 401, body: { error: { code: 'unauthenticated', message: '로그인이 필요해요.' } } }),
    share: request => shareHandler(request),
    community: request => communityHandler(request),
    storage: request => storageHandler(request)
  };
  const requestHandler = async request => {
    if (!peopleList && request.path === '/api/community/people') return { status: 404, body: { error: { code: 'not_found', message: '시험 서버가 사람 목록을 열지 않았어요.' } } };
    const kind = handlerForPath(request.path);
    const handler = handlers[kind];
    if (!handler) return { status: 404, body: { error: { code: 'not_found', message: '시험 서버가 이 길을 열지 않았어요.' } } };
    return handler(request);
  };
  const apiNode = createNodeHandler(requestHandler);

  let origin = '';
  const preview = createPreview({ fetcher: (url, init) => fetch(url, init) });
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (clean.startsWith('/api/') || clean.startsWith('/auth/')) return apiNode(req, res);
    if (clean.startsWith('/t/')) {
      const response = await preview({ request: new Request(origin + req.url, { headers: { 'user-agent': String(req.headers['user-agent'] || '') } }), env: { LOVETREE_API_ORIGIN: origin } });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (path.relative(root, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
        createReadStream(file).pipe(res);
        return;
      } catch { /* 다음 후보 */ }
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1');
  origin = 'http://127.0.0.1:' + server.address().port;

  // 주인의 공개 트리 하나(순간 4개) — 공유 주소와 나만 보기·거두기는 아래 ctl 로 바꾼다.
  const stamp = '2026-11-20T00:00:00.000Z';
  let tree = createTree({ subject: '윤슬', title: '밤의 무대 기록', note: '첫 순간의 글', emotion: '설렘', date: '2026-11-01' }, stamp);
  tree = addMoment(tree, { type: 'note', note: '둘째 순간의 글', title: '둘째 순간' }, tree.moments[0].id, stamp);
  tree = addMoment(tree, { type: 'note', note: '셋째 순간의 글', title: '셋째 순간' }, tree.moments[1].id, stamp);
  tree = addMoment(tree, { type: 'note', note: '넷째 순간의 글', title: '넷째 순간' }, tree.moments[2].id, stamp);
  if (ownerShelf.length) tree = ownerShelf[0].tree;
  const ownerTrees = ownerShelf.length ? ownerShelf.map(item => item.tree) : [tree];
  await workspace.write({ productId: PRODUCT, subjectId: 'owner' }, { state: { version: 1, trees: ownerTrees }, expectedRevision: 0, clientKey: 'seed-1929' });
  const shareId = 'share1929'.padEnd(24, 'x');
  const share = await shareRepo.create({ productId: PRODUCT, shareId, subjectId: 'owner', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: 'owner', treeId: tree.id, visibility: 'public' });
  const seededShares = [share];
  for (const [index, fixture] of ownerShelf.slice(1).entries()) {
    const sibling = fixture.tree;
    seededShares.push(await shareRepo.create({
      productId: PRODUCT, subjectId: 'owner', shareId: ('shelf1929-' + index).padEnd(24, 'x'),
      treeId: sibling.id, entryMomentId: sibling.moments[0].id, view: 'book', momentCount: sibling.moments.length
    }));
    await visibilityRepo.set({ productId: PRODUCT, subjectId: 'owner', treeId: sibling.id, visibility: fixture.visibility });
  }

  // #2130 시험: 같은 이름의 공개 트리를 다른 계정으로 더 심는다(옵션으로만 — 기존 시험 심는 것은 그대로다).
  // seedShares 는 목록을 덮어쓰므로 주인 것과 함께 한 번에 넣는다.
  let extraCounter = 0;
  for (const extra of extraPublicTrees) {
   let extraTree = createTree({ subject: extra.subject || '윤슬', title: extra.title, note: '첫 순간의 글', emotion: '설렘', date: '2026-11-01' }, stamp);
   while (extraTree.moments.length < (extra.moments || 3)) {
    extraTree = addMoment(extraTree, { type: 'note', note: '순간의 글', title: '순간 ' + (extraTree.moments.length + 1) }, extraTree.moments[extraTree.moments.length - 1].id, stamp);
   }
   await workspace.write({ productId: PRODUCT, subjectId: extra.account }, { state: { version: 1, trees: [extraTree] }, expectedRevision: 0, clientKey: 'seed-extra-' + (++extraCounter) });
   const extraShareId = 'shareextra' + String(++extraCounter).padEnd(13, '0');
   const extraShare = await shareRepo.create({ productId: PRODUCT, shareId: extraShareId, subjectId: extra.account, treeId: extraTree.id, entryMomentId: extraTree.moments[0].id, view: 'book', momentCount: extraTree.moments.length });
   await visibilityRepo.set({ productId: PRODUCT, subjectId: extra.account, treeId: extraTree.id, visibility: 'public' });
   seededShares.push(extraShare);
  }
  communityRepo.seedShares(seededShares);

  let keyCounter = 0;
  const call = (method, pathname, { account = '', body = null, query = '' } = {}) => requestHandler({
    method, path: pathname, query: new URLSearchParams(query), body: body ? JSON.stringify(body) : '',
    headers: { ...(account ? { cookie: 'lt_fake=' + account } : {}), ...(body ? { 'content-type': 'application/json', 'idempotency-key': 'world-key-' + String(++keyCounter).padStart(6, '0') } : {}) }
  });
  return {
    origin, root, shareId, treeId: tree.id, momentIds: tree.moments.map(moment => moment.id), tree, followRepo, shareIds: seededShares.map(share => share.shareId),
    cookie: name => ({ name: 'lt_fake', value: name, url: origin }),
    // 주인이 하는 일을 서버 처리기에 그대로 넣는다.
    ctl: {
      call,
      async makePrivate() { await visibilityRepo.set({ productId: PRODUCT, subjectId: 'owner', treeId: tree.id, visibility: 'private' }); },
      async makePublic() { await visibilityRepo.set({ productId: PRODUCT, subjectId: 'owner', treeId: tree.id, visibility: 'public' }); },
      async revokeShare() { return call('DELETE', '/api/shares/' + shareId, { account: 'owner' }); },
      // 운영 숨김·복원(#2750): 메모리 저장소의 숨김 판정(isHiddenShare)을 그대로 태운다.
      async hideShare() { return communityRepo.setShareHidden({ productId: PRODUCT, shareId, hidden: true, actorSubjectId: 'owner' }); },
      async restoreShare() { return communityRepo.setShareHidden({ productId: PRODUCT, shareId, hidden: false, actorSubjectId: 'owner' }); },
      advance(ms) { clock += ms; }
    },
    async close() { await new Promise(resolve => server.close(resolve)); await apiNode.closeAfterResponse?.(); }
  };
}
