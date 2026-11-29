import assert from 'node:assert/strict';
import {createTree, addMoment} from '../../public/v41/domain.mjs';
import {serve} from './screen-audit.mjs';

const stamp = '2026-11-01T00:00:00Z';
const shareId = 'c0000000000000000000000a';
const owner = createTree({subject:'준비 시험', title:'첫 순간', note:'본문 하나', emotion:'설렘', date:'2026-11-01', url:''}, stamp);
const tree = addMoment(owner, {subject:'준비 시험', title:'두 번째 순간', note:'본문 둘', emotion:'설렘', date:'2026-11-02', url:''}, owner.moments[0].id, stamp);
const visitTree = {...tree, id:shareId};
const screens = ['home','shelf','tree','book','board','network','explore','visit'];
const hash = screen => ({home:'#home', explore:'#explore', visit:'#visit/'+shareId+'/book'}[screen] || '#my/'+screen);

// 발신 순간을 원래 문서에서 검사한다. 셸의 마지막 기록만 보면 중복 발신을 놓친다.
function observe() {
  if (self !== top) return;
  const docs = new WeakMap();
  const raw = [], records = [], atSend = new Map();
  const visible = el => !!el?.checkVisibility({opacityProperty:true,visibilityProperty:true}) && el.getBoundingClientRect().width > 0;
  function painted(w, view) {
    const d = w.document, q = selector => [...d.querySelectorAll(selector)].some(visible);
    switch (view) {
      case 'home': {
        const root = d.querySelector('#orbit')?.shadowRoot;
        return visible(root?.querySelector('h1')) && visible(root?.querySelector('.actions button')) &&
          [...(root?.querySelectorAll('.card,.orbit-canvas,.center[data-lt-empty-owned]') || [])].some(visible);
      }
      case 'shelf': return w.LTDEMO?.visitReadOnly
        ? w.LTDEMO.readOnly && q('#shelfRail [data-book-id="'+CSS.escape(w.LTDEMO.treeId)+'"]')
        : q('#shelfRail .book-card') && q('#resumeStrip');
      case 'tree': return q('.ts-card[data-kind="moment"]') && !!w.__LT_TREE_VIEW__?.state.layout &&
        (!new URL(d.URL).searchParams.has('open') || q('#treeDetail[open]'));
      case 'book': return (d.querySelector('#archivePanel.open') ? q('#archiveList .archive-item') : q('.moment[data-moment="'+CSS.escape(w.LTDEMO?.get() || '')+'"]')) &&
        (!w.LTDEMO.visitReadOnly || (w.LTDEMO.readOnly && w.LTDEMO.source === 'share'));
      case 'board': return q('#cardLayer .card[data-id]') &&
        (!new URL(d.URL).searchParams.has('open') || q('#detail.open'));
      case 'network': {
        const canvas = d.querySelector('canvas#stage');
        if (!visible(canvas)) return false;
        const ctx = canvas.getContext('2d'), bounds = canvas.getBoundingClientRect();
        return w.__lt.dots().some(dot => {
          if (dot.x < 4 || dot.y < 4 || dot.x > bounds.width-4 || dot.y > bounds.height-4) return false;
          const scale=canvas.width/bounds.width;
          const radius=Math.ceil((dot.r+3)*scale), cx=Math.round(dot.x*scale), cy=Math.round(dot.y*canvas.height/bounds.height);
          if(cx-radius<0 || cx+radius>=canvas.width || cy<0 || cy>=canvas.height)return false;
          const pixels=ctx.getImageData(cx-radius,cy,2*radius+1,1).data;
          // 같은 줄 안에 점의 색 변화가 있다. 배경 그라데이션만 칠한 canvas는 통과하지 않는다.
          for (let a=4;a<pixels.length;a+=4) {
            const b=0;
            if (Math.max(...[0,1,2].map(k=>Math.abs(pixels[a+k]-pixels[b+k])))>2) return true;
          }
          return false;
        });
      }
    }
    return false;
  }
  // postMessage는 비동기다. 수신할 때 프레임이 이미 다른 문서여도 발신 문서의 그림을 검사한다.
  const claims=new WeakMap();
  let targetFrame;
  Object.defineProperty(HTMLIFrameElement.prototype,'lt41ReadyTicket',{
    configurable:true,
    get() { return claims.get(this); },
    set(claim) {
      targetFrame=this;
      claims.set(this,(doc,id,view)=>{
        const ticket=claim(doc,id,view);
        if(ticket) atSend.set(id,{doc,paint:painted(doc.defaultView,view)});
        return ticket;
      });
    }
  });
  addEventListener('message', event => {
    const msg = event.data;
    if (event.origin !== location.origin || msg?.type !== 'lt41-view-ready') return;
    const frame = [...document.querySelectorAll('#view,#view-next')].find(f=>f.contentWindow===event.source);
    if (!frame) return;
    const sample=atSend.get(msg.documentId);
    const sender=sample?.doc || frame.contentDocument;
    let doc = docs.get(sender);
    if (!doc) { doc = {id:msg.documentId,count:0}; docs.set(sender,doc); }
    doc.count++;
    raw.push({...msg, paint:sample?.paint ?? painted(event.source,msg.view), count:doc.count, same:doc.id===msg.documentId});
  });
  addEventListener('lt41-view-ready', ({detail}) => {
    const paint = detail.screen === 'explore'
      ? [...document.querySelectorAll('#community-panel[open] .community-card,#community-panel[open] .community-empty,#community-panel[open] .moments-title,#community-panel[open] .moments-empty')].some(visible)
      : raw.some(msg => msg.documentId === detail.documentId && msg.paint);
    records.push({...detail,paint});
  });
  window.readySample = {raw,records,shown(screen, visitView, afterToken) {
    if(screen==='explore')return !!document.querySelector('#community-panel[open]') && records.some(r=>r.screen===screen);
    const frame = document.querySelector('#view:not([hidden])');
    const id = frame && docs.get(frame.contentDocument)?.id;
    return frame===targetFrame && !document.querySelector('#community-panel[open]') && records.some(r=>r.screen===screen && r.documentId===id &&
      (screen!=='visit' || (r.view===visitView && r.transitionToken>afterToken &&
        location.hash==='#visit/'+r.shareId+'/'+visitView && frame.contentWindow.LTDEMO?.visitReadOnly)));
  }};
}

