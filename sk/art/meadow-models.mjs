// 초원 새 그림에 서 있는 것들: 나무·덤불·풀숲·바위·야자, 언덕 위 풍차와 돌집.
// 칸마다 재질만 정하면 볕·그늘·틈새의 어둠은 모두 셈해서 칠함 (해는 서쪽에서 조금 앞쪽 = meadow.wgsl 과 같음).
// 화면에서는 sk-render.js 가 표시(6/255)를 달아 넘기고, 셰이더가 명암과 검은 테두리를 다시 입히지 않음
import { Vox, hex, hash3 as h } from './vox.mjs';
const P = (s) => s.split(' ').map((c) => hex('#' + c));
const RAMP = {
  leaf: P('0e2429 143531 1d4c35 2f673a 4b863e 72a746 a0c655 d3e27c'), pine: P('0b1e2a 102d35 17413d 225843 35734b 529056 7fae66 b4cf86'), lime: P('1a2f26 27452c 3a6133 58803a 80a243 a9c252 d0dd70 eef2a4'),
  bark: P('19141d 2b2027 433132 5e463a 7c5f47 9b7d5c bb9e78 dcc6a0'), birch: P('2b2b36 474752 6d6e74 97978f bcbaab d8d5c2 ece9d8 fbf8ea'), rock: P('1a1f2e 293141 3f4d5a 5a6a72 7b8986 9fa79a c4c6b0 e6e3c8'),
  tile: P('2a141c 48202200 6e302a 8f4433 b05d3e c97a4e dd9c69 efc696'.replace('48202200', '482022')), wall: P('2a2630 463e44 6b5f5a 8f8172 b1a28a cfc1a3 e6dabd f6efd8'), cloth: P('3a2e34 5e4c48 87705f ad957a cdb796 e4d3b2 f4e8cc fff9e6'),
  gold: P('30281f 52401f 7a5f2a a37f36 c8a148 e0bf62 f0d988 fbefb8'), blue: P('101a2c 1a2b45 28425f 3c5e78 587d8f 7e9fa6 a9c2bd d6e2d2'), dark: P('0a0c14 0f121c 161a26 1e2432 283040 343e50 424e62 526076'),
};
const LEAFY = ['leaf', 'pine', 'lime'], NAMES = Object.keys(RAMP), WILT = P('231d20 3f3024 604a2b 836735 a88843 c5a652 dbc26e efe0a0'), DYING = P('15121a 241e26 38303a 4e4549 685c59 84766b a19283 bfb29f');
const SUN = (() => { const v = [-0.74, 0.3, 0.6], l = Math.hypot(...v); return v.map((q) => q / l); })();
class Lit {
  constructor(w, hh, d) { this.w = w; this.h = hh; this.d = d; this.m = new Uint8Array(w * hh * d); this.t = new Float32Array(w * hh * d); }
  at(x, y, z) { return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d ? 0 : this.m[(z * this.h + y) * this.w + x]; }
  put(x, y, z, m, t = 0) { x = Math.round(x); y = Math.round(y); z = Math.round(z); if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return; const i = (z * this.h + y) * this.w + x; this.m[i] = m ? NAMES.indexOf(m) + 1 : 0; this.t[i] = t; }
  ball(cx, cy, cz, r, rz, m, t = 0, rough = 0, seed = 0) { for (let z = Math.floor(cz - rz - 1); z <= cz + rz + 1; z++) for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) { const q = Math.hypot((x - cx) / r, (y - cy) / r, (z - cz) / rz); if (q <= 1 - rough * h(x >> 1, y >> 1, (z >> 1) + seed * 31)) this.put(x, y, z, m, t); } return this; }
  rod(x0, y0, z0, x1, y1, z1, r, m, t = 0) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 1.5); for (let i = 0; i <= n; i++) { const k = i / n, X = x0 + (x1 - x0) * k, Y = y0 + (y1 - y0) * k, Z = z0 + (z1 - z0) * k, R = typeof r === 'function' ? r(k) : r; if (R < 0.8) this.put(X, Y, Z, m, t); else for (let dy = -Math.ceil(R); dy <= R; dy++) for (let dx = -Math.ceil(R); dx <= R; dx++) if (Math.hypot(dx, dy) <= R) this.put(X + dx, Y + dy, Z, m, t); } return this; }
  // hard: 면이 또렷한 것(집·바위) — 법선을 좁은 둘레에서 셈
  bake(o = {}) {
    const { w, h: H, d } = this, R = o.hard ? 1 : 2, v = new Vox(w, H, d), steps = o.steps || 7;
    for (let z = 0; z < d; z++) for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
      const m = this.at(x, y, z); if (!m) continue; const up = !this.at(x, y, z + 1), so = !this.at(x, y + 1, z);
      if (!up && !so) { let deep = true; for (let j = 0; j <= 2 && deep; j++) for (let k = 0; k <= 3; k++) if (!this.at(x, y + j, z + k)) { deep = false; break; } if (deep && this.at(x - 1, y, z) && this.at(x + 1, y, z)) continue; }   // 속은 비우되 겉에서 세 칸은 채움: 화면은 세로로 3/4 눌려서, 한 겹이면 줄줄이 틈이 비침
      let nx = 0, ny = 0, nz = 0, n = 0, c = 0; for (let k = -R; k <= R; k++) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { n++; if (this.at(x + i, y + j, z + k)) { c++; nx -= i; ny -= j; nz -= k; } }
      const name = NAMES[m - 1], leafy = LEAFY.includes(name); if (!leafy) { if (up) nz += R * 2; else if (so) ny += R * 2; } const l = Math.hypot(nx, ny, nz) || 1, nl = Math.max(0, (nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) / l);
      let lit = 1; const o2 = leafy ? 2.2 : 1.2, X = x + nx / l * o2, Y = y + ny / l * o2, Z = z + nz / l * o2; for (let s = 1.5; s < 16; s += 1) if (this.at(Math.round(X + SUN[0] * s), Math.round(Y + SUN[1] * s), Math.round(Z + SUN[2] * s))) { lit = s < 6 ? 0.3 : 0.5; break; }
      const row = Math.round(y * 0.75) - z, grain = leafy ? (h((x + ((row >> 1) & 1)) >> 1, row >> 1, 9) - 0.5) * 1.7 + (h(x, row, 4) - 0.5) * 0.6 : (h(x, y >> 1, z >> 1) - 0.5) * 0.8;
      const s = 1.0 + 4.6 * nl * lit + (up && !leafy ? 0.9 : 0) - (c / n - 0.55) * 2.2 + z / d * (leafy ? 1.1 : 0.3) + this.t[(z * H + y) * w + x] + grain;
      v.put(x, y, z, RAMP[name][Math.max(0, Math.min(steps, Math.round(s)))]);
    }
    return v;
  }
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const swap = (to) => (v) => v.paint((c) => { for (const k of LEAFY) { const i = RAMP[k].findIndex((q) => same(q, c)); if (i >= 0) return to[i]; } return null; });
const deep = RAMP.leaf.map((c, i) => c.map((q, k) => Math.round(q * 0.72 + RAMP.pine[i][k] * 0.24))), PAINTS = [(v) => v, swap(deep), swap(RAMP.lime), swap(WILT), swap(DYING)];

