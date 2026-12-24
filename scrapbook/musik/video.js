/* Mengambil audio dari video di perangkat.
   MP4/MOV: jalur AAC disalin utuh ke berkas M4A baru (tanpa konversi, video dibaca sepotong-sepotong).
   Format lain: suaranya didekode browser lalu disimpan sebagai WAV. */
const Video = (() => {
  const bytes = async (f, a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer());
  const u16 = (d, o) => (d[o] << 8) | d[o + 1], u32 = (d, o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
  const name = (d, o) => String.fromCharCode(d[o], d[o + 1], d[o + 2], d[o + 3]);
  const silent = () => Object.assign(new Error('Video ini tidak punya suara'), { name: 'NoAudio' });

  function* boxes(d, a = 0, b = d.length) {
    while (a + 8 <= b) {
      let n = u32(d, a), h = 8;
      if (n === 1) { n = u32(d, a + 8) * 2 ** 32 + u32(d, a + 12); h = 16; } if (!n) n = b - a;
      if (n < h || a + n > b) return;
      yield { type: name(d, a + 4), start: a, body: a + h, end: a + n }; a += n;
    }
  }
  const find = (d, box, ...path) => path.reduce((p, t) => { if (!p) return; for (const x of boxes(d, p.body, p.end)) if (x.type === t) return x; }, box);

  const be = (...v) => { const o = new Uint8Array(v.length * 4), w = new DataView(o.buffer); v.forEach((x, i) => w.setUint32(i * 4, x)); return o; };
  const join = parts => { const o = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
  const box = (t, ...parts) => { const b = join(parts); return join([be(b.length + 8), Uint8Array.from(t, c => c.charCodeAt(0)), b]); };

  async function moov(file) {
    let o = 0;
    while (o + 8 <= file.size) {
      const h = await bytes(file, o, o + 16); let n = u32(h, 0), k = 8;
      if (n === 1) { n = u32(h, 8) * 2 ** 32 + u32(h, 12); k = 16; } if (!n) n = file.size - o;
      if (n < k) return; if (name(h, 4) === 'moov') return bytes(file, o + k, o + n);
      o += n;
    }
  }

  // Deskripsi AAC dari MP4 biasa maupun MOV iPhone (versi 1/2, esds di dalam "wave").
  function aac(d, stbl) {
    const sd = find(d, stbl, 'stsd'); if (!sd) return;
    const e = sd.body + 8; if (name(d, e + 4) !== 'mp4a') return;
    const ver = u16(d, e + 16), end = e + u32(d, e), kids = { body: e + (ver === 1 ? 52 : ver === 2 ? 72 : 36), end };
    const es = find(d, kids, 'esds') || find(d, kids, 'wave', 'esds'); if (!es) return;
    return { esds: d.slice(es.start, es.end), ch: ver < 2 ? u16(d, e + 24) || 2 : 2 };
  }

  async function remux(file, tick) {
    const d = await moov(file); if (!d) return null;
    let sounds = 0, pick;
    for (const t of boxes(d)) {
      if (t.type === 'mvex') return null; // MP4 terpotong-potong: serahkan ke dekoder
      if (t.type !== 'trak') continue;
      const md = find(d, t, 'mdia'), hd = find(d, md, 'hdlr'); if (!hd || name(d, hd.body + 8) !== 'soun') continue;
      sounds++; const stbl = find(d, md, 'minf', 'stbl'), a = stbl && aac(d, stbl);
      if (a && !pick) pick = { ...a, stbl, mdhd: find(d, md, 'mdhd') };
    }
    if (!sounds) throw silent();
    if (!pick) return null;

    const get = t => find(d, pick.stbl, t), sz = get('stsz'), sc = get('stsc'), co = get('stco') || get('co64'), tt = get('stts');
    if (!sz || !sc || !co || !tt) return null;
    const same = u32(d, sz.body + 4), N = u32(d, sz.body + 8), size = i => same || u32(d, sz.body + 12 + i * 4);
    if (!N) throw silent();
    const C = u32(d, co.body + 4), long = co.type === 'co64', runs = u32(d, sc.body + 4), chunks = [];
    for (let c = 0, r = 0, s = 0; c < C && s < N; c++) {
      while (r + 1 < runs && u32(d, sc.body + 8 + (r + 1) * 12) <= c + 1) r++;
      const at = long ? u32(d, co.body + 8 + c * 8) * 2 ** 32 + u32(d, co.body + 12 + c * 8) : u32(d, co.body + 8 + c * 4);
      let len = 0; for (let k = u32(d, sc.body + 12 + r * 12); k-- > 0 && s < N;) len += size(s++);
      chunks.push({ at, len });
    }
    const total = chunks.reduce((s, c) => s + c.len, 0), data = new Uint8Array(total);
    for (let i = 0, out = 0; i < chunks.length;) { // jendela 8 MB: video besar tidak dimuat utuh ke memori
      const a = chunks[i].at, win = await bytes(file, a, a + Math.max(8 << 20, chunks[i].len));
      do {
        const c = chunks[i], p = c.at - a; if (p < 0 || p + c.len > win.length) break;
        data.set(win.subarray(p, p + c.len), out); out += c.len; i++;
      } while (i < chunks.length);
      if (i < chunks.length && chunks[i].at === a) throw new Error('Berkas video terpotong');
      tick?.(i / chunks.length);
    }

    const m = pick.mdhd, v1 = d[m.body], scale = u32(d, m.body + (v1 ? 20 : 12)), dur = v1 ? u32(d, m.body + 24) * 2 ** 32 + u32(d, m.body + 28) : u32(d, m.body + 16);
    const PER = 40, K = Math.ceil(N / PER), rest = N - (K - 1) * PER, starts = []; { let p = 0; for (let i = 0; i < N; i++) { if (i % PER === 0) starts.push(p); p += size(i); } }
    const unity = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000], ms = Math.round(dur / scale * 1000), raw = b => d.slice(b.start, b.end);
    const entry = box('mp4a', be(0, 1, 0, 0), new Uint8Array([0, pick.ch, 0, 16]), be(0, Math.min(scale, 65535) * 65536), pick.esds);
    const ftyp = box('ftyp', new TextEncoder().encode('M4A '), be(0), new TextEncoder().encode('M4A mp42isom'));
    const head = base => box('moov',
      box('mvhd', be(0, 0, 0, 1000, ms, 0x10000), be(0x01000000, 0, 0), be(...unity), be(0, 0, 0, 0, 0, 0, 2)),
      box('trak', box('tkhd', be(7, 0, 0, 1, 0, ms, 0, 0, 0, 0x01000000), be(...unity), be(0, 0)),
        box('mdia', box('mdhd', be(0, 0, 0, scale, dur, 0x55c40000)), box('hdlr', be(0, 0), new TextEncoder().encode('soun'), be(0, 0, 0), new Uint8Array(1)),
          box('minf', box('smhd', be(0, 0)), box('dinf', box('dref', be(0, 1), box('url ', be(1)))),
            box('stbl', box('stsd', be(0, 1), entry), raw(tt), K > 1 && rest !== PER ? box('stsc', be(0, 2, 1, PER, 1, K, rest, 1)) : box('stsc', be(0, 1, 1, K > 1 ? PER : N, 1)), raw(sz), box('stco', be(0, K), be(...starts.map(p => p + base))))))));
    const base = ftyp.length + head(0).length + 8;
    return new Blob([ftyp, head(base), be(total + 8), new TextEncoder().encode('mdat'), data], { type: 'audio/mp4' });
  }

  async function decode(file) {
    if (file.size > 250e6) throw new Error('Format video ini hanya bisa sampai 250 MB');
    let b; try { b = await new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 44100).decodeAudioData(await file.arrayBuffer()); }
    catch { throw new Error('Suara video tidak bisa dibaca (tidak ada, atau formatnya tidak didukung)'); }
    const L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L, n = L.length, h = new DataView(new ArrayBuffer(44)), pcm = new Int16Array(n * 2), rate = b.sampleRate;
    [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']].forEach(([o, s]) => { for (let i = 0; i < 4; i++) h.setUint8(o + i, s.charCodeAt(i)); });
    h.setUint32(4, 36 + n * 4, true); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true); h.setUint32(24, rate, true); h.setUint32(28, rate * 4, true); h.setUint16(32, 4, true); h.setUint16(34, 16, true); h.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    return new Blob([h, pcm], { type: 'audio/wav' });
  }

  async function extract(file, tick) {
    if (name(await bytes(file, 0, 12), 4) === 'ftyp' || /\.(mp4|mov|m4v)$/i.test(file.name)) {
      try { const b = await remux(file, tick); if (b) return b; } catch (e) { if (e.name === 'NoAudio') throw e; console.warn('Salin langsung gagal, mencoba dekode:', e.message); }
    }
    return decode(file);
  }

  // Satu gambar dari video untuk foto sampul; gagal pun tidak apa-apa.
  const frame = file => new Promise(ok => {
    const v = document.createElement('video'), u = URL.createObjectURL(file), end = r => { clearTimeout(k); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); ok(r); }, k = setTimeout(() => end(null), 6000);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onerror = () => end(null);
    v.onloadeddata = () => { v.currentTime = Math.min(2, (v.duration || 0) * .2) || .01; };
    v.onseeked = () => { try { const c = document.createElement('canvas'), s = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * s; c.height = v.videoHeight * s; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); c.toBlob(end, 'image/jpeg', .9); } catch { end(null); } };
    v.src = u; v.load();
  });
  const is = f => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(f.name);
  return { is, extract, frame };
})();
