// Ace Survivors 의 그림 (Susuki 엔진용 스프라이트 스택 + 납작 이펙트).
// 모든 그림은 코드입니다: 복셀을 빚어 단면 시트로 내보냅니다. 크기 단위는 화면 점(px) = 게임 월드 2.
// 앞쪽은 +y (단면 그림의 아래). 공중 기체는 게임이 고도를 줘서 띄웁니다.
import fs from 'node:fs';
import karstModels from './karst-models.mjs';
import { seaModels } from './sea-models.mjs';
import { Vox, Img, Book, pal, hex, mix, mul, ramp, hash3 } from './vox.mjs';

// ---------------------------------------------------------------- 팔레트 (기존 게임의 색을 이어받음)
const P = {
  hullJet: pal('#2a2e33', '#454b52', '#666e76', '#8f979d', '#bcc3c6', '#eceff0'),
  hullCraft: pal('#15171d', '#20242c', '#2e333d', '#424956', '#5e6878', '#8590a2'),
  accRed: pal('#5c1414', '#a8282a', '#e8483a', '#ff9a7a'),
  accOrange: pal('#6a1a0c', '#b8341a', '#ee5a2a', '#ff9a5a'),
  glass: pal('#0a2a33', '#11505e', '#1f8a96', '#5fd6dc', '#d8fbff'),
  metal: pal('#14161e', '#1f2330', '#2c3243', '#3d4559', '#5a6478'),
  alien: pal('#1e0e33', '#36195a', '#542a85', '#7c45b5', '#a874dc', '#d4b0f5'),
  bone: pal('#4a3d5c', '#76668c', '#a596b8', '#d4cae2'),
  glow: pal('#245c16', '#45a326', '#7fd94e', '#c6ff7a', '#f2ffd8'),
  wing: pal('#6c5aa8', '#9a88d6', '#c4b8f0'),
  sam: pal('#240a1a', '#45122c', '#6d1d3c', '#9a2f4c', '#c95b72'),
  flesh: pal('#3a0a1e', '#6a1430', '#a01f4f', '#d6336c', '#ff8fb0'),
  leaf: pal('#1c4c1d', '#296223', '#38792b', '#4f9038', '#70b040'),   // 오염된 땅의 숲: 예전보다 탁한 초록
  trunk: pal('#3a2616', '#5a3a20', '#7a5230'),
  rock: pal('#4a4648', '#66625f', '#85807a', '#a39e96'),   // 초원의 바위: 오염된 땅에 맞춰 예전보다 어둡게
  sand: pal('#b99a5c', '#d9bf82', '#ead49a'),
};
// 빛나는 색 (엔진이 이 색의 점에서 빛무리를 냄): 정확히 이 값으로만 칠함
const GLOW = { eye: hex('#c6ff7a'), eyeHot: hex('#f2ffd8'), jet: hex('#ffb43a'), jetHot: hex('#fff6c8'), ion: hex('#62d4ff'), red: hex('#ff3b5f'), gem: hex('#b6ff6a'), pink: hex('#ff4fa3') };

const B = new Book();

// ================================================================ 플레이어 기체
// 쌍발 전투기: 날렵한 동체, 뒤로 젖힌 삼각 날개, 쌍 수직 꼬리날개
function jet(bank) {   // bank: -2..2 (선회 기울기). 기울면 한쪽 날개가 올라가고 반대쪽이 내려감
  const v = new Vox(27, 31, 11), cx = 13, H = P.hullJet;
  const lift = (x) => Math.round(((x - cx) / 12) * bank * 1.6);   // 날개 끝이 오르내림
  // 주 날개 (얇은 판): 앞전은 뒤로 젖혀지고 끝은 좁음
  for (let x = 0; x <= 26; x++) {
    const dx = Math.abs(x - cx); if (dx > 12) continue;
    const y0 = 5 + dx * 0.25, y1 = 20 - dx * 1.05, z = 4 + lift(x);
    for (let y = Math.round(y0); y <= Math.round(y1); y++) { v.put(x, y, z, H[3]); if (dx < 9 && y < y1 - 1) v.put(x, y, z + 1, y > y1 - 4 ? H[5] : H[4]); }
    if (dx >= 10) for (let y = Math.round(y0); y <= Math.round(y1); y++) v.put(x, y, z + 1, P.accRed[2]);   // 날개 끝 붉은 띠
  }
  // 꼬리 수평날개
  for (let x = cx - 6; x <= cx + 6; x++) { const dx = Math.abs(x - cx), z = 4 + lift(x * 1 + (x - cx)); for (let y = 1; y <= 5 - Math.round(dx * 0.3); y++) v.put(x, y, z, H[3]), v.put(x, y, z + 1, H[4]); }
  // 동체
  v.ell(cx, 15, 5, 3.2, 14, 3.2, ramp(H, 0.35, 1, 0.3));
  v.ell(cx, 26, 5, 1.6, 4, 1.6, ramp(H, 0.6, 1, 0.2));        // 기수
  // 엔진 두 개와 분사구
  for (const ex of [cx - 2, cx + 2]) { v.tube(ex, 2, 5, ex, 9, 5, 1.7, P.metal[3]); v.put(ex, 0, 5, GLOW.jet); v.put(ex, 1, 5, GLOW.jetHot); v.put(ex, 0, 4, GLOW.jet); v.put(ex, 1, 6, GLOW.jet); }
  // 수직 꼬리날개 두 장 (바깥으로 살짝 벌어짐)
  for (const s of [-1, 1]) for (let z = 6; z <= 10; z++) for (let y = 2; y <= 7 - (z - 6); y++) v.put(cx + s * (3 + (z > 8 ? 1 : 0)), y + (z - 6), z, z === 10 ? P.accRed[2] : H[4]);
  // 조종석 유리
  v.ell(cx, 20, 8, 1.7, 3.6, 1.5, ramp(P.glass, 0.3, 1, 0.2));
  v.put(cx, 21, 9, P.glass[4]);
  // 등의 붉은 줄
  for (let y = 9; y <= 15; y++) v.top((c, x, yy) => (x === cx && yy === y ? P.accRed[2] : null));
  return v;
}
// 쐐기형 우주정: 회색 동체에 큰 청록 조종석, 뒤로 젖힌 삼각 날개(주황 판을 회색 틀이 감쌈), 날개 뿌리의 엔진 두 개
function craft(bank) {
  const v = new Vox(27, 31, 10), cx = 13, O = P.accOrange;
  const H = pal('#2a2f38', '#3d4450', '#565f6e', '#77818f', '#9aa3b0', '#c4cbd4');   // 엔진 조명 아래에서도 회색으로 읽히도록 예전 선체보다 밝은 회색
  const lift = (x) => Math.round(((x - cx) / 12) * bank * 1.6);
  // 삼각 날개: 앞전은 뒤로 젖혀지고, 뒷전은 끝으로 갈수록 살짝 앞으로 들어감
  for (let x = 0; x <= 26; x++) {
    const dx = Math.abs(x - cx); if (dx > 12) continue;
    const yF = Math.round(23 - dx * 1.3), yB = Math.round(4 + (dx > 6 ? (dx - 6) * 0.55 : 0)), z = 3 + lift(x), th = dx < 5 ? 2 : 1;
    for (let y = yB; y <= yF; y++) {
      for (let k = 0; k < th; k++) v.put(x, y, z + k, H[3]);
      // 윗면: 주황 판. 앞전·뒷전·날개 끝·가운데 살(dx 7)·가로 살(y 12)은 회색 틀
      // 격납고 그림처럼: 밝은 회색 앞전, 그 뒤로 주황 띠 · 회색 띠 · 주황 판이 앞전과 나란히 뒤로 젖혀짐. 뒷전은 어둡고 날개 끝은 짙은 주황.
      // 띠는 2~3칸 굵기로 둠 (한 칸짜리 살은 기체가 돌 때 점으로 부서져 자글거림)
      const d = yF - y;
      const col = dx <= 3 ? H[3] : y <= yB ? H[1] : dx >= 11 ? O[1] : d <= 1 ? H[5] : d <= 4 ? O[2] : d <= 6 ? H[3] : O[2];
      v.put(x, y, z + th, col);
    }
  }
  // 동체: 날개보다 밝은 회색, 앞으로 뾰족하게
  v.ell(cx, 14, 5.4, 3, 11.5, 2.7, ramp(H, 0.45, 1, 0));
  v.ell(cx, 26, 5, 1.5, 4.2, 1.5, ramp(H, 0.75, 1, 0));   // 기수
  v.put(cx, 30, 5, H[5]);
  // 큰 조종석 유리
  v.ell(cx, 19, 7.4, 2, 4.6, 1.7, ramp(P.glass, 0.25, 1, 0.2));
  v.put(cx, 21, 9, P.glass[4]); v.put(cx, 20, 9, P.glass[4]);
  // 엔진 두 개 (날개 뿌리): 회색 덮개와 주황 분사구
  for (const ex of [cx - 5, cx + 5]) {
    v.tube(ex, 3, 4.5, ex, 9, 4.5, 1.7, ramp(H, 0.45, 0.9, 0));
    v.put(ex, 2, 4, GLOW.jet); v.put(ex, 1, 4, GLOW.jetHot); v.put(ex, 2, 5, GLOW.jet); v.put(ex, 1, 5, GLOW.jet);
  }
  // 조종석 뒤의 어두운 기관부와 그 뒤로 이어지는 주황 등줄
  v.top((c, x, y) => (Math.abs(x - cx) <= 1 && y >= 10 && y <= 14 ? H[1] : null));
  v.top((c, x, y) => (x === cx && y >= 5 && y <= 9 ? O[2] : null));
  // 낮은 꼬리 지느러미
  for (let z = 7; z <= 9; z++) for (let y = 4; y <= 8 - (z - 7); y++) v.put(cx, y + (z - 7), z, z === 9 ? O[2] : H[5]);
  return v;
}
// 암흑 쐐기정: 어두운 삼각 선체, 주황 발광 줄, 가운데 등뼈
function wedge(bank) {
  const v = new Vox(27, 31, 10), cx = 13, H = P.hullCraft;
  const lift = (x) => Math.round(((x - cx) / 12) * bank * 1.6);
  for (let x = 0; x <= 26; x++) {
    const dx = Math.abs(x - cx); if (dx > 12) continue;
    const yTip = 28 - dx * 2.05, yBack = 3 + (dx > 8 ? (dx - 8) * 0.8 : 0) - (dx < 3 ? 0 : 0), z = 3 + lift(x), th = dx < 4 ? 3 : dx < 8 ? 2 : 1;
    for (let y = Math.round(yBack); y <= Math.round(yTip); y++) for (let k = 0; k < th; k++) v.put(x, y, z + k, H[2 + Math.min(k, 2)]);
    if (dx >= 9) for (let y = Math.round(yBack); y <= Math.round(yTip); y++) v.put(x, y, z + th - 1, P.accOrange[2]);
  }
  v.ell(cx, 14, 5.5, 2.6, 11, 2.6, ramp(H, 0.4, 1, 0.3));
  v.ell(cx, 17, 7.6, 1.6, 3.6, 1.3, ramp(P.glass, 0.2, 0.9, 0.2));
  for (const ex of [cx - 5, cx + 5]) { v.tube(ex, 3, 4, ex, 8, 4, 1.5, P.metal[2]); v.put(ex, 2, 4, GLOW.jet); v.put(ex, 1, 4, GLOW.jetHot); v.put(ex, 2, 5, GLOW.jet); }
  for (let y = 6; y <= 20; y += 1) v.top((c, x, yy) => (yy === y && Math.abs(x - cx) === 6 ? P.accOrange[3] : null));
  for (let z = 6; z <= 9; z++) for (let y = 3; y <= 8 - (z - 6); y++) v.put(cx, y + (z - 6), z, z === 9 ? P.accOrange[2] : H[4]);
  return v;
}
// 기수 축으로 15도씩 굴린 24장: 선회할 때 기울고, 회피 기동 때 한 바퀴 돎. 모든 장의 중심이 같은 높이(15)라 굴러도 제자리.
// 기체 색 3벌: 0 평소 · 1 그을림(광선·불에 탄 뒤 시커멓게) · 2 달궈짐(지져지는 동안 벌겋게). 분사구 빛은 그대로 둠
const SOOT = hex('#1a0e0a'), SEAR = hex('#ff7a1a'), SHIP_KEEP = (c) => c === GLOW.jet || c === GLOW.jetHot || c === GLOW.eye || c === GLOW.eyeHot;
const SHIP_PAINTS = [(v) => v, (v) => v.paint((c) => (SHIP_KEEP(c) ? null : mix(c, SOOT, 0.5))), (v) => v.paint((c) => (SHIP_KEEP(c) ? null : mix(c, SEAR, 0.5)))];
for (const [id, fn] of [['jet', jet], ['craft', craft], ['wedge', wedge]]) { const base = fn(0); for (let i = 0; i < 24; i++) B.obj({ id: `${id}_r${i}`, body: base.roll((i / 24) * Math.PI * 2, 31, 5), paints: SHIP_PAINTS, glow: [GLOW.jet, GLOW.jetHot] }); }

// ---------------------------------------------------------------- 기체 추가 파츠 (강화하면 붙는 것)
// 포드(날개 밑 미사일 포드) · 날개 기관포 · 레이저 발진기 · 포탑. 선체와 같은 틀(27 x 31) 안에 파츠만 빚어 선체와 똑같이 24장으로 굴림.
// 게임이 선체와 같은 자리·방향·고도로 겹쳐 그리면 엔진의 높이 판정이 선체 위아래로 알아서 끼워 맞춤 (굴러도 붙어 있음).
// 그림자는 선체 것 하나면 되므로 늘 비어 있는 바닥 단면(0)을 그림자로 지정.
const MUZZLE = hex('#ffe27a');
const STEEL = pal('#39414f', '#566074', '#7d889c', '#a9b3c4', '#d5dbe6');   // 어두운 우주정 선체 위에서도 보이는 밝은 강철
function shipPart(ship, part) {
  // 밝은 전투기에는 어두운 금속, 어두운 우주정에는 밝은 강철: 선체와 구분돼 보이도록
  const J = ship === 'jet', v = new Vox(27, 31, 16), cx = 13, M = J ? P.metal : STEEL, A = J ? P.accRed : P.accOrange;
  if (part === 'pod') for (const s of [-1, 1]) {
    // 전투기: 날개 밑에 매단 포드 (앞머리가 날개 앞전 밖으로 나와 위에서도 보임). 우주정: 날개 끝에 단 포드
    const x = cx + s * (J ? 8 : 11), y0 = J ? 8 : 2, y1 = J ? 16 : 10, z = J ? 2 : 3.4, r = J ? 1.5 : 1.6;
    v.tube(x, y0, z, x, y1, z, (t) => (t > 0.8 ? r - (t - 0.8) * 3.4 : t < 0.12 ? r - 0.4 : r),
      (px, py, pz, t) => (t > 0.86 ? A[pz > z ? 3 : 2] : py === y0 + 4 ? A[2] : pz > z + 0.6 ? M[4] : pz > z - 0.6 ? M[3] : M[1]));
    if (J) { v.put(x, y0 + 2, 3, M[2]); v.put(x, y0 + 3, 3, M[2]); }   // 날개에 매다는 지주
  }
  if (part === 'gun') for (const s of [-1, 1]) {            // 날개 위 기관포: 포신이 앞전 밖으로 나오고 끝에 노란 포구 (탄이 나가는 자리)
    const x = cx + s * (J ? 6 : 8), z = J ? 6 : 4, y0 = J ? 10 : 7;
    v.box(x, y0, z, x, y0 + 3, z + 1, (px, py, pz) => (pz > z ? M[4] : M[2]));
    v.box(x, y0 + 4, z, x, y0 + 7, z, M[3]); v.put(x, y0 + 8, z, MUZZLE);
    v.put(x, y0 + 5, z + 1, J ? M[3] : M[4]);
  }
  if (part === 'laser') {                                    // 등 위의 레이저 발진기: 금속 받침 위에 빛나는 초록 수정
    const y = J ? 11 : 9.5, z = 8;
    v.cyl(cx, y, z - 1, z, 1.9, (px, py, pz) => (pz === z ? M[3] : M[1]));
    v.ell(cx, y, z + 1.2, 1.3, 1.3, 1.3, GLOW.eye); v.put(cx, Math.round(y), z + 2, GLOW.eyeHot);
  }
  if (part === 'turret') {                                   // 등 위의 포탑: 둥근 금속 돔, 앞쪽에 붉은(주황) 감지 눈
    const y = J ? 14.3 : 12.3, z = J ? 8 : 7.8, r = J ? 2.4 : 2.5;
    v.cyl(cx, y, 6, 7, r + 0.5, M[1]);
    for (let pz = Math.floor(z); pz <= Math.ceil(z + r); pz++) for (let py = Math.floor(y - r); py <= Math.ceil(y + r); py++) for (let px = Math.floor(cx - r); px <= Math.ceil(cx + r); px++) {
      const d = Math.hypot(px - cx, py - y, (pz - z) * 1.15); if (d > r) continue;
      v.put(px, py, pz, M[Math.max(1, Math.min(4, Math.round(1.6 + (pz - z) * 1.1 - (px - cx) * 0.25 + (hash3(px, py, pz) - 0.5) * 0.3)))]);
    }
    v.put(cx, Math.round(y + r - 0.4), Math.round(z) + 1, A[2]); v.put(cx, Math.round(y), Math.ceil(z + r / 1.15), M[4]);
  }
  return v;
}
for (const ship of ['jet', 'craft']) for (const part of ['pod', 'gun', 'laser', 'turret']) {
  const base = shipPart(ship, part);
  for (let i = 0; i < 24; i++) B.obj({ id: `${ship}_${part}_r${i}`, body: base.roll((i / 24) * Math.PI * 2, 31, 5), paints: SHIP_PAINTS, glow: [GLOW.eye, GLOW.eyeHot], shadow: 0 });
}

// 다친 모습: 단계가 오를수록 겉에 찢긴 자국(어두운 살)과 체액(연두)이 늘어남. 색 변형 0..3 으로 둠
const HURT = [0, 1, 2, 3].map((st) => (v) => (st ? v.skin((x, y, z, c) => { if (c === GLOW.eye || c === GLOW.eyeHot || c === GLOW.red || c === GLOW.pink) return null; const r = hash3(x >> 1, y >> 1, z + 31); return r < st * 0.07 ? hex('#12060c') : r < st * 0.11 ? hex('#5a9a1e') : r > 1 - st * 0.035 ? hex('#8fd43a') : null; }) : v));

// ================================================================ 죽을 때 튀는 조각
// 모형을 가운데에서 바깥으로 n 갈래로 들쭉날쭉하게 찢어 조각 모형을 만듦 (id: gb_<이름>_<번호>).
// 찢긴 면은 속살 색, 빛나던 점은 꺼짐. dust: 땅에 떨어져 남는 조각은 모래 먼지가 앉은 색(색 1)도 둠
const TORN = pal('#2a0d12', '#7a1f26', '#b83a3a', '#ef7f72');
const DIMKEY = new Set([...Object.values(GLOW), hex('#ff3ad8'), hex('#ffd6f4'), hex('#ffb347'), hex('#ffb43a')].map((c) => c.join(',')));
const DUSTY = (q) => q.paint((c) => mix(c, hex('#4a2f1a'), 0.38));
function GIB(name, src0, n, seed, FL = TORN, dust = false, hurt = 2, lay = false) {
  const src = HURT[hurt](src0.clone()), JIT = (Math.PI * 2 / n) * 0.3, TAU = Math.PI * 2, w = src.w, h = src.h; let sx = 0, sy = 0, cnt = 0;
  src.each((x, y, z, c) => { if (c) { sx += x; sy += y; cnt++; } });
  const cx = sx / cnt, cy = sy / cnt, off = hash3(seed, 3, 911) * TAU, sec = new Int8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
    let a = Math.atan2(dy, dx) + off + (hash3(Math.floor(r / 3), seed, 5) - 0.5) * JIT + Math.sin(r * 0.5 + seed) * JIT * 0.8; a = ((a % TAU) + TAU) % TAU;
    sec[y * w + x] = Math.min(n - 1, Math.floor((a / TAU) * n));
  }
  const S = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : sec[y * w + x]);
  // 찢긴 면: 아래는 어두운 속살, 위로 갈수록 붉고, 드문드문 밝은 살점
  const CUT = (x, y, z) => { const u = z / Math.max(1, src.d - 1), r = hash3(x, y, z); return r < 0.05 ? FL[3] : r < 0.2 ? FL[2] : u + (r - 0.5) * 0.3 < 0.4 ? FL[0] : FL[1]; };
  for (let k = 0; k < n; k++) {
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1, y1 = -1, z1 = -1;
    src.each((x, y, z, c) => { if (c && S(x, y) === k) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); } });
    let v;
    if (x1 < 0) { v = new Vox(5, 5, 4); v.ell(2, 2, 1.5, 2, 2, 1.8, FL[2]); }
    else if (lay) {
      // 눕힌 조각 (껍데기 파편): 서 있던 벽을 바깥쪽으로 쓰러뜨림. 겉면이 위, 깨진 안쪽이 아래. 새 가로 = 원래 높이, 새 높이 = 가운데에서의 거리
      const am = ((k + 0.5) / n) * TAU - off, ux = Math.cos(am), uy = Math.sin(am); let r0 = 1e9, r1 = -1e9, s0 = 1e9, s1 = -1e9;
      src.each((x, y, z, c) => { if (c && S(x, y) === k) { const r = (x - cx) * ux + (y - cy) * uy, t = -(x - cx) * uy + (y - cy) * ux; r0 = Math.min(r0, r); r1 = Math.max(r1, r); s0 = Math.min(s0, t); s1 = Math.max(s1, t); } });
      v = new Vox(z1 - z0 + 1, Math.ceil(s1 - s0) + 1, Math.ceil(r1 - r0) + 1);
      for (let X = 0; X < v.w; X++) for (let Y = 0; Y < v.h; Y++) for (let Z = 0; Z < v.d; Z++) {
        const r = Z + r0, t = Y + s0, x = Math.round(cx + r * ux - t * uy), y = Math.round(cy + r * uy + t * ux), z = X + z0, c = src.get(x, y, z);
        if (!c || S(x, y) !== k) continue;
        const cut = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => src.get(x + a, y + b, z) && S(x + a, y + b) !== k);
        v.put(X, Y, Z, cut ? CUT(x, y, z) : DIMKEY.has(c.join(',')) ? mul(c, 0.5) : c);
      }
    } else {
      v = new Vox(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
      src.each((x, y, z, c) => {
        if (!c || S(x, y) !== k) return;
        const cut = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => src.get(x + a, y + b, z) && S(x + a, y + b) !== k);
        v.put(x - x0, y - y0, z - z0, cut ? CUT(x, y, z) : DIMKEY.has(c.join(',')) ? mul(c, 0.5) : c);
      });
    }
    B.obj({ id: `gb_${name}_${k}`, body: v, paints: dust ? [(q) => q, DUSTY] : [(q) => q], glow: [] });
  }
}

