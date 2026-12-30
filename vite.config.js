import { defineConfig } from 'vite';
import { playIndex51 } from './tools/v51-play-index.mjs';
import { firstLoad51 } from './tools/v51-first-load.mjs';
import { v51AssetHash } from './tools/v51-asset-hash.mjs';
import { resolveBuildRevision } from './tools/postdeploy/build-revision.mjs';

function productionRevision() {
  let sha = 'unknown';
  return {
    name: 'v41-public-revision',
    apply: 'build',
    buildStart() { sha = resolveBuildRevision(); },
    // #1907: 배포 복구 스크립트를 싣는 문서(셸·첫 화면)에 자기 판 번호를 적는다. 열어 둔 화면이
    // build-revision.json 과 견줘 새 배포를 알아챈다. 같은 빌드가 만든 번호라 두 값은 언제나 같이 바뀐다.
    transformIndexHtml(html) {
      const tag = '<script src="/v41/deploy-recovery.js"></script>';
      return html.includes(tag) ? html.replace(tag, `<meta name="lt-build-revision" content="${sha}">${tag}`) : html;
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'v41/build-revision.json', source: JSON.stringify({ sha }) + '\n' });
    }
  };
}

// Keep the raw shell HTML for public-directory fixtures; production replaces it
// with the HTML emitted by the same build as home (one shared module graph).
function shellEntry() {
  let root;
  return {
    configResolved(config) { root = config.root.replaceAll('\\', '/'); },
    name: 'v41-shell-entry',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.path !== '/public/v41/index.html') return html;
        return html
          .replace(/<!-- modulepreload:start[\s\S]*?<!-- modulepreload:end -->/, '')
          .replace('src="shell.mjs"', 'src="/public/v41/shell.mjs"')
          .replace(/(<(?:link|script)\b[^>]*?\b(?:href|src)=")(?![a-z]+:|\/)([^"]+)"/g, '$1/v41/$2"');
      }
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const entry = bundle['public/v41/index.html'];
        if (!entry || entry.type !== 'asset') throw new Error('Missing built v41 shell HTML');
        this.emitFile({ type: 'asset', fileName: 'v41/index.html', source: entry.source });
        delete bundle[entry.fileName];
        // Record the actual chunk membership; source-graph overlap alone cannot
        // tell whether a shared module is transferred in two different chunks.
        const chunks = Object.values(bundle).filter(item => item.type === 'chunk')
          .map(item => ({
            file: item.fileName,
            imports: item.imports,
            modules: item.moduleIds.map(id => id.replaceAll('\\', '/'))
              .filter(id => id.startsWith(root + '/'))
              .map(id => id.slice(root.length + 1)).sort()
          }));
        this.emitFile({ type: 'asset', fileName: '.vite/v41-module-graph.json', source: JSON.stringify(chunks) });
      }
    }
  };
}

// #2840 러브트리 5·#3063 M0 러브트리 5.1 미리 보기: /v5/·/v51/ 안의 화면 주소(public/_redirects와 같은 목록)는 모두 각 판의 index.html 한 쪽이 그린다.
const V5_PAGES = new Set([
  '/v5', '/v5/', '/v5/door', '/v5/space', '/v5/tree', '/v5/new', '/v5/result', '/v5/room', '/v5/mix', '/v5/moments', '/v5/trees', '/v5/lovees',
  '/v51', '/v51/', '/v51/door', '/v51/space', '/v51/tree', '/v51/new', '/v51/result', '/v51/room', '/v51/mix', '/v51/moments', '/v51/trees', '/v51/lovees', '/v51/rank', '/v51/find', '/v51/play', '/v51/lovee', '/v51/story'
]);
const V5_PERSON = /^\/(?:v5|v51)\/p\/[A-Za-z0-9_-]{1,24}\/?$/;

function v5Pages(req, _res, next) {
  const [pathname, query] = String(req.url || '').split('?');
  if (V5_PAGES.has(pathname) || V5_PERSON.test(pathname)) {
    const dir = pathname === '/v51' || pathname.startsWith('/v51/') ? '/v51' : '/v5';
    req.url = dir + '/index.html' + (query ? '?' + query : '');
  }
  next();
}

function v41DirectoryIndex() {
  return {
    name: 'v41-directory-index',
    configureServer(server) {
      // SPA fallback이 루트 이동 문서를 /v41/에 주지 않도록 실제 셸 문서로 보낸다.
      server.middlewares.use((req, res, next) => {
        const [pathname, query] = String(req.url || '').split('?');
        if (pathname === '/v41/') req.url = '/v41/index.html' + (query ? '?' + query : '');
        next();
      });
      server.middlewares.use(v5Pages);
    },
    configurePreviewServer(server) {
      server.middlewares.use(v5Pages);
    }
  };
}

export default defineConfig({
  plugins: [shellEntry(), v41DirectoryIndex(), productionRevision(), firstLoad51(), playIndex51(), v51AssetHash()],
  build: {
    // All entry points share one module graph.
    manifest: true,
    rollupOptions: { input: { root: 'index.html', admin: 'admin.html', v41home: 'v41/home.html', v41shell: 'public/v41/index.html' } }
  },
  server: {
    // ChatGPT Work's internal preview hostname; keep host checks enabled.
    allowedHosts: ['terminal.local'],
    strictPort: true
  },
  preview: { allowedHosts: ['terminal.local'], strictPort: true }
});
