// 모든 밸런스 수치는 이 파일에 모아 둡니다. 숫자만 바꿔서 손맛을 조절하세요.
// 거리 단위는 "월드 픽셀", 시간 단위는 초입니다.
window.CFG = {
  view: {
    height: 780,      // 화면 세로에 보이는 월드 높이 (작을수록 확대)
    lookAhead: 120    // 카메라가 기수 방향으로 앞서 보는 거리
  },

  world: {
    size: 5200,       // 정사각형 작전 구역 한 변
    seed: 20261206,   // 지형과 배치 시드
    cell: 16,         // 지형 한 칸 크기
    hives: 5,         // 파괴 목표 둥지 수
    seaTurrets: 8     // 바다 위 부유 포대 수
  },

  player: {
    speed: 250,           // 순항 속도 (항상 전진)
    boostMul: 1.6,        // 부스터 속도 배율
    boostTurn: 0.7,       // 부스터 중 선회력 배율
    turnRate: 3.0,        // 선회력 (라디안/초)
    hp: 100,
    shield: 50,
    shieldDelay: 4,       // 피격 후 쉴드 재충전 시작까지 대기
    shieldRegen: 14,      // 쉴드 초당 회복량
    hitR: 7,              // 피격 판정 반경 (기체 그림보다 작음)
    hitInvuln: 0.2,       // 피격 직후 짧은 무적 (여러 발 동시 피격 방지)
    grazeR: 22,           // 저스트 회피로 인정하는 근접 반경
    rollTime: 0.45,       // 롤 지속 = 무적 시간
    rollCd: 1.3,          // 롤 재사용 대기
    perfectWindow: 0.28,  // 롤 시작 후 이 시간 안에 탄이 스치면 저스트 회피
    slowmoTime: 0.9,      // 저스트 회피 슬로모션 길이 (실시간)
    slowmoScale: 0.3,     // 슬로모션 배속
    counterWindow: 2.5,   // 반격(무료 3연발) 가능 시간
    magnet: 110           // 경험치 수집 반경
  },

  // 측면 기동 (S 유지): 전진이 느려지고 A/D 가 좌우 이동이 됨. 기수는 그 방향에 고정
  // forwardMul: 전진 속도 배율, speed: 좌우 이동 속도, accel: 속도가 바뀌는 빠르기
  // unlimited: true 면 게이지 없이 무한. false 면 아래 게이지 규칙 적용
  // time: 게이지(초), regen: 초당 회복, regenDelay: 놓은 뒤 회복 시작까지, minStart: 다시 켜려면 필요한 최소 게이지
  // mouseAim: 측면 기동 중 기수가 마우스 커서를 향함. aimTurn: 그때 기수가 도는 빠르기(라디안/초)
  strafe: { enabled: true, unlimited: true, mouseAim: true, aimTurn: 7, forwardMul: 0.2, speed: 240, accel: 1300, time: 3, regen: 0.8, regenDelay: 0.6, minStart: 0.6 },

  // 기본 무기: 기관포 - 공중 전용. auto: true 면 버튼 없이 계속 자동 발사
  // assistDeg: 기수 좌우 이 각도(도) 안의 공중 적은 자동 조준. 0 이면 끔. assistTurn: 날아가는 탄의 보정 선회력
  // 사정거리 = speed × life (1300 × 0.65 = 845). 조준 보조도 이 거리까지 적을 잡음
  gun: { auto: true, rate: 9, dmg: 6, speed: 1300, life: 0.65, spread: 0.03, assistDeg: 10, assistTurn: 4 },

  // 철갑탄 카드 레벨에 따른 기관포 탄 모양. from: 이 레벨부터 적용, color: 탄 색, width: 탄 굵기, glow: 테두리 빛(없으면 null)
  gunTiers: [
    { from: 0, color: '#fff3b0', width: 3,   glow: null },        // 0단계: 연노랑
    { from: 1, color: '#ffb347', width: 3.5, glow: null },        // 1~2단계: 주황
    { from: 3, color: '#ff6a3d', width: 4,   glow: '#ffd0a0' },   // 3~4단계: 붉은 주황
    { from: 5, color: '#ffffff', width: 5,   glow: '#6fd8ff' }    // 5단계(최대): 흰 심 + 푸른 빛
  ],

  // 수동 무기 2: 폭탄 (우클릭 / K) - 지상 전용, 기수 앞 조준점에 떨어짐
  // assistR: 조준점에서 이 거리 안에 지상 적이 있으면 폭탄이 그 적 위로 떨어짐. 0 이면 끔
  bomb: { cd: 1.1, dmg: 45, radius: 70, dist: 170, fall: 0.55, assistR: 130 },

  // 수동 무기 3: 유도 미사일 (L) - 공중/지상 모두
  // 날개 아래에서 떨어져(launchSpeed) 점화 후 speed 까지 가속(accel). 기체보다 확실히 빨라 앞으로 치고 나감
  missile: {
    max: 4, reload: 4, dmg: 40, speed: 600, launchSpeed: 230, accel: 1400, turn: 5, life: 3,
    lockRange: 800, lockCone: 0.9, counterCount: 3
  },

  // 자동 파츠 (카드로 획득)
  parts: {
    turret: { range: 430, cd: 0.55, dmg: 5, speed: 1100 },   // 공중 자동 사격
    pod:    { cd: 3.2, dmg: 18, range: 650 },               // 자동 유도탄
    drone:  { radius: 62, dps: 45, hitR: 22, spin: 3.2 },   // 주위를 도는 접촉 드론
    laser:  { cd: 2.2, dmg: 28, range: 420 }                // 지상 자동 타격
  },

  enemy: {
    // 1스테이지 일반 공중 적은 기관포(피해 6) 한 발에 죽습니다: hp 를 6 이하로 유지
    // turn = 선회력(라디안/초). 작을수록 크게 원을 그리며 돌고(선회 반경 = speed / turn), 클수록 제자리에서 급하게 꺾습니다.
    swarm:   { hp: 5, r: 13, speed: 135, turn: 1.1, touch: 8, xp: 1 },
    shooter: { hp: 6, r: 16, speed: 110, turn: 0.9, orbit: 330, cd: 2.4, bulletSpeed: 145, dmg: 9, xp: 3 },
    turret:  { ground: true, hp: 60, r: 17, range: 560, cd: 2.8, burst: 3, bulletSpeed: 145, bulletRange: 600, dmg: 9, xp: 4 },   // bulletRange: 지상 포대의 탄이 이 거리를 날면 사라짐
    sam:     { ground: true, hp: 50, r: 16, range: 720, cd: 6.5, xp: 5 },
    hive:    { ground: true, hp: 600, r: 46, aggro: 900, cd: 4, brood: 2, cap: 10, creep: 270, xp: 18 },
    boss:    { hp: 4200, r: 62, speed: 95, turn: 1.1, orbit: 380, touch: 20, ringSpeed: 105, fanSpeed: 160, xp: 0 }
  },

  // 적 유도 미사일 (지대공 포자, 보스)
  // life: 추적 시간(초). 지나면 추적을 잃고 추락. evadeR: 롤 중 이 거리 안에 들어오면 추적을 잃음. fallTime: 추적을 잃은 뒤 터지기까지
  // blinkTime: 추적이 끝나기 이 시간(초) 전부터 깜빡임
  // 추적 거리 = speed × life (340 × 4.8 = 약 1630)
  emissile: { speed: 340, turn: 2.1, life: 4.8, dmg: 22, evadeR: 45, fallTime: 0.35, blinkTime: 1 },

  // 주변에서 계속 몰려오는 공중 적
  spawn: { start: 3.6, end: 1.3, rampTime: 420, cap: 60, dist: [720, 840] },

  // 레벨업 필요 경험치 = base + perLevel * 레벨^pow
  xp: { base: 8, perLevel: 6, pow: 1.2 }
};
