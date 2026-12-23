/* Empat lagu bawaan (karya asli, dibuat dengan src/musik/lagu-bawaan.js), berkasnya di folder lagu/. */
const DEMO = [
  { id: 'demo-teras', demo: 'teras', dur: 65.2, title: 'Sore di Teras', pal: 0, lyrics: '[00:00.50]Kopi masih hangat di meja\n[00:06.30]angin lewat, tidak mengetuk\n[00:12.60]Daun jatuh, kita diam saja\n[00:18.90]biar sore yang bercerita\n[00:25.30]Satu lagu lagi sebelum gelap\n[00:31.60]lampu teras menyala sendiri\n[00:37.90]Kalau besok hujan, tak apa\n[00:44.20]kita putar kaset ini lagi' },
  { id: 'demo-kota', demo: 'kota', dur: 66.6, title: 'Lampu Kota', pal: 1 },
  { id: 'demo-hujan', demo: 'hujan', dur: 63.0, title: 'Hujan Pagi', pal: 4 },
  { id: 'demo-layang', demo: 'layang', dur: 66.0, title: 'Layang-Layang', pal: 5 }
].map((t, i) => ({ artist: 'Pita', album: 'Kaset Bawaan', plays: 0, fav: false, added: i, ...t }));
