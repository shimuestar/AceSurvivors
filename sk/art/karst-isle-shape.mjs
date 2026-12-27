// 석림의 큰 뜬 섬: 땅에서 통째로 뜯겨 올라간 덩어리. 섬(karst-isles.mjs)과 뜯긴 자리(karst-bake.mjs)가 같은 윤곽을 씀
export const LIFT = 84;                       // 섬이 떠오른 높이 px
export const PIT_DY = Math.round(LIFT / 0.75);   // 화면에서 섬 윗면이 놓인 자리와, 그 섬이 뜯겨 나온 구덩이의 남북 거리 px (세로 0.75배 화면)
const hh = (x, y, s) => { let q = Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(y | 0, 0x85ebca77) ^ Math.imul(s | 0, 0x27d4eb2f); q = Math.imul(q ^ (q >>> 15), 0x2c1b3c6d); q = Math.imul(q ^ (q >>> 12), 0x297a2d39); return ((q ^ (q >>> 15)) >>> 0) / 4294967296; };
// 섬 k 의 방향 a 에서 가장자리까지의 거리 px: 크게 일그러진 둥근 땅에 기둥 모양 모서리가 들쭉날쭉
export function rim(k, a, R) {
  const n = 23 + k * 2, s = ((a / 6.283185 + 2) % 1) * n, i = Math.floor(s), rib = Math.abs(s - i - 0.5) * 2;
  return R * (0.9 + 0.09 * Math.cos(a * 2 + k * 2.1) + 0.055 * Math.cos(a * 3 + k * 1.3 + 1) + (hh(i, k, 901) - 0.5) * 0.13 - (rib > 0.8 ? 0.035 : 0));
}
