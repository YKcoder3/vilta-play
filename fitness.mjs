// VILTA practice timing, independently generated tones; not a certified test.
export function trainingSchedule(kind){
 const out=[];let time=0,completed=0;
 const add=(seconds,phase,stage,speed,meters=0)=>{time+=seconds;completed+=meters;out.push({time,phase,stage,speed,meters:completed})};
 if(kind==='shuttle'){
  for(let level=1;level<=26;level++){
   const speed=8.5+(level-1)*.5,seconds=72/speed,reps=Math.round(60/seconds);
   for(let i=0;i<reps;i++)add(seconds,'turn',level,speed,20);
  }
 }else if(kind==='yoyo'){
  const levels=[[5,10,1],[9,12,1],[11,13,2],[12,13.5,3],[13,14,4],...Array.from({length:13},(_,i)=>[14+i,14.5+i*.5,8])];
  for(const [level,speed,reps] of levels)for(let i=0;i<reps;i++){
   add(72/speed,'turn',level,speed);
   add(72/speed,'recover',level,speed,40);
   add(10,'start',level,speed);
  }
 }else throw new Error('Unknown practice');
 return out;
}
export function fitnessProgress(schedule,elapsed){
 let n=0;while(n<schedule.length&&schedule[n].time<=elapsed)n++;
 const last=schedule[n-1],next=schedule[n];
 return {n,meters:last?.meters||0,stage:next?.stage||last?.stage||1,speed:next?.speed||last?.speed||0,recover:last?.phase==='recover',remaining:next?Math.max(0,next.time-elapsed):0,done:!next};
}
