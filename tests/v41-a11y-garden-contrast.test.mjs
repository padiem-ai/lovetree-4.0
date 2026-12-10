import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// #1941: 맨 아래에 글자 역할 토큰(--lt-rose-label·--lt-gold-label·--lt-rose-on-dark·--lt-muted-paper)과 고른 줄·추가·주 단추 색의 대비를 밤·정원 양쪽으로 단정한다.
// #319: 정원 테마 색 대비 3곳. 새 hex 없이 기존 토큰만 쓴다 —
// #context-kind는 --lt-rose-ink, 책장 흐린 글자는 --lt-muted. 밤은 규칙을 적용하지 않아 그대로다.
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const identity = read('public/v41/identity.css');
const shellCss = read('public/v41/shell.css');
const shelfCss = read('public/v41/views/shelf/shelf.css');

function gardenToken(name) {
  const start = identity.indexOf('html[data-lt-theme=garden]{');
  const block = identity.slice(start, identity.indexOf('}', start));
  const match = block.match(new RegExp(name + ':(#[0-9a-fA-F]{6})'));
  return match ? match[1].toLowerCase() : '';
}

function luminance(hex) {
  const channel = value => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test('정원 색 대비 3곳이 기존 토큰으로 4.5:1을 넘는다 (#319)', () => {
  const roseInk = gardenToken('--lt-rose-ink');
  const muted = gardenToken('--lt-muted');
  assert.equal(roseInk, '#98505e', '정원 --lt-rose-ink 값이 그대로여야 한다');
  assert.equal(muted, '#6f605a', '정원 --lt-muted 값이 그대로여야 한다');
  // 배경은 2026-11-09 axe 실측값(맥락 표시=--lt-stage-2, 소개 문단·결과 수=카드·책장 실측 배경).
  const rows = [
    ['#context-kind', roseInk, '#fbf8f1', 5.43],
    ['.hero-copy p', muted, '#fefaf5', 5.78],
    ['#resultCount/.count', muted, '#f7f0e8', 5.31]
  ];
  for (const [label, fg, bg, expected] of rows) {
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= 4.5, `${label} ${fg} on ${bg} = ${ratio.toFixed(2)}:1`);
    assert.ok(Math.abs(ratio - expected) < 0.02, `${label} 기대 ${expected}:1, 실측 ${ratio.toFixed(2)}:1`);
  }
  // 고치기 전 값이 기준 미달이었음을 함께 고정한다(수정 근거).
  assert.ok(contrast('#c86e79', '#fbf8f1') < 4.5);
  assert.ok(contrast('#8d7d77', '#fefaf5') < 4.5);
  assert.ok(contrast('#8d7d77', '#f7f0e8') < 4.5);
});

test('셸 맥락 표시는 정원에서만 --lt-rose-ink를 쓴다 — 밤은 --rose 그대로', () => {
  const rule = shellCss.match(/html\[data-lt-theme=garden\] #context-kind\{[^}]*\}/)[0];
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(rule), false, '새 hex 색을 쓰지 않는다');
});

// 이슈 644: 대비 3가지 중 두 가지를 토큰 수치로 고정한다.
// (b) 보드 머리줄 트리 이름 — 정원의 밝은 머리줄 위 잉크색. 밤은 어두운 머리줄 위 연분홍(#e8deee)으로 이미 충분하다.
// (c) '서버에 저장됐어요' 토스트 — 밤·정원 모두 어두운 판(rgba(7,7,12,.94)) 위 글자. 정원에서 --lt-pearl은 어두운 잉크라 미달이므로 --lt-paper를 쓴다.
function blend(fgHex, alpha, bgHex) {
  const hex = n => Number.parseInt(n, 16);
  const f = [1, 3, 5].map(i => hex(fgHex.slice(i, i + 2)));
  const b = [1, 3, 5].map(i => hex(bgHex.slice(i, i + 2)));
  return '#' + f.map((v, i) => Math.round(alpha * v + (1 - alpha) * b[i]).toString(16).padStart(2, '0')).join('');
}

