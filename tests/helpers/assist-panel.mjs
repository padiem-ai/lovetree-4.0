// #2501 AI 도우미 시험 공용 도우미: 내 트리 화면(셸)을 열고, 도우미 창구(/api/ai-assist/*)는 가짜 답으로 대신한다. 저장(PUT)은 문서에 반영해 다시 불러올 수 있다.
export function assistWorkspace({ untagged = 5, tagged = 3, patch = {}, tree = {} } = {}) {
  const total = untagged + tagged;
  const moments = Array.from({ length: total }, (_, i) => {
    const id = 'm' + (i + 1), date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    return {
      id, parentId: i === 0 ? null : 'm1', relation: '', title: '무대 ' + (i + 1) + ' — 첫 소절이 시작되던 순간', date, emotion: ['설렘', '벅참', '그리움'][i % 3],
      note: '처음 들은 목소리 ' + (i + 1), type: 'memo', url: '', keywords: i < tagged ? ['가수:에이'] : [], createdOrder: i + 1, links: [], createdAt: date + 'T00:00:00.000Z', ...(patch[id] || {})
    };
  });
  return {
    revision: 1, subject: 'trial-subject', writeSubjectBound: true,
    state: { version: 1, prefs: {}, trees: [{ id: 't1', subject: '시험 사용자', title: '도우미 시험 트리', coverMomentId: '', inbox: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z', moments, ...tree }] }
  };
}
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
// answers: { 'tree-tidy': 응답 만드는 함수(요청 본문, 기록) 또는 값, intro: … }.
export async function openAssist(browser, base, { width = 1440, height = 900, theme = 'night', motion = 'reduce', workspace = assistWorkspace(), answers = {}, view = 'track61-tree.html', touch = false, enabled = true, findEnabled = false, reviewEnabled = false, shares = [], treeId = 't1', init } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: motion, hasTouch: touch });
  await context.addInitScript((t) => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', t); }, theme);
  if (init) await context.addInitScript(init);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }).catch(() => {});
  const record = { puts: [], assistCalls: [], workspace };
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname.endsWith('.ytimg.com') || url.hostname === 'www.youtube.com') return route.abort();
    if (url.origin !== base) return route.abort();
    const method = route.request().method();
    if (url.pathname === '/api/workspace' && method === 'PUT') {
      const body = route.request().postDataJSON();
      record.puts.push(body);
      workspace.state = body.state || body.document || workspace.state;
      workspace.revision += 1;
      return route.fulfill(json({ revision: workspace.revision, subject: workspace.subject, writeSubjectBound: true, savedAt: '2026-01-07T00:00:00.000Z', state: workspace.state }));
    }
    if (url.pathname === '/api/workspace') return route.fulfill(json(workspace));
    if (url.pathname === '/api/account') return route.fulfill(json({ ok: true, subject: workspace.subject, email: 'member@example.test' }));
    if (url.pathname === '/api/ai-assist/status') return route.fulfill(json({ ok: true, enabled, findEnabled, reviewEnabled }));
    if (url.pathname === '/api/shares' && method === 'GET') return route.fulfill(json({ ok: true, shares }));
    const lane = url.pathname.match(/^\/api\/ai-assist\/(tree-tidy|intro|ask|find|tree-review|more-videos)$/)?.[1];
    if (lane) {
      const sent = route.request().postDataJSON();
      record.assistCalls.push({ lane, body: sent, at: Date.now() });
      const answer = typeof answers[lane] === 'function' ? await answers[lane](sent, record) : answers[lane];
      if (!answer) return route.fulfill(json({ error: { code: 'assist_off' } }, 503));
      if (typeof answer.sse === 'string') return route.fulfill({ contentType: 'text/event-stream', body: answer.sse });
      // 값은 그대로 200 본문이다. HTTP 상태나 지연을 주려면 { http: { status, body, delay } }로 싼다.
      const http = answer.http || { status: 200, body: answer };
      if (http.delay) await new Promise((resolve) => setTimeout(resolve, http.delay));
      return route.fulfill(json(http.body ?? {}, http.status ?? 200));
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return route.fulfill(json({ error: { code: 'unauthenticated' } }, 401));
    return route.continue();
  });
  const page = await context.newPage();
  await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
  await page.waitForFunction((id) => window.LT41?.tree?.id === id, treeId, { timeout: 20000 });
  await page.evaluate((file) => document.querySelector('[data-view="' + file + '"]').click(), view);
  await page.waitForFunction((file) => {
    const view = document.querySelector('#view');
    return view?.contentDocument?.readyState === 'complete' && view.contentWindow?.location.pathname.endsWith('/' + file);
  }, view, { timeout: 20000 });
  return { context, page, record, frame: await (await page.$('#view')).contentFrame() };
}
export const tidyReply = (ids, tags = ['노래:에이', '무대:가요제']) => ({ status: 'ok', proposals: ids.map((id) => ({ moment_id: id, tags })), considered: ids.length, remaining: 0 });
export const introReply = (kinds = ['tree_intro', 'book_opening', 'share_line']) => ({ status: 'ok', kinds, proposals: kinds.map((kind) => ({ kind, text: { tree_intro: '에이의 무대를 모은 나무예요.', book_opening: '첫 소절이 시작되던 날부터 이 책은 시작돼요.', share_line: '에이의 무대, 같이 봐요' }[kind] })), considered: 5, remaining: 0 });
export const askReply = (text, card, nextAction) => ({ sse: `event: delta\ndata: ${JSON.stringify({ delta: text })}\n\nevent: complete\ndata: ${JSON.stringify({ status: 'ok', card, ...(nextAction ? { next_action: nextAction } : {}) })}\n\n` });
// #2502: 말로 찾기 가짜 답은 우리 서버가 돌려주는 모양(items·partial·dropped) 그대로다.
export const findReplyItem = (n) => ({ url: `https://www.youtube.com/watch?v=findvideo0${n}`, videoId: `findvideo0${n}`, title: `실제 제목 ${n} — 2019 콘서트 봄날 직캠`, channel: '실제 채널', thumbnail: `https://i.ytimg.com/vi/findvideo0${n}/hqdefault.jpg`, why: '2019 콘서트에서 부른 직캠이에요' });
export const findReply = (count = 5, { partial = false, dropped = 0 } = {}) => ({ items: Array.from({ length: count }, (_, i) => findReplyItem(i + 1)), partial, dropped });
// #2521 2단계 A: 분류 점검 가짜 답은 우리 서버가 돌려주는 모양(status·findings·proposals) 그대로다.
export const reviewReply = ({ findings = [], proposals = [], status = 'ok', considered = 0, remaining = 0 } = {}) => ({ status, findings, proposals, considered, remaining });
// #2521 2단계 B: 추가할 만한 영상 가짜 답은 우리 서버가 돌려주는 모양(status·candidates·findEnabled) 그대로다.
export const moreVideosReply = ({ candidates = [], status = 'ok', findEnabled = false } = {}) => ({ status, candidates, findEnabled });
