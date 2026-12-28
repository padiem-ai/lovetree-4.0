// 따라 하기(/v51/dance/) 화면: 예시 춤을 돌려 보고 따라 하기까지(#3376). 서버는 시험 서버(메모리)이고, 바깥으로 나가는 요청은 모두 막는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOW, opts, until, start, visitor, ready, moves, still } from './helpers/v51-dance.mjs';

// 그림 장치가 없는 컴퓨터에서는 한 폭에 2분이 넘게 걸려 폭마다 따로 잰다
for (const width of SLOW ? [390] : [1366, 390]) test('#3376 따라 하기 ' + width + ': 예시 춤을 돌려 보고, 느리게 · 거울 모드 · 보는 자리 · 사람 수 · 배경 · 캐릭터를 바꾸며 따라 한다', opts(240000), async (t) => {
  const { browser, origin } = await start(t);
  {
    const phone = width === 390, { ctx, p, errors, out, got, open } = await visitor(browser, origin, { width, height: phone ? 844 : 820 }), tap = (s) => p.locator(s).click(), sheet = async (k) => { if (phone) { await p.keyboard.press('Shift'); /* 저절로 사라진 아래 줄을 부른다 */ await p.locator('#tabs [data-t=' + k + ']').click(); } };
    await open(); await ready(p); await moves(p);
    assert.deepEqual(await p.evaluate(() => [dance.kind, dance.crew, dance.room, document.getElementById('sub').textContent]), ['sky', 1, 'slate', '첫 번째로 배운 춤']);
    assert.deepEqual([...new Set(got)].filter((u) => /\/(face|body|crowd|room)\/|^\/v5\/lemon\/|\.data$/.test(u)).sort(), ['/v51/dance/a-sky.data', '/v51/dance/face/sky.webp'], '무대에 선 캐릭터의 것만 받는다');
    // 아직 없는 기능의 단추는 화면에 없다
    const words = await p.locator('body').innerText(); for (const w of ['안무 담기', '공유', '내 춤 ', '원본과 나란히', '뛰어다니기', '다 다르게', '거울 속 나']) assert.ok(!words.includes(w), w);
    const at = (s, k) => p.locator(s).getAttribute(k); await sheet('dance');
    await tap('#slow'); assert.equal(await at('#slow', 'aria-pressed'), 'true'); await tap('#flip'); assert.equal(await at('#flip', 'aria-pressed'), 'true');
    await tap('#play'); const held = await p.evaluate(() => dance.t); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => dance.t), held, '멈추면 춤이 선다'); assert.equal(await at('#play', 'aria-label'), '재생');
    await p.locator('#seek').evaluate((e) => { e.value = 500; e.dispatchEvent(new Event('input', { bubbles: true })); }); assert.ok(Math.abs(await p.evaluate(() => dance.t / dance.M.dur) - .5) < .01); await tap('#play'); await moves(p);
    await tap('#crew'); await p.locator('#crewN').fill('3'); await p.locator('#crewN').press('Enter'); await until(p, () => dance.dolls.length === 3); assert.equal(await p.evaluate(() => new Set(dance.dolls.map((d) => d.kind)).size), 3, '여럿이면 저마다 다른 캐릭터');
    await sheet('view'); for (const v of ['side', 'back', 'top', 'seat', 'near', 'spin', 'front']) { await tap('#views [data-v=' + v + ']'); assert.equal(await at('#views [data-v=' + v + ']', 'aria-pressed'), 'true'); }
    if (phone) await sheet('stage'); else await tap('#stageO'); assert.equal(await p.locator('#stageP button').count(), 15); assert.equal(await p.locator('#stageP i').evaluateAll((l) => l.filter((i) => i.style.background.includes('url(')).length), 14);
    for (const n of SLOW ? [2] : [13, 14, 2]) { await p.locator('#stageP button').nth(n).evaluate((b) => b.click()); await moves(p); }
    if (phone) await sheet('who'); await tap('#castO'); assert.equal(await p.locator('#friends .kds [data-k]').count(), 39); await p.locator('#friends .pp').nth(1).click(); await p.locator('#friends [data-k=neon]').click(); await until(p, () => dance.dolls[1].kind === 'neon' && dance.dolls[1].ready !== false); assert.equal(await p.evaluate(() => dance.dolls[0].kind), 'sky', '고른 사람만 바뀐다'); await p.locator('#friends .pp').nth(0).click();
    const small = await p.locator('button:visible,input:visible').evaluateAll((l) => l.map((e) => [e.id || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.height < 39.5 || r.width < 41.5).map(([n]) => n)); assert.deepEqual(small, [], '누름 칸은 디자인의 크기(막대 40, 멈춤 42)보다 작지 않다');
    const kinds = await p.locator('#friends .kds [data-k]').evaluateAll((l) => l.map((b) => b.dataset.k));
    for (const k of SLOW ? kinds.filter((_, i) => i % 12 === 1) : kinds) { await p.locator('#friends [data-k=' + k + ']').click(); assert.equal(await p.evaluate(() => dance.kind), k); await moves(p); }
    await p.locator('#friends [data-k=heart]').click(); await p.locator('#friends .fh button').click();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // 고른 것은 이 기기에서 기억한다
    const room = await p.evaluate(() => dance.room); await p.reload(); await ready(p); assert.deepEqual(await p.evaluate(() => [dance.kind, dance.room]), ['heart', room]);
    await open('?who=ice'); await ready(p); await until(p, () => dance.kind === 'ice');
    assert.deepEqual(errors, []); assert.deepEqual(out, [], '바깥으로 나가는 요청이 없다'); assert.deepEqual([...new Set(got)].filter((u) => /\.(mp4|wasm)$|\/pose\//.test(u)), []); await ctx.close();
  }
});

test('#3376 따라 하기: 화면을 떠나면 그리기와 소리가 멈추고, 돌아오면 이어진다', opts(120000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, open } = await visitor(browser, origin); await open(); await ready(p);
  await p.locator('#stageO').click(); await p.locator('#stageP button').nth(13).evaluate((b) => b.click()); await p.locator('#cv').click({ position: { x: 200, y: 300 } }); await until(p, () => NightBeat.on && NightBeat.state === 'running');
  const hide = (v) => p.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide(true); assert.equal(await p.evaluate(() => NightBeat.on), false); const a = await p.evaluate(() => dance.t); await p.waitForTimeout(400); assert.equal(await p.evaluate(() => dance.t), a, '가려진 동안 그리지 않는다');
  await hide(false); await moves(p); await until(p, () => NightBeat.on);
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))); await still(p); await until(p, () => !NightBeat.on && NightBeat.state === 'suspended');
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))); await moves(p); assert.equal(await p.evaluate(() => NightBeat.on), true);
  // 닫기: 열린 창이 있으면 그 창부터, 없으면 5.1 로
  await p.locator('#castO').click(); await p.locator('#out').click(); assert.equal(await p.locator('#friends').isVisible(), false); await p.locator('#out').click(); await p.waitForURL(/\/v51\/$/); assert.deepEqual(errors, []);
});

