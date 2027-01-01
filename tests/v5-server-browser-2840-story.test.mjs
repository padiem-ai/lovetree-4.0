// #2840 (2 연결) 러브트리 5.1 화면 시험 — 이야기.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 이야기 화면이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
// 아직 전용 주소가 없어 5.1 첫 화면이 열리는지로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { onRequest, rootVersionScript, DEFAULT_EDITION } from '../functions/index.js';
import { startV5Server, SITE, ROOT, REQUIRE, page, device, LANGS5, langPage, saveTree, launchV5BrowserWithYouTubeFake, bookmarkFile, bringAudit, bringId, bringPage, span, serverTrees, Down } from './helpers/v5-server-2840.mjs';
import { audit } from './helpers/v5-aihub-3184.mjs';
import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
import { mineRow } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3063 5.1 이야기: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    await dev.go('/v51/');
    await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('door').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(250);
    const got = await dev.p.evaluate(() => ({ first: !document.getElementById('door').hidden && !document.getElementById('myhome').hidden, door: document.getElementById('flow').hidden }));
    assert.deepEqual(got, { first: true, door: true }, width + ': 5.1 이야기 자리(아직 전용 화면이 없어 5.1 첫 화면)가 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 이야기 콘솔 오류 0');
    await dev.ctx.close();
  }
});

