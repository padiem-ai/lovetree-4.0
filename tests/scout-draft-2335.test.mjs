// #2335: 스카우트 AI 초안 서버 길 + 가짜 창구 다섯 경우.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createScoutDraftHandler, scoutTagCandidateList, siteTagCandidatesFromRows, sanitizeScoutDraft, toB14TagCandidates, b14WireKey, SCOUT_CATALOG_VERSION } from '../server/scout-draft.js';
import { createYoutubeDataClient } from '../server/youtube-data.js';
import { createFakeScoutDraftFetch, validateB14TagCandidates } from '../server/testing/fake-scout-draft.js';
import { sanitizeVideoAutoTags, VIDEO_AUTO_TAG_RETRY_MS } from '../server/db/video-auto-tags-postgres.js';
import { collectVideoIdsFromDoc, parseNightlyMax, runVideoAutoTagsBatch } from '../server/video-auto-tags-batch.js';
import { createVideoAutoTagsReadHandler, validVideoIds } from '../server/video-auto-tags-read.js';
import { fetchVideoAutoTags, cachedVideoAutoTags, clearVideoAutoTagsCache, cleanAutoTags, songTagGroupable, groupableAutoTags } from '../public/v41/video-auto-tags.mjs';
import { createRateLimiter, REQUEST_RATE_LIMITS } from '../server/rate-limit.js';
import { PUBLIC_MOMENT_FIELDS, cleanPublicAutoTags, loadAutoTagsForMoments, projectPublicMoment, projectPublicTree } from '../server/public-projection.js';
import { normalizeScoutDraftRecord, validateState, validateMomentInput, createTree } from '../public/v41/domain.mjs';
import '../public/v41/media-rules.js';

const auth = async () => ({ productId: 'lovetree', subjectId: 'user-1' });
const req = (body) => ({ path: '/api/scout/draft', method: 'POST', body: JSON.stringify(body) });
const VIDEO = { video: { id: 'abcdefghijk', title: '뉴진스 Super Shy 인기가요 무대', channel: '뉴진스 공식' }, known_tags: ['가수:뉴진스', '노래:Super Shy', '무대:인기가요 240524'] };

test('#2335 후보는 제목·채널로 좁혀 최대 50개까지만 나온다', () => {
  const c = scoutTagCandidateList({ title: VIDEO.video.title, channel: VIDEO.video.channel, knownTags: VIDEO.known_tags });
  assert.ok(c.length >= 1 && c.length <= 50, JSON.stringify(c));
  assert.ok(c.every(x => ['가수', '노래', '무대'].includes(x.type)));
});

// #2407 3단계: 스카우트 결과 나누기가 이름만으로 오른다. 제목·채널·영상 id는 넘기지 않고,
// 세기가 던져도 초안은 그대로 온다.
test('#2335 sanitize는 후보 밖 태그를 화면에 내지 않는다', () => {
  const out = sanitizeScoutDraft({ title: '가'.repeat(90), tags: ['a', 'b'], new_tag_suggestions: [], emotions: ['없는감정'], status: 'ok' }, [{ key: 'a' }]);
  assert.deepEqual(out.tags, ['a']);
  assert.equal(out.status, 'partial');
  assert.equal(out.title.length, 80);
});

// #823 후속: Chat 창구 계약 — 헤더 두 개, status 세 가지, 이상한 응답, 45초 제한, 키가 새지 않음.
// #823 후속: 고친 칸 기록 — 칸 이름과 상태만 남고 글 내용은 들어가지 않는다.
test('#823 고친 칸 기록은 칸 이름과 상태만 남는다(글 내용 없음)', () => {
  assert.deepEqual(normalizeScoutDraftRecord({ editedFields: ['title', 'note', 'tags', 'title'], draftStatus: 'partial' }),
    { editedFields: ['title', 'tags'], draftStatus: 'partial' });
  assert.deepEqual(normalizeScoutDraftRecord({ editedFields: 'title', draftStatus: '모름' }),
    { editedFields: [], draftStatus: 'unavailable' });
  assert.equal(normalizeScoutDraftRecord(null), null);
  const input = validateMomentInput({
    title: '시험 순간', note: '감상 글', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/abc12345678',
    scoutDraft: { editedFields: ['title', 'emotion'], draftStatus: 'ok' }
  });
  assert.deepEqual(input.scoutDraft, { editedFields: ['title', 'emotion'], draftStatus: 'ok' });
  assert.ok(!JSON.stringify(input.scoutDraft).includes('감상 글'), '글 내용은 기록에 없다');
});

