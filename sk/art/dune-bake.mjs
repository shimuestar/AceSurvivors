// 새 사막의 거대 지형과 바위를 굽는 도구:  node sk/art/dune-bake.mjs [미리보기 폴더]  →  sk/art/dune/*.png · dune.json
//
// 생김새는 index.html 의 DUNE(높이)을 그대로 읽어 옴 → 게임의 판정과 그림이 어긋나지 않음. 생김새를 바꾸면 다시 돌려야 함.
//   1) 높이를 빚고 (바위는 큰 돌덩이 단위로 갈라지고 층층이 물러남, 도시는 창과 옥상까지)  2) 게임 카메라에서 보이는 겉면을 찾고
//   3) 점마다 빛을 계산해 재질마다 정해 둔 색 계단에 맞춤.
// 결과는 색이 아니라 정보: R = 색 계단 × 8 + 밝기, G = 높이 + 40, B = 모래면 바위까지의 거리(점 × 3), 웅덩이면 가장자리까지의 거리, 그 밖은 1 볕 / 0 그늘.
// 바닥 셰이더(sk/dunes.wgsl)가 색으로 바꾸고, 바위 사이의 모래는 셰이더가 사구로 그림. 빛을 칠하지 않고 계산하는 것은 pixelcore (https://github.com/xikhar/pixelcore, MIT, © 2026 Shikhar) 의 원칙을 따름.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { png, tile, CW, CH } from './png.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), VIEW = process.argv[2], OUT = process.env.SEA_OUT || here, T0 = Date.now();
const html = process.env.DUNE_SRC ? process.env.DUNE_SRC.split(',').map((f) => fs.readFileSync(f, 'utf8')).join('\n') : fs.readFileSync(path.join(here, '../../index.html'), 'utf8');
const src = html.match(/\/\*SEA-SHAPE\*\/([\s\S]*?)\/\*SEA-SHAPE-END\*\//)[1] + html.match(/\/\*DUNE-SHAPE\*\/([\s\S]*?)\/\*DUNE-SHAPE-END\*\//)[1], [SEA, DUNE] = new Function(src + '; return [SEA, DUNE];')();
const { hash, noise } = SEA, SQ = 0.75, SHELF = (p) => (p.g ? 84 : 46), cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const NONE = 0, ROCK = 1, TOPS = 2, SCRUB = 3, CONC = 4, ROOF = 5, ASPH = 6, STEEL = 7, SALT = 8, WATER = 9, TAR = 10, PALM = 11, BONE = 12, TANK = 13, DERR = 14;
// 색 계단: 붉은 사암과 그 사이의 크림색 지층, 옅은 금빛 모래, 자줏빛 그늘. 초록은 물가에만
const RAMPS = {
  rock: ['#2c1a35', '#4b2738', '#70363a', '#964b3f', '#b96546', '#d3855a', '#e8a97a', '#f8d0a4'],
  cream: ['#3b2744', '#5e4051', '#86615c', '#ad846b', '#cba57f', '#e2c297', '#f1dab2', '#fcefcf'],
  sand: ['#4a2f4c', '#6d4353', '#95605a', '#bd8562', '#dba973', '#ecc68d', '#f6dcaa', '#fdeecb'],
  leaf: ['#122230', '#1b3436', '#27493a', '#3a613c', '#547a42', '#77934b', '#a0ad5c', '#ccc87d'],
  conc: ['#2b2740', '#463f54', '#665b67', '#887b7b', '#aa9b8f', '#c8b9a4', '#e0d2b9', '#f4ead2'],
  dark: ['#1b1830', '#28223a', '#373045', '#4b414f', '#625459', '#7c6b67', '#998678', '#b8a48e'],
  steel: ['#231a33', '#3b2738', '#5a383b', '#7c4d3e', '#9f6645', '#bf8553', '#d8a770', '#efcf9c'],
  salt: ['#544058', '#7a6170', '#a0868a', '#c2a99f', '#dac4b0', '#ebdac3', '#f6ead6', '#fffaea'],
};
const RN = Object.keys(RAMPS), RI = Object.fromEntries(RN.map((k, i) => [k, i])), RSAND = RN.length, RWATER = RSAND + 1, RTAR = RSAND + 2;
const SUN = [-0.8, 0.3, 0.72], SL = Math.hypot(...SUN), sh = Math.hypot(SUN[0], SUN[1]), dirx = SUN[0] / sh, diry = SUN[1] / sh, rise = SUN[2] / sh;
const DIRS = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos(k * 0.7854 + 0.2), Math.sin(k * 0.7854 + 0.2)]), DS = [2, 5, 10, 19, 34];

