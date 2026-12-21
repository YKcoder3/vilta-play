export const MAX_KM=42.195, MIN_KM=.1;
export const validDistance=x=>Number.isFinite(+x)&&+x>=MIN_KM&&+x<=MAX_KM;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const kmLabel=m=>(m/1000).toFixed(2);
export function clock(s){s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor(s/60)%60;return (h?h+':':'')+String(m).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
export function pace(seconds,meters){return meters>=10&&seconds>0?clock(seconds/(meters/1000))+' /km':'— /km'}
export function haversine(a,b){const rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLon=(b.lon-a.lon)*rad;const x=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLon/2)**2;return 6371000*2*Math.asin(Math.sqrt(clamp(x,0,1)))}
export function checkPoint(last,p){
  if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||!Number.isFinite(p.t)||!Number.isFinite(p.accuracy)||Math.abs(p.lat)>90||Math.abs(p.lon)>180||p.accuracy>35)return {ok:false,reason:'GPS精度が低下しています'};
  if(!last)return {ok:true,meters:0};
  const dt=(p.t-last.t)/1000,d=haversine(last,p);
  if(dt<=0)return {ok:false,reason:'古いGPSデータです'};
  if(dt>30)return {ok:true,meters:0,gap:true};
  if(d>Math.max(18,dt*10))return {ok:false,reason:'GPSの飛びを除外しました'};
  if(d<Math.max(3, Math.min(10,(last.accuracy+p.accuracy)*.18)))return {ok:false,reason:'計測中'};
  return {ok:true,meters:d};
}
export function dateKey(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')}
export function dailyTotals(records,days=7,date=new Date()){return Array.from({length:days},(_,i)=>{const d=new Date(date.getFullYear(),date.getMonth(),date.getDate()-days+1+i);return {date:dateKey(d),m:records.filter(r=>r.date===dateKey(d)&&r.source!=='demo').reduce((s,r)=>s+r.meters,0)}})}
export function bestFor(records,target){return records.filter(r=>r.source==='gps'&&r.completed&&Math.abs(r.target-target)<.01&&r.seconds>0).sort((a,b)=>a.seconds-b.seconds)[0]||null}
export function ghostMeters(record,s){if(!record||!record.samples?.length)return 0;const p=record.samples; if(s>=p.at(-1).s)return record.meters;let i=p.findIndex(a=>a.s>=s); if(i<=0)return p[0].m;const a=p[i-1],b=p[i]; return a.m+(b.m-a.m)*clamp((s-a.s)/(b.s-a.s||1),0,1)}
export const cpuMeters=(paceSeconds,elapsed,target)=>Math.min(target,elapsed*1000/paceSeconds);
export function secondsInput(value){const parts=String(value).trim().split(':');if(parts.length<2||parts.length>3||parts.some(p=>!/^\d+$/.test(p)))return NaN;const n=parts.map(Number);if(n.at(-1)>=60||(n.length===3&&n[1]>=60))return NaN;return n.reduce((s,x)=>s*60+x,0)}

// A virtual field is paced around the selected target, not a set of real people.
export const RACE_COLORS=['#7bd5e6','#72b4f3','#f4ce6d','#a8dc8b','#c2a2fa','#ff9fb6','#ffb36b','#8fe3c8','#d6d36b'];
// Opponents carry a name and a bib number so a race reads like a real start list.
export const RUNNER_NAMES=['ハヤト','ミサキ','リョウ','アオイ','ケンジ','サクラ','ユウマ','ナナミ','タクミ','ヒナ','ソウタ','メイ','レオ','カナ','ダイチ','ユイ','カイト','リン','ショウ','マオ'];
const seeded=n=>{let x=(n>>>0)||1;return ()=>{x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;return x/4294967296}};
export function startList(count,seed=1){
 const rnd=seeded(seed*2654435761),names=[...RUNNER_NAMES],out=[],used=new Set();
 for(let i=0;i<count;i++){const j=Math.floor(rnd()*names.length),name=names.splice(j,1)[0]||'ランナー'+(i+1);let bib;do{bib=String(100+Math.floor(rnd()*900))}while(used.has(bib));used.add(bib);out.push({name,bib})}
 return out;
}
const LANES=[-2.65,-1.4,1.35,2.65,-.58,2.0,-2.05,.25,-3.2];
const HUES=[145,205,0,65,265,320,35,180,95];
export function buildRaceField(target,basePace,pb=null,{demo=false,onlyPB=false,noPB=false,offsets=[-.10,-.045,0,.05,.11],seed=null,names=null}={}){
 const list=names||startList(offsets.length,seed??Math.round(target+basePace*7));
 const field=onlyPB?[]:offsets.map((d,i)=>{
  const paceSeconds=Math.max(120,Math.round(basePace*(1+d)));
  return {id:'cpu-'+(i+1),name:list[i].name,bib:list[i].bib,color:RACE_COLORS[i%RACE_COLORS.length],paceSeconds,finishTime:target/1000*paceSeconds,lane:LANES[i%LANES.length],hue:HUES[i%HUES.length]};
 });
 if(noPB&&!onlyPB)return field;
 if(pb&&Number.isFinite(pb.seconds)&&pb.seconds>0)field.push({id:'pb',name:'自己ベスト',bib:'PB',color:'#f4eee3',record:pb,finishTime:pb.seconds,lane:.63,hue:190,ghost:true});
 else if(demo){const paceSeconds=Math.round(basePace*1.02);field.push({id:'pb-demo',name:'自己ベスト（例）',bib:'PB',color:'#f4eee3',paceSeconds,finishTime:target/1000*paceSeconds,lane:.63,hue:190,ghost:true});}
 return field;
}
export function raceStandings(field,meters,elapsed,target,actualFinish=null){
 const runners=field.map(r=>({...r,meters:Math.min(target,r.record?ghostMeters(r.record,elapsed):cpuMeters(r.paceSeconds,elapsed,target)),finished:elapsed>=r.finishTime}));
 // A stored ghost's finish time determines the exact crossing.
 for(const r of runners)if(r.finished)r.meters=target;
 runners.push({id:'you',name:'あなた',color:'#ff7059',meters:clamp(meters,0,target),finished:actualFinish!==null,finishTime:actualFinish});
 runners.sort((a,b)=>a.finished!==b.finished?(a.finished?-1:1):a.finished?a.finishTime-b.finishTime:b.meters-a.meters);
 // Ghosts (personal best, pacemaker) are shown for reference but never take a placing.
 let rank=0,placed=0,prev=null;
 return runners.map(r=>{if(r.ghost)return {...r,rank:null,gap:r.meters-meters};placed++;const tie=prev&&r.finished===prev.finished&&(r.finished?Math.abs(r.finishTime-prev.finishTime)<.01:Math.abs(r.meters-prev.meters)<.01);if(!tie)rank=placed;prev=r;return {...r,rank,gap:r.meters-meters}});
}
export function gapLabel(m){
 if(Math.abs(m)<.5)return '±0 m';
 return (m>0?'+':'−')+(Math.abs(m)>=1000?(Math.abs(m)/1000).toFixed(2)+' km':Math.round(Math.abs(m))+' m');
}
export function raceResults(field,seconds){
 const all=[...field,{id:'you',name:'あなた',color:'#ff7059',finishTime:seconds}].sort((a,b)=>a.finishTime-b.finishTime);
 let rank=0,placed=0,prev=null;
 return all.map(r=>{if(r.ghost)return {id:r.id,name:r.name,bib:r.bib,color:r.color,finishTime:r.finishTime,rank:null,ghost:true,gapSeconds:r.finishTime-seconds};placed++;if(!prev||Math.abs(r.finishTime-prev.finishTime)>=.01)rank=placed;prev=r;return {id:r.id,name:r.name,bib:r.bib,color:r.color,finishTime:r.finishTime,rank,gapSeconds:r.finishTime-seconds}});
}
