// #2840 (2 연결): 러브트리 5(/v5/)를 4.x 서버 규칙 그대로 돌려 보는 시험 서버.
// 워크스페이스·공유·커뮤니티(댓글·마음·팔로우)는 실제 서버 코드와 메모리 저장소가 답한다.
// 로그인은 쿠키 하나로 흉내 낸다(/auth/login → 쿠키를 세우고 next 로 돌려보냄, /auth/logout → 지움).
// 공개 순간·사람 목록·공개 링크는 시험이 넘긴 고정 자료로 답한다(서버가 이미 비공개를 걸러 준 결과라는 가정).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createApiHandler } from '../../server/http.js';
import { createWorkspaceService } from '../../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../../server/testing/memory-community-repo.js';
import { createMemoryTreeVisibilityRepo } from '../../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTreeDiscoverRepo } from '../../server/testing/memory-tree-discover-repo.js';
import { createMemoryFollowRepo } from '../../server/testing/memory-follow-repo.js';
import { createShareHandler, createShareService } from '../../server/share-service.js';
import { createCommunityHandler, createCommunityService } from '../../server/community-service.js';
import { createMomentCommunityHandler, createMomentCommunityService } from '../../server/moment-community-service.js';
import { createMyNewsHandler, createMyNewsService } from '../../server/my-news-service.js';
import { createRateLimiter } from '../../server/rate-limit.js';
import { handlerForPath } from '../../server/route-handler.mjs';
import { createMemoryV5PlaysRepo } from '../../server/testing/memory-v5-play-repo.js';
import { createV5PlayService, createV5PlayHandler, projectSharePlay } from '../../server/v5-play-service.js';
import { createMemoryV5PeopleRepo } from '../../server/testing/memory-v5-people-repo.js';
import { createV5PeopleService, createV5PeopleHandler } from '../../server/v5-people-service.js';
import { createMemoryV5TreeExtrasRepo } from '../../server/testing/memory-v5-tree-extras-repo.js';
import { createV5TreeExtrasService, createV5TreeExtrasHandler } from '../../server/v5-tree-extras-service.js';
import { createMemoryV5PlayCountsRepo } from '../../server/testing/memory-v5-play-counts-repo.js';
import { createMemoryV5RoomsRepo } from '../../server/testing/memory-v5-rooms-repo.js';
import { createMemoryV5ShareStateRepo } from '../../server/testing/memory-v5-share-state-repo.js';
import {
  createV5PlayCountService, createV5PlayCountHandler, createV5RoomService, createV5RoomHandler
} from '../../server/v5-play-social-service.js';
import { createV5ShareStateService, createV5ShareStateHandler } from '../../server/v5-share-state-service.js';
import { createMemoryV5DiscoveriesRepo } from '../../server/testing/memory-v5-discoveries-repo.js';
import { createV5DiscoveryService, createV5DiscoveryHandler } from '../../server/v5-discovery-service.js';
import { createMemoryV5CupsRepo } from '../../server/testing/memory-v5-cups-repo.js';
import { createV5CupService, createV5CupHandler } from '../../server/v5-cup-service.js';
import { createMemoryV5ConsentsRepo } from '../../server/testing/memory-v5-consents-repo.js';
import { createV5ConsentService, createV5ConsentHandler } from '../../server/v5-consent-service.js';

const PRODUCT = 'lovetree';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const V5_PAGES = /^\/v5\/(door|space|tree|new|result|room|mix|moments|trees|lovees)\/?$|^\/v5\/p\/[A-Za-z0-9_-]{1,24}\/?$/;
// 시험 서버 주소는 Chromium 이 막는 포트(6000·6665~6669·10080 등)를 피해 연다 — Windows 동적 포트가 그 사이에 걸리면 ERR_UNSAFE_PORT 가 난다.
const SAFE_PORT_MIN = 41000;
const SAFE_PORT_MAX = 49999;
async function listenSafe(server) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const port = SAFE_PORT_MIN + Math.floor(Math.random() * (SAFE_PORT_MAX - SAFE_PORT_MIN + 1));
    try {
      await new Promise((resolve, reject) => {
        const onError = (error) => { server.off('listening', onListening); reject(error); };
        const onListening = () => { server.off('error', onError); resolve(); };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '127.0.0.1');
      });
      return;
    } catch (error) {
      if (error?.code !== 'EADDRINUSE') throw error;
    }
  }
  throw new Error('no free port in safe range');
}

