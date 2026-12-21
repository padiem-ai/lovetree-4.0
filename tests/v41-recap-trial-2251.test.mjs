// #2251 4·5단계 C·D 시험판: '내 덕질 결산' 세로 영상(C)·그래픽 내보내기(D).
// 장면 자료 계산은 늘 돌고, 실제 화면(스위치·미리보기·2초 영상·PNG)은 LT_RECAP_2251_REQUIRE=1 일 때만 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RECAP_TRIAL_FLAG, RECAP_WIDTH, RECAP_HEIGHT, RECAP_SECONDS, RECAP_SCENE_COUNT, RECAP_SCENE_SECONDS,
  recapStats, recapScenes, recapMoments, recapTrialAvailable, recapDateLabel, recapWord, recapEmotionTone
} from '../public/v41/recap-data.mjs';
import { recapPalette, RECAP_FALLBACK_PALETTE, wrapCanvasLines } from '../public/v41/recap-canvas.mjs';
import { recapEntryAvailable, pickRecorderMime } from '../public/v41/recap-studio.mjs';
import { clickToolbarTreeChoice } from './helpers/tree-picker-pr3.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_RECAP_2251_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 결산 시험판 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 결산 시험판 시험을 건너뜀'; }

const YEAR = new Date().getFullYear();

// 시험 자료: 지난해 순간 1개 + 올해 순간 3개. 영상 주소·썸네일 주소를 일부러 넣어 두고, 계산 결과에 절대 섞이지 않는지 본다.
function fixtureTree() {
  return {
    id: 'tree-recap', subject: '별빛', title: '밤의 트리', coverMomentId: '', inbox: false,
    createdAt: `${YEAR - 1}-04-01T00:00:00.000Z`, updatedAt: `${YEAR}-11-20T00:00:00.000Z`,
    moments: [
      {
        id: 'm1', parentId: null, links: [], relation: '', title: '지난해 첫 무대', note: '지난해 한마디', emotion: '위로', date: `${YEAR - 1}-05-02`,
        keywords: ['가수:달빛', '노래:밤'],
        url: 'https://www.youtube.com/watch?v=AAAA1111111',
        mediaMetadata: { title: '남의 영상 제목', channel: '남의 채널', thumbnail: 'https://i.ytimg.com/vi/AAAA1111111/hqdefault.jpg' },
        createdAt: `${YEAR - 1}-05-02T00:00:00.000Z`
      },
      {
        id: 'm2', parentId: 'm1', links: [], relation: '', title: '두 번째 밤', note: '', emotion: '벅참', date: `${YEAR}-03-10`,
        keywords: ['가수:별빛', '가수:달빛'],
        url: 'https://youtu.be/BBBB2222222',
        createdAt: `${YEAR}-03-10T00:00:00.000Z`
      },
      {
        id: 'm3', parentId: 'm2', links: [], relation: '', title: '노래하는 밤', note: '이 한마디를 자막으로', emotion: '설렘', date: `${YEAR}-02-01`,
        keywords: ['가수:별빛'],
        url: 'https://example.com/photo-ignored.jpg',
        createdAt: `${YEAR}-02-01T00:00:00.000Z`
      },
      {
        id: 'm4', parentId: 'm3', links: [], relation: '', title: '', note: '제목 대신 한마디\n둘째 줄', emotion: '설렘', date: `${YEAR}-11-20`,
        keywords: ['가수:별빛', '가수:달빛'],
        createdAt: `${YEAR}-11-20T00:00:00.000Z`
      }
    ]
  };
}

test('#2251 결산 시험판: 규격·스위치 이름·장면 일곱', () => {
  assert.equal(RECAP_TRIAL_FLAG, 'recap-trial');
  assert.equal(RECAP_WIDTH, 1080);
  assert.equal(RECAP_HEIGHT, 1920);
  assert.ok(RECAP_SECONDS >= 15 && RECAP_SECONDS <= 30, '영상 길이는 15~30초');
  assert.equal(RECAP_SCENE_COUNT, 7);
  assert.equal(RECAP_SCENE_SECONDS, RECAP_SECONDS / 7);
  const tree = fixtureTree();
  const stats = recapStats(tree, { period: 'year', now: new Date(`${YEAR}-12-17T00:00:00Z`) });
  const scenes = recapScenes(stats, 'ko');
  assert.deepEqual(scenes.map((s) => s.id), ['title', 'count', 'artist', 'first', 'emotion', 'tree', 'ending']);
});

