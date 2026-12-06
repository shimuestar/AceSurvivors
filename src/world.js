// 지형: 노이즈로 만든 섬과 바다. 지상 객체는 땅/바다 어디에 있는지 여기서 판정합니다.
(function () {
  'use strict';
  const U = window.U;
  const W = window.W = { canvas: null, seed: 0 };

  W.height = (x, y) =>
    U.noise(x / 720, y / 720, W.seed) * 0.62 +
    U.noise(x / 260, y / 260, W.seed + 11) * 0.28 +
    U.noise(x / 90, y / 90, W.seed + 23) * 0.10;

  W.LAND = 0.535;
  W.isLand = (x, y) => W.height(x, y) > W.LAND;

  function color(h) {
    if (h < 0.44) return '#1b56a8';
    if (h < 0.49) return '#2168bf';
    if (h < 0.52) return '#2f80d4';
    if (h < W.LAND) return '#58a9e3';
    if (h < 0.555) return '#e3d09b';
    if (h < 0.62) return '#57b24d';
    if (h < 0.69) return '#3f9642';
    if (h < 0.75) return '#2f7a3a';
    return '#8b8e86';
  }

  W.init = (seed) => {
    const C = window.CFG.world;
    W.seed = seed;
    const n = Math.ceil(C.size / C.cell);
    const cv = document.createElement('canvas');
    cv.width = n; cv.height = n;
    const ctx = cv.getContext('2d');
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = color(W.height((i + 0.5) * C.cell, (j + 0.5) * C.cell));
        ctx.fillRect(i, j, 1, 1);
      }
    }
    W.canvas = cv;
  };
})();
