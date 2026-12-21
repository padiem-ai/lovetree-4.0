import {waitForShownScreen} from './helpers/visible-frame.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_GRAPH_842_REQUIRE === '1';
const CAPTURE_DIR = process.env.LT_GRAPH_CAPTURE_DIR_V3 || '';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
// #996: REQUIRE=1(CI 화면 잡)에서 빌드 결과가 없으면 건너뛰지 않고 실패로 알린다 — 잡이 먼저 build한다.
const DIST_HOME = new URL('../dist/v41/home.html', import.meta.url);

const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') });

function fixtureTree() {
  let tree = createTree({ subject: '그래프 시험', title: '그래프 시험', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  tree.moments[0].title = 'BTS 첫 무대';
  tree.moments[0].keywords = ['가수:BTS'];
  tree = addMoment(tree, { title: '다른 곡 무대', note: '', emotion: '설렘', date: '2026-11-17', url: '' }, tree.moments[0].id, '2026-11-18T00:00:01Z');
  tree.moments[1].keywords = ['노래:다른 곡'];
  tree = addMoment(tree, { title: 'BTS 피 땀 눈물 무대 직캠', note: '', emotion: '설렘', date: '2016-10-16', url: '' }, tree.moments[0].id, '2026-11-18T00:00:02Z');
  return tree;
}

test('#842·#841 v3 — 실제 셸의 태그 정리 판 연결과 저장 뒤 묶음', { skip: skip || !REQUIRE ? skip || 'LT_GRAPH_842_REQUIRE=1 일 때 실행' : false }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음') + ' (REQUIRE=1에서는 건너뜀=실패)');
  assert.ok(existsSync(DIST_HOME), '빌드 결과(dist/v41/home.html)가 없다 — npm run build 뒤 실행(REQUIRE=1에서는 건너뜀=실패)');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const TREE = fixtureTree();
  const browser = await chromium.launch({ headless: true });
  let ctx;
  try {
    ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**://i.ytimg.com/**', THUMB);
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    let workspace = { revision: 1, state: { version: 1, trees: [TREE], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' };
    await ctx.route('**/api/workspace**', (r) => {
      if (r.request().method() === 'PUT') {
        const body = r.request().postDataJSON() || {};
        workspace = { ...workspace, revision: workspace.revision + 1, state: body.state || workspace.state };
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: workspace.revision, subject: workspace.subject }) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });

    await page.locator('.tree-views [data-view="track56-network.html"]').click();
    await waitForShownScreen(page, {path: 'track56-network'}, 10000);
    const mapFrame = page.frames().find((f) => /track56-network/.test(f.url()));
    assert.ok(mapFrame, '지도 화면이 열린다');
    await mapFrame.locator('#viewGraph').waitFor();
    await page.evaluate(() => { location.hash = '#my/graph'; });
    let graph = null;
    for (let i = 0; i < 40 && !graph; i++) {
      graph = page.frames().find((f) => /track60-graph/.test(f.url()));
      if (!graph) await page.waitForTimeout(250);
    }
    assert.ok(graph, '그래프 화면이 열린다');
    await graph.locator('#gBadge').waitFor();
    assert.equal((await graph.locator('#gBadge').innerText()).trim(), '순간 3 · 묶음 0');

    const cta = graph.locator('#gEmpty .g-empty-cta');
    if (await cta.count()) await cta.click(); else await graph.locator('#shelfHint').click();

    await page.waitForFunction(() => document.querySelector('#tag-panel')?.open === true, null, { timeout: 10000 });
    const panelOpen = await page.locator('#tag-panel').evaluate((el) => el.open);
    const panelTitle = (await page.locator('#tag-panel-title').innerText()).trim();
    const renameButtons = await page.locator('#tag-list button:text-is("이름 바꾸기")').count();
    const mergeButtons = await page.locator('#tag-list button:text-is("합치기")').count();
    const suggestVisible = await page.locator('#tag-suggest-box').isVisible();
    const candidates = await page.locator('#tag-suggest-list input[type="checkbox"]').count();
    assert.equal(panelOpen, true, '진짜 태그 정리 판이 열림');
    assert.equal(panelTitle, '태그 정리');
    assert.equal(renameButtons, 2, '이름 바꾸기 단추 = 태그 수 2');
    assert.equal(mergeButtons, 2);
    assert.equal(suggestVisible, true, '제목에서 한 번에 제안받기 펼침');
    assert.ok(candidates >= 1, `후보 ${candidates}건`);

    if (CAPTURE_DIR) { mkdirSync(CAPTURE_DIR, { recursive: true }); await page.screenshot({ path: path.join(CAPTURE_DIR, '01-v3-tag-panel-open.png') }); }

    await page.locator('#tag-suggest-list input[type="checkbox"]').first().check();
    await page.locator('#tag-suggest-save').click();
    await page.waitForFunction(() => document.querySelector('#tag-panel')?.open === false, null, { timeout: 10000 });
    const panelClosed = await page.locator('#tag-panel').evaluate((el) => !el.open);
    let after = null;
    for (let i = 0; i < 40 && !after; i++) {
      after = page.frames().find((f) => /track60-graph/.test(f.url()));
      if (!after) await page.waitForTimeout(250);
    }
    assert.ok(after, '저장 뒤 그래프 화면이 다시 열린다');
    await after.waitForFunction(() => document.getElementById('gBadge')?.textContent?.includes('묶음 1'), null, { timeout: 10000 });
    const badgeAfter = (await after.locator('#gBadge').innerText()).trim();
    assert.equal(panelClosed, true, '저장 뒤 판 닫힘');
    assert.equal(badgeAfter, '순간 3 · 묶음 1', '묶음 0 → 1');
    assert.deepEqual(errors, [], '화면 오류 없음');

    if (CAPTURE_DIR) await page.screenshot({ path: path.join(CAPTURE_DIR, '02-v3-graph-after-save.png') });
    console.log(JSON.stringify({ panelOpen, panelTitle, renameButtons, mergeButtons, suggestVisible, candidates, panelClosed, badgeAfter, errors }));
    await page.close();
  } finally {
    if (ctx) await ctx.close();
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1057: 그래프 점(tabindex=0·role=button)을 키보드로 눌러도 클릭과 같은 상세가 열린다(소스 글자 검사 없음).
test('#1057 점에 초점을 두고 Enter·Space — 묶음·순간 상세가 열린다', { skip: skip || !REQUIRE ? skip || 'LT_GRAPH_842_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음'));
  assert.ok(existsSync(DIST_HOME), '빌드 결과(dist/v41/home.html)가 없다');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const TREE = fixtureTree();
  const browser = await chromium.launch({ headless: true });
  let ctx;
  try {
    ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**://i.ytimg.com/**', THUMB);
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [TREE], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(`${origin}/v41/?account=1#my/graph`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    let graph = null;
    for (let i = 0; i < 40 && !graph; i++) {
      graph = page.frames().find((f) => /track60-graph/.test(f.url()));
      if (!graph) await page.waitForTimeout(250);
    }
    assert.ok(graph, '그래프 화면이 열린다');
    await graph.locator('#gBadge').waitFor({ timeout: 10000 });
    const detail = () => graph.locator('#detailCard').innerText();
    const dots = graph.locator('#gsvg g[role="button"][tabindex="0"]');
    // #1057: 배지의 표시와 SVG 점 생성은 같은 준비 조건이 아니다.
    // 두 번째 점이 붙을 때까지 기존 10초 상한 안에서 기다린 뒤 개수를 검사한다.
    await dots.nth(1).waitFor({ state: 'attached', timeout: 10000 });
    // 글꼴 준비 완료도 SVG를 다시 그리므로 포커스를 주기 전에 끝난 것을 확인한다.
    await graph.waitForFunction(() => document.fonts.status === 'loaded', null, { timeout: 10000 });
    const count = await dots.count();
    assert.ok(count >= 2, `누를 수 있는 점이 있다(실제 ${count}개)`);
    // 순간 점에 초점을 두고 Enter — 순간 상세가 열린다.
    const first = graph.locator('#gsvg g[data-moment]').first();
    await first.focus();
    assert.equal(await graph.evaluate(() => document.activeElement?.hasAttribute('data-moment')), true, '순간 점에 초점이 갔다');
    const focusSurvived = await graph.evaluate(() => {
      const active = document.activeElement;
      const value = document.documentElement.getAttribute('data-lt-date-style') || 'dot';
      dispatchEvent(new MessageEvent('message', {
        data: { type: 'lt41-date-style', value },
        origin: location.origin,
        source: parent
      }));
      return !!active?.hasAttribute('data-moment') &&
        document.activeElement === active && active.isConnected;
    });
    assert.equal(focusSurvived, true, '같은 날짜 표기 알림은 순간 점의 포커스를 유지한다');
    await page.keyboard.press('Enter');
    await graph.waitForFunction(() => document.querySelector('#detailCard .d-kicker')?.textContent === '순간 · 무대 날짜', null, { timeout: 5000 });
    console.log('#1057 moment Enter', JSON.stringify((await detail()).slice(0, 80)));
    // 다른 순간 점에 초점을 두고 Space — 같은 방식으로 상세가 바뀐다.
    const second = graph.locator('#gsvg g[data-moment]').nth(1);
    await second.focus();
    await page.keyboard.press(' ');
    await graph.waitForFunction(() => document.querySelector('#detailCard .d-kicker')?.textContent === '순간 · 무대 날짜', null, { timeout: 5000 });
    const afterSpace = await detail();
    assert.ok(afterSpace.length > 0, 'Space로도 상세가 열린다');
    console.log('#1057 moment Space', JSON.stringify(afterSpace.slice(0, 80)));
    // 묶음 점이 있는 표본에서는 묶음도 Enter로 열린다(공개 꼬리표가 있을 때만 그려진다).
    const hub = graph.locator('#gsvg g[data-hub-key]').first();
    if (await hub.count()) {
      await hub.focus();
      await page.keyboard.press('Enter');
      await graph.waitForFunction(() => document.querySelector('#detailCard .d-kicker')?.textContent?.includes('묶음'), null, { timeout: 5000 });
      console.log('#1057 hub Enter', JSON.stringify((await detail()).slice(0, 80)));
    }
    const redrewOnChange = await graph.evaluate(() => {
      const before = document.querySelector('#gsvg g[data-moment]');
      const current = document.documentElement.getAttribute('data-lt-date-style') || 'dot';
      const next = current === 'dot' ? 'dash' : 'dot';
      dispatchEvent(new MessageEvent('message', {
        data: { type: 'lt41-date-style', value: next },
        origin: location.origin,
        source: parent
      }));
      return !!before && !before.isConnected &&
        document.documentElement.getAttribute('data-lt-date-style') === next &&
        !!document.querySelector('#gsvg g[data-moment]');
    });
    assert.equal(redrewOnChange, true, '다른 날짜 표기 알림은 순간 점을 다시 그린다');
    await page.close();
  } finally {
    if (ctx) await ctx.close();
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
// #1689: 안내가 있는 그래프의 작은 화면 머리줄·문구 겹침 0 검증.
const CAPTURE=process.env.LT_1689_CAPTURE_DIR||'';
const PHASE=process.env.LT_1689_PHASE||'after';
const metric=()=>{
 const rect=q=>{
  const el=document.querySelector(q);
  if(!el)return null;
  const r=el.getBoundingClientRect();
  return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};
 };
 const overlap=(a,b)=>a&&b?Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)):0;
 const note=rect('#gEmpty .g-empty-text'),head=rect('.g-head'),button=rect('#gEmpty .g-empty-cta');
 const brand=rect('.g-brand'),switcher=rect('.g-view-switch'),stage=rect('.g-stagewrap');
 const text=document.querySelector('#gEmpty .g-empty-text');
 const cut=Math.max(0,(text?.scrollWidth||0)-(text?.clientWidth||0), (text?.scrollHeight||0)-(text?.clientHeight||0));
 const right=Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth);
 return {overlapTextHead:overlap(note,head),overlapTextBrand:overlap(note,brand),overlapTextSwitch:overlap(note,switcher),
  overlapCtaHead:overlap(button,head),overlapCtaSwitch:overlap(button,switcher),
  cut,documentOverflow:right,
  text:note,button,head,stage,visibleText:text?.textContent,visibleCta:document.querySelector('#gEmpty .g-empty-cta')?.textContent};
};

test('1689 실행: 360·390 밤·정원에서는 상세를 열어도 안내와 상단 보기가 겹치지 않고 1440은 유지된다',
 {skip: skip || !REQUIRE ? skip || 'LT_GRAPH_842_REQUIRE=1 에서 실행' : false,timeout:180000},async()=>{
 assert.ok(existsSync(DIST_HOME),'화면 시험 전 빌드 필수');
 if(CAPTURE)mkdirSync(CAPTURE,{recursive:true});
 const server=await serve(),origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 const problems=[],states=[];
 try{
 for(const theme of ['night','garden'])for(const width of [360,390,1440]){
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===1440?900:844},reducedMotion:'reduce'});
  try{
   await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.updatesSeen','4.1.17');},theme);
   await ctx.route('**/api/**',route=>route.fulfill({status:200,json:{ok:true,items:[]}}));
   await ctx.route('**/api/workspace**',route=>route.fulfill({status:200,json:{revision:1,state:{version:1,trees:[fixtureTree()],prefs:{theme}},subject:'test1689',writeSubjectBound:true}}));
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e.message||e)));
   await page.goto(origin+'/v41/?account=1#my/graph',{waitUntil:'load'});
   await page.waitForFunction(()=>window.LT41?.trees?.length===1,null,{timeout:20000});
   const graph=page.frames().find(f=>/track60-graph/.test(f.url()));assert.ok(graph);
   const dot=graph.locator('#gsvg g[data-moment]').first();
   await dot.waitFor({state:'attached',timeout:10000});
   await graph.waitForFunction(()=>document.fonts.status==='loaded',null,{timeout:10000});
   const before=await graph.evaluate(metric);
   const label=width+'-'+theme;
   if(CAPTURE)await page.screenshot({path:path.join(CAPTURE,PHASE+'-'+label+'-graph.png'),animations:'disabled'});
   await dot.focus();await page.keyboard.press('Enter');
   await graph.waitForFunction(()=>document.querySelector('#detailCard .d-kicker')?.textContent==='순간 · 무대 날짜',null,{timeout:5000});
   const after=await graph.evaluate(metric);
   if(CAPTURE)await page.screenshot({path:path.join(CAPTURE,PHASE+'-'+label+'-detail.png'),animations:'disabled'});
   states.push({width,theme,before,after});
   for(const [stage,metrics] of [['graph',before],['detail',after]]){
    for(const [kind,area] of Object.entries({
     '안내·머리줄':metrics.overlapTextHead,
     '안내·브랜드':metrics.overlapTextBrand,
     '안내·보기 단추':metrics.overlapTextSwitch,
     '안내 단추·머리줄':metrics.overlapCtaHead,
     '안내 단추·보기 단추':metrics.overlapCtaSwitch
    })) if(area>0.01)problems.push(label+'/'+stage+'/'+kind+': '+area.toFixed(1)+'px²');
    if(metrics.cut>0)problems.push(label+'/'+stage+'/글자 잘림 '+metrics.cut+'px');
    if(metrics.documentOverflow>1)problems.push(label+'/'+stage+'/가로 넘침 '+metrics.documentOverflow+'px');
    if(metrics.visibleText!=='같은 가수·노래·무대 태그가 붙은 순간이 2개 이상이면 여기에 묶여요.')problems.push(label+'/'+stage+'/문구 변경');
    if(metrics.visibleCta!=='태그 한 번에 제안받기')problems.push(label+'/'+stage+'/버튼 문구 변경');
   }
   if(errors.length)problems.push(label+'/pageerror '+errors.join(';'));
   console.log('GRAPH_1689',JSON.stringify({width,theme,graph:{overlap:before.overlapTextHead,headBottom:before.head?.bottom,textTop:before.text?.y},
     detail:{overlap:after.overlapTextHead,headBottom:after.head?.bottom,textTop:after.text?.y},
     cut:Math.max(before.cut,after.cut),overflow:Math.max(before.documentOverflow,after.documentOverflow)}));
  } finally {await ctx.close();}
 }
 }finally{await browser.close();await new Promise(done=>server.close(done));}
 assert.equal(states.length,6,'폭 3가지 × 테마 2가지');
 assert.deepEqual(problems,[],'안내 겹침·잘림·가로 넘침이 없어야 한다: '+problems.join(' | '));
});