test('#2251 결산 장면 자료: 기간(올해/전체)에 따라 순간 수·최다 가수·첫 순간·감정이 달라진다', () => {
  const tree = fixtureTree();
  const now = new Date(`${YEAR}-12-17T00:00:00Z`);
  const year = recapStats(tree, { period: 'year', now });
  assert.equal(year.momentCount, 3, '올해 순간 3개');
  assert.equal(year.totalCount, 4);
  assert.equal(year.year, YEAR);
  assert.equal(year.yearLabel, String(YEAR));
  assert.deepEqual(year.topArtist, { name: '별빛', count: 3 }, '올해 최다 가수');
  assert.deepEqual(year.firstMoment, { title: '노래하는 밤', date: `${YEAR}-02-01` }, '올해 첫 순간 — 가장 이른 날짜');
  assert.deepEqual(year.topEmotion, { name: '설렘', count: 2, tone: 1 }, '올해 많이 느낀 감정과 감정 색 번호');
  assert.deepEqual(year.noteMoment, { title: '노래하는 밤', note: '이 한마디를 자막으로' });

  const all = recapStats(tree, { period: 'all', now });
  assert.equal(all.momentCount, 4, '전체 순간 4개');
  assert.equal(all.yearLabel, `${YEAR - 1}–${YEAR}`);
  assert.deepEqual(all.topArtist, { name: '달빛', count: 3 }, '전체 — 동률이면 먼저 담은 가수');
  assert.deepEqual(all.firstMoment, { title: '지난해 첫 무대', date: `${YEAR - 1}-05-02` });
  assert.deepEqual(all.topEmotion, { name: '설렘', count: 2, tone: 1 });
  assert.equal(all.noteMoment.date, undefined, '한마디 재료에는 날짜를 싣지 않는다');
  assert.equal(all.noteMoment.title, '지난해 첫 무대');
  assert.equal(all.noteMoment.note, '지난해 한마디');

  assert.equal(recapMoments(tree, { period: 'year', year: YEAR + 5 }).length, 0, '그 해 기록이 없으면 0개');
  const empty = recapStats({ id: 't', title: '빈 트리', moments: [] }, { period: 'all', now });
  assert.equal(empty.momentCount, 0);
  assert.equal(empty.topArtist, null);
  assert.equal(empty.firstMoment, null);
  assert.equal(empty.topEmotion, null);
  assert.equal(empty.noteMoment, null);
  assert.equal(recapEmotionTone('설렘'), 1);
  assert.equal(recapEmotionTone('그리움'), 2);
  assert.equal(recapEmotionTone('위로'), 3);
  assert.equal(recapEmotionTone('벅참'), 4);
  assert.equal(recapEmotionTone('고마움'), 5);
  assert.equal(recapEmotionTone('즐거움'), 6);
});

test('#2251 결산 장면: 남의 영상 주소·썸네일·사진 주소가 자료에 들어가지 않는다', () => {
  const tree = fixtureTree();
  const stats = recapStats(tree, { period: 'all', now: new Date(`${YEAR}-12-17T00:00:00Z`) });
  for (const lang of ['ko', 'en']) {
    const scenes = recapScenes(stats, lang);
    const payload = JSON.stringify({ stats, scenes });
    for (const forbidden of ['http://', 'https://', 'ytimg', 'youtube', 'youtu.be', 'example.com', 'AAAA1111', 'BBBB2222', 'photo-ignored', '썸네일', 'thumbnail', 'mediaMetadata']) {
      assert.ok(!payload.includes(forbidden), `${lang}: 장면 자료에 ${forbidden} 가 없다`);
    }
    for (const scene of scenes) {
      assert.deepEqual(Object.keys(scene).sort(), ['big', 'id', 'kicker', 'sub', 'tone', 'unit'], `${lang}: 장면 칸은 글자와 감정 색 번호뿐`);
    }
  }
  for (const key of Object.keys(stats)) {
    assert.ok(!/url|thumb|image|photo|src/i.test(key), `통계에 ${key} 같은 그림·주소 칸이 없다`);
  }
});

