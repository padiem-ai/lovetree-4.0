// #2614: 방문(둘러보기) 화면에서 로그인한 방문자가 'AI에게 부탁하기'를 눌러도 도우미 판 게이트를 지난다.
// 방문 화면에서는 내 작업공간 스냅샷이 owned가 아니므로, 계정 subject는 visitorAccount에서 온다(없으면 로그인 안내).
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;

const { createAssistRuntime } = await import('../public/v41/shell/assist-runtime.mjs');

function fakeCtx({ owned = false, subjectInSnapshot = '', visitorSubject = '' } = {}) {
  const loginCalls = [];
  const ctx = {
    $: () => null,
    source: 'share',
    current: '',
    model: { trees: [] },
    visitorAccount: visitorSubject ? { subject: visitorSubject } : null,
    member: { snapshot: () => ({ owned, subject: subjectInSnapshot, writable: false }) },
    loginPrompt: { requireLogin: (opts) => { loginCalls.push(opts); return true; } },
    shellTags: { saveMoments: async () => {} },
  };
  return { ctx, loginCalls };
}

test('#2614 방문 화면: 로그인한 방문자(visitorAccount)는 로그인 안내 없이 판 열기를 시도한다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: false, visitorSubject: 'visitor-1' });
  const runtime = createAssistRuntime(ctx);
  // 게이트를 지나면 실제 판 로딩까지 가는데, 가짜 환경에서는 로딩이 실패할 수 있다 — 안내가 안 떴는지가 이 시험의 뜻이다.
  await runtime.openPanel({ initialContent: { type: 'translate', id: 'x', title: '번역', text: '안녕하세요' } }).catch(() => {});
  assert.equal(loginCalls.length, 0, '로그인한 방문자에는 로그인 안내를 하지 않는다');
});

test('#2614 방문 화면: 손님(visitorAccount 없음)은 종전대로 로그인 안내를 받는다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: false, visitorSubject: '' });
  const runtime = createAssistRuntime(ctx);
  await runtime.openPanel({ initialContent: { type: 'translate', id: 'x', title: '번역', text: '안녕하세요' } });
  assert.equal(loginCalls.length, 1, '손님은 로그인 안내를 받는다');
  assert.equal(loginCalls[0]?.force, true);
});

test('#2614 내 트리 화면: owned 스냅샷이 있으면 종전대로 게이트를 지난다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: true, subjectInSnapshot: 'me-1', visitorSubject: '' });
  ctx.source = 'server';
  const runtime = createAssistRuntime(ctx);
  await runtime.openPanel({}).catch(() => {});
  assert.equal(loginCalls.length, 0, '내 작업공간이 열려 있으면 안내하지 않는다');
});

// #2640 2번: 실제 /api/account 응답에는 subject가 없다(내부 식별자는 응답에 넣지 않는 계약).
// 그래서 방문자 계정 확인은 account가 아니라 /api/subject로 subject를 따로 받아야 한다.
// 이 시험은 계정 응답 모양 그대로({ok:true, subject:null})를 visitorAccount에 넣었을 때
// 게이트가 로그인 안내를 하지 않는지를 본다 — 수정 전에는 여기서 실패해야 한다.
test('#2640 방문 화면: subject 없는 계정 응답 모양이어도 로그인 회원은 판을 연다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: false, visitorSubject: '' });
  // 실제 api 래퍼가 /api/account 응답을 합성한 모양(ok는 HTTP 성공, subject는 payload.subject 없음 → null).
  ctx.visitorAccount = { ok: true, status: 200, subject: null, confirmKind: 'password' };
  const runtime = createAssistRuntime(ctx);
  await runtime.openPanel({ initialContent: { type: 'translate', id: 'x', title: '번역', text: '안녕하세요' } }).catch(() => {});
  assert.equal(loginCalls.length, 0, 'subject가 없어도 계정 확인이 끝난 로그인 회원은 안내를 받지 않는다');
});
