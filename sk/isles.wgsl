// ================================================================ 바다와 섬
// 섬은 미리 구운 그림(sk/art/sea-bake.mjs)이고 색이 아니라 정보임: R = 색 계단 × 8 + 밝기, G = 높이 + 40, B = 물가까지의 거리(점 × 3).
// 여기서 색으로 바꾸고, 그 위에 움직이는 것을 얹음: 물결과 물가의 흰 띠, 얕은 바닥의 빛그물, 폭포, 구름 그림자, 바람에 이는 숲, 둥지의 오염, 물안개.
const IPAL = array<u32, /*IN*/>(/*IPAL*/);
const ISEA = array<u32, 9>(0x0b2d4bu, 0x0d3858u, 0x104565u, 0x16617cu, 0x20808fu, 0x37a1a0u, 0x6cc4b3u, 0xaee0c9u, 0xf0faeeu);
const IBAD = array<u32, 8>(0x150c26u, 0x241238u, 0x371a4au, 0x4e265cu, 0x69386eu, 0x865080u, 0xa87296u, 0xcba4b4u);   // 오염된 땅
const IRSEA: i32 = /*IRSEA*/; const IRFLOW: i32 = /*IRFLOW*/; const IRLEAF: i32 = /*IRLEAF*/; const IRGRASS: i32 = /*IRGRASS*/;
const SEAZ: f32 = -8.0;
fn is_isles() -> bool { return g.ground.x > 3.5; }
fn isle_body(p: vec2<i32>) -> bool { let i = info_at(p); return (i.g & OBJECT) != 0u && !is_land(i); }
fn isle_rim(p: vec2<i32>) -> bool { return isle_body(p + vec2<i32>(-1, 0)) || isle_body(p + vec2<i32>(1, 0)) || isle_body(p + vec2<i32>(0, -1)) || isle_body(p + vec2<i32>(0, 1)); }
// 자리를 흔들어, 큰 무늬의 경계가 격자를 따라 곧게 끊기지 않고 구불구불 흐르게 함
// 점마다 한 번만 구해 물·구름·안개가 함께 씀 (노이즈 부르는 수가 곧 그리는 값)
fn isle_warp(w: vec2<f32>) -> vec2<f32> { let a = pn(w, 128.0, 81); let b = pn(w, 40.0, 83); return vec2<f32>((a - 0.5) * 150.0 + (b - 0.5) * 34.0, (pn(w, 128.0, 82) - 0.5) * 150.0 - (b - 0.5) * 34.0); }
// 구름 그림자 0/1: 바다와 섬을 함께 천천히 지나감
fn isle_cloud(w: vec2<f32>, wa: vec2<f32>) -> f32 { let t = g.wind.w; let q = w + wa + vec2<f32>(-t * 9.0, -t * 4.0); let qd = vec2<f32>(q.x + q.y, q.y - q.x); return step(0.6, pn(qd, 512.0, 71) * 0.66 + pn(q, 80.0, 72) * 0.34); }
fn sea_px(w: vec2<f32>, wa: vec2<f32>, d: f32, bed: i32, dark: bool, bad: f32) -> vec3<f32> {
  let t = g.wind.w; let pw = wpix(w);
  let ww = w + wa; let wd2 = vec2<f32>(ww.x + ww.y, ww.y - ww.x); let wide = pn(wd2, 320.0, 73) * 0.74 + pn(wd2, 80.0, 74) * 0.26;   // 비스듬히 읽어 경계가 가로세로로 서지 않게
  var k = 1.0 + (wide - 0.5) * 2.1 + smoothstep(0.7, 0.85, wide) * 0.7;                              // 먼바다: 넓고 느린 깊이의 차이
  if (d < 84.0) { k = mix(7.0 - sqrt(max(d - 0.6, 0.0)) * 0.68, k, smoothstep(40.0, 84.0, d)); }
  if (bed > 0) { k -= f32(bed) * 0.8 * (1.0 - smoothstep(34.0, 62.0, d)); }                          // 바닥의 산호초와 수초
  // 너울: 같은 쪽으로 밀려가는 길고 낮은 물결
  let sw = vnoise(vec2<f32>(w.x * 0.62 + w.y * 0.5 - t * 7.0, w.y * 1.9 - w.x * 0.35 + t * 2.6), 15.0); let sw2 = vnoise(vec2<f32>(w.x - t * 4.0, w.y * 1.7 + t * 2.0), 41.0);
  let crest = 1.0 - abs(sw * 2.0 - 1.0);
  if (crest > 0.94 && sw2 > 0.6) { k += 0.85; } else if (sw < 0.16 && sw2 > 0.55) { k -= 0.45; }
  // 얕은 바닥에 일렁이는 빛그물
  if (d < 40.0 && d > 3.0) { let a = vnoise(vec2<f32>(w.x + t * 3.0, w.y * 1.3 - t * 2.0), 9.0); let b = vnoise(vec2<f32>(w.x - t * 2.4, w.y * 1.3 + t * 2.7 + 50.0), 9.0); if (1.0 - abs(a - b) * 2.4 > 0.93) { k += 0.75 * (1.0 - d / 40.0) + 0.25; } }
  if (isle_cloud(w, wa) > 0.5) { k -= 0.8; }
  if (dark) { k -= 1.3; }
  var c = hexc(ISEA[clamp(i32(floor(k + 0.5)), 0, 7)]);
  // 물가: 밀려왔다 스러지는 흰 띠와, 젖은 가장자리의 거품
  if (d < 15.0) {
    let n = vnoise(w, 7.0); let fo = pn(w, 32.0, 75); let ph = fract(t * 0.15 + fo * 1.6); let at = 12.5 * (1.0 - ph) + 1.0; let e = abs(d + (n - 0.5) * 2.4 - at);
    if (d < 1.5 + 1.1 * sin(t * 0.94 + fo * 10.0) + n) { c = hexc(ISEA[select(8, 6, dark)]); }
    else if (e < 0.75 && n > 0.3 + 0.35 * (1.0 - ph) && ph > 0.12) { c = hexc(ISEA[select(select(7, 8, ph > 0.6), 5, dark)]); }
  } else if (d > 60.0) { let gl = hash2(vec2<i32>(pw.x, pw.y + i32(floor(t * 5.0)) * 37)); if (gl > 0.9993 && crest > 0.86 && sw2 > 0.6) { c = hexc(ISEA[7]); } }   // 먼바다의 반짝임
  if (bad > 0.0) { let q = bad + (vnoise(vec2<f32>(w.x, w.y * 1.3 - t * 1.5), 13.0) - 0.5) * 0.5; if (q > 0.3) { let l = dot(c, vec3<f32>(0.3, 0.55, 0.15)); c = mix(c, vec3<f32>(l * 0.86 + 14.0, l * 0.36 + 6.0, l * 0.92 + 30.0), select(0.5, 0.85, q > 0.5)); } }   // 둥지에서 번진 보랏빛 물
  return c;
}
// 오염의 핏줄: 둥지에서 뻗어 나간 가느다란 빛 줄기
fn isle_vein(w: vec2<f32>) -> f32 { return 1.0 - abs(vnoise(w + vec2<f32>(vnoise(w, 23.0), vnoise(w + 71.0, 23.0)) * 14.0, 27.0) * 2.0 - 1.0); }
fn isle_px(p: vec2<i32>, info: vec2<u32>) -> vec3<f32> {
  let u = kpos(p); let t = g.wind.w; var c: vec3<f32>; var z = SEAZ; var w = vec2<f32>(u.x, floor((u.y + SEAZ) / g.view.z)); var bright = vec3<f32>(0.0);
  let land = is_land(info); var tx = vec3<i32>(0); if (land) { tx = vec3<i32>(textureLoad(colour_tex, p, 0).rgb * 255.0 + 0.5); z = f32(tx.g) - 40.0; w = vec2<f32>(u.x, floor((u.y + z) / g.view.z)); }
  let ramp = tx.r >> 3u; let bad = creep(w); let wa = isle_warp(w); let shut = shade_cast(p, z);
  if (!land || ramp == IRSEA) {
    let d = select(90.0, f32(tx.b) / 3.0, land); c = sea_px(w, wa, d, select(0, tx.r & 3, land), (land && (tx.r & 4) != 0) || shut || (!land && (info.g & SHADOW) != 0u), bad); bright = c * 1.5 + 12.0;
  } else {
    var st = tx.r & 7; let sun = tx.b == 1; var r2 = ramp;
    if (ramp == IRFLOW) {   // 255 떨어지는 물, 254 고인 물(분화구 호수), 나머지는 흐르는 순서
      var k = st + 1; if (tx.b == 255) { let s = hash2(vec2<i32>(i32(u.x), 5)); k = 5 + i32(floor(vnoise(vec2<f32>(u.x * 5.0 + s * 3.0, -z - t * (46.0 + 30.0 * s)), 6.0) * 3.4 - 0.4)); } else if (tx.b == 254) { let n = pn(w + vec2<f32>(-t * 5.0, t * 2.0), 32.0, 78) * 0.55 + pn(w * vec2<f32>(1.0, 2.0) + vec2<f32>(t * 4.0, 0.0), 16.0, 79) * 0.45; k = 3; if (n > 0.6) { k = 4; } else if (n < 0.36) { k = 2; } } else { let n = vnoise(vec2<f32>(f32(tx.b) - t * 15.0, u.x * 1.7), 5.0); if (n > 0.62) { k += 2; } else if (n < 0.3) { k -= 1; } }
      c = hexc(ISEA[clamp(k, 2, 8)]); bright = c * 1.3;
    } else {
      if (sun && (shut || isle_cloud(w, wa) > 0.5)) { st -= select(1, 2, shut); }
      if (ramp == IRLEAF && sun) { let gu = pn(w + vec2<f32>(-t * 26.0, -t * 9.0), 64.0, 76) * 0.7 + pn(w + vec2<f32>(-t * 26.0, -t * 9.0), 16.0, 77) * 0.3; if (gu > 0.64) { st += 1; } }   // 바람이 숲을 훑고 지나감
      st = clamp(st, 0, 7); c = hexc(IPAL[ramp * 8 + st]); bright = hexc(IPAL[ramp * 8 + min(st + 2, 7)]);
      // 둥지의 오염: 섬의 생김새와 명암은 그대로 두고, 가장자리가 뜯긴 얼룩으로 색만 앗아 감. 짙은 곳에는 자홍빛 핏줄이 뜀
      if (bad > 0.0) { let q = bad * 1.5 + (vnoise(w, 17.0) * 0.65 + vnoise(w, 5.0) * 0.35 - 0.62) * 0.9;
        if (q > 0.12) { let deep = q > 0.42; c = hexc(IBAD[clamp(st - select(0, 1, deep), 0, 7)]); if (!deep) { c = mix(c, hexc(IPAL[ramp * 8 + st]), 0.35); } bright = hexc(IBAD[min(st + 2, 7)]);
          if (deep && z < 14.0 && isle_vein(w) > 0.965 && vnoise(w, 9.0) > 0.35) { c = mix(vec3<f32>(122.0, 36.0, 128.0), vec3<f32>(232.0, 96.0, 206.0), 0.5 + 0.5 * sin(t * 1.7 - bad * 9.0)); } } }
    }
  }
  // 물안개: 바다에 낮게 깔려 흐르고, 벼랑과 봉우리는 그 위로 솟음
  if (g.ground2.x > 0.0) { let mw = w + wa + vec2<f32>(t * 9.0, t * 2.0); let my = vec2<f32>(mw.x, mw.y * 2.0); let m = pn(my, 256.0, 31) * 0.5 + pn(my + vec2<f32>(t * 5.0, 0.0), 80.0, 32) * 0.34 + pn(my + vec2<f32>(t * 9.0, 0.0), 32.0, 33) * 0.16; let bx = vec2<i32>(u) & vec2<i32>(1); let dz = f32((bx.x ^ bx.y) * 2 + bx.y) * 0.25 + 0.125;
    let k = smoothstep(0.42, 0.74, m) * (1.0 - smoothstep(2.0, 34.0, z)) * g.ground2.x * (1.0 - 0.65 * bad); c = mix(c, g.ground2.yzw, floor(k * 9.0 + dz) / 9.0); }
  if (g.ground.y > 0.5) { c = c * vec3<f32>(0.88, 0.8, 0.86) + vec3<f32>(5.0, 1.0, 9.0); }   // 모체의 땅: 가라앉은 저녁빛
  if (g.light.z > 0.5 && isle_rim(p)) { c = vec3<f32>(4.0, 6.0, 12.0); }
  c = halo_on(vec2<f32>(p), c);
  let count = i32(g.grade_add.w); var by = vec3<f32>(0.0); var share = 0.0;   // 폭발과 불꽃이 바다와 섬을 비춤
  for (var i = 0; i < count; i++) { let l = g.lights[i]; let d = length(vec3<f32>(wd(w, l.xy), z)) / l.z; if (d >= 1.0) { continue; } let a = floor((1.0 - d) * (1.0 - d) * l.w * 6.0 + 0.5) / 6.0; by += g.light_col[i].rgb * a; share += a; }
  if (share > 0.0) { c = mix(c, bright * (by / share), min(share, 1.0) * 0.7); }
  return min(c, vec3<f32>(255.0));
}