test('#2251 결산 장면 문구: 한국어·영어 두 벌, 날짜도 언어를 따른다', () => {
  const tree = fixtureTree();
  const now = new Date(`${YEAR}-12-17T00:00:00Z`);
  const stats = recapStats(tree, { period: 'year', now });
  const ko = recapScenes(stats, 'ko');
  const en = recapScenes(stats, 'en');
  assert.equal(ko[0].big, '밤의 트리의 러브트리');
  assert.equal(ko[0].sub, String(YEAR));
  assert.equal(ko[1].kicker, '담은 순간');
  assert.equal(ko[1].big, '3');
  assert.equal(ko[1].unit, '개의 순간');
  assert.equal(ko[2].kicker, '가장 많이 담은 가수');
  assert.equal(ko[2].big, '별빛');
  assert.equal(ko[3].kicker, '첫 순간');
  assert.equal(ko[3].big, '노래하는 밤');
  assert.equal(ko[3].sub, `${YEAR}년 2월 1일`);
  assert.equal(ko[4].big, '설렘');
  assert.equal(ko[4].tone, 1);
  assert.equal(ko[5].id, 'tree');
  assert.equal(ko[6].id, 'ending');

  assert.equal(en[0].big, "밤의 트리's Lovetree", '영어 문구도 같은 틀');
  assert.equal(en[1].kicker, 'Moments kept');
  assert.equal(en[1].unit, 'moments');
  assert.equal(en[2].kicker, 'Most-kept artist');
  assert.equal(en[3].kicker, 'First moment');
  assert.equal(en[3].sub, `Feb 1, ${YEAR}`);
  assert.equal(en[4].kicker, 'Most-felt emotion');
  assert.equal(en[6].sub, 'Made of the moments we kept');
  // 영어 문구의 이름표(kicker·unit·제목 틀)에는 한글이 없어야 한다(사용자 자료인 트리 이름·순간 제목·가수·감정은 예외).
  const HANGUL = /[\uAC00-\uD7A3]/;
  for (const scene of en) assert.ok(!HANGUL.test(scene.kicker), `영어 이름표에 한글 없음: ${scene.kicker}`);
  for (const word of ['countUnit', 'countUnitOne', 'artistNone', 'firstNone', 'emotionNone', 'coverKicker', 'treeKicker', 'endingKicker', 'endingNote', 'treeCaption']) {
    assert.ok(!HANGUL.test(recapWord('en', `recap.scene.${word}`)), `영어 사전 recap.scene.${word}`);
    assert.ok(HANGUL.test(recapWord('ko', `recap.scene.${word}`)), `한국어 사전 recap.scene.${word}`);
  }
  assert.equal(recapDateLabel(`${YEAR}-02-01`, 'ko'), `${YEAR}년 2월 1일`);
  assert.equal(recapDateLabel(`${YEAR}-02-01`, 'en'), `Feb 1, ${YEAR}`);
  assert.equal(recapDateLabel('', 'ko'), '');
});

