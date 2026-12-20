import { momentDisplayTitle } from '../public/v41/book-usability.mjs';
import { isAutoTitle } from '../public/v41/auto-title.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TITLE_DISPLAYS, normalizeTitleDisplay, userTitleText, titleView, formatDisplayDate, mediaSourceText, isUserTitle, videoTitle } from '../public/v41/book-usability.mjs';

// #347 후속: 제목 보기 표(3설정 × 내 제목 있음/없음/자동 × 영상 제목 있음/없음)와 날짜 표기 한 벌.
const moment = (title, video) => ({ title, mediaMetadata: video ? { title: video } : null });
const AUTO = 'www.youtube.com에서 간직한 순간';

const TABLE = [
  { mine: '내 제목', video: '영상 제목', main: { both: '내 제목', mine: '내 제목', video: '영상 제목' }, sub: { both: '영상 제목', mine: '', video: '' } },
  { mine: '내 제목', video: '', main: { both: '내 제목', mine: '내 제목', video: '내 제목' }, sub: { both: '', mine: '', video: '' } },
  { mine: '', video: '영상 제목', main: { both: '영상 제목', mine: '영상 제목', video: '영상 제목' }, sub: { both: '', mine: '', video: '' } },
  { mine: '', video: '', main: { both: '', mine: '', video: '' }, sub: { both: '', mine: '', video: '' } },
  { mine: AUTO, video: '영상 제목', main: { both: '영상 제목', mine: '영상 제목', video: '영상 제목' }, sub: { both: '', mine: '', video: '' }, auto: true },
  { mine: AUTO, video: '', main: { both: '', mine: '', video: '' }, sub: { both: '', mine: '', video: '' }, auto: true },
  { mine: '영상 제목', video: '영상 제목', main: { both: '영상 제목', mine: '영상 제목', video: '영상 제목' }, sub: { both: '', mine: '', video: '' }, auto: true },
  { mine: 'super shy — official mv', video: 'Super Shy — Official MV', main: { both: 'Super Shy — Official MV', mine: 'Super Shy — Official MV', video: 'Super Shy — Official MV' }, sub: { both: '', mine: '', video: '' }, auto: true }
];

test('0. 제목 보기 설정 값: both·mine·video만, 모르는 값은 both', () => {
  assert.deepEqual(TITLE_DISPLAYS, ['both', 'mine', 'video']);
  for (const value of ['both', 'mine', 'video']) assert.equal(normalizeTitleDisplay(value), value);
  for (const value of ['', 'BOTH', 'all', '내 제목', null, undefined, 0]) assert.equal(normalizeTitleDisplay(value), 'both');
});

test('1. 표시 규칙 표: 설정 3 × 내 제목 있음/없음/자동 × 영상 제목 있음/없음', () => {
  for (const row of TABLE) {
    const m = moment(row.mine, row.video);
    for (const setting of TITLE_DISPLAYS) {
      const view = titleView(m, setting);
      assert.equal(view.main, row.main[setting], `${JSON.stringify(row)} ${setting} main`);
      assert.equal(view.sub, row.sub[setting], `${JSON.stringify(row)} ${setting} sub`);
      assert.equal(view.setting, setting);
    }
    if (row.auto) assert.equal(userTitleText(m), '', '자동 제목은 내 제목이 아니다');
  }
});

test('2. 강도 증명: 설정을 바꾸면 답이 달라지고, 자동 제목을 내 제목으로 쓰면 잡힌다', () => {
  const both = moment('내 제목', '영상 제목');
  assert.notEqual(titleView(both, 'mine').main, titleView(both, 'video').main, '내/영상 전환이 보인다');
  assert.notEqual(titleView(both, 'both').sub, titleView(both, 'mine').sub, '둘 다에서만 작은 줄');
  assert.equal(titleView(both, 'both').sub, '영상 제목');
  assert.equal(titleView(both, 'mine').sub, '');
  assert.notEqual(userTitleText(moment(AUTO, '영상 제목')), AUTO, '도메인 자동 제목을 내 제목으로 쓰지 않는다');
  assert.notEqual(userTitleText(moment('영상 제목', '영상 제목')), '영상 제목', '#344가 채운 제목을 내 제목으로 쓰지 않는다');
});

