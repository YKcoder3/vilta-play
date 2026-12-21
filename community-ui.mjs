/* Community screens inside the friend/social page: feed, rankings, cups, teams and profiles. */
import { clock, dateKey } from './core.mjs';
import {
  METRICS, rankPeople, postText, timeAgo, divisionInfo, distanceName, PB_DISTANCES, cupCandidate,
} from './community.mjs';

export const COMMUNITY_TABS = [
  ['feed', 'フィード'],
  ['rank', 'ランキング'],
  ['teams', 'チーム'],
];

// Each kind of post and each person get their own color so the feed is easy to scan.
const POST_COLORS = {
  note: '#7fb3d5', run: '#7fd1b9', pb: '#ffcf5c', cpu_win: '#ff8a65', shuttle: '#9fa8ff',
  yoyo: '#c39bff', division_up: '#6ee0a8', cup_created: '#78979a', cup_place: '#ffb74d',
};
const AVATAR_COLORS = ['#e06d4e', '#3a9d8f', '#5b7fd6', '#c9883a', '#9a5bc9', '#d0587d', '#4f9d4f', '#2f8fb5'];
const avatarColor = name => {
  let h = 0;
  for (const ch of String(name || '?')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};
const HIDDEN_POSTS = new Set(['cup_created', 'cup_place']);

const SHARE_LABELS = {
  both: 'フレンドとチーム',
  friends: 'フレンドのみ',
  team: 'チームのみ',
  none: '共有しない',
};

const CUP_TEMPLATES = [
  { name: '今週の5km', meters: 5000, days: 7 },
  { name: '1kmタイムトライアル', meters: 1000, days: 3 },
  { name: '10kmチャレンジ', meters: 10000, days: 14 },
  { name: 'ハーフマラソン月間', meters: 21097.5, days: 30 },
];

export function createCommunityUI({
  runCup = () => {},
  openCups = () => {},
  E,
  call,
  notify = () => {},
  getStats = () => null,
  getRecords = () => [],
  getTitles = () => [],
  redraw = () => {},
  onUpdate = () => {},
}) {
  let data = null,
    loading = false,
    viewing = null,
    rankScope = 'friends',
    rankMetric = 'week',
    showCupForm = false,
    lastSynced = '';
  const drafts = { note: '', 'team-name': '', 'team-code': '', 'cup-code': '', 'cup-name': '', 'cup-km': '5', 'cup-manual': false };
  const comments = new Map();
  const openComments = new Set();
  const defaultDates = () => {
    const now = new Date();
    return { start: dateKey(now), end: dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)) };
  };
  drafts['cup-start'] = defaultDates().start;
  drafts['cup-end'] = defaultDates().end;

  function accept(x) {
    data = x;
    onUpdate();
    redraw();
  }
  // Calls run one at a time so a background refresh never drops a tap.
  let queue = Promise.resolve();
  function act(action, params = {}, { silent = false, quiet = false } = {}) {
    const run = async () => {
      try {
        accept(await call({ action, ...params }));
        return true;
      } catch (e) {
        if (!silent) notify(e.message || '接続できません。');
        if (!quiet) redraw();
        return false;
      }
    };
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  }

  // Pushes the latest shareable stats and submits the best qualifying record to each open cup.
  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      const stats = getStats();
      const signature = JSON.stringify(stats);
      if (stats && signature !== lastSynced) {
        if (await act('sync', { stats }, { silent: true, quiet: true })) lastSynced = signature;
      } else {
        await act('community', {}, { silent: true, quiet: true });
      }
      for (const cup of data?.cups || []) {
        if (cup.status !== 'open') continue;
        const best = cupCandidate(getRecords(), cup);
        if (best && (!cup.mine || best.seconds < cup.mine.seconds - 0.05)) {
          await act('cup_submit', { cupId: cup.id, ...best }, { silent: true, quiet: true });
        }
      }
    } finally {
      loading = false;
    }
  }

  async function publish(type, postData) {
    if (!data) await act('community', {}, { silent: true, quiet: true });
    if (!data || data.share === 'none') return false;
    return act('post', { type, data: postData }, { silent: true, quiet: true });
  }

  const me = () => data?.me || null;
  const monogram = name => '<span class="cm-avatar" aria-hidden="true" style="background:' + avatarColor(name) + '">' + E(Array.from(name || '?')[0]) + '</span>';
  const divisionChip = id => {
    const d = divisionInfo(id);
    return d ? '<span class="cm-division" style="--div:' + d.color + '">' + d.name + '</span>' : '';
  };

  // Route drawn as a small inline map shape (no tiles), like a Strava activity preview.
  function routeSvg(route) {
    if (!Array.isArray(route) || route.length < 2) return '';
    const lat = route.map(p => p[0]), lon = route.map(p => p[1]), cos = Math.cos((Math.min(...lat) + Math.max(...lat)) / 2 * Math.PI / 180);
    const w = 600, h = 260, dx = Math.max(1e-5, (Math.max(...lon) - Math.min(...lon)) * cos), dy = Math.max(1e-5, Math.max(...lat) - Math.min(...lat)), sc = Math.min((w - 40) / dx, (h - 40) / dy);
    const xy = p => [((w - dx * sc) / 2 + (p[1] - Math.min(...lon)) * cos * sc).toFixed(1), (h - ((h - dy * sc) / 2 + (p[0] - Math.min(...lat)) * sc)).toFixed(1)];
    const d = 'M' + route.map(p => xy(p).join(' ')).join('L'), [sx, sy] = xy(route[0]), [ex, ey] = xy(route.at(-1));
    return '<svg class="sv-route" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="走ったルート"><rect width="' + w + '" height="' + h + '" fill="#e8ece4"/><path d="' + d + '" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="' + d + '" fill="none" stroke="#e06d4e" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + sx + '" cy="' + sy + '" r="8" fill="#2fbf71" stroke="#fff" stroke-width="3"/><circle cx="' + ex + '" cy="' + ey + '" r="8" fill="#172b3d" stroke="#fff" stroke-width="3"/></svg>';
  }
  const paceOf = (m, s) => (m > 0 ? clock(s / (m / 1000)) : '—');
  function actions(p) {
    return '<div class="sv-actions"><button data-social="c-cheer" data-id="' + E(p.id) + '" aria-pressed="' + p.cheered + '"><span aria-hidden="true">👏</span>' + (p.cheers || '応援') + '</button><button data-social="c-comments" data-id="' + E(p.id) + '" aria-expanded="' + openComments.has(p.id) + '"><span aria-hidden="true">💬</span>' + (p.comments.length || 'コメント') + '</button></div>' +
      (p.comments.length ? '<div class="sv-comments">' + p.comments.slice(-5).map(c => '<p><b>' + E(c.name) + '</b> ' + E(c.text) + (c.removable ? ' <button class="cm-x" data-social="c-delete-comment" data-id="' + E(p.id) + '" data-comment="' + E(c.id) + '" aria-label="コメントを削除">×</button>' : '') + '</p>').join('') + '</div>' : '') +
      (openComments.has(p.id) ? '<div class="cm-comment-line"><input data-social-input="comment:' + E(p.id) + '" maxlength="100" placeholder="コメント・応援メッセージ" value="' + E(comments.get(p.id) || '') + '" aria-label="コメント"><button class="friend-secondary" data-social="c-comment" data-id="' + E(p.id) + '">送信</button></div>' : '');
  }
  function postCard(p, { compact = false } = {}) {
    const t = postText(p), d = p.data || {}, accent = POST_COLORS[p.type] || '#78979a';
    const head = '<div class="sv-head">' + monogram(p.author.name) + '<div class="sv-who"><button class="cm-name" data-social="c-profile" data-id="' + E(p.author.id) + '">' + E(p.author.name) + '</button><small>' + timeAgo(p.at) + (p.type === 'run' ? '　' + (d.source === 'manual' ? '手入力' : 'GPS') : '') + '</small></div>' +
      (p.mine && !compact ? '<button class="cm-x" data-social="c-delete-post" data-id="' + E(p.id) + '" aria-label="投稿を削除">×</button>' : '') + '</div>';
    if (p.type === 'run') {
      return '<article class="sv-post' + (compact ? ' is-compact' : '') + '">' + head +
        '<h3 class="sv-title">' + E(d.title || 'ランニング') + '</h3>' + (d.caption ? '<p class="sv-caption">' + E(d.caption) + '</p>' : '') +
        '<div class="sv-stats"><div><small>距離</small><b>' + (d.meters / 1000).toFixed(2) + '<span> km</span></b></div>' + (d.hideTime ? '<div class="sv-hidden"><small>タイム</small><b>非公開</b></div>' : '<div><small>タイム</small><b>' + clock(d.seconds) + '</b></div><div><small>ペース</small><b>' + paceOf(d.meters, d.seconds) + '<span> /km</span></b></div>') + '</div>' +
        (!compact && (d.photo || d.route) ? '<div class="sv-media' + (d.photo && d.route ? ' two' : '') + '">' + (d.photo ? '<img src="' + E(d.photo) + '" alt="ランの写真" loading="lazy">' : '') + (d.route ? routeSvg(d.route) : '') + '</div>' : '') +
        (compact ? '' : actions(p)) + '</article>';
    }
    return '<article class="sv-post sv-badge' + (compact ? ' is-compact' : '') + '" style="--accent:' + accent + '">' + head +
      '<div class="sv-achieve"><span class="sv-achieve-icon" aria-hidden="true">' + ({ pb: '★', cpu_win: '🏆', shuttle: '⇄', yoyo: '⇄', division_up: '▲', note: '✎' }[p.type] || '●') + '</span><div>' + (t.tag ? '<small>' + E(t.tag) + '</small>' : '') + '<b>' + E(t.title) + '</b>' + (t.detail ? '<small>' + E(t.detail) + '</small>' : '') + '</div></div>' +
      (compact ? '' : actions(p)) + '</article>';
  }

  function feedTab() {
    const share = data.share, posts = data.feed.filter(p => !HIDDEN_POSTS.has(p.type));
    return (share === 'none' ? '<p class="friend-note">共有しない設定のため、あなたの記録はフレンドに表示されません。</p>' : '') +
      (posts.length ? '<div class="sv-feed">' + posts.map(p => postCard(p)).join('') + '</div>'
        : '<div class="sv-empty"><b>まだ投稿はありません</b><p>ランを保存すると、記録の画面から写真つきでシェアできます。</p></div>');
  }

  function rankTab() {
    const scopes = [['friends', 'フレンド'], ...data.teams.map(t => [t.id, t.name])];
    if (!scopes.some(([id]) => id === rankScope)) rankScope = 'friends';
    const team = data.teams.find(t => t.id === rankScope);
    const pool = team
      ? team.members.filter(m => m.id !== me().id).map(m => data.people.find(p => p.id === m.id) || { id: m.id, name: m.name, stats: null })
      : data.people.filter(p => p.friend);
    const rows = rankPeople([{ ...me(), you: true }, ...pool], rankMetric);
    const metric = METRICS.find(m => m.id === rankMetric);
    return (
      '<div class="cm-chips" role="group" aria-label="ランキングの範囲">' +
      scopes.map(([id, label]) => '<button data-social="c-scope" data-id="' + E(id) + '" aria-pressed="' + (id === rankScope) + '">' + E(label) + '</button>').join('') +
      '</div><div class="cm-chips cm-metrics" role="group" aria-label="種目">' +
      METRICS.map(m => '<button data-social="c-metric" data-id="' + m.id + '" aria-pressed="' + (m.id === rankMetric) + '">' + m.label + '</button>').join('') +
      '</div><h2 class="social-h2">' + E(team ? team.name : 'フレンド内') + '　' + metric.label + (metric.better === 'low' ? ' 自己ベスト' : '') + '</h2>' +
      (rows.length > 1
        ? rows.map(r =>
            '<button class="cm-rank-row' + (r.you ? ' is-you' : '') + '" data-social="c-profile" data-id="' + E(r.id) + '"><b>' + (r.rank || '—') + '</b>' +
            monogram(r.name) + '<span>' + E(r.name) + (r.you ? '（あなた）' : '') + divisionChip(r.stats?.division) + '</span><strong>' + E(r.label) + '</strong></button>').join('')
        : '<p class="friend-note">' + (team ? '記録はまだありません。' : 'フレンドを追加してください。') + '</p>') +
''
    );
  }

  function cupCard(c) {
    const best = c.status === 'open' ? cupCandidate(getRecords(), c) : null;
    const canSubmit = best && (!c.mine || best.seconds < c.mine.seconds - 0.05);
    const status = { upcoming: '開催前', open: '開催中', ended: '終了' }[c.status];
    return (
      '<article class="cm-cup"><div class="cm-cup-head"><div><span class="cm-status is-' + c.status + '">' + status + '</span><h3>' + E(c.name) + '</h3>' +
      '<small>' + distanceName(c.meters) + '　' + E(c.start) + '〜' + E(c.end) + '　主催 ' + E(c.host) + '　' + c.entrants.length + '人</small></div>' +
      '<button class="cm-code" data-social="c-copy" data-id="' + E(c.code) + '" aria-label="大会コードをコピー">' + E(c.code) + '</button></div>' +
      '<p class="cm-cup-rule">期間中に' + distanceName(c.meters) + 'を走ると、ベストタイムが自動で載ります。</p>' +
      (c.ranking.length
        ? '<div class="cm-cup-table">' + c.ranking.slice(0, 10).map(r =>
            '<div class="' + (r.id === me().id ? 'is-you' : '') + '"><b>' + r.rank + '</b><span>' + E(r.name) + (r.source === 'manual' ? ' <em>未検証</em>' : '') + '</span><strong>' + clock(r.seconds) + '</strong></div>').join('') + '</div>'
        : '<p class="friend-note">まだ記録はありません。</p>') +
      '<div class="cm-cup-actions">' +
      (c.status === 'open' ? '<button class="friend-primary cm-run" data-social="c-cup-run" data-id="' + E(c.id) + '">この大会を走る</button>' : '') +
      (c.status !== 'ended' ? '<button class="friend-secondary" data-social="c-invite" data-kind="cup" data-id="' + E(c.code) + '" data-label="' + E(c.name) + '">招待リンクを送る</button>' : '') +
      (canSubmit ? '<button class="friend-secondary" data-social="c-cup-submit" data-id="' + E(c.id) + '">記録を提出 ' + clock(best.seconds) + '</button>' : '') +
      (c.status !== 'ended'
        ? c.isHost
          ? '<button class="cm-link" data-social="c-cup-cancel" data-id="' + E(c.id) + '">大会を中止</button>'
          : '<button class="cm-link" data-social="c-cup-leave" data-id="' + E(c.id) + '">エントリー取消</button>'
        : '') +
      '</div></article>'
    );
  }

  function cupsTab() {
    const form = showCupForm
      ? '<div class="cm-form"><label>大会名<input data-social-input="cup-name" maxlength="30" value="' + E(drafts['cup-name']) + '" placeholder="例：年末5kmチャレンジ"></label>' +
        '<label>距離（km）<input data-social-input="cup-km" type="number" min="0.1" max="42.195" step="any" value="' + E(drafts['cup-km']) + '"></label>' +
        '<div class="cm-chips">' + [[1, '1 km'], [3, '3 km'], [5, '5 km'], [10, '10 km'], [21.0975, 'ハーフ'], [42.195, 'フル']]
          .map(([v, l]) => '<button data-social="c-cup-km" data-id="' + v + '" aria-pressed="' + (+drafts['cup-km'] === v) + '">' + l + '</button>').join('') + '</div>' +
        '<div class="cm-dates"><label>開始日<input data-social-input="cup-start" type="date" value="' + E(drafts['cup-start']) + '"></label><label>終了日<input data-social-input="cup-end" type="date" value="' + E(drafts['cup-end']) + '"></label></div>' +
        '<label class="cm-check"><input data-social-input="cup-manual" type="checkbox" ' + (drafts['cup-manual'] ? 'checked' : '') + '>ランニングマシン・手入力の記録も認める（未検証として表示）</label>' +
        '<button class="friend-primary" data-social="c-cup-create">大会を開く <span>›</span></button></div>'
      : '<h2 class="social-h2">大会を開く</h2><div class="cm-templates">' + CUP_TEMPLATES.map((t, i) =>
          '<button data-social="c-cup-template" data-id="' + i + '"><b>' + t.name + '</b><small>' + distanceName(t.meters) + '　' + t.days + '日間</small></button>').join('') +
        '<button data-social="c-cup-form"><b>自分で決める</b><small>名前・距離・期間</small></button></div>';
    const today = dateKey(new Date());
    const joined = new Set(data.cups.map(c => c.id));
    const others = data.feed.filter(p => p.type === 'cup_created' && !p.mine && !joined.has(p.data.cupId) && p.data.end >= today);
    return (
      (data.cups.length ? data.cups.map(cupCard).join('') : '<p class="friend-note">参加中の大会はありません。</p>') +
      (others.length
        ? '<h2 class="social-h2">フレンドの大会</h2>' + others.map(p =>
            '<div class="cm-open-cup"><div><b>' + E(p.data.name) + '</b><small>' + E(p.author.name) + '　' + distanceName(p.data.meters) + '　' + E(p.data.start.slice(5).replace('-', '/')) + '〜' + E(p.data.end.slice(5).replace('-', '/')) + '</small></div>' +
            '<button class="friend-secondary" data-social="c-cup-join" data-id="' + E(p.data.code) + '">エントリー</button></div>').join('')
        : '') +
      form +
      '<div class="social-add"><input data-social-input="cup-code" maxlength="8" placeholder="大会コードで参加" value="' + E(drafts['cup-code']) + '" aria-label="大会コード"><button class="friend-secondary" data-social="c-cup-join">参加</button></div>'
    );
  }

  function teamsTab() {
    return (
      (data.teams.length
        ? data.teams.map(t =>
            '<article class="cm-team"><div><h3>' + E(t.name) + '</h3><small>' + t.members.length + '人　' + (t.role === 'coach' ? '管理者' : 'メンバー') + '　コード </small><button class="cm-code" data-social="c-copy" data-id="' + E(t.code) + '">' + E(t.code) + '</button></div>' +
            '<div class="cm-team-members">' + t.members.slice(0, 12).map(m => monogram(m.name)).join('') + '</div>' +
            '<div class="cm-cup-actions"><button class="friend-secondary" data-social="c-team-rank" data-id="' + E(t.id) + '">チーム内ランキング</button><button class="friend-secondary" data-social="c-invite" data-kind="team" data-id="' + E(t.code) + '" data-label="' + E(t.name) + '">招待リンク</button><button class="cm-link" data-social="c-team-leave" data-id="' + E(t.id) + '">退出</button></div></article>').join('')
        : '<p class="friend-note">所属チームはありません。</p>') +
      '<div class="social-add"><input data-social-input="team-name" maxlength="30" placeholder="新しいチーム名" value="' + E(drafts['team-name']) + '" aria-label="チーム名"><button class="friend-secondary" data-social="c-team-create">作成</button></div>' +
      '<div class="social-add"><input data-social-input="team-code" maxlength="8" placeholder="チームコードで参加" value="' + E(drafts['team-code']) + '" aria-label="チームコード"><button class="friend-secondary" data-social="c-team-join">参加</button></div>' +
''
    );
  }

  function titlesOf(person, mine) {
    const s = person.stats || {}, t = [];
    if (s.hidden?.titles) return '<h2 class="social-h2">称号</h2><p class="friend-note">非公開</p>';
    if (Array.isArray(s.titles)) return '<h2 class="social-h2">称号</h2>' + (s.titles.length ? '<div class="sv-titles">' + s.titles.map(x => '<span class="title-chip">' + E(x) + '</span>').join('') + '</div>' : '<p class="friend-note">まだ称号はありません。</p>');
    const d = divisionInfo(s.division);
    if (d) t.push(d.name + '　' + d.label);
    if (s.pbs?.[21097.5]) t.push('ハーフ完走');
    if (s.pbs?.[10000] && s.pbs[10000] < 45 * 60) t.push('10km サブ45');
    if (s.pbs?.[5000] && s.pbs[5000] < 20 * 60) t.push('5km サブ20');
    if (s.shuttle >= 90) t.push('シャトルラン 90回超え');
    if (s.yoyo >= 1600) t.push('Yo-Yo 1600m');
    if (s.totalMeters >= 500000) t.push('累計500km');
    const own = mine ? getTitles() : [];
    const all = [...own.map(x => x.name), ...t];
    return '<h2 class="social-h2">称号</h2>' + (all.length ? '<div class="sv-titles">' + all.slice(0, 12).map(x => '<span class="title-chip">' + E(x) + '</span>').join('') + '</div>' : '<p class="friend-note">まだ称号はありません。</p>');
  }
  function classRanking(focus) {
    const people = [{ ...me(), you: true }, ...data.people.filter(p => p.friend)].filter(p => p.stats);
    const rows = people.map(p => ({ p, d: divisionInfo(p.stats.division), t: p.stats.pbs?.[5000] || Infinity })).sort((a, b) => (b.d?.level || 0) - (a.d?.level || 0) || a.t - b.t);
    if (rows.length < 2) return '';
    return '<h2 class="social-h2">フレンドの階級ランキング</h2>' + rows.map((r, i) => '<div class="social-stat sv-class-row' + (r.p.id === focus ? ' is-focus' : '') + '"><b>' + (i + 1) + '　' + E(r.p.name) + (r.p.you ? '（あなた）' : '') + '</b><span>' + (r.d ? divisionChip(r.d.id) : '未判定') + (Number.isFinite(r.t) ? '　5km ' + clock(r.t) : '') + '</span></div>').join('');
  }
  function profileView(id) {
    const mine = id === me().id;
    const person = mine ? { ...me(), friend: false } : data.people.find(p => p.id === id);
    if (!person) {
      viewing = null;
      return '';
    }
    const s = person.stats;
    const posts = data.feed.filter(p => p.author.id === id).slice(0, 8);
    const mySelf = me().stats;
    const compare = !mine && s && mySelf
      ? '<h2 class="social-h2">あなたとの比較</h2>' + PB_DISTANCES.filter(d => s.pbs?.[d] && mySelf.pbs?.[d]).map(d => {
          const diff = mySelf.pbs[d] - s.pbs[d];
          return '<div class="social-stat"><b>' + distanceName(d) + '</b><span>' + clock(mySelf.pbs[d]) + ' vs ' + clock(s.pbs[d]) + '（' + (diff > 0 ? '+' : '−') + clock(Math.abs(diff)) + '）</span></div>';
        }).join('')
      : '';
    return (
      '<button class="race-back cm-back" data-social="c-back">‹ 戻る</button>' +
      (person.friend ? '<button class="sv-challenge" data-social="race" data-id="' + E(person.id) + '">' + E(person.name) + 'さんと対戦する</button>' : '') +
      '<div class="cm-profile">' + monogram(person.name) + '<div><h2>' + E(person.name) + '</h2>' + divisionChip(s?.division) +
      (s?.division ? '<small>' + (divisionInfo(s.division)?.label || '') + '　5km換算の記録で判定</small>' : '') + '</div></div>' +
      (s
        ? '<div class="cm-stats"><div><b>' + (s.hidden?.distance ? '—' : (s.weekMeters / 1000).toFixed(1)) + '</b><small>直近7日 km</small></div><div><b>' + (s.hidden?.distance ? '—' : (s.totalMeters / 1000).toFixed(1)) + '</b><small>累計 km</small></div><div><b>' + (s.hidden?.runs ? '—' : s.totalRuns) + '</b><small>ラン回数</small></div></div>' +
          (s.hidden?.distance || s.hidden?.runs ? '<p class="friend-note">' + [s.hidden.distance && '距離', s.hidden.runs && 'ラン回数'].filter(Boolean).join('・') + 'は非公開です。</p>' : '') +
          '<h2 class="social-h2">自己ベスト</h2>' +
          (s.hidden?.pbs ? '<p class="friend-note">非公開</p>' : PB_DISTANCES.some(d => s.pbs?.[d])
            ? PB_DISTANCES.filter(d => s.pbs?.[d]).map(d => '<div class="social-stat"><b>' + distanceName(d) + '</b><span>' + clock(s.pbs[d]) + '</span></div>').join('')
            : '<p class="friend-note">GPSの距離指定ランを完走すると表示されます。</p>') +
          (s.shuttle || s.yoyo
            ? '<h2 class="social-h2">体力テスト <span>自己申告</span></h2>' +
              (s.shuttle ? '<div class="social-stat"><b>シャトルラン</b><span>' + s.shuttle + ' 回</span></div>' : '') +
              (s.yoyo ? '<div class="social-stat"><b>Yo-Yo IR1</b><span>' + s.yoyo + ' m</span></div>' : '')
            : '')
        : '<p class="friend-note">' + (mine ? 'ランを保存すると記録がここにまとまります。' : 'この人は記録を共有していません。') + '</p>') +
      compare + titlesOf(person, mine) + classRanking(id) +
      (mine
        ? '<h2 class="social-h2">共有範囲</h2><div class="cm-share">' +
          Object.entries(SHARE_LABELS).map(([k, l]) => '<button data-social="c-share" data-id="' + k + '" aria-pressed="' + (data.share === k) + '">' + l + '</button>').join('') +
          '</div><p class="friend-note">記録・自己ベスト・アクティビティを見られる相手です。位置情報や写真は共有しません。</p>'
        : '') +
      '<h2 class="social-h2">最近のアクティビティ</h2>' +
      (posts.length ? posts.map(p => postCard(p, { compact: true })).join('') : '<p class="friend-note">まだありません。</p>')
    );
  }

  function render(tab) {
    if (!data) {
      if (!loading) refresh().then(redraw);
      return '<p class="friend-note">読み込み中…</p>';
    }
    if (viewing) {
      const html = profileView(viewing);
      if (html) return html;
    }
    return tab === 'rank' ? rankTab() : tab === 'cups' ? cupsTab() : tab === 'teams' ? teamsTab() : feedTab();
  }

  // Tournament notices for the home screen: cups you entered plus friends' cups you can still join.
  function announcements() {
    if (!data) return '';
    const today = dateKey(new Date());
    const mine = data.cups.filter(c => c.status !== 'ended');
    const joined = new Set(data.cups.map(c => c.id));
    const open = data.feed
      .filter(p => p.type === 'cup_created' && !p.mine && !joined.has(p.data.cupId) && p.data.end >= today)
      .map(p => p.data);
    const card = (c, entered) => {
      const myRank = entered ? c.ranking.find(r => r.id === me().id) : null;
      const status = entered ? c.status : (c.start > today ? 'upcoming' : 'open');
      return '<div class="cup-card"><span class="cm-status is-' + status + '">' + (status === 'open' ? '開催中' : '開催前') + '</span>' +
        '<b>' + E(c.name) + '</b><strong class="num">' + E(distanceName(c.meters)) + '</strong>' +
        '<small>' + E(c.start.slice(5).replace('-', '/')) + '〜' + E(c.end.slice(5).replace('-', '/')) + (entered ? '　' + c.entrants.length + '人' : '') + '</small>' +
        (myRank ? '<p class="cup-rank">いま <b class="num">' + myRank.rank + '</b>位</p>' : '') +
        (entered
          ? (c.status === 'open' ? '<button class="friend-primary" data-social="c-cup-run" data-id="' + E(c.id) + '">走る</button>' : '<button class="friend-secondary" data-social="c-goto-cups">詳細</button>')
          : '<button class="friend-secondary" data-social="c-cup-join" data-id="' + E(c.code) + '">エントリー</button>') +
        '</div>';
    };
    const cards = [...mine.map(c => card(c, true)), ...open.map(c => card(c, false))];
    return '<div class="home-block"><div class="home-block-head"><h2>大会のお知らせ</h2><button class="text-action" data-social="c-goto-cups">大会一覧</button></div>' +
      (cards.length ? '<div class="cup-strip">' + cards.join('') + '</div>'
        : '<button class="cm-row-link" data-social="c-goto-cups"><span>大会を開いて友達を誘う</span><span>›</span></button>') + '</div>';
  }

  function feedPreview() {
    const items = (data?.feed || []).slice(0, 3);
    if (!items.length) return '';
    return (
      '<div class="home-activity"><span class="home-activity-title">アクティビティ</span>' +
      items.map(p => {
        const t = postText(p);
        return '<p><b>' + E(p.author.name) + '</b><span>' + E(t.title) + '</span></p>';
      }).join('') +
      '</div>'
    );
  }

  function input(name, value) {
    if (name.startsWith('comment:')) comments.set(name.slice(8), value);
    else if (name in drafts) drafts[name] = value;
  }

  async function click(d, { switchTab = () => {} } = {}) {
    const a = d.social, id = d.id;
    if (a === 'c-profile') { viewing = id; redraw(); return; }
    if (a === 'c-back') { viewing = null; redraw(); return; }
    if (a === 'c-scope') { rankScope = id; redraw(); return; }
    if (a === 'c-metric') { rankMetric = id; redraw(); return; }
    if (a === 'c-cup-form') { showCupForm = true; redraw(); return; }
    if (a === 'c-cup-km') { drafts['cup-km'] = id; redraw(); return; }
    if (a === 'c-cup-run') { const cup = data?.cups.find(c => c.id === id); if (cup) runCup(cup); return; }
    if (a === 'c-goto-cups') { openCups(); return; }
    if (a === 'c-cup-template') {
      const t = CUP_TEMPLATES[+id];
      if (!t || !confirm('「' + t.name + '」を今日から' + t.days + '日間開きますか？')) return;
      const now = new Date();
      const ok = await act('cup_create', {
        name: t.name, meters: t.meters, start: dateKey(now),
        end: dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + t.days - 1)), allowManual: false,
      });
      if (ok) { notify('大会を開きました。招待リンクで友達を呼べます。'); refresh(); }
      return;
    }
    if (a === 'c-team-rank') { rankScope = id; switchTab('rank'); return; }
    if (a === 'c-copy') {
      try { await navigator.clipboard.writeText(id); notify('コードをコピーしました。'); } catch { notify('コード：' + id); }
      return;
    }
    if (a === 'c-post') {
      if (!drafts.note.trim()) return notify('ひとことを入力してください。');
      if (await act('post', { type: 'note', data: { text: drafts.note } })) { drafts.note = ''; redraw(); }
      return;
    }
    if (a === 'c-delete-post') { if (confirm('この投稿を削除しますか？')) await act('delete_post', { postId: id }); return; }
    if (a === 'c-comments') { openComments.has(id) ? openComments.delete(id) : openComments.add(id); redraw(); return; }
    if (a === 'c-cheer') { await act('cheer', { postId: id }); return; }
    if (a === 'c-comment') {
      const text = (comments.get(id) || '').trim();
      if (!text) return notify('コメントを入力してください。');
      if (await act('comment', { postId: id, text })) { comments.delete(id); redraw(); }
      return;
    }
    if (a === 'c-delete-comment') { if (confirm('このコメントを削除しますか？')) await act('delete_comment', { postId: id, commentId: d.comment }); return; }
    if (a === 'c-share') { await act('share', { share: id }); return; }
    if (a === 'c-team-create') {
      if (await act('team_create', { name: drafts['team-name'] })) { drafts['team-name'] = ''; notify('チームを作成しました。コードを共有してメンバーを招待できます。'); redraw(); }
      return;
    }
    if (a === 'c-team-join') {
      if (await act('team_join', { code: drafts['team-code'] })) { drafts['team-code'] = ''; notify('チームに参加しました。'); redraw(); }
      return;
    }
    if (a === 'c-team-leave') { if (confirm('このチームから退出しますか？')) await act('team_leave', { teamId: id }); return; }
    if (a === 'c-cup-create') {
      const km = +drafts['cup-km'];
      if (!(km >= 0.1 && km <= 42.195)) return notify('距離は0.1〜42.195kmで入力してください。');
      const ok = await act('cup_create', {
        name: drafts['cup-name'],
        meters: Math.round(km * 1000 * 10) / 10,
        start: drafts['cup-start'],
        end: drafts['cup-end'],
        allowManual: !!drafts['cup-manual'],
      });
      if (ok) { showCupForm = false; drafts['cup-name'] = ''; notify('大会を開催しました。'); switchTab('cups'); refresh(); }
      return;
    }
    if (a === 'c-cup-join') {
      const code = id || drafts['cup-code'];
      if (await act('cup_join', { code })) { drafts['cup-code'] = ''; notify('大会にエントリーしました。'); switchTab('cups'); refresh(); }
      return;
    }
    if (a === 'c-cup-submit') {
      const cup = data.cups.find(c => c.id === id);
      const best = cup && cupCandidate(getRecords(), cup);
      if (best && (await act('cup_submit', { cupId: id, ...best }))) notify('記録を提出しました。');
      return;
    }
    if (a === 'c-cup-leave') { if (confirm('エントリーを取り消しますか？提出した記録も消えます。')) await act('cup_leave', { cupId: id }); return; }
    if (a === 'c-cup-cancel') { if (confirm('大会を中止しますか？参加者の記録も削除されます。')) await act('cup_cancel', { cupId: id }); return; }
  }

  async function join(kind, code) {
    const ok = await act(kind === 'team' ? 'team_join' : 'cup_join', { code }, { silent: false });
    if (ok) refresh();
    return ok;
  }

  return {
    join,
    announcements,
    render,
    click,
    input,
    refresh,
    publish,
    feedPreview,
    viewing: () => viewing,
    close: () => { viewing = null; },
    reset: () => { data = null; viewing = null; lastSynced = ''; },
    data: () => data,
  };
}

