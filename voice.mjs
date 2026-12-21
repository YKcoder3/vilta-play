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
 start:{broadcast:'さあスタートしました。{field}',game:'レーススタート！いくぞ！',hot:'行くぞ！最初は落ち着いて、リズムを作れ！',calm:'スタートです。最初の1キロは呼吸を整えていきましょう。',info:'スタート。'},
 overtake:{broadcast:'{name}をかわしました！{rank}位に浮上です。',game:'{name}を抜いた！{rank}位！',hot:'よし抜いた！{name}を置いていけ！今{rank}位だ！',calm:'{name}を抜きました。{rank}位です。',info:'{rank}位。'},
 overtaken:{broadcast:'{name}が前に出ました。{rank}位に後退です。',game:'{name}に抜かれた！{rank}位！取り返そう！',hot:'抜かれたぞ！まだ終わってない、背中を追え！',calm:'{name}に抜かれました。{rank}位です。焦らずいきましょう。',info:'{rank}位。'},
 gapAhead:{broadcast:'前を行く{name}まで{gap}。',game:'{name}まであと{gap}！',hot:'{name}まで{gap}！詰められるぞ！',calm:'前の{name}まで{gap}です。',info:'前の{name}まで{gap}。'},
 gapBehind:{broadcast:'後ろの{name}とは{gap}の差。',game:'後ろの{name}は{gap}後方！',hot:'後ろの{name}とは{gap}、逃げ切れ！',calm:'後ろの{name}とは{gap}あります。',info:'後ろとの差、{gap}。'},
 km:{broadcast:'{km}キロを通過、このキロは{split}。',game:'{km}キロ通過！ラップ{split}！',hot:'{km}キロ！このキロ{split}、いい流れだ！',calm:'{km}キロです。このキロは{split}でした。',info:'{km}キロ。ラップ{split}。'},
 remaining:{broadcast:'残り{rem}。',game:'残り{rem}！',hot:'残り{rem}！ここからが勝負だ！',calm:'残り{rem}です。',info:'残り{rem}。'},
 lastSpurt:{broadcast:'ラストスパート、残り{rem}！',game:'ラスト{rem}！全力でいけ！',hot:'ラスト{rem}！全部出し切れ！',calm:'残り{rem}。フォームを保っていきましょう。',info:'残り{rem}。'},
 ref:{broadcast:'{name}に対して{diff}。',game:'{name}と比べて{diff}！',hot:'{name}より{diff}だ！',calm:'{name}に対して{diff}です。',info:'{name}比、{diff}。'},
 lap:{broadcast:'{lap}周目に入ります。',game:'{lap}周目！',hot:'{lap}周目、まだいける！',calm:'{lap}周目です。',info:'{lap}周目。'},
 finishWin:{broadcast:'ゴール！見事な優勝です！',game:'ゴール！優勝だ！',hot:'ゴール！よくやった、優勝だ！',calm:'ゴールです。優勝おめでとうございます。',info:'ゴール。1位。'},
 finish:{broadcast:'ゴール！{rank}位でフィニッシュです。',game:'ゴール！{rank}位！',hot:'ゴール！{rank}位、最後までよく走った！',calm:'ゴールです。{rank}位でした。',info:'ゴール。{rank}位。'},
 finishSolo:{broadcast:'ゴール！お疲れさまでした。',game:'ゴール！ナイスラン！',hot:'ゴール！最後までやり切った！',calm:'ゴールです。お疲れさまでした。',info:'ゴール。'},
 status:{broadcast:'{dist}キロ、ペースは{pace}。',game:'{dist}キロ、ペース{pace}！',hot:'{dist}キロ、ペース{pace}！',calm:'{dist}キロ、ペースは{pace}です。',info:'{dist}キロ。ペース{pace}。'}
};
// 熱狂実況: several lines per moment so it never sounds canned.
const HYPE={
 start:['さあ号砲が鳴った！{field}熱いレースの幕開けだー！','スタートしました！{field}ここから一歩も譲れない戦いが始まります！'],
 overtake:['抜いたー！{name}をかわして{rank}位！会場がどよめいています！','来た来た来たー！{name}を捉えた！これで{rank}位浮上！','なんという加速！{name}を一気にパス！{rank}位だー！'],
 overtaken:['あーっと！{name}が並びかけて前へ！{rank}位に後退！まだだ、まだ終わらない！','{name}が仕掛けてきた！{rank}位！ここで食らいつけるか！'],
 gapAhead:['前を行く{name}まで{gap}！射程圏内だ！','{name}の背中が見えている！その差わずか{gap}！'],
 gapBehind:['後ろから{name}が迫る！差は{gap}！逃げろー！','{name}が{gap}後ろでじっと狙っている！'],
 km:['{km}キロ通過！このラップ{split}！リズムは最高だ！','{km}キロ！ラップ{split}！まだまだ脚は残っているぞ！'],
 remaining:['残り{rem}！ここからが本当の勝負だ！','残り{rem}！観客のボルテージも最高潮！'],
 lastSpurt:['ラスト{rem}！すべてを出し切れー！','ラスト{rem}！腕を振れ！前だけを見ろー！'],
 ref:['{name}に対して{diff}！記録更新が見えてきたか！','{name}と比べて{diff}！ここが踏ん張りどころ！'],
 lap:['{lap}周目に突入！スタンドが沸いています！'],
 finishWin:['ゴール！！優勝だー！最高のフィニッシュ！','やったー！トップでゴールイン！今日の主役はあなただ！'],
 finish:['ゴール！{rank}位でフィニッシュ！最後まで本当によく走った！','ゴールイン！{rank}位！胸を張っていい走りだ！'],
 finishSolo:['ゴール！完走おめでとう！最高の走りだった！'],
 status:['{dist}キロ地点、ペース{pace}！いい流れできています！']
};
export function fill(key,style,vars={}){
 const h=style==='hype'&&HYPE[key];
 const t=h?h[Math.floor(Math.random()*h.length)]:T[key]?.[style]||T[key]?.broadcast||'';
 return t.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??'');
}
export const speakGap=m=>{m=Math.abs(m);return m>=1000?(m/1000).toFixed(1)+'キロ':Math.max(1,Math.round(m/5)*5)+'メートル'};
export const speakSeconds=s=>{s=Math.abs(Math.round(s));return s>=60?Math.floor(s/60)+'分'+(s%60?s%60+'秒':''):s+'秒'};
export const speakPace=s=>!Number.isFinite(s)||s<=0?'計測中':Math.floor(s/60)+'分'+(Math.round(s%60)?Math.round(s%60)+'秒':'');

