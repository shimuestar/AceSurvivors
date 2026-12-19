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
const adapter = fs.readFileSync(path.join(here, 'web/sk-render.js'), 'utf8');
const wgsl = fs.readFileSync(path.join(here, 'ground.wgsl'), 'utf8');
rep(`\nwindow.PXSPRITES = {`, `\n</script>\n<script type="text/plain" id="sk-wgsl">\n${wgsl}</script>\n<script>\n${adapter}</script>\n<script>\nwindow.PXSPRITES = {`, '어댑터 삽입');

// ---- 좌표: 엔진 화면에서는 세로가 SK.sq 만큼 눌리고, 층마다 높이(SK.lift: 공중 = AIR, 지상 = 0)만큼 올려 그림
rep(`const X = (x) => Math.round(x / S) - ox, Y = (y) => Math.round(y / S) - oy;`,
  `const SK = window.SK;\n  const X = (x) => Math.round(x / S) - ox, Y = (y) => (SK.on ? Math.floor((y / S) * SK.sq + 0.5) - SK.oy - SK.lift : Math.round(y / S) - oy);`, 'X, Y');
rep(`const fX = (x) => x / S - ox, fY = (y) => y / S - oy;`, `const fX = (x) => x / S - ox, fY = (y) => (SK.on ? (y / S) * SK.sq - SK.oy - SK.lift : y / S - oy);`, 'fX, fY');

// ---- 엔진이 몸을 그리는 것은 예전 그림(몸·그림자·테두리)을 건너뜀. 빛·체력바·이펙트는 그대로 겹쳐 그림
rep(`function blit(cv, x, y) { ctx.drawImage(`, `function blit(cv, x, y) { if (SK.mute) return; ctx.drawImage(`, 'blit');
rep(`  function shadow(cv, x, y, k) {\n    if (!PX.shadows) return;`, `  function shadow(cv, x, y, k) {\n    if (!PX.shadows || SK.mute) return;`, 'shadow');
rep(`  function rim(cv, x, y, col, a) {\n`, `  function rim(cv, x, y, col, a) {\n    if (SK.mute) return;\n`, 'rim');
// 지상 적
rep(`    for (const e of G.enemies) {\n      if (!e.ground || e.dead || e.type === 'rig'`, `    for (const e of G.enemies) {\n      SK.mute = SK.on && !!SK.ported[e.type];\n      if (!e.ground || e.dead || e.type === 'rig'`, 'ground 루프');
rep(`      if (e.riseAge != null) ambushBurst(e, x, y);\n      hpBar(e, x, y);\n    }\n  }`, `      SK.mute = false;\n      if (e.riseAge != null) ambushBurst(e, x, y);\n      hpBar(e, x, y);\n    }\n    SK.mute = false;\n  }`, 'ground 끝');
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

// ---- 플레이어: 몸은 엔진이, 분사·쉴드·비행운 같은 빛과 선은 예전 그리기가 겹쳐 그림
rep(`    let y = (bh >> 1) + Math.round((p.y - G.cam.y) / S) - shy;\n    x += hk.ox; y += hk.oy;`,
  `    let y = SK.on ? Y(p.y) : (bh >> 1) + Math.round((p.y - G.cam.y) / S) - shy;\n    const skx0 = x, sky0 = y;\n    x += hk.ox; y += hk.oy;`, '플레이어 위치');
rep(`    if (p.crash != null) { crashShip(p, S3, x, y); return; }`,
  `    if (SK.on) SK.pl = { phi, ship: ship.id, dx: x - skx0, dy: y - sky0, flash: hk.tint ? hk.ta : 0 };\n    if (p.crash != null) { if (!SK.on) crashShip(p, S3, x, y); return; }`, '플레이어 넘김');
rep(`    const cv = shipView(S3, headIx * (TAU / SHIP_DIRS), phi), base = { height: S3.h };\n    shadow(cv, x, y, 1);`,
  `    const cv = shipView(S3, headIx * (TAU / SHIP_DIRS), phi), base = { height: S3.h };\n    if (!SK.on) shadow(cv, x, y, 1);`, '플레이어 그림자');
rep(`    if (st.rim.a > 0) rim(cv, x, y, st.rim.ally, st.rim.a);\n    blit(cv, x, y);\n    if (hk.tint) {`, `    if (st.rim.a > 0 && !SK.on) rim(cv, x, y, st.rim.ally, st.rim.a);\n    if (!SK.on) blit(cv, x, y);\n    if (hk.tint && !SK.on) {`, '플레이어 몸');
// 분사 불꽃·보조 분사의 방향도 화면에서 세로로 눌림
rep(`    const at = (r, f) => [x + ca * f + rx * r * cphi, y + sa * f + ry * r * cphi];`, `    const skq = SK.on ? SK.sq : 1;\n    const at = (r, f) => [x + ca * f + rx * r * cphi, y + (sa * f + ry * r * cphi) * skq];`, '분사 자리');
rep(`    const jet = (q, dx, dy, len, w, cols, gas) => {\n`, `    const jet = (q, dx, dy, len, w, cols, gas) => {\n      dy *= skq;\n`, '분사 방향');