test('AI에게 묻기: 고른 화면 언어를 서버에 보낸다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  Object.assign(server.assist, { enabled: true, mode: 'ok', chunks: ['ok'], gap: 0 });
  for (const [lang, say] of [['ko', '이 트리 설명해 줘'], ['ja', 'このツリーを説明して']]) {
    const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await saveTree(dev, { name: '언어 ' + lang }), n = server.assist.asked.length;
    await dev.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=' + lang);
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof openAsk === 'function', null, { timeout: 20000 });
    await p.evaluate(() => openAsk()); await p.waitForFunction(() => globalThis.Ask51?.engine, null, { timeout: 8000 });
    await p.locator('#askInput').fill(say); await p.locator('#askInput').press('Enter');
    for (let i = 0; i < 80 && server.assist.asked.length === n; i += 1) await p.waitForTimeout(100);
    assert.equal(server.assist.asked.at(-1)?.locale, lang, lang + ': 화면 언어 그대로'); await dev.ctx.close();
  }
});
// ================= #3063 묶음 ㅁ: 러브트리 5.1 AI에게 묻기 (/v51/ask.js) =================
// 도우미 답은 시험 대역(tests/helpers/v5-server-2840.mjs 의 assist)이 흉내 낸다 — 진짜 모델을 부르지 않는다.
test('#3063 Mㅁ 5.1 AI에게 묻기: 흘러나옴·멈춤·끊김·다시 묻기·한도·꺼짐·손님·닫았다 열어도 남음·한글 조합 Enter·연달아 눌러도 한 번·이름 [적용] 전 저장 없음·되돌리기·글자로만·여섯 말 390/1366 넘침 0·누름 칸 44px·자판 올라올 때 입력칸 보임·키보드 초점·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const A = server.assist;
  const band = (patch = {}) => { Object.assign(A, { enabled: true, mode: 'ok', chunks: [], gap: 0 }, patch); };
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });
  const key = await saveTree(dev, { name: '물어보기 트리' });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof openAsk === 'function', null, { timeout: 20000 });
  await p.waitForTimeout(300);
  const logText = () => p.locator('#askLog').innerText();
  const askedCount = () => server.calls.filter((c) => c.path === '/api/ai-assist/ask').length;
  const lastSaid = () => p.locator('#askLog .akTurn.assistant').last();      // #3213 못 한 답도 대화의 한 줄이고 그 아래에 [다시 묻기]가 있다
  const idle = (n) => p.waitForFunction((n) => document.querySelectorAll('#askLog .akTurn.assistant').length === n && document.getElementById('askSend').ariaLabel === '보내기' && !document.querySelector('#askLog .crLine.on,#askLog .akDots'), n, { timeout: 8000 }), turns = () => p.locator('#askLog .akTurn.assistant').count();
  const backBtn = p.locator('#askLog button', { hasText: '아까 대화 이어서' });
  const titleNow = async () => (await server.workspace('subject-a'))?.doc?.trees?.find((x) => x.id === key)?.title;

  // 1) 여는 함수 하나(openAsk)로 열고, 답이 오는 대로 흘러나오며, HTML 로 넣지 않는다.
  band({ chunks: ['첫째 문장. ', '<b>굵게</b><img src=x onerror=window.__askXss=1> ', '**진한 말** ', '둘째 문장.'], gap: 320 });
  await p.evaluate(() => openAsk());
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.locator('#askLog .hub').waitFor({ timeout: 5000 }); await p.waitForFunction(() => Ask51.engine);
  assert.match(await p.locator('#askNote').textContent(), /AI가 틀릴 수 있어요/, '쓰기 전에 틀릴 수 있다는 것을 적는다');
  // #3184: 읽고 써야 하는 부탁만 AI 로 간다. 그 밖의 말은 순간 찾기로 간다(aihub 시험이 본다).
  await p.locator('#askInput').fill('이 트리 설명해 줘');
  const n0 = askedCount();
  await p.locator('#askInput').press('Enter');
  await p.waitForFunction(() => document.querySelector('#askLog .akTurn.assistant .akText')?.textContent.includes('첫째 문장.'), null, { timeout: 6000 });
  const mid = await logText();
  assert.ok(mid.includes('첫째 문장.'), '흘러나옴: 온 조각이 먼저 보인다');
  assert.equal(mid.includes('둘째 문장.'), false, '흘러나옴: 아직 안 온 조각은 없다');
  await p.waitForFunction(() => document.querySelector('#askLog .akTurn.assistant .akText')?.textContent.includes('둘째 문장.'), null, { timeout: 9000 });
  const done = await p.evaluate(() => ({
    text: document.querySelector('#askLog .akTurn.assistant .akText').textContent,
    imgs: document.querySelectorAll('#askLog img').length,
    bolds: [...document.querySelectorAll('#askLog .akText b')].map((b) => b.textContent),
    xss: window.__askXss || 0,
    dots: document.querySelectorAll('#askLog .akDots').length,
    turns: document.querySelectorAll('#askLog .akTurn').length,
  }));
  assert.equal(done.imgs, 0, '답은 HTML 로 넣지 않는다(태그가 글자로 남는다)');
  assert.ok(done.text.includes('<b>굵게</b>') && done.text.includes('<img'), '태그가 글자 그대로 보인다');
  assert.deepEqual(done.bolds, ['진한 말'], '굵게(**)만 굵은 글씨로 그린다');
  assert.equal(done.xss, 0, '답 속 글은 코드로 실행되지 않는다');
  assert.equal(done.dots, 0, '답이 다 오면 점이 사라진다');
  assert.deepEqual([done.turns, askedCount()], [2, n0 + 1], '물음 하나에 답 하나, ask 한 번');
  assert.equal(A.asked.at(-1).question, '이 트리 설명해 줘');
  assert.deepEqual(Object.keys(A.asked.at(-1).body).sort(), ['history', 'locale', 'question'], '스위치가 없으면 질문과 이 창의 대화만 보낸다');
  assert.equal(A.asked.at(-1).locale, 'ko');

  // 2) 멈춤: 받은 데까지 남기고 더 오지 않는다. #3213 디자인대로 보내기 단추가 답이 오는 동안 멈추기 단추가 된다.
  await idle(1); band({ chunks: ['하나 ', '둘 ', '셋 ', '넷'], gap: 500 });
  await p.locator('#askInput').fill('멈춰 볼 글 써 줘'); await p.locator('#askSend').click();
  await p.waitForFunction(() => [...document.querySelectorAll('#askLog .akTurn.assistant')].at(-1)?.textContent.includes('하나'), null, { timeout: 6000 });
  assert.equal(await p.locator('#askSend').getAttribute('aria-label'), '멈추기'); await p.locator('#askSend').click(); await idle(2);
  assert.match(await lastSaid().innerText(), /하나/, '받은 데까지 남는다'); await p.waitForTimeout(1200); assert.equal((await logText()).includes('넷'), false, '멈춘 뒤에는 더 오지 않는다');

  // 3) 한글을 조합하는 중의 Enter 로는 보내지 않는다. Shift+Enter 는 줄바꿈.
  band({ chunks: ['조합'], gap: 10 });
  await p.locator('#askInput').fill('조합중');
  const n1 = askedCount();
  await p.evaluate(() => {
    const el = document.getElementById('askInput');
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, keyCode: 229 }));
  });
  await p.waitForTimeout(350);
  assert.equal(askedCount(), n1, '한글 조합 중 Enter 로는 보내지 않는다');
  assert.equal(await p.locator('#askInput').inputValue(), '조합중', '글이 지워지지 않는다');
  await p.locator('#askInput').press('Shift+Enter');
  await p.waitForTimeout(200);
  assert.equal(askedCount(), n1, 'Shift+Enter 는 줄바꿈');

  // 4) Enter 를 연달아 눌러도 한 번만 보낸다.
  band({ chunks: ['한 번만'], gap: 150 });
  await p.locator('#askInput').fill('한 번만 글 써 줘');
  const n2 = askedCount();
  await p.evaluate(() => { const go = () => document.getElementById('askInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); go(); go(); go(); });
  await idle(3); await p.waitForTimeout(300);
  assert.equal(askedCount(), n2 + 1, '연달아 눌러도 한 번만 보낸다');

  // 5) 끊김 · 하루 한도: 물음은 대화에 남고, 쉬운 말로 알리고, [다시 묻기]로 같은 물음을 다시 보낸다.
  for (const [mode, q, want] of [['cut', '끊김 글 써 줘', /답을 가져오지 못했어요/], ['limited', '한도 글 써 줘', /지금은 질문이 많아요/]]) {
    const at = await turns(); band({ mode, chunks: ['끊기기 전'], gap: 20 });
    await p.locator('#askInput').fill(q); await p.locator('#askSend').click(); await idle(at + 1);
    assert.match(await lastSaid().innerText(), want); assert.equal(await p.locator('#askLog .akTurn.user').last().innerText(), q, '물음은 남는다');
    band({ chunks: [mode + ' 뒤 답'], gap: 10 }); await lastSaid().locator('.akActs button', { hasText: '다시 묻기' }).click();
    await p.waitForFunction((x) => document.getElementById('askLog').textContent.includes(x), mode + ' 뒤 답', { timeout: 8000 }); await idle(at + 1);
    assert.equal(want.test(await logText()), false, '다시 물어 성공하면 안내가 사라진다'); assert.equal(A.asked.at(-1).question, q, '다시 묻기는 같은 물음을 보낸다');
  }

  // 7) 도우미가 꺼짐: 다시 열 때 상태를 읽어 아래 한 줄에 적고, 보낼 때는 대화 길을 부르지 않는다.
  band({ enabled: false });
  await p.locator('#askClose').click();
  assert.equal(await p.locator('#askBox').isHidden(), true, '닫기 단추로 닫는다');
  await p.evaluate(() => { document.getElementById('seeShape').focus(); window.openAsk(); });
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.getElementById('askNote').textContent.includes('지어내지 않아요. 모아 둔 정보를 먼저 보고'), null, { timeout: 6000 });
  await backBtn.click();
  assert.ok((await logText()).includes('limited 뒤 답'), '닫았다 열면 첫 화면이고, 이번 대화는 [아까 대화 이어서] 로 돌아간다');
  const n3 = askedCount(), t3 = await turns();
  await p.locator('#askInput').fill('꺼짐 글 써 줘'); await p.locator('#askSend').click(); await idle(t3 + 1);
  assert.equal(askedCount(), n3, '꺼져 있으면 대화 길(/api/ai-assist/ask)을 부르지 않는다');
  assert.equal(/assist_off|\b503\b|\b429\b|gpt|claude|openai/i.test(await logText() + await p.locator('#askNote').textContent()), false, '오류 번호나 모델·회사 이름은 화면에 보이지 않는다');

  // 8) 키보드: 연 단추에 초점을 둔 채 열면 입력 칸에 초점이 가고, Escape 로 닫으면 연 자리로 돌아온다.
  band({ enabled: true, chunks: ['초점 답'], gap: 10 });
  await p.locator('#askClose').click();
  await p.evaluate(() => { document.getElementById('seeShape').focus(); window.openAsk(); });
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'askInput', null, { timeout: 6000 });
  await p.locator('#askInput').press('Escape');
  assert.equal(await p.locator('#askBox').isHidden(), true, 'Escape 로 닫는다');
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), 'seeShape', '연 단추로 초점이 돌아온다');

  // 9) 이름 붙이기: 먼저 보여 주고 [적용] 전에는 저장하지 않는다. [적용] 뒤 [되돌리기]로 되돌린다.
  band({ chunks: ['여상이의 ', '봄날'], gap: 10 });
  await p.evaluate(() => openAsk());
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => Ask51.engine); const n4 = askedCount();
  await p.locator('#askInput').fill('이 트리 이름 지어 줘'); await p.locator('#askSend').click();      // #3213 디자인에 없는 칩 대신 말로 부탁한다
  await p.locator('#askLog .akActs button', { hasText: '보내기' }).waitFor();
  const shown = (await lastSaid().innerText()); assert.match(shown, /트리 이름: 물어보기 트리 · 순간 \d+개/, '보낼 글을 먼저 보여 준다');
  assert.equal(askedCount(), n4, '보여 주기만 하고 아직 보내지 않는다');
  await p.locator('#askLog .akActs button', { hasText: '보내기' }).click();
  await p.locator('#askLog .akOffer b').waitFor({ timeout: 8000 });
  assert.equal(await p.locator('#askLog .akOffer b').textContent(), '여상이의 봄날');
  for (const line of A.asked.at(-1).question.split('\n').filter(Boolean)) assert.ok(shown.includes(line), '보여 준 글 그대로만 보낸다: ' + line);
  assert.deepEqual(Object.keys(A.asked.at(-1).body).sort(), ['history', 'locale', 'question']);
  assert.equal(await titleNow(), '물어보기 트리', '적용 전에는 저장하지 않는다');
  assert.equal(await p.locator('#treeName').textContent(), '물어보기 트리', '적용 전에는 화면 이름도 그대로');
  assert.equal(server.calls.filter((c) => c.path === '/api/shares').length, 0, '저절로 공유하지 않는다');
  assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key }))?.visibility, 'public', '저절로 공개하지 않는다');
  // 누름 칸 44px · 넘침 0 (제안 카드가 열린 1366)
  await p.mouse.move(0, 0);
  await audit(p, '이름 제안');
  await p.locator('#askLog .akOffer .akYes').click();
  await p.waitForFunction(() => document.getElementById('treeName').textContent === '여상이의 봄날', null, { timeout: 8000 });
  assert.equal(await titleNow(), '여상이의 봄날', '적용을 누르면 그때 저장한다');
  await p.waitForFunction(() => document.getElementById('toast').textContent.includes('이름을 바꿨어요'), null, { timeout: 6000 });
  await p.locator('#toast button').click();
  await p.waitForFunction(() => document.getElementById('treeName').textContent === '물어보기 트리', null, { timeout: 8000 });
  assert.equal(await titleNow(), '물어보기 트리', '되돌리기로 원래 이름이 돌아온다');
  await p.waitForFunction(() => document.getElementById('toast').textContent.includes('이름을 되돌렸어요'), null, { timeout: 6000 });

  // 10) 휴대폰(390): 자판이 올라와도 입력 칸과 보내기 단추가 화면 안에 보이고, 누름 칸 44px·넘침 0.
  band({ chunks: ['휴대폰 답'], gap: 10 });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200);
  await p.locator('#askInput').focus();
  await p.locator('#askInput').fill('휴대폰 설명해 줘');
  await p.setViewportSize({ width: 390, height: 430 });
  await settleRects(p, ['#askBox', '#askInput', '#askSend'], { label: '390×430 묻기 창 자리' });
  const kb = await p.evaluate(() => {
    const r = document.getElementById('askInput').getBoundingClientRect(), s = document.getElementById('askSend').getBoundingClientRect(), b = document.getElementById('askBox').getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, send: s.bottom, boxTop: b.top, boxBottom: b.bottom, inner: innerHeight, over: document.getElementById('askBox').scrollWidth - document.getElementById('askBox').clientWidth };
  });
  assert.ok(kb.top >= 0 && kb.bottom <= kb.inner + 0.5, '자판이 올라와도 입력 칸이 화면 안에 보인다 ' + JSON.stringify(kb));
  assert.ok(kb.send <= kb.inner + 0.5, '보내기 단추도 화면 안에 보인다 ' + JSON.stringify(kb));
  assert.ok(kb.over <= 0, '390 묻기 창 가로 넘침 ' + kb.over);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200);
  await p.mouse.move(0, 0);
  await audit(p, '휴대폰');
  // 일부러 만든 한도(429)·꺼짐(503) 응답은 브라우저가 'Failed to load resource' 한 줄로 적는다 — 그 줄 말고는 오류 0.
  const realErrors = dev.errors.filter((e) => !/Failed to load resource: the server responded with a status of (429|503)/.test(e));
  assert.deepEqual(realErrors, [], '1366·390 묻기 창: 화면·콘솔 오류 0');
  await dev.ctx.close();

  // 11) 여섯 말 × 390·1366: 창이 넘치지 않고 화면 오류 0
  const six = await langPage(browser, server.origin, 'ko');
  for (const lang of LANGS5) {
    band({ chunks: ['답이에요.'], gap: 5 });
    await six.go('/v51/?lang=' + lang);
    await six.p.waitForFunction(() => typeof openAsk === 'function' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await six.p.evaluate(() => openAsk());
    await six.p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
    await six.p.evaluate(() => document.getElementById('askNew').click());
    await six.p.locator('#askInput').fill('explain this');
    await six.p.locator('#askSend').click();
    await six.p.waitForFunction(() => document.querySelectorAll('#askLog .akTurn.assistant .akText').length === 1 && document.querySelectorAll('#askLog .akDots').length === 0, null, { timeout: 8000 });
    for (const width of [1366, 390]) {
      await six.p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await settle(six.p, () => {
        const b = document.getElementById('askBox'), l = document.getElementById('askLog'), f = document.getElementById('askForm'); if (!b || !l || !f) return null;
        const out = []; for (const e of [b, l, f]) { const q = e.getBoundingClientRect(); out.push(q.left, q.top, q.width, q.height); }
        out.push(b.scrollWidth - b.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
        return out;
      }, null, { label: lang + ' ' + width + ' 묻기 창 자리' });
      const over = await six.p.evaluate(() => {
        const b = document.getElementById('askBox'), br = b.getBoundingClientRect(), out = [];
        for (const el of b.querySelectorAll('*')) { const r = el.getBoundingClientRect(); if (r.width && (r.right > br.right + 1 || r.left < br.left - 1)) out.push((el.className || el.tagName) + ''); }
        return { box: b.scrollWidth - b.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: out.slice(0, 3) };
      });
      assert.ok(over.box <= 0, lang + ' ' + width + ': 묻기 창 가로 넘침 ' + over.box);
      assert.ok(over.doc <= 0, lang + ' ' + width + ': 화면 가로 넘침 ' + over.doc);
      assert.deepEqual(over.out, [], lang + ' ' + width + ': 창 밖으로 넘친 것 0');
    }
  }
  assert.deepEqual(six.errors, [], '여섯 말 묻기 창: 화면 오류 0');
  await six.ctx.close();

  // 12) 손님: AI 가 켜져 있으면 로그인 안내가 먼저다(디자인 11판). 도우미 길은 부르지 않는다.
  const g = await page(browser, server.origin, { width: 390 });
  const gCalls = []; g.p.on('request', (r) => { if (r.url().includes('/api/ai-assist/ask')) gCalls.push(r.url()); });
  await g.go('/v51/');
  await g.p.waitForFunction(() => typeof openAsk === 'function' && typeof Store === 'object', null, { timeout: 20000 });
  await g.p.evaluate(() => openAsk());
  await g.p.locator('#join[open]').waitFor({ timeout: 10000 }); assert.equal(await g.p.evaluate(() => Ask51.on), false);
  assert.deepEqual(gCalls, [], '손님은 묻는 길을 부르지 않는다');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// #3094: 묻기 창의 대화는 회원마다 따로다. 나가기·회원 바뀜·로그인 풀림·다른 탭에서 나가기에 모두 지워지고, 트리는 켠 사람의 공개 사본만 보낸다.
test('#3094 5.1 묻기 창 개인정보: 회원 A 의 글이 B 의 화면·저장소·요청에 0, 흘러나오는 중 나가기, 확인 전에는 안 그림, 로그인 풀림, 다른 탭 나가기, 스위치 꺼짐·켜짐의 요청 본문', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  let slowWho = 0;
  const server = await startV5Server({ root: SITE, delay: (path) => (path === '/api/subject' ? slowWho : 0) });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const A = server.assist, asked = () => A.asked.length;
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await saveTree(dev, { name: '공개할 트리', memo: '메모-비밀' });
  const up = (q, nick) => q.waitForFunction((nick) => typeof openAsk === 'function' && typeof Store === 'object' && Store.nick === nick && !!document.getElementById('aiGo'), nick, { timeout: 20000 });
  const open = async (q) => { await q.locator('#aiGo').click(); await q.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 }); };
  const ask = async (q, text) => { const n = asked(), m = await q.locator('#askLog .akTurn.assistant').count(); await q.locator('#askInput').fill(text + ' 글 써 줘'); await q.locator('#askSend').click(); await q.waitForFunction((m) => document.querySelectorAll('#askLog .akTurn.assistant').length > m && document.getElementById('askSend').ariaLabel === '보내기' && !document.querySelector('#askLog .crLine.on,#askLog .akDots'), m, { timeout: 9000 }); assert.equal(asked(), n + 1, text + ': 한 번 보낸다'); };
  // 묻기 창 어디에도(화면·입력 칸·저장소) 그 글이 없다
  const left = (q, word) => q.evaluate((word) => [document.getElementById('askBox').textContent, document.getElementById('askInput').value, JSON.stringify({ ...sessionStorage })].map((s) => s.includes(word)), word);
  const NONE = [false, false, false], login = (as) => dev.go('/auth/login?next=%2Fv51%2F&as=' + as);
  const cleared = (q, tag) => q.waitForFunction(() => document.getElementById('askBox').hidden && !document.querySelector('#askLog .akTurn') && !document.getElementById('askInput').value, null, { timeout: 6000 }).catch(() => assert.fail(tag + ': 대화가 남아 있다'));

  // 1) A 의 대화 → 새로 고침: 회원이 확인되기 전에는 옛 대화를 그리지 않는다.
  Object.assign(A, { chunks: ['A답-비밀'], gap: 5 });
  await login('subject-a'); await up(p, 'tester_a'); await open(p); await ask(p, 'A질문-비밀');
  assert.equal(await p.locator('#aiGo').getAttribute('aria-expanded'), 'true', '[AI] 는 창이 열려 있음을 알린다');
  // #3213 지난 대화는 이 기기에 회원마다 따로 남는다. 누구 것인지는 내부 번호로만 적는다.
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('askChats'))), ['lt72.askChats.subject-a']);
  slowWho = 900; await dev.go('/v51/'); await up(p, 'tester_a'); await open(p); const backBtn = p.locator('#askLog button', { hasText: '아까 대화 이어서' });
  assert.equal(await backBtn.count(), 0, '확인 전에는 하던 대화가 있다고도 하지 않는다');
  await backBtn.click({ timeout: 6000 }); assert.match(await p.locator('#askLog').textContent(), /A답-비밀/, '같은 회원이면 이어서 보인다');
  slowWho = 0;

  // 2) 답이 흘러나오는 중에 나가기 → 같은 탭에서 B 로 로그인
  Object.assign(A, { chunks: ['A앞-비밀 ', 'A늦은답-비밀 ', '끝'], gap: 700 });
  await p.locator('#askInput').fill('A둘째-비밀 글 써 줘'); await p.locator('#askSend').click();
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('A앞-비밀'), null, { timeout: 6000 });
  await p.locator('#askInput').fill('A쓰던글-비밀');
  await p.evaluate(() => Store.leave().then(() => LT.swap('/')));
  await cleared(p, '흘러나오는 중 나가기'); await p.waitForTimeout(1800);
  assert.deepEqual(await left(p, '비밀'), NONE, '늦게 온 답도 들어오지 않는다');
  Object.assign(A, { chunks: ['B답'], gap: 5 });
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await p.locator('#askPast').click(); await p.locator('.akPast').waitFor(); assert.deepEqual(await left(p, '비밀'), NONE, 'B 의 지난 대화에 A 의 것 0'); await ask(p, 'B질문');
  assert.deepEqual(await left(p, '비밀'), NONE, 'B 의 화면·저장소에 A 의 글 0');
  assert.equal(A.asked.at(-1).subject, 'subject-b'); assert.equal(JSON.stringify(A.asked.at(-1).body).includes('비밀'), false, 'B 의 요청 본문에 A 의 글 0'); assert.deepEqual(A.asked.at(-1).history, []);
  // 누구 것인지 적히지 않은 예전 기록도 버린다.
  await p.evaluate(() => sessionStorage.setItem('ask51.chat.v1', JSON.stringify({ turns: [{ role: 'user', text: '옛기록-비밀' }] })));
  await dev.go('/v51/'); await up(p, 'tester_b'); await open(p); await ask(p, 'B둘째');
  assert.deepEqual(await left(p, '비밀'), NONE, '표시 없는 기록은 버린다'); assert.equal(JSON.stringify(A.asked.at(-1).body).includes('비밀'), false);

  // 3) 다른 탭에서 나가기: 이 탭의 대화도 곧바로 지워진다.
  const tab = await dev.ctx.newPage(); await tab.goto(server.origin + '/v51/'); await up(tab, 'tester_b');
  await p.locator('#askInput').fill('B쓰던글'); await tab.evaluate(() => Store.leave());
  await cleared(p, '다른 탭에서 나가기'); await tab.close();

  // 4) 로그인 풀림(401): 보내기 직전에 알아채 보내지 않고 지운다.
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await ask(p, 'B셋째');
  await dev.ctx.clearCookies(); let n = asked();
  await p.locator('#askInput').fill('B넷째 글 써 줘'); await p.locator('#askSend').click();
  await cleared(p, '로그인 풀림'); assert.equal(asked(), n, '로그인이 풀리면 보내지 않는다');

  // 5) 다른 탭에서 말없이 회원이 바뀜: 앞사람의 창에서는 보내지 않고, 다시 열면 화면을 새로 읽는다.
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await ask(p, 'B다섯째');
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]); n = asked();
  await p.locator('#askInput').fill('B여섯째 글 써 줘'); await p.locator('#askSend').click();
  await cleared(p, '회원 바뀜'); assert.equal(asked(), n, '바뀐 회원으로 보내지 않는다');
  await p.locator('#aiGo').click(); await up(p, 'tester_a');

  // 6) 스위치: 서버 설정이 꺼져 있으면 없고, 켜져 있어도 처음에는 꺼짐 — 질문만 보낸다.
  const PLAIN = ['history', 'locale', 'question'], keys = () => Object.keys(A.asked.at(-1).body).sort();
  const see = async () => { await p.waitForFunction((key) => TreePage.tree?.key === key || !!TreePage.tree, key, { timeout: 20000 }); await open(p); };
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see();
  await ask(p, '설정 꺼짐'); await p.locator('#askInput').fill('적는 중'); await p.locator('#askTaste').waitFor(); assert.equal(await p.locator('#askSee').isHidden(), true, '서버 설정이 꺼져 있으면 켜는 자리도 없다'); assert.deepEqual(keys(), PLAIN);
  A.screen = true;
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see(); await p.waitForFunction(() => Ask51.engine); await p.locator('#askInput').fill('적는 중'); await p.locator('#askSee').waitFor({ timeout: 6000 });
  assert.equal(await p.locator('#askSee').getAttribute('aria-pressed'), 'false', '처음에는 꺼짐'); await ask(p, '켜지 않음'); assert.deepEqual(keys(), PLAIN, '꺼져 있으면 질문만');
  await p.locator('#askInput').fill('적는 중'); await p.locator('#askSee').click(); await ask(p, '노을 하나'); assert.deepEqual(keys(), PLAIN, '켜도 공개하지 않은 트리는 보내지 않는다');
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  await p.evaluate(async (key) => { await account.saveTreeExtrasStrict(key, { looks: { dayNotes: { '2026-12-05': [{ t: '날짜메모지비밀', c: 0 }] } } }); }, key);
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see(); await p.waitForFunction(() => Ask51.engine); await p.locator('#askInput').fill('적는 중'); await p.waitForFunction(() => document.getElementById('askSee').getAttribute('aria-pressed') === 'true', null, { timeout: 6000 });      // #3213 켠 것은 이 기기에 회원마다 기억한다
  await ask(p, '노을 둘');
  const wire = A.asked.at(-1).body;
  assert.deepEqual([wire.screen_context.screen, wire.screen_context.items[0].title, wire.screen_refs[0].shareId], ['tree', '공개할 트리', shareId], '켜면 공개한 트리의 이름');
  const now = await p.evaluate(() => TreePage.now?.momentKey || ''); if (now) assert.equal(wire.screen_refs[1]?.momentId, now, '지금 순간');
  const notes = await p.evaluate(() => TreePage.tree.moments.flatMap((m) => [m.note, m.memo]).filter(Boolean));
  assert.ok(notes.includes('메모-비밀'), '시험 트리에 메모가 있다');
  for (const s of notes) assert.equal(JSON.stringify(wire).includes(s), false, '한마디와 메모는 보내지 않는다: ' + s);
  assert.equal(JSON.stringify(wire).includes('날짜메모지비밀'), false, '달력의 날짜 메모지도 보내지 않는다');
  assert.equal(JSON.stringify(wire).includes('dayNotes'), false, '날짜 메모지 칸도 보내지 않는다');
  await p.locator('#askInput').fill('적는 중'); await p.locator('#askSee').click(); await ask(p, '노을 넷'); assert.deepEqual(keys(), PLAIN, '끄면 다시 질문만');
  // 남의 공개 트리: 켜도 공개 사본의 글만, 메모는 없다.
  await login('subject-b'); await up(p, 'tester_b'); await dev.go('/v51/tree?t=' + shareId); await up(p, 'tester_b'); await see();
  await p.waitForFunction(() => Ask51.engine); await p.locator('#askInput').fill('적는 중'); await p.locator('#askSee').waitFor({ timeout: 6000 }); assert.equal(await p.locator('#askSee').getAttribute('aria-pressed'), 'false', '켠 것도 회원을 따라가지 않는다');
  await p.locator('#askSee').click(); await ask(p, '노을 셋');
  assert.equal(A.asked.at(-1).body.screen_context.items[0].title, '공개할 트리'); assert.equal(JSON.stringify(A.asked.at(-1).body).includes('메모-비밀'), false, '남의 메모는 보내지 않는다');
  
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});

