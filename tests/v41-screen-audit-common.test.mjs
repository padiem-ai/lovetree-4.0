// 공통 검사기(#657) — 아홉 화면 둘레·17 상태 × 폭·테마
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.
import { closeAll, closeServer } from './helpers/close-all.mjs';
import { auditSeventeenStates } from './helpers/screen-audit-657-states.mjs';
import { AUDIT_FN } from './helpers/screen-audit.mjs';
import './helpers/final-findings-1605-tests.mjs';
import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';


test('#657 화면 공통 검사기: 아홉 화면 둘레·스크롤 주인 관측 기반선(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 건너뜀이 실패다 — ${skip}`);
  const baseline = JSON.parse(readFileSync(new URL('./fixtures/frame-observation-baseline.json', import.meta.url), 'utf8'));
  const shard = process.env.LT_SCREEN_AUDIT_SHARD || '';
  const outputDir = fileURLToPath(new URL('../test-results/v41-frame-observation/' + (shard || 'all') + '/', import.meta.url));
  const port = Number(process.env.LT_TEST_PORT || 0);
  const server = await serve({}, { port });
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const started = Date.now();
    const requested = process.env.LT_SCREEN_AUDIT_SCREENS || 'all';
    const groups = {
      home: ['home'], board: ['board'], book: ['book', 'share-guest'],
      shelf: ['shelf'], map: ['map'], shell: ['home','shelf','book','board','map','tree','explore','settings','share-guest'],
      'explore/settings': ['explore','settings']
    };
    const keys = requested === 'all' ? Object.keys(groups) : requested.split(',');
    assert.ok(keys.length && keys.every(k => Object.hasOwn(groups,k)), 'invalid audit screen selection');
    const screens = [...new Set(keys.flatMap(k => groups[k]))];
    assert.ok(screens.length, 'empty audit selection');
    const report = await observeFrameMatrix({ browser, base, outputDir, shard, screens });
    assert.deepEqual(report.errors, [], '관측 중 화면 오류가 없다');
    assert.equal(report.screens.length, screens.length * (!shard ? 4 : shard === 'c' ? 2 : 1), 'selected screen matrix complete');
    const combos = [[390,'night','b'],[1440,'night','a'],[390,'garden','c'],[1440,'garden','c']];
    assert.deepEqual(report.screens.map(r => r.viewport.width+'/'+r.theme+'/'+r.screen).sort(), combos.filter(c => !shard || c[2] === shard).flatMap(c => screens.map(id => c[0]+'/'+c[1]+'/'+id)).sort());
    const assertObservedStyle = (actual, expected, width, theme, label) => {
      assert.ok(actual, `${label} 요소가 있다`);
      assert.deepEqual(actual.padding, expected.padding[width], `${label} padding`);
      assert.deepEqual(actual.borderWidth, expected.borderWidth, `${label} 테두리 두께`);
      assert.deepEqual(actual.borderStyle, expected.borderStyle, `${label} 테두리 선`);
      assert.deepEqual(actual.borderColor, Array(4).fill(expected.borderColor[theme]), `${label} 테두리 색`);
      assert.deepEqual(actual.borderRadius, expected.borderRadius[width], `${label} 모서리 반경`);
      assert.equal(actual.boxShadow, expected.boxShadow, `${label} 그림자`);
      assert.deepEqual([actual.background, actual.backgroundImage], [expected.background[theme].background, expected.background[theme].backgroundImage], `${label} 배경`);
    };
    for (const row of report.screens) {
      const width = String(row.viewport.width), id = row.screen, label = `${width}/${row.theme}/${id}`;
      const expected = baseline.screens[baseline.screenGroups[id]];
      const stage = row.shell.stage, frame = row.shell.frame, panel = row.shell.panel;
      assert.ok(expected, `${label} 기준선이 있다`);
      assertObservedStyle(stage, expected.stage, width, row.theme, `${label} stage`);
      assert.ok(Math.abs(stage.rect.height - expected.stage.height[width]) <= 0.002, `${label} stage 높이 ${stage.rect.height}`);
      assert.equal(row.scroll.shellDocumentScrollable, false, `${label} 셸 문서는 스크롤 주인이 아니다`);
      const owner = row.scroll.owner, scroll = expected.scroll[id];
      assert.ok(scroll, `${label} 스크롤 기준선이 있다`);
      assert.equal(row.scroll.frameDocumentScrollable, scroll.frameDocumentScrollable[width], `${label} iframe 문서 스크롤 여부`);
      assert.equal(`${owner?.owner}:${owner?.id}`, scroll.owner, `${label} 주 스크롤 주인`);
      assert.equal(owner?.overflowY, scroll.overflowY[width], `${label} 주 스크롤 주인 overflowY`);
      if (expected.frame) assertObservedStyle(frame, expected.frame, width, row.theme, `${label} iframe`);
      else assert.equal(frame, null, `${label} iframe을 쓰지 않는다`);
      if (id === 'shelf' || id === 'book' || id === 'map' || id === 'tree' || id === 'board') {
        assert.deepEqual(
          { x: frame.rect.x, y: frame.rect.y, width: frame.rect.width, height: frame.rect.height },
          { x: stage.rect.x, y: stage.rect.y, width: stage.rect.width, height: stage.rect.height },
          `${label} 화면은 머리줄 아래부터 화면 끝까지 빈틈 없이 채운다`
        );
        assert.doesNotMatch(frame.background, /rgba\([^)]*,\s*0(?:\.0+)?\)/, `${label} 뒤 화면이 비치지 않는 불투명 배경`);
      }
      if (expected.panel) {
        assertObservedStyle(panel, expected.panel, width, row.theme, `${label} panel`);
        assert.equal(panel.open, expected.panel.open, `${label} panel 열림 상태`);
        assert.deepEqual(row.shell.backdrop, expected.panel.backdrop[row.theme], `${label} panel 배경 덮개`);
      } else assert.equal(panel, null, `${label} 셸 패널을 쓰지 않는다`);
      for (const suffix of ['.png', '-surface.png', '-roi-top.png', '-roi-bottom.png', '-roi-left.png', '-roi-right.png', '.json']) assert.ok(existsSync(join(outputDir, `${width}-${row.theme}-${id}${suffix}`)), `${label} 관측 파일 ${suffix}`);
      if (id === 'share-guest') {
        const toast = expected.toast;
        assert.equal(row.shell.toastHidden, toast.hidden, `${label} 안내가 보인다`);
        assert.equal(row.shell.visitorIntro, toast.visitorIntro, `${label} 방문자 안내다`);
        assert.equal(row.shell.toast.position, toast.position, `${label} 안내는 문서 흐름 칸이다`);
        assert.equal(row.shell.toast.flex, toast.flex, `${label} 안내는 flex 고정 칸이다`);
        assert.ok(Math.abs(row.shell.toast.rect.height - toast.height[width]) <= 0.002, `${label} 안내 높이`);
        assert.deepEqual([row.shell.toast.margin[0], row.shell.toast.margin[2]], [toast.margin[width].top, toast.margin[width].bottom], `${label} 안내 세로 여백`);
        if (!row.shell.toastHidden && row.shell.toast.display !== 'none') assert.ok(row.shell.toastCenterDelta <= toast.centeringTolerance, `${label} 안내 좌우 여백 차이 ${row.shell.toastCenterDelta}px`);
        assert.equal(row.shell.toastHorizontalOverflow, toast.horizontalOverflow, `${label} 안내 가로 넘침`);
        assert.equal(row.shell.toastWithinViewport, toast.withinViewport, `${label} 안내가 화면 안에 있다`);
        const book = report.screens.find(other => other.screen === 'book' && other.viewport.width === row.viewport.width && other.theme === row.theme);
        assert.ok(book, `${label} 같은 폭·테마의 내 책 관측이 있다`);
        const shortfall = book.shell.stage.rect.height - stage.rect.height;
        assert.ok(Math.abs(shortfall - expected.stageShortfall[width]) <= 0.002, `${label} 안내가 줄인 stage 높이 ${shortfall}`);
      }
    }
    const result = { basis: baseline.basis, shard: shard || 'all', screens: report.screens.length, elapsedMs: Date.now() - started };
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(join(outputDir, 'result.json'), JSON.stringify(result, null, 2));
    console.log('#1365 둘레 관측', JSON.stringify(result));
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});


