/* VILTA private-room prototype. Only cumulative distance (not coordinates) is
   accepted from GPS clients. Demo movement/timing is simulated on this service. */
const ROOM_COURSES=['stadium','hakone','coast','forest','city'];
const ROOM_COLORS=['#77d6e8','#efc870','#a6dc88','#c5a2f6','#72b4f3','#f4ad98','#eadbc4','#93d4c1'];
const ROOM_CODE_CHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roomClamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const roomText=(v,n)=>typeof v==='string'?Array.from(v.trim().replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'')).slice(0,n).join(''):'';
const roomRandom=n=>{const a=new Uint8Array(n);globalThis.crypto.getRandomValues(a);return a};
const roomToken=()=>Array.from(roomRandom(24),x=>x.toString(16).padStart(2,'0')).join('');
const roomCode=()=>Array.from(roomRandom(6),x=>ROOM_CODE_CHARS[x&31]).join('');
export class RoomError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(message,status)=>{throw new RoomError(message,status)};
export const maxHeadStart=target=>Math.max(0,Math.min(5000,Math.floor((target-100)/10)*10));
export function createRoomService({now=()=>Date.now(),maxRooms=500,maxMembers=8,idleMs=2*60*60*1000}={}){
 const rooms=new Map();
 function sweep(){const t=now();for(const [id,r] of rooms){if(t-r.touchedAt>idleMs||t-r.createdAt>24*60*60*1000)rooms.delete(id)}}
 function member(name,r,profileId=null){const index=r.members.length;return {id:roomToken().slice(0,12),token:roomToken(),name,profileId,ready:false,pace:315,headStart:0,meters:0,finishedAt:null,withdrawn:false,color:ROOM_COLORS[index],lastSeen:now(),progressAt:null,lastChat:0}}
 function update(r,t=now()){
  if(r.phase==='countdown'&&t>=r.startAt){r.phase='racing';r.lastTick=r.startAt}
  if(r.phase==='racing'){
   const dt=Math.max(0,t-r.lastTick);
   if(r.kind==='demo'&&dt>0)for(const m of r.members){if(m.withdrawn||m.finishedAt!==null)continue;const rate=15*1000/m.pace/1000,increment=dt*rate,remaining=r.target-m.meters;if(increment>=remaining){m.finishedAt=r.lastTick+remaining/rate;m.meters=r.target}else m.meters+=increment;}
   r.lastTick=t;
   if(r.members.every(m=>m.withdrawn||m.finishedAt!==null)){r.phase='finished';r.finishedAt=t}
  }
 }
 function snapshot(r,user){const t=now();update(r,t);return {room:{code:r.code,hostId:r.hostId,course:r.course,target:r.target,kind:r.kind,phase:r.phase,startAt:r.startAt,serverNow:t,messages:r.messages.map(x=>({...x})),members:r.members.map(m=>({id:m.id,name:m.name,profileId:m.profileId,ready:m.ready,pace:m.pace,headStart:m.headStart||0,meters:m.meters,finishedAt:m.finishedAt,withdrawn:m.withdrawn,color:m.color,online:t-m.lastSeen<20000}))},selfId:user.id}}
 function get(code){sweep();const r=rooms.get(String(code||'').trim().toUpperCase());if(!r)fail('ルームが見つかりません。コードを確認してください。',404);update(r);return r}
 function auth(data){const r=get(data.code),m=r.members.find(x=>x.token===data.token&&!x.withdrawn);if(!m)fail('参加情報が無効です。再参加してください。',403);m.lastSeen=r.touchedAt=now();return [r,m]}
 function needHost(r,m){if(r.hostId!==m.id)fail('ホストだけが設定できます。',403)}
 function waiting(r){if(r.phase!=='waiting')fail('待機中のみ操作できます。',409)}
 function cleanName(v){const n=roomText(v,20);if(!n)fail('ニックネームを入力してください。');return n}
 function command(data){
  if(!data||typeof data!=='object'||Array.isArray(data))fail('不正なリクエストです。');
  if(data.action==='create'){
   sweep();if(rooms.size>=maxRooms)fail('ルームが混み合っています。時間をおいて試してください。',429);
   const name=cleanName(data.name);let code;do{code=roomCode()}while(rooms.has(code));
   const r={code,hostId:null,course:'stadium',target:1000,kind:'demo',phase:'waiting',startAt:null,lastTick:null,members:[],messages:[],createdAt:now(),touchedAt:now()};
   const m=member(name,r,data.profileId||null);r.hostId=m.id;r.members.push(m);rooms.set(code,r);return {...snapshot(r,m),token:m.token};
  }
  if(data.action==='join'){
   const name=cleanName(data.name),r=get(data.code);waiting(r);if(r.members.length>=maxMembers)fail('ルームが満員です。',409);
   if(r.members.some(m=>m.name===name||(data.profileId&&m.profileId===data.profileId)))fail('同じニックネームが使われています。',409);
   const m=member(name,r,data.profileId||null);r.members.push(m);for(const p of r.members)p.ready=false;r.touchedAt=now();return {...snapshot(r,m),token:m.token};
  }
  const [r,m]=auth(data);const t=now();
  switch(data.action){
   case'state':break;
   case'configure':{
    waiting(r);needHost(r,m);const target=Number(data.target),course=data.course,kind=data.kind;
    if(!Number.isFinite(target)||target<100||target>42195||!ROOM_COURSES.includes(course)||!['demo','gps'].includes(kind))fail('距離・コース・計測方式を確認してください。');
    r.target=target;r.course=course;r.kind=kind;for(const p of r.members){p.ready=false;p.headStart=Math.min(p.headStart||0,maxHeadStart(target))}break;
   }
   // Handicap: the host gives a runner a head start in metres. They start that far ahead and need to run that much less.
   case'handicap':{
    waiting(r);needHost(r,m);const p=r.members.find(x=>x.id===data.id),v=Number(data.meters);
    if(!p)fail('参加者が見つかりません。',404);if(!Number.isFinite(v)||v<0||v>maxHeadStart(r.target))fail('ハンデは0〜'+maxHeadStart(r.target)+'mで設定してください。');
    p.headStart=Math.round(v/10)*10;for(const x of r.members)x.ready=false;break;
   }
   case'ready':waiting(r);m.ready=data.ready===true;break;
   case'chat':{
    waiting(r);const message=roomText(data.message,180);if(!message)fail('メッセージを入力してください。');if(m.lastChat&&t-m.lastChat<600)fail('少し待ってから送信してください。',429);
    m.lastChat=t;r.messages.push({id:roomToken().slice(0,12),name:m.name,message,time:t});r.messages=r.messages.slice(-60);break;
   }
   case'pace':{
    if(r.kind!=='demo'||!['waiting','countdown','racing'].includes(r.phase)||m.finishedAt!==null)fail('デモ走行の操作です。');
    const p=Number(data.pace);if(!Number.isFinite(p)||p<150||p>600)fail('ペースの範囲を確認してください。');m.pace=Math.round(p);break;
   }
   case'start':{
    waiting(r);needHost(r,m);if(r.members.length<2||!r.members.every(p=>p.ready&&t-p.lastSeen<20000))fail('2人以上、全員の準備と接続を確認してください。',409);
    r.startAt=t+5000;r.phase='countdown';r.lastTick=r.startAt;for(const p of r.members){p.meters=Math.min(p.headStart||0,r.target);p.finishedAt=null;p.withdrawn=false;p.progressAt=r.startAt;}break;
   }
   case'progress':{
    if(r.kind!=='gps'||r.phase!=='racing')fail('GPSレースの計測中ではありません。',409);
    if(m.finishedAt!==null)break;
    // The client reports the distance actually run; the head start is added here.
    const run=Number(data.meters),value=run+(m.headStart||0),dt=Math.max(0,(t-(m.progressAt??r.startAt))/1000);
    if(!Number.isFinite(run)||run<0||value<m.meters-.001||value>r.target+.01||value-m.meters>dt*10+30)fail('計測値を確認してください。',422);
    if(value>=m.meters){m.meters=roomClamp(value,0,r.target);m.progressAt=t;if(m.meters>=r.target)m.finishedAt=t;}
    update(r,t);break;
   }
   case'leave':{
    if(r.phase==='waiting'||r.phase==='finished'){r.members=r.members.filter(p=>p.id!==m.id);if(!r.members.length){rooms.delete(r.code);return {left:true}}if(r.hostId===m.id)r.hostId=r.members[0].id;for(const p of r.members)p.ready=false;}
    else{m.withdrawn=true;if(r.hostId===m.id)r.hostId=r.members.find(p=>!p.withdrawn)?.id||null;if(!r.hostId){rooms.delete(r.code);return {left:true}}update(r,t);}
    return {left:true};
   }
   case'end':{needHost(r,m);if(!['countdown','racing'].includes(r.phase))fail('レース中のみ終了できます。',409);r.phase='finished';r.finishedAt=t;break;}
   case'rematch':{
    needHost(r,m);if(r.phase!=='finished')fail('完走または中断後に再戦できます。',409);
    r.members=r.members.filter(p=>!p.withdrawn);r.phase='waiting';r.startAt=null;r.lastTick=null;r.finishedAt=null;
    for(const p of r.members){p.ready=false;p.meters=0;p.finishedAt=null;p.progressAt=null;}break;
   }
   default:fail('操作が不明です。');
  }
  return snapshot(r,m);
 }
 return {command,sweep};
}
export function roomStandings(room,selfId,at=room.serverNow,predict=false){
 const demo=room.kind==='demo',scale=demo?15:1;
 const members=room.members.map(m=>{
  const extra=predict&&demo&&room.phase==='racing'&&m.finishedAt==null&&!m.withdrawn?Math.min(1400,Math.max(0,at-room.serverNow))*15/m.pace:0;
  return {...m,meters:Math.min(room.target,m.meters+extra),finished:m.finishedAt!==null,seconds:m.finishedAt===null?null:Math.max(0,(m.finishedAt-room.startAt)/1000*scale)};
 });
 const you=members.find(m=>m.id===selfId);
 members.sort((a,b)=>a.withdrawn!==b.withdrawn?(a.withdrawn?1:-1):a.finished!==b.finished?(a.finished?-1:1):a.finished?a.finishedAt-b.finishedAt:b.meters-a.meters);
 let rank=1;return members.map((m,i)=>{if(i){const prev=members[i-1];if(m.withdrawn!==prev.withdrawn||m.finished!==prev.finished||(m.finished?Math.abs(m.finishedAt-prev.finishedAt)>.1:Math.abs(m.meters-prev.meters)>.01))rank=i+1}return {...m,rank:m.withdrawn?null:rank,gap:m.meters-(you?.meters||0)}});
}