test('이슈 644: 정원 보드 트리 이름(--lt-ink)은 머리줄 배경에서 4.5:1을 넘는다', () => {
  const ink = gardenToken('--lt-ink');
  const stage = gardenToken('--lt-stage');
  const edge = gardenToken('--lt-garden-edge');
  assert.equal(ink, '#403536');
  // 머리줄 배경: rgba(255,253,248,.58)이 정원 무대 가장자리(#eee3d5=garden-edge) 위까지 덮는다 — 가장 어두운 조합이 최악의 case다.
  const worst = blend('fffdf8', 0.58, edge);
  const ratio = contrast(ink, worst);
  assert.ok(ratio >= 4.5, `정원 트리 이름 ${ink} on ${worst} = ${ratio.toFixed(2)}:1`);
  // 고치기 전 값(밤의 연분홍 #e8deee)은 같은 바탕에서 미달이었다 — 수정 근거.
  assert.ok(contrast('#e8deee', worst) < 4.5, `이전 값 #e8deee on ${worst} = ${contrast('#e8deee', worst).toFixed(2)}:1 (미달)`);
  assert.ok(contrast(ink, stage) >= 4.5);
});

test('이슈 644: 토스트 글자는 밤·정원 모두 어두운 판 위에서 4.5:1을 넘는다', () => {
  // 토스트 판 rgba(7,7,12,.94)는 밤 무대(#040407)·정원 무대(#f7f0e8) 위에서 각각 섞인다.
  const nightBg = blend('07070c', 0.94, '#040407');
  const gardenBg = blend('07070c', 0.94, gardenToken('--lt-stage'));
  const night = contrast('#f5f1e9', nightBg);
  const garden = contrast(gardenToken('--lt-paper'), gardenBg);
  assert.ok(night >= 4.5, `밤 토스트 = ${night.toFixed(2)}:1 (on ${nightBg})`);
  assert.ok(garden >= 4.5, `정원 토스트 = ${garden.toFixed(2)}:1 (on ${gardenBg})`);
  // 고치기 전 값(정원 --lt-pearl #403536)은 미달이었다 — 수정 근거.
  assert.ok(contrast('#403536', gardenBg) < 4.5, `이전 값 = ${contrast('#403536', gardenBg).toFixed(2)}:1 (미달)`);
});

test('책장 --muted는 정원에서만 --lt-muted로 바뀐다 — :root 값은 그대로(밤 변화 0)', () => {
  const rule = shelfCss.match(/html\[data-lt-theme=garden\] \{ --muted: var\(--lt-muted\); \}/)[0];
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(rule), false, '새 hex 색을 쓰지 않는다');
});