function broad(seed, r, top) {   // 넓은잎나무: 크고 작은 잎덩이가 겹쳐 갓을 이룸
  const w = Math.ceil(r) * 2 + 5, c = w >> 1, v = new Lit(w, w, top + 3), z0 = top - r * 1.15;
  v.rod(c, c, 0, c, c, z0, (k) => 1.5 - k * 0.5, 'bark'); for (const a of [0.5, 2.6, 4.4]) v.rod(c, c, z0 * 0.6, c + Math.cos(a) * r * 0.5, c + Math.sin(a) * r * 0.5, z0 + 1, 0.5, 'bark'); v.put(c - 2, c + 1, 0, 'bark'); v.put(c + 2, c + 1, 0, 'bark');
  const n = r > 8 ? 9 : 6; for (let i = 0; i < n; i++) { const a = i * 2.4 + seed, q = i === 0 ? 0 : r * (0.42 + 0.2 * h(seed, i, 1)), s = r * (0.42 + 0.16 * h(seed, i, 2)); v.ball(c + Math.cos(a) * q, c + Math.sin(a) * q, i === 0 ? top - s * 0.8 : z0 + r * (0.12 + 0.62 * h(seed, i, 3)), s, s * 0.82, 'leaf', (h(seed, i, 4) - 0.5) * 0.9, 0.2, seed + i); }
  return v.bake();
}
function fir(seed, r, top) {   // 뾰족한 상록수: 가지 층이 아래로 처짐
  const w = Math.ceil(r) * 2 + 5, c = w >> 1, v = new Lit(w, w, top + 2); v.rod(c, c, 0, c, c, top - 3, 0.9, 'bark');
  const n = 5; for (let i = 0; i < n; i++) { const b = 3 + (top - 7) * (i / n), R = r * (1 - i / (n + 0.6)), hh = (top - 3) / n + 2.5; for (let z = 0; z <= hh; z++) { const q = R * (1 - z / (hh + 1)); for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) { const a = Math.atan2(y, x), lob = 0.8 + 0.2 * Math.cos(a * 7 + i * 1.7 + seed), d = Math.hypot(x, y); if (d <= q * lob + 0.3) v.put(c + x, c + y, b + z - (d > q * 0.75 ? 1 : 0), 'pine', d > q * 0.7 ? 0.7 : -0.3); } } }
  v.put(c, c, top, 'pine', 1); v.put(c, c, top - 1, 'pine', 0.6); return v.bake();
}
function birch(seed, top) { const w = 17, c = 8, v = new Lit(w, w, top + 2); v.rod(c, c, 0, c + 0.6, c, top - 4, 1, 'birch'); for (let z = 1; z < 9; z++) if (h(z, seed, 5) < 0.42) { v.put(c - 1 + ((z * 2) % 3), c + 1, z, 'dark', 2); v.put(c, c + 1, z, 'dark', 2); }
  for (let i = 0; i < 7; i++) { const a = i * 2.4 + seed, q = 2.6 * h(seed, i, 1) + (i ? 1.4 : 0), z = 9 + (top - 12) * (i / 6); v.ball(c + Math.cos(a) * q, c + Math.sin(a) * q, z, 3.6 - i * 0.22, 3.1, 'lime', 0.2 + (h(seed, i, 4) - 0.5) * 0.6, 0.3, seed + i); } return v.bake(); }
