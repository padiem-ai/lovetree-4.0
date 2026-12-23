// #2840 (2 연결) 러브트리 5.1 화면 시험 — 이야기.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 이야기 화면이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
// 아직 전용 주소가 없어 5.1 첫 화면이 열리는지로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, ROOT, REQUIRE, page, device, LANGS5, langPage, saveTree, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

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
    await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('flow').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(250);
    const got = await dev.p.evaluate(() => ({ first: !document.getElementById('flow').hidden && !document.getElementById('myhome').hidden, door: document.getElementById('door').hidden }));
    assert.deepEqual(got, { first: true, door: true }, width + ': 5.1 이야기 자리(아직 전용 화면이 없어 5.1 첫 화면)가 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 이야기 콘솔 오류 0');
    await dev.ctx.close();
  }
});

// ================= #3063 묶음 ㅁ: 러브트리 5.1 AI에게 묻기 (/v51/ask.js) =================
// 도우미 답은 시험 대역(tests/helpers/v5-server-2840.mjs 의 assist)이 흉내 낸다 — 진짜 모델을 부르지 않는다.
test('#3063 Mㅁ 5.1 AI에게 묻기: 흘러나옴·멈춤·다시 묻기·끊김·한도·꺼짐·손님·닫았다 열어도 남음·한글 조합 Enter·연달아 눌러도 한 번·이름 [적용] 전 저장 없음·되돌리기·글자로만·여섯 말 390/1366 넘침 0·누름 칸 44px·자판 올라올 때 입력칸 보임·키보드 초점·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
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
  const lastErr = () => p.locator('#askLog .akErr p').last().textContent();
  const titleNow = async () => (await server.workspace('subject-a'))?.doc?.trees?.find((x) => x.id === key)?.title;

  // 1) 여는 함수 하나(openAsk)로 열고, 답이 오는 대로 흘러나오며, HTML 로 넣지 않는다.
  band({ chunks: ['첫째 문장. ', '<b>굵게</b><img src=x onerror=window.__askXss=1> ', '**진한 말** ', '둘째 문장.'], gap: 320 });
  await p.evaluate(() => openAsk());
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#askLog .akHi b').textContent(), '무엇이든 물어보세요');
  await p.locator('#askInput').fill('이 트리 어때?');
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
  assert.equal(A.asked.at(-1).question, '이 트리 어때?');
  assert.deepEqual(Object.keys(A.asked.at(-1).body).sort(), ['history', 'locale', 'question'], '스위치가 없으면 질문과 이 창의 대화만 보낸다');
  assert.equal(A.asked.at(-1).locale, 'ko');

  // 2) 멈춤: 받은 데까지 남기고 더 오지 않는다. 다시 묻기로 같은 질문을 다시 보낸다.
  band({ chunks: ['하나 ', '둘 ', '셋 ', '넷'], gap: 500 });
  await p.locator('#askInput').fill('멈춰 볼 질문');
  await p.locator('#askSend').click();
  await p.waitForFunction(() => [...document.querySelectorAll('#askLog .akTurn.assistant')].at(-1)?.textContent.includes('하나'), null, { timeout: 6000 });
  assert.equal(await p.locator('#askStop').isVisible(), true, '답이 오는 동안 멈춤 단추가 보인다');
  assert.equal(await p.locator('#askSend').isDisabled(), true, '답이 오는 동안 보내기 단추는 꺼진다');
  await p.locator('#askStop').click();
  await p.waitForFunction(() => document.querySelectorAll('#askLog .akMeta').length === 1, null, { timeout: 6000 });
  const stopped = await logText();
  assert.ok(stopped.includes('여기서 멈췄어요.'), '멈춤 안내');
  assert.ok(stopped.includes('하나'), '받은 데까지 남는다');
  await p.waitForTimeout(900);
  assert.equal((await logText()).includes('넷'), false, '멈춘 뒤에는 더 오지 않는다');
  band({ chunks: ['다시 답했어요.'], gap: 10 });
  await p.locator('#askLog .akAgain').click();
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('다시 답했어요.'), null, { timeout: 8000 });
  assert.equal(await p.locator('#askLog .akMeta').count(), 0, '다시 물어 성공하면 멈춤 표시가 사라진다');
  assert.equal(A.asked.at(-1).question, '멈춰 볼 질문', '다시 묻기는 같은 질문을 보낸다');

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

  // 4) 연달아 눌러도 한 번만 보낸다.
  band({ chunks: ['한 번만'], gap: 150 });
  await p.locator('#askInput').fill('한 번만 보내기');
  const n2 = askedCount();
  await p.evaluate(() => { const f = document.getElementById('askForm'); f.requestSubmit(); f.requestSubmit(); document.getElementById('askSend').click(); });
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('한 번만'), null, { timeout: 8000 });
  await p.waitForTimeout(400);
  assert.equal(askedCount(), n2 + 1, '연달아 눌러도 한 번만 보낸다');

  // 5) 끊김: 받은 글이 있어도 보낸 말은 지워지지 않고 입력 칸으로 돌아오며, 쉬운 말로 알린다.
  band({ mode: 'cut', chunks: ['끊기기 전'], gap: 20 });
  await p.locator('#askInput').fill('끊김 질문');
  await p.locator('#askSend').click();
  await p.locator('#askLog .akErr p').waitFor({ timeout: 8000 });
  assert.equal(await lastErr(), '연결이 끊겼어요. 다시 물어봐 주세요.');
  assert.equal(await p.locator('#askInput').inputValue(), '끊김 질문', '쓴 글은 지워지지 않는다');

  // 6) 하루 한도: 쉽게 알리고 쓴 글은 남긴다. 한도가 풀리면 [다시 묻기]로 같은 질문을 다시 보낸다.
  band({ mode: 'limited' });
  await p.locator('#askInput').fill('한도 질문');
  await p.locator('#askSend').click();
  await p.waitForFunction(() => document.querySelectorAll('#askLog .akErr p').length === 2, null, { timeout: 8000 });
  assert.equal(await lastErr(), '오늘은 여기까지 물어볼 수 있어요. 내일 다시 물어봐 주세요.');
  assert.equal(await p.locator('#askInput').inputValue(), '한도 질문', '한도여도 쓴 글은 지워지지 않는다');
  band({ chunks: ['한도 뒤 답'], gap: 10 });
  await p.locator('#askLog .akAgain').last().click();
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('한도 뒤 답'), null, { timeout: 8000 });
  assert.equal(await p.locator('#askInput').inputValue(), '', '보낸 뒤에는 입력 칸이 빈다');
  assert.equal((await p.locator('#askLog .akErr p').allTextContents()).includes('오늘은 여기까지 물어볼 수 있어요. 내일 다시 물어봐 주세요.'), false, '다시 물어 성공하면 한도 안내가 사라진다');

  // 7) 도우미가 꺼짐: 다시 열 때 상태를 읽어 아래 안내에 쉽게 적고, 보낼 때는 대화 길을 부르지 않는다.
  band({ enabled: false });
  await p.locator('#askClose').click();
  assert.equal(await p.locator('#askBox').isHidden(), true, '닫기 단추로 닫는다');
  await p.evaluate(() => { document.getElementById('seeShape').focus(); window.openAsk(); });
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.getElementById('askNote').textContent === '지금은 AI에게 묻기를 쓸 수 없어요. 잠시 뒤에 다시 물어봐 주세요.', null, { timeout: 6000 });
  assert.ok((await logText()).includes('한도 뒤 답'), '닫았다 열어도 이번 대화가 남는다');
  const n3 = askedCount();
  await p.locator('#askInput').fill('꺼짐 질문');
  await p.locator('#askSend').click();
  await p.waitForFunction(() => document.querySelectorAll('#askLog .akErr p').length === 2, null, { timeout: 8000 });
  assert.equal(await lastErr(), '지금은 AI에게 묻기를 쓸 수 없어요. 잠시 뒤에 다시 물어봐 주세요.');
  assert.equal(await p.locator('#askInput').inputValue(), '꺼짐 질문', '꺼져 있어도 쓴 글은 지워지지 않는다');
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
  await p.locator('#askNew').click();
  const n4 = askedCount();
  await p.locator('#askLog .akChip[data-chip=name]').click();
  const shown = await p.locator('#askLog .akReady blockquote').textContent();
  assert.match(shown, /트리 이름: 물어보기 트리 · 순간 \d+개/, '보낼 글을 먼저 보여 준다');
  await p.locator('#askLog .akReady .akNo').click();
  await p.locator('#askLog .akChip[data-chip=name]').click();
  assert.equal(askedCount(), n4, '보여 주기만 하고 아직 보내지 않는다');
  await p.locator('#askLog .akReady .akYes').click();
  await p.locator('#askLog .akOffer b').waitFor({ timeout: 8000 });
  assert.equal(await p.locator('#askLog .akOffer b').textContent(), '여상이의 봄날');
  assert.equal(A.asked.at(-1).question, shown, '보여 준 글 그대로만 보낸다');
  assert.deepEqual(Object.keys(A.asked.at(-1).body).sort(), ['history', 'locale', 'question']);
  assert.equal(await titleNow(), '물어보기 트리', '적용 전에는 저장하지 않는다');
  assert.equal(await p.locator('#treeName').textContent(), '물어보기 트리', '적용 전에는 화면 이름도 그대로');
  assert.equal(server.calls.filter((c) => c.path === '/api/shares').length, 0, '저절로 공유하지 않는다');
  assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key }))?.visibility, 'public', '저절로 공개하지 않는다');
  // 누름 칸 44px · 넘침 0 (제안 카드가 열린 1366)
  await p.mouse.move(0, 0);
  const hits = await p.evaluate(auditHitOwners, { within: '#askBox' });
  assert.ok(hits.count >= 6, '1366 묻기 창 누름 칸 수 ' + hits.count);
  assert.ok(hits.overflowX <= 0, '1366 묻기 창 가로 넘침 ' + hits.overflowX);
  assert.deepEqual(hits.small, [], '1366 묻기 창 누름 칸 44px');
  assert.deepEqual(hits.misses, [], '1366 묻기 창 누름 칸을 가리는 것 0');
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
  await p.locator('#askInput').fill('휴대폰 질문');
  await p.setViewportSize({ width: 390, height: 430 });
  await p.waitForTimeout(250);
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
  const hits390 = await p.evaluate(auditHitOwners, { within: '#askBox' });
  assert.ok(hits390.count >= 6, '390 묻기 창 누름 칸 수 ' + hits390.count);
  assert.ok(hits390.overflowX <= 0, '390 묻기 창 가로 넘침 ' + hits390.overflowX);
  assert.deepEqual(hits390.small, [], '390 묻기 창 누름 칸 44px');
  assert.deepEqual(hits390.misses, [], '390 묻기 창 누름 칸을 가리는 것 0');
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
    await six.p.locator('#askNew').click();
    await six.p.locator('#askInput').fill('hello');
    await six.p.locator('#askSend').click();
    await six.p.waitForFunction(() => document.querySelectorAll('#askLog .akTurn.assistant .akText').length === 1 && document.querySelectorAll('#askLog .akDots').length === 0, null, { timeout: 8000 });
    for (const width of [1366, 390]) {
      await six.p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await six.p.waitForTimeout(150);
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

  // 12) 손님: 묻기 창은 열리지 않고 로그인 창이 뜬다. 도우미 길은 부르지 않는다.
  const g = await page(browser, server.origin, { width: 390 });
  const gCalls = []; g.p.on('request', (r) => { if (r.url().includes('/api/ai-assist/')) gCalls.push(r.url()); });
  await g.go('/v51/');
  await g.p.waitForFunction(() => typeof openAsk === 'function' && typeof Store === 'object', null, { timeout: 20000 });
  await g.p.evaluate(() => openAsk());
  await g.p.locator('#join[open]').waitFor({ timeout: 10000 });
  assert.equal(await g.p.locator('#askBox').isHidden(), true, '손님은 묻기 창이 열리지 않는다');
  assert.deepEqual(gCalls, [], '손님은 도우미 길을 부르지 않는다');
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
  const ask = async (q, text) => { const n = asked(); await q.locator('#askInput').fill(text); await q.locator('#askSend').click(); await q.waitForFunction(() => document.getElementById('askStop').hidden && !document.querySelector('#askLog .akDots'), null, { timeout: 9000 }); assert.equal(asked(), n + 1, text + ': 한 번 보낸다'); };
  // 묻기 창 어디에도(화면·입력 칸·저장소) 그 글이 없다
  const left = (q, word) => q.evaluate((word) => [document.getElementById('askBox').textContent, document.getElementById('askInput').value, JSON.stringify({ ...sessionStorage })].map((s) => s.includes(word)), word);
  const NONE = [false, false, false], login = (as) => dev.go('/auth/login?next=%2Fv51%2F&as=' + as);
  const cleared = (q, tag) => q.waitForFunction(() => document.getElementById('askBox').hidden && !document.querySelector('#askLog .akTurn') && !document.getElementById('askInput').value && !sessionStorage.getItem('ask51.chat.v1'), null, { timeout: 6000 }).catch(() => assert.fail(tag + ': 대화가 남아 있다'));

  // 1) A 의 대화 → 새로 고침: 회원이 확인되기 전에는 옛 대화를 그리지 않는다.
  Object.assign(A, { chunks: ['A답-비밀'], gap: 5 });
  await login('subject-a'); await up(p, 'tester_a'); await open(p); await ask(p, 'A질문-비밀');
  assert.equal(await p.locator('#aiGo').getAttribute('aria-expanded'), 'true', '[AI] 는 창이 열려 있음을 알린다');
  const kept = await p.evaluate(() => sessionStorage.getItem('ask51.chat.v1'));
  assert.equal(JSON.parse(kept).who, 'subject-a', '누구 것인지 함께 적는다'); assert.equal(kept.includes('tester_a'), false, '공개 아이디는 적지 않는다');
  slowWho = 900; await dev.go('/v51/'); await up(p, 'tester_a'); await open(p);
  assert.equal(await p.locator('#askLog .akTurn').count(), 0, '확인 전에는 그리지 않는다');
  await p.locator('#askLog .akTurn.assistant').waitFor({ timeout: 6000 }); assert.match(await p.locator('#askLog').textContent(), /A답-비밀/, '같은 회원이면 이어서 보인다');
  slowWho = 0;

  // 2) 답이 흘러나오는 중에 나가기 → 같은 탭에서 B 로 로그인
  Object.assign(A, { chunks: ['A앞-비밀 ', 'A늦은답-비밀 ', '끝'], gap: 700 });
  await p.locator('#askInput').fill('A둘째-비밀'); await p.locator('#askSend').click();
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('A앞-비밀'), null, { timeout: 6000 });
  await p.locator('#askInput').fill('A쓰던글-비밀');
  await p.evaluate(() => Store.leave().then(() => LT.swap('/')));
  await cleared(p, '흘러나오는 중 나가기'); await p.waitForTimeout(1800);
  assert.deepEqual(await left(p, '비밀'), NONE, '늦게 온 답도 들어오지 않는다');
  await p.evaluate((kept) => sessionStorage.setItem('ask51.chat.v1', kept), kept);   // 지우지 못하고 남은 A 의 기록
  Object.assign(A, { chunks: ['B답'], gap: 5 });
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await ask(p, 'B질문');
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
  await p.locator('#askInput').fill('B넷째'); await p.locator('#askSend').click();
  await cleared(p, '로그인 풀림'); assert.equal(asked(), n, '로그인이 풀리면 보내지 않는다');

  // 5) 다른 탭에서 말없이 회원이 바뀜: 앞사람의 창에서는 보내지 않고, 다시 열면 화면을 새로 읽는다.
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await ask(p, 'B다섯째');
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]); n = asked();
  await p.locator('#askInput').fill('B여섯째'); await p.locator('#askSend').click();
  await cleared(p, '회원 바뀜'); assert.equal(asked(), n, '바뀐 회원으로 보내지 않는다');
  await p.locator('#aiGo').click(); await up(p, 'tester_a');

  // 6) 스위치: 서버 설정이 꺼져 있으면 없고, 켜져 있어도 처음에는 꺼짐 — 질문만 보낸다.
  const PLAIN = ['history', 'locale', 'question'], keys = () => Object.keys(A.asked.at(-1).body).sort();
  const see = async () => { await p.waitForFunction((key) => TreePage.tree?.key === key || !!TreePage.tree, key, { timeout: 20000 }); await open(p); };
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see();
  await ask(p, '설정 꺼짐'); assert.equal(await p.locator('#askSee').isHidden(), true, '서버 설정이 꺼져 있으면 켜는 자리도 없다'); assert.deepEqual(keys(), PLAIN);
  A.screen = true;
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see(); await p.locator('#askSee').waitFor({ timeout: 6000 });
  assert.equal(await p.locator('#askSee').getAttribute('aria-pressed'), 'false', '처음에는 꺼짐'); await ask(p, '켜지 않음'); assert.deepEqual(keys(), PLAIN, '꺼져 있으면 질문만');
  await p.locator('#askSee').click(); await ask(p, '공개 전 트리'); assert.deepEqual(keys(), PLAIN, '켜도 공개하지 않은 트리는 보내지 않는다');
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see(); await p.locator('#askSee[aria-pressed=true]').waitFor({ timeout: 6000 });
  await ask(p, '공개한 트리');
  const wire = A.asked.at(-1).body;
  assert.deepEqual([wire.screen_context.screen, wire.screen_context.items[0].title, wire.screen_refs[0].shareId], ['tree', '공개할 트리', shareId], '켜면 공개한 트리의 이름');
  const now = await p.evaluate(() => TreePage.now?.momentKey || ''); if (now) assert.equal(wire.screen_refs[1]?.momentId, now, '지금 순간');
  const notes = await p.evaluate(() => TreePage.tree.moments.flatMap((m) => [m.note, m.memo]).filter(Boolean));
  assert.ok(notes.includes('메모-비밀'), '시험 트리에 메모가 있다');
  for (const s of notes) assert.equal(JSON.stringify(wire).includes(s), false, '한마디와 메모는 보내지 않는다: ' + s);
  await p.locator('#askSee').click(); await ask(p, '다시 끔'); assert.deepEqual(keys(), PLAIN, '끄면 다시 질문만');
  // 남의 공개 트리: 켜도 공개 사본의 글만, 메모는 없다.
  await login('subject-b'); await up(p, 'tester_b'); await dev.go('/v51/tree?t=' + shareId); await up(p, 'tester_b'); await see();
  await p.locator('#askSee').waitFor({ timeout: 6000 }); assert.equal(await p.locator('#askSee').getAttribute('aria-pressed'), 'false', '켠 것도 회원을 따라가지 않는다');
  await p.locator('#askSee').click(); await ask(p, '남의 트리');
  assert.equal(A.asked.at(-1).body.screen_context.items[0].title, '공개할 트리'); assert.equal(JSON.stringify(A.asked.at(-1).body).includes('메모-비밀'), false, '남의 메모는 보내지 않는다');
  assert.equal(await p.locator('#askLog .akChip').count(), 0, '남의 트리에는 이름 붙이기가 없다');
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
  await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('flow').hidden, null, { timeout: 20000 });
  await dev.p.waitForFunction(() => typeof globalThis.ltShareFlow?.scan === 'function', null, { timeout: 20000 });
  await dev.p.evaluate(() => { globalThis.ltShareFlow.scan(); });
  await dev.p.waitForTimeout(300);
  const open = await dev.p.evaluate(() => !document.getElementById('flow').hidden && document.getElementById('door').hidden);
  assert.equal(open, true, '받는 길이 실패해도 첫 화면이 열려 있다');
  assert.deepEqual(dev.errors, [], '콘솔 오류 0');
  await dev.ctx.close();
});
