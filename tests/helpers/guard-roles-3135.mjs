// #3135 권한 시험의 역할과 시험 서버. 만든 계정과 버리는 데이터베이스로만 돈다.
// 이 파일은 자식 프로세스의 --import 로도 쓰인다. 그때는 바깥 주소를 모두 시험 대역이 받는다.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.GUARD_JWKS) installFakeNetwork();

// 자식 서버가 바깥으로 보내는 요청은 하나도 나가지 않는다. 아는 주소만 정해진 답을 준다.
function installFakeNetwork() {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url || input);
    if (url.href === 'https://auth.padiem.net/.well-known/jwks.json') return json(JSON.parse(process.env.GUARD_JWKS));
    if (url.host === 'oauth2.googleapis.com') return json({ access_token: 'guard-token', expires_in: 3600 });
    if (url.host === 'www.googleapis.com' && url.pathname.endsWith('/playlists')) return json({ id: 'PLguardlist01' });
    if (url.host === 'www.googleapis.com' && url.pathname.endsWith('/playlistItems')) return json({ id: 'item' });
    if (url.host === 'www.youtube.com' && url.pathname === '/oembed') return json({ title: '시험 노래 무대', author_name: '시험 채널', thumbnail_url: '' });
    if (url.host === 'assist.guard.test') {
      const sent = JSON.parse(String(options.body || '{}'));
      const answer = { ok: true, status: 'ok', results: [{ url: 'https://www.youtube.com/watch?v=findscene01', why: '시험' }], partial: false, renames: [], proposals: [], findings: [], intros: ['시험 소개글이에요.'],
        title: '시험', tags: [], memo: '', detected_lang: 'ko', target_lang: 'en', translated_text: 'open tree' };
      if (sent.stream || /event-stream/.test(String(options.headers?.accept || options.headers?.Accept || ''))) {
        return new Response('event: delta\ndata: {"delta":"안녕하세요"}\n\nevent: complete\ndata: {"status":"ok"}\n\n',
          { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return json({ status: 'ok', text: JSON.stringify(answer) });
    }
    throw new Error('시험 서버는 바깥으로 요청하지 않는다: ' + url.host);
  };
}

export const PRODUCT = 'lovetree-4-0';
export const ROLES = ['손님', '주인', '다른회원', '막은회원', '막힌회원', '링크받음', '코드있음', '코드없음', '정지', '탈퇴대기', '관리자'];
export const MARK = '별빛안쪽3135';
const SECRET = 'guard-proxy-secret-'.padEnd(48, 'x');
export const subjectOf = Object.fromEntries(ROLES.slice(1).map((role, i) => [role, 'sub_' + String(i + 1).repeat(2).padEnd(32, 'abcdef0123456789').slice(0, 32)]));
const handles = ['guard_owner', 'guard_other', 'guard_blocker', 'guard_blocked', 'guard_linked', 'guard_coded', 'guard_uncoded', 'guard_stopped', 'guard_leaving', 'guard_admin'];
export const handleOf = Object.fromEntries(ROLES.slice(1).map((role, i) => [role, handles[i]]));
export const emailOf = role => handleOf[role] + '@guard.example.test';

async function freePort() {
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}

const b64 = value => Buffer.from(value).toString('base64url');
function loginKey() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const kid = 'guard-key';
  const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }] };
  const token = subject => {
    const at = Math.floor(Date.now() / 1000);
    const head = b64(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid }));
    const body = b64(JSON.stringify({ iss: 'https://auth.padiem.net', aud: PRODUCT, token_use: 'access', iat: at - 5, exp: at + 600,
      account_id: subject, sub: subject, sid: 'sid_' + subject.slice(4) }));
    return `${head}.${body}.${sign('sha256', Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  };
  return { jwks, token };
}

/** 운영센터만 만들 수 있는 증명 둘. */
export const opsProof = body => ({ 'x-lovetree-proxy-proof': SECRET,
  'x-lovetree-ops-ingest-proof': createHmac('sha256', SECRET).update('lovetree:ops-feedback-ingest\n' + body).digest('hex') });

/** 진짜 server/index.js 를 버리는 PostgreSQL 데이터베이스 위에 띄운다. */
export async function startPostgresWorld(url) {
  const [{ default: pg }, { assertIsolatedTestDatabase }, { applySchema }] = await Promise.all([
    import('pg'), import('../../server/testing/isolated-test-database.js'), import('../../server/db/postgres.js')
  ]);
  assertIsolatedTestDatabase(url);
  const name = 'lovetree_test_guard_' + randomBytes(5).toString('hex');
  const base = new pg.Client({ connectionString: url });
  await base.connect();
  await base.query(`CREATE DATABASE ${name}`);
  const own = new URL(url); own.pathname = '/' + name;
  const pool = new pg.Pool({ connectionString: own.href, max: 1 });
  // 끝낼 때 데이터베이스를 삭제하면서 끊기는 연결은 잘못이 아니다.
  pool.on('error', () => {});
  pool.on('connect', client => client.on('error', () => {}));
  const media = await mkdtemp(join(tmpdir(), 'guard-media-'));
  let child;
  const logs = [];
  const close = async () => {
    if (child && child.exitCode === null) {
      const gone = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGKILL');
      await gone;
    }
    await pool.end();
    await base.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await base.end();
    await rm(media, { recursive: true, force: true });
  };
  try {
    await applySchema(pool);
    const port = await freePort();
    const origin = 'https://guard.example.test';
    const key = loginKey();
    child = spawn(process.execPath, ['--import', import.meta.url, 'server/index.js'], {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || '', TEMP: process.env.TEMP || '', TZ: 'Asia/Seoul',
        PORT: String(port), GUARD_JWKS: JSON.stringify(key.jwks),
        LOVETREE_PRODUCT_ID: PRODUCT, LOVETREE_DATABASE_URL: own.href, LOVETREE_PUBLIC_ORIGIN: origin,
        LOVETREE_PROXY_SECRET: SECRET, LOVETREE_MEDIA_DIR: media, LOVETREE_UPLOADS_ENABLED: '1',
        LT_AGREEMENT_ENABLED: '1', LT_AGREEMENT_TERMS_VERSION: '2026-12-01', LT_AGREEMENT_PRIVACY_VERSION: '2026-12-01',
        LT_AI_ASSIST_ENABLED: '1', LT_ASSIST_FIND_ENABLED: '1', LT_ASSIST_REVIEW_ENABLED: '1',
        LT_ASSIST_JSON_GENERIC_URL: 'https://assist.guard.test/v1/tasks/generic', LT_ASSIST_JSON_GENERIC_KEY: 'guard-assist-key',
        LT_SCOUT_DRAFT_GENERIC_URL: 'https://assist.guard.test/v1/tasks/generic', LT_SCOUT_DRAFT_GENERIC_KEY: 'guard-assist-key',
        LT_TRANSLATE_GENERIC_URL: 'https://assist.guard.test/v1/tasks/generic', LT_TRANSLATE_GENERIC_KEY: 'guard-assist-key',
        LT_YT_PLAYLIST_EXPORT_ENABLED: '1', LT_YT_OAUTH_CLIENT_ID: 'guard-client', LT_YT_OAUTH_CLIENT_SECRET: 'guard-secret',
        LT_YT_OAUTH_REDIRECT_URI: origin + '/youtube-callback'
      }
    });
    for (const out of [child.stdout, child.stderr]) out.on('data', chunk => logs.push(String(chunk)));
    const local = `http://127.0.0.1:${port}`;
    for (let i = 0; ; i += 1) {
      if (child.exitCode !== null || i > 300) throw new Error('시험 서버가 뜨지 않았다: ' + logs.join('').slice(-2000));
      if (logs.join('').includes('lovetree storage api')) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const { rows } = await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1`);
    // 횟수 제한, 본 시각, 하루 합계는 거절된 요청에서도 움직인다. 회원의 자료가 아니다.
    const tables = rows.map(row => row.tablename).filter(table => !/rate_limit|usage_daily|account_seen/.test(table));
    const cookies = new Map();
    const send = async (role, { method = 'GET', path, body, headers = {}, raw }) => {
      await pool.query('DELETE FROM lovetree_rate_limits');
      const subject = subjectOf[role] || (role === '손님' ? null : role);
      if (subject && !cookies.has(subject)) cookies.set(subject, `__Host-lovetree-access=${key.token(subject)}`);
      const response = await fetch(local + path, {
        method, redirect: 'manual',
        headers: { origin, 'x-forwarded-for': '203.0.113.9', ...(raw === undefined ? { 'content-type': 'application/json' } : {}),
          ...(subject ? { cookie: cookies.get(subject) } : {}), ...headers },
        body: raw !== undefined ? raw : body === undefined || method === 'GET' ? undefined : JSON.stringify(body)
      });
      const text = await response.text();
      let value = null; try { value = JSON.parse(text); } catch { /* 글이나 그림 */ }
      return { status: response.status, body: value, text, code: value?.error?.code || value?.code || '' };
    };
    const snapshot = async (containing = '') => {
      const parts = tables.map(table => `SELECT '${table}' AS name, count(*)::int AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS hash FROM "${table}" t WHERE t::text LIKE $1`);
      return (await pool.query({ name: 'guard-snapshot', text: parts.join(' UNION ALL '), values: ['%' + containing + '%'] })).rows.sort((a, b) => a.name < b.name ? -1 : 1);
    };
    const prepare = async (subjects, names) => {
      const [{ createAccountRepo }, { createAdminRoleRepo }] = await Promise.all([import('../../server/db/account-postgres.js'), import('../../server/db/admin-roles-postgres.js')]);
      const accounts = createAccountRepo(pool);
      for (const [role, subjectId] of Object.entries(subjects)) await accounts.upsertEmail({ productId: PRODUCT, subjectId, email: names[role] + '@guard.example.test' });
      await pool.query(`UPDATE lovetree_account_emails SET created_at = now() - interval '30 days'`);
      await createAdminRoleRepo(pool).assign({ productId: PRODUCT, subjectId: subjects['관리자'], role: 'admin', grantedBy: 'guard-test', at: new Date().toISOString() });
    };
    // 응답을 돌려준 뒤에 이어지는 정리가 끝나, 자료가 더 움직이지 않을 때까지 기다린다.
    const settle = async () => {
      let last = '';
      for (let i = 0; i < 40; i += 1) {
        const now = JSON.stringify(await snapshot());
        if (now === last) return;
        last = now;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
    };
    const oldHandles = () => pool.query(`UPDATE lovetree_account_handles SET changed_at = now() - interval '1 year'`);
    const review = target => pool.query(`INSERT INTO lovetree_community_moderation_audit (product_id, target_type, target_id, action, actor_subject_id, reason)
      VALUES ($1, $2, $3, 'dismissed', 'ai-auto-moderation', $4)`, [PRODUCT, target.targetType, target.targetId, JSON.stringify({ v: 1, source: 'ai_auto', state: 'review', verdict: 'review', shareId: target.shareId, treeId: target.treeId, contentHash: 'a'.repeat(64) })]);
    const appealId = async () => (await pool.query('SELECT id FROM lovetree_community_sanction_appeals ORDER BY id DESC LIMIT 1')).rows[0].id;
    const stageId = async () => (await pool.query('SELECT stage_id FROM lovetree_stages LIMIT 1')).rows[0].stage_id;
    return { kind: 'PostgreSQL', origin, pool, send, snapshot, settle, prepare, oldHandles, review, appealId, stageId, close, logs };
  } catch (error) {
    await close();
    throw error;
  }
}

const at = '2026-12-20T00:00:00.000Z';
let serial = 0;
/** 시험마다 겹치지 않는 번호. */
export const freshId = (head = 'guard') => `${head}-${(serial += 1)}-${randomBytes(4).toString('hex')}`;

export function treeOf(id, mark, count = 3) {
  const moments = Array.from({ length: count }, (_, i) => ({
    id: `${id}-m${i + 1}`, url: `https://www.youtube.com/watch?v=${('guard' + i + 'video000').slice(0, 11)}`, startSeconds: 3, endSeconds: 9,
    title: `${mark} 순간 ${i + 1}`, note: `${mark} 메모 ${i + 1}`, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: at,
    parentId: i ? `${id}-m1` : null
  }));
  return { id, subject: '나', title: `${mark} 트리`, openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: at, updatedAt: at, moments };
}

