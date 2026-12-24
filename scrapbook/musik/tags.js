/* Pembaca info lagu (judul, artis, album, sampul, lirik) untuk MP3 (ID3v2), FLAC, dan M4A. */
const Tags = (() => {
  const bytes = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
  const ascii = (d, o, n) => String.fromCharCode(...d.subarray(o, o + n));
  const u32 = (d, o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
  const syncsafe = (d, o) => (d[o] << 21) | (d[o + 1] << 14) | (d[o + 2] << 7) | d[o + 3];
  const utf8 = d => new TextDecoder().decode(d);
  const MAX = 24 * 1048576;

  function text(d, enc) {
    let e = 'windows-1252';
    if (enc === 1) { e = d[0] === 0xFE && d[1] === 0xFF ? 'utf-16be' : 'utf-16le'; }
    if (enc === 2) e = 'utf-16be';
    if (enc === 3) e = 'utf-8';
    return new TextDecoder(e).decode(d).replace(/^\uFEFF/, '');
  }
  // Posisi setelah teks berakhiran nol.
  function skipz(d, o, enc) {
    if (enc === 1 || enc === 2) { while (o + 1 < d.length && (d[o] || d[o + 1])) o += 2; return o + 2; }
    while (o < d.length && d[o]) o++; return o + 1;
  }

  async function id3(file) {
    const h = await bytes(file, 0, 10), ver = h[3], size = syncsafe(h, 6);
    let d = await bytes(file, 10, 10 + Math.min(size, MAX));
    if (h[5] & 0x80 && ver < 4) { const o = []; for (let i = 0; i < d.length; i++) { o.push(d[i]); if (d[i] === 0xFF && d[i + 1] === 0) i++; } d = Uint8Array.from(o); }
    const t = {}, v2 = ver === 2, head = v2 ? 6 : 10;
    let o = 0;
    if (h[5] & 0x40 && !v2) o = ver === 4 ? syncsafe(d, 0) : u32(d, 0) + 4;
    while (o + head < d.length && d[o]) {
      const id = ascii(d, o, v2 ? 3 : 4);
      const n = v2 ? (d[o + 3] << 16) | (d[o + 4] << 8) | d[o + 5] : ver === 4 ? syncsafe(d, o + 4) : u32(d, o + 4);
      if (n <= 0 || o + head + n > d.length) break;
      const f = d.subarray(o + head, o + head + n), enc = f[0];
      const plain = () => text(f.subarray(1), enc).split('\0')[0].trim();
      if (id === 'TIT2' || id === 'TT2') t.title = plain();
      if (id === 'TPE1' || id === 'TP1') t.artist = plain();
      if (id === 'TALB' || id === 'TAL') t.album = plain();
      if (id === 'USLT' || id === 'ULT') t.lyrics = text(f.subarray(skipz(f, 4, enc)), enc).replace(/\0+$/, '').trim();
      if ((id === 'APIC' || id === 'PIC') && !t.pic) {
        const m = v2 ? 4 : skipz(f, 1, 0);
        t.pic = new Blob([f.subarray(skipz(f, m + 1, enc))]);
      }
      o += head + n;
    }
    return t;
  }

  async function flac(file) {
    const t = {}; let o = 4;
    for (let i = 0; i < 64; i++) {
      const h = await bytes(file, o, o + 4); if (h.length < 4) break;
      const type = h[0] & 0x7F, n = (h[1] << 16) | (h[2] << 8) | h[3];
      if (type === 4) {
        const d = await bytes(file, o + 4, o + 4 + n), v = new DataView(d.buffer);
        let p = 4 + v.getUint32(0, true), c = v.getUint32(p, true); p += 4;
        while (c-- > 0) {
          const l = v.getUint32(p, true), s = utf8(d.subarray(p + 4, p + 4 + l)), k = s.slice(0, s.indexOf('=')).toLowerCase(), x = s.slice(k.length + 1);
          if (k === 'title' || k === 'artist' || k === 'album' || k === 'lyrics') t[k] ??= x;
          p += 4 + l;
        }
      }
      if (type === 6 && !t.pic) {
        const d = await bytes(file, o + 4, o + 4 + n);
        let p = 8 + u32(d, 4); p += 4 + u32(d, p) + 16;
        t.pic = new Blob([d.subarray(p + 4, p + 4 + u32(d, p))]);
      }
      if (h[0] & 0x80) break;
      o += 4 + n;
    }
    return t;
  }

  async function mp4(file) {
    let o = 0, d;
    while (o < file.size) {
      const h = await bytes(file, o, o + 16); if (h.length < 8) return {};
      let n = u32(h, 0);
      if (n === 1) n = u32(h, 8) * 2 ** 32 + u32(h, 12);
      if (!n) n = file.size - o;
      if (n < 8) return {};
      if (ascii(h, 4, 4) === 'moov') { d = await bytes(file, o + 8, o + Math.min(n, MAX)); break; }
      o += n;
    }
    if (!d) return {};
    const t = {}, keys = { '\xA9nam': 'title', '\xA9ART': 'artist', '\xA9alb': 'album', '\xA9lyr': 'lyrics' };
    (function walk(a, b) {
      while (a + 8 <= b) {
        const n = u32(d, a), id = ascii(d, a + 4, 4); if (n < 8 || a + n > b) return;
        if (id === 'udta' || id === 'ilst') walk(a + 8, a + n);
        else if (id === 'meta') walk(a + 12, a + n);
        else if (keys[id]) t[keys[id]] = utf8(d.subarray(a + 24, a + n));
        else if (id === 'covr') t.pic = new Blob([d.subarray(a + 24, a + 8 + u32(d, a + 8))]);
        a += n;
      }
    })(0, d.length);
    return t;
  }

  // Warna paling berkarakter di sampul; sampul hitam-putih jatuh ke rata-ratanya.
  function mood(d) {
    const bin = new Map();
    for (let i = 0; i < d.length; i += 64) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]], mx = Math.max(r, g, b), sat = mx ? (mx - Math.min(r, g, b)) / mx : 0;
      const w = .04 + sat * sat * Math.min(1, mx / 120), k = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5, e = bin.get(k) || [0, 0, 0, 0];
      e[0] += r * w; e[1] += g * w; e[2] += b * w; e[3] += w; bin.set(k, e);
    }
    const [r, g, b, w] = [...bin.values()].sort((a, b) => b[3] - a[3])[0];
    return '#' + [r, g, b].map(v => Math.round(Math.min(225, Math.max(28, v / w))).toString(16).padStart(2, '0')).join('');
  }

  async function shrink(blob) {
    const bm = await createImageBitmap(blob), s = Math.min(bm.width, bm.height), c = document.createElement('canvas');
    c.width = c.height = 512;
    c.getContext('2d').drawImage(bm, (bm.width - s) / 2, (bm.height - s) / 2, s, s, 0, 0, 512, 512);
    const d = c.getContext('2d').getImageData(0, 0, 512, 512).data;
    return { cover: c.toDataURL('image/jpeg', .82), tint: mood(d) };
  }

  async function read(file) {
    let t = {};
    try {
      const h = await bytes(file, 0, 12);
      if (ascii(h, 0, 3) === 'ID3') t = await id3(file);
      else if (ascii(h, 0, 4) === 'fLaC') t = await flac(file);
      else if (ascii(h, 4, 4) === 'ftyp') t = await mp4(file);
    } catch (e) { console.warn('Tag tidak terbaca:', file.name, e); }
    if (t.pic) { try { Object.assign(t, await shrink(t.pic)); } catch { /* sampul rusak: lewati */ } delete t.pic; }
    if (!t.title) {
      const base = file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.-]+(?=\D)/, '').trim(), m = base.split(/\s+-\s+/);
      if (m.length > 1 && !t.artist) { t.artist = m[0]; t.title = m.slice(1).join(' - '); } else t.title = base || file.name;
    }
    return t;
  }
  return { read, shrink };
})();
