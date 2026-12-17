// #2840 (2 연결): 러브트리 5(/v5/)를 4.x 서버 규칙 그대로 돌려 보는 시험 서버.
// 워크스페이스는 실제 서버 코드(createApiHandler + createWorkspaceService + 메모리 저장소)가 답한다.
// 로그인은 쿠키 하나로 흉내 낸다(/auth/login → 쿠키를 세우고 next 로 돌려보냄, /auth/logout → 지움).
// 공개 순간·공개 링크는 시험이 넘긴 고정 자료로 답한다(서버가 이미 비공개를 걸러 준 결과라는 가정).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createApiHandler } from '../../server/http.js';
import { createWorkspaceService } from '../../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../../server/testing/memory-workspace-repo.js';

const PRODUCT = 'lovetree';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const V5_PAGES = /^\/v5\/(door|space|tree|new|result|room|mix|moments)\/?$/;

export async function startV5Server({ root, loginAs = 'subject-a', handles = { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, moments = [], shares = {}, people = null } = {}) {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const cookieOf = (req) => /(?:^|;\s*)lt5test=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || '';
  const api = createApiHandler({ authenticate: async (request) => { const subjectId = cookieOf({ headers: request.headers || {} }); return subjectId ? { productId: PRODUCT, subjectId } : null; }, service, productId: PRODUCT });
  const calls = [];
  const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const subject = cookieOf(req);
    try {
      if (path === '/auth/login') {
        const next = url.searchParams.get('next') || '/v41/';
        calls.push({ path, next });
        res.writeHead(302, { location: next, 'set-cookie': `lt5test=${loginAs}; Path=/; SameSite=Lax` }); res.end(); return;
      }
      if (path === '/auth/logout' && req.method === 'POST') { calls.push({ path }); res.writeHead(204, { 'set-cookie': 'lt5test=; Path=/; Max-Age=0' }); res.end(); return; }
      if (path === '/auth/refresh' && req.method === 'POST') { res.writeHead(subject ? 204 : 401); res.end(); return; }
      if (path === '/api/account') return subject ? send(res, 200, { confirmKind: 'none', aiCustomer: false, admin: false, tier: 'free', unlimited: false, deleted: false }) : send(res, 401, { error: { code: 'unauthenticated' } });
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
      if (share) return shares[share[1]] ? send(res, 200, shares[share[1]]) : send(res, 404, { error: { code: 'share_not_found' } });
      if (path.startsWith('/api/')) {
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks).toString('utf8');
        calls.push({ path, method: req.method });
        const out = await api({ method: req.method, path, query: url.searchParams, headers: req.headers, body });
        return send(res, out.status, out.body, out.headers || {});
      }
      const file = V5_PAGES.test(path) || path === '/v5/' ? '/v5/index.html' : path.endsWith('/') ? path + 'index.html' : path;
      const full = normalize(join(root, file));
      if (!full.startsWith(normalize(root))) return send(res, 403, {});
      const data = await readFile(full);
      res.writeHead(200, { 'content-type': TYPES[extname(full)] || 'application/octet-stream' }); res.end(data);
    } catch { if (!res.headersSent) send(res, 404, { error: { code: 'not_found' } }); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const workspace = async (subjectId) => (await repo.documents({ productId: PRODUCT })).find((row) => row.subjectId === subjectId) || null;
  return { origin, calls, repo, workspace, close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }) };
}