/** 요청이 뜻대로 되어야 하는 준비 단계. 아니면 어디서 멈췄는지 알린다. */
export async function must(world, role, request, status = [200, 201, 202, 204]) {
  const out = await world.send(role, request);
  if (![].concat(status).includes(out.status)) throw new Error(`준비 ${role} ${request.method || 'GET'} ${request.path} ${out.status} ${out.code} ${out.text.slice(0, 200)}`);
  return out.body;
}

export async function plant(world, role, mark = MARK, count = 3) {
  const { revision } = await must(world, role, { path: '/api/workspace' });
  const tree = treeOf(freshId('tree'), mark, count);
  await must(world, role, { method: 'PATCH', path: '/api/workspace', body: { expectedRevision: revision, clientKey: freshId('save'),
    expectedSubject: subjectOf[role], trees: { upsert: [tree], remove: [] } } });
  return { treeId: tree.id, momentIds: tree.moments.map(moment => moment.id), tree };
}

/** 공유 주소를 만들고, 정한 만큼만 연다. open: 링크를 가진 사람, discover: 둘러보기까지. */
export async function share(world, role, planted, { discover = true } = {}) {
  const wanted = { treeId: planted.treeId, view: 'book' };
  const { preview } = await must(world, role, { method: 'POST', path: '/api/shares/preview', body: wanted });
  const made = await must(world, role, { method: 'POST', path: '/api/shares', body: { ...wanted, previewToken: preview.previewToken } });
  const shareId = made.share.id;
  await must(world, role, { method: 'PUT', path: `/api/trees/${planted.treeId}/visibility`, body: { visibility: 'public' } });
  if (discover) await must(world, role, { method: 'PUT', path: `/api/trees/${planted.treeId}/discover`, body: { discover: true } });
  return { ...planted, shareId };
}

