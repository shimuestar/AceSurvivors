// ================================================================ 초원 새 그림 (테마 0, g.ground.x = 0.25)
// 땅과 바다의 경계·층의 높이는 기존 그림과 같은 height(w) 에서 나옴 → 게임 판정·적의 자리는 그대로이고 그리는 법만 다름.
//   - 층(모래톱 → 풀밭 세 층 → 바위산 네 층)마다 높이가 있고, 남쪽 벼랑은 그 높이만큼 바위 면으로 내려앉음. 위 면은 제자리라 물체의 자리와 어긋나지 않음
//   - 해는 서쪽(남쪽으로 조금): 층의 높이로 드리운 그림자, 비탈의 볕과 그늘, 벼랑 턱의 빛, 밑동의 그늘
//   - 색은 8단계 색 계단에서만 고름 (밝기 = 계단 번호). 섞은 색을 만들지 않아 점이 또렷함
fn is_meadow() -> bool { return g.ground.x > 0.1 && g.ground.x < 0.5; }
fn is_leafy(i: vec2<u32>) -> bool { return is_meadow() && (i.g & OBJECT) != 0u && (i.g >> 8u) == 8u; }   // 나무·풀·집: 명암까지 칠해 온 그림, 검은 테두리 없음
fn mcol(r: i32, v: f32) -> vec3<f32> { return vec3<f32>(f32(r), v, -1.0); }   // (색 계단, 단계) 표시. 색으로 바꾸는 것은 meadow 한 곳 — 색표를 전역에 두면 초원이 아닌 스테이지도 점마다 채우느라 느려짐
fn mbayer(p: vec2<i32>) -> f32 { let x = u32(p.x) & 3u; let y = u32(p.y) & 3u; let q = x ^ y; return f32(((q & 1u) << 3u) | ((y & 1u) << 2u) | (q & 2u) | ((y & 2u) >> 1u)) / 16.0 - 0.47; }
// 엔진(susuki)이 풀과 나무를 휘게 하는 돌풍과 같은 식 (slices.wgsl): 땅의 풀결·바다의 잔물결·나무가 같은 바람을 함께 탐
fn mgust(w: vec2<f32>) -> f32 {
  let d = g.wind.xy; let s = max(g.wind2.x, 1.0); let u = (dot(w, d) - g.wind.w * g.wind2.y) / s; let v = (w.y * d.x - w.x * d.y) / s;
  return clamp(0.5 + 0.3 * sin(6.2832 * (u + 0.12 * sin(3.7 * v))) + 0.2 * sin(6.2832 * (2.3 * u + 0.6 * v) + 1.7), 0.0, 1.0);
}
fn mlev(h: f32) -> i32 {
  if (h < LAND) { return 0; } if (h < 0.555) { return 1; } if (h < 0.62) { return 2; } if (h < 0.69) { return 3; } if (h < 0.75) { return 4; }
  if (h < 0.774) { return 5; } if (h < 0.8) { return 6; } if (h < 0.83) { return 7; } return 8;
}
// 갈라진 땅: (칸 난수, 틈까지의 거리)
fn mcell(p: vec2<f32>, s: vec2<f32>) -> vec2<f32> {
  let c = floor(p / s); var d0 = 1e9; var d1 = 1e9; var id = vec2<i32>(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let q = vec2<i32>(c) + vec2<i32>(i, j); let o = (vec2<f32>(q) + 0.2 + 0.6 * vec2<f32>(hash2(q + vec2<i32>(17, 3)), hash2(q + vec2<i32>(5, 41)))) * s; let d = length(p - o); if (d < d0) { d1 = d0; d0 = d; id = q; } else if (d < d1) { d1 = d; } } }
  return vec2<f32>(hash2(id), d1 - d0);
}
// 풀포기: 칸마다 하나. 가운데가 밝고 밑이 어두운 작은 갈래 (밝기 더할 값)
fn mtuft(u: vec2<i32>, cell: vec2<i32>, dens: f32, seed: i32) -> f32 {
  let c = vec2<i32>(i32(floor(f32(u.x) / f32(cell.x))), i32(floor(f32(u.y) / f32(cell.y)))); let k = c + vec2<i32>(seed, seed * 3);
  if (hash2(k) > dens) { return 0.0; }
  let d = u - c * cell - vec2<i32>(2 + i32(hash2(k + vec2<i32>(9, 1)) * f32(cell.x - 4)), 2 + i32(hash2(k + vec2<i32>(1, 9)) * f32(cell.y - 3)));
  if (d.y == -1 && (d.x == -1 || d.x == 1)) { return 1.5; } if (d.y == 0 && d.x == 0) { return 1.0; } if (d.y == -2 && d.x == 1) { return 2.0; }
  if (d.y == 1 && (d.x == 0 || d.x == 1)) { return -1.2; } return 0.0;
}
fn mcurve(c: vec4<f32>, k: f32) -> f32 {   // 0·10·20·30 에서 잰 네 값을 지나는 곡선
  let x = k * 0.1; return -c.x * (x - 1.0) * (x - 2.0) * (x - 3.0) / 6.0 + c.y * x * (x - 2.0) * (x - 3.0) * 0.5 - c.z * x * (x - 1.0) * (x - 3.0) * 0.5 + c.w * x * (x - 1.0) * (x - 2.0) / 6.0;
}
fn meadow_px(q: vec2<f32>) -> vec3<f32> {
  var MTHR: array<f32, 9> = array<f32, 9>(0.535, 0.555, 0.62, 0.69, 0.75, 0.774, 0.8, 0.83, 9.0);   // 다음 층이 시작되는 높이
  var MH: array<f32, 9> = array<f32, 9>(0.0, 0.0, 4.0, 18.0, 33.0, 49.0, 63.0, 77.0, 91.0);           // 층의 높이 (화면 px)
  let u = kpos(vec2<i32>(q)); let w = vec2<f32>(u.x, u.y / g.view.z); let t = g.wind.w;
  let ui = vec2<i32>(wrapi(i32(u.x), 2560), wrapi(i32(u.y), 1920)); let by = mbayer(ui); let grit = hash2(ui);
  // 땅 높이는 열 곳만 재고, 그 사이는 곡선으로 이음 (북쪽 30px, 해 쪽 30px, 동서남)
  let sq = g.view.z; var HS = array<vec2<f32>, 10>(vec2<f32>(0.0), vec2<f32>(0.0, -10.0 / sq), vec2<f32>(0.0, -20.0 / sq), vec2<f32>(0.0, -30.0 / sq), vec2<f32>(-9.36, 3.51), vec2<f32>(-18.72, 7.02), vec2<f32>(-28.08, 10.53), vec2<f32>(-4.0, 0.0), vec2<f32>(4.0, 0.0), vec2<f32>(0.0, 5.0));
  var hh: array<f32, 10>; for (var i = 0; i < 10; i++) { hh[i] = height(w + HS[i]); }
  let h = hh[0]; let L = mlev(h); let H = MH[L]; let north = vec4<f32>(h, hh[1], hh[2], hh[3]); let sunw = vec4<f32>(h, hh[4], hh[5], hh[6]);
  // 북쪽에 더 높은 층이 있으면 그 벼랑이 여기까지 내려옴
  var fk = 0.0; var fd = 0.0; var fl = 0; var ao = 0.0;
  if (L < 8) { var k = 1.0;
    for (var i = 0; i < 14; i++) {
      let hk = mcurve(north, k); let l = mlev(hk); let d = MH[l] - H;
      if (l > L) { if (d >= k) { fk = k; fd = d; fl = l; break; } if (d + 2.5 >= k) { ao = 1.0; } k += 1.0; }
      else { k += clamp((MTHR[L] - hk) / 0.0085, 1.0, 9.0); }
      if (k > 30.0) { break; }
    } }
  let gx = hh[8] - hh[7]; let gy = hh[9] - mcurve(north, 5.0 * sq);
  // 해 쪽의 높은 층이 드리운 그림자
  var sh = 0.0;
  if (L < 8 && fl == 0) { var s = 1.5;
    for (var i = 0; i < 9; i++) { let hs = mcurve(sunw, s); let l = mlev(hs); if (l > L && MH[l] - H > s * 0.72) { sh = 1.0; break; } if (l > L) { s += 2.0; } else { s += clamp((MTHR[L] - hs) / 0.0065, 1.5, 9.0); } if (s > 30.0) { break; } } }
  // 무늬용 노이즈도 한곳에서 한 번씩만 구해 돌려 씀: (자리, 칸, 씨앗)
  let ct = vec2<f32>(w.x + (fd - fk) * 0.12 + sin(w.y * 0.21 + w.x * 0.05) * 2.0, f32(fl) * 40.0); let cz = (fd - fk + f32(fl) * 16.0) * 2.4;
  var NT = array<vec4<f32>, 17>(vec4<f32>(w, 8.0, 37.0), vec4<f32>(w, 16.0, 44.0), vec4<f32>(w, 32.0, 22.0), vec4<f32>(w, 64.0, 5.0), vec4<f32>(w, 128.0, 21.0), vec4<f32>(w, 256.0, 25.0), vec4<f32>(w + vec2<f32>(-2.0, 1.5), 16.0, 44.0), vec4<f32>(w + vec2<f32>(-2.0, 1.5), 8.0, 37.0),
    vec4<f32>(w + vec2<f32>(t * 8.0, t * 3.0), 256.0, 31.0), vec4<f32>(w + vec2<f32>(t * 9.0, t * 2.0), 128.0, 32.0), vec4<f32>(w, 32.0, 39.0), vec4<f32>(w, 64.0, 28.0), vec4<f32>(w, 128.0, 29.0), vec4<f32>(w, 16.0, 33.0), vec4<f32>(w, 16.0, 36.0), vec4<f32>(w, 32.0, 47.0), vec4<f32>(w, 32.0, 2.0));
  if (fl > 0) { NT[11] = vec4<f32>(ct, 8.0, 51.0); NT[12] = vec4<f32>(ct, 4.0, 52.0); NT[13] = vec4<f32>(ct + vec2<f32>(1.6, 0.0), 8.0, 51.0); NT[14] = vec4<f32>(ct + vec2<f32>(1.6, 0.0), 4.0, 52.0); NT[15] = vec4<f32>(w.x * 0.8, cz, 16.0, 53.0); NT[16] = vec4<f32>(w.x * 0.8, cz + 2.4, 16.0, 53.0); }
  else if (L == 0) { NT[11] = vec4<f32>(w + vec2<f32>(t * 5.0, t * 2.0), 64.0, 1.0); NT[12] = vec4<f32>(w * vec2<f32>(1.0, 2.0) - vec2<f32>(t * 4.0, 0.0), 32.0, 2.0); NT[13] = vec4<f32>(w + vec2<f32>(t * 3.0, t * 2.0), 16.0, 35.0); NT[14] = vec4<f32>(w - vec2<f32>(t * 2.5, -t * 1.5), 16.0, 36.0); NT[15] = vec4<f32>(w * vec2<f32>(1.0, 2.0) + vec2<f32>(t * 3.0, t * 1.2), 32.0, 47.0); }
  var N: array<f32, 17>; for (var i = 0; i < 17; i++) { N[i] = pn(NT[i].xy, NT[i].z, i32(NT[i].w)); }
  let bump = N[1] - N[6] + (N[0] - N[7]) * 0.5; let bl = blight(w); let ckr = creep(w);
  // 구름 그림자: 넓은 덩이가 천천히 흘러감
  let cl = N[8] * 0.62 + N[9] * 0.38; let cs = select(0.0, 1.0, cl + (N[0] - 0.5) * 0.02 > 0.6);
  let slope = clamp(gx * 34.0 - gy * 13.0, -1.3, 1.3);
  var r = 0; var v = 3.0;
  if (fl > 0) {
    // ---- 벼랑 면: 층진 바위. 서쪽을 보는 면은 볕, 동쪽을 보는 면은 그늘
    let z = fd - fk; let zi = i32(z); let x = i32(u.x); let e = fk / fd;
    r = select(4, 3, fl >= 5 || N[3] > 0.42); if (fl == 2) { r = 4; }
    // 세로로 갈라진 바위: 골과 등이 부드럽게 이어지고, 해를 보는 쪽 등이 밝음. 깊은 틈과 부서진 턱은 드문드문
    let rb = N[11] * 0.65 + N[12] * 0.35; let rb1 = N[13] * 0.65 + N[14] * 0.35;
    v = 3.6 + clamp(gx * 60.0, -1.9, 1.5) + (rb1 - rb) * 9.0 + (0.45 - e) * 2.0; if (rb < 0.3) { v -= 1.5; }
    let sh1 = N[15]; let sh2 = N[16]; if (sh1 > 0.6 && sh2 <= 0.6) { v += 1.4; } else if (sh1 <= 0.6 && sh2 > 0.6) { v -= 1.3; }
    if (z < 2.0) { v -= 1.0; }
    let drip = 1.0 + floor(hash2(vec2<i32>(x / 2, 77 + fl)) * 3.2) ; if (fl < 6 && fk <= drip) { r = 0; v = select(2.0, 3.0, gx > 0.0) + select(0.0, 1.0, fk < 2.0); }
    else if (r == 3 && fl < 6 && hash2(vec2<i32>(x / 3, zi / 2)) > 0.9) { r = 0; v = 2.0; }   // 틈에 낀 풀
    v -= cs * 0.8;
    if (bl > 0.6 && r == 0) { r = 6; }
    return mcol(r, v + by * 0.14);
  }
  if (L == 0) {
    // ---- 바다: 물가는 바닥이 비치고, 깊어질수록 짙어짐
    r = 5; let d = (LAND - h) / 0.11; let near = (LAND - h) / max(length(vec2<f32>(gx / 8.0, gy / 10.0)), 0.0016) / 7.5;   // 물가까지의 거리 (7.5px = 1)
    let sw = N[11] * 0.6 + N[12] * 0.4;
    v = 4.9 - 4.2 * pow(clamp(d, 0.0, 1.0), 0.62) + (sw - 0.5) * 1.5 + (mgust(w) - 0.5) * 0.5;
    let dn = w - g.water.xy; let dl = length(dn * vec2<f32>(1.0, 1.0)); if (dl < 46.0) { let ph = sin(dl * 0.62 - t * 11.0); if (ph > 0.72 && N[0] > 0.3 + dl * 0.007) { v += 1.5 * (1.0 - dl / 46.0) + 0.3; } }   // 기체 바로 아래: 내리부는 바람이 물을 둥글게 밀어냄
    if (d < 0.36) {
      let reef = N[1] * 0.7 + N[10] * 0.3; if (reef > 0.62 && d > 0.07) { v -= 1.3; if (hash2(ui / vec2<i32>(2, 2)) > 0.72) { v += 0.9; } }   // 물속 바위와 바닷말
      let ca = abs(N[13] - N[14]); if (ca < 0.028 + 0.02 * (0.36 - d)) { v += 0.95; }   // 바닥에 어른거리는 빛그물
    } else {
      // 먼바다의 너울 마루: 짧은 가로선이 생겼다 사라짐
      let c = vec2<i32>(i32(floor((u.x + t * 3.0) / 26.0)), i32(floor(u.y / 9.0))); let a = hash2(c); let ph = fract(t * 0.22 + a * 7.0); let x0 = u.x + t * 3.0 - f32(c.x) * 26.0 - 4.0 - a * 8.0; let y0 = i32(u.y - f32(c.y) * 9.0) - 2 - i32(hash2(c + vec2<i32>(3, 8)) * 5.0); let len = 11.0 * sin(ph * 3.1416);
      if (a > 0.42 && x0 > 0.0 && x0 < len) { if (y0 == 0) { v += 1.5; } else if (y0 == 1) { v -= 0.7; } }
    }
    v -= cs * 0.7 + sh * 1.1;
    // 기름막: 검보라 막의 가장자리를 따라 무지갯빛 띠
    let ob = bl + (sw - 0.5) * 0.035;
    if (ob > 0.6) {
      let k = clamp((ob - 0.6 + (N[1] - 0.5) * 0.02) / 0.03, 0.0, 1.0); let st = N[15] * 0.6 + N[12] * 0.4;
      let c0 = mcol(5, min(v, 2.2) - 0.8 * k + by * 0.5); if (k < 0.6) { return c0; }
      let film = mix(hexc(0x0c1426u), hexc(0x1a1833u), step(0.5, st)); let ir = abs(st - 0.6); if (ir < 0.007) { return hexc(0x4a3f73u); } if (ir < 0.015) { return hexc(0x2c4a5eu); } return film;   // 막 위에 가늘게 도는 무지갯빛 결
    }
    // 물가의 거품: 밀려왔다 빠지는 줄과, 뒤따르는 옅은 줄
    if (near < 1.6) { let lap = 0.5 + 0.5 * sin(t * 1.3 + N[3] * 14.0); let br = (N[0] - 0.5) * 0.28;
      if (near < 0.16 + 0.3 * lap + br) { return mcol(5, 7.0 - cs - sh * 2.0); } if (near < 0.3 + 0.3 * lap + br) { v += 1.6; r = 5; }
      let f2 = 0.72 + 0.42 * lap + br; if (abs(near - f2) < 0.07 && N[13] > 0.46) { return mcol(5, 5.9 - cs - sh * 2.0); } }
    return mcol(r, v + (hash2(ui / vec2<i32>(3, 1)) - 0.5) * 0.07);
  }
  let n1 = N[3]; let nf = N[2];
  // 갈라진 금: 바위는 판석, 죽은 땅은 잔금과 큰 금
  var cr: array<f32, 2>; for (var i = 0; i < 2; i++) { let big = i == 1; cr[i] = mcell(select(u, u + vec2<f32>(N[1] * 9.0 + N[0] * 4.0, N[1] * 6.0 + N[0] * 3.0), big), select(select(vec2<f32>(17.0, 11.0), vec2<f32>(23.0, 15.0), L > 4), vec2<f32>(58.0, 38.0), big)).y; }
  if (L == 1) {
    // ---- 모래톱
    r = 2; v = 5.0 + slope * 0.7 + (nf - 0.5) * 1.2; if (h < LAND + 0.0045) { v = 2.7; } else if (h < LAND + 0.0065) { v = 3.7; }
    let rp = fract((u.y + N[10] * 14.0) / 5.0); if (rp < 0.2 && nf > 0.45) { v -= 0.7; } let pb = hash2(ui / vec2<i32>(2, 1)); if (pb > 0.985) { v += 1.4; } else if (pb < 0.012) { v -= 1.5; }
  } else if (L < 5) {
    // ---- 풀밭. 넓은 얼룩을 따라 금빛 마른 들이 섞임
    let n2 = N[4] + (nf - 0.5) * 0.3; let dry = n2 + (N[0] - 0.5) * 0.05 > 0.69; r = select(0, 1, dry);
    v = 3.75 + (n1 - 0.5) * 1.7 + slope + f32(L - 3) * 0.35 - select(0.0, 0.25, dry);
    let tf = mtuft(ui, vec2<i32>(9, 6), select(0.5, 0.8, nf > 0.5), 3) + mtuft(ui + vec2<i32>(4, 3), vec2<i32>(13, 9), 0.5, 11);
    v += tf * 0.8; let bl2 = hash2(ui / vec2<i32>(2, 2)); if (bl2 > 0.93) { v -= 0.8; } else if (bl2 < 0.04) { v += 0.6; }
    let gu = mgust(w) + (nf - 0.5) * 0.5; if (gu > 0.72 && (tf > 0.0 || hash2(ui / vec2<i32>(3, 1)) < 0.35)) { v += 0.9; }
    let dn = w - g.water.xy; let dl = length(dn); if (dl < 40.0) { let ph = sin(dl * 0.55 - t * 10.0); if (ph > 0.55 && hash2(ui / vec2<i32>(3, 1)) < 0.75) { v += 1.4 * (1.0 - dl / 40.0); } else if (ph < -0.6) { v -= 0.8 * (1.0 - dl / 40.0); } }   // 기체 아래의 풀이 고리로 눕는 결
       // 풀결을 훑고 가는 바람
    // 오솔길
    let tr = abs(N[5] - 0.5) + (nf - 0.5) * 0.004;
    if (tr < 0.0085 && ao == 0.0) { r = 4; v = 4.6 + slope + (hash2(ui / vec2<i32>(2, 1)) - 0.5) * 1.3; if (tr > 0.0068) { v -= 1.3; } if (grit > 0.97) { r = 3; v = 5.0; } }
    else if (bl < 0.5 && ckr <= 0.0) {   // 꽃밭
      let pf = N[11] + (nf - 0.5) * 0.35; if (pf > 0.62) { let c = ui / vec2<i32>(7, 5); let k = hash2(c + vec2<i32>(31, 7)); if (k < 0.62) { let d = ui - c * vec2<i32>(7, 5) - vec2<i32>(i32(k * 77.0) % 3, i32(k * 131.0) % 3);
        if (d.y == 0 && (d.x == 0 || (d.x == 1 && k < 0.4))) { let kind = N[12]; var fc = hexc(0xfff6e0u); if (kind > 0.56) { fc = hexc(0xffd24au); } else if (kind < 0.44) { fc = hexc(0xf27d8au); } return fc * select(1.0, 0.6, sh + cs > 0.5); } if (d.x == 0 && d.y == 1) { v -= 1.4; } } }
    }
    // 오염: 풀이 바랜 뒤, 죽은 땅이 갈라지고 틈으로 보랏빛이 샘
    if (bl > 0.52 + (grit - 0.5) * 0.02) { let wk = clamp((bl - 0.52) * 12.0, 0.0, 1.0); if (N[0] < wk * 1.7 + 0.1) { r = 8; } v -= 0.4 + wk * 0.5; }
    let dk = bl + (nf - 0.5) * 0.05; if (dk > 0.6) {
      // 마른 흙: 결이 굽이치고, 군데군데만 금이 가며, 큰 금 하나를 따라 보랏빛이 샘
      r = 6; v = 3.1 + slope + bump * 7.0 + (n1 - 0.5) + select(0.0, -0.7, hash2(ui / vec2<i32>(2, 2)) > 0.94);
      if (cr[0] < 1.0 && N[10] > 0.58) { v -= 1.5; }
      let big = cr[1]; if (dk > 0.622 && big < 1.2) { return mcol(7, 3.3 + 1.1 * sin(t * 1.8 + w.x * 0.05 + w.y * 0.03)); } if (dk > 0.612 && big < 3.6) { v -= 1.7; }
      if (dk < 0.612) { v -= 1.0; }
    }
  } else {
    // ---- 바위산의 윗면: 판석처럼 갈라진 돌, 볕 드는 모서리, 드문 이끼
    r = 3;
    v = 4.5 + slope * 0.8 + bump * 9.0 + f32(L - 6) * 0.35; if (cr[0] < 1.0 && N[2] > 0.45) { v -= 1.7; } if (hash2(ui / vec2<i32>(2, 1)) > 0.965) { v -= 0.9; }
    if (L < 7 && N[10] + (N[0] - 0.5) * 0.14 > 0.6) { r = 0; v = 3.6 + slope + mtuft(ui, vec2<i32>(8, 6), 0.7, 5); }
  }
  // 층의 가장자리: 남쪽·서쪽 턱은 볕을 받아 밝고, 동쪽 끝은 어두움
  if (L >= 2) { if (mlev(h + (hh[9] - h) * 0.28) < L) { v = max(v, 4.0) + 1.5; } else if (mlev(h + (hh[7] - h) * 0.25) < L) { v += 1.3; } else if (mlev(h + (hh[8] - h) * 0.25) < L) { v -= 1.2; } }
  if (ao > 0.0) { v -= 1.5; }
  v -= sh * 1.7 + cs * 0.9;
  // ---- 둥지 군락: 번들거리는 보라 살갗이 땅을 덮고, 굵은 핏줄이 맥동함
  let k = ckr;
  if (k > 0.0 && k > (1.0 - nf) * 0.5) {
    r = 7; v = 2.2 + bump * 10.0 + (N[1] - 0.5) * 1.6 - sh; let ve = abs(N[10] - 0.5); if (ve < 0.02) { v = 4.6 + sin(t * 2.4 - length(w) * 0.12); } else if (ve < 0.045) { v -= 0.9; }
    if (k < (1.0 - nf) * 0.5 + 0.12) { v = 0.6; } if (grit > 0.988) { return hexc(0x7fd94eu) * (0.7 + 0.3 * sin(t * 3.0 + f32(ui.x))); }
  }
  return mcol(r, v + by * 0.14);
}
fn meadow(q: vec2<f32>) -> vec3<f32> {
  let c = meadow_px(q); if (c.z >= 0.0) { return c; }
  var pal = array<u32, 72>(
    0x12282fu, 0x193b35u, 0x25533au, 0x386f3cu, 0x558c3eu, 0x7ba947u, 0xa6c458u, 0xd2de7cu,   // 0 풀
    0x2c2a2cu, 0x463b30u, 0x665335u, 0x89713cu, 0xad924au, 0xcdb35fu, 0xe6d281u, 0xf6ebb0u,   // 1 마른 풀 (금빛 들)
    0x3b3a44u, 0x5b5250u, 0x80705fu, 0xa58f72u, 0xc6ae88u, 0xdfcaa0u, 0xf0e1bdu, 0xfbf3dau,   // 2 모래
    0x1c2130u, 0x2c3444u, 0x42505du, 0x5d6d74u, 0x7e8c88u, 0xa2aa9cu, 0xc6c8b2u, 0xe6e4cau,   // 3 바위
    0x211b26u, 0x362a2fu, 0x523f38u, 0x725743u, 0x937350u, 0xb39264u, 0xd0b482u, 0xe8d3a6u,   // 4 흙
    0x0a1d33u, 0x0e2b45u, 0x143f5au, 0x1c576fu, 0x2a7585u, 0x46989au, 0x7bbfb0u, 0xc4e6d0u,   // 5 바다
    0x17131fu, 0x251e2au, 0x372d36u, 0x4d4144u, 0x675852u, 0x857262u, 0xa69179u, 0xc6b498u,   // 6 죽은 땅
    0x14081fu, 0x241036u, 0x3a1a55u, 0x552877u, 0x763b9cu, 0x9d59c2u, 0xc88be4u, 0xeec6fcu,   // 7 오염(보라)
    0x1f2528u, 0x31352cu, 0x474a32u, 0x626139u, 0x7e7844u, 0x9c9252u, 0xbcb068u, 0xd9cf8cu);  // 8 바랜 풀
  return hexc(pal[i32(c.x) * 8 + clamp(i32(floor(c.y + 0.5)), 0, 7)]);
}
