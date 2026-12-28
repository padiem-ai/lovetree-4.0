// #3185: 추천 트리 댓글 칸 — 리모네 일곱 친구의 말(words.json, 화면 자료).
// 추천 트리에 보임 · 회원 트리에 안 보임 · 수에 안 셈 · 단추 없음 · 자료 못 읽으면 조용히 비움. 자료는 추천 트리를 열 때만 불러 온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, Down } from './helpers/v5-server-2840.mjs';
import { open51, tapTalk, press51 } from './helpers/v5-server-2840-tree.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!TreePage.tree, null, { timeout: 20000 }); };
const wordsGets = (dev) => { let n = 0; dev.p.on('request', (r) => { if (r.url().endsWith('/v51/words.json')) n++; }); return () => n; };

// #3185 ① 추천 트리: 일곱 친구의 말이 이름·얼굴과 함께 댓글 칸에 보여 한다. 수에는 세지 않고, 단추를 달지 않는다.
test('#3185 화면: 추천 트리 댓글 칸 — 친구의 말이 이름·얼굴로 보여 하고 수에 안 넣고 단추가 없다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width });
    const count = wordsGets(g);
    await up(g, '/v51/tree?g=s1');
    // 추천 트리 주인: 캐릭터로 — 이름과 얼굴만, 회원 화면으로 이어지지 않는다.
    const owner = await g.p.evaluate(() => {
      const box = document.getElementById('treeWho');
      return { text: box.textContent, face: box.querySelector('img.whoFace')?.getAttribute('src') || '', links: box.querySelectorAll('a,button').length };
    });
    assert.ok(owner.text.includes('러브트리 추천') && owner.text.includes('로지'), width + ': 주인은 캐릭터 이름으로 ' + JSON.stringify(owner));
    assert.match(owner.face, /\/v5\/limone\/assets\/rosie_(64|96)\.png$/, width + ': 주인 얼굴은 확정 디자인 그대로');
    assert.equal(owner.links, 0, width + ': 주인이 회원 화면으로 이어지지 않는다');
    if (width <= 760) { await press51(g.p, '#seeMenu'); const said = g.p.locator('#momentMenu .menuNote', { hasText: '러브트리 추천' }); await said.click(); assert.equal(await g.p.locator('#momentMenu button', { hasText: '러브트리 추천' }).count(), 0, '휴대폰은 ⋯ 안에 이름만 있다'); await g.p.keyboard.press('Escape'); } else await g.p.locator('#treeWho').click();
    assert.equal(new URL(g.p.url()).searchParams.get('g'), 's1', width + ': 주인을 눌러도 화면 이동이 없다');
    // 댓글 칸은 추천 트리에서도 열린다.
    assert.equal(await g.p.evaluate(() => document.getElementById('seeTalk').hidden), false, width + ': 추천 트리에도 댓글 칸이 있다');
    await tapTalk(g.p);
    await g.p.waitForSelector('#sidePanel .talks li.wordRow', { timeout: 8000 });
    const row = await g.p.evaluate(() => {
      const li = document.querySelector('#sidePanel .talks li.wordRow');
      return { face: li.querySelector('img.face')?.getAttribute('src') || '', name: li.querySelector('b')?.textContent || '', text: li.querySelector('p')?.textContent || '', buttons: li.querySelectorAll('button,a').length, ai: /\bAI\b/.test(li.textContent) };
    });
    assert.match(row.face, /\/v5\/limone\/assets\/tori_(64|96)\.png$/, width + ': 친구 얼굴은 확정 디자인 그대로');
    assert.equal(row.name, '또리', width + ': 친구 이름');
    assert.equal(row.text, '한 번 더 돌려 볼게', width + ': 준비된 글 그대로');
    assert.equal(row.buttons, 0, width + ': 캐릭터 글에 신고·차단·답글·팔로우 단추가 없다');
    assert.equal(row.ai, false, width + ': 이름 옆에 AI를 붙이지 않는다');
    // 수: 진짜 댓글만 세린다 — words 줄은 수에 안 들어간다.
    assert.equal((await g.p.evaluate(() => document.getElementById('seeTalk').textContent)).trim(), '댓글', width + ': 수에 안 들어간다 — 진짜 댓글만');
    // 다른 순간의 말도 그 자리에: 다음 순간 네 번 → '나도 여기서 멈췄어'(레미).
    for (let i = 0; i < 4; i++) await press51(g.p, '#seeNext');
    await g.p.waitForFunction(() => document.querySelector('#sidePanel .talks li.wordRow b')?.textContent === '레미', null, { timeout: 8000 });
    const moved = await g.p.evaluate(() => { const li = document.querySelector('#sidePanel .talks li.wordRow'); return { name: li.querySelector('b').textContent, text: li.querySelector('p').textContent }; });
    assert.deepEqual(moved, { name: '레미', text: '나도 여기서 멈췄어' }, width + ': 순간마다 그 순간의 말');
    // 두 번 안 들어감: 댓글 칸을 닫고 다시 열어도 자료는 한 번만 불러 온다.
    await tapTalk(g.p);
    await tapTalk(g.p);
    await g.p.waitForSelector('#sidePanel .talks li.wordRow', { timeout: 8000 });
    assert.equal(count(), 1, width + ': 자료는 추천 트리를 열 때만 불러 온다(한 번)');
    assert.deepEqual(g.errors, [], width + ': 화면 오류가 없다');
    await g.ctx.close();
  }
});

