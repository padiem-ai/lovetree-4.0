import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
const root=new URL('../public/v51/music12/',import.meta.url);
const read=async f=>JSON.parse(await readFile(new URL(f,root),'utf8'));
const fileFor=(k,f)=>String(f).includes('/')?k+'/bundle-'+f.split('/')[0]+'.json':k+'/'+f+'.json';
const rowsFor=async(k,f)=>{const x=await read(fileFor(k,f));return String(f).includes('/')?x[f.split('/')[1]]:x};
const valid=id=>/^[\w-]{11}$/.test(id);
test('#3376 음악 자료의 번호와 날짜, 목록의 수, 실제 있는 순위를 전부 확인한다',async()=>{
 let stageN=0,camN=0,showN=0,unknown=0;
 const ids=new Set(['YA1IK2HzmGw','Wzvdczfh7sk','KxTi3QrQ3vM']);
 for(const kind of ['stage','cam','show']){
  const list=await read(kind+'.json'),rows=kind==='cam'?list.flatMap(x=>x[1]):list;
  assert.equal(rows.length,{stage:2445,cam:2291,show:105}[kind]);
  const actual=await readdir(new URL(kind+'/',root));assert.deepEqual(actual.sort(),[...new Set(rows.map(x=>fileFor(kind,x[6]).split('/')[1]))].sort());
  const names=new Set(),files=new Set();
  for(const [name,n,first,last,cover,latest,file,...rest] of rows){
   assert.ok(name&&n>0&&!files.has(file));files.add(file);if(kind!=='cam'){assert.ok(!names.has(name));names.add(name)}
   assert.deepEqual(rest,[]);assert.ok(valid(cover));assert.match(String(file),/^(?:\d+\/)?\d+(?:-\d+)?$/);assert.ok(last!=='2027');
   const l=await rowsFor(kind,file),seen=new Set();assert.equal(l.length,n);assert.equal(l[0][0],cover);
   for(const [v,title,date,...other] of l){assert.ok(valid(v)&&!seen.has(v));seen.add(v);assert.equal(typeof title,'string');assert.deepEqual(other,[]);assert.ok(!date||date==='?'||/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(date));
    if(date==='?'){assert.ok(ids.has(v));unknown++;assert.equal(l.at(-1)[0],v)}
   }
   if(kind==='stage')stageN+=n;else if(kind==='cam')camN+=n;else showN+=n;
  }
 }
 assert.deepEqual([stageN,camN,showN,unknown],[72344,57024,72883,3]);
 const ys=await read('year.json'),ms=await read('month.json'),us=await read('us.json'),stars=await read('star.json');
 assert.deepEqual([Object.keys(ys).length,Object.keys(ms).length,Object.keys(us).length,stars.length],[46,46,68,1066]);
 let months=0,monthRows=0,yearRows=0,usRows=0,starRows=0,short=0;
 for(const y of Object.keys(ys)){const l=await read('year/'+y+'.json');assert.equal(l.length,ys[y].length);for(const x of l){assert.equal(x.length,6);assert.ok(valid(x[0])&&x[3]>0)}yearRows+=l.length}
 for(const y of Object.keys(ms)){const l=await read('month/'+y+'.json');assert.equal(l.length,ms[y].length);months+=new Set(l.map(x=>x[0])).size;for(const x of l){assert.equal(x.length,5);assert.ok(valid(x[1]))}monthRows+=l.length}
 for(const [y,[n,sample]] of Object.entries(us)){const l=await read('us/'+y+'.json');assert.equal(l.length,n);assert.ok(n<=100);if(n<100)short++;assert.equal(sample.length,20);for(const x of l){assert.equal(x.length,6);assert.ok(valid(x[1]))}usRows+=n}
 for(const [name,n,file] of stars){const l=await rowsFor('star',file);assert.equal(l.length,n);for(const x of l)assert.ok(valid(x[2]));starRows+=n}
 assert.deepEqual([yearRows,months,monthRows,usRows,short,starRows],[648,528,617,6317,67,4937])
});
test('#3376 음악 목록은 그 갈래와 선택한 자료만 읽고 실제 영상은 받지 않는다',async()=>{
 const old=globalThis.fetch,requests=[];
 globalThis.fetch=async path=>{assert.match(path,/^\/v51\/music12\//);const file=path.replace('/v51/music12/','');requests.push(file);try{return {ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:()=>read(file)}}catch{return {ok:false,status:404}}};
 try{
  const m=await import('../public/v51/music12-data.js?audit');
  const stage=await m.catalog('stage');assert.deepEqual(requests,['stage.json']);
  const first=stage[0],t=await m.music('stage:'+first[0]);assert.deepEqual(requests,['stage.json',fileFor('stage',first[6])]);assert.equal(t.moments.length,first[1]);assert.equal(t.key,'');assert.equal(t.workKey,'stage:'+first[0]);
  const cam=await m.catalog('cam'),member=cam[0][1][0],c=await m.music('cam:'+cam[0][0]+'/'+member[0]);assert.equal(c.moments.length,member[1]);assert.deepEqual(requests.slice(-2),['cam.json',fileFor('cam',member[6])]);
  const show=await m.catalog('show'),b=await m.music('show:'+show[0][0]);assert.equal(b.moments.length,show[0][1]);assert.deepEqual(requests.slice(-2),['show.json',fileFor('show',show[0][6])]);
  const years=await m.catalog('year'),yr=Object.keys(years)[0],y=await m.music('year:'+yr);assert.equal(y.moments.length,years[yr].length);assert.deepEqual(requests.slice(-2),['year.json','year/'+yr+'.json']);
  const months=await m.catalog('month'),my=Object.keys(months)[0],mo=await m.music('month:'+my);assert.equal(mo.moments.length,new Set(months[my].map(x=>x[1])).size);assert.deepEqual(requests.slice(-2),['month.json','month/'+my+'.json']);
  const us=await m.catalog('us'),uy=Object.keys(us)[0],u=await m.music('us:'+uy);assert.equal(u.moments.length,us[uy][0]);assert.deepEqual(requests.slice(-2),['us.json','us/'+uy+'.json']);
  const top=await m.music('top:us:'+uy);assert.equal(top.moments.length,u.moments.filter(x=>parseInt(x.note)<=10).length);assert.ok(top.moments.every(x=>x.end-x.start===30));
  const star=(await m.catalog('star'))[0],st=await m.music('star:'+star[0]);assert.equal(st.moments.length,star[1]);assert.deepEqual(requests.slice(-2),['star.json',fileFor('star',star[2])]);
  const sin=(await m.catalog('singer'))[0],a=await m.music('singer:'+sin[0]);assert.ok(a.moments.length>1);assert.ok(requests.includes(fileFor('singer',sin[2])));
  assert.equal(await m.music('stage:no-such-artist'),null);
 }finally{globalThis.fetch=old}
});
