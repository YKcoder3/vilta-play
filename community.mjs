/* Client-side community helpers: provisional Division, shareable stats, rankings and post wording.
   Pure functions so they can be tested without a browser. */
import { dateKey, bestFor, clock } from './core.mjs';

// Provisional rank (ランク) by 5 km-equivalent time. Internal ids keep the old tier keys for stored data. Names and thresholds are placeholders until the spec is decided.
// Weight-class style grades (階級) 1-10, judged from the 5 km equivalent of your best timed run.
// Like boxing weight classes, you race people in your own class; a class is re-judged every season.
const CLASS_LIMITS = [Infinity, 45 * 60, 38 * 60, 32 * 60, 28 * 60, 25 * 60, 22 * 60, 19.5 * 60, 17 * 60, 15 * 60];
const CLASS_LABELS = ['ビギナー', 'ウォーク＆ジョグ', 'ジョガー', 'ランナー', '市民ランナー', '中級ランナー', '上級ランナー', 'サブエリート', 'エリート', 'プロトップ'];
const CLASS_COLORS = ['#9fb3b8', '#8fc7a8', '#7fd1b9', '#6fc3d9', '#7fa8f0', '#a597f2', '#d08ee8', '#f08fb8', '#f4a259', '#f2c14e'];
export const DIVISIONS = CLASS_LIMITS.map((limit, i) => ({
  id: 'c' + (i + 1), level: i + 1, name: '階級' + (i + 1), label: CLASS_LABELS[i], color: CLASS_COLORS[i], limit,
}));
export const CLASS_IDS = DIVISIONS.map(d => d.id);
export const divisionInfo = id => DIVISIONS.find(d => d.id === id) || null;
export const divisionRank = id => DIVISIONS.findIndex(d => d.id === id);
// 5 km equivalent bounds of a class: [fastest, slowest).
export const classBounds = id => {
  const i = divisionRank(id);
  if (i < 0) return null;
  return [i === 9 ? 13 * 60 : CLASS_LIMITS[i + 1], i === 0 ? 60 * 60 : CLASS_LIMITS[i]];
};
export function classForSeconds(fiveK) {
  let found = DIVISIONS[0];
  for (const d of DIVISIONS) if (fiveK < d.limit) found = d;
  return found.id;
}

// Riegel's formula: converts a timed run to its 5 km equivalent.
export const equivalent5k = (meters, seconds) => seconds * Math.pow(5000 / meters, 1.06);

// Seasons: four a year (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec).
export const SEASON_NAMES = ['冬', '春', '夏', '秋'];
export function seasonOf(date = new Date()) {
  const d = typeof date === 'string' ? new Date(date + 'T12:00:00') : date;
  const q = Math.floor(d.getMonth() / 3);
  return { year: d.getFullYear(), q, id: d.getFullYear() + '-Q' + (q + 1), name: d.getFullYear() + ' ' + SEASON_NAMES[q] + 'シーズン',
    start: dateKey(new Date(d.getFullYear(), q * 3, 1)), end: dateKey(new Date(d.getFullYear(), q * 3 + 3, 0)) };
}
export function previousSeason(season) {
  return seasonOf(new Date(season.year, season.q * 3 - 1, 15));
}
export const daysLeftInSeason = (now = new Date()) =>
  Math.max(0, Math.round((new Date(seasonOf(now).end + 'T23:59:59') - now) / 864e5));

const timedRuns = records => records.filter(r => r.source === 'gps' && r.completed && r.target >= 1000 && r.seconds > 0);
// Your class: judged from this season's runs, or the previous season's if you have not run yet this season.
export function divisionFor(records, now = null) {
  let runs = timedRuns(records);
  if (now) {
    const cur = seasonOf(now), prev = previousSeason(cur);
    const inCur = runs.filter(r => r.date >= cur.start && r.date <= cur.end);
    runs = inCur.length ? inCur : runs.filter(r => r.date >= prev.start && r.date <= prev.end);
  }
  if (!runs.length) return null;
  return classForSeconds(Math.min(...runs.map(r => equivalent5k(r.target, r.seconds))));
}
export const classFor = (records, now = new Date()) => divisionFor(records, now);

export const PB_DISTANCES = [1000, 3000, 5000, 10000, 21097.5, 42195];
export const distanceName = m =>
  m === 21097.5 ? 'ハーフ' : m === 42195 ? 'フル' : (m >= 1000 ? +(m / 1000).toFixed(3) + ' km' : Math.round(m) + ' m');

export function buildStats(records, fitHistory = [], { now = new Date(), cpuLevel = null } = {}) {
  const real = records.filter(r => r.source === 'gps');
  const from = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const week = real.filter(r => r.date >= from && r.date <= dateKey(now));
  const pbs = {};
  for (const d of PB_DISTANCES) {
    const b = bestFor(records, d);
    if (b) pbs[d] = b.seconds;
  }
  const shuttle = Math.max(0, ...fitHistory.filter(r => r.kind === 'shuttle').map(r => r.meters / 20));
  const yoyo = Math.max(0, ...fitHistory.filter(r => r.kind === 'yoyo').map(r => r.meters));
  return {
    weekMeters: Math.round(week.reduce((s, r) => s + r.meters, 0)),
    weekRuns: week.length,
    totalMeters: Math.round(real.reduce((s, r) => s + r.meters, 0)),
    totalRuns: real.length,
    pbs,
    shuttle,
    yoyo,
    division: divisionFor(records),
    cpuLevel,
  };
}

