// 스모크 테스트: 헤드리스 크롬으로 실행해 오류를 잡고, 간단한 봇으로 한 판을 빨리감기합니다.
// 사용: node tools/smoke.mjs [--god] [--stage 1|2|3] [--shots 폴더]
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
const page_ = args.includes('--page') ? args[args.indexOf('--page') + 1] : 'index.html';
if (shotDir) mkdirSync(shotDir, { recursive: true });

const chrome = process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ headless: true, executablePath: chrome, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.addInitScript((i) => { try { localStorage.setItem('ace.stage', String(i)); } catch (e) { /* 무시 */ } }, stage);
await page.goto(pathToFileURL(path.join(root, page_)).href);
await page.waitForTimeout(400);
const shot = async (name) => { if (shotDir) await page.screenshot({ path: path.join(shotDir, name + '.png') }); };
await shot('01-title');

await page.keyboard.press('Enter');   // 시작 화면 → 스킬 장착 화면
await page.waitForTimeout(100);
await page.keyboard.press('Enter');   // 출격
await page.keyboard.down('KeyW');
await page.mouse.move(1100, 200);
await page.waitForTimeout(1500);
await page.keyboard.up('KeyW');
await shot('02-start');

// 봇: 가장 가까운 둥지(없으면 보스)로 날아가 폭격하고, 탄이 가까우면 롤, 반격 기회엔 미사일.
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
    if (f % 45 === 0 || p.counterT > 0) G.fireMissile();
    for (const b of G.ebullets) if (U.dist(b.x, b.y, p.x, p.y) < 26) { G.roll(); break; }
    for (const m of G.emissiles) if (m.homing && U.dist(m.x, m.y, p.x, p.y) < 40) { G.roll(); break; }
    G.step(1, dt);
    if (G.hivesLeft !== lastHives) { lastHives = G.hivesLeft; log.push('hive down @' + G.t.toFixed(0) + 's lv' + p.level + ' hp' + p.hp.toFixed(0)); }
    if (G.boss && !bossSeen) { bossSeen = true; log.push('boss @' + G.t.toFixed(0) + 's lv' + p.level); }
    if (f % (60 * 60) === 0) snaps.push({ t: Math.round(G.t), lv: p.level, hp: Math.round(p.hp), enemies: G.enemies.length, ebullets: G.ebullets.length, gems: G.gems.length });
  }
  const p = G.player;
  return {
    state: G.state, t: Math.round(G.t), level: p.level, kills: p.kills, perfects: p.perfects,
    hives: (G.hivesTotal - G.hivesLeft) + '/' + G.hivesTotal, cards: p.cards, log, snaps
  };
}, { god });

await page.waitForTimeout(300);
await shot('03-end');
console.log(JSON.stringify(result, null, 1));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