export const keyed = () => ({ 'idempotency-key': freshId('key') });

/** 관계와 계정 상태는 화면과 같은 요청으로 만든다. 관리자 역할과 가입한 날만 저장소에 바로 적는다. */
export async function seedRoles(world) {
  await world.prepare(subjectOf, handleOf);
  for (const role of ROLES.slice(1)) {
    await must(world, role, { path: '/api/account' });
    if (!world.memory) await must(world, role, { method: 'PUT', path: '/api/account/handle', body: { handle: handleOf[role] } });
  }
  const secret = await plant(world, '주인');
  const open = await share(world, '주인', await plant(world, '주인', '모두에게연나무'));
  const mine = {};
  for (const role of ROLES.slice(2)) mine[role] = await share(world, role, await plant(world, role, '저마다연나무'));
  await must(world, '막은회원', { method: 'POST', path: `/api/community/people/${handleOf['주인']}/block` });
  await must(world, '주인', { method: 'POST', path: `/api/community/people/${handleOf['막힌회원']}/block` });
  const { room } = await must(world, '주인', { method: 'POST', path: '/api/v5/rooms', body: { game: 'talk' } });
  await must(world, '코드있음', { method: 'POST', path: '/api/v5/rooms', body: { key: room.key } });
  await must(world, '링크받음', { path: '/api/public/shares/' + open.shareId });
  await must(world, '관리자', { method: 'POST', path: `/api/community/admin/members/${subjectOf['정지']}/sanctions`, body: { kind: 'suspend', reason: '시험', days: 7 } });
  await must(world, '탈퇴대기', { method: 'POST', path: '/api/account/delete', body: { confirm: emailOf('탈퇴대기') } });
  return { secret, open, mine, room };
}

