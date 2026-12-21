// #2368 2단계 '새 무대 찾기' 단위 시험 — 서버 제외 목록 합치기·브라우저가 보내는 이름·단추가 보일 조건.
// 진짜 B14(창구)는 부르지 않는다: 가짜 창구와 가짜 oEmbed만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssistJsonHandler, FIND_PATH, clientExcludeVideoIds, mergeExcludeVideoIds } from '../server/ai-assist-json.js';
import { createFakeFindOembedClient, FAKE_FIND_GOOD_IDS } from '../server/testing/fake-ai-assist.js';
import { findVideosBySpeech } from '../public/v41/ai-assist.mjs';
import { canFindNewStage, newStageExcludeVideoIds } from '../v41/new-stage-find.js';

const PRODUCT = 'lovetree-4-0';
const SUBJECT = 'sub_newstage2368aa1';
const JSON_URL = 'https://assist.example.invalid/v1/chat';

const findTrees = () => ([
  { id: 'jt-own', title: '내 트리', moments: [
    { id: 'fm1', title: '봄날 무대', keywords: ['노래:봄날'], date: '2019-06-01', createdOrder: 1, url: 'https://www.youtube.com/watch?v=ownedvideo1', mediaMetadata: { title: '봄날 직캠', channel: '직캠 채널' } },
    { id: 'fm2', title: '두 번째', keywords: [], date: '2020-01-01', createdOrder: 2, url: 'https://youtu.be/ownedvideo2', mediaMetadata: {} }
  ] }
]);

function findWorld({ trees = findTrees() } = {}) {
  // #2880: 일반 창구 하나뿐이다 — 가짜 창구는 봉투(text=JSON)로 답하고, 보낸 본문(messages[0].content)의 find 자료를 남긴다.
  const state = { payloads: [] };
  const fake = { state };
  const results = FAKE_FIND_GOOD_IDS.map((id, i) => ({
    url: `https://www.youtube.com/watch?v=${id}`,
    why: i === 6 ? '이미 담은 영상이에요' : '무대 직캠이에요'
  }));
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    state.payloads.push({ url: String(url), body, ...JSON.parse(body.messages[0].content) });
    return new Response(JSON.stringify({ status: 'ok', text: JSON.stringify({ ok: true, results, partial: false }), attempt_id: 41 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const handler = createAssistJsonHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: SUBJECT }), productId: PRODUCT,
    genericUrl: 'https://generic.example', genericKey: 'fixture', findEnabled: true, userHashSecret: '비밀',
    fetchImpl, oembedClient: createFakeFindOembedClient(), loadTrees: async () => trees, log: () => {}
  });
  return { fake, ask: (body) => handler({ path: FIND_PATH, method: 'POST', body: JSON.stringify(body) }) };
}

test('#2368 서버 찾기: 브라우저가 보낸 제외 영상(이 순간·1단계 카드)을 내가 담은 영상과 합쳐 창구에 보내고 결과에서도 뺀다', async () => {
  const w = findWorld();
  const res = await w.ask({
    moment_id: 'fm1',
    exclude_video_ids: ['stage000001', FAKE_FIND_GOOD_IDS[1], 'ownedvideo2', 'bad', 'stage000001', 'stage000002']
  });
  assert.equal(res.status, 200);
  const sent = w.fake.state.payloads[0];
  assert.deepEqual(sent.find.exclude_video_ids,
    ['stage000001', FAKE_FIND_GOOD_IDS[1], 'ownedvideo2', 'stage000002', 'ownedvideo1'],
    '브라우저 제외가 먼저, 이어 내가 담은 영상 — 중복과 잘못된 id는 빠진다');
  assert.equal(sent.find.context.moment.title, '봄날 무대', '순간 문맥은 서버가 내 문서에서 고른다');
  assert.equal(res.body.items.some((item) => item.videoId === FAKE_FIND_GOOD_IDS[1]), false, '제외한 영상은 결과에서도 빠진다');
  assert.equal(res.body.items.length, 4);
});

test('#2368 서버 찾기: 브라우저 제외가 없으면 예전처럼 내가 담은 영상만 보낸다', async () => {
  const w = findWorld();
  const res = await w.ask({ moment_id: 'fm1' });
  assert.equal(res.status, 200);
  assert.deepEqual(w.fake.state.payloads[0].find.exclude_video_ids, ['ownedvideo2', 'ownedvideo1']);
});

