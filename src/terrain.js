// 복셀 지형 (시안 B+): 4×4 점 블록마다 높이 단계를 정하고, 한 단계마다 3점씩 솟게 그림 (2.5D).
// 화면 세로줄마다 가까운 줄(아래)부터 먼 줄(위)로 올라가며 블록 윗면과 앞(남쪽) 옆면을 칠함.
// 색은 64×64 점 조각 단위로 처음 보일 때 만들어 둠. 외계 군락(보라)은 둥지 상태에 따라 그릴 때 입힘.
(function () {
  'use strict';
  const U = window.U;
  const T2 = window.T2 = { ready: false };
  const VB = 4, VK = 3, MAXL = 12, CH = 64;
  T2.VK = VK; T2.MAXL = MAXL;
  const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const clamp = U.clamp;
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
  const bay = (x, y) => BAY[(y & 3) * 4 + (x & 3)];
  const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const RAMP = {
    water: ['#050f26', '#081a3a', '#0b2550', '#0f3166', '#143f7c', '#1b5090', '#2464a4', '#3079b5', '#4492c4', '#5eaccf', '#80c6d8'],
    sand: ['#9c7e4e', '#b59563', '#c9aa74', '#dbbf88', '#e9d29e', '#f3e2b6'],
    grass: ['#1d3a1c', '#264a22', '#305c28', '#3c6e2e', '#4a8134', '#5b9539', '#71a943', '#8cbc52'],
    forest: ['#0f2416', '#15301b', '#1c3d21', '#244b27', '#2d5a2e', '#376a35'],
    rock: ['#2e2f30', '#3d3e3d', '#4e4e4a', '#626057', '#797565', '#928b75'],
    creep: ['#12051a', '#1e0a28', '#2c0f38', '#3d1449', '#511a5c', '#66216f', '#7c2a83']
  };
  const RC = {}; for (const k in RAMP) RC[k] = RAMP[k].map(hex);
  const RM = [RC.water, RC.sand, RC.grass, RC.forest, RC.rock];
  const SEA = 0.535;   // world.js 의 W.LAND

  let s = 2, BW = 0, NPX = 0, blvl = null, bkind = null, seed = 0, chunks = new Map(), img = null;
  // 구름 그림자·높은 구름 (반복 무늬)
  const CT = 384; let cloudShadow = null, cloudHigh = null;

  T2.init = function (px) {
    const W = window.W, S = window.CFG.world.size;
    s = px; seed = W.seed; NPX = Math.ceil(S / s); BW = Math.ceil(NPX / VB);
    blvl = new Uint8Array(BW * BW); bkind = new Uint8Array(BW * BW); chunks = new Map();
    for (let by = 0; by < BW; by++) for (let bx = 0; bx < BW; bx++) {
      const h = W.height((bx * VB + 2) * s, (by * VB + 2) * s), water = h < SEA;
      blvl[by * BW + bx] = water ? 0 : clamp(1 + Math.floor((h - SEA) / 0.026), 1, MAXL);
      bkind[by * BW + bx] = water ? 0 : h < 0.555 ? 1 : h < 0.66 ? 2 : h < 0.75 ? 3 : 4;
    }
    if (!cloudShadow) {
      const mk = () => { const c = document.createElement('canvas'); c.width = c.height = CT; return c; };
      cloudShadow = mk(); cloudHigh = mk();
      for (const [cv, high] of [[cloudShadow, false], [cloudHigh, true]]) {
        const g = cv.getContext('2d'), im = g.createImageData(CT, CT), d = im.data, o = high ? 900 : 0;
        // 반복되게: 주기 안에서 감싸는 값 노이즈
        const per = (x, y, cells, sd) => { const k = cells / CT, fx = x * k, fy = y * k, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), w = (a) => ((a % cells) + cells) % cells;
          const a = hash(w(x0), w(y0), sd), b = hash(w(x0 + 1), w(y0), sd), c = hash(w(x0), w(y0 + 1), sd), e = hash(w(x0 + 1), w(y0 + 1), sd); return U.lerp(U.lerp(a, b, sx), U.lerp(c, e, sx), sy); };
        for (let y = 0; y < CT; y++) for (let x = 0; x < CT; x++) {
          const v = per(x, y, 6, 5 + o) * 0.6 + per(x, y, 18, 9 + o) * 0.3 + per(x, y, 48, 13 + o) * 0.1, a = clamp((v - (high ? 0.6 : 0.55)) * 5, 0, 1);
          if (a <= bay(x, y) * 0.9 + 0.05) continue;
          const j = (y * CT + x) * 4;
          if (high) { const l = 200 + a * 50; d[j] = l; d[j + 1] = l + 4; d[j + 2] = 255; d[j + 3] = 255; } else { d[j] = 8; d[j + 1] = 14; d[j + 2] = 34; d[j + 3] = 255; }
        }
        g.putImageData(im, 0, 0);
      }
    }
    T2.ready = true;
  };

  const lvlAt = (gx, gy) => { if (gx < 0 || gy < 0 || gx >= NPX || gy >= NPX) return 0; return blvl[(gy >> 2) * BW + (gx >> 2)]; };
  // 월드 좌표 (x, y) 의 땅이 솟은 점 수 (지상 객체를 그 위에 올려 그릴 때)
  T2.lift = (x, y) => lvlAt(Math.floor(x / s), Math.floor(y / s)) * VK;

  // 조각(64×64 점)의 윗면·옆면 색과 물 표시
  function chunk(cx, cy) {
    const key = cx * 65536 + cy;
    let c = chunks.get(key); if (c) return c;
    const W = window.W, top = new Uint8ClampedArray(CH * CH * 3), side = new Uint8ClampedArray(CH * CH * 3), mask = new Uint8Array(CH * CH);
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
      const gx = cx * CH + i, gy = cy * CH + j, n = j * CH + i, c3 = n * 3, wx = (gx + 0.5) * s, wy = (gy + 0.5) * s;
      const inside = gx >= 0 && gy >= 0 && gx < NPX && gy < NPX, L = lvlAt(gx, gy);
      let col;
      if (L === 0) {
        const h = inside ? W.height(wx, wy) : 0.3;
        col = RC.water[clamp(Math.floor(clamp((h - 0.3) / 0.235, 0, 1) * (RC.water.length - 1) + 0.25 + bay(gx, gy) * 0.5), 0, RC.water.length - 1)];
        mask[n] = h > SEA - 0.014 ? 2 : 1;
        if (!inside) col = col.map((v) => v * 0.7);
      } else {
        const k = bkind[(gy >> 2) * BW + (gx >> 2)], ramp = RM[k], blockN = hash(gx >> 2, gy >> 2, 7), det = U.noise(wx / 26, wy / 26, seed + 77);
        let t = k === 2 ? 0.25 + L * 0.06 + blockN * 0.2 + (det - 0.5) * 0.5 : k === 3 ? 0.3 + det * 0.6 + blockN * 0.15 : k === 4 ? 0.3 + L * 0.04 + det * 0.4 : 0.35 + blockN * 0.3 + (det - 0.5) * 0.4;
        if (k === 2 && hash(gx, gy, 2) > 0.86) t += 0.18;
        col = ramp[clamp(Math.round(t * (ramp.length - 1)), 0, ramp.length - 1)];
        const lift = 0.86 + L * 0.022; col = col.map((v) => v * lift);
        // 블록 가장자리: 빛 쪽(위·왼쪽)으로 낮은 이웃이 있으면 밝은 테, 반대쪽이면 어두운 테
        if (lvlAt(gx, gy - 1) < L) col = col.map((v) => v * 1.28 + 10);
        else if (lvlAt(gx - 1, gy) < L) col = col.map((v) => v * 1.12 + 4);
        else if (lvlAt(gx + 1, gy) < L) col = col.map((v) => v * 0.82);
      }
      top[c3] = col[0]; top[c3 + 1] = col[1]; top[c3 + 2] = col[2];
      side[c3] = col[0] * 0.5; side[c3 + 1] = col[1] * 0.52; side[c3 + 2] = col[2] * 0.62 + 6;
    }
    c = { top, side, mask };
    if (chunks.size > 900) chunks.clear();   // 너무 많이 쌓이면 비움 (다시 보일 때 새로 만듦)
    chunks.set(key, c);
    return c;
  }

  // ox, oy: 화면 왼쪽 위 점의 지형 점 좌표. creeps: [[점x, 점y, 점반경, k]]
  const EDGE = new Float32Array(64 * 64); for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) EDGE[j * 64 + i] = U.noise(i / 6, j / 6, 4242) * 2 - 1;
  T2.draw = function (g, ox, oy, LW, LH, t, bgk, creeps) {
    creeps = creeps.filter((c) => c[0] + c[2] > ox - 4 && c[0] - c[2] < ox + LW + 4 && c[1] + c[2] > oy - 4 && c[1] - c[2] < oy + LH + 40).map((c) => c.concat([EDGE]));
    if (!img || img.width !== LW || img.height !== LH) img = g.createImageData(LW, LH);
    const d = img.data, ML = MAXL * VK, pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    const sat = 0.22 + 0.78 * bgk, dim = 0.6 + 0.4 * bgk, mix = 0.22 * (1 - bgk), TR = 16, TG = 24, TB = 40;
    const CR = RC.creep;
    for (let x = 0; x < LW; x++) {
      const gx = x + ox, ccx = Math.floor(gx / CH), li = gx - ccx * CH;
      let ybuf = LH, ch = null, chy = 1e9;
      for (let r = LH - 1 + ML; r >= 0 && ybuf > 0; r--) {
        const gy = oy + r, L = lvlAt(gx, gy), top = r - L * VK;
        if (top >= ybuf) continue;
        const ccy = Math.floor(gy / CH); if (ccy !== chy) { ch = chunk(ccx, ccy); chy = ccy; }
        const n = (gy - ccy * CH) * CH + li, c3 = n * 3;
        // 외계 군락
        let cf = 0;
        for (let i = 0; i < creeps.length; i++) { const c = creeps[i], dx = gx - c[0], dy = gy - c[1], rr = c[2] * (0.6 + 0.4 * c[3]) * (0.9 + 0.12 * bay(gx, gy) + 0.08 * c[4][((gx >> 2) & 63) + ((gy >> 2) & 63) * 64]); if (dx * dx + dy * dy < rr * rr) { const f = c[3] * (1 - Math.sqrt(dx * dx + dy * dy) / rr); if (f > cf) cf = f; } }
        for (let yy = Math.max(top, 0); yy < ybuf && yy < LH; yy++) {
          const q = (yy * LW + x) * 4;
          let cr, cg, cb;
          if (yy === top) {
            cr = ch.top[c3]; cg = ch.top[c3 + 1]; cb = ch.top[c3 + 2];
            if (L === 0) {   // 물결·해안 거품
              const m = ch.mask[n];
              if (m === 2) { const f = Math.sin(gx * 0.18 + gy * 0.11 + t * 2.6) + Math.sin(gx * 0.07 - t * 1.3); if (f > 1.15 - bay(gx, gy) * 0.6) { cr = 214; cg = 240; cb = 250; } }
              else { const f = Math.sin(gx * 0.09 + Math.sin(gy * 0.05 + t * 0.6) * 2.2 + t * 1.1) * Math.sin(gy * 0.13 - t * 0.8); if (f > 0.93 && bay(gx, gy) < 0.5) { cr = cr * 0.4 + 72; cg = cg * 0.4 + 114; cb = cb * 0.4 + 138; } }
            }
            if (cf > 0.02) {
              const c = CR[clamp(Math.floor(cf * 9 + bay(gx, gy) * 1.5), 0, CR.length - 1)], a = clamp(cf * 5, 0, 1);
              cr += (c[0] - cr) * a; cg += (c[1] - cg) * a; cb += (c[2] - cb) * a;
              if (cf > 0.15 && Math.abs(Math.sin(gx * 0.11 + Math.sin(gy * 0.05) * 3 + hash(gx >> 4, gy >> 4, 9) * 9)) < 0.07 + cf * 0.06) { const pk = pulse * (0.4 + 0.6 * bgk); cr = 140 + (236 - 140) * pk; cg = 52 + (120 - 52) * pk; cb = 150 + (246 - 150) * pk; }
            }
          } else {
            let k = (yy - top) % VK === 0 ? 0.8 : 1;   // 한 단계마다 이음매
            if (ybuf - yy <= 2) k *= 0.72;              // 바닥 쪽 그늘
            cr = ch.side[c3] * k; cg = ch.side[c3 + 1] * k; cb = ch.side[c3 + 2] * k;
            if (cf > 0.02) { const a = clamp(cf * 5, 0, 1) * 0.7; cr += (40 - cr) * a; cg += (14 - cg) * a; cb += (56 - cb) * a; }
          }
          const l = cr * 0.3 + cg * 0.55 + cb * 0.15;
          cr = (l + (cr - l) * sat) * dim; cg = (l + (cg - l) * sat) * dim; cb = (l + (cb - l) * sat) * dim;
          d[q] = cr + (TR - cr) * mix; d[q + 1] = cg + (TG - cg) * mix; d[q + 2] = cb + (TB - cb) * mix; d[q + 3] = 255;
        }
        ybuf = top;
      }
    }
    g.putImageData(img, 0, 0);
  };

  // 구름 그림자(땅 위로 흐름)와 높은 구름(화면 앞을 빠르게 지나감)
  T2.clouds = function (g, ox, oy, LW, LH, t, high) {
    const w = (v) => ((v % CT) + CT) % CT;
    g.globalAlpha = high ? 0.16 : 0.24;
    const cx = high ? w(Math.round(ox * 1.5 - t * 22)) : w(Math.round(ox + t * 9)), cy = high ? w(Math.round(oy * 1.5 + t * 6)) : w(Math.round(oy + t * 4));
    for (let a = -1; a <= Math.ceil(LW / CT) + 1; a++) for (let b = -1; b <= Math.ceil(LH / CT) + 1; b++) g.drawImage(high ? cloudHigh : cloudShadow, a * CT - cx, b * CT - cy);
    g.globalAlpha = 1;
  };
})();
