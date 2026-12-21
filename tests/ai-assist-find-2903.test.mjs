// #2903 말로 찾기: 일반 검색을 먼저/함께 쓰고, 제목·채널이 요청 낱말과 안 맞는 결과(창구가 지어낸 엉뚱한 영상)는 버린다.
// 시간 상한(창구가 느려도 검색 결과로 빨리, 검색도 느리면 전체 상한 안에)과 10초 중간 안내 훅을 함께 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAssistJsonHandler, FIND_PATH, findQueryTokens, findRelevanceScore, isRelevantFindItem,
  mapSearchFindResults, buildFindSearchQuery, findHasSpecificClue, findClarifyExample,
  FIND_TOTAL_BUDGET_MS, FIND_SEARCH_BUDGET_MS, FIND_LANE_GRACE_MS,
  findItemKind, isShortFindItem, findPrefersLongStage, orderFindItemsForQuery, resolveFindItems
} from '../server/ai-assist-json.js';
import { findVideosBySpeech, FIND_SLOW_NOTICE_MS } from '../public/v41/ai-assist.mjs';

const PRODUCT = 'lovetree-4-0';
const SUBJECT = 'sub_find2903aa1';
const JSON_URL = 'https://assist.example.invalid/v1/chat';
const sleep = (ms) => new Promise((resolve) => { const timer = setTimeout(resolve, ms); timer.unref?.(); });

const SEARCH_IDS = Array.from({ length: 8 }, (_, i) => 'search0000' + (i + 1));
const SEARCH_ITEMS = SEARCH_IDS.map((id, i) => ({
  videoId: id,
  url: `https://www.youtube.com/watch?v=${id}`,
  title: `BTS 콘서트 직캠 ${i + 1} 4K Fancam | 방탄소년단 콘서트`,
  channelTitle: i % 2 ? 'K-PLANET' : 'FAN CAM',
  thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  durationSeconds: 200
}));

const OEMBED = {
  costa000001: { title: 'COSTA RICA IN 4K 60fps HDR (ULTRA HD)', authorName: 'Jacob + Katie Schwarz' },
  gangnam0001: { title: 'PSY - GANGNAM STYLE(강남스타일) M/V', authorName: 'officialpsy' },
  lanehit0001: { title: "BTS CONCERT '2.0 + NORMAL' 4K Fancam 직캠 | 방탄소년단 콘서트", authorName: 'K-PLANET' },
  lanehit0002: { title: "BTS 'Dynamite' Official MV", authorName: 'HYBE LABELS' },
  search00005: { title: 'BTS 콘서트 직캠 5', authorName: 'FAN CAM' }
};

