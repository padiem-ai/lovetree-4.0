import test from 'node:test';
import assert from 'node:assert/strict';
import { dataset } from './fixtures/tree-777-data.mjs';
import { arrangeHangingOrnaments } from '../public/v41/views/tree/xmas-hanging-layout.mjs';
import { arrangeOrnaments, ornamentOverlaps } from '../public/v41/views/tree/xmas-ornament-layout.mjs';

test('#1423 phase 3: spacing, real data ids and box bounds at 10/40/120 on both sizes', () => {
  for(const count of [10,40,120])
    for(const narrow of [false,true])
      for(const star of ['first','recent']) {
        const opt={narrow,star,stageWidth:narrow?390:1440,
          stageHeight:narrow?688:784};
        const source=dataset(count);
        const layout=arrangeHangingOrnaments(source,opt);
        const label=count+'/'+(narrow?'390':'1440')+'/'+star;
        assert.equal(layout.total,count,label);
        assert.equal(layout.visible+layout.hidden,count,label);
        assert.equal(layout.cards.filter(c=>c.kind==='moment').length,layout.visible,label);
        assert.equal(layout.cards[0].id,star==='first'?source[0].id:source.at(-1).id,label);
        assert.equal(ornamentOverlaps(layout.cards),0,label);
        assert.equal(layout.drawnCollisionPairs,0,label);
        assert.ok(layout.fitScale*layout.touchSize>=44,label+' touch target');
        assert.ok(layout.cards.every(c=>
          c.x>=layout.bounds.minX-1&&c.x+c.w<=layout.bounds.maxX+1&&
          c.y>=layout.bounds.minY-1&&c.y+c.h<=layout.bounds.maxY+1),label+' bounds');
        const photos=layout.cards.filter(c=>c.kind==='moment'&&!c.isStar);
        assert.ok(photos.every(c=>['back','middle','front'].includes(c.depth)),label+' depth');
        assert.ok(photos.every(c=>c.visualDiameter<=c.w&&c.visualDiameter>0),label+' visual size');
        if(count===120) {
          assert.ok(layout.hidden>0,label+' gift');
          assert.ok(layout.fitScale*layout.diameter>=40,label+' visible diameter');
          assert.ok(layout.cards.some(c=>c.kind==='bundle'),label+' gift button');
          const expanded=arrangeHangingOrnaments(source,{...opt,expanded:true});
          assert.equal(expanded.cards.filter(c=>c.kind==='moment').length,120,label+' expanded');
          assert.equal(ornamentOverlaps(expanded.cards),0,label+' expanded overlaps');
        }
        const second=arrangeHangingOrnaments(source,opt);
        assert.deepEqual(layout.cards.map(c=>[c.id,c.x,c.y,c.visualDiameter]),
          second.cards.map(c=>[c.id,c.x,c.y,c.visualDiameter]),label+' deterministic');
        // Compare with old rigid arrangement; organic positions should depart from a uniform column grid.
        if(count===40) {
          const rigid=arrangeOrnaments(source,opt);
          assert.ok(layout.cards.some((c,i)=>Math.abs(c.x-rigid.cards[i].x)>.25),label+' stagger');
        }
      }
});
