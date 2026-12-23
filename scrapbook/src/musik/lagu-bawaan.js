/* Komposisi empat lagu bawaan Pita. Dijalankan lewat buat-lagu.js untuk menghasilkan musik/lagu/*.mp3; tidak ikut dimuat aplikasi. */
const Demo = (() => {
  const RATE = 32000;
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  // Melodi ditulis per ketukan 1/8: angka = nada MIDI, 0 = diam.
  const SONGS = {
    teras: {
      bpm: 76, bars: 20, swing: .16, drums: 'lofi', chord: 'ep', lead: 'pluck', bass: 'sine', noise: .006,
      chords: [[53,60,64,67],[52,59,62,67],[50,57,60,65],[55,59,62,65]],
      melody: [[72,0,76,0,79,0,76,74],[0,71,0,74,0,0,67,0],[69,0,72,0,77,0,76,72],[74,0,0,71,0,0,0,0]]
    },
    kota: {
      bpm: 104, bars: 28, swing: 0, drums: 'synth', chord: 'pad', lead: 'saw', bass: 'pulse', noise: 0,
      chords: [[57,60,64],[53,57,60],[48,55,64],[55,59,62]],
      melody: [[76,0,0,72,0,0,69,0],[72,0,0,69,0,0,65,0],[67,0,72,0,76,0,79,0],[74,0,0,71,0,74,0,0]]
    },
    hujan: {
      bpm: 63, bars: 16, swing: 0, drums: '', chord: 'pad', lead: 'bell', bass: 'sine', noise: .03,
      chords: [[50,57,62,66],[47,54,62,66],[43,55,59,66],[45,57,61,64]],
      melody: [[78,0,0,81,0,0,86,0],[85,0,0,81,0,0,0,78],[79,0,83,0,0,86,0,0],[85,0,0,0,81,0,76,0]]
    },
    layang: {
      bpm: 120, bars: 32, swing: 0, drums: 'house', chord: 'stab', lead: 'square', bass: 'off', noise: 0,
      chords: [[60,64,67,71],[57,60,64,67],[53,57,60,64],[55,59,62,65]],
      melody: [[79,0,76,79,0,84,0,83],[0,79,0,76,0,72,74,76],[77,0,76,77,0,81,0,79],[0,74,0,79,0,83,0,0]]
    }
  };
  async function render(id) {
    const s = SONGS[id], beat = 60 / s.bpm, eighth = beat / 2, len = s.bars * 4 * beat + 2;
    const c = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE);
    const out = c.createGain(), wet = c.createGain(), rev = c.createConvolver();
    out.connect(c.destination); wet.gain.value = .32; wet.connect(rev).connect(out);
    const nb = c.createBuffer(1, RATE * 2, RATE), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, RATE * 2, RATE);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
    rev.buffer = ir;

    function tone(t, m, dur, type, vol, o = {}) {
      const g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(), a = o.a ?? .005, r = o.r ?? .1;
      f.type = 'lowpass'; f.frequency.setValueAtTime(o.f ?? 6000, t);
      if (o.fe) f.frequency.exponentialRampToValueAtTime(o.fe, t + dur);
      p.pan.value = o.pan ?? 0;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
      if (o.pluck) g.gain.exponentialRampToValueAtTime(.0008, t + dur);
      else { g.gain.setValueAtTime(vol, Math.max(t + a, t + dur - r)); g.gain.linearRampToValueAtTime(0, t + dur); }
      for (const d of o.det ?? [0]) {
        const os = c.createOscillator(); os.type = type; os.frequency.value = hz(m); os.detune.value = d;
        os.connect(f); os.start(t); os.stop(t + dur + .02);
      }
      f.connect(g).connect(p); p.connect(out); if (o.wet !== 0) p.connect(wet);
    }
    function hit(t, dur, type, freq, vol, send) {
      const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      n.buffer = nb; f.type = type; f.frequency.value = freq;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
      n.connect(f).connect(g).connect(out); if (send) g.connect(wet);
      n.start(t, Math.random()); n.stop(t + dur);
    }
    function kick(t, vol) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(44, t + .11);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .3);
      o.connect(g).connect(out); o.start(t); o.stop(t + .31);
    }
    const snare = (t, v) => { hit(t, .18, 'highpass', 1400, v, true); tone(t, 55, .1, 'triangle', v * .7, { pluck: 1, wet: 0 }); };

    if (s.noise) {
      const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      n.buffer = nb; n.loop = true; f.type = 'lowpass'; f.frequency.value = s.drums ? 5000 : 1500; g.gain.value = s.noise;
      n.connect(f).connect(g).connect(out); n.start(0);
      for (let t = 0; t < len; t += s.drums ? .37 : .09) if (Math.random() < .6) hit(t + Math.random() * .08, .02 + Math.random() * .03, 'bandpass', 2000 + Math.random() * 4000, s.noise * 2.2, true);
    }

    for (let b = 0; b < s.bars; b++) {
      const t0 = b * 4 * beat, ch = s.chords[b % 4], root = ch[0], last = b >= s.bars - 2;
      const hasDrums = s.drums && b >= 2 && !last, hasLead = b >= 4 && b % 16 < 12 && !last;
      const at = i => t0 + i * eighth + (i % 2 ? s.swing * eighth : 0);
      if (s.chord === 'ep') for (const [d, l] of [[0, 3], [3, 2], [5, 3]]) ch.forEach((n, i) => {
        tone(at(d) + i * .012, n, l * eighth * 1.6, 'triangle', .07, { pluck: 1, f: 1500, pan: i * .2 - .3 });
        tone(at(d) + i * .012, n + 12, .35, 'sine', .028, { pluck: 1 });
      });
      if (s.chord === 'pad') ch.forEach((n, i) => tone(t0, n, 4 * beat + .3, 'sawtooth', .038, { a: s.drums ? .15 : 1.1, r: .5, det: [-8, 7], f: s.drums ? 700 : 480, fe: s.drums ? 2000 : 1100, pan: i * .35 - .45 }));
      if (s.chord === 'stab') for (const d of [0, 3, 6]) ch.forEach((n, i) => tone(at(d), n, .28, 'sawtooth', .05, { pluck: 1, f: 3200, fe: 500, det: [-6, 6], pan: i * .3 - .45 }));
      const low = root > 52 ? root - 24 : root - 12;
      if (s.bass === 'sine') { tone(t0, low, 1.8 * beat, 'triangle', .26, { f: 400, wet: 0 }); if (s.drums) tone(at(5), low + 7, beat, 'triangle', .2, { f: 400, wet: 0 }); }
      if (s.bass === 'pulse') for (let i = 0; i < 8; i++) tone(at(i), low + (i % 4 === 3 ? 12 : 0), eighth * .9, 'sawtooth', .13, { f: 750, fe: 180, wet: 0 });
      if (s.bass === 'off') for (let i = 1; i < 8; i += 2) tone(at(i), low, eighth * .85, 'square', .11, { f: 600, fe: 200, wet: 0 });
      if (hasDrums) for (let i = 0; i < 8; i++) {
        const t = at(i);
        if (s.drums === 'lofi') { if (i === 0 || i === 5) kick(t, .5); if (i === 2 || i === 6) snare(t, .13); hit(t, .04, 'highpass', 7000, i % 2 ? .03 : .05); }
        if (s.drums === 'synth') { if (i % 4 === 0 || i === 3) kick(t, .5); if (i === 2 || i === 6) snare(t, .22); hit(t, .03, 'highpass', 8000, .05); }
        if (s.drums === 'house') { if (i % 2 === 0) kick(t, .55); else hit(t, .11, 'highpass', 7000, .1); if (i === 2 || i === 6) hit(t, .14, 'bandpass', 1500, .28, true); hit(t + eighth / 2, .03, 'highpass', 9000, .04); }
      }
      if (hasLead || (!s.drums && !last)) s.melody[b % 4].forEach((n, i) => {
        if (!n) return;
        const t = at(i), pan = i % 2 ? .3 : -.3;
        const note = b % 8 > 5 && i > 3 ? ch[i % ch.length] + 12 : n; // variasi kecil di akhir frasa
        if (s.lead === 'pluck') tone(t, note, .7, 'triangle', .13, { pluck: 1, f: 2600, pan });
        if (s.lead === 'saw') tone(t, note, eighth * 2.4, 'sawtooth', .06, { a: .02, r: .15, det: [-5, 5], f: 2600, pan });
        if (s.lead === 'square') tone(t, note, .3, 'square', .06, { pluck: 1, f: 4000, pan });
        if (s.lead === 'bell') { tone(t, note, 2.6, 'sine', .1, { pluck: 1, pan }); tone(t, note + 19, 1.1, 'sine', .025, { pluck: 1, pan }); }
      });
    }
    return wav(await c.startRendering());
  }

  function wav(buf) {
    const L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length, v = new DataView(new ArrayBuffer(44 + n * 4));
    const str = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 4, true);
    v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 4, true);
    let peak = .01; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const k = .86 / peak, end = RATE * 1.5;
    for (let i = 0; i < n; i++) { const g = k * 32767 * Math.min(1, (n - i) / end); v.setInt16(44 + i * 4, L[i] * g, true); v.setInt16(46 + i * 4, R[i] * g, true); }
    return new Blob([v], { type: 'audio/wav' });
  }
  return { SONGS, render };
})();
