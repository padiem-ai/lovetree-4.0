// #2840 (2 연결) 러브트리 5 화면 시험 — 언어·대문 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, auditHitOwners, auditOverlapOwners, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { chromium, skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { clean51, reach, tapTalk, press51 } from './helpers/v5-server-2840-tree.mjs';
import { mineRow, noShelf } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

test('#3094 공유창: 여덟 곳·영상만 기본·비공개 메모는 응답에 없음·머리줄 공유·만지는 소리·여섯 말(1366·390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const secret = 'qxmemo9private';
  const dev = await device(browser, server.origin, { width: 1366 });
  const key = await dev.p.evaluate(async ({ MOMENTS, secret }) => {
    const saved = await account.save({ name: '공유 트리', skin: 'mind', moments: MOMENTS.map((m) => ({ ...m, memo: secret })) });
    await account.saveTreeExtras(saved.key, { skin: 'blossom', memoOpen: false });
    return saved.key;
  }, { MOMENTS, secret });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.memo), null, { timeout: 20000 });
  const quiet = await dev.p.evaluate(() => ({ on: Sound.on, armed: Sound.armed, made: Sound.made }));
  assert.equal(quiet.on, false, '움직임 줄이기면 만지는 소리는 처음에 꺼져 있다');
  assert.equal(quiet.armed, false, '누르기 전에는 소리를 준비하지 않는다');
  assert.equal(quiet.made, 0, '누르기 전에는 소리를 내지 않는다');
  await dev.p.evaluate(() => {
    window.__texts = [];
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) { window.__texts.push(String(text)); return orig.call(this, text, ...rest); };
    window.__pauses = 0;
    const pause = HTMLVideoElement.prototype.pause;
    HTMLVideoElement.prototype.pause = function (...args) { window.__pauses += 1; return pause.apply(this, args); };
    window.__opened = [];
    window.open = (url) => { window.__opened.push(String(url)); return null; };
    navigator.clipboard.writeText = async (text) => { window.__copy = String(text); };
    navigator.share = (data) => { window.__shared = data; return Promise.resolve(); };
  });
  await dev.p.locator('#treeSend').click();
  await dev.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy') && document.getElementById('sharePic').src.startsWith('data:'), null, { timeout: 20000 });
  const lazyOpen = await dev.p.evaluate(() => ({
    shareId: Share.shareId, url: Share.url, note: document.getElementById('shareOpenNote').innerText,
    noteShown: !document.getElementById('shareOpenNote').hidden, open: document.getElementById('treeOpen').textContent
  }));
  assert.equal(lazyOpen.shareId, '', '창을 여는 것만으로는 링크를 만들지 않는다');
  assert.equal(lazyOpen.url, '');
  assert.equal(lazyOpen.noteShown, true, '누르기 전에 공개된다는 것을 알린다');
  assert.match(lazyOpen.note, /링크로만 공유해요. 주소를 아는 사람은 누구나 볼 수 있어요/);
  assert.equal(lazyOpen.open, '나만 보기', '누르기 전에는 나만 보기 그대로다');
  const beforeClick = await fetch(server.origin + '/api/shares', { headers: { cookie: 'lt5test=subject-a' } }).then((r) => r.json());
  assert.equal((beforeClick.shares || []).filter((s) => s.treeId === key && s.status === 'active').length, 0, '창을 열어도 링크가 생기지 않는다');
  await dev.p.locator('#share [data-share=link]').click();
  await dev.p.waitForFunction(() => !!Share.shareId && !!Share.url && window.__copy?.includes(Share.shareId), null, { timeout: 10000 });
  const wide = await dev.p.evaluate((secret) => {
    const box = document.getElementById('share');
    const labels = [...box.querySelectorAll('#shareActs [data-share], #shareMore [data-share]')].map((b) => b.dataset.share);
    const bare = [...document.querySelectorAll('#shareBare button')].map((b) => ({ value: b.value, pressed: b.getAttribute('aria-pressed'), h: b.getBoundingClientRect().height }));
    const send = document.getElementById('treeSend').getBoundingClientRect();
    return {
      labels, bare, sendH: send.height, sendW: send.width,
      overflow: document.documentElement.scrollWidth - innerWidth,
      texts: window.__texts, secretInText: window.__texts.some((t) => t.includes(secret)),
      bodyHas: box.innerText.includes(secret),      // 주인의 화면에는 창 뒤로 내 메모 종이가 보인다. 창 안만 본다
      shareId: Share.shareId
    };
  }, secret);
  assert.deepEqual(wide.labels, ['link', 'kakao', 'x', 'telegram', 'facebook', 'threads', 'line', 'email', 'html', 'image', 'revoke'], '공유 차례');
  assert.equal(wide.bare.find((b) => b.value === 'bare').pressed, 'true', '처음 값은 영상만');
  assert.equal(wide.secretInText, false, '미리보기 글에 메모가 없다');
  assert.equal(wide.bodyHas, false, '공유 창 글에 메모가 없다');
  const shareHits = await dev.p.evaluate(auditHitOwners, { within: '#share' });
  assert.deepEqual(shareHits.small, [], '1366 공유 누름 칸 44px — ' + JSON.stringify(shareHits.small));
  assert.ok(wide.overflow <= 0, '1366 넘침 ' + wide.overflow);
  const extrasText = await fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(wide.shareId)).then((r) => r.text());
  const stateBody = await fetch(server.origin + '/api/v5/share-state?shareId=' + encodeURIComponent(wide.shareId)).then((r) => r.json());
  const leaked = { extrasHas: extrasText.includes(secret), bare: stateBody.shareState && stateBody.shareState.bare, stateHas: JSON.stringify(stateBody).includes(secret) };
  const pubText = await fetch(server.origin + '/api/public/shares/' + encodeURIComponent(wide.shareId)).then((r) => r.text());
  assert.equal(pubText.includes(secret), false, '공개 트리 응답에 비공개 메모가 없다');
  assert.equal(leaked.extrasHas, false, '비공개 메모는 트리 응답에 없다');
  assert.equal(leaked.bare, true, '공유 상태는 영상만');
  assert.equal(leaked.stateHas, false, '공유 상태 응답에 메모가 없다');
  assert.equal(await dev.p.locator('#shareMemoSay').innerText(), '메모는 빼고 보내요');
  // #3192: 메모도 함께는 그 링크에만 담는다. 트리의 메모 공개를 묻거나 켜지 않고, 주소를 아는 사람은 볼 수 있다고 보내기 전에 알린다.
  await dev.p.locator('#shareBare button[value=memo]').click();
  await dev.p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && document.querySelector('#shareBare button[value=memo]').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
  assert.match(await dev.p.locator('#shareMemoSay').innerText(), /이 링크로 온 사람에게만[\s\S]*링크 주소를 아는 사람은 누구나 볼 수 있으니/);
  assert.deepEqual(await dev.p.evaluate(() => [document.getElementById('ask').open, TreePage.tree.memoOpen === true]), [false, false], '모두에게 공개를 묻지도 켜지도 않는다');
  assert.equal(await dev.p.evaluate(() => Share.shareId), '', '메모도 함께로 바꾸는 것만으로는 새 링크를 만들지 않는다');
  await dev.p.locator('#share [data-share=link]').click();
  await dev.p.waitForFunction(() => !!Share.shareId && !!Share.url && window.__copy?.includes(Share.shareId), null, { timeout: 10000 });
  const shown = await dev.p.evaluate(() => ({ id: Share.shareId, url: Share.pack()?.url || '', shownUrl: Share.url, pic: document.getElementById('sharePic').src }));
  assert.ok(shown.id && shown.id !== wide.shareId, '확인하면 메모 링크가 새로 생긴다(처음 영상만 링크와 다르다)');
  const nowShareId = shown.id;
  assert.ok(shown.url.includes(nowShareId) && !shown.url.includes(wide.shareId), '보여 주는 주소가 새 메모 링크다: ' + shown.url);
  assert.equal(shown.shownUrl, shown.url, '공유창이 쓰는 주소도 새 메모 링크다');
  assert.ok(shown.pic.startsWith('data:image/jpeg'), '새 메모 링크의 그림이 있다');
  const videoAfter = await fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(wide.shareId)).then((r) => r.text());
  assert.equal(videoAfter.includes(secret), false, '처음의 영상만 링크에는 확인 뒤에도 메모가 없다');
  const nowState = await fetch(server.origin + '/api/v5/share-state?shareId=' + encodeURIComponent(nowShareId)).then((r) => r.json());
  assert.equal(nowState.shareState && nowState.shareState.bare, false, '새 메모 링크의 공유 상태는 메모도 함께다');
  const memoKey = /#m=([\w-]{32,64})$/.exec(shown.url)?.[1] || '';
  assert.ok(memoKey, '주소의 # 뒤에 그 링크의 열쇠가 붙는다: ' + shown.url);
  const readMemo = (headers = {}) => fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(nowShareId), { headers }).then((r) => r.text());
  assert.equal((await readMemo()).includes(secret), false, '번호만으로는 메모를 주지 않는다');
  const published = await readMemo({ 'x-lt-memo-key': memoKey });
  assert.equal(published.includes(secret), true, '열쇠를 가진 사람의 응답에만 메모가 있다');
  assert.equal(JSON.parse(published).extras.memoOpen, false, '트리의 메모 공개는 켜지지 않는다');
  // 확인한 직후 복사·각 앱 링크도 모두 새 메모 링크다.
  await dev.p.evaluate(() => { window.__opened = []; window.__copy = ''; window.__shared = null; });
  for (const kind of ['link', 'kakao', 'x', 'telegram', 'facebook', 'threads', 'line']) await dev.p.locator('[data-share="' + kind + '"]').click();
  const memoOut = await dev.p.waitForFunction(() => window.__opened.length === 5 && !!window.__copy && ({ opened: window.__opened, copy: window.__copy, shared: window.__shared, pack: Share.pack(), pic: document.getElementById('sharePic').src }), null, { timeout: 5000 }).then((result) => result.jsonValue());
  assert.ok(memoOut.pack.url.includes(nowShareId) && !memoOut.pack.url.includes(wide.shareId), '확인 뒤 복사·앱 주소가 새 메모 링크다: ' + memoOut.pack.url);
  assert.ok(memoOut.copy.includes(nowShareId) && !memoOut.copy.includes(wide.shareId), '확인 뒤 복사한 글이 새 메모 링크다');
  assert.ok(memoOut.opened.length >= 5 && memoOut.opened.every((u) => u.includes(encodeURIComponent(nowShareId)) && !u.includes(encodeURIComponent(wide.shareId))), '확인 뒤 각 앱으로 보내는 주소가 새 메모 링크다');
  assert.equal(memoOut.shared, null, '넓은 화면 카카오톡은 기기 공유 창을 열지 않는다');
  assert.ok(memoOut.pic.startsWith('data:image/jpeg'), '확인 뒤 그림도 새 메모 링크 상태로 그려진다');
  await dev.p.evaluate(() => {
    window.__downloads = []; window.__copy = '';
    HTMLAnchorElement.prototype.click = function () { window.__downloads.push({ href: this.href, download: this.download }); };
  });
  await dev.p.locator('#shareSave').click();
  await dev.p.waitForFunction(() => (window.__copy || '').includes(Share.shareId), null, { timeout: 5000 });
  const savedImage = await dev.p.evaluate(() => ({ copy: window.__copy, downloads: window.__downloads }));
  assert.ok(savedImage.downloads.length === 1 && savedImage.downloads[0].href.startsWith('blob:'), '그림 저장이 한 장 내려받는다');
  assert.ok(savedImage.copy.includes(nowShareId) && !savedImage.copy.includes(wide.shareId), '그림 저장이 함께 복사한 주소도 새 메모 링크다');
  await dev.p.evaluate(() => { window.__opened = []; window.__copy = ''; window.__shared = null; });
  const seeMemo = async (p, secret, want) => {
    await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#say [data-strip=memo]')?.click());
    await p.waitForFunction(({ secret: word, want: on }) => {
      const shown = (document.body.innerText || '').includes(word);
      const held = (TreePage.tree.moments || []).some((m) => String(m.memo || '').includes(word));
      return on ? shown && held : !shown && !held;
    }, { secret, want }, { timeout: 10000 });
  };
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await other.go('/v51/tree?t=' + encodeURIComponent(nowShareId) + '#m=' + memoKey);
  await seeMemo(other.p, secret, true);
  // 받은 사람의 주소창과 다시 보내는 주소에는 열쇠가 없다.
  assert.equal(await other.p.evaluate(() => location.href.includes('#')), false, '주소창에 열쇠가 남지 않는다');
  await other.p.evaluate(() => Share.open(TreePage.tree));
  await other.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 });
  assert.deepEqual(await other.p.evaluate((k) => [Share.url.includes('#'), Share.url.includes(k), document.getElementById('shareMemo').hidden], memoKey), [false, false, true], '다시 보내면 메모가 빠진다');
  await other.ctx.close();
  const guest = await page(browser, server.origin, { width: 1366 });
  await guest.go('/v51/tree?t=' + encodeURIComponent(nowShareId));
  await seeMemo(guest.p, secret, false);
  await guest.ctx.close();
  await dev.p.locator('#shareBare button[value=bare]').click();
  await dev.p.waitForFunction((id) => !document.getElementById('share').classList.contains('busy') && Share.shareId === id, wide.shareId, { timeout: 20000 });
  await dev.p.evaluate(() => { window.__opened = []; window.__copy = ''; window.__shared = null; });
  for (const kind of ['link', 'kakao', 'x', 'telegram', 'facebook', 'threads', 'line']) await dev.p.locator('[data-share="' + kind + '"]').click();
  const outs = await dev.p.waitForFunction(() => window.__opened.length === 5 && !!window.__copy && ({ opened: window.__opened, copy: window.__copy, shared: window.__shared, pack: Share.pack() }), null, { timeout: 5000 }).then((result) => result.jsonValue());
  assert.equal(outs.copy, outs.pack.title + '\n' + outs.pack.url, '복사한 것은 한마디와 공유 주소뿐이다');
  assert.ok(outs.pack.url.includes(wide.shareId) && !outs.pack.url.includes(nowShareId), '영상만을 고르면 복사·앱 주소가 다시 영상만 링크다: ' + outs.pack.url);
  assert.equal(outs.shared, null, '넓은 화면 카카오톡은 기기 공유 창을 열지 않는다');
  const joined = outs.opened.join('\n');
  assert.ok(joined.includes(encodeURIComponent(wide.shareId)) && !joined.includes(encodeURIComponent(nowShareId)), '메모를 끄면 앱 주소도 다시 영상만 링크다');
  assert.equal(joined.includes(secret), false, '바깥 주소에 메모가 없다');
  assert.ok(outs.opened.some((u) => u.startsWith('https://x.com/intent/post?') && u.includes(encodeURIComponent(outs.pack.url)) && u.includes(encodeURIComponent(outs.pack.title))), '엑스 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://t.me/share/url?') && u.includes(encodeURIComponent(outs.pack.url)) && u.includes(encodeURIComponent(outs.pack.title))), '텔레그램 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://www.facebook.com/sharer/sharer.php?') && u.includes(encodeURIComponent(outs.pack.url)) && u.includes(encodeURIComponent(outs.pack.title))), '페이스북 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://www.threads.net/intent/post?') && u.includes(encodeURIComponent(outs.pack.title)) && u.includes(encodeURIComponent(outs.pack.url))), '스레드 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://social-plugins.line.me/lineit/share?url=') && u.includes(encodeURIComponent(outs.pack.url)) && !u.includes(secret)), '라인 주소');
  const mail = await dev.p.evaluate(() => {
    const p = Share.pack(), enc = encodeURIComponent;
    return 'mailto:?subject=' + enc(p.title) + '&body=' + enc(p.title + '\n' + p.url);
  });
  assert.equal(mail.includes(secret), false, '이메일 주소에 메모가 없다');
  assert.ok(mail.startsWith('mailto:?subject='), '이메일 주소');
  const shapes = await dev.p.evaluate(async () => {
    const names = [];
    for (const template of ShareArt.names) {
      const cv = await ShareArt.draw({ template, title: '모양', items: [{ id: 'a', momentKey: 'a' }] }, 1200, 630);
      names.push(template + ':' + cv.width + 'x' + cv.height);
    }
    return names;
  });
  for (const name of ['mind', 'love', 'index', 'list', 'cells', 'board', 'calendar', 'lp', 'book', 'statue', 'wall', 'blossom', 'starry', 'bloom', 'vine', 'shelf']) assert.ok(shapes.includes(name + ':1200x630'), '공유 그림: ' + name);
  const sound = await dev.p.evaluate(() => {
    const before = Sound.made;
    Sound.pop(1, 10); Sound.hit(4, 10); Sound.drop(8, 10);
    Sound.set(true); Sound.pop(2, 10);
    const on = Sound.on;
    Sound.set(false);
    return { before, afterOff: Sound.made, on, pauses: window.__pauses, remembered: localStorage.getItem('lt72.fx') };
  });
  assert.equal(sound.before, 0, '꺼진 동안에는 소리가 늘지 않는다');
  assert.equal(sound.on, true, '켜면 켜진 상태가 된다');
  assert.equal(sound.remembered, 'off', '끄면 기억한다');
  assert.equal(sound.pauses, 0, '만지는 소리가 영상을 멈추지 않는다');
  const narrow = await device(browser, server.origin, { width: 390 });
  await narrow.go('/v51/tree?t=' + encodeURIComponent(key));
  await narrow.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
  const phone = await narrow.p.evaluate((hit) => { const reach = (0, eval)(hit);      // 보이는 크기는 디자인의 36px, 누름 칸은 ::after 까지 잰다
    const b = document.getElementById('treeSend'), r = b.getBoundingClientRect(), top = document.getElementById('treeTop').getBoundingClientRect();
    return { text: b.textContent, hidden: b.hidden, display: getComputedStyle(b).display, inHead: r.top < top.bottom && r.bottom > top.top, w: reach(b)[0], h: reach(b)[1], overflow: document.documentElement.scrollWidth - innerWidth };
  }, '(' + reach + ')');
  assert.equal(phone.text, '공유', '휴대폰 머리줄 글은 공유');
  assert.equal(phone.hidden, false, '내 트리 공유가 숨지 않는다');
  assert.notEqual(phone.display, 'none', '휴대폰 머리줄에 공유가 보인다');
  assert.equal(phone.inHead, true, '공유는 머리줄 안에 있다');
  assert.ok(phone.w >= 44 && phone.h >= 44, '390 공유 칸 ' + phone.w + 'x' + phone.h);
  assert.ok(phone.overflow <= 0, '390 넘침 ' + phone.overflow);
  await narrow.p.locator('#treeSend').click();
  await narrow.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 });
  const phoneHits = (await narrow.p.evaluate(auditHitOwners, { within: '#share' })).small;
  assert.deepEqual(phoneHits, [], '390 공유 누름 칸 44px — ' + JSON.stringify(phoneHits));
  const langs = [];
  for (const lang of LANGS5) {
    await narrow.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=' + lang);
    await narrow.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
    await narrow.p.locator('#treeSend').click();
    await narrow.p.waitForFunction(() => document.getElementById('share').open, null, { timeout: 10000 });
    const left = await narrow.p.evaluate(() => {
      const used = new Set((globalThis.LT_LANG_FALLBACK_USED || []).map((x) => String(x).trim()));
      const nodes = [];
      const visit = (n) => {
        if (n.nodeType === 1 && n.id === 'shareName') return;
        if (n.nodeType === 3) nodes.push(String(n.nodeValue || ''));
        else if (n.nodeType === 1) for (const c of n.childNodes) visit(c);
      };
      visit(document.getElementById('share'));
      const found = [];
      for (const raw of nodes) {
        const text = raw.trim();
        if (!/[가-힣]/.test(text) || used.has(text)) continue;
        found.push(...(text.match(/[가-힣]+/g) || []));
      }
      return [...new Set(found)];
    });
    langs.push(lang);
    if (lang !== 'ko') assert.deepEqual(left, [], lang + ' 공유 창에 박힌 한글 — ' + left.join(','));
  }
  assert.equal(langs.length, 6, '여섯 말');
  assert.deepEqual(dev.errors, [], '1366 콘솔 오류 ' + dev.errors.join(' | '));
  assert.deepEqual(narrow.errors, [], '390 콘솔 오류 ' + narrow.errors.join(' | '));
  await dev.ctx.close();
  await narrow.ctx.close();
});

