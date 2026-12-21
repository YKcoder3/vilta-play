// Photo cards: your photo with the race name, place, time and distance printed on it.
// Everything is drawn on this device with a canvas; the original photo never leaves it.

const FONT = '"Noto Sans JP","Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic",sans-serif';

function routePath(points, x0, y0, w, h) {
  const ps = (points || []).filter(p => Number.isFinite(p?.lat));
  if (ps.length < 2) return null;
  const lats = ps.map(p => p.lat), lons = ps.map(p => p.lon), cos = Math.cos((Math.min(...lats) + Math.max(...lats)) / 2 * Math.PI / 180);
  const dx = Math.max(1e-6, (Math.max(...lons) - Math.min(...lons)) * cos), dy = Math.max(1e-6, Math.max(...lats) - Math.min(...lats)), sc = Math.min(w / dx, h / dy);
  const step = Math.max(1, Math.ceil(ps.length / 300));
  return ps.filter((_, i) => i % step === 0).map(p => [x0 + (w - dx * sc) / 2 + (p.lon - Math.min(...lons)) * cos * sc, y0 + h - ((h - dy * sc) / 2 + (p.lat - Math.min(...lats)) * sc)]);
}
const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };

// d: { title, sub, rank, total, time, distance, pace, date, bib, name, points }
export function drawPhotoCard(ctx, img, d, w = 1080, h = 1350) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sc = Math.max(w / iw, h / ih);
  ctx.fillStyle = '#122330'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, (w - iw * sc) / 2, (h - ih * sc) / 2, iw * sc, ih * sc);
  let g = ctx.createLinearGradient(0, 0, 0, h * .22); g.addColorStop(0, '#0b1820cc'); g.addColorStop(1, '#0b182000'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * .22);
  g = ctx.createLinearGradient(0, h * .45, 0, h); g.addColorStop(0, '#0b182000'); g.addColorStop(.45, '#0b1820b3'); g.addColorStop(1, '#0b1820f2'); ctx.fillStyle = g; ctx.fillRect(0, h * .45, w, h * .55);
  ctx.textBaseline = 'alphabetic';
  // Wordmark
  ctx.font = '900 64px ' + FONT; ctx.fillStyle = '#fff'; ctx.fillText('V', 56, 112);
  let x = 56 + ctx.measureText('V').width; ctx.fillStyle = '#e06d4e'; ctx.fillText('!', x, 112); x += ctx.measureText('!').width; ctx.fillStyle = '#fff'; ctx.fillText('LTA', x, 112);
  // Date and bib
  ctx.font = '700 30px ' + FONT; ctx.textAlign = 'right'; ctx.fillStyle = '#f5eee0'; ctx.fillText(d.date || '', w - 56, 82);
  if (d.bib) {
    ctx.font = '900 40px ' + FONT; const bw = Math.max(120, ctx.measureText(d.bib).width + 44);
    rr(ctx, w - 56 - bw, 100, bw, 64, 8); ctx.fillStyle = '#f6f1e6'; ctx.fill(); ctx.fillStyle = '#e06d4e'; ctx.fillRect(w - 56 - bw, 100, bw, 9);
    ctx.fillStyle = '#152331'; ctx.textAlign = 'center'; ctx.fillText(d.bib, w - 56 - bw / 2, 150);
  }
  ctx.textAlign = 'left';
  // Route trace
  const route = routePath(d.points, w - 330, h - 640, 270, 230);
  if (route) {
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const [color, width] of [['#0b1820aa', 14], ['#ffffff', 7]]) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); route.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke(); }
    ctx.fillStyle = '#2fbf71'; ctx.beginPath(); ctx.arc(route[0][0], route[0][1], 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#e06d4e'; ctx.beginPath(); ctx.arc(route.at(-1)[0], route.at(-1)[1], 11, 0, 7); ctx.fill();
  }
  // Event name
  let y = h - 330;
  ctx.fillStyle = '#ffe3c6'; ctx.font = '800 38px ' + FONT;
  const title = String(d.title || 'RUN').slice(0, 26); ctx.fillText(title, 56, y);
  if (d.sub) { ctx.fillStyle = '#c2d2d3'; ctx.font = '700 28px ' + FONT; ctx.fillText(String(d.sub).slice(0, 34), 56, y + 44); }
  // Headline: place for races, time otherwise
  y = h - 170;
  if (d.rank) {
    ctx.font = 'italic 900 190px ' + FONT; ctx.fillStyle = d.rank === 1 ? '#f2c14e' : d.rank === 2 ? '#dfe6ea' : d.rank === 3 ? '#e2a37a' : '#ffffff';
    ctx.fillText(String(d.rank), 50, y); const rw = ctx.measureText(String(d.rank)).width;
    ctx.font = '900 64px ' + FONT; ctx.fillStyle = '#fff'; ctx.fillText('位', 64 + rw, y - 8);
    if (d.total) { ctx.font = '700 32px ' + FONT; ctx.fillStyle = '#c2d2d3'; ctx.fillText('/ ' + d.total + '人', 64 + rw + 76, y - 10); }
  } else {
    ctx.font = 'italic 900 150px ' + FONT; ctx.fillStyle = '#fff'; ctx.fillText(d.time || '', 50, y);
  }
  // Stats row
  const stats = [['TIME', d.time], ['DISTANCE', d.distance], ['PACE', d.pace]].filter(s => s[1]);
  const cw = (w - 112) / stats.length;
  stats.forEach(([label, value], i) => {
    const sx = 56 + i * cw;
    ctx.fillStyle = '#ec9677'; ctx.font = '800 24px ' + FONT; ctx.fillText(label, sx, h - 100);
    ctx.fillStyle = '#fff'; ctx.font = '900 46px ' + FONT; ctx.fillText(value, sx, h - 50);
  });
  ctx.fillStyle = '#e06d4e'; ctx.fillRect(0, h - 14, w, 14);
}

export async function makePhotoCard(src, d, { w = 1080, h = 1350, quality = .88 } = {}) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return src;
  const url = src instanceof Blob ? URL.createObjectURL(src) : src;
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); if (!ctx) return src;
    drawPhotoCard(ctx, img, d, w, h);
    return await new Promise(res => c.toBlob(b => res(b || src), 'image/jpeg', quality));
  } catch { return src; } finally { if (src instanceof Blob) URL.revokeObjectURL(url); }
}
