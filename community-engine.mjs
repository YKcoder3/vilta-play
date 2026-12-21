/* Community features for the private development server: activity feed, cheers and comments,
   shared stats for friend/team rankings, teams and self-hosted tournaments (cups).
   Everything is visible only to the author, approved friends and teammates. Nothing is public. */
import { dateKey } from './core.mjs';

export const SHARE_OPTIONS = ['both', 'friends', 'team', 'none'];
export const DIVISION_IDS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'];
export const PB_DISTANCES = [1000, 3000, 5000, 10000, 21097.5, 42195];
const CLIENT_POST_TYPES = ['note', 'run', 'pb', 'cpu_win', 'shuttle', 'yoyo', 'division_up'];
const MAX_POSTS = 60, MAX_COMMENTS = 30, MAX_TEAMS_EACH = 5, MAX_CUPS_EACH = 10, MAX_GROUPS = 2000;
const DAY = 24 * 60 * 60 * 1000;
// Fastest plausible average pace: just under the 100 m world record (about 10.4 m/s).
const MIN_PACE = 95;

const cleanText = (x, max) =>
  typeof x === 'string'
    ? Array.from(x.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim())
        .slice(0, max)
        .join('')
    : '';
const isDate = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x + 'T12:00:00'));
const finite = (x, min, max) => Number.isFinite(+x) && +x >= min && +x <= max;

