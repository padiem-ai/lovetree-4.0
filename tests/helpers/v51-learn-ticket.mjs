// 티켓북 따라 하기(learn/lessons.js 의 ticket) 화면 시험이 함께 쓰는 도움 함수. 서버는 시험 서버(메모리)이고 글과 회원은 모두 시험용이다.
//   안내가 대신 적는 글은 연습이다. 지킬 것은 내 글 · 느낌 · 때 · 공개 범위이고, 남은 값과 저장하려 한 일을 따로 본다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { until, visitor, list } from './v51-vip.mjs';
import { SITE, startV5Server } from './v5-server-2840.mjs';

const DATA = JSON.parse(readFileSync(new URL('../../public/v51/vip/data.json', import.meta.url), 'utf8')).무대;
export const TRY = '앙코르까지 울었다', OLD = '전에 적어 둔 말', FEEL = '설렘';
export const A = { as: 'subject-a' }, B = { as: 'subject-b' };
export const keyOf = (m) => m.이름 + '|' + m.곳 + '|' + m.날 + (m.팀 ? '|' + m.누구 : '');
export const showOf = (key) => DATA.find((m) => keyOf(m) === key);
/** 화면의 글이 그 공연의 것인가. 같은 날 같은 방송의 다른 공연과 헷갈리지 않게 노래까지 본다. */
export const isShow = (key, words) => words.includes(showOf(key).곳 + ' · ' + showOf(key).날.replace(/-/g, '.')) && words.includes(showOf(key).이름);
/** 티켓북에서 그 공연의 줄. */
export const rowOf = (p, key) => p.locator('.tkWal .wOne').filter({ hasText: showOf(key).곳 + ' · ' + showOf(key).날.replace(/-/g, '.') }).filter({ has: p.locator('.wStub', { hasText: showOf(key).이름 }) });
/** 안내가 고르지 않는 다른 공연 하나. */
export const otherThan = (key) => keyOf(DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.자리들.length > 5 && keyOf(m) !== key));
export const sync = (p) => p.evaluate(() => VipMember.sync(true));
export const settle = (p) => p.waitForTimeout(1500);
export const shut = async (v) => {
  assert.deepEqual(v.errors, []);
  await v.ctx.close();
};
export const fresh = async (t) => {
  const server = await startV5Server({ root: SITE });
  t.after(() => server.close());
  return server;
};
/** 새로 온 사람에게 안내가 끊어 보일 공연. 손님으로 먼저 끊어 보고 이름만 받는다. */
export async function guided(browser, origin) {
  const g = await visitor(browser, origin), { p } = g;
  await p.evaluate(async () => (await import('/v51/learn/reach.js')).concert().click());
  await p.locator('.tkHold .hFoot .big').click();
  await until(p, () => Object.keys(JSON.parse(localStorage.getItem('vip1633.stubs') || '{}')).length === 1);
  const key = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('vip1633.stubs')))[0]);
  await shut(g);
  return key;
}
/** 지금 남아 있는 것: 이 기기의 글과 티켓, 계정의 글. */
export const kept = async (p) => {
  await sync(p);
  return p.evaluate(async () => {
    const read = (k) => JSON.parse(localStorage.getItem(k) || '{}');
    return { memos: read('vip1633.memos'), tickets: Object.keys(read('vip1633.stubs')), account: (await (await fetch('/api/v5/keep')).json()).data?.says || {} };
  });
};
/** 서버에 있는 모두에게 보인 글. mine 은 subject-a 의 것, rows 는 다른 회원의 것. */
export const publicOf = (server, key) => server.saysRepo.list({ productId: 'lovetree', showKey: key, viewerSubjectId: 'subject-a', limit: 9 });
/**
 * 저장하려 한 일을 적는다. 같은 글을 다시 적은 것도 센다.
 *   memo: 이 기기의 속마음 칸(vip1633.memos)에 적은 횟수. 티켓을 끊는 저장(vip1633.stubs)은 다른 칸이라 세지 않는다
 *   says: 계정에 보낸 기록 안의 속마음 부분. 티켓 때문에 보낸 기록에도 들어 있으므로 내 글과 같은지 본다
 *   open: 공개 글 · 공감 · 신고를 바꾸는 요청
 */
