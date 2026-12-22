#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PREVIEW_SKIP_DETAIL, isPreviewTarget } from './preview-target.mjs';
import { summarizeThumbnailFallback } from './thumbnail-fallback.mjs';
import { waitForCommunityCards } from './community-read.mjs';
import { REACTION_KINDS, REACTION_LABELS, reactionLabelOk } from './community-preview.mjs';
import { SESSION_PROBE_PATHS, judgeSessionProbe } from './session-probe.mjs';
import { TOOL_VERSION, USAGE, parseArgs } from './cli.mjs';
import { launch } from './browser-runtime.mjs';
import { checks, summarize, record, buildSummary } from './result-report.mjs';
import { wireConsole } from './console-wire.mjs';
import { openCommunity, readCommunity, readPreviewReactions } from './community-screen.mjs';
import { checkPageLoad, checkResponsive, checkFrameReloads } from './screen-layout-checks.mjs';
import { checkVisualTokens, checkScreenSettings, checkSignedInActions } from './screen-action-checks.mjs';
import { createAuthChecks } from './auth-checks.mjs';
import { checkYoutubeCaption } from './youtube-caption.mjs';
import { writeChecks } from './write-checks.mjs';

// #1254: 대상 주소가 *.pages.dev 미리보기 별칭이면 저장 API에 기대는 확인을 하지 않는다.
// 운영 주소에서는 아래 분기들이 전부 지금처럼 동작한다.
let previewTarget = false;

const OEMBED_KEYS = new Set(['title', 'authorName', 'thumbnailUrl', 'providerName', 'videoId', 'cached']);

async function sessionLoggedIn(page, timeout) {
  // 미리보기에는 저장 API가 없어 이 확인이 늘 503이다. 요청 자체를 하지 않고 비로그인으로 본다(#1254).
  if (previewTarget) return false;
  try {
    const res = await page.request.get(new URL('/api/workspace', page.url()).href, {
      timeout,
      headers: { accept: 'application/json' },
      maxRedirects: 0
    });
    if (res.status() === 200 || res.status() === 204) return true;
  } catch { /* fall through to DOM cue */ }
  const text = await page.locator('#account-entry').innerText().catch(() => '');
  if (/내 계정/.test(text)) return true;
  // 2026-11-07: 로그인 상태는 "내 계정" 글자 대신 첫 글자 동그라미로 표시된다.
  const avatar = page.locator('#account-avatar');
  if (await avatar.count().catch(() => 0)) {
    const visible = await avatar.isVisible().catch(() => false);
    const label = await avatar.getAttribute('aria-label').catch(() => '');
    if (visible && /^내 계정 메뉴, .+로 로그인됨$/.test(label || '')) return true;
  }
  return false;
}

async function probeLogin(page, timeout) {
  if (previewTarget) {
    record('session-probe', 'auth', 'skip', PREVIEW_SKIP_DETAIL);
    return {};
  }
  const paths = SESSION_PROBE_PATHS;
  const out = {};
  for (const p of paths) {
    try {
      const res = await page.request.get(new URL(p, page.url()).href, {
        timeout,
        headers: { accept: 'application/json' },
        maxRedirects: 0
      });
      out[p] = { status: res.status(), contentType: res.headers()['content-type'] || '' };
    } catch (error) {
      out[p] = { error: String(error && error.message ? error.message : error) };
    }
  }
  return out;
}

// A real browser must receive a readiness mark from the loaded book frame.
// A 308 redirect can preserve the HTML response while breaking shell/frame messages.
async function checkProductionViewReady(page, target, opts) {
  if (previewTarget || !/lovetree-4-0\.pages\.dev$/.test(target.hostname)) return;
  const url = new URL(target.href);
  url.hash = '#book';
  const result = { ready: false, frame: '', marks: 0 };
  try {
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout });
    await page.waitForFunction(() => {
      const marks = performance.getEntriesByName('lt41-view-ready');
      return marks.some(mark => mark.detail?.view === 'book');
    }, null, { timeout: Math.min(opts.timeout, 15000) });
    Object.assign(result, await page.evaluate(() => ({
      ready: true,
      marks: performance.getEntriesByName('lt41-view-ready').length,
      frame: ([document.getElementById('view'), document.getElementById('view-next')]
        .find(el => el && !el.hidden && el.getClientRects().length > 0)
        ?.contentWindow?.location?.pathname || '')
    })));
  } catch (error) {
    result.error = String(error?.message || error).slice(0, 200);
  }
  record('production-book-view-ready', 'stability', result.ready ? 'pass' : 'fail',
    result.ready ? '운영 책 화면의 lt41-view-ready 수신 확인' : '운영 책 화면의 lt41-view-ready 수신 실패', result);
  await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
}

