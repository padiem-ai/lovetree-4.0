// #3135 5.1 내보내기 줄이기: 해시 이름의 사본을 만들 때 주석과 빈칸만 뺀다. 원본 파일은 읽기 좋은 대로 두고 옛 주소로
// 그대로 나간다. 이름 · 글자 · 정규식 · 차례는 바꾸지 않는다. 이 사이트는 파일끼리 전역 이름으로 서로를 부르므로
// 쓰이지 않는 것처럼 보이는 변수와 함수도 없애지 않는다.
//
// js: acorn 으로 읽으며 토큰을 받아 토큰 사이의 주석과 빈칸만 뺀다. 세미콜론 없이 줄 바꿈으로 끝내는 코드가 많아
//     줄 바꿈은 개수까지 그대로 둔다. 자동 세미콜론이 같아지고, 사본의 줄 번호가 원본과 같아 오류 줄을 원본에서 바로
//     찾는다. 토큰 안(문자열 · 템플릿 글자 · 정규식 · 숫자)은 원문을 그대로 베낀다.
// css: 글자 · url() · \(역빗금) 뒤를 제외한 곳의 주석과 빈칸을 뺀다. css 는 주석이 빈칸으로 세어지지 않으므로
//     붙으면 토큰이 달라지는 자리(0/*주석*/auto)에는 한 칸을 남긴다.
//
// 줄인 뒤에는 다시 읽어 위치 정보를 뺀 구조가 원본과 같은지 스스로 견준다(js 는 acorn, css 는 vite 가 싣는 postcss).
// 다르거나 읽지 못하면 오류를 던지고, 부르는 쪽은 그 파일을 원본 그대로 쓰고 빌드 기록에 이름을 남긴다.
// 저작권 · 라이선스 주석은 남기고, 이미 줄여진 라이브러리 파일은 건드리지 않는다.
//
// 오류 줄 찾기: js 사본은 줄 바꿈을 개수까지 두었으므로 줄 번호가 원본과 같다(끝의 빈 줄만 없다). 오류 기록의
//     "/v51/_2bcef75a.tree.js:412:31" 에서 이름의 _해시. 를 떼어 옛 주소 /v51/tree.js 의 412번 줄을 연다. 칸(31)은
//     들여쓰기와 주석을 뺀 만큼 왼쪽으로 옮겨 있으니 줄 안에서 찾는다. css 사본은 한 줄로 줄었으니 개발 도구가 보여
//     주는 규칙 이름으로 원본 css 에서 찾는다.
import { parse, tokTypes } from 'acorn';
import postcss from 'postcss';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// 줄임 저장의 열쇠에는 이 도구의 소스도 넣는다. 도구가 바뀌면 옛 결과를 다시 쓰지 않는다.
const TOOL_SOURCE = readFileSync(new URL(import.meta.url));

// 남겨야 하는 주석: 가져다 쓴 라이브러리의 저작권과 라이선스 글, 그리고 /*! · //! 로 시작하는 중요 주석.
const LEGAL = /@license|@preserve|copyright|©|\(c\)\s*\d|spdx|permission is hereby granted|licen[cs]|라이선스/i;
const keep = text => text.startsWith('!') || LEGAL.test(text);

// 이미 줄여진 라이브러리: 이름에 -min · .min 이 있거나, js 는 1,000자 넘는 줄이 파일의 절반 이상인 파일.
export function isPreMinified(name, text) {
  if (/(?:^|[-.])min\.(?:m?js|css)$/.test(name)) return true;
  if (!/\.[cm]?js$/.test(name)) return false;
  let long = 0;
  for (const line of text.split('\n')) if (line.length >= 1000) long += line.length;
  return long * 2 >= text.length;
}

// ---- js ----

const OPTIONS = { ecmaVersion: 'latest', allowHashBang: true };
const POSITION = new Set(['start', 'end', 'loc', 'range']);

// 위치 정보만 빼고 구조를 글자로 만든다. 글자의 원문(raw)도 함께 담기며, BigInt 값(123n)은 글자로 옮긴다.
export const astShape = node => JSON.stringify(node, (key, value) => {
  if (POSITION.has(key)) return undefined;
  return typeof value === 'bigint' ? value.toString() + 'n' : value;
});