/** 주인에게만 보여야 하는 것과, 여러 시험이 함께 쓰는 공개 자료를 채운다. */
export async function seedRecords(world, seed) {
  const own = request => must(world, '주인', request);
  const theirs = seed.mine['다른회원'], base = `/api/community/shares/${theirs.shareId}`;
  await own({ method: 'PUT', path: base + '/reaction', body: { kind: 'heart' } });
  await own({ method: 'PUT', path: `${base}/moments/${theirs.momentIds[0]}/reaction`, body: { kind: 'heart' } });
  await own({ method: 'POST', path: base + '/comments', body: { body: `${MARK} 남긴 말` }, headers: keyed() });
  await own({ method: 'PUT', path: `/api/community/follows/${handleOf['다른회원']}` });
  await own({ method: 'PUT', path: '/api/v5/collects', body: { person: 'karina', on: true } });
  await own({ method: 'POST', path: '/api/agreement', body: { terms: '2026-12-01', privacy: '2026-12-01', age14: true, news: true } });
  await own({ method: 'PUT', path: '/api/v5/country-consent', body: { on: true } });
  await own({ method: 'PUT', path: '/api/v5/match-prefs', body: { matchOn: true, treeIds: [seed.open.treeId] } });
  await own({ method: 'PUT', path: '/api/v5/character', body: { characterId: 'heart' } });
  await own({ method: 'PUT', path: '/api/v5/share-state', body: { shareId: seed.open.shareId, state: { form: 'heart', n: 30, days: 12 } } });
  await must(world, '다른회원', { method: 'PUT', path: `/api/community/shares/${seed.open.shareId}/reaction`, body: { kind: 'heart' } });
}

const LETTER = { G: '손님', O: '주인', T: '다른회원', B: '막은회원', b: '막힌회원', L: '링크받음', c: '코드있음', n: '코드없음', S: '정지', P: '탈퇴대기', A: '관리자' };
export const roleOf = letter => LETTER[letter];
const BASIC = { G: [401, 'unauthenticated'], S: [403, 'member_write_restricted'], P: [403, 'account_delete_pending'] };

/**
 * 표의 한 줄을 역할마다 돌린다. 상태와 거절 까닭, 응답에 남의 비공개 값이 없는지, 원본이 그대로인지를 함께 본다.
 * 끝으로 허용된 역할이 같은 요청을 보내 요청 모양이 맞았음을 확인한다.
 *  route 이름, who 볼 역할, make 요청 만들기, other 나머지 역할의 답, expect 역할별 답, allow 되는 역할, sees 그 응답에 있어야 할 값.
 */
