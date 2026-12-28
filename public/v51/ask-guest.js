// AI 창을 누른 손님에게 보이는 로그인 안내(디자인 11판 ask.js). 누를 때 받는다.
//   한마디는 누를 때마다 다음 것으로 바뀐다. 한국어 화면에만 있고, 다른 언어에는 전부터 있던 로그인 창이 뜬다.
const SAY = ['요즘 뭐에 빠졌어? 나랑 같이 보자', '고양이 영상만 백 개? 나도 볼래', '프라모델 만드는 거, 멍하니 보게 되지?', '그 홈런 장면, 또 봐도 소름이지?', '드론으로 본 바다, 같이 볼래?', '그 무대 직캠, 몇 번 봤어?', '어제 본 그 장면, 아직도 생각나지?', '라면 끓이는 영상은 왜 새벽에 볼까?', '그 드라마 마지막 회, 나도 울었어', '기타 치는 손만 봐도 좋을 때 있지?', '한 번만 더 보고 자자, 진짜로', '너는 뭐 볼 때 제일 많이 웃어?'];
const withI = (w) => { const c = w.charCodeAt(w.length - 1) - 44032; return w + (c >= 0 && c < 11172 && c % 28 ? '이' : '가'); };
export function hello() {
  if (Lang.now !== 'ko') { LT.login(); return; }
  const was = readLocal('aiSay'), n = was === null ? Math.floor(Math.random() * SAY.length) : Number(was) || 0; storeLocal('aiSay', String(n + 1));
  LT.login(withI(T(Brand.nameKey(Brand.now))) + ' 내 덕질친구가 돼요', LT.lemon(Brand.now), '“' + SAY[n % SAY.length] + '”');
}