async function mock(context, base, waitWorkspace, publicGate) {
  const state = {version:1,trees:[tree],prefs:{displayName:'준비 시험'}};
  await context.addInitScript(observe);
  await context.addInitScript(()=>localStorage.setItem('lt41.tips.firstTree','1'));
  await context.route('**/*', async route => {
    const {origin,pathname} = new URL(route.request().url());
    if (origin!==base) return route.abort();
    const reply = json => route.fulfill({json});
    if (pathname==='/api/workspace') {
      await waitWorkspace;
      return reply({revision:2,state,subject:'ready-test',writeSubjectBound:true,savedAt:stamp});
    }
    if (pathname==='/api/account') return reply({ok:true,subject:'ready-test'});
    if (pathname==='/api/public/visits/'+shareId || pathname==='/api/community/shares') {
      publicGate.requested();
      await publicGate.wait;
    }
    if (pathname==='/api/public/visits/'+shareId) return reply({ok:true,visit:{shareId,view:'book',entryMomentId:tree.moments[0].id,momentCount:2,prefs:{}},tree:visitTree,shelf:[{shareId,title:tree.title,openView:'book',momentCount:2}],stats:{}});
    if (pathname==='/api/community/shares') return reply({ok:true,items:[{shareId,title:'공개 트리',subject:'시험',createdAt:stamp,stats:{}}],totalVisible:1});
    if (pathname.startsWith('/api/')) return reply({ok:true,items:[],shares:[]});
    return route.continue();
  });
  return state;
}
async function visitTab(page, view) {
  const [file, name] = {shelf:['track32-bookshelf.html','서재'], board:['track58-pinboard.html','보드'], book:['track59-sketchbook.html','책']}[view];
  const tab = page.locator('#tree-views button[data-view="'+file+'"]');
  if (await tab.isVisible()) return tab.click();
  await page.locator('#mobile-more').click();
  await page.getByRole('menuitem',{name,exact:true}).click();
}

async function check(page, screen, exploreAfter = 0, afterToken = null, visitView = 'book') {
  try {
    await page.waitForFunction(({screen,exploreAfter,afterToken,visitView})=>{
      const sample=window.readySample;
      if (!sample) return false;
      if (screen==='visit') return sample.shown(screen,visitView,afterToken);
      if (afterToken !== null) return sample.records.some(r=>r.screen===screen && r.transitionToken>afterToken);
      return sample.shown(screen) && (screen!=='explore' || sample.records.filter(r=>r.screen===screen).length>exploreAfter);
    }, {screen,exploreAfter,afterToken,visitView}, {timeout:12000});
  } catch (cause) {
    const state=await page.evaluate(()=>({hash:location.hash, records:readySample.records, raw:readySample.raw,
      frames:[...document.querySelectorAll('#view,#view-next')].map(f=>[f.id,f.hidden,f.contentDocument?.URL])}));
    throw new Error(screen+' 준비 대기 '+JSON.stringify(state),{cause});
  }
  const {raw,records} = await page.evaluate(()=>({raw:readySample.raw,records:readySample.records}));
  for (const m of raw) assert.ok(m.paint && m.same && m.count===1, '문서의 첫 그림 및 단일 발신 '+JSON.stringify(m));
  for (const m of records) {
    assert.ok(m.paint && m.transitionToken>0 && m.documentId, '기록 시점 '+JSON.stringify(m));
    if (screen==='visit') assert.equal(m.screen,'visit','방문 내 이동은 개인 화면 신호를 내지 않는다');
    if (m.screen==='visit') assert.equal(m.shareId,shareId);
  }
  assert.equal(new Set(records.map(r=>r.documentId)).size,records.length);
  assert.equal(new Set(records.map(r=>r.transitionToken)).size,records.length);
  return records;
}

