// 천공 석림의 땅을 굽는 도구.
//
//   node sk/art/karst-bake.mjs <자료 폴더> <결과 폴더>
//
// 게임의 지형 함수(W.height)·오염도(W.blight)·기둥 자리를 뽑아 둔 자료(sk/art/karst-dump.cjs)를 읽어
//   1) 땅의 높이를 빚고 (협곡 바닥 −130 … 섬 윗면 0 … 섬 위 바위 +26, 1점 = 1px)
//   2) 게임 카메라에서 보이는 겉면을 찾아 (앞에 있는 벼랑이 뒤를 가림)
//   3) 점마다 빛을 계산하고 (해의 방향과 면의 각도, 다른 바위가 드리운 그림자, 틈새의 그늘)
//   4) 재질마다 정해 둔 색 계단에 맞춰 그림 한 장(2560×1920)으로 구움.
// 결과 그림은 색이 아니라 정보임: R = 색 번호(색 계단 × 8 + 밝기), G = 높이 + 160, B = 물이 흐르는 자리의 차례. 바닥 셰이더(sk/ground.wgsl 의 karst_*)가 색으로 바꾸고 물을 움직임.
//
// 빛을 칠하지 않고 계산하는 것, 색 계단, 깊이마다 톤을 묶는 방법은 pixelcore (https://github.com/xikhar/pixelcore, MIT, © 2026 Shikhar) 의 그림 원칙을 따름.
import { rim, LIFT, PIT_DY } from './karst-isle-shape.mjs';
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'; import { fileURLToPath } from 'node:url';
const [SRC, OUT] = workerData ? workerData.dirs : process.argv.slice(2), PARTS = 4, ME = workerData ? workerData.part : 0, N = 2560, R0 = 1920, SQ = 0.75, LAND = 0.535, W = N - 1, T0 = Date.now();
const f32 = (n) => { const b = fs.readFileSync(path.join(SRC, n)); return new Float32Array(b.buffer, b.byteOffset, N * N); };
const h = f32('h.f32'), bl = f32('b.f32'), meta = JSON.parse(fs.readFileSync(path.join(SRC, 'meta.json')));
const log = (s) => isMainThread && console.log(((Date.now() - T0) / 1000).toFixed(1) + 's ' + s);
const wr = (v) => ((v % N) + N) % N, at = (x, y) => wr(y) * N + wr(x), wd = (d) => d - Math.round(d / N) * N;
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y, s) => { let q = Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(y | 0, 0x85ebca77) ^ Math.imul(s | 0, 0x27d4eb2f); q = Math.imul(q ^ (q >>> 15), 0x2c1b3c6d); q = Math.imul(q ^ (q >>> 12), 0x297a2d39); return ((q ^ (q >>> 15)) >>> 0) / 4294967296; };
// 맵 한 바퀴로 이어지는 부드러운 노이즈. cells: 맵 너비를 몇 칸으로 나누는지
const noise = (x, y, cells, s) => { const k = cells / N, fx = x * k, fy = y * k, ix = Math.floor(fx), iy = Math.floor(fy), u0 = fx - ix, v0 = fy - iy, u = u0 * u0 * (3 - 2 * u0), v = v0 * v0 * (3 - 2 * v0), w = (a) => ((a % cells) + cells) % cells, a = w(ix), b = w(ix + 1), c = w(iy), d = w(iy + 1);
  return mix(mix(hash(a, c, s), hash(b, c, s), u), mix(hash(a, d, s), hash(b, d, s), u), v); };
const field = (cells, s) => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[y * N + x] = noise(x, y, cells, s); return o; };

// 빛 계산이 가장 오래 걸리므로 화면을 네 띠로 나눠 동시에 셈 (같은 땅을 똑같이 빚은 뒤 제 띠만 맡음)
const jobs = isMainThread ? [1, 2, 3].map((part) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { dirs: [SRC, OUT], part } }); w.on('message', ok); w.on('error', no); })) : [];

// ---------------------------------------------------------------- 재질
const ROCK = 0, SLAB = 1, PINE = 2, MOSS = 3, WATER = 4, FLOW = 5, OBS = 6, GLOW = 7, MAPLE = 8, GINK = 9, PAVE = 10, FOAM = 11, GRAV = 12, PLUM = 13, WOOD = 14, RAIL = 15, HULL = 16, VIOL = 17, BLI = 18;
const H = new Float32Array(N * N).fill(-999), M = new Uint8Array(N * N), A = new Uint8Array(N * N), V = new Int8Array(N * N);   // 높이, 재질, 물 차례, 덩어리마다 다른 톤(-1..1)
const isles = meta.isles.map((q) => ({ x: q.x / 2, y: q.y / 2 + PIT_DY, r: q.r / 2 }));   // 큰 섬이 뜯겨 나온 자리
const near = meta.ground.map((g) => [g.x / 2, g.y / 2, g.r / 2 + (g.t === 'hive' ? 40 : 18)]).concat(isles.flatMap((q) => [[q.x, q.y, q.r + 14], [q.x, q.y - PIT_DY, q.r]])), pil = meta.pillars.map((q) => ({ ...q, x: q.x / 2, y: q.y / 2, r: q.r / 2 })), peaks = pil.filter((q) => q.peak);
const busy = (x, y, m) => near.some((g) => Math.hypot(wd(x - g[0]), wd(y - g[1])) < g[2] + m) || pil.some((q) => Math.hypot(wd(x - q.x), wd(y - q.y)) < q.r + m);

// ---------------------------------------------------------------- 1) 협곡 바닥과 강
const FLOOR = -128, clump = field(7, 1), clump2 = field(19, 2), rv = field(5, 3), rv2 = field(16, 4), n40 = field(40, 5), n90 = field(90, 6), n220 = field(220, 7), n512 = field(512, 8);
// 물가까지의 거리(점). 0보다 작으면 물. 물은 딱 정한 만큼만: 넓은 골짜기에 호수 둘, 그 둘을 잇는 강 한 줄기 (땅과 광석을 피해 굽이치는 길을 찾아 냄)
const WET = new Float32Array(N * N).fill(1e4), lakes = [];
{ const G0 = 8, C = N / G0, cost = new Float32Array(C * C), land = (x, y) => h[at(Math.round(x), Math.round(y))] >= LAND;
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const x = i * G0 + 4, y = j * G0 + 4; let c = 1 + 9 * n40[at(x, y)] ** 2 + 14 * Math.max(0, rv2[at(x, y)] - 0.45); if (land(x, y)) c = 400; else { for (let k = 0; k < 8; k++) if (land(x + Math.cos(k * 0.785) * 44, y + Math.sin(k * 0.785) * 44)) { c += 50; break; } for (let q = 40; q < 170; q += 16) if (land(x, y + q)) { c += 34; break; } if (busy(x, y, 30)) c += 90; } cost[j * C + i] = c; }
  const open = (x, y, r) => { let v = 0; for (let k = 0; k < 24; k++) for (const e of [0.35, 0.7, 1.05]) { const a = k * 0.2618; v += cost[(wr(Math.round(y + Math.sin(a) * r * e)) / G0 | 0) * C + (wr(Math.round(x + Math.cos(a) * r * e)) / G0 | 0)] > 13 ? 1 : 0; } return v; };
  for (const r of [120, 98]) { let best = null; for (let k = 0; k < 5000; k++) { const x = hash(k, r, 33) * N, y = hash(k, r, 34) * N; if (lakes.length) { const d = Math.hypot(wd(x - lakes[0][0]), wd(y - lakes[0][1])); if (d < 950 || d > 1400) continue; } else { const d = Math.hypot(wd(x - N / 2), wd(y - N / 2)); if (d < 230 || d > 430) continue; }   // 첫 호수는 시작 지점 가까이
      const v = open(x, y, r) + hash(k, r, 35); if (!best || v < best[0]) best = [v, x, y]; } lakes.push([best[1], best[2], r]); }
  const cell = (q) => (q[1] / G0 | 0) * C + (q[0] / G0 | 0), from = cell(lakes[0]), to = cell(lakes[1]), D = new Float32Array(C * C).fill(1e9), prev = new Int32Array(C * C).fill(-1), Q = []; D[from] = 0; Q[0] = [from];
  for (let b = 0; b < Q.length; b++) { for (const c of Q[b] || []) { if (Math.floor(D[c]) !== b) continue; const i = c % C, j = c / C | 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (u || v) { const e = ((j + v + C) % C) * C + (i + u + C) % C, d = D[c] + cost[e] * (u && v ? 1.414 : 1); if (d < D[e]) { D[e] = d; prev[e] = c; (Q[Math.floor(d)] ||= []).push(e); } } } Q[b] = null; }
  let P = []; for (let c = to; c >= 0; c = prev[c]) { const x = c % C * G0 + 4, y = (c / C | 0) * G0 + 4, l = P[P.length - 1]; P.push(l ? [l[0] + wd(x - l[0]), l[1] + wd(y - l[1])] : [x, y]); }
  for (let n = 0; n < 9; n++) P = P.map((q, i) => (i && i < P.length - 1 ? [(P[i - 1][0] + 2 * q[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * q[1] + P[i + 1][1]) / 4] : q));
  for (let k = 1; k < P.length; k++) for (let e = 0; e < 4; e++) { const x = mix(P[k - 1][0], P[k][0], e / 4), y = mix(P[k - 1][1], P[k][1], e / 4), x0 = Math.round(x), y0 = Math.round(y); for (let dy = -72; dy <= 72; dy++) for (let dx = -72; dx <= 72; dx++) { const i = at(x0 + dx, y0 + dy), d = Math.hypot(x0 + dx - x, y0 + dy - y) - 11 - 9 * n40[i]; if (d < WET[i]) WET[i] = d; } }
  for (const [x, y, r] of lakes) { const R = Math.ceil(r * 1.4) + 70, s = x * 0.37; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const a = Math.atan2(dy, dx), i = at(Math.round(x) + dx, Math.round(y) + dy); WET[i] = Math.min(WET[i], Math.hypot(dx, dy * 1.12) - r * (0.9 + 0.14 * Math.sin(a * 2 + s) + 0.09 * Math.sin(a * 3 + s * 2.3)) - (n40[i] - 0.5) * 22); } }
  log('강 ' + Math.round(P.length * G0) + 'px, 호수 자리 ' + JSON.stringify(lakes.map((q) => q.map(Math.round)))); }
