/* Merakit musik/lagu/*.mp3 dari lagu-bawaan.js.
   Butuh playwright dan ffmpeg: node buat-lagu.js [nama lagu...] */
const { chromium } = require('playwright'), path = require('path'), { execFileSync } = require('child_process');
(async () => {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : ['teras', 'kota', 'hujan', 'layang'];
  const browser = await chromium.launch();
  await Promise.all(names.map(async n => {
    const p = await browser.newPage(); await p.addScriptTag({ path: path.join(__dirname, 'lagu-bawaan.js') });
    const b64 = await p.evaluate(async n => { const b = await Demo.render(n); return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); }); }, n);
    const out = path.join(__dirname, '../../musik/lagu', n + '.mp3');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', '-', '-b:a', '112k', out], { input: Buffer.from(b64, 'base64') });
    console.log(n, 'selesai');
  }));
  await browser.close();
})();
