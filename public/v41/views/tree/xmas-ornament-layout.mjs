// Christmas ornament placement stays independent of persistence and the native tree.
const finite = n => Number.isFinite(n) && n > 0;
const sortedMoments = moments => {
  const seen = new Set();
  return (Array.isArray(moments) ? moments : [])
    .filter(m => {
      if (!m || m.id == null || seen.has(String(m.id))) return false;
      seen.add(String(m.id));
      return true;
    })
    .map((moment, index) => ({moment,index}))
    .sort((a,b) => {
      const x = Date.parse(a.moment.createdAt || a.moment.date || '') || 0;
      const y = Date.parse(b.moment.createdAt || b.moment.date || '') || 0;
      return x-y || a.index-b.index;
    });
};

export function arrangeOrnaments(moments, options = {}) {
  const narrow = !!options.narrow;
  const viewportW = finite(options.stageWidth) ? options.stageWidth : (narrow ? 390 : 1440);
  const viewportH = finite(options.stageHeight) ? options.stageHeight : (narrow ? 688 : 784);
  const star = options.star === 'recent' ? 'recent' : 'first';
  const chronological = sortedMoments(moments);
  const first = chronological.find(v => v.moment.parentId == null) || chronological[0];
  const pickedTop = star === 'recent' ? chronological[chronological.length - 1] : first;
  const rest = chronological.filter(v => v !== pickedTop);
  if (star === 'recent') rest.reverse();
  const all = pickedTop ? [pickedTop, ...rest] : [];
  const total = all.length;
  const diameter = narrow ? (total <= 10 ? 66 : total <= 40 ? 50 : 48)
    : (total <= 10 ? 96 : total <= 40 ? 76 : 62);
  const touchSize = Math.max(diameter + 4, narrow ? 54 : 66);
  const starSize = narrow ? Math.max(82, diameter * 1.48) : Math.max(106, diameter * 1.46);
  const gapX = narrow ? 7 : 14;
  const compact = narrow && total >= 40 && !options.expanded;
  const dense = compact && total >= 100;
  // Recover vertical room on actual 390px screens without overlapping adjacent balls.
  const rowStep = narrow ? diameter + (dense ? 6 : 7) : diameter + 13;
  const maxColumns = narrow ? 6 : total <= 40 ? 9 : 12;
  const topY = compact ? 12 : 24;
  const rowY = topY + starSize + (dense ? 6 : compact ? 10 : narrow ? 13 : 21);
  const countFor = cap => {
    const counts = [];
    let left = cap;
    let i = 0;
    while (left > 0) {
      const limit = Math.min(++i, maxColumns);
      const amount = Math.min(limit, left);
      counts.push(amount);
      left -= amount;
    }
    // Fill from the widest rows, so the last row is not a lone hanging ball.
    const maxima = counts.map((_,index) => Math.min(index+1,maxColumns));
    let desired = cap-counts.length;
    const balanced = counts.map(()=>1);
    while(desired > 0) {
      let progressed = false;
      for(let i=balanced.length-1;i>=0 && desired>0;i--) {
        if (balanced[i] >= maxima[i]) continue;
        balanced[i]++; desired--; progressed = true;
      }
      if (!progressed) break;
    }
    return balanced;
  };
  function build(cap, grouped) {
    const rows = countFor(cap);
    const cards = [];
    let index = 0;
    for(let row=0;row<rows.length;row++) {
      const count = rows[row];
      const unit = row === 0 ? starSize : touchSize;
      const rowWidth = count * unit + (count-1)*gapX;
      for(let col=0;col<count;col++) {
        const item = all[index++];
        const y = row === 0 ? topY : rowY + (row-1)*rowStep;
        const w = unit, h = unit;
        const x = -rowWidth/2 + col*(unit+gapX);
        cards.push({
          id:String(item.moment.id),
          parentId:item.moment.parentId == null ? null : String(item.moment.parentId),
          kind:'moment',moment:item.moment,root:item.moment.parentId == null,
          isStar:row===0,row,col,depth:row,x,y,w,h,cx:x+w/2,
          diameter: row===0 ? starSize : diameter
        });
      }
    }
    const last = cards.reduce((max,c)=>Math.max(max,c.y+c.h),topY+starSize);
    const bottomY = last + (dense ? 14 : compact ? 16 : narrow ? 24 : 33);
    const maxSpread = cards.reduce((max,c)=>Math.max(max, Math.abs(c.x),Math.abs(c.x+c.w)),starSize/2);
    const halfWidth = Math.max(maxSpread+28, narrow ? 140 : 210);
    const hidden = total-cap;
    let gift = null;
    if (grouped && hidden>0) {
      const w = narrow ? 88 : 104;
      const h = dense ? 54 : narrow ? 58 : 66;
      gift = {
        id:'xmas:gift-bundle',kind:'bundle',count:hidden,size:hidden,
        x:-w/2,y:bottomY + (dense ? 2 : 4),w,h,cx:0,row:rows.length,col:0
      };
    }
    const baseY = gift ? gift.y+gift.h : bottomY+(compact ? 34 : 42);
    const bounds={
      minX:-halfWidth,maxX:halfWidth,minY:compact?-28:-40,maxY:baseY+(compact?16:24),
      width:2*halfWidth,height:baseY+(compact?44:64)
    };
    const scale = Math.min(1,
      Math.max(0.01,(viewportW-24)/bounds.width),
      Math.max(0.01,(viewportH-24)/bounds.height));
    return {
      cards:gift?[...cards,gift]:cards, gift, bounds, diameter,starSize,touchSize,
      maxColumns,halfWidth,bottomY,baseY,fitScale:scale,rows:rows.length,
      total,visible:cap,hidden,grouped:hidden>0,variant:star,
      topId:pickedTop ? String(pickedTop.moment.id) : null
    };
  }
  const isExpanded = options.expanded === true;
  let result = build(total,false);
  // Optional preview-only density cap, never used by the existing tree or v2.
  // Retain a visible gift that unfolds to all original moments.
  if(!isExpanded && total>=100 &&
      Number.isInteger(options.previewCap) && options.previewCap>=2 &&
      options.previewCap<total) {
    result=build(options.previewCap,true);
  }
  if (isExpanded && total>40) {
    // The last present remains as a return control after the bundle unfolds.
    const w = narrow ? 88 : 104;
    const h = narrow ? 58 : 66;
    const gift = { id:'xmas:gift-bundle',kind:'bundle',count:0,size:0,fold:true,
      x:-w/2,y:result.bottomY+4,w,h,cx:0,row:result.rows,col:0 };
    result.gift = gift;
    result.cards.push(gift);
    result.baseY = gift.y+gift.h;
    result.bounds.maxY = result.baseY+24;
    result.bounds.height = result.bounds.maxY-result.bounds.minY;
    result.fitScale = Math.min(1,
      Math.max(0.01,(viewportW-24)/result.bounds.width),
      Math.max(0.01,(viewportH-24)/result.bounds.height));
  }
  if (!isExpanded && total>40 && result.fitScale*diameter < 40) {
    // Avoid a tiny overview: reserve a gift for the unshown lower ornaments.
    let candidate = total-1;
    while(candidate > 1) {
      const proposed = build(candidate,true);
      if (proposed.fitScale*diameter >= 40 &&
          proposed.fitScale*touchSize >= 44 &&
          proposed.fitScale*proposed.gift.h >= 44) {
        result = proposed;
        break;
      }
      candidate--;
    }
    if(candidate<=1) result=build(2,true);
  }
  return result;
}
export function ornamentOverlaps(cards) {
  let pairs=0;
  for(let i=0;i<cards.length;i++){
    const a=cards[i];
    for(let j=i+1;j<cards.length;j++){
      const b=cards[j];
      if(a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y) pairs++;
    }
  }
  return pairs;
}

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