test('#2251 결산 시험판 입구: 스위치가 켜지고 내 트리일 때만', () => {
  const tree = fixtureTree();
  const base = { source: 'server', owned: true, writable: true, tree, trial: true };
  assert.equal(recapTrialAvailable(base), true);
  assert.equal(recapTrialAvailable({ ...base, trial: 'yes' }), false, '스위치는 참일 때만 켜진다');
  assert.equal(recapTrialAvailable({ ...base, source: 'share' }), false, '공유 화면에는 없다');
  assert.equal(recapTrialAvailable({ ...base, source: 'example' }), false, '예시 화면에는 없다');
  assert.equal(recapTrialAvailable({ ...base, writable: false }), false, '읽기 전용에는 없다');
  assert.equal(recapTrialAvailable({ ...base, owned: false }), false, '남의 기록에는 없다');
  assert.equal(recapTrialAvailable({ ...base, tree: null }), false, '고른 트리가 없으면 없다');
  const winWith = { localStorage: { getItem: () => JSON.stringify([RECAP_TRIAL_FLAG]) } };
  const winWithout = { localStorage: { getItem: () => null } };
  assert.equal(recapEntryAvailable({ source: 'server', owned: true, writable: true, tree, win: winWith }), true);
  assert.equal(recapEntryAvailable({ source: 'server', owned: true, writable: true, tree, win: winWithout }), false);
  assert.equal(recapEntryAvailable({ source: 'share', owned: false, writable: false, tree, win: winWith }), false);
});

