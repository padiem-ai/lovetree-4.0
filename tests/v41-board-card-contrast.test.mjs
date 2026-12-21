import { listenOnSafePort } from './helpers/safe-port.mjs';
// #467: 보드 카드 글자 대비를 "실제 그려진 화면"에서 잰다(PR #499 CTO 검토).
// 예전 시험은 변수 값(#fdfbf7 등)끼리 계산해, 밤 판에서 카드가 어두워지고 제목이 1.0:1이 된 것을 놓쳤다.
// 여기서는 보드 화면을 헤드리스 크롬으로 열어, 카드 종류(보통·첫 순간·마음 한마디 × 포스트잇·메모지·둥근·필름·티켓…)마다
// 제목·메모·날짜·표식의 getComputedStyle 글자색과 카드 바탕(반투명이면 판 위에 겹친 색)으로 대비를 낸다.
// 크롬(Playwright chromium)이 없는 곳에서는 건너뛴다 — 이유를 남긴다.
// LT_BOARD_CONTRAST_ROOT=<dist 폴더>로 다른 빌드(예: 고치기 전 커밋)를 대조해 볼 수 있다.
// #504: CI(미리보기 검사 잡)에서는 LT_BOARD_CONTRAST_REQUIRE=1로 돌려 건너뜀을 실패로 본다 —
// 이 시험이 막아야 할 회귀(밤 판 제목 1.0:1)가 다시 들어와도 건너뜀으로 조용히 지나가지 않게.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureBoardCardsInPage, worstByVariant } from './helpers/board-contrast.mjs';
import { fallbackCardMarkup } from '../public/v41/thumb-fallback.mjs';

const ROOT = path.resolve(process.env.LT_BOARD_CONTRAST_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
let chromium = null;
let skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 실제 화면 대비 시험을 건너뜀(npx playwright install chromium 뒤 실행)';
} catch {
  skip = 'playwright 패키지가 없어 실제 화면 대비 시험을 건너뜀';
}

