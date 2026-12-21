// Team screens. Players and coaches share the same team page; the menu below "マイチーム" differs by role.
import { clock, dateKey } from './core.mjs';
import {
  SPORTS, ORGS, AGES, ROLES, TEAM_EVENTS, SCOPES, LEAGUE_METRICS, INTERNAL_METRICS, ageName,
  loadTeam, saveTeam, createTeam, joinTeam, myMember, roster, internalRanking, teamSummary, leagueTeams, leagueTable,
} from './team.mjs';

const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chips = (list, cur, action) => '<div class="tm-chips">' + list.map(([id, l]) => '<button data-team="' + action + '" data-id="' + id + '" aria-pressed="' + (String(cur) === String(id)) + '">' + l + '</button>').join('') + '</div>';

export function createTeamUI({ getRecords = () => [], me = () => ({ name: 'あなた', bib: '' }), notify = () => {}, startTeamRace = () => {}, redraw = () => {} } = {}) {
  let team = loadTeam(), step = team ? 'team' : 'ask', draft = { name: '', sport: '陸上', org: 'school', orgLabel: '', age: 'hs', role: 'player' }, joinCode = '', joinRole = 'player';
  let tab = 'members', scope = 'sport', metric = 'distance', event = 5000, inMetric = 'distance', inEvent = 5000, taskOpen = false, contact = null, contactText = '', declined = false;
  let league = null;
  const save = () => saveTeam(team);
  const list = () => roster(team, myMember(getRecords(), { ...me(), role: team.role }));
  const mySummary = () => teamSummary(team.name, list(), { sport: team.sport, age: team.age, code: team.code });
  const leagueData = () => (league ||= leagueTeams(team ? team.code.charCodeAt(0) : 1));

  function askView() {
    if (declined) return '<article class="tm-card tm-ask"><h2>チームに加入していません</h2><p>チームに入ると、メンバーの記録や練習課題、チーム同士の順位が見られます。</p><button class="btn red" data-team="ask-yes">チームに加入する</button></article>';
    return '<article class="tm-card tm-ask"><h2>チームに加入しますか？</h2><p>部活やクラブのメンバーと、練習課題・チーム内順位・チーム対抗戦ができます。</p><div class="tm-ask-actions"><button class="btn red" data-team="ask-yes">加入する</button><button class="btn outline" data-team="ask-no">今はしない</button></div></article>';
  }
  function chooseView() {
    return '<article class="tm-card"><h2>チームに参加</h2><label class="tm-field">招待コード<div class="tm-inline"><input data-team-input="code" maxlength="6" autocapitalize="characters" placeholder="例 AB12CD" value="' + E(joinCode) + '"></div></label>' +
      '<span class="tm-label">役割</span>' + chips(ROLES, joinRole, 'join-role') +
      '<button class="btn red" data-team="join">コードで参加</button><p class="sheet-note">体験版ではどのコードでもデモのチームに参加できます。</p></article>' +
      '<div class="tm-or">または</div><button class="tm-create-open" data-team="to-create"><b>チームを作成</b><small>部活・クラブのチームを新しく作る</small><span>›</span></button>' +
      '<button class="cm-row-link" data-team="back-ask"><span>戻る</span><span>‹</span></button>';
  }
  function createView() {
    return '<article class="tm-card tm-create"><h2>チームを作成</h2>' +
      '<label class="tm-field">チーム名<input data-team-input="name" maxlength="30" placeholder="例 青葉高校 陸上競技部" value="' + E(draft.name) + '"></label>' +
      '<span class="tm-label">チームの競技</span>' + chips(SPORTS.map(s => [s, s]), draft.sport, 'd-sport') +
      '<span class="tm-label">所属</span>' + chips(ORGS, draft.org, 'd-org') +
      '<label class="tm-field">' + (draft.org === 'school' ? '学校名・部活名' : 'クラブ名') + '<input data-team-input="orgLabel" maxlength="30" placeholder="' + (draft.org === 'school' ? '例 青葉高校 サッカー部' : '例 港南ランニングクラブ') + '" value="' + E(draft.orgLabel) + '"></label>' +
      '<span class="tm-label">年代</span>' + chips(AGES, draft.age, 'd-age') +
      '<span class="tm-label">あなたの役割</span>' + chips(ROLES, draft.role, 'd-role') +
      '<button class="btn red" data-team="create">作成する</button></article><button class="cm-row-link" data-team="ask-yes"><span>戻る</span><span>‹</span></button>';
  }

  function header() {
    return '<article class="tm-myteam"><div class="tm-myteam-top"><div class="tm-crest" aria-hidden="true">' + E(Array.from(team.name)[0] || 'T') + '</div><div><small>マイチーム</small><h2>' + E(team.name) + '</h2><p>' + E(team.sport) + '　' + E(ageName(team.age)) + (team.orgLabel ? '　' + E(team.orgLabel) : '') + '</p></div><span class="tm-role">' + (team.role === 'coach' ? 'コーチ' : '選手') + '</span></div>' +
      '<div class="tm-code"><span>招待コード <b>' + E(team.code) + '</b></span><button data-team="invite">招待する</button></div>' +
      '<div class="tm-tabs" role="tablist">' + (team.role === 'coach' ? [['members', 'メンバー'], ['internal', 'チーム内順位']] : [['members', 'メンバー'], ['league', 'チーム順位'], ['internal', 'チーム内順位']]).map(([id, l]) => '<button role="tab" aria-selected="' + (tab === id) + '" data-team="tab" data-id="' + id + '">' + l + '</button>').join('') + '</div>' +
      '<div class="tm-panel">' + (tab === 'league' && team.role !== 'coach' ? leaguePanel() : tab === 'internal' ? internalPanel() : membersPanel()) + '</div></article>';
  }
  function membersPanel() {
    const l = list();
    return '<div class="tm-members">' + l.map(m => '<div class="tm-member' + (m.you ? ' is-you' : '') + '"><span class="bib-mini">' + E(m.bib || (m.role === 'coach' ? 'C' : '—')) + '</span><span class="grow"><b>' + E(m.name) + (m.you ? '（あなた）' : '') + '</b><small>' + (m.role === 'coach' ? 'コーチ' : '今月 ' + (m.monthMeters / 1000).toFixed(1) + ' km　' + m.runs + '回') + '</small></span>' + (m.role !== 'coach' && m.events?.[5000] ? '<strong>5km ' + clock(m.events[5000].best) + '</strong>' : '') + '</div>').join('') + '</div><p class="sheet-note">' + athletesCount(l) + '人の選手（デモのメンバーを含む）</p>';
  }
  const athletesCount = l => l.filter(m => m.role !== 'coach').length;
  function leaguePanel() {
    const rows = leagueTable(leagueData(), mySummary(), { scope, metric, event }), mine = rows.find(r => r.mine);
    return chips(SCOPES, scope, 'scope') + chips(LEAGUE_METRICS, metric, 'metric') + (metric !== 'distance' ? chips(TEAM_EVENTS.map(([m, l]) => [m, l]), event, 'event') : '') +
      (mine ? '<div class="tm-mine-rank"><span>' + E(SCOPES.find(s => s[0] === scope)[1]) + '</span><b>' + mine.rank + '<small>位 / ' + rows.length + 'チーム</small></b></div>' : '<p class="sheet-note">この種目の記録がそろうと順位がつきます' + (metric === 'ace' ? '（3人以上）' : '') + '。</p>') +
      '<div class="tm-table">' + rows.slice(0, 12).map(r => '<div class="tm-row' + (r.mine ? ' is-you' : '') + '"><b class="tm-rank">' + r.rank + '</b><span class="grow"><b>' + E(r.t.name) + '</b><small>' + E(r.t.sport) + '　' + E(ageName(r.t.age)) + '</small>' + (r.aces ? '<small class="tm-aces">' + r.aces.map(a => E(a.name.replace('（デモ）', '')) + ' ' + clock(a.time)).join('　') + '</small>' : '') + '</span><strong>' + r.label + '</strong></div>').join('') + '</div>' +
      '<p class="sheet-note">' + (metric === 'distance' ? '今月の1人あたり平均走行距離' : metric === 'time' ? '選手の自己ベストの平均' : '速い3人の自己ベストの平均') + '。ほかのチームは体験用の架空データです。</p>';
  }
  function internalPanel() {
    const rows = internalRanking(list(), inMetric, inEvent);
    return chips(INTERNAL_METRICS, inMetric, 'in-metric') + (['best', 'avg'].includes(inMetric) ? chips(TEAM_EVENTS.map(([m, l]) => [m, l]), inEvent, 'in-event') : '') +
      (rows.length ? '<div class="tm-table">' + rows.map(r => '<div class="tm-row' + (r.you ? ' is-you' : '') + '"><b class="tm-rank">' + r.rank + '</b><span class="bib-mini">' + E(r.bib || '') + '</span><span class="grow"><b>' + E(r.name) + (r.you ? '（あなた）' : '') + '</b></span><strong>' + r.label + '</strong></div>').join('') + '</div>' : '<p class="sheet-note">この種目の記録がまだありません。</p>');
  }

  function tasksBlock(coach) {
    const tasks = team.tasks || [];
    return '<section class="tm-section"><div class="tm-section-head"><h3>' + (coach ? 'チーム練習課題の作成' : 'チーム練習課題') + '</h3><button class="text-action" data-team="task-open">' + (taskOpen ? '閉じる' : '＋ 課題を作る') + '</button></div>' +
      (taskOpen ? '<div class="tm-task-form"><input data-team-input="taskTitle" maxlength="30" placeholder="例 400m × 8"><input data-team-input="taskDetail" maxlength="60" placeholder="ポイント（任意）"><input data-team-input="taskDate" type="date" value="' + dateKey(new Date(Date.now() + 864e5)) + '"><button class="btn red" data-team="task-add">課題を追加</button></div>' : '') +
      (tasks.length ? tasks.map(t => { const done = (t.done || []).includes('you'), n = (t.done || []).length; return '<div class="tm-task"><div class="grow"><small>' + E(t.date) + '　' + E(t.by) + '</small><b>' + E(t.title) + '</b>' + (t.detail ? '<small>' + E(t.detail) + '</small>' : '') + '<small class="tm-done-count">完了 ' + n + ' / ' + athletesCount(list()) + '人</small></div>' + (coach ? '<button class="cm-x" data-team="task-del" data-id="' + E(t.id) + '" aria-label="課題を削除">×</button>' : '<button class="task-complete' + (done ? ' done' : '') + '" data-team="task-done" data-id="' + E(t.id) + '">' + (done ? '完了' : '未完了') + '</button>') + '</div>'; }).join('') : '<p class="sheet-note">課題はまだありません。</p>') + '</section>';
  }
  function raceBlock(coach) {
    if (coach) {
      const r = list().filter(m => m.role !== 'coach' && !m.you).slice(0, 6);
      return '<section class="tm-section"><div class="tm-section-head"><h3>チーム内対戦（モニター）</h3></div><p class="sheet-note">デモ表示です。実際の選手の位置ではありません。</p><div class="tm-table">' + r.map((m, i) => { const prog = Math.min(5, 1.2 + ((i * 7 + new Date().getMinutes()) % 38) / 10); return '<div class="tm-row"><b class="tm-rank">' + (i + 1) + '</b><span class="bib-mini">' + E(m.bib) + '</span><span class="grow"><b>' + E(m.name) + '</b><small>5km 課題</small></span><strong>' + prog.toFixed(1) + ' km</strong></div>'; }).join('') + '</div><button class="btn outline" data-team="race">自分も一緒に走る</button></section>';
    }
    return '<section class="tm-section"><div class="tm-section-head"><h3>チーム内対戦</h3></div><p class="sheet-note">チームメイトの自己ベストのペースで走るランナーと勝負します。ゼッケンと名前がレース中に表示されます。</p><button class="btn red" data-team="race">チームメイトと走る</button></section>';
  }
  function versusBlock(coach) {
    const rivals = leagueData().filter(t => t.sport === team.sport).slice(0, 5);
    if (coach) return '<section class="tm-section"><div class="tm-section-head"><h3>チーム対抗戦の相手にコンタクト</h3></div>' + rivals.map(t => '<div class="tm-row"><span class="grow"><b>' + E(t.name) + '</b><small>' + E(t.sport) + '　' + E(ageName(t.age)) + '　平均 ' + (t.avgDistance / 1000).toFixed(0) + ' km/月</small></span><button class="text-action" data-team="contact" data-id="' + E(t.code) + '">申し込む</button></div>' + (contact === t.code ? '<div class="tm-contact"><textarea data-team-input="contact" maxlength="200" rows="3" placeholder="例 1月中に5kmの対抗戦をお願いできませんか">' + E(contactText) + '</textarea><button class="btn red" data-team="contact-send">送る（デモ）</button></div>' : '')).join('') + '</section>';
    const match = (team.matches || [])[0];
    const vs = match ? rivals.find(t => t.code === match.vs) || rivals[0] : rivals[0], me5 = mySummary().ace[5000], them = vs?.ace[5000];
    return '<section class="tm-section"><div class="tm-section-head"><h3>チーム対抗戦</h3></div>' + (vs ? '<div class="tm-versus"><div><small>' + E(team.name) + '</small><b>' + (me5 ? clock(me5.avg) : '—') + '</b></div><span>VS</span><div><small>' + E(vs.name) + '</small><b>' + (them ? clock(them.avg) : '—') + '</b></div></div><p class="sheet-note">5km エース3人の平均タイムで比べます。対抗戦の申し込みはコーチが行います。</p>' : '<p class="sheet-note">対戦相手はまだいません。</p>') + '</section>';
  }

  function markup() {
    let body;
    if (!team) body = step === 'create' ? createView() : step === 'join' ? chooseView() : askView();
    else body = header() + (team.role === 'coach'
      ? tasksBlock(true) + raceBlock(true) + '<section class="tm-section"><div class="tm-section-head"><h3>選手ランキング</h3></div>' + internalPanel() + '</section>' + versusBlock(true)
      : tasksBlock(false) + raceBlock(false) + versusBlock(false)) +
      '<button class="cm-row-link" data-team="leave"><span>チームを抜ける</span><span>›</span></button>';
    return '<section class="scene-page team-page sport-page"><div class="scene-hero team-cover"><div class="scene-art" role="img" aria-label="競技場で集うチーム"></div><div class="scene-gradient"></div><div class="scene-title"><h1>チーム</h1></div></div><div class="scene-content sport-content tm-content">' + body + '</div></section>';
  }

  function input(key, value) {
    if (key === 'code') joinCode = value; else if (key === 'contact') contactText = value;
    else if (['name', 'orgLabel'].includes(key)) draft[key] = value;
    else inputs[key] = value;
  }
  const inputs = {};
  function click(d) {
    const a = d.team, id = d.id;
    if (a === 'ask-yes') { step = 'join'; declined = false; }
    else if (a === 'ask-no') declined = true;
    else if (a === 'back-ask') step = 'ask';
    else if (a === 'to-create') step = 'create';
    else if (a === 'join-role') joinRole = id;
    else if (a.startsWith('d-')) draft[a.slice(2)] = id;
    else if (a === 'join') { const t = joinTeam(joinCode, joinRole); if (!t) { notify('招待コードを入力してください。'); return; } team = t; save(); step = 'team'; tab = 'members'; notify('「' + t.name + '」に参加しました。'); }
    else if (a === 'create') { if (!draft.name.trim()) { notify('チーム名を入力してください。'); return; } team = createTeam(draft); save(); step = 'team'; tab = 'members'; notify('チームを作成しました。招待コード ' + team.code); }
    else if (a === 'tab') tab = id;
    else if (a === 'scope') scope = id; else if (a === 'metric') metric = id; else if (a === 'event') event = +id;
    else if (a === 'in-metric') inMetric = id; else if (a === 'in-event') inEvent = +id;
    else if (a === 'task-open') taskOpen = !taskOpen;
    else if (a === 'task-add') { const title = (inputs.taskTitle || '').trim(); if (!title) { notify('課題名を入力してください。'); return; } team.tasks = [{ id: 'k' + Date.now().toString(36), title: title.slice(0, 30), detail: (inputs.taskDetail || '').trim().slice(0, 60), date: inputs.taskDate || dateKey(), by: team.role === 'coach' ? 'コーチ' : (me().name || 'あなた'), done: [] }, ...(team.tasks || [])].slice(0, 30); inputs.taskTitle = inputs.taskDetail = ''; taskOpen = false; save(); }
    else if (a === 'task-done') { const t = team.tasks.find(x => x.id === id); if (t) { t.done = t.done || []; t.done = t.done.includes('you') ? t.done.filter(x => x !== 'you') : [...t.done, 'you']; save(); } }
    else if (a === 'task-del') { team.tasks = team.tasks.filter(x => x.id !== id); save(); }
    else if (a === 'race') { startTeamRace(list(), team.name); return; }
    else if (a === 'contact') { contact = contact === id ? null : id; contactText = ''; }
    else if (a === 'contact-send') { if (!contactText.trim()) { notify('メッセージを入力してください。'); return; } notify('デモ：対抗戦の申し込みを送る画面です（実際には送信されません）。'); team.matches = [{ id: 'x' + Date.now(), vs: contact, status: 'requested', date: dateKey() }]; save(); contact = null; }
    else if (a === 'invite') { const text = 'VILTAのチーム「' + team.name + '」に参加しよう。招待コード ' + team.code; if (navigator.share) navigator.share({ text }).catch(() => {}); else { try { navigator.clipboard.writeText(text); notify('招待コードをコピーしました。'); } catch { notify(text); } } return; }
    else if (a === 'leave') { if (!confirm('このチームを抜けますか？')) return; team = null; save(); step = 'ask'; declined = false; }
    redraw();
  }
  return { markup, click, input, get team() { return team; } };
}