// ================================================================ 외계 공중 적
// 사격형: 통통한 보라 몸통, 앞의 뼈 뿔 둘, 초록 눈, 얇은 날개
function shooter(f) {
  const v = new Vox(21, 21, 9), cx = 10, A = P.alien, flap = [0, 1, 2, 1][f];
  for (const s of [-1, 1]) for (let x = 1; x <= 7; x++) for (let y = 6 + Math.round(x * 0.4); y <= 13 - Math.round(x * 0.3); y++) v.put(cx + s * (2 + x), y, 4 + Math.round((x / 7) * (flap - 1)), P.wing[x % 2 ? 1 : 2]);
  v.ell(cx, 10, 4, 4.6, 6.4, 3.6, ramp(A, 0.25, 0.85, 0.5));
  v.ell(cx, 6, 4.5, 3.2, 3.4, 2.6, ramp(A, 0.15, 0.6, 0.5));          // 배(뒤)
  for (const s of [-1, 1]) v.tube(cx + s * 2, 15, 4, cx + s * 3.4, 19.5, 3, (t) => 1.1 - t * 0.6, ramp(P.bone, 0.4, 1, 0));
  v.put(cx, 15, 6, GLOW.eye); v.put(cx - 1, 15, 6, GLOW.eye); v.put(cx + 1, 15, 6, GLOW.eye); v.put(cx, 16, 5, GLOW.eyeHot); v.put(cx, 14, 7, GLOW.eye);
  for (let y = 4; y <= 12; y += 3) v.top((c, x, yy) => (yy === y && Math.abs(x - cx) <= 2 ? A[1] : null));
  return v;
}
B.obj({ id: 'shooter', body: [0, 1, 2, 3].map(shooter), fps: 12, paints: HURT, glow: [GLOW.eye, GLOW.eyeHot], shadow: 4 });
// 돌진형: 작고 뾰족한 몸에 반투명 날개
function swarm(f) {
  const v = new Vox(15, 17, 7), cx = 7, A = P.alien, flap = [0, 2, 0, -1][f];
  for (const s of [-1, 1]) for (let x = 1; x <= 5; x++) for (let y = 5; y <= 10 - Math.round(x * 0.6); y++) v.put(cx + s * (1 + x), y, 3 + Math.round((x / 5) * flap * 0.9), P.wing[(x + y) % 3]);
  v.ell(cx, 8, 3, 2.4, 6.5, 2.2, ramp(A, 0.35, 1, 0.5));
  v.tube(cx, 13, 3, cx, 16, 3, (t) => 1 - t * 0.7, ramp(P.bone, 0.5, 1, 0));
  v.put(cx, 11, 5, GLOW.red); v.put(cx, 12, 4, GLOW.red);
  return v;
}
B.obj({ id: 'swarm', body: [0, 1, 2, 3].map(swarm), fps: 16, paints: HURT, glow: [GLOW.red], shadow: 3 });

// 가시 해파리: 반투명한 보라 갓, 둘레의 뼈 가시 여덟, 가운데 빛나는 기관
{
  const v = new Vox(35, 35, 11), c = 17, J = pal('#3a1a5c', '#5a2f8a', '#8250b8', '#aa7ce0', '#d0b0f5');
  v.ell(c, c, 2, 13, 13, 8.5, ramp(J, 0.1, 1, 0.7));
  v.ell(c, c, 0, 11, 11, 3, null, true);                                         // 갓 아래는 비어 있음
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * 6.283; v.tube(c + Math.cos(a) * 11, c + Math.sin(a) * 11, 3, c + Math.cos(a) * 16.5, c + Math.sin(a) * 16.5, 2, (t) => 1.5 - t * 1.1, ramp(P.bone, 0.3, 1, 0)); v.put(Math.round(c + Math.cos(a) * 16.5), Math.round(c + Math.sin(a) * 16.5), 2, GLOW.eye); }
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; for (let r = 4; r <= 11; r++) v.top((col, x, y) => (x === Math.round(c + Math.cos(a) * r) && y === Math.round(c + Math.sin(a) * r) ? J[1] : null)); }   // 갓의 방사 줄무늬
  v.ell(c, c, 9.4, 3.2, 3.2, 1.6, (x, y) => (Math.hypot(x - c, y - c) < 1.6 ? GLOW.eyeHot : GLOW.eye));
  GIB('jelly', v, 6, 1);
  B.obj({ id: 'jelly', body: v, paints: HURT, glow: [GLOW.eye, GLOW.eyeHot], shadow: 3, light: 2 });
}
// 날파리: 아주 작은 몸에 파르르 떠는 날개 / 유생 따개비: 분홍 살덩이에 갈고리 다리
{
  const gn = (f) => { const v = new Vox(9, 9, 4), c = 4; v.ell(c, 4, 1.5, 1.3, 3.2, 1.3, ramp(P.alien, 0.4, 1, 0.3)); for (const sx of [-1, 1]) for (let x = 1; x <= 3; x++) v.put(c + sx * x, 4 + (f ? 0 : 1), 2 + (f ? 1 : 0) * (x > 1 ? 1 : 0), P.wing[2]); v.put(c, 7, 2, GLOW.red); return v; };
  B.obj({ id: 'gnat', body: [gn(0), gn(1)], fps: 30, glow: [GLOW.red], shadow: 1 });
  const lv = (f) => { const v = new Vox(11, 11, 5), c = 5; v.ell(c, 5, 2, 2.6, 3.6, 2.2, ramp(P.flesh, 0.3, 1, 0.5)); for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) v.tube(c + sx * 2, 3 + k * 2, 2, c + sx * (4 + (f + k) % 2), 3 + k * 2 + (f ? 1 : -1), 0, 0.6, P.bone[2]); v.put(c, 8, 3, GLOW.pink); return v; };
  B.obj({ id: 'larva', body: [lv(0), lv(1)], fps: 7, glow: [GLOW.pink], shadow: 1 });
}

// ================================================================ 지상 적
// 포탑: 살덩이 받침 위에 뼈 포신. 포신은 오브젝트 방향(+y)을 향함
{
  const v = new Vox(21, 21, 11), c = 10;
  v.cyl(c, c, 0, 3, (u) => 9 - u * 2, ramp(P.alien, 0.05, 0.5, 0.6));
  v.ell(c, c, 5, 6, 6, 4, ramp(P.alien, 0.3, 0.9, 0.5));
  v.tube(c, c + 2, 7, c, c + 10, 8, 1.5, ramp(P.bone, 0.3, 1, 0));
  v.put(c, c + 10, 8, GLOW.pink); v.put(c, c + 10, 9, GLOW.pink);
  v.put(c - 3, c + 3, 7, GLOW.eye); v.put(c + 3, c + 3, 7, GLOW.eye);
  B.obj({ id: 'turret', body: v, paints: HURT, glow: [GLOW.eye, GLOW.pink], shadow: 1 });
}
// 지대공 포자낭: 검붉은 껍질 꽃봉오리, 가운데 포자 구멍이 빛남
{
  const v = new Vox(21, 21, 12), c = 10;
  v.cyl(c, c, 0, 2, 9, ramp(P.sam, 0, 0.4, 0.5));
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; v.tube(c + Math.cos(a) * 6, c + Math.sin(a) * 6, 2, c + Math.cos(a) * 3.2, c + Math.sin(a) * 3.2, 10, (t) => 2.6 - t * 1.2, ramp(P.sam, 0.2, 1, 0.4)); }
  v.cyl(c, c, 3, 8, 2.6, GLOW.red);
  B.obj({ id: 'sam', body: v, paints: HURT, glow: [GLOW.red], shadow: 1 });
}
// 둥지: 큰 살덩이 언덕. open 0..3 으로 꽃잎이 벌어지며 속의 빛나는 알집이 드러남
function hive(open) {
  const v = new Vox(57, 57, 24), c = 28, A = P.alien;
  v.cyl(c, c, 0, 5, (u) => 27 - u * 5, ramp(A, 0, 0.45, 0.7));
  v.ell(c, c, 7, 19, 19, 10, ramp(A, 0.2, 0.75, 0.6));
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2 + 0.3, r = 22 + (k % 2) * 3; v.tube(c + Math.cos(a) * 12, c + Math.sin(a) * 12, 4, c + Math.cos(a) * r, c + Math.sin(a) * r, 0, (t) => 2.4 - t * 1.2, ramp(A, 0.1, 0.5, 0.4)); }
  const R = 9 + open * 1.2;
  v.ell(c, c, 15, R, R, 6.5, null, true);                                   // 입구를 파냄
  v.ell(c, c, 10, 8, 8, 5, (x, y, z) => (hash3(x, y, z) < 0.3 + open * 0.12 ? GLOW.eye : P.glow[1]));
  for (let k = 0; k < 6; k++) {                                              // 꽃잎 여섯 장: 닫히면 가운데로 모이고 열리면 바깥으로 눕음
    const a = (k / 6) * Math.PI * 2, lean = open / 3, r0 = 9.5, r1 = r0 - 7 * (1 - lean) + 5 * lean, z1 = 21 - lean * 7;
    v.tube(c + Math.cos(a) * r0, c + Math.sin(a) * r0, 13, c + Math.cos(a) * r1, c + Math.sin(a) * r1, z1, (t) => 4.2 - t * 2.6, ramp(P.flesh, 0.1, 0.9, 0.5));
  }
  for (let k = 0; k < 14; k++) { const a = hash3(k, 1, 7) * 6.283, r = 11 + hash3(k, 2, 7) * 9; v.top((col, x, y) => (Math.hypot(x - c - Math.cos(a) * r, y - c - Math.sin(a) * r) < 1 ? GLOW.eye : null)); }
  return v;
}
for (let o = 0; o <= 3; o++) B.obj({ id: 'hive' + o, body: hive(o), glow: [GLOW.eye], shadow: 2, light: 2 });

// ================================================================ 보스: 모체
// 커다란 보라 살덩이. 둘레의 꽃잎 여덟 장은 따로 움직이는 부품이고, 가운데 눈이 빛남
{
  const v = new Vox(75, 75, 30), c = 37, A = pal('#1e0e33', '#36195a', '#542a85', '#7c45b5', '#a874dc');
  v.ell(c, c, 13, 26, 26, 13, ramp(A, 0.1, 0.9, 0.6));
  v.ell(c, c, 22, 15, 15, 7, ramp(A, 0.5, 1, 0.5));
  v.ell(c, c + 8, 24, 7, 6, 5, null, true);
  v.ell(c, c + 7, 22, 6, 5, 4, (x, y, z) => (Math.hypot(x - c, y - c - 8) < 2.6 ? hex('#140a24') : Math.hypot(x - c, y - c - 8) < 4.2 ? GLOW.eyeHot : GLOW.eye));
  for (let k = 0; k < 24; k++) { const a = hash3(k, 5, 3) * 6.283, r = 10 + hash3(k, 6, 3) * 14; v.top((col, x, y) => (Math.hypot(x - c - Math.cos(a) * r, y - c - Math.sin(a) * r) < 1.2 ? P.flesh[3] : null)); }
  const petal = new Vox(17, 25, 12);
  petal.ell(8, 12, 5, 6.5, 11, 5, ramp(pal('#140a24', '#2a1347', '#45226e', '#663a9c', '#8c5cc4'), 0.15, 1, 0.6));
  petal.tube(8, 18, 6, 8, 24, 3, (t) => 2 - t * 1.4, ramp(P.bone, 0.3, 1, 0));
  for (let y = 4; y <= 18; y += 4) petal.top((col, x, yy) => (yy === y && Math.abs(x - 8) <= 3 ? P.flesh[2] : null));
  const parts = [];
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; parts.push({ body: petal, at: [c + Math.sin(a) * -27, c + Math.cos(a) * 27], z: 4, turn: (t) => a + Math.sin(t * 1.6 + k * 0.8) * 0.16, move: (t) => { const p = Math.sin(t * 1.6 + k * 0.8) * 2; return [Math.sin(a) * -p, Math.cos(a) * p]; }, lift: (t) => Math.round(Math.sin(t * 1.6 + k * 0.8 + 1) * 1.4) }); }
  const rage = (q) => q.paint((c) => (c === GLOW.eye || c === GLOW.eyeHot ? null : [Math.min(255, Math.round(c[0] * 1.35 + 26)), Math.round(c[1] * 0.8), Math.round(c[2] * 0.78)]));   // 분노: 붉게 달아오름
  B.obj({ id: 'boss', body: v, parts, loop: Math.PI * 2 / 1.6 * 4, paints: [(q) => q, rage], glow: [GLOW.eye, GLOW.eyeHot], shadow: 8, light: 3 });
}

// ================================================================ 보스: 유리눈 (몸과 팔은 바닥 셰이더가 모래로 빚음. 여기서는 꼭대기의 수정체와 눈꺼풀, 유리 조각)
{
  const G8 = pal('#0b1e30', '#133a50', '#1d5c70', '#328796', '#5cb4b6', '#97dcd2', '#d0f5e8', '#ffffff'), HOT = [hex('#fff6d0'), hex('#ffc860')], MAG = [hex('#8a1f86'), hex('#d850c4')];
  // 깎인 수정체: 공 둘레에 고르게 흩은 방향 가운데 가장 가까운 것이 그 점의 면. 면마다 밝기가 다르고 모서리는 밝은 금
  const N = 46, F = Array.from({ length: N }, (_, i) => { const z = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - z * z), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a), z, hash3(i, 3, 9)]; });
  const LX = -0.62, LY = -0.3, LZ = 0.72, PD = [0, 0.66, 0.75];
  const lens = (crk) => {
    const w = 51, c = 25, d = crk ? 44 : 38, z0 = crk ? 25 : 18, R = 23, v = new Vox(w, w, d);
    if (crk) for (let k = 0; k < 9; k++) { const a = k * 0.698 + 0.2, r = 7 + 8 * hash3(k, 1, 4), l = 5 + 11 * hash3(k, 2, 4); v.tube(c + Math.cos(a) * r, c + Math.sin(a) * r, z0 - 11, c + Math.cos(a) * r * 0.45, c + Math.sin(a) * r * 0.45, Math.max(0, z0 - 11 - l), (t) => 3.4 - t * 2.8, (x, y, z, t) => G8[Math.max(1, Math.min(6, Math.round(2 + (z - z0 + 24) * 0.12 + (x < c ? 1.2 : 0) + hash3(x, y, z) * 0.6)))]); }   // 뿌리째 뽑혀 나온 결정 기둥
    for (let z = 0; z < d; z++) for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const dx = (x - c) / R, dy = (y - c) / R, dz = (z - z0) / 18.5, l = Math.hypot(dx, dy, dz); if (l > 1 || l < 0.8) continue; const nx = dx / l, ny = dy / l, nz = dz / l;
      let b = -2, b2 = -2, bi = 0; for (let i = 0; i < N; i++) { const q = F[i], k = q[0] * nx + q[1] * ny + q[2] * nz; if (k > b) { b2 = b; b = k; bi = i; } else if (k > b2) b2 = k; }
      if (l * (1.055 - (1 - b) * 0.4) > 1.02) continue;   // 면 가운데가 살짝 납작함
      const q = F[bi], li = q[0] * LX + q[1] * LY + q[2] * LZ; let lv = 2.9 + li * 2.7 + (q[3] - 0.5) * 1.5; if (b - b2 < 0.018) lv += 1.7;
      const e = Math.acos(Math.max(-1, Math.min(1, nx * PD[0] + ny * PD[1] + nz * PD[2]))); let col = G8[Math.max(0, Math.min(7, Math.round(lv)))];
      if (e < 0.15) col = HOT[0]; else if (e < 0.27) col = HOT[1]; else if (e < 0.4) col = hex('#170a20'); else if (e < 0.56) col = MAG[(Math.floor(Math.atan2(nx, ny * 0.7 - nz) * 9) & 1)]; else if (e < 0.63) col = hex('#1c1030');
      if (crk) { const s = Math.sin(nx * 7 + ny * 3 + 1.3) * 0.5 + Math.sin(ny * 9 - nz * 5) * 0.5, s2 = Math.sin(nz * 8 + nx * 4 - 2) - Math.sin(ny * 5 + 0.7) * 0.6; if (Math.abs(s) < 0.075 && e > 0.2 || Math.abs(s2) < 0.055 && nx > -0.3) col = hash3(x, y, z) < 0.3 ? HOT[1] : hex('#f4ffff'); if (nx > 0.55 && nz > 0.25 && ny < 0.1) continue; }
      v.put(x, y, z, col);
    }
    return v;
  };
  B.obj({ id: 'eyeLens', body: lens(false), glow: [...HOT, MAG[1]], shadow: 0, light: 3 }); B.obj({ id: 'eyeLensX', body: lens(true), glow: [...HOT, MAG[1]], shadow: 8, light: 3 });
  // 눈꺼풀: 굳은 모래가 층층이 쌓인 꽃잎 여섯 장. 열릴수록 바깥으로 눕음
  const ST = pal('#5e2a30', '#8c4238', '#b45e46', '#d67e58', '#ee9e70', '#fcc698');
  const lids = (o) => { const w = 71, c = 35, v = new Vox(w, w, 36);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.2832 + 0.35, ca = Math.cos(a), sa = Math.sin(a), top = [34, 28, 17][o], out = [-19, -5, 8][o], n = 60;
      for (let i = 0; i <= n; i++) { const t = i / n, bulge = Math.sin(t * Math.PI) * [4, 5, 3][o], r = 24 + bulge + out * t * t, z = t * top, hw = (13.5 - 1.5 * t) * Math.sqrt(Math.max(0, 1 - t * t * 0.96)); for (let s = -hw; s <= hw; s += 0.5) for (let th = 0; th < 3.2; th++) { const rr = r - (s * s) / 46 + th - 1.2, x = Math.round(c + ca * rr - sa * s), y = Math.round(c + sa * rr + ca * s), zz = Math.round(z); const li = (ca * LX + sa * LY) * 1.5 + t * 1.2, bd = Math.sin(z * 1.25 + Math.sin(s * 0.3 + k) * 0.8) * 0.75, edge = Math.abs(s) > hw - 1.1 ? 0.9 : 0; v.put(x, y, zz, ST[Math.max(0, Math.min(5, Math.round(2.2 + li + bd + edge + (hash3(x, y, zz) - 0.5) * 0.7 - (th < 1 ? 1.2 : 0))))]); } } }
    return v; };
  for (let o = 0; o < 3; o++) B.obj({ id: 'eyeLid' + o, body: lids(o), glow: [], shadow: 0 });
  for (let k = 0; k < 3; k++) { const v = new Vox(13, 13, 5), pts = [[[6, 0], [10, 7], [6, 12], [3, 6]], [[2, 1], [11, 5], [5, 11]], [[6, 1], [9, 5], [7, 12], [4, 9]]][k]; v.poly(pts, 1, 3, (x, y, z) => G8[Math.max(2, Math.min(7, Math.round(3 + z + (x + y < 12 ? 1.2 : -0.6) + hash3(x, y, 1) * 0.6)))]); B.obj({ id: 'gshard' + k, body: v, glow: [], shadow: 0 }); }
}

// ================================================================ 지형 위 소품
function tree(seed) {
  const v = new Vox(15, 15, 16), c = 7;
  v.cyl(c, c, 0, 7, 1.2, ramp(P.trunk, 0.2, 1, 0.3));
  for (let k = 0; k < 4; k++) v.ell(c + (hash3(seed, k, 1) - 0.5) * 5, c + (hash3(seed, k, 2) - 0.5) * 5, 9 + k * 1.4, 4.6 - k * 0.5, 4.6 - k * 0.5, 2.6, ramp(P.leaf, 0.1 + k * 0.12, 0.7 + k * 0.1, 0.9));
  return v;
}
// 잎 색 5가지: 보통 3 · 시든 잎(누런 갈색) · 죽어 가는 잎(잿빛 갈색). 오염이 짙은 땅일수록 뒤쪽 색을 씀
const isLeaf = (c) => c[1] > c[0] + 20;
const leafPaints = [(v) => v, (v) => v.paint((c) => (isLeaf(c) ? mul(c, 0.86) : null)), (v) => v.paint((c) => (isLeaf(c) ? mix(c, [150, 190, 60], 0.3) : null)),
  (v) => v.paint((c) => (isLeaf(c) ? mix(mul(c, 0.9), [150, 126, 48], 0.62) : null)), (v) => v.paint((c) => (isLeaf(c) ? mix(mul(c, 0.7), [92, 74, 62], 0.72) : null))];
