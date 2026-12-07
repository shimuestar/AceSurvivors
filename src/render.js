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

  // ─── 플레이어 기체 디자인 ───
  // [ ] 키로 바꿈. 그림만 다르고 성능·피격 판정(config 의 hitR)은 모두 같음.
  // 좌표는 기체 기준: x 가 기수 방향, +y 가 오른쪽. JET 배율로 키워서 그림.

  // 공용: 기수 반대쪽으로 나가는 주 엔진 불꽃 (pts 는 노즐 위치)
  function plume(ctx, S, pts, len, w, outer, inner) {
    const { ca, sa } = S, nx = -sa, ny = ca;
    for (const [ex, ey] of pts) {
      const [wx, wy] = S.toW(ex, ey), L = (len + Math.random() * len * 0.25) * JET, W2 = w * JET;
      ctx.fillStyle = outer;
      poly(ctx, [wx + nx * W2, wy + ny * W2, wx - ca * L, wy - sa * L, wx - nx * W2, wy - ny * W2]); ctx.fill();
      ctx.fillStyle = inner;
      poly(ctx, [wx + nx * W2 * 0.5, wy + ny * W2 * 0.5, wx - ca * L * 0.55, wy - sa * L * 0.55, wx - nx * W2 * 0.5, wy - ny * W2 * 0.5]); ctx.fill();
    }
  }
  // 공용: 자세제어 가스. 움직이는 반대쪽을 향한 분사구일수록 진하게
  function puffs(ctx, S, pts, rgb, size) {
    const p = S.p;
    if (!p.moving) return;
    const tx = -p.moveX, ty = -p.moveY, nx = -ty, ny = tx, { ca, sa } = S;
    for (const [px, py] of pts) {
      const ol = Math.hypot(px, py);
      const face = ((ca * px - sa * py) / ol) * tx + ((sa * px + ca * py) / ol) * ty;
      if (face < 0.05) continue;
      const [wx, wy] = S.toW(px, py);
      const len = (p.boosting ? 13 : 9) * size * (0.5 + 0.5 * face) * JET * (0.8 + Math.random() * 0.4);
      for (let k = 0; k < 3; k++) {
        const d = len * (0.3 + k * 0.3), spread = (k - 1) * 0.9 + (Math.random() - 0.5);
        ctx.fillStyle = 'rgba(' + rgb + ',' + (0.55 - k * 0.15) * face + ')';
        circle(ctx, wx + tx * d + nx * spread, wy + ty * d + ny * spread, (1.3 + k * 1.1) * size * JET); ctx.fill();
      }
    }
  }
  // 앞으로 미는 정도 (0~1). 키를 안 누르면 천천히 떠가는 중이라 조금
  const forward = (S) => S.p.moving ? Math.max(0, S.p.moveX * S.ca + S.p.moveY * S.sa) : 0.25;

  // 1. 맨 처음 전투기: 후퇴익 + 꼬리날개
  const JET_BODY = [20, 0, 6, 4, -12, 5, -15, 0, -12, -5, 6, -4];
  const JET_WINGS = [5, 0, -8, -17, -12, -16, -7, 0, -12, 16, -8, 17];
  const JET_TAIL = [-9, 0, -16, -8, -17, -7, -13, 0, -17, 7, -16, 8];
  const SKIN_JET = {
    name: '처음 전투기',
    shadow(ctx) { poly(ctx, JET_WINGS); ctx.fill(); poly(ctx, JET_BODY); ctx.fill(); },
    draw(ctx, S) {
      const { p, col } = S;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(JET, JET);
      const ahead = p.moving ? Math.max(0, p.moveX * S.ca + p.moveY * S.sa) : 0;
      const fl = (p.boosting ? 10 + 14 * ahead : 3 + 9 * ahead) + Math.random() * (p.moving ? 5 : 2);
      ctx.fillStyle = p.boosting ? '#ffe08a' : '#ff9f43';
      poly(ctx, [-14, -3, -14 - fl, 0, -14, 3]); ctx.fill();
      ctx.scale(1, S.roll);
      ctx.fillStyle = col('#4d556e'); poly(ctx, JET_WINGS); ctx.fill();
      ctx.fillStyle = col('#f0580e'); poly(ctx, JET_TAIL); ctx.fill();
      ctx.fillStyle = col('#7d86a3'); poly(ctx, JET_BODY); ctx.fill();
      ctx.fillStyle = '#39c6e0'; ctx.beginPath(); ctx.ellipse(7, 0, 5, 2.2, 0, 0, TAU); ctx.fill();
      ctx.restore();
      if (p.moving) {
        // 이동 분사: 누른 방향의 반대쪽에서 나옴
        const ux = -p.moveX, uy = -p.moveY, nx = -uy, ny = ux, sl = (p.boosting ? 18 : 11) + Math.random() * 6;
        ctx.fillStyle = p.boosting ? '#ffffff' : '#9ff0ff';
        poly(ctx, [p.x + ux * 12 + nx * 3, p.y + uy * 12 + ny * 3, p.x + ux * (12 + sl), p.y + uy * (12 + sl), p.x + ux * 12 - nx * 3, p.y + uy * 12 - ny * 3]);
        ctx.fill();
      }
    }
  };

  // 2. 건쉽: 날개 없는 몸통 + 귀퉁이 추진 포드 4개
  const GUN_HULL = [15, 0, 10, -6, -3, -8, -10, -5, -10, 5, -3, 8, 10, 6];
  const GUN_PODS = [[6, -12], [6, 12], [-8, -11], [-8, 11]];
  const GUN_POD_R = 3.4;
  const SKIN_GUNSHIP = {
    name: '건쉽',
    shadow(ctx) { poly(ctx, GUN_HULL); ctx.fill(); for (const [px, py] of GUN_PODS) { circle(ctx, px, py, GUN_POD_R + 0.6); ctx.fill(); } },
    draw(ctx, S) {
      const { p, ca, sa, col } = S;
      // 네 포드가 모두 움직이는 반대쪽으로 분사. 그쪽을 향한 포드일수록 길게
      const tx = p.moving ? -p.moveX : -ca, ty = p.moving ? -p.moveY : -sa;
      const base = p.moving ? (p.boosting ? 19 : 13) : 3.5;
      for (const [px, py] of GUN_PODS) {
        const [wx, wy] = S.toW(px, py);
        const ol = Math.hypot(px, py), face = Math.max(0, ((ca * px - sa * py) / ol) * tx + ((sa * px + ca * py) / ol) * ty);
        const len = (base * (0.45 + 0.55 * face) + Math.random() * (p.moving ? 5 : 1.5)) * JET * 0.75;
        const r0 = GUN_POD_R * JET * 0.8, nx = -ty, ny = tx, w = 2.4 * JET;
        ctx.fillStyle = p.boosting ? 'rgba(255,224,138,0.9)' : 'rgba(110,220,255,0.85)';
        poly(ctx, [wx + tx * r0 + nx * w, wy + ty * r0 + ny * w, wx + tx * (r0 + len), wy + ty * (r0 + len), wx + tx * r0 - nx * w, wy + ty * r0 - ny * w]); ctx.fill();
        ctx.fillStyle = p.boosting ? '#ffffff' : '#e6fbff';
        poly(ctx, [wx + tx * r0 + nx * w * 0.45, wy + ty * r0 + ny * w * 0.45, wx + tx * (r0 + len * 0.55), wy + ty * (r0 + len * 0.55), wx + tx * r0 - nx * w * 0.45, wy + ty * r0 - ny * w * 0.45]); ctx.fill();
      }
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(JET, JET * S.roll);
      ctx.strokeStyle = col('#343b52'); ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(4, -6); ctx.lineTo(6, -12); ctx.moveTo(4, 6); ctx.lineTo(6, 12);
      ctx.moveTo(-6, -6); ctx.lineTo(-8, -11); ctx.moveTo(-6, 6); ctx.lineTo(-8, 11); ctx.stroke();
      ctx.strokeStyle = col('#2b3150'); ctx.lineWidth = 2.2; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(8, -3); ctx.lineTo(21, -3); ctx.moveTo(8, 3); ctx.lineTo(21, 3); ctx.stroke();
      ctx.fillStyle = '#fff3b0'; ctx.fillRect(20, -4, 1.6, 2); ctx.fillRect(20, 2, 1.6, 2);
      ctx.fillStyle = col('#7d86a3'); poly(ctx, GUN_HULL); ctx.fill();
      ctx.fillStyle = col('#5c6480'); poly(ctx, [-3, -8, -10, -5, -10, 5, -3, 8, 1, 0]); ctx.fill();
      ctx.fillStyle = col('#f0580e'); poly(ctx, [-10, -3.5, -5, 0, -10, 3.5]); ctx.fill();
      for (const [px, py] of GUN_PODS) {
        ctx.fillStyle = col('#f0580e'); circle(ctx, px, py, GUN_POD_R); ctx.fill();
        ctx.fillStyle = col('#2b3150'); circle(ctx, px, py, GUN_POD_R * 0.55); ctx.fill();
      }
      ctx.fillStyle = '#39c6e0'; ctx.beginPath(); ctx.ellipse(3, 0, 4.4, 3.2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(4.4, -1, 1.6, 0.9, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  };

  // 3. NASA 실사풍: 납작한 쐐기형 우주정. 무광 흰 패널 + 앞쪽 검은 내열판 + 검은 창문 띠.
  // 귀퉁이 자세제어(RCS) 분사구가 흰 가스를 뿜고, 뒤쪽 주 엔진 2기는 앞으로 밀 때와 부스터 때만 켜짐
  const NASA_HULL = [15, -3.5, 15, 3.5, 7, 10, -7, 12.5, -12, 9.5, -12, -9.5, -7, -12.5, 7, -10];
  const NASA_RCS = [[9, -8.5], [9, 8.5], [-9, -11.5], [-9, 11.5]];
  const NASA_ENG = [[-12, -5], [-12, 5]];
  const SKIN_NASA = {
    name: 'NASA 실사풍',
    shadow(ctx) { poly(ctx, NASA_HULL); ctx.fill(); },
    draw(ctx, S) {
      const { p, col, hit } = S;
      const f = forward(S), eng = p.boosting ? 0.7 + 0.6 * f : f;
      if (eng > 0.05) plume(ctx, S, NASA_ENG, eng * 16, 2.6, p.boosting ? 'rgba(150,200,255,0.55)' : 'rgba(120,190,255,0.45)', 'rgba(235,248,255,0.95)');
      puffs(ctx, S, NASA_RCS, '240,244,250', 1);
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(JET, JET * S.roll);
      // 쌍포: 앞쪽 내열판 밑에서 조금만 튀어나옴
      ctx.strokeStyle = col('#2a2d33'); ctx.lineWidth = 1.8; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(11, -6); ctx.lineTo(15, -6); ctx.moveTo(11, 6); ctx.lineTo(15, 6); ctx.stroke();
      ctx.fillStyle = '#fff3b0'; ctx.fillRect(14.4, -6.9, 1.3, 1.8); ctx.fillRect(14.4, 5.1, 1.3, 1.8);
      for (const [ex, ey] of NASA_ENG) { ctx.fillStyle = col('#24272d'); ctx.fillRect(ex - 2, ey - 2.6, 3, 5.2); }
      ctx.fillStyle = col('#d8dbd5'); poly(ctx, NASA_HULL); ctx.fill();
      ctx.fillStyle = col('#aeb2ab'); poly(ctx, [-2, -11.2, -7, -12.5, -12, -9.5, -12, 9.5, -7, 12.5, -2, 11.2]); ctx.fill();
      ctx.fillStyle = col('#1d1f24'); poly(ctx, [15, -3.5, 15, 3.5, 7, 10, 5, 8, 11.5, 2.6, 11.5, -2.6, 5, -8, 7, -10]); ctx.fill();
      if (!hit) {
        ctx.strokeStyle = 'rgba(40,44,52,0.45)'; ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(5, -8); ctx.lineTo(-2, -11.2); ctx.moveTo(5, 8); ctx.lineTo(-2, 11.2);
        ctx.moveTo(-2, -11.2); ctx.lineTo(-2, 11.2); ctx.moveTo(-7, -12.5); ctx.lineTo(-7, 12.5);
        ctx.moveTo(4, -4.5); ctx.lineTo(-12, -4.5); ctx.moveTo(4, 4.5); ctx.lineTo(-12, 4.5);
        ctx.stroke();
      }
      ctx.fillStyle = col('#c4c8c1'); poly(ctx, [6, -2.4, 6, 2.4, -11, 3, -11, -3]); ctx.fill();
      ctx.fillStyle = col('#0e1014');
      ctx.fillRect(7.2, -3.2, 2.2, 1.9); ctx.fillRect(7.2, -0.95, 2.2, 1.9); ctx.fillRect(7.2, 1.3, 2.2, 1.9);
      if (!hit) { ctx.fillStyle = 'rgba(160,200,230,0.5)'; ctx.fillRect(8.6, -3, 0.6, 1.5); ctx.fillRect(8.6, -0.75, 0.6, 1.5); ctx.fillRect(8.6, 1.5, 0.6, 1.5); }
      for (const [px, py] of NASA_RCS) { ctx.fillStyle = col('#3a3e46'); ctx.fillRect(px - 1.6, py - 1.6, 3.2, 3.2); }
      ctx.fillStyle = col('#e8742a');
      ctx.fillRect(-11.6, -9, 1.6, 2.4); ctx.fillRect(-11.6, 6.6, 1.6, 2.4);
      ctx.restore();
    }
  };

  // 4. 스타파이터풍: 긴 기수 + 후퇴익 + 날개에 붙은 엔진 2기 + 날개 끝 레이저포.
  // 색 바랜 금속 몸체에 빨간 띠, 엔진은 붉은빛
  const SF_FUSE = [21, 0, 15, -2.2, 3, -3.2, -10, -3.4, -14, -2, -14, 2, -10, 3.4, 3, 3.2, 15, 2.2];
  const SF_WING_L = [3, -3, -4, -16.5, -10, -17.5, -12, -3];
  const SF_WING_R = [3, 3, -4, 16.5, -10, 17.5, -12, 3];
  const SF_ENG = [[-15, -8], [-15, 8]];
  const SF_RCS = [[12, -2.5], [12, 2.5], [-9, -16], [-9, 16]];
  const SKIN_STAR = {
    name: '스타파이터풍',
    shadow(ctx) {
      poly(ctx, SF_WING_L); ctx.fill(); poly(ctx, SF_WING_R); ctx.fill(); poly(ctx, SF_FUSE); ctx.fill();
      ctx.fillRect(-15, -10.2, 16, 4.4); ctx.fillRect(-15, 5.8, 16, 4.4);
    },
    draw(ctx, S) {
      const { p, col, hit } = S;
      const f = forward(S), eng = p.boosting ? 0.7 + 0.6 * f : f;
      if (eng > 0.05) plume(ctx, S, SF_ENG, eng * 15, 2.4, 'rgba(255,96,80,0.55)', 'rgba(255,226,214,0.95)');
      puffs(ctx, S, SF_RCS, '210,230,255', 0.8);
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(JET, JET * S.roll);
      // 날개 끝 레이저포
      ctx.lineCap = 'butt';
      ctx.strokeStyle = col('#3b3936'); ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-9, -17); ctx.lineTo(-2, -17); ctx.moveTo(-9, 17); ctx.lineTo(-2, 17); ctx.stroke();
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-2, -17); ctx.lineTo(4, -17); ctx.moveTo(-2, 17); ctx.lineTo(4, 17); ctx.stroke();
      ctx.fillStyle = '#ff6a5a'; ctx.fillRect(3.6, -17.6, 1.2, 1.2); ctx.fillRect(3.6, 16.4, 1.2, 1.2);
      // 날개
      ctx.fillStyle = col('#bdb7a9'); poly(ctx, SF_WING_L); ctx.fill(); poly(ctx, SF_WING_R); ctx.fill();
      ctx.fillStyle = col('#a39d90');
      poly(ctx, [-6, -3, -9.6, -14.5, -11, -14.8, -12, -3]); ctx.fill();
      poly(ctx, [-6, 3, -9.6, 14.5, -11, 14.8, -12, 3]); ctx.fill();
      // 빨간 띠
      ctx.fillStyle = col('#b8342c');
      poly(ctx, [-1.2, -10, -2.6, -13, -5.6, -13.4, -4.4, -10.3]); ctx.fill();
      poly(ctx, [-1.2, 10, -2.6, 13, -5.6, 13.4, -4.4, 10.3]); ctx.fill();
      // 엔진 나셀
      for (const [, ey] of SF_ENG) {
        ctx.fillStyle = col('#8d887e'); ctx.fillRect(-15, ey - 2.2, 16, 4.4);
        ctx.fillStyle = col('#6f6b63'); ctx.fillRect(-15, ey + 0.6, 16, 1.6);
        ctx.fillStyle = col('#2a2826'); ctx.fillRect(0, ey - 2.2, 1.4, 4.4);
        ctx.fillStyle = hit ? '#fff' : (eng > 0.05 ? '#ffb3a6' : '#7a2c26'); ctx.fillRect(-15.6, ey - 1.6, 1.2, 3.2);
      }
      // 몸통
      ctx.fillStyle = col('#d3cdbf'); poly(ctx, SF_FUSE); ctx.fill();
      ctx.fillStyle = col('#b8342c'); poly(ctx, [15, -2.2, 17.5, -1.6, 17.5, 1.6, 15, 2.2]); ctx.fill();
      ctx.fillStyle = col('#9e988b'); poly(ctx, [-4, -3.3, -10, -3.4, -14, -2, -14, 2, -10, 3.4, -4, 3.3]); ctx.fill();
      if (!hit) {
        // 낡은 흔적과 패널 선
        ctx.fillStyle = 'rgba(70,58,46,0.28)';
        ctx.fillRect(-7, -12, 2.4, 1.4); ctx.fillRect(-8.5, 8, 2, 1.2); ctx.fillRect(7, -1.6, 2.6, 1); ctx.fillRect(-11, 13, 1.6, 1.4);
        ctx.strokeStyle = 'rgba(50,46,40,0.4)'; ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(10, -2.6); ctx.lineTo(10, 2.6); ctx.moveTo(-4, -3.3); ctx.lineTo(-4, 3.3); ctx.stroke();
      }
      // 조종석
      ctx.fillStyle = col('#1c2a35'); ctx.beginPath(); ctx.ellipse(4, 0, 4.4, 2.3, 0, 0, TAU); ctx.fill();
      if (!hit) {
        ctx.strokeStyle = 'rgba(200,196,184,0.7)'; ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(5.5, -2.1); ctx.lineTo(5.5, 2.1); ctx.moveTo(2.6, -2.1); ctx.lineTo(2.6, 2.1); ctx.stroke();
        ctx.fillStyle = 'rgba(170,215,240,0.6)'; ctx.beginPath(); ctx.ellipse(6.6, -0.8, 1.1, 0.6, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  };

  // 5. 소형 요격기 (오리지널): 화살촉 모양 + 뒤쪽 큰 엔진 하나. 짙은 흑연색에 노란 표시, 청록 조종석
  const IC_BODY = [18, 0, 5, -4.5, -5, -12.5, -9, -12, -6.5, -4.2, -11, -3.4, -11, 3.4, -6.5, 4.2, -9, 12, -5, 12.5, 5, 4.5];
  const IC_ENG = [[-13, 0]];
  const IC_RCS = [[12, -2], [12, 2], [-7, -12.5], [-7, 12.5]];
  const SKIN_INTERCEPTOR = {
    name: '소형 요격기',
    shadow(ctx) { poly(ctx, IC_BODY); ctx.fill(); circle(ctx, -11, 0, 3.6); ctx.fill(); },
    draw(ctx, S) {
      const { p, col, hit } = S;
      const f = forward(S), eng = p.boosting ? 0.75 + 0.6 * f : f;
      if (eng > 0.05) plume(ctx, S, IC_ENG, eng * 19, 3.4, 'rgba(90,230,220,0.5)', 'rgba(230,255,252,0.95)');
      puffs(ctx, S, IC_RCS, '200,250,245', 0.75);
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(JET, JET * S.roll);
      // 기수 밑 단포
      ctx.strokeStyle = col('#22262e'); ctx.lineWidth = 1.6; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(20.5, 0); ctx.stroke();
      ctx.fillStyle = '#fff3b0'; ctx.fillRect(20, -0.8, 1.2, 1.6);
      // 엔진 하우징
      ctx.fillStyle = col('#2a2f3a'); circle(ctx, -11, 0, 3.6); ctx.fill();
      ctx.fillStyle = hit ? '#fff' : (eng > 0.05 ? '#bffcf6' : '#1f6b68'); circle(ctx, -11.6, 0, 2.2); ctx.fill();
      // 몸체
      ctx.fillStyle = col('#3d4452'); poly(ctx, IC_BODY); ctx.fill();
      ctx.fillStyle = col('#59617a'); poly(ctx, [18, 0, 5, -4.5, -6.5, -4.2, -6.5, 4.2, 5, 4.5]); ctx.fill();
      ctx.fillStyle = col('#4a5264'); poly(ctx, [5, -4.5, -5, -12.5, -6.5, -4.2]); ctx.fill(); poly(ctx, [5, 4.5, -5, 12.5, -6.5, 4.2]); ctx.fill();
      // 노란 표시 (날개 끝 갈매기 무늬)
      ctx.fillStyle = col('#f2c230');
      poly(ctx, [-3.2, -9.2, -4.6, -12.1, -5.8, -11.8, -4.4, -8.9]); ctx.fill();
      poly(ctx, [-3.2, 9.2, -4.6, 12.1, -5.8, 11.8, -4.4, 8.9]); ctx.fill();
      ctx.fillRect(-10.4, -0.5, 3, 1);
      if (!hit) {
        ctx.strokeStyle = 'rgba(20,24,30,0.55)'; ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(5, -4.5); ctx.lineTo(-6.5, -4.2); ctx.moveTo(5, 4.5); ctx.lineTo(-6.5, 4.2); ctx.stroke();
      }
      // 조종석
      ctx.fillStyle = col('#1aa6a0'); ctx.beginPath(); ctx.ellipse(5.5, 0, 5.2, 2.2, 0, 0, TAU); ctx.fill();
      if (!hit) { ctx.fillStyle = 'rgba(220,255,250,0.7)'; ctx.beginPath(); ctx.ellipse(7.6, -0.8, 1.8, 0.6, 0, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
  };

  const SKINS = [SKIN_JET, SKIN_GUNSHIP, SKIN_NASA, SKIN_STAR, SKIN_INTERCEPTOR];
  let skinIx = 2, skinMsgAt = -1e9;
  try { const s = parseInt(localStorage.getItem('ace.skin'), 10); if (s >= 0 && s < SKINS.length) skinIx = s; } catch (e) { /* 저장 안 되는 환경 */ }
  R.skinCount = SKINS.length;
  R.skinIndex = () => skinIx;
  R.skinName = () => SKINS[skinIx].name;
  R.cycleSkin = function (d) {
    skinIx = (skinIx + d + SKINS.length) % SKINS.length;
    skinMsgAt = performance.now();
    try { localStorage.setItem('ace.skin', String(skinIx)); } catch (e) { /* 저장 안 되는 환경 */ }
  };

  let view = null;
  const inView = (x, y, m) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;

  function drawPlayer(ctx) {
    const p = G.player, P = C.player;
    const roll = p.rollT > 0 ? Math.cos((1 - p.rollT / P.rollTime) * TAU) : 1;

    const ca = Math.cos(p.a), sa = Math.sin(p.a);

    const skin = SKINS[skinIx], hit = p.flash > 0;
    const S = {
      p, ca, sa, roll, hit,
      col: (c) => hit ? '#fff' : c,
      toW: (px, py) => [p.x + (ca * px - sa * py * roll) * JET, p.y + (sa * px + ca * py * roll) * JET]
    };

    // 그림자
    ctx.save();
    ctx.translate(p.x + SH.x, p.y + SH.y); ctx.rotate(p.a); ctx.scale(JET * 0.9, JET * 0.9 * roll);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    skin.shadow(ctx);
    ctx.restore();

    skin.draw(ctx, S);

    // [ ] 로 기체를 바꾼 직후 잠깐 이름 표시
    const since = performance.now() - skinMsgAt;
    if (since < 1600) {
      ctx.globalAlpha = Math.min(1, (1600 - since) / 400);
      ctx.font = '700 15px ' + FONT; ctx.textAlign = 'center';
      const txt = '[ ' + skin.name + ' ' + (skinIx + 1) + '/' + SKINS.length + ' ]';
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(txt, p.x + 1, p.y - 45);
      ctx.fillStyle = '#ffe066'; ctx.fillText(txt, p.x, p.y - 46);
      ctx.globalAlpha = 1;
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
      } else if (G.drawSkillFx && G.drawSkillFx(ctx, f)) {
        // EMP·차지 레이저·스침 (skills.js)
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
    const bt = G.bombTarget(), ready = p.bombT <= 0, hasBomb = G.equipped('bomb');
    if (bt.lock && hasBomb) {
      // 폭탄 조준 보조가 잡은 지상 대상
      const r = bt.lock.r + 10;
      ctx.strokeStyle = ready ? '#ffb27a' : 'rgba(255,178,122,0.4)'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        ctx.beginPath(); ctx.arc(bt.x, bt.y, r, a - 0.4, a + 0.4); ctx.stroke();
      }
    }
    if (hasBomb) {
      ctx.strokeStyle = ready ? 'rgba(255,170,90,0.9)' : 'rgba(255,170,90,0.3)'; ctx.lineWidth = 2;
      circle(ctx, bt.x, bt.y, 9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bt.x - 15, bt.y); ctx.lineTo(bt.x - 5, bt.y); ctx.moveTo(bt.x + 5, bt.y); ctx.lineTo(bt.x + 15, bt.y);
      ctx.moveTo(bt.x, bt.y - 15); ctx.lineTo(bt.x, bt.y - 5); ctx.moveTo(bt.x, bt.y + 5); ctx.lineTo(bt.x, bt.y + 15); ctx.stroke();
    }

    for (const g of G.gems) {
      if (!inView(g.x, g.y, 10)) continue;
      ctx.fillStyle = '#0b3b4a'; poly(ctx, [g.x, g.y - 6, g.x + 5, g.y, g.x, g.y + 6, g.x - 5, g.y]); ctx.fill();
      ctx.fillStyle = '#5ef2ff'; poly(ctx, [g.x, g.y - 4, g.x + 3.5, g.y, g.x, g.y + 4, g.x - 3.5, g.y]); ctx.fill();
    }

    for (const e of G.enemies) if (!e.ground && inView(e.x, e.y, 120)) drawAirShadow(ctx, e);
    for (const e of G.enemies) if (!e.ground && inView(e.x, e.y, 120)) drawAir(ctx, e);

    // 패드 '커서 이동' 조준 방식의 커서 (작은 십자)
    const pc = G.padCursor && G.padCursor();
    if (pc && G.state === 'playing') {
      ctx.strokeStyle = 'rgba(200,235,255,0.6)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(pc.x - 8, pc.y); ctx.lineTo(pc.x - 3, pc.y); ctx.moveTo(pc.x + 3, pc.y); ctx.lineTo(pc.x + 8, pc.y);
      ctx.moveTo(pc.x, pc.y - 8); ctx.lineTo(pc.x, pc.y - 3); ctx.moveTo(pc.x, pc.y + 3); ctx.lineTo(pc.x, pc.y + 8); ctx.stroke();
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

    if (G.drawSkillsWorld) G.drawSkillsWorld(ctx);
    if (G.drawAIWorld) G.drawAIWorld(ctx);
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

    // 무기 상태: 아래에서부터 부스터 · 이동 · 롤 · 장착 스킬 4칸 · 기관포 (패드면 맨 위에 조준 방식)
    const pad = G.device === 'pad', keys = G.SLOT_KEYS[pad ? 'pad' : 'kbm'];
    const rows = 8 + (pad ? 1 : 0);
    let y = h - 22 - (rows - 1) * 20;
    const row = (text, col) => { label(ctx, text, 18, y, 12, col); const yy = y; y += 20; return yy; };
    if (pad) row('조준 방식  Y: ' + G.padAimName(), '#c8dafc');
    let yy = row(C.gun.auto ? '기관포  자동' : '기관포  좌클릭 / J', '#fff3b0');
    label(ctx, (pad ? '↑' : 'G') + (G.opt.gunAssist ? ' 자동 조준' : ' 조준 보조 끔'), 210, yy, 11, G.opt.gunAssist ? '#fff3b0' : '#8a9cc0');
    for (let i = 0; i < 4; i++) {
      const id = G.loadout[i], S = G.SKILLS[id], st = G.skillStatus(id);
      yy = row(keys[i] + '  ' + S.short, S.color);
      if (st.pips !== undefined) {
        for (let k = 0; k < st.max; k++) {
          ctx.fillStyle = k < st.pips ? S.color : 'rgba(255,255,255,0.22)';
          ctx.fillRect(132 + k * 9, yy - 10, 5, 11);
        }
      } else if (st.bar !== undefined) {
        const col = st.charging ? (st.ready ? '#ffffff' : '#ffd6f2') : st.ready ? (Math.sin(G.t * 8) > 0 ? '#ffffff' : S.color) : S.color;
        bar(ctx, 132, yy - 8, 70, 5, st.bar, col);
      }
      if (st.note) label(ctx, st.note, 210, yy, 11, st.ready ? S.color : '#8a9cc0');
    }
    yy = row(pad ? '롤  R3' : '롤  Space', '#7dfcff');
    bar(ctx, 132, yy - 8, 70, 5, 1 - Math.max(0, p.rollCd) / (C.player.rollCd * p.mods.rollCd), '#7dfcff');
    // 속도계: 최고 속도에서 막대 끝, 부스터 중에는 흰색
    const P = C.player, drift = !p.moving && p.spd <= P.idleSpeed + 3;
    yy = row(pad ? '이동  왼쪽 스틱' : '이동  WASD', p.moving ? '#9ff0ff' : '#c8dafc');
    bar(ctx, 132, yy - 8, 70, 5, Math.min(1, p.spd / P.speed), p.boosting ? '#ffffff' : '#9ff0ff');
    label(ctx, p.spd < 8 ? '정지' : drift ? '떠감' : String(Math.round(p.spd)), 210, yy, 11, drift ? '#9fb3d9' : '#c8dafc');
    // 부스터 연료: 과열(다 씀)이면 빨간색, 다시 쓸 수 있을 만큼 찰 때까지 깜빡임
    const bk = p.boost / P.boostMax, bcol = p.boostOut ? (Math.sin(G.t * 14) > 0 ? '#ff5d73' : '#7a2f3a') : p.boosting ? '#ffffff' : '#ffd88a';
    yy = row(pad ? '부스터  L3' : '부스터  Shift', p.boostOut ? '#ff8a99' : '#ffd88a');
    bar(ctx, 132, yy - 8, 70, 5, bk, bcol);
    if (p.boostOut) label(ctx, '과열', 210, yy, 11, '#ff8a99');

    // 화면 밖 목표 표시
    for (const e of G.enemies) {
      if (e.type === 'hive') edgeMarker(ctx, e, '#f06bff', w, h);
      else if (e.type === 'boss') edgeMarker(ctx, e, '#ff2d55', w, h);
    }
    drawMinimap(ctx, w, h);
    if (G.drawSkillBar) G.drawSkillBar(ctx, w, h, FONT);
    if (G.drawAI) G.drawAI(ctx, w, h, FONT);

    if (p.counterT > 0) {
      const ms = G.loadout.indexOf('missile'), ck = ms >= 0 ? G.SLOT_KEYS[G.device === 'pad' ? 'pad' : 'kbm'][ms] : '스킬 버튼';
      label(ctx, ck + ' — 반격 3연발', w / 2, h / 2 + 90, 22, '#ffe066', 'center', 800);
    }
    if (G.outside) label(ctx, '작전 구역 이탈 — 자동 복귀 중', w / 2, h / 2 - 90, 16, '#ff8787', 'center', 800);
    if (G.msg) {
      ctx.globalAlpha = Math.min(1, G.msg.t * 2);
      label(ctx, G.msg.s, w / 2, h * 0.24, 24, '#fff', 'center', 800);
      ctx.globalAlpha = 1;
    }
  }


  // ================================================================ 픽셀 화면 (2D 픽셀 객체 + 3D 배경)
  // 화면을 저해상도(한 점 = 월드 2픽셀)로 그린 뒤 확대. 배경(바다·섬·구름·지상 객체·그림자)은 bg3d.js 의 WebGL 로,
  // 공중 객체·탄·효과는 2D 픽셀로. HUD 는 원래 해상도 그대로. V 키로 예전 화면과 바꿔 볼 수 있음
  const L = C.look;
  let pixelOn = L.pixel;
  try { const sv = localStorage.getItem('ace.pixel'); if (sv !== null) pixelOn = sv === '1'; } catch (e) { /* 저장 안 되는 환경 */ }
  R.togglePixel = () => { pixelOn = !pixelOn; try { localStorage.setItem('ace.pixel', pixelOn ? '1' : '0'); } catch (e) { /* 무시 */ } };
  R.pixelOn = () => pixelOn && !!window.PX && window.B3 && window.B3.ok;
  const PXM = window.PX, SPR = PXM ? PXM.SPR : null;
  const mkc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let lc = null, lg = null, lic = null, lig = null;
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
  const bay = (x, y) => BAY[(y & 3) * 4 + (x & 3)];
  const FIRE = ['#fffdf0', '#fff2b8', '#ffd870', '#ffaa3c', '#ff7424', '#e2461c', '#a8261a', '#5c1a16'];
  const hash3 = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function pxl(g, x, y, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), 1, 1); }
  function lineP(g, x0, y0, x1, y1, c, w) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; g.fillStyle = c; const o = Math.floor((w || 1) / 2);
    for (let n = 0; n < 2000; n++) { g.fillRect(x0 - o, y0 - o, w || 1, w || 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  function ditherDisc(g, cx, cy, r, c, a) { cx = Math.round(cx); cy = Math.round(cy); const R2 = Math.ceil(r); g.fillStyle = c; for (let y = -R2; y <= R2; y++) for (let x = -R2; x <= R2; x++) { if (x * x + y * y > r * r) continue; if (bay(cx + x, cy + y) > a) continue; g.fillRect(cx + x, cy + y, 1, 1); } }
  function ringP(g, cx, cy, r, c) { cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r); if (r < 1) return; g.fillStyle = c; let x = r, y = 0, e = 1 - r; while (x >= y) { for (const [a, b] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) g.fillRect(cx + a, cy + b, 1, 1); y++; if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; } } }
  const rgbaCache = {}; const rgbaA = (c) => { if (!rgbaCache[c]) { const n = parseInt(c.slice(1), 16); rgbaCache[c] = 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',A)'; } return rgbaCache[c]; };
  function glowL(x, y, r, c, a) { if (!L.light || a <= 0 || r <= 0) return; const g = lig.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgbaA(c).replace('A', Math.min(1, a))); g.addColorStop(1, rgbaA(c).replace('A', 0)); lig.fillStyle = g; lig.fillRect(x - r, y - r, r * 2, r * 2); }
  const altRatio = () => 41.77 / (41.77 + L.altitude);   // 시안의 '비행 고도'와 같은 원근 (땅이 기체보다 작게 보이는 비율)

  function drawPixel(ctx) {
    const v = G.view, z = v.zoom, s = L.px, p = G.player, cx = G.cam.x, cy = G.cam.y;
    const LW = Math.max(16, Math.round(v.w / z / s)), LH = Math.max(16, Math.round(v.h / z / s));
    if (!lc || lc.width !== LW || lc.height !== LH) { lc = mkc(LW, LH); lg = lc.getContext('2d'); lic = mkc(LW, LH); lig = lic.getContext('2d'); }
    const cam = window.B3.camera({ LH, s, ratio: altRatio(), cx, cy }), A = cam.A;
    const shx = Math.round((Math.random() - 0.5) * G.shake / s), shy = Math.round((Math.random() - 0.5) * G.shake / s);
    const LX = (x) => (x - cx) / s + LW / 2 + shx, LY = (y) => (y - cy) / s + LH / 2 + shy;
    const gp = (x, y, h) => window.B3.proj(cam, cx, cy, x, y, h);   // 높이 h 의 점이 보이는 자리 (기체 높이 평면 좌표)
    const vx0 = cx - LW * s / 2, vx1 = cx + LW * s / 2, vy0 = cy - LH * s / 2, vy1 = cy + LH * s / 2;
    const vis = (x, y, m) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;
    const gvis = (x, y, m) => { const q = gp(x, y, 0); return vis(q.x, q.y, m); };
    view = { x0: vx0, x1: vx1, y0: vy0, y1: vy1 };
    lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, LW, LH); lg.imageSmoothingEnabled = false;
    lig.globalCompositeOperation = 'source-over'; lig.clearRect(0, 0, LW, LH); lig.globalCompositeOperation = 'lighter';
    const world = () => lg.setTransform(1 / s, 0, 0, 1 / s, LW / 2 - cx / s + shx, LH / 2 - cy / s + shy);
    const ident = () => lg.setTransform(1, 0, 0, 1, 0, 0);
    const spr = (set, x, y, a, flash, k) => { const f = set.at(a), sz = f.size * (k || 1); lg.drawImage(flash ? f.flash : f.cv, Math.round(LX(x) - sz / 2), Math.round(LY(y) - sz / 2), Math.round(sz), Math.round(sz)); return f; };

    // ---- 3D 배경 입력
    const ground = [], shadows = [];
    for (const e of G.enemies) {
      if (!e.ground || e.dead || !gvis(e.x, e.y, 120)) continue;
      const set = e.type === 'hive' ? SPR.hive : e.type === 'sam' ? SPR.sam : SPR.turret;
      ground.push([set, e.type === 'hive' ? 0 : e.type === 'turret' ? e.a : Math.atan2(p.y - e.y, p.x - e.x), e.x, e.y, e.flash > 0]);
    }
    if (G.state !== 'dead') shadows.push([SPR.ship, p.a, p.x, p.y, A]);
    for (const e of G.enemies) if (!e.ground && !e.dead && vis(e.x, e.y, 200)) shadows.push([SPR[e.type] || SPR.swarm, e.type === 'boss' ? G.t * 0.4 : e.a, e.x, e.y, A]);
    for (const m of G.missiles) if (vis(m.x, m.y, 100)) shadows.push([SPR.missile, m.a, m.x, m.y, A]);
    const bombH = (b) => { const k = U.clamp(b.t / b.T, 0, 1); return [U.lerp(b.x, b.tx, k), U.lerp(b.y, b.ty, k), A * (1 - k * k)]; };
    for (const b of G.bombs) if (b.t >= 0) { const [bx, by, bh] = bombH(b); shadows.push([SPR.bomb, Math.atan2(b.ty - b.y, b.tx - b.x), bx, by, bh]); }
    const bg = window.B3.render({ LW, LH, cam, t: G.t, bg: L.bg, opt: { cloud: L.cloud, cshadow: L.cloudShadow, oshadow: L.objShadow }, shadowK: L.shadow,
      creeps: G.creeps.filter((c) => c.k > 0).map((c) => [c.x, c.y, c.r, c.k]), ground, shadows });

    // ---- 지상 객체 위의 표시 (체력·빛) : 땅에 보이는 자리에
    for (const e of G.enemies) {
      if (!e.ground || e.dead || !gvis(e.x, e.y, 80)) continue;
      const q = gp(e.x, e.y, 0);
      if (e.type === 'hive') for (const [lx, ly, c] of SPR.hive.frames[0].lights) glowL(LX(q.x) + lx, LY(q.y) + ly, 7, c, 0.2 + 0.12 * Math.sin(G.t * 3 + lx));
      else glowL(LX(q.x), LY(q.y), 7, '#ff4a3a', 0.3 + 0.2 * Math.sin(G.t * 5 + e.x));
      if (e.hp < e.maxHp) { const w = e.type === 'hive' ? 30 : 14, x = Math.round(LX(q.x) - w / 2), y = Math.round(LY(q.y) - (e.type === 'hive' ? 30 : 13)); lg.fillStyle = '#16020c'; lg.fillRect(x - 1, y - 1, w + 2, 4); lg.fillStyle = '#ff5d73'; lg.fillRect(x, y, Math.round(w * Math.max(0, e.hp / e.maxHp)), 2); }
    }
    // 폭탄 조준점 (땅 위)
    const bt = G.bombTarget(), ready = p.bombT <= 0, hasBomb = G.equipped('bomb');
    if (hasBomb && G.state !== 'dead') {
      const q = gp(bt.x, bt.y, 0), x = Math.round(LX(q.x)), y = Math.round(LY(q.y)), c = ready ? '#ffb27a' : '#7a5040';
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pxl(lg, x + dx * 5, y + dy * 5, c); pxl(lg, x + dx * 4, y + dy * 5, c); pxl(lg, x + dx * 5, y + dy * 4, c); }
      pxl(lg, x, y, c);
      if (bt.lock) { const lq = gp(bt.lock.x, bt.lock.y, 0); ringP(lg, LX(lq.x), LY(lq.y), bt.lock.r / s * cam.ratio + 4, ready ? '#ffb27a' : '#7a5040'); }
    }
    // 경험치
    for (const gm of G.gems) {
      if (!vis(gm.x, gm.y, 10)) continue;
      const x = LX(gm.x), y = LY(gm.y), k = Math.floor(G.t * 8 + gm.x) % 4;
      pxl(lg, x, y - 1, '#d8ffff'); pxl(lg, x - 1, y, '#5ae0ff'); pxl(lg, x + 1, y, '#5ae0ff'); pxl(lg, x, y + 1, '#2a9ac8'); pxl(lg, x, y, k ? '#9ff4ff' : '#ffffff');
      glowL(x, y, 5, '#5ae0ff', 0.35);
    }
    // 떨어지는 폭탄: 땅에 가까울수록 작게 + 떨어질 자리 표시
    for (const b of G.bombs) {
      if (b.t < 0) continue;
      const [bx, by, bh] = bombH(b), q = gp(bx, by, bh), e = bh / A, set = SPR.bombs[Math.min(6, Math.round((1 - e) * 6))];
      const tq = gp(b.tx, b.ty, 0), on = Math.floor(G.t * 10) % 2;
      ringP(lg, LX(tq.x), LY(tq.y), b.r / s * cam.ratio * (1.2 - 0.2 * (1 - e)), on ? '#ffd870' : '#ff7424');
      const f = set.at(Math.atan2(b.ty - b.y, b.tx - b.x)); lg.drawImage(f.cv, Math.round(LX(q.x) - f.size / 2), Math.round(LY(q.y) - f.size / 2));
    }
    // 연기 (점무늬 반투명)
    for (const f of G.fx) if (f.k === 'smoke') { const k = f.t / f.T; ditherDisc(lg, LX(f.x), LY(f.y), (f.r * (1 + 2.2 * k)) / s, k < 0.3 ? '#f2f4f8' : k < 0.6 ? '#b8bec8' : '#7a808c', 0.75 * (1 - k)); }
    // 공중 적
    for (const e of G.enemies) {
      if (e.ground || e.dead || !vis(e.x, e.y, 80)) continue;
      const set = SPR[e.type] || SPR.swarm, f = spr(set, e.x, e.y, e.type === 'boss' ? G.t * 0.4 : e.a, e.flash > 0);
      for (const [lx, ly, c] of f.lights) glowL(LX(e.x) + lx, LY(e.y) + ly, e.type === 'swarm' ? 5 : 8, c, 0.55);
      if (e.type === 'shooter' && e.hp < e.maxHp) { const x = Math.round(LX(e.x) - 7), y = Math.round(LY(e.y) - 14); lg.fillStyle = '#16020c'; lg.fillRect(x - 1, y - 1, 16, 4); lg.fillStyle = '#ff5d73'; lg.fillRect(x, y, Math.round(14 * Math.max(0, e.hp / e.maxHp)), 2); }
    }
    // 스킬·AI 표시 (도형 그대로, 저해상도라 점으로 보임)
    world();
    if (G.drawSkillsWorld) G.drawSkillsWorld(lg);
    if (G.drawAIWorld) G.drawAIWorld(lg);
    ident();
    // 플레이어
    if (G.state !== 'dead') {
      const P = C.player, roll = p.rollT > 0 ? Math.cos((1 - p.rollT / P.rollTime) * TAU) : 1, f = SPR.ship.at(p.a), x = Math.round(LX(p.x)), y = Math.round(LY(p.y));
      // 엔진 불꽃 (점)
      const ca = Math.cos(p.a), sa = Math.sin(p.a), fl = 3 + (p.boosting ? 4 : 1) * Math.random();
      for (const sd of [-1, 1]) { const ex = x - ca * 12 - sa * 4 * sd * Math.abs(roll), ey = y - sa * 12 + ca * 4 * sd * Math.abs(roll); lineP(lg, ex, ey, ex - ca * fl, ey - sa * fl, '#ffb84a', 1); pxl(lg, ex, ey, '#ffffff'); glowL(ex, ey, 6, p.boosting ? '#ffd88a' : '#9fe8ff', 0.4); }
      if (Math.abs(roll) < 0.999) {   // 롤: 날개 방향으로 납작하게
        lg.save(); lg.translate(x, y); lg.rotate(p.a); lg.scale(1, Math.max(0.12, Math.abs(roll))); lg.rotate(-p.a);
        lg.drawImage(p.flash > 0 ? f.flash : f.cv, -f.size / 2, -f.size / 2); lg.restore();
      } else lg.drawImage(p.flash > 0 ? f.flash : f.cv, x - f.size / 2, y - f.size / 2);
      for (const [lx, ly, c] of f.lights) glowL(x + lx, y + ly, 6, c, 0.4);
      if (p.shield > 0.5) ringP(lg, x, y, 16, p.shieldFlash > 0 ? '#ffffff' : '#6fd8ff');
      if (p.counterT > 0 && Math.sin(G.t * 30) > 0) ringP(lg, x, y, 19, '#ffe066');
      const m = p.mods;
      for (let i = 0; i < m.drone; i++) { const a = p.droneA + (i * TAU) / m.drone, r = C.parts.drone.radius, dx = LX(p.x + Math.cos(a) * r), dy = LY(p.y + Math.sin(a) * r); ditherDisc(lg, dx, dy, 3, '#1f7fae', 1); ditherDisc(lg, dx, dy, 2, '#7dfcff', 1); pxl(lg, dx, dy, '#ffffff'); glowL(dx, dy, 6, '#7dfcff', 0.4); }
    }
    // 미사일
    for (const m of G.missiles) {
      if (!vis(m.x, m.y, 40)) continue;
      spr(SPR.missile, m.x, m.y, m.a, false, m.mini ? 0.75 : 1);
      if (m.speed > C.missile.launchSpeed + 60) { const tx = LX(m.x) - Math.cos(m.a) * 7, ty = LY(m.y) - Math.sin(m.a) * 7; pxl(lg, tx, ty, '#ffffff'); pxl(lg, tx - Math.cos(m.a), ty - Math.sin(m.a), '#ffb84a'); glowL(tx, ty, 8, '#ffb84a', 0.6); }
    }
    // 적 미사일: 지대공(SAM)은 땅에서 솟아오르며 커짐, 추락 중이면 작아짐
    for (const m of G.emissiles) {
      if (!vis(m.x, m.y, 60)) continue;
      if (m._t0 === undefined) m._t0 = G.t;
      const fromGround = m.src === 'sam', rise = fromGround ? U.clamp((G.t - m._t0) / 0.7, 0, 1) : 1;
      const h = A * rise, q = gp(m.x, m.y, h);
      let k = 0.35 + 0.65 * rise; if (!m.homing) k *= 0.55 + 0.45 * U.clamp(m.life / C.emissile.fallTime, 0, 1);
      const blink = m.homing && m.life < C.emissile.blinkTime && Math.floor(m.life * (m.life < C.emissile.blinkTime * 0.4 ? 24 : 12)) % 2 === 0;
      spr(SPR.emsl, q.x, q.y, m.a, blink, k);
      glowL(LX(q.x), LY(q.y), 10 * k, '#ff3a4a', 0.5 + 0.3 * Math.sin(G.t * 20));
    }
    // 기관포 탄 (점 선)
    for (const b of G.pbullets) {
      if (!vis(b.x, b.y, 30)) continue;
      const tier = b.tier, x0 = LX(b.x), y0 = LY(b.y), x1 = LX(b.x - b.vx * 0.018), y1 = LY(b.y - b.vy * 0.018);
      const col = b.auto ? '#8ef6ff' : tier ? tier.color : '#ffc24a';
      lineP(lg, x0 + 1, y0 + 1, x1 + 1, y1 + 1, '#1a0e04', 2); lineP(lg, x0, y0, x1, y1, col, tier && tier.width > 3 ? 2 : 1); pxl(lg, x0, y0, '#fff6d0');
      glowL(x0, y0, 5, tier && tier.glow ? tier.glow : '#ffc060', 0.25);
    }
    // 적 탄: 지상 포대 탄은 땅에서 점처럼 출발해 솟아오르며 커짐
    for (const b of G.ebullets) {
      if (!vis(b.x, b.y, 40)) continue;
      if (b._t0 === undefined) b._t0 = G.t;
      const fromGround = b.src === 'turret' || b.src === 'hive', rise = fromGround ? U.clamp((G.t - b._t0) / 0.55, 0, 1) : 1, q = gp(b.x, b.y, A * rise);
      const r = (b.r / s) * (0.25 + 0.75 * rise), x = LX(q.x), y = LY(q.y);
      if (b.life < 0.3 && Math.floor(G.t * 20) % 2) continue;
      ditherDisc(lg, x, y, r + 1.2, '#16020c', 1); ditherDisc(lg, x, y, r, '#e0208a', 1); ditherDisc(lg, x, y, r * 0.55, '#ff9ad0', 1); pxl(lg, x, y, '#ffffff');
      glowL(x, y, 4 + r * 2, '#ff3aa0', 0.5);
    }
    // 효과: 폭발(섬광 → 불덩이 → 고리), 불똥, 광선. 지상 폭발은 땅에 보이는 자리·크기로
    for (const f of G.fx) {
      const k = f.t / f.T;
      if (f.k === 'boom') {
        const gnd = f.col === '#ff9f5a', q = gnd ? gp(f.x, f.y, 0) : { x: f.x, y: f.y, k: 1 };
        const R2 = (f.r / s) * q.k * (0.45 + 0.75 * Math.sqrt(k)), x0 = Math.round(LX(q.x)), y0 = Math.round(LY(q.y)), Rc = Math.ceil(R2), seed = (f.x * 7 + f.y * 13) | 0;
        for (let y = -Rc; y <= Rc; y++) for (let x = -Rc; x <= Rc; x++) { const dd = Math.hypot(x, y) / R2; if (dd > 1) continue; const n = hash3(x + seed, y, (f.t * 30) | 0), vv = 1 - dd * 0.85 + (n - 0.5) * 0.55 - k * 1.25; if (vv <= 0.02) continue; lg.fillStyle = FIRE[U.clamp(Math.floor((1 - vv) * FIRE.length), 0, FIRE.length - 1)]; lg.fillRect(x0 + x, y0 + y, 1, 1); }
        if (k < 0.35) ringP(lg, x0, y0, R2 + 2 + k * 14, k < 0.15 ? '#ffffff' : '#ffd890');
        glowL(x0, y0, R2 * 3.2, '#ff9a40', 0.7 * (1 - k * 1.3));
      } else if (f.k === 'spark') { const x = LX(f.x), y = LY(f.y); ringP(lg, x, y, 1 + 3 * k, k < 0.5 ? '#ffffff' : '#ffd890'); glowL(x, y, 5, '#ffb050', 0.5 * (1 - k)); }
      else if (f.k === 'beam') { if (k < 0.7) lineP(lg, LX(f.x), LY(f.y), LX(f.x2), LY(f.y2), '#9dff8a', 1); }
      else if (f.k !== 'smoke' && f.k !== 'text' && G.drawSkillFx) { world(); G.drawSkillFx(lg, f); ident(); }
    }
    // 표시: 미사일 목표, 조준 보조, 패드 커서, 유도 미사일 경고
    const ml = p.mslLock;
    if (ml && !ml.dead) { const q = ml.ground ? gp(ml.x, ml.y, 0) : ml, x = Math.round(LX(q.x)), y = Math.round(LY(q.y)), r = Math.round(ml.r / s) + 6, c = p.counterT > 0 ? '#ffffff' : '#ffe066'; for (let i = -r; i <= r; i++) { pxl(lg, x + i, y - (r - Math.abs(i)), c); pxl(lg, x + i, y + (r - Math.abs(i)), c); } }
    const at = p.assist;
    if (at && !at.dead) { const q = at.ground ? gp(at.x, at.y, 0) : at, x = Math.round(LX(q.x)), y = Math.round(LY(q.y)), r = Math.round(at.r / s) + 4; for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pxl(lg, x + dx * r, y + dy * r, '#fff3b0'); pxl(lg, x + dx * (r - 1), y + dy * r, '#fff3b0'); pxl(lg, x + dx * r, y + dy * (r - 1), '#fff3b0'); } }
    const pc = G.padCursor && G.padCursor();
    if (pc && G.state === 'playing') { const x = Math.round(LX(pc.x)), y = Math.round(LY(pc.y)); for (const d of [2, 3, 4]) { pxl(lg, x - d, y, '#c8ebff'); pxl(lg, x + d, y, '#c8ebff'); pxl(lg, x, y - d, '#c8ebff'); pxl(lg, x, y + d, '#c8ebff'); } }
    let near = Infinity;
    for (const m of G.emissiles) if (m.homing) near = Math.min(near, U.dist(m.x, m.y, p.x, p.y));
    if (near < 700 && G.state !== 'dead') { ringP(lg, LX(p.x), LY(p.y), 10, '#ff2d55'); ringP(lg, LX(p.x), LY(p.y), 10 + near * 0.1, '#ffd43b'); }

    // ---- 합성: 3D 배경 → 픽셀 층 → 빛 → 빛 번짐
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
    if (bg) ctx.drawImage(bg, 0, 0, v.w, v.h); else { ctx.fillStyle = '#1f4f9a'; ctx.fillRect(0, 0, v.w, v.h); }
    ctx.drawImage(lc, 0, 0, v.w, v.h);
    ctx.imageSmoothingEnabled = true;
    if (L.light) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45; ctx.drawImage(lic, 0, 0, v.w, v.h); }
    if (L.bloom) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.16; ctx.filter = 'blur(' + Math.round(10 * v.w / 960) + 'px)'; ctx.drawImage(lic, 0, 0, v.w, v.h); ctx.filter = 'none'; }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (L.grade) {
      ctx.globalCompositeOperation = 'soft-light'; const gr = ctx.createLinearGradient(0, 0, v.w, v.h); gr.addColorStop(0, 'rgba(40,140,170,0.3)'); gr.addColorStop(1, 'rgba(255,150,70,0.24)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, v.w, v.h);
      ctx.globalCompositeOperation = 'source-over'; const vg = ctx.createRadialGradient(v.w / 2, v.h / 2, v.h * 0.45, v.w / 2, v.h / 2, v.w * 0.7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,4,12,0.4)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, v.w, v.h);
    }
    // 떠오르는 글자 효과는 원래 해상도로 (흐려지지 않게)
    for (const f of G.fx) {
      if (f.k !== 'text') continue;
      const k = f.t / f.T, x = (f.x - cx) * z + v.w / 2, y = (f.y - 26 * k - cy) * z + v.h / 2;
      ctx.globalAlpha = 1 - k * k; ctx.fillStyle = f.col; ctx.font = '800 ' + Math.round(18 * z) + 'px ' + FONT; ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3 * z; ctx.strokeText(f.s, x, y); ctx.fillText(f.s, x, y); ctx.globalAlpha = 1;
    }
  }

  R.draw = function (ctx) {
    const v = G.view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#143a73'; ctx.fillRect(0, 0, v.w, v.h);
    if (!G.player) return;
    if (R.pixelOn()) drawPixel(ctx); else drawWorld(ctx);
    drawHud(ctx);
  };
})();