// #504: CI에서는 건너뜀을 실패로 본다(로컬에서는 지금처럼 건너뜀).
const REQUIRE = process.env.LT_BOARD_CONTRAST_REQUIRE === '1';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
// #1799: 공개 트리 보드를 로그인·운영 자료 없이 재현하는 시험 전용 부모 프레임.
const BOARD_TEXT_SHARE_TREE = {
  id:'t-board-text',title:'함께 기억하는 무대',subject:'함께 기억하기',coverMomentId:'',coverDesign:'',inbox:false,createdAt:'2026-11-26T00:00:00.000Z',updatedAt:'2026-11-28T00:00:00.000Z',
  moments:[
    {id:'s1',title:'첫 무대의 작은 소리',note:'기억할 마음',emotion:'설렘',date:'2026-11-26',parentId:null,relation:'',url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',keywords:[],links:[],createdAt:'2026-11-26T00:00:00.000Z'},
    {id:'s2',title:'영상이 없는 순간',note:'함께한 감정',emotion:'고마움',date:'2026-11-27',parentId:'s1',relation:'다시 만나서',url:'',keywords:[],links:[],createdAt:'2026-11-27T00:00:00.000Z'},
    {id:'s3',title:'공연 사진을 기억해요',note:'사진에 담긴 순간',emotion:'즐거움',date:'2026-11-28',parentId:'s1',relation:'추억',url:'https://example.invalid/photo.jpg',keywords:[],links:[],createdAt:'2026-11-28T00:00:00.000Z'}
  ],edges:[{id:'e1',kind:'parent',from:'s1',to:'s2',reason:'다시 만나서'},{id:'e2',kind:'parent',from:'s1',to:'s3',reason:'추억'}]
};

function serve(root) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

// 보드는 셸이 넘겨주는 예시 트리(parent.LT41)로 그린다 — 로그아웃 셸(/v41/#board)째 열고 보드 프레임 안에서 잰다.
async function openBoard(browser, base, { plate, appTheme, viewport = { width: 1440, height: 900 }, share = false }) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport });
  // #853부터 기본 판은 사용자 테마를 따른다(밤 테마면 밤 판). 이 시험의 대상은 '직접 고른 판 값'이므로
  // 종이도 저장해 두어 기본값 바뀜과 무관하게 같은 것을 검사한다.
  await ctx.addInitScript(([p, t]) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.boardTheme', p === 'night' ? 'night' : 'paper'); } catch {} }, [plate, appTheme]);
  if (share) await ctx.route('**/api/**',route => {
    const u=new URL(route.request().url());
    if (u.pathname==='/api/public/shares/board-text-visitor-fixture') return route.fulfill({
      status:200,json:{ok:true,share:{id:'board-text-visitor-fixture',view:'board',entryMomentId:'s1'},tree:BOARD_TEXT_SHARE_TREE}
    });
    // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기(/api/public/visits/…)를 쓴다 — 같은 자료를 방문 모양으로 준다.
    if (u.pathname==='/api/public/visits/board-text-visitor-fixture') return route.fulfill({
      status:200,json:{ok:true,visit:{shareId:'board-text-visitor-fixture',view:'board',entryMomentId:'s1',prefs:{}},tree:BOARD_TEXT_SHARE_TREE,shelf:[]}
    });
    if (u.pathname==='/api/account') return route.fulfill({status:401,json:{ok:false,error:{code:'not_logged_in'}}});
    return route.fulfill({status:200,json:{ok:true,items:[],shares:[]}});
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(share ? (base + '/v41/#share/board-text-visitor-fixture/board') : `${base}/v41/#board`, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < (share ? 24 : 80) && !frame; i++) {
    frame = page.frames().find((f) => /track58-pinboard/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '보드 프레임이 열리지 않음');
  await frame.waitForFunction(() => document.querySelectorAll('#cardLayer .card').length > 0, null, { timeout: 15000 });
  await page.waitForTimeout(1500); // 카드 내려앉는 움직임이 끝난 뒤 잰다
  return { ctx, page, frame, errors };
}

test('보드 카드: 종이·밤 판 × 밤·정원 테마, 카드 종류마다 제목·메모·날짜·표식 대비 4.5:1 이상(실제 그려진 색)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(`CI에서는 화면 대비 시험 건너뜀이 실패다(#504) — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const failures = [];
    for (const appTheme of ['night', 'garden']) {
      for (const plate of ['paper', 'night']) {
        const { ctx, frame, errors } = await openBoard(browser, base, { plate, appTheme });
        const result = await frame.evaluate(measureBoardCardsInPage);
        await ctx.close();
        assert.equal(errors.length, 0, `${appTheme}×${plate}: 페이지 오류 ${errors.join(' | ')}`);
        assert.ok(result.cardCount > 0, `${appTheme}×${plate}: 카드가 그려지지 않음`);
        const rows = worstByVariant(result);
        const variants = new Set(rows.map((r) => r.variant));
        // 카드 색 변형 전부를 쟀는지: 보통·첫 순간·마음 한마디 × 여섯 카드 모양
        for (const s of ['photo', 'postit', 'memo', 'rounded', 'film', 'ticket']) {
          for (const v of [`cardStyle-${s}`, `first cardStyle-${s}`, `noteCard cardStyle-${s}`]) assert.ok(variants.has(v), `${appTheme}×${plate}: ${v} 카드를 재지 못함`);
        }
        // #601: 카드에서 메모(.memo)는 상세로 옮겨졌다 — 제목·감정·날짜·표식을 잰다.
        for (const role of ['title', 'date', 'mark']) assert.ok(rows.some((r) => r.role === role), `${appTheme}×${plate}: ${role} 글자를 재지 못함`);
        for (const r of rows) if (r.ratio < 4.5) failures.push(`${appTheme}×${plate} ${r.variant} ${r.role}(${r.sel}) ${r.fg}/${r.bg} = ${r.ratio}:1`);
      }
    }
    assert.deepEqual(failures, [], `대비 4.5:1 미만:\n${failures.join('\n')}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('보드 안 클릭(카드·전체 보기)은 판을 바꾸지 않는다 — [종이|밤] 단추만 바꾼다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async () => {
  if (skip) assert.fail(`CI에서는 화면 대비 시험 건너뜀이 실패다(#504) — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const { ctx, page, frame, errors } = await openBoard(browser, base, { plate: 'paper', appTheme: 'night' });
    const read = () => frame.evaluate(() => ({
      attr: document.documentElement.getAttribute('data-lt-board-theme'),
      stored: localStorage.getItem('lt41.boardTheme'),
      body: document.body.dataset.theme,
      toast: document.getElementById('toast')?.textContent || '',
      themes: document.querySelectorAll('#themeGrid .themeBtn').length
    }));
    const before = await read();
    assert.equal(before.attr, 'paper', '기본은 종이 판');
    assert.equal(before.body, 'pearl', '원본 보드 테마(진주빛)는 그대로');
    assert.equal(before.themes, 6, '고급 도구의 보드 테마 6종이 그대로 있다');
    await frame.click('#cardLayer .card:not(.first) h3');
    await frame.click('#fitBtn');
    await page.waitForTimeout(400);
    const after = await read();
    assert.equal(after.stored, 'paper', '카드·전체 보기 클릭으로 저장한 판 테마 값이 바뀌지 않는다');
    assert.doesNotMatch(after.toast, /판으로 바꿨어요/, '카드·전체 보기 클릭에 판 바꿈 안내가 뜨면 안 된다');
    await frame.evaluate(() => document.getElementById('boardBgBtn').click());
    await frame.evaluate(() => document.querySelector('#boardBgMenu [data-bg="night"]').click());
    const night = await read();
    assert.equal(night.attr, 'night');
    assert.equal(night.stored, 'night');
    assert.equal(night.body, 'pearl', '밤 판이어도 원본 "밤" 보드 테마(어두운 카드)를 켜지 않는다');
    await ctx.close();
    assert.equal(errors.length, 0, errors.join(' | '));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// #1799: 실제 보이는 보드 글자를 세 화면 크기·두 테마에서 검사한다.
// 글자 노드별 렌더링 크기 확인(소스 문자열 검사 금지). 카드 대비는 기존 실색 합성기를 재사용한다.
test('보드 #1799 보이는 글자 최소 12px·실제 카드 대비 4.5:1, 세 크기·두 테마', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail('실제 화면 검사가 필요합니다: ' + skip);
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  const captureDir = process.env.LT_BOARD_TEXT_CAPTURE_DIR || '';
  if (captureDir) await mkdir(captureDir, {recursive:true});
  let browser;
  const problems = [];
  try {
    browser = await chromium.launch({headless:true});
    for (const viewport of [{width:1440,height:900},{width:390,height:844},{width:844,height:390}]) {
      for (const appTheme of ['night','garden']) {
        const plate = appTheme === 'night' ? 'night' : 'paper';
        let ctx;
        try {
          const opened = await openBoard(browser,base,{plate,appTheme,viewport,share:true});
          ctx = opened.ctx;
          const {page,frame,errors} = opened;
          // 실제 공통 대체 카드 마크업을 현재 보드의 영상 칸에 놓는다.
          // 이미지 실패 순간에 나타나는 감정·날짜·안내 11px를 데이터/화면 기준으로 검증한다.
          const fallbackMarkup = fallbackCardMarkup(BOARD_TEXT_SHARE_TREE.moments[0],
            {variant:'board',videoUnavailable:true,writable:false});
          const injected=await frame.evaluate(markup => {
            const target=document.querySelector('.card[data-id="s1"] .lt-yt-preview');
            if(!target)return false;
            target.innerHTML=markup;
            return true;
          },fallbackMarkup);
          assert.equal(injected,true,'공개 보드 영상 표지에 대체 카드가 놓인다');
          const visible = await frame.evaluate(() => {
            const rows = [];
            const walk = document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walk.nextNode())) {
              const raw=node.textContent.trim().replace(/\s+/g,' ');
              if (!raw) continue;
              const el=node.parentElement;
              if (!el || el.closest('[aria-hidden="true"],[hidden],.sr-only')) continue;
              let hidden=false;
              for (let p=el;p;p=p.parentElement) {
                const cs=getComputedStyle(p);
                if (cs.display==='none' || cs.visibility==='hidden' || Number(cs.opacity)<0.05) {hidden=true;break;}
              }
              if (hidden) continue;
              const range=document.createRange();range.selectNodeContents(node);
              const rects=[...range.getClientRects()];
              if (!rects.some(r => r.width>1 && r.height>1 && r.right>0 && r.bottom>0 && r.left<innerWidth && r.top<innerHeight)) continue;
              const cs=getComputedStyle(el);
              const font=parseFloat(cs.fontSize);
              const className=typeof el.className==='string' ? el.className.trim().split(/\s+/).slice(0,3).join('.') : '';
              const sel=(el.id?'#'+el.id:el.tagName.toLowerCase()+(className?'.'+className:''));
              rows.push({sel,text:raw.slice(0,65),font,color:cs.color,background:cs.backgroundColor});
            }
            return rows;
          });
          const measured=await frame.evaluate(measureBoardCardsInPage);
          const roles=worstByVariant(measured);
          const tiny=visible.filter(row=>row.font<12);
          const low=roles.filter(row=>row.ratio<4.5);
          // 썸네일 위 반투명색 추측값이 아니라 Chromium이 계산한 실제 그라데이션
          // 양 끝과 감정 칩 바탕을 캔버스로 rgb로 바꿔 가장 낮은 대비를 잰다.
          const fallbackRows=await frame.evaluate(markup => {
            const target=document.querySelector('.card[data-id="s1"] .lt-yt-preview');
            if(target && !target.querySelector('.lt-fallback-card'))target.innerHTML=markup;
            const host=document.querySelector('.card[data-id="s1"] .lt-fallback-card');
            if(!host)return [];
            const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
            const rgb=value => {ctx.clearRect(0,0,1,1);ctx.fillStyle=value;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3)};
            const lum=c => c.reduce((sum,v,i)=>{const x=v/255,lin=x<=.04045?x/12.92:((x+.055)/1.055)**2.4;return sum+lin*[.2126,.7152,.0722][i]},0);
            const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
            const gradient=(getComputedStyle(host).backgroundImage.match(/(?:rgba?|color)\([^)]+\)/g)||[]).map(rgb);
            const bgs=gradient.length?gradient:[rgb(getComputedStyle(host).backgroundColor)];
            return ['.lt-fallback-head','.lt-fallback-emotion','.lt-fallback-date','.lt-fallback-notice'].map(sel=>{
              const el=host.querySelector(sel);
              if(!el)return null;
              const cs=getComputedStyle(el),self=cs.backgroundColor;
              const bases= self!=='rgba(0, 0, 0, 0)'&&self!=='transparent'?[rgb(self)]:bgs;
              const ratio=Math.min(...bases.map(bg=>contrast(rgb(cs.color),bg)));
              return {sel,text:el.textContent.trim(),font:parseFloat(cs.fontSize),fg:cs.color,bg:cs.backgroundColor,gradient:cs.backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(host).backgroundImage:'',ratio:Number(ratio.toFixed(2))};
            }).filter(Boolean);
          },fallbackMarkup);
          assert.equal(fallbackRows.length,4,'영상 대체 글자 4종을 실제 계산한다');
          const fallbackLow=fallbackRows.filter(row=>row.ratio<4.5);
          console.log('#1799 '+JSON.stringify({size:viewport.width+'x'+viewport.height,theme:appTheme,visible:visible.length,tiny:tiny.slice(0,50),low:low.slice(0,35),fallback:fallbackRows,cardCount:measured.cardCount}));
          problems.push(...tiny.map(r=>viewport.width+'x'+viewport.height+'/'+appTheme+' '+r.sel+' "'+r.text+'" '+r.font+'px'));
          problems.push(...low.map(r=>viewport.width+'x'+viewport.height+'/'+appTheme+' '+r.sel+' '+r.ratio+':1 '+r.fg+'/'+r.bg));
          problems.push(...fallbackLow.map(r=>viewport.width+'x'+viewport.height+'/'+appTheme+' '+r.sel+' '+r.ratio+':1 '+r.fg+'/'+r.bg));
          assert.equal(errors.length,0,'보드 오류: '+errors.join(' | '));
          if(captureDir) await page.screenshot({path:path.join(captureDir,'board-'+viewport.width+'x'+viewport.height+'-'+appTheme+'.png')});
        } finally {if(ctx) await ctx.close();}
      }
    }
  } finally {
    if(browser) await browser.close().catch(()=>{});
    await new Promise(resolve=>server.close(resolve));
  }
  assert.deepEqual(problems, [], '글자 크기·대비 미달 '+problems.length+'건:\n'+problems.join('\n'));
});
