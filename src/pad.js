// 엑스박스 게임패드 (브라우저 Gamepad API, 표준 배치)
// 전투: 왼쪽 스틱 이동 · 오른쪽 스틱 기수 방향 · LT 미사일 · RT 폭탄 · RB 롤 · LB 부스터(누르는 동안)
// 메뉴: ≡ 일시정지 · ⧉ 테스트 모드 · 방향 패드/왼쪽 스틱으로 버튼 고르기 · A 확인 · B 뒤로
// 전투 중 방향 패드: ← → 기체 디자인 · ↑ 기관포 자동 조준 · ↓ 폭탄 자동 조준
// 키보드·마우스와 패드 중 마지막에 만진 쪽이 G.device ('kbm' | 'pad') 가 됩니다.
(function () {
  'use strict';
  const G = window.G, R = window.R;
  const I = G.input;
  const cv = document.getElementById('game'), ov = document.getElementById('overlay');

  // 표준 배치 버튼 번호
  const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const DEAD_MOVE = 0.2, DEAD_AIM = 0.3, TRIG = 0.5, NAV = 0.6;

  G.device = 'kbm';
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
  let prev = [], aimDir = null, navT = 0, navIx = 0, navFirst = null, pulseT = 0;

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
    if (bs[0] !== navFirst) { navFirst = bs[0]; navIx = 0; }   // 화면이 바뀌면 첫 버튼부터
    navIx = Math.max(0, Math.min(bs.length - 1, navIx));
    bs.forEach((b, i) => b.classList.toggle('padsel', G.device === 'pad' && i === navIx));
    return bs;
  }
  function navMove(d) { const bs = markNav(); if (bs.length) { navIx = (navIx + d + bs.length) % bs.length; markNav(); G.sfx('ui'); } }

  function back() {
    if (G.state === 'paused') G.state = 'playing';
    else if (G.state === 'dead' || G.state === 'clear') G.exitTest();
  }
  function menu() {
    if (G.state === 'playing') { G.state = 'paused'; G.pauseWhy = 'key'; }
    else if (G.state === 'paused') G.state = 'playing';
    else if (G.state === 'title') G.start();
  }
  function view() {
    if (G.state === 'title') G.startTest();
    else if (!G.test && (G.state === 'paused' || G.state === 'dead' || G.state === 'clear')) G.testFromGame();
  }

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

    if (playing) {
      // 이동: 기울인 만큼 (아날로그)
      I.move = ls ? { x: ls.x, y: ls.y } : null;
      // 방향: 오른쪽 스틱 방향으로 기수를 돌림. 놓으면 마지막 방향 유지
      if (rs) aimDir = { x: rs.x / rs.l, y: rs.y / rs.l };
      if (p && aimDir) I.aim = { x: p.x + aimDir.x * 300, y: p.y + aimDir.y * 300 };
      I.boost = now[BTN.LB];
      I.bomb = now[BTN.RT];
      if (hit(BTN.RT)) I.bombTap = true;
      if (hit(BTN.LT)) G.fireMissile();
      if (hit(BTN.RB)) G.roll();
      if (hit(BTN.LEFT)) R.cycleSkin(-1);
      if (hit(BTN.RIGHT)) R.cycleSkin(1);
      if (hit(BTN.UP)) G.toggleOpt('gunAssist');
      if (hit(BTN.DOWN)) G.toggleOpt('bombAssist');

      // 적 유도 미사일이 쫓아오는 동안 약하게 두근두근
      pulseT -= dt;
      if (pulseT <= 0 && G.emissiles.some((m) => !m.dead && m.homing)) { G.rumble(0, 0.35, 70); pulseT = 0.55; }
    } else {
      I.move = null; I.boost = false; I.bomb = false;
      // 메뉴 고르기: 방향 패드 또는 왼쪽 스틱 (누르고 있으면 천천히 반복)
      let nd = 0;
      if (hit(BTN.UP) || hit(BTN.LEFT)) nd = -1;
      if (hit(BTN.DOWN) || hit(BTN.RIGHT)) nd = 1;
      const sx = ax[0] || 0, sy = ax[1] || 0, sv = Math.abs(sx) > Math.abs(sy) ? sx : sy;
      if (Math.abs(sv) > NAV) { navT -= dt; if (navT <= 0) { nd = sv > 0 ? 1 : -1; navT = 0.28; } } else navT = 0;
      if (nd) navMove(nd);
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