for (let i = 0; i < N * N; i++) { const q = WET[i] + (n220[i] - 0.5) * 4; H[i] = FLOOR + (n40[i] - 0.5) * 16 + (n90[i] - 0.5) * 6 + ss(6, 60, q) * 10; M[i] = MOSS;
  if (q < 0) { H[i] = FLOOR - 6; M[i] = WATER; } else if (q < 6) { H[i] = FLOOR - 4 + (n220[i] > 0.5 ? 1 : 0); M[i] = GRAV; } }
log('바닥');

// ---------------------------------------------------------------- 2) 돌기둥 숲: 세로로 골이 팬 사암 기둥. 턱이 두셋 지고, 꼭대기는 솔숲이나 맨바위
// 기둥 하나. top 꼭대기 높이, r 반지름, foot 밑동이 닿는 높이(그 아래는 다른 땅이 가림)
function column(cx, cy, r, top, seed, o = {}) {
  const lobes = 5 + Math.floor(hash(seed, 1, 11) * 4), rot = hash(seed, 2, 11) * 6.283, sq = 0.12 + 0.16 * hash(seed, 3, 11), R = Math.ceil(r * 1.75) + 3, l1 = 6 + hash(seed, 4, 11) * 12, l2 = l1 + 10 + hash(seed, 5, 11) * 24, tilt = (hash(seed, 6, 11) - 0.5) * 6, tone = hash(seed, 7, 11) < 0.3 ? 1 : hash(seed, 8, 11) < 0.25 ? -1 : 0, flat = o.solid ? 1 : 0.7 + 0.16 * hash(seed, 9, 11);
  cx = Math.round(cx); cy = Math.round(cy);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const d0 = Math.hypot(dx, dy); if (d0 > R) continue;
    const a = Math.atan2(dy, dx) + rot, ribs = Math.abs(((a / 6.283) * lobes * 2 + 40) % 1 - 0.5) * 2;   // 세로 골
    const sector = Math.floor((a / 6.283) * lobes * 2 + 40), rr = r * (1 + sq * Math.cos(a * 4) * 0.5 + (hash(sector, seed, 12) - 0.5) * 0.2 - (ribs > 0.78 ? 0.09 : 0)), q = d0 / rr;
    const i = at(cx + dx, cy + dy); let z;
    if (q < flat) z = top + tilt * (dx / r) * 0.3; else if (q < flat + 0.14 && !o.solid) z = top - l1 * (0.7 + 0.6 * hash(sector, seed, 13)); else if (q < 1) z = top - l2 * (0.7 + 0.6 * hash(sector >> 1, seed, 14)) * (o.solid ? 0.3 : 1); else z = FLOOR + 22 * (1 - (q - 1) / 0.7) + (hash((cx + dx) >> 2, (cy + dy) >> 2, seed) - 0.5) * 7;
    if (z > H[i]) { H[i] = Math.round(z); M[i] = q < 1 ? (q < flat && !o.bare ? SLAB : ROCK) : MOSS; V[i] = tone; A[i] = 0; }
  }
}
const landish = (x, y, m) => { for (let k = 0; k < 8; k++) if (h[at(Math.round(x + Math.cos(k * 0.785) * m), Math.round(y + Math.sin(k * 0.785) * m))] >= LAND) return true; return h[at(Math.round(x), Math.round(y))] >= LAND; };
const sites = [], trees = [];   // 꼭대기에 솔을 심을 자리: x, y, 반지름, 높이
for (const [cells, p, r0, r1, z0, z1, s] of [[N / 250, 0.8, 38, 56, -44, -62, 19], [N / 80, 0.62, 17, 31, -48, -84, 20], [N / 46, 0.6, 9, 16, -58, -100, 21], [N / 26, 0.42, 4.5, 8, -74, -112, 22]]) {
  const cs = N / cells, nc = Math.floor(cells);
  for (let cj = 0; cj < nc; cj++) for (let ci = 0; ci < nc; ci++) {
    let x = (ci + 0.2 + 0.6 * hash(ci, cj, s)) * (N / nc), y = (cj + 0.2 + 0.6 * hash(ci, cj, s + 1)) * (N / nc); const i = at(Math.floor(x), Math.floor(y)), dens = ss(0.32, 0.62, clump[i] * 0.6 + clump2[i] * 0.4);
    if (hash(ci, cj, s + 2) > 0.87 * p * (0.25 + 1.05 * dens)) continue;
    const r = mix(r0, r1, hash(ci, cj, s + 3) ** 1.3); const wet = () => WET[at(Math.floor(x), Math.floor(y))] < r * 1.05 + 4 || ([16, 34, 52, 70, 88].some((q) => [-0.6, 0.6].some((e) => WET[at(Math.floor(x + e * r), Math.floor(y - r - q))] < (q > 40 ? -5 : 0)))); for (let k = 0; k < 14 && wet(); k++) { x = (ci + 0.5 + (hash(ci + k * 57, cj, s + 9) - 0.5) * (1 + k * 0.07)) * (N / nc); y = (cj + 0.5 + (hash(ci + k * 57, cj, s + 10) - 0.5) * (1 + k * 0.07)) * (N / nc); } if (wet()) continue;   // 물에 걸리면 옆으로 옮겨 세움
    if (r > 36 && (landish(x, y, r + 26) || trees.some((q) => Math.hypot(wd(x - q[0]), wd(y - q[1])) < 230))) continue; if (r < 36 && trees.some((q) => q[2] > 36 && Math.hypot(wd(x - q[0]), wd(y - q[1])) < q[2] * 0.8 + r * 0.4)) continue;
    if (pil.some((q) => { const dx = Math.abs(wd(x - q.x)), dy = wd(y - q.y); return dx < q.r + r + 16 && dy > -q.r - r - 34 && dy < q.r + r + 14; })) continue;   // 부딪히는 기둥의 둘레와 등 뒤를 비워 윤곽이 어두운 골짜기를 등지게 함
    const top = Math.round(mix(z1, z0, hash(ci, cj, s + 4) * 0.6 + dens * 0.4)); column(x, y, r, top, ci * 131 + cj * 7919 + s, {}); trees.push([x, y, r, top]);
  }
}
log('돌기둥 ' + trees.length);

