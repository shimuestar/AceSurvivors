// 천공 석림에 서 있는 것들: 부딪히는 돌기둥·산꼭대기(폭포), 부서지는 검은 기둥, 탑·정자·석등, 뜬 바위.
// 구워 둔 땅(karst-bake.mjs)과 같은 색 계단·같은 해·같은 셈으로 칠함: 재질만 정해 두면 명암은 모두 계산에서 나옴
//   → 화면에서는 엔진의 물체 명암을 건너뜀 (sk-render.js 가 flash = 4/255 표시를 넘기고 ground.wgsl 의 shade 가 그대로 씀)
import fs from 'node:fs';
import { Vox, Img, hex, hash3 } from './vox.mjs';

export const KB = JSON.parse(fs.readFileSync(new URL('./karst-ground.json', import.meta.url))), css = (n) => '#' + n.toString(16).padStart(6, '0');
const R = Object.fromEntries(KB.ramps.map((k, i) => [k, KB.pal.slice(i * 8, i * 8 + 8).map((c) => hex(css(c)))]));
// 땅의 색표는 배경으로 물러나 있음(푸른 회색). 부딪히는 것만 볕 받은 따뜻한 바위와 밝은 청록빛을 씀 → "밝은 바위는 피한다"
const COOL = R.rock0;
// 땅에 뿌리박은 모형은 밑동의 색을 화면의 땅 색(build.mjs 의 sink 로 가라앉힌 색표)에서 시작해 위로 갈수록 제 색을 띰
const sunk = (c) => c.map((v, i) => Math.round(v * 0.84 + [0x10, 0x1c, 0x34][i] * 0.13)), LAND = Object.fromEntries(Object.entries(R).map(([k, v]) => [k, v.map(sunk)]));
for (const [k, v] of Object.entries({
  rock0: '#1b1c32 #332f48 #54495c #7d6a70 #a88c82 #cdb096 #e6d2b4 #f7ecd6', maple: '#2a1226 #551a2c #8a2430 #c03a30 #e8602f #fa8e3e #ffbe62 #ffe6a0',
  glow: '#0a4a4c #0f6a68 #169088 #25b8a6 #4ddcc2 #8af4da #c4fff0 #f0fffb', red: '#22101e #4a1424 #7c1f28 #b0332c #d9553a #f08455 #ffb884 #ffe4c0',
})) R[k] = v.split(' ').map(hex);
R.tile = ['#0b1220', '#152236', '#22364c', '#345066', '#4d6e80', '#719299', '#a2bcb6', '#dce8d8'].map(hex);   // 기와
// 부술 수 있는 광석의 결정: 호박색. 협곡(남색·청록)의 반대쪽 색이라 물·폭포·배경 기둥과 섞이지 않음. 이 색은 광석에만 씀 (단풍·폭발과 갈리게 붉은 기를 빼고 속을 희게)
const AMB = ['#3e2208', '#744208', '#b46c0c', '#eb9f1c', '#ffc93c', '#ffe278', '#fff4bc', '#fffef2'].map(hex);
// 광석의 육각기둥: 땅과 만나는 밑동의 검은 돌에서 위로 갈수록 결정의 빛을 머금은 황금빛 돌로 (일곱 단계). WSTEP: 색 → 밝기 단계 번호
const WB = Array.from({ length: 7 }, (_, b) => ['#2a1810', '#4e2c14', '#7c481c', '#a86a28', '#cc8e3c', '#e6b05a', '#f4cc84', '#fde8b8'].map(hex).map((c, n) => c.map((q, e) => Math.round(R.obs[n][e] + (q - R.obs[n][e]) * (b / 6) ** 0.8)))), WSTEP = new Map(WB.flatMap((r) => r.map((c, n) => [c, n])));
const LAMP = hex('#ffd27a'), GOLD = hex('#ffcc55'), VEIN = AMB[3], VEINH = AMB[6];
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), h = hash3;
const vn = (x, y, z, s) => { const f = (a) => { const i = Math.floor(a), t = a - i; return [i, t * t * (3 - 2 * t)]; }, [i, u] = f(x), [j, v] = f(y), [k, w] = f(z), q = (a, b, c) => h(i + a, j + b, k + c * 57 + s * 131), m = (a, b, t) => a + (b - a) * t; return m(m(m(q(0, 0, 0), q(1, 0, 0), u), m(q(0, 1, 0), q(1, 1, 0), u), v), m(m(q(0, 0, 1), q(1, 0, 1), u), m(q(0, 1, 1), q(1, 1, 1), u), v), w); };

