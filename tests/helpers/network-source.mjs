import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const rootDefault=fileURLToPath(new URL('../../public/',import.meta.url));
export function networkScriptFiles(root=rootDefault) {
  const html=readFileSync(join(root,'v41/views/track56-network.html'),'utf8');
  return [...html.matchAll(/<script\b[^>]*\bsrc="(\/v41\/views\/network\/network(?:-[\w-]+)?\.js)"[^>]*>/g)].map(m=>m[1]).filter(p=>!p.endsWith('/network-model.js')).map(p=>join(root,p.slice(1)));
}
export function networkSource(root=rootDefault) {
  const files=networkScriptFiles(root);
  if(!files.length) throw Error('지도 스크립트 목록이 비어 있다');
  return files.map(f=>readFileSync(f,'utf8')).join('\n');
}