// ---------------------------------------------------------------- 3) 섬: 윗면 0. 가장자리는 기둥 모양으로 갈라져 층층이 무너져 내림
// 칸(보로노이)마다 한 덩어리: 칸 한가운데의 땅 높이로 섬인지, 무너진 턱인지 정함
const VC = 22, vn = Math.floor(N / VC), vs = N / vn, vp = new Float32Array(vn * vn * 2);
for (let j = 0; j < vn; j++) for (let i = 0; i < vn; i++) { vp[(j * vn + i) * 2] = (i + 0.12 + 0.76 * hash(i, j, 30)) * vs; vp[(j * vn + i) * 2 + 1] = (j + 0.12 + 0.76 * hash(i, j, 31)) * vs; }
const slot = field(11, 32), slot2 = field(37, 33);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const i = y * N + x; if (h[i] < LAND - 0.1) continue;
  const gx = Math.floor(x / vs), gy = Math.floor(y / vs); let b0 = 1e9, b1 = 1e9, id = 0, cx = 0, cy = 0;
  for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const a = ((gx + k) % vn + vn) % vn, b = ((gy + j) % vn + vn) % vn, n = b * vn + a, dx = wd(vp[n * 2] - x), dy = wd(vp[n * 2 + 1] - y), d = Math.hypot(dx, dy); if (d < b0) { b1 = b0; b0 = d; id = n; cx = x + dx; cy = y + dy; } else if (d < b1) b1 = d; }
  const hc = h[at(Math.floor(cx), Math.floor(cy))], seam = b1 - b0, r1 = hash(id, 1, 34), r2 = hash(id, 2, 34);
  let z = -999, m = SLAB, slabT = null;
  if (h[i] >= LAND || hc >= LAND) {
    // 윗면: 안쪽으로 갈수록 넓은 너럭바위 단이 지고, 덩어리마다 한두 점씩 어긋남
    const hh = Math.max(h[i], hc); z = (hh > 0.6 ? 3 : 0) + (hh > 0.655 ? 4 : 0) + (hh > 0.71 ? 5 : 0) + (r1 < 0.25 ? 1 : r1 > 0.8 ? -1 : 0);
    { const ja = x * 0.88 + y * 0.47 + (n40[i] - 0.5) * 60, jb = y * 0.88 - x * 0.47 + (n40[(i + 9000) % (N * N)] - 0.5) * 46, ka = Math.floor(ja / 46), kb = Math.floor(jb / 30 + hash(ka, 3, 35) * 1.0), fa = ja - ka * 46, fb = (jb / 30 + hash(ka, 3, 35) * 1.0 - kb) * 30, e = hash(ka, kb, 36);
      z += e < 0.22 ? -1 : e > 0.8 ? 2 : e > 0.6 ? 1 : 0; if (fa < 1.2 || (fb < 1.2 && e > 0.25)) z -= 2; slabT = e < 0.3 ? -1 : e > 0.78 ? 1 : 0; }
    // 갈라진 틈: 섬을 가르는 좁고 깊은 협곡
    const cr = Math.abs(slot[i] * 0.8 + slot2[i] * 0.2 - 0.5); if (cr < 0.0085 && hh < 0.68 && !busy(x, y, 14)) z = -44 - 30 * r2;
  } else if (hc > LAND - 0.075) { const u = (LAND - hc) / 0.075; if (r1 > u * 0.75) { z = -Math.round(6 + u * 70 + r2 * 34); if (seam < 1.6) z -= 5; m = r2 > 0.5 ? SLAB : ROCK; if (r1 > 0.55) m = MOSS; } }
  if (z > H[i]) { H[i] = z; M[i] = m; V[i] = slabT != null ? slabT : r1 > 0.72 ? 1 : r1 < 0.2 ? -1 : 0; A[i] = 0; }
}
// 큰 뜬 섬이 뜯겨 나온 구덩이: 섬과 같은 윤곽. 가장자리는 층층이 부서지고, 바닥에는 땅을 들어 올린 적의 기기가 박혀 있음
const pit = new Uint8Array(N * N);   // 구덩이 안쪽일수록 어둡게
isles.forEach((q, k) => { const Q = Math.ceil(q.r * 1.75), F = -98;
  for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) {
    const i = at(Math.round(q.x) + dx, Math.round(q.y) + dy), a = Math.atan2(dy, dx), rr = rim(k, a, q.r), d = Math.hypot(dx, dy), u = d / rr, sec = Math.floor(((a / 6.283185 + 2) % 1) * 46), e = hash(sec, k, 911), e2 = hash(dx >> 2, dy >> 2, 912 + k);
    if (u > 1.03) {   // 둘레 땅에 뻗은 금
      const cr = Math.abs((((a / 6.283185 + 2) % 1) * 17 + (noise(q.x + dx, q.y + dy, 110, 913) - 0.5) * 1.6) % 1 - 0.5); if (H[i] > -12 && cr * u * 5 < 0.13 && u < 1.16 + 0.42 * hash(Math.floor(((a / 6.283185 + 2) % 1) * 17), k, 914)) { H[i] -= 5; M[i] = u < 1.32 ? VIOL : ROCK; V[i] = -1; A[i] = Math.round(d) & 255; }
      // 섬에 가까운 땅일수록 섬과 같은 검자주로 물들고, 검은 육각기둥이 돋음 (뒤의 6번이 bl 을 보고 기둥을 세움)
      else if (H[i] > -30 && (1.62 - u) / 0.6 + (n40[i] - 0.5) * 1.3 + (n90[i] - 0.5) * 0.3 > 0.55 && M[i] !== HULL) M[i] = BLI;
      if (u < 1.5) bl[i] = Math.max(bl[i], 0.6 + 0.2 * (1.5 - u) / 0.47 + (n40[(i + 77777) % (N * N)] - 0.5) * 0.42); continue; }
    pit[i] = Math.round(255 * cl((1.0 - u) / 0.34));
    const step = u > 0.97 ? 2 + 7 * e : u > 0.915 ? -14 - 9 * e : u > 0.85 ? -34 - 12 * e : u > 0.77 ? -58 - 12 * e : u > 0.68 ? -80 - 8 * e : F + (e2 < 0.1 ? 4 + 7 * hash(dx >> 2, dy >> 2, 915) : 0) + (n90[i] - 0.5) * 5;   // 테두리는 들떠 솟은 밝은 판, 안쪽은 다섯 단으로 꺼짐
    H[i] = u > 0.97 ? (H[i] > -14 ? Math.round(step) : H[i]) : Math.min(H[i], Math.round(step)); M[i] = u > 0.915 ? SLAB : u > 0.68 ? (e < 0.5 ? ROCK : BLI) : BLI; V[i] = u > 0.97 ? 1 : e < 0.3 ? -1 : 0; A[i] = 0;
    if (u < 0.74) { const vv = Math.abs(noise(q.x + dx, q.y + dy, 60, 921) * 0.7 + noise(q.x + dx, q.y + dy, 150, 922) * 0.3 - 0.5); if (vv < 0.011) { M[i] = VIOL; H[i] -= 2; A[i] = Math.round(d) & 255; } }   // 바닥에 남은 자홍빛 핏줄
    // 부양 기기: 구덩이 바닥에서 섬 아래로 보이는 자리에 놓인 고리 셋과 그것을 잇는 관
    if (u > 0.8) continue; const px = [-0.42, 0, 0.42]; let dev = 0; px.forEach((p, n) => { const D = Math.hypot(dx - p * q.r, dy + q.r * (n === 1 ? 0.5 : 0.58)), R1 = n === 1 ? 17 : 13; if (D < R1) { M[i] = D < (n === 1 ? 4.5 : 2.5) ? VIOL : HULL; H[i] = F + (D > R1 - 3 ? 7 : 4); V[i] = 0; A[i] = (n * 40 + Math.round(D)) & 255; dev = 1; } });
    if (!dev && Math.abs(dx) < q.r * 0.44 && Math.abs(dy + q.r * 0.54) < 3) { M[i] = HULL; H[i] = F + 4; V[i] = 0; }
  } });
