import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const base=new URL('../public/v41/',import.meta.url);
const html=readFileSync(new URL('index.html',base),'utf8');
const settings=readFileSync(new URL('shell/settings.mjs',base),'utf8');
const treeMenu=readFileSync(new URL('shell/tree-menu.mjs',base),'utf8');

test('#1674 트리 관리 공개 선택 바로 아래에 공유 링크 입구가 있다',()=>{
 const panel=html.match(/<dialog id="tree-manager"[\s\S]*?<\/dialog>/)?.[0]||'';
 assert.match(panel,/<fieldset class="tree-visibility">[\s\S]*?<\/fieldset>\s*<div class="settings-choice tree-share-entry"><button id="tree-manager-share-link" type="button">공유 링크<\/button>/);
});
test('#1674 관리 창의 미저장 보호를 통과한 경우에만 기존 공유 창 입구를 연다',()=>{
 assert.match(settings,/treeManagerShare\.onclick=[\s\S]*?shellDialogs\.requestClose\('tree-manager'\)[\s\S]*?\$\('share-menu'\)\?\.click\(\)/);
 assert.match(treeMenu,/data-tree-action="share">이 트리 공유<\/button>/);
});