test('#3135 공유 흐름: 받는 길이 실패해도 5.1 첫 화면이 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: ROOT + 'public', people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 });
  dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
  await dev.p.route('**/api/share-flow', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false}' }));
  await dev.go('/v51/');
  await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('door').hidden, null, { timeout: 20000 });
  await dev.p.waitForFunction(() => typeof globalThis.ltShareFlow?.scan === 'function', null, { timeout: 20000 });
  await dev.p.evaluate(() => { globalThis.ltShareFlow.scan(); });
  await dev.p.waitForTimeout(300);
  const open = await dev.p.evaluate(() => document.getElementById('flow').hidden && !document.getElementById('door').hidden);
  assert.equal(open, true, '받는 길이 실패해도 첫 화면이 열려 있다');
  assert.deepEqual(dev.errors, [], '콘솔 오류 0');
  await dev.ctx.close();
});

// ================= #3063 5.1 북마크 가져오기: 네 브라우저 방법 · 여러 줄 붙여넣기 · 나눠 보기 =================
const titledBookmarkFile = () => {
  const link = (i, title) => `<DT><A HREF="https://www.youtube.com/watch?v=titl${String(i).padStart(7, '0')}" ADD_DATE="${Math.floor(new Date(2023 + Math.floor(i / 20), 5, 1 + (i % 20), 12).getTime() / 1000)}">${title} - YouTube</A>\n`;
  let n = 0;
  const groups = [['무대 모음', Array.from({ length: 20 }, (_, i) => '무대 직캠 ' + i)], ['웃긴 영상', Array.from({ length: 20 }, (_, i) => '웃긴 예능 ' + i)], ['그냥 모음', Array.from({ length: 20 }, (_, i) => '그냥 영상 ' + i)]];
  const body = groups.map(([folder, titles]) => `<DT><H3 ADD_DATE="1700000000">${folder}</H3>\n<DL><p>\n${titles.map((t) => link(n++, t)).join('')}</DL><p>\n`).join('');
  const html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n<DT><H3 PERSONAL_TOOLBAR_FOLDER="true">북마크바</H3>\n<DL><p>\n' + body + '</DL><p>\n</DL><p>\n';
  return { name: 'bookmarks_title.html', mimeType: 'text/html', buffer: Buffer.from(html, 'utf8') };
};

test('#3063 5.1 북마크: 네 브라우저 방법·휴대폰 안내·여러 줄 붙여넣기(1,000줄)·나눠 보기(폴더별·분야별·낱말별·해마다) — 320·360·390·768·844×390·1366, 44px·대비 4.5·키보드·닫으면 연 단추', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors } = await bringPage(browser, server, { width: 390 });
  const clipped = () => p.evaluate(() => [...document.querySelectorAll('#bring button')].filter((b) => b.getClientRects().length && (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 2)).map((b) => 'clip ' + b.className + ' ' + b.textContent.slice(0, 16)));
  const contrast = (sels) => p.evaluate((sels) => {
    const parse = (s) => {
      let m = s.match(/rgba?\(([^)]+)\)/);
      if (m) { const q = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return { r: q[0], g: q[1], b: q[2], a: q[3] === undefined ? 1 : q[3] }; }
      m = s.match(/color\(srgb ([^)]+)\)/);
      if (m) { const q = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return { r: q[0] * 255, g: q[1] * 255, b: q[2] * 255, a: q[3] === undefined ? 1 : q[3] }; }
      return null;
    };
    const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (el) => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) layers.push(c); }
      let bg = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i -= 1) { const f = layers[i]; bg = { r: f.r * f.a + bg.r * (1 - f.a), g: f.g * f.a + bg.g * (1 - f.a), b: f.b * f.a + bg.b * (1 - f.a), a: 1 }; }
      const fg = parse(getComputedStyle(el).color), f = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
      const a = lum(f), b = lum(bg);
      return +(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))).toFixed(2);
    };
    return sels.map((sel) => { const el = document.querySelector(sel); return [sel, el ? ratio(el) : 0]; });
  }, sels);

  // 1) 휴대폰(390)은 폰에서 되는 길만 보여 준다(디자인 11판): 재생목록 통째로 → 주소 여러 개 붙여넣기 → 컴퓨터에서 하라는 안내 → 파일 고르기.
  await p.evaluate(() => document.getElementById('spMore').focus());
  await p.keyboard.press('Enter'); await p.evaluate(() => document.getElementById('bringGo').focus());
  await p.keyboard.press('Enter');
  await p.locator('#bring .brPhone').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#bring').evaluate((d) => d.open), true, '키보드로 연다');
  assert.equal(await p.locator('#bring .brTabs').count(), 0, '휴대폰에는 Ctrl 안내를 두지 않는다');
  assert.deepEqual(await p.locator('#bring .brPhone>button').allTextContents(), ['유튜브 재생목록 통째로', '유튜브 주소 여러 개 붙여넣기'], '폰에서 되는 길 두 가지');
  assert.match(await p.locator('#bring .brPhone p').textContent(), /컴퓨터에서 러브트리를 열면 폴더째 옮겨져요/, '컴퓨터에서 하라는 안내');
  assert.equal(await p.locator('#bring .brPhoneFile').isVisible(), true, '북마크 파일이 폰에 있으면 고르는 길도 있다');
  assert.equal(await p.locator('#bring .brPhoneFile input[type=file]').count(), 1, '고르면 그 파일을 읽는다');
  assert.deepEqual(await bringAudit(p), [], '390 휴대폰 화면: 44px·넘침 0');
  for (const [sel, ratio] of await contrast(['#bring .brPhone>button', '#bring .brPhone p'])) assert.ok(ratio >= 4.5, sel + ' 대비 ' + ratio);
  // 컴퓨터 화면: 네 브라우저 단추로 방법을 차례로 보고, 붙여넣기 단추도 있다.
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(150);
  await p.evaluate(() => document.getElementById('spMore').focus());
  await p.keyboard.press('Enter'); await p.evaluate(() => document.getElementById('bringGo').focus());
  await p.keyboard.press('Enter');
  await p.locator('#bring .brTabs').waitFor({ timeout: 10000 });
  assert.deepEqual(await p.locator('#bring .brTabs button').allTextContents(), ['크롬', '엣지', '파이어폭스', '사파리']);
  assert.equal(await p.locator('#bring .brTabs button[aria-pressed=true]').textContent(), '크롬', '크롬 기기에서는 크롬을 먼저 보여준다');
  for (let i = 0; i < 4; i += 1) {
    await p.locator('#bring .brTabs button').nth(i).click();
    assert.equal(await p.locator('#bring .brTabs button[aria-pressed=true]').count(), 1);
    assert.equal(await p.locator('#bring .brHows>.brHow.on li').count(), 3, '브라우저마다 세 단계');
  }
  await p.locator('#bring .brTabs button').nth(1).click();
  assert.match(await p.locator('#bring .brHows>.brHow.on').innerText(), /즐겨찾기 내보내기/, '엣지 방법');
  await p.locator('#bring .brTabs button').nth(2).click();
  assert.match(await p.locator('#bring .brHows>.brHow.on').innerText(), /북마크를 HTML로 내보내기/, '파이어폭스 방법');
  await p.locator('#bring .brTabs button').nth(3).click();
  assert.match(await p.locator('#bring .brHows>.brHow.on').innerText(), /압축을 풀고/, '사파리 방법');
  assert.equal(await p.locator('#bring .brPhone').count(), 0, '컴퓨터에는 휴대폰 안내가 없다');
  assert.match(await p.locator('#bring .brMany').textContent(), /유튜브 주소 여러 줄 붙여넣기/);
  for (const [sel, ratio] of await contrast(['#bring .brTabs button[aria-pressed=true]', '#bring .brTabs button:not([aria-pressed=true])', '#bring .brMany', '#bring .brHows>.brHow.on li'])) assert.ok(ratio >= 4.5, sel + ' 대비 ' + ratio);
  // 키보드 Tab 은 창 안에 머물고, Escape 로 닫으면 연 단추로 돌아간다.
  for (let i = 0; i < 6; i += 1) { await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => !!document.activeElement?.closest('#bring')), true, 'Tab ' + i + ' 은 창 안'); }
  await p.keyboard.press('Escape');
  await p.waitForTimeout(120);
  assert.equal(await p.locator('#bring').evaluate((d) => d.open), false, 'Escape 로 닫는다');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'spMore', '닫으면 연 단추로 간다');

  // 2) 여러 줄 붙여넣기: 1,000줄 + 같은 영상 1 + 못 읽는 줄 2. 멈추지 않고 한 번에 읽는다.
  await p.locator('#spMore').click(); await p.locator('#bringGo').click();
  await p.locator('#bring .brMany').click();
  await p.locator('#bring .brPaste').waitFor();
  const pasted = span(0, 999).map((i) => 'https://www.youtube.com/watch?v=' + bringId(i)).join('\n') + '\nhttps://www.youtube.com/watch?v=' + bringId(0) + '\n그냥 메모\nhttps://example.com';
  await p.locator('#bring .brPaste').fill(pasted);
  const began = Date.now();
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brList').waitFor({ timeout: 15000 });
  const pasteMs = Date.now() - began;
  assert.ok(pasteMs < 5000, '1,000줄 붙여넣기 ' + pasteMs + 'ms');
  assert.equal((await p.locator('#bring .brInfo').textContent()).replace(/\s/g, ''), '1,000개선택한번에1,000개까지', '같은 영상은 한 번만: 1,000개');
  assert.equal(await p.locator('#bring .brLeft').textContent(), '읽지 못한 줄 2개', '못 읽은 줄을 알린다');
  assert.equal(await p.locator('#bring .brTxt b').first().textContent(), '붙여 넣은 영상');
  assert.deepEqual(await bringAudit(p), [], '390 붙여넣기 결과: 44px·넘침 0');
  // 닫고 파일로 나눠 보기
  await p.locator('#bring header .round').last().click();
  await p.waitForTimeout(100);
  await p.locator('#spMore').click(); await p.locator('#bringGo').click();
  await p.locator('#bring input[type=file]').setInputFiles(titledBookmarkFile());
  await p.locator('#bring .brYears').waitFor({ timeout: 15000 });
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brList').waitFor();
  const titles = () => p.locator('#bring .brTxt b').allTextContents();
  const totals = () => p.evaluate(() => [...document.querySelectorAll('#bring .brItem .brTxt small')].map((s) => Number(((s.textContent.match(/^([\d,]+)개/) || [])[1] || '0').replace(/,/g, ''))));
  const splitNames = await p.locator('#bring .brBy button').allTextContents();
  assert.deepEqual(splitNames, ['폴더별', '분야별', '낱말별', '해마다'], '나눠 보기 네 가지');
  assert.equal(await p.locator('#bring .brBy button[aria-pressed=true]').textContent(), '폴더별');
  assert.deepEqual(await titles(), ['무대 모음', '웃긴 영상', '그냥 모음']);
  assert.deepEqual(await totals(), [20, 20, 20], '폴더별 합 60');
  // 분야별: 키보드 Enter 로 고르고 초점이 그 단추에 남는다.
  await p.locator('#bring .brBy button').nth(1).focus();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => document.activeElement?.textContent), '분야별', '고른 나눔 단추에 초점');
  assert.deepEqual(await titles(), ['무대 · 직캠', '예능 · 웃긴 영상', '그 밖에'], '분야별: 어디에도 안 든 것은 그 밖에');
  assert.deepEqual(await totals(), [20, 20, 20], '분야별 합 60');
  assert.equal(await p.locator('#bring .brInfo').textContent(), '0개 선택한 번에 1,000개까지', '나눔을 바꾸면 고름을 새로 한다');
  for (const [sel, ratio] of await contrast(['#bring .brBy button[aria-pressed=true]', '#bring .brBy button:not([aria-pressed=true])'])) assert.ok(ratio >= 4.5, sel + ' 대비 ' + ratio);
  await p.locator('#bring .brBy button').nth(2).click();
  await p.waitForTimeout(120);
  assert.deepEqual(await titles(), ['웃긴', '그 밖에'], '낱말별: 제목 글자로 나눈다');
  assert.deepEqual(await totals(), [20, 40], '낱말별 합 60');
  await p.locator('#bring .brBy button').nth(3).click();
  await p.waitForTimeout(120);
  assert.deepEqual(await titles(), ['2025년', '2024년', '2023년'], '해마다');
  assert.deepEqual(await totals(), [20, 20, 20], '해마다 합 60');
  assert.equal(/\bAI\b/.test(await p.locator('#bring').innerText()), false, 'AI 라고 적지 않는다');
  // 3) 너비별 배치: 잘림·겹침·넘침 0, 누름 칸 44px.
  const WIDTHS = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 900]];
  for (const [w, h] of WIDTHS) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(120);
    assert.deepEqual([...await bringAudit(p), ...await clipped()], [], w + 'x' + h + ' 나눠 보기');
  }
  // 고르기 → 폴더별 목록으로 돌아가 파일 고르기·붙여넣기 화면도 너비마다 확인한다.
  await p.locator('#bring .brBy button').nth(0).click();
  await p.locator('#bring header .round').first().click();
  await p.locator('#bring .brTabs').waitFor();
  for (const [w, h] of WIDTHS) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(100);
    assert.deepEqual([...await bringAudit(p), ...await clipped()], [], w + 'x' + h + ' 파일 고르기');
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#bring .brMany').click();
  await p.locator('#bring .brPaste').waitFor();
  for (const [w, h] of WIDTHS) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(100);
    assert.deepEqual([...await bringAudit(p), ...await clipped()], [], w + 'x' + h + ' 붙여넣기');
  }
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), [], '화면 오류 0');
  await p.context().close();
});

