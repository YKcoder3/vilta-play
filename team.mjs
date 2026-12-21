// Teams: joining or creating a team, members, team rankings, practice tasks and team matches.
// The preview keeps everything on this device; teammates and other teams are fictional demo data.
import { clock, dateKey, bestFor, startList } from './core.mjs';

export const SPORTS = ['陸上', 'サッカー', 'バスケットボール', '野球', 'ラグビー', 'ハンドボール', 'テニス', 'その他'];
export const ORGS = [['school', '学校（部活）'], ['club', 'クラブ']];
export const AGES = [['es', '小学生'], ['jhs', '中学生'], ['hs', '高校生'], ['univ', '大学生'], ['adult', '社会人（〜30代）'], ['mid', '40〜50代'], ['over50', '50代以上']];
export const ROLES = [['player', '選手'], ['coach', 'コーチ']];
export const TEAM_EVENTS = [[1500, '1500m'], [3000, '3000m'], [5000, '5000m'], [10000, '10km']];
export const SCOPES = [['sport', '競技順位'], ['all', '全体順位'], ['age', '年齢別'], ['sport_age', '競技＋年齢別']];
export const LEAGUE_METRICS = [['distance', '平均走行距離'], ['time', '平均タイム'], ['ace', 'エース3人']];
export const INTERNAL_METRICS = [['distance', '合計距離'], ['runs', '走った回数'], ['best', '種目別ベスト'], ['avg', '種目別平均']];
export const ageName = id => (AGES.find(a => a[0] === id) || [, ''])[1];
export const orgName = id => (ORGS.find(a => a[0] === id) || [, ''])[1];

const KEY = 'vilta.myteam.v1';
const store = globalThis.localStorage;
export function loadTeam() {
  try { const t = JSON.parse(store?.getItem(KEY) || 'null'); return t && typeof t === 'object' ? t : null; } catch { return null; }
}
export function saveTeam(t) { try { t ? store?.setItem(KEY, JSON.stringify(t)) : store?.removeItem(KEY); } catch {} }

const rng = seed => { let x = (seed >>> 0) || 7; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };
const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h; };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const makeCode = (seed = Date.now()) => { const r = rng(hash(String(seed))); return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(r() * CODE_CHARS.length)]).join(''); };
export const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

// Typical 5 km level by age group, so fictional teams look plausible.
const AGE_BASE = { es: 27 * 60, jhs: 21 * 60, hs: 18.5 * 60, univ: 18 * 60, adult: 23 * 60, mid: 25 * 60, over50: 28 * 60 };
const SPORT_ADJ = { '陸上': .9, 'サッカー': 1, 'ラグビー': 1.06, 'バスケットボール': 1.02, 'ハンドボール': 1.02, '野球': 1.08, 'テニス': 1.05, 'その他': 1.08 };
const riegel = (fiveK, m) => fiveK * Math.pow(m / 5000, 1.06);

function fakeMember(r, i, base, name, bib) {
  const level = base * (0.86 + r() * 0.34), events = {};
  for (const [m] of TEAM_EVENTS) {
    if (m === 10000 && r() < .35) continue;
    const best = Math.round(riegel(level, m)), avg = Math.round(best * (1.03 + r() * .06));
    events[m] = { best, avg, count: 1 + Math.floor(r() * 6) };
  }
  return { id: 'm' + i, name, bib, role: 'player', monthMeters: Math.round((30 + r() * 120) * 1000), runs: 4 + Math.floor(r() * 18), events, demo: true };
}

