// Ace Survivors 바닥 셰이더 (Susuki 조명 패스에 끼워 넣음).
//
// 게임 규칙의 지형 함수 W.height(x, y) 를 그대로 다시 계산해서, 땅·바다·사막의 경계가 게임 판정과 한 점도 어긋나지 않게 그립니다.
// 게임이 넘겨 주는 값:
//   g.ground  = (테마 0 초원·바다 / 1 사막, 높이 보정(사막 0.06), 싱크홀 수, 군락 수)
//   g.ground2 = (안개 세기 0..1, 안개 색 rgb 0..255)
//   g.pushers = 추가 칸 (ex(i)): 0..8 노이즈 3겹의 해시 상수(아래 16비트, 위 16비트, 반올림 단위), 9.. 싱크홀 8칸씩 (x, y, 반경, 흐름, 비틀림 각, 벌어짐, 잔물결 세기(0 이상) 또는 -1-날숨 진행, 잔물결 위상),
//               이어서 군락 4칸씩 (x, y, 반경, 세기)

const WORLD: f32 = 2560.0;          // 맵 한 바퀴 (px). 끝과 끝이 이어짐
const LAND: f32 = 0.535;
const ROCK_H: f32 = 0.8;

fn ex(i: i32) -> f32 { return g.pushers[i / 4][i % 4]; }

