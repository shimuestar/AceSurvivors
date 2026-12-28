// 석림의 뜬 섬 그림: node sk/art/karst-isles.mjs  → karst-isles.png (큰 섬 3장), karst-floats.png (작은 뜬 바위 3장)
// 입체로 빚어 karst-models 의 칠하기로 빛을 셈한 뒤, 구워 둔 땅과 같은 정보 그림(R 색 번호, G 높이+160, B 표시)으로 눌러 담음
//   → 바닥 셰이더가 땅과 똑같이 색을 입히므로 기체 그림자가 섬 위에 지고, 엔진에서는 늘 기체 아래에 놓임
// 큰 섬: 뜯겨 올라간 땅 + 적의 기기 (가운데 심장부, 가장자리를 움켜쥔 집게, 빈 포대 자리, 밑면의 부양 엔진). 나중에 이 섬을 치는 임무가 들어올 자리
import fs from 'node:fs';
import { png, hash3 } from './vox.mjs';
import { Mass, MAT, KB } from './karst-models.mjs';
import { rim, LIFT } from './karst-isle-shape.mjs';

const { ROCK, SLAB, PINE, MAPLE, OBS, PAVE, HULL, VIOL, BLIGHT } = MAT, h = hash3, TAU = Math.PI * 2;
// 모형 v (가상의 땅 높이 0 이 단면 z0) → w×hh 그림. 화면 줄 = floor(y*0.75) - z
function press(v, z0, w, hh, row0, seed) {
  const code = v.paint(seed, false, true), W = v.w, px = Buffer.alloc(w * hh * 4), ox = (w - W) >> 1, c = (v.h - 1) / 2;
  for (let y = 0; y < v.h; y++) { const r0 = row0 + Math.floor((y - c) * 0.75);
    for (let z = 0; z < v.d; z++) for (let x = 0; x < W; x++) { const q = code[v.ix(x, y, z)]; if (!q) continue; const r = r0 - (z - z0), X = x + ox; if (r < 0 || r >= hh || X < 0 || X >= w) continue; const p = (r * w + X) * 4; px[p] = (q - 1) & 255; px[p + 1] = Math.max(0, Math.min(255, z - z0 + 160)); px[p + 2] = (q - 1) >> 8; px[p + 3] = 255; } }
  // 움직이는 것의 그림자(B = 1 인 자리에만 짐)는 큰 섬의 윗면에만: 매달린 옆면·작은 뜬 바위에 지면 기체가 다가올 때 아래쪽에 얼룩이 갑자기 생긴 것처럼 보임
  const VION = KB.ramps.indexOf('viol'); for (let p = 0; p < px.length; p += 4) if (px[p + 2] === 1 && px[p] >> 3 !== VION && (hh < 200 || px[p + 1] < 160 - 20)) px[p + 2] = 0;
  // 윤곽: 섬이 뒤의 땅에서 떨어져 보이게 가장자리 한 점을 가장 어둡게
  const edge = []; for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= w || Y >= hh || !px[(Y * w + X) * 4 + 3]) { edge.push((y * w + x) * 4); break; } }
  for (const p of edge) { px[p] = OBSN; px[p + 2] = 0; }
  return px;
}
const OBSN = KB.ramps.indexOf('obs') * 8 + 1;
const sheet = (list, w, hh) => { const o = Buffer.alloc(w * list.length * hh * 4); list.forEach((b, n) => { for (let y = 0; y < hh; y++) b.copy(o, (y * w * list.length + n * w) * 4, y * w * 4, (y + 1) * w * 4); }); return png({ data: o, width: w * list.length, height: hh }); };

