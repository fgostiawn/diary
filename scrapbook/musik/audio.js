/* Mesin suara. Lagu selalu diputar oleh <audio> biasa; rantai efek (EQ, pita, gema, karaoke) baru
   disambungkan setelah AudioContext benar-benar hidup, supaya perangkat yang menolaknya tetap berbunyi. */
const Deck = (() => {
  const BANDS = [60, 150, 400, 1000, 2400, 6000, 10000, 15000];
  // Di iPhone/iPad, suara lewat Web Audio bisa bisu dan mati saat layar terkunci: pakai hanya kalau efek dinyalakan.
  const APPLE = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const els = [], srcs = [null, null], urls = [null, null], ready = [false, false], vols = [1, 1], ramps = [0, 0], stopTimers = [0, 0];
  let ctx, n = {}, cur = 0, wired = false, noFx = false, opts = {}, wantPlay = false, master = 1, canVol = true;
  const on = { ended() {}, time() {}, state() {}, error() {}, blocked() {}, slow() {} };
  try { const a = new Audio(); a.volume = .5; canVol = a.volume === .5; } catch { canVol = false; }

  function make(i) {
    const e = els[i] = new Audio(); e.preload = 'auto'; e.setAttribute('playsinline', '');
    const mine = f => () => e === els[cur] && urls[cur] && f();
    e.addEventListener('ended', mine(() => on.ended())); e.addEventListener('timeupdate', mine(() => on.time()));
    for (const k of ['play', 'pause', 'loadedmetadata']) e.addEventListener(k, mine(() => { hiss(); on.state(); }));
    e.addEventListener('error', mine(() => { if (e.error && wantPlay) { wantPlay = false; on.state(); on.error(e.error); } }));
    rate(e);
  }
  const rate = e => { e.preservesPitch = e.webkitPreservesPitch = !!opts.pitch; e.playbackRate = e.defaultPlaybackRate = opts.speed || 1; };
  const fancy = () => !!opts.eq && (opts.eq.some(Boolean) || opts.tape > 0 || opts.room > 0 || opts.karaoke);
  const setVol = i => { if (canVol) els[i].volume = wired ? 1 : Math.max(0, Math.min(1, vols[i] * master * (opts.vol ?? 1) ** 1.6)); };

  function build() {
    if (ctx || noFx || (APPLE && !fancy())) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* hanya Safari */ }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
    const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const F = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    n.slot = [G(0), G(0)];
    const bus = G(1); n.slot.forEach(g => g.connect(bus));

    // Karaoke: kiri dikurangi kanan membuang suara di tengah; bas mono dikembalikan.
    n.dry = G(1); n.kar = G(0); const mix = G(1);
    const sp = ctx.createChannelSplitter(2), inv = G(-1), side = G(.8), low = F('lowpass', 160), mono = G(.5);
    bus.connect(n.dry).connect(mix);
    bus.connect(sp); sp.connect(side, 0); sp.connect(inv, 1); inv.connect(side); side.connect(n.kar);
    sp.connect(mono, 0); sp.connect(mono, 1); mono.connect(low).connect(n.kar); n.kar.connect(mix);

    n.pre = G(1); mix.connect(n.pre);
    let last = n.pre;
    n.eq = BANDS.map((f, i) => { const b = F(i === 0 ? 'lowshelf' : i === BANDS.length - 1 ? 'highshelf' : 'peaking', f, 1); last.connect(b); return last = b; });

    // Rasa pita: goyangan nada (wow), nada tinggi meredup, dan desis halus.
    n.tone = F('lowpass', 20000, .5); n.delay = ctx.createDelay(.1); n.delay.delayTime.value = .012;
    n.wow = G(0); n.flut = G(0);
    for (const [f, g] of [[.7, n.wow], [6.3, n.flut]]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(g).connect(n.delay.delayTime); o.start(); }
    last.connect(n.tone).connect(n.delay);
    const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate), hb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2.6; }
    const hd = hb.getChannelData(0); for (let i = 0; i < hd.length; i++) hd[i] = Math.random() * 2 - 1;
    const conv = ctx.createConvolver(); conv.buffer = ir; n.wet = G(0);
    n.out = G(1); n.delay.connect(n.out); n.delay.connect(n.wet).connect(conv).connect(n.out);
    const hs = ctx.createBufferSource(); hs.buffer = hb; hs.loop = true; n.hiss = G(0); hs.connect(F('highpass', 3000)).connect(n.hiss).connect(n.out); hs.start();

    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 2; lim.ratio.value = 16; lim.attack.value = .003; lim.release.value = .2;
    n.an = ctx.createAnalyser(); n.an.fftSize = 2048; n.an.smoothingTimeConstant = .78;
    n.fade = G(1); n.vol = G(1);
    n.out.connect(lim).connect(n.an); lim.connect(n.fade).connect(n.vol).connect(ctx.destination);
    apply(opts);
  }
  // Pindahkan suara ke rantai efek hanya bila AudioContext sudah berjalan.
  function wire() {
    if (wired || !ctx || ctx.state !== 'running') return;
    try { els.forEach((e, i) => { ctx.createMediaElementSource(e).connect(n.slot[i]); n.slot[i].gain.value = i === cur ? 1 : 0; }); wired = true; els.forEach((e, i) => setVol(i)); }
    catch (err) { console.warn('Efek suara tidak bisa dipakai:', err.message); unwire(); }
  }
  // Rantai efek macet: kembali ke pemutar polos di posisi yang sama.
  function unwire() {
    noFx = true; wired = false; const at = els[cur].currentTime, go = wantPlay;
    els.forEach(e => { e.pause(); e.removeAttribute('src'); }); [0, 1].forEach(i => { make(i); ready[i] = false; });
    try { ctx?.close(); } catch { /* sudah tertutup */ } ctx = null; n = {}; vols[cur] = 1; setVol(cur);
    if (srcs[cur]) { els[cur].src = srcs[cur]; seekWhenReady(els[cur], at); if (go) start(); }
  }
  function wake() {
    build(); if (!ctx) return;
    if (ctx.state === 'running') return wire();
    ctx.onstatechange = wire; try { ctx.resume()?.catch?.(() => {}); } catch { /* dicoba lagi pada sentuhan berikutnya */ }
  }
  const to = (p, v, t = .04) => p.setTargetAtTime(v, ctx.currentTime, t);

  function apply(o) {
    opts = o;
    els.forEach((e, i) => { rate(e); setVol(i); });
    if (!ctx) return;
    o.eq.forEach((g, i) => to(n.eq[i].gain, g));
    to(n.pre.gain, 10 ** (-Math.max(0, ...o.eq) * .5 / 20));
    to(n.tone.frequency, o.tape ? 15000 * (1 - o.tape * .72) : 20000); to(n.wow.gain, o.tape * .0022); to(n.flut.gain, o.tape * .00012);
    hiss(); to(n.wet.gain, o.room * .16); to(n.vol.gain, o.vol ** 1.6);
    to(n.dry.gain, o.karaoke ? 0 : 1); to(n.kar.gain, o.karaoke ? 1 : 0);
  }
  const hiss = () => ctx && to(n.hiss.gain, els[cur].paused ? 0 : (opts.tape || 0) * .006, .2);

  // Peramban seluler hanya mengizinkan suara dari sentuhan; diulang sampai kedua pemutar benar-benar diizinkan.
  const SILENT = 'data:audio/wav;base64,' + btoa('RIFF\xC4\x0F\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1F\0\0\x80\x3E\0\0\x02\0\x10\0data\xA0\x0F\0\0' + '\0'.repeat(4000)); // 0,25 detik hening
  function unlock() {
    wake();
    els.forEach((e, i) => { if (ready[i] || urls[i]) return; e.src = SILENT; e.play().then(() => { ready[i] = true; }, () => {}); });
  }

  function fadeSlot(i, v, sec) {
    clearInterval(ramps[i]);
    if (wired) {
      const g = n.slot[i].gain, t = ctx.currentTime; vols[i] = v;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + Math.max(.02, sec)); return;
    }
    if (sec < .1 || !canVol) { vols[i] = v; setVol(i); return; }
    const a = vols[i], t0 = performance.now();
    ramps[i] = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / sec / 1000); vols[i] = a + (v - a) * k; setVol(i); if (k === 1) clearInterval(ramps[i]); }, 40);
  }
  function seekWhenReady(e, at) { if (at > 0) e.addEventListener('loadedmetadata', () => { if (at < e.duration - 1) e.currentTime = at; }, { once: true }); }

  // src: Blob, atau alamat berkas bila isinya tidak bisa diambil.
  function load(src, { play = true, at = 0, fade = .25 } = {}) {
    if (!canVol && !wired) fade = .02;
    const old = cur, i = 1 - cur, e = els[i];
    clearTimeout(stopTimers[i]); e.pause();
    if (urls[i]?.startsWith('blob:')) URL.revokeObjectURL(urls[i]);
    srcs[i] = urls[i] = typeof src === 'string' ? src : URL.createObjectURL(src);
    cur = i; wantPlay = play; e.src = urls[i]; rate(e); seekWhenReady(e, at);
    if (!play) e.load();
    fadeSlot(old, 0, fade); fadeSlot(i, 1, play ? fade : 0);
    stopTimers[old] = setTimeout(() => els[old].pause(), fade * 1000 + 60);
    return play ? start() : on.state();
  }
  let watch, dim;
  async function start() {
    wantPlay = true; const e = els[cur];
    const p = e.play(); wake(); fadeSlot(cur, 1, .05); // play() dulu, selagi masih di dalam sentuhan
    clearTimeout(watch); const t0 = e.currentTime; let z = 0, tries = 0;
    watch = setTimeout(function look() {
      if (!wantPlay || e !== els[cur]) return;
      const moving = Math.abs(e.currentTime - t0) > .3;
      if (wired) {
        const b = new Uint8Array(256); n.an.getByteTimeDomainData(b);
        if (ctx.state !== 'running' || (!moving && tries > 3)) return unwire();
        if (moving && b.every(v => v === 128) && ++z > 4 && !fancy()) return unwire(); // jalan tapi bisu
      }
      if (++tries < 8) watch = setTimeout(look, 1000);
      else if (!moving) on.slow();
    }, 1500);
    try { await p; ready[cur] = true; on.state(); return true; }
    catch (err) {
      if (err.name === 'AbortError' || e !== els[cur]) return false;
      wantPlay = false; on.state();
      if (err.name === 'NotAllowedError') on.blocked(); else if (!e.error) on.error(err); // selain itu sudah dilaporkan peristiwa 'error'
      return false;
    }
  }
  function pause() { wantPlay = false; clearTimeout(watch); els.forEach(e => e.pause()); on.state(); }
  make(0); make(1);

  return {
    BANDS, on, apply, unlock, load, pause, play: start,
    get fades() { return wired || canVol; },
    get info() { return { konteks: ctx?.state || 'tidak dipakai', efek: wired, efekMati: noFx, volume: canVol, izin: ready.join(), media: els[cur].readyState + '/' + els[cur].networkState + '/' + (els[cur].error?.code || 0) }; },
    get playing() { return wantPlay && !els[cur].ended; },
    get time() { return els[cur].currentTime || 0; },
    set time(v) { if (urls[cur] && isFinite(v)) els[cur].currentTime = Math.max(0, Math.min(v, (els[cur].duration || v) - .05)); },
    get dur() { return isFinite(els[cur].duration) && urls[cur] ? els[cur].duration : 0; },
    get loaded() { return !!urls[cur]; },
    get analyser() { return wired ? n.an : null; },
    get rate() { return ctx ? ctx.sampleRate : 48000; },
    fadeOut(sec) {
      if (wired) { const g = n.fade.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + sec); return; }
      const t0 = performance.now(); clearInterval(dim); dim = setInterval(() => { master = Math.max(0, 1 - (performance.now() - t0) / sec / 1000); setVol(cur); if (!master) clearInterval(dim); }, 100);
    },
    fadeReset() { clearInterval(dim); master = 1; setVol(cur); if (n.fade) { n.fade.gain.cancelScheduledValues(0); n.fade.gain.value = 1; } }
  };
})();