B.obj({ id: 'tree', body: tree(1), paints: leafPaints, shadow: 9, sway: 0.25 });
B.obj({ id: 'tree2', body: tree(5), paints: leafPaints, shadow: 9, sway: 0.25 });
// 죽은 나무: 잎이 다 떨어지고 검게 마른 줄기와 가지만 남음 (오염이 가장 짙은 땅)
{
  const v = new Vox(15, 15, 15), c = 7, bark = [[44, 34, 36], [62, 48, 46], [84, 66, 58]];
  v.cyl(c, c, 0, 9, 1.2, ramp(bark, 0.2, 1, 0.3));
  for (let k = 0; k < 5; k++) {
    const an = k * 1.26 + 0.4, z0 = 5 + (k % 3) * 2, L = 4 + (k % 2) * 2;
    for (let i = 1; i <= L; i++) { v.put(Math.round(c + Math.cos(an) * i), Math.round(c + Math.sin(an) * i), z0 + Math.round(i * 0.8), bark[i >= L - 1 ? 2 : 1]); if (i === L - 2) v.put(Math.round(c + Math.cos(an + 0.9) * (i + 1)), Math.round(c + Math.sin(an + 0.9) * (i + 1)), z0 + Math.round(i * 0.8) + 1, bark[1]); }
  }
  v.put(c, c, 10, bark[1]); v.put(c, c, 11, bark[2]); v.put(c + 1, c, 12, bark[2]);
  v.put(c - 1, c + 1, 3, [86, 35, 122]); v.put(c + 1, c - 1, 6, [86, 35, 122]);   // 줄기를 타고 오른 보라색 균사
  B.obj({ id: 'treeD', body: v, shadow: 7, sway: 0.1 });
}
{
  const v = new Vox(11, 11, 5); v.ell(5, 5, 1.5, 4.5, 4.5, 3, ramp(P.leaf, 0.2, 1, 0.9)); B.obj({ id: 'bush', body: v, paints: [leafPaints[0], leafPaints[3], leafPaints[4]], shadow: 1, sway: 0.3 });
  const r = new Vox(15, 13, 7); r.ell(7, 6, 1, 6.5, 5.5, 5.5, ramp(P.rock, 0.1, 1, 0.8)); r.ell(3, 8, 0, 3, 2.6, 3, ramp(P.rock, 0, 0.8, 0.8)); B.obj({ id: 'rock', body: r, shadow: 0 });
  // 야자: 휜 줄기 끝에서 잎이 사방으로 늘어짐 (잎은 넓적한 판, 끝이 처짐)
  const p = new Vox(23, 23, 19), pc = 11; for (let z = 0; z <= 13; z++) { const ox = Math.round(Math.sin(z * 0.22) * 2); p.put(pc + ox, pc, z, P.trunk[z % 2 ? 1 : 2]); p.put(pc + ox + 1, pc, z, P.trunk[0]); }
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283 + 0.2, L = 9; for (let i = 1; i <= L; i++) { const u = i / L, x = pc + 2 + Math.cos(a) * i, y = pc + Math.sin(a) * i, z = 14 + Math.round(Math.sin(u * 2.4) * 2.4 - u * u * 3.5), wd = u < 0.75 ? 1.3 : 0.7; p.ell(x, y, z, wd, wd, 0.6, P.leaf[1 + ((i + k) % 3)]); } }
  p.ell(pc + 2, pc, 14, 1.6, 1.6, 1.2, P.trunk[1]);
  B.obj({ id: 'palm', body: p, shadow: 14, sway: 0.35 });
  // 큰 바위, 바위산 덩어리 (초원 회색 / 사막 붉은 갈색). 모서리가 깎인 덩어리 여럿을 쌓음
  const RKD = pal('#4a2a22', '#6b4034', '#8a5a44', '#a8765a', '#c8997a');
  const crag = (id, w, hh, n, seed, PR) => {
    const v = new Vox(w, w, hh), c = (w - 1) / 2;
    for (let k = 0; k < n; k++) {
      // 각진 바윗덩이: 위로 갈수록 좁아지는 다각형 기둥 (꼭대기는 한쪽으로 쏠려 비스듬함)
      const a = hash3(seed, k, 1) * 6.283, r = hash3(seed, k, 2) * w * 0.22, top = Math.max(2, Math.round(hh * (0.4 + 0.6 * hash3(seed, k, 3)) * (1 - r / w) - 1)), rad = w * (0.2 + 0.15 * hash3(seed, k, 4));
      const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r, sides = 5 + Math.floor(hash3(seed, k, 5) * 3), rot = hash3(seed, k, 6) * 6.283, lean = [(hash3(seed, k, 7) - 0.5) * rad * 0.8, (hash3(seed, k, 8) - 0.5) * rad * 0.8];
      for (let z = 0; z <= top; z++) {
        const u = z / top, rr = rad * (1 - u * 0.62) * (z % 4 === 3 ? 0.9 : 1), pts = [];
        for (let i = 0; i < sides; i++) { const q = rot + (i / sides) * 6.283, jr = rr * (0.78 + 0.44 * hash3(seed + k, i, 9)); pts.push([x + lean[0] * u + Math.cos(q) * jr, y + lean[1] * u + Math.sin(q) * jr * 0.9]); }
        v.poly(pts, z, z, ramp(PR, 0.05 + u * 0.75, 0.25 + u * 0.75, 0.9));
      }
    }
    v.top((col, x, y, z) => (hash3(x, y, seed) > 0.82 ? mul(col, 1.14) : hash3(x >> 1, y >> 1, seed + 1) < 0.14 ? mul(col, 0.78) : null));
    B.obj({ id, body: v, shadow: 0, light: 2 });
  };
  crag('rockL', 21, 9, 4, 3, P.rock); crag('crag', 27, 17, 5, 7, P.rock); crag('cragL', 35, 27, 7, 11, P.rock);
  crag('drock', 15, 6, 3, 21, RKD); crag('dcrag', 27, 16, 5, 23, RKD); crag('dcragL', 37, 28, 8, 29, RKD);
  // 선인장: 기둥과 굽은 팔 (가시는 밝은 점)
  const CA = pal('#1e4a2a', '#2f6a36', '#4a8a44', '#74ac5a');
  const cactus = (id, arms, hh) => {
    const v = new Vox(13, 13, hh + 1), c = 6;
    v.cyl(c, c, 0, hh, 1.7, ramp(CA, 0.2, 1, 0.6));
    arms.forEach(([dx, z0, len]) => { v.tube(c, c, z0, c + dx * 3.4, c, z0, 1.1, ramp(CA, 0.3, 0.9, 0.5)); v.tube(c + dx * 3.4, c, z0, c + dx * 3.4, c, z0 + len, 1.1, ramp(CA, 0.4, 1, 0.5)); });
    v.skin((x, y, z) => (hash3(x, y, z) > 0.9 ? hex('#e8e6c0') : null));
    v.put(c, c, hh, hex('#ff6a9a'));
    B.obj({ id, body: v, shadow: 0 });
  };
  cactus('cactus', [[-1, 5, 5], [1, 7, 4]], 14); cactus('cactus2', [[1, 4, 4]], 10);
  // 지상 적의 살덩이 받침, 바다 포탑이 올라탄 부유체
  const pad = new Vox(27, 27, 4); pad.cyl(13, 13, 0, 3, (u) => 12.5 - u * 4, ramp(P.flesh, 0, 0.6, 0.8), (u) => 11.5 - u * 4);
  for (let k = 0; k < 7; k++) { const a = hash3(k, 3, 9) * 6.283; pad.tube(13, 13, 1, 13 + Math.cos(a) * 12.5, 13 + Math.sin(a) * 12, 0, (t) => 1.8 - t * 1.2, ramp(P.flesh, 0.1, 0.5, 0.4)); }
  B.obj({ id: 'pad', body: pad, shadow: 0 });
  // 바다 포탑을 머리에 인 문어: 물 위로 둥근 머리가 솟고, 다리 여덟이 물결 위로 구불거림
  const raft = new Vox(37, 37, 7), rc = 18, OC = pal('#2a1240', '#45226e', '#663a9c', '#8c5cc4', '#b48ae0');
  raft.ell(rc, rc, 1, 10, 10, 5.5, ramp(OC, 0.15, 1, 0.6));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283 + 0.4; let px = rc + Math.cos(a) * 8, py = rc + Math.sin(a) * 8; for (let i = 1; i <= 9; i++) { const u = i / 9, q = a + Math.sin(i * 0.9 + k) * 0.5, nx = px + Math.cos(q) * 1.1, ny = py + Math.sin(q) * 1.1; raft.ell(nx, ny, Math.max(0, 1.2 - u * 1.2 + (i % 4 === 2 ? 1 : 0)), 1.6 - u * 0.9, 1.6 - u * 0.9, 1.1, ramp(OC, 0.2, 0.9, 0.5)); px = nx; py = ny; } }
  for (const sx of [-1, 1]) { raft.put(rc + sx * 4, rc + 8, 3, GLOW.eye); raft.put(rc + sx * 4, rc + 8, 4, GLOW.eye); }
  for (let k = 0; k < 10; k++) { const a = hash3(k, 4, 2) * 6.283, r = 3 + hash3(k, 5, 2) * 5; raft.top((col, x, y) => (Math.hypot(x - rc - Math.cos(a) * r, y - rc - Math.sin(a) * r) < 0.9 ? P.flesh[3] : null)); }
  B.obj({ id: 'raft', body: raft, glow: [GLOW.eye], shadow: 1, loop: 3, bob: (t) => Math.round(Math.sin((t / 3) * Math.PI * 2)) });
}

// ================================================================ 마디·촉수용 공 (게임이 위치를 정해 사슬처럼 늘어놓음)
// 색: 0 갑충 등딱지 · 1 살 · 2 뼈 · 3 연보라 촉수 · 4 빛나는 침 끝 · 5 모래 벌레 · 6 문어 살
const SHELLP = pal('#140a1c', '#2a1636', '#432452', '#5e3670', '#7e4e8e', '#a678b4');
const WORMP = pal('#3a2616', '#6a4a2a', '#9a7444', '#c8a060', '#ecd49a');
const KRAK = pal('#14030a', '#360816', '#5c1222', '#8a2230', '#b8403e', '#e0705a', '#ffb090');
{
  const mk = (pl) => (v) => v.paint((c, x, y, z) => pl[Math.max(0, Math.min(pl.length - 1, Math.round((c[0] / 255) * (pl.length - 1))))]);
  const v = new Vox(7, 7, 7);
  v.ell(3, 3, 3, 3, 3, 3, (x, y, z) => { const l = Math.max(0, Math.min(1, 0.2 + z / 7 * 0.75 + (hash3(x, y, z) - 0.5) * 0.15)); const g = Math.round(l * 255); return [g, g, g]; });
  const glowP = (v2) => v2.paint((c) => (c[0] > 150 ? GLOW.eyeHot : GLOW.eye));
  B.obj({ id: 'orb', body: v, paints: [mk(SHELLP), mk(P.flesh), mk(P.bone), mk(pal('#3a1a5a', '#7c45b5', '#a874dc', '#d4b0f5')), glowP, mk(WORMP), mk(KRAK), mk(pal('#5a3a10', '#a87a1c', '#f0be36', '#fff0a0')), mk(pal('#1c0a14', '#3a1424', '#5a1e30', '#7c2c3e', '#a04452', '#c46a70'))], glow: [GLOW.eye, GLOW.eyeHot], shadow: 3 });
  // 그림자 없는 구슬: 맨 위에 빈 단면을 하나 얹고 그것을 그림자 단면으로 지정 (엔진은 빈 단면이면 그림자를 안 그림).
  // 높이 뜬 촉수 마디용: 마디마다 땅에 찍히는 그림자 점줄이 촉수가 더 길게 이어진 것처럼 보이던 것을 없앰
  const vH = new Vox(7, 7, 8);
  vH.ell(3, 3, 3, 3, 3, 3, (x, y, z) => { const l = Math.max(0, Math.min(1, 0.2 + z / 7 * 0.75 + (hash3(x, y, z) - 0.5) * 0.15)); const g = Math.round(l * 255); return [g, g, g]; });
  B.obj({ id: 'orbH', body: vH, paints: [mk(SHELLP), mk(P.flesh), mk(P.bone), mk(pal('#3a1a5a', '#7c45b5', '#a874dc', '#d4b0f5')), glowP, mk(WORMP), mk(KRAK), mk(pal('#5a3a10', '#a87a1c', '#f0be36', '#fff0a0')), mk(pal('#1c0a14', '#3a1424', '#5a1e30', '#7c2c3e', '#a04452', '#c46a70'))], glow: [GLOW.eye, GLOW.eyeHot], shadow: 7 });
}

// ================================================================ 광선 갑충: 세운 딱지날개, 떠는 속날개, 부푸는 배 (배·꼬리는 따로)
{
  const body = (f) => {
    const v = new Vox(23, 25, 10), c = 11, Sh = SHELLP;
    // 다리 세 쌍: 뒤로 접혀 늘어짐
    for (const sx of [-1, 1]) for (const [y0, len] of [[15, 4], [12, 5], [9, 5]]) { v.tube(c + sx * 2, y0, 2, c + sx * (2 + len * 0.7), y0 - len * 0.6, 1, 0.5, Sh[1]); v.put(Math.round(c + sx * (2 + len * 0.7)), Math.round(y0 - len * 0.6) - 1, 0, P.bone[1]); }
    // 속날개: 얇고 밝은 막 (두 장이 번갈아 위아래)
    for (const sx of [-1, 1]) for (let k = 1; k <= 9; k++) { const z = 5 + (f ? Math.round(k * 0.35) : -Math.round(k * 0.2)); for (let w = -1; w <= 1; w++) v.put(c + sx * (2 + k), 11 - Math.round(k * 0.5) + w, Math.max(1, z), P.wing[(k + w) & 1 ? 1 : 2]); }
    // 가슴
    v.ell(c, 13, 4, 3.6, 4.2, 3.2, ramp(Sh, 0.25, 0.9, 0.4));
    for (let y = 10; y <= 16; y++) v.top((col, x, yy) => (x === c && yy === y ? Sh[5] : null));
    // 딱지날개: 경첩에서 뒤·바깥으로 치켜든 두 장
    for (const sx of [-1, 1]) for (let k = 0; k <= 6; k++) { const x = c + sx * (2.3 + k * 0.45), y = 11 - k * 0.95, z = 5 + Math.round(k * 0.5); v.ell(x, y, z, 1.6, 1.4, 0.9, ramp(Sh, 0.45, 1, 0.3)); }
    // 머리와 턱, 더듬이, 눈
    v.ell(c, 19.5, 4, 2.6, 2.6, 2.3, ramp(Sh, 0.2, 0.8, 0.4));
    for (const sx of [-1, 1]) { v.tube(c + sx * 1.3, 21.5, 3, c + sx * 2.4, 23.6, 3, 0.5, P.bone[2]); v.put(c + sx * 2, 20, 6, hex('#ffb347')); v.tube(c + sx * 1.6, 21, 6, c + sx * 4, 23, 8, 0.4, Sh[3]); }
    return v;
  };
  GIB('wasp', body(0), 6, 2);
  B.obj({ id: 'wasp', body: [body(0), body(1)], fps: 14, paints: HURT, glow: [hex('#ffb347')], shadow: 3, light: 2 });
  // 배: 모을수록 부풀고 속에서 빛이 비침 (색 1 = 빛남)
  [3.2, 4.1, 5].forEach((r, i) => {
    const s = 13, v = new Vox(s, s + 2, 11), c = 6;
    v.ell(c, 7, 5, r, r * 1.25, r, ramp(SHELLP, 0.2, 0.95, 0.4));
    for (let k = -2; k <= 2; k++) v.skin((x, y, z, col) => (y === 7 + k * 2 && z > 4 ? SHELLP[1] : null));   // 마디 줄
    const lit = (v2) => v2.skin((x, y, z, col) => { const d = Math.hypot(x - c, y - 7); return z > 5 && d < r * 0.75 ? (d < r * 0.4 ? GLOW.eyeHot : GLOW.eye) : (y & 1) && z > 3 ? hex('#8fd24a') : null; });
    B.obj({ id: 'waspAbd' + i, body: v, paints: [(q) => q, lit], glow: [GLOW.eye, GLOW.eyeHot], shadow: 3, light: 2 });
  });
}

// ================================================================ 모래바람 가오리: 날개 두 마디가 물결치는 넓은 몸 (날갯짓 6장 + 예고 + 돌진)
{
  const SAND = pal('#3a2a22', '#5e4634', '#86694a', '#b08e62', '#d6b888', '#f0dcb0');
  const STEEL = pal('#1c2029', '#343c4a', '#566274', '#8795a8', '#bccad8', '#f4f9ff');
  const pose = (f1, f2, sweep) => {
    const v = new Vox(55, 41, 17), c = 27, cy = 20, z0 = 6;
    // 날개: 안쪽 마디(길이 11) + 바깥 마디(길이 14). 각도만큼 위로 꺾이고 sweep 만큼 뒤로 젖혀짐
    for (const sx of [-1, 1]) for (let i = 0; i <= 50; i++) {
      const s = i / 2, in1 = Math.min(s, 11), out = Math.max(0, s - 11);
      const lat = 4 + Math.cos(f1) * in1 + Math.cos(f1 + f2) * out, hz = z0 + Math.sin(f1) * in1 + Math.sin(f1 + f2) * out;
      const k = s / 25, chord = 15 * (1 - k * k) + 1.5, back = sweep * s * 0.9 + k * k * 5;
      for (let j = -chord / 2; j <= chord / 2; j += 0.5) {
        const y = cy + 2 + j - back, x = c + sx * lat, edge = Math.abs(j) > chord / 2 - 1.2 || k > 0.92;
        const col = edge ? SAND[1] : SAND[2 + ((Math.round(s) + Math.round(j * 0.5)) % 3 === 0 ? 2 : Math.round(k * 1.4) + 1)];
        v.put(Math.round(x), Math.round(y), Math.round(hz), col);
        if (k < 0.5 && Math.abs(j) < chord / 2 - 2) v.put(Math.round(x), Math.round(y), Math.round(hz) - 1, SAND[1]);
      }
    }
    // 몸통: 두툼한 등줄기, 앞으로 뾰족한 머리
    v.ell(c, cy, z0, 5, 11, 3.4, ramp(SAND, 0.2, 0.9, 0.4));
    v.ell(c, cy + 9, z0, 3.4, 5, 2.6, ramp(SAND, 0.3, 0.95, 0.3));
    for (let y = cy - 8; y <= cy + 10; y++) v.top((col, x, yy) => (x === c && yy === y ? SAND[5] : null));
    for (const sx of [-1, 1]) { v.tube(c + sx * 2, cy + 12, z0, c + sx * 3.6, cy + 16, z0 - 1, 0.7, P.bone[2]); v.put(c + sx * 2, cy + 9, z0 + 3, GLOW.jet); }   // 머리 뿔, 눈
    v.tube(c, cy - 10, z0, c, cy - 16, z0, (t) => 1.6 - t, SAND[2]);   // 꼬리 뿌리
    return v;
  };
  // 머리가 쇠처럼 굳음 (돌진): 앞쪽 3분의 1이 강철색
  const steel = (v) => v.paint((col, x, y, z) => (y >= 26 + Math.abs(x - 27) * 0.5 ? STEEL[Math.max(0, Math.min(5, 1 + Math.round((col[0] + col[1] + col[2]) / 765 * 5)))] : null));
  const paints = []; for (const st of [0, 1]) for (let d = 0; d < 4; d++) paints.push((v) => { const q = HURT[d](v); return st ? steel(q) : q; });
  GIB('manta', pose(0.2, 0.1, 0), 8, 3, TORN, false, 0);
  for (let i = 0; i < 6; i++) { const ph = (i / 6) * Math.PI * 2; B.obj({ id: 'manta' + i, body: pose(0.06 + 0.36 * Math.sin(ph), 0.46 * Math.sin(ph - 1.05), 0), paints, glow: [GLOW.jet], shadow: 6, light: 2 }); }
  B.obj({ id: 'mantaW', body: pose(0.72, 0.42, -0.12), paints, glow: [GLOW.jet], shadow: 6, light: 2 });   // 예고: 날개를 V자로 치켜듦
  B.obj({ id: 'mantaD', body: pose(-0.1, 0.14, 0.3), paints, glow: [GLOW.jet], shadow: 6, light: 2 });     // 돌진: 뒤로 젖힘
}

// ================================================================ 군체 모함: 큰 갓에 출입문 넷 (닫힘·반·열림), 벌집 칸이 빛남
{
  const mk = (open) => {
    const v = new Vox(63, 51, 19), c = 31, cy = 25, A = P.alien;
    v.ell(c, cy, 3, 30, 24, 15, (x, y, z, u) => ramp(A, 0.1, 0.95, 0.6)(x, y, z, u));
    v.ell(c, cy, 0, 26, 20, 4, null, true);                       // 갓 아래는 비어 있음
    for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; for (let r = 8; r <= 29; r++) v.top((col, x, y) => (x === Math.round(c + Math.cos(a) * r) && y === Math.round(cy + Math.sin(a) * r * 0.8) ? A[1] : null)); }   // 늑골 줄무늬
    v.skin((x, y, z, col) => (z <= 4 && (x + y) % 3 === 0 ? P.bone[1] : null));   // 갓 테두리 돌기
    // 벌집 칸: 등 한가운데 빛나는 유충 방
    for (let r = -2; r <= 2; r++) for (let q = -3; q <= 3; q++) { const x = q * 3.6 + (r & 1) * 1.8, y = r * 3.1 + 1; if ((x / 11.5) ** 2 + ((y - 1) / 8.6) ** 2 > 1) continue; v.top((col, xx, yy) => (xx === Math.round(c + x) && yy === Math.round(cy + y) ? ((q + r) & 1 ? GLOW.eye : GLOW.eyeHot) : null)); }
    // 출입문 넷: 뼈 테를 두른 구멍, 열리면 속이 초록으로 빛남
    for (const [ux, uy] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) {
      const gx = c + ux * 29, gy = cy + uy * 23;
      v.ell(gx, gy, 9, 5, 4.4, 4, ramp(P.bone, 0.2, 1, 0.3));
      if (open > 0) { v.ell(gx, gy, 11, 1.4 + open * 2.2, 1.2 + open * 2, 4, null, true); v.ell(gx, gy, 7.5, 1.4 + open * 2.2, 1.2 + open * 2, 1, open > 0.6 ? GLOW.eyeHot : GLOW.eye); }
      else v.top((col, xx, yy) => (Math.abs(xx - gx) < 2.5 && Math.round(yy) === Math.round(gy) ? A[0] : null));   // 닫힌 틈
    }
    v.ell(c, cy + 17, 9, 3, 2, 1.6, GLOW.eye);                    // 앞쪽 눈 무리
    return v;
  };
  GIB('carrier', mk(0), 12, 4);
  [0, 0.5, 1].forEach((o, i) => B.obj({ id: 'carrier' + i, body: mk(o), paints: HURT, glow: [GLOW.eye, GLOW.eyeHot], shadow: 3, light: 3 }));
}

// ================================================================ 기름 풍선: 호박색 가죽 주머니가 출렁 (색 1 = 터지기 직전 달아오름)
{
  const AMB = pal('#4a1604', '#7a2c06', '#aa480a', '#d66a0e', '#f48e1c', '#ffb640', '#ffdc84');
  const mk = (f) => { const v = new Vox(15, 15, 15), c = 7; v.ell(c, c, 8, 6 + f * 0.6, 6 + f * 0.6, 6 - f * 0.5, ramp(AMB, 0.15, 1, 0.5)); v.cyl(c, c, 0, 3, (u) => 1.6 - u * 0.4, P.flesh[1]); v.skin((x, y, z) => (z === 8 && (x + y) % 4 === 0 ? AMB[1] : null)); v.put(c - 2, c - 2, 13, AMB[6]); return v; };
  const hot = (v) => v.paint((col, x, y, z) => (z > 3 ? mix(col, GLOW.jetHot, 0.55) : null));
  B.obj({ id: 'gasbag', body: [mk(0), mk(1)], fps: 3, paints: [(v) => v, hot], glow: [], shadow: 8, light: 2 });
}

