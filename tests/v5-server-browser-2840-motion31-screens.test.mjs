// #3376 같은 설정이 5.1의 페이지와 그림자 DOM에도 닿는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRE } from './helpers/v5-server-2840.mjs';
import { chromium, skip } from './helpers/v5-server-2840-browser.mjs';
import { reelWorld, openReel, THEIRS } from './helpers/v51-reel11.mjs';
import { opts, start, visitor, sit } from './helpers/v51-vip.mjs';
import { visitor as danceVisitor, ready, moves } from './helpers/v51-dance.mjs';
import { films, pocketSave, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';
import { setAt, turnTo, until } from './helpers/v51-mine.mjs';

const motion = (p, v) => p.evaluate(v => Motion.set(v), v);
// 실제 실행 중인 장식: 1ms 이하의 완료용 애니메이션과 조작에 딸린 일반 CSS 전환은 제외한다.
const active = (p) => p.evaluate(() => {
  const all = new Set(), scan = r => {
    for (const a of r.getAnimations()) all.add(a);
    for (const e of r.querySelectorAll('*')) if (e.shadowRoot) scan(e.shadowRoot);
  };
  scan(document);
  return [...all].filter(a => a.playState === 'running' && a.constructor.name !== 'CSSTransition' && Number(a.effect?.getTiming().duration) > 1 && !(a.effect?.target?.id==='walkTip'&&['tipIn','tipOut'].includes(a.animationName)))
    .map(a => a.animationName || a.effect?.target?.id || a.effect?.target?.tagName || 'WAAPI').sort();
});
const count = async (p, name, width, trigger = async () => {}) => {
  const rows = [];
  for (const off of [false, true, false]) {
    await motion(p, off); await trigger(); await p.waitForTimeout(650);
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const a = await active(p); rows.push(a);
  }
  console.log('MOTION', JSON.stringify({ name, width, on: rows[0], off: rows[1], again: rows[2] }));
  return rows;
};
const bare = async p => {
  // 순간은 보이는 #rlSlot과 미리 받는 #rlNext가 겹친다. 실제 감상 재생기만 잰다.
  const activeReel = await p.locator('#rlSlot iframe').count();
  const a = activeReel ? await p.evaluate(() => {
    const f=document.querySelector('#rlSlot iframe'),r=f.getBoundingClientRect(),over=[];
    for(let i=0;i<5;i++)for(let j=0;j<5;j++){
      const n=document.elementFromPoint(r.left+8+(r.width-16)*i/4,r.top+8+(r.height-16)*j/4);
      if(n!==f)over.push(n?.id||n?.tagName||'밖');
    }return [{w:r.width,h:r.height,over}];
  }) : await films(p); assert.ok(a.length, '재생기가 실제로 보인다');
  for (const f of a) { assert.ok(f.w >= 200 && f.h >= 200, JSON.stringify(f)); assert.deepEqual(f.over, [], JSON.stringify(f)); }
};
const check = (r, label, requireMotion = true) => {
  assert.equal(r[1].length, 0, label + ': 끄면 장식이 멈춘다 ' + r[1].join(','));
  if (requireMotion) { assert.ok(r[0].length, label + ': 처음에 장식이 움직인다'); assert.ok(r[2].length, label + ': 다시 켜면 돌아온다'); }
};
for (const width of [1366, 390]) {
  test('#3376 설정 하나로 대문·둘러보기·순간·트리 장식이 바뀐다 ' + width, { skip: REQUIRE ? false : skip, timeout: 150000 }, async t => {
    const w = await reelWorld(t, chromium, { width }), { a } = w, { p } = a, results = [];
    await a.go('/v51/'); await until(p, () => document.documentElement.classList.contains('up')); await p.emulateMedia({reducedMotion:'no-preference'});
    await motion(p, false); await a.go('/v51/'); await until(p, () => !document.getElementById('door').hidden && !!document.querySelector('#limoBall'));
    results.push(['대문', await count(p, '대문', width)]);
    // 스위치를 실제로 눌러 설정하고 닫기까지 본다.
    await setAt(p, 'play'); await (await turnTo(p, '.mnSw[data-motion]')).click();
    await p.locator('#mine .mnX').click(); assert.equal(await p.locator('#mine').isVisible(), false);
    await a.go('/v51/trees'); await until(p, () => !document.getElementById('treesPage').hidden); await p.waitForTimeout(800);
    results.push(['둘러보기', await count(p, '둘러보기', width)]);
    await openReel(a, '/v51/reel', THEIRS[1].momentKey);
    await until(p, () => document.getElementById('rlSlot').querySelector('iframe'));
    const hearts = await p.evaluate(() => {
      window.__heartMoves = 0; const raw = Element.prototype.animate;
      Element.prototype.animate = function(...args){ if(this.closest('#rl_like')) window.__heartMoves++; return raw.apply(this,args); }; return 0;
    });
    const like = async () => {
      const before = await p.evaluate(() => !!Reel.now.m.liked);
      if (before) { await p.locator('#rl_like').click(); await until(p, () => !Reel.now.m.liked); }
      await p.locator('#rl_like').click(); await until(p, () => !!Reel.now.m.liked);
    };
    const clicks = [];
    for (const off of [false,true,false]) {
      await motion(p,off); const n=await p.evaluate(() => window.__heartMoves);
      await like(); clicks.push(await p.evaluate(() => window.__heartMoves)-n); await bare(p);
    }
    console.log('MOTION', JSON.stringify({name:'순간 공감',width,on:clicks[0],off:clicks[1],again:clicks[2]}));
    assert.deepEqual(clicks,[1,0,1]); assert.equal(hearts,0);
    await a.ctx.route(/^https?:\/\/([a-z0-9-]+\.)*ytimg\.com(\/|$)/i,r=>r.fulfill({status:200,contentType:'image/svg+xml',headers:{'access-control-allow-origin':'*'},body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#c86"/></svg>'}));
    const key=await pocketSave(p,POCKET_MOMENTS(18,{k:'calm-photos'}),'cells');
    await a.go('/v51/tree?t='+encodeURIComponent(key)); await until(p,()=>!!TreePage.tree&&!document.getElementById('treePage').hidden);
    await motion(p,false); await until(p,()=>[document.getElementById('treeShape'),document.getElementById('treeShape').lime?.el].filter(Boolean).some(r=>[...r.querySelectorAll('img')].some(im=>im.liveMove?.playState==='running')));
    const tree=await count(p,'트리',width,async()=>{await p.waitForTimeout(650)}); results.push(['트리',tree]);
    await motion(p,true);
    if (await p.locator('#pkBar [data-k=go]').isVisible()) await p.locator('#pkBar [data-k=go]').click();
    else await p.evaluate(() => TreePage.play(TreePage.tree.moments[0].momentKey));
    await until(p,()=>TreePage.playing); await until(p,()=>document.querySelector('iframe[src*="youtube"],iframe[title]'));
    await bare(p);
    for(const [name,result] of results) check(result,name+' '+width);
    assert.deepEqual(a.errors,[]);
  });
}
for (const width of [1366,390]) {
  test('#3376 따로 여는 공연장·춤·에이전트·맞히기도 같은 설정을 읽는다 '+width,opts(180000),async t=>{
    const {browser,origin}=await start(t),height=width===390?844:900,dev=await visitor(browser,origin,{width,height}),{p}=dev;
    const settings=async(off,path,readyFn)=>{await motion(p,off);await p.goto(origin+path);await readyFn();assert.equal(await p.evaluate(()=>Motion.calm),off);return active(p)};
    await p.emulateMedia({reducedMotion:'no-preference'}); const vipRows=[];for(const off of [false,true,false]){
      await settings(off,'/v51/vip/?list=1',()=>p.locator('#tkList .tk:visible').first().waitFor());
      await p.locator('#doors button[data-k=seat]').click();
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
      vipRows.push(await active(p));
      await sit(p);await bare(p);
    }
    console.log('MOTION',JSON.stringify({name:'공연장',width,on:vipRows[0],off:vipRows[1],again:vipRows[2]}));
    const dance=await danceVisitor(browser,origin,{width,height}),q=dance.p;await dance.open();await ready(q);
    const danceRows=await count(q,'춤',width,async()=>{await moves(q);});
    await dance.ctx.close();
    await dev.ctx.addInitScript(()=>{window.SpeechRecognition=window.webkitSpeechRecognition=class{start(){} stop(){this.onend?.()} abort(){this.onend?.()}}});
    await p.goto(origin+'/v51/agent/'); await p.locator('#mic').waitFor(); await p.locator('#mic').click();
    assert.equal(await p.locator('#mic').getAttribute('aria-pressed'),'true');
    const agentRows=await count(p,'에이전트',width);
    await p.locator('#mic').click();assert.equal(await p.locator('#mic').getAttribute('aria-pressed'),'false');
    await p.goto(origin+'/v51/guess/');await p.locator('#g section').waitFor();
    const guessRows=[];for(const off of [false,true,false]){
      await motion(p,off);await p.reload({waitUntil:'domcontentloaded'});await p.locator('#g section').waitFor();
      guessRows.push(await active(p));
      assert.ok(await p.locator('#g .big').first().isVisible());
    }
    console.log('MOTION',JSON.stringify({name:'캐릭터 맞히기',width,on:guessRows[0],off:guessRows[1],again:guessRows[2]}));
    check(vipRows,'공연장 '+width);check(danceRows,'춤 '+width,false);check(agentRows,'에이전트 '+width);check(guessRows,'맞히기 '+width);
    await dev.ctx.close();
  });
}
