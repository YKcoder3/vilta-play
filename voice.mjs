// Voice guide and race commentary.
// Uses the device's own speech voices (Web Speech API) and picks the most natural Japanese one available.
// Messages are queued by priority: safety and measurement signals first, then status, coaching, commentary.
// Music apps keep playing in the background; the browser cannot lower another app's volume, the native app will.

export const PRIORITY={safety:0,signal:1,status:2,coach:3,commentary:4};
export const STYLES=[
 ['hype','熱狂実況'],
 ['broadcast','スポーツ中継'],
 ['game','ゲーム実況'],
 ['hot','熱血コーチ'],
 ['calm','冷静コーチ'],
 ['info','情報のみ']
];
export const FREQUENCIES=[['low','少なめ'],['normal','ふつう'],['high','多め']];
export const DEFAULT_VOICE={enabled:true,style:'hype',frequency:'normal',voiceVolume:1,beepVolume:.8,voiceName:'',rate:1.05};

const NATURAL=/(natural|neural|premium|enhanced|online|siri|google|o-ren|nanami|keita|kyoko|otoya|hattori|ayumi|haruka|ichiro|sayaka)/i;
export function rankVoices(voices){
 const ja=(voices||[]).filter(v=>/^ja/i.test(v.lang||''));
 const score=v=>(NATURAL.test(v.name)?10:0)+(/natural|neural|premium|enhanced/i.test(v.name)?10:0)+(v.localService?0:2)+(/compact|eloquence/i.test(v.name)?-8:0);
 return ja.sort((a,b)=>score(b)-score(a));
}

