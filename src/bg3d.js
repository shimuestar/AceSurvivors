// 3D 배경: 바다·섬·외계 군락·구름을 WebGL 로 그림. 기체 높이(고도) 아래에 땅이 있어 원근으로 느리게 흐름.
// 지상 객체(포대·둥지)와 공중 객체의 그림자는 2D 픽셀 스프라이트를 땅 위에 눕혀 그림.
// 좌표: X = 월드 x, Z = 월드 y, Y = 높이(월드 픽셀). 땅 = 0, 기체 = A
(function () {
  'use strict';
  const B3 = window.B3 = { ok: false };
  const FOV = 44 * Math.PI / 180;
  const LDIR = (() => { const v = [0.12, -1, 0.15], l = Math.hypot(...v); return v.map((a) => a / l); })();   // 해: 거의 머리 위, 약간 왼쪽 위
  B3.SHADOW_DX = LDIR[0] / -LDIR[1]; B3.SHADOW_DY = LDIR[2] / -LDIR[1];   // 높이 1 당 그림자가 비켜나는 거리
  let gl, cv, PG, PC, PD, PS, groundVAO, quadVAO, CLOUDS = [], shTex, shFB, hTex, SHS = 2048, worldSize = 1;

  const M4 = {
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = (2 * f * n) / (n - f); return o; },
    ortho(l, r, b, t, n, f) { const o = new Float32Array(16); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n); o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1; return o; },
    look(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
    },
    model(x, y, z, a, s) { const c = Math.cos(a), n = Math.sin(a); return new Float32Array([c * s, 0, n * s, 0, 0, s, 0, 0, -n * s, 0, c * s, 0, x, y, z, 1]); }
  };

  // ---------------------------------------------------------------- 셰이더
  const VS_G = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform vec3 uO; out vec3 vW;
void main(){ vW=aPos+uO; gl_Position=uVP*vec4(vW,1.); }`;
  // 땅: 화면 한 점 = 땅 한 칸이 되게 칸 단위로 칠함. 높이는 게임 지형(W.height)을 담은 텍스처에서 읽음
  const FS_G = `#version 300 es
