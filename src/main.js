// 입력, 화면 크기, 메인 루프, 오버레이(시작/레벨업/결과) 화면
(function () {
  'use strict';
  const G = window.G, R = window.R, C = window.CFG;
  const cv = document.getElementById('game'), ctx = cv.getContext('2d'), ov = document.getElementById('overlay');
  const I = G.input;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();   // 테스트 모드에서는 오른쪽 패널만큼 좁아짐
    const w = r.width || window.innerWidth, h = r.height || window.innerHeight;
    cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
    G.view = { w: cv.width, h: cv.height, dpr, zoom: Math.min(cv.height / C.view.height, cv.width / 1040) };
  }
  window.addEventListener('resize', resize);

  // ---------------------------------------------------------------- 입력
  // 마우스 커서가 방향을 맡습니다 (기수가 커서 쪽으로 돎). 커서가 캔버스를 벗어나면 선회 없음
  cv.addEventListener('mousemove', (e) => {
    const r = cv.getBoundingClientRect();
    G.mouse.sx = (e.clientX - r.left) * G.view.dpr; G.mouse.sy = (e.clientY - r.top) * G.view.dpr; G.mouse.has = true;
  });
  cv.addEventListener('mouseleave', () => { G.mouse.has = false; });
  // 게임이 다른 페이지 안(iframe)에 들어 있으면 클릭해야 키보드 입력이 게임으로 옵니다.
  // 클릭의 기본 동작(포커스 이동)을 막지 않고, 캔버스에 직접 포커스를 줍니다.
  function focusGame() {
    try { window.focus(); cv.focus({ preventScroll: true }); } catch (err) { /* 무시 */ }
  }
  G.focusGame = focusGame;
  cv.addEventListener('mousedown', (e) => {
    focusGame();
    // 좌클릭 = 1번 칸(Q), 우클릭 = 2번 칸(E). 기관포가 자동이 아니면 좌클릭은 기관포
    if (e.button === 0) { if (C.gun.auto) G.skillDown(0); else I.gun = true; }
    if (e.button === 2) G.skillDown(1);
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) { I.gun = false; G.skillUp(0); }
    if (e.button === 2) G.skillUp(1);
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('blur', () => { I.gun = I.bomb = I.boost = I.up = I.down = I.left = I.right = false; G.skillReleaseAll(); });

  function setKey(code, down) {
    switch (code) {
      case 'KeyW': case 'ArrowUp': I.up = down; return true;
      case 'KeyA': case 'ArrowLeft': I.left = down; return true;
      case 'KeyS': case 'ArrowDown': I.down = down; return true;
      case 'KeyD': case 'ArrowRight': I.right = down; return true;
      case 'ShiftLeft': case 'ShiftRight': I.boost = down; return true;
      case 'KeyJ': I.gun = down; return true;
    }
    return false;
  }
  // 수동 스킬 4칸: Q(L) / E(K) / F / C
  const SLOT_OF = { KeyQ: 0, KeyL: 0, KeyE: 1, KeyK: 1, KeyF: 2, KeyC: 3 };

  window.addEventListener('keydown', (e) => {
    if (setKey(e.code, true)) { e.preventDefault(); return; }
    if (e.repeat) return;
    if (G.state === 'loadout') { loadoutKey(e.code); return; }
    if (SLOT_OF[e.code] !== undefined) { G.skillDown(SLOT_OF[e.code]); return; }
    switch (e.code) {
      case 'Space': e.preventDefault(); G.roll(); break;
      case 'KeyG': G.toggleOpt('gunAssist'); break;
      case 'KeyB': G.toggleOpt('bombAssist'); break;
      case 'KeyM': G.toggleSound(); break;
      case 'KeyV': R.togglePixel(); break;
      case 'KeyO': if (G.state === 'title') G.openLoadout(true); else G.aiToggle(); break;
      case 'Minus': case 'NumpadSubtract': if (G.ai) G.aiSetSpeed(-1); break;
      case 'Equal': case 'NumpadAdd': if (G.ai) G.aiSetSpeed(1); break;
      case 'BracketLeft': R.cycleSkin(-1); break;
      case 'BracketRight': R.cycleSkin(1); break;
      case 'Digit1': case 'Numpad1': G.choose(0); break;
      case 'Digit2': case 'Numpad2': G.choose(1); break;
      case 'Digit3': case 'Numpad3': G.choose(2); break;
      case 'Enter': if (G.state === 'title') G.openLoadout(); break;
      case 'KeyT':
        if (G.state === 'title') G.startTest();
        else if (!G.test && (G.state === 'paused' || G.state === 'dead' || G.state === 'clear')) G.testFromGame();
        break;
      case 'KeyR':
        if (G.state === 'dead' || G.state === 'clear') { if (G.test) G.startTest(); else G.openLoadout(); }
        break;
      case 'KeyP': case 'Escape':
        if (G.state === 'playing') { G.state = 'paused'; G.pauseWhy = 'key'; }
        else if (G.state === 'paused') G.state = 'playing';
        break;
    }
  });
  window.addEventListener('keyup', (e) => { setKey(e.code, false); if (SLOT_OF[e.code] !== undefined) G.skillUp(SLOT_OF[e.code]); });

  // 출격 전 장착 화면 키: 1~4 로 칸 바꾸기, Enter 출격, Esc 뒤로
  function loadoutKey(code) {
    const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[code];
    if (n !== undefined) G.selectSlot(n);
    else if (code === 'Enter') G.launch();
    else if (code === 'KeyR') G.randomLoadout();
    else if (code === 'Escape') G.state = 'title';
  }
  // forAI: AI 관전으로 출격할 장착 화면
  G.openLoadout = function (forAI) { G.test = null; G.loadoutSel = 0; G.loadoutForAI = !!forAI; G.state = 'loadout'; G.choiceVer++; };
  // 장착 화면의 출격 버튼: 직접 플레이 또는 AI 관전
  G.launch = function () { if (G.loadoutForAI) G.aiStart(true); else G.start(); };

  // ---------------------------------------------------------------- 오버레이
  const mmss = (t) => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  function stats() {
    const p = G.player;
    return '<div class="stats">' +
      '<span>시간 <b>' + mmss(G.t) + '</b></span>' +
      '<span>레벨 <b>' + p.level + '</b></span>' +
      '<span>격추 <b>' + p.kills + '</b></span>' +
      '<span>저스트 회피 <b>' + p.perfects + '</b></span>' +
      '<span>둥지 <b>' + (G.hivesTotal - G.hivesLeft) + ' / ' + G.hivesTotal + '</b></span></div>';
  }

  // 패드 인식 상태 안내
  function padNote() {
    if (G.padSeen) return '<br><b class="good">패드 연결됨</b>';
    if (G.padBlocked) return '<br><b class="bad">이 화면에서는 브라우저가 패드 입력을 막고 있습니다. 게임 파일(AceSurvivors.html)을 내려받아 직접 열어 주세요.</b>';
    return '<br><span class="hint">패드가 안 잡히면 이 화면을 한 번 클릭한 뒤 패드 버튼을 아무거나 눌러 주세요.</span>';
  }

  const screens = {
    title: () =>
      '<div class="panel title"><h1>ACE SURVIVORS</h1><p class="sub">프로토타입 · 스테이지 1</p>' +
      '<p class="goal">둥지 5개를 모두 파괴하면 모체가 나타납니다. 모체를 격추하면 클리어.</p>' +
      '<table class="keys">' +
      '<tr><th>이동</th><td>W 위 · A 왼쪽 · S 아래 · D 오른쪽 (화면 기준, 기수 방향과 상관없음). 키를 떼면 기수 쪽으로 아주 느리게 떠감</td></tr>' +
      '<tr><th>방향</th><td>마우스 — 기수가 커서 쪽으로 돎 (조준)</td></tr>' +
      '<tr><th>기관포</th><td>자동 발사 — 공중 적 전용. G 키로 자동 조준(기수 좌우 10도 안의 적) 켜기/끄기</td></tr>' +
      '<tr><th>수동 스킬 4칸</th><td>Q·좌클릭 / E·우클릭 / F / C (패드 LT / RT / LB / RB) — 출격 전에 5개 중 4개를 골라 끼움</td></tr>' +
      '<tr><th>폭탄 조준</th><td>B 키로 폭탄 자동 조준(조준점 근처 적 위로 낙하) 켜기/끄기</td></tr>' +
      '<tr><th>롤</th><td>Space — 무적 회피. 탄이 스치는 순간 쓰면 슬로모션 + 미사일 버튼으로 무료 3연발 반격</td></tr>' +
      '<tr><th>부스터</th><td>Shift 유지 — 누른 방향으로 더 빠르게, 선회는 둔해짐. 연료(최대 2초)를 쓰고 놓으면 다시 참</td></tr>' +
      '<tr><th>기체 모양</th><td>[ 또는 ] — 디자인 바꾸기 (성능은 같음)</td></tr>' +
      '<tr><th>일시정지 · 소리</th><td>P 일시정지 · M 소리 켜기/끄기 (임시 합성음)</td></tr>' +
      '<tr><th>엑스박스 패드</th><td>왼쪽 스틱 이동 · 오른쪽 스틱 방향 · LT / RT / LB / RB 수동 스킬 4칸 · R3 롤 · L3 부스터(한 번 누르면 켜짐) · Y 조준 방식 · ≡ 일시정지 · ⧉ 테스트 모드<br>방향 패드 ← → 기체 모양 · ↑ 기관포 자동 조준 · ↓ 폭탄 자동 조준 · 메뉴는 방향 패드로 고르고 A 확인, B 뒤로' +
      padNote() + '</td></tr></table>' +
      '<div class="btns"><button class="btn" data-act="loadout">출격 (Enter · A)</button>' +
      '<button class="btn alt" data-act="test">테스트 모드 (T)</button>' +
      '<button class="btn ghost" data-act="ai">AI 관전 (O)</button></div>' +
      '<p class="hint">테스트 모드: 카드를 마음대로 붙이고 적을 불러내 기술을 바로 시험해 보는 연습장 · AI 관전: 지금 장착한 스킬로 AI 가 대신 플레이하고 문제점을 기록</p></div>',
    loadout: () => {
      const keys = G.SLOT_KEYS[G.device === 'pad' ? 'pad' : 'kbm'], sel = G.loadoutSel;
      return '<div class="panel wide"><h2>스킬 장착' + (G.loadoutForAI ? ' · AI 관전' : '') + '</h2><p class="goal"><b>1.</b> 위에서 칸을 고르고 &nbsp;<b>2.</b> 아래에서 넣을 스킬을 고르세요.' +
        ' 다른 칸에 있던 스킬을 넣으면 두 칸이 서로 바뀝니다.<br>레벨업 카드에는 장착한 스킬의 강화만 나옵니다.</p>' +
        '<div class="slots">' + G.loadout.map((id, i) => {
          const S = G.SKILLS[id];
          return '<button class="slot' + (i === sel ? ' sel' : '') + '" data-slot="' + i + '" style="--c:' + S.color + '">' +
            '<span class="key">' + keys[i] + '</span><strong>' + S.name + '</strong>' +
            (i === sel ? '<span class="here">▼ 여기에 넣을 스킬을 고르세요</span>' : '<span class="next">이 칸 고르기</span>') + '</button>';
        }).join('') + '</div>' +
        '<div class="skills">' + G.SKILL_IDS.map((id) => {
          const S = G.SKILLS[id], at = G.loadout.indexOf(id);
          return '<button class="skill' + (at === sel ? ' cur' : '') + '" data-skill="' + id + '" style="--c:' + S.color + '">' +
            '<strong>' + S.name + '</strong><em>' + S.desc + '</em>' +
            '<span class="where">' + (at >= 0 ? keys[at] + ' 칸에 장착됨' : '장착 안 함') + '</span></button>';
        }).join('') + '</div>' +
        '<div class="btns"><button class="btn" data-act="start">' + (G.loadoutForAI ? 'AI 관전 시작' : '출격') + ' (Enter)</button>' +
        '<button class="btn alt" data-act="random">랜덤 장착 (R)</button>' +
        (G.loadoutForAI ? '<button class="btn ' + (G.aiRandomEach ? 'alt' : 'ghost') + '" data-act="ai-rand">매 판 랜덤: ' + (G.aiRandomEach ? '켬' : '끔') + '</button>' : '') +
        '<button class="btn ghost" data-act="title">뒤로 (Esc)</button></div>' +
        '<p class="hint">키보드: 1 · 2 · 3 · 4 로 칸 고르기, R 랜덤 · 패드: 방향 패드로 옮기고 A' + (G.loadoutForAI ? ' · 매 판 랜덤을 켜면 AI 가 다시 출격할 때마다 장착이 바뀜' : '') + '</p></div>';
    },
    levelup: () => {
      const p = G.player;
      return '<div class="panel wide"><h2>레벨 ' + p.level + ' — 강화 선택</h2><div class="cards">' +
        G.choices.map((c, i) => {
          const lv = p.cards[c.id] || 0;
          return '<button class="card tag-' + c.tag + '" data-card="' + i + '">' +
            '<span class="num">' + (i + 1) + '</span><span class="tag">' + c.tag + '</span>' +
            '<strong>' + c.name + '</strong><em>' + c.desc + '</em>' +
            '<span class="lv">' + (lv === 0 ? '신규' : 'Lv ' + lv + ' → ' + (lv + 1)) + '</span></button>';
        }).join('') + '</div><p class="hint">클릭 또는 숫자 키 1 · 2 · 3 · 패드는 ← → 로 고르고 A</p></div>';
    },
    paused: () => {
      const cards = G.cardSummary();
      return '<div class="panel' + (G.ai || G.aiRuns.length ? ' wide' : '') + '"><h2>일시정지' + (G.test ? ' · 테스트 모드' : '') + (G.ai ? ' · AI 관전' : '') + '</h2>' +
        (G.pauseWhy === 'focus' ? '<p class="goal">키보드 입력이 게임 밖으로 나갔습니다.<br>빈 곳을 클릭하거나 계속하기를 누르면 이어집니다.</p>' : '') +
        (!G.test ? '<p class="cardsum">' + (cards ? '지금 카드: ' + cards : '아직 고른 카드가 없습니다') + '</p>' : '') +
        (G.ai || G.aiRuns.length ? '<h3 class="sub">AI 관전 기록</h3>' + (G.aiReport() || '<p class="hint">아직 끝난 판이 없습니다</p>') : '') +
        '<div class="btns col"><button class="btn" data-act="resume">계속하기 (P)</button>' +
        (G.ai ? '<button class="btn alt" data-act="ai-off">AI 끄고 직접 조종 (O)</button>' : '') +
        (!G.test ? '<button class="btn alt" data-act="test-carry">테스트 모드로 — 지금 카드 그대로 (T)</button>' : '') +
        '<button class="btn ghost" data-act="title">시작 화면으로</button></div></div>';
    },
    dead: () => G.test
      ? '<div class="panel"><h2 class="bad">격추됨</h2><p class="goal">테스트 모드에서 무적을 꺼 둔 상태였습니다.</p>' +
        '<button class="btn" data-act="test">테스트 다시 시작 (R)</button></div>'
      : '<div class="panel"><h2 class="bad">격추됨</h2>' + stats() + resultButtons('다시 출격'),
    clear: () => '<div class="panel"><h2 class="good">스테이지 클리어</h2>' + stats() + resultButtons('다시 하기')
  };

  // 결과 화면 버튼: 다시 하기 + 이 카드로 테스트 + 시작 화면
  function resultButtons(again) {
    const cards = G.cardSummary();
    return (G.ai ? '<p class="goal">AI 관전 중 — 3초 뒤 다시 출격합니다 (O 로 끄기)</p>' : '') + (cards ? '<p class="cardsum">카드: ' + cards + '</p>' : '') +
      '<div class="btns col"><button class="btn" data-act="loadout">' + again + ' (R)</button>' +
      (cards ? '<button class="btn alt" data-act="test-carry">이 카드 구성으로 테스트 (T)</button>' : '') +
      '<button class="btn ghost" data-act="title">시작 화면으로</button></div></div>';
  }

  ov.addEventListener('click', (e) => {
    focusGame();
    if (e.target.closest('button')) G.sfx('ui');
    const t = e.target.closest('[data-act],[data-card],[data-slot],[data-skill]');
    const act = t && t.dataset.act;
    if (act === 'start') G.launch();
    else if (act === 'loadout') G.openLoadout();
    else if (act === 'ai') G.openLoadout(true);
    else if (act === 'random') G.randomLoadout();
    else if (act === 'ai-rand') G.aiToggleRandom();
    else if (act === 'ai-off') { G.aiStop(); if (G.state === 'paused') G.state = 'playing'; }
    else if (t && t.dataset.slot !== undefined) G.selectSlot(Number(t.dataset.slot));
    else if (t && t.dataset.skill) G.putSkill(t.dataset.skill);
    else if (act === 'test') G.startTest();
    else if (act === 'test-carry') G.testFromGame();
    else if (act === 'title') G.exitTest();
    else if (act === 'resume') { if (G.state === 'paused') G.state = 'playing'; }
    else if (t && t.dataset.card !== undefined) G.choose(Number(t.dataset.card));
    else if (G.state === 'paused') G.state = 'playing';   // 일시정지 화면은 빈 곳을 눌러도 계속
  });

  let shown = '';
  function syncOverlay() {
    const key = G.state + ':' + G.choiceVer + ':' + (G.state === 'paused' ? G.pauseWhy : '');
    if (key === shown) return;
    shown = key;
    const make = screens[G.state];
    ov.innerHTML = make ? make() : '';
    ov.className = make ? 'on' : '';
    if (make) I.gun = I.bomb = false;
  }

  // ---------------------------------------------------------------- 루프
  // 테스트용: 실시간을 기다리지 않고 n프레임 진행
  G.step = (n, dt) => { for (let i = 0; i < n; i++) { if (G.ai) G.aiStep(dt); G.updateCamera(dt); G.update(dt); } };

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // 키보드 포커스를 잃으면(채팅창 등) 조작 불능 상태로 맞지 않도록 자동 일시정지
    // (패드로 할 때는 키보드 포커스와 상관없으므로 멈추지 않음)
    // (패드로 하거나 AI 가 조종 중일 때는 키보드 포커스와 상관없으므로 멈추지 않음)
    if (G.state === 'playing' && G.device !== 'pad' && !G.ai && !document.hasFocus()) { G.state = 'paused'; G.pauseWhy = 'focus'; }
    if (G.pollPad) G.pollPad(dt);
    // AI 관전 배속: 한 화면에 여러 단계 진행
    const n = G.ai ? G.aiSpeed : 1;
    for (let i = 0; i < n; i++) { if (G.ai) G.aiStep(dt); G.updateCamera(dt); G.update(dt); }
    R.draw(ctx);
    syncOverlay();
    requestAnimationFrame(frame);
  }

  resize();
  G.reset();
  requestAnimationFrame(frame);
})();
