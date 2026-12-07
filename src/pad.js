// 엑스박스 게임패드 (브라우저 Gamepad API, 표준 배치)
// 전투: 왼쪽 스틱 이동 · 오른쪽 스틱 기수 방향 · LT / RT / LB / RB 수동 스킬 4칸 · R3 롤 · L3 부스터(한 번 누르면 켜짐)
// 메뉴: ≡ 일시정지 · ⧉ 테스트 모드 · 방향 패드/왼쪽 스틱으로 버튼 고르기 · A 확인 · B 뒤로
// 전투 중 방향 패드: ← → 기체 디자인 · ↑ 기관포 자동 조준 · ↓ 폭탄 자동 조준
// 키보드·마우스와 패드 중 마지막에 만진 쪽이 G.device ('kbm' | 'pad') 가 됩니다.
(function () {
  'use strict';
  const G = window.G, R = window.R, C = window.CFG;
  const I = G.input;
  const cv = document.getElementById('game'), ov = document.getElementById('overlay');

  // 표준 배치 버튼 번호
  const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const SLOT_BTN = [6, 7, 4, 5];   // 스킬 칸 0~3 = LT, RT, LB, RB
  const DEAD_MOVE = 0.2, DEAD_AIM = 0.2, TRIG = 0.5, NAV = 0.6;

  G.device = 'kbm';
  // 오른쪽 스틱 조준 방식 (Y 버튼으로 바꿈, 저장됨)
  //  cursor:   스틱이 보이지 않는 커서를 움직이고 기수가 그 커서를 따라감. 살짝 밀면 조금만 돎 (마우스와 같은 느낌)
  //  turn:     스틱을 좌우로 민 만큼의 속도로 기수가 돎. 놓으면 그 자리에서 멈춤
  //  absolute: 스틱이 가리키는 방향으로 기수가 끝까지 돎 (일반적인 트윈스틱)
  const AIM_MODES = ['cursor', 'turn', 'absolute'];
  const AIM_NAMES = { cursor: '커서 이동', turn: '좌우 회전', absolute: '스틱 방향' };
  G.padAimMode = 'cursor';
  try { const v = localStorage.getItem('ace.padAim'); if (AIM_MODES.includes(v)) G.padAimMode = v; } catch (e) { /* 저장 안 되는 환경 */ }
  G.padAimName = () => AIM_NAMES[G.padAimMode];
  const CUR_SPEED = 1200, CUR_MAX = 420, CUR_MIN = 60;   // 커서 이동: 최고 속도(초당), 기체에서 최대·최소 거리
  let cur = null;   // 커서 방식에서 기체 기준 커서 위치
  let l3Boost = false;   // L3 로 켠 부스터: 이동을 멈추거나, 연료가 바닥나거나, L3 를 다시 누르면 꺼짐
  // 브라우저가 이 페이지(다른 페이지 안에 든 iframe 등)에 패드 입력을 막았는지
  G.padBlocked = (function () {
    try {
      const pol = document.permissionsPolicy || document.featurePolicy;
      if (pol && pol.allowsFeature && !pol.allowsFeature('gamepad')) return true;
      if (navigator.getGamepads) navigator.getGamepads();
      return !navigator.getGamepads;
    } catch (e) { return true; }
  })();
  G.padSeen = false;   // 이 페이지에서 패드를 한 번이라도 인식했는지
  let prev = [], aimDir = null, navT = 0, navIx = 0, navFirst = null, navState = null, navCount = 0, pulseT = 0;

  // 스틱 값에서 중앙 데드존을 빼고 0~1 로 다시 펼침
  function stick(x, y, dead) {
    const l = Math.hypot(x, y);
    if (l < dead) return null;
    const k = Math.min(1, (l - dead) / (1 - dead)) / l;
    return { x: x * k, y: y * k, l: Math.min(1, (l - dead) / (1 - dead)) };
  }

  function getPad() {
    let pads;
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return null; }   // 다른 페이지 안(iframe)에서 막혀 있을 수 있음
    for (const p of pads || []) if (p && p.connected) return p;
    return null;
  }

  function setDevice(d) {
    if (G.device === d) return;
    G.device = d;
    cv.style.cursor = d === 'pad' ? 'none' : '';
    if (d === 'kbm') {
      I.move = null; I.aim = null; I.boost = false; I.bomb = false;
    } else {
      aimDir = G.player ? { x: Math.cos(G.player.a), y: Math.sin(G.player.a) } : { x: 1, y: 0 };
      cur = null;
    }
  }
  // 키보드·마우스를 만지면 그쪽으로 돌아감
  window.addEventListener('keydown', () => setDevice('kbm'), true);
  cv.addEventListener('mousemove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) setDevice('kbm'); });
  cv.addEventListener('mousedown', () => setDevice('kbm'));

  // 진동 (지원하는 브라우저·패드에서만)
  G.rumble = function (strong, weak, ms) {
    if (G.device !== 'pad') return;
    const p = getPad(), act = p && p.vibrationActuator;
    if (!act || !act.playEffect) return;
    try { act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch (e) { /* 무시 */ }
  };

  // ---------------------------------------------------------------- 메뉴 (오버레이 버튼 고르기)
  function navButtons() { return Array.from(ov.querySelectorAll('button')); }
  function markNav() {
    const bs = navButtons();
    if (!bs.length) return bs;
    // 다른 화면으로 바뀌면 첫 버튼부터. 같은 화면이 다시 그려진 것(장착 화면에서 스킬을 넣은 뒤 등)이면 자리 유지
    if (bs[0] !== navFirst) { if (G.state !== navState || bs.length !== navCount) navIx = 0; navFirst = bs[0]; navState = G.state; navCount = bs.length; }
    navIx = Math.max(0, Math.min(bs.length - 1, navIx));
    bs.forEach((b, i) => b.classList.toggle('padsel', G.device === 'pad' && i === navIx));
    return bs;
  }
  // 방향 고르기: 누른 방향에 있는 버튼 중 가장 가까운 것으로 (화면 배치 기준)
  function navMove(dx, dy) {
    const bs = markNav();
    if (!bs.length) return;
    const r0 = bs[navIx].getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    let best = -1, bd = Infinity;
    bs.forEach((b, i) => {
      if (i === navIx) return;
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2 - cx, y = r.top + r.height / 2 - cy;
      const along = x * dx + y * dy, side = Math.abs(x * dy - y * dx);
      if (along <= 4) return;
      const score = along + side * 2.5;
      if (score < bd) { bd = score; best = i; }
    });
    if (best < 0) return;   // 그쪽에 버튼이 없으면 그대로
    navIx = best; markNav(); G.sfx('ui');
  }

  function back() {
    if (G.state === 'paused') G.state = 'playing';
    else if (G.state === 'loadout') G.state = 'title';
    else if (G.state === 'dead' || G.state === 'clear') G.exitTest();
  }
  function menu() {
    if (G.state === 'playing') { G.state = 'paused'; G.pauseWhy = 'key'; }
    else if (G.state === 'paused') G.state = 'playing';
    else if (G.state === 'title') G.openLoadout();
    else if (G.state === 'loadout') G.launch();
  }
  function view() {
    if (G.state === 'title') G.startTest();
    else if (!G.test && (G.state === 'paused' || G.state === 'dead' || G.state === 'clear')) G.testFromGame();
  }

  // 오른쪽 스틱으로 기수 돌리기 (방식별)
  function aimWith(rs, p, dt) {
    const mode = G.padAimMode;
    if (mode === 'cursor') {
      if (!cur) cur = { x: Math.cos(p.a) * 250, y: Math.sin(p.a) * 250 };
      if (rs) {
        const v = CUR_SPEED * (0.3 * rs.l + 0.7 * rs.l * rs.l);   // 살짝 밀면 천천히, 끝까지 밀면 빠르게
        cur.x += (rs.x / rs.l) * v * dt; cur.y += (rs.y / rs.l) * v * dt;
        const d = Math.hypot(cur.x, cur.y);
        if (d > CUR_MAX) { cur.x *= CUR_MAX / d; cur.y *= CUR_MAX / d; }
        if (d < CUR_MIN && d > 0) { cur.x *= CUR_MIN / d; cur.y *= CUR_MIN / d; }   // 기체 위로 지나가며 휙 뒤집히지 않게
      }
      I.aim = { x: p.x + cur.x, y: p.y + cur.y };
    } else if (mode === 'turn') {
      // 좌우로 민 만큼 기수 앞쪽 옆에 목표를 둠: 많이 밀수록 빨리 돎, 놓으면 정면이라 멈춤
      const k = rs ? rs.x : 0, a = p.a + k * (C.player.aimFullDeg * Math.PI / 180);
      I.aim = k ? { x: p.x + Math.cos(a) * 300, y: p.y + Math.sin(a) * 300 } : null;
    } else {
      if (rs) aimDir = { x: rs.x / rs.l, y: rs.y / rs.l };
      if (aimDir) I.aim = { x: p.x + aimDir.x * 300, y: p.y + aimDir.y * 300 };
    }
  }
  G.padCursor = () => (G.device === 'pad' && G.padAimMode === 'cursor' && cur && G.player ? { x: G.player.x + cur.x, y: G.player.y + cur.y } : null);

  // ---------------------------------------------------------------- 매 프레임 (main.js 루프 맨 앞에서 부름)
  G.pollPad = function (dt) {
    const pad = getPad();
    if (!pad) { prev = []; return; }
    if (!G.padSeen) { G.padSeen = true; G.choiceVer++; }   // 시작 화면 안내 문구 갱신
    const val = (i) => (pad.buttons[i] ? pad.buttons[i].value : 0);
    const down = (i) => i === BTN.LT || i === BTN.RT ? val(i) > TRIG : !!(pad.buttons[i] && pad.buttons[i].pressed);
    const now = pad.buttons.map((_, i) => down(i)), was = prev;
    prev = now;
    const hit = (i) => now[i] && !was[i];
    const ax = pad.axes;
    const ls = stick(ax[0] || 0, ax[1] || 0, DEAD_MOVE), rs = stick(ax[2] || 0, ax[3] || 0, DEAD_AIM);

    // 패드를 만지면 패드 모드로
    if (ls || rs || now.some((b, i) => b && !was[i])) setDevice('pad');
    if (G.device !== 'pad') return;

    const p = G.player, playing = G.state === 'playing';

    if (playing && G.ai) {
      // AI 가 조종 중: 패드는 메뉴·일시정지만
    } else if (playing) {
      // 이동: 기울인 만큼 (아날로그)
      I.move = ls ? { x: ls.x, y: ls.y } : null;
      if (p) aimWith(rs, p, dt);
      if (hit(BTN.Y)) {
        G.padAimMode = AIM_MODES[(AIM_MODES.indexOf(G.padAimMode) + 1) % AIM_MODES.length];
        try { localStorage.setItem('ace.padAim', G.padAimMode); } catch (e) { /* 저장 안 되는 환경 */ }
        cur = null; aimDir = { x: Math.cos(p.a), y: Math.sin(p.a) };
        G.say('조준 방식: ' + G.padAimName(), 1.5); G.sfx('ui');
      }
      if (hit(BTN.L3)) l3Boost = !l3Boost;
      if (!ls || (p && p.boostOut)) l3Boost = false;
      I.boost = l3Boost;
      // 수동 스킬 4칸: 누를 때와 뗄 때 (차지 레이저는 떼는 순간 발사)
      SLOT_BTN.forEach((b, i) => { if (hit(b)) G.skillDown(i); else if (was[b] && !now[b]) G.skillUp(i); });
      if (hit(BTN.R3)) G.roll();
      if (hit(BTN.LEFT)) R.cycleSkin(-1);
      if (hit(BTN.RIGHT)) R.cycleSkin(1);
      if (hit(BTN.UP)) G.toggleOpt('gunAssist');
      if (hit(BTN.DOWN)) G.toggleOpt('bombAssist');

      // 적 유도 미사일이 쫓아오는 동안 약하게 두근두근
      pulseT -= dt;
      if (pulseT <= 0 && G.emissiles.some((m) => !m.dead && m.homing)) { G.rumble(0, 0.35, 70); pulseT = 0.55; }
    } else {
      I.move = null; I.boost = false; l3Boost = false;
      if (was.length) SLOT_BTN.forEach((b, i) => { if (was[b] && !now[b]) G.skillUp(i); });
      // 메뉴 고르기: 방향 패드 또는 왼쪽 스틱 (누르고 있으면 천천히 반복)
      let ndx = 0, ndy = 0;
      if (hit(BTN.UP)) ndy = -1; else if (hit(BTN.DOWN)) ndy = 1; else if (hit(BTN.LEFT)) ndx = -1; else if (hit(BTN.RIGHT)) ndx = 1;
      const sx = ax[0] || 0, sy = ax[1] || 0;
      if (Math.max(Math.abs(sx), Math.abs(sy)) > NAV) {
        navT -= dt;
        if (navT <= 0) { if (Math.abs(sx) > Math.abs(sy)) ndx = sx > 0 ? 1 : -1; else ndy = sy > 0 ? 1 : -1; navT = 0.28; }
      } else navT = 0;
      if (ndx || ndy) navMove(ndx, ndy);
      const bs = markNav();
      if (hit(BTN.A) && bs[navIx]) bs[navIx].click();
      else if (hit(BTN.B)) back();
    }

    if (hit(BTN.MENU)) menu();
    if (hit(BTN.VIEW)) view();
  };

  // 메뉴 화면이 다시 그려져도 선택 표시가 남도록
  new MutationObserver(() => { if (G.device === 'pad') markNav(); }).observe(ov, { childList: true });
  window.addEventListener('gamepadconnected', () => { /* 버튼을 누르는 순간 패드 모드로 바뀜 */ });
})();