// ================================================================ 따개비: 바위에 붙은 원뿔 껍데기, 꼭대기 덮개판이 벌어짐 (공명 = 푸른 울림막 / 유생 = 분홍 살)
{
  const SH = { R: pal('#2e3440', '#4a5466', '#6e7c90', '#98a8ba', '#c8d6e2'), B: pal('#54434c', '#7a6660', '#a8947c', '#dcc9a0', '#f4ead0') };
  const IN = { R: [hex('#0c3a4a'), hex('#6fe8ff'), hex('#e8ffff')], B: [hex('#3a1230'), GLOW.pink, hex('#ffd6ea')] };
  for (const kind of ['R', 'B']) [0, 0.5, 1].forEach((op, i) => {
    const v = new Vox(23, 23, 13), c = 11, S0 = SH[kind];
    v.cyl(c, c, 0, 10, (u) => 10.5 - u * 6.2, (x, y, z, u) => { const a = Math.atan2(y - c, x - c), rib = Math.round((a / 6.283) * 12 + 12) % 2; return S0[Math.max(0, Math.min(4, 1 + rib + Math.round(u * 2) + (hash3(x, y, z) > 0.8 ? -1 : 0)))]; });
    v.cyl(c, c, 8, 10, 3.6, null); v.ell(c, c, 10, 3.4, 3.4, 2.5, null, true);                      // 분화구 같은 구멍
    if (op > 0) v.ell(c, c, 8.4, 1.2 + op * 1.8, 2.6, 0.9, (x, y) => (Math.abs(x - c) < 0.8 * op + 0.4 ? IN[kind][2] : IN[kind][1]));   // 벌어진 틈 사이로 속이 비침
    for (const sx of [-1, 1]) v.box(Math.round(c + sx * (1 + op * 2.2)), c - 3, 9, Math.round(c + sx * (3 + op * 1.4)), c + 3, 10, S0[4]);   // 덮개판 두 쪽
    if (op === 0) v.top((col, x, y) => (x === c && Math.abs(y - c) <= 3 ? IN[kind][0] : null));
    for (let k = 0; k < 5; k++) { const a = k * 1.4 + 0.5; v.ell(c + Math.cos(a) * 9.5, c + Math.sin(a) * 9.5, 1, 1.8, 1.8, 1.6, kind === 'B' ? ramp(P.flesh, 0.4, 1, 0.3) : ramp(S0, 0.2, 0.8, 0.3)); }   // 밑동의 새끼·알 주머니
    if (i === 0) GIB('barn' + kind, v, 6, kind === 'R' ? 7 : 8, TORN, true, 1, true);
    B.obj({ id: 'barn' + kind + i, body: v, paints: HURT, glow: [IN[kind][1], IN[kind][2]], shadow: 1, light: 2 });
  });
  // 깨진 밑동: 껍데기 아랫부분만 남아 들쭉날쭉한 테두리 안에 어두운 속살이 보임
  for (const kind of ['R', 'B']) {
    const v = new Vox(23, 23, 7), c = 11, S0 = SH[kind];
    v.cyl(c, c, 0, 5, (u) => 10.5 - u * 3.2, (x, y, z, u) => { const a = Math.atan2(y - c, x - c), rib = Math.round((a / 6.283) * 12 + 12) % 2; return S0[Math.max(0, Math.min(4, rib + Math.round(u * 2) + (hash3(x, y, z) > 0.75 ? -1 : 0)))]; });
    v.each((x, y, z, col) => { if (!col) return; const a = Math.atan2(y - c, x - c), top = 2.2 + 2.4 * hash3(Math.round((a / 6.283) * 14 + 14), 3, 7) + 0.8 * hash3(x, y, 5); if (z > top) v.del(x, y, z); });   // 깨져 나간 테두리
    v.cyl(c, c, 1, 6, (u) => 6.4 - u * 0.6, null); v.ell(c, c, 3, 6.2, 6.2, 2.6, null, true);                // 속이 빈 그릇
    v.ell(c, c, 0.6, 6, 6, 1, (x, y) => (hash3(x, y, 9) > 0.72 ? IN[kind][0] : hash3(x, y, 4) > 0.8 ? hex('#7a1c30') : hex('#2a0c14')));   // 바닥에 남은 속살과 핏자국
    for (let k = 0; k < 5; k++) { const a = k * 1.4 + 0.5; v.ell(c + Math.cos(a) * 9.5, c + Math.sin(a) * 9.5, 1, 1.8, 1.8, 1.4, ramp(S0, 0.1, 0.6, 0.3)); }
    B.obj({ id: 'barn' + kind + 's', body: v, paints: [(q) => q], glow: [], shadow: 1 });
  }
}

// ================================================================ 거머리 촉수: 보라 살덩이 몸통(가운데 구멍) + 금빛 빨판 (촉수는 공 사슬)
{
  const LB = pal('#2a0e44', '#4a1a70', '#6a2c96', '#9048c0', '#b874e0');
  const mk = (f) => { const v = new Vox(23, 23, 10), c = 11; v.ell(c, c, 2, 9 + f, 9 + f, 6.5 + f * 0.5, ramp(LB, 0.15, 1, 0.5)); v.ell(c, c, 9, 3, 3, 3, null, true); v.ell(c, c, 6, 2.4, 2.4, 1, hex('#1c0618'));
    for (let k = 0; k < 7; k++) { const a = k * 0.9 + 0.3, r = 5.5 + (k & 1) * 2; v.top((col, x, y) => (x === Math.round(c + Math.cos(a) * r) && y === Math.round(c + Math.sin(a) * r) ? hex('#f2c23a') : null)); } return v; };
  B.obj({ id: 'leech', body: [mk(0), mk(1)], fps: 2, paints: HURT, glow: [], shadow: 2, light: 2 });
  const sv = new Vox(11, 11, 5); sv.cyl(5, 5, 0, 3, (u) => 3.2 + u * 1.4, ramp(pal('#7a5a10', '#c8941c', '#ffcc40', '#fff0a0'), 0.2, 1, 0.3)); sv.ell(5, 5, 4, 3, 3, 2.2, null, true); sv.ell(5, 5, 1.6, 2.2, 2.2, 0.8, hex('#3a0a24'));
  B.obj({ id: 'sucker', body: sv, glow: [], shadow: 1 });
}

// ================================================================ 광선 문어: 주름진 머리와 뒤로 부푼 외투막, 옆으로 꺼진 두 눈 (색 1 = 핏줄이 달아오름)
const hotVein = (v) => v.skin((x, y, z, col) => ((x * 3 + y * 5 + z * 7) % 11 === 0 || (x + y * 2) % 9 === 0 ? hex('#ff3ad8') : null));
{
  const v = new Vox(41, 49, 22), c = 20;
  v.ell(c, 20, 6, 14, 17, 13, ramp(KRAK, 0.15, 0.95, 0.5));                    // 외투막 (뒤)
  v.ell(c, 34, 5, 11, 9, 9, ramp(KRAK, 0.2, 0.9, 0.5));                        // 머리 (앞)
  for (let y = 8; y <= 36; y += 3) v.top((col, x, yy) => (yy === y && Math.abs(x - c) < 10 && (x + y) % 2 === 0 ? KRAK[2] : null));   // 주름
  for (const sx of [-1, 1]) { v.ell(c + sx * 9.5, 35, 9, 3, 3.4, 3, hex('#1c0610')); v.ell(c + sx * 10.5, 35.5, 9.5, 1.8, 2.2, 1.8, hex('#ffb347')); v.put(Math.round(c + sx * 11.6), 36, 10, hex('#1c0a04')); }   // 눈
  for (let t = -1; t <= 1.001; t += 0.125) v.top((col, x, y) => (x === Math.round(c + t * 7) && y === Math.round(41 - Math.abs(t) * 3) ? KRAK[0] : null));   // 찌푸린 이마 골
  const hurt = (d) => (q) => HURT[d](q);
  GIB('kraken', v, 10, 5, pal('#2a000c', '#8a1830', '#d03a50', '#ff8a8a'));
  B.obj({ id: 'kraken', body: v, paints: [hurt(0), hurt(1), hurt(2), hurt(3), (q) => hotVein(q), (q) => hotVein(hurt(1)(q)), (q) => hotVein(hurt(2)(q)), (q) => hotVein(hurt(3)(q))], glow: [hex('#ff3ad8'), hex('#ffb347')], shadow: 6, light: 3 });
}
// ================================================================ 대왕 광선 문어: 너울대는 치마를 두른 큰 갓 + 그 위에 얹힌 문어 몸 (색 4~7 = 분노)
{
  const BELL = pal('#3a0e40', '#6a1c66', '#8a2c82', '#b04a9e', '#d870c0', '#ff9ae0', '#ffd6f4');
  const mk = (f) => {
    const v = new Vox(87, 87, 30), c = 43;
    // 치마: 갓 가장자리의 얇은 막이 물결침
    for (let i = 0; i < 360; i++) { const a = (i / 360) * 6.283, w = Math.sin(a * 9 + f * 1.6) * 0.5 + Math.sin(a * 5 - f * 2.1) * 0.5, r1 = 36 + 4.5 * (1 + w); for (let r = 33; r <= r1; r += 0.5) v.put(Math.round(c + Math.cos(a) * r), Math.round(c + Math.sin(a) * r), 2 + Math.round(Math.max(0, w) * 1.2), r > r1 - 1 ? BELL[6] : w > 0.2 ? BELL[5] : BELL[3]); }
    v.ell(c, c, 2, 35, 35, 12, ramp(BELL, 0.1, 0.9, 0.6));
    v.ell(c, c, 0, 31, 31, 4, null, true);
    for (let k = 0; k < 16; k++) { const a = ((k + 0.5) / 16) * 6.283; for (let r = 12; r <= 34; r++) v.top((col, x, y) => (x === Math.round(c + Math.cos(a) * r) && y === Math.round(c + Math.sin(a) * r) ? BELL[1] : null)); v.put(Math.round(c + Math.cos(a) * 34), Math.round(c + Math.sin(a) * 34), 5, k & 1 ? hex('#ff3ad8') : BELL[6]); }
    // 갓 속의 말굽 장기 넷 (등으로 비침)
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2, ox = c + Math.cos(a) * 23, oy = c + Math.sin(a) * 23; for (let j = 0; j < 14; j++) { const t = -2.2 + j * (4.4 / 13); v.top((col, x, y) => (x === Math.round(ox + Math.cos(a + Math.PI + t) * 5.5) && y === Math.round(oy + Math.sin(a + Math.PI + t) * 5.5) ? hex('#ff3ad8') : null)); } }
    // 문어 몸: 머리는 앞(+y), 외투막은 뒤로 솟음
    v.ell(c, c - 9, 14, 11, 19, 12, ramp(KRAK, 0.15, 0.95, 0.5));
    v.ell(c, c + 12, 13, 9, 9, 8, ramp(KRAK, 0.2, 0.9, 0.5));
    for (let y = c - 24; y <= c + 14; y += 3) v.top((col, x, yy) => (yy === y && Math.abs(x - c) < 8 && (x + y) % 2 === 0 ? KRAK[2] : null));
    for (let k = 0; k < 9; k++) v.top((col, x, y) => (x === c && y === Math.round(c + 6 - k * 4.6) ? (k & 1 ? hex('#ff3ad8') : hex('#ffd6f4')) : null));   // 등줄기 발광점
    for (const sx of [-1, 1]) { v.ell(c + sx * 8, c + 14, 16, 2.6, 3, 2.6, hex('#1c0610')); v.ell(c + sx * 9, c + 14.5, 16.5, 1.6, 2, 1.6, hex('#ffb347')); }
    return v;
  };
  const rage = (v) => v.paint((col) => mix(col, hex('#ff2040'), 0.22));
  const paints = []; for (const r of [0, 1]) for (let d = 0; d < 4; d++) paints.push((v) => { const q = HURT[d](v); return r ? rage(q) : q; });
  GIB('k2', mk(0), 16, 6, pal('#2a000c', '#8a1830', '#d03a50', '#ff8a8a'));
  B.obj({ id: 'k2', body: [mk(0), mk(1), mk(2), mk(3)], fps: 5, paints, glow: [hex('#ff3ad8'), hex('#ffd6f4'), hex('#ffb347')], shadow: 2, light: 3 });
}

// ================================================================ 모래 잠행충: 삽처럼 넓적한 머리 방패 · 기와처럼 겹친 등판 · 노 젓는 옆지느러미 · 갈라진 꼬리. 턱과 지느러미는 따로 움직임
// 몸은 솟구칠 때 기수를 들고 파고들 때 숙이므로 -24..24도의 다섯 자세로 빚음 (화면은 위에서 내려다보므로 자세마다 겉모습이 다름)
{
  const CH = pal('#1a0b12', '#34131c', '#571f27', '#7e3331', '#a94f3b', '#d07a50'), RIM = pal('#7c4a35', '#c08a5a', '#ecca94', '#fff0cc'), SEAM = [hex('#8a1c78'), hex('#ff52d2'), hex('#ffc4f0')], DUSTC = pal('#c98f52', '#e8b874');
  const pitch = (src, deg) => {   // 몸 한가운데를 축으로 앞(+y)을 deg 만큼 듦
    if (!deg) return src;
    const th = (deg * Math.PI) / 180, co = Math.cos(th), si = Math.sin(th), D = Math.ceil(src.h * Math.abs(si) + src.d * co) + 1, o = new Vox(src.w, src.h, D), cy = (src.h - 1) / 2, cz = (src.d - 1) / 2, oz = (D - 1) / 2;
    for (let z = 0; z < D; z++) for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const dy = y - cy, dz = z - oz;
      for (const k of [0, 0.35, -0.35]) { const q = src.get(x, Math.round(cy + dy * co + dz * si + k), Math.round(cz - dy * si + dz * co)); if (q) { o.put(x, y, z, q); break; } }
    }
    return o;
  };
  // 겹친 등판 하나. 뒤쪽 가장자리가 들려 다음 마디를 덮음. R: 옆 반폭, L: 길이, H: 높이
  const plate = (R, L, H, sd, tail) => {
    const w = Math.ceil(R) * 2 + 7, v = new Vox(w, L + 6, H + 6), c = (w - 1) / 2, y0 = 3;
    for (let y = 0; y < L; y++) {
      const t = y / (L - 1), hw = tail ? R * (0.3 + 0.7 * Math.pow(t, 0.7)) : R * (0.94 - 0.16 * Math.pow(Math.max(0, t - 0.45) / 0.55, 2)), top = tail ? H * (0.45 + 0.4 * t) : H * (0.98 - 0.2 * t);   // t 0 뒤 가장자리 → 1 앞
      for (let x = Math.ceil(c - hw); x <= c + hw; x++) {
        const u = (x - c) / hw, au = Math.abs(u), notch = (au > 0.45 ? (1 - Math.abs(au - 0.72) / 0.28) * 2.2 : 0); if (y < 2.4 - notch && !tail) continue;   // 뒤 가장자리: 양옆이 뒤로 뾰족
        const lobe = au < 0.36 ? 1 : au < 0.44 ? 0.9 : 0.95, zt = top * Math.sqrt(1 - 0.86 * u * u) * lobe + (au < 0.09 ? 1.1 : 0), zb = H * 0.12 + H * 0.3 * u * u;
        for (let z = Math.floor(zb); z <= zt; z++) {
          const skin = z > zt - 2.6, n = hash3(x, y, sd * 31);
          let k = skin ? 4.5 - 3.4 * au * au + (n - 0.5) * 0.25 - 1.3 * t : 0.6 + 1.6 * (z / H); if (skin && au > 0.36 && au < 0.46) k -= 1.8; else if (skin && au >= 0.46 && au < 0.54) k += 0.8;   // 세 갈래로 나뉘는 골
          if (!tail && skin) { const e = y - (2.4 - notch); if (e < 2.4) { v.put(x, y + y0, z, RIM[e < 1.2 ? (au < 0.7 ? 2 : 1) : 0]); continue; } if (e < 4.6) k -= 1.5; }
          if (skin && au < 0.13) { v.put(x, y + y0, z, RIM[(y + sd) % 5 < 2 ? 3 : (y + sd) % 5 < 4 ? 1 : 0]); continue; }   // 등마루의 뼈 돌기
          if (!tail && y > L * 0.55 && y < L * 0.55 + 2 && au > 0.14 && au < 0.66 && skin) { v.put(x, y + y0, z, SEAM[0]); continue; }   // 판 사이로 비치는 자홍빛
          if (skin && n > 0.965 && au > 0.15) { v.put(x, y + y0, z, DUSTC[0]); continue; }   // 등에 얹힌 모래
          v.put(x, y + y0, z, CH[Math.max(0, Math.min(5, Math.round(k)))]);
        }
      }
    }
    return v;
  };
  const segA = plate(12.5, 21, 13, 1), segB = plate(10, 20, 11, 2);
  const tail = plate(7.5, 17, 8, 3, true); { const o = new Vox(tail.w, tail.h + 10, tail.d); o.add(tail, 0, 10, 0); const c = (tail.w - 1) / 2; for (const sx of [-1, 1]) { o.tube(c + sx * 1, 14, 4, c + sx * 5.5, 5, 4, (t) => 2 - t * 0.7, (x, y, z) => CH[z > 4 ? 4 : 2]); o.tube(c + sx * 5.5, 5, 4, c + sx * 4, 0, 4, (t) => 1.3 - t * 0.8, RIM[2]); } tail.v = o.v; tail.h = o.h; }
  // 머리: 앞이 넓적한 삽 모양 방패. 가장자리는 뼈빛, 옆에 비스듬한 눈 틈 세 쌍, 방패 밑 앞쪽에 목구멍
  const head = (() => {
    const W = 33, L = 35, v = new Vox(W, L, 19), c = 16;
    for (let y = 0; y < 30; y++) {
      const t = y / 29, hw = t < 0.12 ? 10 + t * 25 : t < 0.5 ? 13 + (t - 0.12) * 7 : 15.7 * Math.pow(Math.max(0, 1 - Math.pow((t - 0.5) / 0.52, 2.3)), 0.62), ht = 12.5 - 7.5 * Math.pow(t, 1.7);
      for (let x = Math.ceil(c - hw); x <= c + hw; x++) {
        const u = (x - c) / Math.max(hw, 1), au = Math.abs(u); if (t < 0.12 && au > 0.55 && y < (au - 0.55) * -6 + 3) continue;
        const zt = 1.5 + ht * Math.sqrt(1 - 0.8 * u * u) + (au < 0.08 && t < 0.8 ? 1.4 : 0), zb = 2 + 2.5 * au;
        for (let z = Math.floor(zb); z <= zt; z++) {
          const skin = z > zt - 2.4, n = hash3(x, y, 97), arc = (t + 0.16 * u * u) * 4.2, f = arc - Math.floor(arc);   // 앞으로 휘어 겹친 골
          let k = skin ? 4.2 - 2.6 * au * au + (n - 0.5) * 0.2 + (f < 0.3 ? -2.4 : f < 0.56 ? 1 : -0.7 * f) : 0.6 + 1.5 * (z / 14);
          const edge = au > 0.87 || t > 0.92; if (skin && edge) { v.put(x, y + 2, z, RIM[n > 0.6 ? 2 : 1]); continue; }
          if (skin && au < 0.09) { v.put(x, y + 2, z, RIM[y % 5 < 2 ? 3 : y % 5 < 4 ? 2 : 0]); continue; }
          if (skin && n > 0.97) { v.put(x, y + 2, z, DUSTC[0]); continue; }
          v.put(x, y + 2, z, CH[Math.max(0, Math.min(5, Math.round(k)))]);
        }
      }
    }
    for (const sx of [-1, 1]) for (let e = 0; e < 2; e++) { const ex = c + sx * (6.5 + e * 3), ey = 22.5 - e * 7; v.top((col, x, y, z) => { const dx = (x - ex) * sx, dy = y - ey - dx * 0.5; return Math.abs(dy) < 2.6 && dx > -3 && dx < 4 ? CH[0] : null; }); v.top((col, x, y, z) => { const dx = (x - ex) * sx, dy = y - ey - dx * 0.5; return Math.abs(dy) < 1.3 && dx > -2 && dx < 3 ? SEAM[Math.abs(dx - 0.5) < 1.1 ? 2 : 1] : null; }); }
    return v;
  })();
  const maw = new Vox(17, 13, 9); maw.ell(8, 6, 4, 7.5, 5.5, 4, (x, y, z) => CH[z > 5 ? 1 : 0]); maw.ell(8, 7.5, 6, 5.5, 4, 3, (x, y, z) => { const r = Math.hypot((x - 8) / 5.5, (y - 7.5) / 4); return r < 0.28 ? SEAM[2] : r < 0.5 ? SEAM[1] : r < 0.75 ? SEAM[0] : CH[1]; });
  for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283; for (let q = 0; q < 3; q++) maw.put(Math.round(8 + Math.cos(a) * (6.4 - q)), Math.round(7.2 + Math.sin(a) * (4.8 - q * 0.8)), 7 + (q > 0), RIM[3 - (q === 0)]); }   // 목구멍 둘레의 이빨
  const POSE = [-24, -12, 0, 12, 24];
  for (const [id, m] of [['wormH', head], ['wormA', segA], ['wormBd', segB], ['wormTl', tail]]) for (let i = 0; i < 5; i++) { if (id === 'wormTl' && (i === 1 || i === 3)) continue; B.obj({ id: id + i, body: pitch(m, POSE[i]), glow: [SEAM[1], SEAM[2]], light: 2 }); }
  B.obj({ id: 'wormMaw', body: maw, glow: [SEAM[1], SEAM[2]], light: 4 });
  // 턱 낫과 옆지느러미: 밑동이 단면 한가운데라 그 자리를 축으로 돌아감
  const mir = (v) => { const o = new Vox(v.w, v.h, v.d); v.each((x, y, z, c) => { if (c) o.put(v.w - 1 - x, y, z, c); }); return o; };
  const jaw = new Vox(17, 31, 6); jaw.tube(8, 14, 2.5, 12, 21, 2.5, (t) => 2.6 - t * 0.6, (x, y, z) => CH[z > 3 ? 4 : z > 1 ? 3 : 1]); jaw.tube(12, 21, 2.5, 7, 29, 2, (t) => 2 - t * 1.5, (x, y, z, t) => RIM[t > 0.5 ? 3 : z > 2 ? 2 : 1]); for (const [x, y] of [[9, 20], [8, 24]]) jaw.tube(x + 2, y, 2, x - 0.5, y + 1, 2, (t) => 1 - t * 0.6, RIM[2]);
  const fin = new Vox(31, 27, 4); for (let i = 0; i <= 13; i++) { const x = 15 + i, y1 = 15 - i * 0.55, y0 = 12 - i * 0.95 + (i % 3 === 2 ? 1.6 : 0); for (let y = Math.round(y0); y <= y1; y++) for (let z = 1; z <= (i < 7 ? 2 : 1); z++) fin.put(x, y, z, y >= y1 - 1 ? CH[4] : y <= y0 + 1 ? RIM[i % 3 === 0 ? 2 : 1] : CH[i % 3 === 1 ? 2 : 3]); }
  B.obj({ id: 'wormJawR', body: jaw, glow: [] }); B.obj({ id: 'wormJawL', body: mir(jaw), glow: [] }); B.obj({ id: 'wormFinR', body: fin, glow: [] }); B.obj({ id: 'wormFinL', body: mir(fin), glow: [] });
  GIB('wormB', segA, 3, 9, TORN, true, 0, true); GIB('wormC', segB, 3, 10, TORN, true, 0, true); GIB('wormT', tail, 2, 11, TORN, true, 0, true); GIB('wormH', head, 4, 12, TORN, true, 0, true);
  // 파헤쳐져 튀는 모래 덩이 (젖은 속모래라 조금 어두움)
  for (let k = 0; k < 3; k++) { const n = 5 + k * 2, m = (n - 1) / 2, q = new Vox(n, n, n - 1); const sandy = (x, y, z, u) => (hash3(x, y, z + k * 7) < 0.12 ? null : pal('#9c5a34', '#cd8a4c', '#edb870', '#ffdfa4')[Math.max(0, Math.min(3, Math.round(u * 3.2 + (hash3(x, y, z) - 0.6))))]); q.ell(m - 0.6, m - 0.4, m * 0.7, m * 0.8, m * 0.62, m * 0.7, sandy); q.ell(m + m * 0.35, m + m * 0.3, m * 0.8, m * 0.6, m * 0.68, m * 0.55, sandy); B.obj({ id: 'wclod' + k, body: q, glow: [] }); }
}

