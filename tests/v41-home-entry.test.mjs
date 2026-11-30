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


// #1783: 소스 문자열이 아닌 빌드된 문서를 브라우저 DOM으로 파싱해
// 모든 HTML 입구의 동일 파비콘 연결과 실제 정적 HTTP 응답을 확인한다.
test('#1783 빌드 HTML 입구의 공통 파비콘과 루트 HTTP 200', {timeout:90000}, async (t) => {
  const {readdir, stat} = await import('node:fs/promises');
  const {existsSync, createReadStream} = await import('node:fs');
  const {createServer} = await import('node:http');
  const path = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const {listenOnSafePort} = await import('./helpers/safe-port.mjs');
  const root = path.resolve(fileURLToPath(new URL('../dist/',import.meta.url)));
  const requireBuilt = process.env.LT_FAVICON_REQUIRE === '1';
  if(!existsSync(path.join(root,'v41','index.html'))) {
    if(requireBuilt) assert.fail('파비콘 확인 전에 npm run build가 필요합니다.');
    t.skip('빌드 산출물이 없어 HTML 입구 검사를 건너뜁니다.'); return;
  }
  let chromium;
  try {({chromium}=await import('playwright'));}catch{}
  const executable=typeof chromium?.executablePath==='function' ? chromium.executablePath() : '';
  if(!executable || !existsSync(executable)) {
    if(requireBuilt) assert.fail('실제 Chromium이 없어 파비콘 동작 검사를 실행할 수 없습니다.');
    t.skip('브라우저 없는 단위 시험 환경입니다.'); return;
  }
  const allHtml = [];
  const visit = async (dir, prefix='') => {
    for (const item of await readdir(dir,{withFileTypes:true})) {
      const name = prefix ? prefix+'/'+item.name : item.name;
      if(item.isDirectory()) await visit(path.join(dir,item.name),name);
      else if(item.isFile() && item.name.endsWith('.html')) allHtml.push(name);
    }
  };
  await visit(root);
  allHtml.sort();
  for (const required of ['index.html','admin.html','404.html','v41/index.html','v41/home.html','v41/views/track58-pinboard.html']) {
    assert.ok(allHtml.includes(required),'빌드 HTML 입구 누락: '+required);
  }
  assert.ok(allHtml.length>=12,'빌드 HTML 입구가 예상보다 적습니다: '+allHtml.length);
  const server=createServer(async(req,res)=>{
    try {
      const pathname=decodeURIComponent(new URL(req.url||'/','http://127.0.0.1').pathname);
      const filename=path.resolve(root,pathname.replace(/^\/+/, '') || 'index.html');
      if(filename!==root && !filename.startsWith(root+path.sep)) {res.writeHead(403).end();return;}
      const info=await stat(filename);
      if(!info.isFile()) {res.writeHead(404).end();return;}
      const type=filename.endsWith('.ico')?'image/x-icon':filename.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream';
      res.writeHead(200,{'content-type':type,'content-length':info.size});
      createReadStream(filename).pipe(res);
    }catch{res.writeHead(404).end();}
  });
  let browser;
  try {
    await listenOnSafePort(server,'127.0.0.1');
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({headless:true});
    const page=await browser.newPage();
    try {
      for (const file of allHtml) {
        const markup=await readFile(new URL('../dist/'+file,import.meta.url),'utf8');
        const links=await page.evaluate((html)=>{
          const doc=new DOMParser().parseFromString(html,'text/html');
          return [...doc.querySelectorAll('head link[rel~="icon"]')].map(link=>({
            href:link.getAttribute('href'),type:link.getAttribute('type'),
            resolved:new URL(link.getAttribute('href'), 'https://example.test/v41/views/track58-pinboard.html').pathname
          }));
        },markup);
        assert.deepEqual(links,[{href:'/favicon.ico',type:'image/x-icon',resolved:'/favicon.ico'}],
          '빌드 HTML 파비콘 링크 불일치: '+file);
      }
      await page.goto(origin+'/404.html',{waitUntil:'load'});
      const fetched=await page.evaluate(async()=>{
        const icon=document.querySelector('head link[rel~="icon"]');
        const res=await fetch(icon.href);
        const head=new Uint8Array(await res.arrayBuffer()).slice(0,4);
        return {pathname:new URL(icon.href).pathname,status:res.status,contentType:res.headers.get('content-type'),signature:Array.from(head)};
      });
      assert.deepEqual(fetched,{pathname:'/favicon.ico',status:200,contentType:'image/x-icon',signature:[0,0,1,0]});
      console.log('#1783 빌드 HTML '+allHtml.length+'개 아이콘 경로 통일, /favicon.ico HTTP 200');
    } finally {
      await page.close();
    }
  } finally {
    if(browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
