// 시험용 가짜 pg 연결 — DB 없이 서버 시작 경로(server/index.js)를 그대로 띄워 보기 위한 대역이다.
// node --import ./tests/helpers/pg-stub.mjs server/index.js 처럼 쓴다. 어떤 질의에도 빈 결과를 돌려준다.
import { register } from 'node:module';

const STUB = new URL('./pg-stub-pool.mjs', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`
const STUB = ${JSON.stringify(STUB)};
export async function resolve(specifier, context, next) {
  if (specifier === 'pg') return { url: STUB, shortCircuit: true };
  return next(specifier, context);
}
`), import.meta.url);