// ================================================================ 유정 진드기: 땅에 박은 다리 8개 · 살 몸통 · 호박색 기름 주머니 · 좌우로 열리는 뼈 껍질 · 뼈 가면 머리 (색 1 = 불탄 시체)
{
  const BN = pal('#2e2228', '#4c3c3a', '#70594c', '#977f66', '#bda888', '#dccbaa', '#f2e8cc');
  const FL = pal('#1c0a14', '#3a1424', '#5a1e30', '#7c2c3e', '#a04452', '#c46a70');
  const AMB = pal('#4a1604', '#7a2c06', '#aa480a', '#d66a0e', '#f48e1c', '#ffb640', '#ffdc84');
  const burnt = (v) => v.paint((col) => { const g = Math.round((col[0] + col[1] + col[2]) / 3 * 0.28); return [g + 8, g + 4, g + 4]; });
  const two = [(v) => v, burnt];
  // 다리: 허벅지(살) → 무릎 뼈판 → 정강이 → 발톱
  { const R = 100, v = new Vox(R * 2 + 1, R * 2 + 1, 18), c = R;
    for (const sg of [-1, 1]) for (const [a0, len, kb] of [[-64, 96, -10], [-24, 100, -6], [16, 98, 6], [50, 90, 12]]) {
      const a = ((sg > 0 ? a0 : 180 - a0) * Math.PI) / 180, ak = a + (sg * kb * Math.PI) / 180;
      const ax = c + Math.cos(a) * 30, ay = c + Math.sin(a) * 30, kx = c + Math.cos(ak) * 62, ky = c + Math.sin(ak) * 62, fx = c + Math.cos(a) * len, fy = c + Math.sin(a) * len;
      v.tube(ax, ay, 8, kx, ky, 14, (t) => 5 - t * 1.2, ramp(FL, 0.2, 0.9, 0.4));
      v.tube(kx, ky, 14, fx, fy, 1, (t) => 3.6 - t * 2.2, ramp(BN, 0.2, 0.9, 0.3));
      v.ell(kx, ky, 14.5, 4.6, 4.6, 3, ramp(BN, 0.5, 1, 0.2)); v.ell(fx, fy, 1, 2.2, 2.2, 1.6, BN[6]);
    }
    B.obj({ id: 'tickLegs', body: v, paints: two, glow: [], shadow: 12, light: 3 }); }
  // 몸통
  { const v = new Vox(97, 113, 22), c = 48; v.ell(c, 56, 4, 46, 54, 16, ramp(FL, 0.15, 0.9, 0.6)); for (let y = 10; y < 104; y += 6) v.top((col, x, yy) => (yy === y && (x + y) % 3 ? FL[1] : null));
    B.obj({ id: 'tickBody', body: v, paints: two, glow: [], shadow: 3, light: 3 }); }
  // 기름 주머니
  { const v = new Vox(77, 77, 34), c = 38; v.ell(c, c, 6, 37, 37, 26, (x, y, z, u) => AMB[Math.max(0, Math.min(6, Math.round(1 + u * 4.4 + (hash3(x >> 1, y >> 1, z) - 0.5) * 1.2)))]);
    for (let k = 0; k < 9; k++) v.top((col, x, y) => (Math.hypot(x - (c - 12 + (k % 3) * 3), y - (c - 14 + Math.floor(k / 3) * 3)) < 1.2 ? AMB[6] : null));   // 윤기
    B.obj({ id: 'tickSac', body: v, glow: [], shadow: 6, light: 3 }); }
  // 뼈 껍질 반쪽 (왼쪽 / 오른쪽): 이음매 쪽이 톱니
  for (const side of [0, 1]) { const R = 56, v = new Vox(R + 1, R * 2 + 1, 38), c = R;
    for (let z = 0; z < 38; z++) for (let y = 0; y <= R * 2; y++) for (let x = 0; x <= R; x++) {
      const wx = side ? x : x - R, dx = wx / R, dy = (y - c) / R, dz = z / 36, d = dx * dx + dy * dy + dz * dz;
      if (d > 1 || d < 0.83) continue;
      if (Math.abs(wx) < 2 && ((y >> 2) & 1)) continue;   // 톱니 이음매
      const rib = Math.round(Math.atan2(dy, Math.abs(dx) + 0.3) * 7 + 20) % 2;
      v.put(x, y, z, BN[Math.max(0, Math.min(6, 1 + rib + Math.round(dz * 3.4 + (hash3(x >> 1, y >> 1, z) - 0.5))))]);
    }
    B.obj({ id: 'tickShell' + side, body: v, paints: two, glow: [], shadow: 2, light: 3 }); }
  // 머리: 뼈 가면에 붉은 눈 셋
  { const v = new Vox(43, 39, 20), c = 21; v.ell(c, 18, 4, 19, 17, 13, ramp(BN, 0.2, 1, 0.5)); v.ell(c, 30, 3, 10, 8, 8, ramp(BN, 0.1, 0.8, 0.4));
    for (const [ex, ey] of [[-8, 22], [8, 22], [0, 27]]) { v.ell(c + ex, ey, 12, 3, 3, 3, hex('#1c0a04')); v.ell(c + ex, ey + 0.5, 12.5, 1.8, 1.8, 1.8, GLOW.red); }
    for (let x = c - 14; x <= c + 14; x += 4) v.top((col, xx, y) => (xx === x && y < 20 ? BN[2] : null));
    B.obj({ id: 'tickHead', body: v, paints: two, glow: [GLOW.red], shadow: 4, light: 3 }); }
}

// ================================================================ 사막에 묻힌 마을·시가지의 흔적 (스테이지 4)
// 모형은 "온전한 건물"을 빚은 뒤 아래쪽 몇 층을 잘라 내(모래에 묻힌 만큼) 여러 단계로 내보냅니다. 발치에는 바람에 쌓인 모래.
{
  const WL = pal('#5c4e42', '#7c6c5c', '#b4a288', '#dccdb0'), HOLE = hex('#2c201e'), WIN = hex('#3a3236'), FLOOR = hex('#4e4038');
  const SAND = pal('#bf7444', '#e2a05c', '#efb672', '#f7cb8c');
  const ROOF = [pal('#8d8474', '#b9ae9a', '#dad0bc'), pal('#6a6662', '#8c8880', '#aeaaa0'), pal('#6f8480', '#93a8a2', '#b9cac2'), pal('#8a6048', '#ae7c5c', '#cf9e7a')];
  const TILE = [pal('#5e2c22', '#8a4430', '#b05e40', '#d48a60'), pal('#3c4450', '#566270', '#74808e', '#9aa6b0'), pal('#4c5038', '#6c7250', '#8c9468', '#b0b88a')];
  const RUB = pal('#4c4442', '#746a64', '#a0958a', '#cdc1ae'), CARC = pal('#8a4a2c', '#97a6aa', '#cfc8b8', '#56646c', '#a8823e'), METAL = pal('#5e3c2c', '#8e5c40', '#c08a62');
  const ASPH = pal('#39353a', '#4b4548', '#5f5753'), LINE = hex('#a2957c');
  const M = 1;                                                         // 둘레 여백
  const wave = (x, y, s) => 0.5 + 0.27 * Math.sin(x * 0.37 + s * 1.3) + 0.23 * Math.sin(y * 0.43 + x * 0.11 + s * 2.1);   // 느리게 변하는 값 0..1
  const sandAt = (x, y, z) => SAND[Math.max(0, Math.min(3, 1 + z + (hash3(x, y, 41) > 0.62 ? 1 : 0) - (hash3(x >> 1, y >> 1, 42) < 0.22 ? 1 : 0)))];
  // 아래 n 층을 잘라 냄 (모래에 묻힘)
  const sink = (v, n) => { const o = new Vox(v.w, v.h, Math.max(1, v.d - n)); v.each((x, y, z, c) => { if (c && z >= n) o.put(x, y, z - n, c); }); return o; };
  // (발치에 모래를 쌓지는 않음: 엔진이 오브젝트 둘레에 외곽선을 그리므로 모래까지 건물 윤곽처럼 보임. 모래는 지붕·바닥 위에만 얹음)
  const drift = (v) => v;
  // ---- 지붕 없는 집: 벽만 남음 (윗선이 들쭉날쭉, 한쪽은 무너짐)
  const wallHouse = (a, b, H, seed) => {
    const v = new Vox(2 * a + 1 + 2 * M, 2 * b + 1 + 2 * M, H), x0 = M, x1 = M + 2 * a, y0 = M, y1 = M + 2 * b;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const edge = x === x0 || x === x1 || y === y0 || y === y1, mid = x === x0 + Math.round(a * 1.1) && y > y0 + 2;   // 바깥벽 / 칸막이벽
      if (!edge && !mid) { v.put(x, y, 0, hash3(x, y, seed) > 0.86 ? RUB[1 + Math.floor(hash3(x, y, seed + 1) * 3)] : wave(x, y, seed + 5) > 0.62 ? sandAt(x, y, 0) : FLOOR); continue; }
      const t = wave(x * 1.7, y * 1.7, seed + 2), fall = t > 0.74 ? 0 : t > 0.64 ? 1 : H - (hash3(x, y, seed + 3) < 0.4 ? 1 : 0) - (hash3(x >> 1, y >> 1, seed + 4) < 0.25 ? 1 : 0) - (mid ? 1 : 0);
      for (let z = 0; z < fall; z++) {
        const win = edge && z >= 2 && z <= 3 && H >= 5 && ((x === x0 || x === x1) ? (y - y0) % 4 === 2 : (x - x0) % 4 === 2);
        if (!win) v.put(x, y, z, z === fall - 1 ? WL[hash3(x, y, seed + 6) > 0.5 ? 3 : 2] : WL[z < 2 ? 1 : 2]);
      }
      if (fall <= 1 && hash3(x, y, seed + 7) > 0.4) v.put(x + (hash3(x, y, 8) > 0.5 ? 1 : -1), y + (hash3(x, y, 9) > 0.5 ? 1 : -1), 0, RUB[1 + Math.floor(hash3(x, y, seed + 9) * 3)]);
    }
    for (let i = 0; i < 2; i++) for (let z = 0; z < 3; z++) v.del(x0 + a - 1 + i, y1, z);   // 문 자리
    return v;
  };
  // ---- 맞배지붕 집: 기와가 군데군데 빠지고 한쪽이 뚫림
  const gableHouse = (a, b, k, seed) => {
    const WH = 3, top = WH + Math.ceil((b + 1) * 0.55) + 1, v = new Vox(2 * a + 3 + 2 * M, 2 * b + 3 + 2 * M, top);
    const x0 = M + 1, x1 = x0 + 2 * a, y0 = M + 1, y1 = y0 + 2 * b, cy = y0 + b, T = TILE[k], hx = x0 + a + Math.round((hash3(seed, 1, 1) - 0.5) * a), hy = cy + (hash3(seed, 2, 1) > 0.5 ? 2 : -2);
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      const inside = x >= x0 && x <= x1 && y >= y0 && y <= y1, zr = WH + Math.floor((b + 1 - Math.abs(y - cy)) * 0.55), end = x === x0 || x === x1;
      if (inside) for (let z = 0; z < zr; z++) v.put(x, y, z, (end || y === y0 || y === y1) ? WL[z < 1 ? 1 : end && z >= WH ? 3 : 2] : HOLE);
      const gone = a > 8 && Math.hypot(x - hx, (y - hy) * 1.3) < 1.5 + hash3(x, y, seed) * 0.9;
      if (gone) { if (inside && (x - x0) % 3 === 1) v.put(x, y, zr - 1, hex('#6a5038')); continue; }   // 뚫린 자리: 서까래가 보임
      let c = y === cy ? T[3] : y < cy ? T[2] : T[1];
      if (hash3(x, y, seed + 2) < 0.05) c = T[0]; else if (x % 4 === 0 && y !== cy) c = mul(c, 0.9); else if (Math.abs(y - cy) > b - 1 && hash3(x >> 1, y, seed + 3) < 0.45) c = mix(c, SAND[2], 0.6);
      if (inside || !end) v.put(x, y, zr, c);
    }
    return v;
  };
  // ---- 평지붕 건물: 창 줄, 옥상 난간·설비, 무너져 뚫린 자리
  const flatBldg = (a, b, H, k, seed) => {
    const v = new Vox(2 * a + 1 + 2 * M, 2 * b + 1 + 2 * M, H + 3), x0 = M, x1 = M + 2 * a, y0 = M, y1 = M + 2 * b, R = ROOF[k];
    const hx = x0 + a + (hash3(seed, 3, 1) - 0.5) * a * 1.2, hy = y0 + b + (hash3(seed, 4, 1) - 0.5) * b * 1.2, hr = hash3(seed, 10, 1) < 0.42 ? 0.01 : Math.min(a, b) * (0.36 + hash3(seed, 5, 1) * 0.3);   // 절반쯤은 지붕이 멀쩡함
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ex = x === x0 || x === x1, ey = y === y0 || y === y1, edge = ex || ey;
      const hd = Math.hypot(x - hx, y - hy) / hr + (hash3(x, y, seed) - 0.5) * 0.35, cut = hd < 1 ? Math.min(H, hd < 0.6 ? 4 : 2) : 0;   // 뚫린 자리는 몇 층 내려앉음
      for (let z = 0; z < H - cut; z++) {
        let c = HOLE;
        if (edge) { const win = z % 3 === 1 && z < H - 1 && !(ex && ey) && (ex ? (y - y0) % 3 !== 0 : (x - x0) % 3 !== 0); c = win ? (hash3(x, y + z, seed + 1) > 0.8 ? HOLE : WIN) : WL[z < 2 ? 1 : hash3(x + z, y, seed + 2) > 0.85 ? 1 : 2]; }
        if (z === H - cut - 1) c = cut ? (hash3(x, y, seed + 3) > 0.7 ? RUB[1 + Math.floor(hash3(x, y, seed + 4) * 3)] : HOLE) : R[hash3(x >> 1, y >> 1, seed + 5) < 0.2 ? 0 : hash3(x, y, seed + 6) > 0.85 ? 2 : 1];
        v.put(x, y, z, c);
      }
      if (edge && !cut && hash3(x >> 1, y >> 1, seed + 7) > 0.12) v.put(x, y, H, R[2]);   // 난간 (군데군데 떨어져 나감)
    }
    // 옥상: 계단실, 실외기, 환기통. 낮게 남은(거의 묻힌) 건물은 옥상에 모래가 얹힘
    const free = (x, y) => Math.hypot(x - hx, y - hy) / hr > 1.35;
    const bx = x0 + 2 + Math.floor(hash3(seed, 6, 1) * (2 * a - 7)), by = y0 + 2 + Math.floor(hash3(seed, 7, 1) * (2 * b - 6));
    if (free(bx + 2, by + 1)) { v.box(bx, by, H, bx + 3, by + 2, H + 1, WL[2]); v.box(bx, by, H + 2, bx + 3, by + 2, H + 2, R[2]); v.put(bx + 1, by + 2, H, HOLE); }
    for (let i = 0; i < 3; i++) { const ux = x0 + 2 + Math.floor(hash3(seed, 8, i) * (2 * a - 4)), uy = y0 + 2 + Math.floor(hash3(seed, 9, i) * (2 * b - 4)); if (free(ux, uy) && !v.get(ux, uy, H)) { v.box(ux, uy, H, ux + 1, uy + 1, H, METAL[1 + (i % 2)]); v.put(ux, uy, H, METAL[0]); } }
    if (H <= 4) for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) if (wave(x, y, seed + 9) > 0.6 && v.get(x, y, H - 1) && !v.get(x, y, H)) v.put(x, y, H - 1, sandAt(x, y, 1));
    return v;
  };
  // ---- 뼈대만 남은 건물: 기둥과 층 바닥 (위층일수록 많이 떨어져 나감)
  const frameBldg = (a, b, H, seed) => {
    const v = new Vox(2 * a + 1 + 2 * M, 2 * b + 1 + 2 * M, H), x0 = M, y0 = M, nx = Math.round((2 * a) / 5), ny = Math.round((2 * b) / 5), gx = (i) => x0 + Math.round((i * 2 * a) / nx), gy = (j) => y0 + Math.round((j * 2 * b) / ny);
    const G0 = ROOF[1];
    for (let y = y0; y <= y0 + 2 * b; y++) for (let x = x0; x <= x0 + 2 * a; x++) v.put(x, y, 0, wave(x, y, seed + 30) > 0.62 ? sandAt(x, y, 0) : hash3(x, y, seed + 31) > 0.8 ? RUB[1] : hash3(x >> 1, y >> 1, seed + 32) > 0.5 ? FLOOR : mul(FLOOR, 0.82));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const top = hash3(i, j, seed) < 0.2 ? Math.floor(H * (0.3 + hash3(i, j, seed + 1) * 0.4)) : H - (hash3(i, j, seed + 2) < 0.3 ? 1 : 0);
      for (let z = 0; z < top; z++) v.put(gx(i), gy(j), z, WL[z < 2 ? 1 : 2]);
    }
    for (let z = 5; z < H; z += 6) {
      const lvl = (z + 1) / H, keep = 0.72 - lvl * 0.34;
      for (let y = y0; y <= y0 + 2 * b; y++) for (let x = x0; x <= x0 + 2 * a; x++) {
        const beam = (x - x0) % 1 === 0 && (y === y0 || y === y0 + 2 * b || x === x0 || x === x0 + 2 * a);
        if (!v.get(x, y, z - 1) && !beam && wave(x * 1.3, y * 1.3, seed + z) + (hash3(x, y, seed + z) - 0.5) * 0.2 > keep) continue;
        if (beam && wave(x * 2.1, y * 2.1, seed + z + 3) > 0.8) continue;
        v.put(x, y, z, beam ? WL[2] : G0[hash3(x >> 1, y >> 1, seed + z) < 0.25 ? 0 : hash3(x, y, seed + z + 1) > 0.8 ? 2 : 1]);
      }
    }
    for (let i = 0; i < a * b * 0.35; i++) { const x = x0 + Math.floor(hash3(i, 1, seed) * 2 * a), y = y0 + Math.floor(hash3(i, 2, seed) * 2 * b); v.put(x, y, 0, RUB[1 + Math.floor(hash3(i, 3, seed) * 3)]); if (hash3(i, 4, seed) > 0.7) v.put(x, y, 1, RUB[2]); }
    return v;
  };
  // ---- 무너진 더미
  const rubble = (r, seed) => {
    const v = new Vox(2 * r + 1, 2 * r + 1, 6), c = r;
    for (let i = 0; i < r * 2.2; i++) {
      const an = hash3(i, 1, seed) * 6.283, d = Math.sqrt(hash3(i, 2, seed)) * (r - 3), x = Math.round(c + Math.cos(an) * d), y = Math.round(c + Math.sin(an) * d * 0.85);
      const w = 1 + Math.floor(hash3(i, 3, seed) * 3), h = 1 + Math.floor(hash3(i, 4, seed) * 2), t = Math.max(0, Math.round((1 - d / r) * 3.4 - hash3(i, 5, seed) * 1.5)), col = RUB[1 + Math.floor(hash3(i, 6, seed) * 3)];
      v.box(x - w, y - h, 0, x + w, y + h, t, (px, py, z, u) => (z === t ? col : mul(col, 0.8)));
      if (hash3(i, 7, seed) > 0.72) { v.put(x + w, y, t + 1, METAL[0]); v.put(x + w + 1, y, t + 2, METAL[0]); }   // 튀어나온 철근
    }
    v.top((col, x, y, z) => (wave(x, y, seed) > 0.72 && z < 2 ? sandAt(x, y, 1) : hash3(x, y, seed + 8) > 0.9 ? RUB[0] : null));
    return v;
  };
  // ---- 물탱크: 다리 넷 위의 녹슨 통
  const tank = () => {
    const v = new Vox(11 + 2 * M, 11 + 2 * M, 9), c = 5 + M;
    for (const [dx, dy] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) for (let z = 0; z < 3; z++) v.put(c + dx, c + dy, z, METAL[0]);
    v.cyl(c, c, 3, 7, 4.3, (x, y, z) => (hash3(x, z, 5) > 0.8 ? METAL[0] : z % 2 ? METAL[1] : METAL[2]));
    v.cyl(c, c, 8, 8, 3.4, METAL[2]); v.put(c + 1, c - 1, 8, HOLE); v.put(c, c, 8, hex('#e0b48c'));
    for (let z = 0; z < 8; z++) v.put(c + 5, c, z, z % 2 ? METAL[0] : hex('#8a8078'));   // 사다리
    return v;
  };
  // ---- 버려진 차
  const car = (k) => {
    const v = new Vox(11, 7, 3), col = CARC[k];
    v.box(3, 2, 0, 7, 4, 0, (x, y) => (hash3(x, y, k) > 0.8 ? METAL[0] : mul(col, 0.8)));
    v.box(4, 2, 1, 6, 4, 1, (x, y) => (x === 4 || x === 6 ? hex('#2a2c34') : hash3(x, y, k + 9) > 0.85 ? METAL[1] : col));
    v.put(5, 3, 1, mul(col, 1.15)); v.put(3, 3, 0, hex('#d8d0b8')); v.put(7, 3, 0, hex('#6a2420'));
    return v;
  };
  // ---- 도로 조각 (한 겹): pat 0 온전 / 1 가장자리가 모래에 먹힘 / 2 군데군데만 드러남
  const road = (w, pat, seed) => {
    const v = new Vox(17, w, 1), mid = (w - 1) / 2;
    for (let y = 0; y < w; y++) for (let x = 0; x < 17; x++) {
      const e = Math.min(y, w - 1 - y), n = wave(x * 1.9, y * 1.9, seed) + (hash3(x, y, seed) - 0.5) * 0.3;
      if (pat === 1 && e < n * 2.6 - 0.6) continue;
      if (pat === 2 && Math.abs(y - mid - (wave(x * 1.1, 0, seed + 8) - 0.5) * (w - 3)) > 0.9 + wave(x * 2.3, 1, seed + 9) * 1.2) continue;
      let c = ASPH[hash3(x >> 1, y >> 1, seed + 1) < 0.42 ? 0 : 1];
      if (w >= 7 && y === mid && x % 9 < 4 && hash3(x, y, seed + 2) > 0.3) c = LINE;
      else if (Math.abs(wave(x * 3.1, y * 3.1, seed + 3) - 0.5) < 0.03) c = mul(ASPH[0], 0.75);
      else if (e === 0 && hash3(x, y, seed + 4) < 0.6) c = mix(c, SAND[1], 0.5);
      else if (hash3(x, y, seed + 5) < 0.06) c = ASPH[2];
      else if (pat && hash3(x, y, seed + 6) < 0.12) c = mix(c, SAND[1], 0.6);
      v.put(x, y, 0, c);
    }
    return v;
  };
  // ---- 밭 터: 옅은 이랑 자국과 둘레 (모래가 비쳐 보이게 줄만 그림)
  const field = (a, b, seed) => {
    const v = new Vox(2 * a + 1, 2 * b + 1, 1), F0 = mix(SAND[1], hex('#9a5236'), 0.3), F1 = mix(SAND[1], hex('#9a5236'), 0.62), F2 = mix(SAND[1], hex('#6a4028'), 0.6);
    for (let y = 0; y <= 2 * b; y++) for (let x = 0; x <= 2 * a; x++) {
      const e = Math.min(x, y, 2 * a - x, 2 * b - y);
      if (e < (wave(x * 0.9, y * 0.9, seed) - 0.35) * 9) continue;                    // 가장자리는 모래에 먹힘
      v.put(x, y, 0, e === 0 ? F2 : y % 3 === 0 ? (hash3(x, y, seed + 1) > 0.2 ? F1 : F0) : hash3(x, y, seed + 2) > 0.9 ? SAND[2] : F0);
    }
    return v;
  };
  const O = (id, body, more) => B.obj({ id, body, shadow: 0, light: 2, ...more });
  [['S', 7, 5], ['L', 10, 7]].forEach(([s, a, b], i) => {
    const w = wallHouse(a, b, 5, 51 + i * 7);
    O('ruWall' + s + '0', drift(w.clone(), 60 + i, 0.45)); O('ruWall' + s + '1', drift(sink(w, 3), 62 + i, 0.9));
    [0, 3, 5].forEach((n, lv) => O('ruGable' + s + lv, drift(sink(gableHouse(a, b, 0, 71 + i * 5), n), 80 + i + lv, 0.4 + lv * 0.25), { paints: [0, 1, 2].map((k) => () => drift(sink(gableHouse(a, b, k, 71 + i * 5), n), 80 + i + lv, 0.4 + lv * 0.25)) }));
  });
  [['S', 8, 8], ['M', 11, 9], ['L', 13, 11]].forEach(([s, a, b], i) => [3, 8, 14, 20].forEach((H, j) => {
    const mk = (k) => drift(flatBldg(a, b, H, k, 101 + i * 11 + j * 3), 110 + i + j, H <= 4 ? 0.85 : 0.4);
    O('ruFlat' + s + H, mk(0), { paints: [0, 1, 2, 3].map((k) => () => mk(k)) });
  }));
  [['S', 8, 8, [6, 12]], ['L', 12, 10, [6, 12, 18]]].forEach(([s, a, b, hs], i) => hs.forEach((H, j) => O('ruFrame' + s + H, drift(frameBldg(a, b, H, 131 + i * 9 + j * 4), 140 + i + j, 0.5))));
  O('ruRubS', rubble(8, 151)); O('ruRubL', rubble(12, 157));
  O('ruTank0', drift(tank(), 161, 0.4)); O('ruTank1', drift(sink(tank(), 4), 163, 0.8));
  O('ruCar', drift(car(0), 171, 0.55), { paints: [0, 1, 2, 3, 4].map((k) => () => drift(car(k), 171, 0.55)), light: 1 });
  for (const w of [5, 7, 9]) { [0, 1, 2].forEach((p) => O('ruRoad' + w + '_' + p, road(w, p, 181 + w + p * 5), { light: 1 })); O('ruRoad' + w + '_3', road(w, 0, 199 + w), { light: 1 }); }
  O('ruFieldS', field(17, 10, 211), { light: 1 }); O('ruFieldL', field(24, 13, 217), { light: 1 });
}

