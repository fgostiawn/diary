{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const icon = n => `<svg><use href="#i-${n}"/></svg>`;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Penyimpanan ---------- */
// Tanpa IndexedDB (mode privat tertentu) aplikasi tetap jalan, hanya tidak menyimpan.
const mem = { tracks: new Map(), blobs: new Map() };
let dbp = new Promise((ok, no) => {
  const r = indexedDB.open('pita', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('tracks', { keyPath: 'id' }); r.result.createObjectStore('blobs'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}).catch(e => { console.warn('IndexedDB tidak tersedia', e); return null; });
async function db(store, mode, fn) {
  const d = await dbp; if (!d) return fn(null);
  return new Promise((ok, no) => {
    const tx = d.transaction(store, mode), q = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(q?.result); tx.onerror = tx.onabort = () => no(tx.error || q?.error);
  });
}
const putBlob = (id, b) => db('blobs', 'readwrite', s => s ? s.put(b, id) : void mem.blobs.set(id, b));
const readBlob = id => db('blobs', 'readonly', s => s ? s.get(id) : mem.blobs.get(id));
const saveTrack = t => db('tracks', 'readwrite', s => s ? s.put(t) : void mem.tracks.set(t.id, t)).catch(e => console.warn(e));
const dropTrack = async id => { await db('tracks', 'readwrite', s => s ? s.delete(id) : void mem.tracks.delete(id)); await db('blobs', 'readwrite', s => s ? s.delete(id) : void mem.blobs.delete(id)); };

const LS = 'pita-v1', FLAT = [0, 0, 0, 0, 0, 0, 0, 0];
const st = {
  mixes: [], queue: [], pos: -1, order: null, repeat: 'off', shuffle: false, sort: 'added', mix: 'all', viz: 0, time: 0, seeded: false,
  sound: { eq: [...FLAT], speed: 1, pitch: true, tape: 0, room: 0, karaoke: false, xfade: 2, vol: 1 }
};
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) Object.assign(st, s, { sound: { ...st.sound, ...s.sound } }); } catch { /* mulai baru */ }
const save = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch { /* penuh atau diblokir */ } };

const lib = new Map();
const cur = () => lib.get(st.queue[st.pos]);

/* ---------- Kaset ---------- */
// [latar, bayangan visualizer, tinta, badan kaset, label, 3 garis]
const PAL = [
  ['#f5b81c', '#e8a205', '#1c1708', '#2a2622', '#fffdf5', '#d9361e', '#f07b1d', '#1f6f78'],
  ['#2350d0', '#1b41b2', '#ffffff', '#e9e6df', '#ffffff', '#ffd23e', '#ff6b4a', '#2350d0'],
  ['#c0301c', '#a42513', '#ffffff', '#23201f', '#ffffff', '#c0301c', '#f5b81c', '#23201f'],
  ['#f59bbb', '#ee82a8', '#2b0d1a', '#ffffff', '#ffe45c', '#e2357a', '#2b0d1a', '#1aa39a'],
  ['#0d6a62', '#0a5851', '#ffffff', '#f3b229', '#ffffff', '#0d6a62', '#e4572e', '#2a2622'],
  ['#7cc7ee', '#5fb5e3', '#08202e', '#ef4530', '#ffffff', '#ef4530', '#08202e', '#ffd23e'],
  ['#52285f', '#431f4f', '#ffffff', '#f7c8d6', '#ffffff', '#ef4530', '#f5b81c', '#52285f']
];
const pal = t => PAL[(t?.pal ?? 0) % PAL.length];
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const teeth = (x, y, r) => `<g class="h" transform="translate(${x} ${y})"><circle r="${r}" fill="#fff"/>${[0, 60, 120, 180, 240, 300].map(a => `<rect x="-2.200" y="${-r}" width="4.400" height="${r * .36}" fill="#1a1919" transform="rotate(${a})"/>`).join('')}<circle r="${r * .4}" fill="#1a1919"/></g>`;