function bare(seed) { const w = 19, c = 9, v = new Lit(w, w, 19); v.rod(c, c, 0, c, c, 10, (k) => 1.6 - k * 0.8, 'bark', -1); for (let i = 0; i < 6; i++) { const a = i * 1.13 + seed, z = 5 + i * 1.4, L = 6.5 - i * 0.4, x = c + Math.cos(a) * L, y = c + Math.sin(a) * L; v.rod(c, c, z, x, y, z + 4.5, 0.5, 'bark', -0.8); v.rod((c + x) / 2, (c + y) / 2, z + 2.3, (c + x) / 2 + Math.cos(a + 1.1) * 3, (c + y) / 2 + Math.sin(a + 1.1) * 3, z + 5.5, 0.5, 'bark', -0.8); } return v.bake({ hard: true }); }
function bush(seed, fl) { const v = new Lit(15, 13, 9), S = [[7, 6, 2.6, 4.2], [4, 7, 2, 3], [10.4, 7, 2, 3.1]]; S.forEach(([x, y, z, r], i) => v.ball(x, y, z, r, r * 0.85, 'leaf', 0.2, 0.22, seed + i)); const b = v.bake(); if (fl) { const cs = fl === 1 ? ['#fff4dc', '#ffe6f0'] : ['#ffd84e', '#fff0a0']; b.each((x, y, z, c) => { if (c && !b.get(x, y, z + 1) && h(x, y, 71) < 0.2) b.put(x, y, z, hex(cs[(x + y) & 1])); }); } return b; }
function reeds(seed, m, tn = 0) { const v = new Lit(15, 13, 11); for (let i = 0; i < 15; i++) { const a = h(seed, i, 1) * 6.28, q = Math.sqrt(h(seed, i, 2)) * 4.4, x = 7 + Math.cos(a) * q, y = 6 + Math.sin(a) * q * 0.8, L = 3 + h(seed, i, 3) * 4; for (let z = 0; z <= L; z++) v.put(x + (z / L) ** 2 * 2 * (h(seed, i, 4) - 0.2), y, z, m, tn - 1.8 + (z / L) * 3.2); } return v.bake({ hard: true }); }
function boulder(seed, r, moss) { const w = Math.ceil(r * 2) + 4, v = new Lit(w, w, Math.ceil(r * 1.35) + 3), c = w / 2 - 0.5, cut = [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = i * 0.9 + seed * 1.7, e = 0.25 + h(seed, i, 6) * 0.7; return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e), r * (0.7 + 0.22 * h(seed, i, 7))]; });
  for (let z = 0; z < v.d; z++) for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const X = x - c, Y = y - c; if (Math.hypot(X, Y, z * 0.9) <= r && cut.every((q) => X * q[0] + Y * q[1] + z * q[2] <= q[3])) v.put(x, y, z, 'rock', (h(x >> 2, z >> 1, seed) - 0.5) * 0.9); }
  if (moss) for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) for (let z = v.d - 1; z >= 0; z--) if (v.at(x, y, z)) { if (h(x >> 1, y >> 1, seed + 4) < moss) v.put(x, y, z, 'leaf', -0.4); break; } return v.bake({ hard: true }); }
