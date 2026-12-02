import test from 'node:test';
import assert from 'node:assert/strict';
import {createHomeActions} from '../v41/home-actions.js';
import {MEMBER_LOGIN_URL,shouldLoadMemberRecords} from '../public/v41/member-entry.mjs';
import {createMemberSession} from '../public/v41/member-session.mjs';
const context={tree:{id:'tree-a',moments:[{id:'m01'},{id:'m02'}]}};
function setup(){const sent=[];return {...createHomeActions({getContext:()=>context,send:m=>sent.push(m)}),sent};}
test('gold home reports only a moment in the current 4.1 tree',()=>{
 const f=setup();assert.equal(f.select('m02'),true);assert.equal(f.select('foreign'),false);
 assert.deepEqual(f.sent,[{type:'lt41-select',id:'m02'}]);
});
test('4.0 book and workspace actions preserve the selected 4.1 moment',()=>{
 const f=setup();f.actions.openBook('orbit-example','m02');f.actions.openWorkspace('orbit-example','m01');
 assert.deepEqual(f.sent,[{type:'lt41-select',id:'m02'},{type:'lt41-navigate',view:'track59-sketchbook.html'},{type:'lt41-select',id:'m01'},{type:'lt41-navigate',view:'track58-pinboard.html'}]);
 f.actions.openBook('orbit-example','foreign');assert.equal(f.sent.length,4);
});
test('home writing modes are closed and library action uses the existing shelf',()=>{
 const f=setup();f.actions.requestMoment('new');f.actions.requestMoment('unsafe');f.actions.navigate('trees');
 assert.deepEqual(f.sent,[{type:'lt41-write',mode:'new'},{type:'lt41-navigate',view:'track32-bookshelf.html',filter:'all'}]);
 f.actions.navigate('trees','public');
 assert.deepEqual(f.sent.at(-1),{type:'lt41-navigate',view:'track32-bookshelf.html',filter:'public'});
});
test('login returns to a path accepted by shared auth and reloads a shared account',()=>{
 assert.equal(new URL(MEMBER_LOGIN_URL,'https://lovetree-4-0.pages.dev').searchParams.get('next'),'/v41/');
 assert.equal(shouldLoadMemberRecords('','a=2; __Host-lovetree-shared=1; b=3'),true);
 assert.equal(shouldLoadMemberRecords('?account=1',''),true);
 assert.equal(shouldLoadMemberRecords('','fake__Host-lovetree-shared=1'),false);
 assert.equal(shouldLoadMemberRecords('','__Host-lovetree-shared=10'),false);
 assert.equal(shouldLoadMemberRecords('',''),false);
});
test('non-secret shared marker never grants member ownership without a verified read',async()=>{
 const session=createMemberSession({api:{get:async()=>({ok:false,status:401}),put:()=>assert.fail('must not write')}});
 if(shouldLoadMemberRecords('','__Host-lovetree-shared=1'))await session.start();
 assert.equal(session.snapshot().owned,false);assert.equal(session.snapshot().writable,false);
});

import {readFile} from 'node:fs/promises';
import {exampleTree} from '../public/v41/example.mjs';
test('4.0 gold cards and the four 4.1 views refer to the same moments and edges',async()=>{
 const samples=JSON.parse(await readFile(new URL('../src/views/orbit-samples.json',import.meta.url),'utf8'));
 assert.deepEqual(samples.map(m=>[m.id,m.title]),exampleTree.moments.map(m=>[m.id,m.title]));
 const links=samples.flatMap(m=>[m.next,m.branch].filter(Boolean).map(to=>`${m.id}/${to}`)).sort();
 assert.deepEqual(links,exampleTree.edges.map(e=>`${e.from}/${e.to}`).sort());
});

test('home account and discovery buttons delegate to the existing shell actions',()=>{const f=setup();f.actions.account();f.actions.community();f.actions.community('moments');assert.deepEqual(f.sent,[{type:'lt41-account'},{type:'lt41-community',tab:'trees'},{type:'lt41-community',tab:'moments'}]);});

import {homePresentation} from '../v41/home-presentation.js';
test('member homes with zero, one, or many records keep the same read-only original gallery',()=>{
 for(const count of [0,1,40]){
  const c={source:'server',tree:{id:'member-tree',moments:Array.from({length:count},(_,i)=>({id:'m'+i}))},momentId:count?'m0':null};
  const before=JSON.stringify(c),p=homePresentation(c);
  assert.deepEqual(p.trees,[]);assert.equal(p.context.readOnly,true);assert.equal(p.context.treeId,null);
  assert.equal(p.accountLabel,'내 계정');assert.equal(JSON.stringify(c),before);
 }
});
test('gallery clicks never select a member moment, even when IDs overlap; navigate keeps member selection',()=>{
 const c={source:'server',...context,momentId:'m02'},sent=[];
 const f=createHomeActions({getContext:()=>c,send:m=>sent.push(m),gallery:true});
 assert.equal(f.select('m01'),false);f.actions.openBook('orbit-example','m01');f.actions.navigate('trees');
 assert.deepEqual(sent,[{type:'lt41-example',view:'track59-sketchbook.html',momentId:'m01'},{type:'lt41-navigate',view:'track32-bookshelf.html',filter:'all'}]);
 assert.equal(c.momentId,'m02');
});