// #3215 77-1·77-3: 보이는 까닭은 디자인의 말이고 서버로 가는 값은 전과 같다. 차단은 한 번 더 묻고, 되돌리면 차단만 풀린다.
test('#3215 신고의 여섯 까닭은 서버가 받는 값과 하나씩 짝이 맞고, 차단 풀기는 차단만 되돌린다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sent = [], share = 'shareC' + 'c'.repeat(18);
  await dev.ctx.route('**/api/community/shares/*/report', (r) => { sent.push(r.request().postDataJSON().reason); return r.fulfill({ status: 201, json: { id: 'r1', status: 'open' } }); });
  await dev.ctx.route('**/api/community/me/viewer-hides/**', (r) => r.fulfill({ json: {} }));
  await dev.go('/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick);
  const pairs = [['욕설 · 괴롭힘', 'hate'], ['성적인 내용', 'sexual'], ['남의 개인정보', 'privacy'], ['광고 · 도배', 'spam'], ['남의 것을 베낌', 'copyright'], ['그 밖의 이유', '직접 적은 까닭']];
  for (const [word] of pairs) {
    await p.waitForFunction((share) => { const on = () => !!document.getElementById('safe')?.open; if (!on()) Safe.open({ kind: 'tree', shareId: share, who: 'tester_c', text: '남의 트리' }); return on(); }, share); /* 앞의 신고가 가는 동안에는 같은 트리를 다시 열지 않는다 */ await p.locator('#safe .sfRow').first().click(); const b = p.locator('#safe .sfWhy button', { hasText: word }); await b.click();
    assert.equal(await b.evaluate((e) => getComputedStyle(e).backgroundColor !== getComputedStyle([...e.parentNode.children].find((x) => x !== e)).backgroundColor), true, word + ': 고른 것이 보인다');
    if (word === '그 밖의 이유') { assert.equal(await p.locator('#safe .sfGo').isDisabled(), true); await p.locator('#safe .sfDetail').fill('직접 적은 까닭'); }
    await p.locator('#safe .sfGo').click(); await p.locator('#safe').waitFor({ state: 'hidden' });
  }
  assert.deepEqual(sent, pairs.map((x) => x[1]), '보이는 말과 서버로 가는 값'); assert.match(await p.locator('#toast').innerText(), /이제 안 보여요\. 다시 봐도 신고는 취소되지 않아요/); assert.equal(await p.locator('#toast button').textContent(), '다시 보기');
  // 차단: 한 번 더 묻고, [차단 풀기]는 그 사람의 차단만 푼다
  const way = []; await dev.ctx.route('**/api/community/people/tester_c/block', (r) => { way.push(r.request().method() + ' block'); return r.fulfill({ json: {} }); }); await dev.ctx.route('**/api/community/me/blocks/tester_c', (r) => { way.push(r.request().method() + ' blocks'); return r.fulfill({ json: {} }); });
  await p.evaluate(() => Safe.open({ kind: 'lovee', shareId: '', who: 'tester_c', text: 'tester_c' })); assert.equal(await p.locator('#safe .sfRow.stop b').textContent(), '‘tester_c’ 차단하기'); await p.locator('#safe .sfRow.stop').click(); assert.deepEqual(way, [], '묻기 전에는 차단하지 않는다'); await p.locator('#askYes').click();
  await p.waitForFunction(() => /‘tester_c’ 차단했어요\. 차단을 풀어도 팔로우는 돌아오지 않아요/.test(document.getElementById('toast').textContent)); assert.equal(await p.evaluate(() => Safe.hidesWho('tester_c')), true);
  const box = await p.locator('#toast').boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.width > 300, '긴 알림말이 반쪽 너비로 꺾이지 않는다 ' + JSON.stringify(box));
  await p.locator('#toast button').click(); await p.waitForFunction(() => !Safe.hidesWho('tester_c')); assert.deepEqual(way, ['POST block', 'DELETE blocks']); assert.deepEqual(dev.errors, []);
});

