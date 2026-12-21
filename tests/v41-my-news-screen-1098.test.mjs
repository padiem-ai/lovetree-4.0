import { listenOnSafePort } from './helpers/safe-port.mjs';
// #1098 3단계 — 내 소식 화면: 계정 단추 점(0이면 숨김)·계정 메뉴 입구·목록 창·읽음 뒤 점 지움·
// 불러오기 실패 안내 한 줄·키보드 열기·Esc 닫기·접근성 이름·폭 360·768·1280 × 밤/정원에서 점 위치·창 겹침.
// 크롬이 필요한 실행형 시험이라 LT_MY_NEWS_REQUIRE=1 에서만 실패로 셈한다(미리보기 검사 잡에 연결).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_MY_NEWS_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE && skip) throw new Error(`LT_MY_NEWS_REQUIRE=1 인데 실행 시험을 건너뛴다: ${skip}`);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
function hostHtml() {
  // 실제 창(index.html의 my-news-panel)과 같은 구조를 최소 호스트로 옮겨 그린다 — 셸 전체를 켜지 않고
  // 내 소식 조각만 실제 스타일(shell.css)로 잰다. 서버 응답은 #1159 응답 모양을 그대로 흉내 낸다.
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/v41/state-notice.css"><link rel="stylesheet" href="/v41/shell.css"><link rel="stylesheet" href="/v41/identity.css"></head><body style="margin:0">
<div style="height:56px;display:flex;align-items:center;justify-content:flex-end;padding:0 16px;background:#0b0a10">
<div class="account-slot" style="position:relative;display:inline-block">
<button type="button" class="account-avatar" id="account-avatar" aria-haspopup="menu" aria-expanded="false">나</button>
<div id="account-popover" class="account-popover" role="menu" aria-labelledby="account-avatar" hidden>
<button type="button" role="menuitem" id="account-open-settings">설정</button>
<button type="button" role="menuitem" id="account-my-news">내 소식<span class="account-menu-count" id="account-my-news-count" hidden></span></button>
</div>
</div>
</div>
<dialog id="my-news-panel" data-lt-panel="card" data-lt-news-overlay="" data-lt-return="account-my-news" aria-labelledby="my-news-title"><div class="panel-heading"><div><span class="eyebrow">내 소식</span><h2 id="my-news-title">내 소식</h2></div><button type="button" id="my-news-close" aria-label="내 소식 창 닫기" class="close">×</button></div>
<p class="panel-note">내 트리·순간에 남겨진 ♡·댓글·담기를 하루별로 모아 최신순으로 보여 줍니다. 창을 열면 지금까지 읽은 것으로 남아요.</p>
<div id="my-news-list" class="my-news-list"></div>
<div id="my-news-error" class="panel-note" role="status" hidden></div>
<div class="updates-foot"><button type="button" id="my-news-foot-close">닫기</button></div>
</dialog>
<script type="module">
import { mountMyNews } from '/v41/my-news.mjs';
const $ = id => document.getElementById(id);
const host = { apiLog: { news: 0, count: 0 } };
host.newsAnswer = { ok: true, lines: [
  { day: '2026-11-22', kind: 'heart', count: 5, aiCount: 2, treeId: 't1', momentId: 'm1' },
  { day: '2026-11-22', kind: 'comment', count: 1, treeId: 't1', momentId: 'm1', lastBody: '소식이 될 댓글' },
  { day: '2026-11-21', kind: 'favorite', count: 2, treeId: 't1' }
], lastReadAt: '2026-11-22T09:00:00.000Z' };
host.countAnswer = 3;
const mount = mountMyNews({
  $,
  showPanel: id => $(id).showModal(),
  fetchNews: async () => { host.apiLog.news += 1; return host.newsAnswer; },
  fetchCount: async () => { host.apiLog.count += 1; return host.countAnswer; },
  getTrees: () => [{ id: 't1', title: '첫 무대', moments: [{ id: 'm1', title: '이어지는 순간' }] }],
  onCount: n => {
    $('account-avatar').classList.toggle('has-dot', n > 0);
    const badge = $('account-my-news-count');
    badge.hidden = !(n > 0);
    if (n > 0) badge.textContent = String(n);
  }
});
$('account-my-news').onclick = () => { $('account-popover').hidden = true; void mount.open(); };
$('my-news-close').onclick = () => $('my-news-panel').close();
$('my-news-foot-close').onclick = () => $('my-news-panel').close();
host.mount = mount;
window.__host = host;
mount.refreshCount();
</script></body></html>`;
}
// #2840: 팔로우 줄 화면 시험용 호스트 — 실제 창 구조·스타일 위에 팔로우 줄 하나와 공개 아이디 사람 페이지 이동을 얹는다.
function followHostHtml() {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/v41/state-notice.css"><link rel="stylesheet" href="/v41/shell.css"><link rel="stylesheet" href="/v41/identity.css"><link rel="stylesheet" href="/v41/person-page.css"></head><body style="margin:0">
<div style="height:56px;display:flex;align-items:center;justify-content:flex-end;padding:0 16px;background:#0b0a10">
<div class="account-slot" style="position:relative;display:inline-block">
<button type="button" class="account-avatar" id="account-avatar" aria-haspopup="menu" aria-expanded="false">나</button>
<div id="account-popover" class="account-popover" role="menu" aria-labelledby="account-avatar" hidden>
<button type="button" role="menuitem" id="account-open-settings">설정</button>
<button type="button" role="menuitem" id="account-my-news">내 소식<span class="account-menu-count" id="account-my-news-count" hidden></span></button>
</div>
</div>
</div>
<dialog id="my-news-panel" data-lt-panel="card" data-lt-news-overlay="" data-lt-return="account-my-news" aria-labelledby="my-news-title"><div class="panel-heading"><div><span class="eyebrow">내 소식</span><h2 id="my-news-title">내 소식</h2></div><button type="button" id="my-news-close" aria-label="내 소식 창 닫기" class="close">×</button></div>
<p class="panel-note">내 트리·순간에 남겨진 ♡·댓글·담기를 하루별로 모아 최신순으로 보여 줍니다. 창을 열면 지금까지 읽은 것으로 남아요.</p>
<div id="my-news-list" class="my-news-list"></div>
<div id="my-news-error" class="panel-note" role="status" hidden></div>
<div class="updates-foot"><button type="button" id="my-news-foot-close">닫기</button></div>
</dialog>
<script type="module">
import { mountMyNews } from '/v41/my-news.mjs';
import { personHash } from '/v41/person-route.mjs';
const $ = id => document.getElementById(id);
const host = { openedOwners: [] };
host.newsAnswer = { ok: true, lines: [
  { id: 'follow|h1', day: '2026-12-01', kind: 'follow', targetKind: 'member', shareId: '', treeId: '', momentId: '', count: 1, aiCount: 0, lastAt: '2026-12-01T01:00:00.000Z', actorHandles: ['follow_fan'], otherActorCount: 0 },
  { id: 'h1', day: '2026-11-30', kind: 'heart', targetKind: 'moment', shareId: '${'s'.repeat(24)}', treeId: 't1', momentId: 'm1', count: 2, aiCount: 0, lastAt: '2026-11-30T01:00:00.000Z', actorHandles: ['fan_one'], otherActorCount: 0 }
], lastReadAt: '2026-12-01T02:00:00.000Z' };
const mount = mountMyNews({
  $,
  showPanel: id => $(id).showModal(),
  fetchNews: async () => host.newsAnswer,
  fetchCount: async () => 1,
  getTrees: () => [{ id: 't1', title: '첫 무대', moments: [{ id: 'm1', title: '이어지는 순간' }] }],
  onOpenOwner: handle => {
    const hash = personHash(handle); if (!hash) return;
    host.openedOwners.push(handle);
    $('my-news-panel').close();
    location.hash = hash;
  }
});
$('account-my-news').onclick = () => { $('account-popover').hidden = true; void mount.open(); };
$('my-news-close').onclick = () => $('my-news-panel').close();
$('my-news-foot-close').onclick = () => $('my-news-panel').close();
host.mount = mount;
window.__host = host;
</script></body></html>`;
}
function serve() {
  const server = createServer(async (req, res) => {
    const url = req.url || '/';
    if (url.startsWith('/host2840')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(followHostHtml());
      return;
    }
    if (url.startsWith('/host1098')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(hostHtml());
      return;
    }
    const clean = decodeURIComponent(url.split('?')[0]);
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (!file.startsWith(ROOT)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}
const serverHost = server => `http://127.0.0.1:${server.address().port}`;

test('내 소식 화면 — 점(0이면 숨김)·창 열기·읽음 뒤 점 지움·실패 안내·키보드·Esc·접근성 이름', { skip }, async (t) => {
  const server = await serve();
  const browser = await chromium.launch();
  const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 1280, height: 900 } });
  t.after(async () => { await browser.close(); await new Promise((ok) => server.close(ok)); });
  await page.goto(`${serverHost(server)}/host1098`);
  await page.waitForFunction(() => window.__host?.mount);

  await t.test('안 읽은 수 3 — 계정 단추에 점과 숫자가 함께 보인다', async () => {
    await page.waitForFunction(() => document.getElementById('account-avatar').classList.contains('has-dot'));
    assert.equal(await page.getAttribute('#account-my-news-count', 'hidden'), null, '배지는 보인다');
    assert.equal(await page.textContent('#account-my-news-count'), '3');
  });

  await t.test('안 읽은 수 0 — 점과 숫자는 숨는다', async () => {
    await page.evaluate(() => { window.__host.countAnswer = 0; });
    await page.evaluate(() => window.__host.mount.refreshCount());
    await page.waitForFunction(() => !document.getElementById('account-avatar').classList.contains('has-dot'));
    assert.equal(await page.getAttribute('#account-my-news-count', 'hidden'), '', '배지는 숨는다');
    await page.evaluate(() => { window.__host.countAnswer = 3; });
    await page.evaluate(() => window.__host.mount.refreshCount());
    await page.waitForFunction(() => document.getElementById('account-avatar').classList.contains('has-dot'));
  });

  await t.test('메뉴 항목 누르면 창이 열리고, ♡ 5 한 줄·대상·명예회원 몫이 최신순으로 그려진다', async () => {
    const before = await page.evaluate(() => window.__host.apiLog.news);
    await page.evaluate(() => { document.getElementById('account-popover').hidden = false; });
    await page.click('#account-my-news');
    await page.waitForFunction(() => document.getElementById('my-news-panel').open);
    assert.equal(await page.evaluate(() => window.__host.apiLog.news), before + 1, '목록 한 번 — 읽음 표시는 이 읽기에 서버가 남긴다(#1159)');
    const labels = await page.$$eval('.my-news-label', els => els.map(el => el.textContent));
    assert.deepEqual(labels, ['♡ 5', '댓글 1', '담기 2'], '최신순 그대로');
    assert.ok((await page.textContent('#my-news-list')).includes('첫 무대 · 이어지는 순간'), '대상 이름표');
    assert.ok((await page.textContent('#my-news-list')).includes('AI 명예회원 2'), '명예회원 몫은 구분 이름표로');
    assert.ok((await page.textContent('#my-news-list')).includes('소식이 될 댓글'), '댓글 줄에는 최근 본문');
    assert.equal(await page.evaluate(() => document.getElementById('account-avatar').classList.contains('has-dot')), false, '창을 열었으므로 점은 바로 사라진다');
    assert.equal(await page.getAttribute('#account-my-news-count', 'hidden'), '', '배지도 숨는다');
  });

  await t.test('창에 접근성 이름이 있다(머리글 연결)', async () => {
    assert.equal(await page.getAttribute('#my-news-panel', 'aria-labelledby'), 'my-news-title');
    assert.equal((await page.textContent('#my-news-title')).trim(), '내 소식');
  });

  await t.test('Esc로 창이 닫힌다', async () => {
    assert.ok(await page.evaluate(() => document.getElementById('my-news-panel').open));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('my-news-panel').open);
  });

  await t.test('키보드로도 열린다(메뉴 항목에 초점 → Enter)', async () => {
    // 앞 단계에서 항목을 눌러 메뉴가 접혔다 — 실제로는 계정 단추를 다시 열면 펼쳐진다. 같은 상태를 만든 뒤 초점을 준다.
    await page.evaluate(() => { document.getElementById('account-popover').hidden = false; });
    await page.focus('#account-my-news');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('my-news-panel').open);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('my-news-panel').open);
  });

  await t.test('불러오기 실패 — 창 안에 짧은 안내 한 줄, 점은 지우지 않는다', async () => {
    await page.evaluate(() => {
      window.__host.countAnswer = 2;
      window.__host.newsAnswer = { ok: false, status: 500 };
      return window.__host.mount.refreshCount();
    });
    await page.waitForFunction(() => document.getElementById('account-avatar').classList.contains('has-dot'));
    await page.evaluate(() => window.__host.mount.open());
    await page.waitForFunction(() => document.getElementById('my-news-panel').open);
    assert.equal(await page.evaluate(() => document.getElementById('my-news-error').hidden), false);
    assert.match(await page.textContent('#my-news-error'), /소식을 불러오지 못했어요/);
    assert.equal(await page.evaluate(() => document.getElementById('my-news-list').textContent.trim()), '', '실패한 목록 내용은 남지 않는다');
    assert.equal(await page.evaluate(() => document.getElementById('account-avatar').classList.contains('has-dot')), true, '읽음 표시가 남지 않았으므로 점은 그대로다');
    // #1940 22번: 글 한 줄과 '닫기'뿐이던 실패 안내에 '다시 시도'가 있다(44px 이상). 누르면 다시 받아 와 목록이 그려지고 안내는 걷힌다.
    const retry = page.locator('#my-news-error button');
    assert.equal(await retry.count(), 1, '다시 시도 단추가 하나 있다');
    assert.equal((await retry.textContent()).trim(), '다시 시도');
    const rb = await retry.boundingBox();
    assert.ok(rb.width >= 44 && rb.height >= 44, `다시 시도 누름 영역 44×44 이상(${Math.round(rb.width)}×${Math.round(rb.height)})`);
    assert.match(await page.textContent('#my-news-error'), /내 소식을 불러오지 못했어요/, '무엇이 안 됐는지 말한다');
    const newsCalls = await page.evaluate(() => window.__host.apiLog.news);
    await page.evaluate(() => { window.__host.newsAnswer = { ok: true, lines: [{ day: '2026-11-22', kind: 'heart', count: 5, treeId: 't1', momentId: 'm1' }], lastReadAt: '2026-11-22T09:00:00.000Z' }; });
    await retry.click();
    await page.waitForFunction(() => document.getElementById('my-news-error').hidden === true && document.querySelectorAll('.my-news-label').length === 1, null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => window.__host.apiLog.news), newsCalls + 1, '다시 시도는 목록을 한 번 더 받는다');
    assert.ok(await page.evaluate(() => document.getElementById('my-news-panel').open), '창은 그대로 열려 있다');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('my-news-panel').open);
  });

  await t.test('빈 목록 — 안내 한 줄', async () => {
    await page.evaluate(() => { window.__host.newsAnswer = { ok: true, lines: [], lastReadAt: '2026-11-22T09:00:00.000Z' }; });
    await page.evaluate(() => window.__host.mount.open());
    await page.waitForFunction(() => document.getElementById('my-news-panel').open);
    assert.match(await page.textContent('#my-news-list'), /아직 새 소식이 없어요/);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('my-news-panel').open);
  });

  await t.test('폭 360·768·1280 × 밤/정원 — 점은 단추 안에 있고 창은 계정 단추와 겹치지 않는다', async () => {
    for (const width of [360, 768, 1280]) {
      for (const theme of [null, 'garden']) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(value => {
          if (value) document.documentElement.setAttribute('data-lt-theme', value);
          else document.documentElement.removeAttribute('data-lt-theme');
        }, theme);
        await page.evaluate(() => { document.getElementById('account-popover').hidden = true; });
        // 겹침을 재려면 창이 열려 있어야 한다 — 열 때마다 읽음 표시가 서버에 남는 모양이므로 검사 뒤 점을 되살린다.
        await page.evaluate(() => window.__host.mount.open());
        await page.waitForFunction(() => document.getElementById('my-news-panel').open);
        const measure = await page.evaluate(() => {
          const avatar = document.getElementById('account-avatar').getBoundingClientRect();
          const panel = document.getElementById('my-news-panel').getBoundingClientRect();
          return {
            avatarRight: Math.round(avatar.right),
            avatarBottom: Math.round(avatar.bottom),
            panelTop: Math.round(panel.top), panelWidth: panel.width, panelLeft: panel.left, modal: document.getElementById("my-news-panel").matches(":modal"),
            viewport: document.documentElement.clientWidth,
            dotOn: document.getElementById('account-avatar').classList.contains('has-dot')
          };
        });
        assert.ok(measure.avatarRight <= measure.viewport, `폭 ${width} ${theme || '밤'}: 점 단추가 화면 안에 있다`);
        assert.ok(measure.modal && measure.panelTop >= 0 && Math.abs(measure.panelLeft-(measure.viewport-measure.panelWidth)/2)<2, '가운데 모달로 열리고 화면 안에 있다');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('my-news-panel').open);
      }
    }
    await page.evaluate(() => { window.__host.countAnswer = 3; });
    await page.evaluate(() => window.__host.mount.refreshCount());
    await page.waitForFunction(() => document.getElementById('account-avatar').classList.contains('has-dot'));
  });
});

