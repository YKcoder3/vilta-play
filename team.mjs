// Teams: joining or creating a team, members, rankings, practice tasks, team races and team-vs-team cups.
// The preview keeps everything on this device; teammates and other teams are fictional demo data.
import { clock, dateKey, startList } from './core.mjs';

export const SPORTS = ['陸上', 'サッカー', 'バスケットボール', '野球', 'ラグビー', 'ハンドボール', 'テニス', 'その他'];
export const ORGS = [['school', '学校（部活）'], ['club', 'クラブ']];
export const AGES = [['es', '小学生'], ['jhs', '中学生'], ['hs', '高校生'], ['univ', '大学生'], ['adult', '社会人（〜30代）'], ['mid', '40〜50代'], ['over50', '50代以上']];
export const ROLES = [['player', '選手'], ['coach', 'コーチ・監督']];
// Events (種目). Distances are timed; shuttle run counts laps; Yo-Yo counts metres; interval is the average 400 m rep.
export const EVENTS = [
  { id: '1000', label: '1km', unit: 'time', m: 1000 }, { id: '3000', label: '3km', unit: 'time', m: 3000 },
  { id: '5000', label: '5km', unit: 'time', m: 5000 }, { id: '10000', label: '10km', unit: 'time', m: 10000 },
  { id: '21097.5', label: 'ハーフ', unit: 'time', m: 21097.5 }, { id: '42195', label: 'フル', unit: 'time', m: 42195 },
  { id: 'shuttle', label: 'シャトルラン', unit: 'count' }, { id: 'yoyo', label: 'Yo-Yo test', unit: 'meters' },
  { id: 'interval', label: 'インターバル走', unit: 'time', note: '400mあたり' },
];
export const eventInfo = id => EVENTS.find(e => e.id === String(id)) || EVENTS[2];
export const lowerIsBetter = ev => eventInfo(ev).unit === 'time';
export const showValue = (ev, v) => { const u = eventInfo(ev).unit; return u === 'time' ? clock(v) : u === 'count' ? Math.round(v) + '回' : Math.round(v) + ' m'; };
export const INTERNAL_CATS = [['distance', '走行距離'], ['sessions', 'ラン/トレーニング回数'], ['record', '平均タイム/回数/m']];
export const LEAGUE_GROUPS = [['all', '全チーム'], ['sport', '競技'], ['age', '年齢別'], ['sport_age', '競技＋年齢']];
export const LEAGUE_CATS = [['distance', '平均走行距離'], ['sessions', 'ラン/トレーニング回数'], ['record', '平均タイム/回数/m'], ['ace', 'エース3人']];
export const ageName = id => (AGES.find(a => a[0] === id) || [, ''])[1];

const KEY = 'vilta.myteam.v2';
const store = globalThis.localStorage;
export function loadTeam() { try { const t = JSON.parse(store?.getItem(KEY) || 'null'); return t && typeof t === 'object' ? t : null; } catch { return null; } }
export function saveTeam(t) { try { t ? store?.setItem(KEY, JSON.stringify(t)) : store?.removeItem(KEY); } catch {} }

const rng = seed => { let x = (seed >>> 0) || 7; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };
const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h; };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const makeCode = (seed = Date.now()) => { const r = rng(hash(String(seed))); return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(r() * CODE_CHARS.length)]).join(''); };
export const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

const AGE_BASE = { es: 27 * 60, jhs: 21 * 60, hs: 18.5 * 60, univ: 18 * 60, adult: 23 * 60, mid: 25 * 60, over50: 28 * 60 };
const SPORT_ADJ = { '陸上': .9, 'サッカー': 1, 'ラグビー': 1.06, 'バスケットボール': 1.02, 'ハンドボール': 1.02, '野球': 1.08, 'テニス': 1.05, 'その他': 1.08 };
const riegel = (fiveK, m) => fiveK * Math.pow(m / 5000, 1.06);