// #3185 ② 회원 트리: words 줄은 추천 트리에만 — 회원 트리 댓글 칸에는 안 보인다. 자료도 불러 오지 않는다.
test('#3185 화면: 회원 트리 댓글 칸에는 친구의 말이 안 보인다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const count = wordsGets(dev);
    const key = await saveTree(dev);
    await open51(dev, key);
    await tapTalk(dev.p);
    await dev.p.waitForFunction(() => !document.getElementById('sidePanel').hidden, null, { timeout: 8000 });
    await dev.p.waitForTimeout(400);
    const got = await dev.p.evaluate(() => ({ words: document.querySelectorAll('#sidePanel .talks li.wordRow').length, nothing: document.querySelector('#sidePanel .talks li.nothing')?.textContent || '' }));
    assert.equal(got.words, 0, width + ': 회원 트리에는 친구의 말이 안 보인다');
    assert.equal(got.nothing, '아직 댓글이 없어요', width + ': 회원 트리는 그대로 비어 보인다');
    assert.equal(count(), 0, width + ': 회원 트리에서는 자료를 불러 오지 않는다');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류가 없다');
    await dev.ctx.close();
  }
});

// #3185 ③ 자료 못 읽으면: 조용히 빈다 — 오류· 안내 없이 댓글 칸만 비어 보인다.
test('#3185 화면: words 자료를 못 읽으면 추천 트리 댓글 칸은 조용히 빈다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width });
    await g.ctx.route('**/v51/words.json', (r) => r.abort());
    await up(g, '/v51/tree?g=s3');
    await tapTalk(g.p);
    await g.p.waitForFunction(() => !document.getElementById('sidePanel').hidden, null, { timeout: 8000 });
    await g.p.waitForTimeout(600);
    const got = await g.p.evaluate(() => ({ words: document.querySelectorAll('#sidePanel .talks li.wordRow').length, nothing: document.querySelector('#sidePanel .talks li.nothing')?.textContent || '' }));
    assert.equal(got.words, 0, width + ': 자료 없이 단어 줄은 없다');
    assert.equal(got.nothing, '아직 댓글이 없어요', width + ': 조용히 빈다');
    assert.deepEqual(g.errors, [], width + ': 자료 못 읽어도 화면 오류가 없다');
    await g.ctx.close();
  }
});