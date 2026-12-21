// Real street maps for VILTA (MapLibre GL JS + OpenFreeMap vector tiles, no API key).
// The library is loaded only when a map is shown, so the rest of the app stays light.
// Every function degrades to a plain route drawing when the map cannot load (offline, blocked tiles).

export const MAP_STYLE='https://tiles.openfreemap.org/styles/liberty';
const R=6371000,rad=d=>d*Math.PI/180;
export function haversine(a,b){
 const dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon),x=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
 return 2*R*Math.asin(Math.min(1,Math.sqrt(x)));
}

// Demo route: one lap of the Imperial Palace running loop in Tokyo (about 5 km), used only for demo runs.
const PALACE_LOOP=[[35.6777,139.7548],[35.6789,139.7566],[35.6812,139.7584],[35.6845,139.7610],[35.6868,139.7618],[35.6893,139.7600],[35.6912,139.7572],[35.6921,139.7540],[35.6914,139.7502],[35.6900,139.7468],[35.6871,139.7447],[35.6840,139.7436],[35.6812,139.7443],[35.6792,139.7465],[35.6779,139.7497],[35.6774,139.7524],[35.6777,139.7548]].map(([lat,lon])=>({lat,lon}));
const LOOP_LEN=PALACE_LOOP.slice(1).reduce((a,p,i)=>a+haversine(PALACE_LOOP[i],p),0);
export const DEMO_ROUTE_NAME='皇居ランの例';
// Position on the demo loop after `meters`, repeating the loop for long runs.
export function demoPosition(meters){
 let m=((meters%LOOP_LEN)+LOOP_LEN)%LOOP_LEN;
 for(let i=1;i<PALACE_LOOP.length;i++){const a=PALACE_LOOP[i-1],b=PALACE_LOOP[i],d=haversine(a,b);if(m<=d){const t=d?m/d:0;return {lat:a.lat+(b.lat-a.lat)*t,lon:a.lon+(b.lon-a.lon)*t}}m-=d}
 return {...PALACE_LOOP[0]};
}
// A timestamped demo route built from distance/time samples, sampled about every 25 m.
export function demoRoute(samples,created=Date.now()){
 if(!samples?.length)return [];
 const out=[],last=samples.at(-1);
 for(let m=0;m<=last.m;m+=25){
  const i=samples.findIndex(x=>x.m>=m),b=samples[Math.max(0,i)],a=samples[Math.max(0,i-1)];
  const s=b.m===a.m?b.s:a.s+(b.s-a.s)*(m-a.m)/(b.m-a.m);
  out.push({...demoPosition(m),t:created+s*1000,segment:out.length===0});
 }
 out.push({...demoPosition(last.m),t:created+last.s*1000});
 return out;
}

// ---- Route analysis ----
export function routeSegments(points){
 const segs=[];let cur=[];
 for(const p of points||[]){if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lon))continue;if(p.segment&&cur.length){segs.push(cur);cur=[]}cur.push(p)}
 if(cur.length)segs.push(cur);
 return segs;
}
export function routeBounds(points){
 const ps=(points||[]).filter(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon));
 if(!ps.length)return null;
 return [[Math.min(...ps.map(p=>p.lon)),Math.min(...ps.map(p=>p.lat))],[Math.max(...ps.map(p=>p.lon)),Math.max(...ps.map(p=>p.lat))]];
}
// Points at each whole kilometre along the route (for km markers).
export function kmMarkers(points){
 const out=[];let acc=0,next=1000;
 for(const seg of routeSegments(points))for(let i=1;i<seg.length;i++){
  const a=seg[i-1],b=seg[i],d=haversine(a,b);
  while(d>0&&acc+d>=next){const t=(next-acc)/d;out.push({km:next/1000,lat:a.lat+(b.lat-a.lat)*t,lon:a.lon+(b.lon-a.lon)*t});next+=1000}
  acc+=d;
 }
 return out;
}
// Pace-coloured pieces of the route: faster = green, steady = yellow, slower = coral (like a heat line).
export function paceFeatures(points){
 const feats=[],speeds=[];
 for(const seg of routeSegments(points))for(let i=1;i<seg.length;i++){
  const a=seg[i-1],b=seg[i],d=haversine(a,b),dt=((b.t||0)-(a.t||0))/1000;
  if(d<.5)continue;const sp=dt>0?d/dt:null;speeds.push(sp);
  feats.push({type:'Feature',properties:{speed:sp},geometry:{type:'LineString',coordinates:[[a.lon,a.lat],[b.lon,b.lat]]}});
 }
 const known=speeds.filter(x=>x>0).sort((a,b)=>a-b);
 const lo=known[Math.floor(known.length*.1)]||0,hi=known[Math.floor(known.length*.9)]||1;
 for(const f of feats){const sp=f.properties.speed;f.properties.t=sp>0&&hi>lo?Math.max(0,Math.min(1,(sp-lo)/(hi-lo))):.5}
 return feats;
}
const lineFC=points=>({type:'FeatureCollection',features:routeSegments(points).filter(s=>s.length>1).map(s=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:s.map(p=>[p.lon,p.lat])}}))});
const pointFC=list=>({type:'FeatureCollection',features:list.map(p=>({type:'Feature',properties:p.props||{},geometry:{type:'Point',coordinates:[p.lon,p.lat]}}))});

