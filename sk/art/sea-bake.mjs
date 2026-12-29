// '바다와 섬' 테마의 섬을 굽는 도구:  node sk/art/sea-bake.mjs [미리보기 폴더]  →  sk/art/sea-isles.png · sea-isles.json
//
// 섬의 생김새는 index.html 의 SEA(물가까지의 거리·바위 언덕)를 그대로 읽어 옴 → 게임의 판정과 그림이 어긋나지 않음. 생김새를 바꾸면 다시 돌려야 함.
//   1) 섬마다 높이를 빚고 (바다 −8, 풀밭 0, 바위 언덕 +18…+112)
//   2) 게임 카메라에서 보이는 겉면을 찾고 (남쪽 벼랑이 뒤를 가림)
//   3) 점마다 빛을 계산해 (해의 각도, 드리운 그림자, 틈새의 그늘) 재질마다 정해 둔 색 계단에 맞춤.
// 결과는 색이 아니라 정보: R = 색 계단 × 8 + 밝기, G = 높이 + 40, B = 바다면 물가까지의 거리(점 × 3), 물길이면 물의 차례. 바닥 셰이더(sk/isles.wgsl)가 색과 물결로 바꿈.
// 빛을 칠하지 않고 계산하는 것과 색 계단은 pixelcore (https://github.com/xikhar/pixelcore, MIT, © 2026 Shikhar) 의 그림 원칙을 따름.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), VIEW = process.argv[2], SRC = process.env.SEA_SRC || path.join(here, '../../index.html'), OUT = process.env.SEA_OUT || here, T0 = Date.now();
const src = fs.readFileSync(SRC, 'utf8').match(/\/\*SEA-SHAPE\*\/([\s\S]*?)\/\*SEA-SHAPE-END\*\//)[1], SEA = new Function(src + '; return SEA;')();
const { hash, noise } = SEA, SQ = 0.75, SEAZ = -8, shelf = (p) => (p.g ? 84 : p.k > 0.9 ? 66 : p.k > 0.5 ? 56 : 42);   // 얕은 바다의 너비: 이웃 섬과 겹치지 않게 배치 간격보다 좁게
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const GRASS = 0, ROCK = 1, SAND = 2, WATER = 3, LEAF = 4, FLOW = 5, WALL = 6, ROOF = 7, WOOD = 8, FIELD = 9, WETR = 10, PATH = 11;
// 색 계단: 바위 언덕은 볕에 바랜 크림색 석회암, 그늘은 남보라. 초록은 풀밭 하나와 숲 하나뿐
const RAMPS = {
  rock: ['#2a2a48', '#494761', '#6f6677', '#988988', '#bfae9b', '#dccaab', '#efe1c3', '#fcf4de'],
  grass: ['#12343f', '#1a4a49', '#266150', '#3b7b55', '#5b945a', '#80aa62', '#a7c071', '#cbd68e'],
  leaf: ['#0a2636', '#0e3642', '#144a4a', '#1d5e50', '#2f7556', '#4b8d5d', '#74a766', '#a4c57b'],
  sand: ['#443f60', '#665d74', '#8d7e83', '#b29b8c', '#d0b896', '#e4d0a8', '#f1e2c0', '#fbf2d8'],
  roof: ['#341a34', '#532638', '#76383c', '#9a4d42', '#bb684a', '#d5885e', '#e8ac80', '#f5d0ac'],
  white: ['#38406a', '#565f84', '#7c86a0', '#a4acba', '#c7ccd0', '#e1e3de', '#f2f1e8', '#fffdf4'],
  wood: ['#231d34', '#3a2c40', '#564048', '#765850', '#96745c', '#b4926f', '#cdb088', '#e2cca6'],
};
const RN = Object.keys(RAMPS), RI = Object.fromEntries(RN.map((k, i) => [k, i])), RSEA = RN.length, RFLOW = RN.length + 1;
const SUN = [-0.8, 0.3, 0.72], SL = Math.hypot(...SUN), sh = Math.hypot(SUN[0], SUN[1]), dirx = SUN[0] / sh, diry = SUN[1] / sh, rise = SUN[2] / sh;
const DIRS = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos(k * 0.7854 + 0.2), Math.sin(k * 0.7854 + 0.2)]), DS = [2, 5, 10, 19, 34];

