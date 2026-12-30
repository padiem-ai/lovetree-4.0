// #3135 대문에서 여는 놀이 목록. 놀이판을 실행하지 않고 원본의 자료 선언만 읽는다.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'acorn';
import { doorPictures } from './v51-door-pictures.mjs';
import { nameKey } from '../public/v51/limone/play-words.js';

const body = file => parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' }).body;
const data = file => body(file).find(s => s.type === 'ExportDefaultDeclaration').declaration;
const key = p => p.key.name ?? p.key.value;
function literal(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'ArrayExpression') return node.elements.map(literal);
  if (node.type === 'ObjectExpression') return Object.fromEntries(node.properties.map(p => [key(p), literal(p.value)]));
  throw new Error('놀이 자료 선언이 달라졌습니다: ' + node.type);
}

export function makePlayIndex(root) {
  const dir = join(root, 'v51/limone'), games = join(root, 'v5/limone/games');
  const known = new Set(literal(data(join(games, 'list.js'))));
  const declarations = body(join(dir, 'arcade.js')).map(s => s.type === 'ExportNamedDeclaration' ? s.declaration : s)
    .filter(d => d?.type === 'VariableDeclaration').flatMap(d => d.declarations);
  const get = name => literal(declarations.find(d => d.id.name === name).init);
  const menu = get('MENU'), names = get('MENU_NAME'), text = get('GAME_TEXT');
  const cards = {};
  for (const [, , ids] of menu) for (const id of ids) {
    if (!known.has(id) || !/^[\w-]+$/.test(id) || Object.hasOwn(cards, id)) throw new Error('놀이 등록 확인: ' + id);
    const game = data(join(games, id, 'index.js'));
    const field = k => game.properties.find(p => key(p) === k).value;
    if (literal(field('id')) !== id) throw new Error('놀이 번호 불일치: ' + id);
    const title = field('title');
    const translated = title.type === 'CallExpression' && title.callee.name === 'T' && title.arguments.length === 1;
    const fallback = translated ? literal(title.arguments[0]) : text[id]?.[0];
    const label = ko => nameKey(id, names, ko) || text[id]?.[0] || fallback;
    const shot = '/v51/limone/play/' + id + '.webp';
    if (!existsSync(join(root, shot))) throw new Error('놀이 그림이 없습니다: ' + id);
    cards[id] = { key: label(false), ko: label(true), title: translated ? undefined : literal(title), shot };
  }
  return '// tools/v51-play-index.mjs에서 자동 생성. 원본 놀이와 메뉴를 수정하세요.\n' +
    'export const menu = ' + JSON.stringify(menu) + ';\n' +
    'export const games = ' + JSON.stringify(cards, null, 2) + ';\n';
}

export function playIndex51() {
  let source, target;
  return {
    name: 'v51-play-index', apply: 'build',
    configResolved(c) { source = c.publicDir; target = resolve(c.root, c.build.outDir); },
    // public 복사 뒤, 주소에 해시를 붙이기 전이다.
    writeBundle() {
      const dir = join(target, 'v51/limone');
      writeFileSync(join(dir, 'play-index.mjs'), makePlayIndex(source));
      for (const [file, text] of Object.entries(doorPictures(source))) writeFileSync(join(dir, file), text);
    }
  };
}