function fakeOembed() {
  return { metadata: async (videoId) => { const meta = OEMBED[videoId]; if (!meta) throw new Error('not found'); return { ...meta, thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` }; } };
}

function laneResults() {
  return [
    // 제목·채널은 전혀 다른데 why 만 그럴듯한 엉뚱한 결과 둘 — 반드시 버려야 한다.
    { url: 'https://www.youtube.com/watch?v=costa000001', why: 'BTS 콘서트 공연 실황을 담은 직캠 영상입니다.' },
    { url: 'https://www.youtube.com/watch?v=gangnam0001', why: 'BTS 콘서트 현장의 뜨거운 반응이 담긴 직캠입니다.' },
    // 제목·채널이 요청 낱말과 맞는 결과 — 남긴다.
    { url: 'https://www.youtube.com/watch?v=lanehit0001', why: 'BTS 콘서트 직캠이에요' },
    // 'BTS' 한 낱말만 맞는 결과(strict) — 창구 결과에서는 버린다.
    { url: 'https://www.youtube.com/watch?v=lanehit0002', why: 'BTS 콘서트 직캠이에요' }
  ];
}

function makeWorld({
  lane = { results: laneResults(), partial: false, delayMs: 0 },
  search = { items: SEARCH_ITEMS, delayMs: 0 },
  findTimeoutMs = 200, findTotalBudgetMs, findSearchBudgetMs, findLaneGraceMs,
  logs = [], trees: treesOption = null
} = {}) {
  const state = { searches: [], payloads: [], laneAborted: false };
  const fetchImpl = async (url, init) => {
    const payload = JSON.parse(init?.body || '{}');
    state.payloads.push(payload);
    if (lane.delayMs) await sleep(lane.delayMs);
    if (init?.signal?.aborted) { const err = new Error('aborted'); err.name = 'AbortError'; throw err; }
    return {
      ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
      // #2880: 일반 창구 봉투(안쪽 답 text 는 JSON 문자열)로 답한다.
      text: async () => JSON.stringify({ status: 'ok', text: JSON.stringify({ ok: true, results: lane.results, partial: lane.partial === true }) })
    };
  };
  const youtubeClient = {
    searchVideos: async (q) => {
      state.searches.push(q);
      if (search.delayMs) await sleep(search.delayMs);
      if (search.throw) throw new Error('search failed');
      return search.items;
    }
  };
  const trees = treesOption || [{ id: 'jt-own', title: 'BTS', moments: [
    { id: 'fm1', title: '봄날 무대', keywords: ['노래:봄날'], date: '2019-06-01', createdOrder: 1, url: 'https://www.youtube.com/watch?v=exclude0001', mediaMetadata: { title: '봄날 직캠', channel: '직캠 채널' } }
  ] }];
  const handler = createAssistJsonHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: SUBJECT }), productId: PRODUCT,
    genericUrl: 'https://generic.example', genericKey: 'fixture', genericTimeoutMs: findTimeoutMs,
    findEnabled: true, userHashSecret: '비밀',
    fetchImpl, oembedClient: fakeOembed(), youtubeClient, loadTrees: async () => trees,
    log: (record) => logs.push(record),
    ...(findTotalBudgetMs !== undefined ? { findTotalBudgetMs } : {}),
    ...(findSearchBudgetMs !== undefined ? { findSearchBudgetMs } : {}),
    ...(findLaneGraceMs !== undefined ? { findLaneGraceMs } : {})
  });
  return { state, logs, ask: (body) => handler({ path: FIND_PATH, method: 'POST', body: JSON.stringify(body) }) };
}

test('#2903 낱말 맞춤 단위: why 는 근거로 세지 않고 제목·채널만 본다(별칭 포함)', () => {
  assert.deepEqual(findQueryTokens('BTS 콘서트 직캠'), ['bts', '콘서트', '직캠']);
  assert.deepEqual(findQueryTokens('2019 콘서트에서 부른 봄날 직캠'), ['2019', '콘서트', '봄날', '직캠'], '조사·수식하는 말을 떼어 낸다');
  assert.deepEqual(findQueryTokens('스트레이 키즈 무대 영상 찾아 줘'), ['스트레이', '키즈', '무대'], '부탁 말·영상은 맞춤 낱말에서 뺀다');

  const junk = { title: 'COSTA RICA IN 4K 60fps HDR (ULTRA HD)', channel: 'Jacob + Katie Schwarz', why: 'BTS 콘서트 공연 실황을 담은 직캠 영상입니다.' };
  const junk2 = { title: 'PSY - GANGNAM STYLE(강남스타일) M/V', channel: 'officialpsy', why: 'BTS 콘서트 현장의 뜨거운 반응이 담긴 직캠입니다.' };
  assert.equal(findRelevanceScore('BTS 콘서트 직캠', junk), 0, 'why 에 BTS 콘서트 직캠이 있어도 제목·채널이 안 맞으면 0');
  assert.equal(isRelevantFindItem('BTS 콘서트 직캠', junk), false);
  assert.equal(isRelevantFindItem('BTS 콘서트 직캠', junk2), false);

  const hit = { title: "BTS CONCERT '2.0 + NORMAL' 4K Fancam 직캠 | 방탄소년단 콘서트 WORLD TOUR", channel: 'K-PLANET' };
  assert.equal(findRelevanceScore('BTS 콘서트 직캠', hit), 3, 'BTS·콘서트·직캠 모두 맞음(콘서트↔CONCERT, 직캠↔Fancam)');
  assert.equal(isRelevantFindItem('BTS 콘서트 직캠', hit), true);
  const fancam = { title: '260516 - Mic Drop - BTS - STANFORD D1 - 4K 직캠 FANCAM', channel: 'powdrrrpuff' };
  assert.equal(isRelevantFindItem('BTS 콘서트 직캠', fancam), true, 'BTS·직캠 두 낱말이 맞으면 통과');

  const spring = { title: '[BTS - Spring Day] Comeback Stage | M COUNTDOWN 170223 EP.512', channel: 'Mnet K-POP' };
  assert.equal(isRelevantFindItem('BTS 봄날 무대 직캠', spring), true, '봄날↔Spring Day, 무대↔Stage 별칭으로 맞는다');
  assert.equal(isRelevantFindItem('BTS 봄날 무대 직캠', { title: 'COSTA RICA IN 4K', channel: 'Jacob + Katie Schwarz' }), false);

  // AI 창구 결과는 더 엄격하다: 낱말이 둘 이상이면 두 낱말 이상 맞아야 한다.
  const artistOnly = { title: "BTS 'Dynamite' Official MV", channel: 'HYBE LABELS' };
  assert.equal(isRelevantFindItem('BTS 콘서트 직캠', artistOnly), true, '일반 검색 결과는 한 낱말만 맞아도 통과');
  assert.equal(isRelevantFindItem('BTS 콘서트 직캠', artistOnly, { strict: true }), false, '창구 결과는 BTS 한 낱말만으로 통과하지 못한다');
  assert.equal(isRelevantFindItem('BTS 콘서트 직캠', hit, { strict: true }), true);
});

test('#2903 단위: 검색 결과 정리(제외·중복·안 맞는 것 버림)와 검색 문장 다듬기', () => {
  const mapped = mapSearchFindResults([
    ...SEARCH_ITEMS.slice(0, 3),
    SEARCH_ITEMS[0],
    { videoId: 'exclude0001', title: 'BTS 콘서트 직캠 이미 담음', channelTitle: 'FAN CAM' },
    { videoId: 'costa000001', title: 'COSTA RICA IN 4K 60fps HDR (ULTRA HD)', channelTitle: 'Jacob + Katie Schwarz' },
    { videoId: 'bad', title: 'BTS 콘서트 직캠', channelTitle: 'x' }
  ], { excludeVideoIds: ['exclude0001'], query: 'BTS 콘서트 직캠' });
  assert.deepEqual(mapped.items.map((item) => item.videoId), SEARCH_IDS.slice(0, 3));
  assert.equal(mapped.items[0].why, '', '일반 검색 결과에는 지어낸 이유를 붙이지 않는다');
  assert.equal(mapped.items[0].url, `https://www.youtube.com/watch?v=${SEARCH_IDS[0]}`);
  assert.equal(mapped.items[0].channel, 'FAN CAM');
  assert.equal(mapped.dropped, 4, '중복 1 + 이미 담음 1 + 안 맞는 것 1 + 잘못된 id 1');
  assert.equal(buildFindSearchQuery({ query: '스트레이 키즈 무대 영상 찾아 줘' }), '스트레이 키즈 무대');
  assert.equal(buildFindSearchQuery({ query: 'BTS 콘서트 직캠' }), 'BTS 콘서트 직캠');
  assert.equal(buildFindSearchQuery({ query: 'BTS 콘서트 직캠 좀 찾아 주세요!' }), 'BTS 콘서트 직캠');
  assert.equal(buildFindSearchQuery({ query: '', moment: { title: '봄날 무대' }, tree: { title: 'BTS' } }), '봄날 무대', '문장이 없으면 순간 제목을 검색한다');
});

test('#2903 말로 찾기: 일반 검색을 함께 쓰고 창구가 지어낸 엉뚱한 영상은 거른다', async () => {
  const w = makeWorld();
  const res = await w.ask({ query: 'BTS 콘서트 직캠', locale: 'ko' });
  assert.equal(res.status, 200);
  assert.deepEqual(w.state.searches, ['BTS 콘서트 직캠'], '같은 요청 낱말로 일반 검색을 함께 부른다');
  assert.ok(JSON.parse(w.state.payloads[0].messages[0].content).find, '일반 창구 본문에 find 자료를 싣는다');
  const ids = res.body.items.map((item) => item.videoId);
  assert.equal(ids.includes('costa000001'), false, '코스타리카 4K 영상은 안 낸다');
  assert.equal(ids.includes('gangnam0001'), false, '강남스타일 MV 는 안 낸다');
  assert.equal(ids.includes('lanehit0002'), false, 'BTS 한 낱말만 맞는 창구 결과도 뺀다');
  assert.equal(ids[0], 'lanehit0001', '맞는 창구 결과는 why 와 함께 맨 앞');
  assert.equal(res.body.items[0].why, 'BTS 콘서트 직캠이에요');
  assert.equal(res.body.items[0].title, "BTS CONCERT '2.0 + NORMAL' 4K Fancam 직캠 | 방탄소년단 콘서트", '제목·채널은 oEmbed 실제 값');
  assert.ok(ids.includes(SEARCH_IDS[0]), '일반 검색 결과가 함께 나온다');
  assert.equal(res.body.items.length, 8, '최대 8개');
  assert.ok(res.body.items.slice(1).every((item) => item.why === ''), '일반 검색 결과에는 why 가 없다');
  assert.equal(res.body.partial, false);
  assert.ok(res.body.dropped >= 2, '거른 개수를 센다');
  assert.equal(w.logs.length, 1);
  assert.equal(w.logs[0].result, 'ok');
  assert.equal(JSON.stringify(w.logs).includes('BTS 콘서트'), false, '검색어는 기록에 남기지 않는다');
});

test('#2903 말로 찾기: 창구가 30초 넘게 느려도 일반 검색 결과로 빠르게 답한다(시간 상한)', async () => {
  const w = makeWorld({
    lane: { results: laneResults(), partial: false, delayMs: 5_000 },
    search: { items: SEARCH_ITEMS, delayMs: 0 },
    findTimeoutMs: 300, findLaneGraceMs: 40, findSearchBudgetMs: 200, findTotalBudgetMs: 600
  });
  const t0 = Date.now();
  const res = await w.ask({ query: 'BTS 콘서트 직캠', locale: 'ko' });
  const elapsed = Date.now() - t0;
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 8);
  assert.ok(res.body.items.every((item) => SEARCH_IDS.includes(item.videoId)), '창구를 기다리지 않고 검색 결과로 답한다');
  assert.equal(res.body.partial, false);
  assert.ok(elapsed < 300, `창구 지연(${elapsed}ms)이 아니라 검색+짧은 여유 안에 답해야 한다`);
  assert.equal(FIND_LANE_GRACE_MS <= 2_000, true, '창구 여유 기본값은 2초 이하');
  assert.equal(FIND_TOTAL_BUDGET_MS <= 10_000, true, '전체 상한 기본값은 10초 안');
  assert.equal(FIND_SEARCH_BUDGET_MS <= FIND_TOTAL_BUDGET_MS, true);
});

test('#2903 말로 찾기: 검색도 창구도 느리면 전체 상한 안에 끝난다(무한 대기 없음)', async () => {
  const slow = makeWorld({
    lane: { results: laneResults(), partial: false, delayMs: 5_000 },
    search: { items: SEARCH_ITEMS, delayMs: 5_000 },
    findTimeoutMs: 400, findLaneGraceMs: 30, findSearchBudgetMs: 60, findTotalBudgetMs: 150
  });
  const t0 = Date.now();
  const res = await slow.ask({ query: 'BTS 콘서트 직캠', locale: 'ko' });
  const elapsed = Date.now() - t0;
  assert.equal(res.status, 503, '둘 다 답하지 못하면 예전처럼 찾을 수 없다고 알린다');
  assert.equal(res.body.error.code, 'find_unavailable');
  assert.ok(elapsed < 350, `전체 상한 안에 끝나야 한다(${elapsed}ms)`);

  // 검색은 느린데 창구가 먼저 맞는 답을 주면 창구 결과로 답한다.
  const laneFast = makeWorld({
    lane: { results: [{ url: 'https://www.youtube.com/watch?v=lanehit0001', why: 'BTS 콘서트 직캠이에요' }], partial: false, delayMs: 0 },
    search: { items: SEARCH_ITEMS, delayMs: 5_000 },
    findTimeoutMs: 400, findLaneGraceMs: 30, findSearchBudgetMs: 60, findTotalBudgetMs: 300
  });
  const res2 = await laneFast.ask({ query: 'BTS 콘서트 직캠', locale: 'ko' });
  assert.equal(res2.status, 200);
  assert.deepEqual(res2.body.items.map((item) => item.videoId), ['lanehit0001']);

  // 검색이 실패해도 창구가 답하면 창구 결과를 거른다.
  const laneOnly = makeWorld({
    lane: { results: laneResults(), partial: false, delayMs: 0 },
    search: { items: [], delayMs: 0, throw: true },
    findTimeoutMs: 200, findLaneGraceMs: 30, findSearchBudgetMs: 60, findTotalBudgetMs: 300
  });
  const res3 = await laneOnly.ask({ query: 'BTS 콘서트 직캠', locale: 'ko' });
  assert.equal(res3.status, 200);
  assert.deepEqual(res3.body.items.map((item) => item.videoId), ['lanehit0001'], '검색이 없어도 엉뚱한 창구 결과는 거른다');
});

test('#2923 말로 찾기: 검색이 searchBudget 을 넘겨 늦게 와도 전체 상한 안에 결과를 돌려준다(503 대신 검색 결과)', async () => {
  const w = makeWorld({
    lane: { results: [], partial: false, delayMs: 5_000 },
    search: { items: SEARCH_ITEMS, delayMs: 180 },
    findTimeoutMs: 400, findLaneGraceMs: 30, findSearchBudgetMs: 60, findTotalBudgetMs: 600
  });
  const t0 = Date.now();
  const res = await w.ask({ query: 'BTS 콘서트 직캠', locale: 'ko' });
  const elapsed = Date.now() - t0;
  assert.equal(res.status, 200, '일반 검색 결과가 있으면 503이 아니라 200으로 돌려준다');
  assert.equal(res.body.items.length, 8);
  assert.ok(res.body.items.every((item) => SEARCH_IDS.includes(item.videoId)));
  assert.ok(elapsed < 500, `검색 결과가 온 대로 답한다(${elapsed}ms)`);
});

test('#2923 말로 찾기: 창구가 빈·안 맞는 결과만 내고 검색이 늦어도, 검색을 끝까지 기다려 결과를 돌려준다', async () => {
  const w = makeWorld({
    lane: { results: [{ url: 'https://www.youtube.com/watch?v=costa000001', why: 'BTS 콘서트 직캠이에요' }], partial: false, delayMs: 0 },
    search: { items: SEARCH_ITEMS, delayMs: 180 },
    findTimeoutMs: 400, findLaneGraceMs: 30, findSearchBudgetMs: 60, findTotalBudgetMs: 600
  });
  const res = await w.ask({ query: 'BTS 콘서트 직캠', locale: 'ko' });
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 8, '0개로 끝나지 않고 일반 검색 결과를 돌려준다');
  assert.ok(res.body.items.every((item) => SEARCH_IDS.includes(item.videoId)));
  assert.equal(w.logs[0].result, 'ok');
});

