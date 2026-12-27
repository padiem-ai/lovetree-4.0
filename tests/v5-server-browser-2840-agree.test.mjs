// #3182 러브트리 5.1 약관 동의와 나이 확인(/v51/agree.js). 서버 규칙은 실제 코드(server/agreement-service.js)와 메모리 저장소가 답한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';

const opt = { skip: REQUIRE ? false : skip, timeout: 120000 };
const SHOTS = process.env.LT_AGREE_SHOTS || '';
const NOW = { terms: '2026-12-01', privacy: '2026-12-02' }, KEY = 'tree-agree-0001', DAY = '2026-12-01T00:00:00.000Z';
const TREE = { id: KEY, subject: '가수', title: '바다 트리', openView: 'tree', coverMomentId: '', coverDesign: '', inbox: false, createdAt: DAY, updatedAt: DAY,
  moments: [{ id: 'mo-agree-00001', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '첫 영상', note: '첫 한마디', emotion: '', date: '2026-12-01', relation: '', links: [], parentId: null, createdAt: DAY, startSeconds: 1, endSeconds: 9 }] };

async function start(t, { width = 1366, agreement = { ...NOW }, ...more } = {}) {
  const server = await startV5Server({ root: SITE, people: [], agreement, ...more }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width }), p = dev.p;
  const up = async (path) => { await dev.go(path); await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick && (!location.pathname.endsWith('/tree') || !!TreePage.tree), null, { timeout: 20000 }); };
  return { server, browser, dev, p, up, box: p.locator('#agree[open]') };
}
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + '/' + name + '.png' }); } };
const treesOf = async (server) => (await server.workspace('subject-a'))?.doc?.trees || [];
const sent = (server, method = 'POST') => server.calls.filter((c) => c.path === '/api/agreement' && c.method === method).length;
// 4.1 에서 만든 것처럼 서버에 바로 넣고 공개한다(5.1 의 저장 길을 지나지 않는다).
async function seed({ server, p }) {
  const status = await p.evaluate(async (tree) => {
    const was = await (await fetch('/api/workspace')).json();
    return (await fetch('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: was.revision, clientKey: 'agree-seed-key-01', expectedSubject: was.subject, trees: { upsert: [tree], remove: [] } }) })).status;
  }, TREE);
  assert.equal(status, 200);
  await server.publish({ treeId: KEY, shareId: 'share' + 'D'.repeat(20) });
}
const comments = (p) => p.evaluate(async () => (await (await fetch('/api/community/shares/share' + 'D'.repeat(20) + '/moments/mo-agree-00001/comments')).json()).comments.map((c) => c.body));
const comment = async (p, words) => {
  const field = p.locator('#sayText');
  if (!await field.isVisible()) await press51(p, '[data-strip=flow]');
  await field.fill(words); await field.press('Enter');
};
// 담기 창에서 [통째로]를 누른다.
const capture = async (p) => {
  await p.evaluate((id) => Composer.open({ url: 'https://www.youtube.com/watch?v=' + id }), VIDEO);
  await p.waitForFunction(() => Composer.on && !document.getElementById('whole').disabled, null, { timeout: 20000 });
  await p.locator('#whole').click();
};
const audit = (p) => p.evaluate(() => {
  const box = document.getElementById('agree'), b = box.getBoundingClientRect(), bad = [];
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data]; };
  const lum = (c) => { const [r, g, l] = rgba(c).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * l; };
  const solid = (c) => rgba(c)[3] === 255;
  for (const e of box.querySelectorAll('button,a,label')) {
    const r = e.getBoundingClientRect();
    if (r.width < 43.6 || r.height < 43.6) bad.push('작음 ' + e.textContent + ' ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0));
    if (r.left < b.left - 1 || r.right > b.right + 1) bad.push('밖 ' + e.textContent);
  }
  for (const e of box.querySelectorAll('h2,p,b,span,a,button:not(:disabled)')) {
    if (!e.textContent.trim()) continue;
    const paint = (n) => getComputedStyle(n).backgroundImage.match(/(?:rgba?|oklab|oklch|color)\([^)]*\)/)?.[0] || getComputedStyle(n).backgroundColor;
    let back = e; while (!solid(paint(back))) back = back.parentElement;
    const x = lum(getComputedStyle(e).color), y = lum(paint(back)), ratio = (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
    if (ratio < 4.5) bad.push('대비 ' + ratio.toFixed(2) + ' ' + e.textContent.slice(0, 20));
  }
  if (box.scrollWidth > box.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth) bad.push('가로 넘침');
  if (/ag_|undefined|\{x\}/.test(box.innerText)) bad.push('글 ' + box.innerText);
  return bad;
});

for (const width of [390, 768, 1366]) {
  test('#3182 새 회원 ' + width + ': 담을 때 한 번 묻고, 미리 고른 것이 없고, 동의하면 하던 담기가 이어진다', opt, async (t) => {
    const s = await start(t, { width }), { server, p, box } = s;
    await s.up('/v51/space');
    assert.equal(sent(server, 'GET'), 0, '둘러보는 동안에는 묻지도 읽지도 않는다');
    await capture(p); await box.waitFor();
    assert.equal(await box.locator('input:checked').count(), 0);
    assert.equal(await box.locator('[aria-pressed=true]').count(), 0);
    assert.equal(await p.locator('#agGo').isDisabled(), true);
    assert.deepEqual(await box.locator('.agRow b').allTextContents(), ['필수', '필수', '선택']);
    assert.deepEqual(await box.locator('.agSee').evaluateAll((list) => list.map((a) => a.href)), await p.evaluate(() => [MyData.links.terms, MyData.links.privacy]));
    assert.deepEqual(await audit(p), []);
    await shot(p, 'new-' + width);
    if (width === 1366) {
      await p.evaluate(() => LT.light('light')); assert.deepEqual(await audit(p), []); await shot(p, 'new-light'); await p.evaluate(() => LT.light('dark'));
    }
    await p.locator('#ag_terms').check(); await p.locator('#ag_privacy').check();
    assert.equal(await p.locator('#agGo').isDisabled(), true, '나이를 고르지 않으면 넘어가지 않는다');
    await box.getByRole('button', { name: '만 14세 이상이에요' }).click();
    assert.equal(await p.locator('#agAll').isChecked(), false, '선택은 고르지 않아도 된다');
    await shot(p, 'picked-' + width);
    assert.equal((await treesOf(server)).length, 0, '묻는 동안에는 저장하지 않는다');
    await p.locator('#agGo').click(); await box.waitFor({ state: 'detached' }).catch(() => {});
    await p.waitForFunction(() => Store.trees.length === 1);
    assert.equal(await p.evaluate(() => Composer.on), true, '담기 창으로 돌아왔다');
    assert.deepEqual(server.agreementsRepo.all().map(({ at, ...row }) => row), [{ productId: 'lovetree', subjectId: 'subject-a', ...NOW, news: false, age14: true }]);
    // 다시 들어와도 더 묻지 않는다.
    await s.up('/v51/space');
    await p.evaluate(() => account.rename(Store.trees[0].key, '새 이름'));
    assert.equal(await p.locator('#agree[open]').count(), 0); assert.equal(sent(server), 1);
    assert.deepEqual(s.dev.errors, []);
  });

  test('#3182 만 14세 미만 ' + width + ': 저장하지 않고 놀이와 추천 트리로 안내하고, 놀이는 그대로 된다', opt, async (t) => {
    const s = await start(t, { width }), { server, p, box } = s;
    await s.up('/v51/space'); await capture(p); await box.waitFor();
    await box.getByRole('button', { name: '만 14세 미만이에요' }).click();
    await box.getByText('지금은 담기와 쓰기를 할 수 없어요').waitFor();
    assert.deepEqual(await audit(p), []); await shot(p, 'young-' + width);
    await box.getByRole('button', { name: '잘못 골랐어요' }).click(); await p.locator('#agGo').waitFor();
    await box.getByRole('button', { name: '만 14세 미만이에요' }).click();
    await box.getByRole('button', { name: '놀이하러 가기' }).click();
    await p.waitForFunction(() => location.pathname === '/v51/play' && !Composer.on && !document.getElementById('plays').hidden);
    await p.evaluate(() => Arcade.open('cup')); await p.waitForFunction(() => Arcade.on);
    assert.equal(await p.locator('#agree[open]').count(), 0);
    assert.deepEqual([(await treesOf(server)).length, sent(server), server.agreementsRepo.all().length], [0, 0, 0], '서버에 아무것도 남지 않는다');
    assert.deepEqual(s.dev.errors, []);
  });
}

test('#3182 이미 가입한 회원: 보는 것과 삭제는 그대로이고, 닫으면 쓰던 댓글이 남고, 동의하면 그 댓글이 올라간다', opt, async (t) => {
  const s = await start(t), { p, box } = s;
  await seed(s); await s.up('/v51/tree?t=' + KEY);
  await comment(p, '쓰던 댓글'); await box.waitFor(); await shot(p, 'comment-1366');
  await p.keyboard.press('Escape'); await p.locator('#toast').getByText('약관에 동의하면').waitFor();
  assert.equal(await p.locator('#sayText').inputValue(), '쓰던 댓글', '쓰던 글이 남아 있다');
  assert.deepEqual(await comments(p), []);
  await p.locator('#sayText').press('Enter'); await box.waitFor();
  await box.getByRole('button', { name: '만 14세 이상이에요' }).click(); await p.locator('#agAll').check(); await p.locator('#agGo').click();
  await p.waitForFunction(() => document.getElementById('sayText').value === '');
  assert.deepEqual(await comments(p), ['쓰던 댓글'], '한 번만 올라간다');
  assert.equal(s.server.agreementsRepo.all()[0].news, true, '모두 동의하기는 선택까지 고른다');
  // 내보내기에 내 동의 기록이 들어간다.
  const [file] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => MyData.exportRecords(null))]);
  const { readFile } = await import('node:fs/promises');
  const saved = JSON.parse(await readFile(await file.path(), 'utf8'));
  assert.deepEqual([saved.agreement.terms, saved.agreement.news, saved.trees.length], [NOW.terms, true, 1]);
  assert.deepEqual(s.dev.errors, []);
});

