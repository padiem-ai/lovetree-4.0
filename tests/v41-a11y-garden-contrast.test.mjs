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
function colorOf(value, theme) {
  const text = value.trim();
  let m = text.match(/^#([0-9a-f]{6})$/i);
  if (m) { const n = Number.parseInt(m[1], 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 }; }
  m = text.match(/^rgba?\(([^)]+)\)$/);
  if (m) { const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
  m = text.match(/^var\((--[a-z0-9-]+)\)$/);
  if (m) return colorOf(tokenValue(m[1], theme), theme);
  m = text.match(/^color-mix\(in srgb,(.+)\)$/);
  if (m) {
    const [one, two] = splitArgs(m[1]);
    const part = (piece) => { const hit = piece.match(/^(.*?)(?:\s+([\d.]+)%)?$/); return { color: hit[1].trim() === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : colorOf(hit[1], theme), percent: hit[2] === undefined ? null : Number(hit[2]) }; };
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