export async function runRow(world, seed, row, say = () => {}) {
  const wrong = [];
  const request = { method: row.route.split(' ')[0], ...await row.make(world, seed) };
  const asked = JSON.stringify([request.path, request.body ?? '', String(request.raw || '')]);
  const secrets = [MARK, subjectOf['주인'], emailOf('주인'), seed.secret.treeId, ...(request.secrets || [])].filter(value => !asked.includes(value));
  const looks = async () => Promise.all((request.look || []).map(async spot => { const [path, role = '주인'] = spot.split(' ').reverse(); return (await world.send(role, { path })).text; }));
  await world.settle();
  let held = null;
  const seen = [];
  for (const letter of row.who) {
    const role = LETTER[letter];
    const [status, code = ''] = row.expect?.[letter] || BASIC[letter] || row.other;
    const mineOnly = status < 300 && !row.still;
    // 거절이면 자료 전체가, 자기 것만 다루는 요청이면 주인의 자료가 그대로여야 한다.
    const before = held?.[mineOnly] || [await world.snapshot(mineOnly ? subjectOf['주인'] : ''), await looks()];
    const sent = { ...request, ...(request.as?.(role) || {}) };
    const out = await world.send(role, sent);
    if (mineOnly && request.method !== 'GET') await world.settle();
    const after = [await world.snapshot(mineOnly ? subjectOf['주인'] : ''), await looks()];
    held = mineOnly && request.method !== 'GET' ? null : { ...held, [mineOnly]: after };
    const label = `${world.kind} ${role} ${row.route}`;
    if (out.status !== status || out.code !== code) wrong.push(`${label}: ${out.status} ${out.code} 대신 ${status} ${code} 여야 한다`);
    const leaked = secrets.filter(value => out.text.includes(value));
    if (leaked.length) wrong.push(`${label}: 응답에 남의 값이 들어 있다`);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      const moved = before[0].filter((part, i) => JSON.stringify(part) !== JSON.stringify(after[0][i])).map(part => part.name);
      wrong.push(`${label}: 요청 뒤에 원본이 달라졌다 ${moved.join(' ')}`);
    }
    if (row.check) { const note = row.check(out, role, seed); if (note) wrong.push(`${label}: ${note}`); }
    seen.push(`${role} ${out.status}`);
  }
  say(`${row.route}: ${seen.join(', ')}`);
  if (row.allow) {
    const ready = await row.ready?.(world, seed, request);
    const before = row.moves === false || (row.moves === 'db' && world.memory) || request.method === 'GET' ? null : JSON.stringify([await world.snapshot(''), await looks()]);
    const out = await world.send(row.allow, { ...request, ...(request.as?.(row.allow) || {}), ...ready });
    if (before) await world.settle();
    if (!(row.ok || [200, 201, 202, 204]).includes(out.status)) wrong.push(`${world.kind} ${row.allow} ${row.route}: 되어야 하는데 ${out.status} ${out.code}`);
    const sees = typeof row.sees === 'function' ? row.sees(seed) : row.sees;
    if (sees && !out.text.includes(sees)) wrong.push(`${world.kind} ${row.allow} ${row.route}: 보여야 할 값이 없다`);
    if (before && before === JSON.stringify([await world.snapshot(''), await looks()])) wrong.push(`${world.kind} ${row.allow} ${row.route}: 바뀐 것이 없다`);
    await row.after?.(world, seed);
  }
  return wrong;
}

