import assert from 'node:assert/strict';
import { films } from './v51-pocket.mjs';
export const motion = (p, v) => p.evaluate(v => Motion.set(v), v);
// 실제 실행 중인 장식: 1ms 이하의 완료용 애니메이션과 조작에 딸린 일반 CSS 전환은 제외한다.
export const active = (p) => p.evaluate(() => {
  const all = new Set(), scan = r => {
    for (const a of r.getAnimations()) all.add(a);
    for (const e of r.querySelectorAll('*')) if (e.shadowRoot) scan(e.shadowRoot);
  };
  scan(document);
  return [...all].filter(a => a.playState === 'running' && a.constructor.name !== 'CSSTransition' && Number(a.effect?.getTiming().duration) > 1 && !(a.effect?.target?.id==='walkTip'&&['tipIn','tipOut'].includes(a.animationName)))
    .map(a => a.animationName || a.effect?.target?.id || a.effect?.target?.tagName || 'WAAPI').sort();
});
export const count = async (p, name, width, trigger = async () => {}) => {
  const rows = [];
  for (const off of [false, true, false]) {
    await motion(p, off); await trigger(); await p.waitForTimeout(650);
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const a = await active(p); rows.push(a);
  }
  console.log('MOTION', JSON.stringify({ name, width, on: rows[0], off: rows[1], again: rows[2] }));
  return rows;
};
export const bare = async p => {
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
export const check = (r, label, requireMotion = true) => {
  assert.equal(r[1].length, 0, label + ': 끄면 장식이 멈춘다 ' + r[1].join(','));
  if (requireMotion) { assert.ok(r[0].length, label + ': 처음에 장식이 움직인다'); assert.ok(r[2].length, label + ': 다시 켜면 돌아온다'); }
};
