// #789 ①: 휴대폰 유튜브 [공유]로 설치한 러브트리에 영상 주소가 들어오면 5.1 의 담기 창이 그 영상으로 열린다.
// 받은 글은 믿지 않는다(담을 수 있는 영상 주소만), 저절로 저장하지 않는다, 담던 글은 잃지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device, page } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { installTikTokFake } from './helpers/tiktok-fake-791.mjs';

const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const until = (p, fn, arg = null, timeout = 15000) => p.waitForFunction(fn, arg, { timeout });
const sharePath = (params) => '/v51/share/?' + new URLSearchParams(params).toString();
const composerUp = (p) => until(p, () => { const c = document.getElementById('composer'); return !!c && !c.hidden; });
const composerDown = (p) => until(p, () => { const c = document.getElementById('composer'); return !!c && c.hidden; });
const appUp = (p) => until(p, () => document.documentElement.classList.contains('up') && typeof Composer === 'object' && typeof Store === 'object');

test('#789 ① 회원이 공유하면 담기 창이 그 영상으로 열리고, 담기 창을 열면 받은 주소는 지운다(유튜브·쇼츠·틱톡)', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 });
  const { p } = dev;
  const writes = [];
  p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && /\/api\//.test(r.url())) writes.push(r.method() + ' ' + r.url()); });

  const cases = [
    // 유튜브 앱은 주소를 url 이 아니라 text 칸에 글과 섞어 보내는 일이 많다.
    { params: { title: '재미있는 영상', text: '재미있는 영상 https://youtu.be/' + VIDEO + '?si=abc123&t=30' }, want: 'https://youtu.be/' + VIDEO + '?t=30', asks: VIDEO },
    { params: { url: '', text: '제목입니다! https://www.youtube.com/watch?v=' + VIDEO + '.' }, want: 'https://www.youtube.com/watch?v=' + VIDEO, asks: VIDEO },
    { params: { url: 'https://www.youtube.com/shorts/' + 'aaaaaaaaaaa' }, want: 'https://www.youtube.com/shorts/aaaaaaaaaaa', asks: 'aaaaaaaaaaa' },
    // 제목에 꺾쇠·줄바꿈이 있어도 공유가 막히지 않는다.
    { params: { title: 'aespa <Drama>', text: 'aespa <Drama>\nhttps://youtu.be/' + VIDEO + '?t=30' }, want: 'https://youtu.be/' + VIDEO + '?t=30', asks: VIDEO },
    // 주소가 여럿이면 담을 수 있는 영상이 나올 때까지 차례로 본다.
    { params: { text: 'https://example.com/a https://youtu.be/' + VIDEO }, want: 'https://youtu.be/' + VIDEO, asks: VIDEO }
  ];
  for (const row of cases) {
    writes.length = 0;
    await dev.go(sharePath(row.params));
    await composerUp(p);
    await until(p, () => document.getElementById('address').value.length > 0);
    assert.equal(await p.evaluate(() => document.getElementById('address').value), row.want, JSON.stringify(row.params));
    assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.share')), null, '담기 창을 열면 받은 주소를 지운다');
    assert.equal(await p.evaluate(() => location.search), '', '?do= 는 남기지 않는다');
    assert.equal(await p.evaluate(() => location.pathname), '/v51/', '5.1 안에 남는다');
    assert.deepEqual(writes, [], '저절로 저장하지 않는다(쓰기 요청 0): ' + writes.join(', '));
    assert.deepEqual(dev.errors, []);
    await p.evaluate(() => Composer.shut());
    await composerDown(p);
  }

  // 틱톡 긴 주소도 같은 길로 담기 창을 연다.
  await installTikTokFake(p.context());
  await dev.go(sharePath({ text: 'https://www.tiktok.com/@creator/video/7371234567890123456?is_from_webapp=1' }));
  await composerUp(p);
  await until(p, () => document.getElementById('address').value.includes('7371234567890123456'));
  assert.equal(await p.evaluate(() => document.getElementById('address').value), 'https://www.tiktok.com/@creator/video/7371234567890123456');
  assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.share')), null);
  assert.deepEqual(dev.errors, []);
});

