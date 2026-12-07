// 레벨업 카드. 태그: 수동(직접 쏘는 무기) / 자동(파츠) / 기체.
// apply(m, p): m = 플레이어 보정치(mods), p = 플레이어
// skill: 이 수동 스킬을 장착했을 때만 레벨업 카드에 나옴 (없으면 항상)
(function () {
  'use strict';

  const defs = [
    // 수동 무기
    { id: 'gunRate', tag: '수동', name: '기관포 연사', max: 5, desc: '기관포 연사 속도 +20%', apply: (m) => { m.gunRate *= 1.2; } },
    { id: 'gunDmg', tag: '수동', name: '철갑탄', max: 5, desc: '기관포 피해 +25% (1·3·5단계에서 탄 색이 바뀜)', apply: (m) => { m.gunDmg *= 1.25; } },
    { id: 'barrels', tag: '수동', name: '다연장 총열', max: 3, desc: '기관포 총열 +1', apply: (m) => { m.barrels += 1; } },
    { id: 'bombRadius', tag: '수동', skill: 'bomb', name: '대형 탄두', max: 4, desc: '폭탄 폭발 반경 +25%', apply: (m) => { m.bombRadius *= 1.25; } },
    { id: 'bombCd', tag: '수동', skill: 'bomb', name: '신속 투하', max: 4, desc: '폭탄 재장전 시간 -20%', apply: (m) => { m.bombCd *= 0.8; } },
    { id: 'cluster', tag: '수동', skill: 'bomb', name: '집속탄', max: 3, desc: '폭탄마다 자탄 +2', apply: (m) => { m.cluster += 1; } },
    { id: 'mslMax', tag: '수동', skill: 'missile', name: '미사일 랙', max: 3, desc: '미사일 최대 +2, 피해 +15%', apply: (m, p) => { m.mslMax += 2; m.mslDmg *= 1.15; p.msl += 2; } },
    { id: 'counter', tag: '수동', name: '반격 증폭', max: 3, desc: '저스트 회피 반격 미사일 +2', apply: (m) => { m.counterBonus += 2; } },
    { id: 'empRadius', tag: '수동', skill: 'emp', name: 'EMP 증폭', max: 3, desc: 'EMP 범위 +25%', apply: (m) => { m.empRadius *= 1.25; } },
    { id: 'empStun', tag: '수동', skill: 'emp', name: 'EMP 과부하', max: 3, desc: 'EMP 정지 시간 +0.6초, 피해 2배', apply: (m) => { m.empStun += 1; } },
    { id: 'empGain', tag: '수동', skill: 'emp', name: '스침 충전', max: 3, desc: 'EMP 게이지가 차는 속도 +40%', apply: (m) => { m.empGain *= 1.4; } },
    { id: 'beamDmg', tag: '수동', skill: 'beam', name: '고출력 렌즈', max: 4, desc: '차지 레이저 피해 +30%', apply: (m) => { m.beamDmg *= 1.3; } },
    { id: 'beamCharge', tag: '수동', skill: 'beam', name: '급속 충전', max: 3, desc: '차지 레이저 충전 시간 -20%, 재사용 대기 -15%', apply: (m) => { m.beamCharge *= 0.8; m.beamCd *= 0.85; } },
    { id: 'beamGround', tag: '수동', skill: 'beam', name: '관통 광선', max: 2, desc: '차지 레이저가 지상 적도 맞힘, 굵기 +40%', apply: (m) => { m.beamGround += 1; } },
    { id: 'flareMax', tag: '수동', skill: 'flare', name: '플레어 탄창', max: 2, desc: '플레어 최대 충전 +1', apply: (m, p) => { m.flareMax += 1; p.flares += 1; } },
    { id: 'flareCd', tag: '수동', skill: 'flare', name: '플레어 재장전', max: 3, desc: '플레어 다시 차는 시간 -20%', apply: (m) => { m.flareCd *= 0.8; } },
    { id: 'flareCount', tag: '수동', skill: 'flare', name: '섬광 강화', max: 2, desc: '한 번에 뿌리는 섬광탄 +2, 타는 시간 +30%', apply: (m) => { m.flareCount += 1; } },

    // 자동 파츠
    { id: 'turret', tag: '자동', name: '자동 포탑', max: 5, desc: '가까운 공중 적을 자동 사격 (레벨마다 연사 증가)', apply: (m) => { m.turret += 1; } },
    { id: 'pod', tag: '자동', name: '유도탄 포드', max: 5, desc: '주기적으로 유도탄 자동 발사 (레벨마다 +1발)', apply: (m) => { m.pod += 1; } },
    { id: 'drone', tag: '자동', name: '궤도 드론', max: 4, desc: '기체 주위를 돌며 닿은 공중 적에게 피해 (레벨마다 +1기)', apply: (m) => { m.drone += 1; } },
    { id: 'laser', tag: '자동', name: '대지 레이저', max: 5, desc: '가까운 지상 적을 자동 타격 (레벨마다 피해 증가)', apply: (m) => { m.laser += 1; } },

    // 기체
    { id: 'shield', tag: '기체', name: '쉴드 증설', max: 5, desc: '쉴드 최대치 +25', apply: (m, p) => { p.maxShield += 25; p.shield += 25; } },
    { id: 'shieldRegen', tag: '기체', name: '쉴드 재충전', max: 3, desc: '쉴드 회복 +40%, 대기 시간 -15%', apply: (m) => { m.shieldRegen *= 1.4; m.shieldDelay *= 0.85; } },
    { id: 'hull', tag: '기체', name: '장갑 보강', max: 5, desc: '최대 HP +25, HP 30 회복', apply: (m, p) => { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 30); } },
    { id: 'turn', tag: '기체', name: '기동 날개', max: 4, desc: '선회력 +12%', apply: (m) => { m.turn *= 1.12; } },
    { id: 'rollCd', tag: '기체', name: '롤 냉각', max: 3, desc: '롤 재사용 대기 -20%', apply: (m) => { m.rollCd *= 0.8; } },
    { id: 'magnet', tag: '기체', name: '수집 자석', max: 3, desc: '경험치 수집 범위 +50%', apply: (m) => { m.magnet *= 1.5; } }
  ];

  const heal = { id: 'heal', tag: '기체', name: '응급 수리', max: 999, desc: 'HP 40 회복', apply: (m, p) => { p.hp = Math.min(p.maxHp, p.hp + 40); } };

  function draw(p, n) {
    // 장착하지 않은 수동 스킬의 카드는 나오지 않음
    const pool = defs.filter((d) => (p.cards[d.id] || 0) < d.max && (!d.skill || window.G.equipped(d.skill)));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    const out = pool.slice(0, n);
    while (out.length < n) out.push(heal);
    return out;
  }

  function take(p, card) {
    p.cards[card.id] = (p.cards[card.id] || 0) + 1;
    card.apply(p.mods, p);
  }

  window.Cards = { defs, draw, take };
})();
