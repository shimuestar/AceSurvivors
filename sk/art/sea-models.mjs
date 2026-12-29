// '바다와 섬' 테마에만 쓰는 납작한 그림: 지상의 적이 뿌리내린 자국. 점무늬로 흩지 않고 윤곽이 또렷한 얼룩과 끝이 가늘어지는 뿌리로 그려, 섬의 차분한 색면과 어울리게 함
import { Img } from './vox.mjs';
const h3 = (x, y, k) => { let v = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 1274126177); v = Math.imul(v ^ (v >>> 13), 1103515245); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, k) => { const a = Math.floor(x), b = Math.floor(y), s = (t) => t * t * (3 - 2 * t), u = s(x - a), v = s(y - b), m = (p, q, t) => p + (q - p) * t; return m(m(h3(a, b, k), h3(a + 1, b, k), u), m(h3(a, b + 1, k), h3(a + 1, b + 1, k), u), v); };
const hex = (s) => [1, 3, 5].map((k) => parseInt(s.slice(k, k + 2), 16));
export function seaModels(B) {
  const W = 96, H = 72, C = ['#2a1640', '#3a1f50', '#4d2a60', '#6a3f76'].map(hex), loop = (n) => ({ a: { row: 0, frames: n, fps: 1, loop: true } });
  B.flat({ id: 'taintI', cells: [[0, 1, 2].map((v) => {
    const im = new Img(W, H), cx = W / 2, cy = H / 2, on = new Float32Array(W * H).fill(-1);
    const put = (x, y, r, k) => { for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(i - x, j - y) <= r) on[j * W + i] = Math.max(on[j * W + i], k); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dx = (x - cx) / cx, dy = (y - cy) / cy, a = Math.atan2(dy, dx), k = 0.42 + 0.26 * vn(Math.cos(a) * 1.7 + 9, Math.sin(a) * 1.7 + 9, v * 7 + 1) + 0.1 * vn(Math.cos(a) * 4 + 9, Math.sin(a) * 4 + 9, v * 7 + 2) - Math.hypot(dx, dy); if (k > 0) on[y * W + x] = k; }
    for (let i = 0; i < 9; i++) { let a = (i / 9) * 6.283 + h3(i, v, 3) * 0.5, x = cx + Math.cos(a) * 20, y = cy + Math.sin(a) * 15; const L = 13 + h3(i, v, 4) * 13; for (let s = 0; s < L; s++) { a += (h3(i * 31 + s, v, 5) - 0.5) * 0.5; x += Math.cos(a); y += Math.sin(a) * 0.75; put(x, y, Math.max(0.6, 2.3 * (1 - s / L)), 0.03); } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = on[y * W + x]; if (k < 0) continue; const e = y > 0 && on[(y - 1) * W + x] < 0, n = vn(x / 6, y / 4, v + 30); im.dot(x, y, C[e ? 3 : k > 0.34 ? 0 : k > 0.16 ? (n > 0.62 ? 0 : 1) : n > 0.42 ? 2 : 1]); }
    return im; })], fw: W, fh: H, pivot: [W / 2, 0], anims: loop(3) });
  // 바다 위: 뗏목 둘레로 물결을 따라 가로로 늘어진 기름띠
  const w = 88, h = 60, S = ['#1f1838', '#2d2050', '#46306c'].map(hex);
  B.flat({ id: 'taintIS', cells: [[0, 1].map((v) => { const im = new Img(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2)), n = vn(x / 15 + 3, y / 4.2, v + 40) * 0.7 + vn(x / 6, y / 3, v + 50) * 0.3, q = 0.86 - d * 0.95 + (n - 0.5) * 1.1; if (q < 0.36 || d > 0.97) continue; im.dot(x, y, S[q < 0.42 ? 2 : q < 0.72 ? 1 : 0]); } return im; })], fw: w, fh: h, pivot: [w / 2, 0], anims: loop(2) });
}
