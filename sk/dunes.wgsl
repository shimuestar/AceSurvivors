// ================================================================ 새 사막
// 거대 지형과 바위는 미리 구운 그림(sk/art/dune-bake.mjs)이고 색이 아니라 정보임: R = 색 계단 × 8 + 밝기, G = 높이 + 40, B = 모래면 바위까지의 거리(점 × 3).
// 모래는 여기서 사구로 빚어 빛을 계산하고, 바위 둘레에서는 잦아들게 함. 그 위에 움직이는 것을 얹음: 바람에 흐르는 모래, 싱크홀, 물과 타르, 둥지의 오염, 모래 먼지.
// g.ground.y = 스테이지의 분위기 0 협곡(맑은 낮) / 1 묻힌 도시(바랜 먼지빛) / 2 검은 유전(검은 바위) / 3 폭풍의 눈(붉은 저녁)
const DPAL = array<u32, /*DN*/>(/*DPAL*/);
const DBAS = array<u32, 16>(0x14121eu, 0x232030u, 0x353142u, 0x4a4552u, 0x655c62u, 0x847876u, 0xa89b8eu, 0xd0c3adu, 0x1b1726u, 0x2e2938u, 0x453e4bu, 0x60565du, 0x80736fu, 0xa09283u, 0xc2b49cu, 0xe4d8bcu);   // 유전의 검은 바위
const DWAT = array<u32, 8>(0x123c50u, 0x17566bu, 0x1e7583u, 0x2f9797u, 0x55b6a6u, 0x8dd2b8u, 0xc4e8cfu, 0xf2fbecu);
const DTAR = array<u32, 6>(0x0c0912u, 0x15101cu, 0x221a2au, 0x392c3eu, 0x6b5564u, 0xa88d8cu);
const DRSAND: i32 = /*DRSAND*/; const DRLEAF: i32 = /*DRLEAF*/; const DRS: i32 = /*DRS*/;
const DSUN: vec3<f32> = vec3<f32>(-0.716, 0.268, 0.644);
var<private> dph: vec2<f32>; var<private> damp: f32; var<private> dbase: vec2<f32>;
// 사구: 바람(왼쪽 → 오른쪽)을 받는 쪽은 길고 완만하고, 등진 쪽은 짧고 가파름. 큰 사구 위에 작은 사구가 얹힘. 노이즈는 점마다 한 번만 읽고(dune_at) 나머지는 식으로 풂
fn dune_at(w: vec2<f32>, d: f32) {
  let a = pn(w, 320.0, 91); let b = pn(w, 128.0, 92); let c = pn(w, 64.0, 93); let m = pn(w, 512.0, 94) * 0.7 + b * 0.3; dbase = w;
  dph = vec2<f32>((a - 0.5) * 2.7 + (b - 0.5) * 0.95 + (c - 0.5) * 0.24, (b - 0.5) * 1.6 + (c - 0.5) * 0.7); damp = smoothstep(0.32, 0.6, m) * (0.62 + 0.38 * a) * smoothstep(6.0, 84.0, d);
}
fn dune_z(w: vec2<f32>) -> vec4<f32> {   // (높이, 기울기 x, 기울기 y, 큰 사구에서의 차례 0..1)
  let s = fract(vec2<f32>(dot(w, vec2<f32>(16.0, -6.0)), dot(w, vec2<f32>(39.0, -9.0))) / WORLD + dph); let up = s < vec2<f32>(0.8); let q = s / 0.8;
  let h = select((1.0 - s) * 5.0, q * (0.6 + 0.4 * q), up); let g1 = select(vec2<f32>(-5.0), (0.6 + 0.8 * q) / 0.8, up); let on = 3.4 * smoothstep(0.1, 0.5, h.x) * step(s.x, 0.8);
  let k = damp * vec2<f32>(17.0 * g1.x, on * g1.y) / WORLD; return vec4<f32>(damp * (17.0 * h.x + on * h.y), k.x * 16.0 + k.y * 39.0, k.x * -6.0 + k.y * -9.0, s.x);
}
fn dune_mood(c0: vec3<f32>) -> vec3<f32> {
  var c = c0; let m = i32(g.ground.y + 0.5);
  if (m == 1) { let l = dot(c, vec3<f32>(0.32, 0.54, 0.14)); c = mix(c, vec3<f32>(l * 1.05, l * 0.98, l * 0.87), 0.36); }
  else if (m == 2) { let l = dot(c, vec3<f32>(0.32, 0.54, 0.14)); c = mix(c, vec3<f32>(l * 1.02, l * 0.97, l * 0.9), 0.3) * vec3<f32>(0.93, 0.9, 0.89); }
  else if (m == 3) { c = c * vec3<f32>(0.98, 0.77, 0.72) + vec3<f32>(4.0, 0.0, 12.0); }
  return c;
}
fn dune_px(p: vec2<i32>, info: vec2<u32>) -> vec3<f32> {
  let u = kpos(p); let t = g.wind.w; let land = is_land(info); var tx = vec3<i32>(DRSAND * 8, 40, 255); if (land) { tx = vec3<i32>(textureLoad(colour_tex, p, 0).rgb * 255.0 + 0.5); }
  let ramp = tx.r >> 3u; var st = f32(tx.r & 7); var z = f32(tx.g) - 40.0; var w = vec2<f32>(u.x, floor((u.y + z) / g.view.z)); let shut = shade_cast(p, z); var c: vec3<f32>; var bright: vec3<f32>; let bad = creep(w); var k = 0;
  if (ramp == DRSAND) {
    let bits = tx.r & 7; let w0 = sink_warp(vec2<f32>(u.x, (u.y + 0.5) / g.view.z)); var pit = 99.0; var pq = vec2<f32>(0.0); var pf = 0.0; var ph = 0.0;
    for (var i = 0; i < i32(g.ground.z); i++) { let q = wd(w0, vec2<f32>(ex(9 + i * 8), ex(10 + i * 8))); let d = length(q) / max(ex(11 + i * 8), 1.0); if (d < pit) { pit = d; pq = q; pf = ex(12 + i * 8); } }
    dune_at(w0, min(select(84.0, f32(tx.b) / 3.0, land), (pit - 1.0) * 60.0)); let ow = w0; w = ow; for (var i = 0; i < 2; i++) { w.y = ow.y + dune_z(w).x / g.view.z; }   // 솟은 만큼 뒤로 밀린 자리가 보임
    let dz4 = dune_z(w); let h = dz4.x; let gr = dz4.yz;
    let nl = (DSUN.z - dot(gr, DSUN.xy)) / sqrt(1.0 + dot(gr, gr)); st = 5.05 + clamp((nl - 0.644) * 10.0, -3.2, 1.7);
    let s1 = dz4.w; if (s1 < 0.1) { st -= 1.3 * damp * (1.0 - s1 / 0.1); } else if (s1 > 0.775 && s1 < 0.8 && damp > 0.35) { st += 0.8; }   // 사구 발치의 그늘과 볕 받은 능선
    let wide = pn(w, 256.0, 95); st += (wide - 0.5) * 0.9;
    // 바람결: 색이 갈리는 경계에서만 가는 물결 줄로 드러남
    let rp = fract(dot(w, vec2<f32>(0.128, -0.05)) + dph.y * 1.6 + dph.x * 0.7); st += select(-0.03, 0.055, rp < 0.4) * (0.6 + wide);
    let wv = vec2<f32>(dot(w, vec2<f32>(0.94, -0.35)) - t * 46.0, dot(w, vec2<f32>(0.35, 0.94))); let run = vnoise(vec2<f32>(wv.x * 0.16, wv.y), 9.0) * vnoise(vec2<f32>(wv.x * 0.4, wv.y * 0.5) + 77.0, 23.0); if (run > 0.5) { st += 0.75; }   // 땅을 스치며 흘러가는 모래
    st -= f32(bits & 3) * 0.55; if ((bits & 4) != 0 || shut) { st = min(st - 2.0, 3.2); }
    if (pit < 1.3) {   // 싱크홀: 깔때기. 왼쪽 위의 볕이 오른쪽 아래 벽에 듦
      let ds = dot(pq, vec2<f32>(0.94, -0.35)) / max(length(pq), 0.5);
      if (pit > 1.0) { st += (1.3 - pit) * 3.0 * -ds; } else { let sp = sin(atan2(pq.y, pq.x) * 3.0 + log(max(pit, 0.02)) * 5.0 - pf * 1.4); st = 5.0 + ds * (0.8 + 1.4 * (1.0 - pit)) - (1.0 - pit) * 3.4 + sp * 0.55 * (0.4 + 1.0 - pit); if (pit < 0.17) { st = select(-9.0, 0.0, pit > 0.13); } }
    }
    k = i32(floor(st + 0.5)); z = max(h, 0.0); if (k < -4) { c = vec3<f32>(16.0, 8.0, 16.0); bright = c; } else { k = clamp(k, 0, 7); c = hexc(DPAL[DRS * 8 + k]); bright = hexc(DPAL[DRS * 8 + min(k + 2, 7)]); }
  } else if (ramp == DRSAND + 1) {   // 오아시스의 물: 가장자리는 얕고 밝음. 잔물결과 반짝임
    let d = f32(tx.b) / 3.0; let n = vnoise(vec2<f32>(w.x - t * 3.0, w.y * 1.8 + t * 1.4), 13.0) * 0.6 + vnoise(vec2<f32>(w.x + t * 2.0, w.y * 2.4), 6.0) * 0.4; var q = 5.6 - sqrt(d) * 0.62 + (n - 0.5) * 2.2; if (d < 1.6 + n) { q = 6.4; } if (n > 0.76 && d > 4.0) { q += 1.4; } if ((tx.r & 4) != 0 || shut) { q -= 1.5; }
    k = clamp(i32(floor(q + 0.5)), 0, 7); c = hexc(DWAT[k]); bright = hexc(DWAT[min(k + 2, 7)]);
  } else if (ramp == DRSAND + 2) {   // 타르: 검고 느리게 기어가는 윤기, 이따금 부풀어 터지는 거품
    let d = f32(tx.b) / 3.0; let a = vnoise(vec2<f32>(w.x - t * 1.6, w.y * 1.7 + t * 0.9), 34.0); let b = vnoise(vec2<f32>(w.x + a * 40.0, w.y * 2.1 - t * 1.2), 15.0); let r = 1.0 - abs(a * 0.6 + b * 0.4 - 0.5) * 9.0; var q = 1.0 + clamp(r, 0.0, 1.0) * 2.0 - smoothstep(3.0, 18.0, d) * 0.6; if (d < 2.2) { q = 3.2; } if (r > 0.9 && b > 0.5) { q = 4.2; }
    let cell = floor(w / 27.0); let ci = vec2<i32>(i32(cell.x), i32(cell.y)); let bt = t * 0.32 + hash2(ci) * 9.0; let br = fract(bt); let bc = (cell + 0.25 + 0.5 * vec2<f32>(hash2(ci + vec2<i32>(i32(floor(bt)), 5)), hash2(ci + vec2<i32>(9, i32(floor(bt)))))) * 27.0; let bd = length((w - bc) * vec2<f32>(1.0, 0.9)); let brr = 5.0 * smoothstep(0.0, 0.8, br); if (d > 9.0 && hash2(ci + vec2<i32>(3, i32(floor(bt)))) > 0.72 && bd < brr + 0.6) { if (br > 0.86) { q = select(1.0, 3.6, bd > brr - 0.8); } else { q = select(select(1.4, 2.6, w.x < bc.x), 4.4, w.x - bc.x < -brr * 0.3 && w.y < bc.y && bd < brr * 0.7); } }
    if (shut) { q -= 1.0; } k = clamp(i32(floor(q + 0.5)), 0, 5); c = hexc(DTAR[k]); bright = hexc(DTAR[min(k + 2, 5)]) * 1.2;
  } else {
    if (tx.b == 1 && shut) { st -= 2.0; } if (ramp == DRLEAF && tx.b == 1) { let gu = pn(w + vec2<f32>(-t * 26.0, t * 9.0), 64.0, 76); if (gu > 0.62) { st += 1.0; } }
    k = clamp(i32(st), 0, 7); if (ramp < 2 && g.ground.y > 1.5 && g.ground.y < 2.5) { c = hexc(DBAS[ramp * 8 + k]); bright = hexc(DBAS[ramp * 8 + min(k + 2, 7)]); } else { c = hexc(DPAL[ramp * 8 + k]); bright = hexc(DPAL[ramp * 8 + min(k + 2, 7)]); }
  }
  c = dune_mood(c); bright = dune_mood(bright);
  if (bad > 0.0 && ramp != DRSAND + 2) {   // 둥지의 오염
    let q = bad * 1.5 + (vnoise(w, 17.0) * 0.65 + vnoise(w, 5.0) * 0.35 - 0.62) * 0.9;
    if (q > 0.12) { let deep = q > 0.42; let c0 = c; c = hexc(IBAD[clamp(k - select(1, 2, deep), 0, 7)]); if (!deep) { c = mix(c, c0, 0.35); } bright = hexc(IBAD[min(k + 1, 7)]); if (deep && z < 14.0 && isle_vein(w) > 0.965 && vnoise(w, 9.0) > 0.35) { c = mix(vec3<f32>(122.0, 36.0, 128.0), vec3<f32>(232.0, 96.0, 206.0), 0.5 + 0.5 * sin(t * 1.7 - bad * 9.0)); } }
  }
  if (g.ground2.x > 0.0) {   // 바람에 밀려가는 모래 먼지: 낮은 곳에만 깔리고 바위와 건물은 그 위로 솟음
    let mw = vec2<f32>(w.x - t * 30.0, w.y * 2.0 + t * 9.0); let m = pn(mw, 256.0, 31) * 0.52 + pn(mw - vec2<f32>(t * 12.0, 0.0), 80.0, 32) * 0.32 + pn(mw - vec2<f32>(t * 22.0, 0.0), 32.0, 33) * 0.16; let bx = vec2<i32>(u) & vec2<i32>(1); let dz = f32((bx.x ^ bx.y) * 2 + bx.y) * 0.25 + 0.125;
    let a = smoothstep(0.44, 0.74, m) * (1.0 - smoothstep(4.0, 46.0, z)) * g.ground2.x * (1.0 - 0.6 * bad) * select(1.0, 0.45, ramp > DRSAND); c = mix(c, g.ground2.yzw, floor(a * 9.0 + dz) / 9.0); }
  if (g.light.z > 0.5 && isle_rim(p)) { c = vec3<f32>(4.0, 6.0, 12.0); }
  c = halo_on(vec2<f32>(p), c);
  let count = i32(g.grade_add.w); var by = vec3<f32>(0.0); var share = 0.0;
  for (var i = 0; i < count; i++) { let l = g.lights[i]; let d = length(vec3<f32>(wd(w, l.xy), z)) / l.z; if (d >= 1.0) { continue; } let a = floor((1.0 - d) * (1.0 - d) * l.w * 6.0 + 0.5) / 6.0; by += g.light_col[i].rgb * a; share += a; }
  if (share > 0.0) { c = mix(c, bright * (by / share), min(share, 1.0) * 0.6); }
  return min(c, vec3<f32>(255.0));
}
