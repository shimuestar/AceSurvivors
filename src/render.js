// 그리기 전용. 프로토타입이라 전부 도형으로 그립니다.
// 읽기 규칙: 공중 객체는 그림자가 있고, 지상 객체는 그림자 없이 어두운 받침 위에 있습니다.
(function () {
  'use strict';
  const C = window.CFG, U = window.U, W = window.W, G = window.G, TAU = U.TAU;
  const R = window.R = {};
  const FONT = 'system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const SH = { x: 16, y: 22 };   // 그림자 오프셋
  const JET = 1.35;              // 플레이어 기체 그림 배율 (피격 판정은 config의 hitR)

  function poly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
  }
  function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, TAU); }

  const JET_BODY = [20, 0, 6, 4, -12, 5, -15, 0, -12, -5, 6, -4];
  const JET_WINGS = [5, 0, -8, -17, -12, -16, -7, 0, -12, 16, -8, 17];
  const JET_TAIL = [-9, 0, -16, -8, -17, -7, -13, 0, -17, 7, -16, 8];

  let view = null;
  const inView = (x, y, m) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;

  function drawPlayer(ctx) {
    const p = G.player, P = C.player;
    const roll = p.rollT > 0 ? Math.cos((1 - p.rollT / P.rollTime) * TAU) : 1;

    ctx.save();
    ctx.translate(p.x + SH.x, p.y + SH.y); ctx.rotate(p.a); ctx.scale(JET * 0.9, JET * 0.9 * roll);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    poly(ctx, JET_WINGS); ctx.fill(); poly(ctx, JET_BODY); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(JET, JET);
    // 주 엔진: 가속 중에는 길게, 그냥 날 때는 짧게, 멈춰 있으면 거의 꺼짐
    const fl = (p.boosting ? 24 : p.thrusting ? 12 : p.braking ? 0 : p.fwd > 20 ? 5 : 2) + Math.random() * (p.thrusting ? 6 : 2);
    ctx.fillStyle = p.boosting ? '#ffe08a' : '#ff9f43';
    poly(ctx, [-14, -3, -14 - fl, 0, -14, 3]); ctx.fill();
    if (p.braking) {
      // 감속 분사: 기수 앞 양쪽
      ctx.fillStyle = 'rgba(160,240,255,0.8)';
      poly(ctx, [12, -4, 16 + Math.random() * 5, -6, 12, -2]); ctx.fill();
      poly(ctx, [12, 4, 16 + Math.random() * 5, 6, 12, 2]); ctx.fill();
    }
    ctx.scale(1, roll);
    const hit = p.flash > 0;
    ctx.fillStyle = hit ? '#fff' : '#4d556e'; poly(ctx, JET_WINGS); ctx.fill();
    ctx.fillStyle = hit ? '#fff' : '#f0580e'; poly(ctx, JET_TAIL); ctx.fill();
    ctx.fillStyle = hit ? '#fff' : '#7d86a3'; poly(ctx, JET_BODY); ctx.fill();
    ctx.fillStyle = '#39c6e0'; ctx.beginPath(); ctx.ellipse(7, 0, 5, 2.2, 0, 0, TAU); ctx.fill();
    ctx.restore();

    if (p.sideDir !== 0) {
      // 좌우 분사 (A / D): 화면 기준이라 화면 가로 방향으로, 미는 방향의 반대쪽에서 나옴. 출력이 오를수록 길어짐
      const s = p.sideDir > 0 ? -1 : 1, sl = 6 + 16 * p.sidePow + Math.random() * 5;
      ctx.fillStyle = p.sidePow >= 1 ? '#ffffff' : '#9ff0ff';
      poly(ctx, [p.x + s * 12, p.y - 3, p.x + s * (12 + sl), p.y, p.x + s * 12, p.y + 3]); ctx.fill();
    }

    if (p.shield > 0.5) {
      const a = p.shieldFlash > 0 ? 0.85 : 0.12 + 0.2 * (p.shield / p.maxShield);
      ctx.strokeStyle = 'rgba(125,225,255,' + a + ')'; ctx.lineWidth = p.shieldFlash > 0 ? 3 : 1.5;
      circle(ctx, p.x, p.y, 31); ctx.stroke();
    }
    if (p.counterT > 0) {
      ctx.strokeStyle = 'rgba(255,224,102,' + (0.5 + 0.5 * Math.sin(G.t * 30)) + ')'; ctx.lineWidth = 3;
      circle(ctx, p.x, p.y, 38); ctx.stroke();
    }
    const m = p.mods;
    for (let i = 0; i < m.drone; i++) {
      const a = p.droneA + (i * TAU) / m.drone, r = C.parts.drone.radius;
      const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; circle(ctx, x + 8, y + 11, 6); ctx.fill();
      ctx.fillStyle = '#7dfcff'; circle(ctx, x, y, 7); ctx.fill();
      ctx.fillStyle = '#fff'; circle(ctx, x, y, 3); ctx.fill();
    }
  }

  function hpBar(ctx, e, w) {
    if (e.hp >= e.maxHp) return;
    const x = e.x - w / 2, y = e.y - e.r - 14;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x - 1, y - 1, w + 2, 6);
    ctx.fillStyle = '#ff5d73'; ctx.fillRect(x, y, w * Math.max(0, e.hp / e.maxHp), 4);
  }

  function drawGround(ctx, e) {
    const fl = e.flash > 0;
    if (e.type === 'hive') {
      const pulse = 1 + Math.sin(e.ph * 2) * 0.05;
      ctx.fillStyle = '#2a1436'; circle(ctx, e.x, e.y, e.r * 1.15); ctx.fill();
      ctx.fillStyle = fl ? '#fff' : '#6c2a86';
      for (let i = 0; i < 7; i++) {
        const a = (i * TAU) / 7 + 0.3;
        circle(ctx, e.x + Math.cos(a) * e.r * 0.55, e.y + Math.sin(a) * e.r * 0.55, e.r * 0.42 * pulse); ctx.fill();
      }
      ctx.fillStyle = fl ? '#fff' : '#e056fd'; circle(ctx, e.x, e.y, e.r * 0.4 * pulse); ctx.fill();
      ctx.fillStyle = '#ffd6ff'; circle(ctx, e.x, e.y, e.r * 0.16); ctx.fill();
      hpBar(ctx, e, 80);
      return;
    }
    // 포대류: 바다 위면 물결 고리를 둘러 구분
    if (e.sea) { ctx.strokeStyle = 'rgba(220,240,255,0.6)'; ctx.lineWidth = 2; circle(ctx, e.x, e.y, e.r + 6); ctx.stroke(); }
    ctx.fillStyle = '#231530'; circle(ctx, e.x, e.y, e.r + 2); ctx.fill();
    ctx.fillStyle = fl ? '#fff' : (e.type === 'sam' ? '#7a3158' : '#5b3a78'); circle(ctx, e.x, e.y, e.r - 2); ctx.fill();
    if (e.type === 'turret') {
      ctx.strokeStyle = '#e8c9ff'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.a) * (e.r + 6), e.y + Math.sin(e.a) * (e.r + 6)); ctx.stroke();
      ctx.fillStyle = '#e056fd'; circle(ctx, e.x, e.y, 5); ctx.fill();
    } else {
      const armed = e.t < 1 && Math.sin(G.t * 25) > 0;
      ctx.fillStyle = armed ? '#fff' : '#ff4d6d';
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3 - Math.PI / 2;
        poly(ctx, [e.x + Math.cos(a) * (e.r + 5), e.y + Math.sin(a) * (e.r + 5),
          e.x + Math.cos(a + 0.5) * 6, e.y + Math.sin(a + 0.5) * 6,
          e.x + Math.cos(a - 0.5) * 6, e.y + Math.sin(a - 0.5) * 6]);
        ctx.fill();
      }
    }
    hpBar(ctx, e, 34);
  }

  function drawAirShadow(ctx, e) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    const k = e.type === 'boss' ? 1.6 : 1;
    circle(ctx, e.x + SH.x * k, e.y + SH.y * k, e.r * 0.9); ctx.fill();
  }

  function drawAir(ctx, e) {
    const fl = e.flash > 0;
    ctx.save(); ctx.translate(e.x, e.y);
    if (e.type === 'swarm') {
      ctx.rotate(e.a); ctx.scale(e.r / 11, e.r / 11);   // 도형은 반경 11 기준, config 의 r 에 맞춰 확대
      ctx.fillStyle = fl ? '#fff' : '#c94fd8'; poly(ctx, [13, 0, -8, -9, -4, 0, -8, 9]); ctx.fill();
      ctx.fillStyle = '#ffe0ff'; circle(ctx, 3, 0, 2.2); ctx.fill();
    } else if (e.type === 'shooter') {
      ctx.rotate(e.a); ctx.scale(e.r / 14, e.r / 14);   // 도형은 반경 14 기준
      ctx.fillStyle = fl ? '#fff' : '#7b3fa6'; poly(ctx, [16, 0, 0, -13, -14, -8, -8, 0, -14, 8, 0, 13]); ctx.fill();
      ctx.fillStyle = fl ? '#fff' : '#ff9f43'; circle(ctx, 2, 0, 4.5); ctx.fill();
    } else if (e.type === 'boss') {
      const rage = e.hp < e.maxHp * 0.5;
      ctx.rotate(G.t * 0.4);
      ctx.fillStyle = fl ? '#fff' : (rage ? '#8a1f4f' : '#4a1d63');
      for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; circle(ctx, Math.cos(a) * e.r * 0.7, Math.sin(a) * e.r * 0.7, e.r * 0.45); ctx.fill(); }
      ctx.fillStyle = fl ? '#fff' : (rage ? '#c2255c' : '#7b3fa6'); circle(ctx, 0, 0, e.r * 0.72); ctx.fill();
      ctx.fillStyle = '#ffd43b'; circle(ctx, 0, 0, e.r * 0.3); ctx.fill();
      ctx.fillStyle = '#2a0d2e'; circle(ctx, 0, 0, e.r * 0.13); ctx.fill();
    }
    ctx.restore();
    if (e.type === 'shooter') hpBar(ctx, e, 26);
  }

  function drawShots(ctx) {
    const p = G.player;
    // 폭탄: 목표 지점 표시 + 떨어지는 탄체
    for (const b of G.bombs) {
      if (b.t < 0 || !inView(b.tx, b.ty, 150)) continue;
      const k = b.t / b.T;
      ctx.strokeStyle = 'rgba(255,160,80,' + (0.25 + 0.5 * k) + ')'; ctx.lineWidth = 2;
      circle(ctx, b.tx, b.ty, b.r * (1.25 - 0.25 * k)); ctx.stroke();
      const x = U.lerp(b.x, b.tx, k), y = U.lerp(b.y, b.ty, k);
      ctx.fillStyle = '#1d1d24'; circle(ctx, x, y, 6 - 3.5 * k); ctx.fill();
    }
    ctx.lineCap = 'round';
    for (const b of G.pbullets) {
      if (!inView(b.x, b.y, 30)) continue;
      const tx = b.x - b.vx * 0.018, ty = b.y - b.vy * 0.018, tier = b.tier;
      if (tier && tier.glow) {   // 높은 단계는 바깥 빛을 먼저 굵게 그림
        ctx.globalAlpha = 0.45; ctx.strokeStyle = tier.glow; ctx.lineWidth = tier.width + 4;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(tx, ty); ctx.stroke(); ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = b.auto ? '#8ef6ff' : tier ? tier.color : '#fff3b0';
      ctx.lineWidth = b.auto ? 2 : tier ? tier.width : 3;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(tx, ty); ctx.stroke();
    }
    for (const m of G.missiles) {
      if (!inView(m.x, m.y, 40)) continue;
      const k = m.mini ? 0.7 : 1, lit = m.speed > C.missile.launchSpeed + 60;
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.a); ctx.scale(k, k);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-9 + 8, -3 + 11, 20, 6);                       // 그림자
      if (lit) {                                                                                        // 불꽃
        const fl = 10 + Math.random() * 8;
        ctx.fillStyle = '#ff9f43'; poly(ctx, [-10, -3, -10 - fl, 0, -10, 3]); ctx.fill();
        ctx.fillStyle = '#fff3b0'; poly(ctx, [-10, -1.6, -10 - fl * 0.55, 0, -10, 1.6]); ctx.fill();
      }
      ctx.fillStyle = '#2b3550'; poly(ctx, [-10, -3, -5, -3, -10, -7]); ctx.fill(); poly(ctx, [-10, 3, -5, 3, -10, 7]); ctx.fill();   // 꼬리 날개
      ctx.fillStyle = '#f4f6fb'; ctx.fillRect(-10, -3, 17, 6);                                          // 몸통
      ctx.fillStyle = '#ff5a3c'; poly(ctx, [7, -3, 13, 0, 7, 3]); ctx.fill();                           // 탄두
      ctx.restore();
    }
    for (const m of G.emissiles) {
      if (!inView(m.x, m.y, 40)) continue;
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.a);
      if (!m.homing) { const k = 0.55 + 0.45 * U.clamp(m.life / C.emissile.fallTime, 0, 1); ctx.scale(k, k); }   // 추락하며 작아짐
      if (m.homing) { ctx.fillStyle = '#ffb3c6'; poly(ctx, [-7, -2.5, -7 - 14 - Math.random() * 8, 0, -7, 2.5]); ctx.fill(); }
      // 추적 종료 blinkTime 초 전부터 깜빡임. 끝에 가까울수록 빨라짐
      let body = m.homing ? '#ff2d55' : '#888';
      if (m.homing && m.life < C.emissile.blinkTime) {
        const hz = m.life < C.emissile.blinkTime * 0.4 ? 12 : 6;
        if (Math.floor(m.life * hz * 2) % 2 === 0) body = '#fff3b0';
      }
      ctx.fillStyle = body; poly(ctx, [10, 0, -7, -4, -7, 4]); ctx.fill();
      ctx.restore();
    }
    // 적 탄: 어떤 배경 위에서도 보이도록 어두운 테두리 + 밝은 심
    for (const b of G.ebullets) {
      if (!inView(b.x, b.y, 20)) continue;
      if (b.life < 0.3) ctx.globalAlpha = Math.max(0, b.life / 0.3);   // 사라지기 직전에 흐려짐
      ctx.fillStyle = '#3a0626'; circle(ctx, b.x, b.y, b.r + 2); ctx.fill();
      ctx.fillStyle = '#ff4fa3'; circle(ctx, b.x, b.y, b.r); ctx.fill();
      ctx.fillStyle = '#fff'; circle(ctx, b.x, b.y, b.r * 0.45); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 유도 미사일 경고 고리: 바깥 고리가 안쪽 고리에 닿는 순간 롤
    let near = Infinity;
    for (const m of G.emissiles) if (m.homing) near = Math.min(near, U.dist(m.x, m.y, p.x, p.y));
    if (near < 700) {
      ctx.strokeStyle = '#ff2d55'; ctx.lineWidth = 2; circle(ctx, p.x, p.y, 20); ctx.stroke();
      ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2.5; circle(ctx, p.x, p.y, 20 + near * 0.2); ctx.stroke();
    }
  }

  function drawFx(ctx) {
    for (const f of G.fx) {
      const k = f.t / f.T;
      if (f.k === 'boom') {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = f.col; circle(ctx, f.x, f.y, f.r * (0.35 + 0.65 * k)); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * (1 - k) + 0.5; circle(ctx, f.x, f.y, f.r * (0.5 + 0.7 * k)); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.k === 'smoke') {
        ctx.globalAlpha = 0.5 * (1 - k); ctx.fillStyle = '#e6ecf5'; circle(ctx, f.x, f.y, f.r * (1 + 2.2 * k)); ctx.fill(); ctx.globalAlpha = 1;
      } else if (f.k === 'spark') {
        ctx.globalAlpha = 1 - k; ctx.fillStyle = f.col; circle(ctx, f.x, f.y, 3 + 6 * k); ctx.fill(); ctx.globalAlpha = 1;
      } else if (f.k === 'beam') {
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#9dff8a'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke(); ctx.globalAlpha = 1;
      } else if (f.k === 'text') {
        ctx.globalAlpha = 1 - k * k; ctx.fillStyle = f.col; ctx.font = '800 18px ' + FONT; ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3;
        ctx.strokeText(f.s, f.x, f.y - 26 * k); ctx.fillText(f.s, f.x, f.y - 26 * k); ctx.globalAlpha = 1;
      }
    }
  }

  function drawWorld(ctx) {
    const v = G.view, S = C.world.size, z = v.zoom, p = G.player;
    const shx = (Math.random() - 0.5) * G.shake * v.dpr, shy = (Math.random() - 0.5) * G.shake * v.dpr;
    ctx.setTransform(z, 0, 0, z, v.w / 2 - G.cam.x * z + shx, v.h / 2 - G.cam.y * z + shy);
    view = { x0: G.cam.x - v.w / 2 / z, x1: G.cam.x + v.w / 2 / z, y0: G.cam.y - v.h / 2 / z, y1: G.cam.y + v.h / 2 / z };

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(W.canvas, 0, 0, S, S);
    ctx.strokeStyle = 'rgba(255,80,80,0.7)'; ctx.lineWidth = 4; ctx.setLineDash([24, 16]);
    ctx.strokeRect(0, 0, S, S); ctx.setLineDash([]);

    // 외계 군락 지대: 둥지가 죽으면 서서히 걷힘
    for (const c of G.creeps) {
      if (c.k <= 0 || !inView(c.x, c.y, c.r)) continue;
      ctx.fillStyle = 'rgba(96,28,120,' + 0.42 * c.k + ')'; circle(ctx, c.x, c.y, c.r * (0.6 + 0.4 * c.k)); ctx.fill();
      ctx.fillStyle = 'rgba(60,12,84,' + 0.4 * c.k + ')'; circle(ctx, c.x, c.y, c.r * 0.55 * c.k); ctx.fill();
    }

    for (const e of G.enemies) if (e.ground && inView(e.x, e.y, 80)) drawGround(ctx, e);

    // 폭탄 조준점 (기수 앞 지면)
    const bt = G.bombTarget(), ready = p.bombT <= 0;
    if (bt.lock) {
      // 폭탄 조준 보조가 잡은 지상 대상
      const r = bt.lock.r + 10;
      ctx.strokeStyle = ready ? '#ffb27a' : 'rgba(255,178,122,0.4)'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        ctx.beginPath(); ctx.arc(bt.x, bt.y, r, a - 0.4, a + 0.4); ctx.stroke();
      }
    }
    ctx.strokeStyle = ready ? 'rgba(255,170,90,0.9)' : 'rgba(255,170,90,0.3)'; ctx.lineWidth = 2;
    circle(ctx, bt.x, bt.y, 9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bt.x - 15, bt.y); ctx.lineTo(bt.x - 5, bt.y); ctx.moveTo(bt.x + 5, bt.y); ctx.lineTo(bt.x + 15, bt.y);
    ctx.moveTo(bt.x, bt.y - 15); ctx.lineTo(bt.x, bt.y - 5); ctx.moveTo(bt.x, bt.y + 5); ctx.lineTo(bt.x, bt.y + 15); ctx.stroke();

    for (const g of G.gems) {
      if (!inView(g.x, g.y, 10)) continue;
      ctx.fillStyle = '#0b3b4a'; poly(ctx, [g.x, g.y - 6, g.x + 5, g.y, g.x, g.y + 6, g.x - 5, g.y]); ctx.fill();
      ctx.fillStyle = '#5ef2ff'; poly(ctx, [g.x, g.y - 4, g.x + 3.5, g.y, g.x, g.y + 4, g.x - 3.5, g.y]); ctx.fill();
    }

    for (const e of G.enemies) if (!e.ground && inView(e.x, e.y, 120)) drawAirShadow(ctx, e);
    for (const e of G.enemies) if (!e.ground && inView(e.x, e.y, 120)) drawAir(ctx, e);

    // 마우스 커서: 좌우 분사 방향 표시. 기체에서 커서까지 옅은 선, 출력이 높을수록 진하게
    if (G.mouse.has && G.state !== 'dead') {
      const mx = G.mouse.x, my = G.mouse.y, k2 = 0.25 + 0.55 * p.turnPow;
      ctx.strokeStyle = 'rgba(159,240,255,' + (0.12 + 0.25 * p.turnPow) + ')'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 9]);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(mx, my); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(159,240,255,' + k2 + ')'; ctx.lineWidth = 2;
      circle(ctx, mx, my, 9); ctx.stroke();
    }

    // 미사일이 노릴 대상 (L 을 누르면 여기로 감): 노란 마름모
    const ml = p.mslLock;
    if (ml && !ml.dead) {
      const r = ml.r + 14, spin = G.t * 2;
      ctx.save(); ctx.translate(ml.x, ml.y); ctx.rotate(Math.PI / 4 + spin * 0.15);
      ctx.strokeStyle = p.counterT > 0 ? '#ffffff' : '#ffe066'; ctx.lineWidth = 2;
      ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
      ctx.restore();
    }

    // 조준 보조가 잡은 대상 표시
    const at = p.assist;
    if (at && !at.dead) {
      const r = at.r + 8;
      ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        ctx.beginPath(); ctx.arc(at.x, at.y, r, a - 0.35, a + 0.35); ctx.stroke();
      }
    }

    if (G.state !== 'dead') drawPlayer(ctx);
    drawShots(ctx);
    drawFx(ctx);
  }

  // ---------------------------------------------------------------- HUD (CSS 픽셀 좌표)
  function bar(ctx, x, y, w, h, k, col, bg) {
    ctx.fillStyle = bg || 'rgba(8,16,32,0.6)'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = col; ctx.fillRect(x, y, w * U.clamp(k, 0, 1), h);
  }
  function label(ctx, s, x, y, size, col, align, weight) {
    ctx.font = (weight || 600) + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(s, x + 1, y + 1);
    ctx.fillStyle = col || '#fff'; ctx.fillText(s, x, y);
  }
  const mmss = (t) => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  function edgeMarker(ctx, e, col, w, h) {
    const v = G.view, sx = ((e.x - G.cam.x) * v.zoom + v.w / 2) / v.dpr, sy = ((e.y - G.cam.y) * v.zoom + v.h / 2) / v.dpr;
    const m = 34;
    if (sx > m && sx < w - m && sy > m && sy < h - m) return;
    const cx = w / 2, cy = h / 2, dx = sx - cx, dy = sy - cy;
    const k = Math.min((cx - m) / Math.abs(dx || 1e-6), (cy - m) / Math.abs(dy || 1e-6));
    const x = cx + dx * k, y = cy + dy * k, a = Math.atan2(dy, dx);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; poly(ctx, [14, 0, -9, -11, -9, 11]); ctx.fill();
    ctx.fillStyle = col; poly(ctx, [11, 0, -7, -8, -7, 8]); ctx.fill();
    ctx.restore();
    const d = Math.round(U.dist(e.x, e.y, G.player.x, G.player.y) / 10) * 10;
    label(ctx, String(d), x - Math.cos(a) * 26, y - Math.sin(a) * 26 + 4, 11, '#fff', 'center');
  }

  function drawMinimap(ctx, w, h) {
    const S = C.world.size, sz = 150, x = w - sz - 16, y = h - sz - 16, k = sz / S, p = G.player;
    ctx.fillStyle = 'rgba(8,16,32,0.7)'; ctx.fillRect(x - 3, y - 3, sz + 6, sz + 6);
    ctx.globalAlpha = 0.85; ctx.imageSmoothingEnabled = false; ctx.drawImage(W.canvas, x, y, sz, sz); ctx.globalAlpha = 1;
    for (const e of G.enemies) {
      if (e.type === 'hive') { ctx.fillStyle = '#f06bff'; ctx.fillRect(x + e.x * k - 3.5, y + e.y * k - 3.5, 7, 7); }
      else if (e.type === 'boss') { ctx.fillStyle = '#ff2d55'; circle(ctx, x + U.clamp(e.x, 0, S) * k, y + U.clamp(e.y, 0, S) * k, 5); ctx.fill(); }
      else if (e.ground) { ctx.fillStyle = '#2a1436'; ctx.fillRect(x + e.x * k - 1.5, y + e.y * k - 1.5, 3, 3); }
    }
    const px = x + U.clamp(p.x, 0, S) * k, py = y + U.clamp(p.y, 0, S) * k;
    ctx.save(); ctx.translate(px, py); ctx.rotate(p.a); ctx.fillStyle = '#fff'; poly(ctx, [6, 0, -4, -4, -4, 4]); ctx.fill(); ctx.restore();
  }

  function drawHud(ctx) {
    const v = G.view, w = v.w / v.dpr, h = v.h / v.dpr, p = G.player;
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);

    if (G.slowT > 0) {
      const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.8);
      g.addColorStop(0, 'rgba(120,240,255,0)'); g.addColorStop(1, 'rgba(120,240,255,0.28)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    if (p.flash > 0) { ctx.fillStyle = 'rgba(255,40,60,' + p.flash * 0.6 + ')'; ctx.fillRect(0, 0, w, h); }

    // 경험치
    ctx.fillStyle = 'rgba(8,16,32,0.6)'; ctx.fillRect(0, 0, w, 6);
    ctx.fillStyle = '#5ef2ff'; ctx.fillRect(0, 0, w * (p.xp / p.xpNeed), 6);

    // 쉴드 / HP
    bar(ctx, 18, 24, 220, 8, p.shield / p.maxShield, '#6fd8ff');
    bar(ctx, 18, 40, 220, 12, p.hp / p.maxHp, '#ff5d73');
    label(ctx, '쉴드 ' + Math.ceil(p.shield), 246, 33, 11, '#bfefff');
    label(ctx, 'HP ' + Math.ceil(p.hp), 246, 51, 12, '#ffd0d6');
    label(ctx, 'Lv ' + p.level, 18, 76, 15, '#5ef2ff', 'left', 800);
    label(ctx, '격추 ' + p.kills, 74, 76, 12, '#dfe8ff');

    // 목표 / 보스
    if (G.boss) {
      const bw = Math.min(460, w * 0.5);
      label(ctx, '모체', w / 2, 30, 13, '#ffd43b', 'center', 800);
      bar(ctx, w / 2 - bw / 2, 38, bw, 12, G.boss.hp / G.boss.maxHp, G.boss.hp < G.boss.maxHp * 0.5 ? '#ff2d55' : '#c77dff');
    } else if (G.test) {
      label(ctx, '테스트 모드', w / 2, 32, 15, '#ffd43b', 'center', 800);
    } else {
      const done = G.hivesTotal - G.hivesLeft;
      label(ctx, G.hivesLeft > 0 ? '둥지 파괴  ' + done + ' / ' + G.hivesTotal : '모체 접근 중', w / 2, 32, 15, '#f3c4ff', 'center', 800);
    }
    label(ctx, mmss(G.t), w / 2, 66, 12, '#dfe8ff', 'center');

    // 무기 상태
    const by = h - 62, M = C.missile, max = M.max + p.mods.mslMax;
    label(ctx, C.gun.auto ? '기관포  자동' : '기관포  좌클릭 / J', 18, by - 62, 12, '#fff3b0');
    label(ctx, '폭탄  E / 우클릭', 18, by - 42, 12, '#ffb27a');
    bar(ctx, 132, by - 50, 70, 5, 1 - Math.max(0, p.bombT) / (C.bomb.cd * p.mods.bombCd), '#ffb27a');
    label(ctx, '미사일  Q / 좌클릭', 18, by - 22, 12, '#ffe066');
    for (let i = 0; i < max; i++) {
      ctx.fillStyle = i < p.msl ? '#ffe066' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(132 + i * 9, by - 32, 5, 11);
    }
    label(ctx, '롤  Space', 18, by - 2, 12, '#7dfcff');
    bar(ctx, 132, by - 10, 70, 5, 1 - Math.max(0, p.rollCd) / (C.player.rollCd * p.mods.rollCd), '#7dfcff');
    // 속도계: 전진은 하늘색(순항 속도에서 끝, 부스터는 흰색), 후진은 주황색
    const P = C.player, rev = p.fwd < -1;
    label(ctx, '속도  W ▲ S ▼', 18, by + 18, 12, p.braking ? '#ffb27a' : p.thrusting ? '#9ff0ff' : '#c8dafc');
    bar(ctx, 132, by + 10, 70, 5, rev ? -p.fwd / P.reverseSpeed : Math.min(1, p.fwd / P.speed), rev ? '#ffb27a' : p.boosting ? '#ffffff' : '#9ff0ff');
    const idle = !p.thrusting && !p.braking && p.fwd >= 0 && p.fwd <= P.idleSpeed + 3;
    const st = rev ? '후진 ' + Math.round(-p.fwd) : Math.abs(p.fwd) < 8 ? '정지' : p.braking ? '감속' : idle ? '저속 전진' : String(Math.round(p.fwd));
    label(ctx, st, 210, by + 18, 11, rev || p.braking ? '#ffb27a' : idle ? '#9fb3d9' : '#c8dafc');
    // 좌우 출력: A / D 를 누르고 있으면 차오름, 최대에서 흰색
    label(ctx, '좌우  A ◀ ▶ D', 18, by + 38, 12, p.sideDir ? '#9ff0ff' : '#c8dafc');
    bar(ctx, 132, by + 30, 70, 5, p.sidePow, p.sidePow >= 1 ? '#ffffff' : '#9ff0ff');

    // 화면 밖 목표 표시
    for (const e of G.enemies) {
      if (e.type === 'hive') edgeMarker(ctx, e, '#f06bff', w, h);
      else if (e.type === 'boss') edgeMarker(ctx, e, '#ff2d55', w, h);
    }
    drawMinimap(ctx, w, h);

    if (p.counterT > 0) label(ctx, 'Q — 반격 3연발', w / 2, h / 2 + 90, 22, '#ffe066', 'center', 800);
    if (G.outside) label(ctx, '작전 구역 이탈 — 자동 복귀 중', w / 2, h / 2 - 90, 16, '#ff8787', 'center', 800);
    if (G.msg) {
      ctx.globalAlpha = Math.min(1, G.msg.t * 2);
      label(ctx, G.msg.s, w / 2, h * 0.24, 24, '#fff', 'center', 800);
      ctx.globalAlpha = 1;
    }
  }

  R.draw = function (ctx) {
    const v = G.view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#143a73'; ctx.fillRect(0, 0, v.w, v.h);
    if (!G.player) return;
    drawWorld(ctx);
    drawHud(ctx);
  };
})();