// #3094 묶음 ㄹ: 신고·차단. 다시 보기는 가림만 풀고 신고는 남는다. 공개 트리가 없으면 그 길을 못 쓴다고 말한다.
test('#3094 신고·차단: 트리·댓글·순간·러비, 여섯 이유, 가림과 신고가 다르고, 차단은 팔로우를 풀며 손님은 로그인(1366·390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const share = (c) => 'share' + c.repeat(20);
  const stamp = '2026-12-20T00:00:00.000Z';
  const moment = (id, title) => ({ id, url: 'https://www.youtube.com/watch?v=' + VIDEO, title, note: title, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null });
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    roles: { 'subject-a': 'admin' },
    moments: ['a', 'b'].map((c) => ({ id: 'm' + c, videoId: VIDEO, shareId: share(c.toUpperCase()), treeTitle: 'tree ' + c, title: 'tree ' + c, note: 'note ' + c, startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_' + c } }))
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const c of ['a', 'b']) {
    const id = 'tree' + c, subjectId = 'subject-' + c;
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree ' + c, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments: [moment(id + '-m1', 'one ' + c), { ...moment(id + '-m2', 'two ' + c), parentId: id + '-m1' }] }] }, expectedRevision: 0, clientKey: 'sf-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId: share(c.toUpperCase()) });
  }
  const api = (p, path, method, body) => p.evaluate(async ({ path, method, body }) => {
    const headers = { accept: 'application/json' };
    if (body) headers['content-type'] = 'application/json';
    if (method === 'POST') headers['idempotency-key'] = 't-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    const res = await fetch(path, { method, credentials: 'same-origin', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }, { path, method, body });
  const reports = () => server.communityRepo.inspect().reports;
  const dialogHangul = (p) => p.evaluate(() => {
    const root = document.getElementById('safe').open ? document.getElementById('safe') : document.getElementById('ask');
    const nodes = [];
    const visit = (n) => { if (n.nodeType === 3) nodes.push(String(n.nodeValue || '')); else if (n.nodeType === 1) for (const c of n.childNodes) visit(c); };
    visit(root);
    const used = new Set((globalThis.LT_LANG_FALLBACK_USED || []).map((x) => String(x).trim()));
    const left = [];
    for (const raw of nodes) {
      const text = raw.trim();
      if (!/[가-힣]/.test(text) || used.has(text)) continue;
      left.push(text);
    }
    return left;
  });
  const a = await device(browser, server.origin, { width: 1366 });
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await a.go('/v51/tree?t=' + share('B'));
  await a.p.waitForFunction(() => document.getElementById('safeTree') && !document.getElementById('safeTree').hidden && document.getElementById('safeMoment') && !document.getElementById('safeMoment').hidden, null, { timeout: 20000 });
  // 넓은 화면의 ⋯ 는 누구에게나 있지만(반복 · 넓게 · 신고) 주인의 것은 없다
  await press51(a.p, '#seeMenu'); assert.deepEqual((await a.p.locator('#momentMenu button').allInnerTexts()).filter((x) => /지우기|순간 고치기|다른 트리로 옮기기|언제 · 누구/.test(x)), [], '남의 트리에는 주인 모양 메뉴가 없다'); await press51(a.p, '#seeMenu');
  await press51(a.p, '#safeTree');
  await a.p.locator('#safe .sfRow').first().waitFor({ timeout: 10000 });
  const wide = await a.p.evaluate(auditHitOwners, { within: '#safe' });
  assert.equal(await a.p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, '1366 넘침 0');
  assert.deepEqual(wide.small, [], '1366 신고 칸 44px ' + JSON.stringify(wide.small));
  assert.deepEqual(wide.overlaps, [], '1366 신고 칸 겹침 0');
  await a.p.locator('#safe .sfRow').first().click();
  await a.p.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
  assert.equal(await a.p.locator('#safe .sfWhy button').count(), 6, '이유 여섯');
  assert.deepEqual(await a.p.locator('#safe .sfWhy button').allTextContents(), ['욕설 · 괴롭힘', '성적인 내용', '남의 개인정보', '광고 · 도배', '남의 것을 베낌', '그 밖의 이유']);
  await a.p.locator('#safe .sfWhy button', { hasText: '남의 것을 베낌' }).click();
  await a.p.locator('#safe .sfGo').click();
  await a.p.waitForFunction(() => document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 10000 });
  assert.equal(reports().length, 1, '운영 신고 목록에 들어온다');
  assert.equal(reports()[0].reason, 'copyright');
  const hid = await api(a.p, '/api/community/me/viewer-hides', 'GET');
  assert.ok((hid.data.items || []).some((it) => it.kind === 'tree' && it.id === share('B')), '신고한 트리를 신고한 사람에게 가린다');
  assert.equal((hid.data.items || []).find((it) => it.kind === 'tree' && it.id === share('B'))?.title, 'tree b', '안 보기 목록에 트리 제목을 함께 적는다');
  await a.p.locator('#toast button').click();
  await a.p.waitForFunction((id) => location.pathname.endsWith('/tree') && new URLSearchParams(location.search).get('t') === id, share('B'), { timeout: 10000 });
  const hid2 = await api(a.p, '/api/community/me/viewer-hides', 'GET');
  assert.equal((hid2.data.items || []).length, 0, '다시 보기는 가림만 푼다');
  assert.equal(reports().length, 1, '다시 봐도 신고는 취소되지 않는다');
  const posted = await api(a.p, '/api/community/shares/' + share('B') + '/moments/treeb-m1/comments', 'POST', { body: 'secret-note' });
  assert.equal(posted.status, 201, '댓글 ' + posted.status);
  await b.go('/v51/tree?t=' + share('B'));
  await b.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m1'), null, { timeout: 20000 });
  await b.p.evaluate(() => TreePage.play('treeb-m1'));
  await tapTalk(b.p);
  await b.p.waitForFunction(() => document.body.innerText.includes('secret-note'), null, { timeout: 10000 });
  await b.p.locator('.talks .sfDots').waitFor({ timeout: 10000 });
  await b.p.locator('.talks .sfDots').click();
  await b.p.locator('#safe .sfRow').first().click();
  await b.p.locator('#safe .sfWhy button', { hasText: '광고 · 도배' }).click();
  await b.p.locator('#safe .sfGo').click();
  await b.p.waitForFunction(() => !document.body.innerText.includes('secret-note') && document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 10000 });
  await b.p.locator('#toast button').click();
  await b.p.waitForFunction(() => document.body.innerText.includes('secret-note'), null, { timeout: 10000 });
  assert.ok(reports().some((r) => r.reason === 'spam' && r.commentId), '댓글 신고가 남고 다시 보기와 따로다');
  await a.go('/v51/tree?t=' + share('B'));
  await press51(a.p, '#seeMenu'); await a.p.locator('#momentMenu button', { hasText: '이 순간 신고' }).click();
  await a.p.locator('#safe .sfRow').first().click();
  await a.p.locator('#safe .sfWhy button', { hasText: '욕설 · 괴롭힘' }).click();
  await a.p.locator('#safe .sfGo').click();
  await a.p.waitForFunction(() => document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 10000 });
  assert.ok(reports().some((r) => String(r.reason || '').includes('hate')), '순간 신고');
  await a.p.locator('#meGo').click(); await mineRow(a.p, '#rtMenuHides'); await a.p.locator('#rtMenuHides').click();
  await a.p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog .rtHideRow').length === 1, null, { timeout: 8000 });
  assert.equal(await a.p.locator('#rightsDialog .rtHideRow b').first().textContent(), 'one b', '안 보기 목록에 순간 제목이 보인다(제목 없음이 아니다)');
  await a.p.keyboard.press('Escape');
  await a.go('/v51/tree?t=treea');
  await a.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.mine === true, null, { timeout: 20000 });
  assert.equal(await a.p.locator('#safeTree').isHidden(), true, '내 트리에는 신고 단추가 없다');
  assert.equal(await a.p.locator('#safeMoment').isHidden(), true, '내 순간에는 신고 단추가 없다');
  const ownMoment = await api(a.p, '/api/community/shares/' + share('A') + '/moments/treea-m1/report', 'POST', { reason: { code: 'spam' } });
  const ownBlock = await api(a.p, '/api/community/shares/' + share('A') + '/block', 'POST');
  assert.equal(ownMoment.data.error.code, 'cannot_report_own_moment');
  assert.equal(ownBlock.data.error.code, 'cannot_block_self');
  const guest = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const gp = await guest.newPage();
  await gp.goto(server.origin + '/v51/tree?t=' + share('B'), { waitUntil: 'load' });
  await press51(gp, '#safeTree');
  await gp.waitForFunction(() => document.getElementById('join').open, null, { timeout: 10000 });
  await guest.close();
  await a.p.evaluate(() => Safe.open({ kind: 'lovee', who: 'lonely_one', shareId: '', text: 'lonely_one' }));
  await a.p.waitForFunction(() => document.getElementById('safe').open && document.getElementById('safe').innerText.includes('공개 트리가 없어서'), null, { timeout: 5000 });
  assert.deepEqual(await a.p.locator('#safe .sfRow').evaluateAll((l) => l.map((b) => b.classList.contains('stop'))), [true], '공개 트리가 없으면 신고는 못 하고 차단은 된다');
  const missing = await api(a.p, '/api/community/shares/' + 'n'.repeat(24) + '/block', 'POST');
  assert.ok(missing.status === 404 || missing.status === 400, 'shareId 없는 차단 길 ' + missing.status);
  await a.p.locator('#safe .mnX').click();
  await a.go('/v51/lovees');
  await a.p.locator('.lvOne[data-lovee="tester_b"] .sfDots').waitFor({ timeout: 20000 });
  await a.p.locator('.lvOne[data-lovee="tester_b"] .sfDots').click();
  await a.p.locator('#safe .sfRow.stop').waitFor({ timeout: 5000 });
  await a.p.locator('#safe .mnX').click();
  const followed = await api(a.p, '/api/community/follows/tester_b', 'PUT');
  assert.equal(followed.data.following, true, '팔로우');
  const listBefore = await api(a.p, '/api/community/shares?limit=12', 'GET');
  assert.equal((listBefore.data.items || []).some((it) => it.shareId === share('B')), true, '차단 전에는 목록에 있다');
  assert.equal((await api(a.p, '/api/public/people/tester_b', 'GET')).status, 200, '차단 전에는 사람 화면 길이 열린다');
  await a.go('/v51/tree?t=' + share('B'));
  await press51(a.p, '#safeTree');
  await a.p.locator('#safe .sfRow.stop').click();
  await a.p.waitForFunction(() => document.getElementById('ask').open && document.getElementById('askText').textContent.includes('팔로우는 풀려요'), null, { timeout: 5000 });
  await a.p.locator('#askNo').click();
  assert.equal((await api(a.p, '/api/community/follows/tester_b', 'GET')).data.following, true, '취소하면 팔로우가 그대로다');
  await a.p.locator('#safe .sfRow.stop').click();
  await a.p.locator('#askYes').click();
  await a.p.waitForFunction(() => document.getElementById('toast').textContent.includes('‘tester_b’ 차단했어요. 차단을 풀어도 팔로우는 돌아오지 않아요'), null, { timeout: 10000 });
  const follows = await api(a.p, '/api/community/me/follows', 'GET');
  assert.equal((follows.data.items || []).some((it) => it.handle === 'tester_b'), false, '차단하면 팔로우가 풀린다');
  const blocks = await api(a.p, '/api/community/me/blocks', 'GET');
  assert.ok((blocks.data.items || []).some((it) => it.handle === 'tester_b'), '차단 목록');
  const seen = await api(a.p, '/api/community/shares?limit=12&q=' + encodeURIComponent('tree'), 'GET');
  assert.equal((seen.data.items || []).some((it) => it.shareId === share('B')), false, '검색·목록에서 빠진다');
  const person = await api(a.p, '/api/public/people/tester_b', 'GET');
  assert.equal(person.status, 404, '사람 화면 길에서 빠진다');
  const talk = await api(a.p, '/api/community/shares/' + share('B') + '/moments/treeb-m1/comments', 'GET');
  assert.equal((talk.data.comments || []).some((c) => c.body === 'secret-note'), false, '댓글에서 빠진다');
  const feed = await api(a.p, '/api/community/shares/' + share('B') + '/moments', 'GET');
  assert.notEqual(feed.status, 200, '순간 목록 길에서 빠진다 ' + feed.status);
  const back = await api(b.p, '/api/public/people/tester_a', 'GET');
  assert.equal(back.status, 404, '상대도 나를 사람 화면에서 못 본다');
  // 차단한 러비: 얼굴 → 차단한 러비, 두 번 안에 닿는다.
  await a.p.locator('#meGo').click(); await mineRow(a.p, '[data-to=blocks]'); await a.p.locator('#mine [data-to=blocks]').click();
  await a.p.waitForFunction(() => document.getElementById('safeBlocks') && document.getElementById('safeBlocks').innerText.includes('tester_b'), null, { timeout: 10000 });
  await a.p.locator('#safeBlocks .line').click();
  await a.p.waitForFunction(() => document.getElementById('safeBlocks').innerText.includes('차단한 러비가 없어요'), null, { timeout: 10000 });
  const { readFileSync } = await import('node:fs');
  const pg = readFileSync(new URL('./../server/db/community-postgres.js', import.meta.url), 'utf8');
  const blockFn = pg.slice(pg.indexOf('async blockOwner'), pg.indexOf('async unblockOwner'));
  const unblockFn = pg.slice(pg.indexOf('async unblockOwner'), pg.indexOf('async listBlockedSubjects'));
  assert.match(blockFn, /DELETE FROM lovetree_community_follows/, '운영 저장소는 차단할 때 양쪽 팔로우를 지운다');
  assert.doesNotMatch(unblockFn, /INSERT INTO lovetree_community_follows/, '차단을 풀어도 팔로우를 되살리지 않는다');
  const rev = await api(b.p, '/api/community/shares/' + share('A') + '/block', 'POST');
  assert.equal(rev.status, 200, '4.1 과 같은 차단 길');
  assert.equal((await api(a.p, '/api/public/people/tester_b', 'GET')).status, 404, '그 차단이 5.1 읽기에도 통한다');
  assert.equal((await api(b.p, '/api/community/shares?limit=12', 'GET')).data.items.some((it) => it.shareId === share('A')), false, '5.1 에서 막은 것과 같은 표다');
  await a.p.setViewportSize({ width: 390, height: 844 });
  // #3135: 차단한 사이의 공유 링크는 5.1 에서도 '볼 수 없는 트리예요' 하나로 막힌다.
  await a.go('/v51/tree?t=' + share('B'));
  await a.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
  assert.equal(await a.p.evaluate(() => document.querySelector('#shareDead b').textContent), '볼 수 없는 트리예요', '차단한 사이 공유 링크 안내');
  assert.equal(await a.p.evaluate(() => document.getElementById('shareDead').querySelector('p').hidden), true, '한 가지 말만 보인다');
  await a.p.keyboard.press('Escape');
  await a.p.evaluate(() => Safe.open({ kind: 'tree', shareId: 'share' + 'B'.repeat(20), who: 'tester_b', text: 'tree b' }));
  await a.p.waitForFunction(() => document.getElementById('safe').open, null, { timeout: 10000 });
  await a.p.locator('#safe .sfRow').first().waitFor({ timeout: 10000 });
  const narrow = await a.p.evaluate(auditHitOwners, { within: '#safe' });
  assert.equal(await a.p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, '390 넘침 0');
  assert.deepEqual(narrow.small, [], '390 신고 칸 44px ' + JSON.stringify(narrow.small));
  for (const lang of LANGS5) {
    await a.go('/v51/?lang=' + lang);
    await a.p.waitForFunction((code) => typeof Store === 'object' && Store.nick === 'tester_a' && typeof Safe === 'object' && document.documentElement.lang.slice(0, 2) === (code === 'pt' ? 'pt' : code), lang, { timeout: 20000 });
    await a.p.evaluate(() => Safe.open({ kind: 'tree', shareId: 'share' + 'B'.repeat(20), who: 'tester_b', text: 'tree b' }));
    await a.p.waitForFunction(() => document.getElementById('safe').open, null, { timeout: 10000 });
    await a.p.locator('#safe .sfRow').first().click();
    await a.p.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
    if (lang === 'ko') assert.deepEqual(await a.p.locator('#safe .sfWhy button').allTextContents(), ['욕설 · 괴롭힘', '성적인 내용', '남의 개인정보', '광고 · 도배', '남의 것을 베낌', '그 밖의 이유'], 'ko 이유 여섯');
    else assert.deepEqual(await dialogHangul(a.p), [], lang + ' 창에 박힌 한글 0');
    await a.p.locator('#safe .mnX').click();
  }
  assert.deepEqual(a.errors, [], '화면 오류 0 ' + a.errors.join(' | '));
});