test('#2368 제외 목록 단위: 잘못된 id·중복을 버리고 50개에서 자른다', () => {
  const many = Array.from({ length: 60 }, (_, i) => 'vid' + String(i).padStart(8, '0'));
  assert.deepEqual(clientExcludeVideoIds(['  ownedvideo1 ', 'ownedvideo1', 'not-an-id', 7, null, 'short'], 50), ['ownedvideo1']);
  assert.equal(clientExcludeVideoIds(many).length, 50);
  assert.equal(clientExcludeVideoIds(many)[0], many[0]);
  assert.deepEqual(mergeExcludeVideoIds(['aaaa1111111', 'bbbb2222222'], ['bbbb2222222', 'cccc3333333']), ['aaaa1111111', 'bbbb2222222', 'cccc3333333']);
  assert.equal(mergeExcludeVideoIds(many, ['extra000001']).length, 50);
  assert.equal(mergeExcludeVideoIds(many, ['extra000001']).includes('extra000001'), false, '상한이 차면 뒤에 오는 것은 잘린다');
});

test('#2368 브라우저 찾기 호출: moment_id와 exclude_video_ids를 서버 이름 그대로 보내고, 없으면 싣지 않는다', async () => {
  const captured = [];
  const fetchImpl = async (url, init) => {
    captured.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ items: [], partial: false, dropped: 0 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  await findVideosBySpeech({ moment_id: 'fm1', exclude_video_ids: ['ownedvideo1', 'bad', 'stage000001', 'ownedvideo1'] }, { fetchImpl });
  assert.equal(captured[0].url, '/api/ai-assist/find');
  assert.deepEqual(captured[0].body, { query: '', locale: 'ko', moment_id: 'fm1', exclude_video_ids: ['ownedvideo1', 'stage000001'] });
  await findVideosBySpeech({ query: '봄날' }, { fetchImpl });
  assert.equal('exclude_video_ids' in captured[1].body, false, '뺄 영상이 없으면 칸 자체를 만들지 않는다');
  assert.equal('moment_id' in captured[1].body, false);
});

test('#2368 단추가 보일 조건: 로그인한 내 순간에만 보이고 손님·남의 순간(비공개·공개)·예시·트리 없음에는 숨긴다', () => {
  const mine = { id: 'fm1', source: 'mine', url: 'https://www.youtube.com/watch?v=ownedvideo1' };
  const base = { loggedIn: true, source: 'server', moment: mine, ownTree: true };
  assert.equal(canFindNewStage(base), true, '로그인한 사람이 자기 순간을 볼 때');
  assert.equal(canFindNewStage({ ...base, loggedIn: false }), false, '로그인 안 한 사람');
  assert.equal(canFindNewStage({ ...base, source: 'share' }), false, '공유 감상 손님');
  assert.equal(canFindNewStage({ ...base, ownTree: false }), false, '내 트리에 없는 순간');
  assert.equal(canFindNewStage({ ...base, moment: { ...mine, source: undefined } }), false, '남의 비공개 순간');
  assert.equal(canFindNewStage({ ...base, moment: { ...mine, source: 'public', shareId: 's'.repeat(24) } }), false, '남의 공개 순간(내 문서에 없어 moment_id로 찾을 수 없다)');
  assert.equal(canFindNewStage({ ...base, moment: { ...mine, example: true } }), false, '예시 순간');
  assert.equal(canFindNewStage({ ...base, moment: { ...mine, id: '' } }), false, '순간 번호 없음');
  assert.equal(canFindNewStage({ ...base, moment: null }), false);
});

test('#2368 보낼 제외 영상: 이 순간의 영상이 먼저, 이어서 1단계에 보이는 영상(중복·잘못된 id 제외)', () => {
  const moment = { url: 'https://www.youtube.com/watch?v=ownedvideo1' };
  assert.deepEqual(newStageExcludeVideoIds(moment, ['stage000001', 'ownedvideo1', 'stage000002', 'stage000001', 'bad']),
    ['ownedvideo1', 'stage000001', 'stage000002']);
  assert.deepEqual(newStageExcludeVideoIds({ externalUrl: 'https://youtu.be/ownedvideo2' }, []), ['ownedvideo2']);
  assert.deepEqual(newStageExcludeVideoIds({ url: '' }, ['stage000001']), ['stage000001']);
});
