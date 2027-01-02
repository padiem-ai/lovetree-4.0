// 따라 하기(/v51/dance/) 화면: 꾸미기 · 속바지 · 옆 사람들 · 내 무대(#3404). 앞부분은 dance · dance-b 파일에 있다(한 파일이 CI 의 시간을 넘지 않게 나눴다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOW, opts, until, start, visitor, ready, moves, still } from './helpers/v51-dance.mjs';

test('#3404 따라 하기: 꾸민 캐릭터를 저장하면 이 기기에 남아 다시 열어도 춘다. 치마 캐릭터는 속바지를 입고, 나이트클럽에서는 옆 사람들의 몸짓을 고른다', opts(180000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, got, open } = await visitor(browser, origin); await open(); await ready(p);
  const worn = () => p.evaluate(() => { const l = []; dance.dolls[0].g.traverse((m) => { if (m.isMesh && /SKIN/.test(m.material.name) && !/FACE|EYE/.test(m.material.name)) { const s = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' }; m.material.onBeforeCompile(s); l.push(s.uniforms.hip9?.value > .3 && /diffuseColor/.test(s.fragmentShader)); } }); return l; });
  for (const k of SLOW ? ['sky'] : ['sky', 'cloud', 'coco', 'ruby', 'cherry', 'cardi', 'neon', 'varsity']) { await p.evaluate((k) => dance.dress(1, k), k); await until(p, (k) => dance.dolls[0].kind === k && dance.dolls[0].ready !== false, k); const l = await worn(); assert.ok(l.length && l.every(Boolean), k + ': 속바지'); }
  await p.evaluate(() => dance.dress(1, 'sky')); await p.locator('#decoO').click(); assert.equal(await p.locator('#deco').isVisible(), true); assert.equal(await p.locator('#bottom').isVisible(), false);
  assert.deepEqual(await p.locator('#decoB .dp').evaluateAll((l) => l.map((e) => e.children.length)), [10, 10]); assert.equal(await p.locator('#decoB img').evaluateAll(async (l) => { await Promise.all(l.map((i) => i.decode())); return l.filter((i) => !i.naturalWidth).length; }), 0);
  await p.locator('#decoB .base').nth(1).click(); await p.locator('#decoB .style').nth(4).click(); await p.locator('#decoN').fill('봄이'); await p.locator('#decoS').click(); await until(p, () => /^my/.test(dance.kind) && document.getElementById('deco').hidden);
  assert.match(await p.locator('#say').innerText(), /^봄이 저장했어요/); const mine = await p.evaluate(() => JSON.parse(localStorage.getItem('lt72.dance.chars'))); assert.deepEqual(mine.map((c) => [c.name, c.look.base, c.look.style]), [['봄이', 'cloud', 'cherry']]); assert.match(mine[0].icon, /^data:image\//);
  await p.reload(); await ready(p); assert.equal(await p.evaluate(() => dance.kind), mine[0].id); await p.locator('#castO').click(); assert.match(await p.locator('#friends .kds').innerText(), /봄이/); await p.locator('#friends .fh button').click();
  assert.ok(!got.some((u) => u.includes('/crowd/')), '손님 그림은 그 무대에서 받는다'); if (SLOW) { assert.deepEqual(errors, []); return; } await p.evaluate(() => dance.dress(1, 'sky', 'night')); await p.locator('#stageO').click(); assert.match(await p.locator('#lampP').innerText(), /옆 사람들\s*막 춤추기\s*박수\s*손 뻗기\s*나랑 같이/);
  for (const n of ['박수', '손 뻗기', '나랑 같이']) { await p.locator('#lampP').getByText(n, { exact: true }).click(); await moves(p); assert.equal(await p.locator('#lampP').getByText(n, { exact: true }).getAttribute('aria-pressed'), 'true'); }
  assert.ok(got.some((u) => u.includes('/crowd/'))); assert.deepEqual(errors, []);
});

test('#3404 내 무대: 고른 노래만 받고, 관객을 부르고, 끝나면 앙코르를 고르며, 떠나면 소리가 모두 멈춘다. 움직임을 줄인 기기에서도 된다', opts(240000), async (t) => {
  const { browser, origin } = await start(t), songs = (got) => [...new Set(got)].filter((u) => /song/.test(u)).map((u) => u.split('/').at(-1));
  for (const [width, calm] of SLOW ? [[390, false]] : [[1366, false], [390, false], [390, true]]) {
    const phone = width === 390, { ctx, p, errors, out, got, open } = await visitor(browser, origin, { width, height: 844, before: () => { if (!localStorage.getItem('lt72.dance.room')) localStorage.setItem('lt72.dance.room', '"arena"'); } });
    if (calm) await p.emulateMedia({ reducedMotion: 'reduce' }); await open(); await ready(p); assert.ok(!got.some((u) => /song|crowd-/.test(u)), '누르기 전에는 소리를 받지 않는다');
    if (phone) { await p.touchscreen.tap(195, 200); await p.evaluate(() => document.querySelector('#tabs [data-t=lamp]').click()); } else await p.locator('#stageO').click(); await until(p, () => Cheer.on && Cheer.state === 'running');
    const tap = (n) => p.locator('#lampP').getByText(n, { exact: true }).click(); if (!await p.evaluate(() => NightBeat.on)) await tap('음악'); await until(p, () => NightBeat.on && NightBeat.tape); assert.deepEqual(songs(got), ['song2-a.data']); await tap('벅찬 곡'); await until(p, () => NightBeat.song === 2 && NightBeat.tape); assert.deepEqual(songs(got), ['song2-a.data', 'song2-c.data'], '고른 노래만 받는다');
    assert.equal(await p.locator('#lampP').getByText('조명 세기').count(), calm ? 0 : 1); const cut = await p.locator('#lampP :is(button,input)').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.right - 4, r.y + r.height / 2); return r.left < 0 || r.right > innerWidth || a !== e; }).map((e) => e.textContent || e.className)); assert.deepEqual(cut, [], '잘리거나 덮인 단추');
    if (phone) { const a = await p.locator('#lampP .beat9:has(+.mv9)').boundingBox(), b = await p.locator('#lampP .mv9').boundingBox(); assert.ok(a.x + a.width <= b.x && a.y < b.y + b.height && b.y < a.y + a.height, '[음악]은 [음악 크기] 막대 왼쪽에 작게'); }
    const at = Number(await p.locator('#lampP .mv9 input').inputValue()); await p.locator('#lampP .mv9 input').fill(String(at - 20)); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.dance.beatV')), String(at - 20));
    await tap('내 무대 시작'); await until(p, () => document.getElementById('mic9')?.textContent === '소리 질러!'); await p.locator('#show9 .row9').waitFor(); assert.equal(await p.locator('#show9 .row9 button').allInnerTexts().then((l) => l.join()), '소리 질러,박수,다 같이 춰'); await moves(p);
    await p.locator('#show9').getByText('박수', { exact: true }).click(); await until(p, () => Cheer.clapping); await p.locator('#show9').getByText('다 같이 춰').click(); await until(p, () => dance.dolls.length === 7);
    if (!calm && !SLOW) { /* 무대 하나가 다 끝날 때까지 기다린다 */ await p.locator('#show9 strong').waitFor({ timeout: 80000 }); assert.equal(await p.locator('#show9 strong').innerText(), '고마워!'); assert.equal(await p.evaluate(() => NightBeat.on), false); await p.locator('#show9').getByText('앙코르', { exact: true }).click(); await p.locator('#show9').getByText('소리 질러').waitFor(); await moves(p); }
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))); await still(p); await until(p, () => !NightBeat.on && !Cheer.on && !Cheer.clapping && NightBeat.state === 'suspended' && Cheer.state === 'suspended'); assert.equal(await p.locator('#show9 button').count(), 0);
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))); await moves(p); assert.deepEqual(errors, []); assert.deepEqual(out, []); await ctx.close();
  }
});
