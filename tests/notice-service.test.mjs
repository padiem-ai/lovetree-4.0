import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoticeService, createNoticeHandler, parseAudience, isRelativeSitePath, publicNotice, matchesAudience } from '../server/notice-service.js';
import { parseNoticeArgs } from '../scripts/notice.mjs';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';
import { createNoticeRepo } from '../server/db/notice-postgres.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createRateLimiter, REQUEST_RATE_LIMITS } from '../server/rate-limit.js';

const NOW = '2026-11-30T00:00:00.000Z';
const PAST = '2026-11-01T00:00:00.000Z';
const FUTURE = '2026-12-01T00:00:00.000Z';

function baseNotice(overrides = {}) {
  return {
    id: 'n1', productId: 'p', kind: 'guide', priority: 'info', title: '공지', body: '안내 글',
    linkLabel: '', linkPath: '', audience: 'all', channels: ['list'], pinned: false, dismissible: true,
    startsAt: PAST, endsAt: FUTURE, status: 'live', createdBy: 'a'.repeat(64), createdAt: PAST, updatedAt: PAST,
    ...overrides
  };
}

function makeRepo(initial = []) {
  const notices = initial.map((row) => ({ ...baseNotice(), ...row }));
  const receipts = new Map();
  const audit = [];
  const key = (productId, noticeId, subjectId) => [productId, noticeId, subjectId].join('\u0000');
  const clone = (row) => row ? { ...row, channels: [...row.channels] } : null;
  return {
    notices, receipts, audit,
    async create({ productId, notice }) {
      const row = { ...baseNotice(), ...notice, productId, status: 'draft', createdAt: NOW, updatedAt: NOW };
      notices.push(row);
      return clone(row);
    },
    async get({ productId, id }) {
      return clone(notices.find((row) => row.productId === productId && row.id === id));
    },
    async list({ productId }) {
      return notices.filter((row) => row.productId === productId)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.startsAt || b.createdAt).localeCompare(String(a.startsAt || a.createdAt)) || String(b.id).localeCompare(String(a.id)))
        .map(clone);
    },
    async patch({ productId, id, patch }) {
      const row = notices.find((entry) => entry.productId === productId && entry.id === id);
      if (!row) return null;
      Object.assign(row, patch, { updatedAt: NOW });
      return clone(row);
    },
    async setStatus({ productId, id, status, at }) {
      const row = notices.find((entry) => entry.productId === productId && entry.id === id);
      if (!row) return null;
      row.status = status;
      row.startsAt = row.startsAt || at;
      row.updatedAt = NOW;
      return clone(row);
    },
    async createReceipt({ productId, noticeId, subjectId }) {
      const k = key(productId, noticeId, subjectId);
      if (!receipts.has(k)) receipts.set(k, { seenAt: null, dismissedAt: null, clickedAt: null });
    },
    async receiptFor({ productId, noticeId, subjectId }) {
      return { seenAt: null, dismissedAt: null, clickedAt: null, ...(receipts.get(key(productId, noticeId, subjectId)) || {}) };
    },
    async markReceipt({ productId, noticeId, subjectId, field, at }) {
      await this.createReceipt({ productId, noticeId, subjectId });
      const receipt = receipts.get(key(productId, noticeId, subjectId));
      const name = { seen_at: 'seenAt', dismissed_at: 'dismissedAt', clicked_at: 'clickedAt' }[field];
      if (!receipt[name]) receipt[name] = at;
      return { ...receipt };
    },
    async candidateSubjects() { return ['s1', 's2', 'admin', 'new']; },
    async audit(entry) { audit.push(entry); },
    async auditCount({ noticeId = null } = {}) { return audit.filter((entry) => !noticeId || entry.noticeId === noticeId).length; }
  };
}