export async function startV5Server({ root, loginAs = 'subject-a', handles = { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, moments = [], shares = {}, people = null, roles = {}, delay = null, fail = null, now = () => new Date(), oembed = null } = {}) {
  const repo = createMemoryWorkspaceRepo();
  // #2884 ①: 5 놀이 기록(메모리 저장소) — 워크스페이스 트리를 지우면 그 트리의 판도 지운다(onCommit 훅).
  const playRepo = createMemoryV5PlaysRepo();
  // #3021: 공개 범위(listPublic)용 저장소 의존은 아래(communityRepo·handleRepo·admin)에서 채운다.
  let playServiceRef = null;
  // #3000 묶음 C: 5 전용 트리 값(메모리 저장소) — 지운 트리의 값도 onCommit 훅에서 정리한다.
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  let extrasService = null;
  const service = createWorkspaceService({ repo, productId: PRODUCT, onCommit: async ({ subjectId, doc }) => {
    await playService.afterWorkspaceCommit({ subjectId, doc });
    if (extrasService) await extrasService.afterWorkspaceCommit({ subjectId, doc });
  } });
  const cookieOf = (req) => /(?:^|;\s*)lt5test=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || '';
  const authenticate = async (request) => { const subjectId = cookieOf({ headers: request.headers || {} }); return subjectId ? { productId: PRODUCT, subjectId } : null; };
  const api = createApiHandler({ authenticate, service, productId: PRODUCT });
  // 4.1 과 같은 공유·커뮤니티 처리기 — 5 가 부르는 댓글·마음·팔로우 경로가 운영 서버와 같은 코드로 답한다.
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const discoverRepo = createMemoryTreeDiscoverRepo();
  const handleToSubject = new Map(Object.entries(handles).map(([subject, handle]) => [handle, subject]));
  const handleRepo = {
    get: async ({ subjectId }) => handles[subjectId] ? { handle: handles[subjectId], source: 'auto', changedAt: null } : null,
    handlesFor: async ({ subjectIds }) => new Map(subjectIds.filter((id) => handles[id]).map((id) => [id, { handle: handles[id], source: 'auto', changedAt: null }])),
    subjectForHandle: async ({ handle }) => handleToSubject.get(String(handle || '').toLowerCase()) || null
  };
  // #2953: 시험이 역할(ai_customer 등)을 정해 줄 수 있다 — 기본은 역할 없음.
  // #3045: 역할 저장소를 못 읽은 자리(모름)를 흉내 내려면 roles[subjectId]='__error__'로 둔다.
  const admin = { roleFor: async ({ subjectId } = {}) => { const v = roles[subjectId]; if (v === '__error__') throw new Error('role read failed'); return v || null; } };
  // 주입한 시계가 있으면 한도 창도 그 시계로 센다 — 자정·10초 경계에서 시험이 흔들리지 않게.
  const rateLimiter = createRateLimiter({ now: () => { const value = now(); return value instanceof Date ? value.getTime() : Number(value); } });
  let idSeq = 0;
  const makeId = () => String(++idSeq).padStart(24, 'v');
  const communityRepo = createMemoryCommunityRepo({ roleFor: admin.roleFor, isPrivateTree: visibilityRepo.isPrivate });
  const playService = createV5PlayService({ repo: playRepo, workspaceRepo: repo, communityRepo, handleRepo, admin, productId: PRODUCT });
  playServiceRef = playService;
  const followRepo = createMemoryFollowRepo({ communityRepo, handleRepo, now: () => new Date().toISOString() });
  const v5TreeExtrasService = createV5TreeExtrasService({
    repo: extrasRepo, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo, productId: PRODUCT
  });
  extrasService = v5TreeExtrasService;
  // #3000 묶음 E·F: 놀이 수·2인 방·축하 공유 상태(메모리 저장소).
  const playCountRepo = createMemoryV5PlayCountsRepo({ now });
  const playCountService = createV5PlayCountService({ repo: playCountRepo, productId: PRODUCT, now });
  const roomRepo = createMemoryV5RoomsRepo({ now });
  const roomService = createV5RoomService({ repo: roomRepo, communityRepo, productId: PRODUCT, now });
  const shareStateRepo = createMemoryV5ShareStateRepo({ now });
  const shareStateService = createV5ShareStateService({
    repo: shareStateRepo, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo, productId: PRODUCT
  });
  let origin = '';
  const v5TreeExtrasHandler = createV5TreeExtrasHandler({
    authenticate, service: v5TreeExtrasService, productId: PRODUCT, rateLimiter,
    allowedOrigins: candidate => !!origin && candidate === origin
  });
  const allowedOrigins = candidate => !!origin && candidate === origin;
  const v5PlayCountHandler = createV5PlayCountHandler({ authenticate, service: playCountService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const v5RoomHandler = createV5RoomHandler({ authenticate, service: roomService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const v5ShareStateHandler = createV5ShareStateHandler({ authenticate, service: shareStateService, productId: PRODUCT, rateLimiter, allowedOrigins });
  // #3021: 발견 게시물·반응(메모리 저장소) + 계정별 동의(나라 공개·닮은 러비 매칭).
  const consentsRepo = createMemoryV5ConsentsRepo({ now });
  const consentService = createV5ConsentService({ repo: consentsRepo, workspaceRepo: repo, visibilityRepo, productId: PRODUCT });
  const consentHandler = createV5ConsentHandler({ authenticate, service: consentService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const discoveriesRepo = createMemoryV5DiscoveriesRepo({ now });
  const discoveryService = createV5DiscoveryService({ repo: discoveriesRepo, workspaceRepo: repo, communityRepo, handleRepo, admin, consentRepo: consentsRepo, productId: PRODUCT });
  const discoveryHandler = createV5DiscoveryHandler({ authenticate, service: discoveryService, productId: PRODUCT, rateLimiter, allowedOrigins });
  // #3021 6번(취향 월드컵 작품): 월드컵·참여 기록(메모리 저장소).
  const cupRepo = createMemoryV5CupsRepo({ now });
  const cupService = createV5CupService({ repo: cupRepo, workspaceRepo: repo, communityRepo, handleRepo, admin, productId: PRODUCT, oembed });
  const cupHandler = createV5CupHandler({ authenticate, service: cupService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const shareService = createShareService({ shareRepo, workspaceRepo: repo, visibilityRepo, discoverRepo, communityRepo, productId: PRODUCT, admin, makeId, rateLimiter, handleRepo, playForShare: async (subjectId, treeId) => { try { const rows = await playRepo.list({ productId: PRODUCT, subjectId, treeId, limit: 1 }); return projectSharePlay(rows[0]); } catch { return null; } } });
  const treeService = createCommunityService({ communityRepo, shareRepo, workspaceRepo: repo, visibilityRepo, productId: PRODUCT, admin, makeId, handleRepo, followRepo, rateLimiter });
  const momentService = createMomentCommunityService({ communityRepo, shareRepo, workspaceRepo: repo, visibilityRepo, productId: PRODUCT, admin, handleRepo, makeId, rateLimiter });
  // 내 소식 → 순간 → 트리 커뮤니티 순서의 처리기 사슬(운영 server/index.js 와 같은 차례).
  const newsService = createMyNewsService({ communityRepo, workspaceRepo: repo, productId: PRODUCT, shareRepo, handleRepo });
  const shareHandler = createShareHandler({ authenticate, service: shareService, workspace: service, productId: PRODUCT, visitProxyTrusted: () => true, proxyProofTrusted: () => true });
  const communityHandler = createMyNewsHandler({ authenticate, service: newsService, productId: PRODUCT, fallback: createMomentCommunityHandler({ authenticate, service: momentService, productId: PRODUCT, fallback: createCommunityHandler({ authenticate, service: treeService, productId: PRODUCT, rateLimiter }) }) });
  // #3000 묶음 D: 5 사람 모으기·빠졌다·러비 목록(메모리 저장소). Origin 검사는 이 시험 서버 주소만 허용한다.
  const peopleRepo = createMemoryV5PeopleRepo();
  const peopleService = createV5PeopleService({ repo: peopleRepo, followRepo, communityRepo, handleRepo, admin, productId: PRODUCT });
  const peopleHandler = createV5PeopleHandler({ authenticate, service: peopleService, productId: PRODUCT, rateLimiter, allowedOrigins: (origin) => /^http:\/\/127\.0\.0\.1:\d+$/.test(String(origin || '')) });
  const playHandler = createV5PlayHandler({ authenticate, service: playService, productId: PRODUCT, rateLimiter });
  const calls = [];
  const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const subject = cookieOf(req);
    try {
      // #2995: 지연·실패를 흉내 내는 시험 문 — 기본값은 둘 다 없다.
      const failStatus = typeof fail === 'function' ? Number(fail(path, req.method)) || 0 : 0;
      if (failStatus) { calls.push({ path, method: req.method, failed: true }); return send(res, failStatus, { error: { code: 'test_failure' } }); }
      const waitMs = typeof delay === 'function' ? Number(delay(path, req.method)) || 0 : 0;
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      if (path === '/auth/login') {
        const next = url.searchParams.get('next') || '/v41/';
        // 시험 편의: ?as=subject-b 로 다른 사람의 쿠키를 세운다(기본은 loginAs).
        const who = url.searchParams.get('as') || loginAs;
        calls.push({ path, next });
        res.writeHead(302, { location: next, 'set-cookie': `lt5test=${who}; Path=/; SameSite=Lax` }); res.end(); return;
      }
      if (path === '/auth/logout' && req.method === 'POST') { calls.push({ path }); res.writeHead(204, { 'set-cookie': 'lt5test=; Path=/; Max-Age=0' }); res.end(); return; }
      if (path === '/auth/refresh' && req.method === 'POST') { res.writeHead(subject ? 204 : 401); res.end(); return; }
      if (path === '/api/account') return subject ? send(res, 200, { confirmKind: 'none', aiCustomer: false, admin: false, tier: 'free', unlimited: false, deleted: false }) : send(res, 401, { error: { code: 'unauthenticated' } });
      // #3021: 공개 아이디 만들기(4.x 와 같은 길) — PUT 이면 그 아이디로 세운다.
      if (path === '/api/account/handle' && req.method === 'PUT') {
        if (!subject) return send(res, 401, { error: { code: 'unauthenticated' } });
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        let handle = ''; try { handle = String(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}').handle || '').trim().toLowerCase(); } catch {}
        if (!/^[a-z0-9][a-z0-9_]{2,19}$/.test(handle)) return send(res, 400, { error: { code: 'handle_invalid' } });
        handles[subject] = handle; handleToSubject.set(handle, subject);
        return send(res, 200, { handle, source: 'chosen', changedAt: new Date().toISOString() });
      }
      if (path === '/api/account/handle') return subject ? send(res, 200, { handle: handles[subject] || '', source: 'auto', changedAt: null }) : send(res, 401, { error: { code: 'unauthenticated' } });
      if (path === '/api/public/moments') {
        // 4.x 처럼 shareId 를 주면 그 공개 트리의 순간만 준다.
        const only = url.searchParams.get('shareId');
        const items = only ? moments.filter((m) => m.shareId === only) : moments.filter((m) => !m.feedHidden);
        calls.push({ path, shareId: only || '' });
        return send(res, 200, { items, total: items.length, groups: [] });
      }
      // #2828 사람 목록: 넘긴 고정 목록을 그대로 준다(null 이면 이 길이 없는 옛 서버처럼 404).
      if (path === '/api/community/people') return people ? send(res, 200, { items: people, nextCursor: null, counts: { people: people.length } }) : send(res, 404, { error: { code: 'not_found' } });
      const share = /^\/api\/public\/shares\/([A-Za-z0-9_-]{20,64})$/.exec(path);
      if (share && shares[share[1]]) return send(res, 200, shares[share[1]]);
      // #3000 묶음 F: 화면에서 방금 만든 공유(POST /api/shares)도 4.1 공개 읽기와 같은 규칙으로 답한다 —
      //  취소된 공유 410 · 나만 보기 403 · 없는 공유 404. (고정 자료 shares 는 위에서 먼저 답한다.)
      if (share) {
        const row = await shareRepo.load({ productId: PRODUCT, shareId: share[1] });
        if (!row) return send(res, 404, { error: { code: 'share_not_found' } });
        if (row.status !== 'active') return send(res, 410, { error: { code: 'share_revoked' } });
        const seen = await visibilityRepo.get({ productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId });
        if (seen?.visibility !== 'public') return send(res, 403, { error: { code: 'tree_private' } });
        const ws = await workspace(row.subjectId);
        const tree = ws?.doc?.trees?.find((t) => t.id === row.treeId);
        if (!tree) return send(res, 404, { error: { code: 'tree_not_found' } });
        // #3034 3): 운영 server/index.js(shareService.read)와 같이 놀이 공개 범위 public·link 일 때만 놀이 요약을 싣는다.
        const play = projectSharePlay((await playRepo.list({ productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId, limit: 1 }))[0]);
        return send(res, 200, { share: { shareId: row.shareId, treeId: row.treeId, view: row.view, status: row.status, owner: { handle: handles[row.subjectId] || '' } }, tree, ...(play ? { play } : {}) });
      }
      if (path.startsWith('/api/')) {
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks).toString('utf8');
        calls.push({ path, method: req.method });
        const request = { method: req.method, path, query: url.searchParams, headers: req.headers, body };
        const kind = handlerForPath(path);
        const out = kind === 'share' ? await shareHandler(request) : kind === 'community' ? await communityHandler(request) : kind === 'v5Play' ? await playHandler(request) : kind === 'v5Extras' ? await v5TreeExtrasHandler(request) : kind === 'v5People' ? await peopleHandler(request) : kind === 'v5Count' ? await v5PlayCountHandler(request) : kind === 'v5Room' ? await v5RoomHandler(request) : kind === 'v5ShareState' ? await v5ShareStateHandler(request) : kind === 'v5Discovery' ? await discoveryHandler(request) : kind === 'v5Cup' ? await cupHandler(request) : kind === 'v5Consent' ? await consentHandler(request) : await api(request);
        return send(res, out.status, out.body, out.headers || {});
      }
      const file = V5_PAGES.test(path) || path === '/v5/' ? '/v5/index.html' : path.endsWith('/') ? path + 'index.html' : path;
      const full = normalize(join(root, file));
      if (!full.startsWith(normalize(root))) return send(res, 403, {});
      const data = await readFile(full);
      res.writeHead(200, { 'content-type': TYPES[extname(full)] || 'application/octet-stream' }); res.end(data);
    } catch { if (!res.headersSent) send(res, 404, { error: { code: 'not_found' } }); }
  });
  await listenSafe(server);
  origin = `http://127.0.0.1:${server.address().port}`;
  const workspace = async (subjectId) => (await repo.documents({ productId: PRODUCT })).find((row) => row.subjectId === subjectId) || null;
  const seeded = [];
  // 트리 하나를 4.1 처럼 공개한다(공유 행 + 공개 상태 + 둘러보기 소개). 댓글·마음은 공개 트리의 공개 주소로만 오간다.
  const publish = async ({ subjectId = loginAs, treeId, shareId, entryMomentId = '', discoverable = true } = {}) => {
    const row = await workspace(subjectId);
    const tree = row?.doc?.trees?.find((t) => t.id === treeId);
    if (!tree) throw new Error('publish: no tree ' + treeId);
    const id = shareId || makeId();
    let created = await shareRepo.create({ productId: PRODUCT, shareId: id, subjectId, treeId, entryMomentId: entryMomentId || tree.moments[0]?.id || '', view: 'book', momentCount: tree.moments.length });
    if (!created) throw new Error('publish: share exists ' + id);
    if (discoverable) created = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId, shareId: id, discoverable: true });
    await visibilityRepo.set({ productId: PRODUCT, subjectId, treeId, visibility: 'public' });
    await discoverRepo.set({ productId: PRODUCT, subjectId, treeId, discover: discoverable !== false });
    seeded.push(created);
    communityRepo.seedShares(seeded);
    return { shareId: id, treeId, subjectId };
  };
  return { origin, calls, rateLimiter, repo, playRepo, playService, shareService, extrasRepo, extrasService: v5TreeExtrasService, peopleRepo, peopleService,
    playCountRepo, playCountService, roomRepo, roomService, shareStateRepo, shareStateService,
    discoveriesRepo, discoveryService, consentsRepo, consentService, cupRepo, cupService,
    workspace, shareRepo, visibilityRepo, discoverRepo, communityRepo, followRepo, publish, close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }) };
}