// ---- 땅덩어리: 윗면은 갈라진 너럭바위, 밑은 굵기가 다른 바위기둥이 길이를 달리해 매달림
function land(v, c, z0, R, D, k, cs, rimFn) {
  const cell = (x, y) => { const gx = Math.floor(x / cs), gy = Math.floor(y / cs); let b = 1e9, b2 = 1e9, o = null; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = gx + i, e = gy + j, px = (a + 0.15 + 0.7 * h(a, e, 11 + k)) * cs, py = (e + 0.15 + 0.7 * h(a, e, 12 + k)) * cs, d = Math.hypot(px - x, py - y); if (d < b) { b2 = b; b = d; o = [a, e, px, py]; } else if (d < b2) b2 = d; } return [o, b2 - b]; };
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    const dx = x - c, dy = y - c, q = Math.hypot(dx, dy) / rimFn(Math.atan2(dy, dx)); if (q >= 1) continue;
    const [o, seam] = cell(x, y), q2 = Math.min(1, Math.hypot(o[2] - c, o[3] - c) / rimFn(Math.atan2(o[3] - c, o[2] - c))), u = h(o[0], o[1], 13 + k);
    const zb = Math.round(z0 - Math.max(q > 0.93 ? 5 : 9, D * (1 - q2 ** 1.9) * (0.62 + 0.5 * u) + 6) + (seam < 1.2 ? 4 : 0));
    const j1 = x * 0.88 + y * 0.47, j2 = y * 0.88 - x * 0.47, ka = Math.floor(j1 / 37 + h(1, k, 14)), kb = Math.floor(j2 / 26 + h(ka, k, 15)), e = h(ka, kb, 16 + k), f1 = (j1 / 37 + h(1, k, 14) - ka) * 37, f2 = (j2 / 26 + h(ka, k, 15) - kb) * 26;
    let zt = z0 + (e < 0.25 ? -1 : e > 0.78 ? 1 : 0) - (f1 < 1.2 || f2 < 1.2 ? 2 : 0); if (q > 0.9 && u < 0.4) zt -= 3 + Math.round(u * 12);
    for (let z = zb; z <= zt; z++) v.put(x, y, z, z === zt ? SLAB : ROCK, (u < 0.25 ? -0.45 : u > 0.75 ? 0.4 : 0) - 0.5 * Math.min(1, (z0 - z) / D));
  }
}
const inHex = (dx, dy, r) => { const a = Math.abs(dx), b = Math.abs(dy); return b <= r * 0.866 && a * 0.866 + b * 0.5 <= r * 0.866; };
const hexPad = (v, x, y, r, z0, z1, m = HULL, t = 0) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (inHex(i, j, r)) for (let z = z0; z <= z1; z++) v.put(Math.round(x) + i, Math.round(y) + j, z, m, t); };
const disc = (v, x, y, r, z0, z1, m, t = 0, r0 = -1) => { const Q = Math.ceil(r); for (let j = -Q; j <= Q; j++) for (let i = -Q; i <= Q; i++) { const d = Math.hypot(i, j); if (d <= r && d > r0) for (let z = z0; z <= z1; z++) v.put(Math.round(x) + i, Math.round(y) + j, z, m, t); } };
// 빈 포대 자리: 육각 받침, 둘레에 빛줄, 가운데는 꽂을 구멍. 모서리에 볼트
function pad(v, x, y, z0) { hexPad(v, x, y, 13, z0 - 4, z0 + 2, HULL, -0.8); hexPad(v, x, y, 11, z0 + 3, z0 + 3, VIOL, -1); hexPad(v, x, y, 9, z0 + 3, z0 + 4, HULL, 0.4); disc(v, x, y, 3.4, z0 + 4, z0 + 4, OBS, -1.5); for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; disc(v, x + Math.cos(a) * 12, y + Math.sin(a) * 12, 1.3, z0 + 2, z0 + 5, HULL, 1.4); } }
// 바닥에 붙은 관: 가운데로 빛줄이 지나고 마디마다 죔쇠
function pipe(v, x0, y0, x1, y1, z0, w = 2.6) { const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L; for (let s = 0; s <= L; s += 0.5) for (let t = -w - 1; t <= w + 1; t += 0.5) { const x = Math.round(x0 + ux * s - uy * t), y = Math.round(y0 + uy * s + ux * t), a = Math.abs(t), band = s % 15 < 3.4; if (!v.get(x, y, z0 - 5)) continue; if (a > w && !band) continue; const top = z0 + (band ? 4 : a < w * 0.55 ? 2 : 1); for (let z = z0 - 1; z <= top; z++) v.put(x, y, z, HULL, band ? 0.9 : -0.3); if (!band && a < 0.8) v.put(x, y, top + 1, VIOL, 0); } }
// 가장자리를 움켜쥔 집게: 윗면에서 밖으로 나가 벼랑을 타고 내려가 안으로 굽음
function clamp(v, c, a, R, z0, len) { const ca = Math.cos(a), sa = Math.sin(a), hw = 5; for (let t = -hw; t <= hw; t += 0.5) for (let s = -20; s <= 6; s += 0.5) { const x = Math.round(c + ca * (R + s) - sa * t), y = Math.round(c + sa * (R + s) + ca * t), e = Math.abs(t) > hw - 1.6; const top = z0 + (s < -14 ? 3 : 6) - (e ? 2 : 0), low = s > 0 ? z0 - len + Math.round(Math.abs(t) * 1.6) : z0 - 1; for (let z = low; z <= top; z++) v.put(x, y, z, HULL, e ? -0.9 : (z - low) % 9 === 0 ? -1.4 : 0.5); if (Math.abs(t) < 1.3 && s > -12 && s < 3) v.put(x, y, top + 1, VIOL, 0); if (Math.abs(t) < 1.6 && s > 5) for (let z = low + 6; z < z0 - 3; z++) v.put(x, y, z, VIOL, 0); } }
// 밑면의 부양 엔진: 매달린 통, 아래로 갈수록 넓어지고 입이 빛남
function thruster(v, x, y, r, zt, len) { for (let k = 0; k < len; k++) { const rr = r * (k < 3 ? 0.62 : k > len - 8 ? 1.12 : 0.84); disc(v, x, y, rr, zt - k, zt - k, k > len - 4 ? VIOL : HULL, k % 6 === 0 ? -1.4 : k > len - 8 ? 0.7 : 0); } }

