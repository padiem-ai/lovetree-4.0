// 5.1만 빌드할 때 적용한다. 원본 주소는 직접 여는 시험과 이미 열린 문서가 계속 쓴다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slimFile, openSlimCache } from './v51-slim.mjs';

// 글꼴의 상대 주소와 화면 크기 조건은 그대로 둔다. 두 조건부 묶음 사이의 연속된 일반 스타일만 합친다.
// #3135 묶음에 넣는 스타일은 먼저 줄인다(주석과 빈칸만). 묶음의 이름은 줄인 내용의 해시다.
function packStyles(html, read, emit, slim) {
  const block = /(?:^<link rel="stylesheet" href="\/v51?\/[\w/-]+\.css">\r?\n){5,}/gm;
  return html.replace(block, (links) => {
    const parts = Array.from(links.matchAll(/href="([^"]+)"/g), ([, url]) => {
      const css = read(url);
      if (/@(?:charset|import|namespace)\b/i.test(css)) throw new Error(`따로 읽어야 하는 규칙: ${url}`);
      for (const [, ref] of css.matchAll(/url\(\s*['"]?([^'")\s]+)/gi)) {
        if (!/^(?:\/|data:|https?:)/i.test(ref)) throw new Error(`묶으면 상대 주소가 달라집니다: ${url}`);
      }
      return slim(url, css);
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

export function firstLoad51() {
  let dir, cache;
  return {
    name: 'v51-first-load',
    apply: 'build',
    configResolved(config) { dir = config.publicDir; cache = openSlimCache(config.cacheDir); },
    generateBundle() {
      const read = file => readFileSync(join(dir, file), 'utf8');
      const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source });
      // 줄이다 실패한 스타일은 원본 그대로 묶고 빌드 기록에 남긴다.
      const slim = (url, css) => {
        const { text, mode, reason } = slimFile(url, css, cache);
        if (mode === 'original') this.warn(`줄이지 못해 원본 그대로 냄: ${url} — ${reason}`);
        return text;
      };
      const html = packStyles(read('v51/index.html'), read, emit, slim);
      cache?.close();
      emit('v51/index.html', html);
    }
  };
}
