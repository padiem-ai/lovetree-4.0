// #3193 5.1 담기 칸 재생목록: 목록 · 영상과 목록이 함께 든 주소 · 이미 담은 것 · 1,000개 · 중간에 끊김 · 다시 하기 ·
// 비공개/믹스/빈 목록/한도/읽지 못한 수 · 새 트리/있던 트리 · 날짜 · 되돌리기 · 손님 · 여러 목록.
// 진짜 유튜브는 부르지 않는다 — /api/youtube/playlist 는 시험이 답하고 i.ytimg.com 그림도 막는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device, page, serverTrees } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { tapPlay } from './helpers/v5-server-2840-tree.mjs';

const opt = { skip: REQUIRE ? false : skip, timeout: 120000 };
const SHOTS = process.env.LT_PL_SHOTS || '';
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: SHOTS + '/' + name + '.png' }); } };
const vid = i => 'v' + String(i).padStart(10, '0');
const day = i => '2024-' + String((Math.floor(i / 28) % 12) + 1).padStart(2, '0') + '-' + String((i % 28) + 1).padStart(2, '0');
const item = (i, more = {}) => ({ videoId: vid(i), title: '영상 ' + i, channelTitle: '채널 ' + i, thumbnailUrl: '', uploadDate: day(i), durationSeconds: 60 + i * 5, ...more });
const plUrl = id => 'https://www.youtube.com/playlist?list=' + id;
const LIST = 'PLtest000000000001';

async function start(t, { width = 1366, ...more } = {}) {
  const server = await startV5Server({ root: SITE, people: [], ...more }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width }), p = dev.p;
  await p.route('**/i.ytimg.com/**', r => r.abort());
  const playlistCalls = [];
  const answer = async (route, body, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
  const setPlaylist = handler => p.route('**/api/youtube/playlist**', async route => {
    const url = new URL(new URL(route.request().url()).searchParams.get('url') || '');
    const id = url.searchParams.get('list') || '';
    playlistCalls.push(id);
    const out = await handler(id, url, route);
    return answer(route, out.body, out.status || 200, out.headers || {});
  });
  const up = async path => { await dev.go(path); await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 }); };
  const openComposer = async () => { await p.locator('#menu [data-do=add]').click(); await p.locator('#composer').waitFor({ state: 'visible' }); };
  const paste = async url => { await p.locator('#address').fill(url); };
  const dialog = p.locator('#playlistImport');
  const patches = () => server.calls.filter(c => c.path === '/api/workspace' && c.method === 'PATCH').length;
  return { server, browser, dev, p, openComposer, paste, dialog, setPlaylist, playlistCalls, up, patches };
}

