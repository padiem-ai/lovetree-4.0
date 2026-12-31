// 눌러 보는 사용법(tree · note) 회귀: 11판 이름과 달라 못 찾던 걸음이 5.1 화면에서 실제 단추를 짚는다(#3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts } from './helpers/v51-vip.mjs';
import { launchBrowser, fresh, walkLesson } from './helpers/v51-learn-walk.mjs';
import { listData } from './helpers/v51-lists.mjs';

const WIDE = { width: 1366, height: 900 }, PHONE = { width: 390, height: 844 };
const treeLists = () => listData({ trees: 20 }).map((t) => ({ ...t, moments: t.moments.map((m, i) => ({ ...m, shape: ['하트', '별', '뭉클', '멋짐', '귀여움'][i % 5] })) }));
const go = async (browser, id, size, lists = false) => {
  const a = await fresh({}, browser, { ...size, lists });
  try {
    const r = await walkLesson(a.p, id, { origin: a.origin });
    return { r, errors: a.errors };
  } finally { await a.close(); }
};
const ready = (r, part) => {
  const s = r.steps.find((x) => typeof x.say === 'string' && x.say.includes(part));
  assert.ok(s, '걸음이 있다: ' + part);
  assert.equal(s.status, 'ready', part + ' → ' + JSON.stringify(s));
  return s;
};

test('#3376 내 트리 보기 안내: 넓은 화면 더 보기와 휴대폰 댓글 보기 방법 · 이름 고치기를 찾고, 느낌 칩은 순서 단추가 아니라 느낌 단추를 짚는다', opts(150000), async (t) => {
  const browser = await launchBrowser(); t.after(() => browser.close());
  const wide = await go(browser, 'tree', WIDE, treeLists());
  assert.deepEqual(wide.errors, []);
  assert.equal(wide.r.ended, true);
  ready(wide.r, '더 보기예요');
  ready(wide.r, '다시 누르면 닫혀요');

  const phone = await go(browser, 'tree', PHONE, treeLists());
  assert.deepEqual(phone.errors, []);
  assert.equal(phone.r.ended, true);
  ready(phone.r, '댓글 보는 방법이에요');

  const a = await fresh({}, browser, WIDE);
  try {
    const key = await a.p.evaluate(async () => { await Store.load(); return Store.trees[0]?.key || ''; });
    assert.ok(key, '시험 트리 열쇠');
    await a.p.goto(a.origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'domcontentloaded' });
    await a.p.waitForFunction((k) => document.documentElement.classList.contains('up') && typeof TreePage === 'object' && TreePage.tree?.key === k && document.querySelectorAll('#seeTree .feelOne').length > 1, key, { timeout: 20000 });
    const got = await a.p.evaluate(async () => {
      const { LESSONS } = await import('/v51/learn/lessons.js');
      const rows = LESSONS.tree.steps();
      const at = (re) => rows.find((x) => typeof x.say === 'string' && re.test(x.say));
      const look = (s) => { const e = s?.q(); return e ? { id: e.id, one: e.classList.contains('feelOne'), seen: e.getClientRects().length > 0, text: e.textContent.trim() } : null; };
      return { feel: look(at(/느낌을 누르면/)), all: look(at(/모두를 누르면/)) };
    });
    assert.ok(got.feel && got.feel.one && got.feel.seen, '느낌 칩을 짚는다 ' + JSON.stringify(got.feel));
    assert.ok(got.all && got.all.one && got.all.seen, '모두 칩을 짚는다 ' + JSON.stringify(got.all));
    assert.notEqual(got.all.id, 'orderGo', '순서 단추가 아니라 모두 칩');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('#3376 속마음과 댓글 안내: 휴대폰에서 초 칩 · 빼기 · 닫기 · 댓글 보기 방법을 모두 찾는다', opts(150000), async (t) => {
  const browser = await launchBrowser(); t.after(() => browser.close());
  const { r, errors } = await go(browser, 'note', PHONE);
  assert.deepEqual(errors, []);
  assert.equal(r.ended, true);
  assert.equal(r.steps.length, r.meta.length, '걸음 수');
  assert.equal(r.meta.length, 21);
  assert.deepEqual(r.steps.filter((s) => s.status !== 'ready').map((s) => [s.i, s.status, s.say]), []);
});