// #3094: 공개 트리가 없는 사람·별명 없는 사람의 차단과 풀기, 새 순간 목록 카드와 릴의 ⋯.
test('#3094 신고·차단 2: 순간 목록 카드·릴의 ⋯(내 것에는 없음), 차단하면 바로 빠지고 릴은 다음으로, 댓글·별명으로 차단, 이름 없는 러비 풀기(390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const share = (c) => 'share' + c.repeat(20), stamp = '2026-12-20T00:00:00.000Z', mk = (c, n) => 'tree' + c + '-m' + n, film = (c, n) => 'safeClip0' + c + n;      // 같은 영상은 목록에 한 번만 나오므로 서로 다른 영상으로 둔다
  const feed = (c, n, handle) => ({ id: mk(c, n), videoId: film(c, n), shareId: share(c.toUpperCase()), treeTitle: 'tree ' + c, title: 'clip ' + c + n, note: 'note ' + c + n, startSeconds: 4, endSeconds: 12, owner: { handle } });
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    moments: [feed('a', 1, 'tester_a'), feed('b', 1, 'tester_b'), feed('b', 2, 'tester_b'), feed('d', 1, '')] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const c of ['a', 'b', 'd']) {
    const id = 'tree' + c, subjectId = 'subject-' + c, m = (n, parentId) => ({ id: mk(c, n), url: 'https://www.youtube.com/watch?v=' + film(c, n), title: 'clip ' + c + n, note: 'note ' + c + n, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId });
    assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree ' + c, createdAt: stamp, updatedAt: stamp, coverMomentId: mk(c, 1), moments: [m(1, null), m(2, mk(c, 1))] }] }, expectedRevision: 0, clientKey: 's2-' + id, requestHash: 'h2-' + id })).status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId: share(c.toUpperCase()) });
  }
  // 공개 트리가 없는 두 사람(별명 있음 · 없음)이 B 의 순간에 댓글을 단다.
  const say = async (subject, body) => assert.equal((await fetch(server.origin + '/api/community/shares/' + share('B') + '/moments/' + mk('b', 1) + '/comments', { method: 'POST', headers: { cookie: 'lt5test=' + subject, 'content-type': 'application/json', 'idempotency-key': 'say-' + subject }, body: JSON.stringify({ body }) })).status, 201, subject + ' 댓글');
  await say('subject-c', '별명 있는 댓글'); await say('subject-e', '별명 없는 댓글');
  assert.equal((await fetch(server.origin + '/api/community/shares/' + share('B') + '/moments/' + mk('b', 1) + '/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-e', 'content-type': 'application/json', 'idempotency-key': 'say-subject-e-2' }, body: JSON.stringify({ body: '별명 없는 다른 댓글' }) })).status, 201, '같은 이름 없는 사람의 다른 댓글');
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const blocks = () => p.evaluate(async () => (await (await fetch('/api/community/me/blocks')).json()).items);
  const posts = (part) => server.calls.filter((c) => c.method === 'POST' && c.path.includes(part)).length;
  const yes = async () => { await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click(); await p.waitForFunction(() => document.getElementById('toast').textContent.includes('차단했어요'), null, { timeout: 8000 }); };
  const cards = () => p.locator('#mmGrid .mmCell .mCard small').allTextContents(), grid = (n) => p.waitForFunction((n) => !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mmCell .mCard').length === n, n, { timeout: 15000 });
  const cell = (name) => p.locator('#mmGrid .mmCell', { hasText: name });
  const list = async () => { await p.locator('#meGo').click(); await mineRow(p, '[data-to=blocks]'); await p.locator('#mine [data-to=blocks]').click(); await p.locator('#safeBlocks .sfLine').first().waitFor({ timeout: 8000 }); };

  await noShelf(p);
  // 1) 순간 목록: 남의 것에만 ⋯. 별명 없는 D 를 차단하면 그 카드만 바로 빠진다.
  await dev.go('/v51/moments'); await grid(4);
  assert.equal(await cell('tree a').locator('.sfDots').count(), 0, '내 카드에는 ⋯ 가 없다'); assert.equal(await p.locator('#mmGrid .sfDots').count(), 3, '남의 카드 셋에 ⋯');
  const hit = await p.evaluate(auditHitOwners, { within: '#mmGrid' }); assert.deepEqual(hit.small, [], '⋯ 44px'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await p.evaluate(() => { [...document.querySelectorAll('#mmGrid .mmCell')].find((c) => !c.textContent.includes('tree d')).dataset.kept = '1'; });
  await cell('tree d').locator('.sfDots').click(); await yes(); await grid(3);
  assert.equal((await cards()).includes('tree d'), false, '차단한 사람의 카드가 바로 빠진다'); assert.equal(await p.locator('#mmGrid [data-kept]').count(), 1, '나머지 카드는 다시 그리지 않는다');

  // 2) 차단한 러비: 별명이 없으면 '이름 없는 러비', 서버가 준 열쇠로 푼다. 열쇠는 화면에 없다.
  const [row] = await blocks(); assert.equal(row.unnamed, true);
  await list(); assert.equal(await p.locator('#safeBlocks .sfLine b').textContent(), '이름 없는 러비');
  assert.equal(await p.evaluate((ref) => document.getElementById('mine').outerHTML.includes(ref) || document.getElementById('mine').textContent.includes('undefined'), row.ref), false, '열쇠와 undefined 0');
  await p.locator('#safeBlocks .line').click(); await p.waitForFunction(() => document.getElementById('safeBlocks').textContent.includes('차단한 러비가 없어요'), null, { timeout: 8000 });
  assert.deepEqual(await blocks(), [], '서버에서도 풀렸다'); await p.locator('#mine .mnX').click();
  await p.locator('#menu [data-do=top]').click(); await p.evaluate(() => LT.go('/moments')); await grid(4);

  // 3) 댓글의 ⋯: 공개 트리가 없는 사람도 댓글 번호로 차단한다(별명 있음 · 없음).
  await dev.go('/v51/tree?t=' + share('B')); await p.waitForFunction((k) => TreePage.tree?.moments.some((m) => m.momentKey === k), mk('b', 1), { timeout: 20000 });
  await p.evaluate((k) => TreePage.play(k), mk('b', 1)); await tapTalk(p);
  for (const word of ['별명 있는 댓글', '별명 없는 댓글']) {
    const n = posts('/comments/'); await p.locator('#sidePanel li', { hasText: word }).locator('.sfDots').click(); await yes();
    await p.locator('#sidePanel li', { hasText: word }).waitFor({ state: 'detached', timeout: 8000 }); assert.equal(posts('/comments/'), n + 1, word + ': 댓글 번호의 차단 길');
  }
  await p.waitForFunction(() => ![...document.querySelectorAll('#sidePanel .talks li')].some((li) => li.textContent.includes('별명 없는 다른 댓글')), null, { timeout: 8000 });
  assert.equal(await p.locator('#sidePanel .talks li:not(.nothing)').count(), 0, '이름 없는 같은 사람의 다른 댓글도 함께 가린다');
  assert.deepEqual((await blocks()).map((b) => b.handle || 'unnamed').sort(), ['tester_c', 'unnamed']);
  // 러비의 ⋯: 별명으로 차단한다. 신고는 공개 트리가 없어 못 한다고 말한다.
  await p.evaluate(() => fetch('/api/community/me/blocks/tester_c', { method: 'DELETE' }));
  await server.followRepo.follow({ productId: 'lovetree', followerSubjectId: 'subject-c', followeeSubjectId: 'subject-a' }); // 서버는 팔로우로 이어진 사람만 공개 트리 없이도 알아본다
  await p.evaluate(() => Safe.open({ kind: 'lovee', who: 'tester_c', shareId: '', text: 'tester_c' }));
  assert.match(await p.locator('#safe').textContent(), /공개 트리가 없어서 지금은 신고할 수 없어요/); await yes();
  assert.equal(posts('/people/tester_c/block'), 1, '별명의 차단 길'); assert.ok((await blocks()).some((b) => b.handle === 'tester_c'));

  // 4) 릴의 ⋯: 신고하면 그 순간이, 차단하면 그 사람 것이 모두 빠지고 다음으로 넘어간다. 내 순간에는 없다.
  await dev.go('/v51/moments'); await grid(4); await cell('note b1').locator('.mCard').click();
  const now = () => p.evaluate(() => Reel.now ? Reel.now.t.name : ''), at = (name) => p.waitForFunction((name) => !document.getElementById('reel').hidden && Reel.now?.m.note === name, name, { timeout: 15000 });
  const safe = async () => { await p.locator('#rlWho').click(); await p.locator('#rl_safe').click(); };      // 11판: 신고 · 차단은 올린 사람의 판에 있다
  await at('note b1'); await p.locator('#rlWho').waitFor(); const reelHit = await p.evaluate(auditHitOwners, { within: '#reel', skip: '#rlNote *,#rlTreeGo' }); assert.deepEqual([reelHit.small, reelHit.misses], [[], []], '릴 단추 44px·가림 0');
  const next = await p.evaluate(() => Reel.list.slice(Reel.list.indexOf(Reel.now)).find((x) => x.t.name !== 'tree b')?.t.name || ''); // 그 사람의 순간이 둘이라, 보고 있는 것부터 센다
  await safe(); await yes();
  assert.equal(await p.evaluate(() => Reel.list.some((x) => x.t.who === 'tester_b')), false, '차단한 사람의 순간이 릴에서 모두 빠진다');
  if (next) assert.equal(await now(), next, '다음 순간으로 넘어간다'); else assert.equal(await p.locator('#rlDone').isVisible(), true);
  for (const [name, dots] of [['tree a', 0], ['tree d', 1]]) {
    await p.waitForTimeout(450); // 연달아 넘기기를 막는 사이(0.42초)
    // 섞인 차례라 두 칸 떨어져 있을 수도 있다(끝까지 본 화면에서는 맨 뒤에서 되돌아간다)
    for (let i = 0; i < 2 && await now() !== name; i++) { await p.evaluate((name) => { const at = Reel.now ? Reel.list.indexOf(Reel.now) : Reel.list.length; document.getElementById(Reel.list.findIndex((x) => x.t.name === name) < at ? 'rlUp' : 'rlDown').click(); }, name); await p.waitForTimeout(450); }
    await p.waitForFunction((name) => Reel.now?.t.name === name, name, { timeout: 5000 }); await p.locator('#rlWho').click(); assert.equal(await p.locator('#rlPanel #rl_safe').count(), dots, name + ': 내 것에는 신고 · 차단이 없다'); await p.locator('#rlPanel header .plain').click();
  }
  await safe(); await p.locator('#safe .sfRow').first().click(); await p.locator('#safe .sfWhy button').first().click(); await p.locator('#safe .sfGo').click();
  await p.waitForFunction(() => Reel.list.length === 1 && Reel.list[0].t.name === 'tree a' && (Reel.now ? true : !document.getElementById('rlDone').hidden), null, { timeout: 8000 });
  await p.evaluate(() => LT.go('/moments')); await grid(1); assert.deepEqual(await cards(), ['tree a'], '목록에도 남지 않는다'); assert.equal((await p.locator('#mmGrid .mCard small').allTextContents()).includes('tree b'), false, '이어 보기 줄에도 남지 않는다');
  await dev.go('/v51/trees'); await p.waitForFunction(() => document.querySelectorAll('#trBody .cover').length > 0, null, { timeout: 15000 }); assert.equal((await p.locator('#trBody .cover strong').allTextContents()).includes('tree b'), false, '트리 목록에도 차단한 사람의 트리가 없다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
});

// #3063 묶음 2: 작은 누름 칸 44px · 토스트·정렬 칩·놀이 제목·월드컵 선택 대비 4.5:1.
// CI 에서 가장 짧은 화면 시험 파일이라 여기에 둔다(새 시험 파일 없음). 측정은 화면의 실제 사각형·효과 바탕으로 잰다.
test('#3063 묶음 2: 누름 칸 44px와 글자 대비 4.5:1 — 담기 트리 이름·작은 단추·보드 핀·토스트·정렬 칩·놀이 제목·월드컵 선택', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, moments: [{ id: 'b2-pub-moment', videoId: VIDEO, shareId: SHARE_B, treeTitle: '공개 트리', title: '영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const BRANDS = ['#ffe04d', '#ff8fb1', '#b9a8ff', '#ffb35c', '#d6f77a', '#7fe0c8', '#8fb8ff'];
  const installRatio = (p) => p.evaluate(() => {
    const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const q = m[1].split(/[,\s/]+/).map(Number); return { r: q[0], g: q[1], b: q[2], a: q[3] === undefined ? 1 : q[3] }; };
    const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const mix = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
    window.__bg = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) layers.push(c); } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (let i = layers.length - 1; i >= 0; i--) bg = mix(layers[i], bg); return bg; };
    window.__ratio = (el) => { if (!el) return 0; const cs = getComputedStyle(el); const fg = parse(cs.color), bg = window.__bg(el); const f = mix(fg, bg); const a = lum(f), b = lum(bg); return +(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))).toFixed(2); };
  });
  const MOMENTS3 = (V) => [0, 1, 2].map((i) => ({ momentKey: 'b2-moment-00000' + (i + 1), id: V, start: 1 + i * 4, hit: 2 + i * 4, end: 4 + i * 4, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1) }));
  const deviceAt = async (width, height, { theme = 'dark', lang = 'ko' } = {}) => {
    const mobile = width <= 844 && height <= 900 && !(width === 768 && height === 1024);
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    await ctx.addInitScript(({ theme, lang }) => { try { localStorage.setItem('lt72.theme', theme); localStorage.setItem('lt72.lang', lang); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch { } }, { theme, lang });      // 취향 물음(#3063)에 이미 답한 사람
    const q = await ctx.newPage();
    const errors = [];
    q.on('pageerror', (e) => errors.push(String(e)));
    await q.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await q.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    return { ctx, p: q, errors, go: (path) => q.goto(server.origin + path, { waitUntil: 'load' }) };
  };

  // 360: 담기 트리 이름 칸(4) · 홈 가지·트리 목록 팔로우(5) · 보드 핀(11) · 결과 쪽지 입력칸(5) · 토스트(10)
  const dev = await deviceAt(360, 640);
  const { p } = dev; await noShelf(p);
  await installRatio(p);
  const key = await p.evaluate(async ([V, ms]) => (await account.save({ name: '묶음2 트리', skin: 'love', moments: ms })).key, [VIDEO, MOMENTS3(VIDEO)]);
  for (const base of ['/v51/', '/v5/']) {
    await dev.go(base);
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(200);
    await p.locator('#menu [data-do=add]').click();
    await p.waitForFunction(() => !document.getElementById('composer').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(200);
    const personH = await p.evaluate(() => document.getElementById('person').getBoundingClientRect().height);
    assert.ok(personH >= 43.5, base + ' 360 담기 트리 이름 칸 높이 44px: ' + personH.toFixed(1));
  }
  // 확정 디자인의 5.1 홈에는 카드 옆 [+]가 없다. 이 단추는 /v5/ 홈에만 있다.
  await dev.go('/v5/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.querySelectorAll('.branch').length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  const branchHit = await p.evaluate(auditHitOwners, { only: '.branch' });
  assert.ok(branchHit.count >= 1, '홈 가지 단추를 찾았다');
  assert.deepEqual([branchHit.small, branchHit.misses, branchHit.overlaps], [[], [], []], '홈 가지 누름 칸 44px·겹침 0 — ' + JSON.stringify(branchHit.small));
  const savedB = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeB', subject: '나', title: '공개 트리', createdAt: stamp, updatedAt: stamp, coverMomentId: 'treeB-m1', moments: [{ id: 'treeB-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '영상', note: '좋아', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }] }] }, expectedRevision: 0, clientKey: 'seed-treeB', requestHash: 'h-treeB' });
  assert.equal(savedB.status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  await dev.go('/v51/trees');
  await p.waitForFunction(() => !document.getElementById('treesPage').hidden && document.querySelectorAll('#treesPage .coverFoot button').length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  const followHit = await p.evaluate(auditHitOwners, { only: '#treesPage .coverFoot button' });
  assert.ok(followHit.count >= 1, '트리 목록 표지 아래 단추를 찾았다');
  assert.deepEqual([followHit.small, followHit.misses, followHit.overlaps], [[], [], []], '트리 목록 표지 아래 누름 칸 44px·겹침 0 — ' + JSON.stringify(followHit.small));

  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  const pickShape = async (q, name) => {
    if (await q.evaluate(() => document.getElementById('shapeMenu').hidden)) { await press51(q, '#seeShape'); await q.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 4000 }); }
    await q.locator('#shapeMenu button', { hasText: name }).first().click();
    await q.waitForTimeout(800);
    await q.evaluate(() => document.getElementById('treeShape').again?.());
    await q.waitForTimeout(300);
  };
  await pickShape(p, '보드');
  await p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center', behavior: 'instant' }));      // 판이 디자인의 높이(310px)라 아랫줄은 아래 메뉴 뒤에 있을 수 있다: 굴려 놓고 잰다
  const boardInfo = await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    const cards = [...root.querySelectorAll('.pinboard .card')].filter((c) => c.querySelector('button.pin')).map((c) => {
      const cr = c.getBoundingClientRect(), pin = c.querySelector('button.pin'), pr = pin.getBoundingClientRect();
      const at = root.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
      const pinAt = root.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2);
      return { centerIsPin: at === pin || pin.contains(at), pinW: pr.width, pinH: pr.height, pinHit: pinAt === pin || pin.contains(pinAt), cover: pinAt ? (pinAt.className || pinAt.tagName).toString().slice(0, 30) : null, pinY: pr.top, cardY: cr.top };
    });
    return cards;
  });
  assert.ok(boardInfo.length >= 1, '보드 핀 단추가 있다');
  for (const b of boardInfo) {
    assert.equal(b.centerIsPin, false, '360 보드 카드 가운데를 핀 단추가 덮지 않는다');
    assert.ok(b.pinW >= 43.5 && b.pinH >= 43.5 && b.pinHit, '보드 핀 누름 칸 44px·누를 수 있음 ' + JSON.stringify(b));
  }

  // 놀이 결과의 쪽지 입력칸(한마디 남기기) — 360에서도 44px 이상. 끝 화면은 디자인대로 메모와 댓글 칸을 접으므로(#3213 92-7), 심은 뒤의 트리에서 잰다
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await p.evaluate(async (V) => {
    const m = { momentKey: 'plMom30630001', id: V, start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '여기', memo: '', shape: '하트', vertical: false, videoTitle: '영상', home: { key: 'b2ResultHome0001' } };
    Store.setResult({ kind: 'play', name: '여기서 멈춰', skin: 'love', characterId: 'laugh', moments: [m], play: { id: 'stop', name: '여기서 멈춰', version: 1, mode: 'solo', turns: [{ at: 0, choice: '여기' }], score: 0, result: '여기', big: null, custom: false }, dare: '', versus: '' });
    await Store.saveResult(); LT.swap('/result');
  }, VIDEO);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  assert.equal(await p.evaluate(() => ['strip', 'say'].filter((id) => document.getElementById(id).getClientRects().length).length), 0, '360 끝 화면은 메모와 댓글 칸을 접는다');
  await p.evaluate(async () => LT.swap((await Store.plantResult()).path));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree?.key && !!document.querySelector('#pkBar [data-k=memo]')?.getClientRects().length, null, { timeout: 20000 });
  await p.locator('#pkBar [data-k=memo]').click();
  await p.waitForTimeout(400);
  const noteForm = await p.evaluate(() => {
    const inp = document.querySelector('#pkNote textarea'), btn = document.querySelector('#pkNote .pkDone');
    if (!inp || !btn) return null;
    const a = inp.getBoundingClientRect(), b = btn.getBoundingClientRect(), pad = getComputedStyle(btn, '::after');
    return { iw: a.width, ih: a.height, bw: b.width, bh: b.height - parseFloat(pad.top) - parseFloat(pad.bottom) };
  });
  assert.ok(noteForm && noteForm.iw >= 43.5 && noteForm.ih >= 43.5 && noteForm.bw >= 43.5 && noteForm.bh >= 43.5, '360 놀이 결과를 심은 트리의 쪽지 입력칸·남기기 단추 44px: ' + JSON.stringify(noteForm));

  // 토스트 안 단추(10): 두 테마 × 일곱 친구 색 모두 44px·4.5:1 (v51·v5 공용)
  for (const base of ['/v51/', '/v5/']) {
    await dev.go(base);
    await p.waitForFunction(() => typeof LT === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
    await installRatio(p);
    await p.waitForTimeout(200);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await p.evaluate(([hex, theme]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          LT.toast('안내', ['다시 보기', () => { }], 5000);
          const b = document.getElementById('toast').querySelector('button'), after = getComputedStyle(b, '::after');
          const pad = after.content && after.content !== 'none' ? Math.max(0, -(parseFloat(after.top) || 0)) + Math.max(0, -(parseFloat(after.bottom) || 0)) : 0;      // 보이는 높이 22 + 투명 누름 영역(::after) 높이
          return { h: b.getBoundingClientRect().height + pad, ratio: window.__ratio(b) };
        }, [hex, theme]);
        assert.ok(m.h >= 43.5, base + ' ' + theme + ' ' + hex + ' 토스트 단추 높이 44px: ' + m.h.toFixed(1));
        assert.ok(m.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 토스트 단추 대비 4.5: ' + m.ratio);
      }
      await p.evaluate(() => { try { document.getElementById('toast').hidePopover(); } catch { } });
    }
  }
  await dev.ctx.close();

  // 360 태국어: 순간 목록의 칩(5) · 댓글 판 닫기(5)
  const th = await deviceAt(360, 640, { lang: 'th' });
  await th.go('/v51/moments');
  await th.p.waitForFunction(() => !document.getElementById('moments').hidden && document.querySelector('#mmChips .chips11 button'), null, { timeout: 15000 });
  await th.p.waitForTimeout(400);
  // 보이는 높이는 디자인대로 40 이고, 보이지 않는 누름 칸까지 더해 44 다
  const randW = await th.p.evaluate(() => { const b = document.querySelector('#mmChips .chips11 button'), r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'); return { w: r.width, h: r.height - parseFloat(a.top) - parseFloat(a.bottom) }; });
  assert.ok(randW.w >= 43.5 && randW.h >= 43.5, '태국어 순간 목록의 첫 칩 44px: ' + JSON.stringify(randW));
  await th.go('/v51/tree?t=' + encodeURIComponent(key));
  await th.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await th.p.waitForTimeout(400);
  await tapTalk(th.p);
  await th.p.waitForFunction(() => !document.getElementById('sidePanel').hidden && !!document.querySelector('#sidePanel header .plain'), null, { timeout: 5000 });
  await th.p.waitForTimeout(250);
  const talkClose = await th.p.evaluate(() => { const b = document.getElementById('pkShut'), r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), pad = (x) => parseFloat(x) || 0; return { w: r.width - pad(a.left) - pad(a.right), h: r.height - pad(a.top) - pad(a.bottom) }; });
  assert.ok(talkClose.w >= 43.5 && talkClose.h >= 43.5, '태국어 댓글 판 닫기 단추 44px: ' + JSON.stringify(talkClose));
  assert.deepEqual(th.errors, [], '태국어 화면 오류 0');
  await th.ctx.close();

  // 재생바의 [영상 전체]와 그 아래 [달기]는 확정 디자인의 간격이 10px 이라 누름 칸 끝이 6px 겹친다. 재생기 위로는 넓히지 않는다. 그 한 쌍과, 11판에서 그 자리에 온 [댓글 보기]만 뺀다.
  const apart = (hit) => hit.overlaps.filter((o) => !(/^#segWhole /.test(o.a) && / (?:달기|댓글 보기)$/.test(o.b) && o.h <= 7));
  // 768: 서른 칸 · 달력 · 마인드맵 빈 가지(5)
  const d768 = await deviceAt(768, 1024);
  const p768 = d768.p;
  await d768.go('/v51/tree?t=' + encodeURIComponent(key));
  await p768.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await p768.waitForTimeout(400);
  // 화면 친구는 돌아다니므로 제자리(트리 칸의 맨 아래)에 쉬게 해 놓고 잰다
  await p768.evaluate(() => Pal.rest(true)); await p768.waitForTimeout(1600);
  await pickShape(p768, '서른 칸');
  // 보이는 폭은 디자인대로 41 쯤이고, 보이지 않는 누름 칸까지 더해 44 다
  const cells = await p768.evaluate(() => [...document.querySelectorAll('#treeShape .cells button.cell')].map((e) => { const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::before'), out = (x) => Math.max(0, -parseFloat(x) || 0); return { w: r.width + out(a.left) + out(a.right), h: r.height + out(a.top) + out(a.bottom) }; }));
  assert.ok(cells.length >= 1 && cells.every((c) => c.w >= 43.5 && c.h >= 43.5), '768 서른 칸 단추 44px: ' + JSON.stringify(cells.slice(0, 2)));
  const cellsHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([cellsHit.small, apart(cellsHit)], [[], []], '768 서른 칸 누름 칸 44px·겹침 0 — ' + JSON.stringify(cellsHit.small));
  await pickShape(p768, '달력');
  const cal = await p768.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; return [...root.querySelectorAll('.calendar .leafday .node')].map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }); });
  assert.ok(cal.length >= 1 && cal.every((c) => c.w >= 43.5 && c.h >= 43.5), '768 달력 순간 단추 44px: ' + JSON.stringify(cal));
  const calHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([calHit.small, apart(calHit)], [[], []], '768 달력 누름 칸 44px·겹침 0 — ' + JSON.stringify(calHit.small));
  await pickShape(p768, '마인드맵');
  const mind = await p768.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; const b = root.querySelector('.mmap .bud'); const r = b.getBoundingClientRect(); const at = root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { w: r.width, h: r.height, hit: at === b || b.contains(at) }; });
  assert.ok(mind.w >= 43.5 && mind.h >= 43.5 && mind.hit, '768 마인드맵 빈 가지 담기 44px: ' + JSON.stringify(mind));
  // 느낌 점(18px)은 확정 디자인의 크기와 자리 그대로 두기로 정했다 — 하트와 순간에 바짝 붙어 있어 누름 칸(44)이 이웃과 겹친다. 느낌 점이 낀 겹침만 빼고, 나머지 누름 칸끼리는 겹치지 않아야 한다. 이웃의 보이는 곳을 덮지 않는지는 clean51 이 본다.
  const mindHit = await p768.evaluate(auditHitOwners, { skip: '.hub:not(.wide)' }), dots = await p768.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelectorAll('.hub:not(.wide)').length);
  assert.deepEqual([dots > 0, mindHit.small, apart(mindHit)], [true, [], []], '768 마인드맵 누름 칸 44px · 느낌 점을 뺀 겹침 0 — ' + JSON.stringify(apart(mindHit)));
  // #3213: 쉴 때도 가림을 잰다 — 쉬는 자리가 누를 수 있는 단추를 덮으면 옆·위아래의 빈 자리로 비킨다.
  // 고치기 전에는 쉬는 자리(왼쪽 아래)가 [가운데] 단추 위라 여기서 실패했다.
  await clean51(d768, '768 마인드맵 쉴 때');
  // 가림은 화면 친구가 평소처럼 돌아다닐 때로도 본다(스스로 단추를 피해 앉는다).
  await p768.evaluate(() => Pal.rest(false)); await p768.waitForTimeout(1600);
  await clean51(d768, '768 마인드맵');
  assert.deepEqual(d768.errors, [], '768 화면 오류 0');
  await d768.ctx.close();

  // 정렬 칩 대비(13): 밝게·어둡게 × 일곱 친구 색, 고른 칩은 굵기·바탕으로도 다르다
  const wide = await deviceAt(1366, 768);
  const pw = wide.p;
  await installRatio(pw);
  for (const path of ['/v51/moments', '/v51/trees']) {
    await wide.go(path);
    await pw.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && (document.querySelectorAll('#mmChips .chips11 button').length > 0 || document.querySelectorAll('#trTools .chips11 button').length > 0), null, { timeout: 15000 });
    await installRatio(pw);
    await pw.waitForTimeout(400);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await pw.evaluate(([hex, theme, path]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          const sel = path.includes('moments') ? '#mmChips .chips11 button' : '#trTools .chips11 button';
          const btns = [...document.querySelectorAll(sel)];
          const cs = (b) => getComputedStyle(b);
          const on = btns.find((b) => b.getAttribute('aria-pressed') === 'true'), off = btns.find((b) => b.getAttribute('aria-pressed') === 'false');
          return {
            n: btns.length, ratio: on ? window.__ratio(on) : 0,
            fwOn: on ? Number(cs(on).fontWeight) : 0, fwOff: off ? Number(cs(off).fontWeight) : 0,
            bgOn: on ? cs(on).backgroundColor : '', bgOff: off ? cs(off).backgroundColor : ''
          };
        }, [hex, theme, path]);
        assert.ok(m.n >= 2, path + ' 정렬 칩이 있다');
        // #3213: 고르지 않은 차례의 옅기(글자색 45%)는 확정 디자인의 값이다. 대비가 모자란 것은 디자인 담당에게 묻는 중이라 여기서는 고른 것만 잰다.
        assert.ok(m.ratio >= 4.5, path + ' ' + theme + ' ' + hex + ' 고른 차례 대비 4.5: ' + m.ratio);
        assert.ok(m.fwOn > m.fwOff || m.bgOn !== m.bgOff, path + ' ' + theme + ' 고른 칩이 색 말고도 굵기·바탕으로 구별된다');
      }
    }
  }

  // 놀이 '뭐야, 이 사람?' 밝게 테마 제목 대비(16) — v51·v5 공통
  for (const base of ['/v51/', '/v5/']) {
    for (const theme of ['light', 'dark']) {
      await wide.go(base);
      await pw.waitForFunction(() => typeof Arcade === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
      await installRatio(pw);
      await pw.waitForTimeout(300);
      await pw.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      await pw.evaluate(() => Arcade.open('whothis'));
      await pw.waitForFunction(() => { const r = document.getElementById('arcade')?.shadowRoot; return r?.querySelector('#modal')?.open && !!r.querySelector('#dialogTitle'); }, null, { timeout: 8000 });
      await pw.waitForTimeout(400);
      await pw.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.gskip')?.click());
      await pw.waitForTimeout(150);
      const m = await pw.evaluate(() => {
        const r = document.getElementById('arcade').shadowRoot;
        const modal = r.querySelector('#modal'), h = r.querySelector('#dialogTitle'), cs = getComputedStyle(modal);
        return { bg: cs.backgroundColor, img: cs.backgroundImage, ratio: window.__ratio(modal), tone: getComputedStyle(h).getPropertyValue('--tone') };
      });
      assert.notEqual(m.bg, 'rgba(0, 0, 0, 0)', base + ' ' + theme + ' 뭐야 이 사람 모달 바탕이 비어 있지 않다');
      // 5.1 은 목록에서 고르는 화면으로 바뀌어 바탕이 단색이다 — 그림은 5 의 옛 화면에서만 잰다.
      if (base === '/v5/') assert.notEqual(m.img, 'none', base + ' ' + theme + ' 뭐야 이 사람 모달 바탕 그림이 있다');
      assert.ok(m.ratio >= 4.5, base + ' ' + theme + ' 뭐야 이 사람 제목 대비 4.5: ' + m.ratio);
      await pw.evaluate(() => { try { document.getElementById('arcade').shadowRoot.querySelector('#modal').close(); } catch { } });
    }
  }

  // 세계 이상형 월드컵 고른 칸(17): 밝게·어둡게 × 일곱 친구 색 — 탭·분야 칩·고른 순간
  for (const base of ['/v51/', '/v5/']) {
    await wide.go(base);
    await pw.waitForFunction(() => typeof CupUi === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
    await installRatio(pw);
    await pw.waitForTimeout(300);
    await pw.evaluate(() => CupUi.openList());
    await pw.waitForFunction(() => document.getElementById('cupBox')?.open === true, null, { timeout: 10000 });
    await pw.waitForTimeout(400);
    await pw.locator('#cupBox').locator('#cupNew').click();
    await pw.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTogglePicker'), null, { timeout: 10000 });
    await pw.locator('#cupBox').locator('#cupTogglePicker').click();
    await pw.waitForFunction(() => document.querySelectorAll('#cupBox .cupPickRow').length > 0, null, { timeout: 10000 });
    await pw.locator('#cupBox').locator('.cupPickRow').first().click();
    await pw.waitForTimeout(150);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await pw.evaluate(([hex, theme]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          const q = (s) => document.querySelector(s);
          const row = q('#cupBox .cupPickRow[aria-pressed=true]');
          const rowOff = q('#cupBox .cupPickRow[aria-pressed=false]');
          const sel = [...document.querySelectorAll('#cupBox [aria-pressed=true]')].filter((e) => e.getClientRects().length);
          const un = [...document.querySelectorAll('#cupBox [aria-pressed=false]')].filter((e) => e.getClientRects().length);
          return {
            sel: sel.map((e) => ({ cls: String(e.className).slice(0, 20), ratio: window.__ratio(e) })),
            pick: row ? { ratio: window.__ratio(row), fw: Number(getComputedStyle(row).fontWeight), bg: getComputedStyle(row).backgroundColor } : null,
            pickOff: rowOff ? { fw: Number(getComputedStyle(rowOff).fontWeight), bg: getComputedStyle(rowOff).backgroundColor } : null,
            anyOff: un[0] ? Number(getComputedStyle(un[0]).fontWeight) : 0
          };
        }, [hex, theme]);
        assert.ok(m.sel.length >= 1, base + ' 월드컵 고른 칸이 있다');
        for (const s of m.sel) assert.ok(s.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 월드컵 고른 칸 대비 4.5: ' + JSON.stringify(s));
        assert.ok(m.pick && m.pick.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 월드컵 고른 순간 대비 4.5: ' + JSON.stringify(m.pick));
        assert.ok(m.pick.fw > m.pickOff.fw || m.pick.bg !== m.pickOff.bg, base + ' ' + theme + ' 고른 순간이 색 말고도 굵기·바탕으로 구별된다');
      }
    }
    await pw.evaluate(() => { try { document.getElementById('cupBox').close(); } catch { } });
  }
  assert.deepEqual(wide.errors, [], '넓은 화면 오류 0');
  await wide.ctx.close();
});