// 구덩이의 기기에서 둘레 땅으로 뻗은 관: 섬과 땅이 한 몸이던 흔적. 끝은 땅에 박힌 말뚝
isles.forEach((q, k) => { for (let n = 0; n < 7; n++) { const a = 0.25 + n * 0.898 + k * 0.4, ca = Math.cos(a), sa = Math.sin(a), r0 = rim(k, a, q.r) * 0.98, L = 34 + 30 * hash(n, k, 931); const zs = []; let ok = true;
  for (let s = -4; s <= L; s++) { const z = H[at(Math.round(q.x + ca * (r0 + s)), Math.round(q.y + sa * (r0 + s)))]; if (s > 3 && z < -22) { ok = s > 22; if (!ok) break; } zs.push(z); } if (!ok) continue;
  let zz = 4; for (let s = -4; s <= Math.min(L, zs.length - 5); s += 0.5) { const z = zs[Math.floor(s + 4)]; if (z < -22) break; zz = mix(zz, Math.max(z, -8) + 3, 0.2); const head = s < 4 || s > L - 8, band = Math.round(s + 40) % 14 < 3, hw = head ? 6 : band ? 4 : 2.8; for (let t = -hw; t <= hw; t += 0.5) { const i = at(Math.round(q.x + ca * (r0 + s) - sa * t), Math.round(q.y + sa * (r0 + s) + ca * t)), v = Math.abs(t) < 0.8 && !band; M[i] = v ? VIOL : HULL; H[i] = Math.round(zz + (head ? 5 : band ? 2 : Math.abs(t) < 1.6 ? 1 : 0)); V[i] = 0; A[i] = Math.round(200 - s * 3) & 255; bl[i] = 0; } } } });
// 산꼭대기 둘레: 땅이 층층이 들려 올라가 봉우리로 이어짐 (물길이 지나는 앞쪽은 비움)
for (const q of peaks) { const Q = 74; for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) { const x = Math.round(q.x) + dx, y = Math.round(q.y) + dy, i = at(x, y), a = Math.atan2(dy, dx), sec = Math.floor(((a / 6.283185 + 2) % 1) * 15), d = Math.hypot(dx, dy) / (0.8 + 0.42 * hash(sec, Math.round(q.x), 941)) + (n90[i] - 0.5) * 9; if (d > 62 || H[i] < -4 || (Math.abs(dx + 4) < 17 && dy > 6)) continue; const lv = d < 40 ? 3 : d < 51 ? 2 : 1, e = hash(sec, lv, Math.round(q.y)); H[i] += lv * 5 + Math.round(3 * e); M[i] = lv === 1 || e < 0.6 ? SLAB : ROCK; V[i] = e < 0.3 ? -1 : e > 0.7 ? 1 : 0; } }
log('섬');

const disc = (x, y, r, fn) => { const Rr = Math.ceil(r); for (let dy = -Rr; dy <= Rr; dy++) for (let dx = -Rr; dx <= Rr; dx++) { const d = Math.hypot(dx, dy); if (d <= r) fn(at(Math.round(x) + dx, Math.round(y) + dy), d / r, dx, dy); } };
// 부딪히는 기둥이 서는 자리: 협곡 바닥에서 비행 높이 바로 아래까지 받쳐 올린 기둥 (그 위는 게임의 입체 모형)
const nat = new Uint8Array(N * N);   // 광석의 언덕: 이 자리의 기둥은 아래로 내려가면 자연 바위로 돌아감
// 밑동은 자연의 바위 언덕이고, 위로 갈수록 오염이 짙어져 광석과 같은 검은 육각기둥으로 굳음 (bl 을 올려 두면 6번이 기둥을 세움)
for (const q of pil) if (!q.peak) { const sd = Math.round(q.x * 7 + q.y), Rb = q.r * 2.9 + 22;
  column(q.x, q.y, q.r * 1.7 + 5, -2, sd, {});
  for (let n = 0; n < 8; n++) { const a = n * 0.785 + hash(sd, n, 951) * 0.7, d = q.r * 1.55 + 7 + 11 * hash(sd, n, 952); column(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, 8 + 7 * hash(sd, n, 953), Math.round(-9 - 44 * hash(sd, n, 954)), sd + n * 31, {}); }
  disc(q.x, q.y, Rb * 1.12, (i) => { nat[i] = 1; });
  disc(q.x, q.y, Rb, (i, d) => { bl[i] = Math.max(bl[i], 0.565 + 0.36 * (1 - d) ** 0.75 + (n40[i] - 0.5) * 0.1 + (n90[i] - 0.5) * 0.08); }); }

// ---------------------------------------------------------------- 4) 물: 산꼭대기의 소와 섬의 샘에서 흘러 벼랑으로 떨어짐
const falls = [], grad = (x, y, f) => [f(x + 3, y) - f(x - 3, y), f(x, y + 3) - f(x, y - 3)];
function stream(sx, sy, w0, pool) {
  const hs = (x, y) => h[at(Math.round(x), Math.round(y))]; let x = sx, y = sy, vx = 0, vy = 1; const pts = []; let n = 0;
  for (; n < 420; n++) { const [gx, gy] = grad(x, y, hs), l = Math.hypot(gx, gy) || 1; let dx = -gx / l, dy = -gy / l + 0.75; dx += Math.sin(n * 0.045 + sx) * 0.55; const m = Math.hypot(dx, dy) || 1; vx = mix(vx, dx / m, 0.12); vy = mix(vy, dy / m, 0.12); const q = Math.hypot(vx, vy) || 1; x += vx / q; y += vy / q; pts.push([x, y]); if (H[at(Math.round(x), Math.round(y))] < -8) break; if (busy(x, y, w0 + 5) && n > 24) return false; }
  if (n >= 420 || n < 18 || vy < 0.25) return false;
  const ex = pts[pts.length - 1];
  if (falls.some((f) => Math.hypot(wd(f.x - ex[0]), wd(f.y - ex[1])) < 90)) return false;
  // 떨어지는 자리: 벼랑 앞의 무너진 턱을 치워 물기둥이 한 번에 떨어지게 함
  for (let k = 1; k <= 46; k++) { const px = ex[0], py = ex[1] + k; for (let d = -w0 - 1; d <= w0 + 1; d++) { const i = at(Math.round(px + d), Math.round(py)); if (H[i] > FLOOR + 12) { H[i] = FLOOR; M[i] = MOSS; } } }
  pts.forEach(([px, py], k) => { const w = w0 * (0.75 + 0.35 * noise(px, py, 200, 40)); disc(px, py, w + 2.2, (i, d) => { if (H[i] < -20 || M[i] === FLOW) return; const z0 = -2; if (d > w / (w + 2.2)) { if (M[i] !== FLOW) { M[i] = ROCK; H[i] = Math.min(H[i], 1); } } else { M[i] = FLOW; H[i] = z0; A[i] = k & 255; } }); });
  if (pool) disc(sx, sy, 15, (i, d) => { if (d < 0.86) { M[i] = WATER; H[i] = -2; } else if (M[i] !== FLOW) { M[i] = ROCK; H[i] = 1; } });
  else disc(sx, sy, 8, (i, d) => { if (d < 0.8) { M[i] = WATER; H[i] = -2; } });
  // 벼랑 끝 줄: 모두 물이 되게 (떨어지는 물의 너비)
  const bx = ex[0], by = ex[1] + 10; disc(bx, by + 4, 17, (i, d) => { if (H[i] < FLOOR + 30) { M[i] = d > 0.86 ? GRAV : WATER; H[i] = d > 0.86 ? FLOOR - 4 : FLOOR - 6; } });
  let gx = bx, gy = by + 10; for (let k = 0; k < 260; k++) { if (WET[at(Math.round(gx), Math.round(gy))] > 68) break; const i = at(Math.round(gx), Math.round(gy)); if (WET[i] < -2) break; const [ax, ay] = grad(gx, gy, (a, b) => WET[at(Math.round(a), Math.round(b))]), l = Math.hypot(ax, ay) || 1; gx -= (ax / l) + Math.sin(k * 0.12) * 0.3; gy -= ay / l; disc(gx, gy, 5.2, (j, d) => { if (H[j] < FLOOR + 34 && M[j] !== WATER) { if (d < 0.66) { M[j] = FLOW; H[j] = FLOOR - 5; A[j] = k & 255; } else if (M[j] !== FLOW) { M[j] = GRAV; H[j] = FLOOR - 3; } } }); }
  falls.push({ x: Math.round(ex[0]), y: Math.round(ex[1]), w: w0, z: FLOOR - 6, by: Math.round(by + 4) }); return true;
}
let np = 0; for (const q of peaks) { const x = q.x - 4, y = q.y + 40; if (stream(x, y, 6.5, true)) np++; else disc(x, y, 15, (i, d) => { M[i] = d < 0.86 ? WATER : ROCK; H[i] = d < 0.86 ? -2 : 1; }); }
for (let k = 0, got = 0; k < 6000 && got < 34; k++) { const x = hash(k, 1, 50) * N, y = hash(k, 2, 50) * N, q = h[at(Math.floor(x), Math.floor(y))]; if (q < 0.57 || q > 0.7 || busy(x, y, 24)) continue; if (stream(x, y, hash(k, 3, 50) < 0.35 ? 9 : 5, false)) got++; }
log(`폭포 ${falls.length} (봉우리 ${np}/${peaks.length})`);

