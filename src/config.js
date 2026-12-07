// 모든 밸런스 수치는 이 파일에 모아 둡니다. 숫자만 바꿔서 손맛을 조절하세요.
// 거리 단위는 "월드 픽셀", 시간 단위는 초입니다.
window.CFG = {
  view: {
    height: 780,      // 화면 세로에 보이는 월드 높이 (작을수록 확대)
    // 카메라는 기체에 고정 (기체가 항상 화면 가운데). mouseLead 를 0 보다 크게 하면 커서 쪽으로 그 비율만큼 앞을 더 보여 주지만,
    // 마우스를 움직일 때마다 화면이 같이 움직여 흔들려 보이므로 0 으로 둠
    mouseLead: 0
  },

  // 화면 연출 (2D 픽셀 객체 + 3D 배경). V 키로 예전 도형 화면과 바꿔 볼 수 있음
  look: {
    pixel: true,        // 픽셀 화면 사용
    px: 2,              // 화면 한 점 = 월드 몇 픽셀 (클수록 점이 굵어짐)
    altitude: 10,       // 비행 고도 (시안과 같은 값). 높일수록 땅이 멀어져 느리게 흐르고 그림자가 멀리 떨어짐
    shadow: 0.6,        // 객체 그림자 크기 (객체 대비 비율)
    bg: 0.7,            // 배경 진하기 (0 = 회색에 가깝게, 1 = 원래 색)
    cloud: true,        // 구름
    cloudShadow: false, // 구름 그림자
    objShadow: false,   // 객체 그림자 (기체·적이 바다에 드리우는 그림자)
    light: true,        // 조명 (빛나는 것이 주변을 밝힘)
    bloom: true,        // 빛 번짐
    grade: false        // 색보정·비네트
  },

  world: {
    size: 5200,       // 정사각형 작전 구역 한 변
    seed: 20261206,   // 지형과 배치 시드
    cell: 16,         // 지형 한 칸 크기
    hives: 5,         // 파괴 목표 둥지 수
    seaTurrets: 8     // 바다 위 부유 포대 수
  },

  player: {
    // 이동은 화면 기준 WASD (W 위, S 아래, A 왼쪽, D 오른쪽). 기수 방향과 상관없음. 가속·관성 있음
    // 방향(기수)은 마우스: 기수가 커서 쪽으로 돎 (화면 가운데에서 커서를 향하는 방향). 멈춰 있어도 돎
    speed: 250,           // 이동 최고 속도
    boostMul: 1.6,        // 부스터(Shift) 속도 배율
    boostTurn: 0.7,       // 부스터 중 선회력 배율
    boostMax: 2,          // 부스터 연료: 연속으로 쓸 수 있는 시간(초)
    boostRegenDelay: 0.8, // 부스터를 놓은 뒤 연료가 다시 차기 시작하기까지(초)
    boostRegen: 0.5,      // 초당 다시 차는 연료(초). 0.5 면 다 비운 뒤 4초에 가득
    boostRestart: 0.3,    // 다 비우면 이만큼(비율) 다시 찰 때까지 부스터를 못 씀
    accel: 800,           // 키를 누를 때 가속 (초당 속도 변화). 0 -> 250 까지 약 0.3초
    decel: 500,           // 키를 떼면 이 빠르기로 느려짐
    counterMul: 1.6,      // 움직이던 반대쪽으로 누르면 이 배율만큼 더 빠르게 방향이 바뀜
    idleSpeed: 35,        // 아무 키도 안 누르면 기수 쪽으로 이 속도로 아주 느리게 떠감 (0 이면 완전히 멈춤)
    turnRate: 3.4,        // 최고 속도일 때 선회력 (라디안/초)
    standTurn: 0.6,       // 멈춰 있을 때 선회력 배율. 속도가 오를수록 1 까지 커짐
    aimFullDeg: 12,       // 커서가 기수에서 이 각도(도) 이상 벗어나면 선회 출력 최대
    aimMinPow: 0.35,      // 그보다 가까워도 최소 이 출력은 유지 (끝에서 흐물흐물해지지 않도록)
    aimDeadDeg: 1,        // 이 각도 안이면 정면으로 보고 선회 멈춤
    aimDeadR: 30,         // 커서가 기체에서 이 거리 안이면 무시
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

  // 기본 무기: 기관포 - 공중 전용. auto: true 면 버튼 없이 계속 자동 발사
  // assistDeg: 기수 좌우 이 각도(도) 안의 공중 적은 자동 조준. assistTurn: 날아가는 탄의 보정 선회력
  // assistOn: 처음 켤 때 자동 조준을 켤지. 게임 중 G 키나 테스트 모드 패널로 켜고 끔 (고른 값은 저장됨)
  // 사정거리 = speed × life (1300 × 0.65 = 845). 조준 보조도 이 거리까지 적을 잡음
  gun: { auto: true, rate: 9, dmg: 6, speed: 1300, life: 0.65, spread: 0.03, assistDeg: 10, assistTurn: 4, assistOn: false },

  // 철갑탄 카드 레벨에 따른 기관포 탄 모양. from: 이 레벨부터 적용, color: 탄 색, width: 탄 굵기, glow: 테두리 빛(없으면 null)
  gunTiers: [
    { from: 0, color: '#fff3b0', width: 3,   glow: null },        // 0단계: 연노랑
    { from: 1, color: '#ffb347', width: 3.5, glow: null },        // 1~2단계: 주황
    { from: 3, color: '#ff6a3d', width: 4,   glow: '#ffd0a0' },   // 3~4단계: 붉은 주황
    { from: 5, color: '#ffffff', width: 5,   glow: '#6fd8ff' }    // 5단계(최대): 흰 심 + 푸른 빛
  ],

  // 수동 무기 2: 폭탄 (우클릭 / K) - 지상 전용, 기수 앞 조준점에 떨어짐
  // assistR: 조준점에서 이 거리 안에 지상 적이 있으면 폭탄이 그 적 위로 떨어짐
  // assistOn: 처음 켤 때 폭탄 자동 조준을 켤지. 게임 중 B 키나 테스트 모드 패널로 켜고 끔 (고른 값은 저장됨)
  bomb: { cd: 1.1, dmg: 45, radius: 70, dist: 170, fall: 0.55, assistR: 130, assistOn: false },

  // 수동 스킬 4: EMP 충격파 - 주변 적 탄·미사일을 지우고 적을 잠깐 멈춤. 게이지가 가득 차야 씀
  // 게이지: 가만히 있어도 초당 passive 만큼, 적 탄이 grazeR 안을 스쳐 가면 한 발마다 graze 만큼, 적 미사일이 스치면 grazeMissile 만큼 참
  // stun: 멈추는 시간(초), bossStun: 보스는 이만큼만. dmg: 범위 안 적에게 주는 피해
  emp: { cost: 100, passive: 5, graze: 9, grazeMissile: 18, grazeR: 36, radius: 260, stun: 1.2, bossStun: 0.4, dmg: 8 },

  // 수동 스킬 5: 차지 레이저 - 누르고 있으면 충전, 떼면 기수 방향으로 관통 광선
  // charge: 가득 차는 시간(초). minCharge: 이보다 짧게 누르면 취소. 피해·굵기는 충전량에 비례 (최소 35%)
  // dur: 광선이 나가 있는 시간(초). 그동안 기수를 따라 돌며, 광선 안에 계속 있으면 dmg 만큼 피해 (휘두르면 여러 적을 쓸 수 있음)
  // len: 광선 길이, cd: 발사 뒤 재사용 대기. 공중·지상 모두 맞음
  beam: { charge: 1.0, minCharge: 0.2, dmg: 160, width: 16, len: 950, cd: 2.2, dur: 0.64 },

  // 수동 스킬 6: 플레어 - 기체 뒤로 섬광탄을 뿌려 쫓아오던 적 미사일을 끌어감
  // max: 최대 충전 수, cd: 한 발 다시 차는 시간(초), count: 한 번에 뿌리는 섬광탄 수, life: 타는 시간
  // lureR: 플레어가 타는 동안 기체에서 이 거리 안의 적 미사일은 플레어로 방향을 바꿈
  flare: { max: 2, cd: 7, count: 3, life: 2.6, lureR: 600 },

  // 수동 스킬 슬롯 기본 장착 (LT·Q / RT·E / LB·F / RB·C). 출격 전 화면에서 바꾸고 저장됨
  // 스킬: missile 유도 미사일, bomb 폭탄, emp EMP 충격파, beam 차지 레이저, flare 플레어
  loadout: ['missile', 'bomb', 'emp', 'beam'],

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
  // shootR: 기관포 탄이 이 거리 안을 지나가면 미사일이 터짐
  // 추적 거리 = speed × life (340 × 4.8 = 약 1630)
  emissile: { speed: 340, turn: 2.1, life: 4.8, dmg: 22, evadeR: 45, fallTime: 0.35, blinkTime: 1, shootR: 12 },

  // 주변에서 계속 몰려오는 공중 적
  spawn: { start: 3.6, end: 1.3, rampTime: 420, cap: 60, dist: [720, 840] },

  // 레벨업 필요 경험치 = base + perLevel * 레벨^pow
  xp: { base: 8, perLevel: 6, pow: 1.2 }
};