test('#2903 말로 찾기 화면: 10초를 넘기면 onSlow 로 중간 안내를 한 번 부른다', async () => {
  assert.equal(FIND_SLOW_NOTICE_MS, 10_000);
  let slowCalls = 0;
  const delayedFetch = async () => { await new Promise((resolve) => setTimeout(resolve, 80)); return { ok: true, status: 200, json: async () => ({ items: [], partial: false }) }; };
  const answer = await findVideosBySpeech({ query: 'BTS 콘서트 직캠' }, { fetchImpl: delayedFetch, slowAfterMs: 20, onSlow: () => { slowCalls += 1; } });
  assert.equal(answer.ok, true);
  assert.equal(slowCalls, 1, '기다리는 동안 한 번만 안내한다');

  let fastCalls = 0;
  await findVideosBySpeech({ query: 'BTS 콘서트 직캠' }, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ items: [], partial: false }) }), slowAfterMs: 50, onSlow: () => { fastCalls += 1; } });
  await new Promise((resolve) => setTimeout(resolve, 70)); // 반드시 참조된 타이머로 기다린다(단독 실행·전체 실행 모두)
  assert.equal(fastCalls, 0, '빨리 끝나면 안내하지 않는다');
});

test('#2936 말로 찾기 단서 판정: 가수·곡 같은 단서가 없으면 모호한 요청으로 본다', () => {
  assert.equal(findHasSpecificClue('그때 그 무대'), false);
  assert.equal(findHasSpecificClue('그때 그 시절 노래 찾아 줘'), false);
  assert.equal(findHasSpecificClue('영상 찾아 줘'), false);
  assert.equal(findHasSpecificClue('콘서트 직캠'), false);
  assert.equal(findHasSpecificClue('BTS 봄날 콘서트 라이브 무대'), true, '가수·곡이 있다');
  assert.equal(findHasSpecificClue('스트레이 키즈 콘서트 직캠'), true, '가수 이름이 있다');
  assert.equal(findHasSpecificClue('하츠투하츠 직캠'), true);
  assert.equal(findHasSpecificClue('2019 콘서트에서 부른 봄날 직캠'), true);
  assert.deepEqual(findClarifyExample([{ id: 't1', title: '내 트리', moments: [{ id: 'm1', title: '무대', keywords: ['가수:에이'] }] }], 'ko'), { artist: '에이', example: '에이 콘서트 직캠' });
  assert.deepEqual(findClarifyExample([{ id: 't1', title: '하츠투하츠', moments: [] }], 'en'), { artist: '하츠투하츠', example: '하츠투하츠 concert fancam' });
});