// A fictional member whose events fit one fitness level (their 5 km time).
function fakeMember(r, i, base, name, bib) {
  const level = base * (0.86 + r() * 0.34), events = {}, mins = level / 60;
  const add = (id, best, worse) => { events[id] = { best, avg: worse, count: 1 + Math.floor(r() * 6) }; };
  for (const ev of EVENTS.filter(e => e.unit === 'time' && e.m)) {
    if (ev.m >= 21097.5 && r() < .6) continue;
    if (ev.m === 10000 && r() < .3) continue;
    const best = Math.round(riegel(level, ev.m)); add(ev.id, best, Math.round(best * (1.03 + r() * .06)));
  }
  if (r() < .85) { const c = clampN(Math.round(130 - (mins - 15) * 4.6), 20, 150); add('shuttle', c, Math.round(c * (.88 + r() * .08))); }
  if (r() < .7) { const m = clampN(Math.round((2400 - (mins - 15) * 107) / 40) * 40, 200, 3000); add('yoyo', m, Math.round(m * (.86 + r() * .08) / 40) * 40); }
  if (r() < .75) { const rep = Math.round(level / 5000 * 400 * .9); add('interval', rep, Math.round(rep * (1.02 + r() * .05))); }
  return { id: 'm' + i, name, bib, role: 'player', monthMeters: Math.round((30 + r() * 120) * 1000), sessions: 5 + Math.floor(r() * 22), events, demo: true };
}

export function createTeam({ name, sport, org, orgLabel, age, role }, now = Date.now()) {
  const t = { id: 't' + now.toString(36), name: String(name || '').trim().slice(0, 30) || 'マイチーム', sport: SPORTS.includes(sport) ? sport : 'その他',
    org: org === 'club' ? 'club' : 'school', orgLabel: String(orgLabel || '').trim().slice(0, 30), age: AGES.some(a => a[0] === age) ? age : 'adult',
    role: role === 'coach' ? 'coach' : 'player', code: makeCode(now + name), createdAt: now, coachOnlyTasks: false, tasks: [], slots: ['06:30', '12:15', '19:00', '21:00'], slotEntries: {}, cupEntries: {} };
  t.members = seedMembers(t);
  t.tasks = [{ id: 'k1', title: '5km ペース走', detail: '目標ペースで一定に', date: dateKey(new Date(now + 864e5)), by: '監督（デモ）', done: ['m2', 'm5'] }];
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
  if (t.role !== 'coach') out.push({ id: 'coach', name: '監督（デモ）', bib: '', role: 'coach', monthMeters: 0, sessions: 0, events: {}, demo: true });
  return out;
}

// Your own figures, from this device. Anything you chose not to show the team is left out.
export function myMember(records, fitness = [], { name = 'あなた', bib = '', role = 'player', privacy = {}, now = new Date() } = {}) {
  const real = records.filter(r => r.source !== 'demo'), month = dateKey(new Date(now.getFullYear(), now.getMonth(), 1)), events = {};
  for (const ev of EVENTS.filter(e => e.m)) {
    const runs = real.filter(r => r.source === 'gps' && r.completed && r.target === ev.m);
    if (runs.length) events[ev.id] = { best: Math.min(...runs.map(r => r.seconds)), avg: Math.round(runs.reduce((a, r) => a + r.seconds, 0) / runs.length), count: runs.length };
  }
  for (const kind of ['shuttle', 'yoyo']) {
    const xs = fitness.filter(f => f.kind === kind && f.meters > 0).map(f => kind === 'shuttle' ? f.meters / 20 : f.meters);
    if (xs.length) events[kind] = { best: Math.max(...xs), avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), count: xs.length };
  }
  const reps = real.filter(r => r.menu?.log?.length).flatMap(r => r.menu.log.map(x => x.seconds * 400 / (x.meters || r.menu.meters || 400)));
  if (reps.length) events.interval = { best: Math.round(Math.min(...reps)), avg: Math.round(reps.reduce((a, b) => a + b, 0) / reps.length), count: reps.length };
  const show = { pbs: privacy.pbs !== false, runs: privacy.runs !== false, distance: privacy.distance !== false };
  return { id: 'you', name, bib, role, you: true, hidden: { pbs: !show.pbs, runs: !show.runs, distance: !show.distance },
    monthMeters: show.distance ? real.filter(r => r.date >= month).reduce((a, r) => a + r.meters, 0) : null,
    sessions: show.runs ? real.length + fitness.length : null, events: show.pbs ? events : {} };
}
export const roster = (team, me) => [...(team.members || []), { ...me, role: team.role }];
export const athletes = list => list.filter(m => m.role !== 'coach');