// ================================================================ 납작 이펙트 (탄·폭발·연기·보석)
const W1 = [255, 255, 255];
// 아군 기관포 탄: 길쭉한 빛줄기 (세로로 그려 두고 게임이 진행 방향으로 돌리고 색을 입힘). 머리는 위쪽
{
  const im = new Img(5, 15), G1 = [214, 214, 214];
  for (let y = 0; y < 15; y++) { const a = y < 1 ? 0.6 : 1 - (y / 15) * 0.8; im.dot(2, y, W1, a); if (y > 0 && y < 9) { im.dot(1, y, G1, a * 0.5); im.dot(3, y, G1, a * 0.5); } }
  B.flat({ id: 'pbullet', cells: [[im]], fw: 5, fh: 15, pivot: [2, 2], additive: true, glow: true, anims: { a: { row: 0, frames: 1, fps: 1 } } });
}
// 적 탄: 분홍 구슬 (작은 것) / 주황 구슬 (큰 것), 살짝 맥동. 어두운 테가 있어 밝은 땅 위에서도 보임
for (const [id, r, c1, c0] of [['ebullet', 3, '#ff4fa3', '#3a0626'], ['ebulletL', 5, '#ff8a1e', '#3a1404']]) {
  const s = r * 2 + 7, cells = [[0, 1].map((f) => { const im = new Img(s, s), c = s / 2; im.disc(c, c, r + 2.4 + f * 0.6, hex(c1), (d) => 0.4 * (1 - d)); im.disc(c, c, r + 0.6, hex(c0)); im.disc(c, c, r - 0.4, hex(c1)); im.disc(c - 0.5, c - 0.5, Math.max(1, r - 2), W1); return im; })];
  B.flat({ id, cells, fw: s, fh: s, glow: true, anims: { a: { row: 0, frames: 2, fps: 6, loop: true } } });
}
// 폭발: 번쩍 → 불덩이 → 연기 고리 (8프레임)
function boom(id, R, cols) {
  const s = R * 2 + 4, c = s / 2, cells = [[]];
  for (let f = 0; f < 8; f++) {
    const im = new Img(s, s), u = f / 7, r = R * (0.35 + 0.65 * Math.sqrt(u));
    if (f < 2) im.disc(c, c, r, W1, 1);
    else {
      im.disc(c, c, r, (d, x, y) => cols[Math.min(cols.length - 1, Math.floor((d * 0.8 + u * 0.9 + (hash3(x, y, f) - 0.5) * 0.3) * cols.length))], (d, x, y) => (d > 0.55 + (1 - u) * 0.45 - hash3(x >> 1, y >> 1, 9) * 0.3 ? (1 - u) * 0.6 : 1 - u * u));
      if (u > 0.3) im.disc(c, c, r * (u - 0.2), W1, 0, 1), im.disc(c, c, r * Math.min(1, (u - 0.25) * 1.25), [0, 0, 0], 0);
    }
    cells[0].push(im);
  }
  B.flat({ id, cells, fw: s, fh: s, additive: false, glow: true, anims: { a: { row: 0, frames: 8, fps: 20 } } });
}
boom('boom', 11, pal('#fff6c8', '#ffd27a', '#ff9a3d', '#e8483a', '#6a1a0c'));
boom('boomL', 22, pal('#fff6c8', '#ffd27a', '#ff9a3d', '#e8483a', '#6a1a0c'));
boom('boomG', 14, pal('#f2ffd8', '#c6ff7a', '#7fd94e', '#45a326', '#245c16'));
// 연기 한 덩이 (4단계로 옅어짐), 불티, 빛 점
{
  const cells = [[]]; for (let f = 0; f < 4; f++) { const im = new Img(11, 11); im.disc(5.5, 5.5, 2.6 + f * 0.8, (d, x, y) => (hash3(x, y, 3) > 0.5 ? hex('#c5ccd6') : hex('#f1f4f8')), (d, x, y) => (d > 0.7 && hash3(x, y, f) > 0.5 ? 0 : 0.75 - f * 0.17)); cells[0].push(im); }
  B.flat({ id: 'smoke', cells, fw: 11, fh: 11, anims: { a: { row: 0, frames: 4, fps: 6 } } });
  const sp = new Img(3, 3); sp.dot(1, 1, W1); sp.dot(0, 1, hex('#ffd27a'), 0.7); sp.dot(2, 1, hex('#ffd27a'), 0.7); sp.dot(1, 0, hex('#ffd27a'), 0.7); sp.dot(1, 2, hex('#ffd27a'), 0.7);
  B.flat({ id: 'spark', cells: [[sp]], fw: 3, fh: 3, additive: true, glow: true, anims: { a: { row: 0, frames: 1, fps: 1 } } });
  const dt = new Img(1, 1); dt.dot(0, 0, W1); B.flat({ id: 'dot', cells: [[dt]], fw: 1, fh: 1, pivot: [0, 0], anims: { a: { row: 0, frames: 1, fps: 1 } } });
  const gl = new Img(33, 33); gl.disc(16.5, 16.5, 16.5, W1, (d) => (d < 0.35 ? 0.9 - (0.5 / 0.35) * d : (0.4 * (1 - d)) / 0.65)); B.flat({ id: 'glowdot', cells: [[gl]], fw: 33, fh: 33, pivot: [16, 16], additive: true, anims: { a: { row: 0, frames: 1, fps: 1 } } });
}
// ---- 빛 번짐과 입자: 예전 그리기의 glow·glowLine·glowRing 과 입자(불·연기·불티·피·파편)를 엔진이 그리도록 하는 조각 그림
// 전부 흰색으로 그려 두고 게임이 색을 입힘. 빛은 더해 그림(밝아지기만 함), 입자는 겹쳐 그림.
{
  const one = { a: { row: 0, frames: 1, fps: 1 } }, four = { a: { row: 0, frames: 4, fps: 1, loop: true } };
  // 둥근 빛: 가운데 0.9 → 반지름 35% 에서 0.4 → 가장자리 0 (예전 빛 그림과 같은 기울기)
  const prof = (d) => (d < 0.35 ? 0.9 - (0.5 / 0.35) * d : (0.4 * (1 - d)) / 0.65);
  const gs = new Img(9, 9); gs.disc(4.5, 4.5, 4.5, W1, prof); B.flat({ id: 'glowS', cells: [[gs]], fw: 9, fh: 9, pivot: [4, 4], additive: true, anims: one });
  // 빛줄기 조각: 굵기 1·3·7·17점 × 길이 2·4·8·16점. 가운데 심이 가장 밝고 바깥 두 겹이 옅음 (예전 glowLine 의 세 겹 획과 같은 비율)
  for (const H of [1, 3, 7, 17]) for (const L of [2, 4, 8, 16]) {
    const im = new Img(L, H);
    for (let y = 0; y < H; y++) { const d = Math.abs(y + 0.5 - H / 2) / (H / 2), al = H === 1 || d <= 0.9 / 3.2 ? 1 : d <= 1.8 / 3.2 ? 0.44 : 0.14; for (let x = 0; x < L; x++) im.dot(x, y, W1, al); }
    B.flat({ id: 'gseg' + H + '_' + L, cells: [[im]], fw: L, fh: H, pivot: [L >> 1, H >> 1], additive: true, anims: one });
  }
  // 연기·먼지 덩이: 가장자리가 점묘로 거친 둥근 덩이. 오른쪽 아래는 그늘, 왼쪽 위는 밝음 (네 가지 모양)
  const puffs = [0, 1, 2, 3].map((v) => {
    const im = new Img(17, 17);
    for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) {
      const dx = x - 8, dy = y - 8, an = Math.atan2(dy, dx), d = Math.hypot(dx, dy) / (7.6 * (0.84 + 0.16 * Math.sin(an * 3 + v * 2.1) * Math.sin(an * 5 + v * 1.3 + 1)));
      if (d > 1 || (d > 0.82 && hash3(x, y, 60 + v) < (d - 0.82) / 0.18)) continue;
      const hl = Math.hypot(dx + 2.8, dy + 3.1) < 2.9, core = Math.hypot(dx + 1.2, dy + 1.2) < 5.6, g = hl ? 255 : core ? 214 : 150;
      im.dot(x, y, [g, g, g]);
    }
    return im;
  });
  B.flat({ id: 'puff', cells: [puffs], fw: 17, fh: 17, pivot: [8, 8], anims: four });
  // 불덩이: 들쭉날쭉한 불 혀. 가장자리는 어두운 테 (색을 입히면 검붉은 테가 됨)
  const fires = [0, 1, 2, 3].map((v) => {
    const im = new Img(17, 17);
    for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) {
      const dx = x - 8, dy = y - 8, dd = (dx * dx + dy * dy) / 60, h = hash3(x + v * 17, y, 211);
      if (dd > 1 || h < dd * 0.9) continue;
      const g = dd > 0.55 ? 140 : dd < 0.12 ? 255 : 232;
      im.dot(x, y, [g, g, g]);
    }
    return im;
  });
  B.flat({ id: 'fireb', cells: [fires], fw: 17, fh: 17, pivot: [8, 8], glow: true, anims: four });
  // 또렷한 원판: 반지름 0..12 점 (예전 그리기의 disc 와 같은 모양). 불꽃 마디·섬광에 씀
  const discs = [...Array(13).keys()].map((ri) => { const im = new Img(25, 25), R2 = (ri + 0.5) * (ri + 0.5); for (let dy = -ri; dy <= ri; dy++) { const hw = ri < 1 ? 0 : Math.floor(Math.sqrt(R2 - dy * dy)); for (let dx = -hw; dx <= hw; dx++) im.dot(12 + dx, 12 + dy, W1); } return im; });
  B.flat({ id: 'discW', cells: [discs], fw: 25, fh: 25, pivot: [12, 12], glow: true, anims: { a: { row: 0, frames: 13, fps: 1, loop: true } } });
  // 파편·살점: 한쪽 면이 빛을 받는 길쭉한 조각
  const ch = new Img(5, 2); for (let x = 0; x < 5; x++) { ch.dot(x, 0, W1); ch.dot(x, 1, [120, 120, 120]); } ch.dot(4, 1, [40, 40, 40]);
  B.flat({ id: 'chip', cells: [[ch]], fw: 5, fh: 2, pivot: [2, 1], anims: one });
}
// ---- 사막 이펙트: 모래 먼지, 모래 줄기, 땅에 누운 원판, 불 덩이, 화염 회오리 고리, 화염 구름 덩이, 그을음 자국
{
  const one = { a: { row: 0, frames: 1, fps: 1 } }, loop = (n) => ({ a: { row: 0, frames: n, fps: 1, loop: true } });
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16), bay = (x, y) => BAY[(y & 3) * 4 + (x & 3)];
  const vn = (x, y, sc, sd) => {   // 부드러운 값 노이즈
    const fx0 = x / sc, fy0 = y / sc, x0 = Math.floor(fx0), y0 = Math.floor(fy0), fx = fx0 - x0, fy = fy0 - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash3(x0, y0, sd), b = hash3(x0 + 1, y0, sd), c = hash3(x0, y0 + 1, sd), d = hash3(x0 + 1, y0 + 1, sd);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  // 모래 먼지 덩이: 노이즈로 뭉친 구름. 윤곽이 울퉁불퉁하고 가장자리는 성기게 흩어지며, 왼쪽 위가 밝고 오른쪽 아래가 그늘.
  // 둥근 것(48×48)과 납작한 것(48×30: 땅을 따라 퍼지는 먼지·바람 띠) 네 모양씩. 그늘로 쓸 때는 게임이 어두운 색을 입힘
  const DUST = pal('#8a5a34', '#b5824f', '#d8b07c', '#f4dfb6');
  const dust = (TW, TH, v) => {
    const im = new Img(TW, TH), k = TW / 64;
    const den = (x, y) => {
      const ux = ((x + 0.5) / TW) * 2 - 1, uy = ((y + 0.5) / TH) * 2 - 1, ang = Math.atan2(uy, ux);
      const r = Math.hypot(ux, uy) / (0.66 + 0.34 * vn(Math.cos(ang) * 1.6 + 9, Math.sin(ang) * 1.6 + 9, 1, 520 + v));
      if (r >= 1) return 0;
      const yy = (y * TW) / TH, n = vn(x, yy, 15 * k, 530 + v) * 0.48 + vn(x, yy, 7 * k, 540 + v) * 0.32 + vn(x, yy, 3.2 * k, 550 + v) * 0.2;
      return Math.max(0, (1 - r * r * r) * (n * 1.9 - 0.42));
    };
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const dn = den(x, y), q = Math.min(4, Math.floor(Math.min(1, dn * 1.35) * 4 + bay(x, y) * 0.999));
      if (!q) continue;
      const li = 0.42 + (den(x + 2, y + 2) - den(x - 2, y - 2)) * 1.6 + dn * 0.25;
      im.dot(x, y, DUST[Math.max(0, Math.min(3, Math.floor(li * 4 + (bay(x + 1, y + 2) - 0.5) * 0.8)))], (q / 4) * 0.9);
    }
    return im;
  };
  B.flat({ id: 'dust', cells: [[0, 1, 2, 3].map((v) => dust(48, 48, v))], fw: 48, fh: 48, pivot: [24, 24], anims: loop(4) });
  B.flat({ id: 'dustw', cells: [[0, 1, 2, 3].map((v) => dust(48, 30, v))], fw: 48, fh: 30, pivot: [24, 15], anims: loop(4) });
  // 가는 줄: 길이 1..24점의 한 점 굵기 가로줄 (바람에 날리는 모래 줄기, 땅을 긁는 모래알)
  B.flat({ id: 'bar', cells: [[...Array(24).keys()].map((n) => { const im = new Img(24, 1); for (let x = 0; x <= n; x++) im.dot(x, 0, W1); return im; })], fw: 24, fh: 1, pivot: [0, 0], anims: loop(24) });
  // 땅에 누운 원판: 반지름 0..12점, 세로는 카메라 기울기만큼 눌림 (구멍의 어둠, 땅 그림자)
  const gdisc = [...Array(13).keys()].map((ri) => { const im = new Img(25, 19), ry = ri * 0.75 + 0.5; for (let dy = -Math.floor(ry); dy <= Math.floor(ry); dy++) { const hw = Math.floor((ri + 0.5) * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry)))); for (let dx = -hw; dx <= hw; dx++) im.dot(12 + dx, 9 + dy, W1); } return im; });
  B.flat({ id: 'discG', cells: [gdisc], fw: 25, fh: 19, pivot: [12, 9], anims: loop(13) });
  // 불 덩이: 가장자리가 들쭉날쭉한 원 (화염방사 불줄기의 마디). 흰색 — 게임이 겉불·속불·불심 색을 입혀 겹침
  const blobs = [0, 1, 2].map((v) => { const r = 12, im = new Img(27, 27);
    for (let y = 0; y < 27; y++) for (let x = 0; x < 27; x++) { const dx = x - 13, dy = y - 13, d = Math.hypot(dx, dy), an = Math.atan2(dy, dx), rr = r * (0.78 + 0.22 * Math.sin(an * 3 + v * 2.1) * Math.sin(an * 5 + v * 1.3 + 1)); if (d < rr - 1 || (d < rr && ((x + y) & 1))) im.dot(x, y, W1); }
    return im; });
  B.flat({ id: 'blobW', cells: [blobs], fw: 27, fh: 27, pivot: [13, 13], glow: true, anims: loop(3) });
  // 화염 회오리의 단면 고리: 비스듬히 내려다본 속 빈 불 고리. 아래쪽(바깥벽)은 밝고 위쪽(안쪽 벽)은 어두움.
  // 높이 띠 4가지(밑동의 노란 불 → 꼭대기의 검붉은 불) × 도는 줄무늬 6장. 꼭대기 띠는 듬성듬성 풀림. 게임이 이 고리를 높이마다 쌓아 기둥을 세움
  const WH = { w: pal('#ffc23a', '#ff9422', '#f46a14', '#dc4a0c'), d: pal('#d8480c', '#d8480c', '#b8340a', '#962a08'), s: pal('#fff6c0', '#ffe46a', '#ffcc38', '#ffb02a'), k: hex('#7a2206') };
  const ring = (rx, th, band, f) => {
    const fw = rx * 2 + 5, ry = rx * 0.6, fh = Math.ceil(ry) * 2 + 5, cx = rx + 2, cy = Math.ceil(ry) + 2, im = new Img(fw, fh), ph = (f / 6) * ((Math.PI * 2) / 5);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const dx = x - cx, dy = (y - cy) / 0.6, d = Math.hypot(dx, dy);
      if (Math.abs(d - (rx - th / 2)) > th / 2) continue;
      const an = Math.atan2(dy, dx), sn = Math.sin(an), nz = hash3(x + f * 31, y + band * 17, 77);
      if (band === 3 && nz < 0.3) continue;
      const u = (((an - ph) * 5) / (Math.PI * 2)) % 1, st = (u < 0 ? u + 1 : u) < 0.3, edge = Math.abs(Math.cos(an)) > 0.9;
      im.dot(x, y, sn >= 0 ? (st ? WH.s[band] : edge || nz > 0.82 ? WH.d[band] : WH.w[band]) : st ? WH.w[band] : nz > 0.5 ? WH.k : WH.d[band]);
    }
    return { im, fw, fh, cx, cy };
  };
  for (const [id, rx, th] of [['whirlS', 8, 3.4], ['whirlL', 16, 3.4]]) {
    const fr = []; let g; for (let band = 0; band < 4; band++) for (let f = 0; f < 6; f++) { g = ring(rx, th, band, f); fr.push(g.im); }
    B.flat({ id, cells: [fr], fw: g.fw, fh: g.fh, pivot: [g.cx, g.cy], glow: true, anims: loop(24) });
  }
  // 화염 구름 덩이: 뭉게구름의 공 하나. 두꺼운 가운데는 뜨겁고(밝음) 가장자리·꼭대기는 식어 붉은 잿불빛, 왼쪽 위 빛으로 둥근 부피.
  // 온도 8단계(0 흰 불 → 5 붉은 잿불 → 6·7 흩어지는 잿빛 연기) × 모양 2가지. 게임이 여러 덩이를 겹쳐 불덩이 구름을 만듦
  const GF = pal('#fff8d8', '#ffe070', '#ffb432', '#f47c14', '#c8440a', '#9a2c0c');
  const GSOOT = pal('#5a1c0e', '#6a2412', '#7a2e18', '#8a3a20', '#9a482a', '#a85836', '#b66a46', '#c27c58');
  const GSMOKE = pal('#6a5c52', '#786a5e', '#86786c', '#94867a', '#a29488', '#b0a398', '#beb2a8', '#cac0b6');
  const fball = (lv, v) => {
    const N = 33, c = 16, R = 15, im = new Img(N, N), Tb = [0.78, 0.62, 0.46, 0.3, 0.15, 0.0, -0.3, -0.3][lv], smk = lv === 6 ? 0.5 : lv === 7 ? 1 : 0;
    const hgt = (x, y) => { const dx = x - c, dy = y - c, an = Math.atan2(dy, dx), rr = R * (0.8 + 0.2 * vn(Math.cos(an) * 1.8 + 5, Math.sin(an) * 1.8 + 5, 1, 300 + v)), q = 1 - (dx * dx + dy * dy) / (rr * rr); return q > 0 ? Math.sqrt(q) * (0.8 + 0.4 * vn(x, y, 5, 310 + v)) : 0; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const h = hgt(x, y); if (h < 0.06) continue;
      const a = Math.min(1, (h - 0.06) / 0.16); if (a < bay(x, y)) continue;
      const sx = (hgt(x + 1, y) - hgt(x - 1, y)) * 4, sy = (hgt(x, y + 1) - hgt(x, y - 1)) * 4, light = Math.max(0, (0.47 * sx + 0.66 * sy + 0.59) / Math.sqrt(sx * sx + sy * sy + 1));
      const bl = Math.abs(2 * vn(x, y, 6, 320 + v) - 1), T = Tb + 0.1 * h - 0.16 * bl + 0.14 * (light - 0.55);
      let col;
      if (T >= 0.14) { const L = Math.floor((0.95 - T) / 0.15 + 0.5 + (bay(x + 2, y + 1) - 0.5) * 0.3); col = GF[Math.max(0, Math.min(5, L))]; }
      else { const L = Math.max(0, Math.min(7, Math.floor(light * 6.5 + (bl - 0.3) * 1.2 + (bay(x + 2, y + 1) - 0.5) * 0.8))); col = mix(GSOOT[L], GSMOKE[L], smk); }
      im.dot(x, y, col);
    }
    return im;
  };
  { const fr = []; for (let lv = 0; lv < 8; lv++) for (let v = 0; v < 2; v++) fr.push(fball(lv, v)); B.flat({ id: 'fball', cells: [fr], fw: 33, fh: 33, pivot: [16, 16], glow: true, anims: loop(16) }); }
  // 그을음 자국: 땅에 누운 검게 탄 자리. 가장자리로 갈수록 성기게 흩어짐 (모양 2가지)
  const scor = [0, 1].map((v) => { const im = new Img(33, 25); for (let y = 0; y < 25; y++) for (let x = 0; x < 33; x++) { const dx = (x - 16) / 16, dy = (y - 12) / 12, dd = dx * dx + dy * dy, h = hash3(x + v * 40, y, 97); if (dd > 1 || h < (dd - 0.4) * 1.6) continue; if (dd < 0.35) im.dot(x, y, [18, 12, 10], 0.62); else im.dot(x, y, [42, 32, 24], 0.4); } return im; });
  B.flat({ id: 'scorch', cells: [scor], fw: 33, fh: 25, pivot: [16, 12], anims: loop(2) });
  // 오염 자국: 지상의 적 둘레로 번진 검보라 진액. 가장자리는 성기게 흩어지고, 바깥으로 핏줄이 뻗고, 군데군데 초록 고름집 (모양 3가지)
  // 기준점을 그림 맨 위에 둠 → 엔진이 전부 '땅에 누운 것'으로 봄 (서 있는 것들이 그 위에 그려짐)
  const TW = 96, TH = 72;
  const taint = (v) => {
    const im = new Img(TW, TH), cx = TW / 2, cy = TH / 2;
    const rad = (an) => 0.56 + 0.34 * vn(Math.cos(an) * 1.6 + 7, Math.sin(an) * 1.6 + 7, 1, 500 + v) + 0.14 * vn(Math.cos(an) * 5 + 3, Math.sin(an) * 5 + 3, 1, 520 + v);
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const dx = (x - cx) / cx, dy = (y - cy) / cy, d = Math.hypot(dx, dy), k = 1 - d / rad(Math.atan2(dy, dx));
      const n = vn(x, y, 7, 530 + v), fine = vn(x, y, 3, 540 + v), dens = Math.max(0, Math.min(1, k * 2.6 + (n - 0.5) * 0.9));
      if (dens <= bay(x, y) * 0.96 + 0.02) continue;
      let col = n > 0.52 ? [62, 30, 86] : [44, 20, 62];
      if (k > 0.42 && fine > 0.5) col = [30, 14, 42];
      else if (k < 0.2 && fine > 0.62) col = [70, 56, 44];                // 가장자리: 말라 죽은 흙
      im.dot(x, y, col, 0.88);
    }
    for (let i = 0; i < 9; i++) {   // 핏줄
      let an = (i / 9) * 6.283 + hash3(i, v, 3) * 0.6, px = cx, py = cy; const L = 30 + hash3(i, v, 4) * 20;
      for (let st = 0; st < L; st++) { an += (hash3(i * 31 + st, v, 5) - 0.5) * 0.55; px += Math.cos(an); py += Math.sin(an) * 0.75; const u = st / L; if (u > 0.2) im.dot(px, py, u > 0.82 ? [74, 34, 104] : [106, 44, 144], u > 0.88 ? 0.55 : 0.92); }
    }
    for (let i = 0; i < 7; i++) {   // 고름집
      const an = hash3(i, v, 6) * 6.283, rr = 0.18 + 0.42 * hash3(i, v, 7), x = Math.round(cx + Math.cos(an) * rr * cx), y = Math.round(cy + Math.sin(an) * rr * cy);
      im.dot(x, y, [127, 217, 78]); im.dot(x + 1, y, [88, 160, 56]); im.dot(x, y + 1, [58, 104, 44]); im.dot(x + 1, y + 1, [44, 70, 40]);
      if (i < 3) { im.dot(x - 1, y, [58, 104, 44]); im.dot(x, y - 1, [170, 240, 110]); }
    }
    return im;
  };
  B.flat({ id: 'taint', cells: [[0, 1, 2].map(taint)], fw: TW, fh: TH, pivot: [TW / 2, 0], anims: loop(3) });
  // 바다 위의 오염: 뗏목 둘레로 퍼진 검은 기름막 (무지갯빛 얼룩, 모양 2가지)
  const SWd = 88, SHt = 60;
  const slick = (v) => {
    const im = new Img(SWd, SHt), cx = SWd / 2, cy = SHt / 2;
    for (let y = 0; y < SHt; y++) for (let x = 0; x < SWd; x++) {
      const dx = (x - cx) / cx, dy = (y - cy) / cy, d = Math.hypot(dx, dy), an = Math.atan2(dy, dx);
      const k = 1 - d / (0.6 + 0.36 * vn(Math.cos(an) * 1.5 + 9, Math.sin(an) * 1.5 + 9, 1, 560 + v));
      const st = vn(x, y * 2.4, 6, 570 + v), dens = Math.max(0, Math.min(1, k * 2.2 + (st - 0.5) * 1.3));
      if (dens <= bay(x, y) * 0.96 + 0.04) continue;
      const f = hash3(x + v * 50, y, 99);
      im.dot(x, y, f > 0.93 ? [120, 74, 160] : f < 0.06 ? [78, 150, 106] : st > 0.55 ? [58, 36, 86] : [36, 24, 56], 0.82);
    }
    return im;
  };
  B.flat({ id: 'taintS', cells: [[0, 1].map(slick)], fw: SWd, fh: SHt, pivot: [SWd / 2, 0], anims: loop(2) });
}
// 기름 웅덩이: 땅에 번진 검은 기름 (무지갯빛 윤기)
{
  const im = new Img(41, 29); im.disc(20, 14, 19, (d, x, y) => (hash3(x >> 1, y >> 1, 4) > 0.86 ? hex('#3a48b8') : hash3(x, y, 7) > 0.93 ? hex('#28b888') : hex('#0c0810')), (d, x, y) => (d > 0.8 - hash3(x >> 2, y >> 2, 5) * 0.35 ? 0 : 0.88), 13);
  B.flat({ id: 'puddle', cells: [[im]], fw: 41, fh: 29, anims: { a: { row: 0, frames: 1, fps: 1 } } });
}
// 보석: 청록 육각 결정이 빙글 도는 8프레임 (면마다 밝기가 달라 도는 것처럼 보임)
{
  const T = pal('#0f5c50', '#1c9c82', '#3fd6b0', '#5ef2c8', '#c9fff0');
  const cells = [[...Array(8).keys()].map((f) => {
    const im = new Img(9, 13), a0 = (f / 8) * Math.PI;   // 반 바퀴면 같은 모양
    for (let y = 0; y < 13; y++) {
      const t = y < 4 ? y / 4 : y > 8 ? (12 - y) / 4 : 1, hw = 0.6 + 3.2 * t;   // 위아래가 뾰족한 결정
      for (let x = 0; x < 9; x++) {
        const dx = x - 4; if (Math.abs(dx) > hw) continue;
        const u = Math.asin(Math.max(-1, Math.min(1, dx / (hw + 0.01)))) + a0, face = ((Math.floor(u / (Math.PI / 3)) % 3) + 3) % 3;
        let c = [T[3], T[1], T[2]][face];
        if (y < 4) c = mix(c, T[4], 0.45); else if (y > 8) c = mix(c, T[0], 0.5);
        if (Math.abs(dx) > hw - 1) c = mix(c, T[0], 0.35);
        im.dot(x, y, c);
      }
    }
    im.dot(4 + Math.round(Math.sin(a0 * 2) * 2), 3 + (f & 1), W1);   // 반짝임
    return im;
  })];
  B.flat({ id: 'gem', cells, fw: 9, fh: 13, pivot: [4, 6], glow: true, anims: { a: { row: 0, frames: 8, fps: 9, loop: true } } });
}

