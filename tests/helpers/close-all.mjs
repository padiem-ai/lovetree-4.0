// 시험 도우미의 닫기 도구(#1958). 서버·브라우저를 차례로 닫되, 앞의 닫기가 던져도 뒤의 닫기는 한다.
// 앞이 던져 뒤가 빠지면 고정 포트가 남아 다음 시험의 서버가 뜨지 못한다(#1923의 54번).
// 던진 오류는 모두 닫은 뒤 가장 먼저 던진 것을 그대로 돌려준다.
export async function closeAll(...closers) {
  let first = null;
  for (const close of closers) {
    try { await close(); } catch (error) { first ??= error; }
  }
  if (first) throw first;
}

// 서버를 닫고 나서 돌아온다. 이미 멈춘 서버도 오류 없이 넘어간다.
export function closeServer(server) {
  return new Promise(resolve => server.close(() => resolve()));
}
