import { openHeaderSettings } from './helpers/shell-states.mjs';
// #1605: 기존 화면 공통 시험 진입점에서 안쪽 띠·책 안내·많은 트리 회귀 검사를 실행한다.
import './helpers/final-findings-1605-tests.mjs';
import {clickToolbarTreeChoice,treeChoiceExpanded,treeChoiceFocused} from './helpers/tree-picker-pr3.mjs';
// 검사 함수는 tests/helpers/screen-audit.mjs에 있다(①겹침·가려짐 #635 규칙 ②가로 넘침·잘림 ③흔적 값 넷 #635 ④글자 기준선 #548 ⑤알림 줄이 아래 링크 줄·＋ 단추·새 소식 카드를 덮지 않음 #666).
// 화면 목록: 첫 화면(예시)·책(공유 링크, 마지막 장 포함)·보드·지도·둘러보기·의견 보내기 창(보내기 전·후)·어떻게 쓰나요 안내.
// #666이 더한 상태: 알림 줄(토스트)이 떠 있는 셸 첫 화면·보드 — ＋ 단추(body.lt-fab-ok)와 새 소식 카드가 함께 뜬 자리에서 잰다.
// #666 2번이 더한 상태: 계정 메뉴가 열린 자리·닫힌 자리의 첫 트리 안내 — 메뉴가 열려 있는 동안 안내는 접혀 있고 겹침 0.
// 크기·테마: 390·1440 × 밤·정원. 앞으로 화면 수리는 아래 SCREENS에 화면이나 상태를 한 줄 더하는 것으로 끝낸다.
// #678 후속 B가 더한 상태: 내 의견 덧붙임 고치기 열림 — 내 덧붙임의 고치기 입력칸·단추·(고침) 표시가 함께 보이는 자리.
//
// 알려진 문제(기준을 낮추지 않는다): main에서 이미 나는 실패는 KNOWN에 화면·항목·이슈 번호와 함께 적고,
// 그 줄은 빨강이 아니라 보고로 넘긴다. KNOWN에 없는 실패만 이 시험을 빨갛게 만든다.
// 크롬(Playwright chromium)이 없는 곳에서는 건너뛴다 — CI(LT_SCREEN_AUDIT_REQUIRE=1)에서는 건너뜀을 실패로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { observeFrameMatrix, observationTree, observationRoutes } from './helpers/frame-observation.mjs';
import { EventEmitter } from 'node:events';
import { listenOnSafePort } from './helpers/safe-port.mjs';

const REQUIRE = process.env.LT_SCREEN_AUDIT_REQUIRE === '1';
const SCREEN_AUDIT_CAPTURE_DIR = fileURLToPath(new URL('../test-results/v41-screen-audit/', import.meta.url));
const screenAuditCapture = (name) => {
  mkdirSync(SCREEN_AUDIT_CAPTURE_DIR, { recursive: true });
  return join(SCREEN_AUDIT_CAPTURE_DIR, name);
};
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 공통 검사를 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 공통 검사를 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 공통 검사를 건너뜀(npx vite build 필요)';

// #1350: 글자 대비(상대 휘도) — 투명 단추는 글자와 무대 배경을 직접 잰다.
const relL = color => (color.match(/[\d.]+/g)||[]).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
const pairContrast = (a,b) => (Math.max(relL(a),relL(b))+.05)/(Math.min(relL(a),relL(b))+.05);

// — 알려진 문제 목록 — main에서 이미 나는 것(기준을 낮추지 않고 따로 기록한다. 목록 밖의 새 실패만 빨강이 된다) —
// 형식: { 화면(줄 맨 앞), 항목, 찾을: 줄에서 찾을 정규식, 이슈 }
// #662에서 보드·안내·책의 항목을 모두 고쳐 KNOWN에서 뺐다 — 이제 검사기가 지켜서 새로 생기면 빨강이 된다.
// (261116: 둘러보기 카드 10·11px(#540·#611 3번)도 12px 이상으로 고쳐 KNOWN에서 뺐다 — #705 후속. KNOWN 4→3건.)
const KNOWN = [
  // #666 2번의 새 상태가 처음 그린 자리 — 첫 화면 '최근 순간' 카드(src/views/orbit.js:80)의 아래 두 줄이 11px다
  // (레거시 첫 화면 모양. 트리가 있어야 뜨므로 지금까지 잰 적이 없었다). 이 이슈에서는 손대지 않는다.
  { 화면: '계정 메뉴·첫 트리 안내', 항목: '작은글자', 찾을: 'small "(마지막 순간|시험 · 이어 보기)', 이슈: '#548(12px 기준)·레거시 첫 화면' },
  { 화면: '계정 메뉴 닫힘·첫 트리 안내', 항목: '작은글자', 찾을: 'small "(마지막 순간|시험 · 이어 보기)', 이슈: '#548(12px 기준)·레거시 첫 화면' },
  // '첫 화면 글자 카드' 상태(261116, #728 후속)가 처음 잰 자리 — 레거시 첫 화면·SRC064 원본의 기존 모양.
  { 화면: '첫 화면 글자 카드', 항목: '작은글자', 찾을: 'small "(마지막 순간|시험 · 이어 보기)', 이슈: '#548·레거시 첫 화면(계정 메뉴 상태와 같은 줄)' },
  { 화면: '첫 화면 글자 카드', 항목: '작은글자', 찾을: 'div.memo(Kicker|Foot)', 이슈: 'SRC064 궤도 메모 카드 원본 9px(#728 후속 — 이 이슈에서 손대지 않는다)' },
  { 화면: '첫 화면 글자 카드', 항목: '겹침', 찾을: 'span.lt-fallback-date × strong.lt-fallback-title', 이슈: '#728 후속 — legacy box의 rect 보고(그림은 3줄 말줄임 — 2070·1440 줌 실측)' },
  { 화면: '첫 화면 글자 카드', 항목: '겹침', 찾을: '(span.lt-fallback-emotion × (strong|small)|strong.lt-fallback-title × button.subtleBtn|small.lt-fallback-notice × button.subtleBtn|div.firstMark × small)', 이슈: '궤도 카드가 가운데 UI 뒤를 지나가는 3D 원본 배치(#728 후속 — 궤도 배치 불변)' },
  // 지도 — Track56 원본 모양: 안내 문구가 캔버스 뒤에 깔려 있다(원본 보존 커밋 b2567fe — 원본 구조는 바꾸지 않는다).
  { 화면: '지도', 항목: '가려짐', 찾을: 'p ← canvas#stage', 이슈: 'Track56 원본(b2567fe)' },
  // (261116, '둘러보기 소개 질문'·'공유 판·소개 스위치' 상태가 처음 잰 자리) 회원 계정의 궤도 첫 화면 —
  // 실제 기록이 있어야 그리는 레거시 카드라 지금까지 안 잰 곳. #548·#728과 같은 원본 모양이라 이 이슈에서 손대지 않는다.
  // #1495: 소개 물음 창이 없어져 같은 첫 화면을 '내 소식·둘러보기 소개 줄' 상태가 잰다(같은 레거시 카드 줄).
  { 화면: '내 소식·둘러보기 소개 줄', 항목: '작은글자', 찾을: 'span.lt-fallback-action "제목 달기"', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  { 화면: '내 소식·둘러보기 소개 줄', 항목: '작은글자', 찾을: 'small "(마지막 순간|모아둔 순간)', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  { 화면: '공유 판·소개 꺼짐', 항목: '작은글자', 찾을: 'span.lt-fallback-action "제목 달기"', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  { 화면: '공유 판·소개 꺼짐', 항목: '작은글자', 찾을: 'small "(마지막 순간|모아둔 순간)', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  { 화면: '공유 판·소개 켜짐', 항목: '작은글자', 찾을: 'span.lt-fallback-action "제목 달기"', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  { 화면: '공유 판·소개 켜짐', 항목: '작은글자', 찾을: 'small "(마지막 순간|모아둔 순간)', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  { 화면: '꼬리표 직접 붙이기', 항목: '작은글자', 찾을: 'span.lt-fallback-action "제목 달기"', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  { 화면: '꼬리표 직접 붙이기', 항목: '작은글자', 찾을: 'small "(마지막 순간|모아둔 순간)', 이슈: '#548(12px 기준)·레거시 궤도 카드' },
  // #1495 '서재·둘러보기에 보임' 상태가 처음 잰 내 서재(회원) — 도구 줄 '전체 / 공개만' 칩 11px는 main 서재의 기존 모양(#1497 6번에서 고친다).
  { 화면: '서재·둘러보기에 보임', 항목: '작은글자', 찾을: 'button "(전체|공개만)"', 이슈: '#1497 6번(칩 누름 크기·글자)' },
];

// #638: '내 의견 목록' 상태 — 상태 말 네 가지·답변·새 소식 링크가 한 화면에 보이게 하는 가짜 게시물.
// #678 후속 B: p5에는 내 덧붙임 둘(하나는 고친 것 — (고침) 표시)과 운영센터 답변 하나가 있다.
// 운영센터 답변도 authorType은 'customer'지만 canEdit·canDelete가 false라 고치기·지우기 단추가 그려지지 않아야 한다.
const MINE_POSTS = [
  { id: 1, kind: 'opinion', status: 'received', createdAt: '2026-11-10T09:00:00.000Z', title: '책 넘기기가 느려요', body: '책 넘기기가 느려요\n390 화면에서 특히 그래요', issueNumber: null, replies: [] },
  { id: 2, kind: 'opinion', status: 'reviewing', createdAt: '2026-11-11T09:00:00.000Z', title: '지도 글자가 작아요', body: '지도 글자가 작아요', issueNumber: null, replies: [{ id: 'r1', mine: false, body: '살펴보고 있어요' }] },
  { id: 3, kind: 'opinion', status: 'fixed', createdAt: '2026-11-12T09:00:00.000Z', title: '지도 날짜가 잘못 보여요', body: '지도 날짜가 잘못 보여요', issueNumber: 638, replies: [{ id: 'r2', mine: false, body: '4.1.4에서 고쳤어요' }] },
  { id: 4, kind: 'journal', status: 'closed', createdAt: '2026-11-13T09:00:00.000Z', title: '오늘 사용 일지', body: '오늘 사용 일지 내용', issueNumber: null, replies: [] },
  { id: 5, kind: 'opinion', status: 'reviewing', createdAt: '2026-11-15T09:00:00.000Z', title: '내 의견 덧붙임 고치기 화면 확인', body: '내 의견 덧붙임 고치기 화면을 확인하기 위한 시험 의견입니다', issueNumber: null, replies: [
    { id: 'f1', authorType: 'customer', mine: true, canEdit: true, canDelete: true, edited: false, body: '처음 남긴 덧붙임', createdAt: '2026-11-15T09:05:00.000Z' },
    { id: 'f2', authorType: 'customer', mine: true, canEdit: true, canDelete: true, edited: true, body: '고쳐서 저장한 덧붙임', createdAt: '2026-11-15T09:06:00.000Z' },
    { id: 'f3', authorType: 'customer', mine: false, canEdit: false, canDelete: false, edited: false, body: '운영센터가 남긴 답변입니다. 덧붙임이 아니라 단추가 보이지 않아요.', createdAt: '2026-11-15T09:07:00.000Z' }
  ] }
];

// #678 후속(회차 지적): 둘러보기 상태 — 반응이 하나도 없는 공개 트리 카드. 0짜리 칩 7개 대신
// '반응 남기기' 한 개만 보이는지 검사한다. 카드 글자 중 main에서 이미 10·11px인 것은 KNOWN으로 넘긴다.
const COMMUNITY_CARDS = [
  { shareId: 'c0000000000000000000000a', title: '화면 확인용 공개 트리', subject: '확인 대상', summary: '첫 순간 소개', createdAt: '2026-11-15T09:00:00.000Z', momentCount: 3, aiTester: false, emotions: ['설렘'], cover: { url: 'https://i.ytimg.com/vi/qaScreenAudit001/hqdefault.jpg', title: '첫 순간', emotion: '설렘' }, stats: { favorites: 0, hearts: 0, favored: false, hearted: false, reactions: { heart: 0, like: 0, love: 0, laugh: 0, wow: 0, sad: 0, angry: 0 }, mine: [] } }
];

const knownHit = (항목, 줄) => KNOWN.some((k) => 줄.startsWith(k.화면) && k.항목 === 항목 && new RegExp(k.찾을).test(줄));

// 썸네일 자리를 채우는 1px PNG — 외부 네트워크 없이 결정적으로(썸네일 카드 모양) 그린다.
const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') });

// 시험 트리(#635와 같은 모양 — 순간 3개 사슬, 첫 순간은 유튜브). 가짜 데이터다.
// 첫 순간이 두 갈래(e2·e3)를 나가므로 첫 장에 갈림길 탭이 보인다 — #700 후속 탭 글자 크기·잘림 검사 대상.

// #942: 초심자·기존 사용자의 추가 단추와 단추별 숫자 묶음을 실제 화면에서 잰다.
test('#942 첫 화면 추가 단추와 숫자 묶음', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server=await serve({}, {port:Number(process.env.LT_TEST_PORT)||0}),base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const dest=process.env.LT_HOME_CTA_CAPTURE;
  if(dest)mkdirSync(dest,{recursive:true});
  const make=(subject,count)=>{
    const input=i=>({subject,title:'시험 순간 '+(i+1),date:'2026-11-'+String(i+1).padStart(2,'0'),emotion:'설렘',note:'화면 확인용 가짜 기록',url:i===count-1?'':i%3===0?'https://audit.invalid/photo.jpg':i%3===1?'https://www.youtube.com/watch?v=dQw4w9WgXcQ':''});
    const clock=i=>'2026-11-'+String(i+1).padStart(2,'0')+'T00:00:00.000Z';
    let tree=createTree(input(0),clock(0));for(let i=1;i<count;i++)tree=addMoment(tree,input(i),tree.moments[0].id,clock(i));
    return tree;
  };
  const trees=[make('좋아하는 순간들',8),make('여름',3),{...make('함께 부른 노래',3),inbox:true}];
  const workspace={revision:1,state:{version:1,trees,prefs:{displayName:'화면검사 시험계정'}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z'};
  const share={id:'audit-share-000000000001',treeId:trees[0].id,view:'book',status:'active',origin:'manual',createdAt:'2026-11-20T00:00:00.000Z'};
  const readHome = kind => {
     const member=kind==='member';
    const frame = document.getElementById('view');
    if (!frame?.checkVisibility()) return false;
    const doc = frame.contentDocument;
    const root = doc?.getElementById('orbit')?.shadowRoot;
    const first = root?.querySelector(member ? '.actions [data-do=moments]' : kind==='empty' ? '.actions [data-do=new]' : '.actions [data-do=start]');
    if (!first?.checkVisibility() || doc.fonts.status !== 'loaded') return false;
    // 공개 집계와 공유 목록은 따로 도착한다. 숫자의 값과 치수는 아래에서 그대로 판정한다.
    const countFor = action => root.querySelector('.actions [data-do='+action+']')?.parentElement.querySelector('.home-count');
    if (kind!=='empty') {
      const publicCount = countFor('community');
      if (!publicCount?.checkVisibility()) return false;
      // 공개 집계 요청 뒤 최종 숫자 두 칸이 그려지기 전에는 값을 읽지 않는다.
      const values = [...publicCount.querySelectorAll('.home-count-value')].map(element => element.textContent.trim());
      if (values[0] !== '17' || values[1] !== '1.2k') return false;
    }
    if (member && !countFor('trees')?.querySelector('.home-count-line:nth-child(2) > *')) return false;

    const measure = e => {
      const s = e.ownerDocument.defaultView.getComputedStyle(e), r = e.getBoundingClientRect();
      const L=color=>(color.match(/[\d.]+/g)||[]).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
      const a=L(s.backgroundColor),b=L(s.color);
      return {text:e.textContent.trim(),bg:s.backgroundColor,ink:s.color,border:s.borderTopWidth,borderColor:s.borderTopColor,font:parseFloat(s.fontSize),radius:parseFloat(s.borderTopLeftRadius),contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),visible:!!e.getClientRects().length,x:r.x,y:r.y,w:r.width,h:r.height};
    };
    const buttons = [...root.querySelectorAll('.center .actions > .subtleBtn,.center .actions > .home-action-group > .subtleBtn')].filter(e=>e.checkVisibility()).map(e => {
      const s = doc.defaultView.getComputedStyle(e);
      const icon=e.querySelector('svg.home-compass'), ir=icon?.getBoundingClientRect();
      return { text:e.textContent.trim(),bg:s.backgroundColor,border:s.borderTopWidth,borderColor:s.borderTopColor,borderStyle:s.borderTopStyle,radius:parseFloat(s.borderTopLeftRadius),ink:s.color,icon:!!icon&&ir.width>0&&ir.height>0&&icon.getAttribute('aria-hidden')==='true'&&icon.getAttribute('fill')==='none'&&icon.getAttribute('stroke')==='currentColor' };
    });
    const headers = [...document.querySelectorAll('#write-menu,#mobile-add')].map(e => ({ id: e.id, visible: !!e.getClientRects().length }));
    const head = measure(document.getElementById('write-menu')), fab = measure(document.getElementById('mobile-add'));
    const add = root.querySelector('.home-add-top'), top = add ? measure(add) : null;
    const groups = [...root.querySelectorAll('.home-action-group')].map(e => {
      const b=e.querySelector('.subtleBtn'),n=e.querySelector('.home-count'),r=e.getBoundingClientRect(),br=b.getBoundingClientRect(),nr=n.getBoundingClientRect();
      const lines=[...n.querySelectorAll('.home-count-line')].map(row=>row.textContent.trim());
      const rows=[...n.querySelectorAll('.home-count-item')].map(item=>{
        const label=item.querySelector('.home-count-name'),value=item.querySelector('.home-count-value');
        const lr=label.getBoundingClientRect(),vr=value.getBoundingClientRect(),ls=doc.defaultView.getComputedStyle(label),vs=doc.defaultView.getComputedStyle(value);
        return {name:label.textContent,value:value.textContent,left:lr.left-br.left,right:br.right-vr.right,gap:vr.left-lr.right,dy:Math.abs(lr.top-vr.top),labelColor:ls.color,valueColor:vs.color,muted:ls.getPropertyValue('--lt-muted').trim(),pearl:vs.getPropertyValue('--lt-pearl').trim(),weight:parseInt(vs.fontWeight),numeric:vs.fontVariantNumeric,nowrap:vs.whiteSpace};
      });
      return {label:b.textContent.trim(),count:n.hidden?'':lines.join('|'),x:r.x,y:r.y,w:r.width,h:r.height,btnH:br.height,inner:n.hidden?null:nr.top-br.bottom,font:parseFloat(doc.defaultView.getComputedStyle(n).fontSize),widthDiff:Math.abs(nr.width-br.width),rows};
    });
    return { buttons, headers, head, fab, top, groups, stageBg:doc.defaultView.getComputedStyle(doc.body).backgroundColor };
  };
  const failures=[];
  const check=(ok,message)=>{if(!ok)failures.push(message)};
  try{
    for(const theme of ['night','garden'])for(const [width,height] of [[390,844],[1440,900]])for(const kind of ['guest','empty','member']){
      const member=kind==='member',signedIn=kind!=='guest';
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'no-preference'});
      try{
        await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1')},theme);
        await ctx.route('**/*',r=>{
          const u=new URL(r.request().url());
          if(u.origin!==base)return u.hostname==='i.ytimg.com'||u.hostname==='audit.invalid'?THUMB(r):r.abort();
          if(u.pathname==='/api/workspace'&&signedIn)return r.fulfill({status:200,json:{...workspace,state:{...workspace.state,trees:member?trees:[]}}});
          if(u.pathname==='/api/shares'&&member)return r.fulfill({status:200,json:{ok:true,items:[share],shares:[share]}});
          if(u.pathname==='/api/community/stats')return r.fulfill({status:200,json:{trees:17,moments:1234}});
          if(u.pathname.startsWith('/api/'))return r.fulfill({status:200,json:{ok:true,items:[]}});
          return r.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/'+(signedIn?'?account=1':'')+'#home');
        if(signedIn)await page.waitForFunction(()=>document.body.dataset.member==='in'&&!document.querySelector('#account-avatar')?.hidden);
        if(member){
          await page.waitForFunction(()=>window.LT41?.trees?.length===3);
        }
        // 두 프레임의 이름은 화면을 넘길 때 바뀐다. 지금 보이는 문서에서 모든 치수를 한 번에 읽는다.
        const result = await page.waitForFunction(readHome, kind);
        const values = await result.jsonValue();
        await result.dispose();
        const { buttons, head, fab, top, groups, stageBg } = values;
        const key=width+'-'+theme+'-'+kind;
        console.log('#942',key,JSON.stringify(values));
         if(kind==='empty'){
          check(JSON.stringify(buttons.map(b=>b.text))===JSON.stringify(['첫 순간 추가','예시 둘러보기']),key+' 빈 기록 단추 순서 '+JSON.stringify(buttons));
          check(buttons.length===2&&groups.length===2,key+' 빈 기록 단추/집계 묶음 개수 '+JSON.stringify(groups));
          check(groups.every(g=>g.btnH>=44),key+' 빈 기록 단추 높이 44px 이상 '+JSON.stringify(groups));
          check(buttons[0]?.radius>=22&&buttons[1]?.radius>=22,key+' 빈 기록 둥근 단추 모양 '+JSON.stringify(buttons));
          // #1487 결정(2026-11-27): 빈 기록 첫 화면도 가운데 '첫 순간 추가'와 함께 넓은 화면은 머리줄 추가, 휴대폰은 + 단추를 보인다(#942의 가운데 한 곳만을 바꿈).
          check(head.visible===(width===1440)&&fab.visible===(width===390)&&!top?.visible,key+' 빈 기록 쓰기 입구: 가운데 + 넓은 화면 머리줄 또는 휴대폰 + 단추 '+JSON.stringify({head:head.visible,fab:fab.visible,top:!!top?.visible}));
          check(buttons.every(b=>b.border==='1px'&&b.radius>=22&&pairContrast(b.ink,b.bg==='rgba(0, 0, 0, 0)'?stageBg:b.bg)>=4.5),key+' 빈 기록 단추 글자 대비 4.5:1 이상 및 테두리 '+JSON.stringify(buttons));
          if(groups.length===2){const a=groups[0],b=groups[1],gap=Math.abs(a.y-b.y)<2?b.x-a.x-a.w:b.y-a.y-a.h;check(gap>=Math.max(width===1440?16:14,15),key+' 빈 기록 단추 간격 '+gap);}

          const emptyView=await page.evaluate(()=>{const root=document.getElementById('view')?.contentDocument?.getElementById('orbit')?.shadowRoot;return {cards:root?.querySelectorAll('.card').length,headline:root?.querySelector('.center h1')?.textContent}});
          check(emptyView.cards===0&&emptyView.headline==='내 첫 순간',key+' 빈 기록 예시 카드 0개/제목 '+JSON.stringify(emptyView));
          continue;
         }

        if(dest){
          if(width===1440)await page.frameLocator('#view').locator('.card:not(.off):not(.clash)').first().waitFor({state:'visible',timeout:8000});
          // Capture the fully revealed center, not a transient animation frame.
          await page.waitForFunction(()=>{
            const f=document.getElementById('view'),root=f?.contentDocument?.getElementById('orbit')?.shadowRoot;
            const center=root?.querySelector('.center'),actions=center?.querySelector('.actions');
            if(!actions)return false;
            const win=f.contentWindow;
            return [center,actions,...center.querySelectorAll('.lt-home-enter,.home-action-group,.home-count-item')].every(e=>{
              const s=win.getComputedStyle(e);
              return Number(s.opacity)>=.99&&s.visibility==='visible'&&e.getAnimations().every(a=>a.playState==='finished'||a.playState==='idle');
            });
          },null,{timeout:10000});
          await page.screenshot({path:join(dest,'home-'+key+'.png'),animations:'allow'});
        }
        const rose=theme==='night'?'rgb(180, 87, 107)':'rgb(152, 80, 94)';
        const visibleAdds=[head,fab,top].filter(b=>b?.visible);
        check(visibleAdds.length===(member?(width===1440?2:1):0),key+' 추가 단추 개수 '+JSON.stringify(visibleAdds));
        if(top?.visible)check(top.bg===rose&&top.ink==='rgb(255, 255, 255)'&&top.contrast>=4.5,key+' 가운데 장미색·대비 '+JSON.stringify(top));
        // #1246: 같은 추가 동작은 둘 다 장미색. 개수·위치·대비 기준은 그대로.
        if(head.visible)check(head.bg===rose&&head.ink==='rgb(255, 255, 255)'&&head.border!=='0px'&&head.contrast>=4.5,key+' 머리줄 장미색·대비 '+JSON.stringify(head));
        if(fab.visible)check(fab.bg===rose&&fab.ink==='rgb(255, 255, 255)'&&fab.contrast>=4.5,key+' 휴대폰 추가 장미색·대비 '+JSON.stringify(fab));
        check(head.visible===(member&&width===1440)&&!fab.visible&&!!top?.visible===member,key+' 추가 단추 위치');
        // #1350: 두 순간 추가 단추는 색·글자 크기·모서리가 같다. 높이는 머리줄 안에 들어가는 만큼만 다르게 둔다.
        if(head.visible&&top?.visible){
          check(head.bg===top.bg&&head.ink===top.ink&&head.borderColor===top.borderColor,key+' 두 추가 단추 색 '+JSON.stringify({head:[head.bg,head.ink,head.borderColor],top:[top.bg,top.ink,top.borderColor]}));
          check(head.font===top.font&&head.radius===top.radius,key+' 두 추가 단추 글자 크기·모서리 '+JSON.stringify({head:[head.font,head.radius],top:[top.font,top.radius]}));
        }
        check(JSON.stringify(buttons.map(b=>b.text))===JSON.stringify(member?['순간 목록','둘러보기','서재']:['＋ 첫 순간 추가','둘러보기','어떻게 쓰나요']),key+' 가운데 순서');
        // #1951: 강조(장미 채움)는 순간 추가 하나뿐이고, 가운데 보조 단추(순간 목록·둘러보기·서재)는 채움 없는 같은 모양 한 벌이다.
        // 예전(#942·#1350)에는 순간 목록·서재가 진주색 채움이고 둘러보기만 테두리라 강조가 셋이었다.
        const outline=b=>b.bg==='rgba(0, 0, 0, 0)'&&b.border==='1px'&&b.borderStyle==='solid'&&b.radius>=22&&pairContrast(b.ink,stageBg)>=4.5;
        check(member?outline(buttons[0]):buttons[0]?.bg===rose,key+' 첫 단추 '+JSON.stringify(buttons[0]));
        check(member?outline(buttons[2]):(buttons[2]?.bg==='rgba(0, 0, 0, 0)'&&buttons[2].borderColor==='rgba(0, 0, 0, 0)'&&pairContrast(buttons[2].ink,stageBg)>=4.5),key+' 셋째 단추 '+JSON.stringify(buttons[2]));
        const explore=buttons[1];
        check(explore.bg==='rgba(0, 0, 0, 0)'&&explore.border==='1px'&&explore.borderStyle==='solid'&&explore.radius>=22&&explore.icon&&explore.ink!==rose,key+' 둘러보기 투명·테두리·선 나침반 '+JSON.stringify(explore));
        const sameLook=(a,b)=>a.bg===b.bg&&a.borderColor===b.borderColor&&a.ink===b.ink;
        check(!buttons[0].icon&&!buttons[2].icon&&(member?(sameLook(explore,buttons[0])&&sameLook(explore,buttons[2])):(explore.bg!==buttons[0].bg&&explore.borderColor!==buttons[2].borderColor)),key+' 나침반 그림은 둘러보기에만 있고, 로그인 가운데 보조 단추는 모양이 같다');
        // #1350: 둘러보기 글자 대비는 기존 접근성 기준(4.5:1)을 지킨다.
        const ec=pairContrast(explore.ink,stageBg);
        check(ec>=4.5,key+' 둘러보기 글자 대비 '+JSON.stringify({ink:explore.ink,stage:stageBg,contrast:Math.round(ec*100)/100}));
        const exploreLocator=page.frameLocator('#view').locator('.center .actions [data-do=community]');
        const hoverStyle=()=>exploreLocator.evaluate(e=>{const s=getComputedStyle(e);return {bg:s.backgroundColor,border:s.borderTopColor}});
        await exploreLocator.hover();
        const hovered=await hoverStyle();
        check(hovered.bg!==explore.bg&&hovered.border!==explore.borderColor,key+' 둘러보기 올림 강조 '+JSON.stringify(hovered));
        await page.mouse.move(0,0);
        check((await hoverStyle()).bg===explore.bg,key+' 올림 해제 뒤 다시 투명');
        check(groups.length===3,key+' 묶음 3개');
        // #1350: 단추 줄의 세 단추는 44px 이상 눌린다.
        check(groups.every(g=>g.btnH>=44),key+' 단추 누름 높이 44px 이상 '+JSON.stringify(groups.map(g=>[g.label,g.btnH])));
         check(JSON.stringify(groups.map(g=>g.count))===JSON.stringify(member?['순간 14|정리 전 3','모두의 트리 17|모두의 순간 1.2k','내 트리 3|내 공개 트리 1']:['',(signedIn?'':'예시 ')+'모두의 트리 17|모두의 순간 1.2k','']),key+' 숫자 귀속');
        for(const g of groups.filter(g=>g.count)){
          const countGap = width===390 ? g.inner===0 : g.inner>=4&&g.inner<=6;
          check(countGap&&g.font>=12&&g.widthDiff<=1,key+' 숫자 표 폭·간격 '+JSON.stringify(g));
          for(const row of g.rows){
            check(Math.abs(row.left)<=1&&Math.abs(row.right)<=1&&row.gap>=3&&row.dy<=1&&row.nowrap==='nowrap',key+' 이름 왼쪽·숫자 오른쪽·한 줄 '+JSON.stringify(row));
            check(row.weight>=700&&row.numeric.includes('tabular-nums')&&row.valueColor!==rose&&row.valueColor===(theme==='night'?'rgb(245, 241, 233)':'rgb(64, 53, 54)')&&row.labelColor===(theme==='night'?'rgb(155, 152, 166)':'rgb(111, 96, 90)'),key+' 숫자 굵기·색·고정폭 '+JSON.stringify(row));
          }
        }
        for(let i=1;i<groups.length;i++){
          const a=groups[i-1],b=groups[i],gap=Math.abs(a.y-b.y)<2?b.x-a.x-a.w:b.y-a.y-a.h;
          check(gap>=Math.max(width===1440?16:14,3*5),key+' 묶음 간격 '+gap);
        }
      }finally{await ctx.close()}
    }
  }finally{await browser.close();await new Promise(r=>server.close(r))}
  assert.deepEqual(failures,[]);
});

// #1246·#1026: delayed public statistics and font loading must not move the action group.
test('#1246 첫 화면 단추 첫 표시 뒤 배치 고정', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server=await serve(),base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const tree=createTree({subject:'시험 트리',title:'시험 순간',date:'2026-11-20',emotion:'설렘',note:'가짜 기록'});
  const failures=[];
  try {
    for(const width of [390,1440]) for(const kind of ['guest','empty','member']){
      const member=kind==='member',signedIn=kind!=='guest',key=width+'-'+kind;
      const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'no-preference'});
      let releaseStats;const statsGate=new Promise(r=>releaseStats=r);
      let releaseFonts;const fontGate=new Promise(r=>releaseFonts=r);
      try {
        await ctx.addInitScript(()=>{
          try{localStorage.setItem('lt41.theme','night');localStorage.setItem('lt41.tips.firstTree','1')}catch{}
          if(window!==top)return;
          const rows=window.__homeActionFrames=[];
          const tick=()=>{
            try{
              const f=document.getElementById('view'),root=f?.contentDocument?.getElementById('orbit')?.shadowRoot;
              const a=root?.querySelector('.center .actions'),c=root?.querySelector('.center'),bs=[...a?.querySelectorAll('.home-action-group > button')||[]];
              if(f?.checkVisibility()&&a&&bs.length===(document.body.dataset.member==='in'&&document.body.dataset.treeCount==='0'?2:3)){
                const w=f.contentWindow,style=w.getComputedStyle(a),r=a.getBoundingClientRect(),cr=c.getBoundingClientRect();
                if(Number(style.opacity)>0&&r.width&&r.height){
                  const translate=style.transform==='none'?0:new DOMMatrixReadOnly(style.transform).m42;
                  const br=bs.map(b=>b.getBoundingClientRect());
                  rows.push({height:r.height,top:r.top-translate,centerTop:cr.top,lines:new Set(br.map(b=>Math.round(b.top))).size,labels:bs.map(b=>b.textContent.trim()).join('|'),filled:!!a.querySelector('[data-do=community] + .home-count .home-count-value')});
                }
              }
            }catch{}
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        await ctx.route('**/*',async r=>{
          const u=new URL(r.request().url());
          if(u.origin!==base)return r.abort();
          if(r.request().resourceType()==='font'){await fontGate;return r.continue();}
          if(u.pathname==='/api/workspace'&&signedIn){await new Promise(ok=>setTimeout(ok,300));return r.fulfill({status:200,json:{revision:1,state:{version:1,trees:member?[tree]:[],prefs:{}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z'}});}
          if(u.pathname==='/api/community/stats'){await statsGate;return r.fulfill({status:200,json:{trees:17,moments:1234}});}
          if(u.pathname.startsWith('/api/'))return r.fulfill({status:200,json:{ok:true,items:[]}});
          return r.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/'+(signedIn?'?account=1':'')+'#home',{waitUntil:'domcontentloaded'});
        // Do not wait for fonts or counts before measuring the first visible group.
        await page.waitForFunction(()=>window.__homeActionFrames.length>0,null,{timeout:15000});
        await page.waitForTimeout(3000);releaseFonts();releaseStats();
        if(kind==='empty')await page.evaluate(()=>document.fonts.ready);
         else await page.waitForFunction(()=>window.__homeActionFrames.some(r=>r.filled),null,{timeout:10000});
        await page.waitForTimeout(700);
        const rows=await page.evaluate(()=>window.__homeActionFrames);
        const first=rows[0],last=rows.at(-1),expected=width===390?(kind==='guest'?3:kind==='empty'?2:1):1;
        const delta=k=>Math.max(...rows.map(r=>r[k]))-Math.min(...rows.map(r=>r[k]));
        const result={key,samples:rows.length,first,last,heightDelta:delta('height'),topDelta:delta('top'),centerDelta:delta('centerTop'),lines:[...new Set(rows.map(r=>r.lines))],labels:[...new Set(rows.map(r=>r.labels))]};
        console.log('#1246 FIRST',JSON.stringify(result));
        if(first.filled||(kind!=='empty'&&!last.filled)||result.lines.length!==1||result.lines[0]!==expected||result.labels.length!==1||result.heightDelta>8||result.topDelta>8||result.centerDelta>8)failures.push(result);
      }finally{releaseFonts();releaseStats();await ctx.close();}
    }
  }finally{await browser.close();await new Promise(r=>server.close(r));}
  assert.deepEqual(failures,[]);
});

// #987: 공유·설정 창은 실제로 열린 상태에서 폭, 위치, 대비와 선택 표시를 잰다.
test('#987 공유 창 폭·단추·대비와 설정 정렬·동그라미·배치', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const dest = process.env.LT_VISUAL_987_CAPTURE;
  if (dest) mkdirSync(dest, { recursive: true });
  const failures = [];
  const check = (condition, reason) => { if (!condition) failures.push(reason); };
  const make = (title, count) => {
    const input = i => ({subject:title,title:'화면 검사 순간 ' + (i+1),date:'2026-11-' + String(i+1).padStart(2,'0'),emotion:'설렘',note:'가짜 화면 검사 기록입니다.',url:i%3===0?'https://audit.invalid/photo.jpg':i%3===1?'https://www.youtube.com/watch?v=dQw4w9WgXcQ':''});
    let t = createTree(input(0));
    for (let i=1;i<count;i++) t=addMoment(t,input(i),t.moments[0].id);
    return t;
  };
  const trees=[make('좋아하는 무대의 길고 긴 순간들',8),make('여름',3),make('함께 부른 노래',3)];
  const workspace={revision:1,state:{version:1,trees,prefs:{displayName:'화면검사 시험계정'}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z'};
  const share={id:'audit-share-000000000001',treeId:trees[0].id,view:'book',status:'active',origin:'manual',createdAt:'2026-11-20T00:00:00.000Z'};
  const sizes=[[390,844],[1440,900],[2560,1440]], layoutRatios=new Map();
  try {
    for (const theme of ['night','garden']) for (const [width,height] of sizes) {
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
      try {
        await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
        await ctx.route('**/*',route=>{
          const u=new URL(route.request().url());
          if(u.origin!==base) return u.hostname==='i.ytimg.com'||u.hostname==='audit.invalid'?THUMB(route):route.abort();
          if(u.pathname==='/api/workspace')return route.fulfill({status:200,json:workspace});
          if(u.pathname==='/api/account')return route.fulfill({status:200,json:{ok:true,email:'audit@example.invalid',subject:workspace.subject}});
          if(u.pathname==='/api/shares')return route.fulfill({status:200,json:{ok:true,items:[share],shares:[share]}});
          if(u.pathname.startsWith('/api/'))return route.fulfill({status:200,json:{ok:true,items:[]}});
          return route.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/?account=1#shelf');
        await page.waitForFunction(()=>window.LT41?.trees?.length===3&&!document.querySelector('#account-avatar')?.hidden);
        // #1367: the tree picker now lives in the shelf; avoid reopening the same shelf frame.
        await clickToolbarTreeChoice(page);
        await page.locator('[data-tree-action="share"]').click();
        await page.locator('#share-panel[open] .share-item-actions button').first().waitFor();
        const snap=async(label,id)=>{
          if(!dest)return;
          const name=label+'-'+width+'-'+theme;
          await page.screenshot({path:join(dest,name+'.png'),animations:'disabled'});
          const dialog=page.locator(id);
          const scroll=await dialog.evaluate(e=>e.scrollHeight>e.clientHeight+20);
          if(scroll){
            await dialog.evaluate(e=>e.scrollTop=e.scrollHeight);
            await page.screenshot({path:join(dest,name+'-bottom.png'),animations:'disabled'});
            await dialog.evaluate(e=>e.scrollTop=0);
          }
        };
        const shared=await page.evaluate(()=>{
          const $=s=>document.querySelector(s), rect=e=>e.getBoundingClientRect(), css=e=>getComputedStyle(e);
          const panel=$('#share-panel'), form=$('#share-form'), r=rect(panel), fr=rect(form), preview=$('#share-preview');
          const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number);
          const mix=(front,back)=>{const a=front[3]??1;return front.slice(0,3).map((v,i)=>v*a+back[i]*(1-a));};
          const l=c=>c.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[0.2126,0.7152,0.0722][i],0);
          const ratio=(a,b)=>(Math.max(l(a),l(b))+0.05)/(Math.min(l(a),l(b))+0.05);
          const bg=mix(rgb(css(panel).backgroundColor),rgb(css(document.documentElement).backgroundColor));
          const outline=e=>{const s=css(e),surface=mix(rgb(s.backgroundColor),bg);const stroke=mix(rgb(s.borderTopColor),surface);return Math.min(ratio(stroke,surface),ratio(stroke,bg));};
          const look=e=>{const s=css(e);return {radius:s.borderTopLeftRadius,bg:s.backgroundColor,border:s.borderTopColor,color:s.color,height:rect(e).height}};
          const buttons=[...panel.querySelectorAll('.share-item-actions button')].map(look), ref=look(preview);
          const section=panel.querySelector(':scope > section:last-of-type');
          // 공유 제목의 실제 글자 아래끝과 선택 상자 위끝 사이를 잰다.
          const labelGaps=['#share-moment','#share-view'].map(id=>{const select=$(id),range=document.createRange();range.selectNode(select.parentElement.firstChild);return rect(select).top-range.getBoundingClientRect().bottom});
          return {labelGaps,formWidth:fr.width,centerOffset:Math.abs((fr.left+fr.right-r.left-r.right)/2),otherWidths:[...panel.querySelectorAll(':scope > .share-steps,:scope > .share-visibility,:scope > .panel-note,:scope > section:not([hidden])')].map(e=>rect(e).width),buttons,ref,contrast:[outline($('#share-moment')),outline($('#share-view')),outline(preview)],topGap:rect(panel.querySelector('.panel-heading')).top-r.top,bottomGap:r.bottom-rect(section).bottom,overflow:panel.scrollWidth-panel.clientWidth};
        });
        console.log('#987 share',width,theme,JSON.stringify(shared));
        await snap('share','#share-panel');
        if(width===390||width===1440)check(shared.labelGaps.every(gap=>gap>=6),'공유 제목과 선택 상자 간격 '+width+' '+theme+' '+JSON.stringify(shared.labelGaps));
        check(shared.formWidth<=960.5&&shared.otherWidths.every(w=>w<=960.5)&&shared.centerOffset<=2&&shared.overflow<=1,'공유 폭 '+width+' '+theme);
        check(shared.buttons.length===2&&shared.buttons.every(b=>b.radius===shared.ref.radius&&b.bg===shared.ref.bg&&b.border===shared.ref.border&&b.color===shared.ref.color&&b.height>=44),'공유 단추 '+width+' '+theme);
        if(theme==='garden')check(shared.contrast.every(n=>n>=3),'공유 정원 대비 '+width+' '+JSON.stringify(shared.contrast));
        if(width===2560)check(Math.abs(shared.topGap-shared.bottomGap)<=70,'공유 세로 배치 '+theme+' '+JSON.stringify([shared.topGap,shared.bottomGap]));
        await page.locator('#share-panel [data-close]').click();
        await openHeaderSettings(page);
        await page.locator('#account-settings[open]').waitFor();
        for(const tab of ['records','profile','account','screen']){
          await page.locator('#settings-tab-'+tab).click();
          await page.locator('#account-settings-'+tab+':not([hidden])').waitFor();
          if(tab==='records')await page.locator('#settings-tree-visibility-list .settings-row').first().waitFor();
          const m=await page.evaluate(tab=>{
            const $=s=>document.querySelector(s),r=e=>e.getBoundingClientRect(), panel=$('#account-settings'), p=r(panel), layout=r($('.settings-layout')), title=r(panel.querySelector('.panel-heading')), page=r($('#account-settings-'+tab));
            const rows=[...document.querySelectorAll('#settings-tree-visibility-list .settings-row')].map(e=>{const a=e.querySelector('[data-tree-visibility-value="public"]'),b=e.querySelector('[data-tree-visibility-value="private"]');return [r(a).x,r(b).x]});
            const circles=[...document.querySelectorAll('#profile-color button')].map(e=>({w:r(e).width,h:r(e).height,y:r(e).y}));
            return {layoutWidth:layout.width,widthRatio:layout.width/p.width,topGap:title.top-p.top,bottomGap:p.bottom-layout.bottom,centerRatio:(title.top+layout.bottom-2*p.top)/(2*p.height),overflow:panel.scrollWidth-panel.clientWidth,rows,circles,pageWidth:page.width};
          },tab);
          console.log('#987 settings',tab,width,theme,JSON.stringify(m));
          await snap('settings-'+tab,'#account-settings');
          check(m.overflow<=1,'설정 가로 넘침 '+tab+' '+width+' '+theme);
          if(tab==='records'){
            const spread=i=>Math.max(...m.rows.map(r=>r[i]))-Math.min(...m.rows.map(r=>r[i]));
            check(m.rows.length===3&&spread(0)<=2&&spread(1)<=2,'기록 버튼 열 '+width+' '+theme+' '+JSON.stringify(m.rows));
          }
          if(tab==='profile'){
            check(m.circles.length===8&&m.circles.every(c=>c.h>=44&&Math.abs(c.w/c.h-1)<=0.05),'프로필 원 '+width+' '+theme);
            if(width===390)check([...new Set(m.circles.map(c=>c.y))].every(y=>m.circles.filter(c=>c.y===y).length===4),'프로필 색상 두 줄 '+theme);
          }
          if(width===1440)layoutRatios.set(theme+tab,m);
          if(width===2560&&(tab==='profile'||tab==='account')){
            const prev=layoutRatios.get(theme+tab);
            check(Math.abs(prev.widthRatio-m.widthRatio)<=0.03&&Math.abs(prev.centerRatio-m.centerRatio)<=0.05&&Math.abs(m.topGap-m.bottomGap)<=50,'설정 큰 화면 비율 '+tab+' '+theme);
          }
        }
      } finally {await ctx.close();}
    }
  } finally {await browser.close();await new Promise(r=>server.close(r));}
  assert.deepEqual(failures,[]);
});

const VIDEO_TITLE = 'Super Shy — Official MV';
const tree = (() => {
  const moments = [
    { id: 'm1', title: 'super shy — official mv', date: '2026-11-01', emotion: '설렘', note: '첫 날의 글', parentId: null, relation: '', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mediaMetadata: { title: VIDEO_TITLE, channel: '예시 채널' }, x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public' },
    { id: 'm2', title: '둘째 순간', date: '2026-11-02', emotion: '행복', note: '이어지는 글', parentId: 'm1', relation: '같이 들어서', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'sky', keywords: ['무대'], privacy: 'public' },
    { id: 'm3', title: '마지막 순간', date: '2026-11-03', emotion: '그리움', note: '끝의 글', parentId: 'm1', relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'gold', keywords: [], privacy: 'public' }
  ];
  const edges = [
    { id: 'e2', kind: 'parent', from: 'm1', to: 'm2', reason: '같이 들어서' },
    { id: 'e3', kind: 'parent', from: 'm1', to: 'm3', reason: '다른 경로' }
  ];
  return { id: 't1', title: '시험 트리', moments, edges };
})();

// 공유(감상) 호스트 — 셸이 LT41.source='share'를 iframe에 넘기는 것과 같은 틀(#635).
const shareHost = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>호스트</title></head><body data-member="out" data-record-source="share">
<script>window.LT41={source:'share',writable:false,owned:false,momentId:'m1',prefs:{},tree:${JSON.stringify(tree)},trees:[${JSON.stringify(tree)}]};</script>
<iframe src="/v41/views/track59-sketchbook.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;

// 첫 화면 호스트 — 로그아웃 상태(예시 데이터가 그려진다).
const homeHost = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>첫 화면 호스트</title></head><body data-member="out" data-record-source="file" data-tree-count="0">
<script>window.LT41={source:'file',member:'out',treeCount:0,trees:[],prefs:{}};</script>
<iframe src="/v41/home.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;

// #666: 알림 줄을 실제 사용자 길로 띄운다 — 기록 파일을 열면 셸이 '파일을 열었어요…'(또는 '불러오기 실패…') 안내를 올린다.
// 알림 줄은 셸(index.html)의 #toast이고, 아래 링크 줄·＋ 단추·새 소식 카드도 같은 문서에 있다.
const raiseToast = async (page) => {
  await page.setInputFiles('#file', { name: 'record.json', mimeType: 'application/json', buffer: Buffer.from('{"trees":"깨진 값"}') }).catch(() => {});
  await page.waitForFunction(() => { const t = document.getElementById('toast'); return !!t && !t.hidden; }, null, { timeout: 8000 });
  await page.waitForTimeout(200);
  // 알림 줄이 실제로 떠 있고, 자리가 아래에 붙은 것들 위로 잡혔는지 먼저 확인한다(검사가 빈손으로 통과하지 않게).
  const box = await page.evaluate(() => {
    const t = document.getElementById('toast');
    const r = t.getBoundingClientRect();
    // #1488: 안쪽 화면에는 바닥 링크가 없다 — 아래에 붙은 것(링크 줄·＋ 단추·새 소식 카드)이 보일 때만 그 위로 올라가야 한다.
    const attached = [...document.querySelectorAll('.home-links,#mobile-add,.updates-card')].some((el) => { if (el.hidden) return false; const cs = getComputedStyle(el), b = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0; });
    return { hidden: t.hidden, top: Math.round(r.top), bottom: Math.round(r.bottom), gap: getComputedStyle(document.documentElement).getPropertyValue('--lt-toast-bottom').trim(), text: t.textContent, attached };
  });
  assert.equal(box.hidden, false, '알림 줄이 떠 있다');
  assert.ok(box.text.trim().length > 0, '알림 줄에 글자가 있다');
  if (box.attached) assert.ok(Number.parseFloat(box.gap) > 0, `알림 줄 자리를 아래에 붙은 것들 위로 잡았다(--lt-toast-bottom: ${box.gap || '없음'})`);
  return box;
};
const lowerToast = async (page) => { await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; }); };

// #666 2번: 첫 트리 안내와 계정 메뉴는 한 번에 하나만. 안내는 서버 기록·로그인 소유자가 첫 트리를
// 만든 자리에서만 뜨므로(tipsWanted), 가짜 /api/workspace로 그 자리를 만든다. 트리 하나·순간 하나.
// 기록 문서는 도메인 규칙을 통과해야 셸이 '내 기록'으로 받아 준다(손으로 만든 트리는 거절된다) — createTree로 만든다.
let firstTree = createTree({ subject: '시험', title: '시험 트리', note: '기록', emotion: '설렘', date: '2026-11-15', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, '2026-11-15T00:00:00.000Z');
// #627 PR B: '꼬리표 줄이 열린 상세'·'꼬리표 정리 화면' 상태에 쓰는 모양 — 첫 순간에는 꼬리표가 있고(종류 표시와 옛 낱말 섞음),
// 둘째 순간에는 없어 '제목에서 꼬리표 한 번에 제안받기'의 대상이 된다. 도메인 규칙을 통과하는 값만 쓴다.
firstTree.moments[0].keywords = ['노래:Super Shy', '무대'];
// #678 후속(꼬리표 걸러 보기): 걸러 보기 상태 전용 트리 — 둘째 순간(꼬리표 없음)이 있어야
// 칩을 눌렀을 때 목록이 2건→1건으로 줄어드는 것을 검사할 수 있다. addMoment는 불변이므로 반환 트리를 쓴다.
const twoMomentTree = addMoment(firstTree, { subject: '시험', title: '뉴진스 Super Shy 직캠 @인기가요 23716', note: '기록', emotion: '설렘', date: '2026-11-15', url: '' }, firstTree.moments[0].id, '2026-11-15T00:01:00.000Z');
if (!twoMomentTree?.moments || twoMomentTree.moments.length !== 2) throw new Error('시험 트리의 둘째 순간을 만들지 못했다');
const fiveMomentTree = (() => {
  let t = twoMomentTree;
  const rows = [
    { title: '데뷔 무대의 첫 인사', date: '2026-11-13' },
    { title: '팬콘에서 함께 부른 노래', date: '2026-11-14' },
    { title: '다시 펼친 연습 영상', date: '2026-11-15' }
  ];
  rows.forEach((row, i) => {
    t = addMoment(t, { subject: '시험', title: row.title, note: '가짜 화면 점검 기록', emotion: '설렘', date: row.date, url: '' }, t.moments[0].id, `2026-11-15T00:0${i + 2}:00.000Z`);
    t.moments.at(-1).keywords = [];
  });
  return t;
})();
if (!fiveMomentTree?.moments || fiveMomentTree.moments.length < 5) throw new Error('화면 점검용 가짜 트리에 순간이 다섯 개 미만이다');

// #627 PR3: '그래프 보기' 상태의 시험 트리 — 꼬리표 허브 8종(무대·노래·멤버·가수)·같은 영상 묶음(stacks)·
// 꼬리표 없는 순간 3개(선반·제안받기 대상). 도메인 규칙(createTree·addMoment)으로 만들어 셸이 그대로 받게 한다 —
// 호스트(LT41 직접 주입)와 셸 주소(#my/graph) 양쪽에서 같은 트리를 쓴다.
const graphTree = (() => {
  const V = 'https://www.youtube.com/watch?v=';
  const defs = [
    { title: '데뷔쇼 첫 무대', date: '2026-01-10', url: V + 'aaa11111111', keywords: ['가수:하츠투하츠', '무대:데뷔쇼'] },
    { title: '데뷔쇼 다시 보기', date: '2026-01-20', url: V + 'aaa11111111', keywords: ['가수:하츠투하츠', '무대:데뷔쇼'] },
    { title: '쇼챔 1주차', date: '2026-02-05', url: V + 'bbb22222222', keywords: ['가수:하츠투하츠', '무대:쇼챔피언', '노래:With'] },
    { title: '쇼챔 2주차', date: '2026-02-12', url: V + 'bbb22222222', keywords: ['가수:하츠투하츠', '무대:쇼챔피언', '노래:With', '멤버:제나'] },
    { title: '쇼챔 3주차', date: '2026-02-19', url: V + 'ccc33333333', keywords: ['가수:하츠투하츠', '무대:쇼챔피언', '노래:15-LOVE'] },
    { title: '제나 직캠', date: '2026-03-01', url: V + 'ddd44444444', keywords: ['가수:하츠투하츠', '멤버:제나'] },
    { title: '제나 직캠 세로', date: '2026-03-02', url: V + 'ddd44444444', keywords: ['가수:하츠투하츠', '멤버:제나'] },
    { title: '팬콘 하이투치', date: '2026-04-10', url: V + 'eee55555555', keywords: ['가수:하츠투하츠', '무대:팬콘'] },
    { title: '팬콘 앙코르', date: '2026-04-11', url: V + 'eee55555555', keywords: ['가수:하츠투하츠', '무대:팬콘'] },
    { title: '멜론 어워즈 무대', date: '2026-05-20', url: V + 'fff66666666', keywords: ['가수:하츠투하츠', '무대:멜론뮤직어워즈'] },
    { title: 'RESCENE 단체 컨셉', date: '2026-06-01', url: V + 'ggg77777777', keywords: ['가수:RESCENE'] },
    { title: 'RESCENE 비하인드', date: '2026-06-02', url: V + 'hhh88888888', keywords: ['가수:RESCENE'] },
    { title: 'With 연습실', date: '2026-02-22', url: '', keywords: ['노래:With'] },
    { title: '15-LOVE 무대 영상', date: '2026-03-15', url: V + 'iii99999999', keywords: ['노래:15-LOVE'] },
    { title: '벤치의 기억', date: '2026-02-01', url: '', keywords: [] },
    { title: '산책한 날', date: '2026-04-03', url: '', keywords: [] },
    { title: '창밖의 비', date: '2026-05-05', url: '', keywords: [] }
  ];
  let t = createTree({ subject: '시험', title: '시험 트리(꼬리표)', note: '기록', emotion: '설렘', date: defs[0].date, url: defs[0].url }, '2026-11-15T00:00:00.000Z');
  t.moments[0].keywords = defs[0].keywords;
  for (let i = 1; i < defs.length; i++) {
    t = addMoment(t, { subject: '시험', title: defs[i].title, note: '기록', emotion: '설렘', date: defs[i].date, url: defs[i].url }, t.moments[0].id, '2026-11-15T00:0' + Math.min(i, 9) + ':00.000Z');
    t.moments.at(-1).keywords = defs[i].keywords;
  }
  return t;
})();
// 첫 화면 글자 카드(261116): 내려간 영상(없는 id → 회색 120×90)의 '영상을 볼 수 없어요' 카드를
// 궤도에서 그리기 위한 시험 트리 — 긴 사용자 제목 1건(3줄 높이 절단 대상)·영상 제목+채널 1건(보조 줄)·사진 1건.
const thumbTree = (() => {
  const V = 'https://www.youtube.com/watch?v=';
  let t = createTree({ subject: '시험', title: '글자 카드 시험 트리', note: '기록', emotion: '설렘', date: '2026-11-11', url: V + 'zz404zz404a' }, '2026-11-16T00:00:00.000Z');
  t.moments[0].title = 'CHAERYEONG Moonlit Club 퍼포먼스를 보고 그 밤의 무대 조명이 꽃처럼 피어 올랐던 기억을 길고 담백하게 적어 본다';
  t.moments[0].url = V + 'zz404zz404a';
  t.moments[0].mediaMetadata = { thumbnail: '', width: 1920, height: 1080 };
  t.moments[0].createdAt = '2026-11-13T09:00:00.000Z'; t.moments[0].updatedAt = t.moments[0].createdAt;
  t = addMoment(t, { subject: '시험', title: '내려간 직캠 영상', note: '기록', emotion: '그리움', date: '2026-11-12', url: V + 'zz404zz404b' }, t.moments[0].id, '2026-11-16T00:01:00.000Z');
  t.moments[1].mediaMetadata = { title: '유튜브에서 내려간 무대 직캠 영상', channel: 'KBS Kpop', thumbnail: '', width: 1920, height: 1080 };
  t.moments[1].createdAt = '2026-11-12T09:00:00.000Z'; t.moments[1].updatedAt = t.moments[1].createdAt;
  t = addMoment(t, { subject: '시험', title: '사진 순간(정상)', note: '기록', emotion: '즐거움', date: '2026-11-10', url: '' }, t.moments[0].id, '2026-11-16T00:02:00.000Z');
  t.moments[2].mediaMetadata = { thumbnail: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#8a5a6e"/></svg>').toString('base64') };
  // #1309: 390 리본은 8장을 유지하고 가운데·바닥 보호 구역과 겹치지 않는다.
  for (let fi = 0; fi < 6; fi++) {
    t = addMoment(t, { subject: '시험', title: '사진 순간 채우기 ' + (fi + 1), note: '기록', emotion: '즐거움', date: '2026-11-0' + (fi % 9 + 1), url: '' }, t.moments.at(-1).id, '2026-11-16T00:03:0' + fi + '.000Z');
    t.moments.at(-1).mediaMetadata = { thumbnail: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="' + ['#5a6e8a', '#6e8a5a', '#8a7a5a', '#8a5a6e'][fi % 4] + '"/></svg>').toString('base64') };
    t.moments.at(-1).createdAt = '2026-11-09T0' + fi + ':00:00.000Z'; t.moments.at(-1).updatedAt = t.moments.at(-1).createdAt;
  }
  t.moments[2].createdAt = '2026-11-10T09:00:00.000Z'; t.moments[2].updatedAt = t.moments[2].createdAt;
  return t;
})();
// 그래프 보기는 지금 주소(#my/graph)로만 열리는 화면이라 셸 상태 대신 호스트가 LT41을 직접 넘긴다(share-host와 같은 틀).
const graphHost = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>그래프 호스트</title></head>
<body data-member="in" data-record-source="file"><script>window.LT41={source:'file',writable:false,owned:true,momentId:'m01',prefs:{},tree:${JSON.stringify(graphTree)},trees:[${JSON.stringify(graphTree)}]};</script>
<iframe src="/v41/views/graph/track60-graph.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;

const frameOf = async (page, test_) => {
  for (let i = 0; i < 80; i++) {
    const f = page.frames().find((f) => f !== page.mainFrame() && test_.test(f.url()));
    if (f) return f;
    await page.waitForTimeout(250);
  }
  return null;
};

const frameUrls = (page) => page.frames().map((f) => { try { return f.url(); } catch { return '<url 조회 실패>'; } });
const readyFrame = async (page, test_, { root = null, view = null, timeout = 45000, why = '프레임 준비' } = {}) => {
  const deadline = Date.now() + timeout;
  let detail = '대기 시작';
  while (Date.now() < deadline) {
    const f = page.frames().find((x) => x !== page.mainFrame() && test_.test(x.url()));
    if (f) {
      try {
        const ok = await f.evaluate(({ sel, wantView }) =>
          document.readyState === 'complete' &&
          (!sel || Boolean(document.querySelector(sel))) &&
          (!wantView || document.body?.dataset?.ltView === wantView), { sel: root, wantView: view });
        if (ok) return f;
        detail = '프레임은 있으나 문서 준비 전(readyState·루트 요소·보기 상태)';
      } catch (e) { detail = '프레임 평가 실패: ' + String(e?.message || e); }
    } else {
      detail = '대상 프레임을 아직 찾지 못함';
    }
    await page.waitForTimeout(250);
  }
  assert.fail(`${why} 실패 — ${detail} (최대 ${timeout / 1000}초). 현재 프레임 URL: [${frameUrls(page).join(' | ')}]`);
};

test('#657 화면 공통 검사기: 아홉 화면 둘레·스크롤 주인 관측 기반선(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 건너뜀이 실패다 — ${skip}`);
  const baseline = JSON.parse(readFileSync(new URL('./fixtures/frame-observation-baseline.json', import.meta.url), 'utf8'));
  const shard = process.env.LT_SCREEN_AUDIT_SHARD || '';
  const outputDir = fileURLToPath(new URL('../test-results/v41-frame-observation/' + (shard || 'all') + '/', import.meta.url));
  const port = Number(process.env.LT_TEST_PORT || 0);
  const server = await serve({}, { port });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const started = Date.now();
  try {
    const requested = process.env.LT_SCREEN_AUDIT_SCREENS || 'all';
    const groups = {
      home: ['home'], board: ['board'], book: ['book', 'share-guest'],
      shelf: ['shelf'], map: ['map'], shell: ['home','shelf','book','board','map','tree','explore','settings','share-guest'],
      'explore/settings': ['explore','settings']
    };
    const keys = requested === 'all' ? Object.keys(groups) : requested.split(',');
    assert.ok(keys.length && keys.every(k => Object.hasOwn(groups,k)), 'invalid audit screen selection');
    const screens = [...new Set(keys.flatMap(k => groups[k]))];
    assert.ok(screens.length, 'empty audit selection');
    const report = await observeFrameMatrix({ browser, base, outputDir, shard, screens });
    assert.deepEqual(report.errors, [], '관측 중 화면 오류가 없다');
    assert.equal(report.screens.length, screens.length * (!shard ? 4 : shard === 'c' ? 2 : 1), 'selected screen matrix complete');
    const combos = [[390,'night','b'],[1440,'night','a'],[390,'garden','c'],[1440,'garden','c']];
    assert.deepEqual(report.screens.map(r => r.viewport.width+'/'+r.theme+'/'+r.screen).sort(), combos.filter(c => !shard || c[2] === shard).flatMap(c => screens.map(id => c[0]+'/'+c[1]+'/'+id)).sort());
    const assertObservedStyle = (actual, expected, width, theme, label) => {
      assert.ok(actual, `${label} 요소가 있다`);
      assert.deepEqual(actual.padding, expected.padding[width], `${label} padding`);
      assert.deepEqual(actual.borderWidth, expected.borderWidth, `${label} 테두리 두께`);
      assert.deepEqual(actual.borderStyle, expected.borderStyle, `${label} 테두리 선`);
      assert.deepEqual(actual.borderColor, Array(4).fill(expected.borderColor[theme]), `${label} 테두리 색`);
      assert.deepEqual(actual.borderRadius, expected.borderRadius[width], `${label} 모서리 반경`);
      assert.equal(actual.boxShadow, expected.boxShadow, `${label} 그림자`);
      assert.deepEqual([actual.background, actual.backgroundImage], [expected.background[theme].background, expected.background[theme].backgroundImage], `${label} 배경`);
    };
    for (const row of report.screens) {
      const width = String(row.viewport.width), id = row.screen, label = `${width}/${row.theme}/${id}`;
      const expected = baseline.screens[baseline.screenGroups[id]];
      const stage = row.shell.stage, frame = row.shell.frame, panel = row.shell.panel;
      assert.ok(expected, `${label} 기준선이 있다`);
      assertObservedStyle(stage, expected.stage, width, row.theme, `${label} stage`);
      assert.ok(Math.abs(stage.rect.height - expected.stage.height[width]) <= 0.002, `${label} stage 높이 ${stage.rect.height}`);
      assert.equal(row.scroll.shellDocumentScrollable, false, `${label} 셸 문서는 스크롤 주인이 아니다`);
      const owner = row.scroll.owner, scroll = expected.scroll[id];
      assert.ok(scroll, `${label} 스크롤 기준선이 있다`);
      assert.equal(row.scroll.frameDocumentScrollable, scroll.frameDocumentScrollable[width], `${label} iframe 문서 스크롤 여부`);
      assert.equal(`${owner?.owner}:${owner?.id}`, scroll.owner, `${label} 주 스크롤 주인`);
      assert.equal(owner?.overflowY, scroll.overflowY[width], `${label} 주 스크롤 주인 overflowY`);
      if (expected.frame) assertObservedStyle(frame, expected.frame, width, row.theme, `${label} iframe`);
      else assert.equal(frame, null, `${label} iframe을 쓰지 않는다`);
      if (id === 'shelf' || id === 'book' || id === 'map' || id === 'tree' || id === 'board') {
        assert.deepEqual(
          { x: frame.rect.x, y: frame.rect.y, width: frame.rect.width, height: frame.rect.height },
          { x: stage.rect.x, y: stage.rect.y, width: stage.rect.width, height: stage.rect.height },
          `${label} 화면은 머리줄 아래부터 화면 끝까지 빈틈 없이 채운다`
        );
        assert.doesNotMatch(frame.background, /rgba\([^)]*,\s*0(?:\.0+)?\)/, `${label} 뒤 화면이 비치지 않는 불투명 배경`);
      }
      if (expected.panel) {
        assertObservedStyle(panel, expected.panel, width, row.theme, `${label} panel`);
        assert.equal(panel.open, expected.panel.open, `${label} panel 열림 상태`);
        assert.deepEqual(row.shell.backdrop, expected.panel.backdrop[row.theme], `${label} panel 배경 덮개`);
      } else assert.equal(panel, null, `${label} 셸 패널을 쓰지 않는다`);
      for (const suffix of ['.png', '-surface.png', '-roi-top.png', '-roi-bottom.png', '-roi-left.png', '-roi-right.png', '.json']) assert.ok(existsSync(join(outputDir, `${width}-${row.theme}-${id}${suffix}`)), `${label} 관측 파일 ${suffix}`);
      if (id === 'share-guest') {
        const toast = expected.toast;
        assert.equal(row.shell.toastHidden, toast.hidden, `${label} 안내가 보인다`);
        assert.equal(row.shell.visitorIntro, toast.visitorIntro, `${label} 방문자 안내다`);
        assert.equal(row.shell.toast.position, toast.position, `${label} 안내는 문서 흐름 칸이다`);
        assert.equal(row.shell.toast.flex, toast.flex, `${label} 안내는 flex 고정 칸이다`);
        assert.ok(Math.abs(row.shell.toast.rect.height - toast.height[width]) <= 0.002, `${label} 안내 높이`);
        assert.deepEqual([row.shell.toast.margin[0], row.shell.toast.margin[2]], [toast.margin[width].top, toast.margin[width].bottom], `${label} 안내 세로 여백`);
        if (!row.shell.toastHidden && row.shell.toast.display !== 'none') assert.ok(row.shell.toastCenterDelta <= toast.centeringTolerance, `${label} 안내 좌우 여백 차이 ${row.shell.toastCenterDelta}px`);
        assert.equal(row.shell.toastHorizontalOverflow, toast.horizontalOverflow, `${label} 안내 가로 넘침`);
        assert.equal(row.shell.toastWithinViewport, toast.withinViewport, `${label} 안내가 화면 안에 있다`);
        const book = report.screens.find(other => other.screen === 'book' && other.viewport.width === row.viewport.width && other.theme === row.theme);
        assert.ok(book, `${label} 같은 폭·테마의 내 책 관측이 있다`);
        const shortfall = book.shell.stage.rect.height - stage.rect.height;
        assert.ok(Math.abs(shortfall - expected.stageShortfall[width]) <= 0.002, `${label} 안내가 줄인 stage 높이 ${shortfall}`);
      }
    }
    const result = { basis: baseline.basis, shard: shard || 'all', screens: report.screens.length, elapsedMs: Date.now() - started };
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(join(outputDir, 'result.json'), JSON.stringify(result, null, 2));
    console.log('#1365 둘레 관측', JSON.stringify(result));
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#657 화면 공통 검사기: 주요 화면 17 상태 × 390·1440 × 밤·정원에서 겹침·잘림·흔적 값·작은 글자가 0이다', { skip: REQUIRE ? false : skip, timeout: 900000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({ '/share-host.html': shareHost, '/home-host.html': homeHost, '/graph-host.html': graphHost });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const known = [], fresh = [];
  const SIZES = [[1440, 900], [390, 844]];
  // #1080: 조합(테마×폭)을 shard로 나눠 병렬 잡에서 돌린다. shard가 없으면 예전처럼 네 조합 전부.
  // 어느 shard를 골라도 검사 항목·기준은 그대로이고, 셋을 합치면 네 조합이 모두 실행된다.
  const SHARD = process.env.LT_SCREEN_AUDIT_SHARD || '';
  const shardOf = (theme, width) => theme === 'night' ? (width === 1440 ? 'a' : 'b') : 'c';
  const COMBOS = [];
  for (const theme of ['night', 'garden']) for (const size of SIZES) if (!SHARD || SHARD === shardOf(theme, size[0])) COMBOS.push([size, theme]);

  // 한 조합(크기·테마)을 돌고 실패 줄을 돌려준다.
  const auditRequest = process.env.LT_SCREEN_AUDIT_SCREENS || 'all';
  const auditAreas = new Set(auditRequest.split(','));
  assert.ok(auditRequest === 'all' || [...auditAreas].every(x => ['home','board','book','shelf','map','shell','explore/settings'].includes(x)), 'invalid audit areas');
  const auditSelected = (...owners) => auditRequest === 'all' || owners.includes('common') || owners.some(x => auditAreas.has(x));
  const runCombo = async ([width, height], theme) => {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await context.route('**://i.ytimg.com/**', THUMB); // 썸네일은 네트워크 없이 1px 그림으로 — 막으면 대체 카드(11px 글자)가 나와 검사가 아니라 모양이 된다
    await context.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const page = await context.newPage();
    const rows = [];
    const take = async (p, screen) => {
      const audit = await auditPage(p, screen);
      rows.push(...failuresOf(audit, `${width}`, theme));
      if(screen==='셸 첫 화면·알림 줄'&&width===390){
        assert.equal(await p.locator('.home-links').isVisible(),false);
        assert.equal(await p.locator('#updates-card').isVisible(),true);
      }
      const required = screen === '셸 첫 화면·알림 줄' && width !== 390
        ? ['updates-card×.home-links']
        : screen === '새 소식 닫기 버튼' ? ['updates-foot×body-text'] : [];
      for (const pair of required) {
        const check = audit.bottomChecks.find((x) => x.pair === pair);
        assert.ok(check, `${screen} 감사 대상 쌍이 실제로 검사되었다: ${pair}`);
        assert.ok(check.left?.width > 0 && check.left?.height > 0 && check.right?.width > 0 && check.right?.height > 0,
          `${screen} ${pair} 양쪽 요소가 실제로 보인다: ${JSON.stringify(check)}`);
        assert.equal(check.area, 0, `${screen} ${pair} 겹침 면적 0px²: ${JSON.stringify(check)}`);
      }
    };

    if (auditSelected('home')) {
    // 첫 화면(예시) → 어떻게 쓰나요 안내
    await page.goto(`${base}/home-host.html`, { waitUntil: 'domcontentloaded' });
    const home = await frameOf(page, /home\.html/);
    assert.ok(home, '첫 화면 프레임이 열린다');
    await home.waitForFunction(() => !!document.getElementById('orbit')?.shadowRoot?.querySelector('[data-do=guide]'), null, { timeout: 20000 });
    await page.waitForTimeout(700);
    await take(page, '첫 화면(예시)');
    await home.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=guide]').click());
    await home.waitForFunction(() => !!document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[aria-label="어떻게 쓰나요"]')?.open, null, { timeout: 5000 });
    await page.waitForTimeout(400);
    await take(page, '어떻게 쓰나요 안내');
    await context.close();
    }

    if (auditSelected('book')) {
    // 책(공유 링크) — 첫 장부터 마지막 장까지 넘기며 매 장 검사
    const ctx2 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx2.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx2.route('**://i.ytimg.com/**', THUMB);
    await ctx2.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const page2 = await ctx2.newPage();
    await page2.goto(`${base}/share-host.html`, { waitUntil: 'domcontentloaded' });
    const book = await frameOf(page2, /track59-sketchbook/);
    assert.ok(book, '책 프레임이 열린다');
    await book.waitForFunction(() => !!document.querySelector('.moment'), null, { timeout: 20000 });
    // 장 넘김 애니메이션이 끝나기를 기다린다(#662 CI: 450ms 고정 대기는 넘김 중간에 검사해 img·clipping이 글자를 덮은 것으로 나왔다).
    const bookIdle = () => book.waitForFunction(() => { try { return machineState === 'IDLE'; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
    await bookIdle();
    await page2.waitForTimeout(700);
    // #700 후속(갈림길 탭): 첫 장의 탭이 보이는 자리에서 글자 크기와 잘림을 직접 단정한다 —
    // 12px 기준(#548)에 단추 규칙(13px)을 적용하고, 무대(.stage) 밖으로 나가 잘리는 모양을 막는다.
    const branchTab = await book.evaluate(() => {
      const tab = document.getElementById('branchTab');
      if (!tab || tab.hidden) return null;
      const stage = document.querySelector('.stage');
      const tr = tab.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      return { font: parseFloat(getComputedStyle(tab).fontSize), tabRight: tr.right, stageRight: sr.right, text: tab.textContent.trim(), title: tab.title || '' };
    });
    assert.ok(branchTab, '첫 장에 갈림길 탭이 보인다(시험 트리의 첫 순간이 두 갈래를 나간다)');
    assert.ok(branchTab.font >= 13, `갈림길 탭 글자는 13px 이상이다(실측 ${branchTab.font}px)`);
    assert.ok(branchTab.tabRight <= branchTab.stageRight, `갈림길 탭이 무대 안쪽에 있어야 한다 — 잘림 0(탭 오른쪽 ${Math.round(branchTab.tabRight)}px / 무대 오른쪽 ${Math.round(branchTab.stageRight)}px)`);
    assert.match(branchTab.text, /갈림길\s*\d+/, `탭은 짧은 '갈림길 N'이다(실측: ${branchTab.text})`);
    assert.ok(branchTab.title.includes('에서 갈라진 길'), `긴 제목은 툴팁에만 있다(실측: ${branchTab.title})`);
    for (let i = 0; i < 12; i++) {
      await take(page2, i === 0 ? '책·공유 첫 장' : `책·공유 ${i + 1}장`);
      const next = book.locator('#nextBtn');
      if (await next.isDisabled()) break;
      await next.click();
      await bookIdle();
      await page2.waitForTimeout(450);
    }
    await take(page2, '책·공유 마지막 장');
    await ctx2.close();
    }

    if (auditSelected('board', 'map', 'shell')) {
    // 셸 화면 — 보드 → 지도 → 둘러보기(한 번 뜬 셸에서 주소와 패널만 바꿔 본다)
    const ctx3 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx3.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx3.route('**://i.ytimg.com/**', THUMB);
    await ctx3.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const page3 = await ctx3.newPage();
    await page3.goto(`${base}/v41/#board`, { waitUntil: 'load' });
    await frameOf(page3, /views\/track/); // 안쪽 화면 프레임이 뜰 때까지(검사 누락 방지)
    await page3.waitForTimeout(1200);
    await take(page3, '보드');
    // #662 후속(CTO 지시): 안내 풍선은 상세 판이 닫혀 있을 때만 뜬다 — 판은 로드 때 선택 복원으로 열려 있으므로 먼저 닫는다.
    // 닫힘 상태에서는 풍선이 캔버스 위에 뜬 상태로 겹침·대비를 풍선까지 잰다(풍선은 '도구×캔버스' 제외 대상이 아니다).
    const boardFrame = await frameOf(page3, /views\/track/);
    await boardFrame.evaluate(() => document.getElementById('detailClose').click());
    await boardFrame.waitForFunction(() => { const d = document.getElementById('detail'); if (!d || d.classList.contains('open')) return false; const r = d.getBoundingClientRect(); return r.left >= innerWidth || r.top >= innerHeight; }, null, { timeout: 5000 }).catch(() => {});
    await page3.waitForTimeout(300);
    await boardFrame.evaluate(() => toast('순간을 선택해 연결된 기록을 살펴보세요.'));
    await page3.waitForTimeout(400);
    await take(page3, '보드·안내·판 닫힘');
    // 판을 열면 안내는 치워진다(이미 순간을 선택했으므로) — 열림 상태에서도 겹침 0을 잰다.
    await boardFrame.evaluate(() => selectMoment(LTDEMO.get()));
    await page3.waitForTimeout(500);
    assert.equal(await boardFrame.evaluate(() => document.querySelector('.toast').classList.contains('show')), false, '상세 판이 열렸으면 보드 안내 풍선은 사라진다');
    await take(page3, '보드·안내·판 열림');
    await boardFrame.evaluate(() => document.getElementById('detailClose').click());
    // 판 닫힘 넘어가는 동안(0.35s transform)을 기다린다 — 중간에 검사하면 판 끝에 걸친 단추가 '가려짐'으로 잡힌다.
    await boardFrame.waitForFunction(() => { const d = document.getElementById('detail'); if (!d || d.classList.contains('open')) return false; const r = d.getBoundingClientRect(); return r.left >= innerWidth || r.top >= innerHeight; }, null, { timeout: 5000 }).catch(() => {});
    await page3.waitForTimeout(300);
    // #666: ＋ 단추(body.lt-fab-ok — 로그인해 내 기록을 쓰는 자리에서만 뜬다)를 함께 띄우고 알림 줄을 올린다.
    await page3.evaluate(() => document.body.classList.add('lt-fab-ok'));
    await raiseToast(page3);
    await take(page3, '보드·알림 줄');
    await lowerToast(page3);
    await page3.evaluate(() => document.body.classList.remove('lt-fab-ok'));
    await page3.evaluate(() => { location.hash = '#network'; });
    await page3.waitForTimeout(1800);
    await take(page3, '지도');
    // 2026-11-16 대표 결정: 보기 고르기에 [그래프]가 셋째로 붙는다 — 390에서도 세 단추가 머리줄에 들어간다(넘침·겹침 0).
    const mapHeader = await page3.evaluate(() => {
      const frame = [...document.querySelectorAll('iframe')].find((f) => { try { return /track56-network/.test(f.contentWindow.location.href); } catch { return false; } });
      if (!frame) return null;
      const doc = frame.contentDocument;
      const bar = doc.querySelector('.lt-screen-toolbar');
      const switchBtns = [...doc.querySelectorAll('.view-switch .pill')];
      const btns = [...doc.querySelectorAll('.lt-screen-toolbar .lt-toolbar-tools button, .lt-screen-toolbar .lt-toolbar-menu button, .lt-screen-toolbar .lt-toolbar-more')].filter((b) => b.getBoundingClientRect().width > 0);
      const rects = btns.map((b) => b.getBoundingClientRect());
      const pairTexts = [];
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) pairTexts.push(btns[i].textContent.trim() + '×' + btns[j].textContent.trim());
      }
      return {
        switchCount: switchBtns.length,
        labels: switchBtns.map((b) => b.textContent.trim()),
        netPressed: doc.getElementById('viewNet')?.getAttribute('aria-pressed'),
        graphPressed: doc.getElementById('viewGraph')?.getAttribute('aria-pressed'),
        overflowX: Math.max(0, bar.scrollWidth - bar.clientWidth),
        outOfFrame: btns.filter((b) => b.getBoundingClientRect().right > doc.documentElement.clientWidth + 1).map((b) => b.textContent.trim()),
        pairTexts
      };
    }).catch(() => null);
    assert.ok(mapHeader, '지도 머리줄을 잰다');
    assert.deepEqual(mapHeader.labels, ['이어진 길', '묶음', '시간 순'], `보기 고르기 세 단추(실제 ${JSON.stringify(mapHeader.labels)})`);
    assert.equal(mapHeader.netPressed, 'true', '현재 보기(그물형) aria-pressed=true');
    assert.equal(mapHeader.graphPressed, 'false', '그래프 단추는 지도에서 눌리지 않은 상태');
    assert.equal(mapHeader.overflowX, 0, `지도 머리줄 가로 넘침 0(실제 ${mapHeader.overflowX})`);
    assert.deepEqual(mapHeader.outOfFrame, [], '머리줄 단추가 화면 밖으로 나가지 않는다');
    assert.deepEqual(mapHeader.pairTexts, [], `머리줄 단추 겹침 0(실제 ${JSON.stringify(mapHeader.pairTexts)})`);
    // #638: 지도 390(조작 줄) — iframe 안 조작 줄이 셸의 링크 줄·＋ 단추와 겹치지 않고, 보기 전환 단추 대비 4.5:1.
    if (width === 390) {
      const ribbonCheck = await page3.evaluate(() => {
        const rgb = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(',').map((v) => parseFloat(v)); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const mix = (t, b) => [t[0] * t[3] + b[0] * (1 - t[3]), t[1] * t[3] + b[1] * (1 - t[3]), t[2] * t[3] + b[2] * (1 - t[3]), 1];
        const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; };
        // iframe은 src 속성이 비어 있다(셸이 contentWindow.location.replace로 화면을 바꾼다) —
        // f.url()은 DOM iframe에 없어서 이 검사가 늘 빈손이었다(#638: contentWindow 주소로 찾는다).
        const frame = [...document.querySelectorAll('iframe')].find((f) => { try { return /track56-network/.test(f.contentWindow.location.href); } catch { return false; } });
        if (!frame) return null;
        const doc = frame.contentDocument;
        const ribbonEl = doc.getElementById('mobileRibbon');
        if (!ribbonEl || frame.contentWindow.getComputedStyle(ribbonEl).display === 'none') return null;
        const off = box(frame);
        const vp = (o) => o && { t: o.t + off.t, b: o.b + off.t, l: o.l + off.l, r: o.r + off.l };
        const ribbon = vp(box(ribbonEl));
        const links = box(document.querySelector('.home-links'));
        const fab = box(document.getElementById('mobile-add'));
        const ox = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = (a, b) => Math.min(a.b, b.b) - Math.max(a.t, b.t);
        const contrast = (el) => {
          if (!el || el.getBoundingClientRect().width < 2) return 0; // 좁은 화면에서 숨은 단추(왼쪽 판)는 대비를 재지 않는다
          const win = frame.contentWindow;
          const fg = rgb(win.getComputedStyle(el).color);
          const layers = [];
          for (let n = el; n; n = n.parentElement) { const bg = rgb(win.getComputedStyle(n).backgroundColor); if (bg) { layers.push(bg); if (bg[3] >= 1) break; } }
          let bgc = layers.length && layers[layers.length - 1][3] >= 1 ? layers[layers.length - 1] : [255, 255, 255, 1];
          for (let i = layers.length - 2; i >= 0; i--) bgc = mix(layers[i], bgc);
          const fge = fg[3] < 1 ? mix(fg, bgc) : fg;
          return Math.round((Math.max(lum(fge), lum(bgc)) + 0.05) / (Math.min(lum(fge), lum(bgc)) + 0.05) * 100) / 100;
        };
        return {
          cut: Math.max(0, ribbonEl.scrollWidth - ribbonEl.clientWidth),
          linksOverlap: links ? Math.max(0, ox(ribbon, links)) * Math.max(0, oy(ribbon, links)) : 0,
          fabOverlap: fab && fab.r > fab.l ? Math.max(0, ox(ribbon, fab)) * Math.max(0, oy(ribbon, fab)) : 0,
          contrastNet: contrast(doc.getElementById('viewNet')),
          contrastConc: contrast(doc.getElementById('viewConc'))
        };
      }).catch(() => null);
      if (ribbonCheck) {
        const tail = ` · ${width}·${theme}`;
        if (ribbonCheck.cut > 0) rows.push({ 항목: '잘림', 줄: `지도 390(조작 줄) 잘림 .mobile-ribbon ${Math.round(ribbonCheck.cut)}px 넘침${tail}` });
        if (ribbonCheck.linksOverlap > 0) rows.push({ 항목: '겹침', 줄: `지도 390(조작 줄) 겹침 .mobile-ribbon × .home-links ${Math.round(ribbonCheck.linksOverlap)}px²${tail}` });
        if (ribbonCheck.fabOverlap > 0) rows.push({ 항목: '겹침', 줄: `지도 390(조작 줄) 겹침 .mobile-ribbon × #mobile-add ${Math.round(ribbonCheck.fabOverlap)}px²${tail}` });
        for (const [id, v] of [['viewNet', ribbonCheck.contrastNet], ['viewConc', ribbonCheck.contrastConc]]) if (v > 0 && v < 4.5) rows.push({ 항목: '대비', 줄: `지도 390(조작 줄) 대비 #${id} ${v}:1 < 4.5:1${tail}` });
      }
    }
    await ctx3.close();
    }

    if (auditSelected('home', 'shell', 'explore/settings', 'shelf')) {
    // 둘러보기 → 의견 보내기 창 — 새로 뜬 셸에서(지도 잔상 상태에 좌우되지 않게)
    const ctx4 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx4.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx4.route('**://i.ytimg.com/**', THUMB);
    await ctx4.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    // #638: 내 의견 목록 — /api/board/mine만 가짜 게시물로 답한다(위의 포괄 목적 경로보다 나중에 등록한 것이 이긴다).
    await ctx4.route('**/api/board/mine*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, posts: MINE_POSTS }) }));
    await ctx4.route('**/api/community/shares*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: COMMUNITY_CARDS, totalVisible: COMMUNITY_CARDS.length }) }));
    const page4 = await ctx4.newPage();
    await page4.goto(`${base}/v41/`, { waitUntil: 'load' });
    await page4.waitForTimeout(1200);
    // #666: 셸 첫 화면(링크 줄 + 새 소식 카드 + ＋ 단추)에서 알림 줄이 이것들을 덮지 않는지 잰다.
    await page4.evaluate(() => document.body.classList.add('lt-fab-ok'));
    if (width === 390) {
      await page4.waitForFunction(() => {
        const card = document.getElementById('updates-card'), fab = document.getElementById('mobile-add');
        return card && !card.hidden && fab && getComputedStyle(fab).display !== 'none';
      }, null, { timeout: 8000 });
      const cardPair = await page4.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
        const lines = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects().length; };
        const card = document.getElementById('updates-card'), fab = document.getElementById('mobile-add');
        const text = document.getElementById('updates-card-text'), view = document.getElementById('updates-view');
        const c = card.getBoundingClientRect();
        // 단추가 카드 테두리 안쪽에 떠 있는지 — 위·아래·오른쪽 여백(테두리 1px 포함 3px 이상), 오른쪽 끝에 붙는다.
        const inset = [view, document.getElementById('updates-dismiss')].map((b) => { const r = b.getBoundingClientRect(); return Math.round(Math.min(r.top - c.top, c.bottom - r.bottom, c.right - r.right)); });
        // 겉모양은 38px이어도 누름 영역은 44px 이상이다(가운데 세로줄을 0.5px씩 훑어 잰다).
        const hit = [view, document.getElementById('updates-dismiss')].map((b) => { const r = b.getBoundingClientRect(); let lo = null, hi = null; for (let y = r.top - 8; y <= r.bottom + 8; y += 0.5) { if (document.elementFromPoint(r.left + r.width / 2, y) === b) { if (lo === null) lo = y; hi = y; } } return lo === null ? 0 : hi - lo + 0.5; });
        return { card: box(card), fab: box(fab), gap: Math.round(fab.getBoundingClientRect().top - card.getBoundingClientRect().bottom), text: text.textContent.trim(), textLines: lines(text), viewLines: lines(view), inset, hit };
      });
      assert.equal(cardPair.card.width, 358, `390 새 소식 카드가 원래 전체 폭이다: ${JSON.stringify(cardPair)}`);
      assert.equal(cardPair.gap, 8, `390 카드 아래와 ＋ 위 간격이 8px이다: ${JSON.stringify(cardPair)}`);
      assert.equal(cardPair.textLines, 1, `390 새 소식 카드 문구가 한 줄이다: ${JSON.stringify(cardPair)}`);
      assert.equal(cardPair.viewLines, 1, `390 보기 단추 문구가 한 줄이다: ${JSON.stringify(cardPair)}`);
      assert.ok(cardPair.inset.every((v) => v >= 3), `390 보기·× 단추가 카드 테두리에 닿지 않는다: ${JSON.stringify(cardPair)}`);
      assert.ok(cardPair.hit.every((v) => v >= 44), `390 보기·× 누름 영역이 44px 이상이다: ${JSON.stringify(cardPair)}`);
      assert.match(cardPair.text, /\d+\.\d+\.\d+/, `390 카드에 최신 버전 글자가 보인다: ${JSON.stringify(cardPair)}`);
    }
    await raiseToast(page4);
    await take(page4, '셸 첫 화면·알림 줄');
    await lowerToast(page4);
    await page4.evaluate(() => document.body.classList.remove('lt-fab-ok'));
    // (2026-11-16) '자동 공개 안내' 토스트는 질문 창(아래 '둘러보기 소개 질문' 상태)으로 대신해 남기지 않는다.
    await page4.evaluate(() => document.getElementById('community-menu')?.click());
    await page4.waitForFunction(() => !!document.getElementById('community-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.waitForFunction(() => !!document.querySelector('.community-card'), null, { timeout: 8000 });
    await take(page4, '둘러보기');
    // #784: 반응 단추는 격자 카드에 없고, 카드를 열어야 미리보기에서 보인다.
    await page4.locator('.community-card').first().click();
    // #1098 1단계(2026-11-22 대표 승인): '반응 남기기' 접힘을 ♡ 하나로 바꿨다 — 기준을 느슨하게 하지 않고 두 규칙을 모두 검사한다.
    // ① 기본 줄에는 ♡([data-reaction-kind="heart"]) 하나만 보이고 다른 반응 칩은 0개다.
    await page4.waitForFunction(() => {
      const preview = document.getElementById('community-preview');
      return preview?.open && preview.querySelector('[data-reaction-kind="heart"]');
    }, null, { timeout: 8000 });
    await page4.waitForTimeout(400);
    const reactions = await page4.evaluate(() => {
      const preview = document.getElementById('community-preview');
      const kinds = [...(preview?.querySelectorAll('[data-reaction-kind]') || [])].map((b) => b.dataset.reactionKind);
      return {
        previewOpen: Boolean(preview?.open),
        hearts: kinds.filter((kind) => kind === 'heart').length,
        others: kinds.filter((kind) => kind !== 'heart').length
      };
    });
    assert.equal(reactions.previewOpen, true, '카드를 누르면 둘러보기 미리보기가 열린다');
    assert.equal(reactions.hearts, 1, '기본 줄에는 ♡(공감) 단추 하나만 보인다');
    assert.equal(reactions.others, 0, '기본 줄에 다른 반응 칩은 0개다');
    // ② 길게 누르면(0.45초 규칙) 나머지 여섯 종이 그 자리에서 펼쳐진다.
    const heartBox = await page4.locator('#community-preview [data-reaction-kind="heart"]').boundingBox();
    await page4.mouse.move(heartBox.x + heartBox.width / 2, heartBox.y + heartBox.height / 2);
    await page4.mouse.down();
    await page4.waitForFunction(() => document.querySelectorAll('#community-preview [data-reaction-kind]').length >= 7, null, { timeout: 8000 });
    await page4.mouse.up();
    const revealed = await page4.evaluate(() => [...document.querySelectorAll('#community-preview [data-reaction-kind]')].map((b) => b.dataset.reactionKind).sort());
    assert.deepEqual(revealed, ['angry', 'heart', 'laugh', 'like', 'love', 'sad', 'wow'], '길게 누르면 나머지 6종까지 일곱 종이 모두 펼쳐진다');
    // #903: 가입 7일 미만이 담기를 누르면 서버 안내가 담기 단추 바로 다음 줄에 뜬다 —
    // 단추와 안내의 세로 거리를 1440·390에서 모두 12px 이하로 잰다(눈이 아니라 수치로).
    await ctx4.route('**/api/community/shares/*/favorite', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'vote_too_new', message: '가입하고 7일이 지나면 투표할 수 있어요.' } }) }));
    await page4.evaluate(() => localStorage.setItem('lt41.headerAuthHint.v1', 'in'));
    await page4.evaluate(() => document.querySelector('#community-preview [data-community-action="favorite"]')?.click());
    await page4.waitForFunction(() => {
      const note = document.querySelector('#community-preview .community-vote-note');
      return Boolean(note && !note.hidden && note.textContent.trim());
    }, null, { timeout: 8000 });
    const voteGap = await page4.evaluate(() => {
      const note = document.querySelector('#community-preview .community-vote-note');
      const fav = document.querySelector('#community-preview [data-community-action="favorite"]');
      const a = note.getBoundingClientRect(), b = fav.getBoundingClientRect();
      // #903 후속: 투표 막힘 안내는 미리보기 안에서 한 번만 보인다(단추 아래 칸 하나 — 상태 줄에는 내리지 않는다).
      const texts = [...document.querySelectorAll('#community-preview p, #community-preview small, #community-preview span')]
        .filter((node) => node.textContent.includes('가입하고 7일')).length;
      return { gap: Math.round(a.top - b.bottom), text: note.textContent.trim(), noticeCount: texts };
    });
    // #1929 7번: 즐겨찾기 막힘 안내는 '투표'라는 말 없이 그 일의 이름으로 낸다.
    assert.equal(voteGap.text, '가입하고 7일이 지나면 즐겨찾기를 할 수 있어요.', '막힘 안내를 즐겨찾기 말로 담기 단추 옆에 내린다');
    assert.equal(voteGap.noticeCount, 1, '미리보기 안에 안내 문구는 하나다(상태 줄에 같은 말을 반복하지 않는다)');
    assert.ok(voteGap.gap >= -1 && voteGap.gap <= 12, `안내가 담기 단추 바로 아래 있다(거리 ${voteGap.gap}px ≤ 12px)`);
    // 하은 1회차(261116,#728 후속): 새벽(KST 0~9시, UTC 전날)에 담은 순간의 둘러보기 카드 날짜가
    // UTC 절단('2026. 11. 15')으로 나왔다 — Asia/Seoul 시간대 문맥에서 한국 날짜로 보이는지 수치로 단정한다.
    const ctxDate = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', timezoneId: 'Asia/Seoul' });
    await ctxDate.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctxDate.route('**://i.ytimg.com/**', THUMB);
    await ctxDate.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const CROSSING = '2026-11-15T20:00:00.000Z'; // UTC로는 11-15, 한국 시간으로는 11-16 05:00(0~9시 구간)
    await ctxDate.route('**/api/community/shares*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [Object.assign({}, COMMUNITY_CARDS[0], { createdAt: CROSSING, momentCount: 3 })], totalVisible: 1 }) }));
    const pageDate = await ctxDate.newPage();
    await pageDate.goto(`${base}/v41/`, { waitUntil: 'load' });
    await pageDate.waitForTimeout(1200);
    await pageDate.evaluate(() => document.getElementById('community-menu')?.click());
    await pageDate.waitForFunction(() => !!document.getElementById('community-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await pageDate.waitForFunction(() => !!document.querySelector('.community-card-meta')?.textContent.trim(), null, { timeout: 8000 }).catch(() => {});
    await pageDate.waitForTimeout(400);
    const cardDate = await pageDate.evaluate((crossing) => {
      const meta = document.querySelector('.community-card-meta')?.textContent || '';
      const d = new Date(crossing);
      const localToday = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      return { meta, localToday };
    }, CROSSING);
    const utcCut = '2026. 11. 15';
    assert.ok(cardDate.meta.includes(cardDate.localToday.replace(/-/g, '. ')), `새벽 순간의 카드 날짜는 지역(한국) 날짜다 — 실제 "${cardDate.meta}" / 기대 ${cardDate.localToday}`);
    assert.ok(!cardDate.meta.includes(utcCut), `카드 날짜가 UTC 절단(어제)으로 나온다: "${cardDate.meta}"`);
    await pageDate.screenshot({ path: screenAuditCapture('audit-community-date-' + width + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
    await ctxDate.close();
    // #1495(2026-11-27 대표 결정): 둘러보기 소개 물음 창 대신 내 소식 한 줄·공유 판·서재 표시.
    // 새 계정의 쉬운 추가 3번째 저장 뒤 창은 뜨지 않고 떠 있는 공개 안내(#538)도 없다. 대신 내 소식에
    // "'<트리 이름>'에 순간이 3개 모였어요. 둘러보기에 소개할 수 있어요. [소개하기]"가 트리마다 한 줄 생긴다.
    // [소개하기] → discover true·다시 누를 수 없음. 공유 판 맨 위 '둘러보기 소개' 줄과 설명(이름·아이디·이메일 안 보임),
    // 서재 카드의 '둘러보기에 보임' → 그 트리 공유 판. 백필(이미 3개·소개 켜짐) 계정은 줄이 없다. 겹침·잘림 0은 take가 잰다.
    const oembed = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '검사기 시험 영상', author_name: '시험 채널', thumbnail_url: 'https://i.ytimg.com/vi/qaAsk001/hqdefault.jpg' }) });
    const openQuick = async (pageAsk) => {
      if (await pageAsk.evaluate(() => !!document.getElementById('write-panel')?.open)) return;
      // 저장이 끝난 뒤(메뉴 이름이 '＋ 순간 추가'로 돌아온 뒤) 연다 — dirty 가드(explainSaveState)를 피하려는 대기다.
      await pageAsk.waitForFunction(() => document.getElementById('write-menu')?.textContent === '＋ 순간 추가', null, { timeout: 10000 }).catch(() => {});
      await pageAsk.evaluate(() => document.getElementById('write-menu')?.click());
      await pageAsk.waitForFunction(() => !!document.getElementById('quick-url'), null, { timeout: 8000 });
    };
    const quickSave = async (pageAsk, url) => {
      await openQuick(pageAsk);
      await pageAsk.fill('#quick-url', url);
      await pageAsk.click('#quick-submit');
      await pageAsk.waitForTimeout(800);
    };
    const newsRoutes = async (ctxAsk) => {
      await ctxAsk.route('**/api/community/my-news/unread-count*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"unreadCount":0}' }));
      await ctxAsk.route('**/api/community/my-news', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"lines":[]}' }));
    };
    // 떠 있는 알림(토스트)으로 지나간 문장을 모두 모은다 — 공개 안내(#538)가 다시 뜨지 않는지 본다.
    const watchToasts = () => {
      window.__ltToasts = [];
      const start = () => { const t = document.getElementById('toast'); if (!t) return setTimeout(start, 50); new MutationObserver(() => { if (!t.hidden && t.textContent.trim()) window.__ltToasts.push(t.textContent.trim()); }).observe(t, { attributes: true, childList: true, subtree: true, characterData: true }); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    };
    const openNews = async (pageAsk) => {
      await pageAsk.evaluate(() => { const w = document.getElementById('write-panel'); if (w?.open) w.close(); });
      const desktop = await pageAsk.locator('#account-avatar').isVisible();
      await pageAsk.locator(desktop?'#account-avatar':'#mobile-more').click();
      await pageAsk.locator(desktop?'#account-popover':'#header-overflow').waitFor({state:'visible',timeout:5000});
      const count = await pageAsk.evaluate(() => { const c = document.getElementById('account-my-news-count'); return c && !c.hidden ? c.textContent.trim() : ''; });
      await pageAsk.locator(desktop?'#account-my-news':'#header-overflow .lt-my-news-entry').click();
      await pageAsk.waitForFunction(() => !!document.getElementById('my-news-panel')?.open && !document.querySelector('#my-news-list .my-news-loading'), null, { timeout: 8000 });
      return count;
    };
    const closeNews = (pageAsk) => pageAsk.evaluate(() => document.getElementById('my-news-panel')?.close());
    const newsFlow = async (answer) => {
      const ctxAsk = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxAsk.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxAsk.addInitScript(watchToasts);
      await ctxAsk.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await newsRoutes(ctxAsk);
      await ctxAsk.route('**://i.ytimg.com/**', THUMB);
      const discoverPuts = [];
      // 서버처럼 마지막으로 저장한 기록을 돌려준다 — 공유 판을 열 때 셸이 서버 기록을 다시 확인한다.
      let savedState = { version: 1, trees: [] }, savedRevision = 1;
      await ctxAsk.route('**/api/workspace*', (r) => {
        if (r.request().method() === 'PUT') {
          const body = r.request().postDataJSON() || {};
          if (body.state) savedState = body.state;
          savedRevision = Number(body.expectedRevision || 0) + 1;
          return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: savedRevision, subject: '검사기계정' }) });
        }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: savedRevision, state: savedState, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) });
      });
      await ctxAsk.route('**/api/youtube/oembed*', oembed);
      await ctxAsk.route('**/api/trees/*/discover', (r) => {
        if (r.request().method() === 'PUT') { const body = r.request().postDataJSON() || {}; discoverPuts.push(body.discover === true); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'askTree', discover: body.discover === true }) }); }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'askTree', discover: discoverPuts[discoverPuts.length - 1] === true }) });
      });
      // #1813: 소개 줄은 공유되어 공개인 트리에만 남는다 — 저장한 트리를 공유 중·공개로 알려 준다.
      let askTreeId = null;
      await ctxAsk.route('**/api/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: askTreeId ? [{ id: 'askShare', treeId: askTreeId, status: 'active' }] : [], shares: askTreeId ? [{ id: 'askShare', treeId: askTreeId, status: 'active' }] : [], nextCursor: null }) }));
      await ctxAsk.route('**/api/trees/*/visibility', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: askTreeId, visibility: 'public', discover: true }) }));
      const pageAsk = await ctxAsk.newPage();
      await pageAsk.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await pageAsk.waitForTimeout(1200);
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk01');
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk02');
      askTreeId = await pageAsk.evaluate(() => window.LT41?.trees?.[0]?.id || null);
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk03');
      // 3번째 저장의 동기화 뒤: 창 없음·떠 있는 공개 안내 없음, 대신 내 소식에 한 줄(점 숫자 1).
      // 저장이 끝났는지는 머리줄 '저장 안 됨'이 아닌지로 본다(좁은 화면은 단추 글자가 '+'뿐이다).
      await pageAsk.waitForFunction(() => window.LT41?.trees?.[0]?.moments?.length >= 3 && !/저장/.test(document.getElementById('write-menu')?.textContent || ''), null, { timeout: 15000 });
      await pageAsk.waitForTimeout(1500);
      assert.equal(await pageAsk.evaluate(() => document.getElementById('discover-ask')), null, '소개 물음 창은 더 없다');
      // 쉬운 추가 창(write-panel)은 저장 뒤에도 이어 담도록 열려 있다 — 그 밖에 새로 뜬 창이 없어야 한다.
      const openDialogs = await pageAsk.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.id).filter(id => id !== 'write-panel'));
      assert.deepEqual(openDialogs, [], '3번째 저장 뒤 화면을 막는 창이 없다');
      const toasts = await pageAsk.evaluate(() => window.__ltToasts || []);
      assert.ok(!toasts.some(t => t.includes('링크를 받은 사람만')), '떠 있는 공개 안내(#538)를 띄우지 않는다: ' + JSON.stringify(toasts));
      const treeTitle = await pageAsk.evaluate(() => window.LT41.trees[0].title);
      const count = await openNews(pageAsk);
      assert.equal(count, '1', '계정 메뉴 내 소식에 새 줄 1개가 숫자로 보인다');
      const line = pageAsk.locator('#my-news-list [data-discover-line]');
      assert.equal(await line.count(), 1, '내 소식에 소개 줄이 한 줄');
      assert.ok((await line.textContent()).includes("'" + treeTitle + "'에 순간이 3개 모였어요. 둘러보기에 소개할 수 있어요."), await line.textContent());
      const action = line.locator('[data-discover-tree]');
      assert.equal(await action.textContent(), '소개하기');
      const actionBox = await action.boundingBox();
      assert.ok(actionBox && actionBox.height >= 44, '[소개하기] 누름 높이 44px 이상: ' + JSON.stringify(actionBox));
      await take(pageAsk, '내 소식·둘러보기 소개 줄');
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-news-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      if (answer === 'yes') {
        await action.click();
        await pageAsk.waitForFunction(() => !document.querySelector('#my-news-list [data-discover-tree]'), null, { timeout: 8000 });
        assert.deepEqual(discoverPuts, [true], '[소개하기]는 discover true로 저장한다(창의 소개하기와 같은 동작)');
        assert.ok((await line.textContent()).includes('둘러보기에 소개했어요'), '소개한 뒤에는 다시 누를 수 없는 표시로 바뀐다');
      } else assert.deepEqual(discoverPuts, [], '누르지 않으면 저장하지 않는다(기본은 링크를 받은 사람만)');
      await closeNews(pageAsk);
      return { ctxAsk, pageAsk, discoverPuts, treeTitle };
    };
    const addFourth = async (pageAsk) => {
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk09');
      await pageAsk.waitForTimeout(1500);
      assert.deepEqual(await pageAsk.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.id).filter(id => id !== 'write-panel')), [], '4번째 저장 뒤에도 창이 없다');
      await openNews(pageAsk);
      assert.equal(await pageAsk.locator('#my-news-list [data-discover-line]').count(), 1, '같은 트리에는 한 줄만(다시 남기지 않는다)');
      await closeNews(pageAsk);
    };
    const shelfBadge = async (pageAsk) => {
      await pageAsk.evaluate(() => document.querySelector('[data-view="track32-bookshelf.html"]')?.click());
      await pageAsk.waitForFunction(() => { const f = document.getElementById('view'); try { return !f.hidden && f.contentWindow.location.pathname.endsWith('/track32-bookshelf.html') && !!f.contentDocument.querySelector('#shelfRail .book-card'); } catch { return false; } }, null, { timeout: 15000 });
      await pageAsk.waitForTimeout(800);
      return pageAsk.frameLocator('#view').locator('#shelfRail .book-card .book-discover');
    };
    const noAsk = await newsFlow('no');
    await addFourth(noAsk.pageAsk);
    {
      const { ctxAsk, pageAsk, discoverPuts } = noAsk;
      // 서재: 소개하지 않은 트리에는 아무 표시가 없다. 공유 판은 원래처럼 첫 화면 위에서 잰다.
      assert.equal(await (await shelfBadge(pageAsk)).count(), 0, '소개 안 된 트리는 서재 카드에 표시가 없다');
      await pageAsk.evaluate(() => document.querySelector('.app-header .brand')?.click());
      await pageAsk.waitForFunction(() => { const f = document.getElementById('view'); try { return !f.hidden && /home/.test(f.contentWindow.location.pathname) && f.contentDocument.readyState === 'complete'; } catch { return false; } }, null, { timeout: 15000 });
      await pageAsk.waitForTimeout(800);
      // 공유 판: '둘러보기 소개' 줄이 공개 설정의 맨 위이고, 설명이 바로 아래(이름·아이디·이메일 안 보임).
      await pageAsk.evaluate(() => document.getElementById('share-menu')?.click());
      await pageAsk.waitForFunction(() => !!document.getElementById('share-panel')?.open, null, { timeout: 8000 }).catch(() => {});
      await pageAsk.waitForFunction(() => (document.getElementById('share-disc-off')?.getAttribute('aria-checked')||'')==='true', null, { timeout: 8000 });
      await pageAsk.waitForTimeout(400);
      const layout = await pageAsk.evaluate(() => {
        const rows = [...document.querySelectorAll('#share-panel .share-visibility .share-visibility-row-2')];
        const note = document.getElementById('share-discover-note');
        return { firstHasDiscover: !!rows[0]?.querySelector('#share-disc-on'), note: note?.textContent || '', noteAfterFirst: !!note && rows[0]?.compareDocumentPosition(note) === Node.DOCUMENT_POSITION_FOLLOWING && (!rows[1] || note.compareDocumentPosition(rows[1]) === Node.DOCUMENT_POSITION_FOLLOWING) };
      });
      assert.equal(layout.firstHasDiscover, true, "공유 판 공개 설정의 첫 줄이 '둘러보기 소개'다");
      assert.ok(layout.noteAfterFirst, '설명은 둘러보기 소개 줄 바로 아래다');
      assert.ok(layout.note.includes('이름·아이디·이메일은 어디에도 보이지 않아요'), '이름·아이디·이메일 안내는 공유 판 설명에 있다: ' + layout.note);
      const box = () => pageAsk.evaluate(() => ({ off: document.getElementById('share-disc-off')?.getAttribute('aria-checked')||'', on: document.getElementById('share-disc-on')?.getAttribute('aria-checked')||'' }));
      const before = await box();
      assert.equal(before.off, 'true', '소개하지 않은 트리는 공유 판에서 안 함이 선택'); assert.equal(before.on, 'false');
      // 261117 고객 의견: '공개되는 범위' 문구가 줄바꿈돼도 겹침 0 — 문구 자리로 스크롤한 뒤에도 잰다.
      await pageAsk.evaluate(() => document.querySelector('.share-warning')?.scrollIntoView({ block: 'center' }));
      await pageAsk.waitForTimeout(300);
      await take(pageAsk, '공유 판·소개 꺼짐');
      await pageAsk.evaluate(() => document.querySelector('#share-panel .share-visibility')?.scrollIntoView({ block: 'center' }));
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-panel-off-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      await pageAsk.evaluate(() => document.getElementById('share-disc-on')?.click());
      await pageAsk.waitForFunction(() => (document.getElementById('share-disc-on')?.getAttribute('aria-checked')||'')==='true', null, { timeout: 8000 });
      assert.deepEqual(discoverPuts, [true], '공유 판 스위치(소개 켜기)도 discover PUT으로 저장한다');
      await pageAsk.waitForTimeout(400);
      const after = await box();
      assert.equal(after.on, 'true', '켜짐 뒤 소개가 선택'); assert.equal(after.off, 'false');
      await pageAsk.evaluate(() => document.querySelector('.share-warning')?.scrollIntoView({ block: 'center' }));
      await pageAsk.waitForTimeout(300);
      await take(pageAsk, '공유 판·소개 켜짐');
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-panel-on-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      await pageAsk.evaluate(() => document.getElementById('share-panel')?.close());
      // 공유 판에서 켠 뒤 내 소식의 줄도 같은 상태(다시 누를 수 없음)를 말한다.
      await openNews(pageAsk);
      assert.equal(await pageAsk.locator('#my-news-list [data-discover-tree]').count(), 0, '공유 판에서 켠 트리의 소개 줄은 단추가 없다');
      await closeNews(pageAsk);
      // 서재: 소개된 트리만 '둘러보기에 보임' 표시 → 누르면 그 트리 공유 판.
      const badge = await shelfBadge(pageAsk);
      await badge.first().waitFor({ state: 'visible', timeout: 8000 });
      assert.equal(await badge.count(), 1, '소개된 트리의 서재 카드에 표시가 하나');
      const mark = pageAsk.frameLocator('#view').locator('#shelfRail .book-card .book-cover .book-discover-mark');
      assert.equal(await mark.count(), 1, '보이는 표시는 표지 안에 하나');
      // 대표 결정 B: 넓은 표지는 '둘러보기에 보임', 한 줄이 안 들어가는 좁은 표지(390)는 '공개'+눈 아이콘. 두 줄 접기는 없다.
      assert.equal((await mark.first().evaluate(e => e.innerText)).trim(), width === 390 ? '공개' : '둘러보기에 보임', '표시 글자');
      if (width === 390) assert.equal(await mark.first().locator('.mark-short svg').count(), 1, '좁은 표지의 짧은 표시는 눈 아이콘을 같이 쓴다');
      assert.equal(await badge.first().getAttribute('aria-label'), (await badge.first().evaluate(e => e.closest('.book-card').querySelector('.book-cover .cover-title, .book-cover .cover-name-band')?.textContent || '')).trim() + ' 둘러보기에 보임, 공유 판 열기', '단추 읽기 이름');
      const geo = await mark.first().evaluate(e => { const r = e.getBoundingClientRect(), c = e.closest('.book-cover').getBoundingClientRect(), b = e.closest('.book-card').querySelector('.book-discover').getBoundingClientRect(), s = getComputedStyle(e, '::after'); return { font: parseFloat(getComputedStyle(e).fontSize), lineH: parseFloat(getComputedStyle(e).lineHeight), h: e.offsetHeight, share: r.height / c.height, inL: r.left - c.left, inT: r.top - c.top, inR: c.right - r.right, inB: c.bottom - r.bottom, hitH: e.offsetHeight + Math.max(0, -parseFloat(s.top || '0')) + Math.max(0, -parseFloat(s.bottom || '0')), topHit: document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === e, covers: b.left <= r.left + 1 && b.right >= r.right - 1 && b.top <= r.top + 16 && b.bottom >= r.bottom - 1 }; });
      assert.ok(geo.h <= geo.lineH + 6, '표시는 한 줄이다: ' + JSON.stringify(geo));
      assert.ok(geo.share <= 0.15, '표시는 표지 높이의 15% 이하: ' + JSON.stringify(geo));
      assert.ok(geo.font >= 13, '표시 글자 13px 이상(#548 단추 기준): ' + geo.font);
      assert.ok(geo.inL >= 7 && geo.inL <= 10 && geo.inT >= 7 && geo.inT <= 10, '표시는 표지 테두리 안 왼쪽 위(안쪽 8px): ' + JSON.stringify(geo));
      assert.ok(geo.inR >= 7 && geo.inB >= 7, '표시는 표지 밖으로 걸치지 않는다(오른쪽·아래도 안쪽 8px 이상): ' + JSON.stringify(geo));
      assert.ok(geo.hitH >= 44, '누름 영역 44px 이상: ' + JSON.stringify(geo));
      assert.ok(geo.topHit, '표시 가운데를 누르면 표시가 받는다(책 열기 단추가 아니다): ' + JSON.stringify(geo));
      assert.ok(geo.covers, '키보드 단추의 자리가 보이는 표시와 같다(초점 위치): ' + JSON.stringify(geo));
      await take(pageAsk, '서재·둘러보기에 보임');
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-shelf-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      // 키보드: 단추에 초점을 두고 Enter → 공유 판. 닫은 뒤 마우스로 표시를 눌러도 같은 공유 판.
      await badge.first().focus();
      await pageAsk.keyboard.press('Enter');
      await pageAsk.waitForFunction(() => !!document.getElementById('share-panel')?.open, null, { timeout: 8000 });
      await pageAsk.evaluate(() => document.getElementById('share-panel')?.close());
      await pageAsk.waitForFunction(() => !document.getElementById('share-panel')?.open, null, { timeout: 8000 });
      // 공유 판을 열 때 셸이 그 트리로 바꾸면 서재가 다른 판(#view-next)에 다시 뜬다 — 지금 보이는 판에서 표시를 찾는다.
      const markNow = pageAsk.frameLocator('#view:not([hidden]), #view-next:not([hidden])').locator('#shelfRail .book-card .book-cover .book-discover-mark').first();
      await markNow.waitFor({ state: 'visible', timeout: 15000 });
      await markNow.click();
      await pageAsk.waitForFunction(() => !!document.getElementById('share-panel')?.open, null, { timeout: 8000 });
      assert.equal(await pageAsk.evaluate(() => document.getElementById('share-disc-on')?.getAttribute('aria-checked')), 'true', '표시를 누르면 그 트리 공유 판(소개 켜짐)이 열린다');
      await ctxAsk.close();
    }
    const yesAsk = await newsFlow('yes');
    await addFourth(yesAsk.pageAsk);
    assert.equal(await (await shelfBadge(yesAsk.pageAsk)).count(), 1, '[소개하기]로 소개한 트리도 서재 카드에 표시가 생긴다');
    await yesAsk.ctxAsk.close();
    // 백필 계정(이미 3개·소개 켜짐) — 소개 줄이 생기지 않는다.
    {
      const ctxBack = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxBack.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxBack.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await newsRoutes(ctxBack);
      await ctxBack.route('**://i.ytimg.com/**', THUMB);
      const now = '2026-11-16T09:00:00.000Z';
      const moments = [1, 2, 3].map((i) => ({ id: 'bm' + i, parentId: i === 1 ? null : 'bm' + (i - 1), links: [], createdAt: now, updatedAt: now, url: 'https://www.youtube.com/watch?v=qaBack00' + i, title: '백필 순간 ' + i, note: '', emotion: '', date: '2026-11-1' + (2 + i) }));
      await ctxBack.route('**/api/workspace*', (r) => {
        if (r.request().method() === 'PUT') { const body = r.request().postDataJSON() || {}; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: Number(body.expectedRevision || 0) + 1, subject: '검사기계정' }) }); }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 2, state: { version: 1, trees: [{ id: 'askBackTree', subject: '검사기 트리', title: '검사기 트리 제목', createdAt: now, updatedAt: now, coverMomentId: '', moments }] }, subject: '검사기계정', writeSubjectBound: true, savedAt: now }) });
      });
      await ctxBack.route('**/api/youtube/oembed*', oembed);
      await ctxBack.route('**/api/trees/*/discover', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'askBackTree', discover: true }) }));
      const pageBack = await ctxBack.newPage();
      await pageBack.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await pageBack.waitForTimeout(1200);
      await quickSave(pageBack, 'https://www.youtube.com/watch?v=qaBack09');
      await pageBack.waitForTimeout(1500);
      assert.deepEqual(await pageBack.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.id).filter(id => id !== 'write-panel')), [], '백필(이미 소개 켜진) 계정은 창 없이 지나간다');
      await openNews(pageBack);
      assert.equal(await pageBack.locator('#my-news-list [data-discover-line]').count(), 0, '백필(이미 소개 켜진) 계정은 소개 줄이 없다');
      await ctxBack.close();
    }
    await ctxDate.close();
    // 꼬리표 직접 붙이기(261116 대표 지적) — 제안이 없는 영상을 담은 직후의 꼬리표 줄.
    // 접힘·오류 0이 기본, [직접 붙이기]로 한 줄 펼침(44px 같은 높이·예시 placeholder·개발 용어 없음),
    // 빈 값으로 붙이면 오류 한 줄, 'ILLIT'을 붙이면 방금 담은 순간에 '가수:ILLIT' 저장(#742와 같은 순간 id).
    {
      const ctxTag = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxTag.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxTag.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctxTag.route('**://i.ytimg.com/**', THUMB);
      const tagSaves = []; // keywords가 담긴 순간 기록({ momentId, keywords })
      const putMoments = []; // 회차별 그림 기록 — 회차 1의 순간과 회차 2의 순간 id를 가른다
      await ctxTag.route('**/api/workspace*', (r) => {
        if (r.request().method() === 'PUT') {
          const body = r.request().postDataJSON() || {};
          const moments = [];
          for (const tree of body.state?.trees || []) for (const m of tree.moments || []) moments.push(m.id);
          putMoments.push(moments);
          for (const tree of body.state?.trees || []) for (const m of tree.moments || []) {
            if (Array.isArray(m.keywords) && m.keywords.length) tagSaves.push({ momentId: m.id, keywords: [...m.keywords] });
          }
          return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: Number(body.expectedRevision || 0) + 1, subject: '검사기계정' }) });
        }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) });
      });
      await ctxTag.route('**/api/youtube/oembed*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '헤어지자고? #shorts', author_name: '시험 채널' }) }));
      await ctxTag.route('**/api/trees/*/discover', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'tagTree', discover: false }) }));
      const pageTag = await ctxTag.newPage();
      await pageTag.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await pageTag.waitForTimeout(1200);
      const quickSaveOnce = async (n) => {
        await pageTag.evaluate(() => document.getElementById('write-menu')?.click());
        await pageTag.waitForFunction(() => !!document.getElementById('quick-url'), null, { timeout: 8000 });
        await pageTag.fill('#quick-url', 'https://www.youtube.com/watch?v=qaTag00' + n);
        await pageTag.click('#quick-submit');
        await pageTag.waitForTimeout(900);
      };
      await quickSaveOnce(1);
      await quickSaveOnce(2); // 같은 창에서 연속 담기 — 꼬리표 줄은 방금 담은(두 번째) 순간을 가리킨다
      await pageTag.waitForFunction(() => !!document.querySelector('#quick-tagline .lt-tagline'), null, { timeout: 10000 });
      // 접힘 기본: 오류 0·입력 줄 없음·안내+[직접 붙이기]. 개발 용어('종류'·'값')는 처음부터 없다.
      const folded = await pageTag.evaluate(() => {
        const err = document.querySelector('#quick-tagline .lt-tagline-error');
        return {
          errorHidden: !err || err.hidden,
          row: !!document.querySelector('#quick-tagline .lt-tagline-kind'),
          toggle: !!document.querySelector('#quick-tagline .lt-tagline-toggle'),
          text: (document.querySelector('#quick-tagline')?.textContent || '').replace(/\\s+/g, ' ').trim()
        };
      });
      assert.equal(folded.errorHidden, true, '처음 상태에 오류가 없다');
      assert.equal(folded.row, false, '직접 입력 칸은 접혀 있다');
      assert.equal(folded.toggle, true, '[직접 붙이기]만 보인다');
      assert.ok(folded.text.includes('가수·노래를 붙여 두면 나중에 저절로 묶여요'), '제안이 없을 때는 안내 한 줄이 보인다 — 실제 "' + folded.text + '"');
      assert.ok(!/종류|꼬리표 값/.test(folded.text), '접힌 말에 개발 용어가 없다 — 실제 "' + folded.text + '"');
      await take(pageTag, '꼬리표 직접 붙이기');
      await pageTag.screenshot({ path: screenAuditCapture('tagline-after-folded-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-toggle')?.click());
      await pageTag.waitForFunction(() => !!document.querySelector('#quick-tagline .lt-tagline-kind'), null, { timeout: 8000 });
      await pageTag.waitForTimeout(300);
      // 펼침: 세 요소 높이 같음(44px)·placeholder 예시·개발 용어 0.
      const open = await pageTag.evaluate(() => {
        const els = ['.lt-tagline-kind', '.lt-tagline-value', '.lt-tagline-add'].map((sel) => document.querySelector('#quick-tagline ' + sel));
        const hs = els.map((el) => Math.round(el.getBoundingClientRect().height));
        const value = document.querySelector('#quick-tagline .lt-tagline-value');
        return { hs, placeholder: value?.placeholder || '', text: (document.querySelector('#quick-tagline')?.textContent || '').replace(/\\s+/g, ' ').trim() };
      });
      assert.ok(open.hs.every((h) => h >= 44) && (Math.max(...open.hs) - Math.min(...open.hs)) <= 1, '펼친 세 요소의 높이가 같다(44px) — 실제 ' + JSON.stringify(open.hs));
      assert.equal(open.placeholder, '예: 좋아하는 가수', '가수 갈래의 예시는 특정 실명 없이 뜻만 알린다(261117 고객 의견)');
      // 갈래 없음('그냥 단어로')은 문장 꼬리표의 예시로 — 실명이 아닌 흔한 말로. 본 뒤 갈래는 가수로 되돌린다(뒤 저장 시험이 '가수:값'을 본다).
      const wordPlaceholder = await pageTag.evaluate(() => {
        const sel = document.querySelector('#quick-tagline .lt-tagline-kind');
        if (!sel) return null;
        sel.value = '';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        const placeholder = document.querySelector('#quick-tagline .lt-tagline-value')?.placeholder || '';
        sel.value = 'artist';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return placeholder;
      });
      assert.equal(wordPlaceholder, '예: 입덕 순간, 무대, 직캠', '갈래 없음의 예시는 문장 꼬리표 예시로 보인다');
      assert.ok(!/종류|꼬리표 값/.test(open.text), '펼친 말에도 개발 용어가 없다 — 실제 "' + open.text + '"');
      await pageTag.screenshot({ path: screenAuditCapture('tagline-after-open-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      // 빈 값으로 [붙이기] → 오류 한 줄(칸 바로 아래).
      await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-add')?.click());
      await pageTag.waitForFunction(() => { const e = document.querySelector('#quick-tagline .lt-tagline-error'); return !!e && !e.hidden; }, null, { timeout: 8000 });
      const errText = await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-error')?.textContent || '');
      assert.equal(errText, '붙일 내용을 적어 주세요.', '빈 값 오류는 눌렀을 때만 한 줄로 보인다');
      await take(pageTag, '꼬리표 직접 붙이기');
      await pageTag.screenshot({ path: screenAuditCapture('tagline-after-error-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      // 'ILLIT' 붙이기 → 방금 담은 순간에 '가수:ILLIT' 저장(첫 순간이 아니다 — #742와 같은 순간 id).
      await pageTag.fill('#quick-tagline .lt-tagline-value', 'ILLIT');
      await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-add')?.click());
      await pageTag.waitForFunction(() => { const c = [...document.querySelectorAll('#quick-tagline .lt-tag-chip.is-confirmed')]; return c.some((x) => x.textContent.includes('ILLIT')); }, null, { timeout: 10000 });
      await pageTag.waitForTimeout(1200); // 저장 PUT까지
      const firstRound = putMoments[0] || [], secondRound = putMoments[putMoments.length - 1] || [];
      const addedNow = secondRound.find((id) => !firstRound.includes(id));
      assert.ok(addedNow, '두 번째 담기에서 새 순간 id를 가린다 — ' + JSON.stringify({ firstRound, secondRound }));
      const save = tagSaves[tagSaves.length - 1];
      assert.ok(save && save.momentId === addedNow, '꼬리표는 방금 담은 순간에 저장된다(#742와 같은 순간 id) — 실제 ' + JSON.stringify(save));
      assert.deepEqual(save.keywords, ['가수:ILLIT'], '갈래와 값을 붙여 저장한다');
      await ctxTag.close();
    }
    await page4.keyboard.press('Escape');    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(300);
    await page4.evaluate(() => document.getElementById('feedback-panel').showModal());
    await page4.waitForTimeout(400);
    await take(page4, '의견 창·보내기 전');
    await page4.selectOption('#feedback-category', 'bug');
    await page4.fill('#feedback-body', '화면 공통 검사기 시험 문장입니다');
    await page4.click('#feedback-send');
    await page4.waitForFunction(() => !document.getElementById('feedback-done')?.hidden, null, { timeout: 8000 });
    await page4.waitForTimeout(300);
    await take(page4, '의견 창·보낸 뒤');
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(400);
    // #638: 새 소식 펼침 — 펼친 새 소식 목록에서 겹침·작은 글자가 0인지.
    await page4.evaluate(() => document.getElementById('updates-link')?.click());
    await page4.waitForFunction(() => !!document.getElementById('updates-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.waitForTimeout(500);
    const footerWhileOpen = await page4.evaluate(() => {
      const links = document.querySelector('.home-links'), card = document.getElementById('updates-card'), fab = document.getElementById('mobile-add');
      const foot = document.querySelector('#updates-panel .updates-foot');
      const text = document.querySelector('#updates-panel .updates-version');
      const box = (el) => { const r = el?.getBoundingClientRect(); return r && { width: r.width, height: r.height }; };
      return { linksDisplay: links && getComputedStyle(links).display, links: box(links), card: box(card), fab: box(fab), foot: box(foot), text: box(text) };
    });
    assert.equal(footerWhileOpen.linksDisplay, 'none', `창이 열리면 아래 링크 줄을 숨긴다: ${JSON.stringify(footerWhileOpen)}`);
    assert.equal(footerWhileOpen.links?.width, 0, `창이 열리면 아래 링크 줄의 화면 폭이 0이다: ${JSON.stringify(footerWhileOpen)}`);
    assert.ok(footerWhileOpen.foot?.width > 0 && footerWhileOpen.text?.width > 0, `새 소식 창 감사 대상(닫기 줄·본문)이 화면에 있다: ${JSON.stringify(footerWhileOpen)}`);
    await take(page4, '새 소식 펼침');
    // #638: '새로워진 것'·'고친 것' 제목은 한 버전에 한 번 — 출처 묶음마다 되풀이되지 않는다(수치로 판정).
    const repeats = await page4.evaluate(() => {
      const out = [];
      for (const v of document.querySelectorAll('.updates-version')) {
        const counts = new Map();
        for (const h of v.querySelectorAll('.updates-kind h3')) counts.set(h.textContent.trim(), (counts.get(h.textContent.trim()) || 0) + 1);
        for (const [t, n] of counts) if (n > 1) out.push(`${v.getAttribute('data-updates-version')} 버전 "${t}" ${n}번`);
      }
      return out;
    });
    for (const r of repeats) rows.push({ 항목: '되풀이', 줄: `새 소식 펼침 제목 되풀이 ${r} · ${width}·${theme}` });
    // 새 소식 창 닫기 규칙(2026-11-16 대표 지적): 머리 고정 ×(aria-label '닫기')·맨 아래 '닫기'·Esc.
    // 비모달이라 열린 채 위 메뉴를 누르면 창이 닫히고 이동한다(아래 겹친 창 닫기에서 같이 잰다).
    const closeTop = await page4.evaluate(() => {
      const close = document.querySelector('#updates-panel .panel-heading .close');
      if (!close) return null;
      const r = close.getBoundingClientRect();
      return { label: close.getAttribute('aria-label'), visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight };
    });
    assert.deepEqual(closeTop, { label: '닫기', visible: true }, '새 소식 창 머리의 닫기 ×가 스크롤과 무관하게 보이고 aria-label은 닫기다');
    await page4.evaluate(() => { const p = document.getElementById('updates-panel'); if (p) p.scrollTop = p.scrollHeight; });
    await page4.waitForTimeout(300);
    const closeBottom = await page4.evaluate(() => {
      const rows = [...document.querySelectorAll('#updates-panel .updates-foot button')];
      const bottom = rows[rows.length - 1];
      if (!bottom) return null;
      const r = bottom.getBoundingClientRect();
      return { text: bottom.textContent.trim(), visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight };
    });
    assert.deepEqual(closeBottom, { text: '닫기', visible: true }, '새 소식 창 맨 아래에도 닫기가 보인다');
    await take(page4, '새 소식 닫기 버튼');
    // 겹친 창 닫기(2026-11-16 대표 지적): 새 소식(비모달) 위에 또 창(설정·모달)을 띄우고 Esc →
    // 맨 위 창 하나만 닫힌다(설정 닫힘·새 소식은 남음) → Esc 한 번 더 → 새 소식 닫힘.
    // (#1092부터 둘러보기는 창이 아니라 서재·책·보드·지도와 같은 화면이다 — Esc·바깥 누름으로 닫히지 않으므로,
    //  겹친 창 시험은 맨 위 모달로 설정 창을 띄운다.)
    // 머리 메뉴(공유 목록 단추)는 '창이 열린 채 누르면 창 닫고 이동' 규칙의 대상이라, 겹친 창 시험은 메뉴를 거치지 않고 직접 띄운다.
    await page4.evaluate(() => document.getElementById('account-settings')?.showModal());
    await page4.waitForFunction(() => !!document.getElementById('account-settings')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(500);
    const afterFirst = await page4.evaluate(() => ({ settings: !!document.getElementById('account-settings')?.open, updates: !!document.getElementById('updates-panel')?.open }));
    assert.deepEqual(afterFirst, { settings: false, updates: true }, 'Esc 1회는 맨 위 창(설정) 하나만 닫는다 — 새 소식은 남는다');
    await take(page4, '겹친 창 닫기');
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(500);
    const afterSecond = await page4.evaluate(() => ({ updates: !!document.getElementById('updates-panel')?.open }));
    assert.deepEqual(afterSecond, { updates: false }, 'Esc 2회차에 새 소식 창이 닫힌다(맨 위 창 하나 규칙)');
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(400);
    // #638: 내 의견 목록 — 가짜 게시물로 상태 말·출처 묶음이 그려진 목록을 검사한다.
    await page4.evaluate(() => document.getElementById('account-my-posts')?.onclick?.());
    await page4.waitForFunction(() => !!document.getElementById('myposts-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.waitForTimeout(500);
    // #678 후속(회차 지적): 내 의견 머리 줄에 운영센터와 같은 의견 번호(#N)가 작게 보인다.
    const nos = await page4.evaluate(() => [...document.querySelectorAll('.myposts-no')].map((n) => n.textContent.trim()));
    assert.deepEqual(nos, ['#1', '#2', '#3', '#4', '#5'], '게시물마다 의견 번호(#N)가 보인다');
    await take(page4, '내 의견 목록');
    // #678 후속 B: 내 덧붙임 고치기 열림 — 고치기를 눌러 입력칸이 열린 자리. 내 덧붙임에만 단추가 있고
    // 고친 덧붙임에는 (고침) 표시가 붙으며, 운영센터 답변에는 단추가 없는 것까지 한 화면에서 본다.
    const editButtons = await page4.locator('.myposts-reply-btn[data-reply-edit]').count();
    assert.equal(editButtons, 2, '내 덧붙임 둘에만 고치기 단추가 있다(운영센터 답변에는 없다)');
    assert.equal(await page4.locator('.myposts-reply-edited').count(), 1, '고친 덧붙임에 (고침) 표시가 하나 있다');
    // 단추는 덧붙임 머리 줄 안에 있고, 겉모양은 작아도 누름 영역은 44px 이상이다(수치로 판정).
    const buttons = await page4.evaluate(() => {
      const list = [...document.querySelectorAll('.myposts-reply-head .myposts-reply-btn')];
      const rects = list.map(b => b.getBoundingClientRect());
      return { count: list.length, inHead: list.every(b => b.closest('.myposts-reply-head')), minH: Math.round(Math.min(...rects.map(r => r.height))), minW: Math.round(Math.min(...rects.map(r => r.width))) };
    });
    assert.equal(buttons.count, 4, '고치기·지우기 단추 네 개(내 덧붙임 둘)가 모두 머리 줄 안에 있다');
    assert.equal(buttons.inHead, true, '단추의 부모는 덧붙임 머리 줄이다');
    assert.ok(buttons.minH >= 44 && buttons.minW >= 44, `누름 영역 44px 이상(최소 ${buttons.minW}×${buttons.minH}px)`);
    await page4.locator('.myposts-reply-btn[data-reply-edit]').first().click();
    // 고치기 중에는 원래 덧붙임 카드가 숨는다(같은 글이 두 번 보이지 않게).
    await page4.waitForFunction(() => !!document.querySelector('.myposts-reply-edit input'), null, { timeout: 8000 });
    await page4.waitForTimeout(400);
    const editState = await page4.evaluate(() => {
      const editInput = document.querySelector('.myposts-reply-edit input');
      const hiddenBoxes = [...document.querySelectorAll('.myposts-reply')].filter(b => b.hidden);
      return { open: Boolean(editInput), hiddenCount: hiddenBoxes.length };
    });
    assert.equal(editState.open, true, '고치기 입력칸이 열려 있다');
    assert.equal(editState.hiddenCount, 1, '고치는 덧붙임 카드 하나가 숨는다');
    await take(page4, '내 의견 덧붙임 고치기 열림');
    await ctx4.close();
    }

    if (auditSelected('common')) {
    // 2026-11-17: 운영센터 '한눈에' — 숫자 4장·할 일 3장이 1440·1920에서 각각 한 줄, 390은 줄바꿈(가로 넘침 0),
    // 모든 카드가 같은 누름 모양(role·tabindex·44px 이상)이고, 탭이 있는 카드는 그 탭을 조건으로 열며
    // 탭이 없는 카드는 내역을 펼친다(다시 누르면 접힘). 관리자 세션은 가짜 API(응답 모형)로 만든다.
    const ctxAdm = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctxAdm.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctxAdm.route('**://i.ytimg.com/**', THUMB);
    await ctxAdm.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctxAdm.route('**/api/admin/session', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true, role: 'admin' }) }));
    await ctxAdm.route('**/api/admin/feedback', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [
      { id: 'f1', kind: 'opinion', status: 'received', replyCount: 0, createdAt: '2026-11-14T09:00:00.000Z', displayTitle: '꼬리표가 안 붙어요', issueNumber: 741 },
      { id: 'f2', kind: 'opinion', status: 'fixed', replyCount: 2, createdAt: '2026-11-13T09:00:00.000Z', displayTitle: '편집 창 꼬리표', issueNumber: 736 },
      { id: 'f3', kind: 'journal', status: 'reviewing', replyCount: 0, createdAt: '2026-11-12T09:00:00.000Z', displayTitle: '오늘 사용 일지', issueNumber: null }
    ] }) }));
    await ctxAdm.route('**/api/admin/journals', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, journals: [] }) }));
    await ctxAdm.route('**/api/community/admin/reports', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reports: [
      { id: 'r1', status: 'open', reason: '시험 신고', shareId: 'share-1', createdAt: '2026-11-14T10:00:00.000Z', hidden: false }
    ] }) }));
    await ctxAdm.route('**/api/admin/stats', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stats: {
      checkedAt: '2026-11-16T00:00:00.000Z', window: { days: 7, since: '2026-11-09T00:00:00.000Z' },
      accounts: { total: 8, real: 2, aiTester: 4, tester: 2, new: { total: 3, real: 1, aiTester: 1, tester: 1 } },
      trees: { total: 9, real: 4, aiTester: 3, tester: 2, titles: ['가을 노래', '겨울 산책', '봄의 기록'], public: { total: 3, real: 2, aiTester: 1, tester: 0, titles: ['가을 노래', '봄의 기록'] }, featured: { total: 1, real: 1, aiTester: 0, tester: 0, titles: ['가을 노래'] } },
      moments: { total: 40, real: 21, aiTester: 12, tester: 7, new: { total: 6, real: 3, aiTester: 2, tester: 1 } }
    } }) }));
    await ctxAdm.route('**://api.github.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ number: 736, title: '시험 이슈', state: 'open' }) }));
    const pageAdm = await ctxAdm.newPage();
    await pageAdm.goto(`${base}/admin.html`, { waitUntil: 'load' });
    await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-stats .lt-stat').length === 4 && document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 3, null, { timeout: 20000 });
    await pageAdm.waitForTimeout(400);
    const adminCards = await pageAdm.evaluate(() => {
      const stat = [...document.querySelectorAll('.lt-stats .lt-stat')];
      const todo = [...document.querySelectorAll('.lt-ov-cards .lt-ov-card')];
      const all = [...stat, ...todo];
      const rects = all.map((el) => el.getBoundingClientRect());
      const flat = (el) => el.textContent.replace(/\s+/g, ' ').trim();
      return {
        statCount: stat.length, todoCount: todo.length,
        statTops: [...new Set(stat.map((el) => Math.round(el.getBoundingClientRect().top)))],
        todoTops: [...new Set(todo.map((el) => Math.round(el.getBoundingClientRect().top)))],
        minW: Math.round(Math.min(...rects.map((r) => r.width))), minH: Math.round(Math.min(...rects.map((r) => r.height))),
        roles: all.map((el) => el.getAttribute('role')), tabs: all.map((el) => el.getAttribute('tabindex')),
        cursors: [...new Set(all.map((el) => getComputedStyle(el).cursor))],
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        firstStatText: flat(stat[0]),
        treeCardText: flat(stat.find((el) => el.dataset.statToggle === 'public-trees'))
      };
    });
    assert.equal(adminCards.statCount, 4, '전체 숫자 카드 4개');
    assert.equal(adminCards.todoCount, 3, '처리할 일 카드 3개');
    if (width >= 1440) {
      assert.equal(adminCards.statTops.length, 1, `전체 숫자 카드가 한 줄이다(카드 위 좌표 ${JSON.stringify(adminCards.statTops)})`);
      assert.equal(adminCards.todoTops.length, 1, `처리할 일 카드가 한 줄이다(카드 위 좌표 ${JSON.stringify(adminCards.todoTops)})`);
    }
    assert.equal(adminCards.overflow, 0, `운영센터 가로 넘침 0(실제 ${adminCards.overflow}px)`);
    assert.ok(adminCards.minH >= 44 && adminCards.minW >= 44, `카드 누름 영역 44px 이상(최소 ${adminCards.minW}×${adminCards.minH}px)`);
    assert.deepEqual(adminCards.roles, Array(7).fill('button'), '모든 카드가 role=button이다');
    assert.deepEqual(adminCards.tabs, Array(7).fill('0'), '모든 카드가 tabindex=0이다(키보드로 연다)');
    assert.deepEqual(adminCards.cursors, ['pointer'], `모든 카드가 같은 누름 모양(커서 ${JSON.stringify(adminCards.cursors)})`);
    // 숫자 뜻: 큰 숫자가 '실제 고객'이고, 전체 = 실제 + AI + 시험을 카드 안에 함께 적는다.
    assert.ok(adminCards.firstStatText.includes('실제 고객'), `큰 숫자가 무엇을 세는지 카드 안에 적는다(실측: ${adminCards.firstStatText})`);
    assert.ok(adminCards.firstStatText.includes('전체 8') && adminCards.firstStatText.includes('AI 4') && adminCards.firstStatText.includes('시험 2'), `전체 = 실제+AI+시험을 함께 적는다(실측: ${adminCards.firstStatText})`);
    assert.ok(adminCards.treeCardText.includes('전체 3'), `공개 트리 카드도 전체를 함께 적는다(실측: ${adminCards.treeCardText})`);
    await take(pageAdm, '운영센터 한눈에');

    // 1920에서도 두 묶음이 각각 한 줄이다(#743 대표 요청).
    if (width >= 1440) {
      await pageAdm.setViewportSize({ width: 1920, height: 1080 });
      await pageAdm.waitForTimeout(400);
      const wide = await pageAdm.evaluate(() => ({
        statTops: [...new Set([...document.querySelectorAll('.lt-stats .lt-stat')].map((el) => Math.round(el.getBoundingClientRect().top)))],
        todoTops: [...new Set([...document.querySelectorAll('.lt-ov-cards .lt-ov-card')].map((el) => Math.round(el.getBoundingClientRect().top)))],
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      }));
      assert.equal(wide.statTops.length, 1, `1920 전체 숫자 한 줄(실측 ${JSON.stringify(wide.statTops)})`);
      assert.equal(wide.todoTops.length, 1, `1920 처리할 일 한 줄(실측 ${JSON.stringify(wide.todoTops)})`);
      assert.equal(wide.overflow, 0, `1920 가로 넘침 0(실제 ${wide.overflow}px)`);
      await pageAdm.setViewportSize({ width, height });
      await pageAdm.waitForTimeout(300);
    }

    // 탭이 없는 카드(전체 숫자)는 내역이 펼쳐지고, 다시 누르면 접힌다. Enter로도 열린다.
    const expand = await pageAdm.evaluate(() => {
      const card = document.querySelector('[data-stat-toggle="trees"]');
      card.click();
      const detail = document.getElementById('stat-detail-trees');
      const open = { hidden: detail.hidden, expanded: card.getAttribute('aria-expanded'), titles: detail.querySelectorAll('.lt-stat-titles li').length, split: detail.querySelectorAll('.lt-stat-split li').length, text: detail.textContent.replace(/\s+/g, ' ').trim() };
      card.click();
      const closed = { hidden: detail.hidden, expanded: card.getAttribute('aria-expanded') };
      return { open, closed };
    });
    assert.deepEqual([expand.open.hidden, expand.open.expanded], [false, 'true'], '탭이 없는 카드를 누르면 내역이 펼쳐진다');
    assert.equal(expand.open.titles, 3, `트리 카드 내역에 제목 목록(최대 20)이 보인다(실측 ${expand.open.titles}개)`);
    assert.equal(expand.open.split, 3, '내역에 실제 고객·AI 명예회원·시험 계정 갈래 수가 있다');
    assert.ok(expand.open.text.includes('AI 명예회원') && !/@/.test(expand.open.text), '내역에 이메일 같은 개인정보는 없다');
    assert.deepEqual([expand.closed.hidden, expand.closed.expanded], [true, 'false'], '다시 누르면 내역이 접힌다');
    await pageAdm.focus('[data-stat-toggle="accounts"]');
    await pageAdm.keyboard.press('Enter');
    await pageAdm.waitForTimeout(200);
    const byEnter = await pageAdm.evaluate(() => ({ hidden: document.getElementById('stat-detail-accounts').hidden, expanded: document.querySelector('[data-stat-toggle="accounts"]').getAttribute('aria-expanded') }));
    assert.deepEqual([byEnter.hidden, byEnter.expanded], [false, 'true'], 'Enter로도 내역이 펼쳐진다');
    await pageAdm.keyboard.press('Enter');
    await pageAdm.waitForTimeout(200);

    // 탭이 있는 카드는 그 탭을 해당 조건으로 걸러 연다(주소에 조건이 남는다).
    const jump = async (selector) => {
      await pageAdm.evaluate(() => { location.hash = '#overview'; });
      await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 3, null, { timeout: 8000 });
      await pageAdm.click(selector);
      await pageAdm.waitForFunction(() => location.hash !== '#overview', null, { timeout: 8000 });
      await pageAdm.waitForTimeout(200);
      return pageAdm.evaluate(() => ({ hash: location.hash, filterNote: !!document.querySelector('[data-clear-filter]') }));
    };
    const pending = await jump('[data-ov-view="board"][data-ov-status="pending"]');
    assert.equal(pending.hash, '#board?status=pending', `처리 대기 카드 → 고객 글 탭의 처리 대기(실제 ${pending.hash})`);
    const unanswered = await jump('[data-ov-unanswered="1"]');
    assert.equal(unanswered.hash, '#board?unanswered=1', `답글 0 카드 → 답글 0만 거른 고객 글(실제 ${unanswered.hash})`);
    assert.equal(unanswered.filterNote, true, '거른 조건을 지우는 단추가 함께 보인다');
    // 2026-11-17: 할 일 카드만 남았고 신고·고치는 일 카드는 없다(고객 글 거르기로 옮김).
    assert.equal(await pageAdm.locator('[data-ov-view="reports"]').count(), 0, '신고 카드 없음');
    assert.equal(await pageAdm.locator('[data-ov-view="issues"]').count(), 0, '고치는 일 카드 없음');
    // 키보드(Space)로도 남은 카드가 열린다.
    await pageAdm.evaluate(() => { location.hash = '#overview'; });
    await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 3, null, { timeout: 8000 });
    await pageAdm.focus('[data-ov-view="board"][data-ov-status="pending"]');
    await pageAdm.keyboard.press(' ');
    await pageAdm.waitForFunction(() => location.hash.startsWith('#board?status='), null, { timeout: 8000 });
    assert.equal(await pageAdm.evaluate(() => location.hash), '#board?status=pending', 'Space로도 카드가 열린다');
    await ctxAdm.close();
    }

    if (auditSelected('home', 'board', 'book', 'map', 'shell')) {
    // #666 2번: 계정 메뉴가 열린 자리에서 첫 트리 안내가 메뉴를 덮지 않는다(한 번에 하나만).
    // 안내가 뜨고 메뉴가 열리면 안내를 잠시 접고, 메뉴를 닫으면 다시 뜨는 것까지 확인한다.
    const ctx5 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx5.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx5.route('**://i.ytimg.com/**', THUMB);
    await ctx5.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx5.route('**/api/workspace**', (r) => r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ revision: 1, state: { version: 1, trees: [firstTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
    }));
    await ctx5.route('**/api/trees/*/discover*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, discover: true }) }));
    const page5 = await ctx5.newPage();
    // ?account=1 은 '내 기록을 불러오는 자리'라는 표시다(shouldLoadMemberRecords) — 로그인 화면으로 가지 않고 기록을 읽는다.
    await page5.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page5.waitForFunction(() => { const a = document.getElementById('account-avatar'); return a && !a.hidden; }, null, { timeout: 20000 });
    await page5.waitForFunction(() => !document.getElementById('tree-tips')?.hidden, null, { timeout: 8000 });
    const accountButton = width<=780?'#mobile-more':'#account-avatar';
    const accountMenuId = width<=780?'header-overflow':'account-popover';
    await page5.click(accountButton);
    await page5.waitForFunction(id => !document.getElementById(id)?.hidden, accountMenuId, { timeout: 8000 });
    await page5.waitForTimeout(300);
    const both = await page5.evaluate(id => ({ tips: !document.getElementById('tree-tips').hidden, pop: !document.getElementById(id).hidden }),accountMenuId);
    assert.equal(both.pop, true, '계정 메뉴가 열렸다');
    assert.equal(both.tips, false, '메뉴가 열려 있는 동안 첫 트리 안내는 접혀 있다(한 번에 하나만 보인다)');
    await take(page5, '계정 메뉴·첫 트리 안내');
    // 접었다고 '봤음'으로 적지 않는다 — 메뉴를 닫으면 안내가 그대로 돌아온다.
    await page5.click(accountButton);
    await page5.waitForTimeout(400);
    const after = await page5.evaluate(id => ({ tips: !document.getElementById('tree-tips').hidden, pop: !document.getElementById(id).hidden, seen: localStorage.getItem('lt41.tips.firstTree') || '' }),accountMenuId);
    assert.deepEqual({ tips: after.tips, pop: after.pop }, { tips: true, pop: false }, '메뉴를 닫으면 안내가 다시 뜬다(봤음 처리하지 않음)');
    assert.notEqual(after.seen, '1', '접었다고 봤음으로 적지 않는다');
    // #678 후속(꼬리표 걸러 보기): 트리 메뉴의 내 순간 전체 보기로 홈 보기를 열면 순간 목록이
    // 처음부터 열린다(#394 경로). 화면 점검 계정은 순간 다섯 개이며, 첫 순간의 꼬리표로 걸러 보는 것도 확인한다.
    // 셸의 보기 프레임은 src가 빈 채 내용이 채워지므로
    // 프레임을 URL이 아니라 내용(orbit 순간 목록 단추)으로 찾는다 — 매 단계 다시 찾는다.
    // 이 상태에서만 순간 다섯 개짜리 트리를 쓴다 — 앞 상태들(첫 트리 안내)은 '트리 하나·순간 하나' 조건이라 그대로 둔다.
    const fiveMomentRoute = (r) => r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ revision: 1, state: { version: 1, trees: [fiveMomentTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
    });
    await ctx5.route('**/api/workspace**', fiveMomentRoute);
    const page5b = await ctx5.newPage();
    await page5b.addInitScript(() => localStorage.removeItem('lt41.updatesCardDay'));
    await page5b.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page5b.waitForFunction(() => { const a = document.getElementById('account-avatar'); return a && !a.hidden; }, null, { timeout: 20000 });
    // #1103: 안내는 한 줄을 차례로 지나간다. 이 상태는 목록 창이 주인공이므로 먼저 뜬 판·띠를 닫아 줄을 비운다.
    await page5b.waitForFunction(() => !document.getElementById('tree-tips')?.hidden, null, { timeout: 8000 }).catch(() => {});
    if (!await page5b.evaluate(() => document.getElementById('tree-tips')?.hidden)) await page5b.click('#tree-tips-close');
    await page5b.waitForFunction(() => { const c = document.getElementById('updates-card'); return c && !c.hidden; }, null, { timeout: 10000 }).catch(() => {});
    if (!await page5b.evaluate(() => document.getElementById('updates-card')?.hidden)) await page5b.click('#updates-dismiss');
    await page5b.waitForFunction(() => { const c = document.getElementById('updates-card'); return c && c.hidden; }, null, { timeout: 8000 }).catch(() => {});
    await clickToolbarTreeChoice(page5b);
    await page5b.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 8000 });
    await page5b.click('#tree-popover [data-tree-action="moments"]');
    const orbitFrameOf = async () => {
      for (const f of page5b.frames()) {
        if (f === page5b.mainFrame()) continue;
        let ok = false;
        try {
          ok = await Promise.race([
            f.evaluate(() => document.documentElement.getBoundingClientRect().width > 0 && Boolean(document.getElementById('orbit')?.shadowRoot?.querySelector('[data-do=moments],[data-do=index]'))),
            page5b.waitForTimeout(2000).then(() => false)
          ]);
        } catch { ok = false; }
        if (ok) return f;
      }
      return null;
    };
    const frameEval = async (fn) => {
      const f = await orbitFrameOf();
      if (!f) return null;
      try {
        return await Promise.race([f.evaluate(fn), page5b.waitForTimeout(2000).then(() => null)]);
      } catch { return null; }
    };
    let chips0 = null;
    for (let i = 0; i < 24; i++) {
      const list = await frameEval(() => Boolean(document.getElementById('orbit')?.shadowRoot?.querySelector('.index-list .indexTagChip')));
      if (!list) {
        const f = await orbitFrameOf();
        if (f) await f.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=moments],[data-do=index]').click()).catch(() => {});
        await page5b.waitForTimeout(400);
      }
      chips0 = await frameEval(() => {
        const sr = document.getElementById('orbit')?.shadowRoot;
        return {
          chips: sr ? [...sr.querySelectorAll('.index-list .indexTagChip')].map((b) => b.textContent.trim()) : [],
          rows: sr ? sr.querySelectorAll('.index-list [data-lt-moment-row]').length : 0
        };
      });
      if (chips0 && chips0.chips.some((t) => t.includes('노래 · Super Shy'))) break;
      await page5b.waitForTimeout(400);
    }
    assert.ok(chips0 && chips0.chips.some((t) => t.includes('노래 · Super Shy')), '꼬리표 칩에 노래 · Super Shy가 있다 — 실측=' + JSON.stringify(chips0));
    assert.equal(chips0.rows, 5, `순간 목록에 다섯 개의 가짜 순간이 화면에 있다 — 실측=${JSON.stringify(chips0)}`);
    const listState = await frameEval(() => {
      const dialog = document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[open]');
      const list = dialog?.querySelector('.index-list'), r = list?.getBoundingClientRect();
      return { open: !!dialog, width: r?.width || 0, height: r?.height || 0, rows: list?.querySelectorAll('[data-lt-moment-row]').length || 0 };
    });
    assert.ok(listState?.open && listState.width > 0 && listState.height > 0 && listState.rows === 5, `순간 목록 창과 다섯 줄이 화면에 있다: ${JSON.stringify(listState)}`);
    const listFooter = await page5b.evaluate(() => ({
      sheet: document.body.classList.contains('lt-sheet-open'),
      links: getComputedStyle(document.querySelector('.home-links')).display,
      card: getComputedStyle(document.getElementById('updates-card')).display
    }));
    assert.deepEqual(listFooter, { sheet: true, links: 'none', card: 'none' }, `순간 목록 창이 열리면 아래 고정 항목이 숨는다: ${JSON.stringify(listFooter)}`);
    // #1103: 띠·판은 이 자리에서 우리가 닫았다. 정보 안내가 스스로 내려갈 때까지 기다린 뒤,
    // 문구 길이가 자리 검사에 끼어들지 않도록 짧은 한 줄을 셸 알림 줄 자리에 그대로 그린다.
    // #1109: 390의 순간 목록은 화면 꽉 찬 창이라 알림 줄을 접는다 — 겹칠 자체가 없다.
    const narrow = width === 390;
    if (narrow) {
      const hidden = await page5b.evaluate(() => { const t = document.getElementById('toast'); return !t || t.hidden || getComputedStyle(t).display === 'none'; });
      assert.equal(hidden, true, '390 꽉 찬 목록 창이 열리면 셸 알림 줄이 접힌다');
    } else {
      await page5b.waitForFunction(() => { const t = document.getElementById('toast'); return t && t.hidden; }, null, { timeout: 12000 }).catch(() => {});
      await page5b.evaluate(() => { const t = document.getElementById('toast'); t.textContent = '불러왔어요.'; t.hidden = false; });
    }
    const toastBox = narrow ? null : await page5b.locator('#toast').boundingBox();
    const shellFrameBox = await page5b.locator('#view').boundingBox();
    const listFrame = await orbitFrameOf();
    const listWindowBox = await listFrame.evaluate(() => {
      const r = document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[open]')?.getBoundingClientRect();
      return r && { top: r.top, width: r.width, height: r.height };
    });
    const lastListRow = await listFrame.evaluate(() => {
      const rows = [...(document.getElementById('orbit')?.shadowRoot?.querySelectorAll('dialog[open] .index-list [data-lt-moment-row]') || [])];
      const r = rows.at(-1)?.getBoundingClientRect();
      return r && { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    assert.ok(shellFrameBox?.width > 0 && listWindowBox?.width > 0 && listWindowBox?.height > 0 && lastListRow?.width > 0 && lastListRow?.height > 0,
      `목록 창 겹침 검사에서 창·마지막 순간·프레임이 모두 보인다: ${JSON.stringify({ shellFrameBox, listWindowBox, lastListRow })}`);
    if (!narrow) {
      assert.ok(toastBox?.width > 0 && toastBox?.height > 0,
        `목록 창 겹침 검사에서 알림 줄이 보인다: ${JSON.stringify(toastBox)}`);
      const rowInPage = { x: shellFrameBox.x + lastListRow.x, y: shellFrameBox.y + lastListRow.y, width: lastListRow.width, height: lastListRow.height };
      const toastOverlap = Math.max(0, Math.min(toastBox.x + toastBox.width, rowInPage.x + rowInPage.width) - Math.max(toastBox.x, rowInPage.x))
        * Math.max(0, Math.min(toastBox.y + toastBox.height, rowInPage.y + rowInPage.height) - Math.max(toastBox.y, rowInPage.y));
      assert.equal(toastOverlap, 0, `알림 줄과 순간 목록 마지막 줄 겹침이 0px²이다: ${JSON.stringify({ toastBox, rowInPage, toastOverlap })}`);
      assert.ok(toastBox.y + toastBox.height <= shellFrameBox.y + listWindowBox.top, `알림 줄은 목록 창 위쪽 바깥에 있다: ${JSON.stringify({ toastBox, shellFrameBox, listWindowBox })}`);
    }
    await take(page5b, '순간 목록 다섯 개');
    if (!narrow) await lowerToast(page5b);
    const listClose = await frameEval(() => {
      const b = document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[open] [data-do="close"]');
      const r = b?.getBoundingClientRect();
      return r && { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const listFrameBox = await page5b.locator('#view').boundingBox();
    assert.ok(listClose && listFrameBox, `순간 목록 닫기 단추의 좌표를 읽었다: ${JSON.stringify({ listClose, listFrameBox })}`);
    await page5b.mouse.click(listFrameBox.x + listClose.x + listClose.width / 2, listFrameBox.y + listClose.y + listClose.height / 2);
    await page5b.waitForFunction(() => !document.body.classList.contains('lt-sheet-open'), null, { timeout: 8000 });
    const restoredFooter = await page5b.evaluate(() => ({
      links: getComputedStyle(document.querySelector('.home-links')).display,
      card: getComputedStyle(document.getElementById('updates-card')).display
    }));
    // 닫아 둔 새 소식 띠는 돌아오지 않는다. 바닥 링크는 넓은 화면에서만 복원된다.
    assert.deepEqual(restoredFooter,{links:narrow?'none':'flex',card:'none'},
      '순간 목록을 닫은 뒤 화면 폭에 맞는 아래 줄: '+JSON.stringify(restoredFooter));
    let picked = null;
    for (let i = 0; i < 16; i++) {
      picked = await frameEval(() => {
        const sr = document.getElementById('orbit')?.shadowRoot;
        if (!sr) return null;
        const chips = [...sr.querySelectorAll('.index-list .indexTagChip')];
        return {
          open: !!sr.querySelector('dialog[open]'),
          picked: sr.querySelectorAll('.index-list .indexTagPicked').length,
          rows: sr.querySelectorAll('.index-list [data-lt-moment-row]').length,
          minH: chips.length ? Math.min(...chips.map((b) => Math.round(b.getBoundingClientRect().height))) : null
        };
      });
      // 닫힌 dialog 안의 요소는 getBoundingClientRect가 0이다(실측: 닫힘 0 / 열림 44).
      // 창이 열려 있고 칩이 실제로 보일 때까지 기다린 뒤에만 높이를 단정한다.
      if (picked && picked.open && picked.picked >= 1 && picked.rows >= 1 && picked.rows < chips0.rows && picked.minH >= 44) break;
      const f = await orbitFrameOf();
      if (f) await f.evaluate(() => { const sr = document.getElementById('orbit')?.shadowRoot; const b = sr && [...sr.querySelectorAll('.index-list .indexTagChip')].find((b) => b.textContent.includes('노래 · Super Shy')); if (b) b.click(); }).catch(() => {});
      await page5b.waitForTimeout(400);
    }
    const pickDetail = `실측=${JSON.stringify(picked)}, 기다린 것: 열린 목록 창 + 고른 꼬리표 1개 이상 + 줄 수 감소 + 칩 높이 44px 이상`;
    assert.ok(picked && picked.picked >= 1, '고른 꼬리표가 위에 모여 보인다 — ' + pickDetail);
    assert.ok(picked.rows >= 1 && picked.rows < chips0.rows, '걸러 보기로 순간 수가 준다 — ' + pickDetail);
    assert.ok(picked.open, '칩을 잴 때 목록 창이 열려 있다 — ' + pickDetail);
    assert.ok(picked.minH >= 44, '칩 누름 영역 44px 이상 — ' + pickDetail);
    await take(page5b, '순간 목록 꼬리표 걸러 보기');
    await ctx5.unroute('**/api/workspace**', fiveMomentRoute);
    await page5b.close();
    // #627 PR B: 꼬리표 줄이 열린 상세(보드) — 확정 칩·직접 입력이 보이는 자리에서 겹침·잘림·작은 글자를 잰다.
    // 같은 문맥에서 보드를 새로 연다(주소에 보기까지 넣는다 — 셸은 불러올 때의 주소로 보기를 정한다).
    await ctx5.route('**/api/workspace**', fiveMomentRoute);
    const page6 = await ctx5.newPage();
    await page6.goto(`${base}/v41/?account=1#board`, { waitUntil: 'load' });
    await frameOf(page6, /views\/track/);
    await page6.waitForTimeout(1500);
    const tagBoard = await frameOf(page6, /track58-pinboard/);
    assert.ok(tagBoard, '보드 프레임이 열린다(꼬리표 줄 상태)');
    await tagBoard.waitForFunction(() => !!document.getElementById('dTags') && document.getElementById('dTags').childNodes.length > 0, null, { timeout: 10000 }).catch(() => {});
    await tagBoard.evaluate(() => selectMoment(LTDEMO.moments[0].id));
    await page6.waitForTimeout(600);
    await page6.waitForFunction(() => document.body.classList.contains('lt-sheet-open'), null, { timeout: 8000 });
    const detailState = await page6.evaluate(() => {
      const detail = document.querySelector('#view')?.contentDocument?.getElementById('detail');
      const r = detail?.getBoundingClientRect();
      return { open: !!detail?.classList.contains('open'), width: r?.width || 0, height: r?.height || 0, footerDisplay: getComputedStyle(document.querySelector('.home-links')).display, cardDisplay: getComputedStyle(document.getElementById('updates-card')).display, fabDisplay: getComputedStyle(document.getElementById('mobile-add')).display, trees: window.LT41?.trees?.length || 0, moments: window.LT41?.tree?.moments?.length || 0 };
    });
    assert.equal(detailState.open, true, `순간 상세 창이 실제로 열려 있다: ${JSON.stringify(detailState)}`);
    assert.ok(detailState.width > 0 && detailState.height > 0, `순간 상세 창이 화면에 있다: ${JSON.stringify(detailState)}`);
    assert.ok(detailState.trees >= 1 && detailState.moments >= 5, `보드·상세는 트리 하나·순간 다섯 개 이상인 가짜 계정이다: ${JSON.stringify(detailState)}`);
    assert.equal(detailState.footerDisplay, 'none', `상세 창이 열리면 아래 링크 줄을 숨긴다: ${JSON.stringify(detailState)}`);
    assert.equal(detailState.cardDisplay, 'none', `상세 창이 열리면 새 소식 카드를 숨긴다: ${JSON.stringify(detailState)}`);
    assert.equal(detailState.fabDisplay, 'none', `상세 창이 열리면 ＋ 단추를 숨긴다: ${JSON.stringify(detailState)}`);
    // 직접 붙이기는 접힘이 기본이다(261116 대표 지적) — [직접 붙이기]가 보이고 입력 줄은 아직 없다.
    const tagFolded = await tagBoard.evaluate(() => ({
      toggle: !!document.querySelector('#dTags .lt-tagline-toggle'),
      row: !!document.querySelector('#dTags .lt-tagline-kind')
    }));
    assert.deepStrictEqual(tagFolded, { toggle: true, row: false }, '꼬리표 직접 붙이기는 접힘이 기본이다 — [직접 붙이기]만 보인다');
    await tagBoard.evaluate(() => document.querySelector('#dTags .lt-tagline-toggle')?.click());
    await tagBoard.waitForFunction(() => !!document.querySelector('#dTags .lt-tagline-kind'), null, { timeout: 8000 });
    // 펼친 입력 줄이 실제로 보이는지 단정한다(숨김 클래스를 쓰면 검사기 겹침만으로는 못 잡는다 — 실측에서 잡았던 결함).
    const tagInputSeen = await tagBoard.evaluate(() => ['.lt-tagline-kind', '.lt-tagline-value', '.lt-tagline-add'].map((s) => {
      const el = document.querySelector(`#dTags ${s}`);
      if (!el) return false;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).display !== 'none';
    }));
    assert.deepStrictEqual(tagInputSeen, [true, true, true], '펼친 꼬리표 입력 줄(갈래·내용·붙이기)이 상세 판에 보여야 한다');
    // #627 2차: '보드 1440 판 폭' — 보드 iframe이 셸 내용 폭을 다 쓰는지, 보드 안 .app이 가로로 밀려
    // (숨은 가로 스크롤) 오른쪽에 검은 빈 자리가 생기지 않는지 단정한다. 스크롤을 부르는 동작을 해도
    // 판이 밀리지 않아야 한다(overflow:clip으로 스크롤 컨테이너가 아니게 만들었다).
    const boardWidth = await page6.evaluate(() => ({
      stageW: document.getElementById('stage').clientWidth,
      frameW: Math.round(document.getElementById('view').getBoundingClientRect().width),
    }));
    assert.equal(boardWidth.frameW, boardWidth.stageW, `보드 iframe 폭 = 셸 내용 폭(실제: ${JSON.stringify(boardWidth)})`);
    const appScroll = await tagBoard.evaluate(() => {
      const app = document.getElementById('app');
      return { sl: app.scrollLeft, sw: app.scrollWidth, cw: app.clientWidth };
    });
    assert.equal(appScroll.sl, 0, '보드 .app이 가로로 밀려 있지 않다(검은 빈 자리 없음)');
    await tagBoard.evaluate(() => { document.getElementById('app').scrollLeft = 400; });
    assert.equal(await tagBoard.evaluate(() => document.getElementById('app').scrollLeft), 0, '보드 .app은 가로 스크롤 컨테이너가 아니다(overflow:clip — 밀어도 안 밀린다)');
    await tagBoard.evaluate(() => document.getElementById('dTags').scrollIntoView({ block: 'center' }));
    await page6.waitForTimeout(200);
    assert.equal(await tagBoard.evaluate(() => document.getElementById('app').scrollLeft), 0, '꼬리표 줄로 스크롤해도 보드 판이 가로로 밀리지 않는다');
    // #716: 390 두 줄 도구 줄 — 카드가 도구 줄 밑으로 들어가 꼬리표·제목이 비치지 않는다(교차 면적 0·바탕 알파 1),
    // 도구 줄이 옆으로 넘치거나 단추가 잘리지 않고, '선택한 순간' 고르기 칸도 도구 줄과 겹치지 않는다.
    if (width === 390) {
      const bar = await tagBoard.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, rt: r.right }; };
        const header = document.querySelector('header');
        const hb = box(header);
        const cs = getComputedStyle(header);
        const stops = cs.backgroundImage.match(/rgba?\([^)]*\)/g) || [];
        const alphas = stops.map((s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return 1; const p = m[1].split(',').map((v) => parseFloat(v)); return p.length > 3 ? p[3] : 1; });
        if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') alphas.push(1);
        const items = [...header.querySelectorAll('button, .boardThemeSwitch, .boardModeSwitch, .tree-title')].filter((el) => {
          const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
          return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0;
        }).map((el) => ({ text: (el.textContent || '').trim().slice(0, 12), ...box(el) }));
        const vw = innerWidth;
        const texts = [...document.querySelectorAll('#cardLayer .card h3, #cardLayer .card .cardMeta, #cardLayer .card .keywordOnCard, #cardLayer .card .videoTitle, #cardLayer .card .domain, #cardLayer .card small, #cardLayer .card .firstTag')].filter((el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; });
        const frame = box(document.getElementById('viewport'));
        let area = 0;
        for (const el of texts) {
          const r = box(el);
          // 판(.boardFrame)은 overflow:hidden 이라 위로 삐져나온 카드는 잘려 보이지 않는다 —
          // 도구 줄 뒤로 '보이는' 겹침만 잡는다(텍스트 ∩ 도구 줄 ∩ 판 보이는 영역).
          const w = Math.min(hb.rt, r.rt, frame.rt) - Math.max(hb.l, r.l, frame.l);
          const h = Math.min(hb.b, r.b, frame.b) - Math.max(hb.t, r.t, frame.t);
          if (w > 0 && h > 0) area += w * h;
        }
        const frameTop = Math.round(frame.t);
        const picker = document.querySelector('.lt-moment-picker');
        const pb = picker ? box(picker) : null;
        const pickerOverlap = pb ? Math.max(0, Math.min(hb.b, pb.b) - Math.max(hb.t, pb.t)) : 0;
        return {
          alphas, overlapArea: Math.round(area),
          overflowRight: Math.round(Math.max(0, ...items.map((i) => i.rt - vw))),
          cut: items.filter((i) => i.rt > vw + 0.5 || i.l < -0.5).map((i) => i.text).join(','),
          frameTop, headerBottom: Math.round(hb.b), pickerOverlap: Math.round(pickerOverlap)
        };
      });
      assert.equal(bar.alphas.some((a) => a < 1), false, `390 도구 줄 바탕은 불투명하다(정지 색 알파 ${JSON.stringify(bar.alphas)})`);
      assert.equal(bar.overlapArea, 0, `390 도구 줄 뒤로 카드 글자가 들어가지 않는다(교차 면적 ${bar.overlapArea}px²)`);
      assert.equal(bar.overflowRight, 0, `390 도구 줄이 가로로 넘치지 않는다(넘침 ${bar.overflowRight}px)`);
      assert.equal(bar.cut, '', `390 잘린 단추가 없다(잘림: ${bar.cut || '없음'})`);
      assert.ok(bar.frameTop >= bar.headerBottom, `390 판이 도구 줄 아래끝(${bar.headerBottom}px)부터 시작한다(실제 ${bar.frameTop}px)`);
      assert.equal(bar.pickerOverlap, 0, `390 '선택한 순간' 고르기 칸이 도구 줄과 겹치지 않는다(겹침 ${bar.pickerOverlap}px)`);
    }
    await take(page6, '꼬리표 줄이 열린 상세');
    // #627 PR B: 꼬리표 정리 화면 — 목록·개수와 '제목에서 꼬리표 한 번에 제안받기'가 그려진 자리를 잰다.
    await clickToolbarTreeChoice(page6);
    await page6.waitForTimeout(400);
    await page6.evaluate(() => document.querySelector('[data-tree-action="tags"]')?.click());
    await page6.waitForFunction(() => !!document.getElementById('tag-panel')?.open, null, { timeout: 8000 });
    await page6.waitForTimeout(300);
    await page6.evaluate(() => document.getElementById('tag-suggest-open')?.click());
    await page6.waitForTimeout(400);
    await take(page6, '꼬리표 정리 화면');
    // #627 후속: 책 쪽(카드)에도 확정 꾀리표가 그려지는지 단정한다 — 책 페이지는 book-extra.js가
    // momentContent를 덮어 써 paintTitle로 제목 줄을 다시 그리므로, 거기에 꾀리표가 없으면 책 카드에는
    // 끝내 보이지 않는다(실측에서 잡았던 결함). 첫 순간을 선택한 채 책으로 넘어가 칩을 센다.
    await page6.evaluate(() => { location.hash = '#my/book?tree=' + LT41.tree.id; });
    await frameOf(page6, /track59-sketchbook/);
    await page6.waitForTimeout(1500);
    const bookChips = await (await readyFrame(page6, /track59-sketchbook/, { why: '책 쪽 확정 꾀리표를 읽을 책 프레임' })).evaluate(() =>
      [...document.querySelectorAll('.moment-title .lt-tag-chip')].map((n) => n.textContent.trim()));
    assert.ok(bookChips.includes('Super Shy') && bookChips.includes('무대'), `책 쪽에 확정 꾀리표 칩이 그려져야 한다(실제: ${JSON.stringify(bookChips)})`);
    // 보드 첫 진입(390) — 셸 알림('내 기록을 불러왔어요.')은 그대로이고 보드 안내 말풍선은 이제 없다.
    // 두 안내가 같은 자리에 포개지던 문제를 없애는 대신, 열 때 안내가 아예 뜨지 않는다.
    // 1440은 예전에도 말풍선·알림이 다른 모서리라 기하학적으로 겹치지 않아 390에서만 잰다.
    // 새 문맥으로 띄운다(저장된 보기·선택이 없어야 첫 진입 흐름이 재현된다).
    if (width === 390) {
      const ctxNotice = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxNotice.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxNotice.route('**://i.ytimg.com/**', THUMB);
      await ctxNotice.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctxNotice.route('**/api/workspace**', (r) => r.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ revision: 1, state: { version: 1, trees: [firstTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
      }));
      const pageNotice = await ctxNotice.newPage();
      await pageNotice.goto(`${base}/v41/?account=1#board`, { waitUntil: 'domcontentloaded' });
      await readyFrame(pageNotice, /track58-pinboard/, { root: '#cardLayer', why: '390 보드 첫 진입 프레임' });
      // #1103: 판이 떠 있으면 안내 줄을 비운다 — 정보 안내는 그 뒤에 차례로 온다.
      // (이 화면은 #board라 새 소식 띠는 뜨지 않는다 — 띠는 첫 화면에서만.)
      await pageNotice.waitForFunction(() => !document.getElementById('tree-tips')?.hidden, null, { timeout: 8000 }).catch(() => {});
      if (!await pageNotice.evaluate(() => document.getElementById('tree-tips')?.hidden)) await pageNotice.click('#tree-tips-close');
      const twoNotices = await pageNotice.evaluate(async () => {
        const boxOf = (el) => { const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, rt: r.right }; };
        const overlapArea = (a, b) => Math.max(0, Math.min(a.rt, b.rt) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
        // 보드 문서는 #view·#view-next 가운데 지금 #cardLayer(보드)를 든 쪽이다(셸이 두 프레임을 갈아끼운다).
        const boardToast = () => {
          for (const id of ['view', 'view-next']) {
            const doc = document.getElementById(id)?.contentDocument;
            const toast = doc && doc.getElementById('toast');
            if (toast && doc.getElementById('cardLayer')) return toast;
          }
          return null;
        };
        // 셸 알림은 실제로 본 뒤, 보드 안내가 뜨지 않는지 한 번 더 지켜본다(빈손 통과 금지).
        const state = () => {
          const shell = document.getElementById('toast');
          const board = boardToast();
          return {
            shellUp: !!shell && !shell.hidden,
            boardUp: !!board && board.classList.contains('show'),
            shellText: shell ? (shell.textContent || '').trim().slice(0, 60) : null,
            boardText: board ? (board.textContent || '').trim().slice(0, 60) : null,
            frames: [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow?.location?.href || ''; } catch { return ''; } }).filter((url) => /track58/.test(url))
          };
        };
        let sawShell = false, sawBoard = false, maxArea = 0, bothAt = -1, last = null, samples = 0;
        const deadline = Date.now() + 15000, afterShell = Date.now() + 17000;
        while (Date.now() < deadline || (sawShell && Date.now() < afterShell)) {
          last = state();
          if (last.shellUp) sawShell = true;
          if (last.boardUp) sawBoard = true;
          if (last.shellUp && last.boardUp) {
            bothAt = samples;
            maxArea = Math.max(maxArea, overlapArea(boxOf(document.getElementById('toast')), boxOf(boardToast())));
          }
          samples += 1;
          await new Promise((r) => setTimeout(r, 200));
        }
        const detail = `${samples}회 관찰, 마지막 상태: 셸 알림=${last?.shellUp ? '보임' : '없음'}(${last?.shellText ?? '요소 없음'}), 보드 말풍선=${last?.boardUp ? '보임' : '없음'}(${last?.boardText ?? '요소 없음'}), 보드 프레임=[${(last?.frames || []).join(' | ')}]`;
        return { sawShell, sawBoard, maxArea: Math.round(maxArea), bothAt, detail };
      });
      // #1320: 기록 불러오기 안내를 없앴으므로 이 자리는 비어 있어야 한다(겹침 검사는 빈손 통과가 아니다).
      assert.equal(twoNotices.sawShell, false, `390 셸 기록 불러오기 안내가 없다 — ${twoNotices.detail}`);
      assert.equal(twoNotices.sawBoard, false, `390 보드 첫 진입 안내 토스트가 없다 — ${twoNotices.detail}`);
      assert.equal(twoNotices.maxArea, 0, `390 셸 알림과 보드 안내 말풍선이 같은 자리에 포개지지 않는다(겹침 ${twoNotices.maxArea}px², 동시 노출: ${twoNotices.bothAt < 0 ? '없음' : twoNotices.bothAt + '번째 관찰'})`);
      await pageNotice.close();
      await ctxNotice.close();
    }
    // 2026-11-16 대표 결정: 지도→그래프→동심원형→그물형 왕복 — 기존 화면 전환 메시지(lt41-navigate) 한 길로
    // 오가고, 지금 트리·순간이 유지되는지(같은 트리·같은 순간·그래프 표시의 순간 수)까지 잰다.
    // 쓰기 가능 문맥(ctx5 — 예시가 아니라 지금 트리를 부른 자리)에서만 의미가 있어 여기서 한다.
    const pageMap = await ctx5.newPage();
    await pageMap.goto(`${base}/v41/?account=1#network`, { waitUntil: 'load' });
    await readyFrame(pageMap, /track56-network/, { root: '#mapMain', why: '지도 첫 열기' });
    await pageMap.waitForTimeout(1500);
    const treeBeforeTrip = await pageMap.evaluate(() => ({ id: window.LT41?.tree?.id || '', moments: (window.LT41?.tree?.moments || []).length, momentId: window.LT41?.momentId || '' }));
    assert.ok(treeBeforeTrip.id, '지금 트리가 부른 상태에서 왕복을 본다');
    // 프레임 교체·재적재 창(보기 단추를 누른 직후 주소가 잠깐 다른 문서로 보이는 때)에 find()가 undefined를
    // 돌려 undefined.evaluate로 죽던 자리(#657 CI 2차 실측) — 준비된 frame을 기다리고, 없으면 URL 목록을
    // 담은 메시지로 실패한다(null.evaluate TypeError가 나지 않게).
    const tripMapFrame = (why) => readyFrame(pageMap, /track56-network/, { root: '#mapMain', why });
    // #1095: 시간 순은 지도 프레임 안에서 그리는 보기다(별도 그래프 화면으로 이동하지 않는다).
    await (await tripMapFrame('지도 시간 순: 지도 프레임')).evaluate(() => document.getElementById('viewGraph').click());
    await pageMap.waitForTimeout(600);
    const tripGraph = await (await tripMapFrame('시간 순 상태 확인')).evaluate(() => {
      const b = [...document.querySelectorAll('.view-switch .pill')];
      return { n: b.length, pressed: b.map((x) => x.getAttribute('aria-pressed')), view: document.body.dataset.ltView, stored: localStorage.getItem('lt41.network.view') };
    });
    assert.equal(tripGraph.n, 3, '지도 머리줄 보기 고르기 세 단추');
    assert.deepEqual(tripGraph.pressed, ['false', 'false', 'true'], '현재 보기(시간 순)만 aria-pressed=true');
    assert.equal(tripGraph.view, 'time', '하나의 캔버스 안에서 시간 순 보기로 바뀐다');
    assert.equal(tripGraph.stored, 'time', '지도 보기 저장 키(lt41.network.view)가 바뀐다');
    const navCurrent = await pageMap.evaluate(() => document.querySelector('.tree-views [data-view="track56-network.html"]')?.getAttribute('aria-current'));
    assert.equal(navCurrent, 'true', '시간 순 보기에서도 위쪽 메뉴(책·보드·지도)의 지도가 켜진 상태다');
    await (await tripMapFrame('시간 순→묶음: 지도 프레임')).evaluate(() => document.getElementById('viewConc').click());
    await pageMap.waitForFunction(() => {
      const f = [...document.querySelectorAll('iframe')].find((x) => { try { return /track56-network/.test(x.contentWindow.location.href); } catch { return false; } });
      return Boolean(f && f.contentDocument?.body && f.contentDocument.body.dataset.ltView === 'tag');
    }, null, { timeout: 10000 });
    const mapAfterConc = await (await tripMapFrame('동심원 복귀: 지도 프레임')).evaluate(() => ({ view: document.body.dataset.ltView, concPressed: document.getElementById('viewConc')?.getAttribute('aria-pressed'), stored: localStorage.getItem('lt41.network.view') }));
    assert.equal(mapAfterConc.view, 'tag', '그래프의 [묶음]으로 지도가 꼬리표 묶음 보기로 열린다');
    assert.equal(mapAfterConc.concPressed, 'true', '묶음이 눌린 상태(aria-pressed=true)');
    assert.equal(mapAfterConc.stored, 'tag', '지도 보기 저장 키(lt41.network.view)가 바뀐다');
    await (await tripMapFrame('그물 복귀 누르기: 지도 프레임')).evaluate(() => document.getElementById('viewNet').click());
    const treeAfterTrip = await pageMap.evaluate(() => ({ id: window.LT41?.tree?.id || '', moments: (window.LT41?.tree?.moments || []).length, momentId: window.LT41?.momentId || '' }));
    const mapAfterNet = await (await readyFrame(pageMap, /track56-network/, { root: '#mapMain', view: 'network', timeout: 45000, why: '그물 복귀 확인: 지도 프레임이 다시 붙고 준비될 때까지' })).evaluate(() => ({ view: document.body.dataset.ltView, netPressed: document.getElementById('viewNet')?.getAttribute('aria-pressed') }));
    assert.equal(mapAfterNet.view, 'network', '지도의 [그물형]으로 그물 보기로 돌아온다');
    assert.equal(mapAfterNet.netPressed, 'true', '그물형이 눌린 상태(aria-pressed=true)');
    assert.deepEqual(treeAfterTrip, treeBeforeTrip, '왕복 뒤에도 지금 트리·순간이 유지된다');
    await pageMap.close();
    await ctx5.close();
    }

    if (auditSelected('map')) {
    // #627 PR3: 그래프 보기 — 지금은 주소(#my/graph)로만 열리는 화면이라 호스트가 LT41을 직접 넘긴다
    // (share-host와 같은 틀, 실제 트리 = 셸이 넘기는 순간들과 같은 모양). 허브 이름 상자 겹침 0·
    // 가로 넘침 0·고리 썸네일 동그라미 보임을 수치로 단정한다.
    const ctx7 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx7.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx7.route('**://i.ytimg.com/**', THUMB);
    await ctx7.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    // #627 3단계 '다른 팬 보기' 가짜 응답: 무대 허브 꼬리표는 5건(AI 명예회원 1건), 그 외 꼬리표는 빈 응답 —
    // 3개 미리보기·'더 보기'·빈 상태 문구를 한 상태에서 단정한다. (playwright는 나중에 등장한 경로가 먼저 맞는다.)
    const fansFixture = [
      { shareId: 'fan1', link: '/t/fan1', treeTitle: '시험 사용자의 기억 나무', title: '데뷔쇼 직관 기록', url: 'https://www.youtube.com/watch?v=aaa11111111', thumbnail: 'https://i.ytimg.com/vi/aaa11111111/hqdefault.jpg', date: '2026-01-10', aiTester: false },
      { shareId: 'fan2', link: '/t/fan2', treeTitle: 'AI 명예회원 나무', title: '데뷔쇼 다시 보기', url: '', thumbnail: '', date: '2026-01-20', aiTester: true },
      { shareId: 'fan3', link: '/t/fan3', treeTitle: '은지의 앨범', title: '데뷔쇼 엔딩 멘트', url: 'https://www.youtube.com/watch?v=bbb22222222', thumbnail: 'https://i.ytimg.com/vi/bbb22222222/hqdefault.jpg', date: '2026-01-12', aiTester: false },
      { shareId: 'fan4', link: '/t/fan4', treeTitle: '민의 사담', title: '데뷔쇼 리허설 후기', url: '', thumbnail: '', date: '2026-01-11', aiTester: false },
      { shareId: 'fan5', link: '/t/fan5', treeTitle: '서현의 순간', title: '데뷔쇼 첫 소환', url: '', thumbnail: '', date: '2026-01-09', aiTester: false }
    ];
    await ctx7.route('**/api/public/tag-moments**', (r) => {
      const tag = new URL(r.request().url()).searchParams.get('tag') || '';
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag, items: tag.startsWith('무대:') ? fansFixture : [] }) });
    });
    const page7 = await ctx7.newPage();
    await page7.goto(`${base}/graph-host.html`, { waitUntil: 'domcontentloaded' });
    const graphFrame = await frameOf(page7, /track60-graph/);
    assert.ok(graphFrame, '그래프 프레임이 열린다');
    await page7.waitForTimeout(700);
    // 2026-11-16 대표 결정: 그래프 머리줄에도 지도와 같은 모양의 보기 고르기가 있고 그래프가 눌린 상태다.
    const graphSwitch = await graphFrame.evaluate(() => {
      const b = [...document.querySelectorAll('.g-view-switch .pill')];
      return {
        n: b.length,
        labels: b.map((x) => x.textContent.trim()),
        pressed: b.map((x) => x.getAttribute('aria-pressed')),
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      };
    }).catch(() => null);
    assert.ok(graphSwitch, '그래프 머리줄 보기 고르기를 잰다');
    assert.deepEqual(graphSwitch.labels, ['이어진 길', '묶음', '시간 순'], `보기 고르기 세 단추(실제 ${JSON.stringify(graphSwitch.labels)})`);
    assert.deepEqual(graphSwitch.pressed, ['false', 'false', 'true'], '현재 보기(그래프)만 aria-pressed=true');
    assert.equal(graphSwitch.overflow, 0, `그래프 머리줄에서 가로 넘침 0(실제 ${graphSwitch.overflow})`);
    await take(page7, '그래프 보기');
    const graphCheck = await page7.evaluate(() => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const names = [...doc.querySelectorAll('.g-hubname')];
      const boxes = names.map((x) => x.getBoundingClientRect());
      let hubPairs = 0;
      const pairTexts = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
          hubPairs++;
          pairTexts.push(names[i].textContent + '×' + names[j].textContent + ' @' + Math.round(a.left) + ',' + Math.round(a.top));
        }
      }
      return {
        hubPairs,
        pairTexts,
        hubs: names.length,
        thumbs: doc.querySelectorAll('#gsvg image').length,
        stacks: [...doc.querySelectorAll('.g-stackcount')].map((x) => x.textContent),
        overflow: Math.max(0, doc.documentElement.scrollWidth - doc.documentElement.clientWidth),
        badge: doc.getElementById('gBadge')?.textContent || '',
        // CTO 지적(#714 후속): 이름 상자가 빈 곳만 피하는지로는 부족하다 — 아래 세 가지를 잰다.
        narrow: doc.documentElement.clientWidth < 700,
        hubDots: [...doc.querySelectorAll('.g-hubdot')].map((c) => {
          const r = c.getBoundingClientRect();
          return { key: c.parentElement?.getAttribute('data-hub-key'), cr: Number(c.parentElement?.getAttribute('data-cr') || 0), x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }),
        nameBoxes: [...doc.querySelectorAll('.g-hubname')].filter((x) => !x.classList.contains('g-hubsub') && x.getBoundingClientRect().width > 0).map((x) => {
          const r = x.getBoundingClientRect();
          return { key: x.parentElement?.getAttribute('data-hub-key'), cx: r.left + r.width / 2, cy: r.top + r.height / 2, h: r.height, t: x.textContent };
        }),
        rings: [...doc.querySelectorAll('.g-ring')].map((c) => { const r = c.getBoundingClientRect(); return { key: c.getAttribute('data-key'), x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }),
        counts: [...doc.querySelectorAll('.g-stackcount')].map((x) => {
          const box = x.getBoundingClientRect();
          const dot = x.parentElement?.querySelector('circle');
          const dr = dot ? dot.getBoundingClientRect() : null;
          return { t: x.textContent, x: box.left + box.width / 2, y: box.top + box.height / 2, h: box.height, dotX: dr ? dr.left + dr.width / 2 : null, dotY: dr ? dr.top + dr.height / 2 : null, dotR: dr ? dr.width / 2 : null };
        })
      };
    });
    // ① 각 허브 이름의 중심은 자기 고리 중심에서 (고리 반지름 + 이름 높이 + 여유) 안에 있다(좁은 화면).
    if (graphCheck.narrow) {
      const tooFar = graphCheck.nameBoxes.map((n) => {
        const dot = graphCheck.hubDots.find((d) => d.key === n.key);
        if (!dot) return n.t + ' ← 자기 고리를 못 찾음';
        const dist = Math.hypot(n.cx - dot.x, n.cy - dot.y);
        const limit = dot.cr + n.h + 12;
        return dist <= limit ? null : `${n.t} 거리 ${Math.round(dist)} > ${Math.round(limit)}`;
      }).filter(Boolean);
      assert.deepEqual(tooFar, [], `390 허브 이름은 자기 고리 바로 아래에 있어야 한다: ${JSON.stringify(tooFar)}`);
      // ③ 좁은 화면에서는 허브 이름을 숨기지 않는다.
      const hidden = graphCheck.hubDots.length - graphCheck.nameBoxes.length;
      assert.equal(hidden, 0, `390에서 숨겨진 허브 이름 0(실제 ${hidden}개 숨김)`);
    }
    // ② 고리끼리 겹침 0(원-원 거리, 2px 여유).
    const ringPairs = [];
    for (let i = 0; i < graphCheck.rings.length; i++) for (let j = i + 1; j < graphCheck.rings.length; j++) {
      const a = graphCheck.rings[i], b = graphCheck.rings[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist < a.r + b.r - 2) ringPairs.push(`${a.key}×${b.key} @거리${Math.round(dist)} < r${Math.round(a.r)}+${Math.round(b.r)}`);
    }
    assert.deepEqual(ringPairs, [], `고리끼리 겹침 0: ${JSON.stringify(ringPairs)}`);
    // '×N' 개수 표시는 점과 원 거리로 판정한다(상자 겹침이 아니라) — 점 표면에서 떨어져 있어야 한다.
    const countTouch = graphCheck.counts.map((c) => {
      if (c.dotX == null) return null;
      const dist = Math.hypot(c.x - c.dotX, c.y - c.dotY);
      return dist >= c.dotR + c.h / 2 + 1 ? null : `${c.t} 점 표면에서 ${Math.round(dist - c.dotR)}px`;
    }).filter(Boolean);
    assert.deepEqual(countTouch, [], `무더기 개수(×N)가 점에 닿지 않게 떨어져 있다: ${JSON.stringify(countTouch)}`);
    assert.equal(graphCheck.hubPairs, 0, `허브 이름 상자 겹침 0(실제 ${graphCheck.hubPairs}: ${JSON.stringify(graphCheck.pairTexts)})`);
    assert.equal(graphCheck.overflow, 0, `그래프 보기 가로 넘침 0(실제 ${graphCheck.overflow})`);
    assert.ok(graphCheck.hubs >= 4, `허브가 그려진다(실제 ${graphCheck.hubs})`);
    assert.ok(graphCheck.thumbs >= 3, `고리 썸네일 동그라미가 보인다(실제 ${graphCheck.thumbs})`);
    assert.ok(graphCheck.stacks.length >= 1, `같은 영상·같은 무대 무더기 개수가 표시된다(실제 ${JSON.stringify(graphCheck.stacks)})`);
    assert.match(graphCheck.badge, /순간 17/, '표시에 순간 수가 있다');
    // CTO 지적(#713 후속): 검사기가 이름 상자끼리만 재었다 — 이름↔허브 점·이름↔'처음/지금'·'×N'↔점도 0이어야 한다.
    const graphTouch = await page7.evaluate(() => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const rect = (x) => x.getBoundingClientRect().toJSON();
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const out = { nameOnDot: [], nameOnMark: [], countOnDot: [] };
      const dots = [...doc.querySelectorAll('.g-hubdot')].map((c) => ({ key: c.parentElement.getAttribute('data-hub-key'), r: rect(c) }));
      const marks = [...doc.querySelectorAll('.g-mark')].map((x) => ({ r: rect(x) }));
      for (const name of [...doc.querySelectorAll('.g-hubname')]) {
        const nr = rect(name);
        const key = name.parentElement?.getAttribute('data-hub-key');
        const own = dots.find((d) => d.key === key);
        if (own && hit(nr, own.r)) out.nameOnDot.push(name.textContent + ' ← 자기 점 @' + Math.round(nr.left) + ',' + Math.round(nr.top) + ' w' + Math.round(nr.width) + ' | dot @' + Math.round(own.r.left) + ',' + Math.round(own.r.top) + ' w' + Math.round(own.r.width) + ' h' + Math.round(own.r.height));
        for (const mk of marks) if (hit(nr, mk.r)) out.nameOnMark.push(name.textContent + ' ← 처음/지금');
      }
      for (const count of [...doc.querySelectorAll('.g-stackcount')]) {
        const cr = rect(count);
        const dot = count.parentElement?.querySelector('circle');
        if (dot && hit(cr, rect(dot))) out.countOnDot.push(count.textContent + ' ← 점');
      }
      return out;
    });
    assert.deepEqual(graphTouch.nameOnDot, [], `허브 이름이 자기 점 위에 겹친다: ${JSON.stringify(graphTouch.nameOnDot)}`);
    assert.deepEqual(graphTouch.nameOnMark, [], `허브 이름이 '처음/지금' 표시와 겹친다: ${JSON.stringify(graphTouch.nameOnMark)}`);
    assert.deepEqual(graphTouch.countOnDot, [], `무더기 개수(×N)가 점 위에 겹친다: ${JSON.stringify(graphTouch.countOnDot)}`);
    assert.match(graphCheck.badge, /순간 17/, '표시에 순간 수가 있다');
    // #627 3단계: 허브 상세의 '같은 노래를 담은 다른 팬' 칸 — 가짜 응답(무대=5건·AI 1건, 그 외=빈 응답)으로
    // 3개 미리보기·AI 명예회원 표시·'더 보기'·빈 상태 문구·판 안 배치(겹침·넘침 0)를 단정한다.
    const fansCheck = await page7.evaluate(async () => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const hub = [...doc.querySelectorAll('#gsvg g[role="button"]')].find((g) => (g.getAttribute('aria-label') || '').startsWith('무대'));
      hub?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((res) => setTimeout(res, 700));
      const box = doc.querySelector('.d-fans');
      const cardR = doc.getElementById('detailCard').getBoundingClientRect();
      const rows = box ? [...box.children].filter((x) => x.querySelector?.('.d-fans-row')) : [];
      const rowRects = rows.map((x) => x.getBoundingClientRect());
      let rowPairs = 0;
      for (let i = 0; i < rowRects.length; i++) for (let j = i + 1; j < rowRects.length; j++) {
        const a = rowRects[i], b = rowRects[j];
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) rowPairs++;
      }
      const outside = rows.filter((x) => { const r = x.getBoundingClientRect(); return r.width === 0 || r.left < cardR.left - 1 || r.right > cardR.right + 1; }).length;
      return {
        head: doc.querySelector('.d-fanshead')?.textContent || '',
        rows: rows.length,
        rowPairs,
        outside,
        aiBadge: doc.querySelector('.d-fans-ai')?.textContent || '',
        aiOnRow: rows[1]?.querySelector('.d-fans-ai')?.textContent || '',
        links: rows.map((x) => x.querySelector('a')?.getAttribute('href') || ''),
        more: doc.querySelector('.d-fans-more')?.textContent || '',
        thumbs: rows.filter((x) => x.querySelector('.d-fans-thumb')).length
      };
    });
    assert.match(fansCheck.head, /같은 무대를 본 다른 팬/, `칸 제목은 소스 상수(실제 "${fansCheck.head}")`);
    assert.equal(fansCheck.rows, 3, `처음엔 3개만 보인다(실제 ${fansCheck.rows})`);
    assert.equal(fansCheck.rowPairs, 0, `다른 팬 줄끼리 겹침 0(실제 ${fansCheck.rowPairs})`);
    assert.equal(fansCheck.outside, 0, `다른 팬 줄이 상세 판 안에 있다(벗어난 줄 ${fansCheck.outside})`);
    assert.equal(fansCheck.aiBadge, 'AI 명예회원', 'AI 명예회원 표시가 있다');
    assert.equal(fansCheck.aiOnRow, 'AI 명예회원', 'AI 표시는 aiTester 줄(fixture 2번째)에 붙는다');
    assert.ok(fansCheck.links.every((l) => l.startsWith('/t/')), `줄이 공개 트리 링크(/t/…)다: ${JSON.stringify(fansCheck.links)}`);
    assert.ok(fansCheck.thumbs >= 1, '썸네일 줄이 있다(썸네일 없는 줄은 자리를 비우지 않는다)');
    assert.match(fansCheck.more, /더 보기/, "나머지는 '더 보기'로");
    const afterMore = await page7.evaluate(async () => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      doc.querySelector('.d-fans-more')?.click();
      await new Promise((res) => setTimeout(res, 250));
      return [...doc.querySelectorAll('.d-fans > li')].filter((x) => x.querySelector('.d-fans-row')).length;
    });
    assert.equal(afterMore, 5, `'더 보기'로 나머지가 보인다(실제 ${afterMore})`);
    const emptyCheck = await page7.evaluate(async () => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const hub = [...doc.querySelectorAll('#gsvg g[role="button"]')].find((g) => (g.getAttribute('aria-label') || '').startsWith('노래'));
      hub?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((res) => setTimeout(res, 700));
      return {
        empty: doc.querySelector('.d-fans-empty')?.textContent || '',
        head: doc.querySelector('.d-fanshead')?.textContent || '',
        overflow: Math.max(0, doc.documentElement.scrollWidth - doc.documentElement.clientWidth)
      };
    });
    assert.equal(emptyCheck.head, '같은 노래를 담은 다른 팬', '노래 허브의 칸 제목(소스 상수)');
    assert.equal(emptyCheck.empty, '아직 같은 노래를 담은 다른 팬이 없어요', `빈 상태 문구(실제 "${emptyCheck.empty}")`);
    assert.equal(emptyCheck.overflow, 0, `다른 팬 칸이 있어도 가로 넘침 0(실제 ${emptyCheck.overflow})`);
    await ctx7.close();
    }

    if (auditSelected('map', 'shell')) {
    // 주소로 열리는지(#my/graph) — 셸이 그래프 보기를 화면 파일로 띄우는지 단정한다(메뉴 단추는 없다).
    const ctx8 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx8.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx8.route('**://i.ytimg.com/**', THUMB);
    await ctx8.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx8.route('**/api/workspace**', (r) => r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ revision: 1, state: { version: 1, trees: [graphTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
    }));
    const page8 = await ctx8.newPage();
    await page8.goto(`${base}/v41/?account=1#my/graph`, { waitUntil: 'load' });
    const graphByHash = await frameOf(page8, /track60-graph/);
    assert.ok(graphByHash, '#my/graph 주소로 그래프 보기가 열린다(메뉴 연결 없이 주소로만)');
    // 프레임이 열렸어도 주소가 틀리면 배포가 4.0 첫 화면으로 되돌려 준다(2026-11-16 보고) — 문서 표시까지 본다.
    // 의견 #26 수정으로 트리 값이 쿼리에 붙을 수 있다 — 하위 폴더 경로 자체는 그대로다.
    assert.match(graphByHash.url(), /views\/graph\/track60-graph\.html(?:\?|$)/, '#my/graph 프레임 주소에 그래프 하위 폴더가 있다');
    assert.equal(await graphByHash.evaluate(() => document.documentElement.getAttribute('data-v41-screen')), 'graph', '#my/graph 프레임 문서가 그래프 화면이다');
    await ctx8.close();
    }

    if (auditSelected('home')) {
    // 261117 대표 결정: 글자 카드 세부 검사(존재·줄·말줄임·배치)는 1440에서 한다 — 390은 가운데가 커져
    // 위·아래 띠가 카드를 못 담아 안전망이 궤도 카드를 숨길 수 있다(소수 카드 숨김 계약은
    // '#657 후속 261117' 단언이 본다). 390에서 이 상태의 겹침 검사는 보이는 카드가 없어 자동 만족이다.
    if (width === 1440) {
    // shadowRoot 안에서 줄(감정·날짜·제목·알림)을 지키는지 — 제목이 3줄 높이 안(max-height 절단)·카드 안 배치·
    // '첫 순간' 배지와 감정 칩 겹침 0을 수치로 단정한다. 카드는 그림자 안에 있으므로 shadowRoot로
    // 스코핑한다(#730과 같은 판정). 셸이 lt41-date-style 동기화로 프레임을 다시 띄우므로 매번 전 프레임 검사.
    const ctx9 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx9.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.homeCards', 'mine'); } catch {} }, theme);
    await ctx9.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"><rect width="120" height="90" fill="#282828"/><text x="60" y="52" font-size="18" fill="#777" text-anchor="middle">...</text></svg>' }));
    await ctx9.route('**/api/**', (r) => {
      if (/api\/workspace/.test(r.request().url())) {
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [thumbTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-16T00:00:00.000Z' }) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    });
    const page9 = await ctx9.newPage();
    await page9.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    let homeFrame = null, cardCheck = null;
    /* 이슈 928: 셸은 부팅 때 첫 화면을 두 번 띄운다(기록 도착 전 예시 트리 → 도착 뒤 실제 트리, 두 장 교대).
       교대 창(reveal 뒤 600ms)에는 숨은 옛 장(#view-next — '다음 화면 준비' 슬롯)에 카드가 온전히 그려져 있고
       page.frames()가 그 숨은 장을 먼저 돌려준다. 내용만 보고 골랐더니 숨은 장의 rect 0(감정 0/날짜 0)을 재어
       가짜 결함을 냈다. 그래서 '지금 보이는 장'(frameElement가 hidden·inert가 아닌 장)만 고르고, 재는 사이에
       장이 바뀌면(hiddenFrame) 다시 고른다 — 단정 기준(3줄·같은 줄·겹침·넘침)은 그대로다. */
    const measureCards = () => {
      const fe = window.frameElement;
      if (!fe || fe.hidden || fe.hasAttribute('inert')) return { hiddenFrame: true, cards: 0, bad: [], overflow: 0 };
      const sh = document.getElementById('orbit').shadowRoot;
      const cards = [...sh.querySelectorAll('.card .lt-fallback-card, .recent-media .lt-fallback-card')];
      const bad = [];
      for (const card of cards) {
        const cr = card.getBoundingClientRect();
        const title = card.querySelector('.lt-fallback-title');
        if (!title) { bad.push('제목 칸이 없다'); continue; }
        const tcs = getComputedStyle(title);
        const limit = parseFloat(tcs.fontSize) * parseFloat(tcs.lineHeight) * 3 + 2;
        if (title.clientHeight > limit) bad.push(`제목이 3줄 높이를 넘는다(${title.clientHeight}px > ${Math.round(limit)}px — max-height 3줄 절단)`);
        const inside = (el) => { const r = el.getBoundingClientRect(); return r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1 && r.left >= cr.left - 1 && r.right <= cr.right + 1; };
        for (const sel of ['.lt-fallback-head', '.lt-fallback-title', '.lt-fallback-notice']) {
          const el = card.querySelector(sel);
          if (el && !inside(el)) bad.push(sel + '이(가) 카드 밖으로 나온다');
        }
        const emo = card.querySelector('.lt-fallback-emotion');
        const date = card.querySelector('.lt-fallback-date');
        if (emo && date) {
          const er = emo.getBoundingClientRect(), dr = date.getBoundingClientRect();
          /* 감정 칩 박스는 패딩을 포함해 날짜 칸과 최대 4px 맞닿을 수 있다(글자 충돌 아님 — 2070 줌 실측).
             판정은 '날짜가 감정보다 한 줄 아래에서 시작하는가'(각자 다른 줄)로 한다. */
          if (!(dr.top >= er.top + parseFloat(getComputedStyle(emo).fontSize) - 1)) bad.push('감정과 날짜가 같은 줄에 붙어 있다(감정 ' + Math.round(er.top) + ' / 날짜 ' + Math.round(dr.top) + ')');
        }
        /* 4px 이하는 절대 위치 알림(하단 고정)·반올림 한계 — 시각 결함이 아니다(2070·1440 실측). */
        if (card.scrollHeight > card.clientHeight + 4) bad.push(`카드 내용이 카드 밖으로 넘친다(${card.scrollHeight - card.clientHeight}px)`);
      }
      for (const fm of [...sh.querySelectorAll('.card .firstMark')]) {
        const fb = fm.parentElement?.querySelector('.surface .lt-fallback-card');
        const emo = fb?.querySelector('.lt-fallback-emotion');
        if (!fb || !emo) continue;
        const a = fm.getBoundingClientRect(), b = emo.getBoundingClientRect();
        const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ox * oy > 0) bad.push(`'첫 순간' 배지와 감정 칩이 겹친다(${Math.round(ox * oy)}px²)`);
      }
      return { cards: cards.length, bad, overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth) };
    };
    for (let i = 0; i < 80 && !cardCheck; i++) {
      for (const fr of page9.frames()) {
        if (fr === page9.mainFrame()) continue;
        const shown = await fr.evaluate(() => {
          const fe = window.frameElement;
          if (!fe || fe.hidden || fe.hasAttribute('inert')) return false;
          return !!document.getElementById('orbit')?.shadowRoot?.querySelector('.card .lt-fallback-title');
        }).catch(() => false);
        if (!shown) continue;
        homeFrame = fr;
        cardCheck = await fr.evaluate(measureCards).catch(() => null);
        if (cardCheck && !cardCheck.hiddenFrame) break;
        cardCheck = null; homeFrame = null;
      }
      if (!cardCheck) await page9.waitForTimeout(300);
    }
    assert.ok(homeFrame && cardCheck, '첫 화면 글자 카드가 그려진다(내려간 영상 → 글 카드, 보이는 장)');
    assert.ok(cardCheck.cards >= 1, `첫 화면 글자 카드 수(실제 ${cardCheck.cards})`);
    assert.deepEqual(cardCheck.bad, [], `첫 화면 글자 카드 줄·말줄임·배치: ${JSON.stringify(cardCheck.bad)}`);
    assert.equal(cardCheck.overflow, 0, `첫 화면 가로 넘침 0(실제 ${cardCheck.overflow})`);
    await take(page9, '첫 화면 글자 카드');
    await ctx9.close();
    }
    } // width 1440 — 390 리본은 별도 겹침 시험이 담당한다

    await context.close();
    return rows;
  };

  try {
    // 두 조합씩 나란히(같은 브라우저의 다른 문맥) — 잡 시간을 지키기 위해서다.
    for (let i = 0; i < COMBOS.length; i += 2) {
      const pairs = await Promise.all(COMBOS.slice(i, i + 2).map(([size, theme]) => runCombo(size, theme)));
      for (const rows of pairs) for (const row of rows) (knownHit(row.항목, row.줄) ? known : fresh).push(row);
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (known.length) console.log(`#657 알려진 문제(${known.length}건 — KNOWN 목록에 있다, 기준 그대로):\n` + known.map((r) => '  ' + r.줄).join('\n'));
  assert.deepEqual(fresh, [], `알려진 문제 밖의 새 화면 실패 ${fresh.length}건:\n` + fresh.map((r) => '  ' + r.줄).join('\n'));
});

// #713 후속(2026-11-16 보고): #my/graph가 그래프가 아니라 첫 화면으로 열렸다 — screenUrl이 그래프의
// 하위 폴더(views/graph/)를 빠뜨려 없는 주소를 배포가 4.0 첫 화면(SPA 폴백)으로 되돌려 줬다.
// 세 경우 모두 iframe 파일 이름·프레임 문서 표시(data-v41-screen)·주소를 문자로 기록해 단정한다(눈 판단 없음).
test('#my/graph는 로그인 진입·로그인 왕복·hash 이동 세 경우 모두 그래프 화면을 연다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const GRAPH_FRAME = /views\/graph\/track60-graph\.html/;
  const workspace = (r, owned) => r.fulfill({
    status: owned ? 200 : 401, contentType: 'application/json',
    body: owned
      ? JSON.stringify({ revision: 1, state: { version: 1, trees: [graphTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' })
      : '{"error":"auth"}'
  });
  const frameShown = (file) => () => {
    const f = document.getElementById('view');
    return !!f && !f.hidden && new RegExp(file).test(f.contentWindow?.location?.href || '');
  };
  const graphState = async (page) => {
    const f = await frameOf(page, GRAPH_FRAME);
    const screen = f ? await f.evaluate(() => document.documentElement.getAttribute('data-v41-screen') || '') : '';
    return { frame: f ? f.url() : '(프레임 없음)', screen, hash: await page.evaluate(() => location.hash) };
  };
  try {
    // ① 로그인된 상태에서 주소창에 #my/graph 입력(새 페이지 로드).
    const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    await ctx1.route('**://i.ytimg.com/**', THUMB);
    await ctx1.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx1.route('**/api/workspace**', (r) => workspace(r, true));
    const page1 = await ctx1.newPage();
    await page1.goto(`${base}/v41/#my/graph`, { waitUntil: 'load' });
    await page1.waitForFunction(frameShown('track60-graph'), null, { timeout: 20000 });
    const got1 = await graphState(page1);
    assert.match(got1.frame, GRAPH_FRAME, '① 로그인 상태 #my/graph: iframe 파일이 views/graph/track60-graph.html이다');
    assert.equal(got1.screen, 'graph', '① 프레임 문서가 그래프 화면이다(data-v41-screen)');
    assert.match(got1.hash, /^#my\/graph/, '① 주소가 #my/graph로 남는다');
    await ctx1.close();

    // ② 로그아웃 상태에서 #my/graph로 들어와 로그인을 거쳐 돌아온 경우 — 같은 탭이 hash 없이 돌아오고
    // 보관 경로(pending-owner-route)로 그래프를 되살린다. 로그인 왕복은 ?account=1 돌아옴 + 회원 응답으로 흉내 낸다.
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    let owned = false;
    await ctx2.route('**://i.ytimg.com/**', THUMB);
    await ctx2.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx2.route('**/api/workspace**', (r) => workspace(r, owned));
    const page2 = await ctx2.newPage();
    await page2.goto(`${base}/v41/#my/graph`, { waitUntil: 'load' });
    await page2.waitForTimeout(1200);
    const stash = await page2.evaluate(() => sessionStorage.getItem('lovetree.v41.pending-owner-route.v1') || '');
    assert.equal(stash, '#my/graph', '② 로그인 전 보관 경로가 남는다');
    owned = true;
    await page2.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page2.waitForFunction(frameShown('track60-graph'), null, { timeout: 20000 });
    const got2 = await graphState(page2);
    assert.match(got2.frame, GRAPH_FRAME, '② 로그인 왕복 뒤에도 그래프 화면을 연다');
    assert.equal(got2.screen, 'graph', '② 프레임 문서가 그래프 화면이다');
    assert.match(got2.hash, /^#my\/graph/, '② 돌아온 뒤 주소가 #my/graph로 쓰인다');
    await ctx2.close();

    // ③ 다른 화면(책)에 있다가 hash만 #my/graph로 바꾼 경우.
    const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    await ctx3.route('**://i.ytimg.com/**', THUMB);
    await ctx3.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx3.route('**/api/workspace**', (r) => workspace(r, true));
    const page3 = await ctx3.newPage();
    await page3.goto(`${base}/v41/#my/book`, { waitUntil: 'load' });
    await page3.waitForFunction(frameShown('track59-sketchbook'), null, { timeout: 20000 });
    await page3.evaluate(() => { location.hash = '#my/graph'; });
    await page3.waitForFunction(frameShown('track60-graph'), null, { timeout: 20000 });
    const got3 = await graphState(page3);
    assert.match(got3.frame, GRAPH_FRAME, '③ hash만 바꿔도 그래프 화면을 연다');
    assert.equal(got3.screen, 'graph', '③ 프레임 문서가 그래프 화면이다');
    assert.match(got3.hash, /^#my\/graph/, '③ 주소가 #my/graph다');
    await ctx3.close();
  } finally {
    await browser.close();
    server.close();
  }
});

// 261116 대표 지적 — 운영센터 머리줄이 본 화면 셸 머리줄과 같은 규칙인지 숫자로 판정한다.
// 390·1440·2560에서 셸(/v41/)과 운영센터(admin.html)의 로고 left·오른쪽 끝 단추 right·머리줄 높이가
// 오차 2px 안에서 같아야 한다. 관리자 세션은 가짜 API(세션 관리자·빈 목록)로 만들고, 새 시험 파일 없이
// 이 검사기 파일에 둔다. 셸과 운영센터는 같은 문맥의 다른 탭으로 열어 같은 뷰포트에서 잰다.
const headerEdges = () => {
  const header = document.querySelector('.app-header');
  const brand = header.querySelector('.brand');
  const rightBtn = [...header.querySelectorAll('button, a')]
    .filter((el) => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && el.getBoundingClientRect().width > 0; })
    .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
  const box = header.getBoundingClientRect();
  return {
    logoLeft: Math.round(brand.getBoundingClientRect().left),
    rightBtnRight: rightBtn ? Math.round(rightBtn.getBoundingClientRect().right) : 0,
    rightBtnName: rightBtn ? `${rightBtn.tagName.toLowerCase()}.${[...rightBtn.classList].join('.')}` : '(없음)',
    height: Math.round(box.height)
  };
};
test('운영센터 머리줄이 본 화면 셸 머리줄과 같은 폭·위치다(390·1440·2560 — 로고 left·오른쪽 끝 단추 right·높이, 오차 2px)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1440, 2560]) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await context.route('**://i.ytimg.com/**', THUMB);
      // 뒤에 등록한 것이 이긴다 — 공통 응답을 먼저, 관리자 응답을 나중에.
      await context.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
      await context.route('**/api/admin/session', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true }) }));
      await context.route('**/api/admin/feedback', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"feedback":[]}' }));
      await context.route('**/api/admin/journals', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"journals":[]}' }));
      await context.route('**/api/community/admin/reports', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"reports":[]}' }));
      const shell = await context.newPage();
      await shell.goto(`${base}/v41/`, { waitUntil: 'load' });
      await shell.waitForSelector('.app-header', { timeout: 10000 });
      await shell.waitForTimeout(400);
      const admin = await context.newPage();
      await admin.goto(`${base}/admin.html`, { waitUntil: 'load' });
      await admin.waitForSelector('.app-header .brand', { timeout: 10000 });
      await admin.waitForTimeout(400);
      const s = await shell.evaluate(headerEdges);
      const a = await admin.evaluate(headerEdges);
      assert.ok(Math.abs(a.logoLeft - s.logoLeft) <= 2, `${width}: 로고 left가 셸과 같다(셸 ${s.logoLeft} / 운영센터 ${a.logoLeft})`);
      assert.ok(Math.abs(a.rightBtnRight - s.rightBtnRight) <= 2, `${width}: 오른쪽 끝 단추 right가 셸과 같다(셸 ${s.rightBtn}=${s.rightBtnRight} / 운영센터 ${a.rightBtn}=${a.rightBtnRight})`);
      assert.ok(Math.abs(a.height - s.height) <= 2, `${width}: 머리줄 높이가 셸과 같다(셸 ${s.height} / 운영센터 ${a.height})`);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

// #1309: 좁은 화면은 소수 카드도 8장 리본으로 유지한다. 카드는 가운데·바닥 보호 구역 위에 둔다.
test('#1309 후속: 좁은 화면 소수 카드 계정은 있는 카드로 리본을 유지한다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  const { createTree, addMoment } = await import('../public/v41/domain.mjs');
  let t = createTree({ subject: '시험', title: '카드 적은 트리', note: '기록', emotion: '설렘', date: '2026-11-11', url: '' }, '2026-11-16T00:00:00.000Z');
  t = addMoment(t, { subject: '시험', title: '사진 순간', note: '기록', emotion: '즐거움', date: '2026-11-11', url: '' }, t.moments[0].id, '2026-11-16T00:01:00.000Z');
  t.moments[1].mediaMetadata = { thumbnail: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#8a5a6e"/></svg>').toString('base64') };
  t = addMoment(t, { subject: '시험', title: '메모 순간', note: '기록', emotion: '그리움', date: '2026-11-12', url: '' }, t.moments[1].id, '2026-11-16T00:02:00.000Z');
  const fewTrees = [t];
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await context.addInitScript((theme) => {
      try {
        localStorage.setItem('lt41.theme', theme);
        localStorage.setItem('lt41.dateStyle', 'dot');
        localStorage.setItem('lt41.titleDisplay', 'both');
        localStorage.setItem('lt41.homeCards', 'mine');
      } catch {}
    }, 'night');
    await context.route('**://i.ytimg.com/**', THUMB);
    await context.route('**/api/**', (r) => {
      if (/api\/workspace/.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: fewTrees, prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-16T00:00:00.000Z' }) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    });
    const page = await context.newPage();
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(6000);
    const visible = await page.evaluate(() => {
      // 셸이 프레임을 갈아끼운다(#view·#view-next) — 지금 보이는 쪽의 궤도를 본다(예전 프레임의 예시 궤도와 섞이지 않게).
      const els = [...document.querySelectorAll('#view,#view-next')].filter((e) => e.getClientRects().length > 0 && !e.hidden);
      const sh = (els[0] || document.getElementById('view'))?.contentDocument?.getElementById('orbit')?.shadowRoot;
      if (!sh) return null;
      return [...sh.querySelectorAll('button.card')].filter((c) => getComputedStyle(c).display !== 'none').length;
    });
    assert.ok(visible > 0 && visible <= 8, `390 소수 카드 계정: 있는 카드로 리본을 유지한다(실제 ${visible}장)`);
    await context.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// #1309: 390의 리본도 다른 층 카드와 마찬가지로 바닥 링크 줄 위에서 자른다.
// 눈이 아니라 수치로 판정한다 — 보이는 카드 수, 카드↔링크 겹침 쌍 0, 카드 아래끝 ≤ 링크 줄 top−8(1440도 겹침 0).
test('#657 후속 261117: 카드 층은 바닥 링크 줄 위에서 자른다(390 few·many, 1440)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  const { createTree, addMoment } = await import('../public/v41/domain.mjs');
  const treeWith = (n) => {
    let t = createTree({ subject: '시험', title: '카드 계정', note: '기록', emotion: '설렘', date: '2026-11-11', url: '' }, '2026-11-16T00:00:00.000Z');
    for (let i = 1; i < n; i++) {
      t = addMoment(t, { subject: '시험', title: `순간 ${i}`, note: '기록', emotion: '설렘', date: '2026-11-11', url: '' }, t.moments[i - 1].id, `2026-11-16T00:0${i % 10}:00.000Z`);
      t.moments[i].mediaMetadata = { thumbnail: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#8a5a6e"/></svg>').toString('base64') };
    }
    return t;
  };
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const [label, width, count] of [['few-390', 390, 3], ['many-390', 390, 12], ['many-1440', 1440, 12]]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.homeCards', 'mine'); } catch {} });
      await ctx.route('**://i.ytimg.com/**', THUMB);
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [treeWith(count)], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-16T00:00:00.000Z' }) }));
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(6000);
      const measured = await page.evaluate(() => {
        const frames = [...document.querySelectorAll('#view,#view-next')].filter((f) => f.getClientRects().length > 0 && !f.hidden);
        const sh = (frames[0] || document.getElementById('view'))?.contentDocument?.getElementById('orbit')?.shadowRoot;
        const cards = sh ? [...sh.querySelectorAll('button.card')].filter((c) => getComputedStyle(c).display !== 'none') : [];
        const rects = cards.map((c) => {
          const a = c.getBoundingClientRect(), s = c.querySelector('.surface')?.getBoundingClientRect() || a;
          return { l: Math.min(a.left, s.left), r: Math.max(a.right, s.right), t: Math.min(a.top, s.top), b: Math.max(a.bottom, s.bottom) };
        });
        const allLinks = [...document.querySelectorAll('.home-links a,.home-links button')].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent.trim().slice(0, 8), l: r.left, r: r.right, t: r.top, b: r.bottom, shown: r.r > r.l && r.b > r.t }; });
        const links = allLinks.filter((l) => l.shown);
        const overlaps = rects.reduce((n, c) => n + links.filter((l) => Math.min(c.r, l.r) - Math.max(c.l, l.l) > 0 && Math.min(c.b, l.b) - Math.max(c.t, l.t) > 0).length, 0);
        const lr = document.querySelector('.home-links')?.getBoundingClientRect();
        window.scrollTo(0, document.documentElement.scrollHeight);
        const scroll = { scrollHeight: document.documentElement.scrollHeight, clientHeight: document.documentElement.clientHeight, links: allLinks.map((l) => ({ text: l.text, shown: l.shown, top: Math.round(l.t), bottom: Math.round(l.b), inView: !l.shown || (l.t >= -1 && l.b <= globalThis.innerHeight + 1) })) };
        return { count: cards.length, overlaps, ceiling: lr ? Math.round(lr.top) - 8 : null, lowest: rects.length ? Math.round(Math.max(...rects.map((c) => c.b))) : null, scroll };
      });
      assert.equal(measured.overlaps, 0, `${label}: 카드↔바닥 링크 겹침 ${measured.overlaps}쌍`);
      if (label === 'few-390') assert.ok(measured.count > 0 && measured.count <= 8, `390 소수 카드 계정: 보이는 리본 카드 ${measured.count}장`);
      if (measured.ceiling > 0 && measured.lowest !== null) assert.ok(measured.lowest <= measured.ceiling, `${label}: 카드 아래끝 ${measured.lowest} > 링크 줄 위 ${measured.ceiling}`);
      assert.equal(measured.scroll.links.length, 5, `${label}: 바닥 링크 5개를 잰다`);
      assert.ok(measured.scroll.links.every((l) => l.inView), `${label}: 맨 아래 스크롤 뒤 링크가 화면 밖 — ${JSON.stringify(measured.scroll.links)}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// 2026-11-17 11:28 대표 지적: 같은 탭 줄이니 글자 크기·굵기를 맞추고, 고른 칸은 묶음 안쪽을 꽉 채운다.
test('#657 후속 261117: 상단 탭 글자 통일과 고른 탭 칸 높이(390·1440 × 정원·밤)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const { createTree } = await import('../public/v41/domain.mjs');
  const oneTree = [createTree({ subject: '시험', title: '모아둔 순간', note: '기억', emotion: '설렘', date: '2026-11-17', url: '' }, '2026-11-17T00:00:00.000Z')];
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) {
      for (const width of [1440, 390]) {
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: oneTree, prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-17T00:00:00.000Z' }) }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
        await page.waitForFunction(() => !document.getElementById('tree-views')?.hidden, null, { timeout: 10000 });
        const fonts = await page.evaluate(() => {
          const style = (sel) => { const s = getComputedStyle(document.querySelector(sel)); return { size: s.fontSize, weight: s.fontWeight, color: s.color }; };
          const topViews = ['track32-bookshelf.html', 'track59-sketchbook.html', 'track58-pinboard.html', 'track56-network.html'];
          return { browse: style('#community-menu'), picker: style('#record-menu'), tabs: [...document.querySelectorAll('#tree-views button[data-view]')].filter((b) => topViews.includes(b.dataset.view)).map((b) => ({ view: b.dataset.view, size: getComputedStyle(b).fontSize, weight: getComputedStyle(b).fontWeight, color: getComputedStyle(b).color, current: b.getAttribute('aria-current') === 'true' })) };
        });
        assert.equal(fonts.tabs.length, 4, `${width}/${theme}: 탭 4개`);
        // 261118 대표 결정 2차 5: 묶음(서재·책·보드·지도)은 글자 14px·같은 굵기로 통일한다 — 둘러보기·트리 고르기는 묶음 밖 13px다.
        // 390에서는 묶음이 접혀 보이지 않으므로(접기 메뉴가 대신 열린다) 글자 크기는 펼친 폭에서만 잰다.
        if (width !== 390) {
          for (const tab of fonts.tabs) {
            assert.equal(tab.size, '14px', `${width}/${theme}/${tab.view}: 묶음 탭 글자 14px`);
            // #1802 디자인 기준 ⑤(대표 결정 11-30): 위쪽 메뉴 여섯 탭은 모두 14px/500으로 같다(이전 400).
            assert.equal(tab.weight, '500', `${width}/${theme}/${tab.view}: 묶음 탭 굵기 500으로 같음`);
          }
        }
        const unselected = fonts.tabs.filter((t) => !t.current);
        assert.ok(unselected.length >= 3, `${width}/${theme}: 고르지 않은 탭 3개 이상`);
        for (const tab of unselected) assert.equal(tab.color, unselected[0].color, `${width}/${theme}/${tab.view}: 탭 글자색 RGB ${tab.color} = ${unselected[0].color}`);
        const labels = { 'track32-bookshelf.html': '서재', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' };
        for (const view of ['track32-bookshelf.html', 'track59-sketchbook.html', 'track58-pinboard.html', 'track56-network.html']) {
          if (width === 390) {
            await page.locator('#mobile-more').click();
            await page.locator('#header-overflow button').filter({ hasText: new RegExp('^' + labels[view] + '$') }).evaluate((el) => el.click());
          } else {
            await page.locator(`#tree-views button[data-view="${view}"]`).click();
          }
          await page.waitForTimeout(250);
          // 누른 탭 위에 마우스가 남아 있으면 hover 바탕이 섞인다 — 바탕0 계약은 마우스를 치운 뒤에 잰다.
          await page.mouse.move(2, 300);
          if (width === 1440) {
            // 261119 대표 결정: 탭은 판 안 칸이 아니라 글자 링크다 — 감싸는 판 배경·테두리 0,
            // 고른 탭은 채움 대신 '밑줄 2px + 진한 글자', 누름 영역은 44px 이상, 고른 탭은 1개.
            const box = await page.evaluate(() => {
              const frame = document.querySelector('.tree-frame');
              const fcs = getComputedStyle(frame);
              const btn = document.querySelector('#tree-views button[aria-current="true"]');
              const cs = getComputedStyle(btn);
              const others = [...document.querySelectorAll('#tree-views button[data-view]')].filter((b) => b !== btn);
              const r = btn.getBoundingClientRect();
              return {
                frameBg: fcs.backgroundColor, frameBorder: parseFloat(fcs.borderTopWidth) || 0,
                bg: cs.backgroundColor, deco: cs.textDecorationLine, thickness: cs.textDecorationThickness, color: cs.color,
                height: Math.round(r.height), border:cs.borderTopWidth, borderColor:cs.borderTopColor, surface:getComputedStyle(document.body).backgroundColor,
                otherBg: others.map((b) => getComputedStyle(b).backgroundColor),
                otherDeco: others.map((b) => getComputedStyle(b).textDecorationLine),
                current: document.querySelectorAll('#tree-views button[aria-current="true"]').length
              };
            });
            assert.equal(box.frameBg, 'rgba(0, 0, 0, 0)', `${width}/${theme}/${view}: 탭을 감싸는 판 배경 없음`);
            assert.equal(box.frameBorder, 0, `${width}/${theme}/${view}: 탭을 감싸는 판 테두리 없음`);
            assert.equal(box.bg, 'rgba(0, 0, 0, 0)', `${width}/${theme}/${view}: 고른 탭 배경 투명`);
            assert.ok(pairContrast(box.color,box.surface)>=4.5, `${width}/${theme}/${view}: 고른 탭 글자 대비 4.5:1 이상`);
            assert.equal(box.deco, 'none', `${width}/${theme}/${view}: 고른 탭은 밑줄 대신 테두리로 표시한다`);
            assert.equal(box.border, '1px'); assert.equal(box.borderColor,box.color); assert.ok(pairContrast(box.borderColor,box.surface)>=3);
            assert.ok(box.height >= 44, `${width}/${theme}/${view}: 탭 누름 영역 ${box.height}px ≥ 44`);
            assert.equal(box.current, 1, `${width}/${theme}/${view}: 현재 화면 표시는 1개`);
            assert.notEqual(box.color, unselected[0].color, `${width}/${theme}/${view}: 고른 탭 글자가 더 진하다`);
            for (const d of box.otherDeco) assert.equal(d, 'none', `${width}/${theme}/${view}: 고르지 않은 탭에 밑줄 없음`);
            for (const b of box.otherBg) assert.equal(b, 'rgba(0, 0, 0, 0)', `${width}/${theme}/${view}: 고르지 않은 탭 배경 투명`);
          }
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
// 2026-11-17 대표 결정: 트리 0개 계정에서도 서재·책·보드·지도 탭이 보이고 각 화면의 빈 상태가 뜬다.
test('#657 후속 261117: 트리 0개 계정의 탭 5개와 화면별 빈 상태(390·1440 × 정원·밤)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) {
      for (const width of [1440, 390]) {
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        const slowTabs=process.env.LT_EMPTY_TABS_SLOW==='1';
        await ctx.route('**/api/workspace**', async (r) => {
          if(slowTabs)await new Promise(resolve=>setTimeout(resolve,600));
          return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-17T00:00:00.000Z' }) });
        });
        const page = await ctx.newPage();
        if(slowTabs){const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});}
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
        if(slowTabs)console.log('# 탭 상태',JSON.stringify(await page.evaluate(()=>{
          const chain=[];for(let e=document.querySelector('#tree-views button[data-view]');e;e=e.parentElement){const s=getComputedStyle(e),r=e.getBoundingClientRect();chain.push({id:e.id,tag:e.tagName,cls:e.className,hidden:e.hidden,display:s.display,visibility:s.visibility,w:r.width,h:r.height,data:{...e.dataset}})}
          return {chain,member:document.body.dataset.member,source:document.body.dataset.recordSource,treeCount:document.body.dataset.treeCount,loading:!document.getElementById('stage-loading')?.hidden};
        })));
        const labels = { 'track32-bookshelf.html': '서재', 'track61-tree.html': '트리', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' };
        const openMore = async () => {
          if (width !== 390) return;
          const open = await page.locator('#header-overflow').evaluate((el) => el.classList.contains('is-open') && !el.hidden);
          if (!open) await page.locator('#mobile-more').click();
          await page.waitForTimeout(200);
        };
        await openMore();
        const tabs = await page.evaluate((labelList) => {
          const folded = innerWidth <= 780;
          const nodes = folded
            ? [...document.querySelectorAll('#header-overflow button')].filter((b) => labelList.includes(b.textContent.trim()))
            : [...document.querySelectorAll('#tree-views button[data-view]')];
          const buttons = nodes.map((b) => {
            const r = b.getBoundingClientRect();
            return { text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), color: getComputedStyle(b).color, current: b.getAttribute('aria-current') === 'true' };
          });
          return { buttons, folded, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, themeButtons: document.querySelectorAll('#theme-toggle').length };
        }, Object.values(labels));
        assert.equal(tabs.buttons.length, 5, `${width}/${theme}: 탭 5개 — ${JSON.stringify(tabs.buttons)}`);
        assert.ok(tabs.buttons.every((b) => b.w > 0 && b.h > 0), `${width}/${theme}: 탭 rect>0 — ${JSON.stringify(tabs.buttons)}`);
        assert.ok(tabs.overflow <= 0, `${width}/${theme}: 가로 넘침 ${tabs.overflow}px`);
        assert.equal(tabs.themeButtons, 1, `${width}/${theme}: 머리줄 테마 단추 1개`);
        const unselectedColors = [...new Set(tabs.buttons.filter((b) => !b.current).map((b) => b.color))];
        assert.equal(unselectedColors.length, 1, `${width}/${theme}: 고르지 않은 탭 글자색 RGB 같음 — ${JSON.stringify(tabs.buttons)}`);
        for (const [view, heading, action] of [
          ['track32-bookshelf.html', '아직 책장이 비어 있어요.', '＋ 새 트리'],
          ['track61-tree.html', '아직 트리가 없어요.', '＋ 첫 순간 추가'],
          ['track59-sketchbook.html', '아직 트리가 없어요.', '＋ 첫 순간 추가'],
          ['track58-pinboard.html', '아직 트리가 없어요.', '＋ 첫 순간 추가'],
          ['track56-network.html', '아직 트리가 없어요.', '＋ 첫 순간 추가']
        ]) {
          await openMore();
          if (tabs.folded) await page.locator('#header-overflow button').filter({ hasText: new RegExp('^' + labels[view] + '$') }).click();
          else await page.locator(`#tree-views button[data-view="${view}"]`).click();
          await page.waitForTimeout(350);
          await openMore();
          const state = await page.evaluate((folded) => {
            const rect = (sel) => {
              const el = document.querySelector(sel);
              if (!el || el.hidden) return null;
              const r = el.getBoundingClientRect();
              return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: Math.round(r.width), h: Math.round(r.height) };
            };
            const overlap = (a, b) => !a || !b ? 0 : Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
            const targets = [['h1', rect('#empty h1')], ['p', rect('#empty p')], ['button', rect('#empty-records')]];
            const blockers = [['updates', rect('.updates-card')], ['toast', rect('#toast')], ['plus', rect('#mobile-add')]];
            return {
              hash: location.hash,
              home: document.body.classList.contains('home-screen'),
              emptyShown: !document.getElementById('empty')?.hidden,
              heading: document.querySelector('#empty h1')?.textContent?.trim(),
              action: document.getElementById('empty-records')?.textContent?.trim(),
              rectsOk: targets.every(([, t]) => t && t.w > 0 && t.h > 0),
              overlaps: targets.flatMap(([tn, t]) => blockers.map(([bn, b]) => [tn + '/' + bn, overlap(t, b)])),
              current: folded
              ? Object.keys({ 'track32-bookshelf.html': '서재', 'track61-tree.html': '트리', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' }).find((v) => { const b = [...document.querySelectorAll('#header-overflow button')].find((x) => x.getAttribute('aria-current') === 'true'); return b && b.textContent.trim() === { 'track32-bookshelf.html': '서재', 'track61-tree.html': '트리', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' }[v]; }) || ''
              : document.querySelector('#tree-views button[aria-current="true"]')?.dataset.view || ''
            };
          }, tabs.folded);
          assert.equal(state.hash, '#' + { 'track32-bookshelf.html': 'shelf', 'track61-tree.html': 'tree', 'track59-sketchbook.html': 'book', 'track58-pinboard.html': 'board', 'track56-network.html': 'network' }[view], `${width}/${theme}/${view}: 주소가 탭에 남는다`);
          assert.equal(state.home, false, `${width}/${theme}/${view}: 첫 화면으로 튕기지 않는다`);
          assert.ok(state.emptyShown, `${width}/${theme}/${view}: 빈 상태가 보인다`);
          assert.equal(state.heading, heading, `${width}/${theme}/${view}: 빈 상태 문구`);
          assert.equal(state.action, action, `${width}/${theme}/${view}: 빈 상태 단추`);
          assert.equal(state.current, view, `${width}/${theme}/${view}: 탭 표시 유지`);
          assert.ok(state.rectsOk, `${width}/${theme}/${view}: 안내 문장·단추 rect>0`);
          const worst = state.overlaps.reduce((a, b) => (b[1] > a[1] ? b : a), ['none', 0]);
          assert.equal(worst[1], 0, `${width}/${theme}/${view}: 안내·단추와 새 소식·알림·＋ 단추 겹침 ${worst[0]} ${worst[1]}px²`);
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// 2026-11-17 대표 지적: 트리가 있는 계정에서도 고르지 않은 탭 글자색이 밤·정원 모두 같아야 한다(빈 상태와 같은 규칙).
test('#657 후속 261117: 트리 있는 계정의 탭 글자색도 같다(정원·밤)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  const { createTree } = await import('../public/v41/domain.mjs');
  const tree = createTree({ subject: '시험', title: '색 확인 트리', note: '기록', emotion: '설렘', date: '2026-11-17', url: '' }, '2026-11-17T00:00:00.000Z');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-17T00:00:00.000Z' }) }));
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForFunction(() => !document.getElementById('tree-views')?.hidden, null, { timeout: 10000 });
      if (width === 390) await page.locator('#mobile-more').click();
      await page.waitForTimeout(200);
      const colors = await page.evaluate(() => {
        const nodes = innerWidth <= 780
          ? [...document.querySelectorAll('#header-overflow button')].filter((b) => ['서재', '책', '보드', '지도'].includes(b.textContent.trim()))
          : [...document.querySelectorAll('#tree-views button[data-view]')];
        return nodes.filter((b) => b.getAttribute('aria-current') !== 'true').map((b) => getComputedStyle(b).color);
      });
      assert.equal(new Set(colors).size, 1, `${width}/${theme}: 고르지 않은 탭 글자색 RGB 같음 — ${JSON.stringify(colors)}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// #972: 눈검사에서 찾은 다섯 가지를 화면의 실제 위치와 크기로 검사한다.
test('#972 서재·책 상세·둘러보기·새 소식 화면 치수', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`화면 시험을 건너뛸 수 없다: ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) for (const [width, height] of [[390, 844], [1440, 900], [2560, 1440]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript((value) => localStorage.setItem('lt41.theme', value), theme);
        // #1366: 이 시험은 선반 그리드의 치수를 지킨다. 회전 기본 변경과 무관하게 선반으로 고정한다.
        await ctx.addInitScript(() => localStorage.setItem('lt41.shelfView', 'shelf'));
        const groups = ['BTS', 'Hearts2Hearts', 'RIIZE'].map(value => ({ value, count: 2 }));
        await ctx.route('**/api/community/**', route => {
          const body = route.request().url().includes('/shares')
            ? { items: [], nextCursor: null, totalVisible: 0, groups, groupsAll: groups }
            : { items: [] };
          return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        });
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/#shelf`);
        await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelector('.book-card')?.getBoundingClientRect().width > 0);
        const shelf = await page.frameLocator('#view').locator('.shelf-screen').evaluate(async el => {
          // 레일 크기 재계산과 책의 이동 효과가 끝난 실제 배치에서 측정한다.
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await Promise.allSettled(el.getAnimations({ subtree: true })
            .filter(a => Number.isFinite(a.effect.getComputedTiming().endTime))
            .map(a => a.finished));
          const rect = sel => el.querySelector(sel).getBoundingClientRect();
          const s = rect('.shelf-viewport'), c = rect('.shelf-controls'), h = rect('.resume-strip');
          const card = rect('.book-card'), cover = rect('.book-cover'), rail = rect('.shelf-rail'), base = rect('.shelf-base');
          const bar = document.querySelector('.lt-screen-toolbar')?.getBoundingClientRect();
          return { count: el.querySelectorAll('.book-card').length, upper: c.top - h.bottom, lower: s.top - c.bottom,
            barGap: bar ? Math.round(h.top - bar.bottom) : null,
            innerGap: cover.top - s.top,
            cardToBase: base.top - card.bottom, firstLeft: card.left - rail.left,
            arrows: [...el.querySelectorAll('.shelf-arrow')].filter(n => !n.hidden).length,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        assert.equal(shelf.count, 1);
        assert.ok(shelf.upper >= 0 && shelf.upper <= 48, `${theme}/${width}: 펼쳐 보기 아래 여백 ${shelf.upper}px`);
        assert.ok(shelf.lower >= 0 && shelf.lower <= 24, `${theme}/${width}: 검색 아래 여백 ${shelf.lower}px`);
        assert.ok(shelf.barGap !== null && shelf.barGap >= 0 && shelf.barGap <= 24, `${theme}/${width}: 이어 보기 띠는 도구 줄 아래에 붙는다(${shelf.barGap}px)`);
        assert.ok(shelf.innerGap >= 0 && shelf.innerGap <= 65, `${theme}/${width}: 책장 안 표지 위 여백 ${shelf.innerGap}px`);
        assert.ok(shelf.cardToBase >= -1 && shelf.cardToBase <= 8, `${theme}/${width}: 책과 선반 사이 ${shelf.cardToBase}px`);
        assert.ok(Math.abs(shelf.firstLeft) <= 4, `${theme}/${width}: 첫 책 왼쪽 오차 ${shelf.firstLeft}px`);
        assert.equal(shelf.arrows, 0, `${theme}/${width}: 한 권이면 화살표 숨김`);
        assert.ok(shelf.overflow <= 1, `${theme}/${width}: 서재 가로 넘침 ${shelf.overflow}px`);

        await page.goto(`${base}/v41/#book`);
        await page.waitForFunction(() => document.querySelector('#view')?.contentWindow?.__TRACK59__?.pageSteps?.().length > 0);
        const frame = page.frames().find(f => f.url().includes('track59-sketchbook'));
        await frame.waitForSelector('.moment[data-moment]');
        await frame.evaluate(() => {
          const card = [...document.querySelectorAll('.moment[data-moment]')].find(el => el.getBoundingClientRect().width > 0);
          showDetail(card.dataset.moment);
        });
        await frame.waitForSelector('#detailSide:not([hidden])');
        const meta = await frame.locator('#detailSide').evaluate(el => ({
          lines: [...el.querySelectorAll('.detail-kicker')].map(n => n.textContent.trim()),
          close: el.querySelector('[data-detail-close]').getBoundingClientRect().height
        }));
        assert.equal(meta.lines.length, 1, `${theme}/${width}: 상세 메타 줄 수`);
        assert.match(meta.lines[0], /사진 · 2026\. 01\. 01 · 끌림/);
        assert.ok(meta.close > 0, '상세 닫기 단추가 남는다');

        if (width === 390 || width === 2560) {
          await page.goto(`${base}/v41/#shelf`);
          await page.waitForFunction(() => typeof document.querySelector('#community-menu')?.onclick === 'function');
          await page.evaluate(() => document.getElementById('community-menu').click());
          await page.waitForSelector('#community-panel[open] .community-favorites-toggle');
          const discover=await page.evaluate(screenWidth=>{
            const rect=sel=>document.querySelector(sel).getBoundingClientRect();
            const row=rect('.community-top-row'),popular=rect('#community-popular-stages');
            const head=rect('#community-panel .panel-heading'),list=rect('.community-results');
            const controls=[...document.querySelectorAll('.community-tabs button,.community-search-toggle,.community-sort-trigger,.community-favorites-toggle')].map(el=>el.getBoundingClientRect());
            const alignment=document.querySelector('#community-popular-stages').hidden?0:
              Math.max(...(screenWidth===390?[row,list]:[row,head,list]).flatMap(r=>[Math.abs(popular.left-r.left),Math.abs(popular.width-r.width)]));
            return {clip:Math.max(0,...controls.map(r=>r.right-innerWidth)),overlap:Math.max(0,...controls.slice(1).map((r,i)=>controls[i].right-r.left)),
              height:Math.min(...controls.map(r=>r.height)),alignment,rail:!!document.querySelector('.community-group-rail')};
          },width);
          assert.equal(discover.clip,0);
          assert.equal(discover.overlap,0);
          assert.ok(discover.height>=44);
          assert.equal(discover.rail,false);
          assert.ok(discover.alignment<=1,theme+'/'+width+': 인기 무대 제목·도구·목록 정렬');
        }

        if (width !== 390) {
          await page.goto(`${base}/v41/#shelf`);
          await page.waitForFunction(() => typeof document.querySelector('#updates-link')?.onclick === 'function');
          await page.evaluate(() => document.querySelector('#updates-link').click());
          await page.waitForSelector('#updates-panel[open] .updates-version');
          const updates = await page.evaluate(() => {
            const head = document.querySelector('#updates-panel .panel-heading').getBoundingClientRect();
            const cards = [...document.querySelectorAll('#updates-panel .updates-version')].map(el => el.getBoundingClientRect());
            return { count: cards.length, maxWidth: Math.max(...cards.map(r => r.width)),
              alignment: Math.max(...cards.map(r => Math.abs(r.left - head.left))) };
          });
          assert.ok(updates.count > 0);
          assert.ok(updates.maxWidth <= 960 && updates.maxWidth >= 900, `${theme}/${width}: 새 소식 카드 폭 ${updates.maxWidth}px`);
          assert.ok(updates.alignment <= 1, `${theme}/${width}: 새 소식 제목과 카드 정렬`);
        }
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

/* #987: 실제 로그인 셸에서 가짜 트리로 카드·메뉴·상세 창의 경계를 잰다. */
test('#987 보드 첫 줄과 모바일 셸 겹침·현재 표시', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const base = 'http://127.0.0.1:' + server.address().port;
  const dest = process.env.LT_VISUAL_987_CAPTURE;
  if (dest) mkdirSync(dest, { recursive: true });
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const makeTree = (count, name) => {
    const input = i => ({ subject: name, title: '화면 검사 순간 ' + (i + 1), note: '가짜 기록을 읽는 화면입니다.', emotion: '설렘', date: '2026-11-' + String(i % 20 + 1).padStart(2, '0'), url: i % 3 === 1 ? 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' : i % 3 === 0 ? 'https://audit.invalid/photo.jpg' : '' });
    let t = createTree(input(0));
    for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id);
    return t;
  };
  async function withPage(width, height, theme, count, run) {
    const trees = [makeTree(count, '좋아하는 무대의 길고 긴 순간들'), makeTree(3, '여름'), makeTree(3, '함께 부른 노래')];
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    try {
      await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
      await ctx.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin !== base) return u.hostname === 'i.ytimg.com' || u.hostname === 'audit.invalid' ? THUMB(route) : route.abort();
        if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: { revision: 1, state: { version: 1, trees, prefs: { displayName: '화면검사 시험계정' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' } });
        if (u.pathname === '/api/account') return route.fulfill({ status: 200, json: { ok: true, email: 'audit@example.invalid', subject: 'visual-audit-fake' } });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, json: { ok: true, items: [] } });
        return route.continue();
      });
      const page = await ctx.newPage();
      await page.goto(base + '/v41/?account=1#shelf');
      await page.waitForFunction(() => window.LT41?.trees?.length === 3 && !document.querySelector('#account-avatar')?.hidden);
      await clickToolbarTreeChoice(page);
      await page.locator('[data-tree-action="shelf"]').click();
      await page.frameLocator('#view').locator('#shelfRail [data-book-index]').first().waitFor();
        await page.waitForFunction(() => {
          const frame = document.querySelector('iframe#view');
          return !frame?.hidden && /track32-bookshelf/.test(frame?.contentWindow?.location.pathname || '') &&
            document.getElementById('view-next')?.hidden &&
            document.getElementById('view-next')?.contentWindow?.location.href === 'about:blank' &&
            !!window.LT41?.tree;
        }, null, { timeout: 5000 });
      await page.locator('#toast').waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});
      const snap = async label => { if (dest) await page.screenshot({ path: join(dest, label + '-' + width + '-' + theme + '.png'), animations: 'disabled' }); };
      await run(page, snap, trees[0]);
    } finally { await ctx.close(); }
  }
  try {
    for (const theme of ['night', 'garden']) {
      for (const width of [360, 375, 390]) await withPage(width, 844, theme, 8, async (page, snap) => {
        await clickToolbarTreeChoice(page);
        await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 5000 });
        const header = await page.evaluate(() => {
          const frame = document.querySelector('iframe#view');
          const doc = frame?.contentDocument;
          const t = doc?.querySelector('button.lt-toolbar-tree-choice');
          const s = document.querySelector('#theme-toggle'), a = t?.querySelector('.lt-toolbar-tree-caret');
          const b = t.getBoundingClientRect(), c = s.getBoundingClientRect(), d = a.getBoundingClientRect(), fr = frame.getBoundingClientRect();
          const hit = doc.elementFromPoint(d.x + d.width/2, d.y + d.height/2);
          const overlap = Math.max(0, Math.min(b.right+fr.left,c.right)-Math.max(b.left+fr.left,c.left))*
            Math.max(0,Math.min(b.bottom+fr.top,c.bottom)-Math.max(b.top+fr.top,c.top));
          return { overlap, arrowVisible: a.contains(hit) || t.contains(hit), arrowGap: b.right-d.right, arrowWidth: d.width, overflow: document.documentElement.scrollWidth-innerWidth };
        });
        console.log('#987 header', width, theme, JSON.stringify(header));
        await snap('tree-menu');
        check(header.overlap === 0 && header.arrowVisible && header.arrowWidth > 0 && header.arrowGap >= 0 && header.arrowGap <= 16 && header.overflow === 0, '트리 ' + width + ' ' + theme + ' ' + JSON.stringify(header));
        await page.locator('#tree-popover [data-tree-close]').click();
        if (width !== 390) return;
        await page.locator('#mobile-more').click();
        const menu = await page.locator('#header-overflow [aria-current=true]').evaluate(el => {
          const cs = getComputedStyle(el);
          return { underline: cs.textDecorationLine, shadow: cs.boxShadow, border: cs.borderTopWidth, ink:cs.color, borderColor:cs.borderTopColor, others: [...el.parentElement.querySelectorAll('button:not([aria-current=true])')].map(b => getComputedStyle(b).textDecorationLine) };
        });
        console.log('#987 menu', width, theme, JSON.stringify(menu));
        await snap('nav-menu');
        check(menu.underline === 'none' && menu.shadow === 'none' && menu.border === '1px' && menu.ink === menu.borderColor && menu.others.every(x => !x.includes('underline')), '접힌 메뉴 ' + theme + ' ' + JSON.stringify(menu));
        await page.locator('#header-overflow').getByRole('menuitem', { name: '책', exact: true }).click();
        await page.frameLocator('#view').locator('.moment[data-moment]').first().waitFor();
        // #1078: 한마디 줄 오른쪽 끝이 ＋ 단추에 덮이지 않는다(상세 창을 열기 전, 단추가 보이는 자리에서 잰다).
        await page.waitForTimeout(250);
        const story = await page.evaluate(() => {
          const f = document.querySelector('#view'), r = f.getBoundingClientRect();
          const el = f.contentDocument.querySelector('#whyMargin [data-story-open]');
          const fab = document.getElementById('mobile-add');
          if (!el || !fab || !fab.getBoundingClientRect().width) return { skipped: true };
          const d = el.getBoundingClientRect(), a = fab.getBoundingClientRect();
          return {
            area: Math.max(0, Math.min(r.x + d.right, a.right) - Math.max(r.x + d.left, a.left)) * Math.max(0, Math.min(r.y + d.bottom, a.bottom) - Math.max(r.y + d.top, a.top)),
            right: Math.round(r.x + d.right), fabLeft: Math.round(a.left), text: el.textContent.trim()
          };
        });
        console.log('#1078 book', theme, JSON.stringify(story));
        check(story.skipped || (story.area === 0 && story.right <= story.fabLeft), '책 한마디 줄 × ＋ 단추 겹침 0 ' + theme + ' ' + JSON.stringify(story));
        const frame = await (await page.locator('#view').elementHandle()).contentFrame();
        await frame.evaluate(() => { const c = [...document.querySelectorAll('.moment[data-moment]')].find(e => e.getBoundingClientRect().width > 0); showDetail(c.dataset.moment); });
        await frame.locator('#detailSide:not([hidden])').waitFor();
        await page.waitForTimeout(200);
        const detail = await page.evaluate(() => {
          const f = document.querySelector('#view'), r = f.getBoundingClientRect(), d = f.contentDocument.querySelector('#detailSide').getBoundingClientRect(), a = document.querySelector('#mobile-add').getBoundingClientRect();
          return { overlap: Math.max(0,Math.min(r.x+d.right,a.right)-Math.max(r.x+d.left,a.left))*Math.max(0,Math.min(r.y+d.bottom,a.bottom)-Math.max(r.y+d.top,a.top)), fabWidth: a.width, detailWidth: d.width };
        });
        console.log('#987 book', theme, JSON.stringify(detail));
        await snap('book-detail');
        check(detail.detailWidth > 0 && detail.overlap === 0, '책 상세 ' + theme + ' ' + JSON.stringify(detail));
        await frame.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        await page.waitForTimeout(200);
        check(await page.locator('#mobile-add').isVisible(), '책 상세 닫은 뒤 순간 추가 ' + theme);
      });
      for (const width of [1440, 2560]) for (const count of [8, 40]) await withPage(width, width === 1440 ? 900 : 1440, theme, count, async (page, snap) => {
        await page.locator('[data-view="track58-pinboard.html"]').click();
        await page.frameLocator('#view').locator('.card[data-id]').first().waitFor();
        const frame = await (await page.locator('#view').elementHandle()).contentFrame();
        await frame.waitForFunction(n => document.querySelectorAll('.card[data-id]').length === n, count);
        await frame.evaluate(() => selectMoment(document.querySelector('.card[data-id]').dataset.id,true));
        await frame.locator('#detail.open').waitFor();
        await frame.waitForFunction(expected => {
          const viewport = document.querySelector('#viewport');
          const world = document.querySelector('#world');
          const cards = [...document.querySelectorAll('.card[data-id]')];
          if (!viewport || !world || cards.length !== expected || viewport.getAnimations().some(animation => animation.playState === 'running')) return false;
          const rect = viewport.getBoundingClientRect();
          if (expected === 8 && cards.filter(card => {
            const box = card.getBoundingClientRect();
            return box.left >= rect.left - 1 && box.right <= rect.right + 1;
          }).length !== 8) return false;
          const key = viewport.clientWidth + '|' + world.style.transform;
          if (key !== window.__lt987BoardLayoutKey) {
            window.__lt987BoardLayoutKey = key;
            window.__lt987BoardLayoutFrames = 1;
            return false;
          }
          window.__lt987BoardLayoutFrames = (window.__lt987BoardLayoutFrames || 0) + 1;
          return window.__lt987BoardLayoutFrames >= 2;
        }, count, { timeout: 10000 });
        const m = await frame.evaluate(() => {
          const title = document.querySelector('.lt-screen-toolbar').getBoundingClientRect(), vp = document.querySelector('#viewport').getBoundingClientRect(), btn = document.querySelector('#cinemaBtn').getBoundingClientRect();
          const cards = [...document.querySelectorAll('.card[data-id]')].map(e => e.getBoundingClientRect());
          return { titleBottom: title.bottom, viewportTop: vp.top, firstTop: Math.min(...cards.map(r=>r.top)), overlap: Math.max(...cards.map(r=>Math.max(0,Math.min(r.right,btn.right,vp.right)-Math.max(r.left,btn.left,vp.left))*Math.max(0,Math.min(r.bottom,btn.bottom,vp.bottom)-Math.max(r.top,btn.top,vp.top)))), visible: cards.filter(r=>r.bottom>vp.top&&r.top<vp.bottom&&r.right>vp.left&&r.left<vp.right).length, horizontalFit: cards.filter(r=>r.left>=vp.left-1&&r.right<=vp.right+1).length };
        });
        console.log('#987 board', width, count, theme, JSON.stringify(m));
        await snap('board-detail-' + count);
        check(m.firstTop >= Math.max(m.titleBottom,m.viewportTop)-1 && m.visible>0 && m.overlap===0 && (count!==8 || m.horizontalFit===8), '보드 ' + width + ' ' + count + ' ' + theme + ' ' + JSON.stringify(m));
      });
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
  assert.deepEqual(failures, []);
});

// #1094 후속: 390 서재 목록 첫 화면(스크롤 전)에서 화면에 붙은 아래 링크 줄이
// '책 속의 트리' 상자 위에 포개지지 않는다(겹침 넓이 0, 상자는 끝까지 보인다).
test('#1094 390 목록 첫 화면 아래 링크 × 책 속의 트리 겹침 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const input = (title, date) => ({ subject: '겹침 시험', title, note: '화면 확인용 가짜 기록', emotion: '설렘', date, url: '' });
  let tree = createTree(input('겹침 시험 책', '2026-11-22'), '2026-11-22T00:00:00.000Z');
  tree = addMoment(tree, input('둘째 순간', '2026-11-21'), tree.moments[0].id, '2026-11-21T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: { bookDisplay: 'list' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-22T00:00:00.000Z' };
  try {
    for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.updatesCardDay', 'audit'); } catch {} }, theme);
        await ctx.route('**/*', (route) => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return u.hostname === 'i.ytimg.com' || u.hostname === 'audit.invalid' ? THUMB(route) : route.abort();
          if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
          if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'audit@example.invalid', subject: 'visual-audit-fake' }) });
          if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
          return route.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1', { waitUntil: 'domcontentloaded' });
        await page.goto(base + '/v41/?account=1#my/shelf', { waitUntil: 'load' });
        await page.waitForFunction(() => window.LT41?.trees?.length === 1 && !document.querySelector('#account-avatar')?.hidden, null, { timeout: 20000 });
        await page.waitForTimeout(1200);
        const frame = page.frames().find((f) => /track32-bookshelf/.test(f.url()));
        assert.ok(frame, '책장 화면이 열린다');
        await frame.waitForSelector('.book-card', { timeout: 10000 });
        await frame.evaluate(() => localStorage.setItem('lt41.bookDisplay', 'list'));
        await frame.locator('.book-card').first().click();
        await frame.waitForFunction(() => document.querySelector('#readerScreen')?.classList.contains('active'));
        await frame.locator('.info-rule').waitFor();
        await page.waitForTimeout(700);
        const m = await page.evaluate(() => {
          const f = document.getElementById('view'), fr = f.getBoundingClientRect(), d = f.contentDocument;
          const links = document.querySelector('.home-links'), ls = getComputedStyle(links), lr = links.getBoundingClientRect();
          const linksShown = ls.display !== 'none' && ls.visibility !== 'hidden' && lr.width > 0 && lr.height > 0;
          const box = d.querySelector('.info-rule'), br = box.getBoundingClientRect();
          const screen = d.querySelector('#readerScreen'), sr = screen.getBoundingClientRect();
          const clip = { left: Math.max(fr.left, fr.left + sr.left), right: Math.min(fr.right, fr.left + sr.right), top: Math.max(fr.top, fr.top + sr.top), bottom: Math.min(fr.bottom, fr.top + sr.bottom) };
          const shown = { left: Math.max(fr.left + br.left, clip.left), right: Math.min(fr.left + br.right, clip.right), top: Math.max(fr.top + br.top, clip.top), bottom: Math.min(fr.top + br.bottom, clip.bottom) };
          const overlap = linksShown
            ? Math.max(0, Math.min(lr.right, shown.right) - Math.max(lr.left, shown.left)) * Math.max(0, Math.min(lr.bottom, shown.bottom) - Math.max(lr.top, shown.top))
            : 0;
          return {
            text: box.textContent.trim(), scrollTop: screen.scrollTop, linksDisplay: ls.display,
            box: { x: Math.round(fr.left + br.left), y: Math.round(fr.top + br.top), width: Math.round(br.width), height: Math.round(br.height) },
            visible: { width: Math.round(Math.max(0, shown.right - shown.left)), height: Math.round(Math.max(0, shown.bottom - shown.top)), bottom: Math.round(shown.bottom) },
            viewportHeight: innerHeight, overlap: Math.round(overlap)
          };
        });
        console.log('#1094 list', theme, JSON.stringify(m));
        assert.match(m.text, /책 속의 트리/, theme + ': ' + m.text);
        assert.equal(m.scrollTop, 0, theme + ': 스크롤 전 첫 화면에서 잰다');
        assert.equal(m.overlap, 0, theme + ': 아래 링크 × 책 속의 트리 겹침 넓이 0 — ' + JSON.stringify(m));
        assert.equal(m.visible.width, m.box.width, theme + ': 트리 상자 가로가 잘리지 않는다 — ' + JSON.stringify(m));
        assert.equal(m.visible.height, m.box.height, theme + ': 트리 상자 세로가 잘리지 않는다 — ' + JSON.stringify(m));
        assert.ok(m.visible.bottom <= m.viewportHeight, theme + ': 트리 상자가 화면 안에 있다 — ' + JSON.stringify(m));
        assert.equal(m.linksDisplay, 'none', theme + ': 390 서재에서는 바닥 링크 줄이 내용 위에 뜨지 않는다 — ' + JSON.stringify(m));
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
});

// #1093: 40권 선반에서 화면에 붙은 바닥 링크가 어떤 책도 덮지 않는다(겹침 넓이 0).
test('#1093 선반 40권 아래 링크와 책 겹침 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const trees = Array.from({ length: 40 }, (_, i) => createTree({ subject: '겹침 시험', title: '책 ' + i, note: '가짜 기록', emotion: '설렘', date: '2026-11-22', url: '' }, '2026-11-22T00:00:00.000Z'));
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) }));
        await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [], groups: [] }) }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees, prefs: { shelfView: 'shelf' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-22T00:00:00.000Z' }) }));
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#my/shelf', { waitUntil: 'load' });
        await page.waitForFunction(() => window.LT41?.trees?.length === 40, null, { timeout: 20000 });
        const frame = await (await page.locator('#view').elementHandle()).contentFrame();
        await frame.waitForSelector('.book-card', { timeout: 10000 });
        await page.waitForTimeout(500);
        const m = await page.evaluate(() => {
          const links = document.querySelector('.home-links');
          const ls = getComputedStyle(links);
          const f = document.getElementById('view'), fr = f.getBoundingClientRect(), d = f.contentDocument;
          const lr = links.getBoundingClientRect();
          let overlap = 0, cards = 0;
          for (const card of d.querySelectorAll('#shelfRail .book-card')) {
            const r = card.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) continue;
            cards++;
            if (ls.display !== 'none' && lr.width > 0 && lr.height > 0) {
              overlap += Math.max(0, Math.min(lr.right, fr.left + r.right) - Math.max(lr.left, fr.left + r.left))
                * Math.max(0, Math.min(lr.bottom, fr.top + r.bottom) - Math.max(lr.top, fr.top + r.top));
            }
          }
          return { cards, linksDisplay: ls.display, overlap: Math.round(overlap), view: d.getElementById('shelfViewport')?.dataset.shelfView };
        });
        console.log('#1093 links', width, JSON.stringify(m));
        assert.equal(m.view, 'shelf', width + ': 선반 보기다');
        assert.equal(m.cards, 40, width + ': 책 40권이 모두 그려진다');
        assert.equal(m.overlap, 0, width + ': 바닥 링크와 책 겹침 넓이 0 — ' + JSON.stringify(m));
        assert.equal(m.linksDisplay, 'none', width + ': 서재에서 바닥 링크 줄이 내용 위에 뜨지 않는다');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
});
test('#1091: 서재·책·보드 화면 도구 줄의 계산값이 같고 390 머리줄은 한 줄이다', { skip: !!skip, timeout: 180000 }, async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const files = { book: 'track59-sketchbook.html', board: 'track58-pinboard.html', shelf: 'track32-bookshelf.html' };
  const content = { book: '.stage', board: '.boardFrame', shelf: '.shelf-screen' };
  try {
    const measure = async (screen, width, theme) => {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/views/${files[screen]}`, { waitUntil: 'load' });
      await page.waitForSelector('.lt-screen-toolbar', { timeout: 15000 });
      const value = await page.evaluate((name) => {
        const bar = document.querySelector('.lt-screen-toolbar');
        // 제목 선택과 새 트리는 고유 단추이므로 공통 도구 단추의 기본 규격을 별도로 실측한다.
        const button = document.createElement('button');
        bar.querySelector('.lt-toolbar-tools').append(button);
        const barStyle = getComputedStyle(bar);
        const buttonStyle = getComputedStyle(button);
        const body = document.querySelector(name === 'book' ? '.stage' : name === 'board' ? '.boardFrame' : '.shelf-screen');
        return {
          height: barStyle.height,
          background: barStyle.backgroundColor,
          buttonHeight: buttonStyle.height,
          fontSize: buttonStyle.fontSize,
          shelfBack: !!document.getElementById('shelfBackBtn'),
          covered: !!body && bar.getBoundingClientRect().bottom > body.getBoundingClientRect().top
        };
      }, screen);
      await ctx.close();
      return value;
    };
    for (const [width, theme] of [[1440, 'night'], [1440, 'garden'], [390, 'night'], [390, 'garden']]) {
      const values = {};
      for (const screen of ['book', 'board', 'shelf']) values[screen] = await measure(screen, width, theme);
      assert.deepEqual({ ...values.book, shelfBack: undefined }, { ...values.board, shelfBack: undefined }, `${width}·${theme}에서 책·보드 줄 계산값이 다르다`);
      assert.deepEqual({ ...values.book, shelfBack: undefined }, { ...values.shelf, shelfBack: undefined }, `${width}·${theme}에서 책·서재 줄 계산값이 다르다`);
      for (const [screen, value] of Object.entries(values)) {
        assert.equal(value.height, width === 390 ? '48px' : '52px');
        assert.equal(value.buttonHeight, '36px');
        assert.equal(value.shelfBack, false, '공통 줄에 중복 서재 단추 없음');
        assert.equal(value.covered, false, '화면 본문이 도구 줄에 가려졌다');
      }
    }
    // #1093: 390에서 셸 머리줄이 두 줄로 접히지 않고 62px 한 줄이다.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(base + '/v41/', { waitUntil: 'load' });
    const headerHeight = await page.evaluate(() => getComputedStyle(document.querySelector('.app-header')).height);
    await ctx.close();
    assert.ok(parseFloat(headerHeight) <= 62, '390 머리줄이 한 줄(62px 이하)이 아니다: ' + headerHeight);
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1026: 첫 누름부터 카드가 보일 때까지 안내와 자리 밀림을 화면에 그려지는 판마다 잰다.
test('#1026 무대 불러오는 중 표시 — 느림 표시·빠름 비표시·자리 밀림 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const share = COMMUNITY_CARDS[0];
  const workspace = { revision: 1, state: { version: 1, trees: [firstTree], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-22T00:00:00.000Z' };
  const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5x8AAAAASUVORK5CYII=', 'base64');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  try {
    for (const [condition, delay, shareDelay] of [['느림', 2000, 2000], ['빠름', 0, 0], ['다시 시도', 0, 11500]]) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com' || /\.(webp|png|jpe?g)$/.test(url.pathname)) {
            if (delay) await wait(delay);
            return route.fulfill({ contentType: 'image/png', body: picture });
          }
          if (url.hostname !== '127.0.0.1') return route.abort();
          if (!url.pathname.startsWith('/api/')) {
            // 둘러보기 코드가 늦게 와도 보이는 단추는 한 번만 눌러 열 수 있어야 한다.
            if (condition === '빠름' && url.pathname.endsWith('/community-panel.mjs')) await wait(500);
            return route.continue();
          }
          const shares = url.pathname === '/api/community/shares';
          const hold = shares ? shareDelay : delay;
          if (hold) await wait(hold);
          const json = shares ? { ok: true, items: [share], totalVisible: 1, nextCursor: '', groups: [], groupsAll: [] }
            : url.pathname === '/api/workspace' ? workspace : { ok: true, items: [] };
          return route.fulfill({ json });
        });

        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1', { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => {
          const record = window.stageAudit = {
            loadingAt: null, retryAt: null, before800At: null, before800Visible: null,
            earlyLoading: false, shownAfter800: false, after800Observed: false,
            after800Visible: false, at10000: null, box: null, cls: 0
          };
          const addShifts = entries => {
            for (const entry of entries) if (!entry.hadRecentInput) record.cls += entry.value;
          };
          const observer = new PerformanceObserver(list => addShifts(list.getEntries()));
          observer.observe({ type: 'layout-shift', buffered: true });
          const visible = el => {
            if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
            const box = el.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
          };
          const notice = () => [...document.querySelectorAll('[role="status"]')].find(el =>
            el.textContent.includes('불러오는 중') && visible(el) && el.innerText.trim() === '불러오는 중'
          );
          const retry = () => [...document.querySelectorAll('button')].find(el => /느리게 불러오고 있어요.*다시 시도/.test(el.textContent) && visible(el));
          // 타이머가 끝난 뒤 화면을 그릴 기회 두 번을 준다. 실행기 속도에 맞춰 기준 시간을 늘리지 않는다.
          const afterPaint = (ms, read) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(read)), ms);
          document.addEventListener('click', () => {
            const start = performance.now();
            const sample = () => {
              const time = performance.now() - start;
              const loading = notice();
              // 800ms 이전에 실제로 그려진 모든 프레임을 검사하고 마지막 프레임을 보관한다.
              // 뒤늦은 CI 타이머가 관찰 예약보다 먼저 실행돼도 완료 판정이 뒤집히지 않는다.
              if (time < 800) {
                record.before800At = time;
                record.before800Visible = !!loading;
                if (loading) record.earlyLoading = true;
              } else if (loading) record.shownAfter800 = true;
              if (loading && record.loadingAt === null) {
                record.loadingAt = time;
                const { x, y, width, height } = loading.getBoundingClientRect();
                record.box = { x, y, width, height };
                const fontSize = parseFloat(getComputedStyle(loading).fontSize);
                record.hasFrame = [...loading.querySelectorAll('*')].some(el => {
                  if (el.childElementCount || el.textContent.trim() || !visible(el)) return false;
                  const rect = el.getBoundingClientRect();
                  return rect.width > fontSize && rect.height > fontSize;
                });
              }
              if (record.retryAt === null && retry()) record.retryAt = time;
              requestAnimationFrame(sample);
            };
            requestAnimationFrame(sample);
            // 늦은 표시 판정은 첫 실제 보임 시각으로 하고, 빠른 응답은
            // 기존처럼 800ms 이후 두 번의 화면 그리기까지 기다려 비표시를 확인한다.
            afterPaint(800, () => {
              record.after800Visible = !!notice();
              record.after800Observed = true;
            });
            // 다시 시도 10초 기준은 기존 그대로 유지한다.
            afterPaint(10000, () => { record.at10000 = !!retry(); });
          }, { capture: true, once: true });
          window.finishStageAudit = () => {
            addShifts(observer.takeRecords());
            return { ...record, loading: !!notice(), retry: !!retry() };
          };
        });
        await page.getByRole('button', { name: '둘러보기', exact: true }).click();
        const card = page.getByRole('button', { name: new RegExp(share.title) });
        if (condition === '다시 시도') {
          await page.getByRole('button', { name: /느리게 불러오고 있어요.*다시 시도/ }).waitFor();
          await page.waitForFunction(() => window.stageAudit.at10000 !== null);
        }
        await page.getByRole('heading', { name: share.title, exact: true }).waitFor();
        const cover = await card.locator('img').elementHandle();
        await page.waitForFunction(img => img.complete && img.naturalWidth > 0 && img.checkVisibility({ opacityProperty: true, visibilityProperty: true }), cover);
        await page.waitForFunction(needsFastCheck => {
          const state = window.finishStageAudit();
          return state.before800At !== null && (!needsFastCheck || state.after800Observed) &&
            !state.loading && !state.retry;
        }, condition === '빠름');
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const result = await page.evaluate(() => window.finishStageAudit());
        console.log('#1026', condition, JSON.stringify(result));
        assert.ok(result.cls <= 0.1, '카드가 보인 뒤 자리 밀림은 0.1 이하다');
        // 800ms 직전까지 실제 관찰한 프레임에서는 안내가 보이면 안 된다.
        assert.ok(result.before800At !== null && result.before800At < 800,
          '0.8초 이전에 불러오는 중 안내의 비표시 상태를 관찰한다');
        assert.equal(result.before800Visible, false, '0.8초 직전 프레임에는 안내가 보이지 않는다');
        assert.equal(result.earlyLoading, false, '0.8초 이전 어느 프레임에서도 안내가 보이지 않는다');
        if (condition === '빠름') {
          assert.equal(result.after800Observed, true, '빠른 응답도 0.8초 이후 두 프레임까지 관찰한다');
          assert.equal(result.after800Visible, false, '빠른 응답에서는 0.8초가 지나도 안내가 보이지 않는다');
          assert.equal(result.loadingAt, null, '즉시 응답하면 0.8초가 지나도 안내가 한 번도 보이지 않는다');
        } else {
          assert.ok(result.loadingAt >= 800 && result.shownAfter800,
            '0.8초가 지난 뒤 실제 화면에 불러오는 중 안내가 보인다');
          assert.equal(result.hasFrame, true, '안내에는 납작한 선보다 폭과 높이가 큰 자리 틀이 보인다');
          const { x, y, width, height } = result.box;
          const stage = await page.getByRole('main').boundingBox();
          assert.ok(x <= stage.x && y <= stage.y && x + width >= stage.x + stage.width && y + height >= stage.y + stage.height, '안내가 내용이 도착할 무대 자리를 차지한다');
        }
        if (condition === '다시 시도') assert.ok(result.retryAt >= 10000 && result.at10000, '다시 시도 단추가 10초부터 보인다');
        else assert.equal(result.retryAt, null, '10초 전에 다시 시도 단추가 보이지 않는다');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});


test('두 칸 전환: 책/목록·선반/회전·보드 같은 크기와 모서리(1440·390)', {skip, timeout:180000}, async()=>{
 const server=await serve();const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 try{
 for(const width of [1440,390])for(const theme of ['night','garden']){
  const ctx=await browser.newContext({viewport:{width,height:width===390?844:900}});
  await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
  try{
   const configs=[
    ['/v41/views/track59-sketchbook.html','#book-display-inline',false],
    ['/v41/views/track59-sketchbook.html','#book-view-toggle',false],
    ['/v41/views/track32-bookshelf.html','#shelf-view-inline',false],
    ['/v41/views/track58-pinboard.html','.boardModeSwitch',false]
   ];
   for(const [url,selector,reveal] of configs){
    const page=await ctx.newPage();
    try{
      await page.goto(base+url,{waitUntil:'load',timeout:15000});
      // 공통 줄이 화면 도구를 접어 정리할 때까지 기다린 뒤 잰다(첫 그림 순간의 빈 칸은 화면 값이 아니다).
      await page.waitForFunction((sel)=>{
        const el=document.querySelector(sel);
        if(!el)return false;
        const bs=[...el.children].filter(n=>n.tagName==='BUTTON');
        return bs.length===2&&bs.every(b=>b.getBoundingClientRect().width>0);
      },selector,{timeout:10000});
      const data=await page.evaluate(({selector,reveal})=>{
        const parent=document.querySelector(selector);
        if(!parent)return null;
        if(reveal)parent.hidden=false;
        const buttons=[...parent.children].filter(n=>n.tagName==='BUTTON');
        const measure=(el)=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {width:r.width,height:r.height,radius:s.borderRadius}};
        return {group:measure(parent),buttons:buttons.map(measure)};
      },{selector,reveal});
      assert.ok(data,width+'/'+theme+'/'+selector+' 전환 없음');
      assert.equal(data.buttons.length,2);
      assert.ok(data.buttons[0].width>0&&data.buttons[0].height>0,width+'/'+theme+'/'+selector+' 빈 칸');
      assert.deepEqual(data.buttons[0],data.buttons[1],width+'/'+theme+'/'+selector+' 두 칸 치수');
    }finally{await page.close()}
   }
  }finally{await ctx.close()}
 }
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});

// 화면 전체(머리줄 + 현재 보이는 책/서재/보드 iframe)를 함께 보며 같은 전환 두 벌을 금지한다.
test('화면 전환 단추 중복 0: 서재·책·보드 1440·390 밤·정원', {skip, timeout:180000}, async()=>{
 const server=await serve();
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 const workspace={revision:1,state:{version:1,trees:[firstTree],prefs:{}},subject:'시험계정',writeSubjectBound:true,savedAt:'2026-11-23T00:00:00.000Z'};
 try{
  for(const [width,height] of [[1440,900],[390,844]])for(const theme of ['night','garden'])for(const screen of ['shelf','book','board']){
   const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
   await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1')},theme);
   await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
   await ctx.route('**/api/workspace**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)}));
   const page=await ctx.newPage();
   try{
    await page.goto(base+'/v41/?account=1#my/'+screen,{waitUntil:'load',timeout:20000});
    await page.waitForFunction(screen=>{
      const f=[...document.querySelectorAll('#view,#view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
      const target={shelf:'track32-bookshelf',book:'track59-sketchbook',board:'track58-pinboard'}[screen];
      try{return f?.contentWindow?.location?.pathname.includes(target)}catch{return false}
    },screen,{timeout:20000});
     // 주소가 바뀐 뒤 줄이 만들어지기 전을 재지 않는다 — 공통 줄과 전환 단추가 생길 때까지 기다린다(원인 대기).
     await page.waitForFunction(()=>{
       const f=[...document.querySelectorAll('#view,#view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
       try{
         const doc=f?.contentDocument;
         const bar=doc?.querySelector('.lt-screen-toolbar');
         return !!bar&&!!bar.querySelector('.lt-toolbar-tools')&&doc.querySelectorAll('.view-toggle,.boardModeSwitch,.shelf-view-inline').length>0;
       }catch{return false}
     },null,{timeout:20000});
    const result=await page.evaluate(()=>{
      const frame=[...document.querySelectorAll('#view,#view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
      const inner=frame.contentDocument;
      const visible=el=>{
        if(!el||el.hidden||el.getClientRects().length===0)return false;
        const box=el.getBoundingClientRect();
        if(box.width===0||box.height===0)return false;
        for(let n=el;n;n=n.parentElement){
          const st=n.ownerDocument.defaultView.getComputedStyle(n);
          if(st.display==='none'||st.visibility==='hidden'||st.opacity==='0')return false;
        }
        return true;
      };
      const groups=[...document.querySelectorAll('.view-toggle,.boardModeSwitch,.shelf-view-inline'),
                    ...inner.querySelectorAll('.view-toggle,.boardModeSwitch,.shelf-view-inline')]
        .filter(el=>visible(el))
        .map(el=>[...el.children].filter(x=>x.tagName==='BUTTON').map(x=>x.textContent.trim()).join('|'))
        .filter(Boolean);
      return {
        groups,
        shelfInside:visible(inner.getElementById('shelf-view-inline')),
        bookInside:visible(inner.getElementById('book-display-inline')),
        bookPages:visible(inner.getElementById('book-view-toggle')),
        boardInside:visible(inner.querySelector('.boardModeSwitch'))
      };
    });
    const prefix=width+'/'+theme+'/'+screen;
    assert.equal(new Set(result.groups).size,result.groups.length,prefix+' 같은 전환이 두 곳에 보인다: '+JSON.stringify(result.groups));
    if(screen==='shelf'){
      assert.equal(result.shelfInside,true,prefix+' 도구 줄 전환 보임(머리줄 토글은 걷어냈다)');
      assert.equal(result.groups.filter(s=>s==='선반|회전').length,1,prefix+' 서재 전환 단추는 반드시 한 벌');
    }
    if(screen==='book'){
      assert.equal(result.bookInside,true,prefix+' 책의 책/목록 전환 유지');
      assert.equal(result.groups.filter(s=>s==='1장|2장').length,1,prefix+' 책의 1장/2장 전환 유지');
      assert.equal(result.groups.filter(s=>s==='책|목록').length,1,prefix+' 책/목록 전환 한 벌');
    }
    if(screen==='board')assert.equal(result.boardInside,true,prefix+' 보드 전환 유지');
   }finally{await ctx.close()}
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

// #1026: 최초 진입의 셸 머리줄과 빈 화면 자리가 뒤늦게 밀리지 않는지 실제 렌더링으로 검증한다.
test('#1026 서재·책·보드 390 첫 진입 CLS 0.01 이하', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      window.__firstLoadShifts1026 = [];
      try {
        const rect = r => ({ x: r.x, y: r.y, width: r.width, height: r.height });
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) if (!e.hadRecentInput) {
            window.__firstLoadShifts1026.push({
              value: e.value, time: e.startTime,
              sources: (e.sources || []).map(s => ({
                node: s.node?.id || s.node?.className || s.node?.nodeName || '?',
                previousRect: rect(s.previousRect), currentRect: rect(s.currentRect)
              }))
            });
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });
    await context.route('**/api/**', route => route.fulfill({
      status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}'
    }));
    const page = await context.newPage();
    for (const screen of ['shelf', 'book', 'board']) {
      await page.goto(base + '/v41/?account=1#my/' + screen, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2500);
      const result = await page.evaluate(() => ({
        screen: document.documentElement.dataset.ltShellEntry,
        cls: (window.__firstLoadShifts1026 || []).reduce((sum, e) => sum + e.value, 0),
        shifts: window.__firstLoadShifts1026 || [],
        header: document.querySelector('.app-header')?.getBoundingClientRect().height,
        stage: document.querySelector('#stage')?.getBoundingClientRect().height
      }));
      assert.equal(result.screen, screen, screen + ': 최초 경로가 첫 스타일에서 확인되어야 합니다');
      assert.ok(result.stage > 0 && result.header > 0, screen + ': 실제 화면이 렌더링되어야 합니다');
      assert.ok(result.cls <= 0.01, screen + ' 390 첫 진입 CLS ' + result.cls.toFixed(6) + ' > 0.01: ' + JSON.stringify(result.shifts.filter(e => e.value > 0.001)));
    }
    await context.close();
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #1489(#1452·#1497 1번): 도구 줄 — 다섯 화면 위끝 같음(트리만 4px 위였다), 단추 누름 영역 44px 이상, 긴 트리 이름이 칸 밖으로 넘치지 않음,
// 고른 트리 고르기의 올림 테두리. 서재·트리·보드·책·지도 × 390·1440 × 밤·정원, 가짜 기록·응답 대체만 쓴다.
test('#1489 도구 줄: 다섯 화면 위끝 차 0px·누름 44px 이상·긴 이름 칸 안·고른 상태 올림 테두리', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve({}, {port:Number(process.env.LT_SESSION_PORT || 0)});
  const browser = await chromium.launch({ headless: true });
  const base = 'http://127.0.0.1:' + server.address().port;
  const LONG = '아주아주아주 길어서 도구 줄 칸과 목록 칸에 다 들어가지 않는 러브트리 이름 시험 열두 글자 더 더 더';
  const make = (title) => {
    let tree = createTree({ subject: title, title, date: '2026-11-01', emotion: '설렘', note: '시험 기록', url: 'https://youtu.be/dQw4w9WgXcQ' }, '2026-11-01T00:00:00.000Z');
    for (let i = 1; i < 4; i++) tree = addMoment(tree, { title: '순간 ' + i, note: '메모', emotion: '기쁨', date: '2026-11-0' + (i + 1), url: 'https://youtu.be/dQw4w9WgXcQ' }, tree.moments[0].id, '2026-11-0' + (i + 1) + 'T00:00:00.000Z');
    return tree;
  };
  const workspace = { revision: 1, state: { version: 1, trees: [make(LONG), make('봄날의 기억'), make('짧은 이름')], prefs: {} }, subject: 'qa-fake', writeSubjectBound: true, savedAt: '2026-11-23T00:00:00.000Z' };
  try {
    for (const width of [1440, 844, 390]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.discoverAsked', JSON.stringify(['x'])); } catch {} }, theme);
      await ctx.route('**/api/**', async (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p === '/api/workspace') return route.fulfill({ status: 200, json: route.request().method() === 'PUT' ? { ok: true, revision: 2 } : workspace });
        if (p === '/api/account') return route.fulfill({ status: 200, json: { ok: true, email: 'qa@example.invalid', subject: workspace.subject } });
        if (/\/discover$/.test(p)) return route.fulfill({ status: 200, json: { ok: true, discover: true } });
        return route.fulfill({ status: 200, json: { ok: true, items: [] } });
      });
      const page = await ctx.newPage();
      const tops = {};
      let pressedSeen = 0;
      for (const screen of ['shelf', 'tree', 'board', 'book', 'network']) {
        const tag = width + '·' + theme + '·' + screen;
        await page.goto(base + '/v41/?account=1#my/' + screen, { waitUntil: 'load' });
        await page.waitForSelector('iframe#view', { timeout: 15000 });
        await page.waitForTimeout(2500);
        const views={shelf:'track32-bookshelf',tree:'track61-tree',board:'track58-pinboard',book:'track59-sketchbook',network:'track56-network'};
        await page.waitForFunction(v=>document.querySelector('#view')?.contentWindow?.location.href.includes(v),views[screen],{timeout:15000});
        const frame = await (await page.$('#view')).contentFrame();
        await frame.waitForSelector('.lt-toolbar-tree-choice',{state:'visible',timeout:15000});
        const offset = (await page.locator('iframe#view').boundingBox()).y;
        const value = await frame.evaluate(() => {
          const bar = document.querySelector('.lt-screen-toolbar');
          const barRect = bar.getBoundingClientRect();
          const buttons = [...bar.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden'; });
          const hit = buttons.map((b) => {
            const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const on = (y) => { const e = document.elementFromPoint(cx, y); return !!e && (e === b || b.contains(e)); };
            let up = 0, down = 0;
            for (let d = 1; d <= 30 && on(cy - d); d++) up = d;
            for (let d = 1; d <= 30 && on(cy + d); d++) down = d;
            return { name: (b.id || b.className || b.tagName) + ':' + (b.textContent || '').trim().slice(0, 6), px: up + down + 1 };
          });
          const choice = bar.querySelector('.lt-toolbar-tree-choice');
          const name = bar.querySelector('.lt-toolbar-tree-name');
          const cr = choice && choice.getBoundingClientRect();
          return { top: barRect.top, hit, choiceRight: cr && cr.right, barRight: barRect.right, nameText: name ? name.textContent : '',
            pressed: choice && choice.getAttribute('aria-pressed'), overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        // #1526: 공통 선택 표시와 실제 간격을 검증한다.
        const styles = await frame.evaluate(() => {
          const bar = document.querySelector('.lt-screen-toolbar');
          const more = bar.querySelector('.lt-toolbar-more');
          if (more && !more.hidden) more.click();
          const groupSelector = '.view-toggle,.shelf-view-inline,.boardModeSwitch,.view-switch';
          const visible = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
          const read = e => {
            const c = getComputedStyle(e), r = e.getBoundingClientRect();
            let bg = e;
            while (bg && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement;
            const background = bg ? getComputedStyle(bg).backgroundColor : getComputedStyle(document.documentElement).backgroundColor;
            return { color:c.color, background:c.backgroundColor, effectiveBg:background, border:c.borderTopColor, borderWidth:c.borderTopWidth, height:r.height, x:r.x, right:r.right, group:e.matches(groupSelector) };
          };
          const selected = [...bar.querySelectorAll(groupSelector)].filter(visible).flatMap(g=>[...g.querySelectorAll('button:is([aria-pressed=true],[aria-checked=true])')].filter(visible).map(read));
          const chip = bar.querySelector('button.lt-toolbar-tree-choice[aria-pressed=true]');
          const items = [...bar.querySelector('.lt-toolbar-tools').children].filter(visible).map(read).sort((a,b)=>a.x-b.x);
          const reset = bar.querySelector('#boardResetOrderBtn');
          return {selected,chip:chip && read(chip),items,reset:reset && !reset.hidden ? {group:reset.parentElement.matches('.boardModeSwitch'),border:getComputedStyle(reset).borderLeftColor} : null};
        });
        const accent = theme === 'garden' ? 'rgb(152, 80, 94)' : 'rgb(255, 230, 166)';
        for (const selected of styles.selected) {
          assert.equal(selected.background,'rgba(0, 0, 0, 0)',tag+' 선택 채움');
          assert.equal(selected.color,accent,tag+' 선택 글자');
          assert.equal(selected.border,accent,tag+' 선택 테두리');
          assert.equal(selected.borderWidth,'1px',tag+' 테두리 두께');
          assert.equal(selected.height,36,tag+' 선택 높이');
          assert.ok(pairContrast(selected.color,selected.effectiveBg)>=4.5,tag+' 글자 대비');
          assert.ok(pairContrast(selected.border,selected.effectiveBg)>=3,tag+' 테두리 대비');
        }
        if (styles.chip && theme === 'night') {
          assert.equal(styles.chip.color,accent,tag+' 밤 트리 글자');
          assert.equal(styles.chip.border,accent,tag+' 밤 트리 테두리');
          assert.ok(pairContrast(styles.chip.color,styles.chip.background)>=4.5,tag+' 트리 글자 대비');
          assert.ok(pairContrast(styles.chip.border,styles.chip.background)>=3,tag+' 트리 테두리 대비');
        }
        if (styles.chip && theme === 'garden') assert.equal(styles.chip.background,accent,tag+' 정원 트리 채움');
        for (let i=1;i<styles.items.length;i++) {
          const a=styles.items[i-1], b=styles.items[i];
          assert.ok(Math.abs(b.x-a.right-(a.group||b.group?16:8))<=0.6,tag+' 도구 간격 '+(b.x-a.right));
        }
        if(styles.reset) assert.ok(styles.reset.group,tag+' 처음대로 묶음');
        await frame.evaluate(()=>{const menu=document.querySelector('.lt-toolbar-menu');if(menu&&!menu.hidden) document.querySelector('.lt-toolbar-more').click()});
        tops[screen] = value.top + offset;
        assert.ok(value.hit.length > 0, tag + ': 도구 줄 단추가 없다');
        for (const h of value.hit) assert.ok(h.px >= 44, tag + ' 누름 영역 ' + h.px + 'px < 44px: ' + h.name);
        assert.ok(value.choiceRight <= value.barRight + 0.5, tag + ' 트리 고르기가 도구 줄 밖으로 넘친다');
        assert.ok(value.choiceRight - 0 <= (width === 390 ? 260 : 450), tag + ' 긴 이름이 트리 고르기 칸을 넓힌다: 오른쪽 끝 ' + value.choiceRight);
        assert.equal(value.overflowX, 0, tag + ' 가로 넘침');
        // 고른 상태(aria-pressed=true)의 올림 테두리 — 마우스를 올리면 테두리 색이 바뀐다.
        if (value.pressed === 'true' && await frame.locator('button.lt-toolbar-tree-choice').isEnabled()) {
          const pick = frame.locator('button.lt-toolbar-tree-choice');
          await page.mouse.move(2, 400);
          await page.waitForTimeout(300);
          const idle = await pick.evaluate((b) => getComputedStyle(b).boxShadow);
          await pick.hover();
          await page.waitForTimeout(300);
          const over = await pick.evaluate((b) => { const s = getComputedStyle(b); const probe = document.createElement('i'); probe.style.borderColor = 'var(--lt-role-hover-border)'; probe.style.borderStyle = 'solid'; document.body.append(probe); const want = getComputedStyle(probe).borderColor; probe.remove(); return { border: s.borderColor, shadow: s.boxShadow, want }; });
          assert.equal(idle, 'none', tag + ' 올리지 않았는데 고리가 있다: ' + idle);
          assert.ok(over.shadow !== 'none' && over.shadow.includes(over.want), tag + ' 고른 트리 고르기에 마우스를 올려도 올림 테두리(고리)가 안 보인다: ' + over.shadow);
          await page.mouse.move(2,400);
          await page.keyboard.press('Tab');
          await pick.focus();
          const focus=await pick.evaluate(async b=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const c=getComputedStyle(b);return {visible:b.matches(':focus-visible'),width:c.outlineWidth,style:c.outlineStyle,color:c.outlineColor,border:c.borderColor}});
          assert.ok(focus.visible && parseFloat(focus.width)>=2 && focus.style!=='none' && focus.color!==focus.border,tag+' 키보드 초점 구분 '+JSON.stringify(focus));
          pressedSeen++;
        }
      }
      const list = Object.values(tops);
      assert.equal(Math.max(...list) - Math.min(...list), 0, width + '·' + theme + ' 다섯 화면 도구 줄 위끝이 다르다: ' + JSON.stringify(tops));
      assert.ok(pressedSeen > 0, width + '·' + theme + ' 고른 상태 트리 고르기를 한 번도 못 봤다');
      // 서재: 트리 고르기 목록 — 긴 이름은 줄임표, 순간 수·✓는 목록 칸 안에 보인다.
      await page.goto(base + '/v41/?account=1#my/shelf', { waitUntil: 'load' });
      await page.waitForSelector('iframe#view', { timeout: 15000 });
      await page.waitForTimeout(2500);
      await clickToolbarTreeChoice(page);
      await page.waitForSelector('.tree-popover.lt-toolbar-picker:not([hidden]) .tree-item[data-tree-id]', { timeout: 10000 });
      const picker = await page.evaluate(() => {
        const pop = document.querySelector('.tree-popover.lt-toolbar-picker'); const pr = pop.getBoundingClientRect();
        return [...pop.querySelectorAll('.tree-item[data-tree-id]')].map((item) => {
          const ir = item.getBoundingClientRect(); const count = item.querySelector('.tree-count').getBoundingClientRect(); const check = item.querySelector('.tree-check');
          const cr = check && check.getBoundingClientRect();
          return { itemOut: ir.right - pr.right, countIn: count.width > 0 && count.left >= pr.left && count.right <= pr.right + 0.5, checkIn: !cr || (cr.right <= pr.right + 0.5), ellipsis: getComputedStyle(item.querySelector('.tree-name')).textOverflow };
        });
      });
      assert.ok(picker.length >= 3, width + '·' + theme + ' 목록에 트리가 ' + picker.length + '개뿐');
      for (const row of picker) {
        assert.ok(row.itemOut <= 0.5, width + '·' + theme + ' 목록 줄이 칸 밖으로 ' + row.itemOut + 'px 넘친다');
        assert.ok(row.countIn && row.checkIn, width + '·' + theme + ' 순간 수·✓가 목록 칸 안에 안 보인다');
        assert.equal(row.ellipsis, 'ellipsis');
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// #1084: 로그인 첫 화면의 세로 쇼츠는 미디어 칸 양쪽에 원본 썸네일의 회색 여백을 남기면 안 된다.
// 화면 전체 PNG의 실제 픽셀도 검사한다. 화면 크기와 대기 시간은 공통 시험 기준을 그대로 쓴다.
test('#1084 세로 영상 첫 화면의 미디어 칸에는 회색 여백이 없다(정원·밤, 390·1440, 재생 전후)', {skip: REQUIRE ? false : skip, timeout: 90000}, async () => {
  if (skip) assert.fail(skip);
  const input = {subject: '세로 영상 확인', title: '첫 사진', date: '2026-11-20', emotion: '기쁨', note: '기록', url: ''};
  let tree = createTree(input, '2026-11-20T10:00:00.000Z');
  tree = addMoment(tree, {...input, title: '세로 쇼츠 마지막 순간', date: '2026-11-23', url: 'https://www.youtube.com/shorts/9NXOCr-T8LU'}, tree.moments[0].id, '2026-11-23T10:00:00.000Z');
  const workspace = {revision: 1, state: {version: 1, trees: [tree], prefs: {displayName: '시험 계정'}}, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-23T10:00:00.000Z'};
  // 회청색으로 레터박싱된 가로 썸네일: 가운데에만 세로 영상이 있는 실제 실패 조건.
  const thumb = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#a24e75"/><stop offset=".5" stop-color="#edb24d"/><stop offset="1" stop-color="#783e83"/></linearGradient></defs><rect width="480" height="360" fill="#465267"/><rect x="138.75" width="202.5" height="360" fill="url(#g)"/><circle cx="240" cy="130" r="53" fill="#e4f5ed"/><path d="M170 320 L240 195 L310 320" fill="#e14b60"/></svg>';
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const theme of ['garden', 'night']) for (const width of [1440, 390]) {
      const ctx = await browser.newContext({viewport: {width, height: width === 390 ? 844 : 900}, reducedMotion: 'reduce', deviceScaleFactor: 1});
      try {
        await ctx.addInitScript(t => {
          localStorage.setItem('lt41.theme', t);
          localStorage.setItem('lt41.tips.firstTree', '1');
          localStorage.setItem('lt41.home.cards', 'mine');
        }, theme);
        await ctx.route('**/*', r => {
          const url = new URL(r.request().url());
          if (url.hostname === 'i.ytimg.com') return url.pathname.endsWith('/hqdefault.jpg')
            ? r.fulfill({status: 200, contentType: 'image/svg+xml', body: thumb}) : r.abort();
          if (url.origin !== base) return r.abort();
          if (url.pathname === '/api/workspace') return r.fulfill({status: 200, json: workspace});
          if (url.pathname === '/api/community/stats') return r.fulfill({status: 200, json: {trees: 8, moments: 21}});
          if (url.pathname.startsWith('/api/')) return r.fulfill({status: 200, json: {ok: true, items: []}});
          return r.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#home', {waitUntil: 'load'});
        await page.waitForFunction(() => window.LT41?.trees?.length === 1, null, {timeout: 15000});
        const media = page.frameLocator('#view').locator('.recent-media.vertical');
        await media.locator('.recent-thumb').waitFor({state: 'visible', timeout: 15000});
        await page.waitForFunction(() => {
          const m = document.querySelector('#view')?.contentDocument?.getElementById('orbit')?.shadowRoot?.querySelector('.recent-media.vertical');
          return m?.dataset.recentState === 'ready' && m.querySelector('img')?.naturalWidth > 0;
        }, null, {timeout: 15000});
        const geometry = await page.evaluate(() => {
          const m = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot.querySelector('.recent-media.vertical');
          const layer = m.querySelector('.lt-video-thumb-backdrop');
          const pre = getComputedStyle(layer), r = m.getBoundingClientRect(), b = layer.getBoundingClientRect();
          return {media: [r.width, r.height], background: {width:b.width,height:b.height,fit:pre.objectFit,hidden:layer.getAttribute('aria-hidden')}};
        });
        assert.equal(geometry.background.fit,'cover','세로 썸네일 배경이 있다');
        assert.equal(geometry.background.hidden,'true','흐림 층은 장식이다');
        assert.ok(geometry.background.width >= geometry.media[0] && geometry.background.height >= geometry.media[1], '흐림 층이 미디어 칸 전체를 덮는다: ' + JSON.stringify(geometry));
        for (const playing of [false, true]) {
          if (playing) {
            await media.locator('[data-recent-play]').click();
            // 첫 화면의 재생 단추는 카드 위에 전체 미디어 뷰어를 연다.
            await media.locator('.recent-frame').waitFor({state: 'attached', timeout: 10000});
            assert.equal(await page.frameLocator('#view').locator('#mediaViewerHome').getAttribute('aria-hidden'), 'true', '재생 뷰어가 열린다');
          }
          if (process.env.LT_1084_CAPTURE_DIR) await page.screenshot({path: join(process.env.LT_1084_CAPTURE_DIR, `${playing ? 'playing' : 'after'}-${width}-${theme}.png`), animations: 'disabled'});
          const snap = await media.screenshot({animations: 'disabled'});
          const pixels = await page.evaluate(async data => {
            const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
            const canvas = new OffscreenCanvas(bmp.width, bmp.height), cx = canvas.getContext('2d');
            cx.drawImage(bmp, 0, 0);
            const rgba = cx.getImageData(0, 0, bmp.width, bmp.height).data;
            let gray = 0; const samples = [];
            for (let y = Math.floor(bmp.height * .4); y < Math.ceil(bmp.height * .6); y++) {
              for (let x = 5; x < bmp.width - 5; x++) {
                const i = (y * bmp.width + x) * 4;
                const [r,g,b] = [rgba[i], rgba[i+1], rgba[i+2]];
                // 재현 썸네일의 회청색 띠 (#465267) 및 흐림·혼합된 회청색.
                if (b > r + 5 && g > r + 2 && b > g + 4) {
                  gray++; if (samples.length < 3) samples.push({x,y,r,g,b});
                }
              }
            }
            return {gray, samples};
          }, snap.toString('base64'));
          console.log('#1084', width, theme, playing ? '재생' : '재생 전', JSON.stringify({geometry, pixels}));
          assert.equal(pixels.gray, 0, width + ' ' + theme + ' ' + (playing ? '재생' : '재생 전') + ': 미디어 칸의 회청색 픽셀 0 (현재 ' + pixels.gray + ', ' + JSON.stringify(pixels.samples) + ')');
        }
        // 공용 책·보드 렌더러도 가로 썸네일의 회색 여백을 다시 노출하지 않는다.
        if (theme === 'night' && width === 1440) {
          await page.keyboard.press('Escape');
          await media.locator('.recent-frame').waitFor({state:'detached', timeout: 3000});

          // 순간 목록과 궤도 카드 상세도 같은 썸네일을 사용한다.
          await page.evaluate(() => {
            const root = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot;
            root.querySelector('[data-do=moments]').click();
          });
          for (const slot of ['moment-list', 'orbit-detail']) {
            if (slot === 'orbit-detail') {
              await page.evaluate(() => {
                const root = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot;
                root.querySelector('.orbit-dialog[open] [data-next]').click();
              });
            }
            const locator = page.frameLocator('#view').locator(slot === 'moment-list'
              ? '.orbit-dialog[open] .index-row-thumb.is-vertical'
              : '.orbit-dialog[open] .detail-vertical-stage');
            await locator.waitFor({state: 'visible', timeout: 15000});
            await locator.locator('.lt-video-thumb-backdrop').waitFor({state:'attached'});
            if (process.env.LT_1084_CAPTURE_DIR) await page.screenshot({path: join(process.env.LT_1084_CAPTURE_DIR, `${slot}-after-${width}-${theme}.png`), animations: 'disabled'});
            const info = await locator.evaluate(el => {
              const layer = el.querySelector('.lt-video-thumb-backdrop');
              return {fit:layer&&getComputedStyle(layer).objectFit, hidden:layer?.getAttribute('aria-hidden')};
            });
            assert.deepEqual(info,{fit:'cover',hidden:'true'},slot + ': 장식 배경 사용');
            const png = await locator.screenshot({animations: 'disabled'});
            const count = await page.evaluate(async b64 => {
              const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
              const bmp = await createImageBitmap(blob), cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d');
              cx.drawImage(bmp, 0, 0);
              const pix = cx.getImageData(0, 0, bmp.width, bmp.height).data; let gray = 0;
              for(let y=Math.floor(bmp.height*.4);y<Math.ceil(bmp.height*.6);y++)
                for(let x=5;x<bmp.width-5;x++){const i=(y*bmp.width+x)*4, r=pix[i],g=pix[i+1],b=pix[i+2];if(b>r+5&&g>r+2&&b>g+4)gray++}
              return gray;
            }, png.toString('base64'));
            console.log('#1084 공용', slot, JSON.stringify({...info, gray: count}));
            assert.equal(count, 0, slot + ': 미디어 칸 회청색 픽셀 0');
          }
          await page.evaluate(() => {
            const root = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot;
            root.querySelector('.orbit-dialog[open] [data-do=close]').click();
          });
          for (const slot of ['book', 'board']) {
            await page.evaluate(({id, slot}) => { location.hash = 'my/' + slot + '?tree=' + id; }, {id: tree.id, slot});
            const screenshotSelector = slot === 'book' ? '#rightPage .yt-play.is-remote-vertical' : '.lt-media[data-lt-vertical="1"] .lt-yt-preview';
            const locator = page.frameLocator('#view').locator(screenshotSelector);
            // 기존 15초 준비 상한 안에서 요소 표시와 이미지 로딩을 함께 확인한다.
            const readyDeadline = Date.now() + 15000;
            await locator.waitFor({state: 'visible', timeout: 15000});
            const ready = await page.waitForFunction(selector => {
              // 판정할 때 iframe 안의 현재 요소를 다시 찾아 오래된 DOM 참조를 피한다.
              const frame = document.getElementById('view'), doc = frame?.contentDocument;
              const el = doc?.querySelector(selector);
              const layer = el?.querySelector('.lt-video-thumb-backdrop');
              const pic = el?.querySelector('img');
              const css = layer ? doc.defaultView.getComputedStyle(layer) : null;
              if (!el?.getClientRects().length || !(pic?.naturalWidth > 0) || css?.objectFit !== 'cover') return false;
              window.__lt1084Tracked = {node: el, frame: frame.contentWindow, document: doc, href: frame.contentWindow.location.href};
              const r = el.getBoundingClientRect();
              return {image: pic.currentSrc || '', loaded: true, fit: css.objectFit, width: r.width, height: r.height};
            }, screenshotSelector, {timeout: Math.max(1, readyDeadline - Date.now())});
            const info = await ready.jsonValue();
            if (process.env.LT_1084_CAPTURE_DIR) await page.screenshot({path: join(process.env.LT_1084_CAPTURE_DIR, `${slot}-after-${width}-${theme}.png`), animations: 'disabled'});
            assert.ok(info.loaded && info.image && info.fit==='cover', slot + ': 세로 썸네일 배경이 이미지로 채워진다');
            // #1084: 화면 이동 후 보드 미디어가 다시 그려질 수 있다.
            // 요소가 스크린샷 도중 분리될 때만 현재 iframe에서 다시 찾아 촬영한다.
            // Playwright 기본 30초 상한을 모든 시도에 합쳐서 적용한다. 고정 대기는 없다.
            const screenshotDeadline = Date.now() + 30000;
            let png;
            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                const remaining = Math.max(1, screenshotDeadline - Date.now());
                png = await page.frameLocator('#view').locator(screenshotSelector).screenshot({animations: 'disabled', timeout: remaining});
                break;
              } catch (error) {
                if (/Element is not attached to the DOM/.test(String(error.message)) && attempt < 2 && Date.now() < screenshotDeadline) {
                  console.log('#1084 요소 재탐색', JSON.stringify({slot, width, theme, nextAttempt: attempt + 2}));
                  continue;
                }
              const diagnostic = await page.evaluate(slot => {
                const before = window.__lt1084Tracked;
                const frame = document.getElementById('view');
                const doc = frame?.contentDocument;
                const selector = slot === 'book' ? '#rightPage .yt-play.is-remote-vertical' : '.lt-media[data-lt-vertical="1"] .lt-yt-preview';
                const matches = doc ? [...doc.querySelectorAll(selector)] : [];
                const node = before?.node;
                const now = matches.find(el => el.getClientRects().length > 0) || matches[0];
                return {
                  hash: location.hash,
                  frameUrl: frame?.contentWindow?.location?.href || null,
                  priorFrameUrl: before?.href || null,
                  previousConnected: node?.isConnected ?? null,
                  previousInDocument: doc?.contains(node) ?? null,
                  previousOwnerIsCurrentDocument: before?.document === doc,
                  previousFrameIsCurrent: before?.frame === frame?.contentWindow,
                  previousIsCurrentMatch: matches.includes(node),
                  matchCount: matches.length,
                  matchedConnected: now?.isConnected ?? null,
                  matchedVisible: now ? now.getClientRects().length > 0 : null,
                  matchedTag: now?.tagName || null,
                  matchedClass: now?.className || null,
                  shellDocumentLoaded: document.readyState,
                  frameDocumentLoaded: doc?.readyState || null
                };
              }, slot).catch(e => ({diagnosticError: String(e)}));
                console.error('#1084 DOM_AT_FAILURE ' + JSON.stringify({slot, width, theme, message: String(error.message).slice(0, 350), ...diagnostic}));
                throw error;
              }
            }
            const count = await page.evaluate(async b64 => {
              const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
              const bmp = await createImageBitmap(blob), cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d');
              cx.drawImage(bmp, 0, 0);
              const pix = cx.getImageData(0, 0, bmp.width, bmp.height).data; let gray = 0;
              for(let y=Math.floor(bmp.height*.4);y<Math.ceil(bmp.height*.6);y++)
                for(let x=5;x<bmp.width-5;x++){const i=(y*bmp.width+x)*4, r=pix[i],g=pix[i+1],b=pix[i+2];if(b>r+5&&g>r+2&&b>g+4)gray++}
              return gray;
            }, png.toString('base64'));
            console.log('#1084 공용', slot, JSON.stringify({...info, gray:count}));
            assert.equal(count, 0, slot + ': 미디어 칸 회청색 픽셀 0');
          }
        }
        await page.close();
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});


test('#1362 확장: 여섯 화면 선택 탭 채움·쉬는 테두리 역할 변수·글자 대비 4.5:1(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const mk = (i) => ({ subject: '화면 확인', title: '순간 ' + i, note: '기록', emotion: '설렘', date: '2026-11-01', url: '' });
  let data = createTree(mk(1), '2026-11-01T00:00:00.000Z');
  for (let i = 2; i <= 4; i++) data = addMoment(data, mk(i), data.moments[0].id, '2026-11-01T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [data], prefs: {} }, subject: '화면확인', writeSubjectBound: true, savedAt: '2026-11-25T00:00:00.000Z' };
  const screens = [
    ['서재', '#shelf', 'track32-bookshelf', '#shelf-view-inline button[aria-checked="true"]', '#shelf-view-inline button[aria-checked="false"]'],
    ['책', '#book', 'track59-sketchbook', '#book-view-toggle button[aria-pressed="true"]', '#book-view-toggle button[aria-pressed="false"]'],
    ['보드', '#board', 'track58-pinboard', '.boardModeSwitch .modeSwitchBtn[aria-pressed="true"]', '.boardModeSwitch .modeSwitchBtn:not([aria-pressed="true"])'],
    ['지도', '#network', 'track56-network', '.lt-screen-toolbar .view-switch .pill[aria-pressed="true"]', '.lt-screen-toolbar .view-switch']
  ];
  const roleFn = roleStyleFn.toString();
  const pairs = [];
  try {
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
      await ctx.addInitScript(({ theme, id }) => {
        localStorage.setItem('lt41.theme', theme);
        try { } catch {}
      }, { theme, id: data.id });
      await ctx.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (u.origin !== base) return route.abort();
        if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
        if (/youtube|ytimg|googlevideo/.test(u.host)) return route.abort();
        return route.continue();
      });
      try {
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        const label = `${width}·${theme}`;
        if (width === 390) {
          const shellLook = await page.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), ['.tree-frame .tree-views>button[aria-current="true"]', '.tree-frame .tree-views>button[aria-current="false"]']);
          assertOutlinePair(assert, pairs, label + '·머리줄 탭', shellLook.vars, shellLook.looks['.tree-frame .tree-views>button[aria-current="true"]'], shellLook.looks['.tree-frame .tree-views>button[aria-current="false"]'], '--lt-role-line');
        }
        for (const [name, hash, file, selected, idle] of screens) {
          await page.evaluate((h) => { location.hash = h; }, hash);
          await page.waitForFunction((f) => [...document.querySelectorAll('#stage iframe')].some((el) => !el.hidden && el.contentWindow?.location?.href.includes(f)), file, { timeout: 20000 });
          const frame = await (await page.$('#view:not([hidden])')).contentFrame();
          const look = await frame.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), [selected, idle]);
          assertOutlinePair(assert, pairs, label + '·' + name, look.vars, look.looks[selected], look.looks[idle], '--lt-role-line');
        }
        await page.evaluate(() => document.getElementById('share-panel').showModal());
        const share = await page.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), ['#share-steps li[data-state="current"]', '#share-steps li[data-state="todo"]']);
        assertRolePair(assert, pairs, label + '·공유 감상', share.vars, share.looks['#share-steps li[data-state="current"]'], share.looks['#share-steps li[data-state="todo"]'], '--lt-role-line');
        await page.evaluate(() => document.getElementById('share-panel').close());
        if (width === 390) { await page.locator('#mobile-more').click(); await page.locator('#header-overflow button.lt-discover-item').click(); } else await page.locator('#community-menu').click();
        const explore = await page.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), ['#community-tab-trees', '#community-tab-moments']);
        assertOutlinePair(assert, pairs, label + '·둘러보기', explore.vars, explore.looks['#community-tab-trees'], explore.looks['#community-tab-moments']);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
  assert.ok(pairs.length >= 24, `역할 색 검사 24쌓 — 실제 ${pairs.length}`);
});

// #1420: Chromium이 막는 포트를 받으면 닫고 다시 받는지, 상한을 넘으면 분명히 실패하는지.
function fakeServer(ports) {
  const server = new EventEmitter();
  let current = null;
  let listens = 0;
  let closes = 0;
  server.listen = (_port, ...args) => {
    listens += 1;
    const done = args.find(arg => typeof arg === 'function');
    current = ports.shift();
    setImmediate(() => done?.());
    return server;
  };
  server.address = () => ({ port: current });
  server.close = done => { closes += 1; setImmediate(() => done?.()); return server; };
  return { server, stats: () => ({ listens, closes }) };
}

test('#1420 막힌 포트를 받으면 닫고 다시 받아 안전한 포트를 쓴다', async () => {
  const { server, stats } = fakeServer([5061, 6668, 4102]);
  const port = await listenOnSafePort(server, '127.0.0.1', { port: 0 });
  assert.equal(port, 4102);
  assert.deepEqual(stats(), { listens: 3, closes: 2 });
});

test('#1420 다시 받는 횟수가 상한을 넘으면 분명한 오류로 끝난다', async () => {
  const { server, stats } = fakeServer([6669, 6669, 6669]);
  await assert.rejects(listenOnSafePort(server, '127.0.0.1', { port: 0, maxTries: 3 }), /다시 받았지만/);
  assert.deepEqual(stats(), { listens: 3, closes: 3 });
});

// #1694: source-only 검사 대신 실제 390·1440 화면에서 누름 영역을 계측한다.
test('#1694 실제 누름 영역 44×44 — 궤도·책·보드·지도·그래프, 밤·정원', {
  skip: skip || !REQUIRE ? skip || 'LT_SCREEN_AUDIT_REQUIRE=1에서 실제 브라우저로 검사' : false,
  timeout: 240000
}, async () => {
  const {auditResults}=await import('../tools/audit-hit-targets-1694.mjs');
  assert.equal(auditResults.length,24,'다섯 화면과 책 상세 창 × 2폭 × 2테마를 모두 측정');
  const failures=[];
  const targets={
    orbit: new Set(['.indexFilter','#mediaTreeChipHome']),
    book: new Set(['.ui-btn','#detailClose','#archiveClose','#viewerClose','#branchClose','.nav-pill button','#book-display-inline button','.lt-toolbar-more']),
    board: new Set(['.modeSwitchBtn','.miniBtn','#detailActions .miniBtn','#boardBgBtn','#fitBtn','#undoBtn','.lt-toolbar-more']),
    network: new Set(['#detailClose','.view-switch .pill','#overviewBtn','#netBgBtn','#mapPlayBtn','.lt-toolbar-more']),
    graph: new Set(['.g-legend-item','.d-nav button','.g-view-switch .pill'])
  };
  const printed=[];
  const cases=new Set(auditResults.map(({kind,width,theme,state})=>[kind,width,theme,state].join('/')));
  for(const width of [390,1440])for(const theme of ['night','garden']){
    for(const kind of Object.keys(targets)){
      assert.ok(cases.has([kind,width,theme,kind==='book'?'archive':'default'].join('/')),'화면 측정 누락: '+kind+'/'+width+'/'+theme);
    }
    assert.ok(cases.has(['book',width,theme,'detail'].join('/')),'책 상세 측정 누락: '+width+'/'+theme);
  }
  for(const {kind,width,theme,state,metric,errors} of auditResults){
    assert.deepEqual(errors,[],kind+'/'+width+'/'+theme+': 화면 오류 0');
    const chosen=state==='detail'?metric.found:metric.found.filter(v=>targets[kind]?.has(v.selector));
    if(kind==='book'){
      const expected=state==='detail'?['#detailClose','#openViewerBtn','#detailIndexBtn']:['#archiveClose','#tocFlowBtn','#tocSpreadBtn'];
      for(const id of expected)assert.ok(chosen.some(v=>v.id===id),'책 '+state+'/'+width+'/'+theme+': 검사 단추 누락 '+id);
    }
    assert.ok(chosen.length>0,kind+'/'+width+'/'+theme+': 실제 누름 영역 검사 대상 없음');
    for(const entry of chosen){
      const w=entry.hit.w,h=entry.hit.h;
      if(w<43.9 || h<43.9)failures.push(kind+'/'+width+'/'+theme+'/'+entry.id+' '+w.toFixed(1)+'x'+h.toFixed(1));
      for(const probe of entry.realHit||[])if(!probe.ok)failures.push(kind+'/'+width+'/'+theme+'/'+entry.id+' 위치 '+probe.x+','+probe.y+' 누름 불가: '+probe.top);
      printed.push({kind,width,theme,state,id:entry.id,visual:[entry.visual.w,entry.visual.h],hit:[w,h]});
    }
    assert.deepEqual(metric.collisions,[],kind+'/'+width+'/'+theme+': 이웃 단추 누름 영역 겹침 0');
    // #1782: 지정 대상뿐 아니라 보이는 단추·링크 전체를 훑어 44px 미만을 찾는다.
    // 장식용 점(계정 상태·새 소식 점)과 카드 안쪽 순서 단추는 예외다.
    // 순서 단추는 누름을 넓히면 옆 꼬리표 칩을 덮어 카드 내용을 가린다(화면 공통 검사 #657).
    const decor = (entry) => /account-avatar|has-updates-dot|updates-dot|orderBtn/.test(entry.id + ' ' + entry.cls);
    const small = (metric.short || []).filter((entry) => !decor(entry));
    assert.deepEqual(small, [], kind+'/'+width+'/'+theme+': 보이는 단추 중 44px 미만 '+small.map((e)=>e.id+' '+e.hit.w.toFixed(0)+'x'+e.hit.h.toFixed(0)).join(' | '));
  }
  assert.deepEqual(failures,[],'44px 미만 대상 '+failures.join(' | '));
  console.log('HIT_TARGETS_1694_PASS',JSON.stringify({screens:auditResults.length,buttons:printed.length,failures:0}));
});


// #1694: the displayed control size stays unchanged while the accessible hit surface
// extends by 4px vertically; touch-only card order controls move below the date.
test('#1694 board order, cinema and map toolbar touch regions are at least 44px without overlaps', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({headless:true});
  const tree = observationTree();
  // #1694: dispatch a real touch outside the visible button box. A temporary
  // capturing listener records the event without changing the screen state.
  const tapExtendedTarget = async (page,id,edge,label) => {
    const pos=await page.evaluate(({id,edge})=>{
      const frame=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
      const target=frame?.contentDocument?.getElementById(id);
      if(!target)return null;
      const inner=target.getBoundingClientRect(),outer=frame.getBoundingClientRect();
      const sx=outer.width/frame.offsetWidth,sy=outer.height/frame.offsetHeight;
      const token=id+'/'+edge;
      frame.contentWindow.__lt1694Tap=null;
      target.addEventListener('click',event=>{
        frame.contentWindow.__lt1694Tap=token;
        event.preventDefault();
        event.stopImmediatePropagation();
      },{capture:true,once:true});
      const y=edge==='above'?inner.top-2:edge==='below'?inner.bottom+2:inner.top+inner.height/2;
      return {x:outer.left+(inner.left+inner.width/2)*sx,y:outer.top+y*sy,token};
    },{id,edge});
    assert.ok(pos,label+' touch target exists');
    await page.touchscreen.tap(pos.x,pos.y);
    await page.waitForFunction(token=>{
      const frame=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
      return frame?.contentWindow?.__lt1694Tap===token;
    },pos.token,{timeout:3000});
  };
  try {
    for (const [width,height] of [[390,844],[844,390],[1440,900]])
    for (const theme of ['night','garden']) {
      const ctx = await browser.newContext({viewport:{width,height},hasTouch:true,reducedMotion:'reduce'});
      await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1');},theme);
      await ctx.route('**/api/**',observationRoutes(tree));
      const page = await ctx.newPage();
      try {
        await page.goto(base+'/v41/?account=1#home',{waitUntil:'load'});
        await page.waitForFunction(()=>window.LT41?.trees?.length===1,null, {timeout:25000});
        const open = async file => {
          await page.evaluate(f=>document.querySelector('[data-view="'+f+'"]')?.click(),file);
          await page.waitForFunction(f=>{
            const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
            return v?.contentWindow?.location?.pathname?.endsWith('/'+f) &&
              !!v.contentDocument?.querySelector('.lt-screen-toolbar[data-screen]');
          },file,{timeout:20000});
        };
        await open('track58-pinboard.html');
        await page.waitForFunction(()=>{
          const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
          return !!v?.contentDocument?.querySelector('.card .cardOrder .orderBtn');
        },null,{timeout:20000});
        const board = await page.evaluate(()=>{
          const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
          const d=v.contentDocument,card=d.querySelector('.card:has(.cardMeta):has(.orderBtn)');
          const meta=card.querySelector('.cardMeta').getBoundingClientRect();
          const row=card.querySelector('.cardOrder'),rr=row.getBoundingClientRect();
          const buttons=[...row.querySelectorAll('.orderBtn')].map(b=>{
            const r=b.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,bottom:r.bottom};
          });
          const cinema=d.getElementById('cinemaBtn'),cr=cinema.getBoundingClientRect();
          const pseudo=getComputedStyle(cinema,'::before');
          const hit=(x,y)=>d.elementFromPoint(x,y)?.closest('#cinemaBtn')===cinema;
          return {touch:matchMedia('(hover:none)').matches,buttons,metaBottom:meta.bottom,rowTop:rr.top,
            rowPosition:getComputedStyle(row).position,cardHeight:card.getBoundingClientRect().height,
            cinema:{width:cr.width,height:cr.height,pseudoTop:pseudo.top,pseudoBottom:pseudo.bottom,
              pseudoLeft:pseudo.left,pseudoRight:pseudo.right,
              centerHit:hit(cr.left+cr.width/2,cr.top+cr.height/2),
              upperHit:hit(cr.left+cr.width/2,cr.top-2),
              lowerHit:hit(cr.left+cr.width/2,cr.bottom+2)}};
        });
        const label=`${width}x${height}/${theme}`;
        assert.equal(board.touch,true,label+' touch emulation');
        assert.equal(board.rowPosition,'static',label+' order row is in normal flow');
        assert.ok(board.rowTop>=board.metaBottom,label+' order buttons do not cover date');
        for(const b of board.buttons)assert.ok(b.height>=44,label+' order button hit height '+b.height);
        assert.ok(board.cardHeight>=180,label+' card retains its content');
        assert.equal(board.cinema.pseudoTop,'-4px',label+' cinema upper extension');
        assert.equal(board.cinema.pseudoBottom,'-4px',label+' cinema lower extension');
        assert.equal(board.cinema.pseudoLeft,'-4px',label+' cinema left extension');
        assert.equal(board.cinema.pseudoRight,'-4px',label+' cinema right extension');
        assert.ok(board.cinema.width>=36&&board.cinema.height===36,label+' cinema visual size unchanged');
        if(width===390){
          assert.equal(board.cinema.centerHit,true,label+' cinema center hit');
          assert.equal(board.cinema.upperHit,true,label+' cinema extended top hit');
          assert.equal(board.cinema.lowerHit,true,label+' cinema extended bottom hit');
          await tapExtendedTarget(page,'cinemaBtn','above',label+' cinema upper 4px touch');
          await tapExtendedTarget(page,'cinemaBtn','below',label+' cinema lower 4px touch');
        }
        await open('track56-network.html');
        const map=await page.evaluate(()=>{
          const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
          const d=v.contentDocument,bar=d.querySelector('.lt-screen-toolbar');
          const ids=['viewNet','viewConc','viewGraph','overviewBtn','netBgBtn','mapPlayBtn'];
          const targets=ids.map(id=>{
            const el=d.getElementById(id),rect=el?.getBoundingClientRect();
            if(!rect?.width||!rect.height)return null;
            const pseudo=getComputedStyle(el,'::after'),x=rect.left+rect.width/2;
            const hit=y=>d.elementFromPoint(x,y)?.closest('#'+id)===el;
            return {id,width:rect.width,height:rect.height,top:pseudo.top,bottom:pseudo.bottom,
              centerHit:hit(rect.top+rect.height/2),
              upperHit:hit(rect.top-2),lowerHit:hit(rect.bottom+2)};
          }).filter(Boolean);
          return {targets,overflow:Math.max(0,bar.scrollWidth-bar.clientWidth),
            viewportOverflow:Math.max(0,d.documentElement.scrollWidth-d.documentElement.clientWidth)};
        });
        assert.equal(map.overflow,0,label+' map toolbar horizontal overflow');
        // On 390px portrait the view tools move into the overflow menu. Inspect
        // the actual 844×390 landscape toolbar rather than requiring hidden buttons.
        if(width===844){
          assert.equal(map.targets.length,6,label+' all six map toolbar controls visible');
          for(const b of map.targets){
            assert.equal(b.top,'-4px',label+' '+b.id+' map touch top');
            assert.equal(b.bottom,'-4px',label+' '+b.id+' map touch bottom');
            assert.ok(b.height===36||b.height>=44,label+' map visible height is not reduced');
            assert.equal(b.centerHit,true,label+' '+b.id+' center hit');
            assert.equal(b.upperHit,true,label+' '+b.id+' upper 4px hit');
            assert.equal(b.lowerHit,true,label+' '+b.id+' lower 4px hit');
            await tapExtendedTarget(page,b.id,'above',label+' '+b.id+' upper 4px touch');
            await tapExtendedTarget(page,b.id,'below',label+' '+b.id+' lower 4px touch');
          }
        } else {
          // The pre-existing top-only extension must not reach into content below.
          for(const b of map.targets){
            assert.equal(b.centerHit,true,label+' '+b.id+' visible center hit');
            if(b.height===36){
              assert.equal(b.top,'-8px',label+' '+b.id+' retains original upward hit extension');
              assert.equal(b.bottom,'0px',label+' '+b.id+' has no lower collision');
            }
          }
        }
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r=>server.close(r)); }
});

// #1782: 첫 화면은 기준이다 — 보이는 사각형·글자·색을 하나도 바꾸지 않는다.
// 정원 38px 안내 단추는 누름 영역만 넓히고 보이는 크기는 그대로 둔다.
test('#1782 첫 화면 단추 보이는 사각형 고정(390·844·1440 × 밤·정원)', { skip: REQUIRE ? false : skip || 'LT_SCREEN_AUDIT_REQUIRE=1에서 실제 브라우저로 검사', timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  // #1826 결정(대표 확인): 높이 500 이하 가로 화면은 알림 카드를 띄우지 않고 '보기' 단추만 남긴다.
  // 그래서 844x390의 noticeView는 카드 우측 위 자리(774.5,77)로 바뀌고(카드 글·틀이 없어져 단추가 카드 안 맨 오른쪽에 놓인다),
  // noticeClose(닫기)는 숨겨져 null이다. 아래 줄의 news·notices·feedback 자리는 공지 링크가 더해져 바뀐 기준이다.
  const expected = {
    '390x844': { toggle: [278,6,44,44], more: [330,6,44,44], login: null, noticeView: [273.5,740,52.5,38], noticeClose: [332,740,38,38], news: null, notices: null, feedback: null, hero1: [75,341.4,240,44], hero2: [75,403.4,240,44], hero3: [75,553.4,240,44] },
    '844x390': { toggle: [732,9.5,44,44], more: [784,9.5,44,44], login: null, noticeView: [774.5,77,52.5,44], noticeClose: null, news: null, notices: null, feedback: null, hero1: [206,81.6,132,44], hero2: [356,81.6,132,44], hero3: [506,81.6,132,44] },
    '1440x900': { toggle: [1232,10,44,44], more: [1380,10,44,44], login: [1296,10,72,44], noticeView: [1306.5,781,52.5,44], noticeClose: [1365,781,44,44], news: [16,846,62.1,44], notices: [88.1,846,45.3,44], feedback: [143.4,846,87.4,44], hero1: [504,417.9,132,44], hero2: [654,417.9,132,44], hero3: [804,417.9,132,44] }
  };
  try {
    for (const [width, height] of [[390,844],[844,390],[1440,900]]) for (const theme of ['night','garden']) {
      const tag = `${width}x${height}/${theme}`;
      const { ctx, page } = await openShellState(browser, origin, { kind: 'guest', screen: 'home', width, height, theme });
      try {
        const got = await page.evaluate(() => {
          const rect = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10); };
          const frame = document.getElementById('view'), sr = frame?.contentDocument?.querySelector('#orbit')?.shadowRoot;
          const hero = sr ? [...sr.querySelectorAll('.home-action-group > button')] : [];
          return {
            toggle: rect(document.getElementById('theme-toggle')), more: rect(document.getElementById('mobile-more')),
            login: rect(document.getElementById('account-entry')), noticeView: rect(document.getElementById('updates-view')),
            noticeClose: rect(document.getElementById('updates-dismiss')), news: rect(document.getElementById('updates-link')),
            notices: rect(document.getElementById('notices-link')), feedback: rect(document.getElementById('feedback-link')), hero1: rect(hero[0]), hero2: rect(hero[1]), hero3: rect(hero[2])
          };
        });
        const want = expected[`${width}x${height}`];
        // CI의 CJK 글꼴은 소수 폭을 0.5px 다르게 반올림한다 — 1px 허용 오차로 고정값을 비교한다.
        for (const key of Object.keys(want)) {
          if (want[key] === null) { assert.equal(got[key], null, `${tag}: ${key} 없음`); continue; }
          if (!got[key] || got[key].length !== want[key].length) assert.deepEqual(got[key], want[key], `${tag}: ${key} 보이는 사각형 고정`);
          for (let i = 0; i < want[key].length; i++) assert.ok(Math.abs(got[key][i] - want[key][i]) <= 2, `${tag}: ${key} 보이는 사각형 고정 ${JSON.stringify(got[key])}`);
        }
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 이슈 1951: 첫 화면 네 가지를 그려진 화면에서 수치로 잰다(소스 글자 검사 없음 — 동작·치수만).
// 이름을 '#657 후속'으로 시작해 shard c 가 돈다 — shard a 가 600초 제한에 59초 남기고 541초에 끝나(2026-12-02 실측) 더 얹지 않았다.
// ① 강조 단추는 하나(순간 추가·장미)뿐이고, 가운데 보조 단추(순간 목록·둘러보기·서재)는 같은 모양 한 벌이다(#1897 3번·#1942 24번).
// ② 휴대폰 세로 화면(390×740·360×800 등)에서 새 소식 '보기' 단추가 위쪽 사진 띠에 걸치지 않는다. 사진 띠는 그대로다(#1939).
// ③ 떠 있는 궤도 카드는 제목이 같거나 겹치는 순간이 있어도 자기 순간을 연다(#1922 39번).
// ④ 이 기기에서 '사라진 영상'으로 기록된 영상이 카드 후보에 있어도 저장 알림마다 첫 화면이 다시 뜨지 않는다(#1922 39번).
const ROSE1951 = { night: 'rgb(180, 87, 107)', garden: 'rgb(152, 80, 94)' };
const GONE_ID1951 = 'GoneVid0001';
const day1951 = n => '2026-11-' + String(n).padStart(2, '0') + 'T10:00:00.000Z';
// 내 순간(사진 카드). 사진은 이 서버의 같은 출처 경로라 카드가 되고, 경로 끝 표시(?m=)로 카드와 순간을 짝짓는다.
const moment1951 = (id, title, n, extra = {}) => ({ id, parentId: null, title, note: id + ' 순간의 한마디', emotion: '설렘', date: day1951(n).slice(0, 10), links: [], relation: '', url: '', createdAt: day1951(n), mediaMetadata: { thumbnail: '/favicon.svg?m=' + id }, ...extra });
const chain1951 = list => list.map((m, i) => ({ ...m, parentId: list[i + 1]?.id ?? null }));
const treeOf1951 = (moments, id = 't1951') => ({ id, subject: '시험 트리', title: '시험 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: day1951(1), updatedAt: day1951(28), moments: chain1951(moments) });
// 제목이 같거나(같은 제목) 다른 제목을 품은('봄' ⊂ '봄 소풍' ⊂ '다시 봄') 사진 순간 여덟 장.
const OVERLAP_MOMENTS1951 = () => [
  moment1951('m-spring', '봄', 28), moment1951('m-picnic', '봄 소풍', 27), moment1951('m-same-a', '같은 제목', 26), moment1951('m-same-b', '같은 제목', 25),
  moment1951('m-sea', '여름 바다', 24), moment1951('m-road', '가을 길', 23), moment1951('m-night', '겨울 밤', 22), moment1951('m-again', '다시 봄', 21)
];
const THUMB1951 = route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="#a54165"/></svg>' });

async function boot1951(browser, { width, height, theme = 'night', member = true, trees = [], updates = false, gone = [], motion = false } = {}) {
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT) || 0 });
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: motion ? 'no-preference' : 'reduce' });
  try {
  await ctx.addInitScript(({ t, gone: goneIds }) => {
    try {
      localStorage.setItem('lt41.theme', t);
      localStorage.setItem('lt41.video-consent', '1');
      if (goneIds.length) localStorage.setItem('lt41.video-status.v1', JSON.stringify(Object.fromEntries(goneIds.map(id => [id, { s: 'gone', at: Date.now() }]))));
    } catch {}
  }, { t: theme, gone });
  const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: '시험 계정', writeSubjectBound: true, savedAt: day1951(28) };
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB1951(route) : route.abort();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname === '/api/workspace') return member ? json(200, workspace) : json(401, { ok: false, error: { code: 'not_logged_in' } });
    if (u.pathname === '/api/account') return member ? json(200, { ok: true, subject: '시험 계정', email: 'test@example.test' }) : json(401, { ok: false, error: { code: 'not_logged_in' } });
    if (u.pathname === '/api/community/stats') return json(200, { trees: 123, moments: 456 });
    if (u.pathname === '/v41/updates.json') return json(200, updates ? [{ version: '99.0.0', date: '2026-11-28', items: [{ kind: 'fix', text: '화면 시험용 새 소식' }] }] : []);
    if (u.pathname.startsWith('/api/')) return json(200, { ok: true, items: [] });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(base + '/v41/' + (member ? '?account=1' : ''), { waitUntil: 'domcontentloaded' });
  const hasMoments = member && trees.some(t => t.moments?.length);
  // 기록이 0개인 로그인 화면은 숫자 줄이 없다. 나머지는 공개 집계 숫자까지 그려진 뒤에 잰다.
  const withCounts = !member || hasMoments;
  const emptyAccount = member && !hasMoments;
  await page.waitForFunction(({ member: signedIn, hasMoments: withMoments, updates: withUpdates, withCounts: needCounts, emptyAccount: noRecords }) => {
    const f = document.getElementById('view'), root = f?.contentDocument?.getElementById('orbit')?.shadowRoot;
    if (!root?.querySelector('.center .actions')) return false;
    // 기록이 0개인 계정은 셸 기록(LT41)이 비어 있어 source 로는 로그인을 알 수 없다 — 몸통 표시와 '첫 순간 추가' 단추로 본다.
    if (noRecords ? document.body.dataset.member !== 'in' || !root.querySelector('.center .actions [data-do=new]') : signedIn && window.LT41?.source !== 'server') return false;
    if (withMoments && !(root.querySelector('.recent-card') && root.querySelector('.center .actions[data-inline]'))) return false;
    if (!signedIn && document.body.dataset.member !== 'out') return false;
    if (withUpdates && document.getElementById('updates-card')?.hidden) return false;
    return !needCounts || !!root.querySelector('.home-count:not([hidden]) .home-count-line:not(:empty)');
  }, { member, hasMoments, updates, withCounts, emptyAccount }, { timeout: 25000 });
  await page.evaluate(async () => { const d = document.getElementById('view').contentDocument; await document.fonts.ready; await d.fonts.ready; });
  if (await page.locator('#tree-tips').count()) await page.locator('#tree-tips').evaluate(el => el.remove());
  return { server, ctx, page, frame: page.frameLocator('#view') };
  } catch (error) {
    await close1951({ server, ctx });
    throw error;
  }
}
async function close1951({ server, ctx }) {
  await ctx.close();
  await new Promise(r => server.close(r));
}
const withBrowser1951 = async work => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try { await work(browser); } finally { await browser.close(); }
};
const opts1951 = (timeout = 240000) => ({ skip: REQUIRE ? false : skip, timeout });

// ① 강조 단추 수와 보조 단추 모양.
test('#657 후속 261202: #1951 1 강조 단추는 하나(주 단추)이고 가운데 보조 단추는 모양이 같다(로그인·로그아웃·기록 0개 × 1440·390·360 × 밤·정원)', opts1951(300000), async () => {
  await withBrowser1951(async browser => {
    for (const state of ['member', 'guest', 'empty']) for (const [width, height] of [[1440, 900], [390, 844], [360, 800]]) for (const theme of ['night', 'garden']) {
      if (state === 'empty' && width === 1440) continue;
      const tag = [state, width, theme].join('-');
      const h = await boot1951(browser, { width, height, theme, member: state !== 'guest', trees: state === 'member' ? [treeOf1951(OVERLAP_MOMENTS1951())] : [] }).catch(error => { error.message = tag + ': ' + error.message; throw error; });
      try {
        const buttons = await h.frame.locator('#orbit').evaluate(el => {
          const alpha = css => { const m = /rgba?\(([^)]+)\)/.exec(css || ''); if (!m) return 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p[3] === undefined ? 1 : Number(p[3]); };
          return [...el.shadowRoot.querySelectorAll('.center .home-add-top, .center .actions button.subtleBtn')]
            .filter(b => !b.hidden && b.checkVisibility())
            .map(b => {
              const s = getComputedStyle(b), r = b.getBoundingClientRect();
              return { text: b.textContent.trim(), key: b.dataset.do || '', primary: b.classList.contains('primary-cta'), filled: alpha(s.backgroundColor) >= .5, bg: s.backgroundColor, border: [s.borderTopWidth, s.borderTopStyle, s.borderTopColor].join(' '), radius: s.borderTopLeftRadius, ink: s.color, font: s.fontSize + '/' + s.fontWeight, height: r.height };
            });
        });
        const expectKeys = { member: ['', 'moments', 'community', 'trees'], guest: ['start', 'community', 'guide'], empty: ['new', 'example'] }[state];
        assert.deepEqual(buttons.map(b => b.key).sort(), [...expectKeys].sort(), tag + ' 가운데 단추 구성 ' + JSON.stringify(buttons.map(b => b.text)));
        const filled = buttons.filter(b => b.filled);
        assert.equal(filled.length, 1, tag + ' 채움(강조) 단추는 하나: ' + JSON.stringify(filled.map(b => b.text)));
        assert.equal(buttons.filter(b => b.primary).length, 1, tag + ' 주 단추 표시(primary-cta)는 하나');
        assert.equal(filled[0].primary, true, tag + ' 채움 단추가 주 단추다');
        assert.equal(filled[0].bg, ROSE1951[theme], tag + ' 주 단추는 장미색');
        assert.equal(filled[0].text, state === 'member' ? '＋ 순간 추가' : state === 'guest' ? '＋ 첫 순간 추가' : '첫 순간 추가', tag + ' 주 단추 이름');
        // 보조 단추(주 단추·글 링크 '어떻게 쓰나요' 빼고)는 채움 없는 같은 모양 한 벌이다.
        const secondary = buttons.filter(b => !b.primary && b.key !== 'guide');
        assert.ok(secondary.length >= (state === 'member' ? 3 : 1), tag + ' 보조 단추 수 ' + secondary.length);
        const look = b => JSON.stringify([b.bg, b.border, b.radius, b.ink, b.font, b.height]);
        for (const b of secondary) {
          assert.equal(b.filled, false, tag + ' 보조 단추는 채우지 않는다: ' + b.text);
          assert.equal(look(b), look(secondary[0]), tag + ' 보조 단추 모양이 같다: ' + b.text + ' ≠ ' + secondary[0].text + ' ' + look(b) + ' / ' + look(secondary[0]));
        }
        assert.ok(secondary.every(b => b.height >= 44), tag + ' 보조 단추 높이 44 이상');
        if (state === 'guest') {
          const guide = buttons.find(b => b.key === 'guide');
          assert.equal(guide.filled, false, tag + " '어떻게 쓰나요'는 글 링크라 채우지 않는다");
        }
      } finally { await close1951(h); }
    }
  });
});

// ② 새 소식 '보기'와 위쪽 사진 띠.
const NEWS_SIZES1951 = [[390, 844], [390, 740], [360, 800], [412, 915], [360, 640]];
test("#657 후속 261202: #1951 2 새 소식 '보기'가 위쪽 사진 띠와 겹치지 않는다(390×844·390×740·360×800·412×915·360×640, 로그인·로그아웃, 움직임 켬)", opts1951(300000), async () => {
  await withBrowser1951(async browser => {
    for (const member of [true, false]) for (const [width, height] of NEWS_SIZES1951) {
      const tag = (member ? '로그인 ' : '로그아웃 ') + width + '×' + height;
      const h = await boot1951(browser, { width, height, member, trees: member ? [treeOf1951(OVERLAP_MOMENTS1951())] : [], updates: true, motion: true });
      try {
        const sample = () => h.page.evaluate(() => {
          const f = document.getElementById('view'), fr = f.getBoundingClientRect(), root = f.contentDocument.getElementById('orbit').shadowRoot;
          const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const shift = r => ({ l: r.l + fr.left, t: r.t + fr.top, r: r.r + fr.left, b: r.b + fr.top });
          const view = document.getElementById('updates-view');
          const strip = [...root.querySelectorAll('.card')].filter(c => {
            const s = getComputedStyle(c);
            return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > .01 && !c.classList.contains('off');
          }).map(c => shift(box(c)));
          const others = [
            ...[...document.querySelectorAll('.app-header a, .app-header button')].filter(e => e.getBoundingClientRect().width > 0).map(e => ({ name: 'header ' + (e.id || e.textContent.trim().slice(0, 8)), ...box(e) })),
            ...[...root.querySelectorAll('.home-count, .center .actions button, .center .home-add-top')].filter(e => e.getBoundingClientRect().width > 0).map(e => ({ name: 'frame ' + (e.className || e.dataset.do || e.tagName).toString().slice(0, 20), ...shift(box(e)) }))
          ];
          return { view: box(view), shown: !document.getElementById('updates-card').hidden && view.checkVisibility(), strip, others, viewport: { w: innerWidth, h: innerHeight } };
        });
        const overlap = (a, b) => Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) * Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l));
        let maxStrip = 0, seen = 0, stripFirst = null;
        for (let i = 0; i < 4; i++) {
          const s = await sample();
          assert.equal(s.shown, true, tag + " '보기' 단추가 보인다");
          assert.ok(s.view.l >= 0 && s.view.t >= 0 && s.view.r <= s.viewport.w && s.view.b <= s.viewport.h, tag + " '보기'가 화면 안에 있다 " + JSON.stringify(s.view));
          for (const c of s.strip) maxStrip = Math.max(maxStrip, overlap(c, s.view));
          seen = Math.max(seen, s.strip.length);
          for (const o of s.others) assert.equal(overlap(o, s.view), 0, tag + " '보기'가 " + o.name + '와 겹친다');
          stripFirst ??= s.strip;
          await h.page.waitForTimeout(450);
        }
        assert.equal(maxStrip, 0, tag + " '보기'와 사진 띠 겹침 넓이 0(보이는 띠 카드 최대 " + seen + '장)');
        // 사진 띠는 '보기' 때문에 줄이지 않는다 — 새 소식 카드를 숨겨도 띠 카드 수·자리가 그대로다(움직임 끈 같은 화면에서 비교).
        await h.page.emulateMedia({ reducedMotion: 'reduce' });
        await h.page.waitForTimeout(300);
        const withNotice = await sample();
        await h.page.evaluate(() => { document.getElementById('updates-card').hidden = true; });
        await h.page.waitForTimeout(300);
        const without = await sample();
        assert.equal(withNotice.strip.length, without.strip.length, tag + " '보기' 때문에 사진 띠 카드 수가 달라지지 않는다");
        withNotice.strip.forEach((c, i) => {
          for (const k of ['l', 't', 'r', 'b']) assert.ok(Math.abs(c[k] - without.strip[i][k]) <= .5, tag + ' 사진 띠 카드 ' + i + ' ' + k + ' 가 달라졌다');
        });
      } finally { await close1951(h); }
    }
  });
});

// ③ 카드가 자기 순간을 연다.
test('#657 후속 261202: #1951 3 떠 있는 카드는 제목이 같거나 겹치는 순간이 있어도 자기 순간을 연다(1440)', opts1951(240000), async () => {
  await withBrowser1951(async browser => {
    const h = await boot1951(browser, { width: 1440, height: 900, trees: [treeOf1951(OVERLAP_MOMENTS1951())] });
    try {
      const cards = await h.frame.locator('#orbit').evaluate(el => [...el.shadowRoot.querySelectorAll('.card.mine')].map((c, i) => ({ i, label: c.querySelector('.caption span')?.textContent || '', moment: /[?&]m=([^&"]+)/.exec(c.querySelector('img')?.getAttribute('src') || '')?.[1] || '' })));
      assert.equal(cards.length, 8, '내 카드 여덟 장이 떠 있다: ' + JSON.stringify(cards));
      const frameBox = await h.page.locator('#view').boundingBox();
      const opened = [];
      let real = 0;
      for (const card of cards) {
        const point = await h.frame.locator('#orbit').evaluate((el, i) => {
          const root = el.shadowRoot, node = [...root.querySelectorAll('.card.mine')][i], r = node.querySelector('.surface').getBoundingClientRect();
          for (let a = 1; a <= 7; a++) for (let b = 1; b <= 7; b++) {
            const x = r.left + r.width * a / 8, y = r.top + r.height * b / 8;
            if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
            if (root.elementsFromPoint(x, y).find(e => e.closest?.('.card'))?.closest('.card') === node) return { x, y };
          }
          return null;
        }, card.i);
        // 떠 있는 카드는 돌고 있어 화면 밖에 있는 것도 있다. 화면 안에서 맨 위에 보이면 실제 마우스로, 아니면 같은 카드 표면에 클릭을 보낸다.
        if (point) {
          real++;
          await h.page.mouse.click(frameBox.x + point.x, frameBox.y + point.y);
        } else {
          await h.frame.locator('#orbit').evaluate((el, i) => [...el.shadowRoot.querySelectorAll('.card.mine')][i].querySelector('.surface').click(), card.i);
        }
        await h.frame.locator('#mediaViewerHome.open').waitFor({ timeout: 5000 });
        const shown = await h.frame.locator('#mediaViewerHome').evaluate(el => ({ title: el.querySelector('#mediaTitleHome')?.textContent || '', body: el.querySelector('#mediaBodyHome')?.textContent || '' }));
        opened.push({ card: card.moment, label: card.label, ...shown });
        assert.equal(shown.body, card.moment + ' 순간의 한마디', '카드 "' + card.label + '"(' + card.moment + ')가 다른 순간을 열었다: ' + JSON.stringify(shown));
        assert.equal(shown.title, card.label, '창 제목이 카드 제목과 같다: ' + card.moment);
        await h.frame.locator('#mediaCloseHome').click();
        await h.frame.locator('#mediaViewerHome.open').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      }
      assert.ok(real >= 2, '실제 마우스로 누른 카드가 둘 이상이다: ' + real);
      const names = new Set(opened.map(o => o.label));
      assert.ok(names.has('봄') && names.has('봄 소풍') && names.has('다시 봄') && opened.filter(o => o.label === '같은 제목').length === 2, '겹치는 제목 카드를 모두 눌러 보았다: ' + JSON.stringify(opened.map(o => o.card)));
    } finally { await close1951(h); }
  });
});

// ④ 저장해도 다시 뜨지 않는다.
test("#657 후속 261202: #1951 4 '사라진 영상'이 카드 후보에 있어도 저장 알림마다 첫 화면이 다시 뜨지 않고, 정말 달라질 때만 한 번 다시 뜬다(1440)", opts1951(240000), async () => {
  await withBrowser1951(async browser => {
    const newest = moment1951('m-gone', '사라진 영상 순간', 29, { url: 'https://www.youtube.com/watch?v=' + GONE_ID1951, mediaMetadata: undefined });
    const moments = [newest, ...OVERLAP_MOMENTS1951().slice(0, 4)];
    const h = await boot1951(browser, { width: 1440, height: 900, trees: [treeOf1951(moments)], gone: [GONE_ID1951] });
    try {
      const labels = await h.frame.locator('#orbit').evaluate(el => [...el.shadowRoot.querySelectorAll('.card.mine .caption span')].map(e => e.textContent));
      assert.ok(labels.length >= 3 && !labels.some(t => t.includes('사라진 영상')), '처음 그린 카드에는 사라진 영상이 없다: ' + JSON.stringify(labels));
      const recent = () => h.frame.locator('#orbit').evaluate(el => el.shadowRoot.querySelector('.recent-card')?.textContent || '');
      assert.ok(!(await recent()).includes('사라진 영상'), '가운데 최근 순간 카드는 사라진 영상이 아니다');
      await h.page.evaluate(() => {
        const f = document.getElementById('view');
        window.__lt1951loads = 0;
        f.addEventListener('load', () => { window.__lt1951loads++; });
        f.contentWindow.__lt1951mark = 'same-document';
      });
      for (let n = 1; n <= 3; n++) {
        await h.page.evaluate(() => document.getElementById('view').contentWindow.postMessage({ type: 'lt41-trees-saved' }, location.origin));
        await h.page.waitForTimeout(1500);
        const state = await h.page.evaluate(() => ({ loads: window.__lt1951loads, mark: document.getElementById('view').contentWindow.__lt1951mark }));
        assert.deepEqual(state, { loads: 0, mark: 'same-document' }, '저장 알림 ' + n + '번째에 첫 화면이 다시 뜨지 않는다');
      }
      assert.ok(!(await recent()).includes('사라진 영상'), '저장 알림 뒤에도 가운데 최근 순간 카드는 사라진 영상이 아니다');
      // 대조: 카드 구성이 정말 달라지면(사진 순간이 늘면) 기록이 늦게 온 경우처럼 한 번은 다시 뜬다 — 다시 뜨기를 아예 막지 않았다.
      await h.page.evaluate(({ extra }) => {
        const trees = window.LT41.trees.map(t => ({ ...t, moments: [...t.moments, extra] }));
        window.LT41.trees = trees;
        document.getElementById('view').contentWindow.postMessage({ type: 'lt41-trees-saved' }, location.origin);
      }, { extra: { ...moment1951('m-added', '새로 저장한 순간', 30), parentId: 'm-spring' } });
      await h.page.waitForFunction(() => window.__lt1951loads >= 1, null, { timeout: 8000 });
      assert.equal(await h.page.evaluate(() => window.__lt1951loads), 1, '카드 구성이 달라지면 정확히 한 번 다시 뜬다');
    } finally { await close1951(h); }
  });
});