// ---- 재질 덩어리. 칸마다 재질 번호와 톤 치우침을 두고, 마지막에 paint 로 색을 셈함
const ROCK = 1, SLAB = 2, PINE = 3, MAPLE = 4, OBS = 5, GLOW = 6, TILE = 7, RED = 8, PAVE = 9, RAW = 10, MOSS = 11, HULL = 12, VIOL = 13, BLIGHT = 14;
export const MAT = { ROCK, SLAB, PINE, MAPLE, OBS, GLOW, PAVE, MOSS, HULL, VIOL, BLIGHT };
const LANDOF = new Map(KB.ramps.map((k) => [R[k], LAND[k]]));
const RNO = new Map(KB.ramps.map((k, i) => [R[k], i]));   // 색 계단 → 구워 둔 땅의 색 번호
export class Mass {
  constructor(w, hh, d) { this.w = w; this.h = hh; this.d = d; this.m = new Uint8Array(w * hh * d); this.t = new Float32Array(w * hh * d); this.raw = new Map(); }
  ix(x, y, z) { return (z * this.h + y) * this.w + x; }
  get(x, y, z) { return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d ? 0 : this.m[this.ix(x, y, z)]; }
  put(x, y, z, m, t = 0) { if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return; const i = this.ix(x, y, z); this.m[i] = m; this.t[i] = t; }
  del(x, y, z) { if (x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d) this.m[this.ix(x, y, z)] = 0; }
  col(x, y, z, c) { x = Math.round(x); y = Math.round(y); z = Math.round(z); this.put(x, y, z, RAW); this.raw.set(this.ix(x, y, z), c); }
  top(x, y) { for (let z = this.d - 1; z >= 0; z--) if (this.get(x, y, z)) return z; return -1; }
  front(x, z, y0) { for (let y = y0 ?? this.h - 1; y >= 0; y--) if (this.get(x, y, z)) return y; return -1; }
  // 골이 팬 기둥 하나: 꼭대기 둘레에 턱이 두셋 지며 좁아짐 (karst-bake 의 column 과 같은 생김새)
  column(cx, cy, r, top, seed, o = {}) {
    const lobes = 4 + Math.floor(h(seed, 1, 11) * 3), rot = h(seed, 2, 11) * 6.283, tone = h(seed, 7, 11) < 0.35 ? 0.45 : h(seed, 8, 11) < 0.3 ? -0.45 : 0, l = [0, 1, 2].map((k) => 5 + h(seed, k, 15) * 8 + k * (7 + top * 0.1)), Q = Math.ceil(r * 1.4) + 2;
    for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) {
      const a = Math.atan2(dy, dx) + rot, s = (a / 6.283) * lobes * 2 + 40, rib = Math.abs((s % 1) - 0.5) * 2, sec = Math.floor(s), rr = r * (1 + 0.07 * Math.cos(a * 4) + (h(sec, seed, 12) - 0.5) * 0.18 - (rib > 0.76 ? 0.1 : 0)), q = Math.hypot(dx, dy) / rr; if (q >= 1) continue;
      let z = top; if (!o.flat) { const j = 0.7 + 0.6 * h(sec, seed, 13); z = q < 0.42 ? top : q < 0.6 ? top - l[0] * j : q < 0.8 ? top - l[1] * j : top - l[2] * (0.7 + 0.6 * h(sec >> 1, seed, 14)); }
      z = Math.round(z); const x = Math.round(cx) + dx, y = Math.round(cy) + dy; for (let k = 0; k <= z; k++) this.put(x, y, k, ROCK, tone); if (z > 0) this.put(x, y, z, SLAB, tone);
    }
  }
  // 나무갓: 위가 뾰족한 솔, 둥근 단풍
  crown(x0, y0, r, up, m, seed) {
    x0 = Math.round(x0); y0 = Math.round(y0); const z0 = this.top(x0, y0); if (z0 < 0) return; const Q = Math.ceil(r), tone = (h(seed, 3, 21) - 0.5) * 0.9;
    for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) { const lob = 0.82 + 0.18 * Math.sin(Math.atan2(dy, dx) * 5 + seed), q = Math.hypot(dx, dy) / r / lob; if (q > 1) continue; const z = Math.round(z0 + up * (m === PINE ? (q < 0.42 ? 1 - q * 0.9 : 0.6 - (q - 0.42) * 0.95) : 0.3 + 0.7 * Math.sqrt(1 - q * q))); for (let k = z0 + 1; k <= z; k++) if (!this.get(x0 + dx, y0 + dy, k)) this.put(x0 + dx, y0 + dy, k, m, tone); }
  }
  // 재질 → 색. 해는 서쪽에서 조금 앞쪽 (karst-bake 의 SUN), 하늘빛은 둘레가 트인 만큼
  // enc: 색 대신 땅 그림과 같은 색 번호를 돌려줌 (칸마다 1 + 번호 + 표시×256. 뜬 섬 그림 karst-isles.mjs 용)
  paint(seed = 0, cool = false, enc = false) {
    const code = enc ? new Uint16Array(this.m.length) : null;
    const SUN = [-0.8, 0.3, 0.72], SL = Math.hypot(...SUN), s2 = Math.hypot(SUN[0], SUN[1]), dx = SUN[0] / s2, dy = SUN[1] / s2, rise = SUN[2] / s2, v = enc ? null : new Vox(this.w, this.h, this.d), D8 = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos(k * 0.785 + 0.2), Math.sin(k * 0.785 + 0.2)]);
    const T = new Int16Array(this.w * this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) T[y * this.w + x] = this.top(x, y);
    const th = (x, y, z) => { const q = x < 0 || y < 0 || x >= this.w || y >= this.h ? -99 : T[y * this.w + x]; return Math.abs(q - z) < 7 ? q : z; };
    const G = (x, y, z) => this.get(Math.round(x), Math.round(y), Math.round(z));
    const face = (x, y, z) => { if (this.get(x, y + 1, z)) { for (let k = 1; k < 6; k++) if (!this.get(x, y + 1 + k, z)) return k; return 6; } for (let k = 0; k < 6; k++) if (this.get(x, y - k, z)) return -k; return -6; };
    for (let z = 0; z < this.d; z++) for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const i = this.ix(x, y, z); let m = this.m[i]; if (!m) continue;
      const up = !this.get(x, y, z + 1), so = !this.get(x, y + 1, z); if (!up && !so && this.get(x - 1, y, z) && this.get(x + 1, y, z) && this.get(x, y - 1, z)) continue;   // 속은 비움
      if (m === RAW) { v.put(x, y, z, this.raw.get(i)); continue; }
      if (cool && m === MAPLE) m = PINE;
      let nx, ny, nz; const wall = !up;
      if (wall) { nx = -(cl(face(x + 2, y, z), -5, 5) - cl(face(x - 2, y, z), -5, 5)) / 4; ny = 1; nz = 0.12; } else if (m === OBS || m === PAVE || (m === HULL && h(x, y, 1) >= 0 && Math.abs(T[y * this.w + x] - z) < 1 && th(x + 1, y, z) === z && th(x - 1, y, z) === z)) { nx = ny = 0; nz = 1; } else { nx = -(th(x + 1, y, z) - th(x - 1, y, z)) * 0.5; ny = -(th(x, y + 1, z) - th(x, y - 1, z)) * 0.5; nz = 1; }
      const l = Math.hypot(nx, ny, nz), nl = Math.max(0, (nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) / (l * SL)), y0 = wall ? y + 1 : y; let lit = 1;
      if (nl > 0) for (let d = 1.5; d < 70; d++) { const zz = z + 0.7 + d * rise; if (zz > this.d) break; if (G(x + dx * d, y0 + dy * d, zz)) { lit = 0; break; } }
      let sky = 0; for (const [ax, ay] of D8) { if (wall && ay < -0.2) { sky += 0.12; continue; } let mx = 0; for (const e of [0.35, 1, 2.2]) for (const d of [2, 5, 10, 18]) if (G(x + ax * d, y0 + ay * d, z + 0.6 + d * e)) mx = Math.max(mx, e); sky += 1 - mx / Math.sqrt(1 + mx * mx); } sky /= 8;
      let L = 0.16 + 0.62 * sky * (0.62 + 0.38 * nz / l) + 1.12 * nl * lit, st = this.t[i], ramp;
      if (m === SLAB && wall) m = ROCK;
      if (m === ROCK) {
        const bed = z + Math.round(vn(x / 40, y / 40, seed, 80) * 9), b1 = bed % 23, b2 = bed % 9; ramp = cool ? COOL : R.rock0;
        if (wall) { if (b1 === 0) st -= 1.6; else if (b1 === 22) st += 0.9; else if (b2 === 0 && h(x >> 4, Math.floor(bed / 9), 81 + seed) < 0.6) st -= 0.8; if (h(x >> 1, Math.floor(bed / 23), 82 + seed) < 0.1) st -= 0.9; if (h((x + (y >> 3)) >> 4, Math.floor(bed / 23), 83 + seed) < 0.24) st += 0.6; if (vn(x / 6, y / 6, z / 2.6, 85 + seed) > 0.8) { ramp = R.pine0; st += 0.4; } }
      } else if (m === SLAB) { ramp = enc ? R.slab : cool ? COOL : R.rock0; if (vn(x / 7, y / 7, 3, 86 + seed) > (enc ? 0.76 : 0.66)) { ramp = R.pine0; st -= 1.2; } } else if (m === PINE || m === MOSS) { ramp = R.pine0; if (!enc) st += 0.8; } else if (m === HULL) { ramp = R.hull; L *= wall ? 0.95 : 0.78; const g = (x + 3) % 11 === 0 || (wall ? z % 9 === 0 : (y + 5) % 9 === 0); if (g) st -= 0.9; else if (h(Math.floor((x + 3) / 11), Math.floor((wall ? z : y + 5) / 9), 88 + seed) < 0.3) st += 0.5; } else if (m === VIOL) { ramp = R.viol; L = 1.15; } else if (m === BLIGHT) { ramp = R.blight; L *= 0.86; if (vn(x / 11, y / 11, z / 11, 87 + seed) > 0.62) st -= 0.8; } else if (m === MAPLE) ramp = R.maple; else if (m === TILE) { ramp = R.tile; L *= 0.62; } else if (m === RED) { ramp = R.red; st += 0.6; } else if (m === PAVE) ramp = R.pave;
      else if (m === OBS) { ramp = R.obs; L *= wall ? 0.92 : 0.66; if (!wall && lit && (this.get(x - 1, y, z) === 0)) st += 1.6; }
      else { const e = this.top(x, y) - z; if (this.root && z < this.root[1] * 0.7) { v.put(x, y, z, AMB[1]); continue; } v.put(x, y, z, (this.amber ? AMB : R.glow)[wall ? cl((e < 6 ? 4 : e < 16 ? 3 : 2) - (h(x >> 1, 1, 47) < 0.45 ? 2 : 0), 0, 7) : 4]); continue; }
      if (this.dim) L *= 1 - (m === HULL ? 0.42 : m === VIOL ? 0.3 : 0.66) * cl((this.dim[0] - z) / this.dim[1], 0, 1);
      const step = cl(Math.round(0.3 + L * 3.75 + st), 0, 7);
      if (enc) code[i] = 1 + RNO.get(ramp) * 8 + step + ((m === VIOL ? (x * 3 + y * 5 + z * 7) >> 3 & 255 : nl > 0.05 && lit ? 1 : 0) << 8); else { const c1 = this.warm && m === OBS ? WB[cl(Math.round((z / this.warm) * 6), 0, 6)][cl(step + (z > this.warm * 0.3 ? 1 : 0), 0, 7)] : ramp[step]; if (!this.root) v.put(x, y, z, c1); else { const u = cl((z - this.root[0]) / (this.root[1] - this.root[0]), 0, 1), c0 = (m === SLAB ? LAND.slab : LANDOF.get(ramp) || ramp)[step]; v.put(x, y, z, u >= 1 ? c1 : c1.map((q, n) => Math.round(c0[n] + (q - c0[n]) * u))); } }
    }
    return enc ? code : v;
  }
}

