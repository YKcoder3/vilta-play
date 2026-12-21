import {demoPosition} from './map.mjs';
import {createSocialService} from './social-engine.mjs';
import {COURSES} from './race-scene.mjs';
import {clock,dateKey} from './core.mjs';
import {createCommunityUI,COMMUNITY_TABS} from './community-ui.mjs';
/* Friend directory: device profile, mutually approved connections, room invitations.
   Demo and server profiles/history are deliberately separate. */
export function createSocialController({getTitles=()=>[],runCup=()=>{},openCups=()=>{},openFriends=()=>{},standalone=false,notify=()=>{},openRoom=()=>{},onChange=()=>{},getStats=()=>null,getRecords=()=>[],onCommunity=()=>{}}={}){
 const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k)||'null')??f}catch{return f}};
 const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
 const key=k=>'vilta.social.v1.'+transport+'.'+k;
 let root=null,transport='checking',service=null,token=null,snapshot=null,init=null,error='',timer=null,busy=false,generation=0,profileName='',friendCode='',tab='friends',target=null,joinCode='',sampleCodes=[];
 let history=[],section=null,pending=null;
 const profile=()=>snapshot?.profile||null;
 const friends=()=>snapshot?.friends||[];
 const incoming=()=>snapshot?.incoming||[];
 const invitations=()=>snapshot?.invites||[];
 const mode=()=>transport;
 const demo=()=>transport==='local';
 const count=()=>incoming().length+invitations().length;
 function storeHistory(){if(!write(key('history'),history))notify('対戦履歴をこの端末に保存できませんでした。')}
 async function api(data){
  if(demo())return service.command(data);
  const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),5000);
  try{const r=await fetch('/api/social/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:ctl.signal});const x=await r.json();if(!r.ok){const er=new Error(x.error||'接続できません');er.status=r.status;throw er}return x}finally{clearTimeout(tm)}
 }
 const community=createCommunityUI({runCup,openCups,E,call:data=>api({token,...data}),notify,getStats,getRecords,getTitles,redraw:()=>draw(),onUpdate:()=>onCommunity()});
 const isCommunityTab=t=>COMMUNITY_TABS.some(([id])=>id===t);
 function acceptData(x){snapshot=x;if(x.token){token=x.token;if(!write(key('token'),token))notify('プロフィールを端末に保存できませんでした。')}error='';onChange();draw()}
 async function request(action,params={},silent=false){
  if(busy)return false;busy=true;
  try{acceptData(await api({action,token,...params}));return true}
  catch(e){error=e.message||'接続できません。';if(!silent)notify(error);draw();return false}
  finally{busy=false}
 }
 async function ensure(){
  if(init)return init;
  init=(async()=>{
   if(!standalone&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol)){try{const c=new AbortController(),tm=setTimeout(()=>c.abort(),2500);const r=await fetch('/api/friends/health',{signal:c.signal});clearTimeout(tm);if(r.ok&&(await r.json()).social===true)transport='server'}catch{}}
   if(transport!=='server'){transport='local';service=createSocialService({initial:read(key('directory'),[]),persist:rows=>write(key('directory'),rows)});}
   token=read(key('token'),null);history=read(key('history'),[]);
   if(token)await request('state',{},true);if(profile()){community.refresh();processPending()}if(transport==='server')setInterval(()=>{if(profile()&&!document.hidden&&!busy&&(!root||!root.contains(document.activeElement)))request('state',{},true)},12000);onChange();draw();
  })();return init;
 }
 async function register(name){
  if(!name.trim()){notify('ニックネームを入力してください。');return}
  if(!await request('register',{name}))return;
  if(demo()){
   // Explicit fictional examples, seeded only at first registration.
   const previous=service.dump().filter(p=>p.id!==profile().id&&['HARU（デモ）','SORA（デモ）','REN（デモ）'].includes(p.name));
   const samples=previous.length===3?previous.map(p=>({profile:p,token:p.token})):['HARU（デモ）','SORA（デモ）','REN（デモ）'].map(n=>service.command({action:'register',name:n}));
   sampleCodes=samples.map(x=>({name:x.profile.name,code:x.profile.code}));
   for(const [i,x] of samples.entries()){
    try{service.command({action:'request',token:x.token,code:profile().code});if(i<1)service.command({action:'accept',token,id:x.profile.id})}catch{}
   }
   write(key('sampleCodes'),sampleCodes);if(previous.length!==3)seedDemoCommunity(samples);await request('state',{},true);
  }
  community.reset();await community.refresh();processPending();
 }
 // Fictional demo activity so the feed, rankings and cups can be tried without other people. Local demo only.
 function seedDemoCommunity(samples){
  const [haru,sora,ren]=samples,day=dateKey();
  const run=(x,action,params={})=>{try{return service.command({token:x.token,action,...params})}catch{return null}};
  const stats=(week,total,runs,pbs,shuttle,yoyo,division)=>({weekMeters:week,weekRuns:4,totalMeters:total,totalRuns:runs,pbs,shuttle,yoyo,division});
  run(haru,'sync',{stats:stats(18400,412000,61,{1000:235,5000:1300,10000:2770},96,1240,'c7')});
  run(sora,'sync',{stats:stats(9200,128000,22,{1000:280,5000:1590},74,0,'c5')});
  run(ren,'sync',{stats:stats(25000,880000,140,{5000:1190,10000:2490,21097.5:5580},0,1600,'c7')});
  run(sora,'post',{type:'division_up',data:{division:'c5'}});
  run(ren,'post',{type:'yoyo',data:{meters:1600}});
  run(haru,'post',{type:'shuttle',data:{count:96}});
  run(sora,'post',{type:'pb',data:{meters:5000,seconds:1590}});
  run(haru,'post',{type:'cpu_win',data:{level:'上級',meters:5000,seconds:1300}});
  const team=run(haru,'team_create',{name:'VILTA RC（デモ）'})?.teams?.[0];
  if(team){run(sora,'team_join',{code:team.code});run(ren,'team_join',{code:team.code});try{service.command({token,action:'team_join',code:team.code})}catch{}}
  const loop=Array.from({length:60},(_,i)=>{const p=demoPosition(i*5000/59);return [+p.lat.toFixed(5),+p.lon.toFixed(5)]});
  const river=Array.from({length:50},(_,i)=>{const t=i<25?i/24:(49-i)/24;return [+(35.6005+t*.035+Math.sin(t*9)*.0012).toFixed(5),+(139.6520+t*.042+Math.cos(t*7)*.0015).toFixed(5)]});
  run(ren,'post',{type:'run',data:{meters:10020,seconds:2552,source:'gps',title:'朝の河川敷ラン',caption:'向かい風きつかったけど後半上げられた',route:river}});
  run(haru,'post',{type:'run',data:{meters:5010,seconds:1338,source:'gps',title:'CPU大会 上級クラス（1位）',caption:'皇居1周。ラスト1kmで3人抜き！',route:loop}});
 }
 function rows(list){return list.map(p=>'<div class="social-person"><div class="social-monogram" aria-hidden="true">'+E(Array.from(p.name)[0]||'?')+'</div><div class="social-person-text"><button class="cm-name" data-social="c-profile" data-id="'+E(p.id)+'">'+E(p.name)+'</button><small><i class="'+(p.online?'online':'')+'"></i>'+ (demo()?'デモフレンド':p.online?'オンライン':'オフライン')+'</small></div><button class="social-action" data-social="race" data-id="'+E(p.id)+'">対戦</button><button class="social-more" data-social="remove" data-id="'+E(p.id)+'" aria-label="'+E(p.name)+'をフレンドから削除">×</button></div>').join('')}
 function historyContent(){
  const rows=history.slice().sort((a,b)=>b.at-a.at);
  const stats=friends().map(f=>{const races=rows.filter(r=>r.kind==='gps'&&r.you.finished&&r.opponents.some(x=>x.profileId===f.id&&x.finished));let win=0,loss=0,draw=0;for(const r of races){const rival=r.opponents.find(x=>x.profileId===f.id);if(r.you.seconds<rival.seconds)win++;else if(r.you.seconds>rival.seconds)loss++;else draw++}return {...f,win,loss,draw,total:races.length}}).sort((a,b)=>b.win-a.win||a.loss-b.loss);
  return '<h2 class="social-h2">フレンド対戦成績</h2><p class="friend-note">GPS試験の両者完走した対戦のみ。デモは勝敗集計から除外。</p>'+ (stats.length?stats.map(s=>'<div class="social-stat"><b>'+E(s.name)+'</b><span>'+s.win+'勝 '+s.loss+'敗 '+s.draw+'分</span></div>').join(''):'<p class="friend-note">フレンドを登録すると表示されます。</p>')+'<h2 class="social-h2">対戦履歴</h2>'+ (rows.length?rows.map(r=>'<div class="social-history"><div><b>'+E(COURSES[r.course]?.label||'レース')+'　'+r.target/1000+' km</b><small>'+new Date(r.at).toLocaleDateString('ja-JP')+'　'+(r.kind==='demo'?'デモ':'GPS試験')+'　'+E(r.opponents.map(x=>x.name).join('、'))+'</small></div><div><strong>'+(r.you.finished?r.you.rank+'位':'未完走')+'</strong><small>'+(r.you.finished?clock(r.you.seconds):'—')+'</small></div></div>').join(''):'<p class="friend-note">対戦すると結果がここに残ります。</p>')+'<p class="friend-note">履歴はこの端末内に保存します。公式記録には反映しません。</p>';
 }
 const inviteURL=(kind,code)=>{const u=new URL(typeof location!=='undefined'?location.href:'https://ykcoder3.github.io/vilta-play/');u.search='';u.hash='';u.searchParams.set(kind,code);return u.href};
 async function shareLink(kind,code,label){
  const url=inviteURL(kind,code),text=label+'\n'+url;
  try{if(navigator.share){await navigator.share({title:'VILTA',text:label,url});return}}catch(e){if(e?.name==='AbortError')return}
  try{await navigator.clipboard.writeText(text);notify('招待リンクをコピーしました。LINEなどに貼り付けて送れます。')}catch{notify(url)}
 }
 // Invite links (?friend= / ?team= / ?cup=) are applied once a profile exists.
 async function processPending(){
  if(!pending||!profile())return;const {kind,code}=pending;pending=null;
  if(kind==='friend'){if(code===profile().code)return;if(friends().some(f=>f.code===code))return;if(await request('request',{code}))notify('フレンド申請を送りました。承認されるとフレンドになります。')}
  else if(kind==='team'){if(await community.join('team',code))notify('チームに参加しました。')}
  else if(kind==='cup'){if(await community.join('cup',code))notify('大会にエントリーしました。')}
 }
 function registerCard(){
  return '<div class="cm-start"><label for="nickname-input">ニックネーム</label><div class="social-add"><input id="nickname-input" data-social-input="name" maxlength="20" value="'+E(profileName)+'" placeholder="名前を入力" aria-label="ニックネーム"><button class="friend-primary cm-start-btn" data-social="register">はじめる</button></div>'+(demo()?'<p class="friend-note">体験版・架空のフレンドとチーム</p>':'')+(error?'<p class="friend-note">'+E(error)+'</p>':'')+'</div>';
 }
 function friendsContent(){
  const p=profile(),ic=incoming(),iv=invitations(),out=snapshot.outgoing,examples=demo()?(sampleCodes.length?sampleCodes:read(key('sampleCodes'),[])):[];
  return '<div class="cm-me"><div><small>フレンドコード</small><strong>'+E(p.code)+'</strong></div><button class="friend-primary cm-invite" data-social="c-invite" data-kind="friend" data-id="'+E(p.code)+'">招待リンクを送る</button></div>'+
   (iv.length?'<h2 class="social-h2">レース招待 <span>'+iv.length+'</span></h2>'+iv.map(i=>'<div class="social-person"><div class="social-person-text"><b>'+E(i.from.name)+'</b><small>ルーム '+E(i.code)+'</small></div><button class="social-action" data-social="join" data-id="'+E(i.id)+'">参加</button><button class="social-more" data-social="dismiss" data-id="'+E(i.id)+'" aria-label="招待を閉じる">×</button></div>').join(''):'')+
   (ic.length?'<h2 class="social-h2">フレンド申請 <span>'+ic.length+'</span></h2>'+ic.map(f=>'<div class="social-person"><div class="social-person-text"><b>'+E(f.name)+'</b></div><button class="social-action" data-social="accept" data-id="'+E(f.id)+'">承認</button><button class="social-more" data-social="decline" data-id="'+E(f.id)+'" aria-label="申請を拒否">×</button></div>').join(''):'')+
   '<h2 class="social-h2">フレンド <span>'+friends().length+'</span></h2>'+(friends().length?rows(friends()):'<p class="friend-note">招待リンクを送ると、相手が開くだけで申請が届きます。</p>')+
   '<div class="social-add"><input data-social-input="code" maxlength="9" aria-label="フレンドコード" placeholder="コードで追加" value="'+E(friendCode)+'"><button class="friend-secondary" data-social="request">申請</button></div>'+
   (examples.length?'<p class="friend-note">体験用コード '+examples.map(x=>E(x.name)+' '+E(x.code)).join(' / ')+'</p>':'')+
   (out.length?'<h2 class="social-h2">承認待ち</h2>'+out.map(f=>'<div class="social-person"><b class="social-person-text">'+E(f.name)+'</b><button class="social-action" data-social="cancel" data-id="'+E(f.id)+'">取消</button></div>').join(''):'')+
   '<button class="cm-row-link" data-social="c-profile" data-id="'+E(p.id)+'"><span>公開範囲・プロフィール</span><span>›</span></button>';
 }
 function friendStrip(){
  const list=friends(),p=profile();
  return '<div class="home-block"><div class="home-block-head"><h2>フレンド <span>'+list.length+'</span></h2><button class="text-action" data-social="c-open-friends">すべて見る</button></div><div class="friend-strip">'+list.slice(0,12).map(f=>'<button class="fs-item" data-social="c-profile" data-id="'+E(f.id)+'"><span class="cm-avatar">'+E(Array.from(f.name)[0]||'?')+'</span><small>'+E(f.name)+'</small></button>').join('')+'<button class="fs-item fs-add" data-social="c-invite" data-kind="friend" data-id="'+E(p.code)+'"><span class="cm-avatar">＋</span><small>招待する</small></button></div></div>';
 }
 function sectionContent(){
  if(community.viewing())return community.render('feed');
  if(section==='friends')return friendsContent();
  if(section==='history')return historyContent();
  if(section==='teams'&&tab==='rank')return '<button class="race-back" data-social="tab" data-id="teams">‹ チーム一覧</button>'+community.render('rank');
  if(section==='feed'){const n=incoming().length+invitations().length;return friendStrip()+(n?'<button class="cm-row-link cm-alert" data-social="c-open-friends"><span>フレンド申請・招待が '+n+' 件あります</span><span>›</span></button>':'')+community.render('feed')}
  return community.render(section);
 }
 function restoreFocus(fn){const active=root.contains(document.activeElement)?document.activeElement:null,keyName=active?.dataset?.socialInput,sel=active?.selectionStart;fn();if(keyName){const n=root.querySelector('[data-social-input="'+keyName+'"]');if(n){n.focus({preventScroll:true});try{n.setSelectionRange(sel,sel)}catch{}}}}
 function draw(){
  if(!root)return;
  if(section){const html=transport==='checking'?'<p class="friend-note">読み込み中…</p>':!profile()?registerCard():sectionContent();restoreFocus(()=>{root.innerHTML='<div class="social-body cm-embed">'+html+'</div>'});return}
  const outer='<div class="social-hero"><h1>コミュニティ</h1><p>'+ (transport==='checking'?'接続を確認中…':demo()?'端末内デモ　架空のフレンドのみ':'プライベート開発環境')+'</p></div><div class="social-body">';
  let html;
  if(transport==='checking')html='<p class="friend-note">接続を確認しています。</p>';
  else if(!profile())html='<h2 class="social-h2">プロフィールを作る</h2><label class="friend-field">ニックネーム<input data-social-input="name" maxlength="20" value="'+E(profileName)+'" placeholder="名前を入力"></label><button class="friend-primary" data-social="register">プロフィールを登録 <span>›</span></button><p class="friend-note">'+(demo()?'デモの申請・招待・対戦履歴を試せます。':'この端末でのみ使えるプロフィールです。位置情報は公開しません。')+'</p>'+(error?'<p class="friend-note">'+E(error)+'</p>':'');
  else{
   const p=profile();const ic=incoming(),iv=invitations(),out=snapshot.outgoing;
   const requests=ic.length?'<h2 class="social-h2">届いたフレンド申請 <span>'+ic.length+'</span></h2>'+ic.map(f=>'<div class="social-person"><div class="social-person-text"><b>'+E(f.name)+'</b><small>承認するとフレンドになります</small></div><button class="social-action" data-social="accept" data-id="'+E(f.id)+'">承認</button><button class="social-more" data-social="decline" data-id="'+E(f.id)+'" aria-label="申請を拒否">×</button></div>').join(''):'';
   const invites=iv.length?'<h2 class="social-h2">レース招待 <span>'+iv.length+'</span></h2>'+iv.map(i=>'<div class="social-person"><div class="social-person-text"><b>'+E(i.from.name)+'</b><small>ルーム '+E(i.code)+'</small></div><button class="social-action" data-social="join" data-id="'+E(i.id)+'">参加</button><button class="social-more" data-social="dismiss" data-id="'+E(i.id)+'" aria-label="招待を閉じる">×</button></div>').join(''):'';
   const examples=demo()?(sampleCodes.length?sampleCodes:read(key('sampleCodes'),[])):[];
   html='<div class="social-profile"><div><b>'+E(p.name)+'</b><small>マイフレンドコード</small><strong>'+E(p.code)+'</strong></div><div class="cm-profile-actions"><button class="friend-secondary" data-social="copy">コピー</button><button class="friend-secondary" data-social="c-profile" data-id="'+E(p.id)+'">マイページ</button></div></div><div class="social-tabs cm-tabs">'+[...COMMUNITY_TABS,['friends','フレンド '+friends().length+(ic.length?' ●':'')],['history','戦績']].map(([id,label])=>'<button data-social="tab" data-id="'+id+'" aria-pressed="'+(tab===id)+'">'+label+'</button>').join('')+'</div>'+(tab==='friends'?invites+requests+'<h2 class="social-h2">フレンド一覧</h2>'+(friends().length?rows(friends()):'<p class="friend-note">コードで友達を追加できます。</p>')+'<h2 class="social-h2">フレンド追加</h2><div class="social-add"><input data-social-input="code" maxlength="9" aria-label="フレンドコード" placeholder="8文字のコード" value="'+E(friendCode)+'"><button class="friend-secondary" data-social="request">申請</button></div>'+(examples.length?'<p class="friend-note">体験用コード：'+examples.map(x=>E(x.name)+' '+E(x.code)).join(' / ')+'</p>':'')+(out.length?'<h2 class="social-h2">承認待ち</h2>'+out.map(f=>'<div class="social-person"><b class="social-person-text">'+E(f.name)+'</b><button class="social-action" data-social="cancel" data-id="'+E(f.id)+'">取消</button></div>').join(''):'')+'<button class="friend-secondary friend-wide" data-social="room">ルームを作成・コードで参加</button>':tab==='history'?historyContent():community.render(tab));
  }
  const active=root.contains(document.activeElement)?document.activeElement:null,keyName=active?.dataset?.socialInput,sel=active?.selectionStart;
  root.innerHTML=outer+html+'</div>';if(keyName){const n=root.querySelector('[data-social-input="'+keyName+'"]');if(n){n.focus({preventScroll:true});try{n.setSelectionRange(sel,sel)}catch{}}}
 }
 async function click(e){
  const d=e.target.closest('[data-social]')?.dataset;if(!d)return;const a=d.social;
  if(a==='register'){await register(profileName);return}
  if(a==='tab'){tab=d.id;community.close();draw();if(isCommunityTab(tab)&&profile())community.refresh();return}
  if(a==='c-invite'){const kind=d.kind||'friend';await shareLink(kind,d.id,kind==='friend'?profile().name+'さんからVILTAのフレンド招待':kind==='team'?'VILTAのチーム「'+(d.label||'')+'」への招待':'VILTAの大会「'+(d.label||'')+'」へのエントリー招待');return}
  if(a==='c-open-friends'){openFriends();return}
  if(a.startsWith('c-')){if(a==='c-profile'&&!isCommunityTab(tab))tab='feed';await community.click(d,{switchTab:t=>{tab=t;community.close();draw()}});return}
  if(a==='copy'){try{await navigator.clipboard.writeText(profile().code);notify('フレンドコードをコピーしました。')}catch{notify('フレンドコード：'+profile().code)}return}
  if(a==='request'){const code=friendCode;if(await request('request',{code})){friendCode='';if(demo()){
    const p=service.dump().find(x=>x.code===code.toUpperCase().replace(/[^A-Z2-9]/g,''));
    if(p&&p.name.endsWith('（デモ）')){try{service.command({action:'accept',token:p.token,id:profile().id});await request('state',{},true)}catch{}}
   }draw()}return}
  if(a==='race'){target=friends().find(f=>f.id===d.id)||null;openRoom();return}
  if(a==='room'){target=null;openRoom();return}
  if(a==='join'){const i=invitations().find(x=>x.id===d.id);if(!i)return;joinCode=i.code;await request('dismiss',{id:i.id});openRoom();return}
  if(a==='remove'&&!confirm('このフレンドを解除しますか？'))return;
  if(['accept','decline','cancel','remove','dismiss'].includes(a))await request(a,{id:d.id});
 }
 async function mount(node,opts={}){root=node;section=opts.section||null;if(section){tab=section;community.close()}const gen=++generation;root.addEventListener('click',click);const onInput=e=>{const k=e.target.dataset?.socialInput;if(!k)return;if(k==='name')profileName=e.target.value;else if(k==='code')friendCode=e.target.value;else community.input(k,e.target.type==='checkbox'?e.target.checked:e.target.value)};root.addEventListener('input',onInput);root.addEventListener('change',onInput);draw();await ensure();if(gen!==generation)return;if(profile()){await request('state',{},true);community.refresh()}let polls=0;const poll=async()=>{if(gen!==generation||!root)return;if(profile()&&!busy&&!root.contains(document.activeElement)){await request('state',{},true);if((isCommunityTab(tab)||['feed','cups','teams','rank'].includes(section))&&++polls%3===0&&!community.viewing())community.refresh()}if(gen===generation&&root)timer=setTimeout(poll,3500)};timer=setTimeout(poll,3500)}
 function unmount(){generation++;clearTimeout(timer);root=null;}
 async function sendInvite(id,session){if(!profile()||demo())return false;return request('invite',{id,code:session.code,roomToken:session.token})}
 function recordResult(room,selfId,rows){
  if(!room?.startAt)return;
  const you=rows.find(x=>x.id===selfId);if(!you)return;
  const id=room.code+':'+room.startAt;if(history.some(x=>x.id===id))return;
  const clean=x=>({name:x.name,profileId:x.profileId||null,rank:x.rank,finished:x.finished&&!x.withdrawn,seconds:x.seconds});
  history=[{id,at:room.startAt,kind:room.kind,target:room.target,course:room.course,you:clean(you),opponents:rows.filter(x=>x.id!==selfId).map(clean)},...history].slice(0,100);storeHistory();onChange();
 }
 return {setPending:(kind,code)=>{pending={kind,code:String(code||'').toUpperCase().replace(/[^A-Z2-9]/g,'')};if(profile())processPending()},publish:(type,data)=>profile()?community.publish(type,data):Promise.resolve(false),refreshCommunity:()=>{if(profile())return community.refresh()},feedPreview:()=>community.feedPreview(),setTab:t=>{tab=t;community.close();draw()},ensure,mount,unmount,profile,friends,count,mode,sendInvite,recordResult,token:()=>token,target:()=>target,consumeTarget:()=>{const t=target;target=null;return t},consumeJoin:()=>{const c=joinCode;joinCode='';return c},markup:()=>'<section id="social-root" class="friend-root social-root"></section>'};
}

