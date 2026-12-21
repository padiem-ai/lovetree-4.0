// #2225: 웹 글꼴(Pretendard)이 늦게 붙을 때 첫 화면이 흔들리지 않는지 잰다.
// 웹 글꼴 요청을 1200ms 늦추고, 글꼴이 붙기 전과 붙은 뒤의 가운데 무리(.center) 높이·hero top 차이가
// ±0.1px인지 본다. identity.css의 메트릭 보정 폴백('LT UI Metric Fallback KR/Noto/Apple' — 윈도 Malgun Gothic,
// 리눅스 Noto Sans CJK KR·Noto Sans KR, 맥 Apple SD Gothic Neo, local()만 사용)이 글꼴 교체 전후 줄 상자를
// 같게 유지하는지 검사한다. 리눅스 조건은 CI(ubuntu) 화면 잡에서 그대로 잰다.
// LT_2225_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 첫 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTree } from '../public/v41/domain.mjs';

const IDENTITY = readFileSync(new URL('../public/v41/identity.css', import.meta.url), 'utf8');
const FALLBACKS = ['LT UI Metric Fallback KR', 'LT UI Metric Fallback Noto', 'LT UI Metric Fallback Apple'];

test('#2225 보정 폴백 정의와 글꼴 스택 순서(identity.css 한 곳)', () => {
  for (const family of FALLBACKS) {
    const rule = IDENTITY.match(new RegExp("@font-face\\{font-family:'" + family + "'[^}]*\\}"));
    assert.ok(rule, family + ' @font-face가 identity.css에 있다');
    assert.match(rule[0], /src:local\(/, family + '은 local() 원본만 쓴다(저장소에 글꼴 파일을 넣지 않는다)');
    assert.match(rule[0], /size-adjust:[\d.]+%/, family + ' size-adjust');
    assert.match(rule[0], /ascent-override:[\d.]+%/, family + ' ascent-override');
    assert.match(rule[0], /descent-override:[\d.]+%/, family + ' descent-override');
    assert.match(rule[0], /line-gap-override:0%/, family + ' line-gap-override');
  }
  const stack = IDENTITY.match(/--lt-ui:([^;]+);/)[1];
  const at = name => stack.indexOf(name);
  assert.ok(at("'Pretendard Variable'") >= 0, '스택 맨 앞은 Pretendard Variable');
  for (const family of FALLBACKS) {
    const atFallback = at("'" + family + "'");
    assert.ok(atFallback > at("'Pretendard'"), family + '은 Pretendard 다음에 온다');
    assert.ok(atFallback < at("'Noto Sans KR'"), family + '은 나머지 시스템 글꼴 앞에 온다');
  }
});

const REQUIRE = process.env.LT_2225_REQUIRE === '1';
let chromium = null;
let skipReason = REQUIRE ? false : 'LT_2225_REQUIRE=1일 때만 실행(CI 첫 화면 잡)';
if (!skipReason) {
  try {
    ({ chromium } = await import('playwright'));
    if (!existsSync(chromium.executablePath())) skipReason = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
  } catch {
    skipReason = 'playwright 패키지가 없어 실행 시험을 건너뜀';
  }
  if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) skipReason = '빌드 결과가 없어 실행 시험을 건너뜀';
}

const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.otf':'font/otf'};

