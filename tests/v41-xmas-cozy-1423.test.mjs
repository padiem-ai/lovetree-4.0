import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { xmasPreviewAllowed } from '../public/v41/views/tree/xmas-preview-gate.mjs';
import { arrangeHangingOrnaments, ornamentOverlaps } from '../public/v41/views/tree/xmas-ornament-layout.mjs';
import { dataset } from './fixtures/tree-777-data.mjs';
const asset = name => readFileSync(new URL('../public/v41/views/tree/'+name, import.meta.url),'utf8');

test('#1423 chosen A: Christmas preview has shape and star choices, never a B/C style selector',()=>{
  const preview=asset('xmas-preview.mjs');
  const css=asset('xmas-ornament.css');
  assert.match(preview,/group\.append\(shapeLabel, shape, starLabel, star\)/);
  assert.doesNotMatch(preview,/xmasStyle|ltXmasStyle|data-lt-xmas-style|포근한 숲|우아한 금빛|반짝이는 밤/);
  assert.doesNotMatch(css,/data-lt-xmas-style|ltXmasStyle|premium and stronger winter-sky/);
  assert.ok(preview.includes("['first', t('tree.xmasStarFirst')]"));
  assert.equal(xmasPreviewAllowed('localhost','?ltxmas=1&xmasStyle=b'),true);
  assert.equal(xmasPreviewAllowed('lovetree-4-0.pages.dev','?ltxmas=1'),false);
});
test('#1423 바탕 그림 방식: 직접 그린 그림 한 장 위에 공만 얹고, SVG 나무와 밤하늘은 쓰지 않는다',()=>{
  const css=asset('xmas-ornament.css');
  const view=asset('xmas-ornament-view.mjs');
  const preview=asset('xmas-preview.mjs');
  assert.match(css,/html\[data-lt-tree-shape="xmas"\] #stage\.ts-stage/);
  // 그림이 오기 전 바탕색은 그림의 주된 색이고, 그림은 누름과 초점을 막지 않는다.
  assert.match(css,/background-color:var\(--lt-xmas-plate-color/);
  assert.match(css,/\.lt-xmas-plate\{[^}]*pointer-events:none/);
  assert.match(css,/\.lt-xmas-plate \*\{pointer-events:none\}/);
  // 남는 곳을 메우는 흐린 층도 누름을 받지 않고, 이미 받은 그림으로 만든다(새로 받지 않는다).
  assert.match(css,/\.lt-xmas-backdrop\{[^}]*pointer-events:none/);
  assert.match(view,/createImageBitmap\(img,\{resizeWidth:w,resizeHeight:h/);
  // 그림은 공이 처음 그려진 뒤에만 화면에 넣는다.
  assert.match(view,/const loaded=\(\)=>afterFirstPaint\(/);
  assert.match(view,/for\(const task of local\.afterPaint\.splice\(0\)\)task\(\)/);
  assert.match(view,/stage\.style\.setProperty\('--lt-xmas-plate-color',p\.colors\[theme\]\)/);
  assert.match(view,/img\.decoding='async'/);
  // 화면 크기와 테마에 맞는 한 장만 고른다.
  assert.match(view,/const p=model\.plate,theme=themeName\(\),src=p\.files\[theme\]/);
  assert.match(preview,/warmXmasPlate\(\)/);
  // 걷어낸 것: 코드로 그리던 나무·밤하늘·눈 층.
  assert.doesNotMatch(view,/treeArt|snowLayer|xmasLightString|xmasOutlinePath|lt-xmas-v2-canopy|lt-xmas-v3-frost/);
  assert.doesNotMatch(css,/lt-xmas-v2-|lt-xmas-v3-|lt-xmas-v4-|--lt-xmas-sky|radial-gradient\(ellipse/);
  assert.match(view,/COZY_BAUBLE_COLORS/);
  // The native tree's selected-card refresh must never receive missing thumbnail data.
  assert.match(view,/card\.moment=\{\.\.\.card\.moment,thumbs,thumb:thumbs\[0\]\|\|''\}/);
  assert.match(view,/Array\.isArray\(m\.thumbs\)/);
  assert.match(css,/--lt-xmas-ball-color/);
  // 움직임 줄이기에서 흔들림과 깜빡임을 멈춘다.
  const reduced=css.slice(css.lastIndexOf('@media(prefers-reduced-motion:reduce)'));
  assert.match(reduced,/\.lt-xmas-twinkle,/);
  assert.match(reduced,/\.lt-xmas-star-halo,/);
  assert.match(reduced,/\.lt-xmas-ball-shell\{\s*animation:none/);
});
test('#1423 chosen A: 120 moments keep 60+60 desktop and 45+75 phone at real stage heights',()=>{
  const moments=dataset(120);
  for(const [narrow,stageWidth,stageHeight,visible,hidden] of [
    [false,1440,731,60,60],
    [true,390,684,45,75],
    [true,390,688,45,75]
  ]){
    for(const star of ['first','recent']){
      const model=arrangeHangingOrnaments(moments,{narrow,stageWidth,stageHeight,star});
      const label=stageWidth+'/'+stageHeight+'/'+star;
      assert.equal(model.visible,visible,label);
      assert.equal(model.hidden,hidden,label);
      assert.equal(model.cards[0].id,star==='first'?moments[0].id:moments.at(-1).id,label);
      assert.equal(ornamentOverlaps(model.cards),0,label);
      assert.ok(model.fitScale*model.touchSize>=44,label+' tap target');
      assert.ok(model.fitScale*model.diameter>=40,label+' ball visible');
    }
  }
  // 390×844·360×800 화면의 실제 무대 크기에서 40개가 모두 보이고 눌린다.
  for(const [stageWidth,stageHeight] of [[390,684],[360,640]]){
    const phone40=arrangeHangingOrnaments(dataset(40),{narrow:true,stageWidth,stageHeight});
    assert.equal(phone40.hidden,0,stageWidth+' 40 phone ornaments all visible');
    assert.ok(phone40.fitScale*phone40.touchSize>=44,stageWidth+' 40 phone ornaments remain tappable');
  }
});