test('#3182 동의하지 않아도 내 트리를 삭제하고 나만 보기로 돌릴 수 있다', opt, async (t) => {
  const s = await start(t), { p } = s;
  await seed(s); await s.up('/v51/space');
  await p.evaluate((key) => account.open(key, false), KEY);
  assert.equal((await s.server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: KEY })).visibility, 'private');
  await p.evaluate((id) => ServerApi.removeRecord(id), KEY);
  assert.equal((await treesOf(s.server)).length, 0);
  assert.equal(await p.locator('#agree[open]').count(), 0);
});

test('#3182 판이 바뀜: 이미 동의한 사람에게 약관만 다시 묻는다', opt, async (t) => {
  const agreement = { ...NOW }, s = await start(t, { width: 390, agreement }), { server, p, box } = s;
  await server.agreementsRepo.add({ productId: 'lovetree', subjectId: 'subject-a', ...NOW, news: true });
  await seed(s); await s.up('/v51/tree?t=' + KEY);
  await comment(p, '첫 댓글'); await p.waitForFunction(() => document.getElementById('sayText').value === '');
  assert.equal(await box.count(), 0, '지금 판에 동의한 사람에게는 묻지 않는다');
  agreement.terms = '2027-01-01';
  await s.up('/v51/tree?t=' + KEY); await comment(p, '둘째 댓글'); await box.waitFor();
  await box.getByText('약관이 바뀌었어요', { exact: true }).waitFor();
  assert.equal(await box.locator('.agPick,#ag_news').count(), 0, '나이와 새 소식은 다시 묻지 않는다');
  assert.equal(await box.locator('input:checked').count(), 0);
  assert.deepEqual(await audit(p), []); await shot(p, 'again-390');
  await p.locator('#ag_terms').check(); await p.locator('#ag_privacy').check();
  // 창을 읽는 동안 판이 한 번 더 바뀌면 새 판으로 다시 묻는다.
  agreement.terms = '2027-02-01'; await p.locator('#agGo').click(); await box.getByText('방금 약관이 바뀌었어요').waitFor();
  assert.equal(await box.locator('input:checked').count(), 0);
  await p.locator('#agAll').check(); await p.locator('#agGo').click();
  await p.waitForFunction(() => document.getElementById('sayText').value === '');
  assert.deepEqual(server.agreementsRepo.all().map((r) => [r.terms, r.news]), [[NOW.terms, true], ['2027-02-01', true]]);
  assert.equal((await comments(p)).length, 2);
});