// 위치 정보를 빼고 두 구조가 같은지 본다. 글자로 만들지 않고 트리를 직접 견준다.
export function sameAst(a, b) {
  const stack = [[a, b]];
  while (stack.length) {
    const [x, y] = stack.pop();
    if (typeof x === 'bigint' || typeof y === 'bigint') { if (x !== y) return false; continue; }
    if (x === y) continue;
    if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return false;
    if (Array.isArray(x)) {
      if (!Array.isArray(y) || x.length !== y.length) return false;
      for (let i = 0; i < x.length; i++) stack.push([x[i], y[i]]);
      continue;
    }
    if (Array.isArray(y)) return false;
    for (const k in x) { if (POSITION.has(k)) continue; if (!(k in y)) return false; stack.push([x[k], y[k]]); }
    for (const k in y) { if (POSITION.has(k)) continue; if (!(k in x)) return false; }
  }
  return true;
}

// 모듈로 먼저 읽고 안 되면 일반 스크립트로 읽는다. 토큰과 주석을 함께 받는다.
function read(code) {
  let last;
  for (const sourceType of ['module', 'script']) {
    const tokens = [], comments = [];
    try {
      const ast = parse(code, { ...OPTIONS, sourceType, onToken: tokens, onComment: (block, text, start, end) => comments.push({ block, text, start, end }) });
      return { sourceType, ast, tokens, comments };
    } catch (error) { last = error; }
  }
  throw new Error(`js 로 읽지 못했습니다: ${last.message}`);
}

const lineCount = (text, from, to) => {
  let n = 0;
  for (let i = from; i < to; i++) {
    const c = text.charCodeAt(i);
    if (c === 10 || c === 0x2028 || c === 0x2029) n++;
    else if (c === 13) { n++; if (text.charCodeAt(i + 1) === 10) i++; }
  }
  return n;
};