async function checkCommunity(page, opts, browserConsole = null) {
  // 공유 목록·집계는 저장 API를 읽는다 — 미리보기에서는 시작도 하지 않는다(#1254).
  if (previewTarget) {
    record('community-cards', 'community', 'skip', PREVIEW_SKIP_DETAIL);
    record('browse-aggregates', 'community', 'skip', PREVIEW_SKIP_DETAIL);
    return null;
  }
  const { opened } = await openCommunity(page, opts);
  if (!opened) {
    record('community-open', 'community', 'fail', '#community-menu 로 둘러보기 대화상자를 열지 못함');
    return null;
  }
  // '불러오는 중' 안내가 사라지거나 카드가 나타날 때까지 기한 안에서 기다린다. 기한이 지나면 실패다.
  const waited = await waitForCommunityCards(page, { timeout: opts.timeout });
  const data = await readCommunity(page);
  if (!waited.settled) {
    record('community-cards', 'community', 'fail',
      `${opts.timeout}ms 안에 카드 목록이 준비되지 않음 — '불러오는 중' 안내가 남아 있음(카드 ${data.cards.length}개, feedback="${data.feedback}")`,
      { ...data, wait: waited });
    return data;
  }
  if (!data.cards.length) {
    const bad = /못했|실패|error/i.test(data.feedback);
    record('community-cards', 'community', bad ? 'fail' : 'warn',
      `카드 0개 — feedback="${data.feedback}"`, data);
    return data;
  }
  record('community-open', 'community', 'pass', `카드 ${data.cards.length}개(대기 ${waited.waitedMs}ms), feedback="${data.feedback}"`);

  // #657 이후 반응은 카드가 아니라 카드를 연 미리보기에 있다 — 카드 하나를 열어 7종을 세고 닫는다.
  const preview = await readPreviewReactions(page, opts);
  const previewKinds = preview.opened ? preview.state.kinds : [];
  const kindsOk = previewKinds.length === REACTION_KINDS.length
    && [...previewKinds].sort().join(',') === [...REACTION_KINDS].sort().join(',');
  record('reaction-buttons-7', 'community', kindsOk ? 'pass' : 'fail',
    !preview.opened
      ? `방문 화면의 댓글·반응 창을 열지 못해 반응 7종을 확인하지 못함 — ${preview.reason}`
      : kindsOk
        ? `카드를 연 방문 화면의 댓글·반응 창에서 반응 7종(${REACTION_KINDS.join('/')}) 노출(대기 ${preview.waitedMs}ms)`
        : `미리보기 반응이 7종이 아님 — ${previewKinds.length}종: ${previewKinds.join('/') || '없음'}${preview.timedOut ? `, ${opts.timeout}ms 안에 칩이 펼쳐지지 않음` : ''}`,
    { kinds: REACTION_KINDS, labels: REACTION_LABELS, chips: preview.opened ? preview.state.chips : [],
      // #3074: 실패했을 때 마지막 요청·상태 코드·주소·콘솔을 함께 남긴다(기다리는 시간을 늘리지 않는다).
      ...(preview.evidence ? { evidence: preview.evidence } : {}) });
  if (preview.evidence) {
    const last = (preview.evidence.resources || []).slice(-3).map((row) => `${row.status || '?'} ${row.name}`).join(' · ');
    const consoleLines = (browserConsole?.summarize?.(opts.target)?.data?.consoleErrors || []).slice(-3).join(' | ');
    console.log(`  [진단] 방문 화면 미열림 — 주소 ${preview.evidence.hash || '(없음)'} · 카드 ${preview.evidence.cards}장 · 둘러보기 열림 ${preview.evidence.panelOpen ? '예' : '아니오'}${preview.evidence.overlay ? ` · 배포 안내 "${preview.evidence.overlay}"` : ''}${last ? ` · 마지막 요청 ${last}` : ''}${preview.evidence.feedback ? ` · 안내 "${preview.evidence.feedback}"` : ''}${consoleLines ? ` · 콘솔 ${consoleLines}` : ''}`);
  }

  if (preview.opened) {
    record('community-preview-close', 'community', preview.closed ? 'pass' : 'fail',
      preview.closed
        ? `미리보기를 닫아 다음 검사에 영향이 없게 함(${preview.closeHow})`
        : '미리보기를 닫지 못함 — 다음 검사가 미리보기에 가려질 수 있음');
  }

  // 수 표기 규칙(#824 결정 7)은 그대로다 — 3 미만은 라벨만, 3 이상은 `라벨 N`.
  const badCounts = kindsOk ? preview.state.chips.filter((chip) => !reactionLabelOk(chip.label)) : null;
  record('reaction-counts', 'community', badCounts && !badCounts.length ? 'pass' : 'fail',
    badCounts === null
      ? '반응 7종을 확인하지 못해 수 표기를 확인할 수 없음'
      : badCounts.length
        ? `반응 수 표기가 규칙과 다른 칩 ${badCounts.length}개: ${badCounts.map((chip) => `${chip.kind}="${chip.label}"`).join(', ')}`
        : `미리보기 반응 칩 ${preview.state.chips.length}개의 수 표기 확인(3 미만은 라벨만, 3 이상은 숫자)`);

  const aggregatesPresent = data.cards.filter((c) => c.hasCommentCount || c.hasLastActivity).length;
  const previewHasAggregate = !!data.previewMeta;
  const apiAggregate = await page.evaluate(async () => {
    try {
      const res = await fetch('/api/community/shares?limit=12', { headers: { accept: 'application/json' }, credentials: 'same-origin' });
      if (!res.ok) return { status: res.status };
      const body = await res.json();
      const items = body.items || body.shares || [];
      return { status: res.status, items };
    } catch (error) {
      return { status: 0, error: String(error && error.message ? error.message : error) };
    }
  }).catch((error) => ({ status: 0, error: String(error.message || error) }));

  if (apiAggregate.status === 200 && Array.isArray(apiAggregate.items) && apiAggregate.items.length) {
    const badAggregate = apiAggregate.items.filter((item) => {
      const stats = item.stats || {};
      const reactions = stats.reactions;
      const hasKinds = reactions && typeof reactions === 'object' && typeof reactions.heart === 'number';
      return !hasKinds || typeof stats.comments !== 'number' || typeof stats.favorites !== 'number' || !item.lastActivityAt;
    });
    record('browse-aggregates', 'community', badAggregate.length ? 'fail' : 'pass',
      badAggregate.length
        ? `카드 집계(stats.reactions/comments/favorites/lastActivityAt)가 빠진 공유 ${badAggregate.length}개`
        : `서버 카드 집계 확인 — 공유 ${apiAggregate.items.length}개 모두 reactions 7종·comments·favorites·lastActivityAt 포함`,
      { sample: apiAggregate.items.slice(0, 3).map((item) => ({ shareId: item.shareId, stats: item.stats, lastActivityAt: item.lastActivityAt })) });
  } else if (aggregatesPresent || previewHasAggregate) {
    record('browse-aggregates', 'community', 'pass',
      `카드 집계 요소 ${aggregatesPresent}개 카드 / 미리보기 집계 ${previewHasAggregate ? `"${data.previewMeta}"` : '없음'}`);
  } else if (apiAggregate.status === 200) {
    record('browse-aggregates', 'community', 'warn', '공개 트리가 0개라 카드 집계를 확인할 대상이 없음', apiAggregate);
  } else {
    record('browse-aggregates', 'community', 'warn',
      `카드 집계 API 응답 ${apiAggregate.status} — DOM에도 댓글 수·최근 활동 요소가 없음`, apiAggregate);
  }
  return data;
}