test('#823 고친 칸 기록은 저장본 검증에서 살아남고 공개 투영에는 나오지 않는다', () => {
  const tree = createTree({ subject: '시험', title: '시험 트리', note: '', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/abc12345678' }, '2026-12-01T00:00:00Z');
  tree.moments[0].scoutDraft = { editedFields: ['tags'], draftStatus: 'partial' };
  const checked = validateState({ version: 1, trees: [tree], prefs: {} });
  assert.deepEqual(checked.trees[0].moments[0].scoutDraft, { editedFields: ['tags'], draftStatus: 'partial' });
  const pub = projectPublicMoment(checked.trees[0].moments[0], new Set([checked.trees[0].moments[0].id]));
  assert.equal('scoutDraft' in pub, false, '공개 응답에 초안 기록을 넣지 않는다');
});

test('#823 프록시 스카우트 대기는 서버 제한보다 길다', async () => {
  const { SCOUT_PROXY_TIMEOUT_MS } = await import('../functions/_lib/proxy.js');
  assert.equal(SCOUT_PROXY_TIMEOUT_MS, 65000);
});

// #823: 창구 계약 변환 — 한글 후보가 영문 type·내용 해시 key가 되고 이름은 label로 간다.
test('#823 변환은 한글 후보를 영문 계약 모양으로 바꾼다(칸·허용 글자·길이)', () => {
  const candidates = [
    { key: '가수:ILLIT', type: '가수', label: 'ILLIT' },
    { key: '가수:뉴진스', type: '가수', label: '뉴진스' },
    { key: '노래:Super Shy', type: '노래', label: 'Super Shy' },
    { key: '무대:인기가요 240524', type: '무대', label: '인기가요 240524' }
  ];
  const { wire, byWireKey } = toB14TagCandidates(candidates);
  assert.equal(wire.length, 4);
  assert.deepEqual(wire.map(w => w.type), ['singer', 'singer', 'song', 'stage']);
  assert.deepEqual(wire.map(w => w.label), ['ILLIT', '뉴진스', 'Super Shy', '인기가요 240524']);
  for (const w of wire) {
    assert.deepEqual(Object.keys(w).sort(), ['key', 'label', 'type']);
    assert.match(w.key, /^[A-Za-z0-9][A-Za-z0-9._:/@+\-]*$/);
    assert.match(w.key, /^(singer|song|stage):h[0-9a-f]{10}$/);
    assert.ok(w.key.length <= 96);
    assert.ok(w.label.length >= 1 && w.label.length <= 200);
  }
  // key는 원래 후보 내용의 SHA-256 앞 10자리로 정한다(시험에서 따로 계산한 값과 대조).
  candidates.forEach((candidate, i) => {
    const expected = wire[i].type + ':h' + createHash('sha256').update(candidate.key).digest('hex').slice(0, 10);
    assert.equal(wire[i].key, expected);
    assert.equal(b14WireKey(wire[i].type, candidate.key), expected);
  });
  assert.equal(new Set(wire.map(w => w.key)).size, wire.length, '보낸 key는 후보 안에서 중복이 없다');
  assert.equal(byWireKey.get(wire[0].key), '가수:ILLIT');
  assert.equal(byWireKey.get(wire[3].key), '무대:인기가요 240524');
  assert.deepEqual(validateB14TagCandidates(wire), []);
  const longLabel = toB14TagCandidates([{ key: '노래:긴제목', type: '노래', label: '가'.repeat(250) }]).wire;
  assert.equal(longLabel[0].label.length, 200);
  assert.deepEqual(validateB14TagCandidates(longLabel), []);
});

// #823: 같은 후보는 누가 어떤 순서로 보내도 같은 key고, 다른 후보는 다른 key다. 겹치면 뒤를 버린다.
test('#823 같은 후보는 순서가 달라도 같은 key고 다른 후보는 다른 key다(겹치면 뒤를 버린다)', () => {
  const a = { key: '가수:ILLIT', type: '가수', label: 'ILLIT' };
  const b = { key: '가수:뉴진스', type: '가수', label: '뉴진스' };
  const c = { key: '노래:Super Shy', type: '노래', label: 'Super Shy' };
  const first = toB14TagCandidates([a, b, c]).wire;
  const second = toB14TagCandidates([c, a, b]).wire;
  const keyOf = (wire, label) => wire.find(w => w.label === label)?.key;
  assert.equal(keyOf(first, 'ILLIT'), keyOf(second, 'ILLIT'), '순서가 달라도 같은 가수는 같은 key');
  assert.equal(keyOf(first, '뉴진스'), keyOf(second, '뉴진스'));
  assert.equal(keyOf(first, 'Super Shy'), keyOf(second, 'Super Shy'));
  assert.equal(new Set(first.map(w => w.key)).size, 3, '후보마다 key가 다르다');
  assert.notEqual(keyOf(first, 'ILLIT'), keyOf(first, '뉴진스'));
  assert.deepEqual(validateB14TagCandidates(second), []);
  const duplicated = toB14TagCandidates([a, a, b]).wire;
  assert.equal(duplicated.length, 2, '해시 key가 겹치면 뒤의 것을 버린다');
  assert.equal(new Set(duplicated.map(w => w.key)).size, duplicated.length);
  assert.deepEqual(validateB14TagCandidates(duplicated), []);
});

// #823: 계약 가짜 창구 — 변환된 요청은 통과하고 옛 한글 모양은 422다. 되돌림까지 확인한다(변환을 빼면 실패).
// #823: 되돌림 — 대응표에 없는 key는 버리고, 아는 key만 원래 태그가 된다.
// #823: 저장된 답 재사용 — 지금 후보에 없는 key(다른 사람 후보의 key)가 오면 그대로 버린다.
// #823: 실패 기록 — 상태 코드·창구 오류 코드·칸 이름만 남고 제목·키는 들어가지 않는다.
// #2369 1단계: 가짜 창구 답을 영상별 자동 태그 저장 모양({key,type,label})으로만 남긴다.
test('#2369 창구 답은 해시 key 모양으로만 저장되고 계약 밖은 버려진다', async () => {
  const candidates = [
    { key: '가수:ILLIT', type: '가수', label: 'ILLIT' },
    { key: '노래:Magnetic', type: '노래', label: 'Magnetic' }
  ];
  const { wire } = toB14TagCandidates(candidates);
  const fake = createFakeScoutDraftFetch({ mode: 'b14' });
  const res = await fake('https://draft.example/', { body: JSON.stringify({ tag_candidates: wire }) });
  assert.equal(res.ok, true, '해시 key 후보는 계약 검사를 통과한다');
  const data = await res.json();
  const stored = sanitizeVideoAutoTags(data.tags.map(key => wire.find(w => w.key === key)));
  assert.deepEqual(stored, wire.slice(0, 2).map(w => ({ key: w.key, type: w.type, label: w.label })));
  for (const item of stored) assert.match(item.key, /^(singer|song|stage):h[0-9a-f]{10}$/);
  const mixed = sanitizeVideoAutoTags([
    wire[0],
    { key: '노래:Super Shy', type: '노래', label: 'Super Shy' },
    { key: wire[1].key, type: 'singer', label: '타입이 어긋남' },
    { ...wire[1], extra: '칸' },
    wire[0],
    { key: wire[1].key, type: wire[1].type, label: '가'.repeat(201) }
  ]);
  assert.deepEqual(mixed, [wire[0]], '한글 key·타입 불일치·추가 칸·중복·긴 label은 버려진다');
  assert.equal(VIDEO_AUTO_TAG_RETRY_MS, 60000, '실패 뒤 재시도는 1분 뒤다');
});

// #2369 (가): 밤 일괄 처리 — 가짜 저장소와 가짜 창구로 흐름만 확인한다(운영 DB·실제 창구 없음).
function fakeAutoTagRepo(seed = []) {
  const version = SCOUT_CATALOG_VERSION;
  const rows = new Map(seed.map((row) => [row.videoId, {
    tags: [], status: 'pending', attempts: 0, catalogVersion: version, nextAttemptAt: null,
    checkedAt: null, updatedAt: null, ...row
  }]));
  return {
    rows,
    async ensurePending(videoId, { catalogVersion = version, now = new Date() } = {}) {
      let row = rows.get(videoId);
      if (!row) {
        row = { videoId, tags: [], status: 'pending', attempts: 0, catalogVersion, nextAttemptAt: null, checkedAt: null, updatedAt: now.toISOString() };
        rows.set(videoId, row);
        return { ...row };
      }
      if (row.catalogVersion !== catalogVersion) {
        row = { ...row, status: 'pending', tags: [], attempts: 0, catalogVersion, nextAttemptAt: null, updatedAt: now.toISOString() };
        rows.set(videoId, row);
      }
      return { ...row };
    },
    async listDue({ now = new Date(), limit = 1, catalogVersion = version } = {}) {
      const at = new Date(now).getTime();
      return [...rows.values()]
        .filter((row) => row.catalogVersion !== catalogVersion
          || row.status === 'pending'
          || (row.status === 'unavailable' && row.attempts <= 3 && row.nextAttemptAt && new Date(row.nextAttemptAt).getTime() <= at))
        .slice(0, limit)
        .map((row) => ({ ...row }));
    },
    async saveResult({ videoId, tags, catalogVersion = version, now = new Date() } = {}) {
      const row = { ...(rows.get(videoId) || {}), videoId, tags, status: 'done', catalogVersion, nextAttemptAt: null, checkedAt: now.toISOString(), updatedAt: now.toISOString() };
      rows.set(videoId, row);
      return { ...row };
    },
    async recordFailure({ videoId, catalogVersion = version, now = new Date(), retryAfterMs = VIDEO_AUTO_TAG_RETRY_MS } = {}) {
      const prev = rows.get(videoId) || { attempts: 0 };
      const row = {
        ...prev, videoId, status: 'unavailable', attempts: (prev.attempts || 0) + 1, catalogVersion,
        nextAttemptAt: new Date(new Date(now).getTime() + retryAfterMs).toISOString(), updatedAt: new Date(now).toISOString()
      };
      rows.set(videoId, row);
      return { ...row };
    }
  };
}

test('#2369 밤 배치: 스위치가 꺼져 있으면 묻지 않고 attempts가 넘으면 다시 묻지 않는다', async () => {
  const past = new Date('2026-12-09T00:00:00.000Z').toISOString();
  const repo = fakeAutoTagRepo([
    { videoId: 'vidOld00001', status: 'unavailable', attempts: 4, nextAttemptAt: past }
  ]);
  let asks = 0;
  const fetchImpl = async () => { asks += 1; throw new Error('불러서는 안 된다'); };
  const youtubeVideos = async () => { asks += 1; throw new Error('불러서는 안 된다'); };
  const off = await runVideoAutoTagsBatch({
    enabled: false, videoIds: ['vidOld00001'], repo,
    draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl, youtubeVideos
  });
  assert.equal(off.disabled, true);
  assert.equal(asks, 0, '스위치가 꺼져 있으면 아무것도 묻지 않는다');
  const on = await runVideoAutoTagsBatch({
    enabled: true, videoIds: ['vidOld00001'], repo,
    draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl, youtubeVideos,
    now: () => new Date('2026-12-09T02:30:00.000Z')
  });
  assert.equal(on.asked, 0, 'attempts가 3을 넘은 행은 다시 묻지 않는다');
  assert.equal(asks, 0);
});

// #2369 (가): 가짜 창구로 계속 실패시켜도 네 번째 실패 뒤에는 다섯 번째로 묻지 않는다.
// #2369 PR1: 자동 태그 읽기 API — 로그인·11자 id·done 행만·빈 표는 빈 목록·제한 10초 10회.
test('#2369 자동 태그 읽기는 done 행만 돌려주고 형식이 아닌 id는 버린다', async () => {
  const wire = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const repo = {
    async getMany(ids) {
      const out = new Map();
      if (ids.includes('vidA0000001')) out.set('vidA0000001', { status: 'done', tags: [wire, { key: '노래:Super Shy', type: '노래', label: 'Super Shy' }] });
      if (ids.includes('vidB0000002')) out.set('vidB0000002', { status: 'pending', tags: [wire] });
      return out;
    }
  };
  const h = createVideoAutoTagsReadHandler({ authenticate: auth, productId: 'lovetree', repo });
  const r = await h({
    path: '/api/video-auto-tags', method: 'POST',
    body: JSON.stringify({ video_ids: ['vidA0000001', 'vidB0000002', '짧음', 'vidA0000001', 42, 'vidA0000001x'] })
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { tags: { vidA0000001: [wire] } }, 'pending 행과 계약 밖 id는 없다');
  const empty = await createVideoAutoTagsReadHandler({ authenticate: auth, productId: 'lovetree', repo: null })({
    path: '/api/video-auto-tags', method: 'POST', body: JSON.stringify({ video_ids: ['vidA0000001'] })
  });
  assert.deepEqual(empty.body, { tags: {} }, '저장소가 없으면 빈 목록이고 오류가 아니다');
  assert.deepEqual(validVideoIds(['vidA0000001', 'a'.repeat(11), 'vidA0000001']), ['vidA0000001', 'a'.repeat(11)]);
  assert.equal(validVideoIds(Array.from({ length: 60 }, (_, i) => 'v' + String(i).padStart(10, '0'))).length, 50, '50개에서 자른다');
  assert.deepEqual(REQUEST_RATE_LIMITS.videoAutoTagsRead.account, [
    { limit: 10, windowMs: 10_000 }, { limit: 30, windowMs: 60_000 }
  ]);
});

test('#2369 자동 태그 읽기 제한: 10초에 10회를 넘으면 429다', async () => {
  const rateLimiter = createRateLimiter({ now: () => 1700000000000 });
  const h = createVideoAutoTagsReadHandler({ authenticate: auth, productId: 'lovetree', repo: null, rateLimiter });
  const call = () => h({ path: '/api/video-auto-tags', method: 'POST', body: JSON.stringify({ video_ids: [] }) });
  for (let i = 0; i < 10; i += 1) assert.equal((await call()).status, 200);
  const limited = await call();
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, 'rate_limited');
  assert.ok(Number(limited.headers['retry-after']) >= 1);
});

// #2369 PR1: 공개 투영 — 자동 태그는 세 칸만 붙고 회원 정보·내부 id는 새지 않는다.
test('#2369 공개 투영은 자동 태그만 붙이고 회원 정보는 내지 않는다', async () => {
  const wire = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const secret = {
    id: 'm1', parentId: null, title: '공개 순간', url: 'https://youtu.be/vidA0000001',
    keywords: ['가수:ILLIT'], subjectId: 'secret-subject-1', email: 'secret@example.test',
    scoutDraft: { editedFields: ['tags'], draftStatus: 'partial' }
  };
  const out = projectPublicMoment(secret, new Set(['m1']), [
    wire,
    { key: 'song:h0000000000', type: 'song', label: '가짜', extra: '버려짐' },
    { key: '노래:Super Shy', type: '노래', label: 'Super Shy' }
  ]);
  assert.deepEqual(out.autoTags, [wire]);
  assert.deepEqual(Object.keys(out.autoTags[0]).sort(), ['key', 'label', 'type']);
  assert.ok(Object.keys(out).every((key) => PUBLIC_MOMENT_FIELDS.includes(key)), '허용 칸만 나간다: ' + Object.keys(out).join(','));
  const serialized = JSON.stringify(out);
  assert.ok(!serialized.includes('secret-subject'), '회원 id가 없다');
  assert.ok(!serialized.includes('example.test'), '이메일이 없다');
  assert.ok(!serialized.includes('editedFields'), '초안 기록이 없다');
  assert.ok(!('autoTags' in projectPublicMoment(secret, new Set(['m1']))), '자동 태그를 넘기지 않으면 칸이 없다');

  const repo = {
    async getMany() {
      return new Map([
        ['vidA0000001', { status: 'done', tags: [wire] }],
        ['vidB0000002', { status: 'unavailable', tags: [wire] }]
      ]);
    }
  };
  const tree = {
    id: 't1', subject: '시험 트리', moments: [
      secret,
      { ...secret, id: 'm2', url: 'https://youtu.be/vidB0000002', keywords: [] }
    ]
  };
  const autoTags = await loadAutoTagsForMoments(repo, tree.moments);
  const projected = projectPublicTree(tree, null, autoTags);
  assert.deepEqual(projected.moments[0].autoTags, [wire]);
  assert.equal('autoTags' in projected.moments[1], false, '끝나지 않은 행은 붙지 않는다');
  assert.deepEqual(cleanPublicAutoTags([{ ...wire, subjectId: 'x' }]), [], '추가 칸이 있는 항목은 버려진다');
});

// #2369 PR2: 화면 가져오기 — 세션 캐시, 실패는 빈 목록, 잘못된 모양은 버린다.
test('#2369 화면 가져오기는 세션 캐시를 쓰고 실패하면 빈 목록이다', async () => {
  clearVideoAutoTagsCache();
  const wire = { key: b14WireKey('song', '노래:Magnetic'), type: 'song', label: 'Magnetic' };
  let calls = 0;
  const fakeFetch = async (url, init) => {
    calls += 1;
    assert.equal(url, '/api/video-auto-tags');
    assert.deepEqual(JSON.parse(init.body), { video_ids: ['vidA0000001', 'vidB0000002'] });
    return { ok: true, async json() { return { tags: { vidA0000001: [wire, { key: 'bad', type: 'song', label: '나쁨' }] } }; } };
  };
  const first = await fetchVideoAutoTags(['vidA0000001', 'vidB0000002', '짧음'], fakeFetch);
  assert.equal(calls, 1, '없는 영상만 한 번에 묻는다');
  assert.deepEqual(first.get('vidA0000001'), [wire]);
  assert.deepEqual(first.get('vidB0000002'), []);
  assert.deepEqual(cachedVideoAutoTags('vidA0000001'), [wire]);
  await fetchVideoAutoTags(['vidA0000001'], fakeFetch);
  assert.equal(calls, 1, '세션 안에서 다시 묻지 않는다');
  const failed = await fetchVideoAutoTags(['vidC0000003'], async () => ({ ok: false, status: 503, async json() { return {}; } }));
  assert.deepEqual(failed.get('vidC0000003'), [], '실패하면 빈 목록(자동 칩 없음)이다');
  assert.deepEqual(cleanAutoTags([wire, { ...wire, extra: 1 }]), [wire]);
  clearVideoAutoTagsCache();
});

// #2369 후속: 노래 태그가 같은 노래 묶음 자격을 얻는 조건 — 제목(정규화 뒤)에 곡명이 들어 있을 때만,
// 장르·일반 단어(POP·K-POP·MV·Live)는 제목에 있어도 묶지 않고, 'POP!'처럼 표기까지 제목에 있는 곡명은 살린다.
// 저장된 태그는 바꾸지 않는다(읽는 쪽에서 거른다).
test('#2369 노래 태그는 제목에 들어 있을 때만 같은 노래 묶음 자격이 된다', () => {
  assert.equal(songTagGroupable('Super Shy', 'NewJeans Super Shy Official MV'), true, '제목에 곡명이 그대로 있다');
  assert.equal(songTagGroupable('super shy.', '뉴진스 SUPER SHY 무대'), true, '표기 차이(대문자·마침표)는 정규화로 같다');
  assert.equal(songTagGroupable('Magnetic', 'ILLIT 무대 모음'), false, '제목에 없는 곡명은 묶지 않는다');
  assert.equal(songTagGroupable('POP', 'K-POP 댄스 메들리 POP'), false, '장르 단어 POP은 제목에 있어도 묶지 않는다');
  assert.equal(songTagGroupable('K-POP', 'K-POP 무대'), false, '장르 단어 K-POP은 묶지 않는다');
  assert.equal(songTagGroupable('MV', 'Super Shy MV'), false, '영상 표시 MV는 묶지 않는다');
  assert.equal(songTagGroupable('Live', '콘서트 Live 실황'), false, '일반 단어 Live는 묶지 않는다');
  assert.equal(songTagGroupable('Official', 'Official Video'), false, '일반 단어 Official은 묶지 않는다');
  assert.equal(songTagGroupable('POP!', '방탄소년단 POP! 무대'), true, 'POP!은 제목 표기까지 같으면 실제 곡명으로 산다');
  assert.equal(songTagGroupable('POP!', 'POP 메들리'), false, 'POP!은 제목에 POP!으로 없으면 묶지 않는다');
  assert.equal(songTagGroupable('Sup', 'Super Shy 무대'), false, '낱말 일부만 제목에 있어도 묶지 않는다');
  assert.equal(songTagGroupable('슈퍼', '슈퍼샤이 무대'), false, '한글 낱말 일부만 있어도 묶지 않는다');
  assert.equal(songTagGroupable('Super Shy', ''), false, '영상 제목이 없으면 자격을 판단할 수 없어 묶지 않는다');
  assert.equal(songTagGroupable('', 'Super Shy 무대'), false, '빈 곡명은 묶지 않는다');
});

test('#2369 묶음 걸름은 노래만 제목으로 거르고 가수·무대 태그는 그대로 둔다', () => {
  const singer = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const song = { key: b14WireKey('song', '노래:Magnetic'), type: 'song', label: 'Magnetic' };
  const pop = { key: b14WireKey('song', '노래:POP'), type: 'song', label: 'POP' };
  const stage = { key: b14WireKey('stage', '무대:인기가요'), type: 'stage', label: '인기가요' };
  assert.deepEqual(
    groupableAutoTags([singer, song, pop, stage], 'ILLIT Magnetic 인기가요 무대'),
    [singer, song, stage],
    '제목에 있는 Magnetic은 살고 장르 단어 POP은 빠진다'
  );
  assert.deepEqual(groupableAutoTags([singer, song], ''), [singer], '제목이 없어도 가수는 남고 노래는 빠진다');
  assert.deepEqual(groupableAutoTags(null, 'Magnetic'), [], '목록이 없으면 빈 목록이다');
});

test('#2369 공개 읽기는 자격 없는 노래 태그를 거르고 저장값은 그대로 둔다', async () => {
  const singer = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const pop = { key: b14WireKey('song', '노래:POP'), type: 'song', label: 'POP' };
  const song = { key: b14WireKey('song', '노래:Magnetic'), type: 'song', label: 'Magnetic' };
  const stored = [singer, pop, song];
  const repo = {
    async getMany() {
      return new Map([
        ['vidA0000001', { status: 'done', tags: stored }]
      ]);
    }
  };
  const moments = [{
    id: 'm1', url: 'https://youtu.be/vidA0000001', title: '내가 고친 제목',
    mediaMetadata: { title: 'ILLIT Magnetic K-POP 무대' }
  }];
  const autoTags = await loadAutoTagsForMoments(repo, moments);
  assert.deepEqual(autoTags.get('vidA0000001'), [singer, song], '영상 제목으로 거르면 POP만 빠진다');
  assert.deepEqual(stored, [singer, pop, song], '저장된 자동 태그는 바뀌지 않는다');
});

// ---- 채널이 빈 요청은 서버가 넘겨받은 공용 클라이언트로 채운다(없으면 빈 문자열 그대로) ----

// ---- #823: 후보 보강 — tooLong 유령 후보 제외와 사이트 전체 가수·노래 후보 ----

test('#823: 너무 긴 제목 제안은 raw가 없어 후보에 넣지 않는다', () => {
  const longTitle = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허';
  const list = scoutTagCandidateList({ title: longTitle, channel: '', knownTags: [] });
  assert.ok(list.every((c) => typeof c.key === 'string' && c.key.length > 0), '빈 key 후보가 없어야 한다');
  assert.equal(list.length, 0);
});

test('#823: 사이트 태그는 제목·채널에 이름이 든 가수·노래만 후보가 된다', () => {
  const rows = [
    { key: '가수:ILLIT', type: '가수', label: 'ILLIT' },
    { key: '노래:마그네틱', type: '노래', label: '마그네틱' },
    { key: '가수:다른가수', type: '가수', label: '다른가수' },
    { key: '무대:뮤직뱅크', type: '무대', label: '뮤직뱅크' },
    { key: '가수:ILLIT', type: 'singer', label: 'illit' },
  ];
  const out = siteTagCandidatesFromRows(rows, 'ILLIT 마그네틱 뮤직비디오', '');
  assert.deepEqual(out.map((c) => c.key), ['가수:ILLIT', '노래:마그네틱']);
  const own = [{ key: '가수:ILLIT', type: '가수', label: 'ILLIT' }];
  assert.deepEqual(siteTagCandidatesFromRows(rows, 'ILLIT 마그네틱', '', own).map((c) => c.key), ['노래:마그네틱']);
});

// ---- #2450: 제목의 대문자 일반 단어는 근거 없이 가수 후보로 단정하지 않는다 ----

test('#2450 일반 영어 단어는 빼고 근거 있는 실제 가수는 후보에 남긴다', () => {
  for (const word of ['SONOROUS', 'JELLO']) {
    const out = scoutTagCandidateList({ title: word + ' #shorts', channel: '영상 모음', knownTags: [] });
    assert.equal(out.some((c) => c.type === '가수' && c.label === word), false, word);
  }
  const cases = [
    { title: 'BTS - Dynamite', artist: 'BTS' },
    { title: 'IVE - LOVE DIVE', artist: 'IVE' },
    { title: 'ILLIT - Magnetic', artist: 'ILLIT' },
    { title: 'aespa - Drama', artist: 'aespa', knownTags: ['가수:aespa'] },
    { title: 'BTS (방탄소년단) FIRE Official MV', artist: 'BTS' },
  ];
  for (const { title, artist, knownTags = [] } of cases) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags });
    assert.ok(out.some((c) => c.type === '가수' && c.label === artist), title + ': ' + JSON.stringify(out));
  }
});