function rankRows(rows, low) {
  rows.sort((a, b) => (low ? a.value - b.value : b.value - a.value));
  rows.forEach((r, i) => { r.rank = i && rows[i - 1].value === r.value ? rows[i - 1].rank : i + 1; });
  return rows;
}
// Ranking inside the team. People who hide a figure are listed as 非公開 and are not ranked.
export function internalRanking(list, cat = 'distance', ev = '5000') {
  const ath = athletes(list), hiddenKey = cat === 'distance' ? 'distance' : cat === 'sessions' ? 'runs' : 'pbs';
  let rows;
  if (cat === 'distance') rows = ath.filter(m => m.monthMeters != null).map(m => ({ ...m, value: m.monthMeters, label: (m.monthMeters / 1000).toFixed(1) + ' km' }));
  else if (cat === 'sessions') rows = ath.filter(m => m.sessions != null).map(m => ({ ...m, value: m.sessions, label: m.sessions + ' 回' }));
  else rows = ath.filter(m => m.events?.[ev]?.avg).map(m => ({ ...m, value: m.events[ev].avg, label: showValue(ev, m.events[ev].avg), sub: '最高 ' + showValue(ev, m.events[ev].best) + '　' + m.events[ev].count + '回' }));
  return { rows: rankRows(rows, cat === 'record' && lowerIsBetter(ev)), hidden: ath.filter(m => m.hidden?.[hiddenKey]) };
}

// Team figures for the league tables.
export function teamSummary(name, list, meta) {
  const ath = athletes(list), avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const sum = { name, ...meta, size: ath.length, avgDistance: avg(ath.filter(m => m.monthMeters != null).map(m => m.monthMeters)),
    avgSessions: avg(ath.filter(m => m.sessions != null).map(m => m.sessions)), record: {}, ace: {}, bests: {} };
  for (const ev of EVENTS) {
    const has = ath.filter(m => m.events?.[ev.id]);
    if (has.length) sum.record[ev.id] = avg(has.map(m => m.events[ev.id].avg));
    const sorted = has.sort((a, b) => (lowerIsBetter(ev.id) ? 1 : -1) * (a.events[ev.id].best - b.events[ev.id].best));
    sum.bests[ev.id] = sorted.map(m => ({ id: m.id, name: m.name, value: m.events[ev.id].best }));
    if (sorted.length >= 3) sum.ace[ev.id] = { avg: avg(sorted.slice(0, 3).map(m => m.events[ev.id].best)), names: sum.bests[ev.id].slice(0, 3) };
  }
  return sum;
}
export function leagueTeams(seed = 1) {
  const r = rng(seed * 7919 + 11), out = [];
  const names = ['青葉', '桜丘', '港南', '北斗', '若葉', '白鷺', '緑ヶ丘', '朝日', '明星', '翔陽', '東雲', '大和', '星野', '常盤', '旭', '光陵'];
  let k = 0;
  for (const sport of SPORTS.slice(0, 5)) for (const [age] of AGES) {
    if (r() < .45) continue;
    const club = ['es', 'adult', 'mid', 'over50'].includes(age), name = names[k++ % names.length] + (club ? (sport === '陸上' ? 'ランニングクラブ' : sport + 'クラブ') : (sport === '陸上' ? '陸上部' : sport + '部'));
    const base = AGE_BASE[age] * (SPORT_ADJ[sport] || 1), list = startList(8, k * 31 + seed).map((x, i) => fakeMember(r, i, base, x.name, x.bib));
    out.push(teamSummary(name, list, { sport, age, code: 'L' + k, demo: true }));
  }
  return out;
}
export function leagueTable(teams, mine, { group = 'sport', cat = 'distance', ev = '5000' } = {}) {
  const pool = [mine, ...teams].filter(t => group === 'all' || (group === 'sport' && t.sport === mine.sport) || (group === 'age' && t.age === mine.age) || (group === 'sport_age' && t.sport === mine.sport && t.age === mine.age));
  let rows;
  if (cat === 'distance') rows = pool.filter(t => t.avgDistance != null).map(t => ({ t, value: t.avgDistance, label: (t.avgDistance / 1000).toFixed(1) + ' km' }));
  else if (cat === 'sessions') rows = pool.filter(t => t.avgSessions != null).map(t => ({ t, value: t.avgSessions, label: t.avgSessions.toFixed(1) + ' 回' }));
  else if (cat === 'record') rows = pool.filter(t => t.record[ev] != null).map(t => ({ t, value: t.record[ev], label: showValue(ev, t.record[ev]) }));
  else rows = pool.filter(t => t.ace[ev]).map(t => ({ t, value: t.ace[ev].avg, label: showValue(ev, t.ace[ev].avg), aces: t.ace[ev].names }));
  const low = (cat === 'record' || cat === 'ace') && lowerIsBetter(ev);
  return rankRows(rows, low).map(r => ({ ...r, mine: r.t === mine }));
}

