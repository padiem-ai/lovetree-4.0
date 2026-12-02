// 로그인 관문(auth.padiem.net·chat.padiem.net)의 폼을 채워 대상 주소로 돌아올 때까지 기다린다.
// 예전에는 postdeploy.mjs 안에서 다른 함수의 지역 변수(account)를 참조해, 폼 단계에 이르면 ReferenceError로 죽었다(#1923의 26번).
// 이메일은 부르는 쪽이 계정에서 읽어 넘긴다. 비밀번호·이메일은 로그·리포트에 남기지 않는다.
// 페이지 밖에서 정해지는 것(로그인 확인, 기다림)은 주입받아 가짜 페이지로 시험할 수 있다.
export function createGateLogin({ sessionLoggedIn, sleep }) {
  return async function completeGateLogin(page, { email, password, target, timeout }) {
    if (!email) return { ok: false, reason: '시험 계정 이메일이 없어 로그인 폼을 채울 수 없음', lastStep: '' };
    const deadline = Date.now() + timeout;
    let lastStep = '';
    while (Date.now() < deadline) {
      const url = page.url();
      if (url.startsWith(target.origin) && !/\/auth\//.test(url)) {
        if (await sessionLoggedIn(page, 5000).catch(() => false)) return { ok: true, lastStep };
      }
      if (/accounts\.google\.com/.test(url)) return { ok: false, reason: 'Google OAuth 화면이 나와 멈춤' };
      if (/auth\.padiem\.net/.test(url) && (await page.locator('#email').count().catch(() => 0))) {
        await page.locator('#email').fill(email).catch(() => {});
        await page.locator('#password').fill(password).catch(() => {});
        await page.locator('form button[type=submit]').first().click({ timeout: 5000 }).catch(() => {});
        lastStep = 'auth:email';
        await sleep(2500);
        continue;
      }
      if (/chat\.padiem\.net/.test(url)) {
        const identifier = page.locator('#passwordLoginIdentifier');
        if (await identifier.count().catch(() => 0)) {
          if (!(await identifier.isVisible().catch(() => false))) {
            await page.locator('#authOpen, [data-auth-open], button:has-text("로그인")').first().click({ timeout: 3000 }).catch(() => {});
            await sleep(800);
          }
          await identifier.fill(email).catch(() => {});
          await page.locator('#passwordLoginPassword').fill(password).catch(() => {});
          await page.locator('#passwordLoginSubmit').click({ timeout: 5000 }).catch(() => {});
          lastStep = 'chat:password';
          await sleep(2500);
          continue;
        }
      }
      await sleep(1000);
    }
    return { ok: false, reason: `로그인 완료 대기 시간 초과 (${page.url().split(/[?#]/)[0]})`, lastStep };
  };
}