test('#2450 괄호 설명은 가수 근거가 아니고 실제 병기만 근거다', () => {
  for (const [title, word] of [
    ['SONOROUS (모음) #shorts', 'SONOROUS'],
    ['JELLO (커버)', 'JELLO'],
    ['SONOROUS (직캠)', 'SONOROUS'],
    ['JELLO (라이브)', 'JELLO'],
    ['SONOROUS (교차편집)', 'SONOROUS'],
  ]) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags: [] });
    assert.equal(out.some((c) => c.type === '가수' && c.label === word), false, title + ': ' + JSON.stringify(out));
  }
  for (const [title, artist] of [
    ['BTS (방탄소년단) FIRE Official MV', 'BTS'],
    ['방탄소년단(BTS) FIRE Official MV', 'BTS'],
    ['아이유 (IU) 좋은날', 'IU'],
    ['IU (아이유) 좋은날', 'IU'],
    ['뉴진스 (NewJeans) How Sweet', 'NewJeans'],
  ]) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags: [] });
    assert.ok(out.some((c) => c.type === '가수' && c.label === artist), title + ': ' + JSON.stringify(out));
  }
});

test('#2958 자동 태그 후보: 제목에 없는 채널 이름(RARP)은 가수 후보로 삼지 않는다', () => {
  const title = "261128 에스파 카리나 'Santa Baby' 직캠";
  const out = scoutTagCandidateList({ title, channel: 'RARP', knownTags: [] });
  assert.equal(out.some((c) => c.type === '가수' && c.label === 'RARP'), false, '업로더 채널 이름 RARP를 가수로 권하지 않는다: ' + JSON.stringify(out));
  assert.ok(out.some((c) => c.type === '노래' && c.label === 'Santa Baby'), '제목의 곡명 후보는 남는다: ' + JSON.stringify(out));
  // 이미 쓰던 가수 꼬리표가 채널 이름과 맞으면 재사용 후보로는 찾는다.
  const reused = scoutTagCandidateList({ title: '무대 직캠', channel: 'ILLIT', knownTags: ['가수:ILLIT'] });
  assert.ok(reused.some((c) => c.type === '가수' && c.label === 'ILLIT'), JSON.stringify(reused));
});

