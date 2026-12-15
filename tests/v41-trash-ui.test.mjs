import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = path => readFileSync(new URL(`../public/v41/${path}`,import.meta.url),'utf8');

test('trash labels include pending and fallback notices in both languages, with stacked actions at 390px', () => {
 for(const language of ['en','ko']){
  const copy = read(`i18n/${language}.mjs`);
  for(const name of ['pending','deleted','undo','parentMissing','pathMomentsMissing','path','treeRestored','notRetained','restoreConflict','failed','revisionConflict','savePending']){
   assert.match(copy,new RegExp(`'trash\\.${name}': '[^']+'`));
  }
 }
 assert.match(read('shell/panels.mjs'),/displayTreeTitle\(entry\.title\)/);
 assert.match(read('shell/panels.mjs'),/aria-busy/);
 const css=read('settings-screen.css');
 assert.match(css,/@media\s*\(max-width:\s*390px\)\s*\{\s*\.trash-list li\s*\{display:grid/);
 assert.match(css,/\.trash-list button\s*\{[^}]*min-height:44px/);
});