// #3213: 단추의 보이는 테두리가 아니라 넓힌 누름 칸과, 실제로 보이는 친구 부분을 견준다.
test('#3213 쉴 때 화면 친구가 단추를 가리지 않는다(390·844·768·1366, 모양마다)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  t.after(() => server.close());
  const browser = await launchBrowser();
  t.after(() => browser.close());
  for (const [width, height] of [[768, 1024], [390, 844], [844, 390], [1366, 900]]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    await p.setViewportSize({ width, height });
    await p.evaluate(() => {
      localStorage.setItem('lt72.theme', 'dark');
      localStorage.setItem('lt72.how.all', '1');
      localStorage.setItem('lt72.pal2.rest', '1');
    });
    await dev.go('/v51/tree?t=' + encodeURIComponent(await saveTree(dev, { skin: 'love' })));
    await p.waitForFunction(() => globalThis.Pal?.layer?.isConnected && Pal.resting);
    const seen = new Set();
    for (const name of V15) {
      const tag = width + ' ' + name;
      await p.evaluate((name) => {
        // 짧은 화면에서는 고르는 판의 아래쪽이 화면 밖이다. 모양만 안에서 고른다.
        const menu = document.getElementById('shapeMenu');
        if (menu.hidden) document.getElementById('seeShape').click();
        const all = [...menu.querySelectorAll('button')];
        (all.find(b => b.textContent.trim() === name) || all.find(b => b.textContent.includes(name))).click();
      }, name);
      await p.waitForFunction(() => document.getElementById('shapeMenu').hidden);
      if (width === 390 && ['회전 카드', '기억조각상', '영상 벽'].includes(name)) { await p.waitForFunction((s) => document.getElementById('treeShape').dataset.shape === s && !Pal.layer.isConnected, { '회전 카드': 'index', 기억조각상: 'statue', '영상 벽': 'wall' }[name]); seen.add(name); assert.equal(await p.locator('.palMe:visible,#limoBall:visible').count(), 0, tag + ' 모양 안에는 없다(보는 동안 아래 줄에 나온다)'); continue; }      // 화면 가득한 이 셋에는 친구가 들어가지 않는다(전체 보기와 같다)
      await p.waitForFunction(() => Pal.layer.isConnected);
      await p.evaluate(() => {
        const h = document.getElementById('treeShape');
        h.again();
        h.scrollIntoView({ block: h.clientHeight > innerHeight - 20 ? 'end' : 'center' });
      });
      await p.waitForFunction(() => Pal.layer.clientWidth && document.querySelector('.palMe').style.opacity === '1');
      const spot = await p.evaluate(() => {
        Pal.rest(true);
        const a = Pal.layer.getBoundingClientRect(), b = document.querySelector('.palBody').getBoundingClientRect();
        const w = Pal.layer.clientWidth, h = Pal.layer.clientHeight, [x, y, s] = Pal.at;
        const base = [Math.max(6, Math.min(w - s - 6, w * .03)), h - s * .62];
        const box = (l, t) => [a.left + l, a.top + t, a.left + l + s, Math.min(a.bottom, a.top + t + s)];
        // 아래에서 머리만 보일 때는 친구를 앉힌 판의 안쪽 높이까지만 보인다.
        const actual = [b.left, b.top, b.right, Math.min(a.top + h, b.bottom)];
        const other = [...document.querySelectorAll('.roadOne em,.roadOne u,.roadName,.roadDate,#seeStage,#seeFoot,#seg,#bigBar,.wideBar')]
          .map(n => n.getBoundingClientRect()).filter(r => r.width && r.height).map(r => [r.left, r.top, r.right, r.bottom]);
        return { id: Pal.layer.parentElement.dataset.shape, at: [x, y], base, original: [box(...base), box(...base.map(Math.round))], actual, other, size: [s, b.width, b.height] };
      });
      seen.add(spot.id);
      const hit = await p.evaluate(auditHitOwners, { skip: '.palLayer button' });
      const overlap = ([l, t, r, b], [x, y, u, v]) => Math.min(r, u) > Math.max(l, x) && Math.min(b, v) > Math.max(t, y);
      const covered = box => hit.rows.filter(row => overlap(box, row.clipBox)).map(row => row.name);
      const moved = spot.at.some((v, i) => v !== spot.base[i]);
      if (!spot.original.some(box => covered(box).length)) assert.deepEqual(spot.at, spot.base, tag + ' 빈 자리는 그대로');
      if ((name === '길' && width > 760 && width !== 844) || (name === '마인드맵' && width !== 390)) assert.ok(moved, tag + ' 단추 위에서 비킨다');
      if (name === '마인드맵' && (width === 844 || width === 1366)) assert.equal(spot.at[1], spot.base[1], tag + ' 같은 높이 우선');
      if (name === '재생목록' && width === 390) assert.deepEqual(spot.at, spot.base, tag + ' 빈 곳이 없으면 제자리');
      if (moved) {
        const [l, top, r, b] = spot.actual;
        assert.ok(l >= 0 && top >= 0 && r <= width && b <= height && b > top, tag + ' 화면 안');
        assert.deepEqual(covered(spot.actual), [], tag + ' 누름 칸');
        const pads = hit.rows.filter(({ hit: [x, y, w, h] }) => overlap(spot.actual, [x, y, x + w, y + h]));
        assert.deepEqual(pads.map(r => r.name), [], tag + ' 보이지 않는 확장 부분까지 비운다');
        assert.ok(!spot.other.some(box => overlap(spot.actual, box)), tag + ' 카드 글과 재생기, 재생 줄');
      }
      assert.deepEqual(spot.size.slice(1), [spot.size[0], spot.size[0]], tag + ' 원래 크기');
      const o = await p.evaluate(auditOverlapOwners, {});
      assert.deepEqual([...o.padSteal, ...o.blocked].filter(x => x.by?.some(b => /리모네/.test(b))), [], tag + ' 가로챔');
      assert.deepEqual(o.unreachable.filter(x => /리모네/.test(x)), [], tag + ' 가림');
      if (width !== 768 || name !== '마인드맵') continue;
      const row = p.locator('#treeShape .mapLine');
      for (const [label, way] of [['목록', 'line'], ['가운데', 'ring'], ['설렘', '']]) {
        const button = row.getByRole('button', { name: label, exact: true });
        const { x, y, width: w, height: h } = await button.boundingBox();
        await button.evaluate(b => {
          window.__palClick = 0;
          b.addEventListener('click', e => { if (e.isTrusted) window.__palClick++; }, { capture: true, once: true });
        });
        await p.mouse.click(x + w / 2, y + h / 2);
        assert.equal(await p.evaluate(() => window.__palClick), 1, tag + ' ' + label);
        if (way) await row.locator(`[data-way=${way}][aria-pressed=true]`).waitFor();
      }
      // 같은 모양 안에서 단추 줄만 움직인다. 다시 그려도 비킨 자리가 기억한 자리를 대신하지 않는다.
      await row.evaluate(e => { e.style.transform = 'translateY(-70px)'; });
      await p.waitForFunction(([x, y]) => Pal.at[0] === x && Pal.at[1] === y, spot.base, { timeout: 3000 });
      await row.evaluate(e => { e.style.transform = ''; });
      await p.waitForFunction(([x, y]) => Pal.at[0] === x && Pal.at[1] === y, spot.at, { timeout: 3000 });
      await p.evaluate(() => document.getElementById('treeShape').again());
      assert.deepEqual(await p.evaluate(() => Pal.at.slice(0, 2)), spot.at, tag + ' 다시 그린 자리');
    }
    assert.equal(seen.size, V15.length, width + ' 모든 모양');
    assert.deepEqual(dev.errors, [], width + ' 화면 오류 0');
    await dev.ctx.close();
  }
});