// ---- #2450 쇼츠: 해시태그 곡명에서 노래 후보를 뽑고 일반 해시태그는 곡으로 치지 않는다 ----

test('#2450 쇼츠 해시태그 곡명이 노래 후보가 되고 가수·일반 해시태그는 곡이 아니다', () => {
  const pick = (title, knownTags = []) => scoutTagCandidateList({ title, channel: '', knownTags });
  const songsOf = (list) => list.filter((c) => c.type === '노래').map((c) => c.label);

  assert.deepEqual(songsOf(pick('#Supernova #aespa')), ['Supernova']);
  assert.deepEqual(songsOf(pick('카리나 직캠 #슈퍼노바')), ['슈퍼노바']);
  assert.deepEqual(songsOf(pick('#Supernova #shorts #직캠 #fancam #챌린지 #POP #Live')), ['Supernova']);
  assert.deepEqual(songsOf(pick('#ILLIT #Magnetic')), ['Magnetic'], '가수 해시태그는 곡이 아니다');
  assert.ok(!songsOf(pick('#aespa')).includes('aespa'), '가수 이름 해시태그는 곡으로 치지 않는다');
});

test('#2450 쇼츠 챌린지 꼬리말은 곡명에 섞이지 않고 곡이 없으면 만들지 않는다', () => {
  const songsOf = (list) => list.filter((c) => c.type === '노래').map((c) => c.label);
  const challenge = scoutTagCandidateList({ title: 'ILLIT 마그네틱 챌린지 #shorts', channel: '', knownTags: [] });
  assert.deepEqual(songsOf(challenge), ['마그네틱']);
  const noSong = scoutTagCandidateList({ title: '오늘의 카리나 #shorts', channel: '', knownTags: [] });
  assert.deepEqual(songsOf(noSong), [], '곡명이 없으면 노래 태그를 만들지 않는다');
});

