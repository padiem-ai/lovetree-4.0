// #1423: 바탕 그림에서 잰 나무 윤곽을 공 자리의 판정 기준으로 삼는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { dataset } from './fixtures/tree-777-data.mjs';
import { arrangeHangingOrnaments, ornamentOverlaps } from '../public/v41/views/tree/xmas-ornament-layout.mjs';
import { xmasTreeOutline, xmasOutlineHalfAt, xmasPlateGeometry, xmasStarPhotoPolygon }
  from '../public/v41/views/tree/xmas-outline.mjs';
import { XMAS_PLATES } from '../public/v41/views/tree/xmas-plates.mjs';

// 1440×900·390×844·360×800 화면에서 잰 실제 무대 크기.
const STAGES = [[1440, 796], [390, 684], [360, 640]];

test('#1423 바탕 그림 자료: 그림 네 장이 있고 400KB 이하이며 윤곽·별·선물 자리가 그림 안에 있다', () => {
  for (const [kind, plate] of Object.entries(XMAS_PLATES)) {
    assert.deepEqual(Object.keys(plate.files).sort(), ['garden', 'night'], kind);
    for (const [theme, file] of Object.entries(plate.files)) {
      assert.ok(file.startsWith('/v41/views/tree/xmas-plate-' + kind + '-' + theme), kind + ' ' + theme);
      const bytes = statSync(new URL('../public' + file, import.meta.url)).size;
      assert.ok(bytes > 20000 && bytes <= 400 * 1024, file + ' ' + bytes);
      assert.match(plate.colors[theme], /^#[0-9a-f]{6}$/, file + ' 바탕색');
    }
    assert.ok(plate.outline.length >= 12, kind + ' 윤곽 점');
    for (let i = 0; i < plate.outline.length; i++) {
      const [y, half] = plate.outline[i];
      assert.ok(y > 0 && y < plate.height, kind + ' 윤곽 세로');
      assert.ok(half > 0 && plate.axis - half >= 0 && plate.axis + half <= plate.width, kind + ' 윤곽 가로');
      if (i) assert.ok(y > plate.outline[i - 1][0], kind + ' 윤곽은 위에서 아래로');
    }
    // 삼각형 나무: 아래가 꼭대기보다 넉넉히 넓다.
    assert.ok(plate.outline.at(-3)[1] > plate.outline[1][1] * 2.5, kind + ' 삼각형 윤곽');
    const s = plate.star, g = plate.gift;
    assert.ok(s.cy - s.r >= 0 && s.cx === plate.axis, kind + ' 별 자리');
    assert.ok(s.cy + s.r < plate.outline[2][0] + s.r, kind + ' 별은 나무 꼭대기에');
    assert.ok(g.x >= 0 && g.x + g.w <= plate.width && g.y + g.h <= plate.height, kind + ' 선물 자리');
    assert.ok(g.y > plate.outline.at(-1)[0], kind + ' 선물은 나무 아래에');
    assert.ok(plate.bulbs.length >= 20, kind + ' 전구 자리');
    // 리본 꼬리 끝은 매듭보다 아래, 나무 위쪽 삼분의 일 안에 있다.
    assert.ok(plate.bowTail > plate.bow && plate.bowTail < plate.outline[0][0] + (plate.outline.at(-1)[0] - plate.outline[0][0]) / 3, kind + ' 리본 꼬리 끝');
    assert.match(xmasStarPhotoPolygon(kind === 'phone'), /^polygon\((?:[\d.]+% [\d.]+%,?){10}\)$/);
  }
});

test('#1423 실제 나무 윤곽: 공 중심 전부 안쪽·돌출 최대 지름의 사분의 일',()=>{
  let checked=0;
  for(const count of [10,40,120])
    for(const [width,height] of STAGES)
      for(const star of ['first','recent']){
        const narrow=width<700;
        const layout=arrangeHangingOrnaments(dataset(count),{
          narrow,stageWidth:width,stageHeight:height,star
        });
        const outline=xmasTreeOutline(layout);
        const geometry=xmasPlateGeometry(narrow,layout.plate.scale);
        const label=count+'/'+width+'/'+star;
        assert.equal(layout.plate.kind,narrow?'phone':'wide',label+' 화면에 맞는 그림');
        assert.deepEqual(outline.anchors,geometry.outline,label+' 그림에서 잰 윤곽');
        assert.equal(ornamentOverlaps(layout.cards),0,label+' non-overlapping buttons');
        const starCard=layout.cards[0];
        assert.ok(starCard.isStar&&Math.abs(starCard.cx)<1e-9,label+' 별은 나무 가운데 위');
        assert.ok(Math.abs(starCard.y-geometry.star.top)<1e-9,label+' 별은 그림 속 별 자리');
        for(const card of layout.cards.filter(c=>c.kind==='moment'&&!c.isStar)){
          const diameter=card.visualDiameter;
          const cy=card.y+card.h/2;
          const edge=xmasOutlineHalfAt(outline,cy);
          const offset=Math.abs(card.cx);
          const protrusion=Math.max(0,offset+diameter/2-edge);
          assert.ok(offset<=edge+1e-7,label+' center '+card.id+' '+offset+' / '+edge);
          assert.ok(protrusion<=diameter/4+1e-7,
            label+' quarter-diameter '+card.id+' '+protrusion+' / '+diameter/4);
          // 위아래로도 나무 안: 중심은 윤곽 안, 아래로 나가는 폭도 지름의 사분의 일까지.
          assert.ok(cy>=outline.tip&&cy+diameter/2-outline.bottomY<=diameter/4+1e-7,label+' 아래 돌출 '+card.id);
          // 공(누름 상자 포함)은 리본 꼬리 끝보다 아래에 있다.
          assert.ok(card.y>=XMAS_PLATES[layout.plate.kind].bowTail*geometry.unit-1e-7,label+' 별 아래 리본과 꼬리를 덮지 않는다 '+card.id);
          checked++;
        }
        assert.ok(layout.fitScale*layout.touchSize>=44,label+' 44px target');
        assert.ok(layout.cards.every(c=>c.w*layout.fitScale>=44&&c.h*layout.fitScale>=44),label+' 모든 누름 상자 44px');
        if(count<=40){
          assert.equal(layout.hidden,0,label+' 모두 보인다');
          assert.equal(layout.gift,null,label+' 선물 단추 없음');
        }else{
          if(width>=390)assert.equal(layout.hidden,narrow?75:60,label+' gift semantics');
          else assert.ok(layout.hidden>0,label+' 360px layout keeps a working bundle');
          // 선물 묶음 단추는 그림 속 선물 상자 자리에 놓인다.
          const g=geometry.gift;
          assert.deepEqual([layout.gift.x,layout.gift.y,layout.gift.w,layout.gift.h],[g.x,g.y,g.w,g.h],label+' 선물 자리');
          const open=arrangeHangingOrnaments(dataset(count),{narrow,stageWidth:width,stageHeight:height,star,expanded:true});
          const wide=xmasTreeOutline(open);
          assert.equal(open.hidden,0,label+' 펼치면 모두');
          assert.equal(ornamentOverlaps(open.cards),0,label+' 펼친 뒤 겹침');
          for(const card of open.cards.filter(c=>c.kind==='moment'&&!c.isStar)){
            const edge=xmasOutlineHalfAt(wide,card.y+card.h/2);
            assert.ok(Math.abs(card.cx)<=edge+1e-7,label+' 펼친 뒤 중심');
            assert.ok(Math.abs(card.cx)+card.visualDiameter/2-edge<=card.visualDiameter/4+1e-7,label+' 펼친 뒤 돌출');
          }
        }
      }
  assert.ok(checked>300,'covers all counts and both screen classes');
});