async function checkYoutubeEndpoint(page, videoId) {
  // oEmbed 확인도 저장 API를 거친다 — 미리보기에서는 503을 실패로 세지 않고 확인 자체를 건너뛴다(#1254).
  if (previewTarget) {
    record('youtube-oembed', 'youtube', 'skip', PREVIEW_SKIP_DETAIL);
    return { loggedIn: false, result: { status: 0 } };
  }
  const result = await page.evaluate(async (id) => {
    const res = await fetch(`/api/youtube/oembed?v=${encodeURIComponent(id)}`, {
      headers: { accept: 'application/json' },
      credentials: 'same-origin'
    });
    let body = null;
    try { body = await res.json(); } catch { /* not json */ }
    return {
      status: res.status,
      contentType: res.headers.get('content-type') || '',
      cacheControl: res.headers.get('cache-control') || '',
      nosniff: res.headers.get('x-content-type-options') || '',
      body
    };
  }, videoId).catch((error) => ({ status: 0, error: String(error.message || error) }));

  if (result.status === 401) {
    record('youtube-oembed', 'youtube', 'skip', '로그인 세션이 없어 oEmbed 확인을 건너뜀(401). --login 후 다시 실행');
    return { loggedIn: false, result };
  }
  if (result.status !== 200) {
    record('youtube-oembed', 'youtube', 'fail',
      `/api/youtube/oembed?v=${videoId} 응답 ${result.status}${result.error ? ` (${result.error})` : ''}`);
    return { loggedIn: false, result };
  }
  const body = result.body || {};
  const hasBits = typeof body.title === 'string' && body.title.trim() && typeof body.authorName === 'string' && body.authorName.trim();
  const extraKeys = Object.keys(body).filter((k) => !OEMBED_KEYS.has(k));
  const cacheOk = /max-age=86400/.test(result.cacheControl);
  const privateOk = /private/.test(result.cacheControl);
  const noseOk = result.nosniff === 'nosniff';
  const thumbOk = !body.thumbnailUrl || /^https:\/\/(?:i\.)?ytimg\.com\//.test(String(body.thumbnailUrl));
  const ok = hasBits && thumbOk && extraKeys.length === 0;
  const notes = [
    `title="${body.title || ''}"`,
    `author="${body.authorName || ''}"`,
    `cache="${result.cacheControl}"`,
    cacheOk && privateOk ? '' : 'cache-control이 private,max-age=86400가 아님',
    noseOk ? '' : 'x-content-type-options: nosniff 없음',
    extraKeys.length ? `예상 밖 필드: ${extraKeys.join(',')}` : ''
  ].filter(Boolean);
  record('youtube-oembed', 'youtube', ok ? 'pass' : 'fail', notes.join(' / '), { status: result.status, body, cacheControl: result.cacheControl });
  return { loggedIn: true, result };
}