precision highp float; precision highp int;
in vec3 vW; uniform float uT, uSat, uDim, uUseSh, uTPU, uS; uniform sampler2D uSh, uH; uniform mat4 uLVP; uniform vec4 uCr[16]; uniform int uNCr; out vec4 o;
uint hs(uint x){x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;x^=x>>16u;return x;}
float hf(ivec2 p,uint s){return float(hs((uint(p.x)*73856093u)^(uint(p.y)*19349663u)^s))*(1./4294967295.);}
float vn(vec2 p,float sc,uint s){vec2 q=p/sc;vec2 i=floor(q),f=q-i;f=f*f*(3.-2.*f);ivec2 k=ivec2(i);
  float a=hf(k,s),b=hf(k+ivec2(1,0),s),c=hf(k+ivec2(0,1),s),d=hf(k+ivec2(1,1),s);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
const float SEA=.535, ST=.026;
float H(vec2 w){ if(w.x<0.||w.y<0.||w.x>uS||w.y>uS) return .4; return texture(uH,w/uS).r; }
float lev(float h){return h<SEA?-1.:floor((h-SEA)/ST);}
float creep(vec2 w){ float k=0.; for(int i=0;i<16;i++){ if(i>=uNCr) break; vec4 c=uCr[i]; float r=c.z*(.6+.4*c.w)*(.85+.3*vn(w,60.,11u)); if(c.w>0.&&distance(w,c.xy)<r) k=max(k,c.w*(1.-distance(w,c.xy)/r)); } return k; }
bool glint(ivec2 q){float ph=hf(q,31u); float k=floor(uT*1.4+ph*40.); return hf(q+ivec2(int(k)*7,int(k)*3),32u)>.991;}
void main(){
  vec2 c=floor(vW.xz*uTPU), w=(c+.5)/uTPU; float e=1./uTPU, h=H(w); ivec2 q=ivec2(c); vec3 col; float cr=creep(w);
  if(h<SEA){
    float d=SEA-h;
    col = d<.012?vec3(.56,.85,.95): d<.03?vec3(.30,.66,.91): d<.06?vec3(.19,.51,.85): vec3(.13,.40,.77);
    if(d>.06 && vn(w,520.,9u)+(hf(q,8u)-.5)*.05>.6) col=vec3(.10,.32,.68);
    if(d<.012){ float f=sin(w.x*.06+w.y*.045+uT*2.2)*.5+hf(q,7u); if(f>.8) col=vec3(.93,.98,1.); }
    else if(d<.022 && hf(q,6u)>.6) col=vec3(.72,.92,.99);
    if(d>.022 && (glint(q)||glint(q-ivec2(1,0)))) col=mix(col,vec3(.96,.99,1.),.85);
    if(cr>0.) col=mix(col,vec3(.3,.14,.42),min(.6,cr*1.5));
  } else {
    float L=lev(h);
    bool forest=L>=2. && L<8. && vn(w,340.,5u)>.5;
    if(h-SEA<.012) col=hf(q,13u)>.5?vec3(.94,.87,.64):vec3(.88,.79,.55);
    else if(L>=8.) col=hf(q,15u)>.5?vec3(.62,.62,.58):vec3(.54,.54,.51);
    else col=vec3[5](vec3(.56,.80,.27),vec3(.49,.75,.24),vec3(.43,.69,.22),vec3(.38,.63,.21),vec3(.34,.57,.2))[int(min(L*.6,4.))];
    float lS=lev(H(w+vec2(0,e))), lE=lev(H(w+vec2(e,0))), lN=lev(H(w-vec2(0,e))), lW=lev(H(w-vec2(e,0)));
    if(lS<L||lE<L) col*=.74; else if(lN<L||lW<L) col*=1.1;
    if(forest && cr<.15){
      vec2 p=c+.5, cell=floor(c/3.); float bd=9.; vec2 bv; float br=1.; bool tsh=false;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 cc=cell+vec2(x,y); ivec2 ic=ivec2(cc); if(hf(ic,21u)<.15) continue;
        vec2 ct=cc*3.+.5+vec2(hf(ic,22u),hf(ic,23u))*2.; float r=1.5+hf(ic,24u)*.8; vec2 dv=p-ct; float dd=length(dv)/r;
        if(dd<1. && dd<bd){bd=dd; bv=dv; br=r;} if(length(dv-vec2(1.))<r) tsh=true; }
      if(bd<1.){ float s=dot(bv,vec2(.7071))/br; col= s<-.3?vec3(.36,.66,.24): s>.45?vec3(.1,.3,.14): vec3(.17,.46,.19); }
      else if(tsh) col*=.68;
    }
    if(cr>0.){ int k=int(clamp(cr*5.,0.,3.)); vec3 pc=vec3[4](vec3(.36,.15,.42),vec3(.44,.18,.5),vec3(.52,.22,.58),vec3(.6,.27,.64))[k];
      col=mix(col,pc,clamp(cr*4.,0.,1.)); if(cr>.2 && hf(q,14u)>.93) col=vec3(.95,.45,.9)*(.75+.25*sin(uT*2.4+w.x*.02)); }
  }
  // 작전 구역 경계: 바깥은 어둡게, 경계선은 붉은 점선
  float ou=max(max(-w.x,w.x-uS),max(-w.y,w.y-uS));
  if(ou>0.) col*=.62;
  if(abs(ou)<e*1.5 && mod(floor((w.x+w.y)/40.),2.)<1.) col=vec3(1.,.35,.35);
  if(uUseSh>.5){ vec4 lp=uLVP*vec4(w.x,0.,w.y,1.); vec3 s=lp.xyz/lp.w*.5+.5;
    if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.&& s.z-.002>texture(uSh,s.xy).r) col*=vec3(.56,.64,.84); }
  float l=dot(col,vec3(.3,.55,.15)); col=mix(vec3(l),col,uSat)*uDim;
  o=vec4(col,1.); }`;
  const VS_C = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aCol; uniform mat4 uVP, uM; out vec3 vC;
void main(){ vC=aCol; gl_Position=uVP*uM*vec4(aPos,1.); }`;
  const FS_C = `#version 300 es
precision mediump float; in vec3 vC; out vec4 o; void main(){ o=vec4(vC,1.); }`;
  const VS_D = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uLVP, uM; void main(){ gl_Position=uLVP*uM*vec4(aPos,1.); }`;
  const FS_D = `#version 300 es
precision mediump float; out vec4 o; void main(){ o=vec4(1.); }`;
  // 2D 스프라이트를 눕힌 판. mode 0 그림 그대로, 1 그림자(어둡게 곱함), 2 흰 실루엣(피격)
  const VS_S = `#version 300 es