function bake(p) {
  const S = p.i * 1000 + 7, X0 = p.w, Y0 = p.h, N = p.w * 2, NH = p.h * 2, I = (x, y) => cl(y, 0, NH - 1) * N + cl(x, 0, N - 1);
  const H = new Float32Array(N * NH), M = new Uint8Array(N * NH), A = new Uint8Array(N * NH), V = new Float32Array(N * NH), D = new Float32Array(N * NH), hill = new Float32Array(N * NH).fill(-99), RV = p.g ? new Uint8Array(N * NH) : null;
  const nz = (x, y, s, k) => noise(x / s, y / s, S + k);
  const inPad = (x, y) => p.pad.reduce((a, q) => Math.min(a, Math.hypot(x - q[0], y - q[1])), 1e4) + (p.g ? (nz(x, y, 46, 8) - 0.75) * 50 : 0);   // 본섬의 둥지 터는 들쭉날쭉한 빈터
  // ---- 1) 땅: 바다 바닥은 셰이더가 그리므로 물은 한 높이. 물가는 모래톱 또는 낮은 바위 턱
  for (let j = 0; j < NH; j++) for (let i = 0; i < N; i++) {
    const x = i - X0, y = j - Y0, q = j * N + i, d = D[q] = SEA.coast(p, x, y), rocky = nz(x, y, 52, 1) * 0.75 + nz(x, y, 17, 2) * 0.25;
    if (p.g && d < 14) { const [u, v] = SEA.warp(p, x, y), [b, s] = SEA.line(p.river, u, v); if (b < 14 && SEA.coast(p, x, y, 1) > (b < 7 ? 1 : 8)) { if (d <= 0) { H[q] = -3; M[q] = FLOW; A[q] = 1 + (Math.round(s) % 250); RV[q] = 1; } else { H[q] = d < 1.5 ? -1 : 0; M[q] = d < 2.4 ? (rocky > 0.5 ? ROCK : SAND) : GRASS; } continue; } }   // 강: 좁은 둑을 끼고 흐름
    if (d <= 0) { H[q] = SEAZ; M[q] = WATER; continue; }
    const sw = p.pad.length || p.k > 0.6 ? 7 + (p.g ? 22 * ss(0.4, 0.72, nz(x, y, 130, 3)) : 13 * ss(0.42, 0.7, nz(x, y, 60, 3))) : 5 + 3 * nz(x, y, 14, 3);
    if (rocky > 0.6 && p.k > 0.3) { H[q] = d < 1.6 ? -5 : d < 3.4 ? -2 : 0; M[q] = d < 4.2 ? ROCK : GRASS; } else if (d < sw) { H[q] = mix(SEAZ + 1, -1, ss(0, sw * 0.8, d)); M[q] = SAND; } else { H[q] = 0; M[q] = GRASS; }
    if (M[q] === GRASS && p.g) {   // 본섬의 들: 완만한 땅이 두 단으로 높아지고, 단이 지는 곳에 낮은 바위 턱이 드러남
      const g = nz(x, y, 210, 4) * 0.62 + nz(x, y, 70, 5) * 0.28 + nz(x, y, 22, 6) * 0.1, f = inPad(x, y) > 66 && d > sw + 12; H[q] = f && g > 0.64 ? 10 : f && g > 0.53 ? 5 : 0; if (H[q] && nz(x, y, 34, 7) > 0.72) H[q] -= 2; } else if (M[q] === GRASS) { const g = nz(x, y, 70, 4) * 0.7 + nz(x, y, 24, 5) * 0.3; H[q] = g > 0.6 && d > sw + 8 && inPad(x, y) > 64 ? 2 : 0; }   // 풀밭의 낮은 단
  }
  // ---- 2) 바위 언덕: 큰 덩어리(보로노이 칸) 단위로 갈라진 벼랑. 층마다 물러나며 올라감
  const VC = 13, gw = Math.ceil(N / VC) + 2, vx = (a, b) => (a + 0.14 + 0.72 * hash(a, b, S + 20)) * VC, vy = (a, b) => (b + 0.14 + 0.72 * hash(a, b, S + 21)) * VC;
  for (let n = 0; n < p.hill.length; n++) { const hl = p.hill[n], zt = hl[5], rr = Math.min(hl[2], hl[3], p.g ? 74 : 1e3), PAD = p.g ? 120 : 40, HW = p.g ? Math.max(hl[2], hl[3]) : hl[2];
    for (let j = 0; j < NH; j++) for (let i = 0; i < N; i++) {
      const x = i - X0, y = j - Y0; if (Math.abs(x - hl[0]) > HW + PAD || Math.abs(y - hl[1]) > Math.max(hl[2], hl[3]) + PAD) continue; const q = j * N + i; const sd = SEA.hill(p, n, x, y); if (sd < -9) continue;
      const ga = Math.floor(i / VC), gb = Math.floor(j / VC); let b0 = 1e9, b1 = 1e9, ca = 0, cb = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const d = Math.hypot(vx(ga + u, gb + v) - i, vy(ga + u, gb + v) - j); if (d < b0) { b1 = b0; b0 = d; ca = ga + u; cb = gb + v; } else if (d < b1) b1 = d; }
      const s0 = mix(sd, SEA.hill(p, n, vx(ca, cb) - X0, vy(ca, cb) - Y0), 0.55), r1 = hash(ca, cb, S + 22), r2 = hash(ca, cb, S + 23), seam = b1 - b0, base = zt > 60 && n > 0 ? 0 : 0;
      if (D[q] < -3 && s0 < 1) continue;
      let z = -99, m = GRASS;
      if (s0 > 0.38 * rr) z = zt; else if (s0 > 0.17 * rr) z = zt - (r1 < 0.45 ? 0 : 5) - 3; else if (s0 > 0) z = zt - 9 - (r1 > 0.6 ? 6 : 0); else if (s0 > -4.5 && r1 > 0.62) { z = zt * (0.28 + 0.3 * r2); m = ROCK; } else if (s0 > -8 && r2 > 0.7) { z = 3 + 6 * r1; m = ROCK; }
      if (z < -50) continue; z += Math.round((r2 - 0.5) * 3);
      if (s0 > 0 && s0 < 0.12 * rr && r2 < 0.55) m = ROCK;   // 벼랑 끝의 맨바위
      if (seam < 1.5 && s0 < 0.3 * rr) z -= 3;
      if (z > H[q]) { H[q] = Math.round(z); M[q] = m; V[q] = r1 > 0.75 ? 0.8 : r1 < 0.2 ? -0.8 : 0; hill[q] = Math.max(hill[q], sd); }
    } }
  // 파도에 깎인 밑동: 바다에서 곧장 솟은 벼랑의 젖은 띠
  for (let q = 0; q < N * NH; q++) if (M[q] !== WATER && D[q] <= 0) D[q] = 0.5;
  // 앞바다의 바위: 벼랑 가까운 얕은 물에 선 작은 돌
  for (let k = 0, got = 0; k < (p.g ? 9000 : 900) && got < (p.g ? 46 : 9 * p.k + 2); k++) { const x = Math.round((hash(k, 1, S + 30) - 0.5) * (N - 70)), y = Math.round((hash(k, 2, S + 30) - 0.5) * (NH - 70)), q = I(x + X0, y + Y0), d = D[q]; if (d > -6 || d < -26 || nz(x, y, 52, 1) < 0.55) continue; got++;
    const n = 1 + Math.floor(hash(k, 3, S + 30) * 3); for (let e = 0; e < n; e++) { const r = 2.2 + 3.6 * hash(k, e, S + 31), zz = SEAZ + 3 + Math.round(r * (1 + 1.6 * hash(k, e, S + 32))), cx = x + (hash(k, e, S + 33) - 0.5) * 13, cy = y + (hash(k, e, S + 34) - 0.5) * 9; stamp(cx, cy, r, (o, u) => { const z = Math.round(zz - (u > 0.6 ? 3 : 0)); if (z > H[o]) { H[o] = z; M[o] = ROCK; V[o] = hash(k, e, 5) - 0.5; } }); } }
  function stamp(cx, cy, r, fn) { const R = Math.ceil(r) + 1, x0 = Math.round(cx), y0 = Math.round(cy); for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const u = Math.hypot(x0 + dx - cx, y0 + dy - cy) / r; if (u <= 1) fn(I(x0 + dx + X0, y0 + dy + Y0), u, dx, dy); } }
  // ---- 3) 폭포: 봉우리의 샘에서 앞쪽 벼랑을 층층이 떨어져 바다로
  const fallX = [];
  if (p.pit) { const [cx, cy, rx, ry, pz] = p.pit; for (let j = Math.floor(cy - ry * 1.5 + Y0); j < cy + ry * 1.5 + Y0; j++) for (let i = Math.floor(cx - rx * 1.5 + X0); i < cx + rx * 1.5 + X0; i++) { const q = I(i, j), u = Math.hypot((i - X0 - cx) / rx, (j - Y0 - cy) / ry) + (nz(i, j, 26, 47) - 0.5) * 0.34; if (u < 0.86) { H[q] = pz; M[q] = FLOW; A[q] = 254; } else if (u < 1) { H[q] = pz + 2; M[q] = ROCK; } else if (u < 1.22 && H[q] < pz + 9) { H[q] = pz + 9 + Math.round(5 * hash(i >> 3, j >> 3, S + 48)); M[q] = ROCK; } } }   // 분화구 호수와 그 테두리
  for (const F of p.falls) { F[0] = Math.round(F[0]); F[1] = Math.round(F[1]); let x = F[0], z = H[I(F[0] + X0, F[1] + Y0)] - 1, k = 0; stamp(x, F[1], 7, (o) => { M[o] = FLOW; H[o] = z; A[o] = 1; });
    for (let y = F[1]; y < Y0 - 4; y += 0.5, k++) { x += (Math.sin(y * 0.055) * 0.5 + 0.28 + (nz(x, y, 20, 40) - 0.5) * 0.7) * 0.5; const q = I(Math.round(x) + X0, Math.round(y) + Y0); if ((M[q] === WATER && D[q] < -1) || (RV && RV[q])) break; const w = 3.4 + 1.6 * ss(0, 160, k * 0.5); let lo = 1e9; for (let dx = -2; dx <= 2; dx++) lo = Math.min(lo, H[I(Math.round(x) + dx + X0, Math.round(y) + Y0)]); z = Math.min(z, Math.max(SEAZ, lo - 1)); if (z < 4) z = Math.max(SEAZ, Math.min(z, -1));
      if (p.g && z < 14) for (let dx = -Math.ceil(w) - 9; dx <= Math.ceil(w) + 9; dx++) { const o = I(Math.round(x + dx) + X0, Math.round(y) + Y0), lim = z + 1 + Math.max(0, Math.round((Math.abs(dx) - w) * 0.8)); if (M[o] !== FLOW && M[o] !== WATER && H[o] > lim) H[o] = lim; }   // 들을 지나는 물길은 얕은 골짜기를 팜
      for (let dx = -Math.ceil(w) - 1; dx <= Math.ceil(w) + 1; dx++) { const o = I(Math.round(x + dx) + X0, Math.round(y) + Y0); if (Math.abs(dx) <= w) { M[o] = FLOW; H[o] = z; A[o] = 1 + (Math.round(k * 0.5) % 250); } else if (H[o] > z && H[o] < z + 9 && M[o] !== FLOW) { M[o] = z < 0 && H[o] < 4 ? SAND : ROCK; } } } }
  // ---- 4) 마을·밭·등대: 큰 섬에 하나씩만
  const roofs = []; const box = (cx, cy, a, b, zw, along) => { const z0 = 0; for (let dy = -b; dy <= b; dy++) for (let dx = -a; dx <= a; dx++) { const o = I(cx + dx + X0, cy + dy + Y0), u = along ? Math.abs(dy) / b : Math.abs(dx) / a; H[o] = z0 + zw + Math.round((1 - u) * (along ? b : a) * 0.8); M[o] = ROOF; V[o] = (along ? dy : dx) % 2 ? -0.35 : 0.1; } roofs.push([cx, cy, a, b, zw]); };
  for (const L of p.road) for (let i = 1; i < L.length; i++) { const [x0, y0] = L[i - 1], [x1, y1] = L[i], n = Math.hypot(x1 - x0, y1 - y0); for (let t = 0; t < n; t += 0.6) { const f = t / n, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f, e = Math.min(1, t / 30, (n - t) / 30), X = x + (nz(x, y, 60, 41) - 0.5) * 46 * e, Y = y + (nz(x, y, 60, 42) - 0.5) * 46 * e; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const r = Math.hypot(a, b), o = I(Math.round(X) + a + X0, Math.round(Y) + b + Y0); if (r <= 2.1 && (M[o] === GRASS || M[o] === SAND) && hill[o] < -6) M[o] = PATH; else if (r <= 3.2 && M[o] === FLOW && H[o] < 0 && RV[o]) { M[o] = WOOD; H[o] = 1; V[o] = Math.round(x) % 3 ? 0 : -0.8; } } } }   // 길, 강을 만나면 나무다리
  for (const [tx, ty] of p.towns) { const big = p.k > 0.8, L = big ? [[-20, -8, 5, 4, 5, 1], [-6, -11, 4, 5, 6, 0], [8, -9, 6, 4, 5, 1], [21, -3, 4, 4, 5, 0], [-14, 5, 4, 4, 5, 0], [1, 4, 6, 4, 6, 1], [15, 9, 5, 4, 5, 1]] : [[-9, -3, 4, 4, 5, 0], [3, -5, 5, 4, 5, 1], [10, 5, 4, 3, 5, 1]];
    stamp(tx, ty, big ? 36 : 21, (o, u) => { if (M[o] === GRASS) { H[o] = Math.min(H[o], hill[o] > -9 ? H[o] : 0); if (u < 0.62 + 0.3 * nz(o % N, (o / N) | 0, 9, 44) - 0.12) { M[o] = PATH; } } });
    for (const [dx, dy, a, b, zw, al] of L) { const o = I(tx + dx + X0, ty + dy + Y0); if (D[o] > 9 && H[o] < 3 && M[o] !== SAND) box(tx + dx, ty + dy, a, b, zw, al); }
    // 선착장: 마을에서 가장 가까운 물로 뻗은 나무다리
    let best = null; for (let a = 0; a < 6.28; a += 0.1) for (let r = 10; r < 70; r += 2) { const x = Math.round(tx + Math.cos(a) * r), y = Math.round(ty + Math.sin(a) * r); if (D[I(x + X0, y + Y0)] < 0) { const c = r + (Math.sin(a) < 0.2 ? 20 : 0); if (!best || c < best[0]) best = [c, a, r]; break; } }
    if (best) for (let r = best[2] - 5; r < best[2] + 21; r += 0.5) for (let t = -2; t <= 2; t += 0.5) { const o = I(Math.round(tx + Math.cos(best[1]) * r - Math.sin(best[1]) * t) + X0, Math.round(ty + Math.sin(best[1]) * r + Math.cos(best[1]) * t) + Y0); if (H[o] < -3) { H[o] = -3; M[o] = WOOD; V[o] = Math.round(r) % 3 ? 0 : -0.9; } }
    if (big) { const fx = tx + (tx < 0 ? 46 : -46), fy = ty - 4; for (let dy = -13; dy <= 13; dy++) for (let dx = -19; dx <= 19; dx++) { const o = I(fx + dx + X0, fy + dy + Y0); if (M[o] === GRASS && H[o] <= 2 && hill[o] < -9 && D[o] > 14 && inPad(fx + dx, fy + dy) > 38) { M[o] = FIELD; H[o] = 0; V[o] = (((dy + 13) >> 1) & 1 ? 0.5 : -0.5); } } } }
  for (const [lx, ly] of p.lights) { const z0 = H[I(lx + X0, ly + Y0)]; stamp(lx, ly, 8, (o) => { if (M[o] !== WATER) { M[o] = ROCK; H[o] = Math.max(H[o], z0 + 2); } }); stamp(lx, ly, 4.3, (o, u) => { M[o] = WALL; H[o] = z0 + 26; }); stamp(lx, ly, 3, (o) => { M[o] = ROOF; H[o] = z0 + 31; V[o] = 0.4; }); }
  // ---- 5) 숲: 언덕 위와 벼랑 밑에 넓은 덩어리로만. 나무마다가 아니라 숲 덩어리마다 톤이 갈림
  const H1 = H.slice(), M1 = M.slice(), step = 7.4; let nt = 0;
  const grove = (x, y) => p.g ? 0.5 + (nz(x, y, 190, 49) - 0.5) * 1.1 + (nz(x, y, 48, 50) - 0.5) * 0.55 + (nz(x, y, 17, 51) - 0.5) * 0.2 - 0.03 : nz(x, y, 44, 50) * 0.66 + nz(x, y, 17, 51) * 0.34;   // 본섬: 넓은 숲과 넓은 들이 크게 갈림
  for (let b = 0; b < NH / step; b++) for (let a = 0; a < N / step; a++) {
    const i = (a + 0.15 + 0.7 * hash(a, b, S + 52)) * step, j = (b + 0.15 + 0.7 * hash(a, b, S + 53)) * step, x = i - X0, y = j - Y0, q = I(Math.floor(i), Math.floor(j)), z = H1[q]; if (M1[q] !== GRASS || D[q] < 11 || inPad(x, y) < 52) continue;
    if (p.towns.some((t) => Math.hypot(x - t[0], y - t[1]) < (p.k > 0.8 ? 38 : 22)) || p.lights.some((t) => Math.hypot(x - t[0], y - t[1]) < 16)) continue;
    const up = z > 14, foot = hill[q] < -90 && [8, 16, 24].some((r) => H1[I(Math.floor(i), Math.floor(j - r))] > 14 || H1[I(Math.floor(i + r), Math.floor(j))] > 14 || H1[I(Math.floor(i - r), Math.floor(j))] > 14), g = grove(x, y) + (foot ? 0.13 : up ? 0.09 : -0.02);
    if (g < 0.5) continue; if (up && [[4, 0], [-4, 0], [0, 5], [0, -4]].some(([u, v]) => Math.abs(H1[I(Math.floor(i + u), Math.floor(j + v))] - z) > 6)) continue;
    const r = 4.2 + 2.6 * hash(a, b, S + 54) + 1.4 * ss(0.5, 0.7, g), hh = 6 + 4 * hash(a, b, S + 55) + 5 * ss(0.5, 0.7, g), tone = (nz(x, y, 30, 56) - 0.5) * 1.6 + (hash(a, b, S + 57) < 0.16 ? 0.45 : 0); nt++;
    stamp(i - X0, j - Y0, r, (o, u, dx, dy) => { if (M1[o] === WATER || M1[o] === FLOW || M1[o] === ROOF || M1[o] === WALL || M1[o] === PATH || M1[o] === FIELD || H1[o] < z - 5 || H1[o] > z + 9) return; const lob = 0.84 + 0.16 * Math.cos(Math.atan2(dy, dx) * 5 + a), v = u / lob; if (v > 1) return; const zz = z + 2 + hh * Math.sqrt(1 - v * v * 0.96); if (zz > H[o]) { H[o] = zz; M[o] = LEAF; V[o] = tone; } });
  }
  const Hs = H.slice(); for (let q = 0; q < N * NH; q++) H[q] = Math.round(H[q]);
  // ---- 6) 보이는 겉면
  const R0 = Math.ceil(NH * SQ) + 190, RT = 182, sY = new Int16Array(N * R0).fill(-1), sZ = new Int16Array(N * R0), sF = new Uint8Array(N * R0);   // RT: 원점 위로 남기는 줄 (높은 봉우리)
  for (let i = 0; i < N; i++) for (let j = 0; j < NH; j++) { const q = j * N + i, z = H[q], r = Math.floor((j - Y0) * SQ) - z + Math.floor(Y0 * SQ) + RT, z2 = j + 1 < NH ? H[q + N] : SEAZ, r2 = Math.floor((j + 1 - Y0) * SQ) - z2 + Math.floor(Y0 * SQ) + RT;
    if (r >= 0 && r < R0) { const o = r * N + i; sY[o] = j; sZ[o] = z; sF[o] = 0; } if (z2 < z) for (let e = r + 1, k = 1; e < r2; e++, k++) if (e >= 0 && e < R0) { const o = e * N + i; sY[o] = j; sZ[o] = Math.max(z2, z - k); sF[o] = 1; } }
  // ---- 7) 빛
  const blur = new Float32Array(N * NH); for (let j = 0; j < NH; j++) for (let i = 0; i < N; i++) { let s = 0, z = Hs[j * N + i], n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const e = Hs[I(i + u, j + v)]; s += Math.abs(e - z) < 7 ? e : z; n++; } blur[j * N + i] = s / n; }
  const face = (x, y, z) => { if (H[I(x, y + 1)] >= z) { for (let k = 0; k < 7; k++) if (H[I(x, y + 1 + k)] < z) return k; return 7; } for (let k = 0; k < 7; k++) if (H[I(x, y - k)] >= z) return -k; return -7; };
  const out = Buffer.alloc(N * R0 * 4);
  for (let r = 0; r < R0; r++) for (let x = 0; x < N; x++) {
    const o = r * N + x, y = sY[o]; if (y < 0) continue; const i = y * N + x, z = sZ[o], wall = M[i] === SAND ? 0 : sF[o]; let m = M[i], nx, ny, nzv; const down = H[i] - z, lx = x - X0, ly = y - Y0;
    if (wall) { const a = cl(face(x - 2, y, z), -5, 5), b = cl(face(x + 2, y, z), -5, 5); nx = -(b - a) / 4; ny = 1; nzv = 0.12; if (m === GRASS || (m === LEAF && down > 7) || m === PATH || m === FIELD) m = ROCK; }
    else { nx = -(blur[I(x + 1, y)] - blur[I(x - 1, y)]) * 0.5; ny = -(blur[I(x, y + 1)] - blur[I(x, y - 1)]) * 0.5; nzv = 1; }
    const l = Math.hypot(nx, ny, nzv), nl = Math.max(0, (nx * SUN[0] + ny * SUN[1] + nzv * SUN[2]) / (l * SL)), y0 = wall ? y + 1 : y; let lit = 1;
    if (nl > 0) for (let d = 1.5; d < 260; d += d < 12 ? 1 : 2) { const zz = z + 0.7 + d * rise; if (zz > (p.g ? 184 : 124)) break; const u = Math.round(x + dirx * d), v = Math.round(y0 + diry * d); if (u < 0 || v < 0 || u >= N || v >= NH) break; if (H[v * N + u] > zz) { lit = 0; break; } }
    const e = o * 4, put = (rp, st, aux) => { out[e] = rp * 8 + cl(st, 0, 7); out[e + 1] = cl(z + 40, 0, 255); out[e + 2] = aux; out[e + 3] = 255; };
    if (m === WATER) {   // 바다: 물가까지의 거리와 바닥(모래 0 / 산호초 1 / 짙은 수초 2), 섬의 그림자 4. 먼바다에 닿는 끝은 비움
      const d0 = -D[i], d = d0 < 15 ? d0 : 15 + ((d0 - 15) * 69) / (shelf(p) - 15), bed = nz(lx, ly, 26, 60) * 0.65 + nz(lx, ly, 9, 61) * 0.35, reef = d > 9 && d < 62 && bed > 0.6 ? (bed > 0.68 ? 2 : 1) : 0; if (d0 >= shelf(p)) continue; put(RSEA, reef + (lit ? 0 : 4), Math.round(d * 3)); continue; }
    let sky = 0; for (const [ax, ay] of DIRS) { if (wall && ay < -0.2) { sky += 0.12; continue; } let mx = 0; for (const d of DS) { const t = (H[I(Math.round(x + ax * d), Math.round(y0 + ay * d))] - z) / d; if (t > mx) mx = t; } sky += 1 - mx / Math.sqrt(1 + mx * mx); } sky /= 8;
    let L = 0.16 + 0.62 * sky * (0.62 + 0.38 * nzv / l) + 1.12 * nl * lit, st = 0, rp;
    if (m === FLOW) { const drop = z - H[I(x, y + 5)] > 4 || H[I(x, y - 4)] - z > 4; put(RFLOW, wall || drop ? 5 : 3 + (lit ? 0 : -1), wall || drop ? 255 : A[i]); continue; }
    if (m === ROCK) { rp = RI.rock; const wob = Math.round(noise(lx / 40, ly / 40, S + 80) * 8), bed = z + wob, b1 = ((bed % 17) + 17) % 17, b2 = ((bed % 7) + 7) % 7;
      if (wall) { if (b1 === 0) st -= 1.4; else if (b1 === 16) st += 0.6; else if (b2 === 0 && hash(lx >> 4, Math.floor(bed / 7), 81) < 0.4) st -= 0.5; if (hash(lx >> 1, Math.floor(bed / 17), 82) < 0.08) st -= 0.7; st += 0.75; if (z < SEAZ + 3) st -= 1.6; else if (z < SEAZ + 5) st -= 0.8; if (down < 2 && M[i] === GRASS && H[i] > 1) { rp = RI.grass; st = -0.6; } } else { if (z < SEAZ + 4) st -= 1; st -= 0.2; } st += V[i] * 0.4;
    } else if (m === GRASS) { rp = RI.grass; const g = nz(lx, ly, 58, 62) * 0.7 + nz(lx, ly, 20, 63) * 0.3; st += g > 0.57 ? 0.35 : g < 0.42 ? -0.45 : 0; st -= 0.35; if (p.g) st += (nz(lx, ly, 230, 67) - 0.5) * 1.3; const tf = hash(lx >> 1, ly, 64); if (tf > 0.985) st += 1; else if (tf < 0.012) st -= 1; }
    else if (m === LEAF) { rp = RI.leaf; st += V[i] * 0.6 - 0.15; }
    else if (m === SAND) { rp = RI.sand; if (D[i] < 2.4) st -= 1.3; else if (D[i] < 4) st -= 0.6; st -= 0.15; if (hash(lx, ly, 65) < 0.012) st -= 1; }
    else if (m === PATH) { rp = RI.sand; st -= 0.9; if (hash(lx >> 1, ly >> 1, 66) < 0.08) st -= 0.6; } else if (m === FIELD) { rp = RI.grass; st += V[i] * 1.1 + 0.4; }
    else if (m === ROOF) { rp = wall ? RI.white : RI.roof; if (wall) { st += 0.1; if (down > 1 && z < 4 && z > 1 && ((lx + 300) % 5) < 2) st -= 2.6; if (H[i] > 24) { rp = RI.white; st = z % 4 < 2 ? -1.6 : 0.4; } } else st += V[i]; }
    else if (m === WALL) { rp = RI.white; if (wall) { const f = Math.floor((z + 60) / 7) % 2; if (f) { rp = RI.roof; st += 0.3; } } else st -= 0.6; } else { rp = RI.wood; st += V[i]; }
    put(rp, Math.round(0.3 + L * 3.75 + st), lit && nl > 0.05 ? 1 : 0);
  }
  // 빈 둘레 자르기
  let r0 = R0, r1 = 0, x0 = N, x1 = 0; for (let r = 0; r < R0; r++) for (let x = 0; x < N; x++) if (out[(r * N + x) * 4 + 3]) { r0 = Math.min(r0, r); r1 = Math.max(r1, r); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const w = x1 - x0 + 1, h = r1 - r0 + 1, px = Buffer.alloc(w * h * 4); for (let r = 0; r < h; r++) out.copy(px, r * w * 4, ((r + r0) * N + x0) * 4, ((r + r0) * N + x0 + w) * 4);
  return { id: p.id, w, h, ox: x0 - X0, oy: r0 - RT - Math.floor(Y0 * SQ), px, nt };
}
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function png(px, w, hh) { const raw = Buffer.alloc((w * 4 + 1) * hh); for (let y = 0; y < hh; y++) { const o = y * (w * 4 + 1); let best = null, bs = Infinity; for (const f of [0, 1, 2]) { const ln = Buffer.alloc(w * 4); let s = 0; for (let x = 0; x < w * 4; x++) { const c = px[y * w * 4 + x], a = x >= 4 ? px[y * w * 4 + x - 4] : 0, b = y ? px[(y - 1) * w * 4 + x] : 0, v = (c - (f === 1 ? a : f === 2 ? b : 0)) & 255; ln[x] = v; s += v < 128 ? v : 256 - v; } if (s < bs) { bs = s; best = [f, ln]; } } raw[o] = best[0]; best[1].copy(raw, o + 1); }
  const ch = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'ascii'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(hh, 4); hd[8] = 8; hd[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', zlib.deflateSync(raw, { level: 9 })), ch('IEND', Buffer.alloc(0))]); }
const only = process.env.ONLY ? process.env.ONLY.split(',') : SEA.NAMES, B = only.map((k) => bake(SEA.P[k])), meta = {}; let bytes = 0; const pal = RN.flatMap((k) => RAMPS[k]).map((c) => parseInt(c.slice(1), 16));
fs.mkdirSync(path.join(OUT, 'sea'), { recursive: true });
// 엔진은 한 칸이 1024 보다 큰 그림을 받지 않으므로, 본섬은 512 x 384 칸으로 나눔 (isles.json 의 5·6번째 값이 칸의 크기)
const CW = 512, CH = 384;
for (const b of B) {
  let { px, w, h } = b; const cut = w > 1000 || h > 1000;
  if (cut) { const W2 = Math.ceil(w / CW) * CW, H2 = Math.ceil(h / CH) * CH, o = new Uint8Array(W2 * H2 * 4); for (let y = 0; y < h; y++) o.set(px.subarray(y * w * 4, (y + 1) * w * 4), y * W2 * 4); px = o; w = W2; h = H2; }
  const d = png(px, w, h); bytes += d.length; fs.writeFileSync(path.join(OUT, 'sea', b.id + '.png'), d); meta[b.id] = [w, h, b.ox, b.oy, cut ? CW : w, cut ? CH : h];
}
{ const f = path.join(OUT, 'sea', 'isles.json'), old = process.env.ONLY && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).isles : {}; const all = { ...old, ...meta }; fs.writeFileSync(f, JSON.stringify({ ramps: RN, pal, isles: Object.fromEntries(SEA.NAMES.filter((k) => all[k]).map((k) => [k, all[k]])) })); }   // ONLY=이름,이름 으로 일부만 다시 구울 수 있음
if (VIEW) { const SC = ['#0b2c4d', '#0e3a5e', '#12496d', '#175d7d', '#20778d', '#339a9f', '#62bdb0', '#a5dcc6'].map((c) => parseInt(c.slice(1), 16)); for (const b of B) { const v = Buffer.alloc(b.w * b.h * 3); for (let i = 0; i < b.w * b.h; i++) { const r = b.px[i * 4] >> 3, s = b.px[i * 4] & 7, d = b.px[i * 4 + 2] / 3; const c = !b.px[i * 4 + 3] ? SC[1] : r === RSEA ? SC[Math.max(0, Math.min(7, Math.round(7 - Math.sqrt(d) * 0.72)) - (s & 4 ? 1 : 0) - ((s & 3) ? 1 : 0))] : r === RFLOW ? SC[Math.min(7, s + 2)] : pal[r * 8 + s]; v[i * 3] = c >> 16; v[i * 3 + 1] = (c >> 8) & 255; v[i * 3 + 2] = c & 255; } fs.writeFileSync(path.join(VIEW, b.id + '.ppm'), Buffer.concat([Buffer.from(`P6 ${b.w} ${b.h} 255\n`), v])); } }
console.log(`${B.length}개, ${(bytes / 1024).toFixed(0)} KB, ${((Date.now() - T0) / 1000).toFixed(1)}초, 나무 ${B.reduce((a, b) => a + b.nt, 0)}`);