export function createCommunity({ now, profiles, fail, randomId, randomCode, initial = {} }) {
  const teams = new Map((initial.teams || []).map(t => [t.id, t]));
  const cups = new Map((initial.cups || []).map(c => [c.id, c]));
  const today = () => dateKey(new Date(now()));

  function prepare(p) {
    if (!SHARE_OPTIONS.includes(p.share)) p.share = 'both';
    if (!Array.isArray(p.posts)) p.posts = [];
    if (!p.stats || typeof p.stats !== 'object') p.stats = null;
    return p;
  }
  for (const p of profiles.values()) prepare(p);

  const teamsOf = p => [...teams.values()].filter(t => t.members.some(m => m.id === p.id));
  const sharesTeam = (a, b) => teamsOf(a).some(t => t.members.some(m => m.id === b.id));
  function canSee(viewer, author) {
    if (!author) return false;
    if (viewer.id === author.id) return true;
    if (author.share === 'none') return false;
    if ((author.share === 'both' || author.share === 'friends') && author.friends.includes(viewer.id)) return true;
    if ((author.share === 'both' || author.share === 'team') && sharesTeam(author, viewer)) return true;
    return false;
  }
  const uniqueCode = (taken, length) => {
    let code;
    do code = randomCode(length);
    while (taken(code));
    return code;
  };

  function addPost(p, type, data) {
    prepare(p);
    p.posts.unshift({ id: randomId(), type, data, at: now(), cheers: [], comments: [] });
    p.posts = p.posts.slice(0, MAX_POSTS);
  }
  function findPost(id) {
    for (const author of profiles.values()) {
      const post = (author.posts || []).find(x => x.id === id);
      if (post) return { author, post };
    }
    fail('投稿が見つかりません。', 404);
  }

  function sanitizeStats(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) fail('記録データが無効です。');
    const out = {
      weekMeters: finite(s.weekMeters, 0, 2000000) ? Math.round(+s.weekMeters) : 0,
      weekRuns: finite(s.weekRuns, 0, 500) ? Math.round(+s.weekRuns) : 0,
      totalMeters: finite(s.totalMeters, 0, 100000000) ? Math.round(+s.totalMeters) : 0,
      totalRuns: finite(s.totalRuns, 0, 100000) ? Math.round(+s.totalRuns) : 0,
      pbs: {},
      shuttle: finite(s.shuttle, 0, 300) ? Math.round(+s.shuttle) : 0,
      yoyo: finite(s.yoyo, 0, 5000) ? Math.round(+s.yoyo) : 0,
      division: DIVISION_IDS.includes(s.division) ? s.division : null,
      cpuLevel: cleanText(s.cpuLevel, 10) || null,
      updated: now(),
    };
    const pbs = s.pbs && typeof s.pbs === 'object' ? s.pbs : {};
    for (const d of PB_DISTANCES) {
      const v = pbs[d];
      if (finite(v, (d / 1000) * MIN_PACE, 200000)) out.pbs[d] = Math.round(+v * 10) / 10;
    }
    // What the runner chose not to show. Hidden values are dropped here, not just hidden on screen.
    const h = s.hidden && typeof s.hidden === 'object' ? s.hidden : {};
    out.hidden = { titles: !!h.titles, pbs: !!h.pbs, runs: !!h.runs, distance: !!h.distance };
    if (out.hidden.pbs) { out.pbs = {}; out.shuttle = 0; out.yoyo = 0; }
    if (out.hidden.runs) { out.weekRuns = 0; out.totalRuns = 0; }
    if (out.hidden.distance) { out.weekMeters = 0; out.totalMeters = 0; }
    if (Array.isArray(s.titles) && !out.hidden.titles) out.titles = s.titles.slice(0, 12).map(t => cleanText(t, 24)).filter(Boolean);
    return out;
  }

  function sanitizePost(type, d) {
    if (!CLIENT_POST_TYPES.includes(type)) fail('投稿の種類が無効です。');
    d = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    const meters = () => {
      if (!finite(d.meters, 100, 500000)) fail('距離が無効です。');
      return Math.round(+d.meters * 10) / 10;
    };
    const seconds = m => {
      if (!finite(d.seconds, (m / 1000) * MIN_PACE, 200000)) fail('タイムが無効です。');
      return Math.round(+d.seconds * 10) / 10;
    };
    if (type === 'note') {
      const text = cleanText(d.text, 140);
      if (!text) fail('ひとことを入力してください。');
      return { text };
    }
    if (type === 'pb') {
      const m = meters();
      return { meters: m, seconds: seconds(m), source: d.source === 'manual' ? 'manual' : 'gps' };
    }
    if (type === 'run') {
      const m = meters();
      const out = d.hideTime ? { meters: m, hideTime: true, source: d.source === 'manual' ? 'manual' : 'gps' } : { meters: m, seconds: seconds(m), source: d.source === 'manual' ? 'manual' : 'gps' };
      const title = cleanText(d.title, 30), caption = cleanText(d.caption, 140);
      if (title) out.title = title;
      if (caption) out.caption = caption;
      if (typeof d.photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d.photo) && d.photo.length <= 160000) out.photo = d.photo;
      if (Array.isArray(d.route) && d.route.length >= 2 && d.route.length <= 120 &&
        d.route.every(p => Array.isArray(p) && p.length === 2 && finite(p[0], -90, 90) && finite(p[1], -180, 180))) out.route = d.route.map(p => [+p[0], +p[1]]);
      return out;
    }
    if (type === 'cpu_win') {
      const m = meters();
      const level = cleanText(d.level, 10);
      if (!level) fail('レベルが無効です。');
      return { meters: m, seconds: seconds(m), level };
    }
    if (type === 'shuttle') {
      if (!Number.isInteger(+d.count) || !finite(d.count, 1, 300)) fail('回数が無効です。');
      return { count: +d.count };
    }
    if (type === 'yoyo') {
      if (!Number.isInteger(+d.meters) || !finite(d.meters, 40, 5000) || +d.meters % 40) fail('距離が無効です。');
      return { meters: +d.meters };
    }
    if (!DIVISION_IDS.includes(d.division)) fail('階級が無効です。');
    return { division: d.division };
  }

  function cupStatus(c) {
    const t = today();
    return t < c.start ? 'upcoming' : t > c.end ? 'ended' : 'open';
  }
  function cupRanking(c) {
    const rows = Object.entries(c.results || {})
      .filter(([id]) => c.entrants.includes(id) && profiles.has(id))
      .map(([id, r]) => ({ id, name: profiles.get(id).name, seconds: r.seconds, source: r.source, date: r.date }))
      .sort((a, b) => a.seconds - b.seconds);
    let rank = 1;
    return rows.map((r, i) => {
      if (i && Math.abs(r.seconds - rows[i - 1].seconds) >= 0.05) rank = i + 1;
      return { ...r, rank };
    });
  }
  function finalizeCups() {
    let changed = false;
    for (const c of cups.values()) {
      if (c.finalized || cupStatus(c) !== 'ended') continue;
      c.finalized = true;
      changed = true;
      const ranking = cupRanking(c);
      if (ranking.length < 2) continue;
      for (const r of ranking.filter(x => x.rank <= 3)) {
        addPost(profiles.get(r.id), 'cup_place', {
          cupId: c.id,
          name: c.name,
          rank: r.rank,
          entrants: ranking.length,
          meters: c.meters,
          seconds: r.seconds,
        });
      }
    }
    return changed;
  }

  function view(p) {
    prepare(p);
    finalizeCups();
    const myTeams = teamsOf(p);
    const people = new Map();
    const addPerson = (id, how) => {
      const q = profiles.get(id);
      if (!q || q.id === p.id) return;
      const row = people.get(id) || { id, name: q.name, friend: false, teams: [], stats: null };
      if (how === 'friend') row.friend = true;
      else row.teams.push(how);
      if (canSee(p, prepare(q))) row.stats = q.stats;
      people.set(id, row);
    };
    for (const id of p.friends) addPerson(id, 'friend');
    for (const t of myTeams) for (const m of t.members) addPerson(m.id, t.id);

    const authors = [p, ...[...people.keys()].map(id => profiles.get(id))].filter(a => canSee(p, a));
    const feed = authors
      .flatMap(a =>
        a.posts.map(x => ({
          id: x.id,
          type: x.type,
          data: x.data,
          at: x.at,
          mine: a.id === p.id,
          author: { id: a.id, name: a.name },
          cheers: x.cheers.length,
          cheered: x.cheers.includes(p.id),
          comments: x.comments
            .filter(c => profiles.has(c.from))
            .map(c => ({
              id: c.id,
              text: c.text,
              at: c.at,
              name: profiles.get(c.from).name,
              mine: c.from === p.id,
              removable: c.from === p.id || a.id === p.id,
            })),
        })),
      )
      .sort((a, b) => b.at - a.at)
      .slice(0, 50);

    return {
      share: p.share,
      me: { id: p.id, name: p.name, stats: p.stats },
      people: [...people.values()],
      feed,
      teams: myTeams.map(t => ({
        id: t.id,
        code: t.code,
        name: t.name,
        role: t.members.find(m => m.id === p.id).role,
        members: t.members
          .filter(m => profiles.has(m.id))
          .map(m => ({ id: m.id, name: profiles.get(m.id).name, role: m.role })),
      })),
      cups: [...cups.values()]
        .filter(c => c.entrants.includes(p.id))
        .sort((a, b) => (a.end < b.end ? 1 : -1))
        .map(c => ({
          id: c.id,
          code: c.code,
          name: c.name,
          meters: c.meters,
          start: c.start,
          end: c.end,
          allowManual: c.allowManual,
          status: cupStatus(c),
          isHost: c.hostId === p.id,
          host: profiles.get(c.hostId)?.name || '—',
          entrants: c.entrants.filter(id => profiles.has(id)).map(id => ({ id, name: profiles.get(id).name })),
          ranking: cupRanking(c),
          mine: c.results?.[p.id] || null,
        })),
    };
  }

  const ACTIONS = new Set([
    'community', 'share', 'sync', 'post', 'delete_post', 'cheer', 'comment', 'delete_comment',
    'team_create', 'team_join', 'team_leave', 'cup_create', 'cup_join', 'cup_leave', 'cup_cancel', 'cup_submit',
  ]);

  function command(p, d) {
    prepare(p);
    const a = d.action;
    if (a === 'community') return view(p);
    if (a === 'share') {
      if (!SHARE_OPTIONS.includes(d.share)) fail('共有範囲が無効です。');
      p.share = d.share;
    } else if (a === 'sync') {
      p.stats = sanitizeStats(d.stats);
    } else if (a === 'post') {
      const recent = p.posts.filter(x => now() - x.at < DAY).length;
      if (recent >= 40) fail('今日の投稿数の上限です。', 429);
      addPost(p, d.type, sanitizePost(d.type, d.data));
    } else if (a === 'delete_post') {
      p.posts = p.posts.filter(x => x.id !== d.postId);
    } else if (a === 'cheer' || a === 'comment' || a === 'delete_comment') {
      const { author, post } = findPost(d.postId);
      if (!canSee(p, author)) fail('この投稿は表示できません。', 403);
      if (a === 'cheer') {
        post.cheers = post.cheers.includes(p.id) ? post.cheers.filter(x => x !== p.id) : [...post.cheers, p.id];
      } else if (a === 'comment') {
        const text = cleanText(d.text, 100);
        if (!text) fail('コメントを入力してください。');
        if (post.comments.length >= MAX_COMMENTS) fail('コメント数の上限です。', 429);
        post.comments.push({ id: randomId(), from: p.id, text, at: now() });
      } else {
        const c = post.comments.find(x => x.id === d.commentId);
        if (!c) fail('コメントが見つかりません。', 404);
        if (c.from !== p.id && author.id !== p.id) fail('削除できるのは自分のコメントか自分の投稿へのコメントです。', 403);
        post.comments = post.comments.filter(x => x !== c);
      }
    } else if (a === 'team_create') {
      const name = cleanText(d.name, 30);
      if (!name) fail('チーム名を入力してください。');
      if (teamsOf(p).length >= MAX_TEAMS_EACH) fail('参加できるチーム数の上限です。', 429);
      if (teams.size >= MAX_GROUPS) fail('チーム数の上限です。', 429);
      const code = uniqueCode(c => [...teams.values()].some(t => t.code === c), 6);
      const t = { id: randomId(), code, name, created: now(), members: [{ id: p.id, role: 'coach' }] };
      teams.set(t.id, t);
    } else if (a === 'team_join') {
      const code = String(d.code || '').toUpperCase().replace(/[^A-Z2-9]/g, '');
      const t = [...teams.values()].find(x => x.code === code);
      if (!t) fail('チームコードを確認してください。', 404);
      if (t.members.some(m => m.id === p.id)) fail('すでに参加しています。', 409);
      if (teamsOf(p).length >= MAX_TEAMS_EACH) fail('参加できるチーム数の上限です。', 429);
      if (t.members.length >= 200) fail('チームの人数の上限です。', 429);
      t.members.push({ id: p.id, role: 'member' });
    } else if (a === 'team_leave') {
      const t = teams.get(d.teamId);
      if (!t || !t.members.some(m => m.id === p.id)) fail('チームが見つかりません。', 404);
      t.members = t.members.filter(m => m.id !== p.id);
      if (!t.members.length) teams.delete(t.id);
      else if (!t.members.some(m => m.role === 'coach')) t.members[0].role = 'coach';
    } else if (a === 'cup_create') {
      const name = cleanText(d.name, 30);
      if (!name) fail('大会名を入力してください。');
      if (!finite(d.meters, 100, 42195)) fail('距離は0.1〜42.195kmで設定してください。');
      if (!isDate(d.start) || !isDate(d.end) || d.end < d.start) fail('開催期間を確認してください。');
      if (d.end < today()) fail('終了日が過去の日付です。');
      if (Date.parse(d.end) - Date.parse(d.start) > 62 * DAY) fail('開催期間は最長2か月です。');
      const active = [...cups.values()].filter(c => c.entrants.includes(p.id) && cupStatus(c) !== 'ended');
      if (active.length >= MAX_CUPS_EACH) fail('参加中の大会数の上限です。', 429);
      if (cups.size >= MAX_GROUPS) fail('大会数の上限です。', 429);
      const code = uniqueCode(c => [...cups.values()].some(x => x.code === c), 6);
      const c = {
        id: randomId(),
        code,
        name,
        meters: Math.round(+d.meters * 10) / 10,
        start: d.start,
        end: d.end,
        allowManual: d.allowManual === true,
        hostId: p.id,
        created: now(),
        entrants: [p.id],
        results: {},
        finalized: false,
      };
      cups.set(c.id, c);
      addPost(p, 'cup_created', { cupId: c.id, code, name, meters: c.meters, start: c.start, end: c.end });
    } else if (a === 'cup_join') {
      const code = String(d.code || '').toUpperCase().replace(/[^A-Z2-9]/g, '');
      const c = [...cups.values()].find(x => x.code === code);
      if (!c) fail('大会コードを確認してください。', 404);
      if (cupStatus(c) === 'ended') fail('この大会は終了しています。', 409);
      if (c.entrants.includes(p.id)) fail('すでにエントリーしています。', 409);
      if (c.entrants.length >= 300) fail('エントリー数の上限です。', 429);
      c.entrants.push(p.id);
    } else if (a === 'cup_leave' || a === 'cup_cancel' || a === 'cup_submit') {
      const c = cups.get(d.cupId);
      if (!c || !c.entrants.includes(p.id)) fail('大会が見つかりません。', 404);
      if (a === 'cup_cancel') {
        if (c.hostId !== p.id) fail('大会を中止できるのは主催者だけです。', 403);
        if (cupStatus(c) === 'ended') fail('終了した大会は中止できません。', 409);
        cups.delete(c.id);
        for (const q of profiles.values()) if (q.posts) q.posts = q.posts.filter(x => x.data?.cupId !== c.id);
      } else if (a === 'cup_leave') {
        if (c.hostId === p.id) fail('主催者はエントリーを取り消せません。中止を選んでください。', 409);
        c.entrants = c.entrants.filter(x => x !== p.id);
        delete c.results[p.id];
      } else {
        if (cupStatus(c) !== 'open') fail('記録を提出できるのは開催期間中です。', 409);
        if (!isDate(d.date) || d.date < c.start || d.date > c.end) fail('開催期間中の記録を提出してください。');
        const source = d.source === 'manual' ? 'manual' : 'gps';
        if (source === 'manual' && !c.allowManual) fail('この大会はGPS計測の記録のみです。', 403);
        if (!finite(d.seconds, (c.meters / 1000) * MIN_PACE, 200000)) fail('タイムが無効です。');
        const seconds = Math.round(+d.seconds * 10) / 10;
        const old = c.results[p.id];
        if (!old || seconds < old.seconds) c.results[p.id] = { seconds, source, date: d.date, at: now() };
      }
    } else fail('操作が不明です。');
    return view(p);
  }

  return {
    handles: action => ACTIONS.has(action),
    command,
    prepare,
    dump: () => ({ teams: [...teams.values()], cups: [...cups.values()] }),
  };
}