export default function karstModels(B) {
  // 부딪히는 기둥 [반지름 px, 높이]: 소·중. 비행 고도(34)보다 높음
  const DIM = [[13, 60], [18, 74]];

  // ---- 부서지는 기둥: 오염이 통째로 바꿔 놓은 검은 육각기둥 다발. 깎일수록 틈의 빛이 늘어나고, 끝에 빛나는 결정
  for (const sz of [0, 1]) {
    // 가운데는 높은 기둥, 둘레는 땅의 육각기둥과 같은 굵기로 점점 낮아지며 언덕에 묻힘 (낮은 둘레는 부딪히지 않는 높이)
    const [r, H0] = DIM[sz], H = H0 - 3, w = Math.ceil(r * 4.4) + 18, c = (w - 1) / 2, s = 11, sy = s * 0.866, v = new Mass(w, w, H + 40), seamAt = [], hot = [];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      let d0 = 1e9, d1 = 1e9, k = null, cx = 0, cy = 0; const b0 = Math.round((y - c) / sy);
      for (let b = b0 - 1; b <= b0 + 1; b++) { const a0 = Math.round((x - c) / s - (b & 1) * 0.5); for (let a = a0 - 1; a <= a0 + 1; a++) { const px = (a + (b & 1) * 0.5) * s + c, py = b * sy + c, d = Math.hypot(px - x, py - y); if (d < d0) { d1 = d0; d0 = d; k = [a, b]; cx = px; cy = py; } else if (d < d1) d1 = d; } }
      const q = Math.hypot(cx - c, cy - c) / r, u = h(k[0], k[1], 41 + sz), core = q <= 1.1; if (q > 2.25 || (!core && h(k[0], k[1], 49 + sz) < (q - 1.2) * 0.62)) continue;
      let z = Math.round(core ? H * (q < 0.3 ? 0.8 : 0.8 - q * (0.14 + 0.36 * u)) : 22 * Math.max(0, 1 - (q - 1) / 1.35) ** 1.5 + 5 * u + 1); const seam = d1 - d0 < 1.7; if (seam) z -= core ? 3 : 1;
      for (let i = 0; i <= z; i++) v.put(x, y, i, OBS, (u - 0.5) * 0.9); if (seam) seamAt.push([x, y, z, q < 0.3 ? 0 : u, core]); else if (q < 0.3) hot.push([x, y, z]);
    }
    for (const [x, y, z, u, core] of seamAt) if (core && u < 0.42) for (let i = 15; i <= z; i++) v.put(x, y, i, GLOW);
    for (const [x, y, z] of hot) for (let i = Math.round(H * 0.4); i <= z; i++) v.put(x, y, i, GLOW);   // 가운데 기둥은 위쪽 절반이 통째로 결정
    // 결정: 가운데에 굵고 긴 것 하나, 어깨에서 비스듬히 뻗는 큰 것 다섯, 둘레에 작은 것. 빠르게 날면서도 뾰족한 윤곽으로 알아봄. 왼쪽 면은 볕을 받아 희고 오른쪽은 짙음
    const spike = (x, y, a, lean, L, R0) => { const z0 = v.top(Math.round(x), Math.round(y)); if (z0 < 0) return; for (let k = -3; k <= L; k++) { const q = R0 * (k < L * 0.62 ? 0.82 + 0.18 * Math.min(1, (k + 3) / (L * 0.4)) : Math.max(0, 1 - (k - L * 0.62) / (L * 0.4))), X = x + Math.cos(a) * k * lean, Y = y + Math.sin(a) * k * lean, n = Math.ceil(q) + 1, tip = k > L * 0.62;
      for (let yy = Math.round(Y) - n; yy <= Math.round(Y) + n; yy++) for (let xx = Math.round(X) - n; xx <= Math.round(X) + n; xx++) { const dx = xx - X, dy = yy - Y; if (Math.abs(dx) * 0.9 + Math.abs(dy) * 0.55 > q + 0.2) continue;
        const f = dx / Math.max(1, q); v.col(xx, yy, z0 + k, f < -0.42 ? AMB[tip ? 6 : 5] : f < -0.12 && q > 2 ? AMB[tip ? 7 : 6] : f < 0.45 ? AMB[tip ? 5 : 4] : AMB[tip ? 3 : 2]); } } };   // 세 면: 볕 받는 왼쪽, 모서리의 흰 줄, 가운데, 그늘진 오른쪽
    const g = sz ? 1.25 : 1; spike(c, c - 1, 1.2, 0.08, 29 * g, 5.4 * g);
    [[2.75, 0.5, 21, 4], [0.35, 0.52, 19, 3.8], [4.5, 0.42, 17, 3.4], [1.9, 0.5, 13, 3.2], [5.5, 0.62, 13, 3]].forEach(([a, lean, L, R1]) => spike(c + Math.cos(a) * r * 0.42, c + Math.sin(a) * r * 0.42, a, lean, L * g, R1 * g));
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.5 + sz, R1 = i % 2 ? r * 0.75 : r * 1.35; spike(c + Math.cos(a) * R1, c + Math.sin(a) * R1, a, 0.45, i % 2 ? 12 : 10, 2.6); }
    v.root = [0, 14]; v.amber = true; v.warm = H * 0.66;
    // 부서지는 부분의 시작(땅과 만나는 밑동)부터 위로 갈수록 서서히 밝아짐: 검은 기둥이 결정의 빛을 머금어 구릿빛 → 황금빛 돌로 바뀜. 어디부터 부딪히는 물체인지 한눈에 갈림
    const src = v.paint(), glow = AMB.slice(5), OB = R.obs;
    const worn = (st) => (q) => (st ? q.skin((x, y, z, col) => { const n = WSTEP.get(col) ?? -1; if (n < 0) return null; const e = Math.abs(((x * 0.9 + z * 0.55 + 6 * h(z >> 4, 1, 45)) % 13) - 6.5), e2 = Math.abs(((x * 0.8 - z * 0.7 + 90 + 5 * h(z >> 3, 2, 46)) % 17) - 8.5); return e < 0.55 * st || (st > 1 && e2 < 0.7) ? (h(x, y, z) < 0.35 ? VEINH : VEIN) : n > 1 && h(x >> 1, y, z >> 1) < 0.07 * st ? WB[0][n - 2] : null; }) : q);
    B.obj({ id: `pilc${sz}`, body: src, paints: [worn(0), worn(1), worn(2)], glow, shadow: 0, light: 2, sway: 0 });
    const w2 = worn(2)(src.clone());
    [0.68, 0.38, 0.13].forEach((k, i) => {   // 무너지는 중간·밑동: 비스듬히 잘리고, 잘린 면은 갓 깨진 밝은 돌, 마지막에 남는 밑동은 빛이 꺼진 검은 돌 (더는 부딪히지 않음)
      const keep = Math.round(H * k), m2 = new Vox(w, w, keep + 6), seed = 300 + sz * 7 + i, lim = (x, y) => Math.round(keep + (x - c) * 0.2 + (h(x >> 1, y >> 1, seed) - 0.5) * 6);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const t = v.top(x, y), l = Math.min(t, lim(x, y), keep + 5); for (let z = 0; z <= l; z++) { const q = w2.get(x, y, z); if (q) m2.put(x, y, z, q); } if (t > l && l >= 0) m2.put(x, y, l, h(x >> 1, y >> 1, seed + 2) < [0.07, 0.05, 0][i] ? VEIN : WB[[4, 3, 0][i]][(i === 2 ? 1 : 3) + Math.floor(h(x >> 1, y >> 1, seed + 3) * 2.99)]); }
      B.obj({ id: `pilc${sz}_f${i}`, body: m2, glow, shadow: 0, light: 2, sway: 0 }); });
  }
  { const ch = new Mass(9, 9, 8); for (let z = 0; z < 7; z++) for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (Math.hypot((x - 4) / 3.7, (y - 4) / 3.3, (z - 3) / 3.2) + (h(x >> 1, y >> 1, z >> 1) - 0.5) * 0.3 < 1) ch.put(x, y, z, OBS, h(x, y, z) < 0.3 ? 1 : 0); B.obj({ id: 'pilchunk', body: ch.paint(), shadow: 0 }); }

  // 튀는 결정 조각(빛남), 육각기둥 토막, 광석 속에서 나오는 수리 결정(금빛: 줍는 것)
  { const v = new Vox(7, 5, 5); for (let x = 0; x < 7; x++) { const r = 1.9 * (1 - Math.abs(x - 2.4) / 4.8); for (let z = 0; z < 5; z++) for (let y = 0; y < 5; y++) if (Math.abs(y - 2) + Math.abs(z - 2) <= r) v.put(x, y, z, AMB[z > 2 ? 6 : y < 2 ? 4 : 3]); } B.obj({ id: 'kshard', body: v, glow: AMB.slice(3), shadow: 0 }); }
  // 광석 둘레를 떠도는 결정 조각: 비스듬히 선 뾰족한 조각
  { const v = new Vox(11, 9, 15); for (let z = 0; z < 15; z++) { const q = 2.7 * (z < 5 ? 0.25 + z * 0.15 : Math.max(0, 1 - (z - 5) / 10)), ox = 3.6 + z * 0.22; for (let y = 0; y < 9; y++) for (let x = 0; x < 11; x++) { const dx = x - ox; if (Math.abs(dx) * 0.9 + Math.abs(y - 4) * 0.7 <= q + 0.15) v.put(x, y, z, dx < -q * 0.3 ? AMB[6] : dx < q * 0.4 ? AMB[4] : AMB[2]); } } B.obj({ id: 'korb', body: v, glow: AMB.slice(4), shadow: 0 }); }
  { const v = new Mass(15, 11, 9); for (let z = 0; z < 9; z++) for (let y = 0; y < 11; y++) for (let x = 0; x < 15; x++) { const a = Math.abs(y - 5), b = Math.abs(z - 4), cut = 7 + Math.round((h(y >> 1, z >> 1, 98) - 0.5) * 4); if (a <= 3.9 && a * 0.5 + b * 0.94 <= 3.9 && Math.abs(x - 7) < cut) v.put(x, y, z, OBS, x < 2 || x > 12 ? 1 : 0); } for (let x = 1; x < 14; x++) { v.put(x, 9, 4, GLOW); v.put(x, 5, 8, GLOW); } v.amber = true; B.obj({ id: 'kslab', body: v.paint(), glow: AMB.slice(2), shadow: 0 }); }
  { const v = new Vox(9, 9, 13), C = ['#8a4a12', '#d8871e', '#ffc23e', '#ffe48a', '#fffbe0'].map(hex); for (let z = 0; z < 13; z++) { const r = z < 5 ? 1 + z * 0.8 : 4.2 * (1 - (z - 5) / 8.4); for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const q = Math.abs(x - 4) + Math.abs(y - 4); if (q <= r) v.put(x, y, z, C[x - y < -1 ? 4 : x - y < 1 ? 3 : x - y < 3 ? 2 : 1]); } } B.obj({ id: 'kcore', body: v, glow: C.slice(1), shadow: 0 }); }

  // ---- 절집: 붉은 벽에 등불 켜진 창, 귀가 들린 기와 지붕, 금빛 꼭지
  const roof = (v, cx, cy, z, hw, hi, hgt) => {   // 처마 hw 에서 안쪽 hi 까지 오목하게 올라가는 지붕
    for (let y = -hw; y <= hw; y++) for (let x = -hw; x <= hw; x++) { const m = Math.max(Math.abs(x), Math.abs(y)), diag = Math.abs(Math.abs(x) - Math.abs(y)) < 1, u = cl((hw - m) / Math.max(1, hw - hi), 0, 1), lift = Math.min(Math.abs(x), Math.abs(y)) > hw - 3 ? 1 : 0, t = Math.round(hgt * u ** 1.5) + (m >= hw - 1 ? lift : 0); for (let k = 0; k <= t; k++) v.put(cx + x, cy + y, z + k, TILE, diag ? 1 : (Math.abs(x) > Math.abs(y) ? y : x) % 2 ? -0.35 : 0.15); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) v.col(cx + a * hw, cy + b * hw, z + 2, GOLD);
  };
  const pavilion = (v, cx, cy, z, hw) => {
    for (let y = -hw + 1; y < hw; y++) for (let x = -hw + 1; x < hw; x++) { v.put(cx + x, cy + y, z, PAVE, -0.6); v.put(cx + x, cy + y, z + 1, PAVE); }
    for (const a of [-1, 0, 1]) for (const b of [-1, 1]) if (a || hw > 6) for (let k = 2; k < 8; k++) v.put(cx + a * (hw - 2), cy + b * (hw - 2), z + k, RED, 0.6);
    v.col(cx, cy, z + 2, LAMP); v.col(cx, cy, z + 3, LAMP); roof(v, cx, cy, z + 8, hw + 1, 1, 5); v.col(cx, cy, z + 14, GOLD); v.col(cx, cy, z + 15, GOLD);
  };
  { const v = new Mass(23, 23, 18); pavilion(v, 11, 11, 0, 8); B.obj({ id: 'kpav', body: v.paint(), glow: [LAMP], shadow: 0, light: 2 }); }
  { const v = new Mass(27, 27, 30), c = 13; let z = 0;   // 삼층탑 (높이 30 아래: 기체가 늘 위로 지나감): 층마다 좁아지고, 처마가 벽보다 넓게 드리움
    for (let k = 0; k < 2; k++) for (let y = 3 + k; y < 24 - k; y++) for (let x = 3 + k; x < 24 - k; x++) v.put(x, y, k, PAVE, k ? 0 : -0.5); z = 2;
    [[6, 11, 5], [4, 8, 4], [2, 5, 4]].forEach(([hw, rw, wh], t, A) => { for (let k = 0; k < wh; k++) for (let y = -hw; y <= hw; y++) for (let x = -hw; x <= hw; x++) { const out = Math.max(Math.abs(x), Math.abs(y)) === hw; if (out && y === hw && k > 0 && k < wh - 1 && (Math.abs(x) % 3 === (hw % 3 === 0 ? 1 : 0)) && Math.abs(x) < hw) v.col(c + x, c + y, z + k, LAMP); else v.put(c + x, c + y, z + k, RED, k === wh - 1 ? -1 : out && Math.abs(x) === hw ? 0.8 : 0.2); }
      z += wh; roof(v, c, c, z, rw, A[t + 1] ? A[t + 1][0] : 0, 3); z += 3; });
    for (let k = 1; k < 5; k++) v.col(c, c, z + k, GOLD); B.obj({ id: 'kpagoda', body: v.paint(), glow: [LAMP], shadow: 0, light: 2 }); }
  { const v = new Mass(7, 7, 10); for (let k = 0; k < 4; k++) for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) if (!k || (x === 3 && y === 3)) v.put(x, y, k, PAVE); for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) for (const k of [4, 5]) v.col(x, y, k, LAMP); for (let y = 1; y < 6; y++) for (let x = 1; x < 6; x++) v.put(x, y, 6, PAVE, -0.4); for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) v.put(x, y, 7, PAVE); v.put(3, 3, 8, PAVE);
    B.obj({ id: 'klantern', body: v.paint(), glow: [LAMP], shadow: 0 }); }

  // ---- 산꼭대기 (반지름 30, 높이 92): 바늘처럼 가는 기둥 여섯이 한 덩어리로 솟고, 앞쪽 턱에서 폭포가 두 단으로 떨어짐. 물이 닿는 발치는 늘 (가운데-4, 가운데+34)
  const WATER = R.water.slice(3, 8), WF = [WATER[1], WATER[2], WATER[3], WATER[4]];
  [['A', 501, false], ['B', 547, true]].forEach(([nm, sd, pav]) => {
    const w = 111, c = 55, v = new Mass(w, w, 112), P = [[-9, -12, 13, 92], [7, -17, 11, 78], [-21, -4, 10, 62], [18, -7, 10.5, 66], [-20, 9, 8, 40], [2, -2, 12, 70]];
    // 둘레의 낮은 기둥: 땅의 돌기둥처럼 꼭대기가 평평하고, 바깥으로 갈수록 낮아져 들린 땅으로 이어짐 (물이 떨어지는 앞은 비움)
    for (let n = 0; n < 17; n++) { const a = n * 0.37 + h(sd, n, 61) * 0.25 + 2.2, d = n % 2 ? 31 + 4 * h(sd, n, 62) : 40 + 6 * h(sd, n, 62), x = Math.cos(a) * d, y = Math.sin(a) * d * 0.95; if (y > 8 && x > -24 && x < 15) continue; v.column(c + x, c + y, 6.5 + 4 * h(sd, n, 63), Math.round(n % 2 ? 19 + 11 * h(sd, n, 64) : 6 + 8 * h(sd, n, 64)), sd + 200 + n * 7, { flat: true }); }
    P.forEach(([x, y, r, H], k) => v.column(c + x * (pav && k < 4 ? -1 : 1), c + y, r, Math.round(H + (h(sd, k, 1) - 0.5) * 8), sd + k * 13, { flat: k === 1 || k === 3 || k === 4 }));
    const XC = c - 4, HF = [3, 5], Y1 = c + 20, Y2 = c + 34, Z1 = 52, Z2 = 22;
    // 물길이 앉는 턱: 두 단의 바위 단상. 양 볼이 물보다 조금 앞으로 나옴
    for (let x = XC - 14; x <= XC + 13; x++) for (let y = c - 4; y <= Y2 + 1; y++) { const ax = Math.abs(x - XC), k1 = ax <= HF[0], k2 = ax <= HF[1], j = Math.round(2.4 * h(x >> 2, 1, sd)), a = ax < 11 - j * 0.6 && y <= Y1 + (k1 ? -1 : 2 - (ax > 8 ? 4 : 0)), b = ax < 14 - j && y <= Y2 + (k2 ? -1 : 1 - (ax > 9 ? 5 + j : 0));
      const z = a ? Z1 - 1 + (k1 ? 0 : 1 + j) : b ? Z2 - 1 + (k2 ? 0 : 1 + j) : -1; for (let q = v.top(x, y) + 1; q <= z; q++) v.put(x, y, q, q === z ? SLAB : ROCK, (h(x >> 2, y >> 3, sd + 3) - 0.5) * 0.6); if (k1 && y > c + 4) for (let q = Math.max(z + 1, a ? Z1 : Z2); q < 112; q++) v.del(x, y, q); }
    if (pav) { v.column(c + 20, c + 12, 11, 30, sd + 90, { flat: true }); pavilion(v, c + 20, c + 12, 31, 7); } else { v.column(c + 20, c + 11, 9, 44, sd + 91); v.crown(c + 20, c + 11, 4.4, 10, MAPLE, sd + 5); v.crown(c + 15, c + 15, 3.4, 8, PINE, sd + 6); }
    for (let i = 0; i < 130; i++) { const x = c + (h(sd, i, 31) - 0.5) * 98, y = c - 8 + (h(sd, i, 32) - 0.5) * 84, q = v.top(Math.round(x), Math.round(y)); if (q < 5 || v.get(Math.round(x), Math.round(y), q) !== SLAB || Math.abs(x - XC) < 9 && y > c - 2 || (pav && Math.hypot(x - c - 20, y - c - 12) < 13)) continue; v.crown(x, y, 2.6 + 1.9 * h(sd, i, 33), 6 + 5 * h(sd, i, 34), h(sd, i, 35) < 0.1 ? MAPLE : PINE, sd + i); }
    v.root = [0, 52];
    B.obj({ id: 'kpeak' + nm, body: v.paint(sd), glow: pav ? [LAMP] : [], shadow: 0, light: 2, sway: 0 });
    const TIER = [{ zt: Z1, zb: Z2, hf: HF[0], y: Y1, y0: c + 6 }, { zt: Z2, zb: 0, hf: HF[1], y: Y2, y0: Y1 + 1 }];
    const frames = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => { const wv = new Vox(w, w, Z1 + 3), T = f / 8;
      TIER.forEach((q, n) => {
        for (let x = XC - q.hf; x <= XC + q.hf; x++) for (let y = q.y0; y <= q.y; y++) { const k = h(x, y - f, sd + n); wv.put(x, y, q.zt, n && y <= q.y0 + 1 ? WF[k < 0.7 ? 3 : 2] : WF[k < 0.2 ? 2 : k < 0.6 ? 1 : 0]); }   // 턱 위를 흐르는 물
        // 떨어지는 물: 떨어진 시간(깊이의 제곱근)을 따라 무늬가 흐름. 한 바퀴(8장)가 이어지도록 1 주기
        for (let z = q.zb; z < q.zt; z++) { const k = q.zt - z, m = Math.sqrt(k) * 0.62;
          for (let x = XC - q.hf; x <= XC + q.hf; x++) { const ax = Math.abs(x - XC), h0 = h(x, n, sd + 3), p1 = (((m + h(x >> 1, n, sd + 4) * 1.7 - T) % 1) + 1) % 1, p2 = (((m * 2 + h(x, n, sd + 5) - T) % 1) + 1) % 1; if (ax === q.hf && p1 > 0.78) continue;
            const b = (h0 < 0.4 ? 0 : 1) + (p1 < 0.35 ? 1 : 0) + (p2 < 0.3 ? 1 : 0) - (ax === q.hf ? 1 : 0) + (z - q.zb < 4 ? 1 : 0), wc = WF[cl(Math.round(b), 0, 3)]; wv.put(x, q.y, z, wc); wv.put(x, q.y + 1, z, wc); } }   // 두께 2: 화면이 세로로 눌려(0.75) 4줄 중 1줄은 찍히지 않음
        for (let i = 0; i < 6 + n * 3; i++) { const a = h(i, f, sd + n); wv.put(Math.round(XC + (a - 0.5) * 2 * (q.hf + 1.4)), q.y + 2, q.zb + 1 + (h(i, f, sd + 9) < 0.5 ? 0 : 1), WF[a < 0.6 ? 3 : 2]); }
      });
      return wv; });
    B.obj({ id: 'kpeak' + nm + '_w', body: frames, fps: 18, glow: [], shadow: 0, sway: 0 });
  });

  // ---- 납작 그림: 흙먼지·물보라(밝기만 그려 두고 색은 쓸 때 곱함), 적 둘레의 오염(육각판으로 굳은 땅), 구워 둔 땅
  const four = { a: { row: 0, frames: 4, fps: 1, loop: true } };
  B.flat({ id: 'kdust', cells: [[0, 1, 2, 3].map((n) => { const im = new Img(21, 21); for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283 + n, d = k ? 4.6 : 0, r = k ? 4 + 1.6 * h(n, k, 71) : 6.5; for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) { const dx = x - 10 - Math.cos(a) * d, dy = y - 10 - Math.sin(a) * d * 0.85, q = Math.hypot(dx, dy) / r; if (q > 1 || (q > 0.8 && h(x, y, 72 + n) < 0.5)) continue; const g = dx + dy < -r * 0.5 ? 255 : dx + dy > r * 0.6 ? 150 : 205; im.dot(x, y, [g, g, g]); } } return im; })], fw: 21, fh: 21, pivot: [10, 10], anims: four });
  B.flat({ id: 'kspray', cells: [[0, 1, 2, 3].map((n) => { const im = new Img(17, 17); for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) { const dx = x - 8, dy = y - 8, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy * 1.15) / (6.4 + 1.5 * Math.sin(a * 3 + n * 1.7) + Math.sin(a * 5 + n)); if (d > 1.05) continue; if (d > 0.72 && h(x, y, 91 + n) < (d - 0.72) * 2.6) continue; const g = d < 0.45 ? 255 : dy < 0 ? 246 : 222; im.dot(x, y, [g, g, g]); } return im; })], fw: 17, fh: 17, pivot: [8, 8], anims: four });
  { const im = new Img(47, 27); for (let y = 0; y < 27; y++) for (let x = 0; x < 47; x++) { const d = Math.hypot((x - 23) / 23.5, (y - 13) / 13.5); if (d < 1) im.dot(x, y, [14, 32, 52], d < 0.5 ? 0.34 : d < 0.76 ? 0.23 : 0.11); } B.flat({ id: 'kfsh', cells: [[im]], fw: 47, fh: 27, pivot: [23, 13], anims: { a: { row: 0, frames: 1, fps: 1 } } }); }   // 뜬 바위가 땅에 드리운 그림자
  { const W1 = [255, 255, 255], st = [1, 2, 4, 2].map((n) => { const im = new Img(11, 11); for (let k = -n; k <= n; k++) { const e = Math.abs(k) === n && n > 1 ? 0.45 : 1; im.dot(5 + k, 5, W1, e); im.dot(5, 5 + k, W1, e); } return im; });   // 네 갈래 반짝임
    B.flat({ id: 'kglint', cells: [st], fw: 11, fh: 11, pivot: [5, 5], additive: true, glow: true, anims: four });
    const im = new Img(9, 26); for (let y = 0; y < 26; y++) for (let x = 0; x < 9; x++) { const u = Math.abs(x - 6 + y * 0.16) / 1.9, e = Math.sin(Math.PI * (y + 0.5) / 26); if (u < 1) im.dot(x, y, W1, (1 - u) * e); } B.flat({ id: 'kstreak', cells: [[im]], fw: 9, fh: 26, pivot: [4, 13], additive: true, glow: true, anims: { a: { row: 0, frames: 1, fps: 1 } } }); }   // 결정 면을 훑는 비침
  // 뜬 섬 아래의 연출: 함께 떠오른 돌조각 여섯 가지(작은 섬과 같은 옅은 돌 / 큰 섬의 검은 돌), 들어 올리는 힘의 고리, 섬에서 땅으로 내려가는 빛기둥
  { const peb = (id, C) => B.flat({ id, cells: [[0, 1, 2, 3, 4, 5].map((n) => { const im = new Img(15, 13), w = [2.2, 3, 3.8, 4.6, 5.6, 6.6][n], hh = w * (0.62 + 0.2 * h(n, 1, 131)); for (let y = 0; y < 13; y++) for (let x = 0; x < 15; x++) { const dx = x - 7, dy = y - 6, a = Math.atan2(dy, dx), k = Math.floor((a + 3.1416) / 1.047), q = Math.hypot(dx / w, dy / (dy > 0 ? hh * 1.15 : hh)) / (0.82 + 0.26 * h(k, n, 132)); if (q > 1) continue; const s = dy < -hh * 0.3 ? 6 : dx < -w * 0.15 ? 4 : dx > w * 0.35 ? 1 : 2; im.dot(x, y, C[Math.max(0, s - (h(x >> 1, y >> 1, 133 + n) < 0.25 ? 1 : 0))]); } return im; })], fw: 15, fh: 13, pivot: [7, 6], anims: { a: { row: 0, frames: 6, fps: 1, loop: true } } });
    peb('kpebA', ['#2c4256', '#3a5267', '#4a6478', '#5c7788', '#6f8a99', '#829ca8', '#95adb6'].map((q) => [1, 3, 5].map((k) => parseInt(q.slice(k, k + 2), 16)))); peb('kpebB', R.obs);
    const one = { a: { row: 0, frames: 1, fps: 1 } };
    { const im = new Img(97, 41); for (let y = 0; y < 41; y++) for (let x = 0; x < 97; x++) { const d = Math.hypot((x - 48) / 48, (y - 20) / 20), u = 1 - Math.abs(d - 0.9) / 0.1; if (u > 0) im.dot(x, y, [255, 255, 255], u * (y > 20 ? 1 : 0.55)); else if (d < 0.8) im.dot(x, y, [255, 255, 255], 0.1 * d * d); } B.flat({ id: 'kring', cells: [[im]], fw: 97, fh: 41, pivot: [48, 20], additive: true, glow: true, anims: one }); }
    { const im = new Img(81, 64); for (let y = 0; y < 64; y++) for (let x = 0; x < 81; x++) { const w = 17 + y * 0.35, u = Math.abs(x - 40) / w, g = 0.75 + 0.25 * Math.sin(x * 0.9) * Math.sin(x * 0.37 + 1); if (u < 1) im.dot(x, y, [255, 255, 255], (1 - u * u) * g * Math.min(1, y / 8) * (1 - y / 64) * 0.7); } B.flat({ id: 'kbeam', cells: [[im]], fw: 81, fh: 64, pivot: [40, 0], additive: true, glow: true, anims: one }); } }
  // 큰 뜬 섬의 빛기둥: 구덩이의 기기에서 가늘게 솟아 섬 밑으로 갈수록 부드럽게 퍼짐. A = 넓은 빛무리와 그 안을 타고 오르는 가는 결, B = 밝은 심. 위아래 끝은 스러지게 해 어디에도 잘린 자국이 없음
  { const BW = 73, BH = 88, FR = 12, c = (BW - 1) / 2, loop = { a: { row: 0, frames: FR, fps: 1, loop: true } }, end = (y) => { const a = Math.min(1, y / 34), b = Math.min(1, (BH - y) / 10); return a * a * (3 - 2 * a) * b * b * (3 - 2 * b); };
    const make = (id, f) => B.flat({ id, cells: [Array.from({ length: FR }, (_, n) => { const im = new Img(BW, BH); for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const v = f(x - c, y, n / FR) * end(y); if (v > 0.012) im.dot(x, y, [255, 255, 255], Math.min(1, v)); } return im; })], fw: BW, fh: BH, pivot: [c, 0], additive: true, glow: true, anims: loop });
    make('kshaftA', (dx, y, u) => { const w = 7 + 23 * ((BH - y) / BH) ** 1.25, q = dx / w; let v = 0.4 * Math.exp(-q * q * 2.6); for (let k = 0; k < 9; k++) { const p = (k - 4) / 4.6 + 0.05 * Math.sin(k * 2.4), d = Math.abs(dx - p * w), run = (y / BH + u + k * 0.37) % 1, g = Math.exp(-(((run - 0.5) / 0.2) ** 2)); if (d < 1) v += (1 - d) * (0.1 + 0.42 * g) * (1 - 0.6 * Math.abs(p)); } return v; });
    make('kshaftB', (dx, y, u) => { const w = 1.5 + 3.4 * ((BH - y) / BH), q = dx / w; return Math.exp(-q * q) * (0.72 + 0.14 * Math.sin((y / BH + u) * 6.283 * 2)); });
    const im = new Img(85, 35); for (let y = 0; y < 35; y++) for (let x = 0; x < 85; x++) { const d = Math.hypot((x - 42) / 42, (y - 17) / 17); if (d < 1) im.dot(x, y, [255, 255, 255], (1 - d) ** 2.2); } B.flat({ id: 'kpool', cells: [[im]], fw: 85, fh: 35, pivot: [42, 17], additive: true, glow: true, anims: { a: { row: 0, frames: 1, fps: 1 } } }); }
  const TW = 96, TH = 72;
  B.flat({ id: 'taintK', cells: [[0, 1, 2].map((n) => { const im = new Img(TW, TH), s = 13, sy = s * 0.866, id = new Int32Array(TW * TH).fill(-1), sm = new Float32Array(TW * TH);
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const X = x - TW / 2 + n * 4, Y = (y - TH / 2) / 0.75 + n * 3, b0 = Math.floor(Y / sy); let d0 = 1e9, d1 = 1e9, k = 0, q = 0; for (let b = b0 - 1; b <= b0 + 1; b++) { const a0 = Math.floor(X / s - (b & 1) * 0.5); for (let a = a0 - 1; a <= a0 + 1; a++) { const px = (a + (b & 1) * 0.5 + 0.5) * s, py = (b + 0.5) * sy, d = Math.hypot(px - X, py - Y); if (d < d0) { d1 = d0; d0 = d; k = (b + 40) * 100 + a + 40; q = Math.hypot(px - n * 4, py - n * 3) / 44; } else if (d < d1) d1 = d; } }
      if (q + (h(k, n, 95) - 0.5) * 0.5 > 0.86) continue; id[y * TW + x] = k; sm[y * TW + x] = d1 - d0; }
    const at = (x, y) => (x < 0 || y < 0 || x >= TW || y >= TH ? -1 : id[y * TW + x]);
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const k = at(x, y); if (k < 0) continue; const seam = sm[y * TW + x] < 1.7, u = h(k, n, 96), d = Math.hypot((x - TW / 2) / 48, (y - TH / 2) / 36); im.dot(x, y, seam ? (d < 0.62 && h(k >> 1, n, 97) < 0.6 ? R.glow[d < 0.35 ? 4 : 2] : R.obs[0]) : at(x - 2, y) !== k ? R.obs[4] : at(x + 2, y) !== k ? R.obs[1] : R.obs[2 + (u < 0.35 ? 1 : 0)]); }
    return im; })], fw: TW, fh: TH, pivot: [TW / 2, 0], anims: { a: { row: 0, frames: 3, fps: 1, loop: true } } });
  // 철갑 둥지를 두르는 장갑판 여섯 장 (방향마다 따로 칠함: 볕의 방향이 맞게). 위 모서리를 깎은 두꺼운 검은 판이 둥지 쪽으로 기대어 서고, 테두리는 적의 껍데기, 판 가운데에 자홍빛 육각 눈. 남쪽은 낮아 둥지가 들여다보임
  // kplateK = 온전함 / c = 금 감 / x = 부서진 밑동 / _0·_1 = 솟는 중
  for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3, w = 55, c = 27, R0 = 33, H = [21, 17, 21, 28, 31, 28][k], bx = c - Math.cos(a) * R0, by = c - Math.sin(a) * R0;
    const make = (st, cut) => { const v = new Mass(w, w, 40), top = Math.round(H * cut), sink = Math.round(H * (1 - cut));
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - bx, y - by), g = Math.atan2(y - by, x - bx); let u = g - a; u = Math.atan2(Math.sin(u), Math.cos(u)); const U1 = u * R0, au = Math.abs(U1); if (au > 16.6) continue;
        for (let z = 0; z <= top; z++) { const Z = z + sink, m = R0 + 2 - Z * 0.3, th = Z < 4 ? 6.5 : Z < 7 ? 5 : 3.6, o = d - m; if (Math.abs(o) > th) continue;
          const lim = 16.6 - Math.max(0, Z - H * 0.6) * 1.05; if (au > lim) continue;   // 위 모서리를 비스듬히 깎음
          if (st === 'x') { if (z > 3 + 5 * h(x >> 2, y >> 2, 621 + k)) continue; } else if (st === 'c' && (Z > H * 0.62 && U1 > 1 + 5 * h(Z >> 1, k, 623) || h(x >> 1, y >> 1, 627 + (Z >> 2)) < 0.05 && Math.abs(o) > th - 1.5)) continue;   // 한쪽 어깨가 떨어져 나감
          const edge = au > lim - 2.2 || Z >= H - 1, foot = Z < 4, eye = Math.max(Math.abs(U1) * 0.866 + Math.abs(Z - H * 0.5) * 0.5, Math.abs(Z - H * 0.5)), face = Math.abs(o) > th - 1.7, groove = Math.abs(Math.abs(U1) - 8.6) < 0.6;
          const crack = st === 'c' && face && Math.abs(U1 + (Z - H * 0.4) * 0.5 + (h(Z >> 1, k, 625) - 0.5) * 3) < 0.8;
          if (st !== 'x' && face && !foot && (crack || eye < 5.3 && eye > 3.7)) v.put(x, y, z, VIOL, st === 'c' ? (crack ? 1 : -1.6) : 0.8); else v.put(x, y, z, edge && st !== 'x' ? HULL : OBS, edge ? 0.3 : face && (groove || eye <= 3.7) ? -1.4 : foot ? -0.5 : 0.7); } }
      return v.paint(40 + k); };
    for (const [id, st, cut] of [['', 'n', 1], ['c', 'c', 1], ['x', 'x', 1], ['_0', 'n', 0.34], ['_1', 'n', 0.68]]) B.obj({ id: 'kplate' + k + id, body: make(st, cut), glow: st === 'x' ? [] : R.viol.slice(3), shadow: 0, sway: 0 }); }
  // 부양기: 큰 뜬 섬의 가장자리에 박혀 섬을 띄우는 적의 기기 (지상 적 lifter). 세 갈래 집게가 자홍빛 심을 감싸고, 그 둘레를 끊긴 고리가 돎. klift = 켜짐(8장) / kliftX = 부서져 꺼짐
  { const w = 35, c = 17, disc = (v, x, y, r, z0, z1, m, t = 0, r0 = -1) => { const Q = Math.ceil(r); for (let j = -Q; j <= Q; j++) for (let i = -Q; i <= Q; i++) { const d = Math.hypot(i, j); if (d <= r && d > r0) for (let z = z0; z <= z1; z++) v.put(Math.round(x) + i, Math.round(y) + j, z, m, t); } };
    const make = (f, off) => { const v = new Mass(w, w, 30), rot = 0.52;
      disc(v, c, c, 14.5, 0, 2, HULL, -0.6); disc(v, c, c, 13, 3, 4, HULL, 0.4, 8.5); disc(v, c, c, 8.4, 1, 1, off ? OBS : VIOL, off ? -1.6 : 0.4); disc(v, c, c, 4.6, 1, 5, HULL, 0);
      for (let n = 0; n < 3; n++) { const a = rot + n * 2.0944, end = off ? [0.5, 0.86, 0.34][n] : 1; for (let q = 0; q <= end; q += 0.02) { const r = 12.4 + 2.6 * Math.sin(q * 3) - 5.5 * q * q, z = 3 + Math.round(20 * q); disc(v, c + Math.cos(a) * r, c + Math.sin(a) * r, 2.7 - 1.3 * q, z, z + 1, HULL, 0.8); } if (!off) disc(v, c + Math.cos(a) * 9.2, c + Math.sin(a) * 9.2, 1.2, 25, 26, VIOL, 0.6); }
      if (!off) { for (let z = 6; z <= 21; z++) { const u = (z - 6) / 15, r = 3.5 * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.18)); disc(v, c, c, r, z, z, VIOL, u > 0.5 ? 1 : 0); }
        for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - c, y - c), g = (((Math.atan2(y - c, x - c) - f * 0.2618) % 2.0944) + 2.0944) % 2.0944; if (d > 6.2 && d < 9.3 && g < 1.5) for (const z of [13, 14, 15]) v.put(x, y, z, d > 8.2 && z === 14 ? VIOL : HULL, z === 15 ? 1.2 : 0.2); } }
      else for (let n = 0; n < 5; n++) { const a = n * 1.31 + 0.3, r = 3 + 7 * h(n, 5, 77); disc(v, c + Math.cos(a) * r, c + Math.sin(a) * r, 2 + 1.5 * h(n, 6, 77), 3, 5 + Math.round(3 * h(n, 7, 77)), n % 2 ? HULL : OBS, -0.9); }
      return v.paint(31); };
    B.obj({ id: 'klift', body: [0, 1, 2, 3, 4, 5, 6, 7].map((f) => make(f, false)), fps: 14, glow: R.viol.slice(3), shadow: 0, light: 2, sway: 0 }); B.obj({ id: 'kliftX', body: make(0, true), glow: [], shadow: 0, sway: 0 }); }
  { const one = { a: { row: 0, dirs: 1, frames: 3, fps: 1, loop: true } }, F = (n) => fs.readFileSync(new URL('./' + n, import.meta.url));   // 떨어지는 섬 (6장 + 부서진 섬 + 되돌아온 땅), 땅에 지는 그림자
    for (const k of [0, 1, 2]) B.sheetFile('kislef' + k, F('karst-isle-fall' + k + '.png'), { frameW: 288, frameH: 320, pivot: [144, 0], anims: { a: { row: 0, dirs: 1, frames: 8, fps: 1, loop: true } } }); B.sheetFile('kislesh', F('karst-isle-shade.png'), { frameW: 276, frameH: 208, pivot: [138, 0], anims: one }); B.sheetFile('kisled', F('karst-isle-edge.png'), { frameW: 276, frameH: 208, pivot: [138, 0], anims: one, additive: true, glow: true }); }
  // 뜬 섬 (karst-isles.mjs 가 만든 정보 그림): 큰 섬 3장, 작은 바위 3장. 땅처럼 셰이더가 해석함. 큰 섬은 기준점이 위쪽 끝이라 모든 점이 가장 낮은 층에 깔림(기체·부양기가 섬 위쪽 절반에서도 가려지지 않음)
  for (const [id, w, hh, row] of [['kisle', 288, 320, 160], ['kfloat', 56, 96, 36]]) B.sheetFile(id, fs.readFileSync(new URL(id === 'kisle' ? './karst-isles.png' : './karst-floats.png', import.meta.url)), { frameW: w, frameH: hh, pivot: [w / 2, id === 'kisle' ? 0 : row], anims: { a: { row: 0, dirs: 1, frames: 3, fps: 1, loop: true } } });
  // 구워 둔 땅 그림: 256×240 칸 80장 (가로 10, 세로 8). 색이 아니라 정보라 엔진의 바닥 셰이더가 해석함
  { const anims = {}; for (let i = 0; i < 8; i++) anims['r' + i] = { row: i, dirs: 1, frames: 10, fps: 1, loop: true }; B.sheetFile('kground', fs.readFileSync(new URL('./karst-ground.png', import.meta.url)), { frameW: 256, frameH: 240, pivot: [0, 0], anims }); }
}