// Commentary engine: compares each update with the previous one and decides what is worth saying.
export function createCommentator(){
 let prev=null,lastGapAt=-1e9,lastStatusAt=-1e9,said=new Set();
 const gapEvery={low:120,normal:60,high:35},statusEvery={low:300,normal:180,high:90},hypeFactor=s=>s==='hype'?.6:1;
 return {
  reset(){prev=null;lastGapAt=-1e9;lastStatusAt=-1e9;said=new Set()},
  // state: {s, meters, target, scores (with rank/gap/ghost), lap, pace}
  next(state,cfg){
   const out=[],st=cfg.style||'broadcast',fq=cfg.frequency||'normal',info=st==='info';
   const you=state.scores?.find(r=>r.id==='you'),racers=(state.scores||[]).filter(r=>!r.ghost&&r.id!=='you'),refs=(state.scores||[]).filter(r=>r.ghost);
   if(!prev){const n=racers.length;out.push({p:PRIORITY.commentary,text:fill('start',st,{field:n?(n+1)+'人で争うレースです。':''})});}
   // Overtakes (racers only, references never count).
   if(prev&&you&&!info){
    const before=new Map(prev.scores.map(r=>[r.id,r.gap]));
    for(const r of racers){const was=before.get(r.id);if(was===undefined||r.finished)continue;
     if(was>0&&r.gap<0){out.push({p:PRIORITY.commentary,text:fill('overtake',st,{name:r.name,rank:you.rank})});break}
     if(was<0&&r.gap>0){out.push({p:PRIORITY.commentary,text:fill('overtaken',st,{name:r.name,rank:you.rank})});break}}
   }
   // Kilometre split.
   const km=Math.floor(state.meters/1000);
   if(km>=1&&!said.has('km'+km)&&(!state.target||state.meters<state.target-1)){said.add('km'+km);out.push({p:PRIORITY.status,text:fill('km',st,{km,split:speakSeconds(state.split||0)})})}
   // Remaining distance milestones.
   if(state.target){const rem=state.target-state.meters;
    for(const mark of [3000,2000,1000,500,200,100])if(rem<=mark&&state.target>mark*1.5&&!said.has('r'+mark)){said.add('r'+mark);out.push({p:PRIORITY.status,text:fill(mark<=200?'lastSpurt':'remaining',st,{rem:speakGap(mark)})});break}}
   if(state.lap&&state.lap>1&&!said.has('lap'+state.lap)){said.add('lap'+state.lap);out.push({p:PRIORITY.commentary,text:fill('lap',st,{lap:state.lap})})}
   // Gaps to the runners ahead and behind, and to the reference runners.
   if(state.s-lastGapAt>=gapEvery[fq]*hypeFactor(st)&&you){lastGapAt=state.s;
    const ahead=racers.filter(r=>r.gap>0&&!r.finished).sort((a,b)=>a.gap-b.gap)[0],behind=racers.filter(r=>r.gap<0).sort((a,b)=>b.gap-a.gap)[0];
    if(ahead)out.push({p:PRIORITY.commentary,text:fill('gapAhead',st,{name:ahead.name,gap:speakGap(ahead.gap)})});
    if(behind&&(fq!=='low'))out.push({p:PRIORITY.commentary,text:fill('gapBehind',st,{name:behind.name,gap:speakGap(behind.gap)})});
    for(const r of refs.slice(0,1)){const diff=Math.abs(r.gap)<3?'ほぼ同じ位置':r.gap>0?speakGap(r.gap)+'遅れています':speakGap(r.gap)+'先行しています';out.push({p:PRIORITY.coach,text:fill('ref',st,{name:r.name,diff})})}
   }
   if(state.s-lastStatusAt>=statusEvery[fq]&&state.meters>50){lastStatusAt=state.s;out.push({p:PRIORITY.status,text:fill('status',st,{dist:(state.meters/1000).toFixed(2),pace:speakPace(state.pace)})})}
   prev={scores:(state.scores||[]).map(r=>({id:r.id,gap:r.gap}))};
   return out;
  },
  finish(rank,racers,cfg){const st=cfg.style||'broadcast';return [{p:PRIORITY.signal,text:racers?fill(rank===1?'finishWin':'finish',st,{rank}):fill('finishSolo',st)}]}
 };
}

