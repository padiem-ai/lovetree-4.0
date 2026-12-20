// 시험용 가짜 pg 대역(DB 없이 서버 시작 경로를 띄워 보기 위한 최소 모양).
class PgPool {
  constructor() { this.totalCount = 0; this.idleCount = 0; this.waitingCount = 0; }
  on() { return this; }
  once() { return this; }
  off() { return this; }
  async query() { return { rows: [], rowCount: 0, command: 'SELECT', fields: [] }; }
  async connect() {
    return {
      query: async () => ({ rows: [], rowCount: 0, command: 'SELECT', fields: [] }),
      release() {},
      on() { return this; },
      off() { return this; }
    };
  }
  async end() {}
}
export { PgPool as Pool };
export const types = { setTypeParser() {}, builtins: {} };
export default { Pool: PgPool, types };