// ================================================================ 미사일·폭탄 (작은 스택)
// 아군 미사일: 흰 몸통에 주황 띠와 꼬리날개 / 소형: 가늘고 짧은 청백색
{
  const v = new Vox(7, 19, 5), c = 3, H = P.hullJet;
  v.tube(c, 3, 2, c, 16, 2, (t) => (t > 0.85 ? 0.8 : 1.5), ramp(H, 0.45, 1, 0.3));
  v.box(c - 1, 12, 2, c + 1, 13, 3, P.accOrange[2]); v.put(c, 17, 2, P.accOrange[3]);
  for (const sx of [-1, 1]) { for (let y = 2; y <= 5; y++) v.put(c + sx * (y < 4 ? 3 : 2), y, 2, H[2]); v.put(c + sx * 2, 9, 2, H[3]); }
  v.put(c, 2, 4, H[3]); v.put(c, 3, 4, H[3]); v.put(c, 1, 2, GLOW.jet);
  B.obj({ id: 'missile', body: v, glow: [GLOW.jet], shadow: 2 });
  const m = new Vox(5, 11, 3), d = 2;
  for (let y = 1; y <= 9; y++) m.put(d, y, 1, y > 7 ? hex('#e8fdff') : y % 3 ? H[4] : H[3]);
  for (const sx of [-1, 1]) { m.put(d + sx, 1, 1, H[2]); m.put(d + sx, 2, 1, H[2]); }
  m.put(d, 5, 2, H[5]); m.put(d, 0, 1, GLOW.ion);
  B.obj({ id: 'mini', body: m, glow: [GLOW.ion], shadow: 1 });
}
// 적 미사일: 살덩이 침 (분홍) / 녹색 독침. 색 1 = 곧 사라짐(깜빡), 색 2 = 유도 꺼짐(잿빛)
{
  const grey = (v) => v.paint((c) => { const g = Math.round((c[0] * 0.4 + c[1] * 0.4 + c[2] * 0.2) * 0.75); return [g, g, Math.round(g * 1.1)]; });
  const hot = (to) => (v) => v.paint((c) => mix(c, to, 0.6));
  const e = new Vox(7, 15, 5), c = 3;
  e.tube(c, 2, 2, c, 12, 2, (t) => 1.7 - t * 1.1, ramp(P.flesh, 0.3, 1, 0.4));
  for (const sx of [-1, 1]) { e.put(c + sx * 2, 2, 2, P.bone[2]); e.put(c + sx * 3, 1, 2, P.bone[1]); e.put(c + sx * 2, 4, 2, P.flesh[1]); }
  e.put(c, 13, 2, P.bone[3]); e.put(c, 8, 4, GLOW.pink);
  B.obj({ id: 'emissile', body: e, paints: [(v) => v, hot(hex('#ff2a4a')), grey], glow: [GLOW.pink], shadow: 2 });
  const VP = pal('#1d3a08', '#4f8a12', '#a6e22a', '#e8ff9a');
  const g = new Vox(7, 17, 5);
  g.tube(c, 2, 2, c, 14, 2, (t) => 1.5 - t * 1.0, ramp(VP, 0.2, 1, 0.4));
  for (const sx of [-1, 1]) { for (let y = 1; y <= 4; y++) g.put(c + sx * (y < 3 ? 3 : 2), y, 2, VP[1]); g.put(c + sx * 2, 9, 2, VP[1]); }
  g.put(c, 15, 2, VP[3]); g.put(c, 10, 4, GLOW.eye); g.put(c, 6, 4, VP[3]);
  B.obj({ id: 'viper', body: g, paints: [(v) => v, hot(hex('#e8ff3a')), grey], glow: [GLOW.eye], shadow: 2 });
  // 솟아오르는 미사일: 기수를 든 모형 (20·40·60도). 몸 한가운데를 축으로 기울이고, 꼬리 끝이 바닥 단면에 닿게 높이를 잡음
  const pitch = (src, deg) => {
    const th = (deg * Math.PI) / 180, co = Math.cos(th), si = Math.sin(th), D = Math.ceil(src.h * Math.abs(si) + src.d * co) + 1;
    const o = new Vox(src.w, src.h, D), cy = (src.h - 1) / 2, cz = (src.d - 1) / 2, oz = (D - 1) / 2;
    for (let z = 0; z < D; z++) for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const dy = y - cy, dz = z - oz;
      for (const k of [0, 0.35, -0.35]) { const q = src.get(x, Math.round(cy + dy * co + dz * si + k), Math.round(cz - dy * si + dz * co)); if (q) { o.put(x, y, z, q); break; } }
    }
    return o;
  };
  for (const d of [20, 40, 60]) {
    B.obj({ id: 'emissile_p' + d, body: pitch(e, d), paints: [(v) => v, hot(hex('#ff2a4a')), grey], glow: [GLOW.pink] });
    B.obj({ id: 'viper_p' + d, body: pitch(g, d), paints: [(v) => v, hot(hex('#e8ff3a')), grey], glow: [GLOW.eye] });
  }
  // 지상 미사일(아군): 짧고 굵은 짙은 회녹 몸통, 붉은 주황 탄두와 십자 날개. 기수를 숙인 모형 20·40도 (땅으로 내려꽂힐 때)
  const GB = pal('#1c211c', '#3f4a3c', '#74826a', '#b8c4a4'), GR = pal('#5a1408', '#c2340f', '#ff6a2a', '#ffc27a'), q = new Vox(9, 17, 7), gc = 4, gz = 3;
  q.tube(gc, 2, gz, gc, 10, gz, () => 1.9, ramp(GB, 0.3, 1, 0.35)); q.tube(gc, 11, gz, gc, 15, gz, (t) => 1.9 - t * 1.5, ramp(GR, 0.4, 1, 0.3));
  for (const sx of [-1, 1]) { for (let y = 1; y <= 4; y++) for (let k = 2; k <= (y < 4 ? 4 : 3); k++) q.put(gc + sx * k, y, gz, GR[k > 3 ? 2 : 1]); q.put(gc + sx * 3, 8, gz, GB[3]); q.put(gc + sx * 3, 9, gz, GB[2]); }
  for (let y = 1; y <= 4; y++) q.put(gc, y, gz + 3, GR[y < 3 ? 2 : 1]);
  q.put(gc, 7, gz + 2, GB[3]); q.put(gc, 1, gz, GLOW.jet);
  B.obj({ id: 'gmsl', body: q, glow: [GLOW.jet], shadow: 2 });
  for (const d of [20, 40]) B.obj({ id: 'gmsl_d' + d, body: pitch(q, -d), glow: [GLOW.jet] });
}
// 폭탄: 검은 쇠공에 꼬리날개, 도화선 끝이 깜빡임
{
  const v = new Vox(7, 7, 7), c = 3;
  v.ell(c, c, 3, 2.6, 2.6, 2.6, ramp(P.metal, 0.2, 1, 0.3));
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { v.put(c + dx * 2, c + dy * 2, 5, P.metal[4]); v.put(c + dx, c + dy, 6, P.metal[3]); }
  v.put(c, c, 6, GLOW.jet); v.put(c - 1, c - 1, 5, hex('#8a8fa3'));
  B.obj({ id: 'bomb', body: v, glow: [GLOW.jet], blink: [{ c: GLOW.jet, off: hex('#6a1a0c'), period: 0.12, on: 0.5 }], shadow: 2 });
}

// ================================================================ 모래 둔덕 (사막: 매복한 적·잠행충이 만드는 모래 더미)
// 낮고 넓은 모래 더미를 층층이 쌓음. 왼쪽 위가 밝고 오른쪽 아래가 그늘 (돌리지 않고 놓으므로 빛 방향을 색으로 구워 둠), 윤곽은 반듯하지 않게.
// 색은 사막 바닥의 주황빛 모래에서 따옴 (엔진 조명이 조금 어둡게 하므로 그만큼 밝게): 가운데 톤이 바닥색과 같아 바위가 아니라 솟은 모래로 읽힘
const SANDM = pal('#7a4426', '#b0683a', '#dc9450', '#ffbe74', '#ffdc9c'), SANDPIT = pal('#3a1f10', '#52301a', '#6e4124');
function sandMound(R, H, seed) {
  const n = Math.ceil(R * 1.2) * 2 + 3, c = (n - 1) / 2, v = new Vox(n, n, Math.ceil(H) + 1);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ang = Math.atan2(y - c, x - c), wob = 1 + 0.13 * Math.sin(ang * 3 + 1.3 + seed) + 0.07 * Math.sin(ang * 7 + 0.4 + seed * 2);
    const dx = (x - c) / (R * wob), dy = (y - c) / (R * wob), q = dx * dx + dy * dy;
    if (q >= 1) continue;
    const h = Math.max(1, Math.round(H * Math.pow(1 - q, 0.8) + (hash3(x >> 1, y >> 1, seed + 5) - 0.5) * 0.9));
    const lit = -(dx + dy) * 1.15 * (0.3 + 0.7 * Math.sqrt(q)) + 0.16 * Math.sin(x * 0.9 + y * 1.5 + seed) + (hash3(x, y, seed) - 0.5) * 0.34 + (1 - q) * 0.2;
    const rim = q > 0.72 && dx + dy > 0.35;   // 그늘 쪽 가장자리의 짙은 테: 솟은 더미로 읽히게
    const col = SANDM[rim ? 0 : lit > 0.6 ? 4 : lit > 0.18 ? 3 : lit > -0.25 ? 2 : lit > -0.68 ? 1 : 0];
    for (let z = 0; z < h; z++) v.put(x, y, z, z < h - 1 && dy > 0.2 ? SANDM[Math.max(0, SANDM.indexOf(col) - 1)] : col);   // 앞쪽 비탈은 한 톤 어둡게
  }
  return v;
}
// 파헤쳐진 구덩이: 가운데는 어둡게 꺼지고 둘레에 밀려난 모래 둑 (둑 안쪽 비탈은 음영이 뒤집힘)
function sandCrater(R, H, seed, old) {
  const n = Math.ceil(R * 1.15) * 2 + 3, c = (n - 1) / 2, v = new Vox(n, n, H + 1);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ang = Math.atan2(y - c, x - c), wob = 1 + 0.1 * Math.sin(ang * 4 + seed) + 0.07 * Math.sin(ang * 9 + 1.1);
    const dx = (x - c) / (R * wob), dy = (y - c) / (R * wob), q = dx * dx + dy * dy;
    if (q >= 1) continue;
    if (q < 0.4) { const u = q / 0.4 + (hash3(x, y, seed) - 0.5) * 0.7 - (dx + dy) * 0.35; v.put(x, y, 0, old ? (u > 0.6 ? SANDM[1] : SANDM[0]) : SANDPIT[u > 0.85 ? 2 : u > 0.35 ? 1 : 0]); continue; }   // 바닥: 가운데와 빛을 등진 쪽이 더 어두움
    const ridge = 1 - Math.abs(q - 0.7) / 0.3, h = Math.max(1, Math.round(H * ridge + (hash3(x >> 1, y >> 1, seed + 3) - 0.5) * 0.8));
    const lit = -(dx + dy) * 0.8 * (q < 0.7 ? -1 : 1) + (hash3(x, y, seed + 1) - 0.5) * 0.5;
    const col = SANDM[lit > 0.5 ? 4 : lit > 0.1 ? 3 : lit > -0.3 ? 2 : lit > -0.7 ? 1 : 0];
    for (let z = 0; z < h; z++) v.put(x, y, z, col);
  }
  return v;
}
{
  // 매복 둔덕: 평소 · 숨을 들이쉬어 부푼 것
  B.obj({ id: 'mound0', body: sandMound(14, 5, 0) }); B.obj({ id: 'mound1', body: sandMound(15.3, 6, 0) });
  // 묻힌 마디가 터지기 직전에 부푸는 땅: 작은 것 · 큰 것
  B.obj({ id: 'moundW1', body: sandMound(18, 6, 3) }); B.obj({ id: 'moundW2', body: sandMound(20.5, 8, 3) });
}