function miniTape(t) {
  const p = pal(t);
  const hub = x => `<g class="h"><circle cx="${x}" cy="27" r="6" fill="#fff"/><path d="M${x} 21v12M${x - 5.2} 24l10.400 6M${x - 5.2} 30l10.400-6" stroke="#1a1919" stroke-width="1.500"/></g>`;
  return `<svg class="mc" viewBox="0 0 80 51" aria-hidden="true"><rect width="80" height="51" rx="5" fill="${p[3]}"/><rect width="80" height="51" rx="5" fill="none" stroke="#000" stroke-opacity=".2"/><rect x="5" y="4" width="70" height="35" rx="2.500" fill="${p[4]}"/>${[5, 6, 7].map((c, i) => `<rect x="5" y="${17 + i * 6.7}" width="70" height="6.700" fill="${p[c]}"/>`).join('')}<rect x="19" y="18.500" width="42" height="17" rx="8.500" fill="#1a1919"/>${hub(29)}${hub(51)}<path d="M19 51l2.500-8h37l2.500 8z" fill="#000" fill-opacity=".22"/></svg>`;
}
function tape(t) {
  const p = pal(t), x = t.cover ? 98 : 40;
  return `<svg viewBox="0 0 400 252" aria-hidden="true">
  <defs><clipPath id="cw-${t.id}"><rect x="96" y="102" width="208" height="62" rx="8"/></clipPath><clipPath id="cl-${t.id}"><rect x="24" y="18" width="352" height="166" rx="9"/></clipPath></defs>
  <rect x="8" y="14" width="400" height="252" rx="17" fill="#000" fill-opacity=".28"/>
  <rect width="400" height="252" rx="17" fill="${p[3]}"/><path d="M17 1.500H383A15.500 15.500 0 0 1 398.500 17V26A15.500 15.500 0 0 0 383 10H17A15.500 15.500 0 0 0 1.500 26V17A15.500 15.500 0 0 1 17 1.500z" fill="#fff" fill-opacity=".28"/>
  <rect x="1" y="1" width="398" height="250" rx="16" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="2"/>
  <g clip-path="url(#cl-${t.id})"><rect x="24" y="18" width="352" height="166" fill="${p[4]}"/>${[5, 6, 7].map((c, i) => `<rect x="24" y="${95 + i * 30}" width="352" height="30" fill="${p[c]}"/>`).join('')}
  <path d="M${x} 61H360M${x} 86H360" stroke="#1a1919" stroke-opacity=".3" stroke-width="1.200"/>${t.cover ? `<image href="${esc(t.cover)}" x="34" y="27" width="54" height="60" preserveAspectRatio="xMidYMid slice"/>` : ''}</g>
  <g font-family="'Gochi Hand',cursive" fill="#1a1919"><text class="tt" x="${x + 4}" y="54" font-size="31"></text><text class="ta" x="${x + 4}" y="81" font-size="20"></text><text x="46" y="148" font-size="44" fill="#fff" stroke="#1a1919" stroke-width="7" paint-order="stroke" stroke-linejoin="round">A</text></g>
  <rect x="96" y="102" width="208" height="62" rx="8" fill="#1d1a19"/>
  <g clip-path="url(#cw-${t.id})"><circle class="pl" cx="138" cy="133" r="50" fill="#5b3526"/><circle class="pl2" cx="138" cy="133" r="44" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="2"/><circle class="pr" cx="262" cy="133" r="24" fill="#5b3526"/><circle class="pr2" cx="262" cy="133" r="20" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="2"/></g>
  ${teeth(138, 133, 18)}${teeth(262, 133, 18)}
  <path d="M104 102h38l-28 62H104a8 8 0 0 1-8-8v-46a8 8 0 0 1 8-8zM156 102h12l-28 62h-12z" fill="#fff" fill-opacity=".13"/>
  <path d="M84 252 97 200H303L316 252z" fill="#000" fill-opacity=".16"/><path d="M97 200H303" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>
  <g fill="#000" fill-opacity=".55"><circle cx="126" cy="230" r="8"/><circle cx="274" cy="230" r="8"/><rect x="163" y="225" width="12" height="12" rx="2"/><rect x="225" y="225" width="12" height="12" rx="2"/></g>
  ${[[13, 13], [387, 13], [13, 239], [387, 239], [200, 212]].map(([a, b], i) => `<g transform="translate(${a} ${b}) rotate(${i * 37})"><circle r="6" fill="#b9b4ad"/><path d="M-4 0H4M0-4V4" stroke="#3a3633" stroke-width="1.600"/></g>`).join('')}</svg>`;
}
function fitText(el, s, max) {
  el.textContent = s; let k = s.length;
  while (k > 1 && el.getComputedTextLength() > max) el.textContent = s.slice(0, --k).trimEnd() + '…';
}
const cas = $('#cas'); let parts = null, casId = null, swapN = 0;
function mountTape(t) {
  cas.innerHTML = tape(t); casId = t.id;
  const w = (t.cover ? 254 : 312);
  fitText(cas.querySelector('.tt'), t.title, w); fitText(cas.querySelector('.ta'), t.artist || '', w);
  const q = s => cas.querySelector(s);
  parts = { l: [q('.pl'), q('.pl2')], r: [q('.pr'), q('.pr2')], h: [...cas.querySelectorAll('.h')], a: [0, 0] };
  cas.setAttribute('aria-label', `Kaset ${t.title}`);
}
// Kaset lama keluar, latar menyapu ke warna baru, kaset baru jatuh ke dek.
async function swapTape(t, dir) {
  const n = ++swapN, p = pal(t), root = document.documentElement.style, gr = $('#ground');
  const paint = () => { root.setProperty('--g', p[0]); root.setProperty('--gs', p[1]); root.setProperty('--gi', p[2]); root.setProperty('--hot', p[0] === '#c0301c' ? '#1a1919' : '#d9361e'); document.querySelector('meta[name=theme-color]').content = p[0]; drawWave(); };
  gr.replaceChildren(gr.lastElementChild ?? '');
  const quiet = calm.matches || !casId || document.hidden;
  if (quiet) { gr.replaceChildren(); paint(); mountTape(t); return; }
  if (casId === t.id) { paint(); mountTape(t); return; }
  const x = drag.x; drag.x = 0;
  await cas.animate([{ transform: `translateX(${x}px)` }, { transform: `translate(${-dir * 130}%,-12%) rotate(${-dir * 16}deg)` }], { duration: 230, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' }).finished.catch(() => {});
  if (n !== swapN) return;
  const w = document.createElement('i'); w.style.background = p[0]; gr.append(w);
  const cx = dir > 0 ? '100%' : '0%';
  w.animate([{ clipPath: `circle(0 at ${cx} 45%)` }, { clipPath: `circle(150% at ${cx} 45%)` }], { duration: 620, easing: 'cubic-bezier(.3,0,.2,1)' }).finished.then(() => { if (n === swapN) gr.replaceChildren(); }, () => {});
  paint(); mountTape(t);
  cas.getAnimations().forEach(a => a.cancel());
  cas.animate([{ transform: `translate(${dir * 120}%,-20%) rotate(${dir * 20}deg)` }, { transform: 'translate(0,3%) rotate(-1.500deg)', offset: .62, easing: 'ease-in-out' }, { transform: 'translate(0,-1%) rotate(.5deg)', offset: .82 }, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(.2,.8,.3,1)' });
}

/* ---------- Pemutaran ---------- */
const demoJobs = new Map();
async function blobOf(t) {
  const b = await readBlob(t.id); if (b) return b;
  if (!t.demo) throw new Error('hilang');
  if (!demoJobs.has(t.id)) demoJobs.set(t.id, fetch(`lagu/${t.demo}.mp3`).then(async r => { if (!r.ok) throw new Error('HTTP ' + r.status); const b = new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }); await putBlob(t.id, b).catch(() => {}); return b; }).finally(() => demoJobs.delete(t.id)));
  return demoJobs.get(t.id);
}
let token = 0, ab = { a: null, b: null }, counted = false, fails = 0, loading = false;
async function go(pos, { play = true, dir = 1, fade = .25, at = 0 } = {}) {
  const t = lib.get(st.queue[pos]); if (!t) return;
  const tk = ++token; st.pos = pos; ab = { a: null, b: null }; counted = false; loading = true; seekTo = null;
  showNow(); swapTape(t, dir); renderQueue(); markCurrent();
  try {
    const b = await blobOf(t); if (tk !== token) return;
    loading = false; await Deck.load(b, { play, fade, at });
    fails = 0; if (sleep.mode !== 'fading') Deck.fadeReset();
    st.time = at; save(); peaksFor(t, b);
  } catch (e) {
    if (tk !== token) return; loading = false;
    console.warn(e); toast(`“${t.title}” tidak bisa dibuka`); Deck.pause();
  }
}
function playFrom(ids, id) {
  Deck.unlock();
  st.order = null; st.queue = [...ids];
  if (st.shuffle) mixUp(id);
  go(st.queue.indexOf(id));
}
function mixUp(first) {
  st.order = [...st.queue]; const q = st.queue.filter(x => x !== first);
  for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
  st.queue = first ? [first, ...q] : q; st.pos = 0;
}
const nextPos = () => st.pos + 1 < st.queue.length ? st.pos + 1 : st.repeat === 'all' && st.queue.length ? 0 : -1;
function next(o) { const n = nextPos(); if (n < 0) { toast('Ini lagu terakhir di antrean'); return false; } go(n, { play: Deck.playing || o?.play, ...o }); return true; }
function prev() {
  if (Deck.time > 4 || st.pos <= 0) { Deck.time = 0; return; }
  go(st.pos - 1, { dir: -1, play: Deck.playing });
}
function toggle() {
  Deck.unlock();
  if (Deck.playing) return Deck.pause();
  if (!cur()) { const ids = shown().map(t => t.id); return ids.length ? playFrom(ids, ids[0]) : tab('koleksi'); }
  if (loading) return go(st.pos);
  if (sleep.mode !== 'fading') Deck.fadeReset();
  Deck.loaded ? Deck.play() : go(st.pos, { at: st.time });
}
Deck.on.ended = () => {
  if (sleep.mode === 'end') { setSleep(null); Deck.pause(); toast('Selamat tidur. Musik dihentikan'); return; }
  if (st.repeat === 'one') { Deck.time = 0; Deck.play(); return; }
  if (nextPos() < 0) { Deck.pause(); Deck.time = 0; return; }
  next({ play: true, fade: .02 });
};
Deck.on.error = () => { const t = cur(); toast(`Format “${t?.title}” tidak didukung peramban ini`); if (++fails < 4 && nextPos() >= 0) setTimeout(() => next({ play: true }), 900); };
Deck.on.time = () => {
  const t = Deck.time, d = Deck.dur, sp = st.sound.speed;
  if (!counted && t > 20) { counted = true; const c = cur(); if (c) { c.plays = (c.plays || 0) + 1; saveTrack(c); } }
  if (Math.abs(t - st.time) > 4) { st.time = t; save(); position(); }
  if (Deck.playing && !loading && ab.b == null && st.repeat !== 'one' && sleep.mode !== 'end' && st.sound.xfade > 0 && d > st.sound.xfade * 3 && (d - t) / sp <= st.sound.xfade && nextPos() >= 0)
    next({ play: true, fade: st.sound.xfade });
  loopAB();
};
const loopAB = () => { if (ab.b != null && (Deck.time >= ab.b || Deck.time < ab.a - 1)) Deck.time = ab.a; };
Deck.on.state = () => {
  const p = Deck.playing; document.body.classList.toggle('playing', p);
  for (const b of [$('#play'), $('#miniplay')]) { b.querySelector('use').setAttribute('href', p ? '#i-pause' : '#i-play'); b.setAttribute('aria-label', p ? 'Jeda' : 'Putar'); }
  $('#play').setAttribute('aria-pressed', p);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = p ? 'playing' : 'paused';
  position();
};
function position() { try { if (Deck.dur) navigator.mediaSession?.setPositionState?.({ duration: Deck.dur, playbackRate: st.sound.speed, position: Math.min(Deck.time, Deck.dur) }); } catch { /* opsional */ } }
if ('mediaSession' in navigator) for (const [k, f] of Object.entries({ play: toggle, pause: toggle, nexttrack: () => next(), previoustrack: prev, seekto: e => { Deck.time = e.seekTime; position(); }, seekbackward: () => { Deck.time -= 10; }, seekforward: () => { Deck.time += 10; } })) { try { navigator.mediaSession.setActionHandler(k, f); } catch { /* aksi tak dikenal */ } }

function showNow() {
  const t = cur(); if (!t) { $('#title').textContent = 'Pita'; $('#artist').textContent = 'Pilih lagu untuk mulai'; $('#mini').hidden = true; return; }
  $('#mini').hidden = false;
  $('#title').textContent = $('#mt').textContent = t.title;
  $('#artist').textContent = [t.artist, t.album].filter(Boolean).join(', ') || 'Artis tidak diketahui'; $('#ma').textContent = t.artist || 'Artis tidak diketahui';
  $('#minicas').innerHTML = miniTape(t); $('#fav').setAttribute('aria-pressed', !!t.fav);
  document.title = `${t.title}, Pita`;
  $('#shuffle').setAttribute('aria-pressed', st.shuffle);
  renderLyrics(); showAB();
  if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: t.album || '', artwork: [t.cover ? { src: t.cover, sizes: '320x320', type: 'image/jpeg' } : { src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
}
function showRepeat() {
  const b = $('#repeat'); b.setAttribute('aria-pressed', st.repeat !== 'off'); b.querySelector('i').textContent = st.repeat === 'one' ? '1' : '';
  b.setAttribute('aria-label', 'Ulangi: ' + { off: 'mati', all: 'semua', one: 'satu lagu' }[st.repeat]);
}
function showAB() {
  const s = ab.a == null ? 'Ulang A–B' : ab.b == null ? 'Tandai B' : 'Lepas A–B';
  $('#ab span').textContent = s; $('#ab').classList.toggle('on', ab.a != null);
  $('#abinfo').textContent = ab.a == null ? '' : `A ${fmt(ab.a)}` + (ab.b == null ? '' : `, B ${fmt(ab.b)}`); drawWave();
}

/* ---------- Timer tidur ---------- */
let sleep = { mode: null, at: 0 };
function setSleep(v) {
  if (sleep.mode === 'fading') Deck.fadeReset();
  sleep = v == null ? { mode: null } : v === 'end' ? { mode: 'end' } : { mode: 'time', at: Date.now() + v * 60000 }; tickSleep();
}
function tickSleep() {
  const left = sleep.at - Date.now(), b = $('#sleep');
  b.classList.toggle('on', !!sleep.mode);
  b.lastElementChild.textContent = !sleep.mode ? 'Timer tidur' : sleep.mode === 'end' ? 'Akhir lagu' : fmt(left / 1000);
  if (sleep.mode === 'time' && left <= 12000) { sleep.mode = 'fading'; Deck.fadeOut(Math.max(.1, left / 1000)); }
  if (sleep.mode === 'fading' && left <= 0) { Deck.pause(); sleep = { mode: null }; Deck.fadeReset(); tickSleep(); }
}
setInterval(() => sleep.mode && tickSleep(), 1000);

/* ---------- Bentuk gelombang ---------- */
const peakJobs = new Set();
async function peaksFor(t, blob) {
  if (t.peaks || blob.size > 40e6 || peakJobs.has(t.id)) { drawWave(); return; }
  peakJobs.add(t.id);
  try {
    const buf = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await blob.arrayBuffer());
    const d = buf.getChannelData(0), N = 160, step = d.length / N, p = [];
    for (let i = 0; i < N; i++) { let s = 0, c = 0; for (let j = Math.floor(i * step); j < (i + 1) * step; j += 8) { s += d[j] * d[j]; c++; } p.push(Math.sqrt(s / (c || 1))); }
    const m = Math.max(...p, 1e-4); t.peaks = p.map(x => Math.round(x / m * 100)); if (lib.has(t.id)) saveTrack(t);
  } catch (e) { console.warn('Gelombang tidak terbaca', e); }
  drawWave();
}
function canvas(el) {
  const r = Math.min(2, devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
  if (el.width !== Math.round(w * r) || el.height !== Math.round(h * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r); }
  const c = el.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); return [c, w, h];
}
let seekTo = null, lastWave = '';
const frac = () => loading ? 0 : Deck.dur ? (seekTo ?? Deck.time) / Deck.dur : cur()?.dur ? Math.min(1, st.time / cur().dur) : 0;
function drawWave() {
  const [c, w, h] = canvas($('#wave')); if (!w) return;
  const t = cur(), ink = pal(t)[2], n = Math.max(20, Math.floor(w / 6)), f = frac(), D = Deck.dur || t?.dur || 1;
  c.fillStyle = ink;
  for (let i = 0; i < n; i++) {
    const v = t?.peaks ? t.peaks[Math.floor(i / n * t.peaks.length)] / 100 : .12, bh = Math.max(3, v * (h - 6));
    c.globalAlpha = (i + .5) / n <= f ? 1 : .36; c.fillRect(i * (w / n), (h - bh) / 2, w / n - 2.5, bh);
  }
  c.globalAlpha = 1; c.fillRect(Math.max(0, f * w - 1.5), 0, 3, h);
  for (const x of [ab.a, ab.b]) if (x != null) { const px = x / D * w; c.beginPath(); c.moveTo(px - 6, 0); c.lineTo(px + 6, 0); c.lineTo(px, 10); c.fill(); c.fillRect(px - 1, 0, 2, h); }
}

/* ---------- Visualizer & putaran kaset ---------- */
const VIZ = ['Batang', 'Gelombang', 'Cincin', 'Raster', 'Tanpa visual'], B = 40, lv = new Float32Array(B);
let fd, td, bass = 0, idle = 0;
function levels() {
  const an = Deck.analyser;
  if (!an) return lv.fill(0);
  fd ??= new Uint8Array(an.frequencyBinCount); td ??= new Uint8Array(1024);
  an.getByteFrequencyData(fd); an.getByteTimeDomainData(td);
  const hz = Deck.rate / 2 / fd.length;
  for (let i = 0; i < B; i++) {
    const a = Math.floor(40 * 300 ** (i / B) / hz), b = Math.max(a + 1, Math.floor(40 * 300 ** ((i + 1) / B) / hz));
    let m = 0; for (let k = a; k < b; k++) m = Math.max(m, fd[k] || 0);
    const v = Math.min(1, (m / 255) ** 1.7 * (1 + i / B * .5)); lv[i] = v > lv[i] ? v : lv[i] * .9 + v * .1;
  }
  bass = bass * .7 + (lv[1] + lv[2] + lv[3] + lv[4]) / 4 * .3;
}
function drawViz() {
  const [c, w, h] = canvas($('#viz')); c.fillStyle = c.strokeStyle = pal(cur())[1];
  const base = h, top = h * .84;
  if (st.viz === 0) for (let i = 0; i < B; i++) c.fillRect(i * w / B, base - lv[i] * top, w / B - 3, lv[i] * top);
  if (st.viz === 1 && td) {
    c.beginPath(); c.moveTo(0, h);
    for (let i = 0; i <= 90; i++) { const j = Math.floor(i / 90 * 1000); let s = 0; for (let k = 0; k < 20; k++) s += td[j + k]; c.lineTo(i / 90 * w, h * .4 + (s / 20 - 128) / 128 * h * .55); }
    c.lineTo(w, h); c.fill();
  }
  const bay = $('#bay'), cx = w / 2, cy = bay.offsetTop + bay.offsetHeight / 2;
  if (st.viz === 2) {
    const r = cas.offsetWidth * .5; c.lineWidth = Math.max(5, r * Math.PI / B * .72); c.lineCap = 'butt';
    c.beginPath(); for (let i = 0; i < B * 2; i++) { const a = (i + .5) / B * Math.PI + Math.PI / 2, v = r * .82 + 10 + lv[i < B ? i : 2 * B - 1 - i] * r * .95; c.moveTo(cx + Math.cos(a) * r * .5, cy + Math.sin(a) * r * .5); c.lineTo(cx + Math.cos(a) * v, cy + Math.sin(a) * v); } c.stroke();
  }
  if (st.viz === 3) {
    const g = Math.max(18, w / 26), nx = Math.ceil(w / g), ny = Math.ceil(h / g); c.beginPath();
    for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) {
      const d = Math.hypot((x + .5) * g - cx, (y + .5) * g - cy) / Math.hypot(w, h) * 1.7, v = lv[Math.min(B - 1, Math.floor(d * B))], r = g * (.07 + v * .5);
      c.moveTo((x + .5) * g + r, (y + .5) * g); c.arc((x + .5) * g, (y + .5) * g, r, 0, 7);
    }
    c.fill();
  }
}
let lt = 0, shownT = -1;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - lt) / 1000); lt = now;
  const visible = document.body.dataset.view === 'putar' || document.body.classList.contains('stage') || innerWidth >= 900;
  const p = Deck.playing; if (p) loopAB();
  if (p) idle = 0; else idle += dt;
  if (visible && idle < 2) {
    levels();
    if (!calm.matches) { drawViz(); const s = p && drag.mode !== 'swipe' ? 1 + bass * .035 : 1; cas.firstElementChild && (cas.firstElementChild.style.transform = `scale(${s.toFixed(4)})`); }
  }
  const f = frac();
  if (visible && parts) {
    const R = 57, r = 23, l = Math.sqrt(R * R + (r * r - R * R) * f), q = Math.sqrt(r * r + (R * R - r * r) * f);
    parts.l[0].setAttribute('r', l); parts.l[1].setAttribute('r', l - 5); parts.r[0].setAttribute('r', q); parts.r[1].setAttribute('r', q - 5);
    if (!calm.matches) {
      const v = drag.spin || (loading ? 1400 : p ? 105 * st.sound.speed : 0);
      parts.a[0] -= v * dt * 34 / l; parts.a[1] -= v * dt * 34 / q; drag.spin *= .8; if (Math.abs(drag.spin) < 5) drag.spin = 0;
      parts.h.forEach((h, i) => h.setAttribute('transform', `translate(${i ? 262 : 138} 133) rotate(${parts.a[i].toFixed(1)})`));
    }
  }
  const t = seekTo ?? (loading ? 0 : Deck.dur ? Deck.time : st.time), k = `${Math.floor(t * 4)}|${cur()?.id}|${Deck.dur}|${loading}`;
  if (k !== lastWave) {
    lastWave = k; if (visible) drawWave();
    $('#t0').textContent = fmt(t); $('#t1').textContent = fmt(!loading && Deck.dur || cur()?.dur); $('#mbar').style.transform = `scaleX(${f})`;
    const s = $('#seek'); if (seekTo == null) s.value = f * 1000; s.setAttribute('aria-valuetext', `${fmt(t)} dari ${fmt(Deck.dur)}`);
    stepLyrics(t);
  }
}
const vizOff = () => { $('#vizb span').textContent = VIZ[st.viz]; if (idle >= 2) idle = 1.9; };