function makeService(repo, overrides = {}) {
  const createdAt = { s1: '2026-10-01T00:00:00Z', s2: '2026-09-01T00:00:00Z', new: '2026-11-20T00:00:00Z', admin: '2026-08-01T00:00:00Z' };
  const roles = { admin: 'admin', s1: 'beta' };
  const handles = { s2: 'random' };
  return createNoticeService({
    repo,
    productId: 'p',
    admin: { roleFor: async (who) => roles[who.subjectId] || null },
    createdAtFor: async ({ subjectId }) => createdAt[subjectId] || null,
    handleSourceFor: async ({ subjectId }) => handles[subjectId] || null,
    now: () => Date.parse(NOW),
    makeId: (() => { let i = 0; return () => 'id-' + (++i); })(),
    ...overrides
  });
}

function makeHandler(service, subjectId, adminRole = null, repo = null, rateLimiter = null) {
  return createNoticeHandler({
    authenticate: async () => subjectId ? { productId: 'p', subjectId } : (() => { throw Object.assign(new Error('로그인'), { status: 401 }); })(),
    service,
    productId: 'p',
    admin: { roleFor: async () => adminRole },
    rateLimiter
  });
}

test('대상 조건은 허용 목록만 받고 AND로 묶인다', () => {
  assert.deepEqual(parseAudience('members,role:beta,created_after:2026-11-01').map((token) => token.type), ['members','role','created_after']);
  assert.equal(matchesAudience(parseAudience('members,role:beta'), { subjectId: 's1', role: 'beta' }), true);
  assert.equal(matchesAudience(parseAudience('members,role:beta'), { subjectId: 's2', role: null }), false);
  assert.equal(matchesAudience(parseAudience('all'), { subjectId: null }), true);
  assert.equal(matchesAudience(parseAudience('members'), { subjectId: null }), false);
  assert.throws(() => parseAudience('subject_id = s1'), /대상/);
  assert.throws(() => parseAudience('role:admin OR 1=1'), /대상/);
});

test('사이트 안 상대 경로만 받는다', () => {
  assert.equal(isRelativeSitePath('/v41/#settings/handle'), true);
  assert.equal(isRelativeSitePath('javascript:alert(1)'), false);
  assert.equal(isRelativeSitePath('https://example.test/v41'), false);
  assert.equal(isRelativeSitePath('//example.test/v41'), false);
  assert.equal(isRelativeSitePath('/v41/../admin'), false);
});

test('대상이 아닌 회원은 못 받고 조건에 맞는 신규 회원은 바로 본다', async () => {
  const repo = makeRepo([
    baseNotice({ id: 'role', audience: 'role:beta' }),
    baseNotice({ id: 'new', audience: 'created_after:2026-11-01' })
  ]);
  const service = makeService(repo);
  const beta = await service.list({ productId: 'p', subjectId: 's1' });
  assert.deepEqual(beta.items.map((item) => item.id), ['role']);
  const fresh = await service.list({ productId: 'p', subjectId: 'new' });
  assert.deepEqual(fresh.items.map((item) => item.id), ['new']);
  const guest = await service.active({ subjectId: null });
  assert.deepEqual(guest.items.map((item) => item.id), []);
});

test('기간 밖·초안·끝난 공지는 나오지 않고 고정이 먼저다', async () => {
  const repo = makeRepo([
    baseNotice({ id: 'late', startsAt: FUTURE, endsAt: null }),
    baseNotice({ id: 'ended', status: 'ended' }),
    baseNotice({ id: 'draft', status: 'draft' }),
    baseNotice({ id: 'pin', pinned: true }),
    baseNotice({ id: 'plain' })
  ]);
  const service = makeService(repo);
  const result = await service.list({ subjectId: 's1' });
  assert.deepEqual(result.items.map((item) => item.id), ['pin', 'plain']);
});

test('띠 공지는 종료 시각이 없으면 거부하고 본문은 글자만 받는다', async () => {
  const repo = makeRepo();
  const service = makeService(repo);
  await assert.rejects(() => service.create({ kind: 'guide', priority: 'info', title: '띠', body: '글', audience: 'all', channels: ['list','banner'], endsAt: null }, 'admin'), /띠 공지/);
  await assert.rejects(() => service.create({ kind: 'guide', priority: 'info', title: '링크', body: '글', audience: 'all', linkLabel: '열기', linkPath: 'javascript:alert(1)' }, 'admin'), /사이트 안 주소/);
  await assert.rejects(() => service.create({ kind: 'guide', priority: 'info', title: '본문', body: '<b>글</b>', audience: 'all' }, 'admin'), /글자로만/);
  assert.equal(repo.notices.length, 0);
});

