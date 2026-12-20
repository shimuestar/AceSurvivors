// Ace Survivors 엔진판 속도 측정판.
//
// 여는 법: ` 키(숫자 1 왼쪽) 또는 F8. 한 프레임에 걸린 시간을 1초마다 모아 화면 왼쪽에 보여 줍니다.
//   화면   — 초당 프레임 수, 가장 느린 프레임, 끊긴 프레임 수
//   계산   — 자바스크립트가 쓴 시간: 게임 규칙 / 그리기 준비(예전 그리기 + 엔진에 넘길 목록 만들기) / 엔진 넘김(엔진이 그래픽 카드에 명령을 보내는 것까지)
//   판정   — 계산이 느린지, 그래픽 카드·화면 합성이 느린지
// 그래픽 카드가 실제로 그리는 시간은 브라우저가 알려 주지 않으므로, "프레임 간격 − 계산 시간"이 크면 그래픽 쪽이 느린 것으로 봅니다.
// "15초 자동 비교"는 엔진 화면 / 덧그림 층을 숨긴 엔진 화면 / 예전 화면을 5초씩 돌려 어느 쪽이 느린지 가려 줍니다.
(function () {
  'use strict';
  const SK = window.SK;
  const P = SK.perf = { on: false, build: 0, submit: 0 };
  let el = null, out = null, box = null, gpu = '알아보는 중…';
  let win = null, hist = [], ivs = [], hz = 60, hideOv = false, cmp = null, cmpRes = [], t00 = 0;

  function fresh() { return { n: 0, iv: 0, max: 0, up: 0, dr: 0, bd: 0, sb: 0, slow: 0, hitch: 0, t0: performance.now() }; }
  const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  function modeName() { return !SK.ready ? '예전 화면 (엔진 꺼짐: ' + (SK.error || SK.state) + ')' : SK.use ? (hideOv ? '엔진 화면 (덧그림 층 숨김)' : '엔진 화면') : '예전 화면'; }

  // 프레임마다 게임 루프가 부름: now(rAF 시각), 게임 규칙에 쓴 시간, 그리기에 쓴 시간 (ms)
  let last = 0;
  P.frame = function (now, up, dr) {
    if (!P.on) { last = 0; return; }
    if (!last) { last = now; win = fresh(); return; }
    const iv = now - last; last = now;
    if (iv > 1500) { win = fresh(); return; }   // 탭이 가려졌다 돌아온 것은 버림
    const w = win, target = 1000 / hz;
    w.n++; w.iv += iv; if (iv > w.max) w.max = iv; w.up += up; w.dr += dr; w.bd += P.build; w.sb += P.submit;
    if (iv > target * 1.5) w.slow++; if (iv > 50) w.hitch++;
    P.build = 0; P.submit = 0;
    ivs.push(iv); if (ivs.length > 600) ivs.shift();
    if (performance.now() - w.t0 >= 1000) flush();
  };

  function flush() {
    const w = win; win = fresh();
    if (!w.n) return;
    // 화면 주사율: 최근 프레임 간격 가운데 빠른 쪽(10번째 백분위)으로 추정해 흔한 값에 맞춤
    const s = ivs.slice().sort((a, b) => a - b), p10 = s[Math.floor(s.length * 0.1)] || 16.7, raw = 1000 / p10;
    hz = [240, 165, 144, 120, 90, 75, 60].reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a), 60);   // 60 아래로는 잡지 않음 (느려서 그런 것이지 모니터가 느린 것이 아님)
    const G = window.G, st = SK.stats || {}, on = SK.on;
    const r = {
      t: Math.round((performance.now() - t00) / 1000), fps: (w.n * 1000) / w.iv, iv: w.iv / w.n, max: w.max, slow: w.slow, hitch: w.hitch, n: w.n,
      up: w.up / w.n, prep: (w.dr - w.sb) / w.n, bd: w.bd / w.n, sb: w.sb / w.n,
      obj: on ? st.objects | 0 : 0, spr: on ? st.sprites | 0 : 0, foes: G && G.enemies ? G.enemies.length : 0, shots: G ? ((G.pbullets || []).length + (G.ebullets || []).length) : 0,
      mode: modeName(), stage: G ? (G.stageIx | 0) + 1 : 0, state: G ? G.state : '',
    };
    r.cpu = r.up + r.prep + r.sb;
    const target = 1000 / hz;
    if (r.iv <= target * 1.15 && r.slow <= w.n * 0.03) r.verdict = '매끄러움';
    else if (r.cpu >= r.iv * 0.7) { const big = [['게임 규칙', r.up], ['그리기 준비', r.prep], ['엔진 넘김', r.sb]].sort((a, b) => b[1] - a[1])[0]; r.verdict = '계산이 느림 (가장 큰 것: ' + big[0] + ' ' + f1(big[1]) + 'ms)'; }
    else r.verdict = '그래픽 카드·화면 합성이 느림 (계산은 ' + f1(r.cpu) + 'ms 뿐)';
    hist.push(r); if (hist.length > 180) hist.shift();
    if (cmp) cmpStep(r);
    show(r);
  }

  // ---- 15초 자동 비교: 세 가지 화면을 5초씩 (바뀐 직후 1초는 버림)
  const PH = [['엔진 화면', true, false], ['엔진 화면, 덧그림 층 숨김', true, true], ['예전 화면', false, false]];
  function setMode(use, hide) {
    if (SK.ready) { SK.use = use; SK.apply(); }
    hideOv = hide;
    for (const id of ['game', 'glow']) { const c = document.getElementById(id); if (c) c.style.visibility = hide && SK.ready && SK.use ? 'hidden' : ''; }
  }
  function cmpStart() {
    if (cmp) return;
    cmp = { i: 0, sec: 0, acc: [], back: [SK.use, hideOv] }; cmpRes = [];
    setMode(PH[0][1], PH[0][2]);
  }
  function cmpStep(r) {
    cmp.sec++;
    if (cmp.sec > 1) cmp.acc.push(r);
    if (cmp.sec < 5) return;
    const a = cmp.acc, avg = (k) => a.reduce((s, q) => s + q[k], 0) / a.length;
    cmpRes.push({ name: PH[cmp.i][0], fps: avg('fps'), max: Math.max(...a.map((q) => q.max)), cpu: avg('cpu'), slow: a.reduce((s, q) => s + q.slow, 0), n: a.reduce((s, q) => s + q.n, 0) });
    cmp.i++; cmp.sec = 0; cmp.acc = [];
    while (cmp.i < PH.length && !SK.ready && PH[cmp.i][1]) cmp.i++;   // 엔진이 꺼져 있으면 엔진 단계는 건너뜀
    if (cmp.i >= PH.length) { setMode(cmp.back[0], cmp.back[1]); cmp = null; }
    else setMode(PH[cmp.i][1], PH[cmp.i][2]);
  }

  // ---- 보여 주기
  function show(r) {
    if (!out) return;
    const cv = document.getElementById('game'), dpr = window.devicePixelRatio || 1;
    const L = [];
    L.push('화면   ' + Math.round(r.fps) + ' fps (기준 ' + hz + 'Hz) · 가장 느린 프레임 ' + f1(r.max) + 'ms' + (r.hitch ? ' · 끊김 ' + r.hitch + '번' : ''));
    L.push('판정   ' + r.verdict);
    L.push('계산   게임 규칙 ' + f1(r.up) + ' + 그리기 준비 ' + f1(r.prep) + ' + 엔진 넘김 ' + f1(r.sb) + ' = ' + f1(r.cpu) + 'ms  (프레임 간격 ' + f1(r.iv) + 'ms)');
    L.push('물체   적 ' + r.foes + ' · 탄 ' + r.shots + (SK.on ? ' · 엔진 모형 ' + r.obj + ' · 엔진 조각 ' + r.spr : ''));
    L.push('크기   ' + cv.width + '×' + cv.height + '점 → 창 ' + Math.round(window.innerWidth * dpr) + '×' + Math.round(window.innerHeight * dpr) + ' (배율 ' + dpr + ')');
    L.push('방식   ' + r.mode + ' · 스테이지 ' + r.stage);
    L.push('그래픽 ' + gpu);
    if (cmp) L.push('', '자동 비교 중… ' + (cmp.i + 1) + '/' + PH.length + ' ' + PH[cmp.i][0] + ' (' + cmp.sec + '/5초) — 평소처럼 플레이해 주세요');
    if (cmpRes.length) { L.push('', '자동 비교 결과'); for (const q of cmpRes) L.push('  ' + q.name + ': ' + Math.round(q.fps) + ' fps · 가장 느린 프레임 ' + f1(q.max) + 'ms · 계산 ' + f1(q.cpu) + 'ms · 느린 프레임 ' + q.slow + '/' + q.n); }
    out.textContent = L.join('\n');
  }

  function report() {
    const cv = document.getElementById('game'), dpr = window.devicePixelRatio || 1, L = [];
    L.push('Ace Survivors 엔진판 속도 기록');
    L.push('브라우저: ' + navigator.userAgent);
    L.push('그래픽: ' + gpu + ' · 코어 ' + (navigator.hardwareConcurrency || '?'));
    L.push('화면: ' + cv.width + 'x' + cv.height + '점, 창 ' + Math.round(window.innerWidth * dpr) + 'x' + Math.round(window.innerHeight * dpr) + ', 배율 ' + dpr + ', 기준 ' + hz + 'Hz');
    L.push('엔진: ' + SK.state + (SK.error ? ' (' + SK.error + ')' : ''));
    if (cmpRes.length) { L.push('', '[자동 비교]'); for (const q of cmpRes) L.push(q.name + ': ' + Math.round(q.fps) + 'fps, 최악 ' + f1(q.max) + 'ms, 계산 ' + f1(q.cpu) + 'ms, 느린 프레임 ' + q.slow + '/' + q.n); }
    L.push('', '[1초마다] 초 | fps | 최악ms | 끊김 | 규칙 | 그리기준비(그중 엔진목록) | 엔진넘김 | 적 | 탄 | 모형 | 조각 | 방식 | 스테이지 | 판정');
    for (const r of hist.slice(-90)) L.push([r.t, Math.round(r.fps), f1(r.max), r.hitch, f1(r.up), f1(r.prep) + '(' + f1(r.bd) + ')', f1(r.sb), r.foes, r.shots, r.obj, r.spr, r.mode, r.stage + ' ' + r.state, r.verdict].join(' | '));
    return L.join('\n');
  }
  function copy() {
    const txt = report();
    const fallback = () => { box.style.display = 'block'; box.value = txt; box.focus(); box.select(); try { document.execCommand('copy'); } catch (e) { /* 직접 복사 */ } tip('아래 글을 모두 선택해 복사해 주세요 (이미 선택되어 있음)'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => tip('기록을 복사했습니다. 채팅에 붙여 넣어 주세요'), fallback); else fallback();
  }
  let tipEl = null;
  function tip(s) { tipEl.textContent = s; clearTimeout(tip.t); tip.t = setTimeout(() => { tipEl.textContent = ''; }, 6000); }

  function build() {
    el = document.createElement('div'); el.id = 'sk-perf';
    el.style.cssText = 'position:fixed;left:8px;top:50%;transform:translateY(-50%);z-index:80;width:min(560px,calc(100vw - 16px));padding:10px 12px;background:rgba(8,12,20,.88);color:#d8e8f6;border:1px solid #3a5a78;border-radius:6px;font:12px/1.55 ui-monospace,Menlo,Consolas,monospace;display:none';
    const head = document.createElement('div'); head.textContent = '속도 측정  ( ` 또는 F8 로 닫기 )'; head.style.cssText = 'color:#ffe27a;margin-bottom:4px';
    out = document.createElement('pre'); out.style.cssText = 'margin:0;white-space:pre-wrap;font:inherit'; out.textContent = '1초 동안 재는 중…';
    const bar = document.createElement('div'); bar.style.cssText = 'margin-top:8px;display:flex;flex-wrap:wrap;gap:6px';
    const btn = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'font:inherit;padding:3px 8px;background:#1c2c3e;color:#d8e8f6;border:1px solid #4a6c8c;border-radius:4px;cursor:pointer'; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); b.blur(); }); bar.appendChild(b); };
    btn('15초 자동 비교', cmpStart);
    btn('엔진 ↔ 예전 화면', () => { if (!cmp && SK.ready) setMode(!SK.use, false); });
    btn('덧그림 층 숨기기/보이기', () => { if (!cmp) setMode(SK.use, !hideOv); });
    btn('기록 복사', copy);
    tipEl = document.createElement('div'); tipEl.style.cssText = 'margin-top:6px;color:#9fe0a8;min-height:1.2em';
    box = document.createElement('textarea'); box.readOnly = true; box.style.cssText = 'display:none;width:100%;height:120px;margin-top:4px;background:#0c1420;color:#cfe3f5;border:1px solid #3a5a78;font:11px/1.4 ui-monospace,Menlo,monospace';
    el.append(head, out, bar, tipEl, box); document.body.appendChild(el);
    for (const ev of ['mousedown', 'mouseup', 'click', 'pointerdown']) el.addEventListener(ev, (e) => e.stopPropagation());
    if (navigator.gpu) navigator.gpu.requestAdapter().then((a) => {
      const i = a && a.info; gpu = !a ? 'WebGPU 어댑터 없음' : i ? [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' / ') || '이름을 알려 주지 않음' : '이름을 알려 주지 않음';
    }, () => { gpu = 'WebGPU 어댑터를 얻지 못함'; }); else gpu = 'WebGPU 없음';
  }
  P.toggle = function () {
    if (!el) build();
    P.on = !P.on; el.style.display = P.on ? 'block' : 'none';
    if (P.on) { t00 = performance.now(); hist = []; ivs = []; out.textContent = '1초 동안 재는 중…'; }
    else if (!cmp) setMode(SK.use, false);
  };
  P.report = report;
  P.hist = () => hist;
  P.compare = cmpStart;
  P.results = () => cmpRes;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F8' && e.code !== 'Backquote') return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target !== box) return;
    e.preventDefault(); P.toggle();
  });
})();
