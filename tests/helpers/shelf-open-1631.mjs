import { closeAll, closeServer } from './close-all.mjs';
import { openHeaderSettings } from './shell-states.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { serve } from './screen-audit.mjs';
import { createTree, addMoment } from '../../public/v41/domain.mjs';

const REQUIRE = process.env.LT_970_REQUIRE === '1';
const SHOTS = process.env.LT_SHELF_OPEN_SHOTS_DIR || '';
let chromium, unavailable = '';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '브라우저가 설치되지 않았습니다';
} catch { unavailable = '브라우저 패키지가 없습니다'; }

const time = '2026-11-28T00:00:00.000Z';
function makeTree(title) {
  let tree = createTree({ subject: title, title, note: '', emotion: '설렘', date: '2026-11-28', url: '' }, time);
  tree = addMoment(tree, { title: title + '의 두 번째 순간', note: '시험', emotion: '설렘', date: '2026-11-27', url: '' }, tree.moments[0].id, time);
  return tree;
}
const trees = [makeTree('한 권의 기억'), makeTree('다른 책')];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

test('#1631 서재 미리보기·바로 펼치기 선택과 복원', {
  skip: !REQUIRE ? 'LT_970_REQUIRE=1에서 실행' : unavailable || false,
  timeout: 360000
}, async (t) => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => {
    await closeAll(() => browser.close(), () => closeServer(server));
  });
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });

  async function makeContext(mode, width, theme) {
    const ctx = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
      reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul'
    });
    const state = { version: 1, trees, prefs: { theme, shelfView: 'shelf', shelfOpenMode: mode } };
    let revision = 1;
    let writes = 0;
    const errors = [];
    // Keep a bounded, content-free trace of the iframe -> shell preference handshake.
    await ctx.addInitScript(() => {
      window.__shelfOpenTrace = [];
      window.addEventListener('message', event => {
        if (!['lt41-set-shelf-open-mode', 'lt41-shelf-open-mode'].includes(event.data?.type)) return;
        window.__shelfOpenTrace.push({type:event.data.type, value:event.data.value, at:performance.now()});
        if(window.__shelfOpenTrace.length>16)window.__shelfOpenTrace.shift();
      }, true);
    });
    await ctx.addInitScript(({mode,theme}) => {
      localStorage.setItem('lt41.theme', theme);
      localStorage.setItem('lt41.shelfView', 'shelf');
      localStorage.setItem('lt41.shelfOpenMode', mode);
      localStorage.setItem('lt41.tips.firstTree', '1');
    }, {mode,theme});
    await ctx.route('**://i.ytimg.com/**', r => r.fulfill({status:200,contentType:'image/png',body:png}));
    await ctx.route('**/api/**', r => {
      const url = new URL(r.request().url());
      const json = data => r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
      if (url.pathname === '/api/account') return json({ok:true,subject:'audit-1631',email:'audit@example.test'});
      if (url.pathname === '/api/workspace') {
        if (r.request().method() === 'PUT') {
          const posted = r.request().postDataJSON();
          if (posted?.state) { state.prefs = posted.state.prefs; revision += 1; writes += 1; }
        }
        return json({ok:true,revision,state,subject:'audit-1631',writeSubjectBound:true,savedAt:time});
      }
      return json({ok:true,items:[],shares:[]});
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(origin + '/v41/?account=1#my/shelf', { waitUntil:'load' });
    await page.waitForFunction(() => {
      const f = document.querySelector('#view');
      return window.LT41?.source === 'server'
        && f?.contentWindow?.location.pathname.endsWith('/track32-bookshelf.html')
        && !!f.contentDocument?.querySelector('#shelfRail button[data-book-id]');
    }, null, {timeout:20000});
    return {ctx,page,state,errors,getWrites:()=>writes};
  }

  async function until(check,label) {
    const deadline=Date.now()+10000;
    while(Date.now()<deadline){if(check())return;await new Promise(resolve=>setTimeout(resolve,100));}
    assert.fail(label);
  }
  async function setting(page,mode) {
    if (!(await page.locator('#account-settings').evaluate(el => el.open))) {
      await openHeaderSettings(page);
      await page.locator('#account-settings[open]').waitFor({ state:'visible' });
    }
    const button = page.locator('[data-shelf-open-mode="' + mode + '"]');
    await button.click();
    await page.waitForFunction(v => window.LT41?.prefs?.shelfOpenMode === v,mode,{timeout:10000});
    assert.equal(await button.getAttribute('aria-checked'),'true');
    assert.equal(await page.evaluate(() => localStorage.getItem('lt41.shelfOpenMode')),mode);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.ltShelfOpenMode),mode);
  }
  async function waitForShelfSave(page,mode,action,state,getWrites){
    // 실제 서버 PUT 성공 응답을 받은 뒤에만 다음 설정으로 바꾼다.
    // 화면·localStorage 변경만으로 저장됐다고 판정하지 않는다.
    const before=getWrites();
    const responsePromise=page.waitForResponse(response=>{
      const request=response.request();
      if(request.method()!=='PUT'||new URL(response.url()).pathname!=='/api/workspace')return false;
      let posted;
      try{posted=request.postDataJSON();}catch{return false;}
      return response.status()===200&&posted?.state?.prefs?.shelfOpenMode===mode;
    },{timeout:10000});
    await action();
    const response=await responsePromise;
    assert.equal((await response.json()).ok,true,'서재 설정 저장 PUT 성공 응답');
    assert.ok(getWrites()>before,'서재 설정 변경마다 새 PUT를 보내야 한다');
    assert.equal(state.prefs.shelfOpenMode,mode,'서버에 선택한 서재 열기 방식이 저장되어야 한다');
  }

  async function shelfReady(page) {
    await page.waitForFunction(() => {
      const f=document.querySelector('#view');
      return f?.contentWindow?.location.pathname.endsWith('/track32-bookshelf.html')
        && !!f.contentDocument?.querySelector('button[data-book-id]');
    },null,{timeout:20000});
  }
  // #1634: 'active'만으로 촬영하지 않는다. 애니메이션·덮개가 확정된 뒤 캡처한다.
  async function previewSettled(page) {
    await page.waitForFunction(() => {
      const d=document.querySelector('#view')?.contentDocument;
      const shelf=d?.querySelector('#shelfScreen'),reader=d?.querySelector('#readerScreen');
      if(!shelf||!reader)return false;
      return shelf.classList.contains('is-covered')&&!shelf.classList.contains('is-leaving')
        && reader.classList.contains('active')&&!reader.classList.contains('is-preparing')
        && getComputedStyle(reader).opacity==='1'
        && reader.getAnimations({subtree:false}).every(a=>a.playState==='finished');
    },null,{timeout:20000});
    const state=await page.frameLocator('#view').locator('#readerScreen').evaluate(reader => {
      const d=reader.ownerDocument,shelf=d.querySelector('#shelfScreen');
      const css=getComputedStyle(reader),rect=reader.getBoundingClientRect(),viewport=d.documentElement;
      const bg=css.backgroundColor;
      const opaque=/^rgb\(/.test(bg)||/^rgba\([^)]*,\s*1(?:\.0+)?\)$/.test(bg);
      const hidesShelf=getComputedStyle(shelf).display==='none'||!shelf.checkVisibility({checkVisibilityCSS:true});
      const coversShelf=css.position==='fixed'&&css.opacity==='1'&&css.visibility==='visible'
        &&opaque&&rect.left<=0&&rect.top<=0&&rect.right>=viewport.clientWidth
        &&rect.bottom>=viewport.clientHeight
        &&reader.contains(d.elementFromPoint(viewport.clientWidth/2,viewport.clientHeight/2));
      return {covered:shelf.classList.contains('is-covered'),hidesShelf,coversShelf};
    });
    assert.ok(state.covered&&(state.hidesShelf||state.coversShelf),'완료된 미리보기의 불투명한 화면이 책장과 최근 순간을 가려야 한다');
  }
  async function bookReady(page, expectedMomentId=trees[0].moments[1].id) {
    await page.waitForFunction(() => {
      const f=document.querySelector('#view');
      return location.hash.startsWith('#my/book')
        && f?.contentWindow?.location.pathname.endsWith('/track59-sketchbook.html')
        && !!f.contentDocument?.querySelector('#pageLabel');
    },null,{timeout:20000});
    assert.equal(await page.evaluate(() => window.LT41?.momentId),expectedMomentId,'바로 펼치기와 책 열기는 기억한 순간에서 이어야 한다');
  }
  async function backToShelf(page) {
    await page.goBack({waitUntil:'load'});
    await shelfReady(page);
    assert.match(new URL(page.url()).hash,/^#my\/shelf/,'뒤로 가기는 서재');
    await page.reload({waitUntil:'load'});
    await shelfReady(page);
  }
  async function activate(page, input) {
    const btn = page.frameLocator('#view').locator('#shelfRail button[data-book-id]').first();
    if(input==='mouse')await btn.click();
    else{await btn.focus(); await page.keyboard.press('Enter');}
  }


  async function checkSynced(page,mode) {
    await page.waitForFunction(value=>{
      const doc=document.querySelector('#view')?.contentDocument;
      const shelf=doc?.querySelector('#shelf-open-choice [data-shelf-open-mode="'+value+'"]');
      const other=doc?.querySelector('#shelf-open-choice [data-shelf-open-mode="'+(value==='direct'?'preview':'direct')+'"]');
      const settings=document.querySelector('[data-shelf-open-mode="'+value+'"]');
      return document.documentElement.dataset.ltShelfOpenMode===value
        && shelf?.getAttribute('aria-checked')==='true' && shelf?.tabIndex===0
        && other?.getAttribute('aria-checked')==='false' && other?.tabIndex===-1
        && settings?.getAttribute('aria-checked')==='true';
    },mode,{timeout:10000});
    const info=await page.frameLocator('#view').locator('#shelf-open-choice').evaluate(group=>{
      const d=group.ownerDocument, toolbar=d.querySelector('.lt-screen-toolbar');
      const r=e=>{const x=e?.getBoundingClientRect();return x?{x:x.x,y:x.y,width:x.width,height:x.height,right:x.right,bottom:x.bottom}:null;};
      const overlaps=(a,b)=>!!a&&!!b&&Math.min(a.right,b.right)-Math.max(a.x,b.x)>0&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>0;
      const hitSize=b=>{
        const box=r(b), cx=box.x+box.width/2,cy=box.y+box.height/2;
        const hit=(x,y)=>{const e=d.elementFromPoint(x,y);return e===b||b.contains(e);};
        let width=0,height=0;
        for(let x=Math.floor(box.x-30);x<=box.right+30;x++)if(hit(x,cy))width++;
        for(let y=Math.floor(box.y-30);y<=box.bottom+30;y++)if(hit(cx,y))height++;
        return {width,height};
      };
      const measure=g=>{
        const cs=d.defaultView.getComputedStyle(g);
        return {
          rect:r(g),background:cs.backgroundColor,border:cs.borderTopColor,radius:cs.borderTopLeftRadius,
          buttons:[...g.querySelectorAll('button')].map(b=>{
            const style=d.defaultView.getComputedStyle(b);
            return {rect:r(b),font:style.fontSize,weight:style.fontWeight,
              background:style.backgroundColor,color:style.color,border:style.borderTopColor,
              selected:b.getAttribute('aria-checked')==='true',hit:hitSize(b)};
          })
        };
      };
      const [reference,filter,choice]=['#shelf-view-inline','#shelf-filter-inline','#shelf-open-choice']
        .map(sel=>measure(d.querySelector(sel)));
      return {
        role:group.getAttribute('role'),reference,filter,choice,
        narrow:d.defaultView.innerWidth<=780,
        labelVisible:!!group.querySelector('.shelf-open-label').getClientRects().length,
        filterRadius:d.defaultView.getComputedStyle(d.querySelector('#shelf-filter-inline button')).borderRadius,
        choiceRadius:d.defaultView.getComputedStyle(group.querySelector('button')).borderRadius,
        filterOverlap:overlaps(filter.rect,choice.rect),
        toolbarOverlap:overlaps(choice.rect,r(toolbar))||overlaps(filter.rect,r(toolbar)),
        viewport:d.documentElement.clientWidth,
        horizontalOverflow:d.documentElement.scrollWidth-d.documentElement.clientWidth
      };
    });
    assert.equal(info.role,'radiogroup');
    assert.equal(info.labelVisible,info.narrow,'휴대폰은 책 열기 설정을 따로 표시한다');
    if(info.narrow){
      assert.notEqual(info.filterRadius,info.choiceRadius,'거르기 알약과 책 열기 설정의 외형이 다르다');
      for(const actual of [info.filter,info.choice]){
        assert.ok(Math.abs(actual.rect.height-info.reference.rect.height)<=1,'묶음의 보이는 높이 유지');
        const selected=actual.buttons.find(button=>button.selected);
        const idle=actual.buttons.find(button=>!button.selected);
        assert.equal(selected.background,idle.background,'선택은 채움 없이 표시한다');
        assert.notEqual(selected.border,idle.border,'선택한 쪽은 테두리로 구분한다');
      }
    }
    for(const [name,actual] of [['전체/공개만',info.filter],['미리보기/바로 펼치기',info.choice]]){
      assert.ok(Math.abs(actual.rect.height-info.reference.rect.height)<=1,name+' 묶음 높이는 선반/회전과 같다');
      if(!info.narrow){
        assert.equal(actual.border,info.reference.border,name+' 묶음 테두리 색');
        assert.equal(actual.background,info.reference.background,name+' 묶음 바탕');
        assert.equal(actual.radius,info.reference.radius,name+' 묶음 둥근 모서리');
      }
      for(const button of actual.buttons){
        const basis=info.reference.buttons.find(item=>item.selected===button.selected);
        assert.ok(Math.abs(button.rect.height-basis.rect.height)<=1,name+' 보이는 단추 높이는 선반/회전과 같다');
        assert.equal(button.font,basis.font,name+' 단추 글자 크기');
        assert.equal(button.weight,basis.weight,name+' 단추 글자 굵기');
        assert.equal(button.background,basis.background,name+' 단추 바탕');
        if(!info.narrow){
          assert.equal(button.color,basis.color,name+' 단추 글자 색');
          assert.equal(button.border,basis.border,name+' 단추 고른 쪽 테두리');
        }
        // 단추가 보이는 높이는 36px로 통일하되, 기존 44px 누름 기준은 그대로 검사한다.
        assert.ok(button.hit.width>=44&&button.hit.height>=44,
          name+' 실제 누름 영역 44px 이상(가로 '+button.hit.width+', 세로 '+button.hit.height+')');
      }
    }
    assert.ok(info.choice.buttons.every(button=>button.rect.width>=78),'미리보기 선택 글자는 잘리지 않아야 한다');
    assert.ok(info.choice.rect.x>=-1&&info.choice.rect.right<=info.viewport+1,'서재 열기 방식은 화면 밖으로 넘치지 않는다');
    assert.ok(info.horizontalOverflow<=0.5,'서재 iframe 문서는 가로 스크롤을 만들지 않는다');
    assert.equal(info.filterOverlap,false,'전체/공개만과 겹치면 안 된다');
    assert.equal(info.toolbarOverlap,false,'390·1440 화면 도구줄과 겹치면 안 된다');
    return info;
  }
  async function shelfChoice(page,mode,input) {
    const b=page.frameLocator('#view').locator('#shelf-open-choice [data-shelf-open-mode="'+mode+'"]');
    const previous=mode==='direct'?'preview':'direct';
    try {
      // The settings dialog must be closed, and this must be a real transition, not a no-op.
      // Wait for the shelf's own controls to finish binding instead of sleeping after Escape.
      await page.waitForFunction(({previous,mode})=>{
        const frame=document.querySelector('#view');
        const doc=frame?.contentDocument;
        const selected=doc?.querySelector('#shelf-open-choice [data-shelf-open-mode="'+previous+'"]');
        const target=doc?.querySelector('#shelf-open-choice [data-shelf-open-mode="'+mode+'"]');
        if(!target)return false;
        const rect=target.getBoundingClientRect(),hit=doc.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
        return !document.querySelector('#account-settings')?.open
          && window.LT41?.prefs?.shelfOpenMode===previous
          && frame.contentWindow.__shelfListenerInstalled===true
          && selected?.getAttribute('aria-checked')==='true'
          && target.getAttribute('aria-checked')==='false'
          && rect.width>0&&rect.height>0&&(hit===target||target.contains(hit));
      },{previous,mode},{timeout:10000});
      if(input==='Enter'){
        await b.focus();
        await page.waitForFunction(v=>{
          const frame=document.querySelector('#view');
          return document.activeElement===frame
            && frame?.contentDocument?.activeElement?.dataset.shelfOpenMode===v;
        },mode,{timeout:10000});
        // A real keyboard Enter into the focused iframe, not a synthetic click.
        if(process.env.LT_SHELF_OPEN_DROP_MESSAGE==='1') await page.evaluate(() => {
          const original=window.postMessage;
          window.postMessage=function(data,...args){
            if(data?.type==='lt41-set-shelf-open-mode')return;
            return original.call(this,data,...args);
          };
        });
        await page.keyboard.press('Enter');
      }else await b.click();
      await page.waitForFunction(v=>window.LT41?.prefs?.shelfOpenMode===v,mode,{timeout:10000});
    } catch (error) {
      const diagnostic = await page.evaluate(() => {
        const frame = document.querySelector('#view')?.contentWindow;
        const doc = frame?.document;
        const focus = el => el ? {tag:el.tagName, id:el.id, mode:el.dataset?.shelfOpenMode} : null;
        const radios = d => Array.from(d?.querySelectorAll('#shelf-open-choice [data-shelf-open-mode]') || []).map(el => ({mode:el.dataset.shelfOpenMode, aria:el.getAttribute('aria-checked'), tabIndex:el.tabIndex, active:d.activeElement===el, hit:d.elementFromPoint(el.getBoundingClientRect().x+el.getBoundingClientRect().width/2,el.getBoundingClientRect().y+el.getBoundingClientRect().height/2)?.dataset?.shelfOpenMode}));
        return {parentFocus:focus(document.activeElement), frameFocus:focus(doc?.activeElement),
          parentPref:window.LT41?.prefs?.shelfOpenMode, mirror:localStorage.getItem('lt41.shelfOpenMode'),
          parentDataset:document.documentElement.dataset.ltShelfOpenMode,
          frameReady:frame?.__shelfListenerInstalled, settingsOpen:document.querySelector('#account-settings')?.open,
          radios:radios(doc), parentTrace:window.__shelfOpenTrace, frameTrace:frame?.__shelfOpenTrace};
      }).catch(e => ({diagnosticError:String(e)}));
      console.error('SHELF_OPEN_TIMEOUT', JSON.stringify({mode,input,previous,diagnostic}));
      throw error;
    }
    return checkSynced(page,mode);
  }

  for (const mode of ['preview','direct']) for (const width of [390,1440]) for (const theme of ['night','garden']) for (const input of ['mouse','Enter']) {
    const caseName=mode+' '+width+' '+theme+' '+input;
    if(process.env.LT_SHELF_OPEN_FILTER&&!caseName.includes(process.env.LT_SHELF_OPEN_FILTER))continue;
    await t.test(caseName,async()=>{
      const {ctx,page,state,errors,getWrites}=await makeContext(mode,width,theme);
      try{
        const other=mode==='preview'?'direct':'preview';
        await waitForShelfSave(page,other,()=>setting(page,other),state,getWrites);
        await checkSynced(page,other);
        await waitForShelfSave(page,mode,()=>setting(page,mode),state,getWrites);
        await checkSynced(page,mode);
        // The dialog restores focus to its opener in a queued task after "close".
        // Observe that completion before focusing inside the iframe; no fixed sleep.
        await page.evaluate(() => {
          window.__shelfSettingsFocusRestored=false;
          document.querySelector('#account-settings').addEventListener('close', () => {
            // Registered after the shell's handler: this runs after its focus-return task.
            setTimeout(() => { window.__shelfSettingsFocusRestored=true; },0);
          },{once:true});
        });
        await page.keyboard.press('Escape');
         await page.waitForFunction(opener =>
          window.__shelfSettingsFocusRestored === true
          && !document.querySelector('#account-settings')?.open
           && document.activeElement===document.querySelector(opener),
           width===390?'#mobile-more':'#account-avatar',{timeout:10000});
        await waitForShelfSave(page,other,()=>shelfChoice(page,other,input),state,getWrites);
        await waitForShelfSave(page,mode,()=>shelfChoice(page,mode,input),state,getWrites);
        await until(()=>state.prefs.shelfOpenMode===mode&&getWrites()>=1,'서재 단추 변경이 계정에 저장되어야 한다');
        await checkSynced(page,mode);
        if(SHOTS&&width===1440&&theme==='night'&&input==='mouse'){
          await page.screenshot({path:path.join(SHOTS,'shelf-choice-'+mode+'-1440-night.png')});
        }
        await page.evaluate(id=>{window.LT41.momentId=id;},trees[0].moments[1].id);
        await activate(page,input);
        if(mode==='preview'){
          await page.frameLocator('#view').locator('#readerScreen.active').waitFor({state:'visible',timeout:10000});
          await previewSettled(page);
          assert.match(new URL(page.url()).hash,/^#my\/shelf/,'미리보기에서는 서재 주소 유지');
          assert.equal(await page.frameLocator('#view').locator('#shelfDirectNext').count(),0,'기존 미리보기 체크 칸 제거');
          await page.frameLocator('#view').locator('#openBookButton').click();
        }
        await bookReady(page,trees[0].moments[1].id);
        if(SHOTS&&mode==='direct'&&width===1440&&theme==='night'&&input==='mouse'){
          await page.screenshot({path:path.join(SHOTS,'direct-book-resume-1440-night.png')});
        }
        await backToShelf(page);
        await checkSynced(page,mode);
        assert.equal(state.prefs.shelfOpenMode,mode,'새로고침 뒤에도 계정 설정 유지');
        assert.ok(getWrites()>=1,'계정 저장 요청 이용');
        assert.deepEqual(errors,[],'화면 오류 없음');
      }finally{await ctx.close();}
    });
  }

  // #1939 2: 휴대폰(520px 이하) 서재 미리보기. 예전에는 한 칸짜리 격자의 1fr 이 안쪽 긴 글의 최소 폭까지 늘어 칸이 566px가 되고(390 화면),
  // 책 묶음이 오른쪽으로 치우쳐 '책 열기'가 화면 밖(오른쪽 끝 426px)이었다. 글자 9~10px, 뒤로 단추 16px 높이였다.
  // 또 표지를 끌면 'drag is not defined' 예외로 죽었다(#1920 3번) — 끌어서 책이 열리고 화면 오류가 없어야 한다.
  if(!process.env.LT_SHELF_OPEN_FILTER||process.env.LT_SHELF_OPEN_FILTER==='1939')for(const width of [390,360])for(const theme of ['night','garden'])await t.test('#1939 2 휴대폰 서재 미리보기 '+width+' '+theme,async()=>{
    const tag=width+'·'+theme;
    const {ctx,page,errors}=await makeContext('preview',width,theme);
    try{
      await page.evaluate(id=>{window.LT41.momentId=id;},trees[0].moments[1].id);
      await activate(page,'mouse');
      await page.frameLocator('#view').locator('#readerScreen.active').waitFor({state:'visible',timeout:10000});
      await previewSettled(page);
      const frame=page.frames().find(f=>/track32-bookshelf/.test(f.url()));
      const m=await frame.evaluate(()=>{
        const rect=el=>{if(!el)return null;const r=el.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height,r:r.right};};
        const font=el=>el?parseFloat(getComputedStyle(el).fontSize):0;
        const q=s=>document.querySelector(s),screen=q('#readerScreen');
        const small=[...screen.querySelectorAll('*')].filter(el=>el.children.length===0&&(el.textContent||'').trim()&&el.getClientRects().length&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&parseFloat(getComputedStyle(el).fontSize)<12).map(el=>(el.id?'#'+el.id:el.tagName.toLowerCase()+'.'+String(el.className).split(' ')[0])+' '+parseFloat(getComputedStyle(el).fontSize)+'px');
        const buttons=['#backToShelf','#prevPage','#nextPage','#openBookButton'].map(s=>({s,rect:rect(q(s)),font:font(q(s))}));
        const ruleLabel=rect(q('.info-rule strong')),ruleFont=font(q('.info-rule strong'));
        return {vw:innerWidth,scrollW:screen.scrollWidth,clientW:screen.clientWidth,stage:rect(q('.reader-stage')),buttons,small,ruleLabel,ruleFont};
      });
      assert.ok(m.scrollW<=m.clientW+1,tag+' 미리보기가 가로로 넘치지 않는다 (scrollWidth '+m.scrollW+' > '+m.clientW+')');
      assert.ok(m.stage.x>=0&&m.stage.r<=m.vw+0.5,tag+' 책 무대가 화면 폭 안에 있다 '+JSON.stringify(m.stage));
      for(const b of m.buttons){
        assert.ok(b.rect,tag+' '+b.s+' 단추가 보인다');
        assert.ok(b.rect.x>=0&&b.rect.r<=m.vw+0.5,tag+' '+b.s+' 단추가 화면 안에 있다 '+JSON.stringify(b.rect));
        assert.ok(b.rect.w>=44&&b.rect.h>=44,tag+' '+b.s+' 누름 영역 44px 이상 ('+Math.round(b.rect.w)+'×'+Math.round(b.rect.h)+')');
        assert.ok(b.font>=12,tag+' '+b.s+' 글자 12px 이상 ('+b.font+'px)');
      }
      assert.deepEqual(m.small,[],tag+' 12px 미만 글자가 없다');
      // 글자를 12px 로 키운 뒤 '책 속의 트리' 라벨이 낱말 중간에서 둘째 줄로 꺾이지 않는다(한 줄 높이)
      assert.ok(m.ruleLabel&&m.ruleLabel.h<=m.ruleFont*1.8,tag+" '책 속의 트리' 라벨은 한 줄이다 ("+JSON.stringify(m.ruleLabel)+')');
      // 표지 끌기 — 오른쪽으로 끌면 책이 열린다
      const cover=await frame.locator('.book-cover-face').boundingBox();
      assert.ok(cover,tag+' 표지가 보인다');
      const cx=cover.x+cover.width/2,cy=cover.y+cover.height/2;
      await page.mouse.move(cx,cy);await page.mouse.down();
      for(let i=1;i<=8;i++)await page.mouse.move(cx+i*30,cy,{steps:2});
      await page.mouse.up();
      // 끌어서 열린 책은 책 화면으로 넘어간다 — 책 누름('책 열기')과 같은 도착 확인을 쓴다.
      await bookReady(page,trees[0].moments[1].id);
      assert.deepEqual(errors,[],tag+' 화면 오류 없음(표지 끌기 예외 포함)');
    }finally{await ctx.close();}
  });

  // #1920 3 · #1946: 첫 열기 미리보기(트리 요약 + 고른 트리, 편집 잠금) 동안 서재 미리보기에서 표지를 끌어도 책이 열리고 오류가 없으며,
  // 저장 요청은 0이다. 전체 문서가 와서 쓸 수 있게 된 뒤에는 같은 끌기가 보통 길(쓰기 가능한 내 기록)로 책을 연다.
  if(!process.env.LT_SHELF_OPEN_FILTER||process.env.LT_SHELF_OPEN_FILTER==='1920')for(const width of [390,1440])for(const theme of ['night','garden'])await t.test('#1920 3 첫 열기 미리보기 중 표지 끌기 '+width+' '+theme,async()=>{
    const tag=width+'·'+theme;
    const {createWorkspaceService}=await import('../../server/workspace-service.js');
    const {createMemoryWorkspaceRepo}=await import('../../server/testing/memory-workspace-repo.js');
    const {validateState}=await import('../../src/domain.js');
    const at='2026-11-01T00:00:00.000Z';
    const bigTree=(id,count)=>({id,subject:'시험 대상 '+id,title:'시험 트리 '+id,openView:'book',coverMomentId:'',coverDesign:'',inbox:false,createdAt:at,updatedAt:at,
      moments:Array.from({length:count},(_,i)=>({id:'m'+id+'_'+i,parentId:i?'m'+id+'_'+(i-1):null,relation:i?'이어서':'',title:'시험 순간 '+(i+1),note:'',emotion:'설렘',date:'2026-11-0'+(1+(i%9)),url:'',links:[],createdAt:at}))});
    // 고른 트리(t0) 밖의 순간이 1,500개를 넘어 서버가 첫 열기를 미리보기로 답한다.
    const principal={productId:'lt-shelf-1920',subjectId:'audit-1631'};
    const service=createWorkspaceService({repo:createMemoryWorkspaceRepo(),productId:principal.productId});
    await service.write(principal,{state:validateState({version:1,trees:[bigTree('t0',3),bigTree('t1',1600)],prefs:{theme,shelfView:'shelf',shelfOpenMode:'preview'}}),expectedRevision:0,clientKey:'seed-shelf-1920'});
    let release=()=>{};const held=new Promise(resolve=>{release=resolve;});
    const writes=[],errors=[];
    const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce',locale:'ko-KR',timezoneId:'Asia/Seoul'});
    try{
      await ctx.addInitScript(theme=>{localStorage.setItem('lt41.theme',theme);localStorage.setItem('lt41.shelfView','shelf');localStorage.setItem('lt41.shelfOpenMode','preview');localStorage.setItem('lt41.tips.firstTree','1');},theme);
      await ctx.route('**://i.ytimg.com/**',r=>r.fulfill({status:200,contentType:'image/png',body:png}));
      await ctx.route('**/api/**',async r=>{
        const url=new URL(r.request().url()),method=r.request().method();
        const json=data=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
        if(url.pathname==='/api/account')return json({ok:true,subject:principal.subjectId,email:'audit@example.test'});
        if(url.pathname!=='/api/workspace')return json({ok:true,items:[],shares:[]});
        if(method==='GET'){
          const view=url.searchParams.get('view'),tree=url.searchParams.get('tree');
          let body;
          if(view==='open')body=await service.readOpen(principal,tree);
          else if(view==='summary')body=await service.readSummary(principal);
          else if(tree)body=await service.readTree(principal,tree);
          else{await held;body=await service.read(principal);}
          return json({...body,writeSubjectBound:true});
        }
        writes.push(method);
        return json({ok:true,revision:2,savedAt:at});
      });
      const page=await ctx.newPage();
      page.on('pageerror',e=>errors.push(String(e)));
      await page.goto(origin+'/v41/?account=1#my/shelf',{waitUntil:'commit'});
      await page.waitForFunction(()=>(window.LT41?.trees||[]).some(tree=>tree.previewStub)
        &&!!document.querySelector('#view')?.contentDocument?.querySelector('#shelfRail button[data-book-id="t0"]'),null,{timeout:30000});
      assert.equal(await page.evaluate(()=>window.LT41?.writable===true),false,tag+' 미리보기는 쓰기 잠금이다');
      await page.frameLocator('#view').locator('#shelfRail button[data-book-id="t0"]').click();
      await page.frameLocator('#view').locator('#readerScreen.active').waitFor({state:'visible',timeout:10000});
      await previewSettled(page);
      const frame=page.frames().find(f=>/track32-bookshelf/.test(f.url()));
      const dragCover=async()=>{
        const cover=await frame.locator('.book-cover-face').boundingBox();
        assert.ok(cover,tag+' 표지가 보인다');
        const cx=cover.x+cover.width/2,cy=cover.y+cover.height/2;
        await page.mouse.move(cx,cy);await page.mouse.down();
        for(let i=1;i<=8;i++)await page.mouse.move(cx+i*30,cy,{steps:2});
        await page.mouse.up();
        // 미리보기 동안 셸은 회원 주소(#my/…)를 쓰지 않는다 — 보이는 화면이 책인지로 판정한다.
        await page.waitForFunction(()=>{
          const f=[...document.querySelectorAll('#view, #view-next')].find(x=>!x.hidden&&x.getClientRects().length>0);
          try{return /book/.test(location.hash)&&f?.contentWindow?.location.pathname.endsWith('/track59-sketchbook.html')&&!!f.contentDocument?.querySelector('#pageLabel');}catch{return false;}
        },null,{timeout:20000}).catch(async error=>{
          const diagnostic=await page.evaluate(()=>{
            const f=document.querySelector('#view'),d=f?.contentDocument;
            return {hash:location.hash,path:f?.contentWindow?.location.pathname,hidden:f?.hidden,writable:window.LT41?.writable,stubs:(window.LT41?.trees||[]).filter(t=>t.previewStub).length,
              reader:d?.querySelector('#readerScreen')?.className,book3d:d?.querySelector('#book3d')?.className,progress:d?.querySelector('#book3d')?.style.getPropertyValue('--open-progress'),
              next:document.querySelector('#view-next')?.contentWindow?.location.pathname,nextHidden:document.querySelector('#view-next')?.hidden,loading:document.querySelector('#stage-loading')?.hidden===false};
          }).catch(e=>({diagnosticError:String(e)}));
          console.error('SHELF_1920_DRAG',JSON.stringify({tag,diagnostic,errors,writes}));
          throw error;
        });
      };
      await dragCover();
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(()=>(window.LT41?.trees||[]).some(tree=>tree.previewStub)),true,tag+' 끄는 동안 아직 미리보기였다(전체 읽기를 붙잡음)');
      assert.deepEqual(writes,[],tag+' 미리보기 중 표지 끌기로 저장 요청이 나가지 않는다');
      release();
      await page.waitForFunction(()=>window.LT41?.writable===true&&!(window.LT41.trees||[]).some(tree=>tree.previewStub),null,{timeout:30000});
      await page.waitForFunction(()=>location.hash.startsWith('#my/book'),null,{timeout:10000});
      await page.waitForTimeout(800);
      assert.deepEqual(writes,[],tag+' 미리보기 동안 막힌 쓰기가 전체 문서가 온 뒤 뒤늦게 나가지 않는다');
      assert.deepEqual(errors,[],tag+' 화면 오류 없음(표지 끌기 예외 포함)');
    }finally{release();await ctx.close();}
  });
  if(!process.env.LT_SHELF_OPEN_FILTER||process.env.LT_SHELF_OPEN_FILTER==='keyboard')await t.test('서재 열기 라디오 화살표·Enter·Space와 누름 범위',async()=>{
    for(const width of [390,1440]){
      const {ctx,page,state,errors}=await makeContext('preview',width,'night');
      try{
        await checkSynced(page,'preview');
        const preview=page.frameLocator('#view').locator('#shelf-open-choice [data-shelf-open-mode="preview"]');
        const direct=page.frameLocator('#view').locator('#shelf-open-choice [data-shelf-open-mode="direct"]');
        await preview.press('ArrowRight');
        await checkSynced(page,'direct');
        assert.equal(await direct.evaluate(e=>e===e.ownerDocument.activeElement),true,'오른쪽 화살표는 고른 단추로 초점 이동');
        await direct.press('ArrowLeft');
        await checkSynced(page,'preview');
        await direct.press('Enter');
        await checkSynced(page,'direct');
        await preview.press('Space');
        await checkSynced(page,'preview');
        assert.equal(state.prefs.shelfOpenMode,'preview');
        assert.deepEqual(errors,[]);
      }finally{await ctx.close();}
    }
  });

  if(!process.env.LT_SHELF_OPEN_FILTER||process.env.LT_SHELF_OPEN_FILTER==='fallback')await t.test('기억한 순간이 없으면 첫 장으로 바로 펼친다',async()=>{
    const {ctx,page,errors}=await makeContext('direct',1440,'night');
    try{
      await page.evaluate(()=>{window.LT41.momentId=null;});
      await activate(page,'mouse');
      await bookReady(page,trees[0].moments[0].id);
      assert.deepEqual(errors,[]);
    }finally{await ctx.close();}
  });

});