const { autoLogin, runAuthFlows, cleanupAuthFlows } = createAuthChecks(sessionLoggedIn);

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  if (!opts.target) {
    console.error('대상 주소가 필요합니다.\n');
    console.log(USAGE);
    return 1;
  }
  let target;
  try {
    target = new URL(opts.target);
  } catch {
    console.error(`주소 형식이 올바르지 않습니다: ${opts.target}`);
    return 1;
  }
  previewTarget = isPreviewTarget(target);
  if (previewTarget) record('storage-api', 'api', 'skip', PREVIEW_SKIP_DETAIL);

  await mkdir(opts.out, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  console.log(`lovetree-postdeploy ${TOOL_VERSION}`);
  console.log(`대상: ${target.href}`);
  console.log(`프로필: ${opts.profile}`);
  console.log(`모드: ${opts.autoLogin ? 'auto-login' : opts.login ? 'login' : opts.write ? 'read+write' : 'read-only'} / headless=${opts.headless}`);
  console.log('');

  if (opts.login && opts.headless) {
    console.error('수동 로그인은 창에서 비밀번호를 입력해야 합니다. --login --headed 로 실행하세요.');
    return 1;
  }

  if (opts.login && opts.autoLogin) {
    console.error('--login 과 --auto-login 은 함께 쓸 수 없습니다.');
    return 1;
  }

  let context = null;
  let close = async () => {};
  try {
    ({ context, close } = await launch(opts));
  } catch (error) {
    console.error(`브라우저를 시작하지 못했습니다: ${error.message}`);
    console.error('Chrome 설치 여부 또는 `npm install`(playwright-core) 여부를 확인하세요.');
    return 1;
  }

  try {
    const page = context.pages()[0] || (await context.newPage());
    const browserConsole = wireConsole(page);
    await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});

    const pageInfo = await checkPageLoad(page, target, opts);

    let probe = {};
    let oembed = { loggedIn: false };

    if (pageInfo.reachable === false) {
      record('checks-skipped', 'page', 'skip', '페이지 접속 실패로 나머지 검사를 건너뜀');
    } else {
      if (!opts.authFlows && !opts.frameReload && !opts.login && !opts.autoLogin) {
        browserConsole.setStage('책 화면 준비 확인');
        await checkProductionViewReady(page, target, opts);
      }
      if (opts.authFlows) {
        // --auth-flows: 로그인 흐름만 검사한다(각 경로는 빈 프로필 context에서 시작, 끝나면 검사용 트리 삭제).
        browserConsole.setStage('로그인 흐름 확인');
        let flows = { createdTrees: 0 };
        try {
          flows = await runAuthFlows(target, opts, stamp);
        } finally {
          await cleanupAuthFlows(target, opts, stamp);
        }
        console.log(`\n로그인 흐름 검사 완료 (검사용 트리 생성=${flows.createdTrees})`);
      } else if (opts.frameReload) {
        // --frame-reload: #477 검사만 한다. 로그아웃 상태 그대로라 계정·세션이 필요 없다.
        console.log('\n프레임 다시 뜨기 검사(로그아웃) ...');
        browserConsole.setStage('프레임 다시 뜨기 확인');
        await checkFrameReloads(page, target, opts, stamp);
      } else if (opts.autoLogin) {
        console.log('\n시험 계정으로 자동 로그인 시도 중...');
        browserConsole.setStage('자동 로그인');
        const logged = await autoLogin(page, opts, target, browserConsole);
        if (!logged) {
          record('auto-login', 'auth', 'warn', '시험 계정 자동 로그인이 실패해 비로그인 상태로 나머지 검사를 진행');
          await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
          await page.waitForSelector('#community-menu', { timeout: opts.timeout }).catch(() => {});
        }
        browserConsole.clear();
      } else if (opts.login) {
        console.log('\n로그인 창에서 직접 로그인한 뒤, 준비되면 터미널에서 Enter 를 누르세요.');
        browserConsole.setStage('수동 로그인');
        await new Promise((resolve) => {
          process.stdin.resume();
          process.stdin.once('data', () => resolve());
        });
        record('login', 'auth', 'pass', '수동 로그인 완료, 이 프로필을 다음 실행에서 재사용');
      }

      if (!opts.authFlows && !opts.frameReload) {
      browserConsole.setStage('계정 상태 확인');
      probe = await probeLogin(page, opts.timeout);
      // 로그아웃 프로필에서는 계정 확인 경로의 401이 기대값이다. 로그인 여부는 검사기 자체 확인(sessionLoggedIn)으로 정한다.
      const probeLoggedIn = await sessionLoggedIn(page, Math.min(opts.timeout, 10000)).catch(() => false);
      const verdict = judgeSessionProbe({ loggedIn: probeLoggedIn, probe });
      record('session-probe', 'auth', verdict.status, verdict.detail, { ...probe, loggedIn: probeLoggedIn });

      browserConsole.setStage('공개 목록과 반응 확인');
      await checkCommunity(page, opts, browserConsole);
      // #477: 다른 검사가 화면을 돌린 끝에 중복으로 돌지 않게, 아직 로그아웃일 때만 여기서 돈다.
      if (!oembed.loggedIn && !(await sessionLoggedIn(page, 2000).catch(() => false))) {
        browserConsole.setStage('프레임 다시 뜨기 확인');
        await checkFrameReloads(page, target, opts, stamp);
      } else {
        record('frame-reload', 'stability', 'skip', '로그인 세션에서는 프레임 다시 뜨기 검사를 건너뜀(--frame-reload 로 실행)');
      }
      for (const [width, height] of [[1440, 900], [390, 844], [360, 800]]) {
        browserConsole.setStage(`화면 크기 ${width}×${height} 확인`);
        await checkResponsive(page, width, height, opts.out, stamp);
        await page.screenshot({ path: path.join(opts.out, `${stamp}-community-${width}.png`) }).catch(() => {});
      }
      browserConsole.setStage('화면과 테마 확인');
      await checkVisualTokens(page, target, opts, stamp);
      browserConsole.setStage('화면 설정 확인');
      await checkScreenSettings(page, target, opts, stamp);
      browserConsole.setStage('로그인 전용 동작 확인');
      await checkSignedInActions(page, target, opts, stamp);

      await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
      browserConsole.setStage('영상 정보 확인');
      oembed = await checkYoutubeEndpoint(page, opts.youtube);
      if (oembed.loggedIn) {
        browserConsole.setStage('영상 자막 확인');
        await checkYoutubeCaption(page, opts.youtube);
      } else record('youtube-caption', 'youtube', 'skip', previewTarget ? PREVIEW_SKIP_DETAIL : '비로그인 상태라 YouTube 캡션 확인을 건너뜀');

      if (opts.write) {
        browserConsole.setStage('쓰기 확인');
        await writeChecks(page, opts);
      } else record('write', 'write', 'skip', '쓰기 검사는 기본 꺼짐(--write --share <id> 로 실행)');
      }
    }

    // 미리보기에서는 저장 API가 없어서 난 503 콘솔 줄만 제외한다(확인 자체는 skip으로 남는다).
    // 저장 API가 아닌 곳의 503은 여기서 걸러지지 않아 그대로 실패다(#1254).
    const consoleCheck = browserConsole.summarize(target.href);
    if (consoleCheck.storageSkipped) {
      record('console-storage-503', 'api', 'skip', PREVIEW_SKIP_DETAIL, { lines: consoleCheck.storageSkipped });
    }
    record('console-errors', 'console', consoleCheck.status, consoleCheck.detail, consoleCheck.data);
    // 썸네일 404 건수는 경고로 남기고, 그 순간 화면에 대체 그림이 보였는지 함께 기록한다.
    // 확인 줄(console-errors)은 그대로다 — 다른 404·페이지 오류는 지금처럼 실패다.
    if (consoleCheck.data.thumbnail404Count > 0) {
      const verdict = summarizeThumbnailFallback(consoleCheck.data.thumbnail404Count, await browserConsole.awaitThumbnailProbe());
      record('thumbnail-404', 'console', verdict.status, verdict.detail, verdict.data);
    }

    if (opts.strict) {
      for (const check of checks) {
        // 대체 그림까지 확인된 썸네일 404는 알려진 상태라 --strict에서도 경고로 둔다(그 밖의 경고는 그대로 실패).
        if (check.status === 'warn' && !(check.id === 'thumbnail-404' && check.data?.fallbackOk === true)) check.status = 'fail';
      }
    }

    const summary = buildSummary();
    const finishedAt = new Date().toISOString();
    const report = {
      meta: {
        tool: 'lovetree-postdeploy',
        version: TOOL_VERSION,
        target: target.href,
        mode: opts.autoLogin ? 'auto-login' : opts.login ? 'login' : opts.write ? 'read+write' : 'read-only',
        headless: opts.headless,
        viewports: ['1440x900', '390x844'],
        startedAt,
        finishedAt,
        durationMs: Date.now() - startMs
      },
      login: { probe, loggedIn: oembed.loggedIn },
      checks,
      console: consoleCheck.report,
      summary
    };
    const reportPath = path.join(opts.out, `report-${stamp}.json`);
    await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');

    console.log('\n요약');
    console.table(checks.map((c) => ({ check: `${c.area}/${c.id}`, status: c.status, detail: c.detail })));
    console.log(`\n${summarize(summary)}`);
    consoleCheck.printFailures();
    console.log(`리포트: ${reportPath}`);
    console.log(`스크린샷: ${opts.out}\\${stamp}-*.png`);

    return summary.fail > 0 ? 2 : 0;
  } finally {
    await close().catch(() => {});
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`오류: ${error && error.stack ? error.stack : error}`);
    process.exit(1);
  });
