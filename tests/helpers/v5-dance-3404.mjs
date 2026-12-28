// #3404 시험용 춤 묶음: 디자인의 send.js 와 같은 모양(앞머리 길이 · 앞머리 · 자리 숫자 · 손)을 만들어 gzip · base64 로 준다.
import { gzipSync } from 'node:zlib';

export function dancePack({ people = 1, T = 10, hands = false, head = {}, meta = {}, extra = Buffer.alloc(0) } = {}) {
  const J = ['nose', 'wrL', 'wrR'], one = { fps: 30, T, J, hand: false, t0: 0, dur: T / 30, box: [0, 0, 1, 1], at: 1766900000000, who: 'one', h: hands, ...meta };
  const top = Buffer.from(JSON.stringify({ v: 1, name: '화면이 보낸 이름', yt: '', cast: null, looks: [], all: Array(people).fill(one), ...head }));
  const size = Buffer.alloc(4), numbers = Buffer.alloc(people * T * (J.length * 6 + (hands ? 42 : 0)));
  size.writeUInt32BE(top.length);
  for (let i = 0; i < numbers.length; i += 1) numbers[i] = i * 7 % 251;
  return gzipSync(Buffer.concat([size, top, numbers, extra])).toString('base64');
}
