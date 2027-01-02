// #3135 러브트리 5.1: 빌드가 끝나면 5.1 이 부르는 js·css 를 내용으로 만든 해시 이름으로 한 벌 더 만들고,
// 문서의 importmap 과 링크를 해시 주소로 잇는다. 해시 주소만 오래 저장하고(max-age=31536000, immutable)
// 문서와 표시 없는 옛 주소는 지금처럼 매번 확인한다. 원본 파일은 그대로 두어 옛 주소도 계속 쓸 수 있다.
// 해시 사본은 주석과 빈칸만 뺀 글이다(tools/v51-slim.mjs). 해시는 줄인 내용으로 만들므로 이름 · 링크 · 모듈 주소 표가 맞는다.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { parse } from 'acorn';
import { slimFile, openSlimCache } from './v51-slim.mjs';

// 해시 이름의 앞자리. _headers 의 오래 저장 규칙은 이 표시로 시작하는 파일에만 붙는다.
export const HASH_PREFIX = '_';
const HASH_LENGTH = 8;
const JS_EXT = /\.m?js$/;
const ASSET_EXT = /\.(?:m?js|css)$/;

const hashOf = text => createHash('sha256').update(text).digest('hex').slice(0, HASH_LENGTH);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// url('/v51/a.js') 꼴의 주소를 dist 안 파일 경로로 바꾼다.
function toDisk(distDir, url) {
  const clean = url.split('?')[0].split('#')[0];
  return join(distDir, decodeURIComponent(clean).replace(/^\//, ''));
}

function outside(url) {
  return !ASSET_EXT.test(url.split('?')[0]) || url.startsWith('/fonts/');
}

// 모듈이 부르는 주소와, 글 안에 적힌 파일 주소를 모은다. importmap 이 미리 잇는 대상이므로
// static import 만이 아니라 import('/v51/' + 이름 + '.mjs') 같은 동적 주소까지 닿게 전체 /v51 을 넣는다.
function refsIn(code, fromUrl) {
  const found = new Set();
  const add = raw => {
    if (!raw || /^(?:data:|https?:|blob:)/.test(raw)) return;
    const at = raw.startsWith('/') ? raw : posix.resolve(posix.dirname(fromUrl), raw);
    if (at.startsWith('/') && !outside(at)) found.add(at.split('?')[0]);
  };
  for (const [, spec] of code.matchAll(/['"`]((?:\/|\.\.?\/)[A-Za-z0-9_@./-]+\.(?:m?js|css))['"`]/g)) add(spec);
  if (JS_EXT.test(fromUrl)) {
    try {
      for (const node of parse(code, { ecmaVersion: 'latest', sourceType: 'module' }).body) {
        if (node.source && typeof node.source.value === 'string') add(node.source.value);
      }
    } catch { /* 일반 스크립트는 글 안의 주소만 본다 */ }
  }
  return found;
}

function readImportMap(html) {
  const found = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (!found) return { tag: '', map: { imports: {} } };
  return { tag: found[0], map: JSON.parse(found[1]) };
}

// 문서와 /v51 전체에서 닿는 js·css 를 모은다.
function seeds(distDir, html) {
  const list = new Set();
  const add = url => {
    if (!url || outside(url)) return;
    const disk = toDisk(distDir, url);
    if (existsSync(disk)) list.add(url.split('?')[0].split('#')[0]);
  };
  for (const [, url] of html.matchAll(/['"](\/[A-Za-z0-9_@./-]+\.(?:m?js|css))['"]/g)) add(url);
  for (const url of Object.values(readImportMap(html).map.imports || {})) add(url);
  // 화면이 이름을 붙여 나중에 부르는 모듈과 언어 파일까지 미리 잇는다.
  for (const folder of ['v51', 'v5/limone/lang', 'v5/limone/games']) {
    const root = join(distDir, ...folder.split('/'));
    if (!existsSync(root)) continue;
    for (const file of walk(root)) {
      if (!ASSET_EXT.test(file)) continue;
      if (basename(file).startsWith(HASH_PREFIX)) continue;
      list.add('/' + file.slice(distDir.length).replaceAll('\\', '/').replace(/^\/+/, ''));
    }
  }
  return list;
}

// 5.1 의 문서와 따로 열리는 쪽. 그 쪽에서 닿는 파일만 모듈 주소 표에 적는다(문서의 표를 통째로 옮기지 않는다).
const PAGES = ['v51/vip/index.html', 'v51/vip/split/index.html', 'v51/vip/hit/index.html', 'v51/vip/onair/index.html', 'v51/vip/edit/index.html', 'v51/dance/index.html', 'v51/pal/index.html', 'v51/guess/index.html', 'v51/agent/index.html', 'v51/agent/tree/index.html', 'v51/docs/index.html'];
export function rewritePage(distDir, html, pageUrl, map) {
  const need = new Set(), queue = [];
  for (const [, raw] of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) {
    const at = resolveRef(raw, pageUrl);
    if (at && !outside(at)) queue.push(at);
  }
  while (queue.length) {
    const url = queue.shift();
    if (need.has(url) || !map.has(url)) continue;
    need.add(url);
    if (JS_EXT.test(url)) for (const next of refsIn(readFileSync(toDisk(distDir, url), 'utf8'), url)) queue.push(next);
  }
  const imports = Object.fromEntries([...need].filter(url => JS_EXT.test(url)).sort().map(url => [url, map.get(url)]));
  return html
    .replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")([^"]+)(")/g, (all, head, raw, tail) => { const to = map.get(resolveRef(raw, pageUrl) || ''); return to ? head + to + tail : all; })
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, () => `<script type="importmap">${JSON.stringify({ imports })}</script>`);
}

// dist 에 해시 이름의 사본을 만들고, 바뀐 문서를 돌려준다. 같은 dist 에 두 번 돌려도 안전하다.
// slim 은 빌드 기록이다: 줄인 수 · 크기, 이미 줄여진 파일, 줄이지 못해 원본 그대로 낸 파일과 그 까닭.
export function hashAssets(distDir, { cache } = {}) {
  const htmlPath = join(distDir, 'v51', 'index.html');
  const html = readFileSync(htmlPath, 'utf8');
  const slim = { count: 0, before: 0, after: 0, kept: [], original: [], cached: 0 };
  const slimmed = (url, text) => {
    const { text: out, mode, reason } = slimFile(url, text, cache);
    if (mode === 'slim') { slim.count++; slim.before += text.length; slim.after += out.length; }
    else if (mode === 'original') slim.original.push({ url, reason });
    else if (reason !== '대상 아님') slim.kept.push(url);
    return out;
  };

  // 1) 닿는 파일을 모두 모은다(닿은 파일이 부르는 파일도 따라간다).
  const queue = [...seeds(distDir, html)];
  const seen = new Set();

  while (queue.length) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    const disk = toDisk(distDir, url);
    if (!existsSync(disk)) continue;
    seen.add(url);
    if (basename(disk).startsWith(HASH_PREFIX)) continue;
    const code = readFileSync(disk, 'utf8');
    for (const next of refsIn(code, url)) if (!seen.has(next)) queue.push(next);
  }

  // 2) 스타일을 먼저 해시한다. @import 로 부르는 스타일이 바뀌면 부르는 쪽 내용도 바뀌므로 주소까지 바뀐다
  //    (importmap 은 css 에 통하지 않는다). 모듈 안의 스타일 주소도 이 해시를 가리키게 고친 뒤 모듈의 해시를 만든다.
  const map = new Map();
  const css = [...seen].filter(url => url.endsWith('.css')).sort();
  const state = new Map(), order = [];
  const visit = url => {
    if (state.get(url) === 'done') return;
    if (state.get(url) === 'open') throw new Error(`스타일이 서로를 불러 주소를 정할 수 없습니다: ${url}`);
    state.set(url, 'open');
    for (const next of cssRefs(readFileSync(toDisk(distDir, url), 'utf8'), url)) if (css.includes(next)) visit(next);
    state.set(url, 'done');
    order.push(url);
  };
  for (const url of css) visit(url);
  const written = new Map();
  for (const url of order) {
    const text = slimmed(url, rewriteCss(readFileSync(toDisk(distDir, url), 'utf8'), url, abs => map.get(abs)));
    const name = `${HASH_PREFIX}${hashOf(text)}.${basename(url)}`;
    const target = posix.join(posix.dirname(url), name);
    map.set(url, target);
    written.set(target, text);
  }
  const js = [...seen].filter(url => JS_EXT.test(url)).sort();
  for (const url of js) {
    let text = readFileSync(toDisk(distDir, url), 'utf8');
    for (const [from, to] of map) if (from.endsWith('.css') && text.includes(from)) text = replaceQuoted(text, from, to);
    text = slimmed(url, text);
    const name = `${HASH_PREFIX}${hashOf(text)}.${basename(url)}`;
    const target = posix.join(posix.dirname(url), name);
    map.set(url, target);
    written.set(target, text);
  }
  for (const [url, text] of written) writeFileSync(toDisk(distDir, url), text);
  if (cache) slim.cached = cache.hits;

  // 3) 문서의 링크와 모듈 주소 표를 해시 주소로 잇는다.
  //    다가가기와 따라 하기의 파일은 그 쪽에서만 부르므로 5.1 의 문서에는 적지 않는다(첫 화면이 받는 양이 늘지 않는다).
  let next = rewriteHtml(html, new Map([...map].filter(([url]) => !/^\/v51\/(?:dance|vip)\//.test(url))));
  // 이 배포의 판 번호. 열어 둔 화면이 새 배포를 알아내는 표가 된다.
  const rev = hashOf([...map].sort(([a], [b]) => a.localeCompare(b)).map(([a, b]) => a + '>' + b).join('\n'));
  next = next.replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta name="lt51-asset-rev" content="${rev}">`);
  writeFileSync(join(distDir, 'v51', 'asset-revision.json'), JSON.stringify({ rev }) + '\n');
  writeFileSync(htmlPath, next);
  for (const page of PAGES) {
    const path = join(distDir, page);
    if (existsSync(path)) writeFileSync(path, rewritePage(distDir, readFileSync(path, 'utf8'), '/' + page, map));
  }
  return { map, html: next, rev, slim };
}

function resolveRef(raw, fromUrl) {
  if (!raw || /^(?:data:|https?:|blob:|#)/i.test(raw)) return null;
  const at = raw.startsWith('/') ? raw : posix.resolve(posix.dirname(fromUrl), raw);
  return at.split('?')[0].split('#')[0];
}

// 스타일이 @import 와 url() 로 부르는 파일의 절대 주소.
export function cssRefs(text, fromUrl) {
  const found = [];
  for (const m of text.matchAll(/@import\s+(?:url\(\s*(['"]?)([^'")\s]+)\1\s*\)|(['"])([^'"]+)\3)/gi)) {
    const abs = resolveRef(m[2] || m[4], fromUrl);
    if (abs) found.push(abs);
  }
  for (const m of text.matchAll(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/gi)) {
    if (/^@import/i.test(text.slice(Math.max(0, m.index - 10), m.index))) continue;
    const abs = resolveRef(m[2], fromUrl);
    if (abs && ASSET_EXT.test(abs)) found.push(abs);
  }
  return found;
}

// @import 와 url() 의 대상이 해시 사본을 가진 파일이면 그 주소로 바꾼다. 그림처럼 해시하지 않는 대상은 그대로 둔다.
export function rewriteCss(text, fromUrl, lookup) {
  const swap = raw => {
    const abs = resolveRef(raw, fromUrl);
    return (abs && lookup(abs)) || null;
  };
  return text
    .replace(/@import\s+(?:url\(\s*(['"]?)([^'")\s]+)\1\s*\)|(['"])([^'"]+)\3)([^;]*);/gi, (all, q1, u1, q2, u2, media) => {
      const to = swap(u1 || u2);
      return to ? `@import url("${to}")${media};` : all;
    })
    .replace(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/gi, (all, q, raw) => {
      const to = swap(raw);
      return to ? `url("${to}")` : all;
    });
}

// 글 안의 파일 주소를 따옴표까지 본보고 바꾼다. 다른 주소의 앞부분과 겹치지 않게 한다.
export function replaceQuoted(text, from, to) {
  let out = text;
  for (const quote of ["'", '"', '`']) {
    const needle = quote + from + quote;
    if (out.includes(needle)) out = out.split(needle).join(quote + to + quote);
  }
  return out;
}

export function rewriteHtml(html, map) {
  const at = url => map.get(url.split('?')[0].split('#')[0]) || url;
  let out = html.replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")(\/[^"]+)(")/g, (all, head, url, tail) => head + at(url) + tail);

  // 모듈 주소 표: 원래 주소 → 해시 주소. import() 와 상대 주소로 부른 모듈 모두 여기를 거친다.
  const { tag, map: table } = readImportMap(out);
  const sorted = [...map].sort(([a], [b]) => a.localeCompare(b));
  if (tag) {
    const prior = { ...(table.imports || {}) };
    table.imports = table.imports || {};
    // 같은 문서가 /v51/p/이름 처럼 더 깊은 주소로도 나간다. 문서 기준 상대 주소로 적으면 그곳에서 파일을 찾지 못하니 늘 / 로 시작하게 적는다.
    for (const [from, to] of sorted) {
      if (!JS_EXT.test(from) || /^\/v5\/limone\/lang\//.test(from)) continue;
      // 문서가 이미 가리킨 곳(5.1 놀이판처럼 판마다 다르게 고른 것)을 먼저 따른다.
      const target = prior[from] || from;
      table.imports[from] = map.get(target.split('?')[0]) || target;
    }
    out = out.replace(tag, `<script type="importmap">${JSON.stringify(table)}</script>`);
  }

  // 언어 파일은 글을 쓰는 자리에서 이름을 붙여 부른다. 같은 자리의 표를 해시 주소로 바꾼다.
  const lang = [...map].filter(([from]) => /^\/v5\/limone\/lang\/[\w-]+\.js$/.test(from));
  if (lang.length) out = rewriteLang(out, lang);
  return out;
}

function rewriteLang(html, lang) {
  const needle = `'/v5/limone/lang/"+k+".js'`;
  if (!html.includes(needle)) throw new Error('5.1 언어 파일을 부르는 자리를 찾지 못했습니다.');
  const table = Object.fromEntries(lang.map(([from, to]) => [from.slice('/v5/limone/lang/'.length, -'.js'.length), to]));
  const line = `const LT51LANG=${JSON.stringify(table)};`;
  return html
    .replace(needle, `'"+LT51LANG[k]+"'`)
    .replace(/(<script>)(\(\(\)=>\{\s*\n?\s*const five=)/, (all, open, rest) => open + line + rest);
}

export function v51AssetHash() {
  let distDir = '', cacheDir, logger;
  return {
    name: 'v51-asset-hash',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      distDir = config.build.outDir; if (!/^([A-Za-z]:)?[\\/]/.test(distDir)) distDir = join(config.root, distDir);
      cacheDir = config.cacheDir;
      logger = config.logger;
    },
    closeBundle() {
      // 저장은 묶음(first-load)이 자기 몫을 닫은 뒤에 연다. 그래야 묶음의 결과도 같은 파일에 남는다.
      const cache = openSlimCache(cacheDir);
      const { slim } = hashAssets(distDir, { cache });
      cache?.close();
      // 빌드 기록: 줄인 정도와 원본 그대로 낸 파일. dist/.vite 에도 같은 내용을 남긴다.
      const { count, before, after, kept, original, cached } = slim;
      logger.info(`  5.1 줄이기: ${count}개 파일 ${before.toLocaleString('en-US')} → ${after.toLocaleString('en-US')} 바이트(저장 ${cached}개)`);
      if (kept.length) logger.info(`  이미 줄여진 그대로: ${kept.length}개`);
      for (const { url, reason } of original) logger.warn(`  줄이지 못해 원본 그대로 냄: ${url} — ${reason}`);
      try {
        mkdirSync(join(distDir, '.vite'), { recursive: true });
        writeFileSync(join(distDir, '.vite', 'v51-slim.json'), JSON.stringify({ count, before, after, kept, original, cached }) + '\n');
      } catch { /* 기록을 남기지 못해도 빌드는 끝난다 */ }
    }
  };
}