// 부드러운 노이즈 (0..1)
const vn = (x, y, cs, sd) => { const X = x / cs, Y = y / cs, i = Math.floor(X), j = Math.floor(Y), u = X - i, w = Y - j, a = u * u * (3 - 2 * u), b = w * w * (3 - 2 * w), m = (p, q, t) => p + (q - p) * t; return m(m(h(i, j, sd), h(i + 1, j, sd), a), m(h(i, j + 1, sd), h(i + 1, j + 1, sd), a), b); };

// ---- 큰 섬. 뜯길 때 갈라진 판이 저마다 솟고 꺼져 턱과 골이 짐. 오염은 심장부와 관을 따라 번져 검은 육각기둥이 되고, 골에는 자홍빛 진액이 고임
// mode: 없음 = 떠 있는 섬 / 'wreck' = 땅에 떨어져 부서진 섬 / 'seat' = 제 구덩이로 돌아가 오염이 걷힌 땅.  LIVE: 떨어뜨릴 수 있는 섬 (CFG.isle.live 와 같게). 관 끝마다 부양기 받침이 있음
const LIVE = [0, 1, 2], BW = 288, BH = 320, ROW = 160, build = (k, mode) => {
  const seat = mode === 'seat', wreck = mode === 'wreck';
  const w = 277, c = 138, z0 = 122, R = seat ? 130 : 122, D = 78, v = new Mass(w, w, 190), rf = (a) => rim(k, a, R), used = [], P = [], rot = [0.35, 0.9, 0.1][k], arms = 6;
  const armA = Array.from({ length: arms }, (_, i) => rot + (i * TAU) / arms), qAt = (x, y) => Math.hypot(x - c, y - c) / rf(Math.atan2(y - c, x - c));
  const armD = (x, y) => { let b = 1e9; for (const a of armA) { const ca = Math.cos(a), sa = Math.sin(a), s = (x - c) * ca + (y - c) * sa; if (s > 0) b = Math.min(b, Math.abs((y - c) * ca - (x - c) * sa)); } return b; };
  // 오염도 0..1: 가운데와 관 둘레가 짙고, 바깥은 얼룩덜룩하게 남음
  const taint = (x, y) => seat ? -1 : (wreck ? -0.12 : 0) + 0.92 - 0.62 * qAt(x, y) + (vn(x, y, 46, 201 + k) - 0.5) * 1.05 + (vn(x, y, 15, 202 + k) - 0.5) * 0.1 + Math.max(0, 0.12 - armD(x, y) * 0.012);
  // 판: 30px 안팎의 덩어리마다 높이가 다름 (크게 묶어야 어지럽지 않음) (-17 .. +19). 갈라진 자리는 깊은 틈
  const CS = 45, plate = (x, y) => { const gx = Math.floor(x / CS), gy = Math.floor(y / CS); let b = 1e9, b2 = 1e9, o = null; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = gx + i, e = gy + j, px = (a + 0.1 + 0.8 * h(a, e, 211 + k)) * CS, py = (e + 0.1 + 0.8 * h(a, e, 212 + k)) * CS, wob = (vn(x, y, 9, 213) - 0.5) * 7, d = Math.hypot(px - x, py - y) + wob * (h(a, e, 214) - 0.5); if (d < b) { b2 = b; b = d; o = [a, e, px, py]; } else if (d < b2) b2 = d; }
    const u = h(o[0], o[1], 215 + k), q = qAt(o[2], o[3]); let z = u < 0.17 ? -15 : u < 0.36 ? -7 : u < 0.56 ? 0 : u < 0.76 ? 7 : u < 0.91 ? 13 : 19; z *= seat ? 0.22 : wreck ? 0.8 : 1; if (q > 0.82) z = Math.min(z, 7) - 3;
    z += ((x - o[2]) * (h(o[0], o[1], 216) - 0.5) + (y - o[3]) * (h(o[0], o[1], 217) - 0.5)) * (seat ? 0.05 : wreck ? 0.32 : 0.24); return [z, b2 - b, u]; };
  // 평평해야 하는 자리: 심장부, 포대 자리, 절 마당
  const flats = [mode ? [c, c, seat ? 30 : 1, 4] : [c, c, 37, 9]]; const pads = mode ? 0 : [4, 3, 4][k];
  for (let i = 0; i < pads; i++) { const a = rot + TAU / arms / 2 + Math.round((i * arms) / pads) * (TAU / arms), x = c + Math.cos(a) * 78, y = c + Math.sin(a) * 78; flats.push([x, y, 16, Math.round(Math.max(-3, Math.min(14, plate(x, y)[0])))]); P.push([Math.round(x - c), Math.round(y - c)]); }
  const ya = [3.6, 5.6, 3.9][k], YX = Math.round(c + Math.cos(ya) * 100), YY = Math.round(c + Math.sin(ya) * 100); flats.push([YX, YY, 21, 5]);
  const lifts = LIVE.includes(k) && !mode ? armA.map((a) => [c + Math.cos(a) * 98, c + Math.sin(a) * 98]) : []; for (const q of lifts) flats.push([q[0], q[1], 17, 9]);
  const flatOf = (x, y, m = 0) => flats.find((f) => Math.hypot(x - f[0], y - f[1]) < f[2] + m);
  const surf = (x, y) => { const f = flatOf(x, y); if (f) return [f[3], 9, 0.5]; const p = plate(x, y), g = flatOf(x, y, 7); if (g) p[0] = (p[0] + g[3]) / 2; return p; };
  // 땅덩어리
  { const cs = 15, cell = (x, y) => { const gx = Math.floor(x / cs), gy = Math.floor(y / cs); let b = 1e9, b2 = 1e9, o = null; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = gx + i, e = gy + j, px = (a + 0.15 + 0.7 * h(a, e, 11 + k)) * cs, py = (e + 0.15 + 0.7 * h(a, e, 12 + k)) * cs, d = Math.hypot(px - x, py - y); if (d < b) { b2 = b; b = d; o = [a, e, px, py]; } else if (d < b2) b2 = d; } return [o, b2 - b]; };
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const q = qAt(x, y); if (q >= 1) continue; const [o, seam] = cell(x, y), q2 = Math.min(1, qAt(o[2], o[3])), u = h(o[0], o[1], 13 + k), [pz, ps] = surf(x, y), t = taint(x, y) + (h(x >> 1, y >> 1, 218) - 0.5) * 0.05;
      let zb = Math.round(z0 - Math.max(q > 0.93 ? 14 : 22, D * (1 - q2 ** 1.9) * (0.62 + 0.5 * u) + 12) + (seam < 1.2 ? 4 : 0));
      let zt = z0 + Math.round(pz); if (ps < 1.6) zt -= 5; else if (seam < 1.1) zt -= 1; if (q > 0.91 && u < 0.45) zt -= 4 + Math.round(u * 16);
      zb = Math.min(zb, zt - 8); const pool = pz < -11 && ps > 4 && t > 0.36, bl = t > 0.44;
      for (let z = zb; z <= zt; z++) v.put(x, y, z, z > zt - (bl ? 7 : 0) && bl ? BLIGHT : z === zt ? SLAB : ROCK, (u < 0.25 ? -0.45 : u > 0.75 ? 0.4 : 0) - 0.5 * Math.min(1, Math.max(0, (z0 - z) / D)));
      if (pool) { v.put(x, y, zt, VIOL, ps < 5.5 ? -1.2 : -2.6 + (vn(x, y, 12, 219) > 0.6 ? 0.9 : 0)); } } }
  // 오염이 굳은 육각기둥 밭
  { const s = 13, sy = s * 0.866; for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { if (qAt(x, y) >= 0.985 || flatOf(x, y, 1)) continue; const b0 = Math.floor(y / sy); let d0 = 1e9, d1 = 1e9, o = null, X = 0, Y = 0; for (let b = b0 - 1; b <= b0 + 1; b++) { const a0 = Math.floor(x / s - (b & 1) * 0.5); for (let a = a0 - 1; a <= a0 + 1; a++) { const px = (a + (b & 1) * 0.5 + 0.5) * s, py = (b + 0.5) * sy, d = Math.hypot(px - x, py - y); if (d < d0) { d1 = d0; d0 = d; o = [a, b]; X = px; Y = py; } else if (d < d1) d1 = d; } }
      const t = taint(X, Y), u = h(o[0], o[1], 221 + k); if (t < 0.6 + 0.04 * u || qAt(X, Y) > 0.99 || flatOf(X, Y, 3)) continue; const pz = surf(X, Y)[0]; if (pz < -11) continue;
      const near = Math.min(1, (t - 0.56) / 0.3), z = z0 + Math.round(pz + 3 + 6 * u * near + (h(o[0], o[1], 222) < 0.1 * near ? 10 : 0)), sm = d1 - d0 < 1.6, hot = sm && h(o[0] + o[1] * 3, k, 223) < 0.2, top = z - (sm ? (hot ? 3 : 1) : 0); if (v.top(x, y) < 0) continue;
      for (let q = Math.min(v.top(x, y), top) - 1; q < 190; q++) if (q <= top) v.put(x, y, q, hot && q > top - 6 ? VIOL : OBS, hot ? -1.7 : (u - 0.5) * 0.9); else v.del(x, y, q); } }
  // 뜯길 때 딸려 온 절 마당: 섬 끝에서 반이 잘리고 기둥만 남음
  for (let j = -19; j <= 19; j++) for (let i = -19; i <= 19; i++) { const x = YX + i, y = YY + j, t = v.top(x, y); if (t < z0 - 2 || qAt(x, y) > 0.97 || h(x >> 2, y >> 2, 41 + k) < 0.16) continue; v.put(x, y, z0 + 6, PAVE, i % 6 === 0 || j % 6 === 0 ? -2 : -0.5); } used.push([YX, YY, 24]);
  for (const [i, j, n] of [[-12, -12, 9], [0, -12, 5], [12, -12, 7], [-12, 4, 4], [12, 6, 3]]) if (v.top(YX + i, YY + j) >= z0 + 4) disc(v, YX + i, YY + j, 1.8, z0 + 6, z0 + 6 + n, PAVE, 0.4);
  // 심장부에서 뻗은 자홍빛 핏줄: 땅의 높낮이를 그대로 타고 번짐
  if (!seat) for (let i = 0; i < 6; i++) { let a = rot + 0.5 + (i * TAU) / 6 + (h(i, k, 51) - 0.5) * 0.4, x = c + Math.cos(a) * 34, y = c + Math.sin(a) * 34; const L = 40 + 40 * h(i, k, 53); for (let s = 0; s < L; s++) { a += (h(s >> 2, i, 52 + k) - 0.5) * 0.62; x += Math.cos(a); y += Math.sin(a); if (flatOf(x, y)) continue; for (const [i2, j2] of s < L * 0.55 ? [[0, 0], [1, 0], [0, 1]] : [[0, 0]]) { const X = Math.round(x) + i2, Y = Math.round(y) + j2, t = v.top(X, Y); if (t > 0 && qAt(X, Y) < 0.97) v.put(X, Y, t, VIOL, s < L * 0.4 ? -1.4 : -2.4); } } }
  // 관과 집게: 관은 땅을 따라 오르내리고, 골은 받침을 세워 건넘
  if (!seat) armA.forEach((a, i) => { const ca = Math.cos(a), sa = Math.sin(a), e = rf(a), n = Math.round(e - 14 - 26), tz = []; for (let s = 0; s <= n; s++) { const x = Math.round(c + ca * (26 + s)), y = Math.round(c + sa * (26 + s)); let m = 0; for (const d of [-2, 0, 2]) m = Math.max(m, v.top(Math.round(x - sa * d), Math.round(y + ca * d))); tz.push(m); }
    const mx = tz.map((_, s) => Math.max(...tz.slice(Math.max(0, s - 5), s + 6))), zs = mx.map((_, s) => { const q = mx.slice(Math.max(0, s - 4), s + 5); return Math.round(q.reduce((p, b) => p + b, 0) / q.length) + 1; });
    for (let s = 0; s <= n; s += 0.5) for (let t = -3.6; t <= 3.6; t += 0.5) { const x = Math.round(c + ca * (26 + s) - sa * t), y = Math.round(c + sa * (26 + s) + ca * t), b = Math.abs(t), band = s % 15 < 3.4, z = zs[Math.floor(s)]; if (b > 2.6 && !band) continue; const top = z + (band ? 4 : b < 1.5 ? 2 : 1), g0 = v.top(x, y), lo = band && g0 > 0 ? g0 : z - 2; for (let q = lo; q <= top; q++) v.put(x, y, q, HULL, band ? 0.9 : -0.3); if (!band && b < 0.8) v.put(x, y, top + 1, VIOL, 0); }
    clamp(v, c, a, e - 1, zs[n], 30 + Math.round(10 * h(i, k, 61)) + Math.max(0, zs[n] - z0)); { const s = 40, x = c + ca * (26 + s), y = c + sa * (26 + s), z = zs[s]; disc(v, x, y, 7, z - 6, z + 5, HULL, 0.2); disc(v, x, y, 5, z + 6, z + 8, HULL, 0.6); disc(v, x, y, 2.6, z + 9, z + 10, VIOL); }
    for (const d of [50, 66, 84, e - 6]) used.push([c + ca * d, c + sa * d, 12]); });
  for (const f of flats.slice(1, 1 + pads)) { pad(v, f[0], f[1], z0 + f[3]); used.push([f[0], f[1], 19]); }
  // 부양기 받침: 관이 닿는 둥근 자리. 부양기 모형(klift)은 게임에서 따로 얹음
  for (const [x, y] of lifts) { for (let j = -17; j <= 17; j++) for (let i = -17; i <= 17; i++) if (Math.hypot(i, j) < 16.5) for (let z = z0 + 10; z < 190; z++) v.del(Math.round(x) + i, Math.round(y) + j, z); disc(v, x, y, 16.5, z0 + 2, z0 + 9, HULL, -0.5); disc(v, x, y, 14, z0 + 10, z0 + 10, HULL, 0.3, 11.5); disc(v, x, y, 10.5, z0 + 9, z0 + 9, OBS, -1.4); used.push([x, y, 20]); }
  // 심장부
  if (!mode) {
  const zc = z0 + 9; hexPad(v, c, c, 34, zc - 12, zc + 3, HULL, -0.7); hexPad(v, c, c, 31, zc + 4, zc + 4, HULL, 0.3); used.push([c, c, 42]);
  for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6, x = c + Math.cos(a) * 28, y = c + Math.sin(a) * 28; disc(v, x, y, 2.6, zc + 4, zc + 8, HULL, 0.8); disc(v, x, y, 1.4, zc + 9, zc + 9, VIOL); }
  if (k === 0) {   // 반응로: 네 집게발이 자홍빛 결정을 감싸 쥠
    hexPad(v, c, c, 21, zc + 5, zc + 9, HULL, 0); disc(v, c, c, 14, zc + 10, zc + 10, VIOL, -0.8); disc(v, c, c, 11, zc + 10, zc + 11, HULL, -1);
    for (let q = 0; q <= 26; q++) { const r = q < 9 ? 3 + q * 0.6 : 8.4 * (1 - (q - 9) / 18); for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) if (Math.max(Math.abs(i) * 0.94 + Math.abs(j) * 0.4, Math.abs(j) * 1.02) <= r) v.put(c + i, c + j, zc + 12 + q, VIOL, i < 0 ? 0.8 : -0.6); }
    for (let n = 0; n < 4; n++) { const a = 0.785 + n * 1.571; for (let s = 0; s <= 1; s += 0.02) { const r = 18 - 8 * s * s + 4 * Math.sin(s * 3.1), z = zc + 8 + Math.round(26 * s); disc(v, c + Math.cos(a) * r, c + Math.sin(a) * r, 2.9 - 1.6 * s, z, z + 1, HULL, 0.7); } }
  } else if (k === 1) {   // 송신탑: 높은 가시탑 하나와 낮은 탑 셋
    hexPad(v, c, c, 17, zc + 5, zc + 10, HULL, 0); hexPad(v, c, c, 14, zc + 11, zc + 11, VIOL, -0.8); hexPad(v, c, c, 12, zc + 11, zc + 13, HULL, 0.3);
    for (let q = 0; q < 32; q++) { const r = 7.5 * (1 - q / 34); disc(v, c, c, r, zc + 14 + q, zc + 14 + q, q % 8 === 6 ? VIOL : HULL, q % 8 === 7 ? 1.4 : 0.2); }
    for (let n = 0; n < 3; n++) { const a = 1.57 + (n * TAU) / 3, x = c + Math.cos(a) * 21, y = c + Math.sin(a) * 21; for (let q = 0; q < 16; q++) disc(v, x, y, 4 * (1 - q / 20), zc + 5 + q, zc + 5 + q, q > 12 ? VIOL : HULL, 0.4); }
  } else {   // 격납구: 여섯 장 덮개가 벌어진 깊은 구멍, 바닥에서 빛이 올라옴
    for (let j = -23; j <= 23; j++) for (let i = -23; i <= 23; i++) { if (!inHex(i, j, 23)) continue; const x = c + i, y = c + j, d = inHex(i, j, 13) ? 0 : inHex(i, j, 16) ? 1 : 2, spoke = Math.abs(((Math.atan2(j, i) + TAU) % (TAU / 6)) - TAU / 12) > TAU / 12 - 0.07; if (d === 0) { for (let z = zc - 7; z <= zc + 12; z++) v.del(x, y, z); const r = Math.hypot(i, j); v.put(x, y, zc - 7, r % 5 < 3.2 ? VIOL : HULL, 0.3); } else if (!spoke) for (let z = zc + 5; z <= zc + (d === 1 ? 7 : 12) - Math.round(Math.hypot(i, j) * 0.1); z++) v.put(x, y, z, HULL, 0.5); else v.put(x, y, zc + 5, VIOL, -0.6); }
  }
  } else if (wreck) {   // 부서진 심장부: 깨진 결정과 넘어진 집게가 흩어짐
    for (let n = 0; n < 9; n++) { const a = h(n, k, 261) * TAU, d = 6 + 30 * h(n, k, 262), X = c + Math.cos(a) * d, Y = c + Math.sin(a) * d, L = 8 + 16 * h(n, k, 263), b = h(n, k, 264) * TAU, zt = v.top(Math.round(X), Math.round(Y)); for (let q = 0; q <= L; q++) disc(v, X + Math.cos(b) * q * 0.8, Y + Math.sin(b) * q * 0.8, 3.6 * (1 - q / (L + 2)), zt + Math.round(q * 0.45), zt + Math.round(q * 0.45) + 1, n % 3 === 0 ? VIOL : HULL, n % 3 === 0 ? -2.2 : -0.4); }
    used.push([c, c, 34]);
  } else {   // 되돌아온 땅 한가운데: 돌 깐 마당과 작은 돌기둥
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) { const d = Math.hypot(i, j); if (d > 20 || h((c + i) >> 2, (c + j) >> 2, 43) < 0.12) continue; v.put(c + i, c + j, z0 + 5, PAVE, Math.abs(d - 13) < 0.8 || i % 7 === 0 && d > 13 ? -1.8 : -0.4); } for (let n = 0; n < 6; n++) { const a = n * 1.0472 + 0.5; disc(v, c + Math.cos(a) * 17, c + Math.sin(a) * 17, 1.8, z0 + 5, z0 + 11 + (n % 3) * 2, PAVE, 0.5); } used.push([c, c, 24]);
  }
  const free = (x, y) => used.every((q) => Math.hypot(x - q[0], y - q[1]) > q[2]) && qAt(x, y) < 0.95;
  // 오염 결정 무더기: 비스듬히 자란 자홍 가시
  for (let i = 0, got = 0; i < 400 && got < 6; i++) { const x = c + (h(i, k, 231) - 0.5) * 230, y = c + (h(i, k, 232) - 0.5) * 230; if (!free(x, y) || taint(x, y) < 0.5) continue; got++; used.push([x, y, 26]); for (let n = 0; n < 4; n++) { const a = h(i, n, 233) * TAU, r = n ? 4 : 0, L = (n ? 9 : 17) + 5 * h(i, n, 234), X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r, zt = v.top(Math.round(X), Math.round(Y)); if (zt < 1) continue; for (let q = 0; q <= L; q++) disc(v, X + Math.cos(a) * q * 0.32, Y + Math.sin(a) * q * 0.32, 3.1 * (1 - q / (L + 1)), zt + q, zt + q, q < 4 ? OBS : VIOL, q > L * 0.7 ? 0.2 : -1.6); } }
  // 바위 이빨: 판이 부딪혀 솟은 뾰족한 바위
  for (let i = 0, got = 0; i < 400 && got < 6; i++) { const x = c + (h(i, k, 241) - 0.5) * 240, y = c + (h(i, k, 242) - 0.5) * 240; if (!free(x, y) || surf(x, y)[0] < 5) continue; got++; used.push([x, y, 22]); for (let n = 0; n < 3; n++) { const X = x + (h(i, n, 243) - 0.5) * 11, Y = y + (h(i, n, 244) - 0.5) * 8, zt = v.top(Math.round(X), Math.round(Y)), L = 7 + 12 * h(i, n, 245), r = 2.6 + 1.8 * h(i, n, 246), dk = taint(x, y) > 0.42; if (zt < 1) continue; for (let q = 0; q <= L; q++) disc(v, X + q * 0.12, Y, r * (1 - (q / (L + 2)) ** 1.6), zt + q, zt + q, dk ? BLIGHT : ROCK, 0.4); } }
  // 숲: 오염이 옅은 가장자리에만 살아 있고, 번진 자리는 말라 죽어 줄기만 남음
  for (let i = 0; i < (seat ? 520 : 260); i++) { const a = h(i >> 3, k, 31) * TAU + (h(i, k, 32) - 0.5) * 0.5, d = rf(a) * (seat ? 0.3 + 0.64 * h(i, k, 33) ** 0.7 : 0.62 + 0.31 * h(i, k, 33)), x = c + Math.cos(a) * d, y = c + Math.sin(a) * d, t = taint(x, y), s = h(i, k, 34); if (!free(x, y)) continue; const zt = v.top(Math.round(x), Math.round(y)); if (zt < z0 - 12) continue;
    if (t < 0.36) v.crown(x, y, 3.4 + 2.4 * s, 8 + 6 * s, h(i >> 3, k, 35) < (seat ? 0.09 : 0.2) ? MAPLE : PINE, k * 50 + i);
    else if (t < 0.62 && i % 2) { const L = 7 + Math.round(6 * s); for (let q = 0; q <= L; q++) { v.put(Math.round(x), Math.round(y), zt + q, OBS, 1); if (q < 3) v.put(Math.round(x) + 1, Math.round(y), zt + q, OBS, 0); if (q > 3 && q % 3 === 0) { const g = q % 2 ? 1 : -1; for (let e = 1; e < 4; e++) v.put(Math.round(x) + g * e, Math.round(y), zt + q + (e >> 1), OBS, 1); } } } }
  // 진액: 앞쪽 벼랑을 타고 흘러내림
  for (let i = 0; i < 15; i++) { const x = Math.round(c + (h(i, k, 251) - 0.5) * 220); let y = w - 1; while (y > c && v.top(x, y) < 0) y--; if (y <= c || taint(x, y - 6) < 0.3) continue; const t0 = v.top(x, y - 2), L = 10 + Math.round(34 * h(i, k, 252) ** 2), wd = h(i, k, 253) < 0.55 ? 3 : 2; for (let q = 0; q < L; q++) for (let e = 0; e < wd; e++) { const f = v.front(x + e, t0 - q); if (f > c) v.put(x + e, f + 1, t0 - q, VIOL, q > L - 4 ? -0.6 : -2); } }
  // 밑면의 부양 엔진 (앞쪽에 보이는 것만)
  if (!mode) for (const [a, d, r, len] of [[[0.9, 66, 9, 18], [2.25, 66, 9, 18], [1.57, 58, 12, 20]], [[1.57, 60, 13, 20], [0.6, 76, 8, 16], [2.5, 76, 8, 16]], [[1.05, 62, 10, 18], [2.1, 62, 10, 18], [0.35, 84, 7, 14], [2.8, 84, 7, 14]]][k]) { const x = Math.round(c + Math.cos(a) * d), y = Math.round(c + Math.sin(a) * d); let zb = 0; while (zb < z0 && !v.get(x, y, zb)) zb++; thruster(v, x, y, r, zb + 8, len); }
  console.log('섬', k, '포대 자리', JSON.stringify(P));
  v.dim = [z0 - 8, 62];   // 윗면 아래로 내려갈수록 어두워져 밑동은 그늘에 잠김
  return [v, z0, 7 + k];
};
const cutBelow = (v, z1) => { for (let z = 0; z < z1; z++) for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) v.del(x, y, z); };
const flat = ([v, z0, sd]) => press(v, z0, BW, BH, ROW, sd);
fs.writeFileSync(new URL('./karst-isles.png', import.meta.url), sheet([0, 1, 2].map((k) => flat(build(k))), BW, BH));
// 떨어지는 섬: 14px 내려앉을 때마다 땅에 파묻힌 아래쪽을 잘라 낸 그림 6장, 그다음 부서진 섬, 되돌아온 땅. (섬마다 8장)
export const STEP = 14, FALL = 6;
for (const k of LIVE) fs.writeFileSync(new URL('./karst-isle-fall' + k + '.png', import.meta.url), sheet((() => {
  const out = []; for (let j = 0; j < FALL; j++) { const b = build(k); cutBelow(b[0], b[1] - LIFT + STEP * (j + 0.5)); out.push(flat(b)); }
  for (const m of ['wreck', 'seat']) { const b = build(k, m); cutBelow(b[0], b[1] - (m === 'seat' ? 5 : 12)); out.push(flat(b)); }
  return out; })(), BW, BH));
