// Motion-compensated in-between frames from VILTA's original runner atlas.
// This is a presentation-only cache: no race state, positions or results change.
const W=144,H=192,STEP=12,SUB=5,clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const canvas=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c};
const offset=(x,y)=>(y*W+x)*4;
const lum=(a,i)=>.25*a[i]+.5*a[i+1]+.25*a[i+2];
function flow(a,b){
 const gw=Math.ceil(W/STEP)+1,gh=Math.ceil(H/STEP)+1,grid=new Float32Array(gw*gh*2);
 const score=(x,y,dx,dy)=>{
  let error=0,weight=0;
  for(let py=-6;py<=6;py+=3)for(let px=-6;px<=6;px+=3){
   const ax=x+px,ay=y+py,bx=ax+dx,by=ay+dy;
   if(ax<0||ay<0||ax>=W||ay>=H||bx<0||by<0||bx>=W||by>=H)continue;
   const i=offset(ax,ay),j=offset(bx,by),aa=a[i+3]/255,ba=b[j+3]/255;
   if(aa+ba<.1)continue;
   error+=Math.abs(aa-ba)*100+Math.abs(lum(a,i)-lum(b,j))*Math.min(aa,ba);weight++;
  }
  return weight?error/weight+(dx*dx+dy*dy)*.065:1e4;
 };
 for(let gy=0;gy<gh;gy++)for(let gx=0;gx<gw;gx++){
  const x=Math.min(W-1,gx*STEP),y=Math.min(H-1,gy*STEP),i=(gy*gw+gx)*2;
  let alpha=0;for(let py=-6;py<=6;py+=3)for(let px=-6;px<=6;px+=3){alpha+=a[offset(clamp(x+px,0,W-1),clamp(y+py,0,H-1))+3]}
  if(alpha<120)continue;
  let best=score(x,y,0,0),bx=0,by=0;
  // Keep the stable upper body anchored; the legs get a wider motion search.
  const radius=y<H*.46?12:24;
  for(let dy=-radius;dy<=radius;dy+=6)for(let dx=-radius;dx<=radius;dx+=6){const s=score(x,y,dx,dy);if(s<best){best=s;bx=dx;by=dy}}
  const ox=bx,oy=by;
  for(let dy=-4;dy<=4;dy+=2)for(let dx=-4;dx<=4;dx+=2){const s=score(x,y,ox+dx,oy+dy);if(s<best){best=s;bx=ox+dx;by=oy+dy}}
  grid[i]=bx;grid[i+1]=by;
 }
 return {grid,gw,gh};
}
function vector(f,x,y){const gx=x/STEP,gy=y/STEP,ix=Math.floor(gx),iy=Math.floor(gy),u=gx-ix,v=gy-iy;
 const at=(xx,yy,k)=>f.grid[(Math.min(f.gh-1,yy)*f.gw+Math.min(f.gw-1,xx))*2+k],l=(a,b,t)=>a+(b-a)*t;
 return [0,1].map(k=>l(l(at(ix,iy,k),at(ix+1,iy,k),u),l(at(ix,iy+1,k),at(ix+1,iy+1,k),u),v));
}
function sample(a,x,y,out){
 if(x<0||y<0||x>=W-1||y>=H-1){out.fill(0);return}
 const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;
 const i=offset(ix,iy),j=i+4,k=i+W*4,l=k+4;
 for(let n=0;n<4;n++)out[n]=(a[i+n]*(1-u)+a[j+n]*u)*(1-v)+(a[k+n]*(1-u)+a[l+n]*u)*v;
}
function tween(a,b,ab,ba,t){
 const c=canvas(),ctx=c.getContext('2d'),im=ctx.createImageData(W,H),dst=im.data;
 const p=new Float32Array(4),q=new Float32Array(4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const [dx,dy]=vector(ab,x,y),[ex,ey]=vector(ba,x,y);
  sample(a,x-dx*t,y-dy*t,p);sample(b,x-ex*(1-t),y-ey*(1-t),q);
  const i=offset(x,y),wa=p[3]*(1-t),wb=q[3]*t,alpha=wa+wb;
  if(alpha<3)continue;
  for(let n=0;n<3;n++)dst[i+n]=(p[n]*wa+q[n]*wb)/alpha;
  dst[i+3]=alpha;
 }
 ctx.putImageData(im,0,0);return c;
}
let atlas=null,rows=null,generation=0;
function originals(image,row){
 const iw=image.naturalWidth||image.width,ih=image.naturalHeight||image.height;
 return Array.from({length:4},(_,i)=>{const c=canvas(),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,iw*i/4,ih*row/2,iw/4,ih/2,0,0,W,H);return {c,data:ctx.getImageData(0,0,W,H).data}});
}
export function prepareMotion(image){
 if(!image||!image.naturalWidth||typeof document==='undefined'||image===atlas)return;
 atlas=image;const token=++generation;rows=[];
 try{for(let r=0;r<2;r++){const src=originals(image,r);rows.push({src,frames:src.map(x=>[x.c])})}}catch{rows=null;return}
 let index=0;
 const run=()=>{
  if(token!==generation||!rows||index>=8)return;
  const row=rows[Math.floor(index/4)],i=index%4,a=row.src[i],b=row.src[(i+1)%4];
  try{const ab=flow(a.data,b.data),ba=flow(b.data,a.data);row.frames[i]=[a.c,...Array.from({length:SUB-1},(_,k)=>tween(a.data,b.data,ab,ba,(k+1)/SUB))]}catch{}
  index++;if(index<8)schedule();
 };
 const schedule=()=>{if(globalThis.requestIdleCallback)requestIdleCallback(run,{timeout:250});else setTimeout(run,24)};
 schedule();
}
export function getRunnerFrame(row,phase,color=null){
 const sequence=rows?.[row];if(!sequence)return null;
 const pos=((phase%4)+4)%4,i=Math.floor(pos),frames=sequence.frames[i];
 const pose=frames[Math.min(frames.length-1,Math.floor((pos-i)*frames.length))];return color&&row===1?kit(pose,color):pose;
}

// The original rivals share a gold jersey. Match the established bib colour
// to their kit without tinting exposed skin, shorts or shoes. Cache by pose,
// so this work is never repeated every render.
const tintCache=new WeakMap();
function kit(pose,color){
 if(!/^#[\da-f]{6}$/i.test(color||''))return pose;
 let variants=tintCache.get(pose);if(!variants){variants=new Map();tintCache.set(pose,variants)}
 if(variants.has(color))return variants.get(color);
 const target=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 try{
  const c=canvas(),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(pose,0,0);
  const im=ctx.getImageData(0,0,W,H),d=im.data;
  for(let y=Math.floor(H*.15);y<H*.455;y++)for(let x=Math.floor(W*.365);x<W*.635;x++){
   const i=offset(x,y),r=d[i],g=d[i+1],b=d[i+2];
   // The shirt is yellow/orange with a strongly saturated red/green component;
   // exclude shadows, white accents, and the outer edges near the arms.
   if(d[i+3]<20||r<g||g-b<22||r-b<48||r-g>100)continue;
   const edge=Math.min(1,(x-W*.365)/5,(W*.635-x)/5,(y-H*.15)/5,(H*.455-y)/4);
   const light=clamp((r*.28+g*.58+b*.14)/152,.29,1.35),weight=.82*edge;
   for(let n=0;n<3;n++)d[i+n]=d[i+n]*(1-weight)+clamp(target[n]*light,0,255)*weight;
  }
  ctx.putImageData(im,0,0);variants.set(color,c);return c;
 }catch{return pose}
}