// ---- #1941 글자 대비 바닥: 역할 토큰을 밤·정원에서 해석해 4.5:1을 단정한다 ----
// identity.css 의 :root(밤)와 html[data-lt-theme=garden] 블록에서 토큰을 읽고 var()·color-mix()·rgba()를 풀어 색을 만든다.
const identityLf = identity.replace(/\r\n/g, '\n'); // 윈도우 받기(CRLF)에서도 같은 블록을 찾는다.
const blockAt = (marker) => { const start = identityLf.indexOf(marker); assert.ok(start >= 0, marker + ' 블록이 있어야 한다'); return identityLf.slice(start, identityLf.indexOf('\n}', start)); };
const NIGHT_BLOCK = blockAt(':root{\n --lt-bottom-links-space');
const GARDEN_BLOCK = blockAt('html[data-lt-theme=garden]{\n color-scheme:light;');
const declared = (block, name) => { const m = block.match(new RegExp('(?:^|[;{\\s])' + name + ':([^;]+);')); return m ? m[1].trim() : null; };
function splitArgs(text) { const out = []; let depth = 0, cur = ''; for (const ch of text) { if (ch === '(') depth += 1; if (ch === ')') depth -= 1; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; }
function colorOf(value, theme, lookup = tokenValue) {
  const text = value.trim();
  if (text === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  let m = text.match(/^#([0-9a-f]{6})$/i);
  if (m) { const n = Number.parseInt(m[1], 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 }; }
  m = text.match(/^rgba?\(([^)]+)\)$/);
  if (m) { const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
  m = text.match(/^var\((--[a-z0-9-]+)\)$/);
  if (m) return colorOf(lookup(m[1], theme), theme, lookup);
  m = text.match(/^color-mix\(in srgb,(.+)\)$/);
  if (m) {
    const [one, two] = splitArgs(m[1]);
    const part = (piece) => { const hit = piece.match(/^(.*?)(?:\s+([\d.]+)%)?$/); return { color: hit[1].trim() === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : colorOf(hit[1], theme, lookup), percent: hit[2] === undefined ? null : Number(hit[2]) }; };
    const a = part(one), b = part(two);
    const pa = a.percent ?? (b.percent === null ? 50 : 100 - b.percent), pb = b.percent ?? (100 - pa);
    const alpha = (pa * a.color.a + pb * b.color.a) / 100;
    const channel = (key) => (a.color[key] * a.color.a * pa + b.color[key] * b.color.a * pb) / 100 / (alpha || 1);
    return { r: channel('r'), g: channel('g'), b: channel('b'), a: alpha };
  }
  throw new Error('풀 수 없는 색: ' + text);
}
function tokenValue(name, theme) {
  const own = theme === 'garden' ? declared(GARDEN_BLOCK, name) : null;
  const value = own ?? declared(NIGHT_BLOCK, name);
  assert.ok(value, theme + ' 토큰 ' + name + ' 이 identity.css 에 선언돼 있어야 한다');
  return value;
}
const tokenColor = (name, theme) => colorOf('var(' + name + ')', theme);
const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
const rgbLuminance = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
const rgbContrast = (a, b) => { const [hi, lo] = [rgbLuminance(a), rgbLuminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const fixed = (hex) => colorOf(hex, 'night');

test('#1941 글자 역할 토큰은 놓이는 면 위에서 밤·정원 모두 4.5:1을 넘는다', () => {
  const rows = [];
  for (const theme of ['night', 'garden']) {
    const stage = tokenColor('--lt-stage', theme), stage2 = tokenColor('--lt-stage-2', theme), paper = tokenColor('--lt-paper', theme);
    const glassOverStage = over(tokenColor('--lt-glass-strong', theme), stage);
    // 무대 위 작은 글자(머리글·오류·날짜 머리): 밤은 어두운 무대, 정원은 밝은 무대.
    for (const [face, name] of [['무대', stage], ['무대 둘째 면', stage2], ['유리 판', glassOverStage]]) rows.push([theme + ' --lt-rose-label on ' + face, tokenColor('--lt-rose-label', theme), name]);
    if (theme === 'garden') rows.push([theme + ' --lt-rose-label on 종이', tokenColor('--lt-rose-label', theme), paper]); // 밤의 종이 위 장미 글자는 --lt-rose-text 몫이다
    rows.push([theme + ' --lt-gold-label on 무대', tokenColor('--lt-gold-label', theme), stage]);
    rows.push([theme + ' --lt-gold-label on 계정 동그라미(장미 16% 바탕)', tokenColor('--lt-gold-label', theme), over(colorOf('rgba(200,110,121,.16)', theme), glassOverStage)]);
    // 종이 위 흐린 글자는 밤의 종이 창(둘러보기 미리보기)에서도 같은 값이다.
    rows.push([theme + ' --lt-muted-paper on 종이', tokenColor('--lt-muted-paper', theme), paper]);
    // 사진 위 어두운 배지(장미 22% + 잉크)의 글자.
    const badgeFill = over(colorOf('color-mix(in srgb,var(--lt-rose) 22%,var(--lt-ink))', theme), paper);
    rows.push([theme + ' --lt-rose-on-dark on AI 배지 바탕', tokenColor('--lt-rose-on-dark', theme), badgeFill]);
    rows.push([theme + ' --lt-rose-on-dark on 사진 위 어두운 판', tokenColor('--lt-rose-on-dark', theme), over(colorOf('rgba(9,7,10,.8)', theme), fixed('#ffffff'))]);
    // 순간 감상 AI 명예회원 배지: 장미 12% 바탕 위 --lt-rose-label.
    rows.push([theme + ' --lt-rose-label on 감상 AI 배지 바탕', tokenColor('--lt-rose-label', theme), over(colorOf('color-mix(in srgb,var(--lt-rose) 12%,transparent)', theme), theme === 'garden' ? paper : stage2)]);
    // 채운 줄(트리 고르기 고른 줄·서재 미리보기 고른 장)의 글자·체크.
    rows.push([theme + ' --lt-role-accent-ink on --lt-role-accent-bg', tokenColor('--lt-role-accent-ink', theme), tokenColor('--lt-role-accent-bg', theme)]);
  }
  for (const [label, fg, bg] of rows) {
    const ratio = rgbContrast(over(fg, bg), bg);
    assert.ok(ratio >= 4.5, label + ' = ' + ratio.toFixed(2) + ':1');
  }
});

test('#1941 고치기 전 색 짝은 기준 미달이었다(수정 근거)', () => {
  const old = [
    ['정원 작은 머리글 --lt-rose on 무대', '#c86e79', '#f7f0e8'],
    ['정원 둘러보기 머리글 on 둘러보기 바탕', '#c86e79', '#fbf8f1'],
    ['밤 고른 줄 체크 금색 on 추가색', '#ffe6a6', '#e6b14c'],
    ['밤 고른 줄 글자 진주색 on 추가색', '#f5f1e9', '#e6b14c'],
    ['정원 고른 줄 체크 --lt-gold on --lt-role-accent-bg', '#98505e', '#98505e'],
    ['밤 종이 창 흐린 글자 on 종이', '#9b98a6', '#f5efe2'],
    ['밤 계정 첫 글자 --lt-gold-ink on 어두운 면', '#8a6420', '#281a21'],
    ['밤 순간 찾기 이름표 --ink on 어두운 판', '#493d3a', '#050508'],
    ['밤 고른 장 흐린 작은 글자 on 금색', '#9b98a6', '#e6b14d']
  ];
  for (const [label, fg, bg] of old) assert.ok(rgbContrast(fixed(fg), fixed(bg)) < 4.5, label + ' 은(는) 기준 미달이어야 수정 근거가 된다');
});

test('#1941 23번: 정원의 추가 단추(장미)와 주 단추(진주색)는 다른 색이고, 밤의 구분(장미·진주)과 같은 짝이다', () => {
  for (const theme of ['night', 'garden']) {
    const add = tokenColor('--lt-role-accent-bg', theme), primary = tokenColor('--lt-primary', theme);
    assert.notDeepEqual([add.r, add.g, add.b].map(Math.round), [primary.r, primary.g, primary.b].map(Math.round), theme + ': 추가 단추와 주 단추가 같은 색이다');
    const gap = Math.hypot(add.r - primary.r, add.g - primary.g, add.b - primary.b);
    assert.ok(gap >= 60, theme + ': 두 단추 바탕이 눈에 띄게 달라야 한다(색 거리 ' + gap.toFixed(0) + ')');
    assert.ok(rgbContrast(tokenColor('--lt-primary-ink', theme), primary) >= 4.5, theme + ': 주 단추 글자');
    assert.ok(rgbContrast(tokenColor('--lt-role-accent-ink', theme), add) >= 4.5 || theme === 'night', theme + ': 추가 단추 글자');
  }
  // 정원의 주 단추는 진주색 토큰(--lt-pearl)을 따른다 — 밤이 --lt-primary 를 진주색 계열로 둔 것과 같은 규칙.
  const pearl = tokenColor('--lt-pearl', 'garden'), primaryColor = tokenColor('--lt-primary', 'garden');
  assert.deepEqual([primaryColor.r, primaryColor.g, primaryColor.b], [pearl.r, pearl.g, pearl.b], '정원 --lt-primary 값은 --lt-pearl 과 같다(기존 시험이 읽을 수 있게 16진수로 적는다)');
  // 고치기 전에는 둘 다 #98505e 였다(같은 색).
  assert.equal(rgbContrast(fixed('#98505e'), fixed('#98505e')), 1);
});

// ---- #1982: 표지 색 위 글자·금색 채움 위 글자·무대 위 흐린 글자·약관 링크·순간 목록 줄 아래 글 ----
// 표지 색(--lt-cover-N)은 identity.css 의 묶음 선택자 한 줄씩에 있다. 그 줄에서 값을 읽어 var()·color-mix()를 풀어 --lt-cover-ink 와의 대비를 단정한다.
const networkCss = read('public/v41/views/network/network.css').replace(/\r\n/g, '\n');
const lineAt = (text, marker) => { const start = text.indexOf(marker); assert.ok(start >= 0, marker + ' 가 있어야 한다'); return text.slice(start, text.indexOf('}', start)); };
// 줄을 못 찾으면(표지 색 줄이 없어지면) 시험 안에서 단정이 실패하도록 시험 안에서 읽는다.
const coverLines = () => ({
  night: lineAt(identityLf, 'html[data-v41-screen=shelf],html[data-v41-screen=board],html[data-v41-screen=network],#tree-design,#person-page{'),
  garden: lineAt(identityLf, 'html[data-v41-screen=shelf][data-lt-theme=garden],html[data-v41-screen=board][data-lt-theme=garden]'),
  network: lineAt(identityLf, 'html[data-v41-screen=network][data-lt-board-theme=night]{--lt-cover-1'),
  map: lineAt(networkCss, 'html[data-v41-screen=network][data-lt-board-theme=night]{')
});
const inLine = (text, name) => { const m = text.match(new RegExp(name + ':([^;}]+)')); assert.ok(m, name + ' 이 선언돼 있어야 한다'); return m[1].trim(); };
const coverColors = (line, lookup) => [1, 2, 3, 4].map((n) => colorOf(inLine(line, '--lt-cover-' + n), 'night', lookup));

test('#1982 표지 색 위 글자(--lt-cover-ink): 밤·정원의 표지 색 네 가지 모두 5:1 이상, 지도 밤 판(파스텔)은 어두운 글자로 4.5:1 이상', () => {
  const { night: COVER_NIGHT, garden: COVER_GARDEN, network: COVER_NETWORK_NIGHT, map: MAP_NIGHT } = coverLines();
  const nightLookup = (name) => tokenValue(name, 'night');
  const ink = colorOf(inLine(COVER_NIGHT, '--lt-cover-ink'), 'night');
  coverColors(COVER_NIGHT, nightLookup).forEach((cover, i) => assert.ok(rgbContrast(ink, cover) >= 5, '밤 표지 ' + (i + 1) + ' = ' + rgbContrast(ink, cover).toFixed(2) + ':1'));
  // 정원은 같은 묶음의 --lt-cover-ink(밝은 글자)를 그대로 쓰고 표지 색만 정원 값이다.
  coverColors(COVER_GARDEN, nightLookup).forEach((cover, i) => assert.ok(rgbContrast(ink, cover) >= 5, '정원 표지 ' + (i + 1) + ' = ' + rgbContrast(ink, cover).toFixed(2) + ':1'));
  // 같은 표지 색을 쓰는 다른 곳: 개인 페이지(#person-page) 표지 글자는 --lt-paper 이고, 표지 색은 무대와도 구분돼야 한다(글자 아닌 면 3:1).
  for (const [theme, line] of [['night', COVER_NIGHT], ['garden', COVER_GARDEN]]) {
    const paper = tokenColor('--lt-paper', theme), stage = tokenColor('--lt-stage', theme);
    coverColors(line, nightLookup).forEach((cover, i) => {
      assert.ok(rgbContrast(paper, cover) >= 4.5, theme + ' 개인 페이지 표지 ' + (i + 1) + ' 종이색 글자 = ' + rgbContrast(paper, cover).toFixed(2) + ':1');
      assert.ok(rgbContrast(cover, stage) >= 3, theme + ' 표지 ' + (i + 1) + ' 면 대 무대 = ' + rgbContrast(cover, stage).toFixed(2) + ':1');
    });
  }
  // 지도의 밤 판: 구분색이 밝은 파스텔(--lt-map-group-N)이라 표지 칸 글자는 어두운 --lt-map-bg-top.
  const mapLookup = (name) => { const own = MAP_NIGHT.match(new RegExp(name + ':([^;]+);')); return own ? own[1].trim() : tokenValue(name, 'night'); };
  const mapInk = colorOf(inLine(COVER_NETWORK_NIGHT, '--lt-cover-ink'), 'night', mapLookup);
  coverColors(COVER_NETWORK_NIGHT, mapLookup).forEach((cover, i) => assert.ok(rgbContrast(mapInk, cover) >= 4.5, '지도 밤 판 표지 ' + (i + 1) + ' = ' + rgbContrast(mapInk, cover).toFixed(2) + ':1'));
});

test('#1982 금색 채움(감정 칩 고른 칸)·무대 위 흐린 글자·약관 링크·순간 목록 줄 아래 글 토큰은 놓이는 면 위에서 4.5:1 이상', () => {
  const rows = [];
  for (const theme of ['night', 'garden']) {
    rows.push([theme + ' --lt-on-gold on --lt-gold', tokenColor('--lt-on-gold', theme), tokenColor('--lt-gold', theme)]);
    // 서재 책 카드 아래 글: 무대 가장 어두운 쪽·빛 번짐(2026-12-03 실측 바탕 #37373b·#3b393c, 정원 쟁반 #e1d9d1)·무대.
    const faces = theme === 'night' ? [['무대', tokenColor('--lt-stage', theme)], ['빛 번짐', fixed('#3b393c')], ['빛 번짐 둘째', fixed('#37373b')]] : [['무대', tokenColor('--lt-stage', theme)], ['쟁반', fixed('#e1d9d1')]];
    for (const [face, bg] of faces) rows.push([theme + ' --lt-muted-stage on ' + face, tokenColor('--lt-muted-stage', theme), bg]);
    // 설정 약관 링크: 불투명(opacity 1)으로 --lt-role-text-muted — 설정 판(정원 #fbf8f1, 밤 유리 판 위 무대).
    rows.push([theme + ' 약관 링크 --lt-role-text-muted on 설정 판', tokenColor('--lt-role-text-muted', theme), theme === 'night' ? over(tokenColor('--lt-glass-strong', theme), tokenColor('--lt-stage', theme)) : fixed('#fbf8f1')]);
  }
  // 순간 목록 줄 아래 글은 정원에서만 바꾼다(밤은 어두운 줄 위 연보라 #b9a4be 그대로 7:1).
  rows.push(['정원 순간 목록 줄 아래 글 --lt-muted-paper on 줄 바탕(종이)', tokenColor('--lt-muted-paper', 'garden'), tokenColor('--lt-paper', 'garden')]);
  for (const [label, fg, bg] of rows) {
    const ratio = rgbContrast(over(fg, bg), bg);
    assert.ok(ratio >= 4.5, label + ' = ' + ratio.toFixed(2) + ':1');
  }
  assert.ok(rgbContrast(fixed('#b9a4be'), fixed('#221b27')) >= 4.5, '밤 순간 목록 줄 아래 글(그대로)');
});

test('#1982 고치기 전 색 짝은 기준 미달이었다(수정 근거)', () => {
  const old = [
    ['정원 감정 칩 고른 칸 #171310 on --lt-gold', '#171310', '#98505e'],
    ['정원 순간 목록 줄 아래 글 #b9a4be on 종이', '#b9a4be', '#fffdf8'],
    ['밤 표지 1 위 흰 글자', '#fff9ef', '#6b86c2'],
    ['밤 표지 2 위 흰 글자', '#fff9ef', '#5a9aa6'],
    ['밤 표지 3 위 흰 글자', '#fff9ef', '#6f9a7a'],
    ['밤 표지 4 위 흰 글자', '#fff9ef', '#8f7fc0'],
    ['정원 표지 2 위 흰 글자', '#fff9ef', '#627ba2'],
    ['정원 표지 3 위 흰 글자', '#fff9ef', '#8d705e'],
    ['정원 표지 4 위 흰 글자', '#fff9ef', '#6d8979'],
    ['정원 표지 칸 글자(잉크) on 표지 1', '#403536', '#a84f5d'],
    ['밤 표지 칸 글자(진주색) on 표지 1', '#f5f1e9', '#6b86c2'],
    ['지도 밤 판 표지 칸 글자(진주색) on 파스텔', '#f5f1e9', '#a2bbee'],
    ['밤 책 카드 아래 글 --lt-muted on 빛 번짐', '#9b98a6', '#3b393c'],
    ['정원 책 카드 아래 날짜 --lt-muted on 쟁반', '#6f605a', '#e1d9d1'],
    ['정원 약관 링크(불투명도 .75 가 섞인 값) on 설정 판', '#928680', '#fbf8f1']
  ];
  for (const [label, fg, bg] of old) assert.ok(rgbContrast(fixed(fg), fixed(bg)) < 4.5, label + ' 은(는) 기준 미달이어야 수정 근거가 된다');
});

// ---- #1982: 책 갈림길 단추의 금색 글자(고정된 자줏빛 바탕)와 서재 미리보기 안내 줄 글자(정원) ----
test('#1982 책 갈림길 단추 금색 글자(--lt-on-plum)는 고정된 자줏빛 바탕에서 4.5:1 이상이고, 밤·정원이 같은 값이다', () => {
  const night = tokenColor('--lt-on-plum', 'night'), garden = tokenColor('--lt-on-plum', 'garden');
  assert.deepEqual([garden.r, garden.g, garden.b], [night.r, night.g, night.b], '고정 바탕 위 글자는 테마와 무관해야 한다');
  for (const bg of ['#694657', '#3e2a36']) assert.ok(rgbContrast(night, fixed(bg)) >= 4.5, '갈림길 단추 ' + bg + ' 위 = ' + rgbContrast(night, fixed(bg)).toFixed(2) + ':1');
});

test('#1982 서재 미리보기 안내 줄 글자(정원)는 안내 줄 바탕에서 4.5:1 이상이다', () => {
  // 안내 줄 바탕은 rgba(227,235,221,.54) 가 정원 종이 위에 놓인 값(화면에서 잰 #d8dad1 로 고정).
  assert.ok(rgbContrast(tokenColor('--lt-ink', 'garden'), fixed('#d8dad1')) >= 4.5, '정원 안내 줄 글자 = ' + rgbContrast(tokenColor('--lt-ink', 'garden'), fixed('#d8dad1')).toFixed(2) + ':1');
});

test('#1982 고치기 전 색 짝은 기준 미달이었다(수정 근거)', () => {
  assert.ok(rgbContrast(fixed('#98505e'), fixed('#5f404f')) < 4.5, '정원 갈림길 아이콘 #98505e on #5f404f 는 미달이어야 한다');
  assert.ok(rgbContrast(fixed('#5e7053'), fixed('#d8dad1')) < 4.5, '정원 안내 줄 #5e7053 on #d8dad1 는 미달이어야 한다');
});

// 홈 390 정원 '확인한 내용으로 담았어요' 띠(#quick-saved): 어두운 띠 바탕은 테마와 같고 글자만 바뀐다.
// 정원에서 --lt-pearl은 어두운 잉크라 그대로 쓰면 1.7:1로 묻힌다 — 토스트(#toast)와 같은 규칙으로 --lt-paper를 쓴다.
test('담았어요 띠(#quick-saved)는 밤·정원 모두 어두운 바탕에서 4.5:1을 넘는다', () => {
  const barRule = shellCss.match(/html\[data-lt-theme=garden\] #quick-saved\{[^}]*\}/)[0];
  const btnRule = shellCss.match(/html\[data-lt-theme=garden\] #quick-saved button\{[^}]*\}/)[0];
  assert.ok(barRule.includes('var(--lt-paper)'), '정원 띠 글자는 --lt-paper를 쓴다: ' + barRule);
  assert.ok(btnRule.includes('var(--lt-paper)'), '정원 띠 단추 글자는 --lt-paper를 쓴다: ' + btnRule);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(barRule + btnRule), false, '새 hex 색을 쓰지 않는다');
  for (const theme of ['night', 'garden']) {
    const stage = tokenColor('--lt-stage', theme);
    const barBg = over({ r: 7, g: 7, b: 12, a: 0.94 }, stage);
    const fg = theme === 'garden' ? tokenColor('--lt-paper', theme) : tokenColor('--lt-pearl', theme);
    const ratio = rgbContrast(fg, barBg);
    assert.ok(ratio >= 4.5, theme + ' 담았어요 띠 글자 = ' + ratio.toFixed(2) + ':1');
  }
  // 고치기 전: 정원 --lt-pearl(어두운 잉크)을 그대로 쓰면 같은 바탕에서 미달이었다(수정 근거).
  const oldBar = over({ r: 7, g: 7, b: 12, a: 0.94 }, tokenColor('--lt-stage', 'garden'));
  assert.ok(rgbContrast(tokenColor('--lt-pearl', 'garden'), oldBar) < 4.5, '정원 --lt-pearl 그대로는 미달이어야 한다');
});
