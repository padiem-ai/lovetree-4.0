// 신고 창은 새 시험마다 독립된 서버와 브라우저 문맥을 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, saveTree, Down } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { press51, tapTalk } from './helpers/v5-server-2840-tree.mjs';
import { noShelf } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

let browser;
test.after(async () => {
  await browser?.close();
});

async function openReport(t, width, moment) {
  const moments = [];
  const server = await startV5Server({ root: SITE, moments });
  t.after(() => server.close());
  browser ??= await launchBrowser();
  const owner = await device(browser, server.origin, { width });
  const treeId = await saveTree(owner);
  await owner.ctx.close();
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId });
  const viewer = await device(browser, server.origin, { width, as: 'subject-b' });
  t.after(() => viewer.ctx.close());
  const { p } = viewer;
  if (moment === 'reel' || moment === 'playing') {
    const tree = (await server.workspace('subject-a')).doc.trees.find(row => row.id === treeId);
    for (const [i, { id, title, note }] of tree.moments.entries()) {      // 같은 영상은 순간 목록에 한 번만 나오므로 서로 다른 영상으로 둔다
      moments.push({ id, title, note, shareId, treeTitle: tree.title, videoId: 'reportClip' + i,
        startSeconds: 4, endSeconds: 30, owner: { handle: 'tester_a' } });
    }
    await noShelf(p); await viewer.go('/v51/moments');
    await p.locator('#mmGrid .mCard').first().click();
    await p.locator('#rlWho').click(); await p.locator('#rl_safe').click();
    if (moment === 'reel') await p.evaluate(() => Reel.film.pause());
  } else {
    await viewer.go('/v51/tree?t=' + shareId);
    await press51(p, moment ? '#safeMoment' : '#safeTree');
  }
  await p.locator('#safe .sfRow').first().click();
  return { p, server, shareId, choices: p.locator('#safe .sfWhy button'), send: p.locator('#safe .sfGo'),
    reports: () => server.communityRepo.inspect().reports, errors: viewer.errors };
}

const reportOpts = { skip: REQUIRE ? false : skip, timeout: 60000 };

test('#3135 트리 전체 댓글의 신고 단추는 작성자나 트리가 아닌 누른 댓글로 보낸다', reportOpts, async t => {
  const { p, server, shareId, choices, send, reports, errors } = await openReport(t, 1366, false);
  await p.keyboard.press('Escape');
  await p.locator('#safe').waitFor({ state: 'hidden' });
  for (const id of ['tree-first', 'tree-second']) {
    await server.communityRepo.createComment({ productId: 'lovetree', shareId, commentId: id, targetKind: 'tree',
      subjectId: 'subject-a', clientKey: id, body: '트리 댓글 ' + id });
  }
  // 공유를 읽기 전에도 댓글 탭이 보인다. 일찍 눌러도 예외 없이, 읽은 뒤 누른 댓글만 신고한다.
  const url = '**/api/public/shares/' + shareId;
  const release = Promise.withResolvers();
  await p.route(url, async route => {
    await release.promise;
    await route.continue();
  }, { times: 1 });
  const flow = p.locator('#see [data-strip=flow]');
  try {
    await Promise.all([p.waitForRequest(url), p.reload()]);
    await flow.click();
  } finally {
    release.resolve();
  }
  await p.locator('#safeTree').waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
  await flow.click();
  const all = p.locator('#sidePanel [data-chip=all]');
  if (!await all.isVisible()) await flow.click();
  await all.click();
  const row = p.locator('#sidePanel [data-comment-id=tree-second]');
  await row.locator('.sfDots').click();
  await p.locator('#safe .sfRow').first().click();
  await choices.nth(3).click();
  const [res] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/report')), send.click()]);
  assert.equal(new URL(res.url()).pathname, `/api/community/shares/${shareId}/comments/tree-second/report`);
  assert.equal(res.status(), 201);
  assert.deepEqual(reports().map(r => [r.shareId, r.commentId, r.momentId]), [[shareId, 'tree-second', null]]);
  await row.waitFor({ state: 'hidden', timeout: 5000 });
  assert.ok(await p.locator('#sidePanel [data-comment-id=tree-first]').isVisible());
  assert.deepEqual(errors, []);
});

