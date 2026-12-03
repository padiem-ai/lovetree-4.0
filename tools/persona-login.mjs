#!/usr/bin/env node
// #2010 — 페르소나 스크립트 예시: 키 파일 경로만 받아 로그인 세션을 만들고, 헤드리스 브라우저가 쓸 수 있는
// 세션 파일(Playwright storageState 모양)로 저장한다. 키와 세션 값은 화면에 찍지 않는다.
//
// 쓰는 법:
//   node tools/persona-login.mjs --key-file <키 파일> --origin https://<사이트 주소> --out <세션 파일>
// 브라우저에서 쓰기(예): const context = await browser.newContext({ storageState: '<세션 파일>' });
// 세션이 만료되면(401) 같은 명령을 다시 돌려 새 세션 파일을 받는다. 키는 그대로 쓴다.
// 종료 코드: 0 성공, 2 인자·파일 문제, 3 서버가 거절(401 키 확인 실패·429 잠시 막힘 등), 4 서버에 닿지 못함.

import { open, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PERSONA_KEY_LOGIN_PATH = '/api/auth/persona-key';

export function parsePersonaLoginArgs(argv) {
  const args = { keyFile: null, origin: null, out: null };
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1] ?? '';
    if (flag === '--key-file') args.keyFile = value;
    else if (flag === '--origin') args.origin = value;
    else if (flag === '--out') args.out = value;
    else throw new Error('모르는 인자: ' + flag);
  }
  if (!args.keyFile) throw new Error('키 파일 경로가 필요합니다(--key-file).');
  if (!args.out) throw new Error('세션 파일 경로가 필요합니다(--out).');
  let url;
  try { url = new URL(String(args.origin ?? '')); } catch { throw new Error('사이트 주소가 필요합니다(--origin https://…).'); }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) throw new Error('사이트 주소는 https 여야 합니다.');
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error('사이트 주소는 https://<호스트> 꼴이어야 합니다.');
  args.origin = url.origin;
  return args;
}

/** 저장소(이 폴더) 안에는 세션 파일을 쓰지 않는다 — 실수로 커밋되지 않게. */
export function sessionFileTarget(out, appRoot = APP_ROOT) {
  const target = resolve(String(out ?? ''));
  const inside = relative(resolve(appRoot), target);
  if (!inside || (!inside.startsWith('..') && !isAbsolute(inside))) throw new Error('세션 파일은 저장소 밖에 두어야 합니다.');
  return target;
}

/** Set-Cookie 줄들을 브라우저 세션 파일(storageState) 모양으로 옮긴다. */
export function storageStateFrom(setCookies, origin, nowMs = Date.now()) {
  const url = new URL(origin);
  const cookies = [];
  for (const line of setCookies) {
    const [pair, ...attributes] = String(line).split(';').map((part) => part.trim());
    const at = pair.indexOf('=');
    if (at <= 0) continue;
    const cookie = { name: pair.slice(0, at), value: pair.slice(at + 1), domain: url.hostname, path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' };
    for (const attribute of attributes) {
      const [key, value = ''] = attribute.split('=');
      const name = key.toLowerCase();
      if (name === 'path' && value) cookie.path = value;
      else if (name === 'max-age' && /^\d+$/.test(value)) cookie.expires = Math.floor(nowMs / 1000) + Number(value);
      else if (name === 'httponly') cookie.httpOnly = true;
      else if (name === 'secure') cookie.secure = true;
      else if (name === 'samesite' && ['strict', 'lax', 'none'].includes(value.toLowerCase())) cookie.sameSite = value[0].toUpperCase() + value.slice(1).toLowerCase();
    }
    if (cookie.value) cookies.push(cookie);
  }
  return { cookies, origins: [] };
}

async function writeSecretFile(target, text) {
  // 세션 파일은 매번 새로 받는다 — 있던 파일은 덮어쓴다. 주인만 읽고 쓴다(0600).
  const handle = await open(target, 'w', 0o600);
  try { await handle.writeFile(text, 'utf8'); await handle.chmod(0o600).catch(() => {}); }
  finally { await handle.close(); }
}

export async function runPersonaLogin({ args, fetcher = fetch, readKey = (path) => readFile(path, 'utf8'), saveSession = writeSecretFile, print, appRoot = APP_ROOT, now = () => Date.now() }) {
  let target, key;
  try {
    target = sessionFileTarget(args.out, appRoot);
    key = String(await readKey(args.keyFile)).trim();
  } catch (error) { print('준비 실패: ' + String(error?.code || error?.message || '오류').slice(0, 80)); return 2; }
  if (!key) { print('키 파일이 비어 있어요.'); return 2; }
  let response;
  try {
    response = await fetcher(args.origin + PERSONA_KEY_LOGIN_PATH, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ key }),
      signal: AbortSignal.timeout(20_000)
    });
  } catch { print('서버에 닿지 못했어요.'); return 4; }
  const body = await response.json().catch(() => null);
  if (response.status !== 200 || body?.ok !== true) {
    // 서버가 준 코드와 쉬운 글만 보여 준다(키는 응답에 없다).
    const code = typeof body?.error?.code === 'string' ? body.error.code.slice(0, 60) : 'unknown';
    const retry = response.headers.get('retry-after');
    print('로그인 거절: ' + response.status + ' ' + code + (retry ? ' · ' + retry + '초 뒤 다시' : ''));
    return 3;
  }
  const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  const state = storageStateFrom(setCookies, args.origin, now());
  if (!state.cookies.length) { print('서버가 세션 쿠키를 주지 않았어요.'); return 3; }
  try { await saveSession(target, JSON.stringify(state)); }
  catch (error) { print('세션 파일을 쓰지 못했어요: ' + String(error?.code || '오류').slice(0, 40)); return 2; }
  print('세션 파일을 썼어요: 쿠키 ' + state.cookies.length + '개 · 키 ' + String(body.key?.id ?? '') + ' (' + String(body.key?.prefix ?? '') + ') · 만료 ' + String(body.session?.expiresAt ?? ''));
  return 0;
}

if (process.argv[1]?.split(String.fromCharCode(92)).join('/').endsWith('tools/persona-login.mjs')) {
  let args;
  try { args = parsePersonaLoginArgs(process.argv.slice(2)); }
  catch (error) { console.error(String(error?.message ?? error)); process.exit(2); }
  runPersonaLogin({ args, print: (line) => console.log(line) }).then((code) => process.exit(code), () => process.exit(2));
}