function palm(seed) { const w = 25, c = 12, v = new Lit(w, w, 22), bx = (z) => c + Math.sin(z * 0.16) * 2.6; for (let z = 0; z <= 15; z++) { v.put(bx(z), c, z, 'bark', z % 3 ? 0.6 : -1); v.put(bx(z) + 1, c, z, 'bark', z % 3 ? -0.2 : -1.6); }
  for (let k = 0; k < 9; k++) { const a = k * 0.698 + seed, L = 9.5 - (k & 1) * 2; for (let i = 0; i <= L * 2; i++) { const u = i / (L * 2), q = u * L, x = bx(15) + Math.cos(a) * q, y = c + Math.sin(a) * q, z = 16 + Math.sin(u * 2.5) * 3 - u * u * 6; const wd = u < 0.15 ? 0 : u < 0.8 ? 1 : 0; for (let e = -wd; e <= wd; e++) if (e === 0 || i & 1) v.put(x - Math.sin(a) * e, y + Math.cos(a) * e, z - Math.abs(e), 'leaf', e ? -0.4 : 1.1); } } v.ball(bx(15), c, 15, 1.4, 1, 'bark', 0.5); return v.bake({ hard: true }); }
function house(seed, w0, l0, ruin) {   // 돌집: 맞배지붕, 문과 창, 굴뚝. ruin 이면 지붕이 내려앉음
  const W = w0 + 6, D = l0 + 6, v = new Lit(W, D, 21), x0 = 3, x1 = W - 4, y0 = 3, y1 = D - 4, cy = (y0 + y1) / 2, wh = 7;
  for (let z = 0; z <= wh + 7; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const gable = wh + ((y1 - y0) / 2 - Math.abs(y - cy)) * 0.95; if (z > (x <= x0 + 0 || x >= x1 ? gable : wh)) continue; if (x > x0 && x < x1 && y > y0 && y < y1 && z > 0) continue; const st = h(((x + (z >> 1) * 2) / 3) | 0, z >> 1, seed); v.put(x, y, z, 'wall', (st - 0.5) * 1.3 - (z < 1 ? 1 : 0)); }
  const hole = (x, y) => ruin && Math.hypot(x - (x0 + w0 * 0.68), (y - cy - 1) * 1.2) < 4.2 + 1.2 * h(x, y, 3);
  for (let y = y0 - 2; y <= y1 + 2; y++) for (let x = x0 - 1; x <= x1 + 1; x++) { const z = Math.round(wh + 1 + ((y1 - y0) / 2 + 1 - Math.abs(y - cy)) * 0.95); if (hole(x, y)) continue; const row = Math.abs(Math.round(y - cy)), tl = (x + (row & 1)) % 3 === 0; for (const k of [0, -1]) v.put(x, y, z + k, 'tile', (tl ? -1 : 0.4) + (h(x, row, seed + 9) < 0.12 ? -1.2 : 0) + (y < cy ? -0.6 : 0)); }
  for (let x = x0 - 1; x <= x1 + 1; x++) if (!hole(x, Math.round(cy))) v.put(x, Math.round(cy), Math.round(wh + 2 + (y1 - y0) / 2 * 0.95), 'tile', 1.4);
  if (ruin) for (let i = 0; i < 9; i++) v.rod(x0 + w0 * 0.68 - 3 + i * 0.7, cy - 3, 9 + h(i, seed, 1) * 3, x0 + w0 * 0.68 - 2 + i * 0.6, cy + 4, 4, 0.5, 'bark', 0);
  const dx = Math.round(x0 + w0 * 0.3); for (let z = 0; z <= 4; z++) for (let x = dx; x <= dx + 2; x++) v.put(x, y1, z, 'dark', z === 4 ? -1 : 0); for (const wx of [x0 + w0 * 0.62, x0 + w0 * 0.85]) for (let z = 3; z <= 4; z++) for (let q = 0; q < 2; q++) v.put(Math.round(wx) + q, y1, z, 'dark', 0);
  for (let z = 9; z <= 17; z++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) v.put(x1 - 3 + a, y0 + 2 + b, z, 'rock', z === 17 ? 1 : 0); return v.bake({ hard: true });
}
function mill(f) {   // 풍차: 돌 탑, 파란 지붕, 천을 댄 날개 네 장이 남쪽을 보고 돎
  const W = 31, D = 23, v = new Lit(W, D, 33), cx = 15, cy = 9; for (let z = 0; z <= 17; z++) { const r = 5.6 - z * 0.11; for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) { const q = Math.hypot(x, y); if (q <= r && q > r - 2.2) v.put(cx + x, cy + y, z, 'wall', (h(((Math.atan2(y, x) * 4) | 0) + (z >> 1), z >> 1, 3) - 0.5) * 1.3); } }
  for (let z = 17; z <= 23; z++) { const r = 5.4 * (1 - (z - 17) / 6.8); for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (Math.hypot(x, y) <= r) v.put(cx + x, cy + y, z, 'blue', z === 17 ? -1 : 0.3); }
  for (let z = 0; z <= 4; z++) for (let x = -1; x <= 1; x++) v.put(cx + x, cy + 5, z, 'dark', 0); v.put(cx, cy + 5, 9, 'dark'); v.put(cx, cy + 5, 10, 'dark'); v.rod(cx, cy + 3, 16, cx, cy + 8, 16, 0.5, 'bark');
  for (let k = 0; k < 4; k++) { const a = (k + f / 8) * Math.PI / 2 + 0.2, c = Math.cos(a), s = Math.sin(a); for (let q = 0; q <= 13; q += 0.5) { v.put(cx + c * q, cy + 8, 16 + s * q, 'bark', 0.8); if (q > 3) for (let e = 1; e <= 3; e += 0.5) if (!(Math.round(q) % 4 === 0 && e < 3)) v.put(cx + c * q - s * e, cy + 8, 16 + s * q + c * e, 'cloth', (k & 1 ? 0 : 0.7) - 0.6); } } v.put(cx, cy + 9, 16, 'bark', 2); return v.bake({ hard: true }); }