// Phrase tables per style. {0} style placeholders are filled by fill().
const T={
 start:{broadcast:'スタートしました。{field}',game:'スタート！ 自分のリズムでいこう。{field}',hot:'さあ、行こう！ 最初は落ち着いて、リズムを作ろう。',calm:'スタートです。無理なく呼吸とフォームを整えましょう。',info:'計測開始。'},
 overtake:{broadcast:'{name}をかわしました！{rank}位に浮上です。',game:'{name}を抜いた！{rank}位！',hot:'よし抜いた！{name}を置いていけ！今{rank}位だ！',calm:'{name}を抜きました。{rank}位です。',info:'{rank}位。'},
 overtaken:{broadcast:'{name}が前に出ました。{rank}位に後退です。',game:'{name}に抜かれた！{rank}位！取り返そう！',hot:'抜かれたぞ！まだ終わってない、背中を追え！',calm:'{name}に抜かれました。{rank}位です。焦らずいきましょう。',info:'{rank}位。'},
 gapAhead:{broadcast:'前を行く{name}まで{gap}。',game:'{name}まであと{gap}！',hot:'{name}まで{gap}！詰められるぞ！',calm:'前の{name}まで{gap}です。',info:'前の{name}まで{gap}。'},
 gapBehind:{broadcast:'後ろの{name}とは{gap}の差。',game:'後ろの{name}は{gap}後方！',hot:'後ろの{name}とは{gap}、逃げ切れ！',calm:'後ろの{name}とは{gap}あります。',info:'後ろとの差、{gap}。'},
 km:{broadcast:'{km}キロを通過、このキロは{split}。',game:'{km}キロ通過！ラップ{split}！',hot:'{km}キロ通過！ この区間は{split}。リズムを保とう。',calm:'{km}キロです。このキロは{split}でした。',info:'{km}キロ。ラップ{split}。'},
 remaining:{broadcast:'残り{rem}。',game:'残り{rem}！',hot:'残り{rem}！ここからが勝負だ！',calm:'残り{rem}です。',info:'残り{rem}。'},
 lastSpurt:{broadcast:'フィニッシュまで残り{rem}！',game:'残り{rem}！ フィニッシュまであと少し！',hot:'残り{rem}！ フォームを保って、最後まで！',calm:'残り{rem}。フォームを保っていきましょう。',info:'残り{rem}。'},
 ref:{broadcast:'{name}に対して{diff}。',game:'{name}と比べて{diff}！',hot:'{name}より{diff}だ！',calm:'{name}に対して{diff}です。',info:'{name}比、{diff}。'},
 lap:{broadcast:'{lap}周目に入ります。',game:'{lap}周目！',hot:'{lap}周目、まだいける！',calm:'{lap}周目です。',info:'{lap}周目。'},
 finishWin:{broadcast:'ゴール！見事な優勝です！',game:'ゴール！優勝だ！',hot:'ゴール！よくやった、優勝だ！',calm:'ゴールです。優勝おめでとうございます。',info:'ゴール。1位。'},
 finish:{broadcast:'ゴール！{rank}位でフィニッシュです。',game:'ゴール！{rank}位！',hot:'ゴール！{rank}位、最後までよく走った！',calm:'ゴールです。{rank}位でした。',info:'ゴール。{rank}位。'},
 finishSolo:{broadcast:'ゴール！お疲れさまでした。',game:'ゴール！ナイスラン！',hot:'ゴール！最後までやり切った！',calm:'ゴールです。お疲れさまでした。',info:'ゴール。'},
 status:{broadcast:'{dist}キロ、平均ペースは{pace}。',game:'{dist}キロ、平均ペース{pace}！',hot:'{dist}キロ、平均ペース{pace}！',calm:'{dist}キロ、平均ペースは{pace}です。',info:'{dist}キロ。平均ペース{pace}。'}
};
// 熱狂実況: several lines per moment so it never sounds canned.
const HYPE={
 start:['さあ、スタート！ {field}ここからどんな展開になるか、注目です！','いよいよ走り出しました！ {field}まずは自分のリズムから！'],
 overtake:['かわした！ {name}の前に出ました。これで{rank}位！','来ました！ {name}を抜いて、{rank}位に浮上！','順位が動いた！ {name}をかわし、{rank}位です！'],
 overtaken:['あっと、{name}が前へ！ 現在{rank}位。ここからどう追うか！','{name}に先行を許しました。{rank}位です。まだフィニッシュではありません！'],
 gapAhead:['前を行く{name}まで、約{gap}！','次のランナーは{name}。その差、およそ{gap}！'],
 gapBehind:['後方の{name}とは、約{gap}の差！','後ろを走るランナーにも注目です。{name}まで約{gap}！'],
 km:['{km}キロを通過！ この1キロは{split}！','さあ、{km}キロ地点。区間タイムは{split}です！'],
 remaining:['ゴールまで残り{rem}！ ここから終盤です！','残り{rem}。最後までこの走りに注目です！'],
 lastSpurt:['さあ、フィニッシュが近づく！ 残り{rem}！','あと{rem}！ フォームを保って、ゴールへ！'],
 ref:['{name}と比べて、{diff}。','現在、{name}と比べて、{diff}。'],
 lap:['さあ、{lap}周目に入りました！','{lap}周目。レースは続きます！'],
 finishWin:['フィニッシュ！ トップでゴールです！ おめでとうございます！','決まりました！ 1位でフィニッシュ！ おめでとう！'],
 finish:['ゴール！ {rank}位でフィニッシュ！ 最後まで走り切りました！','フィニッシュラインを越えました！ 結果は{rank}位！ お疲れさまでした！'],
 finishSolo:['フィニッシュ！ 最後まで走り切りました！ お疲れさまでした！'],
 status:['{dist}キロ地点。平均ペースは、1キロ{pace}。']
};
export function fill(key,style,vars={}){
 const h=style==='hype'&&HYPE[key];
 const t=h?h[Math.floor(Math.random()*h.length)]:T[key]?.[style]||T[key]?.broadcast||'';
 return t.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??'');
}
export const speakGap=m=>{m=Math.abs(m);return m>=1000?(m/1000).toFixed(1)+'キロ':m<1?'1メートル未満':Math.max(1,Math.round(m))+'メートル'};
export const speakSeconds=s=>{s=Math.max(0,Math.round(s));return s>=60?Math.floor(s/60)+'分'+(s%60?s%60+'秒':''):s+'秒'};
export const speakPace=s=>!Number.isFinite(s)||s<=0?'計測中':speakSeconds(s);