test('#2251 결산 영상 꼴·글자 줄바꿈·색: webm 기본, mp4는 브라우저가 받을 때만', () => {
  const fakeWin = (supported) => ({
    MediaRecorder: { isTypeSupported: (type) => supported.includes(type) }
  });
  assert.equal(pickRecorderMime(fakeWin(['video/webm;codecs=vp9', 'video/webm'])), 'video/webm;codecs=vp9');
  assert.equal(pickRecorderMime(fakeWin(['video/webm'])), 'video/webm');
  assert.equal(pickRecorderMime(fakeWin(['video/mp4', 'video/webm'])), 'video/mp4');
  assert.equal(pickRecorderMime(fakeWin([])), '');
  assert.equal(pickRecorderMime({}), '');

  const ctx = { measureText: (text) => ({ width: [...text].length * 10 }) };
  assert.deepEqual(wrapCanvasLines(ctx, 'aaaa bbbb cccc', 60), ['aaaa', 'bbbb', 'cccc']);
  assert.deepEqual(wrapCanvasLines(ctx, 'aaaaaaaaaa', 30), ['aaa', 'aaa', 'aaa', 'a']);
  assert.deepEqual(wrapCanvasLines(ctx, '', 100), ['']);

  assert.equal(recapPalette(null).groups.length, 6);
  assert.deepEqual(recapPalette(null).groups, [...RECAP_FALLBACK_PALETTE.groups]);
  assert.match(recapPalette(null).gold, /^#[0-9a-f]{6}$/i);
});

// ── 화면 시험(헤드리스 크롬): 스위치 꺼짐 = 입구 없음 · 미리보기 · 2초 영상 · PNG ──
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function serve(root) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

function workspaceOf(tree) {
  return {
    revision: 1, subject: 'trial-subject', writeSubjectBound: true,
    state: { version: 1, prefs: {}, trees: [tree] },
    savedAt: `${YEAR}-12-17T00:00:00.000Z`
  };
}

async function openWorkspacePage(browser, base, workspace, { width, height, trial }) {
  const ctx = await browser.newContext({ locale: 'ko-KR',
    viewport: { width, height }, reducedMotion: 'reduce',
    hasTouch: width <= 780, isMobile: width <= 780, acceptDownloads: true
  });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
  await ctx.route('**/api/workspace**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(workspace)
  }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base + '/v41/?account=1' + (trial ? '&try=' + RECAP_TRIAL_FLAG : ''), { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  return { ctx, page, errors };
}

test('#2251 결산 시험판 화면: 스위치 꺼짐이면 입구 없음 · 켜면 미리보기와 2초 영상 재생·그래픽 보기(내려받기 0)', { skip: !REQUIRE ? '전용 브라우저 검사에서 실행' : (skip || undefined), timeout: 360000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const tree = fixtureTree();
    const workspace = workspaceOf(tree);

    // ── 스위치 꺼짐(기본): 트리 메뉴에 결산 입구도, 시험판 표시도, 전역도 없다 ──
    {
      const { ctx, page } = await openWorkspacePage(browser, base, workspace, { width: 1280, height: 900, trial: false });
      try {
        await clickToolbarTreeChoice(page);
        await page.waitForSelector('#tree-popover:not([hidden])', { timeout: 10000 });
        const off = await page.evaluate(() => ({
          recap: document.querySelectorAll('[data-tree-action="recap-video"], [data-tree-action="recap-graphic"]').length,
          links: document.querySelectorAll('.recap-links').length,
          badges: document.querySelectorAll('#tree-popover .recap-trial-badge').length,
          csv: document.querySelectorAll('[data-tree-action="export-csv"]').length,
          runtime: typeof window.LT41_RECAP
        }));
        assert.equal(off.recap, 0, '스위치 꺼짐: 결산 영상·그래픽 입구 없음');
        assert.equal(off.links, 0);
        assert.equal(off.badges, 0);
        assert.equal(off.csv, 1, '기존 설계도 입구는 그대로 있다(메뉴가 그려진 것 확인)');
        assert.equal(off.runtime, 'undefined', '스위치 꺼짐: 런타임도 없다');
      } finally { await ctx.close(); }
    }

    // ── 남의 화면(로그아웃·예시): 스위치가 켜져 있어도 입구가 없다 ──
    {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
      try {
        const page = await ctx.newPage();
        await page.route('**/api/**', (route) => route.abort());
        await page.goto(base + '/v41/?try=' + RECAP_TRIAL_FLAG, { waitUntil: 'load', timeout: 60000 });
        await page.waitForFunction(() => !!window.LT41, null, { timeout: 20000 }).catch(() => {});
        await page.waitForTimeout(1200);
        const state = await page.evaluate(() => ({
          recap: document.querySelectorAll('[data-tree-action="recap-video"], [data-tree-action="recap-graphic"]').length,
          runtime: typeof window.LT41_RECAP
        }));
        assert.equal(state.recap, 0, '예시(남의) 화면에는 결산 입구가 없다');
        assert.equal(state.runtime, 'undefined');
      } finally { await ctx.close(); }
    }

    // ── 켬: 1280·390 화면 ──
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const { ctx, page, errors } = await openWorkspacePage(browser, base, workspace, { width, height, trial: true });
      try {
        let downloads = 0;
        page.on('download', () => { downloads += 1; });
        const audit = () => page.evaluate(() => {
          const panel = document.getElementById('recap-panel');
          const buttons = [...panel.querySelectorAll('button')]
            .filter((b) => /내려받|다운로드|저장|download|save/i.test((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '')))
            .map((b) => b.textContent || '');
          return {
            controls: panel.querySelectorAll('a[download], [download], a[href^="blob:"], a[href^="data:"]').length,
            anchors: panel.querySelectorAll('a').length,
            buttons
          };
        });
        assert.equal(await page.evaluate(() => window.LT41?.tree?.id), 'tree-recap', `${width}px: 시험 트리가 열려 있다`);
        await clickToolbarTreeChoice(page);
        await page.waitForSelector('#tree-popover:not([hidden])', { timeout: 10000 });
        const entries = await page.evaluate(() => ({
          video: document.querySelector('[data-tree-action="recap-video"]')?.textContent || '',
          graphic: document.querySelector('[data-tree-action="recap-graphic"]')?.textContent || '',
          badge: document.querySelector('#tree-popover .recap-trial-badge')?.textContent || ''
        }));
        assert.equal(entries.video, '결산 영상 미리보기', `${width}px: 결산 영상 입구 이름`);
        assert.equal(entries.graphic, '결산 그래픽 미리보기', `${width}px: 그래픽 입구 이름`);
        assert.equal(entries.badge, '시험판', `${width}px: 입구 옆 시험판 표시`);

        await page.locator('[data-tree-action="recap-video"]').click();
        await page.waitForSelector('#recap-panel[open]', { timeout: 10000 });
        const panel = await page.evaluate(() => {
          const dialog = document.getElementById('recap-panel');
          const canvas = dialog.querySelector('.recap-preview');
          const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          let lit = 0;
          for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && (data[i] + data[i + 1] + data[i + 2]) > 300) lit += 1;
          return {
            badge: dialog.querySelector('.recap-trial-badge')?.textContent || '',
            summary: dialog.querySelector('.recap-summary')?.textContent || '',
            scene: dialog.querySelector('.recap-scene-label')?.textContent || '',
            lit,
            canvas: [canvas.width, canvas.height]
          };
        });
        assert.equal(panel.badge, '시험판', `${width}px: 창 안 시험판 표시`);
        assert.equal(panel.summary, '이 기간에 담은 순간 3개', `${width}px: 기본 기간은 올해`);
        assert.match(panel.scene, /^장면 1\/7 · 러브트리 결산$/, `${width}px: 첫 장면 이름`);
        assert.ok(panel.lit > 200, `${width}px: 미리보기 캔버스가 실제로 그려졌다(밝은 점 ${panel.lit})`);
        assert.deepEqual(panel.canvas, [360, 640]);
        assert.deepEqual(await audit(), { controls: 0, anchors: 0, buttons: [] }, `${width}px: 시험판에 내려받기 요소 0`);

        if (process.env.LT_RECAP_QA_DIR) {
          const fs = await import('node:fs');
          fs.mkdirSync(process.env.LT_RECAP_QA_DIR, { recursive: true });
          await page.screenshot({ path: path.join(process.env.LT_RECAP_QA_DIR, `recap-view-panel-${width}.png`) });
        }

        if (width === 1280) {
          // 기간: 올해 → 전체
          await page.locator('[data-recap-period="all"]').click();
          await page.waitForFunction(() => /4개/.test(document.querySelector('#recap-panel .recap-summary')?.textContent || ''), null, { timeout: 5000 });
          assert.match(await page.locator('#recap-panel .recap-summary').textContent(), /전체|4개/);
          await page.locator('[data-recap-period="year"]').click();
          await page.waitForFunction(() => /3개/.test(document.querySelector('#recap-panel .recap-summary')?.textContent || ''), null, { timeout: 5000 });

          // 언어: 한국어 → English → 한국어
          await page.locator('[data-recap-lang="en"]').click();
          const enScenes = await page.evaluate(() => window.LT41_RECAP.scenes().map((s) => [s.id, s.kicker, s.sub]));
          assert.equal(enScenes[1][1], 'Moments kept');
          assert.equal(enScenes[4][1], 'Most-felt emotion');
          assert.equal(enScenes[3][2], `Feb 1, ${YEAR}`);
          assert.match(await page.locator('#recap-panel .recap-scene-label').textContent(), /^장면 1\/7 · Lovetree recap$/);
          // 미리보기 장면 넘기기(영어): 둘째 장면 = 담은 순간
          await page.locator('#recap-panel .recap-scene-nav button').last().click();
          assert.match(await page.locator('#recap-panel .recap-scene-label').textContent(), /^장면 2\/7 · Moments kept$/);
          await page.locator('[data-recap-lang="ko"]').click();
          assert.match(await page.locator('#recap-panel .recap-scene-label').textContent(), /^장면 2\/7 · 담은 순간$/);
          await page.locator('#recap-panel .recap-scene-nav button').first().click();
          assert.match(await page.locator('#recap-panel .recap-scene-label').textContent(), /^장면 1\/7 · 러브트리 결산$/);

          // 남의 영상·썸네일·사진을 그리지 않는다: drawImage 호출을 세어 0을 확인한다.
          await page.evaluate(() => {
            window.__recapDrawImage = 0;
            const original = CanvasRenderingContext2D.prototype.drawImage;
            CanvasRenderingContext2D.prototype.drawImage = function patchedDrawImage(...args) {
              window.__recapDrawImage += 1;
              return original.apply(this, args);
            };
          });

          // 2초 영상 미리보기: 실제 단추를 눌러 만들고, 내려받기가 아니라 화면 video로 재생된다.
          await page.evaluate(() => {
            const api = window.LT41_RECAP;
            const original = api.record.bind(api);
            api.record = (options = {}) => original({ ...options, seconds: 2 });
          });
          await page.locator('#recap-panel [data-recap-action="make-video"]').click();
          await page.waitForSelector('#recap-panel video.recap-video-preview', { timeout: 30000 });
          await page.waitForFunction(() => {
            const v = document.querySelector('#recap-panel video.recap-video-preview');
            return !!v && v.readyState >= 1 && v.videoWidth > 0;
          }, null, { timeout: 15000 });
          const playback = await page.evaluate(async () => {
            const v = document.querySelector('#recap-panel video.recap-video-preview');
            v.muted = true;
            await v.play();
            await new Promise((resolve) => setTimeout(resolve, 400));
            const info = {
              controls: v.controls, muted: v.muted, loop: v.loop, playsInline: v.playsInline,
              controlsList: v.getAttribute('controlslist') || '', disablePictureInPicture: v.disablePictureInPicture,
              videoWidth: v.videoWidth, videoHeight: v.videoHeight, currentTime: v.currentTime, paused: v.paused,
              src: v.currentSrc || v.src, draw: window.__recapDrawImage
            };
            v.pause();
            const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
            v.dispatchEvent(ev);
            info.contextMenuBlocked = ev.defaultPrevented;
            return info;
          });
          assert.equal(playback.controls, true, '영상 미리보기에 재생 조절줄이 있다');
          assert.equal(playback.muted, true, '소리 없음');
          assert.equal(playback.loop, true, '화면에서 다시 돌려 본다');
          assert.equal(playback.playsInline, true, '휴대폰에서도 창 안에서 재생');
          assert.match(playback.controlsList, /nodownload/, '브라우저 재생 조절줄의 내려받기 단추 끔');
          assert.equal(playback.disablePictureInPicture, true, '화면 밖 창 띄우기 끔');
          assert.ok(playback.videoWidth > 0 && playback.videoHeight > 0, `영상 재생 크기 > 0 (${playback.videoWidth}×${playback.videoHeight})`);
          assert.ok(playback.currentTime > 0, `실제로 재생된다 (currentTime=${playback.currentTime})`);
          assert.equal(playback.paused, false, '재생 중이다');
          assert.match(playback.src, /^blob:/, '화면 재생용 주소만 쓴다');
          assert.equal(playback.contextMenuBlocked, true, '영상 오른쪽 단추 저장 메뉴 막음');
          assert.equal(playback.draw, 0, '영상 그리기에 drawImage(외부 그림) 호출 0');
          await page.waitForFunction(() => /영상 미리보기를 만들었어요/.test(document.querySelector('#recap-panel .recap-status')?.textContent || ''), null, { timeout: 5000 });
          assert.deepEqual(await audit(), { controls: 0, anchors: 0, buttons: [] }, '영상 미리보기 화면에 내려받기 요소 0');

          if (process.env.LT_RECAP_QA_DIR) {
            await page.locator('#recap-panel video.recap-video-preview').scrollIntoViewIfNeeded();
            await page.screenshot({ path: path.join(process.env.LT_RECAP_QA_DIR, `recap-view-video-${width}.png`) });
          }

          // 그래픽 탭: PNG 파일을 만들지 않고 캔버스에 바로 보여 준다.
          await page.locator('[data-recap-mode="graphic"]').click();
          await page.waitForSelector('#recap-panel [data-recap-graphic="tree"]', { timeout: 5000 });
          for (const kind of ['tree', 'title', 'note', 'ending']) {
            await page.locator(`#recap-panel [data-recap-graphic="${kind}"]`).click();
            await page.waitForFunction((expected) => window.LT41_RECAP.state().previewGraphic?.kind === expected
              && !!document.querySelector('#recap-panel canvas.recap-graphic-preview'), kind, { timeout: 5000 });
            const painted = await page.evaluate(() => {
              const canvas = document.querySelector('#recap-panel canvas.recap-graphic-preview');
              const ctx = canvas.getContext('2d');
              const all = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
              let lit = 0;
              for (let i = 3; i < all.length; i += 4) if (all[i] > 0) lit += 1;
              return { lit, corner: ctx.getImageData(2, 2, 1, 1).data[3], width: canvas.width, height: canvas.height };
            });
            assert.ok(painted.lit > 500, `그래픽 미리보기 ${kind}: 그려진 픽셀 > 0 (${painted.lit})`);
            assert.deepEqual([painted.width, painted.height], [360, 640]);
          }
          assert.equal(await page.evaluate(() => window.__recapDrawImage), 0, '그래픽 그리기에도 drawImage 호출 0');

          // 기본 트리 그래픽(불투명): 모서리까지 바탕이 칠해진다.
          await page.locator('#recap-panel [data-recap-graphic="tree"]').click();
          const measure = () => page.evaluate(() => {
            const canvas = document.querySelector('#recap-panel canvas.recap-graphic-preview');
            const ctx = canvas.getContext('2d');
            const all = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            let lit = 0;
            for (let i = 3; i < all.length; i += 4) if (all[i] > 0) lit += 1;
            return { corner: ctx.getImageData(2, 2, 1, 1).data[3], lit };
          });
          const opaque = await measure();
          assert.equal(opaque.corner, 255, '불투명 그래픽: 모서리까지 바탕이 칠해짐');
          assert.ok(opaque.lit > 360 * 640 * 0.8, '불투명 그래픽: 바탕 대부분이 칠해짐');

          // 투명 배경을 켜면 같은 캔버스가 모서리 투명(알파 0)으로 다시 그려진다.
          await page.locator('#recap-panel .recap-check input').check();
          await page.waitForFunction(() => {
            const canvas = document.querySelector('#recap-panel canvas.recap-graphic-preview');
            return !!canvas && canvas.getContext('2d').getImageData(2, 2, 1, 1).data[3] === 0;
          }, null, { timeout: 5000 });
          const transparent = await measure();
          assert.equal(transparent.corner, 0, '투명 배경 그래픽: 모서리가 투명(알파 0)');
          assert.ok(transparent.lit > 500, '투명 배경 그래픽: 나무 그림은 그려져 있다');
          assert.ok(transparent.lit < opaque.lit, '투명 그래픽이 불투명 그래픽보다 칠한 픽셀이 적다');

          await page.waitForFunction(() => /그래픽 미리보기를 만들었어요/.test(document.querySelector('#recap-panel .recap-status')?.textContent || ''), null, { timeout: 5000 });
          assert.deepEqual(await audit(), { controls: 0, anchors: 0, buttons: [] }, '그래픽 미리보기 화면에 내려받기 요소 0');
          assert.equal(await page.evaluate(() => {
            const canvas = document.querySelector('#recap-panel canvas.recap-graphic-preview');
            const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
            canvas.dispatchEvent(ev);
            return ev.defaultPrevented;
          }), true, '그래픽 오른쪽 단추 저장 메뉴 막음');

          if (process.env.LT_RECAP_QA_DIR) {
            await page.locator('#recap-panel canvas.recap-graphic-preview').scrollIntoViewIfNeeded();
            await page.screenshot({ path: path.join(process.env.LT_RECAP_QA_DIR, `recap-view-graphic-${width}.png`) });
          }
        } else {
          if (process.env.LT_RECAP_QA_DIR) {
            await page.locator('[data-recap-mode="graphic"]').click();
            await page.waitForSelector('#recap-panel [data-recap-graphic="tree"]', { timeout: 5000 });
            await page.locator('#recap-panel [data-recap-graphic="tree"]').click();
            await page.waitForSelector('#recap-panel canvas.recap-graphic-preview', { timeout: 5000 });
            assert.deepEqual(await audit(), { controls: 0, anchors: 0, buttons: [] }, '390px: 그래픽 미리보기에 내려받기 요소 0');
            await page.locator('#recap-panel canvas.recap-graphic-preview').scrollIntoViewIfNeeded();
            await page.screenshot({ path: path.join(process.env.LT_RECAP_QA_DIR, `recap-view-graphic-${width}.png`) });
          }
        }
        assert.equal(downloads, 0, `${width}px: 내려받기 사건 0`);
        assert.deepEqual(errors, [], `${width}px: 화면 오류 없음`);
      } finally { await ctx.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
