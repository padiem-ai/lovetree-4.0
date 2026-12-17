// #2824 사람 중심 둘러보기 시안 캡처 생성기.
// 3개 화면 × 1440·390 × 밤·정원 = 12장을 screenshots/ 에 찍고, 외부 요청 0건과 기본 화면 규칙을 숫자로 확인한다.
// 사용: node docs/design/2824-people-explore/tools/shoot.mjs
// playwright는 저장소 의존성으로 설치돼 있으면 그걸 쓰고, 없으면 PLAYWRIGHT_ROOT 또는 전역 설치본을 쓴다(auth-skin 시안과 같은 방식).
// headless 로만 띄우고, 끝나면 반드시 닫는다(BROWSER_LEFT=0).
import {fileURLToPath, pathToFileURL} from 'node:url';
import {dirname, resolve} from 'node:path';
import {execSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const repo = resolve(root, '..', '..', '..');
const shots = resolve(root, 'screenshots');
mkdirSync(shots, {recursive: true});

function playwrightRoot() {
  const candidates = [process.env.PLAYWRIGHT_ROOT, resolve(repo, 'node_modules', 'playwright')];
  try { candidates.push(resolve(execSync('npm root -g', {encoding: 'utf8'}).trim(), 'playwright')); } catch { /* npm이 없으면 건너뛴다 */ }
  const found = candidates.find(path => path && existsSync(resolve(path, 'package.json')));
  if (!found) throw new Error('playwright를 찾지 못했습니다. PLAYWRIGHT_ROOT에 설치 경로를 지정하세요.');
  return found;
}

const playwright = await import(pathToFileURL(resolve(playwrightRoot(), 'index.js')).href);
const {chromium} = playwright.default ?? playwright;

const SCREENS = [['explore-people', 'explore-people.html'], ['explore-follow', 'explore-follow.html'], ['profile', 'profile.html']];
const THEMES = [['night', ''], ['garden', '?theme=garden']];
const WIDTHS = [[1440, 900], [390, 844]];

// 화면 안에서 재는 값: 가로 넘침, 12px 미만 글자, 44px 미만 누름 영역, 4.5:1 미만 글자 대비.
function measure() {
  const rect = el => { const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
  const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const visible = el => { const s = getComputedStyle(el), b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const parse = text => {
    let m = /^rgba?\(([^)]+)\)$/.exec(text);
    if (m) { const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    m = /^color\(srgb ([^)]+)\)$/.exec(text);
    if (m) { const p = m[1].split(/[\s\/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
    return null;
  };
  const over = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
  // 바탕색: 위로 올라가며 불투명해질 때까지 겹친다. 그림(gradient·image) 위 글자는 재지 않는다(null).
  const backdrop = el => {
    const layers = [];
    for (let node = el; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (s.backgroundImage && s.backgroundImage !== 'none') return null;
      const c = parse(s.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.995) break; }
    }
    let base = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i -= 1) base = over(layers[i], base);
    return base;
  };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const out = {doc: [document.documentElement.scrollWidth, innerWidth, document.documentElement.scrollHeight]};
  const pick = sel => { const el = document.querySelector(sel); return el && visible(el) ? rect(el) : null; };
  out.header = pick('.app-header');
  out.parts = {};
  for (const sel of ['.brand', '#community-menu', '#write-menu', '#account-entry', '#mobile-more', '#mobile-add', '.pe-panel', '.pe-top', '.pe-follow-strip', '#community-list', '.community-cover', '.community-card-title', '.pe-person-row', '.community-card-story', '.community-card-footer', '.community-cover-badge', '.pe-fresh', '.person-head', '.pe-rep-card', '.person-tree-list', '.person-moment-list', '.pe-people']) out.parts[sel] = pick(sel);
  out.cards = [...document.querySelectorAll('.community-card')].slice(0, 6).map(rect);
  const scope = [...document.querySelectorAll('.app-header, .pe-panel')];
  const all = scope.flatMap(node => [node, ...node.querySelectorAll('*')]).filter(visible);
  // 가로로 미는 줄(팔로우 띠, 좁은 화면의 사람 페이지 트리 줄 — 실제 person-page.css 도 같은 방식)은 넘침으로 세지 않는다.
  out.overflowX = all.filter(el => el.getBoundingClientRect().right > innerWidth + 1 && !el.closest('.pe-follow-list, .person-tree-list')).slice(0, 6).map(el => name(el) + ' ' + rect(el).join(','));
  out.theme = [document.documentElement.dataset.ltTheme || 'night', getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue('--lt-stage').trim()];
  const texts = all.filter(el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
  out.small = texts.filter(el => parseFloat(getComputedStyle(el).fontSize) < 12).slice(0, 8).map(el => name(el) + ' ' + getComputedStyle(el).fontSize);
  out.hit = all.filter(el => el.matches('a,button,input')).filter(el => { const b = el.getBoundingClientRect(); return b.width < 44 || b.height < 44; }).slice(0, 10).map(el => name(el) + ' ' + rect(el).slice(2).join('x'));
  // 글자끼리 겹침: 글자가 든 요소 둘이 서로 안팎 관계가 아닌데 넓이의 20% 넘게 겹치면 적는다.
  const boxes = texts.map(el => [el, el.getBoundingClientRect()]);
  const clash = [];
  for (let i = 0; i < boxes.length && clash.length < 6; i += 1) {
    for (let j = i + 1; j < boxes.length && clash.length < 6; j += 1) {
      const [a, ra] = boxes[i], [b, rb] = boxes[j];
      if (a.contains(b) || b.contains(a)) continue;
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w <= 0 || h <= 0) continue;
      if (w * h > 0.2 * Math.min(ra.width * ra.height, rb.width * rb.height)) clash.push(name(a) + ' × ' + name(b));
    }
  }
  out.overlap = clash;
  const low = [];
  out.contrast = [0, 0];
  for (const el of texts) {
    const s = getComputedStyle(el), fg = parse(s.color), bg = backdrop(el);
    out.contrast[fg && bg ? 0 : 1] += 1;
    if (!fg || !bg) continue;
    const r = ratio(over(fg, bg), bg);
    if (r < 4.5) low.push(name(el) + ' ' + r.toFixed(2) + ' ' + s.color + ' on ' + bg.slice(0, 3).map(Math.round).join(','));
  }
  out.lowContrast = [...new Set(low)].slice(0, 12);
  out.textCount = texts.length;
  return out;
}

const report = {external: [], pages: {}, files: []};
let left = 1;
// 설치된 playwright와 받아 둔 브라우저 판이 안 맞으면 PW_EXECUTABLE(실행 파일 경로)이나 PW_CHANNEL(chrome·msedge)로 골라 준다.
const browser = await chromium.launch({headless: true, ...(process.env.PW_CHANNEL ? {channel: process.env.PW_CHANNEL} : {}), ...(process.env.PW_EXECUTABLE ? {executablePath: process.env.PW_EXECUTABLE} : {})});
try {
  for (const [width, height] of WIDTHS) {
    const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1});
    const page = await context.newPage();
    page.on('request', request => { const url = request.url(); if (!url.startsWith('file:') && !url.startsWith('data:')) report.external.push(url); });
    for (const [screen, file] of SCREENS) {
      for (const [theme, query] of THEMES) {
        await page.goto(pathToFileURL(resolve(root, file)).href + query, {waitUntil: 'load'});
        await page.waitForSelector('html[data-pe-ready="1"]');
        await page.waitForTimeout(150);
        const key = `${screen}-${theme}-${width}`;
        report.pages[key] = await page.evaluate(measure);
        const path = resolve(shots, key + '.png');
        await page.screenshot({path, fullPage: true});
        report.files.push(key + '.png');
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  left = 0;
}
report.external = [...new Set(report.external)];
if (process.env.SHOOT_REPORT) writeFileSync(process.env.SHOOT_REPORT, JSON.stringify(report, null, 1));
for (const [key, value] of Object.entries(report.pages)) console.log(key, JSON.stringify(value));
console.log('FILES=' + report.files.length, 'EXTERNAL=' + report.external.length, report.external.slice(0, 5).join(' '));
console.log('BROWSER_LEFT=' + left);
if (report.external.length) process.exitCode = 1;