function serve(root) {
  return new Promise(resolve => {
    const server = createServer(async (req, res) => {
      const clean = decodeURIComponent((req.url || '/').split('?')[0]);
      const file = path.resolve(root, '.' + (clean.endsWith('/') ? clean + 'index.html' : clean));
      if (!file.startsWith(path.resolve(root))) { res.writeHead(403).end(); return; }
      try {
        if (!(await stat(file)).isFile()) throw new Error('missing');
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res);
      } catch { res.writeHead(404).end('missing'); }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// 매 프레임 잰다: 글꼴이 붙기 전 표본과 붙은 뒤 표본. fonts는 'Pretendard Variable'이 실제로 적재됐는지(문서 글꼴 check)로 판정한다 —
// document.fonts.ready는 글꼴 요청이 시작되기 전에 이행할 수 있어 기준으로 쓰지 않는다(#2176 참고).
const PROBE = `(() => {
  window.__lt2225 = { samples: [] };
  const tick = () => {
    try {
      const root = document.querySelector('#orbit')?.shadowRoot;
      if (root) {
        const center = root.querySelector('.center');
        const hero = root.querySelector('.center .actions [data-do]');
        const r = hero && hero.getBoundingClientRect();
        window.__lt2225.samples.push({
          h: center ? center.getBoundingClientRect().height : null,
          y: r && r.height ? r.y : null,
          fonts: document.fonts.check('16px "Pretendard Variable"', '간')
        });
      }
    } catch {}
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`;

test('#2225 웹 글꼴이 1200ms 늦게 붙어도 첫 화면이 흔들리지 않는다, 390·1440 밤·정원', { skip: skipReason, timeout: 240000 }, async () => {
  assert.equal(skipReason, false);
  const ROOT = fileURLToPath(new URL('../dist/', import.meta.url));
  const tree = createTree({ subject: '시험 손님', title: '시험 순간', note: '', emotion: '설렘', date: '2026-11-24', url: '' }, '2026-11-24T11:00:00.000Z');
  const data = JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험 계정', writeSubjectBound: true, savedAt: '2026-11-24T11:00:00.000Z' });
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu'] });
  const server = await serve(ROOT);
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      const page = await context.newPage();
      try {
        await page.addInitScript(t => { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.video-consent', '1'); localStorage.setItem('lt41.homeFirstGuide.261213', '1'); }, theme);
        await page.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await page.route('**/api/workspace**', r => r.fulfill({ status: 200, contentType: 'application/json', body: data }));
        // 웹 글꼴 요청을 1200ms 늦춘다 — #2176 조건과 같다.
        await page.route(/\.(woff2?|ttf|otf)(\?.*)?$/, async route => { await new Promise(r => setTimeout(r, 1200)); return route.continue(); });
        await page.goto(base + '/v41/?account=1', { waitUntil: 'domcontentloaded' });
        let frame = null;
        for (let i = 0; i < 100 && !frame; i += 1) {
          await page.waitForTimeout(100);
          frame = page.frames().find(f => f !== page.mainFrame() && /v41/.test(f.url()));
        }
        assert.ok(frame, width + 'px ' + theme + ': 첫 화면 문서가 뜬다');
        await frame.evaluate(PROBE);
        await frame.waitForFunction(() => {
          const root = document.querySelector('#orbit')?.shadowRoot;
          return !!root?.querySelector('.center .actions [data-do]');
        }, null, { timeout: 20000 });
        // 글꼴이 실제로 붙은 표본이 모일 때까지 기다린다(1200ms 지연 + 교체 뒤 정착).
        await frame.waitForFunction(() => {
          const samples = window.__lt2225?.samples || [];
          return samples.filter(s => s.fonts && s.h != null).length >= 5;
        }, null, { timeout: 20000 });
        await page.waitForTimeout(400);
        const picked = await frame.evaluate(() => {
          const samples = window.__lt2225.samples;
          const before = samples.filter(s => !s.fonts && s.h != null);
          const after = samples.filter(s => s.fonts && s.h != null);
          return { before: before[before.length - 1], after: after[after.length - 1], count: samples.length };
        });
        assert.ok(picked.before && picked.after, width + 'px ' + theme + ': 글꼴 교체 전·후 표본이 있다(총 ' + picked.count + '개)');
        const dh = Math.abs(picked.after.h - picked.before.h);
        const dy = Math.abs(picked.after.y - picked.before.y);
        // #2225: 리눅스 실측값을 잡 로그에 남긴다(통과 때도 어긋남을 볼 수 있게).
        console.log('#2225 ' + width + 'px ' + theme + ' .center 높이 ' + picked.before.h + ' → ' + picked.after.h + ' (Δ' + dh.toFixed(3) + 'px), hero top ' + picked.before.y + ' → ' + picked.after.y + ' (Δ' + dy.toFixed(3) + 'px)');
        assert.ok(dh <= 0.1, width + 'px ' + theme + ': 중심 높이가 흔들렸다(' + picked.before.h + ' → ' + picked.after.h + ', Δ' + dh.toFixed(3) + 'px)');
        assert.ok(dy <= 0.1, width + 'px ' + theme + ': hero top이 흔들렸다(' + picked.before.y + ' → ' + picked.after.y + ', Δ' + dy.toFixed(3) + 'px)');
      } finally { await context.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