test('#1631 방문 중 저장을 막고 로그아웃에서는 기기에 저장한다', async () => {
  const { createViewPreferences } = await import('../../public/v41/shell/view-preferences.mjs');
  const { setVisitMode } = await import('../../public/v41/visit-mode.mjs');
  const original = { window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage };
  const had = {window: 'window' in globalThis, document: 'document' in globalThis, localStorage: 'localStorage' in globalThis};
  const values = new Map([['lt41.shelfOpenMode','preview']]);
  const calls = [];
  const account = { prefs: {shelfOpenMode:'preview'} };
  const member = {
    snapshot: () => ({owned:true}),
    state: () => account,
    apply: (type,payload) => { calls.push({type,payload}); Object.assign(account.prefs,payload); }
  };
  const ctx = {
    member,
    $: () => ({contentDocument: null}),
    notify: () => {}
  };
  try {
    globalThis.window = {LT41:{prefs:account.prefs}};
    globalThis.document = {documentElement:{dataset:{}},querySelectorAll:()=>[]};
    globalThis.localStorage = {
      getItem:key=>values.get(key)??null,
      setItem:(key,value)=>values.set(key,String(value)),
      removeItem:key=>values.delete(key)
    };
    createViewPreferences(ctx);
    setVisitMode(true);
    assert.equal(ctx.currentShelfOpenMode(),'preview','방문 때 공유 소유자 설정을 적용하지 않는다');
    assert.equal(ctx.setShelfOpenMode('direct'),false,'방문 중 설정 변경 거부');
    assert.equal(calls.length,0,'방문 중 계정 저장 요청 0건');
    assert.equal(values.get('lt41.shelfOpenMode'),'preview','방문 중 기기 설정 그대로');
    assert.equal(account.prefs.shelfOpenMode,'preview','방문자 계정 값 그대로');
    setVisitMode(false);
    assert.equal(ctx.setShelfOpenMode('direct'),true,'자기 계정에서는 설정 가능');
    assert.equal(calls.length,1);
    assert.deepEqual(calls[0],{type:'setPrefs',payload:{shelfOpenMode:'direct'}});
    assert.equal(values.get('lt41.shelfOpenMode'),'direct');
    ctx.member=null;
    assert.equal(ctx.setShelfOpenMode('preview'),true,'로그아웃에서는 기기 설정');
    assert.equal(calls.length,1,'로그아웃에 계정 저장 요청 없음');
    assert.equal(values.get('lt41.shelfOpenMode'),'preview');
  } finally {
    setVisitMode(false);
    for(const name of Object.keys(original)) {
      if(had[name])globalThis[name]=original[name];
      else delete globalThis[name];
    }
  }
});
