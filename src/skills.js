// 수동 스킬 5종과 4칸 장착 입력
// 칸: 0 = LT·Q·좌클릭, 1 = RT·E·우클릭, 2 = LB·F, 3 = RB·C (G.loadout 에 스킬 id)
// 유도 미사일·폭탄은 game.js 에 있고, 여기서는 EMP 충격파·차지 레이저·플레어와 칸 입력을 다룹니다.
(function () {
  'use strict';
  const G = window.G, C = window.CFG, U = window.U;
  const TAU = Math.PI * 2;
  const L = () => G.lib;

  // 장착 화면·HUD 에 쓰는 이름과 설명
  const SKILLS = {
    missile: { name: '유도 미사일', short: '미사일', color: '#ffe066', desc: '공중·지상 적을 쫓아가는 미사일. 탄창 4발, 4초마다 1발 충전' },
    bomb: { name: '폭탄', short: '폭탄', color: '#ffb27a', desc: '기수 앞 조준점에 떨어지는 지상 전용 폭탄. 누르고 있으면 연속 투하' },
    emp: { name: 'EMP 충격파', short: 'EMP', color: '#7dfcff', desc: '주변 적 탄과 미사일을 지우고 적을 잠깐 멈춤. 적 탄이 기체를 스쳐 갈수록 게이지가 빨리 참' },
    beam: { name: '차지 레이저', short: '레이저', color: '#ff8ad8', desc: '누르고 있으면 충전, 떼면 기수 방향으로 관통 광선이 잠시 나감(기수를 돌리면 광선도 돎). 공중·지상 모두. 오래 모을수록 강함' },
    flare: { name: '플레어', short: '플레어', color: '#ffcf6b', desc: '기체 뒤로 섬광탄을 뿌려 쫓아오던 적 미사일을 끌어감. 2회 충전' }
  };
  G.SKILLS = SKILLS;
  G.SLOT_KEYS = { kbm: ['Q / 좌클릭', 'E / 우클릭', 'F', 'C'], pad: ['LT', 'RT', 'LB', 'RB'] };

  // ---------------------------------------------------------------- 칸 입력
  const held = [false, false, false, false];
  G.skillDown = function (slot) {
    if (G.state !== 'playing' || held[slot]) return;
    held[slot] = true;
    const p = G.player, id = G.loadout[slot];
    // 저스트 회피 반격: 미사일을 장착하지 않았으면 아무 스킬 버튼으로나 반격 미사일이 나감
    if (p.counterT > 0 && id !== 'missile' && !G.equipped('missile')) { G.fireMissile(); return; }
    if (id === 'missile') G.fireMissile();
    else if (id === 'bomb') { G.input.bomb = true; G.input.bombTap = true; }
    else if (id === 'emp') fireEmp();
    else if (id === 'beam') startBeam();
    else if (id === 'flare') deployFlare();
  };
  G.skillUp = function (slot) {
    if (!held[slot]) return;
    held[slot] = false;
    const id = G.loadout[slot];
    if (id === 'bomb') G.input.bomb = false;
    else if (id === 'beam') releaseBeam();
  };
  G.skillReleaseAll = function () { for (let i = 0; i < 4; i++) G.skillUp(i); };

  // ---------------------------------------------------------------- EMP 충격파
  G.grazeGain = function (amount, x, y) {
    if (!G.equipped('emp') || G.state !== 'playing') return;
    const p = G.player, before = p.emp;
    p.emp = Math.min(C.emp.cost, p.emp + amount * p.mods.empGain);
    G.fx.push({ k: 'graze', x, y, t: 0, T: 0.25 });
    if (before < C.emp.cost && p.emp >= C.emp.cost) { L().text(p.x, p.y - 34, 'EMP 준비', '#7dfcff'); G.sfx('ready'); }
  };

  function fireEmp() {
    const p = G.player, E = C.emp, m = p.mods;
    if (p.emp < E.cost) {
      if (G.t - (p.empMsgT || -9) > 0.6) { L().text(p.x, p.y - 34, 'EMP 충전 중 ' + Math.floor(p.emp) + '%', '#9fb3d9'); p.empMsgT = G.t; }
      G.sfx('empty');
      return;
    }
    p.emp = 0;
    const R = E.radius * m.empRadius, R2 = R * R;
    let cleared = 0;
    for (const b of G.ebullets) {
      if (b.dead) continue;
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < R2) { b.dead = true; cleared++; if (cleared % 3 === 0) L().spark(b.x, b.y, '#7dfcff'); }
    }
    for (const mm of G.emissiles) {
      if (mm.dead) continue;
      if (U.dist(mm.x, mm.y, p.x, p.y) < R) { mm.dead = true; L().boom(mm.x, mm.y, 24, '#7dfcff'); }
    }
    const stun = E.stun + 0.6 * m.empStun, dmg = E.dmg * Math.pow(2, m.empStun);
    for (const e of G.enemies) {
      if (e.dead) continue;
      if (U.dist(e.x, e.y, p.x, p.y) < R + e.r) {
        e.stun = Math.max(e.stun || 0, e.type === 'boss' ? E.bossStun : stun);
        L().damage(e, dmg, false, 'EMP');
      }
    }
    G.fx.push({ k: 'emp', x: p.x, y: p.y, r: R, t: 0, T: 0.45 });
    G.shake = Math.min(14, G.shake + 6);
    G.sfx('emp'); G.rumble(0.7, 0.7, 260);
  }

  // ---------------------------------------------------------------- 차지 레이저
  const beamChargeTime = () => C.beam.charge * G.player.mods.beamCharge;
  function startBeam() {
    const p = G.player;
    if (p.beamCd > 0) {
      if (G.t - (p.beamMsgT || -9) > 0.6) { L().text(p.x, p.y - 34, '레이저 냉각 중', '#9fb3d9'); p.beamMsgT = G.t; }
      G.sfx('empty');
      return;
    }
    p.beamOn = true; p.beamC = 0; p.beamFull = false;
    G.sfx('beamCharge');
  }
  function releaseBeam() {
    const p = G.player, B = C.beam, m = p.mods;
    if (!p.beamOn) return;
    p.beamOn = false;
    if (p.beamC < B.minCharge) { p.beamC = 0; return; }   // 너무 짧게 누름: 취소
    const frac = Math.min(1, p.beamC / beamChargeTime());
    p.beamC = 0;
    // 광선은 dur 초 동안 나가 있으며 기수를 따라 돎. 광선 안에 계속 있던 적은 dmg 만큼 맞음
    p.beamFire = {
      t: B.dur, T: B.dur, frac,
      dps: (B.dmg * m.beamDmg * (0.35 + 0.65 * frac)) / B.dur,
      w: B.width * (0.55 + 0.45 * frac) * (1 + 0.4 * m.beamGround)
    };
    p.beamCd = B.cd * m.beamCd;
    G.shake = Math.min(12, G.shake + 3 + 5 * frac);
    G.sfx(frac >= 1 ? 'beamFull' : 'beamFire'); G.rumble(0.4 + 0.5 * frac, 0.3, Math.round(B.dur * 1000));
  }
  function beamSeg(p) {
    const ca = Math.cos(p.a), sa = Math.sin(p.a);
    return [p.x + ca * 18, p.y + sa * 18, p.x + ca * C.beam.len, p.y + sa * C.beam.len];
  }
  function updateBeam(dt) {
    const p = G.player, bf = p.beamFire;
    if (!bf) return;
    bf.t -= dt;
    if (bf.t <= 0 || G.state === 'dead') { p.beamFire = null; return; }
    const [x1, y1, x2, y2] = beamSeg(p), w = bf.w, seg = L().segDist2;
    bf.sparkT = (bf.sparkT || 0) - dt;
    const spark = bf.sparkT <= 0;
    if (spark) bf.sparkT = 0.08;
    for (const e of G.enemies) {   // 공중·지상 모두
      if (e.dead) continue;
      const rr = w / 2 + e.r;
      if (seg(x1, y1, x2, y2, e.x, e.y) < rr * rr) { L().damage(e, bf.dps * dt, false, '차지 레이저'); if (spark) L().spark(e.x, e.y, '#ffd6f2'); }
    }
    // 광선이 지나간 자리의 적 탄·미사일도 지움
    for (const b of G.ebullets) if (!b.dead && seg(x1, y1, x2, y2, b.x, b.y) < (w / 2 + b.r) * (w / 2 + b.r)) b.dead = true;
    for (const mm of G.emissiles) if (!mm.dead && seg(x1, y1, x2, y2, mm.x, mm.y) < (w / 2 + 6) * (w / 2 + 6)) { mm.dead = true; L().boom(mm.x, mm.y, 24, '#ff8ad8'); }
  }

  // ---------------------------------------------------------------- 플레어
  function deployFlare() {
    const p = G.player, F = C.flare, m = p.mods;
    if (p.flares <= 0) {
      if (G.t - (p.flareMsgT || -9) > 0.6) { L().text(p.x, p.y - 34, '플레어 재장전 중', '#9fb3d9'); p.flareMsgT = G.t; }
      G.sfx('empty');
      return;
    }
    p.flares--;
    const n = F.count + 2 * m.flareCount, life = F.life * (1 + 0.3 * m.flareCount);
    for (let i = 0; i < n; i++) {
      const a = p.a + Math.PI + (i - (n - 1) / 2) * (1.6 / Math.max(1, n - 1)) + U.rand(-0.15, 0.15), s = U.rand(170, 260);
      G.flares.push({ x: p.x, y: p.y, vx: Math.cos(a) * s + p.vx * 0.3, vy: Math.sin(a) * s + p.vy * 0.3, life, T: life, dead: false, smokeT: 0 });
    }
    L().text(p.x, p.y - 34, '플레어', '#ffcf6b');
    G.sfx('flare');
  }

  // ---------------------------------------------------------------- 매 프레임
  G.updateSkills = function (dt) {
    const p = G.player, m = p.mods, inf = G.test && G.test.infMsl;
    // EMP 게이지: 가만히 있어도 조금씩
    if (G.equipped('emp') && p.emp < C.emp.cost) {
      const before = p.emp;
      p.emp = Math.min(C.emp.cost, p.emp + C.emp.passive * m.empGain * dt);
      if (before < C.emp.cost && p.emp >= C.emp.cost) { L().text(p.x, p.y - 34, 'EMP 준비', '#7dfcff'); G.sfx('ready'); }
    }
    if (inf) p.emp = C.emp.cost;
    // 레이저 충전·냉각·발사 중
    updateBeam(dt);
    if (p.beamCd > 0) p.beamCd -= dt;
    if (inf) p.beamCd = 0;
    if (p.beamOn) {
      p.beamC += dt;
      if (!p.beamFull && p.beamC >= beamChargeTime()) { p.beamFull = true; G.sfx('ready'); }
    }
    // 플레어 충전
    const fmax = C.flare.max + m.flareMax;
    if (p.flares < fmax) {
      p.flareT += dt;
      if (p.flareT >= C.flare.cd * m.flareCd) { p.flares++; p.flareT = 0; }
    } else p.flareT = 0;
    if (inf) p.flares = fmax;
    // 섬광탄: 감속하며 타고, 타는 동안 기체 근처 적 미사일을 끌어감
    let any = null;
    for (const f of G.flares) {
      f.life -= dt;
      if (f.life <= 0) { f.dead = true; continue; }
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.vx *= 1 - 2.2 * dt; f.vy *= 1 - 2.2 * dt;
      f.smokeT -= dt;
      if (f.smokeT <= 0) { f.smokeT = 0.06; G.fx.push({ k: 'smoke', x: f.x, y: f.y, r: 3, t: 0, T: 0.5 }); }
      any = f;
    }
    if (G.flares.length) G.flares = G.flares.filter((f) => !f.dead);
    if (any) {
      const R2 = C.flare.lureR * C.flare.lureR;
      for (const mm of G.emissiles) {
        if (mm.dead || !mm.homing || mm.decoy) continue;
        const dx = mm.x - p.x, dy = mm.y - p.y;
        if (dx * dx + dy * dy > R2) continue;
        let best = null, bd = Infinity;
        for (const f of G.flares) { const d = U.dist(mm.x, mm.y, f.x, f.y); if (d < bd) { bd = d; best = f; } }
        if (best) mm.decoy = best;
      }
    }
  };

  // ---------------------------------------------------------------- 그리기 (render.js 가 부름)
  G.drawSkillsWorld = function (ctx) {
    const p = G.player;
    // 섬광탄
    for (const f of G.flares) {
      const k = f.life / f.T, r = 3 + 3 * k + Math.random() * 1.5;
      ctx.fillStyle = 'rgba(255,190,90,' + (0.25 * k) + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, r * 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff6d8';
      ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.fill();
    }
    // EMP 에 멈춘 적
    for (const e of G.enemies) {
      if (e.dead || !(e.stun > 0)) continue;
      ctx.strokeStyle = 'rgba(125,252,255,' + (0.4 + 0.4 * Math.sin(G.t * 30)) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 6, 0, TAU); ctx.stroke();
    }
    // 레이저 발사 중: 기수를 따라 도는 광선
    if (p.beamFire) {
      const bf = p.beamFire, [x1, y1, x2, y2] = beamSeg(p), a = Math.min(1, bf.t / (bf.T * 0.3));
      const w = bf.w * (0.85 + 0.15 * Math.sin(G.t * 60));
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,90,200,' + 0.45 * a + ')'; ctx.lineWidth = w * 1.8;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,214,242,' + a + ')'; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + a + ')'; ctx.lineWidth = w * 0.35;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    // 레이저 충전 중: 기수 앞 빛 덩어리 + 옅은 조준선
    if (p.beamOn && G.state !== 'dead') {
      const k = Math.min(1, p.beamC / beamChargeTime()), ca = Math.cos(p.a), sa = Math.sin(p.a);
      const nx = p.x + ca * 24, ny = p.y + sa * 24;
      ctx.strokeStyle = 'rgba(255,138,216,' + (0.12 + 0.25 * k) + ')'; ctx.lineWidth = 1 + 2 * k;
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(p.x + ca * C.beam.len, p.y + sa * C.beam.len); ctx.stroke();
      ctx.setLineDash([]);
      const r = 3 + 8 * k + (k >= 1 ? Math.sin(G.t * 40) * 1.5 : 0);
      ctx.fillStyle = 'rgba(255,138,216,0.35)'; ctx.beginPath(); ctx.arc(nx, ny, r * 2, 0, TAU); ctx.fill();
      ctx.fillStyle = k >= 1 ? '#ffffff' : '#ffd6f2'; ctx.beginPath(); ctx.arc(nx, ny, r, 0, TAU); ctx.fill();
    }
  };

  // 효과 그리기 (render.js drawFx 에서 모르는 종류를 넘겨받음)
  G.drawSkillFx = function (ctx, f) {
    const k = f.t / f.T;
    if (f.k === 'emp') {
      const r = f.r * (0.2 + 0.8 * Math.sqrt(k));
      ctx.strokeStyle = 'rgba(125,252,255,' + (1 - k) + ')'; ctx.lineWidth = 6 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(125,252,255,' + 0.12 * (1 - k) + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.fill();
      return true;
    }
    if (f.k === 'graze') {
      ctx.fillStyle = 'rgba(125,252,255,' + (1 - k) + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, 2 + 4 * k, 0, TAU); ctx.fill();
      return true;
    }
    return false;
  };

  // HUD 의 칸 상태 (0~1 막대, 칸 수 표시, 글자)
  G.skillStatus = function (id) {
    const p = G.player, m = p.mods;
    if (id === 'missile') { const max = C.missile.max + m.mslMax; return { pips: p.msl, max }; }
    if (id === 'bomb') return { bar: 1 - Math.max(0, p.bombT) / (C.bomb.cd * m.bombCd), note: (G.device === 'pad' ? '↓' : 'B') + (G.opt.bombAssist ? ' 자동 조준' : ' 조준 보조 끔') };
    if (id === 'emp') return { bar: p.emp / C.emp.cost, note: p.emp >= C.emp.cost ? '준비' : '스침으로 충전', ready: p.emp >= C.emp.cost };
    if (id === 'beam') {
      if (p.beamOn) { const k = Math.min(1, p.beamC / beamChargeTime()); return { bar: k, note: k >= 1 ? '최대 충전' : '충전 중', charging: true, ready: k >= 1 }; }
      return { bar: p.beamCd > 0 ? 1 - p.beamCd / (C.beam.cd * m.beamCd) : 1, note: p.beamCd > 0 ? '냉각' : '누르고 있다 떼기' };
    }
    if (id === 'flare') return { pips: p.flares, max: C.flare.max + m.flareMax };
    return {};
  };
})();

