// 픽셀 스프라이트: 도형을 각도마다 저해상도로 그린 뒤 빛 방향에 맞춰 명암을 칠함 (64방향 등 미리 그려 둠)
// 화면 한 점 = 월드 2픽셀 기준 크기. render.js 의 픽셀 화면에서 씀
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  // ================================================================== 스프라이트: 도형을 각도마다 래스터 → 빛 계산
  // 재질: r(어두움→밝음 색 단계), h(높이), spec(반짝임), emit(스스로 빛남)
  const MAT = {
    hull: { r: ['#151b2a', '#232c40', '#364259', '#4e5c76', '#6c7b94', '#909fb4', '#b7c4d3', '#dbe4ee', '#f6fbff'], h: 0, spec: 0.7 },
    dark: { r: ['#0b0e16', '#141927', '#1e2536', '#2a3347', '#38435a', '#4a566e'], h: 0.15, spec: 0.4 },
    groove: { r: ['#151b2a', '#232c40', '#364259', '#4e5c76', '#6c7b94', '#909fb4', '#b7c4d3'], h: -0.5 },
    accent: { r: ['#2a0e08', '#561a0c', '#8a2c12', '#c4461c', '#f06a2a', '#ff9a4e', '#ffc98a'], h: 0.05 },
    glass: { r: ['#03141c', '#062838', '#0a4256', '#106478', '#1b8ea2', '#36bccc', '#7fe6ee', '#d4fbff'], h: 0.55, spec: 1 },
    engine: { emit: '#ffd88a' }, engineB: { emit: '#9fe8ff' }, redlight: { emit: '#ff5a5a' },
    flesh: { r: ['#16051c', '#2c0a34', '#46104e', '#641a6c', '#86288e', '#aa3cb0', '#cc5ed0', '#ea8ef0', '#ffc6ff'], h: 0.2, spec: 0.35 },
    chitin: { r: ['#0a0710', '#150f1f', '#221830', '#322344', '#45305a', '#5c4174', '#76568e'], h: 0.35, spec: 0.6 },
    membrane: { r: ['#0e0c22', '#1a1638', '#272452', '#36366c', '#474c86', '#5a64a0'], h: -0.1 },
    eye: { emit: '#ffe14a' }, eyeG: { emit: '#7dffb0' }, eyeR: { emit: '#ff4a3a' },
    earth: { r: ['#120c06', '#22170d', '#352516', '#4a3520', '#61472c', '#7a5c3a', '#977550', '#b8946a'], h: 0, spec: 0.2 },
    steel: { r: ['#0d0f12', '#191c22', '#272b33', '#383e48', '#4c5360', '#636b7a', '#7f8796'], h: 0.4, spec: 0.8 },
    crimson: { r: ['#14030a', '#2a0612', '#460b1c', '#661428', '#8c1e36', '#b42e46', '#d84c5c', '#f2807e', '#ffbca8'], h: 0.2, spec: 0.5 },
    white: { r: ['#3a3f4c', '#5a6070', '#8a92a2', '#c0c8d4', '#eef3f8', '#ffffff'], h: 0.2, spec: 1 },
    gold: { r: ['#2a1c04', '#4a3208', '#7a520e', '#a87418', '#d29a24', '#f2c040', '#ffe27a'], h: 0.2, spec: 0.8 },
    cyan: { r: ['#03202a', '#063a4a', '#0a5a70', '#128098', '#22a8c0', '#4cd2e2', '#9ef2f8'], h: 0.2, spec: 0.8 },
    pink: { r: ['#2a0620', '#4a0c38', '#741656', '#a02478', '#cc3c9c', '#ee6ac0', '#ffa8e0'], h: 0.2, spec: 0.8 }
  };
  for (const k in MAT) if (MAT[k].r) MAT[k].c = MAT[k].r.map(hex);
  const LIGHT = (() => { const v = [-0.5, -0.62, 0.6], l = Math.hypot(...v); return v.map((a) => a / l); })();
  const RIM = [0.62, 0.6], RIMC = [110, 220, 255];

  // 도형: p(다각형), e(타원), s(굵은 선분), r(고리)
  const sh = {
    p: (m, pts) => ({ t: 'p', m, pts }), e: (m, x, y, rx, ry, rot) => ({ t: 'e', m, x, y, rx, ry: ry || rx, rot: rot || 0 }),
    s: (m, x1, y1, x2, y2, w) => ({ t: 's', m, x1, y1, x2, y2, w }), r: (m, x, y, r1, r2) => ({ t: 'r', m, x, y, r1, r2 })
  };
  // 위아래(좌우 날개) 대칭: 원래 도형 뒤에 뒤집은 도형을 붙임
  const mirror = (list) => list.concat(list.map((s) => s.t === 'p' ? { ...s, pts: s.pts.map(([x, y]) => [x, -y]) } : s.t === 'e' ? { ...s, y: -s.y, rot: -s.rot } : s.t === 's' ? { ...s, y1: -s.y1, y2: -s.y2 } : { ...s, y: -s.y }));
  function inside(s, x, y) {
    if (s.t === 'p') { let c = false; const p = s.pts; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; } return c; }
    if (s.t === 'e') { const c = Math.cos(-s.rot), sn = Math.sin(-s.rot), dx = x - s.x, dy = y - s.y, u = dx * c - dy * sn, v = dx * sn + dy * c; return (u * u) / (s.rx * s.rx) + (v * v) / (s.ry * s.ry) <= 1; }
    if (s.t === 's') { const vx = s.x2 - s.x1, vy = s.y2 - s.y1, l2 = vx * vx + vy * vy, t = clamp(((x - s.x1) * vx + (y - s.y1) * vy) / l2, 0, 1), dx = s.x1 + vx * t - x, dy = s.y1 + vy * t - y; return dx * dx + dy * dy <= s.w * s.w; }
    const d = Math.hypot(x - s.x, y - s.y); return d <= s.r2 && d >= s.r1;
  }
  // size 칸짜리 그림을 각도 a 로 그림. 한 칸을 ss×ss 로 쪼개 그린 뒤(가장자리 매끈) 높이 → 법선 → 빛으로 색을 정하고,
  // 색은 재질별 명암 단계로 깔끔하게 끊음(점 느낌). 바깥 1칸 외곽선: 빛 반대쪽은 진하게, 빛 쪽은 옅게
  function bake(shapes, size, a, opt) {
    opt = opt || {};
    const ss = opt.ss || 4, S2 = size * ss, N2 = S2 * S2, half = size / 2, cs = Math.cos(-a), sn = Math.sin(-a);
    const mat = new Int16Array(N2).fill(-1), names = [];
    const mi = (m) => { let k = names.indexOf(m); if (k < 0) { names.push(m); k = names.length - 1; } return k; };
    const ids = shapes.map((sh0) => mi(sh0.m));
    for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) {
      const wx = (i + 0.5) / ss - half, wy = (j + 0.5) / ss - half, x = wx * cs - wy * sn, y = wx * sn + wy * cs;
      for (let k = shapes.length - 1; k >= 0; k--) if (inside(shapes[k], x, y)) { mat[j * S2 + i] = ids[k]; break; }
    }
    // 가장자리까지 거리 (잘게 쪼갠 칸 단위)
    const dist = new Float32Array(N2);
    for (let n = 0; n < N2; n++) dist[n] = mat[n] >= 0 ? 1e4 : 0;
    for (let pass = 0; pass < 2; pass++) for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) {
      const ii = pass ? S2 - 1 - i : i, jj = pass ? S2 - 1 - j : j, n = jj * S2 + ii; if (mat[n] < 0) continue;
      const d = pass ? 1 : -1;
      for (const [ox, oy, w] of [[d, 0, 1], [0, d, 1], [d, d, 1.414], [-d, d, 1.414]]) { const x = ii + ox, y = jj + oy, v = x < 0 || y < 0 || x >= S2 || y >= S2 ? 0 : dist[y * S2 + x]; if (v + w < dist[n]) dist[n] = v + w; }
    }
    const bev = (opt.bevel || 3.2) * ss, hgt = new Float32Array(N2);
    for (let n = 0; n < N2; n++) if (mat[n] >= 0) { const M = MAT[names[mat[n]]]; hgt[n] = Math.sqrt(Math.min(dist[n], bev) / bev) * 1.0 + (M.h || 0); }
    const blur = (src, r) => { const out = new Float32Array(N2); for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) { let s = 0, c = 0; for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) { const x = i + ox, y = j + oy; if (x < 0 || y < 0 || x >= S2 || y >= S2) continue; s += src[y * S2 + x]; c++; } out[j * S2 + i] = s / c; } return out; };
    const sm = blur(hgt, Math.max(1, ss >> 1));
    const shade = new Float32Array(N2), spec = new Uint8Array(N2), rim = new Float32Array(N2);
    const hs = (x, y) => (x < 0 || y < 0 || x >= S2 || y >= S2 || mat[y * S2 + x] < 0 ? -0.2 : sm[y * S2 + x]);
    for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) {
      const n = j * S2 + i; if (mat[n] < 0) continue;
      const k = 1.6 * ss / 2, nx = -(hs(i + 1, j) - hs(i - 1, j)) * k, ny = -(hs(i, j + 1) - hs(i, j - 1)) * k, l = Math.hypot(nx, ny, 1);
      const N0 = nx / l, N1 = ny / l, Nz = 1 / l, nl = N0 * LIGHT[0] + N1 * LIGHT[1] + Nz * LIGHT[2];
      shade[n] = 0.1 + Math.max(0, nl) * 0.98;
      const M = MAT[names[mat[n]]];
      if (M.spec && Math.pow(Math.max(0, 2 * Nz * nl - LIGHT[2]), 22) * M.spec > 0.5) spec[n] = 1;
      rim[n] = Math.max(0, N0 * RIM[0] + N1 * RIM[1]);
    }
    // 한 칸으로 모으기: 많이 차지한 재질, 그 재질의 평균 빛
    const P = size + 2, cv = mk(P, P), g = cv.getContext('2d'), img = g.createImageData(P, P), d = img.data;
    const pm = new Int16Array(size * size).fill(-1), pv = new Float32Array(size * size), lights = [];
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const cnt = {}; let empty = 0;
      for (let v = 0; v < ss; v++) for (let u = 0; u < ss; u++) { const n = (j * ss + v) * S2 + i * ss + u, m = mat[n]; if (m < 0) empty++; else cnt[m] = (cnt[m] || 0) + 1; }
      if (empty * 2 > ss * ss) continue;
      let best = -1, bc = 0; for (const m in cnt) if (cnt[m] > bc) { bc = cnt[m]; best = +m; }
      let sv = 0, sp = 0, rv = 0;
      for (let v = 0; v < ss; v++) for (let u = 0; u < ss; u++) { const n = (j * ss + v) * S2 + i * ss + u; if (mat[n] === best) { sv += shade[n]; sp += spec[n]; rv += rim[n]; } }
      const q = j * size + i; pm[q] = best; pv[q] = sv / bc;
      const M = MAT[names[best]], o = ((j + 1) * P + i + 1) * 4;
      if (M.emit) { const c = hex(M.emit); d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; if (!lights.some(([x, y]) => Math.abs(x - (i - half)) < 3 && Math.abs(y - (j - half)) < 3)) lights.push([i - half + 0.5, j - half + 0.5, M.emit]); continue; }
      let idx = clamp(Math.round(pv[q] * (M.c.length - 1) - 0.15), 0, M.c.length - 1);
      let c = M.c[idx].slice();
      if (sp / bc > 0.35) c = M.c[M.c.length - 1].map((x) => Math.min(255, x + 26));
      const rk = rv / bc;
      if (rk > 0.45) { const k = clamp((rk - 0.45) * 1.1, 0, 0.35); c = c.map((x, z) => x + (RIMC[z] - x) * k); }
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    // 바깥 외곽선
    for (let j = -1; j <= size; j++) for (let i = -1; i <= size; i++) {
      const inS = (x, y) => x >= 0 && y >= 0 && x < size && y < size && pm[y * size + x] >= 0;
      if (inS(i, j)) continue;
      let sx = 0, sy = 0, n = 0;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inS(i + ox, j + oy)) { sx += ox; sy += oy; n++; }
      if (!n) continue;
      const lit = -(sx * LIGHT[0] + sy * LIGHT[1]) / n;   // 빛 쪽을 향한 면이면 +
      const o = ((j + 1) * P + i + 1) * 4, c = lit > 0.25 ? [40, 50, 74] : [6, 8, 16];
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = lit > 0.25 ? 200 : 255;
    }
    g.putImageData(img, 0, 0);
    const sil = mk(P, P), sg = sil.getContext('2d'); sg.drawImage(cv, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#ffffff'; sg.fillRect(0, 0, P, P);
    const shadow = mk(P, P), shg = shadow.getContext('2d'); shg.drawImage(cv, 0, 0); shg.globalCompositeOperation = 'source-in'; shg.fillStyle = '#050a18'; shg.fillRect(0, 0, P, P);
    return { cv, flash: sil, shadow, lights, size: P };
  }
  function bakeSet(shapes, size, steps, opt) { const out = []; for (let k = 0; k < steps; k++) out.push(bake(shapes, size, (k / steps) * TAU, opt)); return { steps, frames: out, at: (a) => out[((Math.round(a / (TAU / steps)) % steps) + steps) % steps] }; }

  // ---------- 모양 정의 (오른쪽(+x)이 기수, 위아래가 좌우 날개)
  const SHIP = mirror([
    sh.p('hull', [[14, 0], [9, -3.6], [1, -8.2], [-6, -11.6], [-11.5, -11.2], [-13.2, -6.2], [-13.2, 0]]),
    sh.p('accent', [[-4.2, -10.2], [-6.2, -11.8], [-8.8, -11.8], [-6.8, -10.2]]),
    sh.p('dark', [[14, 0], [9, -3.6], [7, -3.1], [10.6, 0]]),
    sh.s('groove', 0.5, -7.6, -1.2, 0, 0.45), sh.s('groove', 6.5, -3.2, -6.5, -9.4, 0.4), sh.s('groove', -7, -10.6, -7, -1.2, 0.4),
    sh.p('dark', [[-13.8, -7.2], [-8.6, -7.2], [-8.6, -2.4], [-13.8, -2.4]]),
    sh.s('dark', 7.5, -5.4, 13.2, -5.4, 0.75),
    sh.e('engineB', -14.2, -4.8, 0.9, 1.8),
    sh.e('redlight', -11.2, -10.6, 0.7, 0.7),
    sh.p('hull', [[-10.5, -1.6], [2.5, -1.6], [2.5, 0], [-10.5, 0]]),
    sh.e('glass', 4.4, 0, 3.6, 2.1)
  ]);
  const SWARM = mirror([
    sh.e('membrane', -1.5, -4.6, 3.8, 1.8, -0.45), sh.e('flesh', 0, 0, 5, 3.4), sh.e('chitin', -1.2, 0, 3.6, 2.6),
    sh.s('chitin', 3.6, -1.4, 6.6, -2.8, 0.6), sh.e('eye', 3.1, -0.9, 0.8, 0.8)
  ]);
  const SHOOTER = mirror([
    sh.e('flesh', -2, -7.4, 3.8, 2.6, 0.2), sh.s('chitin', -6, -6, -11, -9, 0.9), sh.e('flesh', 0, 0, 8.2, 6), sh.e('chitin', -1, 0, 6.4, 4.4),
    sh.s('steel', 5, 0, 11.6, 0, 1.3), sh.e('eye', 4.2, -2.2, 0.9, 0.9), sh.s('groove', -5, -3, -5, 0, 0.4)
  ]);
  const TURRET = mirror([sh.e('earth', 0, 0, 9, 9), sh.r('steel', 0, 0, 7.2, 8.2), sh.e('flesh', 0, 0, 5.4, 5.4), sh.s('steel', 2, -1.4, 10.5, -1.4, 0.9), sh.e('eyeR', 0, 0, 1.6, 1.6)]);
  const HIVE = (() => { const r = rnd(3), out = [sh.e('flesh', 0, 0, 23, 17)]; for (let i = 0; i < 9; i++) out.push(sh.e(i % 3 ? 'chitin' : 'flesh', (r() - 0.5) * 30, (r() - 0.5) * 20, 5 + r() * 6, 4 + r() * 4, r() * 3)); for (const [x, y] of [[-9, -5], [6, -7], [-2, 5], [11, 4], [-13, 6]]) { out.push(sh.e('chitin', x, y, 2.8, 2.4)); out.push(sh.e('eyeG', x, y, 1.3, 1.1)); } return out; })();
  const BOSS = (() => { const out = [sh.e('crimson', 0, 0, 20, 20)]; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; out.push(sh.s('chitin', Math.cos(a) * 14, Math.sin(a) * 14, Math.cos(a) * 31, Math.sin(a) * 31, 2.2)); out.push(sh.e('crimson', Math.cos(a + 0.31) * 17, Math.sin(a + 0.31) * 17, 4.6, 3.2, a)); } out.push(sh.r('chitin', 0, 0, 9.5, 12.5)); out.push(sh.e('eye', 0, 0, 7, 7)); out.push(sh.e('crimson', 0, 0, 3, 3)); return out; })();
  const MISSILE = mirror([sh.s('white', -5, 0, 4, 0, 1.3), sh.s('accent', 3.4, 0, 5.4, 0, 0.9), sh.p('dark', [[-5, -1], [-7, -3], [-6.6, 0]]), sh.e('engine', -6.4, 0, 0.8, 0.8)]);
  const EMSL = mirror([sh.s('flesh', -5, 0, 4, 0, 1.4), sh.e('eyeR', 4.6, 0, 1, 1), sh.p('chitin', [[-4, -1], [-6.5, -3.4], [-6, 0]])]);
  const SAM = [sh.e('earth', 0, 0, 9, 9), sh.r('steel', 0, 0, 7.2, 8.2), sh.e('crimson', 0, 0, 5.2, 5.2),
    sh.s('white', 1, -3.2, 7.5, -3.2, 1), sh.s('white', 1, 0, 7.5, 0, 1), sh.s('white', 1, 3.2, 7.5, 3.2, 1), sh.s('accent', 6.6, -3.2, 7.8, -3.2, 1), sh.s('accent', 6.6, 0, 7.8, 0, 1), sh.s('accent', 6.6, 3.2, 7.8, 3.2, 1), sh.e('eyeR', -3, 0, 1.4, 1.4)];
  const scaleShapes = (l, k) => l.map((q) => q.t === 'p' ? { ...q, pts: q.pts.map(([x, y]) => [x * k, y * k]) } : q.t === 'e' ? { ...q, x: q.x * k, y: q.y * k, rx: q.rx * k, ry: q.ry * k } : q.t === 's' ? { ...q, x1: q.x1 * k, y1: q.y1 * k, x2: q.x2 * k, y2: q.y2 * k, w: q.w * k } : { ...q, x: q.x * k, y: q.y * k, r1: q.r1 * k, r2: q.r2 * k });
  const BOMB_BIG = mirror([sh.e('steel', 0, 0, 3.6, 2.6), sh.s('accent', 2.2, 0, 3.4, 0, 1.4), sh.p('dark', [[-3, -1], [-5.4, -3], [-5.4, 0]])]);
  const BOMB = mirror([sh.e('steel', 0, 0, 3.6, 2.6), sh.p('dark', [[-3, -1], [-5.4, -3], [-5.4, 0]])]);
  const ICONS = {
    missile: mirror([sh.s('gold', -6, 0, 5, 0, 1.8), sh.s('accent', 4.4, 0, 7, 0, 1.2), sh.p('gold', [[-5, -1.5], [-8, -5], [-8, 0]])]),
    bomb: mirror([sh.e('accent', 1, 0, 5.4, 4.6), sh.p('dark', [[-3, -1.5], [-7.5, -4.5], [-7.5, 0]])]),
    emp: [sh.r('cyan', 0, 0, 5.2, 7), sh.r('cyan', 0, 0, 1.6, 3), sh.e('cyan', 0, 0, 0.9, 0.9)],
    beam: [sh.e('pink', -4, 0, 3.4, 3.4), sh.s('pink', -2, 0, 8, 0, 1.3), sh.s('white', -1, 0, 8, 0, 0.5)],
    flare: [sh.p('gold', [[0, -8], [1.6, -1.6], [8, 0], [1.6, 1.6], [0, 8], [-1.6, 1.6], [-8, 0], [-1.6, -1.6]]), sh.e('white', 0, 0, 1.8, 1.8)]
  };
  const SPR = {
    ship: bakeSet(SHIP, 32, 64), swarm: bakeSet(SWARM, 18, 32, { bevel: 2.2 }), shooter: bakeSet(SHOOTER, 28, 48), turret: bakeSet(TURRET, 24, 48, { bevel: 2.6 }),
    missile: bakeSet(MISSILE, 16, 32, { bevel: 1.4 }), emsl: bakeSet(EMSL, 16, 32, { bevel: 1.4 }), bomb: bakeSet(BOMB, 12, 16, { bevel: 1.4 }),
    hive: bakeSet(HIVE, 52, 1, { bevel: 6, ss: 3 }), boss: bakeSet(BOSS, 72, 24, { bevel: 4, ss: 2 }),
    sam: bakeSet(SAM, 24, 32, { bevel: 2.6 }),
    // 떨어지는 폭탄: 높이(가까움)에 따라 크기별로 미리 그림 (0 = 가장 큼)
    bombs: [1.9, 1.6, 1.3, 1.05, 0.8, 0.6, 0.45].map((k) => bakeSet(scaleShapes(BOMB_BIG, k), Math.max(6, Math.round(14 * k)), 16, { bevel: 1.4 * k }))
  };
  const ICON = {}; for (const k in ICONS) ICON[k] = bake(ICONS[k], 20, k === 'missile' || k === 'beam' ? -Math.PI / 4 : k === 'bomb' ? Math.PI / 2 : 0, { bevel: 2 });
  window.PX = { SPR, ICON, TAU };
})();