// ---- Library loading ----
let loading=null;
export function loadMapLibre(){
 if(globalThis.maplibregl)return Promise.resolve(globalThis.maplibregl);
 if(typeof document==='undefined')return Promise.reject(new Error('no document'));
 if(!loading)loading=new Promise((resolve,reject)=>{
  if(!document.querySelector('link[data-maplibre]')){const l=document.createElement('link');l.rel='stylesheet';l.href='vendor/maplibre-gl.css';l.dataset.maplibre='1';document.head.appendChild(l)}
  const s=document.createElement('script');s.src='vendor/maplibre-gl.js';s.async=true;
  s.onload=()=>globalThis.maplibregl?resolve(globalThis.maplibregl):reject(new Error('maplibre missing'));
  s.onerror=()=>{loading=null;reject(new Error('maplibre failed'))};
  document.head.appendChild(s);
 });
 return loading;
}

// Plain fallback drawing used when the street map is unavailable.
function fallback(el,points,message){
 const segs=routeSegments(points),b=routeBounds(points);
 if(!b){el.innerHTML='<div class="route-fallback"><p>'+message+'</p></div>';return}
 const W=640,H=400,cos=Math.cos(rad((b[0][1]+b[1][1])/2)),dx=Math.max(1e-5,(b[1][0]-b[0][0])*cos),dy=Math.max(1e-5,b[1][1]-b[0][1]),sc=Math.min((W-60)/dx,(H-60)/dy);
 const xy=p=>[(W-dx*sc)/2+(p.lon-b[0][0])*cos*sc,H-((H-dy*sc)/2+(p.lat-b[0][1])*sc)];
 const path=segs.map(s=>'M'+s.map(p=>xy(p).map(v=>v.toFixed(1)).join(' ')).join('L')).join('');
 const [sx,sy]=xy(segs[0][0]),[ex,ey]=xy(segs.at(-1).at(-1));
 el.innerHTML='<div class="route-fallback"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="走ったルート"><path d="'+path+'" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="'+path+'" fill="none" stroke="#e06d4e" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="'+sx+'" cy="'+sy+'" r="8" fill="#2fbf71" stroke="#fff" stroke-width="3"/><circle cx="'+ex+'" cy="'+ey+'" r="8" fill="#172b3d" stroke="#fff" stroke-width="3"/></svg><p>'+message+'</p></div>';
}

function dot(cls,label){const d=document.createElement('div');d.className='map-dot '+cls;if(label)d.innerHTML='<span>'+label+'</span>';return d}