test('#3135 공통 신고 창에 트리 댓글 번호가 오면 해당 댓글로 보낸다', reportOpts, async t => {
  const { p, server, shareId, choices, send, reports, errors } = await openReport(t, 1366, false);
  await p.keyboard.press('Escape');
  await p.locator('#safe').waitFor({ state: 'hidden' });
  const commentId = 'comment-tree-3135';
  await server.communityRepo.createComment({ productId: 'lovetree', shareId, commentId, targetKind: 'tree',
    subjectId: 'subject-a', clientKey: commentId, body: '트리 댓글' });
  await p.evaluate(({ shareId, commentId }) => Safe.open({ kind: 'comment', shareId, commentId, text: '트리 댓글' }), { shareId, commentId });
  await p.locator('#safe .sfRow').first().click();
  await choices.nth(3).click();
  const [res] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/report')), send.click()]);
  assert.equal(new URL(res.url()).pathname, `/api/community/shares/${shareId}/comments/${commentId}/report`);
  assert.equal(res.status(), 201);
  assert.deepEqual(reports().map(r => [r.shareId, r.commentId, r.momentId]), [[shareId, commentId, null]]);
  assert.deepEqual(errors, []);
});

test('#3135 순간 기타 설명은 450자까지 한 칸에 저장하고 트리 설명은 500자를 유지한다', reportOpts, async t => {
  for (const [width, moment, limit] of [[390, true, 450], [1366, 'reel', 450], [1366, false, 500]]) {
    const { p, choices, send, reports, errors } = await openReport(t, width, moment);
    await choices.nth(5).click();
    const input = p.locator('#safe .sfDetail');
    assert.equal(await input.evaluate(el => el.maxLength), limit);
    const text = '가'.repeat(limit - 2) + '😀';
    await input.fill(text + '끝');
    assert.equal(await input.inputValue(), text);
    const [response] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/report')), send.click()]);
    assert.equal(response.status(), 201);
    assert.deepEqual(reports().map(r => r.reason), [moment ? 'moment-report:v1:other\n' + text : text]);
    assert.deepEqual(errors, []);
  }
});

test('#3135 순간 신고에서 까닭을 바꾸면 화면에 남은 선택만 보낸다', reportOpts, async t => {
  const { p, choices, send, reports, errors } = await openReport(t, 390, true);
  const detail = p.locator('#safe .sfDetail');
  await choices.nth(5).click();
  await detail.fill('가'.repeat(500));
  await choices.nth(3).click();
  assert.equal(await detail.isVisible(), false);
  await choices.nth(5).click();
  assert.equal(await detail.inputValue(), '가'.repeat(450));
  await choices.nth(3).click();
  const [res] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/report')), send.click()]);
  assert.equal(res.status(), 201);
  assert.deepEqual(res.request().postDataJSON().reason, { code: 'spam', detail: '' });
  await p.locator('#safe').waitFor({ state: 'hidden' });
  assert.equal(reports().length, 1);
  assert.doesNotMatch(reports()[0].reason, /가/);
  assert.deepEqual(errors, []);
});

test('#3135 트리 신고 저장 응답만 끊겼을 때 같은 창에서 다시 보내면 한 건이다', reportOpts, async t => {
  const { p, choices, send, reports, errors } = await openReport(t, 1366, false);
  let saved;
  await p.route('**/report', async route => {
    saved = await route.fetch();
    await route.abort('failed');
  }, { times: 1 });
  await choices.nth(5).click();
  await p.locator('#safe .sfDetail').fill('직접 쓴 까닭');
  await Promise.all([p.waitForEvent('requestfailed', r => r.url().endsWith('/report')), send.click()]);
  await p.locator('#toast', { hasText: '다시 시도' }).waitFor();
  assert.equal(saved.status(), 201);
  assert.equal(reports().length, 1);
  assert.equal(await p.locator('#safe .sfDetail').inputValue(), '직접 쓴 까닭');
  await send.click();
  await p.locator('#safe').waitFor({ state: 'hidden' });
  assert.equal(reports().length, 1);
  assert.equal(reports()[0].reason, '직접 쓴 까닭');
  assert.deepEqual(errors, []);
});

