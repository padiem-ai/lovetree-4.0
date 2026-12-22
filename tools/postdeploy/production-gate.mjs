#!/usr/bin/env node
// Check Cloudflare completion, built revision, and changed published assets before browser checks.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve, sep } from 'node:path';

export const PRODUCTION = 'https://lovetree-4-0.pages.dev';
export const ASSETS = [
  'v41/deploy-recovery.js', 'v41/header-state.mjs', 'v41/shell/messages.mjs',
  'v41/community-api.mjs', 'v41/book-usability.mjs',
];
export const REVISION = 'v41/build-revision.json';
// #3078: Pages 가 설정으로만 읽고 주소로는 내주지 않는 파일 — 바뀐 파일로 견주면 늘 404 다.
// 이 파일들만 바뀌면 커밋 표시(v41/build-revision.json 의 sha)와 첫 화면 문서로 확인한다.
export const PAGES_CONFIG_FILES = ['_headers', '_redirects', '_routes.json'];
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// 브라우저 검사가 처음 여는 문서. 주소는 브라우저가 쓰는 그대로(꼬리 없이) 받아 본다.
export const FIRST_SCREEN_DOCUMENTS = [
  { name: 'v41/index.html', path: '/v41/' },
  { name: 'v41/home.html', path: '/v41/home.html' },
];
// 첫 화면이 이 커밋의 것으로 연속 몇 번 확인돼야 브라우저 검사를 시작하는가(간격은 intervalMs).
export const SETTLE_SAMPLES = 3;
const REQUEST_TIMEOUT_MS = 20_000;

// kind: 'mismatch'(아직 옛 화면·옛 배포) | 'missing'(새 화면인데 부르는 파일이 없다)
class GateWaiting extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
}

export function changedPublicPaths(base, head, { exec = execFileSync } = {}) {
  if (!/^[a-f0-9]{40}$/.test(base) || !/^[a-f0-9]{40}$/.test(head)) throw new Error('Full commit SHAs required');
  const output = exec('git', ['diff', '--diff-filter=ACMRT', '--name-only', base, head, '--', 'public/'], { encoding: 'utf8' });
  return [...new Set(output.split(/\r?\n/).filter(x => x.startsWith('public/') && !x.includes('..'))
    .map(x => x.slice('public/'.length)))].sort()
    // #3078: Pages 설정 파일은 주소로 받을 수 없다 — 바뀐 파일로 견주지 않는다.
    .filter(name => !PAGES_CONFIG_FILES.includes(name));
}

export function publishedPaths(changed, builtNames, fixed = ASSETS) {
  const included = changed.filter(x => builtNames.has(x) && x !== REVISION);
  // Built HTML is a fallback when no changed public file is directly published.
  const fallback = included.length ? [] : ['v41/index.html'];
  return [...new Set([...fixed, ...included, ...fallback, REVISION])];
}

export async function cloudflareCheck(fetcher, repo, sha, token) {
  const res = await fetcher(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=100`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub check-runs HTTP ${res.status}`);
  const runs = (await res.json()).check_runs || [];
  return runs.filter(run => run.name === 'Cloudflare Pages' && run.app?.slug === 'cloudflare-workers-and-pages')
    .sort((a, b) => (b.id || 0) - (a.id || 0))[0] || null;
}

// #1958: 운영이 이 실행의 커밋을 **이미 포함한** 뒤 커밋으로 넘어갔는지 본다(병합이 잇따르면 앞 실행이
// 자기 커밋을 영영 못 봐 헛실패했다). 같은 커밋이거나 뒤 커밋이면 true, 포함하지 않으면 false.
export function publishedIncludesSha({ sha, published, runGit = execFileSync } = {}) {
  if (!/^[a-f0-9]{40}$/.test(String(sha)) || !/^[a-f0-9]{40}$/.test(String(published))) return false;
  if (sha === published) return true;
  try {
    runGit('git', ['merge-base', '--is-ancestor', sha, published], { stdio: 'ignore' });
    return true;
  } catch (error) {
    // 1 = 뒤 커밋이 아니다(포함하지 않는다). 그 밖의 오류(얕은 복제 등)도 '모른다'로 보고 기다린다.
    return false;
  }
}

