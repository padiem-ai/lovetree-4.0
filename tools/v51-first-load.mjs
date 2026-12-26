// 5.1만 빌드할 때 적용한다. 원본 주소는 직접 여는 시험과 이미 열린 문서가 계속 쓴다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'acorn';

// 글꼴의 상대 주소와 화면 크기 조건은 그대로 둔다. 두 조건부 묶음 사이의 연속된 일반 스타일만 합친다.
function packStyles(html, read, emit) {
  const block = /(?:^<link rel="stylesheet" href="\/v51?\/[\w/-]+\.css">\r?\n){5,}/gm;
  return html.replace(block, (links) => {
    const parts = Array.from(links.matchAll(/href="([^"]+)"/g), ([, url]) => {
      const css = read(url);
      if (/@(?:charset|import|namespace)\b/i.test(css)) throw new Error(`따로 읽어야 하는 규칙: ${url}`);
      for (const [, ref] of css.matchAll(/url\(\s*['"]?([^'")\s]+)/gi)) {
        if (!/^(?:\/|data:|https?:)/i.test(ref)) throw new Error(`묶으면 상대 주소가 달라집니다: ${url}`);
      }
      return css;
    });
    const css = parts.join('\n\n');
    const hash = createHash('sha256').update(css).digest('hex').slice(0, 16);
    const file = `v51/first-${hash}.css`;
    emit(file, css);
    // 뒤따르는 일반 스크립트는 앞의 스타일이 끝난 뒤 실행된다. 배포 전환이나 되돌리기로 묶음이
    // 없으면 문서를 읽는 지금 이 자리에서 같은 순서로 원본을 읽는다. 주소는 위의 내부 경로로 한정한다.
    const backup = JSON.stringify(links).replaceAll('<', '\\u003c');
    // 404여도 빈 스타일 객체가 남는 브라우저가 있어 실제 규칙까지 확인한다.
    return `<link rel="stylesheet" href="/${file}">\n` +
      `<script>if (!document.currentScript.previousElementSibling.sheet?.cssRules.length) document.write(${backup})</script>\n`;
  });
}

// 가져올 차례만 앞당긴다. 등록과 실행은 원래 모듈과 그 안의 await가 맡는다.
const wide = '(min-width:761px) and (min-height:551px)';
const mapTag = /<script type="importmap">([\s\S]*?)<\/script>/;

function withHints(html, read) {
  const map = html.match(mapTag);
  if (!map) throw new Error('5.1 모듈 주소 표가 없습니다.');
  const { imports } = JSON.parse(map[1]);
  const initial = new Set(Array.from(html.matchAll(/<script type="module" src="([^"]+)"/g), m => m[1]));
  const modules = new Map(), sheets = new Map();
  const syntax = file => parse(read(file), { ecmaVersion: 'latest', sourceType: 'module' }).body;
  const local = file => {
    if (!/^\/(?:[\w-]+\/)*[\w.-]+\.(?:m?js|css)$/.test(file)) throw new Error(`첫 화면 파일 주소 확인: ${file}`);
    return file;
  };
  function visit(file, media = '') {
    if (modules.has(file)) return;
    modules.set(local(file), media);
    for (const node of syntax(file)) {
      if (!node.source) continue;
      const url = new URL(node.source.value, 'https://local.invalid' + file);
      if (url.origin !== 'https://local.invalid' || url.search || url.hash) continue;
      visit(imports[url.pathname] || url.pathname, media);
    }
  }
  for (const file of initial) visit(file);
  // 놀이판이 시작할 때 한꺼번에 읽는 등록표만 포함한다. 실제 놀이를 여는 동적 import는 따라가지 않는다.
  const games = syntax('/v5/limone/games/list.js').find(n => n.type === 'ExportDefaultDeclaration');
  for (const id of games.declaration.elements) visit(`/v5/limone/games/${id.value}/index.js`);
  visit('/v51/limone/views/pc/index.js', wide);

  // 첫 모듈이 차례로 기다리는 그림자 스타일. 원래 fetch와 같은 모드로 요청해야 다시 받지 않는다.
  for (const file of ['shape', 'mind', 'clean-shape', 'shelf', 'motion', 'land', 'land-play', 'land-tree', 'play', 'assets/limone84']) {
    sheets.set(`/v5/limone/${file}.css`, '');
  }
  for (const file of ['views51', 'index51', 'board51', 'calendar51', 'books51', 'lp51', 'daynotes51', 'statue51', 'wall51', 'astratree51',
    'arcade-land', 'arcade-play', 'arcade-scene', 'arcade51', 'gallery51', 'plays51', 'packs51', 'door', 'front51']) {
    sheets.set(`/v51/limone/${file}.css`, '');
  }
  for (const file of ['pc-shape', 'pc-motion', 'pc-mind', 'pc-clean', 'pc-shelf', 'pc51', 'pc-lpbig', 'pc-shelfroom', 'gallery-cell51', 'grown51']) {
    sheets.set(`/v51/limone/${file}.css`, wide);
  }
  const hints = [];
  const condition = media => media ? ` media="${media}"` : '';
  for (const [file, media] of modules) {
    if (!initial.has(file)) hints.push(`<link rel="modulepreload" href="${file}"${condition(media)}>`);
  }
  for (const [file, media] of sheets) {
    read(file);
    hints.push(`<link rel="preload" as="fetch" crossorigin href="${file}"${condition(media)}>`);
  }
  return html.replace(mapTag, tag => tag + '\n' + hints.join('\n'));
}

export function firstLoad51() {
  let dir;
  return {
    name: 'v51-first-load',
    apply: 'build',
    configResolved(config) { dir = config.publicDir; },
    generateBundle() {
      const read = file => readFileSync(join(dir, file), 'utf8');
      const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source });
      const html = packStyles(read('v51/index.html'), read, emit);
      emit('v51/index.html', withHints(html, read));
    }
  };
}