test('member gallery board action opens the matching example, leaving member selection untouched',()=>{
 const c={source:'server',...context,momentId:'m02'},sent=[];
 const f=createHomeActions({getContext:()=>c,send:m=>sent.push(m),gallery:true});
 f.actions.openWorkspace('orbit-example','m01');
 assert.deepEqual(sent,[{type:'lt41-example',view:'track58-pinboard.html',momentId:'m01'}]);
 assert.equal(c.momentId,'m02');
});


// #1783: 빌드 결과를 표준 HTML 파서로 읽어 문서 헤드의 아이콘 링크를 확인한다.
// 소스 코드 문자열 검색이 아니라 빌드된 문서 구조와 실제 정적 HTTP 응답을 검증한다.
test('#1783 빌드 HTML 전체의 파비콘 경로와 루트 HTTP 200', {timeout:45000}, async t => {
  const {execFileSync} = await import('node:child_process');
  const {readdir,stat} = await import('node:fs/promises');
  const {existsSync,createReadStream} = await import('node:fs');
  const {createServer} = await import('node:http');
  const path = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const {listenOnSafePort} = await import('./helpers/safe-port.mjs');
  const root = path.resolve(fileURLToPath(new URL('../dist/',import.meta.url)));
  if(!existsSync(path.join(root,'v41','index.html'))) {
    // ci.yml의 '빌드 입구 시험' 단계(빌드 뒤)는 LT_BUILD_ENTRY_REQUIRE=1 — 건너뛰면 실패다(#1923의 25번).
    if(process.env.LT_BUILD_ENTRY_REQUIRE==='1') assert.fail('빌드 결과(dist/v41/index.html)가 없다 — 이 단계는 npm run build 뒤에 돌아야 한다');
    t.skip('빌드 결과가 없습니다. npm run build 뒤 실행합니다.'); return;
  }
  const htmlFiles=[];
  const walk=async (dir,prefix='')=>{
    for(const item of await readdir(dir,{withFileTypes:true})) {
      const name=prefix?prefix+'/'+item.name:item.name;
      if(item.isDirectory()) await walk(path.join(dir,item.name),name);
      else if(item.isFile() && item.name.endsWith('.html')) htmlFiles.push(name);
    }
  };
  await walk(root);
  htmlFiles.sort();
  for(const name of ['index.html','admin.html','404.html','v41/index.html','v41/home.html']) {
    assert.ok(htmlFiles.includes(name),'빌드 입구 누락: '+name);
  }
  assert.ok(htmlFiles.length>=12,'빌드 HTML 입구 누락');
  const parser=[
    'import json,sys',
    'from pathlib import Path',
    'from html.parser import HTMLParser',
    'class P(HTMLParser):',
    ' def __init__(self):',
    '  super().__init__(); self.in_head=False; self.icons=[]',
    ' def handle_starttag(self,tag,attrs):',
    '  if tag=="head": self.in_head=True',
    '  if tag=="link":',
    '   d=dict(attrs)',
    '   if "icon" in (d.get("rel") or "").split(): self.icons.append({"href":d.get("href"),"type":d.get("type"),"inHead":self.in_head})',
    ' def handle_endtag(self,tag):',
    '  if tag=="head": self.in_head=False',
    'root=Path(sys.argv[1])',
    'out={}',
    'for p in sorted(root.rglob("*.html")):',
    ' doc=P();doc.feed(p.read_text(encoding="utf-8"));out[p.relative_to(root).as_posix()]=doc.icons',
    'print(json.dumps(out,ensure_ascii=False))'
  ].join('\n');
  // 실행기에 따라 python 이름이 다르다(윈도·일부 리눅스는 python, 일부 리눅스는 python3) — 되는 것을 쓴다.
  let scannedText,lastError;
  for(const command of ['python','python3']) {
    try { scannedText=execFileSync(command,['-I','-c',parser,root],{encoding:'utf8',timeout:20000}); break; }
    catch(error) { lastError=error; }
  }
  if(scannedText===undefined) throw lastError;
  const scanned=JSON.parse(scannedText);
  assert.deepEqual(Object.keys(scanned).sort(),htmlFiles,'빌드 HTML 전부 파싱');
  for(const [filename,links] of Object.entries(scanned)) {
    assert.deepEqual(links,[{href:'/favicon.ico',type:'image/x-icon',inHead:true}],
      filename+'의 <head> 아이콘 링크가 한 벌인지 확인');
    assert.equal(new URL(links[0].href,'https://example.test/v41/views/').pathname,'/favicon.ico');
  }
  const server=createServer(async(req,res)=>{
    try {
      const pathname=decodeURIComponent(new URL(req.url||'/','http://127.0.0.1').pathname);
      const file=path.resolve(root,pathname.replace(/^\/+/, '') || 'index.html');
      if(file!==root && !file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
      const info=await stat(file);
      if(!info.isFile()){res.writeHead(404).end();return;}
      res.writeHead(200,{'content-type':file.endsWith('.ico')?'image/x-icon':'text/html; charset=utf-8','content-length':info.size});
      createReadStream(file).pipe(res);
    }catch{res.writeHead(404).end();}
  });
  try {
    await listenOnSafePort(server,'127.0.0.1');
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/favicon.ico');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'image/x-icon');
    const bytes=new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.length>=100,'빈 아이콘 파일 금지');
    assert.deepEqual(Array.from(bytes.slice(0,4)),[0,0,1,0],'실제 ICO 형식');
  }finally {
    await new Promise(resolve=>server.close(resolve));
  }
  console.log('#1783 빌드 HTML '+htmlFiles.length+'개 공통 아이콘과 /favicon.ico HTTP 200 확인');
});