// 운영이 지금 내보이는 빌드 표시(build-revision.json)의 커밋.
export async function fetchPublishedRevision(fetcher, origin = PRODUCTION, now = Date.now()) {
  const url = new URL(`/${REVISION}`, origin);
  url.searchParams.set('lt-deploy-check', String(now));
  const res = await fetcher(url, { headers: { 'cache-control': 'no-cache' }, redirect: 'follow' });
  if (!res.ok) return null;
  try { return String(JSON.parse(Buffer.from(await res.arrayBuffer()).toString('utf8')).sha || ''); } catch { return null; }
}

export async function fetchSameSite(fetcher, url, { siteOrigin, name, maxRedirects = 5 } = {}) {
  let current = url;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await fetcher(current, { headers: { 'cache-control': 'no-cache' }, redirect: 'manual' });
    const status = Number(res.status);
    const location = status >= 300 && status < 400 ? res.headers?.get?.('location') : null;
    if (!location) return { res, url: current };
    let next;
    try { next = new URL(location, current); } catch { throw new Error(`${name}: invalid redirect location ${location}`); }
    if (next.origin !== siteOrigin) throw new Error(`${name}: redirect leaves site: ${next.origin}${next.pathname}`);
    current = next;
  }
  throw new Error(`${name}: too many redirects`);
}

// Cloudflare Pages는 폴더의 index.html을 폴더 주소로 넘긴다(/v5/index.html → /v5/).
export function publishedPath(name) {
  if (name.endsWith('/index.html')) return `/${name.slice(0, -'index.html'.length)}`;
  if (name.endsWith('.html')) return `/${name.slice(0, -5)}`;
  return `/${name}`;
}

export async function compareAssets(fetcher, root, origin = PRODUCTION, now = Date.now(), { changed = [], revision } = {}) {
  const dist = resolve(root, 'dist');
  const { stat } = await import('node:fs/promises');
  const candidates = [...new Set([...ASSETS, ...changed, 'v41/index.html', REVISION])];
  const builtNames = new Set();
  for (const name of candidates) {
    if (!/^[\w./-]+$/.test(name) || name.split('/').includes('..')) throw new Error('Invalid public path');
    try {
      if ((await stat(resolve(dist, name))).isFile()) builtNames.add(name);
    } catch {}
  }
  if (!builtNames.has(REVISION)) throw new Error('Missing built revision marker');
  const names = publishedPaths(changed, builtNames);
  for (const name of names) {
    if (!builtNames.has(name)) throw new Error(`Missing built asset: ${name}`);
    const expected = await readFile(resolve(dist, name));
    const url = new URL(`/${name}`, origin);
    url.searchParams.set('lt-deploy-check', String(now));
    const { res, url: finalUrl } = await fetchSameSite(fetcher, url, { siteOrigin: new URL(origin).origin, name });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const finalPath = new URL(res.url || finalUrl, origin).pathname;
    const expectedPath = publishedPath(name);
    if (finalPath !== expectedPath) throw new Error(`${name}: unexpected redirect to ${finalPath}`);
    const actual = Buffer.from(await res.arrayBuffer());
    if (sha256(actual) !== sha256(expected)) throw new Error(`${name}: published SHA-256 differs from commit (published=${actual.length}, expected=${expected.length})`);
    if (name === REVISION && revision) {
      const parsed = JSON.parse(actual.toString('utf8'));
      if (parsed.sha !== revision) throw new Error('Published revision does not match main commit');
    }
    console.log(`MATCH ${name} ${sha256(actual).slice(0, 12)}`);
  }
  return true;
}

// 첫 화면 문서의 진입 모듈 이름(커밋마다 달라지는 값). 사람이 읽을 안내 글에만 쓴다.
export function entryScript(html) {
  for (const [tag] of String(html).matchAll(/<script\b[^>]*>/gi)) {
    if (/\btype\s*=\s*"module"/i.test(tag)) return tag.match(/\bsrc\s*=\s*"([^"]+)"/i)?.[1] ?? null;
  }
  return null;
}

