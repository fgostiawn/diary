{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const icon = n => `<svg><use href="#i-${n}"/></svg>`;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const limit = (p, ms, why) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(why)), ms))]);
// Catatan galat untuk bagian “Ada masalah?” di tab Suara.
const faults = []; const fault = (w, e) => { faults.push(`${w}: ${e?.name || ''} ${e?.message || e}`.slice(0, 180)); if (faults.length > 12) faults.shift(); console.warn(w, e); };
addEventListener('error', e => fault('skrip', e.error || e.message)); addEventListener('unhandledrejection', e => fault('janji', e.reason));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Penyimpanan ---------- */
// Tanpa IndexedDB (mode privat tertentu) aplikasi tetap jalan, hanya tidak menyimpan.
const mem = { tracks: new Map(), blobs: new Map() };
const dbp = limit(new Promise((ok, no) => {
  const r = indexedDB.open('pita', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('tracks', { keyPath: 'id' }); r.result.createObjectStore('blobs'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}), 3000, 'penyimpanan tidak menjawab').catch(e => { fault('IndexedDB', e); return null; });
async function db(store, mode, fn) {
  const d = await dbp; if (!d) return fn(null);
  return limit(new Promise((ok, no) => {
    const tx = d.transaction(store, mode), q = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(q?.result); tx.onerror = tx.onabort = () => no(tx.error || q?.error);
  }), mode === 'readonly' ? 8000 : 40000, 'penyimpanan terlalu lama');
}
// WebKit (iPhone) sering gagal memutar Blob yang datang dari IndexedDB, jadi yang disimpan adalah isi mentahnya
// dan Blob baru dirakit di memori setiap kali dibaca. Dua lagu terakhir disimpan di `hot`.
const hot = new Map();
const warm = (id, b) => { hot.delete(id); hot.set(id, b); if (hot.size > 2) hot.delete(hot.keys().next().value); return b; };
// true bila tersimpan permanen; kalau tidak, lagu tetap bisa diputar selama aplikasi terbuka.
const putBlob = async (id, b) => {
  warm(id, b);
  try { if (await dbp) { const buf = await b.arrayBuffer(); await db('blobs', 'readwrite', s => s.put({ buf, type: b.type }, id)); return true; } } catch (e) { fault('simpan', e); if (e?.name === 'QuotaExceededError') throw e; }
  mem.blobs.set(id, b); return false;
};
const readBlob = async id => {
  const got = mem.blobs.get(id) || hot.get(id); if (got) return got;
  if (!await dbp) return;
  try {
    const v = await db('blobs', 'readonly', s => s.get(id)); if (!v) return;
    if (v.buf) return warm(id, new Blob([v.buf], { type: v.type }));
    const b = new Blob([await limit(v.arrayBuffer(), 20000, 'berkas lama tidak terbaca')], { type: v.type }); // format simpan lama
    putBlob(id, b).catch(() => {}); return warm(id, b);
  } catch (e) { fault('baca', e); }
};
const saveTrack = t => db('tracks', 'readwrite', s => s ? s.put(t) : void mem.tracks.set(t.id, t)).catch(e => console.warn(e));
const dropTrack = async id => { hot.delete(id); mem.blobs.delete(id); await db('tracks', 'readwrite', s => s ? s.delete(id) : void mem.tracks.delete(id)); await db('blobs', 'readwrite', s => s ? s.delete(id) : void mem.blobs.delete(id)); };

const LS = 'pita-v1', FLAT = [0, 0, 0, 0, 0, 0, 0, 0];
const st = {
  mixes: [], queue: [], pos: -1, order: null, repeat: 'off', shuffle: false, sort: 'added', mix: 'all', viz: 1, obj: 'kartu', time: 0, seeded: false,
  sound: { eq: [...FLAT], speed: 1, pitch: true, tape: 0, room: 0, karaoke: false, xfade: 2, vol: 1 }
};
try { const s = JSON.parse(localStorage.getItem(LS)); if (s && !s.obj) delete s.viz; if (s) Object.assign(st, s, { sound: { ...st.sound, ...s.sound } }); } catch { /* mulai baru */ }
const save = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch { /* penuh atau diblokir */ } };

const lib = new Map();
const cur = () => lib.get(st.queue[st.pos]);

/* ---------- Kaset ---------- */
// Satu-satunya warna di layar berasal dari kaset. Lagu bersampul memakai warna sampulnya.
const PAL = ['#e2572f', '#2f56d6', '#2c2d31', '#e59ab3', '#2f7d64', '#8cc0da', '#e8bf52'];
const tint = t => t?.tint || PAL[(t?.pal ?? 0) % PAL.length];
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const coverOf = t => t.cover || (t.demo ? `lagu/${t.demo}.jpg` : autoArt(t));
// Lagu tanpa foto: gambar abstrak tenang dari warna dan judulnya, selalu sama untuk lagu yang sama.
function autoArt(t) {
  const h = hash(t.title + t.artist), c = tint(t), a = h % 360, x = 90 + h % 320, y = 110 + (h >> 7) % 260, W = (o, s) => `<${s} fill="#fff" fill-opacity="${o}"/>`, K = (o, s) => `<${s} fill="#000" fill-opacity="${o}"/>`;
  const art = [
    W(.16, `circle cx="${x}" cy="${y}" r="250"`) + W(.2, `circle cx="${x}" cy="${y}" r="165"`) + W(.5, `circle cx="${x}" cy="${y}" r="80"`),
    `<g transform="rotate(${a} 256 256)">` + K(.16, 'path d="M-200 256H712V800H-200z"') + W(.3, 'path d="M96 256a160 160 0 0 1 320 0z"') + K(.22, 'path d="M96 256a160 160 0 0 0 320 0z"') + '</g>',
    W(.55, `circle cx="${x}" cy="150" r="62"`) + [0, 1, 2, 3].map(i => K(.12, `path d="M0 ${250 + i * 62}C${120 + (h >> i) % 90} ${190 + i * 60} 330 ${330 + i * 50} 512 ${230 + i * 66}V512H0z"`)).join('')
  ][(h >> 4) % 3];
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="${c}"/>${art}</svg>`);
}
const thumb = t => `<span class="th" style="background:${esc(tint(t))}"><img src="${esc(coverOf(t))}" alt="" loading="lazy"></span>`;
function syncScene(dir = 1) {
  const t = cur(), root = document.documentElement; root.style.setProperty('--tint', tint(t));
  const m = document.querySelector('meta[name=theme-color]'); m.content = getComputedStyle(document.body).backgroundColor;
  $('#flat').innerHTML = t ? thumb(t) : ''; $('#bay').setAttribute('aria-label', t ? `Sampul ${t.title}` : 'Sampul');
  if (!window.Scene || !t) return;
  const seen = {}, list = [], add = (pos, slot) => { const x = lib.get(st.queue[pos]); if (!x) return; const n = seen[x.id] = (seen[x.id] || 0) + 1;
    list.push({ key: x.id + (n > 1 ? '#' + n : ''), slot, title: x.title, artist: name(x), album: x.album, tint: tint(x), cover: x.cover, art: coverOf(x), dur: fmt(x.dur), note: `${name(x)}, ${fmt(x.dur)}` }); };
  add(st.pos, 0); if (st.pos > 0) add(st.pos - 1, -1); const n = nextPos(); if (n >= 0 && n !== st.pos) add(n, 1);
  Scene.show(list, dir);
}
addEventListener('scene', () => { if (window.Scene) { Scene.mode(st.viz); Scene.kind(st.obj); } syncScene(); });

/* ---------- Pemutaran ---------- */
const demoJobs = new Map();
async function blobOf(t) {
  const b = await readBlob(t.id); if (b) return b;
  if (!t.demo) throw new Error('Isi lagu tidak terbaca. Hapus lalu tambahkan lagi');
  if (!demoJobs.has(t.id)) demoJobs.set(t.id, fetch(`lagu/${t.demo}.mp3`).then(async r => { if (!r.ok) throw new Error('HTTP ' + r.status); const b = new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }); await putBlob(t.id, b); return b; }).catch(e => { fault('lagu bawaan', e); return new URL(`lagu/${t.demo}.mp3`, location.href).href; }).finally(() => demoJobs.delete(t.id)));
  return demoJobs.get(t.id);
}
let token = 0, ab = { a: null, b: null }, counted = false, fails = 0, loading = false;
async function go(pos, { play = true, dir = 1, fade = .25, at = 0 } = {}) {
  const t = lib.get(st.queue[pos]); if (!t) return;
  const tk = ++token; st.pos = pos; ab = { a: null, b: null }; counted = false; loading = true; seekTo = null;
  for (const f of [showNow, () => syncScene(dir), renderQueue, markCurrent]) try { f(); } catch (e) { fault('tampilan', e); }
  try {
    const b = await blobOf(t); if (tk !== token) return;
    loading = false; await Deck.load(b, { play, fade, at });
    if (Deck.playing) { fails = 0; retried = null; } if (sleep.mode !== 'fading') Deck.fadeReset();
    st.time = at; save(); peaksFor(t, b);
  } catch (e) {
    if (tk !== token) return; loading = false;
    fault('buka', e); toast(`“${t.title}” tidak bisa dibuka. Hapus lalu tambahkan lagi`); Deck.pause();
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
Deck.on.blocked = () => toast('Peramban menahan suara. Ketuk tombol putar sekali lagi');
const asData = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
let retried = null;
Deck.on.slow = () => toast('Lagu masih disiapkan, tunggu sebentar');
Deck.on.error = async e => {
  const t = cur(), tk = token, at = Deck.time; fault(`putar ${t?.title}`, e); if (!t) return;
  if (retried !== t.id) { // coba sekali lagi dengan cara lain sebelum menyerah
    retried = t.id;
    try { const b = await blobOf(t); if (tk !== token) return; if (typeof b !== 'string') { const src = b.size < 25e6 ? await asData(b) : new Blob([await b.arrayBuffer()], { type: 'audio/mp3' }); if (tk === token) Deck.load(src, { play: true, at }); return; } } catch (x) { fault('coba lagi', x); }
  }
  toast(`“${t.title}” tidak bisa diputar (${e?.code ? 'kode ' + e.code : e?.name || 'galat'}). Buka Suara, Ada masalah?`); if (tk === token && ++fails < 4 && nextPos() >= 0) setTimeout(() => next({ play: true }), 900); };
Deck.on.time = () => {
  const t = Deck.time, d = Deck.dur, sp = st.sound.speed;
  if (!counted && t > 20) { counted = true; const c = cur(); if (c) { c.plays = (c.plays || 0) + 1; saveTrack(c); } }
  if (Math.abs(t - st.time) > 4) { st.time = t; save(); position(); }
  if (Deck.playing && !loading && ab.b == null && st.repeat !== 'one' && sleep.mode !== 'end' && st.sound.xfade > 0 && Deck.fades && d > st.sound.xfade * 3 && (d - t) / sp <= st.sound.xfade && nextPos() >= 0)
    next({ play: true, fade: st.sound.xfade });
  loopAB();
};
const loopAB = () => { if (ab.b != null && (Deck.time >= ab.b || Deck.time < ab.a - 1)) Deck.time = ab.a; };
Deck.on.state = () => {
  const c = cur(); if (c && !loading && Deck.dur && !c.dur) { c.dur = Deck.dur; saveTrack(c); }
  const p = Deck.playing; document.body.classList.toggle('playing', p);
  for (const b of [$('#play'), $('#miniplay')]) { b.querySelector('use').setAttribute('href', p ? '#i-pause' : '#i-play'); b.setAttribute('aria-label', p ? 'Jeda' : 'Putar'); }
  
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = p ? 'playing' : 'paused';
  position();
};
function position() { try { if (Deck.dur) navigator.mediaSession?.setPositionState?.({ duration: Deck.dur, playbackRate: st.sound.speed, position: Math.min(Deck.time, Deck.dur) }); } catch { /* opsional */ } }
if ('mediaSession' in navigator) for (const [k, f] of Object.entries({ play: toggle, pause: toggle, nexttrack: () => next(), previoustrack: prev, seekto: e => { Deck.time = e.seekTime; position(); }, seekbackward: () => { Deck.time -= 10; }, seekforward: () => { Deck.time += 10; } })) { try { navigator.mediaSession.setActionHandler(k, f); } catch { /* aksi tak dikenal */ } }

function showNow() {
  $('#flip').classList.remove('on'); const t = cur(); if (!t) { $('#title').textContent = 'Pita'; $('#artist').textContent = 'Pilih lagu untuk mulai'; $('#mini').hidden = true; return; }
  $('#mini').hidden = false;
  $('#title').textContent = $('#mt').textContent = t.title;
  $('#artist').textContent = [t.artist, t.album].filter(Boolean).join(', ') || 'Artis tidak diketahui'; $('#ma').textContent = t.artist || 'Artis tidak diketahui';
  $('#minicas').innerHTML = thumb(t); $('#fav').setAttribute('aria-pressed', !!t.fav);
  document.title = `${t.title}, Pita`;
  $('#shuffle').setAttribute('aria-pressed', st.shuffle);
  renderLyrics(); showAB();
  if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: t.album || '', artwork: [t.cover || t.demo ? { src: new URL(coverOf(t), location.href).href, sizes: '512x512', type: 'image/jpeg' } : { src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
}
function showRepeat() {
  const b = $('#repeat'); b.setAttribute('aria-pressed', st.repeat !== 'off'); b.querySelector('i').textContent = st.repeat === 'one' ? '1' : '';
  b.setAttribute('aria-label', 'Ulangi: ' + { off: 'mati', all: 'semua', one: 'satu lagu' }[st.repeat]);
}
function showAB() {
  const s = ab.a == null ? 'A–B' : ab.b == null ? 'Tandai B' : 'Lepas A–B';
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
  b.lastElementChild.textContent = !sleep.mode ? 'Tidur' : sleep.mode === 'end' ? 'Akhir lagu' : fmt(left / 1000);
  if (sleep.mode === 'time' && left <= 12000) { sleep.mode = 'fading'; Deck.fadeOut(Math.max(.1, left / 1000)); }
  if (sleep.mode === 'fading' && left <= 0) { Deck.pause(); sleep = { mode: null }; Deck.fadeReset(); tickSleep(); }
}
setInterval(() => sleep.mode && tickSleep(), 1000);

/* ---------- Bentuk gelombang ---------- */
const peakJobs = new Set();
async function peaksFor(t, blob) {
  if (typeof blob === 'string' || t.peaks || blob.size > 40e6 || peakJobs.has(t.id)) { drawWave(); return; }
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
  const t = cur(), ink = getComputedStyle($('#wave')).color, n = Math.max(20, Math.floor(w / 5)), f = frac(), D = Deck.dur || t?.dur || 1;
  c.fillStyle = ink;
  for (let i = 0; i < n; i++) {
    const v = t?.peaks ? t.peaks[Math.floor(i / n * t.peaks.length)] / 100 : .12, bh = Math.max(3, v * (h - 4));
    c.globalAlpha = (i + .5) / n <= f ? 1 : .22; c.fillRect(i * (w / n) + 1, (h - bh) / 2, 2, bh);
  }
  c.globalAlpha = 1;
  for (const x of [ab.a, ab.b]) if (x != null) { const px = x / D * w; c.beginPath(); c.moveTo(px - 6, 0); c.lineTo(px + 6, 0); c.lineTo(px, 10); c.fill(); c.fillRect(px - 1, 0, 2, h); }
}

/* ---------- Spektrum, bingkai, dan sentuhan ---------- */
const VIZ = ['Pita melayang', 'Batang nada', 'Polos'], B = 40, lv = new Float32Array(B); st.viz %= VIZ.length;
let fd, bass = 0, lt = 0, shownT = '';
function levels() {
  const an = Deck.analyser;
  if (!an) { // tanpa rantai efek: ikuti keras-lembut lagu dari bentuk gelombangnya
    const t = cur(), v = Deck.playing && t?.peaks ? t.peaks[Math.floor(frac() * t.peaks.length)] / 100 || 0 : 0, s = Deck.time * 9;
    for (let i = 0; i < B; i++) lv[i] += (v * (.75 - i / B * .45) * (.6 + .4 * Math.sin(s * (1 + i % 5 * .23) + i * 1.7)) - lv[i]) * .16;
    bass = lv[2]; return;
  }
  fd ??= new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(fd);
  const hz = Deck.rate / 2 / fd.length;
  for (let i = 0; i < B; i++) {
    const a = Math.floor(40 * 300 ** (i / B) / hz), b = Math.max(a + 1, Math.floor(40 * 300 ** ((i + 1) / B) / hz));
    let m = 0; for (let k = a; k < b; k++) m = Math.max(m, fd[k] || 0);
    const v = Math.min(1, (m / 255) ** 1.7 * (1 + i / B * .5)); lv[i] = v > lv[i] ? v : lv[i] * .9 + v * .1;
  }
  bass = bass * .7 + (lv[1] + lv[2] + lv[3] + lv[4]) / 4 * .3;
}
const drag = { mode: null, x: 0, spin: 0 };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - lt) / 1000); lt = now;
  const visible = document.body.dataset.view === 'putar' || document.body.classList.contains('stage') || innerWidth >= 900, p = Deck.playing;
  if (p) loopAB();
  const f = frac();
  if (visible) {
    levels();
    window.Scene?.update(dt, { frac: f, playing: p, speed: st.sound.speed, lv, bass: p ? bass : 0, spin: drag.spin || (loading ? 16 : 0), busy: loading || !!drag.mode });
    drag.spin *= .8; if (Math.abs(drag.spin) < .1) drag.spin = 0;
  }
  const t = seekTo ?? (loading ? 0 : Deck.dur ? Deck.time : st.time), k = `${Math.floor(t * 4)}|${cur()?.id}|${Deck.dur}|${loading}`;
  if (k !== lastWave) {
    lastWave = k; if (visible) drawWave();
    $('#t0').textContent = fmt(t); $('#t1').textContent = fmt(!loading && Deck.dur || cur()?.dur); $('#mbar').style.transform = `scaleX(${f})`;
    const s = $('#seek'); if (seekTo == null) s.value = f * 1000; s.setAttribute('aria-valuetext', `${fmt(t)} dari ${fmt(Deck.dur)}`);
    stepLyrics(t);
  }
}
const vizOff = () => { window.Scene?.mode(st.viz); };

/* Geser kaset untuk ganti lagu, putar gulungannya untuk maju-mundur, ketuk untuk putar/jeda. */
const bay = $('#bay');
bay.addEventListener('pointerdown', e => {
  if (!cur() || drag.mode) return;
  const h = window.Scene?.hit(e.clientX, e.clientY);
  Object.assign(drag, { sx: e.clientX, x: 0, moved: 0, id: e.pointerId, on: !!h || !window.Scene });
  if (h && h.reel != null && Deck.dur && !loading) { drag.mode = 'reel'; drag.cx = h.x; drag.cy = h.y; drag.sign = h.sign; drag.a = Math.atan2(e.clientY - h.y, e.clientX - h.x); seekTo = Deck.time; }
  else drag.mode = 'swipe';
  bay.setPointerCapture(e.pointerId);
});
bay.addEventListener('pointermove', e => {
  if (e.pointerId !== drag.id) return;
  if (drag.mode === 'reel') {
    const a = Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx); let d = a - drag.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    d *= drag.sign; drag.a = a; drag.moved += Math.abs(d); drag.spin = -d * 40; seekTo = Math.max(0, Math.min(Deck.dur - .2, seekTo - d / (2 * Math.PI) * 12));
  }
  if (drag.mode === 'swipe') { drag.x = e.clientX - drag.sx; drag.moved = Math.max(drag.moved, Math.abs(drag.x)); if (!calm.matches) window.Scene?.drag(drag.x); }
});
const drop = e => {
  if (e.pointerId !== drag.id || !drag.mode) return;
  const m = drag.mode, up = e.type === 'pointerup', tap = up && drag.moved < (m === 'reel' ? .06 : 6), x = drag.x; drag.mode = null; drag.x = 0;
  if (m === 'reel') { if (!tap && up && seekTo != null) Deck.time = seekTo; seekTo = null; }
  window.Scene?.drop();
  if (tap) { if (drag.on) toggle(); return; }
  if (m === 'swipe' && up && Math.abs(x) > Math.min(90, bay.offsetWidth * .2)) {
    if (x < 0 && nextPos() >= 0) next();
    else if (x > 0 && st.pos > 0) go(st.pos - 1, { dir: -1, play: Deck.playing });
  }
};
bay.addEventListener('pointerup', drop); bay.addEventListener('pointercancel', drop);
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
const row = (t, extra) => `<li data-id="${t.id}"><button class="row" data-act="open">${thumb(t)}<span><b>${esc(t.title)}</b><small>${esc(name(t))}</small></span><i class="eqz" aria-hidden="true"><u></u><u></u><u></u></i><time>${fmt(t.dur)}</time></button>${extra}</li>`;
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
  try { if (navigator.serviceWorker?.controller) s += ' Siap dipakai tanpa internet.'; } catch { /* diblokir */ }
  $('#foot').textContent = s;
}
const markCurrent = () => { const id = cur()?.id; $$('#list li,#queue li').forEach(l => l.classList.toggle('cur', l.parentNode.id === 'list' ? l.dataset.id === id : +l.dataset.i === st.pos)); };
function renderQueue() {
  clearTimeout(renderQueue.t); renderQueue.t = setTimeout(syncScene, 30);
  const from = Math.max(0, st.pos), a = st.queue.slice(from, from + 200);
  $('#queue').innerHTML = a.map((id, i) => { const t = lib.get(id); return t ? row(t, i ? `${i > 1 ? `<button class="ico" data-act="qup" aria-label="Naikkan">${icon('up')}</button>` : ''}<button class="ico" data-act="qdel" aria-label="Keluarkan dari antrean">${icon('x')}</button>` : '').replace('<li', `<li data-i="${from + i}"`) : ''; }).join('') || '<li class="empty">Antrean kosong. Putar lagu dari koleksi untuk mengisinya.</li>';
  markCurrent();
}

const EXT = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' };
const probe = blob => new Promise(ok => {
  const a = new Audio(), u = URL.createObjectURL(blob), end = v => { clearTimeout(k); a.removeAttribute('src'); URL.revokeObjectURL(u); ok(v); }, k = setTimeout(() => end(0), 4000);
  a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(null); a.src = u; a.load();
});
// Nama berkas dari kamera tidak berarti apa-apa sebagai judul: pakai tanggalnya.
const clipName = f => {
  const b = f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  return !b || /^(img|vid|mov|video|trim|rpreplay|screen ?recording|dji|pxl|[0-9a-f]{8}-)[\s\d.(-]*/i.test(b) && !/[a-z]{4,}\s+[a-z]{3,}/i.test(b) || /^[\d\s-]+$/.test(b) ? 'Video ' + new Date(f.lastModified || Date.now()).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : b;
};
let importing = false;
async function addFiles(files) {
  files = [...files]; if (importing) return toast('Masih menyimpan lagu sebelumnya');
  const ext = f => f.name.split('.').pop().toLowerCase(), base = f => f.name.replace(/\.[^.]+$/, '').toLowerCase();
  const lrc = new Map(files.filter(f => ext(f) === 'lrc').map(f => [base(f), f])), audio = files.filter(f => ext(f) !== 'lrc' && !/^(image|text)\//.test(f.type)); // nama tanpa ekstensi pun dicoba
  if (!audio.length && !lrc.size) return toast('Tidak ada berkas musik yang dikenali');
  importing = true; try { navigator.storage?.persist?.(); } catch { /* opsional */ }
  const bar = $('#prog'), bad = []; let ok = 0, clips = 0, dup = 0, full = false, temp = false; bar.hidden = false; tab('koleksi');
  for (const [i, f] of audio.entries()) {
    bar.firstElementChild.textContent = `Merekam ${i + 1} dari ${audio.length}: ${f.name}`; bar.querySelector('b').style.width = `${(i + 1) / audio.length * 100}%`;
    const src = `${f.name}|${f.size}`; if ([...lib.values()].some(t => t.src === src)) { dup++; continue; }
    try {
      let v = null;
      if (Video.is(f)) {
        const say = p => { bar.firstElementChild.textContent = `Mengambil audio dari ${f.name}: ${Math.round(p * 100)}%`; }; say(0);
        const sound = await Video.extract(f, say), pic = await Video.frame(f); v = { sound, look: pic ? await Tags.shrink(pic).catch(() => null) : null }; clips++;
      }
      const raw = await (v?.sound || f).arrayBuffer(), h = new Uint8Array(raw, 0, Math.min(12, raw.byteLength)), sig = String.fromCharCode(...h); // salin isinya: pegangan berkas di HP bisa kedaluwarsa
      const kind = /^ID3/.test(sig) || (h[0] === 255 && (h[1] & 224) === 224 && ext(f) !== 'aac') ? 'audio/mpeg' : /^fLaC/.test(sig) ? 'audio/flac' : /^RIFF/.test(sig) ? 'audio/wav' : /^OggS/.test(sig) ? 'audio/ogg' : sig.slice(4, 8) === 'ftyp' ? 'audio/mp4' : '';
      const blob = new Blob([raw], { type: v?.sound.type || kind || EXT[ext(f)] || f.type || 'audio/mpeg' }), dur = await probe(blob);
      if (dur == null && kind !== 'audio/mpeg') { bad.push(f.name); continue; }
      const g = v ? { title: clipName(f), artist: 'Dari video', ...v.look } : await Tags.read(f), l = lrc.get(base(f)), t = { id: uid(), src, title: g.title, artist: g.artist || '', album: g.album || '', cover: g.cover, tint: g.tint, lyrics: l ? await l.text() : g.lyrics || '', dur: dur || 0, plays: 0, fav: false, added: Date.now() + i, pal: hash(g.album || g.title) % PAL.length };
      if (await putBlob(t.id, blob)) await saveTrack(t); else temp = true; lib.set(t.id, t); ok++;
      if (st.mixes.some(m => m.id === st.mix)) st.mixes.find(m => m.id === st.mix).ids.push(t.id);
    } catch (e) { fault(f.name, e); if (e?.name === 'QuotaExceededError') { full = true; break; } bad.push(Video.is(f) ? `${f.name} (${e.message})` : f.name); }
  }
  if (!audio.length) for (const [b, f] of lrc) { const t = [...lib.values()].find(t => (t.src || '').toLowerCase().startsWith(b + '.') || t.title.toLowerCase() === b); if (t) { t.lyrics = await f.text(); saveTrack(t); ok++; } else bad.push(f.name); }
  importing = false; bar.hidden = true; save(); renderList(); renderLyrics();
  toast([ok && (audio.length ? clips === ok ? `Audio dari ${ok} video masuk koleksi` : `${ok} lagu masuk koleksi` : `${ok} lirik dipasang`), dup && `${dup} sudah ada`, bad.length && `${bad.length} gagal: ${bad.slice(0, 2).join(', ')}`, full && 'ruang penyimpanan penuh', temp && 'hanya tersimpan selama aplikasi ini terbuka'].filter(Boolean).join('. '));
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
  const t = cur(); sync = null; $('#syncbar').hidden = true; lyr = parse(t?.lyrics); lyrI = -1; $('#line').textContent = '';
  $('#syncb').hidden = !lyr.length;
  $('#lyr').innerHTML = lyr.map((l, i) => l.t == null ? `<p>${esc(l.x)}</p>` : `<button data-act="lyr" data-i="${i}">${esc(l.x) || '♪'}</button>`).join('') || `<p class="empty">${t ? 'Belum ada lirik untuk lagu ini. Ketuk “Ubah” untuk menempelkannya, atau tambahkan berkas .lrc yang namanya sama dengan lagunya.' : 'Putar lagu dulu untuk melihat liriknya.'}</p>`;
}
function stepLyrics(t) {
  if (sync || !lyr.length || lyr[0].t == null) return;
  let i = -1; while (i + 1 < lyr.length && lyr[i + 1].t <= t + .15) i++;
  if (i !== lyrI) { lyrI = i; focusLine(i); const l = $('#line'); l.textContent = lyr[i]?.x || ''; if (!calm.matches) l.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' }); }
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
    ['Ganti foto sampul', () => { photoFor = t; $('#photo').click(); }],
    ...(t.photo ? [['Hapus foto sampul', () => { delete t.cover; delete t.tint; delete t.photo; refresh(t); }]] : []),
    ['Ganti warna', () => { t.pal = t.tint ? 0 : ((t.pal ?? 0) + 1) % PAL.length; delete t.tint; saveTrack(t); renderList(); renderQueue(); showNow(); syncScene(); }],
    ['Ubah info lagu', () => form('Ubah info lagu', [['title', 'Judul', t.title], ['artist', 'Artis', t.artist], ['album', 'Album', t.album]], d => { Object.assign(t, d, { title: d.title.trim() || t.title }); saveTrack(t); renderList(); renderQueue(); showNow(); syncScene(); })],
    ['Hapus dari koleksi', () => remove(t), 'danger']
  ]);
}
let photoFor = null;
function refresh(t) { saveTrack(t); renderList(); renderQueue(); showNow(); syncScene(); }
$('#photo').addEventListener('change', async e => {
  const f = e.target.files[0], t = photoFor; e.target.value = ''; if (!f || !t) return;
  try { Object.assign(t, await Tags.shrink(f), { photo: true }); refresh(t); toast('Foto sampul dipasang'); }
  catch (err) { console.warn(err); toast('Foto ini tidak bisa dibuka. Coba JPG atau PNG'); }
});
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
function report() {
  let sw = '-'; try { sw = navigator.serviceWorker?.controller ? 'aktif' : 'belum'; } catch { sw = 'diblokir'; }
  return [`Pita 7, ${navigator.userAgent}`, `Tampilan 3D: ${!!window.Scene}, offline: ${sw}, lagu: ${lib.size}, sementara: ${mem.blobs.size}`, `Suara: ${JSON.stringify(Deck.info)}`, ...(faults.length ? faults : ['Tidak ada galat tercatat'])].join('\n');
}
let askInstall = null;
const act = {
  toggle, prev, next: () => next(),
  shuffle() { st.shuffle = !st.shuffle; const id = cur()?.id; if (st.shuffle) mixUp(id); else if (st.order) { st.queue = st.order; st.order = null; st.pos = st.queue.indexOf(id); } if (!id) st.pos = -1; $('#shuffle').setAttribute('aria-pressed', st.shuffle); save(); renderQueue(); toast(st.shuffle ? 'Urutan diacak' : 'Urutan kembali semula'); },
  repeat() { st.repeat = { off: 'all', all: 'one', one: 'off' }[st.repeat]; showRepeat(); save(); syncScene(); toast({ off: 'Ulangi mati', all: 'Ulangi semua', one: 'Ulangi lagu ini' }[st.repeat]); },
  fav() { if (cur()) like(cur()); },
  ab() { if (!Deck.dur) return toast('Putar lagu dulu'); if (ab.a == null) ab.a = Deck.time; else if (ab.b == null) { if (Deck.time - ab.a < 1) return toast('Titik B minimal 1 detik setelah A'); ab.b = Deck.time; } else ab = { a: null, b: null }; showAB(); },
  sleep() { choose('Hentikan musik setelah', [...[15, 30, 45, 60, 90].map(m => [`${m} menit`, () => setSleep(m)]), ['Lagu ini selesai', () => setSleep('end')], ...(sleep.mode ? [['Matikan timer', () => setSleep(null)]] : [])]); },
  flip() { if (!cur()) return; if (!window.Scene) return toast('Perangkat ini tidak mendukung tampilan 3D'); $('#flip').classList.toggle('on', !!Scene.flip()); },
  viz() { st.viz = (st.viz + 1) % VIZ.length; vizOff(); save(); toast('Latar: ' + VIZ[st.viz]); },
  look() {
    const obj = (k, l) => [l, () => { st.obj = k; save(); window.Scene?.kind(k); $('#flip').classList.remove('on'); }, st.obj === k ? 'on' : ''];
    choose('Tampilan', [obj('kartu', 'Kartu foto dan piringan'), obj('kaset', 'Kaset'), ...VIZ.map((v, i) => ['Latar: ' + v.toLowerCase(), () => { st.viz = i; vizOff(); save(); }, i === st.viz ? 'on' : ''])]);
  },
  stage() { const on = document.body.classList.toggle('stage'); lastWave = ''; if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); },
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
  copydiag() { const s = report(); (navigator.clipboard?.writeText(s) ?? Promise.reject()).then(() => toast('Tersalin'), () => { getSelection().selectAllChildren($('#diag')); toast('Tahan teksnya lalu pilih Salin'); }); },
  async install() { askInstall?.prompt(); askInstall = null; $('#install').hidden = true; }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act],[data-tab]'); if (!b) return; if (b.dataset.tab) tab(b.dataset.tab); else act[b.dataset.act](b); });
for (const k of ['touchend', 'click', 'keydown']) document.addEventListener(k, () => Deck.unlock(), { capture: true, passive: true });
document.addEventListener('keydown', e => {
  if (dlg.open || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input:not([type=checkbox]),textarea,select')) return;
  const vol = d => { st.sound.vol = Math.min(1, Math.max(0, +(st.sound.vol + d).toFixed(2))); Deck.apply(st.sound); renderSound(); save(); toast(`Volume ${Math.round(st.sound.vol * 100)}%`); };
  const k = { ' ': () => sync ? act.stamp() : toggle(), ArrowLeft: () => { Deck.time -= 5; }, ArrowRight: () => { Deck.time += 5; }, ArrowUp: () => vol(.05), ArrowDown: () => vol(-.05), n: act.next, p: prev, s: act.shuffle, r: act.repeat, l: act.fav, v: act.viz, b: act.flip, f: act.stage, Escape: () => document.body.classList.contains('stage') && act.stage() }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!k || (e.key === ' ' && e.target.matches('button,summary') && !sync)) return; e.preventDefault(); k();
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('stage')) { document.body.classList.remove('stage'); lastWave = ''; } });
$$('.pick').forEach(i => i.addEventListener('change', () => { const f = [...i.files]; if (f.length) addFiles(f).catch(e => { importing = false; $('#prog').hidden = true; fault('tambah', e); toast('Gagal menambah lagu: ' + (e?.message || e)); }).finally(() => { i.value = ''; }); }));
$('#report').addEventListener('toggle', () => { $('#diag').textContent = report(); });
$('#q').addEventListener('input', renderList);
$('#sort').addEventListener('change', e => { st.sort = e.target.value; save(); renderList(); });
let over = 0; const hasFiles = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { over++; $('#drop').hidden = false; } });
addEventListener('dragleave', e => { if (hasFiles(e) && --over <= 0) { over = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => hasFiles(e) && e.preventDefault());
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); over = 0; $('#drop').hidden = true; addFiles(e.dataTransfer.files); });
addEventListener('pagehide', () => { if (Deck.dur) st.time = Deck.time; save(); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); askInstall = e; $('#install').hidden = false; });
addEventListener('resize', () => { lastWave = ''; tab(document.body.dataset.view); });

/* ---------- Mulai ---------- */
(async () => {
  Deck.apply(st.sound);
  const all = await db('tracks', 'readonly', s => s ? s.getAll() : []).catch(() => []);
  all.forEach(t => lib.set(t.id, t));
  if (!st.seeded) { for (const t of DEMO) if (!lib.has(t.id)) { lib.set(t.id, { ...t }); saveTrack(lib.get(t.id)); } st.seeded = true; }
  const id = st.queue[st.pos]; st.queue = st.queue.filter(i => lib.has(i)); if (st.order) st.order = st.order.filter(i => lib.has(i)); st.pos = st.queue.indexOf(id);
  if (!cur()) { st.queue = shown().map(t => t.id).sort((a, b) => (b === 'demo-teras') - (a === 'demo-teras')); st.pos = st.queue.length ? 0 : -1; st.time = 0; }
  $('#shuffle').setAttribute('aria-pressed', st.shuffle);
  for (const f of [renderList, renderQueue, renderSound, showRepeat, vizOff, showNow, () => tab(innerWidth >= 900 ? 'koleksi' : 'putar'), syncScene]) try { f(); } catch (e) { fault('mulai', e); }
  requestAnimationFrame(frame);
  // Siapkan lagu yang tampil supaya ketukan pertama langsung bunyi.
  if (cur()) { const t = cur(); blobOf(t).then(b => { if (!token && !Deck.loaded) Deck.load(b, { play: false, at: st.time }); return peaksFor(t, b); }).catch(e => fault('siapkan', e)); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => foot(shown())).catch(e => console.warn('Mode offline tidak aktif:', e.message));
})();
}