test('#3182 저장 실패: 까닭을 알리고 고른 것과 쓰던 글을 둔 채 다시 할 수 있다', opt, async (t) => {
  let broken = 'POST';
  const s = await start(t, { width: 390, fail: (path, method) => (path === '/api/agreement' && method === broken ? 500 : 0) }), { server, p, box } = s;
  await seed(s); await s.up('/v51/tree?t=' + KEY); await comment(p, '쓰던 댓글'); await box.waitFor();
  await box.getByRole('button', { name: '만 14세 이상이에요' }).click(); await p.locator('#ag_terms').check(); await p.locator('#ag_privacy').check(); await p.locator('#agGo').click();
  await box.getByText('동의를 저장하지 못했어요').waitFor(); assert.deepEqual(await audit(p), []); await shot(p, 'fail-390');
  assert.equal(await p.locator('#ag_terms').isChecked(), true); assert.deepEqual(await comments(p), []);
  broken = ''; await p.locator('#agGo').click(); await p.waitForFunction(() => document.getElementById('sayText').value === '');
  assert.deepEqual([await comments(p), server.agreementsRepo.all().length], [['쓰던 댓글'], 1]);
  // 동의 상태를 읽지 못하면 묻지도 저장하지도 않고, 쓰던 글은 남는다.
  broken = 'GET'; await s.up('/v51/tree?t=' + KEY); await comment(p, '다음 댓글'); await p.locator('#toast').getByText(/다시/).waitFor();
  assert.equal(await p.locator('#sayText').inputValue(), '다음 댓글'); assert.equal((await comments(p)).length, 1);
});

