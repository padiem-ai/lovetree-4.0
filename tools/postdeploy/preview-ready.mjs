// Functions가 직접 답하는 준비 확인 경로를 본다(#1254). 예전에는 저장 API를 거치는 계정 확인
// 경로를 봤는데, PR 미리보기에는 저장 API 주소가 설정돼 있지 않아 그 경로가 늘 503이었다.
// 그 때문에 배포가 다 떴는데도 준비 상태가 'cold'로 고정됐다. 저장소에 기대지 않는
// Functions 라우팅 응답(robots.txt)을 보면 미리보기에서도 준비 여부를 제대로 읽을 수 있다.
// 404를 성공으로 세지 않는다 — 라우팅이 아직 안 붙은 상태를 넘기면 진짜 고장을 가린다(2026-11-09 CTO 결정).
//
// #496(2026-11-13): 503도 **아직 안 뜬 것**으로 본다. 예전에는 "404가 아니면 준비됨"이라 배포 직후의
// 503을 준비 완료로 읽었고, 그 상태로 채점에 들어가 환경 문제와 제품 결함이 같은 빨강이 됐다.
// 시도 횟수·간격·기한은 바꾸지 않는다 — 주소만 저장 API가 아닌 쪽으로 바꾼다.
//
// 상태 셋으로 답한다(호출자가 요약에 나눠 적는다):
//   'ready'  — Functions가 응답한다(200·401·403 등). 채점해도 된다.
//   'cold'   — 기한 안에 404/503만 봤다(또는 계속 오류). **환경 준비 안 됨**이지 제품 결함이 아니다.
//   null     — 주소가 없어 확인할 것도 없다.
// 시간이 넘으면 검사를 막지 않고 지금처럼 진행한다. 호출자가 요약에 한 줄을 남긴다.
import { frameReloadUrl, RELOAD_SCREENS } from './frame-reload.mjs';

export const READY_TIMEOUT_MS = 60_000;
export const READY_INTERVAL_MS = 3000;
// Functions가 직접 답하는 정적·라우팅 응답 — 저장 API(/api/*)를 거치지 않는다.
export const READY_PATH = '/robots.txt';
// #1850: 주소와 Functions 응답만으로는 실제 화면이 올라왔는지 알 수 없다.
export const PAGE_READY_PATH = '/v41/';
export const PAGE_READY_TIMEOUT_MS = 600_000;
// #1882: 준비 통과 32.9초 뒤에도 재접속 404가 있었다. 같은 3초 간격으로 36초 동안 응답을 확인한다.
export const PREVIEW_STABLE_MS = 36_000;
const HOME_PATH = '/v41/home.html';
const REVISION_PATH = '/v41/build-revision.json';
const NOTICE_PATHS = ['/api/notices', '/api/notices/active?channel=banner'];
const RELOAD_PROBES = RELOAD_SCREENS.filter(screen => screen.key === 'home' || screen.key === 'book');
const HTML_ACCEPT = 'text/html';
const JSON_ACCEPT = 'application/json';

// '아직 안 뜬' 응답 — 이 코드가 오면 준비된 것이 아니라 더 기다린다.
// 404: Functions 라우트가 아직 안 붙었다(#337 실측). 502·503·504: 엣지/게이트웨이가 뒷단을 못 찾는다.
export const NOT_YET_STATUSES = Object.freeze([404, 502, 503, 504]);

export function isNotYetUp(status) {
  return NOT_YET_STATUSES.includes(status);
}