// ================= #3063 5.1 북마크 담는 나무: 실제로 담은 수만큼 · 움직임 줄이면 숫자만 · 그만두기 =================
test('#3063 5.1 북마크 담는 나무: 실제 담긴 수만큼 자라고(가짜 진행 0), 움직임 줄이면 숫자만, 그만두면 담은 것 남기고 몇 개 담았는지 말한다 (1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const login = async (reduced) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: reduced ? 'reduce' : 'no-preference', deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
    const pg = await ctx.newPage();
    const errs = [];
    pg.on('pageerror', (e) => errs.push(String(e)));
    pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await pg.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await pg.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await pg.goto(server.origin + '/v51/space', { waitUntil: 'load' });
    await pg.waitForFunction(() => Store.nick && !document.getElementById('space').hidden);
    return { ctx, p: pg, errs };
  };
  const big = (a, b) => bookmarkFile('chrome', [[['큰 폴더'], ...span(a, b)]]);
  const goal = async (pg, file) => {
    await pg.locator('#spMore').click(); await pg.locator('#bringGo').click();
    await pg.locator('#bring input[type=file]').setInputFiles(file);
    await pg.locator('#bring :is(.brYears,.brList)').first().waitFor({ timeout: 20000 });
    if (await pg.locator('#bring .brYears').count()) await pg.locator('#bring .brGo').click();
    await pg.locator('#bring .brList').waitFor({ timeout: 15000 });
    await pg.locator('#bring .brGo').click();
    await pg.locator('#bring .brNames input').waitFor({ timeout: 15000 });      // 새 폴더가 하나여도 담을 곳을 한 번 묻는다(11판)
    await pg.locator('#bring .brGo').click();
  };
  const waitPatch = async (pg, n) => { for (let i = 0; i < 120; i += 1) { if (patches >= n) return; await pg.waitForTimeout(50); } assert.fail('저장 요청이 시작되지 않았다'); };
  let patches = 0, delays = {};

  // 1) 보통 움직임: 600개를 두 차례(500+100)로 담는다. 첫 차례 전에는 0, 첫 차례 뒤에는 500/600 과 나무 6칸.
  const a = await login(false);
  await a.p.route('**/api/workspace', async (route) => {
    if (route.request().method() === 'PATCH') { const n = (patches += 1); const ms = delays[n] || 0; if (ms) await new Promise((r) => setTimeout(r, ms)); }
    await route.continue();
  });
  delays = { 1: 1000, 2: 1600 }; patches = 0;
  await goal(a.p, big(0, 599));
  await a.p.locator('#bring .brWait').waitFor({ timeout: 15000 });
  const early = await a.p.evaluate(() => ({ h3: document.querySelector('#bring .brWait h3')?.textContent, on: document.querySelectorAll('#bring .sprout i.on').length, most: document.querySelector('#bring .sprout')?.most }));
  assert.deepEqual(early, { h3: '담는 중 · 0 / 600', on: 0, most: 7 }, '아직 담기 전: 가짜 진행 0');
  await a.p.waitForFunction(() => document.querySelector('#bring .brWait h3')?.textContent.includes('500 / 600'), null, { timeout: 15000 });
  const mid = await a.p.evaluate(() => ({ h3: document.querySelector('#bring .brWait h3')?.textContent, on: document.querySelectorAll('#bring .sprout i.on').length, most: document.querySelector('#bring .sprout')?.most }));
  assert.deepEqual(mid, { h3: '담는 중 · 500 / 600', on: 6, most: 7 }, '실제로 담긴 500개만큼 6칸');
  assert.deepEqual(await bringAudit(a.p), [], '1366 담는 중: 44px·넘침 0');
  await a.p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  assert.ok((await serverTrees(server)).some((x) => x.moments?.length === 600), '600개를 모두 담았다');

  // 2) 움직임을 줄이는 설정: 나무 없이 숫자만 보인다.
  const r = await login(true);
  await r.p.route('**/api/workspace', async (route) => {
    if (route.request().method() === 'PATCH') { const n = (patches += 1); const ms = delays[n] || 0; if (ms) await new Promise((x) => setTimeout(x, ms)); }
    await route.continue();
  });
  delays = { 1: 900 }; patches = 0;
  await r.p.locator('#spMore').click(); await r.p.locator('#bringGo').click();
  await r.p.locator('#bring input[type=file]').setInputFiles(bookmarkFile('chrome', [[['작은 폴더'], 9001, 9002]]));
  await r.p.locator('#bring .brList').waitFor({ timeout: 15000 });
  await r.p.locator('#bring .brGo').click();
  await r.p.locator('#bring .brNames input').waitFor({ timeout: 15000 });
  await r.p.locator('#bring .brGo').click();
  await r.p.locator('#bring .brWait').waitFor({ timeout: 15000 });
  const still = await r.p.evaluate(() => ({ tree: document.querySelectorAll('#bring .sprout').length, bar: document.querySelectorAll('#bring .brWait progress').length, h3: document.querySelector('#bring .brWait h3')?.textContent, text: document.querySelector('#bring .brWait')?.innerText }));
  assert.equal(still.tree, 0, '줄이는 설정에서는 나무를 그리지 않는다');
  assert.equal(still.bar, 0, '줄이는 설정에서는 막대도 그리지 않는다');
  assert.equal(still.h3, '담는 중 · 0 / 2', '숫자만 보인다');
  assert.match(still.text, /0 \/ 2/);
  await r.p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  assert.ok((await serverTrees(server)).some((x) => x.moments?.length === 2), '2개를 담았다');

  // 3) 그만두기: 첫 차례(500)는 남고 600개 중 500개까지라고 말하며, 이어서 담으면 남은 100개만 담는다.
  await a.p.locator('#bring header .round').last().click();
  await a.p.waitForTimeout(100);
  delays = { 1: 2000 }; patches = 0;
  await goal(a.p, big(1000, 1599));
  await a.p.locator('#bring .brWait').waitFor({ timeout: 15000 });
  await waitPatch(a.p, 1);
  await a.p.locator('#bring .brQuit').click();
  await a.p.waitForFunction(() => document.querySelector('#bring .brTop p')?.textContent.includes('600개 중 500개까지 담겼어요'), null, { timeout: 15000 });
  assert.equal(await a.p.locator('#bring .brTop h3').textContent(), '담다가 멈췄어요');
  assert.ok((await serverTrees(server)).some((x) => x.moments?.length === 500), '그만두어도 이미 담은 500개는 남는다');
  await a.p.locator('#bring .brGo').click();
  await a.p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  const final = await serverTrees(server);
  assert.deepEqual(final.map((x) => x.moments?.length).sort((x, y) => y - x), [600, 600, 2], '이어서 담으면 남은 것만 담아 600개가 된다');
  assert.deepEqual(a.errs, [], '보통 움직임 화면 오류 0');
  assert.deepEqual(r.errs, [], '줄인 움직임 화면 오류 0');
  await r.ctx.close();
  await a.ctx.close();
});