test('#2450 AI의 새 가수 말은 자동 태그가 아니라 새 태그 제안으로만 남는다', () => {
  const out = sanitizeScoutDraft({ title: 'JELLO', tags: ['가수:JELLO'], new_tag_suggestions: ['JELLO'], emotions: [], status: 'ok' }, []);
  assert.deepEqual(out.tags, [], '후보 밖 가수 태그는 확정하지 않는다');
  assert.deepEqual(out.new_tag_suggestions, ['JELLO']);
});


test('보안 점검 2026-12-18: 스카우트 초안은 로그인 계정 기준 분당 10회로 제한한다', async () => {
  const limiter = createRateLimiter({ now: () => 1000 });
  let subject = 'user-1';
  let upstream = 0;
  const handler = createScoutDraftHandler({
    authenticate: async () => ({ productId: 'lovetree', subjectId: subject }),
    productId: 'lovetree', genericUrl: 'https://draft.example/', genericKey: 'k', userHashSecret: 'secret', rateLimiter: limiter,
    fetchImpl: async () => { upstream += 1; return { ok: true, status: 200, async text() { return JSON.stringify({ status: 'ok', text: JSON.stringify({ title: '제목', tags: [], new_tag_suggestions: [], emotions: [] }) }); } }; }
  });
  for (let i = 0; i < 10; i += 1) assert.equal((await handler(req(VIDEO))).status, 200);
  const blocked = await handler(req(VIDEO));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  assert.equal(upstream, 10, '한도가 넘은 요청은 창구를 부르지 않는다');
  subject = 'user-2';
  assert.equal((await handler(req(VIDEO))).status, 200, '다른 사람 한도와 섞이지 않는다');
});

