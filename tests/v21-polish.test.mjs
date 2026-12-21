import test from 'node:test';
import assert from 'node:assert/strict';
import {createCommentator,createVoice,speakPace,speakGap,PRIORITY} from '../voice.mjs';
import {gait,resetGait} from '../race-scene.mjs';
import {buildRaceField,raceStandings,raceResults} from '../core.mjs';

const cfg={style:'broadcast',frequency:'normal',enabled:true};
const score=(gap,rank=2,ghost=false,finished=false)=>[{id:'you',gap:0,rank},{id:'r1',name:'リョウ',gap,rank:ghost?null:1,ghost,finished}];
const state=(s,m,gap,rank=2,extra={})=>({s,meters:m,target:1000,scores:score(gap,rank),pace:300,lap:1,...extra});
test('one start, decisive overtake only, equality and jitter never announce',()=>{
 const c=createCommentator();
 assert.match(c.next(state(0,0,0),cfg)[0].text,/スタート/);
 assert.deepEqual(c.next(state(.3,2,3),cfg),[]);
 assert.deepEqual(c.next(state(.5,3,0),cfg),[]);
 assert.deepEqual(c.next(state(.7,4,-.8,1),cfg),[]);
 assert.deepEqual(c.next(state(1,6,-3,1),cfg),[]);
 assert.match(c.next(state(1.6,10,-4,1),cfg)[0].text,/リョウ.*1位/);
 assert.deepEqual(c.next(state(1.8,12,-5,1),cfg),[]);
});
test('ghosts and finished rivals do not create a competitive overtake',()=>{
 const c=createCommentator();c.next(state(0,0,4,1,{scores:score(4,1,true)}),cfg);
 assert.deepEqual(c.next(state(1,10,-9,1,{scores:score(-9,1,true)}),cfg),[]);
 assert.deepEqual(c.next(state(2,20,-10,1,{scores:score(-10,1,true)}),cfg),[]);
 const d=createCommentator();d.next(state(0,1,7),cfg);
 assert.deepEqual(d.next(state(1,25,-4,1,{scores:score(-4,1,false,true)}),cfg),[]);
});
test('a GPS jump does not queue stale thresholds, lap pace rounds correctly',()=>{
 const c=createCommentator();c.next(state(0,0,0),cfg);
 const out=c.next(state(1,917,0),cfg);
 assert.equal(out.length,1);assert.match(out[0].text,/83メートル/);
 assert.doesNotMatch(out[0].text,/500メートル|100メートル/);
 assert.deepEqual(c.next(state(1.2,919,0),cfg),[]);
 assert.equal(speakPace(299.7),'5分');
 assert.equal(speakPace(0),'計測中');assert.equal(speakGap(0.2),'1メートル未満');
});
test('no fictitious 0-second split, exact km/lap announced, no solo victory',()=>{
 const c=createCommentator();c.next(state(0,0,0,2,{target:3000}),cfg);
 assert.equal(c.next(state(60,1001,0,2,{target:3000,split:301}),cfg)[0].text,'1キロを通過、このキロは5分1秒。');
 const f=c.finish(1,false,cfg,{seconds:299.7})[0];
 assert.match(f.text,/ゴール.*5分/);assert.doesNotMatch(f.text,/優勝|1位/);
 assert.match(c.finish(1,true,cfg,{seconds:300})[0].text,/優勝/);
});
test('cancelled speech callbacks cannot clear the current signal',()=>{
 const old=globalThis.speechSynthesis,OldUtterance=globalThis.SpeechSynthesisUtterance,utterances=[];
 globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
 globalThis.speechSynthesis={getVoices:()=>[{name:'日本語',lang:'ja-JP'}],speak:u=>utterances.push(u),cancel:()=>{},addEventListener:()=>{}};
 const v=createVoice(()=>cfg);
 try{v.say('古い実況',PRIORITY.commentary);v.say('スタート',PRIORITY.signal);
  assert.equal(utterances.length,2);utterances[0].onend();v.say('現在順位',PRIORITY.status);
  assert.equal(utterances.length,2);utterances[1].onend();assert.equal(utterances[2].text,'現在順位');
 }finally{v.stop();globalThis.speechSynthesis=old;globalThis.SpeechSynthesisUtterance=OldUtterance}
});
test('runner motion is bounded, continuous, independent and freezes on pause',()=>{
 resetGait();const a=gait('you',0,0),b=gait('other',0,0);assert.notEqual(a.phase,b.phase);
 let prev=a.phase;for(let i=1;i<=60;i++){const g=gait('you',i*.05,i*1000/60);assert.ok(g.phase>=prev&&g.phase-prev<.18);prev=g.phase}
 const stop=gait('you',3,1100,true);assert.equal(stop.moving,false);assert.equal(gait('you',3,1600,true).phase,stop.phase);
 resetGait();assert.equal(gait('you',0,0).phase,a.phase);
});
test('existing CPU and PB scoring untouched, including ties and ghost exclusions',()=>{
 const field=buildRaceField(1000,300,null,{demo:true});
 const r=raceResults(field,300);assert.equal(r.find(x=>x.id==='you').rank,3);assert.equal(r.find(x=>x.ghost).rank,null);
 const live=raceStandings(field,500,150,1000);assert.equal(live.find(x=>x.id==='you').rank,3);
});
test('team menu preserves all six destinations and handles long team names safely',async()=>{
 const store=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}});
 const {createTeamUI}=await import('../team-ui.mjs');const ui=createTeamUI({me:()=>({name:'テスト',bib:'7'})});
 ui.click({team:'ask-yes'});ui.click({team:'to-create'});ui.input('name','<テストチーム>');ui.click({team:'create'});
 const home=ui.markup();assert.match(home,/&lt;テストチーム&gt;/);assert.equal((home.match(/class="tm-tile tm-tile-/g)||[]).length,6);
 for(const id of ['members','internal','league','tasks','battle','versus']){ui.click({team:'view',id});assert.match(ui.markup(),/tm-subhead/);ui.click({team:'view',id:'home'})}
});