test('#3182 로그인 전에 담아 둔 순간: 돌아와서 묻고, 만 14세 미만이면 이 기기에 그대로 둔다', opt, async (t) => {
  const s = await start(t), { server, p, box, dev } = s;
  const draft = () => p.evaluate(() => { const at = (k, d) => JSON.parse(localStorage.getItem(k) || d); return (at('lt72.draft', 'null')?.moments.length || 0) + at('lt72.drafts', '[]').reduce((n, d) => n + d.moments.length, 0); });
  await s.up('/v51/space');
  await p.evaluate((id) => { Store.setDraft({ name: '담아 둔 트리', skin: 'mind', looks: {}, loose: [], moments: [{ momentKey: 'agreedraft1', id, start: 1, hit: 2, end: 9, whole: false, out: false, note: '담아 둔 것', memo: '', shape: '', vertical: false, videoTitle: '영상' }] }); sessionStorage.setItem('lt5.next', '/v51/new'); }, VIDEO);
  await dev.go('/v51/'); await box.waitFor(); await shot(p, 'draft-1366');
  await box.getByRole('button', { name: '만 14세 미만이에요' }).click(); await box.getByRole('button', { name: '추천 트리 보기' }).click();
  await p.waitForFunction(() => location.pathname === '/v51/door' && document.documentElement.classList.contains('up'));
  assert.deepEqual([await draft(), (await treesOf(server)).length], [1, 0]);
  await p.evaluate(() => sessionStorage.setItem('lt5.next', '/v51/new')); await dev.go('/v51/'); await box.waitFor();
  await box.getByRole('button', { name: '만 14세 이상이에요' }).click(); await p.locator('#agAll').check(); await p.locator('#agGo').click();
  await p.waitForFunction(() => location.pathname === '/v51/tree' && !!TreePage.tree);
  assert.deepEqual([await draft(), (await treesOf(server)).length], [0, 1]);
});