/* Geser kaset untuk ganti lagu, putar gulungannya untuk maju-mundur. */
const drag = { mode: null, x: 0, spin: 0 };
cas.addEventListener('pointerdown', e => {
  if (!cur() || drag.mode) return;
  const b = cas.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 400, y = (e.clientY - b.top) / b.height * 252;
  const hub = [138, 262].findIndex(h => Math.hypot(x - h, y - 133) < 40);
  Object.assign(drag, { sx: e.clientX, x: 0, moved: 0, id: e.pointerId });
  if (hub >= 0 && Deck.dur) { drag.mode = 'reel'; drag.cx = b.left + (hub ? 262 : 138) / 400 * b.width; drag.cy = b.top + 133 / 252 * b.height; drag.a = Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx); seekTo = Deck.time; }
  else drag.mode = 'swipe';
  cas.setPointerCapture(e.pointerId);
});
cas.addEventListener('pointermove', e => {
  if (e.pointerId !== drag.id) return;
  if (drag.mode === 'reel') {
    const a = Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx); let d = a - drag.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    drag.a = a; drag.moved += Math.abs(d); drag.spin = d * -57 * 50; seekTo = Math.max(0, Math.min(Deck.dur - .2, seekTo - d / (2 * Math.PI) * 12));
  }
  if (drag.mode === 'swipe') { drag.x = e.clientX - drag.sx; drag.moved = Math.abs(drag.x); cas.style.transform = `translateX(${drag.x}px) rotate(${drag.x * .03}deg)`; }
});
const drop = e => {
  if (e.pointerId !== drag.id || !drag.mode) return;
  const m = drag.mode, tap = e.type === 'pointerup' && drag.moved < (m === 'reel' ? .06 : 6); drag.mode = null;
  if (m === 'reel') { if (!tap && seekTo != null) Deck.time = seekTo; seekTo = null; }
  const x = drag.x; cas.style.transform = '';
  if (tap) { toggle(); return; }
  if (m === 'swipe') {
    const far = Math.abs(x) > Math.min(110, cas.offsetWidth * .25) && e.type === 'pointerup';
    if (far && x < 0 && nextPos() >= 0) return next();
    if (far && x > 0 && st.pos > 0) return go(st.pos - 1, { dir: -1, play: Deck.playing });
    drag.x = 0; if (!calm.matches) cas.animate([{ transform: `translateX(${x}px) rotate(${x * .03}deg)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' });
  }
};
cas.addEventListener('pointerup', drop); cas.addEventListener('pointercancel', drop);
const sk = $('#seek');
sk.addEventListener('input', () => { if (Deck.dur) seekTo = sk.value / 1000 * Deck.dur; });
sk.addEventListener('change', () => { if (seekTo != null) Deck.time = seekTo; seekTo = null; });

/* ---------- Koleksi ---------- */
const name = t => t.artist || 'Artis tidak diketahui';
function shown() {
  const q = $('#q').value.trim().toLowerCase(), m = st.mixes.find(x => x.id === st.mix);
  let a = m ? m.ids.map(i => lib.get(i)).filter(Boolean) : [...lib.values()];
  if (st.mix === 'fav') a = a.filter(t => t.fav);
  if (q) a = a.filter(t => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  if (!m) { const c = (x, y) => (x || '\uffff').localeCompare(y || '\uffff', 'id'), k = st.sort;
    a.sort(k === 'title' ? (x, y) => c(x.title, y.title) : k === 'artist' ? (x, y) => c(x.artist, y.artist) || c(x.title, y.title) : k === 'plays' ? (x, y) => (y.plays || 0) - (x.plays || 0) : (x, y) => y.added - x.added); }
  return a;
}
const row = (t, extra) => `<li data-id="${t.id}"><button class="row" data-act="open">${miniTape(t)}<span><b>${esc(t.title)}</b><small>${esc(name(t))}</small></span><time>${fmt(t.dur)}</time></button>${extra}</li>`;
function renderList() {
  const m = st.mixes.find(x => x.id === st.mix); if (!m && st.mix !== 'fav') st.mix = 'all';
  $('#mix').innerHTML = [['all', 'Semua'], ['fav', 'Favorit'], ...st.mixes.map(x => [x.id, x.name])].map(([i, n]) => `<button class="pill ${i === st.mix ? 'on' : ''}" data-act="mix" data-mix="${i}">${esc(n)}</button>`).join('') + '<button class="pill" data-act="newmix">+ Mixtape</button>' + (m ? '<button class="pill" data-act="mixmenu">Atur mixtape</button>' : '');
  $('#listname').textContent = m ? m.name : st.mix === 'fav' ? 'Favorit' : 'Koleksi'; $('#sort').value = st.sort; $('#sort').hidden = !!m;
  const a = shown(), q = $('#q').value.trim();
  $('#list').innerHTML = a.map(t => row(t, `${t.fav ? `<span class="like">${icon('heart').replace('<svg', '<svg class="fav" width="18"')}</span>` : ''}<button class="ico" data-act="menu" aria-label="Menu ${esc(t.title)}">${icon('more')}</button>`)).join('')
    || `<li class="empty">${q ? `Tidak ada lagu yang cocok dengan “${esc(q)}”.` : st.mix === 'fav' ? 'Belum ada favorit. Ketuk ikon hati saat sebuah lagu diputar.' : m ? 'Mixtape ini masih kosong. Buka menu titik tiga di sebuah lagu, lalu pilih “Masukkan ke mixtape”.' : 'Belum ada lagu. Ketuk “Tambah lagu” dan pilih berkas musik dari perangkatmu.'}</li>`;
  markCurrent(); foot(a);
}
async function foot(a) {
  let s = `${a.length} lagu, ${fmt(a.reduce((x, t) => x + (t.dur || 0), 0))}.`;
  try { const e = await navigator.storage.estimate(); if (e.usage > 1e6) s += ` Memakai ${Math.round(e.usage / 1e6)} MB di perangkat ini.`; } catch { /* tidak tersedia */ }
  if (navigator.serviceWorker?.controller) s += ' Siap dipakai tanpa internet.';
  $('#foot').textContent = s;
}
const markCurrent = () => { const id = cur()?.id; $$('#list li,#queue li').forEach(l => l.classList.toggle('cur', l.parentNode.id === 'list' ? l.dataset.id === id : +l.dataset.i === st.pos)); };
function renderQueue() {
  const from = Math.max(0, st.pos), a = st.queue.slice(from, from + 200);
  $('#queue').innerHTML = a.map((id, i) => { const t = lib.get(id); return t ? row(t, i ? `${i > 1 ? `<button class="ico" data-act="qup" aria-label="Naikkan">${icon('up')}</button>` : ''}<button class="ico" data-act="qdel" aria-label="Keluarkan dari antrean">${icon('x')}</button>` : '').replace('<li', `<li data-i="${from + i}"`) : ''; }).join('') || '<li class="empty">Antrean kosong. Putar lagu dari koleksi untuk mengisinya.</li>';
  markCurrent();
}

const EXT = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' };
const probe = blob => new Promise(ok => {
  const a = new Audio(), u = URL.createObjectURL(blob), end = v => { clearTimeout(k); a.removeAttribute('src'); URL.revokeObjectURL(u); ok(v); }, k = setTimeout(() => end(0), 12000);
  a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(null); a.src = u;
});
let importing = false;
async function addFiles(files) {
  files = [...files]; if (importing) return toast('Masih menyimpan lagu sebelumnya');
  const ext = f => f.name.split('.').pop().toLowerCase(), base = f => f.name.replace(/\.[^.]+$/, '').toLowerCase();
  const lrc = new Map(files.filter(f => ext(f) === 'lrc').map(f => [base(f), f])), audio = files.filter(f => EXT[ext(f)] || (f.type.startsWith('audio/') && ext(f) !== 'lrc'));
  if (!audio.length && !lrc.size) return toast('Tidak ada berkas musik yang dikenali');
  importing = true; try { navigator.storage?.persist?.(); } catch { /* opsional */ }
  const bar = $('#prog'), bad = []; let ok = 0, dup = 0, full = false; bar.hidden = false; tab('koleksi');
  for (const [i, f] of audio.entries()) {
    bar.firstElementChild.textContent = `Merekam ${i + 1} dari ${audio.length}: ${f.name}`; bar.querySelector('b').style.width = `${(i + 1) / audio.length * 100}%`;
    const src = `${f.name}|${f.size}`; if ([...lib.values()].some(t => t.src === src)) { dup++; continue; }
    try {
      const blob = f.type ? f : new Blob([f], { type: EXT[ext(f)] || 'audio/mpeg' }), dur = await probe(blob);
      if (dur == null) { bad.push(f.name); continue; }
      const g = await Tags.read(f), l = lrc.get(base(f)), t = { id: uid(), src, title: g.title, artist: g.artist || '', album: g.album || '', cover: g.cover, lyrics: l ? await l.text() : g.lyrics || '', dur, plays: 0, fav: false, added: Date.now() + i, pal: hash(g.album || g.title) % PAL.length };
      await putBlob(t.id, blob); await saveTrack(t); lib.set(t.id, t); ok++;
      if (st.mixes.some(m => m.id === st.mix)) st.mixes.find(m => m.id === st.mix).ids.push(t.id);
    } catch (e) { console.warn(f.name, e); if (e?.name === 'QuotaExceededError') { full = true; break; } bad.push(f.name); }
  }
  if (!audio.length) for (const [b, f] of lrc) { const t = [...lib.values()].find(t => (t.src || '').toLowerCase().startsWith(b + '.') || t.title.toLowerCase() === b); if (t) { t.lyrics = await f.text(); saveTrack(t); ok++; } else bad.push(f.name); }
  importing = false; bar.hidden = true; save(); renderList(); renderLyrics();
  toast([ok && (audio.length ? `${ok} lagu masuk koleksi` : `${ok} lirik dipasang`), dup && `${dup} sudah ada`, bad.length && `${bad.length} gagal: ${bad.slice(0, 2).join(', ')}`, full && 'ruang penyimpanan penuh'].filter(Boolean).join('. '));
}

/* ---------- Lirik ---------- */
let lyr = [], lyrI = -1, sync = null;
function parse(s) {
  const out = []; let timed = false;
  for (const line of (s || '').split(/\r?\n/)) {
    const ts = [...line.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)], x = line.replace(/\[[^\]]*\]/g, '').trim();
    if (ts.length) { timed = true; for (const m of ts) out.push({ t: +m[1] * 60 + +m[2].replace(':', '.'), x }); }
    else if (x) out.push({ t: null, x });
  }
  return timed ? out.filter(l => l.t != null).sort((a, b) => a.t - b.t) : out;
}
function renderLyrics() {
  const t = cur(); sync = null; $('#syncbar').hidden = true; lyr = parse(t?.lyrics); lyrI = -1;
  $('#syncb').hidden = !lyr.length;
  $('#lyr').innerHTML = lyr.map((l, i) => l.t == null ? `<p>${esc(l.x)}</p>` : `<button data-act="lyr" data-i="${i}">${esc(l.x) || '♪'}</button>`).join('') || `<p class="empty">${t ? 'Belum ada lirik untuk lagu ini. Ketuk “Ubah” untuk menempelkannya, atau tambahkan berkas .lrc yang namanya sama dengan lagunya.' : 'Putar lagu dulu untuk melihat liriknya.'}</p>`;
}
function stepLyrics(t) {
  if (sync || !lyr.length || lyr[0].t == null) return;
  let i = -1; while (i + 1 < lyr.length && lyr[i + 1].t <= t + .15) i++;
  if (i !== lyrI) { lyrI = i; focusLine(i); }
}
function focusLine(i) {
  const k = $('#lyr').children; [...k].forEach((e, j) => { e.classList.toggle('on', j === i); e.classList.toggle('past', j < i); });
  const s = $('[data-v=lirik]'); if (k[i] && s.offsetHeight) s.scrollTo({ top: k[i].offsetTop - s.offsetTop - s.offsetHeight * .35, behavior: calm.matches ? 'auto' : 'smooth' });
}
function saveSync() {
  const t = cur(); if (!sync || !t) return;
  if (sync.i) { const last = sync.lines[sync.i - 1].t; t.lyrics = sync.lines.map((l, j) => { const s = l.t ?? last + (j - sync.i + 1) * 3; return `[${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}]${l.x}`; }).join('\n'); saveTrack(t); toast('Lirik sudah selaras'); }
  renderLyrics();
}

/* ---------- Panel suara ---------- */
const PRE = { Datar: FLAT, 'Bas tebal': [7, 5, 2, 0, 0, 0, 1, 1], Vokal: [-3, -2, 0, 3, 4, 2, 0, -1], Akustik: [3, 2, 0, 1, 2, 2, 3, 2], Rock: [5, 3, -1, -2, 0, 3, 4, 4], Elektronik: [6, 4, 0, -2, 1, 2, 4, 5], Malam: [-4, -2, 1, 2, 2, 0, -3, -5] };
const KNOB = [
  ['vol', 'Volume', '', 0, 1, .01, v => Math.round(v * 100) + '%'],
  ['speed', 'Kecepatan', '', .5, 2, .05, v => v.toFixed(2).replace('.', ',') + '×'],
  ['pitch', 'Jaga nada', 'Matikan agar nada ikut naik-turun seperti pita asli.'],
  ['tape', 'Rasa pita', 'Nada bergoyang, desis halus, suara lebih hangat.', 0, 1, .01, v => Math.round(v * 100) + '%'],
  ['room', 'Gema ruang', '', 0, 1, .01, v => Math.round(v * 100) + '%'],
  ['xfade', 'Sambung lagu', 'Akhir lagu melebur ke awal lagu berikutnya.', 0, 12, 1, v => v ? v + ' detik' : 'Mati'],
  ['karaoke', 'Redam vokal', 'Untuk karaoke. Hasilnya bergantung pada cara lagu direkam.']
];
function renderSound() {
  const s = st.sound, same = a => a.every((v, i) => v === s.eq[i]);
  $('#presets').innerHTML = Object.entries(PRE).map(([k, v]) => `<button class="pill ${same(v) ? 'on' : ''}" data-act="preset" data-p="${k}">${k}</button>`).join('');
  $('#eq').innerHTML = s.eq.map((v, i) => `<label><output>${v > 0 ? '+' : ''}${v}</output><input type="range" id="eq${i}" data-eq="${i}" min="-12" max="12" step="1" value="${v}" aria-label="Equalizer ${Deck.BANDS[i]} hertz">${Deck.BANDS[i] >= 1000 ? Deck.BANDS[i] / 1000 + 'k' : Deck.BANDS[i]}</label>`).join('');
  $('#knobs').innerHTML = KNOB.map(([k, n, d, a, b, step, f]) => `<label class="knob"><b>${n}${d ? `<small>${d}</small>` : ''}</b>` + (f ? `<output>${f(s[k])}</output><input type="range" id="k-${k}" data-k="${k}" min="${a}" max="${b}" step="${step}" value="${s[k]}" style="--p:${(s[k] - a) / (b - a) * 100}%">` : `<input type="checkbox" id="k-${k}" data-k="${k}" ${s[k] ? 'checked' : ''}>`) + '</label>').join('');
}
$('[data-v=suara]').addEventListener('input', e => {
  const i = e.target, s = st.sound; Deck.unlock();
  if (i.dataset.eq) { s.eq[i.dataset.eq] = +i.value; i.previousElementSibling.textContent = (i.value > 0 ? '+' : '') + i.value; $$('#presets .pill').forEach(b => b.classList.toggle('on', PRE[b.dataset.p].every((v, j) => v === s.eq[j]))); }
  if (i.dataset.k) { const k = KNOB.find(x => x[0] === i.dataset.k); s[k[0]] = k[6] ? +i.value : i.checked; if (k[6]) { i.previousElementSibling.textContent = k[6](+i.value); i.style.setProperty('--p', (i.value - k[3]) / (k[4] - k[3]) * 100 + '%'); } }
  Deck.apply(s); save();
});

/* ---------- Dialog & pesan ---------- */
const dlg = $('#dlg'); let onPick = null;
function choose(title, opts) {
  dlg.innerHTML = `<h3>${esc(title)}</h3>${opts.map(([l, , c], i) => `<button class="opt ${c || ''}" data-pick="${i}">${esc(l)}</button>`).join('')}<div class="acts"><button class="btn" data-pick="x">Tutup</button></div>`;
  onPick = i => { dlg.close(); opts[i]?.[1](); }; if (!dlg.open) dlg.showModal();
}
function form(title, fields, ok) {
  dlg.innerHTML = `<form><h3>${esc(title)}</h3>${fields.map(([k, l, v, area]) => `<label>${esc(l)}${area ? `<textarea id="f-${k}" name="${k}">${esc(v)}</textarea>` : `<input type="text" id="f-${k}" name="${k}" value="${esc(v)}" maxlength="200">`}</label>`).join('')}<div class="acts"><button type="button" class="btn" data-pick="x">Batal</button><button class="btn hot">Simpan</button></div></form>`;
  onPick = () => dlg.close();
  dlg.firstChild.onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); dlg.close(); ok(d); };
  if (!dlg.open) dlg.showModal();
}
dlg.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) onPick(b.dataset.pick); else if (e.target === dlg && !dlg.querySelector('form')) dlg.close(); });
let toastT, toastEnd = null;
function toast(msg, undo, end) {
  toastEnd?.(); toastEnd = end || null; clearTimeout(toastT);
  const t = $('#toast'); t.textContent = ''; const s = document.createElement('span'); s.textContent = msg; t.append(s);
  if (undo) { const b = document.createElement('button'); b.textContent = 'Urungkan'; b.onclick = () => { toastEnd = null; t.classList.remove('on'); undo(); }; t.append(b); }
  t.classList.add('on'); toastT = setTimeout(() => { t.classList.remove('on'); toastEnd?.(); toastEnd = null; }, undo ? 6000 : 3200);
}

function trackMenu(t) {
  choose(t.title, [
    ['Putar berikutnya', () => { st.queue.splice(st.pos + 1, 0, t.id); if (st.order) st.order.push(t.id); if (st.pos < 0) go(0, { play: false }); save(); renderQueue(); toast('Diputar setelah lagu ini'); }],
    ['Tambah ke antrean', () => { st.queue.push(t.id); if (st.order) st.order.push(t.id); if (st.pos < 0) go(0, { play: false }); save(); renderQueue(); toast('Masuk antrean'); }],
    ['Masukkan ke mixtape', () => choose('Masukkan ke mixtape', [...st.mixes.map(m => [m.name, () => { if (!m.ids.includes(t.id)) m.ids.push(t.id); save(); renderList(); toast(`Masuk “${m.name}”`); }]), ['+ Mixtape baru', () => newMix([t.id])]])],
    ...(st.mixes.some(m => m.id === st.mix) ? [['Keluarkan dari mixtape ini', () => { const m = st.mixes.find(m => m.id === st.mix); m.ids = m.ids.filter(i => i !== t.id); save(); renderList(); }]] : []),
    [t.fav ? 'Hapus dari favorit' : 'Jadikan favorit', () => like(t)],
    ['Ganti warna kaset', () => { t.pal = ((t.pal ?? 0) + 1) % PAL.length; saveTrack(t); renderList(); renderQueue(); if (t === cur()) { showNow(); swapTape(t, 1); } }],
    ['Ubah info lagu', () => form('Ubah info lagu', [['title', 'Judul', t.title], ['artist', 'Artis', t.artist], ['album', 'Album', t.album]], d => { Object.assign(t, d, { title: d.title.trim() || t.title }); saveTrack(t); renderList(); renderQueue(); if (t === cur()) { showNow(); mountTape(t); } })],
    ['Hapus dari koleksi', () => remove(t), 'danger']
  ]);
}
function newMix(ids = []) { form('Mixtape baru', [['name', 'Nama mixtape', '']], d => { const m = { id: uid(), name: d.name.trim() || `Mixtape ${st.mixes.length + 1}`, ids }; st.mixes.push(m); st.mix = m.id; save(); tab('koleksi'); renderList(); }); }
function like(t) { t.fav = !t.fav; saveTrack(t); renderList(); if (t === cur()) { $('#fav').setAttribute('aria-pressed', t.fav); if (t.fav && !calm.matches) $('#fav svg').animate([{ transform: 'scale(.5)' }, { transform: 'scale(1.350)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' }); } }
function remove(t) {
  const wasCur = t === cur(), old = { queue: [...st.queue], pos: st.pos, order: st.order };
  lib.delete(t.id); st.pos -= st.queue.slice(0, Math.max(0, st.pos)).filter(i => i === t.id).length;
  st.queue = st.queue.filter(i => i !== t.id); st.order = st.order?.filter(i => i !== t.id) ?? null;
  if (wasCur) { const p = Deck.playing; Deck.pause(); if (st.queue.length) go(Math.min(st.pos, st.queue.length - 1), { play: p }); else { st.pos = -1; showNow(); } }
  save(); renderList(); renderQueue();
  toast(`“${t.title}” dihapus`, () => { lib.set(t.id, t); if (!wasCur && cur()) { const id = cur().id; Object.assign(st, old); st.pos = Math.max(0, st.queue.indexOf(id)); } save(); renderList(); renderQueue(); },
    () => { dropTrack(t.id).catch(() => {}); st.mixes.forEach(m => { m.ids = m.ids.filter(i => i !== t.id); }); save(); });
}

/* ---------- Navigasi & aksi ---------- */
let panel = 'koleksi';
function tab(v) {
  document.body.dataset.view = v; if (v !== 'putar') panel = v;
  $$('#panel section').forEach(s => s.classList.toggle('on', s.dataset.v === panel));
  $$('#tabs button').forEach(b => { const on = b.dataset.tab === (innerWidth >= 900 ? panel : v); b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  if (v === 'lirik') { lyrI = -2; stepLyrics(Deck.time); } lastWave = '';
}
let askInstall = null;
const act = {
  toggle, prev, next: () => next(),
  shuffle() { st.shuffle = !st.shuffle; const id = cur()?.id; if (st.shuffle) mixUp(id); else if (st.order) { st.queue = st.order; st.order = null; st.pos = st.queue.indexOf(id); } if (!id) st.pos = -1; $('#shuffle').setAttribute('aria-pressed', st.shuffle); save(); renderQueue(); toast(st.shuffle ? 'Urutan diacak' : 'Urutan kembali semula'); },
  repeat() { st.repeat = { off: 'all', all: 'one', one: 'off' }[st.repeat]; showRepeat(); save(); toast({ off: 'Ulangi mati', all: 'Ulangi semua', one: 'Ulangi lagu ini' }[st.repeat]); },
  fav() { if (cur()) like(cur()); },
  ab() { if (!Deck.dur) return toast('Putar lagu dulu'); if (ab.a == null) ab.a = Deck.time; else if (ab.b == null) { if (Deck.time - ab.a < 1) return toast('Titik B minimal 1 detik setelah A'); ab.b = Deck.time; } else ab = { a: null, b: null }; showAB(); },
  sleep() { choose('Hentikan musik setelah', [...[15, 30, 45, 60, 90].map(m => [`${m} menit`, () => setSleep(m)]), ['Lagu ini selesai', () => setSleep('end')], ...(sleep.mode ? [['Matikan timer', () => setSleep(null)]] : [])]); },
  viz() { st.viz = (st.viz + 1) % VIZ.length; vizOff(); save(); },
  stage() { const on = document.body.classList.toggle('stage'); lastWave = ''; idle = 0; if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); },
  add() { $('#files').click(); },
  open(b) { const li = b.closest('li'); if (li.dataset.i) { Deck.unlock(); go(+li.dataset.i); } else if (li.dataset.id === cur()?.id && Deck.loaded) toggle(); else playFrom(shown().map(t => t.id), li.dataset.id); },
  menu(b) { trackMenu(lib.get(b.closest('li').dataset.id)); },
  mix(b) { st.mix = b.dataset.mix; save(); renderList(); }, newmix: () => newMix(),
  mixmenu() { const m = st.mixes.find(x => x.id === st.mix); choose(m.name, [['Ganti nama', () => form('Ganti nama', [['name', 'Nama mixtape', m.name]], d => { m.name = d.name.trim() || m.name; save(); renderList(); })], ['Hapus mixtape', () => { const i = st.mixes.indexOf(m); st.mixes.splice(i, 1); st.mix = 'all'; save(); renderList(); toast(`“${m.name}” dihapus. Lagunya tetap ada`, () => { st.mixes.splice(i, 0, m); st.mix = m.id; save(); renderList(); }); }, 'danger']]); },
  qup(b) { const i = +b.closest('li').dataset.i, q = st.queue; [q[i - 1], q[i]] = [q[i], q[i - 1]]; save(); renderQueue(); },
  qdel(b) { st.queue.splice(+b.closest('li').dataset.i, 1); save(); renderQueue(); },
  clearq() { const o = [...st.queue], c = cur()?.id; st.queue = c ? [c] : []; st.pos = c ? 0 : -1; st.order = null; save(); renderQueue(); if (o.length > 1) toast('Antrean dikosongkan', () => { st.queue = o; st.pos = Math.max(0, o.indexOf(cur()?.id)); save(); renderQueue(); }); },
  editlyr() { const t = cur(); if (!t) return toast('Putar lagu dulu'); form(`Lirik “${t.title}”`, [['lyrics', 'Tempel lirik biasa atau format .lrc', t.lyrics || '', true]], d => { t.lyrics = d.lyrics.trim(); saveTrack(t); renderLyrics(); }); },
  sync() { if (!lyr.length) return; sync = { i: 0, lines: lyr.map(l => ({ x: l.x, t: null })) }; $('#lyr').innerHTML = lyr.map(l => `<p>${esc(l.x) || '♪'}</p>`).join(''); $('#syncbar').hidden = false; $('#syncb').hidden = true; Deck.unlock(); Deck.time = 0; Deck.loaded ? Deck.play() : go(st.pos); focusLine(0); toast('Ketuk “Tandai baris” tepat saat baris itu mulai dinyanyikan'); },
  stamp() { if (!sync) return; sync.lines[sync.i++].t = Deck.time; if (sync.i >= sync.lines.length) saveSync(); else focusLine(sync.i); },
  syncdone: saveSync,
  lyr(b) { Deck.time = lyr[b.dataset.i].t; if (!Deck.playing) toggle(); },
  preset(b) { st.sound.eq = [...PRE[b.dataset.p]]; renderSound(); Deck.apply(st.sound); save(); },
  reset() { st.sound = { eq: [...FLAT], speed: 1, pitch: true, tape: 0, room: 0, karaoke: false, xfade: 2, vol: 1 }; renderSound(); Deck.apply(st.sound); save(); toast('Suara kembali ke awal'); },
  async install() { askInstall?.prompt(); askInstall = null; $('#install').hidden = true; }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act],[data-tab]'); if (!b) return; if (b.dataset.tab) tab(b.dataset.tab); else act[b.dataset.act](b); });
for (const k of ['pointerup', 'keydown']) document.addEventListener(k, () => Deck.unlock(), { once: true });
document.addEventListener('keydown', e => {
  if (dlg.open || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input:not([type=checkbox]),textarea,select')) return;
  const vol = d => { st.sound.vol = Math.min(1, Math.max(0, +(st.sound.vol + d).toFixed(2))); Deck.apply(st.sound); renderSound(); save(); toast(`Volume ${Math.round(st.sound.vol * 100)}%`); };
  const k = { ' ': () => sync ? act.stamp() : toggle(), ArrowLeft: () => { Deck.time -= 5; }, ArrowRight: () => { Deck.time += 5; }, ArrowUp: () => vol(.05), ArrowDown: () => vol(-.05), n: act.next, p: prev, s: act.shuffle, r: act.repeat, l: act.fav, v: act.viz, f: act.stage, Escape: () => document.body.classList.contains('stage') && act.stage() }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!k || (e.key === ' ' && e.target.matches('button,summary') && !sync)) return; e.preventDefault(); k();
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('stage')) { document.body.classList.remove('stage'); lastWave = ''; } });
$('#files').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); });
$('#q').addEventListener('input', renderList);
$('#sort').addEventListener('change', e => { st.sort = e.target.value; save(); renderList(); });
let over = 0; const hasFiles = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { over++; $('#drop').hidden = false; } });
addEventListener('dragleave', e => { if (hasFiles(e) && --over <= 0) { over = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => hasFiles(e) && e.preventDefault());
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); over = 0; $('#drop').hidden = true; addFiles(e.dataTransfer.files); });
addEventListener('pagehide', () => { if (Deck.dur) st.time = Deck.time; save(); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); askInstall = e; $('#install').hidden = false; });
addEventListener('resize', () => { idle = Math.min(idle, 1.9); tab(document.body.dataset.view); });

/* ---------- Mulai ---------- */
(async () => {
  Deck.apply(st.sound);
  const all = await db('tracks', 'readonly', s => s ? s.getAll() : []).catch(() => []);
  all.forEach(t => lib.set(t.id, t));
  if (!st.seeded) { for (const t of DEMO) if (!lib.has(t.id)) { lib.set(t.id, { ...t }); saveTrack(lib.get(t.id)); } st.seeded = true; }
  const id = st.queue[st.pos]; st.queue = st.queue.filter(i => lib.has(i)); if (st.order) st.order = st.order.filter(i => lib.has(i)); st.pos = st.queue.indexOf(id);
  if (!cur()) { st.queue = shown().map(t => t.id); st.pos = st.queue.length ? Math.max(0, st.queue.indexOf('demo-teras')) : -1; st.time = 0; }
  await document.fonts.load('31px "Gochi Hand"').catch(() => {});
  $('#shuffle').setAttribute('aria-pressed', st.shuffle);
  showRepeat(); vizOff(); renderSound(); showNow(); renderList(); renderQueue(); tab(innerWidth >= 900 ? 'koleksi' : 'putar');
  if (cur()) swapTape(cur(), 1);
  requestAnimationFrame(frame);
  // Siapkan lagu yang tampil supaya ketukan pertama langsung bunyi.
  if (cur()) { const t = cur(); blobOf(t).then(b => peaksFor(t, b)).catch(() => {}); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => foot(shown())).catch(e => console.warn('Mode offline tidak aktif:', e.message));
})();
}