// 화면이 잘리지 않고, 누름 칸이 44px 이상이고, 글 대비가 4.5 이상인지 잰다.
const audit = p => p.evaluate(() => {
  const d = document.getElementById('playlistImport'), r = d.getBoundingClientRect(), bad = [];
  if (!d.open) bad.push('닫힘');
  if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push('창 넘침 ' + JSON.stringify([r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]));
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('문서 가로 넘침');
  for (const e of d.querySelectorAll('button,input,select')) {
    if (!e.getClientRects().length) continue;
    const b = e.getBoundingClientRect();
    if (b.width < 43.5 || b.height < 43.5) bad.push('작음 ' + (e.id || e.className || e.textContent.trim().slice(0, 12)) + ' ' + b.width.toFixed(0) + 'x' + b.height.toFixed(0));
    if (b.left < r.left - 1 || b.right > r.right + 1) bad.push('밖 ' + (e.id || e.className));
  }
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const over = (c, under) => { pen.fillStyle = under; pen.fillRect(0, 0, 1, 1); pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); const [x, y, z] = pen.getImageData(0, 0, 1, 1).data; return 'rgb(' + x + ',' + y + ',' + z + ')'; };
  const lum = c => { const [x, y, z] = c.match(/\d+/g).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * x + .7152 * y + .0722 * z; };
  const back = e => { const list = []; for (let n = e; n; n = n.parentElement) list.unshift(getComputedStyle(n).backgroundColor); return list.reduce((u, c) => over(c, u), 'rgb(0,0,0)'); };
  for (const e of d.querySelectorAll('h2,h3,p,b,small,span,label,button:not(:disabled)')) {
    if (!e.getClientRects().length || !e.textContent.trim()) continue;
    if (e.closest('.pliThumb')) continue;
    const under = back(e), x = lum(over(getComputedStyle(e).color, under)), y = lum(under), ratio = (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
    if (ratio < 4.5) bad.push('대비 ' + ratio.toFixed(2) + ' ' + e.textContent.trim().slice(0, 18));
  }
  if (/pl_[a-zA-Z]|undefined|\[object|\{x\}|\{n\}|\{a\}|\{b\}|\{total\}|\{r\}|\{m\}/.test(d.innerText)) bad.push('글 ' + d.innerText.slice(0, 120));
  return bad;
});

for (const width of [390, 768, 1366]) {
  test('#3193 재생목록 ' + width + ': 목록·이미 담은 영상·고르기·새 트리 저장·날짜·되돌리기', opt, async (t) => {
    const s = await start(t, { width }), { server, p, dev, dialog } = s;
    await s.up('/v51/space');
    const existingId = vid(1);
    await p.evaluate(async ({ id }) => {
      await account.save({ name: '기존 트리', skin: 'mind', moments: [{ momentKey: 'old00000001', id, start: 0, hit: 0, end: 120, whole: true, out: false, note: '', memo: '', shape: '', vertical: false, videoTitle: '이미 담은 영상' }] });
      await Store.load();
    }, { id: existingId });
    const four = [item(1, { title: '이미 담은 영상', uploadDate: '2024-01-02' }), item(2, { title: '둘째 영상', durationSeconds: 3723, uploadDate: '2024-03-04' }), item(3, { title: '셋째 영상', durationSeconds: 45, uploadDate: '2024-02-03' }), item(4, { title: '넷째 영상', durationSeconds: null, uploadDate: '2024-04-05' })];
    await s.setPlaylist(id => ({ body: { playlistId: id, title: '내 재생목록', totalResults: 4, skipped: 2, missing: 1, truncated: false, items: four } }));
    await s.openComposer();
    const before = await serverTrees(server), patchBase = s.patches();
    await s.paste(plUrl(LIST));
    await dialog.waitFor({ timeout: 10000 });
    await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
    const text = await dialog.innerText();
    assert.match(text, /내 재생목록/);
    assert.match(text, /영상 4개를 찾았어요\./);
    assert.match(text, /읽지 못한 영상 3개는 건너뛰었어요\./);
    assert.equal(await dialog.locator('.pliRow').count(), 4);
    assert.equal(await dialog.locator('.pliRow input:checked').count(), 3, '새 영상 셋만 골라 둔다');
    assert.equal(await dialog.locator('.pliRow input:disabled').count(), 1, '이미 담은 영상은 꺼 둔다');
    assert.match(await dialog.locator('.pliRow.is-existing').innerText(), /담은 적 있어요 · 기존 트리/);
    assert.equal(await dialog.locator('.pliName').inputValue(), '내 재생목록', '트리 이름은 목록 이름으로 채운다');
    assert.match(await dialog.locator('.pliRow').first().innerText(), /2024\.01\.02/, '올라온 날을 보여 준다');
    assert.equal(await dialog.locator('#pliAll').isChecked(), true);
    assert.deepEqual(await audit(p), []);
    await shot(p, 'list-' + width);
    // 하나씩 끄고 켜기 · 모두 끄고 켜기
    await dialog.locator('.pliRow').nth(1).locator('input').click();
    assert.equal(await dialog.locator('.pliCount').innerText(), '2개 고름');
    assert.equal(await dialog.locator('#pliAll').evaluate(el => el.indeterminate), true);
    await dialog.locator('.pliRow').nth(1).locator('input').click();
    assert.equal(await dialog.locator('#pliAll').isChecked(), true);
    await dialog.locator('#pliAll').click();
    assert.equal(await dialog.locator('.pliRow input:checked').count(), 0);
    assert.equal(await dialog.locator('#pliSave').isDisabled(), true, '고른 것이 없으면 담지 않는다');
    await dialog.locator('#pliAll').click();
    assert.equal(await dialog.locator('.pliRow input:checked').count(), 3);
    assert.equal(await dialog.locator('#pliSave').innerText(), '3개 담기');
    if (width === 1366) {
      await p.evaluate(() => LT.light('light')); assert.deepEqual(await audit(p), []); await shot(p, 'list-light'); await p.evaluate(() => LT.light('dark'));
    }
    // 누른 때에만 저장한다: 아직 작업 공간에 저장이 없다.
    assert.equal(s.patches(), patchBase, '누르기 전에는 저장하지 않는다');
    assert.equal(JSON.stringify(await serverTrees(server)), JSON.stringify(before));
    await dialog.locator('.pliName').fill('바다 모음');
    await shot(p, 'picked-' + width);
    await dialog.locator('#pliSave').click();
    await p.waitForFunction(() => PlaylistImport.state().view === 'done', null, { timeout: 20000 });
    assert.match(await dialog.innerText(), /3개를 '바다 모음'에 담았어요\./);
    await shot(p, 'done-' + width);
    const trees = (await server.workspace('subject-a')).doc.trees, mine = trees.find(t => t.title === '바다 모음');
    assert.ok(mine, '새 트리 이름을 고친 값으로 만든다');
    assert.equal(trees.length, 2, '기존 트리는 그대로');
    assert.deepEqual(mine.moments.map(m => m.id), ['yt' + vid(3), 'yt' + vid(2), 'yt' + vid(4)], '올라온 날 차례대로 담는다');
    for (const m of mine.moments) {
      const src = four.find(v => 'yt' + v.videoId === m.id);
      assert.equal(m.date, src.uploadDate, '순간 날짜는 영상이 올라온 날');
      assert.equal(m.importedFrom, 'playlist');
      assert.notEqual(m.createdAt.slice(0, 10), m.date, '가져온 날과 올라온 날을 섞지 않는다');
      assert.equal(m.title, src.title);
      assert.equal(m.mediaMetadata.title, src.title);
      assert.equal(m.parentId, m.id === mine.moments[0].id ? null : mine.moments[mine.moments.indexOf(m) - 1].id);
      assert.equal(m.startSeconds, undefined, '통째로 담아 구간을 넣지 않는다');
      assert.equal(m.endSeconds, undefined, '통째로 담아 끝 구간도 지어내지 않는다');
    }
    const old = await server.workspace('subject-a');
    assert.equal(old.doc.trees.find(t => t.title === '기존 트리').moments.length, 1);
    // 닫히지 않고 되돌리기까지
    await dialog.getByRole('button', { name: '되돌리기' }).click();
    await p.waitForFunction(() => PlaylistImport.state().undone === true);
    assert.match(await dialog.innerText(), /방금 담은 것을 되돌렸어요\./);
    const after = (await server.workspace('subject-a')).doc.trees;
    assert.equal(after.length, 1, '되돌리면 새로 만든 트리가 사라진다');
    assert.equal(after[0].title, '기존 트리');
    assert.deepEqual(dev.errors, []);
  });
}

test('#3193 영상과 목록이 함께 든 주소: 이 영상만과 목록 모두 가운데 고른다', opt, async (t) => {
  const s = await start(t, { width: 390 }), { p, dialog } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '함께 든 목록', totalResults: 2, skipped: 0, missing: 0, truncated: false, items: [item(11), item(12)] } }));
  await p.route('https://www.youtube.com/**', r => r.abort());
  await p.route('https://www.youtube-nocookie.com/**', r => r.abort());
  await s.openComposer();
  const both = 'https://www.youtube.com/watch?v=' + VIDEO + '&list=' + LIST;
  await s.paste(both);
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /이 영상만 담을까요, 목록을 모두 볼까요\?/);
  assert.equal(await dialog.getByRole('button', { name: '이 영상만' }).count(), 1);
  assert.equal(await dialog.getByRole('button', { name: '목록 모두' }).count(), 1);
  assert.equal(s.playlistCalls.length, 0, '고르기 전에는 목록을 부르지 않는다');
  await dialogueShot(p, 'choice-390');
  await dialog.getByRole('button', { name: '목록 모두' }).click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  assert.equal(await dialog.locator('.pliRow').count(), 2);
  assert.deepEqual(s.playlistCalls, [LIST]);
  await dialog.locator('.pliX').click();
  await dialog.waitFor({ state: 'hidden' }).catch(() => {});
  await p.waitForFunction(() => !PlaylistImport.on);
  // 다시 붙여 이 영상만 고른다: 목록을 부르지 않고 담기 창이 영상으로 이어 간다.
  await s.paste(both);
  await dialog.waitFor();
  const callsBefore = s.playlistCalls.length;
  await dialog.getByRole('button', { name: '이 영상만' }).click();
  await p.waitForFunction(() => !PlaylistImport.on);
  assert.equal(s.playlistCalls.length, callsBefore, '이 영상만은 목록을 부르지 않는다');
  assert.equal(await p.locator('#address').inputValue(), both, '붙인 주소가 남는다');
  await p.waitForTimeout(200);
  assert.equal(await p.locator('#composer').isVisible(), true);
});
async function dialogueShot(p, name) { await shot(p, name); }

