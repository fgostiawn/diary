/* Menggambar musik/lagu/*.jpg (sampul lagu bawaan). Butuh playwright: node buat-sampul.js */
const { chromium } = require('playwright'), path = require('path');
let s = 7; const R = (a, b) => a + (s = (s * 16807) % 2147483647) / 2147483647 * (b - a);
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const lin = (id, ...c) => `<linearGradient id="${id}" x2="0" y2="1">${c.map((x, i) => `<stop offset="${i / (c.length - 1)}" stop-color="${x}"/>`).join('')}</linearGradient>`;
const blur = (id, v) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${v}"/></filter>`;
const kite = (x, y, k, a, c1, c2) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${k})"><path d="M0-90 62 0 0 110-62 0z" fill="${c1}"/><path d="M0-90 62 0H0zM0 110-62 0H0z" fill="${c2}"/><path d="M0-90V110M-62 0H62" stroke="#4a2a1c" stroke-width="3"/></g>`;
const ART = {
  teras: `<defs>${lin('a', '#6e3b57', '#d9603f', '#f7a859', '#fbd58c')}${lin('b', '#a2483c', '#7a3038')}${lin('c', '#5b2430', '#35151f')}${blur('f', 46)}${blur('g', 5)}</defs><rect width="640" height="640" fill="url(#a)"/>
    <circle cx="402" cy="348" r="150" fill="#ffe3a0" opacity=".75" filter="url(#f)"/><circle cx="402" cy="348" r="62" fill="#fff3cf"/>
    ${many(5, i => `<ellipse cx="${R(60, 600)}" cy="${90 + i * 40}" rx="${R(90, 190)}" ry="${R(5, 12)}" fill="#ffd9b0" opacity=".34" filter="url(#g)"/>`)}
    <path d="M0 410C120 360 200 392 300 402S500 372 640 404V640H0z" fill="url(#b)"/><path d="M0 462C150 424 260 470 380 452S560 440 640 468V640H0z" fill="url(#c)"/>
    <g fill="#1d0c13"><rect y="520" width="640" height="14"/><rect y="606" width="640" height="34"/>${many(17, i => `<rect x="${i * 40 + 8}" y="530" width="7" height="80"/>`)}<rect x="66" width="22" height="640"/><rect width="640" height="26"/></g>
    <path d="M520 26V96" stroke="#1d0c13" stroke-width="4"/><circle cx="520" cy="124" r="70" fill="#ffd27a" opacity=".5" filter="url(#f)"/><path d="M490 124a30 30 0 0 1 60 0z" fill="#1d0c13"/><circle cx="520" cy="128" r="13" fill="#fff0c0"/>
    <g fill="#24101a">${many(9, i => `<path d="M176 520Q${176 + (i - 4) * 14} ${440 - R(0, 40)} ${176 + (i - 4) * 27} ${440 + Math.abs(i - 4) * 14}Q${184 + (i - 4) * 9} 480 176 520z"/>`)}<path d="M148 484h56l-8 38h-40z"/></g>`,
  kota: `<defs>${lin('a', '#060b26', '#14266e', '#4a55bd', '#d58bb0')}${blur('f', 9)}${blur('g', 34)}</defs><rect width="640" height="640" fill="url(#a)"/>
    ${many(50, () => `<circle cx="${R(0, 640)}" cy="${R(0, 250)}" r="${R(.6, 1.8)}" fill="#fff" opacity="${R(.3, .9)}"/>`)}
    ${[['#2b3a92', 210, 60], ['#17235f', 290, 74], ['#0a1138', 380, 96]].map(([c, y, w], l) => many(Math.ceil(640 / w) + 1, i => { const h = y + R(-70, 80), x = i * w - 12, bw = w * R(.82, 1.05); return `<rect x="${x}" y="${h}" width="${bw}" height="640" fill="${c}"/>` + many(l * 26, () => { const wx = x + 8 + Math.floor(R(0, (bw - 18) / 13)) * 13, wy = h + 14 + Math.floor(R(0, 16)) * 17; return `<rect x="${wx}" y="${wy}" width="7" height="9" fill="${R(0, 1) > .3 ? '#ffd891' : '#9fd0ff'}" opacity="${R(.45, 1)}"/>`; }); })).join('')}
    <ellipse cx="320" cy="650" rx="380" ry="90" fill="#ff9d7a" opacity=".55" filter="url(#g)"/>${many(24, () => `<circle cx="${R(0, 640)}" cy="${R(520, 640)}" r="${R(9, 28)}" fill="${['#ffcf7a', '#ff8d7e', '#8fc4ff', '#fff1cf'][Math.floor(R(0, 4))]}" opacity="${R(.25, .7)}" filter="url(#f)"/>`)}`,
  hujan: `<defs>${lin('a', '#a9cdbd', '#4f9079', '#1c4e40', '#0e3029')}${blur('f', 24)}<radialGradient id="d" cx=".38" cy=".25"><stop stop-color="#fff" stop-opacity=".95"/><stop offset=".45" stop-color="#cfe9dd" stop-opacity=".35"/><stop offset="1" stop-color="#0b2a22" stop-opacity=".55"/></radialGradient></defs><rect width="640" height="640" fill="url(#a)"/>
    <g filter="url(#f)">${many(26, () => `<ellipse cx="${R(0, 640)}" cy="${R(220, 640)}" rx="${R(40, 120)}" ry="${R(24, 70)}" transform="rotate(${R(-50, 50)} 320 420)" fill="${['#2f7d5e', '#174a3a', '#6fb08c', '#0f3a2e'][Math.floor(R(0, 4))]}" opacity=".7"/>`)}</g>
    ${many(210, () => { const r = R(1.5, 7), x = R(0, 640), y = R(0, 640); return `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * R(1, 1.4)}" fill="url(#d)"/>`; })}
    ${many(15, () => { const x = R(20, 620), y = R(120, 560), h = R(60, 230), r = R(8, 15); return `<path d="M${x - 2} ${y - h}Q${x + R(-7, 7)} ${y - h / 2} ${x - r * .6} ${y}H${x + r * .6}Q${x + 6} ${y - h / 2} ${x + 2} ${y - h}z" fill="#e9fff6" opacity=".2"/><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.35}" fill="url(#d)"/>`; })}`,
  layang: `<defs>${lin('a', '#3f93cb', '#7fc0e4', '#d6eef7')}${blur('f', 15)}${lin('h', '#7fae62', '#3f7a48')}</defs><rect width="640" height="640" fill="url(#a)"/>
    <g fill="#fff" filter="url(#f)">${[[130, 390, 1], [500, 300, .8], [420, 470, 1.2], [60, 210, .55]].map(([x, y, k]) => many(7, i => `<circle cx="${x + (i - 3) * 32 * k}" cy="${y + R(-14, 14) * k}" r="${(48 - Math.abs(i - 3) * 9) * k}" opacity=".85"/>`)).join('')}</g>
    <path d="M0 560C160 500 330 540 640 516V640H0z" fill="url(#h)"/>
    <path d="M330 300C300 420 236 470 208 548M330 300" fill="none" stroke="#fff" stroke-width="2.400"/>${kite(352, 206, 1.25, 24, '#e8503a', '#ffd04f')}
    <path d="M296 330c-26 30 20 46-8 80s16 44-10 78" fill="none" stroke="#e8503a" stroke-width="7" stroke-linecap="round"/>${kite(132, 132, .42, -18, '#fff', '#e59ab3')}${kite(546, 118, .3, 30, '#2f56d6', '#fff')}
    <g fill="#23402f"><circle cx="206" cy="538" r="8"/><path d="M198 548h16l3 34h-22zM210 550l16-14 3 4-15 17z"/></g>`
};
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 640, height: 640 } });
  for (const [n, art] of Object.entries(ART)) {
    await p.setContent(`<body style="margin:0"><svg width="640" height="640" viewBox="0 0 640 640" style="display:block">${art}<filter id="gr"><feTurbulence baseFrequency=".8" numOctaves="2"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .35 0"/></filter><rect width="640" height="640" filter="url(#gr)" opacity=".22" style="mix-blend-mode:overlay"/></svg>`);
    await p.screenshot({ path: path.join(__dirname, '../../musik/lagu', n + '.jpg'), type: 'jpeg', quality: 84 });
  }
  await b.close();
})();