test('#2936 말로 찾기 모호한 요청: 검색하지 않고 안내·예시 가수를 돌려준다', async () => {
  const w = makeWorld();
  const res = await w.ask({ query: '그때 그 무대', locale: 'ko', tree_id: 'jt-own' });
  assert.equal(res.status, 200);
  assert.equal(res.body.clarify, true);
  assert.equal(res.body.status, 'clarify');
  assert.deepEqual(res.body.items, []);
  assert.equal(res.body.example, 'BTS 콘서트 직캠', '내 트리 이름을 예시로 보여 준다');
  assert.equal(res.body.exampleArtist, 'BTS');
  assert.equal(w.state.payloads.length, 0, '창구를 부르지 않는다');
  assert.equal(w.state.searches.length, 0, '일반 검색도 부르지 않는다');
  assert.equal(w.logs[0].result, 'clarify');
  // 내 순간의 가수 태그를 먼저 예시로 보여 준다.
  const tagged = makeWorld({ trees: [{ id: 'jt-own', title: '내 트리', moments: [{ id: 'm1', title: '무대', keywords: ['가수:하츠투하츠'], date: '2026-01-01' }] }] });
  const res2 = await tagged.ask({ query: '그때 그 무대', locale: 'ko', tree_id: 'jt-own' });
  assert.equal(res2.body.clarify, true);
  assert.equal(res2.body.exampleArtist, '하츠투하츠');
  assert.equal(res2.body.example, '하츠투하츠 콘서트 직캠');
});

