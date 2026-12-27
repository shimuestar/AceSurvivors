// 석림의 뜬 섬 그림: node sk/art/karst-isles.mjs  → karst-isles.png (큰 섬 3장), karst-floats.png (작은 뜬 바위 3장)
// 입체로 빚어 karst-models 의 칠하기로 빛을 셈한 뒤, 구워 둔 땅과 같은 정보 그림(R 색 번호, G 높이+160, B 표시)으로 눌러 담음
//   → 바닥 셰이더가 땅과 똑같이 색을 입히므로 기체 그림자가 섬 위에 지고, 엔진에서는 늘 기체 아래에 놓임
// 큰 섬: 뜯겨 올라간 땅 + 적의 기기 (가운데 심장부, 가장자리를 움켜쥔 집게, 빈 포대 자리, 밑면의 부양 엔진). 나중에 이 섬을 치는 임무가 들어올 자리
import fs from 'node:fs';
import { png, hash3 } from './vox.mjs';
import { Mass, MAT, KB } from './karst-models.mjs';
import { rim } from './karst-isle-shape.mjs';

const { ROCK, SLAB, PINE, MAPLE, OBS, PAVE, HULL, VIOL } = MAT, h = hash3, TAU = Math.PI * 2;
// 모형 v (가상의 땅 높이 0 이 단면 z0) → w×hh 그림. 화면 줄 = floor(y*0.75) - z
function press(v, z0, w, hh, row0, seed) {
  const code = v.paint(seed, false, true), W = v.w, px = Buffer.alloc(w * hh * 4), ox = (w - W) >> 1, c = (v.h - 1) / 2;
  for (let y = 0; y < v.h; y++) { const r0 = row0 + Math.floor((y - c) * 0.75);
    for (let z = 0; z < v.d; z++) for (let x = 0; x < W; x++) { const q = code[v.ix(x, y, z)]; if (!q) continue; const r = r0 - (z - z0), X = x + ox; if (r < 0 || r >= hh || X < 0 || X >= w) continue; const p = (r * w + X) * 4; px[p] = (q - 1) & 255; px[p + 1] = Math.max(0, Math.min(255, z - z0 + 160)); px[p + 2] = (q - 1) >> 8; px[p + 3] = 255; } }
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
const grove = (v, c, z0, R, k, n, rimFn, ok) => { for (let i = 0; i < n; i++) { const a = h(i >> 3, k, 31) * TAU + (h(i, k, 32) - 0.5) * 0.5, d = rimFn(a) * (0.7 + 0.24 * h(i, k, 33)), x = c + Math.cos(a) * d, y = c + Math.sin(a) * d; if (!ok(x, y)) continue; const s = h(i, k, 34); v.crown(x, y, 3.6 + 2.6 * s, 8 + 6 * s, h(i >> 3, k, 35) < 0.24 ? MAPLE : PINE, k * 50 + i); } };

const BW = 288, BH = 308, ROW = 150, big = [0, 1, 2].map((k) => {
  const w = 277, c = 138, z0 = 116, R = 122, v = new Mass(w, w, 170), rf = (a) => rim(k, a, R), used = [];
  land(v, c, z0, R, 76, k, 15, rf);
  const rot = [0.35, 0.9, 0.1][k], P = [];
  // 뜯길 때 함께 딸려 온 절 마당: 섬 끝에서 반이 잘려 나감
  { const a = [3.6, 5.6, 3.9][k], d = 98, X = Math.round(c + Math.cos(a) * d), Y = Math.round(c + Math.sin(a) * d); for (let j = -18; j <= 18; j++) for (let i = -18; i <= 18; i++) { const x = X + i, y = Y + j, t = v.top(x, y); if (t < z0 - 4 || h(x >> 2, y >> 2, 41 + k) < 0.1) continue; for (let z = z0 - 2; z <= z0 + 1; z++) v.put(x, y, z, PAVE, i % 6 === 0 || j % 6 === 0 ? -2 : -0.4); } used.push([X, Y, 24]);
    for (const [i, j, n] of [[-12, -12, 9], [0, -12, 5], [12, -12, 7], [-12, 4, 4], [12, 6, 3]]) if (v.top(X + i, Y + j) >= z0) disc(v, X + i, Y + j, 1.8, z0 + 2, z0 + 1 + n, PAVE, 0.4); }
  // 갈라진 틈: 심장부에서 뻗어 나가는 금. 안에서 자홍빛이 샘
  for (let i = 0; i < 9; i++) { let a = rot + 0.35 + (i * TAU) / 9 + (h(i, k, 51) - 0.5) * 0.4, x = c + Math.cos(a) * 30, y = c + Math.sin(a) * 30; for (let s = 0; s < 78; s++) { a += (h(s >> 2, i, 52 + k) - 0.5) * 0.55; x += Math.cos(a); y += Math.sin(a); const X = Math.round(x), Y = Math.round(y), t = v.top(X, Y); if (t < z0 - 4) break; for (const [i2, j2] of s < 46 ? [[0, 0], [1, 0], [0, 1]] : [[0, 0]]) { const t2 = v.top(X + i2, Y + j2); if (t2 < z0 - 4) continue; v.del(X + i2, Y + j2, t2); v.del(X + i2, Y + j2, t2 - 1); if (s < 54) v.put(X + i2, Y + j2, t2 - 2, VIOL, -1.6); } } }
  // 관과 집게
  const arms = [6, 5, 6][k]; for (let i = 0; i < arms; i++) { const a = rot + (i * TAU) / arms, e = rf(a); pipe(v, c + Math.cos(a) * 24, c + Math.sin(a) * 24, c + Math.cos(a) * (e - 14), c + Math.sin(a) * (e - 14), z0 + 1); clamp(v, c, a, e - 1, z0, 26 + Math.round(10 * h(i, k, 61))); for (const d of [50, 66, 84]) used.push([c + Math.cos(a) * d, c + Math.sin(a) * d, 12]); used.push([c + Math.cos(a) * e, c + Math.sin(a) * e, 17]);
    { const x = c + Math.cos(a) * 66, y = c + Math.sin(a) * 66; disc(v, x, y, 7, z0 - 3, z0 + 5, HULL, 0.2); disc(v, x, y, 5, z0 + 6, z0 + 8, HULL, 0.6); disc(v, x, y, 2.6, z0 + 9, z0 + 10, VIOL); } }   // 관 중간의 변압기
  // 빈 포대 자리
  const pads = [4, 3, 4][k]; for (let i = 0; i < pads; i++) { const a = rot + TAU / arms / 2 + Math.round((i * arms) / pads) * (TAU / arms), d = 76, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d; pad(v, x, y, z0); used.push([x, y, 20]); P.push([Math.round(x - c), Math.round(y - c)]); }
  // 심장부
  hexPad(v, c, c, 32, z0 - 5, z0 + 3, HULL, -0.7); hexPad(v, c, c, 30, z0 + 4, z0 + 4, HULL, 0.3); used.push([c, c, 40]);
  for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6, x = c + Math.cos(a) * 27, y = c + Math.sin(a) * 27; disc(v, x, y, 2.6, z0 + 4, z0 + 8, HULL, 0.8); disc(v, x, y, 1.4, z0 + 9, z0 + 9, VIOL); }
  if (k === 0) {   // 반응로: 네 집게발이 자홍빛 결정을 감싸 쥠
    hexPad(v, c, c, 21, z0 + 5, z0 + 9, HULL, 0); disc(v, c, c, 14, z0 + 10, z0 + 10, VIOL, -0.8); disc(v, c, c, 11, z0 + 10, z0 + 11, HULL, -1);
    for (let q = 0; q <= 26; q++) { const r = q < 9 ? 3 + q * 0.6 : 8.4 * (1 - (q - 9) / 18); for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) if (Math.max(Math.abs(i) * 0.94 + Math.abs(j) * 0.4, Math.abs(j) * 1.02) <= r) v.put(c + i, c + j, z0 + 12 + q, VIOL, i < 0 ? 0.8 : -0.6); }
    for (let n = 0; n < 4; n++) { const a = 0.785 + n * 1.571; for (let s = 0; s <= 1; s += 0.02) { const r = 18 - 8 * s * s + 4 * Math.sin(s * 3.1), z = z0 + 8 + Math.round(26 * s); disc(v, c + Math.cos(a) * r, c + Math.sin(a) * r, 2.9 - 1.6 * s, z, z + 1, HULL, 0.7); } }
  } else if (k === 1) {   // 송신탑: 높은 가시탑 하나와 낮은 탑 셋
    hexPad(v, c, c, 17, z0 + 5, z0 + 10, HULL, 0); hexPad(v, c, c, 14, z0 + 11, z0 + 11, VIOL, -0.8); hexPad(v, c, c, 12, z0 + 11, z0 + 13, HULL, 0.3);
    for (let q = 0; q < 32; q++) { const r = 7.5 * (1 - q / 34); disc(v, c, c, r, z0 + 14 + q, z0 + 14 + q, q % 8 === 6 ? VIOL : HULL, q % 8 === 7 ? 1.4 : 0.2); }
    for (let n = 0; n < 3; n++) { const a = 1.57 + (n * TAU) / 3, x = c + Math.cos(a) * 21, y = c + Math.sin(a) * 21; for (let q = 0; q < 16; q++) disc(v, x, y, 4 * (1 - q / 20), z0 + 5 + q, z0 + 5 + q, q > 12 ? VIOL : HULL, 0.4); }
  } else {   // 격납구: 여섯 장 덮개가 벌어진 깊은 구멍, 바닥에서 빛이 올라옴
    for (let j = -23; j <= 23; j++) for (let i = -23; i <= 23; i++) { if (!inHex(i, j, 23)) continue; const x = c + i, y = c + j, d = inHex(i, j, 13) ? 0 : inHex(i, j, 16) ? 1 : 2, spoke = Math.abs(((Math.atan2(j, i) + TAU) % (TAU / 6)) - TAU / 12) > TAU / 12 - 0.07; if (d === 0) { for (let z = z0 - 7; z <= z0 + 12; z++) v.del(x, y, z); const r = Math.hypot(i, j); v.put(x, y, z0 - 7, r % 5 < 3.2 ? VIOL : HULL, 0.3); } else if (!spoke) for (let z = z0 + 5; z <= z0 + (d === 1 ? 7 : 12) - Math.round(Math.hypot(i, j) * 0.1); z++) v.put(x, y, z, HULL, 0.5); else v.put(x, y, z0 + 5, VIOL, -0.6); }
  }
  // 밑면의 부양 엔진 (앞쪽에 보이는 것만)
  for (const [a, d, r, len] of [[[0.9, 66, 9, 18], [2.25, 66, 9, 18], [1.57, 58, 12, 20]], [[1.57, 60, 13, 20], [0.6, 76, 8, 16], [2.5, 76, 8, 16]], [[1.05, 62, 10, 18], [2.1, 62, 10, 18], [0.35, 84, 7, 14], [2.8, 84, 7, 14]]][k]) { const x = Math.round(c + Math.cos(a) * d), y = Math.round(c + Math.sin(a) * d); let zb = 0; while (zb < z0 && !v.get(x, y, zb)) zb++; thruster(v, x, y, r, zb + 8, len); }
  grove(v, c, z0, R, k, 170, rf, (x, y) => used.every((q) => Math.hypot(x - q[0], y - q[1]) > q[2]) && v.top(Math.round(x), Math.round(y)) >= z0 - 5);
  console.log('섬', k, '포대 자리', JSON.stringify(P));
  return press(v, z0, BW, BH, ROW, 7 + k);
});
fs.writeFileSync(new URL('./karst-isles.png', import.meta.url), sheet(big, BW, BH));

// ---- 작은 뜬 바위: 위는 솔숲, 아래는 바위기둥이 매달림
const small = [[10, 20], [15, 30], [21, 42]].map(([R, D], n) => { const k = 11 + n * 5, w = R * 2 + 11, c = (w - 1) / 2, z0 = D + 12, v = new Mass(w, w, z0 + 20), rf = (a) => rim(k, a, R); land(v, c, z0, R, D, k, 6, rf);
  for (let i = 0; i < R * 1.5; i++) { const a = h(i, k, 71) * TAU, d = R * 0.78 * h(i, k, 72) ** 0.5; v.crown(c + Math.cos(a) * d, c + Math.sin(a) * d, 2.6 + 1.8 * h(i, k, 73), 6 + 5 * h(i, k, 74), h(i, k, 75) < 0.1 ? MAPLE : PINE, k * 9 + i); }
  return press(v, z0, 56, 96, 36, k); });
fs.writeFileSync(new URL('./karst-floats.png', import.meta.url), sheet(small, 56, 96));