// ================= #3115 5.1 내 계정 마무리: 탈퇴 · 기록 가져오기 · 판 기억 =================
function dialogAudit(sel) {
  const root = document.querySelector(sel);
  const r = root.getBoundingClientRect();
  const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' && !e.closest('[hidden]');
  const out = [];
  for (const e of root.querySelectorAll('*')) { const b = e.getBoundingClientRect(); if (b.width && (b.left < r.left - 1 || b.right > r.right + 1)) out.push(String(e.id || e.className || e.tagName).slice(0, 30)); }
  const small = [];
  for (const e of root.querySelectorAll('button,a[href],input,select,textarea')) {
    if (!vis(e)) continue;
    const b = e.getBoundingClientRect();
    if (b.width < 43.5 || b.height < 43.5) small.push((e.id || e.tagName) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
  }
  const parse = (s) => {
    let m = /^rgba?\(([^)]+)\)$/.exec(s);
    if (m) { const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
    m = /^color\(srgb\s+([^)]+)\)$/.exec(s);
    if (m) { const p = m[1].replace(/\//g, ' ').split(/\s+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1]; }
    return null;
  };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const contrast = [];
  for (const e of root.querySelectorAll('h2,h3,p,li,label,strong,span,button')) {
    if (!vis(e) || (e.tagName === 'BUTTON' && e.disabled)) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue.trim()).filter(Boolean).join(' ');
    if (!own) continue;
    const cs = getComputedStyle(e), fg = parse(cs.color);
    if (!fg || !fg.every(Number.isFinite)) continue;
    const layers = [];
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const bg = parse(getComputedStyle(n).backgroundColor); if (bg && bg.every(Number.isFinite) && bg[3] > 0) layers.push(bg); }
    let back = [255, 255, 255];
    for (let i = layers.length - 1; i >= 0; i--) { const [R, G, B, A] = layers[i]; back = [R * A + back[0] * (1 - A), G * A + back[1] * (1 - A), B * A + back[2] * (1 - A)]; }
    const F = [fg[0] * fg[3] + back[0] * (1 - fg[3]), fg[1] * fg[3] + back[1] * (1 - fg[3]), fg[2] * fg[3] + back[2] * (1 - fg[3])];
    const a = lum(F), b = lum(back), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) contrast.push((e.id || e.tagName) + ' ' + ratio.toFixed(2) + ' ' + JSON.stringify(own.slice(0, 18)));
  }
  return { docOverflow: document.documentElement.scrollWidth - innerWidth, boxOverflow: root.scrollWidth - root.clientWidth, out: out.slice(0, 5), small, contrast: contrast.slice(0, 8) };
}

async function auditTheme(p, sel) {
  const dark = await p.evaluate(dialogAudit, sel);
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await p.waitForTimeout(60);
  const light = await p.evaluate(dialogAudit, sel);
  await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  return { dark, light };
}

// 탈퇴: 4.1 과 같은 서버 길·같은 두 확인 단계·확인 전 요청 0·실패 뒤 다시 시도·대기 성공·되살아남는 안내·360/390/768/1366.
test('#3115 5.1 계정 탈퇴: 확인 전 요청 0·두 확인 단계·실패는 그대로 알리고 다시 시도·성공(대기)·기록 내보내기 권함·360/390/768/1366 44px·대비 4.5·키보드·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof MyData === 'object', null, { timeout: 20000 });

  const deletes = [];
  let loggedIn = true;
  let failFirst = true;
  const EMAIL = 'tester-a@example.test';
  await p.route('**/api/account', async (route) => {
    if (route.request().method() !== 'GET' || !loggedIn) return route.continue();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmKind: 'email', email: EMAIL, aiCustomer: false, admin: false, tier: 'free', unlimited: false, deleted: false }) });
  });
  await p.route('**/api/account/delete', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    deletes.push(route.request().postDataJSON());
    if (failFirst) {
      failFirst = false;
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'account_delete_failed', message: '탈퇴를 처리하지 못했어요. 저장된 기록은 그대로예요. 다시 시도해 주세요.' } }) });
    }
    loggedIn = false;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, pendingDeletion: true, requestedAt: '2026-12-23T00:00:00.000Z', deleted: false, alreadyDeleted: false, deletedAt: null }) });
  });

  // 키보드로 내 메뉴 → 탈퇴 창. 확인 전에는 아무 요청도 나가지 않는다.
  await p.locator('#meGo').focus();
  await p.keyboard.press('Enter');
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  await mineRow(p, '#mdWithdrawGo'); await p.locator('#mdWithdrawGo').focus();
  await p.keyboard.press('Enter');
  await p.locator('#myWithdraw[open]').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.getElementById('wdConfirm') && !document.getElementById('wdConfirm').disabled, null, { timeout: 10000 });
  const info = await p.evaluate(() => ({
    text: document.getElementById('myWithdraw').innerText,
    hasExport: !!document.getElementById('wdExport'),
    kind: document.getElementById('wdConfirmKind')?.textContent || '',
    hint: document.getElementById('wdHint')?.textContent || '',
    inputDisabled: document.getElementById('wdConfirm').disabled,
    deleteDisabled: document.getElementById('wdDelete').disabled,
    active: document.activeElement?.id || ''
  }));
  assert.ok(info.hasExport && info.text.includes('기록을 먼저 내보내'), '탈퇴 전에 기록 내보내기를 먼저 권한다');
  assert.ok(info.text.includes('바로 삭제하지 않고 30일 동안 보관해요') && info.text.includes('30일이 지나면 모두 삭제되고'), '서버가 실제로 하는 대로 30일 대기 안내');
  assert.ok(info.text.includes('30일 뒤 삭제되는 것') && info.text.includes('내 트리와 순간') && info.text.includes('공유 링크와 둘러보기'), '30일 뒤 삭제되는 것을 적는다');
  assert.ok(info.text.includes('함께 기억할 점') && info.text.includes('90일 동안 보관해요') && info.text.includes('되살릴 수 있어요'), '남는 것과 되살리기 안내');
  assert.equal(info.kind, '계정 이메일', '이메일 확인 단계');
  assert.match(info.hint, /계정 이메일을 정확히 입력하면 단추가 열려요/);
  assert.equal(info.deleteDisabled, true, '아무것도 입력하지 않으면 탈퇴 단추가 잠겨 있다');
  assert.equal(info.active, 'wdConfirm', '열면 확인 입력 칸에 초점');
  assert.equal(deletes.length, 0, '창을 열기만 해서는 탈퇴 요청이 나가지 않는다');
  await p.locator('#wdConfirm').fill('wrong@example.test');
  await p.locator('#wdConfirm').press('Enter');
  await p.waitForTimeout(150);
  assert.equal(await p.locator('#wdDelete').isDisabled(), true, '다른 이메일이면 단추가 열리지 않는다');
  assert.equal(deletes.length, 0, '틀린 입력으로는 요청이 나가지 않는다');
  await p.locator('#wdConfirm').fill(EMAIL);
  assert.equal(await p.locator('#wdDelete').isDisabled(), false, '일치하면 단추가 열린다');
  await p.locator('#wdDelete').click();
  await p.locator('#ask[open]').waitFor({ timeout: 5000 });
  assert.ok((await p.locator('#askText').innerText()).includes('30일 동안 보관해요') && (await p.locator('#askText').innerText()).includes('계속할까요?'), '마지막 확인 창은 같은 안내를 다시 보여 준다');
  assert.equal(deletes.length, 0, '마지막 확인을 누르기 전에는 요청이 나가지 않는다');
  await p.locator('#askNo').click();
  await p.waitForFunction(() => !document.getElementById('ask').open);
  assert.equal(deletes.length, 0, '마지막 확인을 취소하면 요청이 나가지 않는다');
  assert.equal(await p.evaluate(() => document.getElementById('myWithdraw').open), true, '취소하면 탈퇴 창이 남는다');
  await p.locator('#wdDelete').click();
  await p.locator('#ask[open]').waitFor({ timeout: 5000 });
  await p.locator('#askYes').click();
  await p.waitForFunction(() => (document.getElementById('wdErr')?.textContent || '').includes('탈퇴를 처리하지 못했어요'), null, { timeout: 10000 });
  assert.deepEqual(deletes, [{ confirm: EMAIL }], '확인한 뒤에만 한 번 요청');
  const failed = await p.evaluate(() => ({
    open: document.getElementById('myWithdraw').open,
    form: document.getElementById('wdForm').hidden === false,
    done: document.getElementById('wdDone').hidden,
    text: document.getElementById('wdDelete').textContent.trim(),
    value: document.getElementById('wdConfirm').value,
    err: document.getElementById('wdErr').textContent,
    nick: Store.nick
  }));
  assert.equal(failed.open, true, '실패하면 창이 남는다');
  assert.equal(failed.form, true, '실패하면 입력 화면이 그대로다');
  assert.equal(failed.done, true, '실패를 성공처럼 보이지 않는다');
  assert.equal(failed.text, '다시 시도', '실패하면 다시 시도 단추');
  assert.equal(failed.value, EMAIL, '입력값을 잃지 않는다');
  assert.ok(failed.err.includes('기록은 그대로'), '서버가 알린 실패를 사실대로 보여 준다');
  assert.equal(failed.nick, 'tester_a', '실패하면 로그인 상태가 그대로다');
  await p.locator('#wdDelete').click();
  await p.locator('#ask[open]').waitFor({ timeout: 5000 });
  await p.locator('#askYes').click();
  await p.waitForFunction(() => document.getElementById('wdDone') && !document.getElementById('wdDone').hidden, null, { timeout: 10000 });
  assert.equal(deletes.length, 2, '다시 시도로 한 번 더 요청');
  const okText = await p.locator('#wdDoneText').innerText();
  assert.ok(okText.includes('탈퇴 대기 중이에요') && okText.includes('30일 안에 다시 로그인하면 되살릴 수 있어요'), '대기 성공 안내');
  assert.equal(await p.evaluate(() => document.getElementById('wdForm').hidden), true, '성공하면 입력 화면을 거둔다');
  assert.ok(!(await p.evaluate(() => Store.nick)), '성공하면 5.1 로그인 표시를 거둔다');
  const nav = p.waitForEvent('load', { timeout: 15000 });
  await p.locator('#wdDoneOk').click();
  await nav;
  await p.waitForFunction(() => location.pathname === '/v51/' && typeof Store === 'object' && !Store.nick, null, { timeout: 20000 });
  assert.equal(new URL(p.url()).pathname, '/v51/', '확인 뒤 첫 화면으로 돌아간다');
  await dev.ctx.close();

  // 360·390·768·1366: 탈퇴 창의 넘침 0·누름 칸 44px·대비 4.5(밝음/어두움)·키보드로 열고 닫으면 연 자리로 돌아온다.
  for (const width of [360, 390, 768, 1366]) {
    const wdv = await device(browser, server.origin, { width });
    const q = wdv.p;
    q.on('console', (m) => { if (m.type() === 'error') wdv.errors.push('console ' + m.text()); });
    await wdv.go('/v51/');
    await q.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof MyData === 'object', null, { timeout: 20000 });
    await q.locator('#meGo').focus();
    await q.keyboard.press('Enter');
    await q.locator('#mine[open]').waitFor({ timeout: 5000 });
    await mineRow(q, '#mdWithdrawGo'); await q.locator('#mdWithdrawGo').focus();
    await q.keyboard.press('Enter');
    await q.locator('#myWithdraw[open]').waitFor({ timeout: 5000 });
    await q.waitForFunction(() => document.getElementById('wdConfirm') && !document.getElementById('wdConfirm').disabled, null, { timeout: 10000 });
    const audit = await auditTheme(q, '#myWithdraw');
    for (const [name, a] of Object.entries(audit)) {
      assert.ok(a.docOverflow <= 1 && a.boxOverflow <= 1, width + ' ' + name + ' 탈퇴 창 넘침 0 ' + JSON.stringify(a));
      assert.deepEqual(a.out, [], width + ' ' + name + ' 탈퇴 창 요소가 밖으로 나가지 않는다');
      assert.deepEqual(a.small, [], width + ' ' + name + ' 누름 칸 44px');
      assert.deepEqual(a.contrast, [], width + ' ' + name + ' 글자 대비 4.5');
    }
    assert.ok((await q.locator('#myWithdraw').innerText()).includes('함께 기억할 점'), width + ': 탈퇴 안내가 보인다');
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('myWithdraw').open);
    await q.waitForFunction(() => document.activeElement?.id === 'meGo', null, { timeout: 3000 });
    assert.deepEqual(wdv.errors, [], width + ': 탈퇴 화면 콘솔 오류 0');
    await wdv.ctx.close();
  }
});

const IMP_T0 = '2026-12-01T00:00:00.000Z';
function backupTree(id, title, ids) {
  return {
    id, subject: title.slice(0, 30), title, coverMomentId: ids[0] || '', createdAt: IMP_T0, updatedAt: '2026-12-02T00:00:00.000Z',
    moments: ids.map((mid, i) => ({
      id: mid, parentId: i === 0 ? null : ids[0], url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: '영상 ' + mid,
      note: '한마디 ' + mid, emotion: '설렘', date: '2026-12-01', relation: i === 0 ? '처음 만난 날' : '', links: [], createdAt: IMP_T0,
      startSeconds: i * 10, endSeconds: i * 10 + 4
    }))
  };
}

