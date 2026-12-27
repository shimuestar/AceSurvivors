const { chromium } = require('playwright'), fs = require('fs');
// 석림(스테이지 8)의 지형 자료를 게임에서 뽑아 냄: node sk/art/karst-dump.cjs <자료 폴더>  → h.f32(높이) b.f32(오염도) meta.json(기둥·지상 적 자리)
// 맵 씨앗이나 기둥 규칙을 바꾸면 이것과 karst-bake.mjs 를 다시 돌려야 함
const OUT = process.argv[2], path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200)));
  await p.route('**/cdn.jsdelivr.net/**', (r) => r.abort()); await p.route('**/fonts.g*/**', (r) => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../../index.html') ); await p.waitForTimeout(800);
  await p.evaluate(() => { G.setStage(7); G.start(); }); await p.waitForTimeout(300);
  const meta = await p.evaluate(() => ({ seed: CFG.world.seed, wseed: W.seed, theme: W.theme, pillars: G.pillars.map((q) => ({ x: q.x, y: q.y, r: q.r, size: q.size, kind: q.kind, peak: !!q.peak, v: q.v, turn: q.turn })), isles: CFG.karst.isles.map(([x, y, r]) => ({ x, y, r })), ground: G.enemies.filter((e) => e.ground).map((e) => ({ t: e.type, x: e.x, y: e.y, r: e.r })) }));
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta)); console.log(meta.seed, meta.wseed, meta.theme, meta.pillars.length, meta.ground.length);
  const N = 2560, out = [Buffer.alloc(N * N * 4), Buffer.alloc(N * N * 4)];
  for (let y0 = 0; y0 < N; y0 += 256) { const s = await p.evaluate(({ y0, N }) => { const a = new Float32Array(N * 256 * 2); for (let y = 0; y < 256; y++) for (let x = 0; x < N; x++) { const wx = (x + 0.5) * 2, wy = (y0 + y + 0.5) * 2; a[y * N + x] = W.height(wx, wy); a[N * 256 + y * N + x] = W.blight(wx, wy); }
      const u = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }, { y0, N });
    const buf = Buffer.from(s, 'base64'), half = buf.length / 2; buf.copy(out[0], y0 * N * 4, 0, half); buf.copy(out[1], y0 * N * 4, half); }
  fs.writeFileSync(path.join(OUT, 'h.f32'), out[0]); fs.writeFileSync(path.join(OUT, 'b.f32'), out[1]); await b.close(); })();
