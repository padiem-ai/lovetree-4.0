// #3135: 부하 도구가 이 컴퓨터 밖으로는 요청 하나도 보내지 못하게 막는다.
import net from 'node:net';

const LOCAL = new Set(['127.0.0.1', '::1', 'localhost']);
const DATABASE_NAME = /^lt_load_[a-z0-9_]{1,40}$/;

export const isLocalHost = host => LOCAL.has(String(host ?? '').replace(/^\[|\]$/g, '').toLowerCase());

// DB 주소는 이 컴퓨터이고 이름이 lt_load_ 로 시작해야 한다. 다른 이름의 DB 는 시험용이어도 건드리지 않는다.
export function localDatabaseUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch { throw new Error('DB 주소를 읽을 수 없어요.'); }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error('PostgreSQL 주소만 받아요.');
  if (!isLocalHost(url.hostname) || url.searchParams.has('host') || url.searchParams.has('hostaddr')) throw new Error('이 컴퓨터(127.0.0.1)의 DB 만 받아요.');
  if (!DATABASE_NAME.test(decodeURIComponent(url.pathname.slice(1)))) throw new Error('DB 이름은 lt_load_ 로 시작해야 해요.');
  return url;
}

export function databaseUrl(base, name) {
  const url = new URL(base);
  url.pathname = '/' + name;
  return localDatabaseUrl(url.href).href;
}

function targetOf(args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (first && typeof first === 'object') return first.path ? { pipe: true } : { host: first.host ?? 'localhost' };
  if (typeof first === 'string' && !/^\d+$/.test(first)) return { pipe: true };
  return { host: typeof args[1] === 'string' ? args[1] : 'localhost' };
}

// 이 프로세스의 모든 TCP 연결을 이 컴퓨터로 묶는다. 어느 코드가 부르든 밖으로 나가는 연결은 열리기 전에 실패한다.
let locked = false;
export function lockToThisComputer() {
  if (locked) return;
  locked = true;
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function lockedConnect(...args) {
    const target = targetOf(args);
    if (!target.pipe && !isLocalHost(target.host)) throw new Error('부하 도구는 이 컴퓨터 밖으로 연결하지 않아요.');
    return connect.apply(this, args);
  };
}