// ---------------------------------------------------------------- 화면 아래 가운데 스킬 바 (아이콘 + 쿨타임)
(function () {
  'use strict';
  const G = window.G, C = window.CFG;
  const TAU = Math.PI * 2;

  // 칸 상태: ready 쓸 수 있음, frac 남은 쿨타임 비율(0~1), secs 남은 초, count/max 충전 수, next 다음 충전 진행(0~1), pct 게이지 글자
  function cd(id) {
    const p = G.player, m = p.mods;
    if (id === 'missile') {
      const max = C.missile.max + m.mslMax, next = p.msl < max ? p.mslT / C.missile.reload : 1;
      return { ready: p.msl > 0, count: p.msl, max, next, frac: p.msl > 0 ? 0 : 1 - next, secs: C.missile.reload - p.mslT };
    }
    if (id === 'bomb') {
      const tot = C.bomb.cd * m.bombCd, rem = Math.max(0, p.bombT);
      return { ready: rem <= 0, frac: rem / tot, secs: rem };
    }
    if (id === 'emp') {
      const k = p.emp / C.emp.cost;
      return { ready: k >= 1, frac: 1 - k, pct: Math.floor(k * 100) + '%' };
    }
    if (id === 'beam') {
      const tot = C.beam.cd * m.beamCd, rem = Math.max(0, p.beamCd);
      const charge = p.beamOn ? Math.min(1, p.beamC / (C.beam.charge * m.beamCharge)) : 0;
      return { ready: rem <= 0, frac: rem / tot, secs: rem, charging: p.beamOn, charge };
    }
    if (id === 'flare') {
      const max = C.flare.max + m.flareMax, tot = C.flare.cd * m.flareCd, next = p.flares < max ? p.flareT / tot : 1;
      return { ready: p.flares > 0, count: p.flares, max, next, frac: p.flares > 0 ? 0 : 1 - next, secs: tot - p.flareT };
    }
    return { ready: true, frac: 0 };
  }
  G.skillCd = cd;

  // 아이콘 (가운데 0,0 기준, 크기 약 ±14)
  const ICON = {
    missile(ctx) {
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(7, -3.5); ctx.lineTo(-9, -3.5); ctx.lineTo(-9, 3.5); ctx.lineTo(7, 3.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-5, -3.5); ctx.lineTo(-12, -8); ctx.lineTo(-12, -3.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-5, 3.5); ctx.lineTo(-12, 8); ctx.lineTo(-12, 3.5); ctx.closePath(); ctx.fill();
      ctx.globalAlpha *= 0.6; ctx.beginPath(); ctx.moveTo(-12, -2); ctx.lineTo(-17, 0); ctx.lineTo(-12, 2); ctx.closePath(); ctx.fill();
    },
    bomb(ctx) {
      ctx.beginPath(); ctx.arc(0, 3, 9, 0, TAU); ctx.fill();
      ctx.fillRect(-3, -10, 6, 6);
      ctx.beginPath(); ctx.moveTo(-3, -10); ctx.lineTo(-8, -14); ctx.lineTo(-3, -6); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(3, -10); ctx.lineTo(8, -14); ctx.lineTo(3, -6); ctx.closePath(); ctx.fill();
    },
    emp(ctx) {
      ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();
      ctx.lineWidth = 2.4;
      for (const r of [7.5, 12]) {
        ctx.beginPath(); ctx.arc(0, 0, r, -0.9, 0.9); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
      }
    },
    beam(ctx) {
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath(); ctx.arc(-9, 0, 5, 0, TAU); ctx.fill();
      ctx.fillRect(-6, -2.5, 21, 5);
      ctx.globalAlpha *= 0.45; ctx.fillRect(-6, -5, 21, 10);
    },
    flare(ctx) {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? 3 : 11; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(9, 9, 2.2, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(-10, 8, 1.6, 0, TAU); ctx.fill();
    }
  };

  const lastReady = [true, true, true, true], flashAt = [-9, -9, -9, -9];
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  G.drawSkillBar = function (ctx, w, h, font) {
    if (!G.player || G.state === 'title' || G.state === 'loadout') return;
    const S = 58, gap = 12, n = 4, x0 = w / 2 - (n * S + (n - 1) * gap) / 2, y0 = h - S - 22;
    const keys = G.SLOT_KEYS[G.device === 'pad' ? 'pad' : 'kbm'];
    const now = performance.now() / 1000, p = G.player;
    const counterOn = p.counterT > 0, mslSlot = G.loadout.indexOf('missile');
    for (let i = 0; i < n; i++) {
      const id = G.loadout[i], sk = G.SKILLS[id], st = cd(id), x = x0 + i * (S + gap), y = y0;
      if (st.ready && !lastReady[i]) flashAt[i] = now;   // 막 준비됨: 테두리가 잠깐 번쩍
      lastReady[i] = st.ready;
      // 바탕
      ctx.save();
      rrect(ctx, x, y, S, S, 9);
      ctx.fillStyle = 'rgba(10,18,36,0.94)'; ctx.fill();
      ctx.clip();
      // 아이콘
      ctx.save();
      ctx.translate(x + S / 2, y + S / 2 - 2);
      ctx.fillStyle = ctx.strokeStyle = st.ready ? sk.color : 'rgba(200,210,230,0.45)';
      ICON[id](ctx);
      ctx.restore();
      // 쿨타임: 남은 만큼 어둡게 덮고 시계 방향으로 걷힘
      if (st.frac > 0.001) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath(); ctx.moveTo(x + S / 2, y + S / 2);
        ctx.arc(x + S / 2, y + S / 2, S, -Math.PI / 2, -Math.PI / 2 + TAU * st.frac); ctx.closePath(); ctx.fill();
      }
      // 레이저 충전 중: 아래에서 위로 차오름
      if (st.charging) {
        ctx.fillStyle = st.charge >= 1 ? 'rgba(255,255,255,0.35)' : 'rgba(255,138,216,0.3)';
        ctx.fillRect(x, y + S * (1 - st.charge), S, S * st.charge);
      }
      // 충전형(미사일·플레어): 아래쪽에 다음 한 발 진행 막대
      if (st.max !== undefined && st.count < st.max) {
        ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(x, y + S - 4, S, 4);
        ctx.fillStyle = sk.color; ctx.fillRect(x, y + S - 4, S * st.next, 4);
      }
      ctx.restore();
      // 테두리: 쓸 수 있으면 스킬 색, 막 준비됐으면 번쩍, 반격 대기 중이면 금색 깜빡임
      const fl = Math.max(0, 1 - (now - flashAt[i]) / 0.5);
      const counterHere = counterOn && (i === mslSlot || mslSlot < 0);
      rrect(ctx, x, y, S, S, 9);
      ctx.lineWidth = counterHere ? 3.5 : 2 + fl * 2;
      ctx.strokeStyle = counterHere ? (Math.sin(now * 20) > 0 ? '#fff3b0' : '#ffb300')
        : fl > 0 ? 'rgba(255,255,255,' + (0.5 + 0.5 * fl) + ')'
        : st.ready ? sk.color : 'rgba(140,160,200,0.35)';
      ctx.stroke();
      if (fl > 0) { ctx.save(); ctx.globalAlpha = fl * 0.6; ctx.shadowColor = sk.color; ctx.shadowBlur = 18; ctx.stroke(); ctx.restore(); }
      // 글자: 남은 초 / 게이지 %
      ctx.textAlign = 'center';
      const txt = !st.ready ? (st.pct || (st.secs > 0 ? (st.secs < 10 ? st.secs.toFixed(1) : Math.ceil(st.secs) + '') : '')) : '';
      if (txt) {
        ctx.font = '800 15px ' + font;
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(txt, x + S / 2, y + S / 2 + 6);
        ctx.fillStyle = '#ffffff'; ctx.fillText(txt, x + S / 2, y + S / 2 + 6);
      }
      // 남은 충전 수 (오른쪽 아래)
      if (st.max !== undefined) {
        ctx.font = '800 12px ' + font; ctx.textAlign = 'right';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(String(st.count), x + S - 5, y + S - 7);
        ctx.fillStyle = st.count > 0 ? '#ffffff' : '#ff8a99'; ctx.fillText(String(st.count), x + S - 5, y + S - 7);
      }
      // 키 이름 (위)
      ctx.font = '800 11px ' + font; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(keys[i], x + S / 2 + 1, y - 5);
      ctx.fillStyle = st.ready ? sk.color : '#8a9cc0'; ctx.fillText(keys[i], x + S / 2, y - 6);
      // 스킬 이름 (아래)
      ctx.font = '700 10px ' + font;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(sk.short, x + S / 2 + 1, y + S + 14);
      ctx.fillStyle = '#c8dafc'; ctx.fillText(sk.short, x + S / 2, y + S + 13);
    }
  };
})();