/** 같은 처리기를 메모리 저장소 위에 세운다. 로그인 뒤의 계정 검사도 운영과 같은 것을 건다. */
export async function startMemoryWorld() {
  const load = (names, from) => Promise.all(names.map(name => import(from + name + '.js'))).then(all => Object.assign({}, ...all));
  const [{ ROOT, startV5Server }, m, r] = await Promise.all([
    import('./v5-server-2840.mjs'),
    load(['account-guard', 'account-service', 'http', 'workspace-service', 'share-service', 'community-service', 'moment-community-service',
      'my-news-service', 'my-acts-service', 'v5-play-service', 'v5-people-service', 'v5-tree-extras-service', 'v5-play-social-service', 'v5-share-state-service',
      'v5-discovery-service', 'v5-cup-service', 'v5-story-book-service', 'v5-consent-service', 'v5-character-service', 'v5-kin-service', 'agreement-service', 'v5-member-post', 'v5-show-say-service',
      'v5-picks-service', 'v5-show-ask-service', 'v5-fan-seat-service', 'v5-stops-service', 'v5-edit-service', 'v5-dance-service',
      'feedback-service', 'admin-tier', 'share-flow-service', 'ai-auto-moderation', 'rate-limit', 'text-translation'], '../../server/'),
    load(['memory-account-repo', 'memory-feedback-repo', 'memory-member-tier-repo', 'memory-admin-customers-repo', 'memory-share-flow-repo', 'memory-people-profile-repo', 'memory-v5-kin-repo', 'memory-translation-repo'], '../../server/testing/')
  ]);
  const { handlerForPath } = await import('../../server/route-handler.mjs');
  const productId = 'lovetree', terms = '2026-12-01';
  // 요청마다 시계를 옮겨 횟수 제한이 권한 판단을 가리지 않게 한다.
  // 늘 새 날(UTC)이 막 시작된 때부터 센다: 도는 동안 날짜가 바뀌면 '오늘'이 든 답이 달라져 원본이 바뀐 것으로 보인다.
  let ahead = 86_400_000 - Date.now() % 86_400_000;
  const now = () => new Date(Date.now() + ahead);
  const roles = { [subjectOf['관리자']]: 'admin' };
  const base = await startV5Server({ root: ROOT + 'public', realFeed: true, roles, now,
    handles: Object.fromEntries(Object.entries(subjectOf).map(([role, subject]) => [subject, handleOf[role]])), agreement: { terms, privacy: terms } });
  const { origin, admin, communityRepo, handleRepo, followRepo, shareRepo, visibilityRepo, openRepo } = base;
  const accountRepo = r.createMemoryAccountRepo(), profileRepo = r.createMemoryPeopleProfileRepo(), feedbackRepo = r.createMemoryFeedbackRepo();
  const account = m.createAccountService({ repo: accountRepo, productId, admin, emailHashSecret: SECRET, agreement: true });
  const signedIn = async request => request.headers['x-guard-subject'] ? { productId, subjectId: request.headers['x-guard-subject'] } : null;
  const authenticate = m.createDeletedAccountGuard({ authenticate: signedIn, account, productId, sanctions: communityRepo });
  // 제한기는 물을 때마다 하루가 지난 것으로 센다.
  let day = 0;
  const rateLimiter = m.createRateLimiter({ now: () => (day += 1) * 86_400_000 });
  const on = { authenticate, productId, allowedOrigins: [origin], clientIpTrusted: () => false, rateLimiter };
  const moderation = m.createAutoModerator({ communityRepo, shareRepo, workspaceRepo: openRepo, visibilityRepo, productId, enabled: false });
  const workspace = m.createWorkspaceService({ repo: base.repo, productId, treeExtras: base.extrasRepo, onCommit: async ({ subjectId, doc }) => {
    await base.playService.afterWorkspaceCommit({ subjectId, doc });
    await base.extrasService.afterWorkspaceCommit({ subjectId, doc });
    await base.shareService.hideStaleForSave(subjectId);
  } });
  const community = m.createCommunityService({ communityRepo, shareRepo, workspaceRepo: openRepo, visibilityRepo, productId, admin, handleRepo, followRepo, profileRepo,
    rateLimiter, autoModeration: moderation, accountService: account, storyBooksRepo: base.storyRepo, shareStateRepo: base.shareStateRepo, postStores: base.postStores,
    readVisit: input => base.shareService.readVisit(input.shareId, input.visitor), now: () => now().getTime() });
  const moments = m.createMomentCommunityService({ communityRepo, shareRepo, workspaceRepo: openRepo, visibilityRepo, productId, admin, handleRepo, rateLimiter, autoModeration: moderation });
  const kin = m.createV5KinService({ repo: r.createMemoryV5KinRepo({ consentsRepo: base.consentsRepo, shareRepo, workspaceRepo: base.repo, extrasRepo: base.extrasRepo, communityRepo }),
    consentsRepo: base.consentsRepo, communityRepo, handleRepo, admin, productId });
  const customers = r.createMemoryAdminCustomersRepo({ accounts: Object.values(subjectOf).map(subjectId => ({ productId, subjectId })) });
  const translation = m.createTextTranslationService({ repo: r.createMemoryTranslationRepo(), shareRepo, communityRepo, workspaceRepo: openRepo, visibilityRepo, productId, admin, rateLimiter, log: () => {},
    gateway: { userHashSecret: SECRET, genericUrl: 'https://assist.guard.test/v1/tasks/generic', genericKey: 'guard-assist-key',
      fetchImpl: async () => new Response(JSON.stringify({ status: 'ok', text: JSON.stringify({ detected_lang: 'ko', target_lang: 'en', translated_text: 'open tree' }) })) } });
  const gate = m.createMemberGate({ communityRepo, handleRepo, admin, productId, now }), postReport = m.createPostReporter({ communityRepo, admin, productId });
  const handlers = {
    translate: m.createTextTranslationHandler({ ...on, service: translation }),
    storage: m.createApiHandler({ ...on, accountDeleteAuthenticate: signedIn, service: workspace, admin, account,
      usageCounter: { recordViews: views => Object.keys(views || {}).length } }),
    share: m.createShareHandler({ ...on, service: base.shareService, workspace, visitProxyTrusted: () => true, proxyProofTrusted: () => true }),
    community: m.createMyActsHandler({ ...on, service: m.createMyActsService({ communityRepo, viewableTrees: moments.viewableTrees, handleRepo, productId }),
      fallback: m.createMyNewsHandler({ ...on, service: m.createMyNewsService({ communityRepo, workspaceRepo: openRepo, productId, shareRepo, handleRepo }),
        fallback: m.createMomentCommunityHandler({ ...on, service: moments, fallback: m.createCommunityHandler({ ...on, service: community }) }) }) }),
    v5Play: m.createV5PlayHandler({ ...on, service: base.playService }), v5People: m.createV5PeopleHandler({ ...on, service: base.peopleService }),
    v5Extras: m.createV5TreeExtrasHandler({ ...on, service: base.extrasService }), v5Count: m.createV5PlayCountHandler({ ...on, service: base.playCountService }),
    v5Room: m.createV5RoomHandler({ ...on, service: base.roomService }), v5ShareState: m.createV5ShareStateHandler({ ...on, service: base.shareStateService }),
    v5Discovery: m.createV5DiscoveryHandler({ ...on, service: base.discoveryService }), v5Cup: m.createV5CupHandler({ ...on, service: base.cupService }),
    v5Story: m.createV5StoryBookHandler({ ...on, service: m.createV5StoryBookService({ repo: base.storyRepo, workspaceRepo: base.repo, extrasRepo: base.extrasRepo, communityRepo, productId, admin }) }),
    v5Say: m.createV5ShowSayHandler({ ...on, service: m.createV5ShowSayService({ repo: base.saysRepo, productId, report: postReport, gate }) }),
    v5Picks: m.createV5PicksHandler({ ...on, service: m.createV5PicksService({ repo: base.picksRepo, gate, productId }) }),
    v5Ask: m.createV5ShowAskHandler({ ...on, service: m.createV5ShowAskService({ repo: base.asksRepo, handleRepo, admin, productId }) }),
    v5Seat: m.createV5FanSeatHandler({ ...on, service: m.createV5FanSeatService({ repo: base.seatsRepo, gate, report: postReport, handleRepo, admin, productId }) }),
    v5Edit: m.createV5EditHandler({ ...on, service: m.createV5EditService({ repo: base.editsRepo, gate, report: postReport, productId }) }),
    v5Dance: m.createV5DanceHandler({ ...on, service: m.createV5DanceService({ repo: base.dancesRepo, gate, report: postReport, productId }) }),
    v5Stops: m.createV5StopsHandler({ ...on, service: m.createV5StopsService({ repo: base.stopsRepo, communityRepo, productId }) }),
    v5Consent: m.createV5ConsentHandler({ ...on, service: base.consentService, kinService: kin }),
    v5Character: m.createV5CharacterHandler({ ...on, service: m.createV5CharacterService({ handleRepo, communityRepo, productId }) }),
    agreement: m.createAgreementHandler({ ...on, service: m.createAgreementService({ repo: base.agreementsRepo, productId, enabled: true, terms, privacy: terms }) }),
    feedback: m.createFeedbackHandler({ ...on, service: m.createFeedbackService({ feedbackRepo, handleRepo, productId, admin }) }),
    adminTier: m.createAdminTierHandler({ ...on, service: m.createAdminTierService({ repo: r.createMemoryMemberTierRepo(), customersRepo: customers, productId, admin }) }),
    shareFlow: m.createShareFlowHandler({ ...on, admin, service: m.createShareFlowService({ repo: r.createMemoryShareFlowRepo(), shareRepo, communityRepo, visibilityRepo, workspaceRepo: openRepo, admin, firstSeenAtFor: async () => null, productId }) })
  };
  const send = async (role, { method = 'GET', path, body, headers = {}, raw }) => {
    if (method !== 'GET') ahead += 61_000;
    const url = new URL(path, origin), subject = subjectOf[role];
    const text = raw !== undefined ? String(raw) : body === undefined || method === 'GET' ? '' : JSON.stringify(body);
    const handle = handlers[handlerForPath(url.pathname)];
    if (!handle) throw new Error('메모리판에 없는 길 ' + url.pathname);
    const out = await handle({ method, path: url.pathname, query: url.searchParams, body: text, rawBody: Buffer.from(text),
      headers: { origin, 'content-type': 'application/json', ...(subject ? { 'x-guard-subject': subject } : {}), ...headers } });
    // 둘러보기용 공유 목록은 메모리 저장소가 따로 들고 있어, 공유가 바뀔 때마다 옮겨 준다.
    if (method !== 'GET' && /^\/api\/(shares|trees|workspace)/.test(url.pathname)) {
      communityRepo.seedShares((await Promise.all(Object.values(subjectOf).map(subjectId => shareRepo.list({ productId, subjectId, activeOnly: false })))).flat());
    }
    const answer = out.body === undefined ? '' : JSON.stringify(out.body);
    return { status: out.status, body: out.body ?? null, text: answer, code: out.body?.error?.code || out.body?.code || '' };
  };
  // 메모리 저장소는 통째로 꺼낼 수 없어, 주인과 관리자와 회원이 다시 읽은 것으로 원본을 견준다.
  const mine = ['/api/workspace', '/api/shares', '/api/trees/visibility', '/api/agreement', '/api/board/mine',
    ...['plays', 'country-consent', 'match-prefs', 'character', 'collects', 'discoveries', 'cups', 'falls', 'play-counts'].map(name => '/api/v5/' + name),
    ...['acts', 'acts/said', 'acts/liked', 'viewer-hides', 'blocks', 'favorites', 'ai-reactions', 'profile', 'sanction', 'public-trees'].map(name => '/api/community/me/' + name)];
  const snapshot = async (containing = '') => {
    const seen = [];
    const read = async (role, path) => { const out = await send(role, { path }); seen.push({ name: `${role} ${path}`, hash: out.text }); };
    for (const role of containing ? ['주인'] : ['주인', '다른회원', '링크받음', '코드있음', '코드없음', '관리자']) for (const path of mine) await read(role, path);
    if (!containing) for (const path of ['/api/community/admin/reports', '/api/community/admin/sanctions', '/api/community/admin/ai-reviews', '/api/admin/feedback', '/api/admin/share-flow']) await read('관리자', path);
    return seen;
  };
  const prepare = async (subjects, names) => {
    for (const [role, subjectId] of Object.entries(subjects)) await accountRepo.upsertEmail({ productId, subjectId, email: names[role] + '@guard.example.test' });
  };
  const review = target => communityRepo.recordAiModerationAudit({ productId, targetType: target.targetType, targetId: target.targetId, action: 'dismissed', actorSubjectId: 'ai-auto-moderation',
    reason: JSON.stringify({ v: 1, source: 'ai_auto', state: 'review', verdict: 'review', shareId: target.shareId, treeId: target.treeId, contentHash: 'a'.repeat(64) }) });
  const appealId = async () => (await send('관리자', { path: '/api/community/admin/sanctions' })).body.sanctions.appeals.at(-1).id;
  return { kind: '메모리', memory: true, origin, send, snapshot, settle: async () => {}, prepare, review, appealId, close: () => base.close(), logs: [] };
}

