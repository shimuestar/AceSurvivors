// 스프라이트 스택 그림 도구.
// Susuki 엔진의 오브젝트는 '단면 시트'입니다: 바닥 단면부터 위로 한 장씩, 가로로 나란히 놓인 PNG 한 줄.
// 여기서는 작은 복셀(입체 점) 덩어리를 코드로 빚고, 그것을 단면 시트와 objects.json 항목으로 내보냅니다.
// 좌표: x 오른쪽, y 아래(오브젝트의 앞쪽 = +y), z 위. 회전 중심은 단면의 가운데 (floor(w/2), floor(h/2)).
import zlib from 'node:zlib';

// ---------------------------------------------------------------- 색
export const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const pal = (...list) => list.map((c) => (typeof c === 'string' ? hex(c) : c));
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round);
export const mul = (c, f) => c.map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
export function hash3(a, b, c) {   // 0..1, 항상 같은 값
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// 팔레트에서 높이(u: 0 아래 .. 1 위)에 따라 색을 고르는 칠. 경계는 점묘로 살짝 섞임
export const ramp = (p, lo = 0, hi = 1, dith = 0.5) => (x, y, z, u) => {
  const t = lo + (hi - lo) * Math.max(0, Math.min(1, u)), f = t * (p.length - 1) + (hash3(x, y, z) - 0.5) * dith;
  return p[Math.max(0, Math.min(p.length - 1, Math.round(f)))];
};
const colOf = (c, x, y, z, u) => (typeof c === 'function' ? c(x, y, z, u) : c);

// ---------------------------------------------------------------- 복셀 덩어리
export class Vox {
  constructor(w, h, d) { this.w = w; this.h = h; this.d = d; this.v = new Array(w * h * d).fill(null); }
  ix(x, y, z) { return (z * this.h + y) * this.w + x; }
  in(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d; }
  get(x, y, z) { return this.in(x, y, z) ? this.v[this.ix(x, y, z)] : null; }
  put(x, y, z, c) { if (this.in(x, y, z) && c) this.v[this.ix(x, y, z)] = c; return this; }
  del(x, y, z) { if (this.in(x, y, z)) this.v[this.ix(x, y, z)] = null; return this; }
  each(fn) { for (let z = 0; z < this.d; z++) for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) fn(x, y, z, this.v[this.ix(x, y, z)]); return this; }
  // 타원체. 중심과 반지름은 소수여도 됨
  ell(cx, cy, cz, rx, ry, rz, c, erase) {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / Math.max(rz, 0.01);
      if (dx * dx + dy * dy + dz * dz > 1) continue;
      if (erase) this.del(x, y, z); else this.put(x, y, z, colOf(c, x, y, z, (z - (cz - rz)) / Math.max(2 * rz, 1)));
    }
    return this;
  }
  // 상자 (끝점 포함)
  box(x0, y0, z0, x1, y1, z1, c, erase) {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (erase) this.del(x, y, z); else this.put(x, y, z, colOf(c, x, y, z, z1 > z0 ? (z - z0) / (z1 - z0) : 1));
    }
    return this;
  }
  // 세로 원기둥. r 은 숫자이거나 u(0 아래..1 위) → 반지름 함수 (원뿔·항아리 모양)
  cyl(cx, cy, z0, z1, r, c, ry) {
    for (let z = z0; z <= z1; z++) {
      const u = z1 > z0 ? (z - z0) / (z1 - z0) : 1, rr = typeof r === 'function' ? r(u) : r, rq = ry ? (typeof ry === 'function' ? ry(u) : ry) : rr;
      if (rr <= 0) continue;
      for (let y = Math.floor(cy - rq); y <= Math.ceil(cy + rq); y++) for (let x = Math.floor(cx - rr); x <= Math.ceil(cx + rr); x++) {
        const dx = (x - cx) / rr, dy = (y - cy) / rq;
        if (dx * dx + dy * dy <= 1) this.put(x, y, z, colOf(c, x, y, z, u));
      }
    }
    return this;
  }
  // 두 점을 잇는 굵은 선 (캡슐). r 은 숫자이거나 t(0..1) → 반지름
  tube(ax, ay, az, bx, by, bz, r, c) {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, rr = typeof r === 'function' ? r(t) : r;
      this.ell(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, rr, rr, rr, typeof c === 'function' ? (x, y, z) => c(x, y, z, t) : c);
    }
    return this;
  }
  // 다각형 기둥: 위에서 본 다각형 pts([[x,y],...])를 z0..z1 까지 세움 (날개·판)
  poly(pts, z0, z1, c) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) for (let z = z0; z <= z1; z++) this.put(x, y, z, colOf(c, x, y, z, z1 > z0 ? (z - z0) / (z1 - z0) : 1));
    }
    return this;
  }
  // 왼쪽 절반을 오른쪽에 거울처럼 복사 (좌우 대칭 기체)
  mirror() {
    const m = Math.floor(this.w / 2);
    for (let z = 0; z < this.d; z++) for (let y = 0; y < this.h; y++) for (let x = 0; x < m; x++) {
      const c = this.v[this.ix(x, y, z)], x2 = 2 * m - x;
      if (x2 < this.w) this.v[this.ix(x2, y, z)] = c;
    }
    return this;
  }
  // 칠을 바꿈: fn(색, x, y, z) → 새 색 (null 이면 그대로)
  paint(fn) { this.each((x, y, z, c) => { if (c) { const n = fn(c, x, y, z); if (n) this.v[this.ix(x, y, z)] = n; } }); return this; }
  // 위에서 보이는 겉면에만 칠 (위가 비어 있는 점)
  top(fn) { this.each((x, y, z, c) => { if (c && !this.get(x, y, z + 1)) { const n = fn(c, x, y, z); if (n) this.v[this.ix(x, y, z)] = n; } }); return this; }
  clone() { const o = new Vox(this.w, this.h, this.d); o.v = this.v.slice(); return o; }
  // 앞뒤 축(y)을 중심으로 굴림(롤). 결과는 가로·높이가 size 인 덩어리이고, 원래 덩어리의 (가로 가운데, 높이 cz)가 한가운데로 옴.
  // 얇은 날개에 구멍이 나지 않게, 되돌려 찾을 때 위아래로 조금 더 살핌
  roll(phi, size, cz) {
    const o = new Vox(size, this.h, size), c = (size - 1) / 2, sx = (this.w - 1) / 2, co = Math.cos(phi), si = Math.sin(phi);
    for (let z = 0; z < size; z++) for (let y = 0; y < this.h; y++) for (let x = 0; x < size; x++) {
      const dx = x - c, dz = z - c, ux = dx * co + dz * si, uz = -dx * si + dz * co;
      for (const k of [0, 0.4, -0.4]) { const s = this.get(Math.round(sx + ux), y, Math.round(cz + uz + k)); if (s) { o.put(x, y, z, s); break; } }
    }
    return o;
  }
  // 겉면의 일부 점을 다른 색으로 (상처·얼룩): pick(x, y, z) 가 색을 주면 칠함. 겉면 = 여섯 이웃 중 빈 곳이 있는 점
  skin(pick) {
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    this.each((x, y, z, c) => { if (!c) return; if (!n.some(([a, b, d]) => !this.get(x + a, y + b, z + d))) return; const q = pick(x, y, z, c); if (q) this.v[this.ix(x, y, z)] = q; });
    return this;
  }
  // 다른 덩어리를 겹쳐 넣음
  add(o, dx = 0, dy = 0, dz = 0) { o.each((x, y, z, c) => { if (c) this.put(x + dx, y + dy, z + dz, c); }); return this; }
  recolor(map) { const key = (c) => c[0] + ',' + c[1] + ',' + c[2]; return this.paint((c) => map[key(c)] || null); }
  // 단면 시트: 가로 w*d, 세로 h. 바닥 단면이 왼쪽
  sheet() {
    const W = this.w * this.d, px = new Uint8Array(W * this.h * 4);
    this.each((x, y, z, c) => { if (!c) return; const o = (y * W + z * this.w + x) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255; });
    return { data: px, width: W, height: this.h };
  }
  // 가장 넓은 단면 번호 (그림자용)
  widest() { let best = 0, bn = -1; for (let z = 0; z < this.d; z++) { let n = 0; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.v[this.ix(x, y, z)]) n++; if (n > bn) { bn = n; best = z; } } return best; }
}

