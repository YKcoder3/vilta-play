import {trainingSchedule,fitnessProgress} from './fitness.mjs';
import {createSocialController} from './social.mjs';
import {createFriendController} from './friends.mjs';
import {buildStats,divisionFor,divisionRank,divisionInfo,DIVISIONS,distanceName,classBounds,seasonOf,daysLeftInSeason} from './community.mjs';
import {openCamera} from './camera.mjs';
import {createTracker} from './gps-track.mjs';
import {makePhotoCard} from './photocard.mjs';
import {createTeamUI} from './team-ui.mjs';
import {teamRaceField} from './team.mjs';
import * as cups from './tournaments.mjs';
import {showRouteMap,createLiveMap,demoPosition,demoRoute,positionAt,DEMO_ROUTE_NAME} from './map.mjs';
import {mixWithMusic,createVoice,createCommentator,PRIORITY,STYLES,FREQUENCIES,DEFAULT_VOICE,speakGap} from './voice.mjs';
import {MAX_KM,MIN_KM,validDistance,clamp,kmLabel,clock,pace,checkPoint,dateKey,dailyTotals,bestFor,ghostMeters,cpuMeters,secondsInput,buildRaceField,raceStandings,raceResults,gapLabel,startList} from './core.mjs';
import {COURSES,SCENES,stageFor,drawRaceFrame,drawRaceMiniMap,loadRaceArt,trackLap,resetGait} from './race-scene.mjs';
loadRaceArt();
const $=s=>document.querySelector(s), app=$('#app');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number(x).toFixed(2), uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const modes={menu:'インターバル',time:'時間指定ラン',free:'フリーラン',goal:'距離指定ラン',cpu:'コンピューター対戦',pb:'自己ベスト対戦',manual:'マシン・手入力'};
const OFFLINE_PREVIEW=false;
const settingsKey='vilta.settings.v1';
let settings={voice:true,interval:60,safety:false,autoShare:true,bibNumber:'',bibText:'',title:'',showPB:true,privacy:null,guide:{...DEFAULT_VOICE}};
try{settings={...settings,...JSON.parse(localStorage.getItem(settingsKey)||'{}')}}catch{}
settings.guide={...DEFAULT_VOICE,...(settings.guide||{})};
const PRIVACY_ITEMS=[['titles','称号'],['pbs','自己ベスト・タイム'],['runs','ラン回数'],['distance','走行距離']];
{const all=()=>({titles:true,pbs:true,runs:true,distance:true});const pv=settings.privacy||{};settings.privacy={friends:{...all(),...(pv.friends||{})},team:{...all(),...(pv.team||{})}}}
const voice=createVoice(()=>({...settings.guide,enabled:settings.voice})),commentator=createCommentator();
function saveSettings(){try{localStorage.setItem(settingsKey,JSON.stringify(settings))}catch{notify('端末に設定を保存できませんでした。')}}
let records=[], db, dbError=false, page='home', mode='cpu', distance=5, cpuPace=300, course='stadium', safety=settings.safety, run=null, finished=null, watch=null, tick=null, mapMode='virtual', month=new Date(), chosen=dateKey(), photo=null, photoLoading=false, editId=null, teamDemo=false, images=new Map(), noticeTimer;
const navItems=[
 ['run','走る','<circle cx="15.9" cy="4.4" r="2.1" fill="currentColor" stroke="none"/><path d="m13.4 8.1-3.6 5.8 6.2 2.4-1.7 5.1M9.8 13.9l-3.4 4.5-3.7 1.4m10.7-11.7 3.4 3.6 3.4-2m-6.8-1.6-4.7-.7-3 4.1"/>'],
 ['feed','フィード','<path d="M4 5.5h16M4 12h16M4 18.5h10"/><circle cx="19" cy="18.5" r="1.6" fill="currentColor" stroke="none"/>'],
 ['home','ホーム','<path d="M3.2 10.5 12 3l8.8 7.5v9.7h-6.1v-6.3H9.3v6.3H3.2z"/>'],
 ['team','チーム','<circle cx="9" cy="7" r="3.4"/><path d="M2 20v-2.2c0-3.1 3-5.3 7-5.3s7 2.2 7 5.3V20m.6-16a3.2 3.2 0 0 1 0 6.4M18 13c2.5.7 4 2.4 4 4.8V20"/>'],
 ['records','マイページ','<circle cx="12" cy="7.5" r="3.8"/><path d="M4.2 20.5c.6-4.1 3.8-6.6 7.8-6.6s7.2 2.5 7.8 6.6"/>']
];
function nav(){const active=['friends','race-setup','race','fitness','live','result','class','cups'].includes(page)?'run':page==='social'?'feed':['settings','terms','privacy','manual','detail'].includes(page)?'records':page;$('#nav').innerHTML=navItems.map(([id,name,shape])=>'<button data-go="'+id+'" class="'+(id==='home'?'home-nav':id==='run'?'run-nav':'')+'" '+(active===id?'aria-current="page"':'')+'><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" aria-hidden="true">'+shape+'</svg><span>'+name+'</span></button>').join('')}
function notify(s){const n=$('#notice');n.textContent=s;n.classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.classList.remove('show'),4500)}
function intro(title,sub=''){return '<div class="pageintro"><h1>'+title+'</h1>'+(sub?'<p class="sub">'+sub+'</p>':'')+'</div>'}
const btn=(label,action,cls='')=>'<button class="btn '+cls+'" data-action="'+action+'">'+label+'</button>';
const link=(label,to,cls='')=>'<button class="btn '+cls+'" data-go="'+to+'">'+label+'</button>';
function section(title,inner,right=''){return '<section class="section"><div class="section-head"><h2>'+title+'</h2>'+right+'</div>'+inner+'</section>'}
const sourceName=r=>r.source==='demo'?'デモ（記録対象外）':r.source==='manual'?'手入力・未検証':'GPS計測';
function photoURL(r){return images.get(r.id)||''}
function refreshURLs(){for(const u of images.values())URL.revokeObjectURL(u);images.clear();for(const r of records)if(r.photo instanceof Blob)images.set(r.id,URL.createObjectURL(r.photo))}
function openDB(){return new Promise((res,rej)=>{const req=indexedDB.open('vilta-local-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('runs',{keyPath:'id'});req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)})}
function requestDB(method,arg){return new Promise((res,rej)=>{if(!db)return rej(new Error('保存先にアクセスできません'));const t=db.transaction('runs',method==='getAll'?'readonly':'readwrite'),r=t.objectStore('runs')[method](arg);t.oncomplete=()=>res(r.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error||new Error('保存中断'))})}
async function reload(){records=(await requestDB('getAll')).sort((a,b)=>b.created-a.created);refreshURLs()}
async function persist(r){try{await requestDB('put',r);await reload();return true}catch(e){notify('保存できませんでした。容量やブラウザ設定を確認してください。');return false}}
const social=createSocialController({getTitles:()=>titles,runCup:c=>runCup(c),openCups:()=>openCups(),openFriends:()=>{feedTab='friends';go('feed')},notify,standalone:false,openRoom:()=>go('friends'),getStats:()=>publicStats(),getRecords:()=>records,onCommunity:()=>{if(page==='home'){const el=$('#home-feed');if(el)el.innerHTML=social.feedPreview()}},onChange:()=>{const el=$('#friend-alert');if(el){el.hidden=!social.count();el.textContent=String(social.count())}if(page==='home'){const band=$('.home-profile-band');if(band&&band.dataset.name!==(social.profile()?.name||''))band.outerHTML=profileBand()}}});
const friends=createFriendController({notify,go,standalone:false,social,speech:s=>speak(s),voiceInterval:()=>settings.voice?settings.interval:0});
const inviteCode=typeof location!=='undefined'?new URLSearchParams(location.search).get('room'):'';
function go(p){if(fitSession&&page==='fitness'){notify('練習を終了してから移動してください。');return;}if(page==='friends'&&(p==='friends'||!friends.leavePage(true)))return;if(p==='social'){feedTab='friends';p='feed'}if(p==='race'){p='run';runCat=null;runEvent=null}if(run&&page==='live'&&p!=='live'){notify('計測中です。終了または中断してから移動してください。');return}if(page==='result'&&p!=='result'){voice.stop();finished=null;photo=null}if(p!==page){photoRaw=null;if(photoPreviewURL){URL.revokeObjectURL(photoPreviewURL);photoPreviewURL=''}if(p!=='detail')photo=null}if(p==='cups'&&page!=='race-setup')cupView=null;page=p;if(p==='race-setup'&&!['cpu','pb'].includes(mode))mode='cpu';if(p==='run'&&!['free','goal','menu','time'].includes(mode))mode='free';if(p!=='run'&&p!=='live'&&p!=='result')placementRun=false;if(p==='run'&&!placementRun&&mode==='goal'&&runEvent!=='distance')mode='free';if(p!=='race-setup'&&p!=='live'&&p!=='result'&&p!=='class')classMatch=false;if(p!=='race-setup'&&p!=='live'&&p!=='result')teamMatch=null;if(p!=='race-setup'&&p!=='live'&&p!=='result')tournamentRun=null;if(p==='run'||p==='race-setup')safety=settings.safety;if(p==='manual'){editId=null;photo=null;photoLoading=false}render();window.scrollTo({top:0,behavior:'instant'});app.focus({preventScroll:true})}
let paintedView='';
function render(){nav();const view=page+':'+(page==='run'?(runCat||'')+':'+(runEvent||''):page==='records'?myTab:page==='feed'?feedTab:'');if(view!==paintedView){paintedView=view;if(app.animate&&!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)app.animate([{opacity:.72,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:190,easing:'ease-out'})}$('#shell')?.classList.toggle('playing',page==='live'&&!!run&&run.mode!=='menu');$('#shell')?.classList.toggle('home-screen',page==='home');$('#shell')?.classList.toggle('scene-screen',['cups','class','race','race-setup','run','team','records','friends','social','fitness','feed'].includes(page));$('#shell')?.classList.toggle('race-screen',page==='race'||page==='race-setup');$('#shell')?.classList.toggle('friend-screen',['friends','social'].includes(page));$('#shell')?.classList.toggle('training-screen',['run','fitness'].includes(page));$('#shell')?.classList.toggle('history-screen',page==='records');$('#shell')?.classList.toggle('lobby-screen',page==='race-setup'||page==='run');$('#shell')?.classList.toggle('team-screen',page==='team');$('#shell')?.classList.toggle('record-screen',page==='records'||page==='detail'||page==='manual');$('#head-caption').textContent=page==='live'?(run?.source==='demo'?'DEMO':'GPS SESSION'):'LOCAL PREVIEW';app.innerHTML=({feed:feedPage,class:classPage,cups:cupsPage,home:home,race:runHub,'race-setup':()=>runConfiguration(true),social:social.markup,friends:friends.markup,run:runPage,fitness:fitnessPage,team:()=>teamUI.markup(),records:history,settings:settingsPage,terms:terms,privacy:privacy,live:live,result:result,manual:manual,detail:detail}[page]||home)();if(page==='friends')friends.mount($('#friend-root'),social.consumeJoin()||inviteCode);social.unmount();const sr=$('#social-root');if(sr&&sr.addEventListener)social.mount(sr,{section:sr.dataset?.section});if(page!=='live'&&liveMap){liveMap.destroy();liveMap=null}if(page==='live'){mountLiveMap();updateLive();startAnimation();}if(page==='result'&&finished?.points?.length>1)showRouteMap($('#route-map'),finished.points);if(page==='detail'){const rr=records.find(x=>x.id===editId);if(rr?.points?.length>1)showRouteMap($('#route-map'),rr.points)}if(dbError&&!['live','terms','privacy','friends','social'].includes(page))app.insertAdjacentHTML('afterbegin','<div class="warning">端末内ストレージが利用できません。記録の保存はできません。</div>')}
function chart(list){const max=Math.max(1000,...list.map(x=>x.m));return '<div class="chart" aria-label="直近の走行距離">'+list.map(x=>'<div class="bar-slot"><div title="'+fmt(x.m/1000)+' km" class="bar '+(!x.m?'zero':'')+'" style="height:'+Math.max(2,x.m/max*65)+'px"></div><span>'+x.date.slice(-2)+'日</span></div>').join('')+'</div>'}
function runList(list,empty='まだ記録がありません。'){return list.length?'<div class="list">'+list.map(r=>'<button data-action="detail" data-id="'+esc(r.id)+'">'+(photoURL(r)?'<img src="'+photoURL(r)+'" alt="" style="width:46px;height:46px;object-fit:cover">':'<span class="mode-logo">'+(r.source==='manual'?'▤':'↗')+'</span>')+'<span class="grow"><strong>'+esc(modes[r.mode]||'ランニング')+'</strong><br><small class="sub">'+esc(r.date)+'　'+sourceName(r)+'</small></span><span class="right"><b>'+kmLabel(r.meters)+'</b> <span class="unit">km</span><small>'+clock(r.seconds)+'</small></span></button>').join('')+'</div>':'<div class="empty">'+empty+'</div>'}
const CPU_LEVELS=[[540,'入門'],[420,'ジョグ'],[360,'初級'],[300,'中級'],[240,'上級'],[180,'競技'],[165,'エリート']];
const MODE_OPTIONS=[['free','フリーラン','自由なルートを、距離を決めずに計測'],['goal','距離指定','決めた距離まで自由な場所で走る'],['cpu','大会モード','5人のCPUと自己ベストに挑戦'],['pb','自己ベスト','同じ距離の過去のGPS完走記録と対戦']];
const COURSE_SHORT={stadium:'トラック',hakone:'箱根風',coast:'海岸',forest:'森林',city:'都市'};
// Community: automatic achievement posts. Demo runs never post; fitness results are self-reported.
const levelName=p=>(CPU_LEVELS.find(([v])=>v===p)||[0,'カスタム'])[1];
function bestCpuLevel(){const wins=records.filter(r=>r.source==='gps'&&r.mode==='cpu'&&r.completed&&r.cpuPace&&r.raceRanking?.find(x=>x.id==='you')?.rank===1);return wins.length?levelName(Math.min(...wins.map(r=>r.cpuPace))):null}
function autoPost(type,data){if(settings.autoShare)return social.publish(type,data)}
async function shareAchievements(saved,prevBest,prevDiv){
 if(saved.source==='gps'&&settings.privacy.friends.pbs){
  const you=saved.raceRanking?.find(x=>x.id==='you');
  if(saved.mode==='cpu'&&saved.completed&&you?.rank===1)await autoPost('cpu_win',{level:levelName(saved.cpuPace),meters:saved.target,seconds:saved.seconds});
  if(saved.completed&&saved.target>0&&(!prevBest||saved.seconds<prevBest.seconds))await autoPost('pb',{meters:saved.target,seconds:saved.seconds});
  const div=divisionFor(records);if(div&&divisionRank(div)>0&&divisionRank(div)>divisionRank(prevDiv))await autoPost('division_up',{division:div});
 }
 social.refreshCommunity();
}
async function shareFitness(r){if(!r||!settings.privacy.friends.pbs)return;if(r.kind==='yoyo'){if(r.meters>=40)await autoPost('yoyo',{meters:r.meters})}else if(r.meters>=20)await autoPost('shuttle',{count:r.meters/20});social.refreshCommunity()}
// ---- 走る: category -> event -> setup ----
let runCat=null,runEvent=null,divisionMatch=false,cupRun=null,menuDraft={reps:5,meters:400,rest:90};
const RUN_CATS=[['solo','個人','ひとりで練習・記録に挑戦','pixel-training.webp'],['friend','フレンドマッチ','離れた友達と同時スタート','pixel-race.webp'],['division','昇格戦','昇格ラインの選手と勝負','course-cover-stadium.webp'],['cup','大会','エントリー中の大会・CPU大会','home-arena.webp']];
const RUN_EVENTS=[['distance','距離','いつもの距離設定で走る'],['shuttle','シャトルラン','20 m 往復・合図に合わせて'],['yoyo','Yo-Yo test','間欠的回復走 IR1'],['menu','独自メニュー','インターバルを組んで走る']];
const EVENT_READY={solo:['distance','shuttle','yoyo','menu'],friend:['distance'],division:['distance'],cup:['distance']};
const MENU_PRESETS=[{name:'400m × 5',reps:5,meters:400,rest:90},{name:'1km × 3',reps:3,meters:1000,rest:120},{name:'200m × 10',reps:10,meters:200,rest:60}];
function savedMenus(){try{const x=JSON.parse(localStorage.getItem('vilta.menus.v1')||'[]');return Array.isArray(x)?x.filter(m=>m&&m.reps>0&&m.meters>0).slice(0,10):[]}catch{return []}}
const menuLabel=m=>(m.meters>=1000?+(m.meters/1000).toFixed(2)+'km':m.meters+'m')+' × '+m.reps;
const menuPreview=()=>'<b class="num">'+menuLabel(menuDraft)+'</b><small>休息 '+menuDraft.rest+'秒　合計 '+fmt(menuDraft.meters*menuDraft.reps/1000)+' km</small>';
function visualChoice(title,detail,scene,attrs,extra=''){
 return '<button type="button" class="visual-choice art-'+scene+' '+extra+'" '+attrs+'><span class="choice-art" aria-hidden="true"></span><span class="choice-copy"><b>'+title+'</b>'+(detail?'<small>'+detail+'</small>':'')+'</span><span class="choice-arrow" aria-hidden="true">›</span></button>';
}
const assetUrl=art=>'assets/'+art;
function runHero(title,sub,art){return '<div class="scene-hero run-hero"><div class="scene-art" role="img" aria-label="" style="background-image:url('+assetUrl(art)+')"></div><div class="scene-gradient"></div><div class="scene-title"><h1>'+title+'</h1><p>'+sub+'</p></div></div>'}
function runPage(){
 if(!runCat)return runHub();
 if(runEvent==='athlete')return athletePage();
 if(runEvent==='menu'||runEvent==='interval')return menuPage();
 if(runEvent==='custom')return customPage();
 if(runCat==='cup'&&runEvent==='distance')return cupHub();
 if(runEvent==='distance'||runEvent==='setup')return runConfiguration(false);
 return eventsPage();
}
function runHub(){
 const d=divisionInfo(classId());
 return '<section class="run-hub scene-page illustrated-hub">'+runHero('走る','','pixel-training.webp')+'<div class="scene-content"><h2 class="hub-h2">レース</h2><div class="visual-menu">'+
 visualChoice('オンライン大会','公式大会・ユーザー開催の大会','stadium','data-go="cups"','featured')+
 visualChoice('CPU大会','コンピューターと勝負','coast','data-action="cpu"')+
 visualChoice('フレンド戦','招待して同時スタート','friends','data-go="friends"')+
 visualChoice('階級戦',d?d.name+'　'+d.label+'の中で順位を争う':'判定計測で階級を決めて勝負','hakone','data-go="class"')+
 '</div><h2 class="hub-h2">トレーニング</h2><div class="visual-menu">'+
 visualChoice('自由ランニング','時間・距離を決めて、順位なしで','riverside','data-action="run-select" data-id="distance"','featured')+
 visualChoice('アスリート向けメニュー','シャトルラン・Yo-Yo・インターバル・独自メニュー','track','data-action="athlete"')+
 visualChoice('トレッドミル','接続・入力','memory','data-go="manual"')+
 '</div></div></section>';
}
function eventsPage(){
 const c=RUN_CATS.find(x=>x[0]===runCat)||RUN_CATS[0],ready=EVENT_READY[c[0]];
 return '<section class="run-hub scene-page">'+runHero(c[1],c[2],c[3])+'<div class="scene-content"><button class="race-back" data-action="run-back">‹ 走る</button><h2 class="hub-h2">種目を選ぶ</h2><div class="run-events">'+RUN_EVENTS.map(([id,t,sub])=>{const ok=ready.includes(id);return '<button class="run-event'+(ok?'':' is-soon')+'" '+(ok?'data-action="run-event" data-id="'+id+'"':'disabled aria-disabled="true"')+'><b>'+t+'</b><small>'+(ok?sub:'準備中')+'</small></button>'}).join('')+'</div>'+(c[0]==='division'?divisionNote():'')+'</div></section>';
}
function chooseEvent(id){
 if(!(EVENT_READY[runCat]||[]).includes(id))return;
 if(runCat==='solo'&&(id==='shuttle'||id==='yoyo')){fitKind=id;fitResult=null;go('fitness');return}
 if(runCat==='friend'){go('friends');return}
 if(runCat==='division'){divisionMatch=true;mode='cpu';cpuPace=divisionPace();go('race-setup');return}
 if(runCat==='solo'&&id==='menu'){mode='menu';runEvent='interval';render();window.scrollTo({top:0,behavior:'instant'});return}
 if(runCat==='solo'){mode=mode==='free'?'free':'goal';cupRun=null}
 runEvent='distance';safety=settings.safety;render();window.scrollTo({top:0,behavior:'instant'});
}
function divisionTarget(){const cur=divisionInfo(divisionFor(records)),i=Math.max(0,DIVISIONS.findIndex(d=>d.id===cur?.id)),next=DIVISIONS[Math.min(cur?i+1:1,DIVISIONS.length-1)];return {cur,next,line:next.limit}}
function divisionPace(){const t=divisionTarget(),pacePerKm=t.line/5;return (CPU_LEVELS.find(([p])=>p<=pacePerKm)||CPU_LEVELS.at(-1))[0]}
function divisionNote(){const t=divisionTarget();return '<p class="division-note">いまのランクは<b>'+(t.cur?t.cur.name:'未判定')+'</b>。「'+t.next.name+'」への昇格ラインは5km換算で<b class="num">'+clock(t.line)+'</b>。この選手たちに勝って完走すると、ランクが上がります。</p>'}
function cupHub(){
 return '<section class="run-hub scene-page illustrated-hub">'+runHero('オンライン大会','','home-arena.webp')+'<div class="scene-content"><button class="race-back" data-go="race">‹ レース</button><h2 class="hub-h2">大会を選ぶ</h2><div id="social-root" class="friend-root social-root social-embed" data-section="cups"></div></div></section>';
}
function runCup(cup){cupRun={id:cup.id,name:cup.name};runCat='cup';runEvent='setup';mode='goal';distance=+(cup.meters/1000).toFixed(4);if(page==='run')render();else go('run');window.scrollTo({top:0,behavior:'instant'})}
function openCups(){runCat='cup';runEvent='distance';cupRun=null;go('run')}
function menuPage(){
 const saved=savedMenus(),all=[...saved,...MENU_PRESETS];
 return '<section class="game-lobby scene-page sport-page">'+runHero('インターバル','','pixel-training.webp')+'<div class="scene-content sport-content"><button class="race-back" data-action="run-back">‹ メニュー</button>'+
 '<article class="sport-sheet menu-sheet"><div class="menu-preview" id="menu-preview">'+menuPreview()+'</div>'+
 '<div class="menu-row"><span>本数</span><div class="menu-stepper"><button data-action="menu-reps" data-step="-1" aria-label="本数を減らす">−</button><b class="num">'+menuDraft.reps+'</b><button data-action="menu-reps" data-step="1" aria-label="本数を増やす">＋</button></div></div>'+
 '<div class="menu-row menu-col"><span>1本の距離</span><div class="menu-chips">'+[100,200,400,800,1000,2000].map(v=>'<button data-action="menu-meters" data-value="'+v+'" aria-pressed="'+(menuDraft.meters===v)+'">'+(v>=1000?v/1000+'km':v+'m')+'</button>').join('')+'</div><label class="menu-custom">ほかの距離<input id="menu-m" type="text" readonly data-keypad="m" data-max="10000" data-label="1本の距離（m）" value="'+menuDraft.meters+'"> m</label></div>'+
 '<div class="menu-row menu-col"><span>休息</span><div class="menu-chips">'+[0,30,60,90,120,180].map(v=>'<button data-action="menu-rest" data-value="'+v+'" aria-pressed="'+(menuDraft.rest===v)+'">'+(v?v+'秒':'なし')+'</button>').join('')+'</div></div>'+
 '<div class="menu-save"><input id="menu-name" maxlength="20" placeholder="メニュー名（任意）" aria-label="メニュー名"><button class="friend-secondary" data-action="menu-save">保存</button></div>'+
 '<div class="lobby-start">'+(OFFLINE_PREVIEW||settings.safety?'':'<label class="lobby-safety"><input id="safety" type="checkbox" '+(safety?'checked':'')+'><span>安全な場所で交通ルールを守り、周囲に注意して走ります。（初回のみ）</span></label>')+
 ''+voiceChip()+'<div class="lobby-actions">'+(!OFFLINE_PREVIEW?'<button class="red" data-action="menu-start" id="start-run" '+(safety?'':'disabled')+'>スタート <span>▶</span></button>':'')+'<button class="'+(OFFLINE_PREVIEW?'red':'outline')+'" data-action="menu-demo">デモ走行 <span>▶</span></button></div><p class="sheet-note">'+(OFFLINE_PREVIEW?'デモは記録対象外です。':'休息中の距離も記録します。')+'</p></div></article>'+
 '<h2 class="hub-h2">保存したメニュー・おすすめ</h2><div class="menu-list">'+all.map((m,i)=>'<div class="menu-item"><button data-action="menu-load" data-index="'+i+'"><b>'+esc(m.name)+'</b><small>'+menuLabel(m)+'　休息'+m.rest+'秒</small></button>'+(i<saved.length?'<button class="cm-x" data-action="menu-del" data-index="'+i+'" aria-label="メニューを削除">×</button>':'<span class="menu-tag">おすすめ</span>')+'</div>').join('')+'</div></div></section>';
}
// Called from updateLive while a custom menu runs. Returns false when the run just ended.
function stepMenu(){
 if(run.paused)return true;
 const s=elapsed(),m=run.menu,plan=m.plan,n=plan.length,cur=plan[run.rep-1],label=k=>plan[k-1]?.label?plan[k-1].label+'、':'';
 if(run.phase==='work'&&run.meters-run.repStart>=cur.meters){
  const t=Math.round((s-run.repStartS)*10)/10;run.menuLog.push({rep:run.rep,seconds:t,label:cur.label,meters:cur.meters});
  if(run.rep>=n){speak('全'+n+'本、完了です。お疲れさまでした。',true);end(true);return false}
  if(cur.rest>0){run.phase='rest';run.restUntil=s+cur.rest;speak(run.rep+'本目、'+spokenTime(t)+'。休息'+cur.rest+'秒です。',true)}
  else{run.rep++;run.repStart=run.meters;run.repStartS=s;speak(run.rep-1+'本目、'+spokenTime(t)+'。続けて'+label(run.rep)+run.rep+'本目。',true)}
 }else if(run.phase==='rest'&&s>=run.restUntil){run.rep++;run.phase='work';run.repStart=run.meters;run.repStartS=s;speak(label(run.rep)+run.rep+'本目、スタート。',true)}
 else if(run.phase==='rest'&&run.restUntil-s<=5.2&&run.restUntil-s>4.8&&!run.warned){run.warned=true;voice.beep(660,120)}
 if(run.phase==='work')run.warned=false;
 const c=plan[run.rep-1];
 run.status=run.phase==='work'?(c.label?c.label+'　':'')+run.rep+' / '+n+'本目　'+Math.max(0,Math.round(run.meters-run.repStart))+' / '+c.meters+' m':'休息 あと'+Math.max(0,Math.ceil(run.restUntil-s))+'秒　次は'+(run.rep+1)+'本目';
 return true;
}
const spokenTime=t=>{const m=Math.floor(t/60),s=Math.round(t%60);return (m?m+'分':'')+s+'秒'};
function menuLog(r){if(!r.menu)return '';return '<div class="menu-log"><b>'+esc(r.menu.blocks?r.menu.name||'独自メニュー':menuLabel(r.menu))+'</b>'+(r.menu.log||[]).map(x=>'<div><span>'+(x.label?esc(x.label)+'　':'')+x.rep+'本目</span><strong class="num">'+clock(x.seconds)+'</strong></div>').join('')+'</div>'}

// Race bib (ゼッケン): the app's signature element for "you".
function bib({name,number,unit='',label='',note='',division=null}){
 return '<div class="bib"><div class="bib-band"><span class="bib-name">'+esc(name)+'</span>'+(division?'<span class="profile-division" style="--div:'+division.color+'">'+division.name+'</span>':'')+'</div>'+(label?'<div class="bib-label">'+esc(label)+'</div>':'')+'<div class="bib-number"><b>'+esc(number)+'</b>'+(unit?'<span>'+esc(unit)+'</span>':'')+'</div>'+(note?'<p class="bib-note">'+esc(note)+'</p>':'')+'</div>';
}
// ---- Titles (称号) and awards ----
let titles=[];try{titles=JSON.parse(localStorage.getItem('vilta.titles.v1')||'[]');if(!Array.isArray(titles))titles=[]}catch{titles=[]}
const saveTitles=()=>{try{localStorage.setItem('vilta.titles.v1',JSON.stringify(titles.slice(0,200)))}catch{}};
// Titles a finished run would earn. Pure so the result screen can preview them before saving.
function titlesFor(r,history=records,prevRank=null){
 const out=[],have=id=>titles.some(t=>t.id===id)||out.some(t=>t.id===id),add=(id,name,detail)=>{if(!have(id))out.push({id,name,detail,date:r.date})};
 const you=r.raceRanking?.find(x=>x.id==='you');
 if(r.mode==='cpu'&&r.completed&&you?.rank===1){
  const level=levelName(r.cpuPace),dist=distanceName(r.target);
  add('cpu-first-win','初優勝','レースで初めて優勝');
  if(r.tournament){const ev=findCup(r.tournament.id);if(r.tournament.place===1)add('cup-'+r.tournament.id,ev?.title||'大会優勝',r.tournament.name+'で優勝')}
  else if(r.teamMatch)add('team-win-'+r.date,'チーム内 1位',r.teamMatch+'のチーム内対戦で1位');
  else if(r.classMatch){const cn=divisionInfo(r.classMatch.id)?.name||'';add('class-win-'+r.classMatch.id+'-'+r.classMatch.season,cn+' 優勝',seasonOf(r.date).name+'の階級戦で優勝')}
  else add('cpu-level-'+r.cpuPace,level+'クラス制覇','CPU大会 '+level+'クラスで優勝');
  add('cpu-dist-'+r.target,dist+' 王者',dist+'のCPU大会で優勝');
  const wins=[r,...history.filter(x=>x.source==='gps'&&x.mode==='cpu')].sort((a,b)=>(b.created||0)-(a.created||0));let streak=0;for(const x of wins){if(x.completed&&x.raceRanking?.find(y=>y.id==='you')?.rank===1)streak++;else break}
  if(streak>=3)add('cpu-streak-3','3連勝','CPU大会で3回連続優勝');if(streak>=5)add('cpu-streak-5','5連勝','CPU大会で5回連続優勝');if(streak>=10)add('cpu-streak-10','10連勝','CPU大会で10回連続優勝');
 }
 if(r.source==='gps'&&r.completed&&r.target>0){const prev=bestFor(history,r.target);if(prev&&r.seconds<prev.seconds)add('pb-'+r.target+'-'+r.date,distanceName(r.target)+' 自己ベスト更新',clock(r.seconds))}
 const rank=divisionFor([r,...history]);if(rank&&divisionRank(rank)>0&&divisionRank(rank)>divisionRank(prevRank)){const info=divisionInfo(rank);add('rank-'+rank,info.name+' 昇格','ランク「'+info.name+'」に到達')}
 return out;
}
function tournamentBlock(r){if(!r.tournament?.place)return '';return '<div class="cup-result in-result"><small>'+esc(r.tournament.name)+'　全体順位</small><b>'+r.tournament.place+'<span>位 / '+r.tournament.total+'人</span></b><small>ヒート '+r.tournament.heat+'位'+(r.source==='demo'?'　デモのため記録されません':'')+'</small></div>'}
function awardBlock(r){
 const you=r.raceRanking?.find(x=>x.id==='you');if(r.mode!=='cpu'||!r.completed||!you||you.rank>3)return '';
 const medal=['','金','銀','銅'][you.rank],label=['','優勝','準優勝','3位'][you.rank],earned=r.source==='gps'?titlesFor(r,records,divisionFor(records)):[];
 return '<div class="award award-'+you.rank+'"><div class="award-medal" aria-hidden="true"><span>'+you.rank+'</span></div><div class="award-text"><small>'+(r.tournament?esc(r.tournament.name):r.teamMatch?'チーム内対戦　'+esc(r.teamMatch):r.classMatch?'階級戦　'+esc(divisionInfo(r.classMatch.id)?.name||''):'CPU大会　'+esc(levelName(r.cpuPace))+'クラス')+'　'+esc(distanceName(r.target))+'</small><b>'+label+'</b><span>'+medal+'メダル</span></div></div>'+
  (earned.length?'<div class="award-titles"><small>保存すると称号を獲得</small>'+earned.map(t=>'<span class="title-chip">'+esc(t.name)+'</span>').join('')+'</div>':r.source==='demo'?'<p class="award-note">デモでは称号は獲得できません。</p>':'');
}
function grantTitles(r,prevRank){const earned=titlesFor(r,records.filter(x=>x.id!==r.id),prevRank);if(!earned.length)return [];titles=[...earned,...titles];saveTitles();return earned}
function titlesContent(){
 const current=settings.title;
 return '<div class="scene-content history-content sport-content"><section class="titles-page"><h2 class="hub-h2">称号 <span>'+titles.length+'</span></h2>'+(titles.length?'<p class="sheet-note">選んだ称号はプロフィールとゼッケンに表示されます。</p><div class="title-list">'+titles.map(t=>'<button class="title-item'+(current===t.name?' is-current':'')+'" data-action="title-pick" data-name="'+esc(t.name)+'"><b>'+esc(t.name)+'</b><small>'+esc(t.detail)+'　'+esc(t.date||'')+'</small><span>'+(current===t.name?'表示中':'表示する')+'</span></button>').join('')+'</div>'+(current?'<button class="cm-row-link" data-action="title-pick" data-name=""><span>称号を表示しない</span><span>›</span></button>':''):'<div class="titles-empty"><b>まだ称号はありません</b><p>CPU大会で優勝する、自己ベストを更新する、ランクが上がると称号がもらえます。</p><button class="btn red" data-action="cpu">CPU大会に出る</button></div>')+'</section></div></section>';
}

const bibName=()=>settings.bibText||social.profile()?.name||'ゲスト';
const bibNumber=()=>{if(settings.bibNumber)return settings.bibNumber;const c=social.profile()?.code||'';let h=0;for(const ch of c)h=(h*31+ch.charCodeAt(0))%9000;return c?String(1000+h):'0000'};
let bibEdit=false,privacyOpen=false;
function bibEditor(){
 if(!bibEdit)return '<div class="my-quick"><button class="bib-edit-open" data-action="bib-edit">ゼッケンを編集</button><button class="bib-edit-open" data-action="privacy-open">公開する情報</button></div>'+(privacyOpen?'<div class="privacy-inline">'+privacyPanel()+'</div>':'');
 return '<div class="bib-editor"><label>番号<input id="bib-number" maxlength="6" inputmode="text" autocapitalize="characters" value="'+esc(settings.bibNumber||'')+'" placeholder="例 1024"></label><label>文字<input id="bib-text" maxlength="10" value="'+esc(settings.bibText||'')+'" placeholder="例 KANTA"></label><p class="sheet-note">番号は英数字6文字まで、文字は10文字まで。この端末のゼッケン表示に使います。</p><div class="bib-editor-actions"><button class="btn red" data-action="bib-save">保存</button><button class="btn outline" data-action="bib-edit">やめる</button></div></div>';
}

let runView='map',pacer='none',pacerPace=360;try{const v=JSON.parse(localStorage.getItem('vilta.runview.v1')||'{}');if(['map','virtual'].includes(v.view))runView=v.view;if(['none','pb','pace'].includes(v.pacer))pacer=v.pacer;if(v.pace>=150&&v.pace<=720)pacerPace=v.pace}catch{}
const saveRunView=()=>{try{localStorage.setItem('vilta.runview.v1',JSON.stringify({view:runView,pacer,pace:pacerPace}))}catch{}};
const paceText=s=>Math.floor(s/60)+':'+String(Math.round(s%60)).padStart(2,'0');
function viewControl(){
 return '<div class="choice-block"><span class="choice-label">画面</span><div class="segmented" role="radiogroup" aria-label="走行中の画面">'+[['map','マップ','実際の地図で現在地とルート'],['virtual','仮想コース','イラストのコースを走る']].map(([id,t,d])=>'<button role="radio" aria-checked="'+(runView===id)+'" class="seg '+(runView===id?'is-on':'')+'" data-action="run-view" data-id="'+id+'"><b>'+t+'</b><small>'+d+'</small></button>').join('')+'</div><p class="sheet-note">どちらの画面でも、走ったルートはGPSで記録され、終了後に地図で確認できます。</p></div>';
}
function pacerControl(pb){
 const free=mode==='free';
 return '<div class="choice-block"><span class="choice-label">ペースメーカー</span><div class="segmented three" role="radiogroup" aria-label="ペースメーカー">'+[['none','なし'],['pb','自己ベスト'],['pace','目標ペース']].map(([id,t])=>{const off=id==='pb'&&free;return '<button role="radio" aria-checked="'+(pacer===id)+'" class="seg '+(pacer===id?'is-on':'')+'" data-action="pacer" data-id="'+id+'" '+(off?'disabled':'')+'><b>'+t+'</b></button>'}).join('')+'</div>'+
 (pacer==='pace'?'<div class="pace-dial"><button data-action="pacer-pace" data-step="10" aria-label="ペースを遅くする">−</button><div><b class="num">'+paceText(pacerPace)+'</b><small>/km</small></div><button data-action="pacer-pace" data-step="-10" aria-label="ペースを速くする">＋</button></div>':'')+
 '<p class="sheet-note">'+(pacer==='pb'&&!free?(pb?'この距離の自己ベスト（'+clock(pb.seconds)+'）と同じペースで並走します。':'この距離の自己ベストがまだありません。デモではサンプルで試せます。'):pacer==='pb'?'自己ベストのペースメーカーは距離指定ランで使えます。':pacer==='pace'?'設定したペースで一定に走るランナーが並走します。順位はつきません。':'ひとりで自由に走ります。')+'</p></div>';
}
function soloField(target,pb,demo){
 const t=target||1e7;
 if(pacer==='pace')return [{id:'pacer',name:'ペースメーカー',color:'#8fd8d2',paceSeconds:pacerPace,finishTime:t/1000*pacerPace,lane:.63,hue:150,ghost:true}];
 if(pacer==='pb'&&target)return buildRaceField(target,pacerPace,pb,{demo,onlyPB:true});
 return [];
}
const usesWorld=()=>!!run&&(['cpu','pb'].includes(run.mode)||(['goal','free','time'].includes(run.mode)&&run.view==='virtual'));
const isRaceMode=()=>!!run&&['cpu','pb'].includes(run.mode);
const worldTarget=()=>run.target||Math.max(1000,Math.ceil((run.meters+1)/1000)*1000);
let liveMap=null;
function livePosition(){
 if(!run)return null;
 if(run.source==='demo')return demoPosition(run.meters);
 const p=run.points.at(-1);return p?{lat:p.lat,lon:p.lon}:null;
}
function liveRoute(){
 if(!run)return [];
 if(run.source==='demo'){const out=[];for(let m=0;m<=run.meters;m+=30)out.push(demoPosition(m));out.push(demoPosition(run.meters));out[0].segment=true;return out}
 return run.points;
}
function pacerPosition(){
 if(!run||!run.field.length||isRaceMode())return null;
 const ref=standings(elapsed()).find(r=>r.ghost);if(!ref)return null;
 return run.source==='demo'?demoPosition(ref.meters):positionAt(run.points,ref.meters);
}
function mountLiveMap(){
 const el=$('#live-map');if(!el){liveMap?.destroy();liveMap=null;return}
 if(liveMap&&liveMap.el===el)return;
 liveMap?.destroy();liveMap=createLiveMap(el);liveMap.el=el;
}
function updateLiveMap(){if(liveMap)liveMap.update(liveRoute(),livePosition(),pacerPosition())}
function mapLive(){
 const ref=run.field.length;
 return '<section class="map-live"><div id="live-map" class="live-map" aria-label="現在地と走ったルートの地図"></div><div class="map-live-top"><div class="race-brand">V<span>!</span>LTA <span class="session-chip">'+(run.source==='demo'?'DEMO ×15':'GPS')+'</span></div>'+(run.source==='demo'?'<span class="map-demo-note">デモ　'+DEMO_ROUTE_NAME+'</span>':'')+'<button data-action="voice-toggle" class="hud-voice map-voice'+(settings.voice?' is-on':'')+'" aria-pressed="'+settings.voice+'" aria-label="音声ガイド"><span class="vc-icon">'+(settings.voice?'🔊':'🔇')+'</span></button><button class="map-recenter" data-action="map-recenter" aria-label="現在地に戻る">現在地</button></div><div class="map-live-panel"><div class="map-live-main"><div><small>距離</small><b id="live-distance" class="num">0.00 <span class="unit">km</span></b></div>'+(ref?'<div class="pacer-gap"><small>'+(run.field[0].id==='pacer'?'ペースメーカー':'自己ベスト')+'との差</small><b id="pacer-gap">—</b></div>':'')+'</div><div class="map-live-values"><div><small>タイム</small><b id="live-time">00:00</b></div><div><small>ペース /km</small><b id="live-pace">—</b></div><div><small>'+(run.target?'残り':'経過')+'</small><b id="live-rem">—</b></div></div><div class="race-progress"><div id="progress-fill" style="width:0%"></div></div><p class="map-live-status" id="gps-status" role="status"></p><div class="race-control-buttons"><button class="race-pause" id="pause" data-action="pause">一時停止</button><button class="race-end" data-action="finish">終了</button><button class="race-abort" data-action="abort">中断</button></div>'+(run.source==='demo'?'<div class="demo-control"><span>デモペース</span><button data-action="demo-slower" aria-label="デモペースを遅くする">−</button><strong id="demo-pace">5:15 /km</strong><button data-action="demo-faster" aria-label="デモペースを速くする">＋</button></div>':'<p class="race-safety">周囲を優先。操作は安全な場所で停止してから。</p>')+'</div></section>';
}

function routeCard(r){
 if(!(r.points?.length>1))return r.source==='gps'?'<div class="route-card"><p class="sheet-note">位置情報が記録されなかったため、ルートはありません。</p></div>':'';
 return '<div class="route-card"><div class="route-card-head"><b>走ったルート</b><small>'+(r.source==='demo'?'デモ　'+DEMO_ROUTE_NAME:kmLabel(r.meters)+' km　GPS記録')+'</small></div><div id="route-map" class="route-map" aria-label="走ったルートの地図"></div><div class="route-legend"><span><i class="lg-slow"></i>ゆっくり</span><span><i class="lg-mid"></i>ふつう</span><span><i class="lg-fast"></i>速い</span><span class="route-km">● 1kmごと</span></div></div>';
}

function commentSample(){const st=settings.guide.style;return {hype:'残り1キロ！前を行くエースまでわずか15メートル！射程圏内だ、いけー！',broadcast:'さあ残り1キロ。前を行くエースまで15メートル、差が詰まってきました。',game:'残り1キロ！前のエースまであと15メートル！いけるぞ！',hot:'残り1キロ！前まで15メートル、ここで詰めろ！',calm:'残り1キロです。前のランナーまで15メートル。呼吸を整えていきましょう。',info:'残り1キロ。前まで15メートル。'}[st]||'ヴィルタ。周囲に注意して走りましょう。'}
function voiceSettings(){
 const g=settings.guide,voices=voice.voices(),cur=voice.current();
 const voiceSelect=voices.length?'<select id="guide-voice" aria-label="読み上げの声"><option value="">おすすめ（自動）'+(cur&&!g.voiceName?'　'+esc(cur.name):'')+'</option>'+voices.map(v=>'<option value="'+esc(v.name)+'" '+(g.voiceName===v.name?'selected':'')+'>'+esc(v.name)+'</option>').join('')+'</select>':'<small class="sub">この端末には日本語の声がありません</small>';
 return section('音声ガイド・実況','<div class="setting"><div><strong>音声ガイド</strong><small class="sub">走行中の実況・コーチ・距離の読み上げ</small></div><input type="checkbox" id="voice" aria-label="音声ガイド" '+(settings.voice?'checked':'')+'></div>'+
 '<div class="voice-styles" role="radiogroup" aria-label="実況スタイル">'+STYLES.map(([id,t])=>'<button class="seg '+(g.style===id?'is-on':'')+'" role="radio" aria-checked="'+(g.style===id)+'" data-action="guide-style" data-id="'+id+'">'+t+'</button>').join('')+'</div>'+
 '<div class="setting"><div><strong>声</strong><small class="sub">端末で一番自然な日本語の声を自動で選びます</small></div>'+voiceSelect+'</div>'+
 '<div class="setting"><div><strong>話す頻度</strong></div><div class="mini-seg">'+FREQUENCIES.map(([id,t])=>'<button class="seg '+(g.frequency===id?'is-on':'')+'" data-action="guide-freq" data-id="'+id+'">'+t+'</button>').join('')+'</div></div>'+
 '<div class="setting slider-setting"><label for="guide-volume"><strong>声の音量</strong></label><input id="guide-volume" type="range" min="0" max="1" step=".1" value="'+g.voiceVolume+'"></div>'+
 '<div class="setting slider-setting"><label for="beep-volume"><strong>合図音の音量</strong></label><input id="beep-volume" type="range" min="0" max="1" step=".1" value="'+g.beepVolume+'"></div>'+
 '<div class="setting slider-setting"><label for="guide-rate"><strong>話す速さ</strong></label><input id="guide-rate" type="range" min=".8" max="1.4" step=".05" value="'+g.rate+'"></div>'+
 '<div class="setting"><span><strong>試しに聞く</strong><small class="sub">選んだスタイルで再生</small></span><button class="pill" data-action="voice-test">再生</button></div>'+
 '<p class="sheet-note">優先順位は「安全・計測の合図」「距離や順位」「コーチ」「実況」の順。大事な合図は実況を止めて先に流れます。音楽アプリはそのまま再生できます。音楽の音量を自動で下げる機能とプロの実況音声は、スマホアプリ版で対応予定です。</p>')+
 section('音楽','<div class="list"><div class="item"><span class="grow"><strong>Spotify / Apple Music / Amazon Music</strong><br><small class="sub">音楽アプリで再生したまま走れます。実況の上に音楽が重なります</small></span><span class="tag">併用可</span></div></div>');
}

// ---- 階級戦 (class races) ----
let classMatch=false,placementRun=false,demoClass=null;
try{demoClass=JSON.parse(localStorage.getItem('vilta.demoClass.v1')||'null')}catch{}
const realClass=()=>divisionFor(records,new Date());
const classId=()=>realClass()||demoClass?.id||null;
const classIsDemo=()=>!realClass()&&!!demoClass?.id;
// Pace (s/km) at `target` metres for a given 5 km equivalent time.
const paceFor5k=(fiveK,target)=>fiveK*Math.pow(target/5000,1.06)/(target/1000);
function classField(id,target,pb,demo){
 const [fast,slow]=classBounds(id),n=7,mid=(fast+slow)/2,base=paceFor5k(mid,target);
 const offsets=Array.from({length:n},(_,i)=>{const f=fast+(slow-fast)*(i+.5)/n;return paceFor5k(f,target)/base-1});
 const season=seasonOf();return buildRaceField(target,base,pb,{demo,noPB:!settings.showPB,offsets,seed:divisionRank(id)*1000+season.year*4+season.q+Math.round(target)});
}
function seasonTable(id){
 const season=seasonOf(),seed=divisionRank(id)*97+season.year*4+season.q,names=startList(9,seed),pts=[10,7,5,3,1];
 const mine=records.filter(r=>r.classMatch?.id===id&&r.classMatch?.season===season.id&&r.completed).reduce((a,r)=>a+(pts[(r.raceRanking?.find(x=>x.id==='you')?.rank||9)-1]||1),0);
 const rows=names.map((x,i)=>({name:x.name,bib:x.bib,points:Math.max(0,Math.round(34-i*3.4+((seed*(i+3))%5)))}));
 rows.push({name:bibName(),bib:bibNumber(),points:mine,you:true});
 return rows.sort((a,b)=>b.points-a.points||(a.you?-1:1)).map((r,i)=>({...r,rank:i+1}));
}
function classLadder(cur){
 return '<div class="class-ladder">'+[...DIVISIONS].reverse().map(d=>{const [f,s]=classBounds(d.id);return '<div class="class-step'+(d.id===cur?' is-you':'')+'" style="--div:'+d.color+'"><b>'+d.level+'</b><span>'+d.label+'</span><small>5km '+(d.level===10?'〜'+clock(s):d.level===1?clock(f)+'〜':clock(f)+'〜'+clock(s))+'</small></div>'}).join('')+'</div>';
}
function classPage(){
 const id=classId(),d=divisionInfo(id),season=seasonOf();
 if(!d)return '<section class="run-hub scene-page class-page">'+runHero('階級戦','','course-cover-stadium.webp')+'<div class="scene-content"><button class="race-back" data-go="run">‹ 走る</button><article class="sport-sheet class-intro"><h2>まずは判定計測</h2><p>ボクシングの階級のように、同じくらいの速さのランナー同士で戦います。最初に1回タイムを計って、1〜10の階級を決めます。</p><ol class="class-steps"><li>1・3・5kmのどれかを全力で走る</li><li>タイムから階級が決まる</li><li>同じ階級のランナーと順位を争う</li></ol><button class="btn red" data-action="placement">判定計測をはじめる</button><p class="sheet-note">階級はシーズン（年4回）ごとに見直されます。</p></article><h2 class="hub-h2">階級の目安</h2>'+classLadder(null)+'</div></section>';
 const table=seasonTable(id),me=table.find(r=>r.you);
 return '<section class="run-hub scene-page class-page">'+runHero('階級戦','','course-cover-stadium.webp')+'<div class="scene-content"><button class="race-back" data-go="run">‹ 走る</button>'+
 '<article class="class-card" style="--div:'+d.color+'"><div class="class-badge"><small>階級</small><b>'+d.level+'</b></div><div class="class-card-text"><b>'+d.label+'</b><small>'+esc(season.name)+'　残り'+daysLeftInSeason()+'日</small>'+(classIsDemo()?'<small class="class-demo">デモ判定</small>':'')+'</div><div class="class-card-rank"><small>階級内</small><b>'+me.rank+'<span>位</span></b></div></article>'+
 '<button class="btn red class-go" data-action="class-race">階級'+d.level+'のレースに出る</button>'+
 '<h2 class="hub-h2">今シーズンの階級'+d.level+'ランキング</h2><div class="season-table">'+table.slice(0,10).map(r=>'<div class="season-row'+(r.you?' is-you':'')+'"><b>'+r.rank+'</b><span class="bib-mini">'+esc(r.bib)+'</span><span class="grow">'+esc(r.name)+(r.you?'（あなた）':'')+'</span><strong>'+r.points+' pt</strong></div>').join('')+(me.rank>10?'<div class="season-row is-you"><b>'+me.rank+'</b><span class="bib-mini">'+esc(me.bib)+'</span><span class="grow">'+esc(me.name)+'（あなた）</span><strong>'+me.points+' pt</strong></div>':'')+'</div><p class="sheet-note">階級戦の順位でポイントが入ります（1位10・2位7・3位5・4位3・完走1）。シーズン終了時のタイムで次の階級が決まります。</p>'+
 '<h2 class="hub-h2">階級</h2>'+classLadder(id)+'<button class="cm-row-link" data-action="placement"><span>判定計測をやり直す</span><span>›</span></button></div></section>';
}

// ---- Voice guide quick toggle ----
function voiceChip(){const st=(STYLES.find(([id])=>id===settings.guide.style)||STYLES[0])[1];return '<div class="voice-chip-row"><button class="voice-chip'+(settings.voice?' is-on':'')+'" data-action="voice-toggle" aria-pressed="'+settings.voice+'"><span class="vc-icon" aria-hidden="true">'+(settings.voice?'🔊':'🔇')+'</span>音声ガイド '+(settings.voice?'ON':'OFF')+'</button><button class="voice-style-link" data-go="settings">'+st+' ›</button></div>'}
function pbToggle(){return '<label class="pb-toggle"><input type="checkbox" id="show-pb" '+(settings.showPB?'checked':'')+'><span><b>自己ベストも一緒に走る</b><small>順位には入らない目標ランナーとして出場</small></span></label>'}

// ---- Training: athlete menus ----
function athletePage(){
 return '<section class="run-hub scene-page">'+runHero('アスリート向け','シャトルラン・Yo-Yo・インターバル・独自メニュー','pixel-training.webp')+'<div class="scene-content"><button class="race-back" data-action="run-back">‹ 走る</button><div class="visual-menu">'+
 visualChoice('シャトルラン','20m 往復走','shuttle','data-action="athlete-pick" data-id="shuttle"')+
 visualChoice('Yo-Yo test','間欠的回復走 IR1','interval','data-action="athlete-pick" data-id="yoyo"')+
 visualChoice('インターバル','距離・本数・休息を設定','track','data-action="athlete-pick" data-id="interval"','featured')+
 visualChoice('独自メニュー','ウォームアップから組み立て','riverside','data-action="athlete-pick" data-id="custom"')+
 '</div></div></section>';
}
let customDraft={name:'',blocks:[{label:'ウォームアップ',meters:1000,reps:1,rest:60},{label:'メイン',meters:400,reps:5,rest:90},{label:'クールダウン',meters:1000,reps:1,rest:0}]};
try{const c=JSON.parse(localStorage.getItem('vilta.custom.v1')||'null');if(c?.blocks?.length)customDraft=c}catch{}
const saveCustom=()=>{try{localStorage.setItem('vilta.custom.v1',JSON.stringify(customDraft))}catch{}};
// A menu is run as a flat plan of steps: each step is a distance followed by a rest.
function menuPlan(m){
 if(m.blocks)return m.blocks.flatMap(b=>Array.from({length:clamp(+b.reps||1,1,30)},(_,i)=>({meters:clamp(+b.meters||100,50,10000),rest:clamp(+b.rest||0,0,600),label:(b.label||'')+(b.reps>1?' '+(i+1)+'/'+b.reps:'')})));
 return Array.from({length:m.reps},()=>({meters:m.meters,rest:m.rest,label:''}));
}
function customPage(){
 const total=menuPlan(customDraft).reduce((a,x)=>a+x.meters,0);
 return '<section class="game-lobby scene-page sport-page">'+runHero('独自メニュー','','pixel-training.webp')+'<div class="scene-content sport-content"><button class="race-back" data-action="run-back">‹ メニュー</button><article class="sport-sheet menu-sheet"><div class="menu-preview"><b class="num">'+fmt(total/1000)+' km</b><small>'+menuPlan(customDraft).length+'本　'+customDraft.blocks.length+'ブロック</small></div>'+
 '<input id="custom-name" class="custom-name" maxlength="20" placeholder="メニュー名（例：火曜ポイント練）" value="'+esc(customDraft.name||'')+'" aria-label="メニュー名">'+
 customDraft.blocks.map((b,i)=>'<div class="custom-block"><div class="custom-block-head"><input data-block="'+i+'" data-key="label" maxlength="12" value="'+esc(b.label)+'" aria-label="ブロック名"><button class="cm-x" data-action="custom-del" data-index="'+i+'" aria-label="ブロックを削除">×</button></div><div class="custom-fields"><label>距離<select data-block="'+i+'" data-key="meters">'+[100,200,300,400,600,800,1000,1500,2000,3000,5000].map(v=>'<option value="'+v+'" '+(+b.meters===v?'selected':'')+'>'+(v>=1000?v/1000+'km':v+'m')+'</option>').join('')+'</select></label><label>本数<select data-block="'+i+'" data-key="reps">'+Array.from({length:20},(_,k)=>k+1).map(v=>'<option '+(+b.reps===v?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label>休息<select data-block="'+i+'" data-key="rest">'+[0,30,45,60,90,120,180,300].map(v=>'<option value="'+v+'" '+(+b.rest===v?'selected':'')+'>'+(v?v+'秒':'なし')+'</option>').join('')+'</select></label></div></div>').join('')+
 '<button class="custom-add" data-action="custom-add">＋ ブロックを追加</button>'+
 '<div class="lobby-start">'+(OFFLINE_PREVIEW||settings.safety?'':'<label class="lobby-safety"><input id="safety" type="checkbox" '+(safety?'checked':'')+'><span>安全な場所で交通ルールを守り、周囲に注意して走ります。（初回のみ）</span></label>')+voiceChip()+
 '<div class="lobby-actions">'+(!OFFLINE_PREVIEW?'<button class="red" data-action="custom-start" id="start-run" '+(safety?'':'disabled')+'>スタート <span>▶</span></button>':'')+'<button class="'+(OFFLINE_PREVIEW?'red':'outline')+'" data-action="custom-demo">デモ走行 <span>▶</span></button></div></div></article></div></section>';
}
function timeControl(){
 return '<div class="lobby-distance"><div class="lobby-distance-head"><label>目標時間</label></div><div class="distance-dial"><button data-action="time-step" data-step="-5" aria-label="5分減らす">−</button><div class="distance-title"><b class="num time-goal">'+timeGoal+'</b><span class="unit">分</span></div><button data-action="time-step" data-step="5" aria-label="5分増やす">＋</button></div><div class="lobby-dist-tabs">'+[15,30,45,60,90].map(v=>'<button class="pill '+(timeGoal===v?'selected':'')+'" data-action="time-set" data-value="'+v+'">'+v+'分</button>').join('')+'</div></div>';
}
let timeGoal=30;

// ---- Recent runs on the home screen ----
function raceLabel(r){
 const you=r.raceRanking?.find(x=>x.id==='you');
 if(r.tournament)return r.tournament.name+(r.tournament.place?'（'+r.tournament.place+'位）':'');
 if(r.mode==='cpu'&&r.teamMatch)return 'チーム内対戦'+(you&&r.completed?'（'+you.rank+'位）':'');
 if(r.mode==='cpu')return (r.classMatch?'階級戦 '+(divisionInfo(r.classMatch.id)?.name||''):'CPU大会 '+levelName(r.cpuPace)+'クラス')+(you&&r.completed?'（'+you.rank+'位）':'');
 if(r.mode==='friend'||r.room)return 'フレンド戦'+(you?'（'+you.rank+'位）':'');
 if(r.placement)return '判定計測';
 if(r.mode==='menu')return r.menu?.name||'インターバル';
 return {free:'フリーラン',goal:'ランニング',time:'時間指定ラン',manual:'トレッドミル・手入力',pb:'自己ベスト対戦'}[r.mode]||'ランニング';
}
function recentRuns(){
 const list=records.filter(r=>r.source!=='demo').slice(0,2);
 if(!list.length)return '<div class="recent-runs"><div class="recent-empty"><span>前回のラン</span><b>まだ記録がありません</b></div></div>';
 return '<div class="recent-runs">'+list.map((r,i)=>'<button class="recent-run" data-action="open-record" data-id="'+esc(r.id)+'"><span class="recent-when">'+(i?'前々回':'前回')+'<small>'+esc(r.date.slice(5).replace('-','/'))+'</small></span><span class="recent-main"><b>'+esc(raceLabel(r))+'</b><small>'+fmt(r.meters/1000)+' km　'+clock(r.seconds)+'　'+pace(r.seconds,r.meters)+'</small></span><span aria-hidden="true">›</span></button>').join('')+'</div>';
}

// ---- Share a saved run to the feed (with photo and, if chosen, the route) ----
let shareOpen=false,shareRoute=false,sharePhoto=true;
function shareCard(r){
 if(r.source==='demo')return '';
 const has=!!photoURL(r);
 if(!shareOpen)return '<button class="share-open" data-action="share-open"><b>フィードにシェア</b><small>記録'+(has?'と写真':'')+'をフレンドとチームに</small></button>';
 return '<div class="share-sheet"><h3>フィードにシェア</h3><textarea id="share-caption" maxlength="140" rows="2" placeholder="ひとこと（任意）">'+esc((r.memo||'').slice(0,140))+'</textarea>'+(has?'<label class="share-opt"><input type="checkbox" id="share-photo" '+(sharePhoto?'checked':'')+'><span>写真をのせる</span></label>':'')+(r.points?.length>1?'<label class="share-opt"><input type="checkbox" id="share-route" '+(shareRoute?'checked':'')+'><span>ルートの地図をのせる<small>走った場所がフレンドに分かります</small></span></label>':'')+'<label class="share-opt"><input type="checkbox" id="share-hide-time" '+(settings.privacy.friends.pbs?'':'checked')+'><span>タイムとペースを表示しない<small>距離だけをシェアします</small></span></label><div class="share-actions"><button class="btn red" data-action="share-run">投稿する</button><button class="btn outline" data-action="share-open">やめる</button></div></div>';
}
async function photoThumb(r){
 const src=photoURL(r);if(!src||typeof Image==='undefined'||typeof document?.createElement!=='function')return null;
 try{const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas'),sc=Math.min(1,720/Math.max(im.naturalWidth,im.naturalHeight));c.width=Math.round(im.naturalWidth*sc);c.height=Math.round(im.naturalHeight*sc);c.getContext('2d').drawImage(im,0,0,c.width,c.height);let q=.72,u=c.toDataURL('image/jpeg',q);while(u.length>150000&&q>.35){q-=.12;u=c.toDataURL('image/jpeg',q)}return u.length<=150000?u:null}catch{return null}
}
const routeThumb=points=>{const ps=(points||[]).filter(p=>Number.isFinite(p.lat));if(ps.length<2)return null;const step=Math.max(1,Math.ceil(ps.length/80));return ps.filter((_,i)=>i%step===0).concat([ps.at(-1)]).map(p=>[+p.lat.toFixed(5),+p.lon.toFixed(5)])};

function placementBlock(r){
 if(!r.placement||!r.completed||!r.target)return '';
 const id=classForTime(r.target,r.seconds),d=divisionInfo(id);
 if(r.source==='demo'){demoClass={id,date:r.date};try{localStorage.setItem('vilta.demoClass.v1',JSON.stringify(demoClass))}catch{}}
 return '<div class="placement-result" style="--div:'+d.color+'"><small>判定結果</small><b>階級 '+d.level+'</b><span>'+d.label+'</span><p>'+(r.source==='demo'?'デモの判定です。階級戦をデモで試せます。':'保存すると階級が確定します。')+'</p><button class="btn red" data-go="class">階級戦へ</button></div>';
}
const classForTime=(m,sec)=>{let f=DIVISIONS[0];const v=sec*Math.pow(5000/m,1.06);for(const d of DIVISIONS)if(v<d.limit)f=d;return f.id};

let teamMatch=null;
const teamUI=createTeamUI({getRecords:()=>records,me:()=>({name:bibName(),bib:bibNumber(),privacy:settings.privacy.team,fitness:fitHistory}),notify:(...x)=>notify(...x),startTeamRace:(list,label)=>{teamMatch={list,label};classMatch=false;mode='cpu';cupRun=null;if(!validDistance(distance))distance=3;go('race-setup')},redraw:()=>render()});
function teamField(target,pb,demo){const f=teamRaceField(teamMatch.list,target);if(settings.showPB){const g=buildRaceField(target,360,pb,{demo,onlyPB:true});f.push(...g)}return f}

// ---- Online tournaments ----
let cupState=cups.loadState(),cupTab='official',cupView=null,cupForm=null,cupCode='',tournamentRun=null;
const allCups=()=>[...cups.officialEvents(),...cupState.hosted,...cupState.joined];
const findCup=id=>allCups().find(e=>e.id===id);
const cupBasePace=m=>{const id=classId();if(id){const [f,sl]=classBounds(id);return paceFor5k((f+sl)/2,m)}return cpuPace};
function cupsPage(){
 const e=cupView&&findCup(cupView);
 return '<section class="run-hub scene-page cups-page">'+runHero('オンライン大会','','home-arena.webp')+'<div class="scene-content">'+(e?cups.detailMarkup(e,{state:cupState,basePace:cupBasePace(e.meters)}):'<button class="race-back" data-go="run">‹ 走る</button>'+cups.listMarkup({state:cupState,tab:cupTab,form:cupForm}))+'</div></section>';
}
function cupField(e,target,pb,demo){const f=cups.heatField(e,cupBasePace(target),['#7bd5e6','#72b4f3','#f4ce6d','#a8dc8b','#c2a2fa','#ff9fb6','#ffb36b','#8fe3c8']);if(settings.showPB)f.push(...buildRaceField(target,360,pb,{demo,onlyPB:true}));return f}
function cupClick(d){
 const a=d.cup,id=d.id;
 if(a==='tab'){cupTab=id;cupView=null}
 else if(a==='open')cupView=id;
 else if(a==='back')cupView=null;
 else if(a==='host-open')cupForm=cupForm?null:{name:'',meters:5000,date:dateKey(new Date(Date.now()+864e5)),time:'20:00',max:30,open:false};
 else if(a==='f-dist'&&cupForm)cupForm.meters=+id;
 else if(a==='host'){const e=cups.hostEvent(cupForm||{},bibName());if(!e||!(cupForm?.name||'').trim()){notify('大会名を入力してください。');return}cupState.hosted.push(e);cupState.entries[e.id]=true;cups.saveState(cupState);cupForm=null;cupView=e.id;notify('大会を開催しました。招待コード '+e.code)}
 else if(a==='join'){const e=cups.joinByCode(cupCode);if(!e){notify('招待コードを入力してください。');return}if(!cupState.joined.some(x=>x.id===e.id))cupState.joined.push(e);cups.saveState(cupState);cupCode='';cupView=e.id;notify('「'+e.name+'」を開きました。')}
 else if(a==='entry'){cupState.entries[id]=!cupState.entries[id];if(!cupState.entries[id])delete cupState.entries[id];cups.saveState(cupState);notify(cupState.entries[id]?'エントリーしました。スタート時刻になったら走れます。':'エントリーを取り消しました。')}
 else if(a==='race'||a==='demo'){const e=findCup(id);if(!e)return;tournamentRun=e;teamMatch=null;classMatch=false;mode='cpu';cupRun=null;distance=e.meters/1000;go('race-setup');return}
 else if(a==='invite'){const e=findCup(id);if(!e)return;const text='VILTAの大会「'+e.name+'」に参加しよう。招待コード '+e.code;if(navigator.share)navigator.share({text}).catch(()=>{});else{try{navigator.clipboard.writeText(text);notify('招待コードをコピーしました。')}catch{notify(text)}}return}
 render();
}

// What friends can see. Hidden items are removed before anything leaves this device.
function publicStats(){
 const st=buildStats(records,fitHistory,{cpuLevel:bestCpuLevel()}),v=settings.privacy.friends;
 st.hidden={titles:!v.titles,pbs:!v.pbs,runs:!v.runs,distance:!v.distance};st.titles=v.titles?titles.slice(0,12).map(t=>t.name):[];
 if(!v.pbs){st.pbs={};st.shuttle=0;st.yoyo=0}if(!v.runs){st.weekRuns=0;st.totalRuns=0}if(!v.distance){st.weekMeters=0;st.totalMeters=0}
 return st;
}
function privacyPanel(){
 return '<div class="privacy-grid" role="group" aria-label="公開する情報"><div class="pg-head"><span></span><b>フレンド</b><b>チーム</b></div>'+PRIVACY_ITEMS.map(([k,l])=>'<div class="pg-row"><span>'+l+'</span>'+['friends','team'].map(w=>'<button class="pg-toggle'+(settings.privacy[w][k]?' is-on':'')+'" data-action="privacy" data-who="'+w+'" data-key="'+k+'" aria-pressed="'+settings.privacy[w][k]+'" aria-label="'+l+'を'+(w==='friends'?'フレンド':'チーム')+'に公開">'+(settings.privacy[w][k]?'公開':'非公開')+'</button>').join('')+'</div>').join('')+'</div><p class="sheet-note">非公開にした項目は相手の画面に出ず、ランキングにも入りません。「自己ベスト・タイム」を非公開にすると、自動投稿でもタイムは出ません。</p>';
}

// ---- In-app number pad ----
// iPhone keeps an undo history for anything typed with the keyboard, and shaking the
// phone while running then pops up "取り消す / やり直す". Numbers set here never enter
// that history, so the distance and other values before a run are entered with this pad.
let keypadFor=null,keypadValue='';
function openKeypad(el){
 try{document.activeElement?.blur?.()}catch{}
 keypadFor=el;keypadValue=String(el.value||'');
 let layer=document.getElementById('keypad');if(!layer){layer=document.createElement('div');layer.id='keypad';layer.className='keypad-layer';document.body.appendChild(layer)}
 const unit=el.dataset.keypad==='m'?'m':'km';
 layer.innerHTML='<div class="keypad" role="dialog" aria-modal="true" aria-label="'+esc(el.dataset.label||'数値')+'"><div class="keypad-head"><span>'+esc(el.dataset.label||'数値')+'</span><b id="keypad-value">'+esc(keypadValue||'0')+'<small> '+unit+'</small></b></div><div class="keypad-keys">'+['1','2','3','4','5','6','7','8','9',unit==='km'?'.':'','0','⌫'].map(k=>k?'<button type="button" data-key="'+k+'" aria-label="'+(k==='⌫'?'1文字消す':k)+'">'+k+'</button>':'<span></span>').join('')+'</div><div class="keypad-actions"><button type="button" data-key="cancel" class="btn outline">キャンセル</button><button type="button" data-key="ok" class="btn red">決定</button></div></div>';
 layer.hidden=false;
}
function keypadKey(k){
 const layer=document.getElementById('keypad'),el=keypadFor;if(!layer||!el)return;
 if(k==='cancel'){layer.hidden=true;keypadFor=null;return}
 if(k==='ok'){const max=+el.dataset.max||1e9,v=Math.min(max,+keypadValue||0);if(keypadValue!==''){el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}layer.hidden=true;keypadFor=null;return}
 if(k==='⌫')keypadValue=keypadValue.slice(0,-1);
 else if(k==='.'){if(!keypadValue.includes('.'))keypadValue=(keypadValue||'0')+'.'}
 else if(keypadValue.replace('.','').length<6)keypadValue=(keypadValue==='0'?'':keypadValue)+k;
 const out=document.getElementById('keypad-value');if(out)out.firstChild.textContent=keypadValue||'0';
}
document.addEventListener('click',e=>{const k=e.target.closest?.('[data-key]');if(k&&k.closest('#keypad')){e.preventDefault();keypadKey(k.dataset.key);return}const inp=e.target.closest?.('input[data-keypad]');if(inp){e.preventDefault();openKeypad(inp)}},true);
const isIOS=()=>/iP(hone|ad|od)/.test(globalThis.navigator?.userAgent||'')||(globalThis.navigator?.platform==='MacIntel'&&globalThis.navigator?.maxTouchPoints>1);

// Keep the screen on while running: when an iPhone locks, the browser stops getting GPS.
let wakeLock=null;
async function keepAwake(on){
 try{if(on){if(!wakeLock&&navigator.wakeLock?.request){wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener?.('release',()=>{wakeLock=null})}}else if(wakeLock){await wakeLock.release();wakeLock=null}}catch{wakeLock=null}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&run&&page==='live')keepAwake(true)});

let feedTab='feed';
function feedPage(){
 const n=social.count();
 return '<section class="feed-page scene-page">'+runHero('フィード','','pixel-race.webp')+'<div class="scene-content"><div class="feed-tabs" role="tablist">'+[['feed','フィード'],['friends','フレンド']].map(([id,l])=>'<button role="tab" data-action="feed-tab" data-tab="'+id+'" aria-selected="'+(feedTab===id)+'">'+l+(id==='friends'&&n?' <i class="my-badge">'+n+'</i>':'')+'</button>').join('')+'</div><div id="social-root" class="friend-root social-root social-embed" data-section="'+feedTab+'"></div></div></section>';
}
function profileBand(){
 const me=social.profile(),div=myDivision(),allKm=records.filter(r=>r.source!=='demo').reduce((a,r)=>a+r.meters,0)/1000;
 return '<section class="home-profile-band" data-name="'+esc(me?.name||'')+'"><button class="home-profile" data-action="my-tab" data-tab="records"><span class="hp-bib"><small>No.</small><b>'+esc(bibNumber())+'</b></span><span class="hp-text"><b>'+esc(bibName())+(div?' <i class="bib-div" style="--div:'+div.color+'">'+div.name+'</i>':'')+'</b><small>'+(settings.title?'称号　'+esc(settings.title):me?'ゼッケンと称号はマイページで変更':'ニックネームを登録するとフレンドとつながれます')+'</small></span><span class="hp-total"><b class="num">'+fmt(allKm)+'</b><small>km 累計</small></span></button></section>';
}
function home(){
 const week=dailyTotals(records),total=week.reduce((a,b)=>a+b.m,0),actual=records.filter(r=>r.source!=='demo'),today=actual.filter(r=>r.date===dateKey()),weekRuns=actual.filter(r=>r.date>=week[0].date&&r.date<=week.at(-1).date).length,latest=actual[0];
 const weekMax=Math.max(1000,...week.map(x=>x.m)),me=social.profile(),div=myDivision(),allKm=actual.reduce((a,r)=>a+r.meters,0)/1000;
 return '<section class="home-arena dashboard-arena"><div class="arena-art" role="img" aria-label="様々な世代のランナーがゴールを目指すスタジアム"></div><div class="arena-vignette"></div><div class="arena-deck dashboard-deck"><div class="dashboard-date">'+new Date().toLocaleDateString('ja-JP',{month:'long',day:'numeric',weekday:'short'})+'</div><h1>今週の自分</h1><div class="dashboard-today"><strong>'+fmt(total/1000)+'</strong><span>km</span><small>'+weekRuns+' 回</small></div><div class="dashboard-week"><div><span>今日</span><b>'+fmt(today.reduce((a,r)=>a+r.meters,0)/1000)+' <small>km</small></b><small>'+today.length+' 回</small></div><div class="dashboard-mini-chart" aria-label="直近7日間">'+week.map(x=>'<div class="'+(x.date===dateKey()?'is-today':'')+'"><i style="height:'+Math.max(2,x.m/weekMax*34)+'px"></i><small>'+(+x.date.slice(-2))+'</small></div>').join('')+'</div></div>'+recentRuns()+'</div></section>'+
  profileBand();
}
function modeTabs(isRace){
 if(isRace)return '';
 return '<div class="run-mode-rail" role="radiogroup" aria-label="ランニングモード">'+[['free','フリー'],['goal','距離'],['time','時間']].map(([id,title])=>'<label class="run-mode-choice '+(mode===id?'is-selected':'')+'"><input type="radio" name="mode" value="'+id+'" '+(mode===id?'checked':'')+'><strong>'+title+'</strong></label>').join('')+'</div>';
}
function courseStage(){
 const c=COURSES[course]||COURSES.stadium;
 return '<div class="scene-hero race-cover course-'+course+'"><div class="scene-art" role="img" aria-label="'+esc(c.label)+'の仮想レース"></div><div class="scene-gradient"></div><div class="scene-title"><h1>レース</h1><p>'+esc(c.label)+'</p><small>'+esc(c.description)+'</small></div><div class="scene-stepper"><button data-action="course-prev" aria-label="前のコース">‹</button><button data-action="course-next" aria-label="次のコース">›</button></div></div><div class="lobby-course-tabs scene-course-tabs" aria-label="仮想コースを選択">'+Object.entries(COURSES).map(([k,v])=>'<button data-action="choose-course" data-course="'+k+'" aria-label="'+esc(v.label)+'" aria-pressed="'+(k===course)+'" class="'+(k===course?'selected':'')+'">'+COURSE_SHORT[k]+'</button>').join('')+'</div>';
}
function distanceControl(){
 return '<div class="lobby-distance"><div class="lobby-distance-head"><label for="dist">目標距離</label></div><div class="distance-dial"><button data-action="dist-minus" aria-label="距離を0.5km減らす">−</button><div class="distance-title"><input class="distance-input" id="dist" aria-label="距離 km" type="text" readonly data-keypad="km" data-max="42.195" data-label="目標距離（km）" value="'+esc(distance)+'"><span class="unit">km</span></div><button data-action="dist-plus" aria-label="距離を0.5km増やす">＋</button></div><input aria-label="距離スライダー" id="range" class="range" type="range" min=".1" max="42.195" step="any" value="'+clamp(+distance||.1,.1,42.195)+'"><div class="range-label"><span>0.1 km</span><span>42.195 km</span></div><div class="lobby-dist-tabs">'+[[1,'1 km'],[5,'5 km'],[10,'10 km'],[21.0975,'ハーフ'],[42.195,'フル']].map(([d,l])=>'<button class="pill '+(+distance===d?'selected':'')+'" data-action="distance" data-value="'+d+'">'+l+'</button>').join('')+'</div><p id="dist-error" class="notice">'+(validDistance(distance)?'':'0.1〜42.195 kmを入力してください。')+'</p></div>';
}
function fieldPreview(pb){
 if(!validDistance(distance))return '';
 const t=+distance*1000,field=tournamentRun&&mode==='cpu'?cupField(tournamentRun,t,pb,true):teamMatch&&mode==='cpu'?teamField(t,pb,true):classMatch&&mode==='cpu'&&classId()?classField(classId(),t,pb,true):buildRaceField(t,cpuPace,pb,{demo:true,onlyPB:mode==='pb',noPB:mode==='cpu'&&!settings.showPB});
 return '<div class="field-roster"><div class="field-roster-head"><span>スタートリスト</span><span>'+field.filter(r=>!r.ghost).length+'人＋あなた</span></div>'+field.map(r=>'<div class="field-roster-row'+(r.ghost?' is-ghost':'')+'"><span><span class="bib-mini" style="--c:'+r.color+'">'+esc(r.bib||'')+'</span>'+esc(r.name)+'</span><b>'+(r.id==='pb'?clock(r.finishTime):r.ghost?'目標':'')+'</b></div>').join('')+'<div class="field-roster-row is-you"><span><span class="bib-mini">'+esc(bibNumber())+'</span>'+esc(bibName())+'（あなた）</span><b></b></div></div>'+(field.some(r=>r.ghost)?'<p class="lobby-field-note">自己ベストは順位に入らない目標ランナーです。</p>':'');
}
function opponentControl(pb){
 if(mode==='cpu'&&(classMatch||teamMatch||tournamentRun))return '<div class="lobby-opponent">'+pbToggle()+'<div id="field-preview">'+fieldPreview(pb)+'</div></div>';
 if(mode==='cpu'){
 const i=CPU_LEVELS.findIndex(([p])=>p===cpuPace);
 return '<div class="lobby-opponent"><div class="lobby-opponent-title"><label for="cpupace">大会のレベル</label></div><div class="pace-selector"><button data-action="cpu-slower" aria-label="CPUのペースを遅くする" '+(i===0?'disabled':'')+'>‹</button><select id="cpupace" aria-label="対戦相手のペース">'+CPU_LEVELS.map(([v,l])=>'<option value="'+v+'" '+(cpuPace===v?'selected':'')+'>'+l+'</option>').join('')+'</select><button data-action="cpu-faster" aria-label="CPUのペースを速くする" '+(i===CPU_LEVELS.length-1?'disabled':'')+'>›</button></div>'+pbToggle()+'<div id="field-preview">'+fieldPreview(pb)+'</div></div>';
 }
 if(mode==='pb')return '<div id="pb-info" class="lobby-pb">'+(pb?'自己ベスト：'+clock(pb.seconds)+'　'+pace(pb.seconds,pb.meters):'この距離のGPS完走記録がまだありません。デモではサンプルPBに挑戦できます。')+'</div>';
 return '';
}
function runConfiguration(isRace){
 const need=!['free','time'].includes(mode),isPB=mode==='pb',pb=validDistance(distance)?bestFor(records,+distance*1000):null,okay=!need||validDistance(distance);
 const hero=isRace?courseStage():'<div class="scene-hero training-cover"><div class="scene-art" role="img" aria-label="川沿いを走るランナー"></div><div class="scene-gradient"></div><div class="scene-title"><h1>'+(placementRun?'判定計測':cupRun?'大会':'自由ランニング')+'</h1><p>'+(cupRun?esc(cupRun.name):'')+'</p></div></div>';
 const actions='<div class="lobby-actions">'+(!OFFLINE_PREVIEW?'<button class="btn red" id="start-run" data-action="start" '+((!safety||!okay||(isPB&&!pb))?'disabled':'')+'>スタート <span class="chevron"></span></button>':'')+'<button id="start-demo" class="btn '+(OFFLINE_PREVIEW?'red':'outline')+'" data-action="demo" '+(!okay?'disabled':'')+'>'+(OFFLINE_PREVIEW?'デモ走行を開始':'デモ走行')+' <span class="chevron"></span></button></div>';
 return '<section class="game-lobby scene-page sport-page '+(isRace?'race-setup-page':'run-setup-page')+'">'+hero+'<div class="scene-content sport-content">'+(isRace?'<button class="race-back" data-go="'+(tournamentRun?'cups':teamMatch?'team':classMatch?'class':'race')+'">‹ '+(tournamentRun?'オンライン大会':teamMatch?'チーム':classMatch?'階級戦':'走る')+'</button><h2 class="race-setup-title">'+esc(tournamentRun&&mode==='cpu'?tournamentRun.name:teamMatch&&mode==='cpu'?'チーム内対戦':classMatch&&mode==='cpu'?'階級戦　'+(myDivision()?.name||''):mode==='pb'?'自己ベスト対戦':'CPU大会')+'</h2>'+(classMatch&&mode==='cpu'&&myDivision()?'<p class="division-note">'+esc(myDivision().label)+'のランナー7人と走ります。順位に応じて今シーズンのポイントが入ります。</p>':''):(placementRun?'<button class="race-back" data-go="class">‹ 階級戦</button><p class="cup-run-banner">判定計測　1・3・5kmのどれかを全力で走ると、タイムから階級が決まります</p>':'<button class="race-back" data-action="run-back">‹ 戻る</button>')+(cupRun?'<p class="cup-run-banner">大会「'+esc(cupRun.name)+'」の記録として自動で提出されます</p>':''))+'<article class="lobby-board sport-sheet">'+(isRace?'':modeTabs(false))+'<div class="lobby-config">'+(tournamentRun&&isRace?'<div class="cup-fixed"><small>距離</small><b>'+cups.distLabel(tournamentRun.meters)+'</b><small>'+(cups.status(tournamentRun)==='open'?'スタート受付中':'GPSで走れるのはスタート時刻から'+cups.WINDOW_MIN+'分間です。いまはデモで体験できます。')+'</small></div>':need?distanceControl():mode==='time'?timeControl():'')+(isRace?opponentControl(pb):viewControl()+pacerControl(pb))+voiceChip()+'</div><div class="lobby-start">'+(!OFFLINE_PREVIEW&&!settings.safety?'<label class="lobby-safety"><input id="safety" type="checkbox" '+(safety?'checked':'')+'><span>交通ルールを守り、安全な場所で走ります。</span></label>':'')+actions+'<p class="lobby-note">'+(OFFLINE_PREVIEW?'デモは記録対象外です。':'画面を見ずに安全に走行してください。')+'</p>'+(!OFFLINE_PREVIEW?'<details class="run-note"><summary>計測時の注意</summary><p>画面ロック中はGPS計測が中断することがあります。信号・混雑・体調に応じて停止してください。</p></details>':'')+'</div></article>'+'</div></section>';
}
function race(){return '<section class="race-hub scene-page illustrated-hub">'+runHero('レース','','pixel-race.webp')+'<div class="scene-content"><div class="visual-menu">'+
 visualChoice('フレンド戦','招待・ルーム対戦','friends','data-go="friends"','featured')+
 visualChoice('CPU大会','ペース別の選手と勝負','stadium','data-action="cpu"')+
 visualChoice('Division戦','昇格に挑戦','hakone','data-action="division-match"')+
 visualChoice('自己ベスト対戦','過去の自分と勝負','coast','data-action="pb"')+
 visualChoice('オンライン大会','エントリー・記録','race','data-action="race-cups"')+
 '</div></div></section>'}
function setup(){return runConfiguration(false)}
function validateSetup(){
 const need=!['free','time'].includes(mode),pb=bestFor(records,+distance*1000),okay=!need||validDistance(distance),can=okay&&(mode!=='pb'||pb);
 if($('#start-run'))$('#start-run').disabled=!can||!safety;$('#start-demo').disabled=!okay;
 if($('#dist-error'))$('#dist-error').textContent=okay?'':'0.1〜42.195 kmを入力してください。';
 if($('#pb-info'))$('#pb-info').textContent=pb?'自己ベスト：'+clock(pb.seconds)+'　'+pace(pb.seconds,pb.meters):'この距離のGPS完走記録がまだありません。デモではサンプルPBに挑戦できます。';
 if($('#field-preview'))$('#field-preview').innerHTML=fieldPreview(pb);
 if($('#estimated-cpu'))$('#estimated-cpu').textContent=validDistance(distance)?clock(+distance*cpuPace):'—';
 if($('#cpupace'))$('#cpupace').value=String(cpuPace);
 const i=CPU_LEVELS.findIndex(([p])=>p===cpuPace);
 const slower=$('[data-action="cpu-slower"]'),faster=$('[data-action="cpu-faster"]');if(slower)slower.disabled=i===0;if(faster)faster.disabled=i===CPU_LEVELS.length-1;
 document.querySelectorAll('[data-action=distance]').forEach(b=>b.classList.toggle('selected',+b.dataset.value===+distance))
}
let fitKind='shuttle',fitSession=null,fitResult=null,fitAudio=null,fitTimer=null;
let fitHistory=[];try{fitHistory=JSON.parse(localStorage.getItem('vilta.fitness.v1')||'[]');if(!Array.isArray(fitHistory))fitHistory=[]}catch{}
const fitName=kind=>kind==='yoyo'?'Yo-Yo IR1':'20mシャトルラン';
function fitnessPage(){
 const y=fitKind==='yoyo',name=fitName(fitKind);
 const body=fitSession?'<div class="test-console"><div class="test-timer-caption" id="fit-phase">準備</div><strong id="fit-time">5.0</strong><small>次の合図まで / 秒</small><div class="test-metrics"><div><b id="fit-stage">—</b><span>レベル</span></div><div><b id="fit-count">0</b><span>予定'+(y?'距離 m':'本数')+'</span></div><div><b id="fit-speed">—</b><span>km/h</span></div></div></div><button class="sport-cta stop" data-action="fitness-stop">終了する</button><p class="sheet-note">走行中の画面操作は不要です。停止してから終了してください。</p>':fitResult?'<div class="test-result"><span>'+(fitResult.demo?'デモ結果・保存対象外':'自己申告の練習結果')+'</span><strong>'+ (y?fitResult.meters:fitResult.meters/20)+' <small>'+(y?'m':'本')+'</small></strong><label>実際に完了した'+(y?'距離（40m単位）':'本数')+'<input id="fit-score" type="number" min="0" max="'+(y?fitResult.meters:fitResult.meters/20)+'" step="'+(y?40:1)+'" value="'+(y?fitResult.meters:fitResult.meters/20)+'" '+(fitResult.demo?'disabled':'')+'></label></div>'+(!fitResult.demo?'<button class="sport-cta" data-action="fitness-save">練習記録に保存</button>':'')+'<button class="sport-secondary" data-action="fitness-reset">もう一度試す</button>':'<div class="test-course"><div class="course-line"><i></i><span>20 m</span><i></i></div>'+(y?'<div class="recovery-zone">5m 回復ゾーン　10秒</div>':'')+'</div><div class="test-format"><div><b>20 m</b><small>折り返し</small></div><div><b>'+(y?'10秒':'連続')+'</b><small>'+(y?'回復':'往復')+'</small></div><div><b>音声</b><small>電子音で合図</small></div></div><p class="sheet-note">安全な20mコースで電子音に合わせて走行。公式記録ではなく自己申告です。</p><label class="test-check"><input id="fit-safety" type="checkbox">周囲と体調を確認し、安全に練習します。</label><button class="sport-cta" data-action="fitness-start" disabled id="fit-start">音声練習を開始</button><button class="sport-secondary" data-action="fitness-demo">音を試す（5倍速デモ）</button>';
 return '<section class="scene-page sport-page"><div class="scene-hero training-cover fitness-cover"><div class="scene-art"></div><div class="scene-gradient"></div><div class="scene-title"><h1>'+name+'</h1><p>'+(y?'間欠的持久力トレーニング':'往復持久走トレーニング')+'</p></div></div><div class="scene-content sport-content"><button class="race-back" data-action="run-home">‹ 練習メニュー</button><article class="sport-sheet fitness-sheet"><div class="fit-mode-caption">'+(fitSession?.demo?'5倍速デモ':'練習モード')+'</div>'+body+'</article></div></section>';
}
function fitBeep(phase='turn'){
 try{const c=fitAudio,o=c.createOscillator(),g=c.createGain(),t=c.currentTime;o.frequency.value=phase==='recover'?440:phase==='start'?1040:800;g.gain.setValueAtTime(.17,t);g.gain.exponentialRampToValueAtTime(.001,t+.15);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+.16)}catch{}
}
async function startFitness(demo){
 if(fitSession||(!demo&&!$('#fit-safety')?.checked))return;
 try{mixWithMusic();const A=window.AudioContext||window.webkitAudioContext;if(!A)throw Error();fitAudio=fitAudio||new A();await fitAudio.resume();if(fitAudio.state!=='running')throw Error()}catch{return notify('音声が再生できません。ブラウザの音声設定を確認してください。')}
 if(page!=='fitness'||fitSession)return;const schedule=trainingSchedule(fitKind);fitResult=null;fitSession={demo,schedule,start:performance.now(),lastN:0,lastCountdown:-1,started:false,rate:demo?5:1};render();updateFitness();fitTimer=setInterval(updateFitness,40);
}
function updateFitness(){
 const f=fitSession;if(!f)return;const elapsed=(performance.now()-f.start)/1000-5;
 if(elapsed<0){const c=Math.ceil(-elapsed);if(c!==f.lastCountdown){f.lastCountdown=c;fitBeep()}$('#fit-time').textContent=(-elapsed).toFixed(1);return}
 if(!f.started){f.started=true;fitBeep('start')}
 const p=fitnessProgress(f.schedule,elapsed*f.rate);if(p.n>f.lastN+1&&!f.demo){stopFitness();fitResult=null;render();return notify('音声のタイミングが乱れたため練習を中断しました。')}if(p.n>f.lastN){fitBeep(f.schedule[p.n-1].phase);f.lastN=p.n}
 $('#fit-phase').textContent=p.recover?'回復 / 10秒':'次のラインへ';$('#fit-time').textContent=p.remaining.toFixed(1);$('#fit-stage').textContent=p.stage;$('#fit-count').textContent=fitKind==='yoyo'?p.meters:p.meters/20;$('#fit-speed').textContent=p.speed.toFixed(1);
 if(p.done)stopFitness();
}
function stopFitness(){if(!fitSession)return;const f=fitSession;clearInterval(fitTimer);fitTimer=null;const p=fitnessProgress(f.schedule,Math.max(0,(performance.now()-f.start)/1000-5)*f.rate);fitResult={kind:fitKind,meters:p.meters,demo:f.demo,date:dateKey()};fitSession=null;render()}
function saveFitness(){
 if(!fitResult||fitResult.demo)return;const y=fitKind==='yoyo',raw=$('#fit-score').value,n=Number(raw),meters=y?n:n*20;
 if(raw===''||!Number.isInteger(n)||n<0||meters>fitResult.meters||(y&&n%40))return notify('完了した本数・距離を確認してください。');
 const next=[{...fitResult,meters,created:Date.now()},...fitHistory];try{localStorage.setItem('vilta.fitness.v1',JSON.stringify(next));fitHistory=next;fitResult=null;go('records');notify('練習記録を保存しました。');shareFitness(next[0])}catch{notify('練習記録を保存できませんでした。')}
}
let teamPlan=null;try{teamPlan=JSON.parse(localStorage.getItem('vilta.team.plan')||'null')}catch{}
let teamEdit=false;
function team(){
 const monitor=teamDemo?'<section class="scene-section"><div class="scene-section-head"><h2>選手モニター（デモ）</h2></div><p class="scene-note">実際の選手・位置・計測値ではありません。送信もされません。</p><table class="table scene-monitor"><thead><tr><th>選手</th><th>課題</th><th>進捗</th><th>ペース</th></tr></thead><tbody>'+[['選手 A','5 km','3.6 km','5:12'],['選手 B','5 km','2.8 km','5:48'],['選手 C','5 km','完了','4:59']].map(([n,t,d,p])=>'<tr><td><b>'+n+'</b></td><td>'+t+'</td><td class="status">'+d+'</td><td>'+p+'</td></tr>').join('')+'</tbody></table><div class="field"><label for="demo-athlete">個別メッセージの操作例</label><select id="demo-athlete"><option>選手 A</option><option>選手 B</option><option>選手 C</option></select><input id="demo-message" placeholder="例：安全に自分のペースで" maxlength="100"></div>'+btn('送信画面を試す（デモ）','coach-demo','small')+'</section>':'';
 const plan=teamPlan,done=plan?.done;
 return '<section class="scene-page team-page sport-page"><div class="scene-hero team-cover"><div class="scene-art" role="img" aria-label="競技場で集うチーム"></div><div class="scene-gradient"></div><div class="scene-title"><h1>チーム</h1></div></div><div class="scene-content sport-content"><article class="sport-sheet team-sheet">'+visualChoice('練習課題',teamEdit?'閉じる':plan?'課題を編集':'課題を設定','interval','data-action="team-edit"')+''+(teamEdit?'<form id="team-plan-form" class="team-form"><label>チーム名<input id="plan-name" maxlength="50" value="'+esc(plan?.name||'')+'" placeholder="例：サッカー部" required></label><label>練習課題<input id="plan-task" maxlength="100" value="'+esc(plan?.task||'')+'" placeholder="例：5 km ペース走" required></label><label>実施日<input id="plan-date" type="date" value="'+esc(plan?.date||dateKey())+'" required></label><button class="sport-cta" type="submit">保存</button></form>':plan?'<div class="team-task"><div><small>'+esc(plan.name)+' / '+esc(plan.date)+'</small><h3>'+esc(plan.task)+'</h3></div><button class="task-complete '+(done?'done':'')+'" data-action="team-toggle">'+(done?'完了':'未完了')+'</button></div>':'<div class="team-task empty-task"><div><small>'+new Date().toLocaleDateString('ja-JP',{month:'long',day:'numeric',weekday:'short'})+'</small><h3>課題なし</h3></div></div>')+'<small class="local-state">端末内に保存</small></article><article class="sport-sheet coach-sheet">'+visualChoice('選手モニター','デモ','shuttle','data-action="team-demo"')+monitor+'</article>'+visualChoice('練習メニュー','ランニング・往復走','track','data-action="run-home"')+'<section class="team-groups"><h2 class="hub-h2">マイチーム</h2><div id="social-root" class="friend-root social-root social-embed" data-section="teams"></div></section></div></section>';
}
let myTab='records';
const myDivision=()=>divisionInfo(classId());
function myTabs(){return '<div class="my-tabs my-visual-tabs" role="tablist">'+[['records','記録','memory'],['titles','称号','stadium'],['rank','ランキング','friends'],['history','戦績','race']].map(([id,l,art])=>'<button class="art-'+art+'" data-action="my-tab" data-tab="'+id+'" aria-selected="'+(myTab===id)+'" role="tab"><span class="my-tab-art" aria-hidden="true"></span><span class="my-tab-label">'+l+(id==='friends'&&social.count()?' <i class="my-badge">'+social.count()+'</i>':'')+'</span></button>').join('')+'</div>'}
function history(){
 const list=records.filter(r=>r.source!=='demo'),total=list.reduce((s,r)=>s+r.meters,0),y=month.getFullYear(),m=month.getMonth(),first=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate(),daily=list.filter(r=>r.date===chosen);
 const cal=Array.from({length:first},()=>'<span></span>').join('')+Array.from({length:days},(_,i)=>{const k=dateKey(new Date(y,m,i+1)),r=list.find(r=>r.date===k&&r.photo),has=list.some(r=>r.date===k)||fitHistory.some(r=>r.date===k);return '<button class="cal-day '+(has?'has ':'')+(chosen===k?'chosen ':'')+(k===dateKey()?'today':'')+'" data-action="cal-day" data-date="'+k+'" aria-label="'+k+(has?' 記録あり':'')+'">'+(r&&photoURL(r)?'<img src="'+photoURL(r)+'" alt="">':'')+'<span>'+(i+1)+'</span></button>'}).join('');
 const targets=[...new Set(list.filter(r=>r.source==='gps'&&r.completed&&r.target>0).map(r=>r.target))].sort((a,b)=>a-b);
 const pbs=targets.map(t=>{const b=bestFor(records,t);return '<button class="pb-entry" '+(b?'data-action="detail" data-id="'+esc(b.id)+'"':'disabled')+'><span>'+ (t===21097.5?'ハーフ':t===42195?'フル':t/1000+' km')+'</span><strong>'+(b?clock(b.seconds):'—')+'</strong></button>'}).join('');
 const tests=fitHistory.filter(r=>r.date===chosen).map(r=>'<div class="fitness-log"><span>'+fitName(r.kind)+'</span><b>'+(r.kind==='yoyo'?r.meters+' m':r.meters/20+' 本')+'</b><small>自己申告</small></div>').join('');
 return '<section class="scene-page history-page sport-page"><div class="my-top">'+bib({name:bibName(),label:'ゼッケン',number:bibNumber(),note:settings.title?'称号　'+esc(settings.title):'',division:myDivision()})+bibEditor()+'<div class="my-stats"><div><span>累計距離</span><b class="num">'+fmt(total/1000)+'<small>km</small></b></div><div><span>ラン</span><b class="num">'+list.length+'<small>回</small></b></div><div><span>走行時間</span><b class="num">'+clock(list.reduce((s,r)=>s+r.seconds,0))+'</b></div></div></div>'+myTabs()+(myTab==='titles'?titlesContent():myTab!=='records'?'<div class="scene-content history-content sport-content"><div id="social-root" class="friend-root social-root social-embed" data-section="'+myTab+'"></div><button class="cm-row-link my-settings" data-go="settings"><span>設定</span><span>›</span></button></div></section>':'<div class="scene-content history-content sport-content"><article class="sport-sheet journal-sheet"><div class="sheet-header"><h2>ランニングメモリー</h2><button class="text-action" data-action="new-memory">＋ 記録を追加</button></div><div class="calendar"><div class="cal-header"><button data-action="month-prev" aria-label="前の月">‹</button><h3>'+y+'年 '+(m+1)+'月</h3><button data-action="month-next" aria-label="次の月">›</button></div><div class="cal-grid">'+['日','月','火','水','木','金','土'].map(d=>'<small>'+d+'</small>').join('')+cal+'</div></div><div class="day-strip"><b>'+esc(chosen)+'</b><span>'+(daily.length+fitHistory.filter(r=>r.date===chosen).length)+' 件</span></div>'+(daily.length||tests?runList(daily,'')+tests:'<div class="journal-empty"><div><b>記録なし</b></div><button data-action="new-memory" aria-label="記録を追加">›</button></div>')+'</article><article class="sport-sheet performance-sheet"><div class="sheet-header"><h2>直近7日間</h2></div><div class="week-mileage"><strong>'+fmt(dailyTotals(records).reduce((sum,x)=>sum+x.m,0)/1000)+'</strong><span>km</span></div>'+chart(dailyTotals(records))+'<div class="pb-table"><h3>自己ベスト</h3>'+(pbs||'<p class="sheet-note">まだ記録がありません。</p>')+'<p class="sheet-note pb-explanation">'+(pbs?'GPSによる距離指定の完走記録のみ':'')+'</p></div></article>'+(list.length?'<article class="sport-sheet archive-sheet"><div class="sheet-header"><h2>すべてのラン</h2></div>'+runList(list.slice(0,30))+'</article>':'')+'</div></section>');
}
function manual(){const old=records.find(r=>r.id===editId),dt=old?.date||chosen||dateKey();return intro(old?'記録を編集':'マシン・手入力記録','ランニングマシンの画面やランの思い出を保存。')+'<div class="warning">手入力の記録は未検証です。対戦順位・自己ベストゴースト・公式大会の参加資格には反映しません。</div><form id="manual-form"><div class="field"><label for="rec-date">日付</label><input id="rec-date" type="date" value="'+dt+'" max="'+dateKey()+'" required></div><div class="field"><label for="rec-dist">距離（km）</label><input id="rec-dist" type="number" min=".01" max="500" step="any" placeholder="5.00" value="'+(old?old.meters/1000:'')+'" required></div><div class="field"><label for="rec-time">走行時間（分:秒 または 時:分:秒）</label><input id="rec-time" placeholder="25:30" value="'+(old?clock(old.seconds):'')+'" required inputmode="text"></div><div class="field"><label for="rec-memo">メモ</label><textarea id="rec-memo" maxlength="1000" placeholder="今日のコンディション、練習内容など">'+esc(old?.memo||'')+'</textarea></div><div class="field"><label>写真（任意）</label><button type="button" class="camera-btn" data-action="take-photo"><span aria-hidden="true">📷</span> 写真を撮る</button><div id="photo-preview">'+(old&&photoURL(old)?'<img class="photo" src="'+photoURL(old)+'" alt="保存済みの写真">':'')+'</div></div><button class="btn red" type="submit">記録を保存</button></form>'+link('記録に戻る','records','outline small')}
function detail(){const r=records.find(x=>x.id===editId);if(!r)return intro('記録が見つかりません')+link('記録に戻る','records');return intro(esc(modes[r.mode]||'ランニング'),esc(r.date)+'　'+sourceName(r))+'<div class="race-head" style="margin-top:0"><div class="num">'+kmLabel(r.meters)+' <span class="unit">km</span></div><div class="race-stats"><div><small>計測時間</small><b>'+clock(r.seconds)+'</b></div><div><small>平均ペース</small><b>'+pace(r.seconds,r.meters).replace(' /km','')+'</b></div><div><small>経過時間</small><b>'+clock(r.wallSeconds||r.seconds)+'</b></div></div></div>'+shareCard(r)+routeCard(r)+(r.splits?.length?section('区間ペース','<div class="list">'+r.splits.map((s,i)=>'<div class="item"><span class="grow">'+(i+1)+' km</span><b>'+clock(s)+' /km</b></div>').join('')+'</div>'):'')+section('ランニングメモリー',photoBlock(r,false)+'<p style="white-space:pre-wrap">'+esc(r.memo||'メモはありません。')+'</p><div class="field"><label for="detail-note">メモを更新</label><textarea id="detail-note" maxlength="1000">'+esc(r.memo||'')+'</textarea></div>'+btn('メモリーを更新','update-memory','small'))+'<div class="actions">'+(r.source==='manual'?btn('距離・時間を編集','edit-manual','outline'):'')+btn('この記録を削除','delete-record','outline')+link('記録に戻る','records','outline')+'</div>'}
function settingsPage(){return intro('設定')+section('プロフィールの公開',privacyPanel())+voiceSettings()+section('コミュニティ','<div class="setting"><div><strong>達成を自動でフィードに投稿</strong><small class="sub">自己ベスト・コンピューター対戦の勝利・ランク昇格・シャトルラン・Yo-Yoの結果。フレンドとチームにだけ表示</small></div><input type="checkbox" id="auto-share" aria-label="達成を自動で投稿" '+(settings.autoShare?'checked':'')+'></div>')+section('連携','<div class="list"><div class="item"><span class="grow"><strong>スマートウォッチ・GPS・マシン</strong><br><small class="sub">対応デバイスの検証予定</small></span><span class="tag">未連携</span></div></div>')+section('安全・データ','<div class="list"><button data-go="terms"><span class="grow"><strong>利用規約・安全上の注意</strong><br><small class="sub">正式公開前のドラフト</small></span><span class="arrow">›</span></button><button data-go="privacy"><span class="grow"><strong>プライバシー</strong><br><small class="sub">GPS・写真・端末保存について</small></span><span class="arrow">›</span></button><button data-action="delete-all"><span class="grow"><strong>端末内のすべての記録を削除</strong><br><small class="sub">削除すると復元できません</small></span><span class="arrow">›</span></button></div>')+'<p class="sub section">VILTA　開発プレビュー v0.23.0</p>'}
function terms(){return intro('利用規約・安全','ドラフト　法務確認前')+'<div class="terms"><h3>安全な利用</h3><p>走行は安全な場所で、交通法令・施設の規則を守って行ってください。信号無視、危険な飛び出し、走行中の画面注視、周囲への迷惑行為は禁止です。混雑・悪天候・路面・体調に応じ、一時停止、迂回、中断してください。記録や勝敗より安全を優先します。</p><h3>計測と運動</h3><p>本アプリは医療・安全管理機器ではありません。GPSやタイムは端末・環境により誤差や欠測が生じます。音声・画面表示は補助情報であり、安全を保証するものではありません。</p><h3>責任・未成年者への配慮</h3><p>利用者は自らの状況を判断して走行してください。運営者の責任は適用法令に従うものとし、法律上免除できない責任は免除されません。未成年者の利用条件、同意、個人情報保護、競技参加規則は正式公開前に整備します。</p><h3>開発版</h3><p>フレンド登録とプライベートレースは開発サーバーの試験機能です。公式ランキング・一般公開大会は未提供です。記録・対戦履歴は端末内で、ブラウザデータ削除などにより失われる場合があります。正式な利用規約は専門家の確認を経て作成します。</p></div>'+link('設定に戻る','settings','outline')}
function privacy(){return intro('プライバシー','この開発版のデータ取扱い')+'<div class="terms"><h3>端末内の記録</h3><p>往復走テストの自己申告記録と練習課題は端末内に保存します。チームには共有されません。</p><h3>GPSと写真</h3><p>GPSは開始操作後にブラウザの権限を求め、走行距離と軌跡の計算に使用します。写真・メモ・走行記録はこのブラウザのIndexedDBに保存します。位置座標・写真・個人ラン記録はVILTAのサーバーへ送信しません。フレンド戦のGPS試験では累積距離を送信します。端末の音声サービスはOS・ブラウザの設定や提供元に依存します。</p><h3>地図</h3><p>地図はOpenFreeMap（OpenStreetMapのデータ）の地図画像を読み込んで表示します。表示する範囲の地図を取得するため、地図を開いた地域がOpenFreeMapの配信サーバーに伝わります。走行ルートの座標そのものは送信しません。</p><h3>フレンド機能</h3><p>開発サーバーにニックネーム、フレンドコード、申請・招待情報を保存します。コミュニティ機能では、共有範囲に応じて直近の走行距離・自己ベスト・ランク・体力テストの自己申告結果と、投稿・応援・コメント・チーム・大会の記録を保存し、本人とフレンド、同じチームのメンバーにだけ表示します。共有範囲はマイページで「共有しない」にできます。位置座標や写真は送信しません。承認済みのフレンドに接続状態を表示します。ルーム参加者には名前、チャット、累積距離が共有されます。体験HTMLではすべて端末内のデモです。アカウントの復旧や削除、通報機能などは正式公開前に整備が必要です。</p><h3>端末内保存と削除</h3><p>設定から記録を削除できます。他端末との同期・バックアップはありません。共有端末では記録が端末利用者に見える可能性があります。</p><h3>権限</h3><p>ブラウザや端末の設定から位置情報の権限を取り消せます。拒否している場合はGPSなしのデモまたは手入力記録を利用できます。</p></div>'+link('設定に戻る','settings','outline')}
function elapsed(){return run?run.active+(run.paused?0:(performance.now()-run.start)/1000)*run.speed:0}
function speak(s,force=false){try{voice.say(s,force?PRIORITY.safety:PRIORITY.signal,{force})}catch{}}
function start(source){if(source==='gps'&&mode==='cpu'&&tournamentRun&&cups.status(tournamentRun)!=='open'){notify('この大会はスタート時刻から'+cups.WINDOW_MIN+'分間だけ走れます。いまはデモで体験できます。');return}if(!['free','menu','time'].includes(mode)&&!validDistance(distance))return;const target=['free','menu','time'].includes(mode)?0:+distance*1000,pb=['cpu','pb'].includes(mode)||(mode==='goal'&&pacer==='pb')?bestFor(records,target):null;if(mode==='pb'&&!pb&&source!=='demo')return;if(source==='gps'&&(OFFLINE_PREVIEW||!safety))return;if(source==='gps'&&(!navigator.geolocation||!window.isSecureContext)){notify('GPSはHTTPSまたはlocalhostの対応ブラウザで利用してください。');return}if(source==='gps'){settings.safety=safety;saveSettings()}run={source,mode,target,pb,cpuPace,course,view:['goal','free','time'].includes(mode)?runView:mode==='menu'?'map':'virtual',field:mode==='cpu'&&tournamentRun?cupField(tournamentRun,target,pb,source==='demo'):mode==='cpu'&&teamMatch?teamField(target,pb,source==='demo'):mode==='cpu'&&classMatch&&classId()?classField(classId(),target,pb,source==='demo'):['cpu','pb'].includes(mode)?buildRaceField(target,cpuPace,pb,{demo:source==='demo',onlyPB:mode==='pb',noPB:mode==='cpu'&&!settings.showPB}):['goal','free','time'].includes(mode)?soloField(target,pb,source==='demo'):[],demoPace:Math.round((mode==='cpu'&&classMatch&&classId()?paceFor5k(classBounds(classId())[0]*.55+classBounds(classId())[1]*.45,target)/1.05:mode==='pb'&&pb?pb.seconds/(target/1000):['goal','free','time'].includes(mode)&&pacer==='pace'?pacerPace:['goal','free','time'].includes(mode)&&pacer==='pb'&&pb?pb.seconds/(target/1000):cpuPace)*1.05),demoLastS:0,visualMeters:0,lastMotionAt:0,meters:0,created:Date.now(),start:performance.now(),active:0,paused:source==='gps',waiting:source==='gps',speed:source==='demo'?15:1,last:null,points:[],samples:[{s:0,m:0}],splits:[],lastSplit:0,nextSplit:1000,opponentFinished:null,status:source==='gps'?'GPSを取得中…':'デモ　時間を15倍でシミュレーション',lastCue:0,completed:false};if(mode==='menu'){const src=runEvent==='custom'?{name:customDraft.name||'独自メニュー',blocks:customDraft.blocks.map(b=>({...b}))}:{...menuDraft};run.menu={...src,plan:menuPlan(src)};run.rep=1;run.phase='work';run.repStart=0;run.repStartS=0;run.menuLog=[];run.cupId=null}if(cupRun&&mode==='goal')run.cup={...cupRun};if(mode==='time')run.timeTarget=timeGoal*60;if(mode==='cpu'&&classMatch&&classId()){const se=seasonOf();run.classMatch={id:classId(),season:se.id}}if(placementRun&&mode==='goal')run.placement=true;if(mode==='cpu'&&teamMatch)run.teamMatch=teamMatch.label;if(mode==='cpu'&&tournamentRun)run.tournament={id:tournamentRun.id,name:tournamentRun.name};try{document.activeElement?.blur?.()}catch{}keepAwake(true);mapMode='virtual';commentator.reset();resetGait();voice.stop();if(source==='gps'&&isIOS()&&!localStorage.getItem('vilta.shakeTip')){try{localStorage.setItem('vilta.shakeTip','1')}catch{}setTimeout(()=>notify('走行中に「取り消す」の表示が出たら「キャンセル」で閉じてください。iPhoneの設定 → アクセシビリティ → タッチ →「シェイクで取り消し」をオフにすると出なくなります。'),6500)}voice.unlock();const cd=+(globalThis.VILTA_COUNTDOWN??5);if(cd>0){run.countdown={until:performance.now()+cd*1000,n:null};run.paused=true;run.status='まもなくスタート'}page='live';render();if(source==='gps')watchGPS();tick=setInterval(updateLive,250);if(source==='demo')notify('実際には走らず操作を試せるデモです。')}
function watchGPS(){if(!run||run.source!=='gps')return;clearWatch();watch=navigator.geolocation.watchPosition(pos=>{if(!run||run.source!=='gps')return;if(run.paused&&!run.waiting)return;
 const p={lat:pos.coords.latitude,lon:pos.coords.longitude,accuracy:pos.coords.accuracy,t:pos.timestamp,speed:pos.coords.speed};
 // Before the start, wait for a reasonably precise fix so the run begins in the right place.
 if(run.waiting){if(!(p.accuracy<=40)){run.status='GPSの精度を上げています…（±'+Math.round(p.accuracy||0)+'m）';return}
  if(run.countdown){run.pendingFix=p;run.status='GPS取得済み　まもなくスタート';return}
  run.waiting=false;run.paused=false;run.start=performance.now();run.status='GPS計測中';run.tracker=createTracker();run.tracker.add(p);run.last=p;run.points.push({...p,segment:true});voice.stop();voice.beep(1320,220);speak('GPS計測を開始します。周囲に注意して走ってください。');return}
 if(!run.last||!run.tracker){run.tracker=createTracker()}
 const c=run.tracker.add(p);if(!c.ok){run.status=c.reason;if(c.weak)run.gpsWeakAt=performance.now();return}
 const before=run.meters,prev=elapsed();run.meters+=c.meters;run.pending=c.pending||0;
 // Speed for the runner on screen: the phone's speed reading, smoothed.
 run.gpsSpeed=run.gpsSpeed==null?c.speed:run.gpsSpeed*.5+c.speed*.5;run.fixAt=performance.now();if(c.meters>0||c.speed>.5)run.lastMotionAt=performance.now();
 run.points.push({lat:c.lat,lon:c.lon,accuracy:p.accuracy,t:p.t,segment:!!c.gap&&!c.bridged||!run.last||run.points.length===0});run.last=p;
 run.status=c.bridged?'GPSが途切れた区間を直線でつなぎました':c.gap?'GPS欠測区間を除外しました':'GPS計測中';sample(prev,before);if(run.target&&run.meters>=run.target)end(true)},err=>{if(!run)return;
 // A brief signal drop (timeout / unavailable) keeps the race going: the next fix resumes
 // measuring and the gap is left out. Only a denied permission stops the run.
 if(err.code!==1){run.gpsWeakAt=performance.now();if(!run.waiting&&!run.paused)run.status='GPSの電波が弱くなっています。そのまま走り続けてOKです';updateLive();return}
 run.last=null;run.status='GPSの許可がありません。端末設定を確認してください。';if(run.waiting){clearWatch();run.waiting=false;run.paused=true;run.last=null;run.pendingFix=null}else{pauseRun(false)}updateLive()},{enableHighAccuracy:true,maximumAge:0,timeout:15000})}
function clearWatch(){if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null}}
function sample(s,priorMeters){if(!run)return;const last=run.samples.at(-1);if(s>last.s&&run.meters>last.m){while(run.meters>=run.nextSplit){const ratio=(run.nextSplit-last.m)/(run.meters-last.m||1),at=last.s+(s-last.s)*clamp(ratio,0,1);run.splits.push(at-run.lastSplit);run.lastSplit=at;run.nextSplit+=1000}run.samples.push({s,m:run.meters})}}
function pauseRun(announce=true){if(!run||run.paused)return;if(run.source==='demo'){const d=elapsed(),prior=run.meters;run.meters=simulatedMeters(d);run.demoLastS=d;sample(d,prior)}run.active=elapsed();run.paused=true;run.waiting=false;run.last=null;run.visualMeters=run.meters;run.gpsSpeed=0;clearWatch();voice.stop();if(announce){run.status='一時停止中';speak('一時停止しました。安全を優先してください。')}updateLive()}
function resumeRun(){if(!run||!run.paused||run.waiting)return;if(run.source==='gps'){run.status='GPSを再取得中…';run.waiting=true;run.last=null;watchGPS()}else{run.paused=false;run.start=performance.now();run.status='デモ　時間を15倍でシミュレーション'}updateLive()}
function standings(s,meters=run.meters){return raceStandings(run.field,meters,s,run.target||1e7,run.finishing?s:null)}
function classicLive(){return '<div class="race-head"><div class="split"><div><span class="tag" style="color:#e4b87b">'+esc(modes[run.mode])+'　'+(run.source==='demo'?'DEMO':'GPS')+'</span><div class="num" id="live-distance">0.00 <span class="unit">km</span></div></div></div><div class="race-stats"><div><small>計測時間</small><b id="live-time">00:00</b></div><div><small>平均ペース /km</small><b id="live-pace">—</b></div><div><small>'+(run.target?'残り距離':'経過時間')+'</small><b id="live-rem">—</b></div></div></div><div class="map classic-map"><div id="live-map" class="live-map" aria-label="現在地と走ったルートの地図"></div></div><div class="progress"><div id="progress-fill" style="width:0%"></div></div><p class="sub" id="gps-status" role="status"></p><p class="sub">周囲に注意し、操作は安全な場所に停止してから。</p><div class="runner-controls"><button class="btn outline" data-action="pause" id="pause">一時停止</button><button class="btn red" data-action="finish">終了</button><button class="btn outline full small" data-action="abort">記録しないで中断</button></div>'}
function live(){
 if(run.mode==='menu')return classicLive()+countdownLayer();
 if(!usesWorld())return mapLive()+countdownLayer();
 const rac=isRaceMode(),ref=run.field[0];
 return countdownLayer()+'<section class="race-world'+(rac?'':' solo-world')+'"><canvas id="map" width="900" height="720" aria-label="仮想コースを走るランナー"></canvas><div class="race-shade"></div><div class="race-brand">V<span>!</span>LTA <span class="session-chip">'+(run.source==='demo'?'DEMO ×15':'GPS')+'</span></div><div class="race-hud-top"><div class="hud-rank"><span>'+(rac?'現在順位':ref?(ref.id==='pacer'?'ペースメーカー':'自己ベスト')+'との差':'経過')+'</span><b id="live-rank">—</b></div><div class="hud-goal"><span>'+(run.target?'GOAL まで':'次の1kmまで')+'</span><b id="live-rem">—</b></div></div><div class="hud-context"><div class="hud-course"><strong id="scene-name">'+SCENES[stageFor(run.course,0)].name+'</strong><small id="map-label">仮想コース</small><small id="map-scale">実際の位置ではありません</small></div><div id="lap-info" class="lap-info"></div></div><div class="hud-minimap"><canvas id="minimap" width="145" height="155" aria-label="ゴールと走者の進捗マップ"></canvas><div class="map-key"><span><i></i> YOU</span><span>仮想コース</span></div></div><div id="leaders" class="race-leaderboard" aria-label="順位と自分との差"></div><div id="finish-cue" class="finish-cue" aria-live="polite"></div><div class="race-console"><div class="race-hud-bottom"><div class="hud-values"><div><small>TIME</small><b id="live-time">00:00</b></div><div><small>PACE /km</small><b id="live-pace">—</b></div><div><small>DISTANCE</small><b id="live-distance">0.00 <span class="unit">km</span></b></div></div><div class="race-progress"><div id="progress-fill" style="width:0%"></div><span>⚑</span></div><div class="hud-status"><span id="gps-status" role="status"></span><button data-action="voice-toggle" class="hud-voice'+(settings.voice?' is-on':'')+'" aria-pressed="'+settings.voice+'" aria-label="音声ガイド"><span class="vc-icon">'+(settings.voice?'🔊':'🔇')+'</span></button><button data-action="map-real" class="hud-map-toggle">マップ</button><button data-action="map-virtual" class="hud-map-toggle selected">'+(rac?'レース':'コース')+'</button></div></div><div class="race-control-bar">'+(run.source==='demo'?'<div class="demo-control"><span>デモペース</span><button data-action="demo-slower" aria-label="デモペースを遅くする">−</button><strong id="demo-pace">5:15 /km</strong><button data-action="demo-faster" aria-label="デモペースを速くする">＋</button></div>':'<p class="race-safety">周囲を優先。操作は安全な場所で停止してから。</p>')+'<div class="race-control-buttons"><button class="race-pause" id="pause" data-action="pause">一時停止</button><button class="race-end" data-action="finish">終了</button><button class="race-abort" data-action="abort">中断</button></div></div></div></section>';
}
function simulatedMeters(s){
 if(!run||run.source!=='demo'||run.paused)return run?.meters||0;
 const m=run.meters+Math.max(0,s-run.demoLastS)*1000/run.demoPace;
 return run.target?Math.min(run.target,m):m;
}
let animationRunning=false,lastFrame=0,renderCost=0,lastMini=0,frameQuality=1,slowFrames=0;
function startAnimation(){
 if(animationRunning||typeof requestAnimationFrame!=='function'||!usesWorld())return;
 animationRunning=true;lastFrame=0;renderCost=0;lastMini=0;frameQuality=1;slowFrames=0;
 const session=run;
 const frame=now=>{
   if(!run||run!==session||page!=='live'||!usesWorld()){animationRunning=false;if(run&&page==='live'&&usesWorld())startAnimation();return}
   if(mapMode==='virtual'){
    // Prefer 60Hz; on slower phones adapt canvas resolution rather than
    // adding another hard 30ms frame delay. Pause does not accumulate motion.
    const interval=renderCost>25?30:15;
    if(now-lastFrame>=interval){lastFrame=now;const began=performance.now();drawMap(true,now);renderCost=renderCost*.85+(performance.now()-began)*.15;if(renderCost>22){if(++slowFrames>=12){frameQuality=Math.max(.78,frameQuality-.11);slowFrames=0}}else slowFrames=0}
   }
   requestAnimationFrame(frame);
 };requestAnimationFrame(frame);
}
function beginFinishDemo(s){
 if(!run||run.finishing)return;
 run.active=s;run.paused=true;run.finishing=true;run.status='デモ完走';
 const session=run;
 voice.stop();voice.finishCue();
 if($('#finish-cue')){$('#finish-cue').innerHTML='<span>FINISH!</span><small>フィニッシュ</small>';$('#finish-cue').classList.add('finish-show')}
 $('.race-world')?.classList.add('race-finished');
 setTimeout(()=>{if(run===session)end(true)},1200);
}
function countdownStep(){
 const c=run.countdown,el=$('#countdown');if(!c)return false;
 const left=(c.until-performance.now())/1000;
 if(left>0){
  const n=Math.ceil(left);
  if(n!==c.n||el&&!el.querySelector('[data-count]')){
   const changed=n!==c.n;c.n=n;if(changed)voice.beep(n<=3?880:550,120);
   if(changed&&settings.voice&&n<=3)voice.say(String(n),PRIORITY.signal,{expiresIn:800,replace:true});
   else if(changed&&settings.voice&&n===5)voice.say('位置について。',PRIORITY.signal,{expiresIn:1300,replace:true});
   if(el){el.hidden=false;el.innerHTML='<div class="start-lights" aria-hidden="true"><i></i><i></i><i></i></div><b data-count="'+n+'">'+n+'</b><small>'+(n>3?'まもなくスタート':'スタートまで')+'</small>';el.style.setProperty('--remaining',Math.min(3,n))}
  }
  const pb=$('#pause');if(pb){pb.disabled=true;pb.textContent='カウントダウン'}return true;
 }
 run.countdown=null;voice.stop();
 const ready=run.source==='demo'||!!run.pendingFix;
 if(ready){
  voice.beep(1320,300);
  if(el){el.innerHTML='<b class="go">GO!</b><small>スタート</small>';el.classList.add('is-start');const session=run;setTimeout(()=>{if(run===session){const x=$('#countdown');if(x)x.hidden=true}},800)}
 }else if(el)el.hidden=true;
 if(run.source==='demo'){run.paused=false;run.start=performance.now();run.status='デモ　時間を15倍でシミュレーション'}
 else if(run.pendingFix){const p=run.pendingFix;run.pendingFix=null;run.waiting=false;run.paused=false;run.start=performance.now();run.status='GPS計測中';run.tracker=createTracker();run.tracker.add(p);run.last=p;run.points.push({...p,segment:true})}
 else if(run.waiting){run.status='GPSを取得中…取得でき次第スタートします';if(settings.voice)voice.say('GPSの取得を待っています。',PRIORITY.signal)}
 return false;
}
function countdownLayer(){return '<div id="countdown" class="countdown" role="status" aria-live="assertive" '+(run?.countdown?'':'hidden')+'><b>'+Math.max(1,Math.ceil(((run?.countdown?.until||0)-performance.now())/1000))+'</b><small>スタートまで</small></div>'}
// Keep the same DOM node for every racer; update the values in place and
// animate only genuine rank changes instead of rebuilding the whole board.
function renderLeaderboard(scores,rac){
 const host=$('#leaders');if(!host)return;
 // Without a full DOM (tests, very old browsers) fall back to plain markup.
 if(typeof host.querySelector!=='function'||typeof document?.createElement!=='function'){host.innerHTML=(scores||[]).map(r=>'<div class="race-leader-row'+(r.id==='you'?' is-you':'')+(r.ghost?' is-ghost':'')+'"><b class="race-leader-rank">'+(r.rank&&rac?r.rank:r.id==='you'?'':r.id==='pacer'?'PM':'PB')+'</b><span class="bib-mini">'+esc(r.id==='you'?bibNumber():r.bib||'')+'</span><span class="race-leader-name">'+esc(r.id==='you'?bibName():r.name)+'</span><b class="race-leader-gap">'+(r.id==='you'?'YOU':gapLabel(r.gap))+'</b></div>').join('');return}
 if(!scores?.length){host.replaceChildren();return}
 if(!host.querySelector('.race-leader-header')){
  host.innerHTML='<div class="race-leader-header"><span></span><span>自分との差</span></div><div class="race-leader-legend"></div>';
 }
 host.querySelector('.race-leader-header span').textContent=rac?'順位 / 選手':'ランナー';
 const legend=host.querySelector('.race-leader-legend');legend.hidden=!rac;legend.textContent=rac?'＋前方　−後方　✓完走':'';
 const old=new Map([...host.querySelectorAll('.race-leader-row')].map(el=>[el.dataset.runner,el]));
 const changed=[...old.keys()].join('|')!==scores.map(r=>r.id).join('|'),positions=new Map();
 if(changed&&!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)for(const [id,el] of old)positions.set(id,el.getBoundingClientRect().top);
 const put=(el,v)=>{v=String(v??'');if(el.textContent!==v)el.textContent=v};
 for(const r of scores){
  let row=old.get(r.id);
  if(!row){row=document.createElement('div');row.dataset.runner=r.id;row.innerHTML='<b class="race-leader-rank"></b><span class="bib-mini"></span><span class="race-leader-name"></span><b class="race-leader-gap"></b>'}
  row.className='race-leader-row'+(r.id==='you'?' is-you':'')+(r.ghost?' is-ghost':'');
  const [rank,bib,name,gap]=row.children;put(rank,r.rank&&rac?r.rank:r.id==='you'?'':r.id==='pacer'?'PM':'PB');
  bib.style.setProperty('--c',r.color||'#f4eee3');put(bib,r.id==='you'?bibNumber():r.bib||'');
  const label=r.id==='you'?bibName():r.name;put(name,label+(r.finished&&r.id!=='you'?' ✓':''));name.title=label;
  gap.className='race-leader-gap'+(r.id==='you'?'':r.gap>0?' ahead':r.gap<0?' behind':'');put(gap,r.id==='you'?'YOU':gapLabel(r.gap));
  if(changed||!row.parentNode)host.appendChild(row);old.delete(r.id);
 }
 for(const row of old.values())row.remove();
 if(positions.size)for(const row of host.querySelectorAll('.race-leader-row')){
  const before=positions.get(row.dataset.runner),dy=before===undefined?0:before-row.getBoundingClientRect().top;
  if(Math.abs(dy)>1&&row.animate)row.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.2,.85,.3,1)'});
 }
}
function updateLive(){if(!run||page!=='live')return;if(countdownStep())return;const s=elapsed(),set=(id,v,html)=>{const el=$('#'+id);if(el){if(html){if(el.innerHTML!==v)el.innerHTML=v}else if(el.textContent!==v)el.textContent=v}};
 if(run.source==='demo'&&!run.paused){const prior=run.meters,previousS=run.demoLastS;run.meters=simulatedMeters(s);const arrived=run.target&&run.meters>=run.target,at=arrived?previousS+(run.target-prior)*run.demoPace/1000:s;run.demoLastS=at;sample(at,prior);if(arrived){if(usesWorld())beginFinishDemo(at);else{run.active=at;run.paused=true;end(true);return}}}
 if(run.menu&&!stepMenu())return;
 if(run.timeTarget&&s>=run.timeTarget&&!run.finishing){speak('目標時間に到達しました。',true);end(true);return}
 const rac=isRaceMode(),world=usesWorld(),scores=run.field.length?standings(s):null,you=scores?.find(r=>r.id==='you'),ref=scores?.find(r=>r.ghost);
 set('live-distance',kmLabel(run.meters)+' <span class="unit">km</span>',true);set('live-time',clock(s));set('live-pace',pace(s,run.meters).replace(' /km',''));
 set('live-rem',run.timeTarget?clock(Math.max(0,run.timeTarget-s)):run.target?fmt(Math.max(0,run.target-run.meters)/1000)+' km':world?Math.round(worldTarget()-run.meters)+' m':clock((Date.now()-run.created)/1000));
 set('gps-status',run.status);const fill=$('#progress-fill');if(fill)fill.style.width=(run.timeTarget?clamp(s/run.timeTarget*100,0,100):run.target?clamp(run.meters/run.target*100,0,100):(run.meters%1000)/10)+'%';
 const pb=$('#pause');if(pb){pb.textContent=run.waiting?'GPS取得中':run.paused?'再開':'一時停止';pb.disabled=run.waiting}
 const refText=ref?(Math.abs(ref.gap)<1?'±0 m':(ref.gap<0?'+':'−')+(Math.abs(ref.gap)>=1000?(Math.abs(ref.gap)/1000).toFixed(2)+' km':Math.round(Math.abs(ref.gap))+' m')):'';
 if(ref){set('pacer-gap',refText);$('#pacer-gap')?.classList.toggle('behind',ref.gap>0)}
 if(world){
  if(rac)set('live-rank',run.waiting?'—':you.rank+' / '+scores.filter(r=>!r.ghost).length);else set('live-rank',ref?refText:clock(s));
  renderLeaderboard(scores,rac);
  if($('#lap-info')){const lap=trackLap(run.meters,worldTarget());$('#lap-info').textContent=run.course==='stadium'&&run.target?'周回 '+lap.lap+' / '+lap.total+'　·　400m':''}
  const stage=stageFor(run.course,run.target?run.meters/run.target:(run.meters%5000)/5000);set('scene-name',SCENES[stage].name);
  if($('#finish-cue')&&!run.finishing){const rem=Math.max(0,run.target-run.meters);$('#finish-cue').textContent=run.target&&rem<150?'FINISH  '+Math.ceil(rem)+' m':''}
  if(run.finishing&&pb){pb.disabled=true;pb.textContent='完走'}
 }
 set('demo-pace',clock(run.demoPace)+' /km');
 if(!animationRunning||run.paused)drawMap();updateLiveMap();
 if(!run.paused&&!run.waiting&&!run.finishing){
  const gs=s/run.speed,split=run.splits.at(-1)||0,lap=world&&run.course==='stadium'&&run.target?trackLap(run.meters,run.target).lap:null;
  try{voice.sayAll(commentator.next({s:gs,meters:run.meters,target:run.target,scores:scores||[],lap,pace:run.meters>0?s/(run.meters/1000):0,split},settings.guide))}catch{}
 }
}

function drawMap(animated=false,now=performance.now()){const c=$('#map');if(!c||!run||!usesWorld()||mapMode!=='virtual')return;
 const s=elapsed(),m=run.source==='demo'?simulatedMeters(s):run.meters,target=worldTarget();
 const dt=Math.min(.1,Math.max(0,(now-(run.visualAt??now))/1000));run.visualAt=now;
 if(run.source==='demo'||run.paused||run.finishing)run.visualMeters=m;
 else{
  // GPS arrives about once a second. Between fixes keep moving at the current speed
  // (for up to 2.5 s), then ease toward the measured distance; never step backwards.
  const v=run.gpsSpeed||0,since=Math.min(3,Math.max(0,(now-(run.fixAt??now))/1000)),predicted=m+(run.pending||0)+v*since;
  const ahead=predicted-run.visualMeters;
  if(ahead>0)run.visualMeters+=Math.max(Math.min(ahead,v*dt),ahead*(1-Math.exp(-dt/.6)));
  else if(v>.3)run.visualMeters+=v*dt*.25*Math.max(0,1+ahead/3);
 }
 // Only visual positions are interpolated. GPS, times, results and voice use the
 // original distance; the minimap stays on the true standings at each update.
 const field=run.field.length?standings(s,run.visualMeters).filter(r=>r.id!=='you'):[],ratio=m/Math.max(1,target);
 const quality=frameQuality;
 if(c.getBoundingClientRect){drawRaceFrame(c,{meters:run.visualMeters,target,rivals:field,course:run.course,time:s/run.speed,paused:run.paused||run.waiting,playerPaused:run.source==='gps'&&now-run.lastMotionAt>4000&&(run.gpsSpeed||0)<.4,finishing:run.finishing,quality});
  if(!animated||now-lastMini>120){lastMini=now;drawRaceMiniMap($('#minimap'),ratio,run.field.length?standings(s,m).filter(r=>r.id!=='you'):[],run.course,target)}
 }
}
function end(completed=false){if(!run)return;let s=elapsed(),m=run.meters;if(completed&&run.target){const last=run.samples.at(-1),prev=run.samples.at(-2);if(last&&prev&&last.m>run.target){s=prev.s+(last.s-prev.s)*(run.target-prev.m)/(last.m-prev.m);run.samples[run.samples.length-1]={s,m:run.target}}m=run.target}clearWatch();clearInterval(tick);tick=null;const opponentTime=run.mode==='cpu'?run.target/1000*run.cpuPace:run.mode==='pb'?run.field[0]?.finishTime:null,raceRanking=completed&&isRaceMode()&&run.field.length?raceResults(run.field,s):null,refRunner=!isRaceMode()&&run.field[0]?run.field[0]:null,pacerNote=refRunner?(()=>{const g=standings(s,m).find(r=>r.ghost);const name=refRunner.id==='pacer'?'ペースメーカー':'自己ベスト';if(completed&&run.target){const d=s-refRunner.finishTime;return name+'より'+(Math.abs(d)<1?'同タイム':clock(Math.abs(d))+(d<0?' 速い':' 遅い'))}return g?name+'との差　'+(Math.abs(g.gap)<1?'±0 m':Math.round(Math.abs(g.gap))+' m'+(g.gap<0?' リード':' 遅れ')):''})():'';finished={id:uid(),created:run.created,date:dateKey(new Date(run.created)),source:run.source,mode:run.mode,course:run.course,target:run.target,completed,meters:m,seconds:s,wallSeconds:(Date.now()-run.created)/1000,classMatch:run.classMatch||null,teamMatch:run.teamMatch||null,tournament:run.tournament&&completed?(()=>{const e=findCup(run.tournament.id),heat=raceRanking?.find(x=>x.id==='you')?.rank;const o=e?cups.overallPlace(e,s,cupBasePace(e.meters)):{place:heat,total:raceRanking?.length||1};return {...run.tournament,heat,place:o.place,total:o.total}})():run.tournament||null,placement:!!run.placement,timeTarget:run.timeTarget||0,points:run.source==='demo'?demoRoute(run.samples,run.created):run.points,samples:run.samples,pacerNote,view:run.view,splits:run.splits,memo:'',photo:null,opponentTime,raceRanking,cpuPace:run.cpuPace,menu:run.menu?{...run.menu,log:run.menuLog}:null,cup:run.cup||null};keepAwake(false);const source=run.source,yourRank=raceRanking?.find(x=>x.id==='you')?.rank;const competitive=!!raceRanking?.some(x=>x.id!=='you'&&!x.ghost),finishPlayed=run.finishing;run=null;liveMap?.destroy();liveMap=null;voice.stop();if(completed&&!finishPlayed)voice.finishCue();if(source==='gps'&&settings.voice)voice.say(completed?'目標に到達しました。安全な場所で停止してください。':'計測を終了しました。',PRIORITY.safety);if(completed)voice.sayAll(commentator.finish(yourRank,competitive,settings.guide,{seconds:s}));page='result';photo=null;photoLoading=false;render();window.scrollTo(0,0)}
function result(){
 if(!finished)return intro('記録がありません')+link('走る','run');
 const r=finished,isRace=['cpu','pb'].includes(r.mode),you=r.raceRanking?.find(x=>x.id==='you'),racers=r.raceRanking?.filter(x=>!x.ghost)||[];
 const label=raceLabel(r).replace(/（.*）$/,'');
 const board=r.completed&&r.raceRanking?'<ol class="pr-board" aria-label="順位表">'+r.raceRanking.map((x,i)=>'<li class="pr-row'+(x.id==='you'?' is-you':'')+(x.ghost?' is-ghost':'')+(x.rank&&x.rank<=3?' top'+x.rank:'')+'" style="--i:'+i+'"><b class="pr-rank">'+(x.rank??'PB')+'</b><span class="bib-mini" style="--c:'+x.color+'">'+esc(x.id==='you'?bibNumber():x.bib||'')+'</span><span class="pr-name">'+esc(x.id==='you'?bibName():x.name)+'</span><strong class="pr-time">'+clock(x.finishTime)+'</strong></li>').join('')+'</ol>'+(r.raceRanking.some(x=>x.ghost)?'<p class="pr-note">自己ベストは順位に入らない目標ランナーです。</p>':''):'';
 const head='<header class="pr-head"><div class="pr-title"><small>'+esc(label)+'　'+esc(sourceName(r))+'</small><h1>'+(r.completed?(you?.rank===1&&racers.length>1?'WINNER!':'FINISH!')+'<span class="pr-jp">'+(you?.rank===1&&racers.length>1?'優勝！':'完走！')+'</span>':'ラン終了')+'</h1></div>'+(you&&r.completed?'<div class="pr-place'+(you.rank<=3?' top'+you.rank:'')+'"><b>'+you.rank+'</b><span>位</span><small>/ '+racers.length+'人</small></div>':'')+'</header>';
 const mine='<div class="pr-me" style="--i:'+(r.raceRanking?.length||0)+'"><div class="pr-me-time"><small>あなたのタイム</small><b>'+clock(r.seconds)+'</b></div><div class="pr-me-stats"><div><small>距離</small><b>'+kmLabel(r.meters)+'<span> km</span></b></div><div><small>ペース</small><b>'+pace(r.seconds,r.meters).replace(' /km','')+'<span> /km</span></b></div><div><small>状態</small><b>'+(r.completed?'完走':'終了')+'</b></div></div>'+(r.splits?.length?'<div class="pr-splits">'+r.splits.slice(0,10).map((s,i)=>'<span><small>'+(i+1)+'km</small>'+clock(s)+'</span>').join('')+'</div>':'')+'</div>';
 return '<section class="pr-screen'+(isRace?' is-race':'')+'">'+head+board+mine+(r.pacerNote?'<p class="pacer-note">'+esc(r.pacerNote)+'</p>':'')+placementBlock(r)+tournamentBlock(r)+awardBlock(r)+routeCard(r)+menuLog(r)+photoBlock(r,true)+
 (r.source==='demo'?'<div class="result-action"><p class="sub">これはシミュレーションです。個人記録には保存されません。</p>'+link('もう一度走る',isRace?'race-setup':'run','red')+link('ホーム','home','outline')+'</div>':'<div class="field"><label for="result-note">今日のメモ</label><textarea id="result-note" maxlength="1000" placeholder="走った感想・練習内容"></textarea></div><div class="actions">'+btn('ランを保存','save-run','red')+btn('保存せず戻る','discard-run','outline')+'</div>')+'</section>';
}
// ---- Photo with the result printed on it ----
let photoRaw=null,photoFramed=true,photoPreviewURL='';
function cardData(r){
 const you=r.raceRanking?.find(x=>x.id==='you'),t=r.tournament?.place?r.tournament:null;
 return {title:raceLabel(r).replace(/（.*）$/,''),sub:t?'ヒート'+t.heat+'位':r.classMatch?divisionInfo(r.classMatch.id)?.label||'':r.placement?'判定計測':'',rank:r.completed?(t?t.place:you?.rank)||null:null,total:t?t.total:you?(r.raceRanking||[]).filter(x=>!x.ghost).length:null,time:clock(r.seconds),distance:kmLabel(r.meters)+' km',pace:pace(r.seconds,r.meters).replace(' /km','')+' /km',date:new Date(r.created||Date.now()).toLocaleDateString('ja-JP',{year:'numeric',month:'numeric',day:'numeric'}),bib:bibNumber(),name:bibName(),points:r.points};
}
const photoTarget=()=>page==='result'?finished:records.find(x=>x.id===editId);
function photoBlock(r,fresh){
 const cur=fresh?'':photoURL(r);
 return '<section class="photo-card-block"><div class="pcb-head"><h2>今日の一枚</h2><label class="pcb-frame"><input type="checkbox" id="photo-frame" '+(photoFramed?'checked':'')+'><span>記録を写真に入れる</span></label></div>'+
  '<div id="photo-preview" class="pcb-preview">'+(photoPreviewURL&&photo?'<img class="photo" src="'+photoPreviewURL+'" alt="記録入りの写真">':cur?'<img class="photo" src="'+cur+'" alt="ランの写真">':'<div class="pcb-empty"><b>写真に大会名・順位・タイム・距離が入ります</b><small>撮るか、選ぶとすぐに作られます</small></div>')+'</div>'+
  '<div class="pcb-actions"><button type="button" class="camera-btn" data-action="take-photo"><span aria-hidden="true">📷</span> 撮る</button><label class="camera-btn pcb-choose"><span aria-hidden="true">🖼️</span> 選ぶ<input type="file" id="photo-file" accept="image/jpeg,image/png,image/webp" hidden></label>'+(!fresh&&cur&&!r.photoFramed?'<button type="button" class="camera-btn" data-action="frame-existing">記録を入れる</button>':'')+'</div>'+
  '<div id="photo-tools" class="pcb-tools"'+(photo?'':' hidden')+'><button type="button" class="text-action" data-action="photo-download">画像を保存</button>'+(typeof navigator!=='undefined'&&navigator.canShare?'<button type="button" class="text-action" data-action="photo-share">ほかのアプリで共有</button>':'')+'</div></section>';
}
async function setPhoto(file){
 const r=photoTarget();if(!file||!r)return;photoLoading=true;
 try{photoRaw=file;photo=photoFramed?await makePhotoCard(file,cardData(r)):file;if(photoPreviewURL)URL.revokeObjectURL(photoPreviewURL);photoPreviewURL=URL.createObjectURL(photo);const pv=$('#photo-preview');if(pv)pv.innerHTML='<img class="photo" src="'+photoPreviewURL+'" alt="'+(photoFramed?'記録入りの写真':'写真')+'">';const tl=$('#photo-tools');if(tl)tl.hidden=false}
 finally{photoLoading=false}
}
const photoOk=f=>{if(!f)return false;if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>10*1024*1024){notify('JPEG・PNG・WebPの10 MB以下の写真にしてください。');return false}return true};

async function handlePhoto(input){photoLoading=true;const f=input.files?.[0];if(!f){photoLoading=false;return}if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10*1024*1024){input.value='';photoLoading=false;notify('JPEG・PNG・WebPの10 MB以下の写真を選択してください。');return}const u=URL.createObjectURL(f);try{const im=new Image();im.src=u;await im.decode();photo=f;const preview=$('#photo-preview');if(preview)preview.innerHTML='<img class="photo" src="'+u+'" alt="選択した写真">';setTimeout(()=>URL.revokeObjectURL(u),60000)}catch{URL.revokeObjectURL(u);notify('画像を読み込めませんでした。')}finally{photoLoading=false}}
document.addEventListener('change',e=>{const t=e.target;if(t.id==='photo-file'){const f=t.files?.[0];t.value='';if(photoOk(f))setPhoto(f)}else if(t.id==='photo-frame'){photoFramed=t.checked;if(photoRaw)setPhoto(photoRaw)}});
document.addEventListener('input',e=>{const t=e.target;if(t.dataset?.cupInput){const k=t.dataset.cupInput;if(k==='code')cupCode=t.value;else if(cupForm)cupForm[k]=t.type==='checkbox'?t.checked:t.value;return}if(t.dataset?.teamInput){teamUI.input(t.dataset.teamInput,t.type==='checkbox'?t.checked:t.value);return}if(t.id==='menu-m'){const v=Math.round(+t.value);if(v>=50&&v<=10000){menuDraft.meters=v;const pv=$('#menu-preview');if(pv)pv.innerHTML=menuPreview()}return}if(t.id==='range'){distance=+Number(t.value).toFixed(2);if(+t.value>=MAX_KM-.015)distance=MAX_KM;$('#dist').value=distance;validateSetup()}else if(t.id==='dist'){distance=t.value===''?NaN:+t.value;if(validDistance(distance))$('#range').value=distance;validateSetup()}});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='fit-safety'){if($('#fit-start'))$('#fit-start').disabled=!t.checked;return}if(t.name==='mode'){mode=t.value;render()}else if(t.id==='cpupace'){cpuPace=+t.value;validateSetup()}else if(t.id==='race-course'){course=t.value;const pos=$('.course-preview');if(pos){pos.className='course-preview course-'+course;pos.querySelector('span').textContent=COURSES[course].description}}else if(t.id==='safety'){safety=t.checked;validateSetup()}else if(t.id==='show-pb'){settings.showPB=t.checked;saveSettings();const fp=$('#field-preview');if(fp)fp.innerHTML=fieldPreview(validDistance(distance)?bestFor(records,+distance*1000):null)}else if(t.dataset?.block!==undefined&&t.dataset?.key){const bl=customDraft.blocks[+t.dataset.block];if(bl){bl[t.dataset.key]=t.dataset.key==='label'?t.value.slice(0,12):+t.value;saveCustom();if(t.dataset.key!=='label')render()}}else if(t.id==='custom-name'){customDraft.name=t.value.slice(0,20);saveCustom()}else if(t.id==='share-route'){shareRoute=t.checked}else if(t.id==='share-photo'){sharePhoto=t.checked}else if(t.id==='voice'){settings.voice=t.checked;saveSettings()}else if(t.id==='interval'){settings.interval=+t.value;saveSettings()}else if(t.id==='guide-voice'){settings.guide.voiceName=t.value;saveSettings();voice.stop();voice.say(commentSample(),PRIORITY.coach,{force:true})}else if(t.id==='guide-volume'||t.id==='beep-volume'||t.id==='guide-rate'){settings.guide[{'guide-volume':'voiceVolume','beep-volume':'beepVolume','guide-rate':'rate'}[t.id]]=+t.value;saveSettings();if(t.id==='beep-volume')voice.beep();else{voice.stop();voice.say('この音量で読み上げます。',PRIORITY.coach,{force:true})}}else if(t.id==='auto-share'){settings.autoShare=t.checked;saveSettings()}else if(['rec-photo','detail-photo','result-photo'].includes(t.id))handlePhoto(t)})
document.addEventListener('submit',async e=>{if(e.target.id==='team-plan-form'){e.preventDefault();const plan={name:$('#plan-name').value.trim(),task:$('#plan-task').value.trim(),date:$('#plan-date').value,done:false};if(!plan.name||!plan.task||!plan.date)return notify('課題の内容を入力してください。');try{localStorage.setItem('vilta.team.plan',JSON.stringify(plan));teamPlan=plan;teamEdit=false;render()}catch{notify('課題を保存できませんでした。')}return}if(e.target.id!=='manual-form')return;e.preventDefault();if(photoLoading)return notify('写真の読込完了までお待ちください。');const seconds=secondsInput($('#rec-time').value),meters=+$('#rec-dist').value*1000,date=$('#rec-date').value,old=records.find(r=>r.id===editId);if(!Number.isFinite(seconds)||seconds<=0||!Number.isFinite(meters)||meters<=0||!date||date>dateKey())return notify('日付、距離、走行時間を確認してください。');const r={id:old?.id||uid(),created:old?.created||Date.now(),date,source:'manual',mode:'manual',target:0,completed:false,meters,seconds,wallSeconds:seconds,memo:$('#rec-memo').value,photo:photo||old?.photo||null,points:[],samples:[],splits:[]};if(await persist(r)){photo=null;chosen=date;month=new Date(date+'T12:00:00');go('records');notify('記録を保存しました。')}})
document.addEventListener('click',async e=>{const cb=e.target.closest('[data-cup]');if(cb?.dataset?.cup){cupClick(cb.dataset);return}const tb=e.target.closest('[data-team]');if(tb?.dataset?.team){teamUI.click(tb.dataset);return}const b=e.target.closest('button');if(!b)return;if(b.dataset.go){if(page==='result'&&finished?.source==='gps'&&!confirm('このランはまだ保存されていません。移動しますか？'))return;if(b.dataset.go==='run'&&!run){runCat=null;runEvent=null;cupRun=null;divisionMatch=false}go(b.dataset.go);return}const a=b.dataset.action;if(!a)return;
switch(a){case'fitness-open':fitKind=b.dataset.kind==='yoyo'?'yoyo':'shuttle';fitResult=null;go('fitness');break;case'fitness-start':await startFitness(false);break;case'fitness-demo':await startFitness(true);break;case'fitness-stop':stopFitness();break;case'fitness-save':saveFitness();break;case'fitness-reset':fitResult=null;render();break;case'team-edit':teamEdit=!teamEdit;render();break;case'team-toggle':if(teamPlan){const next={...teamPlan,done:!teamPlan.done};try{localStorage.setItem('vilta.team.plan',JSON.stringify(next));teamPlan=next;render()}catch{notify('課題を保存できませんでした。')}}break;case'dist-minus':case'dist-plus':distance=clamp(Math.round(((+distance||1)+(a==='dist-plus'?.5:-.5))*1000)/1000,MIN_KM,MAX_KM);$('#dist').value=distance;$('#range').value=distance;validateSetup();break;case'choose-course':course=b.dataset.course in COURSES?b.dataset.course:'stadium';render();break;case'course-prev':case'course-next':{const keys=Object.keys(COURSES),i=keys.indexOf(course);course=keys[(i+(a==='course-next'?1:-1)+keys.length)%keys.length];render();break}case'cpu-slower':case'cpu-faster':{const i=CPU_LEVELS.findIndex(([p])=>p===cpuPace),j=clamp(i+(a==='cpu-faster'?1:-1),0,CPU_LEVELS.length-1);cpuPace=CPU_LEVELS[j][0];validateSetup();break}case'home-run':runCat='solo';runEvent='distance';cupRun=null;divisionMatch=false;mode='free';go('run');break;case'training':case'run-home':runCat=null;runEvent=null;cupRun=null;divisionMatch=false;mode='free';go('run');break;case'run-select':runCat='solo';runEvent=null;cupRun=null;divisionMatch=false;placementRun=false;if(mode==='menu')mode='free';chooseEvent(b.dataset.id);break;case'athlete':runCat='solo';runEvent='athlete';render();window.scrollTo({top:0,behavior:'instant'});break;case'athlete-pick':{const id=b.dataset.id;if(id==='shuttle'||id==='yoyo'){fitKind=id;fitResult=null;go('fitness')}else{mode='menu';runEvent=id;safety=settings.safety;render();window.scrollTo({top:0,behavior:'instant'})}break}case'custom-add':customDraft.blocks.push({label:'ブロック'+(customDraft.blocks.length+1),meters:400,reps:3,rest:60});saveCustom();render();break;case'custom-del':if(customDraft.blocks.length>1){customDraft.blocks.splice(+b.dataset.index,1);saveCustom();render()}break;case'custom-start':mode='menu';start('gps');break;case'custom-demo':mode='menu';start('demo');break;case'time-step':timeGoal=clamp(timeGoal+(+b.dataset.step),5,300);render();break;case'time-set':timeGoal=+b.dataset.value;render();break;case'class-race':classMatch=true;teamMatch=null;mode='cpu';cupRun=null;if(!validDistance(distance))distance=5;go('race-setup');break;case'placement':placementRun=true;classMatch=false;runCat='solo';runEvent='distance';mode='goal';if(![1,3,5].includes(+distance))distance=3;safety=settings.safety;page='run';render();window.scrollTo({top:0,behavior:'instant'});break;case'voice-toggle':settings.voice=!settings.voice;saveSettings();if(!settings.voice)voice.stop();else voice.say('音声ガイドをオンにしました。',PRIORITY.coach,{force:true});document.querySelectorAll('[data-action=voice-toggle]').forEach(x=>{x.setAttribute('aria-pressed',settings.voice);x.classList.toggle('is-on',settings.voice);const ic=x.querySelector('.vc-icon');if(ic)ic.textContent=settings.voice?'🔊':'🔇';const lb=x.querySelector('.vc-label');if(lb)lb.textContent=settings.voice?'ON':'OFF';if(x.classList.contains('voice-chip'))x.lastChild.textContent='音声ガイド '+(settings.voice?'ON':'OFF')});break;case'open-record':editId=b.dataset.id;photo=null;photoLoading=false;shareOpen=false;go('detail');break;case'share-open':shareOpen=!shareOpen;render();break;case'division-match':runCat=null;runEvent=null;cupRun=null;divisionMatch=true;mode='cpu';cpuPace=divisionPace();go('race-setup');break;case'demo-slower':case'demo-faster':if(run?.source==='demo'&&!run.finishing){updateLive();if(run){run.demoPace=clamp(run.demoPace+(a==='demo-faster'?-30:30),150,600);updateLive()}}break;case'cpu':mode='cpu';cupRun=null;divisionMatch=false;classMatch=false;teamMatch=null;tournamentRun=null;go('race-setup');break;case'run-cat':runCat=b.dataset.id;runEvent=null;cupRun=null;divisionMatch=false;render();window.scrollTo({top:0,behavior:'instant'});break;case'run-event':chooseEvent(b.dataset.id);break;case'run-back':if(['interval','custom','menu'].includes(runEvent)&&runCat==='solo'){runEvent='athlete';render();window.scrollTo({top:0,behavior:'instant'});break}if(runCat==='cup'&&runEvent==='setup'){runEvent='distance';cupRun=null}else if(runCat==='cup'){runCat=null;runEvent=null;cupRun=null;go('race');break}else{runCat=null;runEvent=null;cupRun=null}render();window.scrollTo({top:0,behavior:'instant'});break;case'menu-reps':menuDraft.reps=clamp(menuDraft.reps+(+b.dataset.step),1,30);render();break;case'menu-meters':menuDraft.meters=+b.dataset.value;render();break;case'menu-rest':menuDraft.rest=+b.dataset.value;render();break;case'menu-save':{const name=($('#menu-name')?.value||'').trim()||menuLabel(menuDraft);const list=[{...menuDraft,name},...savedMenus().filter(x=>x.name!==name)].slice(0,10);try{localStorage.setItem('vilta.menus.v1',JSON.stringify(list));notify('メニューを保存しました。');render()}catch{notify('保存できませんでした。')}break}case'menu-load':{const m=[...savedMenus(),...MENU_PRESETS][+b.dataset.index];if(m){menuDraft={reps:m.reps,meters:m.meters,rest:m.rest};render();window.scrollTo({top:0,behavior:'smooth'})}break}case'menu-del':{const list=savedMenus();list.splice(+b.dataset.index,1);try{localStorage.setItem('vilta.menus.v1',JSON.stringify(list))}catch{}render();break}case'menu-start':mode='menu';start('gps');break;case'menu-demo':mode='menu';start('demo');break;case'pb':mode='pb';cupRun=null;divisionMatch=false;go('race-setup');break;case'distance':distance=+b.dataset.value;$('#dist').value=distance;$('#range').value=distance;validateSetup();break;case'start':start('gps');break;case'demo':start('demo');break;case'pause':if(run&&!run.finishing&&!run.countdown)run.paused?resumeRun():pauseRun();break;case'finish':if(run&&confirm('走行を終了しますか？'))end(!!run.finishing);break;case'abort':if(run&&confirm('この走行を記録せず中断しますか？')){const back=['cpu','pb'].includes(run.mode)?'race-setup':'run';voice.stop();clearWatch();clearInterval(tick);keepAwake(false);tick=null;run=null;go(back)}break;case'map-virtual':case'map-real':{mapMode=a==='map-real'?'real':'virtual';const world=$('.race-world');if(world){let layer=$('#race-map-layer');if(mapMode==='real'&&!layer){world.insertAdjacentHTML('beforeend','<div id="race-map-layer" class="race-map-layer"><div id="live-map" class="live-map"></div><button class="map-recenter" data-action="map-recenter">現在地</button></div>');mountLiveMap();updateLiveMap()}else if(mapMode==='virtual'&&layer){layer.remove();liveMap?.destroy();liveMap=null}}document.querySelectorAll('.hud-map-toggle').forEach(el=>el.classList.toggle('selected',el===b));drawMap();break}case'map-recenter':liveMap?.recenter();b.closest('.map-live')?.classList.remove('map-free');break;case'run-view':runView=b.dataset.id==='virtual'?'virtual':'map';saveRunView();render();break;case'pacer':pacer=b.dataset.id;saveRunView();render();break;case'pacer-pace':pacerPace=clamp(pacerPace+(+b.dataset.step||0),150,720);saveRunView();render();break;case'guide-style':settings.guide.style=b.dataset.id;saveSettings();render();voice.stop();voice.say(commentSample(),PRIORITY.coach,{force:true});break;case'guide-freq':settings.guide.frequency=b.dataset.id;saveSettings();render();break;case'save-run':if(photoLoading)return notify('写真の読込完了までお待ちください。');if(!finished||finished.source!=='gps')return;if(finished.meters<=0)return notify('GPS距離が計測されていません。手入力記録を利用してください。');finished.memo=$('#result-note').value;finished.photo=photo;finished.photoFramed=!!photo&&photoFramed&&photo!==photoRaw;if(finished.tournament?.place){cupState.results[finished.tournament.id]={place:finished.tournament.place,total:finished.tournament.total,seconds:finished.seconds,heat:finished.tournament.heat};cups.saveState(cupState)}const prevBest=finished.target>0?bestFor(records,finished.target):null,prevDiv=divisionFor(records),earned=grantTitles(finished,prevDiv);if(await persist(finished)){shareAchievements(finished,prevBest,prevDiv);if(earned.length)setTimeout(()=>notify('称号「'+earned.map(t=>t.name).join('」「')+'」を獲得しました。'),900);chosen=finished.date;month=new Date(chosen+'T12:00:00');editId=finished.id;finished=null;photo=null;shareOpen=true;go('detail');notify('ランを保存しました。')}break;case'discard-run':if(confirm('保存せずに戻りますか？')){const back=['cpu','pb'].includes(finished?.mode)?'race-setup':'run';finished=null;go(back)}break;case'month-prev':case'month-next':month=new Date(month.getFullYear(),month.getMonth()+(a==='month-prev'?-1:1),1);render();break;case'cal-day':chosen=b.dataset.date;render();break;case'new-memory':go('manual');break;case'detail':editId=b.dataset.id;photo=null;photoLoading=false;go('detail');break;case'edit-manual':page='manual';photo=null;photoLoading=false;render();window.scrollTo(0,0);break;case'update-memory':{if(photoLoading)return notify('写真の読込完了までお待ちください。');const r=records.find(x=>x.id===editId);if(r&&await persist({...r,memo:$('#detail-note').value,photo:photo||r.photo,photoFramed:photo?photoFramed&&photo!==photoRaw:r.photoFramed})){photo=null;photoRaw=null;render();notify('メモリーを更新しました。')}break}case'delete-record':if(confirm('この記録を削除しますか？ 復元できません。')){try{await requestDB('delete',editId);await reload();social.refreshCommunity();go('records');notify('記録を削除しました。')}catch{notify('削除できませんでした。')}}break;case'delete-all':if(confirm('この端末内のすべてのランニング記録・写真・往復走テスト記録を削除しますか？ 復元できません。')){try{await requestDB('clear');await reload();localStorage.removeItem?.('vilta.fitness.v1');fitHistory=[];social.refreshCommunity();render();notify('すべての記録を削除しました。')}catch{notify('削除できませんでした。')}}break;case'my-tab':if(b.dataset.tab==='friends'){feedTab='friends';go('feed');break}myTab=['records','titles','rank','history'].includes(b.dataset.tab)?b.dataset.tab:'records';go('records');break;case'privacy-open':privacyOpen=!privacyOpen;render();break;case'bib-edit':bibEdit=!bibEdit;render();break;case'bib-save':{const n=($('#bib-number')?.value||'').toUpperCase().replace(/[^0-9A-Z]/g,'').slice(0,6),t=($('#bib-text')?.value||'').trim().slice(0,10);settings.bibNumber=n;settings.bibText=t;saveSettings();bibEdit=false;render();notify('ゼッケンを保存しました。');break}case'title-pick':settings.title=b.dataset.name||'';saveSettings();render();break;case'privacy':{const w=b.dataset.who,k=b.dataset.key;if(settings.privacy[w]&&k in settings.privacy[w]){settings.privacy[w][k]=!settings.privacy[w][k];saveSettings();render();if(w==='friends')social.refreshCommunity?.()}break}case'feed-tab':feedTab=b.dataset.tab==='friends'?'friends':'feed';render();break;case'take-photo':{if(photoLoading)break;let shot=null;photoLoading=true;try{shot=await openCamera({notify})}finally{photoLoading=false}if(photoOk(shot)){await setPhoto(shot);b.innerHTML='<span aria-hidden="true">📷</span> 撮り直す'}break}case'frame-existing':{const r=photoTarget();if(r?.photo instanceof Blob){photoFramed=true;await setPhoto(r.photo)}break}case'photo-download':{if(!photo)break;const u=URL.createObjectURL(photo),a2=document.createElement('a');a2.href=u;a2.download='VILTA_'+(photoTarget()?.date||dateKey())+'.jpg';document.body.appendChild(a2);a2.click();a2.remove();setTimeout(()=>URL.revokeObjectURL(u),5000);break}case'photo-share':{if(!photo)break;const f=new File([photo],'VILTA.jpg',{type:'image/jpeg'});try{if(navigator.canShare?.({files:[f]}))await navigator.share({files:[f],text:'VILTA'});else notify('この端末では共有できません。画像を保存してください。')}catch{}break}case'share-run':{const r=records.find(x=>x.id===editId);if(!r)break;if(!social.profile()){notify('コミュニティでプロフィールを作るとシェアできます。');break}const caption=($('#share-caption')?.value||'').trim().slice(0,140),withPhoto=$('#share-photo')?.checked,withRoute=$('#share-route')?.checked;const img=withPhoto?await photoThumb(r):null;const hideTime=!!$('#share-hide-time')?.checked;const ok=await social.publish('run',{hideTime,meters:r.meters,seconds:r.seconds,source:r.source==='manual'?'manual':'gps',title:raceLabel(r),caption,photo:img,route:withRoute?routeThumb(r.points):null});if(ok){shareOpen=false;render();go('feed')}notify(ok?'フィードにシェアしました。':'シェアできませんでした。共有範囲を確認してください。');break}case'voice-test':if(!('speechSynthesis'in window))notify('このブラウザは音声読み上げに対応していません。');else{voice.stop();voice.say(commentSample(),PRIORITY.coach,{force:true})}break;case'team-demo':teamDemo=!teamDemo;render();break;case'coach-demo':{const message=$('#demo-message').value.trim();if(!message)return notify('メッセージを入力してください。');notify('デモ：'+$('#demo-athlete').value+' への送信画面（実際には未送信）');break}}
})
window.addEventListener('beforeunload',e=>{if(fitSession||friends.isRacing()||run||page==='result'&&finished?.source==='gps'){e.preventDefault();e.returnValue=''}})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&fitSession){stopFitness();fitResult=null;render();notify('画面が非表示になったため練習を中断しました。')}if(document.hidden&&run&&run.source==='gps'&&!run.paused){run.status='画面非表示中のGPS精度は保証されません';run.last=null}})
try{db=await openDB();await reload()}catch{dbError=true}if(inviteCode)page='friends';
{const q=typeof location!=='undefined'?new URLSearchParams(location.search):null;for(const kind of ['friend','team']){const code=q?.get(kind);if(code){social.setPending(kind,code);if(kind==='friend'){feedTab='friends';page='feed'}else page='team';try{window.history.replaceState(null,'',location.pathname)}catch{}}}}
render();social.ensure();