export async function watch(v) {
  const log = { memo: 0, says: [], open: [] };
  await v.p.exposeFunction('sawMemo', () => {
    log.memo += 1;
  });
  await v.ctx.addInitScript((words) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, x) {
      if (k === 'vip1633.memos') void window.sawMemo?.();
      return set.call(this, k, x);
    };
    // 안내가 글을 다 적은 때. 어느 칸에 적었는지는 가리지 않는다
    addEventListener('input', (e) => {
      if (e.target.value === words) window.learnTyped = (window.learnTyped || 0) + 1;
    }, true);
  }, TRY);
  v.p.on('request', (r) => {
    if (r.method() === 'GET') return;
    const path = new URL(r.url()).pathname;
    if (path === '/api/v5/keep') log.says.push(JSON.parse(r.postData() || '{}').data?.says || {});
    if (path.startsWith('/api/v5/show-says')) log.open.push(r.method() + ' ' + path);
  });
  return log;
}
export const wipe = (log) => Object.assign(log, { memo: 0, says: [], open: [] });
/** 안내가 도는 동안 속마음을 저장하려 한 일이 없다. 티켓과 함께 간 기록의 속마음은 전에 있던 그대로다. */
export function untouched(log, account) {
  assert.equal(log.memo, 0, '이 기기의 속마음 칸에 적은 일이 없다');
  for (const says of log.says) assert.deepEqual(says, account, '티켓과 함께 간 기록의 속마음은 전과 같다');
  assert.deepEqual(log.open, [], '공개 글 · 공감 · 신고를 바꾸는 요청이 없다');
}
/** 티켓 없이 영상 주소로 들어가 글과 느낌을 적는다. all 이면 모두에게 보인다. */
export async function noteAt(p, origin, key, words, all = false) {
  await p.goto(origin + '/v51/vip/?v=' + showOf(key).자리들[1].id);
  await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready && !vip.s.busy);
  assert.equal(await p.evaluate(() => vip.show.key), key, '준비: 그 공연이다');
  await p.locator('#seat .vx').click();
  await until(p, () => vip.s.state === 'hall' && !vip.s.busy);
  await sync(p);
  await p.locator('#hallSay').click();
  await p.locator('#says9 .syOpen').waitFor();
  await p.locator('#says9 textarea').fill(words);
  await until(p, ([k, w]) => JSON.parse(localStorage.getItem('vip1633.memos') || '{}')['say|' + k] === w, [key, words]);
  await p.locator('#says9 .syFs button').first().click();
  if (all) {
    await p.locator('#says9 .syOpen button').last().click();
    await until(p, (k) => {
      const o = JSON.parse(localStorage.getItem('vip1633.memos') || '{}');
      return o['open|' + k] && !o['wait|' + k];
    }, key);
  }
  await sync(p);
  await p.locator('#says9 .syX').click();
}
/** 공연 목록에서 안내를 켠다. 소개 한 장은 건너뛴다. */
export async function learn(p, origin, log = null) {
  await p.goto(origin + '/v51/vip/?list=1');
  await list(p);
  await sync(p);
  if (log) wipe(log);
  await p.evaluate(async () => {
    await import('/v51/learn/learn.js');
    Learn51.start('ticket', 0, true);
  });
}
/**
 * 글을 적는 걸음에서 more 걸음 더 간 자리까지, 없으면 끝까지 [다음]을 누른다.
 * typed: 안내가 글을 적었는가. seen: 티켓북에서 짚은 것마다 [짚은 것, 그것이 든 줄 · 창의 글]
 */
export async function walk(p, more = 99) {
  let typed = false;
  const seen = [];
  for (let n = 0; n < 40; n += 1) {
    // 짚을 것이 없는 걸음은 저마다 기다렸다가 건너뛴다. 이어서 건너뛰면 20초에 가깝다
    await p.waitForFunction(() => !!document.querySelector('#learn .lnEnd') || document.querySelector('#learn .lnSpot')?.classList.contains('out') === false, null, { timeout: 45000 });
    const s = await p.evaluate(async () => {
      if (document.querySelector('#learn .lnEnd')) return null;
      const { vis } = await import('/v51/learn/reach.js'), at = Learn51.at, q = Learn51.rows[at].q;
      const e = typeof q === 'function' ? q() : vis(q), where = e?.closest('.wOne, #says9, .tkSh');
      return { at, type: Learn51.rows.findIndex((x) => x.type), name: String(q), where: where && (where.querySelector('.wStub, .syS')?.textContent || where.querySelector('img')?.alt || '') };
    });
    if (!s || s.at >= s.type + more) return { typed, seen };
    if (s.where !== null) seen.push([s.name, s.where]);
    if (s.at === s.type) {
      await until(p, () => window.learnTyped > 0);
      typed = true;
      await p.evaluate(() => {
        window.learnTyped = 0;
      });
      await p.waitForTimeout(900);
    }
    await p.locator('#learn button[aria-label="다음"]').click();
    await until(p, (i) => !!document.querySelector('#learn .lnEnd') || Learn51.at !== i, s.at);
  }
  throw new Error('안내가 끝나지 않는다');
}
/** 안내가 마지막 글자를 넣은 바로 그 순간, 늦은 저장(0.7초)이 돌기 전에 안내의 단추를 누른다. */
export async function cutOff(p, name) {
  const done = p.evaluate(([words, name]) => new Promise((ok, no) => {
    const f = (e) => {
      if (e.target.value !== words) return;
      removeEventListener('input', f, true);
      setTimeout(() => {
        document.querySelector('#learn .lnBar button[aria-label="' + name + '"]').click();
        window.learnTyped = 0;
        ok(true);
      }, 0);
    };
    addEventListener('input', f, true);
    setTimeout(() => no(new Error('안내가 적지 않았다')), 20000);
  }), [TRY, name]);
  await p.locator('#learn button[aria-label="다음"]').click();
  await done;
}
export const quit = (p) => p.locator('#learn .lnBar button[aria-label="닫기"]').click();
export const tryBox = (p) => p.evaluate(() => {
  const o = document.querySelector('.tkWal .syTry');
  return { count: document.querySelectorAll('.tkWal .syTry').length, text: o?.querySelector('textarea').value, feel: o?.querySelector('.syFs [aria-pressed=true]')?.textContent || '' };
});
export const EMPTY = { count: 1, text: '', feel: '' };
/** 티켓북을 새로 열어 그 공연의 보통 칸을 본다. */
export async function openBook(p, origin, key) {
  await p.goto(origin + '/v51/vip/?list=1');
  await list(p);
  await sync(p);
  await p.locator('.walGo').click();
  await p.locator('.tkWal').waitFor();
  assert.equal(await p.locator('.tkWal .syTry, .tkWal .wTry').count(), 0, '안내 밖에는 연습 칸이 없다');
  const one = rowOf(p, key);
  await one.locator('.syOpen').waitFor();
  return one;
}