// 절터: 포석을 깐 네모 마당에 탑이나 정자 (건물은 게임의 입체 모형). 섬의 빈 자리와 큰 바위산 꼭대기
const flatAt = (x, y, R) => { let a = 1e9, b = -1e9; for (let k = 0; k < 16; k++) for (const q of [0.5, 1]) { const i = at(Math.round(x + Math.cos(k * 0.393) * R * q), Math.round(y + Math.sin(k * 0.393) * R * q)), z = H[i]; if (M[i] === WATER || M[i] === FLOW) return false; a = Math.min(a, z); b = Math.max(b, z); } return b - a < 12 && a > -72; };
const yard = (x, y, R, kind) => { const z0 = H[at(Math.round(x), Math.round(y))], R1 = Math.round(R); for (let dy = -R1; dy <= R1; dy++) for (let dx = -R1; dx <= R1; dx++) { const m = Math.max(Math.abs(dx), Math.abs(dy)); if (Math.abs(dx) + Math.abs(dy) > R1 * 1.75) continue; const i = at(Math.round(x) + dx, Math.round(y) + dy); M[i] = PAVE; H[i] = z0 + (m > R1 - 2 ? 0 : 2); V[i] = (dx % 6 === 0 || dy % 6 === 0) ? -2 : hash((dx + 99) / 6, (dy + 99) / 6, 41) < 0.3 ? 1 : 0; } sites.push({ x: Math.round(x), y: Math.round(y), z: z0 + 2, r: R1, kind }); };
for (const q of trees) if (q[2] > 40 && sites.length < 9 && bl[at(Math.round(q[0]), Math.round(q[1]))] < 0.62 && flatAt(q[0], q[1], 15)) yard(q[0], q[1], 14, sites.length % 2 ? 'pav' : 'pagoda');
for (let k = 0, got = 0; k < 9000 && got < 12; k++) { const x = hash(k, 1, 42) * N, y = hash(k, 2, 42) * N, i = at(Math.floor(x), Math.floor(y)); if (h[i] < 0.575 || bl[i] > 0.6 || busy(x, y, 40) || !flatAt(x, y, 24) || sites.some((q) => Math.hypot(wd(x - q.x), wd(y - q.y)) < 170)) continue; yard(x, y, 18, got % 3 === 1 ? 'pav' : 'pagoda'); got++; }
log('절터 ' + sites.length);

// ---------------------------------------------------------------- 5) 숲: 나무갓을 하나씩 둥글게 올림. 넓은 빈터와 빽빽한 숲이 번갈아 있게
const grove = (i) => clump2[i] * 0.5 + n40[i] * 0.5, season = field(13, 60), H1 = H.slice(), M1 = M.slice();
const crown = (x, y, r, up, mat, tone, zmin) => { const cz = H1[at(Math.round(x), Math.round(y))]; disc(x, y, r, (i, d, dx, dy) => { if (H1[i] < zmin || M1[i] === WATER || M1[i] === FLOW || M1[i] === OBS) return; const lob = 0.82 + 0.18 * Math.sin(Math.atan2(dy, dx) * 5 + x); if (d > lob) return; const q = d / lob, z = Math.round(cz + up * (mat === PINE ? (q < 0.42 ? 1 - q * 0.9 : 0.6 - (q - 0.42) * 0.95) : 0.3 + 0.7 * Math.sqrt(1 - q * q))); if (z > H[i]) { H[i] = z; M[i] = mat; V[i] = tone; } }); };
let nt = 0;
for (let cj = 0, nc = Math.floor(N / 8), cs = N / nc; cj < nc; cj++) for (let ci = 0; ci < nc; ci++) {
  const x = (ci + 0.15 + 0.7 * hash(ci, cj, 61)) * cs, y = (cj + 0.15 + 0.7 * hash(ci, cj, 62)) * cs, i = at(Math.floor(x), Math.floor(y)), z = H1[i], m = M1[i], u = hash(ci, cj, 63), g = grove(i); if (m === WATER || m === FLOW || m === GRAV || m === PAVE || m === HULL || m === VIOL || m === BLI || isles.some((q) => Math.hypot(wd(x - q.x), wd(y - q.y)) < q.r * 1.06)) continue; if (sites.some((q) => Math.abs(wd(x - q.x)) < q.r + 5 && wd(y - q.y) > -q.r - 4 && wd(y - q.y) < q.r + 13)) continue;
  const lone = hash(ci, cj, 64), tone = lone < 0.25 ? -1 : lone > 0.8 ? 1 : 0; let p = 0, r = 4, up = 6, mat = PINE;
  if (z > -3) {   // 섬 윗면: 숲은 무리로만. 나머지는 맨바위
    p = g > 0.53 ? 0.92 : g > 0.49 ? 0.45 : h[i] < LAND + 0.02 ? 0.12 : 0.012; r = 4.6 + 3 * hash(ci, cj, 65); up = 9 + 7 * hash(ci, cj, 66); const s = season[i]; if (s > 0.66 && hash(ci, cj, 67) < 0.6) mat = MAPLE; else if (s < 0.27 && hash(ci, cj, 67) < 0.5) mat = GINK; else if (hash(ci, cj, 67) < 0.015) mat = MAPLE;
    if (p > 0 && busy(x, y, 9)) p = 0;
  } else if (z > FLOOR + 26) { p = m === SLAB ? 0.52 : m === MOSS ? 0.6 : 0.1; r = 3 + 2.2 * hash(ci, cj, 65); up = 6 + 4 * hash(ci, cj, 66); if (hash(ci, cj, 67) < 0.035) mat = MAPLE; if (pil.some((q) => Math.hypot(wd(x - q.x), wd(y - q.y)) < q.r + 6)) p = 0; }
  else { p = 0.42 + 0.5 * ss(0.4, 0.6, g); r = 4 + 2.4 * hash(ci, cj, 65); up = 7 + 4 * hash(ci, cj, 66); }
  if (u < p) { crown(x, y, r, up, mat, tone, z - 9); nt++; }
}
log('나무 ' + nt);

