// #3376 디자인 11판의 담기 창과 [다른 마음]. 재생기는 시험 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up'));
const home = async (dev) => { await dev.go('/v51/'); await up(dev.p); await dev.p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
const openAdd = async (p, opt = {}) => { await p.evaluate((o) => Composer.open(o), opt); await p.locator('#composer').waitFor(); await p.locator('#chanGo').waitFor({ state: 'attached' }); };
const film = async (p, url = 'https://youtu.be/' + VIDEO) => { await p.locator('#address').fill(url); await until(p, () => !document.getElementById('tap').disabled); };
const extrasOf = async (server, key) => (await (await fetch(server.origin + '/api/v5/tree-extras?treeId=' + key, { headers: { cookie: 'lt5test=subject-a' } })).json()).extras;
const seen = (p, sel) => p.locator(sel).evaluateAll((l) => l.filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').length);

test('#3376 담기 창의 첫 화면: 처음 열 때 받고, 링크 칸 · 찾기 둘 · 타일 넷이 차례대로 있으며, 우리가 더했던 단추는 화면에 없다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, got = []; p.on('request', (r) => got.push(new URL(r.url()).pathname)); await home(dev); await p.waitForTimeout(400);
    const late = (l) => l.filter((x) => /compose-view|timememo|v51\/(_\w+\.)?compose\.css/.test(x)); assert.deepEqual(late(got), [], width + ': 첫 화면은 담기 창의 본문과 모양을 받지 않는다');
    await openAdd(p); assert.ok(late(got).length >= 2, '열 때 받는다');
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#urlBox,#findVideo,#findTok,#two11>button')].filter((e) => e.getClientRects().length).map((e) => e.id + (e.querySelector('b') ? ':' + e.querySelector('b').textContent : ''))), ['urlBox', 'findVideo', 'findTok', 'showGo:공연에서 담기', 'chanGo:채널 통째로', 'listGo:재생목록 통째로', 'bringAdd:북마크 이사']);
    for (const id of ['#autoPlay51', '#findAdd', '#two']) assert.equal(await seen(p, id), 0, id + ' 는 첫 화면에 없다');
    const a = await p.evaluate(auditHitOwners, { within: '#composer' }); assert.deepEqual([a.small, a.overlaps], [[], []], width + ': 누름 칸'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 넘침 0');
    // 채널 주소를 붙이면 알아보고 내 채널로 잇는다
    await p.locator('#address').fill('https://www.youtube.com/@loveletter'); await p.locator('#address').press('Enter'); await until(p, () => !Composer.on && location.pathname === '/v51/moments'); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 공연 타일의 안내 글과 1366·390 첫 상태 배치가 디자인 11판과 같다', OPT, async t => {
  const { server, browser } = await start(t);
  for (const [width, expected] of [
    [1366, [[364,368.8,314,172.8],[688,368.8,314,172.8],[364,551.5,314,172.8],[688,551.5,314,172.8]]],
    [390, [[37.7,297.2,152.3,214.8],[200,297.2,152.3,214.8],[37.7,522,152.3,193.8],[200,522,152.3,193.8]]]
  ]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await home(dev); await openAdd(p);
    assert.equal(await p.locator('#showGo small').innerText(), '공연을 고르면 직캠까지 트리 한 그루로');
    const tiles = await p.locator('#two11>button').evaluateAll((l) => l.map((e) => { const r=e.getBoundingClientRect(); return [+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)]; }));
    assert.deepEqual(tiles, expected);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 낮은 화면이나 큰 글자에서 담기 첫 화면이 넘쳐도 주소 칸이 위로 잘리지 않고, 끝까지 굴리면 마지막 타일이 보인다', OPT, async t => {
  const { server, browser } = await start(t);
  for (const [width, height] of [[390, 640], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height });
    await home(dev); await openAdd(p);
    for (const pad of [0, 60, 160]) {
      const got = await p.evaluate((pad) => {
        document.querySelector('#showGo small').style.paddingBottom = pad + 'px'; const w = document.getElementById('writer'), a = document.getElementById('address'); w.scrollTop = 0;
        const r = a.getBoundingClientRect(), top = Math.round(r.top - w.getBoundingClientRect().top), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); w.scrollTop = 9999;
        return { on: h === a, inside: top >= 0, end: Math.max(...[...document.querySelectorAll('#two11>button')].map((e) => e.getBoundingClientRect().bottom)) <= w.getBoundingClientRect().bottom + 1 };
      }, pad);
      assert.deepEqual(got, { on: true, inside: true, end: true }, width + 'x' + height + ' 더 긴 글 ' + pad);
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});
test('#3376 시작과 끝: [여기부터] · [여기까지]로 옮기고, 쓴 줄마다 그 초가 남으며, 담은 뒤에도 고친 것이 그대로다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await home(dev); await openAdd(p); await film(p);
  await p.evaluate(() => { const d = decks[0]; d.player.seekTo(30, true); }); await until(p, () => decks[0].time >= 30); await p.locator('#tap').click(); await p.locator('#detail').waitFor();
  const cut = () => p.evaluate(() => [draft.start, draft.hit, draft.end]); const [s0, h0, e0] = await cut(); assert.ok(s0 < h0 && h0 < e0);
  // 시작은 쿵한 자리를 지나서도 옮겨지고, 쿵한 자리가 따라온다
  await p.evaluate(() => decks[0].player.seekTo(33, true)); await until(p, () => decks[0].time >= 33 && !document.getElementById('startNow').disabled); await p.locator('#startNow').click(); const [s1, h1, e1] = await cut(); assert.ok(s1 > h0 && h1 >= s1 && e1 >= s1 + .5, [s1, h1, e1].join());
  await p.evaluate(() => { decks[0].player.pauseVideo(); decks[0].player.seekTo(41, true); }); await until(p, () => decks[0].time >= 41 && !document.getElementById('endNow').disabled); await p.locator('#endNow').click(); const [s2, , e2] = await cut(); assert.ok(s2 === s1 && e2 >= 41 && e2 < 43);
  // 줄마다 초
  // 속마음 모양 단추: 디자인의 간격 그대로이고 누름 칸은 서로 겹치지 않는 만큼(높이 44)
  const mk = await p.locator('.mkIn .mkShapes button').evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'); return [r.left, parseFloat(a.width), parseFloat(a.height)]; })); assert.equal(mk.length, 4); assert.ok(mk.every(([, w, h]) => w >= 40.5 && h >= 43.5) && Math.round(mk[2][0] - mk[1][0]) === 41, JSON.stringify(mk));
  await p.locator('#memo').click(); await p.locator('#memo').pressSequentially('첫 줄'); assert.equal(await p.locator('#capTimes button').count(), 1); await p.locator('#capStamp').click(); await p.locator('#memo').pressSequentially('둘째 줄'); assert.equal(await p.locator('#capTimes button').count(), 2);
  await p.locator('#save').click(); await p.locator('#detail').waitFor({ state: 'hidden' }); const key = await p.evaluate(() => Store.trees[0].key), row = Object.values((await extrasOf(server, key)).moments)[0];
  assert.equal(row.memo, '첫 줄\n둘째 줄'); assert.deepEqual(row.ticks.map((x) => x.line), [0, 1]); assert.ok(row.ticks.every((x) => x.t > 0)); assert.ok(Math.abs(row.start - s2) < .02 && Math.abs(row.end - e2) < .02);
  await p.locator('#stacked button').click(); await p.locator('#detail').waitFor(); assert.equal(await p.locator('#memo').inputValue(), '첫 줄\n둘째 줄'); assert.equal(await p.locator('#capTimes button').count(), 2); assert.deepEqual(dev.errors, []);
});

test('#3376 영상 주소를 넣은 뒤에만 두 선택 단추 앞에 구간 안내가 나온다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await home(dev);
    await openAdd(p);
    const hint = p.locator('#tapSay');
    const address = p.locator('#address');
    await address.focus();
    const outline = () => p.locator('#urlBox').evaluate(e => getComputedStyle(e).borderColor);
    const activeColor = await outline();
    assert.equal(await hint.isVisible(), false, '기대값: 첫 화면에는 구간 안내가 없다');
    await p.locator('#address').fill('https://example.org/not-a-video');
    await p.locator('#address').press('Enter');
    await p.locator('#videoError').waitFor();
    assert.equal(await address.getAttribute('aria-invalid'), 'true');
    assert.equal(await outline(), activeColor, '기대값: 잘못된 주소를 알릴 때에도 입력 중인 칸의 테두리 색은 바뀌지 않는다');
    assert.equal(await hint.isVisible(), false, '기대값: 틀린 주소에는 구간 안내가 없다');
    for (const tall of [false, true]) {
      await film(p, tall ? 'https://www.youtube.com/shorts/shortTest01' : 'https://youtu.be/' + VIDEO);
      assert.equal(await p.locator('#videoError').isVisible(), false, '기대값: 주소를 고치면 오류가 사라진다');
      assert.equal(await address.getAttribute('aria-invalid'), null);
      assert.ok(await hint.isVisible(), '기대값: 영상을 넣으면 구간 안내가 보인다');
      assert.equal(await hint.innerText(), '여기다 싶을 때 [이 부분만]을 눌러요. 앞뒤 몇 초가 담겨요');
      const box = await hint.evaluate(e => {
        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        const source = document.getElementById('findRow').getBoundingClientRect();
        const part = document.getElementById('tap').getBoundingClientRect();
        const whole = document.getElementById('whole').getBoundingClientRect();
        return {
          size: cs.fontSize, line: cs.lineHeight, bottom: cs.marginBottom,
          emphasis: e.querySelector('b')?.textContent,
          inside: r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth,
          order: source.bottom <= r.top && r.bottom <= part.top && part.top === whole.top && part.right < whole.left
        };
      });
      assert.deepEqual(box, {
        size: tall ? '14px' : '15px', line: tall ? '21px' : '22.5px', bottom: tall ? '4px' : '12px',
        emphasis: '[이 부분만]', inside: true, order: true
      }, '기대값: 찾기와 두 단추 사이에서 가로 영상과 쇼츠의 안내 크기와 간격을 구분한다');
    }
    await p.locator('#tap').click();
    await p.locator('#detail').waitFor();
    assert.equal(await hint.isVisible(), false, '기대값: 구간을 고르는 동안은 안내가 없다');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376 구간 안내의 본문과 강조는 밝은 화면에서 보조색과 글자색이고 어두운 화면에서는 원래 색이다', OPT, async t => {
  const { server, browser } = await start(t);
  for (const theme of ['light', 'dark']) {
    const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
    await dev.ctx.addInitScript(value => localStorage.setItem('lt72.theme', value), theme);
    await home(dev);
    await openAdd(p);
    await film(p);
    const hint = p.locator('#tapSay');
    assert.ok(await hint.isVisible(), '기대값: 영상이 있는 두 테마에서 구간 안내가 보인다');
    const colors = await hint.evaluate(el => {
      const ref = document.createElement('span');
      el.parentNode.append(ref);
      const resolve = value => {
        ref.style.color = value;
        return getComputedStyle(ref).color;
      };
      const light = [resolve('var(--soft)'), resolve('var(--ink)')];
      ref.remove();
      return {
        theme: document.documentElement.dataset.theme, light,
        shown: [getComputedStyle(el).color, getComputedStyle(el.querySelector('b')).color]
      };
    });
    assert.equal(colors.theme, theme);
    if (theme === 'light') {
      assert.deepEqual(colors.shown, ['rgb(112, 110, 119)', 'rgb(37, 36, 43)'],
        '기대값: 밝은 화면 안내의 본문과 강조가 각각 #706e77, #25242b로 보인다');
    }
    assert.deepEqual(colors.shown, theme === 'light' ? colors.light : ['rgb(201, 201, 212)', 'rgb(255, 255, 255)'],
      '기대값: 구간 안내 두 부분의 실제 글자색이 테마에 맞는다');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376 구간 안내는 영어 단추 이름을 넣은 영어 문장으로 보이고 나머지 네 언어에서는 숨긴다', OPT, async t => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  for (const lang of ['en', 'ja', 'es', 'pt', 'th']) {
    await dev.go('/v51/?lang=' + lang);
    await up(p);
    await until(p, code => Lang.now === code, lang);
    assert.equal(await p.locator('html').getAttribute('lang'), lang === 'pt' ? 'pt-BR' : lang);
    await openAdd(p);
    await film(p);
    const hint = p.locator('#tapSay');
    assert.equal(await hint.isVisible(), lang === 'en', '기대값: 영어에서만 안내가 보인다: ' + lang);
    if (lang === 'en') {
      assert.equal(await p.locator('#tap').innerText(), 'This part');
      assert.equal(await hint.locator('b').innerText(), '[This part]');
      assert.equal(await hint.innerText(), 'Tap [This part] to save a few seconds before and after this moment.',
        '기대값: 단추 이름을 포함한 전체 안내가 한국어 대체 없이 영어로 나온다');
    }
  }
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3376 휴대폰에서 다른 마음은 두 칸이고 쇼츠 옆에서는 한 줄에 한 단추다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const kind of ['part', 'whole', 'short']) {
    const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
    await home(dev);
    await openAdd(p);
    await film(p, kind === 'short' ? 'https://www.youtube.com/shorts/shortTest01' : 'https://youtu.be/' + VIDEO);
    await p.locator(kind === 'whole' ? '#whole' : '#tap').click();
    await p.locator('#detail').waitFor();
    const cells = await p.locator('#capFeel button').evaluateAll(list => list.map(b => {
      const { x, y, width, height } = b.getBoundingClientRect();
      const dot = b.querySelector('i').getBoundingClientRect();
      return { x, y, width, height, dot: dot.width };
    }));
    assert.equal(cells.length, 6);
    const [a, b, , , , more] = cells;
    if (kind === 'short') {
      assert.ok(cells.every(v => v.height >= 44), '기대값: 쇼츠 옆 여섯 단추의 높이가 각각 44px 이상이다');
      assert.ok(cells.every((v, i) => v.width >= 44 && v.x === a.x && (!i || v.y >= cells[i - 1].y + cells[i - 1].height)), '기대값: 세로 영상 옆의 여섯 단추는 겹치지 않는다');
    } else {
      assert.ok(more.y > a.y && more.x === a.x && Math.abs(more.width - (b.x + b.width - a.x)) < 1, '기대값: 다른 마음이 첫 두 단추의 너비를 채운다');
      assert.equal(more.dot, 12, '기대값: 다른 마음의 색점이 너비 12px로 남는다');
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376 영상 전체를 담은 뒤 세로 화면에서는 메모 칸으로 초점을 옮기지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [768, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await p.setViewportSize({ width, height: width === 768 ? 1024 : 900 });
    await home(dev);
    await openAdd(p);
    await film(p, width === 768 ? 'https://youtu.be/wholeTest01' : 'https://youtu.be/' + VIDEO);
    await p.locator('#whole').click();
    await p.locator('#detail').waitFor();
    assert.equal(await p.locator('#cut').isVisible(), false, '기대값: 영상 전체에는 구간을 고르는 막대가 없다');
    assert.ok(await p.locator('#memo').isVisible(), '기대값: 담은 뒤 같은 카드에 메모 칸이 있다');
    assert.equal(await p.locator('#memo').evaluate(e => e === document.activeElement), width === 1366,
      '기대값: 넓은 가로 화면에서만 메모 칸에 바로 쓸 수 있도록 초점을 옮긴다');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376 구간 담기 단추의 그림은 가로와 세로가 만나는 더하기다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await home(dev);
  await openAdd(p);
  await film(p);
  await p.locator('#tap').click();
  await p.locator('#save').waitFor();
  const mark = await p.locator('#save').evaluate(async b => {
    const cs = getComputedStyle(b, '::before'), img = new Image();
    img.src = cs.backgroundImage.slice(5, -2);
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 24, 24);
    const ink = (x, y) => ctx.getImageData(x, y, 1, 1).data[3] > 127;
    return [cs.width, cs.height, ink(12, 12), ink(12, 6), ink(12, 18), ink(6, 12), ink(18, 12), ink(17, 6)];
  });
  assert.deepEqual(mark, ['19px', '19px', true, true, true, true, true, false], '기대값: 담기 앞 19px 그림은 가운데와 네 방향에만 획이 있다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 다른 마음: 낱말 스무 개와 직접 적기가 담기 · 트리 · 내 취향에서 같고, 낱말을 모르는 화면에서도 순간이 깨지지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width, as: width === 390 ? 'subject-b' : 'subject-a' }), { p } = dev; await home(dev); await openAdd(p); await film(p); await p.locator('#tap').click(); await p.locator('#detail').waitFor();
    const feels = p.locator('#capFeel button'); assert.deepEqual(await feels.allInnerTexts(), ['설렘', '웃음', '뭉클', '멋짐', '귀여움', '다른 마음']);
    await feels.last().click(); const box = p.locator('#feelMore'); await box.waitFor(); assert.equal(await box.locator('section button').count(), 20); assert.equal(await box.locator('input').getAttribute('maxlength'), '8');
    const a = await p.evaluate(auditHitOwners, { within: '#feelMore' }); assert.deepEqual([a.small, a.overlaps], [[], []], width + ': 누름 칸');
    await box.getByRole('button', { name: '몰입' }).click(); await box.waitFor({ state: 'detached' }); assert.equal(await feels.last().innerText(), '몰입'); assert.deepEqual(await feels.evaluateAll((l) => l.map((b) => b.getAttribute('aria-pressed'))), ['false', 'false', 'false', 'false', 'false', 'true']);
    // 다섯의 이름을 적으면 그 느낌으로 돌리고, 새 말은 여섯째 색으로 간다
    await feels.last().click(); await box.locator('input').fill('설렘'); await box.locator('input').press('Enter'); await box.waitFor({ state: 'detached' }); assert.equal(await feels.first().getAttribute('aria-pressed'), 'true');
    await feels.last().click(); await box.locator('input').fill('벅<b>차오'); await box.locator('input').press('Enter'); await box.waitFor({ state: 'detached' }); const word = await feels.last().innerText(); assert.ok(word && !/[<>]/.test(word) && word.length <= 8, word);
    await p.locator('#save').click(); await p.locator('#detail').waitFor({ state: 'hidden' }); const key = await p.evaluate(() => Store.trees[0].key), at = await p.evaluate(() => Store.trees[0].moments[0].momentKey);
    const row = () => p.evaluate(async ([k, m]) => (await (await fetch('/api/v5/tree-extras?treeId=' + k)).json()).extras.moments[m], [key, at]); assert.deepEqual([(await row()).shape, (await row()).feel], ['마음', word]);
    // 트리: 같은 낱말이 보이고, 같은 창에서 바꾼다
    await dev.go('/v51/tree?t=' + key); await up(p); const shows = (w) => until(p, ([w, wide]) => wide ? document.querySelector('#tdFeels .feelPlus')?.ariaLabel === w && document.querySelector('#tdFeels .feelPlus').getAttribute('aria-pressed') === 'true' : TreePage.tree?.moments[0]?.feel === w, [w, width > 760]);      // 폰의 트리 화면은 디자인대로 느낌 글을 두지 않는다: 읽은 값으로 본다
    await shows(word); await p.evaluate((m) => TreePage.feel(m, '멋짐', '소름'), at); await shows('소름');
    for (let i = 0; i < 100 && (await row()).feel !== '소름'; i += 1) await p.waitForTimeout(50); assert.deepEqual([(await row()).shape, (await row()).feel], ['멋짐', '소름']);
    // 내 취향: 써 본 낱말이 칩으로 있고, 새 낱말도 넣는다
    await home(dev); await p.evaluate(() => Taste.open()); const taste = p.locator('.tasteBox'); await taste.waitFor(); assert.equal(await taste.locator('[data-k="m:소름"]').count(), 1); await taste.locator('.tastePlus').click(); await box.getByRole('button', { name: '그리움' }).click(); assert.equal(await taste.locator('[data-k="m:그리움"]').getAttribute('aria-pressed'), 'true'); await taste.locator('footer .yes').click(); await taste.waitFor({ state: 'detached' }); assert.ok((await p.evaluate(() => Taste.keys())).includes('m:그리움'));
    // 낱말을 모르는 화면이 색만 바꾸면 앞 낱말은 남지 않고, 5 에서도 순간이 열린다
    await p.evaluate(([k, m]) => fetch('/api/v5/tree-extras', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: k, extras: { moments: { [m]: { shape: '마음', feel: '분노' } } } }) }), [key, at]);
    assert.deepEqual(dev.errors, []); await dev.go('/v5/tree?t=' + key); await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree?.moments.length === 1, null, { timeout: 15000 }); assert.deepEqual(dev.errors, [], '5 의 트리 화면'); await dev.ctx.close();
  }
});
