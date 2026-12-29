// Ace Survivors 바닥 셰이더 (Susuki 조명 패스에 끼워 넣음).
//
// 게임 규칙의 지형 함수 W.height(x, y) 를 그대로 다시 계산해서, 땅·바다·사막의 경계가 게임 판정과 한 점도 어긋나지 않게 그립니다.
// 게임이 넘겨 주는 값:
//   g.ground  = (테마 0 초원·바다 / 1 사막 / 2 석림(협곡. 땅은 구워 둔 그림) / 3 가상 훈련장, 높이 보정(사막 +0.06 · 석림 −0.05), 싱크홀 수, 군락 수)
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
// 이 테마의 땅은 미리 구워 둔 그림(sk/art/karst-bake.mjs)임. 게임이 그 그림을 가장 뒤에 깔린 스프라이트로 넘기고, 여기서 점마다 정보를 읽어 색으로 바꿈.
//   R = 색 번호 (색 계단 × 8 + 밝기 0..7) — 햇빛·바위가 드리운 그림자·틈새의 그늘은 이미 셈해져 있음
//   G = 높이 + 160 (협곡 바닥 −134 .. 섬 위의 나무 +26)
//   B = 물: 0 고인 물 / 1..250 흐르는 차례 / 255 떨어지는 물.  오염의 빛나는 틈: 깜박이는 차례.  나머지: 1 볕 드는 자리 / 0 그늘
// 여기서 하는 일: 물을 움직이고, 움직이는 것(기체·적·미사일)의 그림자를 높이만큼 떨어뜨리고, 등불을 비추고, 물체 둘레에 테두리를 두름
// 밝기를 바꿀 때는 색을 곱하지 않고 색 계단을 오르내림 (팔레트에 없는 색이 생기지 않게)
var<private> KPAL: array<u32, /*KN*/> = array<u32, /*KN*/>(/*KPAL*/);
const KWATER: i32 = /*KWATER*/; const KOBS: i32 = /*KOBS*/; const KGLOW: i32 = /*KGLOW*/; const KHULL: i32 = /*KHULL*/; const KVIOL: i32 = /*KVIOL*/;
const KSUN: vec3<f32> = vec3<f32>(-0.936, 0.351, 0.843);   // 해가 있는 쪽 (수평 거리 1 마다 높이 0.843)
// 명암까지 칠해 온 모형 (4 부딪히는 것 / 5 배경. karst-models.mjs): 엔진의 물체 명암을 다시 입히지 않음
// 지금 스테이지의 테마. 셰이더를 테마마다 따로 만들어 바꿔 끼움(sk-render.js 의 themed): 쓰지 않는 테마의 계산은 아예 들어가지 않음
override WORMS: i32 = 0;   // 2: 유리눈 · 1: 잠행충이 땅을 바꾸는 중 (사막에서 벌레나 구덩이가 보일 때만 이 셰이더로 바꿔 끼움)
override THEME: i32 = 0;   // 0 예전 초원 / 1 예전 사막 / 2 석림 / 3 가상 훈련장 / 4 바다와 섬 / 5 새 사막
fn is_karst() -> bool { return THEME == 2; }
fn is_painted(i: vec2<u32>) -> bool { return is_karst() && (i.g & OBJECT) != 0u && ((i.g >> 8u) == 4u || (i.g >> 8u) == 5u); }
const KFST: i32 = /*KFST*/; const KFLF: i32 = /*KFLF*/;   // 작은 뜬 섬의 돌·숲 색 계단
fn is_scenery(i: vec2<u32>) -> bool { return (i.g >> 8u) == 5u; }   // 부딪히지 않는 것(탑·석등·뜬 바위): 테두리 없이 땅과 함께 물러남
fn is_land(i: vec2<u32>) -> bool { return (i.g & OBJECT) != 0u && (i.g >> 8u) == 3u && i.r < 2u; }
fn is_body(p: vec2<i32>) -> bool { let i = info_at(p); return (i.g & OBJECT) != 0u && !is_land(i) && !is_scenery(i) && !((i.g >> 8u) == 4u && i.r < 19u); }
fn kpal(n: i32) -> vec3<f32> { return hexc(KPAL[clamp(n, 0, /*KN*/ - 1)]); }
// 화면의 점 → 땅 그림의 점 (정수. 카메라가 움직여도 무늬가 떨리지 않게 스프라이트와 똑같이 반올림)
fn kpos(p: vec2<i32>) -> vec2<f32> {
  let o = floor(vec2<f32>(g.view.x * 0.5 - g.cam.x, g.view.y * 0.5 - g.cam.y * g.view.z) + 0.5) + g.shake.xy;
  return vec2<f32>(p) - o;
}
// 움직이는 것이 드리운 그림자: 점에서 해 쪽으로 올라가며, 그 높이에 물체가 있는지 화면의 높이 그림에서 찾음
fn shade_cast(p: vec2<i32>, z: f32) -> bool {
  let t0 = max(2.0, -z / KSUN.z);
  for (var k = 0; k < 40; k++) {
    let t = t0 + f32(k) * 1.4; let h = z + t * KSUN.z;
    let i = info_at(p + vec2<i32>(floor(vec2<f32>(KSUN.x * t, KSUN.y * t * g.view.z - KSUN.z * t) + 0.5)));
    if ((i.g & OBJECT) != 0u && !is_land(i) && abs(f32(i.r) - h) < 1.3) { return true; }
  }
  return false;
}
// 육각기둥 무늬: (칸 번호의 난수, 가장자리까지의 거리)
fn khex(w: vec2<f32>) -> vec2<f32> {
  let s = vec2<f32>(13.0, 11.258); let b0 = i32(floor(w.y / s.y)); var d0 = 1e9; var d1 = 1e9; var id = vec2<i32>(0);
  for (var b = b0 - 1; b <= b0 + 1; b++) { let odd = f32(b & 1) * 0.5; let a0 = i32(floor(w.x / s.x - odd));
    for (var a = a0 - 1; a <= a0 + 1; a++) { let d = length(vec2<f32>((f32(a) + odd + 0.5) * s.x, (f32(b) + 0.5) * s.y) - w - 0.5); if (d < d0) { d1 = d0; d0 = d; id = vec2<i32>(a, b); } else if (d < d1) { d1 = d; } } }
  return vec2<f32>(hash2(id), d1 - d0);
}
fn halo_on(p: vec2<f32>, c: vec3<f32>) -> vec3<f32> {
  let acc = halo_fx(vec2<i32>(p)); let m = max(acc.r, max(acc.g, acc.b)); if (m < 3.0) { return c; }
  let a = min(170.0, m * 1.5) / 255.0; return acc / m * 255.0 * a + c * (1.0 - a);
}
// ---- 협곡에 고인 안개 (운해)
// 비행 고도보다 한참 아래(높이 FOG_Z 언저리)에 안개의 면이 있고, 그 면이 구름결을 따라 솟고 꺼지며 바람에 흘러감. 땅이 그 면보다 깊을수록 짙게 잠기므로
// 바위기둥과 대지는 안개 위로 솟고, 광석·뜬 섬·적·탄·기체는 가려지지 않음. 큰 뜬 섬이 뜯겨 나온 구덩이 둘레는 비워 둠.
const FOG_Z: f32 = -66.0;
const KISLES = array<vec3<f32>, 3>(/*KISLES*/);   // 큰 뜬 섬 (x, y, 반지름) px
fn fog_n(w: vec2<f32>, t: f32) -> f32 {   // 구름결 0..1: 큰 덩이, 다른 빠르기로 흐르는 중간 덩이가 겹쳐 모양이 천천히 바뀜
  let a = vec2<f32>(w.x - t * 7.0, w.y * 2.0 - t * 2.4); let b = vec2<f32>(w.x - t * 11.0, w.y * 2.0 + t * 3.0);
  let k = pn(a, 256.0, 51) * 0.5 + pn(b, 128.0, 52) * 0.3;
  return k + (1.0 - abs(pn(vec2<f32>(w.x - t * 9.0, w.y * 2.0 - t) + k * 60.0, 64.0, 53) * 2.0 - 1.0)) * 0.2;   // 뭉게뭉게한 가장자리
}
fn karst_fog(u: vec2<f32>, z: f32) -> vec4<f32> {   // (색, 짙기)
  if (g.ground2.x <= 0.0 || z > FOG_Z + 30.0) { return vec4<f32>(0.0); }
  let w = vec2<f32>(u.x, (u.y + FOG_Z) / g.view.z); var open = 1.0;   // 땅이 아니라 안개의 면에서 읽어, 울퉁불퉁한 땅 위로도 구름결이 끊기지 않음
  for (var i = 0; i < 3; i++) { let q = KISLES[i]; let d = wd(w, q.xy); let y = d.y - clamp(d.y, 0.0, 112.0); open = min(open, smoothstep(q.z + 6.0, q.z + 90.0, length(vec2<f32>(d.x, y)))); }
  if (open <= 0.0) { return vec4<f32>(0.0); }
  let t = g.wind.w; let n = fog_n(w, t); let top = FOG_Z + (n - 0.5) * 84.0;
  let deep = clamp((top - z) / 44.0, 0.0, 1.0); let bank = smoothstep(0.42, 0.68, n);
  let a = deep * (0.14 + 0.62 * bank) * open * g.ground2.x;
  let bx = vec2<i32>(u) & vec2<i32>(1); let dz = f32((bx.x ^ bx.y) * 2 + bx.y) * 0.25 + 0.125;   // 2×2 점 무늬로 단계 사이를 이음
  let st = floor(a * 7.0 + dz) / 7.0; if (st <= 0.0) { return vec4<f32>(0.0); }
  let lit = (n - fog_n(w + vec2<f32>(-7.0, 3.0), t)) * 9.0 + (n - 0.5) * 1.6;   // 해를 향한 쪽이 밝은 뭉게구름
  let tone = clamp(floor(lit * 2.0 + dz + 1.0), 0.0, 3.0);
  return vec4<f32>(g.ground2.yzw * (0.72 + 0.16 * tone), st);
}
fn karst_px(p: vec2<i32>) -> vec3<f32> {
  let tx = vec3<i32>(textureLoad(colour_tex, p, 0).rgb * 255.0 + 0.5); let t = g.wind.w;
  let z = f32(tx.g) - 160.0; let u = kpos(p); let w = vec2<f32>(u.x, floor((u.y + z) / g.view.z)); let pw = wpix(w);
  var ramp = tx.r >> 3u; var st = tx.r & 7; let aux = tx.b; var glow = 0.0;
  if (ramp == KWATER) {
    if (aux == 255) {   // 떨어지는 물: 가닥마다 빠르기가 다르고, 내려갈수록 희게 부서짐
      let s = hash2(vec2<i32>(pw.x, 5)); let v = -z; let sp = 62.0 + 46.0 * hash2(vec2<i32>(pw.x / 3, 9));
      let n = vnoise(vec2<f32>(u.x * 5.0 + s * 3.0, v - t * sp), 7.0) * 0.6 + vnoise(vec2<f32>(u.x * 9.0, v * 1.0 - t * sp * 1.3 + 91.0), 13.0) * 0.4;
      st = clamp(st - 1 + i32(floor(n * 3.6 + s * 0.7 + smoothstep(70.0, 128.0, v) * 1.2 - 0.4)), 3, 7);
    } else if (aux > 0) {   // 개울: 물살을 따라 흰 결이 떠내려감
      let q = f32(aux) - t * 17.0; let n = vnoise(vec2<f32>(q, u.x * 1.7 + w.y * 1.3), 5.0);
      if (n > 0.7) { st += 2; } else if (n > 0.56) { st += 1; } else if (n < 0.24) { st -= 1; }
    } else {   // 강과 소: 느리게 미끄러지는 넓은 결, 가끔 반짝임
      let n = vnoise(vec2<f32>(w.x - t * 5.0, w.y * 2.4 + t * 1.5), 21.0) * 0.6 + vnoise(vec2<f32>(w.x + t * 3.0, w.y * 3.2), 9.0) * 0.4;
      if (n > 0.64) { st += 1; } else if (n < 0.36) { st -= 1; }
      let gl = vnoise(vec2<f32>(w.x - t * 7.0, w.y * 3.6), 4.0); if (n > 0.52 && gl > 0.86) { st += 2; }
    }
    st = clamp(st, 0, 7);
  } else if (ramp == KGLOW) { st = clamp(st + i32(floor(0.5 + 1.5 * sin(t * 1.5 + f32(aux) * 0.41))), 0, 6); glow = 1.0; }
  else if (ramp == KVIOL) { st = clamp(st + i32(floor(0.5 + 1.2 * sin(t * 2.1 + f32(aux) * 0.2))), 1, 7); glow = 1.0; }   // 적의 기기: 자홍빛 맥동
  // 둥지의 군락: 둘레 땅이 검은 육각기둥으로 굳고 틈에서 빛이 샘
  if (z > -14.0 && z < 17.0 && ramp != KWATER) {
    let kc = creep(w);
    if (kc > 0.0) {
      let hx = khex(w);
      if (hx.x < kc * 1.5 && kc > 0.12) {
        if (hx.y < 1.6) { ramp = select(KOBS, KGLOW, hash2(vec2<i32>(i32(hx.x * 4096.0), 3)) < 0.45); st = select(0, 2 + i32(floor(1.5 + 1.4 * sin(t * 1.7 + hx.x * 40.0))), ramp == KGLOW); }
        else { ramp = KOBS; let e = khex(w + vec2<f32>(-2.0, 0.0)); st = select(select(2, 3, fract(hx.x * 37.0) < 0.35), 5, e.x != hx.x || e.y < 1.6); if (khex(w + vec2<f32>(2.0, 0.0)).x != hx.x) { st = 1; } }
      }
    }
  }
  if ((ramp == KWATER || aux == 1) && ramp != KGLOW && ramp != KVIOL && shade_cast(p, z)) { st = max(st - 2, 0); }
  var c = kpal(ramp * 8 + st);
  // 빛나는 틈의 번짐
  if (glow < 0.5 && ramp == KOBS) {
    var n = 0.0; for (var k = 0; k < 4; k++) { let o = vec2<i32>(select(0, 1, k == 0) - select(0, 1, k == 1), select(0, 1, k == 2) - select(0, 1, k == 3)); if (is_land(info_at(p + o)) && (i32(textureLoad(colour_tex, p + o, 0).r * 255.0 + 0.5) >> 3u) == KGLOW) { n += 1.0; } }
    c += vec3<f32>(2.0, 7.0, 9.0) * min(n, 2.0);
  }
  if (glow < 0.5 && ramp == KHULL) {
    var n = 0.0; for (var k = 0; k < 4; k++) { let o = vec2<i32>(select(0, 1, k == 0) - select(0, 1, k == 1), select(0, 1, k == 2) - select(0, 1, k == 3)); if (is_land(info_at(p + o)) && (i32(textureLoad(colour_tex, p + o, 0).r * 255.0 + 0.5) >> 3u) == KVIOL) { n += 1.0; } }
    c += vec3<f32>(44.0, 10.0, 40.0) * min(n, 2.0);
  }
  // 작은 뜬 섬(부딪히지 않음)은 안개 가까이 떠 있음: 아래쪽일수록 안개에 잠기고 전체가 옅은 물안개 빛을 띠어, 기체보다 한참 아래로 물러나 보임
  var fog = vec4<f32>(0.0); let low = ramp == KFST || ramp == KFLF; fog = karst_fog(u, select(z, z * 1.5 - 52.0, low)); c = mix(c, fog.rgb, fog.a * select(1.0, 0.7, low));
  // 물체 둘레의 테두리와 빛 번짐
  if (g.light.z > 0.5 && (is_body(p + vec2<i32>(-1, 0)) || is_body(p + vec2<i32>(1, 0)) || is_body(p + vec2<i32>(0, -1)) || is_body(p + vec2<i32>(0, 1)))) { c = vec3<f32>(4.0, 6.0, 12.0); }
  c = halo_on(vec2<f32>(p), c);
  // 등불: 둘레를 몇 단계로 밝힘. 깊은 바닥에는 거의 닿지 않음
  let count = i32(g.grade_add.w); var by = vec3<f32>(0.0); var share = 0.0;
  for (var i = 0; i < count; i++) {
    let l = g.lights[i]; let q = wd(w, l.xy); let d = length(vec3<f32>(q, z)) / l.z; if (d >= 1.0) { continue; }
    let a = floor((1.0 - d) * (1.0 - d) * l.w * 6.0 + 0.5) / 6.0; by += g.light_col[i].rgb * a; share += a;
  }
  if (share > 0.0) { c = mix(c, mix(kpal(ramp * 8 + min(st + 2, 7)), fog.rgb * 1.25, fog.a) * (by / share), min(share, 1.0) * 0.8); }
  return min(c, vec3<f32>(255.0));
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

// ---- 모래 잠행충이 바꾸는 땅: 지나간 길(솟은 능선 → 가라앉은 고랑), 머리 위 둔덕, 뚫고 나오고 들어간 구덩이. 높이를 직접 바꾸므로 사구와 똑같이 빛을 받음
// 값은 sk-render.js 의 wormField 가 넣음: 0 (벌레 수, 구덩이 수) / 1..3 (가운데 x, y, 반경, 점 수 + 64 × 점 사이의 가장 먼 거리) / 4..6 머리 (방향 cos, sin, 도약 예고 0..1, 크기)
//   7..111 벌레마다 점 35개 (x, y, 크기×16 의 정수 + 나이 0..1, 꼬리부터 잰 길이) / 112..123 구덩이 (x, y, 나이 초, 종류×8 + 방향)
fn wt(i: i32) -> vec4<f32> { return g.blink[i + 2]; }
var<private> wsa: vec4<f32>; var<private> wsb: vec4<f32>; var<private> whd: vec4<f32>; var<private> whp: vec3<f32>; var<private> who: vec4<f32>; var<private> wof: vec2<f32>; var<private> won: vec3<f32>;
fn wsz(z: f32) -> vec2<f32> { let k = floor(z); return vec2<f32>(k / 16.0, z - k); }
fn worm_near(w: vec2<f32>) -> bool {   // 이 점에 닿는 길의 한 마디·머리·구덩이를 한 번만 찾아 둠
  won = vec3<f32>(0.0); let hd = wt(0); var best = 34.0;
  for (var i = 0; i < i32(hd.x); i++) {
    let b = wt(1 + i); let v = wd(w, b.xy); if (dot(v, v) > b.z * b.z) { continue; } let p = b.xy + v; let o = 7 + i * 35;
    var a = wt(o); let h = wt(4 + i); let dh = length(p - a.xy);
    if (h.w > 0.0 && dh < 46.0) { whd = h; whp = vec3<f32>(a.xy, a.w); wof = p - w; won.y = 1.0; }
    let far = floor(b.w / 64.0); let n = i32(b.w - far * 64.0);   // far: 이웃한 두 점의 가장 먼 거리
    for (var j = 0; j < n - 1;) {
      a = wt(o + j); let da = length(p - a.xy); if (da > 34.0 + far) { j += max(1, i32((da - 34.0) / far)); continue; }   // 먼 마디는 거리만큼 건너뜀
      let c = wt(o + j + 1); let ab = c.xy - a.xy; let t = clamp(dot(p - a.xy, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0); let d = length(p - a.xy - ab * t); if (d < best) { best = d; wsa = a; wsb = c; wof = p - w; won.x = 1.0; whp = vec3<f32>(whp.xy, wt(o).w); }
      j++;
    }
  }
  var bh = 44.0; for (var i = 0; i < i32(hd.y); i++) { let q = wt(112 + i); let v = wd(w, q.xy); let d = length(v); if (d < bh) { bh = d; who = vec4<f32>(v - w, q.zw); won.z = 1.0; } }
  return won.x + won.y + won.z > 0.0;
}
fn worm_z(w: vec2<f32>) -> vec2<f32> {   // (높이, 갓 뒤집힌 정도 0..1)
  var h = 0.0; var fr = 0.0;
  if (won.x > 0.0) {
    let p = w + wof; let ab = wsb.xy - wsa.xy; let t = clamp(dot(p - wsa.xy, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0); let d = length(p - wsa.xy - ab * t);
    let za = wsz(wsa.z); let zb = wsz(wsb.z); let sz = mix(za.x, zb.x, t); let ag = mix(za.y, zb.y, t); let s = mix(wsa.w, wsb.w, t); let back = whp.z - s;
    let young = 1.0 - smoothstep(0.1, 0.3, ag); let on = (1.0 - smoothstep(0.55, 1.0, ag)) * smoothstep(0.0, 0.5, sz);
    let wb = 11.5 * (0.6 + 0.4 * sz) + (vnoise(vec2<f32>(s, d * 0.4), 9.0) - 0.5) * 3.0; let q = clamp(1.0 - d * d / (wb * wb), 0.0, 1.0);
    let up = 7.2 * sqrt(q) * q * (0.78 + 0.22 * cos(back * 0.483)) * (0.75 + 0.25 * sz) * mix(1.0, smoothstep(6.0, 26.0, back), won.y) - 1.7 * exp(-(d - wb - 1.0) * (d - wb - 1.0) / 3.5);   // 살아 있는 등: 마디가 지나가는 대로 볼록볼록함
    let v = s + d * 1.05; let che = sin(v * 0.82) * exp(-(d - 7.0) * (d - 7.0) / 50.0);   // 뒤로 벌어지는 물결
    let old = -3.4 * exp(-d * d / 26.0) + 2.7 * exp(-(d - 10.5) * (d - 10.5) / 13.0) + 0.75 * che;
    h = mix(old, up, young) * on; fr = on * exp(-d * d / 190.0) * (0.45 + 0.55 * young);
  }
  if (won.y > 0.0) {
    let v = w + wof - whp.xy; let dv = length(v); let l = dot(v, whd.xy); let c = v.x * -whd.y + v.y * whd.x; let k = whd.z; let sz = whd.w * (1.0 + 0.45 * k);
    let r = length(vec2<f32>(l / select(25.0, 14.0, l > 0.0), c / 14.0)) / sz; let q = clamp(1.0 - r * r, 0.0, 1.0);
    let bow = 2.3 * exp(-(r - 1.16) * (r - 1.16) / 0.03) * smoothstep(-0.5, 0.6, l / (dv + 0.1));   // 앞으로 밀려 쌓이는 모래
    var m = (9.5 + 3.5 * k) * whd.w * sqrt(q) * (0.35 + 0.65 * q) + bow + (vnoise(v + whp.z * 0.2, 5.0) - 0.5) * 2.2 * q; let moat = 1.8 * whd.w * exp(-(r - 1.04) * (r - 1.04) / 0.012);
    if (k > 0.0) { m += 1.1 * k * sin(dv * 0.62 - g.wind.w * 13.0) * (1.0 - smoothstep(20.0, 44.0, dv)) * smoothstep(0.9, 1.3, r); }   // 도약 예고: 둘레의 모래가 물결로 울림
    h = max(h, m) - moat; fr = max(fr, (1.0 - smoothstep(0.8, 1.5, r)));
  }
  if (won.z > 0.0) {
    let v = w + who.xy; let kd = floor(who.w / 8.0); let an = who.w - kd * 8.0; let age = who.z; let r = length(v); let th = atan2(v.y, v.x);
    let R = select(13.5, 15.0, kd > 1.5) * smoothstep(-0.05, 0.16, age); let fill = 1.0 - smoothstep(2.4, 5.0, age); let to = cos(th - an) * select(0.5, -0.15, kd > 0.5);
    let rag = (vnoise(vec2<f32>(th * 9.0 + an * 7.0, 3.0), 2.2) - 0.5); let rr = r / (R * (1.0 + rag * 0.16) + 0.01);
    if (rr < 1.0) { h = h * rr * rr - 11.0 * (1.0 - rr * rr) * fill; }
    let ray = clamp(vnoise(vec2<f32>(th * 5.0 + an * 5.0, r * 0.12), 1.7) * 1.8 - 0.6 + to, 0.0, 1.0);   // 사방으로 튄 모래가 쌓인 줄
    h += fill * (4.4 * (1.0 + 0.5 * to) * exp(-(rr - 1.18) * (rr - 1.18) / 0.045) + 1.5 * ray * smoothstep(1.2, 1.6, rr) * (1.0 - smoothstep(1.7, 3.1, rr)));
    fr = max(fr, fill * max(1.0 - smoothstep(1.2, 2.0, rr), 0.7 * ray * (1.0 - smoothstep(1.7, 3.1, rr))));
  }
  return vec2<f32>(h, fr);
}
fn worm_crack(w: vec2<f32>) -> f32 {   // 솟은 모래가 갈라진 금 0..1
  var c = 0.0;
  if (won.y > 0.0) { let v = w + wof - whp.xy; let d = length(v); let k = whd.z; let reach = 13.0 + 24.0 * k; if (d < reach) { let a = atan2(v.y, v.x) * 1.91 + (vnoise(v + 50.0, 7.0) - 0.5) * 1.3; let f = abs(fract(a) - 0.5) * d / 1.91; c = select(0.0, 1.0, f < 0.62 + 0.5 * k * (1.0 - d / reach) && d > 3.0); } }
  if (won.x > 0.0) { let ag = wsz(wsa.z).y; if (ag < 0.24) { let p = w + wof; let ab = wsb.xy - wsa.xy; let l = max(length(ab), 0.1); let s = dot(p - wsa.xy, ab) / l; let d = (p.x - wsa.x) * -ab.y / l + (p.y - wsa.y) * ab.x / l; let sw = wsa.w - s;
    if (abs(d + (vnoise(vec2<f32>(sw, 1.0), 8.0) - 0.5) * 7.0) < 0.6 && vnoise(vec2<f32>(sw, 9.0), 6.0) > 0.36) { c = 1.0; } } }
  return c;
}

// ---- 유리눈 (WORMS == 2): 살아 있는 사구의 둔덕·팔 다섯·모래 기둥·모래 물결을 바닥의 높이로 빚고, 유리로 굳은 곳은 유리로 칠함
// 값은 sk-render.js 의 eyeField: 0 (가운데 x, y, 둔덕 반지름, 높이) / 1 (유리 길 점 수, 기둥 수, 물결 수, 유리 길의 금 0..1) / 2..6 팔 (유리가 번진 길이, 번지기 시작한 마디, 금 0..1, 있음)
//   7..51 팔마다 점 9개 (x, y, 반폭, 높이) / 52..105 유리 길 (x, y, 나이 0..1 + 이어짐 × 2, 난수) / 106 (최후의 유리 반지름, 빛, 팔까지의 반지름, -) / 107..118 기둥 (x, y, 진행, 종류) / 119..122 물결 (x, y, r, 방향)(켜진 칸 비트, 반각, -, -) / 123 유리 길을 감싼 원
const GLS = array<u32, 8>(0x0d2433u, 0x164052u, 0x226272u, 0x398b95u, 0x62b5b4u, 0x98d9cfu, 0xcff3e6u, 0xfbfff6u);
var<private> eon: vec4<f32>; var<private> eof: vec2<f32>; var<private> ea: vec4<f32>; var<private> eb: vec4<f32>; var<private> eas: vec4<f32>; var<private> eaj: f32; var<private> epl: vec4<f32>; var<private> ewv: vec4<f32>; var<private> ewm: vec4<f32>; var<private> egl: vec4<f32>; var<private> enz: vec3<f32>; var<private> eab: f32;
fn eye_near(w: vec2<f32>) -> bool {
  eon = vec4<f32>(0.0); egl = vec4<f32>(99.0, 0.0, 0.0, 0.0); let c = wt(0); let hd = wt(1); let dv = wd(w, c.xy); let dc = length(dv); eof = c.xy + dv - w; let p = c.xy + dv; let ex = wt(106); eab = 99.0;
  if (dc < c.z + 40.0) { eon.y = 1.0; }
  if (dc < ex.z) {
    var best = 40.0;
    for (var i = 0; i < 5; i++) {
      let s = wt(2 + i); if (s.w <= 0.0) { continue; } let o = 7 + i * 9; let m = wt(o + 4); if (distance(p, m.xy) > 165.0) { continue; }
      for (var j = 0; j < 8; j++) {
        let a = wt(o + j); let b = wt(o + j + 1); let q = p + vec2<f32>(0.0, (a.w + b.w) * 0.42 / g.view.z); let ab = b.xy - a.xy; let t = clamp(dot(q - a.xy, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0);
        let d = distance(q, a.xy + ab * t) - mix(a.z, b.z, t); if (d < best) { best = d; ea = a; eb = b; eas = s; eaj = f32(j); eon.x = 1.0; eab = d; }
      }
    }
  }
  var bp = 58.0; for (var i = 0; i < i32(hd.y); i++) { let q = wt(107 + i); let d = distance(p, q.xy); if (d < bp) { bp = d; epl = q; eon.z = 1.0; } }
  for (var i = 0; i < i32(hd.z); i++) { let q = wt(119 + i * 2); let d = distance(p + vec2<f32>(0.0, 6.0), q.xy); if (abs(d - q.z) < 30.0) { ewv = q; ewm = wt(120 + i * 2); eon.w = 1.0; } }
  let gb = wt(123); let gv = wd(w, gb.xy); if (hd.x > 0.0 && length(gv) < gb.z) {
    let q = gb.xy + gv; var pr = vec2<f32>(0.0); for (var i = 0; i < i32(hd.x); i++) { let n = wt(52 + i); let jn = n.z >= 2.0; var d = distance(q, n.xy); if (jn && i > 0) { let ab = pr - n.xy; let t = clamp(dot(q - n.xy, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0); d = distance(q, n.xy + ab * t); } pr = n.xy; if (d < egl.x) { egl = vec4<f32>(d, n.z - select(0.0, 2.0, jn), n.w, 1.0); } }
  }
  let on = eon.x + eon.y + eon.z + eon.w > 0.0; if (on) { enz = vec3<f32>(vnoise(p, 15.0), vnoise(p, 23.0), vnoise(p, 9.0)) - 0.5; }   // 결은 점마다 한 번만 계산
  return on || egl.x < 26.0 || dc < ex.x + 4.0;
}
fn eye_saw(v: f32) -> f32 { let f = fract(v); return select((1.0 - smoothstep(0.76, 1.0, f)), smoothstep(0.0, 0.76, f), f < 0.76); }   // 한쪽은 완만하고 한쪽은 가파른 사구 능선
fn eye_h(w: vec2<f32>) -> f32 {
  let p = w + eof; var h = 0.0;
  if (eon.y > 0.0) {   // 둔덕: 가운데로 감겨 오르는 결이 있는 사구. 꼭대기는 눈이 앉은 구덩이
    let c = wt(0); let v = p - c.xy; let d = length(v); let q = 1.0 - d / max(c.z, 1.0);
    if (q > 0.0) { let e = smoothstep(0.0, 1.0, q); let a = atan2(v.y, v.x); let k = c.w / 27.0; h = c.w * e * (0.72 + 0.28 * q) + 9.5 * k * smoothstep(0.0, 0.22, q) * (1.0 - smoothstep(0.62, 1.0, q)) * eye_saw((a * 5.0 + sin(a * 2.0) * 0.5) / 6.28318 + log(d + 10.0) * 1.15 + enz.x * 0.22) - 9.0 * k * exp(-d * d / 420.0) + 2.4 * k * exp(-(d - 31.0) * (d - 31.0) / 40.0); }
  }
  if (eon.x > 0.0) {
    let ab = eb.xy - ea.xy; let l2 = max(dot(ab, ab), 0.01); let t = clamp(dot(p - ea.xy, ab) / l2, 0.0, 1.0); let v = p - ea.xy - ab * t; let hw = mix(ea.z, eb.z, t) * (1.0 + enz.y * 0.2); let sd = (ab.x * v.y - ab.y * v.x) / sqrt(l2); let d = length(v) / max(hw, 0.5);
    if (d < 1.0) { let kn = 1.0 + 0.12 * enz.x; let sh = clamp(1.0 - d, 0.0, 1.0); let rg = select(smoothstep(0.0, 0.62, sh), smoothstep(0.0, 1.0, sh), sd > 0.0); let a = mix(ea.w, eb.w, t) * rg * kn; h = max(h, a) + 0.25 * min(h, a); }   // 볕 쪽은 완만하고 그늘 쪽은 가파른 능선
  }
  if (eon.z > 0.0) {
    let v = p - epl.xy; let d = length(v); let k = epl.z;
    if (epl.w < 1.5) { let r = d / (26.0 * (0.75 + 0.25 * k)); h += 11.0 * k * k * exp(-r * r * 2.2) + 1.3 * k * sin(d * 0.75 - g.wind.w * 15.0) * (1.0 - smoothstep(14.0, 34.0, d)); }
    else { let r = d / 22.0; let f = 1.0 - smoothstep(0.35, 1.0, k); h += f * (-10.0 * exp(-r * r * 3.0) + 4.5 * exp(-(r - 1.05) * (r - 1.05) / 0.05)); }
  }
  if (eon.w > 0.0) {
    let v = p - ewv.xy; let d = length(v); let a = atan2(v.y, v.x) - ewv.w; let q = (a - round(a / 6.28318) * 6.28318) / ewm.y;
    if (abs(q) < 1.06) { let i = clamp(i32(round((q + 1.0) * 8.0)), 0, 16); if (((i32(ewm.x) >> u32(i)) & 1) == 1) { let o = d - ewv.z + enz.z * 5.0; let k = (1.0 - smoothstep(0.85, 1.06, abs(q))); h += k * select(18.0 * exp(-o * o / 34.0), 18.0 * exp(-o * o / 260.0), o < 0.0); } }
  }
  return h;
}
// 물결의 밝기: 마루는 밝고 앞면은 짙은 그늘 (해의 방향과 상관없이 밀려오는 것이 보이게)
fn eye_crest(w: vec2<f32>) -> f32 {
  if (eon.w <= 0.0) { return 0.0; } let v = w + eof - ewv.xy; let d = length(v); let a = atan2(v.y, v.x) - ewv.w; let q = (a - round(a / 6.28318) * 6.28318) / ewm.y; if (abs(q) >= 1.06) { return 0.0; }
  let i = clamp(i32(round((q + 1.0) * 8.0)), 0, 16); if (((i32(ewm.x) >> u32(i)) & 1) == 0) { return 0.0; } let o = d - ewv.z + enz.z * 5.0; let k = 1.0 - smoothstep(0.85, 1.06, abs(q));
  return k * (1.5 * exp(-(o + 1.0) * (o + 1.0) / 9.0) - 3.0 * exp(-(o - 8.0) * (o - 8.0) / 22.0));
}
// 솟은 땅을 비스듬히 볼 때, 이 화면 점에 보이는 땅의 자리 (앞에 솟은 것이 뒤를 가림)
fn eye_ray(w0: vec2<f32>) -> vec2<f32> {
  if (eon.x + eon.y + eon.z + eon.w <= 0.0) { return w0; } var hi = 0.0; if (eon.y > 0.0) { hi = wt(0).w * 1.1 + 2.0; } if (eon.x > 0.0 && eab < 12.0) { hi = max(hi, max(ea.w, eb.w) * 1.3 + 2.0); } if (eon.z > 0.0) { hi = max(hi, 14.0); } if (eon.w > 0.0) { hi = max(hi, 20.0); }
  if (hi <= 0.0) { return w0; } let st = max(hi / 8.0, 1.0); var z = hi;
  for (var i = 0; i < 9; i++) { let h = eye_h(w0 + vec2<f32>(0.0, z / g.view.z)); if (h >= z || z <= 0.0) { break; } z = max(z - st, 0.0); }
  if (z > 0.0) { var lo = z; var up = z + st; for (var i = 0; i < 3; i++) { let m = (lo + up) * 0.5; if (eye_h(w0 + vec2<f32>(0.0, m / g.view.z)) >= m) { lo = m; } else { up = m; } } z = lo; }
  else { z = min(eye_h(w0), 0.0); }
  return w0 + vec2<f32>(0.0, z / g.view.z);
}
// 이 자리의 유리: (유리인가 0/1, 뜨거움 0..1, 금 0..1, 두께)
fn eye_glassy(w: vec2<f32>) -> vec4<f32> {
  let p = w + eof; let n = vnoise(w, 6.0); var r = vec4<f32>(0.0); let hd = wt(1); let ex = wt(106);
  if (egl.x < 24.0 && egl.w > 0.0) { let a = egl.y; let e = 19.5 + (n - 0.5) * 7.0; let gone = smoothstep(0.72, 1.0, a); if (egl.x < e && vnoise(w, 4.0) * 0.6 + hash2(vec2<i32>(floor(w))) * 0.4 > gone * 1.05) { r = vec4<f32>(1.0, exp(-a * 9.0), hd.w, 0.35 + 0.65 * smoothstep(e, e - 5.0, egl.x)); } }
  if (eon.x > 0.0 && eas.x > 0.0) { let ab = eb.xy - ea.xy; let t = clamp(dot(p - ea.xy, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0); let d = distance(p, ea.xy + ab * t) / max(mix(ea.z, eb.z, t), 0.5); let f = eas.x - abs(eaj + t - eas.y) + (n - 0.5) * 0.9; if (d < 0.96 && f > 0.0) { r = vec4<f32>(1.0, exp(-f * 1.5) * (1.0 - smoothstep(7.0, 9.0, eas.x)), eas.z, 1.0); } }
  if (ex.x > 0.0) { let d = distance(p, wt(0).xy); let f = ex.x + (n - 0.5) * 16.0 - d; if (f > 0.0) { r = vec4<f32>(1.0, exp(-f * 0.09), max(r.z, ex.w), 0.8); } }
  return r;
}
fn eye_glass(w: vec2<f32>, c: vec3<f32>, gr: vec2<f32>, q: vec4<f32>) -> vec3<f32> {
  let u = vec2<f32>(w.x + w.y * 0.3, w.y * 1.2 - w.x * 0.2); let g0 = floor(u / 13.0); var b1 = 1e9; var b2 = 1e9; var ci = vec2<i32>(0);   // 흩은 씨앗 가운데 가장 가까운 것이 그 점의 깎인 면
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let c0 = vec2<i32>(i32(g0.x) + i, i32(g0.y) + j); let d = distance(u, (vec2<f32>(c0) + vec2<f32>(hash2(c0), hash2(c0 + vec2<i32>(71, 29)))) * 13.0); if (d < b1) { b2 = b1; b1 = d; ci = c0; } else if (d < b2) { b2 = d; } } }
  let fh = hash2(ci); let fk = hash2(ci + vec2<i32>(37, 11));
  let li = dot(gr + vec2<f32>(fh - 0.5, fk - 0.5) * 0.7, vec2<f32>(0.94, -0.35)); var v = 3.6 + li * 2.7 * (0.5 + 0.5 * q.w) + (hash2(vec2<i32>(floor(w))) - 0.5) * 0.5;   // 깎인 면마다 기울기가 달라 밝기가 갈림
  if (b2 - b1 < 0.7) { v += 0.95; }
  if (wt(106).y > 0.0) { let dg = distance(w + eof, wt(0).xy); v += wt(106).y * 2.6 * exp(-dg * 0.012); }   // 최후: 넘치는 빛을 받음
  let bd = u.x * 0.105 + fh * 1.7 - g.wind.w * 0.12; if (fract(bd) > 0.9 && fk > 0.35) { v += 2.6; } if (hash2(vec2<i32>(floor(w)) + vec2<i32>(i32(g.wind.w * 3.0) * 13, 7)) > 0.9975) { v = 7.0; }
  var o = hexc(GLS[clamp(i32(floor(v + 0.5)), 0, 7)]); o = mix(o, c * vec3<f32>(0.62, 0.95, 1.0), 0.26 - 0.12 * q.w);
  if (q.w < 0.45) { o = mix(o, hexc(0xdffbeeu), 0.55); }   // 얇은 가장자리는 밝게 빛남
  if (q.z > 0.01) { let k1 = abs(vnoise(w, 13.0) - 0.5); let k2 = abs(vnoise(w + 40.0, 7.0) - 0.5); if (k1 < 0.012 + 0.035 * q.z || (q.z > 0.45 && k2 < 0.03 * q.z)) { o = hexc(select(0xeafff8u, 0x0f2a38u, hash2(ci + vec2<i32>(5, 5)) > 0.72)); } }
  if (q.y > 0.03) { let k = clamp(q.y * 1.15, 0.0, 1.0); o = mix(o, mix(vec3<f32>(228.0, 74.0, 22.0), vec3<f32>(255.0, 238.0, 170.0), k), smoothstep(0.03, 0.55, k)); }   // 갓 녹은 곳은 달궈져 빛남
  return o;
}

fn desert_world(w1: vec2<f32>) -> vec3<f32> {
  if (WORMS == 2 && eye_near(w1)) { let w = eye_ray(w1); let h = eye_h(w); let gr = vec2<f32>(eye_h(w + vec2<f32>(1.0, 0.0)) - h, eye_h(w + vec2<f32>(0.0, 1.0)) - h); let q = eye_glassy(w);
    var l = clamp(dot(gr, vec2<f32>(0.75, 0.6)) * 1.6, -1.7, 1.0) + eye_crest(w) * 0.6 + min(h, 0.0) * 0.1 - clamp((eye_h(w + vec2<f32>(-9.0, -7.0)) - h - 5.0) * 0.12, 0.0, 0.9); let c = desert_base(w, l, smoothstep(1.0, 6.0, abs(h))); if (q.x > 0.0) { return eye_glass(w, c, -gr, q); } return c; }
  return desert_base(w1, 0.0, 0.0);
}
fn desert_base(w1: vec2<f32>, l0: f32, f0: f32) -> vec3<f32> {
  let t = g.wind.w; var w = w1; var wlit = l0; var wfr = f0;
  if (WORMS == 1 && worm_near(w)) { w.y += worm_z(w).x / g.view.z; let a = worm_z(w); wlit = clamp((a.x - worm_z(w + vec2<f32>(-1.0, -1.0)).x) * 0.62, -1.3, 0.75) - worm_crack(w) * 0.9 + min(a.x, 0.0) * 0.16; wfr = a.y; }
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
  let lit = (d0 - dune(w + vec2<f32>(-2.0, -2.0))) * (1.0 - 0.7 * wfr) + wlit;                        // 빛(왼쪽 위)을 향한 비탈일수록 밝음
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
// ---- 가상 훈련장(연습 모드): 어두운 금속 바닥판 위의 빛 격자. 가운데 이륙판을 중심으로 거리 고리(200·400·600)가 있어 무기 사거리를 눈으로 잴 수 있음
fn sim_line(v: f32, cell: f32, th: f32) -> f32 { let m = v - floor(v / cell) * cell; return select(0.0, 1.0, m < th); }
fn sim_world(w: vec2<f32>) -> vec3<f32> {
  let c = vec2<f32>(WORLD * 0.5); let d = wd(w, c); let r = length(d); let t = g.wind.w; let ty = 1.0 / g.view.z;   // ty: 세로로 눌린 화면에서 딱 한 줄이 되는 두께
  let cell = floor(w / 40.0); let f = w - cell * 40.0; let ci = vec2<i32>(i32(cell.x), i32(cell.y));
  let big = floor(w / 160.0); let bi = vec2<i32>(i32(big.x), i32(big.y));
  // 바닥판: 큰 판마다 밝기가 조금씩 다르고, 작은 판은 왼쪽 위가 밝고 오른쪽 아래가 어두운 모서리로 살짝 도드라짐
  var col = mix(vec3<f32>(17.0, 27.0, 44.0), vec3<f32>(23.0, 36.0, 57.0), floor(hash2(bi) * 3.0) / 2.0) + floor(hash2(ci + vec2<i32>(91, 17)) * 3.0) * 1.6;
  if (f.x < 1.0 || f.y < ty) { col = vec3<f32>(8.0, 13.0, 24.0); }
  else if (f.x < 2.0 || f.y < ty * 2.0) { col = col + vec3<f32>(9.0, 13.0, 18.0); }
  else if (f.x >= 39.0 || f.y >= 40.0 - ty) { col = col * 0.72; }
  let pf = abs(f - vec2<f32>(20.5, 20.5)); if (hash2(ci + vec2<i32>(5, 77)) > 0.9 && pf.x < 9.0 && pf.y < 9.0) { let v = i32(floor(f.y / (ty * 2.0))) % 2; col = select(col * 0.66, col * 1.06, v == 0); }   // 드문드문 통풍구
  // 큰 격자의 빛줄: 가운데에서 바깥으로 밝은 물결이 천천히 퍼져 나감
  let wave = r - t * 90.0; let pulse = pow(0.5 + 0.5 * cos(wave * 6.2831853 / 640.0), 10.0);
  let gx = sim_line(w.x, 160.0, 1.0); let gy = sim_line(w.y, 160.0, ty); let g1 = max(gx, gy);
  let line = vec3<f32>(34.0, 112.0, 142.0);
  if (g1 > 0.0) { col = mix(line, vec3<f32>(104.0, 226.0, 246.0), pulse * 0.75); }
  let nd = abs(w - (floor(w / 160.0 + 0.5) * 160.0) - vec2<f32>(0.5, ty * 0.5)); if ((nd.x < 5.0 && nd.y < ty) || (nd.y < 5.0 && nd.x < 1.0)) { col = vec3<f32>(126.0, 222.0, 240.0); }   // 만나는 곳의 십자
  // 거리 고리
  let ang = atan2(d.y, d.x) / 6.2831853 + 0.5;
  for (var i = 1; i <= 3; i++) { let R = f32(i) * 100.0; if (abs(r - R) < 0.75 && fract(ang * f32(i) * 24.0) < 0.62) { col = vec3<f32>(214.0, 176.0, 92.0); } }
  // 이륙판
  if (r < 46.0) {
    col = vec3<f32>(30.0, 46.0, 70.0); if (r > 43.0) { col = vec3<f32>(120.0, 214.0, 236.0); } else if (r > 40.5) { col = vec3<f32>(11.0, 18.0, 32.0); }
    else if (r > 33.0) { col = select(vec3<f32>(36.0, 54.0, 80.0), vec3<f32>(196.0, 158.0, 74.0), fract(ang * 16.0) < 0.5); }
    else if (r > 31.5) { col = vec3<f32>(11.0, 18.0, 32.0); }
    else { let a = abs(d.x); let k = d.y + a * 0.8; if (a < 15.0 && ((k > -14.0 && k < -8.0) || (k > 0.0 && k < 6.0))) { col = vec3<f32>(92.0, 176.0, 204.0); } }
  }
  return col;
}
/*ISLES*/
fn floor_colour(p: vec2<f32>) -> vec3<f32> {
  // 블랙홀이 있으면 휘어 보이는 자리의 땅을 읽음 (엔진이 점마다 이 함수를 한 번 부르므로, 결과를 적어 두고 shade 에서 다시 씀)
  hole_q = p;
  if (g.water.w > 0.0) { hole_q = hole_bend(p); }
  let w = world_at(hole_q);
  let i = vec2<i32>(hole_q);
  if (THEME == 5) { hole_floor = dune_px(i, info_at(i)); } else if (THEME == 4) { hole_floor = isle_px(i, info_at(i)); } else if (THEME == 3) { hole_floor = sim_world(w); }
  else if (THEME == 2) { if (is_land(info_at(i))) { hole_floor = karst_px(i); } else { hole_floor = vec3<f32>(8.0, 24.0, 38.0); } } else if (THEME == 1) { hole_floor = desert_world(sink_warp(w)); } else { hole_floor = grass_world(w); }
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
  if (is_obj || is_isles()) { return colour; }   // 바다와 섬은 테두리와 안개까지 isle_px 가 그림
  if (g.light.z > 0.5 && outline_at(vec2<i32>(p))) { return vec3<f32>(0.0); }
  if (g.ground2.x <= 0.0 || is_karst()) { return colour; }   // 석림의 안개는 karst_fog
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
  if (g.light.w < 0.5 || (info.g & LAMP) != 0u || is_painted(info)) { return c; }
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
    let cloud = smoothstep(0.36, 0.7, n + 0.3 * (1.0 - u) - 0.25 * bk) * (1.0 - smoothstep(0.5, 1.05, u)) * pow(1.0 - bk, 1.1);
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
  let dust = smoothstep(0.55, 0.86, dn) * (1.0 - smoothstep(0.45, 1.0, rg / (R * 1.05))) * da;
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
  let up = 0.35 + 0.65 * (1.0 - smoothstep(-0.75, 0.35, q.y / d)); let hb = d / rs;
  let arc = smoothstep(1.02, 1.16, hb) * (1.0 - smoothstep(1.2, 1.78, hb)) * up * (0.45 + 0.8 * gas(an, 1.5 + hb, t * 0.8)) * (0.75 + 0.35 * side) * da;
  o = mix(o, hot(clamp(arc + speck * 0.06, 0.0, 1.0)), clamp(arc * 1.1, 0.0, 0.92));
  // 그림자(빛이 빠져나오지 못하는 곳)
  o = mix(vec3<f32>(2.0, 1.0, 5.0), o, smoothstep(rs - 0.4, rs + 0.7, d));
  if (q.y >= 0.0) { o = mix(o, dcol, dal); }                        // 앞쪽 절반
  return o;
}
fn shade(p: vec2<f32>, colour0: vec3<f32>, info0: vec2<u32>) -> vec3<f32> {
  var q = p; var c = colour0; var info = info0; let on = g.water.w > 0.0; var ship = false;
  let karst = is_karst(); let isles = is_isles(); if ((karst && is_land(info0)) || (isles && ((info0.g & OBJECT) == 0u || is_land(info0)))) { c = hole_floor; } else if (is_painted(info0) && (info0.g & LAMP) == 0u) { c = textureLoad(colour_tex, vec2<i32>(p), 0).rgb * 255.0; if (is_scenery(info0)) { c = c * 0.74 + vec3<f32>(3.0, 5.0, 10.0); } c = halo_on(p, c); }
  if (on) {
    let s = hole_offset(p, vec2<f32>(ex(62), ex(63))); ship = (info0.g & OBJECT) != 0u && i32(info0.r) > 22 && dot(s, s) < 576.0;   // 기체는 휘지 않음
    let b = hole_q - (floor(p) + 0.5);
    if (!ship && dot(b, b) >= 0.5) {   // 휘어 보이는 자리의 장면: 물체면 물체 그림, 아니면 floor_colour 가 적어 둔 땅
      let i = vec2<i32>(hole_q); q = hole_q; info = info_at(i); c = hole_floor;
      if ((karst && is_land(info)) || (isles && ((info.g & OBJECT) == 0u || is_land(info)))) { c = hole_floor; } else if ((info.g & OBJECT) != 0u) { c = object_lit(i, info); }
      else if (g.light.z > 0.5 && outline_at(i)) { c = vec3<f32>(6.0, 8.0, 14.0); }
      else if ((info.g & SHADOW) != 0u) { c = hole_floor * 0.53; }
    }
  }
  c = haze(q, c, info);
  if (!on || ship) { return c; }
  return hole(p, c, info0);
}