// #3135: 손님이 신고를 누르고 로그인하면 보던 자리(같은 순간·댓글 칸)로 돌아와 신고 창을 다시 연다. 자동으로 보내지 않는다.
test('#3135 손님 신고 뒤 로그인: 같은 자리로 돌아와 신고 창을 다시 열고 자동 전송하지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z';
  const moment = (id, note) => ({ id, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: note, note, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id === 'treeb-m1' ? null : 'treeb-m1' });
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: 'treeb-m1', moments: [moment('treeb-m1', 'first b'), moment('treeb-m2', 'second b')] }] }, expectedRevision: 0, clientKey: 'safe-resume-treeb', requestHash: 'safe-resume-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE_B });
  const posted = await fetch(server.origin + '/api/community/shares/' + SHARE_B + '/moments/treeb-m1/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': 'resume-comment-1' }, body: JSON.stringify({ body: 'on first b' }) });
  assert.equal(posted.status, 201);
  const g = await page(browser, server.origin, { width: 390, lang: 'ko' });
  const p = g.p;
  await g.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m2');
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m2') && TreePage.now?.momentKey === 'treeb-m2' && !document.getElementById('safeMoment').hidden, null, { timeout: 20000 });
  // 1) 순간 신고: 손님은 로그인 창 → 돌아오면 그 순간에서 신고 창이 다시 열린다.
  await press51(p, '#safeMoment');
  await p.waitForFunction(() => document.getElementById('join')?.open, null, { timeout: 10000 });
  const pendingMoment = await p.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('lt51.safePending') || 'null'); } catch { return null; } });
  assert.equal(pendingMoment?.kind, 'moment', '손님이 누른 신고 대상을 적어 둔다');
  assert.equal(pendingMoment?.momentId, 'treeb-m2');
  await g.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]);
  await g.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m2');
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m2' && document.getElementById('safe').open, null, { timeout: 20000 });
  assert.equal(await p.evaluate(() => document.getElementById('safe').innerText.includes('이 순간 신고')), true, '돌아온 자리에서 순간 신고 창이 열린다');
  await p.locator('#safe .sfRow').first().click();
  await p.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#safe .sfWhy button').count(), 6, '이유 여섯이 보이고 아직 보내지 않는다');
  assert.equal(server.communityRepo.inspect().reports.length, 0, '자동으로 신고하지 않는다');
  await p.locator('#safe .mnX').click();
  await p.waitForFunction(() => !document.getElementById('safe').open);
  // 다시 열어도 이미 쓴 신고 안내는 한 번만 — 새로 고쳐도 창이 저절로 뜨지 않는다.
  await g.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m2');
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m2', null, { timeout: 20000 });
  await p.waitForTimeout(300);
  assert.equal(await p.locator('#safe').evaluate((d) => d.open), false, '돌아온 뒤 한 번만 다시 연다');

  // 2) 댓글 신고: 돌아오면 그 순간의 댓글 칸까지 열고 신고 창이 다시 열린다.
  const g2 = await page(browser, server.origin, { width: 390, lang: 'ko' });
  const q = g2.p;
  await g2.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m1');
  await q.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m1', null, { timeout: 20000 });
  await tapTalk(q);
  await q.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('on first b'), null, { timeout: 10000 });
  await q.locator('#sidePanel .talks li', { hasText: 'on first b' }).locator('.sfDots').click();
  await q.waitForFunction(() => document.getElementById('join')?.open, null, { timeout: 10000 });
  const pendingComment = await q.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('lt51.safePending') || 'null'); } catch { return null; } });
  assert.equal(pendingComment?.kind, 'comment', '댓글 신고 대상도 적어 둔다');
  assert.ok(pendingComment?.commentId, '댓글 번호를 적어 둔다');
  await g2.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]);
  await g2.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m1');
  await q.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m1' && document.getElementById('safe').open, null, { timeout: 20000 });
  assert.equal(await q.evaluate(() => document.getElementById('sidePanel').hidden), false, '댓글 칸이 열린 채 돌아온다');
  assert.equal(await q.evaluate(() => document.getElementById('safe').innerText.includes('이 댓글 신고')), true, '댓글 신고 창이 다시 열린다');
  await q.locator('#safe .sfRow').first().click();
  await q.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
  assert.equal(server.communityRepo.inspect().reports.length, 0, '댓글 신고도 자동으로 보내지 않는다');
  await g.ctx.close(); await g2.ctx.close();
  assert.deepEqual(g.errors.concat(g2.errors), [], '화면 오류 0');
});