// ---- 탄·미사일·폭탄·보석: 몸은 엔진이, 빛·꼬리·조준선은 예전 그리기가 겹쳐 그림
rep(`    for (const b of G.pbullets) {\n      if (!vis(b.x, b.y, 40)) continue;`, `    for (const b of G.pbullets) {\n      if (SK.on || !vis(b.x, b.y, 40)) continue;`, '아군 탄');
rep(`        glow(bx, by, 3.5, '#ff5ad8', 0.75 * fade); continue;\n      }`, `        glow(bx, by, 3.5, '#ff5ad8', 0.75 * fade); continue;\n      }\n      if (SK.on) continue;`, '적 탄');
rep(`      const x = X(m.x), y = Y(m.y), cv = rot(m.mini ? sp.mini : sp.missile, m.a + Math.PI / 2, ROT);\n      shadow(cv, x, y, 0.7);\n      if (m.speed > C.missile.launchSpeed + 60) {\n        const ca = Math.cos(m.a), sa = Math.sin(m.a);`,
  `      const x = X(m.x), y = Y(m.y), cv = rot(m.mini ? sp.mini : sp.missile, m.a + Math.PI / 2, ROT);\n      SK.mute = SK.on;\n      shadow(cv, x, y, 0.7);\n      if (m.speed > C.missile.launchSpeed + 60) {\n        const ca = Math.cos(m.a), sa = Math.sin(m.a) * (SK.on ? SK.sq : 1);`, '아군 미사일');
rep(`      if (st.rim.a > 0) rim(cv, x, y, st.rim.allyShot, st.rim.a);\n      blit(cv, x, y);\n    }`, `      if (st.rim.a > 0) rim(cv, x, y, st.rim.allyShot, st.rim.a);\n      blit(cv, x, y);\n      SK.mute = false;\n    }`, '아군 미사일 끝');
rep(`      if (m.kind === 'prox') { k2MslDraw(m, cv, x, y); continue; }\n      shadow(cv, x, y, 0.7);\n      if (m.homing) {\n        const ma = m.va ?? m.a, d = (vp ? 12 : 10) / S + 1, tx = x + 0.5 - Math.cos(ma) * d, ty = y + 0.5 - Math.sin(ma) * d;`,
  `      if (m.kind === 'prox') { k2MslDraw(m, cv, x, y); continue; }\n      SK.mute = SK.on;\n      const skq = SK.on ? SK.sq : 1;\n      shadow(cv, x, y, 0.7);\n      if (m.homing) {\n        const ma = m.va ?? m.a, d = (vp ? 12 : 10) / S + 1, tx = x + 0.5 - Math.cos(ma) * d, ty = y + 0.5 - Math.sin(ma) * d * skq;`, '적 미사일');
rep(`          const playing = G.state === 'playing', ca = Math.cos(ma), sa = Math.sin(ma);\n          if (m.st === 'launch') {`, `          const playing = G.state === 'playing', ca = Math.cos(ma), sa = Math.sin(ma) * skq;\n          if (m.st === 'launch') {`, '적 미사일 분사 방향');
rep(`          glowLine(tx, ty, tx - Math.cos(ma) * 7, ty - Math.sin(ma) * 7, 1, '#ff3d7a', 0.7);`, `          glowLine(tx, ty, tx - Math.cos(ma) * 7, ty - Math.sin(ma) * 7 * skq, 1, '#ff3d7a', 0.7);`, '적 미사일 꼬리');
rep(`      if (vp && m.rise && m.st === 'turn') RISEQ.push(() => blit(cv, x, y));   // 발사대 위에서 몸을 트는 동안은 연기 위에\n      if (blink) glow(`, `      if (vp && m.rise && m.st === 'turn' && !SK.on) RISEQ.push(() => blit(cv, x, y));   // 발사대 위에서 몸을 트는 동안은 연기 위에\n      SK.mute = false;\n      if (blink) glow(`, '적 미사일 끝');
// 폭탄: 낙하 지점 고리는 땅 높이에, 떨어지는 몸은 엔진이
rep(`      const k = b.t / b.T, tx = X(b.tx), ty = Y(b.ty), col = st.friend || '#ffa050';`, `      const k = b.t / b.T, tx = X(b.tx), ty = Y(b.ty) + (SK.on ? SK.AIR : 0), col = st.friend || '#ffa050';`, '폭탄 낙하 지점');
rep(`      const x = X(b.x + (b.tx - b.x) * k), y = Y(b.y + (b.ty - b.y) * k), r = Math.round((6 - 3.5 * k) / S + 0.3);\n      disc(x, y, r, '#1d1d24'); rect(x - (r > 1 ? 1 : 0), y - (r > 1 ? 1 : 0), 1, 1, '#8a8fa3');\n      glow(x + 0.5, y + 0.5, 2 + 2 * k, '#ff7a3a', 0.35 + 0.3 * Math.sin(now * 30));`,
  `      const x = X(b.x + (b.tx - b.x) * k), y = Y(b.y + (b.ty - b.y) * k) + (SK.on ? Math.round(SK.AIR * k * k) : 0), r = Math.round((6 - 3.5 * k) / S + 0.3);\n      if (!SK.on) { disc(x, y, r, '#1d1d24'); rect(x - (r > 1 ? 1 : 0), y - (r > 1 ? 1 : 0), 1, 1, '#8a8fa3'); }\n      glow(x + 0.5, y + 0.5, 2 + 2 * k, '#ff7a3a', 0.35 + 0.3 * Math.sin(now * 30));`, '폭탄 몸');