test('닫은 띠는 다시 뜨지 않고 목록에는 남으며 두 번 닫아도 같다', async () => {
  const repo = makeRepo([baseNotice({ id: 'banner', channels: ['list','banner'], endsAt: FUTURE })]);
  const service = makeService(repo);
  assert.equal((await service.active({ subjectId: 's1' }, { channel: 'banner' })).items.length, 1);
  const first = await service.mark({ subjectId: 's1' }, 'banner', 'dismissed_at');
  const second = await service.mark({ subjectId: 's1' }, 'banner', 'dismissed_at');
  assert.equal(first.dismissedAt, second.dismissedAt);
  assert.equal((await service.active({ subjectId: 's1' }, { channel: 'banner' })).items.length, 0);
  const list = await service.list({ subjectId: 's1' });
  assert.deepEqual(list.items.map((item) => item.id), ['banner']);
  assert.equal(list.items[0].seen, true);
});

test('공개 응답에는 금지 정보가 없다', async () => {
  const repo = makeRepo([baseNotice({ audience: 'role:beta' })]);
  const service = makeService(repo);
  const item = (await service.list({ subjectId: 's1' })).items[0];
  const text = JSON.stringify(item);
  for (const forbidden of ['created_by','createdBy','audience','subject_id','subjectId','email','product_id','productId','role:beta']) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
  assert.deepEqual(Object.keys(item), ['id','kind','priority','title','body','link','channels','pinned','dismissible','endsAt','publishedAt','seen']);
});

test('회원이 관리자 API를 부르면 403이고 감사 기록은 늘지 않는다', async () => {
  const repo = makeRepo();
  const service = makeService(repo);
  const member = makeHandler(service, 's1', null, repo);
  const response = await member({ method: 'POST', path: '/api/admin/notices', body: JSON.stringify({ kind: 'guide', priority: 'info', title: '공지', body: '글', audience: 'all' }), query: new URLSearchParams(), headers: {} });
  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'admin_forbidden');
  assert.equal(await repo.auditCount(), 0);
  const admin = makeHandler(service, 'admin', 'admin', repo);
  const created = await admin({ method: 'POST', path: '/api/admin/notices', body: JSON.stringify({ kind: 'guide', priority: 'info', title: '공지', body: '글', audience: 'all' }), query: new URLSearchParams(), headers: {} });
  assert.equal(created.status, 201);
  assert.equal(await repo.auditCount(), 1);
});

test('미리보기는 대상 수 숫자만 돌려준다', async () => {
  const repo = makeRepo();
  const service = makeService(repo);
  const result = await service.preview({ kind: 'guide', priority: 'info', title: '공지', body: '글', audience: 'created_after:2026-11-01', channels: ['list'] }, 'admin');
  assert.deepEqual(result, { count: 1 });
});

test('중요 공지만 닫기를 막을 수 있다', async () => {
  const repo = makeRepo();
  const service = makeService(repo);
  await assert.rejects(() => service.create({ kind: 'service', priority: 'info', title: '공지', body: '글', audience: 'all', dismissible: false }, 'admin'), /중요 공지/);
  const row = await service.create({ kind: 'service', priority: 'critical', title: '공지', body: '글', audience: 'all', dismissible: false }, 'admin');
  assert.equal(row.dismissible, false);
});

test('계정 삭제 표 목록에 영수증이 있고 메모리 삭제도 함께 지운다', async () => {
  assert.equal(ACCOUNT_USER_TABLES.some((entry) => entry.table === 'lovetree_notice_receipts'), true);
  const repo = createMemoryAccountRepo();
  repo.seed('lovetree_notice_receipts', { productId: 'p', subjects: ['s1'] });
  assert.equal(repo.rowCount('lovetree_notice_receipts', 's1'), 1);
  await repo.deleteAll({ productId: 'p', subjectId: 's1', subjectHash: 'a'.repeat(64), at: NOW });
  assert.equal(repo.rowCount('lovetree_notice_receipts', 's1'), 0);
});