test('#3193 1,200개 목록: 앞의 1,000개만 보여 주고 나머지 200개는 담을 수 없다고 알린다', opt, async (t) => {
  const s = await start(t, { width: 1366 }), { p, dialog } = s;
  await s.up('/v51/space');
  const big = Array.from({ length: 1200 }, (_, i) => item(i + 1));
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '긴 재생목록', totalResults: 1200, skipped: 0, missing: 0, truncated: false, items: big } }));
  await s.openComposer();
  await s.paste(plUrl(LIST));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  await p.waitForFunction(() => { const l = document.querySelector('#playlistImport .pliList'); return l && l.dataset.drawn === '1' && l.querySelectorAll('.pliRow').length === 1000; }, null, { timeout: 30000 });
  assert.match(await dialog.innerText(), /한 트리에 1,000개까지 담을 수 있어요\. 앞의 1,000개만 보여 주고 나머지 200개는 담을 수 없어요\./);
  assert.equal(await dialog.locator('.pliRow').count(), 1000, '1,000개까지');
  assert.equal(await dialog.locator('.pliRow input:checked').count(), 1000);
  assert.equal(await dialog.locator('.pliCount').innerText(), '1000개 고름');
  await dialog.locator('#pliAll').click();
  assert.equal(await dialog.locator('.pliRow input:checked').count(), 0);
  assert.equal(await dialog.locator('.pliCount').innerText(), '0개 고름');
  await dialog.locator('#pliAll').click();
  assert.equal(await dialog.locator('.pliRow input:checked').count(), 1000);
  assert.equal(await dialog.locator('.pliCount').innerText(), '1000개 고름');
  assert.equal(await dialog.locator('#pliSave').innerText(), '1000개 담기');
  assert.equal(s.patches(), 0, '누르기 전에는 저장하지 않는다');
  await shot(p, 'limit-1000-1366');
  assert.deepEqual(await audit(p), []);
});

test('#3193 1,000개를 골라 끝까지: 나누어 담고 진행 수를 사실대로 알린다', opt, async (t) => {
  const s = await start(t, { width: 1366, delay: (path, method) => path === '/api/workspace' && method === 'PATCH' ? 25 : 0 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  const many = Array.from({ length: 1000 }, (_, i) => item(i + 1));
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '천 개 목록', totalResults: 1000, skipped: 0, missing: 0, truncated: false, items: many } }));
  await s.openComposer();
  await s.paste(plUrl(LIST));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  await p.waitForFunction(() => { const l = document.querySelector('#playlistImport .pliList'); return l && l.dataset.drawn === '1' && l.querySelectorAll('.pliRow').length === 1000; }, null, { timeout: 30000 });
  const before = s.patches();
  await dialog.locator('#pliSave').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'saving');
  assert.match(await dialog.locator('.pliSavingNow').first().innerText(), /1000개 가운데 \d+개 담았어요/);
  assert.equal(await dialog.locator('[role=progressbar]').getAttribute('aria-valuemax'), '1000');
  await p.waitForFunction(() => PlaylistImport.state().view === 'done', null, { timeout: 90000 });
  assert.match(await dialog.innerText(), /1000개를 '천 개 목록'에 담았어요\./);
  const trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 1);
  assert.equal(trees[0].moments.length, 1000);
  assert.equal(new Set(trees[0].moments.map(m => m.id)).size, 1000);
  assert.equal(s.patches() - before >= 40, true, '50개씩 나누어 담고 날짜를 고친다');
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 중간에 끊김: 어디까지 담겼는지 사실대로 알리고 다시 하면 두 번 담기지 않는다', opt, async (t) => {
  let failAt = 3, patches = 0;
  const s = await start(t, { width: 390, fail: (path, method) => { if (path === '/api/workspace' && method === 'PATCH') { patches += 1; if (patches === failAt) return 500; } return 0; } }), { p, dialog, server } = s;
  await s.up('/v51/space');
  const many = Array.from({ length: 120 }, (_, i) => item(i + 1));
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '끊긴 목록', totalResults: 120, skipped: 0, missing: 0, truncated: false, items: many } }));
  await s.openComposer();
  await s.paste(plUrl(LIST));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  assert.equal(await dialog.locator('.pliRow input:checked').count(), 120);
  await dialog.locator('#pliSave').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview' && PlaylistImport.state().partial === true, null, { timeout: 20000 });
  assert.match(await dialog.innerText(), /120개 가운데 50개까지 담겼어요\. 70개는 아직 담기지 않았어요\./);
  assert.equal(await dialog.locator('#pliSave').innerText(), '남은 70개 다시 담기');
  assert.equal(await dialog.locator('.pliRow input:checked').count(), 70);
  assert.equal(await dialog.locator('.pliRow input:disabled').count(), 50);
  assert.match(await dialog.locator('.pliTargetNote').innerText(), /끊긴 목록/);
  await shot(p, 'partial-390');
  const mid = (await server.workspace('subject-a')).doc.trees;
  assert.equal(mid.length, 1, '끊겨도 이미 담긴 50개는 남는다');
  assert.equal(mid[0].moments.length, 50);
  assert.equal(mid[0].moments[0].id, 'yt' + vid(1));
  // 다시 하기: 남은 70개를 같은 트리에 담고, 이미 담긴 50개는 다시 담지 않는다.
  failAt = -1;
  await dialog.locator('#pliSave').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'done', null, { timeout: 20000 });
  assert.match(await dialog.innerText(), /120개를 '끊긴 목록'에 담았어요\./);
  await shot(p, 'partial-done-390');
  const done = (await server.workspace('subject-a')).doc.trees;
  assert.equal(done.length, 1, '두 번째 트리를 만들지 않는다');
  assert.equal(done[0].moments.length, 120);
  assert.equal(new Set(done[0].moments.map(m => m.id)).size, 120, '두 번 담기지 않는다');
  assert.equal(new Set(done[0].moments.map(m => m.videoId ?? m.url)).size, 120);
  for (const m of done[0].moments) {
    const src = many.find(v => 'yt' + v.videoId === m.id);
    assert.equal(m.date, src.uploadDate);
    assert.equal(m.importedFrom, 'playlist');
  }
  assert.equal(patches >= 6, true, '나누어 담았다');
});

