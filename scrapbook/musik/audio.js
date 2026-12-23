/* Mesin suara: dua pemutar bergantian (untuk crossfade) lewat rantai EQ, efek pita, gema, dan karaoke. */
const Deck = (() => {
  const BANDS = [60, 150, 400, 1000, 2400, 6000, 10000, 15000];
  const els = [0, 1].map(() => { const a = new Audio(); a.preload = 'auto'; a.preservesPitch = true; return a; });
  const urls = [null, null], stopTimers = [0, 0];
  let ctx, n = {}, cur = 0, unlocked = false, opts = {}, wantPlay = false;
  const on = { ended() {}, time() {}, state() {}, error() {} };

  function build() {
    if (ctx) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* hanya Safari */ }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
    const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const F = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    n.slot = els.map(e => { const g = G(0); ctx.createMediaElementSource(e).connect(g); return g; });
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
  const to = (p, v, t = .04) => p.setTargetAtTime(v, ctx.currentTime, t);

  function apply(o) {
    opts = o;
    for (const e of els) { e.preservesPitch = e.webkitPreservesPitch = !!o.pitch; e.playbackRate = e.defaultPlaybackRate = o.speed || 1; }
    if (!ctx) return;
    o.eq.forEach((g, i) => to(n.eq[i].gain, g));
    to(n.pre.gain, 10 ** (-Math.max(0, ...o.eq) * .5 / 20));
    to(n.tone.frequency, o.tape ? 15000 * (1 - o.tape * .72) : 20000); to(n.wow.gain, o.tape * .0022); to(n.flut.gain, o.tape * .00012);
    hiss(); to(n.wet.gain, o.room * .16); to(n.vol.gain, o.vol ** 1.6);
    to(n.dry.gain, o.karaoke ? 0 : 1); to(n.kar.gain, o.karaoke ? 1 : 0);
  }
  const hiss = () => ctx && to(n.hiss.gain, els[cur].paused ? 0 : (opts.tape || 0) * .006, .2);

  // Peramban seluler hanya mengizinkan suara setelah sentuhan pertama.
  function unlock() {
    build(); if (ctx.state !== 'running') ctx.resume();
    if (unlocked) return; unlocked = true;
    const silent = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
    els.forEach(e => { if (!e.src) { e.src = silent; e.play().catch(() => {}); } });
  }

  function fadeSlot(i, v, sec) {
    if (!ctx) return;
    const g = n.slot[i].gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + Math.max(.02, sec));
  }

  function load(blob, { play = true, at = 0, fade = .25 } = {}) {
    const old = cur, i = 1 - cur, e = els[i];
    clearTimeout(stopTimers[i]); e.pause();
    if (urls[i]) URL.revokeObjectURL(urls[i]);
    e.src = urls[i] = URL.createObjectURL(blob);
    e.playbackRate = opts.speed || 1;
    if (at) e.addEventListener('loadedmetadata', () => { if (at < e.duration - 1) e.currentTime = at; }, { once: true });
    cur = i; wantPlay = play;
    fadeSlot(old, 0, fade); fadeSlot(i, 1, play ? fade : 0);
    stopTimers[old] = setTimeout(() => els[old].pause(), fade * 1000 + 60);
    return play ? start() : on.state();
  }
  async function start() {
    build(); wantPlay = true; if (ctx.state !== 'running') ctx.resume();
    fadeSlot(cur, 1, .05);
    const e = els[cur];
    try { await e.play(); return true; }
    catch (err) { if (err.name !== 'AbortError' && e === els[cur]) { wantPlay = false; on.state(); if (err.name !== 'NotAllowedError') on.error(err); } return false; }
  }
  function pause() { wantPlay = false; els.forEach(e => e.pause()); on.state(); }

  els.forEach((e, i) => {
    const mine = f => () => i === cur && f();
    e.addEventListener('ended', mine(() => { if (urls[i]) on.ended(); }));
    e.addEventListener('timeupdate', mine(() => on.time()));
    for (const k of ['play', 'pause', 'loadedmetadata']) e.addEventListener(k, mine(() => { hiss(); on.state(); }));
  });

  return {
    BANDS, on, apply, unlock, load, pause, play: start,
    get playing() { return wantPlay && !els[cur].ended; },
    get time() { return els[cur].currentTime || 0; },
    set time(v) { if (urls[cur] && isFinite(v)) els[cur].currentTime = Math.max(0, Math.min(v, (els[cur].duration || v) - .05)); },
    get dur() { return isFinite(els[cur].duration) && urls[cur] ? els[cur].duration : 0; },
    get loaded() { return !!urls[cur]; },
    get analyser() { return n.an; },
    get rate() { return ctx ? ctx.sampleRate : 48000; },
    fadeOut(sec) { if (ctx) { const g = n.fade.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + sec); } },
    fadeReset() { if (ctx) { n.fade.gain.cancelScheduledValues(0); n.fade.gain.value = 1; } }
  };
})();
