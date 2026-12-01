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
  const rowStep = (narrow ? diameter + 7 : diameter + 13);
  const maxColumns = narrow ? 6 : total <= 40 ? 9 : 12;
  const topY = 24;
  const rowY = topY + starSize + (narrow ? 13 : 21);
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
    const bottomY = last + (narrow ? 24 : 33);
    const maxSpread = cards.reduce((max,c)=>Math.max(max, Math.abs(c.x),Math.abs(c.x+c.w)),starSize/2);
    const halfWidth = Math.max(maxSpread+28, narrow ? 140 : 210);
    const hidden = total-cap;
    let gift = null;
    if (grouped && hidden>0) {
      const w = narrow ? 88 : 104;
      const h = narrow ? 58 : 66;
      gift = {
        id:'xmas:gift-bundle',kind:'bundle',count:hidden,size:hidden,
        x:-w/2,y:bottomY + 4,w,h,cx:0,row:rows.length,col:0
      };
    }
    const baseY = gift ? gift.y+gift.h : bottomY+42;
    const bounds={
      minX:-halfWidth,maxX:halfWidth,minY:-40,maxY:baseY+24,
      width:2*halfWidth,height:baseY+64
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
