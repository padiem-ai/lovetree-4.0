// #3135: 같은 물음이 겹치면 계산을 한 번만 하고 답을 나눠 쓴다.
// 이미 시작한 계산에는 태우지 않는다. 그 계산은 물음보다 먼저 읽은 자료일 수 있어, 방금 나만 보기로 바꾸거나 차단한 것이
// 한 박자 늦게 막힐 수 있다. 도는 중에 온 물음은 그다음 계산 하나에 함께 탄다. 그래서 답은 늘 물은 뒤에 읽은 자료다.
// 답은 보관하지 않는다. 실패는 그 계산에 탄 물음에만 가고 다음 물음은 새로 계산한다.
export function createTogether() {
  const lines = new Map();
  function board(line) {
    const car = { gone: false };
    car.result = new Promise((resolve, reject) => {
      car.start = () => { car.gone = true; Promise.resolve().then(car.work).then(resolve, reject); };
    });
    car.result.catch(() => {});
    line.waiting = car;
    return car;
  }
  function leave(key, line) {
    const car = line.waiting;
    if (!car) { lines.delete(key); return; }
    line.waiting = null;
    line.running = true;
    car.start();
    const next = () => { line.running = false; leave(key, line); };
    car.result.then(next, next);
  }
  return function together(key, work) {
    let line = lines.get(key);
    if (!line) { line = { running: false, waiting: null }; lines.set(key, line); }
    if (line.waiting) return line.waiting.result;
    const car = board(line);
    car.work = work;
    // 같은 순간에 온 물음이 모두 탄 뒤에 떠난다.
    if (!line.running) setImmediate(() => { if (!line.running) leave(key, line); });
    return car.result;
  };
}

// #3135: 무거운 계산은 차례로 하고, 일한 시간이 찰 때마다 저장 같은 다른 요청을 받는다.
// 같은 답을 기다리던 여럿이 한꺼번에 깨어나 계산을 이어 하면 그동안 서버가 아무것도 시작하지 못한다.
export function createTurns({ sliceMs = 40, now = () => performance.now() } = {}) {
  const line = [];
  let running = false;
  async function run() {
    running = true;
    while (line.length) {
      await new Promise(resolve => setImmediate(resolve));
      const started = now();
      do {
        const { work, resolve, reject } = line.shift();
        try { resolve(await work()); } catch (error) { reject(error); }
      } while (line.length && now() - started < sliceMs);
    }
    running = false;
  }
  return work => new Promise((resolve, reject) => {
    line.push({ work, resolve, reject });
    if (!running) void run();
  });
}
