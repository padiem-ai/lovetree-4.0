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
  assert.ok(preview.includes("['first', '첫 순간 맨 위']"));
  assert.equal(xmasPreviewAllowed('localhost','?ltxmas=1&xmasStyle=b'),true);
  assert.equal(xmasPreviewAllowed('lovetree-4-0.pages.dev','?ltxmas=1'),false);
});
test('#1423 chosen A: scenic layers are CSS-scoped to Christmas and use separate responsive SVGs',()=>{
  const css=asset('xmas-ornament.css');
  const sceneWide=asset('xmas-room-wide.svg');
  const scenePhone=asset('xmas-room-phone.svg');
  assert.match(css,/html\[data-lt-tree-shape="xmas"\] \.ts-stage/);
  assert.match(css,/xmas-room-wide\.svg/);
  assert.match(css,/xmas-room-phone\.svg/);
  for(const scene of [sceneWide,scenePhone]){
    assert.ok(scene.includes('<svg xmlns="http://www.w3.org/2000/svg"'));
    assert.match(scene,/<\/svg>\s*$/);
    assert.doesNotMatch(scene,/<script|<foreignObject|href="https?:/);
  }
  const view=asset('xmas-ornament-view.mjs');
  assert.match(view,/COZY_BAUBLE_COLORS/);
  assert.match(css,/--lt-xmas-ball-color/);
});
test('#1423 chosen A: 120 moments keep 60+60 desktop and 45+75 phone at real stage heights',()=>{
  const moments=dataset(120);
  for(const [narrow,stageWidth,stageHeight,visible,hidden] of [
    [false,1440,731,60,60],
    [true,390,627,45,75],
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
  const phone40=arrangeHangingOrnaments(dataset(40),{narrow:true,stageWidth:390,stageHeight:627});
  assert.ok(phone40.fitScale*phone40.touchSize>=44,'40 phone ornaments remain tappable');
});