test('#3135 신고를 보내는 동안에는 거듭 눌러도 한 번만 보낸다', reportOpts, async t => {
  const { p, choices, send, reports, errors } = await openReport(t, 390, false);
  const gate = Promise.withResolvers();
  let posts = 0;
  await p.route('**/report', async route => {
    posts++;
    await gate.promise;
    await route.continue();
  });
  await choices.nth(3).click();
  try {
    await Promise.all([p.waitForRequest(r => r.url().endsWith('/report')), send.dblclick()]);
    assert.equal(await send.isDisabled(), true);
  } finally {
    gate.resolve();
  }
  await p.locator('#safe').waitFor({ state: 'hidden' });
  assert.equal(posts, 1);
  assert.equal(reports().length, 1);
  assert.deepEqual(errors, []);
});

test('#3135 신고를 보낸 뒤 가리기만 실패하면 전송 실패나 가림 완료라고 하지 않는다', reportOpts, async t => {
  const { p, choices, send, reports, errors } = await openReport(t, 390, false);
  await p.route('**/viewer-hides/tree/*', route => route.fulfill({ status: 503, json: {} }));
  await choices.nth(3).click();
  await send.click();
  const toast = p.locator('#toast');
  await toast.filter({ hasText: /신고|다시 시도/ }).waitFor();
  assert.equal(reports().length, 1);
  assert.match(await toast.innerText(), /신고.*보냈/);
  assert.doesNotMatch(await toast.innerText(), /다시 시도|이제 안 보여요/);
  assert.equal(await p.locator('#safe').isVisible(), false);
  assert.deepEqual(errors, []);
});

for (const changed of [false, true]) {
  test(`#3135 신고 단계 복귀: 응답 유실 뒤 ${changed ? '내용을 바꾸면 새 신고다' : '같은 내용은 한 건이다'}`, reportOpts, async t => {
    const { p, choices, send, reports, errors } = await openReport(t, 1366, false);
    const keys = [];
    p.on('request', r => {
      if (r.url().endsWith('/report')) keys.push(r.headers()['idempotency-key']);
    });
    await p.route('**/report', async route => {
      await route.fetch();
      await route.abort('failed');
    }, { times: 1 });
    await choices.nth(5).click();
    await p.locator('#safe .sfDetail').fill('처음 쓴 까닭');
    await send.click();
    await p.locator('#toast', { hasText: '다시 시도' }).waitFor();
    assert.equal(reports().length, 1);
    await p.locator('#safe .mnBack').click();
    await p.locator('#safe .sfRow').first().click();
    await choices.nth(5).click();
    await p.locator('#safe .sfDetail').fill(changed ? '고쳐 쓴 까닭' : '처음 쓴 까닭');
    await send.click();
    await p.locator('#safe').waitFor({ state: 'hidden' });
    assert.equal(reports().length, changed ? 2 : 1);
    assert.equal(keys.length, 2);
    assert.ok(keys[0] && keys[1]);
    assert.equal(keys[0] !== keys[1], changed);
    assert.deepEqual(errors, []);
  });
}

async function duringReport({ p, choices, send }, act, respond = route => route.continue()) {
  const gate = Promise.withResolvers();
  await p.route('**/report', async route => {
    await gate.promise;
    await respond(route);
  }, { times: 1 });
  await choices.nth(3).click();
  try {
    await Promise.all([p.waitForRequest(r => r.url().endsWith('/report')), send.click()]);
    await act();
  } finally {
    gate.resolve();
  }
}

test('#3135 신고 단계 복귀: 전송 중 뒤로 가도 다시 보낼 수 없다', reportOpts, async t => {
  const flow = await openReport(t, 390, false);
  const { p, send, reports, errors } = flow;
  await duringReport(flow, async () => {
    const back = p.locator('#safe .mnBack');
    if (await back.isEnabled()) await back.click();
    assert.equal(await send.isVisible(), true);
    assert.equal(await send.isDisabled(), true);
  });
  await p.locator('#toast button', { hasText: '다시 보기' }).waitFor();
  assert.equal(reports().length, 1);
  assert.deepEqual(errors, []);
});

