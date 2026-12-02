// 공용 로그인 2단계 대응 시험: 1단계형·2단계형·실패 + 강도 증명(2단계 처리를 지우면 실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fillAuthEmailLogin } from '../tools/postdeploy/auth-login.mjs';
import { createGateLogin } from '../tools/postdeploy/gate-login.mjs';

const AUTH = 'https://auth.padiem.net';
const DONE = 'https://lovetree-4-0.pages.dev/v41/';
const LOGIN = `${AUTH}/login?client_id=lovetree-4-0`;
const PW_STEP = `${AUTH}/login/password?state=abc`;
const noWait = async () => {};

function fakePage(routes, start = LOGIN) {
  let url = start;
  const state = { fills: [], clicks: 0 };
  const current = () => routes[url] || {};
  const locator = (selector) => {
    const loc = {
      count: async () => {
        const route = current();
        if (selector === '#email') return route.email ? 1 : 0;
        if (selector === '#password') return route.password ? 1 : 0;
        if (selector === 'form button[type=submit]') return route.submit === false ? 0 : 1;
        if (selector === '[role=alert], .error, .form-error') return route.alert ? 1 : 0;
        return 0;
      },
      isVisible: async () => (await loc.count()) > 0,
      fill: async (value) => { state.fills.push([selector, value]); },
      first: () => loc,
      click: async () => {
        state.clicks += 1;
        if (current().next) url = current().next;
      },
      innerText: async () => current().alert || '',
    };
    return loc;
  };
  return { page: { url: () => url, locator }, state };
}

test('1단계형: 한 화면에서 이메일·비밀번호를 제출하면 로그인 완료', async () => {
  const { page, state } = fakePage({
    [LOGIN]: { email: true, password: true, next: DONE },
    [DONE]: {},
  });
  const result = await fillAuthEmailLogin(page, 'pw-1step', 'a@b.c', noWait);
  assert.deepEqual(result, { ok: true });
  assert.equal(page.url(), DONE);
  assert.equal(state.clicks, 1);
});

test('2단계형: 이메일 제출 뒤 비밀번호 화면에서 한 번 더 제출해야 로그인 완료', async () => {
  const { page, state } = fakePage({
    [LOGIN]: { email: true, password: true, next: PW_STEP },
    [PW_STEP]: { password: true, next: DONE },
    [DONE]: {},
  });
  const result = await fillAuthEmailLogin(page, 'pw-2step', 'a@b.c', noWait);
  assert.deepEqual(result, { ok: true });
  assert.equal(page.url(), DONE);
  assert.equal(state.clicks, 2);
  assert.ok(state.fills.some(([sel, val]) => sel === '#password' && val === 'pw-2step'));
});

test('2단계형(이메일만 있는 1단계): 비밀번호 화면을 기다려 채운다', async () => {
  const { page, state } = fakePage({
    [LOGIN]: { email: true, next: PW_STEP },
    [PW_STEP]: { password: true, next: DONE },
    [DONE]: {},
  });
  const result = await fillAuthEmailLogin(page, 'pw-email-only', 'a@b.c', noWait);
  assert.deepEqual(result, { ok: true });
  assert.equal(page.url(), DONE);
  assert.equal(state.clicks, 2);
});

test('실패: 비밀번호 화면이 없고 오류 문구가 남으면 실패로 판정', async () => {
  const { page } = fakePage({
    [LOGIN]: { email: true, password: true, alert: '잘못된 인증 정보입니다.' },
  });
  const result = await fillAuthEmailLogin(page, 'wrong', 'a@b.c', noWait);
  assert.equal(result.ok, false);
  assert.match(result.error, /잘못된 인증 정보/);
  assert.match(page.url(), /auth\.padiem\.net/);
});

test('강도 증명: 2단계 처리를 지운 1단계 전용 함수는 2단계에서 로그인 완료에 이르지 못한다', async () => {
  const legacy = async (page, password, emailValue) => {
    const email = page.locator('#email');
    if (!(await email.count())) return false;
    await email.fill(emailValue);
    await page.locator('#password').fill(password);
    await page.locator('form button[type=submit]').first().click();
    if (!/auth\.padiem\.net/.test(page.url())) return { ok: true };
    const text = await page.locator('[role=alert], .error, .form-error').first().innerText().catch(() => '');
    return text ? { ok: false, error: text.trim() } : { ok: true };
  };
  const fixture = () => fakePage({
    [LOGIN]: { email: true, password: true, next: PW_STEP },
    [PW_STEP]: { password: true, next: DONE },
    [DONE]: {},
  });
  const legacyRun = fixture();
  await legacy(legacyRun.page, 'pw', 'a@b.c');
  assert.equal(legacyRun.page.url(), PW_STEP);
  const fixedRun = fixture();
  await fillAuthEmailLogin(fixedRun.page, 'pw', 'a@b.c', noWait);
  assert.equal(fixedRun.page.url(), DONE);
});

