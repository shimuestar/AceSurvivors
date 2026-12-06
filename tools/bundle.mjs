// index.html 과 src/*.js 를 파일 하나(dist/AceSurvivors.html)로 합칩니다. 링크나 파일 하나로 공유할 때 씁니다.
// 사용: node tools/bundle.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let html = readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) =>
  '<script>\n' + readFileSync(path.join(root, src), 'utf8').replace(/<\/script/g, '<\\/script') + '\n</script>');
mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'AceSurvivors.html');
writeFileSync(out, html);
console.log('wrote', out, (html.length / 1024).toFixed(1) + ' KB');
