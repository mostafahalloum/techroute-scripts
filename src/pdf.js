// Scripts as a PDF in TechRoute's look. Each page is drawn on a canvas, because the browser
// shapes Arabic correctly there, and then stored as one image per A4 page.
import logo from './logo.svg?raw';
import { STEPS, stepOf, when, TIMES } from './lib.js';
const W = 1240, H = 1754, Q = 1.5, M = 110, C = { navy: '#00071D', line: '#12414E', green: '#00A86B', neon: '#00FF88', grey: '#AABEC8', deep: '#007A4D', soft: '#4d5f6d' };
const f = t => Math.sin(6.6 * t + .7) * (1 - .3 * t), STOPS = [.1, .3, .5, .7, .9];
const font = (px, w = 400) => `${w} ${px}px Inter, Readex, sans-serif`;
const day = t => new Date(t).toLocaleDateString('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const pic = svg => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg width="1240" height="205" ')); });

function route(g, y, amp, lit, r, w) {
  const P = t => [W - t * W, y - amp * f(t)];
  const draw = (a, b, c) => { g.beginPath(); for (let i = 0; i <= 200; i++) { const [x, v] = P(a + (b - a) * i / 200); i ? g.lineTo(x, v) : g.moveTo(x, v); } g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.stroke(); };
  draw(0, 1, C.line); if (lit > 0) draw(0, lit, C.green);
  STOPS.forEach((t, i) => { const [x, v] = P(t); g.beginPath(); g.arc(x, v, r(i), 0, 7); g.fillStyle = C.navy; g.fill(); g.strokeStyle = t <= lit + .01 ? C.green : C.line; g.lineWidth = w * .9; g.stroke(); });
  return P;
}
function dot(g, x, y, r, c) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); }
function wrap(g, text, max) {
  const out = []; let l = '';
  for (let w of text.split(/\s+/)) {
    if (g.measureText(l ? l + ' ' + w : w).width <= max) { l = l ? l + ' ' + w : w; continue; }
    if (l) out.push(l); while (g.measureText(w).width > max) { let n = w.length - 1; while (n > 1 && g.measureText(w.slice(0, n)).width > max) n--; out.push(w.slice(0, n)); w = w.slice(n); } l = w;
  }
  out.push(l); return out;
}