const inPit = (x, y, m) => isles.some((q, k) => { const dx = wd(x - q.x), dy = wd(y - q.y), d = Math.hypot(dx, dy); return d < q.r * 1.3 && d < rim(k, Math.atan2(dy, dx), q.r) * m; });
// ---------------------------------------------------------------- 6) 오염: 땅을 뚫고 자란 검은 육각기둥. 벼랑과 바닥까지 통째로 기둥이 되고, 틈에서 빛이 샘
const HX = 13.0, HY = HX * 0.866, ncx = Math.round(N / HX), ncy = Math.round(N / HY / 2) * 2, sx = N / ncx, sy = N / ncy, Hb = H.slice(), hexes = new Map();
const cell = (a, b) => { const k = (((b % ncy) + ncy) % ncy) * ncx + (((a % ncx) + ncx) % ncx); let c = hexes.get(k); if (c === undefined) { const x = (a + (b & 1) * 0.5 + 0.5) * sx, y = (b + 0.5) * sy, i = at(Math.floor(x), Math.floor(y)), u = hash(k, 1, 70), t = (bl[i] + (n90[i] - 0.5) * 0.09 - 0.68) / 0.1; c = null;
    if (t > 0 && u > 0.12 - t * 0.3) { const base = Math.max(H1[i], Hb[at(Math.floor(x) + 3, Math.floor(y))] - 9); c = { z: Math.round(base / 5) * 5 + 2 + Math.round((n40[i] * 1.6 - 0.4) * (1 + 2.2 * Math.min(1, t)) + (hash(k, 2, 70) - 0.5) * 1.7) * 3 + (hash(k, 3, 70) < 0.06 * Math.min(1.4, t) ? 9 + Math.round(9 * hash(k, 4, 70)) : 0), t, k, w: M1[i] === WATER || M1[i] === FLOW }; if (c.w && (t < 0.5 || WET[i] < 10)) c = null; if (c && busy(x, y, 4)) c.z = Math.min(c.z, Math.round(base + 2)); }
    hexes.set(k, c); } return c; };
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const i = y * N + x; if (bl[i] < 0.6) continue; if (M[i] === FLOW || M[i] === HULL || inPit(x, y, 1.0)) continue;
  const b0 = Math.floor(y / sy); let d0 = 1e9, d1 = 1e9, c0 = null, c1 = null;
  for (let b = b0 - 1; b <= b0 + 1; b++) { const a0 = Math.floor(x / sx - (b & 1) * 0.5); for (let a = a0 - 1; a <= a0 + 1; a++) { const d = Math.hypot((a + (b & 1) * 0.5 + 0.5) * sx - x - 0.5, (b + 0.5) * sy - y - 0.5); if (d < d0) { d1 = d0; c1 = c0; d0 = d; c0 = [a, b]; } else if (d < d1) { d1 = d; c1 = [a, b]; } } }
  const c = cell(c0[0], c0[1]); if (!c) continue; const o = cell(c1[0], c1[1]), seam = d1 - d0;
  let z = c.z; const hot = c.t > 0.25 && o && seam < 1.7 && hash(Math.min(c.k, o.k), Math.max(c.k, o.k), 71) < 0.3 + 0.3 * Math.min(1, c.t);
  if (seam < 1.7) z -= hot ? 3 : 1;
  H[i] = z; M[i] = hot ? GLOW : OBS; V[i] = hash(c.k, 5, 70) < 0.3 ? 1 : hash(c.k, 5, 70) > 0.75 ? -1 : 0; A[i] = (c.k * 37) & 255;
}
log('오염');
for (let i = 0; i < N * N; i++) H[i] = Math.round(H[i]);

// ---------------------------------------------------------------- 7) 보이는 겉면 찾기: 북쪽에서 남쪽으로 덮어 그림 (남쪽이 앞)
const sY = new Int16Array(N * R0).fill(-1), sZ = new Int16Array(N * R0), sF = new Uint8Array(N * R0);   // 화면 점마다: 땅의 y, 높이, 0 윗면 / 1 남쪽 벽
for (let x = 0; x < N; x++) for (let yy = -260; yy < N + 260; yy++) {
  const y = wr(yy), i = y * N + x, z = H[i], r = Math.floor(yy * SQ) - z, z2 = H[wr(y + 1) * N + x], r2 = Math.floor((yy + 1) * SQ) - z2;
  if (r >= 0 && r < R0) { const p = r * N + x; sY[p] = y; sZ[p] = z; sF[p] = 0; }
  if (z2 < z) for (let q = r + 1, k = 1; q < r2; q++, k++) if (q >= 0 && q < R0) { const p = q * N + x; sY[p] = y; sZ[p] = Math.max(z2, z - k); sF[p] = 1; }
}
// 다리: 큰 바위기둥 사이에 걸린 붉은 난간의 나무다리. 아래가 비어 있으므로 겉면 위에 점으로 얹음
const over = new Map(), spans = [];
const vox = (x, y, z, m, v) => { x = wr(x); y = wr(y); z = Math.round(z); const r = ((Math.floor(y * SQ) - z) % R0 + R0) % R0, p = r * N + x; if (wd(y - sY[p]) < 0 || (sY[p] === y && sZ[p] > z)) return; sY[p] = y; sZ[p] = z; sF[p] = 0; over.set(p, [m, v]); };
{ const T = trees.filter((q) => q[2] > 13 && q[3] > -96 && !isles.some((e) => Math.hypot(wd(q[0] - e.x), wd(q[1] - e.y)) < e.r + 50)).map((q) => [...q]), used = new Set();
  const nodes = T.concat(sites.map((q) => [q.x, q.y, q.r, q.z]));
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
    const p = nodes[a], q = nodes[b], dx = wd(q[0] - p[0]), dy = wd(q[1] - p[1]), d = Math.hypot(dx, dy); if (d > 118 || d < 34 || Math.abs(p[3] - q[3]) > 13 || used.has(a) || used.has(b)) continue;
    const gap = d - (p[2] + q[2]) * 0.8; if (gap < 16 || gap > 66 || Math.abs(dx) < d * 0.45 || hash(a, b, 43) > 0.4) continue;
    const ux = dx / d, uy = dy / d, s0 = p[2] * 0.62, s1 = d - q[2] * 0.62; let ok = true;
    for (let s = s0 + 8; s < s1 - 8; s += 3) { const u = (s - s0) / (s1 - s0), z = mix(p[3], q[3], u) - 9 * 4 * u * (1 - u); if (H[at(Math.round(p[0] + ux * s), Math.round(p[1] + uy * s))] > z - 6) { ok = false; break; } if (pil.some((e) => Math.hypot(wd(e.x - p[0] - ux * s), wd(e.y - p[1] - uy * s)) < e.r + 8)) { ok = false; break; } }
    if (!ok) continue; used.add(a); used.add(b); spans.push([p, q]);
    for (let s = s0; s <= s1; s += 0.5) { const u = (s - s0) / (s1 - s0), z = mix(p[3], q[3], u) + 2 - 7 * 4 * u * (1 - u), k = Math.round(s); for (let t = -2.5; t <= 2.5; t += 0.5) { const x = Math.round(p[0] + ux * s - uy * t), y = Math.round(p[1] + uy * s + ux * t); vox(x, y, z, WOOD, k % 3 === 0 ? -1.6 : 0); vox(x, y, z - 1, WOOD, -2.4); if (Math.abs(t) === 2.5) { vox(x, y, z + 3, RAIL, 0.4); if (k % 6 === 0) { vox(x, y, z + 1, RAIL, -0.6); vox(x, y, z + 2, RAIL, -0.6); vox(x, y, z + 4, RAIL, 1.2); } } } }
  } }
log('다리 ' + spans.length);
let miss = 0; for (let i = 0; i < N * R0; i++) if (sY[i] < 0) miss++;
log('겉면, 빈 점 ' + miss);