// 가져오기: 잘못된 파일(요청 0) · 미리보기(트리·순간 수) · 새 기록 · 겹친 기록 보존·건너뜀 · 일부 실패 사실대로 · 다시 넣어 남은 5 값 · 360/390/768/1366.
test('#3115 5.1 기록 가져오기: 잘못된 파일 요청 0·미리보기 수·새 기록·겹친 기록 덮지 않음·일부 실패 사실대로·5 값 다시 채움·360/390/768/1366 44px·대비 4.5·키보드·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });
  const puts = [];
  p.on('request', (req) => { if (req.method() === 'PUT' && new URL(req.url()).pathname === '/api/workspace') puts.push(req.postDataJSON()); });
  let failExtras = true;
  await p.route('**/api/v5/tree-extras/import', async (route) => {
    if (failExtras) { failExtras = false; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'test_failure', message: 'test' } }) }); }
    return route.continue();
  });
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof MyData === 'object', null, { timeout: 20000 });

  const treeA = backupTree('imp-tree-a', '가져온 트리 하나', ['imp-a1', 'imp-a2']);
  const treeB = backupTree('imp-tree-b', '가져온 트리 둘', ['imp-b1']);
  const treeC = backupTree('imp-tree-c', '가져온 트리 셋', ['imp-c1']);
  const treeD = backupTree('imp-tree-d', '가져온 트리 넷', ['imp-d1']);
  const file1 = { version: 1, prefs: { theme: 'night' }, trees: [treeA, treeB] };
  const file2 = { version: 1, trees: [treeA, treeC] };
  const file3 = { version: 1, trees: [treeD], v5: { 'imp-tree-d': { kind: 'basic', skin: 'book', moments: { 'imp-d1': { start: 0, hit: 1, end: 4, whole: false, out: false, memo: '가져온 메모' } } } } };
  const pick = async (name, obj) => {
    await p.locator('#mdImportFile').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)) });
  };
  const openImport = async () => {
    await p.locator('#meGo').click();
    await p.locator('#mine[open]').waitFor({ timeout: 5000 });
    await mineRow(p, '#mdImport'); await p.locator('#mdImport').click();
    await p.locator('#myImport[open]').waitFor({ timeout: 5000 });
  };
  const closeReload = async () => {
    const loaded = p.waitForEvent('load', { timeout: 15000 });
    await p.locator('#mdImportClose').click();
    await loaded;
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  };

  // 1) 잘못된 파일: 읽지 못한 파일·기록 모양이 아닌 파일 모두 요청 0, 미리보기 없음.
  await openImport();
  assert.equal(await p.locator('#mdImportFile').evaluate((e) => document.activeElement === e), true, '열면 파일 고르기 칸에 초점');
  await pick('not-backup.json', { hello: 1 });
  await p.waitForFunction(() => (document.getElementById('mdImportErr')?.textContent || '').includes('러브트리 기록 파일이 아니에요'), null, { timeout: 5000 });
  assert.equal(await p.locator('#mdImportPreview').isVisible(), false, '잘못된 파일은 미리보기가 없다');
  assert.equal(await p.locator('#mdImportRun').isDisabled(), true, '잘못된 파일은 가져오기 단추가 잠겨 있다');
  await pick('bad-tree.json', { version: 1, trees: [{ bad: true }] });
  await p.waitForTimeout(200);
  await p.waitForFunction(() => (document.getElementById('mdImportErr')?.textContent || '').includes('러브트리 기록 파일이 아니에요'), null, { timeout: 5000 });
  assert.equal(puts.length, 0, '잘못된 파일로는 저장 요청이 나가지 않는다');

  // 2) 새 기록: 가져오기 전에 트리 2그루·순간 3개를 보여 주고, 가져오면 새 트리 2·순간 3을 더한다.
  await pick('lovetree-backup.json', file1);
  await p.waitForFunction(() => { const el = document.getElementById('mdImportPreview'); return el && !el.hidden && el.textContent.includes('트리 2그루, 순간 3개'); }, null, { timeout: 5000 });
  assert.equal(await p.locator('#mdImportRun').isDisabled(), false, '올바른 파일이면 가져오기 단추가 열린다');
  assert.equal(puts.length, 0, '파일을 고르기만 해서는 저장하지 않는다');
  await p.locator('#mdImportRun').click();
  await p.waitForFunction(() => document.getElementById('mdImportDone') && !document.getElementById('mdImportDone').hidden, null, { timeout: 15000 });
  let result = await p.locator('#mdImportResult').innerText();
  assert.ok(result.includes('새 트리 2그루, 순간 3개를 더했어요'), '새 기록 가져온 수 사실대로: ' + result);
  assert.equal(puts.length, 1, '작업 기록 저장 한 번');
  let trees = await serverTrees(server);
  assert.deepEqual(trees.map((x) => x.id).sort(), ['imp-tree-a', 'imp-tree-b'], '서버에 두 트리가 더해졌다');
  assert.deepEqual(Object.fromEntries(trees.map((x) => [x.id, x.moments.length])), { 'imp-tree-a': 2, 'imp-tree-b': 1 }, '순간 수도 그대로');
  await closeReload();
  await p.waitForFunction(() => typeof Store === 'object' && Store.trees.length === 2, null, { timeout: 15000 });
  const afterFirst = JSON.stringify(await serverTrees(server));

  // 3) 겹친 기록: 같은 파일을 다시 넣으면 새로 더하지 않고 건너뛴 수만 알리며 기존 기록은 글자 하나 바꾸지 않는다.
  await openImport();
  await pick('lovetree-backup.json', file1);
  await p.waitForFunction(() => { const el = document.getElementById('mdImportPreview'); return el && !el.hidden && el.textContent.includes('트리 2그루, 순간 3개'); }, null, { timeout: 5000 });
  await p.locator('#mdImportRun').click();
  await p.waitForFunction(() => document.getElementById('mdImportDone') && !document.getElementById('mdImportDone').hidden, null, { timeout: 15000 });
  result = await p.locator('#mdImportResult').innerText();
  assert.ok(result.includes('이미 있는 기록이라 새로 더한 트리는 없어요') && result.includes('건너뛴 트리 2그루'), '겹친 기록 결과: ' + result);
  assert.equal(puts.length, 1, '겹친 기록만 있으면 저장 요청을 보내지 않는다');
  assert.equal(JSON.stringify(await serverTrees(server)), afterFirst, '기존 기록을 덮거나 줄이지 않는다');
  await p.locator('#mdImportClose').click();
  await p.waitForFunction(() => !document.getElementById('myImport').open);
  await p.waitForFunction(() => document.activeElement?.id === 'meGo', null, { timeout: 3000 });

  // 겹친 트리 하나 + 새 트리 하나: 새 트리 1·순간 1만 더하고 겹친 트리는 건너뛴다.
  await openImport();
  await pick('mixed.json', file2);
  await p.waitForFunction(() => { const el = document.getElementById('mdImportPreview'); return el && !el.hidden && el.textContent.includes('트리 2그루, 순간 3개'); }, null, { timeout: 5000 });
  await p.locator('#mdImportRun').click();
  await p.waitForFunction(() => document.getElementById('mdImportDone') && !document.getElementById('mdImportDone').hidden, null, { timeout: 15000 });
  result = await p.locator('#mdImportResult').innerText();
  assert.ok(result.includes('새 트리 1그루, 순간 1개를 더했어요') && result.includes('건너뛴 트리 1그루'), '겹친 기록과 새 기록을 구분: ' + result);
  assert.equal(puts.length, 2, '새 트리가 있을 때만 저장');
  trees = await serverTrees(server);
  assert.deepEqual(trees.map((x) => x.id).sort(), ['imp-tree-a', 'imp-tree-b', 'imp-tree-c'], '새 트리 하나만 더해졌다');
  assert.equal(JSON.stringify(trees.find((x) => x.id === 'imp-tree-a')), JSON.stringify(JSON.parse(afterFirst).find((x) => x.id === 'imp-tree-a')), '겹친 트리 내용은 그대로');
  await closeReload();
  await p.waitForFunction(() => typeof Store === 'object' && Store.trees.length === 3, null, { timeout: 15000 });

  // 4) 일부 실패: 작업 기록은 들어갔고 5 값이 실패한 사실과 들어간 수를 그대로 적는다.
  await openImport();
  await pick('with-extras.json', file3);
  await p.waitForFunction(() => { const el = document.getElementById('mdImportPreview'); return el && !el.hidden && el.textContent.includes('트리 1그루, 순간 1개'); }, null, { timeout: 5000 });
  await p.locator('#mdImportRun').click();
  await p.waitForFunction(() => document.getElementById('mdImportDone') && !document.getElementById('mdImportDone').hidden, null, { timeout: 15000 });
  result = await p.locator('#mdImportResult').innerText();
  assert.ok(result.includes('새 트리 1그루, 순간 1개를 더했어요'), '들어간 트리·순간 수는 사실대로: ' + result);
  assert.ok(result.includes('일부만 들어갔어요') && result.includes('5 값은 트리 0개에 넣었고') && result.includes('넣지 못한 트리는 1개'), '일부 실패를 사실대로: ' + result);
  assert.equal(puts.length, 3, '작업 기록은 저장됐다');
  trees = await serverTrees(server);
  assert.ok(trees.some((x) => x.id === 'imp-tree-d'), '트리는 들어갔다');
  assert.equal(await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: 'imp-tree-d' }), null, '실패한 5 값은 아직 없다');
  await closeReload();
  await p.waitForFunction(() => typeof Store === 'object' && Store.trees.length === 4, null, { timeout: 15000 });

  // 같은 파일을 다시 넣으면 이미 들어간 트리는 건너뛰고 남은 5 값만 채운다.
  await openImport();
  await pick('with-extras.json', file3);
  await p.waitForFunction(() => { const el = document.getElementById('mdImportPreview'); return el && !el.hidden && el.textContent.includes('트리 1그루, 순간 1개'); }, null, { timeout: 5000 });
  await p.locator('#mdImportRun').click();
  await p.waitForFunction(() => document.getElementById('mdImportDone') && !document.getElementById('mdImportDone').hidden, null, { timeout: 15000 });
  result = await p.locator('#mdImportResult').innerText();
  assert.ok(result.includes('이미 있는 기록이라 새로 더한 트리는 없어요') && result.includes('건너뛴 트리 1그루'), '다시 넣으면 트리는 건너뛴다: ' + result);
  assert.ok(result.includes('5 값은 트리 1개에 넣었어요'), '남은 5 값을 채웠다: ' + result);
  assert.equal(puts.length, 3, '트리가 다 있으면 작업 기록은 다시 저장하지 않는다');
  assert.ok(await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: 'imp-tree-d' }), '5 값이 이제 들어갔다');
  await closeReload();
  await p.waitForFunction(() => typeof Store === 'object' && Store.trees.length === 4, null, { timeout: 15000 });
  assert.deepEqual(dev.errors.filter((e) => !/Failed to load resource: the server responded with a status of 500/.test(e)), [], '가져오기 기능 시험 콘솔 오류 0(일부 실패를 일부러 만든 500 응답 기록만 뺀다)');
  await dev.ctx.close();

  // 5) 360·390·768·1366: 가져오기 창(파일 고른 뒤) 넘침 0·44px·대비 4.5(밝음/어두움)·키보드로 열고 닫으면 연 자리.
  for (const width of [360, 390, 768, 1366]) {
    const iv = await device(browser, server.origin, { width });
    const q = iv.p;
    q.on('console', (m) => { if (m.type() === 'error') iv.errors.push('console ' + m.text()); });
    await iv.go('/v51/');
    await q.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof MyData === 'object', null, { timeout: 20000 });
    await q.locator('#meGo').focus();
    await q.keyboard.press('Enter');
    await q.locator('#mine[open]').waitFor({ timeout: 5000 });
    await mineRow(q, '#mdImport'); await q.locator('#mdImport').focus();
    await q.keyboard.press('Enter');
    await q.locator('#myImport[open]').waitFor({ timeout: 5000 });
    await q.locator('#mdImportFile').setInputFiles({ name: 'lovetree-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file1)) });
    await q.waitForFunction(() => { const el = document.getElementById('mdImportPreview'); return el && !el.hidden && el.textContent.includes('트리 2그루, 순간 3개'); }, null, { timeout: 5000 });
    const audit = await auditTheme(q, '#myImport');
    for (const [name, a] of Object.entries(audit)) {
      assert.ok(a.docOverflow <= 1 && a.boxOverflow <= 1, width + ' ' + name + ' 가져오기 창 넘침 0 ' + JSON.stringify(a));
      assert.deepEqual(a.out, [], width + ' ' + name + ' 가져오기 창 요소가 밖으로 나가지 않는다');
      assert.deepEqual(a.small, [], width + ' ' + name + ' 누름 칸 44px');
      assert.deepEqual(a.contrast, [], width + ' ' + name + ' 글자 대비 4.5');
    }
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('myImport').open);
    await q.waitForFunction(() => document.activeElement?.id === 'meGo', null, { timeout: 3000 });
    assert.deepEqual(iv.errors, [], width + ': 가져오기 화면 콘솔 오류 0');
    await iv.ctx.close();
  }
});