// 템플릿 글자는 ` · 글 · ${ · 식 · } · 글 · ` 로 쪼개져 있어 그 사이에는 칸을 두지 않는다.
const TEMPLATE = new Set([tokTypes.template, tokTypes.backQuote, tokTypes.dollarBraceL]);
// 두 토큰을 붙였을 때 다른 토큰이 되면 한 칸을 둔다. 말(식별자 · 예약어 · 숫자)끼리, 그리고 합쳐지는 기호끼리다.
const MERGE = new Set(['++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '??', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '=>', '?.', '..', '//', '/*', '<!']);
const wordChar = ch => ch !== undefined && (/[A-Za-z0-9_$]/.test(ch) || ch.charCodeAt(0) > 127);
function needSpace(code, prev, next) {
  if (TEMPLATE.has(prev.type) || TEMPLATE.has(next.type)) return false;
  const a = code[prev.end - 1], b = code[next.start];
  if (wordChar(a) && wordChar(b)) return true;
  // 1 .x 처럼 수 뒤의 점을 붙이면 점이 수의 일부가 된다.
  if (prev.type === tokTypes.num && b === '.') return true;
  return MERGE.has(a + b);
}

// from 부터 to 까지의 빈칸과 주석을 옮긴다. 줄 바꿈은 개수대로 남기고 주석은 남길 것만 원문으로 둔다.
// 두 토큰 사이에 줄 바꿈도 주석도 없는데 붙일 수 없는 조합이면 한 칸을 둔다.
function gap(code, from, to, prev, next, comments, cursor) {
  let pos = from;
  if (cursor.i >= comments.length || comments[cursor.i].end > to) {
    const n = lineCount(code, pos, to);
    if (n) return n === 1 ? '\n' : '\n'.repeat(n);
    return prev && next && needSpace(code, prev, next) ? ' ' : '';
  }
  let text = '';
  while (cursor.i < comments.length && comments[cursor.i].end <= to) {
    const c = comments[cursor.i++], a = lineCount(code, pos, c.start), b = keep(c.text) ? '\n'.repeat(a) + code.slice(c.start, c.end) : '\n'.repeat(a + lineCount(code, c.start, c.end));
    text += b;
    pos = c.end;
  }
  return text + '\n'.repeat(lineCount(code, pos, to));
}

// js 코드에서 주석과 빈칸만 뺀 글을 돌려준다. 구조가 달라지면 던진다(verify 가 거짓이면 견주지 않고 돌려준다).
export function slimJs(code, { verify = true } = {}) {
  const { sourceType, ast, tokens, comments } = read(code);
  // 첫 줄의 #! 는 주석이 아니라 그대로 둔다.
  const bang = code.startsWith('#!') ? code.slice(0, code.indexOf('\n') + 1) : '';
  if (bang && comments[0]) comments.shift();
  const parts = [];
  const cursor = { i: 0 };
  let prev = null, pos = bang.length, piece = bang;
  for (const t of tokens) {
    if (t.type === tokTypes.eof) break;
    const between = gap(code, pos, t.start, prev, t, comments, cursor);
    if (between) { parts.push(piece, between); piece = ''; }
    piece += code.slice(t.start, t.end);
    prev = t; pos = t.end;
  }
  // 끝에 남은 주석 가운데 남길 것만 둔다.
  while (cursor.i < comments.length) {
    const c = comments[cursor.i++];
    if (!keep(c.text)) continue;
    parts.push(piece + (c.block ? '' : '\n') + code.slice(c.start, c.end) + '\n');
    piece = '';
  }
  parts.push(piece);
  const result = parts.join('');
  // 스스로 견준다: 같은 모드로 다시 읽어 위치 정보를 뺀 구조가 원본과 다르면 쓰지 않는다.
  if (verify && result !== code) {
    let after;
    try { after = parse(result, { ...OPTIONS, sourceType }); }
    catch (error) { throw new Error(`줄인 뒤 읽지 못했습니다: ${error.message}`); }
    if (!sameAst(ast, after)) throw new Error('줄인 뒤 구조가 다릅니다');
  }
  return result;
}

// ---- css ----

const WS = /\s/;
const PUNCT = new Set('{}()[];:,!');
const isWord = ch => ch !== undefined && (/[A-Za-z0-9_%#.\-\\]/.test(ch) || ch.charCodeAt(0) > 127);

// css 를 빈칸(ws) · 주석(comment) · 글자(string) · 역빗금 글자(escape) · 기호 한 글자 · 말(word) 로 나눈다.
// 글자와 url(...) 안은 그대로 한 토막이다.
function cssTokens(css) {
  const out = [], n = css.length;
  let i = 0;
  const push = (kind, start, end) => out.push({ kind, text: css.slice(start, end) });
  while (i < n) {
    const start = i, ch = css[i];
    if (WS.test(ch)) { while (i < n && WS.test(css[i])) i++; push('ws', start, i); continue; }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2; push('comment', start, i); continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n && css[j] !== ch && css[j] !== '\n') { if (css[j] === '\\') j++; j++; }
      if (j < n && css[j] === ch) j++;
      i = j; push('string', start, i); continue;
    }
    if (ch === '\\') {
      // \41 b 처럼 역빗금 숫자 글자는 뒤의 공백 한 칸까지 한 글자다.
      let j = i + 1;
      if (/[0-9a-f]/i.test(css[j] || '')) {
        let k = 0;
        while (k < 6 && /[0-9a-f]/i.test(css[j] || '')) { j++; k++; }
        if (j < n && WS.test(css[j]) && !(css[j] === '\r' && css[j + 1] === '\n')) j++;
      } else if (j < n) j++;
      i = j; push('escape', start, i); continue;
    }
    if (PUNCT.has(ch)) { i++; push(ch, start, i); continue; }
    let end = i;
    while (end < n && !WS.test(css[end]) && !PUNCT.has(css[end]) && css[end] !== '"' && css[end] !== "'" && css[end] !== '\\' && !(css[end] === '/' && css[end + 1] === '*')) end++;
    // url( 로 시작하면 닫는 괄호까지(안의 글자 포함)가 한 토막이다. 글자는 따옴표째 그대로 두고 url( 와 ) 에
    // 닿은 빈칸만 뺀다. 따옴표 없는 값이 빈칸으로 끝나면 규격에 어긋나는 주소이므로 그 파일은 원본 그대로 쓰게 한다.
    if (css.slice(start, end) === 'url' && css[end] === '(') {
      let j = end + 1, inner;
      while (j < n && WS.test(css[j])) j++;
      if (css[j] === '"' || css[j] === "'") {
        const q = css[j], from = j;
        j++;
        while (j < n && css[j] !== q && css[j] !== '\n') { if (css[j] === '\\') j++; j++; }
        if (css[j] !== q) throw new Error('url() 안의 글자가 닫히지 않았습니다');
        j++;
        inner = css.slice(from, j);
      } else {
        const from = j;
        while (j < n && !WS.test(css[j]) && css[j] !== ')') j++;
        inner = css.slice(from, j);
      }
      while (j < n && WS.test(css[j])) j++;
      if (css[j] !== ')') throw new Error('url() 안에 빈칸이 있는 주소는 줄이지 않습니다');
      j++;
      out.push({ kind: 'word', text: `url(${inner})` });
      i = j;
      continue;
    }
    i = end; push('word', start, i);
  }
  return out;
}

// 견줄 때 쓰는 기준 모양. css 에서 주석은 토큰이 아니므로 말 두 개 사이(0/*주석*/auto)가 아니면 없는 것으로 본다.
// 없애도 뜻이 같은 자리의 빈칸도 없이 본다: 쉼표 · 세미콜론 · 괄호 · 중괄호 · ! 에 닿은 빈칸.
const TIGHT = '{}()[];,!';
function model(tokens) {
  let out = '', last = '';
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'comment') {
      const next = tokens[i + 1];
      if (isWord(last) && next && next.kind !== 'ws' && next.kind !== 'comment' && isWord(next.text[0])) out += ' ';
      continue;
    }
    if (t.kind === 'ws') { if (out && !out.endsWith(' ')) out += ' '; continue; }
    const tight = t.text.length === 1 && TIGHT.includes(t.text);
    if (tight) out = out.replace(/ $/, '');
    out += t.text;
    last = t.text[t.text.length - 1];
    if (tight) out += ' ';
  }
  return out.trim();
}