test('#2936 말로 찾기 결과가 요청 낱말과 거의 안 맞으면 결과 대신 안내한다', async () => {
  // 한 낱말(BTS)만 맞는 약한 검색 결과만 온 경우 → 결과를 보여 주지 않는다.
  const weakItems = SEARCH_ITEMS.map((item, i) => ({ ...item, title: 'BTS Dynamite Official MV ' + (i + 1), channelTitle: 'HYBE LABELS' }));
  const weak = makeWorld({ lane: { results: [], partial: false, delayMs: 0 }, search: { items: weakItems, delayMs: 0 } });
  const weakRes = await weak.ask({ query: 'BTS 봄날 콘서트 라이브 무대', locale: 'ko', tree_id: 'jt-own' });
  assert.equal(weakRes.status, 200);
  assert.equal(weakRes.body.clarify, true, '두 낱말 이상 맞는 결과가 없다');
  assert.deepEqual(weakRes.body.items, []);
  assert.equal(weakRes.body.example, 'BTS 콘서트 직캠');
  // 요청 낱말이 하나도 안 맞는 검색 결과만 온 경우(거르기에서 모두 빠짐) → 안내.
  const junkItems = SEARCH_ITEMS.map((item, i) => ({ ...item, title: '심수봉 - 그때가 그리워 ' + (i + 1), channelTitle: '옛 가요' }));
  const junk = makeWorld({ lane: { results: [], partial: false, delayMs: 0 }, search: { items: junkItems, delayMs: 0 } });
  const junkRes = await junk.ask({ query: 'BTS 봄날 콘서트 라이브 무대', locale: 'ko', tree_id: 'jt-own' });
  assert.equal(junkRes.body.clarify, true);
  assert.deepEqual(junkRes.body.items, []);
  // 명확한 요청은 지금처럼 결과를 돌려준다.
  const good = makeWorld();
  const goodRes = await good.ask({ query: 'BTS 봄날 콘서트 라이브 무대', locale: 'ko', tree_id: 'jt-own' });
  assert.equal(goodRes.status, 200);
  assert.notEqual(goodRes.body.clarify, true);
  assert.equal(goodRes.body.items.length, 8);
});

