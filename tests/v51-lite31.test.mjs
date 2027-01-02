// #3376 휴대폰 부분(lite.js): 첫 화면은 같은 코드를 문서 안에 적고, 따로 여는 다섯 화면은 파일을 가장 먼저 부른다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../public/v51/' + path, import.meta.url), 'utf8');

test('#3376 휴대폰 부분: 첫 화면에 적은 코드는 lite.js 와 같고, 여섯 화면은 lite.js 를 스타일보다 먼저 부른다', async () => {
  const file = await read('lite.js'), code = file.slice(file.indexOf('(()=>{')).trim(), home = await read('index.html');
  assert.ok(code.startsWith('(()=>{') && code.endsWith('})();'));
  assert.ok(home.includes('<script>' + code + '</script>'), '첫 화면의 코드가 lite.js 와 같다');
  assert.equal(home.includes('/v51/lite.js"'), false, '첫 화면은 파일을 따로 부르지 않는다');
  assert.ok(home.indexOf('<script>' + code) < home.indexOf('<link rel="stylesheet"'), '스타일보다 먼저 휴대폰인지 정한다');
  for (const page of ['vip', 'agent', 'dance', 'pal', 'guess', 'quiz']) {
    const html = await read(page + '/index.html'), at = html.indexOf('<script src="/v51/lite.js"></script>');
    assert.ok(at > 0, page + ' 는 lite.js 를 부른다');
    assert.ok(at < html.indexOf('<link rel="stylesheet"'), page + ' 는 스타일보다 먼저 부른다');
  }
});
