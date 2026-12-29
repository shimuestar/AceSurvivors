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
const DSND = array<u32, 8>(0x4e2a3cu, 0x7a4138u, 0x9c5637u, 0xc07a48u, 0xdd9f5du, 0xedb873u, 0xf7cf92u, 0xfee7bau);   // 모래: 그늘의 적갈색 → 볕의 황금빛
// 사구: 바람(왼쪽 → 오른쪽)을 받는 쪽은 길고 완만하고, 등진 쪽은 짧고 가파름. 큰 사구(간격 약 95점) 위와 평지에 작은 사구(약 37점)가 얹힘.
// 노이즈는 점마다 한 번만 읽고(dune_at) 그 자리의 물결 방향까지 구해 두면, 둘레의 높이와 기울기는 식으로 풀림
var<private> dph: vec2<f32>; var<private> damp: vec2<f32>; var<private> dbase: vec2<f32>; var<private> dk1: vec2<f32>; var<private> dk2: vec2<f32>; var<private> dcut: vec2<f32>;
fn dwarp(w: vec2<f32>) -> vec2<f32> { let a = pn(w, 320.0, 91); let b = pn(w, 128.0, 92); return vec2<f32>((a - 0.5) * 3.4 + (b - 0.5) * 1.35, (a - 0.5) * 2.2 + (b - 0.5) * 2.6); }
fn dune_at(w: vec2<f32>, d: f32) {
  let q = dwarp(w); let gx = (dwarp(w + vec2<f32>(8.0, 0.0)) - q) / 8.0; let gy = (dwarp(w + vec2<f32>(0.0, 8.0)) - q) / 8.0; let c = pn(w, 64.0, 93) - 0.5; let rn = pn(w, 320.0, 96); let m = pn(w, 256.0, 94); dbase = w;
  let k1 = vec2<f32>(25.0, -9.0) / WORLD; let k2 = select(vec2<f32>(48.0, -50.0), vec2<f32>(66.0, -21.0), rn < 0.5) / WORLD;   // 작은 사구는 지역마다 방향이 다름
  dph = vec2<f32>(dot(w, k1), dot(w, k2)) + q + c * vec2<f32>(0.3, 0.75); dk1 = k1 + vec2<f32>(gx.x, gy.x); dk2 = k2 + vec2<f32>(gx.y, gy.y);
  dcut = vec2<f32>(0.87, 0.84) - vec2<f32>(0.2, 0.2) * smoothstep(0.25, 0.75, pn(w, 80.0, 90)) ;   // 가파른 면의 폭이 능선을 따라 달라짐
  let near = smoothstep(4.0, 70.0, d); damp = vec2<f32>(smoothstep(0.34, 0.6, m) * near, smoothstep(0.0, 0.06, abs(rn - 0.5)) * (0.35 + 0.65 * smoothstep(0.3, 0.6, pn(w, 160.0, 97))) * (0.25 + 0.75 * near));
}
fn dune_z(w: vec2<f32>) -> vec4<f32> {   // (높이, 기울기 x, 기울기 y, 큰 사구에서의 차례 0..1)
  let v = w - dbase; let s = fract(dph + vec2<f32>(dot(v, dk1), dot(v, dk2))); let e = dcut; let up = s < e; let q = s / e;
  let h = select((1.0 - s) / (1.0 - e), q * (0.55 + 0.45 * q), up); let g1 = select(-1.0 / (1.0 - e), (0.55 + 0.9 * q) / e, up);
  let on = 3.9 * damp.y * mix(1.0, smoothstep(0.02, 0.3, s.x) * (1.0 - smoothstep(e.x - 0.2, e.x - 0.03, s.x)), damp.x);   // 큰 사구의 능선과 가파른 면에는 작은 사구가 없음
  let hi = 14.5 * damp.x; return vec4<f32>(hi * h.x + on * h.y, hi * g1.x * dk1 + on * g1.y * dk2, s.x);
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
    let dz4 = dune_z(w); let h = dz4.x; let s1 = dz4.w; let steep = dot(dz4.yz, vec2<f32>(0.94, -0.35)) < -0.2;
    var gr = dz4.yz; var wz = 0.0; var wf = 0.0; var wsh = 0.0; var ww = false; var eg = vec4<f32>(0.0); var egr = vec2<f32>(0.0); if (WORMS == 1) { ww = worm_near(w); }
    if (WORMS == 1 && ww) { let q0 = worm_z(w); w.y += q0.x / g.view.z; let a = worm_z(w); wz = a.x; wf = a.y; gr = gr * (1.0 - 0.6 * wf) + vec2<f32>(worm_z(w + vec2<f32>(1.0, 0.0)).x - a.x, worm_z(w + vec2<f32>(0.0, 1.0)).x - a.x); wsh = clamp((max(worm_z(w + DSUN.xy * 8.0).x, worm_z(w + DSUN.xy * 15.0).x - 3.0) - wz - 2.2) * 0.45, 0.0, 2.0); }   // 잠행충이 들어 올린 땅
    if (WORMS == 2 && eye_near(w)) {   // 유리눈의 모래 몸
      w = eye_ray(w); wz = eye_h(w); egr = vec2<f32>(eye_h(w + vec2<f32>(1.0, 0.0)) - wz, eye_h(w + vec2<f32>(0.0, 1.0)) - wz); let on = smoothstep(0.5, 5.0, abs(wz)); wf = on * 0.35; gr = gr * (1.0 - 0.85 * on) + egr * 1.15; eg = eye_glassy(w);
      if (eon.x + eon.y > 0.0) { wsh = clamp((max(eye_h(w + DSUN.xy * 11.0) - 8.0, max(eye_h(w + DSUN.xy * 22.0) - 17.0, eye_h(w + DSUN.xy * 36.0) - 29.0)) - wz) * 0.4, 0.0, 2.1); }
    }
    let nl = (DSUN.z - dot(gr, DSUN.xy)) / sqrt(1.0 + dot(gr, gr)); st = 4.75 + clamp((nl - 0.644) * 9.0, -3.0, 1.75) + (pn(w, 256.0, 95) - 0.5) * 0.9;
    st += (h / 14.5 - 0.4 * damp.x) * 1.15;   // 골은 가라앉고 능선으로 갈수록 볕이 듦
    if (s1 < 0.2) { st -= 1.25 * damp.x * (1.0 - s1 / 0.2); } else if (s1 > dcut.x - 0.03 && s1 < dcut.x && damp.x > 0.35) { st += 0.8; }   // 사구 발치로 번지는 그늘과 볕 받은 능선
    let ac = dot(w, vec2<f32>(0.94, -0.35)); let al = dot(w, vec2<f32>(0.35, 0.94));
    if (steep) { st += (vnoise(vec2<f32>(al * 1.0, ac * 0.22), 3.2) - 0.5) * 1.5; }   // 가파른 면: 모래가 흘러내린 결
    else {   // 바람 물결: 약 7점 간격의 잔주름. 곳에 따라 또렷하고 흐릿함
      let rs = fract(ac / 6.6 + vnoise(w, 23.0) * 2.3 + vnoise(w, 9.0) * 0.55); let ra = 0.12 + 0.62 * smoothstep(0.38, 0.66, pn(w, 80.0, 98)); st += select(-1.0, 0.42, rs < 0.68) * ra * (1.0 - wf);
    }
    // 땅을 스치며 흘러가는 모래: 넓은 줄기 안에서 낱알이 줄지어 달림
    let wv = vec2<f32>(ac - t * 52.0, al); let run = smoothstep(0.42, 0.7, vnoise(vec2<f32>(wv.x * 0.2, wv.y) + 31.0, 17.0)); if (run > 0.0 && hash2(vec2<i32>(i32(floor(wv.x / 3.0)), i32(floor(wv.y)))) < run * 0.3) { st += 0.95; }
    if (WORMS == 1 && ww) { st += (vnoise(w, 2.6) - 0.5) * 1.5 * wf - 1.35 * wf - wsh + min(wz, 0.0) * 0.26 - worm_crack(w) * 2.2; }   // 뒤집힌 모래는 거칠고 조금 어두움
    if (WORMS == 2) { st += -wsh + eye_crest(w) * 1.8 + min(wz, 0.0) * 0.22 + clamp(wz * 0.028, 0.0, 0.7); }
    st -= f32(bits & 3) * 0.55; if ((bits & 4) != 0 || shut) { st = min(st - 2.0, 3.2); }
    if (pit < 1.3) {   // 싱크홀: 깔때기. 왼쪽 위의 볕이 오른쪽 아래 벽에 듦
      let ds = dot(pq, vec2<f32>(0.94, -0.35)) / max(length(pq), 0.5);
      if (pit > 1.0) { st += (1.3 - pit) * 3.0 * -ds; } else { let sp = sin(atan2(pq.y, pq.x) * 3.0 + log(max(pit, 0.02)) * 5.0 - pf * 1.4); st = 5.0 + ds * (0.8 + 1.4 * (1.0 - pit)) - (1.0 - pit) * 3.4 + sp * 0.55 * (0.4 + 1.0 - pit); if (pit < 0.17) { st = select(-9.0, 0.0, pit > 0.13); } }
    }
    if (st > 5.5) { st = 5.5 + (st - 5.5) * 0.4; }   // 가장 밝은 곳에서도 알갱이가 보이게
    // 모래알: 점마다 밝기가 다르고, 이따금 반짝이는 알과 검은 알. 자갈밭에는 작은 돌이 흩어짐
    let gi = vec2<i32>(wrapi(i32(u.x), 2560), wrapi(i32(u.y), 1920)); let g1 = hash2(gi); let g2 = hash2(gi / 2 + vec2<i32>(411, 97)); st += (g1 - 0.5) * 1.25 + (g2 - 0.5) * 0.45; if (g1 > 0.991) { st += 1.1; } else if (g1 < 0.011) { st -= 1.2; }
    let grav = smoothstep(0.58, 0.74, pn(w, 128.0, 99)) * (1.0 - damp.x * 0.8); if (grav > 0.0 && pit > 1.0) { let pc = gi / 3; let ph1 = hash2(pc + vec2<i32>(77, 5)); let po = gi - pc * 3; if (ph1 > 1.0 - 0.09 * grav) { if (po.y == 1 && po.x < 2) { st = select(1.6, 3.0, po.x == 0); } else if (po.y == 2 && po.x > 0 && ph1 > 1.0 - 0.05 * grav) { st -= 1.5; } } }
    z = max(h, 0.0); k = i32(floor(st)); if (k < -4) { c = vec3<f32>(16.0, 8.0, 16.0); bright = c; } else { let s2 = clamp(floor(st * 2.0 + 0.5) * 0.5, 0.0, 7.0); k = i32(s2); c = mix(hexc(DSND[k]), hexc(DSND[min(k + 1, 7)]), fract(s2)); bright = hexc(DSND[min(k + 2, 7)]); }
    if (WORMS == 2 && eg.x > 0.0) { c = eye_glass(w, c, -egr, eg); bright = mix(c, vec3<f32>(255.0), 0.5); }
  } else if (ramp == DRSAND + 1) {   // 오아시스의 물: 가장자리는 얕고 밝음. 잔물결과 반짝임
    let d = f32(tx.b) / 3.0; let n = vnoise(vec2<f32>(w.x - t * 3.0, w.y * 1.8 + t * 1.4), 13.0) * 0.6 + vnoise(vec2<f32>(w.x + t * 2.0, w.y * 2.4), 6.0) * 0.4; var q = 5.6 - sqrt(d) * 0.62 + (n - 0.5) * 2.2; if (d < 1.6 + n) { q = 6.4; } if (n > 0.76 && d > 4.0) { q += 1.4; } if ((tx.r & 4) != 0 || shut) { q -= 1.5; }
    k = clamp(i32(floor(q + 0.5)), 0, 7); c = hexc(DWAT[k]); bright = hexc(DWAT[min(k + 2, 7)]);
  } else if (ramp == DRSAND + 2) {   // 타르: 검고 느리게 기어가는 윤기, 이따금 부풀어 터지는 거품
    let d = f32(tx.b) / 3.0; let a = vnoise(vec2<f32>(w.x - t * 1.6, w.y * 1.7 + t * 0.9), 34.0); let b = vnoise(vec2<f32>(w.x + a * 40.0, w.y * 2.1 - t * 1.2), 15.0); let r = 1.0 - abs(a * 0.6 + b * 0.4 - 0.5) * 9.0; var q = 1.0 + clamp(r, 0.0, 1.0) * 2.0 - smoothstep(3.0, 18.0, d) * 0.6; if (d < 2.2) { q = 3.2; } if (r > 0.9 && b > 0.5) { q = 4.2; }
    let cell = floor(w / 27.0); let ci = vec2<i32>(i32(cell.x), i32(cell.y)); let bt = t * 0.32 + hash2(ci) * 9.0; let br = fract(bt); let bc = (cell + 0.25 + 0.5 * vec2<f32>(hash2(ci + vec2<i32>(i32(floor(bt)), 5)), hash2(ci + vec2<i32>(9, i32(floor(bt)))))) * 27.0; let bd = length((w - bc) * vec2<f32>(1.0, 0.9)); let brr = 5.0 * smoothstep(0.0, 0.8, br); if (d > 9.0 && hash2(ci + vec2<i32>(3, i32(floor(bt)))) > 0.72 && bd < brr + 0.6) { if (br > 0.86) { q = select(1.0, 3.6, bd > brr - 0.8); } else { q = select(select(1.4, 2.6, w.x < bc.x), 4.4, w.x - bc.x < -brr * 0.3 && w.y < bc.y && bd < brr * 0.7); } }
    if (shut) { q -= 1.0; } k = clamp(i32(floor(q + 0.5)), 0, 5); c = hexc(DTAR[k]); bright = hexc(DTAR[min(k + 2, 5)]) * 1.2;
  } else {
    if (tx.b == 1 && shut) { st -= 2.0; } if (ramp == DRLEAF && tx.b == 1) { let gu = pn(w + vec2<f32>(-t * 26.0, t * 9.0), 64.0, 76); if (gu > 0.62) { st += 1.0; } }
    let gq = hash2(vec2<i32>(wrapi(i32(u.x), 2560), wrapi(i32(u.y), 1920)));
    if (ramp == DRS) { let s2 = clamp(floor((st - 0.1 + (gq - 0.5) * 1.3) * 2.0 + 0.5) * 0.5, 0.0, 7.0); k = i32(s2); c = mix(hexc(DSND[k]), hexc(DSND[min(k + 1, 7)]), fract(s2)); bright = hexc(DSND[min(k + 2, 7)]); }
    else { if (ramp < 2) { st += 0.5 + (gq - 0.5) * 0.98; }
    k = clamp(i32(st), 0, 7); if (ramp < 2 && g.ground.y > 1.5 && g.ground.y < 2.5) { c = hexc(DBAS[ramp * 8 + k]); bright = hexc(DBAS[ramp * 8 + min(k + 2, 7)]); } else { c = hexc(DPAL[ramp * 8 + k]); bright = hexc(DPAL[ramp * 8 + min(k + 2, 7)]); } }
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
