import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
const root=new URL('../public/v51/halls/',import.meta.url);
const read=async path=>JSON.parse(await readFile(new URL(path,root)));
test('#3376 작품 목록의 모든 카드에는 그 작품 영상 파일만 있고 번호는 겹치지 않는다',async()=>{
 const keys=new Set();
 for(const [kind,count] of [['tv',457],['film',717],['ai',129],['bl',558]]){
  const catalog=await read(kind+'.json');assert.equal(catalog.length,count);
  const files=await readdir(new URL(kind+'/',root));assert.equal(files.length,count);
  for(const w of catalog){
   assert.equal(w.length,10);assert.ok(w[0].startsWith(kind+'-')&&!keys.has(w[0]));keys.add(w[0]);
   assert.equal(w[3].includes('BL'),kind==='bl');assert.match(w[4],/^[\w-]{11}$/);
   const [name,moments]=await read(kind+'/'+w[0]+'.json');
   assert.equal(name,w[1]);assert.equal(moments.length,w[5]);assert.deepEqual(moments[0],w[9]);
   assert.ok(moments.length>0&&moments.length<=60);const ids=new Set();
   for(const [id,title,note,hit,...other] of moments){assert.match(id,/^[\w-]{11}$/);assert.ok(!ids.has(id));ids.add(id);assert.equal(typeof title,'string');assert.equal(typeof note,'string');assert.ok(Number.isFinite(hit)&&hit>=0);assert.deepEqual(other,[])}
  }
 }
 assert.equal(keys.size,1861)
});