test('#3193 서로 다른 안내: 비공개·믹스·빈 목록·하루 한도 끝남·읽지 못한 영상 수', opt, async (t) => {
  const s = await start(t, { width: 390 }), { p, dialog } = s;
  await s.up('/v51/space');
  const err = (status, code, reason) => ({ status, body: { error: { code, message: 'x', ...(reason ? { details: { reason } } : {}) } } });
  await s.setPlaylist(id => {
    if (id === 'PLprivate00000000001') return err(404, 'youtube_playlist', 'not_found');
    if (id === 'RDmix000000000000001') return err(404, 'youtube_playlist', 'mix');
    if (id === 'PLequota000000000001') return err(503, 'youtube_unavailable', 'quota');
    if (id === 'PLEmpty0000000000001') return { body: { playlistId: id, title: '빈 목록', totalResults: 0, skipped: 0, missing: 0, truncated: false, items: [] } };
    if (id === 'PLnone00000000000001') return { body: { playlistId: id, title: '못 읽음', totalResults: 2, skipped: 0, missing: 2, truncated: false, items: [] } };
    return { body: { playlistId: id, title: '섞인 목록', totalResults: 1, skipped: 3, missing: 2, truncated: false, items: [item(21)] } };
  });
  await s.openComposer();
  const seen = [];
  for (const [id, want] of [['PLprivate00000000001', /비공개이거나 없는 유튜브 재생목록이에요\. 비공개 목록이라면 유튜브에서 '일부 공개'로 바꾼 뒤 다시 붙여 주세요\./], ['RDmix000000000000001', /믹스 목록은 담을 수 없어요\. 유튜브 재생목록 주소를 붙여 주세요\./], ['PLequota000000000001', /오늘은 유튜브 재생목록을 더 불러올 수 없어요/], ['PLEmpty0000000000001', /유튜브 재생목록에는 담을 영상이 없어요/], ['PLnone00000000000001', /유튜브 재생목록에 영상 2개가 있지만 지금은 읽을 수 없어요/]]) {
    await p.locator('#address').fill(plUrl(id));
    await p.waitForFunction(() => ['fail', 'preview'].includes(PlaylistImport.state().view), null, { timeout: 10000 });
    const text = await dialog.innerText();
    assert.match(text, want, id);
    assert.match(text, /유튜브 재생목록/, id + ' 는 유튜브 재생목록이라고 적는다');
    assert.deepEqual(await audit(p), []);
    if (id === 'PLprivate00000000001') await shot(p, 'private-390');
    if (id === 'PLequota000000000001') await shot(p, 'quota-390');
        seen.push(await dialog.locator('.pliMsg').innerText());
    await dialog.locator('.pliX').click();
    await p.waitForFunction(() => !PlaylistImport.on);
    await p.waitForTimeout(30);
  }
  assert.equal(new Set(seen).size, 5, '다섯 안내가 서로 다르다');
  // 읽지 못한 영상 수는 목록이 있을 때도 따로 알린다.
  await p.locator('#address').fill(plUrl('PLmixedcount00000001'));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview', null, { timeout: 10000 });
  assert.match(await dialog.innerText(), /읽지 못한 영상 5개는 건너뛰었어요\./);
  await shot(p, 'mixed-390');
  assert.deepEqual(await audit(p), []);
});