// ---------------------------------------------------------------- 8) 빛
// 해는 왼쪽(서쪽)에서 조금 앞쪽으로 비스듬히. 그림자를 드리우는 높이에는 부서지지 않는 기둥과 산꼭대기(입체 모형)도 넣음
const SUN = [-0.8, 0.3, 0.72], SL = Math.hypot(...SUN), sh2 = Math.hypot(SUN[0], SUN[1]), dirx = SUN[0] / sh2, diry = SUN[1] / sh2, rise = SUN[2] / sh2, C = H.slice();
const TALL = [60, 74, 88, 92]; for (const q of pil) if (q.kind === 'rock') disc(q.x, q.y, q.r, (i, d) => { const t = TALL[q.size], z = t * (d < 0.35 ? 1 - d * 0.6 : 0.9 - (d - 0.35) * 0.85); if (z > C[i]) C[i] = z; });
for (const q of isles) disc(q.x, q.y, q.r * 0.94, (i) => { if (LIFT > C[i]) C[i] = LIFT; });   // 떠 있는 섬의 그림자
const blur = new Float32Array(N * N);   // 윗면의 기울기용으로 살짝 고른 높이
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, z = H[y * N + x], n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = H[at(x + dx, y + dy)]; s += Math.abs(q - z) < 7 ? q : z; n++; } blur[y * N + x] = s / n; }
const front = (x, y, z) => { for (let k = 0; k < 7; k++) if (H[at(x, y + 1 + k)] < z) { let j = k; return j; } return 7; };   // 옆 줄에서 벽이 앞으로 나온 만큼
const back = (x, y, z) => { for (let k = 0; k < 7; k++) if (H[at(x, y - k)] >= z) return -k; return -7; };
const face = (x, y, z) => (H[at(x, y + 1)] >= z ? front(x, y, z) : back(x, y, z));
const DIRS = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos(k * 0.7854 + 0.2), Math.sin(k * 0.7854 + 0.2)]), DS = [2, 5, 10, 19, 34, 56];
const out = Buffer.alloc(N * R0 * 4), hist = {}, D0 = [-34, -82];
// 색 계단(8단계) 번호. 바위와 솔숲은 깊이에 따라 세 벌: 가까울수록 따뜻하고 대비가 크고, 깊을수록 푸르고 톤이 좁음
const RAMPS = {
  rock0: ['#141c30', '#252c44', '#393f57', '#50556a', '#6a6d7c', '#868890', '#a3a4a4', '#c0c0b8'],
  rock1: ['#101b30', '#1b2a42', '#2b3c54', '#3f5164', '#566877', '#70828b', '#8b9b9d', '#a8b4b0'],
  rock2: ['#0b1c30', '#112a42', '#1a3a53', '#284d64', '#3c6374', '#547a84', '#709194', '#8fa9a4'],
  slab: ['#1c2138', '#31334c', '#494a60', '#626171', '#7c7983', '#969293', '#aea9a2', '#c6c0b3'],
  pine0: ['#0a1a2e', '#0d2b40', '#123f4e', '#1a5558', '#2a6f62', '#47896a', '#74a878', '#aecb92'],
  pine1: ['#0a1b30', '#0e2b3f', '#154050', '#20565c', '#326e66', '#4b866e', '#6c9f78', '#94b88a'],
  pine2: ['#08182b', '#0c2439', '#113347', '#184354', '#23555f', '#33676a', '#477a74', '#5e8d80'],
  water: ['#08304a', '#0c4a62', '#146878', '#1f8a90', '#3aada6', '#6ccdbc', '#aee8d6', '#f2fff6'],
  obs: ['#04060c', '#090d18', '#111828', '#1c273c', '#2c3c56', '#445a78', '#6d8aa8', '#a8c6dc'],
  glow: ['#0a1c28', '#0d2532', '#112e3c', '#163846', '#1d4452', '#2a5562', '#3f6e78', '#64929a'],   // 배경 기둥의 틈: 가라앉은 빛. 밝게 빛나는 것은 부술 수 있는 광석뿐
  maple: ['#221024', '#43182c', '#641f2c', '#842b2e', '#a14234', '#ba6040', '#d08a5c', '#e4bc90'],
  gink: ['#24202c', '#44342e', '#66492e', '#886634', '#a58340', '#bd9e55', '#d2ba7c', '#e6d6aa'],
  pave: ['#262a3c', '#3e4456', '#5e6472', '#828690', '#a6a8aa', '#c6c6c0', '#e0ded2', '#f6f4e8'],
  hull: ['#0c0918', '#181328', '#271f3c', '#3a2f54', '#514572', '#6f6292', '#988cb8', '#cfc6e4'],
  viol: ['#2c0c38', '#4e145c', '#7a2084', '#a832a4', '#d24cc0', '#ee7cd6', '#ffb2ea', '#ffe4fa'],
  blight: ['#150818', '#26102a', '#3a1a3c', '#51284e', '#6a3a60', '#865274', '#a6748c', '#cea4b2'],
  wood: ['#1c1420', '#30242c', '#4a3638', '#674c44', '#866652', '#a48468', '#bfa384', '#dac6a8'],
  red: ['#1e1020', '#3a1626', '#5c1e2a', '#7f2c2e', '#9f463a', '#b9664f', '#d08f74', '#e6bda2'],
  // 작은 뜬 바위 전용 (karst-isles.mjs 가 씀): 부딪히지 않으므로 채도와 명암 차이를 눌러 안개 속으로 물러나 보이게
  fstone: ['#2c4256', '#3a5267', '#4a6478', '#5c7788', '#6f8a99', '#829ca8', '#95adb6', '#a8bdc3'],
  fleaf: ['#264644', '#30554f', '#3c655a', '#4a7665', '#5a8770', '#6c987c', '#80a98a', '#96b99a'],
  grav: ['#0e2236', '#193448', '#2a4a5a', '#42626c', '#607c7e', '#829892', '#a6b4a6', '#c8d0bc'],
};
const RN = Object.keys(RAMPS), RI = Object.fromEntries(RN.map((k, i) => [k, i]));
for (let r = Math.floor((R0 * ME) / PARTS); r < Math.floor((R0 * (ME + 1)) / PARTS); r++) for (let x = 0; x < N; x++) {
  const p = r * N + x, y = sY[p], z = sZ[p], wall = sF[p], i = y * N + x; const ov = over.get(p), V2 = ov ? ov[1] : 0; let m = ov ? ov[0] : M[i], nx, ny, nz;
  const top = H[i], down = top - z;
  if (ov) { nx = 0; ny = 0.25; nz = 1; } else if (wall) {
    // 벽: 옆 두 점의 벽이 앞뒤로 얼마나 나왔는지로 면의 방향을 구함 → 세로 골과 모서리가 볕을 달리 받음
    const a = cl(face(x - 2, y, z), -5, 5), b = cl(face(x + 2, y, z), -5, 5), s = (b - a) / 4; nx = -s; ny = 1; nz = 0.12; if (m === SLAB || m === PINE || m === MAPLE || m === GINK || m === MOSS) { if (m === SLAB || m === MOSS || down > 6) m = ROCK; }
  } else { const gx = blur[at(x + 1, y)] - blur[at(x - 1, y)], gy = blur[at(x, y + 1)] - blur[at(x, y - 1)]; nx = -gx * 0.5; ny = -gy * 0.5; nz = 1; if (m === OBS) nx = ny = 0; }
  const l = Math.hypot(nx, ny, nz), nl = Math.max(0, (nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) / (l * SL));
  // 드리운 그림자
  let lit = 1; const y0 = wall ? y + 1 : y;
  if (nl > 0) for (let d = 1.5; d < 230; d += d < 12 ? 1 : 2) { const zz = z + 0.7 + d * rise; if (zz > 94) break; if (C[at(Math.round(x + dirx * d), Math.round(y0 + diry * d))] > zz) { lit = 0; break; } }
  // 하늘이 보이는 정도 (틈·발치·벽 사이가 어두워짐)
  let sky = 0; for (const [ax, ay] of DIRS) { let mx = 0; if (wall && ay < -0.2) { sky += 0.12; continue; } for (const d of DS) { const q = (H[at(Math.round(x + ax * d), Math.round(y0 + ay * d))] - z) / d; if (q > mx) mx = q; } sky += 1 - mx / Math.sqrt(1 + mx * mx); }
  sky /= 8;
  let L = 0.16 + 0.62 * sky * (0.62 + 0.38 * nz / l) + 1.12 * nl * lit;                                  // 하늘빛 + 햇빛
  if (m === GLOW && wall && (M[at(x - 1, y)] === GLOW && H[at(x - 1, y)] >= z || down > 26 + (A[i] & 31))) m = OBS;
  if (wall && nat[i] && (m === OBS || m === GLOW) && z < -16 - 34 * noise(x, y, 190, 961) - (hash(x >> 2, z >> 2, 962) * 7)) m = ROCK;
  if (wall && ((m === VIOL && down > 7 && !pit[i]) || (m === BLI && !pit[i] && down > 12 + 14 * noise(x, y, 160, 963)))) m = ROCK;   // 벼랑 아래로는 물들지 않은 바위
  // 재질의 무늬: 벽은 가로 층리와 턱, 세로 절리. 넓은 면은 덩어리 단위로만 톤이 갈림
  let st = 0, ramp;
  if (m === ROCK) {
    const wob = Math.round(noise(x, y, 60, 80) * 9), bed = z + wob, b1 = ((bed % 23) + 23) % 23, b2 = ((bed % 9) + 9) % 9;
    if (wall) { if (b1 === 0) st -= 1.6; else if (b1 === 22) st += 0.9; else if (b2 === 0 && hash(x >> 4, Math.floor(bed / 9), 81) < 0.6) st -= 0.8; if (hash(x >> 1, Math.floor(bed / 23), 82) < 0.1) st -= 0.9; if (hash((x + (y >> 3)) >> 4, Math.floor(bed / 23), 83) < 0.24) st += 0.6; }
    st += V[i] * 0.45; const dz = z + (hash(x >> 3, z >> 2, 84) - 0.5) * 9; ramp = dz > D0[0] ? 'rock0' : dz > D0[1] ? 'rock1' : 'rock2';
    // 턱에 붙은 이끼와 덤불
    if (wall && z > FLOOR + 8 && noise(x, z * 3 + y, 420, 85) > 0.8) { ramp = z > D0[0] ? 'pine0' : z > D0[1] ? 'pine1' : 'pine2'; st += 0.4; }
  } else if (m === SLAB) {
    st += V[i] * 0.5; ramp = z > -12 ? 'slab' : z > D0[1] ? 'rock1' : 'rock2'; if (z <= -12 && z > D0[0]) ramp = 'rock0';
    const mo = n90[i] * 0.5 + n220[i] * 0.3 + n512[i] * 0.2; if (mo > 0.67 && H1[i] > -90) { ramp = z > D0[0] ? 'pine0' : z > D0[1] ? 'pine1' : 'pine2'; st -= 1.2; }
  } else if (m === MOSS) { ramp = z > D0[0] ? 'pine0' : z > D0[1] ? 'pine1' : 'pine2'; st -= 0.5 + (n220[i] > 0.6 ? 0.6 : 0); }
  else if (m === PINE) { ramp = z > D0[0] ? 'pine0' : z > D0[1] ? 'pine1' : 'pine2'; st += V[i] * 0.55; }
  else if (m === MAPLE) { ramp = 'maple'; st += V[i] * 0.5 + (z < -40 ? -1 : 0); } else if (m === GINK) { ramp = 'gink'; st += V[i] * 0.5; }
  else if (m === GRAV) { ramp = 'grav'; if (hash(x >> 1, y >> 1, 86) < 0.2) st += 1; } else if (m === PAVE) { ramp = 'pave'; st += wall ? -0.6 : V[i] * 0.6; } else if (m === WOOD || m === RAIL) { ramp = m === WOOD ? 'wood' : 'red'; st += V2 * 0.6; }
  else if (m === OBS) { ramp = 'obs'; if (wall) { L *= 0.92; st += V[i] * 0.5 - 0.4; } else { L *= 0.6; st += V[i] * 0.5; const wz = H[at(x - 2, y)], ez = H[at(x + 2, y)]; if (lit && wz < z) st += 2; else if (ez < z) st -= 1; } }   // 납작한 윗면: 볕 쪽 모서리만 밝게
  else if (m === BLI) { ramp = 'blight'; L *= wall ? 0.9 : 0.84; st += V[i] * 0.4; if (n90[i] * 0.6 + n220[i] * 0.4 > 0.6) st -= 0.7; if (wall && (((z + Math.round(noise(x, y, 60, 80) * 9)) % 23) + 23) % 23 === 0) st -= 1.2; }
  else if (m === GLOW) ramp = 'glow'; else if (m === HULL) { ramp = 'hull'; st += wall ? 0.4 : 1; } else if (m === VIOL) ramp = 'viol'; else ramp = 'water';
  // 깊을수록 햇빛이 약해지고 밝기 차이가 좁아짐
  const deep = cl(-z / 130); L = mix(L, 0.42 + (L - 0.42) * 0.72, deep) * (1 - 0.18 * deep);
  if (pit[i] && m !== VIOL) { const pd = cl(-z / 98); L *= 1 - 0.52 * pd; st -= 0.5 * pd; }   // 구덩이: 깊을수록 어두움
  let step = Math.round(0.3 + L * 3.75 + st); let aux = nl > 0.05 && lit ? 1 : 0;
  if (ramp === 'water') { aux = m === FLOW ? (wall ? 255 : 1 + (A[i] % 250)) : 0; step = Math.round(1.2 + L * 1.9 - (m === FLOW ? 0 : 0.3)); if (wall) step = cl(Math.round(3.9 + L * 2.1), 4, 7); }
  if (ramp === 'glow') { step = wall ? (down < 12 ? 2 : 1) : 3; aux = A[i]; }
  if (ramp === 'viol') { step = wall ? 3 : 4; aux = A[i]; }
  step = cl(step, 0, 7); const o = p * 4; out[o] = RI[ramp] * 8 + step; out[o + 1] = cl(z + 160, 0, 255); out[o + 2] = aux; out[o + 3] = 255; hist[ramp] = (hist[ramp] || 0) + 1;
}
if (!isMainThread) { const a = Math.floor((R0 * ME) / PARTS) * N * 4, b = Math.floor((R0 * (ME + 1)) / PARTS) * N * 4; parentPort.postMessage({ a, px: new Uint8Array(out.subarray(a, b)) }); process.exitCode = 0; } else {
for (const j of await Promise.all(jobs)) out.set(j.px, j.a);
log('빛');

// ---------------------------------------------------------------- 저장
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(px, w, hh, bpp = 4) {
  const raw = Buffer.alloc((w * bpp + 1) * hh);
  for (let y = 0; y < hh; y++) { const o = y * (w * bpp + 1); let best = null, bs = Infinity; for (const f of [0, 1, 2]) { const ln = Buffer.alloc(w * bpp); let s = 0; for (let x = 0; x < w * bpp; x++) { const c = px[y * w * bpp + x], a = x >= bpp ? px[y * w * bpp + x - bpp] : 0, b = y ? px[(y - 1) * w * bpp + x] : 0, v = (c - (f === 1 ? a : f === 2 ? b : 0)) & 255; ln[x] = v; s += v < 128 ? v : 256 - v; } if (s < bs) { bs = s; best = [f, ln]; } } raw[o] = best[0]; best[1].copy(raw, o + 1); }
  const ch = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'ascii'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(hh, 4); hd[8] = 8; hd[9] = bpp === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', zlib.deflateSync(raw, { level: 9 })), ch('IEND', Buffer.alloc(0))]);
}
fs.mkdirSync(OUT, { recursive: true });
const pal = RN.flatMap((k) => RAMPS[k]).map((c) => parseInt(c.slice(1), 16)), data = png(out, N, R0);
fs.writeFileSync(path.join(OUT, 'karst-ground.png'), data);
fs.writeFileSync(path.join(OUT, 'karst-ground.json'), JSON.stringify({ seed: meta.seed, ramps: RN, pal, falls, sites }));
const view = Buffer.alloc(N * R0 * 3); for (let i = 0; i < N * R0; i++) { const c = pal[out[i * 4]]; view[i * 3] = c >> 16; view[i * 3 + 1] = (c >> 8) & 255; view[i * 3 + 2] = c & 255; }
if (process.env.VIEW) fs.writeFileSync(path.join(OUT, 'view.ppm'), Buffer.concat([Buffer.from(`P6 ${N} ${R0} 255\n`), view]));
log(`저장 ${(data.length / 1048576).toFixed(2)} MB ` + JSON.stringify(hist));
}