// Team race: teammates run at the pace of their best time near the chosen distance.
export function teamRaceField(list, target) {
  const timed = EVENTS.filter(e => e.m).sort((a, b) => Math.abs(a.m - target) - Math.abs(b.m - target));
  const colors = ['#7bd5e6', '#72b4f3', '#f4ce6d', '#a8dc8b', '#c2a2fa', '#ff9fb6', '#ffb36b', '#8fe3c8'];
  const lanes = [-2.65, -1.4, 1.35, 2.65, -.58, 2.0, -2.05, .25];
  return athletes(list).filter(m => !m.you).map(m => {
    const e = timed.find(x => m.events?.[x.id]?.best);
    if (!e) return null;
    const fiveK = m.events[e.id].best * Math.pow(5000 / e.m, 1.06), paceSeconds = Math.round(fiveK * Math.pow(target / 5000, 1.06) / (target / 1000));
    return { id: 'mate-' + m.id, name: m.name.replace('（デモ）', ''), bib: m.bib, paceSeconds, finishTime: target / 1000 * paceSeconds };
  }).filter(Boolean).slice(0, 8).map((r, i) => ({ ...r, color: colors[i], lane: lanes[i], hue: i * 40 }));
}

// Team-vs-team cups: every team fields the same number of runners; the team average decides the order.
export function teamCups(now = Date.now()) {
  const d = new Date(now), sat = new Date(d.getFullYear(), d.getMonth(), d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  return [
    { id: 'tc-5k-' + dateKey(sat), name: '冬季チーム対抗5km', ev: '5000', size: 5, date: dateKey(sat), deadline: dateKey(new Date(sat - 864e5)) },
    { id: 'tc-3k-' + dateKey(sat), name: 'スピード対抗3km', ev: '3000', size: 3, date: dateKey(sat), deadline: dateKey(new Date(sat - 864e5)) },
    { id: 'tc-yoyo-' + dateKey(sat), name: 'Yo-Yo test 対抗戦', ev: 'yoyo', size: 6, date: dateKey(new Date(+sat + 864e5)), deadline: dateKey(sat) },
  ];
}
const average = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
export function teamCupStandings(cup, mine, teams, chosen) {
  const own = chosen.map(id => mine.bests[cup.ev]?.find(b => b.id === id)?.value).filter(v => v != null);
  const rows = teams.filter(t => (t.bests[cup.ev] || []).length >= cup.size).slice(0, 9).map(t => ({ name: t.name, value: average(t.bests[cup.ev].slice(0, cup.size).map(b => b.value)) }));
  if (own.length === cup.size) rows.push({ name: mine.name, value: average(own), mine: true });
  return rankRows(rows, lowerIsBetter(cup.ev)).map(r => ({ ...r, label: showValue(cup.ev, r.value) }));
}
// Daily slots for in-team races. A slot stays open for 30 minutes.
export function slotTimes(team, now = Date.now()) {
  const d = new Date(now), out = [];
  for (const day of [0, 1]) for (const hm of [...(team.slots || [])].sort()) {
    const [h, m] = hm.split(':').map(Number), at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, h, m).getTime();
    if (at + 30 * 60000 > now) out.push({ id: dateKey(new Date(at)) + ' ' + hm, at, open: now >= at, label: (day ? '明日 ' : '今日 ') + hm });
  }
  return out.slice(0, 4);
}
export function slotMates(team, slotId) {
  const r = rng(hash(slotId + team.code));
  return athletes(team.members || []).filter(() => r() < .45);
}