test('#3193 있던 트리에 더하기: 고른 트리에 담고 되돌리면 원래 순간만 남는다', opt, async (t) => {
  const s = await start(t, { width: 768 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  await p.evaluate(async ({ id }) => {
    await account.save({ name: '있던 트리', skin: 'mind', moments: [{ momentKey: 'keep0000001', id, start: 0, hit: 0, end: 90, whole: true, out: false, note: '원래 순간', memo: '', shape: '', vertical: false, videoTitle: '원래 영상' }] });
    await Store.load();
  }, { id: vid(30) });
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '더할 목록', totalResults: 2, skipped: 0, missing: 0, truncated: false, items: [item(31), item(32)] } }));
  await s.openComposer();
  await s.paste(plUrl(LIST));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  const sel = dialog.locator('#pliTree');
  assert.equal(await sel.locator('option').count(), 2, '새 트리 + 있던 트리');
  const key = (await serverTrees(server))[0].id;
  await sel.selectOption(key);
  assert.equal(await dialog.locator('.pliName').isVisible(), false, '있던 트리는 이름을 묻지 않는다');
  await dialog.locator('#pliSave').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'done', null, { timeout: 20000 });
  let trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 1);
  assert.deepEqual(trees[0].moments.map(m => m.id), ['keep0000001', 'yt' + vid(31), 'yt' + vid(32)]);
  assert.equal(trees[0].moments[0].note, '원래 순간');
  await dialog.getByRole('button', { name: '되돌리기' }).click();
  await p.waitForFunction(() => PlaylistImport.state().undone === true);
  trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 1);
  assert.deepEqual(trees[0].moments.map(m => m.id), ['keep0000001'], '되돌리면 원래 순간만 남는다');
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 두 번 눌러도, 새로 고침 뒤에 다시 해도 같은 영상이 두 번 들어가지 않는다', opt, async (t) => {
  const s = await start(t, { width: 1366 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  const six = Array.from({ length: 6 }, (_, i) => item(i + 1));
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '두 번 막기', totalResults: 6, skipped: 0, missing: 0, truncated: false, items: six } }));
  await s.openComposer();
  await s.paste(plUrl(LIST));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  await p.evaluate(() => { const b = document.getElementById('pliSave'); b.click(); b.click(); });
  await p.waitForFunction(() => PlaylistImport.state().view === 'done', null, { timeout: 20000 });
  let trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 1);
  assert.equal(trees[0].moments.length, 6);
  assert.equal(new Set(trees[0].moments.map(m => m.id)).size, 6);
  // 새로 고침 뒤 같은 주소를 다시 붙여도 이미 담은 영상은 꺼져 있고 담기지 않는다.
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 });
  await s.openComposer();
  await p.locator('#address').fill(plUrl(LIST));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview', null, { timeout: 10000 });
  const dlg = p.locator('#playlistImport');
  assert.equal(await dlg.locator('.pliRow').count(), 6);
  assert.equal(await dlg.locator('.pliRow input:disabled').count(), 6, '이미 담은 영상은 꺼 둔다');
  assert.equal(await dlg.locator('.pliRow input:checked').count(), 0);
  assert.equal(await dlg.locator('#pliSave').isDisabled(), true);
  assert.match(await dlg.innerText(), /담은 적 있어요/);
  trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 1);
  assert.equal(new Set(trees[0].moments.map(m => m.id)).size, 6);
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 700개 있는 트리에 담기: 순간과 합쳐 1,000개까지만 담는다', opt, async (t) => {
  const s = await start(t, { width: 1366 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  const key = await p.evaluate(async () => {
    const id = i => 'm' + String(i).padStart(10, '0');
    const moments = Array.from({ length: 700 }, (_, i) => ({ momentKey: id(i), id: id(i), start: 0, hit: 0, end: 60, whole: true, out: false, note: '', memo: '', shape: '', vertical: false, videoTitle: '원래 영상 ' + i }));
    const got = await account.save({ name: '원래 트리', kind: 'basic', skin: 'mind', moments });
    await Store.load();
    return got.key;
  });
  assert.ok(key, '700개 트리를 만든다');
  const many = Array.from({ length: 350 }, (_, i) => item(i + 1));
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '더할 긴 목록', totalResults: 350, skipped: 0, missing: 0, truncated: false, items: many } }));
  await s.openComposer();
  await s.paste(plUrl(LIST));
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  await p.waitForFunction(() => { const l = document.querySelector('#playlistImport .pliList'); return l && l.dataset.drawn === '1' && l.querySelectorAll('.pliRow').length === 350; }, null, { timeout: 30000 });
  await dialog.locator('#pliTree').selectOption(key);
  assert.match(await dialog.locator('.pliCap').innerText(), /이 트리에는 순간이 이미 700개 있어요\. 트리와 합쳐 1,000개까지라 300개까지 더 담을 수 있어요\./);
  assert.equal(await dialog.locator('.pliRow input:checked').count(), 300);
  assert.equal(await dialog.locator('.pliCount').innerText(), '300개 고름');
  assert.equal(await dialog.locator('#pliSave').innerText(), '300개 담기');
  assert.deepEqual(await audit(p), []);
  await dialog.locator('#pliSave').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'done', null, { timeout: 30000 });
  assert.match(await dialog.innerText(), /300개를 '원래 트리'에 담았어요\./);
  const trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 1);
  assert.equal(trees[0].moments.length, 1000);
  assert.equal(new Set(trees[0].moments.map(m => m.id)).size, 1000);
  assert.equal(trees[0].moments.filter(m => m.importedFrom === 'playlist').length, 300);
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 손님: 가입 창으로 잇고 붙인 주소가 남는다', opt, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const g = await page(browser, server.origin, { width: 390, lang: 'ko' }), p = g.p;
  await p.route('**/i.ytimg.com/**', r => r.abort());
  let called = 0;
  await p.route('**/api/youtube/playlist**', r => { called += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ playlistId: LIST, title: '손님 목록', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(41)] }) }); });
  await g.go('/v51/');
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === '', null, { timeout: 20000 });
  await p.locator('#menu [data-do=add]').click(); await p.locator('#composer').waitFor({ state: 'visible' });
  const url = plUrl(LIST);
  await p.locator('#address').fill(url);
  await p.locator('#join[open]').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#address').inputValue(), url, '붙인 주소가 남는다');
  assert.equal(await p.locator('#playlistImport').evaluate(d => d.open), false, '손님은 목록 창을 열지 않고 가입부터');
  assert.equal(called, 0, '손님은 미리보기를 부르지 않는다');
  assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.playlistPending')), url);
  await p.locator('#join .pliX, #join .x').first().click().catch(() => {});
  if (await p.locator('#join').evaluate(d => d.open)) await p.locator('#join [data-shut]').click();
  await p.waitForTimeout(80);
  assert.equal(await p.locator('#address').inputValue(), url, '가입 창을 닫아도 붙인 주소는 남는다');
  // 같은 탭에서 로그인을 마치고 돌아오면 남겨 둔 주소로 목록을 이어서 보여 준다.
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  await p.locator('#playlistImport[open]').waitFor({ timeout: 10000 });
  await p.waitForFunction(() => PlaylistImport.state().view === 'preview', null, { timeout: 10000 });
  assert.equal(await p.locator('#address').inputValue(), url);
  assert.match(await p.locator('#playlistImport').innerText(), /손님 목록/);
  assert.equal(called, 1);
  assert.deepEqual(g.errors, []);
});

const L1 = 'PLmulti000000000001', L2 = 'PLmulti000000000002', L3 = 'PLmulti000000000003';