test('#789 ① 들어오지 않았으면 로그인한 뒤에 그 영상으로 담기 창이 열린다. 별명 칸을 그만두면 받은 주소는 지운다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });

  // 1) 그만두기: 로그인 창을 닫으면 받아 둔 주소를 지운다.
  {
    const guest = await page(browser, server.origin, { width: 390 });
    const { p } = guest;
    await guest.go(sharePath({ text: '유튜브 https://youtu.be/' + VIDEO }));
    await p.locator('#join[open]').waitFor({ timeout: 15000 });
    assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.getItem('lt51.share') || 'null')?.url), 'https://youtu.be/' + VIDEO, '로그인 전에는 주소를 맡아 둔다');
    assert.equal(await p.evaluate(() => { const c = document.getElementById('composer'); return !!c && !c.hidden; }), false, '로그인 전에는 담기 창을 열지 않는다');
    await p.evaluate(() => document.getElementById('join').close());
    await until(p, () => sessionStorage.getItem('lt51.share') === null);
    assert.equal(await p.evaluate(() => { const c = document.getElementById('composer'); return !!c && !c.hidden; }), false, '담기 창은 열리지 않는다');
    await guest.ctx.close();
  }
  // 2) 로그인하고 돌아오기: 서버 로그인으로 다녀오면 그 영상으로 담기 창이 열린다.
  {
    const guest = await page(browser, server.origin, { width: 390 });
    const { p } = guest;
    await guest.go(sharePath({ title: '영상 제목', text: 'https://youtu.be/' + VIDEO + '?t=45' }));
    await p.locator('#join[open]').waitFor({ timeout: 15000 });
    await p.locator('#join [data-who]').first().click();
    await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
    await composerUp(p);
    await until(p, () => document.getElementById('address').value.length > 0);
    assert.equal(await p.evaluate(() => document.getElementById('address').value), 'https://youtu.be/' + VIDEO + '?t=45');
    assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.share')), null, '담기 창을 열면 지운다');
    assert.deepEqual(guest.errors, []);
    await guest.ctx.close();
  }
});

test('#789 ① 담을 수 있는 영상 주소가 아니면 그렇다고 알리고 담기 창을 열지 않는다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const guest = await page(browser, server.origin, { width: 390 });
  const { p } = guest;
  const rows = [
    { text: '제목만 있고 주소가 없어요' },
    { url: 'https://example.com/watch?v=' + VIDEO },
    { text: 'https://www.youtube.com/playlist?list=PL12345' },
    { text: 'https://www.youtube.com/watch?v=<script>alert(1)</script>' }
  ];
  for (const row of rows) {
    await guest.go(sharePath(row));
    await until(p, () => document.querySelector('#toast')?.textContent?.includes('담을 수 있는 영상 주소가 아니에요'));
    assert.equal(await p.evaluate(() => { const c = document.getElementById('composer'); return !!c && !c.hidden; }), false, JSON.stringify(row));
    assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.share')), null, '받은 주소는 지운다');
    assert.equal(await p.evaluate(() => location.pathname), '/v51/', '다른 사이트로 넘어가지 않는다');
    const html = await p.evaluate(() => document.body.innerHTML);
    assert.equal(html.includes('<script>alert(1)</script>'), false, '받은 글은 글자로만 다룬다');
    assert.deepEqual(guest.errors, []);
  }
  // 공유로 아무것도 받지 않으면 조용히 5.1 첫 화면이다.
  await guest.go('/v51/share/');
  await until(p, () => location.pathname === '/v51/' && document.documentElement.classList.contains('up'));
  assert.equal(await p.evaluate(() => { const c = document.getElementById('composer'); return !!c && !c.hidden; }), false);
  await guest.ctx.close();
});

