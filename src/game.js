// 게임 규칙 전체: 플레이어, 무기, 적, 탄, 경험치, 목표, 보스.
(function () {
  'use strict';
  const C = window.CFG, U = window.U, W = window.W, Cards = window.Cards;
  const TAU = U.TAU;

  const G = window.G = {
    state: 'title',            // title | playing | levelup | paused | dead | clear
    input: { gun: false, bomb: false, boost: false, aim: null },   // aim: 테스트 봇이 커서 대신 쓰는 월드 좌표
    mouse: { has: false, sx: 0, sy: 0, x: 0, y: 0 },   // 커서 (화면 좌표 sx/sy, 월드 좌표 x/y)
    view: { w: 1280, h: 720, dpr: 1, zoom: 1 },
    choiceVer: 0,
    device: 'kbm',             // 마지막으로 만진 입력 장치: 'kbm' (키보드·마우스) | 'pad' (게임패드)
    rumble: () => {},          // 패드 진동 (pad.js 가 채움)
    sfx: () => {},             // 효과음 (audio.js 가 채움)
    opt: { gunAssist: !!window.CFG.gun.assistOn, bombAssist: !!window.CFG.bomb.assistOn }   // 플레이 옵션 (켜고 끄는 시험용 기능)
  };

  const xpNeed = (l) => Math.round(C.xp.base + C.xp.perLevel * Math.pow(l, C.xp.pow));
  const baseMods = () => ({
    gunRate: 1, gunDmg: 1, barrels: 1, bombRadius: 1, bombCd: 1, cluster: 0,
    mslMax: 0, mslDmg: 1, counterBonus: 0,
    turret: 0, pod: 0, drone: 0, laser: 0,
    empRadius: 1, empStun: 0, empGain: 1, beamDmg: 1, beamCharge: 1, beamCd: 1, beamGround: 0, flareMax: 0, flareCd: 1, flareCount: 0,
    shieldRegen: 1, shieldDelay: 1, turn: 1, rollCd: 1, magnet: 1
  });

  // ---------------------------------------------------------------- 수동 스킬 장착 (4칸)
  // 칸 순서: 0 = LT·Q·좌클릭, 1 = RT·E·우클릭, 2 = LB·F, 3 = RB·C. 출격 전 화면에서 고르고 저장됨
  G.SKILL_IDS = ['missile', 'bomb', 'emp', 'beam', 'flare'];
  G.loadout = C.loadout.slice();
  try {
    const v = JSON.parse(localStorage.getItem('ace.loadout') || 'null');
    if (Array.isArray(v) && v.length === 4 && v.every((s) => G.SKILL_IDS.includes(s)) && new Set(v).size === 4) G.loadout = v;
  } catch (e) { /* 저장 안 되는 환경 */ }
  G.equipped = (id) => G.loadout.includes(id);
  // 칸의 스킬을 바꿈. 이미 다른 칸에 있는 스킬을 고르면 두 칸이 서로 바뀜
  G.setSlot = function (slot, id) {
    const other = G.loadout.indexOf(id);
    if (other >= 0) G.loadout[other] = G.loadout[slot];
    G.loadout[slot] = id;
    try { localStorage.setItem('ace.loadout', JSON.stringify(G.loadout)); } catch (e) { /* 저장 안 되는 환경 */ }
    G.choiceVer++;
  };
  G.loadoutSel = 0;   // 장착 화면에서 고른 칸 (여기에 다음으로 고른 스킬이 들어감)
  G.selectSlot = function (slot) { G.loadoutSel = slot; G.choiceVer++; };
  G.putSkill = function (id) { G.setSlot(G.loadoutSel, id); };
  // 5개 중 4개를 무작위로 장착
  G.randomLoadout = function () {
    const ids = G.SKILL_IDS.slice();
    for (let i = ids.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
    G.loadout = ids.slice(0, 4);
    try { localStorage.setItem('ace.loadout', JSON.stringify(G.loadout)); } catch (e) { /* 저장 안 되는 환경 */ }
    G.choiceVer++;
  };
  G.cycleSlot = function (slot, d) {
    const ids = G.SKILL_IDS, i = ids.indexOf(G.loadout[slot]);
    G.setSlot(slot, ids[(i + (d || 1) + ids.length) % ids.length]);
  };

  // ---------------------------------------------------------------- 초기화
  G.reset = function () {
    const S = C.world.size, P = C.player;
    W.init(C.world.seed);
    if (window.B3 && !window.B3.ok) { try { window.B3.init(); } catch (err) { console.error(err); } }   // 3D 배경 (지형이 같으면 한 번만)
    G.t = 0; G.slowT = 0; G.shake = 0; G.spawnT = 4; G.pending = 0;
    G.msg = null; G.boss = null; G.bossQueued = false; G.outside = false;
    G.enemies = []; G.ebullets = []; G.pbullets = []; G.bombs = [];
    G.missiles = []; G.emissiles = []; G.gems = []; G.fx = []; G.creeps = []; G.timers = []; G.flares = [];
    G.choices = [];
    G.player = {
      x: S / 2, y: S / 2, a: -Math.PI / 2,
      hp: P.hp, maxHp: P.hp, shield: P.shield, maxShield: P.shield, shieldT: 0,
      rollT: 0, rollCd: 0, rollAge: 0, rollPerfect: false, inv: 0,
      vx: 0, vy: -P.speed, spd: P.speed, moveX: 0, moveY: 0, moving: false, boosting: false, boost: P.boostMax, boostT: 0, boostOut: false, turnDir: 0, turnPow: 0, flash: 0, shieldFlash: 0,
      gunT: 0, bombT: 0, assist: null, msl: C.missile.max, mslT: 0, counterT: 0,
      emp: 0, beamOn: false, beamC: 0, beamCd: 0, beamFire: null, flares: C.flare.max, flareT: 0,
      turretT: 0, podT: 1, laserT: 1, droneA: 0,
      level: 1, xp: 0, xpNeed: xpNeed(1), kills: 0, perfects: 0,
      cards: {},
      mods: baseMods()
    };
    G.cam = { x: S / 2, y: S / 2 };
    place();
  };

  G.start = function () { G.test = null; G.reset(); G.state = 'playing'; G.say('둥지를 모두 파괴하라 — W 로 전진', 3.5); };

  function mk(type, x, y, extra) {
    const d = C.enemy[type];
    const e = {
      type, x, y, a: U.rand(TAU), hp: d.hp, maxHp: d.hp, r: d.r, ground: !!d.ground,
      t: U.rand(0.5, (d.cd || 1) + 0.5), flash: 0, ph: U.rand(TAU), dead: false
    };
    if (extra) Object.assign(e, extra);
    G.enemies.push(e);
    return e;
  }

  // 둥지와 호위 포대, 바다 포대 배치 (시드 고정)
  function place() {
    const S = C.world.size, rnd = U.rng(C.world.seed + 99), cx = S / 2, cy = S / 2;
    const hives = [];
    let gap = 1250;
    for (let tries = 0; hives.length < C.world.hives && tries < 8000; tries++) {
      if (tries % 800 === 799) gap *= 0.85;
      const x = 450 + rnd() * (S - 900), y = 450 + rnd() * (S - 900);
      if (tries < 7000 && !W.isLand(x, y)) continue;
      if (U.dist(x, y, cx, cy) < 950) continue;
      if (hives.some((h) => U.dist(x, y, h.x, h.y) < gap)) continue;
      hives.push({ x, y });
    }
    for (const h of hives) {
      const hive = mk('hive', h.x, h.y, { kids: 0 });
      G.creeps.push({ x: h.x, y: h.y, r: C.enemy.hive.creep, hive, k: 1 });
      for (let i = 0; i < 3; i++) {
        const a = rnd() * TAU, d = 140 + rnd() * 190;
        const x = h.x + Math.cos(a) * d, y = h.y + Math.sin(a) * d;
        mk(i < 2 ? 'turret' : 'sam', x, y, { sea: !W.isLand(x, y) });
      }
    }
    let placed = 0;
    for (let tries = 0; placed < C.world.seaTurrets && tries < 4000; tries++) {
      const x = 300 + rnd() * (S - 600), y = 300 + rnd() * (S - 600);
      if (W.isLand(x, y)) continue;
      if (U.dist(x, y, cx, cy) < 700) continue;
      mk(rnd() < 0.3 ? 'sam' : 'turret', x, y, { sea: true });
      placed++;
    }
    G.hivesTotal = G.hivesLeft = hives.length;
  }

  // ---------------------------------------------------------------- 도구
  G.say = (s, dur) => { G.msg = { s, t: dur || 2.2 }; };
  G.after = (delay, fn) => { G.timers.push({ t: delay, fn }); };

  // 점 (px,py) 에서 선분 (ax,ay)-(bx,by) 까지 거리의 제곱
  function segDist2(ax, ay, bx, by, px, py) {
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
    const dx = ax + vx * t - px, dy = ay + vy * t - py;
    return dx * dx + dy * dy;
  }
  function boom(x, y, r, col) { G.fx.push({ k: 'boom', x, y, r, t: 0, T: 0.35, col: col || '#ffd27a' }); }
  function spark(x, y, col) { G.fx.push({ k: 'spark', x, y, t: 0, T: 0.18, col: col || '#fff' }); }
  // 켜고 끄는 시험용 옵션: 기관포 자동 조준(G 키), 폭탄 자동 조준(B 키). 고른 값은 저장됨
  const OPTS = { gunAssist: ['ace.gunAssist', '기관포 자동 조준'], bombAssist: ['ace.bombAssist', '폭탄 자동 조준'] };
  for (const k in OPTS) {
    try { const v = localStorage.getItem(OPTS[k][0]); if (v !== null) G.opt[k] = v === '1'; } catch (e) { /* 저장 안 되는 환경 */ }
  }
  // 다른 파일(skills.js)에서 쓰는 내부 도구
  G.lib = { damage, boom, spark, text: (...a) => text(...a), hurt, pickTargets: (...a) => pickTargets(...a), segDist2, kill };

  G.toggleOpt = function (k) {
    G.opt[k] = !G.opt[k];
    try { localStorage.setItem(OPTS[k][0], G.opt[k] ? '1' : '0'); } catch (e) { /* 저장 안 되는 환경 */ }
    if (G.player) {
      if (k === 'gunAssist') G.player.assist = null;
      text(G.player.x, G.player.y - 34, OPTS[k][1] + ' ' + (G.opt[k] ? '켬' : '끔'), G.opt[k] ? '#fff3b0' : '#9fb3d9');
      G.sfx('ui');
    }
  };
  G.toggleGunAssist = () => G.toggleOpt('gunAssist');
  function text(x, y, s, col) { G.fx.push({ k: 'text', x, y, s, t: 0, T: 0.9, col: col || '#fff' }); }

  function pickTargets(n, o) {
    const p = G.player, list = [];
    for (const e of G.enemies) {
      if (e.dead) continue;
      if (o.airOnly && e.ground) continue;
      if (o.groundOnly && !e.ground) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > o.range) continue;
      let score = d;
      if (o.cone && Math.abs(U.angDiff(p.a, Math.atan2(dy, dx))) < o.cone) score -= 2000;
      list.push([score, e]);
    }
    list.sort((a, b) => a[0] - b[0]);
    return list.slice(0, n).map((v) => v[1]);
  }

  function damage(e, d, quiet, src) {
    if (e.dead) return;
    if (G.test) {
      G.test.hits.push({ t: G.t, src: src || '기타', d });
      if (G.test.immortal) { if (!quiet) e.flash = 0.08; return; }   // 허수아비: 피해만 기록하고 죽지 않음
    }
    e.hp -= d; if (!quiet) e.flash = 0.08;
    if (e.hp <= 0) kill(e);
  }

  function kill(e) {
    if (e.dead) return;
    e.dead = true;
    const d = C.enemy[e.type], p = G.player;
    p.kills++;
    if (G.onKill) G.onKill(e);
    boom(e.x, e.y, e.r * 2.2, e.ground ? '#ff9f5a' : '#ffd27a');
    G.sfx(e.type === 'hive' || e.type === 'boss' ? 'boomBig' : e.ground ? 'boomGround' : 'boomAir', e.x, e.y);
    if (e.owner) e.owner.kids--;
    const v = d.xp;
    if (v > 0 && !(G.test && !G.test.xp)) {
      const n = Math.min(10, Math.ceil(v));
      for (let i = 0; i < n; i++) {
        if (G.gems.length > 400) break;
        const a = U.rand(TAU), s = U.rand(20, 90);
        G.gems.push({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, v: v / n, life: 40 });
      }
    }
    if (e.type === 'hive' && !G.test) {
      G.hivesLeft--;
      G.shake = 12;
      boom(e.x, e.y, 180, '#c77dff');
      if (G.hivesLeft > 0) {
        G.say('둥지 파괴  ' + (G.hivesTotal - G.hivesLeft) + ' / ' + G.hivesTotal, 2.5);
      } else if (!G.bossQueued) {
        G.bossQueued = true;
        G.say('모든 둥지 파괴 — 모체가 깨어난다', 3.5);
        G.after(3, spawnBoss);
      }
    }
    if (e.type === 'boss') {
      G.boss = null;
      for (let i = 0; i < 14; i++) G.after(i * 0.08, () => { boom(e.x + U.rand(-70, 70), e.y + U.rand(-70, 70), U.rand(50, 120), '#ffd27a'); if (i % 4 === 3) G.sfx('boomBig'); });
      G.shake = 18;
      if (G.test) return;   // 테스트 모드에서는 보스를 잡아도 클리어되지 않음
      for (const o of G.enemies) if (!o.dead && !o.ground && o !== e) { o.dead = true; boom(o.x, o.y, o.r * 2, '#ffd27a'); }
      G.ebullets.length = 0; G.emissiles.length = 0;
      G.shake = 18;
      G.clearTime = G.t;
      G.after(1.6, () => { G.state = 'clear'; G.sfx('clear'); });
    }
  }

  function spawnBoss() {
    const p = G.player, S = C.world.size, a = U.rand(TAU);
    const x = U.clamp(p.x + Math.cos(a) * 850, 300, S - 300), y = U.clamp(p.y + Math.sin(a) * 850, 300, S - 300);
    G.boss = mk('boss', x, y, { pat: -1, spin: 0, touchT: 0, t: 2 });
    G.say('모체 출현', 3);
    G.sfx('boss');
  }

  // 플레이어 피해: 쉴드가 먼저 깎이고, 남은 피해가 HP로 들어갑니다.
  // src: 무엇에 맞았는지 (AI 관전 모드의 문제점 기록용)
  function hurt(d, src) {
    const p = G.player, d0 = d;
    if (p.rollT > 0 || p.inv > 0 || G.state !== 'playing') return false;
    if (G.test && G.test.god) { p.inv = C.player.hitInvuln; p.shieldFlash = 0.25; return true; }   // 맞은 표시만
    p.inv = C.player.hitInvuln;   // 한 프레임에 여러 발이 겹쳐 즉사하는 것을 막는 짧은 무적
    p.shieldT = C.player.shieldDelay * p.mods.shieldDelay;
    if (p.shield > 0) { const s = Math.min(p.shield, d); p.shield -= s; d -= s; p.shieldFlash = 0.25; }
    if (d > 0) { p.hp -= d; p.flash = 0.25; G.shake = Math.min(14, G.shake + 6); G.rumble(0.8, 0.6, 180); G.sfx('hurt'); }
    else { G.rumble(0.25, 0.4, 90); G.sfx('shield'); }   // 쉴드로 막음
    if (G.onHurt) G.onHurt(d0, src || '기타', p.hp <= 0);
    if (p.hp <= 0) { p.hp = 0; boom(p.x, p.y, 110, '#ffb347'); G.state = 'dead'; G.sfx('death'); }
    return true;
  }

  // 저스트 회피: 슬로모션 + 무료 반격 기회
  function perfect() {
    const p = G.player, P = C.player;
    if (p.counterT > 0 || p.rollPerfect) return;   // 롤 한 번에 한 번만
    p.rollPerfect = true;
    p.counterT = P.counterWindow;
    p.perfects++;
    G.slowT = P.slowmoTime;
    text(p.x, p.y - 34, 'EVADED', '#7dfcff');
    G.rumble(1, 0.2, 240);
    G.sfx('perfect');
  }

  // ---------------------------------------------------------------- 플레이어 행동
  G.roll = function () {
    const p = G.player;
    if (G.state !== 'playing' || p.rollCd > 0) return;
    p.rollT = C.player.rollTime; p.rollAge = 0; p.rollPerfect = false;
    p.rollCd = C.player.rollCd * p.mods.rollCd;
    G.sfx('roll');
  };

  // 좌우 날개에서 번갈아 떨어져 나가며 점화
  let wing = 1;
  function launch(target, off, dmg, mini) {
    const p = G.player, M = C.missile;
    wing = -wing;
    const side = p.a + Math.PI / 2, w = (mini ? 9 : 13) * wing;
    G.sfx(mini ? 'pod' : 'missile');
    G.missiles.push({
      x: p.x + Math.cos(side) * w, y: p.y + Math.sin(side) * w, a: p.a + off, target,
      speed: M.launchSpeed, max: mini ? M.speed * 0.9 : M.speed,
      turn: M.turn, life: M.life, dmg, mini: !!mini, smokeT: 0, dead: false
    });
  }

  G.fireMissile = function () {
    const p = G.player, M = C.missile;
    if (G.state !== 'playing') return;
    if (p.counterT <= 0 && !G.equipped('missile')) return;
    const dmg = M.dmg * p.mods.mslDmg;
    if (p.counterT > 0) {
      const n = M.counterCount + p.mods.counterBonus;
      const ts = pickTargets(n, { range: M.lockRange * 1.2, cone: M.lockCone });
      for (let i = 0; i < n; i++) launch(ts.length ? ts[i % ts.length] : null, (i - (n - 1) / 2) * 0.35, dmg, false);
      p.counterT = 0;
      G.slowT = Math.min(G.slowT, 0.12);
      text(p.x, p.y - 34, 'COUNTER ×' + n, '#ffe066');
      G.sfx('counter');
      return;
    }
    if (p.msl <= 0) {
      if (G.t - (p.emptyMsgT || -9) > 0.6) { text(p.x, p.y - 34, '미사일 재장전 중', '#9fb3d9'); p.emptyMsgT = G.t; }
      G.sfx('empty');
      return;
    }
    const t = pickTargets(1, { range: M.lockRange, cone: M.lockCone })[0] || null;
    launch(t, 0, dmg, false);
    p.msl--;
  };

  // 조준 보조: 기수 좌우 assistDeg 안, 사거리 안의 공중 적 중 가장 가까운 것
  function assistTarget() {
    const p = G.player, g = C.gun, cone = ((g.assistDeg || 0) * Math.PI) / 180;
    if (cone <= 0 || !G.opt.gunAssist) return null;
    const range = g.speed * g.life;
    let best = null, bd = Infinity;
    for (const e of G.enemies) {
      if (e.dead || e.ground) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d < 1 || d > range + e.r) continue;
      const off = Math.abs(U.angDiff(p.a, Math.atan2(dy, dx)));
      if (off > cone + Math.asin(Math.min(1, e.r / d))) continue;   // 적의 크기만큼 여유
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // 철갑탄 레벨에 맞는 탄 모양
  function gunTier() {
    const lv = G.player.cards.gunDmg || 0;
    let t = C.gunTiers[0];
    for (const x of C.gunTiers) if (lv >= x.from) t = x;
    return t;
  }
  G.gunTier = gunTier;

  function fireGun() {
    const p = G.player, g = C.gun, n = p.mods.barrels, tier = gunTier();
    const ox = p.x + Math.cos(p.a) * 16, oy = p.y + Math.sin(p.a) * 16;
    const t = p.assist && !p.assist.dead ? p.assist : null;
    let base = p.a;
    G.sfx('gun');
    if (t) {
      // 대상이 움직이는 방향을 감안해 도착 지점을 겨냥
      const sp = C.enemy[t.type].speed || 0, tt = U.dist(ox, oy, t.x, t.y) / g.speed;
      base = Math.atan2(t.y + Math.sin(t.a) * sp * tt - oy, t.x + Math.cos(t.a) * sp * tt - ox);
    }
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.07 + (t ? 0 : U.rand(-g.spread, g.spread));
      G.pbullets.push({
        x: ox, y: oy, vx: Math.cos(a) * g.speed, vy: Math.sin(a) * g.speed,
        life: g.life, dmg: g.dmg * p.mods.gunDmg, target: t, tier, dead: false
      });
    }
  }

  // 폭탄 낙하 지점: 기본은 기수 앞 조준점. 조준점 근처에 지상 적이 있으면 그 적 위로 보정합니다.
  function bombTarget() {
    const p = G.player, b = C.bomb;
    const x = p.x + Math.cos(p.a) * b.dist, y = p.y + Math.sin(p.a) * b.dist;
    let lock = null, bd = Infinity;
    if (b.assistR > 0 && G.opt.bombAssist) {
      for (const e of G.enemies) {
        if (e.dead || !e.ground) continue;
        const d = U.dist(x, y, e.x, e.y);
        if (d < b.assistR + e.r && d < bd) { bd = d; lock = e; }
      }
    }
    return lock ? { x: lock.x, y: lock.y, lock } : { x, y, lock: null };
  }
  G.bombTarget = bombTarget;

  function dropBomb() {
    const p = G.player, b = C.bomb, t = bombTarget();
    G.sfx('bombDrop');
    G.bombs.push({ x: p.x, y: p.y, tx: t.x, ty: t.y, t: 0, T: b.fall, r: b.radius * p.mods.bombRadius, dmg: b.dmg, dead: false });
    for (let i = 0; i < p.mods.cluster * 2; i++) {
      const a = U.rand(TAU), d = U.rand(40, 95);
      G.bombs.push({
        x: p.x, y: p.y, tx: t.x + Math.cos(a) * d, ty: t.y + Math.sin(a) * d,
        t: -0.1 * (i + 1), T: b.fall, r: b.radius * 0.6 * p.mods.bombRadius, dmg: b.dmg * 0.5, dead: false
      });
    }
  }

  // 폭발은 지상 객체에만 피해를 줍니다.
  function explode(x, y, r, dmg) {
    boom(x, y, r, '#ff9f5a');
    G.sfx('explode', x, y);
    G.shake = Math.min(10, G.shake + 2);
    for (const e of G.enemies) {
      if (e.dead || !e.ground) continue;
      if (U.dist(x, y, e.x, e.y) < r + e.r * 0.6) damage(e, dmg, false, '폭탄');
    }
  }

  function updatePlayer(dt) {
    const p = G.player, P = C.player, I = G.input, S = C.world.size;
    const m = 60;
    G.outside = p.x < m || p.y < m || p.x > S - m || p.y > S - m;

    // 이동 (화면 기준 WASD): W 위, S 아래, A 왼쪽, D 오른쪽. 대각선은 같은 속도로 맞춤
    let ix = (I.right ? 1 : 0) - (I.left ? 1 : 0), iy = (I.down ? 1 : 0) - (I.up ? 1 : 0);
    if (I.move) { ix = I.move.x; iy = I.move.y; }   // 테스트 봇용
    if (G.outside) { const a = Math.atan2(S / 2 - p.y, S / 2 - p.x); ix = Math.cos(a); iy = Math.sin(a); }   // 구역 밖이면 자동 복귀
    const il = Math.hypot(ix, iy);
    if (il > 1) { ix /= il; iy /= il; }
    p.moving = il > 0; p.moveX = ix; p.moveY = iy;
    // 부스터: 연료를 쓰는 동안 줄고, 놓고 잠시 뒤 다시 참. 다 비우면 일정량 찰 때까지 못 씀
    if (p.boostOut && p.boost >= P.boostMax * P.boostRestart) p.boostOut = false;
    p.boosting = p.moving && I.boost && !p.boostOut && p.boost > 0;
    if (G.test && G.test.infBoost) p.boost = P.boostMax;
    if (p.boosting) {
      p.boost = Math.max(0, p.boost - dt); p.boostT = 0;
      if (p.boost <= 0) { p.boostOut = true; text(p.x, p.y - 34, '부스터 과열', '#ff8a99'); G.sfx('overheat'); }
    } else {
      p.boostT += dt;
      if (p.boostT >= P.boostRegenDelay) p.boost = Math.min(P.boostMax, p.boost + P.boostRegen * dt);
    }
    const top = P.speed * (p.boosting ? P.boostMul : 1);
    // 목표 속도: 누른 방향 × 최고 속도. 아무것도 안 누르면 기수 쪽으로 아주 느리게 (idleSpeed)
    const tvx = p.moving ? ix * top : Math.cos(p.a) * P.idleSpeed;
    const tvy = p.moving ? iy * top : Math.sin(p.a) * P.idleSpeed;
    const dvx = tvx - p.vx, dvy = tvy - p.vy, dl = Math.hypot(dvx, dvy);
    const counter = p.vx * tvx + p.vy * tvy < 0;   // 움직이던 반대쪽으로 누름
    const rate = p.moving ? P.accel * (counter ? P.counterMul : 1) : P.decel;
    if (dl > 0) { const st = Math.min(dl, rate * dt); p.vx += (dvx / dl) * st; p.vy += (dvy / dl) * st; }
    p.spd = Math.hypot(p.vx, p.vy);

    // 방향 (마우스): 기수가 커서 쪽으로 돎. 카메라가 기체에 고정돼 있어 '화면 가운데 → 커서' 방향이 곧 목표 방향
    let dir = 0, pow = 0, off = 0;
    const aim = I.aim || (G.mouse.has ? G.mouse : null);
    if (aim) {
      const dx = aim.x - p.x, dy = aim.y - p.y;
      if (dx * dx + dy * dy > P.aimDeadR * P.aimDeadR) {
        off = U.angDiff(p.a, Math.atan2(dy, dx));
        const deg = (Math.abs(off) * 180) / Math.PI;
        if (deg > P.aimDeadDeg) { dir = off > 0 ? 1 : -1; pow = U.clamp(deg / P.aimFullDeg, P.aimMinPow, 1); }
      }
    }
    p.turnDir = dir; p.turnPow = pow;

    // 선회력: 멈춰 있으면 standTurn 배, 빠를수록 1 배까지
    const k = U.clamp(p.spd / P.speed, 0, 1);
    const turn = P.turnRate * p.mods.turn * (p.boosting ? P.boostTurn : 1) * (P.standTurn + (1 - P.standTurn) * k) * pow;
    if (G.outside) p.a = U.turnToward(p.a, Math.atan2(S / 2 - p.y, S / 2 - p.x), P.turnRate * dt);
    else if (dir) p.a += dir * Math.min(turn * dt, Math.abs(off));   // 커서 방향을 넘어서 돌지 않음 (떨림 방지)
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.rollT > 0) { p.rollT -= dt; p.rollAge += dt; }
    if (p.rollCd > 0) p.rollCd -= dt;
    if (p.counterT > 0) p.counterT -= dt;
    if (p.inv > 0) p.inv -= dt;
    if (p.flash > 0) p.flash -= dt;
    if (p.shieldFlash > 0) p.shieldFlash -= dt;

    // 쉴드 재충전
    if (p.shieldT > 0) p.shieldT -= dt;
    else if (p.shield < p.maxShield) p.shield = Math.min(p.maxShield, p.shield + P.shieldRegen * p.mods.shieldRegen * dt);

    // 수동 무기
    p.assist = assistTarget();
    p.mslLock = ((p.msl > 0 && G.equipped('missile')) || p.counterT > 0) ? pickTargets(1, { range: C.missile.lockRange, cone: C.missile.lockCone })[0] || null : null;
    p.gunT -= dt;
    if ((C.gun.auto || I.gun) && p.gunT <= 0) { fireGun(); p.gunT = 1 / (C.gun.rate * p.mods.gunRate); }
    p.bombT -= dt;
    // bombTap: 아주 짧게 눌렀다 떼도(한 프레임 안) 한 번은 투하되도록 기억
    if ((I.bomb || I.bombTap) && p.bombT <= 0 && G.equipped('bomb')) { dropBomb(); p.bombT = C.bomb.cd * p.mods.bombCd; }
    I.bombTap = false;
    const max = C.missile.max + p.mods.mslMax;
    if (p.msl < max) {
      p.mslT += dt;
      if (p.mslT >= C.missile.reload) { p.msl++; p.mslT = 0; }
    } else p.mslT = 0;
    if (G.test && G.test.infMsl) p.msl = max;
  }

  // 자동 파츠
  function updateParts(dt) {
    const p = G.player, m = p.mods, PT = C.parts;
    if (m.turret > 0) {
      p.turretT -= dt;
      if (p.turretT <= 0) {
        const t = pickTargets(1, { range: PT.turret.range, airOnly: true })[0];
        if (t) {
          const a = Math.atan2(t.y - p.y, t.x - p.x);
          G.pbullets.push({
            x: p.x, y: p.y, vx: Math.cos(a) * PT.turret.speed, vy: Math.sin(a) * PT.turret.speed,
            life: 0.7, dmg: PT.turret.dmg * m.gunDmg, auto: true, dead: false
          });
          G.sfx('turret');
          p.turretT = PT.turret.cd / Math.pow(m.turret, 0.8);
        } else p.turretT = 0.15;
      }
    }
    if (m.pod > 0) {
      p.podT -= dt;
      if (p.podT <= 0) {
        const n = m.pod + 1, ts = pickTargets(n, { range: PT.pod.range });
        if (ts.length) {
          for (let i = 0; i < n; i++) launch(ts[i % ts.length], (i % 2 ? 1 : -1) * (0.6 + 0.15 * i), PT.pod.dmg * m.mslDmg, true);
          p.podT = PT.pod.cd;
        } else p.podT = 0.3;
      }
    }
    if (m.drone > 0) {
      p.droneA += PT.drone.spin * dt;
      for (let i = 0; i < m.drone; i++) {
        const a = p.droneA + (i * TAU) / m.drone;
        const x = p.x + Math.cos(a) * PT.drone.radius, y = p.y + Math.sin(a) * PT.drone.radius;
        for (const e of G.enemies) {
          if (e.dead || e.ground) continue;
          if (U.dist(x, y, e.x, e.y) < e.r + PT.drone.hitR) damage(e, PT.drone.dps * dt, true, '궤도 드론');
        }
      }
    }
    if (m.laser > 0) {
      p.laserT -= dt;
      if (p.laserT <= 0) {
        const t = pickTargets(1, { range: PT.laser.range, groundOnly: true })[0];
        if (t) {
          G.fx.push({ k: 'beam', x: p.x, y: p.y, x2: t.x, y2: t.y, t: 0, T: 0.18 });
          damage(t, PT.laser.dmg * m.laser, false, '대지 레이저');
          G.sfx('laser');
          p.laserT = PT.laser.cd;
        } else p.laserT = 0.3;
      }
    }
  }

  // ---------------------------------------------------------------- 적
  // range 를 주면 그 거리만큼 날아간 뒤 사라집니다 (지상 포대의 탄). 없으면 7초 동안 유지.
  function ebullet(x, y, a, speed, dmg, r, range) {
    if (G.ebullets.length > 900) return;
    G.sfx('eshot', x, y);
    G.ebullets.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: r || 5, life: range ? range / speed : 7, dmg, dead: false, src: G._src });
  }
  function emissile(x, y, a, src) {
    const M = C.emissile;
    G.sfx('elaunch', x, y);
    G.emissiles.push({ x, y, a, speed: M.speed, turn: M.turn, life: M.life, dmg: M.dmg, homing: true, dead: false, src: src || G._src });
  }

  function updateSpawner(dt) {
    if (G.test && !G.test.spawner) return;
    const S = C.spawn;
    G.spawnT -= dt;
    if (G.spawnT > 0) return;
    const k = Math.min(1, G.t / S.rampTime);
    G.spawnT = U.lerp(S.start, S.end, k) * (G.boss ? 1.7 : 1);
    let air = 0;
    for (const e of G.enemies) if (!e.ground) air++;
    if (air >= S.cap) return;
    const p = G.player, size = C.world.size, a = U.rand(TAU), d = U.rand(S.dist[0], S.dist[1]);
    const x = U.clamp(p.x + Math.cos(a) * d, -150, size + 150), y = U.clamp(p.y + Math.sin(a) * d, -150, size + 150);
    const n = Math.min(6, 2 + Math.floor(G.t / 90));
    for (let i = 0; i < n; i++) mk('swarm', x + U.rand(-50, 50), y + U.rand(-50, 50));
    if (Math.random() < Math.min(0.55, 0.15 + G.t / 600)) mk('shooter', x, y);
  }

  function orbitMove(e, d, dt, dist, ang) {
    let want = ang;
    if (dist < d.orbit - 60) want = ang + Math.PI;
    else if (dist < d.orbit + 60) want = ang + Math.PI / 2;
    e.a = U.turnToward(e.a, want, d.turn * dt);
    e.x += Math.cos(e.a) * d.speed * dt;
    e.y += Math.sin(e.a) * d.speed * dt;
  }

  function updateBoss(e, dt, dist, ang) {
    const d = C.enemy.boss, p = G.player;
    orbitMove(e, d, dt, dist, ang);
    if (e.touchT > 0) e.touchT -= dt;
    if (dist < e.r + C.player.hitR && e.touchT <= 0) { if (hurt(d.touch, 'boss:충돌')) e.touchT = 0.6; }
    e.t -= dt;
    if (e.t > 0) return;
    const rage = e.hp < e.maxHp * 0.5;
    e.pat = (e.pat + 1) % 4;
    const aim = () => Math.atan2(p.y - e.y, p.x - e.x);
    if (e.pat === 0) {
      // 방사형 탄막: 틈 사이로 빠지거나 롤로 뚫기
      const count = rage ? 26 : 20, waves = rage ? 3 : 2;
      for (let w = 0; w < waves; w++) {
        G.after(w * 0.55, () => {
          if (e.dead) return;
          e.spin += Math.PI / count;
          for (let i = 0; i < count; i++) {
            const a = e.spin + (i * TAU) / count;
            ebullet(e.x + Math.cos(a) * e.r * 0.8, e.y + Math.sin(a) * e.r * 0.8, a, d.ringSpeed, 10, 6);
          }
        });
      }
    } else if (e.pat === 1) {
      // 조준 부채꼴
      for (let w = 0; w < 3; w++) {
        G.after(w * 0.35, () => {
          if (e.dead) return;
          const a = aim();
          for (let i = -3; i <= 3; i++) ebullet(e.x + Math.cos(a) * e.r * 0.8, e.y + Math.sin(a) * e.r * 0.8, a + i * 0.13, d.fanSpeed, 10, 5);
        });
      }
    } else if (e.pat === 2) {
      const n = rage ? 6 : 4;
      for (let i = 0; i < n; i++) mk('swarm', e.x + U.rand(-40, 40), e.y + U.rand(-40, 40));
    } else {
      const n = rage ? 3 : 2;
      for (let i = 0; i < n; i++) G.after(i * 0.4, () => { if (!e.dead) emissile(e.x, e.y, aim() + U.rand(-0.6, 0.6), 'boss'); });
    }
    e.t = rage ? 2.2 : 3.0;
  }

  function updateEnemies(dt) {
    const p = G.player, E = C.enemy, S = C.world.size;
    for (const e of G.enemies) {
      if (e.dead) continue;
      if (e.flash > 0) e.flash -= dt;
      if (G.test && G.test.freeze) continue;   // 적 정지: 움직이지도 쏘지도 않음
      if (e.stun > 0) { e.stun -= dt; continue; }   // EMP 에 맞아 잠깐 멈춤
      G._src = e.type;   // 이 적이 쏘는 탄에 출처를 남김
      const d = E[e.type];
      const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
      switch (e.type) {
        case 'swarm': {
          e.ph += dt * 3;
          e.a = U.turnToward(e.a, ang + Math.sin(e.ph) * 0.35, d.turn * dt);
          e.x += Math.cos(e.a) * d.speed * dt;
          e.y += Math.sin(e.a) * d.speed * dt;
          if (dist < e.r + C.player.hitR + 3 && hurt(d.touch, 'swarm:충돌')) kill(e);
          break;
        }
        case 'shooter': {
          orbitMove(e, d, dt, dist, ang);
          e.t -= dt;
          if (e.t <= 0 && dist < 540) {
            for (let i = -1; i <= 1; i++) ebullet(e.x, e.y, ang + i * 0.2, d.bulletSpeed, d.dmg, 5);
            e.t = d.cd;
          }
          break;
        }
        case 'turret': {
          e.a = ang;
          e.t -= dt;
          if (e.t <= 0 && dist < d.range) {
            for (let i = 0; i < d.burst; i++) {
              G.after(i * 0.18, () => {
                if (e.dead) return;
                ebullet(e.x, e.y, Math.atan2(p.y - e.y, p.x - e.x), d.bulletSpeed, d.dmg, 5, d.bulletRange);
              });
            }
            e.t = d.cd;
          }
          break;
        }
        case 'sam': {
          e.t -= dt;
          if (e.t <= 0 && dist < d.range) { emissile(e.x, e.y, ang); e.t = d.cd; }
          break;
        }
        case 'hive': {
          e.ph += dt;
          e.t -= dt;
          if (e.t <= 0 && dist < d.aggro && e.kids < d.cap) {
            for (let i = 0; i < d.brood; i++) { mk('swarm', e.x + U.rand(-20, 20), e.y + U.rand(-20, 20), { owner: e }); e.kids++; }
            e.t = d.cd;
          }
          break;
        }
        case 'boss': updateBoss(e, dt, dist, ang); break;
      }
      // 공중 적은 구역 밖으로 멀리 못 나가고, 보스는 항상 구역 안에 머뭅니다.
      const lim = e.type === 'boss' ? -200 : 250;
      if (!e.ground) { e.x = U.clamp(e.x, -lim, S + lim); e.y = U.clamp(e.y, -lim, S + lim); }
    }
    for (const c of G.creeps) if (c.hive.dead && c.k > 0) c.k = Math.max(0, c.k - dt * 0.5);
  }

  // ---------------------------------------------------------------- 탄, 폭탄, 미사일
  function updateShots(dt) {
    const p = G.player, P = C.player;

    for (const b of G.pbullets) {
      // 조준 보조로 쏜 탄은 대상을 향해 살짝 휘어 들어갑니다 (지나친 뒤에는 돌아오지 않음)
      if (b.target && !b.target.dead) {
        const cur = Math.atan2(b.vy, b.vx), want = Math.atan2(b.target.y - b.y, b.target.x - b.x);
        if (Math.abs(U.angDiff(cur, want)) < 0.7) {
          const na = U.turnToward(cur, want, C.gun.assistTurn * dt), sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
        }
      }
      const ox = b.x, oy = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0) { b.dead = true; continue; }
      for (const e of G.enemies) {
        if (e.dead || e.ground) continue;   // 기관포는 공중 전용
        const dx = e.x - b.x, dy = e.y - b.y, rr = e.r + 4;
        if (dx * dx + dy * dy < rr * rr) { damage(e, b.dmg, false, b.auto ? '자동 포탑' : '기관포'); spark(b.x, b.y, b.tier ? b.tier.color : '#fff3b0'); b.dead = true; break; }
      }
      if (b.dead) continue;
      // 적 유도 미사일도 탄에 맞으면 터짐. 탄이 빨라 한 프레임에 지나쳐 버리지 않게 이동한 선분 전체로 판정
      for (const m of G.emissiles) {
        if (m.dead) continue;
        if (segDist2(ox, oy, b.x, b.y, m.x, m.y) < C.emissile.shootR * C.emissile.shootR) {
          m.dead = true; b.dead = true;
          boom(m.x, m.y, 30, '#ffb36b'); spark(m.x, m.y, '#fff'); G.sfx('shootDown', m.x, m.y);
          break;
        }
      }
    }

    for (const b of G.bombs) {
      b.t += dt;
      if (b.t >= b.T) { explode(b.tx, b.ty, b.r, b.dmg); b.dead = true; }
    }

    for (const m of G.missiles) {
      m.life -= dt;
      if (m.life <= 0) { m.dead = true; boom(m.x, m.y, m.mini ? 14 : 20, '#d8d8d8'); G.sfx('pop', m.x, m.y); continue; }   // 연료가 다하면 공중 폭발
      if (!m.target || m.target.dead) m.target = nearestEnemy(m.x, m.y, 520);
      if (m.target) m.a = U.turnToward(m.a, Math.atan2(m.target.y - m.y, m.target.x - m.x), m.turn * dt);
      m.speed = Math.min(m.max, m.speed + C.missile.accel * dt);
      m.x += Math.cos(m.a) * m.speed * dt; m.y += Math.sin(m.a) * m.speed * dt;
      m.smokeT -= dt;
      if (m.smokeT <= 0 && G.fx.length < 600) {   // 연기 꼬리
        m.smokeT = 0.014;
        G.fx.push({ k: 'smoke', x: m.x - Math.cos(m.a) * 10, y: m.y - Math.sin(m.a) * 10, r: m.mini ? 3.5 : 5, t: 0, T: m.mini ? 0.4 : 0.65 });
      }
      for (const e of G.enemies) {
        if (e.dead) continue;
        const dx = e.x - m.x, dy = e.y - m.y, rr = e.r + 8;
        if (dx * dx + dy * dy < rr * rr) { damage(e, m.dmg, false, m.mini ? '유도탄 포드' : '미사일'); boom(m.x, m.y, m.mini ? 22 : 34, '#ffe066'); G.sfx('mslHit', m.x, m.y); m.dead = true; break; }
      }
    }

    const rolling = p.rollT > 0;
    for (const b of G.ebullets) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0) { b.dead = true; continue; }
      const dx = p.x - b.x, dy = p.y - b.y, d2 = dx * dx + dy * dy;
      if (rolling) {
        if (p.rollAge < P.perfectWindow && d2 < P.grazeR * P.grazeR) perfect();
      } else {
        const rr = b.r + P.hitR;
        if (d2 < rr * rr && hurt(b.dmg, (b.src || '?') + ':탄')) { b.dead = true; spark(b.x, b.y, '#ff7ab8'); continue; }
      }
      // 스침: 맞지 않고 가까이 지나간 탄은 한 발에 한 번 EMP 게이지를 채움
      if (!b.grazed && d2 < C.emp.grazeR * C.emp.grazeR) { b.grazed = true; G.grazeGain(C.emp.graze, b.x, b.y); }
    }

    // 추적을 잃은 유도탄: 옆으로 빗나가 잠시 뒤 혼자 터집니다 (회피 성공과 추적 시간 종료가 같은 연출)
    const loseLock = (m) => {
      m.homing = false; m.life = C.emissile.fallTime;
      m.a += (Math.random() < 0.5 ? -1 : 1) * U.rand(0.6, 1.0);
    };
    for (const m of G.emissiles) {
      m.life -= dt;
      if (m.life <= 0) {
        if (m.homing) loseLock(m);
        else { m.dead = true; boom(m.x, m.y, 20, '#aaa'); G.sfx('pop', m.x, m.y); continue; }
      }
      // 플레어에 홀린 미사일: 플레어를 쫓아가 거기서 터짐. 플레어가 다 타면 추적을 잃음
      if (m.decoy) {
        const f = m.decoy;
        if (f.dead) { m.decoy = null; loseLock(m); continue; }
        m.a = U.turnToward(m.a, Math.atan2(f.y - m.y, f.x - m.x), m.turn * 1.6 * dt);
        m.x += Math.cos(m.a) * m.speed * dt; m.y += Math.sin(m.a) * m.speed * dt;
        if (U.dist(m.x, m.y, f.x, f.y) < 16) { m.dead = true; boom(m.x, m.y, 26, '#ffd27a'); G.sfx('pop', m.x, m.y); }
        continue;
      }
      const dx = p.x - m.x, dy = p.y - m.y, dist = Math.hypot(dx, dy);
      if (m.homing) m.a = U.turnToward(m.a, Math.atan2(dy, dx), m.turn * dt);
      m.x += Math.cos(m.a) * m.speed * dt; m.y += Math.sin(m.a) * m.speed * dt;
      if (m.homing && !m.grazed && dist < 60) { m.grazed = true; G.grazeGain(C.emp.grazeMissile, m.x, m.y); }
      if (m.homing) {
        if (rolling && dist < C.emissile.evadeR) {
          // 롤 회피 성공: 유도탄은 추적을 잃고 옆으로 빗나가 곧 터집니다. 다시 쫓아오지 않습니다.
          loseLock(m);
          perfect();
        } else if (dist < 20 && hurt(m.dmg, (m.src || '?') + ':미사일')) { m.dead = true; boom(m.x, m.y, 40, '#ff7ab8'); }
      }
    }
  }

  function nearestEnemy(x, y, range) {
    let best = null, bd = range * range;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  // ---------------------------------------------------------------- 경험치와 레벨업
  function updateGems(dt) {
    const p = G.player, mr = C.player.magnet * p.mods.magnet;
    for (const g of G.gems) {
      g.life -= dt;
      if (g.life <= 0) { g.dead = true; continue; }
      const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy);
      if (d < 18) {
        g.dead = true;
        p.xp += g.v;
        G.sfx('pick');
        while (p.xp >= p.xpNeed) { p.xp -= p.xpNeed; p.level++; p.xpNeed = xpNeed(p.level); G.pending++; }
        continue;
      }
      if (d < mr || g.pull) {
        g.pull = true;
        g.x += (dx / d) * 560 * dt; g.y += (dy / d) * 560 * dt;
      } else {
        g.x += g.vx * dt; g.y += g.vy * dt;
        g.vx *= 1 - 3 * dt; g.vy *= 1 - 3 * dt;
      }
    }
  }

  function openLevelUp() {
    G.state = 'levelup';
    G.sfx('levelup');
    G.choices = Cards.draw(G.player, 3);
    G.choiceVer++;
  }

  G.choose = function (i) {
    if (G.state !== 'levelup') return;
    const card = G.choices[i];
    if (!card) return;
    Cards.take(G.player, card);
    G.pending--;
    if (G.pending > 0) { G.choices = Cards.draw(G.player, 3); G.choiceVer++; }
    else G.state = 'playing';
  };

  // ---------------------------------------------------------------- 메인 업데이트
  function sweep() {
    const alive = (o) => !o.dead;
    G.enemies = G.enemies.filter(alive);
    G.pbullets = G.pbullets.filter(alive);
    G.bombs = G.bombs.filter(alive);
    G.missiles = G.missiles.filter(alive);
    G.ebullets = G.ebullets.filter(alive);
    G.emissiles = G.emissiles.filter(alive);
    G.gems = G.gems.filter(alive);
    G.fx = G.fx.filter((f) => f.t < f.T);
  }

  G.update = function (realDt) {
    if (G.state !== 'playing') return;
    let scale = 1;
    if (G.slowT > 0) { G.slowT -= realDt; scale = C.player.slowmoScale; }
    const dt = realDt * scale;
    G.t += dt;

    const timers = G.timers; G.timers = [];
    for (const tm of timers) { tm.t -= dt; if (tm.t <= 0) tm.fn(); else G.timers.push(tm); }

    updatePlayer(dt);
    if (G.updateSkills) G.updateSkills(dt);
    updateParts(dt);
    updateSpawner(dt);
    updateEnemies(dt);
    updateShots(dt);
    updateGems(dt);
    for (const f of G.fx) f.t += realDt;
    sweep();

    if (G.msg) { G.msg.t -= realDt; if (G.msg.t <= 0) G.msg = null; }
    if (G.shake > 0) G.shake = Math.max(0, G.shake - realDt * 30);
    if (G.test) {
      const hits = G.test.hits, cut = G.t - 5;
      let i = 0; while (i < hits.length && hits[i].t < cut) i++;
      if (i) hits.splice(0, i);
    }
    if (G.state === 'playing' && G.pending > 0) openLevelUp();
  };

  // ---------------------------------------------------------------- 테스트 모드
  // 기술을 빨리 익히기 위한 샌드박스: 빈 맵, 카드 즉시 적용, 원하는 적 소환, 기술별 초당 피해량.
  // cards 를 주면 그 카드 구성 그대로 시작 (게임 중 일시정지·결과 화면에서 들어올 때)
  G.startTest = function (cards) {
    G.test = { god: true, freeze: false, immortal: false, spawner: false, xp: false, infMsl: false, infBoost: false, hits: [], since: 0 };
    G.reset();
    G.enemies = []; G.creeps = []; G.hivesTotal = G.hivesLeft = 0;
    G.state = 'playing';
    const carried = cards && Object.keys(cards).some((k) => k !== 'heal' && cards[k] > 0);
    if (carried) rebuild(cards);
    G.say(carried ? '테스트 모드 — 지금 카드 그대로' : '테스트 모드', 2);
  };

  // 지금 게임의 카드 구성을 들고 테스트 모드로
  G.testFromGame = function () { G.startTest(Object.assign({}, G.player.cards)); };

  // 지금 카드 구성을 사람이 읽는 글로 (일시정지·결과 화면 표시용)
  G.cardSummary = function () {
    const p = G.player, parts = [];
    for (const d of Cards.defs) if (p.cards[d.id]) parts.push(d.name + ' ' + p.cards[d.id]);
    return parts.join(' · ');
  };

  G.exitTest = function () { if (G.ai && G.aiStop) G.aiStop(); G.test = null; G.reset(); G.state = 'title'; };

  // 기수 앞에 적을 불러냄 (n 마리를 옆으로 나란히)
  G.testSpawn = function (type, n) {
    const p = G.player, d = C.enemy[type];
    if (!G.test || !d) return;
    n = n || 1;
    for (let i = 0; i < n; i++) {
      const side = (i - (n - 1) / 2) * (d.r * 3 + 24);
      const dist = type === 'boss' ? 520 : d.ground ? 380 : 340;
      const x = p.x + Math.cos(p.a) * dist + Math.cos(p.a + Math.PI / 2) * side;
      const y = p.y + Math.sin(p.a) * dist + Math.sin(p.a + Math.PI / 2) * side;
      if (type === 'boss') {
        if (G.boss && !G.boss.dead) return;
        G.boss = mk('boss', x, y, { pat: -1, spin: 0, touchT: 0, t: 2 });
      } else {
        const e = mk(type, x, y, type === 'hive' ? { kids: 0 } : d.ground ? { sea: !W.isLand(x, y) } : null);
        if (!e.ground) e.a = Math.atan2(p.y - y, p.x - x);
      }
    }
  };

  G.testClear = function () {
    G.enemies = []; G.boss = null; G.ebullets = []; G.emissiles = [];
    G.missiles = []; G.bombs = []; G.pbullets = []; G.gems = []; G.timers = [];
  };

  // 카드 레벨을 바로 정함. 보정치를 처음부터 다시 계산하므로 내리는 것도 정확함
  function rebuild(counts) {
    const p = G.player, P = C.player;
    p.cards = {}; p.mods = baseMods(); p.maxHp = P.hp; p.maxShield = P.shield;
    for (const d of Cards.defs) for (let i = 0; i < (counts[d.id] || 0); i++) Cards.take(p, d);
    p.hp = p.maxHp; p.shield = p.maxShield; p.msl = C.missile.max + p.mods.mslMax; p.flares = C.flare.max + p.mods.flareMax;
  }
  G.testSetCard = function (id, lv) {
    const def = Cards.defs.find((d) => d.id === id);
    if (!G.test || !def) return;
    const counts = Object.assign({}, G.player.cards);
    counts[id] = U.clamp(lv, 0, def.max);
    rebuild(counts);
  };
  G.testAllCards = function (full) {
    if (!G.test) return;
    const counts = {};
    if (full) for (const d of Cards.defs) counts[d.id] = d.max;
    rebuild(counts);
  };

  G.testLevelUp = function () { if (G.test && G.state === 'playing') G.pending++; };
  G.testResetMeter = function () { if (G.test) { G.test.hits = []; G.test.since = G.t; } };

  // 최근 5초(측정 시작이 더 최근이면 그 이후) 기술별 초당 피해량
  G.testDps = function () {
    const T = G.test;
    if (!T) return [];
    const span = U.clamp(G.t - T.since, 1, 5), sum = {};
    for (const h of T.hits) if (h.t >= G.t - 5) sum[h.src] = (sum[h.src] || 0) + h.d;
    return Object.keys(sum).map((k) => ({ src: k, dps: sum[k] / span })).sort((a, b) => b.dps - a.dps);
  };

  // 카메라는 기수 방향을 조금 앞서 봅니다.
  G.updateCamera = function (realDt) {
    const p = G.player;
    if (!p) return;
    // 기체에 고정 + 커서 쪽으로 조금 앞을 보여 줌. 이렇게 하면 기체에서 커서를 향하는 방향이
    // '화면 가운데에서 커서를 향하는 방향'과 항상 같아서, 기체가 돌아도 목표 방향이 흔들리지 않음
    const v = G.view, lead = G.mouse.has ? C.view.mouseLead : 0;
    const mx = (G.mouse.sx - v.w / 2) / v.zoom, my = (G.mouse.sy - v.h / 2) / v.zoom;
    G.cam.x = p.x + mx * lead; G.cam.y = p.y + my * lead;
    G.mouse.x = G.cam.x + mx; G.mouse.y = G.cam.y + my;
  };
})();