// #2988: 서버 후보 생성(scout-draft)도 화면과 같은 규칙을 쓴다 — 제목 조각·방송 이름·일반 낱말 금지, 여러 낱말 가수는 통째로.
test('#2988 스카우트 후보는 제목 조각·일반 낱말을 빼고 잘 알려진 가수는 통째로 한 후보로 낸다', () => {
  const wrong = (list) => list.filter((c) => c.type === '가수' || c.type === '노래');
  for (const title of [
    '@MCOUNTDOWN_2026.9.17',
    'HOT 뮤직뱅크',
    'HOT 방송',
    '미국에서 망치를 든 이유 | FIM-LOG',
    'FIM-LOG',
    'BOOMPALA MUSIC GLOBAL',
    'MUSIC GLOBAL LOG HOT LIVE STAGE 방송'
  ]) {
    const out = wrong(scoutTagCandidateList({ title, channel: '', knownTags: [] }));
    assert.deepEqual(out, [], title + ': ' + JSON.stringify(out));
  }
  const stage = scoutTagCandidateList({ title: '@MCOUNTDOWN_2026.9.17', channel: '', knownTags: [] });
  assert.deepEqual(stage.map((c) => c.key), ['무대:엠카운트다운']);

  for (const [title, artist] of [
    ['LE SSERAFIM (르세라핌) \'EASY\' 직캠', 'LE SSERAFIM'],
    ['ILLIT (아일릿) \'Magnetic\'', 'ILLIT'],
    ['aespa (에스파) \'Supernova\'', 'aespa'],
    ['Stray Kids (스트레이 키즈) \'특\' M/V', 'Stray Kids']
  ]) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags: [] });
    const artists = out.filter((c) => c.type === '가수').map((c) => c.label);
    assert.deepEqual(artists, [artist], title + ': ' + JSON.stringify(out));
    assert.ok(!out.some((c) => c.type === '가수' && /^(LE|SSERAFIM|Stray|Kids)$/.test(c.label)), '가수 이름을 조각내지 않는다: ' + JSON.stringify(out));
  }
  // 사이트 태그에 잘못 들어간 일반 낱말도 후보로 다시 보내지 않는다.
  const site = siteTagCandidatesFromRows([
    { key: '가수:MUSIC', type: '가수', label: 'MUSIC' },
    { key: '가수:HOT', type: '가수', label: 'HOT' },
    { key: '노래:방송', type: '노래', label: '방송' },
    { key: '가수:ILLIT', type: '가수', label: 'ILLIT' }
  ], 'HOT MUSIC 방송 ILLIT', '');
  assert.deepEqual(site.map((c) => c.key), ['가수:ILLIT']);
  // 후보 규칙이 바뀌었으므로 기준판을 tags-5로 올려 기존 자동 태그 행을 다음 밤 배치에서 다시 만들게 한다.
  assert.equal(SCOUT_CATALOG_VERSION, 'tags-5');
  // #2988 다시 열림: 운영 오답 다섯·약한 오답(일반 무대 낱말·소문자 해시태그) → 가수·노래·무대 오답 0, 정상 예는 그대로.
  for (const title of [
    'BTS 작은 것들을 위한 시 (Boy With Luv) MV',
    "BTS World Tour 'Arirang' Tokyo Day 1",
    "BTS CONCERT '2.0 + NORMAL'",
    '스키즈 직캠 조회수 1등은? #shorts…현진',
    '[#최애직캠] Stray Kids FELIX…',
    '#straykids #shorts',
    'BTS 월드투어 투어 콘서트 무대 직캠'
  ]) {
    const list = scoutTagCandidateList({ title, channel: '', knownTags: [] });
    const bad = list.filter((c) => (c.type === '가수' && /^(Boy With Luv|straykids|투어|콘서트|무대|직캠)$/i.test(c.label))
      || (c.type === '노래' && /^(Arirang|2\.0 \+ NORMAL|shorts…현진|현진|최애직캠|FELIX)$/i.test(c.label))
      || (c.type === '무대' && /^(투어|월드투어|콘서트|무대|직캠)$/i.test(c.label)));
    assert.deepEqual(bad, [], title + ': ' + JSON.stringify(list));
  }
  assert.deepEqual(scoutTagCandidateList({ title: '#straykids #shorts', channel: '', knownTags: [] }).map((c) => c.key), ['가수:Stray Kids']);
  assert.deepEqual(scoutTagCandidateList({ title: 'BTS Dynamite Official MV', channel: '', knownTags: [] }).map((c) => c.key), ['가수:BTS', '노래:Dynamite']);
  assert.deepEqual(scoutTagCandidateList({ title: 'BTS KGMA', channel: '', knownTags: [] }).map((c) => c.key), ['가수:BTS', '무대:KGMA']);
  // #2988 남은 오답: 사람 이름은 노래로, 그룹 멤버는 가수로 후보에 넣지 않는다 — 기준판 tags-5로 밤 배치 재생성.
  for (const title of ['BLACKPINK LISA 4K 직캠', 'LISA Official MV', 'HARUNA Official MV', '하루나 (HARUNA) - ZAP', '[4K] 하루나 (HARUNA) 직캠']) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags: [] });
    assert.equal(out.some((c) => (c.type === '가수' || c.type === '노래') && /^(LISA|HARUNA)$/i.test(c.label)), false, title + ': ' + JSON.stringify(out));
  }
  assert.equal(SCOUT_CATALOG_VERSION, 'tags-5');
});
