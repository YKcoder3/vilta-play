// Online tournaments (オンライン大会): official races run by VILTA on a schedule, and races users host themselves.
// Entrants run at the same start time; each runner sees a heat of nearby runners with names and bib numbers.
// In this preview the other entrants are simulated, and everything is kept on this device.
import { clock, dateKey, startList } from './core.mjs';

const KEY = 'vilta.tournaments.v1';
const store = globalThis.localStorage;
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const WINDOW_MIN = 30; // the start stays open this long after the start time
const DIST = [[1000, '1km'], [3000, '3km'], [5000, '5km'], [10000, '10km'], [21097.5, 'ハーフ'], [42195, 'フル']];
export const distLabel = m => (DIST.find(d => d[0] === m) || [0, (m / 1000) + 'km'])[1];
const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h; };
const rng = seed => { let x = (seed >>> 0) || 9; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };
const at = (d, h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();

// Official schedule: a daily sprint, a weekend 5 km cup and a monthly 10 km, always looking a week ahead.
export function officialEvents(now = Date.now()) {
  const out = [], d0 = new Date(now);
  for (let i = -1; i < 8; i++) {
    const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i);
    out.push({ id: 'daily-' + dateKey(d), kind: 'official', name: 'デイリー1kmスプリント', meters: 1000, start: at(d, 21), entrants: 40 + (hash(dateKey(d)) % 60), host: 'VILTA', title: 'デイリー王者' });
    if (d.getDay() === 6) out.push({ id: 'weekend-' + dateKey(d), kind: 'official', name: '週末5kmカップ', meters: 5000, start: at(d, 9), entrants: 120 + (hash(dateKey(d)) % 150), host: 'VILTA', title: '週末カップ優勝' });
    if (d.getDay() === 0) out.push({ id: 'sunday-' + dateKey(d), kind: 'official', name: 'サンデー3kmタイムトライアル', meters: 3000, start: at(d, 8, 30), entrants: 80 + (hash('s' + dateKey(d)) % 80), host: 'VILTA', title: 'サンデーTT優勝' });
    if (d.getDate() === 28) out.push({ id: 'monthly-' + dateKey(d), kind: 'official', name: 'VILTA月例10km', meters: 10000, start: at(d, 8), entrants: 200 + (hash(dateKey(d)) % 200), host: 'VILTA', title: '月例10km優勝' });
  }
  return out.filter(e => e.start + WINDOW_MIN * 60000 > now - 864e5).sort((a, b) => a.start - b.start);
}

export function loadState() {
  try { const s = JSON.parse(store?.getItem(KEY) || 'null'); if (s && typeof s === 'object') return { hosted: s.hosted || [], joined: s.joined || [], entries: s.entries || {}, results: s.results || {} }; } catch {}
  return { hosted: [], joined: [], entries: {}, results: {} };
}
export const saveState = s => { try { store?.setItem(KEY, JSON.stringify(s)); } catch {} };

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function hostEvent({ name, meters, date, time, max, open, note }, host = 'あなた', now = Date.now()) {
  const start = new Date((date || dateKey()) + 'T' + (time || '20:00') + ':00').getTime();
  if (!Number.isFinite(start)) return null;
  const r = rng(hash(name + now)), code = Array.from({ length: 6 }, () => CODE[Math.floor(r() * CODE.length)]).join('');
  return { id: 'u-' + now.toString(36), kind: 'user', name: String(name || '').trim().slice(0, 30) || 'ランニング大会', meters: DIST.some(d => d[0] === +meters) ? +meters : 5000,
    start, max: Math.max(2, Math.min(500, +max || 30)), open: !!open, note: String(note || '').slice(0, 100), host, code, entrants: 0, mine: true };
}
// Joining a hosted race by code. In the preview any code opens a demo race hosted by a fictional runner.
export function joinByCode(code, now = Date.now()) {
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (c.length < 4) return null;
  const r = rng(hash(c)), m = DIST[Math.floor(r() * 4)][0], d = new Date(now + (1 + Math.floor(r() * 4)) * 864e5);
  return { id: 'j-' + c, kind: 'user', name: ['河川敷', '夜ラン', 'ICU', '朝活'][Math.floor(r() * 4)] + distLabel(m) + '大会（デモ）', meters: m, start: at(d, 20), max: 40, open: false, note: '', host: startList(1, hash(c))[0].name, code: c, entrants: 6 + Math.floor(r() * 20) };
}
export function status(e, now = Date.now()) {
  if (now < e.start) return 'upcoming';
  if (now < e.start + WINDOW_MIN * 60000) return 'open';
  return 'closed';
}
export const statusLabel = (e, now = Date.now()) => {
  const st = status(e, now);
  if (st === 'open') return 'スタート受付中';
  if (st === 'closed') return '終了';
  const mins = Math.round((e.start - now) / 60000);
  return mins < 60 ? 'あと' + mins + '分' : mins < 1440 ? 'あと' + Math.round(mins / 60) + '時間' : new Date(e.start).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' }) + ' ' + new Date(e.start).toTimeString().slice(0, 5);
};
export const entrantsOf = (e, state) => (e.entrants || 0) + (state.entries[e.id] ? 1 : 0);