// 문서가 부르는 같은 출처 파일(스크립트·스타일·미리 받기·매니페스트)의 경로. 캐노니컬·아이콘·다른 출처는 뺀다.
export function firstScreenRefs(html, base) {
  const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1];
  const raw = new Set();
  for (const [tag] of String(html).matchAll(/<script\b[^>]*>/gi)) { const src = attr(tag, 'src'); if (src) raw.add(src); }
  for (const [tag] of String(html).matchAll(/<link\b[^>]*>/gi)) {
    if (!/\b(?:stylesheet|modulepreload|preload|prefetch|manifest)\b/i.test(attr(tag, 'rel') || '')) continue;
    const href = attr(tag, 'href');
    if (href) raw.add(href);
  }
  const origin = new URL(base).origin;
  const paths = new Set();
  for (const ref of raw) {
    let url;
    try { url = new URL(ref, base); } catch { continue; }
    if (url.origin === origin) paths.add(url.pathname + url.search);
  }
  return [...paths].sort();
}

async function getAsBrowser(fetcher, origin, path) {
  return fetcher(new URL(path, origin), {
    headers: { 'cache-control': 'no-cache', pragma: 'no-cache' },
    cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

// 표시 확인: 브라우저가 받는 주소(꼬리 없음)의 첫 화면 문서가 이 커밋의 빌드와 바이트까지 같은가.
// compareAssets 는 캐시를 피하려 꼬리를 붙여 한 번 보지만, 브라우저는 꼬리 없는 주소를 받는다(2026-12-02 사고).
export async function verifyFirstScreenHtml(fetcher, root, origin = PRODUCTION) {
  for (const doc of FIRST_SCREEN_DOCUMENTS) {
    const expected = await readFile(resolve(root, 'dist', doc.name));
    const res = await getAsBrowser(fetcher, origin, doc.path);
    if (!res.ok) throw new GateWaiting(`${doc.path}: HTTP ${res.status}`, 'mismatch');
    const actual = Buffer.from(await res.arrayBuffer());
    if (sha256(actual) !== sha256(expected)) {
      const got = entryScript(actual.toString('utf8')) ?? '없음';
      const want = entryScript(expected.toString('utf8')) ?? '없음';
      throw new GateWaiting(`${doc.path}: 운영이 아직 이 커밋의 화면이 아니다(받은 진입 파일 ${got}, 기대 ${want})`, 'mismatch');
    }
  }
}

// 첫 화면이 부르는 파일이 모두 200(스크립트·스타일은 종류도 맞음)인가. 없는 파일에 문서가 돌아오면 실패다.
export async function verifyFirstScreenFiles(fetcher, root, origin = PRODUCTION) {
  const refs = new Set();
  for (const doc of FIRST_SCREEN_DOCUMENTS) {
    const html = await readFile(resolve(root, 'dist', doc.name), 'utf8');
    for (const ref of firstScreenRefs(html, new URL(doc.path, origin))) refs.add(ref);
  }
  const results = await Promise.all([...refs].map(async ref => {
    try {
      const res = await getAsBrowser(fetcher, origin, ref);
      await Promise.resolve(res.arrayBuffer?.()).catch(() => {});
      if (res.status !== 200) return `${ref} HTTP ${res.status}`;
      const type = res.headers?.get?.('content-type') || '';
      const path = ref.split('?')[0];
      const want = /\.m?js$/i.test(path) ? /javascript|ecmascript/i : /\.css$/i.test(path) ? /text\/css/i : null;
      return want && !want.test(type) ? `${ref} 종류 ${type || '없음'}` : null;
    } catch (err) {
      return `${ref} ${err.name === 'TimeoutError' ? '시간 초과' : err.message}`;
    }
  }));
  const bad = results.filter(Boolean).sort();
  if (bad.length) throw new GateWaiting(`첫 화면이 부르는 파일 ${bad.length}/${refs.size}개를 받지 못했다: ${bad.slice(0, 5).join(' · ')}${bad.length > 5 ? ' …' : ''}`, 'missing');
  console.log(`FIRST SCREEN FILES OK: ${refs.size}`);
}

export async function waitForProduction({ fetcher = fetch, repo, sha, token, root = process.cwd(), base, changes, origin = PRODUCTION, deadlineMs = 20 * 60_000, intervalMs = 15_000, settleSamples = SETTLE_SAMPLES, now = () => Date.now(), pause = ms => new Promise(resolve => setTimeout(resolve, ms)), runGit = execFileSync }) {
  if (!/^[0-9a-f]{40}$/.test(sha) || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) throw new Error('repo, full SHA and GITHUB_TOKEN required');
  const previous = changes ? null : (base || execFileSync('git', ['rev-parse', `${sha}^`], { cwd: root, encoding: 'utf8' }).trim());
  const changed = changes ?? changedPublicPaths(previous, sha);
  console.log(`Changed public paths: ${changed.length}`);
  const deadline = now() + deadlineMs;
  // problem: 가장 최근에 막힌 이유(실패 글에 쓴다). last: 로그에 찍는 최근 상태(진행 글 포함).
  let problem = { kind: 'mismatch', message: 'Cloudflare Pages check not found' };
  let last = problem.message;
  let stable = 0;
  while (now() < deadline) {
    const check = await cloudflareCheck(fetcher, repo, sha, token);
    if (check?.status === 'completed' && check.conclusion !== 'success') {
      throw new Error(`Cloudflare Pages check concluded ${check.conclusion}`);
    }
    if (check?.status === 'completed' && check.conclusion === 'success') {
      // #1958: 운영이 이 커밋을 포함한 뒤 커밋으로 이미 넘어갔으면, 바이트 비교 대신 통과로 보고
      // 뒤 단계(운영 읽기 검사)를 이어서 하게 한다. 대기 시간·기준은 그대로다.
      try {
        const published = await fetchPublishedRevision(fetcher, origin, now());
        if (published && published !== sha && publishedIncludesSha({ sha, published, runGit })) {
          console.log(`PRODUCTION AHEAD: published ${published.slice(0, 7)} already includes ${sha.slice(0, 7)}`);
          return { ahead: true, revision: published };
        }
      } catch {}
      try {
        // 1) 캐시를 피한 주소로 게시 바이트·빌드 표시, 2) 브라우저가 받는 주소의 첫 화면 바이트.
        await compareAssets(fetcher, root, origin, now(), { changed, revision: sha });
        await verifyFirstScreenHtml(fetcher, root, origin);
        stable += 1;
        if (stable >= settleSamples) {
          // 3) 연속으로 이 커밋의 화면이 나간 뒤, 그 화면이 부르는 파일이 모두 받아지는지 한 번 본다.
          await verifyFirstScreenFiles(fetcher, root, origin);
          console.log(`PRODUCTION VERIFIED for ${sha}`);
          return;
        }
        last = `첫 화면이 이 커밋으로 연속 ${stable}/${settleSamples}회 확인됨`;
      } catch (err) {
        stable = 0;
        problem = { kind: err.kind || 'mismatch', message: String(err.message) };
        last = problem.message;
      }
    } else {
      stable = 0;
      problem = { kind: 'mismatch', message: `Cloudflare Pages check ${check?.status || 'missing'}` };
      last = problem.message;
    }
    console.log(`Waiting for production: ${last}`);
    await pause(Math.min(intervalMs, Math.max(1, deadline - now())));
  }
  const minutes = Number((deadlineMs / 60000).toFixed(1));
  const short = sha.slice(0, 7);
  if (problem.kind === 'missing') {
    throw new Error(`운영 첫 화면은 ${short} 커밋으로 바뀌었지만 그 화면이 부르는 파일을 받지 못한다(${minutes}분 기다림). 마지막 확인: ${problem.message}`);
  }
  if (stable > 0) {
    throw new Error(`운영이 ${short} 커밋으로 바뀐 것은 봤지만 연속 ${settleSamples}회 확인을 ${minutes}분 안에 채우지 못했다(${last}). 직전에 막힌 이유: ${problem.message}`);
  }
  throw new Error(`배포가 아직 바뀌지 않았다: 운영이 ${short} 커밋으로 바뀐 것을 ${minutes}분 안에 확인하지 못했다. 마지막 확인: ${problem.message}`);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/production-gate.mjs')) {
  const run = process.argv.includes('--verify-only')
    ? compareAssets(fetch, process.cwd(), PRODUCTION, Date.now(), { revision: process.env.GITHUB_SHA })
    : waitForProduction({ repo: process.env.GITHUB_REPOSITORY, sha: process.env.GITHUB_SHA, token: process.env.GITHUB_TOKEN });
  run.catch(err => {
    console.error(err.message);
    // 실행 요약 화면에 한 줄로 보이게 한다(콘솔 오류 목록으로 떨어지지 않는다).
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=운영 배포 확인::${String(err.message).replace(/[\r\n]+/g, ' ')}`);
    process.exitCode = 1;
  });
}
