// #3180 놀이의 편: 서버가 받는 편 번호의 목록. 여기 없는 이름은 받지 않는다.
// 놀이마다 "편 번호:장면 수". 화면 자료(public/v51/limone/packs-index.mjs)와 같아야 하고, 어긋나면 tests/v5-play-packs-3180.test.mjs 가 잡는다.
const LIST = {
  laugh: 'laugh-bts:8 laugh-skz:8 laugh-atz:8 laugh-riize:8 laugh-cortis:6 laugh-svt:8 laugh-aespa:6 laugh-ive:8 ' +
    'laugh-rsc:8 laugh-h2h:6 laugh-illit:8 laugh-twice:8 laugh-nmixx:6 laugh-bp:8 laugh-rm:6 laugh-jin:8 ' +
    'laugh-suga:8 laugh-jhope:8 laugh-jimin:8 laugh-v:8 laugh-jk:8 laugh-men:46 laugh-women:58',
  cup: 'cup-bts:16 cup-skz:16 cup-atz:16 cup-riize:16 cup-cortis:16 cup-svt:16 cup-aespa:16 cup-ive:16 ' +
    'cup-rsc:16 cup-h2h:16 cup-illit:16 cup-twice:16 cup-nmixx:16 cup-bp:12 cup-rm:9 cup-jin:12 ' +
    'cup-suga:11 cup-jhope:10 cup-jimin:11 cup-v:11 cup-jk:11 cup-men:28 cup-women:32 cup-handsome:16 ' +
    'cup-pretty:8',
  v: 'v-bts:12 v-skz:10 v-atz:12 v-riize:9 v-cortis:6 v-svt:10 v-aespa:11 v-ive:10 ' +
    'v-rsc:6 v-h2h:8 v-illit:7 v-twice:9 v-nmixx:8 v-bp:8 v-men:24 v-women:32 ' +
    'scene-bts:13 scene-skz:10 scene-atz:12 scene-riize:9 scene-cortis:6 scene-svt:10 scene-aespa:11 scene-ive:10 ' +
    'scene-rsc:6 scene-h2h:8 scene-illit:7 scene-twice:9 scene-nmixx:8 scene-bp:8 scene-men:24 scene-women:32',
  past: 'past-bts:6 past-skz:6 past-atz:6 past-riize:6 past-svt:6 past-aespa:6 past-ive:6 past-twice:6 ' +
    'past-nmixx:6 past-bp:6',
  stop: 'stop-bts:1 stop-skz:1 stop-atz:1 stop-riize:1 stop-cortis:1 stop-aespa:1 stop-ive:1 stop-rsc:1 ' +
    'stop-h2h:1 stop-svt:1 stop-illit:1 stop-twice:1 stop-nmixx:1 stop-v:1 stop-jimin:1 stop-jk:1 ' +
    'stop-jin:1 stop-rm:1 stop-suga:1 stop-jhope:1',
  yeo: 'yeo-bts:5 yeo-skz:5 yeo-atz:5 yeo-riize:5 yeo-cortis:5 yeo-svt:5 yeo-aespa:5 yeo-ive:5 ' +
    'yeo-rsc:5 yeo-h2h:5 yeo-illit:5 yeo-twice:5 yeo-nmixx:5 yeo-bp:5 yeo-rm:5 yeo-jin:5 ' +
    'yeo-suga:5 yeo-jhope:5 yeo-jimin:5 yeo-v:5 yeo-jk:5',
  binge: 'binge-bts:7 binge-skz:7 binge-atz:6 binge-riize:6 binge-cortis:5 binge-svt:7 binge-aespa:5 binge-ive:6 ' +
    'binge-rsc:6 binge-h2h:5 binge-illit:5 binge-twice:6 binge-nmixx:7 binge-bp:5',
  first: 'first-bts:1 first-skz:1 first-atz:1 first-riize:1 first-cortis:1 first-aespa:1 first-ive:1 first-rsc:1 ' +
    'first-h2h:1 first-svt:1 first-bp:1 first-illit:1 first-twice:1 first-nmixx:1 first-v:1 first-jimin:1 ' +
    'first-jk:1 first-jin:1 first-rm:1 first-suga:1 first-jhope:1'
};
export const V5_PLAY_PACKS = Object.freeze(Object.fromEntries(Object.entries(LIST).flatMap(([game, list]) => list.split(' ').map((item) => {
  const [id, rows] = item.split(':');
  return [id, Object.freeze({ game, rows: Number(rows) })];
}))));
export const packOf = (id) => (typeof id === 'string' && Object.hasOwn(V5_PLAY_PACKS, id) ? V5_PLAY_PACKS[id] : null);