function bake(p) {
  const S = p.i * 1000 + 7, X0 = p.w, Y0 = p.h, N = p.w * 2, NH = p.h * 2, I = (x, y) => cl(y, 0, NH - 1) * N + cl(x, 0, N - 1), top = (x, y) => DUNE.top(p, x, y);
  const H = new Float32Array(N * NH), M = new Uint8Array(N * NH), V = new Float32Array(N * NH), PD = new Float32Array(N * NH).fill(-99), nz = (x, y, s, k) => noise(x / s, y / s, S + k), man = p.city || p.bone;
  const stamp = (cx, cy, r, fn) => { const R = Math.ceil(r) + 1, x0 = Math.round(cx), y0 = Math.round(cy); for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const u = Math.hypot(x0 + dx - cx, y0 + dy - cy) / r; if (u <= 1) fn(I(x0 + dx + X0, y0 + dy + Y0), u, dx, dy); } };
  // ---- 1) 높이. 바위는 큰 돌덩이(보로노이 칸) 단위로 깎여 벼랑이 모나게 갈라짐
  const VC = p.g ? 15 : 11, vx = (a, b) => (a + 0.14 + 0.72 * hash(a, b, S + 20)) * VC, vy = (a, b) => (b + 0.14 + 0.72 * hash(a, b, S + 21)) * VC, BK = p.city ? new Map() : null;
  for (let j = 0; j < NH; j++) for (let i = 0; i < N; i++) {
    const x = i - X0, y = j - Y0, q = j * N + i;
    if (man) { const z = top(x, y); H[q] = z; if (z) { if (p.bone) M[q] = BONE; else { const dm = DUNE.domeR(p, x, y), v = DUNE.via(p, x, y); M[q] = dm < 1.08 ? CONC : v ? ASPH : ROOF; if (dm < 1.08) V[q] = dm > 1 ? 0.3 : (Math.floor(dm * 34) & 1 ? 0.3 : -0.3); else if (!v) { const b = DUNE.block(p, x, y); if (b) { BK.set(q, b); V[q] = (b.id - 0.5) * 0.9; if (!b.torn) { if (Math.max(Math.abs(b.u) - b.a, Math.abs(b.v) - b.b) > -1.6) H[q] += 2; else if (b.H > 40 && Math.abs(b.u - b.a * 0.3) < 4 && Math.abs(b.v + b.b * 0.2) < 3) H[q] += 5; } } } } } continue; }
    const ga = Math.floor(i / VC), gb = Math.floor(j / VC); let b0 = 1e9, b1 = 1e9, ca = 0, cb = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const d = Math.hypot(vx(ga + u, gb + v) - i, vy(ga + u, gb + v) - j); if (d < b0) { b1 = b0; b0 = d; ca = ga + u; cb = gb + v; } else if (d < b1) b1 = d; }
    const cx = vx(ca, cb) - X0, cy = vy(ca, cb) - Y0, r1 = hash(ca, cb, S + 22), r2 = hash(ca, cb, S + 23); let z = top(mix(x, cx, 0.5), mix(y, cy, 0.5));
    if (z > 0) { const edge = Math.min(top(x + 11, y), top(x - 11, y), top(x, y + 11), top(x, y - 11)) < z - 14; if (edge) { z += Math.round((r2 - 0.5) * 4); if (b1 - b0 < 1.4) z -= 2; if (r1 < 0.3) z -= 5 + 6 * r2; } else z += (nz(x, y, 90, 24) - 0.5) * 9 + (nz(x, y, 30, 25) - 0.5) * 4; H[q] = Math.max(3, edge ? Math.round(z) : z); M[q] = edge ? ROCK : TOPS; V[q] = (r1 > 0.75 ? 0.6 : r1 < 0.2 ? -0.6 : 0) * (edge ? 1 : 0.4); }
  }
  for (const q of p.tank || []) stamp(q[0], q[1], 13, (o, u) => { H[o] = 17 + 3 * (1 - u * u); M[o] = TANK; V[o] = u > 0.88 ? 0.7 : 0; });
  for (const q of p.rig || []) { stamp(q[0], q[1], 15, (o) => { if (H[o] < 1) { M[o] = SALT; V[o] = -1.2; } }); for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) { const o = I(q[0] + dx + X0, q[1] + dy + Y0), e = Math.max(Math.abs(dx), Math.abs(dy)); H[o] = 5; M[o] = STEEL; V[o] = -0.6; if (e <= 4) { H[o] = 62 - e * 11; M[o] = DERR; V[o] = 0.4; } else if (e >= 6) { H[o] = 7; V[o] = 0.4; } } }
  for (const L of p.pipe || []) for (let i = 1; i < L.length; i++) { const [x0, y0] = L[i - 1], [x1, y1] = L[i], n = Math.hypot(x1 - x0, y1 - y0); for (let t = 0; t < n; t += 0.5) { const x = x0 + (x1 - x0) * t / n, y = y0 + (y1 - y0) * t / n, o0 = I(Math.round(x) + X0, Math.round(y) + Y0); if (H[o0] > 8 && M[o0] !== STEEL) continue; stamp(x, y, 2.6, (o, u) => { const z = 4 - 2 * u * u; if (z > H[o]) { H[o] = z; M[o] = STEEL; V[o] = t % 46 < 3 ? -1.1 : 0.3; } }); } }
  // ---- 2) 바닥에 있는 것: 웅덩이, 드러난 도로
  for (let j = 0; j < NH; j++) for (let i = 0; i < N; i++) { const x = i - X0, y = j - Y0, q = j * N + i; if (H[q] > 0) continue;
    if (p.pool.length) { const d = PD[q] = DUNE.pool(p, x, y) + (nz(x, y, 9, 11) - 0.5) * 4; if (d > 0) { M[q] = p.tank ? TAR : WATER; H[q] = -3; continue; } if (d > (p.tank ? -13 - 12 * nz(x, y, 34, 12) : p.eye ? -30 - 26 * nz(x, y, 34, 12) : -5)) { M[q] = SALT; H[q] = d > -3 ? -1 : p.tank && d > -7 ? 1 : 0; V[q] = d > -3 ? -1.4 : (nz(x, y, 12, 13) - 0.5) * 1.6 - ss(-6, -30, d) * 0.8; continue; } }
    if (p.city && !p.pad.some((a) => Math.hypot(x - a[0], y - a[1]) < 40)) { const [cx, cy, rx, ry, an] = p.city, c = Math.cos(an), s = Math.sin(an), U = x * c + y * s, W = -x * s + y * c, lu = Math.abs(U - Math.round(U / 104) * 104), lv = Math.abs(W - Math.round(W / 88) * 88), a1 = Math.round(U / 104) % 4 === 0 ? 14 : 7, a2 = Math.round(W / 88) % 5 === 0 ? 14 : 7, rr = Math.hypot(x / rx, y / ry), k = nz(x, y, 64, 18) * 0.7 + nz(x, y, 18, 19) * 0.3; if ((lu < a1 || lv < a2) && k > 0.4 + 0.3 * rr && rr < 0.95) { M[q] = ASPH; V[q] = (lu < a1 && lu < 0.8 && W % 14 < 7) || (lv < a2 && lv < 0.8 && ((U % 14) + 14) % 14 < 7) ? 1.9 : (nz(x, y, 6, 21) - 0.5) * 0.9 - 0.4; } }
  }
  // 떨어져 구른 바위와 잔해
  const nb = p.city ? 2600 : p.g ? 5200 : 160; for (let k = 0; k < nb; k++) { const x = Math.round((hash(k, 1, S + 30) - 0.5) * (N - 60)), y = Math.round((hash(k, 2, S + 30) - 0.5) * (NH - 60)); if (H[I(x + X0, y + Y0)] !== 0 || p.bone) continue; let near = 0; for (const [ax, ay] of DIRS) near = Math.max(near, H[I(Math.round(x + ax * 11) + X0, Math.round(y + ay * 11) + Y0)]); if (near < 12 || p.pad.some((a) => Math.hypot(x - a[0], y - a[1]) < 50)) continue;
    const r = (p.city ? 1.4 : 1.8) + (p.city ? 2.4 : 4.6) * hash(k, 3, S + 30) ** 2; stamp(x, y, r, (o, u) => { const z = Math.round(r * 1.1 * (u > 0.6 ? 0.6 : 1)); if (z > H[o]) { H[o] = z; M[o] = p.city ? CONC : ROCK; V[o] = hash(k, 4, S) - 0.5; } }); }
  // 물가의 야자와 덤불, 고원 위의 마른 덤불
  const palms = [], H1 = H.slice(), M1 = M.slice(), step = p.tank || man ? 0 : 8; if (step) for (let b = 0; b < NH / step; b++) for (let a = 0; a < N / step; a++) { const i = (a + hash(a, b, S + 52)) * step, j = (b + hash(a, b, S + 53)) * step, x = i - X0, y = j - Y0, q = I(Math.floor(i), Math.floor(j)), d = PD[q], z = H1[q], h = hash(a, b, S + 54);
    if (d > -46 && d < -3 && z < 6 && !p.eye) { const g = nz(x, y, 30, 55) - ss(-6, -46, d) * 0.45; if (g < 0.34) continue; if (h < 0.62) palms.push([Math.round(x), Math.round(y), z, 13 + Math.round(8 * hash(a, b, S + 57)), hash(a, b, S + 56)]); else stamp(x, y, 3 + 2 * h, (o, u) => { const v = z + 1 + 4 * Math.sqrt(1 - u * u); if (v > H[o]) { H[o] = v; M[o] = SCRUB; } }); }
    else if (M1[q] === TOPS && z > 10 && h > 0.72 && nz(x, y, 70, 58) > 0.6) stamp(x, y, 1.8 + 1.8 * hash(a, b, 59), (o, u) => { if (H1[o] < z - 4) return; const v = z + 1 + 3 * Math.sqrt(1 - u * u); if (v > H[o]) { H[o] = v; M[o] = SCRUB; V[o] = -0.6; } }); }
  const Hs = H.slice(); for (let q = 0; q < N * NH; q++) H[q] = Math.round(H[q]);
  // 바위까지의 거리 (모래와 바닥 위의 점마다)
  const D = new Float32Array(N * NH); for (let q = 0; q < N * NH; q++) D[q] = H[q] > 5 || M[q] === WATER || M[q] === TAR ? 0 : 1e4; const rl = (q, o, w) => { if (D[o] + w < D[q]) D[q] = D[o] + w; };
  for (let j = 1; j < NH; j++) for (let i = 1; i < N - 1; i++) { const q = j * N + i; rl(q, q - 1, 1); rl(q, q - N, 1); rl(q, q - N - 1, 1.41); rl(q, q - N + 1, 1.41); } for (let j = NH - 2; j >= 0; j--) for (let i = N - 2; i > 0; i--) { const q = j * N + i; rl(q, q + 1, 1); rl(q, q + N, 1); rl(q, q + N + 1, 1.41); rl(q, q + N - 1, 1.41); }
  // ---- 3) 보이는 겉면
  const RT = 160, R0 = Math.ceil(NH * SQ) + RT + 8, sY = new Int16Array(N * R0).fill(-1), sZ = new Int16Array(N * R0), sF = new Uint8Array(N * R0), rowOf = (j, z) => Math.floor((j - Y0) * SQ) - z + Math.floor(Y0 * SQ) + RT;
  for (let i = 0; i < N; i++) for (let j = 0; j < NH; j++) { const q = j * N + i, z = H[q], r = rowOf(j, z), z2 = j + 1 < NH ? H[q + N] : 0, r2 = rowOf(j + 1, z2); if (r >= 0 && r < R0) { const o = r * N + i; sY[o] = j; sZ[o] = z; sF[o] = 0; } if (z2 < z) for (let e = r + 1, k = 1; e < r2; e++, k++) if (e >= 0 && e < R0) { const o = e * N + i; sY[o] = j; sZ[o] = Math.max(z2, z - k); sF[o] = 1; } }
  // ---- 4) 빛
  const blur = new Float32Array(N * NH); for (let j = 0; j < NH; j++) for (let i = 0; i < N; i++) { let s = 0, z = Hs[j * N + i], n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const e = Hs[I(i + u, j + v)]; s += Math.abs(e - z) < 7 ? e : z; n++; } blur[j * N + i] = s / n; }
  const face = (x, y, z) => { if (H[I(x, y + 1)] >= z) { for (let k = 0; k < 7; k++) if (H[I(x, y + 1 + k)] < z) return k; return 7; } for (let k = 0; k < 7; k++) if (H[I(x, y - k)] >= z) return -k; return -7; };
  const out = Buffer.alloc(N * R0 * 4), shelf = SHELF(p);
  for (let r = 0; r < R0; r++) for (let x = 0; x < N; x++) {
    const o = r * N + x, y = sY[o]; if (y < 0) continue; const i = y * N + x, z = sZ[o], wall = sF[o] && H[i] > 1; const m = M[i]; let nx, ny, nzv; const down = H[i] - z, lx = x - X0, ly = y - Y0;
    if (wall) { const a = cl(face(x - 2, y, z), -5, 5), b = cl(face(x + 2, y, z), -5, 5); nx = -(b - a) / 4; ny = 1; nzv = 0.12; } else { nx = -(blur[I(x + 1, y)] - blur[I(x - 1, y)]) * 0.5; ny = -(blur[I(x, y + 1)] - blur[I(x, y - 1)]) * 0.5; nzv = 1; }
    const l = Math.hypot(nx, ny, nzv), nl = Math.max(0, (nx * SUN[0] + ny * SUN[1] + nzv * SUN[2]) / (l * SL)), y0 = wall ? y + 1 : y; let lit = 1;
    if (nl > 0) for (let d = 1.5; d < 200; d += d < 12 ? 1 : 2) { const zz = z + 0.7 + d * rise; if (zz > 160) break; const u = Math.round(x + dirx * d), v = Math.round(y0 + diry * d); if (u < 0 || v < 0 || u >= N || v >= NH) break; if (H[v * N + u] > zz) { lit = 0; break; } }
    const e = o * 4, put = (rp, st, aux) => { out[e] = rp * 8 + cl(st, 0, 7); out[e + 1] = cl(z + 40, 0, 255); out[e + 2] = aux; out[e + 3] = 255; };
    if (m === NONE && D[i] >= shelf && lit) continue;
    let sky = 0; for (const [ax, ay] of DIRS) { if (wall && ay < -0.2) { sky += 0.12; continue; } let mx = 0; for (const d of DS) { const t = (H[I(Math.round(x + ax * d), Math.round(y0 + ay * d))] - z) / d; if (t > mx) mx = t; } sky += 1 - mx / Math.sqrt(1 + mx * mx); } sky /= 8;
    if (m === NONE) { put(RSAND, (sky < 0.62 ? 3 : sky < 0.76 ? 2 : sky < 0.88 ? 1 : 0) + (lit ? 0 : 4), Math.round(Math.min(shelf, D[i]) * (84 / shelf) * 3)); continue; }
    if (m === WATER || m === TAR) { put(m === TAR ? RTAR : RWATER, lit ? 0 : 4, cl(Math.round(PD[i] * 3), 1, 255)); continue; }
    let L = 0.16 + 0.62 * sky * (0.62 + 0.38 * nzv / l) + 1.12 * nl * lit, st = 0, rp;
    if (m === ROCK || (wall && (m === TOPS || (m === SCRUB && down > 4)))) {   // 지층: 고원 전체를 같은 높이로 가로지르는 띠. 크림색 층이 사이사이에 듦
      const wob = Math.round((noise(lx / 70, ly / 70, S + 80) - 0.5) * 9), bed = z + wob + 200, b1 = bed % 26, b2 = bed % 7; rp = b1 >= 17 && b1 < 23 ? RI.cream : RI.rock;
      if (wall) { st += 0.7; if (b1 === 0 || b1 === 16) st -= 1.3; else if (b1 === 23) st += 0.5; else if (b2 === 0 && hash(lx >> 4, Math.floor(bed / 7), 81) < 0.45) st -= 0.6; if (hash(lx >> 1, Math.floor(bed / 26), 82) < 0.09) st -= 0.7; if (z < 3) st -= 0.6; if (down < 2 && H[i] > 8) st += 0.7; } else { rp = H[i] > 12 && nz(lx, ly, 120, 65) > 0.5 ? RI.cream : RI.rock; st -= 0.25; } st += V[i];
    } else if (m === TOPS) { const g = nz(lx, ly, 62, 62) * 0.65 + nz(lx, ly, 19, 63) * 0.35; rp = g > 0.5 ? RI.sand : RI.rock; st += V[i] * 0.5 - 0.35 + (nz(lx, ly, 200, 67) - 0.5) * 1.2; if (rp === RI.rock) { st += 0.1; if (hash(lx >> 1, ly, 64) > 0.97) st -= 0.8; } }
    else if (m === SCRUB) { rp = RI.leaf; st += V[i] - 0.1; } else if (m === PALM) { rp = RI.leaf; st += V[i] + 0.3; if (wall && down > 3) { rp = RI.steel; st = -1; } }
    else if (m === TANK) { rp = RI.conc; st += V[i] + (wall ? 0.2 : 0.3); if (wall && nz(lx, 0, 3, 68) > 0.62) { rp = RI.steel; st += 0.2; } } else if (m === DERR) { rp = RI.steel; if (wall) { const a = (((lx + z) % 8) + 8) % 8, b = (((lx - z) % 8) + 8) % 8; if (a > 1 && b > 1 && z % 12 > 0) { rp = RI.dark; st = -2; } else st += 0.8; } else st += 0.4; }
    else if (m === SALT) { rp = RI.salt; st += V[i] - 0.4; if (hash(lx >> 1, ly >> 1, 66) < 0.05) st -= 0.6; } else if (m === BONE) { rp = RI.salt; st += wall ? -0.6 : 0.2; }
    else if (m === STEEL) { rp = RI.steel; st += V[i] + (wall ? (z % 6 === 0 ? -1 : 0) : 0); if (nz(lx, ly, 5, 68) > 0.72) st -= 0.7; }
    else if (m === ASPH) { rp = RI.dark; st += V[i]; if (H[i] > 3) { rp = RI.conc; if (wall) { st -= 0.5; if (z < H[i] - 6 && (((lx % 24) + 24) % 24) > 5) { rp = RI.dark; st = -2.4; } } else st -= 0.7; } else st += 0.4; }
    else if (m === CONC) { rp = RI.conc; st += V[i]; if (wall && H[i] > 20 && down > 4) { if ((((lx % 9) + 9) % 9) < 5 && z % 12 > 3) { rp = RI.dark; st = -1; } } }
    else { const b = BK.get(i); rp = RI.conc; st += V[i];
      if (wall) { st += 0.1; if (b) { const side = Math.abs(b.v) / b.b > Math.abs(b.u) / b.a, c = Math.floor((side ? b.u : b.v) + 200), up = z + Math.floor(b.id * 6); if (b.H > 24 ? c % 6 < 4 && up % 9 > 2 && up % 9 < 8 && down > 3 : c % 9 < 3 && up % 9 > 2 && up % 9 < 7 && down > 3) { rp = RI.dark; st = hash(c / 6 | 0, up / 9 | 0, 83) < 0.25 ? 1.5 : 0.7; } if (up % 9 === 1 && b.H > 24) st -= 0.7; } if (z < 3) st -= 0.5; }
      else { const dr = nz(lx, ly, 22, 70) * 0.7 + nz(lx, ly, 7, 71) * 0.3 + (z < 16 ? 0.16 : 0); if (dr > 0.56) { rp = RI.sand; st = -0.4; } else st -= 0.5; } }
    put(rp, Math.round(0.3 + L * 3.75 + st), lit && nl > 0.05 ? 1 : 0);
  }
  // 야자: 얇은 줄기 위에 늘어진 잎 일곱 장. 앞쪽 벼랑에 가린 곳은 그리지 않음
  palms.sort((a, b) => a[1] - b[1]); for (const [x, y, z, h, sd] of palms) { for (let k = 2; k < 14; k++) { const u = Math.round(x + dirx * -1 * (h + k * 0.2 - 6) / rise * 0.9 + (hash(k, x, 91) - 0.5) * 11), v = Math.round(y - diry * (h - 6) / rise * 0.9 + (hash(k, y, 92) - 0.5) * 9); for (let e = 0; e < 7; e++) { const o = (rowOf(v + Y0, 0)) * N + u + X0 + e - 3; if (o > 0 && out[o * 4 + 3] && out[o * 4] >> 3 === RSAND && Math.abs(sY[o] - Y0 - v) < 3) out[o * 4] |= 4; } } }
  for (const [x, y, z, h, sd] of palms) { const r = rowOf(y + Y0, z), X = x + X0; const dot = (u, v, k, rp, zz) => { const o = v * N + u; if (u < 0 || v < 0 || u >= N || v >= R0 || sY[o] > y + Y0 + 4) return; out[o * 4] = rp * 8 + cl(Math.round(k), 0, 7); out[o * 4 + 1] = cl(zz + 40, 0, 255); out[o * 4 + 2] = 1; out[o * 4 + 3] = 255; };
    const lean = (sd - 0.5) * 6; for (let k = 0; k < h; k++) { const u = X + Math.round(lean * (k / h) ** 2); dot(u, r - k, 4, RI.steel, z + k); dot(u + 1, r - k, 2, RI.steel, z + k); } const cx = X + Math.round(lean), cy = r - h, n = 8;
    for (let f = 0; f < n; f++) { const a = f / n * 6.283 + sd * 5, L = 6.5 + 2.5 * hash(f, x, 93); for (let t = 0; t <= L; t += 0.5) { const u = cx + Math.cos(a) * t, v = cy + Math.sin(a) * t * 0.62 + (t * t) / L * 0.42 - 1.5, s = 3.6 - Math.cos(a) * 1.4 - Math.sin(a) * 0.6 - t / L * 0.9 + (f & 1) * 0.5; dot(Math.round(u), Math.round(v), s, RI.leaf, z + h - 2); dot(Math.round(u), Math.round(v) + 1, s - 1.6, RI.leaf, z + h - 3); } } dot(cx, cy - 1, 6, RI.leaf, z + h); }
  let r0 = R0, r1 = 0, x0 = N, x1 = 0; for (let r = 0; r < R0; r++) for (let x = 0; x < N; x++) if (out[(r * N + x) * 4 + 3]) { r0 = Math.min(r0, r); r1 = Math.max(r1, r); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const w = x1 - x0 + 1, h = r1 - r0 + 1, px = Buffer.alloc(w * h * 4); for (let r = 0; r < h; r++) out.copy(px, r * w * 4, ((r + r0) * N + x0) * 4, ((r + r0) * N + x0 + w) * 4);
  return { id: p.id, w, h, ox: x0 - X0, oy: r0 - RT - Math.floor(Y0 * SQ), px };
}
// 큰 지형은 256 x 240 칸으로 나누고 빈 칸은 버림 (png.mjs 의 tile)
const only = process.env.ONLY ? process.env.ONLY.split(',') : DUNE.NAMES, meta = {}; let bytes = 0; const pal = RN.flatMap((k) => RAMPS[k]).map((c) => parseInt(c.slice(1), 16));
fs.mkdirSync(path.join(OUT, 'dune'), { recursive: true });
for (const k of only) { const b = bake(DUNE.P[k]); let { px, w, h } = b;
  if (VIEW) { const v = Buffer.alloc(w * h * 3), SV = RAMPS.sand.map((c) => parseInt(c.slice(1), 16)); for (let i = 0; i < w * h; i++) { const r = px[i * 4] >> 3, s = px[i * 4] & 7, c = !px[i * 4 + 3] ? SV[5] : r === RSAND ? SV[s & 4 ? 2 : 5 - ((s & 3) >> 1)] : r === RWATER ? 0x3f9f98 : r === RTAR ? 0x17121f : pal[r * 8 + s]; v[i * 3] = c >> 16; v[i * 3 + 1] = (c >> 8) & 255; v[i * 3 + 2] = c & 255; } fs.writeFileSync(path.join(VIEW, k + '_b.ppm'), Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), v])); }
  let cells = null; if (w > 700) ({ px, w, h, cells } = tile(px, w, h, k === 'canyon' ? 6 : 8));   // 협곡만 여섯 칸씩: 석림의 땅 그림 옆 빈자리에 맞춤
  const d = png(px, w, h); bytes += d.length; fs.writeFileSync(path.join(OUT, 'dune', b.id + '.png'), d); meta[b.id] = cells ? [w, h, b.ox, b.oy, CW, CH, cells] : [w, h, b.ox, b.oy, w, h]; }
{ const f = path.join(OUT, 'dune', 'dune.json'), old = process.env.ONLY && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).isles : {}, all = { ...old, ...meta }; fs.writeFileSync(f, JSON.stringify({ ramps: RN, pal, isles: Object.fromEntries(DUNE.NAMES.filter((k) => all[k]).map((k) => [k, all[k]])) })); }
console.log(only.join(' '), (bytes / 1024).toFixed(0) + ' KB', ((Date.now() - T0) / 1000).toFixed(1) + '초', Object.values(meta).map((m) => m[0] + 'x' + m[1]).join(' '));