export function createTeam({ name, sport, org, orgLabel, age, role }, now = Date.now()) {
  const code = makeCode(now + name);
  const t = { id: 't' + now.toString(36), name: String(name || '').trim().slice(0, 30) || 'マイチーム', sport: SPORTS.includes(sport) ? sport : 'その他',
    org: org === 'club' ? 'club' : 'school', orgLabel: String(orgLabel || '').trim().slice(0, 30), age: AGES.some(a => a[0] === age) ? age : 'adult',
    role: role === 'coach' ? 'coach' : 'player', code, createdAt: now, tasks: [], matches: [], members: [] };
  t.members = seedMembers(t);
  t.tasks = [{ id: 'k1', title: '5km ペース走', detail: '目標ペースで一定に', date: dateKey(new Date(now + 864e5)), by: 'コーチ（デモ）', done: ['m2', 'm5'] }];
  return t;
}
export function joinTeam(code, role, now = Date.now()) {
  const c = cleanCode(code);
  if (c.length < 4) return null;
  const r = rng(hash(c)), sport = SPORTS[Math.floor(r() * 3)], age = AGES[1 + Math.floor(r() * 4)][0];
  const t = createTeam({ name: (sport === '陸上' ? '陸上競技部' : sport + '部') + '（デモ）', sport, org: 'school', orgLabel: '体験校', age, role }, now);
  t.code = c; t.joined = true;
  return t;
}
export function seedMembers(t) {
  const r = rng(hash(t.code + t.name)), list = startList(8, hash(t.code) % 100000 + 3), base = AGE_BASE[t.age] * (SPORT_ADJ[t.sport] || 1);
  const out = list.map((x, i) => fakeMember(r, i + 1, base, x.name + '（デモ）', x.bib));
  if (t.role !== 'coach') out.push({ id: 'coach', name: '監督（デモ）', bib: '', role: 'coach', monthMeters: 0, runs: 0, events: {}, demo: true });
  return out;
}

// Your own figures, from records on this device.
export function myMember(records, { name = 'あなた', bib = '', role = 'player', now = new Date() } = {}) {
  const real = records.filter(r => r.source !== 'demo'), month = dateKey(new Date(now.getFullYear(), now.getMonth(), 1));
  const events = {};
  for (const [m] of TEAM_EVENTS) {
    const runs = real.filter(r => r.source === 'gps' && r.completed && r.target === m);
    const b = bestFor(records, m);
    if (b) events[m] = { best: b.seconds, avg: Math.round(runs.reduce((a, r) => a + r.seconds, 0) / runs.length), count: runs.length };
  }
  return { id: 'you', name, bib, role, you: true, monthMeters: real.filter(r => r.date >= month).reduce((a, r) => a + r.meters, 0), runs: real.length, events };
}
export const roster = (team, me) => [...(team.members || []).filter(m => !(team.role === 'coach' && m.id === 'coach')), { ...me, role: team.role }];
export const athletes = list => list.filter(m => m.role !== 'coach');

// Ranking inside the team.
export function internalRanking(list, metric = 'distance', event = 5000) {
  const ath = athletes(list);
  if (metric === 'distance') return ath.map(m => ({ ...m, value: m.monthMeters, label: (m.monthMeters / 1000).toFixed(1) + ' km' })).sort((a, b) => b.value - a.value).map(rankIt);
  if (metric === 'runs') return ath.map(m => ({ ...m, value: m.runs, label: m.runs + ' 回' })).sort((a, b) => b.value - a.value).map(rankIt);
  const key = metric === 'avg' ? 'avg' : 'best';
  return ath.filter(m => m.events?.[event]?.[key]).map(m => ({ ...m, value: m.events[event][key], label: clock(m.events[event][key]) })).sort((a, b) => a.value - b.value).map(rankIt);
}
function rankIt(r, i, arr) { const prev = arr[i - 1]; r.rank = prev && prev.value === r.value ? prev.rank : i + 1; return r; }