// ================================================================ 근접 신관 미사일 (대왕 문어): 보라 껍질에 구리 코일 세 줄, 뒤쪽 갈래 가시 셋, 앞에 전기 구슬
// 색 1 = 곧 터짐 (구슬이 하얗게, 코일이 달아오름)
{
  const SH = pal('#12041c', '#3a1452', '#5a2478', '#9a62c8', '#c8a0ec'), CU = pal('#7a4a18', '#d89a3a', '#ffd27a', '#fff0c0');
  const ORB = hex('#b48cff'), ORBH = hex('#f4ecff'), TIP = hex('#ffd27a');
  const v = new Vox(9, 18, 7), c = 4, z = 3;
  v.tube(c, 4, z, c, 12, z, (t) => (t > 0.85 ? 1.7 : t < 0.1 ? 1.8 : 2.3), ramp(SH, 0.25, 1, 0.35));
  // 뒤쪽 갈래 가시: 가운데는 곧게, 양옆은 벌어짐
  v.tube(c, 4, z, c, 0, z, 0.7, SH[1]); v.put(c, 0, z, TIP);
  for (const sx of [-1, 1]) { v.tube(c + sx, 4, z, c + sx * 3, 1, z, 0.7, SH[1]); v.put(c + sx * 3, 1, z, ORB); }
  // 구리 코일 세 줄: 몸을 감은 고리
  for (const y of [5, 7, 10]) for (let x = 0; x < 9; x++) for (let q = 0; q < 7; q++) {
    const r = Math.hypot(x - c, q - z);
    if (r > 2.1 && r < 3.3) v.put(x, y, q, q >= z + 2 ? CU[2] : q >= z ? CU[1] : CU[0]);
  }
  // 앞 전기 구슬
  v.ell(c, 14.5, z, 2.3, 2.3, 2.3, SH[1]); v.ell(c, 14.5, z + 0.4, 1.5, 1.5, 1.9, ORB); v.put(c, 15, z + 2, ORBH); v.put(c, 14, z + 2, ORBH);
  const armed = (b) => b.paint((k) => (k === ORB || k === ORBH ? [255, 255, 255] : CU.includes(k) ? mix(k, [255, 240, 192], 0.55) : null));
  B.obj({ id: 'prox', body: v, paints: [(b) => b, armed], glow: [ORB, ORBH, [255, 255, 255], TIP], shadow: 3 });
}

// ================================================================ 죽을 때 튀는 조각 (따로 빚은 것): 잠행충 해골 · 송곳니 · 갈비 · 살덩이 · 내장 가닥 · 문어 눈알 · 부리 · 촉수 토막
{
  const two = [(q) => q, DUSTY];
  // 해골: 살이 벗겨진 뼈 가면. 앞(+y)에 턱 갈고리와 이빨, 눈구멍은 꺼진 검은 구멍, 뒤는 뜯긴 목
  {
    const v = new Vox(23, 29, 15), c = 11, BN = pal('#5a4c66', '#8c7e9c', '#b8acc6', '#ddd4e6', '#f6f0f8');
    v.ell(c, 10, 6, 8.5, 8.5, 6.5, ramp(BN, 0.1, 1, 0.5));                                   // 머리뼈
    v.ell(c, 18, 5, 6.5, 6.5, 5, ramp(BN, 0.15, 1, 0.5));                                    // 주둥이
    v.ell(c, 2.5, 5, 4.5, 2.2, 4, (x, y, z) => TORN[hash3(x, y, z) < 0.3 ? 0 : (z & 1) ? 2 : 1]);   // 뜯긴 목
    for (const sx of [-1, 1]) {
      v.ell(c + sx * 4, 15, 9, 2.6, 2.8, 2.4, hex('#160a10')); v.put(c + sx * 4, 15, 11, hex('#3a2030'));   // 눈구멍
      v.tube(c + sx * 3.5, 22, 4, c + sx * 5.5, 27.5, 3, (t) => 1.7 - t * 1.2, BN[4]);       // 턱 갈고리
      v.tube(c + sx * 6.5, 19, 3, c + sx * 8.5, 24, 2, (t) => 1.3 - t * 0.9, BN[3]);
      v.ell(c + sx * 8, 9, 5, 1.6, 4, 2.4, ramp(BN, 0, 0.6, 0.3));                           // 광대뼈
    }
    for (let x = c - 4; x <= c + 4; x += 2) v.put(x, 24, 2, BN[4]).put(x, 24, 1, BN[3]);     // 이빨
    v.top((col, x, y) => (x === c && y > 14 && y < 22 ? hex('#2a1620') : null));             // 콧구멍 틈
    v.top((col, x, y) => (Math.abs(x - (c - 3 + Math.round(Math.sin(y * 0.9) * 1.5))) < 1 && y > 3 && y < 11 ? BN[0] : null));   // 금
    B.obj({ id: 'gbSkull', body: v, paints: two, glow: [], shadow: 3 });
  }
  { const v = new Vox(13, 7, 5); v.tube(2, 3, 2, 7, 2.6, 2, (t) => 1.7 - t * 0.6, P.bone[3]); v.tube(7, 2.6, 2, 11.5, 4.4, 1.4, (t) => 1.1 - t * 0.9, hex('#f6f0f8')); v.ell(1.6, 3, 2, 1.6, 1.8, 1.6, TORN[2]);
    B.obj({ id: 'gbFang', body: v, paints: two, glow: [] }); }
  { const v = new Vox(15, 11, 5);
    for (let j = 0; j <= 20; j++) { const a = Math.PI * (0.08 + 0.84 * (j / 20)); v.ell(7 + Math.cos(a) * 6, 9.2 - Math.sin(a) * 7.4, 2, 1.1, 1.1, 1.2, j % 5 === 0 ? P.bone[2] : P.bone[3]); }
    v.ell(1.5, 8.5, 2, 1.5, 1.5, 1.5, TORN[1]);
    B.obj({ id: 'gbRib', body: v, paints: two, glow: [] }); }
  { const v = new Vox(11, 9, 6); v.ell(4.5, 4, 2, 4, 3.4, 2.6, (x, y, z) => TORN[hash3(x, y, z) < 0.22 ? 0 : z >= 3 ? 3 : z >= 2 ? 2 : 1]); v.ell(8, 5, 1.6, 2.4, 2.2, 1.8, (x, y, z) => TORN[z >= 2 ? 2 : 1]); v.put(4, 3, 4, hex('#ffc2b0'));
    B.obj({ id: 'gbMeat', body: v, paints: two, glow: [] }); }
  { const v = new Vox(17, 9, 4), GU = pal('#6a2434', '#a04452', '#c46a70', '#e89a98');
    for (let j = 0; j < 14; j++) v.ell(1.5 + j, 4 + Math.sin(j * 0.75) * 2.6, 1.4, 1.5, 1.5, 1.4 - (j > 10 ? 0.4 : 0), (x, y, z) => GU[Math.min(3, z + (j & 1))]);
    v.ell(1.5, 4, 1.4, 1.6, 1.6, 1.4, TORN[1]);
    B.obj({ id: 'gbGut', body: v, paints: two, glow: [] }); }
  // 대왕 문어의 눈알: 누런 눈자위에 가로로 찢어진 검은 눈동자, 뒤에 시신경 다발
  { const v = new Vox(13, 15, 11), c = 6;
    v.ell(c, 8, 5, 5, 5, 5, (x, y, z, u) => (hash3(x, y, z) < 0.07 ? hex('#c8402a') : u > 0.6 ? hex('#ffe0a0') : u > 0.3 ? hex('#f0b050') : hex('#b87428')));
    v.ell(c, 12.2, 5, 3.4, 1.6, 2.2, hex('#3a1c0c')); v.ell(c, 13, 5, 3.6, 1.2, 0.9, hex('#0c0408'));   // 가로 눈동자
    v.tube(c, 3.5, 5, c + 1, 0.8, 4, (t) => 1.8 - t, (x, y, z) => TORN[(z & 1) ? 2 : 1]);
    B.obj({ id: 'gbEye', body: v, paints: [(q) => q], glow: [] }); }
  // 부리 한 쪽: 검은 뿔질 갈고리, 뿌리에 살점
  { const v = new Vox(19, 11, 8), HN = pal('#120a06', '#2a1a0e', '#4a3622', '#6e5434');
    for (let j = 0; j <= 28; j++) { const t = j / 28, a = -0.2 + t * 1.5; v.ell(3 + Math.sin(a) * 13, 2.5 + (1 - Math.cos(a)) * 7.5, 3 - t * 1.2, 3.2 * (1 - t * 0.8), 2.6 * (1 - t * 0.75), 3.1 * (1 - t * 0.8), (x, y, z, u) => HN[Math.max(0, Math.min(3, Math.round(u * 3 - t)))]); }
    v.ell(2.5, 2.6, 3, 2.4, 2.4, 2.6, (x, y, z) => TORN[(z & 1) ? 2 : 1]);
    B.obj({ id: 'gbBeak', body: v, paints: [(q) => q], glow: [] }); }
  // 문어 촉수 토막 셋: 굵은 쪽은 잘린 단면, 가늘어지며 휘어 말림. 배 쪽에 옅은 빨판
  for (let i = 0; i < 3; i++) {
    const v = new Vox(23, 17, 7), n = 30, cu = [0.055, -0.07, 0.1][i]; let x = 3, y = 8.5 - cu * 40, a = cu * 8;
    for (let j = 0; j <= n; j++) { const t = j / n, r = 3 - t * 2.3; v.ell(x, y, r, r, r, r, (xx, yy, z, u) => (j % 4 === 0 && u < 0.3 && t < 0.85 ? hex('#f6c4ae') : KRAK[Math.max(1, Math.min(6, Math.round(1 + u * 4.4 + (hash3(xx, yy, z) - 0.5))))])); a += cu * (1 + t * 2.2); x += Math.cos(a) * 0.62; y += Math.sin(a) * 0.62; }
    v.ell(3, 8.5 - cu * 40, 3, 1.3, 2.6, 2.6, (xx, yy, z) => (z === 3 ? hex('#2a000c') : (z & 1) ? hex('#d03a50') : hex('#8a1830')));
    B.obj({ id: 'gbArm' + i, body: v, paints: [(q) => q], glow: [] });
  }
}

// ================================================================ 훈련 표적(연습 모드): 과녁 무늬 원반. 적(보랏빛)·광석(호박색)과 헷갈리지 않게 흰색과 붉은색
{
  const WH = pal('#5c6672', '#97a3b0', '#d3dbe2', '#ffffff'), RD = pal('#5a1218', '#9c2028', '#d8353a', '#ff6a5c'), ST = pal('#1a222e', '#2e3a4c', '#4a5a70', '#7288a2'), LG = GLOW.ion;
  const face = (v, c, z, R) => { for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) { const r = Math.hypot(x - c, y - c); if (r > R) continue; const k = Math.floor(r / R * 4.4), P = k % 2 ? WH : RD, lt = (x - c) + (y - c) < 0; v.put(x, y, z + (k < 1 ? 1 : 0), k === 0 ? P[3] : P[lt ? 3 : 2]); } };
  const fly = () => {   // 공중 표적: 과녁 원반 + 네 귀의 추진 통
    const v = new Vox(31, 31, 9), c = 15;
    for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2, x = c + Math.cos(a) * 12.6, y = c + Math.sin(a) * 12.6; v.tube(c + Math.cos(a) * 8, c + Math.sin(a) * 8, 3, x, y, 3, () => 1.3, ramp(ST, 0.3, 0.9, 0.3)); v.cyl(x, y, 1, 5, 2.3, ramp(ST, 0.2, 1, 0.3)); v.cyl(x, y, 0, 0, 1.6, LG); v.cyl(x, y, 6, 6, 1.1, LG); }
    v.cyl(c, c, 1, 4, (u) => 8.5 + 2 * u, ramp(ST, 0, 0.8, 0.3)); v.cyl(c, c, 5, 5, 10.6, WH[1]); face(v, c, 5, 9.8); return v;
  };
  B.obj({ id: 'dummy', body: fly(), paints: [(v) => v], glow: [LG], shadow: 5 });
  const v = new Vox(37, 37, 15), c = 18;   // 지상 표적: 육중한 받침 위의 과녁 탑
  v.cyl(c, c, 0, 2, 17, ramp(ST, 0, 0.5, 0.3)); v.cyl(c, c, 3, 3, 15.5, ST[2]); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; v.cyl(c + Math.cos(a) * 14.5, c + Math.sin(a) * 14.5, 3, 4, 1.5, k % 2 ? LG : ST[3]); }
  v.cyl(c, c, 4, 9, (u) => 9.5 + 1.5 * u, ramp(ST, 0.1, 0.95, 0.3)); v.cyl(c, c, 10, 10, 12.2, WH[1]); face(v, c, 10, 11.4);
  B.obj({ id: 'dummyG', body: v, paints: [(q) => q], glow: [LG], shadow: 1 });
}

// ================================================================ 광석 파수꾼: 오염 광석에서 떨어져 나온 몸. 광석보다 어두운 구릿빛 결정
{
  const BZ = pal('#160b06', '#33190a', '#5a300e', '#87500f', '#b87420', '#e3ad55'), LIT = hex('#ff7a1a'), HOT = hex('#fff0c4');
  // 앞으로 뻗은 포신을 낫 모양 결정 칼날 둘이 감싸고, 등에는 광석처럼 결정 셋이 솟음. 면을 크게 나눠(왼쪽 밝은 면 / 오른쪽 어두운 면) 작은 크기에서도 윤곽이 읽힘
  // k: 칼날이 벌어진 정도 (0 조준: 포신에 바싹 붙음 → 1 쏜 뒤: 활짝 열려 속의 핵이 드러남)
  const warden = (k, f) => {
    const v = new Vox(43, 47, 15), c = 21, br = [0, 0.5, 1, 0.5][f];
    const shard = (bx, by, a, L, w, z0, h) => {   // 끝이 뾰족한 결정 하나: 등마루를 따라 두 면
      const dx = Math.sin(a), dy = -Math.cos(a);
      for (let y = 0; y < 47; y++) for (let x = 0; x < 43; x++) {
        const px = x - bx, py = y - by, t = (px * dx + py * dy) / L, q = px * -dy + py * dx; if (t < 0 || t > 1) continue;
        const W = t < 0.6 ? w * (0.75 + 0.42 * t) : w * (1 - t) / 0.4; if (Math.abs(q) > W) continue;
        const top = z0 + Math.round(h * (1 - Math.abs(q) / (w + 0.6)) + t * 2); for (let z = z0; z <= top; z++) v.put(x, y, z, BZ[z < top ? 1 : Math.abs(q) < 0.5 ? 5 : q * (dy < 0 ? 1 : -1) < 0 ? 4 : 2]);
      }
    };
    shard(c - 3, 14, -0.85, 11, 2.6, 4, 2); shard(c + 3, 14, 0.85, 11, 2.6, 4, 2); shard(c, 14, 0, 14, 3.2, 6, 3);
    // 낫 칼날: 어깨에서 밖으로 돌아 앞으로 굽어 듦. 바깥 날은 밝고 안쪽은 어두움
    const W = 5 + (9.5 + br) * k, L = 27 - 3 * k;
    for (const s of [-1, 1]) for (let i = 0; i <= 130; i++) {
      const t = i / 130, A = Math.PI * (0.1 + 0.82 * t), x = c + s * (2.5 + W * Math.sin(A)), y = 12 + L * t, th = 4.2 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) ** 0.8 * (1 - 0.35 * t) + 0.3;
      const nx = s * L, ny = -W * Math.cos(A) * Math.PI * 0.82, nl = Math.hypot(nx, ny);
      for (let q = 0; q <= th; q += 0.4) { const X = Math.round(x - nx / nl * q), Y = Math.round(y - ny / nl * q), e = q < 0.9, C0 = e ? 5 : q < th * 0.55 ? 3 : 2; for (let z = 4; z <= (e ? 5 : 6); z++) v.put(X, Y, z, BZ[z < (e ? 5 : 6) ? 1 : C0]); }
    }
    // 포신: 한 덩이로 굵게, 끝만 두 갈래
    for (let y = 20; y <= 44; y++) { const w = y < 28 ? 3 : 2; for (let x = c - w; x <= c + w; x++) { if (y > 37 && Math.abs(x - c) < 1) continue; if (y > 42 && Math.abs(x - c) < 2) continue; for (let z = 5; z <= 8; z++) v.put(x, y, z, BZ[z < 8 ? 1 : y === 28 || y === 36 ? 0 : x < c ? 4 : x > c ? 2 : 1]); } }
    // 몸통: 앞뒤로 긴 마름모 결정
    for (let y = 8; y <= 26; y++) for (let x = c - 7; x <= c + 7; x++) { const m = Math.abs(x - c) / 6.4 + Math.abs(y - 16.5) / 10; if (m > 1) continue; const top = 7 + Math.round((1 - m) * 4); for (let z = 2; z <= top; z++) v.put(x, y, z, BZ[z < top ? 1 : x === c ? 5 : x < c ? (y < 16 ? 4 : 3) : y < 16 ? 2 : 3]); }
    // 외눈: 어두운 눈구멍 속의 타는 눈
    for (let y = 14; y <= 22; y++) for (let x = c - 4; x <= c + 4; x++) { const m = Math.hypot((x - c) / 3.7, (y - 18) / 4.3); if (m <= 1) for (let z = 10; z <= 12; z++) v.put(x, y, z, m > 0.74 ? BZ[0] : m > 0.36 ? LIT : HOT); }
    for (let y = 25; y <= 41; y++) if (y !== 28 && y !== 36) for (let z = 7; z <= 8; z++) v.put(c, y, z, k < 0.3 || y < 33 ? LIT : BZ[0]);   // 포신에 차오르는 빛: 겨눌 때 끝까지
    return v;
  };
  [0, 0.5, 1].forEach((k, n) => B.obj({ id: 'warden' + n, body: [0, 1, 2, 3].map((f) => warden(k, f)), fps: 5, paints: HURT, glow: [LIT, HOT], shadow: 5 }));
// 차원문: 세로로 길게 찢긴 뒤 옆으로 벌어지는 구멍. kgateV 는 깊고 어두운 속(빛 아님), kgateR 는 타는 테두리와 속으로 감겨 드는 빛줄기
  // 칸 0~11: 닫힘 → 활짝 (앞 절반은 위아래로 찢기고 뒤 절반에 벌어짐), 12~15: 열린 채 일렁임
  const GW = 61, GH = 57, gate = (n, rim) => {
    const im = new Img(GW, GH), k = Math.min(1, (n + 1) / 12), H = 5 + 21.5 * Math.min(1, k * 1.7) ** 0.8, W = 0.6 + 14 * Math.max(0, (k - 0.3) / 0.7) ** 1.5, cx = 30, cy = 28;
    for (let y = 0; y < GH; y++) {
      const q = (y - cy) / H; if (Math.abs(q) >= 1) continue;
      const L = (s) => W * (1 - q * q) ** 0.62 * (1 + 0.07 * Math.sin(y * 0.31 * s + n * 1.57 + s) + 0.035 * Math.sin(y * 0.9 - n * 3.14 + s * 2)) + 0.35, j = (1 - q * q) * (1.2 * Math.sin(y * 0.2 + 1) + (n < 6 ? 0.8 * Math.sin(y * 0.7) : 0));   // 좌우 테두리가 따로 일렁임
      for (let x = 0; x < GW; x++) {
        const dx = x - cx - j, h = L(dx < 0 ? -1 : 1), d = Math.abs(dx) - h;
        if (!rim) { if (d < 0) im.dot(x, y, d > -1.5 ? [70, 30, 8] : d > -4 ? [36, 14, 6] : [14, 6, 6], Math.min(1, -d * 0.8 + 0.3)); continue; }
        if (d > 0) { im.dot(x, y, [255, 150, 50], Math.max(0, 0.55 - d * 0.13)); continue; }
        const e = Math.max(0, 1 + d / 2.2); if (e > 0) im.dot(x, y, e > 0.6 ? [255, 244, 214] : [255, 190, 90], Math.min(1, 0.25 + e));
        else { const R = Math.hypot(dx / (h || 1), q), A = Math.atan2(q, dx / (h || 1)), s = Math.sin(A * 3 + R * 7 - n * 1.57); if (s > 0.55) im.dot(x, y, [255, 150, 60], (s - 0.55) * 1.1 * R); }   // 속으로 감겨 드는 빛줄기
      }
    }
    return im;
  };
  for (const [id, rim] of [['kgateV', false], ['kgateR', true]]) B.flat({ id, cells: [Array.from({ length: 16 }, (_, n) => gate(n, rim))], fw: GW, fh: GH, pivot: [30, 28], additive: rim, glow: rim, anims: { a: { row: 0, frames: 16, fps: 1, loop: true } } });
  // 도착 충격파: 부드럽게 번지고 군데군데 끊긴 고리 (또렷한 동그라미가 되지 않게)
  { const im = new Img(65, 65); for (let y = 0; y < 65; y++) for (let x = 0; x < 65; x++) { const R = Math.hypot(x - 32, (y - 32) / 0.8), A = Math.atan2(y - 32, x - 32), g = 0.5 + 0.3 * Math.sin(A * 5 + 1) + 0.3 * Math.sin(A * 9 + 4), u = R < 30 ? Math.max(0, 1 - (30 - R) / 13) ** 2 : Math.max(0, 1 - (R - 30) / 2); if (u > 0) im.dot(x, y, [255, 255, 255], Math.max(0, Math.min(1, u * g))); } B.flat({ id: 'kwave', cells: [[im]], fw: 65, fh: 65, pivot: [32, 32], additive: true, glow: true, anims: { a: { row: 0, frames: 1, fps: 1, loop: true } } }); }
}

// ================================================================ 천공 석림: 돌기둥·산꼭대기·탑·뜬 바위와 구워 둔 땅 (karst-models.mjs)
karstModels(B);

// ================================================================ 바다와 섬: 구워 둔 섬 20개 (sea-bake.mjs) · 적이 뿌리내린 자국 (sea-models.mjs)
seaModels(B);
// 새 사막: 구워 둔 거대 지형 4개와 바위 (dune-bake.mjs)
for (const [dir, f] of [['sea', 'isles.json'], ['dune', 'dune.json']]) { const L = JSON.parse(fs.readFileSync(new URL(`./${dir}/${f}`, import.meta.url), 'utf8')).isles; for (const [id, [w, h, , , cw, ch]] of Object.entries(L)) B.sheetFile('sea_' + id, fs.readFileSync(new URL(`./${dir}/${id}.png`, import.meta.url)), { frameW: cw, frameH: ch, pivot: [0, 0], anims: Object.fromEntries(Array.from({ length: h / ch }, (_, i) => ['r' + i, { row: i, dirs: 1, frames: w / cw, fps: 1, loop: true }])) }); }

export default B;