test('#3135 신고 창 닫기: 처리 중 같은 대상을 다시 눌러도 한 번만 가리고 다시 볼 수 있다', reportOpts, async t => {
  const flow = await openReport(t, 390, false);
  const { p, choices, send, reports, errors } = flow;
  const tree = p.url();
  let reopened;
  await duringReport(flow, async () => {
    await p.locator('#safe .mnX').click();
    await p.locator('#safe').waitFor({ state: 'hidden' });
    await press51(p, '#safeTree');
    reopened = await p.locator('#safe').isVisible();
  });
  await p.locator('#toast button', { hasText: '다시 보기' }).waitFor({ timeout: 5000 });
  assert.equal(reopened, false);
  assert.equal(new URL(p.url()).pathname, '/v51/');
  assert.equal(reports().length, 1);
  await p.locator('#toast button').click();
  await p.waitForURL(tree);
  await press51(p, '#safeTree');
  await p.locator('#safe .sfRow').first().click();
  await choices.nth(3).click();
  await send.click();
  await p.locator('#safe').waitFor({ state: 'hidden' });
  assert.equal(reports().length, 2, '완료 뒤 새로 시작한 신고는 따로 남는다');
  assert.deepEqual(errors, []);
});

test('#3135 신고 창 닫기: 닫은 뒤 가리기만 실패해도 알려 준다', reportOpts, async t => {
  const flow = await openReport(t, 1366, false);
  const { p, reports, errors } = flow;
  await p.route('**/viewer-hides/tree/*', route => route.fulfill({ status: 503, json: {} }));
  await duringReport(flow, async () => {
    await p.keyboard.press('Escape');
    await p.locator('#safe').waitFor({ state: 'hidden' });
  });
  await p.locator('#toast', { hasText: /신고는 보냈지만.*가리기/ }).waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#toast button').count(), 0);
  assert.equal(await p.locator('#safeTree').isVisible(), true);
  assert.equal(reports().length, 1);
  assert.deepEqual(errors, []);
});

for (const moved of [false, true]) {
  test(`#3135 신고 창 닫기: 늦은 응답은 ${moved ? '옮겨 간 화면' : '새로 연 순간 신고 창'}을 그대로 둔다`, reportOpts, async t => {
    const flow = await openReport(t, 1366, false);
    const { p, choices, reports, errors } = flow;
    const share = new URL(p.url()).searchParams.get('t');
    await duringReport(flow, async () => {
      await p.locator('#safe .mnX').click();
      if (moved) {
        await p.locator('#treeBack').click();
        await p.locator('#space').waitFor();
      } else {
        await press51(p, '#seeMenu');
        await p.locator('#momentMenu button', { hasText: '이 순간 신고' }).click();
        await p.locator('#safe .sfRow').first().click();
        await choices.first().click();
      }
    });
    await p.waitForFunction(id => Safe.hidesTree(id), share);
    if (moved) assert.equal(await p.locator('#space').isVisible(), true);
    else {
      assert.equal(await choices.first().isVisible(), true);
      assert.equal(await choices.first().getAttribute('aria-pressed'), 'true');
    }
    assert.equal(await p.locator('#toast button', { hasText: '다시 보기' }).isVisible(), false);
    assert.equal(reports().length, 1);
    assert.deepEqual(errors, []);
  });
}

const reelMoment = p => p.evaluate(() => Reel.now?.m.momentKey);
const hiddenMoment = (p, id) => p.evaluate(async key => {
  const res = await fetch('/api/community/me/viewer-hides');
  return (await res.json()).items.some(row => row.kind === 'moment' && row.id === key);
}, id);

test('#3135 신고 뒤 이어서: 기다리는 동안 연 릴 댓글판과 쓰던 글을 보존한다', reportOpts, async t => {
  const flow = await openReport(t, 390, 'reel');
  const { p, reports, errors } = flow;
  const id = await reelMoment(p);
  await duringReport(flow, async () => {
    await p.locator('#safe .mnX').click();
    await p.locator('#rl_talk').click();
    await p.locator('#rlSay').fill('쓰고 있던 댓글');
  });
  await p.waitForFunction(key => Safe.hidesMoment(key), id, { timeout: 6000 });
  assert.equal(reports().length, 1);
  assert.equal(await hiddenMoment(p, id), true);
  assert.equal(await p.locator('#rlSay').isVisible(), true, '새로 연 댓글판이 그대로 보인다');
  assert.equal(await p.locator('#rlSay').inputValue(), '쓰고 있던 댓글');
  assert.equal(await reelMoment(p), id);
  assert.deepEqual(errors, []);
});