test('#3193 여러 주소 셋: 목록마다 트리 한 그루, [심기] 전에는 저장하지 않는다', opt, async (t) => {
  const s = await start(t, { width: 1366 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  const lists = { [L1]: { title: '목록 하나', items: [item(1), item(2)] }, [L2]: { title: '목록 둘', items: [item(11), item(12)] }, [L3]: { title: '목록 셋', items: [item(21), item(22)] } };
  await s.setPlaylist(id => { const l = lists[id]; return { body: { playlistId: id, title: l.title, totalResults: l.items.length, skipped: 0, missing: 0, truncated: false, items: l.items } }; });
  await s.openComposer();
  await s.paste([plUrl(L1), plUrl(L2), plUrl(L3)].join(' '));
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 3 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 15000 });
  assert.deepEqual(s.playlistCalls, [L1, L2, L3], '하나씩 차례로 읽는다');
  const cards = dialog.locator('.plmItem');
  assert.equal(await cards.count(), 3);
  for (let i = 0; i < 3; i++) {
    const card = cards.nth(i), title = lists[[L1, L2, L3][i]].title;
    assert.match(await card.locator('.plmStatus').innerText(), new RegExp('^됨 · ' + title));
    assert.match(await card.locator('.plmMeta').innerText(), /^영상 2개$/);
    assert.equal(await card.locator('.plmName').inputValue(), title, '트리 이름은 목록 이름으로 채운다');
  }
  assert.equal(await dialog.locator('#plmPlant').innerText(), '심기');
  assert.equal(await dialog.locator('#plmPlant').isDisabled(), false);
  assert.equal(s.patches(), 0, '누르기 전에는 저장하지 않는다');
  assert.equal((await server.workspace('subject-a'))?.doc?.trees?.length || 0, 0);
  assert.deepEqual(await audit(p), []);
  await cards.nth(0).locator('.plmName').fill('첫 트리');
  await cards.nth(1).getByRole('button', { name: '영상 고르기' }).click();
  assert.equal(await cards.nth(1).locator('.plmList .pliRow').count(), 2);
  assert.equal(await cards.nth(1).locator('.pliCount').innerText(), '2개 고름');
  assert.deepEqual(await audit(p), []);
  await cards.nth(1).locator('.pliAll input').click();
  assert.equal(await cards.nth(1).locator('.pliCount').innerText(), '0개 고름');
  await cards.nth(1).locator('.pliAll input').click();
  assert.equal(await cards.nth(1).locator('.pliCount').innerText(), '2개 고름');
  await cards.nth(1).getByRole('button', { name: '접기' }).click();
  await dialog.locator('#plmPlant').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'multiDone', null, { timeout: 30000 });
  assert.match(await dialog.innerText(), /트리 3그루를 심었어요\./);
  assert.match(await dialog.innerText(), /만든 트리는 모두 나만 보기예요/);
  const trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 3);
  assert.deepEqual(trees.map(t => t.title).sort(), ['목록 둘', '목록 셋', '첫 트리'].sort());
  for (const tr of trees) {
    assert.equal(tr.moments.length, 2);
    assert.equal(tr.moments.every(m => m.importedFrom === 'playlist'), true);
    const vis = await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: tr.id });
    assert.notEqual(vis?.visibility, 'public', '만든 트리는 나만 보기다');
  }
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 여러 목록: 한 목록이 비공개여도 나머지는 읽고 심는다', opt, async (t) => {
  const s = await start(t, { width: 768 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => {
    if (id === 'PLhidden000000000001') return { status: 404, body: { error: { code: 'youtube_playlist', message: 'x', details: { reason: 'not_found' } } } };
    return { body: { playlistId: id, title: id === L1 ? '보이는 하나' : '보이는 둘', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(id === L1 ? 1 : 2)] } };
  });
  await s.openComposer();
  await s.paste([plUrl(L1), plUrl('PLhidden000000000001'), plUrl(L2)].join(' '));
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 3 && PlaylistImport.state().items.every(it => it.status !== 'reading'), null, { timeout: 15000 });
  const cards = dialog.locator('.plmItem');
  assert.match(await cards.nth(0).locator('.plmStatus').innerText(), /^됨/);
  assert.match(await cards.nth(1).locator('.plmStatus').innerText(), /^비공개이거나 없음$/);
  assert.match(await cards.nth(1).innerText(), /비공개이거나 없는 유튜브 재생목록이에요\. 비공개 목록이라면 유튜브에서 '일부 공개'로 바꾸면 돼요\./);
  assert.equal(await cards.nth(1).locator('.plmName').isVisible(), false);
  assert.match(await cards.nth(2).locator('.plmStatus').innerText(), /^됨/);
  assert.deepEqual(s.playlistCalls, [L1, 'PLhidden000000000001', L2], '실패해도 다음 목록을 읽는다');
  assert.equal(s.patches(), 0);
  assert.deepEqual(await audit(p), []);
  await dialog.locator('#plmPlant').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'multiDone', null, { timeout: 20000 });
  assert.match(await dialog.innerText(), /트리 2그루를 심었어요\./);
  const trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 2);
  assert.deepEqual(trees.map(t => t.title).sort(), ['보이는 둘', '보이는 하나'].sort());
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 여러 주소 스물한 개: 앞의 스무 개만 읽고 넘친다고 알린다', opt, async (t) => {
  const s = await start(t, { width: 1366 }), { p, dialog } = s;
  await s.up('/v51/space');
  const ids = Array.from({ length: 21 }, (_, i) => 'PLmany' + String(i + 1).padStart(14, '0'));
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '목록 ' + id.slice(-2), totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(1)] } }));
  await s.openComposer();
  await s.paste(ids.map(plUrl).join(' '));
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 20 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 30000 });
  assert.equal(await dialog.locator('.plmItem').count(), 20, '스무 개까지만');
  assert.match(await dialog.innerText(), /한 번에 스무 개까지 담을 수 있어요\. 앞의 스무 개만 불러올게요\./);
  assert.deepEqual(s.playlistCalls, ids.slice(0, 20), '스무 개만 차례로 읽는다');
  assert.equal(s.patches(), 0);
  assert.deepEqual(await audit(p), []);
});

test('#3193 같은 주소를 두 번 붙여도 목록 하나로 센다', opt, async (t) => {
  const s = await start(t, { width: 1366 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => ({ body: { playlistId: id, title: id === L1 ? '같은 목록 하나' : '다른 목록 둘', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(id === L1 ? 1 : 2)] } }));
  await s.openComposer();
  await s.paste([plUrl(L1), plUrl(L1), plUrl(L2)].join(' '));
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 2 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 15000 });
  assert.equal(await dialog.locator('.plmItem').count(), 2, '같은 주소는 한 번만 센다');
  assert.deepEqual(s.playlistCalls, [L1, L2], '같은 주소는 한 번만 부른다');
  await dialog.locator('#plmPlant').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'multiDone', null, { timeout: 20000 });
  const trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 2);
  assert.deepEqual(trees.map(t => t.title).sort(), ['같은 목록 하나', '다른 목록 둘'].sort());
});

test('#3193 여러 목록: 목록을 빼거나 펼쳐 영상을 고른다', opt, async (t) => {
  const s = await start(t, { width: 390 }), { p, dialog, server } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => {
    const n = id === L1 ? 1 : id === L2 ? 2 : 3;
    const items = n === 2 ? [item(21), item(22)] : [item(n * 10 + 1)];
    return { body: { playlistId: id, title: '고를 목록 ' + n, totalResults: items.length, skipped: 0, missing: 0, truncated: false, items } };
  });
  await s.openComposer();
  await s.paste([plUrl(L1), plUrl(L2), plUrl(L3)].join(' '));
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 3 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 15000 });
  const cards = dialog.locator('.plmItem');
  await cards.nth(1).getByRole('button', { name: '영상 고르기' }).click();
  assert.equal(await cards.nth(1).locator('.plmList .pliRow').count(), 2);
  await cards.nth(1).locator('.plmList .pliRow input').first().click();
  assert.equal(await cards.nth(1).locator('.pliCount').innerText(), '1개 고름');
  assert.deepEqual(await audit(p), []);
  await cards.nth(2).getByRole('button', { name: '빼기' }).click();
  assert.equal(await cards.nth(2).isVisible(), false, '뺀 목록은 감춘다');
  assert.equal(await dialog.locator('#plmPlant').isDisabled(), false);
  await dialog.locator('#plmPlant').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'multiDone', null, { timeout: 20000 });
  assert.match(await dialog.innerText(), /트리 2그루를 심었어요\./);
  const trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 2);
  assert.equal(trees.find(t => t.title === '고를 목록 2').moments.length, 1, '펼쳐서 끈 영상은 담지 않는다');
  assert.equal(trees.find(t => t.title === '고를 목록 3'), undefined);
});