test('#3182 스위치 꺼짐: 4.1 이 읽는 값도, 5 와 5.1 도 묻지 않고 동의 길을 부르지 않는다', opt, async (t) => {
  const s = await start(t, { agreement: null }), { server, p, dev } = s;
  assert.equal(await p.evaluate(async () => 'agreement' in await (await fetch('/api/account')).json()), false);
  await seed(s); await s.up('/v51/tree?t=' + KEY); await comment(p, '댓글'); await p.waitForFunction(() => document.getElementById('sayText').value === '');
  await capture(p); await p.waitForFunction(() => Store.trees.length === 2);
  assert.equal(await p.locator('#agree[open]').count(), 0);
  await dev.go('/v5/'); await p.waitForFunction(() => typeof Store === 'object' && Store.nick && Store.trees.length === 2);
  await p.evaluate(() => account.rename(Store.trees[0].key, '5 에서 바꾼 이름'));
  assert.equal(server.calls.filter((c) => c.path === '/api/agreement').length, 0);
});

test('#3182 켜져 있어도 5 는 묻지 않고 지금처럼 저장한다', opt, async (t) => {
  const s = await start(t), { server, p, dev } = s;
  await seed(s); await dev.go('/v5/'); await p.waitForFunction(() => typeof Store === 'object' && Store.nick && Store.trees.length === 1);
  await p.evaluate(() => account.rename(Store.trees[0].key, '5 에서 바꾼 이름'));
  assert.equal((await treesOf(server))[0].title, '5 에서 바꾼 이름');
  assert.equal(server.calls.filter((c) => c.path === '/api/agreement').length, 0);
});

test('#3182·#3183 동의가 켜져 있어도 뒤에서 옮기는 취향 저장은 창을 띄우지 않고, 직접 저장할 때만 묻는다', opt, async (t) => {
  const s = await start(t), { server, p, box } = s, patches = () => server.calls.filter((c) => c.path === '/api/workspace' && c.method === 'PATCH').length;
  await p.evaluate(() => localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { on: ['f:sport'], asked: true } })));
  await s.up('/v51/'); await p.waitForTimeout(700);
  assert.equal(await box.count(), 0, 'silent 저장은 동의 창을 띄우지 않는다');
  assert.equal(await p.locator('dialog.tasteBox').count(), 0);
  assert.equal((await server.workspace('subject-a'))?.doc?.prefs?.taste, undefined);
  assert.equal(patches(), 0, '동의 없이 작업 공간을 고치지 않는다');
  assert.deepEqual(await p.evaluate(() => Taste.saved().on), ['f:sport'], '기기 사본은 그대로다');
  await p.evaluate(() => { Taste.put((v) => ({ ...v, on: ['f:nature'] })).then(() => { window.__tasteSave = true; }, (e) => { window.__tasteSave = e?.code || String(e); }); });
  await box.waitFor();
  await box.getByRole('button', { name: '만 14세 이상이에요' }).click(); await p.locator('#ag_terms').check(); await p.locator('#ag_privacy').check(); await p.locator('#agGo').click();
  await p.waitForFunction(() => window.__tasteSave !== undefined, null, { timeout: 10000 });
  assert.equal(await p.evaluate(() => window.__tasteSave), true, 'explicit taste save result: agreeOpen=' + await box.count());
  assert.ok(((await server.workspace('subject-a'))?.doc?.prefs?.taste?.on || []).includes('f:nature'));
  assert.ok(patches() >= 1);
});