// The heat you race in: up to 8 entrants close to your level, with names and bibs.
export function heatField(e, basePace, colors) {
  const r = rng(hash(e.id)), n = Math.min(8, Math.max(3, (e.entrants || 8))), list = startList(n, hash(e.id) % 100000);
  const lanes = [-2.65, -1.4, 1.35, 2.65, -.58, 2.0, -2.05, .25];
  return list.map((x, i) => {
    const paceSeconds = Math.max(150, Math.round(basePace * (0.9 + r() * 0.22)));
    return { id: 'heat-' + i, name: x.name, bib: x.bib, paceSeconds, finishTime: e.meters / 1000 * paceSeconds, color: colors[i % colors.length], lane: lanes[i], hue: i * 40 };
  });
}
// Overall place among every entrant, from your finishing time.
export function overallPlace(e, seconds, basePace) {
  const total = Math.max(1, entrantsBase(e)), r = rng(hash(e.id + 'all'));
  let ahead = 0;
  for (let i = 0; i < total; i++) { const t = e.meters / 1000 * basePace * (0.72 + r() * 0.75); if (t < seconds) ahead++; }
  return { place: ahead + 1, total: total + 1 };
}
const entrantsBase = e => e.entrants || 8;

export function listMarkup({ state, tab, now = Date.now(), form = null }) {
  const off = officialEvents(now), mine = [...state.hosted, ...state.joined];
  const entered = [...off, ...mine].filter(e => state.entries[e.id] && status(e, now) !== 'closed');
  const card = e => {
    const st = status(e, now), res = state.results[e.id];
    return '<button class="cup-card is-' + st + (e.kind === 'official' ? ' is-official' : '') + '" data-cup="open" data-id="' + E(e.id) + '"><span class="cup-dist">' + distLabel(e.meters) + '</span><span class="cup-main"><b>' + E(e.name) + '</b><small>' + (e.kind === 'official' ? '公式' : '主催 ' + E(e.host)) + '　' + entrantsOf(e, state) + '人エントリー</small></span><span class="cup-when' + (st === 'open' ? ' is-open' : '') + '">' + (res ? res.place + '位' : statusLabel(e, now)) + (state.entries[e.id] && !res ? '<i>エントリー済</i>' : '') + '</span></button>';
  };
  const tabs = '<div class="cup-tabs" role="tablist">' + [['official', '公式大会'], ['user', 'ユーザー開催'], ['entered', 'エントリー中']].map(([id, l]) => '<button role="tab" data-cup="tab" data-id="' + id + '" aria-selected="' + (tab === id) + '">' + l + (id === 'entered' && entered.length ? ' ' + entered.length : '') + '</button>').join('') + '</div>';
  let body;
  if (tab === 'user') {
    body = '<div class="cup-host-row"><button class="btn red" data-cup="host-open">大会を開催する</button></div>' + (form ? hostForm(form) : '') +
      '<div class="cup-join"><input data-cup-input="code" maxlength="6" placeholder="招待コードで参加" autocapitalize="characters" aria-label="大会の招待コード"><button class="friend-secondary" data-cup="join">参加</button></div>' +
      (mine.length ? mine.sort((a, b) => a.start - b.start).map(card).join('') : '<p class="sheet-note">開催中の大会はまだありません。友達やチームで大会を開いてみましょう。</p>');
  } else if (tab === 'entered') {
    body = entered.length ? entered.map(card).join('') : '<p class="sheet-note">エントリーした大会がここに並びます。</p>';
  } else {
    let daily = 0;
    body = off.filter(e => status(e, now) !== 'closed' && (!e.id.startsWith('daily-') || daily++ < 2)).slice(0, 10).map(card).join('') + '<p class="sheet-note">公式大会は決まった時刻に一斉スタートします。スタートから' + WINDOW_MIN + '分以内なら途中から参加できます。</p>';
  }
  return tabs + '<div class="cup-list">' + body + '</div>';
}
function hostForm(f) {
  return '<div class="cup-form"><label>大会名<input data-cup-input="name" maxlength="30" value="' + E(f.name || '') + '" placeholder="例 ICU 5kmナイトレース"></label>' +
    '<span class="tm-label">距離</span><div class="tm-chips">' + DIST.map(([m, l]) => '<button data-cup="f-dist" data-id="' + m + '" aria-pressed="' + (+f.meters === m) + '">' + l + '</button>').join('') + '</div>' +
    '<div class="cup-form-row"><label>日付<input type="date" data-cup-input="date" value="' + E(f.date || dateKey(new Date(Date.now() + 864e5))) + '"></label><label>スタート<input type="time" data-cup-input="time" value="' + E(f.time || '20:00') + '"></label></div>' +
    '<label>定員<input type="number" inputmode="numeric" min="2" max="500" data-cup-input="max" value="' + E(f.max || 30) + '"></label>' +
    '<label class="share-opt"><input type="checkbox" data-cup-input="open" ' + (f.open ? 'checked' : '') + '><span>だれでも参加できる<small>オフのときは招待コードを知っている人だけ</small></span></label>' +
    '<button class="btn red" data-cup="host">この内容で開催</button></div>';
}
export function detailMarkup(e, { state, now = Date.now(), basePace = 360 }) {
  const st = status(e, now), on = !!state.entries[e.id], res = state.results[e.id];
  const start = new Date(e.start), heat = heatField(e, basePace, ['#7bd5e6']).slice(0, 8);
  return '<button class="race-back" data-cup="back">‹ オンライン大会</button><article class="cup-detail"><span class="cup-badge">' + (e.kind === 'official' ? '公式大会' : 'ユーザー開催') + '</span><h2>' + E(e.name) + '</h2>' +
    '<div class="cup-facts"><div><small>距離</small><b>' + distLabel(e.meters) + '</b></div><div><small>スタート</small><b>' + start.toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' }) + ' ' + start.toTimeString().slice(0, 5) + '</b></div><div><small>エントリー</small><b>' + entrantsOf(e, state) + (e.max ? ' / ' + e.max : '') + '人</b></div></div>' +
    (e.kind === 'user' ? '<p class="cup-host">主催 ' + E(e.host) + (e.mine ? '　招待コード <b>' + E(e.code) + '</b> <button class="text-action" data-cup="invite" data-id="' + E(e.id) + '">招待する</button>' : '') + '</p>' : '') +
    (res ? '<div class="cup-result"><small>あなたの結果</small><b>' + res.place + '<span>位 / ' + res.total + '人</span></b><small>' + clock(res.seconds) + '　ヒート' + res.heat + '位</small></div>' : '') +
    '<p class="cup-status is-' + st + '">' + statusLabel(e, now) + (st === 'upcoming' ? '　スタート時刻になると走れます' : st === 'open' ? '　いま走ると順位がつきます' : '') + '</p>' +
    (st === 'closed' || res ? '' : on ? '<button class="btn outline" data-cup="entry" data-id="' + E(e.id) + '">エントリーを取り消す</button>' : '<button class="btn red" data-cup="entry" data-id="' + E(e.id) + '">エントリーする</button>') +
    (on && st === 'open' && !res ? '<button class="btn red" data-cup="race" data-id="' + E(e.id) + '">スタートラインへ</button>' : '') +
    (!res ? '<button class="btn outline" data-cup="demo" data-id="' + E(e.id) + '">デモで体験する</button>' : '') +
    '<h3 class="hub-h2">あなたのヒート</h3><div class="season-table">' + heat.map(h => '<div class="season-row"><span class="bib-mini">' + E(h.bib) + '</span><span class="grow">' + E(h.name) + '</span></div>').join('') + '</div><p class="sheet-note">同じくらいのペースの8人と同じ画面で走ります。全体の順位はエントリーした全員のタイムで決まります。</p></article>';
}