// 판 기억: 고른 적 없음→4.1 · 4.1/5/5.1 각각 고름→첫 주소 '/'에서 그 판 · ?lang·로그인 이어짐 · 바로 들어온 주소는 그대로 · 저장 막힘에서도 열리고 핑퐁 0.
test('#3115 판 기억: 고른 적 없으면 4.1·4.1/5/5.1 각각 고르면 기억·첫 주소 /에서 그 판·?lang·로그인 이어짐·바로 들어온 주소 그대로·저장 막힘에서도 4.1과 핑퐁 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const rawV41 = await readFile(SITE + '/v41/index.html', 'utf8');
  const env = { ASSETS: { fetch: async () => new Response(rawV41, { status: 200, headers: { 'content-type': 'text/html' } }) } };
  const rootHtml = await (await onRequest({ request: new Request(server.origin + '/?lang=ko'), next: () => new Response('next'), env })).text();
  assert.match(rootHtml, /<head><base href="\/v41\/"><script>.*lt72\.ver/, '루트 문서에 기준 주소와 판 기억 스크립트가 들어간다');
  const rootRoute = (ctx, hits, edition = DEFAULT_EDITION) => ctx.route((url) => url.origin === server.origin && url.pathname === '/', async (route) => {
    hits.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: rootHtml.replace(rootVersionScript(), () => rootVersionScript(edition)) });
  });
  // 시험 서버는 소스 public/ 만 제공하므로 빌드가 만드는 /v41/home.html 조각은 빈 껍데기로 답한다(4.1 셸 부팅과 판 고르기만 본다).
  const homeStub = '<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body><main id="orbit" class="home-stage"></main></body></html>';
  const homeRoute = (ctx) => ctx.route((url) => url.origin === server.origin && url.pathname === '/v41/home.html', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: homeStub }));
  const newPage = async () => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
    await homeRoute(ctx);
    const p = await ctx.newPage();
    const errors = [], hits = [], docs = [], bad = [];
    p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + new URL(r.url()).pathname); });
    p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
    p.on('request', (r) => { if (r.resourceType() === 'document' && r.frame() === p.mainFrame()) { const u = new URL(r.url()); docs.push(u.pathname + u.search); } });
    return { ctx, p, errors, hits, docs, bad };
  };
  const cleanErrors = (o) => o.errors.filter((e) => !/Failed to load resource: the server responded with a status of (401|403)/.test(e));
  const ready41 = (p) => p.waitForFunction(() => !!document.getElementById('version-open') && document.body.dataset.member === 'out', null, { timeout: 20000 });
  const ready5 = (p) => p.waitForFunction(() => location.pathname.startsWith('/v5/') && typeof Ver === 'object', null, { timeout: 20000 });
  const ready51 = (p) => p.waitForFunction(() => location.pathname.startsWith('/v51/') && typeof MyData === 'object' && typeof Ver === 'object', null, { timeout: 20000 });
  const pick = async (p, ver, path) => {
    // 5.1 의 머리줄에는 판 고르기가 없다. 손님은 대문 맨 끝 줄의 글로 4.1 에 간다.
    if (ver === '41' && new URL(p.url()).pathname === '/v51/') { const a = p.locator('#door #styles footer [data-to41]'); await a.waitFor({ timeout: 20000 }); await a.scrollIntoViewIfNeeded(); await Promise.all([p.waitForURL((u) => u.pathname.startsWith(path), { timeout: 20000 }), a.click()]); return; }
    await p.waitForFunction((v) => {
      const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      return [...document.querySelectorAll(`.verSwitch a[data-ver="${v}"]`)].some(vis) || [...document.querySelectorAll('#version-open, .verOpen')].some(vis);
    }, ver, { timeout: 15000 });
    const direct = p.locator(`.verSwitch a[data-ver="${ver}"]:visible`).first();
    let link = direct;
    if (!(await direct.count())) {
      await p.locator('#version-open:visible, .verOpen:visible').first().click({ timeout: 15000 });
      link = p.locator(`#version-panel a[data-ver="${ver}"]:visible, #verSheet a[data-ver="${ver}"]:visible`).first();
    }
    await link.waitFor({ timeout: 10000 });
    await Promise.all([p.waitForURL((u) => u.pathname.startsWith(path), { timeout: 20000 }), link.click()]);
  };

  // 1) 고른 적 없음: 기본 판이 51 이면 첫 주소 '/'는 5.1 을 연다(#3115). 고른 것으로 기억하지는 않고, 한국어가 아니면 4.1 그대로다. 기본 판이 41 이면(되돌리기) 4.1 그대로다.
  const old = await newPage();
  await rootRoute(old.ctx, old.hits, '41');
  await old.p.goto(server.origin + '/?lang=ko', { waitUntil: 'load' });
  await ready41(old.p);
  await old.p.waitForTimeout(400);
  assert.deepEqual(old.docs, ['/?lang=ko'], '기본 판 41: 다른 판으로 넘기지 않는다');
  assert.equal(await old.p.evaluate(() => localStorage.getItem('lt72.ver')), null, '기본 판 41: 저장값이 없다');
  assert.deepEqual(cleanErrors(old), [], '기본 판 41 오류 0 ' + JSON.stringify(old.bad));
  await old.ctx.close();
  const a = await newPage();
  await rootRoute(a.ctx, a.hits, '51');
  await a.p.goto(server.origin + '/?lang=ko', { waitUntil: 'load' });
  await a.p.waitForURL((u) => u.pathname === '/v51/', { timeout: 15000 });
  await ready51(a.p);
  assert.equal(await a.p.evaluate(() => localStorage.getItem('lt72.ver')), null, '저장값이 없다');
  assert.deepEqual(a.hits.length, 1, '루트는 한 번만');
  assert.deepEqual(a.docs, ['/?lang=ko', '/v51/?lang=ko'], '루트 다음 바로 /v51/');
  await a.p.waitForTimeout(400);
  assert.deepEqual(a.docs, ['/?lang=ko', '/v51/?lang=ko'], '핑퐁 없음');
  a.docs.length = 0;
  await a.p.goto(server.origin + '/?lang=en', { waitUntil: 'load' });
  await ready41(a.p);
  assert.deepEqual(a.docs, ['/?lang=en'], '한국어가 아니면 4.1 그대로');
  assert.deepEqual(cleanErrors(a), [], '고른 적 없음 오류 0 ' + JSON.stringify(a.bad));
  await a.ctx.close();

  // 2) 4.1 → 5 → 5.1 → 4.1 로 직접 고르면 그때마다 이 브라우저에 기억한다.
  const b = await newPage();
  await rootRoute(b.ctx, b.hits);
  await b.p.goto(server.origin + '/v41/?lang=ko', { waitUntil: 'load' });
  await ready41(b.p);
  await pick(b.p, '5', '/v5/');
  await ready5(b.p);
  assert.equal(await b.p.evaluate(() => localStorage.getItem('lt72.ver')), '5', '4.1 에서 5 를 고르면 기억');
  assert.equal(new URL(b.p.url()).searchParams.get('lang'), 'ko', '고를 때 ?lang 이 이어진다');
  await pick(b.p, '51', '/v51/');
  await ready51(b.p);
  assert.equal(await b.p.evaluate(() => localStorage.getItem('lt72.ver')), '51', '5 에서 5.1 을 고르면 기억');
  await pick(b.p, '41', '/v41/');
  await ready41(b.p);
  assert.equal(await b.p.evaluate(() => localStorage.getItem('lt72.ver')), '41', '5.1 에서 4.1 을 고르면 기억');
  // 바로 들어온 주소는 기억과 상관없이 그 주소가 열린다.
  await b.p.goto(server.origin + '/v5/?lang=ko', { waitUntil: 'load' });
  await ready5(b.p);
  assert.equal(new URL(b.p.url()).pathname, '/v5/', '기억이 41 이어도 /v5/ 직접 주소는 /v5/');
  assert.equal(await b.p.evaluate(() => localStorage.getItem('lt72.ver')), '41', '직접 주소는 기억을 바꾸지 않는다');
  await b.p.goto(server.origin + '/v51/?lang=ko', { waitUntil: 'load' });
  await ready51(b.p);
  assert.equal(new URL(b.p.url()).pathname, '/v51/', '기억이 41 이어도 /v51/ 직접 주소는 /v51/');
  await b.p.goto(server.origin + '/v41/?lang=ko', { waitUntil: 'load' });
  await ready41(b.p);
  assert.equal(new URL(b.p.url()).pathname, '/v41/', '기억이 41 이면 /v41/ 도 그대로');
  // 기억이 41 일 때 첫 주소 '/'는 4.1 그대로.
  b.docs.length = 0; b.hits.length = 0;
  await b.p.goto(server.origin + '/?lang=ko', { waitUntil: 'load' });
  await ready41(b.p);
  assert.equal(new URL(b.p.url()).pathname, '/');
  assert.deepEqual(b.hits.length, 1, '기억 41 에서 루트 한 번');
  assert.deepEqual(b.docs, ['/?lang=ko'], '기억 41 에서 루트는 4.1 그대로');
  assert.deepEqual(cleanErrors(b), [], '판 고르기 오류 0');
  await b.ctx.close();

  // 3) 기억이 5 일 때 첫 주소 '/'는 /v5/ 로 열리고 ?lang 이 유지된다.
  const c = await newPage();
  await rootRoute(c.ctx, c.hits);
  await c.ctx.addInitScript(() => { try { localStorage.setItem('lt72.ver', '5'); } catch {} });
  await c.p.goto(server.origin + '/?lang=ko', { waitUntil: 'load' });
  await c.p.waitForURL((u) => u.pathname === '/v5/' && u.searchParams.get('lang') === 'ko', { timeout: 15000 });
  await ready5(c.p);
  await c.p.waitForFunction(() => document.documentElement.lang.slice(0, 2) === 'ko', null, { timeout: 10000 });
  assert.deepEqual(c.hits.length, 1, '기억 5: 루트 한 번');
  assert.deepEqual(c.docs, ['/?lang=ko', '/v5/?lang=ko'], '루트 다음 바로 /v5/');
  assert.equal(await c.p.evaluate(() => localStorage.getItem('lt72.ver')), '5', '기억 유지');
  await c.p.waitForTimeout(400);
  assert.equal(new URL(c.p.url()).pathname, '/v5/', '핑퐁 없음');
  c.docs.length = 0;
  await c.p.goto(server.origin + '/', { waitUntil: 'load' });
  await c.p.waitForURL((u) => u.pathname === '/v5/', { timeout: 15000 });
  await ready5(c.p);
  assert.equal(c.hits.length, 2, '다시 루트로 와도 한 번만');
  assert.deepEqual(c.docs, ['/', '/v5/'], '다시 와도 /v5/ 로만');
  assert.deepEqual(cleanErrors(c), [], '기억 5 오류 0');
  await c.ctx.close();

  // 4) 회원이 기억 51 로 첫 주소 '/'에 ?lang=ko 로 들어오면 /v51/?lang=ko 이 열리고 로그인이 이어진다. 바로 들어온 트리·4.1 주소는 그대로다.
  const m = await device(browser, server.origin, { width: 1366 });
  const mhits = [], mdocs = [], mbad = [];
  const merrors = [];
  m.p.on('response', (r) => { if (r.status() >= 400) mbad.push(r.status() + ' ' + new URL(r.url()).pathname); });
  m.p.on('pageerror', (e) => merrors.push('pageerror ' + e.message));
  // 4.1 셸이 부르는 알림·재생목록 API 는 이 5 서버 시험에 없다(이번 변경과 무관한 404).
  m.p.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource: the server responded with a status of 404/.test(msg.text())) merrors.push('console ' + msg.text()); });
  m.p.on('request', (r) => { if (r.resourceType() === 'document' && r.frame() === m.p.mainFrame()) { const u = new URL(r.url()); mdocs.push(u.pathname + u.search); } });
  await rootRoute(m.ctx, mhits);
  await homeRoute(m.ctx);
  const key = await saveTree(m, { name: '판기억 트리' });
  await m.p.evaluate(() => localStorage.setItem('lt72.ver', '51'));
  await m.p.goto(server.origin + '/?lang=ko', { waitUntil: 'load' });
  await m.p.waitForURL((u) => u.pathname === '/v51/' && u.searchParams.get('lang') === 'ko', { timeout: 15000 });
  await m.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await m.p.waitForFunction(() => document.documentElement.lang.slice(0, 2) === 'ko', null, { timeout: 10000 });
  assert.equal(new URL(m.p.url()).pathname, '/v51/', '회원도 첫 주소 / 에서 기억한 판');
  assert.deepEqual(mhits.length, 1, '회원 루트 한 번');
  assert.deepEqual(mdocs, ['/?lang=ko', '/v51/?lang=ko'], '회원도 바로 /v51/');
  assert.equal(await m.p.evaluate(() => localStorage.getItem('lt72.ver')), '51', '회원 기억 유지');
  await m.p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(key) + '&lang=ko', { waitUntil: 'load' });
  await m.p.waitForFunction((k) => typeof TreePage === 'object' && TreePage.tree?.key === k, key, { timeout: 20000 });
  assert.equal(new URL(m.p.url()).pathname, '/v51/tree', '트리 주소로 바로 들어오면 기억과 상관없이 그 트리');
  await m.p.goto(server.origin + '/v41/?lang=ko', { waitUntil: 'load' });
  await m.p.waitForFunction(() => !!document.getElementById('version-open'), null, { timeout: 20000 });
  assert.equal(new URL(m.p.url()).pathname, '/v41/', '기억이 51 이어도 /v41/ 직접 주소는 4.1');
  assert.deepEqual(cleanErrors({ errors: merrors }), [], '회원 판 기억 오류 0');
  for (const b of mbad) assert.match(b, /^(401|403|404) \/api\/(notices|notices\/active|youtube\/playlist-export\/status)$/, '시험 서버에 없는 4.1 api 만 404: ' + b);
  await m.ctx.close();

  // 5) 저장이 막힌 브라우저: 루트는 4.1 그대로 열리고 다른 판으로 넘기지 않는다. 고르기는 되고, 다음 루트는 다시 4.1, 직접 주소는 그대로다.
  const d = await newPage();
  await rootRoute(d.ctx, d.hits);
  await d.ctx.addInitScript(() => {
    const g = Storage.prototype.getItem, s = Storage.prototype.setItem;
    Storage.prototype.getItem = function (k) { if (k === 'lt72.ver') throw new DOMException('blocked', 'SecurityError'); return g.call(this, k); };
    Storage.prototype.setItem = function (k, v) { if (k === 'lt72.ver') throw new DOMException('blocked', 'SecurityError'); return s.call(this, k, v); };
  });
  await d.p.goto(server.origin + '/?lang=ko', { waitUntil: 'load' });
  await ready41(d.p);
  assert.equal(new URL(d.p.url()).pathname, '/', '저장 막힘이면 4.1 그대로');
  assert.deepEqual(d.hits.length, 1, '저장 막힘 루트 한 번');
  assert.deepEqual(d.docs, ['/?lang=ko'], '저장 막힘이면 다른 판으로 넘기지 않는다');
  await d.p.locator('#version-open').click();
  await d.p.locator('#version-panel a[data-ver="5"]').click();
  await d.p.waitForURL((u) => u.pathname === '/v5/', { timeout: 20000 });
  await ready5(d.p);
  assert.equal(new URL(d.p.url()).pathname, '/v5/', '저장이 막혀도 판 고르기는 그대로 동작한다');
  d.docs.length = 0;
  await d.p.goto(server.origin + '/?lang=ko', { waitUntil: 'load' });
  await ready41(d.p);
  assert.equal(new URL(d.p.url()).pathname, '/', '저장 막힘이면 다음 루트도 4.1');
  assert.equal(d.hits.length, 2, '루트 한 번 더');
  assert.deepEqual(d.docs, ['/?lang=ko'], '저장 막힘이면 핑퐁 없이 4.1');
  await d.p.goto(server.origin + '/v51/?lang=ko', { waitUntil: 'load' });
  await ready51(d.p);
  assert.equal(new URL(d.p.url()).pathname, '/v51/', '저장 막혀도 /v51/ 직접 주소는 열린다');
  assert.deepEqual(cleanErrors(d), [], '저장 막힘에서도 페이지 오류 0');
  await d.ctx.close();
});