test('3. 대체 제목은 여러 도메인에서만 판별하고 화면용 한마디로 바꾼다', () => {
  for (const title of [
    'youtube.com에서 간직한 순간', 'www.youtube.com에서 간직한 순간', 'youtu.be에서 간직한 순간', 'm.youtube.com에서 간직한 순간', 'example.com:8080에서 간직한 순간'
  ]) assert.equal(isAutoTitle(title), true, title);
  for (const title of ['youtube.com에서 간직한 순간이야', 'youtube com에서 간직한 순간', '유튜브 순간', '직접 쓴 제목']) assert.equal(isAutoTitle(title), false, title);
  const legacy = { title: 'youtube.com에서 간직한 순간', note: '그날의 한마디', mediaMetadata: null };
  assert.equal(momentDisplayTitle(legacy), '그날의 한마디');
  assert.equal(momentDisplayTitle({ ...legacy, note: '' }), '이름 없는 순간');
  assert.equal(momentDisplayTitle({ ...legacy, note: '', mediaMetadata: { title: '실제 영상 제목' } }), '실제 영상 제목');
  assert.equal(momentDisplayTitle({ title: '직접 쓴 제목', note: '메모' }), '직접 쓴 제목');
  // #2256 CI 추격: 사람이 쓴 정상 제목은 마음 한마디가 있어도 제목이 이긴다(오판 0).
  for (const normal of ['첫 담은 순간', '처음 저장한 순간', '바다 무대 직캠']) {
    assert.equal(momentDisplayTitle({ title: normal, note: '마음 한마디' }), normal, normal);
    assert.equal(momentDisplayTitle({ title: normal, note: '' }), normal, normal);
  }
  assert.equal(isAutoTitle('첫 담은 순간'), false, '정상 제목을 자동 문구로 보지 않는다');
  assert.equal(legacy.title, 'youtube.com에서 간직한 순간', '표시만 바꾸고 저장값은 그대로 둔다');
});

test('4. 날짜 표기: 화면에는 "2026. 11. 10" 한 가지', () => {
  assert.equal(formatDisplayDate('2026-11-10'), '2026. 11. 10');
  assert.equal(formatDisplayDate('2026.11.10'), '2026. 11. 10');
  assert.equal(formatDisplayDate('2026-1-5'), '2026. 01. 05');
  assert.equal(formatDisplayDate('2026.1.5'), '2026. 01. 05');
  assert.equal(formatDisplayDate('2026-11-10T12:34:56Z'), '2026. 11. 10');
  assert.equal(formatDisplayDate(''), '');
  assert.equal(formatDisplayDate('날짜 없음'), '날짜 없음', '해석 못 하면 원문 유지');
  // 강도 증명: 저장 형식 그대로 노출하지 않고, 월/일을 0으로 채운다.
  assert.notEqual(formatDisplayDate('2026-1-5'), '2026-1-5');
  assert.notEqual(formatDisplayDate('2026-01-05'), formatDisplayDate('2026-02-05'));
});

// #2995: 이미 'undefined'·'null'로 저장된 제목은 사용자 제목·영상 제목으로 읽지 않고 화면 언어 기본 제목으로 보여 준다.
test('#2995 잘못 저장된 undefined 제목은 화면에서 기본 제목으로 보인다', async () => {
  const { setLang } = await import('../public/v41/i18n/index.mjs');
  const bad = { title: 'undefined', mediaMetadata: { title: 'undefined' }, url: 'https://www.youtube.com/watch?v=WphuadfDC5w' };
  assert.equal(isUserTitle('undefined'), false);
  assert.equal(isUserTitle('null'), false);
  assert.equal(userTitleText(bad), '');
  assert.equal(videoTitle(bad), '');
  assert.equal(momentDisplayTitle(bad), '유튜브 영상');
  try {
    setLang('en');
    assert.equal(momentDisplayTitle(bad), 'YouTube video', '영어 화면에서는 기본 제목도 영어다');
    assert.equal(titleView(bad, 'video').main, 'YouTube video');
  } finally {
    setLang('ko');
  }
  assert.equal(momentDisplayTitle({ title: 'null', note: '', mediaMetadata: null, url: 'https://example.com/a' }), 'example.com에서 간직한 순간');
  assert.equal(mediaSourceText({ title: 'undefined', channel: 'BLACKPINK' }), '');
  assert.equal(mediaSourceText({ title: '실제 제목', channel: 'undefined' }), '실제 제목');
});
