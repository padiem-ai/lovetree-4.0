// 사용 설명서의 [바로 해 보기]: 주소 끝의 ?do= 를 보고 그 창을 연다. 앱이 다 열린 뒤 app.js 가 부른다. 들어오지 않았으면 로그인부터다.
// [트리 만들기]는 AI 창 안의 한 칸이다. 창이 그려지면 그 칸을 누른다
const make = async () => { Ask51.open('small'); for (let i = 0; i < 80; i++) { const b = document.querySelector('#askBox .hbMake'); if (b) return b.click(); await new Promise((ok) => setTimeout(ok, 60)); } };
const DO = {
  add: () => Composer.open(), bookmarks: () => Bring.open(), playlist: () => PlaylistImport.ask(), make, ask: () => Ask51.open('small'), gather: () => Ask51.gather(),
  report: () => Space51.record(), taste: () => Space51.record('', 'taste'), pitch: () => LT.go('/space'), story: () => Storybook.weave(), set: () => Mine.open('set'), blocks: () => Mine.open('blocks')
};
export function run(k) {
  history.replaceState(history.state, '', location.pathname);
  if (!Object.hasOwn(DO, k)) return;
  if (!Store.nick && k !== 'ask') LT.login(); else void DO[k]();
}
