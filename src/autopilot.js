// AI 관전 모드: AI 가 기체를 조종하고, 사람은 지켜보며 문제점을 찾습니다.
// - 시작 화면의 'AI 관전' 버튼, 또는 게임 중 O 키로 켜고 끔 (끄면 바로 직접 조종)
// - 배속: - / = 키로 1 · 2 · 4 · 8배
// - 오른쪽 위에 AI 판단과 문제점 기록(피격 출처, 막힘, 격추 원인)을 보여 주고, 판이 끝나면 기록을 모아 두고 3초 뒤 다시 출격
(function () {
  'use strict';
  const G = window.G, C = window.CFG, U = window.U;
  const I = G.input;

  const SRC_NAME = { swarm: '돌진형', shooter: '사격형', turret: '포대', sam: '지대공', hive: '둥지', boss: '보스', '?': '알 수 없음' };
  const KIND_NAME = { '탄': '탄', '미사일': '미사일', '충돌': '충돌' };
  const srcText = (s) => { const [a, b] = String(s).split(':'); return (SRC_NAME[a] || a) + (b ? ' ' + (KIND_NAME[b] || b) : ''); };
  const mmss = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  G.ai = null;              // 켜져 있으면 AI 상태 객체
  G.aiSpeed = 1;
  G.aiRuns = [];            // 끝난 판 기록 (최근 8판)
  G.aiRandomEach = false;   // 켜면 AI 가 다시 출격할 때마다 장착을 무작위로 바꿈 (저장됨)
  try { G.aiRandomEach = localStorage.getItem('ace.aiRand') === '1'; } catch (e) { /* 저장 안 되는 환경 */ }
  G.aiToggleRandom = function () {
    G.aiRandomEach = !G.aiRandomEach;
    try { localStorage.setItem('ace.aiRand', G.aiRandomEach ? '1' : '0'); } catch (e) { /* 저장 안 되는 환경 */ }
    G.choiceVer++;
  };

  function newRun() {
    return {
      t0: 0, hurtBy: {}, hits: 0, dmgTaken: 0, kills: 0, uses: {}, rolls: 0, events: [],
      lowHpWarned: false, goalBest: Infinity, goalSince: 0, goalId: null, stuckWarned: false,
      intent: '', target: null
    };
  }
  function event(s, col) {
    const ai = G.ai;
    if (!ai) return;
    ai.run.events.push({ t: G.t, s, col: col || '#dfe8ff' });
    if (ai.run.events.length > 60) ai.run.events.shift();
  }

  G.aiStart = function (fromTitle) {
    G.ai = { run: newRun(), held: {}, beamHold: false, levelT: 0, endT: 0, tapUp: [] };
    if (fromTitle) { G.start(); }
    G.ai.run.t0 = G.t;
    event('AI 조종 시작 — 장착: ' + G.loadout.map((id) => G.SKILLS[id].short).join(' · '), '#9ff0ff');
  };
  G.aiStop = function () {
    if (!G.ai) return;
    I.move = null; I.aim = null; I.boost = false;
    G.skillReleaseAll();
    G.ai = null;
    G.say('AI 조종 끔 — 직접 조종', 1.5);
  };
  G.aiToggle = function () {
    if (G.ai) G.aiStop();
    else if (G.state === 'playing' || G.state === 'paused') { G.aiStart(false); if (G.state === 'paused') G.state = 'playing'; G.say('AI 조종 켬', 1.5); }
  };
  G.aiSetSpeed = function (d) {
    const S = [1, 2, 4, 8], i = Math.max(0, Math.min(S.length - 1, S.indexOf(G.aiSpeed) + d));
    G.aiSpeed = S[i];
    G.say('배속 ×' + G.aiSpeed, 1);
  };

  // ---------------------------------------------------------------- 기록용 훅
  G.onHurt = function (d, src, fatal) {
    const ai = G.ai;
    if (!ai) return;
    const r = ai.run, name = srcText(src);
    r.hits++; r.dmgTaken += d;
    r.hurtBy[name] = (r.hurtBy[name] || 0) + d;
    if (fatal) {
      event('격추됨 ' + mmss(G.t) + ' — 마지막 피격: ' + name, '#ff8a99');
      r.cause = name;
    } else if (!r.lowHpWarned && G.player.hp < G.player.maxHp * 0.3) {
      r.lowHpWarned = true; event('HP 30% 아래 — 방금 ' + name + '에 맞음', '#ffb27a');
    }
  };
  G.onKill = function (e) {
    const ai = G.ai;
    if (!ai) return;
    ai.run.kills++;
    if (e.type === 'hive') event('둥지 파괴 ' + mmss(G.t), '#f06bff');
    if (e.type === 'boss') event('보스 격파 ' + mmss(G.t), '#8cf5a0');
  };

  // ---------------------------------------------------------------- 판단 도우미
  const nearest = (list, x, y, ok) => {
    let best = null, bd = Infinity;
    for (const o of list) { if (o.dead || (ok && !ok(o))) continue; const d = (o.x - x) ** 2 + (o.y - y) ** 2; if (d < bd) { bd = d; best = o; } }
    return best;
  };
  function goal() {
    const p = G.player;
    return nearest(G.enemies, p.x, p.y, (e) => e.type === 'hive') || (G.boss && !G.boss.dead ? G.boss : null) ||
      nearest(G.enemies, p.x, p.y, null);
  }
  // 앞으로 t 초 안에 기체에 닿을 탄: 가장 가까워지는 시점과 거리
  function threats(p, horizon) {
    const out = [];
    for (const b of G.ebullets) {
      if (b.dead) continue;
      const rx = b.x - p.x, ry = b.y - p.y;
      if (rx * rx + ry * ry > 350 * 350) continue;
      const vx = b.vx - p.vx, vy = b.vy - p.vy, vv = vx * vx + vy * vy;
      const tc = vv > 1 ? U.clamp(-(rx * vx + ry * vy) / vv, 0, horizon) : 0;
      const cx = rx + vx * tc, cy = ry + vy * tc, d = Math.hypot(cx, cy);
      if (d < C.player.hitR + b.r + 16) out.push({ tc, d, cx, cy, r: b.r });
    }
    return out;
  }
  function tap(slot) { G.skillDown(slot); G.ai.tapUp.push(slot); }
  function slotOf(id) { return G.loadout.indexOf(id); }
  function use(id) { const r = G.ai.run; r.uses[id] = (r.uses[id] || 0) + 1; }

  // ---------------------------------------------------------------- 매 단계 (main.js 루프가 G.update 앞에서 부름)
  G.aiStep = function (dt) {
    const ai = G.ai;
    if (!ai) return;
    // 지난 단계에 '톡' 누른 칸은 떼기
    for (const s of ai.tapUp) G.skillUp(s);
    ai.tapUp = [];

    // 레벨업: 0.6초 보여 준 뒤 고름
    if (G.state === 'levelup') {
      ai.levelT += dt;
      if (ai.levelT > 0.6) { ai.levelT = 0; pickCard(); }
      return;
    }
    // 판이 끝남: 기록을 모아 두고 3초 뒤 다시 출격
    if (G.state === 'dead' || G.state === 'clear') {
      if (!ai.ended) { ai.ended = true; finishRun(); }
      ai.endT += dt;
      if (ai.endT > 3) {
        if (G.aiRandomEach) G.randomLoadout();
        G.start(); ai.run = newRun(); ai.run.t0 = G.t; ai.ended = false; ai.endT = 0;
        event('다시 출격 (' + (G.aiRuns.length + 1) + '판째) — 장착: ' + G.loadout.map((id) => G.SKILLS[id].short).join(' · '), '#9ff0ff');
      }
      return;
    }
    if (G.state !== 'playing') return;

    const p = G.player, run = ai.run;
    const g = goal();

    // 1) 피할 것
    const th = threats(p, 0.6);
    let ax = 0, ay = 0, danger = 0;
    for (const t of th) {
      const w = 1 / (t.tc + 0.12);
      const l = Math.hypot(t.cx, t.cy) || 1;
      ax -= (t.cx / l) * w; ay -= (t.cy / l) * w; danger += w;
    }
    for (const e of G.enemies) {   // 공중 적·보스에 너무 붙지 않기
      if (e.dead || e.ground) continue;
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy), keep = e.r + (e.type === 'boss' ? 160 : 60);
      if (d < keep) { ax += (dx / d) * (keep - d) / 20; ay += (dy / d) * (keep - d) / 20; danger += 1; }
    }
    const homing = G.emissiles.filter((m) => !m.dead && m.homing && !m.decoy);
    const nearMsl = nearest(homing, p.x, p.y);
    const mslD = nearMsl ? U.dist(nearMsl.x, nearMsl.y, p.x, p.y) : Infinity;

    // 2) 롤: 탄이 곧 닿거나 미사일이 바짝 붙으면 (저스트 회피 노림)
    const soon = th.some((t) => t.tc < 0.16 && t.d < C.player.hitR + t.r + 3);
    if (p.rollCd <= 0 && (soon || mslD < 70)) { G.roll(); run.rolls++; }

    // 3) 목표로 가는 방향
    let gx = 0, gy = 0;
    ai.target = null;
    if (g) {
      const dx = g.x - p.x, dy = g.y - p.y, d = Math.hypot(dx, dy) || 1;
      const pref = g.type === 'boss' ? 380 : g.ground ? 150 : 220;
      const k = U.clamp((d - pref) / 150, -1, 1);
      gx = (dx / d) * k; gy = (dy / d) * k;
      if (g.type === 'boss') { gx += (-dy / d) * 0.7; gy += (dx / d) * 0.7; }   // 보스는 돌면서
      run.intent = g.type === 'hive' ? '둥지로' : g.type === 'boss' ? '보스 주위를 돌며 공격' : '가까운 적 처리';
      // 막힘 감지: 같은 목표에 15초 동안 50 이상 가까워지지 못함
      if (run.goalId !== g) { run.goalId = g; run.goalBest = d; run.goalSince = G.t; run.stuckWarned = false; }
      if (d < run.goalBest - 50) { run.goalBest = d; run.goalSince = G.t; }
      if (!run.stuckWarned && G.t - run.goalSince > 15 && d > pref + 120) {
        run.stuckWarned = true; event('막힘: ' + (g.type === 'hive' ? '둥지' : SRC_NAME[g.type] || g.type) + '에 15초째 다가가지 못함 (거리 ' + Math.round(d) + ')', '#ffd43b');
      }
    } else run.intent = '목표 없음';
    // 위험하지 않으면 근처 경험치 줍기
    if (danger < 2) {
      const gem = nearest(G.gems, p.x, p.y, (o) => U.dist(o.x, o.y, p.x, p.y) < 260);
      if (gem) { const dx = gem.x - p.x, dy = gem.y - p.y, d = Math.hypot(dx, dy) || 1; gx += (dx / d) * 0.6; gy += (dy / d) * 0.6; }
    }
    if (danger > 3) run.intent = '탄 피하는 중';
    let mx = gx + ax * 0.5, my = gy + ay * 0.5;
    const ml = Math.hypot(mx, my);
    I.move = ml > 0.15 ? { x: mx / Math.max(1, ml), y: my / Math.max(1, ml) } : null;
    I.boost = !!g && U.dist(g.x, g.y, p.x, p.y) > 700 && danger < 1 && p.boost > 1;

    // 4) 조준: 레이저를 모으는 중이면 그 대상, 아니면 가까운 공중 적(앞질러), 없으면 목표
    const air = nearest(G.enemies, p.x, p.y, (e) => !e.ground && U.dist(e.x, e.y, p.x, p.y) < 750);
    let aimT = ai.beamHold && ai.beamTarget && !ai.beamTarget.dead ? ai.beamTarget : air || g;
    if (aimT) {
      const sp = (C.enemy[aimT.type] && C.enemy[aimT.type].speed) || 0, tt = U.dist(aimT.x, aimT.y, p.x, p.y) / C.gun.speed;
      I.aim = { x: aimT.x + Math.cos(aimT.a || 0) * sp * tt, y: aimT.y + Math.sin(aimT.a || 0) * sp * tt };
      ai.target = aimT;
    }

    // 5) 수동 스킬
    let s;
    if (p.counterT > 0) { s = slotOf('missile'); tap(s >= 0 ? s : 0); use('반격'); }
    s = slotOf('missile');
    ai.mslWait = (ai.mslWait || 0) - dt;
    if (s >= 0 && p.mslLock && p.msl > 1 && ai.mslWait <= 0) { tap(s); use('missile'); ai.mslWait = 0.5; }
    s = slotOf('bomb');
    if (s >= 0 && p.bombT <= 0) {
      const bt = G.bombTarget(), R = C.bomb.radius * p.mods.bombRadius;
      if (G.enemies.some((e) => !e.dead && e.ground && U.dist(e.x, e.y, bt.x, bt.y) < R + e.r * 0.6)) { tap(s); use('bomb'); }
    }
    s = slotOf('emp');
    if (s >= 0 && p.emp >= C.emp.cost) {
      let near = 0; for (const b of G.ebullets) if (!b.dead && U.dist(b.x, b.y, p.x, p.y) < 200) near++;
      if (near >= 10 || (near >= 4 && p.hp < p.maxHp * 0.4) || mslD < 150) { tap(s); use('emp'); event('EMP 사용 (주변 탄 ' + near + '발)', '#7dfcff'); }
    }
    s = slotOf('flare');
    if (s >= 0 && p.flares > 0 && mslD < 420 && !G.flares.length) { tap(s); use('flare'); }
    s = slotOf('beam');
    if (s >= 0) {
      if (!ai.beamHold && p.beamCd <= 0 && !p.beamFire) {
        const big = (G.boss && !G.boss.dead && U.dist(G.boss.x, G.boss.y, p.x, p.y) < C.beam.len) ? G.boss
          : nearest(G.enemies, p.x, p.y, (e) => e.type === 'hive' && U.dist(e.x, e.y, p.x, p.y) < 600);
        let crowd = 0; for (const e of G.enemies) if (!e.dead && U.dist(e.x, e.y, p.x, p.y) < 600) crowd++;
        const t = big || (crowd >= 4 ? air : null);
        if (t) { G.skillDown(s); ai.beamHold = true; ai.beamTarget = t; }
      } else if (ai.beamHold) {
        const t = ai.beamTarget, off = t && !t.dead ? Math.abs(U.angDiff(p.a, Math.atan2(t.y - p.y, t.x - p.x))) : 9;
        if (!p.beamOn) { ai.beamHold = false; }
        else if (p.beamFull && off < 0.12) { G.skillUp(s); ai.beamHold = false; use('beam'); }
        else if (!t || t.dead) { G.skillUp(s); ai.beamHold = false; }
      }
    }
  };

  // 레벨업 카드: 장착한 수동 스킬과 자동 파츠를 우선, HP 가 낮으면 회복
  function pickCard() {
    const p = G.player;
    let best = 0, bs = -1;
    G.choices.forEach((c, i) => {
      let sc = c.skill ? 3 : c.tag === '자동' ? 2.5 : c.tag === '수동' ? 2 : 1;
      if ((c.id === 'heal' || c.id === 'hull') && p.hp < p.maxHp * 0.5) sc = 4;
      sc += Math.random() * 0.8;
      if (sc > bs) { bs = sc; best = i; }
    });
    event('레벨 ' + p.level + ': ' + G.choices[best].name, '#c8dafc');
    G.choose(best);
  }

  function finishRun() {
    const r = G.ai.run, p = G.player;
    const rec = {
      n: G.aiRuns.length + 1, result: G.state === 'clear' ? '클리어' : '격추',
      time: G.t - r.t0, level: p.level, kills: r.kills, hives: G.hivesTotal - G.hivesLeft, hivesTotal: G.hivesTotal,
      cause: r.cause || '', dmg: Math.round(r.dmgTaken), hurtBy: r.hurtBy, uses: r.uses, rolls: r.rolls, perfects: p.perfects,
      loadout: G.loadout.map((id) => G.SKILLS[id].short).join(' · '),
      stuck: r.events.filter((e) => e.s.startsWith('막힘')).length
    };
    G.aiRuns.push(rec);
    if (G.aiRuns.length > 8) G.aiRuns.shift();
    event((rec.result === '클리어' ? '클리어 ' : '격추 ') + mmss(rec.time) + ' · Lv ' + rec.level + ' · 둥지 ' + rec.hives + '/' + rec.hivesTotal, rec.result === '클리어' ? '#8cf5a0' : '#ff8a99');
  }

  // ---------------------------------------------------------------- 화면 (render.js 가 HUD 위에 그림)
  G.drawAI = function (ctx, w, h, font) {
    const ai = G.ai;
    if (!ai) return;
    const p = G.player, run = ai.run;
    const x = w - 330, y = 12, W = 318;
    const top = Object.entries(run.hurtBy).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const ev = run.events.slice(-7);
    const H = 84 + top.length * 15 + ev.length * 15 + (G.aiRuns.length ? 20 : 0);
    ctx.fillStyle = 'rgba(8,16,32,0.82)'; ctx.fillRect(x, y, W, H);
    ctx.strokeStyle = 'rgba(159,240,255,0.5)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, W - 1, H - 1);
    const line = (s, yy, col, size, weight) => { ctx.font = (weight || 600) + ' ' + (size || 12) + 'px ' + font; ctx.textAlign = 'left'; ctx.fillStyle = col || '#dfe8ff'; ctx.fillText(s, x + 10, yy); };
    let yy = y + 20;
    line('AI 관전 · ×' + G.aiSpeed + '   (O 직접 조종 · - / = 배속)', yy, '#9ff0ff', 12, 800); yy += 18;
    line('판단: ' + (run.intent || '-'), yy, '#ffffff'); yy += 16;
    line('피격 ' + run.hits + '회 · 받은 피해 ' + Math.round(run.dmgTaken) + ' · 롤 ' + run.rolls + ' · 저스트 ' + p.perfects, yy, '#c8dafc'); yy += 16;
    if (top.length) { line('많이 맞은 것', yy, '#8a9cc0', 11); yy += 15; for (const [k, v] of top) { line('  ' + k + '  ' + Math.round(v), yy, '#ffb27a', 11); yy += 15; } }
    for (const e of ev) { line(mmss(e.t) + '  ' + e.s, yy, e.col, 11); yy += 15; }
    if (G.aiRuns.length) {
      const cl = G.aiRuns.filter((r) => r.result === '클리어').length;
      line('지난 ' + G.aiRuns.length + '판: 클리어 ' + cl + ' · 격추 ' + (G.aiRuns.length - cl) + ' (일시정지 화면에서 자세히)', yy + 4, '#8a9cc0', 11);
    }
  };
  // 월드 위: AI 가 노리는 대상 표시
  G.drawAIWorld = function (ctx) {
    const ai = G.ai;
    if (!ai || !ai.target || ai.target.dead || G.state !== 'playing') return;
    const t = ai.target, p = G.player;
    ctx.strokeStyle = 'rgba(159,240,255,0.35)'; ctx.lineWidth = 1; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(159,240,255,0.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(t.x, t.y, (t.r || 10) + 12, 0, Math.PI * 2); ctx.stroke();
  };
  // 일시정지 화면에 붙일 판별 기록 표
  G.aiReport = function () {
    if (!G.aiRuns.length) return '';
    const rows = G.aiRuns.map((r) => {
      const top = Object.entries(r.hurtBy).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => k + ' ' + Math.round(v)).join(', ');
      return '<tr><td>' + r.n + '</td><td class="' + (r.result === '클리어' ? 'good' : 'bad') + '">' + r.result + '</td><td>' + mmss(r.time) + '</td><td>' + r.level + '</td><td>' + r.hives + '/' + r.hivesTotal +
        '</td><td>' + r.dmg + '</td><td>' + (top || '-') + '</td><td>' + (r.cause || '-') + '</td><td>' + (r.stuck || 0) + '</td><td class="lo">' + r.loadout + '</td></tr>';
    }).join('');
    return '<table class="airep"><tr><th>판</th><th>결과</th><th>시간</th><th>Lv</th><th>둥지</th><th>받은 피해</th><th>많이 맞은 것</th><th>마지막 피격</th><th>막힘</th><th>장착</th></tr>' + rows + '</table>';
  };
})();