test('방문 쓰기 ①~⑤ — 메모리 저장소와 세 구분된 세션으로 서버 규칙과 화면 흐름을 잇는다', { skip }, async () => {
 const [{createRateLimiter},{createTree,addMoment},{createWorkspaceService},{createMemoryWorkspaceRepo},
  {createMemoryShareRepo},{createMemoryCommunityRepo},{createMemoryTreeVisibilityRepo},
  {createMyNewsHandler,createMyNewsService},{createMomentCommunityHandler,createMomentCommunityService},
  {createCommunityHandler,createCommunityService},{ApiError}] = await Promise.all([
  import('../server/rate-limit.js'), import('../src/domain.js'), import('../server/workspace-service.js'),
  import('../server/testing/memory-workspace-repo.js'), import('../server/testing/memory-share-repo.js'),
  import('../server/testing/memory-community-repo.js'), import('../server/testing/memory-tree-visibility-repo.js'),
  import('../server/my-news-service.js'), import('../server/moment-community-service.js'),
  import('../server/community-service.js'), import('../server/errors.js')
 ]);
 const PRODUCT='lovetree-test', SHARE='s'.repeat(24);
 let MOMENT='';
 const principal=subjectId=>({productId:PRODUCT,subjectId});
 const clockMs=Date.UTC(2026,10,21,10);
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 let tree=createTree({subject:'윤슬',title:'첫 무대',note:'다시 보고 싶은 빛',emotion:'설렘',date:'2026-11-01',url:''},'2026-11-01T00:00:00.000Z');
 tree=addMoment(tree,{type:'note',note:'둘'},tree.moments[0].id,'2026-11-01T00:00:01.000Z');
 tree=addMoment(tree,{type:'note',note:'셋'},tree.moments[0].id,'2026-11-01T00:00:02.000Z');
 MOMENT=tree.moments[0].id;
 tree={...tree,id:'t'.repeat(24)};
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'visit-seed'});
 const shareRepo=createMemoryShareRepo();
 await shareRepo.create({productId:PRODUCT,shareId:SHARE,subjectId:'alice',treeId:tree.id,entryMomentId:MOMENT,view:'book',momentCount:3});
 const share=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:SHARE,discoverable:true});
 const visibilityRepo=createMemoryTreeVisibilityRepo();
 await visibilityRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,visibility:'public'}); // #1813: 공유한 트리는 공개 행이 있어야 보인다
 const roleFor=async ()=>null;
 const communityRepo=createMemoryCommunityRepo({now:()=>new Date(clockMs).toISOString(),roleFor,isPrivateTree:visibilityRepo.isPrivate});
 communityRepo.seedShares([share]);
 let seq=0;
 const makeId=()=>String(++seq).padStart(24,'c');
 const rateLimiter=createRateLimiter({now:()=>clockMs});
 const momentService=createMomentCommunityService({rateLimiter,communityRepo,shareRepo,workspaceRepo,visibilityRepo,productId:PRODUCT,admin:{roleFor},makeId,now:()=>clockMs});
 const treeService=createCommunityService({rateLimiter,communityRepo,shareRepo,workspaceRepo,visibilityRepo,stageVoteRepo:{resolveMoment:async input=>({stageId:'stub',...input}),popular:async()=>[],detail:async()=>null,setVote:async()=>({voted:true,weeklyVoters:null})},productId:PRODUCT,admin:{roleFor},makeId,now:()=>clockMs});
 const newsService=createMyNewsService({communityRepo,workspaceRepo,productId:PRODUCT,now:()=>clockMs});
 const authenticate=async request=>{const subjectId=String(request.headers?.account||'');if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createMyNewsHandler({authenticate,service:newsService,productId:PRODUCT,
  fallback:createMomentCommunityHandler({authenticate,service:momentService,productId:PRODUCT,
   fallback:createCommunityHandler({authenticate,service:treeService,productId:PRODUCT})})});

 const host=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/v41/state-notice.css"><link rel="stylesheet" href="/v41/shell.css"><link rel="stylesheet" href="/v41/community.css"><link rel="stylesheet" href="/v41/identity.css"></head><body>
 <button id="open-btn" type="button">둘러보기</button><button id="news-open" type="button">내 소식</button>
 <dialog id="community-panel"><header><button data-close="community-panel" type="button">×</button></header><div class="community-tabs"><button type="button" id="community-tab-trees">트리</button><button type="button" id="community-tab-moments">순간</button></div><form id="community-search-form"><label for="community-query">가수·노래·무대 찾기</label><input id="community-query" type="search" maxlength="80" autocomplete="off"><label class="community-sort-label"><span>정렬</span><select id="community-sort"><option value="newest">최신순</option><option value="popular">많이 담긴 순</option></select></label><button type="submit">찾기</button></form><div class="community-group-rail"><div id="community-groups" role="group" tabindex="0"></div></div><p id="community-feedback" role="status"></p><section id="community-list"></section><button id="community-more" type="button" hidden>다음</button><dialog id="community-preview"></dialog></dialog>
 <dialog id="my-news-panel" data-lt-panel="card" data-lt-news-overlay=""><div class="panel-heading"><h2>내 소식</h2><button type="button" id="my-news-close">닫기</button></div><div id="my-news-list" class="my-news-list"></div><p id="my-news-error" role="status" hidden></p></dialog>
 <div id="toast" role="status" hidden></div>
 <script type="module">
 import {createCommunityApi} from '/v41/community-api.mjs';
 import {mountCommunity} from '/v41/community-panel.mjs';
 import {mountMyNews} from '/v41/my-news.mjs';
 const api=createCommunityApi();window.__api=api;window.__opened=null;
 mountCommunity({button:document.getElementById('open-btn'),dialog:document.getElementById('community-panel'),
  onOpenShare:item=>{window.__opened={shareId:item.shareId,momentId:item.cover?.momentId||''};},
  onStartRecord:()=>{},onShareOwn:()=>{},hasOwnTree:()=>true,getArtistGroups:()=>[],notify:()=>{},isMember:()=>true});
 window.__news=mountMyNews({fetchNews:()=>api.myNews(),fetchCount:()=>api.myNewsUnread(),
  getTrees:()=>[{id:'${tree.id}',title:'첫 무대',moments:[{id:'${MOMENT}',title:'이어지는 순간'}]}],
  onOpenLine:line=>{window.__opened=line;},showPanel:id=>document.getElementById(id).showModal()});
 document.getElementById('news-open').onclick=()=>window.__news.open();
 document.getElementById('my-news-close').onclick=()=>document.getElementById('my-news-panel').close();
 document.querySelector('[data-close="community-panel"]').onclick=()=>document.getElementById('community-panel').close();
 </script></body></html>`;
 const server=createServer(async(req,res)=>{
  const clean=decodeURIComponent((req.url||'/').split('?')[0]);
  if(clean==='/host-visit'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(host);return;}
  if(clean.startsWith('/api/')){
   const url=new URL(req.url,'http://127.0.0.1');
   let raw='';for await(const chunk of req)raw+=String(chunk);
   const account=/(?:^|;\s*)lt_test_account=([A-Za-z0-9_-]+)/.exec(String(req.headers.cookie||''))?.[1]||'';
   const result=await handle({method:req.method,path:url.pathname,query:url.searchParams,
    headers:{account,...(req.headers['content-type']?{'content-type':String(req.headers['content-type'])}:{}),...(req.headers['idempotency-key']?{'idempotency-key':String(req.headers['idempotency-key'])}:{})},body:raw});
   res.writeHead(result.status||200,{'content-type':'application/json; charset=utf-8',...(result.headers||{})});
   res.end(JSON.stringify(result.body||{}));return;
  }
  const file=path.join(ROOT,clean);
  try{if((await stat(file)).isFile()){res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});createReadStream(file).pipe(res);return;}}catch{}
  res.writeHead(404);res.end('not found');
 });
 await listenOnSafePort(server,'127.0.0.1');
 const base=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch();
 const contextFor=async who=>{
  const context=await browser.newContext({ locale: 'ko-KR',viewport:{width:1280,height:900}});
  await context.addCookies([{name:'lt_test_account',value:who,url:base}]);
  return context;
 };
 const openPreview=async page=>{
  await page.goto(base+'/host-visit');
  await page.getByRole('button',{name:'둘러보기'}).click();
  await page.waitForSelector('.community-card');
  await page.locator('.community-card').first().click();
  await page.waitForSelector('#community-preview .community-comment-form textarea');
 };
 try {
  const ca=await contextFor('alice'),cb=await contextFor('bob'),cc=await contextFor('carol');
  const pa=await ca.newPage(),pb=await cb.newPage(),pc=await cc.newPage();
  await openPreview(pb);
  await pb.locator('#community-preview .community-comment-form textarea').fill('방문 댓글');
  await pb.locator('#community-preview .community-comment-form button[type=submit]').click();
  await pb.waitForFunction(()=>document.querySelector('#community-preview .community-comment')?.textContent.includes('방문 댓글'));
  // #1443 3단계(11-27 결정 7): 즐겨찾기는 ♡ 줄의 ⋯ 안 맨 위다.
  await pb.locator('#community-preview .community-more-button').click();
  await pb.locator('#community-preview [data-community-action=favorite]').click();
  await pb.locator('#community-preview .community-heart-main').click();
  await pb.evaluate(async ([shareId,momentId])=>{
   await window.__api.momentComment(shareId,momentId,'순간 댓글');
   await window.__api.momentReact(shareId,momentId,true);
  },[SHARE,MOMENT]);
  await pb.waitForTimeout(300);
  const comments=await communityRepo.listComments({productId:PRODUCT,shareId:SHARE,limit:20});
  assert.equal(comments.length,1,'① 방문자가 트리 댓글을 남겼다');
  assert.equal(comments[0].subjectId,'bob');
  assert.equal(comments[0].body,'방문 댓글');
  const stats=await communityRepo.stats({productId:PRODUCT,shareId:SHARE,viewerSubjectId:'bob'});
  assert.equal(stats.favorites,1,'① 즐겨찾기');
  assert.ok(stats.reactions.heart>=1,'① 반응');

  await pa.goto(base+'/host-visit');
  await pa.locator('#news-open').click();
  await pa.waitForFunction(()=>document.querySelector('#my-news-list')?.textContent.includes('순간 댓글'));
  const line=pa.locator('#my-news-list .my-news-line[data-news-moment]',{hasText:'순간 댓글'}).first();
  assert.match(await line.innerText(),/순간 댓글/,'② 주인 내 소식에 방문자 댓글이 보인다');
  await line.click();
  // #1929: 댓글 줄은 그 공유 주소(commentsShareId)도 함께 넘긴다 — 셸이 그 순간의 댓글을 읽고 지울 창을 연다.
   assert.deepEqual(await pa.evaluate(()=>window.__opened),{treeId:tree.id,momentId:MOMENT,commentsShareId:SHARE},'② 줄을 누르면 그 순간과 댓글을 볼 공유 주소가 함께 열린다');

  await openPreview(pa);
  await pa.waitForFunction(()=>[...document.querySelectorAll('#community-preview .community-comment')].some(node=>node.textContent.includes('방문 댓글')));
  const remove=pa.locator('#community-preview .community-comment',{hasText:'방문 댓글'}).locator('button',{hasText:'삭제'});
  assert.equal(await remove.count(),1,'③ 주인에게 삭제 단추가 보인다');
  await remove.click();
  await pa.waitForFunction(()=>![...document.querySelectorAll('#community-preview .community-comment')].some(node=>node.textContent.includes('방문 댓글')));
  const afterDelete=await communityRepo.listComments({productId:PRODUCT,shareId:SHARE,limit:20});
  assert.equal(afterDelete.length,0,'③ 댓글이 지워졌다');
  await pb.evaluate(()=>window.__news.open());
  await pb.waitForSelector('#my-news-panel[open]');
  assert.doesNotMatch(await pb.locator('#my-news-list').innerText(),/방문 댓글/,'③ 방문자 내 소식에 알림이 없다');
  assert.equal((await pb.evaluate(()=>window.__api.myNewsUnread())).unreadCount,0,'③ 안 읽은 수 0');

  await openPreview(pc);
  assert.equal(await pc.locator('#community-preview .community-comment',{hasText:'방문 댓글'}).count(),0,'④ 제3자에게 삭제된 댓글은 보이지 않는다');
  const forbidden=await pc.evaluate(async shareId=>{
   const response=await fetch('/api/community/shares/'+shareId+'/comments/c000000000000000000000001',{method:'DELETE'});
   return {status:response.status,body:await response.json().catch(()=>({}))};
  },SHARE);
  assert.ok([403,404].includes(forbidden.status),`④ 직접 삭제 요청은 거절된다: ${forbidden.status}`);

  await pa.goto(base+'/host-visit');
  await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'alice',blockedSubjectId:'bob'});
  assert.equal(await communityRepo.isBlocked({productId:PRODUCT,blockerSubjectId:'alice',blockedSubjectId:'bob'}),true,'⑤ 주인이 방문자를 차단했다');
  const afterBlock=await pb.evaluate(async shareId=>{
   const response=await fetch('/api/community/shares/'+shareId+'/favorite',{method:'PUT',headers:{'content-type':'application/json'}});
   return {status:response.status,body:await response.json().catch(()=>({}))};
  },SHARE);
  assert.equal(afterBlock.status,403,'⑤ 차단 뒤 방문자 쓰기는 403');
  assert.equal(afterBlock.body.error.code,'community_blocked');
  await visibilityRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,visibility:'private'});
  const afterPrivate=await pb.evaluate(async shareId=>{
   const response=await fetch('/api/community/shares/'+shareId+'/favorite',{method:'PUT',headers:{'content-type':'application/json'}});
   return {status:response.status,body:await response.json().catch(()=>({}))};
  },SHARE);
  assert.equal(afterPrivate.status,403,'⑤ 비공개 뒤 방문자 쓰기도 403');
  assert.equal(afterPrivate.body.error.code,'share_private');
  await shareRepo.revoke({productId:PRODUCT,subjectId:'alice',shareId:SHARE});
  const afterRevoke=await pb.evaluate(async shareId=>{
   const response=await fetch('/api/community/shares/'+shareId+'/favorite',{method:'PUT',headers:{'content-type':'application/json'}});
   return response.status;
  },SHARE);
  assert.ok([403,410].includes(afterRevoke),`⑤ 회수 뒤 방문자 쓰기도 거절된다: ${afterRevoke.status}`);
 } finally {
  await browser.close();
  await new Promise(ok=>server.close(ok));
 }
});

test('#1846 새 답글: 내 소식 점과 목록이 390·1440 밤·정원에서 보인다', {skip}, async()=>{
 const server=await serve();
 let browser=null;
 try{
  browser=await chromium.launch({headless:true});
  for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce',hasTouch:width===390,isMobile:width===390});
   try{
    const page=await ctx.newPage();
    await page.goto(serverHost(server)+'/host1098');
    await page.waitForFunction(()=>window.__host?.mount);
    await page.evaluate(theme=>{
     document.documentElement.dataset.ltTheme=theme;
     window.__host.newsAnswer={ok:true,lines:[{day:'2026-12-01',kind:'reply',count:1,treeId:'foreign-tree',shareId:'s'.repeat(24),lastBody:'받은 답글입니다'}]};
     window.__host.countAnswer=1;
    },theme);
    await page.evaluate(()=>window.__host.mount.refreshCount());
    await page.waitForFunction(()=>document.getElementById('account-avatar').classList.contains('has-dot'));
    await page.evaluate(()=>{document.getElementById('account-popover').hidden=false;});
    await page.locator('#account-my-news').click();
    await page.locator('#my-news-panel[open]').waitFor({state:'visible'});
    const text=await page.locator('#my-news-list').innerText();
    assert.match(text,/새 답글 1/);
    assert.match(text,/받은 답글입니다/);
    assert.match(text,/내 댓글/);
    const rect=await page.locator('.my-news-line').first().boundingBox();
    assert.ok(rect && rect.x>=0 && rect.y>=0 && rect.x+rect.width<=width+2,width+'/'+theme+': 알림 줄 화면 안에 있음');
    const panel=await page.locator('#my-news-panel').boundingBox();
    assert.ok(panel && panel.x>=-2 && panel.x+panel.width<=width+2,width+'/'+theme+': 소식 창 잘림 없음');
    const shotDir=process.env.LT_1846_SHOT_DIR;
    if(shotDir){
     const {mkdir}=await import('node:fs/promises');
     await mkdir(shotDir,{recursive:true});
     await page.screenshot({path:path.join(shotDir,'1846-'+width+'-'+theme+'-reply.png'),animations:'disabled'});
    }
   }finally{await ctx.close();}
  }
 }finally{if(browser)await browser.close();await new Promise(done=>server.close(done));}
});


// #2840: 팔로우 줄 — 1280·390, 한/영 문구와 누르면 사람 페이지(#u/<공개 아이디>)로 가는지 화면에서 확인한다.
test('#2840 팔로우 줄: 1280·390 한/영 문구와 사람 페이지(#u/<아이디>) 이동', { skip }, async () => {
  const server = await serve();
  let browser = null;
  try {
    browser = await chromium.launch({ headless: true });
    const shotDir = process.env.LT_2840_SHOT_DIR;
    for (const [width, height] of [[1280, 900], [390, 844]]) for (const lang of ['ko', 'en']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', ...(width === 390 ? { hasTouch: true, isMobile: true } : {}) });
      try {
        const page = await ctx.newPage();
        await page.goto(serverHost(server) + '/host2840?lang=' + lang);
        await page.waitForFunction(() => window.__host?.mount);
        await page.evaluate(() => { document.getElementById('account-popover').hidden = false; });
        await page.locator('#account-my-news').click();
        await page.locator('#my-news-panel[open]').waitFor({ state: 'visible' });
        const text = await page.locator('#my-news-list').innerText();
        if (lang === 'ko') assert.match(text, /새 팔로워 1/); else assert.match(text, /New followers 1/);
        assert.match(text, /@follow_fan/);
        const row = page.locator('.my-news-follow').first();
        assert.equal(await row.count(), 1);
        const rect = await row.boundingBox();
        assert.ok(rect && rect.x >= -2 && rect.y >= 0 && rect.x + rect.width <= width + 2, width + '/' + lang + ': 팔로우 줄이 화면 안에 있음');
        const panel = await page.locator('#my-news-panel').boundingBox();
        assert.ok(panel && panel.x >= -2 && panel.x + panel.width <= width + 2, width + '/' + lang + ': 소식 창 잘림 없음');
        const link = row.locator('a.my-news-follow-handle');
        assert.equal(await link.getAttribute('href'), '#u/follow_fan');
        assert.equal(await link.innerText(), '@follow_fan');
        if (shotDir) {
          const { mkdir } = await import('node:fs/promises');
          await mkdir(shotDir, { recursive: true });
          await page.screenshot({ path: path.join(shotDir, '2840-follow-' + width + '-' + lang + '.png'), animations: 'disabled' });
        }
        // 1280은 공개 아이디를, 390은 줄 이름표(줄 전체)를 눌러 같은 사람 페이지로 간다.
        if (width === 1280) await link.click();
        else await row.locator('.my-news-label').click();
        await page.waitForFunction(() => location.hash === '#u/follow_fan');
        assert.equal(await page.evaluate(() => location.hash), '#u/follow_fan');
        assert.deepEqual(await page.evaluate(() => window.__host.openedOwners), ['follow_fan']);
        assert.equal(await page.locator('#my-news-panel').evaluate(el => el.open), false, '사람 페이지로 가며 창을 닫는다');
      } finally { await ctx.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(done => server.close(done));
  }
});

// #1940 22번: 내 소식을 못 불러왔을 때 글 한 줄과 '닫기'뿐이던 것에 '다시 시도'를 준다. 글자 대비는 4.5:1 이상(정원에서 3.46:1이던 것).
// 실제 셸을 가짜 서버(내 소식 요청만 오류)로 연다. 누르면 같은 요청을 한 번 더 한다.
test('#1940 22번 내 소식 읽기 실패: 안내와 다시 시도(44px 이상), 글자 대비 4.5:1 이상(1440·390 밤·정원)', { skip: skip || !REQUIRE ? skip || 'LT_MY_NEWS_REQUIRE=1 일 때 실행' : false, timeout: 240000 }, async () => {
  const { openShellState, CONTRAST_FN } = await import('./helpers/shell-states.mjs');
  const { serve: serveShell } = await import('./helpers/screen-audit.mjs');
  const server = await serveShell();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden'], [1440, 900, 'garden']]) {
      const fail = { news: 500 };
      const { ctx, page, errors } = await openShellState(browser, origin, { kind: 'member', screen: 'book', width, height, theme, fail });
      const label = `${width}×${height} ${theme}`;
      try {
        const reads = [];
        page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/community/my-news') reads.push(r.method()); });
        await page.evaluate(() => document.getElementById('account-my-news').click());
        await page.waitForFunction(() => document.getElementById('my-news-panel')?.open, null, { timeout: 15000 });
        await page.waitForSelector('#my-news-error .lt-state', { timeout: 10000 });
        const m = await page.evaluate(() => {
          const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          const card = document.querySelector('#my-news-error .lt-state');
          const button = card.querySelector('button');
          return { text: card.innerText.replace(/\s+/g, ' '), button: box(button), buttonText: button.textContent.trim(), card: box(card), vw: innerWidth, vh: innerHeight, errorHidden: document.getElementById('my-news-error').hidden };
        });
        rows.push({ label, ...m });
        assert.equal(m.errorHidden, false, label + ': 실패 안내가 보인다');
        assert.match(m.text, /내 소식을 불러오지 못했어요/, label + ': 무엇이 안 됐는지(' + m.text + ')');
        assert.equal(m.buttonText, '다시 시도', label + ': 다시 시도 단추');
        assert.ok(m.button.w >= 44 && m.button.h >= 44, label + ': 누름 영역 44×44 이상(' + Math.round(m.button.w) + '×' + Math.round(m.button.h) + ')');
        assert.ok(m.card.x >= 0 && m.card.r <= m.vw, label + ': 안내가 화면 폭 안');
        for (const sel of ['#my-news-error .lt-state-title', '#my-news-error .lt-state-detail', '#my-news-error button']) {
          const c = await page.evaluate(CONTRAST_FN, sel);
          assert.ok(c.ratio >= 4.5, label + ': ' + sel + ' 글자 대비 ' + c.ratio + ' (기준 4.5)');
        }
        const before = reads.length;
        await page.locator('#my-news-error button').click();
        await page.waitForFunction((n) => true, before);
        await page.waitForTimeout(800);
        assert.equal(reads.length, before + 1, label + ': 다시 시도는 내 소식을 한 번 더 요청한다');
        assert.deepEqual(errors, [], label + ': 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1940 22번 내 소식 읽기 실패', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