// #1921 53: 꼬리표를 저장한 뒤 그래프가 새 묶음으로 다시 그려질 때 점이 무대 가운데 한 자리로 몰리지 않는다.
// 그래프 화면 한 장을 셸 없이 연다(셸의 LT41 문맥을 같은 모양으로 심고, 셸의 저장 답 메시지를 같은 모양으로 보낸다).
test('#1921 53: 태그 저장 뒤 그래프 점이 제 묶음 고리에 남는다(가운데 몰림 0)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음'));
  let tree = createTree({ subject: '그래프 저장 시험', title: '그래프 저장 시험', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
  const add = (title, date, i) => { tree = addMoment(tree, { title, note: '', emotion: '설렘', date, url: '' }, tree.moments[0].id, `2026-11-01T00:00:0${i}Z`); };
  add('두 번째 무대', '2026-11-02', 1); add('세 번째 노래', '2026-11-03', 2); add('네 번째 노래', '2026-11-04', 3); add('태그 없는 순간', '2026-11-05', 4);
  tree.moments[0].keywords = ['가수:BTS']; tree.moments[1].keywords = ['가수:BTS'];
  tree.moments[2].keywords = ['노래:봄날']; tree.moments[3].keywords = ['노래:봄날'];
  const lonely = tree.moments[4].id;
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(({ tree, theme }) => { try { localStorage.setItem('lt41.theme', theme); } catch {} window.LT41 = { tree, source: 'server' }; }, { tree, theme });
        const page = await ctx.newPage(), errors = [];
        page.on('pageerror', e => errors.push(String(e.message || e)));
        await page.goto(`${origin}/v41/views/graph/track60-graph.html`, { waitUntil: 'load' });
        await page.waitForFunction(n => document.querySelectorAll('#gsvg g[data-moment]').length === n, 5, { timeout: 15000 });
        const dots = () => page.evaluate(() => [...document.querySelectorAll('#gsvg g[data-moment]')].map(g => {
          const c = g.querySelector('circle');
          return { id: g.dataset.moment, x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) };
        }));
        const rings = () => page.evaluate(() => document.querySelectorAll('#gsvg .g-ring').length);
        assert.equal(await rings(), 2, '처음 묶음 2개');
        await page.evaluate(id => window.postMessage({ type: window.LT41_MSG.tagsSaved, ok: true, momentId: id, keywords: ['가수:BTS'] }, location.origin), lonely);
        await page.waitForFunction(id => { const g = document.querySelector(`#gsvg g[data-moment="${id}"]`); return !!g; }, lonely, { timeout: 5000 });
        await page.waitForTimeout(200);
        const after = await dots();
        let same = 0;
        for (let i = 0; i < after.length; i++) for (let j = i + 1; j < after.length; j++) if (Math.hypot(after[i].x - after[j].x, after[i].y - after[j].y) < 2) same++;
        console.log('GRAPH_1921_SAVE', width, theme, JSON.stringify(after.map(d => [Math.round(d.x), Math.round(d.y)])));
        assert.equal(after.length, 5, `${width} ${theme}: 점 5개`);
        assert.equal(same, 0, `${width} ${theme}: 저장 뒤 같은 자리에 겹친 점 ${same}쌍(가운데 몰림)`);
        assert.equal(await rings(), 2, `${width} ${theme}: 저장 뒤 묶음 2개`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});
