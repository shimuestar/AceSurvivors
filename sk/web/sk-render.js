// Ace Survivors → Susuki 엔진 그리기 어댑터.
//
// 게임 규칙(JavaScript)은 그대로 두고, 화면만 Susuki 엔진(WebAssembly + WebGPU)이 그립니다.
// 매 프레임 게임 상태에서 "무엇이 어디에 있는지"를 숫자 배열 하나로 만들어 엔진에 넘깁니다 (배열 구성은 sk/engine/src/lib.rs 의 frame 참고).
// 아직 엔진으로 옮기지 않은 것(HUD, 탄, 이펙트, 일부 적)은 예전 2D 그리기가 엔진 화면 위의 투명한 캔버스에 겹쳐 그립니다.
// 엔진을 켤 수 없는 브라우저(WebGPU 없음)에서는 예전 화면 그대로 돌아갑니다. F9: 엔진 화면 ↔ 예전 화면.
(function () {
  'use strict';
  const SQ = 0.75;      // 카메라 기울기: 세로가 이만큼 눌려 보임 (엔진 기본값)
  const AIR = 34;       // 공중 기체가 떠 있는 높이 (px)
  const S = 2;          // 게임 월드 2 = 화면 점 1
  const WPX = 2560;     // 맵 한 바퀴 (px)
  const CELL = 10, NC = WPX / CELL;   // 소품(나무·바위)을 놓는 칸
  const HEAD = 48, TAU = Math.PI * 2;

  // 땅과 빛을 그리는 셰이더에는 테마 여섯 개가 다 들어 있어서, 테마마다 필요한 부분만 남긴 것(override THEME)을 처음 쓸 때 만들어 두고 바꿔 끼움. 엔진은 자기 것 하나만 쓰는 줄 앎
  let clearK = 0;
  let wormy = 0;   // 1: 화면에 잠행충의 길이나 구덩이가 있음
  let theme = 4;
  function themed() {
    const P = window.GPUDevice && GPUDevice.prototype, E = window.GPURenderPassEncoder && GPURenderPassEncoder.prototype; if (!P || !E || P.themed) return; P.themed = true;
    const mk = P.createRenderPipeline, mod = P.createShaderModule, set = E.setPipeline, own = new WeakSet(), alt = new WeakMap();
    P.createShaderModule = function (d) { const m = mod.call(this, d); if (d.code.includes('override THEME')) own.add(m); return m; };
    P.createRenderPipeline = function (d) {
      if (!/^light( fx)?$/.test(d.label || '') || !d.fragment || !own.has(d.fragment.module)) return mk.call(this, d);
      const desc = (k, w) => ({ ...d, fragment: { ...d.fragment, constants: { THEME: k, WORMS: w } } }), L = {}, V = {}, V2 = {};
      const get = (k) => { if (!L[k]) { L[k] = mk.call(this, desc(k, 0)); if (k === 1 || k === 5) { V[k] = 0; this.createRenderPipelineAsync(desc(k, 1)).then((p) => { V[k] = p; }, () => {}); this.createRenderPipelineAsync(desc(k, 2)).then((p) => { V2[k] = p; }, (e) => { console.warn('[SK] 유리눈 셰이더', e); }); } } return wormy === 2 ? V2[k] || L[k] : wormy && V[k] ? V[k] : L[k]; };   // 사막이면 잠행충용을 뒤에서 미리 만들어 둠 (첫 벌레가 나올 때 멈칫하지 않게)
      const base = get(theme); alt.set(base, get); return base;
    };
    E.setPipeline = function (p) { const f = alt.get(p); set.call(this, f ? f(theme) : p); };
  }

  const SK = window.SK = {
    on: false, ready: false, use: true, state: 'loading', sq: SQ, AIR, lift: 0, mute: false, oy: 0, pl: null,
    // 엔진이 몸을 그리는 적 (나머지는 예전 그리기가 겹쳐 그림)
    ported: { shooter: 1, swarm: 1, warden: 1, dummy: 1, dummyG: 1, lifter: 1, turret: 1, sam: 1, hive: 1, boss: 1, jelly: 1, gnat: 1, larva: 1, wasp: 1, manta: 1, carrier: 1, gasbag: 1, barnacle: 1, leech: 1, kraken: 1, kraken2: 1, worm: 1, oiltick: 1, eye: 1, eyearm: 1, eyegp: 1 },
    // 몸을 점·선·원으로 직접 그리던 적: 그 동안 예전 그리기의 점·선·원도 끔 (SK.prim)
    hard: { leech: 1 }, prim: false, cur: null,
    stats: null,
  };
  let ace = null, skcv = null;
  // 죽을 때 튀는 조각 모형: 이름과 조각 수 (sk/art/models.mjs 의 GIB 와 같아야 함)
  const GIB_N = [['jelly', 6], ['wasp', 6], ['manta', 8], ['carrier', 12], ['kraken', 10], ['k2', 16], ['barnR', 6], ['barnB', 6], ['wormB', 3], ['wormC', 3], ['wormT', 2], ['wormH', 4]];
  let CARR = [32, 12];
  const D = {}, F = {}, PITCH_OZ = {};
  const RUIN_IDS = ['ruFrameS6', 'ruFrameS12', 'ruFrameL6', 'ruFrameL12', 'ruFrameL18', 'ruRubS', 'ruRubL', 'ruTank0', 'ruTank1', 'ruCar', 'ruFieldS', 'ruFieldL'];
  let bw = 0, bh = 0, shx = 0, shy = 0, camx = 0, K = 0, now = 0;
  let objs = new Float32Array(10 * 2048), no = 0, sprs = new Float32Array(16 * 2048), ns = 0, lits = new Float32Array(7 * 16), nl = 0;
  const extra = new Float32Array(568);
  let buf = new Float32Array(HEAD);

  // ---------------------------------------------------------------- 엔진 켜기
  SK.start = async function (mod, pack, wgsl) {
    const game = document.getElementById('game');
    skcv = document.createElement('canvas'); skcv.id = 'sk';
    skcv.style.cssText = 'position:fixed;left:0;top:0;image-rendering:pixelated;background:#101820';
    skcv.width = Math.max(16, game.width); skcv.height = Math.max(16, game.height);
    skcv.style.width = game.style.width; skcv.style.height = game.style.height;
    game.before(skcv);
    themed();
    try { await mod.init(skcv, pack, wgsl); } catch (e) { skcv.remove(); skcv = null; throw e; }
    ace = mod;
    for (const id of ['orbH', 'treeD', 'tree', 'tree2', 'bush', 'rock', 'rockL', 'crag', 'cragL', 'palm', 'dcrag', 'dcragL', 'drock', 'cactus', 'cactus2', 'shooter', 'swarm', 'warden0', 'warden1', 'warden2', 'dummy', 'dummyG', 'turret', 'sam', 'hive0', 'hive1', 'hive2', 'hive3', 'boss', 'pad', 'raft', 'jelly', 'gnat', 'larva', 'missile', 'mini', 'emissile', 'viper', 'bomb', 'orb', 'wasp', 'waspAbd0', 'waspAbd1', 'waspAbd2', 'manta0', 'manta1', 'manta2', 'manta3', 'manta4', 'manta5', 'mantaW', 'mantaD', 'carrier0', 'carrier1', 'carrier2', 'gasbag', 'barnR0', 'barnR1', 'barnR2', 'barnB0', 'barnB1', 'barnB2', 'barnRs', 'barnBs', 'leech', 'sucker', 'kraken', 'k2', 'tickLegs', 'tickBody', 'tickSac', 'tickShell0', 'tickShell1', 'tickHead']) D[id] = ace.object_id(id);
    for (const id of ['wormH', 'wormA', 'wormBd', 'wormTl']) for (let i = 0; i < 5; i++) D[id + i] = ace.object_id(id + (id === 'wormTl' && i % 2 ? i + (i < 2 ? -1 : 1) : i));
    for (const id of ['wormMaw', 'wormJawL', 'wormJawR', 'wormFinL', 'wormFinR', 'wclod0', 'wclod1', 'wclod2']) D[id] = ace.object_id(id);
    for (const id of ['mound0', 'mound1', 'moundW1', 'moundW2']) D[id] = ace.object_id(id);
    D.prox = ace.object_id('prox'); for (const id of ['eyeLens', 'eyeLensX', 'eyeLid0', 'eyeLid1', 'eyeLid2', 'gshard0', 'gshard1', 'gshard2']) D[id] = ace.object_id(id);
    for (const id of ['pilc0', 'pilc1', 'pilc0_f0', 'pilc0_f1', 'pilc0_f2', 'pilc1_f0', 'pilc1_f1', 'pilc1_f2', 'pilchunk', 'kshard', 'korb', 'kslab', 'kcore', 'kpineA', 'kpineB', 'kpineC', 'kmaple', 'kbamboo', 'kbush', 'kstone', 'kstoneL', 'kspire', 'kspireL', 'kcrysS', 'kcrysL', 'ktreeD', 'kpav', 'kpagoda', 'klift', 'kliftX', ...[0, 1, 2, 3, 4, 5].flatMap((k) => ['', 'c', 'x', '_0', '_1'].map((q) => 'kplate' + k + q)), 'klantern', 'kpeakA', 'kpeakB', 'kpeakA_w', 'kpeakB_w']) D[id] = ace.object_id(id);
    F.kdust = ace.sheet_id('kdust'); F.sea = {}; for (const k of Object.keys(window.SK_ISLES)) F.sea[k] = ace.sheet_id('sea_' + k); F.kislef = [0, 1, 2].map((k) => ace.sheet_id('kislef' + k)); F.kislesh = ace.sheet_id('kislesh'); F.kisled = ace.sheet_id('kisled'); F.kgateV = ace.sheet_id('kgateV'); F.kgateR = ace.sheet_id('kgateR'); F.kwave = ace.sheet_id('kwave'); F.kspray = ace.sheet_id('kspray'); F.kglint = ace.sheet_id('kglint'); F.kstreak = ace.sheet_id('kstreak'); F.kground = ace.sheet_id('kground'); F.taintK = ace.sheet_id('taintK'); F.kisle = ace.sheet_id('kisle'); F.kfloat = ace.sheet_id('kfloat'); F.kfsh = ace.sheet_id('kfsh'); F.kpebA = ace.sheet_id('kpebA'); F.kpebB = ace.sheet_id('kpebB'); F.kring = ace.sheet_id('kring'); F.kbeam = ace.sheet_id('kbeam'); F.kshaftA = ace.sheet_id('kshaftA'); F.kshaftB = ace.sheet_id('kshaftB'); F.kpool = ace.sheet_id('kpool');
    for (const [nm, n] of GIB_N) for (let i = 0; i < n; i++) D['gb_' + nm + '_' + i] = ace.object_id('gb_' + nm + '_' + i);
    for (const id of ['gbSkull', 'gbFang', 'gbRib', 'gbMeat', 'gbGut', 'gbEye', 'gbBeak', 'gbArm0', 'gbArm1', 'gbArm2']) D[id] = ace.object_id(id);
    { const ci = ace.object_info(D.carrier0); CARR = [ci[0] / 2, ci[2]]; }
    for (const id of ['emissile', 'viper']) for (const d of [20, 40, 60]) { const n = D[id + '_p' + d] = ace.object_id(id + '_p' + d); PITCH_OZ[n] = (ace.object_info(n)[2] - 1) / 2; }
    for (const id of ['gmsl', 'gmsl_d20', 'gmsl_d40']) { const n = D[id] = ace.object_id(id); PITCH_OZ[n] = (ace.object_info(n)[2] - 1) / 2; }
    for (const s of ['S', 'L']) { for (const n of [0, 1]) RUIN_IDS.push('ruWall' + s + n); for (const n of [0, 1, 2]) RUIN_IDS.push('ruGable' + s + n); }
    for (const s of ['S', 'M', 'L']) for (const h of [3, 8, 14, 20]) RUIN_IDS.push('ruFlat' + s + h);
    for (const w of [5, 7, 9]) for (const n of [0, 1, 2, 3]) RUIN_IDS.push('ruRoad' + w + '_' + n);
    for (const id of RUIN_IDS) D[id] = ace.object_id(id);
    for (const ship of ['jet', 'craft', 'wedge']) { D[ship] = []; for (let i = 0; i < 24; i++) D[ship].push(ace.object_id(ship + '_r' + i)); }
    for (const ship of ['jet', 'craft']) for (const part of ['pod', 'gun', 'laser', 'turret']) { const l = D[ship + '_' + part] = []; for (let i = 0; i < 24; i++) l.push(ace.object_id(ship + '_' + part + '_r' + i)); }
    for (const part of ['pod', 'gun', 'laser', 'turret']) D['wedge_' + part] = D['craft_' + part];   // 암흑 쐐기정은 우주정의 파츠 그림을 같이 씀
    for (const id of ['pbullet', 'ebullet', 'ebulletL', 'boom', 'boomL', 'boomG', 'smoke', 'spark', 'dot', 'glowdot', 'gem', 'puddle', 'glowS', 'puff', 'fireb', 'chip', 'discW', 'dust', 'dustw', 'bar', 'discG', 'blobW', 'whirlS', 'whirlL', 'fball', 'scorch', 'taint', 'taintS', 'taintI', 'taintIS']) F[id] = ace.sheet_id(id);
    for (const H of [1, 3, 7, 17]) for (const L of [2, 4, 8, 16]) F['gseg' + H + '_' + L] = ace.sheet_id('gseg' + H + '_' + L);
    SK.ready = true; SK.state = 'on';
    SK.apply();
    window.dispatchEvent(new Event('resize'));
  };
  SK.fail = function (e) {
    SK.ready = false; SK.on = false; SK.state = 'off'; SK.error = String(e && e.message || e);
    console.warn('[SK] 엔진을 켜지 못해 예전 화면으로 실행합니다:', SK.error);
    note('새 그래픽 엔진(WebGPU)을 켤 수 없어 예전 화면으로 실행 중');
  };
  // 엔진 화면을 쓸지에 맞춰 캔버스 배경을 바꿈 (엔진 화면일 때 게임 캔버스는 투명한 덧그림 층)
  SK.apply = function () {
    const game = document.getElementById('game'), use = SK.ready && SK.use;
    if (skcv) skcv.style.display = use ? 'block' : 'none';
    game.style.background = use ? 'transparent' : '';
  };
  SK.resize = function (game) {
    if (!skcv) return;
    skcv.style.width = game.style.width; skcv.style.height = game.style.height;
    if (skcv.width !== game.width || skcv.height !== game.height) { skcv.width = game.width; skcv.height = game.height; if (ace) ace.resize(game.width, game.height); }
  };
  let noteEl = null;
  function note(msg) {
    if (!noteEl) { noteEl = document.createElement('div'); noteEl.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:50;padding:6px 12px;background:rgba(8,12,20,.82);color:#cfe3f5;font:12px/1.4 sans-serif;border:1px solid #3a4a62;border-radius:4px;pointer-events:none;transition:opacity .6s'; document.body.appendChild(noteEl); }
    noteEl.textContent = msg; noteEl.style.opacity = '1';
    clearTimeout(note.t); note.t = setTimeout(() => { noteEl.style.opacity = '0'; }, 5000);
  }
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F9' || !SK.ready) return;
    e.preventDefault(); SK.use = !SK.use; SK.apply(); note(SK.use ? '엔진 화면 (Susuki)' : '예전 화면 (2D 캔버스)');
  });

  // ---------------------------------------------------------------- 프레임 시작: 카메라
  // 공중 높이(AIR)의 한 점 G.cam 이 화면 한가운데 오도록 엔진 카메라를 놓음. 예전 그리기의 Y() 도 같은 식을 씀 (index 쪽 패치).
  SK.begin = function (w, h, sx, sy, t) {
    bw = w; bh = h; shx = sx; shy = sy; now = t;
    const G = window.G;
    camx = Math.round(G.cam.x / S);
    K = Math.round((G.cam.y / S) * SQ) - AIR;
    SK.oy = K - (bh >> 1) + shy;
    SK.lift = 0; SK.mute = false; SK.prim = false; SK.cur = null; SK.fx = true; SK.beam = false;
    no = 0; ns = 0; nl = 0;   // 예전 그리기가 도는 동안에도 엔진에 넘길 것을 쌓음 (다리 사슬·잠행충 마디)
  };

  // ---------------------------------------------------------------- 배열 채우기
  function obj(def, paint, x, y, turn, alt, flash, scale, phase, sway) {
    if (def == null || def < 0) return;
    if ((no + 1) * 10 > objs.length) { const n = new Float32Array(objs.length * 2); n.set(objs); objs = n; }
    const o = no++ * 10;
    objs[o] = def; objs[o + 1] = paint || 0; objs[o + 2] = x; objs[o + 3] = y; objs[o + 4] = turn || 0; objs[o + 5] = alt || 0;
    objs[o + 6] = flash || 0; objs[o + 7] = scale || 1; objs[o + 8] = phase || 0; objs[o + 9] = sway == null ? -1 : sway;
  }
  // 석림의 모형: 명암까지 칠해 온 그림이라, 엔진이 명암을 다시 입히지 않게 표시(4/255)를 달아 넘김
  // 자리는 여기서 화면 점에 맞춤: 세로 자리가 딱 반 점에 걸린 것은 엔진의 반올림이 화면이 움직일 때마다 갈려 1점씩 덜덜 떨렸음
  const PAINTED = 4 / 255, SCENERY = 5 / 255, snapY = (y) => Math.round(y * SQ) / SQ, kobj = (def, paint, x, y, turn, alt, flash, scale, phase) => obj(def, paint, Math.round(x), snapY(y), turn, alt, flash || PAINTED, scale, phase, null);
  // layer: 0 단단함(조명·외곽선·그림자) / 1 겹쳐 그림 / 2 더해 그림 / 3 더해 그리고 빛남 / 4 겹쳐 그리고 빛남
  function spr(sheet, x, y, alt, o) {
    if (sheet == null || sheet < 0) return;
    if ((ns + 1) * 16 > sprs.length) { const n = new Float32Array(sprs.length * 2); n.set(sprs); sprs = n; }
    const q = ns++ * 16, c = (o && o.col) || null;
    sprs[q] = sheet; sprs[q + 1] = 0; sprs[q + 2] = x; sprs[q + 3] = y; sprs[q + 4] = alt || 0; sprs[q + 5] = 0;
    sprs[q + 6] = (o && o.t) || 0; sprs[q + 7] = (o && o.flash) || 0; sprs[q + 8] = (o && o.scale) || 1; sprs[q + 9] = (o && o.spin) || 0;
    sprs[q + 10] = c ? c[0] : 255; sprs[q + 11] = c ? c[1] : 255; sprs[q + 12] = c ? c[2] : 255; sprs[q + 13] = o && o.a != null ? o.a * 255 : 255;
    sprs[q + 14] = o && o.layer != null ? o.layer : 1; sprs[q + 15] = (o && o.bias) || 0;
  }
  function light(x, y, r, k, col) {
    if (nl >= 16) return;
    const q = nl++ * 7; lits[q] = x; lits[q + 1] = y; lits[q + 2] = r; lits[q + 3] = k; lits[q + 4] = col[0]; lits[q + 5] = col[1]; lits[q + 6] = col[2];
  }
  const hid = (x, y) => window.G.isles && window.G.isles.length > 0 && window.G.isleOver(x * S, y * S, -12);   // 미끄러지는 큰 섬에 가려진 자리 (px)
  const razed = (x, y) => !!window.G.isles && window.G.isles.some((q) => q.st === 'down' && Math.hypot(U.wrapD(q.x / S - x, WPX), U.wrapD((q.y + window.CFG.isle.lift) / S - y, WPX)) < q.r / S + 6);   // 떨어진 섬에 깔린 자리
  // 화면에 걸치는가 (px 좌표, m: 여유)
  function seen(x, y, m) {
    const sx = x - camx, sy = y * SQ - K;   // 화면 가운데 기준 (땅 높이)
    return sx > -(bw / 2 + m) && sx < bw / 2 + m && sy > -(bh / 2 + m + 60) && sy < bh / 2 + m + 40;
  }
  function h3(a, b, c) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // ---------------------------------------------------------------- 지형 해시 상수 (셰이더가 W.height 를 똑같이 계산하도록)
  let hashSeed = null;
  function hashParams(seed) {
    if (hashSeed === seed) return;
    hashSeed = seed;
    const U = window.U, per = [7, 20, 57], add = [0, 11, 23];
    for (let o = 0; o < 3; o++) {
      const P = (seed + add[o]) * 1442695041, low = Number(BigInt(P) & 0xffffffffn), ulp = P >= 2 ** 54 ? 4 : P >= 2 ** 53 ? 2 : 1;
      extra[o * 3] = low & 0xffff; extra[o * 3 + 1] = low >>> 16; extra[o * 3 + 2] = ulp;
      // 검산: 셰이더와 같은 식이 게임의 해시와 같은 값을 내는지 (격자 전부)
      let bad = 0;
      for (let iy = 0; iy < per[o] && !bad; iy++) for (let ix = 0; ix < per[o]; ix++) {
        let s = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + low) >>> 0;
        if (ulp === 4) { const r = s & 3; if (r === 1) s -= 1; else if (r === 3) s += 1; else if (r === 2) s += (s & 4) === 0 ? -2 : 2; }
        else if (ulp === 2) { if (s & 1) s += (s & 2) === 0 ? -1 : 1; }
        let h = Math.imul(s ^ (s >>> 13), 1274126177); h ^= h >>> 16;
        if ((h >>> 0) / 4294967296 !== U.noiseP(ix, iy, seed + add[o], per[o])) { bad = 1; break; }
      }
      if (bad) console.warn('[SK] 지형 해시가 게임과 다릅니다 (seed ' + seed + ', 겹 ' + o + ')');
      SK.hashOk = SK.hashOk !== false && !bad;
    }
  }

  // ---------------------------------------------------------------- 소품: 칸마다 한 번 정해 두고 씀
  let propKey = null; const props = new Map();
  function propCell(ci, cj) {
    const W = window.W, G = window.G, U = window.U, key = cj * NC + ci;
    let v = props.get(key);
    if (v !== undefined) return v;
    v = null;
    const r = h3(ci, cj, 1), px = ci * CELL + 2 + h3(ci, cj, 2) * 6, py = cj * CELL + 2 + h3(ci, cj, 3) * 6, h = W.height(px * S, py * S), tn = h3(ci, cj, 4) * TAU;
    if (W.theme === 'sim') {
      // 가상 훈련장: 소품 없음
    } else if (W.theme === 'isles' || W.dune) {
      // 바다와 섬·새 사막: 나무와 집까지 섬 그림에 구워져 있음
    } else if (W.theme === 'karst') {
      // 석림: 숲·바위·다리는 구워 둔 땅 그림 속에 있음. 따로 서는 것은 karstThings 가 놓음
    } else if (W.theme === 'desert') {
      if (h > 0.8) {
        const up = h - 0.8;
        if (up > 0.055 && r < 0.5) v = [D.dcragL, 0, px, py, tn];
        else if (up > 0.02 && r < 0.75) v = [D.dcrag, 0, px, py, tn];
        else if (r < 0.7) v = [D.drock, 0, px, py, tn];
      } else if (h < 0.77) {
        let inSink = false;
        for (const k of G.sinks || []) if (Math.hypot(U.wrapD(px * S - k.x, 5120), U.wrapD(py * S - k.y, 5120)) < k.R * 1.3) inSink = true;
        if (!inSink && !(W.ruinBlocked && W.ruinBlocked(Math.round(px), Math.round(py)))) {
          const veg = U.noiseP((px * 16) / WPX, (py * 16) / WPX, W.seed + 91, 16);
          if (r < (veg > 0.57 ? 0.035 : 0.006)) v = [h3(ci, cj, 5) < 0.6 ? D.cactus : D.cactus2, 0, px, py, tn];
          else if (r > 0.992) v = [D.drock, 0, px, py, tn];
        }
      }
    } else if (h >= 0.75) {
      const up = h - 0.75;
      if (up > 0.05 && r < 0.45) v = [D.cragL, 0, px, py, tn];
      else if (up > 0.018 && r < 0.7) v = [D.crag, 0, px, py, tn];
      else if (r < 0.55) v = [r < 0.25 ? D.rockL : D.rock, 0, px, py, tn];
    } else if (h >= 0.56) {
      const f = U.noiseP((px * 24) / WPX, (py * 24) / WPX, W.seed + 77, 24), dens = f > 0.57 ? 0.8 : f > 0.51 ? 0.28 : 0.025;
      // 오염도(W.blight, 바닥 그림과 같은 값): 짙은 곳은 숲이 성기고 죽은 나무만, 그 둘레는 누렇게 시든 나무
      const bl = W.blight ? W.blight(px * S, py * S) + (h3(ci, cj, 8) - 0.5) * 0.03 : 0, sick = bl > 0.61 ? 2 : bl > 0.515 ? 1 : 0;
      if (r < dens) { if (sick === 2) { if (h3(ci, cj, 9) < 0.5) v = h3(ci, cj, 10) < 0.7 ? [D.treeD, 0, px, py, tn] : [D.tree, 4, px, py, tn]; } else v = [h3(ci, cj, 5) < 0.7 ? D.tree : D.tree2, sick ? (h3(ci, cj, 10) < 0.72 ? 3 : 4) : Math.floor(h3(ci, cj, 6) * 3), px, py, tn]; }
      else if (r < dens + 0.035) v = [D.bush, sick, px, py, tn];
      else if (r > 0.99) v = [D.rock, 0, px, py, tn];
    } else if (h > 0.539 && h < 0.553 && r < 0.045) v = [D.palm, 0, px, py, tn];
    // 따개비가 붙은 자리의 바위는 비움 (바위 속에 묻혀 안 보이지 않게)
    if (v && G.barns) for (const c of G.barns) { if (c.rig) continue; for (const b of c.list) if (Math.hypot(U.wrapD(px * S - b.x, 5120), U.wrapD(py * S - b.y, 5120)) < 44) { v = null; break; } if (!v) break; }
    // 둥지 군락 안에는 나무가 서지 않음
    if (v && G.creeps) for (const c of G.creeps) if (Math.hypot(U.wrapD(px * S - c.x, 5120), U.wrapD(py * S - c.y, 5120)) < c.r * 0.95) { v = null; break; }
    props.set(key, v);
    return v;
  }
  // ---------------------------------------------------------------- 사막에 묻힌 마을·시가지 (스테이지 4)
  // 터와 건물 자리는 예전 그림과 같은 것(W.ruinSites)을 쓰고, 그 자리 모래가 건물 바닥보다 얼마나 높은지(W.ruinBury)로
  // 얼마나 묻혔는지를 정함: 다 묻힌 것은 빼고, 반쯤 묻힌 것은 아래를 잘라 낸 모형을 씀.
  let ruinKey = null, ruins = [];
  function ruinList() {
    const W = window.W, key = W.seed + ':' + W.theme + (W.dune ? 'n' : '');
    if (key === ruinKey) return ruins;
    ruinKey = key; ruins = [];
    if (W.theme !== 'desert' || W.dune || !W.ruinSites || !W.ruinBury) return ruins;
    const near = (v, list) => list.reduce((p, q) => (Math.abs(q - v) < Math.abs(p - v) ? q : p));
    for (const S0 of W.ruinSites()) {
      const an = Math.atan2(S0.sa, S0.ca), put = (def, paint, u, v, turn) => { if (def != null && def >= 0) ruins.push([def, paint, S0.x + u * S0.ca - v * S0.sa, S0.y + u * S0.sa + v * S0.ca, turn]); };
      for (const f of S0.fields) if (W.ruinBury(S0, f.u, f.v) < 0.5) put(f.a > 20 ? D.ruFieldL : D.ruFieldS, 0, f.u, f.v, an);
      for (const r of S0.roads) {   // 길: 16점 조각을 이어 놓음. 양 끝과 모래가 높은 곳은 끊기거나 가장자리가 먹힘
        const wd = r.hw >= 4 ? 9 : r.hw >= 3 ? 7 : 5;
        for (let q = r.q0 + 8, i = 0; q < r.q1; q += 16, i++) {
          const u = r.ax ? r.p : q, v = r.ax ? q : r.p, endF = Math.min(q - r.q0, r.q1 - q), hh = h3(i, Math.round(r.p * 7) + r.ax, S0.sd);
          const cov = (0.55 - W.ruinBury(S0, u, v)) / 1.3 - (endF < 36 ? (1 - endF / 36) * 0.9 : 0) + (hh - 0.5) * 0.5;
          if (cov < 0.12) continue;
          put(D['ruRoad' + wd + '_' + (cov > 0.7 ? (hh < 0.5 ? 0 : 3) : cov > 0.4 ? 1 : 2)], 0, u, v, an + (r.ax ? Math.PI / 2 : 0) + (h3(i, 5, S0.sd) < 0.5 ? Math.PI : 0));
        }
      }
      for (const b of S0.bl) {
        const bury = Math.max(0, W.ruinBury(S0, b.u, b.v)), he = b.H - bury;
        if (b.t === 5) { if (bury < 0.8) put(D.ruCar, b.col, b.u, b.v, an + Math.atan2(b.s, b.c)); continue; }
        if (he < 0.6) continue;                                             // 모래에 다 묻힘
        const k = he / b.H;
        if (b.t === 3) { if (bury < 2) put(b.m > 13 ? D.ruRubL : D.ruRubS, 0, b.u, b.v, an + b.sd); }
        else if (b.t === 4) put(he > 4 ? D.ruTank0 : D.ruTank1, 0, b.u, b.v, an + b.sd);
        else if (b.t === 2) put(D['ruGable' + (b.a >= 8.5 ? 'L' : 'S') + (k > 0.7 ? 0 : k > 0.35 ? 1 : 2)], b.col % 3, b.u, b.v, an);
        else if (b.t === 0 && b.H < 7) put(D['ruWall' + (b.a >= 8.5 ? 'L' : 'S') + (k > 0.6 ? 0 : 1)], 0, b.u, b.v, an + (b.sd & 1 ? Math.PI : 0));
        else if (b.t === 0) { if (he < 3.5) put(b.a >= 10.5 ? D.ruRubL : D.ruRubS, 0, b.u, b.v, an); else put(b.a >= 10.5 ? D['ruFrameL' + near(he, [6, 12, 18])] : D['ruFrameS' + near(he, [6, 12])], 0, b.u, b.v, an + (b.sd & 1 ? Math.PI : 0)); }
        else put(D['ruFlat' + (b.a >= 12 ? 'L' : b.a >= 9.5 ? 'M' : 'S') + near(he, [3, 8, 14, 20])], b.col % 4, b.u, b.v, an + (b.sd & 1 ? Math.PI : 0));
      }
    }
    return ruins;
  }
  // 지상의 적 둘레는 나무를 베어 둠: 나무는 위로 16px 쌓여서, 적의 남쪽(화면 아래쪽)에 선 나무가 적을 통째로 가림.
  // 적마다 한 번, 적을 가릴 수 있는 자리(남쪽으로 길쭉한 타원)의 칸을 적어 두고 그 칸의 나무·덤불·야자·선인장·작은 바위는 그리지 않음.
  // 적이 죽어도 빈터는 그대로 (나무가 갑자기 돌아오지 않게). 바위산(crag)은 지형이라 그대로 둠.
  let clearKey = null; const cleared = new Set();
  function clearAround(e) {
    const er = (e.r || 16) / S, ex = e.x / S, ey = e.y / S + er * 0.3 + 12, rx = er + 11, ry = er + 21;
    const i0 = Math.floor((ex - rx) / CELL) - 1, i1 = Math.floor((ex + rx) / CELL) + 1, j0 = Math.floor((ey - ry) / CELL) - 1, j1 = Math.floor((ey + ry) / CELL) + 1;
    for (let cj = j0; cj <= j1; cj++) for (let ci = i0; ci <= i1; ci++) {
      const wi = ((ci % NC) + NC) % NC, wj = ((cj % NC) + NC) % NC, v = propCell(wi, wj);
      if (!v || !VEG.has(v[0])) continue;
      const dx = (v[2] + (ci - wi) * CELL - ex) / rx, dy = (v[3] + (cj - wj) * CELL - ey) / ry;
      if (dx * dx + dy * dy < 1) cleared.add(wj * NC + wi);
    }
  }
  let VEG = null;
  // ---- 석림의 땅: 미리 구운 그림(sk/art/karst-bake.mjs) 80장을 이어 가장 뒤에 깖. 색이 아니라 정보이고, 바닥 셰이더(karst_px)가 색으로 바꿈
  const KT = window.SK_KARST, KW = 256, KH = 240, KNY = 8;
  const wrapX = (x) => x + Math.round((camx - x) / WPX) * WPX, wrapY = (y) => y + Math.round((K / SQ - y) / WPX) * WPX;
  function karstGround() {
    const x0 = Math.floor((camx - bw / 2 - 2) / KW), x1 = Math.floor((camx + bw / 2 + 2) / KW), y0 = Math.floor((K - bh / 2 - 2) / KH), y1 = Math.floor((K + bh / 2 + 2) / KH);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const q = ns; spr(F.kground, i * KW, (j * KH) / SQ, 0, { t: (((i % 10) + 10) % 10) + 0.5, flash: 3 / 255, layer: 0, bias: -0.4 });
      if (ns > q) sprs[q * 16 + 1] = ((j % KNY) + KNY) % KNY;
    }
  }
  // ---- 바다와 섬: 구워 둔 섬(sk/art/sea-bake.mjs)을 스테이지의 배치(W.isles)대로 깖. 북쪽 섬부터 그려 남쪽 봉우리가 앞에 옴. 바다는 바닥 셰이더가 그림
  function seaIsles() {
    const L = window.W.isles, cyw = K / SQ, out = [];
    for (const q of L) { const m = window.SK_ISLES[q.id], mw = m[6] ? (Math.max(...m[6].map((v) => v % 100)) + 1) * m[4] : m[0], mh = m[6] ? (Math.floor(Math.max(...m[6]) / 100) + 1) * m[5] : m[1], x0 = wrapX(q.x) + m[2], y0 = q.y + Math.round((cyw - q.y) / WPX) * WPX; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const x = x0 + u * WPX, y = y0 + v * WPX, r = y * SQ + m[3]; if (x > camx + bw / 2 + 4 || x + mw < camx - bw / 2 - 4 || r > K + bh / 2 + 4 || r + mh < K - bh / 2 - 4) continue; out.push([y, q.id, x, r, m]); } }   // 본섬은 맵만큼 커서, 이어진 맵의 양쪽에서 함께 보일 수 있음
    out.sort((a, b) => a[0] - b[0]); for (const [, id, x, r, m] of out) { const cw = m[4], ch = m[5], per = m[0] / cw, L = m[6] || [0]; for (let n = 0; n < L.length; n++) {   // 본섬과 거대 지형은 여러 칸으로 나뉜 그림이라, 화면에 걸친 칸만 깖
      const X = x + (L[n] % 100) * cw, Y = r + Math.floor(L[n] / 100) * ch; if (X > camx + bw / 2 + 4 || X + cw < camx - bw / 2 - 4 || Y > K + bh / 2 + 4 || Y + ch < K - bh / 2 - 4) continue;
      const k = ns; spr(F.sea[id], X, Y / SQ, 0, { t: (n % per) + 0.5, flash: 3 / 255, layer: 0, bias: -0.4 }); if (ns > k) sprs[k * 16 + 1] = Math.floor(n / per);
    } }
  }
  // 높이가 z 인 땅 위에 세움. 엔진은 고도가 0 아래일 수 없으므로, 낮은 자리는 화면에서 같은 점이 되는 남쪽으로 옮겨 놓음
  const onKarst = (y, z) => (z >= 0 ? [y, z] : [y - z / SQ, 0]);
  // 떨어진 자리에서 피어오르는 물보라: 봉우리 폭포의 소와, 벼랑 폭포가 닿는 협곡 바닥
  function spray() {
    const G = window.G, t = G.t;
    const puffs = (x, y, wid, n, hgt, k0) => { for (let i = 0; i < n; i++) {
      const life = 1.5 + 0.9 * h3(i, k0, 311), u = ((t / life + h3(i, k0, 312)) % 1 + 1) % 1, c = Math.floor(t / life + h3(i, k0, 312)), ox = (h3(i, k0 + c, 313) - 0.5) * 2 * wid;
      spr(F.kspray, x + ox * (1 + 0.6 * u) + 3 * u, y + (h3(i, k0 + c, 314) - 0.4) * 6, Math.round(1 + hgt * u), { col: [214, 244, 240], a: 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.06)) * (1 - u * 0.4), scale: 0.45 + 0.75 * u, t: h3(i, c, 315) * 4, layer: 1 });
    } };
    for (const pl of G.pillars) if (pl.peak) {
      const x = pl.x / S - 4, y = pl.y / S + 40; if (!seen(x, y, 30)) continue;
      for (let j = 0; j < 6; j++) { const c = Math.floor(t * 9 + j * 1.7); spr(F.kspray, x - 6 + j * 2.4 + (h3(j, c, 316) - 0.5) * 2, y - 4.5 + (h3(j, c, 317) - 0.5) * 2, 0, { col: [214, 244, 240], a: 0.95, scale: 0.26 + 0.12 * h3(j, c, 318), t: h3(j, c, 319) * 4, layer: 1 }); }
      puffs(x, y - 6, 7, 6, 14, 5);
    }
    KT.falls.forEach((f, i) => { const x = wrapX(f.x), y = wrapY(onKarst(f.by, f.z)[0]); if (seen(x, y, 40)) puffs(x, y - 6, f.w + 5, 5 + Math.round(f.w * 0.7), 24, i * 37 + 5); });
  }
  // 따로 서는 것: 절터의 탑·정자와 석등, 협곡에 둥실 뜬 바위섬
  let floats = null;
  function karstThings() {
    const t = window.G.t;
    KT.sites.forEach((q, i) => {
      const [y0, z] = onKarst(q.y, q.z), x = wrapX(q.x), y = wrapY(y0); if (!seen(x, y, 90) || hid(x, y - 6) || razed(x, y)) return;
      kobj(q.kind === 'pav' ? D.kpav : D.kpagoda, 0, x, y - 2, 0, z, SCENERY, 1, 0, null); lamps.push(x, y, 1, D.kpagoda);
      { const k = i % 2 ? 1 : -1, lx = x + k * (q.r - 3), ly = y + q.r - 2; kobj(D.klantern, 0, lx, ly, 0, z, SCENERY, 1, 0); lamps.push(lx, ly, 1, D.klantern); }
    });
    if (!floats) { floats = []; const W = window.W;
      for (let i = 0; i < 4000 && floats.length < 40; i++) { const x = h3(i, 1, 401) * WPX, y = h3(i, 2, 402) * WPX; let ok = W.height(x * S, y * S) < 0.5; for (const q of window.G.pillars) { const qx = Math.abs(U.wrapD(q.x / S - x, WPX)), qy = U.wrapD(q.y / S - y, WPX); if (Math.hypot(qx, qy) < q.r / S + 34 || (qx < q.r / S + 52 && qy > -90 && qy < 200)) ok = false; }   // 부딪히는 것의 앞뒤에 겹쳐 보이지 않게
        for (const [ix, iy, ir] of window.CFG.karst.isles) if (Math.hypot(U.wrapD(ix / S - x, WPX), U.wrapD(iy / S + 56 - y, WPX)) < ir / S + 116) ok = false; for (const q of floats) if (Math.hypot(U.wrapD(q[0] - x, WPX), U.wrapD(q[1] - y, WPX)) < 120) ok = false; if (ok) floats.push([x, y, i]); } }
    for (const [x0, y0, i] of floats) { const x = wrapX(x0), y = wrapY(y0); if (seen(x, y, 76) && !hid(x, y)) { const big = i % 3, m = 1 - big * 0.18, p = i * 2.399, dy = (3.6 * Math.sin(t * 0.62 * m + p) + 1.3 * Math.sin(t * 1.13 * m + p * 1.7)) * m, dx = (2.4 * Math.sin(t * 0.37 * m + p * 2.3) + 0.9 * Math.sin(t * 0.81 * m + p)) * m;   // 길이가 다른 느린 물결을 겹침: 끝에서 천천히 멈췄다 돌아오고, 큰 바위일수록 굼뜸
      const tip = [29, 33, 50][big], gy = [57, 64, 84][big]; spr(F.kfsh, x + 12, y + gy / SQ, 0, { scale: 0.62 + 0.2 * big, layer: 1 });   // 땅에 떨어진 그림자: 늘 같은 자리에 있어 떠 있는 높이를 알려 줌
      spr(F.kfloat, Math.round(x + dx), snapY(y + dy / SQ), 0, { t: (i % 3) + 0.5, flash: 3 / 255, layer: 0, bias: -0.25 });
      const fx = x + dx, fy = y + dy / SQ, W0 = [10, 14, 20][big]; spr(F.kbeam, fx, fy + (tip - 8) / SQ, 0, { col: [120, 206, 222], a: 0.34 + 0.08 * Math.sin(t * 1.3 + p), scale: [0.4, 0.5, 0.64][big], layer: 1 });   // 아래쪽: 뿌리에서 부스러지는 흙먼지, 함께 떠 있는 돌조각, 땅 쪽으로 퍼지는 옅은 힘의 고리
      for (let j = 0; j < 3; j++) { const u = (t / 4.2 + j / 3 + i * 0.37) % 1; spr(F.kring, fx + 3 * u, fy + (tip - 6 + (gy - tip + 8) * u) / SQ, 0, { col: [150, 214, 226], a: 0.6 * Math.sin(Math.PI * u), scale: (0.14 + 0.34 * u) * (0.8 + 0.2 * big), layer: 1 }); }
      for (let j = 0; j < 7; j++) { const life = 2.4 + 1.8 * h3(j, i, 431), u0 = t / life + h3(j, i, 432), c = Math.floor(u0), u = u0 - c, px = (h3(j, c, 433 + i) - 0.5) * 2 * W0;
        spr(F.kspray, fx + px + 2.5 * Math.sin(u * 5 + j), fy + (tip - 10 - Math.abs(px) * 0.7 + 30 * u * u) / SQ, 0, { col: [168, 196, 204], a: 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.1)), scale: 0.11 + 0.12 * h3(j, c, 434), t: h3(j, c, 435) * 4, layer: 1 }); }
      for (let j = 0; j < 5; j++) { const a = t * (0.16 + 0.05 * h3(j, i, 436)) + j * 1.257 + p, rr = W0 * (0.55 + 0.75 * h3(j, i, 437)), pz = tip + 4 + W0 * 0.2 + 14 * h3(j, i, 438) + 1.8 * Math.sin(t * 0.7 + j * 2.1 + p);
        spr(F.kpebA, Math.round(fx + rr * Math.cos(a)), snapY(fy + (pz + rr * 0.3 * Math.sin(a)) / SQ), 0, { t: Math.floor(h3(j, i, 439) * 3.99) + 0.5, col: [196, 214, 222], a: 0.92, layer: 1 }); } } }
    // 큰 뜬 섬 셋: 적이 땅을 통째로 뜯어 올려 기지로 삼음. 땅과 같은 층(기체보다 늘 아래)에 깔리고 아주 천천히 오르내림. 심장부는 자홍빛으로 둘레를 비춤
    const list = window.CFG.karst.isles, live = window.G.isles || [];   // 떨어진 섬을 먼저, 떠 있는 섬을 그 위에
    for (const down of [true, false]) list.forEach(([ix, iy, ir], k) => {
      const L = live.find((q) => q.k === k); if (L ? (L.st === 'down') !== down : down) return;
      if (L) liveIsle(L, k, ir / S); else isleAt(k, wrapX(ix / S), wrapY(iy / S), ir, 1);
    });
    if (window.G.isleHit) isleSmash(window.G.isleHit);
  }
  const isleSway = (k, t) => [1.4 * Math.sin(t * 0.27 + k * 1.3), 2.6 * Math.sin(t * 0.42 + k * 2.1) + 0.9 * Math.sin(t * 0.79 + k)];
  // 떠 있는 큰 섬 하나와 그 아래의 빛기둥·돌조각. pw: 띄우는 힘 0..1
  function isleAt(k, x, y, ir, pw) { const t = window.G.t; {
      if (!seen(x, y, 220)) return;
      const [sway, bob] = isleSway(k, t);
      spr(F.kisle, Math.round(x + sway), snapY(y + (bob - 160) / SQ), 0, { t: k + 0.5, flash: 3 / 255, layer: 0, bias: -0.2 }); lamps.push(x, y, 3, 0);
      const RR = ir / S, by = y + (bob + 92) / SQ, dv = y + 146 / SQ, tp = dv - 82 / SQ, breath = (0.9 + 0.1 * Math.sin(t * 0.9 + k * 2)) * pw;   // 아래쪽: 구덩이의 기기에서 섬 밑으로 이어지는 빛기둥, 떠도는 바위 조각, 가장자리에서 흘러내리는 흙
      const fr = (((t * 5 + k * 4) % 12) + 12) % 12;
      spr(F.kpool, x, dv, 0, { col: [200, 70, 196], a: 0.42 * breath, scale: 0.95, layer: 3 });
      spr(F.kshaftA, x, tp, 0, { t: fr, col: [226, 92, 218], a: 0.78 * breath, layer: 3 }); spr(F.kshaftB, x, tp, 0, { t: fr, col: [255, 190, 248], a: 0.6 * breath, layer: 3 });   // 기준점이 위쪽 끝이라 늘 기체보다 아래에 깔림
      for (let j = 0; j < 16; j++) { const life = 3 + 2 * h3(j, k, 441), u0 = t / life + h3(j, k, 442), c = Math.floor(u0), u = u0 - c, q = (h3(j, c, 443 + k) - 0.5) * 2;
        spr(F.kspray, x + sway + q * RR * 0.92, by + (-26 * Math.abs(q) + 46 * u * u) / SQ, 0, { col: [150, 160, 178], a: 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.1)), scale: 0.16 + 0.2 * h3(j, c, 444), t: h3(j, c, 445) * 4, layer: 1 }); }
      for (let j = 0; j < 12; j++) { const a = t * (0.1 + 0.05 * h3(j, k, 446)) + j * 0.5236 + k, rr = RR * (0.42 + 0.6 * h3(j, k, 447)), pz = 8 + 34 * h3(j, k, 448) + 2.6 * Math.sin(t * 0.6 + j * 1.9);
        spr(F.kpebB, Math.round(x + rr * Math.cos(a)), snapY(by + (pz + rr * 0.26 * Math.sin(a)) / SQ), 0, { t: Math.floor(h3(j, k, 449) * 5.99) + 0.5, layer: 1 }); }
      for (let j = 0; j < 14; j++) { const life = 2.2 + 1.6 * h3(j, k, 421), u0 = t / life + h3(j, k, 422), c = Math.floor(u0), u = u0 - c, px = (h3(j, c, 423 + k) - 0.5) * 1.3 * (ir / S), r0 = 134 + 14 * h3(j, c, 426);   // 구덩이의 기기에서 섬 밑의 엔진으로 빨려 올라가는 빛 알갱이
        spr(F.kspray, x + px * (1 - 0.25 * u), y + (r0 - 34 * u) / SQ, 0, { col: [236, 110, 220], a: 0.75 * Math.sin(Math.PI * u), scale: 0.12 + 0.1 * h3(j, c, 427), t: 0, layer: 2 }); }
  } }
  // 떨어뜨릴 수 있는 섬 (규칙은 isle_logic.js): 떨어질 자리의 그림자 → 섬 → 부양기. 추락하면 땅에 파묻힌 아래쪽을 잘라 낸 그림으로 갈아 가며 내려앉고, 먼지 속에서 부서진 섬이나 되돌아온 땅이 드러남
  function liveIsle(q, k, RR) {
    const G = window.G, t = G.t, I = window.CFG.isle, x = wrapX(q.x / S), y = wrapY(q.y / S), gy = y + I.lift / S;
    if (Math.abs(x - wrapX(q.hx / S)) > 2 || q.st === 'down') { const hx = wrapX(q.hx / S), hy = wrapY(q.hy / S) + 146 / SQ; if (q.end !== 'seat' && seen(hx, hy, 60)) spr(F.kpool, hx, hy, 0, { col: [200, 70, 196], a: 0.2 + 0.06 * Math.sin(t * 1.4), scale: 0.95, layer: 3 }); }   // 섬이 떠난 구덩이
    if (!seen(x, y, 230)) return;
    if (q.st === 'down') { isleDown(q, k, x, gy, RR); return; }
    const fall = q.st === 'fall' ? Math.min(1, q.t / I.fall) ** 2.2 : 0, st = q.st === 'stall' ? q.t / I.stall : 0;
    spr(F.kislesh, Math.round(x), snapY(gy - 104 / SQ), 0, { t: k + 0.5, a: q.st === 'float' ? 0.55 + 0.06 * q.n : 0.95, layer: 1, bias: -0.3 });
    if (q.aim) spr(F.kisled, Math.round(x), snapY(gy - 104 / SQ), 0, { t: k + 0.5, col: [198, 255, 106], a: 0.62 + 0.3 * Math.sin(t * 7), layer: 3, bias: 0.4 });   // 둥지가 떨어질 자리에 듦
    if (q.st === 'fall') {   // 내려앉음
      const dz = 84 * fall; spr(F.kislef[k], Math.round(x), snapY(y + (dz - 160) / SQ), 0, { t: Math.min(5, Math.floor(dz / 14)) + 0.5, flash: 3 / 255, layer: 0, bias: -0.2 });
      for (let j = 0; j < 26; j++) { const a = h3(j, k, 471) * TAU, u = (t * 1.9 + h3(j, k, 472)) % 1; spr(F.kdust, x + Math.cos(a) * RR * (0.95 + 0.4 * u), y + dz / SQ + Math.sin(a) * RR * 0.95 + (10 - 46 * u) / SQ, 0, { col: [150, 146, 150], a: 0.7 * fall * (1 - u), scale: 0.8 + 0.9 * u, t: h3(j, k, 473) * 4, layer: 1 }); }
    } else {
      const flick = st ? (h3(Math.floor(t * 22), k, 474) > 0.35 + 0.6 * st ? 0.8 : 0.1) : 1 - 0.17 * q.n; isleAt(k, x, y, RR * S, flick);
    }
    const [sw, bob] = q.st === 'fall' ? [0, 84 * fall] : isleSway(k, t);
    for (const s of q.slots) {
      const lx = Math.round(x + sw + (s.dx * I.ring) / S), ly = snapY(y + (s.dy * I.ring - I.up) / S + bob / SQ), on = !!s.e, e = s.e, up = on ? Math.min(1, (t - (s.onT ?? -9)) / 0.7) : 0;
      kobj(on ? D.klift : D.kliftX, 0, lx, ly, 0, 0, on && e.flash > 0 ? 0.6 : 0, 1, s.a, null);
      if (on) { spr(F.glowdot, lx, ly, 12, { col: [240, 96, 226], a: (0.42 + 0.1 * Math.sin(t * 5 + s.a * 3)) * up, scale: 1.7 + 0.5 * (q.n ? 1 : 0), layer: 2 }); lamps.push(lx, ly, 3, 0); if (up < 1) spr(F.glowdot, lx, ly, 14, { col: [255, 226, 252], a: 1 - up, scale: 3.4 * (1 - 0.5 * up), layer: 2 }); }
      else {   // 꺼짐: 연기와 불티, 다시 켜질 때까지 여섯 칸의 불이 하나씩 들어옴
        const off = t - (s.offT ?? 0), left = q.st === 'float' ? 1 - s.off / I.restart : 0;
        for (let j = 0; j < 7; j++) { const life = 1.3 + 0.6 * h3(j, 1, 475), u0 = t / life + h3(j, 2, 476), c = Math.floor(u0), u = u0 - c; spr(F.kdust, lx + (h3(j, c, 477) - 0.5) * 10 + 7 * u - (q.vx / S) * 0.25 * u, ly, Math.round(4 + 38 * u), { col: j % 3 ? [74, 70, 84] : [112, 104, 116], a: 0.72 * (1 - u) * Math.min(1, u * 6), scale: 0.4 + 0.75 * u, t: h3(j, c, 478) * 4, layer: 1, bias: 6 }); }
        if (off < 1.2) for (let j = 0; j < 9; j++) { const a = h3(j, 3, 479) * TAU, u = off / 1.2; spr(F.glowS, lx + Math.cos(a) * 26 * u, ly + Math.sin(a) * 18 * u, Math.round(10 + 40 * u - 46 * u * u), { col: [255, 170, 240], a: 1 - u, scale: 0.5, layer: 3, bias: 30 }); }
        for (let j = 0; j < 6; j++) { const a = -1.571 + (j * TAU) / 6, lit = left * 6 > j + 1; if (left * 6 > j) spr(F.glowS, lx + Math.cos(a) * 13, ly + Math.sin(a) * 13, 5, { col: [255, 140, 240], a: lit ? 0.95 : 0.5 + 0.5 * Math.sin(t * 12), scale: 0.42, layer: 3, bias: 30 }); }
      }
      if (st) for (let j = 0; j < 5; j++) { const c = Math.floor(t * 14 + j * 3.1); spr(F.glowS, lx + (h3(j, c, 480) - 0.5) * 30, ly + (h3(j, c, 481) - 0.5) * 22, 8, { col: [255, 190, 250], a: 0.9 * h3(j, c, 482), scale: 0.45, layer: 3, bias: 30 }); }
    }
    // 내려앉는 쪽 가장자리에서 돌이 쏟아짐: 섬이 가는 방향을 알려 줌
    const v = Math.hypot(q.vx, q.vy); if (v > 6 || st) { const a0 = Math.atan2(q.vy, q.vx), n = st ? 34 : Math.round(8 + v * 0.16); for (let j = 0; j < n; j++) { const life = 0.9 + 0.5 * h3(j, k, 483), u0 = t / life + h3(j, k, 484), c = Math.floor(u0), u = u0 - c, a = st ? h3(j, c, 485) * TAU : a0 + (h3(j, c, 485) - 0.5) * 1.7, px = x + Math.cos(a) * RR, py = y + Math.sin(a) * RR + (12 + 78 * u * u) / SQ;
      if (j % 2) spr(F.kpebB, Math.round(px), snapY(py), 0, { t: Math.floor(h3(j, c, 486) * 5.99) + 0.5, a: Math.min(1, (1 - u) * 4), layer: 1 }); else spr(F.kspray, px, py, 0, { col: [158, 160, 172], a: 0.7 * Math.sin(Math.PI * u), scale: 0.24 + 0.4 * u, t: h3(j, c, 487) * 4, layer: 1 }); } }
  }
  // 두 섬이 맞부딪친 자리: 맞닿은 선을 따라 섬광이 번지고, 돌먼지와 자홍 불티가 양옆으로 뿜어져 나옴
  function isleSmash(h) {
    const t = window.G.t - h.t0, x = wrapX(h.x / S), y = wrapY(h.y / S); if (t > 3.4 || !seen(x, y, 240)) return;
    const px = -Math.sin(h.a), py = Math.cos(h.a);
    if (t < 0.55) { const u = t / 0.55; spr(F.glowdot, x, y, 10, { col: [255, 226, 200], a: 0.75 * (1 - u), scale: 8 + 9 * u, layer: 2, bias: 40 }); for (let j = -4; j <= 4; j++) spr(F.glowdot, x + px * j * 22, y + py * j * 22, 8, { col: [255, 176, 236], a: 0.5 * (1 - u) * (1 - Math.abs(j) / 6), scale: 3.4, layer: 2, bias: 40 }); }
    for (let j = 0; j < 76; j++) { const d = h3(j, 1, 521) * 0.7, u = (t - d) / (1.5 + 1.2 * h3(j, 2, 522)); if (u <= 0 || u >= 1) continue; const e = 1 - (1 - u) ** 2.4, w = (h3(j, 3, 523) - 0.5) * 210, o = (h3(j, 4, 524) - 0.5) * 2, b = 128 + 60 * h3(j, 5, 525), r = 74 * o * e;
      spr(F.kdust, x + px * w * (1 + 0.35 * e) + Math.cos(h.a) * r, y + py * w * (1 + 0.35 * e) + Math.sin(h.a) * r, Math.round(6 + 40 * e * h3(j, 6, 526)), { col: [b, b * 0.95, b * 0.95], a: 0.9 * (1 - u) ** 1.1 * Math.min(1, u * 14), scale: 1.2 + 2.2 * e, t: h3(j, 7, 527) * 4, layer: 1, bias: 40 }); }
    for (let j = 0; j < 60; j++) { const T1 = 0.7 + 0.9 * h3(j, 1, 531), u = (t - 0.25 * h3(j, 2, 532)) / T1; if (u <= 0 || u >= 1) continue; const a = h3(j, 3, 533) * TAU, w = (h3(j, 4, 534) - 0.5) * 170, v = 40 + 120 * h3(j, 5, 535), e = 1 - (1 - u) ** 2; spr(F.glowS, x + px * w + Math.cos(a) * v * e, y + py * w + Math.sin(a) * v * e, Math.round(14 + 50 * u - 60 * u * u), { col: j % 3 ? [255, 190, 120] : [255, 150, 240], a: 1 - u, scale: 0.55 + 0.3 * h3(j, 6, 536), layer: 3, bias: 44 }); }
  }
  function isleDown(q, k, x, gy, RR) {
    const G = window.G, t = q.t = G.t - q.landT, seat = q.end === 'seat';
    if (!q._skClr) { q._skClr = true; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (i * i + j * j < 18) clearAround({ x: q.x + i * 54, y: q.y + window.CFG.isle.lift + j * 54, r: 34 }); taintCut(x, gy, RR); }
    spr(F.kislef[k], Math.round(x), snapY(gy - 160 / SQ), 0, { t: (seat ? 7 : 6) + 0.5, flash: 3 / 255, layer: 0, bias: -0.2 });
    if (t < 0.5) { const u = t / 0.5; spr(F.glowdot, x, gy, 6, { col: seat ? [214, 255, 226] : [255, 224, 196], a: 0.8 * (1 - u), scale: 14 + 10 * u, layer: 2 }); }
    // 먼지: 가장자리에서 사방으로 낮게 밀려 나가고, 섬 위에도 한동안 자욱함
    if (t < 4.2) { for (let j = 0; j < 90; j++) { const d = h3(j, k, 491) * 0.5, u = (t - d) / (2.2 + 1.4 * h3(j, k, 492)); if (u <= 0 || u >= 1) continue; const a = h3(j, k, 493) * TAU, e = 1 - (1 - u) ** 2.6, r = j < 62 ? RR * (0.92 + (0.35 + 0.6 * h3(j, k, 494)) * e) : RR * 0.9 * h3(j, k, 494), b = 150 + 50 * h3(j, k, 495);
      spr(F.kdust, x + Math.cos(a) * r, gy + Math.sin(a) * r, Math.round(4 + (j < 62 ? 14 : 34) * e), { col: [b, b * 0.96, b * 0.94], a: 0.85 * (1 - u) ** 1.2 * Math.min(1, u * 12), scale: 1.3 + 2.1 * e, t: h3(j, k, 496) * 4, layer: 1, bias: 30 }); } }
    if (seat) { for (let j = 0; j < 22; j++) { const life = 2.4 + 1.6 * h3(j, k, 497), u0 = t / life + h3(j, k, 498), c = Math.floor(u0), u = u0 - c, a = h3(j, c, 499) * TAU, r = RR * Math.sqrt(h3(j, c, 500)) * 0.95; if (t < 0.8) continue; spr(F.kglint, x + Math.cos(a) * r, gy + Math.sin(a) * r, Math.round(6 + 30 * u), { col: [190, 255, 206], a: 0.75 * Math.sin(Math.PI * u) * Math.min(1, 5 / t), t: Math.min(2, Math.floor(3 * Math.sin(Math.PI * u))) + 0.5, layer: 3, bias: 30 }); } }
    else for (let j = 0; j < 16; j++) { const life = 2.6 + 1.6 * h3(j, k, 501), u0 = t / life + h3(j, k, 502), c = Math.floor(u0), u = u0 - c, a = h3(j, 1, 503) * TAU, r = RR * 0.8 * Math.sqrt(h3(j, 2, 504)); spr(F.kdust, x + Math.cos(a) * r + 14 * u, gy + Math.sin(a) * r, Math.round(6 + 60 * u), { col: [70, 66, 80], a: 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.2)) * Math.max(0.35, Math.min(1, 12 / t)), scale: 0.6 + 1.3 * u, t: h3(j, c, 505) * 4, layer: 1, bias: 20 }); }   // 잔해에서 오래 피어오르는 연기
  }
  function taintCut(x, y, R) { for (const [id, q] of taints) if (Math.hypot(U.wrapD(q.x - x, WPX), U.wrapD(q.y - y, WPX)) < R) taints.delete(id); }   // 깔린 적 둘레의 오염도 함께 묻힘

  const lamps = [];   // 이번 프레임에 화면에 든 등불·결정 (x, y, 종류, 모형) — 끝에서 화면 가운데에 가까운 것부터 빛으로 넘김
  function scenery() {
    const W = window.W, G = window.G;
    lamps.length = 0;
    const key = W.seed + ':' + W.theme + (W.dune ? 'n' : '') + ':' + (G.pillars ? G.pillars.length : 0) + ':' + (G.creeps ? G.creeps.length : 0) + ':' + (G.sinks ? G.sinks.length : 0) + ':' + (G.barns ? G.barns.length : 0);
    if (key !== propKey) { propKey = key; props.clear(); }
    if (!VEG) VEG = new Set([D.tree, D.tree2, D.treeD, D.bush, D.palm, D.cactus, D.cactus2, D.rock, D.rockL, D.drock, D.kpineA, D.kpineB, D.kpineC, D.kmaple, D.kbamboo, D.kbush, D.kstone, D.ktreeD, D.kcrysS, D.klantern]);
    const ck = W.seed + ':' + W.theme + (W.dune ? 'n' : '');
    if (ck !== clearKey) { clearKey = ck; cleared.clear(); for (const e of G.enemies) e._skClr = false; if (G.buried) for (const e of G.buried) e._skClr = false; }
    for (const e of G.enemies) if (e.ground && !e._skClr) { e._skClr = true; clearAround(e); }
    if (G.buried) for (const e of G.buried) if (!e._skClr) { e._skClr = true; clearAround(e); }
    const cyw = K / SQ, x0 = Math.floor((camx - bw / 2 - 24) / CELL), x1 = Math.floor((camx + bw / 2 + 24) / CELL);
    const y0 = Math.floor((cyw - (bh / 2 + 10) / SQ) / CELL), y1 = Math.floor((cyw + (bh / 2 + 44) / SQ) / CELL);
    for (let cj = y0; cj <= y1; cj++) for (let ci = x0; ci <= x1; ci++) {
      const wi = ((ci % NC) + NC) % NC, wj = ((cj % NC) + NC) % NC, v = propCell(wi, wj);
      if (v && !(cleared.size && cleared.has(wj * NC + wi))) {
        const ox = v[2] + (ci - wi) * CELL, oy = v[3] + (cj - wj) * CELL;
        if (hid(ox, oy)) continue;
        obj(v[0], v[1], ox, oy, v[4], v[5] || 0, 0, 1, v[2] * 0.37, null);
        if (v[6]) lamps.push(ox, oy, v[6], v[0]);
      }
    }
    for (const r of ruinList()) {
      const x = r[2] + Math.round((camx - r[2]) / WPX) * WPX, y = r[3] + Math.round((cyw - r[3]) / WPX) * WPX;
      if (seen(x, y, 48)) obj(r[0], r[1], x, y, r[4], 0, 0, 1, 0, null);
    }
  }

  // ---------------------------------------------------------------- 천공 석림: 돌기둥
  // 기둥은 서 있는 입체 모형. 금 간 기둥은 깎인 만큼 칠이 바뀌고, 맞으면 번쩍이며 살짝 떨림.
  // 무너질 때는 위에서부터 잘려 나가는 그림 세 장을 차례로 보여 주고(마지막 장이 남는 밑동), 돌덩이가 튀고 먼지가 퍼짐.
  const DUSTC = [214, 184, 142], ORED = [128, 158, 166];   // 마른 흙먼지 / 광석이 부서진 청회색 가루
  function pillars() {
    const G = window.G, L = G.pillars;
    if (!L || !L.length) return;
    for (const pl of L) {
      const x = pl.x / S, y = pl.y / S, rp = pl.r / S;
      if (!seen(x, y, 146) || hid(x, y - 8)) continue;   // 꼭대기까지 화면 밖일 때부터 그림: 여유가 모자라면 화면 끝에서 툭 나타남
      const ph = pl.turn * 7 + pl.size;
      if (pl.peak) {   // 산꼭대기와, 그 벼랑을 타고 떨어지는 폭포 (움직이는 그림 4장)
        if (!seen(x, y, 124)) continue;
        const nm = pl.v ? 'kpeakB' : 'kpeakA'; kobj(D[nm], 0, x, y, 0, 0, 0, 1, 0, null); kobj(D[nm + '_w'], 0, x, y, 0, 0, 0, 1, 0, null);
        if (pl.v) lamps.push(x + 15, y + 10, 1, D.kpav);
      } else if (!pl.dead) {
        // 맞는 동안만 떨림. 마지막에는 빛이 차오르며 심하게 떨다가 터짐
        const k = pl.hp / pl.maxHp, hit = G.t - pl.hitT, H = pl.size ? 82 : 64, dy = pl.dying ? Math.min(1, (G.t - pl.dying) / window.CFG.karst.fall.dying) : 0, cr = pl.crackT != null ? Math.max(0, 1 - (G.t - pl.crackT) / 0.45) : 0;
        const amp = dy ? 1 + dy * 1.6 : hit < 0.12 || cr > 0.4 ? 1 : 0, sh = Math.round(Math.sin(G.t * 90) * amp);
        kobj(D['pilc' + pl.size], k > 0.66 ? 0 : k > 0.33 ? 1 : 2, x + sh, y, 0, 0, dy ? 0.15 + 0.7 * dy * (0.6 + 0.4 * Math.sin(G.t * 70)) : cr > 0.7 ? 0.5 : pl.flash > 0 ? 0.16 : 0, 1, 0, null);   // 맞을 때는 옅게만 번쩍임: 금 가는 모습이 가려지지 않게
        const gl = Math.max(cr, dy); if (gl > 0) for (const f of [0.35, 0.75]) spr(F.glowdot, x, y, Math.round(H * f), { col: [255, 196, 84], a: 0.75 * gl, scale: (pl.size ? 1.7 : 1.3) * (0.8 + 0.5 * gl), layer: 2 });
        // 결정: 늘 은은하게 숨 쉬듯 빛나고, 기체가 다가오면 면이 기체 쪽부터 비치며 둘레까지 반짝임
        const P = G.player, ddx = (P.x - pl.x) / S, ddy = (P.y - pl.y) / S, dd = Math.hypot(ddx, ddy), nr = Math.max(0, Math.min(1, (150 - dd) / 95)), br = 0.5 + 0.5 * Math.sin(G.t * 1.7 + ph), top = pl.size ? 84 : 64;
        spr(F.glowdot, x, y, top, { col: [255, 178, 56], a: 0.2 + 0.12 * br + 0.12 * nr, scale: (pl.size ? 1.7 : 1.35) + 0.12 * br, layer: 2 }); spr(F.glowdot, x, y, H * 0.45, { col: [240, 140, 30], a: 0.1 + 0.05 * br, scale: pl.size ? 1.9 : 1.5, layer: 2 });
        if (pl.flH > 0) {   // 화염에 달궈짐: 속이 주황으로 달아오르고 불티가 기둥을 타고 오름
          const h = pl.flH; for (const f of [0.2, 0.5, 0.8]) spr(F.glowdot, x, y, Math.round(H * f), { col: [255, 104, 26], a: 0.5 * h, scale: pl.size ? 1.9 : 1.5, layer: 2 });
          for (let i = 0; i < 12; i++) { const life = 0.5 + 0.4 * h3(i, 1, 461), u0 = G.t / life + h3(i, 2, 462), c = Math.floor(u0), u = u0 - c, a = h3(i, c, 463) * TAU; spr(F.glowS, x + Math.cos(a) * rp * 0.95, y + Math.sin(a) * rp * 0.4, Math.round(H * (0.1 + 0.95 * u)), { col: u < 0.4 ? [255, 226, 130] : [255, 128, 36], a: h * Math.sin(Math.PI * u), scale: 0.42 * (1 - 0.4 * u), layer: 3, bias: 40 }); }
        }
        // 둘레를 천천히 떠도는 결정 조각: 부술 수 있다는 표시. 부딪히는 둘레에 바짝 붙어 돌고, 무너질 때는 안으로 빨려 듦
        for (let i = 0, n = pl.size ? 3 : 2; i < n; i++) { const a = G.t * (0.5 + 0.9 * (1 - k)) + ph + (i * TAU) / n, r = (rp * 1.3 + 5) * (1 - 0.8 * dy), z = H * (0.52 + 0.13 * i) + 3 * Math.sin(G.t * 1.1 + i * 2.1 + ph); const zi = Math.round(z), oy = y + Math.sin(a) * r; obj(D.korb, 0, Math.round(x + Math.cos(a) * r), (Math.round(oy * SQ - z) + zi) / SQ, a * 1.4, zi, 0, 1, 0, null); }   // 자리와 높이를 한 번에 반올림: 따로 하면 1점씩 떨림
        for (let i = 0; i < 2 + Math.round(9 * nr); i++) {   // 반짝임: 앞의 둘은 늘 드문드문, 나머지는 기체가 가까울 때만
          const life = (i < 2 ? 2.6 : 0.8) + 0.7 * h3(i, 1, 451), u0 = G.t / life + h3(i, pl.size + 3, 452) + ph, c = Math.floor(u0), u = u0 - c, w = i < 2 ? 0.22 : 0.6; if (u > w) continue;
          const v = u / w, gnd = i >= 7, a = h3(i, c, 453) * TAU, r = gnd ? rp * (1.3 + 1.7 * h3(i, c, 454)) : rp * 0.75 * h3(i, c, 454), z = gnd ? 2 : top * (0.35 + 0.68 * h3(i, c, 455));
          spr(F.kglint, x + Math.cos(a) * r, y + Math.sin(a) * r * (gnd ? 1 : 0.4), Math.round(z), { col: gnd ? [255, 206, 110] : [255, 252, 236], a: (gnd ? 0.6 : 0.95) * Math.sin(Math.PI * v), t: Math.min(2, Math.floor(3 * Math.sin(Math.PI * v))) + 0.5, layer: 3, bias: 40 });
        }
        if (nr > 0) {   // 비침: 기체가 있는 쪽 면에 맺힌 빛줄기. 기체가 지나가면 따라 미끄러지고
          const sx = ddx / (dd || 1), z = H * 0.52 - (ddy / (dd || 1)) * 9; spr(F.kstreak, x + sx * rp * 0.62, y + 2, Math.round(z), { col: [255, 252, 240], a: 0.8 * nr, layer: 3, bias: 40 }); spr(F.kstreak, x + sx * rp * 0.62 - sx * 7, y + 2, Math.round(z - 7), { col: [255, 226, 160], a: 0.45 * nr, layer: 3, bias: 40 });
        }
        lamps.push(x, y, 2, Math.max(gl, 0.35 * nr, 0.8 * (pl.flH || 0)));
      } else {
        const t = G.t - pl.fallT, f = t < 0.14 ? 0 : t < 0.32 ? 1 : 2;
        kobj(D['pilc' + pl.size + '_f' + f], 0, x + (t < 0.4 ? Math.round(Math.sin(t * 80) * 1.5) : 0), y, 0, 0, t < 0.08 ? 0.7 : 0, 1, 0, null);
        if (t < 0.3) { const u = t / 0.3, H0 = pl.size ? 40 : 32; spr(F.glowdot, x, y, H0, { col: [255, 214, 120], a: (1 - u) * 0.95, scale: 2 + 4.5 * u, layer: 2 }); spr(F.glowdot, x, y, H0, { col: [255, 255, 255], a: (1 - u) ** 2, scale: 1.2 + 1.2 * u, layer: 2 }); lamps.push(x, y, 2, 2 * (1 - u)); }   // 터지는 빛
        for (let i = 0; i < 5; i++) { const life = 1.6 + h3(i, 1, 431), u = ((t / life + h3(i, 2, 432)) % 1), a0 = Math.min(1, t / 0.6) * Math.max(0, 1 - t / 14); if (a0 > 0) spr(F.glowS, x + (h3(i, Math.floor(t / life), 433) - 0.5) * rp * 1.6, y, Math.round(6 + 26 * u), { col: [255, 180, 70], a: a0 * Math.sin(Math.PI * u) * 0.8, scale: 0.35, layer: 2 }); }   // 밑동에 한동안 남는 잔광
        if (t < 1.6) {
          const H = pl.size ? 64 : 52;
          for (let i = 0; i < 16; i++) {   // 먼지: 기둥 높이를 따라 피어올라 옆으로 퍼지며 가라앉음
            const a = h3(i, 2, 77) * TAU, u = t / (1.1 + 0.5 * h3(i, 4, 78)); if (u >= 1) continue;
            const d = rp * 0.5 + (16 + 26 * h3(i, 6, 79)) * (1 - (1 - u) * (1 - u)), z = H * h3(i, 8, 80) * (1 - u * 0.8) + 3;
            spr(F.kdust, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, Math.round(z), { col: ORED, a: 0.72 * (1 - u), scale: 0.8 + 1.1 * u + 0.6 * h3(i, 10, 81), t: h3(i, 12, 82) * 4, layer: 1 });
          }
        }
      }
    }
  }

  // 광석에서 튄 조각. 골짜기 아래로 떨어지면 화면에서 같은 점이 되는 남쪽 자리로 옮겨 그림
  function oreBits() {
    const L = window.G.oreBits; if (!L) return;
    for (const b of L) {
      const x = b.x / S, y0 = b.y / S; if (!seen(x, y0, 60)) continue;
      const [y, z] = onKarst(y0, Math.round(b.z)), u = b.t / b.T, fade = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
      if (b.k === 1) { spr(F.glowS, x, y, z, { col: [255, 184, 70], a: 0.7 * fade, scale: 0.6 * b.s, layer: 2 }); if (fade > 0.25) obj(D.kshard, 0, x, y, b.a, z, 0, b.s * (0.5 + 0.5 * fade), 0, null); }
      else kobj(b.k === 2 ? D.kslab : D.pilchunk, 0, x, y, b.a, z, 0, b.s * (0.45 + 0.55 * fade), 0, null);
    }
  }

  // ---------------------------------------------------------------- 적
  const dmg = (e) => { if (!e.maxHp) return 0; const k = e.hp / e.maxHp; return k > 0.66 ? 0 : k > 0.33 ? 1 : k > 0.15 ? 2 : 3; };
  // 철갑: 다가가면 기둥이 한 장씩 솟고, 맞는 장은 번쩍이고 금이 가며, 깨지면 밑동만 남음
  function plates(e, x, y) {
    const t = window.G.t, P = e.plate, hp0 = window.CFG.isle.plate.hp; if (P.upT == null) return;
    P.a.forEach((q, i) => {
      const u = (t - P.upT - 0.08 - i * 0.11) / 0.32; if (u <= 0) return; const px = x + Math.cos(q.a) * 33, py = y + Math.sin(q.a) * 33, off = q.offT != null, hit = t - q.hitT;
      kobj(D['kplate' + i + (off ? 'x' : u < 0.4 ? '_0' : u < 0.8 ? '_1' : q.hp < hp0 * 0.5 ? 'c' : '')], 0, px, py, 0, 0, !off && hit < 0.06 ? 0.28 : 0, 1, 0);
      const w = off ? (t - q.offT) / 0.9 : (u - 0.2) / 2.4; if (w > 0 && w < 1) for (let j = 0; j < 9; j++) { const a = h3(j, i, 611) * TAU, r = (off ? 26 : 13) * (1 - (1 - w) ** 2) * (0.5 + h3(j, i, 612)), b = 96 + 60 * h3(j, i, 613); spr(F.kdust, px + Math.cos(a) * r, py + Math.sin(a) * r, Math.round(3 + (off ? 22 : 8) * w), { col: [b, b * 0.96, b * 1.04], a: 0.75 * (1 - w), scale: 0.6 + 0.9 * w, t: h3(j, i, 614) * 4, layer: 1, bias: 8 }); }
      if (off && t - q.offT < 0.25) spr(F.glowdot, px, py, 12, { col: [214, 150, 255], a: 1 - (t - q.offT) / 0.25, scale: 3, layer: 2, bias: 8 });
    });
  }
  function hiveOpen(e) {   // 꽃잎이 벌어진 정도 0..3 (예전 그림의 hiveBloom 과 같은 박자)
    const b = e.bloom;
    if (b == null) return 0;
    let o;
    if (b < 0.35) o = 0; else if (b < 0.62) o = (b - 0.35) / 0.27; else if (b < 0.95) o = 1; else o = Math.max(0, 1 - (b - 0.95) / 0.35);
    return Math.max(0, Math.min(3, Math.round(o * 3)));
  }
  // ---- 오염 자국: 지상의 적이 자리 잡은 땅은 검보라 진액으로 물듦 (바다 위는 기름막). 적이 죽어도 자국은 남음
  const taints = new Map(), TAINT = { turret: 1, sam: 1.08, leech: 1.3 };
  let taintKey = '', taintT = 0;
  function taintDraw() {
    const W = window.W, G = window.G, key = W.seed + ':' + W.theme;
    if (key !== taintKey || G.t < taintT - 0.5) { taintKey = key; taints.clear(); }
    taintT = G.t;
    for (const e of G.enemies) {
      const k0 = TAINT[e.type];
      if (!k0 || e.dead || e._skT) continue;
      e._skT = true;
      const wx = ((e.x % 5120) + 5120) % 5120, wy = ((e.y % 5120) + 5120) % 5120, id = Math.round(wx / 8) + ':' + Math.round(wy / 8);
      if (!taints.has(id)) taints.set(id, { x: wx / S, y: wy / S, k: k0, sea: !!e.sea, v: Math.floor(h3(Math.round(wx), Math.round(wy), 7) * 6), t0: G.t > 1.5 ? G.t : -9 });
    }
    const cyw = K / SQ;
    for (const q of taints.values()) {
      const x = q.x + Math.round((camx - q.x) / WPX) * WPX, y = q.y + Math.round((cyw - q.y) / WPX) * WPX;
      if (!seen(x, y, 90) || hid(x, y)) continue;
      const a = Math.min(1, (G.t - q.t0) / 1.6), sc = q.k * (0.5 + 0.5 * a) * (W.theme === 'isles' && !q.sea ? 0.74 : 1), fh = q.sea ? 60 : 72;
      const il = W.theme === 'isles';
      spr(W.theme === 'karst' ? F.taintK : q.sea ? (il ? F.taintIS : F.taintS) : il ? F.taintI : F.taint, x, y + 4 - ((fh / 2) * sc) / SQ, 0, { scale: sc, t: (q.v % (q.sea ? 2 : 3)) + 0.5, a: il ? 1 : q.sea ? a * 0.9 : a, layer: 1 });
    }
  }
  function enemies() {
    const G = window.G;
    taintDraw();
    if (G.barnRest) for (const q of G.barnRest) { const x = q.x / S, y = q.y / S; if (seen(x, y, 40)) obj(q.kind === 'ring' ? D.barnRs : D.barnBs, 0, x, y, (q.na || 0) - Math.PI / 2, 0, 0, 1, 0); }   // 깨진 따개비의 밑동
    rifts(G); eyeBoss();
    for (const e of G.enemies) {
      if (e.dead || e.under || !SK.ported[e.type]) continue;
      const x = e.x / S, y = e.y / S;
      if (!seen(x, y, e.type === 'leech' ? 220 : 90)) continue;
      const fl = e.flash > 0 ? (e.type === 'boss' ? 0.25 : 0.7) : 0;
      switch (e.type) {
        case 'shooter': case 'swarm': {
          let sc = e.type === 'swarm' ? 1.2 : 1, alt = AIR - 4;   // 돌진형은 20% 크게
          if (e.emerge && G.t - e.born < e.emerge) { const ek = (G.t - e.born) / e.emerge; sc *= 0.35 + 0.65 * (1 - (1 - ek) * (1 - ek)); alt = 6 + (AIR - 10) * ek; }
          if (e.bhT > 0) sc *= 1 - 0.6 * (e.bhK || 0);   // 블랙홀에 빨려들수록 작아짐
          obj(D[e.type], dmg(e), x, y, e.a - Math.PI / 2, alt, fl, sc, e.x * 0.013 + e.y * 0.007);
          break;
        }
        case 'turret': case 'sam': {
          const rise = e.rise != null && e.rise < 1 ? Math.max(0.2, e.rise) : 1;
          if (e.sea) obj(D.raft, 0, x, y, 0, 0, 0, 1, e.x * 0.01);
          else obj(D.pad, 0, x, y, (e.x * 0.37) % TAU, 0, 0, 1);
          obj(D[e.type], dmg(e), x, y, e.type === 'turret' ? e.a - Math.PI / 2 : 0, e.sea ? 6 : 1, fl, rise, 0);
          break;
        }
        case 'jelly': {   // 위아래로 오르내리며 헤엄: 오므렸다 폄
          const pk = Math.max(0, Math.sin((e.pulse || 0) * TAU)), z = e.z || 0;
          obj(D.jelly, dmg(e), x, y, e.spin || 0, AIR - 8 + Math.round(z * 9), fl, (1 - 0.08 * pk) * (1 + 0.1 * z), 0);
          break;
        }
        case 'gnat': obj(D.gnat, 0, x, y, e.a - Math.PI / 2, AIR - 2, fl, 1, (e.sd || 0) * 3); break;
        case 'larva': obj(D.larva, 0, x, y, e.a - Math.PI / 2, AIR - 3, fl, 1, (e.sd || 0) * 3); break;
        case 'wasp': wasp(e, x, y, fl); break;
        case 'warden': phaser(e, x, y, fl); break;
        case 'dummy': { const up = Math.min(1, (G.t - e.born) / 0.25), sc = (0.3 + 0.7 * up) * (e.bhT > 0 ? 1 - 0.5 * (e.bhK || 0) : 1); obj(D.dummy, 0, x, y, now * 0.5 + e.hx * 0.01, AIR - 4 + Math.round(Math.sin(now * 2 + e.hx) * 1.5), fl * 0.6, sc, 0); break; }   // 훈련 표적
        case 'lifter': break;   // 섬과 함께 그림 (isleLifts)
        case 'dummyG': obj(D.dummyG, 0, x, y, 0, 0, fl * 0.6, Math.min(1, 0.3 + (G.t - e.born) * 2.8), 0); break;
        case 'manta': manta(e, x, y, fl); break;
        case 'carrier': carrier(e, x, y, fl); break;
        case 'gasbag': {
          const d = window.CFG.enemy.gasbag, up = e.up == null ? 1 : e.up, fz = e.fuse != null ? 1 - Math.max(0, e.fuse) / d.fuse : 0;
          const sc = (0.4 + 0.6 * (1 - (1 - up) * (1 - up))) * (1 + 0.35 * fz), bob = Math.round(Math.sin(now * 2.2 + (e.sd || 0) * 30) * 1.5);
          obj(D.gasbag, fz > 0 && Math.sin(now * (30 + 50 * fz)) > 0 ? 1 : 0, x, y, 0, Math.max(0, Math.round(up * (AIR - 8)) - bob), fl, sc, (e.sd || 0) * 5);
          break;
        }
        case 'barnacle': {   // 덮개판이 벌어진 정도에 따라 3장 가운데 하나. 진드기 등껍질 위의 것은 그 높이에 얹음
          const op = e.op || 0, ck = e.clink != null ? G.t - e.clink : 9;
          obj(D['barn' + (e.kind === 'brood' ? 'B' : 'R') + (op < 0.15 ? 0 : op < 0.6 ? 1 : 2)], dmg(e), x + (ck >= 0 && ck < 0.1 ? (Math.sin(now * 90) > 0 ? 1 : -1) : 0), y, (e.na || 0) - Math.PI / 2, SK.barnAlt(e), ck >= 0 && ck < 0.14 ? 0.6 : fl, 1, 0);
          break;
        }
        case 'leech': leech(e, x, y, fl); break;
        case 'hive': obj(D['hive' + hiveOpen(e)], 0, x, y, 0, 0, fl * 0.5, 1, 0); if (e.plate) plates(e, x, y); break;
        case 'boss': {
          const bob = Math.round(Math.sin(now * 0.9) * 3);
          obj(D.boss, e.hp < e.maxHp * 0.5 ? 1 : 0, x, y, 0, AIR - 16 + bob, fl, 1, 0);
          break;
        }
      }
    }
  }

  // 광선 갑충: 몸 + 부푸는 배 + 꼬리 마디 사슬 (마디 위치는 예전 그리기가 계산해 e._uv 로 넘김: 몸 기준 앞 u · 오른쪽 v, 화면 점)
  const WASP_R = [3, 2.9, 2.8, 2.7, 2.6, 2.5, 2.4, 2.3, 2.2, 2.1, 2, 1.9, 1.8, 1.7];
  function wasp(e, x, y, fl) {
    const dW = window.CFG.enemy.wasp, A = e.face != null ? e.face : e.a, fx = Math.cos(A), fy = Math.sin(A), turn = A - Math.PI / 2;
    let sw = 0;
    if (e.lst === 'aim') { const k = 1 - e.lt / dW.aim; sw = k > 0.6 ? 2 : k > 0.2 ? 1 : 0; } else if (e.lst === 'fire') sw = 2; else if (e.lst === 'rest') sw = e.lt > 0.25 ? 1 : 0;
    const uv = e._uv;
    if (uv) for (let i = 0; i < uv.length; i++) {
      const u = uv[i][0], v = uv[i][1], last = i === uv.length - 1;
      obj(D.orb, last ? 4 : 0, x + fx * u - fy * v, y + fy * u + fx * v, 0, AIR - 8 + (i > 3 ? 1 : 0), fl, last ? 0.7 + 0.2 * sw : (WASP_R[i] || 1.7) / 3, 0);
    }
    obj(D['waspAbd' + sw], sw ? 1 : 0, x - fx * 6.5, y - fy * 6.5, turn, AIR - 10, fl, 1, 0);
    obj(D.wasp, dmg(e), x, y, turn, AIR - 8, fl, 1, (e.sd || 0) * 3);
  }
  // 순간이동 적: 떠날 때는 안으로 오그라들고, 도착하면 하얗게 번쩍이며 펼쳐짐
  function phaser(e, x, y, fl) {
    const G = window.G, d = window.CFG.enemy[e.type], fx = Math.cos(e.a), fy = Math.sin(e.a), al = AIR - 4 + Math.round(Math.sin(now * 2 + (e.sd || 0) * 20) * 1.2);
    let sc = 1;
    // 떠날 때: 뒤에 열린 문으로 천천히 끌려가다 끝에 훅 빨려 듦 / 도착: 문 안쪽 깊은 곳에서 작게 달아오른 채 미끄러져 나와 식음
    if (e.tp) { const u = Math.min(1, e.tp.t / e.tp.T), v = Math.max(0, (u - 0.25) / 0.75), s3 = v * v * v; sc *= 1 - 0.86 * s3; fl = Math.max(fl, 0.25 * u + 0.7 * s3); x -= fx * 5 * v; y -= fy * 5 * v; }
    const l = e.landT != null ? G.t - e.landT : 9; if (l < 0.34) { const v = 1 - Math.min(1, l / 0.2), q = v * v * v; sc *= 1 - 0.8 * q; x -= fx * 9 * q; y -= fy * 9 * q; fl = Math.max(fl, 0.95 * (1 - l / 0.34) ** 1.4); }
    if (e.bhT > 0) sc *= 1 - 0.6 * (e.bhK || 0);
    const aim = e.wst === 'aim', k = aim ? 1 - Math.max(0, e.st) / d.aim : 0, lk = aim && e.st <= d.lock, sh = e.shotT != null ? G.t - e.shotT : 9;
    if (aim && e.len > 0) {   // 조준선: 따라다니는 동안은 옅고 가늘게, 방향이 굳으면 또렷하게
      const L0 = 22, L1 = e.len / S, sx = (q) => x + fx * q - camx + (bw >> 1) - shx, sy = (q) => (y + fy * q) * SQ - SK.oy - AIR, l0 = SK.lift; SK.lift = AIR;
      if (L1 > L0) SK.cline(sx(L0), sy(L0), sx(L1), sy(L1), lk ? '#fff0cc' : '#ff9a30', lk ? 0.95 : 0.22 + 0.3 * k, 1, 3); SK.lift = l0;
    }
    const kick = sh < 0.25 ? 4 * (1 - sh / 0.25) : 0;
    const wing = aim ? (k > 0.35 ? 0 : 1) : sh < 0.12 ? 0 : sh < 0.3 ? 1 : e.wst === 'land' || e.tp ? 1 : 2;   // 날개: 겨눌 때 접히고, 쏜 뒤 활짝 열림
    const up = e.tp || l < 0.42 ? 20 : 0;   // 문을 드나드는 동안은 화면 자리는 그대로 두고 높이만 올려 문 앞에 보이게 함
    obj(D['warden' + wing], dmg(e), x - fx * kick, y - fy * kick + up / SQ, e.a - Math.PI / 2, al + up, fl, sc, (e.sd || 0) * 3);
    if (aim || sh < 0.12) spr(F.glowdot, x + fx * 22, y + fy * 22, al + 1, { col: sh < 0.12 ? [255, 244, 214] : [255, 150, 50], a: sh < 0.12 ? 1 : 0.25 + 0.7 * k, scale: sh < 0.12 ? 1.3 : 0.3 + 0.45 * k, layer: 2, bias: 6 });
  }
  // 차원문: 도착할 자리와 떠나는 자리에 함께 열림. 빛이 속으로 감겨 들고, 튀어나오면 충격파를 남기고 닫힘
  function rifts(G) {
    const gate = (x, y, u, sc, a) => {   // u: 벌어진 정도 0..1
      if (u <= 0) return; const n = u >= 0.99 ? 12 + (Math.floor(now * 14) & 3) : Math.min(11, Math.floor(u * 12));
      spr(F.glowdot, x, y, AIR - 6, { col: [230, 110, 24], a: 0.6 * u * a, scale: (1 + 1.1 * u) * sc, layer: 1, bias: -8 });
      spr(F.kgateV, x, y, AIR - 6, { t: n + 0.5, a: 0.94 * a, scale: sc, layer: 1 }); spr(F.kgateR, x, y, AIR - 6, { t: n + 0.5, a, scale: sc, layer: 1, bias: 0.5 });   // bias 를 음수로 주면 문 아래쪽이 땅 밑으로 셈해져 잘림
      light(x, y, 58 * sc, 1.3 * u * a, [1.4, 0.8, 0.3]);
    };
    const pull = (x, y, t, k, n, R) => { for (let i = 0; i < n; i++) { const c = t / 0.26 + i * 0.27, v = c % 1, a = i * 2.4 + Math.floor(c) * 1.9 + v * 1.5, r = R * (1 - v) ** 1.3 + 2; spr(F.glowS, x + Math.cos(a) * r, y + Math.sin(a) * r, AIR - 4, { col: [255, 206, 126], a: k * Math.sin(Math.PI * v), scale: 0.3 + 0.35 * v, layer: 3 }); } };   // 둘레의 빛 알갱이가 감겨 듦
    const ease = (t, T) => Math.min(1, t / (T * 0.75));
    for (const e of G.enemies) {
      if (e.dead || !e.tp) continue; const w = e.tp, u = ease(w.t, w.T), x0 = e.x / S - Math.cos(e.a) * 6, y0 = e.y / S - Math.sin(e.a) * 6, x = (e.x + w.dx) / S, y = (e.y + w.dy) / S;
      if (seen(x0, y0, 60)) { gate(x0, y0, u, 0.8, 1); pull(x0, y0, w.t, 0.9 * u, 9, 24); }
      if (seen(x, y, 60)) { gate(x, y, u, 1, 1); pull(x, y, w.t, 0.95 * u, 14, 38); }
    }
    for (const w of G.wardUp || []) {   // 광석에서 나오는 중: 광석의 빛이 문으로 흘러 들어감
      const px = w.pl.x / S, py = w.pl.y / S, x = px + w.dx / S, y = py + w.dy / S, u = ease(w.t, w.T); if (!seen(x, y, 90)) continue;
      gate(x, y, u, 1, 1); pull(x, y, w.t, 0.95 * u, 12, 38);
      for (let i = 0; i < 14; i++) { const v = (w.t / 0.3 + i / 14) % 1, b = Math.sin(v * Math.PI) * Math.sin(i * 2.1) * 12; spr(i % 4 ? F.glowS : F.kglint, px + (x - px) * v - (w.dy / S) * 0.012 * b, py + (y - py) * v + (w.dx / S) * 0.012 * b, AIR + 14 * (1 - v), { col: [255, 200, 96], t: 1.5, a: Math.min(1, u * 2.5) * Math.sin(Math.PI * v), scale: i % 4 ? 0.55 : 0.8, layer: 3 }); }
    }
    for (const w of G.warps || []) {
      const x = w.x / S, y = w.y / S, t = w.t / w.T; if (!seen(x, y, 90)) continue;
      if (w.out) {   // 떠난 자리: 고리가 오므라들며 문이 닫히고, 한 점으로 번쩍
        gate(x, y, 0.98 * (1 - t) ** 1.2, 0.8, 1 - t * 0.4); spr(F.kwave, x, y, AIR - 4, { col: [255, 176, 92], a: 0.55 * (1 - t), scale: 0.75 * (1 - t) + 0.05, layer: 3 });
        const f = Math.max(0, 1 - Math.abs(t - 0.75) / 0.25); if (f > 0) spr(F.glowdot, x, y, AIR - 4, { col: [255, 226, 170], a: f, scale: 0.9 * f, layer: 3 });
      } else {   // 도착: 활짝 열린 문 앞에서 충격파와 불티가 퍼지고, 빠져나온 뒤(절반쯤) 문이 닫힘
        const c = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55, f = 1 - Math.min(1, t / 0.3), wv = 1 - (1 - Math.min(1, t / 0.75)) ** 3;
        gate(x, y, c >= 1 ? 1 : 0.98 * c, 1 + 0.18 * f, 1); if (f > 0) { spr(F.glowdot, x, y, AIR, { col: [255, 232, 190], a: 0.95 * f, scale: 1.4 + 1.2 * (1 - f), layer: 2 }); light(x, y, 90, 2.4 * f, [1.4, 0.95, 0.5]); }
        if (t < 0.75) spr(F.kwave, x, y, AIR - 4, { col: [255, 176, 92], a: 0.6 * (1 - t / 0.75) ** 1.5, scale: 0.35 + 1.25 * wv, layer: 3 });
        for (let i = 0; i < 12; i++) { const a = i * 0.5236 + Math.sin(i * 7.3) * 0.25, r = (18 + 26 * Math.abs(Math.sin(i * 3.7))) * wv; spr(i % 3 ? F.glowS : F.kglint, x + Math.cos(a) * r, y + Math.sin(a) * r, AIR - 2, { col: [255, 208, 128], t: 1.5, a: Math.max(0, 1 - t * 1.25), scale: i % 3 ? 0.6 * (1 - t * 0.6) : 0.8, layer: 3 }); }
      }
    }
  }
  // 모래바람 가오리: 날갯짓 6장 / 예고(V자) / 돌진(젖힘) 가운데 골라 그림. 꼬리는 끌려오는 사슬 (e._tl: 월드 좌표)
  function manta(e, x, y, fl) {
    const A = e.face != null ? e.face : e.a, wk = e._wk || 0, dk = e._dk || 0, bk = e._bk || 0, steel = (e._hk || 0) > 0.45 ? 4 : 0;
    const def = dk > 0.5 ? D.mantaD : wk > 0.5 || bk > 0.5 ? D.mantaW : D['manta' + (((Math.floor(((e._wp || 0) % TAU) / TAU * 6) % 6) + 6) % 6)];
    const tl = e._tl;
    if (tl) for (let i = 1; i < tl.length; i++) obj(D.orb, 5, x + (tl[i].x - e.x) / S, y + (tl[i].y - e.y) / S, 0, AIR - 6, fl, 0.42 - 0.02 * i, 0);
    const jx = wk > 0.5 ? Math.round(Math.sin(now * 47 + (e.sd || 0) * 7) * (wk - 0.4) * 1.4) : 0;
    obj(def, steel + dmg(e), x + jx, y, A - Math.PI / 2, AIR - 10, fl, 1, 0);
  }
  // 군체 모함: 큰 갓(문 열림 3단계) + 뒤로 끌리는 긴 촉수 8가닥 + 둘레의 짧은 촉수
  function carrier(e, x, y, fl) {
    const G = window.G, U = window.U, K = window.CFG.enemy.carrier, chg = e.cst === 'windup' ? 1 - Math.max(0, e.ct) / K.windup : 0, ln = e.cst === 'launch' ? 1 : 0;
    const pul = Math.sin((e.ph || 0) * 2.4), pk = Math.max(0, pul), sc = 1 + 0.03 * pul + 0.08 * chg * chg - 0.04 * ln, mvA = e.a + Math.PI, Rx = 32, Ry = 27;
    const tent = (a0, len, segs, th0, bulb, ph, sway, flow) => {
      let px = x + Math.cos(a0) * Rx * sc * 0.92, py = y + Math.sin(a0) * Ry * sc * 0.92, a = a0;
      for (let j = 1; j <= segs; j++) {
        const k = j / segs; a += U.angDiff(a, mvA) * (flow || 0.1) * k + Math.sin(G.t * 3.3 + ph - j * 0.75) * sway;
        const sl = (len / segs) * (1 + 0.25 * pk); px += Math.cos(a) * sl; py += Math.sin(a) * sl;
        obj(D.orb, bulb && j === segs ? 4 : 3, px, py, 0, AIR - 12 - Math.round(k * 6), fl, bulb && j === segs ? 0.45 : (th0 / 3) * (1 - k * 0.6) * 0.62, 0);
      }
    };
    for (let i = 0; i < 8; i++) tent(mvA + (i - 3.5) * 0.26, 22 + ((i * 7) % 3) * 6, 9, 3, true, i * 1.9, 0.11);
    for (let i = 0; i < 16; i++) { const a0 = ((i + 0.25) / 16) * TAU; if (Math.abs(U.angDiff(a0, mvA)) < 0.9) continue; tent(a0, (12 + (i % 3) * 4) * (0.85 + 0.3 * pk), 6, 2, false, i * 0.8, 0.2, 0.32 * (1 - 0.6 * pk)); }
    const g = e.gate || 0;
    obj(D['carrier' + (g > 0.7 ? 2 : g > 0.25 ? 1 : 0)], dmg(e), x, y, 0, AIR - 14, fl * 0.5, sc, 0);
  }

  // ---------------------------------------------------------------- 4차: 따개비 높이 · 거머리 촉수 · 문어 다리 · 잠행충 · 유정 진드기
  // 진드기 등껍질 위에 난 따개비는 둥근 껍질의 그 자리 높이에 얹음 (그 밖에는 땅)
  SK.barnAlt = function (e) {
    const G = window.G, L = G.oilTicks;
    if (!L) return window.W.dune ? 7 : 0;
    for (const T of L) {
      if (T.gone) continue;
      // 껍질 반쪽은 열린 만큼 옆으로 밀려나 있음: 이음매에서 잰 거리로 둥근 껍질의 높이를 구함
      const K = window.CFG.tick, sh = T.dead ? 1 : T.sh, dx = Math.abs(e.x - T.x) / S - (K.slide / S) * sh, d = Math.hypot(Math.max(0, dx), (e.y - T.y) / S + 3);
      if (dx > -3 && d < 56) return Math.round(6 + (K.lz / S) * 0.25 * sh + 36 * Math.sqrt(Math.max(0, 1 - (d / 56) * (d / 56))));
    }
    return window.W.dune ? 7 : 0;   // 새 사막: 벼랑 밑동에 매달림
  };
  // 거머리 촉수: 살덩이 몸통 + 예전 그리기가 계산한 촉수 마디(e._tent: 월드 좌표, z 0..1 높이, w 굵기)를 공 사슬로 + 끝의 빨판
  function leech(e, x, y, fl) {
    const T = e._tent, Rm = Math.max(4, Math.round(e.r / S));
    obj(D.pad, 0, x, y, (e.x * 0.37) % TAU, 0, 0, 1.25);
    obj(D.leech, dmg(e), x, y, (e.lseed || 0), 1, fl, Rm / 9.5, (e.lseed || 0));
    if (!T || !T.pts) return;
    const top = AIR - 12, P = T.pts;
    for (let i = 1; i < P.length; i++) {
      const q = P[i], w = Math.max(2, q.w);
      // 땅에서 8px 넘게 뜬 마디는 그림자 없는 구슬: 마디 그림자가 점줄로 이어져 기체 그림자까지 닿으면 촉수가 더 길게 늘어난 것처럼 보임
      { const alt = Math.round(q.z * top - w * 0.3); obj(alt > 8 ? D.orbH : D.orb, !T.hit && i % 4 === 2 ? 7 : 3, q.x / S, q.y / S, 0, alt, fl, w / 5.5, 0); }
    }
    const lift = T.lift || 0, sr = (2 + lift * 4) * (0.45 + 0.55 * (T.thin == null ? 1 : T.thin));
    if (T.cut) obj(D.orb, 8, T.tipX / S, T.tipY / S, 0, Math.round(lift * top), 0, 0.7 + lift * 0.5, 0);
    else obj(D.sucker, 0, T.tipX / S, T.tipY / S, now * 0.5, Math.round(lift * top + 1), T.imp ? 1 : fl, Math.max(0.6, sr / 3.6), 0);
  }
  // 문어 다리·주둥이: 예전 그리기가 계산한 마디 [화면 x, y, 반지름]를 공 사슬로. SK.cur 가 기준점(ox, oy = 문어 중심의 그림 좌표)을 알려 줌
  SK.arm = function (pts, paint) {
    const c = SK.cur, e = c.e, bx = e.x / S + (c.dx || 0), by = e.y / S + (c.dy || 0), fl = e.flash > 0 ? 0.5 : 0, n = pts.length;
    let lx = 1e9, ly = 1e9;
    for (let i = 0; i < n; i++) {
      const q = pts[i], r = q[2];
      if (i < n - 1 && Math.hypot(q[0] - lx, q[1] - ly) < Math.max(1.1, r * 0.8)) continue;
      lx = q[0]; ly = q[1];
      obj(D.orb, paint, bx + (q[0] - c.ox), by + (q[1] - c.oy), 0, Math.round(c.alt - r), fl, Math.max(0.3, r / 3.1), 0);
    }
    if (pts.cut) { const q = pts[n - 1]; obj(D.orb, 1, bx + (q[0] - c.ox), by + (q[1] - c.oy), 0, Math.round(c.alt - q[2] * 0.6), fl, Math.max(0.3, q[2] / 4.5), 0); }
  };
  // 광선 문어 몸: 단계(lv)마다 부풀고, 모으는 동안 핏줄이 달아오름
  const KR_LV = [1.42, 1.6, 1.7, 1.82, 1.94];
  SK.kraken = function (e, A, lv, ks, jx, jy) {
    const hot = ks === 'gather' || ks === 'condense' || ks === 'fire' ? 4 : 0;
    obj(D.kraken, hot + dmg(e), e.x / S + jx, e.y / S + jy / SQ, A - Math.PI / 2, AIR - 7, e.flash > 0 ? 0.45 : 0, KR_LV[lv] / 1.6, (e.sd || 0) * 3);
  };
  // 대왕 광선 문어 몸: 너울대는 갓 + 문어 몸 (2단계에서는 붉게)
  SK.k2 = function (e, A, enterK, sq) {
    obj(D.k2, (e.phase === 2 ? 4 : 0) + dmg(e), e.x / S, e.y / S, A - Math.PI / 2, AIR - 6 - Math.round((1 - enterK) * 10), e.flash > 0 ? 0.35 : 0, sq * (0.55 + 0.45 * enterK), (e.sd || 0) * 3);
  };
  // ---------------------------------------------------------------- 모래 잠행충
  // 몸: 마디가 휘어 가는 길을 따라 기수를 들고 숙이며, 좌우로 물결치고, 옆지느러미로 노를 저음. 머리는 두 턱이 따로 벌어짐
  const wormPose = (deg) => Math.max(0, Math.min(4, Math.round(deg / 12) + 2));
  // 몸 한 토막. (x, y) 점 단위 자리, th 나아가는 방향, alt 밑면 높이, deg 기수를 든 각도
  function wormPart(k, x, y, th, alt, deg, fl, sc, last, open, ph) {
    const turn = th - Math.PI / 2, ca = Math.cos(th), sa = Math.sin(th), p = wormPose(deg), up = Math.sin(deg * Math.PI / 180);
    const put = (id, f, r, tn, da) => obj(D[id], 0, x + (ca * f + sa * r) * sc, y + (sa * f - ca * r) * sc, turn + tn, Math.max(0, Math.round(alt + (f * up + da) * sc)), fl, sc, 0);   // f 앞으로, r 오른쪽(모형의 +x)
    if (k === 0) {
      const o = 0.1 + 0.62 * open; if (open > 0.15) put('wormMaw', 9, 0, 0, 1);
      put('wormJawR', 9, 6.5, -o, 2); put('wormJawL', 9, -6.5, o, 2); obj(D['wormH' + p], 0, x, y, turn, alt, fl, sc, 0);
      return;
    }
    if (last) { obj(D['wormTl' + p], 0, x, y, turn + 0.22 * Math.sin(ph), alt, fl, sc, 0); return; }
    const A = k < 4, r = A ? 9 : 7, sw = 0.42 * Math.sin(ph); put('wormFinR', -1, r, sw, 4); put('wormFinL', -1, -r, sw, 4);   // 한쪽이 앞으로 갈 때 다른 쪽은 뒤로
    obj(D[(A ? 'wormA' : 'wormBd') + p], 0, x, y, turn, alt, fl, sc, 0);
  }
  const WTAPER = [1, 1, 1, 0.94, 1, 1, 0.9, 1];
  SK.wormSeg = function (w, q, jx, jy, fl, sc, open, last) {
    const HZ = AIR - 12, L = w.L / S, ph = G.t * 9 - q.k * 0.85, near = Math.min(1, q.h * 2.4), am = (q.k ? 3.6 : 1.4) * near, off = Math.sin(ph) * am, deg = Math.atan((HZ * Math.PI * Math.cos(q.u * Math.PI)) / L) * 57.3;
    const x = q.x / S + jx - w.dy * off, y = q.y / S + jy / SQ + w.dx * off, th = w.a + Math.cos(ph) * am * 0.055;   // 물결치는 몸의 접선
    wormPart(q.k, x, y, th, Math.round(q.h * HZ), deg * 1.15, fl, (0.7 + 0.3 * near) * WTAPER[q.k], last, q.k ? 0 : (w._jo = (w._jo || 0) + ((open ? 1 : 0.12) - (w._jo || 0)) * 0.2), G.t * 13 - q.k * 1.1);
    if (q.u < 0.62) for (let j = 0; j < 7; j++) {   // 솟구치는 몸에서 흘러내리는 모래
      const h = hsh(j + q.k * 11, 3.7), u = fr1(G.t * 2.4 + h), side = (hsh(j, q.k + 5) - 0.5) * 24;
      grain(x - w.dy * side - w.dx * u * 5, y + w.dx * side - w.dy * u * 5, (q.h * HZ + 6) * (1 - u * u), (1 - q.u / 0.62) * 1.6 * (1 - u * 0.5), j & 3, j % 4 === 0 ? 2 : 1);
    }
  };
  SK.wormPeek = function (w, pk, jx, jy, hfl, pant) {   // 헛친 뒤: 모래에서 목을 세우고 두리번거림. 턱을 여닫으며 헐떡임
    const ca = Math.cos(w.a), sa = Math.sin(w.a), x = w.x / S, y = w.y / S, nod = Math.sin(w.t * 3.1);
    obj(D.wormA4, 0, x - ca * 4 + jx * 0.6, y - sa * 4 + jy * 0.6, w.a - Math.PI / 2, 0, hfl, 0.4 + 0.45 * pk, 0);
    wormPart(0, x + ca * 7 * pk + jx, y + sa * 7 * pk + jy, w.a, Math.round((3 + nod) * pk), 17 + nod * 8, hfl, 0.5 + 0.5 * pk, false, (w._jo = (w._jo || 0) + ((pant ? 0.85 : 0.2) - (w._jo || 0)) * 0.25), 0);
  };
  // 모래빛: 새 사막의 분위기(맑은 낮 / 바랜 먼지빛 / 유전 / 붉은 저녁)에 맞춤
  const WMOOD = [[1, 1, 1], [0.93, 0.95, 0.98], [0.9, 0.9, 0.92], [0.98, 0.78, 0.8]], WSAND = [[255, 244, 212], [236, 184, 116], [190, 122, 70], [116, 62, 42]];
  let wmood = WMOOD[0];
  const sandc = (i) => { const c = WSAND[i & 3]; return [c[0] * wmood[0], c[1] * wmood[1], c[2] * wmood[2]]; };
  function grain(x, y, z, a, c, sz) { if (a > 0.03) spr(F.dot, x, y, Math.max(0, z), { col: sandc(c), a: Math.min(1, a), scale: sz || 1, layer: 1, bias: 6 });
    if (a > 0.1 && z > 2 && sz > 1) spr(F.dot, x + z * 0.75, y - z * 0.28, 0, { col: [84, 44, 40], a: Math.min(0.5, a * 0.5), scale: 1, layer: 1, bias: 6 }); }   // 큰 낱알의 그림자
  function puff(x, y, z, size, a, c, i) { if (a > 0.015) spr(F.dust, x, y, Math.max(0, z), { col: sandc(c), a, scale: size / 48, t: (i & 3) + 0.5, layer: 1, bias: 5, flash: 0.3 }); }
  // 땅에 새길 길과 구덩이를 모음 (ground.wgsl 의 worm_near 가 읽음)
  let WN = 0; SK.pits = []; SK.pit = (x, y, big) => { SK.pits.push({ x, y, t: G.t, a: fr1(x * 0.37 + y * 0.11) * TAU, k: big ? 'out' : 'bury' }); };   // 묻힌 마디가 터진 자리
  function wormField(e0) {
    let e = e0; const O = e0, ws = (W.theme === 'desert' && G.worms) || [], T = window.CFG.enemy.worm.trailT, near = [];
    WN = 0; let holes = [];
    for (const w of ws) { if (w.dead) continue; for (const h of w.holes) if (seen(h.x / S, h.y / S, 60)) holes.push(h); const n = w.trail.length; if (seen(w.x / S, w.y / S, 420) || (n && seen(w.trail[0].x / S, w.trail[0].y / S, 200))) near.push(w); }
    SK.pits = SK.pits.filter((h) => G.t >= h.t && G.t - h.t < 5); for (const h of SK.pits) if (seen(h.x / S, h.y / S, 60)) holes.push(h);
    if (!near.length && !holes.length) return e0; wormy = 1;
    while (e < 64) extra[e++] = 0; const B = 64; extra.fill(0, B, B + 124 * 4); const at = (i) => B + i * 4;
    for (const w of near.slice(0, 3)) {
      const tr = w.trail, pts = [], live = (w.st === 'dig' || w.st === 'warn') && !w.rock;
      for (let i = 0; i < tr.length; i++) if (tr[i].arc == null) { const p = tr[i - 1], d = p ? Math.hypot(tr[i].x - p.x, tr[i].y - p.y) / S : 0; tr[i].arc = (p ? p.arc : w._arc || 0) + d; tr[i].no = p ? p.no + 1 : 0; tr[i].cut = d > 40; w._arc = tr[i].arc; }   // 구덩이에서 다시 시작한 길은 앞의 길과 잇지 않음
      const last = tr[tr.length - 1]; if (live) pts.push([w.x / S, w.y / S, 1, 0, last ? last.arc + Math.min(40, Math.hypot(w.x - last.x, w.y - last.y) / S) : 0]);
      for (let i = tr.length - 1; i >= 0 && pts.length < 35; i--) { const q = tr[i], nx = tr[i + 1]; if (i && q.no % 4 && i !== tr.length - 1 && !(nx && nx.cut) && !q.cut) continue; const ag = Math.min(0.98, (G.t - q.t) / T); if (nx && nx.cut) { pts.push([nx.x / S, nx.y / S, 0, ag, nx.arc]); if (pts.length < 35) pts.push([q.x / S, q.y / S, 0, ag, q.arc]); } if (pts.length < 35) pts.push([q.x / S, q.y / S, q.rock ? 0 : q.big ? 1.25 : 1, ag, q.arc]); }
      if (!pts.length) continue;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      const i = WN++, a = at(1 + i), h = at(4 + i), k = w.st === 'warn' ? 1 - w.t / window.CFG.enemy.worm.warn : 0;
      extra[a] = (x0 + x1) / 2; extra[a + 1] = (y0 + y1) / 2; extra[a + 2] = Math.hypot(x1 - x0, y1 - y0) / 2 + 46; let far = 1; for (let j = 1; j < pts.length; j++) far = Math.max(far, Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1])); extra[a + 3] = pts.length + 64 * Math.ceil(far);
      w._hs = (w._hs || 0) + ((live ? 1 : 0) - (w._hs || 0)) * 0.15; extra[h] = Math.cos(w.a); extra[h + 1] = Math.sin(w.a); extra[h + 2] = k; extra[h + 3] = live ? w._hs : 0;
      pts.forEach((p, j) => { const o = at(7 + i * 35 + j); extra[o] = p[0]; extra[o + 1] = p[1]; extra[o + 2] = Math.floor(p[2] * 16) + p[3]; extra[o + 3] = p[4]; });
    }
    holes.slice(-12).forEach((h, j) => { const o = at(112 + j); let a = h.a % TAU; if (a < 0) a += TAU; extra[o] = h.x / S; extra[o + 1] = h.y / S; extra[o + 2] = G.t - h.t; extra[o + 3] = (h.k === 'in' ? 1 : h.k === 'peek' ? 2 : 0) * 8 + a; });
    extra[B] = WN; extra[B + 1] = Math.min(12, holes.length); return O > 64 ? O : B + 124 * 4;
  }
  // 땅이 터지며 모래가 솟구치는 것 하나 (뚫고 나옴 / 파고듦 / 머리 내밂 / 묻힌 마디가 터짐)
  function sandBurst(h) {
    const t = G.t - h.t, hx = h.x / S, hy = h.y / S; if (t < 0 || t > 2.6 || !seen(hx, hy, 110)) return;
    const out = h.k === 'out', pw = out ? 1 : h.k === 'in' ? 0.72 : 0.45, sd = (h.t * 13) % 97, c0 = Math.cos(h.a), s0 = Math.sin(h.a), GV = 150;
    for (let i = 0, n = Math.round(190 * pw); i < n; i++) {   // 왕관처럼 솟아 쏟아지는 모래: 세찬 줄기(앞쪽)와 둥근 장막
      const r1 = hsh(i, sd), r2 = hsh(i, sd + 1.3), r3 = hsh(i, sd + 2.9), dl = r3 * r3 * 0.22, tt = t - dl; if (tt < 0) continue;
      const cone = out && i % 3 === 0, an = cone ? h.a + (r1 - 0.5) * 1.5 : r1 * TAU, jet = 1 + 0.5 * Math.sin(an * 5 + sd), vz = (46 + 58 * r2) * pw * jet * (cone ? 1.15 : 1), vh = (cone ? 26 + 58 * r2 : 9 + 30 * r2) * (0.6 + 0.4 * pw), z = 2 + vz * tt - (GV * tt * tt) / 2; if (z < 0) continue;
      const r = 9 * pw + vh * tt, gx = hx + Math.cos(an) * r, gy = hy + Math.sin(an) * r, a = Math.min(1.2, z / 5 + 0.3), cc = r3 < 0.25 ? 0 : r3 < 0.5 ? 1 : r3 < 0.8 ? 2 : 3;
      grain(gx, gy, z, a, cc, r2 > 0.62 ? 2 : 1); if (tt < 0.5) { const tb = tt - 0.03; if (tb > 0) grain(hx + Math.cos(an) * (9 * pw + vh * tb), hy + Math.sin(an) * (9 * pw + vh * tb), 2 + vz * tb - (GV * tb * tb) / 2, a * 0.7, Math.min(3, cc + 1), 1); }
    }
    for (let i = 0; i < Math.round(11 * pw); i++) {   // 뜯겨 나온 모래 덩이: 돌면서 날아가 땅에 부서짐
      const r1 = hsh(i, sd + 4), r2 = hsh(i, sd + 6), an = out && i % 2 ? h.a + (r1 - 0.5) * 1.8 : r1 * TAU, vz = (44 + 46 * r2) * pw, z = vz * t - (GV * t * t) / 2; if (z < 0) { const l = t - (2 * vz) / GV; if (l < 0.35) { const r = 8 + (16 + 34 * r2) * ((2 * vz) / GV); for (let j = 0; j < 5; j++) { const b = j * 1.26 + i; grain(hx + Math.cos(an) * r + Math.cos(b) * l * 26, hy + Math.sin(an) * r + Math.sin(b) * l * 26, Math.sin((l / 0.35) * Math.PI) * 4, 1 - l / 0.35, j & 3, j & 1 ? 2 : 1); } } continue; }
      const r = 8 + (16 + 34 * r2) * t; obj(D['wclod' + (i % 3)], 0, hx + Math.cos(an) * r, hy + Math.sin(an) * r, t * (5 + 6 * r1) * (i & 1 ? 1 : -1), Math.round(z), 0, 0.8 + 0.3 * r2, 0);
    }
    for (let i = 0; i < Math.round(13 * pw); i++) {   // 치솟았다 부풀며 바람에 밀려가는 모래 먼지: 볕 드는 왼쪽은 밝고 오른쪽 아래는 그늘
      const r1 = hsh(i, sd + 8), r2 = hsh(i, sd + 9), u = t / (1.1 + 1.3 * r1); if (u >= 1) continue; const e1 = 1 - Math.pow(1 - u, 3), an = r2 * TAU, r = (5 + 17 * r1) * (0.4 + 0.9 * e1), px = hx + Math.cos(an) * r + c0 * (out ? 12 : 0) * e1 + u * u * 12, py = hy + Math.sin(an) * r + s0 * (out ? 12 : 0) * e1 - u * u * 4;
      puff(px, py, (8 + 34 * r1) * pw * e1, 22 + 34 * e1, Math.min(1, u * 9) * (1 - u) * 0.5, Math.cos(an) > 0.25 ? 2 : i & 1, i);
    }
    if (t < 0.9 && h.k !== 'peek') for (let i = 0; i < 16; i++) { const u = t / 0.9, e1 = 1 - (1 - u) * (1 - u), an = (i / 16) * TAU + sd, r = 12 + (30 + 9 * hsh(i, sd)) * e1; puff(hx + Math.cos(an) * r, hy + Math.sin(an) * r, 1, 15 + 15 * e1, (1 - u) * 0.4 * pw, i & 1, i); }   // 땅을 타고 번지는 고리
  }
  // 모래가 튀는 것: 파고 갈 때 양옆으로 갈라지는 물보라, 예고, 솟구침과 파고듦. 높이가 있는 낱알이라 포물선으로 튀었다 떨어짐
  // ---------------------------------------------------------------- 유리눈
  // 모래 몸·팔·기둥·물결·유리의 자리를 바닥 셰이더(ground.wgsl 의 eye_*)에 넘김
  function eyeField(e0) {
    const B = G.eye; if (!B || !seen(B.gx / S, B.gy / S, 420) && !B.glass.some((g) => seen(g.x / S, g.y / S, 40)) && !B.pil.some((g) => seen(g.x / S, g.y / S, 60))) return e0;
    wormy = 2; let e = e0; while (e < 64) extra[e++] = 0; extra.fill(0, 64, 64 + 124 * 4); const K = window.CFG.eye, put = (i, a, b, c, d) => { const o = 64 + i * 4; extra[o] = a; extra[o + 1] = b; extra[o + 2] = c; extra[o + 3] = d; };
    const mk = B.rise * B.mound; put(0, B.gx / S, B.gy / S, mk > 0.01 ? (K.moundR / S) * (0.55 + 0.45 * mk) : 0, K.moundH * mk);
    let far = 0; B.arms.forEach((A, i) => { const on = A.k > 0.02 && A.st !== 'gone' ? 1 : 0; put(2 + i, A.st === 'glass' ? A.gl * 9.2 : 0, A.sp, A.ck, on); A.pts.forEach((q, j) => { put(7 + i * 9 + j, q.x / S, q.y / S, q.w / S, q.h); if (on) far = Math.max(far, Math.hypot(q.x - B.gx, q.y - B.gy) / S); }); });
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const gs = B.glass.slice(-54); gs.forEach((g, i) => { const x = g.x / S, y = g.y / S; put(52 + i, x, y, Math.min(0.99, (G.t - g.t) / K.path.life) + (g.j && i ? 2 : 0), g.r); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    if (gs.length) put(123, (x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2 + 28, 0);
    let np = 0; for (const q of B.pil) if (np < 12 && q.t > 0) put(107 + np++, q.x / S, q.y / S, Math.min(1, q.t / K.pil.warn), 1); for (const v of B.ev) if (v.k === 'pillar' && np < 12 && G.t - v.t < 2.4) put(107 + np++, v.x / S, v.y / S, (G.t - v.t) / 2.4, 2);
    let nw = 0; for (const w of B.waves.slice(-2)) { let m = 0; w.on.forEach((v, i) => { if (v) m |= 1 << i; }); put(119 + nw * 2, w.x / S, w.y / S, w.r / S, w.a); put(120 + nw * 2, m, K.slam.half, 0, 0); nw++; }
    put(1, gs.length, np, nw, B.crack || 0); put(106, (B.dieR && B.st === 'die' ? B.dieR : 0) / S, B.glow || 0, far > 0 ? far + 62 : 0, B.st === 'die' ? Math.max(0, (B.t - 1.6) / 0.8) : 0);
    return 64 + 124 * 4;
  }
  const scr = (x, y, z) => [x - camx + (bw >> 1) - shx, y * SQ - SK.oy - z];
  function shards(x, y, n, t, sd, v0, h0, sp) {   // 튀는 유리 조각: 돌면서 날아가 떨어짐
    for (let i = 0; i < n; i++) { const a = hsh(i, sd) * TAU, v = v0 * (0.3 + 0.9 * hsh(i, sd + 1.7)), vz = 40 + 90 * hsh(i, sd + 3.1), T = 0.55 + 0.6 * hsh(i, sd + 4.3); if (t > T) continue; const z = h0 + vz * t - 105 * t * t; if (z < 0) continue; const px = x + (hsh(i, sd + 7) - 0.5) * sp + Math.cos(a) * v * t, py = y + (hsh(i, sd + 9) - 0.5) * sp + Math.sin(a) * v * t; if (!seen(px, py, 20)) continue;
      obj(D['gshard' + (i % 3)], 0, px, py, t * (5 + 9 * hsh(i, sd + 5)) + i, z, 0, (0.45 + 0.65 * hsh(i, sd + 6)) * Math.min(1, (T - t) * 6), 0); if (hsh(i, Math.floor(now * 14) + sd) > 0.86) spr(F.kglint, px, py, z + 2, { col: [235, 255, 250], a: 0.9, scale: 0.8, layer: 3 }); }
  }
  function sandUp(x, y, n, t, sd, pw, T0) {   // 치솟았다 쏟아지는 모래
    for (let i = 0; i < n; i++) { const h = hsh(i, sd), T = T0 * (0.5 + 0.5 * hsh(i, sd + 2)), u = t / T; if (u >= 1) continue; const a = hsh(i, sd + 4) * TAU, r = (4 + 26 * hsh(i, sd + 5)) * (0.4 + u) * pw, z = (30 + 70 * h) * pw * 4 * u * (1 - u) * 0.6; grain(x + Math.cos(a) * r, y + Math.sin(a) * r, z, (1 - u) * 1.6, i & 3, h > 0.55 ? 2 : 1); }
    for (let i = 0; i < Math.round(5 * pw); i++) { const u = t / (T0 * 1.3); if (u >= 1) break; const a = i * 1.4 + sd * 9; puff(x + Math.cos(a) * (6 + 22 * u) * pw, y + Math.sin(a) * (6 + 22 * u) * pw, 3 + 16 * u, (18 + 26 * u) * pw, 0.42 * (1 - u) * Math.min(1, u * 8), i & 3, i); }
  }
  function eyeBoss() {
    const B = G.eye; if (!B) return; const K = window.CFG.eye, x = B.gx / S, y = B.gy / S, e = B.e; wmood = W.dune ? WMOOD[3] : WMOOD[0];
    const live = B.st !== 'over', p3 = B.ph === 3;
    if (live && B.rise > 0.12 && seen(x, y, 110)) {
      const la = Math.atan2(B.look.y, B.look.x), fl = e.flash > 0 ? 0.3 : 0, up = B.rise * B.mound, bob = Math.sin(now * 1.6) * 2, dg = B.glow || 0, shk = dg > 0.2 && dg < 1 ? Math.sin(now * 60) * dg : 0;
      if (p3) { const zz = Math.round(AIR - 16 + bob - 6 * B.mound); obj(D.eyeLensX, 0, x + shk, y, la - Math.PI / 2 + Math.sin(now * 0.7) * 0.08, Math.max(0, zz), fl, 1.06); }
      else { const z = Math.round(-20 + 33 * up), o = B.open > 0.25 ? 2 : B.st === 'live' && B.t > 0.25 ? (B.spots.length ? 1 : fr1(now * 0.19) > 0.965 ? 0 : 1) : 0; if (z > -18) { obj(D.eyeLens, 0, x + shk, y, la - Math.PI / 2, Math.max(0, z), fl, B.open > 0 ? 1 : 0.94); obj(D['eyeLid' + o], 0, x, y, 0.2 * Math.sin(now * 0.3), Math.max(0, z - 4), 0, 1); } }
      const g = p3 ? 0.75 : B.open > 0 ? 1 : 0.4; light(x, y, 70 + 160 * dg, (0.7 + 1.6 * dg) * g, [0.9, 1.25, 1.2]); spr(F.glowdot, x + B.look.x * 7, y + B.look.y * 7, AIR - 4, { col: [255, 214, 130], a: 0.28 * g + 0.6 * dg, scale: 0.7 + 3.6 * dg, layer: 2 });
      if (dg > 0) for (let i = 0; i < 9; i++) { const a = i * 0.698 + now * 0.35, l = (30 + 150 * dg) * (0.6 + 0.4 * hsh(i, 3)), [sx, sy] = scr(x, y, AIR - 2); const L0 = SK.lift; SK.lift = AIR; SK.gline(sx, sy, sx + Math.cos(a) * l, sy + Math.sin(a) * l * 0.8, 1.2 + 1.6 * dg, '#ffeab0', 0.9 * dg); SK.lift = L0; }
      if (B.st === 'rise') for (let i = 0; i < 90; i++) { const c = G.t * 1.6 + hsh(i, 2.2), u = fr1(c), n = Math.floor(c), a = hsh(i, n * 0.3) * TAU, r = (30 + 55 * hsh(i, n * 0.7)) * (0.5 + 0.5 * B.rise); grain(x + Math.cos(a) * r, y + Math.sin(a) * r, Math.sin(u * Math.PI) * 24 * hsh(i, n) + 4, 1.4 * (1 - u), i & 3, i % 3 ? 1 : 2); }
    }
    // 능선과 팔 끝에서 바람에 날리는 모래
    if (live && !p3) for (const A of B.arms) { if (A.k < 0.1 || A.st === 'gone') continue; const gl = A.st === 'glass', lift = A.sl > 0 ? A.sl : 0;
      for (let i = 0; i < 16 + (lift ? 26 : 0); i++) { const c = G.t * (0.9 + lift) + hsh(i, A.i + 0.5), u = fr1(c), n = Math.floor(c), j = hsh(i, n * 0.41 + A.i) * 8, q = A.pts[Math.floor(j)], w = A.pts[Math.min(8, Math.floor(j) + 1)], f = j % 1, px = (q.x + (w.x - q.x) * f) / S, py = (q.y + (w.y - q.y) * f) / S, h = q.h + (w.h - q.h) * f; if (!seen(px, py, 30)) continue;
        if (gl) { if (i < 5 && hsh(i, n + 3) > 0.4) spr(F.kglint, px, py, h, { col: [230, 255, 248], a: Math.sin(u * Math.PI), scale: 0.9, layer: 3 }); } else grain(px + u * 16, py - u * 5, h * (1 - u * (lift ? 0.9 : 0.4)) + 1, (1 - u) * 1.1, i & 3, 1); }
      if (gl) light(A.pts[4].x / S, A.pts[4].y / S, 90, 0.55 + 1.2 * Math.max(0, 1 - A.gl), A.gl < 1 ? [1.5, 0.8, 0.4] : [0.5, 1.1, 1.1]); }
    // 햇빛 초점: 눈에서 뻗은 빛줄기와 바닥의 타오르는 점
    for (const s of B.spots) {
      const sx = s.x / S, sy = s.y / S; if (!seen(sx, sy, 160) && !seen(x, y, 160)) continue; const out = s.dead ? Math.max(0, 1 - s.out / 0.35) : 1, R = K.spot.r / S, ex = x + B.look.x * 12, ey = y + B.look.y * 12;
      const a = scr(ex, ey, AIR + 2), b = scr(sx, sy, 0), L0 = SK.lift; SK.lift = AIR;
      if (s.st === 'aim') { const k = s.t / K.spot.aim; SK.gline(a[0], a[1], b[0], b[1], 0.6, '#ffe6a0', 0.25 + 0.5 * k); SK.lift = 0; for (const q of [1, 0.6]) SK.carc(b[0], b[1], R * (1 + (1 - k) * 2.2 * q), 0, TAU, q === 1 ? '#fff0b8' : '#ffb040', 0.35 + 0.6 * k, 1); SK.lift = L0; spr(F.glowdot, sx, sy, 0, { col: [255, 210, 110], a: 0.35 * k, scale: 1.1, layer: 2 }); continue; }
      const f = 0.92 + 0.08 * Math.sin(now * 23); SK.gline(a[0], a[1], b[0], b[1], 5.5, '#ffd880', 0.42 * out * f); SK.gline(a[0], a[1], b[0], b[1], 2, '#fff0c0', 0.75 * out); SK.cline(a[0], a[1], b[0], b[1], '#ffffff', 0.55 * out, 1, 3); SK.lift = L0;
      spr(F.glowdot, sx, sy, 0, { col: [255, 150, 50], a: 0.9 * out, scale: (R * 2.1) / 16.5, layer: 2 }); spr(F.glowdot, sx, sy, 0, { col: [255, 236, 170], a: out, scale: (R * 1.25 * f) / 16.5, layer: 2 }); spr(F.discG, sx, sy, 0, { col: [255, 252, 232], a: 0.92 * out, t: 11.5, scale: (R * 0.4) / 12, layer: 4 }); SK.lift = 0; SK.carc(b[0], b[1], R, 0, TAU, '#fff4c8', 0.85 * out, 1); SK.lift = L0; light(sx, sy, 105, 1.7 * out, [1.5, 1.1, 0.6]);
      for (let i = 0; i < 26; i++) { const c = G.t * 1.8 + hsh(i, 6.1 + s.i), u = fr1(c), n = Math.floor(c), an = hsh(i, n * 0.33) * TAU, r = R * Math.sqrt(hsh(i, n * 0.77)); spr(F.dot, sx + Math.cos(an) * r + u * 4, sy + Math.sin(an) * r, 2 + u * (12 + 20 * hsh(i, n)), { col: u < 0.35 ? [255, 244, 190] : [255, 150, 50], a: (1 - u) * out, scale: i % 4 ? 1 : 2, layer: 4 }); }
      for (let i = 0; i < 4; i++) { const u = fr1(now * 0.9 + i / 4); puff(sx + (hsh(i, 2) - 0.5) * 20 + u * 9, sy, 6 + 26 * u, 14 + 22 * u, 0.16 * (1 - u) * Math.min(1, u * 5) * out, 3, i); }
    }
    // 솟기 직전의 땅과 모래 기둥
    for (const q of B.pil) { const px = q.x / S, py = q.y / S; if (q.t <= 0 || !seen(px, py, 90)) continue; const R = K.pil.r / S;
      if (!q.up) { const k = q.t / K.pil.warn, L0 = SK.lift; SK.lift = 0; const b = scr(px, py, 0); SK.carc(b[0], b[1], R, 0, TAU, '#ff7ad8', 0.3 + 0.6 * k, 1); SK.carc(b[0], b[1], R * k, 0, TAU, '#ffd0f0', 0.75, 1); SK.lift = L0; for (let i = 0; i < 20; i++) { const u = fr1(G.t * 3 + hsh(i, q.sd * 9)), a = i * 2.4; grain(px + Math.cos(a) * R * 0.8 * hsh(i, 3), py + Math.sin(a) * R * 0.8 * hsh(i, 3), Math.sin(u * Math.PI) * 9 * k + 4 * k, k * 1.3, i & 3, 1); } }
      else { const t = q.t - K.pil.warn, u = t / K.pil.up, hh = 74 * Math.sin(Math.min(1, u * 1.5) * Math.PI * 0.5) * (1 - Math.max(0, u - 0.6) * 1.6); for (let i = 0; i < 120; i++) { const v = hsh(i, q.sd * 7), z = hh * fr1(v + t * 3.2), w = (8 + 9 * (z / 74) ** 1.5) * (1 - 0.4 * u), a = hsh(i, 2.7) * TAU; grain(px + Math.cos(a) * w, py + Math.sin(a) * w, z, 1.5 * (1 - u * u), Math.cos(a) > 0.3 ? i & 1 : 1 + (i % 3), i % 3 ? 2 : 3); } for (let i = 0; i < 5; i++) puff(px + (hsh(i, 4) - 0.5) * 12, py, hh * (0.2 + i * 0.19), 26 + i * 4, 0.5 * (1 - u), i & 3, i); } }
    // 모래 물결의 머리에서 흩날리는 모래
    for (const w of B.waves) w.on.forEach((on, i) => { if (!on) return; const a = w.a + (i / 8 - 1) * K.slam.half; if (i < 16 && w.on[i + 1]) { const b0 = a, b1 = a + K.slam.half / 8, r = w.r / S, p0 = scr(w.x / S + Math.cos(b0) * r, w.y / S - 6 + Math.sin(b0) * r, 17), p1 = scr(w.x / S + Math.cos(b1) * r, w.y / S - 6 + Math.sin(b1) * r, 17), L0 = SK.lift; SK.lift = 0; SK.cline(p0[0], p0[1], p1[0], p1[1], '#ffd6ee', 0.8, 1, 2); SK.lift = L0; } for (let j = 0; j < 12; j++) { const c = G.t * 3 + hsh(i * 7 + j, 1.9), u = fr1(c), b = a + (hsh(j, i) - 0.5) * 0.07, r = w.r / S - u * 12; grain(w.x / S + Math.cos(b) * r, w.y / S - 6 + Math.sin(b) * r, 15 + Math.sin(u * Math.PI) * 11, 1.6 * (1 - u), j & 1, j % 3 ? 1 : 2); } if (i % 3 === 0) puff(w.x / S + Math.cos(a) * (w.r / S - 6), w.y / S + Math.sin(a) * (w.r / S - 6), 7, 26, 0.24, 1, i); });
    // 사건: 모래 튐 · 유리 튐 · 유리 무너짐
    for (const v of B.ev) { const t = G.t - v.t, vx = v.x / S, vy = v.y / S, sd = v.sd * 50; if (t < 0 || t > 3) continue;
      if (v.k === 'puff' && seen(vx, vy, 60)) sandUp(vx, vy, v.big ? 60 : 16, t, sd, v.big ? 0.85 : 0.42, v.big ? 0.9 : 0.5);
      else if (v.k === 'pillar' && seen(vx, vy, 80)) sandUp(vx, vy, 70, t, sd, 1.15, 1.3);
      else if (v.k === 'chip') shards(vx, vy, 5, t, sd, 46, 14, 10); else if (v.k === 'fizz') shards(vx, vy, 9, t, sd, 40, 2, 18); else if (v.k === 'crash') shards(vx, vy, 4, t, sd, 34, 2, 24);
      else if (v.k === 'shatter') { v.pts.forEach((q, j) => shards(q.x / S, q.y / S, 13, t - j * 0.02, sd + j, 74, 6 + q.h * 0.6, q.w * 0.7)); const f = Math.max(0, 1 - t / 0.35); if (f > 0) { for (const q of v.pts) spr(F.glowdot, q.x / S, q.y / S, 8, { col: [190, 255, 246], a: f * 0.7, scale: 1.7, layer: 2 }); light(vx, vy, 170, 2.6 * f, [0.8, 1.4, 1.4]); } }
      else if (v.k === 'vit') { const f = Math.max(0, 1 - t / 0.5); if (f > 0) { spr(F.glowdot, vx, vy, 10, { col: [255, 200, 110], a: f, scale: 1.4 + 3 * (1 - f), layer: 2 }); light(vx, vy, 150, 2.2 * f, [1.5, 1.0, 0.5]); } }
      else if (v.k === 'phase' && t < 1.6) { for (let j = 0; j < 14; j++) { const a = j * 0.449, r = 40 + 150 * t; sandUp(vx + Math.cos(a) * r, vy + Math.sin(a) * r, 14, t, sd + j, 0.9, 1.5); } if (v.ph === 3) shards(vx, vy, 30, t, sd, 100, 30, 30); }
      else if (v.k === 'end') { const f = Math.max(0, 1 - t / 0.6), R = K.dieR / S; if (f > 0) { spr(F.glowdot, vx, vy, AIR, { col: [235, 255, 250], a: f, scale: 9 * (1.2 - f), layer: 2 }); light(vx, vy, 420, 3.5 * f, [1.2, 1.5, 1.4]); } shards(vx, vy, 90, t, sd, 170, 26, 46); for (let j = 0; j < 40; j++) { const a = hsh(j, 1.1) * TAU, r = R * Math.sqrt(hsh(j, 2.2)); shards(vx + Math.cos(a) * r, vy + Math.sin(a) * r, 6, t - r * 0.0016, sd + j * 1.3, 70, 2, 30); } for (let j = 0; j < 12; j++) { const a = j * 0.5236; sandUp(vx + Math.cos(a) * 30, vy + Math.sin(a) * 30, 18, t, sd + j + 3, 1.3, 2.2); } } }
    // 폭풍 벽: 싸움터를 도는 모래 장막
    if (B.stormK > 0.02) { const hx = B.hx / S, hy = B.hy / S, R = B.storm / S, N = 240; for (let i = 0; i < N; i++) { const a = (i / N) * TAU + now * 0.22, q = hsh(i, 8.8), r = R + 16 + q * 110, px = hx + Math.cos(a) * r, py = hy + Math.sin(a) * r; if (!seen(px, py, 90)) continue; const lv = i % 4; puff(px, py, 4 + lv * 17 + 5 * Math.sin(now * 2 + i), 74 + 30 * q, B.stormK * (0.8 - lv * 0.09), i & 1, i); for (let j = 0; j < 4; j++) { const u = fr1(now * 1.4 + hsh(i, j + 1)), b = a + u * 0.12; grain(hx + Math.cos(b) * (R + 4 + 30 * hsh(j, i)), hy + Math.sin(b) * (R + 4 + 30 * hsh(j, i)), 4 + 60 * hsh(i, j + 5), B.stormK * 1.2 * Math.sin(u * Math.PI), j, j === 0 ? 2 : 1); } } }
  }
  SK.wormFx = function () {
    if (!G.worms || W.theme !== 'desert') return; const d = window.CFG.enemy.worm; wmood = W.dune ? WMOOD[Math.max(0, [9051733, 5120733, 6630219, 7740561].indexOf(W.seed))] : WMOOD[0];
    for (const h of SK.pits) sandBurst(h);
    for (const w of G.worms) {
      if (w.dead) continue; const x = w.x / S, y = w.y / S, ca = Math.cos(w.a), sa = Math.sin(w.a);
      if ((w.st === 'dig' || w.st === 'warn') && !w.rock && seen(x, y, 90)) {
        const k = w.st === 'warn' ? 1 - w.t / d.warn : 0, far = Math.hypot(G.player.x - w.x, G.player.y - w.y), v = (far > 700 ? d.far : far < 70 ? d.speed * 0.5 : d.speed) / S;
        for (let i = 0; i < 64; i++) {   // 머리 양옆에서 뒤로 벌어지는 모래 물보라
          const h = hsh(i, 1.3), T0 = 0.34 + 0.3 * hsh(i, 2.1), c = G.t / T0 + h, u = fr1(c), n = Math.floor(c), r1 = hsh(i, n * 0.37 + 5), r2 = hsh(i, n * 0.71 + 9), sd = i & 1 ? 1 : -1, back = v * u * T0 * 0.8, la = (8 + r1 * 4 + (7 + 15 * r2) * u) * sd, f = 7 - r1 * 9 - back;
          grain(x + ca * f - sa * la, y + sa * f + ca * la, Math.sin(u * Math.PI) * (5 + 11 * r1 * r1 + 5 * k) + 2 * (1 - u), (1 - u * u) * 1.2, r2 < 0.24 ? 0 : r2 < 0.45 ? 1 : r2 < 0.75 ? 2 : 3, r1 > 0.55 ? 2 : 1);
        }
        for (let i = 0; i < 12; i++) {   // 고랑을 따라 낮게 깔리며 바람에 흩어지는 먼지
          const c = G.t * 0.8 + i / 12, u = fr1(c), n = Math.floor(c), r1 = hsh(i, n * 0.31), sd = i & 1 ? 1 : -1, back = 8 + v * u * 0.8, la = sd * (6 + 11 * u) + (r1 - 0.5) * 6;
          puff(x - ca * back - sa * la + u * u * 8, y - sa * back + ca * la - u * u * 3, 2 + u * 5, 14 + 22 * u, Math.min(1, u * 6) * (1 - u) * 0.34, 0, i);
        }
        if (k > 0) for (let i = 0; i < 46; i++) {   // 도약 예고: 부푸는 둔덕에서 모래가 점점 높이 튀어 오름
          const c = G.t * (2.2 + k) + hsh(i, 4.4), u = fr1(c), n = Math.floor(c), r1 = hsh(i, n * 0.53), an = hsh(i, n * 0.17 + 2) * TAU, r = 5 + 20 * Math.sqrt(r1) + 6 * u;
          grain(x + Math.cos(an) * r, y + Math.sin(an) * r, Math.sin(u * Math.PI) * (4 + 20 * k * hsh(i, n + 0.9)), k * 1.6 * (1 - u * u), i & 3, i % 5 === 0 ? 2 : 1);
        }
      }
      const churn = (hx, hy, s0) => {   // 몸이 구멍을 지나는 동안 둘레에서 끓는 모래
        for (let i = 0; i < 40; i++) { const c = G.t * 2.7 + hsh(i, s0), u = fr1(c), n = Math.floor(c), an = hsh(i, n * 0.23 + s0) * TAU, r = 10 + 12 * u * hsh(i, n + 1.7); grain(hx + Math.cos(an) * r, hy + Math.sin(an) * r, Math.sin(u * Math.PI) * (5 + 12 * hsh(i, n * 0.9)), 1.3 * (1 - u * u), i & 3, i % 4 === 0 ? 2 : 1); }
        for (let i = 0; i < 5; i++) { const u = fr1(G.t * 1.3 + i / 5), an = i * 2.4 + Math.floor(G.t * 1.3 + i / 5) * 1.9; puff(hx + Math.cos(an) * (8 + 9 * u), hy + Math.sin(an) * (8 + 9 * u), 3 + 9 * u, 16 + 20 * u, 0.22 * Math.min(1, u * 5) * (1 - u), i & 1, i); }
      };
      if (w.st === 'air') { if (w.s < (d.seg - 1) * d.gap + 24 && seen(w.ax / S, w.ay / S, 60)) churn(w.ax / S, w.ay / S, 3.1); if (w.landed) churn((w.ax + w.dx * w.L) / S, (w.ay + w.dy * w.L) / S, 7.7); }
      if (w.st === 'peek' && seen(x, y, 60)) churn(x, y, 5.3);
      for (const h of w.holes) sandBurst(h);
    }
  };
  // 유정 진드기: 다리 · 몸통 · 기름 주머니 · 좌우로 열리는 껍질 · 머리 · 주둥이(공 사슬) · 기름 웅덩이
  function ticks() {
    const G = window.G, L = G.oilTicks, K = window.CFG.tick;
    if (!L || !L.length || !K) return;
    for (const T of L) {
      const x = T.x / S, y = T.y / S;
      if (T.gone || !seen(x, y, 230)) continue;
      const dead = T.dead, age = dead ? G.t - T.deadT : 0, pt = dead && age > 1 ? 1 : 0, e = T.e, fl = !dead && e && e.flash > 0 ? 0.5 : 0;
      const beat = dead ? 0 : Math.sin(T.beat), sh = dead ? 1 : T.sh, hy = y + K.headY / S, gy = y + (K.headY + K.trunk) / S;
      spr(F.puddle, x, gy, 0, { scale: 1.5, a: 0.9, layer: 1, bias: -8 });
      obj(D.tickLegs, pt, x, y, 0, 0, 0, 1, 0);
      obj(D.tickBody, pt, x, y, 0, 3, fl, 1 + 0.012 * beat, 0);
      if (dead) spr(F.puddle, x, y - 4, 22, { scale: 2.2, a: 0.9, layer: 1 });
      else if (sh > 0.04) obj(D.tickSac, 0, x, y - 3, 0, 8, fl, (30 + 16 * T.oil + (beat > 0.6 ? 1 : 0)) / 37, 0);
      const sl = (K.slide / S) * sh + (dead ? 5 : 0), lz = Math.round((K.lz / S) * 0.25 * sh);
      obj(D.tickShell0, pt, x - 28 - sl, y - 3, 0, 6 + lz - (dead ? 3 : 0), fl, 1, 0);
      obj(D.tickShell1, pt, x + 28 + sl, y - 3, 0, 6 + lz - (dead ? 3 : 0), fl, 1, 0);
      obj(D.tickHead, pt, x, hy - 4, 0, dead ? 2 : 4 + Math.round(beat * 0.8), fl, 1, 0);
      // 주둥이: 땅에 꽂혀 있으면 아래로 휘어 들어가고, 뽑아 들면 겨눈 쪽으로 뻗음
      const tr = T.tr, a = Math.PI / 2 + (T.fa - Math.PI / 2) * (1 - tr), ca = Math.cos(a), sa = Math.sin(a), Lp = K.trunk / S, ph = (T.beat / TAU) % 1;
      const bend = tr * 2.2 * Math.sin(now * 1.1 + T.sd * 7);
      for (let i = 0; i <= 10; i++) {
        const t = i / 10; if (tr > 0.6 && t > 0.92) continue;
        const sw = Math.sin(t * Math.PI) * bend;
        let r = 6.4 - 2.6 * t; if (!dead && tr > 0.5) { const u = ((1 - t) - ph + 2) % 1; if (u < 0.22) r += 1.7 * Math.sin((u / 0.22) * Math.PI); }
        obj(D.orb, pt ? 0 : 8, x + ca * (13 + (Lp - 13) * t) - sa * sw, hy + sa * (13 + (Lp - 13) * t) + ca * sw, 0, Math.round(4 * (1 - t * tr)), fl, r / 3.1, 0);
      }
    }
  }

  // ---------------------------------------------------------------- 플레이어
  function player() {
    const G = window.G, p = G.player, pl = SK.pl;
    if (!p || !pl || G.state === 'dead') return;
    const list = D[pl.ship] || D.jet;
    // 기수 방향은 64단계로 끊어서 그림: 방향이 미세하게 바뀔 때마다 그림의 점이 다시 찍혀 자글거리며 뿌옇게 보이던 것을 막음.
    // 단계 경계에서 오락가락하지 않게 0.7단계 넘게 벗어날 때만 바꿈 (캔버스판과 같은 방식)
    const HD = 64, aq = (p.a / TAU) * HD; let ad = aq - (player.h || 0); ad -= Math.round(ad / HD) * HD;
    if (player.h == null || Math.abs(ad) > 0.7) player.h = Math.round(aq);
    let phi = -pl.phi, alt = AIR - 15, turn = (player.h / HD) * TAU - Math.PI / 2, sc = 1.1, fl = pl.flash || 0;   // 기체 크기: 원래 그림의 1.1배
    if (p.crash != null) {   // 추락: 빙글빙글 돌며 땅으로
      const k = Math.min(1, p.crash / window.CFG.world.crashTime);
      phi = p.crashRoll || 0; alt = Math.round((AIR - 15) * (1 - k * k)); sc = 1.1 * (1 - 0.12 * k);
    }
    const ix = ((Math.round(phi / (TAU / 24)) % 24) + 24) % 24;
    // 기체는 카메라 기준 상대 위치를 한 번에 반올림해 정수 점에 놓음 (쉴드·분사 불꽃 같은 덧그림과 같은 식).
    // 기체와 카메라를 따로 반올림하면 날아가는 동안 몸체가 덧그림·배경에 대해 한 점씩 앞뒤로 떨림
    const rx = Math.round((p.x - G.cam.x) / S), ry = Math.round(((p.y - G.cam.y) / S) * SQ);
    const px = camx + rx + pl.dx, py = (K + AIR + ry + pl.dy) / SQ;
    // 광선·불에 지져지는 동안은 벌겋게 달궈진 색과 그을린 색이 번갈아 이글거리고, 벗어난 뒤에는 열·그을음이 식을 때까지 그을린 색
    const searing = G.t - (p.burnT == null ? -9 : p.burnT) < 0.26 || G.t - (p.sootT == null ? -9 : p.sootT) < 0.5;
    const pt = searing ? (Math.sin(now * 37) * Math.sin(now * 23 + 1) > -0.15 ? 2 : 1) : (p.heat || 0) > 0.22 || (p.soot || 0) > 0.22 ? 1 : 0;
    obj(list[ix], pt, px, py, turn, alt, fl, sc, 0);
    SK.plSeen = (SK.plSeen || 0) + 1;   // 점검용: 기체를 엔진에 넘긴 횟수
    // 추가 파츠 (강화로 붙은 것): 선체와 같은 자리에 겹쳐 그리면 엔진의 높이 판정이 선체 위아래로 끼워 맞춤
    const m = p.mods || {}, ship = D[pl.ship] ? pl.ship : 'jet';
    if (m.pod > 0) obj(D[ship + '_pod'][ix], pt, px, py, turn, alt, fl, sc, 0);
    if (m.barrels >= 2) obj(D[ship + '_gun'][ix], pt, px, py, turn, alt, fl, sc, 0);
    if (m.laser > 0) obj(D[ship + '_laser'][ix], pt, px, py, turn, alt, fl, sc, 0);
    if (m.turret > 0) obj(D[ship + '_turret'][ix], pt, px, py, turn, alt, fl, sc, 0);
  }

  // ---------------------------------------------------------------- 탄·미사일·폭탄·보석
  const colCache = new Map();
  function rgb(s) {   // '#rrggbb' → [r, g, b]
    let c = colCache.get(s);
    if (!c) { const n = parseInt(String(s).slice(1), 16) || 0xffffff; c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; colCache.set(s, c); }
    return c;
  }
  const lighter = (c, k) => [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k];
  function shots() {
    const G = window.G, C = window.CFG;
    // 아군 탄: 빛줄기를 화면에서 나아가는 방향으로 돌림 (세로는 눌려 보이므로 화면 위 방향으로 계산)
    for (const b of G.pbullets) {
      const x = b.x / S, y = b.y / S;
      if (b.hid || !seen(x, y, 30)) continue;
      const t = b.tier, c = rgb(b.auto ? '#8ef6ff' : t ? t.color : '#fff3b0'), w = b.auto ? 1 : Math.max(2, Math.round((t ? t.width : 3) / S + 0.4));
      spr(F.pbullet, x, y, AIR, { spin: Math.atan2(b.vx, -b.vy * SQ), col: lighter(c, 0.25), scale: b.sm ? 0.72 : b.light ? 0.6 : b.auto ? 0.8 : w > 2 ? 1 + (w - 2) * 0.35 : 1, layer: 3 });
    }
    // 적 탄: 분홍(작음)·주황(큼) 구슬. 사라지기 직전에는 깜빡임. 전기 불꽃 탄은 예전 그리기가 그림
    for (const b of G.ebullets) {
      if (b.spark) continue;
      const x = b.x / S, y = b.y / S;
      if (!seen(x, y, 20)) continue;
      if (b.glass) { const k = Math.min(1, (G.t - (b.bt0 || (b.bt0 = G.t))) / 0.4), z = b.gx != null ? 3 + (AIR - 3) * (1 - (1 - k) * (1 - k)) : AIR, h = (b.dmg * 7 + b.x * 0 + (b.sd || (b.sd = Math.random() * 9))); spr(F.glowdot, x, y, z, { col: [255, 60, 200], a: 0.8, scale: 0.62, layer: 2 }); obj(D['gshard' + (Math.floor(h) % 3)], 0, x, y, b.wait == null ? Math.atan2(b.vy, b.vx) - Math.PI / 2 : now * 7 + h, z - 2, 0.35, 0.82, 0); continue; }   // 유리 파편: 옥빛 조각에 적의 자홍 빛무리
      const fade = b.life < 0.7 ? (Math.floor(b.life * 16) & 1 ? 0.15 : 1) : 1, r = Math.max(2, Math.round(b.r / S + 0.5)), big = b.r >= 6;
      // 땅에서 쏜 탄: 포구 높이에서 나와 기체 높이까지 솟아오름. 쏜 자리와 기체 사이를 얼마나 왔는지로 높이를 정하므로
      // 화면에서는 포구에서 기체로 곧게 날아오고, 기체에 닿을 때는 반드시 기체 높이임 (판정은 평면 그대로라 보이는 것과 맞음)
      let alt = AIR, sk = 1;
      if (b.gx != null && !b.gtop) {
        const e = b.src, h0 = e && e.type === 'turret' ? (e.sea ? 14 : 9) : 6, pl = G.player;
        const dS = Math.hypot(U.wrapD(b.x - b.gx, 5120), U.wrapD(b.y - b.gy, 5120)), qx = U.wrapD(pl.x - b.x, 5120), qy = U.wrapD(pl.y - b.y, 5120);
        let k = dS / (dS + Math.max(0, Math.hypot(qx, qy) - 26) + 0.001);
        if (qx * b.vx + qy * b.vy < 0) k = (b.gk || 0) + (G.t - (b.gkt == null ? G.t : b.gkt)) * 1.6;   // 기체를 지나쳐 멀어지는 탄은 그대로 마저 올라옴
        k = Math.min(1, Math.max(b.gk || 0, k)); b.gk = k; b.gkt = G.t; if (k >= 1) b.gtop = true;
        alt = Math.round(h0 + (AIR - h0) * k); sk = 0.8 + 0.2 * k;
      }
      if (b.bolt) {   // 광석 파수꾼의 탄: 긴 꼬리를 끄는 밝은 바늘 (다른 적 탄과 같은 색 계열로 두어 피할 것임을 바로 알게 함)
        const v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v, sp = Math.atan2(uy * SQ, ux);
        for (let i = 1; i <= 5; i++) spr(F.gseg3_8, x - ux * 6 * i, y - uy * 6 * i, alt, { spin: sp, col: [236, 96, 255], a: 0.75 - 0.13 * i, layer: 3 });
        spr(F.glowdot, x, y, alt, { col: [255, 120, 255], a: 0.7, scale: 0.6, layer: 2 });
      }
      spr(big ? F.ebulletL : F.ebullet, x, y, alt, { t: now + (b.x + b.y) * 0.01, a: fade, scale: (big ? Math.max(0.8, r / 5) : Math.max(0.67, r / 3)) * sk, layer: 4 });
    }
    // 아군 미사일
    for (const m of G.missiles) {
      const x = m.x / S, y = m.y / S;
      if (!seen(x, y, 30)) continue;
      obj(m.mini ? D.mini : D.missile, 0, x, y, m.a - Math.PI / 2, AIR - 2, 0, 1, 0);
    }
    // 지상 미사일: 기체 높이에서 떨어져 나와 땅의 표적으로 내려꽂힘. 내려가는 기울기만큼 기수를 숙인 모형을 씀
    for (const m of G.gmsls) {
      const x = m.x / S, y = (m.y + (G.aimUp || 0) * m.h) / S;
      if (!seen(x, y, 40)) continue;
      const dn = (Math.atan2(-m.dh * AIR * S, m.v) * 180) / Math.PI, def = dn > 30 ? D.gmsl_d40 : dn > 9 ? D.gmsl_d20 : D.gmsl;
      obj(def, 0, x, y, m.ta - Math.PI / 2, Math.max(0, Math.round(AIR * m.h - PITCH_OZ[def])), 0, 1, 0);
    }
    // 적 미사일. 땅에서 쏜 것은 기수를 들고 땅에서 기체 높이까지 실제로 솟아오름 (SK.rise)
    const M = C.emissile, pl = G.player;
    for (const m of G.emissiles) {
      const x = m.x / S, y = m.y / S;
      if (!seen(x, y, 30)) continue;
      const vp = m.kind === 'viper', turn = (m.va != null ? m.va : m.a) - Math.PI / 2;
      if (m.kind === 'prox') {   // 근접 신관 테슬라 미사일: 가까워질수록 구슬이 빠르게 깜빡임
        const dist = Math.hypot(pl.x - m.x, pl.y - m.y), arm = dist < 260 ? 1 - dist / 260 : 0;
        obj(D.prox, arm > 0 && (Math.floor(now * (6 + 20 * arm)) & 1) ? 1 : 0, x, y, turn, AIR - 3, 0, 1, 0);
        continue;
      }
      let paint = 0;
      if (!m.homing) paint = 2;
      else if (m.life < M.blinkTime && Math.floor(m.life * (m.life < M.blinkTime * 0.4 ? 12 : 6) * 2) % 2 === 0) paint = 1;
      const r = SK.rise(m);
      if (r) obj(r.def, paint, x, y, turn, r.alt, 0, r.sc, 0);
      else obj(vp ? D.viper : D.emissile, paint, x, y, turn, AIR - 2, 0, 1, 0);
    }
    // 폭탄: 기체 높이에서 땅의 낙하 지점까지 떨어짐
    for (const b of G.bombs) {
      if (b.t < 0) continue;
      const k = Math.min(1, b.t / b.T), x = (b.x + (b.tx - b.x) * k) / S, y = (b.y + (b.ty - b.y) * k) / S;
      if (!seen(x, y, 40)) continue;
      obj(D.bomb, 0, x, y, now * 3 + b.tx, Math.round((AIR - 6) * (1 - k * k)), 0, 1 - 0.25 * k, 0);
    }
  }
  // 솟아오르는 적 미사일의 자세. 솟는 중이 아니면 null.
  // def 기울어진 모형 · alt 모형 바닥 높이 · sc 크기 · h 몸 한가운데 높이 · cy 몸 한가운데가 기체 높이보다 화면에서 얼마나 아래인지 · tl 꼬리까지 수평 거리 · td 꼬리가 한가운데보다 얼마나 아래인지
  // (예전 그리기가 불꽃·연기를 같은 자리에 맞추려고 같이 씀)
  SK.rise = function (m) {
    if (!m.rise || m.kind === 'prox') return null;
    const G = window.G, vp = m.kind === 'viper', age = G.t - (m.born || 0);
    let e2, deg;
    if (vp) {
      if (m.st !== 'launch') return null;
      const r0 = Math.min(1, age / m.rise), lv = Math.min(1, Math.max(0, (age - m.rise) / 0.25)), tk = lv * lv * (3 - 2 * lv);
      e2 = r0 * r0 * (3 - 2 * r0); deg = (Math.acos(0.5 + 0.5 * tk) * 180) / Math.PI;   // 60도로 솟은 뒤 수평을 찾음
    } else {
      const ra = age / m.rise;
      if (ra >= 1) return null;
      e2 = ra * ra * (3 - 2 * ra); deg = 60 * (1 - e2);
    }
    const id = vp ? 'viper' : 'emissile', step = deg >= 50 ? 60 : deg >= 30 ? 40 : deg >= 10 ? 20 : 0;
    const def = step ? D[id + '_p' + step] : D[id], oz = step ? PITCH_OZ[def] : 2, alt = Math.max(0, Math.round(AIR * e2 - oz));
    const sc = 0.8 + 0.2 * e2, half = (vp ? 7 : 6) * sc, th = (step * Math.PI) / 180;
    return { def, alt, sc, h: alt + oz, cy: AIR - alt - oz, tl: half * Math.cos(th), td: half * Math.sin(th) };
  };
  // ---------------------------------------------------------------- 빛 번짐·입자
  // 예전 그리기의 glow·glowLine·glowRing 과 입자를 엔진 스프라이트로 그림 (SK.fx: 월드를 그리는 동안만 켜짐. HUD 의 빛은 예전대로).
  // 예전 그리기가 계산한 화면 점 (sx, sy) 는 지금 층의 높이(SK.lift)에 있는 것으로 보고 월드 좌표로 되돌려 놓음.
  SK.fx = false;
  const GA = 0.5;   // 빛 세기 (예전 GLOW_A)
  // SK.gc: 땅(또는 한 높이의 평면)에 누운 이펙트의 중심 세로 자리. 정해져 있으면 그 중심에서 벗어난 세로 거리를 '평면 위의 거리'로 보고 카메라 기울기만큼 눕힘
  // (예전 그리기는 위에서 똑바로 본 원·띠를 그리므로, 그대로 두면 기울어진 엔진 땅과 어긋남). 없으면 예전 화면 자리에 그대로 그림
  SK.gc = null; SK.gm = false; SK.bias = 0; SK.rnd = false;
  SK.pr = false;   // 켜져 있는 동안 예전 그리기의 rect·disc·line 을 엔진 조각으로 (사막 이펙트를 그리는 구간)
  function sprS(sheet, sx, sy, o) { spr(sheet, sx + camx - (bw >> 1) + shx, SK.gc == null ? (sy + SK.oy + SK.lift) / SQ : (SK.gc + SK.oy + SK.lift) / SQ + (sy - SK.gc), SK.lift, o); }
  SK.glow = function (x, y, r, col, a) {
    a *= GA; r *= 0.75;
    if (!(a > 0.01) || !(r > 0)) return;
    if (r < 4.5) sprS(F.glowS, x, y, { col: rgb(col), a: Math.min(1, a), scale: r / 4.5, layer: 2 });
    else sprS(F.glowdot, x, y, { col: rgb(col), a: Math.min(1, a), scale: r / 16.5, layer: 2 });
  };
  const segH = (th) => (th < 2.2 ? 1 : th < 4.5 ? 3 : th < 11 ? 7 : 17);
  // 빛줄기: 굵기에 맞는 조각을 길이 16·8·4·2 로 이어 붙임. layer 2 = 더해 그림(빛), 4 = 겹쳐 그림(또렷한 심)
  function segs(x0, y0, x1, y1, H, sc, c, a, layer) {
    if (SK.gc != null) { const g = SK.gc; SK.gc = null; segs(x0, g + (y0 - g) * SQ, x1, g + (y1 - g) * SQ, H, sc, c, a, layer); SK.gc = g; return; }   // 누운 선: 끝점을 먼저 눕혀 방향까지 맞춤
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    const bias = SK.bias;
    if (L < 0.75) { sprS(F['gseg' + H + '_2'], x0, y0, { col: c, a, scale: sc, layer, bias }); return; }
    const ux = dx / L, uy = dy / L, spin = Math.atan2(dy, dx);
    let pos = 0;
    for (const len of [16, 8, 4, 2]) { const l = len * sc; while (L - pos >= l - 0.01) { sprS(F['gseg' + H + '_' + len], x0 + ux * (pos + l / 2), y0 + uy * (pos + l / 2), { col: c, a, scale: sc, spin, layer, bias }); pos += l; } }
    if (L - pos > 0.6 || pos === 0) sprS(F['gseg' + H + '_2'], x1 - ux * sc, y1 - uy * sc, { col: c, a, scale: sc, spin, layer, bias });
  }
  SK.gline = function (x0, y0, x1, y1, w, col, a) {
    a = Math.min(1, a * GA * 1.1);
    if (!(a > 0.01)) return;
    const th = Math.max(1, w * 3.2), H = segH(th);
    segs(x0, y0, x1, y1, H, H === 1 ? 1 : th / H, rgb(col), a, 2);
  };
  // 또렷한 선 (광선의 심·번개·불티): 한 점 굵기 조각을 굵기만큼 늘려 이어 붙임
  SK.cline = function (x0, y0, x1, y1, col, a, w, layer) { if (a > 0.02) segs(x0, y0, x1, y1, 1, Math.max(1, w || 1), rgb(col), Math.min(1, a), layer || 4); };
  SK.beam = false;   // 켜져 있는 동안 예전 그리기의 line() 을 엔진 선으로 (광선·이펙트를 그리는 구간)
  // 고리·호: 짧은 빛줄기 조각을 둘레에 이어 붙임
  SK.gring = function (x, y, r, w, col, a, a0, a1) {
    a = Math.min(1, a * GA * 1.1);
    if (!(a > 0.01) || !(r > 0)) return;
    const th = Math.max(1, w * 3), H = segH(th), sc = H === 1 ? 1 : th / H, c = rgb(col), full = a0 == null, span = full ? TAU : a1 - a0;
    const len = r < 4 ? 2 : r < 12 ? 4 : r < 36 ? 8 : 16, n = Math.max(full ? 6 : 1, Math.round((Math.abs(span) * r) / (len * sc))), sh = F['gseg' + H + '_' + len];
    // 고리는 평면(땅·비행면)에 누운 원이므로 기울어진 화면에서는 세로가 눌린 타원: 조각의 자리와 기울기를 타원에 맞춤.
    // SK.rnd 가 켜져 있으면 세워서 둥글게 (공 모양 쉴드, 광선 입구, 조준 표식). SK.gc 구간은 sprS 가 이미 눕힘.
    const flat = !SK.rnd && SK.gc == null, ky = flat ? SQ : 1;
    for (let i = 0; i < n; i++) { const an = (full ? 0 : a0) + ((i + 0.5) / n) * span, ca = Math.cos(an), sa = Math.sin(an); sprS(sh, x + ca * r, y + sa * r * ky, { col: c, a, scale: sc, spin: flat ? Math.atan2(ca * SQ, -sa) : an + Math.PI / 2, layer: 2 }); }
  };
  // 또렷한 호: 평면에 누운 원의 한 토막을 한 점 굵기 조각으로 이어 붙임 (따개비 충격 고리의 흰 띠·예고 고리)
  SK.carc = function (x, y, r, a0, a1, col, a, w) {
    if (!(a > 0.02) || !(r > 0.5)) return;
    const c = rgb(col), sc = Math.max(1, w || 1), span = a1 - a0, len = r < 4 ? 2 : r < 12 ? 4 : r < 36 ? 8 : 16, n = Math.max(1, Math.ceil((Math.abs(span) * r) / (len * sc))), sh = F['gseg1_' + len], bias = SK.bias;
    a = Math.min(1, a);
    for (let i = 0; i < n; i++) { const an = a0 + ((i + 0.5) / n) * span, ca = Math.cos(an), sa = Math.sin(an), sx = x + ca * r, sy = y + sa * r * SQ;
      if (sx < -12 || sx > bw + 12 || sy < -12 || sy > bh + 12) continue;
      sprS(sh, sx, sy, { col: c, a, scale: sc, spin: Math.atan2(ca * SQ, -sa), layer: 1, bias }); }
  };
  // 또렷한 원판 (불꽃 마디·섬광): 반지름 12점까지는 그 크기의 그림, 그보다 크면 늘림
  SK.disc = function (x, y, r, col, a, layer) {   // 누운 평면 위(SK.gc)에서는 눌린 타원
    if (!(r < 400)) return;
    const ri = Math.max(0, Math.round(r));
    sprS(SK.gc != null ? F.discG : F.discW, x, y, { col: rgb(col), a: a == null ? 1 : Math.min(1, a), t: Math.min(12, ri) + 0.5, scale: ri > 12 ? ri / 12 : 1, layer: layer || 4, bias: SK.bias });
  };
  // ---- 사막 이펙트 조각
  // 가로줄 (길이 w, 굵기 한 점)
  function bar(x, y, w, c, a) { while (w > 0) { const n = Math.min(24, w); sprS(F.bar, x, y, { col: c, a, t: n - 0.5, layer: 1, bias: SK.bias }); x += n; w -= n; } }
  SK.rect = function (x, y, w, h, col, a) {
    if (!(a > 0.02) || !(w > 0) || !(h > 0)) return;
    const c = rgb(col); a = Math.min(1, a); w = Math.round(w); h = Math.round(h);
    if (w === h && w <= 8) { sprS(F.dot, x, y, { col: c, a, scale: w, layer: 1, bias: SK.bias }); return; }
    for (let j = 0; j < h; j++) bar(x, y + j, w, c, a);
  };
  // ---------------------------------------------------------------- 죽을 때 튀는 조각 · 땅에 남는 시체 · 잘린 다리
  // 조각 하나가 쓸 모형을 고름 (gk: 예전 그리기가 붙인 표시). 같은 폭발의 조각들은 차례로 서로 다른 조각을 받음
  const GIB_SET = {
    jelly: [['jelly', 6], 1], wasp: [['wasp', 6], 1], manta: [['manta', 8], 1], carrier: [['carrier', 12], 1], carrierBit: [['carrier', 12], 0.5], krShard: [['kraken', 10], 1.05], k2: [['k2', 16], 1],
    barnR: [['barnR', 6], 1], barnB: [['barnB', 6], 1], wormB: [['wormB', 3, 'wormC', 3], 1], wormT: [['wormT', 2], 1], wormH: [['wormH', 4], 1],
  };
  const GIB_BIT = ['gbFang', 'gbMeat', 'gbRib', 'gbGut', 'gbMeat'], AIRH = 26;
  let gseq = 0;
  function gibModel(g) {
    if (g._m) return g._m;
    const i = gseq++; let def, k = 1, pt = 0, dust = false;
    const set = GIB_SET[g.gk];
    if (g.skull) { def = D.gbSkull; k = 1.15; dust = true; }
    else if (set) { const L = set[0]; let n = 0; for (let j = 1; j < L.length; j += 2) n += L[j]; let q = i % n, j = 0; while (q >= L[j + 1]) { q -= L[j + 1]; j += 2; } def = D['gb_' + L[j] + '_' + q]; k = set[1]; dust = g.gk[0] === 'w' || g.gk[0] === 'b'; }
    else if (g.gk === 'eye') { def = D.gbEye; k = 1.1; }
    else if (g.gk === 'beak') { def = D.gbBeak; k = 1.1; }
    else if (g.gk === 'arm') def = D['gbArm' + (i % 3)];
    else if (g.gk === 'waspOrb') { def = D.orb; k = 0.85 - (i % 7) * 0.07; }
    else if (g.gk === 'bit') { def = D[GIB_BIT[i % 5]]; k = 1.25; dust = true; }
    else { def = D.gbMeat; k = 1.2; }
    return (g._m = { def, pt, k, dust });
  }
  // 날아가는 조각. 높이 z(게임 단위)는 공중 기체 높이(AIRH)까지는 그대로, 그 위로는 완만하게 (땅에서 치솟는 조각이 화면 밖으로 나가지 않게)
  SK.gib = function (g, sc, end) {
    const m = gibModel(g), zc = g.z <= AIRH ? Math.max(0, g.z) : AIRH + (g.z - AIRH) * 0.3, x = g.x / S, y = (g.y - zc) / S;
    if (m.def < 0 || !seen(x, y, 70)) return;
    obj(m.def, 0, x, y, g.ang, Math.round((AIR * zc) / AIRH), 0, Math.max(0.12, sc * m.k * (1 - 0.6 * end * end)), 0);
  };
  // 땅에 떨어져 남은 조각: 닿는 순간 살짝 눌리고, 식으며 모래 먼지가 앉고(색 1), 끝에는 모래에 묻히듯 작아짐
  SK.rest = function (r, age, out, hit, sc) {
    const m = gibModel(r.g || r);
    if (m.def < 0) return;
    obj(m.def, m.dust && !r.skull && age > 2.2 ? 1 : 0, r.x / S, r.y / S, r.ang, 0, 0, Math.max(0.1, sc * m.k * (1 - 0.1 * hit) * (out < 1 ? 0.35 + 0.65 * out : 1)), 0);
  };
  // 잘려 날아가는 문어 다리: 꿈틀대는 마디(예전 그리기가 계산, 월드 단위)를 공 사슬로. 떨어지며 낮아지고 끝에는 작아져 사라짐
  SK.sev = function (q, pts, mx, my, u) {
    const fall = Math.pow(Math.min(1, u * 1.3), 1.35), alt = (AIR - 7) * (1 - 0.82 * fall), e = u > 0.65 ? (u - 0.65) / 0.35 : 0, fk = 1 - 0.75 * e * e, bx = q.x / S, by = q.y / S, n = pts.length;
    if (!seen(bx, by, 120)) return;
    let lx = 1e9, ly = 1e9;
    for (let i = 0; i < n; i++) {
      const p = pts[i], r = p[2] * fk;
      if (i && i < n - 1 && Math.hypot(p[0] - lx, p[1] - ly) < Math.max(2.2, r * 1.6)) continue;
      lx = p[0]; ly = p[1];
      obj(D.orb, 6, bx + (p[0] - mx) / S, by + (p[1] - my) / S, 0, Math.max(0, Math.round(alt - r)), 0, Math.max(0.25, r / 3.1), 0);
    }
    const p0 = pts[0], r0 = p0[2] * fk * 0.78, p1 = pts[1] || p0, dl = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) || 1;   // 잘린 단면: 다리 뿌리 바깥으로 살짝 내민 붉은 살
    obj(D.orb, 1, bx + (p0[0] - mx + ((p0[0] - p1[0]) / dl) * r0 * 0.9) / S, by + (p0[1] - my + ((p0[1] - p1[1]) / dl) * r0 * 0.9) / S, 0, Math.max(0, Math.round(alt - r0)), 0, Math.max(0.25, r0 / 3.1), 0);
  };
  // 끊겨 떨어지는 거머리 촉수 토막: 살아 있는 촉수와 같은 공 사슬 + 끝의 빨판, 끊긴 쪽은 붉은 살
  SK.leechCut = function (pts, fade, landed) {
    const top = AIR - 12, n = pts.length - 1, fk = 0.35 + 0.65 * Math.max(0, Math.min(1, fade));
    for (let i = 0; i <= n; i++) {
      const q = pts[i], w = Math.max(2, q.w) * fk;
      obj(D.orb, i % 4 === 2 ? 7 : 3, q.x / S, q.y / S, 0, Math.max(0, Math.round(q.z * top - w * 0.3)), 0, w / 5.5, 0);
    }
    const A = pts[0], Z = pts[n];
    obj(D.orb, 8, A.x / S, A.y / S, 0, Math.max(0, Math.round(A.z * top)), 0, 0.75 * fk, 0);
    obj(D.sucker, 0, Z.x / S, Z.y / S, now * 0.5, Math.max(0, Math.round(Z.z * top + 1)), 0, Math.max(0.6, (2 + 2 * Z.z) / 3.6) * fk, 0);
  };
  // 추락하는 모함: 가장 다친 색의 몸이 천천히 돌며 작아지고(멀어짐), 뜯겨 나간 자리마다 붉은 속살 덩이가 드러남
  SK.cfall = function (c, k, sc) {
    const x = c.x / S, y = c.y / S, base = AIR - 14, tw = 0.5 * k * k, ct = Math.cos(tw), st = Math.sin(tw), R = CARR[0], H = CARR[1];
    obj(D.carrier0, 3, x, y, tw, base, 0, sc, 0);
    const hs = c._h; if (!hs) return;
    for (let i = Math.max(0, hs.length - 28); i < hs.length; i += 2) {
      const hx = hs[i][0], hy = hs[i][1] / 0.8, hr = hs[i][2] * 1.25, rr = Math.min(0.98, Math.hypot(hx, hy) / R), zt = H * Math.sqrt(1 - rr * rr);
      obj(D.orb, 8, x + (hx * ct - hy * st) * sc, y + (hx * st + hy * ct) * sc, 0, Math.round(base + zt * sc - hr * 1.15), 0, Math.max(0.3, (hr / 3.1) * sc), 0);
    }
  };
  // ---- 모래 둔덕 (스택 모형). 자리는 월드 점(px) 단위. SK.bias: 둔덕 위에 얹히는 모래알·눈 조각이 둔덕에 가리지 않게 올려 주는 깊이
  SK.mound = function (id, wx, wy, scale, paint) { if (!(scale < 0.2)) obj(D[id], paint || 0, wx, wy, 0, 0, 0, scale || 1, 0); };
  // 모래 먼지 덩이 (v 0~3 밝은 먼지, 4~7 그늘). 가로세로 비율에 따라 둥근 것·납작한 것을 고름
  const DUST_SH = [70, 42, 22];
  SK.dust = function (v, x, y, w, h, a) {
    if (!(a > 0.015) || w < 3) return;
    const hh = SK.gc != null ? h * SQ : h, wide = hh / w < 0.8;
    sprS(wide ? F.dustw : F.dust, x, y, { col: v >= 4 ? DUST_SH : null, a: Math.min(1, a), scale: wide ? Math.sqrt((w * hh) / (48 * 30)) : Math.sqrt((w * hh) / (48 * 48)), t: (v & 3) + 0.5, layer: 1 });
  };
  // 불 덩이 (화염방사 불줄기의 마디, 그 그림자)
  SK.blob = function (x, y, r, col, a, v) {
    if (!(a > 0.02)) return;
    r = Math.max(1, Math.min(34, Math.round(r))); const c = rgb(col);
    sprS(F.blobW, x, y, { col: c, a: Math.min(1, a), scale: r / 12, t: (((v | 0) % 3) + 3) % 3 + 0.5, layer: c[0] + c[1] + c[2] < 150 ? 1 : 4 });
  };
  // 화염 회오리의 단면 고리 하나 (h: 0 밑동 ~ 1 꼭대기, ph: 줄무늬가 돈 각도)
  SK.wring = function (x, y, r, h, ph, a) {
    if (!(a > 0.02) || !(r > 1)) return;
    const band = h < 0.12 ? 0 : h < 0.4 ? 1 : h < 0.75 ? 2 : 3, u = ((ph * 5) / TAU) % 1, f = Math.floor((u < 0 ? u + 1 : u) * 6) % 6, small = r < 11;
    sprS(small ? F.whirlS : F.whirlL, x, y, { a: Math.min(1, a), scale: r / (small ? 6.3 : 14.3), t: band * 6 + f + 0.5, layer: 4 });
  };
  SK.pool = function (x, y, w, a) { sprS(F.puddle, x, y, { a: Math.min(1, a), scale: w / 41, layer: 1 }); };
  // 그을음 자국 + 잠깐 남는 불씨
  const fr1 = (v) => v - Math.floor(v), hsh = (i, sd) => fr1(Math.sin(i * 12.9898 + sd * 78.233) * 43758.5453);
  SK.scorch = function (x, y, ri, A, age, seed) {
    sprS(F.scorch, x, y, { a: Math.min(1, A), scale: Math.max(0.3, ri / 15), t: ((seed | 0) & 1) + 0.5, layer: 1 });
    if (age < 3.5) for (let i = 0; i < 9; i++) {
      const an = hsh(i, seed) * TAU, d = Math.sqrt(hsh(i + 20, seed)) * ri * 0.65, h = hsh(i + 40, seed), al = A * (1 - age / 3.5) * (0.6 + 0.4 * Math.sin(now * 9 + h * 40));
      if (al > 0.03) sprS(F.dot, x + Math.round(Math.cos(an) * d), y + Math.round(Math.sin(an) * d * SQ), { col: h > 0.8 ? [255, 210, 122] : [255, 106, 32], a: Math.min(1, al), layer: 4 });
    }
  };
  // 화염 구름: 가운데 큰 덩이 + 둘레의 덩이 여섯 + 위에 얹힌 작은 덩이들. 처음엔 흰 불, 식으며 주황 → 붉은 잿불 → 잿빛 연기
  SK.fcloud = function (c, x, y, rd, k, al) {
    if (!(al > 0.02)) return;
    const sd = c.sd * 9999, tt = c.t, cl = (v) => Math.max(0, Math.min(1, v));
    const hot = cl(1.2 - k * k), flash = Math.max(0, 1 - tt / 0.22) * 0.55, mx = cl((k - 0.7) / 0.2), cool = 0.1 + 0.5 * k + 0.7 * mx;
    const ball = (px, py, r, T, i) => {
      let lv = Math.max(0, Math.min(5, Math.round((0.78 - T) / 0.155)));
      if (mx > 0.2 && lv >= 4) lv = mx > 0.65 ? 7 : 6;
      sprS(F.fball, x + px * rd, y + py * rd, { a: Math.min(1, al), scale: Math.max(0.2, (r * rd) / 14), t: lv * 2 + (i & 1) + 0.5, layer: lv <= 3 ? 4 : 1 });
    };
    const L = [];
    for (let i = 1; i < 7; i++) {
      const h1 = hsh(i, sd), h2 = hsh(i + 9, sd), h3 = hsh(i + 18, sd), an = (i / 6) * TAU + h1 * 0.9 + tt * 0.22 * (i & 1 ? 1 : -1), d = (0.44 + 0.16 * h2) * (0.78 + 0.28 * k);
      L.push([Math.cos(an) * d, Math.sin(an) * d, (0.36 + 0.16 * h3) * (1 + 0.07 * Math.sin(tt * (2.3 + 2 * h1) + h2 * 6)), hot * 0.5 + flash - cool * (0.2 + 0.5 * h2), i]);
    }
    L.sort((p, q) => p[1] - q[1]);
    for (const q of L) ball(q[0], q[1], q[2], q[3], q[4]);
    ball(0, 0, 0.58 + 0.03 * Math.sin(tt * 3.1), hot * 0.66 + flash - cool * 0.25, 0);
    for (let i = 0; i < 14; i++) {   // 위에 얹힌 작은 덩이: 식은 꼭대기(어두움)와 뜨거운 골(밝음)이 섞여 뭉게뭉게한 부피를 냄
      const h1 = hsh(i + 30, sd), h2 = hsh(i + 39, sd), h3 = hsh(i + 48, sd), an = h1 * TAU + tt * 0.3 * (i & 1 ? 1 : -1), d = (0.12 + 0.62 * h2) * (0.8 + 0.25 * k);
      ball(Math.cos(an) * d, Math.sin(an) * d - 0.05, (0.2 + 0.16 * h3) * (1 + 0.1 * Math.sin(tt * 3 + i)), hot * 0.58 + flash - cool * (0.1 + 0.7 * h3) + (i % 3 === 0 ? 0.14 : -0.04), i + 1);
    }
  };
  SK.puff = function (x, y, r, col, a) { sprS(F.puff, x, y, { col: lighter(rgb(col), 0.2), a: Math.min(1, a), scale: Math.max(0.12, r / 7.6), t: 0.5, layer: 1 }); };
  // 입자 하나. 엔진이 그렸으면 true (예전 그리기는 건너뜀). 층(0 아래: 연기·먼지 / 1 위: 불·불티·피·파편)은 예전 순서 그대로.
  const ease = (k) => 1 - (1 - k) * (1 - k), mixc = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  const PKIND = { smoke: 0, dust: 0, trail: 0, fire: 1, spark: 1, blood: 1, meat: 1, shard: 1 };
  SK.part = function (q, layer) {
    const lay = PKIND[q.k];
    if (lay === undefined) return false;
    if (lay !== layer) return true;
    const k = q.t / q.T, x = q.x / S, y = q.y / S, alt = q.hz != null ? q.hz : SK.lift;   // hz: 이 입자만의 높이 (솟아오르는 미사일의 연기)
    if (!seen(x, y, 60)) return true;
    const v = (((q.vx * 7.3 + q.vy * 3.1) | 0) & 3) + 0.5;
    switch (q.k) {
      case 'smoke': {
        const fin = Math.min(1, q.t / 0.25), r = (q.r * (1 + 1.6 * ease(k))) / S;
        const a = q.dark ? 0.62 * fin * Math.pow(1 - k, 1.1) : 0.5 * fin * Math.pow(1 - k, 1.3);
        const col = q.dark ? (k < 0.35 ? '#0c0a0a' : k < 0.7 ? '#181616' : '#262424') : q.col || (k < 0.25 ? '#3a3230' : k < 0.6 ? '#46454c' : '#5a5c64');
        spr(F.puff, x, y, alt, { col: lighter(rgb(col), q.dark ? 0.12 : 0.25), a: Math.min(1, a * 1.3), scale: Math.max(0.12, r / 7.6), t: v, layer: 1 });
        break;
      }
      case 'dust': {
        const r = (q.r * (1 + 1.8 * ease(k))) / S, a = 0.42 * Math.min(1, q.t / 0.12) * Math.pow(1 - k, 1.5);
        spr(F.puff, x, y, alt, { col: rgb(k < 0.3 ? '#8a7a60' : '#9a8c74'), a: Math.min(1, a * 1.3), scale: Math.max(0.12, r / 7.6), t: v, layer: 1 });
        break;
      }
      case 'trail':
        spr(F.puff, x, y, alt, { col: rgb(k < 0.3 ? '#6a5a52' : '#74757c'), a: 0.5 * (1 - k), scale: Math.max(0.12, ((q.r * (1 + k)) / S + 0.3) / 7.6), t: v, layer: 1 });
        break;
      case 'fire': {
        const r = (q.r * (q.rag ? 0.8 + 1.2 * ease(k) : 0.7 + 1.1 * ease(k))) / S;
        const col = q.rag ? (k < 0.15 ? '#fff0c8' : k < 0.35 ? '#ffc060' : k < 0.55 ? '#ff8a34' : k < 0.75 ? '#b8401a' : '#3e2c28') : (k < 0.12 ? '#fff4d8' : k < 0.3 ? '#ffd27a' : k < 0.5 ? '#ff9640' : k < 0.72 ? '#c8461e' : '#4a3430');
        const a = k < 0.6 ? 1 : Math.max(0, (1 - k) / 0.4) * (q.rag ? 1 : 0.85), sc = Math.max(0.12, r / 7.75);
        spr(F.fireb, x, y, alt, { col: rgb(col), a, scale: sc, t: v, layer: k < 0.72 ? 4 : 1 });
        if (k < 0.25 && r > 1.5) spr(F.fireb, x, y, alt, { col: [255, 250, 240], a: 1, scale: sc * 0.32, t: v, layer: 4 });   // 아주 뜨거운 심
        if (k < 0.55) { const gr = r * 1.8 * 0.75, ga = (0.55 - k) * 0.9 * GA; spr(gr < 4.5 ? F.glowS : F.glowdot, x, y, alt, { col: [255, 138, 58], a: Math.min(1, ga), scale: gr < 4.5 ? gr / 4.5 : gr / 16.5, layer: 2 }); }
        break;
      }
      case 'spark': {
        const ox = camx - (bw >> 1) + shx, x2 = x - ox, y2 = y * SQ - SK.oy - alt, x1 = (q.x - q.vx * 0.03) / S - ox, y1 = ((q.y - q.vy * 0.03) / S) * SQ - SK.oy - alt;
        SK.cline(x1, y1, x2, y2, q.col || (k < 0.3 ? '#ffffff' : k < 0.6 ? '#ffe0a0' : '#ff9a4a'), 1 - k);
        if (!q.col) SK.gline(x1, y1, x2, y2, 0.5, '#ffb060', (1 - k) * 0.7);
        break;
      }
      case 'blood': {
        const hz = Math.round((q.z || 0) / S), big = q.air ? (k > 0.6 ? 1 : q.sz) : q.sz, a = q.air ? (k < 0.5 ? 1 : Math.max(0, 1 - (k - 0.5) / 0.5)) : 1;
        spr(F.dot, x, y, alt + hz, { col: rgb(q.air && k >= 0.35 ? '#2a9a18' : '#5dff3a'), a, scale: big || 1, layer: 1 });
        if (big > 1) spr(F.dot, x, y, alt + hz, { col: rgb('#c8ff9a'), a, scale: 1, layer: 1 });
        break;
      }
      case 'meat': case 'shard': {
        const hz = q.k === 'meat' ? Math.round((q.z || 0) / S) : 0, c = q.c || ['#2a2830', '#8a8490'];
        const heat = q.hot ? Math.max(0, 1 - k * 2.2) : 0;
        const a = q.k === 'shard' ? (k > 0.8 ? (1 - k) / 0.2 : 1) : q.air ? (k > 0.5 ? Math.max(0, 1 - (k - 0.5) / 0.5) : 1) : k > 0.85 ? (1 - k) / 0.15 : 1;
        spr(F.chip, x, y, alt + hz, { col: heat > 0 ? mixc(rgb(c[1]), [255, 208, 138], heat) : lighter(rgb(c[1]), 0.1), a, scale: Math.max(0.5, ((q.sz || 2) + 1) / 5), spin: q.ang || 0, layer: heat > 0.2 || q.lit ? 4 : 1 });   // lit: 스스로 빛나는 조각 (깨진 실드)
        if (heat > 0.2) spr(F.glowS, x, y, alt, { col: [255, 138, 58], a: heat * 0.6 * GA, scale: 0.4, layer: 2 });
        break;
      }
    }
    return true;
  };
  function gems() {
    const G = window.G;
    for (const g of G.gems) {
      const x = g.x / S, y = g.y / S;
      if (!seen(x, y, 20)) continue;
      if (g.bhT && G.t - g.bhT < 0.1) continue;   // 블랙홀 원반 속에 들어가 있음
      const ph = (g.x * 0.013 + g.y * 0.017) % TAU;
      const bob = Math.sin(now * 2.2 + ph) * 0.8 + Math.sin(now * 3.7 + ph * 2.3) * 0.2, lift = g.pull ? 0 : bob * 4.5;
      if (g.core) {   // 수리 결정: 금빛으로 돌며 둥실 뜸
        const p2 = 0.5 + 0.5 * Math.sin(now * 3.4); spr(F.glowdot, x, y, AIR + 2 - Math.round(lift), { col: [255, 190, 70], a: 0.5 + 0.25 * p2, scale: 0.75 + 0.15 * p2, layer: 2 });
        obj(D.kcore, 0, x, y, now * 2.4, AIR - 4 - Math.round(lift), 0, g.pull ? 0.9 : 1, 0, null); continue;
      }
      spr(F.gem, x, y, AIR + 3 - Math.round(lift), { t: now + ph, scale: (g.pull ? 0.9 : 1 - lift / 40) * 0.7, layer: 4 });   // 보석 그림은 원래의 70% 크기 (줍는 범위는 그대로)
    }
  }

  // ---------------------------------------------------------------- 프레임 끝: 엔진에 넘김
  SK.floats = () => floats;
  SK.falls = () => KT.falls;   // 폭포 자리 (검사용)
  SK.end = function () {
    const G = window.G, W = window.W;
    SK.fx = false; SK.beam = false;
    const pf0 = performance.now();
    hashParams(W.seed);
    if (window.W.theme === 'karst') karstGround(); else if (window.W.theme === 'isles' || window.W.dune) seaIsles(); scenery(); pillars(); if (window.W.theme === 'karst') { karstThings(); spray(); oreBits(); } enemies();
    ticks();
    gems(); shots(); player();
    const pf1 = performance.now();
    // 바닥 셰이더에 넘기는 것: 싱크홀(화면에 걸친 4개까지, 8칸씩), 둥지 군락(5개)
    let e = 9, nSink = 0, nCreep = 0;
    let hole = null; if (G.bholes) for (const b of G.bholes) if (seen(b.x / S, (b.y - (G.aimUp || 0)) / S, b.R / S + 20)) hole = b;
    if (W.theme === 'desert' && G.sinks) for (const k of G.sinks) {
      if (nSink >= 4 || !seen(k.x / S, k.y / S, k.R / S * 2)) continue;
      const st = W.sinkState ? W.sinkState(k.ph, G.t) : null;
      extra[e++] = k.x / S; extra[e++] = k.y / S; extra[e++] = k.R / S; extra[e++] = st ? st.flow : 0;
      // 숨에 따라 땅이 뒤틀리는 정도 (예전 그리기의 sinkWarp 와 같은 꼴, 세기는 더 큼: 비틀림 1.6배·벌어짐 1.4배): 비틀림 각, 벌어짐, 잔물결 세기 또는 -1-날숨 진행, 잔물결 위상
      let tw = 0, dl = 0, m = 0;
      if (st && st.mode === 1) { const ramp = Math.min(1, st.k / 0.15); tw = 0.8 * Math.pow(st.k, 1.15); dl = 0.15 * ramp * (0.55 + 0.45 * st.k) + 0.012 * Math.sin(G.t * 5.2) * ramp; m = ramp; }
      else if (st && st.mode === 2) { tw = 0.8; dl = 0.15 - 0.07 * st.k; m = 1; }
      else if (st && st.mode === 3) { tw = 0.8 * Math.pow(1 - st.k, 3) * Math.cos(st.k * 7); dl = -0.2 * Math.sin(Math.min(1, st.k * 2.2) * Math.PI) * (1 - st.k); m = -1 - st.k; }
      extra[e++] = tw * 1.6; extra[e++] = dl * 1.4; extra[e++] = m; extra[e++] = (G.t * 6.5) % TAU; nSink++;
    }
    if (G.creeps) for (const c of G.creeps) {
      if (nCreep >= 5 || (hole && e > 48) || c.k <= 0 || !seen(c.x / S, c.y / S, c.r / S * 1.3)) continue;
      extra[e++] = c.x / S; extra[e++] = c.y / S; extra[e++] = c.r / S; extra[e++] = Math.min(1, c.k); nCreep++;
    }
    if (hole) {   // 블랙홀 (ground.wgsl 의 hole): 화면의 점마다 셰이더가 그림
      const b = hole, B = window.CFG.bhole, up = G.aimUp || 0, pl = G.player, ez = (q) => 1 - Math.pow(1 - Math.max(0, Math.min(1, q)), 3);
      let rs = 13, lens = 1, da = 1, ds = 1, bk = -1; const late = b.st === 'open' ? Math.max(0, (b.t / b.life - 0.65) / 0.35) : 1, eat = b.eatT ? Math.max(0, 1 - (G.t - b.eatT) / 0.25) : 0;
      if (b.st === 'fly') { rs = 3.2; lens = 0.8; da = 0.7; ds = 0.75; }
      else if (b.st === 'open') {   // 먼저 공간이 휘고(0~) 그림자가 벌어지고(0.05~) 가스가 모여 원반이 됨(0.2~)
        rs = 3.2 + 9.8 * ez((b.t - 0.05) / 0.4); lens = 0.8 + 0.2 * ez(b.t / 0.3) + 0.7 * Math.max(0, Math.sin(Math.min(1, b.t / 0.35) * Math.PI)); da = 0.25 + 0.75 * Math.min(1, Math.max(0, b.t - 0.15) / 0.5) + 0.25 * eat + 0.2 * late; ds = 0.75 + 0.25 * ez(b.t / 0.6);
        rs *= 1 + 0.03 * eat;
      } else if (b.st === 'shrink') { const q = b.t / B.shrink; rs = 1 + 12 * (1 - q * q); lens = 1.2 + 1.2 * q; da = 1.2 + 0.5 * q; ds = 1 - 0.25 * q; }   // 빛까지 빨아들이며 한 점으로
      else bk = Math.min(1, b.t / B.blastT);
      while (e < 52) extra[e++] = 0;
      if (b._tm == null || G.t < b._t0) { b._tm = b.sd * 20; b._t0 = G.t; } b._tm += (G.t - b._t0) * (1 + 0.9 * late); b._t0 = G.t;   // 끝으로 갈수록 빨리 돎
      for (const v of [b.x / S, (b.y - up) / S, b.st === 'fly' ? 26 : Math.min(150, b.R / S), rs, lens, da, ds, b._tm, bk, (b.br || 120) / S, pl.x / S, (pl.y - up) / S]) extra[e++] = v;
    }
    if (W.theme === 'karst' && lamps.length) {   // 엔진의 빛은 한 번에 16개: 화면 가운데에 가까운 것부터
      const cyw = K / SQ, L = [];
      for (let i = 0; i < lamps.length; i += 4) L.push([Math.hypot(lamps[i] - camx, (lamps[i + 1] - cyw) * SQ), i]);
      L.sort((a, b) => a[0] - b[0]);
      for (const [, i] of L.slice(0, 16 - nl)) {
        const big = lamps[i + 3] === D.kpagoda || lamps[i + 3] === D.kpav, fl = 0.92 + 0.08 * Math.sin(now * 5 + lamps[i] * 0.7);
        if (lamps[i + 2] === 3) light(lamps[i], lamps[i + 1], 74 + 5 * Math.sin(now * 1.6), 0.8, [1.15, 0.5, 1.2]); else if (lamps[i + 2] === 1) light(lamps[i], lamps[i + 1], (big ? 44 : 24) * fl, big ? 0.9 : 0.8, [1.3, 1.0, 0.62]);
        else light(lamps[i], lamps[i + 1], 62 + 2 * Math.sin(now * 2.2 + lamps[i]) + 34 * lamps[i + 3], 0.95 + 0.5 * lamps[i + 3], [1.35, 0.92, 0.4]);
      }
    }
    wormy = 0; if (W.theme === 'desert') { const q = eyeField(e); e = wormy === 2 ? q : wormField(e); }
    const n = HEAD + no * 10 + ns * 16 + nl * 7 + e;
    if (buf.length < n) buf = new Float32Array(n * 2);
    buf.fill(0, 0, HEAD);
    buf[0] = camx; buf[1] = K / SQ; buf[2] = SQ; buf[3] = 1; buf[4] = -shx; buf[5] = -shy; buf[6] = now % 3600; buf[7] = no; buf[8] = ns; buf[9] = nl;
    buf[10] = WPX; buf[11] = WPX; buf[12] = 1; buf[13] = 1; buf[14] = 1; buf[15] = 1; buf[16] = 1; buf[20] = -1; buf[23] = e;
    const mood = Math.max(0, [9051733, 5120733, 6630219, 7740561].indexOf(W.seed));   // 새 사막의 분위기: 협곡 / 묻힌 도시 / 유전 / 폭풍의 눈
    buf[24] = theme = W.dune ? 5 : W.theme === 'desert' ? 1 : W.theme === 'karst' ? 2 : W.theme === 'sim' ? 3 : W.theme === 'isles' ? 4 : 0; buf[25] = W.dune ? mood : W.theme === 'isles' ? (W.seed === 4402917 ? 1 : 0) : W.hOff || 0; buf[26] = nSink; buf[27] = nCreep;
    if (W.dune) { const q = [[0.3, 246, 214, 160], [0.55, 216, 200, 172], [0.34, 176, 160, 140], [0.72, 214, 134, 104]][mood]; for (let i = 0; i < 4; i++) buf[28 + i] = q[i]; } else if (W.theme === 'desert') { buf[28] = 0.4; buf[29] = 236; buf[30] = 190; buf[31] = 140; } else if (W.theme === 'karst') { buf[28] = 1; buf[29] = 122; buf[30] = 156; buf[31] = 172; } else if (W.theme === 'sim') { buf[28] = 0; } else if (W.theme === 'isles') { buf[28] = W.seed === 7130419 ? 0.62 : 0; buf[29] = 158; buf[30] = 190; buf[31] = 202; } else { buf[28] = 0.55; buf[29] = 176; buf[30] = 192; buf[31] = 208; }   // 흐르는 안개 / 모래 먼지
    if (G.eye && W.theme === 'desert') { const B = G.eye, over = B.st === 'over' ? 1 : B.st === 'die' ? 0.5 : 0; clearK += (over - clearK) * 0.03; buf[28] = buf[28] * (1 - 0.85 * clearK) + 0.22 * B.stormK; buf[14] *= 1 + 0.05 * clearK - 0.05 * B.stormK; buf[15] *= 1 + 0.06 * clearK - 0.09 * B.stormK; buf[16] *= 1 + 0.08 * clearK - 0.12 * B.stormK; } else clearK = 0;   // 유리눈: 폭풍이 불면 자욱하고 붉게, 쓰러지면 하늘이 갬
    if (W.theme === 'karst') { buf[14] = 1; buf[15] = 0.99; buf[16] = 0.98; buf[17] = 2; buf[18] = 2; buf[19] = 4; buf[20] = 0.2; }   // 등불이 물체도 비추게 엔진의 시간대를 켬 (빛깔은 거의 그대로)
    if (hole) buf[35] = 1;   // 블랙홀이 화면에 있음 (값은 추가 칸 52..63)
    let at = HEAD;
    buf.set(objs.subarray(0, no * 10), at); at += no * 10;
    buf.set(sprs.subarray(0, ns * 16), at); at += ns * 16;
    buf.set(lits.subarray(0, nl * 7), at); at += nl * 7;
    buf.set(extra.subarray(0, e), at); at += e;
    try { ace.frame(buf.subarray(0, at)); } catch (err) { SK.fail(err); SK.apply(); }
    if (SK.perf) { SK.perf.build = pf1 - pf0; SK.perf.submit = performance.now() - pf1; }   // 속도 측정판(sk-perf.js)용
    SK.stats = { objects: no, sprites: ns, lights: nl };
  };
})();