test('#3135 신고 뒤 이어서: 닫은 뒤 저장 응답만 끊겨 새로 열어도 같은 신고는 한 건이다', reportOpts, async t => {
  const flow = await openReport(t, 390, false);
  const { p, choices, send, reports, errors } = flow;
  let saved;
  await duringReport(flow, () => p.locator('#safe .mnX').click(), async route => {
    saved = await route.fetch();
    await route.abort('failed');
  });
  await p.locator('#toast', { hasText: '다시 시도' }).waitFor();
  assert.equal(saved.status(), 201);
  assert.equal(reports().length, 1);
  await press51(p, '#safeTree');
  await p.locator('#safe .sfRow').first().click();
  await choices.nth(3).click();
  await send.click();
  await p.locator('#toast button', { hasText: '다시 보기' }).waitFor();
  assert.equal(reports().length, 1);
  assert.deepEqual(errors, []);
});

test('#3135 신고 뒤 이어서: 다른 순간에서 다시 보기를 누르면 원래 가림만 풀린다', reportOpts, async t => {
  const { p, choices, send, reports, errors } = await openReport(t, 390, 'reel');
  const id = await reelMoment(p);
  await choices.nth(3).click();
  await send.click();
  const again = p.locator('#toast button', { hasText: '다시 보기' });
  await again.waitFor();
  assert.equal(await hiddenMoment(p, id), true);
  const next = await reelMoment(p);
  assert.ok(next && next !== id);
  await p.keyboard.press('ArrowDown');
  await p.waitForFunction(key => Reel.now && Reel.now.m.momentKey !== key, next, { timeout: 4000 });      // 준비한 영상이 움직이면 바뀐다(#3213 11판)
  const moved = await reelMoment(p);
  assert.ok(moved && moved !== next && moved !== id);
  await p.locator('#rl_talk').click();
  await p.locator('#rlSay').fill('다음 순간의 댓글');
  await again.click();
  await p.waitForFunction(key => !Safe.hidesMoment(key), id, { timeout: 4000 });
  assert.equal(await hiddenMoment(p, id), false, '서버에서도 원래 순간의 가림이 풀린다');
  assert.equal(await reelMoment(p), moved);
  assert.equal(await p.locator('#rlSay').isVisible(), true);
  assert.equal(await p.locator('#rlSay').inputValue(), '다음 순간의 댓글');
  assert.equal(reports().length, 1);
  assert.deepEqual(errors, []);
});