// 시계·잠자는 함수는 넣어 바꿀 수 있다(기본값은 실제 시계·실제 setTimeout). 검사가 실제 시간에
// 기대지 않고 기한 경계를 결정적으로 밟을 수 있게 하려는 주입 지점일 뿐, 기본 동작은 같다.
const realNow = () => Date.now();
const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForReady(previewUrl, { fetcher = (...args) => fetch(...args), timeoutMs = READY_TIMEOUT_MS, intervalMs = READY_INTERVAL_MS, log = () => {}, now = realNow, sleep = realSleep } = {}, { path, accept, label, inspect, probe, stableMs = 0 }) {
  if (!previewUrl) return null; // 주소가 없으면 확인할 것도 없다. 호출자가 그대로 진행한다.
  const startedAt = now();
  const deadline = startedAt + timeoutMs;
  let attempts = 0;
  let stableSince = null;
  const seen = new Set();
  while (true) {
    // 기한이 이미 지났으면 더 시도하지 않는다. 상한 신호 없는 시도를 한 번 더 하면
    // 기한을 넘겨 멈춘 요청이 그대로 남기 때문이다(#338 불안정 시험의 원인).
    const remaining = deadline - now();
    if (attempts > 0 && remaining <= 0) break;
    attempts += 1;
    try {
      // 한 번의 요청이 멈춰도 기한을 넘기지 않도록 남은 기한만큼 상한을 둔다.
      const signal = typeof AbortSignal?.timeout === 'function' && remaining > 0 ? AbortSignal.timeout(Math.max(remaining, 1)) : undefined;
      const request = (url, accept, redirect = 'manual') => fetcher(new URL(url, previewUrl).href, {
        cache: 'no-store', headers: { accept, 'cache-control': 'no-cache' }, redirect, signal
      });
      const final = stableMs === 0 || (stableSince !== null && now() - stableSince >= stableMs);
      let outcome;
      if (probe) {
        outcome = await probe(request, now(), final);
        for (const status of outcome.statuses) seen.add(status);
      } else {
        const res = await request(path, accept);
        seen.add(res.status);
        outcome = await inspect(res);
      }
      const { ready, detail } = outcome;
      if (ready) stableSince ??= now();
      else stableSince = null;
      if (ready && final && now() <= deadline) {
        log(`${label} 준비 확인: ${attempts}번째 시도(${now() - startedAt}ms 경과)에서 ${detail}`);
        return 'ready';
      }
      const status = ready && stableMs ? `응답 유지 ${now() - stableSince}ms/${stableMs}ms` : detail;
      log(`${label} 준비 대기: ${attempts}번째 시도(${now() - startedAt}ms 경과) ${status} — 아직 안 뜬 것으로 보고 더 기다린다`);
    } catch (error) {
      stableSince = null;
      log(`${label} 준비 확인 오류: ${attempts}번째 시도(${now() - startedAt}ms 경과) ${String(error.message || error).slice(0, 80)}`);
    }
    if (now() >= deadline) break;
    await sleep(Math.min(intervalMs, deadline - now()));
  }
  const saw = [...seen].sort().join('·') || '응답 없음';
  log(`${label} 준비 확인 실패: ${attempts}번 시도(${now() - startedAt}ms 경과), 본 응답: ${saw} — 배포 준비 안 됨(cold)`);
  return 'cold';
}

export async function functionsReady(previewUrl, options = {}) {
  return waitForReady(previewUrl, options, {
    path: READY_PATH, accept: 'text/plain', label: 'Functions',
    inspect: (res) => ({ ready: !isNotYetUp(res.status), detail: `응답 ${res.status}` })
  });
}

async function inspectPage(res) {
  const html = await res.text();
  const title = (html.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title\s*>/i)?.[1] || '').trim();
  return { ready: res.status === 200 && /^러브트리\s+4\.1(?:\s|$)/.test(title), title, html };
}

// HTTP 200이어도 배포가 없는 오류 페이지일 수 있다. 실제 4.1 제목까지 확인한다.
export async function pageReady(previewUrl, options = {}) {
  return waitForReady(previewUrl, { timeoutMs: PAGE_READY_TIMEOUT_MS, ...options }, {
    path: PAGE_READY_PATH, accept: HTML_ACCEPT, label: '미리보기 페이지',
    inspect: async (res) => {
      const { ready, title } = await inspectPage(res);
      return { ready, detail: `HTTP ${res.status} title=${JSON.stringify(title.slice(0, 120))}` };
    }
  });
}

// #2549: 체크 실행이 100건을 넘으면 첫 페이지만 봐서는 배포 체크를 놓칠 수 있다(재실행·빈 커밋이 쌓이는 커밋).
// 페이지를 끝까지 모아 고른다. fetchPage(page)는 {check_runs,total_count}를 돌려줘야 한다.
export async function collectCheckRuns(fetchPage, { perPage = 100, maxPages = 10 } = {}) {
  const runs = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const payload = await fetchPage(page);
    const rows = payload?.check_runs || [];
    runs.push(...rows);
    if (rows.length < perPage) break;
    if (typeof payload?.total_count === 'number' && runs.length >= payload.total_count) break;
  }
  return runs;
}

