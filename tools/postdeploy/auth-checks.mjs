import { DEFAULT_EMAILS, ledgerEmail, accountSecretKeys, normaliseAccount } from './accounts.mjs';
import { fillAuthEmailLogin } from './auth-login.mjs';
import { createGateLogin } from './gate-login.mjs';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { isIgnorableConsoleError } from './console-report.mjs';
import { BROWSER_CHANNEL, launch, sleep } from './browser-runtime.mjs';
import { record } from './result-report.mjs';
import { settingsEntry } from './screen-action-checks.mjs';

// 실행 입구가 가진 미리보기 상태를 로그인 확인 함수로 전달한다.
export function createAuthChecks(sessionLoggedIn) {
  const AUTO_LOGIN_EMAIL = DEFAULT_EMAILS['01'];

  async function readSecret(key, secretsPath) {
    const fs = await import('node:fs');
    try {
      const lines = fs.readFileSync(secretsPath, 'utf8').split(/\r?\n/);
      const line = lines.find((l) => l.startsWith(`${key}=`));
      if (!line) return { ok: false, reason: 'missing-key' };
      const value = line.slice(key.length + 1);
      return value ? { ok: true, value } : { ok: false, reason: 'empty-value' };
    } catch (error) {
      return { ok: false, reason: String(error && error.message ? error.message : error) };
    }
  }

  // 실제 주소가 비밀값에 없으면 저장소 밖 대장에서 읽는다(경로 환경 변수가 없으면 멈춤).
  async function resolveAccount(account, secretsPath) {
    const keys = accountSecretKeys(account);
    const found = await readSecret(keys.email, secretsPath);
    const email = found.ok ? found.value.trim() : ledgerEmail(account);
    return { account: normaliseAccount(account), email, emailKey: keys.email, emailSource: found.ok ? 'secrets' : 'ledger', passwordKey: keys.password };
  }

  // 실행마다 한 번만 계정을 정한다(번호 → .secrets 키 → 값). 값은 로그에 쓰지 않는다.
  let accountCache = null;
  async function accountOf(opts) {
    if (!accountCache || accountCache.key !== opts.account + '|' + opts.secrets) {
      accountCache = { key: opts.account + '|' + opts.secrets, value: await resolveAccount(opts.account, opts.secrets) };
    }
    return accountCache.value;
  }

  async function accountPassword(opts) {
    const account = await accountOf(opts);
    return readSecret(account.passwordKey, opts.secrets);
  }

  async function fillChatPasswordLogin(page, password, emailValue = AUTO_LOGIN_EMAIL) {
    const identifier = page.locator('#passwordLoginIdentifier');
    if (!(await identifier.count())) return false;
    const visible = await identifier.isVisible().catch(() => false);
    if (!visible) {
      await page.locator('#authOpen, [data-auth-open], button:has-text("로그인")').first().click({ timeout: 3000 }).catch(() => {});
      await sleep(800);
    }
    await identifier.fill(emailValue).catch(() => {});
    await page.locator('#passwordLoginPassword').fill(password).catch(() => {});
    await page.locator('#passwordLoginSubmit').click({ timeout: 5000 }).catch(() => {});
    await sleep(2500);
    const error = await page.locator('#passwordLoginError').innerText().catch(() => '');
    return error ? { ok: false, error: error.trim() } : { ok: true };
  }

  async function autoLogin(page, opts, target, browserConsole) {
    const account = await accountOf(opts);
    const secret = await accountPassword(opts);
    if (!secret.ok) {
      record('auto-login-secrets', 'auth', 'warn', `시험 계정 ${account.account} 비밀번호 원천을 읽지 못함 (${account.passwordKey} @ ${opts.secrets}): ${secret.reason}`);
      return false;
    }
    if (!account.email) {
      record('auto-login-secrets', 'auth', 'warn', `시험 계정 ${account.account} 이메일이 .secrets에 없음 (${account.emailKey}) — 대표님이 계정을 만든 뒤 값을 넣어 주세요`);
      return false;
    }

    if (await sessionLoggedIn(page, opts.timeout)) {
      record('auto-login', 'auth', 'pass', `이미 로그인된 세션을 재사용 (계정 ${account.account})`);
      return true;
    }

    const href = await page.getAttribute('#account-entry', 'href').catch(() => null);
    const loginUrl = new URL(href || '/auth/login?next=%2Fv41%2F', target.href).href;
    const navRes = await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch((error) => {
      record('auto-login-nav', 'auth', 'warn', `로그인 시작 주소 접속 실패: ${error.message}`);
      return null;
    });
    if (navRes && navRes.status() >= 400) {
      record('auto-login-nav', 'auth', 'warn', `로그인 시작 주소 응답 ${navRes.status()} — 공용 로그인 중계가 준비되지 않았을 수 있음`);
      return false;
    }

    const deadline = Date.now() + opts.timeout;
    let attempts = 0;
    let lastStep = '';
    while (Date.now() < deadline) {
      const current = page.url();
      if (current.startsWith(target.origin) && (await sessionLoggedIn(page, opts.timeout))) {
        if (new URL(current).pathname !== new URL(target.href).pathname) {
          await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
        }
        await page.waitForSelector('#community-menu', { timeout: opts.timeout }).catch(() => {});
        browserConsole.clear();
        record('auto-login', 'auth', 'pass', `시험 계정 ${account.account} 로그인 완료 (${lastStep || 'redirect'})`);
        return true;
      }
      if (/accounts\.google\.com/.test(current)) {
        record('auto-login', 'auth', 'fail', 'Google OAuth 화면이 나와서 입력하지 않고 멈춤 — PADIEM 자체 비밀번호 폼만 사용');
        return false;
      }
      if (/auth\.padiem\.net/.test(current)) {
        if (lastStep !== 'auth:email') {
          if (await page.locator('#email').count()) {
            const result = await fillAuthEmailLogin(page, secret.value, account.email).catch((error) => ({ ok: false, error: error.message }));
            lastStep = 'auth:email';
            if (result && result.ok === false && result.error) {
              record('auto-login', 'auth', 'fail', `이메일 로그인 실패: ${result.error}`);
              return false;
            }
            await sleep(2000);
            continue;
          }
        }
        if (await page.locator('#password').count() && !/accounts\.google\.com/.test(current)) {
          const result = await fillAuthEmailLogin(page, secret.value, account.email).catch((error) => ({ ok: false, error: error.message }));
          lastStep = lastStep || 'auth:email';
          if (result && result.ok === false && result.error) {
            record('auto-login', 'auth', 'fail', `이메일 로그인 실패: ${result.error}`);
            return false;
          }
          await sleep(2000);
          continue;
        }
        await sleep(1000);
        continue;
      }
      if (/chat\.padiem\.net/.test(current)) {
        if (await page.locator('#passwordLoginIdentifier').count()) {
          const result = await fillChatPasswordLogin(page, secret.value, account.email).catch((error) => ({ ok: false, error: error.message }));
          lastStep = 'chat:password';
          if (result && result.ok === false && result.error) {
            record('auto-login', 'auth', 'fail', `공용 로그인 거절: ${result.error}`);
            return false;
          }
          await sleep(2000);
          continue;
        }
        await sleep(1000);
        continue;
      }
      attempts += 1;
      if (attempts === 1) {
        const status = await page.locator('body').innerText().catch(() => '');
        if (/503|unavailable|service/i.test(status) && !/로그인/.test(status)) {
          record('auto-login', 'auth', 'warn', '로그인 중계가 응답하지 않아 자동 로그인을 못 함(503 가능)');
          return false;
        }
      }
      await sleep(800);
    }
    record('auto-login', 'auth', 'warn', `시간 안에 로그인 완료를 확인하지 못함 (마지막 단계: ${lastStep || '없음'})`);
    return false;
  }

  // 로그인 흐름 자동 검사(2026-11-08 보완 3판, --auth-flows). 각 경로는 빈 프로필의 새 context에서 시작한다.
  // 비밀번호는 .secrets에서 읽어 폼에만 넣고 로그·리포트에 남기지 않는다.
  // 로그인 관문 통과는 gate-login.mjs. 이메일은 부르는 쪽이 계정(accountOf)에서 읽어 다섯째 인자로 넘긴다(#1923의 26번).
  const gateLogin = createGateLogin({ sessionLoggedIn, sleep });
  const completeGateLogin = (page, password, target, timeout, email) => gateLogin(page, { email, password, target, timeout });

  const flowVisibleFrame = (page) => page.frames().filter((frame) => frame !== page.mainFrame() && !frame.url().startsWith('about:')).pop();
  const flowState = (page) => page.evaluate(() => ({
    href: location.href,
    search: location.search,
    hash: location.hash,
    path: location.pathname,
    member: document.body.dataset.member || '',
    treeCount: Number(document.body.dataset.treeCount || 0) || 0,
    entryVisible: (() => { const node = document.getElementById('account-entry'); return !!node && !node.hidden && node.getClientRects().length > 0; })(),
    avatarVisible: (() => { const node = document.getElementById('account-avatar'); return !!node && !node.hidden && node.getClientRects().length > 0; })(),
    theme: document.documentElement.dataset.ltTheme || document.documentElement.getAttribute('data-lt-theme') || ''
  })).catch(() => ({}));

  // 계정 메뉴를 열고 "로그아웃"을 누른다. 팝오버가 늦게 열려 클릭이 빗나가는 경우가 있어 재시도한다.
  async function logoutViaAccountMenu(page, timeout) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await page.click('#account-avatar', { timeout: 5000 }).catch(() => {});
      const popover = page.locator('#account-popover');
      await popover.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
      const logout = page.locator('#account-logout');
      if (await logout.count().catch(() => 0)) {
        await logout.click({ timeout: 4000 }).catch(() => {});
        await sleep(3500);
        const member = await page.evaluate(() => document.body.dataset.member || '').catch(() => '');
        if (member !== 'in') return { ok: true, attempts: attempt + 1 };
        // 팝오버가 열린 채 남아 있으면 닫고 다시 시도한다.
        await page.keyboard.press('Escape').catch(() => {});
        await sleep(600);
      } else {
        await sleep(800);
      }
    }
    const member = await page.evaluate(() => document.body.dataset.member || '').catch(() => '');
    return { ok: member !== 'in', attempts: 3, member };
  }

  async function runAuthFlows(target, opts, stamp) {
    const account = await accountOf(opts);
    const secret = await accountPassword(opts);
    if (!secret.ok) {
      record('auth-flows', 'auth-flows', 'warn', `시험 계정 ${account.account} 비밀번호 원천(${account.passwordKey})을 읽지 못해 로그인 흐름 검사를 건너뜀 (${secret.reason})`);
      return { createdTrees: 0 };
    }
    if (!account.email) {
      record('auth-flows', 'auth-flows', 'warn', `시험 계정 ${account.account} 이메일이 .secrets에 없어 로그인 흐름 검사를 건너뜀 (${account.emailKey})`);
      return { createdTrees: 0 };
    }
    const browser = await chromium.launch({
      channel: BROWSER_CHANNEL,
      headless: opts.headless,
      args: ['--disable-blink-features=AutomationControlled', '--no-first-run', '--no-default-browser-check']
    });
    let createdTrees = 0;
    const restoreNavigation = new WeakSet();
    const withFlow = async (name, run) => {
      const started = Date.now();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
      const page = await context.newPage();
      const errors = [];
      const badResponses = [];
      const dialogs = [];
      const notFound = [];
      const initiators = new Map();
      const safeUrl = (url) => { try { const u = new URL(url); return u.origin + u.pathname; } catch { return ''; } };
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      cdp.on('Network.requestWillBeSent', ({ request, initiator }) => {
        const frames = initiator?.stack?.callFrames || [];
        initiators.set(safeUrl(request.url), {
          type: initiator?.type || '',
          source: safeUrl(initiator?.url || ''),
          line: initiator?.lineNumber ?? null,
          stack: frames.slice(0, 4).map((f) => ({ url: safeUrl(f.url), line: f.lineNumber, function: f.functionName }))
        });
      });
      page.on('response', (response) => {
        if (response.status() === 404) notFound.push({
          url: safeUrl(response.url()), resourceType: response.request().resourceType(),
          initiator: initiators.get(safeUrl(response.url())) || null
        });
      });
      page.on('pageerror', (error) => errors.push(error.message.slice(0, 120)));
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const location = message.location();
        const url = location.url ? location.url.split(/[?#]/)[0] : '';
        errors.push(message.text().slice(0, 120) + (url ? ' [' + url + ':' + location.lineNumber + ']' : ''));
      });
      page.on('response', (response) => {
        if (response.status() >= 400 && !/favicon|analytics|gtag/.test(response.url())) {
          badResponses.push(`${response.status()} ${response.url().split(/[?#]/)[0]}`);
        }
      });
      // 흐름 중 뜨는 확인창은 메시지만 남기고 기본 동작(취소)을 유지한다. 정리 단계에서만 수락한다.
      page.on('dialog', (dialog) => {
        dialogs.push(dialog.type() + ': ' + dialog.message().slice(0, 80));
        if (dialog.type() === 'beforeunload' && restoreNavigation.has(page)) dialog.accept().catch(() => {});
        else dialog.dismiss().catch(() => {});
      });
      let result = { ok: false, detail: '실행 전 중단' };
      try {
        result = await run(page, context);
      } catch (error) {
        result = { ok: false, detail: `예외: ${error.message.slice(0, 160)}` };
      } finally {
        const durationMs = Date.now() - started;
        const problem = errors.filter((text) => !isIgnorableConsoleError(text));
        if (result.ok && problem.length) {
          result = { ...result, ok: false, detail: `${result.detail} / 콘솔 오류 ${problem.length}건: ${problem[0]}${badResponses.length ? ` [실패 응답 ${badResponses.slice(0, 3).join(' | ')}]` : ''}` };
        }
        await page.screenshot({ path: path.join(opts.out, `${stamp}-${name}.png`) }).catch(() => {});
        const status = result.status || (result.ok ? 'pass' : 'fail');
        record(name, 'auth-flows', status, `${result.detail} (${(durationMs / 1000).toFixed(1)}초)`, {
          durationMs,
          steps: result.steps || null,
          diagnostics: { ...result.diagnostics, shell: await page.evaluate(() => ({ member: document.body.dataset.member || '', treeCount: document.body.dataset.treeCount || '' })).catch(() => ({})), frames: page.frames().map((frame) => frame.url().split(/[?#]/)[0]) },
          dialogs: dialogs.length ? dialogs : null,
          consoleErrors: problem,
          notFound,
          badResponses: badResponses.length ? badResponses.slice(0, 6) : null
        });
        await context.close().catch(() => {});
      }
      return result;
    };

    const openShell = async (page, hash = '') => {
      await page.goto(target.href + hash, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
      await page.waitForSelector('#community-menu', { timeout: opts.timeout }).catch(() => {});
      await sleep(2500);
    };
    const loginWithAccountEntry = async (page) => {
      await openShell(page);
      const href = await page.getAttribute('#account-entry', 'href').catch(() => null);
      if (!href) return { ok: false, reason: '로그인 링크(#account-entry)를 찾지 못함' };
      await page.goto(new URL(href, target.href).href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
      const result = await completeGateLogin(page, secret.value, target, opts.timeout, account.email);
      await sleep(2000);
      return result;
    };
    const createTree = async (page, steps) => {
      const state = await flowState(page);
      if (state.treeCount > 0) return true;
      await page.click('#write-menu', { timeout: 5000 }).catch(() => {});
      await sleep(3500);
      const frame = page.frames().find((item) => /first-journey/.test(item.url()) && item !== page.mainFrame());
      if (!frame) { steps?.push('첫 여정 화면을 찾지 못함'); return false; }
      await frame.locator('#subject').fill('레인4 흐름 검사 트리').catch(() => {});
      await frame.locator('#primary').click({ timeout: 5000 }).catch(() => {});
      await sleep(1800);
      await frame.locator('#url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ').catch(() => {});
      await sleep(1200);
      for (let i = 0; i < 4; i += 1) {
        await frame.locator('#primary').click({ timeout: 5000 }).catch(() => {});
        await sleep(2000);
      }
      await openShell(page);
      const after = await flowState(page);
      steps?.push(`첫 여정으로 트리 생성 → treeCount=${after.treeCount}`);
      return after.treeCount > 0;
    };
    const watchRequests = (targetPage, label, log) => {
      targetPage.on('response', (response) => {
        const request = response.request();
        const url = response.url();
        const isPost = request.method() !== 'GET' && request.method() !== 'HEAD';
        if (isPost || /logout|auth|workspace|session/.test(url)) {
          log.push({ tab: label, method: request.method(), path: url.replace(/^https:\/\/[^/]+/, '').split('?')[0], status: response.status() });
        }
      });
    };
    const sessionStatus = (page) => page.evaluate(async () => {
      try {
        const response = await fetch('/api/workspace?features=bound-writes', { credentials: 'include', headers: { accept: 'application/json' } });
        return response.status;
      } catch (error) { return `error:${error.message.slice(0, 40)}`; }
    }).catch(() => 'error');
    const openEditor = async (page) => {
      await page.click('#write-menu', { timeout: 5000 }).catch(() => {});
      await sleep(2500);
      // #425: 순간 추가 한 창(#write-panel).
      return page.evaluate(() => !!document.getElementById('write-panel')?.open).catch(() => false);
    };
    const fillMoment = (page, title) => page.evaluate((value) => {
      window.__lt41AuthRequired = window.__lt41AuthRequired || 0;
      if (!window.__lt41Watch) {
        window.__lt41Watch = true;
        window.addEventListener('lovetree-auth-required', () => { window.__lt41AuthRequired += 1; });
      }
      const form = document.getElementById('moment-form');
      form.elements.title.value = value;
      form.elements.date.value = new Date().toISOString().slice(0, 10);
      form.elements.title.dispatchEvent(new Event('input', { bubbles: true }));
    }, title).catch(() => {});

    try {
      // A2-1 먼저: 빈 계정 기대값(트리 0). 뒤 검사들이 트리를 만들기 때문에 순서가 중요하다.
      await withFlow('flow-status-a2-shelf-intent-empty', async (page) => {
        await openShell(page);
        // #380 2번: nav의 내 책장 탭은 없어졌다(트리 ▾ 드롭다운 맨 아래로). 로그아웃 상태의 들어가는 길은 좁은 폭 접기 메뉴다.
        await page.setViewportSize({ width: 390, height: 844 }).catch(() => {});
        await page.click('#mobile-more', { timeout: 5000 }).catch(() => {});
        await page.locator('#header-overflow button').filter({ hasText: '내 트리 전체 보기' }).click({ timeout: 5000 }).catch(() => {});
        await sleep(2500);
        const loginUrl = page.url();
        const wentToLogin = new URL(loginUrl).host !== target.host || /\/auth\/login|\/login\?client_id=/.test(loginUrl);
        if (!wentToLogin) return { ok: false, detail: `내 트리 전체 보기 클릭이 로그인으로 이어지지 않음 (${loginUrl})` };
        const login = await completeGateLogin(page, secret.value, target, opts.timeout, account.email);
        if (!login.ok) return { ok: false, detail: `로그인 실패: ${login.reason}` };
        await sleep(5000);
        const state = await flowState(page);
        const empty = await page.evaluate(() => {
          const node = document.getElementById('empty');
          const heading = node?.querySelector('h1, h2, strong');
          return { visible: !!node && !node.hidden && node.getClientRects().length > 0, text: (heading?.textContent || '').trim().slice(0, 40) };
        }).catch(() => ({}));
        const apiCount = await page.evaluate(async () => {
          const response = await fetch('/api/workspace?features=bound-writes', { credentials: 'include' });
          if (!response.ok) return null;
          const data = await response.json();
          const state = data?.state || data;
          return Array.isArray(state?.trees) ? state.trees.length : null;
        }).catch(() => null);
        const ok = apiCount === 0 && /#(?:my\/)?shelf(?:[?]|$)/.test(state.hash || '') && empty.visible;
        return { ok, detail: ok
          ? `트리 0 계정: 복귀 ${state.hash} · #empty 보임("${empty.text}")`
          : `트리 0 계정 기대값 불일치: API trees=${apiCount} hash=${state.hash || ''} #empty=${empty.visible} frame=${flowVisibleFrame(page)?.url() || ''}` };
      });

      // A1: 로그인 복귀 주소에 ?intent= 없음 + 새 트리 흐름이 첫 여정을 한 번만 연다.
      await withFlow('flow-status-a1-login-return', async (page) => {
        const steps = [];
        const login = await loginWithAccountEntry(page);
        if (!login.ok) return { ok: false, detail: `로그인 실패: ${login.reason}`, steps };
        const after = await flowState(page);
        steps.push(`복귀: path=${after.path} search=${after.search || '(없음)'} hash=${after.hash || '(없음)'}`);
        if (/intent=/.test(after.search || '')) return { ok: false, detail: `복귀 주소에 ?intent= 가 남아 있음 (${after.search})`, steps };
        await page.click('#write-menu', { timeout: 5000 }).catch(() => {});
        await sleep(3000);
        const journey = await flowState(page);
        const openedFirst = /#journey\/0\d/.test(journey.hash || '');
        steps.push(`새 트리: hash=${journey.hash || '(없음)'}`);
        if (openedFirst) createdTrees += 1;
        if (!openedFirst) return { ok: false, detail: `새 트리 흐름이 첫 여정을 열지 않음 (hash=${journey.hash || ''})`, steps };
        await page.reload({ waitUntil: 'domcontentloaded' });
        await sleep(3500);
        const reloaded = await flowState(page);
        const again = /#journey\/0\d/.test(reloaded.hash || '');
        steps.push(`새로고침: hash=${reloaded.hash || '(없음)'} 재진입=${again}`);
        return { ok: true, detail: again ? '복귀 주소에 intent 없음 · 새로고침 뒤에도 첫 여정 1회' : '복귀 주소에 intent 없음 · 첫 여정 1회', steps };
      });

      // A2-2: 트리 있는 계정 — 복귀하면 보이는 iframe이 내 책장. (A1이 만든 트리를 그대로 쓴다)
      await withFlow('flow-status-a2-shelf-intent-tree', async (page) => {
        // Prepare the account elsewhere so journey/sessionStorage state cannot consume the shelf intent.
        const setupContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' });
        try {
          const setupPage = await setupContext.newPage();
          const loginFirst = await loginWithAccountEntry(setupPage);
          if (!loginFirst.ok) return { ok: false, detail: '트리 준비 로그인 실패: ' + loginFirst.reason };
          if (!(await createTree(setupPage, []))) return { ok: false, detail: '검사용 트리를 만들지 못함' };
          const serverCount = await setupPage.evaluate(async () => {
            const response = await fetch('/api/workspace?features=bound-writes', { credentials: 'include' });
            if (!response.ok) return null;
            const data = await response.json();
            return (data?.state?.trees || data?.trees || []).length;
          });
          if (!(serverCount > 0)) return { ok: false, detail: '준비한 트리의 서버 저장 확인 실패' };
        } finally {
          await setupContext.close();
        }
        await openShell(page);
        // #380 2번: 같은 클릭 흐름을 접기 메뉴의 "내 트리 전체 보기"로 검사한다(로그아웃 상태).
        await page.setViewportSize({ width: 390, height: 844 }).catch(() => {});
        await page.click('#mobile-more', { timeout: 5000 }).catch(() => {});
        await page.locator('#header-overflow button').filter({ hasText: '내 트리 전체 보기' }).click({ timeout: 5000 }).catch(() => {});
        await sleep(2500);
        const loginUrl = page.url();
        const wentToLogin = new URL(loginUrl).host !== target.host || /\/auth\/login|\/login\?client_id=/.test(loginUrl);
        if (!wentToLogin) return { ok: false, detail: '트리 있는 계정의 내 트리 전체 보기 클릭이 로그인으로 이어지지 않음' };
        if (wentToLogin) {
          const login2 = await completeGateLogin(page, secret.value, target, opts.timeout, account.email);
          if (!login2.ok) return { ok: false, detail: `로그인 실패: ${login2.reason}` };
        }
        await page.waitForFunction(() => document.body.dataset.member === 'in' && Number(document.body.dataset.treeCount) > 0, null, { timeout: opts.timeout });
        await page.waitForFunction(() => /track32-bookshelf/.test(([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'))?.contentDocument?.URL || ''), null, { timeout: opts.timeout });
        let frame = flowVisibleFrame(page);
        let state = await flowState(page);
        let shelf = /track32-bookshelf/.test(frame?.url() || '');
        if (!shelf && /#(?:my\/)?shelf(?:[?]|$)/.test(state.hash || '')) {
          await sleep(5000);
          frame = flowVisibleFrame(page);
          state = await flowState(page);
          shelf = /track32-bookshelf/.test(frame?.url() || '');
        }
        return { ok: shelf, detail: shelf
          ? `트리 ${state.treeCount}개 계정: 복귀 후 내 책장 iframe 열림`
          : `트리 ${state.treeCount}개 계정인데 내 책장이 열리지 않음 (hash=${state.hash || ''} frame=${frame?.url() || ''})` };
      });

      // A3: 정원 테마 유지
      await withFlow('flow-status-a3-garden-theme', async (page, context) => {
        await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'garden'); } catch {} });
        await openShell(page);
        const href = await page.getAttribute('#account-entry', 'href');
        await page.goto(new URL(href, target.href).href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
        const loginUrl = page.url();
        const hasTheme = /lt_theme=garden/.test(loginUrl);
        const login = await completeGateLogin(page, secret.value, target, opts.timeout, account.email);
        if (!login.ok) return { ok: false, detail: `로그인 실패: ${login.reason} (로그인 주소 lt_theme=${hasTheme})` };
        await sleep(3000);
        const state = await flowState(page);
        const ok = hasTheme && state.theme === 'garden';
        return { ok, detail: ok ? '로그인 화면 lt_theme=garden · 복귀 화면 data-lt-theme=garden' : `로그인 주소 lt_theme=${hasTheme} / 복귀 테마="${state.theme}"` };
      });

      // H1: 로그아웃 → 첫 화면·로그인 버튼 보임·아바타 숨김
      await withFlow('flow-status-h1-logout', async (page) => {
        const login = await loginWithAccountEntry(page);
        if (!login.ok) return { ok: false, detail: `로그인 실패: ${login.reason}` };
        const logout = await logoutViaAccountMenu(page, opts.timeout);
        await sleep(1500);
        const state = await flowState(page);
        const home = /#home$/.test(state.href) || /\/v41\/$/.test(state.href);
        if (!logout.ok) return { ok: false, detail: `로그아웃 클릭이 3회 모두 먹히지 않음 (member=${logout.member || state.member})`, steps: [`시도 ${logout.attempts}회`] };
        const ok = state.entryVisible && !state.avatarVisible && (home || state.member === 'out');
        return { ok, detail: ok ? `로그아웃 뒤 첫 화면 · 로그인 버튼 보임 · 아바타 숨김 (${state.hash || state.path})` : `로그아웃 뒤 상태: 로그인 버튼=${state.entryVisible} 아바타=${state.avatarVisible} href=${state.href}` };
      });

      // H2-a(진단): 원래 순서 — 탭 A에 먼저 입력한 뒤 탭 B 로그아웃. 미저장 보호 안내가 뜨는지 사실만 남긴다.
      await withFlow('flow-status-h2-protection-notice', async (page, context) => {
        const steps = [];
        const diagnostics = {};
        const login = await loginWithAccountEntry(page);
        if (!login.ok) return { ok: false, detail: `로그인 실패: ${login.reason}`, steps };
        const made = await createTree(page, steps);
        if (made) createdTrees += 1;
        await openShell(page);
        if (!(await openEditor(page))) return { ok: false, detail: '탭 A에서 편집기가 열리지 않음', steps };
        await fillMoment(page, '미저장 보호 확인용 입력');
        const tabB = await context.newPage();
        await tabB.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
        await tabB.waitForSelector('#account-avatar', { timeout: opts.timeout }).catch(() => {});
        await sleep(2500);
        const logoutB = await logoutViaAccountMenu(tabB, opts.timeout);
        await sleep(1500);
        const bState = await flowState(tabB);
        const notice = await tabB.evaluate(() => {
          const picks = ['#save-feedback', '#settings-feedback', '#toast', '#account-notice', '#notice'];
          return picks.map((id) => ({ id, text: (document.getElementById(id)?.textContent || '').trim().slice(0, 80), hidden: document.getElementById(id)?.hidden })).filter((row) => row.text);
        }).catch(() => []);
        diagnostics.tabBMember = bState.member;
        diagnostics.notices = notice;
        diagnostics.sessionStatus = await sessionStatus(page);
        steps.push(`탭 B 로그아웃 시도 뒤 member=${bState.member} · 세션 확인=${diagnostics.sessionStatus}`);
        steps.push(`탭 B 안내: ${notice.map((row) => `${row.id}="${row.text}"`).join(' / ') || '(없음)'}`);
        await tabB.close().catch(() => {});
        return { ok: true, detail: bState.member === 'in' ? '미저장 보호 동작 확인(로그아웃 안 됨)' : '탭 B 로그아웃이 그대로 진행됨(보호 안내 없음)', steps, diagnostics };
      });

      // H2-b(본 검사): 탭 A는 편집기만(입력 전) → 탭 B 로그아웃 → 401 → 탭 A 입력·저장 → 만료 안내·보존·임시 키 → 재로그인 복원 → 다시 시도
      await withFlow('flow-status-h2-expiry-restore', async (page, context) => {
        const steps = [];
        const diagnostics = {};
        const requests = [];
        watchRequests(page, 'A', requests);
        const login = await loginWithAccountEntry(page);
        if (!login.ok) return { ok: false, detail: `로그인 실패: ${login.reason}`, steps };
        const made = await createTree(page, steps);
        if (made) createdTrees += 1;
        await openShell(page);
        const withTree = await flowState(page);
        steps.push(`트리 ${withTree.treeCount}개`);
        if (withTree.treeCount < 1) return { ok: false, detail: '트리가 없어 만료 시나리오를 만들 수 없음', steps };
        // 탭 A: 편집기만 연다(입력은 로그아웃 뒤에).
        if (!(await openEditor(page))) return { ok: false, detail: '탭 A에서 편집기가 열리지 않아 저장 시나리오를 만들 수 없음', steps };
        steps.push('탭 A 편집기 열어 둠(입력 전)');
        const tabB = await context.newPage();
        watchRequests(tabB, 'B', requests);
        diagnostics.sameContext = tabB.context() === page.context();
        await tabB.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
        await tabB.waitForSelector('#account-avatar', { timeout: opts.timeout }).catch(() => {});
        await sleep(2500);
        const logoutB = await logoutViaAccountMenu(tabB, opts.timeout);
        await sleep(1500);
        const bState = await flowState(tabB);
        steps.push(`탭 B 로그아웃 시도 ${logoutB.attempts}회`);
        diagnostics.tabBMember = bState.member || 'out';
        diagnostics.tabBMessages = await tabB.evaluate(() => ['#save-feedback', '#settings-feedback', '#toast', '#account-notice'].map((id) => ({ id, text: (document.getElementById(id)?.textContent || '').trim().slice(0, 60) })).filter((row) => row.text)).catch(() => []);
        diagnostics.cookieNames = (await context.cookies(target.href).catch(() => [])).map((cookie) => cookie.name).sort();
        diagnostics.sessionStatus = await sessionStatus(page);
        diagnostics.tabAMember = (await flowState(page)).member || '';
        steps.push(`탭 B 로그아웃 뒤: member=${diagnostics.tabBMember} · 쿠키 이름=[${diagnostics.cookieNames.join(',')}] · 탭 A 세션 확인=${diagnostics.sessionStatus} (탭 A member=${diagnostics.tabAMember})`);
        if (diagnostics.tabBMessages.length) steps.push(`탭 B 안내: ${diagnostics.tabBMessages.map((row) => `${row.id}="${row.text}"`).join(' / ')}`);
        await tabB.close().catch(() => {});
        if (diagnostics.sessionStatus !== 401) {
          return { status: 'warn', detail: `탭 B 로그아웃 뒤 세션 확인이 ${diagnostics.sessionStatus} — 401이 아니라 만료 시나리오를 태울 수 없음 (탭 B member=${diagnostics.tabBMember})`, steps, diagnostics };
        }
        // 탭 A: 입력 후 저장 → 만료 안내·입력 보존·임시 키
        const momentTitle = `만료 검사 순간 ${stamp}`;
        await fillMoment(page, momentTitle);
        await sleep(400);
        await page.evaluate(() => document.getElementById('moment-form').requestSubmit());
        await sleep(4500);
        const afterSave = await page.evaluate(() => ({
          feedback: document.getElementById('save-feedback')?.hidden === false,
          message: (document.getElementById('save-message')?.textContent || '').slice(0, 80),
          title: document.getElementById('moment-form')?.elements?.title?.value || '',
          authRequired: window.__lt41AuthRequired || 0,
          keys: Object.keys(sessionStorage).filter((key) => key.startsWith('lovetree.v41.pending-write:'))
        })).catch(() => ({}));
        diagnostics.authRequiredEvents = afterSave.authRequired;
        diagnostics.pendingKeys = afterSave.keys?.length || 0;
        diagnostics.requests = requests.slice(0, 12);
        steps.push(`탭 A 저장: 안내줄=${afterSave.feedback} 이벤트=${afterSave.authRequired} 임시 키=${afterSave.keys?.length || 0} 입력 보존="${afterSave.title}"`);
        const expiredOk = afterSave.feedback && (afterSave.keys?.length || 0) > 0 && afterSave.title === momentTitle;
        if (!expiredOk) {
          return { ok: false, detail: `만료 처리 미동작: 안내=${afterSave.feedback} 이벤트=${afterSave.authRequired} 임시 키=${afterSave.keys?.length || 0}`, steps, diagnostics };
        }
        // 재로그인 → 새로고침 → 복원 안내 → 다시 시도 → 성공·임시 키 삭제
        // Follow the offered new-window login; navigating the dirty editor is cancelled by beforeunload.
        const [reloginPage] = await Promise.all([
          page.waitForEvent('popup', { timeout: opts.timeout }),
          page.locator('#save-actions button', { hasText: '새 창에서 로그인' }).click({ timeout: 5000 })
        ]);
        watchRequests(reloginPage, 'relogin', requests);
        let again = await completeGateLogin(reloginPage, secret.value, target, opts.timeout, account.email);
        await reloginPage.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: opts.timeout }).catch(() => {});
        const member = (await flowState(reloginPage)).member;
        diagnostics.reloginMember = member;
        if (!again.ok && member === 'in') {
          diagnostics.reloginFallbackUsed = true;
          again = { ok: true };
        }
        await reloginPage.close().catch(() => {});
        if (!again.ok || member !== 'in') return { ok: false, detail: '재로그인 실패: ' + (again.reason || 'member=' + member), steps, diagnostics };
        // Only after the pending draft was verified, accept the original tab's reload warning.
        restoreNavigation.add(page);
        try {
          await page.reload({ waitUntil: 'domcontentloaded', timeout: opts.timeout });
          await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: opts.timeout });
          await page.locator('#save-actions button', { hasText: '다시 시도' }).waitFor({ state: 'visible', timeout: opts.timeout });
        } finally {
          restoreNavigation.delete(page);
        }
        const restored = await page.evaluate(() => ({
          message: (document.getElementById('save-message')?.textContent || '').slice(0, 80),
          actions: [...(document.getElementById('save-actions')?.querySelectorAll('button') || [])].map((b) => (b.textContent || '').trim())
        })).catch(() => ({}));
        steps.push(`복원 안내="${restored.message}" 버튼=${(restored.actions || []).join('/') || '없음'}`);
        const retry = page.locator('#save-actions button', { hasText: '다시 시도' });
        if (!(await retry.count().catch(() => 0))) return { ok: false, detail: `복원 뒤 "다시 시도" 버튼이 없음 (안내="${restored.message}")`, steps, diagnostics };
        const savedResponse = page.waitForResponse((response) =>
          new URL(response.url()).pathname === '/api/workspace' && response.request().method() === 'PUT',
          { timeout: opts.timeout }).catch(() => null);
        await retry.first().click({ timeout: 5000 });
        const saved = await savedResponse;
        diagnostics.retryStatus = saved?.status() ?? null;
        await page.waitForFunction(() => !Object.keys(sessionStorage).some((key) => key.startsWith('lovetree.v41.pending-write:')),
          null, { timeout: opts.timeout }).catch(() => {});
        diagnostics.serverSaved = await page.evaluate(async (title) => {
          const response = await fetch('/api/workspace?features=bound-writes', { credentials: 'include' });
          if (!response.ok) return false;
          const data = await response.json();
          return (data?.state?.trees || data?.trees || []).some((tree) => tree.moments?.some((moment) => moment.title === title));
        }, momentTitle).catch(() => false);
        const final = await page.evaluate(() => ({
          toast: (document.getElementById('toast')?.textContent || '').slice(0, 60),
          keys: Object.keys(sessionStorage).filter((key) => key.startsWith('lovetree.v41.pending-write:')).length,
          dirty: document.getElementById('write-menu')?.textContent || ''
        })).catch(() => ({}));
        steps.push(`다시 시도 뒤 토스트="${final.toast}" 임시 키=${final.keys}`);
        const savedOk = saved?.ok() && diagnostics.serverSaved && final.keys === 0 && !/미저장/.test(final.dirty || '');
        return { ok: savedOk, detail: savedOk ? '만료 안내 → 입력 보존 → 재로그인 복원 → 다시 시도 저장 성공 → 임시 키 삭제' : `다시 시도 뒤 저장 확인 실패 (임시 키=${final.keys})`, steps, diagnostics };
      });
    } finally {
      await browser.close().catch(() => {});
    }
    return { createdTrees };
  }

  async function cleanupAuthFlows(target, opts, stamp) {
    const started = Date.now();
    // 검사가 만든 트리·순간은 실패해도 반드시 지운다. 결과는 리포트에 남긴다.
    const secret = await accountPassword(opts);
    if (!secret.ok) {
      record('flow-cleanup', 'auth-flows', 'warn', `정리용 비밀번호 원천을 읽지 못함 (${secret.reason})`);
      return;
    }
    const cleanupProfile = path.join(opts.out, '.flow-cleanup-profile');
    let context = null;
    let openError = '';
    try {
      context = await chromium.launchPersistentContext(cleanupProfile, {
        channel: BROWSER_CHANNEL,
        headless: true,
        viewport: { width: 1440, height: 900 },
        locale: 'ko-KR',
        args: ['--disable-blink-features=AutomationControlled', '--no-first-run', '--no-default-browser-check']
      });
    } catch (error) {
      openError = error.message.slice(0, 140);
    }
    if (!context) {
      record('flow-cleanup', 'auth-flows', 'warn', `정리용 브라우저를 열지 못함: ${openError}`);
      return;
    }
    const page = context.pages()[0] || (await context.newPage());
    let confirmCount = 0;
    page.on('dialog', (dialog) => {
      if (dialog.type() === 'confirm') { confirmCount += 1; dialog.accept().catch(() => {}); }
      else dialog.dismiss().catch(() => {});
    });
    const cleanupFailures = [];
    const captureCleanupFailure = async (attempt, error) => {
      const screenshot = path.join(opts.out, `${stamp}-flow-cleanup-failure-${attempt}.png`);
      await page.screenshot({ path: screenshot }).catch(() => {});
      const state = await page.evaluate(() => {
        const dialog = document.getElementById('tree-manager');
        const button = document.getElementById('tree-delete');
        return { dialogExists: !!dialog, dialogOpen: !!dialog?.open,
          dialogVisible: !!dialog?.getClientRects().length,
          deleteExists: !!button, deleteVisible: !!button?.getClientRects().length,
          deleteDisabled: button?.disabled ?? null, member: document.body.dataset.member || '',
          treeCount: document.body.dataset.treeCount || '' };
      }).catch(() => ({}));
      cleanupFailures.push({ attempt, error, screenshot, ...state });
    };
    try {
      await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
      await page.waitForSelector('#community-menu', { timeout: opts.timeout }).catch(() => {});
      await sleep(2000);
      if (!(await sessionLoggedIn(page, 8000).catch(() => false))) {
        const href = await page.getAttribute('#account-entry', 'href').catch(() => null);
        await page.goto(new URL(href || '/auth/login?next=%2Fv41%2F', target.href).href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
        await completeGateLogin(page, secret.value, target, opts.timeout, (await accountOf(opts)).email);
        await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
        await sleep(2500);
      }
      await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: opts.timeout });
      let removed = 0;
      let lastError = '';
      for (let i = 0; i < 6; i += 1) {
        const count = await page.evaluate(() => Number(document.body.dataset.treeCount || 0)).catch(() => -1);
        if (count === 0) break;
        // 책 정보 버튼은 기록 화면(#book)에서만 보인다. 해시 이동만 하면 화면이 늦게 붙어 실패하므로
        // 전체 이동(goto)으로 새로 열고, 준비될 때까지 기다린다.
        try {
          await page.goto(target.href + '#book', { waitUntil: 'domcontentloaded', timeout: opts.timeout });
          await page.waitForSelector('#manage-tree', { state: 'attached', timeout: opts.timeout }).catch(() => {});
          await sleep(2500);
          let visible = await page.evaluate(() => !document.getElementById('manage-tree')?.hidden).catch(() => false);
          for (let attempt = 0; attempt < 3 && !visible; attempt += 1) {
            await page.evaluate(() => { if (location.hash !== '#book') location.hash = '#book'; }).catch(() => {});
            await sleep(2500);
            visible = await page.evaluate(() => !document.getElementById('manage-tree')?.hidden).catch(() => false);
          }
          if (!visible) throw new Error('책 정보 버튼이 보이지 않음');
          const tipsClose = page.locator('#tree-tips-close');
          if (await tipsClose.isVisible().catch(() => false)) await tipsClose.click({ timeout: 5000 });
          await page.click('#manage-tree', { timeout: 5000 });
          // Share an 8-second deadline for the dialog and actionable delete button.
          const deadline = Date.now() + 8000;
          const remaining = () => Math.max(1, deadline - Date.now());
          await page.locator('#tree-manager[open]').waitFor({ state: 'visible', timeout: remaining() });
          const deleteButton = page.locator('#tree-manager #tree-delete');
          await deleteButton.waitFor({ state: 'visible', timeout: remaining() });
          await deleteButton.click({ trial: true, timeout: remaining() });
          const deletionSaved = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/workspace' && response.request().method() === 'PUT', { timeout: opts.timeout }).catch(() => null);
          const beforeConfirm = confirmCount;
          await deleteButton.click({ timeout: remaining() });
          if (confirmCount === beforeConfirm) throw new Error('삭제 확인창이 뜨지 않음');
          await page.waitForFunction((before) => Number(document.body.dataset.treeCount) < before,
            count, { timeout: opts.timeout });
          const response = await deletionSaved;
          if (!response?.ok()) throw new Error('삭제 저장 응답 실패: ' + (response?.status() ?? 'timeout'));
          removed += 1;
        } catch (error) {
          lastError = error.message.slice(0, 120);
          await captureCleanupFailure(i + 1, lastError);
          break;
        }
      }
      // 마지막 확인은 화면 표시가 아니라 계정 응답(/api/workspace)으로 한다.
      const apiTrees = await page.evaluate(async () => {
        try {
          const response = await fetch('/api/workspace?features=bound-writes', { credentials: 'include', headers: { accept: 'application/json' } });
          if (!response.ok) return { status: response.status, trees: null };
          const data = await response.json();
          const state = data?.state || data;
          return { status: response.status, trees: Array.isArray(state?.trees) ? state.trees.length : null };
        } catch (error) {
          return { status: `error:${error.message.slice(0, 40)}`, trees: null };
        }
      }).catch(() => ({ status: 'error', trees: null }));
      const domCount = await page.evaluate(() => Number(document.body.dataset.treeCount || 0)).catch(() => -1);
      const treeCount = apiTrees.status === 200 ? apiTrees.trees : null;
      record('flow-cleanup', 'auth-flows', treeCount === 0 ? 'pass' : 'fail',
        treeCount === 0
          ? `검사용 트리 정리 완료 (삭제 ${removed}회, 계정 트리 0개 · /api/workspace ${apiTrees.status})`
          : `트리가 ${treeCount}개 남음 (삭제 ${removed}회 · /api/workspace ${apiTrees.status}${lastError ? ` · 마지막 오류: ${lastError}` : ''})`,
        { durationMs: Date.now() - started, removed, treeCount, apiStatus: apiTrees.status, domCount, lastError, cleanupFailures });
      await page.goto(target.href + '#home', { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
      await page.waitForFunction(() => document.body.dataset.member === 'in' && document.body.dataset.treeCount === '0', null, { timeout: opts.timeout });
      await page.screenshot({ path: path.join(opts.out, `${stamp}-flow-cleanup-trees.png`) });
      const assetsStarted = Date.now();
      // 보관 파일도 0개인지 확인한다(검사는 업로드를 하지 않지만 요구사항 확인).
      const entry = await settingsEntry(page);
      await page.click(entry.menu, { timeout: opts.timeout });
      await page.click(entry.settings, { timeout: opts.timeout });
      await page.click('#settings-tab-account', { timeout: opts.timeout });
      await page.click('#settings-assets-open', { timeout: opts.timeout });
      await page.locator('#account-assets[open]').waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForFunction(() => document.getElementById('account-assets')?.textContent.includes('보관한 파일이 없어요.'), null, { timeout: 8000 }).catch(() => {});
      const assets = await page.evaluate(() => {
        const host = document.getElementById('account-assets');
        return { open: !!host?.open, visible: !!host?.getClientRects().length,
          empty: !!host?.textContent.includes('보관한 파일이 없어요.'),
          count: host?.querySelectorAll('.upload-asset').length ?? null };
      }).catch(() => ({}));
      await page.screenshot({ path: path.join(opts.out, `${stamp}-flow-cleanup-assets.png`) });
      record('flow-cleanup-assets', 'auth-flows',
        assets.open && assets.visible && assets.empty && assets.count === 0 ? 'pass' : 'fail',
        `보관 파일 ${assets.empty ? 0 : "미확인"}개 (목록 열림=${assets.open}, 빈 목록 안내=${assets.empty})`, { ...assets, durationMs: Date.now() - assetsStarted });
    } catch (error) {
      record('flow-cleanup', 'auth-flows', 'fail', `정리 중 예외: ${error.message.slice(0, 160)}`);
    } finally {
      await context.close().catch(() => {});
    }
  }

  return { autoLogin, runAuthFlows, cleanupAuthFlows };
}