export const METRICS = [
  { id: 'week', label: '直近7日', unit: 'km', better: 'high', get: s => s?.weekMeters || 0, show: v => (v / 1000).toFixed(1) + ' km' },
  { id: 'pb5000', label: '5km', better: 'low', get: s => s?.pbs?.[5000] || 0, show: v => clock(v) },
  { id: 'pb1000', label: '1km', better: 'low', get: s => s?.pbs?.[1000] || 0, show: v => clock(v) },
  { id: 'pb10000', label: '10km', better: 'low', get: s => s?.pbs?.[10000] || 0, show: v => clock(v) },
  { id: 'shuttle', label: 'シャトルラン', better: 'high', get: s => s?.shuttle || 0, show: v => v + ' 回' },
  { id: 'yoyo', label: 'Yo-Yo', better: 'high', get: s => s?.yoyo || 0, show: v => v + ' m' },
  { id: 'total', label: '累計', better: 'high', get: s => s?.totalMeters || 0, show: v => (v / 1000).toFixed(1) + ' km' },
];

// Ranks people that have a value for the metric; people without one are listed after, unranked.
export function rankPeople(people, metricId) {
  const metric = METRICS.find(m => m.id === metricId) || METRICS[0];
  const withValue = people.filter(p => metric.get(p.stats) > 0);
  const without = people.filter(p => !(metric.get(p.stats) > 0));
  withValue.sort((a, b) => (metric.better === 'low' ? 1 : -1) * (metric.get(a.stats) - metric.get(b.stats)));
  let rank = 1;
  const ranked = withValue.map((p, i) => {
    if (i && metric.get(p.stats) !== metric.get(withValue[i - 1].stats)) rank = i + 1;
    return { ...p, rank, value: metric.get(p.stats), label: metric.show(metric.get(p.stats)) };
  });
  return [...ranked, ...without.map(p => ({ ...p, rank: null, value: 0, label: p.stats ? '—' : '非公開' }))];
}

const km = m => (m / 1000).toFixed(2).replace(/\.?0+$/, '') + ' km';
export function postText(post) {
  const d = post.data || {};
  switch (post.type) {
    case 'note':
      return { tag: '', title: d.text, detail: '' };
    case 'run':
      return { tag: 'ラン', title: km(d.meters) + (d.hideTime ? ' を走った' : ' を ' + clock(d.seconds) + ' で走った'), detail: d.source === 'manual' ? '手入力・未検証' : 'GPS計測' };
    case 'pb':
      return { tag: '自己ベスト', title: distanceName(d.meters) + ' 自己ベスト更新 ' + clock(d.seconds), detail: 'GPS計測' };
    case 'cpu_win':
      return { tag: '勝利', title: 'コンピューター「' + d.level + '」に勝利', detail: km(d.meters) + '　' + clock(d.seconds) };
    case 'shuttle':
      return { tag: '体力テスト', title: 'シャトルラン ' + d.count + ' 回クリア', detail: '自己申告' };
    case 'yoyo':
      return { tag: '体力テスト', title: 'Yo-Yo IR1 ' + d.meters + ' m クリア', detail: '自己申告' };
    case 'division_up': {
      const info = divisionInfo(d.division);
      return { tag: '階級', title: (info ? info.name + '（' + info.label + '）' : d.division) + 'に昇格', detail: '' };
    }
    case 'cup_created':
      return { tag: '大会', title: '大会「' + d.name + '」を開催', detail: distanceName(d.meters) + '　' + d.start + '〜' + d.end + '　コード ' + d.code };
    case 'cup_place':
      return { tag: '入賞', title: '「' + d.name + '」で ' + d.rank + '位入賞', detail: d.entrants + '人中　' + distanceName(d.meters) + ' ' + clock(d.seconds) };
    default:
      return { tag: '', title: 'アクティビティ', detail: '' };
  }
}

export function timeAgo(at, now = Date.now()) {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return 'たった今';
  if (s < 3600) return Math.floor(s / 60) + '分前';
  if (s < 86400) return Math.floor(s / 3600) + '時間前';
  if (s < 86400 * 7) return Math.floor(s / 86400) + '日前';
  return new Date(at).toLocaleDateString('ja-JP');
}

// Best record that qualifies for a cup: GPS finishes at exactly the cup distance, or manual records within 1%
// when the host allows them. Only records dated inside the cup period count.
export function cupCandidate(records, cup) {
  const inside = r => r.date >= cup.start && r.date <= cup.end && r.seconds > 0;
  const gps = records.filter(r => inside(r) && r.source === 'gps' && r.completed && Math.abs(r.target - cup.meters) < 0.5);
  const manual = cup.allowManual
    ? records.filter(r => inside(r) && r.source === 'manual' && Math.abs(r.meters - cup.meters) <= cup.meters * 0.01)
    : [];
  const best = [...gps, ...manual].sort((a, b) => a.seconds - b.seconds)[0];
  return best ? { seconds: best.seconds, date: best.date, source: best.source === 'manual' ? 'manual' : 'gps' } : null;
}