// ---------------------------------------------------------------- 납작 그림 (이펙트·탄)
export class Img {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Float32Array(w * h * 4); }
  // 덮어 그림 (알파 섞기)
  dot(x, y, c, a = 1) {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return this;
    const o = (y * this.w + x) * 4, d = this.d, na = a + d[o + 3] * (1 - a);
    for (let k = 0; k < 3; k++) d[o + k] = (c[k] * a + d[o + k] * d[o + 3] * (1 - a)) / Math.max(na, 1e-6);
    d[o + 3] = na; return this;
  }
  disc(cx, cy, r, c, a = 1, ry) { const rq = ry || r; for (let y = Math.floor(cy - rq); y <= Math.ceil(cy + rq); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) { const dx = (x + 0.5 - cx) / r, dy = (y + 0.5 - cy) / rq; if (dx * dx + dy * dy <= 1) this.dot(x, y, typeof c === 'function' ? c(Math.sqrt(dx * dx + dy * dy), x, y) : c, typeof a === 'function' ? a(Math.sqrt(dx * dx + dy * dy), x, y) : a); } return this; }
  ring(cx, cy, r0, r1, c, a = 1, sq = 1) { for (let y = Math.floor(cy - r1); y <= Math.ceil(cy + r1); y++) for (let x = Math.floor(cx - r1); x <= Math.ceil(cx + r1); x++) { const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) / sq); if (d >= r0 && d <= r1) this.dot(x, y, c, typeof a === 'function' ? a((d - r0) / Math.max(r1 - r0, 1e-3), x, y) : a); } return this; }
  rect(x0, y0, x1, y1, c, a = 1) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.dot(x, y, c, a); return this; }
  line(ax, ay, bx, by, c, a = 1) { const n = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))) || 1; for (let i = 0; i <= n; i++) this.dot(Math.round(ax + (bx - ax) * i / n), Math.round(ay + (by - ay) * i / n), c, a); return this; }
}
// 프레임 격자를 시트 한 장으로: cells[row][col] = Img
export function grid(cells, fw, fh) {
  const rows = cells.length, cols = Math.max(...cells.map((r) => r.length)), W = cols * fw, H = rows * fh, px = new Uint8Array(W * H * 4);
  cells.forEach((row, j) => row.forEach((im, i) => { for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const s = (y * fw + x) * 4, o = ((j * fh + y) * W + i * fw + x) * 4; for (let k = 0; k < 3; k++) px[o + k] = Math.round(im.d[s + k]); px[o + 3] = Math.round(im.d[s + 3] * 255); } }));
  return { data: px, width: W, height: H };
}