test('#789 ① 담는 중인 글이 있을 때 새로 공유가 와도 쓰던 글이 사라지지 않는다: 다른 영상에는 글만, 같은 영상에는 그대로', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const openWith = async (id) => {
    await p.evaluate(() => Composer.open());
    await composerUp(p);
    await p.locator('#address').fill('https://www.youtube.com/watch?v=' + id);
    await p.locator('#address').press('Enter');
    await until(p, () => !document.getElementById('detail').hidden, null, 20000).catch(() => {});
    if (await p.locator('#detail').isHidden()) await p.locator('#tap:not([disabled])').click({ timeout: 15000 });
  };
  await dev.go('/v51/space');
  await appUp(p);
  await openWith(VIDEO);
  await p.locator('#capFeel button').nth(2).click();
  await p.locator('#memo').fill('쓰던 글이 사라지면 안 돼요');
  await p.locator('#capStamp').click();
  assert.ok(await p.locator('#capTimes button').count() >= 1, '찍은 초가 있다');

  // 다른 영상으로 새 공유가 온다: 글만 남고 찍은 초·느낌은 버린다.
  const other = 'bbbbbbbbbbb';
  await dev.go(sharePath({ text: '새 영상 https://youtu.be/' + other }));
  await composerUp(p);
  await until(p, () => document.getElementById('address').value.includes('bbbbbbbbbbb'));
  assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.composeKept')), null, '이어 붙인 뒤에는 적어 둔 것을 지운다');
  assert.equal(await p.evaluate(() => document.getElementById('memo').value), '쓰던 글이 사라지면 안 돼요', '글은 잃지 않는다');
  if (await p.locator('#detail').isHidden()) await p.locator('#tap:not([disabled])').click({ timeout: 15000 });
  assert.equal(await p.locator('#memo').inputValue(), '쓰던 글이 사라지면 안 돼요');
  assert.equal(await p.locator('#capTimes button').count(), 0, '다른 영상에 이어 붙일 때는 찍은 초를 버린다');
  assert.equal(await p.locator('#capFeel button[aria-pressed=true]').count(), 0, '다른 영상에 이어 붙일 때는 느낌을 버린다');
  await p.evaluate(() => Composer.shut());
  await composerDown(p);

  // 같은 영상으로 새 공유가 오면 그대로 둔다.
  await dev.go('/v51/space');
  await appUp(p);
  await openWith(VIDEO);
  await p.locator('#capFeel button').nth(2).click();
  await p.locator('#memo').fill('같은 영상이면 그대로');
  await p.locator('#capStamp').click();
  await dev.go(sharePath({ text: 'https://www.youtube.com/watch?v=' + VIDEO }));
  await composerUp(p);
  await until(p, (id) => document.getElementById('address').value.includes(id), VIDEO);
  if (await p.locator('#detail').isHidden()) await p.locator('#tap:not([disabled])').click({ timeout: 15000 });
  assert.equal(await p.locator('#memo').inputValue(), '같은 영상이면 그대로', '같은 영상이면 글');
  assert.ok(await p.locator('#capTimes button').count() >= 1, '같은 영상이면 찍은 초도 둔다');
  assert.equal(await p.locator('#capFeel button[aria-pressed=true]').count(), 1, '같은 영상이면 느낌도 둔다');
  assert.deepEqual(dev.errors, []);
});

test('#789 ① 적어 둔 글에는 회원을 함께 적고, 다른 회원이나 손님이면 지우며, 나갈 때도 지운다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/space');
  await appUp(p);
  // 다른 회원이 남긴 것처럼 적어 두고, 공유가 도착한 상태(?do=share)로 들어간다.
  const arrive = async (kept) => {
    await p.evaluate(({ k, id }) => {
      sessionStorage.setItem('lt51.composeKept', JSON.stringify(k));
      sessionStorage.setItem('lt51.share', JSON.stringify({ url: 'https://youtu.be/' + id, at: Date.now() }));
    }, { k: kept, id: VIDEO });
    await dev.go('/v51/?do=share');
    await composerUp(p);
    await until(p, (id) => document.getElementById('address').value.includes(id), VIDEO);
    await until(p, () => document.getElementById('detail').hidden === false).catch(() => {});
    if (await p.locator('#detail').isHidden()) await p.locator('#tap:not([disabled])').click({ timeout: 15000 });
  };
  await arrive({ owner: 'another-member', v: 'y:' + VIDEO, memo: '남의 글', ticks: [], feel: 2, word: '', at: 0, who: null });
  assert.equal(await p.locator('#memo').inputValue(), '', '다른 회원의 적어 둔 글은 지운다');
  assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.composeKept')), null);
  await p.evaluate(() => Composer.shut());
  await composerDown(p);
  // 손님 것(주인 없음)도 이어 붙이지 않는다.
  await arrive({ owner: '', v: 'y:' + VIDEO, memo: '손님 글', ticks: [], feel: 2, word: '', at: 0, who: null });
  assert.equal(await p.locator('#memo').inputValue(), '', '손님의 적어 둔 글은 지운다');
  // 나갈 때(lt:left)도 지운다.
  await p.evaluate(() => sessionStorage.setItem('lt51.composeKept', JSON.stringify({ owner: 'x', memo: '남을 글' })));
  await p.evaluate(() => Store.leave());
  assert.equal(await p.evaluate(() => sessionStorage.getItem('lt51.composeKept')), null, '로그아웃하면 지운다');
  assert.deepEqual(dev.errors, []);
});
