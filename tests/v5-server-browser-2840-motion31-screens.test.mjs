// #3376 설정 하나로 대문·둘러보기·순간·트리 장식을 끄고 켠다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRE } from './helpers/v5-server-2840.mjs';
import { chromium, skip } from './helpers/v5-server-2840-browser.mjs';
import { reelWorld, openReel, THEIRS } from './helpers/v51-reel11.mjs';
import { pocketSave, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';
import { setAt, turnTo, until } from './helpers/v51-mine.mjs';
import { motion, count, bare, check } from './helpers/v51-motion31.mjs';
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
