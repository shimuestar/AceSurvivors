// Susuki 엔진판 페이지를 조립합니다:  node sk/build.mjs  →  susuki.html (저장소 맨 위, 파일 하나로 실행됨)
//
// 저장소의 index.html(게임 전체: 규칙 + 예전 2D 그리기)을 그대로 가져와,
//   1) 엔진 어댑터(sk/web/sk-render.js)와 바닥 셰이더(sk/ground.wgsl)를 끼워 넣고
//   2) 예전 그리기를 "엔진 화면 위의 덧그림 층"으로도 돌 수 있게 몇 군데를 고칩니다 (좌표 변환, 엔진이 그리는 것은 건너뜀).
// 엔진을 켜지 못하면 고친 곳은 모두 예전과 똑같이 동작합니다.
// 엔진(sk/pkg/ace.js · ace_bg.wasm)과 그림 묶음(sk/pkg/assets.pack)을 페이지 안에 함께 담으므로 파일 하나만 열면 됩니다 (file:// 로 열어도 됨).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let count = 0;
function rep(a, b, why) {
  const n = html.split(a).length - 1;
  if (n !== 1) throw new Error(`고칠 자리를 ${n}번 찾음 (1번이어야 함): ${why}\n  ${a.slice(0, 120)}`);
  html = html.replace(a, () => b); count++;
}