// Team summary used for the league tables.
export function teamSummary(name, list, meta) {
  const ath = athletes(list), sum = { name, ...meta, size: ath.length, avgDistance: ath.length ? ath.reduce((a, m) => a + m.monthMeters, 0) / ath.length : 0, avgTime: {}, ace: {} };
  for (const [m] of TEAM_EVENTS) {
    const timed = ath.filter(x => x.events?.[m]?.best).sort((a, b) => a.events[m].best - b.events[m].best);
    if (timed.length) sum.avgTime[m] = timed.reduce((a, x) => a + x.events[m].best, 0) / timed.length;
    if (timed.length >= 3) { const top = timed.slice(0, 3); sum.ace[m] = { avg: top.reduce((a, x) => a + x.events[m].best, 0) / 3, names: top.map(x => ({ name: x.name, time: x.events[m].best })) }; }
  }
  return sum;
}
// Fictional teams across sports and age groups.
export function leagueTeams(seed = 1) {
  const r = rng(seed * 7919 + 11), out = [];
  const names = ['青葉', '桜丘', '港南', '北斗', '若葉', '白鷺', '緑ヶ丘', '朝日', '明星', '翔陽', '東雲', '大和', '星野', '常盤', '旭', '光陵'];
  let k = 0;
  for (const sport of SPORTS.slice(0, 5)) for (const [age] of AGES) {
    if (r() < .45) continue;
    const name = names[k++ % names.length] + (age === 'es' || age === 'adult' || age === 'mid' || age === 'over50' ? (sport === '陸上' ? 'ランニングクラブ' : sport + 'クラブ') : (sport === '陸上' ? '陸上部' : sport + '部'));
    const code = 'L' + k, base = AGE_BASE[age] * (SPORT_ADJ[sport] || 1), list = startList(8, k * 31 + seed).map((x, i) => fakeMember(r, i, base, x.name, x.bib));
    out.push(teamSummary(name, list, { sport, age, code, demo: true }));
  }
  return out;
}
export function leagueTable(teams, mine, { scope = 'sport', metric = 'distance', event = 5000 } = {}) {
  const pool = [mine, ...teams].filter(t => scope === 'all' || (scope === 'sport' && t.sport === mine.sport) || (scope === 'age' && t.age === mine.age) || (scope === 'sport_age' && t.sport === mine.sport && t.age === mine.age));
  let rows;
  if (metric === 'distance') rows = pool.map(t => ({ t, value: t.avgDistance, label: (t.avgDistance / 1000).toFixed(1) + ' km' })).sort((a, b) => b.value - a.value);
  else if (metric === 'time') rows = pool.filter(t => t.avgTime[event]).map(t => ({ t, value: t.avgTime[event], label: clock(t.avgTime[event]) })).sort((a, b) => a.value - b.value);
  else rows = pool.filter(t => t.ace[event]).map(t => ({ t, value: t.ace[event].avg, label: clock(t.ace[event].avg), aces: t.ace[event].names })).sort((a, b) => a.value - b.value);
  return rows.map((r, i) => ({ ...r, rank: i + 1, mine: r.t === mine }));
}

// Team race: teammates run at the pace of their best time near the chosen distance.
export function teamRaceField(list, target) {
  const ev = TEAM_EVENTS.map(e => e[0]).sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
  const colors = ['#7bd5e6', '#72b4f3', '#f4ce6d', '#a8dc8b', '#c2a2fa', '#ff9fb6', '#ffb36b', '#8fe3c8'];
  const lanes = [-2.65, -1.4, 1.35, 2.65, -.58, 2.0, -2.05, .25];
  return athletes(list).filter(m => !m.you).map(m => {
    const e = ev.find(x => m.events?.[x]?.best);
    if (!e) return null;
    const fiveK = m.events[e].best * Math.pow(5000 / e, 1.06), paceSeconds = Math.round(fiveK * Math.pow(target / 5000, 1.06) / (target / 1000));
    return { id: 'mate-' + m.id, name: m.name.replace('（デモ）', ''), bib: m.bib, paceSeconds, finishTime: target / 1000 * paceSeconds };
  }).filter(Boolean).slice(0, 8).map((r, i) => ({ ...r, color: colors[i], lane: lanes[i], hue: i * 40 }));
}