// 게임의 hash(ix, iy, seed) 와 같은 값. JavaScript 는 큰 곱을 배정밀도로 반올림한 뒤 32비트로 자르므로 그 반올림까지 흉내 냄.
fn jhash(ix: i32, iy: i32, o: i32) -> f32 {
  let plow = u32(ex(o * 3)) | (u32(ex(o * 3 + 1)) << 16u);
  let ulp = u32(ex(o * 3 + 2));
  var s = u32(ix) * 374761393u + u32(iy) * 668265263u + plow;
  if (ulp == 4u) {
    let r = s & 3u;
    if (r == 1u) { s -= 1u; } else if (r == 3u) { s += 1u; } else if (r == 2u) { if ((s & 4u) == 0u) { s -= 2u; } else { s += 2u; } }
  } else if (ulp == 2u) {
    if ((s & 1u) == 1u) { if ((s & 2u) == 0u) { s -= 1u; } else { s += 1u; } }
  }
  var h = (s ^ (s >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return f32(h) / 4294967296.0;
}
fn wrapi(v: i32, p: i32) -> i32 { return ((v % p) + p) % p; }
fn noisep(x: f32, y: f32, o: i32, p: i32) -> f32 {
  let ix = i32(floor(x)); let iy = i32(floor(y));
  let fx = x - floor(x); let fy = y - floor(y);
  let sx = fx * fx * (3.0 - 2.0 * fx); let sy = fy * fy * (3.0 - 2.0 * fy);
  let x0 = wrapi(ix, p); let x1 = wrapi(ix + 1, p); let y0 = wrapi(iy, p); let y1 = wrapi(iy + 1, p);
  return mix(mix(jhash(x0, y0, o), jhash(x1, y0, o), sx), mix(jhash(x0, y1, o), jhash(x1, y1, o), sx), sy);
}
// 땅 높이 0..1 (w: 저해상도 px 좌표. 게임 좌표는 그 2배)
fn height(w: vec2<f32>) -> f32 {
  let q = (w + 0.5) / WORLD;
  return noisep(q.x * 7.0, q.y * 7.0, 0, 7) * 0.62 + noisep(q.x * 20.0, q.y * 20.0, 1, 20) * 0.28 + noisep(q.x * 57.0, q.y * 57.0, 2, 57) * 0.10 + g.ground.y;
}
// 맵 한 바퀴로 이어지는 무늬용 노이즈 (cell 은 2560 의 약수)
fn pn(w: vec2<f32>, cell: f32, seed: i32) -> f32 {
  let q = w / cell; let i = floor(q); let f = q - i; let u = f * f * (3.0 - 2.0 * f);
  let p = i32(WORLD / cell);
  let a = vec2<i32>(wrapi(i32(i.x), p), wrapi(i32(i.y), p));
  let b = vec2<i32>(wrapi(i32(i.x) + 1, p), wrapi(i32(i.y) + 1, p));
  let s = vec2<i32>(seed * 131, seed * 71);
  return mix(mix(hash2(a + s), hash2(vec2<i32>(b.x, a.y) + s), u.x), mix(hash2(vec2<i32>(a.x, b.y) + s), hash2(b + s), u.x), u.y);
}
fn wpix(w: vec2<f32>) -> vec2<i32> { return vec2<i32>(wrapi(i32(w.x), 2560), wrapi(i32(w.y), 2560)); }
fn hexc(c: u32) -> vec3<f32> { return vec3<f32>(f32((c >> 16u) & 255u), f32((c >> 8u) & 255u), f32(c & 255u)); }
fn wd(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> { let d = a - b; return d - round(d / WORLD) * WORLD; }

fn band(h: f32) -> i32 {
  if (h < 0.44) { return 0; } if (h < 0.49) { return 1; } if (h < 0.52) { return 2; } if (h < LAND) { return 3; }
  if (h < 0.555) { return 4; } if (h < 0.62) { return 5; } if (h < 0.69) { return 6; } if (h < 0.75) { return 7; }
  return 8;
}
fn band_col(b: i32) -> vec3<f32> {
  switch (b) {
    // 오염된 지구: 바다는 탁한 청록, 모래는 잿빛, 풀은 칙칙한 올리브 (원래는 0x1b4f98 … 0x7fcb3c 의 맑은 색)
    case 0 { return hexc(0x123650u); } case 1 { return hexc(0x194863u); } case 2 { return hexc(0x225b76u); } case 3 { return hexc(0x317488u); }
    case 4 { return hexc(0xb3a37au); } case 5 { return hexc(0x5d8a3bu); } case 6 { return hexc(0x4d7833u); } case 7 { return hexc(0x40672cu); }
    default { return hexc(0x6f6b69u); }
  }
}

// 오염도 0..1: 넓게 번진 얼룩. 높이 노이즈의 둘째·셋째 겹을 자리만 옮겨 다시 씀 (게임의 W.blight 와 같은 값 → 나무 색과 캔버스판 땅이 같은 자리에서 시듦)
fn blight(w: vec2<f32>) -> f32 {
  let q = (w + 0.5) / WORLD;
  return noisep((q.x + 0.37) * 20.0, (q.y + 0.19) * 20.0, 1, 20) * 0.65 + noisep((q.x + 0.61) * 57.0, (q.y + 0.23) * 57.0, 2, 57) * 0.35;
}

// 둥지 군락: 보라색으로 물든 땅 (가장 가까운 군락의 세기 0..1)
fn creep(w: vec2<f32>) -> f32 {
  var k = 0.0;
  let n = i32(g.ground.w); let base = 9 + i32(g.ground.z) * 8;
  for (var i = 0; i < n; i++) {
    let c = vec4<f32>(ex(base + i * 4), ex(base + i * 4 + 1), ex(base + i * 4 + 2), ex(base + i * 4 + 3));
    let d = length(wd(w, c.xy)) / max(c.z, 1.0);
    let edge = 1.0 + (pn(w, 16.0, 9) - 0.5) * 0.5;
    k = max(k, clamp((edge - d) * 4.0, 0.0, 1.0) * c.w);
  }
  return k;
}

fn grass_world(w: vec2<f32>) -> vec3<f32> {
  let t = g.wind.w;
  let pw = wpix(w);
  let grit = hash2(pw);
  let h = height(w) + (grit - 0.5) * 0.008;
  let b = band(h);
  var c = band_col(b);
  if (b < 4) {
    // 바다: 깊이 띠 + 잔물결 + 물가 거품
    let wave = pn(w + vec2<f32>(t * 6.0, t * 2.5), 32.0, 1) * 0.6 + pn(w * vec2<f32>(1.0, 2.0) - vec2<f32>(t * 4.0, 0.0), 16.0, 2) * 0.4;
    c = c * (0.93 + 0.14 * wave);
    if (wave > 0.71 && hash2(pw + vec2<i32>(i32(t * 3.0), 0)) > 0.55) { c = c + vec3<f32>(20.0, 26.0, 20.0); }
    // 기름막: 오염이 짙은 바다에 검보라 얼룩이 떠 있고, 물결 따라 가장자리가 일렁이며 무지갯빛 점이 반짝임
    let ob = blight(w) + (wave - 0.5) * 0.06;
    if (ob > 0.57) {
      let ok = clamp((ob - 0.57) / 0.07, 0.0, 1.0);
      if (grit < ok * 0.92) {
        c = mix(c, hexc(0x241a36u), 0.62);
        let sheen = pn(w + vec2<f32>(t * 3.0, t * 1.5), 8.0, 47);
        if (sheen > 0.8) { c = mix(hexc(0x5a3a7au), hexc(0x3f7a5au), step(0.5, hash2(pw / vec2<i32>(3, 2)))); }
      }
    }
    let shore = (LAND - h) / 0.015;
    if (shore < 1.0) {
      let lap = 0.5 + 0.5 * sin(t * 1.6 + pn(w, 32.0, 3) * 12.0);
      if (shore < 0.25 + 0.4 * lap) { c = mix(hexc(0x9fae86u), hexc(0xc9d2a8u), step(0.5, grit)); }   // 누렇게 뜬 거품
    }
    return c;
  }
  // 땅: 계단식 지형. 빛은 왼쪽 위에서 옴. 더 높은 단이 북쪽에 있으면 그 절벽 면이 보이고, 왼쪽 위가 더 높으면 그늘.
  let hn = height(w + vec2<f32>(0.0, -4.0));
  let hl = height(w + vec2<f32>(-3.0, -3.0));
  let hr = height(w + vec2<f32>(2.0, 3.0));
  let bn = band(hn); let bl = band(hl); let br = band(hr);
  if (b == 4) {
    if (h < LAND + 0.006) { c = hexc(0x94875eu); }                         // 젖은 모래
    else if (grit > 0.93) { c = c * 0.9; }
  } else if (b < 8) {
    let tuft = hash2(pw / vec2<i32>(2, 1));
    if (tuft > 0.9) { c = c * 0.86; } else if (tuft < 0.07) { c = c * 1.08 + vec3<f32>(4.0, 5.0, 0.0); }
    let patch_ = pn(w, 64.0, 5);
    c = c * (0.94 + 0.12 * patch_);
    // 오염: 얼룩 가장자리부터 풀이 누렇게 시들고, 짙은 곳은 죽은 땅이 드러나 금이 가고 보라 균사가 뻗음
    let bl = blight(w);
    let lv = 1.0 - 0.09 * f32(b - 5);                                       // 단이 높을수록 조금 어둡게 (원래 풀색의 단 차이를 유지)
    let wk = clamp((bl - 0.515) / 0.07, 0.0, 1.0);
    if (grit < wk * 0.88) { c = mix(hexc(0x77733au), hexc(0x676030u), step(0.5, tuft)) * lv * (0.94 + 0.12 * patch_); }
    let dk = clamp((bl - 0.61) / 0.05, 0.0, 1.0);
    if (hash2(pw + vec2<i32>(11, 5)) < dk * 0.93) {
      c = mix(hexc(0x4e4537u), hexc(0x40382fu), step(0.55, pn(w, 16.0, 44))) * lv;
      let crack = pn(w, 8.0, 45);
      if (abs(crack - 0.5) < 0.028) { c = hexc(0x261d29u); }
      if (dk > 0.6 && abs(pn(w, 16.0, 46) - 0.5) < 0.022) { c = hexc(0x55237au); }
      if (dk > 0.9 && hash2(pw) > 0.992) { c = hexc(0x7fd94eu) * (0.65 + 0.35 * sin(t * 2.6 + f32(pw.y))); }
    }
  } else {
    let crack = pn(w, 8.0, 6);
    c = c * (0.86 + 0.26 * crack);
    if (grit > 0.9) { c = c * 0.8; }
  }
  if (bn > b && b >= 4) {
    // 절벽 면: 위 단의 흙·바위가 세로로 보임
    let face = select(hexc(0x5d4630u), hexc(0x4a4745u), bn >= 8);
    let depth = f32(band(height(w + vec2<f32>(0.0, -2.0))) > b);
    c = face * (0.78 + 0.2 * depth) * (0.9 + 0.2 * grit);
  } else if (bl > b && b >= 4) {
    c = c * 0.74;                                                       // 높은 단이 드리운 그늘
  } else if (br < b && b >= 5) {
    c = c * 1.08 + vec3<f32>(5.0, 6.0, 1.0);                            // 단의 오른쪽 아래 가장자리: 빛 받는 턱
  }
  let k = creep(w);
  if (k > 0.0) {
    let vein = pn(w, 8.0, 7);
    var pc = mix(hexc(0x4a1d6bu), hexc(0x2e1048u), step(0.5, pn(w, 16.0, 8)));
    if (abs(vein - 0.5) < 0.035) { pc = hexc(0x6a2c90u); }
    if (hash2(pw) > 0.985) { pc = hexc(0x7fd94eu) * (0.7 + 0.3 * sin(t * 3.0 + f32(pw.x))); }
    c = mix(c, pc, step(grit, k * 1.15));
  }
  return c;
}

// 사구의 높이: 방향이 다른 두 물결을 지역마다 섞고, 평평한 곳은 낮춤. 맵 한 바퀴로 이어짐.
fn ridge(w: vec2<f32>, kx: f32, ky: f32, warp: f32) -> f32 {
  let s = fract((kx * w.x + ky * w.y) / WORLD + warp);
  return select((1.0 - s) / 0.28, s / 0.72, s < 0.72);                  // 바람 받는 쪽은 완만, 반대쪽은 가파름
}
fn dune(w: vec2<f32>) -> f32 {
  let warp = pn(w, 160.0, 11) * 1.6 + pn(w, 64.0, 12) * 0.5;
  let rn = pn(w, 320.0, 13);
  let fade = smoothstep(0.0, 0.07, abs(rn - 0.5));                      // 물결 방향이 바뀌는 경계에서는 사구가 잦아듦 (끊어진 능선)
  let amp = smoothstep(0.3, 0.55, pn(w, 256.0, 14)) * (0.5 + 0.5 * pn(w, 80.0, 15)) * fade;   // 평평한 곳도 있음
  var r: f32;
  if (rn < 0.5) { r = ridge(w, 34.0, 58.0, warp); } else { r = ridge(w, 66.0, -22.0, warp * 0.8 + 0.3); }
  return r * amp * 5.0 + pn(w, 640.0, 16) * 3.0;
}
fn desert_world(w: vec2<f32>) -> vec3<f32> {
  let t = g.wind.w;
  let pw = wpix(w);
  let grit = hash2(pw);
  let h = height(w);
  if (h > ROCK_H - 0.012 + (grit - 0.5) * 0.01) {
    // 돌산 바닥: 그 위에 바위 덩어리(스택)가 서 있음
    let crack = pn(w, 8.0, 21);
    var c = mix(hexc(0x6b4a3cu), hexc(0x8a6248u), step(0.5, pn(w, 32.0, 22)));
    c = c * (0.84 + 0.3 * crack);
    if (grit > 0.92) { c = c * 0.75; }
    return c;
  }
  let d0 = dune(w);
  let lit = d0 - dune(w + vec2<f32>(-2.0, -2.0));                        // 빛(왼쪽 위)을 향한 비탈일수록 밝음
  var c: vec3<f32>;
  let q = lit + (grit - 0.5) * 0.35;
  if (q < -0.9) { c = hexc(0x9a5236u); } else if (q < -0.3) { c = hexc(0xbf7444u); } else if (q < 0.14) { c = hexc(0xe2a05cu); }
  else if (q < 0.42) { c = hexc(0xefb672u); } else if (q < 0.72) { c = hexc(0xf7cb8cu); } else { c = hexc(0xfde0acu); }
  // 잔물결과 자갈
  let rip = sin((w.x * 0.9 + w.y * 1.7) * 0.9 + pn(w, 32.0, 23) * 9.0);
  if (rip > 0.86 && abs(lit) < 0.3) { c = c * 0.94; }
  if (pn(w, 128.0, 24) > 0.7 && grit > 0.955) { c = hexc(0x7a5238u); }
  // 돌산 기슭의 그늘
  if (height(w + vec2<f32>(-5.0, -5.0)) > ROCK_H) { c = c * 0.72; }
  // 싱크홀: 깔때기 모양으로 꺼진 모래. 안쪽 벽은 오른쪽 아래가 밝고 왼쪽 위가 그늘. 흐름 값만큼 나선 무늬가 돎.
  let n = i32(g.ground.z);
  for (var i = 0; i < n; i++) {
    let s = vec4<f32>(ex(9 + i * 8), ex(10 + i * 8), ex(11 + i * 8), ex(12 + i * 8));
    let dv = wd(w, s.xy);
    let d = length(dv) / max(s.z, 1.0);
    if (d < 1.25) {
      let ang = atan2(dv.y, dv.x);
      let wall = dot(normalize(dv + vec2<f32>(0.001)), vec2<f32>(0.707, 0.707));   // +: 오른쪽 아래 벽
      if (d > 1.0) {
        c = c * (1.0 + 0.1 * (1.25 - d) * 4.0 * -wall);                  // 둘레의 둔덕
      } else {
        let depth = 1.0 - d;
        let spiral = sin(ang * 3.0 + log(max(d, 0.02)) * 5.0 - s.w * 1.4);
        var k = 0.92 - depth * 0.62 + wall * 0.2 * (0.4 + depth) + spiral * 0.06 * (0.3 + depth);
        k = k + (grit - 0.5) * 0.08;
        let ring = floor(k * 7.0) / 7.0;
        c = mix(hexc(0x2a1410u), hexc(0xeaac66u), clamp(ring, 0.0, 1.0));
        if (d < 0.16) { c = mix(hexc(0x120806u), c, smoothstep(0.08, 0.16, d)); }
      }
    }
  }
  return c;
}

// 싱크홀이 숨 쉴 때 땅 자체가 반응: 구멍 둘레(반경의 1.9배)의 땅을 안쪽일수록 크게 돌리고 늘려서 읽음.
// 들숨 — 모래가 소용돌이로 감기고 구멍이 벌어지며 잔물결이 안으로 흘러듦 / 날숨 — 감긴 땅이 튕겨 풀리고 충격 물결이 밖으로 퍼짐
fn sink_warp(w0: vec2<f32>) -> vec2<f32> {
  var w = w0;
  let n = i32(g.ground.z);
  for (var i = 0; i < n; i++) {
    let c = vec2<f32>(ex(9 + i * 8), ex(10 + i * 8));
    let R = ex(11 + i * 8);
    let tw = ex(13 + i * 8); let dl = ex(14 + i * 8); let m = ex(15 + i * 8); let ph = ex(16 + i * 8);
    if (tw == 0.0 && dl == 0.0 && m == 0.0) { continue; }
    let RR = R * 1.9 + 2.0;
    let dv = wd(w, c);
    let rho = length(dv);
    if (rho >= RR || rho < 0.5) { continue; }
    let q = rho / RR;
    var ds = dl * (1.0 - q) * (1.0 - q);
    if (m > 0.0) { ds = ds + 3.4 * m * sin(rho * 0.17 + ph) * (1.0 - q) / rho; }
    if (m <= -1.0) {
      let k = -1.0 - m;
      let e = 1.0 - pow(1.0 - k, 3.0);
      let dd = (rho - R * (0.35 + 2.05 * e)) / 13.0;
      ds = ds + 10.0 * pow(1.0 - k, 1.3) * exp(-dd * dd) / rho;
    }
    let th = -tw * pow(1.0 - q, 1.25);   // 바깥쪽 사구 능선까지 눈에 띄게 감김
    let cs = cos(th); let sn = sin(th);
    w = c + vec2<f32>(dv.x * cs - dv.y * sn, dv.x * sn + dv.y * cs) / (1.0 + ds);
  }
  return w;
}

fn floor_colour(p: vec2<f32>) -> vec3<f32> {
  var w = world_at(p);
  var dark = 0.0;
  if (g.water.w != 0.0) {   // 블랙홀 (게임이 water 4칸으로 넘김: x, y, 반경, 세기): 땅이 가운데로 감기고 어두워짐. 붕괴하면 물결이 밖으로 퍼짐
    let dv = wd(w, g.water.xy); let rho = length(dv); let R = g.water.z;
    if (rho < R && rho > 0.5) {
      let q = 1.0 - rho / R;
      if (g.water.w > 0.0) {
        let k = g.water.w; let th = 2.0 * k * q * q; let cs = cos(th); let sn = sin(th);
        w = g.water.xy + vec2<f32>(dv.x * cs - dv.y * sn, dv.x * sn + dv.y * cs) * (1.0 + 1.1 * k * q * q);
        dark = floor(k * q * q * 6.0) / 6.0;
      } else {
        let k = -1.0 - g.water.w; let dd = (rho - R * 0.9 * (1.0 - pow(1.0 - k, 3.0))) / 12.0;
        w = w - dv / rho * 11.0 * (1.0 - k) * exp(-dd * dd);
      }
    }
  }
  var c = vec3<f32>(0.0);
  if (g.ground.x > 0.5) { c = desert_world(sink_warp(w)); } else { c = grass_world(w); }
  return mix(c, vec3<f32>(24.0, 14.0, 52.0), dark * 0.8);
}
// ---- 테두리는 검정 한 가지 색
// 엔진은 물체 둘레 1픽셀을 (6, 8, 14)로 칠한 뒤 그 위에 빛 번짐·시간대 색·안개를 얹어서, 불꽃이나 실드 옆, 모래 먼지 속에서는 테두리가 회색·갈색으로 떠 보임.
// 여기서 테두리 픽셀(물체가 아닌데 상하좌우에 물체가 있는 픽셀)을 다시 찾아 순검정으로 덮음. 연기 같은 이펙트 그림은 이 뒤에 그대로 얹힘.
fn outline_at(p: vec2<i32>) -> bool {
  return is_object(p + vec2<i32>(-1, 0)) || is_object(p + vec2<i32>(1, 0)) || is_object(p + vec2<i32>(0, -1)) || is_object(p + vec2<i32>(0, 1));
}
// 낮게 흐르는 안개·모래 먼지: 땅(과 땅 그림자) 위에만 깔리고, 서 있는 것·날아다니는 것은 그 위로 솟음
fn shade(p: vec2<f32>, colour0: vec3<f32>, info: vec2<u32>) -> vec3<f32> {
  let colour = colour0;
  let is_obj = (info.g & OBJECT) != 0u;
  if (is_obj) { return colour; }
  if (g.light.z > 0.5 && outline_at(vec2<i32>(p))) { return vec3<f32>(0.0); }
  if (g.ground2.x <= 0.0) { return colour; }
  let w = world_at(p);
  let t = g.wind.w;
  let m = pn(w + vec2<f32>(t * 9.0, t * 3.0), 128.0, 31) * 0.6 + pn(w + vec2<f32>(t * 5.0, -t * 4.0), 64.0, 32) * 0.4;
  let k = smoothstep(0.5, 0.78, m) * g.ground2.x;
  let steps = floor(k * 5.0 + hash2(wpix(w)) * 0.9) / 5.0;
  return mix(colour, g.ground2.yzw, clamp(steps, 0.0, 0.85));
}