// Speech output with a priority queue. Higher priority (lower number) can cut in on commentary.
export function createVoice(getSettings){
 const synth=globalThis.speechSynthesis;
 let queue=[],speaking=null,audio=null;
 const cfg=()=>({...DEFAULT_VOICE,...(getSettings()||{})});
 const pickVoice=()=>{if(!synth)return null;const all=synth.getVoices(),c=cfg();return (c.voiceName&&all.find(v=>v.name===c.voiceName))||rankVoices(all)[0]||null};
 function pump(){
  if(!synth||speaking||!queue.length)return;
  queue.sort((a,b)=>a.p-b.p);const item=queue.shift(),c=cfg(),u=new SpeechSynthesisUtterance(item.text),v=pickVoice();
  if(v){u.voice=v;u.lang=v.lang}else u.lang='ja-JP';
  const hype=c.style==='hype';u.rate=(c.rate||1.05)*(hype?1.12:1);u.pitch=hype?1.15:1;u.volume=Math.max(0,Math.min(1,c.voiceVolume));
  speaking=item;u.onend=u.onerror=()=>{speaking=null;pump()};
  synth.speak(u);
 }
 const api={
  say(text,p=PRIORITY.status,{force=false}={}){
   const c=cfg();if(!text||!synth)return;if(!c.enabled&&!force&&p>PRIORITY.safety)return;
   if(p<=PRIORITY.signal&&speaking&&speaking.p>p){synth.cancel();speaking=null;queue=queue.filter(q=>q.p<=PRIORITY.status)}
   // Keep the queue short so old commentary never plays late.
   queue=queue.filter(q=>q.p<=PRIORITY.status||queue.length<3);
   queue.push({text,p});pump();
  },
  sayAll(items){for(const it of items)api.say(it.text,it.p)},
  beep(freq=880,ms=140){try{const c=cfg();audio=audio||new (globalThis.AudioContext||globalThis.webkitAudioContext)();const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=freq;g.gain.value=.25*c.beepVolume;o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+ms/1000)}catch{}},
  stop(){queue=[];speaking=null;try{synth?.cancel()}catch{}},
  voices(){return synth?rankVoices(synth.getVoices()):[]},
  current(){return pickVoice()},
  supported:!!synth
 };
 try{synth?.addEventListener?.('voiceschanged',()=>{})}catch{}
 return api;
}