// Static map of a finished run: pace-coloured route, start/finish, km markers, fitted to the route.
export async function showRouteMap(el,points,{note=''}={}){
 if(!el)return null;
 const ps=(points||[]).filter(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon));
 if(ps.length<2){el.innerHTML='<div class="route-fallback"><p>位置情報の記録がありません。</p></div>';return null}
 let gl;try{gl=await loadMapLibre()}catch{fallback(el,ps,'地図を読み込めないため、ルートの形だけを表示しています。');return null}
 if(!el.isConnected)return null;
 el.innerHTML='';
 let map;
 try{
  map=new gl.Map({container:el,style:MAP_STYLE,bounds:routeBounds(ps),fitBoundsOptions:{padding:36},attributionControl:{compact:true},cooperativeGestures:true,dragRotate:false});
  map.addControl(new gl.NavigationControl({showCompass:false}),'top-right');
  map.addControl(new gl.FullscreenControl(),'top-right');
 }catch{
  try{map?.remove()}catch{}
  el.classList.remove('maplibregl-map');
  fallback(el,ps,'地図を利用できないため、走ったルートの形を表示しています。');return null
 }
 map.on('error',()=>{if(!el.querySelector('.map-warn')){const w=document.createElement('p');w.className='map-warn';w.textContent='地図の一部を読み込めませんでした。';el.appendChild(w)}});
 map.on('load',()=>{
  map.resize();map.fitBounds(routeBounds(ps),{padding:44,duration:0,maxZoom:16.5});
  setTimeout(()=>{try{map.resize();map.fitBounds(routeBounds(ps),{padding:44,duration:0,maxZoom:16.5})}catch{}},350);
  map.addSource('route',{type:'geojson',data:lineFC(ps)});
  map.addSource('pace',{type:'geojson',data:{type:'FeatureCollection',features:paceFeatures(ps)}});
  map.addLayer({id:'route-casing',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],12,6,17,12]}});
  map.addLayer({id:'route-pace',type:'line',source:'pace',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['interpolate',['linear'],['get','t'],0,'#e06d4e',.5,'#f2c14e',1,'#2fbf71'],'line-width':['interpolate',['linear'],['zoom'],12,3.5,17,7]}});
  for(const k of kmMarkers(ps))new gl.Marker({element:dot('km',k.km)}).setLngLat([k.lon,k.lat]).addTo(map);
  const segs=routeSegments(ps);
  new gl.Marker({element:dot('start','S')}).setLngLat([segs[0][0].lon,segs[0][0].lat]).addTo(map);
  const e=segs.at(-1).at(-1);new gl.Marker({element:dot('finish','G')}).setLngLat([e.lon,e.lat]).addTo(map);
 });
 if(note){const n=document.createElement('p');n.className='map-note';n.textContent=note;el.appendChild(n)}
 return map;
}

// Live map that follows the runner. update() is cheap and can be called several times a second.
export function createLiveMap(el){
 let map=null,gl=null,ready=false,me=null,pacer=null,follow=true,lastPoints=[],lastPos=null,lastPacer=null,dead=false;
 const api={
  update(points,pos,pacerPos=null){lastPoints=points||[];lastPos=pos;lastPacer=pacerPos;if(!ready)return;
   map.getSource('route')?.setData(lineFC(lastPoints));
   if(pos){me.setLngLat([pos.lon,pos.lat]);if(!me._map)me.addTo(map);if(follow)map.easeTo({center:[pos.lon,pos.lat],duration:600})}
   if(pacerPos){pacer.setLngLat([pacerPos.lon,pacerPos.lat]);if(!pacer._map)pacer.addTo(map)}else if(pacer._map)pacer.remove();
  },
  recenter(){follow=true;if(ready&&lastPos)map.easeTo({center:[lastPos.lon,lastPos.lat],zoom:Math.max(map.getZoom(),15.5),duration:500})},
  destroy(){dead=true;try{map?.remove()}catch{}map=null;ready=false},
  get following(){return follow}
 };
 loadMapLibre().then(lib=>{
  if(dead||!el.isConnected)return;gl=lib;el.innerHTML='';
  map=new gl.Map({container:el,style:MAP_STYLE,center:lastPos?[lastPos.lon,lastPos.lat]:[139.7528,35.6852],zoom:15.5,attributionControl:{compact:true},dragRotate:false,pitchWithRotate:false});
  map.on('dragstart',()=>{follow=false;el.closest('.map-live')?.classList.add('map-free')});
  me=new gl.Marker({element:dot('me')});pacer=new gl.Marker({element:dot('pacer','P')});
  map.on('error',()=>{if(!el.querySelector('.map-warn')){const w=document.createElement('p');w.className='map-warn';w.textContent='地図を読み込めません。ルートは記録されています。';el.appendChild(w)}});
  map.on('load',()=>{
   map.addSource('route',{type:'geojson',data:lineFC(lastPoints)});
   map.addLayer({id:'route-casing',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':10}});
   map.addLayer({id:'route-line',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#e06d4e','line-width':6}});
   ready=true;api.update(lastPoints,lastPos,lastPacer);
  });
 }).catch(()=>{if(!dead){try{map?.remove()}catch{}map=null;ready=false;el.classList.remove('maplibregl-map');fallback(el,lastPoints,'地図を読み込めません。位置情報のルートは記録されています。')}});
 return api;
}

// Position a given distance along a recorded route (used to place the pacemaker on the real map).
export function positionAt(points,meters){
 let acc=0;
 for(const seg of routeSegments(points))for(let i=1;i<seg.length;i++){const a=seg[i-1],b=seg[i],d=haversine(a,b);if(acc+d>=meters&&d>0){const t=(meters-acc)/d;return {lat:a.lat+(b.lat-a.lat)*t,lon:a.lon+(b.lon-a.lon)*t}}acc+=d}
 return null;
}