// #1923의 26번: 로그인 관문 통과가 다른 함수의 지역 변수(account)를 참조해, 폼 단계에 이르면 ReferenceError로 죽었다.
// 가짜 페이지로 폼 단계까지 실제로 지나가 본다. 이메일·비밀번호는 시험용 가짜 값이다.
function gatePage(startUrl, { chat = false, chatVisible = true } = {}) {
  const state = { url: startUrl, fills: {}, clicks: [] };
  const click = (name) => { state.clicks.push(name); state.url = 'https://target.test/v41/'; };
  const locator = (selector) => ({
    count: async () => (chat ? (selector === '#passwordLoginIdentifier' ? 1 : 0) : (selector === '#email' ? 1 : 0)),
    isVisible: async () => chatVisible,
    fill: async (value) => { state.fills[selector] = value; },
    click: async () => click(selector),
    first: () => ({ click: async () => click(selector) })
  });
  return { state, page: { url: () => state.url, locator } };
}
const gateTarget = new URL('https://target.test/v41/');
const makeGate = () => {
  const gate = { sleeps: 0 };
  gate.login = createGateLogin({
    sessionLoggedIn: async (page) => page.url().startsWith('https://target.test/'),
    sleep: async () => { gate.sleeps += 1; }
  });
  return gate;
};

test('#1923 로그인 관문: 인증 화면의 이메일·비밀번호 칸을 넘겨 받은 값으로 채우고 대상 주소로 돌아오면 성공한다', async () => {
  const { state, page } = gatePage('https://auth.padiem.net/auth/login?next=%2Fv41%2F');
  const result = await makeGate().login(page, { email: 'tester@example.test', password: 'fake-password', target: gateTarget, timeout: 5000 });
  assert.equal(result.ok, true);
  assert.equal(result.lastStep, 'auth:email');
  assert.equal(state.fills['#email'], 'tester@example.test');
  assert.equal(state.fills['#password'], 'fake-password');
  assert.deepEqual(state.clicks, ['form button[type=submit]']);
  assert.ok(!JSON.stringify(result).includes('fake-password'), '결과에 비밀번호가 없다');
});

test('#1923 로그인 관문: 채팅 서비스 로그인 칸에서도 넘겨 받은 이메일을 쓰고, 보이지 않으면 먼저 로그인 단추를 누른다', async () => {
  const { state, page } = gatePage('https://chat.padiem.net/', { chat: true, chatVisible: false });
  const result = await makeGate().login(page, { email: 'tester@example.test', password: 'fake-password', target: gateTarget, timeout: 5000 });
  assert.equal(result.ok, true);
  assert.equal(result.lastStep, 'chat:password');
  assert.equal(state.fills['#passwordLoginIdentifier'], 'tester@example.test');
  assert.equal(state.fills['#passwordLoginPassword'], 'fake-password');
  assert.equal(state.clicks[0], '#authOpen, [data-auth-open], button:has-text("로그인")', '입력칸이 안 보이면 로그인 단추를 먼저 누른다');
});

test('#1923 로그인 관문: 이메일이 없으면 페이지를 건드리지 않고 이유를 돌려주며, 구글 화면·시간 초과도 이유를 적는다', async () => {
  const none = gatePage('https://auth.padiem.net/auth/login');
  const noEmail = await makeGate().login(none.page, { email: '', password: 'fake-password', target: gateTarget, timeout: 5000 });
  assert.equal(noEmail.ok, false);
  assert.match(noEmail.reason, /이메일이 없어/);
  assert.deepEqual(none.state.fills, {});
  const google = await makeGate().login(gatePage('https://accounts.google.com/o/oauth2').page, { email: 'tester@example.test', password: 'fake-password', target: gateTarget, timeout: 5000 });
  assert.deepEqual([google.ok, google.reason], [false, 'Google OAuth 화면이 나와 멈춤']);
  const stuck = await makeGate().login(gatePage('https://other.test/nowhere').page, { email: 'tester@example.test', password: 'fake-password', target: gateTarget, timeout: 30 });
  assert.equal(stuck.ok, false);
  assert.match(stuck.reason, /로그인 완료 대기 시간 초과 \(https:\/\/other\.test\/nowhere\)/);
});
