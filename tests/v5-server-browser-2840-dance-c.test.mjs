// 따라 하기(/v51/dance/) 화면: 꾸미기 · 속바지 · 옆 사람들(#3404). 앞부분은 dance · dance-b 파일에 있다(한 파일이 CI 의 시간을 넘지 않게 나눴다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOW, opts, until, start, visitor, ready, moves } from './helpers/v51-dance.mjs';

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