// ---------- 연습 티켓의 그림 ----------
export const NOTE = '보고 나서 든 마음을 한 줄 적어요. 평소에는 저절로 저장돼요. 지금은 연습이라 남지 않아요.';
export const CHOICE = '처음에는 나만 봐요. 모두에게 보이기를 누르면 다른 러비도 읽어요. 지금은 연습이라 공개되지 않아요.';
/** 지금 걸음의 말풍선 글. */
export const bubble = (p) => p.locator('#learn .lnSay b').textContent();
/** 화면 밖으로 나가는 일을 대신 받아 적는다. 운영체제의 공유 창 · 파일 저장 · 클립보드는 실제로 부르지 않는다. 다음에 여는 문서부터 듣는다. */
export async function holdOut(v) {
  const out = [];
  await v.p.exposeFunction('sawOut', (what) => void out.push(what));
  await v.ctx.addInitScript(() => {
    const saw = async (what) => {
      await window.sawOut?.(what);
    };
    const put = (name, value) => Object.defineProperty(navigator, name, { configurable: true, value });
    put('canShare', () => true);
    put('share', () => saw('공유'));
    put('clipboard', { write: () => saw('그림 복사'), writeText: () => saw('링크 복사') });
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download')) void saw('저장');
      else click.call(this);
    };
  });
  return out;
}
const drawn = (p) => until(p, () => document.querySelector('.tkSh img')?.naturalHeight > 0);
/** 티켓 그림 아래 단추 셋(공유 · 그림 저장 · 링크 복사)을 차례로 누르고, 그때마다 화면에 뜬 말을 돌려준다. */
export async function pressAll(p) {
  const words = [], push = p.locator('.tkSh .tkA9 button'), tell = p.locator('.tkSh .tkSt');
  await drawn(p);
  assert.equal(await push.count(), 3, '단추는 셋 그대로다');
  for (let i = 0; i < 3; i += 1) {
    await tell.evaluate((x) => {
      x.textContent = '';
    });
    await push.nth(i).evaluate((x) => x.click());
    await until(p, () => document.querySelector('.tkSh .tkSt').textContent !== '');
    words.push(await tell.textContent());
  }
  return words;
}
/** 속마음을 빼고 다시 넣어 본다. 한 줄이 들어가면 그림이 그만큼 길다. */
export async function swapSay(p) {
  await drawn(p);
  const sw = p.locator('.tkSh .tkSw'), tall = () => p.locator('.tkSh img').evaluate((x) => x.naturalHeight), long = await tall();
  assert.deepEqual([await sw.isVisible(), await sw.getAttribute('aria-pressed')], [true, 'true'], '처음에는 속마음을 넣는다');
  await sw.evaluate((x) => x.click());
  await until(p, (h) => document.querySelector('.tkSh img').naturalHeight < h, long);
  assert.equal(await sw.getAttribute('aria-pressed'), 'false');
  await sw.evaluate((x) => x.click());
  await until(p, (h) => document.querySelector('.tkSh img').naturalHeight === h, long);
  assert.equal(await sw.getAttribute('aria-pressed'), 'true');
}
