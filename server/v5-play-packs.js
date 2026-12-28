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
// 11판에서 더한 편(#3376)
const MORE = {
  cup: 'cup-old:16 cup-trot:8 cup-kdrama:16 cup-pov:16 cup-ball:8 cup-pet:10 cup-live:8 cup-film:8 ' +
    'cup-now:16 cup-movie:16 cup-sport:13 cup-g01:16 cup-g02:9 cup-g03:16 cup-g04:16 cup-g05:15 ' +
    'cup-g07:8 cup-g08:16 cup-g09:15 cup-g11:13 cup-g12:14 cup-g13:9 cup-g14:13 cup-g15:16 ' +
    'cup-g16:12 cup-g17:8 cup-g18:10 cup-g19:14 cup-g20:16 cup-g21:16 cup-g22:16 cup-g23:13 ' +
    'cup-g24:16 cup-g25:13 cup-g26:16 cup-g27:12 cup-g28:12 cup-g29:16 cup-g30:10 cup-g31:16 ' +
    'cup-g32:16 cup-g33:16 cup-g34:12 cup-g35:14 cup-g36:15 cup-g37:12 cup-g38:12 cup-g39:11 ' +
    'cup-g40:16 cup-g41:16 cup-g42:14 cup-g43:16 cup-g44:8 cup-g45:12 cup-g46:16 cup-g47:11 ' +
    'cup-g48:11 cup-g49:14 cup-g50:9 cup-g51:16 cup-g52:14 cup-g53:13 cup-g54:9 cup-g57:13 ' +
    'cup-g58:16 cup-g59:12 cup-g60:12 cup-g62:14 cup-g63:10 cup-g64:16 cup-g66:13 cup-g67:9 ' +
    'cup-g69:15 cup-rkm1:15 cup-rkm2:16 cup-rkf1:9 cup-rkf2:16',
  v: 'who-old:18 v-old:24 scene-kdrama:15 who-pov:16 who-2002:4 scene-film:8 scene-now:16 scene-movie:16 ' +
    'song-men:40 song-women:40 song-solo:40 song-trot:24 song-hybe:35 song-sm:35 song-jyp:20',
  past: 'past-old:6',
  binge: 'binge-old:7 binge-idol2:5 binge-trot:7 binge-kdrama:6 binge-pov:7 binge-cook:5 binge-live:7 binge-talk:5 ' +
    'binge-god:5 binge-sport:6 binge-nfl:5 binge-g01:7 binge-g02:7 binge-g03:7 binge-g04:7 binge-g05:7 ' +
    'binge-g06:7 binge-g07:7 binge-g08:7 binge-g09:7 binge-g10:6 binge-g11:7 binge-g12:7 binge-g13:7 ' +
    'binge-g14:7 binge-g15:7 binge-g16:7 binge-g17:7 binge-g18:7 binge-g19:7 binge-g20:7 binge-g21:7 ' +
    'binge-g22:7 binge-g23:7 binge-g24:7 binge-g25:7 binge-g26:7 binge-g27:7 binge-g28:7 binge-g29:7 ' +
    'binge-g30:7 binge-g31:7 binge-g32:7 binge-g33:7 binge-g34:7 binge-g35:7 binge-g36:7 binge-g37:7 ' +
    'binge-g38:7 binge-g39:7 binge-g40:7 binge-g41:7 binge-g42:7 binge-g43:7 binge-g44:7 binge-g45:7 ' +
    'binge-g46:7 binge-g47:7 binge-g48:7 binge-g49:7 binge-g50:7 binge-g51:7 binge-g52:7 binge-g53:7 ' +
    'binge-g54:7 binge-g55:6 binge-g56:6 binge-g57:7 binge-g58:7 binge-g59:7 binge-g60:7 binge-g61:7 ' +
    'binge-g62:7 binge-g63:7 binge-g64:7 binge-g65:7 binge-g66:7 binge-g67:7 binge-g68:6 binge-g69:7 ' +
    'binge-rkm1:10 binge-rkm2:10 binge-rkf1:9 binge-rkf2:10 binge-rkb:5',
  yeo: 'yeo-wooseok:5 yeo-son:5',
  first: 'first-wooseok:1',
  laugh: 'laugh-pet:8'
};
export const V5_PLAY_PACKS = Object.freeze(Object.fromEntries([LIST, MORE].flatMap((set) => Object.entries(set)).flatMap(([game, list]) => list.split(' ').map((item) => {
  const [id, rows] = item.split(':');
  return [id, Object.freeze({ game, rows: Number(rows) })];
}))));
export const packOf = (id) => (typeof id === 'string' && Object.hasOwn(V5_PLAY_PACKS, id) ? V5_PLAY_PACKS[id] : null);
