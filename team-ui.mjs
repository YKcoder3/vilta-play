// Team screens: a compact "マイチーム" home with menu tiles; each tile opens its own screen.
import { dateKey } from './core.mjs';
import {
  SPORTS, ORGS, AGES, ROLES, EVENTS, INTERNAL_CATS, LEAGUE_GROUPS, LEAGUE_CATS, ageName, eventInfo, showValue,
  loadTeam, saveTeam, createTeam, joinTeam, myMember, roster, athletes, internalRanking, teamSummary, leagueTeams, leagueTable,
  teamCups, teamCupStandings, slotTimes, slotMates,
} from './team.mjs';

const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chips = (list, cur, action, label = '') => (label ? '<span class="tm-label">' + label + '</span>' : '') + '<div class="tm-chips">' + list.map(([id, l]) => '<button data-team="' + action + '" data-id="' + E(id) + '" aria-pressed="' + (String(cur) === String(id)) + '">' + l + '</button>').join('') + '</div>';
const evChips = (cur, action) => chips(EVENTS.map(e => [e.id, e.label]), cur, action, '種目');

export function createTeamUI({ getRecords = () => [], me = () => ({ name: 'あなた', bib: '' }), notify = () => {}, startTeamRace = () => {}, redraw = () => {} } = {}) {
  let team = loadTeam(), step = 'ask', declined = false, view = 'home';
  let draft = { name: '', sport: '陸上', org: 'school', orgLabel: '', age: 'hs', role: 'player' }, joinCode = '', joinRole = 'player';
  let inCat = 'distance', inEv = '5000', group = 'sport', lgCat = 'distance', lgEv = '5000', taskOpen = false, contact = null, contactText = '', slotDraft = '', cupPick = {};
  const inputs = {};
  let league = null;
  const save = () => saveTeam(team);
  const meNow = () => { const m = me(); return myMember(getRecords(), m.fitness || [], { name: m.name, bib: m.bib, role: team.role, privacy: m.privacy || {} }); };
  const list = () => roster(team, meNow());
  const mine = () => teamSummary(team.name, list(), { sport: team.sport, age: team.age, code: team.code });
  const leagueData = () => (league ||= leagueTeams(team ? team.code.charCodeAt(0) : 1));
  const coach = () => team.role === 'coach';
  const canTask = () => coach() || !team.coachOnlyTasks;

  // ---- joining ----
  function askView() {
    if (declined) return '<article class="tm-card tm-ask"><h2>チームに加入していません</h2><p>チームに入ると、メンバーの記録や練習課題、チーム同士の順位が見られます。</p><button class="btn red" data-team="ask-yes">チームに加入する</button></article>';
    return '<article class="tm-card tm-ask"><h2>チームに加入しますか？</h2><p>部活やクラブのメンバーと、練習課題・チーム内順位・チーム対抗戦ができます。</p><div class="tm-ask-actions"><button class="btn red" data-team="ask-yes">加入する</button><button class="btn outline" data-team="ask-no">今はしない</button></div></article>';
  }
  function joinView() {
    return '<article class="tm-card"><h2>チームに参加</h2><label class="tm-field">招待コード<input data-team-input="code" maxlength="6" autocapitalize="characters" placeholder="例 AB12CD" value="' + E(joinCode) + '"></label>' +
      chips(ROLES, joinRole, 'join-role', '役割') + '<button class="btn red" data-team="join">コードで参加</button><p class="sheet-note">体験版ではどのコードでもデモのチームに参加できます。</p></article>' +
      '<div class="tm-or">または</div><button class="tm-create-open" data-team="to-create"><b>チームを作成</b><small>部活・クラブのチームを新しく作る</small><span>›</span></button>' +
      '<button class="cm-row-link" data-team="back-ask"><span>戻る</span><span>‹</span></button>';
  }
  function createView() {
    return '<article class="tm-card tm-create"><h2>チームを作成</h2><label class="tm-field">チーム名<input data-team-input="name" maxlength="30" placeholder="例 青葉高校 陸上競技部" value="' + E(draft.name) + '"></label>' +
      chips(SPORTS.map(s => [s, s]), draft.sport, 'd-sport', 'チームの競技') + chips(ORGS, draft.org, 'd-org', '所属') +
      '<label class="tm-field">' + (draft.org === 'school' ? '学校名・部活名' : 'クラブ名') + '<input data-team-input="orgLabel" maxlength="30" placeholder="' + (draft.org === 'school' ? '例 青葉高校 サッカー部' : '例 港南ランニングクラブ') + '" value="' + E(draft.orgLabel) + '"></label>' +
      chips(AGES, draft.age, 'd-age', '年代') + chips(ROLES, draft.role, 'd-role', 'あなたの役割') +
      '<button class="btn red" data-team="create">作成する</button></article><button class="cm-row-link" data-team="ask-yes"><span>戻る</span><span>‹</span></button>';
  }

  // ---- my team home: a compact card and menu tiles ----
  function teamCard() {
    return '<article class="tm-myteam"><div class="tm-myteam-top"><div class="tm-crest" aria-hidden="true">' + E(Array.from(team.name)[0] || 'T') + '</div><div><small>マイチーム</small><h2>' + E(team.name) + '</h2><p>' + E(team.sport) + '　' + E(ageName(team.age)) + (team.orgLabel ? '　' + E(team.orgLabel) : '') + '</p></div><span class="tm-role">' + (coach() ? '監督' : '選手') + '</span></div>' +
      '<div class="tm-code"><span>招待コード <b>' + E(team.code) + '</b></span><button data-team="invite">招待する</button></div></article>';
  }
  const tileIcons = {
    members: '<circle cx="9" cy="8" r="3"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m3 10v-2a6 6 0 0 0-3-5"/>',
    internal: '<path d="M4 20V10h4v10m4 0V4h4v16m4 0v-7h3v7M2 21h22"/>',
    league: '<path d="M7 4h10v6a5 5 0 0 1-10 0V4ZM7 6H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4M12 15v5m-5 1h10"/>',
    tasks: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m8 11 1.5 1.5L12 10m2 2h2m-8 5h8"/>',
    battle: '<circle cx="15" cy="4" r="2"/><path d="m6 10 5-3 4 4 4 1m-7-5-2 7 5 2-1 5m-4-7-4 4H2"/>',
    versus: '<path d="m3 3 5 1 10 10-4 4L4 8 3 3Zm18 0-5 1-4 4m-4 4-2 2 4 4 2-2m-1 3 3-3m3 3 3 3 2-2-3-3M4 17l-2 3 2 2 3-3"/>'
  };
  function tile(id, title, sub) {
    return '<button class="tm-tile tm-tile-' + id + '" data-team="view" data-id="' + id + '"><span class="tm-tile-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + tileIcons[id] + '</svg></span><b>' + E(title) + '</b><small>' + E(sub) + '</small><span class="tm-tile-arrow" aria-hidden="true">›</span></button>';
  }
  function homeView() {
    const l = list(), ath = athletes(l), inRank = internalRanking(l, 'distance').rows.find(r => r.you), lg = leagueTable(leagueData(), mine(), { group: 'sport', cat: 'distance' }).find(r => r.mine);
    const open = (team.tasks || []).filter(t => !(t.done || []).includes('you')).length, slot = slotTimes(team)[0], cupsN = teamCups().length;
    const tiles = coach()
      ? tile('members', 'メンバー', ath.length + '人の選手', '👥') + tile('internal', '選手ランキング', '距離・回数・種目別', '📊') + tile('league', 'チーム順位', lg ? '競技内 ' + lg.rank + '位' : '—', '🏅') +
        tile('tasks', '練習課題の作成', (team.tasks || []).length + '件', '📝') + tile('battle', 'チーム内対戦', '時間帯の設定・モニター', '🏃') + tile('versus', 'チーム対抗戦', '大会エントリー・相手探し', '⚔️')
      : tile('members', 'メンバー', ath.length + '人の選手', '👥') + tile('internal', 'チーム内順位', inRank ? '走行距離 ' + inRank.rank + '位' : '記録なし', '📊') + tile('league', 'チーム順位', lg ? '競技内 ' + lg.rank + '位' : '—', '🏅') +
        tile('tasks', 'チーム課題', open ? '未完了 ' + open + '件' : 'すべて完了', '📝') + tile('battle', 'チーム内対戦', slot ? (slot.open ? '受付中 ' : '次は ') + slot.label : 'いつでも', '🏃') + tile('versus', 'チーム対抗戦', cupsN + '大会 受付中', '⚔️');
    return teamCard() + '<div class="tm-tiles">' + tiles + '</div><button class="cm-row-link" data-team="leave"><span>チームを抜ける</span><span>›</span></button>';
  }
  const back = title => '<div class="tm-subhead"><button class="race-back" data-team="view" data-id="home">‹ マイチーム</button><h2>' + title + '</h2></div>';

  function membersView() {
    const l = list();
    return back('メンバー') + '<div class="tm-members">' + l.map(m => '<div class="tm-member' + (m.you ? ' is-you' : '') + '"><span class="bib-mini">' + E(m.bib || (m.role === 'coach' ? '監' : '—')) + '</span><span class="grow"><b>' + E(m.name) + (m.you ? '（あなた）' : '') + '</b><small>' + (m.role === 'coach' ? '監督' : (m.monthMeters != null ? '今月 ' + (m.monthMeters / 1000).toFixed(1) + ' km' : '距離 非公開') + '　' + (m.sessions != null ? m.sessions + '回' : '回数 非公開')) + '</small></span>' + (m.role !== 'coach' ? (m.events?.['5000'] ? '<strong>5km ' + showValue('5000', m.events['5000'].best) + '</strong>' : m.hidden?.pbs ? '<strong class="muted">非公開</strong>' : '') : '') + '</div>').join('') + '</div>';
  }
  function internalView() {
    const { rows, hidden } = internalRanking(list(), inCat, inEv);
    return back(coach() ? '選手ランキング' : 'チーム内順位') + '<div class="tm-filter">' + chips(INTERNAL_CATS, inCat, 'in-cat', 'カテゴリー') + (inCat === 'record' ? evChips(inEv, 'in-ev') : '') + '</div>' +
      (inCat === 'record' ? '<p class="tm-caption">' + E(eventInfo(inEv).label) + 'の平均' + (eventInfo(inEv).note ? '（' + eventInfo(inEv).note + '）' : '') + '</p>' : '<p class="tm-caption">' + (inCat === 'distance' ? '今月の走行距離' : 'ランとトレーニングの合計回数') + '</p>') +
      (rows.length ? '<div class="tm-table">' + rows.map(r => '<div class="tm-row' + (r.you ? ' is-you' : '') + '"><b class="tm-rank">' + r.rank + '</b><span class="bib-mini">' + E(r.bib || '') + '</span><span class="grow"><b>' + E(r.name) + (r.you ? '（あなた）' : '') + '</b>' + (r.sub ? '<small>' + r.sub + '</small>' : '') + '</span><strong>' + r.label + '</strong></div>').join('') + '</div>' : '<p class="sheet-note">この種目の記録がまだありません。</p>') +
      (hidden.length ? '<p class="sheet-note">' + hidden.map(m => E(m.name)).join('・') + 'は非公開</p>' : '');
  }
  function leagueView() {
    const rows = leagueTable(leagueData(), mine(), { group, cat: lgCat, ev: lgEv }), me1 = rows.find(r => r.mine), needEv = lgCat === 'record' || lgCat === 'ace';
    return back('チーム順位') + '<div class="tm-filter">' + chips(LEAGUE_GROUPS, group, 'group', 'グループ') + chips(LEAGUE_CATS, lgCat, 'lg-cat', 'カテゴリー') + (needEv ? evChips(lgEv, 'lg-ev') : '') + '</div>' +
      (me1 ? '<div class="tm-mine-rank"><span>' + E(LEAGUE_GROUPS.find(g => g[0] === group)[1]) + '</span><b>' + me1.rank + '<small>位 / ' + rows.length + 'チーム</small></b></div>' : '<p class="sheet-note">この種目は記録がそろうと順位がつきます' + (lgCat === 'ace' ? '（3人以上）' : '') + '。</p>') +
      '<div class="tm-table">' + rows.slice(0, 15).map(r => '<div class="tm-row' + (r.mine ? ' is-you' : '') + '"><b class="tm-rank">' + r.rank + '</b><span class="grow"><b>' + E(r.t.name) + '</b><small>' + E(r.t.sport) + '　' + E(ageName(r.t.age)) + '</small>' + (r.aces ? '<small class="tm-aces">' + r.aces.map(a => E(a.name.replace('（デモ）', '')) + ' ' + showValue(lgEv, a.value)).join('　') + '</small>' : '') + '</span><strong>' + r.label + '</strong></div>').join('') + '</div>' +
      '<p class="sheet-note">' + ({ distance: '今月の1人あたり平均走行距離', sessions: '1人あたりのラン・トレーニング回数', record: '選手それぞれの平均記録をチームで平均', ace: '上位3人のベスト記録の平均' })[lgCat] + '。ほかのチームは体験用の架空データです。</p>';
  }
  function tasksView() {
    const tasks = team.tasks || [];
    return back(coach() ? '練習課題の作成' : 'チーム課題') +
      (coach() ? '<label class="share-opt tm-switch"><input type="checkbox" data-team-input="coachOnly" ' + (team.coachOnlyTasks ? 'checked' : '') + '><span>課題を作れるのは監督だけにする<small>オフのときは選手も課題を作れます</small></span></label>' : '') +
      (canTask() ? '<button class="btn ' + (taskOpen ? 'outline' : 'red') + ' tm-wide" data-team="task-open">' + (taskOpen ? '閉じる' : '＋ 課題を作る') + '</button>' : '<p class="sheet-note">課題は監督が設定します。</p>') +
      (taskOpen ? '<div class="tm-task-form"><input data-team-input="taskTitle" maxlength="30" placeholder="例 400m × 8"><input data-team-input="taskDetail" maxlength="60" placeholder="ポイント（任意）"><input data-team-input="taskDate" type="date" value="' + dateKey(new Date(Date.now() + 864e5)) + '"><button class="btn red" data-team="task-add">課題を追加</button></div>' : '') +
      (tasks.length ? tasks.map(t => { const done = (t.done || []).includes('you'), n = (t.done || []).length; return '<div class="tm-task"><div class="grow"><small>' + E(t.date) + '　' + E(t.by) + '</small><b>' + E(t.title) + '</b>' + (t.detail ? '<small>' + E(t.detail) + '</small>' : '') + '<small class="tm-done-count">完了 ' + n + ' / ' + athletes(list()).length + '人</small></div>' + (coach() ? '<button class="cm-x" data-team="task-del" data-id="' + E(t.id) + '" aria-label="課題を削除">×</button>' : '<button class="task-complete' + (done ? ' done' : '') + '" data-team="task-done" data-id="' + E(t.id) + '">' + (done ? '完了' : '未完了') + '</button>') + '</div>'; }).join('') : '<p class="sheet-note">課題はまだありません。</p>');
  }
  function battleView() {
    const slots = slotTimes(team), ent = team.slotEntries || {};
    const monitor = coach() ? '<h3 class="tm-h3">モニター（デモ）</h3><div class="tm-table">' + athletes(list()).filter(m => !m.you).slice(0, 6).map((m, i) => { const prog = Math.min(5, 1.2 + ((i * 7 + new Date().getMinutes()) % 38) / 10); return '<div class="tm-row"><b class="tm-rank">' + (i + 1) + '</b><span class="bib-mini">' + E(m.bib) + '</span><span class="grow"><b>' + E(m.name) + '</b><small>5km</small></span><strong>' + prog.toFixed(1) + ' km</strong></div>'; }).join('') + '</div><p class="sheet-note">実際の選手の位置ではありません。</p>' : '';
    return back('チーム内対戦') + '<p class="tm-caption">時間帯にエントリーすると、同じ時間に入ったチームメイトと一緒にスタートします。いつでも今すぐ走ることもできます。</p>' +
      '<div class="tm-slots">' + slots.map(s => { const mates = slotMates(team, s.id), on = !!ent[s.id]; return '<div class="tm-slot' + (s.open ? ' is-open' : '') + (on ? ' is-on' : '') + '"><div class="grow"><b>' + s.label + '</b><small>' + (mates.length + (on ? 1 : 0)) + '人エントリー' + (s.open ? '　スタート受付中' : '') + '</small><small class="tm-slot-names">' + mates.slice(0, 4).map(m => E(m.name.replace('（デモ）', ''))).join('・') + '</small></div>' + (s.open && on ? '<button class="btn red" data-team="slot-race" data-id="' + E(s.id) + '">走る</button>' : '<button class="tm-entry' + (on ? ' is-on' : '') + '" data-team="slot" data-id="' + E(s.id) + '">' + (on ? 'エントリー済' : 'エントリー') + '</button>') + '</div>'; }).join('') + '</div>' +
      (canTask() || coach() ? '<div class="tm-inline-form"><input type="time" data-team-input="slot" value="' + E(slotDraft) + '" aria-label="時間帯を追加"><button class="friend-secondary" data-team="slot-add">時間帯を追加</button></div>' : '') +
      '<button class="btn red tm-wide" data-team="race">今すぐチームメイトと走る</button><button class="btn outline tm-wide" data-team="slot-demo" data-id="' + E(slots[0]?.id || '') + '">次の時間帯をデモで体験</button>' + monitor;
  }
  function versusView() {
    const cups = teamCups(), my = mine(), teams = leagueData().filter(t => t.sport === team.sport || team.sport === 'その他');
    const contactBlock = coach() ? '<h3 class="tm-h3">対抗戦の相手にコンタクト</h3>' + leagueData().filter(t => t.sport === team.sport).slice(0, 5).map(t => '<div class="tm-row"><span class="grow"><b>' + E(t.name) + '</b><small>' + E(t.sport) + '　' + E(ageName(t.age)) + '</small></span><button class="text-action" data-team="contact" data-id="' + E(t.code) + '">申し込む</button></div>' + (contact === t.code ? '<div class="tm-contact"><textarea data-team-input="contact" maxlength="200" rows="3" placeholder="例 1月中に5kmの対抗戦をお願いできませんか">' + E(contactText) + '</textarea><button class="btn red" data-team="contact-send">送る（デモ）</button></div>' : '')).join('') : '';
    return back('チーム対抗戦') + '<p class="tm-caption">どのチームも同じ人数で走り、参加したランナー全員の平均で順位を決めます。</p>' +
      cups.map(c => { const ev = eventInfo(c.ev), chosen = team.cupEntries?.[c.id] || cupPick[c.id] || [], entered = !!team.cupEntries?.[c.id], cands = (my.bests[c.ev] || []);
        const table = entered ? teamCupStandings(c, my, teams, team.cupEntries[c.id]) : null;
        return '<article class="tm-cup"><div class="tm-cup-head"><span class="cup-dist">' + E(ev.label) + '</span><div class="grow"><b>' + E(c.name) + '</b><small>' + c.size + '人制　' + E(c.date) + '　締切 ' + E(c.deadline) + '</small></div></div>' +
          (entered ? '<p class="tm-entered">エントリー済み　' + chosen.map(id => E((cands.find(b => b.id === id)?.name || '').replace('（デモ）', ''))).join('・') + '</p><h4 class="tm-h4">予想順位（いまの記録で計算）</h4><div class="tm-table">' + table.slice(0, 6).map(r => '<div class="tm-row' + (r.mine ? ' is-you' : '') + '"><b class="tm-rank">' + r.rank + '</b><span class="grow"><b>' + E(r.name) + '</b></span><strong>' + r.label + '</strong></div>').join('') + '</div>' + (coach() ? '<button class="text-action" data-team="cup-cancel" data-id="' + E(c.id) + '">エントリーを取り消す</button>' : '')
            : coach() ? '<p class="tm-caption">出場する' + c.size + '人を選んでください（' + chosen.length + ' / ' + c.size + '）</p><div class="tm-picks">' + (cands.length ? cands.map(b => '<button class="tm-pick' + (chosen.includes(b.id) ? ' is-on' : '') + '" data-team="cup-pick" data-tcup="' + E(c.id) + '" data-id="' + E(b.id) + '"><b>' + E(b.name.replace('（デモ）', '')) + '</b><small>' + showValue(c.ev, b.value) + '</small></button>').join('') : '<p class="sheet-note">この種目の記録があるメンバーがいません。</p>') + '</div><button class="btn red tm-wide" data-team="cup-entry" data-id="' + E(c.id) + '" ' + (chosen.length === c.size ? '' : 'disabled') + '>' + c.size + '人でエントリー</button>'
              : '<p class="sheet-note">エントリーは監督が行います。</p>') + '</article>'; }).join('') + contactBlock;
  }

  function markup() {
    let body;
    if (!team) body = step === 'create' ? createView() : step === 'join' ? joinView() : askView();
    else body = ({ members: membersView, internal: internalView, league: leagueView, tasks: tasksView, battle: battleView, versus: versusView }[view] || homeView)();
    return '<section class="scene-page team-page sport-page' + (team && view !== 'home' ? ' tm-sub' : '') + '">' + (team && view !== 'home' ? '' : '<div class="scene-hero team-cover"><div class="scene-art" role="img" aria-label="競技場で集うチーム"></div><div class="scene-gradient"></div><div class="scene-title"><h1>チーム</h1></div></div>') + '<div class="scene-content sport-content tm-content">' + body + '</div></section>';
  }
  function input(key, value) {
    if (key === 'code') joinCode = value; else if (key === 'contact') contactText = value; else if (key === 'slot') slotDraft = value;
    else if (key === 'coachOnly') { team.coachOnlyTasks = !!value; save(); redraw(); }
    else if (['name', 'orgLabel'].includes(key)) draft[key] = value;
    else inputs[key] = value;
  }
  function click(d) {
    const a = d.team, id = d.id;
    if (a === 'ask-yes') { step = 'join'; declined = false; }
    else if (a === 'ask-no') declined = true;
    else if (a === 'back-ask') step = 'ask';
    else if (a === 'to-create') step = 'create';
    else if (a === 'join-role') joinRole = id;
    else if (a.startsWith('d-')) draft[a.slice(2)] = id;
    else if (a === 'join') { const t = joinTeam(joinCode, joinRole); if (!t) { notify('招待コードを入力してください。'); return; } team = t; league = null; save(); view = 'home'; notify('「' + t.name + '」に参加しました。'); }
    else if (a === 'create') { if (!draft.name.trim()) { notify('チーム名を入力してください。'); return; } team = createTeam(draft); league = null; save(); view = 'home'; notify('チームを作成しました。招待コード ' + team.code); }
    else if (a === 'view') { view = id; globalThis.scrollTo?.({ top: 0, behavior: 'instant' }); }
    else if (a === 'in-cat') inCat = id; else if (a === 'in-ev') inEv = id;
    else if (a === 'group') group = id; else if (a === 'lg-cat') lgCat = id; else if (a === 'lg-ev') lgEv = id;
    else if (a === 'task-open') taskOpen = !taskOpen;
    else if (a === 'task-add') { if (!canTask()) return; const title = (inputs.taskTitle || '').trim(); if (!title) { notify('課題名を入力してください。'); return; } team.tasks = [{ id: 'k' + Date.now().toString(36), title: title.slice(0, 30), detail: (inputs.taskDetail || '').trim().slice(0, 60), date: inputs.taskDate || dateKey(), by: coach() ? '監督' : (me().name || 'あなた'), done: [] }, ...(team.tasks || [])].slice(0, 30); inputs.taskTitle = inputs.taskDetail = ''; taskOpen = false; save(); }
    else if (a === 'task-done') { const t = team.tasks.find(x => x.id === id); if (t) { t.done = (t.done || []).includes('you') ? t.done.filter(x => x !== 'you') : [...(t.done || []), 'you']; save(); } }
    else if (a === 'task-del') { team.tasks = team.tasks.filter(x => x.id !== id); save(); }
    else if (a === 'slot') { team.slotEntries = team.slotEntries || {}; if (team.slotEntries[id]) delete team.slotEntries[id]; else team.slotEntries[id] = true; save(); notify(team.slotEntries[id] ? 'エントリーしました。時間になったら一緒にスタートします。' : 'エントリーを取り消しました。'); }
    else if (a === 'slot-add') { if (!/^\d\d:\d\d$/.test(slotDraft)) { notify('時刻を入力してください。'); return; } team.slots = [...new Set([...(team.slots || []), slotDraft])].sort().slice(0, 8); slotDraft = ''; save(); }
    else if (a === 'slot-race' || a === 'slot-demo') { const mates = id ? slotMates(team, id) : athletes(team.members || []); startTeamRace([...mates, meNow()], team.name + (id ? '　' + id.slice(-5) : ''), a === 'slot-demo'); return; }
    else if (a === 'race') { startTeamRace(list(), team.name); return; }
    else if (a === 'cup-pick') { const c = d.tcup, cur = cupPick[c] || [], size = teamCups().find(x => x.id === c)?.size || 5; cupPick[c] = cur.includes(id) ? cur.filter(x => x !== id) : cur.length < size ? [...cur, id] : cur; if (cur.length >= size && !cur.includes(id)) notify(size + '人までです。'); }
    else if (a === 'cup-entry') { const c = teamCups().find(x => x.id === id); if (!c || (cupPick[id] || []).length !== c.size) { notify(c ? c.size + '人を選んでください。' : ''); return; } team.cupEntries = { ...(team.cupEntries || {}), [id]: cupPick[id] }; save(); notify('「' + c.name + '」にエントリーしました。'); }
    else if (a === 'cup-cancel') { delete team.cupEntries[id]; save(); }
    else if (a === 'contact') { contact = contact === id ? null : id; contactText = ''; }
    else if (a === 'contact-send') { if (!contactText.trim()) { notify('メッセージを入力してください。'); return; } notify('デモ：対抗戦の申し込みを送る画面です（実際には送信されません）。'); contact = null; }
    else if (a === 'invite') { const text = 'VILTAのチーム「' + team.name + '」に参加しよう。招待コード ' + team.code; if (navigator.share) navigator.share({ text }).catch(() => {}); else { try { if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => notify('招待コードをコピーしました。'), () => notify(text)); else notify(text); } catch { notify(text); } } return; }
    else if (a === 'leave') { if (!confirm('このチームを抜けますか？')) return; team = null; save(); step = 'ask'; declined = false; view = 'home'; }
    redraw();
  }
  return { markup, click, input, get team() { return team; } };
}