// css 규칙의 수 · 차례 · 값을 글자로 만든다. 주석과 빈칸 차이는 세지 않는다.
export function cssShape(css) {
  const root = postcss.parse(css, { from: undefined });
  const shape = text => model(cssTokens(text));
  const item = node => {
    if (node.type === 'comment') return null;
    const out = [node.type];
    if (node.type === 'rule') out.push(shape(node.selector));
    if (node.type === 'atrule') out.push(node.name, shape(node.params));
    if (node.type === 'decl') out.push(node.prop, shape(node.value), !!node.important);
    if (node.nodes) out.push(node.nodes.map(item).filter(Boolean));
    return out;
  };
  return JSON.stringify(root.nodes.map(item).filter(Boolean));
}

// css 에서 주석과 빈칸만 뺀 글을 돌려준다. 구조가 달라지면 던진다(verify 가 거짓이면 견주지 않고 돌려준다).
export function slimCss(css, { verify = true } = {}) {
  const tokens = cssTokens(css);
  // i 뒤의 첫 토막(빈칸 · 주석은 건너뛴다). 뒤에 토막이 없으면 -1.
  const solid = new Int32Array(tokens.length + 1).fill(-1);
  for (let i = tokens.length - 1; i >= 0; i--) solid[i] = tokens[i].kind === 'ws' || tokens[i].kind === 'comment' ? solid[i + 1] : i;
  const nextOf = i => (solid[i] < 0 ? undefined : tokens[solid[i]]);
  const out = [];
  let last = '';
  const put = piece => { out.push(piece); if (piece) last = piece[piece.length - 1]; };
  const space = () => { if (out.length && last !== ' ') put(' '); };
  // 문맥: 선언의 값(value)인지, 머리 부분(규칙 이름 · @규칙의 조건)인지. 괄호와 중괄호는 문맥을 접어 둔다.
  let value = false, started = false, atRule = false;
  const save = () => ({ value, started, atRule });
  const restore = s => ({ value, started, atRule } = s);
  const blocks = [], parens = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], kind = t.kind;
    if (kind === 'ws') {
      const next = nextOf(i);
      // 뒤에 토막이 없는 끝 빈칸은 두지 않는다. 끝의 남길 주석은 주석 가지에서 본다.
      if (!next) continue;
      if (!out.length) continue;
      const opening = value && !started;
      // 여는 중괄호 · 괄호 · 대괄호, 세미콜론 · 쉼표, 값의 ! 뒤, 그리고 닫는 기호와 여는 중괄호 앞에는 빈칸이 없어도 된다.
      // 빈 값의 사용자 속성(--x: ;)은 빈칸이 값이므로 콜론 뒤의 빈칸은 ; · } 앞에서는 없애지 않는다.
      if ('})],;{'.includes(next.text[0])) { if (opening && '};'.includes(next.text[0])) space(); continue; }
      if (next.text[0] === '!' && value) continue;
      if (opening) continue;
      if ('{;,([}!'.includes(last)) continue;
      space();
      continue;
    }
    if (kind === 'comment') {
      if (keep(t.text.slice(2, -2))) { space(); put(t.text); continue; }
      const next = nextOf(i);
      if (!next) continue;
      const word = isWord(last) && isWord(next.text[0]);
      // 규칙 이름에서 말 두 개가 주석으로 붙어 있으면 어느 쪽으로도 원본과 다르다. 그 파일은 원본 그대로 쓰게 한다.
      if (word && !value && !atRule && !parens.length && tokens[i - 1]?.kind !== 'ws' && tokens[i + 1]?.kind !== 'ws') throw new Error('규칙 이름 안의 주석을 없앨 수 없습니다');
      if (word || (isWord(last) && (next.text[0] === '(' || next.text[0] === '[') && (value || atRule))) space();
      continue;
    }
    if (kind === '(') { parens.push(save()); put(t.text); continue; }
    if (kind === ')') { if (parens.length) { restore(parens.pop()); started = true; } put(t.text); continue; }
    if (kind === '{') { blocks.push(save()); value = false; started = false; atRule = false; put(t.text); continue; }
    if (kind === '}') { if (blocks.length) restore(blocks.pop()); else { value = false; started = false; atRule = false; } put(t.text); continue; }
    if (!parens.length) {
      if (kind === ';') { value = false; started = false; atRule = false; }
      else if (kind === ':' && blocks.length && !value) { value = true; started = false; }
      else { started = true; if (!atRule && kind === 'word' && t.text[0] === '@') atRule = true; }
    }
    put(t.text);
  }
  const result = out.join('').trim();
  // 스스로 견준다: 다시 읽어 규칙의 수 · 차례 · 값이 원본과 다르면 쓰지 않는다.
  if (verify && result !== css) {
    let shape;
    try { shape = cssShape(result); }
    catch (error) { throw new Error(`줄인 뒤 읽지 못했습니다: ${error.message}`); }
    if (shape !== cssShape(css)) throw new Error('줄인 뒤 규칙이 다릅니다');
  }
  return result;
}