export function arrangeHangingOrnaments(moments,options={}) {
  // At 120 moments on desktop, reserve extra visible green between balls.
  // Present the remaining moments in the existing, reversible gift bundle.
  const previewCap=Array.isArray(moments)&&moments.length>=100&&!options.expanded
    ? (options.narrow ? 45 : 60) : undefined;
  const base=arrangeOrnaments(moments,{...options,previewCap});
  const cards=base.cards.map(c=>({...c}));
  const close=base.total>=100;
  const narrow=!!options.narrow;
  // Move each complete branch row before adding individual irregularity. All members
  // of a row move together, so the horizontal staggering never squeezes neighbors.
  for(const c of cards) {
    if(c.kind!=='moment'||c.isStar)continue;
    const spread=close?(narrow?4:9):(narrow?8:17);
    const rowLean=(c.row%2?-1:1)*Math.min(1,(c.row+1)/3)*spread;
    c.x+=rowLean;
    c.cx=c.x+c.w/2;
  }
  const original=cards.map(c=>({...c}));
  // Vertical row spacing exceeds the small y jitter; only adjacent balls within
  // one row can collide. Local neighbor checks are linear, including 120 moments.
  const previousByRow=new Map();
  for (let index=0; index<cards.length; index++) {
    const c=cards[index];
    if(c.kind!=='moment' || c.isStar)continue;
    const seed=hashKey(c.id);
    const xAmp=close?(narrow?2.4:5):(narrow?3.8:7.5);
    const yAmp=close?(narrow?0:1.2):(narrow?1:3);
    const dx=(unit(seed)*2-1)*xAmp;
    const dy=((unit(seed>>>9)*2-1)*yAmp);
    let success=false;
    for(const factor of [1,.7,.35,0]) {
      c.x=original[index].x+dx*factor;
      c.y=original[index].y+dy*factor;
      c.cx=c.x+c.w/2;
      // Keep clear of the last placed and next unplaced neighbor in this row.
      const prior=previousByRow.get(c.row);
      const future=original[index+1]?.row===c.row?original[index+1]:null;
      if((!prior||!intersects(prior,c))&&(!future||!intersects(future,c))) {
        success=true; break;
      }
    }
    if(!success){
      c.x=original[index].x;c.y=original[index].y;c.cx=c.x+c.w/2;
    }
    previousByRow.set(c.row,c);
  }
  // Maintain the original drawing bounds when small offsets stay within them.
  const xs=cards.map(c=>[c.x,c.x+c.w]).flat();
  const ys=cards.map(c=>c.y+c.h);
  const visibleMinX=Math.min(...xs,0),visibleMaxX=Math.max(...xs,0);
  const minimumHalf=Math.max(Math.abs(visibleMinX),Math.abs(visibleMaxX))+25;
  const halfWidth=Math.max(base.halfWidth,minimumHalf);
  const maxY=Math.max(base.bounds.maxY,Math.max(...ys)+24);
  const bounds={minX:-halfWidth,maxX:halfWidth,minY:base.bounds.minY,maxY,
    width:halfWidth*2,height:maxY-base.bounds.minY};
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