const DATABASE = process.env.LOVETREE_TEST_DATABASE_URL || '';
/** 한 묶음을 메모리 저장소와 PostgreSQL 에서 차례로 돌린다. rules 는 [지켜지는 규칙, 줄 목록이나 시험 함수, 한쪽에만 있는 길이면 그 이름]. */
export function guardTests(test, title, rules) {
  for (const [name, start, skip] of [['메모리 저장소', startMemoryWorld, false], ['PostgreSQL', () => startPostgresWorld(DATABASE), DATABASE ? false : 'LOVETREE_TEST_DATABASE_URL 이 없다']]) {
    test(`#3135 ${title} (${name})`, { skip }, async t => {
      const world = await start();
      t.after(() => world.close());
      const seed = await seedRoles(world);
      await seedRecords(world, seed);
      for (const [rule, work, only] of rules) {
        if (only && only !== world.kind) continue;
        const rows = Array.isArray(work) ? work.filter(row => !(world.memory && row.pgOnly)) : null;
        if (rows && !rows.length) continue;
        await t.test(rule, async one => {
          const wrong = [];
          if (rows) for (const row of rows) wrong.push(...await runRow(world, seed, row, line => one.diagnostic(line)));
          else await work(world, seed, one);
          assert.deepEqual(wrong, []);
        });
      }
    });
  }
}