test('#2936 말로 찾기 클라이언트: clarify 답이면 결과 대신 안내 표시로 돌려준다', async () => {
  const answer = await findVideosBySpeech({ query: '그때 그 무대' }, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ status: 'clarify', clarify: true, items: [], partial: false, dropped: 0, example: 'BTS 콘서트 직캠' }) }) });
  assert.equal(answer.ok, true);
  assert.equal(answer.clarify, true);
  assert.equal(answer.example, 'BTS 콘서트 직캠');
  assert.deepEqual(answer.items, []);
});

// #2957 단위: 제목·채널·길이로 결과 종류(쇼츠·직캠·무대·클립)를 가르고, 검색 결과에 길이와 종류를 싣는다.
test('#2957 단위: 결과 카드의 짧은 표시(무대·직캠·쇼츠·클립)와 길이', async () => {
  assert.equal(findItemKind({ title: 'BTS 봄날 4K 직캠', channel: 'FAN CAM', durationSeconds: 210 }), 'fancam');
  assert.equal(findItemKind({ title: 'BTS 봄날 무대', channel: '음악방송', durationSeconds: 240 }), 'stage');
  assert.equal(findItemKind({ title: '봄날 티저', channel: '공식', durationSeconds: 42 }), 'shorts', '60초 이하는 쇼츠');
  assert.equal(findItemKind({ title: 'BTS 봄날 #Shorts', channel: '공식', durationSeconds: 300 }), 'shorts', '제목에 쇼츠 표시');
  assert.equal(findItemKind({ title: '봄날 짧은 영상', channel: '공식', durationSeconds: 120 }), 'clip', '3분 이하 짧은 클립');
  assert.equal(findItemKind({ title: 'BTS 봄날 공식 MV', channel: 'HYBE LABELS', durationSeconds: 280 }), '', '보통 영상은 표시 없음');
  assert.equal(findItemKind({ title: 'BTS 봄날 공식 영상', channel: 'HYBE LABELS', isShorts: true }), 'shorts', '/shorts/ 주소');
  // #2985: 'FOCUSED CAMERA'·'focus cam'·'fan cam'처럼 띄어 쓴 표기도 직캠이다.
  for (const title of ['FOCUSED CAMERA', 'BTS 봄날 직캠', 'BTS 봄날 Fancam', 'BTS focus cam 4K', 'BTS FAN CAM']) {
    assert.equal(findItemKind({ title, channel: 'Official', durationSeconds: 240 }), 'fancam', title);
  }
  assert.equal(isShortFindItem({ kind: 'shorts' }), true);
  assert.equal(isShortFindItem({ kind: 'clip' }), true);
  assert.equal(isShortFindItem({ kind: 'fancam', durationSeconds: 210 }), false);
  assert.equal(isShortFindItem({ kind: 'stage', durationSeconds: 240 }), false);
  assert.equal(findPrefersLongStage('BTS 콘서트 무대 직캠'), true);
  assert.equal(findPrefersLongStage('BTS Fancam'), true);
  assert.equal(findPrefersLongStage('BTS 봄날'), false);
  assert.equal(findPrefersLongStage('BTS 콘서트'), false, '콘서트만으로는 긴 영상을 찾는 요청이 아니다');
  assert.deepEqual(orderFindItemsForQuery([{ id: 's', kind: 'shorts' }, { id: 'f', kind: 'fancam' }, { id: 'c', kind: 'clip' }], '무대 직캠').map((x) => x.id), ['f', 's', 'c'], '긴 영상이 앞, 쇼츠·클립은 뒤(각 차례 유지)');
  assert.deepEqual(orderFindItemsForQuery([{ id: 's', kind: 'shorts' }, { id: 'f', kind: 'fancam' }], '봄날').map((x) => x.id), ['s', 'f'], '무대·직캠 요청이 아니면 차례 그대로');
  const mapped = mapSearchFindResults([
    { videoId: 'short000001', title: 'BTS 콘서트 #Shorts', channelTitle: 'FAN CAM', durationSeconds: 42 },
    { videoId: 'stage000001', title: 'BTS 콘서트 무대 직캠 4K', channelTitle: 'FAN CAM', durationSeconds: 240 }
  ], { query: 'BTS 콘서트 직캠' });
  assert.deepEqual(mapped.items.map((i) => [i.videoId, i.kind, i.durationSeconds]), [['short000001', 'shorts', 42], ['stage000001', 'fancam', 240]], '검색 결과에 길이(kind·durationSeconds)가 실린다');
  // 창구 결과(/shorts/ 주소)도 쇼츠로 표시한다.
  const { items } = await resolveFindItems([{ url: 'https://www.youtube.com/shorts/shortlane01', why: '' }], { oembedClient: { metadata: async () => ({ title: 'BTS 콘서트 현장', authorName: 'FAN CAM', thumbnailUrl: 'https://i.ytimg.com/vi/shortlane01/hqdefault.jpg' }) } });
  assert.deepEqual([items[0].kind, 'isShorts' in items[0]], ['shorts', false]);
});