// ---------------------------------------------------------------- PNG 쓰기 (8비트 RGBA)
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = crcT[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}
export function png({ data, width, height }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------- 내보내기
const RATE = 120;
const sample = (fn, loop, pick) => { const v = []; for (let i = 0; i <= Math.round(loop * RATE); i++) v.push(+pick(fn(i / RATE)).toFixed(4)); return v; };
const list = (v) => (Array.isArray(v) ? v : [v]);

export class Book {
  constructor() { this.objects = []; this.files = {}; this.sheets = []; }
  // 스택 오브젝트 하나.
  //   id, body: Vox 또는 [Vox...] (애니메이션 프레임), fps
  //   parts: [{ body, at: [x, y] (몸 단면 좌표에서 부품 중심이 놓일 곳), z (바닥 단면), turn/move/lift: t → 값, fps }]
  //   loop (초: 부품 움직임·bob 이 한 바퀴 도는 시간), bob: t → px
  //   glow: 빛나는 색들, blink: [{ c, off, period, on, phase }]
  //   paints: [색 바꾸기 함수(Vox) → Vox] (없으면 원래 색 하나)
  //   shadow (그림자로 쓸 단면; 없으면 가장 넓은 단면), light (1..3: 클수록 굵게 음영), sway, solid
  obj(o) {
    const frames = list(o.body), b0 = frames[0], loop = o.loop || 0;
    const e = { id: o.id, name: o.name || o.id, w: b0.w, h: b0.h, count: b0.d, view: Math.max(b0.w, b0.h) * 2 + b0.d * 2 + 16, pos: [0, 0], shadowSlice: o.shadow ?? b0.widest(),
      lightScale: o.light || 1, loop, fps: o.fps || 8, rate: RATE, bob: o.bob ? sample(o.bob, loop, (v) => v) : null, parts: [], paints: [] };
    e.pos = [e.view / 2, e.view / 2 + b0.d / 2];
    if (o.sway !== undefined) e.sway = o.sway;
    if (o.solid !== undefined) e.solid = o.solid;
    if ((o.parts || o.bob) && !loop) throw new Error(o.id + ': 움직이는 부품이나 bob 에는 loop 가 필요합니다');
    (o.parts || []).forEach((p) => {
      const pb = list(p.body)[0];
      e.parts.push({ w: pb.w, h: pb.h, count: pb.d, at: p.at, z: p.z || 0, fps: p.fps || 8,
        turn: p.turn ? sample(p.turn, loop, (v) => v) : null, moveX: p.move ? sample(p.move, loop, (v) => v[0]) : null, moveY: p.move ? sample(p.move, loop, (v) => v[1]) : null,
        lift: p.lift ? sample(p.lift, loop, (v) => Math.round(v)) : null });
    });
    const save = (vox, name) => { this.files['sheets/' + name] = png(vox.sheet()); return 'sheets/' + name; };
    (o.paints || [(v) => v]).forEach((recolor, pi) => {
      const P = { name: 'p' + pi, emissive: (o.glow || []).map((c) => (typeof c === 'string' ? hex(c) : c)), blink: (o.blink || []).map((b) => ({ c: b.c, off: b.off, period: b.period, on: b.on ?? 0.5, phase: b.phase || 0 })), frames: [], parts: [] };
      frames.forEach((f, n) => P.frames.push(save(recolor(f.clone()), `${o.id}-${pi}-f${n}.png`)));
      (o.parts || []).forEach((p, n) => P.parts.push(list(p.body).map((f, m) => save(recolor(f.clone()), `${o.id}-${pi}-p${n}-f${m}.png`))));
      e.paints.push(P);
    });
    this.objects.push(e);
    return e;
  }
  // 납작 스프라이트 시트. cells[row][col] = Img, anims: { 이름: { row, dirs, frames, fps, loop } }
  flat(o) {
    this.files['sprites/' + o.id + '.png'] = png(grid(o.cells, o.fw, o.fh));
    this.sheets.push({ id: o.id, file: 'sprites/' + o.id + '.png', frameW: o.fw, frameH: o.fh, pivot: o.pivot || [o.fw / 2, o.fh / 2], height: o.height || 0, additive: !!o.additive, glow: !!o.glow, shadow: o.shadow || 0, anims: o.anims });
  }
  // 이미 만들어 둔 PNG 를 시트로 그대로 넣음
  sheetFile(id, data, o) { this.files['sprites/' + id + '.png'] = data; this.sheets.push({ id, file: 'sprites/' + id + '.png', additive: false, glow: false, shadow: 0, height: 0, ...o }); }
  // 엔진이 읽는 에셋 묶음 (src/files.rs 의 pack 형식): 파일 수, 그리고 파일마다 이름 길이·이름·내용 길이·내용
  // 엔진은 그림을 적힌 차례대로 4096 너비에 나란히 놓음: 키 큰 것부터, 남은 너비에 들어가는 것을 골라 줄을 채워 전체 높이를 줄임 (그래픽 카드가 받는 한계 8192)
  arrange() {
    const size = new Map(this.sheets.map((s) => { const b = this.files[s.file]; return [s, [b.readUInt32BE(16), b.readUInt32BE(20)]]; })), left = [...this.sheets].sort((a, b) => size.get(b)[1] - size.get(a)[1]), out = []; let H = 0;
    while (left.length) { let x = 0, h = 0; for (let i = 0; i < left.length;) { const [w, k] = size.get(left[i]); if (x + w <= 4096) { x += w; h = Math.max(h, k); out.push(left.splice(i, 1)[0]); } else i++; } H += h; }
    this.sheets = out; this.atlasH = H; if (H > 8000) throw new Error(`그림판이 너무 큼: ${H}`);
  }
  pack() {
    this.arrange();
    const files = { ...this.files };
    files['objects.json'] = Buffer.from(JSON.stringify({ refs: [], background: [20, 30, 44], objects: this.objects }));
    files['sprites/sprites.json'] = Buffer.from(JSON.stringify({ sheets: this.sheets }));
    const names = Object.keys(files).sort(), parts = [], u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n, 0); return b; };
    parts.push(u32(names.length));
    for (const n of names) { const name = Buffer.from('assets/' + n); parts.push(u32(name.length), name, u32(files[n].length), files[n]); }
    return { pack: Buffer.concat(parts), files };
  }
}