test('#3193 여러 목록: 429를 받으면 서버가 알려 준 시간만큼 기다렸다 이어 간다', opt, async (t) => {
  let throttled = 0;
  const s = await start(t, { width: 1366 }), { p, dialog } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => {
    if (id === L2 && throttled === 0) {
      throttled += 1;
      return { status: 429, headers: { 'retry-after': '1' }, body: { error: { code: 'rate_limited', message: '잠시 뒤 다시 시도해 주세요.' } } };
    }
    return { body: { playlistId: id, title: id === L1 ? '먼저 읽는 목록' : '기다린 뒤 목록', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(id === L1 ? 1 : 2)] } };
  });
  await s.openComposer();
  await s.paste([plUrl(L1), plUrl(L2)].join(' '));
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.some(it => it.wait === 1), null, { timeout: 10000 });
  const card = dialog.locator('.plmItem').nth(1);
  assert.match(await card.locator('.plmStatus').innerText(), /1초 기다렸다 이어 가요/);
  assert.equal(await card.locator('.plmMeta').innerText(), plUrl(L2), '기다리는 동안 목록 주소를 보여 준다');
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 2 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 10000 });
  assert.deepEqual(s.playlistCalls, [L1, L2, L2], '기다린 뒤 같은 목록을 다시 읽는다');
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 여러 목록 중간 저장 실패: 된 트리는 두고 나머지만 다시 심는다', opt, async (t) => {
  let failAt = 3, patchCount = 0;
  const s = await start(t, { width: 1366, fail: (path, method) => { if (path === '/api/workspace' && method === 'PATCH') { patchCount += 1; if (patchCount === failAt) return 500; } return 0; } }), { p, dialog, server } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => ({ body: { playlistId: id, title: id === L1 ? '먼저 심은 트리' : '나중에 심은 트리', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(id === L1 ? 1 : 2)] } }));
  await s.openComposer();
  await s.paste([plUrl(L1), plUrl(L2)].join(' '));
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 2 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 15000 });
  await dialog.locator('#plmPlant').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().error !== '', null, { timeout: 20000 });
  assert.match(await dialog.locator('#plmMsg').innerText(), /트리 1그루를 심었어요\. 1개 목록은 아직 심지 못했어요\./);
  let trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 1, '된 트리는 그대로 둔다');
  assert.equal(trees[0].title, '먼저 심은 트리');
  assert.equal(trees[0].moments.length, 1);
  assert.match(await dialog.locator('.plmItem').nth(1).innerText(), /심지 못했어요\. 잠시 뒤 다시 해 주세요\./);
  failAt = -1;
  await dialog.locator('#plmPlant').click();
  await p.waitForFunction(() => PlaylistImport.state().view === 'multiDone', null, { timeout: 20000 });
  assert.match(await dialog.innerText(), /트리 2그루를 심었어요\./);
  trees = (await server.workspace('subject-a')).doc.trees;
  assert.equal(trees.length, 2, '다시 해도 새 트리를 겹쳐 만들지 않는다');
  assert.deepEqual(trees.map(t => t.title).sort(), ['나중에 심은 트리', '먼저 심은 트리'].sort());
  assert.equal(trees.every(t => t.moments.length === 1), true);
  assert.deepEqual(s.dev.errors, []);
});

test('#3193 여러 목록 손님: 붙인 주소가 모두 남고 돌아오면 모두 이어 읽는다', opt, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const g = await page(browser, server.origin, { width: 390, lang: 'ko' }), p = g.p;
  await p.route('**/i.ytimg.com/**', r => r.abort());
  const called = [];
  await p.route('**/api/youtube/playlist**', r => {
    const u = new URL(new URL(r.request().url()).searchParams.get('url') || '');
    const id = u.searchParams.get('list') || '';
    called.push(id);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ playlistId: id, title: id === L1 ? '손님 하나' : '손님 둘', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(id === L1 ? 1 : 2)] }) });
  });
  await g.go('/v51/');
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === '', null, { timeout: 20000 });
  await p.locator('#menu [data-do=add]').click(); await p.locator('#composer').waitFor({ state: 'visible' });
  const raw = [plUrl(L1), plUrl(L2)].join(' ');
  await p.locator('#address').fill(raw);
  await p.locator('#join[open]').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#address').inputValue(), raw, '붙인 주소가 모두 남는다');
  assert.equal(await p.locator('#playlistImport').evaluate(d => d.open), false, '손님은 목록 창을 열지 않고 가입부터');
  assert.equal(called.length, 0, '손님은 미리보기를 부르지 않는다');
  assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.playlistPending')), raw);
  await p.locator('#join .pliX, #join .x').first().click().catch(() => {});
  if (await p.locator('#join').evaluate(d => d.open)) await p.locator('#join [data-shut]').click();
  await p.waitForTimeout(80);
  assert.equal(await p.locator('#address').inputValue(), raw, '가입 창을 닫아도 붙인 주소는 남는다');
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  await p.locator('#playlistImport[open]').waitFor({ timeout: 10000 });
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 2 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 15000 });
  assert.equal(await p.locator('#address').inputValue(), raw);
  assert.match(await p.locator('#playlistImport').innerText(), /손님 하나/);
  assert.match(await p.locator('#playlistImport').innerText(), /손님 둘/);
  assert.deepEqual(called, [L1, L2]);
  assert.deepEqual(g.errors, []);
});

test('#3193 줄바꿈으로 붙인 여러 주소도 목록마다 카드로 연다', opt, async (t) => {
  const s = await start(t, { width: 1366 }), { p, dialog } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => ({ body: { playlistId: id, title: id === L1 ? '줄 목록 하나' : '줄 목록 둘', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(id === L1 ? 1 : 2)] } }));
  await s.openComposer();
  const raw = [plUrl(L1), plUrl(L2)].join('\n');
  await p.evaluate((text) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const ev = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    document.getElementById('address').dispatchEvent(ev);
  }, raw);
  await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 2 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 15000 });
  assert.equal(await dialog.locator('.plmItem').count(), 2);
  assert.equal(await p.locator('#address').inputValue(), [plUrl(L1), plUrl(L2)].join(' '), '줄바꿈은 빈칸으로 바꿔 담기 칸에 남긴다');
  assert.deepEqual(s.playlistCalls, [L1, L2]);
});