for (const width of [390, 1366]) {
  test(`#3135 신고는 처음 고른 순간에 한 번만 접수한다 (${width})`, reportOpts, async t => {
    const { p, choices, send, reports, errors } = await openReport(t, width, 'playing');
    const first = await reelMoment(p);
    const box = p.locator('#safe');
    const detail = box.locator('.sfDetail');
    const keys = [];
    p.on('request', r => {
      if (r.url().endsWith('/report')) keys.push(r.headers()['idempotency-key']);
    });
    await choices.nth(5).click();
    await detail.fill('확인할 내용');
    await p.route('**/report', r => r.fulfill({ status: 503, json: {} }), { times: 1 });
    await send.click();
    await p.locator('#toast', { hasText: '다시 시도' }).waitFor();
    assert.equal(await detail.inputValue(), '확인할 내용');
    assert.equal(await send.isEnabled(), true);
    assert.equal(reports().length, 0);
    const saved = Promise.withResolvers();
    const release = Promise.withResolvers();
    await p.route('**/report', async route => {
      const response = await route.fetch();
      saved.resolve(response.status());
      await release.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    const button = await send.elementHandle();
    let next;
    try {
      await send.click();
      assert.equal(await saved.promise, 201);
      assert.equal(await send.isDisabled(), true);
      assert.equal(reports().length, 1);
      assert.equal(reports()[0].momentId, first);
      await p.waitForFunction(() => Reel.film.playing());
      await p.evaluate(() => Reel.film.seek(Reel.now.clip.end - 0.4));
      await p.waitForFunction(id => Reel.now && Reel.now.m.momentKey !== id, first);
      next = await reelMoment(p);
      assert.equal(await box.isVisible(), true);
    } finally {
      release.resolve();
    }
    await p.waitForFunction(id => Safe.hidesMoment(id), first);
    await p.waitForFunction(() => !document.querySelector('#safe').open || !document.querySelector('#safe .sfGo').disabled);
    assert.equal(await box.isVisible(), false);
    assert.equal(await button.evaluate(b => b.disabled), true);
    await p.locator('#toast button', { hasText: '다시 보기' }).waitFor();
    assert.equal(await reelMoment(p), next);
    assert.equal(await hiddenMoment(p, first), true);
    assert.equal(await hiddenMoment(p, next), false);
    assert.equal(keys.length, 2);
    assert.ok(keys[0]);
    assert.equal(keys[1], keys[0]);
    assert.equal(reports().length, 1);
    // 자동 넘김의 이동 잠금이 끝난 뒤, 다시 보기 없이 이전으로 간다.
    const movedAt = await p.evaluate(() => performance.now());
    await p.waitForFunction(start => performance.now() - start >= 420, movedAt);
    await p.keyboard.press('ArrowUp');
    assert.equal(await reelMoment(p), next, '이전으로 이동해도 가린 첫 순간을 다시 재생하지 않는다');
    assert.equal(await p.evaluate(id => Reel.list.some(x => x.m.momentKey === id), first), false);
    assert.equal(await p.locator('#rlUp').isDisabled(), true);
    assert.deepEqual(errors, []);
  });
}

for (const width of [390, 1366]) test(`#3135 내 댓글에는 신고를 보이지 않고 남의 댓글에만 보인다(${width})`, reportOpts, async t => {
  const { p, server, shareId, errors } = await openReport(t, width, 'reel');
  await p.keyboard.press('Escape');
  await p.locator('#safe').waitFor({ state: 'hidden' });
  const moments = (await server.workspace('subject-a')).doc.trees[0].moments;
  const write = (make, commentId, subjectId, rest) => server.communityRepo[make]({ productId: 'lovetree', shareId, commentId,
    subjectId, clientKey: commentId, body: '댓글 ' + commentId, ...rest });
  for (const [who, subjectId] of [['mine', 'subject-b'], ['other', 'subject-a']]) {
    for (const [i, { id }] of moments.entries()) await write('createMomentComment', who + '-m' + i, subjectId, { momentId: id, targetKind: 'moment' });
    await write('createComment', who + '-tree', subjectId, { targetKind: 'tree' });
  }
  // 보이는 댓글마다 [번호의 앞말, 신고 단추 수]
  const seen = async box => {
    await p.locator(box + ' [data-comment-id^=mine]').first().waitFor();
    await p.locator(box + ' [data-comment-id^=other]').first().waitFor();
    return p.locator(box + ' [data-comment-id]').evaluateAll(rows => [...new Set(rows.map(r => r.dataset.commentId.split('-')[0] + ' ' + r.querySelectorAll('.sfDots').length))].sort());
  };
  await p.locator('#rl_talk').click();
  assert.deepEqual(await seen('#reel'), ['mine 0', 'other 1'], '이어 보기의 댓글판');
  await viewTree(p, shareId);
  assert.deepEqual(await seen('#sidePanel'), ['mine 0', 'other 1'], '트리에서 연 순간의 댓글');
  const all = p.locator('#sidePanel [data-chip=all]');
  if (await all.isVisible()) {
    await all.click();
    await p.locator('#sidePanel [data-comment-id=mine-tree]').waitFor();
    assert.deepEqual(await seen('#sidePanel'), ['mine 0', 'other 1'], '트리 전체의 댓글');
  }
  // 5 에는 댓글 신고가 없다. 내 댓글에도 남의 댓글에도 보이지 않는다.
  await viewTree(p, shareId, '/v5');
  const rows = p.locator('#sidePanel .talks li', { hasText: '댓글 ' });
  await rows.nth(1).waitFor();
  assert.equal(await rows.locator('button', { hasText: '신고' }).count() + await rows.locator('.sfDots').count(), 0);
  assert.deepEqual(errors, []);
});

async function viewTree(p, shareId, version = '/v51') {
  await p.goto(new URL(version + '/tree?t=' + shareId, p.url()).href);
  const talk = p.locator('#seeTalk', { hasText: /[0-9]/ });
  await talk.waitFor({ state: 'attached' });
  if (await p.evaluate(() => innerWidth <= 760) && version === '/v51') await tapTalk(p); else await talk.evaluate(b => b.click());   // 넓은 화면에서는 단추가 숨어 있고 같은 판을 연다
}