// #3115 후속: 고른 판이 5·5.1 이어도 공유 링크(/t/<번호> → /#share)·방문 주소·설정 주소·4.1 로그인 돌아오기는 4.1 에서 그대로 연다.
// '/' 와 '/?lang=ko' 만 고른 판으로 가고, lang 말고 다른 ? 값이나 # 값이 있으면 옮기지 않는다.
test('#3115 판 기억과 공유 링크: 기억 5·5.1 각각에서 /t/<번호>·/#share·/#visit·/#settings·4.1 로그인 돌아오기는 4.1 그대로 열리고 / 와 /?lang=ko 만 고른 판으로 간다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  const rawV41 = await readFile(SITE + '/v41/index.html', 'utf8');
  const env = { ASSETS: { fetch: async () => new Response(rawV41, { status: 200, headers: { 'content-type': 'text/html' } }) } };
  const rootHtml = await (await onRequest({ request: new Request(server.origin + '/?lang=ko'), next: () => new Response('next'), env })).text();
  // 운영과 같은 앞단: '/' 는 functions/index.js 가 돌려주는 4.1 문서, '/t/<번호>' 는 '/#share/<번호>/<보기>' 302, 나머지는 시험 서버.
  // (Playwright 의 route.fulfill 302 는 다음 요청을 가로막지 않아, 실제 서버처럼 302 를 먼저 받으려고 작은 앞단을 둔다.)
  const front = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(rootHtml); return; }
    const hit = /^\/t\/([A-Za-z0-9_-]{20,64})$/.exec(url.pathname);
    if (hit && req.method === 'GET') { res.writeHead(302, { location: '/#share/' + hit[1] + '/book', 'cache-control': 'no-store' }); res.end(); return; }
    const up = httpRequest(server.origin + req.url, { method: req.method, headers: { ...req.headers, host: new URL(server.origin).host } }, (answer) => {
      res.writeHead(answer.statusCode || 502, answer.headers); answer.pipe(res);
    });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(up);
  });
  await new Promise((resolve) => front.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + front.address().port;
  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => { front.closeAllConnections?.(); front.close(() => resolve()); });
    await server.close();
  });
  // 4.1 회원 기록과 공유 자료 하나를 만든 뒤, 각 판 기억마다 새 브라우저 문맥으로 주소를 연다.
  const dev = await device(browser, server.origin, { width: 1366 });
  const key = await saveTree(dev, { name: '판기억 공유 트리' });
  const momentId = (await serverTrees(server)).find((row) => row.id === key).moments[0].id;
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  await dev.ctx.close();
  // 시험 서버에 없는 4.1 곁길 API(알림·계정·같은 순간)가 401·404·503 으로 답해도 주소 시험과는 무관하다.
  const clean = (errors) => errors.filter((e) => !/Failed to load resource: the server responded with a status of (401|403|404|503)/.test(e));
  for (const ver of ['5', '51']) {
    const target = '/v' + ver + '/';
    const fresh = async () => {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript((v) => { try { localStorage.setItem('lt72.ver', v); localStorage.setItem('lt72.lang', 'ko'); } catch {} }, ver);
      const p = await ctx.newPage();
      const errors = [], bad = [], docs = [];
      p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + new URL(r.url()).pathname); });
      p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
      p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
      p.on('request', (r) => { if (r.resourceType() === 'document' && r.frame() === p.mainFrame()) { const u = new URL(r.url()); docs.push(u.pathname + u.search); } });
      return { ctx, p, errors, bad, docs };
    };
    const ready41 = (p) => p.waitForFunction(() => !!document.getElementById('version-open') && document.body.dataset.member === 'out', null, { timeout: 20000 });

    // '/' 와 '/?lang=ko' 만 고른 판으로 간다.
    {
      const a = await fresh();
      await a.p.goto(origin + '/', { waitUntil: 'load' });
      await a.p.waitForURL((u) => u.pathname === target, { timeout: 15000 });
      assert.deepEqual(a.docs, ['/', target], ver + ' 기억: / 는 ' + target);
      assert.deepEqual(clean(a.errors), [], ver + ' 기억: / 오류 0 ' + JSON.stringify(a.bad));
      await a.ctx.close();
      const b = await fresh();
      await b.p.goto(origin + '/?lang=ko', { waitUntil: 'load' });
      await b.p.waitForURL((u) => u.pathname === target && u.searchParams.get('lang') === 'ko', { timeout: 15000 });
      assert.deepEqual(b.docs, ['/?lang=ko', target + '?lang=ko'], ver + ' 기억: /?lang=ko 는 ' + target + '?lang=ko');
      assert.deepEqual(clean(b.errors), [], ver + ' 기억: /?lang=ko 오류 0 ' + JSON.stringify(b.bad));
      await b.ctx.close();
    }

    // lang 말고 다른 ? 값이 있으면 옮기지 않는다.
    {
      const c = await fresh();
      for (const path of ['/?foo=1', '/?lang=ko&foo=1', '/?account=1']) {
        c.docs.length = 0;
        await c.p.goto(origin + path, { waitUntil: 'load' });
        await ready41(c.p);
        const at = new URL(c.p.url());
        assert.deepEqual([at.pathname, at.search], ['/', path.slice(1)], ver + ' ' + path + ' 는 4.1 루트 그대로');
        assert.deepEqual(c.docs, [path], ver + ' ' + path + ' 문서 한 번');
      }
      assert.deepEqual(clean(c.errors), [], ver + ' 다른 ? 값 오류 0 ' + JSON.stringify(c.bad));
      await c.ctx.close();
    }

    // /t/<번호> → /#share/…, /#share/…, /#visit/…, /#settings/… 는 4.1 에서 그대로 연다.
    {
      const d = await fresh();
      for (const [path, want] of [
        ['/t/' + shareId, '#visit/' + shareId],
        ['/#share/' + shareId + '/book', '#visit/' + shareId],
        ['/#visit/' + shareId + '/book', '#visit/' + shareId + '/book'],
        ['/#settings/handle', '#settings/handle']
      ]) {
        await d.p.goto(origin + path, { waitUntil: 'load' });
        await ready41(d.p);
        await d.p.waitForFunction((w) => location.hash.startsWith(w), want, { timeout: 15000 }).catch(() => {});
        const got = await d.p.evaluate(() => ({ path: location.pathname, hash: location.hash }));
        // 4.1 은 <base href="/v41/"> 문서라 hash 를 다시 쓸 때 경로가 / 또는 /v41/ 이 된다 — 고른 판(/v5/·/v51/)으로 가면 실패다.
        assert.ok(got.path === '/' || got.path === '/v41/', ver + ' ' + path + ' 는 4.1 이 연다: ' + got.path);
        assert.ok(got.hash.startsWith(want), ver + ' ' + path + ' 는 ' + want + ' 로 연다: ' + got.hash);
      }
      assert.deepEqual(clean(d.errors), [], ver + ' 공유·설정 주소 오류 0 ' + JSON.stringify(d.bad));
      await d.ctx.close();
    }

    // 4.1 에서 로그인하고 '/'로 돌아와도 하던 화면(#my/book)을 잃지 않고 4.1 에서 연다. 다음 '/' 는 다시 고른 판으로 간다.
    {
      const e = await fresh();
      await e.p.goto(origin + '/v41/#my/book?tree=' + encodeURIComponent(key) + '&moment=' + encodeURIComponent(momentId), { waitUntil: 'load' });
      await e.p.waitForFunction(() => !!document.getElementById('version-open') && document.body.dataset.member === 'out', null, { timeout: 20000 });
      // 로그인 응답이 세우는 표식 쿠키(__Host-lovetree-shared=1)를 다음 문서부터 더한다(시험 서버는 lt5test 로 회원을 안다).
      await e.p.addInitScript(() => {
        const own = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
        Object.defineProperty(document, 'cookie', { configurable: true, get() { const v = own.get.call(document); return (v ? v + '; ' : '') + '__Host-lovetree-shared=1'; }, set(v) { own.set.call(document, v); } });
      });
      // 운영 주소의 4.1 로그인 링크는 next=%2F 로 돌아온다 — 이 시험 앞단 주소에서는 링크의 next 를 '/' 로 맞춘다.
      await e.p.evaluate(() => { document.getElementById('account-entry').href = '/auth/login?next=%2F&lang=ko'; });
      await e.p.locator('#account-entry').click();
      await e.p.waitForFunction(() => (location.pathname === '/' || location.pathname === '/v41/') && location.hash.startsWith('#my/book?tree='), null, { timeout: 30000 });
      await e.p.waitForFunction(() => document.body.dataset.member === 'in' && !!document.getElementById('version-open'), null, { timeout: 30000 });
      const got = await e.p.evaluate(() => {
        const [route, query = ''] = location.hash.replace(/^#/, '').split('?');
        const params = new URLSearchParams(query);
        return { path: location.pathname, route, tree: params.get('tree'), moment: params.get('moment'), back: sessionStorage.getItem('lt72.login41'), pending: sessionStorage.getItem('lovetree.v41.pending-owner-route.v1') };
      });
      assert.ok(got.path === '/' || got.path === '/v41/', ver + ' 로그인 돌아오기는 4.1 에서 연다: ' + got.path);
      assert.deepEqual([got.route, got.tree, got.moment], ['my/book', key, momentId], ver + ' 로그인 돌아오기는 하던 4.1 화면을 그대로 연다: ' + JSON.stringify(got));
      assert.equal(e.docs.some((p) => p.startsWith(target)), false, ver + ' 로그인 돌아오기에 고른 판 문서를 받지 않는다: ' + JSON.stringify(e.docs));
      assert.equal(got.back, null, ver + ' 로그인 돌아오기 표식을 소비한다');
      assert.equal(got.pending, null, ver + ' 보관 경로를 소비한다');
      assert.deepEqual(clean(e.errors), [], ver + ' 로그인 돌아오기 오류 0 ' + JSON.stringify(e.bad));
      await e.p.goto(origin + '/', { waitUntil: 'load' });
      await e.p.waitForURL((u) => u.pathname === target, { timeout: 15000 });
      assert.equal(new URL(e.p.url()).pathname, target, ver + ' 로그인 돌아온 뒤 다음 / 는 고른 판으로');
      await e.ctx.close();
    }
  }
});