// 보석: 결정은 엔진이, 빨려 오는 빛줄과 빛무리는 그대로
rep(`leechTop(); gems(); sights();`, `leechTop(); SK.mute = SK.on; gems(); SK.mute = false; sights();`, '보석');

// ---- 폭발·입자: 지상 표적의 것은 땅 높이에, 공중의 것은 기체 높이에 그림
rep(`    if (GROUND_DEB[f.deb] || f.grnd) return groundParts(f);`, `    if (GROUND_DEB[f.deb] || f.grnd) { const n0 = PT.length; groundParts(f); for (let i = n0; i < PT.length; i++) PT[i].gr = 1; return; }`, '지상 입자 표시');
rep(`  function partsDraw(layer) {\n    for (const q of PT) {\n      if (q.dl > 0) continue;`, `  function partsDraw(layer) {\n    for (const q of PT) {\n      if (q.dl > 0) continue;\n      if (SK.on) SK.lift = q.gr ? 0 : SK.AIR;`, '입자 높이');
rep(`    partsDraw(0);\n    for (const f of G.fx) {\n      const k = f.t / f.T;`, `    partsDraw(0);\n    for (const f of G.fx) {\n      const k = f.t / f.T;\n      if (SK.on) SK.lift = f.k === 'boom' && (GROUND_DEB[f.deb] || f.grnd) ? 0 : SK.AIR;`, '폭발 높이');
rep(`    partsDraw(1);\n  }\n`, `    partsDraw(1);\n    if (SK.on) SK.lift = SK.AIR;\n  }\n`, '입자 끝');

// ---- 한 프레임: 엔진 화면이면 땅(지형·소품)은 엔진이 그리고, 예전 그리기는 층별 높이를 맞춰 덧그림
rep(`    ox = Math.round(G.cam.x / S) - (bw >> 1) + shx;\n    oy = Math.round(G.cam.y / S) - (bh >> 1) + shy;\n    terrain(); cactiDraw(); sinkWarp(); sinkFx(); wormGround(); ambushMounds(); rigLow(); tickLow(); ground(); fog(); sinkTop(); gustLow();`,
  `    ox = Math.round(G.cam.x / S) - (bw >> 1) + shx;\n    oy = Math.round(G.cam.y / S) - (bh >> 1) + shy;\n    SK.on = !!(SK.ready && SK.use && c.canvas.id === 'game');\n    if (SK.on) { SK.begin(bw, bh, shx, shy, now); oy = SK.oy; ctx.clearRect(0, 0, bw, bh); }\n    else { terrain(); cactiDraw(); sinkWarp(); }\n    sinkFx(); wormGround(); ambushMounds(); rigLow(); tickLow(); ground(); if (!SK.on) fog(); sinkTop(); SK.lift = SK.AIR; gustLow();`, '층 순서');
rep(`    if (G.state !== 'title' && G.state !== 'loadout' && G.state !== 'dead') missileAlerts();\n    if (G.state !== 'title' && G.state !== 'loadout') hud();\n  };`,
  `    if (SK.on) { SK.end(); SK.lift = 0; }\n    if (G.state !== 'title' && G.state !== 'loadout' && G.state !== 'dead') missileAlerts();\n    if (G.state !== 'title' && G.state !== 'loadout') hud();\n  };`, '프레임 끝');
// 화면 크기: 엔진 캔버스도 같은 크기로. 가로·세로는 짝수로 (가운데가 점 경계에 오도록)
rep(`    const w = Math.ceil((cssW * dpr) / kd), h = Math.ceil((cssH * dpr) / kd);\n    cv.width = w; cv.height = h;`, `    let w = Math.ceil((cssW * dpr) / kd), h = Math.ceil((cssH * dpr) / kd); w += w & 1; h += h & 1;\n    cv.width = w; cv.height = h;`, '짝수 크기');
rep(`    G.view = { w: (w * kd) / dpr, h: (h * kd) / dpr, dpr: 1, zoom: kd / dpr / ST.S };\n  };`, `    G.view = { w: (w * kd) / dpr, h: (h * kd) / dpr, dpr: 1, zoom: kd / dpr / ST.S };\n    if (cv.id === 'game') SK.resize(cv);\n  };`, '엔진 캔버스 크기');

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
