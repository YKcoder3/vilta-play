import {createRoomService,roomStandings,maxHeadStart} from './room-engine.mjs';
import {COURSES,drawRaceFrame,drawRaceMiniMap,trackLap} from './race-scene.mjs';
import {validDistance,clock,pace,checkPoint,gapLabel,kmLabel} from './core.mjs';
import {createTracker} from './gps-track.mjs';
/* Friend-room view. Real server mode and explicitly local single-device demo. */
export function createFriendController({notify=()=>{},go=()=>{},standalone=false,social=null,speech=()=>{},voiceInterval=()=>0}={}){
 const q=(s)=>root?.querySelector(s),E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let root=null,session=null,room=null,received=0,service=null,transport='checking',timer=null,raf=null,busy=false,epoch=0,signature='',viewPhase='',sample=null,inviteTarget=null;
 let draft={name:'',code:'',chat:'',target:'1',course:'stadium',kind:'demo',safe:false};
 let voiceWall=0;
 let gpsTracker=null,gpsWatch=null,gpsReady=false,gpsLast=null,gpsMeters=0,gpsPaused=false,gpsStatus='',gpsFixAt=0,lastFrame=0,lastVoice=0,lastVoiceStart=null;
 const timeNow=()=>room?room.serverNow+Math.max(0,performance.now()-received):Date.now();
 const self=()=>room?.members.find(m=>m.id===session?.selfId);
 const host=()=>room?.hostId===session?.selfId;
 const isRace=()=>room&&['countdown','racing'].includes(room.phase);
 const secureGPS=()=>!standalone&&globalThis.isSecureContext&&!!navigator.geolocation;
 const shortCourse=()=>COURSES[room?.course]?.label||'陸上競技場';
 const stopGPS=()=>{if(gpsWatch!==null){navigator.geolocation?.clearWatch(gpsWatch);gpsWatch=null}gpsLast=null;gpsReady=false;gpsFixAt=0;gpsPaused=false;gpsStatus='';gpsMeters=0;draft.safe=false};
 const escape=()=>{if(!root)return;awake(false);root.closest('#shell')?.classList.remove('friend-playing');document.removeEventListener('visibilitychange',onVisibility);epoch++;clearTimeout(timer);timer=null;if(raf!==null&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(raf);raf=null;stopGPS();session=null;room=null;sample=null;inviteTarget=null;service=null;busy=false;root=null;signature='';viewPhase='';transport='checking';};
 async function request(data){
  if(transport==='local')return service.command(data);
  const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),5000);
  try{const r=await fetch('/api/friends/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:ctl.signal});const result=await r.json();if(!r.ok)throw new Error(result.error||'接続エラー');return result}finally{clearTimeout(tm)}
 }
 function assign(snapshot){
  if(!snapshot?.room)return;
  const prior=room;room=snapshot.room;received=performance.now();
  if(!session&&snapshot.token)session={code:room.code,token:snapshot.token,selfId:snapshot.selfId};
  if(prior&&prior.kind!==room.kind)stopGPS();
  if(prior&&(prior.target!==room.target||prior.course!==room.course||prior.kind!==room.kind)){draft.target=String(room.target/1000);draft.course=room.course;draft.kind=room.kind}
  if(!prior){draft.target=String(room.target/1000);draft.course=room.course;draft.kind=room.kind}
  if(prior&&prior.phase!=='waiting'&&room.phase==='waiting')stopGPS();
  if(room.phase==='finished'||self()?.finishedAt!==null&&self()?.finishedAt!==undefined){if(gpsWatch!==null){navigator.geolocation?.clearWatch(gpsWatch);gpsWatch=null}gpsLast=null}
  if(room.startAt!==lastVoiceStart){lastVoiceStart=room.startAt;lastVoice=0;voiceWall=0;}
  if(room.phase==='finished')social?.recordResult(room,session.selfId,roomStandings(room,session.selfId));
  showUI();const net=q('#friend-network');if(net)net.textContent=room.kind==='demo'?'デモ　15倍速':'GPS試験　周囲優先';
 }
 async function call(action,payload={},silent=false){
  if(busy){if(silent)return false;const queued=epoch;for(let i=0;i<120&&busy&&epoch===queued;i++)await new Promise(r=>setTimeout(r,50));if(busy||epoch!==queued)return false;}busy=true;const generation=epoch;
  try{
   const data=await request({action,...session,...payload});
   if(generation!==epoch)return false;assign(data);return true;
  }catch(e){if(generation===epoch){if(!silent)notify(e.message||'ルームとの接続に失敗しました。');if(action==='state'||action==='progress'){if(q('#friend-network'))q('#friend-network').textContent='再接続中。安全を優先してください。'}}return false}
  finally{if(generation===epoch)busy=false}
 }
 async function poll(){
  if(!root||!session)return;const generation=epoch;
  if(!busy){if(sample&&transport==='local')try{service.command({action:'state',...sample})}catch{}
   if(room?.kind==='gps'&&room.phase==='racing'&&self()&&self().finishedAt===null&&gpsMeters+(self().headStart||0)>self().meters+.001)
     await call('progress',{meters:Math.min(room.target-(self().headStart||0),gpsMeters)},true);
   else await call('state',{},true);
  }
  if(root&&session&&generation===epoch)timer=setTimeout(poll,isRace()?650:1200);
 }
 const bootPoll=()=>{clearTimeout(timer);timer=setTimeout(poll,500)};
 const modeLabel=()=>transport==='server'?'接続済み　プライベートルーム':transport==='local'?'端末内デモ　他の端末とは未接続':'接続を確認中…';
 function startGPS(){
  if(!secureGPS()){notify('GPSはHTTPSまたはlocalhostの対応ブラウザで利用できます。');return}
  if(!draft.safe){notify('安全確認にチェックしてください。');return}
  if(gpsWatch!==null)navigator.geolocation.clearWatch(gpsWatch);
  gpsReady=false;gpsLast=null;gpsPaused=false;gpsStatus='GPS取得中…';updateGPSStatus();
  gpsWatch=navigator.geolocation.watchPosition(pos=>{
   if(!room||room.kind!=='gps'||gpsPaused)return;
   const p={lat:pos.coords.latitude,lon:pos.coords.longitude,accuracy:pos.coords.accuracy,t:pos.timestamp,speed:pos.coords.speed};
   const valid=checkPoint(null,p);if(!valid.ok){gpsStatus=valid.reason;gpsReady=false;gpsLast=null;updateGPSStatus();return}
   gpsReady=true;gpsFixAt=Date.now();gpsStatus='GPS取得済み';
   if(room.startAt&&timeNow()>=room.startAt&&isRace()){
    // Same tracker as solo runs. gpsMeters is the distance actually run (the head start is added by the room).
    if(!gpsLast||!gpsTracker)gpsTracker=createTracker();
    const result=gpsTracker.add(p);
    if(result.ok){const ran=Math.max(0,(self()?.meters||0)-(self()?.headStart||0));gpsMeters=Math.min(room.target,Math.max(gpsMeters,ran)+result.meters);gpsLast=p}
    else gpsStatus=result.reason;
   }else{gpsLast=null;gpsTracker=null}
   updateGPSStatus();
  },err=>{gpsReady=false;gpsLast=null;gpsStatus=err.code===1?'GPSの許可がありません。':'GPS取得に失敗しました。';updateGPSStatus()},{enableHighAccuracy:true,maximumAge:0,timeout:15000})
 }
 function updateGPSStatus(){const status=q('#friend-gps-status');if(status)status.textContent=gpsStatus||'GPSの準備が必要です。';const ready=q('[data-friend=ready]');if(ready&&room?.kind==='gps'&&!self()?.ready)ready.disabled=!(gpsReady&&draft.safe&&Date.now()-gpsFixAt<20000)}
 function button(action,label,cls='',disabled=false){return '<button type="button" data-friend="'+action+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+label+'</button>'}
 function entry(){
  return '<section class="friend-entry"><div class="friend-hero"><h1>フレンドルーム</h1><p>'+ (inviteTarget?'招待先：'+E(inviteTarget.name):'離れた場所から、同じレースへ。')+'</p></div><div class="friend-content"><div class="friend-connection">'+E(modeLabel())+'</div><label class="friend-field" for="friend-name">ニックネーム<input id="friend-name" data-draft="name" maxlength="20" value="'+E(draft.name)+'" '+(social?.profile()?'readonly':'')+' placeholder="名前を入力" autocomplete="nickname"></label>'+button('create','ルームを作成 <span>›</span>','friend-primary',transport==='checking')+'<div class="friend-divider">コードで参加</div><label class="friend-code-entry" for="friend-code"><input id="friend-code" data-draft="code" maxlength="6" value="'+E(draft.code)+'" placeholder="ABC234" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="6桁のルームコード">'+button('join','参加','friend-secondary',transport!=='server')+'</label><p class="friend-note">'+(transport==='local'?'このHTML体験版では実際の通信は行いません。ルーム作成後にデモゲストを追加し、操作を体験できます。':'同じVILTAサーバーを使う相手とコードを共有してください。フレンド登録済みなら直接招待できます。')+'</p></div></section>';
 }
 function inviteControl(){
  if(!host()||!social?.profile()||!social.friends().length)return '';
  const options=social.friends().filter(f=>!room.members.some(m=>m.profileId===f.id));
  if(!options.length||transport==='local'&&sample)return '';
  return '<div class="friend-invite-line"><select id="room-friend-select" aria-label="招待するフレンド">'+options.map(f=>'<option value="'+E(f.id)+'">'+E(f.name)+'</option>').join('')+'</select>'+button('invite',transport==='local'?'デモで招待':'招待','friend-secondary')+'</div>';
 }
 function handicapControl(m){
  const h=m.headStart||0,max=maxHeadStart(room.target);
  if(!host())return h?'<span class="friend-hc-badge">+'+h+' m</span>':'';
  return '<div class="friend-hc" role="group" aria-label="'+E(m.name)+'のハンデ"><button type="button" data-friend="hc" data-id="'+E(m.id)+'" data-step="-50" '+(h<=0?'disabled':'')+' aria-label="ハンデを50m減らす">−</button><b>'+(h?'+'+h+' m':'ハンデなし')+'</b><button type="button" data-friend="hc" data-id="'+E(m.id)+'" data-step="50" '+(h>=max?'disabled':'')+' aria-label="ハンデを50m増やす">＋</button></div>';
 }
 function handicapNote(){
  const any=room.members.some(m=>m.headStart);
  return host()?'<div class="friend-hc-tools">'+button('hc-auto','デモペースからハンデを自動で決める','friend-secondary',room.kind!=='demo')+(any?button('hc-clear','ハンデをリセット','friend-quiet'):'')+'</div><p class="friend-note">ハンデをつけた人は、その距離だけ前からスタートします。速さの違う友達とも最後まで競り合えます。</p>':any?'<p class="friend-note">ハンデがある人はその距離だけ前からスタートします。</p>':'';
 }
 function lobby(){
  const you=self(),online=room.members.filter(m=>m.ready&&m.online).length,all=room.members.length>=2&&online===room.members.length;
  const controls=host()?'<div class="friend-settings"><div class="friend-setting-row"><label for="friend-course">コース</label><select id="friend-course" data-draft="course">'+Object.entries(COURSES).map(([k,c])=>'<option value="'+k+'" '+(draft.course===k?'selected':'')+'>'+E(c.label)+'</option>').join('')+'</select></div><div class="friend-setting-row"><label for="friend-target">距離（km）</label><input id="friend-target" type="text" readonly data-keypad="km" data-max="42.195" data-label="距離（km）" value="'+E(draft.target)+'" data-draft="target"></div><input id="friend-distance-range" type="range" aria-label="距離を調整" min="0.1" max="42.195" step="any" data-draft="target" value="'+E(draft.target)+'"><div class="friend-presets">'+[1,5,10,21.0975,42.195].map(n=>'<button data-friend="preset" data-value="'+n+'">'+(n===21.0975?'ハーフ':n===42.195?'フル':n+'km')+'</button>').join('')+'</div><div class="friend-setting-row"><label for="friend-kind">計測方式</label><select data-draft="kind" id="friend-kind"><option value="demo" '+(draft.kind==='demo'?'selected':'')+'>デモ（15倍速）</option>'+(transport==='server'?'<option value="gps" '+(draft.kind==='gps'?'selected':'')+'>GPS（試験機能）</option>':'')+'</select></div>'+button('configure','設定を反映','friend-secondary friend-wide')+'<p class="friend-note">設定を変更すると全員の準備状態が解除されます。</p></div>':'<div class="friend-setting-row"><span>ホスト設定</span><strong>'+E(shortCourse())+' / '+(room.target/1000)+' km</strong></div>';
  return '<div class="friend-lobby"><div class="friend-lobby-art course-'+room.course+'"><div class="friend-lobby-title"><span class="friend-connection">'+E(modeLabel())+'</span><h1>フレンドルーム</h1><div class="friend-room-code"><span>ルームコード</span><strong>'+E(room.code)+'</strong>'+button('copy','招待リンクをコピー','friend-copy',transport!=='server')+'</div><p>'+E(shortCourse())+'　'+(room.target/1000)+' km　'+(room.kind==='demo'?'デモ':'GPS試験')+'</p></div></div><div class="friend-content">'+inviteControl()+'<div class="friend-section-head"><h2>参加者</h2><span>'+room.members.length+' / 8 人　準備 '+online+'/'+room.members.length+'</span></div><div class="friend-members">'+room.members.map(m=>'<div class="friend-member'+(m.headStart?' has-hc':'')+'"><i style="background:'+m.color+'"></i><b>'+E(m.name)+(m.id===session.selfId?'（自分）':'')+'</b><small>'+(m.id===room.hostId?'ホスト　':'')+(m.online?(m.ready?'準備OK':'待機中'):'未接続')+'</small>'+handicapControl(m)+'</div>').join('')+'</div>'+handicapNote()+(transport==='local'&&!sample?button('sample','デモゲストを追加','friend-secondary friend-wide'):'')+controls+(room.kind==='gps'?'<div class="friend-gps"><label><input type="checkbox" data-draft="safe" '+(draft.safe?'checked':'')+'> 道路・周囲の安全を確認しました。信号や危険な場所では停止します。</label>'+button('gps','GPSの準備','friend-secondary friend-wide',!secureGPS())+'<p id="friend-gps-status" class="friend-note">'+E(gpsStatus||'GPSの準備が必要です。位置座標は送信しません。')+'</p><p class="friend-note">GPS試験は未検証。公式順位や個人記録には反映しません。</p></div>':'<div class="friend-setting-row"><span>自分のデモペース</span><b>'+clock(you?.pace)+' /km</b></div>')+'<div class="friend-join-actions">'+button('ready',you?.ready?'準備を取り消す':'準備OK','friend-secondary',room.kind==='gps'&&!you?.ready&&(!gpsReady||!draft.safe))+ (host()?button('start','全員でスタート <span>›</span>','friend-primary',!all):'<span class="friend-note">ホストの開始を待っています</span>')+'</div><div class="friend-section-head"><h2>ルームチャット</h2><span>待機中のみ</span></div><div class="friend-chat-log" id="friend-chat-log">'+(room.messages.length?room.messages.map(m=>'<div class="friend-message"><small>'+E(m.name)+'</small><p>'+E(m.message)+'</p></div>').join(''):'<p class="friend-note">コースや距離を相談できます。</p>')+'</div><div class="friend-chat-entry"><input maxlength="180" data-draft="chat" value="'+E(draft.chat)+'" aria-label="チャットメッセージ" placeholder="何km走る？">'+button('chat','送信','friend-secondary')+'</div>'+button('leave','退室する','friend-quiet')+'</div></div>';
 }
 function liveRoom(){return '<div class="friend-race"><canvas id="friend-canvas" width="900" height="720" aria-label="フレンド対戦の仮想コース"></canvas><div class="friend-race-vignette"></div><div class="friend-race-head"><div><span>現在順位</span><b id="friend-rank">—</b></div><div><span>GOAL まで</span><strong id="friend-remain">—</strong></div></div><div class="friend-race-course"><b>'+E(shortCourse())+'</b><small id="friend-lap"></small><small>仮想コース</small></div><div class="friend-mini"><canvas id="friend-mini" width="145" height="155" aria-label="コース進捗"></canvas><small>赤：自分</small></div><div id="friend-leaders" class="friend-leaders"></div><div id="friend-race-banner" class="friend-race-banner"></div><div class="friend-console"><span id="friend-network">'+E(room.kind==='demo'?'デモ　15倍速':'GPS試験　周囲優先')+'</span><div class="friend-telemetry"><div><small>TIME</small><b id="friend-time">00:00</b></div><div><small>PACE /km</small><b id="friend-pace">—</b></div><div><small>DISTANCE km</small><b id="friend-meters">0.00</b></div></div>'+(room.kind==='demo'?'<div class="friend-demo-control"><span>デモペース</span>'+button('slower','−','friend-pace-button')+'<b id="friend-demo-pace">—</b>'+button('faster','＋','friend-pace-button')+'</div>':'<p class="friend-note">周囲を優先。操作は安全な場所で停止してから。</p>'+button('pause-gps','計測を一時停止','friend-secondary friend-wide'))+'<div class="friend-join-actions">'+button('leave','中断・退室','friend-secondary')+(host()?button('end','大会終了','friend-secondary'):'')+'</div></div></div>'}
 function resultRoom(){
  const rows=roomStandings(room,session.selfId),you=rows.find(m=>m.id===session.selfId);return '<div class="friend-result"><h1>レース結果</h1><p>'+E(shortCourse())+'　'+room.target/1000+' km　'+(room.kind==='demo'?'デモ':'GPS試験')+'</p><div class="friend-result-position">'+(you?.finished&&!you.withdrawn?you.rank+'<small>位</small>':'未完走')+'</div><div class="friend-result-list">'+rows.map(m=>'<div class="friend-member"><b class="friend-place">'+(m.withdrawn?'—':m.finished?m.rank:'—')+'</b><i style="background:'+m.color+'"></i><b>'+E(m.name)+(m.id===session.selfId?'（自分）':'')+'</b><small>'+ (m.withdrawn?'中断':m.finished?clock(m.seconds):'未完走')+(m.headStart?'　ハンデ +'+m.headStart+' m':'')+'</small></div>').join('')+'</div><p class="friend-note">試験結果です。公式記録・自己ベスト・個人記録には反映しません。</p>'+(host()?button('rematch','もう一度バトル <span>›</span>','friend-primary'):'<p class="friend-note">ホストの再戦設定を待っています。</p>')+button('leave','ルームを退出','friend-secondary friend-wide')+'</div>';
 }
 // Keep the screen on during a race (a locked iPhone stops GPS in the browser).
 let wake=null;
 const awake=async on=>{try{if(on&&!wake&&navigator.wakeLock?.request){wake=await navigator.wakeLock.request('screen');wake.addEventListener?.('release',()=>{wake=null})}else if(!on&&wake){await wake.release();wake=null}}catch{wake=null}};
 function showUI(force=false){
  if(!root)return;root.closest('#shell')?.classList.toggle('friend-playing',!!isRace());awake(!!isRace());
  const phase=room?.phase||'entry',sig=phase==='waiting'?JSON.stringify([room.code,room.hostId,room.course,room.target,room.kind,room.members.map(m=>[m.id,m.ready,m.online,m.pace,m.headStart]),room.messages.map(m=>m.id),!!sample]):phase;
  if(force||sig!==signature){
   const active=root.contains(document.activeElement)?document.activeElement:null,key=active?.dataset?.draft,sel=active?.selectionStart;
   if(viewPhase!==phase&&raf!==null){cancelAnimationFrame(raf);raf=null}
   viewPhase=phase;signature=sig;root.innerHTML=!room?entry():phase==='waiting'?lobby():phase==='finished'?resultRoom():liveRoom();
   if(key){const input=q('[data-draft="'+key+'"]');if(input){input.focus({preventScroll:true});try{input.setSelectionRange(sel,sel)}catch{}}}
   if(phase==='waiting'&&q('#friend-chat-log'))q('#friend-chat-log').scrollTop=q('#friend-chat-log').scrollHeight;
  }
  if(isRace()){updateRace();if(raf===null&&typeof requestAnimationFrame==='function'){const gen=epoch;const frame=t=>{if(gen!==epoch||!root||!isRace()){raf=null;return}if(t-lastFrame>48){lastFrame=t;updateRace()}raf=requestAnimationFrame(frame)};raf=requestAnimationFrame(frame)}}
  if(phase==='waiting')updateGPSStatus();
 }
 function updateRace(){
  if(!root||!room||!isRace())return;
  const t=timeNow(),rows=roomStandings(room,session.selfId,t,true),me=rows.find(r=>r.id===session.selfId);if(!me)return;
  const running=t>=room.startAt,ms=me.finished?me.seconds*1000:Math.max(0,t-room.startAt)*(room.kind==='demo'?15:1),meters=room.kind==='gps'?Math.min(room.target,Math.max(me.meters,gpsMeters+(me.headStart||0))):me.meters;
  const set=(id,val)=>{const node=q('#'+id);if(node)node.textContent=val};
  if(running&&!gpsPaused&&!me.finished&&voiceInterval()>0&&ms/1000>=lastVoice+voiceInterval()&&Date.now()-voiceWall>=20000){
   lastVoice=ms/1000;voiceWall=Date.now();const ahead=rows.find(r=>!r.withdrawn&&r.meters>meters&&r.rank===me.rank-1),gap=ahead?Math.max(0,ahead.meters-meters):0;
   speech('現在 '+me.rank+' 位。ゴールまで '+(Math.max(0,room.target-meters)/1000).toFixed(1)+' キロ。'+(ahead?'前の選手まで '+Math.round(gap)+' メートル。':'')+' 周囲の安全を優先してください。');
  }
  set('friend-rank',me.rank+' / '+rows.length);set('friend-remain',kmLabel(Math.max(0,room.target-meters))+' km');set('friend-time',clock(ms/1000));set('friend-pace',pace(ms/1000,meters).replace(' /km',''));set('friend-meters',kmLabel(meters));set('friend-demo-pace',clock(me.pace)+' /km');
  set('friend-lap',room.course==='stadium'?'周回 '+trackLap(meters,room.target).lap+' / '+trackLap(meters,room.target).total:'');
  set('friend-race-banner',!running?String(Math.max(1,Math.ceil((room.startAt-t)/1000)))+(me.headStart?'　あなたは +'+me.headStart+' m からスタート':''):me.finished?'FINISH! 他の選手を待っています':gpsPaused?'計測一時停止中（大会時間は継続）':'');
  const leaders=q('#friend-leaders');if(leaders)leaders.innerHTML='<div class="friend-leaders-head">順位 / 選手<span>距離差</span></div>'+rows.map(m=>'<div class="friend-rank-row '+(m.id===session.selfId?'self':'')+'"><b>'+E(m.rank??'—')+'</b><i style="background:'+(m.id===session.selfId?'#ff7059':m.color)+'"></i><span title="'+E(m.name)+'">'+E(m.name)+(m.headStart?' <em class="friend-hc-mini">+'+m.headStart+'</em>':'')+(m.finished?' ✓':'')+'</span><strong>'+(m.withdrawn?'中断':m.id===session.selfId?'YOU':gapLabel(m.meters-meters))+'</strong></div>').join('');
  const others=rows.filter(m=>m.id!==session.selfId&&!m.withdrawn).map((m,i)=>({...m,lane:[-2.65,-1.4,1.35,2.65,-.58,.62,3.2][i%7]}));
  const c=q('#friend-canvas'),mini=q('#friend-mini');if(c&&running){drawRaceFrame(c,{meters,target:room.target,rivals:others,course:room.course,time:ms/1000/(room.kind==='demo'?15:1),paused:me.finished||gpsPaused,finishing:me.finished});drawRaceMiniMap(mini,meters/room.target,others,room.course,room.target)}else if(c){drawRaceFrame(c,{meters:0,target:room.target,rivals:others,course:room.course,time:0,paused:true});drawRaceMiniMap(mini,0,others,room.course,room.target)}
 }
 async function addSample(friend=null){if(!session||transport!=='local'||sample)return;try{const joined=service.command({action:'join',name:friend?.name||'デモゲスト',profileId:friend?.id||null,code:session.code});sample={code:session.code,token:joined.token,selfId:joined.selfId};service.command({action:'pace',...sample,pace:330});service.command({action:'ready',...sample,ready:true});assign(service.command({action:'state',...session}));}catch(e){notify(e.message)}}
 async function click(e){
  const d=e.target.closest('[data-friend]')?.dataset;if(!d)return;const a=d.friend;
  if(a==='create'||a==='join'){if(!draft.name.trim()){notify('ニックネームを入力してください。');return}if(a==='join'&&transport!=='server'){notify('他端末と対戦するにはVILTAサーバーが必要です。');return}const profile=social?.profile();const extra=profile?(transport==='server'?{profileToken:social.token()}:{profileId:profile.id}):{};
   if(await call(a,{name:profile?.name||draft.name,code:draft.code,...extra})){bootPoll();if(a==='create'&&inviteTarget){const target=inviteTarget;inviteTarget=null;if(transport==='local')await addSample(target);else if(await social.sendInvite(target.id,session))notify(target.name+' にレース招待を送りました。')}}return}
  if(a==='sample'){await addSample();return}
  if(a==='invite'&&room?.phase==='waiting'&&host()){const id=q('#room-friend-select')?.value;const p=social?.friends().find(f=>f.id===id);if(p){if(transport==='local')await addSample(p);else if(await social.sendInvite(id,session))notify(p.name+' にレース招待を送りました。')}return}
  if(!room||!session)return;
  if(a==='hc'){const m=room.members.find(x=>x.id===d.id);if(!m)return;const max=maxHeadStart(room.target),v=Math.max(0,Math.min(max,(m.headStart||0)+Number(d.step)));await call('handicap',{id:m.id,meters:v});return}
  if(a==='hc-clear'){for(const m of room.members)if(m.headStart)await call('handicap',{id:m.id,meters:0});return}
  if(a==='hc-auto'){const fast=Math.min(...room.members.map(m=>m.pace)),max=maxHeadStart(room.target);for(const m of room.members){const v=Math.min(max,Math.round(room.target*(1-fast/m.pace)/10)*10);if(v!==(m.headStart||0))await call('handicap',{id:m.id,meters:v})}notify('デモペースの差から、同じくらいにゴールできるハンデにしました。');return}
  if(a==='preset'){draft.target=d.value;if(q('#friend-target'))q('#friend-target').value=d.value;if(q('#friend-distance-range'))q('#friend-distance-range').value=d.value;return}
  if(a==='configure'){if(!validDistance(draft.target)){notify('0.1〜42.195kmの距離を入力してください。');return}if(await call('configure',{target:Number(draft.target)*1000,course:draft.course,kind:draft.kind})){if(sample)try{service.command({action:'ready',...sample,ready:true});assign(service.command({action:'state',...session}))}catch{}}return}
  if(a==='ready'){if(room.kind==='gps'&&!self()?.ready&&(!gpsReady||!draft.safe||Date.now()-gpsFixAt>20000)){notify('GPS取得と安全確認をお願いします。');return}if(sample&&transport==='local')try{service.command({action:'ready',...sample,ready:true})}catch{}await call('ready',{ready:!self()?.ready});return}
  if(a==='chat'){const message=draft.chat;if(await call('chat',{message})){draft.chat='';const input=q('[data-draft=chat]');if(input)input.value=''}return}
  if(a==='copy'){const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('room',room.code);try{await navigator.clipboard.writeText(url.href);notify('招待リンクをコピーしました。')}catch{notify('ルームコード '+room.code+' を相手に共有してください。')}return}
  if(a==='gps'){startGPS();return}
  if(a==='pause-gps'){gpsPaused=!gpsPaused;gpsLast=null;const b=q('[data-friend=pause-gps]');if(b)b.textContent=gpsPaused?'計測を再開':'計測を一時停止';return}
  if(a==='start'){await call('start');return}
  if(a==='slower'||a==='faster'){await call('pace',{pace:Math.max(150,Math.min(600,(self()?.pace||315)+(a==='slower'?15:-15)))});return}
  if(a==='end'){if(confirm('大会を終了しますか？未完走の選手は未完走として表示します。'))await call('end');return}
  if(a==='rematch'){if(await call('rematch')){if(sample)try{service.command({action:'ready',...sample,ready:true});assign(service.command({action:'state',...session}))}catch{}}return}
  if(a==='leave'){leavePage(true);if(!root)go('race');return}
 }
 function leavePage(ask=true){
  if(!root)return true;
  if(session&&ask&&!confirm(isRace()?'走行を中断し、ルームを退出しますか？':'ルームを退出しますか？'))return false;
  if(session){const s={...session},local=transport==='local',svc=service;if(local)try{svc.command({action:'leave',...s})}catch{}else request({action:'leave',...s}).catch(()=>{})}
  escape();return true;
 }
 const onVisibility=()=>{if(document.hidden){gpsLast=null;gpsReady=false;gpsFixAt=0;gpsStatus='画面非表示中のGPS精度は保証されません';updateGPSStatus()}};
 async function mount(node,invite=''){
  root=node;document.addEventListener('visibilitychange',onVisibility);epoch++;const gen=epoch;draft.code=invite?String(invite).toUpperCase().slice(0,6):draft.code;signature='';viewPhase='';transport='checking';
  root.addEventListener('click',click);
  const onDraft=e=>{const el=e.target,k=el.dataset.draft;if(!k)return;draft[k]=el.type==='checkbox'?el.checked:el.value;if(el.id==='friend-distance-range'){draft.target=Number(el.value)>42.18?'42.195':String(Math.max(.1,Math.round(Number(el.value)*100)/100));if(q('#friend-target'))q('#friend-target').value=draft.target}else if(el.id==='friend-target'&&validDistance(draft.target)&&q('#friend-distance-range'))q('#friend-distance-range').value=draft.target;if(k==='safe'){updateGPSStatus();if(!draft.safe&&self()?.ready&&room?.kind==='gps')call('ready',{ready:false})}};
  root.addEventListener('input',onDraft);root.addEventListener('change',onDraft);
  showUI(true);
  if(social){await social.ensure();if(gen!==epoch)return;if(social.profile())draft.name=social.profile().name;inviteTarget=social.consumeTarget();}
  if(!standalone&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol)){try{const c=new AbortController(),tm=setTimeout(()=>c.abort(),2500);const r=await fetch('/api/friends/health',{signal:c.signal});clearTimeout(tm);if(r.ok&&(await r.json()).available===true)transport='server'}catch{}}
  if(gen!==epoch)return;
  if(transport!=='server'){transport='local';service=createRoomService()}
  showUI(true);
 }
 return {mount,leavePage,isActive:()=>!!session,isRacing:()=>!!isRace(),markup:()=>'<section id="friend-root" class="friend-root"></section>'};
}