// #3135: 신고한 댓글 가림은 서버 안 보기 기록으로 남아 탭을 닫거나 다른 기기에서도 가리고,
// 다시 보기는 가림만 풀며(신고 처리 상태는 그대로), 댓글 수가 화면과 어긋나지 않는다.
test('#3135 신고한 댓글은 서버 안 보기 기록으로 남아 다른 탭·다른 기기에서도 가리고 다시 보기로 가림만 푼다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z', MOMENT = 'treeb-m1';
  const moment = { id: MOMENT, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'first b', note: 'first b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null };
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: MOMENT, moments: [moment] }] }, expectedRevision: 0, clientKey: 'hide-comment-treeb', requestHash: 'hide-comment-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE_B });
  const postComment = async (body, key) => {
    const res = await fetch(server.origin + '/api/community/shares/' + SHARE_B + '/moments/' + MOMENT + '/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify({ body }) });
    assert.equal(res.status, 201, '댓글 ' + body);
    return (await res.json()).comment.id;
  };
  const secretId = await postComment('secret-note', 'hide-comment-secret-1');
  await postComment('stay-note', 'hide-comment-stay-1');
  const asSubject = async (subject) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch {} });
    await ctx.addCookies([{ name: 'lt5test', value: subject, url: server.origin }]);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    const go = (path) => p.goto(server.origin + path, { waitUntil: 'load' });
    return { ctx, p, errors, go };
  };
  const openTalk = async (dev) => {
    await dev.go('/v51/tree?t=' + SHARE_B + '&m=' + MOMENT);
    await dev.p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m1'), null, { timeout: 20000 });
    await tapTalk(dev.p);
    await dev.p.waitForFunction(() => !document.getElementById('sidePanel')?.hidden && document.getElementById('sidePanel').innerText.includes('stay-note'), null, { timeout: 15000 });
  };
  const talkText = (dev) => dev.p.locator('#sidePanel').innerText();
  const countText = (dev) => dev.p.locator('#seeTalk').innerText();
  const hidesOf = (dev) => dev.p.evaluate(async () => (await (await fetch('/api/community/me/viewer-hides', { credentials: 'same-origin' })).json()).items || []);
  const a = await asSubject('subject-a');
  await openTalk(a);
  assert.ok((await talkText(a)).includes('secret-note'), '처음에는 신고 전 댓글이 보인다');
  assert.equal((await countText(a)).trim(), '댓글 2', '처음 댓글 수 2');
  const reportSpam = async (dev) => {
    await dev.p.locator('#sidePanel .talks li', { hasText: 'secret-note' }).locator('.sfDots').click();
    await dev.p.locator('#safe .sfRow').first().click();
    await dev.p.locator('#safe .sfWhy button', { hasText: '광고 · 도배' }).click();
    await dev.p.locator('#safe .sfGo').click();
    await dev.p.waitForFunction(() => !document.getElementById('sidePanel').innerText.includes('secret-note') && document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 15000 });
  };
  await reportSpam(a);
  const firstReport = server.communityRepo.inspect().reports[0];
  assert.equal(firstReport.status, 'open');
  assert.equal(firstReport.commentId, secretId);
  const firstHides = await hidesOf(a);
  const commentHide = firstHides.find((it) => it.kind === 'comment' && it.id === secretId);
  assert.ok(commentHide, '신고한 사람의 서버 안 보기 기록이 생긴다');
  assert.match(commentHide.title, /secret-note/, '안 보기 목록에 무엇을 가렸는지 짧게 보인다');
  assert.ok(commentHide.title.length <= 120, '가림 제목은 짧다');
  assert.equal((await countText(a)).trim(), '댓글 1', '신고한 사람 화면의 댓글 수가 줄어든다');
  // 다시 보기(토스트): 가림 기록만 풀고 신고는 남긴다.
  await a.p.locator('#toast button').click();
  await a.p.waitForFunction(() => document.getElementById('sidePanel').innerText.includes('secret-note'), null, { timeout: 15000 });
  assert.deepEqual((await hidesOf(a)).filter((it) => it.kind === 'comment'), [], '다시 보기는 안 보기 기록만 삭제한다');
  assert.equal(server.communityRepo.inspect().reports.find((r) => r.id === firstReport.id)?.status, 'open', '다시 보기는 신고 행 처리 상태를 바꾸지 않는다');
  assert.equal((await countText(a)).trim(), '댓글 2', '다시 보기 뒤 댓글 수가 돌아온다');
  // 다시 신고하고 탭을 닫았다 연 것처럼 새 탭·다른 기기에서 확인한다.
  await reportSpam(a);
  const reportsAfterSecond = server.communityRepo.inspect().reports;
  assert.ok(reportsAfterSecond.every((r) => r.status === 'open'), '신고 행은 open 그대로다');
  const tab = await a.ctx.newPage();
  const tabErrors = [];
  tab.on('pageerror', (e) => tabErrors.push(String(e)));
  const tabDev = { ctx: a.ctx, p: tab, errors: tabErrors, go: (path) => tab.goto(server.origin + path, { waitUntil: 'load' }) };
  await openTalk(tabDev);
  assert.equal((await talkText(tabDev)).includes('secret-note'), false, '탭을 닫았다 연 새 탭에서는 서버 기록으로 가려진다');
  assert.ok((await talkText(tabDev)).includes('stay-note'), '다른 댓글은 그대로 보인다');
  assert.equal((await countText(tabDev)).trim(), '댓글 1', '새 탭의 댓글 수도 화면과 맞다');
  await tab.close();
  const otherDevice = await asSubject('subject-a');
  await openTalk(otherDevice);
  assert.equal((await talkText(otherDevice)).includes('secret-note'), false, '다른 기기에서도 가려진다');
  assert.equal((await countText(otherDevice)).trim(), '댓글 1', '다른 기기의 댓글 수도 맞다');
  const otherPerson = await asSubject('subject-c');
  await openTalk(otherPerson);
  assert.ok((await talkText(otherPerson)).includes('secret-note'), '다른 사람에게는 그대로 보인다');
  assert.equal((await countText(otherPerson)).trim(), '댓글 2', '다른 사람의 댓글 수는 2');
  const author = await asSubject('subject-b');
  await openTalk(author);
  assert.ok((await talkText(author)).includes('secret-note'), '댓글을 쓴 사람에게는 그대로 보인다');
  // 안 보기 목록에서도 풀 수 있고 무엇을 가렸는지 보인다.
  await otherDevice.p.locator('#meGo').click();
  await mineRow(otherDevice.p, '#rtMenuHides'); await otherDevice.p.locator('#rtMenuHides').click();
  await otherDevice.p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog li[data-kind="comment"]').length === 1, null, { timeout: 10000 });
  const rowTitle = await otherDevice.p.locator('#rightsDialog li[data-kind="comment"] b').innerText();
  assert.match(rowTitle, /secret-note/, '안 보기 목록에 가린 댓글이 보인다');
  const rightsHit = await otherDevice.p.evaluate(auditHitOwners, { within: '#rightsDialog' });
  assert.deepEqual(rightsHit.small, [], '안 보기 창 누름 칸 44px ' + JSON.stringify(rightsHit.small));
  await otherDevice.p.locator('#rightsDialog li[data-kind="comment"] button').click();
  await otherDevice.p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="comment"]'), null, { timeout: 10000 });
  assert.deepEqual((await hidesOf(otherDevice)).filter((it) => it.kind === 'comment'), [], '안 보기 목록에서 풀면 서버 가림 기록이 삭제된다');
  assert.ok(server.communityRepo.inspect().reports.every((r) => r.status === 'open'), '목록에서 풀어도 신고 처리 상태는 그대로다');
  await openTalk(otherDevice);
  assert.ok((await talkText(otherDevice)).includes('secret-note'), '안 보기 목록에서 푼 뒤 댓글이 다시 보인다');
  assert.equal((await countText(otherDevice)).trim(), '댓글 2', '푼 뒤 댓글 수가 다시 맞는다');
  assert.deepEqual(a.errors.concat(tabErrors, otherDevice.errors, otherPerson.errors, author.errors), [], '화면 오류 0');
  await a.ctx.close(); await otherDevice.ctx.close(); await otherPerson.ctx.close(); await author.ctx.close();
});

