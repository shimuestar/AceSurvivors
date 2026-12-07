// 임시 효과음: 소리 파일 없이 브라우저(Web Audio)에서 바로 합성합니다.
// 게임 코드는 G.sfx('이름', x, y) 만 부릅니다. 나중에 진짜 효과음으로 바꿀 때는 이 파일의 SOUNDS 만 갈아 끼우면 됩니다.
// x, y 를 주면 기체에서 멀수록 작게 들립니다. M 키로 소리 켜기/끄기 (저장됨).
(function () {
  'use strict';
  const G = window.G;
  const AC = window.AudioContext || window.webkitAudioContext;

  let ac = null, master = null, noiseBuf = null;
  let on = true;
  try { on = localStorage.getItem('ace.sound') !== '0'; } catch (e) { /* 저장 안 되는 환경 */ }
  G.soundOn = () => on;
  const VOL = 0.55;   // 전체 음량

  function init() {
    if (ac || !AC) return;
    try {
      ac = new AC();
      const comp = ac.createDynamicsCompressor();   // 여러 소리가 겹쳐도 찢어지지 않게
      comp.threshold.value = -16; comp.ratio.value = 6;
      master = ac.createGain(); master.gain.value = on ? VOL : 0;
      master.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ac = null; }
  }
  // 브라우저는 사용자가 뭔가 누르기 전까지 소리를 막으므로, 첫 입력에서 켭니다
  function wake() { init(); if (ac && ac.state === 'suspended') ac.resume(); }
  ['keydown', 'mousedown', 'pointerdown', 'touchstart'].forEach((ev) => window.addEventListener(ev, wake, true));

  // ---------------------------------------------------------------- 소리 재료
  // 음: 파형, 시작·끝 주파수, 길이, 크기, 시작 지연
  function tone(type, f0, f1, dur, vol, delay) {
    const t = ac.currentTime + (delay || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }
  // 잡음: 필터 종류, 필터 시작·끝 주파수, 길이, 크기, 시작 지연
  function noise(ftype, f0, f1, dur, vol, delay, q) {
    const t = ac.currentTime + (delay || 0);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true;
    f.type = ftype; f.Q.value = q || 0.8;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  let out = null;   // 지금 만드는 소리가 나갈 곳 (거리에 따른 음량이 걸린 노드)

  // ---------------------------------------------------------------- 소리 목록
  // gap: 같은 소리를 이 시간(초) 안에 또 부르면 무시 (연사·연쇄 폭발이 귀를 찌르지 않게)
  const SOUNDS = {
    // 플레이어 무기
    gun: { gap: 0.05, play() { tone('square', 1500, 600, 0.045, 0.05); noise('highpass', 4000, 2500, 0.035, 0.05); } },
    turret: { gap: 0.08, play() { tone('square', 1100, 500, 0.04, 0.035); } },
    missile: { gap: 0.04, play() { noise('bandpass', 500, 2600, 0.38, 0.3, 0, 1.2); tone('sawtooth', 200, 520, 0.28, 0.05); } },
    pod: { gap: 0.06, play() { noise('bandpass', 800, 3000, 0.22, 0.14, 0, 1.2); } },
    counter: { gap: 0.2, play() { tone('triangle', 660, 660, 0.09, 0.14); tone('triangle', 990, 990, 0.12, 0.14, 0.07); noise('bandpass', 500, 3000, 0.45, 0.3, 0, 1); } },
    empty: { gap: 0.3, play() { tone('square', 240, 200, 0.05, 0.08); tone('square', 180, 150, 0.05, 0.08, 0.07); } },
    bombDrop: { gap: 0.1, play() { tone('sine', 1100, 380, 0.5, 0.06); } },
    explode: { gap: 0.04, play() { noise('lowpass', 1400, 120, 0.55, 0.55); tone('sine', 95, 38, 0.45, 0.5); } },
    laser: { gap: 0.1, play() { tone('sawtooth', 1800, 900, 0.12, 0.05); tone('sine', 2400, 2200, 0.12, 0.04); } },
    // 맞힘·격파
    mslHit: { gap: 0.04, play() { noise('lowpass', 2600, 300, 0.25, 0.3); } },
    boomAir: { gap: 0.03, play() { noise('lowpass', 3000, 250, 0.24, 0.35); tone('triangle', 320, 70, 0.16, 0.16); } },
    boomGround: { gap: 0.04, play() { noise('lowpass', 1600, 120, 0.4, 0.45); tone('sine', 120, 45, 0.3, 0.35); } },
    boomBig: { gap: 0.1, play() { noise('lowpass', 1000, 60, 1.2, 0.8); tone('sine', 70, 28, 1.0, 0.7); noise('lowpass', 600, 80, 0.9, 0.4, 0.12); } },
    pop: { gap: 0.05, play() { noise('lowpass', 1800, 300, 0.15, 0.15); } },
    shootDown: { gap: 0.05, play() { noise('lowpass', 3500, 300, 0.22, 0.35); tone('triangle', 1400, 1800, 0.1, 0.1, 0.03); } },
    emp: { gap: 0.3, play() { noise('lowpass', 2500, 80, 0.9, 0.7); tone('sawtooth', 1800, 60, 0.7, 0.18); tone('sine', 90, 30, 0.8, 0.6); } },
    beamCharge: { gap: 0.2, play() { tone('sine', 180, 900, 0.9, 0.07); tone('triangle', 360, 1800, 0.9, 0.03); } },
    beamFire: { gap: 0.1, play() { tone('sawtooth', 900, 200, 0.35, 0.2); noise('bandpass', 3000, 600, 0.35, 0.3, 0, 1.5); } },
    beamFull: { gap: 0.1, play() { tone('sawtooth', 1200, 120, 0.55, 0.25); tone('square', 600, 80, 0.5, 0.12); noise('bandpass', 4000, 500, 0.5, 0.45, 0, 1.2); } },
    flare: { gap: 0.15, play() { noise('highpass', 2500, 800, 0.5, 0.25); [0, 0.06, 0.12].forEach((d) => tone('square', 700, 500, 0.04, 0.06, d)); } },
    ready: { gap: 0.3, play() { tone('triangle', 1320, 1320, 0.08, 0.1); tone('triangle', 1760, 1760, 0.12, 0.1, 0.07); } },
    // 기체
    roll: { gap: 0.1, play() { noise('bandpass', 300, 2200, 0.32, 0.22, 0, 1.6); } },
    perfect: { gap: 0.2, play() { tone('sine', 110, 40, 0.8, 0.35); [880, 1320, 1760, 2640].forEach((f, i) => tone('triangle', f, f, 0.35, 0.09, i * 0.05)); } },
    hurt: { gap: 0.08, play() { tone('square', 180, 55, 0.22, 0.22); noise('lowpass', 1200, 200, 0.18, 0.3); } },
    shield: { gap: 0.08, play() { tone('sawtooth', 1300, 380, 0.14, 0.12); noise('highpass', 3000, 1500, 0.1, 0.08); } },
    death: { gap: 0.5, play() { noise('lowpass', 1200, 50, 1.6, 0.9); tone('sawtooth', 300, 30, 1.2, 0.25); tone('sine', 60, 25, 1.4, 0.7); } },
    overheat: { gap: 0.4, play() { tone('square', 330, 330, 0.08, 0.1); tone('square', 330, 330, 0.08, 0.1, 0.12); } },
    pick: { gap: 0.035, play() { tone('sine', 1300 + Math.random() * 300, 1900, 0.05, 0.04); } },
    // 적
    eshot: { gap: 0.07, play() { tone('sine', 520, 300, 0.07, 0.035); } },
    elaunch: { gap: 0.15, play() { tone('sawtooth', 260, 900, 0.3, 0.08); noise('bandpass', 400, 1500, 0.3, 0.12, 0, 1.2); } },
    lockWarn: { gap: 0.3, play() { tone('square', 1250, 1250, 0.06, 0.05); } },
    boss: { gap: 1, play() { tone('sawtooth', 50, 70, 1.6, 0.22); tone('sawtooth', 53, 75, 1.6, 0.18); noise('lowpass', 300, 100, 1.4, 0.3); } },
    // 진행·메뉴
    levelup: { gap: 0.3, play() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.16, 0.16, i * 0.07)); } },
    clear: { gap: 1, play() { [392, 523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.3, 0.18, i * 0.11)); } },
    ui: { gap: 0.05, play() { tone('triangle', 900, 1100, 0.05, 0.08); } }
  };

  const last = {};
  G.sfx = function (name, x, y) {
    if (!on || !ac || ac.state !== 'running') return;
    const s = SOUNDS[name];
    if (!s) return;
    const now = ac.currentTime;
    if (s.gap && now - (last[name] || -9) < s.gap) return;
    // 멀리서 난 소리는 작게, 너무 멀면 생략
    let vol = 1;
    const p = G.player;
    if (x !== undefined && p) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d > 1400) return;
      vol = Math.max(0.12, 1 - d / 1100);
    }
    last[name] = now;
    out = ac.createGain(); out.gain.value = vol; out.connect(master);
    try { s.play(); } catch (e) { /* 무시 */ }
  };

  G.toggleSound = function () {
    wake();
    on = !on;
    try { localStorage.setItem('ace.sound', on ? '1' : '0'); } catch (e) { /* 저장 안 되는 환경 */ }
    if (master) master.gain.setTargetAtTime(on ? VOL : 0, ac.currentTime, 0.02);
    if (on) G.sfx('ui');
    if (G.player && G.say) G.say(on ? '소리 켬' : '소리 끔', 1.2);
  };

  // 적 유도 미사일이 쫓아오는 동안 경고음
  setInterval(() => {
    if (G.state === 'playing' && G.emissiles && G.emissiles.some((m) => !m.dead && m.homing)) G.sfx('lockWarn');
  }, 450);
})();
