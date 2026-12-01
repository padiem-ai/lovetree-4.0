// #1423: 실제 그리는 나무 윤곽을 공 자리의 판정 기준으로 삼는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataset } from './fixtures/tree-777-data.mjs';
import { arrangeHangingOrnaments, ornamentOverlaps } from '../public/v41/views/tree/xmas-ornament-layout.mjs';
import { xmasTreeOutline, xmasOutlineHalfAt, xmasOutlinePath, xmasLightString }
  from '../public/v41/views/tree/xmas-outline.mjs';

const bezier=(a,b,c,d,t)=>{
  const s=1-t;
  return s*s*s*a+3*s*s*t*b+3*s*t*t*c+t*t*t*d;
};

test('#1423 실제 나무 윤곽: 공 중심 전부 안쪽·돌출 최대 지름의 사분의 일',()=>{
  let checked=0;
  for(const count of [10,40,120])
    for(const [width,height] of [[1440,796],[390,684],[360,684]])
      for(const star of ['first','recent']){
        const narrow=width<700;
        const layout=arrangeHangingOrnaments(dataset(count),{
          narrow,stageWidth:width,stageHeight:height,star
        });
        const outline=xmasTreeOutline(layout);
        const label=count+'/'+width+'/'+star;
        const path=xmasOutlinePath(outline);
        assert.ok(path.startsWith('M0 '),label+' visible silhouette');
        assert.ok(path.includes(' C'),label+' curved fir sides');
        assert.ok(!path.includes('NaN'),label+' finite silhouette');
        assert.equal(ornamentOverlaps(layout.cards),0,label+' non-overlapping buttons');
        for(const card of layout.cards.filter(c=>c.kind==='moment'&&!c.isStar)){
          const diameter=card.visualDiameter;
          const edge=xmasOutlineHalfAt(outline,card.y+card.h/2);
          const offset=Math.abs(card.cx);
          const protrusion=Math.max(0,offset+diameter/2-edge);
          assert.ok(offset<=edge+1e-7,label+' center '+card.id+' '+offset+' / '+edge);
          assert.ok(protrusion<=diameter/4+1e-7,
            label+' quarter-diameter '+card.id+' '+protrusion+' / '+diameter/4);
          checked++;
        }
        const light=xmasLightString(outline,count>=100);
        assert.equal((light.d.match(/M/g)||[]).length,1,label+' one continuous string');
        assert.equal((light.d.match(/C/g)||[]).length,light.segments.length,label+' soft cubic turns');
        for(const segment of light.segments)
          for(let step=0;step<=24;step++){
            const t=step/24;
            const x=bezier(segment.a.x,segment.c1.x,segment.c2.x,segment.b.x,t);
            const y=bezier(segment.a.y,segment.c1.y,segment.c2.y,segment.b.y,t);
            assert.ok(Math.abs(x)+5<=xmasOutlineHalfAt(outline,y),
              label+' wire within fir '+x+' at '+y);
          }
        for(const bulb of light.lamps){
          assert.ok(Math.abs(bulb.x)+bulb.r+2<=xmasOutlineHalfAt(outline,bulb.y),
            label+' bulb inside fir');
        }
        assert.ok(layout.fitScale*layout.touchSize>=44,label+' 44px target');
        if(count===120) {
          if(width>=390)assert.equal(layout.hidden,narrow?75:60,label+' gift semantics');
          else assert.ok(layout.hidden>0,label+' 360px layout keeps a working bundle');
        }
      }
  assert.ok(checked>300,'covers all counts and both screen classes');
});
