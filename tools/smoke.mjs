// 스모크 테스트: 헤드리스 크롬으로 실행해 오류를 잡고, 간단한 봇으로 한 판을 빨리감기합니다.
// 사용: node tools/smoke.mjs [--god] [--stage 1~7] [--shots 폴더] [--build 0|1|2|3]
//   --build N: 스테이지 N개를 깨고 격납고에서 강화한 것으로 치는 프로필로 출격 (0 = 새 프로필 그대로)
// playwright 가 필요합니다 (전역 설치면 PLAYWRIGHT_PATH 로 경로 지정).
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/npm-tools/node_modules/playwright')); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const god = args.includes('--god');
const shotDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const stage = args.includes('--stage') ? Number(args[args.indexOf('--stage') + 1]) - 1 : 0;
const build = args.includes('--build') ? Number(args[args.indexOf('--build') + 1]) : 0;
// 스테이지를 깰 때마다 번 보석·포인트로 올렸을 법한 강화 (대략치)
const BUILDS = [null,
  { v: 1, level: 5, xp: 0, gems: 0, pts: 0, frame: 1, core: { shield: 2, engine: 0, power: 2, cpu: 0 }, open: { gunDmg: true, gunRate: true, turret: true, hull: true, shieldRegen: true, rollCd: true, magnet: true }, lv: { gunDmg: 3, gunRate: 3, turret: 2, hull: 2 } },
  { v: 1, level: 9, xp: 0, gems: 0, pts: 0, frame: 2, core: { shield: 4, engine: 2, power: 5, cpu: 3 }, open: { gunDmg: true, gunRate: true, turret: true, hull: true, shieldRegen: true, rollCd: true, magnet: true, pod: true, bombRadius: true, barrels: true, laser: true }, lv: { gunDmg: 5, gunRate: 4, turret: 3, hull: 3, shieldRegen: 2, pod: 2, bombRadius: 2, barrels: 1, laser: 2 } },
  { v: 1, level: 12, xp: 0, gems: 0, pts: 0, frame: 3, core: { shield: 6, engine: 4, power: 8, cpu: 6 }, open: { gunDmg: true, gunRate: true, turret: true, hull: true, shieldRegen: true, rollCd: true, magnet: true, pod: true, bombRadius: true, barrels: true, laser: true, mslMax: true, beamDmg: true, drone: true, cluster: true }, lv: { gunDmg: 5, gunRate: 5, turret: 4, hull: 4, shieldRegen: 3, pod: 3, bombRadius: 3, barrels: 2, laser: 3, mslMax: 2, beamDmg: 2, drone: 2, cluster: 2 } }];
const page_ = args.includes('--page') ? args[args.indexOf('--page') + 1] : 'index.html';
if (shotDir) mkdirSync(shotDir, { recursive: true });

const chrome = process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ headless: true, executablePath: chrome, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.addInitScript(([i, b]) => { try { localStorage.setItem('ace.stage', String(i)); if (b) localStorage.setItem('ace.profile', JSON.stringify(b)); } catch (e) { /* 무시 */ } }, [stage, BUILDS[build] || null]);
await page.goto(pathToFileURL(path.join(root, page_)).href);
await page.waitForTimeout(400);
const shot = async (name) => { if (shotDir) await page.screenshot({ path: path.join(shotDir, name + '.png') }); };
await shot('01-title');

await page.keyboard.press('Enter');   // 시작 화면 → 격납고
await page.waitForTimeout(100);
await page.keyboard.press('Enter');   // 격납고 → 스킬 장착 화면
await page.waitForTimeout(100);
await page.keyboard.press('Enter');   // 출격
await page.evaluate((i) => { const G = window.G; if (G.stageIx !== i) { G.setStage(i); G.start(); } }, stage);   // 시작 화면이 스테이지를 1로 되돌리므로, 고른 스테이지로 다시 출격
await page.keyboard.down('KeyW');
await page.mouse.move(1100, 200);
await page.waitForTimeout(1500);
await page.keyboard.up('KeyW');
await shot('02-start');

// 봇: 가장 가까운 둥지(없으면 보스)로 날아가 폭격하고, 탄이 가까우면 롤 (저스트 회피 반격은 자동으로 나감).
const result = await page.evaluate(async ({ god }) => {
  const G = window.G, U = window.U, I = G.input, log = [];
  let lastHives = G.hivesLeft, bossSeen = false, snaps = [];
  const dt = 1 / 60;
  for (let f = 0; f < 60 * 60 * 25; f++) {
    if (G.state === 'levelup') { G.choose((Math.random() * 3) | 0); continue; }
    if (G.state !== 'playing') break;
    const p = G.player;
    if (god) { p.hp = p.maxHp; }
    let tgt = null, bd = Infinity;
    for (const e of G.enemies) {
      if (e.type !== 'hive' && e.type !== 'boss') continue;
      const d = U.dist(e.x, e.y, p.x, p.y);
      if (d < bd) { bd = d; tgt = e; }
    }
    I.aim = tgt ? { x: tgt.x, y: tgt.y } : null;   // 마우스 커서 대신 목표를 겨눔
    if (tgt) { const d = Math.hypot(tgt.x - p.x, tgt.y - p.y) || 1; I.move = { x: (tgt.x - p.x) / d, y: (tgt.y - p.y) / d }; } else I.move = null;
    I.gun = true; I.bomb = true;
    if (f % 45 === 0) G.fireMissile();
    for (const b of G.ebullets) if (U.dist(b.x, b.y, p.x, p.y) < 26) { G.roll(); break; }
    for (const m of G.emissiles) if (m.homing && U.dist(m.x, m.y, p.x, p.y) < 40) { G.roll(); break; }
    G.step(1, dt);
    if (G.hivesLeft !== lastHives) { lastHives = G.hivesLeft; log.push('hive down @' + G.t.toFixed(0) + 's lv' + p.level + ' hp' + p.hp.toFixed(0)); }
    if (G.boss && !bossSeen) { bossSeen = true; log.push('boss @' + G.t.toFixed(0) + 's lv' + p.level); }
    if (f % (60 * 60) === 0) snaps.push({ t: Math.round(G.t), lv: p.level, hp: Math.round(p.hp), enemies: G.enemies.length, ebullets: G.ebullets.length, gems: G.gems.length });
  }
  const p = G.player;
  return {
    state: G.state, t: Math.round(G.t), level: p.level, gems: Math.floor(p.gems || 0) + (p.gemsRun || 0), kills: p.kills, perfects: p.perfects,
    hives: (G.hivesTotal - G.hivesLeft) + '/' + G.hivesTotal, cards: p.cards, log, snaps
  };
}, { god });

await page.waitForTimeout(300);
await shot('03-end');
console.log(JSON.stringify(result, null, 1));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