layout(location=0) in vec2 aC; uniform mat4 uVP; uniform vec3 uP; uniform vec2 uSz; uniform vec4 uUV; out vec2 vUV;
void main(){ vUV=mix(uUV.xy,uUV.zw,aC+.5); gl_Position=uVP*vec4(uP+vec3(aC.x*uSz.x,0.,aC.y*uSz.y),1.); }`;
  const FS_S = `#version 300 es
precision mediump float; in vec2 vUV; uniform sampler2D uTex; uniform float uMode; uniform vec3 uTint; out vec4 o;
void main(){ vec4 c=texture(uTex,vUV); if(c.a<.5) discard; o= uMode>1.5? vec4(1.) : uMode>.5? vec4(uTint,1.) : vec4(c.rgb,1.); }`;

  function prog(vs, fs) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), nm = a.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  function vao(data, sizes, idx) {
    const v = gl.createVertexArray(); gl.bindVertexArray(v);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    const st = sizes.reduce((a, c) => a + c, 0) * 4; let off = 0;
    sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, st, off); off += s * 4; });
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null); return { vao: v, count: idx.length };
  }
  const rnd = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // 구름: 작은 구 여러 개를 겹친 점 뭉게구름. 칸마다 구 바깥 방향과 햇빛으로 밝기 3단계를 미리 칠함 (월드 픽셀 단위)
  function buildClouds() {
    const U = 14, CS = 7;
    for (let v = 0; v < 6; v++) {
      const r = rnd(100 + v * 7), NX = 68, NY = 20, NZ = 52, puffs = [[0, 1.2 * U, 0, (2.6 + r() * 0.8) * U]], n = 6 + Math.floor(r() * 6);
      for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = (2 + r() * 4.5) * U; puffs.push([Math.cos(a) * d * 1.3, (0.6 + r() * 0.8) * U, Math.sin(a) * d * 0.9, (1.2 + r() * 1.6) * U]); }
      const lv = [0.4, -0.75, 0.5], ll = Math.hypot(...lv);
      const at = (x, y, z) => { const px = (x - NX / 2 + 0.5) * CS, py = (y + 0.5) * CS, pz = (z - NZ / 2 + 0.5) * CS; let best = null, bv = 0;
        for (const Q of puffs) { const dx = px - Q[0], dy = py - Q[1], dz = pz - Q[2], d = Math.hypot(dx, dy, dz), k = 1 - d / Q[3]; if (k > bv) { bv = k; best = [dx / (d || 1), dy / (d || 1), dz / (d || 1)]; } } return best; };
      const grid = new Array(NX * NY * NZ);
      for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) grid[(y * NZ + z) * NX + x] = at(x, y, z);
      const fill = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < NX && y < NY && z < NZ && !!grid[(y * NZ + z) * NX + x];
      const vv = [], ii = []; let nv = 0;
      const quad = (pts, col) => { for (const p of pts) vv.push(p[0], p[1], p[2], col[0], col[1], col[2]); ii.push(nv, nv + 1, nv + 2, nv, nv + 2, nv + 3); nv += 4; };
      for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
        const nrm = grid[(y * NZ + z) * NX + x]; if (!nrm) continue;
        const lit = -(nrm[0] * lv[0] + nrm[1] * lv[1] + nrm[2] * lv[2]) / ll, col = lit > 0.5 ? [1, 1, 1] : lit > 0.1 ? [0.89, 0.93, 0.99] : [0.73, 0.8, 0.92];
        const x0 = (x - NX / 2) * CS, y0 = y * CS, z0 = (z - NZ / 2) * CS, x1 = x0 + CS, y1 = y0 + CS, z1 = z0 + CS, side = col.map((c) => c * 0.9);
        if (!fill(x, y + 1, z)) quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], col);
        if (!fill(x, y, z + 1)) quad([[x0, y1, z1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1]], side);
        if (!fill(x, y, z - 1)) quad([[x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0]], col);
        if (!fill(x + 1, y, z)) quad([[x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0]], side);
        if (!fill(x - 1, y, z)) quad([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], col);
      }
      CLOUDS.push(vao(vv, [3, 3], ii));
    }
  }

  // ---------------------------------------------------------------- 준비
  B3.init = function () {
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = 4; cv.height = 4;
      gl = cv.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
      if (!gl) return false;
      try {
        PG = prog(VS_G, FS_G); PC = prog(VS_C, FS_C); PD = prog(VS_D, FS_D); PS = prog(VS_S, FS_S);
      } catch (e) { console.error(e); gl = null; return false; }
      const S = 30000; groundVAO = vao([-S, 0, -S, -S, 0, S, S, 0, S, S, 0, -S], [3], [0, 1, 2, 0, 2, 3]);
      quadVAO = vao([-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5], [2], [0, 1, 2, 0, 2, 3]);
      buildClouds();
      shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHS, SHS, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      shFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    if (!gl) return false;
    // 게임 지형 높이를 텍스처로 (4 픽셀 간격, 사이는 부드럽게 보간)
    const W = window.W, C = window.CFG.world, N = Math.ceil(C.size / 4), d = new Float32Array(N * N);
    worldSize = N * 4;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) d[j * N + i] = W.height((i + 0.5) * 4, (j + 0.5) * 4);
    if (!hTex) hTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, hTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, d);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    B3.ok = true; B3.canvas = cv;
    return true;
  };

  // 스프라이트 묶음 → 텍스처 한 장 (각도별 그림을 바둑판으로). 흰 실루엣용도 함께
  function atlas(set) {
    if (set.tex) return set;
    const fr = set.frames, s = fr[0].size, n = Math.ceil(Math.sqrt(fr.length));
    const c = document.createElement('canvas'); c.width = c.height = n * s; const g = c.getContext('2d');
    fr.forEach((f, k) => g.drawImage(f.cv, (k % n) * s, Math.floor(k / n) * s));
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const A = n * s;
    set.tex = tex;
    set.uv = (a) => { const k = ((Math.round(a / (Math.PI * 2 / set.steps)) % set.steps) + set.steps) % set.steps, x = (k % n) * s, y = Math.floor(k / n) * s; return [x / A, y / A, (x + s) / A, (y + s) / A]; };
    return set;
  }

  // 카메라 값: s = 화면 한 점이 기체 높이에서 몇 월드 픽셀인지, ratio = 땅이 기체 높이보다 작게 보이는 비율
  B3.camera = function (o) {
    const D = (o.LH * o.s) / (2 * Math.tan(FOV / 2)), A = D * (1 / o.ratio - 1), TPU = o.ratio / o.s;
    return { D, A, TPU, s: o.s, ratio: o.ratio, x: Math.round(o.cx * TPU) / TPU, y: Math.round(o.cy * TPU) / TPU };
  };
  // 높이 h 에 있는 점이 화면에서 놓이는 '기체 높이 평면' 좌표와 크기 비율 (기체 높이 = 1)
  B3.proj = function (cam, cx, cy, x, y, h) { const k = cam.D / (cam.D + cam.A - h); return { x: cx + (x - cx) * k, y: cy + (y - cy) * k, k }; };

  function cloudList(cam, t) {
    const out = [], A = cam.A, wx = t * 22, wz = t * 8, S = 364, cx = cam.x - wx, cz = cam.y - wz, R = 1400;
    for (let gz = Math.floor((cz - R) / S); gz <= Math.floor((cz + R) / S); gz++) for (let gx = Math.floor((cx - R * 1.3) / S); gx <= Math.floor((cx + R * 1.3) / S); gx++) {
      if (hash(gx, gz, 51) > 0.42) continue;
      out.push([gx * S + hash(gx, gz, 52) * S * 0.7 + wx, A * 0.45 + hash(gx, gz, 54) * A * 0.1, gz * S + hash(gx, gz, 53) * S * 0.7 + wz, Math.floor(hash(gx, gz, 55) * 6), 0.7 + hash(gx, gz, 56) * 0.5, hash(gx, gz, 57) * Math.PI * 2]);
    }
    return out;
  }

  // o: { LW, LH, cam, t, bg(0..1), opt: {cloud, cshadow, oshadow}, shadowK, creeps: [[x,y,r,k]], ground: [[set,a,x,y,flash]], shadows: [[set,a,x,y,h]] }
  B3.render = function (o) {
    if (!B3.ok) return null;
    if (cv.width !== o.LW || cv.height !== o.LH) { cv.width = o.LW; cv.height = o.LH; }
    const cam = o.cam, A = cam.A, t = o.t;
    const VP = M4.mul(M4.persp(FOV, o.LW / o.LH, 10, cam.D + A + 4000), M4.look([cam.x, A + cam.D, cam.y], [cam.x, A, cam.y], [0, 0, -1]));
    const SR = Math.max(o.LW, o.LH) * cam.s / cam.ratio * 0.75 + 200;
    const LVP = M4.mul(M4.ortho(-SR, SR, -SR, SR, 1, A * 4 + 4000), M4.look([cam.x - LDIR[0] * (A * 2 + 1000), -LDIR[1] * (A * 2 + 1000), cam.y - LDIR[2] * (A * 2 + 1000)], [cam.x, 0, cam.y], [0, 0, -1]));
    const clouds = o.opt.cloud ? cloudList(cam, t) : [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFB); gl.viewport(0, 0, SHS, SHS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    if (o.opt.cshadow && clouds.length) { gl.useProgram(PD.p); gl.uniformMatrix4fv(PD.u.uLVP, false, LVP);
      for (const [x, y, z, v, s, r] of clouds) { gl.bindVertexArray(CLOUDS[v].vao); gl.uniformMatrix4fv(PD.u.uM, false, M4.model(x, y, z, r, s)); gl.drawElements(gl.TRIANGLES, CLOUDS[v].count, gl.UNSIGNED_INT, 0); } }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, o.LW, o.LH);
    gl.clearColor(0.12, 0.3, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // 땅
    gl.useProgram(PG.p); const g = PG.u;
    gl.uniformMatrix4fv(g.uVP, false, VP); gl.uniform3f(g.uO, cam.x, 0, cam.y); gl.uniformMatrix4fv(g.uLVP, false, LVP);
    gl.uniform1f(g.uT, t); gl.uniform1f(g.uTPU, cam.TPU); gl.uniform1f(g.uS, worldSize); gl.uniform1f(g.uUseSh, o.opt.cshadow && clouds.length ? 1 : 0);
    gl.uniform1f(g.uSat, 0.3 + 0.7 * o.bg); gl.uniform1f(g.uDim, 0.7 + 0.3 * o.bg);
    const cr = new Float32Array(64); const n = Math.min(16, o.creeps.length); o.creeps.slice(0, 16).forEach((c, i) => cr.set(c, i * 4));
    gl.uniform4fv(g.uCr, cr); gl.uniform1i(g.uNCr, n);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.uniform1i(g.uSh, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.uniform1i(g.uH, 1);
    gl.bindVertexArray(groundVAO.vao); gl.drawElements(gl.TRIANGLES, groundVAO.count, gl.UNSIGNED_INT, 0);
    gl.activeTexture(gl.TEXTURE0);
    // 땅에 눕힌 스프라이트: 지상 객체 (땅 한 점 = 화면 한 점), 공중 객체 그림자
    gl.useProgram(PS.p); const u = PS.u; gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1i(u.uTex, 0); gl.bindVertexArray(quadVAO.vao);
    const flat = (set, a, X, y, Z, size, mode) => { atlas(set); gl.bindTexture(gl.TEXTURE_2D, set.tex); gl.uniform4fv(u.uUV, set.uv(a)); gl.uniform3f(u.uP, X, y, Z); gl.uniform2f(u.uSz, size, size); gl.uniform1f(u.uMode, mode); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0); };
    const snap = (v) => Math.round(v * cam.TPU) / cam.TPU, gpx = cam.s / cam.ratio;
    for (const [set, a, x, y, fl] of o.ground) flat(set, a, snap(x), 0.5, snap(y), set.frames[0].size * gpx, fl ? 2 : 0);
    if (o.opt.oshadow) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.depthMask(false); gl.uniform3f(u.uTint, 0.36, 0.45, 0.72);
      for (const [set, a, x, y, h] of o.shadows) flat(set, a, x + h * B3.SHADOW_DX, 1, y + h * B3.SHADOW_DY, set.frames[0].size * cam.s * o.shadowK, 1);
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    // 구름
    gl.useProgram(PC.p); gl.uniformMatrix4fv(PC.u.uVP, false, VP);
    for (const [x, y, z, v, s, r] of clouds) { gl.bindVertexArray(CLOUDS[v].vao); gl.uniformMatrix4fv(PC.u.uM, false, M4.model(x, y, z, r, s)); gl.drawElements(gl.TRIANGLES, CLOUDS[v].count, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null);
    return cv;
  };
})();