// #2957 말로 찾기: 무대·직캠을 찾는 요청이면 쇼츠·짧은 클립을 뒤로 보내 앞 결과가 긴 무대·직캠이 되게 한다.
test('#2957 말로 찾기: 무대·직캠 요청이면 쇼츠·짧은 클립이 뒤로 온다', async () => {
  const items = [
    { videoId: 'short000001', url: 'https://www.youtube.com/watch?v=short000001', title: 'BTS 콘서트 #Shorts', channelTitle: 'FAN CAM', thumbnailUrl: 'https://i.ytimg.com/vi/short000001/hqdefault.jpg', durationSeconds: 42 },
    { videoId: 'clip0000001', url: 'https://www.youtube.com/watch?v=clip0000001', title: 'BTS 콘서트 비하인드 짧은 영상', channelTitle: '공식', thumbnailUrl: 'https://i.ytimg.com/vi/clip0000001/hqdefault.jpg', durationSeconds: 95 },
    { videoId: 'stage000001', url: 'https://www.youtube.com/watch?v=stage000001', title: 'BTS 콘서트 무대 직캠 4K', channelTitle: 'FAN CAM', thumbnailUrl: 'https://i.ytimg.com/vi/stage000001/hqdefault.jpg', durationSeconds: 240 }
  ];
  const world = () => makeWorld({ lane: { results: [], partial: false, delayMs: 0 }, search: { items, delayMs: 0 } });
  const stage = await world().ask({ query: 'BTS 콘서트 무대 직캠', locale: 'ko' });
  assert.equal(stage.status, 200);
  assert.deepEqual(stage.body.items.map((i) => i.videoId), ['stage000001', 'short000001', 'clip0000001'], '긴 무대·직캠이 맨 앞, 쇼츠·짧은 클립은 뒤');
  assert.deepEqual(stage.body.items.map((i) => [i.kind, i.durationSeconds]), [['fancam', 240], ['shorts', 42], ['clip', 95]], '카드가 쓸 종류와 길이가 함께 온다');
  const plain = await world().ask({ query: 'BTS 콘서트', locale: 'ko' });
  assert.deepEqual(plain.body.items.map((i) => i.videoId), ['short000001', 'clip0000001', 'stage000001'], '무대·직캠 요청이 아니면 차례를 바꾸지 않는다');
});