// Commentary only consumes measured/session standings. No predictions of wins,
// invented accelerations or claims about a runner's physical condition.
export function createCommentator(){
 let previous=null,lastGapAt=0,lastStatusAt=0,lastPassAt=-Infinity,said=new Set(),sides=new Map();
 const gapEvery={low:120,normal:55,high:28},statusEvery={low:300,normal:180,high:90};
 const push=(out,key,style,vars,p=PRIORITY.commentary)=>{const text=fill(key,style,vars);if(text)out.push({p,text})};
 return {
  reset(){previous=null;lastGapAt=lastStatusAt=0;lastPassAt=-Infinity;said=new Set();sides=new Map()},
  next(state,cfg={}){
   const out=[],st=cfg.style||'broadcast',fq=cfg.frequency||'normal',info=st==='info',now=Number(state.s)||0;
   const scores=state.scores||[],you=scores.find(r=>r.id==='you'),racers=scores.filter(r=>!r.ghost&&r.id!=='you'),refs=scores.filter(r=>r.ghost);
   const m=Math.max(0,state.meters||0),target=state.target||0,rem=target?Math.max(0,target-m):Infinity;
   if(!previous){
    const n=racers.length;
    push(out,'start',st,{field:n?(n+1)+'人のレースです。':''},PRIORITY.signal);
    lastGapAt=lastStatusAt=now;
   }
   // Track the last decisive side of a rival; equality is not a pass. Confirm
   // the new side before announcing, so jitter or a brief tie cannot spam.
   let pass=null;
   for(const r of racers){
    if(r.finished)continue;
    const side=r.gap>1.5?1:r.gap< -1.5?-1:0,old=sides.get(r.id);
    if(!old){if(side)sides.set(r.id,{side,pending:0,since:now});continue}
    if(!side||side===old.side){old.pending=0;continue}
    if(old.pending!==side){old.pending=side;old.since=now;continue}
    if(now-old.since>=.45){old.side=side;old.pending=0;pass={r,side}}
   }
   if(pass&&you&&you.rank&&now-lastPassAt>=4&&!info&&rem>0&&previous){
    const direction=you.rank<previous.rank?'overtake':you.rank>previous.rank?'overtaken':pass.side<0?'overtake':'overtaken';
    // Only announce the confirmed side and current rank; simultaneous opposite
    // passes may leave the rank unchanged, which is still a valid current rank.
    if(direction===(pass.side<0?'overtake':'overtaken')){push(out,direction,st,{name:pass.r.name,rank:you.rank});lastPassAt=now}
   }
   const km=Math.floor(m/1000),oldKm=Math.floor((previous?.meters||0)/1000);
   if(km>oldKm&&km>=1&&Number.isFinite(state.split)&&state.split>0&&rem>0&&!said.has('km'+km)){
    said.add('km'+km);push(out,'km',st,{km,split:speakSeconds(state.split)},PRIORITY.status);
   }
   // If a GPS fix crosses several marks, announce only the closest one and
   // use the measured remaining distance, never a stale threshold.
   if(target&&previous&&rem>0){
    const crossed=[3000,2000,1000,500,200,100,50,20].filter(mark=>target>mark*1.35&&previous.rem>mark&&rem<=mark&&!said.has('r'+mark));
    if(crossed.length){crossed.forEach(mark=>said.add('r'+mark));const mark=crossed.at(-1);
     if(!out.some(x=>x.p===PRIORITY.status))push(out,mark<=200?'lastSpurt':'remaining',st,{rem:speakGap(rem)},PRIORITY.status);
    }
   }
   if(previous&&state.lap>1&&state.lap>previous.lap&&!said.has('lap'+state.lap)&&rem>0){
    said.add('lap'+state.lap);if(!out.length)push(out,'lap',st,{lap:state.lap});
   }
   if(now-lastGapAt>=(gapEvery[fq]||55)&&you&&rem>0&&!out.length){
    lastGapAt=now;
    const ahead=racers.filter(r=>r.gap>1.5&&!r.finished).sort((a,b)=>a.gap-b.gap)[0],behind=racers.filter(r=>r.gap< -1.5&&!r.finished).sort((a,b)=>b.gap-a.gap)[0];
    const close=info?null:!ahead?behind:!behind?ahead:Math.abs(ahead.gap)<=Math.abs(behind.gap)?ahead:behind;
    if(close)push(out,close.gap>0?'gapAhead':'gapBehind',st,{name:close.name,gap:speakGap(close.gap)});
    else if(refs[0]){const r=refs[0],diff=Math.abs(r.gap)<1?'ほぼ同じ位置です':r.gap>0?speakGap(r.gap)+'遅れています':speakGap(r.gap)+'先行しています';push(out,'ref',st,{name:r.name,diff},PRIORITY.coach)}
   }
   if(now-lastStatusAt>=(statusEvery[fq]||180)&&m>=50&&rem>0&&!out.length&&state.pace>0){
    lastStatusAt=now;push(out,'status',st,{dist:(m/1000).toFixed(2),pace:speakPace(state.pace)},PRIORITY.status);
   }
   previous={meters:m,rem,lap:state.lap||1,rank:you?.rank};
   // A significant event should not be queued behind a lower-value remark.
   return out.sort((a,b)=>a.p-b.p).slice(0,1);
  },
  finish(rank,racers,cfg={},details={}){
   const st=cfg.style||'broadcast',out=[];
   push(out,racers&&rank?rank===1?'finishWin':'finish':'finishSolo',st,{rank},PRIORITY.signal);
   if(Number.isFinite(details.seconds)&&details.seconds>0)out[0].text+=' タイムは'+speakSeconds(details.seconds)+'。';
   out[0].options={expiresIn:18000};
   return out;
  }
 };
}