test('운영 스크립트는 기본 미리보기고 --apply일 때만 쓴다', () => {
  assert.deepEqual(parseNoticeArgs(['create','--file','notice.json']), { command: 'create', file: 'notice.json', id: '', actor: 'ops-cli', apply: false });
  assert.equal(parseNoticeArgs(['live','--id','n1','--apply']).apply, true);
  assert.equal(parseNoticeArgs(['list']).apply, false);
  assert.throws(() => parseNoticeArgs(['create']), /--file/);
  assert.throws(() => parseNoticeArgs(['unknown']), /명령/);
});

test('공개 한 건 모양은 고정이다', () => {
  const item = publicNotice(baseNotice({ linkLabel: '바꾸기', linkPath: '/v41/#settings/handle' }), { seenAt: NOW });
  assert.deepEqual(item.link, { label: '바꾸기', path: '/v41/#settings/handle' });
  assert.equal(item.seen, true);
  assert.equal(item.publishedAt, PAST);
});

// #1917 34번: 가입일 조건은 운영이 넘기는 날짜 객체와 글자에 같은 결과를 내야 한다.
// '이전'은 그 날짜보다 먼저 가입한 사람, '이후'는 그 날짜와 같거나 뒤에 가입한 사람이다
// (경계 날짜는 '이후'에만 들어간다 — 지금 코드의 엄격한 '<'·경계 제외를 문서 기준으로 맞춘다).
test('가입일 이전·이후 대상은 날짜 객체와 글자에 같은 결과를 낸다', async () => {
  const rows = [
    {id: 'before', audience: 'created_before:2026-11-01'},
    {id: 'after', audience: 'created_after:2026-11-01'}
  ];
  const asDate = {
    early: new Date('2026-10-31T12:00:00.000Z'),
    edge: new Date('2026-11-01T00:00:00.000Z'),
    late: new Date('2026-11-02T12:00:00.000Z')
  };
  const asText = {
    early: '2026-10-31T12:00:00.000Z',
    edge: '2026-11-01T00:00:00.000Z',
    late: '2026-11-02T12:00:00.000Z'
  };
  const visibleFor = async (createdAtMap, subjectId) => {
    const service = makeService(makeRepo(rows), {
      createdAtFor: async ({subjectId: id}) => createdAtMap[id] || null
    });
    return (await service.list({productId: 'p', subjectId})).items.map((item) => item.id);
  };
  const expected = {early: ['before'], edge: ['after'], late: ['after']};
  for (const [subjectId, ids] of Object.entries(expected)) {
    assert.deepEqual(await visibleFor(asDate, subjectId), ids, '날짜 객체: ' + subjectId);
    assert.deepEqual(await visibleFor(asText, subjectId), ids, '글자: ' + subjectId);
  }
});

// #1917 47번: PostgreSQL 공지 저장소의 고치기 칸 이름이 서비스가 보내는 이름(linkLabel·linkPath·
// startsAt·endsAt)과 달라 네 값을 조용히 버렸다. 화면이 보낸 값이 저장 대상에 올라야 한다.
test('#1917 47번: 공지 고치기가 링크 이름·주소·시작·종료 값을 저장 대상에 올린다', async () => {
  const sent = [];
  const row = {
    id: 'n1', product_id: 'p', kind: 'guide', priority: 'info', title: '공지', body: '안내 글',
    link_label: '새 소식', link_path: '/updates', audience: 'all', channels: '["list"]',
    pinned: false, dismissible: true, starts_at: '2026-12-05T00:00:00.000Z', ends_at: '2026-12-31T00:00:00.000Z',
    status: 'draft', created_by: 'a', created_at: null, updated_at: null
  };
  const pool = { query: async (sql, params) => { sent.push({ sql, params }); return { rows: [row] }; } };
  const repo = createNoticeRepo(pool);
  const updated = await repo.patch({
    productId: 'p', id: 'n1',
    patch: {
      linkLabel: '새 소식', linkPath: '/updates',
      startsAt: '2026-12-05T00:00:00.000Z', endsAt: '2026-12-31T00:00:00.000Z'
    }
  });
  const update = sent.find((entry) => /^UPDATE lovetree_notices/.test(entry.sql.trim()));
  assert.ok(update, '고치기 SQL 이 나가야 한다(값을 조용히 버리지 않는다)');
  for (const column of ['link_label', 'link_path', 'starts_at', 'ends_at']) {
    assert.ok(update.sql.includes(`${column} = $`), column + ' 칸이 저장 대상에 있어야 한다');
  }
  assert.deepEqual(update.params.slice(0, 4), ['새 소식', '/updates', '2026-12-05T00:00:00.000Z', '2026-12-31T00:00:00.000Z']);
  assert.equal(updated.linkLabel, '새 소식');
  assert.equal(updated.linkPath, '/updates');
  assert.equal(updated.startsAt, '2026-12-05T00:00:00.000Z');
  assert.equal(updated.endsAt, '2026-12-31T00:00:00.000Z');
});

