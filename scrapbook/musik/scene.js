/* Panggung 3D: kartu sampul dengan piringan (atau kaset), tetangganya di antrean, dan pita yang bergerak mengikuti musik.
   app.js memanggil Scene.show/update; berkas ini tidak tahu apa-apa soal pemutaran. */
import * as THREE from './lib/three.module.min.js';

const W = 4, H = 2.52, HUB = .62, WY = -.03, R0 = .3, R1 = .79, B = 40;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.querySelector('#stage3d'), bay = document.querySelector('#bay');

function rounded(w, h, r, P = THREE.Shape, y = 0) {
  const s = new P(), x0 = -w / 2, y0 = y - h / 2, x1 = w / 2, y1 = y + h / 2;
  s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0); s.lineTo(x1, y1 - r); s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2);
  s.lineTo(x0 + r, y1); s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI); s.lineTo(x0, y0 + r); s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
function extrude(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 20 });
  g.translate(0, 0, -(depth - bevel * 2) / 2); return g;
}

function start() {
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, .1, 60);

  // Cahaya studio: kotak lampu besar yang memantul di plastik dan pita.
  const studio = new THREE.Scene(), pm = new THREE.PMREMGenerator(gl);
  studio.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x5a5a5c, side: THREE.BackSide })));
  for (const [x, y, z, w, h, k] of [[0, 9, 2, 12, 7, 9], [-9, 2, 4, 3, 10, 6], [9, 1, 1, 2, 9, 4], [0, 1, 9.5, 5, 2.2, 3]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
  }
  scene.environment = pm.fromScene(studio, .03).texture; scene.environmentIntensity = .85;
  const key = new THREE.DirectionalLight(0xffffff, 1.1); key.position.set(-3, 5, 6); scene.add(key);

  let kind = 'kartu';
  /* ---- Bentuk bersama ---- */
  const bodyS = rounded(W - .06, H - .06, .13); bodyS.holes.push(rounded(2.2, .72, .15, THREE.Path, WY));
  const paperS = rounded(3.56, 1.72, .09, THREE.Shape, .23); paperS.holes.push(rounded(2.3, .82, .19, THREE.Path, WY));
  const trap = new THREE.Shape([[-1.12, -1.225], [1.12, -1.225], [.98, -.74], [-.98, -.74]].map(p => new THREE.Vector2(...p)));
  const ring = new THREE.Shape(); ring.absarc(0, 0, .235, 0, Math.PI * 2);
  const inner = new THREE.Path();
  for (let i = 0; i <= 6; i++) { // enam gigi menghadap ke dalam
    const a = i / 6 * Math.PI * 2, p = (r, d) => [Math.cos(a + d) * r, Math.sin(a + d) * r];
    if (!i) inner.moveTo(...p(.09, -.2)); else inner.lineTo(...p(.155, -.16)), inner.lineTo(...p(.09, -.2));
    if (i < 6) { inner.lineTo(...p(.09, .2)); inner.lineTo(...p(.155, .16)); inner.absarc(0, 0, .155, a + .16, a + Math.PI / 3 - .16, false); }
  }
  ring.holes.push(inner);
  const flat = r => new THREE.CylinderGeometry(r, r, .19, 72).rotateX(Math.PI / 2);
  const G = {
    body: extrude(bodyS, .42, .035), paper: new THREE.ShapeGeometry(paperS, 16), trap: extrude(trap, .52, .025), hub: extrude(ring, .27, .012), pack: flat(1),
    glass: new THREE.PlaneGeometry(2.18, .7).translate(0, WY, 0), screw: new THREE.CylinderGeometry(.055, .055, .02, 20).rotateX(Math.PI / 2), slot: new THREE.BoxGeometry(.075, .013, .006), hole: new THREE.CircleGeometry(.075, 28), floor: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  };
  const grooves = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#2b1d17'; x.fillRect(0, 0, 512, 512);
    for (let r = 60; r < 256; r += 1.6) { x.strokeStyle = `rgba(${Math.random() > .5 ? '255,215,190' : '0,0,0'},${Math.random() * .16})`; x.lineWidth = 1; x.beginPath(); x.arc(256, 256, r, 0, 7); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const M = {
    hub: new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: .42 }), pack: new THREE.MeshStandardMaterial({ map: grooves, roughness: .34, metalness: .25 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .13, roughness: .06, depthWrite: false }),
    screw: new THREE.MeshStandardMaterial({ color: 0xc9c9cc, metalness: 1, roughness: .32 }), dark: new THREE.MeshStandardMaterial({ color: 0x101011, roughness: .7 })
  };
  const shade = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(0,0,0,${(.5 * (1 - i / 10) ** 2.2).toFixed(3)})`); x.fillStyle = g; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  })();

  /* ---- Label kertas ---- */
  function paper(t, side) {
    const k = 400, w = 3.56 * k, h = 1.72 * k, c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), F = '"Instrument Sans",system-ui,sans-serif', pad = 54;
    x.fillStyle = '#f5f4f1'; x.fillRect(0, 0, w, h); x.fillStyle = '#1b1b1d'; x.textBaseline = 'alphabetic';
    const fit = (s, max) => { s = String(s || ''); if (x.measureText(s).width <= max) return s; while (s && x.measureText(s + '…').width > max) s = s.slice(0, -1); return s.trimEnd() + '…'; };
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    tex.repeat.set(1 / 3.56, 1 / 1.72); tex.offset.set(.5, .5 - .23 / 1.72);
    let l = pad;
    x.font = `600 40px ${F}`; x.textAlign = 'right'; x.fillText(side, w - pad, 80); x.textAlign = 'left';
    const words = () => {
      x.font = `600 86px ${F}`; x.fillText(fit(side === 'A' ? t.title : t.album || t.title, w - l - pad - 90), l, 118);
      x.font = `500 46px ${F}`; x.globalAlpha = .62; x.fillText(fit(side === 'A' ? t.artist : t.note, w - l - pad), l, 186); x.globalAlpha = 1;
    };
    x.fillStyle = t.tint; x.fillRect(0, h - 74, w, 74); x.fillStyle = '#1b1b1d';
    if (t.cover && side === 'A') {
      l = pad + 176; const im = new Image(); im.onload = () => { x.drawImage(im, pad, 46, 150, 150); tex.needsUpdate = true; wake(); }; im.src = t.cover;
    }
    words(); return tex;
  }

  /* ---- Kartu sampul + piringan ---- */
  const CS = 2.9, DR = 1.33, OUT = 1.2, sq = rounded(CS - .02, CS - .02, .15);
  const D = {
    card: extrude(rounded(CS - .04, CS - .04, .14), .1, .02), face: new THREE.ShapeGeometry(sq, 24), disc: new THREE.CylinderGeometry(DR, DR, .035, 128).rotateX(Math.PI / 2),
    top: new THREE.CircleGeometry(DR - .015, 128), label: new THREE.CircleGeometry(.45, 64), dot: new THREE.CircleGeometry(.035, 24)
  };
  const face = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const vinyl = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#141415'; x.fillRect(0, 0, 1024, 1024);
    for (let r = 190; r < 506; r += 2) { const gap = [262, 338, 404, 460].some(g => Math.abs(r - g) < 3); x.strokeStyle = gap ? '#060607' : `rgba(255,255,255,${.02 + Math.random() * .06})`; x.lineWidth = gap ? 3 : 1; x.beginPath(); x.arc(512, 512, r, 0, 7); x.stroke(); }
    return face(c);
  })();
  // Kilau dua arah khas piringan: diam di tempat saat piringannya berputar.
  const sheen = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), g = x.createConicGradient(-.9, 256, 256);
    for (const [o, a] of [[0, .34], [.07, .06], [.2, 0], [.36, .03], [.5, .26], [.57, .05], [.7, 0], [.9, .05], [1, .34]]) g.addColorStop(o, `rgba(255,255,255,${a})`);
    x.fillStyle = g; x.fillRect(0, 0, 512, 512); return face(c);
  })();
  Object.assign(M, {
    vinyl: new THREE.MeshStandardMaterial({ map: vinyl, roughness: .5, metalness: .1 }), rim: new THREE.MeshStandardMaterial({ color: 0x161617, roughness: .4 }),
    sheen: new THREE.MeshBasicMaterial({ map: sheen, transparent: true, depthWrite: false }), gloss: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .07, roughness: .16, depthWrite: false })
  });
  function backside(t) {
    const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), F = '"Instrument Sans",system-ui,sans-serif';
    x.fillStyle = t.tint; x.fillRect(0, 0, 1024, 1024);
    const [r, g, b] = new THREE.Color(t.tint).toArray(), ink = .2126 * r + .7152 * g + .0722 * b > .28 ? '#171718' : '#ffffff'; x.fillStyle = ink;
    const wrap = (s, size, wt, y, max, op) => { x.font = `${wt} ${size}px ${F}`; x.globalAlpha = op; const L = ['']; for (let w of String(s).split(/\s+/)) { while (x.measureText(w).width > 860) w = w.slice(0, -1); const n = (L.at(-1) + ' ' + w).trim(); if (x.measureText(n).width > 860) L.push(w); else L[L.length - 1] = n; } if (L.length > max) { L.length = max; L[max - 1] += '…'; } for (const l of L) { x.fillText(l, 80, y); y += size * 1.12; } x.globalAlpha = 1; return y; };
    let y = wrap(t.title, 96, 600, 160, 3, 1); y = wrap(t.artist, 52, 500, y + 6, 2, .8);
    if (t.album) wrap(t.album, 40, 500, 880, 1, .8); wrap(t.dur, 40, 500, 940, 1, .8);
    const m = face(c); m.repeat.set(1 / CS, 1 / CS); m.offset.set(.5, .5); return m;
  }
  function buildCard(t) {
    const g = new THREE.Group(), card = new THREE.Group(), disc = new THREE.Group(), spin = new THREE.Group(), own = []; g.add(card, disc); disc.add(spin);
    const add = (p, geo, mat, z) => { const m = new THREE.Mesh(geo, mat); m.position.z = z; p.add(m); return m; };
    const edge = new THREE.MeshStandardMaterial({ color: new THREE.Color(t.tint).lerp(new THREE.Color(0xffffff), .25), roughness: .5 });
    const art = new THREE.Texture(), lab = new THREE.Texture(); for (const m of [art, lab]) { m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8; }
    art.repeat.set(1 / CS, 1 / CS); art.offset.set(.5, .5);
    // Foto tampil dengan warna aslinya; pantulan datang dari lapisan bening di atasnya.
    const pic = new THREE.MeshBasicMaterial({ color: t.tint, toneMapped: false }), pic2 = new THREE.MeshBasicMaterial({ color: t.tint, toneMapped: false });
    const back = backside(t), bm = new THREE.MeshBasicMaterial({ map: back, toneMapped: false });
    const im = new Image(); im.onload = () => { if (own.gone) return; for (const [m, x] of [[pic, art], [pic2, lab]]) { x.image = im; x.needsUpdate = true; m.map = x; m.color.set(0xffffff); m.needsUpdate = true; } wake(); }; im.src = t.art;
    add(card, D.card, edge, 0); add(card, D.face, pic, .052); add(card, D.face, M.gloss, .056);
    const bk = add(card, D.face, bm, -.052); bk.rotation.y = Math.PI;
    for (const m of [add(spin, D.disc, M.rim, 0), add(spin, D.top, M.vinyl, .019), add(disc, D.top, M.sheen, .021), add(spin, D.label, pic2, .023), add(spin, D.dot, M.dark, .025)]) m.userData.disc = true;
    const sm = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }); own.push(edge, art, lab, pic, pic2, back, bm, sm);
    const shadow = new THREE.Mesh(G.floor, sm); shadow.renderOrder = -1; scene.add(g, shadow);
    return { g, shadow, own, card, disc, spin, out: 0, turn: 0, p: [0, 0, 0, 0], v: [0, 0, 0, 0], to: [0, 0, 0, 0], a: [0, 0], frac: 0 };
  }

  function build(t) {
    if (kind === 'kartu') return buildCard(t);
    const g = new THREE.Group(), own = [], add = (geo, mat, x = 0, y = 0, z = 0, p = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; };
    const shell = new THREE.MeshPhysicalMaterial({ color: t.tint, roughness: .46, clearcoat: .35, clearcoatRoughness: .3 }); own.push(shell);
    add(G.body, shell); add(G.trap, shell);
    const reels = [-HUB, HUB].map((x, i) => { const r = new THREE.Group(); r.position.set(x, WY, 0); g.add(r); const pack = add(G.pack, M.pack, 0, 0, 0, r); add(G.hub, M.hub, 0, 0, 0, r).userData.reel = i; pack.userData.reel = i; return { r, pack }; });
    for (const s of [1, -1]) {
      const f = new THREE.Group(); if (s < 0) f.rotation.y = Math.PI; g.add(f);
      const map = paper(t, s > 0 ? 'A' : 'B'), mat = new THREE.MeshStandardMaterial({ map, roughness: .82, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); own.push(map, mat);
      add(G.paper, mat, 0, 0, .2165, f); add(G.glass, M.glass, 0, 0, .19, f);
      for (const [x, y] of [[-1.86, 1.13], [1.86, 1.13], [-1.86, -1.13], [1.86, -1.13]]) { add(G.screw, M.screw, x, y, .212, f); const b = add(G.slot, M.dark, x, y, .223, f); b.rotation.z = x * 2 + y; }
      for (const x of [-.72, .72, -.3, .3]) { const o = add(G.hole, M.dark, x, Math.abs(x) > .5 ? -1.0 : -1.06, .262, f); if (Math.abs(x) < .5) o.scale.setScalar(.7); }
    }
    const sm = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }); own.push(sm);
    const shadow = new THREE.Mesh(G.floor, sm); shadow.renderOrder = -1; scene.add(g, shadow);
    return { g, shadow, own, reels, p: [0, 0, 0, 0], v: [0, 0, 0, 0], to: [0, 0, 0, 0], a: [0, 0], frac: 0 };
  }
  function trash(c) { c.own.gone = true; scene.remove(c.g, c.shadow); c.own.forEach(o => o.dispose()); }

  /* ---- Pita melayang ---- */
  const N = 180, ribbonG = new THREE.PlaneGeometry(1, 1, N, 2), rp = ribbonG.attributes.position, amp = new Float32Array(N + 1);
  const ribbonM = new THREE.MeshPhysicalMaterial({ color: 0x3a2a22, roughness: .2, metalness: .55, clearcoat: .6, side: THREE.DoubleSide });
  const ribbon = new THREE.Mesh(ribbonG, ribbonM); ribbon.frustumCulled = false; scene.add(ribbon);
  function moveRibbon(lv, on) {
    const half = view.w * .5 + 5.5;
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = (u * 2 - 1) * half, b = Math.min(B - 1, Math.floor(Math.abs(u - .5) * 2 * B));
      amp[i] += (lv[b] * on - amp[i]) * .16;
      const w = x * .62, y = Math.sin(w + time * .55) * .5 + Math.sin(w * 2.1 - time * .8) * .16 + Math.sin(i * .2 + time * 2.4) * amp[i] * .42;
      const z = -3.1 + Math.cos(w * .8 + time * .4) * .75, tw = w * .85 + time * .35 + amp[i] * .8, c = Math.cos(tw) * .4, s = Math.sin(tw) * .4;
      for (let j = 0; j < 3; j++) rp.setXYZ(j * (N + 1) + i, x, y + c * (1 - j), z + s * (1 - j));
    }
    rp.needsUpdate = true; ribbonG.computeVertexNormals();
  }

  /* ---- Medan nada: spektrum yang berjalan menjauh ---- */
  const ROWS = 18, field = new THREE.InstancedMesh(new THREE.BoxGeometry(.055, 1, .055).translate(0, .5, 0), new THREE.MeshStandardMaterial({ roughness: .4 }), B * ROWS), hist = new Float32Array(B * ROWS), mx = new THREE.Matrix4();
  field.frustumCulled = false; scene.add(field); let step = 0;
  function moveField(lv, on, dt) {
    step += dt * 14; if (step >= 1) { step %= 1; hist.copyWithin(B, 0, B * (ROWS - 1)); }
    const sp = (view.w + 5) / B;
    for (let i = 0; i < B; i++) hist[i] = lv[Math.min(B - 1, Math.abs(i - B / 2 + .5) * 2 | 0)] * on;
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < B; i++) {
      mx.makeScale(1, .03 + hist[r * B + i] * 1.5 * (1 - r / ROWS * .5), 1).setPosition((i - B / 2 + .5) * sp, FLOOR, -1.9 - r * .42); field.setMatrixAt(r * B + i, mx);
    }
    field.instanceMatrix.needsUpdate = true;
  }

  /* ---- Keadaan ---- */
  const FLOOR = -1.72, live = new Map(), view = { w: 6, px: .01 }, look = { x: 0, y: 0, tx: 0, ty: 0 };
  let curKey = null, flipped = 0, dragX = 0, time = 0, idle = 0, mode = 0, half = 0, last = [];
  const wake = () => { idle = 0; };

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    if (gl.domElement.width !== Math.round(w * gl.getPixelRatio()) || gl.domElement.height !== Math.round(h * gl.getPixelRatio())) gl.setSize(w, h, false);
    // Kaset selalu pas di #bay, sedangkan kanvas memenuhi layar pemutar.
    const c = canvas.getBoundingClientRect(), b = bay.getBoundingClientRect(), unit = kind === 'kartu' ? Math.min(b.width / 4.3, b.height / 3.75, 150) : Math.min(b.width / (W * 1.12), b.height / (H * 1.42), 150);
    const tan = Math.tan(cam.fov * Math.PI / 360), dist = h / unit / 2 / tan;
    cam.aspect = w / h; cam.near = Math.max(.5, dist - 5); cam.far = dist + 16; cam.position.set(0, dist * .1, dist); cam.lookAt(0, -.08, 0);
    cam.setViewOffset(w, h, w / 2 - (b.left - c.left + b.width / 2), h / 2 - (b.top - c.top + b.height / 2), w, h);
    view.w = w / unit; view.px = 1 / unit; half = Math.max(kind === 'kartu' ? 3.5 : 3.7, Math.min(4.6, view.w * .5)); place(); wake();
  }
  function place() {
    for (const c of live.values()) {
      const s = c.slot;
      c.to = s ? [Math.sign(s) * half * (Math.abs(s) > 1 ? 2.2 : 1), 0, -1.7, -Math.sign(s) * .95] : kind === 'kartu' ? [0, 0, 0, -.24] : [0, 0, 0, -.3 + flipped * Math.PI];
    }
  }
  // list: [{key, slot, title, artist, album, note, tint, cover}], slot -1 = sebelumnya, 0 = sekarang, 1 = berikutnya
  function show(list, dir = 1) {
    last = list;
    const keep = new Set();
    for (const t of list) {
      const sig = [t.title, t.artist, t.album, t.tint, t.art.length + t.art.slice(-40), t.note].join('|'); let c = live.get(t.key); keep.add(t.key);
      if (c && c.sig !== sig) { const n = build(t); Object.assign(n, { p: c.p, v: c.v, a: c.a, frac: c.frac }); if (c.card && n.card) { n.out = c.out; n.turn = c.turn; } trash(c); live.set(t.key, c = n); }
      if (!c) { c = build(t); const s = t.slot || dir; c.p = t.slot || curKey ? [s * half * 2, 0, -2.4, -s * 1.4] : [0, 1.6, -3, -2.4]; if (calm.matches) c.p = null; live.set(t.key, c); }
      c.sig = sig; c.slot = t.slot; c.dead = false;
      if (!t.slot && curKey !== t.key) { flipped = 0; curKey = t.key; ribbonM.color.set(t.tint).lerp(new THREE.Color(0x2a1d17), .55); field.material.color.set(t.tint).lerp(new THREE.Color(0x9a9896), .8); }
    }
    for (const [k, c] of live) if (!keep.has(k)) { c.dead = true; c.slot = (Math.sign(c.p?.[0] || -dir) || 1) * 2; }
    place(); for (const c of live.values()) c.p ??= [...c.to]; wake();
  }

  function update(dt, s) {
    dt = Math.min(dt, .034); const still = calm.matches, on = s.playing ? 1 : 0;
    idle = s.playing || s.busy || dragX ? 0 : idle + dt; if (idle > 2.5) return;
    if (!still) time += dt * (.25 + on * .75);
    look.x += (look.tx - look.x) * .07; look.y += (look.ty - look.y) * .07;
    for (const [k, c] of live) {
      for (let i = 0; i < 4; i++) {
        if (still) { c.p[i] = c.to[i]; continue; }
        c.v[i] += ((c.to[i] - c.p[i]) * 72 - c.v[i] * 13.5) * dt; c.p[i] += c.v[i] * dt;
      }
      if (c.dead && Math.abs(c.p[0] - c.to[0]) < .6) { trash(c); live.delete(k); continue; }
      const me = k === curKey, x = c.p[0] + dragX, bob = still ? 0 : Math.sin(time * 1.1) * .045;
      c.g.position.set(x, c.p[1] + (me ? bob : 0), c.p[2]);
      c.g.rotation.set((me ? .06 + look.y * .16 : .05), c.p[3] + dragX * .22 + (me && !still ? look.x * .3 + Math.sin(time * .6) * .07 : 0), (me ? 0 : -Math.sign(c.p[0]) * .04) + c.v[0] * -.008);
      c.g.scale.setScalar(me && !still ? 1 + s.bass * .022 : 1);
      const lift = Math.max(0, c.p[1]); c.shadow.position.set(x, FLOOR, c.p[2]); c.shadow.scale.set(5.4 + lift, 1, 2.3 + lift); c.own.at(-1).opacity = .75 / (1 + lift);
      if (me) c.frac += (s.frac - c.frac) * (still ? 1 : .18); else c.frac = 0;
      if (c.card) {
        const flip = me && flipped % 2, ease = still ? 1 : 1 - Math.exp(-dt * 6.5), want = me && !flip && (on || s.busy) ? 1 : 0;
        c.out += (want - c.out) * ease; c.turn += ((me ? flipped * Math.PI : 0) - c.turn) * ease;
        const side = Math.abs(Math.sin(c.turn)); // piringan mundur selagi kartu berbalik
        c.card.rotation.y = c.turn; c.card.position.x = -.46 * c.out; c.disc.position.set(.02 + (OUT - .46) * c.out, 0, -.09 - side * 1.5); c.disc.visible = c.out > .02 || side < .02;
        if (me && !still) c.a[0] += (s.spin || on * 2.4 * s.speed) * dt; c.spin.rotation.z = -c.a[0];
        c.shadow.scale.set(4.2 + c.out * 1.4, 1, 1.9); continue;
      }
      const q = R1 * R1 - R0 * R0, rr = [Math.sqrt(R1 * R1 - q * c.frac), Math.sqrt(R0 * R0 + q * c.frac)];
      c.reels.forEach((o, i) => { if (me && !still) c.a[i] += (s.spin || on * 1.9 * s.speed) * dt * .5 / rr[i]; o.r.rotation.z = c.a[i]; o.pack.scale.set(rr[i], rr[i], 1); });
    }
    ribbon.visible = mode === 0; field.visible = mode === 1;
    if (mode === 0) moveRibbon(s.lv, on); if (mode === 1) moveField(s.lv, on, still ? 0 : dt);
    gl.render(scene, cam);
  }

  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  function hit(cx, cy) {
    const b = canvas.getBoundingClientRect(), c = live.get(curKey); if (!c) return null;
    ray.setFromCamera(v2.set((cx - b.left) / b.width * 2 - 1, -(cy - b.top) / b.height * 2 + 1), cam);
    const h = ray.intersectObject(c.g, true).filter(o => o.object.material !== M.glass);
    if (!h.length) return null;
    if (c.card) { if (!h[0].object.userData.disc) return { tape: true }; const p = c.disc.getWorldPosition(new THREE.Vector3()).project(cam); return { reel: 0, x: b.left + (p.x + 1) / 2 * b.width, y: b.top + (1 - p.y) / 2 * b.height, sign: -1 }; }
    const near = [-HUB, HUB].map((x, i) => { const p = c.g.localToWorld(new THREE.Vector3(x, WY, 0)).project(cam); return { reel: i, x: b.left + (p.x + 1) / 2 * b.width, y: b.top + (1 - p.y) / 2 * b.height }; }).find(p => Math.hypot(p.x - cx, p.y - cy) < Math.max(22, .4 / view.px));
    return near ? { ...near, sign: flipped % 2 ? -1 : 1 } : { tape: true };
  }

  new ResizeObserver(resize).observe(bay); new ResizeObserver(resize).observe(canvas); resize();
  if (matchMedia('(hover:hover)').matches) addEventListener('pointermove', e => { look.tx = e.clientX / innerWidth - .5; look.ty = e.clientY / innerHeight - .5; wake(); });
  canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', wake);
  window.Scene = {
    show, update, hit, resize, wake,
    flip() { flipped++; place(); wake(); return flipped % 2; },
    kind(k) { if (k === kind) return; kind = k; for (const c of live.values()) trash(c); live.clear(); curKey = null; flipped = 0; resize(); if (last.length) show(last); },
    mode(m) { mode = m; wake(); },
    drag(px) { dragX = px * view.px; wake(); },
    drop() { for (const c of live.values()) c.p[0] += dragX; dragX = 0; wake(); }
  };
  canvas.classList.add('on');
}
try { await document.fonts.load('600 20px "Instrument Sans"').catch(() => {}); start(); }
catch (e) { console.warn('3D tidak tersedia:', e.message); document.body.classList.add('flat'); }
dispatchEvent(new Event('scene'));
