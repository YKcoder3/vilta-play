/* Community screens inside the friend/social page: feed, rankings, cups, teams and profiles. */
import { clock, dateKey } from './core.mjs';
import {
  METRICS, rankPeople, postText, timeAgo, divisionInfo, distanceName, PB_DISTANCES, cupCandidate,
} from './community.mjs';

export const COMMUNITY_TABS = [
  ['feed', 'フィード'],
  ['rank', 'ランキング'],
  ['cups', '大会'],
  ['teams', 'チーム'],
];

const SHARE_LABELS = {
  both: 'フレンドとチーム',
  friends: 'フレンドのみ',
  team: 'チームのみ',
  none: '共有しない',
};

export function createCommunityUI({
  E,
  call,
  notify = () => {},
  getStats = () => null,
  getRecords = () => [],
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
  const monogram = name => '<span class="cm-avatar" aria-hidden="true">' + E(Array.from(name || '?')[0]) + '</span>';
  const divisionChip = id => {
    const d = divisionInfo(id);
    return d ? '<span class="cm-division" style="--div:' + d.color + '">' + d.name + '</span>' : '';
  };

  function postCard(p, { compact = false } = {}) {
    const t = postText(p);
    const cup = p.type === 'cup_created' ? (data?.cups || []).find(c => c.id === p.data.cupId) : null;
    const draft = comments.get(p.id) || '';
    return (
      '<article class="cm-post" data-type="' + E(p.type) + '">' +
      '<div class="cm-post-head">' + monogram(p.author.name) +
      '<button class="cm-name" data-social="c-profile" data-id="' + E(p.author.id) + '">' + E(p.author.name) + '</button>' +
      '<small>' + timeAgo(p.at) + '</small>' +
      (p.mine && !compact ? '<button class="cm-x" data-social="c-delete-post" data-id="' + E(p.id) + '" aria-label="投稿を削除">×</button>' : '') +
      '</div><div class="cm-post-body"><span class="cm-icon" aria-hidden="true">' + t.icon + '</span><div><b>' + E(t.title) + '</b>' +
      (t.detail ? '<small>' + E(t.detail) + '</small>' : '') + '</div></div>' +
      (p.type === 'cup_created' && !cup && !p.mine && !compact
        ? '<button class="social-action cm-entry" data-social="c-cup-join" data-id="' + E(p.data.code) + '">この大会にエントリー</button>'
        : '') +
      (compact
        ? ''
        : '<div class="cm-post-actions"><button data-social="c-cheer" data-id="' + E(p.id) + '" aria-pressed="' + p.cheered + '">応援 ' + (p.cheers || '') + '</button><button data-social="c-comments" data-id="' + E(p.id) + '" aria-expanded="' + openComments.has(p.id) + '">コメント ' + (p.comments.length || '') + '</button></div>' +
          (p.comments.length
            ? '<div class="cm-comments">' +
              p.comments.slice(-5).map(c =>
                '<p><b>' + E(c.name) + '</b> ' + E(c.text) +
                (c.removable ? ' <button class="cm-x" data-social="c-delete-comment" data-id="' + E(p.id) + '" data-comment="' + E(c.id) + '" aria-label="コメントを削除">×</button>' : '') +
                '</p>').join('') + '</div>'
            : '') +
          (openComments.has(p.id) ? '<div class="cm-comment-line"><input data-social-input="comment:' + E(p.id) + '" maxlength="100" placeholder="コメント・応援メッセージ" value="' + E(draft) + '" aria-label="コメント"><button class="friend-secondary" data-social="c-comment" data-id="' + E(p.id) + '">送信</button></div>' : '')) +
      '</article>'
    );
  }

  function feedTab() {
    const share = data.share;
    return (
      '<div class="cm-composer"><textarea data-social-input="note" maxlength="140" rows="2" placeholder="今日のラン、次の目標、仲間への一言">' + E(drafts.note) + '</textarea>' +
      '<div><small>公開範囲：' + SHARE_LABELS[share] + ' · <button class="cm-link" data-social="c-profile" data-id="' + E(me().id) + '">変更</button></small><button class="friend-secondary" data-social="c-post">投稿</button></div></div>' +
      (share === 'none' ? '<p class="friend-note">共有しない設定のため、あなたの投稿・達成はフレンドに表示されません。</p>' : '') +
      (data.feed.length
        ? data.feed.map(p => postCard(p)).join('')
        : '<p class="friend-note">まだアクティビティはありません。ランを保存したり、シャトルランやコンピューター対戦の結果が出ると自動でここに載ります。</p>') +
      '<p class="friend-note">フィードはフレンドと同じチームのメンバーにだけ表示されます。一般公開はしません。</p>'
    );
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
      '</div><h2 class="social-h2">' + E(team ? team.name : 'フレンド内') + ' · ' + metric.label + (metric.better === 'low' ? ' 自己ベスト' : '') + '</h2>' +
      (rows.length > 1
        ? rows.map(r =>
            '<button class="cm-rank-row' + (r.you ? ' is-you' : '') + '" data-social="c-profile" data-id="' + E(r.id) + '"><b>' + (r.rank || '—') + '</b>' +
            monogram(r.name) + '<span>' + E(r.name) + (r.you ? '（あなた）' : '') + divisionChip(r.stats?.division) + '</span><strong>' + E(r.label) + '</strong></button>').join('')
        : '<p class="friend-note">' + (team ? 'チームのメンバーが参加すると表示されます。' : 'フレンドを追加するとランキングが表示されます。') + '</p>') +
      '<p class="friend-note">距離・タイムはGPS計測の記録のみ。シャトルラン・Yo-Yoは自己申告。共有をオフにしている人は「非公開」です。</p>'
    );
  }

  function cupCard(c) {
    const best = c.status === 'open' ? cupCandidate(getRecords(), c) : null;
    const canSubmit = best && (!c.mine || best.seconds < c.mine.seconds - 0.05);
    const status = { upcoming: '開催前', open: '開催中', ended: '終了' }[c.status];
    return (
      '<article class="cm-cup"><div class="cm-cup-head"><div><span class="cm-status is-' + c.status + '">' + status + '</span><h3>' + E(c.name) + '</h3>' +
      '<small>' + distanceName(c.meters) + ' · ' + E(c.start) + '〜' + E(c.end) + ' · 主催 ' + E(c.host) + ' · ' + c.entrants.length + '人</small></div>' +
      '<button class="cm-code" data-social="c-copy" data-id="' + E(c.code) + '" aria-label="大会コードをコピー">' + E(c.code) + '</button></div>' +
      '<p class="cm-cup-rule">期間内の' + (c.allowManual ? 'GPS完走記録・手入力記録（未検証表示）' : 'GPS完走記録') + 'のベストタイムで競います。距離ちょうどの「距離指定ラン」か大会モードで走ると自動で提出されます。</p>' +
      (c.ranking.length
        ? '<div class="cm-cup-table">' + c.ranking.slice(0, 10).map(r =>
            '<div class="' + (r.id === me().id ? 'is-you' : '') + '"><b>' + r.rank + '</b><span>' + E(r.name) + (r.source === 'manual' ? ' <em>未検証</em>' : '') + '</span><strong>' + clock(r.seconds) + '</strong></div>').join('') + '</div>'
        : '<p class="friend-note">まだ記録はありません。</p>') +
      '<div class="cm-cup-actions">' +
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
        '<button class="friend-primary" data-social="c-cup-create">大会を開催する <span>›</span></button>' +
        '<p class="friend-note">作成するとフレンドとチームのフィードにお知らせが載り、大会コードでエントリーできます。期間は最長2か月です。</p></div>'
      : '<button class="friend-primary" data-social="c-cup-form">＋ 自分で大会を開催する <span>›</span></button>';
    return (
      form +
      '<h2 class="social-h2">コードでエントリー</h2><div class="social-add"><input data-social-input="cup-code" maxlength="8" placeholder="6文字の大会コード" value="' + E(drafts['cup-code']) + '" aria-label="大会コード"><button class="friend-secondary" data-social="c-cup-join">エントリー</button></div>' +
      '<h2 class="social-h2">エントリー中の大会 <span>' + data.cups.length + '</span></h2>' +
      (data.cups.length ? data.cups.map(cupCard).join('') : '<p class="friend-note">大会を開催するか、フレンドの大会にエントリーしましょう。</p>') +
      '<p class="friend-note">全員同時スタートで競う場合は「レース › フレンド戦」のルームを使ってください。</p>'
    );
  }

  function teamsTab() {
    return (
      (data.teams.length
        ? data.teams.map(t =>
            '<article class="cm-team"><div><h3>' + E(t.name) + '</h3><small>' + t.members.length + '人 · ' + (t.role === 'coach' ? '管理者' : 'メンバー') + ' · コード </small><button class="cm-code" data-social="c-copy" data-id="' + E(t.code) + '">' + E(t.code) + '</button></div>' +
            '<div class="cm-team-members">' + t.members.slice(0, 12).map(m => monogram(m.name)).join('') + '</div>' +
            '<div class="cm-cup-actions"><button class="friend-secondary" data-social="c-team-rank" data-id="' + E(t.id) + '">チーム内ランキング</button><button class="cm-link" data-social="c-team-leave" data-id="' + E(t.id) + '">退出</button></div></article>').join('')
        : '<p class="friend-note">チームに参加すると、チーム内ランキングとチームメイトのアクティビティが見られます。</p>') +
      '<h2 class="social-h2">チームを作る</h2><div class="social-add"><input data-social-input="team-name" maxlength="30" placeholder="例：ICU FC" value="' + E(drafts['team-name']) + '" aria-label="チーム名"><button class="friend-secondary" data-social="c-team-create">作成</button></div>' +
      '<h2 class="social-h2">コードで参加</h2><div class="social-add"><input data-social-input="team-code" maxlength="8" placeholder="6文字のチームコード" value="' + E(drafts['team-code']) + '" aria-label="チームコード"><button class="friend-secondary" data-social="c-team-join">参加</button></div>' +
      '<p class="friend-note">チームメイトには、あなたの共有範囲が「フレンドとチーム」か「チームのみ」のとき記録とアクティビティが表示されます。</p>'
    );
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
      '<div class="cm-profile">' + monogram(person.name) + '<div><h2>' + E(person.name) + '</h2>' + divisionChip(s?.division) +
      (s?.division ? '<small>暫定Division（5km換算の自己ベスト）</small>' : '') + '</div></div>' +
      (s
        ? '<div class="cm-stats"><div><b>' + (s.weekMeters / 1000).toFixed(1) + '</b><small>直近7日 km</small></div><div><b>' + (s.totalMeters / 1000).toFixed(1) + '</b><small>累計 km</small></div><div><b>' + s.totalRuns + '</b><small>ラン回数</small></div></div>' +
          '<h2 class="social-h2">自己ベスト</h2>' +
          (PB_DISTANCES.some(d => s.pbs?.[d])
            ? PB_DISTANCES.filter(d => s.pbs?.[d]).map(d => '<div class="social-stat"><b>' + distanceName(d) + '</b><span>' + clock(s.pbs[d]) + '</span></div>').join('')
            : '<p class="friend-note">GPSの距離指定ランを完走すると表示されます。</p>') +
          (s.shuttle || s.yoyo
            ? '<h2 class="social-h2">体力テスト <span>自己申告</span></h2>' +
              (s.shuttle ? '<div class="social-stat"><b>シャトルラン</b><span>' + s.shuttle + ' 回</span></div>' : '') +
              (s.yoyo ? '<div class="social-stat"><b>Yo-Yo IR1</b><span>' + s.yoyo + ' m</span></div>' : '')
            : '')
        : '<p class="friend-note">' + (mine ? 'ランを保存すると記録がここにまとまります。' : 'この人は記録を共有していません。') + '</p>') +
      compare +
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

  function feedPreview() {
    const items = (data?.feed || []).slice(0, 3);
    if (!items.length) return '';
    return (
      '<div class="home-activity"><span class="home-activity-title">アクティビティ</span>' +
      items.map(p => {
        const t = postText(p);
        return '<p><i>' + t.icon + '</i><b>' + E(p.author.name) + '</b><span>' + E(t.title) + '</span></p>';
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

  return {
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