// #1917 47번: 모르는 칸이 오면 조용히 버리지 않고 400 으로 알린다.
// 화면이 실제로 보내는 칸(linkLabel·linkPath·startsAt·endsAt 포함)은 그대로 통과해야 한다.
test('#1917 47번: 공지 고치기에 모르는 칸이 오면 400 으로 알리고, 화면이 보내는 칸은 통과한다', async () => {
  const repo = makeRepo([{ id: 'n1', status: 'draft' }]);
  const service = makeService(repo);
  const admin = makeHandler(service, 'admin', 'admin', repo);

  const typo = await admin({
    method: 'PATCH', path: '/api/admin/notices/n1',
    body: JSON.stringify({ title: '새 제목', linkLable: '오타' }), query: new URLSearchParams(), headers: {}
  });
  assert.equal(typo.status, 400);
  assert.equal(typo.body.error.code, 'notice_unknown_field');

  const normal = await admin({
    method: 'PATCH', path: '/api/admin/notices/n1',
    body: JSON.stringify({
      title: '새 제목', linkLabel: '새 소식', linkPath: '/updates',
      startsAt: '2026-12-05T00:00:00.000Z', endsAt: '2026-12-31T00:00:00.000Z'
    }),
    query: new URLSearchParams(), headers: {}
  });
  assert.equal(normal.status, 200);
  assert.equal(normal.body.title, '새 제목');
  assert.equal(normal.body.linkLabel, '새 소식');
  assert.equal(normal.body.linkPath, '/updates');
  assert.equal(normal.body.startsAt, '2026-12-05T00:00:00.000Z');
  assert.equal(normal.body.endsAt, '2026-12-31T00:00:00.000Z');
});

// 보안 점검 2026-12-18: 공지 확인 표시(seen·dismiss·click) 쓰기에 계정별 한도를 건다.
test('보안 점검 2026-12-18: 공지 확인 표시 쓰기에 계정별 한도를 걸고 다른 계정과 섞지 않는다', async () => {
  let at = Date.parse(NOW);
  const limiter = createRateLimiter({now: () => at});
  const service = makeService(makeRepo([baseNotice({id: 'n1'})]));
  const member = makeHandler(service, 's1', null, null, limiter);
  const other = makeHandler(service, 's2', null, null, limiter);
  const limit = REQUEST_RATE_LIMITS.selfWrite.account[0].limit;
  for (const action of ['seen', 'dismiss', 'click']) {
    at += 61_000;
    const request = () => ({method: 'POST', path: `/api/notices/n1/${action}`, query: new URLSearchParams(), headers: {}});
    for (let i = 0; i < limit; i += 1) {
      const res = await member(request());
      assert.equal(res.status, 200, `${action} ${i}`);
    }
    const blocked = await member(request());
    assert.equal(blocked.status, 429, `${action} 429`);
    assert.equal(blocked.body.error.code, 'rate_limited');
    assert.ok(Number(blocked.headers['retry-after']) >= 1, `${action} retry-after`);
    assert.equal((await other(request())).status, 200, '다른 계정은 섞이지 않는다');
  }
});