// ---- 어댑터와 셰이더를 그리기 모듈 앞에 넣음
const adapter = fs.readFileSync(path.join(here, 'web/sk-render.js'), 'utf8') + '\n' + fs.readFileSync(path.join(here, 'web/sk-perf.js'), 'utf8');
// 석림의 땅 그림(sk/art/karst-bake.mjs)이 쓰는 색표를 셰이더에, 폭포·절터 자리를 어댑터에 넣어 줌
const KB = JSON.parse(fs.readFileSync(path.join(here, 'art/karst-ground.json'), 'utf8')), kr = (n) => KB.ramps.indexOf(n);
// 땅은 부딪히는 기둥·적·탄보다 한 걸음 물러나 보이게, 색표 전체를 남색 쪽으로 조금 가라앉힘
const sink = (c) => [16, 8, 0].reduce((o, b) => o | (Math.round(((c >> b) & 255) * 0.84 + ((0x101c34 >> b) & 255) * 0.13) << b), 0);
const KISLES = JSON.parse(fs.readFileSync(path.join(here, '../index.html'), 'utf8').match(/karst: \{.*?isles: (\[\[.*?\]\])/)[1]).map((q) => `vec3<f32>(${q.map((v) => (v / 2).toFixed(1)).join(', ')})`).join(', ');
// 바다와 섬: 섬 그림(sk/art/sea-bake.mjs)의 색표를 셰이더에, 섬마다의 그림 자리를 어댑터에
const IB = JSON.parse(fs.readFileSync(path.join(here, 'art/sea/isles.json'), 'utf8')), ir = (n) => IB.ramps.indexOf(n);
const isles = fs.readFileSync(path.join(here, 'isles.wgsl'), 'utf8').replace('/*IN*/', IB.pal.length).replace('/*IPAL*/', IB.pal.map((c) => '0x' + c.toString(16) + 'u').join(', ')).replace('/*IRSEA*/', IB.ramps.length).replace('/*IRFLOW*/', IB.ramps.length + 1).replace('/*IRLEAF*/', ir('leaf')).replace('/*IRGRASS*/', ir('grass'));
// 새 사막: 거대 지형과 바위 그림(sk/art/dune-bake.mjs)의 색표와 그림 자리
const DB = JSON.parse(fs.readFileSync(path.join(here, 'art/dune/dune.json'), 'utf8')), dr = (n) => DB.ramps.indexOf(n);
const dunes = fs.readFileSync(path.join(here, 'dunes.wgsl'), 'utf8').replace('/*DN*/', DB.pal.length).replace('/*DPAL*/', DB.pal.map((c) => '0x' + c.toString(16) + 'u').join(', ')).replace('/*DRSAND*/', DB.ramps.length).replace('/*DRLEAF*/', dr('leaf')).replace('/*DRS*/', dr('sand'));
const wgsl = fs.readFileSync(path.join(here, 'ground.wgsl'), 'utf8').replace('/*ISLES*/', () => isles + dunes).replaceAll('/*KN*/', KB.pal.length).replace('/*KPAL*/', KB.pal.map((c) => '0x' + sink(c).toString(16) + 'u').join(', ')).replace('/*KWATER*/', kr('water')).replace('/*KOBS*/', kr('obs')).replace('/*KGLOW*/', kr('glow')).replace('/*KHULL*/', kr('hull')).replace('/*KVIOL*/', kr('viol')).replace('/*KFST*/', kr('fstone')).replace('/*KFLF*/', kr('fleaf')).replace('/*KISLES*/', KISLES);
rep(`\nwindow.PXSPRITES = {`, `\n</script>\n<script type="text/plain" id="sk-wgsl">\n${wgsl}</script>\n<script>\nwindow.SK_ISLES = ${JSON.stringify({ ...IB.isles, ...DB.isles })};\nwindow.SK_KARST = ${JSON.stringify({ seed: KB.seed, falls: KB.falls, sites: KB.sites })};\n${adapter}</script>\n<script>\nwindow.PXSPRITES = {`, '어댑터 삽입');

// ---- 사막 폐허: 터 목록과 함께, 건물 자리의 모래가 터 바닥보다 얼마나 높은지(묻힌 깊이)와 소품을 세우면 안 되는 자리를 내보냄
rep(`  W.ruinSites = ruinSites;\n`, `  W.ruinSites = ruinSites;\n  W.ruinBlocked = ruinBlocked;\n  W.ruinBury = function (S0, u, v) {\n    const gx = Math.round(S0.x + u * S0.ca - v * S0.sa), gy = Math.round(S0.y + u * S0.sa + v * S0.ca), nr = DES_NOROCK;\n    DES_NOROCK = true; const h = desertH(gx, gy, RU_EMPTY, RU_EMPTY, [{ cx0: S0.x, cy0: S0.y, S: S0 }]) - S0.base; DES_NOROCK = nr;\n    return h;\n  };\n`, '폐허 내보내기');

// ---- 속도 측정판(sk/web/sk-perf.js): 게임 루프에서 규칙 계산과 그리기에 걸린 시간을 재서 넘김
rep(`    G.updateCamera(dt);\n    G.update(dt);\n    R.draw(ctx);\n    syncOverlay();\n  }`,
  `    const pf0 = performance.now();\n    G.updateCamera(dt);\n    G.update(dt);\n    const pf1 = performance.now();\n    R.draw(ctx);\n    window.SK.perf.frame(now, pf1 - pf0, performance.now() - pf1);\n    syncOverlay();\n  }`, '속도 측정');

// ---- 빛 레이어(#glow): 화면 전체에 '스크린' 방식으로 섞이는 캔버스라 그래픽 카드가 프레임마다 한 번 더 합성함.
// 엔진 화면에서는 빛을 엔진이 그리므로 거의 비어 있음 → 실제로 그려진 지 0.5초가 지나면 숨겨 합성을 덜어 줌 (HUD 가 빛을 쓰면 다시 보임)
for (const [fn, guard] of [['glow(x, y, r, col, a)', `if (!lg || a <= 0.01 || r <= 0) return;\n    lg.globalAlpha = Math.min(1, a);\n    const R = r * GS;`],
  ['glowLine', `if (!lg || a <= 0.01) return;\n    lg.strokeStyle = col; lg.lineCap = 'round';`],
  ['glowArc', `if (!lg || a <= 0.01 || r <= 0) return;\n    lg.strokeStyle = col; lg.lineCap = 'butt';`],
  ['glowRing', `if (!lg || a <= 0.01 || r <= 0) return;\n    lg.strokeStyle = col;\n`]]) rep(guard, guard.replace('return;', 'return;\n    SK.lgT = now;'), '빛 레이어 사용 표시: ' + fn);
rep(`      if (lg && on) { lg.save(); lg.globalCompositeOperation = 'destination-out';`, `      if (lg && on && !SK.on) { lg.save(); lg.globalCompositeOperation = 'destination-out';`, '빛 레이어 지우기(엔진 화면에서는 필요 없음)');

// ---- 잠행충 조각 그림 미리 만들기: 예전 그림용 회전 그림을 프레임마다 3장씩(장마다 화면 읽기 한 번) 만드는 일. 엔진 화면은 조각을 엔진 모형으로 그리므로 건너뜀
rep(`  function wormWarm() {\n`, `  function wormWarm() {\n    if (SK.on) return;\n`, '잠행충 조각 미리 만들기 건너뜀');
rep(`  function taintsDraw() {\n`, `  function taintsDraw() {\n    if (SK.on) return;   // 엔진 화면에서는 어댑터(taintDraw)가 그림\n`, '오염 자국(옛 그림) 건너뜀');

// ---- 엔진이 몸을 그리는 것(SK.mute)은 예전 그림용 "돌린 그림"·"입체 보기 그림"을 만들지 않음.
// 예전 그리기는 방향마다 그림을 새로 만들어 두는데(만들 때마다 화면 읽기 getImageData 가 한두 번), 엔진 화면에서는 쓰이지 않는 그림이라 헛일이었음.
// 크기를 보고 자리를 계산하는 코드가 있어, 크기만 같은 빈 그림을 돌려줌
rep(`  function rot(cv, a, steps, raw) {\n    let m = rotCache.get(cv);`,
  `  const rotBlankCache = new WeakMap();\n  function rotBlank(cv, raw) {\n    let m = rotBlankCache.get(cv); if (!m) rotBlankCache.set(cv, m = []);\n    const k = raw ? 1 : 0;\n    if (!m[k]) { const w = cv.width, h = cv.height; let D = Math.ceil(Math.hypot(w, h)) + 2; if ((D - w) % 2) D++; m[k] = mkCanvas(D + (raw ? 0 : 2), D + (raw ? 0 : 2)); }\n    return m[k];\n  }\n  function rot(cv, a, steps, raw) {\n    if (window.SK.mute) return rotBlank(cv, raw);   // (이 자리는 SK 선언보다 앞이라 window.SK 로 읽음)\n    let m = rotCache.get(cv);`, '돌린 그림 건너뜀');
rep(`  function voxView(P3, a, phi) {\n`, `  const viewBlankCache = new WeakMap();\n  function viewBlank(M) { let c = viewBlankCache.get(M); if (!c) { const D = Math.ceil(Math.hypot(M.w, M.h)) + 6; viewBlankCache.set(M, c = mkCanvas(D, D)); } return c; }\n  function voxView(P3, a, phi) {\n`, '입체 보기 빈 그림');
rep(`    let v = P3.views.get(key);\n    if (!v) { v = ship3d(P3.M, (hi / VOX_DIRS) * TAU, (ri / VOX_ROLL) * TAU); P3.views.set(key, v); }`,
  `    let v = P3.views.get(key);\n    if (!v && window.SK.mute) return viewBlank(P3.M);\n    if (!v) { v = ship3d(P3.M, (hi / VOX_DIRS) * TAU, (ri / VOX_ROLL) * TAU); P3.views.set(key, v); }`, '입체 보기 건너뜀');
rep(`    let v = S3.views.get(key);\n    if (!v) { v = ship3d(S3.M, (hi / SHIP_DIRS) * TAU, (ri / ROLL_STEPS) * TAU); S3.views.set(key, v); }`,
  `    let v = S3.views.get(key);\n    if (!v && window.SK.mute) return viewBlank(S3.M);\n    if (!v) { v = ship3d(S3.M, (hi / SHIP_DIRS) * TAU, (ri / ROLL_STEPS) * TAU); S3.views.set(key, v); }`, '기체 보기 건너뜀');
// 공중 적의 그림 고르기: 엔진이 그리는 종류는 위 규칙이 적용되게 함
rep(`  function airCv(e) {\n`, `  function airCv(e) { const m0 = SK.mute; SK.mute = SK.on && !!SK.ported[e.type]; const v = airCv_(e); SK.mute = m0; return v; }\n  function airCv_(e) {\n`, '공중 적 그림 고르기');

// ---- 화면 거리: 엔진 화면은 세로가 눌려 같은 점 크기에서도 더 멀리(작게) 보이므로, 자동 거리를 예전보다 약 50% 가깝게 잡음
rep(`  const CAM_WIDE = 1.12;`, `  const CAM_WIDE = 0.75;`, '화면 거리');

// ---- 좌표: 엔진 화면에서는 세로가 SK.sq 만큼 눌리고, 층마다 높이(SK.lift: 공중 = AIR, 지상 = 0)만큼 올려 그림
rep(`const X = (x) => Math.round(x / S) - ox, Y = (y) => Math.round(y / S) - oy;`,
  `const SK = window.SK;\n  const X = (x) => Math.round(x / S) - ox, Y = (y) => (SK.on ? Math.floor((y / S) * SK.sq + 0.5) - SK.oy - SK.lift : Math.round(y / S) - oy);\n  const GL = (e) => (SK.on && e && e.ground ? SK.lift : 0);   // 땅의 적에 붙는 표시는 공중 높이만큼 올리지 않음`, 'X, Y');
rep(`const fX = (x) => x / S - ox, fY = (y) => y / S - oy;`, `const fX = (x) => x / S - ox, fY = (y) => (SK.on ? (y / S) * SK.sq - SK.oy - SK.lift : y / S - oy);`, 'fX, fY');

// ---- 엔진이 몸을 그리는 것은 예전 그림(몸·그림자·테두리)을 건너뜀. 빛·체력바·이펙트는 그대로 겹쳐 그림
rep(`function blit(cv, x, y) { ctx.drawImage(`, `function blit(cv, x, y) { if (SK.mute) return; ctx.drawImage(`, 'blit');
rep(`  function shadow(cv, x, y, k) {\n    if (!PX.shadows) return;`, `  function shadow(cv, x, y, k) {\n    if (!PX.shadows || SK.mute) return;`, 'shadow');
rep(`  function rim(cv, x, y, col, a) {\n`, `  function rim(cv, x, y, col, a) {\n    if (SK.mute) return;\n`, 'rim');
// 지상 적
rep(`    for (const e of G.enemies) {\n      if (!e.ground || e.dead || e.type === 'rig'`, `    for (const e of G.enemies) {\n      SK.mute = SK.on && !!SK.ported[e.type]; SK.prim = SK.mute && !!SK.hard[e.type];\n      if (!e.ground || e.dead || e.type === 'rig'`, 'ground 루프');
rep(`      if (e.riseAge != null) ambushBurst(e, x, y);\n      hpBar(e, x, y);\n    }\n  }`, `      SK.mute = false;\n      if (e.riseAge != null) ambushBurst(e, x, y);\n      hpBar(e, x, y);\n    }\n    SK.mute = false; SK.prim = false;\n  }`, 'ground 끝');
rep(`        { const L = sp.turretHead.height / 2 - 3, sx0 = x + 2,`, `        if (!SK.mute) { const L = sp.turretHead.height / 2 - 3, sx0 = x + 2,`, '포신 그림자');
rep(`      if (rising) { const ez = 1 - (1 - e.rise) * (1 - e.rise); ctx.save();`, `      if (rising && !SK.mute) { const ez = 1 - (1 - e.rise) * (1 - e.rise); ctx.save();`, '매복 솟기');
rep(`      if (rising) ctx.restore();`, `      if (rising && !SK.mute) ctx.restore();`, '매복 솟기 끝');
rep(`        hitBlit(cv, e, x, y);\n        hiveDamage(e, cv, x, y);\n        hiveBloom(e, x, y);`, `        hitBlit(cv, e, x, y);\n        if (!SK.mute) { hiveDamage(e, cv, x, y); hiveBloom(e, x, y); }`, '둥지');
rep(`      if (e.sea) { const wv = (now * 0.8 + e.x * 0.01) % 1;`, `      if (e.sea && !SK.mute) { const wv = (now * 0.8 + e.x * 0.01) % 1;`, '바다 물결 고리');
rep(`        if (e.sea) octo(e, x, y); else { fleshPad(e, x, y); shadow(sp.turret, x, y, 0.2); hitBlit(sp.turretD[dmgStage(e)], e, x, y); }`, `        if (SK.mute) { /* 엔진이 그림 */ } else if (e.sea) octo(e, x, y); else { fleshPad(e, x, y); shadow(sp.turret, x, y, 0.2); hitBlit(sp.turretD[dmgStage(e)], e, x, y); }`, '포탑 받침');
rep(`        if (e.sea) octo(e, x, y); else { fleshPad(e, x, y); shadow(cv, x, y, 0.2); }`, `        if (SK.mute) { /* 엔진이 그림 */ } else if (e.sea) octo(e, x, y); else { fleshPad(e, x, y); shadow(cv, x, y, 0.2); }`, '포자낭 받침');
// 해파리 갓 (직접 그리는 자리)
rep(`    if (st.rim.a > 0) rim(cv, x, y, st.rim.foe, st.rim.a);\n    ctx.drawImage(cv, Math.round(x - w / 2), Math.round(y - h / 2), w, h);\n    if (e.flash > 0) { ctx.globalAlpha = 0.6;`, `    if (st.rim.a > 0) rim(cv, x, y, st.rim.foe, st.rim.a);\n    if (!SK.mute) ctx.drawImage(cv, Math.round(x - w / 2), Math.round(y - h / 2), w, h);\n    if (e.flash > 0 && !SK.mute) { ctx.globalAlpha = 0.6;`, '해파리 갓');
// 공중 적
rep(`    for (const [e, cv, x, y] of list) if (emk(e) > 0.7) if (e.type === 'boss') bossShadow`, `    for (const [e, cv, x, y] of list) if (emk(e) > 0.7 && !(SK.on && SK.ported[e.type])) if (e.type === 'boss') bossShadow`, '공중 그림자');
rep(`      const y = y0;\n      const ek = emk(e);\n      if (ek < 1) {`, `      const y = y0;\n      const ek = emk(e);\n      SK.mute = SK.on && !!SK.ported[e.type];\n      if (ek < 1 && SK.mute) continue;\n      if (ek < 1) {`, '공중 루프');
rep(`    krSteam(); krSevDraw();\n    for (const e of G.enemies) if (e.ground && !e.dead && e.stun > 0`, `    SK.mute = false;\n    krSteam(); krSevDraw();\n    for (const e of G.enemies) if (e.ground && !e.dead && e.stun > 0`, '공중 끝');
rep(`      if (e.type === 'boss') { bossAltDraw(e, cv, x, y);`, `      if (e.type === 'boss') { if (!SK.mute) bossAltDraw(e, cv, x, y);`, '보스 몸');

// 광선 갑충: 자세 계산은 그대로 돌리되 몸은 엔진이 그림. 꼬리 마디 위치를 넘기고, 광선이 나가는 자리는 눌린 화면에 맞춤
rep(`      const pp = P(u, v); blit(B.orb[i][i & 1], pp[0], pp[1]); tps.push(pp);`, `      const pp = P(u, v); blit(B.orb[i][i & 1], pp[0], pp[1]); tps.push(pp);\n      if (SK.mute) (e._uv || (e._uv = []))[i] = [u, v];`, '갑충 꼬리 넘김');
rep(`    e._tp = tps.map((q) => [q[0] + ox0, q[1] + oy0]); e._pp = [orgP[0] + ox0, orgP[1] + oy0]; e._ap = [abP[0] + ox0, abP[1] + oy0];\n    ctx.drawImage(B.buf, ox0, oy0);\n    if (flash) {`,
  `    const qy = (v) => (SK.mute ? oy0 + c0 + (v - c0) * SK.sq : v + oy0);\n    e._tp = tps.map((q) => [q[0] + ox0, qy(q[1])]); e._pp = [orgP[0] + ox0, qy(orgP[1])]; e._ap = [abP[0] + ox0, qy(abP[1])];\n    if (!SK.mute) ctx.drawImage(B.buf, ox0, oy0);\n    if (flash && !SK.mute) {`, '갑충 몸');
// 가오리
rep(`    const put = (cv, qx, qy) => ctx.drawImage(cv, b0x, b0y, bw_, bh_, ox0 + b0x + qx, oy0 + b0y + qy, bw_, bh_);`, `    const put = (cv, qx, qy) => { if (!SK.mute) ctx.drawImage(cv, b0x, b0y, bw_, bh_, ox0 + b0x + qx, oy0 + b0y + qy, bw_, bh_); };`, '가오리 몸');
rep(`    for (let i = 4; i < TN - 1; i++) {\n      const a = tp[i], b = tp[i + 1], x0 = Math.round(a[0] - 0.5 + ox0)`, `    if (!SK.mute) for (let i = 4; i < TN - 1; i++) {\n      const a = tp[i], b = tp[i + 1], x0 = Math.round(a[0] - 0.5 + ox0)`, '가오리 꼬리');
rep(`    { const tx = tip[0] - tq[0], ty = tip[1] - tq[1], tn = Math.hypot(tx, ty) || 1, hx = tip[0] - 0.5 + ox0`, `    if (!SK.mute) { const tx = tip[0] - tq[0], ty = tip[1] - tq[1], tn = Math.hypot(tx, ty) || 1, hx = tip[0] - 0.5 + ox0`, '가오리 꼬리 끝');
// 군체 모함
rep(`    const tent = (a0, len, segs, th0, bulb, ph, sway, flow) => {   // 촉수 한 가닥: 뿌리 굵고 끝 가늘게, 물결 + 뒤로 끌림\n`, `    const tent = (a0, len, segs, th0, bulb, ph, sway, flow) => {   // 촉수 한 가닥: 뿌리 굵고 끝 가늘게, 물결 + 뒤로 끌림\n      if (SK.mute) return;\n`, '모함 촉수');
rep(`    if (st.rim.a > 0) { const t = tint(cv, st.rim.foe); ctx.globalAlpha = st.rim.a; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(t, x0 + dx, y0 + dy, w, h); ctx.globalAlpha = 1; }\n    ctx.drawImage(cv, x0, y0, w, h);\n    if (e.flash > 0) { ctx.globalAlpha = 0.35; ctx.drawImage(tint(cv, '#ffffff'), x0, y0, w, h); ctx.globalAlpha = 1; }\n    if (chg > 0) { ctx.globalAlpha = 0.2 * chg; ctx.drawImage(tint(cv, '#c6ff7a'), x0, y0, w, h); ctx.globalAlpha = 1; }`,
  `    if (!SK.mute) {\n    if (st.rim.a > 0) { const t = tint(cv, st.rim.foe); ctx.globalAlpha = st.rim.a; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(t, x0 + dx, y0 + dy, w, h); ctx.globalAlpha = 1; }\n    ctx.drawImage(cv, x0, y0, w, h);\n    if (e.flash > 0) { ctx.globalAlpha = 0.35; ctx.drawImage(tint(cv, '#ffffff'), x0, y0, w, h); ctx.globalAlpha = 1; }\n    if (chg > 0) { ctx.globalAlpha = 0.2 * chg; ctx.drawImage(tint(cv, '#c6ff7a'), x0, y0, w, h); ctx.globalAlpha = 1; }\n    }`, '모함 갓');
rep(`      if (k < n) { const wv = Math.sin(now * 6 + k * 1.7);`, `      if (k < n && !SK.mute) { const wv = Math.sin(now * 6 + k * 1.7);`, '모함 벌집 칸');
// 기름 풍선
rep(`    if (st.rim.a > 0 && up >= 1) { ctx.globalAlpha = st.rim.a; const t = tint(fr, st.rim.foe);`, `    if (st.rim.a > 0 && up >= 1 && !SK.mute) { ctx.globalAlpha = st.rim.a; const t = tint(fr, st.rim.foe);`, '풍선 테두리');
rep(`    ctx.drawImage(im, Math.round(x - w / 2), Math.round(y - h * 0.36) + bob, w, h);`, `    if (!SK.mute) ctx.drawImage(im, Math.round(x - w / 2), Math.round(y - h * 0.36) + bob, w, h);`, '풍선 몸');

// ---- 4차: 따개비 · 거머리 촉수 · 광선 문어 2종 · 잠행충 · 유정 진드기
// 따개비: 껍데기는 엔진이. 덮개판·알 주머니 점은 끄고, 빛·깃털 다리·고리는 그대로 (진드기 등 위의 것은 그 높이만큼 올려 그림)
rep(`      if (e.type === 'barnacle') { barnacleDraw(e, x, y); hpBar(e, x, y); continue; }`, `      if (e.type === 'barnacle') { const by = SK.mute ? y - SK.barnAlt(e) : y; barnacleDraw(e, x, by); hpBar(e, x, by); continue; }`, '따개비 높이');
rep(`    else for (let i = 0; i < 5; i++) {   // 유생 따개비: 밑동 둘레에 알 주머니가 꿈틀거림`, `    else if (!SK.mute) for (let i = 0; i < 5; i++) {   // 유생 따개비: 밑동 둘레에 알 주머니가 꿈틀거림`, '따개비 알 주머니');
rep(`    for (const h of B.holes[di]) {\n      const as = Math.abs(h.s); let col;`, `    if (!SK.mute) for (const h of B.holes[di]) {\n      const as = Math.abs(h.s); let col;`, '따개비 덮개판');
rep(`    const ax = xs + B.ap[di][0], ay = y + B.ap[di][1];\n    if (RK) {`, `    const ax = SK.mute ? xs : xs + B.ap[di][0], ay = SK.mute ? y - 9 : y + B.ap[di][1];\n    if (RK) {`, '따개비 구멍 자리');
// 거머리: 몸통·촉수·빨판을 점·선·원으로 직접 그리므로 그 동안 SK.prim 으로 끔. 잘려 떨어지는 조각과 체력바는 그대로
rep(`      if (e.type === 'leech') { leech(e, x, y); hpBar(e, x, y); continue; }`, `      if (e.type === 'leech') { leech(e, x, y); SK.prim = false; hpBar(e, x, y); continue; }`, '거머리 체력바');
rep(`    if (e.burst && e.burst.tear) severed(e, now);`, `    if (e.burst && e.burst.tear) { const pm = SK.prim; SK.prim = false; severed(e, now); SK.prim = pm; }`, '거머리 잘린 조각');
rep(`  function rect(x, y, w, h, col) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }`, `  function rect(x, y, w, h, col) { if (SK.prim) return; ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }`, 'rect');
rep(`  function disc(cx, cy, r, col) {\n    if (!(r < 400)) return;`, `  function disc(cx, cy, r, col) {\n    if (!(r < 400) || SK.prim) return;`, 'disc');
rep(`  function discFast(cx, cy, r, col) {\n    if (!(r < 400)) return;`, `  function discFast(cx, cy, r, col) {\n    if (!(r < 400) || SK.prim) return;`, 'discFast');
rep(`  function line(x0, y0, x1, y1, col, w) {\n    ctx.fillStyle = col;`, `  function line(x0, y0, x1, y1, col, w) {\n    if (SK.prim) return;\n    if (SK.beam) return SK.cline(x0 + 0.5, y0 + 0.5, x1 + 0.5, y1 + 0.5, col, ctx.globalAlpha, w);\n    ctx.fillStyle = col;`, 'line');
// 광선 문어: 자세 계산은 그대로. 다리·주둥이 마디는 공 사슬로, 머리는 스택 모형으로. 효과가 붙는 자리는 눌린 화면에 맞춤
rep(`    const arms = krArms(e, P, ks, ds, sd, amp, spd, R);`, `    SK.cur = SK.mute ? { e, ox: c0, oy: c0, alt: SK.AIR } : null;\n    const arms = krArms(e, P, ks, ds, sd, amp, spd, R);`, '문어 기준점');
rep(`  function krDrawArm(pts) {\n`, `  function krDrawArm(pts) {\n    if (SK.cur) { SK.arm(pts, pts.dark ? 8 : 6); return; }\n`, '문어 다리');
rep(`      chain(bx, pts, KRK, 'kr', 2);\n      drawMaw(u1,`, `      if (SK.cur) SK.arm(pts, 6); else chain(bx, pts, KRK, 'kr', 2);\n      drawMaw(u1,`, '문어 주둥이');
rep(`    ctx = main;\n    const jx = ks === 'condense' && ck > 0.25 ?`, `    ctx = main; SK.cur = null;\n    const jx = ks === 'condense' && ck > 0.25 ?`, '문어 기준점 끝');
rep(`    if (st.rim.a > 0) { const t = tint(sp.krBuf, st.rim.foe); ctx.globalAlpha = st.rim.a; for (const [ddx, ddy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(t, ox + ddx, oy + ddy); ctx.globalAlpha = 1; }\n    ctx.drawImage(sp.krBuf, ox, oy);\n    if (flash) {`,
  `    if (st.rim.a > 0 && !SK.mute) { const t = tint(sp.krBuf, st.rim.foe); ctx.globalAlpha = st.rim.a; for (const [ddx, ddy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(t, ox + ddx, oy + ddy); ctx.globalAlpha = 1; }\n    if (SK.mute) SK.kraken(e, A, lv, ks, jx, jy); else ctx.drawImage(sp.krBuf, ox, oy);\n    if (flash && !SK.mute) {`, '문어 몸');
rep(`    const sc = (q) => [q[0] + ox, q[1] + oy];\n    e._kEyes = e._kEyeL.map(sc);`, `    const sc = (q) => [q[0] + ox, SK.mute ? y + jy + (q[1] - c0) * SK.sq : q[1] + oy];\n    e._kEyes = e._kEyeL.map(sc);`, '문어 효과 자리');
// 대왕 광선 문어: 화면에 직접 그리므로, 엔진 화면에서는 그리는 동안 세로를 눌러(기울어진 평면) 남은 덧그림(실 촉수·입·경고선·빛)을 맞춤
rep(`    const main = ctx; main.globalAlpha = enterK;\n`, `    const main = ctx; main.globalAlpha = enterK;\n    const skk = SK.mute, skw = (sy) => (skk ? e.y + (sy - y) * S : (sy + oy) * S), sks = (q) => (skk ? [q[0], y + (q[1] - y) * SK.sq, q[2]] : q);\n    if (skk) { main.save(); main.translate(0, y); main.scale(1, SK.sq); main.translate(0, -y); SK.cur = { e, ox: x, oy: y, alt: SK.AIR }; }\n`, '대왕 문어 눌림');
rep(`      chain(main, pts, KRK, 'kr', 3);\n      for (let j = 3; j < pts.length; j += lanceOn ? 3 : 2) {`, `      if (skk) SK.arm(pts, 6); else chain(main, pts, KRK, 'kr', 3);\n      if (!skk) for (let j = 3; j < pts.length; j += lanceOn ? 3 : 2) {`, '대왕 문어 다리');
rep(`        mouthsW[i] = [(cx2 + c2 * 2 + ox) * S, (cy2 + s2 * 2 + oy) * S];`, `        mouthsW[i] = [(cx2 + c2 * 2 + ox) * S, skw(cy2 + s2 * 2)];`, '대왕 문어 다리 입 (월드)');
rep(`        if (mm && !mm.dead && f2 < 0.24) { const mx2 = fX(mm.x), my2 = fY(mm.y),`, `        if (mm && !mm.dead && f2 < 0.24) { const mx2 = fX(mm.x), my2 = skk ? y + (fY(mm.y) - y) / SK.sq : fY(mm.y),`, '대왕 문어 점액 줄');
rep(`          const wx = (cx2 + ox) * S, wy = (cy2 + oy) * S;`, `          const wx = (cx2 + ox) * S, wy = skw(cy2);`, '대왕 문어 체액');
rep(`    for (let k = 0; k < 4; k++) { const a = A + Math.PI / 4 + k * Math.PI / 2, cxo = x + Math.cos(a) * RB * 0.66,`, `    if (!skk) for (let k = 0; k < 4; k++) { const a = A + Math.PI / 4 + k * Math.PI / 2, cxo = x + Math.cos(a) * RB * 0.66,`, '대왕 문어 장기');
rep(`    disc(Math.round(x), Math.round(y), Math.round(RB * 0.2), hot > 0.7 ? '#ffd6f4' : '#ff3ad8');`, `    if (!skk) disc(Math.round(x), Math.round(y), Math.round(RB * 0.2), hot > 0.7 ? '#ffd6f4' : '#ff3ad8');`, '대왕 문어 핵');
rep(`    { const flap = 1 + 0.7 * Math.max(0, 1 - pj / 0.9) + 0.3 * (1 - br), N = 120, pts = [];`, `    if (!skk) { const flap = 1 + 0.7 * Math.max(0, 1 - pj / 0.9) + 0.3 * (1 - br), N = 120, pts = [];`, '대왕 문어 치마');
rep(`    main.globalAlpha = enterK * 0.74; blit(bell, x, y); main.globalAlpha = enterK;`, `    main.globalAlpha = enterK * 0.74; blit(bell, x, y); main.globalAlpha = enterK;\n    if (skk) SK.k2(e, A, enterK, sq);`, '대왕 문어 몸');
rep(`    for (let k = 0; k < 16; k++) { const a = A + (k + 0.5) * TAU / 16, b2 = 0.5 + 0.5 * Math.sin(now * (4 + 6 * hot) - k * 0.8),`, `    if (!skk) for (let k = 0; k < 16; k++) { const a = A + (k + 0.5) * TAU / 16, b2 = 0.5 + 0.5 * Math.sin(now * (4 + 6 * hot) - k * 0.8),`, '대왕 문어 갓 둘레 점');
rep(`      for (let k = 0; k < 9; k++) { const u = 6 - k * 4.6, b2 = 0.5 + 0.5 * Math.sin(now * (3 + 7 * hot) + k * 0.9), q = P(u, 0);`, `      if (!skk) for (let k = 0; k < 9; k++) { const u = 6 - k * 4.6, b2 = 0.5 + 0.5 * Math.sin(now * (3 + 7 * hot) + k * 0.9), q = P(u, 0);`, '대왕 문어 등줄기 점');
rep(`chain(main, pts, KRK, 'kr', 2); }`, `if (skk) SK.arm(pts, 6); else chain(main, pts, KRK, 'kr', 2); }`, '대왕 문어 주둥이');
rep(`      const dot = (du, dv, c) => pxSet(Math.round(ex + tx * du + nx * dv - 0.5), Math.round(ey + ty * du + ny * dv - 0.5), c);`, `      const dot = (du, dv, c) => { if (!skk) pxSet(Math.round(ex + tx * du + nx * dv - 0.5), Math.round(ey + ty * du + ny * dv - 0.5), c); };`, '대왕 문어 눈');
rep(`    e._kM = P(u1, 0); e._kC = [x, y]; e._kEyes = eyes; e._kTips = tips;\n    K2LAST = { t: G.t, A, lv, arms: arms.map((pts) => pts.map(([px, py, r]) => [(px + ox) * S, (py + oy) * S, r])) };`,
  `    e._kM = sks(P(u1, 0)); e._kC = [x, y]; e._kEyes = eyes.map(sks); e._kTips = tips.map(sks);\n    K2LAST = { t: G.t, A, lv, arms: arms.map((pts) => pts.map(([px, py, r]) => [(px + ox) * S, skw(py), r])) };`, '대왕 문어 효과 자리');
rep(`const o = pts.filter((_, j) => j % 2 === 0).map((q) => [q[0], q[1], q[2]]); o.ph = pts.ph; return o; });`, `const o = pts.filter((_, j) => j % 2 === 0).map((q) => sks([q[0], q[1], q[2]])); o.ph = pts.ph; return o; });`, '대왕 문어 다리 자리');
rep(`    if (enterK < 1) { glowRing(x + 0.5, y + 0.5, RB * (0.6 + 1.6 * enterK), 1.2, KR_COL, 0.7 * (1 - enterK)); }\n  }`, `    if (enterK < 1) { glowRing(x + 0.5, y + 0.5, RB * (0.6 + 1.6 * enterK), 1.2, KR_COL, 0.7 * (1 - enterK)); }\n    if (skk) { main.restore(); main.globalAlpha = 1; SK.cur = null; }\n  }`, '대왕 문어 눌림 끝');
// 잠행충: 마디마다 엔진에 넘김 (솟은 높이만큼 덧그림도 내려 맞춤)
rep(`      const x = X(q.x) + Math.round(jx), y = Y(q.y) + Math.round(jy), sc = (0.46 + 0.54 * q.h) * (1 - q.k * 0.04) * (1 - 0.1 * sq);`, `      const x = X(q.x) + Math.round(jx), y = Y(q.y) + Math.round(jy) + (SK.mute ? Math.round((1 - q.h) * (SK.AIR - 4)) : 0), sc = (0.46 + 0.54 * q.h) * (1 - q.k * 0.04) * (1 - 0.1 * sq);\n      if (SK.mute) SK.wormSeg(w, q, jx, jy, fl, sc, open, q.k === d.seg - 1);`, '잠행충 마디');
rep(`      ctx.drawImage(cv, Math.round(x - ww / 2), Math.round(y - hh / 2), ww, hh);\n      if (fl > 0) { ctx.globalAlpha = Math.min(1, fl * 1.1); ctx.drawImage(tint(cv, '#ffffff'), Math.round(x - ww / 2), Math.round(y - hh / 2), ww, hh); ctx.globalAlpha = 1; glow(x + 0.5, y + 0.5, 16 * sc, '#fff2c0', 0.5 * fl); }`,
  `      if (!SK.mute) ctx.drawImage(cv, Math.round(x - ww / 2), Math.round(y - hh / 2), ww, hh);\n      if (fl > 0) { if (!SK.mute) { ctx.globalAlpha = Math.min(1, fl * 1.1); ctx.drawImage(tint(cv, '#ffffff'), Math.round(x - ww / 2), Math.round(y - hh / 2), ww, hh); ctx.globalAlpha = 1; } glow(x + 0.5, y + 0.5, 16 * sc, '#fff2c0', 0.5 * fl); }`, '잠행충 몸');
rep(`    const x = X(w.x), y = Y(w.y), ca = Math.cos(w.a), sa = Math.sin(w.a), pant = Math.sin(w.t * 9) > 0.2 || ha < 0.45;`, `    const x = X(w.x), y = Y(w.y) + (SK.mute ? SK.AIR - 6 : 0), ca = Math.cos(w.a), sa = Math.sin(w.a), pant = Math.sin(w.t * 9) > 0.2 || ha < 0.45;\n    if (SK.mute) SK.wormPeek(w, pk, jx, jy, hfl, pant);`, '잠행충 내민 머리');
rep(`    ctx.drawImage(neck, Math.round(x - ca * 5 - nw / 2) + (jx >> 1), Math.round(y - sa * 5 + 2 - nh / 2) + (jy >> 1), nw, nh);\n    if (hfl > 0) { ctx.globalAlpha = hfl * 0.8;`, `    if (!SK.mute) ctx.drawImage(neck, Math.round(x - ca * 5 - nw / 2) + (jx >> 1), Math.round(y - sa * 5 + 2 - nh / 2) + (jy >> 1), nw, nh);\n    if (hfl > 0 && !SK.mute) { ctx.globalAlpha = hfl * 0.8;`, '잠행충 목');
rep(`    ctx.drawImage(cv, Math.round(hx - ww / 2), Math.round(hy - hh / 2), ww, hh);\n    if (hfl > 0) { ctx.globalAlpha = Math.min(1, hfl * 1.1); ctx.drawImage(tint(cv, '#ffffff'), Math.round(hx - ww / 2), Math.round(hy - hh / 2), ww, hh); ctx.globalAlpha = 1; glow(`,
  `    if (!SK.mute) ctx.drawImage(cv, Math.round(hx - ww / 2), Math.round(hy - hh / 2), ww, hh);\n    if (hfl > 0) { if (!SK.mute) { ctx.globalAlpha = Math.min(1, hfl * 1.1); ctx.drawImage(tint(cv, '#ffffff'), Math.round(hx - ww / 2), Math.round(hy - hh / 2), ww, hh); ctx.globalAlpha = 1; } glow(`, '잠행충 머리');
// 유정 진드기: 몸 전체를 엔진이 (어댑터의 ticks). 예전 그리기는 빛·박격포 불빛·기름 방울만 남김
rep(`    for (const T of L) {\n      if (T.gone || !vis(T.x, T.y, 420)) continue;\n      const x = X(T.x), y = Y(T.y), dead = T.dead, e = T.e, age = dead ? G.t - T.deadT : 0, burnt = dead && age > 1;`, `    for (const T of L) {\n      if (T.gone || !vis(T.x, T.y, 420)) continue;\n      SK.mute = SK.prim = SK.on;\n      const x = X(T.x), y = Y(T.y), dead = T.dead, e = T.e, age = dead ? G.t - T.deadT : 0, burnt = dead && age > 1;`, '진드기 시작');
rep(`      ctx.drawImage(burnt ? tint(B.legs, '#1c1210') : B.legs, Math.round(x - B.legs.width / 2), Math.round(y - B.legs.height / 2));\n      if (burnt) {`, `      if (!SK.mute) ctx.drawImage(burnt ? tint(B.legs, '#1c1210') : B.legs, Math.round(x - B.legs.width / 2), Math.round(y - B.legs.height / 2));\n      if (burnt && !SK.mute) {`, '진드기 다리');
rep(`      const dk = (cv, dx, dy) => { ctx.drawImage(fl ? tint(cv, '#ffffff') : cv, dx, dy);`, `      const dk = (cv, dx, dy) => { if (SK.mute) return; ctx.drawImage(fl ? tint(cv, '#ffffff') : cv, dx, dy);`, '진드기 몸');
rep(`          if (PX.shadows && sh > 0.2) { ctx.globalAlpha = st.shadow.alpha * 0.6; ctx.drawImage(tint(cv, st.shadow.col), dx + 4, dy + 6); ctx.globalAlpha = 1; }\n          dk(cv, dx, dy); }`, `          if (PX.shadows && sh > 0.2 && !SK.mute) { ctx.globalAlpha = st.shadow.alpha * 0.6; ctx.drawImage(tint(cv, st.shadow.col), dx + 4, dy + 6); ctx.globalAlpha = 1; }\n          dk(cv, dx, dy); }`, '진드기 껍질 그림자');
rep(`        ctx.globalAlpha = st.shadow.alpha; ctx.drawImage(tint(hc, st.shadow.col), lx + 4, ly + 6); ctx.globalAlpha = 1;\n        dk(hc, lx, ly);`, `        if (!SK.mute) { ctx.globalAlpha = st.shadow.alpha; ctx.drawImage(tint(hc, st.shadow.col), lx + 4, ly + 6); ctx.globalAlpha = 1; }\n        dk(hc, lx, ly);`, '진드기 머리 그림자');
rep(`          for (const [ex, ey] of B.eyes) { const px = lx + B.headA.x + ex, py = ly + B.headA.y + ey; rect(px - 1, py - 1, 3, 3, col);`, `          if (!SK.mute) for (const [ex, ey] of B.eyes) { const px = lx + B.headA.x + ex, py = ly + B.headA.y + ey; rect(px - 1, py - 1, 3, 3, col);`, '진드기 눈');
rep(`  function tickHigh() {\n`, `  function tickHigh() {\n    SK.mute = SK.prim = false;\n`, '진드기 끝');

// ---- 플레이어: 몸은 엔진이, 분사·쉴드·비행운 같은 빛과 선은 예전 그리기가 겹쳐 그림
rep(`    let y = (bh >> 1) + Math.round((p.y - G.cam.y) / S) - shy;\n    x += hk.ox; y += hk.oy;`,
  `    let y = (bh >> 1) + Math.round(((p.y - G.cam.y) / S) * (SK.on ? SK.sq : 1)) - shy;   // 엔진 화면도 기체·카메라를 한 번에 반올림 (따로 하면 한 점씩 떨림)\n    const skx0 = x, sky0 = y;\n    x += hk.ox; y += hk.oy;`, '플레이어 위치');
rep(`    if (p.crash != null) { crashShip(p, S3, x, y); return; }`,
  `    if (SK.on) SK.pl = { phi, ship: ship.id, dx: x - skx0, dy: y - sky0, flash: hk.tint ? hk.ta : 0 };\n    if (p.crash != null) { if (!SK.on) crashShip(p, S3, x, y); return; }`, '플레이어 넘김');
rep(`    const cv = shipView(S3, headIx * (TAU / SHIP_DIRS), phi), base = { height: S3.h };\n    shadow(cv, x, y, 1);`,
  `    const mu0 = SK.mute; SK.mute = SK.on;   // 몸은 엔진이 그리므로 방향별 기체 그림을 새로 만들지 않음\n    const cv = shipView(S3, headIx * (TAU / SHIP_DIRS), phi), base = { height: S3.h };\n    SK.mute = mu0;\n    if (!SK.on) shadow(cv, x, y, 1);`, '플레이어 그림자');
rep(`    if (st.rim.a > 0) rim(cv, x, y, st.rim.ally, st.rim.a);\n    blit(cv, x, y);\n    if (hk.tint) {`, `    if (st.rim.a > 0 && !SK.on) rim(cv, x, y, st.rim.ally, st.rim.a);\n    if (!SK.on) blit(cv, x, y);\n    if (hk.tint && !SK.on) {`, '플레이어 몸');
// 분사 불꽃·보조 분사의 방향도 화면에서 세로로 눌림
rep(`    const at = (r, f) => [x + ca * f + rx * r * cphi, y + sa * f + ry * r * cphi];`, `    const skq = SK.on ? SK.sq : 1;\n    const at = (r, f) => [x + ca * f + rx * r * cphi, y + (sa * f + ry * r * cphi) * skq];`, '분사 자리');
rep(`    const jet = (q, dx, dy, len, w, cols, gas) => {\n`, `    const jet = (q, dx, dy, len, w, cols, gas) => {\n      dy *= skq;\n`, '분사 방향');

// ---- 탄·미사일·폭탄·보석: 몸은 엔진이, 빛·꼬리·조준선은 예전 그리기가 겹쳐 그림
rep(`    for (const b of G.pbullets) {\n      if (b.hid || !vis(b.x, b.y, 40)) continue;`, `    for (const b of G.pbullets) {\n      if (SK.on || b.hid || !vis(b.x, b.y, 40)) continue;`, '아군 탄');
rep(`        glow(bx, by, 3.5, '#ff5ad8', 0.75 * fade); continue;\n      }`, `        glow(bx, by, 3.5, '#ff5ad8', 0.75 * fade); continue;\n      }\n      if (SK.on) continue;`, '적 탄');
rep(`      const x = X(m.x), y = Y(m.y), cv = rot(m.mini ? sp.mini : sp.missile, m.a + Math.PI / 2, ROT);\n      shadow(cv, x, y, 0.7);\n      if (m.speed > C.missile.launchSpeed + 60) {\n        const ca = Math.cos(m.a), sa = Math.sin(m.a);`,
  `      const x = X(m.x), y = Y(m.y), cv = rot(m.mini ? sp.mini : sp.missile, m.a + Math.PI / 2, ROT);\n      SK.mute = SK.on;\n      shadow(cv, x, y, 0.7);\n      if (m.speed > C.missile.launchSpeed + 60) {\n        const ca = Math.cos(m.a), sa = Math.sin(m.a) * (SK.on ? SK.sq : 1);`, '아군 미사일');
rep(`      if (st.rim.a > 0) rim(cv, x, y, st.rim.allyShot, st.rim.a);\n      blit(cv, x, y);\n    }`, `      if (st.rim.a > 0) rim(cv, x, y, st.rim.allyShot, st.rim.a);\n      blit(cv, x, y);\n      SK.mute = false;\n    }`, '아군 미사일 끝');
rep(`      if (m.kind === 'prox') { k2MslDraw(m, cv, x, y); continue; }\n      shadow(cv, x, y, 0.7);\n      if (m.homing) {\n        const ma = m.va ?? m.a, d = (vp ? 12 : 10) / S + 1, tx = x + 0.5 - Math.cos(ma) * d, ty = y + 0.5 - Math.sin(ma) * d;`,
  `      if (m.kind === 'prox') { k2MslDraw(m, cv, x, y); continue; }\n      SK.mute = SK.on;\n      const skq = SK.on ? SK.sq : 1;\n      shadow(cv, x, y, 0.7);\n      if (m.homing) {\n        const ma = m.va ?? m.a, d = (vp ? 12 : 10) / S + 1, tx = x + 0.5 - Math.cos(ma) * d, ty = y + 0.5 - Math.sin(ma) * d * skq;`, '적 미사일');
rep(`          const playing = G.state === 'playing', ca = Math.cos(ma), sa = Math.sin(ma);\n          if (m.st === 'launch') {`, `          const playing = G.state === 'playing', ca = Math.cos(ma), sa = Math.sin(ma) * skq;\n          if (m.st === 'launch') {`, '적 미사일 분사 방향');
rep(`          glowLine(tx, ty, tx - Math.cos(ma) * 7, ty - Math.sin(ma) * 7, 1, '#ff3d7a', 0.7);`, `          glowLine(tx, ty, tx - Math.cos(ma) * 7, ty - Math.sin(ma) * 7 * skq, 1, '#ff3d7a', 0.7);`, '적 미사일 꼬리');
rep(`      if (vp && m.rise && m.st === 'turn') RISEQ.push(() => blit(cv, x, y));   // 발사대 위에서 몸을 트는 동안은 연기 위에\n      if (blink) glow(`, `      if (vp && m.rise && m.st === 'turn' && !SK.on) RISEQ.push(() => blit(cv, x, y));   // 발사대 위에서 몸을 트는 동안은 연기 위에\n      SK.mute = false;\n      if (blink) glow(`, '적 미사일 끝');
// ---- 솟아오르는 적 미사일: 몸은 엔진이 기울어진 모형으로 땅에서 기체 높이까지 올림. 불꽃·연기는 그 꼬리 자리와 높이에 맞춤
rep(`        if (m._ox === undefined) { m._ox = m.x; m._oy = m.y; }\n`, `        if (m._ox === undefined) { m._ox = m.x; m._oy = m.y; }\n        const skr = SK.on ? SK.rise(m) : null;\n`, '녹색 솟음 자세');
rep(`        const ox0 = X(m._ox), oy0 = Y(m._oy);`, `        const ox0 = X(m._ox), oy0 = Y(m._oy) + (SK.on ? SK.AIR : 0);`, '발사대 섬광은 땅에');
rep(`        if (PX.shadows) {   // 그림자: 높이 오를수록 멀어지고, 비스듬히 선 동안은 길게 늘어짐`, `        if (PX.shadows && !SK.on) {   // 그림자: 높이 오를수록 멀어지고, 비스듬히 선 동안은 길게 늘어짐`, '녹색 솟음 그림자');
rep(`        const tl = bh * 0.5 * sc * L, tx = x + 0.5 - ca * tl, ty = y + 0.5 - sa * tl, fl = 0.75 + 0.25 * Math.random();`,
  `        const tl = skr ? skr.tl : bh * 0.5 * sc * L, tx = x + 0.5 - ca * tl, ty = skr ? y + 0.5 + skr.cy + skr.td - sa * tl * SK.sq : y + 0.5 - sa * tl, fl = 0.75 + 0.25 * Math.random();`, '녹색 솟음 꼬리 자리');
rep(`        glowLine(tx, ty, tx - ca * fL * (0.6 + 0.4 * tk), ty - sa * fL * (0.6 + 0.4 * tk), 1.6, '#b6ff3a', 0.85);\n        glowLine(tx, ty, tx - ca * fL * 0.4, ty - sa * fL * 0.4, 0.8, '#ffffff', 0.9);\n        drawP(base, 0, 0, sc, sc * L); RISEQ.push(() => drawP(base, 0, 0, sc, sc * L));`,
  `        const fdy = skr ? fL * 0.7 * (1 - tk) : 0;   // 기수를 든 동안 불꽃은 아래로도 뻗음\n        glowLine(tx, ty, tx - ca * fL * (0.6 + 0.4 * tk), ty - sa * fL * (0.6 + 0.4 * tk) * (skr ? SK.sq : 1) + fdy, 1.6, '#b6ff3a', 0.85);\n        glowLine(tx, ty, tx - ca * fL * 0.4, ty - sa * fL * 0.4 * (skr ? SK.sq : 1) + fdy * 0.4, 0.8, '#ffffff', 0.9);\n        if (!SK.on) { drawP(base, 0, 0, sc, sc * L); RISEQ.push(() => drawP(base, 0, 0, sc, sc * L)); }`, '녹색 솟음 몸');
rep(`          const nx = x + 0.5 + ca * bh * 0.45 * L, ny = y + 0.5 + sa * bh * 0.45 * L, a2 = 0.9 * (1 - tk);`,
  `          const nx = x + 0.5 + ca * (skr ? skr.tl * 0.9 : bh * 0.45 * L), ny = skr ? y + 0.5 + skr.cy - skr.td * 0.9 + sa * skr.tl * 0.9 * SK.sq : y + 0.5 + sa * bh * 0.45 * L, a2 = 0.9 * (1 - tk);`, '녹색 자세 제어 분사');
rep(`T: rnd(0.6, 1.0), r: rnd(2, 3.5), drag: 3, dl: 0 }); } }   // 발사대 흙먼지 고리`, `T: rnd(0.6, 1.0), r: rnd(2, 3.5), drag: 3, dl: 0, hz: skr ? 0 : undefined }); } }   // 발사대 흙먼지 고리`, '녹색 발사대 먼지 높이');
rep(`          const wx = m.x - ca * tl * S, wy = m.y - sa * tl * S;   // 꼬리 위치(월드): 비스듬한 연기 줄이 발사대에서 이어짐\n          if (Math.random() < 0.9) PT.push({ k: 'smoke', x: wx + rnd(-2, 2), y: wy + rnd(-2, 2), vx: rnd(-8, 8), vy: rnd(-8, 8), t: 0, T: rnd(0.8, 1.4), r: rnd(1.5, 2.6) + 1.2 * (1 - tk), drag: 1.5, dl: 0 });`,
  `          const wx = m.x - ca * tl * S, wy = m.y - sa * tl * S;   // 꼬리 위치(월드): 비스듬한 연기 줄이 발사대에서 이어짐\n          if (Math.random() < 0.9) PT.push({ k: 'smoke', x: wx + rnd(-2, 2), y: wy + rnd(-2, 2), vx: rnd(-8, 8), vy: rnd(-8, 8), t: 0, T: rnd(0.8, 1.4), r: rnd(1.5, 2.6) + 1.2 * (1 - tk), drag: 1.5, dl: 0, hz: skr ? Math.max(0, Math.round(skr.h - skr.td)) : undefined });`, '녹색 연기 줄 높이');
// 적색: 곧게 솟아오름
rep(`        if (PX.shadows) { ctx.globalAlpha = H.airAlpha + (st.shadow.alpha - H.airAlpha) * (1 - e2); const t2 = tint(cv, st.shadow.col)`, `        const skr = SK.on ? SK.rise(m) : null, skc = Math.cos(m.va ?? m.a), sks = Math.sin(m.va ?? m.a);\n        if (PX.shadows && !SK.on) { ctx.globalAlpha = H.airAlpha + (st.shadow.alpha - H.airAlpha) * (1 - e2); const t2 = tint(cv, st.shadow.col)`, '적색 솟음 그림자');
rep(`        if (st.rim.a > 0) { ctx.globalAlpha = st.rim.a; ctx.drawImage(tint(cv, st.rim.foe), Math.round(x - w / 2) - 1, Math.round(y - h / 2), w + 2, h);`, `        if (st.rim.a > 0 && !SK.on) { ctx.globalAlpha = st.rim.a; ctx.drawImage(tint(cv, st.rim.foe), Math.round(x - w / 2) - 1, Math.round(y - h / 2), w + 2, h);`, '적색 솟음 테두리');
rep(`        ctx.drawImage(cv, Math.round(x - w / 2), Math.round(y - h / 2), w, h);\n        RISEQ.push(() => ctx.drawImage(cv, Math.round(x - w / 2), Math.round(y - h / 2), w, h));\n        glow(x + 0.5, y + 0.5, 3 + 4 * (1 - e2), vp ? '#d8ff7a' : '#ffb04a', 0.7);`,
  `        if (!SK.on) { ctx.drawImage(cv, Math.round(x - w / 2), Math.round(y - h / 2), w, h);\n        RISEQ.push(() => ctx.drawImage(cv, Math.round(x - w / 2), Math.round(y - h / 2), w, h)); }\n        if (skr) { const tx = x + 0.5 - skc * skr.tl, ty = y + 0.5 + skr.cy + skr.td - sks * skr.tl * SK.sq; glow(tx, ty, 3 + 3 * (1 - e2), '#ffb04a', 0.75); glowLine(tx, ty, tx - skc * 3, ty - sks * 3 * SK.sq + 4 * (1 - e2), 1.2, '#ff7ab8', 0.7); }\n        else glow(x + 0.5, y + 0.5, 3 + 4 * (1 - e2), vp ? '#d8ff7a' : '#ffb04a', 0.7);`, '적색 솟음 몸');
rep(`T: rnd(0.8, 1.4), r: rnd(2.5, 4.5), drag: 2.5, dl: 0 }); } }   // 발사대 흙먼지`, `T: rnd(0.8, 1.4), r: rnd(2.5, 4.5), drag: 2.5, dl: 0, hz: skr ? 0 : undefined }); } }   // 발사대 흙먼지`, '적색 발사대 먼지 높이');
rep(`T: rnd(0.9, 1.5), r: 1.5 + 2.5 * (1 - e2) + rnd(0, 1), drag: 1.5, dl: 0 });   // 하얀 연기 기둥`, `T: rnd(0.9, 1.5), r: 1.5 + 2.5 * (1 - e2) + rnd(0, 1), drag: 1.5, dl: 0, hz: skr ? Math.max(0, Math.round(skr.h - skr.td)) : undefined });   // 하얀 연기 기둥`, '적색 연기 기둥 높이');
// ---- 근접 신관 테슬라 미사일: 몸(껍질·코일·가시·구슬)은 엔진 모형. 구슬 빛·잔 번개·꼬리·터지는 범위는 그대로 겹침
rep(`    const P = (u, v) => [cx + ca * u + nx * v, cy + sa * u + ny * v], Q = (u, v) => { const [a, b] = P(u, v); return [Math.round(a), Math.round(b)]; };\n    const pulse = 0.5 + 0.5 * Math.sin(now * 22 + (m.x + m.y) * 0.01);`,
  `    const skq = SK.on ? SK.sq : 1, P = (u, v) => [cx + ca * u + nx * v, cy + (sa * u + ny * v) * skq], Q = (u, v) => { const [a, b] = P(u, v); return [Math.round(a), Math.round(b)]; };\n    const pulse = 0.5 + 0.5 * Math.sin(now * 22 + (m.x + m.y) * 0.01), prim0 = SK.prim, beam0 = SK.beam;\n    SK.prim = SK.on || prim0;`, '테슬라 미사일 몸 끔');
rep(`    if (PX.shadows) { const H = st.shadow; ctx.globalAlpha = H.airAlpha; for (let u = -5; u <= 4; u += 1.5) {`, `    if (PX.shadows && !SK.on) { const H = st.shadow; ctx.globalAlpha = H.airAlpha; for (let u = -5; u <= 4; u += 1.5) {`, '테슬라 미사일 그림자');
rep(`    glow(ox, oy, 4 + 2 * pulse + 4 * arm, bl ? '#ffffff' : '#b070ff', 0.7 + 0.3 * arm);`, `    SK.prim = prim0; SK.beam = SK.fx;\n    glow(ox, oy, 4 + 2 * pulse + 4 * arm, bl ? '#ffffff' : '#b070ff', 0.7 + 0.3 * arm);`, '테슬라 미사일 번개 선');
rep(`    if (m.homing) { const [tx, ty] = P(-6, 0), fl = 0.7 + 0.3 * Math.random(); glow(tx, ty, 3.5 * fl, '#c49aff', 0.8); glowLine(tx, ty, tx - ca * 9 * fl, ty - sa * 9 * fl, 1.4, '#9a5aff', 0.75); zig(tx, ty, tx - ca * 7, ty - sa * 7, 1.2, '#d8b8ff', 1, '#9a5aff', 0.3); }`,
  `    if (m.homing) { const [tx, ty] = P(-6, 0), fl = 0.7 + 0.3 * Math.random(); glow(tx, ty, 3.5 * fl, '#c49aff', 0.8); glowLine(tx, ty, tx - ca * 9 * fl, ty - sa * 9 * fl * skq, 1.4, '#9a5aff', 0.75); zig(tx, ty, tx - ca * 7, ty - sa * 7 * skq, 1.2, '#d8b8ff', 1, '#9a5aff', 0.3); }\n    SK.beam = beam0;`, '테슬라 미사일 꼬리');

// 폭탄: 낙하 지점 고리는 땅 높이에, 떨어지는 몸은 엔진이
rep(`      const k = b.t / b.T, tx = X(b.tx), ty = Y(b.ty), col = st.friend || '#ffa050';`, `      const k = b.t / b.T, tx = X(b.tx), ty = Y(b.ty) + (SK.on ? SK.AIR : 0), col = st.friend || '#ffa050';`, '폭탄 낙하 지점');
rep(`      const x = X(b.x + (b.tx - b.x) * k), y = Y(b.y + (b.ty - b.y) * k), r = Math.round((6 - 3.5 * k) / S + 0.3);\n      disc(x, y, r, '#1d1d24'); rect(x - (r > 1 ? 1 : 0), y - (r > 1 ? 1 : 0), 1, 1, '#8a8fa3');\n      glow(x + 0.5, y + 0.5, 2 + 2 * k, '#ff7a3a', 0.35 + 0.3 * Math.sin(now * 30));`,
  `      const x = X(b.x + (b.tx - b.x) * k), y = Y(b.y + (b.ty - b.y) * k) + (SK.on ? Math.round(SK.AIR * k * k) : 0), r = Math.round((6 - 3.5 * k) / S + 0.3);\n      if (!SK.on) { disc(x, y, r, '#1d1d24'); rect(x - (r > 1 ? 1 : 0), y - (r > 1 ? 1 : 0), 1, 1, '#8a8fa3'); }\n      glow(x + 0.5, y + 0.5, 2 + 2 * k, '#ff7a3a', 0.35 + 0.3 * Math.sin(now * 30));`, '폭탄 몸');
// 보석: 결정은 엔진이, 빨려 오는 빛줄과 빛무리는 그대로
rep(`leechTop(); gems(); sights();`, `SK.prim = SK.on; leechTop(); SK.prim = false; SK.mute = SK.on; gems(); SK.mute = false; SK.lift = 0; sights(); SK.lift = SK.on ? SK.AIR : 0;`, '보석 · 거머리 촉수 윗부분 · 폭탄 조준은 땅 높이');

// ---- 폭발·입자: 지상 표적의 것은 땅 높이에, 공중의 것은 기체 높이에 그림
rep(`    if (GROUND_DEB[f.deb] || f.grnd) return groundParts(f);`, `    if (GROUND_DEB[f.deb] || f.grnd) { const n0 = PT.length; groundParts(f); for (let i = n0; i < PT.length; i++) PT[i].gr = 1; return; }`, '지상 입자 표시');
rep(`  function partsDraw(layer) {\n    for (const q of PT) {\n      if (q.dl > 0) continue;`, `  function partsDraw(layer) {\n    for (const q of PT) {\n      if (q.dl > 0) continue;\n      if (SK.on) { SK.lift = q.gr ? 0 : SK.AIR; if (SK.part(q, layer)) continue; }`, '입자 높이 + 엔진 입자');
// ---- 빛 번짐(원·선·호·고리)과 연기 덩이: 월드를 그리는 동안은 엔진 스프라이트로
rep(`  function glow(x, y, r, col, a) {\n`, `  function glow(x, y, r, col, a) {\n    if (SK.fx) return SK.glow(x, y, r, col, a);\n`, 'glow');
rep(`  function glowLine(x0, y0, x1, y1, w, col, a) {\n`, `  function glowLine(x0, y0, x1, y1, w, col, a) {\n    if (SK.fx) return SK.gline(x0, y0, x1, y1, w, col, a);\n`, 'glowLine');
rep(`  function glowArc(x, y, r, a0, a1, w, col, a) {\n`, `  function glowArc(x, y, r, a0, a1, w, col, a) {\n    if (SK.fx) return SK.gring(x, y, r, w, col, a, a0, a1);\n`, 'glowArc');
rep(`  function glowRing(x, y, r, w, col, a) {\n`, `  function glowRing(x, y, r, w, col, a) {\n    if (SK.fx) return SK.gring(x, y, r, w, col, a);\n`, 'glowRing');
// 기체 분사 불꽃의 마디와 폭발 섬광(또렷한 원판)
rep(`        disc(Math.round(q[0] + dx * d), Math.round(q[1] + dy * d), k < 0.45 ? w : k < 0.8 ? w * 0.64 : w * 0.3, cols[k < 0.45 ? 0 : k < 0.8 ? 1 : 2]);`, `        (SK.fx ? SK.disc : disc)(Math.round(q[0] + dx * d), Math.round(q[1] + dy * d), k < 0.45 ? w : k < 0.8 ? w * 0.64 : w * 0.3, cols[k < 0.45 ? 0 : k < 0.8 ? 1 : 2]);`, '분사 불꽃 마디');
rep(`            disc(Math.round(q[0] + ex * dd), Math.round(q[1] + ey * dd), rr, '#ffffff');`, `            (SK.fx ? SK.disc : disc)(Math.round(q[0] + ex * dd), Math.round(q[1] + ey * dd), rr, '#ffffff');`, '부스터 마디');
rep(`        if (k < 0.18) { ctx.globalAlpha = 1 - k / 0.18; disc(x, y, Math.max(1, R0 * 0.35), '#fff8e6'); ctx.globalAlpha = 1; }`, `        if (k < 0.18) { if (SK.fx) SK.disc(x, y, Math.max(1, R0 * 0.35), '#fff8e6', 1 - k / 0.18); else { ctx.globalAlpha = 1 - k / 0.18; disc(x, y, Math.max(1, R0 * 0.35), '#fff8e6'); ctx.globalAlpha = 1; } }`, '폭발 섬광');
rep(`  function puff(x, y, r, col, a) {\n    if (a <= 0.01 || r < 0.5) return;\n`, `  function puff(x, y, r, col, a) {\n    if (a <= 0.01 || r < 0.5) return;\n    if (SK.fx) return SK.puff(x, y, r, col, a);\n`, 'puff');
rep(`    partsDraw(0);\n    for (const f of G.fx) {\n      const k = f.t / f.T;`, `    partsDraw(0);\n    for (const f of G.fx) {\n      const k = f.t / f.T;\n      if (SK.on) SK.lift = f.k === 'boom' && (GROUND_DEB[f.deb] || f.grnd) ? 0 : SK.AIR;`, '폭발 높이');
rep(`    partsDraw(1);\n  }\n`, `    partsDraw(1);\n    if (SK.on) SK.lift = SK.AIR;\n  }\n`, '입자 끝');
// 광선(갑충·문어)과 이펙트 목록의 또렷한 선(광선 심·번개)도 엔진 선으로
rep(`    waspBeams(); krakenBeams();`, `    SK.beam = SK.fx; waspBeams(); krakenBeams(); SK.beam = false;`, '광선 심');
rep(`    partsDraw(0);\n    for (const f of G.fx) {\n      const k = f.t / f.T;\n      if (SK.on) SK.lift`, `    partsDraw(0);\n    SK.beam = SK.fx;\n    for (const f of G.fx) {\n      const k = f.t / f.T;\n      if (SK.on) SK.lift`, '이펙트 선 켬');
rep(`    partsDraw(1);\n    if (SK.on) SK.lift = SK.AIR;\n  }\n`, `    SK.beam = false;\n    partsDraw(1);\n    if (SK.on) SK.lift = SK.AIR;\n  }\n`, '이펙트 선 끔');

// ---- 사막 이펙트: 싱크홀·돌풍·모래 줄기·화염 회오리·화염방사·화염 구름·땅 자국을 엔진 조각으로
// 자리: 싱크홀과 돌풍은 카메라 값으로 화면 자리를 직접 셈하므로, 엔진 화면에서는 기울기(세로 눌림)를 넣어 다시 셈함.
// 그리고 그 중심(SK.gc)을 기준으로 둘레의 그림을 땅에 눕힘 (구멍 둘레 고리·바람 띠가 기울어진 땅과 맞도록)
rep(`    const x0 = Math.floor(ox / SINK_CELL) - 1, x1 = Math.floor((ox + bw) / SINK_CELL) + 1, y0 = Math.floor(oy / SINK_CELL) - 1, y1 = Math.floor((oy + bh) / SINK_CELL) + 1;`,
  `    const oyw = SK.on ? SK.oy / SK.sq : oy, bhw = SK.on ? (bh + SK.AIR) / SK.sq : bh;\n    const x0 = Math.floor(ox / SINK_CELL) - 1, x1 = Math.floor((ox + bw) / SINK_CELL) + 1, y0 = Math.floor(oyw / SINK_CELL) - 1, y1 = Math.floor((oyw + bhw) / SINK_CELL) + 1;`, '싱크홀 범위');
rep(`cy0 = vy * SINK_CELL + (k.y - wrapC(vy, SINK_CELL) * SINK_CELL) - oy, m = k.R * 2.7;`,
  `wy0 = vy * SINK_CELL + (k.y - wrapC(vy, SINK_CELL) * SINK_CELL), cy0 = SK.on ? wy0 * SK.sq - SK.oy - SK.lift : wy0 - oy, m = k.R * 2.7;`, '싱크홀 자리');
rep(`      fn(k, cx0, cy0, sinkState(k.ph, G.t));`, `      SK.gc = SK.fx && SK.gm ? cy0 : null; fn(k, cx0, cy0, sinkState(k.ph, G.t)); SK.gc = null;`, '싱크홀 눕힘');
rep(`      const cx = wx / S + (bw >> 1) - shx, cy = wy / S + (bh >> 1) - shy;\n      if (cx < -hT - hL || cx > bw + hT + hL || cy < -hT - hL || cy > bh + hT + hL) continue;\n      fn(g, cx, cy, hT, hL);`,
  `      const cx = wx / S + (bw >> 1) - shx, cy = SK.on ? fY(G.cam.y + wy) : wy / S + (bh >> 1) - shy;\n      if (cx < -hT - hL || cx > bw + hT + hL || cy < -hT - hL || cy > bh + hT + hL) continue;\n      SK.gc = SK.fx ? cy : null; fn(g, cx, cy, hT, hL); SK.gc = null;`, '돌풍 자리');
// rect·disc·line: 사막 이펙트를 그리는 구간(SK.pr)에서는 엔진 조각으로
rep(`  function rect(x, y, w, h, col) { if (SK.prim) return;`, `  function rect(x, y, w, h, col) { if (SK.pr) return SK.rect(x, y, w, h, col, ctx.globalAlpha); if (SK.prim) return;`, 'rect → 엔진');
rep(`  function disc(cx, cy, r, col) {\n    if (!(r < 400) || SK.prim) return;`, `  function disc(cx, cy, r, col) {\n    if (SK.pr) return SK.disc(cx, cy, r, col, ctx.globalAlpha, 1);\n    if (!(r < 400) || SK.prim) return;`, 'disc → 엔진');
rep(`  function discFast(cx, cy, r, col) {\n    if (!(r < 400) || SK.prim) return;`, `  function discFast(cx, cy, r, col) {\n    if (SK.pr) return SK.disc(cx, cy, r, col, ctx.globalAlpha, 1);\n    if (!(r < 400) || SK.prim) return;`, 'discFast → 엔진');
rep(`    if (SK.prim) return;\n    if (SK.beam) return SK.cline(`, `    if (SK.pr) return SK.cline(x0 + 0.5, y0 + 0.5, x1 + 0.5, y1 + 0.5, col, ctx.globalAlpha, w, 1);\n    if (SK.prim) return;\n    if (SK.beam) return SK.cline(`, 'line → 엔진');
rep(`    if (a <= 0.015 || w < 3) return;\n    w = Math.round(w); h = Math.round(h);`, `    if (a <= 0.015 || w < 3) return;\n    if (SK.fx) return SK.dust(v, x, y, w, h, a);\n    w = Math.round(w); h = Math.round(h);`, '먼지 덩이');
// 구간 표시: 함수 전체를 감싸 SK.pr 을 켰다 끔
function wrap(name, args, pre, post) {
  rep(`  function ${name}(${args}) {`, `  function ${name}(${args}) { const pr0 = SK.pr; SK.pr = SK.fx; ${pre || ''}${name}0(${args}); SK.pr = pr0; ${post || ''}}\n  function ${name}0(${args}) {`, name + ' 감싸기');
}
wrap('sinkFx', '', 'SK.gm = true; ', 'SK.gm = false; ');
for (const [n, a] of [['sinkTop', ''], ['gustLow', ''], ['gustTop', ''], ['sandWind', ''], ['wakeDraw', 'top'], ['whirlDraw', 'pass'], ['rigJetDraw', 'R, playing'], ['splats', '']]) wrap(n, a);
// ---- 모래 둔덕: 위에서 내려다본 그림 대신 엔진의 스택 모형으로. 모래알·금·눈은 엔진 조각으로 (둔덕에 가리지 않게 깊이를 올림)
wrap('ambushMounds', '', 'SK.bias = 10; ', 'SK.bias = 0; ');
wrap('wormGround', '', 'SK.bias = 10; ', 'SK.bias = 0; ');
wrap('wormTop', '');
wrap('flameDraw', '', 'SK.bias = 14; ', 'SK.bias = 0; ');   // 화염 방사기: 불줄기가 적 위에 보이게
rep(`Y(q.y) + H.airDY / S);`, `Y(q.y) + H.airDY / S * (SK.on ? 1.4 : 1));`, '잔불 그림자: 엔진 기체 그림자와 같은 거리');
wrap('bholeDraw', '', 'SK.bias = 14; ', 'SK.bias = 0; ');   // 블랙홀: 기체·적 위에 보이게
wrap('ambushBurst', 'e, x, y');
rep(`      ctx.globalAlpha = 1; blit(moundCv(big), x + 1, y + 1);`, `      ctx.globalAlpha = 1; if (SK.fx) SK.mound('mound' + big, b.x / S, b.y / S); else blit(moundCv(big), x + 1, y + 1);`, '매복 둔덕');
// 흘러내리는 모래알은 둔덕 비탈의 높이만큼, 눈은 둔덕 마루만큼 올려 그림
rep(`rect(Math.round(x + Math.cos(a) * rr * 1.15), Math.round(y + Math.sin(a) * rr * 0.72), 1, 1, i & 1 ? '#f6dcae' : '#8a5533');`,
  `rect(Math.round(x + Math.cos(a) * rr * 1.15), Math.round(y + Math.sin(a) * rr * 0.72 - (SK.fx ? 5 * Math.max(0, 1 - (rr * rr) / 210) : 0)), 1, 1, i & 1 ? '#f6dcae' : '#8a5533');`, '둔덕 모래알');
rep(`      if (bl < 0.2 || nr > 0.3) { ctx.globalAlpha = 1; rect(x - 3, y - 2, 7, 2, '#1e0c06'); rect(x - 2 + (bl < 0.07 ? 0 : bl < 0.14 ? 3 : 1), y - 2, 2, 1,`,
  `      if (bl < 0.2 || nr > 0.3) { const y0 = y; { const y = y0 - (SK.fx ? 3 : 0); ctx.globalAlpha = 1; rect(x - 3, y - 2, 7, 2, '#1e0c06'); rect(x - 2 + (bl < 0.07 ? 0 : bl < 0.14 ? 3 : 1), y - 2, 2, 1,`, '둔덕 눈');
rep(`b.type === 'sam' ? '#ff5a3a' : '#ffd24a'); }\n      ctx.globalAlpha = 1;\n    }\n  }`, `b.type === 'sam' ? '#ff5a3a' : '#ffd24a'); } }\n      ctx.globalAlpha = 1;\n    }\n  }`, '둔덕 눈 끝');
rep(`        const g = q.big ? 2 : 0, hw = 5.5 + g, hh = 3.6 + g * 0.6;   // 도약 직전에 지나간 자리는 더 크게 솟음`,
  `        if (SK.fx) { SK.lump(q, k, al, q.x / S - Math.sin(q.a) * wob, q.y / S + Math.cos(q.a) * wob); continue; }\n        const g = q.big ? 2 : 0, hw = 5.5 + g, hh = 3.6 + g * 0.6;   // 도약 직전에 지나간 자리는 더 크게 솟음`, '능선 덩이');
rep(`        ctx.globalAlpha = hf; blit(moundCv(2), x + 1, y + 1);`, `        ctx.globalAlpha = hf; if (SK.fx) SK.mound(hf > 0.6 ? 'crater0' : 'crater1', hl.x / S, hl.y / S, hf > 0.6 ? 1 : 0.6 + hf * 0.65); else blit(moundCv(2), x + 1, y + 1);`, '구덩이');
rep(`      blit(moundCv(k > 0.55 ? 5 : k > 0 ? 4 : 3), x + 1, y + 1);`, `      if (SK.fx) SK.mound('moundW' + (k > 0.55 ? 2 : k > 0 ? 1 : 0), w.x / S, w.y / S); else blit(moundCv(k > 0.55 ? 5 : k > 0 ? 4 : 3), x + 1, y + 1);`, '잠행충 둔덕');
// ---- 고리 빛: 엔진 화면에서는 평면에 누운 타원으로 (충격파·범위 표시·EMP·공명 고리 등 전부). 아래 것들만 세워서 둥글게 둠
//   공 모양인 쉴드 막, 광선이 나오는 입구와 충전 고리(광선에 수직), 조준·경고 표식
function wrapRound(name, args) {
  rep(`  function ${name}(${args}) {`, `  function ${name}(${args}) { const r0 = SK.rnd; SK.rnd = true; const v = ${name}0(${args}); SK.rnd = r0; return v; }\n  function ${name}0(${args}) {`, name + ' 둥근 고리');
}
for (const [n, a] of [['waspCharge', 'e'], ['waspBeams', ''], ['krakenFx', 'e'], ['krakenBeams', ''], ['markers', ''], ['flightGauges', 'p, x, y'], ['shieldFullFx', 'p, x, y'], ['laserShipFx', 'p, x, y']]) wrapRound(n, a);
rep(`const v = laserShipFx0(p, x, y); SK.rnd = r0;`, `const b0 = SK.bias; SK.bias = 14; const v = laserShipFx0(p, x, y); SK.bias = b0; SK.rnd = r0;`, '레이저포 발사 빛이 기체 위에 보이게');
rep(`const v = shieldFullFx0(p, x, y); SK.rnd = r0;`, `const b0 = SK.bias; SK.bias = 14; const v = shieldFullFx0(p, x, y); SK.bias = b0; SK.rnd = r0;`, '완충 실드 고리가 기체 위에 보이게');
rep(`const v = flightGauges0(p, x, y); SK.rnd = r0;`, `const b0 = SK.bias; SK.bias = 14; const v = flightGauges0(p, x, y); SK.bias = b0; SK.rnd = r0;`, '기체 계기: 날개 끝 표시등이 기체 위에 보이게');
rep(`  function glowRing(x, y, r, w, col, a) {`, `  function glowRingR(x, y, r, w, col, a) { const r0 = SK.rnd; SK.rnd = true; glowRing(x, y, r, w, col, a); SK.rnd = r0; }\n  function glowRing(x, y, r, w, col, a) {`, '둥근 고리 함수');
rep(`  function shRing(x, y, r, w, col, a) { glowRing(x, y, r, w, col, a); }`, `  function shRing(x, y, r, w, col, a) { glowRingR(x, y, r, w, col, a); }`, '실드 피격 고리');
rep(`      if (p.shieldFlash > 0) { glowRing(x + 0.5, y + 0.5, r, 1.2, '#ffffff', 0.9);`, `      if (p.shieldFlash > 0) { glowRingR(x + 0.5, y + 0.5, r, 1.2, '#ffffff', 0.9);`, '쉴드 번쩍');
// 쉴드는 공 모양 막: 윤곽은 둥글게 두고, 엔진 화면에서는 허리에 누운 고리를 옅게 하나 더 둘러 입체로 보이게
rep(`      else glowRing(x + 0.5, y + 0.5, r, 0.45, st.shieldCol, (0.18 + 0.3 * k2) * (0.85 + 0.15 * Math.sin(now * 3)));`,
  `      else { glowRingR(x + 0.5, y + 0.5, r, 0.45, st.shieldCol, (0.18 + 0.3 * k2) * (0.85 + 0.15 * Math.sin(now * 3))); }`, '쉴드 막');
rep(`      if (p.over > 0.5) glowRing(x + 0.5, y + 0.5, r + 3 / S + 1,`, `      if (p.over > 0.5) glowRingR(x + 0.5, y + 0.5, r + 3 / S + 1,`, '덧쉴드');
rep(`    if (p.shGain && G.t - p.shGain < 0.25) glowRing(`, `    if (p.shGain && G.t - p.shGain < 0.25) glowRingR(`, '쉴드 충전 고리');
rep(`    if (p.counterT > 0) glowRing(`, `    if (p.counterT > 0) glowRingR(`, '반격 고리');
rep(`      glowRing(x, y, 20 / S, 0.5, '#ff3d5a', 0.5 + 0.4 * urg);\n      glowRing(x, y, (20 + near * 0.2) / S,`, `      glowRingR(x, y, 20 / S, 0.5, '#ff3d5a', 0.5 + 0.4 * urg);\n      glowRingR(x, y, (20 + near * 0.2) / S,`, '미사일 경고 고리');
rep(`          glowRing(cx2, cy2, lr + 12 * (1 - spit), 1.5, KR_HI, 0.7 * spit); glowRing(cx2, cy2, lr + 5 * (1 - spit),`, `          glowRingR(cx2, cy2, lr + 12 * (1 - spit), 1.5, KR_HI, 0.7 * spit); glowRingR(cx2, cy2, lr + 5 * (1 - spit),`, '다리 끝 입 고리');
// 들숨 때 끌려오는 모래 줄기: 점을 하나씩 찍는 대신 밝은 머리 + 옅은 꼬리의 선 두 토막으로
rep(`          for (let j = 0; j < len; j++) {\n            const rr = r0 + j * 1.3, sw = a + (1 - rr / (R * SINK_REACH)) * 1.5;`,
  `          if (SK.fx) { const P = (j) => { const rr = r0 + j * 1.3, sw = a + (1 - rr / (R * SINK_REACH)) * 1.5; return [cx0 + Math.cos(sw) * rr, cy0 + Math.sin(sw) * rr]; }, p0 = P(0), p1 = P(Math.min(3, len)), p2 = P(len);\n            SK.cline(p0[0], p0[1], p1[0], p1[1], lite ? '#fffbe8' : '#f6d7a4', al * 0.9, lite ? 2 : 1, 1); SK.cline(p1[0], p1[1], p2[0], p2[1], lite ? '#f1d3a0' : '#b97a4a', al * 0.5, 1, 1); }\n          else for (let j = 0; j < len; j++) {\n            const rr = r0 + j * 1.3, sw = a + (1 - rr / (R * SINK_REACH)) * 1.5;`, '싱크홀 줄기');
// 불 덩이 그림(jetBlob)을 찍는 곳: 엔진 불 덩이로
{
  const key = 'blit(jetBlob(';
  let n = 0, at;
  while ((at = html.indexOf(key)) >= 0) {
    let i = at + key.length, d = 1; while (d > 0) { const ch = html[i++]; if (ch === '(') d++; else if (ch === ')') d--; }   // jetBlob( … ) 의 끝
    if (html[i] !== ',') throw new Error('jetBlob 뒤가 예상과 다름');
    html = html.slice(0, at) + 'jblit(' + html.slice(at + key.length, i - 1) + html.slice(i); n++;
  }
  if (n !== 15) throw new Error(`jetBlob 을 찍는 곳이 ${n}군데 (15이어야 함)`);
  count += n;
}
rep(`  function jetBlob(r, col, v) {\n`, `  function jblit(r, col, v, x, y) { if (SK.fx) SK.blob(x, y, r, col, ctx.globalAlpha, v); else blit(jetBlob(r, col, v), x, y); }\n  function jetBlob(r, col, v) {\n`, 'jblit');
// 화염 구름 몸: 프레임마다 굽던 그림 대신 불 덩이 여럿을 겹침
rep(`blit(gasCloudTex(c, rd, k, out), x, y); ctx.globalAlpha = 1;`, `if (SK.fx) SK.fcloud(c, x, y, rd, k, ctx.globalAlpha); else blit(gasCloudTex(c, rd, k, out), x, y); ctx.globalAlpha = 1;`, '화염 구름');
// 화염 회오리: 고리마다 점을 둘러 찍는 대신 고리 그림 한 장씩을 높이대로 쌓음. 밑동의 기름 자국은 엔진 웅덩이
rep(`        for (let i = 0; i < n; i++) { const a = (i / n) * TAU + j * 0.37, sn = Math.sin(a), nz = hash2(i, j, tstep + sd);`,
  `        if (SK.fx) SK.wring(cx, cy, r, h, SPIN - h * TW - j * 0.37, base); else for (let i = 0; i < n; i++) { const a = (i / n) * TAU + j * 0.37, sn = Math.sin(a), nz = hash2(i, j, tstep + sd);`, '회오리 고리');
rep(`ctx.globalAlpha = 0.85 * Math.min(1, (f.T - f.t) / 0.4); ctx.drawImage(B.pool[(Math.floor(now * 4) & 1)],`, `ctx.globalAlpha = 0.85 * Math.min(1, (f.T - f.t) / 0.4); if (SK.fx) SK.pool(bx, by, pw, ctx.globalAlpha); else ctx.drawImage(B.pool[(Math.floor(now * 4) & 1)],`, '회오리 기름 자국');
// 그을음 자국
rep(`      if (!c.cv) {   // 자국 그림과 불씨 자리를 한 번만 만듦`, `      if (SK.fx) SK.scorch(x, y, ri, A, age, c.seed); else {\n      if (!c.cv) {   // 자국 그림과 불씨 자리를 한 번만 만듦`, '그을음');
rep(`rect(x + xx, y + yy, 1, 1, h > 0.97 ? '#ffd27a' : '#ff6a20'); }\n      ctx.globalAlpha = 1;`, `rect(x + xx, y + yy, 1, 1, h > 0.97 ? '#ffd27a' : '#ff6a20'); }\n      }\n      ctx.globalAlpha = 1;`, '그을음 끝');

// 락온 틀: 땅의 적을 겨눌 때는 땅 높이에
rep(`lockSq(X(so.x), Y(so.y),`, `lockSq(X(so.x), Y(so.y) + (so.ground ? GL(so) : 0),`, '유도 미사일 락온 높이 (지상 적)');
rep(`polyDraw(sq ? 4 : 3, X(o.x), Y(o.y),`, `polyDraw(sq ? 4 : 3, X(o.x), Y(o.y) + (sq && o.ground ? GL(o) : 0),`, '유도 미사일 적중 연출 높이 (지상 적)');
rep(`lockSlam(so, X(so.x), Y(so.y),`, `lockSlam(so, X(so.x), Y(so.y) + (so.ground ? GL(so) : 0),`, '일제 발사 락온 높이 (지상 적)');
rep(`const e = cl.e, tx = X(e.x), ty = Y(e.y), r0 = Math.round((e.r + 10) / S);`, `const e = cl.e, tx = X(e.x), ty = Y(e.y) + GL(e), r0 = Math.round((e.r + 10) / S);`, '반격 락온 높이');

// ---- 한 프레임: 엔진 화면이면 땅(지형·소품)은 엔진이 그리고, 예전 그리기는 층별 높이를 맞춰 덧그림
rep(`    ox = Math.round(G.cam.x / S) - (bw >> 1) + shx;\n    oy = Math.round(G.cam.y / S) - (bh >> 1) + shy;\n    terrain(); cactiDraw(); sinkWarp(); sinkFx(); wormGround(); ambushMounds(); rigLow(); tickLow(); ground(); fog(); sinkTop(); gustLow();`,
  `    ox = Math.round(G.cam.x / S) - (bw >> 1) + shx;\n    oy = Math.round(G.cam.y / S) - (bh >> 1) + shy;\n    SK.on = !!(SK.ready && SK.use && c.canvas.id === 'game');\n    G.aimUp = SK.on ? (SK.AIR * S) / SK.sq : 0;   // 화면 기준 폭탄 조준: 기체 그림 바로 아래로 보이는 땅을 기준점으로\n    if (SK.on) { SK.begin(bw, bh, shx, shy, now); oy = SK.oy; ctx.clearRect(0, 0, bw, bh); }\n    else { terrain(); cactiDraw(); sinkWarp(); }\n    sinkFx(); wormGround(); ambushMounds(); rigLow(); tickLow(); ground(); if (!SK.on) fog(); sinkTop(); SK.lift = SK.AIR; gustLow();`, '층 순서');
rep(`    if (G.state !== 'title' && G.state !== 'loadout' && G.state !== 'stage' && G.state !== 'dead') missileAlerts();\n    if (G.state !== 'title' && G.state !== 'loadout' && G.state !== 'stage') hud();\n  };`,
  `    if (SK.on) { SK.end(); SK.lift = 0; }\n    if (G.state !== 'title' && G.state !== 'loadout' && G.state !== 'stage' && G.state !== 'dead') missileAlerts();\n    if (G.state !== 'title' && G.state !== 'loadout' && G.state !== 'stage') hud();\n    if (lightCv) { const want = !SK.on || now - (SK.lgT || -9) < 0.5 ? '' : 'none'; if (lightCv.style.display !== want) lightCv.style.display = want; }   // 빛 레이어: 엔진 화면에서 안 쓰이면 숨김\n  };`, '프레임 끝');
// 화면 크기: 엔진 캔버스도 같은 크기로. 가로·세로는 짝수로 (가운데가 점 경계에 오도록)
rep(`    const w = Math.ceil((cssW * dpr) / kd), h = Math.ceil((cssH * dpr) / kd);\n    cv.width = w; cv.height = h;`, `    let w = Math.ceil((cssW * dpr) / kd), h = Math.ceil((cssH * dpr) / kd); w += w & 1; h += h & 1;\n    cv.width = w; cv.height = h;`, '짝수 크기');
rep(`    G.view = { w: (w * kd) / dpr, h: (h * kd) / dpr, dpr: 1, zoom: kd / dpr / ST.S };\n  };`, `    G.view = { w: (w * kd) / dpr, h: (h * kd) / dpr, dpr: 1, zoom: kd / dpr / ST.S };\n    if (cv.id === 'game') SK.resize(cv);\n  };`, '엔진 캔버스 크기');

// ---- 적 몸 위의 작은 덧그림(촉수 가닥·모으기 줄기·충격 호·김·번개·입)을 엔진 조각으로
function wrapPr(name, args, pre, post) {
  rep(`  function ${name}(${args}) {`, `  function ${name}(${args}) { const pr0 = SK.pr; SK.pr = SK.fx; ${pre || ''}const v = ${name}_(${args}); SK.pr = pr0; ${post || ''}return v; }\n  function ${name}_(${args}) {`, name + ' 덧그림');
}
// 가시 해파리: 뒤로 끌리는 촉수 여섯 가닥 (비행면에 누운 선)
rep(`    const back = e.a + Math.PI, R = Math.round(e.r / S * zs);\n    for (let i = 0; i < 6; i++) {`, `    const back = e.a + Math.PI, R = Math.round(e.r / S * zs), jpr = SK.pr, jlf = SK.lift;\n    if (SK.fx) { SK.pr = true; SK.gc = y; SK.lift = jlf - jdz; }\n    for (let i = 0; i < 6; i++) {`, '해파리 촉수');
rep(`      if (i % 2 === 0) rect(Math.round(px), Math.round(py), 1, 1, '#c6ff7a');   // 촉수 끝 발광\n    }`, `      if (i % 2 === 0) rect(Math.round(px), Math.round(py), 1, 1, '#c6ff7a');   // 촉수 끝 발광\n    }\n    SK.pr = jpr; SK.gc = null; SK.lift = jlf;`, '해파리 촉수 끝');
// 갓이 오르내리는 높이만큼 촉수·빛·체력바도 함께 (갓 테두리 높이에 맞춤)
rep(`  function jellyDraw(e, cv, x, y) {\n`, `  function jellyDraw(e, cv, x, y) {\n    const jdz = SK.fx ? 5 - Math.round((e.z || 0) * 9) : 0; y += jdz;\n`, '해파리 높이');
// 날파리: 돌진 잔상 두 토막
wrapPr('gnatDraw', 'e, cv, x, y', 'SK.gc = SK.fx ? y : null; ', 'SK.gc = null; ');
// 광선 갑충: 배로 모여드는 줄기·점 고리·불꽃 (몸 위에 보이도록 깊이를 올림)
wrapPr('waspCharge0', 'e', 'SK.bias = 14; ', 'SK.bias = 0; ');
// 모래바람 가오리: 예고 때 끌려 오르는 모래알, 돌진 때 날개 끝 모래 줄기와 코앞의 충격 호
rep(`    ctx = main;\n    const jx = wk > 0.5 ?`, `    ctx = main; const mpr = SK.pr; if (SK.fx) { SK.pr = true; SK.gc = y; }\n    const jx = wk > 0.5 ?`, '가오리 덧그림');
rep(`    if (e.stun > 0) glowRing(x + 0.5, y + 0.5, (e.r + 8) / S, 0.5, '#7dfcff', 0.5 + 0.3 * Math.sin(G.t * 30));\n  }\n  // 모래 띠:`, `    if (e.stun > 0) glowRing(x + 0.5, y + 0.5, (e.r + 8) / S, 0.5, '#7dfcff', 0.5 + 0.3 * Math.sin(G.t * 30));\n    SK.pr = mpr; SK.gc = null;\n  }\n  // 모래 띠:`, '가오리 덧그림 끝');
// 공명 따개비: 예고 고리와 충격 고리의 또렷한 띠는 누운 호 조각으로 (점 수천 개 대신), 틈의 점과 끊긴 끝의 빛도 타원 위에
rep(`        for (let a = a0; a <= a1; a += 1.4 / pr) rect(`, `        if (SK.fx) SK.carc(cx, cy, pr, a0, a1, k > 0.5 ? '#e8ffff' : '#6fe8ff', 1, 1); else for (let a = a0; a <= a1; a += 1.4 / pr) rect(`, '예고 고리');
wrapPr('barnRingsDraw', '');
rep(`    const Q = G.barnRings; if (!Q || !Q.length) return;\n    const RG = C.enemy.barnacle.ring;`, `    const Q = G.barnRings; if (!Q || !Q.length) return;\n    const RG = C.enemy.barnacle.ring, KY = SK.fx ? SK.sq : 1;`, '고리 눕힘');
rep(`py = Math.round(cy - 0.5 + Math.sin(a) * rd); if (px >= 0`, `py = Math.round(cy - 0.5 + Math.sin(a) * rd * KY); if (px >= 0`, '틈 점');
rep(`        for (let a = a0; a < a1; a += stepA) {   // 또렷한 흰 띠 (잔물결)`, `        if (SK.fx) { SK.carc(cx, cy, rd, a0, a1, '#f2ffff', fade, 2); SK.carc(cx, cy, rd - 2.5, a0, a1, '#8fe8ff', fade * 0.9, 1); } else for (let a = a0; a < a1; a += stepA) {   // 또렷한 흰 띠 (잔물결)`, '고리 흰 띠');
rep(`if (open) glow(cx + Math.cos(ae) * rd, cy + Math.sin(ae) * rd, 5, '#ffffff', 0.9 * fade);`, `if (open) glow(cx + Math.cos(ae) * rd, cy + Math.sin(ae) * rd * KY, 5, '#ffffff', 0.9 * fade);`, '끊긴 끝');
// 깨진 따개비 밑동: 엔진의 스택 모형으로 (sk-render.js 의 enemies)
rep(`    if (!G.barnRest || !G.barnRest.length) return;\n    for (const q of G.barnRest) { if (!vis(q.x, q.y, 60)) continue;`, `    if (!G.barnRest || !G.barnRest.length || SK.fx) return;\n    for (const q of G.barnRest) { if (!vis(q.x, q.y, 60)) continue;`, '따개비 밑동');
// 문어의 물거품·김, 모으기·응축 줄기와 번개
wrapPr('krSteam', '', 'SK.bias = 12; ', 'SK.bias = 0; ');
wrapPr('krakenFx0', 'e', 'SK.bias = 14; ', 'SK.bias = 0; ');
// 대왕 문어: 실 촉수(미리 그려 둔 그림 대신 매 프레임 엔진 선으로), 다리 끝 입·점액 줄·아가리·창 경고 점. 몸이 누운 평면(SK.gc) 위에 그림
rep(`SK.cur = { e, ox: x, oy: y, alt: SK.AIR }; }\n`, `SK.cur = { e, ox: x, oy: y, alt: SK.AIR }; }\n    const k2pr = SK.pr; if (skk) { SK.pr = true; SK.gc = y; }\n`, '대왕 문어 덧그림');
rep(`      if (FRAMENO - FB.f >= 2 || FRAMENO < FB.f) {\n        FB.f = FRAMENO; FB.tips.length = 0; const c2 = FB.c; c2.clearRect(0, 0, fs, fs); ctx = c2;`,
  `      if (skk || FRAMENO - FB.f >= 2 || FRAMENO < FB.f) {\n        FB.f = skk ? -9 : FRAMENO; FB.tips.length = 0; const c2 = skk ? main : FB.c, FRx = skk ? Math.round(x) : FR, FRy = skk ? Math.round(y) : FR, hA = skk ? enterK : 1; if (!skk) { c2.clearRect(0, 0, fs, fs); ctx = c2; }`, '실 촉수');
rep(`let px = FR + Math.cos(a0) * RB * 0.95, py = FR + Math.sin(a0) * RB * 0.95;`, `let px = FRx + Math.cos(a0) * RB * 0.95, py = FRy + Math.sin(a0) * RB * 0.95;`, '실 촉수 자리');
rep(`          c2.globalAlpha = 0.6; for (const [x1, y1, x2, y2, u] of seg) line(`, `          c2.globalAlpha = 0.6 * hA; for (const [x1, y1, x2, y2, u] of seg) line(`, '실 촉수 테');
rep(`          c2.globalAlpha = 0.95; for (const [x1, y1, x2, y2, u] of seg) line(`, `          c2.globalAlpha = 0.95 * hA; for (const [x1, y1, x2, y2, u] of seg) line(`, '실 촉수 심');
rep(`          FB.tips.push([px - FR, py - FR]);`, `          FB.tips.push([px - FRx, py - FRy]);`, '실 촉수 끝');
rep(`      main.globalAlpha = enterK; main.drawImage(FB.cv, Math.round(x) - FR, Math.round(y) - FR);`, `      main.globalAlpha = enterK; if (!skk) main.drawImage(FB.cv, Math.round(x) - FR, Math.round(y) - FR);`, '실 촉수 그림');
rep(`    main.globalAlpha = enterK;\n    // ---- 2) 문어 다리 여덟 개`, `    main.globalAlpha = enterK; if (skk) SK.bias = 12;\n    // ---- 2) 문어 다리 여덟 개`, '다리 위 덧그림 깊이');
rep(`    if (skk) { main.restore(); main.globalAlpha = 1; SK.cur = null; }\n  }`, `    if (skk) { main.restore(); main.globalAlpha = 1; SK.cur = null; SK.pr = k2pr; SK.gc = null; SK.bias = 0; }\n  }`, '대왕 문어 덧그림 끝');
// 테슬라 코일: 범위 점선 고리와 사방 번개는 평면에 눕히고, 번개·코일 고리·구슬은 엔진 조각으로
wrapPr('k2CoilsDraw', '');
rep(`const TC = C.enemy.kraken2.tesla, run = G.state === 'playing', p = G.player, R = TC.r / S;\n    for (const c of G.k2coils) {`, `const TC = C.enemy.kraken2.tesla, run = G.state === 'playing', p = G.player, R = TC.r / S, KY = SK.fx ? SK.sq : 1;\n    for (const c of G.k2coils) {`, '코일 눕힘');
rep(`rect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R), 1, 1, '#c79bff');`, `rect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R * KY), 1, 1, '#c79bff');`, '코일 범위 점');
rep(`zig(x, y - 5, x + Math.cos(a) * l, y + Math.sin(a) * l, 2,`, `zig(x, y - 5, x + Math.cos(a) * l, y + Math.sin(a) * l * KY, 2,`, '코일 번개');
// 잠행충: 솟구치는 몸에서 쏟아지는 모래알
rep(`ctx.globalAlpha = 0.9 * (1 - u); rect(Math.round(gx), Math.round(y + 3 + u * (6 + q.h * 12)), 1, u < 0.5 ? 2 : 1, j & 1 ? '#f6dcae' : '#b0703e');`, `ctx.globalAlpha = 0.9 * (1 - u); (SK.fx ? SK.rect : rect)(Math.round(gx), Math.round(y + 3 + u * (6 + q.h * 12)), 1, u < 0.5 ? 2 : 1, j & 1 ? '#f6dcae' : '#b0703e', ctx.globalAlpha);`, '잠행충 모래알');

// 기체의 그을림·달궈짐: 예전 그림을 색칠해 덧씌우는 대신 엔진 모형의 색(그을린 색·달궈진 색)으로 (sk-render.js 의 player)
rep(`ctx.globalAlpha = Math.min(0.6, 0.15 + 0.5 * h); blit(tint(cv, '#1c0e08'), x, y);`, `ctx.globalAlpha = Math.min(0.6, 0.15 + 0.5 * h); if (!SK.fx) blit(tint(cv, '#1c0e08'), x, y);`, '그을림');
rep(`    if (on) { ctx.globalAlpha = 0.35 + 0.3 * fl; blit(tint(cv, fl > 0.6 ? '#ffe2a0' : '#ff6a1a'), x, y); }`, `    if (on) { ctx.globalAlpha = 0.35 + 0.3 * fl; if (!SK.fx) blit(tint(cv, fl > 0.6 ? '#ffe2a0' : '#ff6a1a'), x, y); }`, '지져짐');
rep(`    else { ctx.globalAlpha = 0.45 * h * (0.75 + 0.25 * Math.sin(now * 6)); blit(tint(cv, '#c82a08'), x, y); }`, `    else { ctx.globalAlpha = 0.45 * h * (0.75 + 0.25 * Math.sin(now * 6)); if (!SK.fx) blit(tint(cv, '#c82a08'), x, y); }`, '식는 열');
rep(`ctx.globalAlpha = Math.min(0.55, 0.12 + 0.45 * h); blit(tint(cv, '#120c0a'), x, y);   // 그을음`, `ctx.globalAlpha = Math.min(0.55, 0.12 + 0.45 * h); if (!SK.fx) blit(tint(cv, '#120c0a'), x, y);   // 그을음`, '그을음');
rep(`ctx.globalAlpha = (0.2 + 0.25 * fl) * (1 - since / 0.5); blit(tint(cv, '#ff7a1a'), x, y); }   // 불에 달궈짐`, `ctx.globalAlpha = (0.2 + 0.25 * fl) * (1 - since / 0.5); if (!SK.fx) blit(tint(cv, '#ff7a1a'), x, y); }   // 불에 달궈짐`, '불에 달궈짐');

// ---- 죽을 때 튀는 조각 · 잘린 다리 · 땅에 남는 시체: 예전 그림을 찢어 만든 조각 대신 엔진의 조각 모형으로
// (sk-render.js 의 SK.gib · SK.rest · SK.sev · SK.leechCut · SK.cfall). 조각마다 어떤 모형을 쓸지 gk 로 표시
const tag = (a, gk, why) => rep(a, a.replace('{ ', `{ gk: ${gk}, `), '조각 표시: ' + why);
tag(`GIBS.push({ cv, rotg: 1, sc0: pc ? 0.62 : 0.8,`, `pc ? 'wormB' : 'bit'`, '잠행충(땅속)');
tag(`const g = { cv: q.cv, rotg: 1, sc0: sc, fall: true, x: f.x + ox * S * sc,`, `head ? 'wormH' : f.wt === 'tail' ? 'wormT' : 'wormB'`, '잠행충 마디');
tag(`const g = { cv, rotg: 1, sc0: Math.max(0.75, sc),`, `'bit'`, '잠행충 잔 조각');
tag(`GIBS.push({ cv: q.cv, rotg: 1, sc0: 0.9, fall: true, land: true, big: false,`, `f.ring ? 'barnR' : 'barnB'`, '따개비');
tag(`GIBS.push({ cv: q.cv, rotg: 1, x: f.x + q.ox * S * 0.5,`, `'manta'`, '가오리');
tag(`GIBS.push({ cv: q.cv, rotg: 1, x: f.x + q.ox * S, y: f.y + H + q.oy * S, vx:`, `'krShard'`, '문어 몸');
tag(`GIBS.push({ cv: sp.krBits[i % sp.krBits.length], rotg: 1,`, `'arm'`, '문어 촉수 토막');
tag(`GIBS.push({ cv: B.cv, rotg: 1, sc0: sc * 0.9,`, `'carrierBit'`, '모함 뜯긴 조각');
tag(`GIBS.push({ P3, cv, x: f.x,`, `P3 ? 'wasp' : 'waspOrb'`, '갑충');
tag(`GIBS.push({ cv: q.cv, rotg: 1, sc0: 1, fall: true, x: f.x + q.ox * S,`, `'k2'`, '대왕 문어');
tag(`GIBS.push({ cv: B.eye,`, `'eye'`, '눈알');
tag(`GIBS.push({ cv: B.beak,`, `'beak'`, '부리');
tag(`GIBS.push({ cv: q.cv, rotg: 1, sc0: sc * rnd(0.85, 1.05),`, `'carrier'`, '모함');
tag(`GIBS.push({ cv: q.cv, rotg: 1, x: f.x + Math.cos(a) * 6,`, `gibSet ? 'meat' : 'jelly'`, '해파리');
// 날아가는 조각: 엔진 모형으로 (그림자는 엔진이 드리움)
rep(`      const cv = g.P3 ? voxView(g.P3, g.ang, 0) : g.rotg ? rot(g.cv, g.ang, 32) : g.cv, sc = g.land ?`,
  `      if (SK.fx) { SK.gib(g, g.land ? g.scG + (g.sc0 - g.scG) * Math.max(0, Math.min(1.3, g.z / g.z0)) : (g.sc0 || 1) * (1 - 0.55 * end) * (g.fall ? 1 - 0.5 * kk : 1), end); continue; }\n      const cv = g.P3 ? voxView(g.P3, g.ang, 0) : g.rotg ? rot(g.cv, g.ang, 32) : g.cv, sc = g.land ?`, '날아가는 조각');
rep(`WREST.push({ cv: g.cv, ang: g.ang, x: g.x, y: g.y, sc: g.scG,`, `WREST.push({ g, cv: g.cv, ang: g.ang, x: g.x, y: g.y, sc: g.scG,`, '떨어진 조각의 모형');
// 땅에 남은 조각과 해골: 엔진 모형으로. 떨어진 자리의 모래알은 엔진 점으로
wrapPr('wormRest', '');
rep(`const cv = r.cv ? rot(r.cv, r.ang, 32) : null, sc = (r.sc || 1) *`, `const cv = r.cv ? (SK.fx ? r.cv : rot(r.cv, r.ang, 32)) : null, sc = (r.sc || 1) *`, '시체 조각 그림');
rep(`      ctx.globalAlpha = 0.4 * out; ctx.drawImage(tint(cv, '#1a0c06'),`, `      if (SK.fx) { SK.rest(r, age, out, hit, sc); ctx.globalAlpha = 1; continue; }\n      ctx.globalAlpha = 0.4 * out; ctx.drawImage(tint(cv, '#1a0c06'),`, '시체 조각');
// 모래 속에서 터진 자리: 솟는 둔덕·구덩이는 엔진 모형, 고인 피·금·모래알은 그 위에 얹는 엔진 점
wrapPr('wormHeave', 'r, age, x, y, ix', 'SK.bias = 7; ', 'SK.bias = 0; ');
rep(`ctx.globalAlpha = 1; blit(moundCv(big ? 5 : 4), x + 1, y + 1 - Math.round(age * 20));`, `ctx.globalAlpha = 1; if (SK.fx) SK.mound('moundW' + (big ? 2 : 1), r.x / S, r.y / S, 0.7 + age * 4); else blit(moundCv(big ? 5 : 4), x + 1, y + 1 - Math.round(age * 20));`, '터지기 직전 둔덕');
rep(`    ctx.globalAlpha = out; blit(moundCv(2), x + 1, y + 1);                                                   // 터진 구덩이`, `    ctx.globalAlpha = out; if (SK.fx) SK.mound(out > 0.6 ? 'crater0' : 'crater1', r.x / S, r.y / S, out > 0.6 ? 1 : 0.6 + out * 0.65); else blit(moundCv(2), x + 1, y + 1);`, '터진 구덩이');
rep(`      ctx.globalAlpha = 0.9 * (1 - u); rect(Math.round(gx), Math.round(hy + u * 10), 1, u < 0.5 ? 2 : 1, j & 1 ? '#f6dcae' : '#b0703e');`, `      ctx.globalAlpha = 0.9 * (1 - u); (SK.fx ? SK.rect : rect)(Math.round(gx), Math.round(hy + u * 10), 1, u < 0.5 ? 2 : 1, j & 1 ? '#f6dcae' : '#b0703e', ctx.globalAlpha);`, '내민 머리의 모래알');
// 잘려 날아가는 문어 다리: 공 사슬로 (꿈틀대는 모양은 그대로 계산)
rep(`      chain(main, scr, KRK, 'kr', 3);\n      { const [ex, ey, er2] = scr[0]; disc(`, `      if (SK.fx) SK.sev(q, pts, mx2, my2, u); else chain(main, scr, KRK, 'kr', 3);\n      if (!SK.fx) { const [ex, ey, er2] = scr[0]; disc(`, '잘린 문어 다리');
rep(`      for (let j = 2; j < scr.length; j += 2) { const [px, py, r] = scr[j]; if (r >= 1.2) rect(`, `      if (!SK.fx) for (let j = 2; j < scr.length; j += 2) { const [px, py, r] = scr[j]; if (r >= 1.2) rect(`, '잘린 다리 빨판');
rep(`const e0 = scr[0]; airBlood((e0[0] + ox) * S, (e0[1] + oy) * S, rnd(0, TAU), 2, 60, Math.PI);`, `airBlood(q.x + pts[0][0] - mx2, q.y + pts[0][1] - my2, rnd(0, TAU), 2, 60, Math.PI);`, '잘린 다리의 피');
// 끊겨 떨어지는 거머리 촉수: 공 사슬 + 빨판 모형
rep(`    ctx.globalAlpha = fade * (H.airAlpha + (0.36 - H.airAlpha) * (1 - zk));   // 그림자`, `    if (SK.fx) { SK.leechCut(pts, fade, landed); if (G.state === 'playing' && fade > 0.5 && Math.random() < (landed ? 0.12 * (1 - gk) : 0.6)) bloodSpurt(pts[0].x, pts[0].y, rnd(0, TAU), 1, landed ? 25 : 70, 3.2); return; }\n    ctx.globalAlpha = fade * (H.airAlpha + (0.36 - H.airAlpha) * (1 - zk));   // 그림자`, '끊긴 거머리 촉수');
// 추락하는 모함: 몸은 엔진 모형(가장 다친 색), 뜯긴 자리는 속살 덩이, 늘어진 촉수는 엔진 선
wrapPr('carrierFalls', '');
rep(`      if (!vis(c.x, c.y, 140)) continue;\n      // 구멍 뚫린 몸 (모양 그대로, 뜯긴 자리만 비움)\n      const o = c._cv.getContext('2d'), cw = c._cv.width, ch = c._cv.height;`,
  `      if (!vis(c.x, c.y, 140)) continue;\n      if (SK.fx) SK.cfall(c, k, sc);\n      // 구멍 뚫린 몸 (모양 그대로, 뜯긴 자리만 비움)\n      if (!SK.fx) {\n      const o = c._cv.getContext('2d'), cw = c._cv.width, ch = c._cv.height;`, '추락하는 모함');
rep(`      o.globalAlpha = 1; o.globalCompositeOperation = 'source-over';\n`, `      o.globalAlpha = 1; o.globalCompositeOperation = 'source-over';\n      }\n`, '추락하는 모함 2');
rep(`ctx.globalAlpha = 0.2 + 0.3 * k; ctx.drawImage(tint(base, st.shadow.col),`, `ctx.globalAlpha = 0.2 + 0.3 * k; if (!SK.fx) ctx.drawImage(tint(base, st.shadow.col),`, '추락 그림자');
rep(`      ctx.globalAlpha = 1; ctx.drawImage(cv, x0, y0, w, h);\n      ctx.globalAlpha = 0.2 + 0.45 * k; ctx.drawImage(tint(cv, '#16060e'), x0, y0, w, h);`, `      ctx.globalAlpha = 1; if (!SK.fx) ctx.drawImage(cv, x0, y0, w, h);\n      ctx.globalAlpha = 0.2 + 0.45 * k; if (!SK.fx) ctx.drawImage(tint(cv, '#16060e'), x0, y0, w, h);`, '추락 몸');

// 기름 방울과 땅의 기름 얼룩 (석유 진드기·유정 거북): 엔진 점으로
wrapPr('rigDropsStep', '');
// ---- 미사일: 몸은 엔진이 그리므로 방향별 미사일 그림을 새로 만들지 않음 (보스가 사방으로 쏘면 방향마다 새 그림을 만드느라 끊겼음)
rep(`      const x = X(m.x), y = Y(m.y), cv = rot(m.mini ? sp.mini : sp.missile, m.a + Math.PI / 2, ROT);\n      SK.mute = SK.on;`,
  `      SK.mute = SK.on;\n      const x = X(m.x), y = Y(m.y), cv = rot(m.mini ? sp.mini : sp.missile, m.a + Math.PI / 2, ROT);`, '내 미사일 그림');
rep(`      const cv = rot(base, (m.va ?? m.a) + Math.PI / 2, ROT);\n`, `      const mu1 = SK.mute; SK.mute = SK.on;\n      const cv = rot(base, (m.va ?? m.a) + Math.PI / 2, ROT);\n      SK.mute = mu1;\n`, '적 미사일 그림');

rep(`if (k) shade(cv, q, k); blit(cv, q[0], q[1]); };`, `if (k && !SK.mute) shade(cv, q, k); blit(cv, q[0], q[1]); };`, '광선 갑충 파츠 그늘(엔진 화면에서는 안 씀)');

// ---- 조준: 기울어진 화면에서 커서가 가리키는 곳 (공중 높이의 평면)
rep(`    const mx = (G.mouse.sx - v.w / 2) / v.zoom, my = (G.mouse.sy - v.h / 2) / v.zoom;`, `    const mx = (G.mouse.sx - v.w / 2) / v.zoom, my = (G.mouse.sy - v.h / 2) / v.zoom / (window.SK && SK.on ? SK.sq : 1);`, '조준');
rep(`Math.max(1, Math.hypot(v.w, v.h) / 2 / v.zoom / 734)`, `Math.max(1, Math.hypot(v.w, v.h / (window.SK && SK.on ? SK.sq : 1)) / 2 / v.zoom / 734)`, '등장 거리');

// ---- 엔진 불러오기 (끝에): 엔진과 그림 묶음을 base64 로 페이지에 담아, 파일 하나로 실행되게 함
const b64 = (f) => fs.readFileSync(path.join(here, 'pkg', f)).toString('base64');
const glue = fs.readFileSync(path.join(here, 'pkg/ace.js'), 'utf8');
if (glue.includes('</script')) throw new Error('ace.js 안에 </script 가 있어 그대로 넣을 수 없습니다');
rep(`</body>`, `<script type="application/octet-stream" id="sk-wasm">${b64('ace_bg.wasm')}</script>
<script type="application/octet-stream" id="sk-pack">${b64('assets.pack')}</script>
<script>
${glue}
</script>
<script>
(async function () {
  try {
    if (!navigator.gpu) throw new Error('이 브라우저에는 WebGPU 가 없습니다');
    const bytes = (id) => { const s = atob(document.getElementById(id).textContent.trim()), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
    await wasm_bindgen({ module_or_path: bytes('sk-wasm') });
    await window.SK.start(wasm_bindgen, bytes('sk-pack'), document.getElementById('sk-wgsl').textContent);
  } catch (e) { window.SK.fail(e); }
})();
</script>
</body>`, '엔진 불러오기');

fs.writeFileSync(path.join(root, 'susuki.html'), html);
console.log(`susuki.html: ${count}곳 고침, ${(html.length / 1024).toFixed(0)} KB`);
