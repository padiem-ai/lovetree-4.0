// #1423 phase 3. Deterministic, collision-safe hanging positions.
// The native tree and persistence never depend on these preview calculations.
import { arrangeOrnaments, ornamentOverlaps } from './xmas-ornament-layout.mjs';

function hashKey(value) {
  let h = 2166136261 >>> 0;
  for (const char of String(value)) {
    h ^= char.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const unit = value => (value % 1009) / 1008;
const intersects = (a,b) =>
  a.x < b.x + b.w && a.x + a.w > b.x &&
  a.y < b.y + b.h && a.y + a.h > b.y;
const boundsFor = (model, cards) => {
  const maxX = Math.max(model.halfWidth,
    ...cards.map(c => Math.abs(c.x) + c.w),
    ...cards.map(c => Math.abs(c.x+c.w)));
  const halfWidth = Math.max(model.halfWidth,maxX + 18);
  const bottomY = Math.max(model.bottomY,...cards.filter(c => c.kind==='moment')
    .map(c => c.y+c.h+20));
  const maxY = Math.max(model.baseY+24,bottomY+40, ...cards.map(c=>c.y+c.h+24));
  return {minX:-halfWidth,maxX:halfWidth,minY:-40,maxY,
    width:2*halfWidth,height:maxY+40,halfWidth,bottomY};
};

export function arrangeHangingOrnaments(moments,options={}) {
  const base=arrangeOrnaments(moments,options);
  const cards=base.cards.map(c=>({...c}));
  const actual=cards.filter(c=>c.kind==='moment');
  const close=base.total>=100;
  const narrow=!!options.narrow;
  const original=cards.map(c=>({...c}));
  const accepted=[];
  for (let index=0; index<cards.length; index++) {
    const c=cards[index];
    if(c.kind!=='moment' || c.isStar){accepted.push(c);continue;}
    const seed=hashKey(c.id);
    const wave=(c.row%2?1:-1) * (narrow?2:5);
    const xAmp=close?(narrow?2:4):(narrow?4.2:9.5);
    const yAmp=close?(narrow?0:1.4):(narrow?1:3.5);
    const dx=((unit(seed)*2-1)*xAmp + wave);
    const dy=((unit(seed>>>9)*2-1)*yAmp);
    let success=false;
    for(const factor of [1,.7,.35,0]) {
      c.x=original[index].x+dx*factor;
      c.y=original[index].y+dy*factor;
      c.cx=c.x+c.w/2;
      // Keep clear of ornaments not yet placed as well as earlier moved ornaments.
      if(!accepted.some(other=>intersects(other,c)) &&
          !original.slice(index+1).some(other=>intersects(other,c))) {
        success=true; break;
      }
    }
    if(!success){
      c.x=original[index].x;c.y=original[index].y;c.cx=c.x+c.w/2;
    }
    accepted.push(c);
  }
  // Maintain the original drawing bounds when small offsets stay within them.
  const xs=cards.map(c=>[c.x,c.x+c.w]).flat();
  const ys=cards.map(c=>c.y+c.h);
  const visibleMinX=Math.min(...xs,0),visibleMaxX=Math.max(...xs,0);
  const minimumHalf=Math.max(Math.abs(visibleMinX),Math.abs(visibleMaxX))+25;
  const halfWidth=Math.max(base.halfWidth,minimumHalf);
  const maxY=Math.max(base.bounds.maxY,Math.max(...ys)+24);
  const bounds={minX:-halfWidth,maxX:halfWidth,minY:-40,maxY,
    width:halfWidth*2,height:maxY+40};
  const stageWidth=Number.isFinite(options.stageWidth)?options.stageWidth:(narrow?390:1440);
  const stageHeight=Number.isFinite(options.stageHeight)?options.stageHeight:(narrow?688:784);
  const fitScale=Math.min(1,Math.max(.01,(stageWidth-24)/bounds.width),
    Math.max(.01,(stageHeight-24)/bounds.height));
  // On exceptionally tight screens, prefer original placement over enlarging the scene.
  if(base.total>=100 && base.touchSize*fitScale<44) {
    return dress(base,options);
  }
  return dress({...base,cards,bounds,halfWidth,fitScale},options);
}
function dress(model,options) {
  const cards=model.cards.map(c=>{
    if(c.kind!=='moment')return {...c};
    if(c.isStar)return {...c,depth:'star',visualDiameter:c.diameter};
    const seed=hashKey(c.id);
    const rank=seed%7;
    const depth=rank<=1?'back':rank<=4?'middle':'front';
    const rel=depth==='back'?.85:depth==='middle'?.94:1;
    const minPixel=model.total>=100?40:model.total>=40?39:36;
    const minDiameter=minPixel/Math.max(.01,model.fitScale);
    const visualDiameter=Math.min(c.w-4,
      Math.max(minDiameter,c.diameter*rel));
    return {...c,depth,visualDiameter,hangOffset:4+(seed%9)};
  });
  return {...model,cards,organic:true,
    drawnCollisionPairs:ornamentOverlaps(cards)};
}
