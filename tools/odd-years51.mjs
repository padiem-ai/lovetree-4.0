// #3376: 디자인 11판 자료에서 사실과 다른 것과 바른 값. 11판의 파일은 그대로 두기로 해서(12-29) 여기서 바로잡는다.
//   디자인의 값이 여기 적은 것과 달라지면 도구가 멈춘다. 그 줄을 보고 삭제하거나 고친다.
// 나온 해: [영상 번호, 디자인에 적힌 해, 바른 해, 까닭]
export const YEAR_FIX = [
  ['GdxvD7r58ng', 2018, 2016, '아이오아이 너무너무너무: 2016년 10월에 나왔다. 2018년은 영상을 다시 올린 해'],
  ['8Zu_yO4pNEY', 2018, 2016, '아이오아이 Dream Girls: 2016년 5월에 나왔다. 2018년은 영상을 다시 올린 해'],
  ['s96hT-UVfjY', 2020, 2019, '이달의 소녀 Butterfly: 2019년 2월에 나왔다. 2020년은 다른 곳에서 올린 해'],
  ['VqrHdwBIoOI', 2012, 2011, '엠블랙 Stay: 2011년 1월에 나왔다. 2012년은 영상을 올린 해'],
  ['7QFnTQUjcHM', 2014, 2012, '시크릿 TALK THAT: 2012년 12월에 나왔다. 2014년은 영상을 올린 해'],
  ['OC6tUsJ6iGI', 2026, 2023, '이채연 KNOCK: 2023년 4월에 나왔다. 2026년은 영상을 올린 해']
];
// 노래 이름: [영상 번호, 디자인에 적힌 이름, 바른 이름, 까닭]
export const NAME_FIX = [
  ['mSnz7g0J-eA', 'Beautiful', 'Beautiful (Part.3)', "워너원: 영상은 2022년의 'Beautiful (Part.3)'이다. 2017년의 노래와 이름이 같아 답이 둘이 됐다"]
];
// 다른 가수의 영상이 든 편(영상 하나짜리): [편, 디자인의 영상 번호, 바른 장면, 까닭]
export const PACK_FIX = [
  ['first-h03', 'BlHv3BbBv6A', { id: 'ZncbtRo7RXs', start: 48, hit: 60, end: 74, note: 'Supernatural' }, '뉴진스의 편인데 영상은 원더걸스의 Tell Me'],
  ['first-g39', 'gQlMMD8auMs', { id: 'FxB6_qaqHlY', start: 52, hit: 64, end: 80, note: 'WAY 4 LUV' }, '플레이브의 편인데 영상은 블랙핑크의 Pink Venom']
];
// 여러 장면이 든 편에서 한 장면의 구간만 고친다: [편, 영상 번호, 디자인의 값, 바른 값, 디자인의 한마디]
export const SCENE_FIX = [
  ['v-g39', 'FxB6_qaqHlY', { start: 225.3, hit: 229.3, end: 239.3, pause: 232.8 }, { start: 60, hit: 64, end: 74, pause: 67.5 }, 'WAY 4 LUV'],
  ['past-g39', 'FxB6_qaqHlY', { start: 225.3, hit: 229.3, end: 235.3 }, { start: 60, hit: 64, end: 70 }, '2024 · WAY 4 LUV'],
  ['yeo-g39', 'FxB6_qaqHlY', { start: 225.3, hit: 229.3, end: 233.3 }, { start: 60, hit: 64, end: 68 }, '이름을 찾아봤다']
];