// Let VILTA's sounds play on top of music apps (Spotify etc.) instead of taking over the audio.
// Safari 16.4+ supports the Audio Session API; without it the browser decides.
export function mixWithMusic(){
 try{const a=globalThis.navigator?.audioSession;if(a&&a.type!=='ambient')a.type='ambient';return !!a}catch{return false}
}
export const canMixWithMusic=()=>!!globalThis.navigator?.audioSession;
// Speech output with a priority queue. Higher priority (lower number) can cut in on commentary.
export function createVoice(getSettings){
 const synth=globalThis.speechSynthesis;mixWithMusic();
 let queue=[],speaking=null,audio=null,serial=0,watchdog=null;
 const cfg=()=>({...DEFAULT_VOICE,...(getSettings()||{})});
 const now=()=>globalThis.performance?.now?.()??Date.now();
 const pickVoice=()=>{if(!synth)return null;const all=synth.getVoices(),c=cfg();return (c.voiceName&&all.find(v=>v.name===c.voiceName&&/^ja/i.test(v.lang)))||rankVoices(all)[0]||null};
 const cancelCurrent=()=>{serial++;clearTimeout(watchdog);speaking=null;try{synth?.cancel()}catch{}};
 const ttl=p=>p<=PRIORITY.safety?18000:p===PRIORITY.signal?2500:p===PRIORITY.status?6500:4000;
 function pump(){
  if(!synth||speaking)return;
  const c=cfg();queue=queue.filter(x=>x.expires>now()&&(c.enabled||x.force||x.p===PRIORITY.safety));
  if(!queue.length)return;
  queue.sort((a,b)=>a.p-b.p||a.at-b.at);const item=queue.shift(),token=++serial;
  try{
   const u=new SpeechSynthesisUtterance(item.text),v=pickVoice();if(v){u.voice=v;u.lang=v.lang}else u.lang='ja-JP';
   const tone={hype:[1.05,1.03],broadcast:[.98,1],game:[1.04,1.04],hot:[1.02,1.01],calm:[.94,.98],info:[1,1]}[c.style]||[1,1];
   u.rate=Math.max(.75,Math.min(1.45,(c.rate||1.05)*tone[0]));u.pitch=tone[1];u.volume=Math.max(0,Math.min(1,c.voiceVolume));
   speaking=item;const done=()=>{if(token!==serial)return;clearTimeout(watchdog);speaking=null;pump()};
   u.onend=u.onerror=done;
   watchdog=setTimeout(()=>{if(token===serial){cancelCurrent();pump()}},Math.max(9000,item.text.length*260));
   synth.speak(u);
  }catch{cancelCurrent()}
 }
 let idle=null;
 // The beep context runs only while a beep plays, so it never holds on to the phone's audio.
 const unlock=()=>{try{mixWithMusic();const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)return;audio=audio||new AC();clearTimeout(idle);if(audio.state==='suspended')audio.resume().catch(()=>{})}catch{}};
 const release=ms=>{clearTimeout(idle);idle=setTimeout(()=>{try{audio?.state==='running'&&audio.suspend().catch(()=>{})}catch{}},ms)};
 const api={
  unlock,
  say(text,p=PRIORITY.status,{force=false,expiresIn=null,replace=false}={}){
   const c=cfg();if(!text||!synth||(!c.enabled&&!force&&p>PRIORITY.safety)||c.voiceVolume<=0&&!force)return;
   if(speaking?.text===text||queue.some(q=>q.text===text))return;
   const at=now();queue=queue.filter(q=>q.expires>at);
   if(replace){queue=[];if(speaking)cancelCurrent()}
   else if(speaking&&(p<=PRIORITY.signal&&speaking.p>p)){cancelCurrent();queue=queue.filter(q=>q.p<p)}
   // Latest status wins; don't stack up phrases from past positions.
   if(p>=PRIORITY.status)queue=queue.filter(q=>q.p<p);
   queue.push({text,p,force,at,expires:at+(expiresIn??ttl(p))});queue.sort((a,b)=>a.p-b.p||b.at-a.at);queue=queue.slice(0,3);pump();
  },
  sayAll(items){for(const it of items)api.say(it.text,it.p,it.options)},
  beep(freq=880,ms=140){try{
   const c=cfg();if(c.beepVolume<=0)return;unlock();if(!audio)return;
   const t=audio.currentTime,end=t+ms/1000,o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.setValueAtTime(freq,t);
   g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.001,.24*c.beepVolume),t+.012);g.gain.exponentialRampToValueAtTime(.0001,end);
   o.connect(g);g.connect(audio.destination);o.start(t);o.stop(end+.02);o.onended=()=>{o.disconnect();g.disconnect()};release(ms+600);
  }catch{}},
  // A two-note finish cue, distinct from the countdown and measurement beep.
  finishCue(){api.beep(880,150);setTimeout(()=>api.beep(1320,220),170)},
  stop(){queue=[];cancelCurrent()},
  voices(){return synth?rankVoices(synth.getVoices()):[]},
  current(){return pickVoice()},
  supported:!!synth
 };
 return api;
}