function fence() { const v = new Lit(17, 5, 6); for (const x of [1, 8, 15]) for (let z = 0; z <= 4; z++) v.put(x, 2, z, 'bark', z === 4 ? 2 : 0.6); for (let x = 1; x <= 15; x++) { v.put(x, 2, 3, 'bark', 1.4); v.put(x, 2, 1, 'bark', 0.4); } return v.bake({ hard: true }); }
function hay() { const v = new Lit(11, 11, 9); for (let x = 2; x <= 8; x++) for (let z = 0; z <= 7; z++) for (let y = 1; y <= 9; y++) { const q = Math.hypot(y - 5, z - 3.5); if (q <= 3.7) v.put(x, y, z, 'gold', q > 2.7 && q < 3.2 ? -0.6 : (Math.round(q * 1.6) & 1) * 0.7 - 0.2); } return v.bake({ hard: true }); }

export default function meadowModels(B) {
  const add = (id, body, o = {}) => B.obj({ id, body, shadow: 6, sway: 0, ...o });
  [[1, 9.4, 25], [5, 8.6, 23], [9, 10.2, 26]].forEach(([s, r, t], i) => add('moak' + i, broad(s, r, t), { paints: PAINTS, shadow: 16, sway: 0.18 }));
  [[3, 5.6, 16], [7, 5, 14]].forEach(([s, r, t], i) => add('msap' + i, broad(s, r, t), { paints: PAINTS, shadow: 10, sway: 0.25 }));
  [[1, 6.4, 27], [4, 5.4, 22]].forEach(([s, r, t], i) => add('mfir' + i, fir(s, r, t), { paints: PAINTS, shadow: 7, sway: 0.15 }));
  add('mbirch', birch(2, 23), { paints: PAINTS, shadow: 12, sway: 0.25 }); [2, 6].forEach((s, i) => add('mbare' + i, bare(s), { shadow: 9, sway: 0.08 }));
  add('mbush', bush(1, 0), { paints: PAINTS, shadow: 2, sway: 0.25 }); add('mbushF', bush(4, 1), { shadow: 2, sway: 0.25 }); add('mbushG', bush(8, 2), { shadow: 2, sway: 0.25 });
  add('mreed', reeds(1, 'leaf'), { paints: PAINTS, shadow: 0, sway: 0.9 }); add('mreedG', reeds(12, 'gold', -1.5), { shadow: 0, sway: 0.9 }); add('mreedL', reeds(9, 'lime'), { shadow: 0, sway: 0.9 });
  [[1, 3.6, 0.2], [2, 5, 0.35], [3, 7, 0.3], [4, 9.5, 0.25]].forEach(([s, r, m], i) => add('mrock' + i, boulder(s, r, m), { shadow: 1 })); add('mpalm', palm(0.3), { paints: PAINTS, shadow: 16, sway: 0.4 });
  add('mhouse0', house(1, 17, 11, false), { shadow: 7 }); add('mhouse1', house(4, 14, 10, true), { shadow: 7 }); add('mmill', Array.from({ length: 8 }, (_, f) => mill(f)), { fps: 5, shadow: 8 }); add('mfence', fence(), { shadow: 1 }); add('mhay', hay(), { shadow: 2 });
}
