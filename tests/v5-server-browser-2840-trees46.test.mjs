// #3194: 추천 트리 46 — 옛 11 은 자리 그대로, 새 35 는 자료 두 개로 나뉜다(목록=data51.js, 트리 열 때=boards51.js).
// 첫 화면은 목록 자료만 받고, 순간 전체는 트리를 열 때(또는 넘겨 보는 화면이 전부를 필요로 할 때) 채워진다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';

const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!TreePage.tree, null, { timeout: 20000 }); };
const fresh = async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return page(browser, server.origin, { width: 390 });
};

// ① 46 트리: 옛 11 은 이름·주인·캐릭터·가득 찬 순간 그대로, 새 35 는 보드·순간 수·서로 다른 영상 수·미리보기 세 순간을 가진다.
test('#3194 화면: 추천 트리 46 — 옛 11 의 이름·주인·캐릭터 자리 그대로, 새 35 는 보드와 미리보기 세 순간', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const g = await fresh(t);
  await g.go('/v51/');
  await g.p.waitForFunction(() => !!document.getElementById('door')?.shadowRoot?.querySelector('#piles'), null, { timeout: 20000 });
  const got = await g.p.evaluate(() => {
    const keys = (id, i) => id === 'p2_drama' && !i ? 's-p2_sunj00' : 's-' + (({ sc_lp: 'sc_lpen', sc_book: 'sc_bknm' }[id] || id) + '0000000').slice(0, 7) + String(i).padStart(2, '0');
    const old = SITE.trees.slice(0, 11).map((tr) => [tr.name, tr.who, tr.characterId, tr.moments.length, tr.n, tr.full === undefined, !!tr.boardId, tr.moments.every((m) => /^s-/.test(m.momentKey))]);
    const neu = SITE.trees.slice(11).map((tr) => [!!tr.boardId, tr.n >= 3, tr.rich >= 1 && tr.rich <= tr.n, tr.moments.length === 3, tr.moments.every((m, i) => m.momentKey === keys(tr.boardId, i) && m.note !== undefined && m.videoTitle !== undefined), LEMONS.includes(tr.characterId) || tr.characterId === 'rewind', !!tr.name && !!tr.who]);
    return { n: SITE.trees.length, old, neu, rewind: SITE.trees.slice(11).filter((tr) => tr.characterId === 'rewind').length };
  });
  assert.equal(got.n, 55, '추천 트리 55 — 옛 11 + 새 35 + 한 그루 칸의 예시 9');
  assert.deepEqual(got.old.map((o) => [o[0], o[1], o[2]]), [
    ['입덕까지 딱 10초', 'CORTIS', 'wave'], ['그래 인정. 30년 늦었다', '레오나르도 디카프리오', 'heart'], ['웃는 순간 끝났다', '리센느 원이', 'heart'],
    ['이 장면 때문에 밤샜다', '재혼 황후', 'sleep'], ['어제까지 이름도 몰랐는데', '에이티즈 여상', 'glasses'], ['웃으면 짐', '방탄소년단', 'laugh'],
    ['이거 이길 수 있어?', '라이즈 원빈', 'glasses'], ['슈가가 지는 순간', '슈가', 'laugh'], ['세계 미남, 어디까지 버텨?', '', 'phones'],
    ['뷔잘알 능력시험', '뷔', 'glasses'], ['똑같은 데서 멈춤', '에스파 카리나', 'phones']
  ], '옛 11 의 이름·주인·캐릭터가 한 칸씩 밀리지 않는다');
  assert.ok(got.old.every((o) => o[3] === o[4] && o[5] && !o[6] && o[7]), '옛 11 은 순간이 이미 가득 차 있고 n 이 그 수와 같다');
  assert.ok(got.neu.every((x) => x.every(Boolean)), '새 35: 보드 · 순간 수 · 영상 수 · 미리보기 세 순간 · momentKey · 레몬 친구 — ' + JSON.stringify(got.neu.find((x) => !x.every(Boolean))));
  assert.equal(got.rewind, 5, '토리(rewind) 자리 새 트리 5개: p2_atz4 · p2_sport · p2_bts6 · sc_flw · sc_lp');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ② words 줄 전부: 각 줄이 실제 트리·실제 순간·실제 친구를 가리킨다(디자인 대응표 122줄 + 옛 woni 1줄).
test('#3194 화면: words 줄 전부 — 각 줄이 실제 트리의 실제 순간을 가리킨다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const g = await fresh(t);
  await up(g, '/v51/tree?g=s1');
  const got = await g.p.evaluate(async () => {
    const rows = await Words.load();
    await Data51.all();
    const bad = [];
    for (const r of rows) {
      const tr = SITE.trees[+String(r[0]).replace(/^s/, '')];
      if (!tr || !tr.moments.some((m) => m.momentKey === r[1]) || !/^lemon:/.test(String(r[2])) || !FACE_FILE[r[2].slice(6)] || !r[3]) bad.push(r);
    }
    return { total: rows.length, bad };
  });
  assert.equal(got.total, 122, '디자인 대응표 122줄 + 옛 woni 1줄 가운데, 다른 영상으로 바뀐 드라마 첫 순간의 한 줄은 뺐다');
  assert.deepEqual(got.bad, [], '뺀 줄·어긋난 줄 없이 전부 실제 자리');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ③ 트리 열 때 채움: /tree?g=s14 — 순간 전체(다섯)가 제 자리 배열에 차고, 댓글 칸에 그 순간의 말이 보인다.
test('#3194 화면: 트리 열 때 순간 전체가 차고 words 줄이 댓글 칸에 보인다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const g = await fresh(t);
  await up(g, '/v51/tree?g=s14');
  const got = await g.p.evaluate(() => ({ len: TreePage.tree.moments.length, full: !!TreePage.tree.full, n: TreePage.tree.n, board: TreePage.tree.boardId, given: TreePage.tree.given, who: document.getElementById('treeWho').textContent }));
  assert.equal(got.len, 5, 'p2_rsc0 순간 다섯이 찬다');
  assert.equal(got.full, true); assert.equal(got.n, 5); assert.equal(got.board, 'p2_rsc0'); assert.equal(got.given, 's14');
  assert.ok(await g.p.evaluate(() => document.getElementById('treeWho').getBoundingClientRect().height) < 34, '주인 줄은 얼굴까지 한 줄이다');
  assert.equal(got.who, '리센느 원이', '11판: 주인 자리에는 누구의 순간인지 그대로'); assert.equal(await g.p.locator('#treeWho :is(a,button)').count(), 0);
  await press51(g.p, '#seeTalk');
  await g.p.waitForSelector('#sidePanel .talks li.wordRow', { timeout: 8000 });
  const row = await g.p.evaluate(() => { const li = document.querySelector('#sidePanel .talks li.wordRow'); return { name: li.querySelector('b').textContent, text: li.querySelector('p').textContent, face: li.querySelector('img.face').getAttribute('src'), buttons: li.querySelectorAll('button,a').length }; });
  assert.equal(row.name, '레미'); assert.equal(row.text, '손끝까지 보라더니 진짜였어');
  assert.match(row.face, /\/v5\/limone\/assets\/remi_(64|96)\.png$/, '친구 얼굴은 확정 디자인 그대로');
  assert.equal(row.buttons, 0, '캐릭터 글에 단추가 없다');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ④ 첫 화면은 목록 자료만: 대문에는 boards51 이 없다 — 트리를 열 때 받아 순간이 찬다.
test('#3194 화면: 첫 화면은 data51 만 받고 boards51 은 트리를 열 때 받는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const g = await fresh(t);
  let data51 = 0, boards = 0;
  // #3135 빌드는 주소에 _<해시 8자리>. 를 붙인다. 해시 표시를 뗀 주소로 견준다.
  const plain = (r) => r.url().replace(/\/_[0-9a-f]{8}\./, '/');
  g.p.on('request', (r) => { if (plain(r).endsWith('/v51/limone/data51.js')) data51++; if (plain(r).endsWith('/v51/limone/boards51.js')) boards++; });
  await g.go('/v51/');
  await g.p.waitForFunction(() => !!document.getElementById('door')?.shadowRoot?.querySelector('#piles'), null, { timeout: 20000 });
  await g.p.waitForTimeout(700);
  assert.equal(data51, 1, '첫 화면은 목록 자료(data51)를 받는다');
  assert.equal(boards, 0, '첫 화면에는 트리 자료(boards51)가 없다');
  await up(g, '/v51/tree?g=s43');
  assert.ok(boards >= 1, '트리를 열 때 트리 자료(boards51)를 받는다: ' + boards);
  const filled = await g.p.evaluate(() => TreePage.tree.moments.length);
  assert.equal(filled, 30, 's43(sc_flw) 서른 순간이 찬다');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('#3135 대문 시연과 맨 아래 모양 그림은 실제 트리를 채우지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async t => {
  const g = await fresh(t), { p } = g;
  const details = [];
  p.on('request', r => {
    if (/\/(?:_\w+\.)?boards51\.js$/.test(r.url()) && r.frame() === p.mainFrame()) details.push(true);
  });
  try {
    await g.go('/v51/');
    await p.locator('#door .ezCard').waitFor();
    await p.locator('#door #shapeGrid').scrollIntoViewIfNeeded();
    await p.locator('#door #shapeGrid .view.ready').first().waitFor();
    assert.deepEqual(details, [], '기대값: 그림을 보려고 상세 자료를 받지 않는다');
    assert.ok(await p.evaluate(() => !Data51.loaded() && SITE.trees.filter(t => t.boardId).every(t => !t.full && t.moments.length === 3)),
      '기대값: 등록과 그림 그리기 뒤에도 목록에는 원래 세 순간만 있다');
    await p.locator('#door #shapeGrid [data-view=blossom].ready button').first().tap();
    await p.waitForFunction(() => !!TreePage.tree?.full);
    assert.deepEqual(details, [true], '기대값: 트리를 열 때에만 상세 자료를 한 번 받는다');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('#3135 모양의 축하 그림은 상세 자료가 온 뒤에도 마지막 선택만 열거나 실패를 알린다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async t => {
  const g = await fresh(t), { p } = g;
  const boards = /\/limone\/(?:_\w+\.)?boards51\.js$/;
  const tile = n => p.locator(`#shapeGrid [data-view="love:${n}"]`);
  try {
    for (const action of ['이동', '교체', '열기', '이동 후 실패', '실패']) await t.test(action, async () => {
      const gate = Promise.withResolvers(), fail = action.endsWith('실패'), leave = action.startsWith('이동');
      await p.route(boards, async r => {
        if (r.request().frame() !== p.mainFrame()) return r.continue();
        await gate.promise;
        if (fail) await r.abort(); else await r.continue();
      });
      try {
        await g.go('/v51/');
        await p.locator('#shapeGrid .galMore').tap();
        await tile(1).scrollIntoViewIfNeeded();
        await p.evaluate(() => {
          const open = Cheer.open;
          window.openedTrees = [];
          Cheer.open = (tree, ...args) => { window.openedTrees.push(tree.boardId); return open(tree, ...args); };
        });
        const requested = p.waitForRequest(r => boards.test(r.url()) && r.frame() === p.mainFrame());
        await tile(1).locator('button').tap();
        const detail = await requested;
        assert.equal(await p.locator('#cheer').isVisible(), false);
        if (leave) { await p.locator('#menu [data-do=games]').tap(); await p.waitForURL('**/v51/play'); }
        if (action === '교체') await tile(2).locator('button').tap();
        gate.resolve();
        // 자료가 온 뒤 무엇이 열리고 무엇이 알려지는지 실제로 나타날 때까지 기다린 뒤에 본다
        if (!leave && !fail) await p.waitForFunction(() => document.getElementById('cheer').open === true, null, { timeout: 8000 });
        else if (!leave) await p.waitForFunction(() => !!document.querySelector('#toast:popover-open')?.textContent.includes(T('listLoadFailed')), null, { timeout: 8000 });
        else await p.waitForTimeout(500);      // 열리면 안 되는 경우: 늦게 열리는 것을 놓치지 않게 잠깐 둔다
        const result = await p.evaluate(async url => {
          const failed = await import(url).then(() => false, () => true);
          await new Promise(requestAnimationFrame);
          const toast = document.querySelector('#toast:popover-open');
          return { failed, opened: window.openedTrees, open: document.getElementById('cheer').open,
            hidden: document.getElementById('cheerSend').hidden, notice: !!toast?.textContent.includes(T('listLoadFailed')) };
        }, detail.url());
        const open = !leave && !fail;
        assert.deepEqual(result, { failed: fail, opened: open ? [action === '교체' ? 'sc_flw' : 'sc_sun'] : [], open, hidden: open, notice: fail && !leave });
        assert.deepEqual(g.errors, []);
      } finally { gate.resolve(); await p.unroute(boards); }
    });
  } finally { await g.ctx.close(); }
});

// ⑤ 추천 트리 46 을 차례로 열고 튼다: 살아 있는 재생기는 언제나 하나까지이고, 나가면 하나도 남지 않는다(#3181 미리 준비와 함께).
test('#3194·#3181 화면: 추천 트리 55 를 모두 열고 틀어도 재생기는 하나, 나가면 0. 틱톡은 눌러야 튼다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const g = await fresh(t), { p } = g;
  await up(g, '/v51/tree?g=s0');
  const count = () => p.evaluate(() => {
    const seat = document.getElementById('ltWarm')?.shadowRoot, slot = document.getElementById('pkCard')?.querySelector('iframe') ? document.getElementById('pkCard') : document.getElementById('seeSlot');
    return { live: window.__yt.players.filter((x) => !x.destroyed && x.iframe?.isConnected).length, warm: seat?.querySelectorAll('iframe').length || 0, slot: slot.querySelectorAll('iframe').length };
  });
  const bad = [], outside = []; let warmed = 0, tiks = 0; p.on('request', (r) => { if (/tiktok/.test(new URL(r.url()).host)) outside.push(r.url()); });
  for (let i = 0; i < 55; i++) {
    await p.evaluate((k) => LT.go('/tree?g=' + k), 's' + i);
    await p.waitForFunction((k) => TreePage.tree?.given === k && !document.getElementById('treePage').hidden, 's' + i, { timeout: 10000 });
    await p.waitForFunction(() => makePlayer.hot.ready && makePlayer.hot.id === TreePage.now.id, null, { timeout: 1500 }).catch(() => {});      // 정면에서 트는 모양은 미리 준비하지 않는다
    const open = await count(); if (open.warm) { warmed++; if (await p.evaluate(() => makePlayer.hot.id !== TreePage.now.id)) bad.push(['앞 트리의 재생기', i]); }
    if (open.live > 1 || open.warm + open.slot > 1) bad.push(['열기', i, open]);
    await p.evaluate(() => TreePage.play(TreePage.now.momentKey));
    // 틱톡 순간은 확정 디자인대로 그림과 [▶] 를 먼저 보이고 누르기 전에는 틱톡을 부르지 않는다
    if (await p.evaluate(() => TikTok51.is(TreePage.now))) { tiks++; await p.locator('.ttGo:visible').waitFor({ timeout: 8000 }); const gate = await count(); if (gate.live || gate.slot) bad.push(['틱톡', i, gate]); continue; }
    await p.waitForFunction((k) => TreePage.playing && document.getElementById('treeName').textContent === SITE.trees[k].name, i, { timeout: 8000 });
    const play = await count(); if (play.live !== 1 || play.warm + play.slot > 1) bad.push(['틀기', i, play]);
    if (i % 5 === 0 || i === 54) {
      await p.evaluate(() => LT.go('/')); await p.waitForFunction(() => document.getElementById('treePage').hidden); await p.waitForTimeout(500);
      const left = await count(), hot = await p.evaluate(() => makePlayer.hot.id); if (left.live || left.warm || left.slot || hot) bad.push(['나가기', i, left, hot]);
    }
  }
  assert.deepEqual(bad, []); assert.deepEqual([tiks, outside], [3, []], '첫 순간이 틱톡인 트리 셋, 틱톡으로 나간 요청 없음');
  assert.ok(warmed >= 20, '미리 준비가 실제로 돈 트리: ' + warmed);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});