// 땅에 지는 그림자 (떨어질 자리): 섬의 윤곽 그대로. 가장자리 몇 점은 옅게 풀림
{ const w = 276, hh = 208, d = Buffer.alloc(w * LIVE.length * hh * 4); LIVE.forEach((k, n) => { for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const X = x + 0.5 - w / 2, Y = (y + 0.5 - hh / 2) / 0.75, q = Math.hypot(X, Y) - rim(k, Math.atan2(Y, X), 122); if (q > 3) continue; const p = (y * w * LIVE.length + n * w + x) * 4, e = q > 0 ? 0.35 : q > -2 ? 0.8 : 0.62; d[p] = 5; d[p + 1] = 10; d[p + 2] = 24; d[p + 3] = Math.round(255 * e); } });
  fs.writeFileSync(new URL('./karst-isle-shade.png', import.meta.url), png({ data: d, width: w * LIVE.length, height: hh }));
  // 그림자의 테두리만: 둥지가 떨어질 자리에 들었을 때 빛남
  const o = Buffer.alloc(d.length); for (let p = 0; p < d.length; p += 4) { const a = d[p + 3]; if (!a) continue; const y = Math.floor(p / 4 / (w * LIVE.length)), x = (p / 4) % (w * LIVE.length), out = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => !d[((y + j) * w * LIVE.length + x + i) * 4 + 3]); o[p] = o[p + 1] = o[p + 2] = 255; o[p + 3] = out ? 255 : a === Math.round(255 * 0.35) ? 120 : 0; }
  fs.writeFileSync(new URL('./karst-isle-edge.png', import.meta.url), png({ data: o, width: w * LIVE.length, height: hh })); }