test('#657 화면 공통 검사기: 주요 화면 17 상태 × 390·1440 × 밤·정원에서 겹침·잘림·흔적 값·작은 글자가 0이다', { skip: REQUIRE ? false : skip, timeout: 900000 }, async () => {
  const auditRequest = process.env.LT_SCREEN_AUDIT_SCREENS || 'all';
  const auditAreas = new Set(auditRequest.split(','));
  assert.ok(auditRequest === 'all' || [...auditAreas].every(x => ['home','board','book','shelf','map','shell','explore/settings'].includes(x)), 'invalid audit areas');
  if (skip) assert.fail(`미리보기 검사에서는 건너뜀이 실패다 — ${skip}`);
  let browser;
  const known = [], fresh = [];
  const SIZES = [[1440, 900], [390, 844]];
  // #1080: 조합(테마×폭)을 shard로 나눠 병렬 잡에서 돌린다. shard가 없으면 예전처럼 네 조합 전부.
  // 어느 shard를 골라도 검사 항목·기준은 그대로이고, 셋을 합치면 네 조합이 모두 실행된다.
  const SHARD = process.env.LT_SCREEN_AUDIT_SHARD || '';
  const shardOf = (theme, width) => theme === 'night' ? (width === 1440 ? 'a' : 'b') : 'c';
  const COMBOS = [];
  for (const theme of ['night', 'garden']) for (const size of SIZES) if (!SHARD || SHARD === shardOf(theme, size[0])) COMBOS.push([size, theme]);

  // 한 조합(크기·테마)을 돌고 실패 줄을 돌려준다.
  const server = await serve({ '/share-host.html': shareHost, '/home-host.html': homeHost, '/graph-host.html': graphHost });
  const base = `http://127.0.0.1:${server.address().port}`;
  const auditSelected = (...owners) => auditRequest === 'all' || owners.includes('common') || owners.some(x => auditAreas.has(x));
  const runCombo = async ([width, height], theme) => {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
    await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await context.route('**://i.ytimg.com/**', THUMB); // 썸네일은 네트워크 없이 1px 그림으로 — 막으면 대체 카드(11px 글자)가 나와 검사가 아니라 모양이 된다
    await context.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const page = await context.newPage();
    const rows = [];
    const take = async (p, screen) => {
      const audit = await auditPage(p, screen);
      rows.push(...failuresOf(audit, `${width}`, theme));
      if(screen==='셸 첫 화면·알림 줄'&&width===390){
        assert.equal(await p.locator('.home-links').isVisible(),false);
        assert.equal(await p.locator('#updates-card').isVisible(),true);
      }
      const required = screen === '셸 첫 화면·알림 줄' && width !== 390
        ? ['updates-card×.home-links']
        : screen === '새 소식 닫기 버튼' ? ['updates-foot×body-text'] : [];
      for (const pair of required) {
        const check = audit.bottomChecks.find((x) => x.pair === pair);
        assert.ok(check, `${screen} 감사 대상 쌍이 실제로 검사되었다: ${pair}`);
        assert.ok(check.left?.width > 0 && check.left?.height > 0 && check.right?.width > 0 && check.right?.height > 0,
          `${screen} ${pair} 양쪽 요소가 실제로 보인다: ${JSON.stringify(check)}`);
        assert.equal(check.area, 0, `${screen} ${pair} 겹침 면적 0px²: ${JSON.stringify(check)}`);
      }
    };

    await auditSeventeenStates({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected });

    await context.close();
    return rows;
  };

  try {
    browser = await chromium.launch({ headless: true });
    // 두 조합씩 나란히(같은 브라우저의 다른 문맥) — 잡 시간을 지키기 위해서다.
    for (let i = 0; i < COMBOS.length; i += 2) {
      const pairs = await Promise.all(COMBOS.slice(i, i + 2).map(([size, theme]) => runCombo(size, theme)));
      for (const rows of pairs) for (const row of rows) (knownHit(row.항목, row.줄) ? known : fresh).push(row);
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
  if (known.length) console.log(`#657 알려진 문제(${known.length}건 — KNOWN 목록에 있다, 기준 그대로):\n` + known.map((r) => '  ' + r.줄).join('\n'));
  assert.deepEqual(fresh, [], `알려진 문제 밖의 새 화면 실패 ${fresh.length}건:\n` + fresh.map((r) => '  ' + r.줄).join('\n'));
});

// #2190: '가려짐' 판정 — 잡아야 할 진짜 가려짐과 잡지 말아야 할 pointer-events:none 글자를 함께 둔다.
// (판 위에 그려진 안내 글자를 elementFromPoint가 '가려짐'으로 잘못 잡던 것을 바로잡은 자리를 지킨다.)
test('#2190 가려짐 판정: 덮인 글자는 잡고 pointer-events:none 글자는 잡지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 건너뜀이 실패다 — ${skip}`);
  const pageHTML = (inner) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff;font:13px/1.5 sans-serif}#stage{position:relative;width:480px;height:300px}</style></head><body><div id="stage">${inner}</div></body></html>`;
  const server = await serve({
    // ① 불투명 판이 글자를 덮는다 — 잡아야 한다.
    '/__covered.html': pageHTML('<p id="under" style="position:absolute;left:40px;top:40px;width:220px;height:40px;margin:0">가려지는 글자입니다</p><div id="over" style="position:absolute;left:0;top:0;width:480px;height:300px;background:#111;z-index:2"></div>'),
    // ② 판 위에 그려진 안내 글자(pointer-events:none) — 잡지 말아야 한다.
    '/__passive.html': pageHTML('<div id="paper" style="position:absolute;inset:0;background:#111"></div><p id="hint" style="position:absolute;left:40px;top:40px;width:300px;height:40px;margin:0;color:#ccc;pointer-events:none">순간을 끌어 여기에 놓아 보세요</p>')
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ locale: 'ko-KR' });
    await page.goto(base + '/__covered.html', { waitUntil: 'load' });
    const covered = await page.evaluate(AUDIT_FN, {});
    assert.deepEqual(covered.covered.map((c) => `${c.el}←${c.by}`), ['p#under←div#over'], `덮인 글자는 가려짐으로 잡는다: ${JSON.stringify(covered.covered)}`);
    await page.goto(base + '/__passive.html', { waitUntil: 'load' });
    const passive = await page.evaluate(AUDIT_FN, {});
    assert.deepEqual(passive.covered, [], `pointer-events:none 글자는 가려짐이 아니다: ${JSON.stringify(passive.covered)}`);
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});
