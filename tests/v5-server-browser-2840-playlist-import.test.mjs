// #3193 5.1 담기 칸 재생목록: 목록 · 영상과 목록이 함께 든 주소 · 이미 담은 것 · 1,000개 · 중간에 끊김 · 다시 하기 ·
// 비공개/믹스/빈 목록/한도/읽지 못한 수 · 새 트리/있던 트리 · 날짜 · 되돌리기 · 손님 · 여러 목록.
// 진짜 유튜브는 부르지 않는다 — /api/youtube/playlist 는 시험이 답하고 i.ytimg.com 그림도 막는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device, page, serverTrees } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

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
  const answer = async (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  const setPlaylist = handler => p.route('**/api/youtube/playlist**', async route => {
    const url = new URL(new URL(route.request().url()).searchParams.get('url') || '');
    const id = url.searchParams.get('list') || '';
    playlistCalls.push(id);
    const out = await handler(id, url, route);
    return answer(route, out.body, out.status || 200);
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
  await p.click('#seePlay'); await p.waitForFunction(() => TreePage.playing);
  assert.deepEqual(await live(), { live: 1, made: before.made, slot: 1 }, '새로 만들지 않고 준비한 재생기로 나온다');
  await p.evaluate(() => LT.go('/space')); await p.waitForFunction(() => document.getElementById('treePage').hidden && window.__yt.players.every(x => x.destroyed || !x.iframe?.isConnected));
  assert.equal(await p.evaluate(() => makePlayer.hot.id + document.getElementById('seeSlot').childElementCount), '0');
  assert.deepEqual(s.dev.errors, []);
});
