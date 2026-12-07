// 테스트 모드 오른쪽 패널: 설정 토글, 적 소환, 카드 레벨 조절, 기술별 초당 피해량
(function () {
  'use strict';
  const G = window.G, Cards = window.Cards;
  const panel = document.getElementById('testpanel');

  const TOGGLES = [
    ['god', '무적', '맞아도 피해 없음'],
    ['freeze', '적 정지', '적이 움직이지도 쏘지도 않음'],
    ['immortal', '적 불사', '허수아비: 맞아도 죽지 않고 피해만 기록'],
    ['spawner', '적 자동 생성', '일반 게임처럼 공중 적이 계속 몰려옴'],
    ['xp', '경험치 획득', '켜면 적을 잡을 때 레벨업 카드가 뜸'],
    ['infMsl', '스킬 무한', '미사일·EMP 게이지·플레어가 줄지 않고 레이저 냉각 없음'],
    ['infBoost', '부스터 무한', '부스터 연료가 줄지 않음']
  ];
  const SPAWNS = [
    ['swarm', 1, '돌진형'], ['swarm', 5, '돌진형 ×5'],
    ['shooter', 1, '사격형'], ['shooter', 3, '사격형 ×3'],
    ['turret', 1, '포대'], ['turret', 3, '포대 ×3'],
    ['sam', 1, '지대공'], ['hive', 1, '둥지'],
    ['boss', 1, '보스 (모체)']
  ];
  const TAGS = ['수동', '자동', '기체'];

  function build() {
    let h = '<div class="tp-head"><b>테스트 모드</b><button data-tp="exit">나가기</button></div>';

    h += '<section><h4>설정</h4><div class="tp-grid">';
    for (const [k, name, tip] of TOGGLES) h += '<button class="tog" data-tog="' + k + '" title="' + tip + '">' + name + '</button>';
    h += '<button class="tog" data-opt="gunAssist" title="기수 좌우 10도 안의 공중 적을 기관포가 자동으로 겨냥 (G 키)">기관포 자동 조준</button>';
    h += '<button class="tog" data-opt="bombAssist" title="조준점 반경 130 안의 지상 적 위로 폭탄이 자동으로 떨어짐 (B 키)">폭탄 자동 조준</button>';
    h += '</div></section>';

    h += '<section><h4>장착 스킬 <small>누를 때마다 바뀜</small></h4><div class="tp-grid">';
    for (let i = 0; i < 4; i++) h += '<button data-slot="' + i + '"></button>';
    h += '</div></section>';

    h += '<section><h4>적 소환 <small>기수 앞에 나타남</small></h4><div class="tp-grid">';
    for (const [type, n, name] of SPAWNS) h += '<button data-spawn="' + type + '" data-n="' + n + '">' + name + '</button>';
    h += '</div><div class="tp-row"><button data-tp="clear">적·탄 모두 삭제</button><button data-tp="levelup">레벨업 카드 3택</button></div></section>';

    h += '<section><h4>초당 피해량 <small>최근 5초, 기술별</small></h4><div id="tp-dps"></div>' +
      '<div class="tp-row"><button data-tp="meter">측정 다시 시작</button></div></section>';

    h += '<section><h4>카드 <small>누르면 바로 적용</small></h4>' +
      '<div class="tp-row"><button data-tp="maxall">전부 최대</button><button data-tp="resetall">전부 0</button></div>';
    for (const tag of TAGS) {
      h += '<div class="tp-tag tag-' + tag + '">' + tag + '</div>';
      for (const d of Cards.defs.filter((x) => x.tag === tag)) {
        h += '<div class="tp-card" data-row="' + d.id + '"><span class="nm">' + d.name + '<small>' + d.desc + '</small></span>' +
          '<button data-dec="' + d.id + '" title="레벨 -1">−</button><span class="lv" data-lv="' + d.id + '"></span>' +
          '<button data-inc="' + d.id + '" title="레벨 +1">+</button></div>';
      }
    }
    h += '</section>';
    panel.innerHTML = h;
  }

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !G.test) return;
    const ds = b.dataset, cards = G.player.cards;
    if (ds.tog) G.test[ds.tog] = !G.test[ds.tog];
    else if (ds.opt) G.toggleOpt(ds.opt);
    else if (ds.slot !== undefined) { G.skillReleaseAll(); G.cycleSlot(Number(ds.slot), 1); }
    else if (ds.spawn) G.testSpawn(ds.spawn, Number(ds.n));
    else if (ds.inc) G.testSetCard(ds.inc, (cards[ds.inc] || 0) + 1);
    else if (ds.dec) G.testSetCard(ds.dec, (cards[ds.dec] || 0) - 1);
    else if (ds.tp === 'clear') G.testClear();
    else if (ds.tp === 'levelup') G.testLevelUp();
    else if (ds.tp === 'meter') G.testResetMeter();
    else if (ds.tp === 'maxall') G.testAllCards(true);
    else if (ds.tp === 'resetall') G.testAllCards(false);
    else if (ds.tp === 'exit') { G.exitTest(); sync(); return; }
    sync();
    // 버튼에 포커스가 남으면 Space(롤)가 버튼을 다시 누르므로, 키보드를 게임으로 돌려줌
    if (G.focusGame) G.focusGame();
  });

  function syncDps() {
    const el = document.getElementById('tp-dps'), rows = G.testDps();
    if (!rows.length) { el.innerHTML = '<p class="muted">적을 불러내고 공격하면 여기에 기술별 피해량이 나옵니다. 오래 재려면 "적 불사"와 "적 정지"를 켜세요.</p>'; return; }
    const top = rows[0].dps || 1;
    let total = 0, h = '';
    for (const r of rows) {
      total += r.dps;
      h += '<div class="tp-dps"><span>' + r.src + '</span><i style="width:' + Math.max(2, (r.dps / top) * 100) + '%"></i><b>' + r.dps.toFixed(1) + '</b></div>';
    }
    el.innerHTML = '<div class="tp-total">합계 <b>' + total.toFixed(1) + '</b> / 초</div>' + h;
  }

  function sync() {
    const on = !!G.test && G.state !== 'title';
    if (on !== document.body.classList.contains('testing')) {
      document.body.classList.toggle('testing', on);
      window.dispatchEvent(new Event('resize'));
    }
    if (!on) return;
    for (const b of panel.querySelectorAll('[data-tog]')) b.classList.toggle('on', !!G.test[b.dataset.tog]);
    for (const b of panel.querySelectorAll('[data-opt]')) b.classList.toggle('on', !!G.opt[b.dataset.opt]);
    const keys = G.SLOT_KEYS[G.device === 'pad' ? 'pad' : 'kbm'];
    for (const b of panel.querySelectorAll('[data-slot]')) {
      const i = Number(b.dataset.slot), txt = keys[i] + ' · ' + G.SKILLS[G.loadout[i]].short;
      if (b.textContent !== txt) b.textContent = txt;
    }
    for (const s of panel.querySelectorAll('[data-lv]')) {
      const d = Cards.defs.find((x) => x.id === s.dataset.lv), n = G.player.cards[d.id] || 0;
      s.textContent = n + '/' + d.max;
      s.parentElement.classList.toggle('has', n > 0);
    }
    syncDps();
  }

  build();
  setInterval(sync, 250);
  G.syncTestPanel = sync;
})();
