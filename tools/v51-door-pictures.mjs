// 대문 그림에만 쓰는 조각. 목록에 있는 세 순간, 재생용 자료와 영상 제목 묶음은 싣지 않는다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { B51 } from '../public/v51/limone/boards51.js';

export function doorPictures(root) {
  const gallery = readFileSync(join(root, 'v51/limone/gallery.js'), 'utf8');
  const examples = new Set(Array.from(gallery.matchAll(/\bat\('([\w]+)'\)/g), m => m[1]));
  if (!examples.size) throw Error('모양 그림의 보기 트리가 없습니다');
  function moduleFor(ids) {
    const lines = Array.from(ids, key => {
      // 책과 목록의 시간 표시, 달력의 날짜까지 원래 그림과 같다. 다른 그림에는 구간을 넣지 않는다.
      const rows = B51[key].slice(3).map(([id, start, end, hit, note, shape, vertical, at]) => {
        if (!note) throw Error('그림의 한마디가 없습니다: ' + key);
        const row = [id, note, shape];
        if (vertical || at) row.push(!!vertical);
        if (at) row.push(at);
        if (key === 'sc_book' || key === 'tt_all') return [id, note, shape, !!vertical, at || 0, start, end, hit];
        return row;
      });
      return '  ' + JSON.stringify(key) + ': ' + JSON.stringify(rows);
    });
    return '// tools/v51-door-pictures.mjs 에서 뽑은 대문 그림.\nexport default {\n' + lines.join(',\n') + '\n};\n';
  }
  return { 'easy-pictures.mjs': moduleFor(['p2_animal']), 'shape-pictures.mjs': moduleFor(examples) };
}
