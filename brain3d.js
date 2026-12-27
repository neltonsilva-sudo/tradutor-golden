// Cérebro em 3D, feito de luz: em volta, as 80 medidas do som (um caractere de 0 a F cada); dentro, os 24 neurônios; em cima, o significado; embaixo, quem latiu.
// Tudo que acende é a ativação real da rede.
import { H, NIN } from './brain.js';
import { signals, brainView } from './brainview.js';
const SEG = 14, START = [{ t: 'Alerta' }, { t: 'Companhia' }, { t: 'Brincadeira' }];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = t => t * t * (3 - 2 * t), step = (a, b, v) => ease(clamp((v - a) / (b - a)));

/* Forma: dois hemisférios com sulcos, cerebelo e tronco */
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = ease(x - i), v = ease(y - j), w = ease(z - k), l = (a, b, t) => a + (b - a) * t, r = (b, c) => l(hash(i, b, c), hash(i + 1, b, c), u);
  return l(l(r(j, k), r(j + 1, k), v), l(r(j, k + 1), r(j + 1, k + 1), v), w);
}
function hemisphere(x, y, z, side) {   // direção na esfera -> ponto da superfície e profundidade do sulco
  // Sulcos: linhas onde um ruído torcido passa por zero. Serpenteiam e se encontram, como no córtex.
  const wx = noise(x * 2.6 + 9 * side, y * 2.6, z * 2.6), wy = noise(x * 2.6, y * 2.6 + 17, z * 2.6 + 5 * side), wz = noise(x * 2.6 + 31, y * 2.6, z * 2.6 + 3);
  const X = x + .2 * wx, Y = y + .2 * wy, Z = z + .2 * wz, n = noise(X * 3.5 + 4 * side, Y * 3.5, Z * 3.5), m = noise(X * 5.6 + 50, Y * 5.6 + 8 * side, Z * 5.6);
  let cut = Math.max(Math.exp(-n * n / .0075), .5 * Math.exp(-m * m / .006));
  const lat = step(.05, .35, x), line = y - (-.12 + .34 * (.45 - z)), syl = Math.exp(-line * line / .0022) * step(-.55, -.3, z) * step(.95, .7, z) * lat;   // fissura lateral
  cut = Math.max(cut * (.35 + .65 * step(-.1, .25, x)), syl * 1.5);
  const temp = Math.exp(-((x - .75) ** 2 + (y + .55) ** 2 + (z - .22) ** 2) / .22), r = 1 - .085 * cut + .015 * m;
  return [(x > 0 ? x * .68 : x * .05) * r * (1 - .14 * step(.3, 1, z)) + .022, (y > 0 ? y * .74 : y * .5) * r - temp * .2 + .1, z * 1.04 * r + temp * .06, clamp(cut)];
}
function shell(T, n, f) {   // cubo esférico, com as normais das emendas unidas
  const P = [], C = [], I = [], seam = new Map(); let base = 0;
  for (let q = 0; q < 6; q++) {
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const a = Math.tan((i / n - .5) * Math.PI / 2), b = Math.tan((j / n - .5) * Math.PI / 2), s = q & 1 ? -1 : 1, d = [[s, a, b * s], [b * s, s, a], [a, b * s, s]][q >> 1], l = Math.hypot(...d), u = d.map(v => v / l), p = f(...u);
      if (!i || !j || i === n || j === n) { const k = u.map(v => Math.round(v * 5e3)).join(); (seam.get(k) || seam.set(k, []).get(k)).push(P.length / 3); }
      P.push(p[0], p[1], p[2]); C.push(p[3]);
      if (i < n && j < n) { const v = base + i * (n + 1) + j; I.push(v, v + n + 1, v + 1, v + 1, v + n + 1, v + n + 2); }
    }
    base += (n + 1) ** 2;
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('cut', new T.BufferAttribute(new Float32Array(C), 1)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal; for (const v of seam.values()) if (v.length > 1) { const s = [0, 0, 0]; v.forEach(i => { s[0] += N.getX(i); s[1] += N.getY(i); s[2] += N.getZ(i); }); const l = Math.hypot(...s) || 1; v.forEach(i => N.setXYZ(i, s[0] / l, s[1] / l, s[2] / l)); }
  return g;
}
function mirror(T, g) { const m = g.clone(), p = m.attributes.position, n = m.attributes.normal, i = m.index.array; for (let k = 0; k < p.count; k++) { p.setX(k, -p.getX(k)); n.setX(k, -n.getX(k)); } for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; return m; }
// 24 neurônios espalhados pelos dois hemisférios, sempre nos mesmos lugares.
const SPOT = Array.from({ length: H }, (_, j) => { const s = j % 2 ? -1 : 1, k = (j >> 1) + .5, y = 1 - 2 * k / (H / 2), r = Math.sqrt(1 - y * y), t = k * 2.39996 + (s > 0 ? 0 : .5); return [s * (.13 + .34 * Math.abs(r * Math.cos(t))), .13 + y * .4, r * Math.sin(t) * .76]; });

// Nuvem das medidas: uma casca irregular em volta do cérebro. A teia liga cada medida às vizinhas.
const CLOUD = Array.from({ length: NIN }, (_, i) => { const y = 1 - 2 * (i + .5) / NIN, r = Math.sqrt(1 - y * y), t = i * 2.39996, k = 1 + .13 * hash(i, 7, 3); return [r * Math.cos(t) * 1.36 * k, y * 1.16 * k + .02, r * Math.sin(t) * 1.46 * k]; });
const WEB = (() => { const l = [], had = new Set(); CLOUD.forEach((p, i) => CLOUD.map((q, j) => [Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), j]).sort((a, b) => a[0] - b[0]).slice(1, 6).forEach(([, j]) => { const k = Math.min(i, j) * NIN + Math.max(i, j); if (!had.has(k)) { had.add(k); l.push([i, j]); } })); return l; })();
// Feixes entre áreas: cada neurônio com os 2 mais próximos, um distante e o par do outro lado.
const TRACTS = (() => { const l = [], had = new Set(), add = (a, b) => { const k = Math.min(a, b) * H + Math.max(a, b); if (a !== b && !had.has(k)) { had.add(k); l.push([a, b]); } }; SPOT.forEach((p, i) => { const o = SPOT.map((q, j) => [Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), j]).filter(q => (q[1] - i) % 2 === 0).sort((a, b) => a[0] - b[0]); add(i, o[1][1]); add(i, o[2][1]); add(i, o[7][1]); if (i % 4 === 0) add(i, i + 1); }); return l; })();
function glyphs(T) {   // linha de cima nítida, linha de baixo desfocada (para o que está longe)
  const c = document.createElement('canvas'), z = 64; c.width = z * 16; c.height = z * 2; const g = c.getContext('2d'); g.font = '700 42px ui-monospace,Menlo,Consolas,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  for (let i = 0; i < 16; i++) { const t = i.toString(16).toUpperCase(); g.shadowBlur = 0; g.shadowOffsetX = 0; g.fillText(t, (i + .5) * z, z / 2 + 2); g.shadowColor = '#fff'; g.shadowBlur = 9; g.shadowOffsetX = 4096; for (let k = 0; k < 2; k++) g.fillText(t, (i + .5) * z - 4096, z * 1.5 + 2); }
  const t = new T.CanvasTexture(c); t.flipY = false; return t;
}