export function selectPreviewDeployment(checkRuns) {
  const [check] = checkRuns.filter(item => item.name === 'Cloudflare Pages' &&
    item.app?.slug === 'cloudflare-workers-and-pages').sort((a, b) => b.id - a.id);
  if (!check) return { reason: 'Cloudflare Pages 배포 체크가 아직 없음' };
  if (check.status !== 'completed') return { reason: 'Cloudflare Pages 배포 체크가 기한 안에 끝나지 않음' };
  if (check.conclusion !== 'success') return { terminal: true, reason: '배포 체크 결론: ' + check.conclusion };
  // 성공 체크의 고유 배포 호스트만 사용한다. 브랜치 별칭은 같은 주소에 다른 커밋을 가리킬 수 있다.
  const summary = [check.output?.summary, check.output?.text].filter(Boolean).join('\n');
  const url = summary.match(/https:\/\/[a-f0-9]{8}\.lovetree-4-0\.pages\.dev(?=[/\s"'<>)]|$)/i)?.[0];
  return url ? { url, completedAt: check.completed_at } :
    { reason: '배포 체크는 끝났지만 미리보기 고유 주소가 없음' };
}

async function inspectNotice(res) {
  const body = await res.json().catch(() => null);
  // 저장 연결이 없는 PR에서도 이 응답은 Pages의 실제 API 라우트까지 도달했음을 증명한다.
  return body !== null && ([200, 401, 403].includes(res.status) ||
    (res.status === 503 && body.error?.code === 'storage_unavailable'));
}

function startupAssets(html, page) {
  const origin = new URL(page).origin;
  return [...html.matchAll(/<(script|link)\b[^>]*>/gi)].flatMap(([tag, name]) => {
    const link = name.toLowerCase() === 'link';
    const rel = tag.match(/\brel=["'](stylesheet|modulepreload)["']/i)?.[1]?.toLowerCase();
    if (link && !rel) return [];
    const ref = tag.match(link ? /\bhref=["']([^"']+)["']/i : /\bsrc=["']([^"']+)["']/i)?.[1];
    if (!ref) return [];
    const url = new URL(ref, page);
    if (url.origin !== origin) return [];
    return [{ path: url.pathname + url.search, css: rel === 'stylesheet' }];
  });
}

function describeResponse(result) {
  const cache = /^[A-Z_-]{2,16}$/.test(result.cache || '') ? ' cache=' + result.cache : '';
  const age = /^\d{1,10}$/.test(result.age || '') ? ' age=' + result.age : '';
  const colo = result.ray?.match(/-([A-Z]{3})$/)?.[1];
  return result.path + ' HTTP ' + (result.status ?? '없음') + (result.detail ? ' ' + result.detail : '') +
    cache + age + (colo ? ' colo=' + colo : '');
}

// 필수 검사는 재접속 문서와 알림 라우트까지 같은 기한 안에 확인한다.
export async function deploymentReady(previewUrl, revision, options = {}) {
  return waitForReady(previewUrl, { timeoutMs: PAGE_READY_TIMEOUT_MS, ...options }, {
    label: '미리보기 배포', stableMs: PREVIEW_STABLE_MS,
    async probe(request, time, final) {
      const check = async (path, accept, inspect, redirect) => {
        const result = { path, ready: false };
        try {
          const res = await request(path, accept, redirect);
          result.status = res.status;
          result.cache = res.headers?.get('cf-cache-status');
          result.age = res.headers?.get('age');
          result.ray = res.headers?.get('cf-ray');
          Object.assign(result, await inspect(res));
        } catch {
          result.detail = '응답을 읽을 수 없음';
        }
        return result;
      };
      const pages = [
        PAGE_READY_PATH,
        ...RELOAD_PROBES.map(screen => frameReloadUrl(new URL(PAGE_READY_PATH, previewUrl), screen, time))
          .map(url => url.pathname + url.search)
      ];
      const results = await Promise.all([
        ...pages.map(path => check(path, HTML_ACCEPT, inspectPage)),
        check(HOME_PATH, HTML_ACCEPT, async res => {
          if (res.url && new URL(res.url).origin !== new URL(previewUrl).origin) return { ready: false };
          return inspectPage(res);
        }, 'follow'),
        check(REVISION_PATH, JSON_ACCEPT, async res => {
          const ready = res.status === 200 && (await res.json()).sha === revision;
          return { ready, detail: ready ? '' : '배포 커밋 불일치' };
        }),
        check(READY_PATH, 'text/plain', async res => {
          await res.body?.cancel();
          return { ready: res.status === 200 };
        }),
        ...NOTICE_PATHS.map(path => check(path, JSON_ACCEPT, async res => ({ ready: await inspectNotice(res) })))
      ]);
      let assetCount = 0;
      if (final && results.every(res => res.ready)) {
        const docs = [results[0], results[pages.length]];
        const assets = new Map(docs.flatMap(doc => startupAssets(doc.html, new URL(doc.path, previewUrl)))
          .map(asset => [asset.path, asset]));
        assetCount = assets.size;
        const entries = await Promise.all([...assets.values()].map(({ path, css }) => check(
          path, css ? 'text/css' : 'text/javascript, application/javascript', async res => {
            const type = res.headers?.get('content-type') || '';
            await res.body?.cancel();
            return { ready: res.status === 200 && (css ? /^text\/css\b/i : /javascript|ecmascript/i).test(type) };
          }
        )));
        results.push(...entries);
      }
      const bad = results.filter(result => !result.ready);
      return {
        ready: bad.length === 0,
        statuses: results.flatMap(result => result.status === undefined ? [] : [result.status]),
        detail: bad.length ? bad.map(describeResponse).join(' / ') :
          `문서·라우트 ${results.length - assetCount}개, 시작 자산 ${assetCount}개, 배포 커밋 일치`
      };
    }
  });
}