// ---- 작은 뜬 바위: 위는 솔숲, 아래는 바위기둥이 매달림
const small = [[10, 20], [15, 30], [21, 42]].map(([R, D], n) => { const k = 11 + n * 5, w = R * 2 + 11, c = (w - 1) / 2, z0 = D + 12, v = new Mass(w, w, z0 + 20), rf = (a) => rim(k, a, R); land(v, c, z0, R, D, k, 6, rf);
  for (let i = 0; i < R * 1.5; i++) { const a = h(i, k, 71) * TAU, d = R * 0.78 * h(i, k, 72) ** 0.5; v.crown(c + Math.cos(a) * d, c + Math.sin(a) * d, 2.6 + 1.8 * h(i, k, 73), 6 + 5 * h(i, k, 74), h(i, k, 75) < 0.1 ? MAPLE : PINE, k * 9 + i); }
  // 부딪히는 것으로 보이지 않게 전용 색으로 누름: 바위 → 안개 낀 돌, 나무 → 바랜 초록. 가장자리(obs)도 검은 테두리 대신 돌의 그늘색
  const px = press(v, z0, 56, 96, 36, k), N = (n) => KB.ramps.indexOf(n), to = { rock0: 'fstone', rock1: 'fstone', rock2: 'fstone', slab: 'fstone', pine0: 'fleaf', pine1: 'fleaf', pine2: 'fleaf', maple: 'fleaf', gink: 'fleaf', obs: 'fstone' };
  for (let p = 0; p < px.length; p += 4) { const t = to[KB.ramps[px[p] >> 3]]; if (px[p + 3] && t) px[p] = N(t) * 8 + (px[p] & 7); }
  return px; });
fs.writeFileSync(new URL('./karst-floats.png', import.meta.url), sheet(small, 56, 96));