function build(T, box, cv, info) {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, R = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'low-power' });
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, .1, 40), G = new T.Group(); scene.add(G);
  const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };

  /* Casca de luz: brilha nas bordas e nos sulcos, escura no meio; clareia em volta do neurônio ativo */
  const U = { uN: { value: new Float32Array(H * 4) }, uL: { value: 0 } }; SPOT.forEach((p, j) => U.uN.value.set(p, j * 4));
  const glass = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: 'attribute float cut; varying float vCut; varying vec3 vL, vN, vV; void main() { vCut = cut; vL = position; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform vec4 uN[${H}]; uniform float uL; varying float vCut; varying vec3 vL, vN, vV; void main() {
      float face = clamp(dot(normalize(vN), normalize(vV)), 0., 1.), rim = pow(1. - face, 2.6), line = pow(vCut, 3.) * .5, hot = 0.;
      for (int i = 0; i < ${H}; i++) { vec3 d = vL - uN[i].xyz; hot += uN[i].w * exp(-dot(d, d) * 22.); } hot = 1. - exp(-hot);
      float g = rim * 1.05 + line * (1. + uL) + pow(1. - face, 7.) * .7;
      vec3 c = vec3(.006, .035, .30) * (.55 + .6 * (1. - face)) + vec3(.10, .36, 1.) * g * .85 + vec3(.62, .85, 1.) * pow(g, 2.2) * .75 + vec3(.05, .30, .85) * hot * (.35 + vCut);
      gl_FragColor = vec4(c, clamp(.74 + g * .4, 0., 1.)); }` });
  const half = shell(T, 84, (x, y, z) => hemisphere(x, y, z, 1)), parts = [half, mirror(T, half)];
  parts.push(shell(T, 56, (x, y, z) => { const c = Math.pow(1 - Math.abs(Math.sin((y + .22 * z * z + .06 * noise(x * 3, y * 3, z * 3)) * 17)), 2), mid = Math.exp(-x * x / .012) * .5, r = 1 - .05 * c - .09 * mid; return [x * .47 * r, y * .25 * r - .38, z * .36 * r - .56, clamp(c * .8 + mid * .5)]; }));
  const pre = new T.MeshBasicMaterial({ colorWrite: false }); for (const g of parts) { const a = new T.Mesh(g, pre), b = new T.Mesh(g, glass); a.renderOrder = 1; b.renderOrder = 2; G.add(a, b); }

  /* Teia fixa entre as medidas */
  { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(WEB.flatMap(([a, b]) => [...CLOUD[a], ...CLOUD[b]])), 3)); const l = new T.LineSegments(g, new T.ShaderMaterial({ ...additive, vertexShader: 'varying float d; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); d = (modelMatrix * vec4(position, 1.)).z; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float d; void main() { float k = mix(.3, 1., smoothstep(-1.4, 1.4, d)); gl_FragColor = vec4(vec3(.22, .52, 1.) * k, k * .7); }' })); l.renderOrder = 3; G.add(l); }

  /* Ligações ativas e pontos de luz, em coordenadas da cena */
  const CAP = 9000, lp = new Float32Array(CAP * 3), lc = new Float32Array(CAP * 3), lg = new T.BufferGeometry(); for (const [n, a] of [['position', lp], ['color', lc]]) { const b = new T.BufferAttribute(a, 3); b.setUsage(T.DynamicDrawUsage); lg.setAttribute(n, b); }
  const wires = new T.LineSegments(lg, new T.LineBasicMaterial({ ...additive, vertexColors: true, depthTest: false })); wires.frustumCulled = false; wires.renderOrder = 4; scene.add(wires);
  const points = (n, order, mat) => { const p = new Float32Array(n * 3), c = new Float32Array(n * 4), k = new Float32Array(n * 2), g = new T.BufferGeometry(); for (const [t, a, q] of [['position', p, 3], ['glow', c, 4], ['kind', k, 2]]) { const b = new T.BufferAttribute(a, q); b.setUsage(T.DynamicDrawUsage); g.setAttribute(t, b); } const m = new T.Points(g, new T.ShaderMaterial({ ...additive, ...mat })); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return { p, c, k, n: 0, max: n, m, flush() { g.setDrawRange(0, this.n); for (const t of ['position', 'glow', 'kind']) g.attributes[t].needsUpdate = true; } }; };
  const unit = { value: 1 }, VS = 'attribute vec4 glow; attribute vec2 kind; varying vec3 c; varying vec2 k; uniform float px; void main() { c = glow.rgb; k = kind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = glow.a * px; }';
  const HALO = { uniforms: { px: unit }, vertexShader: VS, fragmentShader: 'varying vec3 c; void main() { float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float a = pow(1. - r, 2.6); gl_FragColor = vec4(c * a, a * max(c.r, c.b)); }' };
  const TEXT = { uniforms: { px: unit, map: { value: glyphs(T) } }, vertexShader: VS, fragmentShader: 'uniform sampler2D map; varying vec3 c; varying vec2 k; void main() { vec2 u = vec2((k.x + gl_PointCoord.x) / 16., gl_PointCoord.y * .5); float a = mix(texture2D(map, u).a, min(1., texture2D(map, u + vec2(0., .5)).a * 1.3), k.y); if (a < .02) discard; gl_FragColor = vec4(c * a, a * max(c.r, c.b)); }' };
  const halo = points(1000, 5, { ...HALO, depthTest: false }), far = points(NIN * 2, 3, TEXT), chars = points(H, 6, { ...TEXT, depthTest: false });
  const put = (L, p, r, g, b, s, ch = 0, blur = 0) => { if (L.n >= L.max) return; const i = L.n++; L.p.set(p, i * 3); L.c[i * 4] = r; L.c[i * 4 + 1] = g; L.c[i * 4 + 2] = b; L.c[i * 4 + 3] = s; L.k[i * 2] = ch; L.k[i * 2 + 1] = blur; };

  /* Estado */
  let now = null, t0 = -1e9, level = 0, lv = 0, picked = -1, ry = -1.32, rx = .1, vel = 0, held = false, touched = calm, seen = false, raf = 0, last = 0, slow = 0, dpr = 1, W = 1, Hh = 1, sway = 0, labels = [], outP = [], links = [];
  const inP = CLOUD.map(() => [0, 0, 0]), wp = SPOT.map(() => [0, 0, 0]), v3 = new T.Vector3();
  function layout() {
    const outs = now?.outs || START, rows = now?.rows || [3]; labels.forEach(l => l.remove()); labels = []; outP = []; let k = 0;
    rows.forEach((n, r) => { for (let c = 0; c < n; c++, k++) { const u = n > 1 ? c / (n - 1) * 2 - 1 : 0; outP.push([u * (n > 3 ? 1.3 : 1.15), r ? -1.62 : 1.62, 0]); const e = document.createElement('span'), o = outs[k], b = document.createElement('b'); e.className = r ? 'netLabel under' : 'netLabel'; b.textContent = o.t; e.append(b); if (o.v != null) e.append(Math.round(o.v * 100) + '%'); e.style.maxWidth = Math.floor(96 / n) + '%'; box.append(e); labels.push(e); } });
    links = now ? now.top.filter(q => q[2] > .2).map(([i, j, v]) => [0, i, j, v]) : [];
    if (now) for (let j = 0; j < H; j++) outP.forEach((_, c) => { const v = now.e2[j][c] * now.a1[j]; if (v > .3) links.push([1, j, c, v]); });
    if (now && !now.net) outs.forEach((o, c) => now.m80.forEach((v, i) => { if (v > .45 && o.v > .15) links.push([2, i, c, v * o.v]); }));   // sem rede própria: o caminho direto do modelo geral
    links = links.slice(0, Math.floor(CAP / SEG / 2)); size();
  }
  function size() {
    W = box.clientWidth; Hh = box.clientHeight; if (!W || !Hh) return; dpr = Math.min(devicePixelRatio || 1, slow > 25 ? 1 : 2); R.setPixelRatio(dpr); R.setSize(W, Hh, false); cam.aspect = W / Hh;
    const top = 1.98, bot = (now?.rows.length || 1) > 1 ? -2.02 : -1.42, half = Math.max((top - bot) / 2, 1.62 / cam.aspect), mid = (top + bot) / 2; cam.position.set(0, mid, half / Math.tan(14 * Math.PI / 180) + .5); cam.lookAt(0, mid, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); unit.value = dpr * Hh / (half * 2);
    outP.forEach((p, i) => { v3.set(...p).project(cam); const e = labels[i], x = (v3.x + 1) / 2 * W, w = e.offsetWidth / 2; e.style.left = clamp(x, w, W - w) + 'px'; e.style.top = (1 - v3.y) / 2 * Hh + (e.classList.contains('under') ? 9 : -9) + 'px'; });
  }
  const at = (a, b, c, t, o) => { const u = 1 - t; for (let i = 0; i < 3; i++) o[i] = u * u * a[i] + 2 * u * t * c[i] + t * t * b[i]; return o; }, A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
  function ends([k, a, b]) { const p = k === 1 ? wp[a] : inP[a], q = k === 0 ? wp[b] : outP[b]; const m = k === 1 ? .5 : .55; for (let i = 0; i < 3; i++) C[i] = (p[i] + q[i]) * m; if (k === 1) C[1] = q[1] > 0 ? 1.05 : -1.05; return [p, q]; }
  function draw(ts) {
    raf = 0; const dt = Math.min(.05, (ts - last) / 1000 || .016); if (last && ts - last > 45 && ts - last < 400 && slow <= 25 && ++slow === 26) size(); last = ts;
    if (!held) { ry += vel * dt; vel *= Math.exp(-3.2 * dt); if (!touched) sway += dt; } lv += (level - lv) * .25; U.uL.value = lv;
    G.rotation.set(rx, ry + .42 * Math.sin(sway * .3), 0); G.updateMatrixWorld(); SPOT.forEach((s, j) => { v3.set(...s).applyMatrix4(G.matrixWorld); wp[j][0] = v3.x; wp[j][1] = v3.y; wp[j][2] = v3.z; }); CLOUD.forEach((s, j) => { v3.set(...s).applyMatrix4(G.matrixWorld); inP[j][0] = v3.x; inP[j][1] = v3.y; inP[j][2] = v3.z; });
    const k = !now ? 0 : calm ? 9 : (ts - t0) / 1000, p0 = step(0, .3, k), p1 = step(.45, 1, k), p2 = step(1.05, 1.6, k); let n = 0; halo.n = far.n = chars.n = 0;
    for (const l of links) {
      const [p, q] = ends(l), v = l[3], on = v * (l[0] === 0 ? p1 : p2) * .3; at(p, q, C, 0, A);
      if (on > .01) for (let s = 1; s <= SEG; s++) { at(p, q, C, s / SEG, B); lp.set(A, n * 3); lp.set(B, n * 3 + 3); for (let e = 0; e < 2; e++) { lc[n * 3] = on * .45; lc[n * 3 + 1] = on * .8; lc[n * 3 + 2] = on; n++; } A[0] = B[0]; A[1] = B[1]; A[2] = B[2]; }
      if (now && v > .3 && !calm) { const from = l[0] === 1 ? .95 : .15, len = l[0] === 2 ? 1.4 : .75, loop = (k - from - (l[1] * .37 % 1) * .3) % (k > 3 ? 2.6 : 9), t = loop / len; if (k > from && t > 0 && t < 1) { const f = v * (k > 3 ? .6 : 1) * Math.sin(Math.PI * t) ** .5; put(halo, at(p, q, C, ease(t), B), f * .7, f * .9, f, .12); } }
    }
    // Pulsos entre áreas. Depois de um latido, a força é a ativação conjunta das duas pontas; em repouso é só um movimento suave.
    TRACTS.forEach(([a, b], i) => {
      const p = wp[a], q = wp[b], live = now?.net ? now.a1[a] * now.a1[b] * p1 : 0, v = now?.net ? .12 + .88 * live : .3; v3.set(0, .1, 0).applyMatrix4(G.matrixWorld);
      C[0] = v3.x + ((p[0] + q[0]) / 2 - v3.x) * 1.7; C[1] = v3.y + ((p[1] + q[1]) / 2 - v3.y) * 1.7; C[2] = v3.z + ((p[2] + q[2]) / 2 - v3.z) * 1.7; at(p, q, C, 0, A); const w = .1 + v * .28;
      for (let s = 1; s <= SEG && n < CAP - 2; s++) { at(p, q, C, s / SEG, B); lp.set(A, n * 3); lp.set(B, n * 3 + 3); for (let e = 0; e < 2; e++) { lc[n * 3] = w * .3; lc[n * 3 + 1] = w * .7; lc[n * 3 + 2] = w; n++; } A[0] = B[0]; A[1] = B[1]; A[2] = B[2]; }
      if (calm) return; const t = (ts / 1000 * (.45 + .5 * live) + i * .618) % 1.7; if (t > 1.15) return;
      for (let e = 0; e < 6; e++) { const u = t - e * .03; if (u <= 0 || u >= 1) continue; const f = (.35 + .75 * v) * (1 - e / 6) * Math.min(1, u * 8, (1 - u) * 8); put(halo, at(p, q, C, u, B), f * .75, f * .95, f * 1.1, (.13 + .07 * v) * (1 - e * .09)); }
    });
    lg.setDrawRange(0, n); lg.attributes.position.needsUpdate = lg.attributes.color.needsUpdate = true;
    inP.forEach((p, i) => { const v = now ? now.m80[i] * p0 : 0, near = step(-1.1, .9, p[2]), e = lv * (.5 + .5 * Math.sin(ts / 90 + i * 1.7)), b = (.34 + .3 * near) + v * .6 + e * .5; put(far, p, b * .72, b * .9, b * 1.05, .19 + .05 * near + .05 * v, now ? Math.round(now.m80[i] * 15) : i % 16, 1 - near); put(far, p, .1 * b, .3 * b, .8 * b, .26 + .14 * v, now ? Math.round(now.m80[i] * 15) : i % 16, 1); });
    outP.forEach((p, i) => { const v = (now?.outs[i]?.v || 0) * p2; put(halo, p, .35 + v * .6, .6 + v * .4, 1, .15 + .24 * v); });
    SPOT.forEach((s, j) => { const v = now ? now.a1[j] * p1 : 0, pick = j === picked; U.uN.value[j * 4 + 3] = v; if (now?.net) put(chars, wp[j], .45 + v * .5, .68 + v * .32, 1, .17 + .05 * v + (pick ? .1 : 0), Math.round(now.a1[j] * 15)); else put(halo, wp[j], .5, .75, 1, .13); put(halo, wp[j], .05 + v * .22, .16 + v * .36, .42 + v * .5, .2 + .2 * v); if (pick) put(halo, wp[j], .5, .8, 1, .42); });
    halo.flush(); far.flush(); chars.flush();
    R.render(scene, cam); box.dataset.lit = now && now.net && p1 === 1 ? now.a1.filter(v => v > .3).length : 0; if (!calm || held || Math.abs(vel) > .01) kick();
  }
  function kick() { if (!raf && seen) raf = requestAnimationFrame(draw); }

  /* Girar, tocar e teclado */
  const say = () => { info.textContent = picked < 0 ? hint() : `Neurônio ${picked + 1}: ${!now ? 'aguardando o primeiro latido.' : !now.net ? 'ainda sem treino.' : `ativação de ${Math.round(now.a1[picked] * 100)}%, puxa mais para ${now.pull[picked]}.`}`; };
  const hint = () => !now ? 'Arraste para girar. Toque em um ponto de dentro do cérebro para ver o que aquele neurônio faz. Em repouso, os pulsos são só visuais; com um latido, seguem a ativação real.' : !now.net ? 'Quem respondeu foi o modelo geral. Os neurônios acendem quando este cachorro tiver latidos confirmados suficientes; até lá, os pulsos entre eles são só visuais.' : `${now.a1.filter(v => v > .3).length} de ${H} neurônios acenderam neste latido. Toque em um para ver o que ele faz.`;
  let sx = 0, sy = 0, px = 0, pt = 0, moved = false;
  cv.onpointerdown = e => { if (e.button) return; held = touched = true; vel = 0; moved = false; sx = px = e.clientX; sy = e.clientY; pt = e.timeStamp; cv.setPointerCapture(e.pointerId); kick(); };
  cv.onpointermove = e => { if (!held) return; if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) < 6) return; moved = true; const dx = e.clientX - px, t = Math.max(1, e.timeStamp - pt); ry += dx * .009; vel = vel * .5 + dx * .009 / t * 500; if (e.pointerType === 'mouse') rx = clamp(rx + e.movementY * .006, -.7, .9); px = e.clientX; pt = e.timeStamp; kick(); };
  cv.onpointerup = e => { if (!held) return; held = false; if (e.timeStamp - pt > 90) vel = 0; if (!moved) { const b = cv.getBoundingClientRect(); let best = 30, hit = -1; wp.forEach((p, j) => { v3.set(...p).project(cam); const q = Math.hypot((v3.x + 1) / 2 * W - (e.clientX - b.left), (1 - v3.y) / 2 * Hh - (e.clientY - b.top)); if (q < best) { best = q; hit = j; } }); picked = hit; say(); } kick(); };
  cv.onpointercancel = () => { held = false; };
  cv.onkeydown = e => { const k = { ArrowLeft: [-.2, 0], ArrowRight: [.2, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] }[e.key]; if (k) { ry += k[0]; rx = clamp(rx + k[1], -.7, .9); touched = true; } else if (e.key === 'Enter' || e.key === ' ') { picked = (picked + 1) % H; say(); } else if (e.key === 'Escape') { picked = -1; say(); } else return; e.preventDefault(); kick(); };
  new IntersectionObserver(q => { seen = q.at(-1).isIntersecting; last = 0; kick(); }, { rootMargin: '80px' }).observe(box); new ResizeObserver(() => { size(); kick(); }).observe(box);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 1; }); cv.addEventListener('webglcontextrestored', () => { raf = 0; kick(); });
  layout(); say(); document.fonts?.ready.then(() => { size(); kick(); }); box.dataset.ready = '3d';
  return { fire(s) { now = s; t0 = performance.now(); picked = -1; layout(); say(); kick(); }, clear() { now = null; picked = -1; layout(); say(); kick(); }, level(v) { level = calm ? 0 : clamp(v); } };
}

// O 3D só é baixado quando a seção chega perto da tela. Sem WebGL, fica a versão plana.
export function brain3d(box, info) {
  let view = null, wait = null, cv = box.querySelector('canvas');
  const flat = err => { console.warn('cérebro 3D indisponível', err); const c = cv.cloneNode(); cv.replaceWith(c); box.querySelectorAll('.netLabel').forEach(e => e.remove()); info.textContent = ''; const f = brainView(c); box.dataset.ready = '2d'; view = { fire: (_, a) => f(...a), clear: f.clear, level() {} }; };
  const io = new IntersectionObserver(async q => { if (!q.some(e => e.isIntersecting)) return; io.disconnect(); try { view = build(await import('./vendor/three.min.js'), box, cv, info); } catch (err) { flat(err); } if (wait) view.fire(signals(...wait), wait); }, { rootMargin: '500px' }); io.observe(box);
  const fire = (...a) => { wait = a; view?.fire(signals(...a), a); }; fire.clear = () => { wait = null; view?.clear(); }; fire.level = v => view?.level(v); return fire;
}