export async function makePdf(list, { cover, onpage }) {
  await Promise.all([['400', 'ا'], ['600', 'ا'], ['400', 'A1'], ['600', 'A1']].map(([w, t]) => document.fonts.load(`${w} 30px Inter, Readex`, t)));
  const light = await pic(logo), dark = await pic(logo.replaceAll('#FFFFFF', C.navy).replaceAll('#00A86B', C.deep).replaceAll('#00FF88', C.green));
  const cv = document.createElement('canvas'); cv.width = W * Q; cv.height = H * Q; const g = cv.getContext('2d'), pages = [];
  const start = c => { g.setTransform(Q, 0, 0, Q, 0, 0); g.fillStyle = c; g.fillRect(0, 0, W, H); g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; };
  const end = async () => { const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', .9)); pages.push(new Uint8Array(await b.arrayBuffer())); onpage?.(pages.length); };
  const say = (t, x, y, px, c, w, al = 'right') => { g.font = font(px, w); g.fillStyle = c; g.textAlign = al; g.fillText(t, x, y); g.textAlign = 'right'; };

  if (cover) {
    start(C.navy); const y = 960, n = STEPS.map((_, i) => list.filter(s => stepOf(s) === i).length);
    for (let i = 0; i < 16; i++) { const t = .04 + i * .061, up = i % 2 ? 1 : -1, x = W - t * W, v = y - 130 * f(t); g.beginPath(); g.moveTo(x + 230 + i % 5 * 34, y + (up > 0 ? 560 + i % 4 * 70 : -400 - i % 4 * 20)); g.bezierCurveTo(x + 200, y + up * 260, x + 90, v + up * 30, x, v); g.strokeStyle = C.line; g.globalAlpha = .55; g.lineWidth = 1.6; g.stroke(); } g.globalAlpha = 1;
    g.drawImage(light, W - M - 520, 150, 520, 520 * 205 / 1240);
    say('سكريبتات الفريق', W - M, 390, 68, '#fff', 600); say(day(Date.now()), W - M, 450, 30, C.grey);
    const r = i => 26 + Math.min(34, Math.sqrt(n[i]) * 10), P = route(g, y, 130, 1, r, 9);
    STOPS.forEach((t, i) => { const [x, v] = P(t); for (let k = 0; k < Math.min(n[i], 19); k++) { const d = k ? 2.1 * Math.sqrt(k) * 5.5 : 0; if (d < r(i) - 8) dot(g, x + Math.cos(k * 2.4) * d, v + Math.sin(k * 2.4) * d, 5.5, i === 4 ? C.neon : '#fff'); }
      g.beginPath(); g.moveTo(x, v + r(i) + 8); g.lineTo(x, 1270); g.strokeStyle = C.line; g.lineWidth = 2; g.stroke(); say(String(n[i]), x, 1330, 50, '#fff', 600, 'center'); say(STEPS[i][1], x, 1376, 28, C.grey, 400, 'center'); });
    await end();
  }
  for (const s of list) {
    const st = stepOf(s), foot = H - 74, max = W - M * 2; let y, no = 0;
    const page = async first => {
      if (!first) { bottom(); await end(); } no++; start('#ffffff');
      if (first) {
        g.fillStyle = C.navy; g.fillRect(0, 0, W, 330); const P = route(g, 128, 46, STOPS[st], () => 17, 7), [x, v] = P(STOPS[st]); dot(g, x, v, 11, C.neon);
        STEPS.forEach(([, t], i) => { const cx = W - STOPS[i] * W; g.beginPath(); g.roundRect(cx - 88, 216, 176, 58, 14); if (i === st) { g.fillStyle = C.green; g.fill(); } else { g.strokeStyle = C.line; g.lineWidth = 2; g.stroke(); } say(t, cx, 255, 27, i === st ? C.navy : C.grey, i === st ? 600 : 400, 'center'); });
        g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 296, W, 120, [44, 44, 0, 0]); g.fill();
        y = 440; g.font = font(50, 600); for (const l of wrap(g, s.title || 'بدون عنوان', max)) { say(l, W - M, y, 50, C.navy, 600); y += 74; }
        say([s.by && 'آخر تعديل من ' + s.by, s.updatedAt && day(s.updatedAt)].filter(Boolean).join('، '), W - M, y - 14, 25, C.soft); y += 62;
        for (const k of ['shoot', 'due']) { const at = when(s, k); if (!at) continue; g.font = font(28, 600); const t = TIMES[k] + ': ' + at.full, w = g.measureText(t).width + 56; g.fillStyle = '#e6f5ef'; g.beginPath(); g.roundRect(W - M - w, y - 44, w, 64, 16); g.fill(); say(t, W - M - 28, y - 2, 28, C.deep, 600); y += 76; } if (s.shoot || s.due) y += 16;
      } else { g.fillStyle = C.navy; g.fillRect(0, 0, W, 92); g.fillStyle = C.green; g.fillRect(0, 92, W, 7); g.font = font(27, 500); say(wrap(g, s.title || 'بدون عنوان', max)[0], W - M, 58, 27, '#fff', 500); y = 190; }
    };
    const bottom = () => { g.drawImage(dark, M, foot - 24, 190, 190 * 205 / 1240); g.fillStyle = '#d3dde4'; g.fillRect(M, foot - 56, max, 2); if (no > 1) say('صفحة ' + no, W - M, foot, 23, C.soft); };
    await page(true);
    for (const raw of (s.body || '').trim().split('\n')) {
      const head = /^\s*\[(.{1,40})\]\s*$/.exec(raw), px = head ? 29 : 32, lh = 60; if (!raw.trim()) { y += 34; continue; }
      g.font = font(px, head ? 600 : 400);
      for (const l of wrap(g, head ? head[1] : raw.trim(), max)) { if (y > foot - 90) await page(false); say(l, W - M, y, px, head ? C.deep : C.navy, head ? 600 : 400); y += lh; g.font = font(px, head ? 600 : 400); }
    }
    bottom(); await end();
  }
  // The file itself: a catalogue, and for every page its image and the one line that places it.
  const enc = new TextEncoder(), parts = [], at = []; let size = 0; const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; }, obj = (n, ...x) => { at[n] = size; put(n + ' 0 obj\n'); x.forEach(put); put('\nendobj\n'); };
  put('%PDF-1.4\n%\xe2\xe3\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  const draw = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
  pages.forEach((p, i) => { const n = 3 + i * 3; obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`); obj(n + 1, `<</Length ${draw.length}>>stream\n${draw}\nendstream`); obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${W * Q}/Height ${H * Q}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.length}>>stream\n`, p, '\nendstream'); });
  const x = size, n = 3 + pages.length * 3; put(`xref\n0 ${n}\n0000000000 65535 f \n${at.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
