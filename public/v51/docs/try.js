// 사용 설명서의 [바로 해 보기]: 주소 끝의 ?do= 를 보고 그 창을 연다. 앱이 다 열린 뒤 app.js 가 부른다. 들어오지 않았으면 로그인부터다.
// [트리 만들기]는 AI 창 안의 한 칸이다. 창이 그려지면 그 칸을 누른다
const make = async () => { Ask51.open('small'); for (let i = 0; i < 80; i++) { const b = document.querySelector('#askBox .hbMake'); if (b) return b.click(); await new Promise((ok) => setTimeout(ok, 60)); } };
const DO = {
  add: () => Composer.open(), bookmarks: () => Bring.open(), playlist: () => PlaylistImport.ask(), make, ask: () => Ask51.open('small'), gather: () => Ask51.gather(),
  report: () => Space51.record(), taste: () => Space51.record('', 'taste'), pitch: () => LT.go('/space'), story: () => Storybook.weave(), set: () => Mine.open('set'), blocks: () => Mine.open('blocks')
};
// #789 ①: 유튜브 [공유]로 받은 주소가 이 탭에 잠깐 있으면 그 영상으로 담기 창을 연다.
// 담기 창을 열거나 그만두면 받은 주소는 바로 지운다. 들어오지 않았으면 로그인부터 하고, 로그인이 끝나면 돌아와서 연다.
const share = async () => {
  const m = await import('/v51/share-in.mjs');
  const slot = m.createShareSlot(sessionStorage);
  const strip = () => history.replaceState(history.state, '', location.pathname);
  const done = () => { slot.clear(); strip(); };
  const got = slot.read();
  if (got === null) return strip();                              // 받은 것이 없다
  const video = got ? m.videoOf(got) : null;
  if (!video) { done(); LT.toast(T('shareNotVideo')); return; }   // 담을 수 있는 영상 주소가 아니다
  if (Store.nick) { done(); void Composer.open({ url: video.url }); return; }
  // 들어오지 않았으면 로그인부터. 로그인 창을 그만두면 받아 둔 주소를 지우고 ?do= 도 남기지 않는다.
  // 서버 로그인은 지금 주소(?do=share)를 적어 두고 돌아오므로, 누르기 전까지는 주소를 그대로 둔다.
  const dlg = document.getElementById('join');
  const closed = () => { if (!Store.nick) { slot.clear(); strip(); } dlg.removeEventListener('close', closed); };
  dlg.addEventListener('close', closed);
  if (account.server()) { LT.login(); return; }
  // 미리 보기(서버 없음)는 별명 칸을 거쳐 들어온 뒤 이어서 담기 창을 연다.
  LT.join({ run: async () => { done(); setTimeout(() => Composer.open({ url: video.url }), 0); return null; } });
};
export function run(k) {
  if (k === 'share') return void share();
  history.replaceState(history.state, '', location.pathname);
  if (!Object.hasOwn(DO, k)) return;
  if (!Store.nick && k !== 'ask') LT.login(); else void DO[k]();
}