for (const width of [390, 768, 1366]) {
  test('#3193 여러 목록 ' + width + ': 카드·이름칸·단추가 44px·대비 4.5·넘침 0', opt, async (t) => {
    const s = await start(t, { width }), { p, dialog } = s;
    await s.up('/v51/space');
    const ids = [1, 2, 3].map(i => 'PLwidth' + String(width).padStart(4, '0') + String(i).padStart(8, '0'));
    await s.setPlaylist(id => ({ body: { playlistId: id, title: '목록 ' + id.slice(-1), totalResults: 2, skipped: 0, missing: 0, truncated: false, items: [item(1), item(2)] } }));
    await s.openComposer();
    await s.paste(ids.map(plUrl).join(' '));
    await p.waitForFunction(() => PlaylistImport.state().view === 'multi' && PlaylistImport.state().items.length === 3 && PlaylistImport.state().items.every(it => it.status === 'ok'), null, { timeout: 30000 });
    assert.deepEqual(await audit(p), []);
    await shot(p, 'multi-' + width);
    await dialog.getByRole('button', { name: '영상 고르기' }).first().click();
    await p.waitForFunction(() => document.querySelectorAll('#playlistImport .plmExtra .pliRow').length > 0);
    assert.deepEqual(await audit(p), []);
    await shot(p, 'multi-open-' + width);
    assert.deepEqual(s.dev.errors, []);
  });
}

for (const width of [390, 1366]) {
  test('#3193·#3115 ' + width + ': 찾아서 담기 칸과 재생목록 창은 함께 뜨지 않고, 영상과 목록이 함께 든 주소는 한 창만 묻는다', opt, async (t) => {
    const s = await start(t, { width }), { p, dialog } = s;
    await s.up('/v51/space');
    await s.setPlaylist(id => ({ body: { playlistId: id, title: '한 창', totalResults: 1, skipped: 0, missing: 0, truncated: false, items: [item(51)] } }));
    let release; const held = new Promise(r => { release = r; });
    await p.route('**/api/youtube/search**', async r => { await held; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ videoId: vid(52), title: '늦은 답', channelTitle: '', durationSeconds: 60 }] }) }).catch(() => {}); });
    await p.route('**/api/youtube/scene-candidates**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fanScenes: [], chapters: [] }) }));
    const shown = () => p.evaluate(() => ({ find: !document.getElementById('findAddPanel').hidden, list: document.getElementById('playlistImport').open, dialogs: document.querySelectorAll('dialog[open]').length }));
    await s.openComposer();
    // 찾는 중에 재생목록 주소를 붙이면 찾기 칸은 닫히고, 늦게 온 답도 다시 열지 않는다.
    await p.locator('#findAdd').click(); await p.locator('#findAddQ').fill('노래'); await p.locator('#findAddGo').click();
    assert.deepEqual(await shown(), { find: true, list: false, dialogs: 0 });
    await s.paste(plUrl(LIST)); await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
    release(); await p.waitForTimeout(200);
    assert.deepEqual(await shown(), { find: false, list: true, dialogs: 1 });
    assert.equal(await p.locator('#findAdd').getAttribute('aria-expanded'), 'false');
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('playlistImport').open);
    // 영상과 목록이 함께 든 주소: 고르는 창 하나만 뜨고, [이 영상만]이면 목록을 부르지 않고 어느 창도 남지 않는다.
    await p.locator('#findAdd').click(); assert.deepEqual(await shown(), { find: true, list: false, dialogs: 0 });
    const calls = s.playlistCalls.length;
    await s.paste('https://www.youtube.com/watch?v=' + VIDEO + '&list=' + LIST);
    await p.waitForFunction(() => PlaylistImport.state().view === 'choice'); await p.waitForTimeout(150);
    assert.deepEqual(await shown(), { find: false, list: true, dialogs: 1 });
    await dialog.getByRole('button', { name: '이 영상만' }).click(); await p.waitForFunction(() => document.getElementById('inputs').dataset.has === 'video'); await p.waitForTimeout(200);
    assert.deepEqual(await shown(), { find: false, list: false, dialogs: 0 });
    assert.equal(s.playlistCalls.length, calls, '목록을 부르지 않는다');
    assert.deepEqual(s.dev.errors, []);
  });
}

test('#3193·#3181 재생목록으로 담은 트리: 재생기 하나를 미리 준비하고, 누르면 그것으로 바로 나오며, 나가면 0', opt, async (t) => {
  const s = await start(t), { p, dialog } = s;
  await s.up('/v51/space');
  await s.setPlaylist(id => ({ body: { playlistId: id, title: '바로 나오기', totalResults: 3, skipped: 0, missing: 0, truncated: false, items: [item(61), item(62), item(63)] } }));
  await s.openComposer(); await s.paste(plUrl(LIST)); await p.waitForFunction(() => PlaylistImport.state().view === 'preview');
  await dialog.locator('#pliSave').click(); await p.waitForFunction(() => PlaylistImport.state().view === 'done', null, { timeout: 20000 });
  await dialog.getByRole('button', { name: '트리 보러 가기' }).click();
  await p.waitForFunction(() => TreePage.tree?.moments.length === 3 && makePlayer.hot.ready, null, { timeout: 20000 });
  const live = () => p.evaluate(() => { const on = window.__yt.players.filter(x => !x.destroyed); return { live: on.length, made: window.__yt.players.length, slot: on.filter(x => document.getElementById('seeSlot').contains(x.iframe)).length }; });
  const before = await live(); assert.deepEqual([before.live, before.slot], [1, 0], '트는 자리 밖에 하나만 준비한다');
  await tapPlay(p); await p.waitForFunction(() => TreePage.playing);
  assert.deepEqual(await live(), { live: 1, made: before.made, slot: 1 }, '새로 만들지 않고 준비한 재생기로 나온다');
  await p.evaluate(() => LT.go('/space')); await p.waitForFunction(() => document.getElementById('treePage').hidden && window.__yt.players.every(x => x.destroyed || !x.iframe?.isConnected));
  assert.equal(await p.evaluate(() => makePlayer.hot.id + document.getElementById('seeSlot').childElementCount), '0');
  assert.deepEqual(s.dev.errors, []);
});
