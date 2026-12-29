// 그림을 빚어 에셋 묶음으로: node sk/build-art.mjs  →  sk/pkg/assets.pack (+ 확인용으로 sk/assets/ 에 풀어 둠)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const { default: B } = await import('./art/models.mjs');
const { pack, files } = B.pack();
fs.mkdirSync(path.join(here, 'pkg'), { recursive: true });
fs.writeFileSync(path.join(here, 'pkg/assets.pack'), pack);
for (const [n, b] of Object.entries(files)) { const f = path.join(here, 'assets', n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); }
console.log(`${B.objects.length} objects, ${B.sheets.length} flat sheets (atlas 4096 x ${B.atlasH}), pack ${(pack.length / 1024).toFixed(0)} KB`);