// 파일 하나를 줄인다. mode 는 'slim'(줄임) · 'kept'(대상이 아니거나 이미 줄여진 파일) · 'original'(실패하여 원본 그대로)다.
// cache 를 주면 원문과 도구 소스의 해시로 결과를 저장했다가 같은 원문에 다시 쓴다(실패 기록도 그대로 다시 나온다).
export function slimFile(url, text, cache) {
  const css = url.endsWith('.css');
  if (!css && !/\.[cm]?js$/.test(url)) return { text, mode: 'kept', reason: '대상 아님' };
  const name = url.slice(url.lastIndexOf('/') + 1);
  if (isPreMinified(name, text)) return { text, mode: 'kept', reason: '이미 줄여진 파일' };
  const key = createHash('sha256').update(TOOL_SOURCE).update(`\0${name}\0`).update(text).digest('hex');
  const hit = cache?.get(key);
  if (hit) return hit;
  let result;
  try { result = { text: css ? slimCss(text) : slimJs(text), mode: 'slim' }; }
  catch (error) { result = { text, mode: 'original', reason: error.message }; }
  cache?.set(key, result);
  return result;
}

// ---- 줄임 저장 ----

const CACHE_NAME = 'v51-slim-cache.json';
const CACHE_VERSION = 1;

// 빌드 폴더 밖(vite 의 cacheDir)에 두는 줄임 저장. 빌드마다 같은 원문을 다시 읽지 않게 한다. 못 읽으면 새로 만든다.
export function openSlimCache(dir) {
  if (!dir) return null;
  const file = join(dir, CACHE_NAME);
  let items = new Map(), dirty = false;
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (data.v === CACHE_VERSION) items = new Map(data.items);
  } catch { /* 저장이 없거나 못 읽으면 빈 것으로 시작한다 */ }
  return {
    hits: 0,
    get(key) { const hit = items.get(key); if (!hit) return null; this.hits++; return { text: hit[0], mode: hit[1], reason: hit[2] }; },
    set(key, result) { items.set(key, [result.text, result.mode, result.reason || '']); dirty = true; },
    // 쓰는 도중 끊겨도 절반짜리 파일이 남지 않게 다른 이름으로 쓴 뒤 바꾼다. 저장이 안 돼도 빌드는 계속한다.
    close() {
      if (!dirty) return;
      try {
        mkdirSync(dir, { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify({ v: CACHE_VERSION, items: [...items] }));
        renameSync(tmp, file);
      } catch { /* 다음 빌드에서 다시 줄인다 */ }
    }
  };
}
