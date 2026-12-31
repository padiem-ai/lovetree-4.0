// 눌러 보는 사용법(care · book) 회귀: 11판 이름과 달라 못 찾던 걸음이 5.1 화면에서 실제 단추를 짚는다(#3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts } from './helpers/v51-vip.mjs';
import { launchBrowser, fresh, walkLesson } from './helpers/v51-learn-walk.mjs';

const WIDE = { width: 1366, height: 900 }, PHONE = { width: 390, height: 844 };
const go = async (browser, id, size) => {
  const a = await fresh({}, browser, size);
  try {
    const r = await walkLesson(a.p, id, { origin: a.origin });
    return { r, errors: a.errors };
  } finally { await a.close(); }
};
const ready = (r, text) => {
  const s = r.steps.find((x) => x.say === text);
  assert.ok(s, '걸음이 있다: ' + text);
  assert.equal(s.status, 'ready', text + ' → ' + JSON.stringify(s));
  return s;
};
const only = (r, list) => assert.deepEqual(r.steps.filter((s) => s.status !== 'ready').map((s) => s.say).sort(), list.slice().sort());

test('#3376 내 트리 가꾸기 안내: 넓은 화면은 모든 걸음을 찾고, 휴대폰은 이름 · 더 보기 · 메뉴 항목 · 속마음 고치기 · 보내기를 찾는다', opts(150000), async (t) => {
  const browser = await launchBrowser(); t.after(() => browser.close());
  const wide = await go(browser, 'care', WIDE);
  assert.deepEqual(wide.errors, []);
  assert.equal(wide.r.steps.length, wide.r.meta.length, '넓은 화면 걸음 수');
  only(wide.r, []);
  assert.equal(wide.r.steps.filter((s) => s.status === 'ready').length, 23, '넓은 화면 23걸음');

  const phone = await go(browser, 'care', PHONE);
  assert.deepEqual(phone.errors, []);
  assert.equal(phone.r.steps.length, phone.r.meta.length, '휴대폰 걸음 수');
  only(phone.r, [
    '보는 순서를 바꿔요', '놓은 순서대로, 담은 날짜순, 느낌끼리 이어서. 세 가지예요',
    '사진을 끌어 다른 사진 위에 놓으면 둘의 자리가 바뀌어요', '처음 멈춘 날부터 며칠이 지났는지 나와요',
    '도장을 누르면 언제, 누구인지 적어 둬요', '이 트리에 순간을 더 담아요. 많을수록 나무가 자라요'
  ]);
  for (const text of [
    '연필을 누르면 이름을 바꿔요. 언제 바꿔도 돼요', '더 보기를 열면',
    '가위로 보여 줄 부분만 다시 잘라요. 원래 영상은 그대로예요',
    '언제, 누구인지 적어요. 달력과 성적표가 정확해져요',
    '속마음도 함께 공개할지 정해요. 처음에는 나만 봐요',
    '영상 하나만 지우거나, 트리를 통째로 지워요. 바로 되돌릴 수 있어요', '다시 누르면 닫혀요',
    '속마음을 누르면 모양과 종류를 그 자리에서 바꿔요', '연필은 고치기예요. 열면 맨 위에 자물쇠도 있어요',
    '✕로 닫아요', '나만 보기예요. 누르면 다른 러비에게도 보여 줘요', '친구에게 보내 볼게요'
  ]) ready(phone.r, text);
});

test('#3376 이야기책 · 뮤비 · 발표회 안내: 넓은 화면과 휴대폰 모두 마지막 닫기 걸음까지 23걸음을 찾는다', opts(150000), async (t) => {
  const browser = await launchBrowser(); t.after(() => browser.close());
  for (const size of [WIDE, PHONE]) {
    const { r, errors } = await go(browser, 'book', size);
    assert.deepEqual(errors, []);
    assert.equal(r.ended, true);
    assert.equal(r.steps.length, r.meta.length, '걸음 수 ' + size.width);
    assert.equal(r.meta.length, 23);
    only(r, []);
    assert.equal(r.steps.filter((s) => s.status === 'ready').length, 23, '모든 걸음 ' + size.width);
  }
});
