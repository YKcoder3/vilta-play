/* Private development friend directory. No public search by name or location. */
import {createCommunity} from './community-engine.mjs';
const socialAlphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const socialRandom=n=>{const a=new Uint8Array(n);globalThis.crypto.getRandomValues(a);return a};
const socialToken=()=>Array.from(socialRandom(32),x=>x.toString(16).padStart(2,'0')).join('');
const socialCode=()=>Array.from(socialRandom(8),x=>socialAlphabet[x&31]).join('');
const socialName=x=>typeof x==='string'?Array.from(x.trim().replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'')).slice(0,20).join(''):'';
export class SocialError extends Error{constructor(message,status=400){super(message);this.status=status}}
const socialFail=(m,s)=>{throw new SocialError(m,s)};
export function createSocialService({now=()=>Date.now(),initial=[],persist=()=>{},validateInvite=()=>true,maxProfiles=1000}={}){
 const saved=Array.isArray(initial)?{profiles:initial}:(initial&&typeof initial==='object'?initial:{});
 const profiles=new Map((saved.profiles||[]).map(x=>[x.id,{...x,lastSeen:0}]));
 const community=createCommunity({now,profiles,fail:socialFail,randomId:()=>socialToken().slice(0,20),randomCode:n=>Array.from(socialRandom(n),x=>socialAlphabet[x&31]).join(''),initial:saved});
 const save=()=>persist({version:2,profiles:[...profiles.values()],...community.dump()});
 const publicProfile=p=>({id:p.id,name:p.name,code:p.code,online:now()-p.lastSeen<25000});
 function identify(token){const p=[...profiles.values()].find(x=>typeof token==='string'&&x.token===token);if(!p)socialFail('プロフィールの接続が無効です。',403);return p;}
 function state(p){
  p.lastSeen=now();
  const show=id=>profiles.get(id);
  return {profile:publicProfile(p),friends:p.friends.map(show).filter(Boolean).map(publicProfile),incoming:p.incoming.map(show).filter(Boolean).map(publicProfile),outgoing:p.outgoing.map(show).filter(Boolean).map(publicProfile),invites:p.invites.filter(i=>now()-i.at<20*60*1000&&p.friends.includes(i.from)&&show(i.from)).map(i=>({id:i.id,code:i.code,from:publicProfile(show(i.from)),at:i.at}))};
 }
 function command(d){
  if(!d||typeof d!=='object'||Array.isArray(d))socialFail('不正なリクエストです。');
  if(d.action==='register'){
   if(profiles.size>=maxProfiles)socialFail('登録数の上限に達しました。',429);
   const name=socialName(d.name);if(!name)socialFail('ニックネームを入力してください。');
   let code;do{code=socialCode()}while([...profiles.values()].some(p=>p.code===code));
   const p={id:socialToken().slice(0,20),token:socialToken(),code,name,friends:[],incoming:[],outgoing:[],invites:[],lastSeen:now()};
   community.prepare(p);profiles.set(p.id,p);save();return {...state(p),token:p.token};
  }
  const p=identify(d.token);p.lastSeen=now();
  if(d.action==='state')return state(p);
  if(community.handles(d.action)){const r=community.command(p,d);if(d.action!=='community')save();return r}
  if(d.action==='rename'){const name=socialName(d.name);if(!name)socialFail('ニックネームを入力してください。');p.name=name;save();return state(p);}
  if(d.action==='request'){
   const code=String(d.code||'').toUpperCase().replace(/[^A-Z2-9]/g,'');
   const q=[...profiles.values()].find(x=>x.code===code);
   if(!q||q.id===p.id)socialFail('フレンドコードを確認してください。',404);
   if(p.friends.includes(q.id)||p.outgoing.includes(q.id))socialFail('登録済み、または申請済みです。',409);
   if(p.incoming.includes(q.id))socialFail('相手から申請が届いています。承認してください。',409);
   if(p.friends.length+p.outgoing.length>=100||q.incoming.length>=50)socialFail('申請数の上限です。',429);
   p.outgoing.push(q.id);q.incoming.push(p.id);save();return state(p);
  }
  if(d.action==='dismiss'){p.invites=p.invites.filter(i=>i.id!==d.id);save();return state(p)}
  const q=profiles.get(d.id);if(!q||q.id===p.id)socialFail('相手が見つかりません。',404);
  const exclude=(a,v)=>a.filter(x=>x!==v);
  if(d.action==='accept'||d.action==='decline'){
   if(!p.incoming.includes(q.id)||!q.outgoing.includes(p.id))socialFail('申請が見つかりません。',409);
   if(d.action==='accept'&&(p.friends.length>=100||q.friends.length>=100))socialFail('フレンド数の上限です。',429);
   p.incoming=exclude(p.incoming,q.id);q.outgoing=exclude(q.outgoing,p.id);
   if(d.action==='accept'){p.friends.push(q.id);q.friends.push(p.id)}
  }else if(d.action==='cancel'){
   p.outgoing=exclude(p.outgoing,q.id);q.incoming=exclude(q.incoming,p.id);
  }else if(d.action==='remove'){
   p.friends=exclude(p.friends,q.id);q.friends=exclude(q.friends,p.id);
   p.invites=p.invites.filter(i=>i.from!==q.id);q.invites=q.invites.filter(i=>i.from!==p.id);
  }else if(d.action==='invite'){
   if(!p.friends.includes(q.id))socialFail('フレンドだけを招待できます。',403);
   if(!validateInvite(d,p))socialFail('待機中の自分のルームから招待してください。',403);
   const code=String(d.code||'').toUpperCase();if(!/^[A-Z2-9]{6}$/.test(code))socialFail('ルームコードを確認してください。');
   q.invites=q.invites.filter(i=>now()-i.at<20*60*1000&&!(i.from===p.id&&i.code===code)).slice(-19);
   q.invites.push({id:socialToken().slice(0,20),code,from:p.id,at:now()});
  }else socialFail('操作が不明です。');
  save();return state(p);
 }
 return {command,identify:token=>publicProfile(identify(token)),dump:()=>[...profiles.values()]};
}
