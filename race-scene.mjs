import {prepareMotion,getRunnerFrame} from './runner-motion.mjs';
/* VILTA original chase-camera race renderer. Distance is always provided by the
   session; this module never reads GPS or invents an official race result. */
const clampScene=(n,a,b)=>Math.max(a,Math.min(b,n));
const lerp=(a,b,t)=>a+(b-a)*t;
const hash=n=>{const r=Math.sin(n*127.1+311.7)*43758.5453123;return r-Math.floor(r)};
export const COURSES={
 stadium:{label:'陸上競技場',description:'400mトラック・周回レース',stage:'stadium',loop:true},
 hakone:{label:'箱根風 山岳ロード',description:'山の緑と峠道・架空のロードコース',stage:'hakone'},
 coast:{label:'シーサイド',description:'海岸沿いを走るロードレース',stage:'coast'},
 forest:{label:'フォレスト',description:'緑豊かな林間コース',stage:'forest'},
 city:{label:'シティラン',description:'都市のリバーサイド',stage:'city'}
};
export const SCENES={
 coast:{name:'シーサイド',tag:'SEASIDE',sky:'#79aec5',horizon:'#dae7da',left:['#6a8b56','#75965d'],right:['#387d8b','#428a98'],shoulder:'#d9caba',road:['#666b69','#707674'],curb:'#eee3c8',fog:'#cfe1d9'},
 forest:{name:'フォレスト',tag:'FOREST',sky:'#8daea6',horizon:'#b9c8a3',left:['#4d6d46','#567c4b'],right:['#526c40','#5e7749'],shoulder:'#987a5b',road:['#7c7262','#857967'],curb:'#c6b28b',fog:'#becdb7'},
 hakone:{name:'箱根風 山岳ロード',tag:'MOUNTAIN',sky:'#82afc5',horizon:'#c0d5c3',left:['#526c40','#5e7749'],right:['#4d6d46','#567c4b'],shoulder:'#aaa99b',road:['#676f6c','#707674'],curb:'#f3ecd6',fog:'#c6d9cd'},
 city:{name:'シティラン',tag:'CITY',sky:'#b3a1a7',horizon:'#f1c9ab',left:['#9a9e9b','#8e9998'],right:['#578894','#67949e'],shoulder:'#b9b7ab',road:['#5d6369','#646a70'],curb:'#cec9b7',fog:'#d5c4b7'},
 stadium:{name:'陸上競技場',tag:'TRACK',sky:'#86b5ca',horizon:'#e4e5d5',left:['#67915b','#73975f'],right:['#678d56','#759359'],shoulder:'#dfc6a2',road:['#a64b39','#af513c'],curb:'#fff1d6',fog:'#e1e5d9'}
};
export function stageFor(course){return (COURSES[course]||COURSES.stadium).stage}
const routeShapes={
 hakone:[[.13,.91],[.42,.88],[.55,.77],[.25,.68],[.18,.56],[.48,.52],[.79,.58],[.86,.43],[.65,.33],[.39,.4],[.24,.24],[.48,.16],[.82,.10]],
 coast:[[.12,.86],[.28,.79],[.40,.68],[.45,.57],[.62,.48],[.75,.32],[.80,.15]],
 forest:[[.20,.90],[.44,.84],[.70,.72],[.33,.60],[.18,.49],[.36,.37],[.71,.31],[.78,.13]],
 city:[[.15,.87],[.40,.87],[.42,.73],[.69,.73],[.70,.45],[.31,.45],[.31,.24],[.82,.15]]
};
export const LAP_METERS=400;
const STRAIGHT=84.39,ARC=(LAP_METERS-2*STRAIGHT)/2,R=ARC/Math.PI;
export function trackPosition(m){
 const t=((m%LAP_METERS)+LAP_METERS)%LAP_METERS;
 if(t<STRAIGHT)return {x:t,y:0,heading:0};
 if(t<STRAIGHT+ARC){const a=(t-STRAIGHT)/R;return {x:STRAIGHT+R*Math.sin(a),y:R*(1-Math.cos(a)),heading:a}}
 if(t<2*STRAIGHT+ARC)return {x:STRAIGHT-(t-STRAIGHT-ARC),y:2*R,heading:Math.PI};
 const a=(t-2*STRAIGHT-ARC)/R;return {x:-R*Math.sin(a),y:R*(1+Math.cos(a)),heading:Math.PI+a};
}
export function trackLap(m,target){const total=Math.max(1,Math.ceil(target/LAP_METERS));return {lap:Math.min(total,Math.floor(Math.max(0,m)/LAP_METERS)+1),total,within:m>=target?((target%LAP_METERS)||LAP_METERS):((m%LAP_METERS)+LAP_METERS)%LAP_METERS}}
export function routePoint(p,course='hakone',target=400){
 if(course==='stadium'){const q=trackPosition(clampScene(p,0,1)*target);return [.20+.60*q.y/(2*R),.11+.78*(q.x+R)/(STRAIGHT+2*R)]}
 const points=routeShapes[course]||routeShapes.hakone,lengths=points.map((q,i)=>i?Math.hypot(q[0]-points[i-1][0],(q[1]-points[i-1][1])*1.2):0),total=lengths.reduce((a,b)=>a+b,0);
 let d=clampScene(p,0,1)*total;
 for(let i=1;i<points.length;i++){if(d<=lengths[i]){const t=d/lengths[i];return [lerp(points[i-1][0],points[i][0],t),lerp(points[i-1][1],points[i][1],t)]}d-=lengths[i]}
 return points.at(-1);
}
let skyImages={};
export function loadRaceArt(){if(typeof Image==='undefined')return;
 for(const stage of ['coast','forest','city','stadium','hakone']){const im=new Image();im.src='assets/horizon-'+stage+'.webp';skyImages[stage]=im;}
 for(const a of ['runners','props','surfaces','terrain']){const im=new Image();if(a==='runners'){if(typeof im.addEventListener==='function')im.addEventListener('load',()=>prepareMotion(im),{once:true});else im.onload=()=>prepareMotion(im)}im.src='assets/'+a+'.webp';skyImages[a]=im;}
}
export function setRaceArt(art){skyImages=art;if(art.runners?.naturalWidth)prepareMotion(art.runners)}
const ready=im=>im&&(im.complete===undefined||im.complete)&&(im.naturalWidth||im.width);
const atlasBoxes={"runners":[[0.067708,0.009766,0.115234,0.458984],[0.319661,0.007812,0.113932,0.470703],[0.572266,0.009766,0.11263,0.425781],[0.826172,0.009766,0.113932,0.470703],[0.067708,0.509766,0.115234,0.459961],[0.319661,0.509766,0.113281,0.469727],[0.572266,0.510742,0.11263,0.425781],[0.826172,0.510742,0.113932,0.469727]],"props":[[0.015625,0.004883,0.314453,0.480469],[0.380859,0.0,0.222005,0.491211],[0.648438,0.009766,0.351562,0.477539],[0.013672,0.498047,0.261068,0.478516],[0.298177,0.563477,0.360026,0.380859],[0.673177,0.591797,0.32487,0.357422]]};
export function setAtlasBoxes(boxes){Object.assign(atlasBoxes,boxes)}
function atlasRect(im,col,row,cols,rows,key){
 const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
 const b=atlasBoxes[key]?.[row*cols+col];
 if(b)return [b[0]*iw,b[1]*ih,b[2]*iw,b[3]*ih];
 return [iw*col/cols,ih*row/rows,iw/cols,ih/rows];
}
function atlasSprite(ctx,key,col,row,cols,rows,x,y,height,shadow=0){
 const im=skyImages[key];if(!ready(im))return false;
 const [sx,sy,sw,sh]=atlasRect(im,col,row,cols,rows,key),ww=height*sw/sh;
 if(shadow)oval(ctx,x,y+height*.006,ww*.44,Math.max(1,height*.025),'#122e2855');
 ctx.drawImage(im,sx,sy,sw,sh,x-ww/2,y-height,ww,height);return true;
}
function surface(ctx,stage,pts,worldStart,worldEnd,asset='surfaces',material=null){
 let im=skyImages[asset];if(!ready(im))return;
 const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,cell=iw/3,index=material??(stage==='forest'?1:stage==='stadium'?2:0);
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 if(bottom-top<.25||right-left<1)return;
 ctx.save();ctx.beginPath();ctx.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);ctx.closePath();ctx.clip();ctx.globalAlpha=asset==='surfaces'?.88:.86;
 const len=Math.max(.001,worldEnd-worldStart),period=asset==='terrain'?13:7,phase=((worldStart%period)+period)%period;let at=phase,remain=len,ap=0;
 while(remain>0.00001){const take=Math.min(remain,period-at),y=bottom-(ap+take)/len*(bottom-top),hh=take/len*(bottom-top);
  // texture swatch runs from near to far; map onto screen-space perspective strip
  ctx.drawImage(im,index*cell,at/period*ih,cell,Math.max(.5,take/period*ih),left,y-0.5,right-left,hh+1.0);remain-=take;ap+=take;at=0;
 }
 ctx.restore();
}
function polygon(ctx,pts,color){if(pts.length<3)return;ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);ctx.closePath();ctx.fill()}
function line(ctx,a,b,color,width=1){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke()}
function oval(ctx,x,y,rx,ry,color){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,Math.PI*2);ctx.fill()}
function textScene(ctx,text,x,y,size,color='#fcf5e8',align='center',weight='800'){ctx.font=weight+' '+size+'px Arial, sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(text,x,y)}
function ridge(ctx,w,hy,seed,color,height){const pts=[[0,hy+5]];for(let i=0;i<=20;i++)pts.push([i*w/20,hy-(hash(i+seed)*.65+.15)*height]);pts.push([w,hy+5]);polygon(ctx,pts,color)}
function sky(ctx,w,h,hy,stage,cam){
 const s=SCENES[stage],g=ctx.createLinearGradient(0,0,0,hy+30);g.addColorStop(0,s.sky);g.addColorStop(1,s.horizon);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 const art=skyImages[stage];if(art&&(art.complete===undefined||art.complete)&&(art.naturalWidth||art.width)){
   const iw=art.naturalWidth||art.width,ih=art.naturalHeight||art.height;
   const scale=Math.max(w/iw,(hy+18)/ih),dw=iw*scale,dh=ih*scale,offset=Math.sin(cam*.012)*Math.min(24,Math.max(0,(dw-w)*.35));
   ctx.drawImage(art,(w-dw)/2+offset,hy+18-dh,dw,dh);
 }else{
   ridge(ctx,w,hy,43,stage==='city'?'#78919c':'#799d97',hy*.32);ridge(ctx,w,hy,11,'#527d74',hy*.16);
   if(stage==='city')for(let i=0;i<23;i++){let x=i*w/22,hb=(.1+hash(i)*.45)*hy;ctx.fillStyle=i%2?'#77848a':'#8e9a9d';ctx.fillRect(x,hy-hb,w/19,hb)}
 }
 // Thin atmospheric wash at the vanishing point, not an overlay over the HUD.
 const fog=ctx.createLinearGradient(0,hy-20,0,hy+26);fog.addColorStop(0,'#e3e7df00');fog.addColorStop(.5,'#d3dbd344');fog.addColorStop(1,'#d3dbd300');ctx.fillStyle=fog;ctx.fillRect(0,hy-20,w,46);
}
function curvature(z){return 21*Math.sin(z/69)+10*Math.sin(z/33)+6*Math.sin(z/157)}
function slope(z){return 21/69*Math.cos(z/69)+10/33*Math.cos(z/33)+6/157*Math.cos(z/157)}
function makeProject(w,h,cam,stage){
 const f=h*.87,hy=h*(w<h*.8?.32:.36),height=3.0;
 if(stage==='stadium'){
  const at=trackPosition(cam),c=Math.cos(at.heading),s=Math.sin(at.heading);
  const project=(z,x=0,y=0)=>{const q=trackPosition(cam+z),px=q.x-Math.sin(q.heading)*x-at.x,py=q.y+Math.cos(q.heading)*x-at.y,forward=Math.max(1.1,px*c+py*s),side=-px*s+py*c;return [w*.5+f*side/forward,hy+f*(height-y)/forward]};
  return {hy,f,height,point:project,center:z=>project(z)[0],scale:z=>f/Math.max(1.1,(trackPosition(cam+z).x-at.x)*c+(trackPosition(cam+z).y-at.y)*s),far:82};
 }
 const strength=stage==='hakone'?1.35:stage==='coast'?.48:stage==='city'?.65:1;
 const center=z=>w*.5+f*strength*(curvature(cam+z)-curvature(cam)-slope(cam)*z)/Math.max(z,1.1);
 return {hy,f,height,point:(z,x=0,y=0)=>{z=Math.max(1.1,z);return [center(z)+f*x/z,hy+f*(height-y)/z]},center,scale:z=>f/Math.max(1.1,z),far:185};
}
function road(ctx,w,h,p,cam,stage){
 const s=SCENES[stage],half=stage==='stadium'?4.88:3.6;
 // Draw road strips far to near. Distance-based strips move with the session.
 let zFar=p.far;
 const strip=(z1,z2)=>{
   const a=p.point(z1,-half),b=p.point(z1,half),c=p.point(z2,half),d=p.point(z2,-half),tile=Math.floor((cam+(z1+z2)/2)/4),alt=Math.abs(tile%2);
   const nearY=Math.min(h+20,d[1]),farY=Math.max(p.hy,a[1]);if(farY>h+20||nearY<farY)return;const overlap=1.2; a[1]-=overlap;b[1]-=overlap;c[1]+=overlap;d[1]+=overlap;
   const leftPts=[[0,farY-overlap],[a[0],farY-overlap],[d[0],nearY+overlap],[0,nearY+overlap]],rightPts=[[b[0],farY-overlap],[w,farY-overlap],[w,nearY+overlap],[c[0],nearY+overlap]];
   polygon(ctx,leftPts,s.left[0]);polygon(ctx,rightPts,s.right[0]);
   if(z2<100){surface(ctx,stage,leftPts,cam+z2,cam+z1,'terrain',stage==='city'?2:0);surface(ctx,stage,rightPts,cam+z2,cam+z1,'terrain',['coast','city'].includes(stage)?1:0)}
   const outer=[p.point(z1,-half-1),p.point(z1,half+1),p.point(z2,half+1),p.point(z2,-half-1)];outer[0][1]-=overlap;outer[1][1]-=overlap;outer[2][1]+=overlap;outer[3][1]+=overlap;
   polygon(ctx,outer,s.shoulder);
   if(z2<45){surface(ctx,stage,outer,cam+z2,cam+z1,'terrain',2)}
   polygon(ctx,[a,b,c,d],s.road[0]);surface(ctx,stage,[a,b,c,d],cam+z2,cam+z1);
   const lane=(x,width,color)=>{const q=[p.point(z1,x-width),p.point(z1,x+width),p.point(z2,x+width),p.point(z2,x-width)];q[0][1]-=.75;q[1][1]-=.75;q[2][1]+=.75;q[3][1]+=.75;polygon(ctx,q,color)};
   lane(-half+.14,.055,s.curb);lane(half-.14,.055,s.curb);
   if(stage==='stadium'){for(let x=-3.66;x<4.8;x+=1.22)lane(x,.042,'#f1dbbf')}
   else if(stage!=='forest'&&Math.abs(tile%3)!==0)lane(0,.045,'#e8e2cc');
   if(stage==='coast'||stage==='city'||stage==='hakone'){
      const rr=half+1.5;line(ctx,p.point(z1,rr,.5),p.point(z2,rr,.5),'#d3d6c6',Math.max(.6,p.scale(z2)*.038));
   }
   if(z2>65){const fogAlpha=Math.round(Math.min(.18,(z2-65)/115*.18)*255).toString(16).padStart(2,'0');polygon(ctx,[[0,farY-overlap],[w,farY-overlap],[w,nearY+overlap],[0,nearY+overlap]],s.fog+fogAlpha)}
   if(z2<22&&!ready(skyImages.surfaces)){for(let k=0;k<13;k++){let zz=lerp(z2,z1,hash(tile*13+k)),xx=(hash(tile*21+k*5)-.5)*(half*1.8),pp=p.point(zz,xx);ctx.fillStyle=alt?'#ffffff09':'#121b2210';ctx.fillRect(pp[0],pp[1],p.scale(zz)*(.07+hash(k)*.1),Math.max(.6,p.scale(zz)*.025))}}
 };
 for(let z=p.far-5;z>2;z-=z>50?5:z>16?2:0.55){strip(zFar,z);zFar=z}
 strip(zFar,1.1);
 return half;
}
function tree(ctx,p,z,x,seed,kind){
 const [sx,sy]=p.point(z,x),scale=p.scale(z),H=(kind==='pine'?5.3:4.3)*(0.75+.55*hash(seed))*scale,wd=H*(kind==='pine'?.45:.8),trunk=Math.max(1,scale*.25);
 if(sx+wd<0||sx-wd>1e5||sy-H>1e5)return;
 if(atlasSprite(ctx,'props',kind==='pine'?1:(seed%2?0:2),0,3,2,sx,sy,H,1))return;
 oval(ctx,sx,sy,wd*.65,Math.max(.4,scale*.12),'#20342b55');
 polygon(ctx,[[sx-trunk,sy],[sx+trunk,sy],[sx+trunk*.5,sy-H*.57],[sx-trunk*.45,sy-H*.57]],'#554e3d');
 if(kind==='pine'){for(let i=0;i<3;i++){let y=sy-H*(.30+i*.21),r=wd*(1-i*.17);polygon(ctx,[[sx-r,y],[sx+r,y],[sx+r*.60,y-H*.20],[sx,y-H*.43],[sx-r*.58,y-H*.22]],['#345646','#476e4e','#63885c'][i]);polygon(ctx,[[sx,y-H*.43],[sx+r,y],[sx+r*.6,y-H*.2]],'#25483d88')}}
 else{oval(ctx,sx,sy-H*.69,wd*.51,H*.25,'#3b6149');oval(ctx,sx-wd*.22,sy-H*.61,wd*.44,H*.23,'#477254');oval(ctx,sx+wd*.25,sy-H*.69,wd*.35,H*.27,'#6b8e66');oval(ctx,sx-wd*.1,sy-H*.84,wd*.37,H*.19,'#77976b')}
}
function building(ctx,p,z,x,seed){const [sx,sy]=p.point(z,x),u=p.scale(z),W=(3.5+hash(seed)*3)*u,H=(6+hash(seed+53)*15)*u,dx=u*1.3,colors=['#aab1ae','#b5a99c','#85989a','#9da6a7'],col=colors[Math.floor(hash(seed+11)*4)];
 if(atlasSprite(ctx,'props',0,1,3,2,sx,sy,H,0))return;
 polygon(ctx,[[sx-W/2,sy],[sx+W/2,sy],[sx+W/2,sy-H],[sx-W/2,sy-H]],col);
 polygon(ctx,[[sx+W/2,sy],[sx+W/2+dx,sy-dx*.4],[sx+W/2+dx,sy-H-dx*.4],[sx+W/2,sy-H]],'#687982');
 polygon(ctx,[[sx-W/2,sy-H],[sx+W/2,sy-H],[sx+W/2+dx,sy-H-dx*.4],[sx-W/2+dx,sy-H-dx*.4]],'#d6d4c6');
 if(u>1.2){let rows=Math.floor(H/(u*1.15));for(let r=1;r<rows;r++)for(let c=0;c<3;c++){ctx.fillStyle=hash(seed+r*7+c)<.15?'#ead297':'#536b7888';ctx.fillRect(sx-W*.38+c*W*.25,sy-H+r*u*1.15,W*.15,Math.max(1,u*.55))}}
}
function signalPost(ctx,p,z,x,kind){let a=p.point(z,x),b=p.point(z,x,kind==='rail'?.8:4.7),u=p.scale(z);line(ctx,a,b,kind==='rail'?'#dce0d2':'#414e55',Math.max(1,u*.08));if(kind==='rail'){const q=p.point(z,x,.76);line(ctx,q,[q[0]+u*.14,q[1]],'#f1e8cb',Math.max(1,u*.1))}else{const tip=p.point(z,x+(x<0?1.4:-1.4),4.5);line(ctx,b,tip,'#475259',Math.max(1,u*.07));oval(ctx,tip[0],tip[1],u*.25,Math.max(.8,u*.11),'#f6ddaf')}}
function stadiumStand(ctx,p,z,x,seed){const s=p.scale(z),[sx,sy]=p.point(z,x),W=s*7,H=s*3.4,d=x<0?-s*1.6:s*1.6;if(atlasSprite(ctx,'props',1,1,3,2,sx,sy,H,0))return;polygon(ctx,[[sx-W/2,sy],[sx+W/2,sy],[sx+W/2+d,sy-H],[sx-W/2+d,sy-H]],'#bebeb2');for(let i=1;i<5;i++)line(ctx,[sx-W/2+d*i/5,sy-H*i/5],[sx+W/2+d*i/5,sy-H*i/5],i%2?'#697b88':'#324a58',Math.max(1,s*.18));if(s>2){for(let i=0;i<8;i++)oval(ctx,sx-W*.4+W*.1*i+d*.65,sy-H*.65,s*.09,s*.13,['#f4c66b','#c95746','#31475e'][Math.floor(hash(seed+i)*3)])}}
function rock(ctx,p,z,x,seed){const [sx,sy]=p.point(z,x),u=p.scale(z),r=u*(.3+hash(seed)*.6);if(atlasSprite(ctx,'props',2,1,3,2,sx,sy,r*1.5,1))return;polygon(ctx,[[sx-r,sy],[sx+r,sy],[sx+r*.5,sy-r*.9],[sx-r*.3,sy-r*1.1]],'#b0b5a2');polygon(ctx,[[sx+r,sy],[sx+r*.5,sy-r*.9],[sx-r*.3,sy-r*1.1]],'#737e74')}
function gate(ctx,p,z,distance,roadHalf,stage){
 const a=p.point(z,-roadHalf-.18),b=p.point(z,roadHalf+.18),ta=p.point(z,-roadHalf-.18,4.4),tb=p.point(z,roadHalf+.18,4.4),u=p.scale(z);
 if(z<1.6||a[1]<p.hy)return;
 // Checkered finish line and a freestanding goal gantry anchored to the road.
 for(let i=0;i<12;i++)for(let j=0;j<2;j++){const x=-roadHalf+i*roadHalf/6,xx=x+roadHalf/6;polygon(ctx,[p.point(z+j*.45,x),p.point(z+j*.45,xx),p.point(z+(j+1)*.45,xx),p.point(z+(j+1)*.45,x)],(i+j)%2?'#f7f0df':'#182b3a')}
 const thick=Math.max(2,u*.24);line(ctx,a,ta,'#1c2e3b',thick*1.8);line(ctx,b,tb,'#1c2e3b',thick*1.8);
 line(ctx,a,ta,'#e8e3d5',thick);line(ctx,b,tb,'#e8e3d5',thick);
 const y=ta[1],hh=Math.max(5,u*.95),x=ta[0],width=tb[0]-ta[0];ctx.fillStyle='#151e2a';ctx.fillRect(x-thick,y-hh*.55,width+thick*2,hh);ctx.fillStyle='#db523d';ctx.fillRect(x-thick,y+hh*.33,width+thick*2,Math.max(1,hh*.12));
 if(width>25)textScene(ctx,'FINISH',x+width/2,y-hh*.1,Math.max(8,Math.min(38,hh*.70)),'#fff4d9');
 for(let i=0;i<5;i++){let sx=x+width*.08+i*u*.27;ctx.fillStyle=i%2?'#f3e7d3':'#d8533c';ctx.fillRect(sx,y-hh*.35,Math.max(1,u*.22),Math.max(1,u*.22))}
}
function limb(ctx,a,b,c,width,skin,shade,shoe){
 const points=[a,b,c];
 ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#14232b55';ctx.lineWidth=width*1.18;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);ctx.stroke();
 line(ctx,a,b,skin,width);line(ctx,b,c,shade,width*.82);
 if(shoe){ctx.strokeStyle='#e8e3d5';ctx.lineWidth=width*.86;ctx.beginPath();ctx.moveTo(c[0]-width*.22,c[1]);ctx.lineTo(c[0]+width*.52,c[1]+width*.16);ctx.stroke();line(ctx,[c[0]-width*.25,c[1]+width*.34],[c[0]+width*.55,c[1]+width*.38],'#263e49',Math.max(1,width*.18))}
}
// Each runner's stride follows the distance it actually covers, so legs never slide:
// a runner that is not advancing stands still, a faster runner turns its legs over faster.
const gaitState=new Map();
const STRIDE_PER_FRAME=.62;
export function gait(id,meters,now=(globalThis.performance?.now?.()??Date.now()),stopped=false){
 let g=gaitState.get(id);
 if(!g||meters<g.m-5){const seed=[...String(id)].reduce((a,c)=>a+c.charCodeAt(0),0);g={m:meters,lastMove:-Infinity,phase:hash(seed)*4,t:now,v:0};gaitState.set(id,g)}
 const dm=Math.max(0,meters-g.m),dt=clampScene((now-g.t)/1000,0,.15);g.t=now;g.m=meters;
 if(stopped){g.v=0;return {phase:g.phase,moving:false}}
 if(dm>.002)g.lastMove=now;
 if(dt>0){
  const instant=Math.min(10*STRIDE_PER_FRAME,dm/dt),k=1-Math.exp(-dt/.09);
  g.v=lerp(g.v,instant,k);
  if(now-g.lastMove>180)g.v*=Math.exp(-dt/.07);
  g.phase+=Math.min(10,g.v/STRIDE_PER_FRAME)*dt;
 }
 return {phase:g.phase,moving:g.v>.08&&now-g.lastMove<300};
}
export function resetGait(){gaitState.clear()}
// Tags are laid out after runners, with nearer athletes first. No overlapping
// labels or unclipped text; the full field remains in the leaderboard.
let tags=[];
function nameTag(ctx,sx,labelY,name,bib,color,H){
 const fs=Math.round(Math.max(10,Math.min(13,H*.12))),cw=ctx.canvas?.width||1e5;
 ctx.font='700 '+fs+'px Arial, sans-serif';
 let display=String(name),maxText=Math.min(cw*.34,128);
 while(display.length>1&&ctx.measureText(display).width>maxText)display=display.slice(0,-2)+'…';
 const nameW=ctx.measureText(display).width+14,bibW=bib?Math.max(24,String(bib).length*fs*.64+9):0,ww=nameW+bibW;
 const tx=clampScene(sx,ww/2+3,cw-ww/2-3),h=fs+9;
 if(sx<0||sx>cw||labelY<15)return;
 tags.push({sx,tx,y:labelY,ww,h,fs,display,bib,bibW,nameW,color,H});
}
function renderTags(ctx){
 const used=[];
 for(const t of tags.sort((a,b)=>b.H-a.H)){
  const {sx,tx,ww,h,fs,display,bib,bibW,nameW,color}=t;
  let y=t.y,ok=false;
  for(let step=0;step<3;step++,y-=h+4){if(y<h||used.some(r=>Math.abs(tx-r.x)<(ww+r.w)/2+3&&Math.abs(y-r.y)<(h+r.h)/2+3))continue;ok=true;break}
  if(!ok)continue;used.push({x:tx,y,w:ww,h});
  const x=tx-ww/2;
  ctx.fillStyle='#0d202eea';ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();
  if(ctx.roundRect)ctx.roundRect(x,y-h/2,ww,h,5);else ctx.rect(x,y-h/2,ww,h);ctx.fill();ctx.stroke();
  if(bib){ctx.fillStyle='#f5f0e5';ctx.fillRect(x+3,y-h/2+3,bibW-5,h-6);textScene(ctx,String(bib),x+bibW/2,y,fs*.88,'#152331')}
  textScene(ctx,display,x+bibW+nameW/2,y,fs,'#fff','center','700');
  line(ctx,[tx,y+h/2],[sx,t.y+h/2+5],color,1);
 }
}
function runner(ctx,p,z,x,phase,name,rival,stopped,color='#ffd47c',hue=0,bib=''){
 if(z<1.8||z>173)return;
 const [sx,ground]=p.point(z,x),u=p.scale(z),H=u*1.76;if(H<4)return;
 const pos=stopped?1:phase;
 const lift=stopped?0:(1-Math.cos(pos*Math.PI))*H*.008;
 const sway=stopped?0:Math.sin(pos*Math.PI/2)*H*.007;
 const im=skyImages.runners,ghost=rival&&(name.startsWith('PB')||name==='自己ベスト'||name==='ペースメーカー');
 // Fixed cell scale keeps the head/torso the same size between poses. The
 // in-between atlas interpolates limbs instead of abruptly switching crops.
 if(ready(im)){
  const ww=H*(im.naturalWidth||im.width)/(im.naturalHeight||im.height)/2/.96,hh=H/.96;
  oval(ctx,sx,ground+H*.009,H*.14,H*.027,'#122a3255');
  ctx.save();ctx.globalAlpha=ghost?.72:1;ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  const pose=getRunnerFrame(rival?1:0,pos,rival&&!ghost?color:null),dx=sx-ww/2+sway,dy=ground-hh*.97-lift;
  if(pose)ctx.drawImage(pose,dx,dy,ww,hh);
  else{const iw=(im.naturalWidth||im.width)/4,ih=(im.naturalHeight||im.height)/2,frame=Math.floor(((pos%4)+4)%4);ctx.drawImage(im,frame*iw,(rival?1:0)*ih,iw,ih,dx,dy,ww,hh)}
  ctx.restore();if(rival&&name&&H>14)nameTag(ctx,sx,ground-H-10,name,bib,color,H);
  return;
 }
 // Fallback is articulated when the original sprite is still loading.
 phase*=Math.PI/2;
 let f=stopped?0:Math.sin(phase),k=stopped?0:Math.cos(phase),bob=stopped?0:Math.abs(k)*H*.022,hip=ground-H*.43-bob,shoulder=ground-H*.77-bob,head=ground-H*.91-bob,b=H*.125;
 const shirt=rival?color:'#d94d3d',dark=rival?'#a36e2e':'#942e28',edge=rival?'#f2d29a':'#ee8062',short=rival?'#173746':'#172c3d',skin='#b98f70',skinLight='#d4af8c';
 oval(ctx,sx,ground+u*.03,H*.23,H*.051,'#172a3255');
 // Back-view articulated arms and legs alternate their gait and depth.
 const leg=(side,sign)=>{let xx=sx+side*b*.50,sw=f*sign,ext=k*sign;let knee=[xx+side*b*.12+sw*b*.18,hip+H*(.23-sw*.075)],foot=[xx+side*b*.23+ext*b*.34,ground-H*(.04+.12*Math.max(0,sw))];limb(ctx,[xx,hip],knee,foot,H*.065,skinLight,skin,true)};
 const arm=(side,sign)=>{let xx=sx+side*b*.94,sw=f*sign;let elbow=[xx+side*b*(.36+sw*.23),shoulder+H*(.18+sw*.055)],hand=[xx+side*b*(.06-sw*.26),shoulder+H*(.24-sw*.08)];limb(ctx,[xx,shoulder+H*.03],elbow,hand,H*.052,skinLight,skin,false)};
 if(f>0){leg(-1,1);arm(1,-1)}else{leg(1,-1);arm(-1,1)}
 // Shorts, shaded torso with a central air-mesh stripe, shoulder highlights and bib.
 polygon(ctx,[[sx-b*.96,hip-H*.065],[sx+b*.96,hip-H*.065],[sx+b*.90,hip+H*.12],[sx+b*.15,hip+H*.12],[sx,hip+H*.025],[sx-b*.15,hip+H*.12],[sx-b*.9,hip+H*.12]],short);
 polygon(ctx,[[sx-b,shoulder+H*.025],[sx-b*.49,shoulder-H*.025],[sx+b*.49,shoulder-H*.025],[sx+b,shoulder+H*.025],[sx+b*.68,hip-H*.036],[sx-b*.68,hip-H*.036]],shirt);
 polygon(ctx,[[sx-b,shoulder+H*.025],[sx-b*.55,shoulder-H*.02],[sx-b*.33,hip-H*.036],[sx-b*.68,hip-H*.036]],dark);
 polygon(ctx,[[sx+b*.49,shoulder-H*.025],[sx+b,shoulder+H*.025],[sx+b*.68,hip-H*.036],[sx+b*.46,hip-H*.036]],edge);
 if(H>28){ctx.fillStyle='#f2eadb';ctx.fillRect(sx-b*.54,shoulder+H*.085,b*1.08,H*.099);textScene(ctx,rival?(bib||'00'):'V!',sx,shoulder+H*.137,Math.max(6,H*.061),'#162c3b')}
 if(f>0){leg(1,-1);arm(-1,1)}else{leg(-1,1);arm(1,-1)}
 ctx.fillStyle=skin;ctx.fillRect(sx-H*.033,head+H*.04,H*.066,H*.095);
 oval(ctx,sx,head,H*.080,H*.090,'#1d292d');oval(ctx,sx+H*.014,head+H*.004,H*.066,H*.081,'#343b37');
 if(rival&&name&&H>12)nameTag(ctx,sx,head-H*.2,name,bib,color,H)
}
export function drawRaceFrame(canvas,{meters=0,target=1000,opponent=0,rivals=null,course='stadium',time=0,paused=false,rivalName='CPU',finishing=false,quality=1,playerPaused=false}={}){
 const ctx=canvas?.getContext?.('2d');if(!ctx||typeof ctx.createLinearGradient!=='function')return;
 const box=canvas.getBoundingClientRect?.(),dpr=Math.min(1.6,globalThis.devicePixelRatio||1)*clampScene(quality,.72,1);
 let w=canvas.width,h=canvas.height;if(box?.width>0&&box?.height>0){w=Math.round(box.width*dpr);h=Math.round(box.height*dpr);if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h}
 if(!w||!h)return;
 tags=[];
 const stage=stageFor(course,meters/Math.max(1,target)),cam=meters-7.2,p=makeProject(w,h,cam,stage);
 sky(ctx,w,h,p.hy,stage,cam);
 // Fill the ground at the horizon before the perspective strips to avoid a
 // bright seam between the sky photograph and the road.
 const ground=ctx.createLinearGradient(0,p.hy+7,0,p.hy+55);ground.addColorStop(0,SCENES[stage].fog);ground.addColorStop(1,SCENES[stage].left[0]);ctx.fillStyle=ground;ctx.fillRect(0,p.hy+12,w,h-p.hy-12);
 const roadHalf=road(ctx,w,h,p,cam,stage);
 // Props are anchored to absolute virtual meters and approach the camera.
 const objects=[];
 let base=Math.floor(cam/8)*8;
 for(let abs=base;abs<cam+Math.min(170,p.far-3);abs+=8){const z=abs-cam;if(z<2.5)continue;const seed=Math.floor(abs/8),add=(type,x)=>objects.push({z,x,seed,type});
  if(stage==='coast'){if(seed%2===0)add('tree',-roadHalf-3.0-hash(seed)*3);if(seed%3===0)add('pine',-roadHalf-7-hash(seed)*4);if(seed%3===0)add('rock',roadHalf+2.5);add('rail',roadHalf+1.4)}
  else if(stage==='hakone'){if(seed%2===0)add('pine',-roadHalf-3-hash(seed)*3);add('pine',roadHalf+4+hash(seed+17)*2);if(seed%3===0)add('rock',-roadHalf-1.6);add('rail',roadHalf+1.4)}
  else if(stage==='forest'){add('pine',-roadHalf-3-hash(seed)*3);add('pine',roadHalf+3+hash(seed+17)*3);if(seed%3===0)add('rock',-roadHalf-1.6)}
  else if(stage==='city'){if(seed%2===0)add('building',-roadHalf-6-hash(seed)*4);if(seed%4===0)add('building',-roadHalf-13-hash(seed+2)*4);if(seed%3===0)add('lamp',-roadHalf-1.2);add('rail',roadHalf+1.4);if(seed%4===0)add('lamp',roadHalf+1.2)}
  else {if(seed%2===0){add('stand',-roadHalf-6.5);add('stand',roadHalf+6.5)}if(seed%3===0)add('lamp',roadHalf+2)}
 }
 // Mark the real virtual start coordinate, not an artificial lap reset.
 const startZ=-cam;
 if(meters<6&&startZ>1.4&&startZ<p.far-2){
  for(let i=0;i<12;i++){const a=-roadHalf+i*roadHalf/6,b=a+roadHalf/6;polygon(ctx,[p.point(startZ,a),p.point(startZ,b),p.point(startZ+.32,b),p.point(startZ+.32,a)],i%2?'#142a35':'#f6eed9')}
 }
 const goalZ=target-cam;if(goalZ>1.4&&goalZ<Math.min(178,p.far-2))objects.push({z:goalZ,type:'gate'});
 // Render only the actual relative distance: a far-ahead rival disappears in
 // the distance, and a rival behind the camera appears on the mini-map/HUD.
 const field=rivals||[{meters:opponent,name:rivalName,lane:1.4,color:'#ffd47c',hue:0}];
 for(const r of field){const z=r.meters-cam;if(!r.finished&&z>3.2&&z<Math.min(172,p.far-4))objects.push({z,type:'rival',x:r.lane??1.4,r})}
 objects.push({z:7.2,type:'you',x:0});
 objects.sort((a,b)=>b.z-a.z);
 for(const o of objects){switch(o.type){case'tree':tree(ctx,p,o.z,o.x,o.seed,'broad');break;case'pine':tree(ctx,p,o.z,o.x,o.seed,'pine');break;case'rock':rock(ctx,p,o.z,o.x,o.seed);break;case'building':building(ctx,p,o.z,o.x,o.seed);break;case'rail':signalPost(ctx,p,o.z,o.x,'rail');break;case'lamp':signalPost(ctx,p,o.z,o.x,'lamp');break;case'stand':stadiumStand(ctx,p,o.z,o.x,o.seed);break;case'gate':gate(ctx,p,o.z,target-meters,roadHalf,stage);break;case'rival':{const g=gait(o.r.id||o.r.name,o.r.meters,undefined,paused||o.r.finished);runner(ctx,p,o.z,o.x,g.phase,o.r.ghost?(o.r.id==='pacer'?'ペースメーカー':'自己ベスト'):o.r.name,true,!g.moving||o.r.finished,o.r.color,o.r.hue,o.r.ghost?'':o.r.bib);break}case'you':{const g=gait('you',meters,undefined,paused||playerPaused);runner(ctx,p,o.z,o.x,g.phase,'YOU',false,!g.moving);break}}}
 renderTags(ctx);
 // Slight vignette is part of the scene, preserving the original game UI.
 const vignette=ctx.createLinearGradient(0,h*.64,0,h);vignette.addColorStop(0,'#14243200');vignette.addColorStop(1,'#14243255');ctx.fillStyle=vignette;ctx.fillRect(0,h*.64,w,h*.36);
 if(finishing){ctx.fillStyle='#f6e9ce22';ctx.fillRect(0,0,w,h)}
}
export function drawRaceMiniMap(canvas,progress,rivals,course='stadium',target=400){
 const c=canvas?.getContext?.('2d');if(!c||typeof c.arc!=='function')return;const w=canvas.width,h=canvas.height;c.clearRect(0,0,w,h);
 const loop=course==='stadium',routeTarget=loop?LAP_METERS:target;
 const poly=(portion=1)=>{c.beginPath();for(let i=0;i<=100;i++){const t=i/100*portion,[x,y]=routePoint(t,course,routeTarget);i?c.lineTo(x*w,y*h):c.moveTo(x*w,y*h)}};
 c.lineCap='round';c.lineJoin='round';c.strokeStyle='#13202c';c.lineWidth=10;poly();c.stroke();c.strokeStyle='#c9cbc3';c.lineWidth=5;poly();c.stroke();
 c.strokeStyle='#e6664e';c.lineWidth=3;const pathProgress=loop?trackLap(progress*target,target).within/LAP_METERS:clampScene(progress,0,1);poly(pathProgress);c.stroke();
 const goal=routePoint(1,course,target),gx=goal[0]*w,gy=goal[1]*h;
 c.fillStyle='#142330';c.fillRect(gx-9,gy-8,18,16);
 for(let a=0;a<3;a++)for(let b=0;b<2;b++){c.fillStyle=(a+b)%2?'#192b39':'#f8f2e3';c.fillRect(gx-8+a*5,gy-7+b*6,5,6)}
 textScene(c,'GOAL',Math.min(w-19,Math.max(19,gx)),gy>h*.81?gy-15:gy+17,10,'#fff1d8','center');
 const dot=(p,color,r)=>{const [x,y]=routePoint(p,course,target);oval(c,x*w,y*h,r+1,r+1,'#132331');oval(c,x*w,y*h,r,r,color)};
 const rs=Array.isArray(rivals)?rivals:[{meters:rivals*target,color:'#ffd06e'}];
 for(const r of rs)if(!r.finished)dot(r.meters/target,r.color,3.5);
 dot(progress,'#ff7059',5.5);
}