test('#3404 따라 하기: 꾸민 캐릭터를 저장하면 이 기기에 남아 다시 열어도 춘다. 치마 캐릭터는 속바지를 입고, 나이트클럽에서는 옆 사람들의 몸짓을 고른다', opts(180000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, got, open } = await visitor(browser, origin); await open(); await ready(p);
  const worn = () => p.evaluate(() => { const l = []; dance.dolls[0].g.traverse((m) => { if (m.isMesh && /SKIN/.test(m.material.name) && !/FACE|EYE/.test(m.material.name)) { const s = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' }; m.material.onBeforeCompile(s); l.push(s.uniforms.hip9?.value > .3 && /diffuseColor/.test(s.fragmentShader)); } }); return l; });
  for (const k of SLOW ? ['sky', 'cherry'] : ['sky', 'cloud', 'coco', 'ruby', 'cherry', 'cardi', 'neon', 'varsity']) { await p.evaluate((k) => dance.dress(1, k), k); await until(p, (k) => dance.dolls[0].kind === k && dance.dolls[0].ready !== false, k); const l = await worn(); assert.ok(l.length && l.every(Boolean), k + ': 속바지'); }
  await p.evaluate(() => dance.dress(1, 'sky')); await p.locator('#decoO').click(); assert.equal(await p.locator('#deco').isVisible(), true); assert.equal(await p.locator('#bottom').isVisible(), false);
  assert.deepEqual(await p.locator('#decoB .dp').evaluateAll((l) => l.map((e) => e.children.length)), [10, 10]); assert.equal(await p.locator('#decoB img').evaluateAll(async (l) => { await Promise.all(l.map((i) => i.decode())); return l.filter((i) => !i.naturalWidth).length; }), 0);
  await p.locator('#decoB .base').nth(1).click(); await p.locator('#decoB .style').nth(4).click(); await p.locator('#decoN').fill('봄이'); await p.locator('#decoS').click(); await until(p, () => /^my/.test(dance.kind) && document.getElementById('deco').hidden);
  assert.match(await p.locator('#say').innerText(), /^봄이 저장했어요/); const mine = await p.evaluate(() => JSON.parse(localStorage.getItem('lt72.dance.chars'))); assert.deepEqual(mine.map((c) => [c.name, c.look.base, c.look.style]), [['봄이', 'cloud', 'cherry']]); assert.match(mine[0].icon, /^data:image\//);
  await p.reload(); await ready(p); assert.equal(await p.evaluate(() => dance.kind), mine[0].id); await p.locator('#castO').click(); assert.match(await p.locator('#friends .kds').innerText(), /봄이/); await p.locator('#friends .fh button').click();
  assert.ok(!got.some((u) => u.includes('/crowd/')), '손님 그림은 그 무대에서 받는다'); await p.evaluate(() => dance.dress(1, 'sky', 'night')); await p.locator('#stageO').click(); assert.match(await p.locator('#lampP').innerText(), /옆 사람들\s*막 춤추기\s*박수\s*손 뻗기\s*나랑 같이/);
  for (const n of ['박수', '손 뻗기', '나랑 같이']) { await p.locator('#lampP').getByText(n, { exact: true }).click(); await moves(p); assert.equal(await p.locator('#lampP').getByText(n, { exact: true }).getAttribute('aria-pressed'), 'true'); }
  assert.ok(got.some((u) => u.includes('/crowd/'))); assert.deepEqual(errors, []);
});

test('#3404 내 무대: 고른 노래만 받고, 관객을 부르고, 끝나면 앙코르를 고르며, 떠나면 소리가 모두 멈춘다. 움직임을 줄인 기기에서도 된다', opts(240000), async (t) => {
  const { browser, origin } = await start(t), songs = (got) => [...new Set(got)].filter((u) => /song/.test(u)).map((u) => u.split('/').at(-1));
  for (const [width, calm] of SLOW ? [[390, false]] : [[1366, false], [390, false], [390, true]]) {
    const phone = width === 390, { ctx, p, errors, out, got, open } = await visitor(browser, origin, { width, height: 844, before: () => { if (!localStorage.getItem('lt72.dance.room')) localStorage.setItem('lt72.dance.room', '"arena"'); } });
    if (calm) await p.emulateMedia({ reducedMotion: 'reduce' }); await open(); await ready(p); assert.ok(!got.some((u) => /song|crowd-/.test(u)), '누르기 전에는 소리를 받지 않는다');
    if (phone) { await p.keyboard.press('Shift'); await p.locator('#tabs [data-t=lamp]').click(); } else await p.locator('#stageO').click(); await until(p, () => Cheer.on && Cheer.state === 'running');
    const tap = (n) => p.locator('#lampP').getByText(n, { exact: true }).click(); if (!await p.evaluate(() => NightBeat.on)) await tap('음악'); await until(p, () => NightBeat.on && NightBeat.tape); assert.deepEqual(songs(got), ['song2-a.data']); await tap('벅찬 곡'); await until(p, () => NightBeat.song === 2 && NightBeat.tape); assert.deepEqual(songs(got), ['song2-a.data', 'song2-c.data'], '고른 노래만 받는다');
    assert.equal(await p.locator('#lampP').getByText('조명 세기').count(), calm ? 0 : 1); const cut = await p.locator('#lampP :is(button,input)').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.right - 4, r.y + r.height / 2); return r.left < 0 || r.right > innerWidth || a !== e; }).map((e) => e.textContent || e.className)); assert.deepEqual(cut, [], '잘리거나 덮인 단추');
    const at = Number(await p.locator('#lampP .mv9 input').inputValue()); await p.locator('#lampP .mv9 input').fill(String(at - 20)); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.dance.beatV')), String(at - 20));
    await tap('내 무대 시작'); await until(p, () => document.getElementById('mic9')?.textContent === '소리 질러!'); await p.locator('#show9 .row9').waitFor(); assert.equal(await p.locator('#show9 .row9 button').allInnerTexts().then((l) => l.join()), '소리 질러,박수,다 같이 춰'); await moves(p);
    await p.locator('#show9').getByText('박수', { exact: true }).click(); await until(p, () => Cheer.clapping); await p.locator('#show9').getByText('다 같이 춰').click(); await until(p, () => dance.dolls.length === 7);
    if (!calm) { await p.locator('#show9 strong').waitFor({ timeout: 80000 }); assert.equal(await p.locator('#show9 strong').innerText(), '고마워!'); assert.equal(await p.evaluate(() => NightBeat.on), false); await p.locator('#show9').getByText('앙코르', { exact: true }).click(); await p.locator('#show9').getByText('소리 질러').waitFor(); await moves(p); }
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))); await still(p); await until(p, () => !NightBeat.on && !Cheer.on && !Cheer.clapping && NightBeat.state === 'suspended' && Cheer.state === 'suspended'); assert.equal(await p.locator('#show9 button').count(), 0);
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))); await moves(p); assert.deepEqual(errors, []); assert.deepEqual(out, []); await ctx.close();
  }
});
