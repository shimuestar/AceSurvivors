// Ace Survivors 바닥 셰이더 (Susuki 조명 패스에 끼워 넣음).
//
// 게임 규칙의 지형 함수 W.height(x, y) 를 그대로 다시 계산해서, 땅·바다·사막의 경계가 게임 판정과 한 점도 어긋나지 않게 그립니다.
// 게임이 넘겨 주는 값:
//   g.ground  = (테마 0 초원·바다 / 1 사막 / 2 석림(숲 골짜기 위에 뜬 섬), 높이 보정(사막 +0.06 · 석림 −0.05), 싱크홀 수, 군락 수)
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

// ================================================================ 천공 석림 (테마 2)
// 땅(높이 >= LAND)은 하늘에 뜬 바위섬, 그 밖은 까마득한 아래의 숲 골짜기. 초원·사막의 그림은 하나도 쓰지 않음.
//   섬 윗면  : 볕 드는 풀밭과 그늘진 숲 바닥, 사암 턱으로 나뉜 단, 꼭대기의 사암 너럭바위, 연못
//   섬 옆·밑 : 남쪽 가장자리 아래로 두껍게 뻗은 바위 덩어리 (층층의 사암 → 아래로 갈수록 그늘), 늘어진 덩굴과 뿌리, 폭포
//   골짜기   : 위에서 내려다본 숲 (나무 하나하나가 작은 둥근 수관), 물줄기, 드러난 바위. 섬의 그림자가 멀찍이 떨어져 드리움
fn bayer4(p: vec2<i32>) -> f32 {
  var m = array<f32, 16>(0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[(p.y & 3) * 4 + (p.x & 3)] + 0.5) / 16.0;
}
// 숲이 우거진 정도 0..1 (게임 쪽 소품 배치와 같은 값: 높이 노이즈의 둘째·셋째 겹을 자리만 옮겨 씀)
fn grove(w: vec2<f32>) -> f32 {
  let q = (w + 0.5) / WORLD;
  return noisep((q.x + 0.13) * 20.0, (q.y + 0.71) * 20.0, 1, 20) * 0.6 + noisep((q.x + 0.47) * 57.0, (q.y + 0.33) * 57.0, 2, 57) * 0.4;
}
fn kband(h: f32) -> i32 {
  if (h < LAND + 0.014) { return 0; } if (h < 0.6) { return 1; } if (h < 0.66) { return 2; } if (h < 0.72) { return 3; }
  return 4;
}
// 수관 하나하나: 6px 칸마다 중심을 흩어 두고 가장 가까운 것을 찾음. (가까운 정도 0 중심..1 가장자리, 그 나무의 난수, 중심에서 본 방향의 볕(-1..1))
fn crowns(w: vec2<f32>, cell: f32, seed: i32) -> vec3<f32> {
  let q = w / cell; let i = vec2<i32>(floor(q)); let per = i32(WORLD / cell);
  var best = 9.0; var id = 0.0; var lit = 0.0;
  for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {
    let c = i + vec2<i32>(dx, dy);
    let k = vec2<i32>(wrapi(c.x, per), wrapi(c.y, per)) + vec2<i32>(seed * 37, seed * 91);
    let r1 = hash2(k); let r2 = hash2(k + vec2<i32>(17, 5)); let r3 = hash2(k + vec2<i32>(3, 29));
    let ctr = (vec2<f32>(c) + vec2<f32>(0.2 + 0.6 * r1, 0.2 + 0.6 * r2)) * cell;
    let d = (w + 0.5 - ctr) / (cell * (0.56 + 0.3 * r3));
    let dd = dot(d, d);
    if (dd < best) { best = dd; id = r3; lit = -(d.x + d.y) * 0.7; }
  } }
  return vec3<f32>(sqrt(best), id, lit);
}
// 골짜기 숲
fn karst_valley(w: vec2<f32>) -> vec3<f32> {
  let t = g.wind.w; let pw = wpix(w);
  let relief = pn(w, 160.0, 81) * 0.6 + pn(w, 80.0, 82) * 0.4;          // 골과 등성이
  let cr = crowns(w, 5.0, 3);
  var tone = relief * 3.4 + pn(w, 40.0, 79) * 1.0 + cr.y * 0.9 + cr.z * 1.3 - 1.6;   // 등성이일수록, 볕 쪽일수록 밝음
  var c = hexc(0x10261fu);
  if (cr.x > 0.93) { c = hexc(0x0a1a18u); }                             // 나무 사이의 어두운 틈
  else if (tone < 0.5) { c = hexc(0x122b24u); } else if (tone < 1.2) { c = hexc(0x16332au); } else if (tone < 1.9) { c = hexc(0x1d4232u); } else if (tone < 2.6) { c = hexc(0x26543au); } else { c = hexc(0x33683fu); }
  // 물줄기: 골의 바닥을 따라 굽이침. 가운데는 하늘빛, 가장자리는 자갈
  let rv = abs(pn(w, 160.0, 83) - 0.5);
  let wid = 0.006 + 0.01 * pn(w, 80.0, 84);
  if (rv < wid) {
    c = mix(hexc(0x266a78u), hexc(0x3c8c96u), step(0.5, pn(w + vec2<f32>(t * 5.0, t * 2.0), 8.0, 85)));
    if (hash2(pw + vec2<i32>(i32(t * 4.0), 7)) > 0.975) { c = hexc(0xa8d8d8u); }
  } else if (rv < wid + 0.003) { c = hexc(0x5c7462u); }
  // 오염: 짙은 곳의 숲은 잿빛 보라로 죽고, 결정이 드문드문 빛남
  let pk = clamp((blight(w) - 0.69) / 0.05, 0.0, 1.0);
  if (bayer4(pw) < pk * 0.7) {
    let l = (c.r + c.g + c.b) / 3.0;
    c = mix(vec3<f32>(l * 0.95, l * 0.78, l * 1.15), hexc(0x2c2440u), 0.3);
    if (pk > 0.7 && hash2(pw + vec2<i32>(5, 3)) > 0.994) { c = hexc(0xb45cffu) * (0.7 + 0.3 * sin(t * 2.4 + f32(pw.x))); }
  }
  return c;
}
// ---- 폭포와 개울. 자리는 게임 쪽(sk-render.js 의 fallList)이 정해 추가 칸으로 넘김: g.water.x 첫 칸, g.water.y 개수, 하나에 4칸
//   벼랑 폭포 (x, 물이 넘는 턱의 y, 반폭, 개울 길이 + 씨앗) / 소 (x, y, -반지름, 씨앗)
const FALL_L = 128.0;                                                   // 턱에서 골짜기 바닥까지 (px)
fn kfall(i: i32) -> vec4<f32> { return g.pushers[i32(g.water.x) + i]; }      // 첫 칸은 4의 배수로 맞춰 넘어옴 (4칸을 한 번에 읽음)
fn kdel(w: vec2<f32>, f: vec4<f32>) -> vec2<f32> { let d = w - f.xy; return d - floor(d / WORLD + 0.5) * WORLD; }
fn kvn(x: f32, y: f32) -> f32 {
  let i = vec2<i32>(i32(floor(x)), i32(floor(y))); var f = fract(vec2<f32>(x, y)); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2<i32>(1, 0)), f.x), mix(hash2(i + vec2<i32>(0, 1)), hash2(i + vec2<i32>(1, 1)), f.x), f.y);
}
// 개울의 가운데 줄: 턱(s = 0)에서 북쪽 샘(s = 길이)까지 굽이침. 양 끝에서는 제자리로 모임 (fallList 와 같은 식)
fn stream_x(f: vec4<f32>, s: f32) -> f32 {
  let n = floor(f.w); let sd = fract(f.w); let win = clamp(min(s, n - s) / 18.0, 0.0, 1.0);
  return (sin(s * 0.07 + sd * 40.0) * (3.0 + n * 0.02) + sin(s * 0.031 + sd * 17.0) * n * 0.05) * win;
}
// 소의 물빛. e: 가운데 0, 물가 1. 물이 떨어지는 자리에서 잔물결 고리가 퍼짐
fn pool_col(w: vec2<f32>, e: f32, ring: f32, t: f32) -> vec3<f32> {
  var c = hexc(0x2a7f98u);
  if (e > 0.5) { c = hexc(0x3c9cb0u); }
  if (e > 0.82) { c = hexc(0x68c0cau); }
  let q = fract(ring / 5.5 - t * 0.9);
  if (q < 0.2 && kvn(w.x * 0.3, w.y * 0.3 + t) > 0.42 + 0.02 * ring) { c = hexc(0xb4e4ecu); }
  return c;
}
// 섬 위의 물: 샘과 개울, 봉우리 발치의 소. step 은 단을 내려오는 자리 (흰 여울)
fn karst_stream(w: vec2<f32>, c0: vec3<f32>, step_: bool) -> vec3<f32> {
  var c = c0; let t = g.wind.w; let n = i32(g.water.y);
  for (var i = 0; i < n; i++) {
    let f = kfall(i); let d = kdel(w, f);
    if (f.z < 0.0) {
      if (abs(d.x) > 34.0 || abs(d.y) > 28.0) { continue; }
      let e = length(d / vec2<f32>(-f.z, -f.z * 0.8)) + (kvn(w.x * 0.22, w.y * 0.22) - 0.5) * 0.3;
      if (e < 1.0) {
        c = pool_col(w, e, length(d - vec2<f32>(0.0, f.z * 0.55)), t);
        let q = (d - vec2<f32>(0.0, f.z * 0.5)) / vec2<f32>(9.0, 5.0);
        if (length(q) + (kvn(w.x * 0.5, w.y * 0.5 - t * 5.0) - 0.5) * 1.1 < 0.95) { c = mix(hexc(0xb4deecu), hexc(0xe2f8ffu), step(0.5, kvn(w.x * 0.7 + t * 3.0, w.y * 0.7))); }
      } else if (e < 1.2) { c = mix(hexc(0x8d7458u), hexc(0xc4a67eu), step(0.5, kvn(w.x * 0.45, w.y * 0.45))); }
      continue;
    }
    let len = floor(f.w); let s = -d.y;
    if (s < -26.0 || s > len + 12.0 || abs(d.x) > 50.0) { continue; }
    let x = d.x - stream_x(f, clamp(s, 0.0, len)); let ax = abs(x);
    let e0 = length(vec2<f32>(d.x, s - len) / vec2<f32>(9.0, 7.5)) + (kvn(w.x * 0.25, w.y * 0.25) - 0.5) * 0.3;   // 샘
    let hw = max(3.4, f.z * (1.0 - 0.7 * clamp(s / len, 0.0, 1.0))) + (kvn(w.x * 0.1 + 9.0, w.y * 0.16) - 0.5) * 2.4;
    if (s <= len && ax < hw) {
      let near = 1.0 - clamp(s / 26.0, 0.0, 1.0);                       // 턱에 가까울수록 빨라져 흰 줄이 늘어남
      let v = kvn(x * 0.55 + 40.0, (s + t * (22.0 + 20.0 * near)) / (6.0 + 7.0 * near));
      c = mix(hexc(0x2f8ba4u), hexc(0x4fb0c2u), step(0.45, ax / hw));
      if (v > 0.6 - 0.12 * near) { c = hexc(0x86cddau); }
      if (v > 0.78 - 0.2 * near) { c = hexc(0xd6f2f6u); }
      if (step_) { c = mix(hexc(0x8ccbdcu), hexc(0xdaf4fdu), step(0.42, v)); }
    } else if (e0 < 1.0) { c = pool_col(w, e0, e0 * 8.0, t * 0.5); }
    else if ((s <= len && ax < hw + 1.8) || e0 < 1.22) { c = mix(hexc(0x7a6249u), hexc(0xb89a74u), step(0.55, kvn(w.x * 0.5, w.y * 0.5))); }
  }
  return c;
}
// 골짜기 바닥의 소: 폭포가 떨어지는 자리. 숲 속으로 개울이 되어 빠져나감
fn valley_pool(w: vec2<f32>, c0: vec3<f32>) -> vec3<f32> {
  var c = c0; let t = g.wind.w; let n = i32(g.water.y);
  for (var i = 0; i < n; i++) {
    let f = kfall(i); if (f.z < 0.0) { continue; }
    let d = kdel(w, f) - vec2<f32>(0.0, FALL_L + 3.0); let rx = f.z + 11.0; let sd = fract(f.w);
    if (abs(d.x) > rx + 26.0 || d.y < -rx - 4.0 || d.y > 100.0) { continue; }
    let e = length(d / vec2<f32>(rx, rx * 0.62)) + (kvn(w.x * 0.18 + 3.0, w.y * 0.18) - 0.5) * 0.45;
    let gx = d.x - (sin(d.y * 0.08 + sd * 30.0) - sin(sd * 30.0)) * 9.0; let gw = 4.5 * (1.0 - d.y / 96.0);
    if (e < 1.0) { c = pool_col(w, e, length(d * vec2<f32>(1.0, 1.4)), t) * 0.92; }
    else if (d.y > 0.0 && abs(gx) < gw) { c = mix(hexc(0x266a78u), hexc(0x4f9faeu), step(0.6, kvn(gx * 0.5, (d.y - t * 18.0) / 6.0))); }
    else if (e < 1.2) { c = mix(hexc(0x2c4a3au), hexc(0x5c6e58u), step(0.62, kvn(w.x * 0.4, w.y * 0.4))); }
    // 떨어진 물이 끓어오르는 자리
    let q = length(d / vec2<f32>(f.z * 1.25 + 3.0, 6.0)) + (kvn(w.x * 0.45, w.y * 0.45 - t * 5.0) - 0.5) * 1.2;
    if (q < 0.7) { c = hexc(0xdef6ffu); } else if (q < 1.0) { c = hexc(0xa8d6e8u); }
  }
  return c;
}
// 떨어지는 물. k: 턱에서 내려온 거리. 무늬는 떨어진 시간(sqrt k)을 따라 흐르므로 내려갈수록 빨라지고 길게 늘어남.
// 물줄기는 굵기가 다른 가닥으로 나뉘고, 아래로 갈수록 벌어지며 성겨져 뒤가 비침. a: 가림 정도 (4단계)
fn cascade(w: vec2<f32>, k: f32) -> vec4<f32> {
  let t = g.wind.w; let n = i32(g.water.y);
  for (var i = 0; i < n; i++) {
    let f = kfall(i); if (f.z < 0.0) { continue; }
    let d = kdel(w, f);
    if (abs(d.x) > f.z * 1.6 + 8.0 || d.y > FALL_L + 3.0 || d.y < -30.0) { continue; }
    let sd = fract(f.w); let u = clamp(k / (FALL_L - d.y + k), 0.0, 1.0);
    let v = sqrt(k + 1.5) - t * 6.5;
    let x = d.x + (kvn(sd * 50.0, v * 0.3) - 0.5) * 5.0 * u;            // 바람에 물줄기 전체가 일렁임
    let hw = f.z * (0.92 + 0.42 * u) + (kvn(d.x * 0.05 + sd * 9.0, v * 0.55) - 0.5) * 3.0;
    // 벼랑에서 튀어나온 바위 셋: 머리에서 물이 희게 부서지고, 그 아래는 물이 갈라져 벌어진 틈이 남
    var split = 0.0;
    for (var j = 0; j < 3; j++) {
      let hj = hash2(vec2<i32>(i32(sd * 997.0), 11 + j)); let hm = hash2(vec2<i32>(i32(sd * 997.0), 41 + j));
      let rx = (hj - 0.5) * 1.7 * f.z; let kr = 11.0 + 11.0 * f32(j) + 9.0 * hm; let rw = 1.6 + 1.8 * hm; let dk = k - kr; let dx = abs(d.x - rx);
      if (dk >= 0.0 && dk < 4.0 && dx < rw - 0.4 * abs(dk - 1.5)) { return vec4<f32>(select(hexc(0x3a2c2au), hexc(0x64503fu), dk < 1.5 && d.x < rx), 1.0); }
      if (dk >= -3.0 && dk < 0.0 && dx < rw + 1.5) { split += 0.55; }
      if (dk >= 0.0 && dk < 6.0 && dx < rw + 2.0) { split += 0.35; }
      if (dk >= 4.0 && dk < 26.0 && dx < rw * (1.0 - (dk - 4.0) / 24.0) + 0.3) { split -= 0.75 * (1.0 - (dk - 4.0) / 24.0); }
    }
    let ax = abs(x) / hw; if (ax > 1.25) { continue; }
    if (k <= 5.0 && ax < 1.0) {                                         // 턱을 넘는 물: 아직 부서지지 않은 매끄러운 물빛
      let gl = kvn(x * 0.6 + 40.0, v * 1.2);
      return vec4<f32>(select(mix(hexc(0x5fb4c8u), hexc(0x9ad6e2u), step(0.5, gl)), hexc(0xd4f0fau), k <= 2.0 || (k > 3.5 && gl > 0.6)), 1.0);
    }
    let big = kvn(x * 0.28 + sd * 91.0, v * 0.1 + 3.0); let fine = kvn(x * 0.8 + sd * 31.0, v * 0.95);
    let q = (1.0 - ax * ax * ax) * 0.85 + (big - 0.5) * 1.35 + (fine - 0.5) * 0.95 + 0.14 - u * 0.26 + split;
    let shade = select(1.0, 0.9, x > hw * 0.3);                         // 볕을 등진 동쪽은 한 톤 어두움
    if (q > 1.08) { return vec4<f32>(hexc(0xe2f8ffu) * shade, 0.97); }
    if (q > 0.84) { return vec4<f32>(hexc(0xbfe4f4u) * shade, 0.94); }
    if (q > 0.58) { return vec4<f32>(hexc(0x92c6deu) * shade, 0.88); }
    if (q > 0.3) { return vec4<f32>(hexc(0x6ca6c4u) * shade, 0.66); }
    if (q > 0.08) { return vec4<f32>(hexc(0x9cc6d6u), 0.28); }
    if (abs(d.x) < f.z * 1.5 + 4.0) { return vec4<f32>(8.0, 16.0, 22.0, 0.3 * (1.0 - u)); }   // 물에 젖어 어두워진 바위
  }
  return vec4<f32>(0.0);
}
// 섬의 옆면과 밑면. k: 섬 가장자리에서 남쪽으로 내려온 거리(px). 그릴 것이 없으면 r < 0
fn karst_under(w: vec2<f32>, k: f32) -> vec4<f32> {
  let t = g.wind.w; let pw = wpix(w);
  let inner = max(height(w + vec2<f32>(0.0, -(k + 14.0))), height(w + vec2<f32>(0.0, -(k + 40.0))));
  let n1 = pn(vec2<f32>(w.x, 0.0), 32.0, 51); let n2 = pn(vec2<f32>(w.x, 3.0), 4.0, 52); let n3 = pn(vec2<f32>(w.x, 5.0), 8.0, 57);
  let body = 14.0 + 70.0 * smoothstep(0.0, 0.11, inner - LAND);       // 안쪽이 넓은 섬일수록 두꺼운 덩어리
  let thick = body * (0.5 + 0.5 * n1) * (0.8 + 0.2 * n3) + 8.0 * n2 * n2;   // 아래 끝은 들쭉날쭉한 고드름 꼴
  let colr = hash2(vec2<i32>(pw.x, 7)); let col3 = hash2(vec2<i32>(pw.x / 3, 19));
  if (k >= thick) {
    // 덩굴과 뿌리: 밑동 아래로 몇 가닥이 더 늘어짐
    if (col3 > 0.8 && k < thick + 4.0 + 12.0 * hash2(vec2<i32>(pw.x / 3, 23)) && (pw.x % 3) == 1) { return vec4<f32>(mix(hexc(0x2f6a2au), hexc(0x4a8f32u), step(0.5, colr)), 1.0); }
    return vec4<f32>(0.0, 0.0, 0.0, -1.0);
  }
  let u = k / thick;
  // 사암: 위쪽은 볕 받은 황토빛, 아래로 갈수록 그늘진 갈색 → 밑동은 어두운 보랏빛 갈색
  var c = hexc(0xd2a878u);
  let lv = u * 4.2 + (bayer4(pw) - 0.5) * 0.9 + (colr - 0.5) * 0.5;
  if (lv > 3.2) { c = hexc(0x2c2228u); } else if (lv > 2.3) { c = hexc(0x44322eu); } else if (lv > 1.5) { c = hexc(0x684a36u); } else if (lv > 0.8) { c = hexc(0x94683fu); } else if (lv > 0.35) { c = hexc(0xb88a58u); }
  let bed = i32(k + 2.0 * pn(w, 16.0, 53)) % 5;
  if (bed == 0) { c = c * 0.8; } else if (bed == 1) { c = c * 1.07; }                           // 층리: 어두운 줄과 그 아래 밝은 턱
  if (col3 > 0.9 || hash2(vec2<i32>(pw.x / 2, 31 + i32(k) / 9)) > 0.9) { c = c * 0.72; }       // 세로 절리
  if (k <= 2.5) { c = hexc(0x4f3a2cu); }                                                       // 섬 윗면 바로 아래의 처마 그늘
  // 가장자리에서 흘러내린 수풀, 벽에 붙은 덤불
  let drape = 3.0 + 9.0 * pn(vec2<f32>(w.x, 9.0), 8.0, 54);
  if (k > 1.5 && k < drape) { c = mix(hexc(0x3d8430u), hexc(0x62a83cu), step(0.55, hash2(pw / vec2<i32>(2, 2)))); if (k > drape - 1.5) { c = hexc(0x275c28u); } }
  else if (pn(w, 5.0, 56) > 0.8 && u < 0.7) { c = mix(hexc(0x2f6a2au), hexc(0x4a8f32u), step(0.5, colr)); }
  else if (col3 > 0.8 && (pw.x % 3) == 1) { c = hexc(0x2f6a2au); }                             // 덩굴 줄기
  if (blight(w + vec2<f32>(0.0, -k)) > 0.58 && hash2(pw / vec2<i32>(1, 2) + vec2<i32>(3, 0)) > 0.94) { c = hexc(0xb45cffu) * (0.7 + 0.3 * sin(t * 2.2 + f32(pw.x))); }
  return vec4<f32>(c, 1.0);
}
// 섬 윗면
fn karst_land(w: vec2<f32>, h: f32) -> vec3<f32> {
  let t = g.wind.w; let pw = wpix(w); let by = bayer4(pw); let grit = hash2(pw);
  let b = kband(h);
  let gv = grove(w); let bl = blight(w);
  var c = hexc(0x4a9a3cu);
  if (b == 0) {
    // 가장자리: 맨 사암 턱. 금이 가 있고, 안쪽에서 풀이 번져 나옴
    c = mix(hexc(0xd6b486u), hexc(0xbf9a6eu), step(0.5, pn(w, 8.0, 71)));
    if (abs(pn(w, 16.0, 72) - 0.5) < 0.03) { c = hexc(0x7d5f48u); }
    if (h < LAND + 0.004) { c = hexc(0xf0dcb0u); }
    else if (grit > 0.92) { c = c * 0.88; }
    if (pn(w, 8.0, 73) > 0.58 + 0.3 * (LAND + 0.014 - h) / 0.014) { c = mix(hexc(0x4a9a3cu), hexc(0x62b045u), step(0.5, by)); }
  } else if (b < 4) {
    // 풀밭: 밝은 연두에서 짙은 초록까지 넓은 얼룩
    let m = pn(w, 40.0, 74) * 0.55 + pn(w, 10.0, 75) * 0.45;
    let i = clamp(i32(floor(m * 4.6 - 0.3 + (by - 0.5) * 1.0)), 0, 3);
    if (i == 0) { c = hexc(0x357534u); } else if (i == 1) { c = hexc(0x448c39u); } else if (i == 2) { c = hexc(0x58a23fu); } else { c = hexc(0x78b84au); }
    c = c * (1.0 + 0.035 * f32(b - 2));
    // 숲이 우거진 자리는 나무 그늘이 진 짙은 바닥
    let gk = clamp((gv - 0.5) / 0.045, 0.0, 1.0);
    if (by < gk) { c = mix(hexc(0x27592eu), hexc(0x2f6a33u), step(0.5, pn(w, 8.0, 76))); }
    let tf = hash2(pw / vec2<i32>(2, 1) + vec2<i32>(5, 9));
    if (tf > 0.95) { c = c * 0.86; } else if (tf < 0.035) { c = c * 1.1 + vec3<f32>(6.0, 8.0, 0.0); }
    let fl = hash2(pw + vec2<i32>(31, 17));
    if (gk < 0.3 && fl > 0.9955) { c = hexc(0xfff6e0u); if (fl > 0.9985) { c = hexc(0xffe066u); } else if (fl > 0.997) { c = hexc(0xff9ec4u); } }
    // 연못: 옥빛 물, 밝은 물가
    let qd = (w + 0.5) / WORLD;
    let pd = noisep((qd.x + 0.83) * 20.0, (qd.y + 0.29) * 20.0, 1, 20) + (pn(w, 10.0, 88) - 0.5) * 0.02;
    if (b <= 2 && pd < 0.2 && h > LAND + 0.03) {
      if (pd > 0.186) { c = hexc(0xe2d2a4u); }
      else { c = mix(hexc(0x2f97a6u), hexc(0x52bcc0u), step(0.16, pd)); if (hash2(pw + vec2<i32>(i32(t * 3.0), 13)) > 0.985) { c = hexc(0xdffaf4u); } }
    }
  } else {
    // 꼭대기: 사암 너럭바위. 격자처럼 금이 가고 틈마다 이끼
    c = mix(hexc(0xd0ac7eu), hexc(0xba9568u), step(0.5, pn(w, 20.0, 79)));
    if (abs(pn(w, 16.0, 77) - 0.5) < 0.022 || abs(pn(w, 8.0, 78) - 0.5) < 0.016) { c = hexc(0x775a44u); }
    else if (pn(w, 8.0, 80) > 0.66) { c = mix(hexc(0x4a9a3cu), hexc(0x62b045u), step(0.5, by)); }
    else if (grit > 0.92) { c = c * 0.9; }
  }
  // 오염: 풀이 누렇게 마르고, 짙은 곳은 보랏빛 결정질 딱지가 덮임
  if (b > 0) {
    let wk = clamp((bl - 0.64) / 0.05, 0.0, 1.0);
    if (by < wk * 0.9) { c = mix(hexc(0x9a9448u), hexc(0x7e783cu), step(0.5, pn(w, 8.0, 89))); }
    let dk = clamp((bl - 0.7) / 0.03, 0.0, 1.0);
    if (by < dk) {
      c = mix(hexc(0x4c3a62u), hexc(0x3a2c4eu), step(0.5, pn(w, 16.0, 90)));
      if (abs(pn(w, 8.0, 91) - 0.5) < 0.03) { c = hexc(0x241a30u); }
      if (abs(pn(w, 16.0, 92) - 0.5) < 0.02) { c = hexc(0xb45cffu) * (0.72 + 0.28 * sin(t * 2.0 + f32(pw.x + pw.y) * 0.3)); }
    }
  }
  // 단: 북쪽이 높으면 사암 턱의 옆면이 보이고, 왼쪽 위가 높으면 그늘, 오른쪽 아래가 낮으면 볕 받는 모서리
  let bn = kband(height(w + vec2<f32>(0.0, -4.0)));
  if (bn > b) {
    c = mix(hexc(0x8a6646u), hexc(0xa87c52u), f32(kband(height(w + vec2<f32>(0.0, -2.0))) > b));
    c = c * (0.92 + 0.16 * hash2(vec2<i32>(pw.x / 2, pw.y)));
    if (hash2(vec2<i32>(pw.x, 3)) > 0.86) { c = c * 0.76; }
  } else if (kband(height(w + vec2<f32>(-3.0, -3.0))) > b) { c = c * 0.76; }
  else if (b >= 1 && kband(height(w + vec2<f32>(2.0, 3.0))) < b) { c = c * 1.1 + vec3<f32>(8.0, 8.0, 0.0); }
  if (b > 0 || h > LAND) { c = karst_stream(w, c, bn > b); }
  // 둥지 군락 (적의 것: 어느 테마에서나 같은 보랏빛)
  let kc = creep(w);
  if (kc > 0.0) {
    var pc = mix(hexc(0x4a1d6bu), hexc(0x2e1048u), step(0.5, pn(w, 16.0, 8)));
    if (abs(pn(w, 8.0, 7) - 0.5) < 0.035) { pc = hexc(0x6a2c90u); }
    if (hash2(pw) > 0.985) { pc = hexc(0x7fd94eu) * (0.7 + 0.3 * sin(t * 3.0 + f32(pw.x))); }
    c = mix(c, pc, step(grit, kc * 1.15));
  }
  return min(c, vec3<f32>(255.0));
}
fn karst_world(w: vec2<f32>) -> vec3<f32> {
  let h = height(w);
  if (h >= LAND) { return karst_land(w, h); }
  // 북쪽으로 섬 가장자리를 찾음: 바로 위를 보고, 없으면 15.5px 간격으로 훑음 (높이 계산이 이 바닥에서 가장 무거움)
  var k = -1.0;
  if (height(w + vec2<f32>(0.0, -7.0)) >= LAND) { k = 7.0; }
  else {
    for (var i = 1; i <= 9; i++) { if (height(w + vec2<f32>(0.0, -15.5 * f32(i))) >= LAND) { k = 15.5 * f32(i); break; } }
  }
  if (k > 0.0) {                                                        // 걸린 구간을 반씩 좁힘 (1px 까지)
    var lo = select(max(7.0, k - 15.5), 0.0, k < 8.0); var hi = k;
    for (var j = 0; j < 4; j++) { let m = (lo + hi) * 0.5; if (height(w + vec2<f32>(0.0, -m)) >= LAND) { hi = m; } else { lo = m; } }
    k = hi;
  }
  var c = vec3<f32>(0.0); var rock = false;
  if (k > 0.0) { let u = karst_under(w, k); if (u.a > 0.0) { c = u.rgb; rock = true; } }
  if (!rock) {
    c = karst_valley(w);
    // 섬이 골짜기에 드리운 그림자: 높이 떠 있으므로 오른쪽 아래로 멀찍이 떨어짐
    if (height(w + vec2<f32>(-40.0, -120.0)) >= LAND) { c = c * 0.55 + vec3<f32>(0.0, 1.0, 5.0); }
    c = valley_pool(w, c);
  }
  if (k > 0.0) { let q = cascade(w, k); c = mix(c, q.rgb, q.a); }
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

var<private> hole_q: vec2<f32>;
var<private> hole_floor: vec3<f32>;
fn floor_colour(p: vec2<f32>) -> vec3<f32> {
  // 블랙홀이 있으면 휘어 보이는 자리의 땅을 읽음 (엔진이 점마다 이 함수를 한 번 부르므로, 결과를 적어 두고 shade 에서 다시 씀)
  hole_q = p;
  if (g.water.w > 0.0) { hole_q = hole_bend(p); }
  let w = world_at(hole_q);
  if (g.ground.x > 1.5) { hole_floor = karst_world(w); } else if (g.ground.x > 0.5) { hole_floor = desert_world(sink_warp(w)); } else { hole_floor = grass_world(w); }
  return hole_floor;
}
// ---- 테두리는 검정 한 가지 색
// 엔진은 물체 둘레 1픽셀을 (6, 8, 14)로 칠한 뒤 그 위에 빛 번짐·시간대 색·안개를 얹어서, 불꽃이나 실드 옆, 모래 먼지 속에서는 테두리가 회색·갈색으로 떠 보임.
// 여기서 테두리 픽셀(물체가 아닌데 상하좌우에 물체가 있는 픽셀)을 다시 찾아 순검정으로 덮음. 연기 같은 이펙트 그림은 이 뒤에 그대로 얹힘.
fn outline_at(p: vec2<i32>) -> bool {
  return is_object(p + vec2<i32>(-1, 0)) || is_object(p + vec2<i32>(1, 0)) || is_object(p + vec2<i32>(0, -1)) || is_object(p + vec2<i32>(0, 1));
}
// 낮게 흐르는 안개·모래 먼지: 땅(과 땅 그림자) 위에만 깔리고, 서 있는 것·날아다니는 것은 그 위로 솟음
fn haze(p: vec2<f32>, colour0: vec3<f32>, info: vec2<u32>) -> vec3<f32> {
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

// ---- 블랙홀
// 선으로 그리지 않고 화면의 점마다 계산함: 둘레의 장면(땅·절벽·적 모두)이 중력 렌즈로 휘어 보이고, 가스 원반이 안쪽일수록 빠르게 돎.
// 켜져 있으면 g.water.w = 1, 값은 ex(52..63): x, y, 끄는 반경, 그림자 반지름, 렌즈 세기, 원반 밝기, 원반 크기, 시간, 붕괴 진행(-1 이면 아님), 폭발 반경, 기체 x, 기체 y
fn hole_offset(p: vec2<f32>, c: vec2<f32>) -> vec2<f32> {   // 중심에서 화면 점까지 (화면 px, 내림 없이)
  let w = g.cam.xy + vec2<f32>(p.x - g.view.x * 0.5 - g.shake.x, (p.y - g.view.y * 0.5 - g.shake.y) / g.view.z);
  let d = wd(w, c); return vec2<f32>(d.x, d.y * g.view.z);
}
// 중력 렌즈: 화면의 점 p 에 실제로 보이는 자리. 그림자 둘레에서는 중심 쪽(고리 안쪽은 반대편)의 장면이 보이고 살짝 감겨 돎. 붕괴할 때는 충격파가 장면을 밀어냄
fn hole_bend(p: vec2<f32>) -> vec2<f32> {
  let s = hole_offset(p, vec2<f32>(ex(52), ex(53))); let d = max(length(s), 0.4); let dir = s / d; let bk = ex(60);
  var o = s;
  if (bk >= 0.0) { o = s - dir * hole_wave(s, bk).x * 8.0; }
  else {
    let R = ex(54); if (d >= R) { return p; }
    let lens = ex(56); let rE = ex(55) * 1.75; let edge = 1.0 - d / R; let fall = edge * edge;
    let sr = dir * (d - lens * fall * (rE * rE / d + 5.0 * edge)); let tw = lens * fall * fall * 0.9; let cs = cos(tw); let sn = sin(tw);
    o = vec2<f32>(sr.x * cs - sr.y * sn, sr.x * sn + sr.y * cs);
  }
  return clamp(floor(p - s + o), vec2<f32>(0.0), g.view.xy - 1.0) + 0.5;
}
// 충격파: (미는 세기, 물결 안의 자리)
fn hole_wave(s: vec2<f32>, bk: f32) -> vec2<f32> {
  let rr = ex(61) * (0.1 + 1.45 * (1.0 - pow(1.0 - bk, 3.2))); let wv = (length(vec2<f32>(s.x, s.y / g.view.z)) - rr) / (2.5 + 5.0 * bk);
  return vec2<f32>(exp(-wv * wv) * pow(1.0 - bk, 1.7), wv);
}
// 휜 자리의 물체에 입히는 음영 (엔진 light.wgsl 의 물체 명암과 같은 셈)
fn object_lit(p: vec2<i32>, info: vec2<u32>) -> vec3<f32> {
  let c = textureLoad(colour_tex, p, 0).rgb * 255.0;
  if (g.light.w < 0.5 || (info.g & LAMP) != 0u) { return c; }
  let k = i32(info.g & 3u); let h = i32(info.r); let lx = g.light.x; let ly = g.light.y; let wx = abs(lx);
  let sx = select(select(0, -1, lx < -0.2), 1, lx > 0.2); var f = 1.0;
  if (height_at(p + vec2<i32>(0, -1)) > h) { f = 0.82 + 0.3 * ly; }
  if (sx != 0) {
    let toward = height_at(p + vec2<i32>(sx * 2 * k, 0)); let away = height_at(p - vec2<i32>(sx * 2 * k, 0));
    if (toward >= h + 2 * k) { f *= 1.0 - 0.38 * wx; } else if (toward < h - k) { f *= 1.0 + 0.28 * wx; }
    if (away < h - k && toward >= h - k) { f *= 1.0 - 0.16 * wx; }
  }
  if (ly < -0.2 && height_at(p + vec2<i32>(0, -3 * k)) > h + 4 * k) { f *= 1.0 + 0.3 * ly; }
  if (ly > 0.2 && height_at(p + vec2<i32>(0, 3 * k)) > h + k) { f *= 1.0 - 0.3 * ly; }
  return px(c * f * 0.92 * vec3<f32>(0.95, 1.0, 1.06));
}
// 둘레로 이어지는 잡음 (a: 각도 칸, 한 바퀴 = n 칸)
fn ringn(a: f32, y: f32, n: i32, seed: i32) -> f32 {
  let i = floor(vec2<f32>(a, y)); let f = vec2<f32>(a, y) - i; let u = f * f * (3.0 - 2.0 * f);
  let x0 = wrapi(i32(i.x), n); let x1 = wrapi(i32(i.x) + 1, n); let y0 = i32(i.y) + seed * 977;
  return mix(mix(hash2(vec2<i32>(x0, y0)), hash2(vec2<i32>(x1, y0)), u.x), mix(hash2(vec2<i32>(x0, y0 + 1)), hash2(vec2<i32>(x1, y0 + 1)), u.x), u.y);
}
fn gas(ang: f32, rho: f32, t: f32) -> f32 {   // 도는 가스의 결: 길게 늘어난 줄무늬. 안쪽일수록 빨리 돌아 감기므로 두 장을 번갈아 섞어 풀어 줌
  let om = 5.5 / pow(max(rho, 0.6), 1.5); var v = 0.0;
  for (var k = 0; k < 2; k++) {
    let f = fract(t * 0.45 + f32(k) * 0.5); let cyc = i32(floor(t * 0.45 + f32(k) * 0.5));
    let a = (ang / 6.2832 + 0.5 - om * f * 0.36) ;
    let n = ringn(a * 9.0, rho * 5.0, 9, 3 + k * 7 + (cyc % 16) * 2) * 0.55 + ringn(a * 23.0, rho * 11.0, 23, 5 + k * 7 + (cyc % 16) * 2) * 0.45;
    v += n * (1.0 - abs(f * 2.0 - 1.0));
  }
  return v;
}
fn hot(k: f32) -> vec3<f32> {   // 온도 색: 바깥 어두운 남보라 → 푸른 회색 → 거의 흰색
  let c = mix(vec3<f32>(34.0, 24.0, 66.0), vec3<f32>(116.0, 112.0, 190.0), smoothstep(0.05, 0.45, k));
  return mix(c, vec3<f32>(238.0, 236.0, 255.0), smoothstep(0.4, 1.0, k));
}
fn hole(p: vec2<f32>, colour: vec3<f32>, info: vec2<u32>) -> vec3<f32> {
  let c = vec2<f32>(ex(52), ex(53)); let R = ex(54); let rs = ex(55); let lens = ex(56); let da = ex(57); let ds = ex(58); let t = ex(59); let bk = ex(60);
  let s = hole_offset(p, c); let d = max(length(s), 0.4);
  let speck = hash2(vec2<i32>(p)) - 0.5;
  if (bk >= 0.0) {
    // 붕괴: 짧은 섬광 → 공간을 밀고 나가는 충격파(장면이 밀려 보임) → 식어 가는 가스가 흩어짐
    let br = ex(61); let e = 1.0 - pow(1.0 - bk, 3.2); let sq = vec2<f32>(s.x, s.y / g.view.z); let dq = length(sq);
    if (dq > br * 1.9) { return colour; }
    let w2 = hole_wave(s, bk); var o = colour * (1.0 + 0.3 * w2.x * select(-0.7, 1.0, w2.y > 0.0));
    let ang = atan2(sq.y, sq.x); let u = dq / (br * (0.35 + 0.75 * e));
    let n = ringn((ang / 6.2832 + 0.5) * 9.0, u * 2.2 - e * 1.5, 9, 41) * 0.55 + ringn((ang / 6.2832 + 0.5) * 31.0, u * 5.0 - e * 3.0, 31, 43) * 0.45;
    let cloud = smoothstep(0.36, 0.7, n + 0.3 * (1.0 - u) - 0.25 * bk) * smoothstep(1.05, 0.5, u) * pow(1.0 - bk, 1.1);
    let heat = clamp((1.0 - bk * 1.25) * (1.35 - u) * (0.55 + 0.7 * n) + speck * 0.08, 0.0, 1.0);
    let lit = exp(-dq * dq / (br * br * 0.9)) * pow(max(0.0, 1.0 - bk * 1.8), 1.5); o = o * (1.0 + lit * vec3<f32>(0.95, 0.95, 1.35)) + lit * vec3<f32>(16.0, 15.0, 34.0);
    o = mix(o, hot(heat), clamp(cloud * 1.15 + speck * 0.05, 0.0, 0.92));
    let fl = exp(-d * d / (br * br * 0.16)) * pow(max(0.0, 1.0 - bk * 4.0), 1.3) + exp(-d * d / 110.0) * pow(max(0.0, 1.0 - bk * 1.8), 1.6);
    return mix(o, vec3<f32>(244.0, 242.0, 255.0), clamp(fl * 1.3, 0.0, 1.0));
  }
  if (d > R) { return colour; }
  let edge = 1.0 - d / R; var o = colour;   // 이미 휜 장면
  o *= 1.0 - lens * (0.62 * exp(-pow(d / (rs * 3.4 + 1.0), 2.0)) + 0.14 * edge);   // 빛을 빼앗겨 둘레가 어두움
  // 빨려드는 먼지: 나선으로 감기며 안쪽으로 흐르는 옅은 결
  let g2 = vec2<f32>(s.x, s.y / g.view.z); let rg = length(g2); let lr = log(rg / rs);
  let ad = fract(atan2(g2.y, g2.x) / 6.2832 + 0.5 + 0.42 * lr - t * 0.16 + 4.0);
  let dn = ringn(ad * 7.0, lr * 2.2 + t * 1.5, 7, 11) * 0.6 + ringn(ad * 19.0, lr * 4.5 + t * 2.4, 19, 13) * 0.4;
  let dust = smoothstep(0.55, 0.86, dn) * smoothstep(1.0, 0.45, rg / (R * 1.05)) * da;
  let near = smoothstep(R * 0.6, rs * 2.2, rg); let base = mix(o * 1.25 + 14.0, vec3<f32>(176.0, 172.0, 216.0), near * 0.75);   // 멀리서는 그 땅의 흙·물보라 색, 가까울수록 달궈진 빛
  o = mix(o, base, clamp(dust * (0.4 + 0.3 * near) + speck * 0.06 * dust, 0.0, 0.7));
  // 가스 원반: 기울어진 얇은 원반. 다가오는 쪽이 더 밝음
  let tl = -0.36; let q = vec2<f32>(s.x * cos(tl) + s.y * sin(tl), -s.x * sin(tl) + s.y * cos(tl));
  let k = vec2<f32>(q.x, q.y / 0.27); let rho = length(k) / rs; let an = atan2(k.y, k.x); let side = 1.0 + 0.7 * dot(normalize(k + vec2<f32>(0.001)), vec2<f32>(-0.94, 0.34));
  let body = smoothstep(1.25, 1.6, rho) * smoothstep(3.9 * ds, 1.9 * ds, rho);
  let gs = gas(an, rho, t); let hd = clamp(body * (0.25 + 1.25 * gs) * side * pow(1.75 / max(rho, 1.0), 1.1), 0.0, 1.3) * da;
  let dcol = hot(clamp(hd + speck * 0.07, 0.0, 1.0)); let dal = clamp(body * da * (0.25 + 1.5 * gs) * smoothstep(0.0, 0.25, hd) + speck * 0.05 * body, 0.0, 0.97);
  if (q.y < 0.0) { o = mix(o, dcol, dal); }                         // 뒤쪽 절반
  // 원반 뒤쪽의 빛이 그림자 위로 휘어 넘어온 띠 (위가 밝고 아래는 희미함)
  let up = 0.35 + 0.65 * smoothstep(0.35, -0.75, q.y / d); let hb = d / rs;
  let arc = smoothstep(1.02, 1.16, hb) * smoothstep(1.78, 1.2, hb) * up * (0.45 + 0.8 * gas(an, 1.5 + hb, t * 0.8)) * (0.75 + 0.35 * side) * da;
  o = mix(o, hot(clamp(arc + speck * 0.06, 0.0, 1.0)), clamp(arc * 1.1, 0.0, 0.92));
  // 그림자(빛이 빠져나오지 못하는 곳)
  o = mix(vec3<f32>(2.0, 1.0, 5.0), o, smoothstep(rs - 0.4, rs + 0.7, d));
  if (q.y >= 0.0) { o = mix(o, dcol, dal); }                        // 앞쪽 절반
  return o;
}
fn shade(p: vec2<f32>, colour0: vec3<f32>, info0: vec2<u32>) -> vec3<f32> {
  var q = p; var c = colour0; var info = info0; let on = g.water.w > 0.0; var ship = false;
  if (on) {
    let s = hole_offset(p, vec2<f32>(ex(62), ex(63))); ship = (info0.g & OBJECT) != 0u && i32(info0.r) > 22 && dot(s, s) < 576.0;   // 기체는 휘지 않음
    let b = hole_q - (floor(p) + 0.5);
    if (!ship && dot(b, b) >= 0.5) {   // 휘어 보이는 자리의 장면: 물체면 물체 그림, 아니면 floor_colour 가 적어 둔 땅
      let i = vec2<i32>(hole_q); q = hole_q; info = info_at(i); c = hole_floor;
      if ((info.g & OBJECT) != 0u) { c = object_lit(i, info); }
      else if (g.light.z > 0.5 && outline_at(i)) { c = vec3<f32>(6.0, 8.0, 14.0); }
      else if ((info.g & SHADOW) != 0u) { c = hole_floor * 0.53; }
    }
  }
  c = haze(q, c, info);
  if (!on || ship) { return c; }
  return hole(p, c, info0);
}