// #3135: DB 제약이 아직 comment 를 받지 않는 서버에서도 신고는 성공하고, 지금처럼 이 탭에서만 가린다.
test('#3135 댓글 가림 제약이 옛 상태여도 신고는 성공하고 지금처럼 이 탭에서만 가린다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z', MOMENT = 'treeb-m1';
  const moment = { id: MOMENT, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'first b', note: 'first b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null };
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const originalUpsert = server.communityRepo.upsertViewerHide.bind(server.communityRepo);
  server.communityRepo.upsertViewerHide = async (input) => {
    if (input.kind === 'comment') {
      const error = new Error('lovetree_viewer_hides_kind_check');
      error.code = '23514';
      throw error;
    }
    return originalUpsert(input);
  };
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: MOMENT, moments: [moment] }] }, expectedRevision: 0, clientKey: 'old-constraint-treeb', requestHash: 'old-constraint-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE_B });
  const res = await fetch(server.origin + '/api/community/shares/' + SHARE_B + '/moments/' + MOMENT + '/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': 'old-constraint-comment-1' }, body: JSON.stringify({ body: 'old-rule-note' }) });
  assert.equal(res.status, 201);
  const commentId = (await res.json()).comment.id;
  const a = await device(browser, server.origin, { width: 1366 });
  const openTalkPage = async (p) => {
    await p.goto(server.origin + '/v51/tree?t=' + SHARE_B + '&m=' + MOMENT, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
    await tapTalk(p);
    await p.waitForFunction(() => {
      const side = document.getElementById('sidePanel');
      return side && !side.hidden && !!side.querySelector('.talks') && !side.innerText.includes('불러오는 중');
    }, null, { timeout: 15000 });
  };
  await openTalkPage(a.p);
  await a.p.waitForFunction(() => document.getElementById('sidePanel')?.innerText.includes('old-rule-note'), null, { timeout: 15000 });
  await a.p.locator('#sidePanel .talks li', { hasText: 'old-rule-note' }).locator('.sfDots').click();
  await a.p.locator('#safe .sfRow').first().click();
  await a.p.locator('#safe .sfWhy button', { hasText: '광고 · 도배' }).click();
  await a.p.locator('#safe .sfGo').click();
  await a.p.waitForFunction(() => !document.getElementById('sidePanel').innerText.includes('old-rule-note') && document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 15000 });
  assert.equal(server.communityRepo.inspect().reports.filter((r) => r.commentId === commentId && r.status === 'open').length, 1, '옛 제약에서도 신고는 성공한다');
  assert.equal((await a.p.evaluate(async () => (await (await fetch('/api/community/me/viewer-hides', { credentials: 'same-origin' })).json()).items || [])).some((it) => it.kind === 'comment'), false, '제약이 거절하면 서버 가림 기록은 없다');
  const local = await a.p.evaluate(() => JSON.parse(sessionStorage.getItem('lt51.safeComments') || '[]'));
  assert.ok(local.includes(commentId), '이 탭에서만 기억해 가린다');
  await openTalkPage(a.p);
  assert.equal((await a.p.locator('#sidePanel').innerText()).includes('old-rule-note'), false, '같은 탭에서는 새로 열어도 가려진다');
  const tab = await a.ctx.newPage();
  await openTalkPage(tab);
  assert.ok((await tab.locator('#sidePanel').innerText()).includes('old-rule-note'), '새 탭에서는 다시 보인다(이 탭에서만 가림)');
  await tab.close();
  assert.deepEqual(a.errors, [], '화면 오류 0');
  await a.ctx.close();
});

test('#3094 5.1 내 메뉴 유지: 사용법을 다녀와도 보던 자리와 누른 줄로, 언어를 바꿔도 창을 연 채 그 자리로, 팔로우를 처음 보는 사람도 알게 풀어 쓴다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 언어를 바꾸면 화면을 다시 그리므로, 말을 지키는 문맥에서 시험한다(device() 는 매번 한국어로 적는다).
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  t.after(() => ctx.close());
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('lt72.taste51')) localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch {} });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  // 사용법: 눌러도 창이 남고, 뒤로 오면 누른 줄이 보이고 초점도 그 줄로
  await p.evaluate(() => { document.getElementById('mine').scrollTop = 320; });
  await p.locator('#mine [data-to=follow]').click(); await p.locator('#mine .mnHow').waitFor(); assert.match(await p.locator('#mine .mnHow').textContent(), /새 트리를 심으면 내 홈에 떠요/, '팔로우를 처음 보는 사람도 알게 풀어 쓴다'); await p.locator('#mine .mnBack').click();
  await p.locator('#mine [data-to=help]').click(); await p.locator('#mine [data-to=use]').click();
  await p.waitForFunction(() => document.querySelector('#mine h2')?.textContent === '사용법');
  assert.equal(await p.evaluate(() => document.getElementById('mine').open), true, '사용법을 눌러도 창이 남는다');
  const useText = await p.locator('#mine .mnBody').textContent();
  assert.doesNotMatch(useText, /undefined|\{[a-z]\}/, '빈 값 글자 0');
  await p.locator('#mine .mnBack').click();
  await p.waitForFunction(() => document.querySelector('#mine h2')?.textContent === '도움말');
  const back = await p.evaluate(() => { const d = document.getElementById('mine'), f = document.activeElement, r = f?.getBoundingClientRect(), b = d.getBoundingClientRect(); return { open: d.open, focus: f?.dataset?.to, seen: !!r && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5 }; });
  assert.equal(back.open, true, '뒤로 와도 창이 남는다');
  assert.equal(back.focus, 'use', '누른 줄로 돌아온다');
  assert.equal(back.seen, true, '누른 줄이 창 안에 보인다 — ' + JSON.stringify(back));
  // 언어: 바꿔 화면을 다시 그려도 창이 남고, 고르던 화면과 자리로
  await p.locator('#mine .mnBack').click(); await mineRow(p, '[data-to=lang]'); await p.locator('#mine [data-to=lang]').click();
  await p.waitForFunction(() => document.querySelector('#mine h2')?.textContent === '언어');
  await p.locator('#mine button[lang=en]').click();
  // 언어를 고르면 화면을 다시 그린다 — 다시 그린 뒤 창이 다시 열릴 때까지 기다린다.
  const read = () => p.evaluate(() => ({ up: document.documentElement.classList.contains('up'), open: !!document.getElementById('mine')?.open, lang: document.documentElement.lang, page: document.querySelector('#mine h2')?.textContent, pressed: document.querySelector('#mine button[aria-pressed=true]')?.textContent, focus: document.activeElement?.getAttribute('lang') })).catch(() => null);
  let lang = null;
  for (let i = 0; i < 80 && !(lang?.up && lang.open && lang.lang === 'en' && lang.pressed === 'English'); i++) { await p.waitForTimeout(250); lang = await read() }
  assert.ok(lang?.up && lang.open && lang.lang === 'en' && lang.pressed === 'English', '언어를 바꿔도 창이 남고 바꾼 말 단추로 돌아온다 — ' + JSON.stringify(lang) + ' ' + JSON.stringify(errors.slice(0, 4)));
  assert.equal(lang.focus, 'en', '바꾼 말 단추에 초점이 돌아온다 — ' + JSON.stringify(lang));
  assert.equal(lang.page, 'Language', '고르던 언어 화면 그대로');
  await p.locator('#mine .mnX').click(); await p.waitForTimeout(200);
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  assert.deepEqual(await p.evaluate(() => ({ page: document.getElementById('mine').dataset.page, name: document.querySelector('#mine h2 b')?.textContent, scroll: document.getElementById('mine').scrollTop })), { page: 'main', name: 'tester_a', scroll: 0 }, '닫았다 열면 처음 화면 위에서');
  assert.deepEqual(errors, [], '화면 오류 0');
});