export async function verifyViewReady(chromium,t) {
  const server = await serve({}, {port:0}), base='http://127.0.0.1:'+server.address().port;
  const browser = await chromium.launch();
  const go = (page, screen) => page.evaluate(h=>{location.hash=h},hash(screen));
  try {
    for (const screen of screens) await t.test(screen, async () => {
      const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
      let release;
      const gate=new Promise(resolve=>{release=resolve});
      let openPublic, publicRequested;
      const publicRequest=new Promise(resolve=>{publicRequested=resolve});
      const publicResponse=new Promise(resolve=>{openPublic=resolve});
      const publicScreen=screen==='visit' || screen==='explore';
      if(!publicScreen) openPublic();
      const state=await mock(context,base,gate,{requested:publicRequested,wait:publicResponse});
      try {
        const page=await context.newPage();
        // 실제 계정 저장본을 먼저 주고 서버 응답은 첫 그림을 측정한 뒤 푼다.
        await page.addInitScript(state=>{
          localStorage.setItem('lovetree.v41.login-subject','ready-test');
          localStorage.setItem('lovetree.v41.workspace-cache:ready-test',JSON.stringify({version:1,subject:'ready-test',state}));
        },{...state,prefs:{displayName:'저장본'}});
        await page.goto(base+'/v41/?account=1'+hash(screen),{waitUntil:'domcontentloaded'});
        // 둘러보기·방문은 별도 공개 API로 들어간다. 소유자의 저장본을 그리지 않는다.
        if(publicScreen) {
          release();
          await Promise.race([publicRequest,page.waitForTimeout(10000).then(()=>{throw Error('공개 응답 요청 없음')})]);
          assert.equal(await page.evaluate(s=>readySample.records.some(r=>r.screen===s),screen),false);
          openPublic();
        } else if(screen==='home') {
          await page.waitForFunction(()=>document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot?.querySelector('.center'));
        } else {
          await check(page,screen);
          assert.equal(await page.evaluate(()=>window.LT41.prefs.displayName),'저장본');
        }
        release();
        if(!['visit','explore'].includes(screen)) await page.waitForFunction(()=>window.LT41?.prefs?.displayName==='준비 시험');
        const entered=await check(page,screen);
        const first=entered.filter(r=>r.screen===screen).at(-1);
        if (publicScreen) {
          await page.evaluate(s=>{
            if(s==='explore') document.querySelector('#community-sort').dispatchEvent(new Event('change'));
            else document.querySelector('#view').contentWindow.postMessage({type:'lt41-title-display',value:'both'},location.origin);
          },screen);
          await page.waitForFunction(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
          assert.equal((await check(page,screen)).filter(r=>r.screen===screen).at(-1).documentId,first.documentId);
        }

        const priorExplore=entered.filter(r=>r.screen==='explore').length;
        const away=screen==='shelf'?'tree':'shelf';
        if (screen==='visit') {
          await visitTab(page,'shelf');
          await check(page,'visit',0,first.transitionToken,'shelf');
        } else {
          await go(page,away);
          await check(page,away);
        }
        await page.evaluate(()=>history.back());
        const restored=await check(page,screen,priorExplore);
        const priorToken=Math.max(...restored.map(r=>r.transitionToken));

        // 중간 문서 응답을 붙잡은 동안 목적 화면으로 다시 전환한다.
        const transient=screen==='board'?'tree':'board';
        let unlock, requested;
        const intercepted=new Promise(resolve=>{requested=resolve});
        const hold=new Promise(resolve=>{unlock=resolve});
        const pattern=transient==='board'?'**/track58-pinboard.html*':'**/track61-tree.html*';
        await page.route(pattern, async route=>{requested();await hold;await route.continue().catch(()=>{});});
        try {
          if (screen==='visit') await visitTab(page,'board');
          else await go(page,transient);
          await Promise.race([intercepted,page.waitForTimeout(8000).then(()=>{throw Error('중간 문서 요청 없음')})]);
          if (screen==='visit') {
            assert.equal(new URL(page.url()).hash,'#visit/'+shareId+'/board');
            await visitTab(page,'book');
          } else await go(page,screen);
        } finally {unlock();}
        // 교대 순서는 기존 셸이 결정한다. 새 대상 문서의 발신·기록과 600ms 뒤 중복 여부를 검증한다.
        await check(page,screen,0,priorToken);
        await page.waitForTimeout(650);
        await check(page,screen,0,priorToken);
      } finally {openPublic();release();await context.close();}

      const fresh=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
      try {
        await mock(fresh,base,Promise.resolve(),{requested:()=>{},wait:Promise.resolve()});
        const direct=await fresh.newPage();
        await direct.goto(base+'/v41/?account=1'+hash(screen),{waitUntil:'domcontentloaded'});
        await check(direct,screen);
        if (screen==='visit') {
          for (const view of ['shelf','board']) {
            await visitTab(direct,view);
            await check(direct,'visit',0,null,view);
          }
        }
      } finally {await fresh.close();}
    });
  } finally {await browser.close();server.close();}
}