test('#2946 말로 찾기: 한글 가수·곡 이름과 줄임말은 모호하지 않고 바로 찾는다(ko·en)', async () => {
  for (const query of [
    '라이즈가 라이브로 부른 잔잔한 노래 무대 찾아줘',
    '뉴진스 하입보이 무대',
    '아이유 밤편지 라이브',
    '르세라핌 이브 프시케 무대',
    '하투 콘서트 직캠',
    '방탄 봄날',
    '세븐틴 손오공',
    'RIIZE Insomnia live stage'
  ]) assert.equal(findHasSpecificClue(query), true, query);
  for (const vague of ['좋은 노래', '신나는 노래 추천', '잔잔한 노래', '그때 그 무대', 'good song', 'nice relaxing music', 'some good songs']) {
    assert.equal(findHasSpecificClue(vague), false, vague);
  }
  assert.equal(findHasSpecificClue('콘서트 직캠'), false);

  const cases = [
    ['라이즈가 라이브로 부른 잔잔한 노래 무대 찾아줘', "RIIZE 'Insomnia' Live Stage", 'ko'],
    ['뉴진스 하입보이 무대', "NewJeans 'Hype Boy' Stage", 'ko'],
    ['아이유 밤편지 라이브', 'IU - Through the Night Live', 'ko'],
    ['하투 콘서트 직캠', 'Hearts2Hearts Concert Fancam', 'ko'],
    ['방탄 봄날', 'BTS Spring Day', 'ko'],
    ['세븐틴 손오공', 'SEVENTEEN Super', 'ko'],
    ['RIIZE Insomnia live stage', "RIIZE 'Insomnia' Live Stage", 'en']
  ];
  for (const [query, title, locale] of cases) {
    const items = SEARCH_ITEMS.slice(0, 3).map((item) => ({ ...item, title, channelTitle: 'K-POP' }));
    const w = makeWorld({ lane: { results: [], partial: false, delayMs: 0 }, search: { items, delayMs: 0 } });
    const res = await w.ask({ query, locale, tree_id: 'jt-own' });
    assert.equal(res.status, 200, query);
    assert.notEqual(res.body.clarify, true, query + ' 는 되묻지 않는다');
    assert.ok(res.body.items.length > 0, query + ' 결과를 돌려준다');
    assert.ok(w.state.searches.length === 1, query + ' 검색을 바로 부른다');
  }

  // 정말 막연한 요청은 ko·en 모두 지금처럼 되묻기 유지(검색·창구 호출 없음).
  for (const [query, locale] of [['좋은 노래', 'ko'], ['신나는 노래 추천', 'ko'], ['그때 그 무대', 'ko'], ['good song', 'en'], ['nice relaxing music', 'en']]) {
    const w = makeWorld();
    const res = await w.ask({ query, locale, tree_id: 'jt-own' });
    assert.equal(res.status, 200, query);
    assert.equal(res.body.clarify, true, query);
    assert.deepEqual(res.body.items, []);
    assert.equal(w.state.searches.length, 0, query + ': 검색하지 않는다');
    assert.equal(w.state.payloads.length, 0, query + ': 창구를 부르지 않는다');
  }

  // 가수 이름은 있으나 일반 낱말(라이브·무대)만 맞은 결과뿐이면 여전히 되묻는다.
  const genericItems = SEARCH_ITEMS.slice(0, 4).map((item) => ({ ...item, title: '라이브 무대 모음 ' + item.videoId, channelTitle: '음악 채널' }));
  const generic = makeWorld({ lane: { results: [], partial: false, delayMs: 0 }, search: { items: genericItems, delayMs: 0 } });
  const genericRes = await generic.ask({ query: '라이즈가 라이브로 부른 잔잔한 노래 무대 찾아줘', locale: 'ko', tree_id: 'jt-own' });
  assert.equal(genericRes.status, 200);
  assert.equal(genericRes.body.clarify, true);
  assert.deepEqual(genericRes.body.items, []);
});
