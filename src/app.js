'use strict';
const data=JSON.parse(document.getElementById('payload').textContent);
const $=id=>document.getElementById(id);
const tile=(lat,lon)=>[(lon+180)/360*16384,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192];
const xy=p=>tile(p[1],p[2]);
const palette=['#007470','#a74523','#64549e','#2365a1','#81541f','#ab4777'];
const baseDate='2026-12-20', gun=Date.parse(baseDate+'T07:00:00+08:00');
const pad=n=>String(n).padStart(2,'0');
function localISO(ms){return new Date(Math.floor(ms)+28800000).toISOString()}
const clock=ms=>localISO(ms).slice(11,19);
const kmLabel=PersonalRouteFilm.km;
const distance=p=>kmLabel(p?.[3]);
const heart=p=>p?.[4]!=null?p[4]+' bpm':'—';
const image=new Image();image.src='__BASEMAP_WEBP_B64__';
const demoCourse=MapMatcher.createCourse(data.route);
const raceCourse=MapMatcher.createCourse(data.reference.route);
let course=demoCourse,route=course.route.map(pair=>tile(...pair));
const bounds=data.bounds;
const landmarks=[['市府起點',25.03772,121.56235],['南京終點',25.05145,121.55386],['杭州南路折返',25.03125,121.52012],['中山橋',25.0740,121.5245],['麥帥一橋',25.0526,121.57369],['圓山大飯店',25.0786,121.5263],['臺北小巨蛋',25.051,121.55],['松山機場',25.068,121.5544],['基隆河',25.0744,121.5525],...CourseLandmarks.sites.flatMap(s=>s.nearby?[[s.name,...s.point],[s.nearby.name,...s.nearby.point]]:[[s.name,...s.point]])];
const demo=data.runners.map(r=>({name:'跑者 '+r.id,id:r.id,points:r.points}));
let runners=[], selected=-1, isDemo=true, start=0,end=0,now=0,playing=false,anchorMs=0,anchorFrame=0,frame=0,fullBounds, cards=[], pins=[];
const map=$('map'),ctx=map.getContext('2d');
let reel=null,fieldClips=[],recap='',resultsAt=null;
function resultsVisible(show){
 $('results').hidden=!show;$('reopenResults').hidden=show||now!==resultsAt;
 if(show){
  $('resultDetails').open=false;$('awards').parentElement.scrollTop=0;
  $('closeResults').focus({preventScroll:true});
 }
}
$('closeResults').onclick=()=>{resultsVisible(false);$('reopenResults').focus({preventScroll:true})};
$('reopenResults').onclick=()=>resultsVisible(true);
function isGate(site){return site===startSite||site===finishSite}
function compileHighlights(runner,events,owner){
 // Each scene carries the original passage object so the camera uses exactly the chosen continuous samples.
 const clips=[];
 for(const scene of [startSite,...bridges,finishSite]){
  const matches=runner.passages.filter(pass=>pass.bridge===scene);
  if(!matches.length)continue;
  const span=pass=>pass.at(-1)[1]-pass[0][1];
  const pass=matches.reduce((best,p)=>span(p)>span(best)?p:best);
  let from=pass[0][0],to=pass.at(-1)[0];
  if(isGate(scene)){
   from=Math.max(from,pass.crossed-8000);
   to=Math.min(to,pass.crossed+(scene===finishSite?10000:12000));
  }else{
   // Keep the rear shot and the landmark reveal, then leave a few seconds to see the wide composition.
   const reveal=pass.find(p=>p[1]>=(scene===bridges[0]?48:46));
   if(reveal)to=Math.min(to,reveal[0]+4000);
  }
  if(to>from)clips.push({pass,from,to,owner});
 }
 const [from,to]=raceWindow(runner);
 for(const event of events){
  clips.push({event,owner,from:event.from??Math.max(from,event.time-(isPeak(event)?6000:3000)),to:event.to??Math.min(to,event.time+6500)});
 }
 // A peak can occur during the opening shot. Play that stretch of race time only once.
 return groupClips(clips);
}
function groupClips(clips){
 const groups=[];
 for(const part of clips.sort((a,b)=>a.from-b.from)){
  let group=groups.at(-1);
  if(!group||part.from>group.to){group={from:part.from,to:part.to,parts:[]};groups.push(group)}
  group.to=Math.max(group.to,part.to);group.parts.push(part);
 }
 return groups;
}
function fieldProgram(parts){
 const program=[],seen=new Set();
 // Feature different runners at successive landmarks. Keep the other passages on the field map.
 const featured=new Set(),appearances=new Map();
 for(const site of [startSite,...bridges]){
  const candidates=parts.filter(p=>p.pass?.bridge===site);
  candidates.sort((a,b)=>(appearances.get(a.owner)??0)-(appearances.get(b.owner)??0)||a.from-b.from);
  if(candidates.length){
   const shot=candidates[0];featured.add(shot);appearances.set(shot.owner,(appearances.get(shot.owner)??0)+1);
  }
 }
 const poiShots=new Set();
 for(const site of CourseLandmarks.sites){
  const choices=parts.filter(p=>p.event?.site===site).sort((a,b)=>(appearances.get(a.owner)??0)-(appearances.get(b.owner)??0)||a.from-b.from);
  if(choices.length){const p=choices[0];poiShots.add(p);appearances.set(p.owner,(appearances.get(p.owner)??0)+1)}
 }
 const shots=parts.filter(p=>p.event?.kind!=='poi'||poiShots.has(p)).map(p=>p.pass&&!isGate(p.pass.bridge)&&!featured.has(p)?{...p,wide:true}:p);
 for(const clip of groupClips(shots)){
  const landmarks=clip.parts.filter(p=>p.pass).map(p=>p.pass.bridge);
  let overview='';
  if(!program.length)overview='開場賽道全景';
  else if(clip.parts.some(p=>p.event?.kind==='pass'))overview='超越前的全場位置';
  else if(landmarks.includes(finishSite)&&!seen.has(finishSite))overview='終點前的全場位置';
  else if(landmarks.some(b=>bridges.includes(b)&&!seen.has(b)))overview='橋段前的全場位置';
  const from=Math.max(program.at(-1)?.to??start,clip.from-5500);
  if(overview&&clip.from-from>=1000)program.push({from,to:clip.from,overview,parts:[]});
  for(const landmark of landmarks)seen.add(landmark);
  program.push(clip);
 }
 return program;
}
function partName(p){
 return p.pass?.bridge.name??(p.event.kind==='pass'?p.event.label:momentKinds[p.event.kind][0]+' '+p.event.label);
}
function isPeak(event){return event?.kind==='heart'||event?.kind==='speed'||event?.kind==='grade'||event?.kind==='turn'||event?.kind==='poi'}
let listedClips=null;
function renderChapters(clips){
 listedClips=clips;
 const field=clips===fieldClips||!!reel?.field;
 if(!field&&!previewJob&&!film)$('chapterList').closest('details').open=true;
 $('chapterTitle').textContent=field?'全場精華段落':runners[selected].name+' · 個人精華段落';
 const list=$('chapterList');list.replaceChildren();list.scrollTop=0;
 const filter=$('chapterFilter').value;
 clips.forEach((clip,index)=>{
  const duels=clip.parts.filter(p=>p.event?.kind==='pass');
  const peaks=clip.parts.filter(p=>isPeak(p.event));
  const others=clip.parts.filter(p=>p.event?.kind!=='pass'&&!isPeak(p.event)&&(filter!=='sites'||p.pass));
  const rows=[];
  if(filter==='all'&&(clip.overview||others.length)||filter==='sites'&&others.length){
   const stamp=others[0]?.pass?.crossed??others[0]?.event?.time??clip.from;
   const title=clip.overview?'全體 · '+clip.overview:others.map(p=>runners[p.owner].name+' · '+partName(p)).join(' ／ ');
   rows.push({stamp,title,at:clip.from,camera:others.some(p=>p.pass&&!p.wide)?'地標':field?'全景':'跟隨'});
  }
  if(filter==='all'||filter==='duels')for(const p of duels)rows.push({stamp:p.event.time,title:runners[p.owner].name+' 超越 '+runners[p.event.other].name,at:p.from,event:p.event,camera:'雙人'});
  for(const p of peaks){
   const slope=p.event.kind==='grade';
   if(filter==='all'||filter===(['turn','poi'].includes(p.event.kind)?'sites':slope?'grade':'peaks'))rows.push({stamp:p.event.time,title:runners[p.owner].name+' · '+partName(p),at:p.from,event:p.event,camera:['turn','poi'].includes(p.event.kind)?'地標':slope?'坡段':'跟拍'});
  }
  for(const row of rows.sort((a,b)=>a.stamp-b.stamp)){
   const button=element('button','chapter');button.dataset.clip=index;
   button.append(element('time','',clock(row.stamp)),element('small','camera-kind',row.camera),element('span','',row.title));
   if(row.event){
    button.dataset.event=moments.indexOf(row.event);
    if(row.event.kind==='pass')button.dataset.duel=button.dataset.event;
   }
   button.onclick=()=>{
    startReel(field,index,row.at,row.event);
    const box=$('mapbox').getBoundingClientRect();
    if(box.bottom<80||box.top>innerHeight-80)$('mapbox').scrollIntoView({block:'center'});
   };
   list.append(button);
  }
 });
 if(!list.children.length){
  const empty={sites:'目前沒有經過賽道地標的紀錄',duels:'目前沒有超越紀錄',peaks:'目前沒有配速或心率事件',grade:'需要連續 30 公尺的定位與海拔變化才能辨識坡段。'};
  list.append(element('p','meta',empty[filter]??'目前沒有精華段落'));
  if(filter==='grade'&&isDemo){
   const demoButton=element('button','btn','載入上、下坡示範');demoButton.onclick=showGradeDemo;list.append(demoButton);
  }
 }
 markChapter();
}
function markChapter(){
 const list=$('chapterList');
 for(const btn of list.querySelectorAll('button')){
  const event=currentDuel??currentPeak??reel?.clips[reel.index]?.duel;
  const matches=event?moments[btn.dataset.event]===event:btn.dataset.event===undefined;
  const active=reel&&listedClips===(reel.source??reel.clips)&&Number(btn.dataset.clip)===(reel.clips[reel.index].chapter??reel.index)&&matches;
  const state=active?'step':'false';
  if(btn.getAttribute('aria-current')===state)continue;
  btn.setAttribute('aria-current',state);
  if(active){
   const row=btn.getBoundingClientRect(),box=list.getBoundingClientRect();
   if(row.top<box.top)list.scrollTop+=row.top-box.top;
   else if(row.bottom>box.bottom)list.scrollTop+=row.bottom-box.bottom;
  }
 }
}
$('chapterFilter').onchange=()=>renderChapters(listedClips);
function isMapShot(shot){return !!(shot?.duel||shot?.bridgeMap)}
function reelView(time){
 const clip=reel?.clips[reel.index],parts=clip?.parts??[];
 if(clip?.bridgeMap)return {owner:clip.bridgeMap.owner,pass:null,duel:null,title:clip.bridgeMap.name+(clip.bridgeMap.finish?' · 最後衝刺':clip.bridgeMap.stationTime!=null?(clip.approach?' · 進站前':' · 離站後'):(clip.approach?' · 上橋前':' · 過橋後'))};
 if(clip?.duel)return {owner:clip.duel.index,pass:null,duel:null,title:clip.approach?'雙人追近':'超越後的距離'};
 if(clip?.overview)return {owner:-1,pass:null,duel:null,title:clip.overview};
 const active=parts.filter(p=>time>=p.from&&time<=p.to);
 const preferred=active.find(p=>p.event&&p.event===reel?.preferred)?.event;
 function nearest(matches){return matches.reduce((best,p)=>!best||Math.abs(p.event.time-time)<Math.abs(best.time-time)?p.event:best,null)}
 const gate=active.filter(p=>p.pass&&!p.wide&&isGate(p.pass.bridge))
  .sort((a,b)=>Math.abs(time-a.pass.crossed)-Math.abs(time-b.pass.crossed))[0];
 // Keep the gate sequence together in a running show; an explicitly cued event keeps its camera.
 if(gate&&!preferred&&!active.some(p=>p.event?.kind==='pass'))return {owner:gate.owner,pass:gate.pass,duel:null,peak:null,title:gate.pass.bridge.name};
 const duel=isPeak(preferred)?null:preferred?.kind==='pass'?preferred:nearest(active.filter(p=>p.event?.kind==='pass'));
 const peak=duel?null:isPeak(preferred)?preferred:nearest(active.filter(p=>isPeak(p.event)));
 if(peak)return {owner:peak.index,pass:null,duel:null,peak,title:peak.site?.name??momentKinds[peak.kind][0]+'跟拍'};
 // A shared clock can show only one camera. Follow a pass first, otherwise the nearest event or landmark.
 const anchor=p=>p.event?.time??p.pass.crossed??p.from;
 const candidates=active.filter(p=>!p.wide);
 const focus=candidates.reduce((best,p)=>!best||Math.abs(time-anchor(p))<Math.abs(time-anchor(best))?p:best,null);
 const fieldWide=reel?.field&&!duel&&!parts.some(p=>p.pass&&!p.wide&&p.owner===focus?.owner&&time>=p.pass[0][0]&&time<=p.pass.at(-1)[0]);
 const owner=fieldWide?-1:duel?.index??focus?.owner;
 const pass=active.find(p=>!p.wide&&p.owner===owner&&p.pass)?.pass??parts.find(p=>!p.wide&&p.owner===owner&&p.pass&&time>=p.pass[0][0]&&time<=p.pass.at(-1)[0])?.pass;
 const titles=active.map(p=>{
  const title=partName(p);
  return p.owner!==owner?runners[p.owner].name+' · '+title:title;
 });
 return {duel,owner,pass:duel?null:pass,title:titles.join(' · ')};
}
function drawLiveMap(clip){
 const c=reel.mapCanvas;
 if(!c.isConnected)$('mapbox').append(c);
 drawTransitionMap(c.getContext('2d'),reel.mapArt,clip,(now-clip.from)/(clip.to-clip.from));
}
function leaveReel(){
 reel?.mapCanvas?.remove();
 reel=null;recap='';
}
function beginClip(at=reel.clips[reel.index].from){
 reel.holdUntil=null;
 now=at;
 resultsVisible(false);
 resumePlayback();
}
function closeReel(completed){
 const field=reel.field,name=field?'全場':runners[selected].name,count=(reel.source??reel.clips).length;
 if(completed&&!field&&!runners[selected].finish)now=runners[selected].points.at(-1)[0];
 stop();leaveReel();selected=-1;
 if(completed)recap=name+' · '+count+' 段精華播畢，全景停在 '+clock(now);
 render();
 if(completed&&field){resultsAt=now;resultsVisible(true)}
}
function toggleHighlights(field){
 if(reel&&reel.field===field){closeReel(false);return}
 startReel(field,0);
}
function startReel(field,index,at,preferred){
 const clips=field?fieldClips:runners[selected]?.clips;
 if(!clips?.length)return;
 stop();leaveReel();reel={clips,index,field,preferred};
 if(!field){
  const runner=runners[selected];
  reel.source=clips;
  reel.clips=clips.flatMap((clip,chapter)=>{
   const duel=clip.parts.length===1&&clip.parts[0].event?.kind==='pass'?clip.parts[0].event:null;
   const bridge=clip.parts.length===1&&bridges.includes(clip.parts[0].pass?.bridge);
   const station=clip.parts.length===1&&clip.parts[0].event?.site?.id==='water15';
   const finish=clip.parts.find(p=>p.pass?.bridge===finishSite);
   if(finish){
    const approach=finishApproach(finish,clip.from,clips[chapter-1]?.to??runner.points[0][0]);
    if(approach)return [{...approach,chapter,parts:[]},{...clip,chapter}];
   }
   if(!station&&!duel&&!bridge)return [{...clip,chapter}];
   const lower=clips[chapter-1]?.to??runner.points[0][0];
   const upper=clips[chapter+1]?.from??runner.points.at(-1)[0];
   const shots=station?stationShots(clip,lower,upper,true):duel?duelShots(clip,duel,lower,upper):bridgeShots(clip,lower,upper);
   return shots.map(shot=>({...shot,chapter,parts:shot.clip?.parts??[]}));
  });
  reel.index=reel.clips.findIndex(c=>c.chapter===index);
  if(reel.clips.some(isMapShot)){
   reel.mapArt=runners.map((_,i)=>runnerMapArt(i));
   const canvas=document.createElement('canvas');
   canvas.width=1280;canvas.height=720;canvas.className='personal-film-preview';reel.mapCanvas=canvas;
   if(isMapShot(reel.clips[reel.index]))at=undefined;
  }
 }
 beginClip(at);
}
$('highlights').onclick=()=>toggleHighlights(false);
$('fieldHighlights').onclick=()=>previewJob?endFieldPreview():playFieldCut(0);
function stop(){playing=false;cancelAnimationFrame(frame);$('play').textContent='▶ 播放'}
function playback(t){
 if(!playing)return;
 const limit=reel?reel.clips[reel.index].to:end;
 const clip=reel?.clips[reel.index];
 const next=Math.min(limit,anchorMs+Math.max(0,t-anchorFrame)*playbackRate(clip));
 const instant=next===end?end:Math.max(anchorMs,Math.floor(next/1000)*1000);
 const refresh=next===end || Math.floor(instant/1000)!==Math.floor(now/1000);
 now=next;
 const view=reel&&reelView(now);
 if(refresh||view&&(view.duel!==currentDuel||view.peak!==currentPeak||view.owner!==selected||view.pass!==shownPass)){render()}
 else if(isMapShot(clip))drawLiveMap(clip);
 else if(currentPeak){drawPeakFrame(runners.map(r=>at(r.points,now)))}
 else if(currentDuel){drawDuelFrame(runners.map(r=>at(r.points,now)))}
 else if(selected>=0&&shownPass){
  // Update the camera from this exact race time, including fractional TCX timestamps.
  const wasVisible=$('mapbox').classList.contains('in-bridge');
  const shouldShow=bridgeDistance(shownPass,now)!==null&&!bridgeUnavailable;
  if(wasVisible!==shouldShow)render();
  else if(shouldShow)showBridge(now,shownPass);
 }
 if(next>=limit){
  if(currentPeak&&now>=currentPeak.time){
   const exposure=(limit-currentPeak.time)/playbackRate(clip);
   if(reel.holdUntil==null)reel.holdUntil=t+Math.max(0,1300-exposure);
   if(t<reel.holdUntil){frame=requestAnimationFrame(playback);return}
  }
  if(reel&&reel.index+1<reel.clips.length){reel.index++;beginClip()}
  else if(reel)closeReel(true);
  else {stop();selected=-1;resultsAt=now;render();resultsVisible(true)}
  return;
 }
 frame=requestAnimationFrame(playback);
}
function setClock(ms){stop();leaveReel();now=Math.max(start,Math.min(end,ms));resultsVisible(false);render()}
function playbackRate(clip){
 let rate=Number($('rate').value);
 if(isMapShot(clip))return Math.min(rate,(clip.to-clip.from)*.03/clip.frames);
 if(clip?.overview)rate=Math.min(rate,Math.max(1,(clip.to-clip.from)/1500));
 for(const part of clip?.parts??[]){
  if(part.pass&&!part.wide){
   const site=part.pass.bridge;
   const duration=site===startSite?15000:site===finishSite?13500:7000;
   rate=Math.min(rate,(part.to-part.from)/duration);
  }
  if(part.event){
   const exposure=part.event.site?.id==='water15'?9500:part.event.kind==='pass'?9000:isPeak(part.event)?4500:2000;
   rate=Math.min(rate,Math.max(1,(part.to-part.from)/exposure));
  }
 }
 return rate;
}
function resumePlayback(){
 playing=true;anchorMs=now;$('play').textContent='Ⅱ 暫停';render();
 anchorFrame=performance.now();frame=requestAnimationFrame(playback);
}
function play(){
 if(playing){stop();render();return}
 recap='';if(!reel&&now>=end)now=start;resultsVisible(false);resumePlayback();
}
$('play').onclick=play;
$('rate').onchange=()=>{if(playing){anchorMs=now;anchorFrame=performance.now()}};
$('slider').oninput=e=>setClock(start+Number(e.target.value)*1000);
function at(points,t){
 let lo=0,hi=points.length;while(lo<hi){const mid=(lo+hi)>>>1;if(points[mid][0]<=t)lo=mid+1;else hi=mid}
 const p=points[lo-1];if(!p)return {state:'before',label:'尚無紀錄'};
 const age=Math.floor((t-p[0])/1000);
 if(t>=points[points.length-1][0])return {p,index:lo-1,state:'ended',label:'記錄已結束',age};
 if(t-p[0]>15000)return {p,state:'gap',label:'定位中斷',age};
 return {p,index:lo-1,next:points[lo],state:'active',label:'記錄中',age};
}
// Match the recorded GPS to each local bridge axis. Deck coordinates use metres east/south.
const bridges=[
 {name:'中山橋',lon:121.5236,lat:25.0750,deck:[[76,158],[84,149],[130,118],[191,77]],height:10,lane:0,tolerance:55},
 {name:'麥帥一橋',lon:121.5738,lat:25.0578,deck:[[-40,553],[-60,565],[-151,619],[-230,666]],height:16,lane:5,tolerance:45}
];
for(const bridge of bridges){
 const {deck}=bridge;
 bridge.legs=deck.slice(1).map(([x,z],i)=>Math.hypot(x-deck[i][0],z-deck[i][1]));
 bridge.length=bridge.legs.reduce((sum,n)=>sum+n,0);
 bridge.dx=deck.at(-1)[0]-deck[0][0];bridge.dz=deck.at(-1)[1]-deck[0][1];
 bridge.axis=Math.hypot(bridge.dx,bridge.dz);
}
// The fixed finish is the simulated course landmark. It never moves with an imported activity's endpoint.
const finishSite={name:'南京東路四段終點',height:0,deck:[[-20,-24],[-80,-24],[-116,-24]]};
const finishLine={lat:25.05145,lon:121.55386,halfWidth:14.5};
function finishPoint(p){
 return [p[0],(p[2]-finishLine.lon)*100850,(finishLine.lat-p[1])*111200];
}
function continuous(a,b){
 const elapsed=b[0]-a[0];
 return elapsed>0&&elapsed<=15000&&Math.hypot(b[1]-a[1],b[2]-a[2])<=12*elapsed/1000+3;
}
// A fixed east-to-west course gate, independent of gun time and each watch's first fix.
const startLine={lat:25.03772,lon:121.56235,halfWidth:12.5};
const startSite={name:'市府起跑',height:0,deck:[[123,18],[53,18],[-230,17]]};
function startPoint(p){return [p[0],(p[2]-startLine.lon)*100850,(startLine.lat-p[1])*111200]}
function makeStartPass(points,approach,index,crossed,kind){
 const pass=approach.slice();pass.bridge=startSite;pass.crossed=crossed;pass.kind=kind;
 pass.visibleFrom=pass[0][0];
 // A lead-in with no samples shows only the plaza. Never place the runner before the first fix.
 if(pass[0][0]>crossed-8000)pass.unshift([crossed-8000,pass[0][1],pass[0][2]]);
 for(let j=index;j<points.length;j++){
  const p=startPoint(points[j]),a=pass.at(-1);
  if(!continuous(a,p)||Math.abs(p[2])>24||p[1]<-280)break;
  pass.push(p);if(p[0]>=crossed+22000)break;
 }
 return pass;
}
function findStart(points){
 if(course&&globalThis.MapMatcher?.findStart)return globalThis.MapMatcher.findStart(points,course,{site:startSite});
 const first=startPoint(points[0]),before=[];
 let lineFirst=Math.abs(first[1])<=.1&&Math.abs(first[2])<=startLine.halfWidth,departure=first[0];
 let prev=null;
 for(let i=0;i<points.length;i++){
  const p=startPoint(points[i]);
  if(prev&&!continuous(prev,p)){before.length=0;lineFirst=false}
  const a=before.at(-1);
  if(a&&a[1]>0&&p[1]<=0&&before.some(q=>q[1]>=2)){
   const f=a[1]/(a[1]-p[1]);
   if(Math.abs(a[2]+f*(p[2]-a[2]))<=startLine.halfWidth){
    return makeStartPass(points,before,i,Math.round(a[0]+f*(p[0]-a[0])),'crossing');
   }
  }
  if(lineFirst){
   if(Math.abs(p[2])>startLine.halfWidth||p[1]>.1)lineFirst=false;
   else if(Math.abs(p[1])<=.1)departure=p[0];
   else if(p[1]<=-3)return makeStartPass(points,before,i,departure,'lineFix');
  }
  if((lineFirst||p[1]>0)&&p[1]<=70&&Math.abs(p[2])<=24)before.push(p);
  else before.length=0;
  prev=p;
 }
 return null;
}

function findFinish(points){
 if(course&&globalThis.MapMatcher?.findFinish)return globalThis.MapMatcher.findFinish(points,course,{site:finishSite});
 const before=[];let previous=null;
 for(let i=0;i<points.length;i++){
  const p=finishPoint(points[i]);
  if(previous&&!continuous(previous,p))before.length=0;
  const a=before.at(-1);
  if(a&&a[1]>0&&p[1]<=0){
   const fraction=a[1]/(a[1]-p[1]);
   const lateral=a[2]+fraction*(p[2]-a[2]);
   if(Math.abs(lateral)<=finishLine.halfWidth&&before.some(v=>v[1]>=6)){
    const crossed=Math.round(a[0]+fraction*(p[0]-a[0]));
    const pass=before.slice();
    pass.bridge=finishSite;pass.crossed=crossed;
    const tail=crossed+10000;
    let last=a;
    for(let j=i;j<points.length;j++){
     const q=finishPoint(points[j]);
     if(!continuous(last,q))break;
     if(q[0]>tail){
      const f=(tail-last[0])/(q[0]-last[0]);
      pass.push([tail,last[1]+f*(q[1]-last[1]),last[2]+f*(q[2]-last[2])]);break;
     }
     pass.push(q);last=q;
     if(q[0]===tail)break;
    }
    // After the last fix the camera can continue its reveal while the athlete stays at that fix.
    last=pass.at(-1);
    if(last[0]<tail)pass.push([tail,last[1],last[2]]);
    return pass;
   }
  }
  if(p[1]>0&&p[1]<=70&&Math.abs(p[2])<=24)before.push(p);
  else before.length=0;
  previous=p;
 }
 return null;
}

function bridgeMetres(point,bridge){
 const x=(point[2]-bridge.lon)*100850-bridge.deck[0][0];
 const z=(bridge.lat-point[1])*111200-bridge.deck[0][1];
 const along=(bridge.dx*x+bridge.dz*z)/bridge.axis,across=(bridge.dz*x-bridge.dx*z)/bridge.axis;
 if(along<0||along>bridge.axis||Math.abs(across)>bridge.tolerance)return null;
 return along/bridge.axis*bridge.length;
}
function findPassages(points,bridge){
 if(course&&globalThis.MapMatcher?.findPassages)return globalThis.MapMatcher.findPassages(points,bridge,course);
 const result=[];let group=[];
 function finish(){
  if(group.length>=2&&group.at(-1)[1]-group[0][1]>8){group.bridge=bridge;result.push(group)}
  group=[];
 }
 for(const p of points){
  const m=bridgeMetres(p,bridge);
  if(group.length&&(m===null||p[0]-group.at(-1)[0]>15000))finish();
  if(m!==null)group.push([p[0],m]);
 }
 finish();return result;
}
function bridgeDistance(group,time,column=1){
 if(!group||time<group[0][0]||time>group.at(-1)[0])return null;
 let a=0,b=group.length;
 while(a<b){const mid=(a+b)>>>1;if(group[mid][0]<=time)a=mid+1;else b=mid}
 const last=group[a-1],next=group[a];
 return next?last[column]+(next[column]-last[column])*(time-last[0])/(next[0]-last[0]):last[column];
}
function deckPosition(m,bridge){
 const {deck:bridgeDeck,legs:bridgeLegs,lane}=bridge;
 for(let i=0;i<bridgeLegs.length;i++){
  const len=bridgeLegs[i];
  if(m<=len||i===bridgeLegs.length-1){
   const [x,z]=bridgeDeck[i],[ex,ez]=bridgeDeck[i+1],f=Math.min(1,m/len);
   return {x:x+(ex-x)*f+lane*(ez-z)/len,z:z+(ez-z)*f-lane*(ex-x)/len,yaw:Math.atan2(ex-x,ez-z)};
  }
  m-=len;
 }
}
function createBridgeView(){
 const T=THREE,canvas=$('bridgeCanvas');
 const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.2,4000);
 scene.background=new T.Color(0xe0edf3);scene.fog=new T.FogExp2(0xe6eff1,.0006);
 scene.add(new T.HemisphereLight(0xfffdf6,0xb2c0c3,1.65));
 const sun=new T.DirectionalLight(0xfff1da,1.85);sun.position.set(-210,350,-110);scene.add(sun);
 // Drive the sun from the shared Taipei race clock so seeking reproduces the same light.
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=T.PCFSoftShadowMap;
 const lightRigs=new WeakMap();
 const dawnSky=new T.Color(0x666f91),daySky=new T.Color(0xddecf5);
 const dawnMist=new T.Color(0xa48b99),dayMist=new T.Color(0xe6eff1);
 const dawnFill=new T.Color(0xb4bfe0),dayFill=new T.Color(0xfffdf6);
 const dawnGround=new T.Color(0x78809c),dayGround=new T.Color(0xb2c0c3);
 const dawnSun=new T.Color(0xffb687),daySun=new T.Color(0xfff1da);
 function renderRaceScene(set,time,focus,anchor=focus,yaw=0,scale=1,side=1.8,beat=null){
  let rig=lightRigs.get(set);
  if(!rig){
   const key=set.children.find(light=>light.isDirectionalLight);
   const fill=set.children.find(light=>light.isHemisphereLight);
   set.add(key.target);
   key.castShadow=true;
   Object.assign(key.shadow.camera,{left:-45,right:45,top:45,bottom:-45,near:1,far:220});
   key.shadow.camera.updateProjectionMatrix();
   key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.055;key.shadow.bias=-.0003;
   rig={key,fill};lightRigs.set(set,rig);
  }
  const {key,fill}=rig;
  const localHour=((time+8*3600000)%86400000)/3600000;
  const daylight=Math.max(0,Math.min(1,localHour-7));
  set.background.copy(dawnSky).lerp(daySky,daylight);
  set.fog.color.copy(dawnMist).lerp(dayMist,daylight);
  fill.color.copy(dawnFill).lerp(dayFill,daylight);
  fill.groundColor.copy(dawnGround).lerp(dayGround,daylight);
  fill.intensity=.78+.87*daylight;
  key.color.copy(dawnSun).lerp(daySun,daylight);
  key.intensity=.78+1.07*daylight;
  key.target.position.copy(focus);
  key.position.set(focus.x-65,focus.y+18+74*daylight,focus.z-34);
  const pacer=film?.personal?.pacer;
  if(pacer?.state)GoldenPacer.place(pacer,set,anchor,yaw,scale,side,beat);
  if(beat)petPose(actor,beat,pacer.dog.cap);
  try{renderer.render(set,camera)}finally{pacer?.dog.root.removeFromParent()}
 }
 const cylinder=new T.CylinderGeometry(1,1,1,24);
 const cube=new T.BoxGeometry(1,1,1),ball=new T.SphereGeometry(1,14,12),leaf=new T.IcosahedronGeometry(1,0);
 const avatarBall=new T.SphereGeometry(1,18,14),avatarCone=new T.ConeGeometry(1,1,18),avatarTorus=new T.TorusGeometry(1,.28,10,20);
 const maleTorsoGeo=new T.CylinderGeometry(.46,.44,.86,20);
 const bridgeGeometry=[["building","",4,[[35,-304],[35,-300],[37,-297],[43,-299],[41,-306],[35,-304]]],["building","",4,[[-343,317],[-330,319],[-320,247],[-334,245],[-343,317]]],["building","",4,[[-351,359],[-364,454],[-348,456],[-334,362],[-351,359]]],["building","",4,[[-392,213],[-392,198],[-387,189],[-399,180],[-400,187],[-408,205],[-392,213]]],["building","",5,[[750,-441],[750,-454],[743,-454],[743,-441],[750,-441]]],["building","",5,[[743,-488],[743,-474],[750,-474],[750,-488],[743,-488]]],["building","",5,[[742,434],[747,425],[747,422],[743,413],[733,408],[725,408],[717,414],[710,422],[705,431],[703,447],[705,463],[713,480],[725,490],[750,490],[750,482],[733,474],[725,464],[721,454],[725,434],[731,437],[742,434]]],["building","",5,[[737,-378],[737,-370],[750,-370],[750,-378],[737,-378]]],["building","",5,[[719,-366],[736,-367],[736,-379],[719,-379],[719,-366]]],["building","",5,[[718,-512],[709,-512],[710,-430],[719,-430],[718,-512]]],["building","",5,[[711,-516],[719,-516],[718,-527],[711,-527],[711,-516]]],["building","",5,[[717,-419],[701,-419],[701,-391],[717,-391],[717,-419]]],["building","",5,[[708,285],[673,267],[663,287],[698,305],[708,285]]],["building","",5,[[693,-6],[698,0],[701,-2],[695,-8],[693,-6]]],["building","",5,[[677,-378],[698,-379],[697,-397],[677,-396],[677,-378]]],["building","",5,[[627,-402],[645,-400],[645,-396],[666,-395],[666,-398],[663,-399],[664,-408],[645,-409],[646,-412],[629,-414],[627,-402]]],["building","",5,[[660,50],[646,53],[638,62],[637,72],[639,77],[649,80],[658,77],[664,69],[666,57],[665,52],[660,50]]],["building","",5,[[639,437],[652,431],[645,416],[632,423],[639,437]]],["building","",5,[[628,-425],[623,-428],[617,-418],[612,-421],[606,-409],[612,-405],[628,-425]]],["building","",5,[[597,-404],[598,-414],[565,-417],[564,-407],[597,-404]]],["building","",5,[[592,40],[598,34],[594,30],[587,35],[592,40]]],["building","",5,[[566,-388],[597,-386],[597,-401],[590,-402],[590,-398],[566,-399],[566,-388]]],["building","",5,[[579,477],[579,463],[569,462],[569,477],[579,477]]],["building","",5,[[557,454],[550,454],[549,467],[556,472],[556,463],[564,463],[564,457],[557,457],[557,454]]],["building","",5,[[551,-426],[553,-436],[545,-438],[546,-443],[535,-445],[534,-441],[531,-441],[529,-431],[551,-426]]],["building","",5,[[549,-411],[551,-424],[535,-427],[533,-413],[549,-411]]],["building","",5,[[474,-514],[466,-515],[465,-504],[472,-503],[470,-490],[507,-484],[511,-508],[508,-494],[513,-493],[511,-475],[531,-472],[537,-515],[512,-519],[513,-522],[476,-527],[474,-514]]],["building","",5,[[532,427],[530,427],[527,416],[493,427],[498,442],[480,447],[479,441],[461,447],[463,455],[480,450],[481,452],[486,451],[486,450],[534,436],[532,427]]],["building","",5,[[519,-433],[525,-432],[530,-468],[524,-468],[519,-433]]],["building","",5,[[523,-343],[527,-345],[524,-352],[520,-350],[523,-343]]],["building","",5,[[466,-559],[462,-560],[460,-546],[474,-544],[473,-536],[481,-535],[481,-543],[505,-540],[506,-549],[503,-524],[515,-522],[519,-551],[507,-552],[507,-555],[486,-557],[487,-561],[466,-563],[466,-559]]],["building","",5,[[493,-422],[498,-422],[499,-426],[494,-426],[493,-422]]],["building","",5,[[479,-356],[479,-363],[457,-366],[455,-360],[479,-356]]],["building","",5,[[458,-427],[464,-426],[464,-431],[459,-432],[458,-427]]],["building","",5,[[418,-404],[415,-388],[445,-383],[449,-410],[426,-413],[424,-403],[418,-404]]],["building","",5,[[371,403],[392,428],[401,420],[390,407],[393,405],[383,393],[371,403]]],["building","",5,[[390,490],[397,489],[394,476],[388,477],[390,490]]],["building","",5,[[252,-503],[256,-513],[252,-515],[248,-504],[252,-503]]],["building","",5,[[235,-470],[233,-468],[246,-462],[241,-450],[274,-437],[273,-433],[290,-426],[292,-430],[306,-424],[309,-424],[310,-427],[314,-425],[312,-418],[334,-411],[329,-404],[332,-403],[336,-415],[331,-417],[331,-422],[329,-422],[345,-463],[351,-461],[352,-466],[359,-463],[365,-482],[359,-484],[359,-487],[361,-489],[358,-489],[368,-515],[377,-510],[380,-519],[371,-522],[394,-581],[383,-585],[361,-530],[354,-532],[340,-497],[333,-500],[328,-490],[330,-490],[327,-482],[326,-482],[324,-475],[321,-471],[331,-469],[327,-457],[326,-458],[324,-456],[315,-458],[313,-451],[297,-457],[299,-464],[289,-469],[287,-461],[265,-470],[274,-494],[248,-504],[235,-470]]],["building","",5,[[260,-519],[190,-563],[171,-600],[164,-597],[186,-556],[183,-552],[188,-548],[191,-552],[256,-513],[260,-519]]],["building","",5,[[344,490],[365,490],[365,460],[345,460],[344,490]]],["building","",5,[[339,445],[343,444],[353,428],[352,423],[349,419],[344,420],[345,425],[336,427],[339,445]]],["building","",5,[[287,443],[323,443],[324,422],[288,421],[287,443]]],["building","",5,[[267,-620],[268,-618],[263,-613],[280,-600],[293,-615],[296,-612],[301,-617],[306,-614],[307,-616],[305,-618],[311,-626],[294,-640],[283,-640],[267,-620]]],["building","",5,[[273,353],[282,357],[292,358],[289,349],[277,341],[271,341],[273,353]]],["building","",5,[[234,388],[290,389],[291,358],[279,358],[279,366],[269,366],[269,341],[234,340],[234,388]]],["building","",5,[[235,439],[280,441],[281,418],[236,416],[235,439]]],["building","",5,[[241,-71],[255,-72],[255,-81],[241,-81],[241,-71]]],["building","",5,[[235,336],[241,336],[241,328],[235,328],[235,336]]],["building","",5,[[212,377],[232,377],[232,369],[212,369],[212,377]]],["building","",5,[[203,-238],[228,-227],[229,-229],[200,-241],[199,-240],[203,-238]]],["building","",5,[[210,441],[227,441],[227,418],[210,418],[210,441]]],["building","",5,[[67,306],[65,312],[62,311],[61,315],[63,316],[42,376],[51,378],[50,382],[55,383],[56,380],[77,386],[84,393],[91,395],[93,389],[95,389],[98,379],[80,374],[79,377],[59,369],[63,354],[71,356],[71,358],[80,361],[80,358],[96,362],[93,376],[133,386],[135,377],[137,378],[140,363],[147,365],[149,358],[147,365],[146,365],[140,385],[193,397],[199,371],[199,317],[190,316],[192,304],[169,299],[162,331],[156,329],[154,337],[156,329],[149,327],[155,305],[146,303],[144,312],[137,310],[145,279],[112,270],[111,271],[107,270],[100,300],[95,299],[97,291],[87,289],[82,310],[79,309],[80,305],[72,300],[70,304],[72,307],[67,306]]],["building","",5,[[114,233],[128,236],[118,218],[114,233]]],["building","",5,[[77,-209],[114,-238],[116,-245],[119,-247],[116,-258],[106,-256],[110,-244],[107,-241],[94,-259],[90,-255],[84,-262],[52,-238],[77,-209]]],["building","",5,[[77,-296],[81,-274],[115,-283],[107,-320],[83,-315],[81,-318],[76,-317],[76,-313],[73,-312],[77,-296]]],["building","",5,[[90,229],[113,233],[114,224],[92,219],[90,229]]],["building","",5,[[113,211],[109,204],[105,205],[104,201],[102,200],[95,203],[96,206],[94,207],[100,217],[113,211]]],["building","",5,[[95,-597],[95,-600],[100,-600],[100,-607],[95,-606],[95,-610],[87,-610],[87,-597],[95,-597]]],["building","",5,[[45,-328],[42,-343],[62,-347],[64,-338],[57,-337],[61,-323],[74,-326],[73,-332],[81,-335],[75,-358],[64,-356],[63,-362],[32,-355],[32,-352],[30,-351],[33,-325],[45,-328]]],["building","",5,[[48,420],[56,422],[58,413],[50,411],[48,420]]],["building","",5,[[32,437],[52,442],[54,434],[34,430],[32,437]]],["building","",5,[[39,57],[47,58],[51,54],[53,48],[51,44],[45,41],[38,44],[35,48],[39,57]]],["building","",5,[[-15,251],[-16,255],[14,262],[15,258],[18,259],[29,212],[26,211],[27,208],[21,206],[22,203],[10,200],[9,205],[4,204],[-4,236],[-17,232],[-19,250],[-15,251]]],["building","",5,[[17,-592],[19,-603],[-1,-607],[-3,-596],[17,-592]]],["building","",5,[[12,-573],[15,-582],[-1,-585],[-3,-576],[12,-573]]],["building","",5,[[16,-589],[-1,-593],[-2,-586],[15,-582],[16,-589]]],["building","",5,[[-49,-571],[-49,-569],[-25,-564],[-25,-558],[5,-554],[8,-570],[-23,-575],[-23,-576],[-25,-577],[-16,-577],[-15,-587],[-24,-588],[-25,-580],[-41,-583],[-42,-580],[-48,-580],[-49,-571]]],["building","",5,[[-62,126],[-62,128],[-30,144],[-30,142],[1,139],[-16,113],[-48,98],[-50,100],[-48,101],[-62,94],[-60,90],[-79,82],[-94,115],[-76,124],[-74,120],[-62,126]]],["building","",5,[[-30,-280],[-24,-287],[-26,-289],[-20,-300],[-16,-297],[-12,-303],[-17,-305],[-18,-304],[-10,-318],[-7,-317],[-3,-325],[-32,-342],[-59,-297],[-30,-280]]],["building","",5,[[-15,-575],[-6,-574],[-4,-587],[-12,-589],[-15,-575]]],["building","",5,[[-34,-607],[-32,-607],[-32,-601],[-50,-601],[-50,-592],[-5,-593],[-6,-608],[-29,-608],[-29,-616],[-34,-616],[-34,-607]]],["building","",5,[[-35,-618],[-50,-619],[-50,-607],[-34,-607],[-35,-618]]],["building","",5,[[-16,215],[-11,210],[-19,203],[-24,208],[-16,215]]],["building","",5,[[-44,-362],[-21,-351],[-14,-368],[-37,-377],[-44,-362]]],["building","",5,[[-31,242],[-21,231],[-28,225],[-37,236],[-31,242]]],["building","",5,[[-31,201],[-26,196],[-34,189],[-39,194],[-31,201]]],["building","",5,[[-57,-438],[-28,-501],[-31,-502],[-29,-506],[-90,-535],[-92,-529],[-37,-502],[-62,-450],[-103,-470],[-106,-462],[-57,-438]]],["building","",5,[[-42,190],[-37,186],[-45,178],[-50,183],[-42,190]]],["building","",5,[[-56,-320],[-39,-349],[-49,-354],[-65,-326],[-56,-320]]],["building","",5,[[-49,198],[-42,191],[-44,189],[-51,197],[-49,198]]],["building","",5,[[-81,253],[-71,263],[-65,256],[-75,247],[-62,233],[-69,227],[-85,244],[-78,250],[-76,246],[-81,253]]],["building","",5,[[-65,236],[-64,237],[-66,239],[-58,246],[-53,242],[-62,233],[-65,236]]],["building","",5,[[-68,259],[-62,265],[-46,248],[-53,242],[-68,259]]],["building","",5,[[-63,185],[-62,184],[-57,188],[-53,183],[-57,179],[-55,177],[-49,182],[-47,180],[-58,170],[-68,180],[-63,185]]],["building","",5,[[-57,211],[-52,215],[-48,211],[-53,206],[-57,211]]],["building","",5,[[-70,189],[-62,196],[-59,194],[-56,197],[-54,194],[-65,184],[-70,189]]],["building","",5,[[-58,199],[-54,204],[-49,199],[-54,194],[-58,199]]],["building","",5,[[-74,-594],[-52,-594],[-53,-618],[-74,-618],[-74,-594]]],["building","",5,[[-71,-298],[-65,-296],[-54,-316],[-60,-319],[-71,-298]]],["building","",5,[[-65,-636],[-64,-640],[-74,-640],[-65,-636]]],["building","",5,[[-69,222],[-60,212],[-65,207],[-74,217],[-69,222]]],["building","",5,[[-73,164],[-68,169],[-63,164],[-69,159],[-73,164]]],["building","",5,[[-74,209],[-72,207],[-69,210],[-67,208],[-70,205],[-69,204],[-77,197],[-81,202],[-74,209]]],["building","",5,[[-73,274],[-69,272],[-73,263],[-77,265],[-73,274]]],["building","",5,[[-82,219],[-73,210],[-82,201],[-91,211],[-82,219]]],["building","",5,[[-84,-584],[-83,-571],[-74,-570],[-74,-584],[-79,-584],[-79,-594],[-84,-594],[-84,-584]]],["building","",5,[[-82,-596],[-74,-617],[-105,-629],[-113,-608],[-82,-596]]],["building","",5,[[-98,217],[-88,226],[-82,220],[-92,211],[-98,217]]],["building","",5,[[-102,-577],[-88,-575],[-85,-589],[-100,-591],[-102,-577]]],["building","",5,[[-91,256],[-87,253],[-91,249],[-95,252],[-94,255],[-91,256]]],["building","",5,[[-95,249],[-88,247],[-90,238],[-97,239],[-95,249]]],["building","",5,[[-104,260],[-94,258],[-96,251],[-105,253],[-104,260]]],["building","",5,[[-109,277],[-103,274],[-107,267],[-112,271],[-109,277]]],["building","",5,[[-124,-583],[-106,-578],[-103,-590],[-113,-592],[-111,-600],[-119,-602],[-124,-583]]],["building","",5,[[-128,241],[-121,244],[-119,238],[-112,240],[-114,246],[-109,249],[-104,236],[-123,229],[-128,241]]],["building","",5,[[-168,-490],[-109,-463],[-105,-471],[-164,-498],[-168,-490]]],["building","",5,[[-117,262],[-106,260],[-107,253],[-117,255],[-117,262]]],["building","",5,[[-130,263],[-119,262],[-120,255],[-130,256],[-130,263]]],["building","",5,[[-143,203],[-125,217],[-122,212],[-129,206],[-131,209],[-135,206],[-132,203],[-139,198],[-143,203]]],["building","",5,[[-146,-527],[-151,-517],[-153,-503],[-150,-499],[-141,-496],[-136,-498],[-129,-505],[-126,-511],[-124,-524],[-139,-531],[-146,-527]]],["building","",5,[[-134,219],[-129,223],[-125,218],[-130,214],[-134,219]]],["building","",5,[[-155,232],[-146,237],[-144,234],[-142,235],[-143,238],[-134,243],[-130,235],[-140,230],[-140,232],[-143,231],[-142,229],[-151,224],[-155,232]]],["building","",5,[[-143,221],[-135,227],[-131,223],[-139,216],[-143,221]]],["building","",5,[[-149,197],[-143,201],[-140,195],[-145,192],[-149,197]]],["building","",5,[[-146,273],[-142,274],[-142,269],[-146,269],[-146,273]]],["building","",5,[[-147,212],[-149,217],[-147,219],[-143,219],[-142,214],[-143,212],[-147,212]]],["building","",5,[[-159,-635],[-156,-640],[-168,-640],[-159,-635]]],["building","",5,[[-160,191],[-150,197],[-147,190],[-156,184],[-160,191]]],["building","",5,[[-184,-607],[-163,-597],[-150,-626],[-163,-631],[-171,-635],[-184,-607]]],["building","",5,[[-171,185],[-161,191],[-157,184],[-167,179],[-171,185]]],["building","",5,[[-170,251],[-158,254],[-163,247],[-170,246],[-170,251]]],["building","",5,[[-184,283],[-184,298],[-160,298],[-158,266],[-180,265],[-180,280],[-174,280],[-174,283],[-184,283]]],["building","",5,[[-168,485],[-164,471],[-177,479],[-177,465],[-186,462],[-193,461],[-191,464],[-214,460],[-213,463],[-236,460],[-235,462],[-242,462],[-250,460],[-261,459],[-260,462],[-269,462],[-283,457],[-271,474],[-278,474],[-271,490],[-176,490],[-168,485]]],["building","",5,[[-168,211],[-167,204],[-177,202],[-178,209],[-168,211]]],["building","",5,[[-304,-615],[-305,-613],[-298,-609],[-184,-551],[-176,-568],[-188,-574],[-193,-564],[-203,-569],[-197,-580],[-207,-585],[-204,-583],[-176,-569],[-167,-586],[-203,-604],[-205,-600],[-266,-630],[-269,-623],[-263,-621],[-266,-614],[-249,-606],[-250,-603],[-314,-636],[-323,-620],[-314,-615],[-312,-620],[-304,-615]]],["building","",5,[[-277,-636],[-286,-640],[-311,-640],[-272,-619],[-266,-630],[-277,-636]]],["building","",5,[[-210,146],[-198,157],[-173,135],[-174,134],[-171,131],[-185,126],[-186,128],[-176,132],[-198,154],[-218,132],[-222,136],[-210,146]]],["building","",5,[[-184,179],[-173,180],[-173,171],[-184,171],[-184,179]]],["building","",5,[[-206,-624],[-198,-621],[-194,-631],[-190,-630],[-195,-619],[-186,-615],[-176,-635],[-187,-640],[-198,-640],[-206,-624]]],["building","",5,[[-180,208],[-178,202],[-189,200],[-190,206],[-180,208]]],["building","",5,[[-191,178],[-184,178],[-184,171],[-191,171],[-191,178]]],["building","",5,[[-194,192],[-186,192],[-186,181],[-194,181],[-194,192]]],["building","",5,[[-193,221],[-190,226],[-186,224],[-189,218],[-193,221]]],["building","",5,[[-259,-561],[-235,-548],[-229,-558],[-262,-576],[-268,-565],[-259,-561]]],["building","",5,[[-227,-543],[-193,-525],[-186,-538],[-228,-561],[-235,-548],[-227,-543]]],["building","",5,[[-199,220],[-190,214],[-193,209],[-202,214],[-199,220]]],["building","",5,[[-220,-458],[-201,-449],[-195,-461],[-214,-470],[-220,-458]]],["building","",5,[[-323,-565],[-317,-577],[-294,-565],[-282,-587],[-307,-599],[-308,-596],[-328,-607],[-335,-594],[-314,-584],[-311,-589],[-316,-580],[-335,-589],[-343,-574],[-323,-565]]],["building","",5,[[-312,-559],[-300,-553],[-295,-561],[-298,-555],[-202,-507],[-195,-521],[-283,-565],[-273,-561],[-264,-578],[-279,-585],[-288,-568],[-291,-569],[-295,-561],[-319,-573],[-323,-565],[-312,-559]]],["building","",5,[[-222,278],[-221,289],[-217,288],[-216,290],[-208,286],[-209,276],[-203,276],[-204,263],[-202,263],[-202,256],[-210,255],[-210,253],[-225,255],[-227,252],[-233,253],[-232,262],[-230,262],[-228,279],[-222,278]]],["building","",5,[[-210,247],[-204,241],[-207,238],[-213,244],[-210,247]]],["building","",5,[[-319,-530],[-274,-508],[-261,-504],[-218,-481],[-212,-492],[-266,-522],[-267,-519],[-279,-526],[-346,-560],[-352,-548],[-319,-530]]],["building","",5,[[-271,-481],[-267,-478],[-259,-496],[-263,-498],[-271,-481]]],["building","",5,[[-267,-499],[-273,-488],[-269,-486],[-263,-498],[-267,-499]]],["building","",5,[[-264,-484],[-258,-481],[-253,-492],[-259,-496],[-264,-484]]],["building","",5,[[-260,-476],[-237,-466],[-230,-482],[-253,-492],[-260,-476]]],["building","",5,[[-226,-461],[-219,-474],[-231,-479],[-237,-466],[-226,-461]]],["building","",5,[[-301,-460],[-296,-472],[-302,-475],[-307,-462],[-301,-460]]],["building","",5,[[-301,-479],[-306,-481],[-312,-464],[-307,-462],[-301,-479]]],["building","",5,[[-296,-457],[-297,-454],[-267,-438],[-262,-448],[-292,-464],[-294,-460],[-292,-466],[-297,-469],[-301,-460],[-296,-457]]],["building","",5,[[-280,-459],[-274,-470],[-286,-477],[-292,-466],[-280,-459]]],["building","",5,[[-277,-464],[-269,-459],[-266,-465],[-274,-470],[-277,-464]]],["building","",5,[[-270,-456],[-257,-449],[-252,-458],[-266,-465],[-270,-456]]],["building","",5,[[-258,-446],[-239,-437],[-233,-449],[-252,-458],[-258,-446]]],["building","",5,[[-247,-426],[-242,-433],[-263,-445],[-267,-438],[-247,-426]]],["building","",5,[[-270,252],[-266,264],[-281,270],[-272,292],[-275,294],[-268,313],[-233,299],[-263,224],[-293,237],[-294,246],[-297,247],[-294,255],[-296,256],[-294,261],[-270,252]]],["building","",5,[[-241,386],[-234,385],[-243,351],[-250,353],[-241,386]]],["building","",5,[[-294,2],[-296,9],[-262,20],[-260,13],[-294,2]]],["building","",5,[[-296,25],[-292,26],[-298,42],[-303,41],[-306,50],[-277,61],[-264,27],[-294,16],[-296,25]]],["building","",5,[[-350,-521],[-281,-489],[-274,-503],[-359,-543],[-365,-529],[-350,-521]]],["building","",5,[[-274,-485],[-269,-497],[-275,-500],[-281,-489],[-274,-485]]],["building","",5,[[-300,293],[-306,338],[-272,327],[-280,303],[-282,304],[-287,290],[-300,293]]],["building","",5,[[-281,231],[-277,228],[-280,224],[-275,223],[-278,211],[-282,207],[-286,208],[-285,204],[-280,204],[-279,200],[-283,198],[-287,202],[-290,214],[-286,230],[-281,231]]],["building","",5,[[-299,57],[-311,87],[-294,94],[-282,64],[-299,57]]],["building","",5,[[-360,-638],[-329,-623],[-322,-638],[-325,-640],[-363,-640],[-360,-638]]],["building","",5,[[-339,-477],[-334,-475],[-332,-480],[-345,-487],[-347,-481],[-339,-477]]],["building","",5,[[-334,-474],[-329,-472],[-326,-478],[-332,-480],[-334,-474]]],["building","",5,[[-417,-636],[-341,-598],[-335,-610],[-395,-640],[-425,-640],[-417,-636]]],["building","",5,[[-370,-497],[-348,-485],[-340,-502],[-372,-518],[-380,-502],[-370,-497]]],["building","",5,[[-468,-635],[-461,-631],[-459,-635],[-405,-609],[-350,-580],[-343,-593],[-435,-640],[-470,-640],[-470,-636],[-468,-635]]],["building","",5,[[-452,-597],[-436,-589],[-431,-600],[-468,-619],[-470,-615],[-470,-606],[-452,-597]]],["building","",5,[[-431,-587],[-412,-577],[-414,-574],[-363,-551],[-356,-565],[-416,-594],[-417,-591],[-432,-597],[-436,-589],[-431,-587]]],["building","",5,[[-365,272],[-382,271],[-385,300],[-367,302],[-365,272]]],["building","",5,[[-463,-575],[-373,-530],[-365,-547],[-455,-591],[-457,-588],[-470,-595],[-470,-578],[-463,-575]]],["building","",5,[[-391,332],[-370,334],[-368,305],[-388,303],[-391,332]]],["building","",5,[[-395,12],[-387,14],[-386,10],[-380,12],[-375,-4],[-388,-8],[-395,12]]],["building","",5,[[-439,-540],[-425,-531],[-420,-541],[-433,-549],[-439,-540]]],["building","",5,[[-425,-529],[-394,-515],[-395,-512],[-386,-508],[-380,-521],[-420,-541],[-425,-529]]],["building","",5,[[-451,382],[-401,383],[-403,423],[-383,423],[-380,372],[-388,365],[-450,363],[-451,382]]],["building","",5,[[-457,-180],[-407,-165],[-410,-157],[-418,-159],[-421,-149],[-412,-146],[-420,-121],[-414,-121],[-410,-134],[-404,-132],[-401,-139],[-407,-141],[-401,-162],[-390,-159],[-387,-170],[-404,-174],[-454,-191],[-457,-180]]],["building","",5,[[-415,271],[-417,292],[-390,295],[-388,275],[-415,271]]],["building","",5,[[-409,24],[-411,41],[-390,44],[-389,38],[-397,37],[-396,26],[-409,24]]],["building","",5,[[-401,-140],[-403,-129],[-396,-127],[-393,-138],[-401,-140]]],["building","",5,[[-413,51],[-416,50],[-421,62],[-401,70],[-394,51],[-411,45],[-413,51]]],["building","",5,[[-461,-25],[-420,-13],[-415,-27],[-470,-43],[-470,-28],[-461,-25]]],["building","",5,[[-470,-141],[-419,-125],[-416,-136],[-467,-151],[-470,-141]]],["building","",5,[[-445,131],[-444,132],[-449,142],[-436,148],[-419,113],[-433,106],[-445,131]]],["building","",5,[[-444,92],[-433,96],[-426,75],[-423,77],[-420,68],[-434,64],[-440,81],[-442,80],[-445,89],[-444,92]]],["building","",5,[[-456,-10],[-426,-1],[-423,-11],[-470,-24],[-470,-14],[-456,-10]]],["building","",5,[[-464,7],[-433,16],[-430,7],[-470,-4],[-470,5],[-464,7]]],["building","",5,[[-468,154],[-465,148],[-436,105],[-449,100],[-470,132],[-470,152],[-468,154]]],["building","",5,[[-442,53],[-438,40],[-463,32],[-467,45],[-442,53]]],["building","",5,[[-462,30],[-444,35],[-438,18],[-456,12],[-462,30]]],["building","",5,[[-442,161],[-439,153],[-457,144],[-461,151],[-442,161]]],["building","",5,[[-440,453],[-440,441],[-455,441],[-455,453],[-440,453]]],["building","",5,[[-467,68],[-447,74],[-444,61],[-470,53],[-470,68],[-467,68]]],["building","",5,[[-458,88],[-452,90],[-448,77],[-470,70],[-470,84],[-458,88]]],["building","",5,[[-448,421],[-448,395],[-470,395],[-470,421],[-448,421]]],["building","",5,[[-451,-69],[-449,-77],[-455,-79],[-458,-72],[-451,-69]]],["building","",5,[[-458,-72],[-454,-87],[-460,-89],[-464,-74],[-458,-72]]],["building","",5,[[-470,-172],[-470,-144],[-455,-191],[-463,-193],[-470,-172]]],["building","",5,[[-387,189],[-369,160],[-362,156],[-354,158],[-352,165],[-353,170],[-360,169],[-368,206],[-376,222],[-408,205],[-419,224],[-367,252],[-345,211],[-336,164],[-342,150],[-356,142],[-363,141],[-371,144],[-378,148],[-399,180],[-387,189]]],["building","",8,[[395,-252],[387,-245],[400,-228],[410,-235],[396,-252],[424,-275],[437,-259],[481,-296],[477,-302],[495,-315],[471,-344],[461,-336],[460,-337],[454,-331],[455,-329],[427,-306],[426,-307],[413,-298],[411,-285],[397,-274],[400,-271],[394,-267],[389,-259],[395,-252]]],["building","",8,[[-339,318],[-340,330],[-336,330],[-334,319],[-339,318]]],["building","",8,[[-369,160],[-365,157],[-358,157],[-354,158],[-352,165],[-353,170],[-360,169],[-368,206],[-376,222],[-408,205],[-419,224],[-367,252],[-345,211],[-336,164],[-342,150],[-348,145],[-356,142],[-363,141],[-371,144],[-378,148],[-399,180],[-387,189],[-369,160]]],["building","",8,[[-367,474],[-350,476],[-330,331],[-336,330],[-334,319],[-330,319],[-320,247],[-334,245],[-343,317],[-339,318],[-340,330],[-347,329],[-367,474]]],["building","",8,[[-367,474],[-350,476],[-330,331],[-347,329],[-367,474]]],["building","",11,[[-300,101],[-321,93],[-328,112],[-307,119],[-300,101]]],["building","",12,[[-470,101],[-470,119],[-454,94],[-457,94],[-470,101]]],["building","",15,[[370,-324],[366,-329],[363,-329],[365,-331],[360,-336],[342,-324],[364,-298],[385,-294],[383,-281],[399,-280],[400,-299],[402,-300],[405,-313],[399,-314],[396,-312],[395,-314],[388,-315],[387,-310],[375,-311],[366,-322],[370,-324]]],["building","",15,[[-413,-86],[-416,-87],[-416,-97],[-423,-99],[-427,-91],[-430,-92],[-435,-78],[-409,-68],[-410,-65],[-374,-53],[-373,-59],[-368,-58],[-365,-70],[-367,-72],[-366,-77],[-400,-87],[-399,-92],[-406,-93],[-407,-87],[-413,-86]]],["building","",15,[[-387,458],[-386,443],[-431,441],[-432,455],[-387,458]]],["building","",15,[[-390,462],[-436,462],[-436,481],[-390,481],[-390,462]]],["building","",15,[[-468,481],[-458,481],[-459,462],[-468,463],[-468,481]]],["building","",15,[[-461,-86],[-465,-93],[-460,-107],[-465,-108],[-470,-98],[-470,-76],[-464,-74],[-461,-86]]],["building","",15,[[-469,482],[-469,465],[-470,465],[-470,482],[-469,482]]],["building","",19,[[-123,-550],[-125,-547],[-121,-545],[-120,-549],[-92,-535],[-89,-539],[-85,-537],[-83,-542],[-127,-564],[-132,-555],[-123,-550]]],["building","",19,[[-407,-104],[-410,-105],[-408,-120],[-420,-121],[-421,-115],[-464,-124],[-465,-133],[-462,-139],[-467,-140],[-470,-133],[-470,-109],[-426,-101],[-423,-99],[-409,-95],[-407,-104]]],["building","",19,[[-369,160],[-365,157],[-358,157],[-356,142],[-363,141],[-371,144],[-381,153],[-369,160]]],["building","",19,[[-374,240],[-373,241],[-376,247],[-367,252],[-356,232],[-365,227],[-364,226],[-366,225],[-374,240]]],["building","",19,[[-381,153],[-399,180],[-387,189],[-369,160],[-381,153]]],["building","",19,[[-365,227],[-364,226],[-355,230],[-345,211],[-341,192],[-364,187],[-368,206],[-375,220],[-366,225],[-367,226],[-365,227]]],["building","",19,[[-385,217],[-389,225],[-392,224],[-394,226],[-391,227],[-396,237],[-378,246],[-367,226],[-385,217]]],["building","",19,[[-408,205],[-419,224],[-399,235],[-388,216],[-408,205]]],["building","",19,[[-353,170],[-360,169],[-363,183],[-354,185],[-355,189],[-352,190],[-350,186],[-341,188],[-337,171],[-339,170],[-339,166],[-352,165],[-353,170]]],["building","",20,[[-466,94],[-466,89],[-470,88],[-470,94],[-466,94]]],["building","",26,[[-457,470],[-454,470],[-454,478],[-436,477],[-436,461],[-458,461],[-457,470]]],["building","",26,[[-399,180],[-387,189],[-373,167],[-386,159],[-399,180]]],["building","",33,[[-386,159],[-393,171],[-381,179],[-373,167],[-386,159]]],["building","",37,[[-456,282],[-445,288],[-420,237],[-431,232],[-456,282]]],["building","",41,[[-356,142],[-363,141],[-371,144],[-378,148],[-386,159],[-373,167],[-369,160],[-365,157],[-358,157],[-356,142]]],["building","",41,[[-374,240],[-373,241],[-376,247],[-367,252],[-356,232],[-365,227],[-364,226],[-355,230],[-351,223],[-371,212],[-375,220],[-366,225],[-374,240]]],["building","",41,[[-363,216],[-361,218],[-356,209],[-359,208],[-363,216]]],["building","",41,[[-408,205],[-413,214],[-393,225],[-388,216],[-408,205]]],["building","",41,[[-350,186],[-341,188],[-337,171],[-339,170],[-339,166],[-352,165],[-353,170],[-360,169],[-363,183],[-354,185],[-355,189],[-364,187],[-368,206],[-345,211],[-341,192],[-352,190],[-350,186]]],["building","",41,[[-389,225],[-392,224],[-394,226],[-391,227],[-396,237],[-378,246],[-367,226],[-385,217],[-389,225]]],["building","",41,[[-419,224],[-399,235],[-393,225],[-413,214],[-419,224]]],["building","",41,[[-358,157],[-354,158],[-352,165],[-346,166],[-347,164],[-336,164],[-342,150],[-356,142],[-358,157]]],["building","",41,[[-373,167],[-386,159],[-389,165],[-378,173],[-373,167]]],["building","",44,[[-467,458],[-466,435],[-470,435],[-470,458],[-467,458]]],["building","",44,[[-418,330],[-419,302],[-439,302],[-440,310],[-453,310],[-451,302],[-464,297],[-470,315],[-470,329],[-418,330]]],["building","",52,[[229,-441],[215,-405],[210,-396],[242,-385],[236,-370],[274,-354],[280,-370],[305,-360],[311,-355],[314,-367],[326,-400],[333,-411],[319,-414],[242,-445],[232,-451],[229,-441]]],["landcover","wood",0,[[118,-601],[113,-541],[131,-437],[164,-291],[169,-265],[177,-240],[184,-245],[178,-286],[188,-312],[193,-346],[193,-394],[165,-476],[144,-503],[166,-515],[157,-604],[171,-613],[202,-567],[226,-554],[262,-526],[262,-511],[324,-484],[331,-503],[339,-499],[354,-535],[360,-532],[382,-588],[403,-579],[402,-573],[372,-495],[374,-482],[367,-462],[359,-451],[352,-445],[322,-364],[335,-370],[342,-365],[283,-310],[265,-282],[267,-279],[245,-219],[296,-203],[294,-210],[300,-228],[308,-237],[320,-244],[329,-246],[347,-245],[365,-236],[374,-218],[371,-204],[400,-227],[386,-245],[389,-259],[393,-267],[336,-322],[374,-369],[413,-382],[418,-415],[406,-417],[408,-432],[412,-438],[429,-501],[450,-547],[456,-566],[481,-589],[480,-598],[543,-599],[545,-594],[555,-595],[560,-582],[589,-578],[558,-422],[600,-415],[638,-442],[634,-452],[645,-466],[657,-459],[675,-459],[671,-451],[676,-437],[706,-441],[703,-532],[750,-561],[750,-640],[103,-640],[118,-601]]],["landcover","grass",0,[[413,475],[409,428],[404,425],[394,432],[389,427],[357,449],[358,454],[366,454],[372,490],[413,490],[413,475]]],["landcover","grass",0,[[581,443],[504,469],[462,480],[462,490],[750,490],[750,363],[581,443]]],["landcover","grass",0,[[639,238],[626,275],[635,331],[652,390],[706,366],[750,342],[750,289],[639,238]]],["landcover","grass",0,[[684,-138],[625,-127],[537,-86],[515,-66],[503,-44],[496,-28],[494,-13],[495,73],[624,117],[670,123],[750,114],[750,-136],[684,-138]]],["landcover","grass",0,[[-37,487],[14,267],[3,266],[-27,258],[-43,251],[-72,292],[-83,299],[-109,310],[-147,321],[-162,313],[-186,310],[-223,312],[-224,309],[-277,333],[-306,338],[-312,355],[-319,361],[-333,359],[-351,490],[-100,490],[-37,487]]],["landcover","grass",0,[[-200,43],[-177,67],[-256,167],[-262,208],[-236,245],[-196,253],[-186,310],[-162,313],[-147,321],[-109,310],[-83,299],[-72,292],[-43,251],[-26,248],[-3,198],[14,194],[26,181],[29,165],[69,103],[54,49],[36,16],[0,-33],[-60,-78],[-145,-117],[-204,8],[-209,26],[-207,28],[-213,39],[-200,43]]],["landcover","grass",0,[[7,-318],[-17,-277],[-18,-271],[12,-246],[24,-240],[32,-243],[48,-258],[54,-269],[56,-280],[42,-300],[31,-311],[12,-319],[7,-318]]],["landcover","grass",0,[[-38,385],[-42,398],[-47,403],[-53,403],[-55,406],[-54,417],[-46,424],[-42,423],[-37,411],[-34,391],[-36,385],[-38,385]]],["landcover","grass",0,[[-188,410],[-185,409],[-181,413],[-167,411],[-162,418],[-148,422],[-133,421],[-122,418],[-112,412],[-100,399],[-98,394],[-98,374],[-95,368],[-79,353],[-59,346],[-58,344],[-59,339],[-65,333],[-76,329],[-94,329],[-100,341],[-115,352],[-120,367],[-124,371],[-129,372],[-134,372],[-146,364],[-169,356],[-191,354],[-202,355],[-191,374],[-187,390],[-193,407],[-188,410]]],["landcover","grass",0,[[-37,376],[-34,376],[-24,361],[-21,353],[-17,333],[-18,313],[-20,312],[-22,323],[-29,338],[-34,345],[-43,351],[-38,364],[-37,376]]],["landcover","grass",0,[[-38,312],[-35,317],[-37,328],[-52,337],[-55,343],[-54,344],[-44,339],[-32,325],[-30,317],[-30,306],[-38,312]]],["landcover","grass",0,[[-141,435],[-134,441],[-125,444],[-116,444],[-108,443],[-85,430],[-72,428],[-63,430],[-49,439],[-41,455],[-40,461],[-31,450],[10,271],[-27,260],[-36,256],[-44,262],[-51,290],[-50,292],[-36,284],[-29,282],[-3,288],[-7,307],[-13,306],[-15,308],[-12,328],[-16,350],[-24,370],[-30,378],[-31,399],[-39,424],[-44,427],[-52,425],[-57,419],[-59,403],[-66,390],[-72,384],[-84,379],[-89,382],[-88,389],[-89,398],[-98,412],[-111,423],[-123,429],[-143,431],[-141,435]]],["landcover","grass",0,[[-306,135],[-259,25],[-328,2],[-345,52],[-351,87],[-359,86],[-368,111],[-306,135]]],["landcover","grass",0,[[-465,-152],[-426,-139],[-418,-166],[-456,-179],[-465,-152]]],["landcover","grass",0,[[302,-198],[339,-189],[354,-193],[400,-228],[387,-245],[391,-272],[337,-322],[295,-287],[267,-237],[263,-212],[302,-198]]],["landcover","grass",0,[[731,-329],[579,-302],[549,-294],[512,-282],[365,-157],[353,-132],[350,-29],[344,4],[306,66],[240,110],[209,74],[75,-153],[23,-221],[-230,-399],[-237,-375],[-40,-247],[10,-203],[44,-165],[68,-131],[166,45],[187,99],[227,156],[293,197],[318,204],[343,203],[371,187],[402,147],[406,123],[405,93],[406,65],[396,-12],[387,-66],[376,-99],[375,-113],[379,-130],[393,-145],[517,-254],[539,-262],[678,-301],[750,-307],[750,-331],[731,-329]]],["landcover","grass",0,[[-341,-427],[-237,-375],[-230,-399],[-264,-415],[-405,-497],[-470,-551],[-470,-487],[-341,-427]]],["landcover","grass",0,[[34,-617],[20,-563],[52,-557],[49,-589],[53,-640],[38,-640],[34,-617]]],["landcover","grass",0,[[-443,-99],[-441,-95],[-427,-91],[-423,-99],[-426,-101],[-443,-104],[-443,-99]]],["landcover","grass",0,[[-458,-103],[-455,-100],[-449,-98],[-449,-102],[-455,-104],[-454,-106],[-459,-107],[-458,-103]]],["landcover","wood",0,[[498,276],[506,272],[505,266],[524,250],[525,240],[512,230],[480,222],[451,224],[434,236],[433,260],[426,270],[431,276],[494,271],[498,276]]],["landcover","wood",0,[[490,148],[480,186],[486,195],[561,216],[550,182],[519,174],[522,154],[490,148]]],["landcover","wood",0,[[713,232],[665,208],[638,199],[628,214],[619,218],[614,214],[602,219],[604,222],[610,221],[618,229],[619,236],[627,233],[637,246],[639,238],[750,289],[750,253],[713,232]]],["landcover","grass",0,[[-37,487],[-101,490],[-38,490],[-37,487]]],["landcover","grass",0,[[104,-596],[103,-558],[109,-518],[157,-323],[173,-328],[135,-483],[128,-573],[118,-640],[95,-640],[104,-596]]],["landcover","grass",0,[[567,490],[503,490],[481,485],[480,487],[482,490],[567,490]]],["landcover","grass",0,[[607,481],[587,481],[587,490],[607,490],[607,481]]],["landcover","grass",0,[[737,-426],[736,-424],[735,-392],[737,-390],[750,-390],[750,-426],[737,-426]]],["landcover","wood",0,[[240,-220],[215,-227],[212,-219],[210,-202],[211,-187],[235,-172],[247,-152],[288,-102],[293,-81],[293,-13],[305,-8],[315,-21],[318,-87],[307,-137],[282,-174],[244,-197],[225,-204],[233,-219],[240,-219],[240,-220]]],["landcover","wood",0,[[233,-144],[238,-125],[233,-117],[241,-89],[234,-89],[228,-102],[222,-121],[214,-139],[210,-168],[206,-173],[201,-171],[220,-84],[234,-33],[286,-13],[288,-32],[284,-95],[237,-154],[233,-144]]],["landcover","wood",0,[[177,-204],[176,-191],[223,-39],[226,-38],[186,-186],[190,-215],[177,-204]]],["landcover","grass",0,[[-174,147],[-177,152],[-174,158],[-168,159],[-161,157],[-160,154],[-163,148],[-169,146],[-174,147]]],["landcover","grass",0,[[-158,99],[-148,104],[-142,90],[-151,86],[-158,99]]],["landcover","grass",0,[[-232,443],[-231,445],[-227,441],[-231,436],[-232,443]]],["landcover","grass",0,[[-230,451],[-226,453],[-222,451],[-226,448],[-230,451]]],["landcover","wood",0,[[-164,71],[-137,79],[-91,76],[-89,70],[-78,66],[-49,67],[-31,80],[-36,56],[-28,48],[-45,27],[-81,-6],[-109,8],[-118,17],[-129,54],[-155,44],[-176,54],[-164,71]]],["landcover","grass",0,[[-440,-541],[-435,-552],[-470,-571],[-470,-565],[-440,-541]]],["landcover","grass",0,[[318,-165],[321,-158],[323,-144],[327,-137],[332,-151],[345,-168],[341,-172],[329,-169],[315,-171],[318,-165]]],["park","protected_area",0,[[-236,37],[-289,177],[-277,179],[-281,196],[-268,203],[-256,166],[-239,131],[-186,65],[-203,45],[-230,28],[-236,37]]],["transportation","path",0,[[-292,-252],[-304,-215],[-275,-206],[-263,-243],[-245,-245],[-258,-253],[-306,-269],[-292,-252]]],["transportation","path",0,[[547,157],[574,169],[576,175],[579,177],[588,176],[595,179],[598,184],[607,185],[616,191],[618,189],[652,128],[591,114],[585,117],[566,113],[547,157]]],["transportation","path",0,[[-28,354],[-22,348],[-28,342],[-34,348],[-28,354]]],["transportation","path",0,[[-333,332],[-345,331],[-365,469],[-353,471],[-333,332]]],["transportation","path",0,[[142,398],[143,394],[145,398]]],["transportation","path",0,[[211,402],[305,402]]],["transportation","path",0,[[233,-220],[183,-239]]],["transportation","path",0,[[51,-610],[83,-610]]],["transportation","path",0,[[32,207],[71,218]]],["transportation","service",0,[[266,-337],[232,-351]]],["transportation","path",0,[[83,-610],[89,-610]]],["transportation","primary",0,[[227,-208],[194,-221]]],["transportation","path",0,[[32,207],[36,195]]],["transportation","path",0,[[71,218],[80,220],[78,226]]],["transportation","service",0,[[277,-360],[237,-376]]],["transportation","service",0,[[345,-461],[330,-466]]],["transportation","path",0,[[-377,484],[-337,487]]],["transportation","path",0,[[-337,487],[-74,475],[-55,471],[-29,469]]],["transportation","path",0,[[-337,487],[-338,490]]],["transportation","service",0,[[30,270],[19,266],[-23,257],[-41,250]]],["transportation","service",0,[[-269,324],[-269,324]]],["transportation","service",0,[[-269,324],[-246,314],[-249,308]]],["transportation","service",0,[[-267,338],[-269,324]]],["transportation","service",0,[[-269,324],[-286,281]]],["transportation","service",0,[[-286,281],[-289,276],[-289,269],[-269,262]]],["transportation","service",0,[[-311,284],[-296,284],[-286,281]]],["transportation","service",0,[[537,330],[513,326],[509,317]]],["transportation","service",0,[[545,408],[567,399],[586,382],[593,368],[537,330]]],["transportation","service",0,[[537,330],[523,308]]],["transportation","service",0,[[558,441],[545,408]]],["transportation","service",0,[[545,408],[535,389],[520,371],[511,368],[491,402],[530,384]]],["transportation","service",0,[[478,467],[481,485],[503,490],[579,490]]],["transportation","service",0,[[206,286],[203,293],[206,302],[245,324],[285,341],[293,352],[293,366]]],["transportation","service",0,[[508,-291],[497,-311],[483,-301]]],["transportation","service",0,[[546,-306],[529,-352],[515,-358],[439,-372]]],["transportation","service",0,[[676,-332],[673,-350],[672,-383],[673,-425]]],["transportation","service",0,[[353,-380],[384,-406],[410,-425],[417,-434],[433,-499],[452,-532],[453,-547],[458,-564],[485,-589],[485,-594],[465,-592],[454,-585],[412,-524],[396,-508]]],["transportation","service",0,[[-322,-193],[-362,-204]]],["transportation","service",0,[[-304,-215],[-429,-254],[-470,-272]]],["transportation","service",0,[[750,94],[724,111],[683,118]]],["transportation","path",0,[[-414,-501],[-411,-504],[-395,-495],[-393,-498],[-378,-489],[-375,-494]]],["transportation","path",0,[[-300,143],[-293,146]]],["transportation","path",0,[[-186,127],[-190,126],[-186,126]]],["transportation","path",0,[[-215,203],[-227,202]]],["transportation","path",0,[[-209,142],[-212,145],[-215,142],[-213,140]]],["transportation","path",0,[[-181,136],[-186,140],[-185,141],[-181,138]]],["transportation","path",0,[[-240,-3],[-236,-2]]],["transportation","path",0,[[-232,-41],[-221,-37]]],["transportation","path",0,[[82,126],[73,132]]],["transportation","path",0,[[47,159],[37,158]]],["transportation","path",0,[[-98,93],[-112,87]]],["transportation","path",0,[[-98,186],[-112,200]]],["transportation","path",0,[[51,378],[51,391]]],["transportation","path",0,[[29,478],[30,474],[25,472],[23,481]]],["transportation","path",0,[[-145,264],[-150,260],[-147,258]]],["transportation","path",0,[[-208,236],[-207,226]]],["transportation","path",0,[[-214,241],[-224,240]]],["transportation","path",0,[[-239,313],[-227,308],[-232,286],[-224,292]]],["transportation","path",0,[[292,-21],[250,-33]]],["transportation","path",0,[[349,55],[325,45]]],["transportation","path",0,[[351,-2],[345,-3],[343,2],[338,0]]],["transportation","path",0,[[573,-548],[581,-550],[586,-548]]],["transportation","path",0,[[485,-594],[499,-640]]],["transportation","path",0,[[233,-338],[242,-360]]],["transportation","path",0,[[302,-225],[281,-234],[281,-247],[284,-262]]],["transportation","path",0,[[255,-329],[264,-351]]],["transportation","path",0,[[257,-211],[259,-220],[215,-241]]],["transportation","path",0,[[158,-329],[177,-251],[194,-249],[195,-253]]],["transportation","path",0,[[152,-333],[156,-333],[156,-343]]],["transportation","path",0,[[-210,-87],[-200,-85]]],["transportation","path",0,[[-246,-405],[-257,-412],[-255,-415],[-246,-409],[-240,-416]]],["transportation","path",0,[[14,-495],[7,-497]]],["transportation","path",0,[[-13,-427],[-17,-429]]],["transportation","path",0,[[137,-390],[142,-390]]],["transportation","path",0,[[148,-412],[143,-421]]],["transportation","path",0,[[142,-432],[147,-426]]],["transportation","path",0,[[133,-437],[124,-437]]],["transportation","path",0,[[121,-523],[121,-520]]],["transportation","path",0,[[121,-536],[121,-538]]],["transportation","path",0,[[113,-513],[117,-515]]],["transportation","path",0,[[102,-600],[100,-606],[103,-607]]],["transportation","path",0,[[101,-630],[109,-628]]],["transportation","path",0,[[44,-635],[53,-633]]],["transportation","service",0,[[267,24],[285,4],[292,-21],[291,-65],[287,-96],[243,-154],[216,-181],[209,-191]]],["transportation","service",0,[[293,-330],[300,-338],[297,-350],[292,-354],[277,-360]]],["transportation","service",0,[[-455,-510],[-414,-485]]],["transportation","service",0,[[-414,-485],[-362,-457],[-358,-452],[-321,-435]]],["transportation","service",0,[[-414,-485],[-407,-496]]],["transportation","service",0,[[-470,-306],[-410,-280],[-417,-264],[-470,-286]]],["transportation","service",0,[[-412,-249],[-398,-285]]],["transportation","service",0,[[-233,12],[-222,15],[-180,-85]]],["transportation","service",0,[[497,-311],[498,-312]]],["transportation","service",0,[[610,-391],[672,-383]]],["transportation","service",0,[[510,-578],[487,-577],[485,-589],[533,-594]]],["transportation","service",0,[[197,-291],[189,-286],[194,-264],[197,-262]]],["transportation","service",0,[[241,-267],[243,-258],[254,-253]]],["transportation","service",0,[[607,-332],[606,-339],[611,-396]]],["transportation","service",0,[[143,-221],[137,-177]]],["transportation","path",0,[[-330,362],[-326,363],[-335,451],[-333,458],[-323,466],[-314,468],[-55,461],[-40,464],[-28,463]]],["transportation","service",0,[[-470,432],[-371,438]]],["transportation","service",0,[[651,398],[637,360],[624,307],[619,273],[598,230],[597,218],[599,212],[606,203]]],["transportation","service",0,[[606,203],[623,189],[657,127],[683,118]]],["transportation","service",0,[[606,203],[602,197],[587,187]]],["transportation","service",0,[[120,-331],[40,-312]]],["transportation","service",0,[[7,-327],[22,-323],[40,-312]]],["transportation","service",0,[[40,-312],[60,-289],[61,-274],[56,-260],[48,-249],[27,-236],[16,-234],[-23,-264],[-24,-275],[-1,-317],[5,-322],[7,-327]]],["transportation","service",0,[[7,-327],[13,-348],[8,-356],[5,-370],[5,-388],[10,-404]]],["transportation","service",0,[[75,-509],[65,-505],[53,-495],[35,-454]]],["transportation","service",0,[[-470,288],[-467,290],[-435,290]]],["transportation","path",0,[[-424,490],[-424,487]]],["transportation","path",0,[[-411,104],[-373,-10],[-376,-19]]],["transportation","path",0,[[-368,-44],[-364,-50],[-329,-154]]],["transportation","path",0,[[-333,-3],[-262,16],[-249,18]]],["transportation","path",0,[[-249,18],[-241,21]]],["transportation","path",0,[[-241,21],[-233,24],[-223,4],[-241,-1]]],["transportation","path",0,[[-249,18],[-241,-1]]],["transportation","path",0,[[-241,-1],[-240,-3],[-255,-8]]],["transportation","path",0,[[-381,14],[-409,21],[-416,30],[-425,59]]],["transportation","path",0,[[-375,117],[-336,1],[-333,-3]]],["transportation","path",0,[[-333,-3],[-322,-31],[-323,-35],[-299,-116]]],["transportation","path",0,[[-179,133],[-181,136]]],["transportation","path",0,[[-187,130],[-186,127]]],["transportation","path",0,[[-227,202],[-240,202]]],["transportation","path",0,[[-240,202],[-248,195],[-249,178],[-246,165],[-238,153],[-221,138],[-212,133],[-199,130],[-187,130]]],["transportation","path",0,[[-187,130],[-179,133]]],["transportation","path",0,[[-179,133],[-175,138],[-157,141],[-137,147]]],["transportation","path",0,[[-137,147],[-101,139],[-96,133]]],["transportation","path",0,[[-204,203],[-204,236],[-208,236],[-214,241],[-214,244],[-235,242],[-243,229],[-244,212],[-240,202]]],["transportation","path",0,[[-182,182],[-177,189]]],["transportation","path",0,[[-177,189],[-178,198],[-176,200],[-164,203]]],["transportation","path",0,[[-164,203],[-161,209],[-151,211]]],["transportation","path",0,[[-151,211],[-142,210],[-134,216]]],["transportation","path",0,[[-164,203],[-161,194]]],["transportation","path",0,[[-161,194],[-161,194]]],["transportation","path",0,[[-137,162],[-122,161],[-116,158],[-77,160]]],["transportation","path",0,[[-77,160],[-72,162]]],["transportation","path",0,[[-62,-31],[-43,-11],[-39,-2],[-30,9],[-21,17],[-8,22],[-2,27],[-1,34]]],["transportation","path",0,[[-1,34],[3,44],[13,52],[19,54],[35,52]]],["transportation","path",0,[[-82,-13],[-23,42]]],["transportation","path",0,[[-23,42],[-18,62],[-10,73],[10,88],[9,89],[-1,87],[-16,74],[-30,58],[-33,59],[-34,64],[-29,81],[-22,88],[-24,88],[-50,71],[-60,69],[-85,71],[-87,77],[-91,78]]],["transportation","path",0,[[-91,78],[-109,81],[-125,116],[-160,100],[-162,104],[-165,104],[-170,113],[-173,113]]],["transportation","path",0,[[-23,42],[-10,39],[-1,34]]],["transportation","path",0,[[73,132],[65,131]]],["transportation","path",0,[[107,184],[115,180],[108,166]]],["transportation","path",0,[[32,189],[37,190],[36,195]]],["transportation","path",0,[[-21,200],[-25,171],[-42,158],[-50,157],[-96,133]]],["transportation","path",0,[[-96,133],[-109,118],[-91,78]]],["transportation","path",0,[[1,140],[29,151]]],["transportation","path",0,[[29,151],[37,158]]],["transportation","path",0,[[29,151],[24,163],[8,185],[-9,196],[-21,200]]],["transportation","path",0,[[-21,200],[-29,205]]],["transportation","path",0,[[-77,160],[-98,186]]],["transportation","path",0,[[-56,207],[-74,190]]],["transportation","path",0,[[-46,251],[-45,255],[-54,292],[-49,295],[-28,285],[-19,305]]],["transportation","path",0,[[-19,305],[-16,309],[-15,323],[-17,345],[-21,357]]],["transportation","path",0,[[-21,357],[-34,381]]],["transportation","path",0,[[-34,381],[-34,405],[-39,421],[-44,426],[-51,423]]],["transportation","path",0,[[-51,423],[-57,414],[-56,401]]],["transportation","path",0,[[-56,401],[-61,390],[-69,382],[-92,375]]],["transportation","path",0,[[-37,339],[-37,340]]],["transportation","path",0,[[-37,340],[-31,345]]],["transportation","path",0,[[71,225],[78,226]]],["transportation","path",0,[[143,394],[143,392]]],["transportation","path",0,[[137,416],[141,417]]],["transportation","path",0,[[136,422],[137,416]]],["transportation","path",0,[[137,416],[142,398]]],["transportation","path",0,[[-21,357],[-25,351]]],["transportation","path",0,[[-39,379],[-34,381]]],["transportation","path",0,[[-48,348],[-40,365],[-41,384],[-47,401],[-56,401]]],["transportation","path",0,[[-51,423],[-53,424]]],["transportation","path",0,[[-147,429],[-128,424],[-113,418],[-101,408],[-94,397],[-92,375]]],["transportation","path",0,[[-92,375],[-86,365],[-75,357],[-48,348]]],["transportation","path",0,[[-48,348],[-37,340]]],["transportation","path",0,[[-37,340],[-30,331],[-26,322],[-26,314],[-19,305]]],["transportation","path",0,[[-221,379],[-215,386],[-203,390]]],["transportation","path",0,[[-208,353],[-220,355],[-229,360],[-226,369],[-220,370]]],["transportation","path",0,[[-220,370],[-202,381]]],["transportation","path",0,[[-212,355],[-214,364],[-220,370]]],["transportation","path",0,[[-220,370],[-221,379]]],["transportation","path",0,[[-221,379],[-224,385],[-224,389],[-219,396],[-207,394],[-203,390]]],["transportation","path",0,[[-203,390],[-191,384]]],["transportation","path",0,[[-142,357],[-131,362],[-126,361],[-124,357],[-127,353]]],["transportation","path",0,[[-141,332],[-142,315],[-152,313],[-156,311],[-157,308],[-157,301]]],["transportation","path",0,[[-157,301],[-156,284],[-154,278],[-156,264]]],["transportation","path",0,[[-157,301],[-138,301],[-130,308],[-123,306],[-114,302],[-121,297],[-131,292],[-132,290],[-131,287],[-112,283],[-114,279],[-127,279],[-162,244],[-160,241],[-136,252],[-127,250]]],["transportation","path",0,[[-177,216],[-174,223],[-127,250]]],["transportation","path",0,[[-127,250],[-111,253],[-101,250],[-99,233],[-116,189],[-142,175],[-137,162]]],["transportation","path",0,[[-137,162],[-137,147]]],["transportation","path",0,[[-162,254],[-164,263],[-156,264]]],["transportation","path",0,[[-156,264],[-145,264]]],["transportation","path",0,[[-186,220],[-177,216]]],["transportation","path",0,[[-177,216],[-158,216],[-151,211]]],["transportation","path",0,[[-151,211],[-149,200],[-161,194]]],["transportation","path",0,[[-161,194],[-172,189],[-177,189]]],["transportation","path",0,[[-177,189],[-185,196],[-204,203]]],["transportation","path",0,[[-204,203],[-215,203]]],["transportation","path",0,[[-182,343],[-183,337],[-180,332],[-176,335],[-170,333],[-162,334],[-158,338]]],["transportation","path",0,[[-236,332],[-236,328],[-239,322],[-244,325]]],["transportation","path",0,[[-309,213],[-303,179],[-297,158],[-241,21]]],["transportation","path",0,[[-330,362],[-351,359]]],["transportation","path",0,[[-283,362],[-320,366]]],["transportation","path",0,[[-283,359],[-284,376],[-287,383]]],["transportation","path",0,[[-262,346],[-272,352]]],["transportation","path",0,[[-272,352],[-276,358]]],["transportation","path",0,[[-276,358],[-283,359]]],["transportation","path",0,[[-283,359],[-288,354],[-289,349],[-286,344],[-278,343],[-274,346],[-272,352]]],["transportation","path",0,[[-267,364],[-273,364],[-274,367],[-271,371],[-266,369]]],["transportation","path",0,[[-276,385],[-275,390],[-272,391],[-268,390],[-268,385]]],["transportation","path",0,[[-268,385],[-262,381],[-264,378],[-264,373],[-267,364]]],["transportation","path",0,[[-267,364],[-267,359],[-276,358]]],["transportation","path",0,[[-268,385],[-270,383],[-276,385]]],["transportation","path",0,[[-276,385],[-287,383]]],["transportation","path",0,[[-287,383],[-293,386],[-305,386],[-308,389]]],["transportation","path",0,[[-348,462],[-348,463]]],["transportation","path",0,[[-111,490],[-112,476]]],["transportation","path",0,[[-134,490],[-135,477]]],["transportation","path",0,[[-152,490],[-153,478]]],["transportation","path",0,[[-97,487],[-97,490]]],["transportation","path",0,[[-48,485],[-50,490]]],["transportation","path",0,[[21,484],[9,483]]],["transportation","path",0,[[378,490],[375,485]]],["transportation","path",0,[[463,483],[465,490]]],["transportation","path",0,[[648,410],[658,432]]],["transportation","path",0,[[658,432],[683,490]]],["transportation","path",0,[[669,401],[673,414],[674,422]]],["transportation","path",0,[[674,422],[703,490]]],["transportation","path",0,[[580,441],[585,454],[584,474]]],["transportation","path",0,[[584,474],[584,481],[579,485],[579,490]]],["transportation","path",0,[[414,480],[414,490]]],["transportation","path",0,[[375,441],[385,453],[398,442],[404,470],[414,480]]],["transportation","path",0,[[414,480],[463,483]]],["transportation","path",0,[[463,483],[503,472],[580,441]]],["transportation","path",0,[[580,441],[669,401]]],["transportation","path",0,[[669,401],[750,363]]],["transportation","path",0,[[195,404],[211,402]]],["transportation","path",0,[[305,402],[332,404],[353,411],[355,415]]],["transportation","path",0,[[215,85],[228,79],[245,79],[260,75],[311,41],[326,22],[338,0],[347,-27],[349,-66],[348,-122],[356,-150],[371,-172],[507,-283],[531,-294],[556,-303]]],["transportation","path",0,[[556,-303],[581,-310],[750,-338]]],["transportation","path",0,[[250,-33],[248,-69]]],["transportation","path",0,[[556,-303],[548,-326]]],["transportation","path",0,[[667,-349],[670,-325]]],["transportation","path",0,[[573,-618],[573,-618]]],["transportation","path",0,[[573,-618],[580,-602],[588,-601]]],["transportation","path",0,[[588,-601],[601,-598],[621,-573],[623,-546],[620,-534],[626,-511]]],["transportation","path",0,[[557,-609],[515,-605]]],["transportation","path",0,[[515,-605],[512,-615],[505,-624],[495,-629],[475,-630],[471,-618],[489,-610],[505,-605],[515,-605]]],["transportation","path",0,[[560,-606],[557,-609]]],["transportation","path",0,[[557,-609],[547,-625],[542,-640]]],["transportation","path",0,[[283,-591],[280,-596]]],["transportation","path",0,[[249,-609],[244,-640]]],["transportation","path",0,[[176,-476],[181,-470]]],["transportation","path",0,[[181,-470],[194,-452]]],["transportation","path",0,[[180,-470],[181,-470]]],["transportation","path",0,[[181,-470],[195,-480],[227,-440]]],["transportation","path",0,[[197,-262],[195,-253]]],["transportation","path",0,[[194,-249],[206,-245]]],["transportation","path",0,[[183,-239],[177,-244],[170,-264],[102,-524]]],["transportation","path",0,[[207,-273],[233,-338]]],["transportation","path",0,[[230,-265],[255,-329]]],["transportation","path",0,[[345,-227],[370,-203]]],["transportation","path",0,[[370,-203],[371,-203]]],["transportation","path",0,[[327,-236],[318,-246],[311,-258],[309,-272],[313,-287],[325,-298],[337,-304],[353,-301],[362,-293],[369,-279],[371,-266],[368,-254],[361,-244],[346,-233]]],["transportation","path",0,[[246,-84],[239,-83],[239,-68],[248,-69]]],["transportation","path",0,[[248,-69],[256,-69],[256,-84],[246,-84]]],["transportation","path",0,[[246,-84],[244,-99],[229,-111],[223,-137]]],["transportation","path",0,[[223,-137],[216,-144],[216,-181]]],["transportation","path",0,[[305,-195],[304,-195]]],["transportation","path",0,[[304,-195],[300,-208],[300,-218],[302,-225],[312,-238],[320,-243]]],["transportation","path",0,[[257,-211],[270,-214],[278,-223],[281,-234]]],["transportation","path",0,[[223,-137],[243,-139]]],["transportation","path",0,[[156,-343],[159,-350]]],["transportation","path",0,[[156,-333],[157,-330],[161,-331],[161,-347],[150,-367],[151,-378]]],["transportation","path",0,[[151,-378],[155,-393],[148,-412]]],["transportation","path",0,[[-215,-86],[-210,-87]]],["transportation","path",0,[[-306,-271],[-306,-269]]],["transportation","path",0,[[-245,-245],[-243,-246]]],["transportation","path",0,[[-246,-405],[-210,-382]]],["transportation","path",0,[[-161,-516],[-188,-529]]],["transportation","path",0,[[-162,-600],[-121,-585]]],["transportation","path",0,[[-27,-619],[-22,-640]]],["transportation","path",0,[[24,-536],[24,-535]]],["transportation","path",0,[[24,-535],[29,-531],[28,-524]]],["transportation","path",0,[[-46,-431],[-38,-428],[-26,-435]]],["transportation","path",0,[[-26,-435],[-17,-429]]],["transportation","path",0,[[-60,-374],[-70,-379]]],["transportation","path",0,[[-65,-362],[-60,-374]]],["transportation","path",0,[[-60,-374],[-51,-390],[-35,-410],[-26,-435]]],["transportation","path",0,[[-26,-435],[-15,-452],[-5,-478],[2,-488],[13,-512],[15,-522],[15,-531],[10,-538]]],["transportation","path",0,[[10,-538],[18,-557],[7,-558],[-1,-544],[10,-538]]],["transportation","path",0,[[10,-538],[24,-535]]],["transportation","path",0,[[24,-535],[62,-529]]],["transportation","path",0,[[-2,-455],[-13,-427],[-25,-405]]],["transportation","path",0,[[151,-378],[147,-391]]],["transportation","path",0,[[147,-391],[138,-411],[133,-437]]],["transportation","path",0,[[133,-437],[131,-458],[127,-475],[129,-483],[126,-496]]],["transportation","path",0,[[147,-391],[142,-390]]],["transportation","path",0,[[142,-432],[133,-437]]],["transportation","path",0,[[143,-421],[147,-426]]],["transportation","path",0,[[95,-559],[59,-552]]],["transportation","path",0,[[57,-561],[47,-558],[44,-549]]],["transportation","path",0,[[50,-595],[38,-596]]],["transportation","path",0,[[85,-595],[102,-598],[102,-600]]],["transportation","path",0,[[89,-624],[84,-627]]],["transportation","path",0,[[106,-608],[109,-608]]],["transportation","path",0,[[111,-640],[113,-635],[109,-628],[109,-608]]],["transportation","path",0,[[109,-608],[116,-598],[122,-572],[121,-538]]],["transportation","path",0,[[35,-636],[44,-635]]],["transportation","path",0,[[45,-640],[42,-627],[43,-621],[41,-615],[34,-613],[19,-616]]],["transportation","path",0,[[-102,-628],[-97,-639],[-99,-640]]],["transportation","path",0,[[599,-640],[587,-627],[573,-618]]],["transportation","path",0,[[573,-618],[561,-610],[560,-606]]],["transportation","path",0,[[560,-606],[572,-551],[580,-525],[582,-445],[604,-419],[604,-409],[608,-405],[611,-396]]],["transportation","path",0,[[598,-640],[606,-623],[588,-601]]],["transportation","path",0,[[588,-601],[588,-601]]],["transportation","path",0,[[750,-363],[606,-339],[548,-326]]],["transportation","path",0,[[548,-326],[531,-320],[507,-309],[484,-294],[370,-203]]],["transportation","path",0,[[370,-203],[356,-192],[340,-186],[332,-186],[304,-195]]],["transportation","path",0,[[304,-195],[257,-211]]],["transportation","path",0,[[257,-211],[233,-220]]],["transportation","path",0,[[750,339],[643,391],[563,433],[538,443],[463,464],[463,483]]],["transportation","path",0,[[463,483],[463,490]]],["transportation","path",0,[[750,384],[722,400],[692,411],[674,422]]],["transportation","path",0,[[674,422],[658,432]]],["transportation","path",0,[[658,432],[624,447],[603,461],[591,465],[584,474]]],["transportation","path",0,[[584,474],[584,474]]],["transportation","path",0,[[705,15],[707,2],[701,-9],[694,-13],[687,-12]]],["transportation","path",0,[[687,-12],[681,-4],[680,19]]],["transportation","path",0,[[637,34],[654,24],[669,19],[680,19]]],["transportation","path",0,[[680,19],[705,15]]],["transportation","path",0,[[705,15],[735,11]]],["transportation","path",0,[[678,-23],[687,-12]]],["transportation","path",0,[[704,-26],[713,-6],[720,2],[723,5],[739,12],[746,19],[738,4],[735,3],[725,5]]],["transportation","path",0,[[681,-640],[679,-626],[664,-609],[658,-587],[642,-570],[626,-534],[627,-485],[601,-443],[596,-439],[581,-450]]],["transportation","path",0,[[734,-133],[750,-133]]],["transportation","path",0,[[597,218],[606,218],[618,211],[631,198],[652,159],[672,141],[727,118],[750,103]]],["transportation","path",0,[[315,190],[335,189],[351,186],[364,179],[377,170],[388,159],[395,147],[399,134],[396,92],[391,84],[390,64],[380,30],[355,-22]]],["transportation","path",0,[[239,112],[234,111],[222,93],[206,74]]],["transportation","service",0,[[-414,-501],[-470,-541]]],["transportation","service",0,[[544,447],[540,435]]],["transportation","service",0,[[233,-515],[175,-552]]],["transportation","path",0,[[-470,301],[-464,284],[-433,221]]],["transportation","path",0,[[-433,221],[-383,130]]],["transportation","path",0,[[-383,130],[-375,117],[-411,104],[-416,113]]],["transportation","path",0,[[-416,113],[-470,216]]],["transportation","path",0,[[-463,204],[-433,221]]],["transportation","path",0,[[-433,221],[-353,264],[-345,266],[-342,274],[-350,338]]],["transportation","path",0,[[-350,338],[-370,336],[-370,357],[-355,360],[-350,338]]],["transportation","path",0,[[-416,113],[-383,130]]],["transportation","path",0,[[-315,140],[-309,138],[-299,140]]],["transportation","path",0,[[-55,-62],[-63,-43],[-62,-31],[-82,-13],[-100,-13],[-110,-7],[-128,12],[-145,17],[-185,44],[-209,28],[-233,24],[-289,172],[-306,285],[-308,336],[-323,335],[-328,336]]],["transportation","path",0,[[-100,302],[-95,302],[-89,298],[-86,292],[-96,286],[-104,275]]],["transportation","path",0,[[164,447],[166,449]]],["transportation","path",0,[[-227,412],[-229,412]]],["transportation","path",0,[[-214,343],[-190,343]]],["transportation","path",0,[[-190,343],[-173,342],[-158,338],[-141,332],[-129,325],[-117,322],[-98,325]]],["transportation","path",0,[[-98,325],[-76,323],[-58,318],[-41,311],[-23,297]]],["transportation","path",0,[[-208,353],[-207,353]]],["transportation","path",0,[[-207,353],[-180,351],[-151,357],[-138,357],[-125,353],[-105,339],[-100,332],[-98,325]]],["transportation","path",0,[[-142,318],[-131,313],[-112,310],[-102,305],[-100,302]]],["transportation","path",0,[[-100,302],[-101,297],[-104,295],[-109,296],[-114,302]]],["transportation","path",0,[[-150,335],[-170,324],[-178,323],[-183,324],[-187,328],[-190,337],[-190,343]]],["transportation","path",0,[[-190,343],[-190,343]]],["transportation","path",0,[[-132,306],[-142,315]]],["transportation","path",0,[[-114,279],[-111,277]]],["transportation","path",0,[[-353,358],[-353,359]]],["transportation","path",0,[[-353,359],[-371,484]]],["transportation","path",0,[[-353,361],[-352,361],[-354,380]]],["transportation","path",0,[[-351,359],[-353,359]]],["transportation","path",0,[[-353,359],[-355,358]]],["transportation","path",0,[[-262,346],[-255,343],[-248,335],[-241,332],[-236,332],[-214,343]]],["transportation","path",0,[[-214,343],[-207,353]]],["transportation","path",0,[[-207,353],[-197,369],[-191,384],[-191,397],[-195,403],[-208,416],[-210,426],[-217,428],[-227,412]]],["transportation","path",0,[[-227,412],[-237,385]]],["transportation","path",0,[[-359,475],[-359,477]]],["transportation","path",0,[[406,490],[414,480]]],["transportation","path",0,[[625,21],[646,45],[638,51],[633,58],[631,66],[632,73],[636,80],[642,85],[650,86],[650,96],[647,101],[637,111]]],["transportation","path",0,[[434,-596],[444,-614]]],["transportation","path",0,[[262,-609],[279,-595],[280,-596]]],["transportation","path",0,[[335,-222],[332,-186]]],["transportation","path",0,[[303,-198],[333,-223]]],["transportation","path",0,[[333,-223],[340,-223],[346,-230],[345,-236],[338,-242],[332,-241],[327,-236],[327,-227],[333,-223]]],["transportation","path",0,[[155,-490],[170,-472]]],["transportation","path",0,[[142,-497],[151,-488]]],["transportation","path",0,[[138,-519],[136,-516],[137,-509]]],["transportation","path",0,[[121,-534],[113,-533]]],["transportation","path",0,[[115,-523],[121,-523],[123,-527],[121,-534]]],["transportation","path",0,[[121,-534],[121,-536]]],["transportation","path",0,[[102,-524],[102,-530],[85,-595],[85,-640]]],["transportation","path",0,[[117,-515],[122,-516]]],["transportation","path",0,[[122,-516],[122,-516]]],["transportation","path",0,[[125,-503],[115,-508],[110,-527],[106,-555],[111,-578],[111,-591],[103,-609],[100,-624],[104,-640]]],["transportation","path",0,[[126,-496],[125,-503]]],["transportation","path",0,[[125,-503],[122,-516]]],["transportation","path",0,[[122,-516],[121,-520]]],["transportation","path",0,[[-132,-640],[-102,-628]]],["transportation","path",0,[[184,-632],[208,-616]]],["transportation","path",0,[[314,109],[322,128],[325,144],[324,171],[315,190],[292,184],[270,174],[251,162],[230,143],[212,115]]],["transportation","service",0,[[207,-273],[208,-253],[206,-245]]],["transportation","service",0,[[235,-265],[255,-275],[284,-321],[293,-330],[292,-338],[288,-342],[224,-368],[217,-369],[204,-367],[206,-347],[196,-305],[197,-291],[202,-280],[207,-273]]],["transportation","service",0,[[209,-191],[207,-201],[207,-222],[213,-234]]],["transportation","service",0,[[215,-241],[222,-251],[235,-265]]],["transportation","service",0,[[203,-238],[197,-207],[196,-190]]],["transportation","service",0,[[196,-190],[197,-173],[231,-27],[223,9]]],["transportation","service",0,[[201,-457],[194,-452],[192,-446],[193,-431],[197,-415]]],["transportation","path",0,[[-53,424],[-58,432]]],["transportation","path",0,[[-356,380],[-354,380]]],["transportation","path",0,[[19,490],[21,484]]],["transportation","path",0,[[471,-618],[465,-619],[452,-611],[444,-614],[449,-629],[450,-640]]],["transportation","path",0,[[280,-596],[295,-615],[308,-607],[311,-608],[313,-633]]],["transportation","path",0,[[313,-633],[313,-640]]],["transportation","path",0,[[260,-611],[262,-609]]],["transportation","path",0,[[208,-616],[220,-611],[233,-610],[249,-609],[260,-611]]],["transportation","path",0,[[260,-611],[267,-619]]],["transportation","path",0,[[170,-472],[176,-476]]],["transportation","path",0,[[151,-488],[155,-490]]],["transportation","path",0,[[137,-509],[142,-497]]],["transportation","path",0,[[108,-543],[121,-538]]],["transportation","path",0,[[107,-549],[122,-563]]],["transportation","path",0,[[115,-523],[110,-527]]],["transportation","path",0,[[110,-527],[113,-533]]],["transportation","path",0,[[102,-524],[110,-527]]],["transportation","path",0,[[126,-499],[129,-501],[128,-516],[131,-524],[135,-523],[138,-519],[142,-522],[148,-530],[159,-559],[161,-578],[156,-598],[155,-623],[163,-634]]],["transportation","path",0,[[163,-634],[167,-639]]],["transportation","path",0,[[167,-639],[168,-640]]],["transportation","path",0,[[103,-607],[106,-608]]],["transportation","path",0,[[111,-591],[117,-592]]],["transportation","path",0,[[167,-640],[167,-639]]],["transportation","path",0,[[167,-639],[178,-637],[184,-632]]],["transportation","path",0,[[134,-640],[140,-631],[144,-629],[153,-638],[163,-634]]],["transportation","path",0,[[326,-640],[320,-634],[313,-633]]],["transportation","path",0,[[475,-630],[467,-640]]],["transportation","path",0,[[51,-610],[45,-610],[46,-595]]],["transportation","path",0,[[89,-610],[89,-624]]],["transportation","path",0,[[-222,15],[-189,28],[-181,29],[-174,28],[-162,18],[-159,11],[-159,4],[-169,-11],[-182,-16],[-182,-28],[-161,-73],[-149,-82],[-127,-94],[-103,-93],[-81,-82],[-55,-62],[-20,-58],[-13,-60]]],["transportation","path",0,[[-236,-2],[-193,-100]]],["transportation","path",0,[[-230,2],[-222,-16],[-226,-25]]],["transportation","path",0,[[180,259],[182,262],[186,257]]],["transportation","path",0,[[566,109],[580,113],[584,112],[610,94],[600,73],[599,64],[604,46],[611,35],[654,-7],[669,-19],[678,-23],[704,-26],[728,-37],[735,-43],[750,-67]]],["transportation","path",0,[[593,203],[592,193],[587,187],[545,161],[545,156],[566,109]]],["transportation","path",0,[[566,109],[571,76],[567,16],[576,-1],[583,-10],[603,-26],[625,-31],[640,-31],[652,-21],[665,-16]]],["transportation","path",0,[[-93,-113],[-67,-105]]],["transportation","path",0,[[-67,-105],[-102,-146],[-136,-163],[-163,-191],[-233,-240]]],["transportation","path",0,[[-233,-240],[-260,-257],[-441,-310],[-470,-321]]],["transportation","path",0,[[-233,-240],[-172,-164],[-136,-133],[-89,-116],[-67,-105]]],["transportation","service",0,[[293,454],[292,490]]],["transportation","service",0,[[329,490],[329,454],[209,453]]],["transportation","service",0,[[538,-329],[545,-353],[547,-373],[555,-407],[556,-424]]],["transportation","service",0,[[750,-556],[726,-539],[726,-435]]],["transportation","service",0,[[726,-435],[726,-385],[750,-385]]],["transportation","service",0,[[750,-435],[726,-435]]],["transportation","service",0,[[726,-435],[726,-435]]],["transportation","path",0,[[70,128],[65,131],[58,131],[51,134],[41,146],[33,177],[30,207],[33,210],[-36,490]]],["transportation","path",0,[[153,238],[143,245]]],["transportation","path",0,[[18,449],[7,490]]],["transportation","path",0,[[-328,336],[-330,362]]],["transportation","path",0,[[-337,487],[-340,490]]],["transportation","path",0,[[-292,-154],[-289,-153],[-287,-159]]],["transportation","path",0,[[18,-557],[25,-555]]],["transportation","path",0,[[25,-555],[51,-548],[56,-549],[59,-552],[62,-529],[67,-524]]],["transportation","path",0,[[25,-555],[25,-555]]],["transportation","path",0,[[25,-555],[36,-581],[38,-607],[34,-613],[36,-640]]],["transportation","service",0,[[434,-596],[420,-598],[406,-593],[400,-584],[366,-496],[363,-483],[355,-459],[352,-457]]],["transportation","service",0,[[204,69],[229,73],[242,74],[251,72],[262,67],[286,51],[308,34],[320,21],[336,-10],[343,-42],[343,-73]]],["transportation","path",0,[[314,109],[369,103],[384,95],[391,84]]],["transportation","path",0,[[-245,19],[-299,140],[-313,181],[-316,197],[-313,208],[-309,213]]],["transportation","path",0,[[212,115],[187,64],[181,43],[103,-102],[82,-134],[60,-163],[16,-216],[-15,-243],[-210,-382],[-252,-391],[-470,-495]]],["transportation","path",0,[[750,-328],[620,-307],[557,-292],[533,-285],[517,-277],[504,-269],[384,-171],[367,-150],[361,-138],[358,-124],[358,-61],[355,-22],[349,5],[336,31],[307,68],[280,87],[239,112]]],["transportation","service",0,[[388,-324],[396,-329],[397,-335],[394,-341],[388,-344],[381,-342],[378,-336],[378,-333],[380,-327],[388,-324]]],["transportation","service",0,[[439,-372],[423,-371],[408,-368],[381,-342]]],["transportation","service",0,[[397,-335],[400,-342],[408,-349],[439,-372]]],["transportation","service",0,[[550,-380],[592,-377]]],["transportation","service",0,[[235,54],[241,44],[260,31],[267,24]]],["transportation","service",0,[[-316,343],[-286,337],[-267,338],[-257,346],[-251,355],[-243,381],[-243,395],[-248,402],[-265,406],[-287,404],[-297,398],[-314,382],[-320,366],[-322,352]]],["transportation","path",0,[[648,410],[639,394]]],["transportation","path",0,[[610,94],[618,105],[633,111],[687,108],[717,100],[750,77]]],["transportation","service",0,[[355,-168],[348,-179]]],["transportation","service",0,[[-252,-391],[-254,-401],[-258,-407],[-414,-501]]],["transportation","path",0,[[53,-640],[50,-595],[59,-552]]],["transportation","path",0,[[18,449],[69,239],[77,190],[82,179],[90,174],[98,177],[107,184],[143,245],[162,267],[203,293],[341,358],[359,370],[381,389],[398,409],[406,424],[413,444],[414,480]]],["transportation","path",0,[[-335,451],[-337,487]]],["transportation","path",0,[[67,-524],[73,-495],[124,-296],[134,-263],[143,-221],[160,-183],[181,-123],[205,-40],[208,-19],[208,10],[207,28],[196,47]]],["transportation","path",0,[[-368,-44],[-376,-19]]],["transportation","path",0,[[-373,-10],[-336,1]]],["transportation","path",0,[[-328,336],[-309,213]]],["transportation","path",0,[[-29,469],[10,478]]],["transportation","path",0,[[364,-163],[348,-188]]],["transportation","path",0,[[-67,-105],[-36,-87],[-22,-71],[33,3],[53,38],[85,105],[161,230],[172,245],[186,257],[197,264],[325,324],[343,329],[355,329],[376,324],[395,316]]],["transportation","path",0,[[750,17],[746,19],[743,27],[744,35],[750,41]]],["transportation","service",0,[[561,-379],[561,-346],[589,-351],[590,-377]]],["transportation","service",0,[[540,435],[534,419]]],["transportation","service",0,[[-34,-621],[-30,-635],[-32,-640]]],["transportation","service",0,[[493,-345],[510,-346],[522,-329],[509,-320]]],["transportation","service",0,[[237,-376],[224,-382],[202,-380]]],["transportation","service",0,[[352,-447],[352,-457],[345,-461]]],["transportation","service",0,[[330,-466],[319,-474],[280,-489],[281,-494],[279,-496],[233,-515],[209,-518],[195,-514],[194,-507],[195,-500],[214,-445],[212,-424],[199,-395],[204,-367]]],["transportation","service",0,[[315,-338],[343,-364],[352,-375],[353,-380]]],["transportation","service",0,[[263,-288],[272,-293],[279,-304],[315,-338],[339,-383],[377,-428],[387,-481],[396,-508],[399,-522],[434,-596]]],["transportation","service",0,[[353,-380],[348,-378],[341,-369],[338,-370],[335,-377]]],["transportation","service",0,[[300,-338],[315,-351],[352,-447]]],["transportation","service",0,[[352,-447],[360,-459],[368,-482],[367,-492],[365,-492]]],["transportation","service",0,[[207,-463],[201,-457],[200,-451],[201,-425],[197,-415],[196,-403],[199,-395]]],["transportation","service",0,[[323,-471],[314,-464],[303,-460],[283,-468],[281,-472],[280,-489]]],["transportation","service",0,[[178,-619],[168,-613],[164,-604],[163,-593],[175,-563],[176,-544],[179,-532],[194,-507]]],["transportation","path",0,[[-327,-169],[-320,-191],[-322,-193],[-310,-190]]],["transportation","path",0,[[239,112],[282,108],[314,109],[293,118],[250,128],[240,128],[212,115]]],["transportation","service",0,[[148,-230],[150,-216],[155,-201]]],["transportation","service",0,[[155,-201],[166,-174],[211,-38],[214,-8],[213,16],[210,31],[201,48]]],["transportation","path",0,[[-345,442],[-343,442],[-345,457],[-356,456]]],["transportation","path",0,[[-357,461],[-356,455]]],["transportation","path",0,[[-348,462],[-357,461]]],["transportation","path",0,[[-357,461],[-365,460]]],["transportation","path",0,[[-359,475],[-357,461]]],["transportation","service",0,[[232,-351],[215,-357],[206,-355]]],["transportation","service",0,[[284,-321],[279,-332],[266,-337]]],["transportation","minor",0,[[-375,-640],[-327,-616]]],["transportation","minor",0,[[-327,-616],[-181,-544]]],["transportation","minor",0,[[-470,-631],[-349,-572]]],["transportation","minor",0,[[-349,-572],[-49,-425]]],["transportation","minor",0,[[-49,-425],[-49,-425]]],["transportation","minor",0,[[-470,-574],[-372,-525]]],["transportation","minor",0,[[-372,-525],[-71,-379]]],["transportation","minor",0,[[-71,-379],[-70,-379]]],["transportation","minor",0,[[-422,4],[-470,-9]]],["transportation","minor",0,[[-460,17],[-469,46],[-439,56]]],["transportation","minor",0,[[-409,-35],[-450,93],[-470,123]]],["transportation","minor",0,[[-249,0],[-232,-41]]],["transportation","minor",0,[[-232,-41],[-215,-86],[-220,-91],[-303,-117]]],["transportation","minor",0,[[-232,-41],[-232,-41]]],["transportation","minor",0,[[-232,-41],[-317,-68]]],["transportation","minor",0,[[-323,-158],[-328,-164],[-327,-169],[-329,-177],[-362,-204],[-470,-254]]],["transportation","minor",0,[[-212,-395],[-240,-416],[-375,-494],[-423,-526],[-470,-563]]],["transportation","minor",0,[[-385,-501],[-372,-525]]],["transportation","minor",0,[[-372,-525],[-349,-572]]],["transportation","minor",0,[[-349,-572],[-327,-616]]],["transportation","minor",0,[[-327,-616],[-316,-640]]],["transportation","minor",0,[[9,-548],[-49,-425]]],["transportation","minor",0,[[-49,-425],[-71,-379]]],["transportation","minor",0,[[-71,-379],[-98,-322]]],["transportation","minor",0,[[76,-541],[9,-548]]],["transportation","minor",0,[[9,-548],[-61,-561],[-131,-578],[-263,-640]]],["transportation","minor",0,[[-110,-640],[-111,-640]]],["transportation","service",0,[[-180,-85],[-171,-81],[-193,-33],[-206,4],[-216,1]]],["transportation","service",0,[[-470,-523],[-455,-510],[-464,-511],[-470,-514]]],["transportation","service",0,[[201,48],[193,61]]],["transportation","service",0,[[206,302],[206,308],[209,315],[209,364],[224,364],[224,319],[206,302]]],["transportation","service",0,[[-357,267],[-365,337],[-359,348]]],["transportation","path",0,[[597,225],[587,230],[589,232],[420,317]]],["transportation","service",0,[[215,-182],[197,-173]]],["transportation","service",0,[[509,-320],[498,-312]]],["transportation","service",0,[[493,-345],[509,-320]]],["transportation","service",0,[[498,-312],[480,-338],[493,-345]]],["transportation","path",0,[[588,220],[591,219],[593,203],[606,203]]],["transportation","path",0,[[599,195],[610,187]]],["transportation","service",0,[[207,-273],[214,-267],[235,-265]]],["transportation","service",0,[[223,9],[230,24],[236,28],[243,32],[250,31],[267,24]]],["transportation","service",0,[[213,-234],[213,-236]]],["transportation","service",0,[[204,-240],[203,-238]]],["transportation","service",0,[[206,-245],[204,-240]]],["transportation","service",0,[[213,-236],[215,-241]]],["transportation","service",0,[[343,-73],[344,-126]]],["transportation","service",0,[[344,-126],[347,-140],[355,-159],[355,-168]]],["transportation","service",0,[[348,-179],[340,-183],[321,-185],[240,-210],[227,-208]]],["transportation","trunk",0,[[334,-85],[334,-118],[336,-139]]],["transportation","motorway",0,[[662,193],[678,205],[750,239]]],["transportation","primary",0,[[193,-221],[188,-219]]],["transportation","primary",0,[[223,9],[227,39],[235,54]]],["transportation","primary",0,[[-19,471],[-28,490]]],["transportation","trunk",0,[[329,-16],[333,-32],[334,-85]]],["transportation","minor",0,[[-341,-16],[-332,-23],[-292,-154],[-321,-163],[-362,-32],[-357,-21]]],["transportation","minor",0,[[-445,222],[-347,272]]],["transportation","minor",0,[[-470,207],[-458,213]]],["transportation","minor",0,[[-315,140],[-378,122],[-414,109],[-450,93],[-470,88]]],["transportation","minor",0,[[92,166],[98,170],[107,177],[140,230],[154,248],[169,263],[206,286]]],["transportation","minor",0,[[83,-542],[76,-541]]],["transportation","minor",0,[[206,286],[267,316],[343,348],[362,359],[376,373],[394,395],[412,422],[419,446],[421,477]]],["transportation","minor",0,[[-212,-395],[-202,-428],[-175,-488]]],["transportation","minor",0,[[-160,-590],[-202,-500]]],["transportation","minor",0,[[18,-609],[24,-608],[14,-557],[9,-548]]],["transportation","secondary",0,[[324,-82],[328,-93],[329,-121],[331,-131],[336,-139]]],["transportation","minor",0,[[-377,484],[-359,348]]],["transportation","minor",0,[[-347,272],[-354,338],[-359,348]]],["transportation","trunk",0,[[426,468],[426,477],[421,488]]],["transportation","primary",0,[[-4,490],[-5,475]]],["transportation","minor",0,[[-233,12],[-292,164],[-295,178],[-314,306]]],["transportation","minor",0,[[92,166],[90,158],[82,147],[76,143],[69,139],[59,139],[55,141],[51,146],[44,171],[42,190],[33,223],[32,258]]],["transportation","minor",0,[[-470,489],[-377,484]]],["transportation","trunk",0,[[188,-219],[182,-218],[166,-208]]],["transportation","primary",0,[[188,-219],[177,-211],[171,-203],[174,-172]]],["transportation","minor",0,[[18,-609],[-102,-636],[-110,-640]]],["transportation","minor",0,[[25,-640],[18,-609]]],["transportation","minor",0,[[-98,-322],[-102,-318],[-107,-319],[-212,-395]]],["transportation","trunk",0,[[166,-208],[149,-197]]],["transportation","minor",0,[[47,261],[63,229],[76,183],[81,173],[92,166]]],["transportation","minor",0,[[-314,306],[-316,343]]],["transportation","minor",0,[[-377,484],[-378,490]]],["transportation","minor",0,[[-315,140],[-341,232],[-347,272]]],["transportation","trunk",0,[[249,62],[299,31],[308,22],[316,11],[329,-16]]],["transportation","minor",0,[[-316,343],[-317,349]]],["transportation","minor",0,[[-317,349],[-322,352]]],["transportation","minor",0,[[-175,-488],[-131,-578]]],["transportation","minor",0,[[-202,-500],[-225,-454],[-240,-416]]],["transportation","primary",0,[[-19,471],[-15,486]]],["transportation","primary",0,[[-15,486],[-5,475]]],["transportation","trunk",0,[[336,-139],[343,-153],[355,-168]]],["transportation","tertiary",0,[[421,477],[426,477]]],["transportation","tertiary",0,[[-233,12],[-243,2]]],["transportation","tertiary",0,[[455,477],[463,470],[544,447],[707,372],[750,350]]],["transportation","tertiary",0,[[455,490],[455,477]]],["transportation","tertiary",0,[[-333,352],[-350,350]]],["transportation","tertiary",0,[[-359,348],[-470,344]]],["transportation","tertiary",0,[[-470,-53],[-357,-21]]],["transportation","tertiary",0,[[-243,2],[-340,-25]]],["transportation","tertiary",0,[[-340,-25],[-470,-63]]],["transportation","tertiary",0,[[426,477],[455,477]]],["transportation","tertiary",0,[[421,477],[421,490]]],["transportation","tertiary",0,[[-350,350],[-359,348]]],["transportation","tertiary",0,[[-322,352],[-333,352]]],["transportation","tertiary",0,[[-341,-16],[-247,12],[-233,12]]],["transportation","tertiary",0,[[-357,-21],[-341,-16]]],["transportation","secondary",0,[[-144,-574],[-139,-582]]],["transportation","secondary",0,[[484,-287],[357,-184],[348,-179]]],["transportation","secondary",0,[[-404,113],[-470,238]]],["transportation","secondary",0,[[543,-317],[503,-300],[484,-287]]],["transportation","secondary",0,[[750,-356],[579,-327],[543,-317]]],["transportation","secondary",0,[[355,-168],[494,-282],[517,-296],[546,-306],[581,-316],[750,-344]]],["transportation","secondary",0,[[-470,271],[-388,118]]],["transportation","secondary",0,[[-127,-640],[-152,-588]]],["transportation","secondary",0,[[-340,-25],[-335,-42]]],["transportation","secondary",0,[[-110,-640],[-110,-640]]],["transportation","secondary",0,[[-341,-16],[-340,-25]]],["transportation","secondary",0,[[-139,-582],[-110,-640]]],["transportation","secondary",0,[[-388,118],[-341,-16]]],["transportation","secondary",0,[[-357,-21],[-404,113]]],["transportation","secondary",0,[[-348,-47],[-357,-21]]],["transportation","secondary",0,[[-152,-588],[-156,-579]]],["transportation","secondary",0,[[348,-179],[338,-177],[324,-178],[277,-191]]],["transportation","primary",0,[[14,336],[0,392]]],["transportation","primary",0,[[-5,475],[55,226]]],["transportation","primary",0,[[204,69],[235,54]]],["transportation","primary",0,[[174,-172],[197,-106],[219,-31],[223,9]]],["transportation","primary",0,[[-15,486],[-16,490]]],["transportation","primary",0,[[277,-191],[227,-208]]],["transportation","primary",0,[[159,-272],[142,-344],[93,-525]]],["transportation","primary",0,[[324,-82],[323,-100],[313,-147],[301,-168],[277,-191]]],["transportation","primary",0,[[76,-541],[75,-509],[134,-279],[148,-230]]],["transportation","primary",0,[[67,-640],[64,-616],[64,-597],[67,-580],[76,-541]]],["transportation","primary",0,[[223,9],[215,38],[204,54],[193,61]]],["transportation","primary",0,[[235,54],[255,45],[276,33],[303,9],[316,-16],[321,-36],[324,-82]]],["transportation","primary",0,[[159,-204],[174,-172]]],["transportation","primary",0,[[83,-542],[74,-597],[75,-640]]],["transportation","primary",0,[[148,-230],[159,-204]]],["transportation","primary",0,[[194,-221],[193,-221]]],["transportation","primary",0,[[193,61],[191,62]]],["transportation","primary",0,[[193,-221],[171,-235],[168,-240],[159,-272]]],["transportation","primary",0,[[93,-525],[83,-542]]],["transportation","primary",0,[[196,73],[204,69]]],["transportation","primary",0,[[32,258],[14,336]]],["transportation","primary",0,[[42,222],[32,258]]],["transportation","primary",0,[[-8,423],[-19,471]]],["transportation","primary",0,[[0,392],[-8,423]]],["transportation","trunk",0,[[76,-541],[93,-472]]],["transportation","motorway",0,[[750,213],[679,184]]],["transportation","motorway",0,[[662,193],[683,199],[750,226]]],["transportation","path",0,[[-74,475],[-45,475]]],["transportation","path",0,[[108,166],[97,148],[99,147]]],["transportation","path",0,[[82,126],[74,116],[72,117],[77,123],[75,124],[70,118],[69,119],[74,125],[72,127],[67,120],[65,122],[70,128]]],["transportation","service",0,[[35,-454],[10,-404]]],["transportation","path",0,[[-304,-215],[-312,-193],[-316,-194],[-317,-192]]],["transportation","path",0,[[-231,-437],[-235,-438],[-239,-425],[-233,-424]]],["transportation","path",0,[[-208,-416],[-203,-415],[-199,-428],[-202,-428]]],["transportation","path",0,[[-287,-159],[-281,-183],[-283,-184]]],["transportation","trunk",0,[[101,-475],[83,-542]]],["transportation","path",0,[[206,74],[99,147]]],["transportation","path",0,[[-45,471],[-45,475],[28,485]]],["transportation","path",0,[[29,478],[27,490]]],["transportation","path",0,[[355,415],[375,441]]],["transportation","path",0,[[395,316],[588,220]]],["transportation","path",0,[[-193,-100],[-182,-118],[-170,-126],[-141,-127],[-93,-113]]],["transportation","path",0,[[196,47],[187,55],[81,127],[82,126]]],["transportation","path",0,[[-285,-180],[-208,-416]]],["transportation","path",0,[[-233,-424],[-311,-187]]],["transportation","path",0,[[153,238],[115,178],[119,176]]],["transportation","path",0,[[99,147],[106,154],[157,237],[180,259]]],["transportation","motorway",0,[[750,123],[666,136],[623,135],[581,128],[511,110]]],["transportation","trunk",0,[[367,349],[386,375],[412,414],[421,437],[426,468]]],["transportation","trunk",0,[[149,-197],[147,-190],[147,-180],[162,-131]]],["transportation","motorway",0,[[-470,-221],[-422,-217]]],["transportation","secondary",0,[[-156,-579],[-221,-437],[-348,-47]]],["transportation","secondary",0,[[-335,-42],[-205,-443],[-144,-574]]],["transportation","primary",0,[[55,226],[67,178],[75,162],[93,142],[152,102]]],["transportation","primary",0,[[191,62],[80,138],[64,155],[54,174]]],["transportation","primary",0,[[152,102],[196,73]]],["transportation","primary",0,[[54,174],[42,222]]],["transportation","trunk",0,[[111,-435],[101,-475]]],["transportation","trunk",0,[[93,-472],[104,-432]]],["transportation","motorway",0,[[679,184],[534,124],[511,110]]],["transportation","motorway",0,[[429,94],[529,137]]],["transportation","motorway",0,[[-354,-218],[-470,-248]]],["transportation","motorway",0,[[529,137],[662,193]]],["transportation","motorway",0,[[-470,-230],[-422,-217]]],["transportation","motorway",0,[[511,110],[438,79]]],["transportation","motorway",0,[[-422,-217],[-355,-201]]],["transportation","trunk",0,[[444,490],[441,447],[436,432]]],["transportation","trunk",0,[[252,169],[228,125],[225,114],[226,97],[231,83],[242,68],[249,62]]],["transportation","trunk",0,[[162,-131],[189,-42],[193,-20]]],["transportation","trunk",0,[[329,290],[367,349]]],["transportation","trunk",0,[[436,432],[427,409],[398,365],[338,284]]],["transportation","trunk",0,[[439,490],[440,461],[436,432]]],["transportation","trunk",0,[[431,454],[432,490]]],["transportation","trunk",0,[[104,-432],[138,-292],[145,-226],[151,-191],[156,-171],[191,-65],[194,-42],[193,-20]]],["transportation","trunk",0,[[329,290],[407,394],[420,417],[425,429],[431,454]]],["transportation","trunk",0,[[252,169],[235,149],[204,106],[193,75],[191,47],[202,-15],[202,-50],[166,-168],[156,-204],[146,-293],[111,-435]]],["transportation","trunk",0,[[193,-20],[182,45],[182,60],[184,73],[188,92],[193,103],[224,150]]],["transportation","trunk",0,[[224,150],[269,207],[329,290]]],["transportation","trunk",0,[[338,284],[252,169]]],["transportation","motorway",0,[[750,138],[650,126],[593,114],[533,95],[469,71],[54,-99],[-55,-141],[-211,-195],[-327,-231],[-470,-269]]],["transportation","motorway",0,[[438,79],[264,7],[72,-75],[-16,-110],[-187,-168],[-354,-218]]],["transportation","motorway",0,[[-470,-215],[-340,-184],[-261,-161],[-181,-136],[-92,-105],[-35,-82],[78,-30],[283,75],[369,111]]],["transportation","motorway",0,[[-355,-201],[-189,-151],[-24,-94],[93,-49],[429,94]]],["transportation","motorway",0,[[369,111],[426,127],[505,143],[559,148],[750,156]]],["water","river",0,[[676,-297],[520,-252],[392,-139],[385,-132],[379,-113],[379,-102],[399,-10],[409,64],[410,138],[396,171],[372,192],[346,205],[320,207],[302,204],[286,198],[255,180],[226,159],[184,100],[162,46],[68,-124],[34,-174],[-17,-225],[-75,-267],[-254,-382],[-470,-482],[-470,-329],[-422,-311],[-234,-256],[-203,-234],[-19,-79],[15,-47],[19,-33],[32,-18],[75,64],[175,228],[201,253],[305,303],[342,311],[399,302],[420,316],[498,276],[494,271],[431,276],[426,270],[433,260],[434,236],[451,224],[480,222],[512,230],[525,240],[524,250],[505,266],[506,272],[585,232],[584,230],[591,227],[586,220],[561,216],[486,195],[480,186],[490,148],[495,79],[494,-13],[496,-28],[503,-44],[515,-66],[537,-86],[625,-127],[684,-138],[750,-136],[750,-304],[676,-297]]],["water","lake",0,[[531,311],[542,325],[565,341],[581,314],[568,293],[531,311]]],["water","lake",0,[[580,296],[588,297],[600,323],[598,326],[592,323],[576,349],[611,373],[619,393],[641,384],[632,363],[623,324],[615,301],[603,277],[579,287],[580,296]]],["water","lake",0,[[482,341],[484,350],[481,362],[501,376],[513,361],[528,370],[544,344],[510,333],[505,326],[482,341]]],["water","lake",0,[[424,343],[423,353],[413,370],[428,391],[441,417],[446,431],[449,457],[491,389],[485,385],[473,383],[462,395],[458,391],[460,335],[454,322],[424,336],[424,343]]],["water","swimming_pool",0,[[454,-444],[506,-437],[510,-464],[458,-471],[454,-444]]],["water","swimming_pool",0,[[399,-252],[405,-244],[424,-259],[417,-267],[399,-252]]],["water","pond",0,[[26,-445],[14,-450],[3,-457],[-5,-442],[-5,-423],[4,-421],[15,-425],[40,-404],[39,-401],[36,-399],[25,-399],[21,-402],[17,-400],[19,-393],[15,-379],[17,-372],[14,-371],[15,-368],[17,-369],[19,-364],[17,-364],[18,-360],[27,-360],[31,-355],[36,-357],[37,-363],[42,-366],[55,-367],[62,-362],[68,-366],[71,-365],[90,-368],[91,-380],[82,-387],[75,-395],[69,-422],[67,-446],[60,-463],[51,-460],[48,-452],[49,-448],[44,-442],[38,-441],[32,-437],[26,-445]]],["water","pond",0,[[376,461],[383,467],[388,466],[394,460],[393,455],[392,452],[385,459],[376,455],[376,461]]],["water","pond",0,[[662,316],[663,322],[667,326],[672,329],[682,326],[685,320],[663,310],[662,316]]],["water","swimming_pool",0,[[507,-421],[511,-419],[515,-420],[517,-423],[512,-425],[506,-424],[507,-421]]],["water","pond",0,[[-174,142],[-180,146],[-180,151],[-180,156],[-173,163],[-164,164],[-154,156],[-153,152],[-157,146],[-174,142]]],["water","pond",0,[[-99,178],[-101,177],[-98,169],[-95,166],[-91,165],[-89,167],[-86,165],[-95,163],[-101,167],[-103,178],[-101,180],[-99,178]]],["water","pond",0,[[-98,196],[-94,201],[-81,189],[-84,185],[-87,189],[-90,187],[-98,196]]],["water","pond",0,[[-77,184],[-68,174],[-69,173],[-68,172],[-70,170],[-69,169],[-74,164],[-78,171],[-77,173],[-78,175],[-76,178],[-79,181],[-77,184]]],["building","",5,[[689,287],[687,299],[698,305],[708,285],[687,274],[687,286],[689,287]]],["building","",5,[[687,-378],[698,-379],[697,-397],[687,-397],[687,-378]]],["landcover","wood",0,[[687,-438],[706,-441],[703,-532],[750,-561],[750,-640],[687,-640],[687,-438]]],["landcover","grass",0,[[687,392],[687,490],[750,490],[750,363],[687,392]]],["landcover","grass",0,[[687,260],[687,375],[706,366],[750,342],[750,289],[687,260]]],["landcover","grass",0,[[687,-138],[687,121],[750,114],[750,-136],[687,-138]]],["landcover","grass",0,[[731,-329],[687,-322],[687,-302],[750,-307],[750,-331],[731,-329]]],["landcover","wood",0,[[713,232],[687,219],[687,260],[750,289],[750,253],[713,232]]],["transportation","service",0,[[750,94],[724,111],[687,117]]],["transportation","path",0,[[750,-327],[687,-318]]],["transportation","path",0,[[687,-352],[750,-363]]],["transportation","path",0,[[687,-328],[750,-338]]],["transportation","path",0,[[750,339],[687,369]]],["transportation","path",0,[[687,392],[750,363]]],["transportation","path",0,[[687,454],[703,490]]],["transportation","path",0,[[750,383],[722,400],[687,414]]],["transportation","path",0,[[687,-25],[704,-26],[728,-37],[735,-43],[750,-67]]],["transportation","path",0,[[687,108],[717,100],[750,77]]],["transportation","service",0,[[726,-435],[726,-539],[750,-555]]],["transportation","path",0,[[687,134],[727,118],[750,103]]],["transportation","path",0,[[687,18],[705,15]]],["transportation","motorway",0,[[687,210],[750,239]]],["transportation","tertiary",0,[[687,382],[750,350]]],["transportation","secondary",0,[[750,-356],[687,-345]]],["transportation","secondary",0,[[687,-335],[750,-344]]],["transportation","motorway",0,[[750,213],[687,187]]],["transportation","motorway",0,[[687,201],[750,226]]],["transportation","motorway",0,[[750,123],[687,132]]],["transportation","motorway",0,[[750,138],[687,131]]],["transportation","motorway",0,[[687,153],[750,155]]],["water","river",0,[[687,-298],[687,-138],[750,-136],[750,-304],[687,-298]]]];
const macarthurGeometry=[["building","",5,[[126,152],[126,140],[105,140],[115,159],[126,152]]],["building","",5,[[115,399],[103,303],[81,306],[78,287],[61,289],[63,307],[42,309],[55,406],[115,399]]],["building","",5,[[98,789],[107,786],[102,764],[93,766],[98,789]]],["building","",5,[[57,183],[98,161],[88,140],[35,140],[57,183]]],["building","",5,[[43,776],[50,819],[69,816],[62,772],[43,776]]],["building","",5,[[20,810],[16,786],[9,787],[13,811],[20,810]]],["building","",5,[[-31,820],[-12,818],[-18,791],[-23,792],[-21,803],[-29,805],[-31,794],[-37,795],[-31,820]]],["building","",5,[[-61,820],[-44,818],[-50,794],[-66,798],[-61,820]]],["building","",5,[[-164,797],[-154,798],[-137,789],[-136,783],[-163,780],[-164,797]]],["building","",5,[[-202,781],[-196,790],[-188,785],[-193,776],[-202,781]]],["building","",5,[[-326,792],[-322,791],[-308,801],[-312,808],[-308,812],[-277,786],[-309,771],[-322,771],[-334,777],[-335,783],[-326,792]]],["building","",5,[[-319,682],[-309,685],[-303,685],[-299,683],[-308,663],[-323,671],[-319,682]]],["building","",5,[[-342,605],[-341,604],[-337,632],[-334,632],[-334,638],[-337,637],[-332,667],[-313,664],[-323,599],[-324,598],[-343,601],[-342,605]]],["building","",5,[[-322,594],[-325,580],[-345,583],[-343,594],[-322,594]]],["building","",5,[[-353,814],[-357,820],[-347,820],[-350,812],[-353,814]]],["building","",5,[[-373,373],[-361,370],[-367,341],[-379,343],[-373,373]]],["building","",5,[[-437,559],[-436,554],[-439,553],[-440,546],[-440,559],[-437,559]]],["building","",11,[[-411,548],[-400,548],[-401,528],[-412,528],[-411,548]]],["building","",15,[[-415,148],[-395,145],[-396,140],[-416,140],[-415,148]]],["building","",19,[[-253,779],[-241,767],[-250,759],[-261,771],[-253,779]]],["building","",19,[[-375,654],[-379,628],[-386,628],[-385,655],[-375,654]]],["building","",19,[[-392,574],[-392,560],[-440,561],[-440,575],[-392,574]]],["building","",19,[[-394,632],[-393,616],[-440,615],[-440,631],[-394,632]]],["building","",19,[[-430,680],[-394,680],[-394,666],[-430,667],[-430,680]]],["building","",19,[[-396,657],[-395,639],[-440,636],[-440,654],[-396,657]]],["building","",19,[[-402,604],[-402,584],[-440,584],[-440,603],[-402,604]]],["building","",19,[[-437,314],[-430,313],[-431,304],[-438,305],[-437,314]]],["building","",19,[[-440,293],[-432,293],[-433,283],[-440,284],[-440,293]]],["building","",19,[[-435,703],[-434,667],[-440,667],[-440,702],[-435,703]]],["building","",30,[[102,217],[101,218],[104,222],[109,220],[112,224],[107,229],[114,237],[126,231],[122,224],[123,223],[122,221],[121,222],[117,215],[126,210],[126,200],[121,191],[115,194],[118,201],[117,202],[121,205],[111,210],[111,209],[108,212],[105,207],[98,211],[102,217]]],["building","",30,[[-437,769],[-437,749],[-440,749],[-440,768],[-437,769]]],["building","",52,[[-396,767],[-382,768],[-381,751],[-396,751],[-396,767]]],["building","",59,[[-374,703],[-367,696],[-372,667],[-375,664],[-387,665],[-388,676],[-385,676],[-384,681],[-382,682],[-382,693],[-386,693],[-386,707],[-374,703]]],["building","",59,[[-400,811],[-381,777],[-396,770],[-404,782],[-407,782],[-412,786],[-414,793],[-412,797],[-415,804],[-400,811]]],["building","",59,[[-407,706],[-389,706],[-388,684],[-406,683],[-407,706]]],["building","",59,[[-434,769],[-440,770],[-440,788],[-416,788],[-416,772],[-401,771],[-401,750],[-434,750],[-434,769]]],["building","",59,[[-433,702],[-412,703],[-411,685],[-432,685],[-433,702]]],["landcover","grass",0,[[-363,310],[-350,374],[-321,557],[-302,656],[-292,676],[-277,695],[-193,643],[-223,615],[-256,562],[-273,521],[-281,478],[-282,418],[-281,179],[-285,140],[-388,140],[-363,310]]],["landcover","grass",0,[[126,396],[126,306],[110,298],[117,354],[124,398],[126,396]]],["landcover","grass",0,[[-169,167],[-168,258],[-171,321],[-179,407],[-179,437],[-169,469],[-153,501],[-115,547],[-76,576],[53,500],[37,484],[24,464],[7,423],[-22,209],[-35,140],[-169,140],[-169,167]]],["landcover","grass",0,[[-76,576],[-38,603],[69,623],[124,619],[126,618],[126,530],[100,524],[71,513],[53,500],[-76,576]]],["landcover","grass",0,[[-388,336],[-366,316],[-369,296],[-395,298],[-388,336]]],["landcover","grass",0,[[-259,715],[-225,743],[-197,756],[-169,763],[-96,772],[-16,772],[44,763],[126,743],[126,711],[120,714],[73,723],[58,717],[-33,719],[-109,698],[-193,643],[-277,695],[-259,715]]],["landcover","grass",0,[[-375,375],[-373,387],[-358,385],[-360,372],[-375,375]]],["transportation","service",0,[[-440,256],[-426,255]]],["transportation","service",0,[[-440,277],[-422,276]]],["transportation","service",0,[[-440,296],[-420,295]]],["transportation","service",0,[[-440,317],[-416,315]]],["transportation","service",0,[[-440,340],[-414,337]]],["transportation","service",0,[[-92,781],[-84,820]]],["transportation","service",0,[[-171,771],[-172,777],[-196,792],[-211,814]]],["transportation","service",0,[[-440,232],[-430,231]]],["transportation","service",0,[[-371,293],[-404,297]]],["transportation","path",0,[[-7,820],[-12,782]]],["transportation","path",0,[[47,820],[41,773]]],["transportation","service",0,[[-159,820],[-130,808],[-110,803]]],["transportation","service",0,[[-6,416],[-12,372],[-36,221],[-45,140]]],["transportation","path",0,[[-401,820],[-373,762]]],["transportation","path",0,[[-373,762],[-377,745],[-377,707]]],["transportation","path",0,[[-360,820],[-334,775]]],["transportation","path",0,[[-334,775],[-325,769],[-315,768],[-306,771],[-288,746],[-303,732],[-315,697],[-326,689],[-331,690]]],["transportation","path",0,[[-331,690],[-366,698]]],["transportation","path",0,[[-366,698],[-377,707]]],["transportation","path",0,[[-377,707],[-440,706]]],["transportation","path",0,[[-204,811],[-211,820]]],["transportation","path",0,[[40,767],[41,773]]],["transportation","path",0,[[22,767],[23,770]]],["transportation","path",0,[[14,766],[10,759]]],["transportation","path",0,[[-43,757],[-33,764]]],["transportation","path",0,[[87,543],[82,544],[72,555],[69,560],[68,574]]],["transportation","path",0,[[-113,507],[-118,464],[-117,456]]],["transportation","path",0,[[-76,773],[-76,778]]],["transportation","path",0,[[-81,772],[-82,763]]],["transportation","path",0,[[-149,767],[-149,770]]],["transportation","path",0,[[-149,770],[-149,770]]],["transportation","path",0,[[-145,764],[-146,768]]],["transportation","path",0,[[-153,750],[-155,753],[-154,763]]],["transportation","path",0,[[-153,763],[-154,763]]],["transportation","path",0,[[-154,763],[-156,762]]],["transportation","path",0,[[-163,765],[-163,767]]],["transportation","path",0,[[-163,767],[-164,779],[-177,776]]],["transportation","path",0,[[-165,761],[-165,765]]],["transportation","path",0,[[-187,711],[-200,726],[-206,726],[-214,723],[-219,724],[-221,729]]],["transportation","path",0,[[-257,713],[-248,711]]],["transportation","path",0,[[-263,709],[-269,712]]],["transportation","path",0,[[-262,714],[-265,717]]],["transportation","path",0,[[-334,775],[-373,762]]],["transportation","path",0,[[-436,706],[-437,744]]],["transportation","path",0,[[-366,698],[-418,384],[-440,385]]],["transportation","path",0,[[-233,618],[-226,649],[-229,663]]],["transportation","path",0,[[-287,487],[-291,486],[-307,472],[-310,471]]],["transportation","path",0,[[-387,359],[-421,355]]],["transportation","path",0,[[-421,355],[-440,356]]],["transportation","path",0,[[-421,355],[-440,231]]],["transportation","path",0,[[-326,287],[-304,264],[-309,217],[-321,140]]],["transportation","path",0,[[-317,305],[-305,294],[-285,287]]],["transportation","path",0,[[-158,236],[-155,237],[-136,284],[-133,288]]],["transportation","path",0,[[-48,293],[-29,292]]],["transportation","path",0,[[-29,292],[-29,291]]],["transportation","path",0,[[13,432],[15,431],[17,439],[16,439],[25,462],[71,436]]],["transportation","path",0,[[71,436],[126,401]]],["transportation","path",0,[[2,427],[10,433]]],["transportation","path",0,[[-18,405],[-34,297],[-28,296],[-29,292]]],["transportation","path",0,[[-29,292],[-36,244],[-42,245],[-58,140]]],["transportation","path",0,[[34,473],[44,467],[58,484],[84,501],[101,508]]],["transportation","path",0,[[101,508],[108,509]]],["transportation","path",0,[[71,436],[84,458]]],["transportation","path",0,[[-24,266],[-25,263]]],["transportation","path",0,[[-25,263],[-27,249]]],["transportation","path",0,[[-27,249],[-31,224]]],["transportation","path",0,[[-16,268],[-21,262],[-25,263]]],["transportation","path",0,[[-25,263],[-29,263]]],["transportation","path",0,[[-22,249],[-27,249]]],["transportation","path",0,[[-27,249],[-31,250]]],["transportation","path",0,[[83,218],[84,220],[79,222]]],["transportation","path",0,[[78,206],[77,204]]],["transportation","path",0,[[77,204],[77,204]]],["transportation","path",0,[[68,209],[77,204]]],["transportation","path",0,[[77,204],[126,176]]],["transportation","path",0,[[60,194],[126,156]]],["transportation","path",0,[[28,140],[55,190],[60,194]]],["transportation","path",0,[[60,194],[68,209]]],["transportation","path",0,[[68,209],[79,222]]],["transportation","path",0,[[79,222],[83,228],[126,265]]],["transportation","path",0,[[-419,163],[-440,167]]],["transportation","path",0,[[-422,140],[-419,163]]],["transportation","path",0,[[-419,163],[-387,359]]],["transportation","path",0,[[-387,359],[-382,373],[-331,690]]],["transportation","path",0,[[-292,140],[-285,287]]],["transportation","path",0,[[-285,287],[-287,338]]],["transportation","path",0,[[-166,140],[-160,205],[-156,309],[-156,392],[-149,436],[-140,459],[-113,507]]],["transportation","path",0,[[-113,507],[-92,534],[-61,559],[-35,576]]],["transportation","path",0,[[114,254],[124,248],[126,243]]],["transportation","path",0,[[126,492],[118,497]]],["transportation","path",0,[[118,497],[101,508]]],["transportation","path",0,[[101,508],[98,520]]],["transportation","path",0,[[115,494],[118,497]]],["transportation","path",0,[[126,513],[126,513]]],["transportation","path",0,[[126,513],[123,527]]],["transportation","path",0,[[126,553],[113,560],[96,559],[85,547],[87,543]]],["transportation","path",0,[[87,543],[96,528]]],["transportation","path",0,[[121,742],[121,739]]],["transportation","path",0,[[126,746],[40,767]]],["transportation","path",0,[[40,767],[23,770]]],["transportation","path",0,[[23,770],[-13,775],[-76,778]]],["transportation","path",0,[[-76,778],[-81,776],[-149,770]]],["transportation","path",0,[[-149,770],[-163,767]]],["transportation","path",0,[[-163,767],[-196,759],[-233,743],[-265,717]]],["transportation","path",0,[[-265,717],[-272,710],[-275,713]]],["transportation","path",0,[[-35,576],[-5,586],[21,591],[69,597],[126,597]]],["transportation","path",0,[[-132,746],[-131,740],[-127,736],[-123,733],[-116,733],[-101,744],[-81,743],[-76,745],[-72,754]]],["transportation","path",0,[[-169,747],[-153,750],[-132,746]]],["transportation","path",0,[[-132,746],[-94,749],[-64,756],[-43,757],[-40,753],[-35,752],[59,749],[95,745]]],["transportation","path",0,[[-386,574],[-350,567]]],["transportation","path",0,[[-365,299],[-360,297]]],["transportation","path",0,[[-367,299],[-371,298]]],["transportation","path",0,[[-421,355],[-418,384],[-382,373]]],["transportation","service",0,[[-373,611],[-440,608]]],["transportation","path",0,[[126,816],[104,820]]],["transportation","path",0,[[35,820],[23,818],[0,820]]],["transportation","service",0,[[-382,550],[-395,552]]],["transportation","service",0,[[-414,429],[-401,427]]],["transportation","path",0,[[-314,565],[-315,581],[-307,620]]],["transportation","path",0,[[-352,359],[-334,467],[-314,565]]],["transportation","path",0,[[-314,565],[-292,630],[-273,664],[-254,704],[-248,711],[-203,740],[-187,746],[-155,753],[-82,763],[-63,764],[-33,764],[-12,763],[10,759],[37,759],[79,751],[95,745]]],["transportation","path",0,[[-367,254],[-366,254]]],["transportation","path",0,[[-366,254],[-362,255],[-326,287],[-314,319],[-311,370],[-329,398],[-341,419]]],["transportation","path",0,[[-363,140],[-365,150],[-378,173],[-366,254]]],["transportation","path",0,[[-366,254],[-356,335]]],["transportation","path",0,[[-377,140],[-363,142]]],["transportation","path",0,[[-9,372],[-21,374]]],["transportation","path",0,[[126,535],[96,528],[77,521],[63,513],[29,488],[5,455],[-17,447],[-26,439],[-31,432],[-35,413]]],["transportation","path",0,[[126,574],[68,574],[1,563],[-26,554],[-65,528],[-83,511],[-98,491],[-112,468],[-127,432],[-131,405],[-134,260],[-147,140]]],["transportation","service",0,[[-440,579],[-391,580],[-378,578]]],["transportation","path",0,[[-377,745],[-440,744]]],["transportation","path",0,[[-132,370],[-113,370],[-99,323],[-99,290],[-96,276],[-90,262],[-80,251],[-71,245]]],["transportation","path",0,[[-71,245],[-36,241]]],["transportation","path",0,[[-117,456],[-59,419],[-35,413]]],["transportation","path",0,[[-35,413],[-8,406]]],["transportation","path",0,[[-21,374],[-36,376]]],["transportation","path",0,[[-3,378],[-4,373],[-9,372]]],["transportation","path",0,[[-35,413],[-36,376]]],["transportation","path",0,[[-36,376],[-44,362],[-51,338],[-48,293],[-56,273],[-71,245]]],["transportation","path",0,[[-71,245],[-76,217],[-68,162],[-69,142]]],["transportation","path",0,[[-69,142],[-69,140]]],["transportation","path",0,[[-26,231],[-29,234]]],["transportation","path",0,[[-69,142],[-44,141]]],["transportation","path",0,[[-169,747],[-172,743],[-176,719],[-187,711],[-204,707],[-210,703],[-229,663],[-247,633],[-255,626],[-268,619],[-274,613],[-287,591],[-293,576],[-309,527],[-312,513],[-311,370]]],["transportation","path",0,[[-167,751],[-168,748]]],["transportation","path",0,[[48,757],[62,736],[70,729],[77,725],[126,716]]],["transportation","path",0,[[-289,360],[-289,453],[-287,487],[-282,509],[-266,558],[-247,594],[-233,618],[-215,639]]],["transportation","path",0,[[48,472],[126,426]]],["transportation","path",0,[[-36,241],[-29,234]]],["transportation","service",0,[[-440,659],[-366,659]]],["transportation","path",0,[[44,467],[38,455]]],["transportation","path",0,[[108,509],[126,513]]],["transportation","service",0,[[2,422],[-2,417],[-6,416],[-12,421],[-12,426],[-9,430],[-4,431],[0,429],[2,422]]],["transportation","service",0,[[-440,434],[-420,432],[-414,429]]],["transportation","path",0,[[-35,576],[-26,554]]],["transportation","path",0,[[21,591],[25,568]]],["transportation","path",0,[[-153,763],[-145,764]]],["transportation","path",0,[[-156,762],[-165,761]]],["transportation","path",0,[[-289,453],[-310,453]]],["transportation","path",0,[[-289,360],[-310,360]]],["transportation","path",0,[[122,598],[121,575]]],["transportation","path",0,[[95,745],[126,737]]],["transportation","service",0,[[-395,552],[-431,550]]],["transportation","path",0,[[-146,768],[-148,769],[-147,769]]],["transportation","path",0,[[-165,765],[-164,765],[-165,766]]],["transportation","path",0,[[-147,769],[-147,767],[-149,767]]],["transportation","path",0,[[-165,766],[-165,764],[-163,765]]],["transportation","path",0,[[-359,259],[-355,249]]],["transportation","path",0,[[-356,254],[-354,253]]],["transportation","path",0,[[25,462],[53,497],[73,510],[107,523],[126,527]]],["transportation","minor",0,[[126,752],[41,773],[-12,782],[-53,783],[-92,781],[-136,777],[-210,764],[-240,746],[-264,726],[-278,710]]],["transportation","minor",0,[[-440,802],[-400,820]]],["transportation","minor",0,[[-301,820],[-302,818],[-290,813],[-282,807],[-266,789]]],["transportation","minor",0,[[-343,820],[-350,803],[-356,798]]],["transportation","minor",0,[[-301,748],[-294,729],[-286,716],[-278,710]]],["transportation","minor",0,[[-326,566],[-353,570]]],["transportation","minor",0,[[-347,448],[-373,452]]],["transportation","minor",0,[[-440,471],[-395,468]]],["transportation","minor",0,[[-356,387],[-386,393]]],["transportation","minor",0,[[-22,174],[-9,252],[11,394],[20,430],[34,462],[51,487],[65,499],[82,508],[126,520]]],["transportation","minor",0,[[-440,159],[-392,150]]],["transportation","trunk",0,[[-333,720],[-346,693],[-349,670]]],["transportation","minor",0,[[-393,140],[-347,448],[-326,566],[-309,646],[-303,663],[-287,698],[-278,710]]],["transportation","minor",0,[[113,517],[115,511],[126,505]]],["transportation","minor",0,[[113,264],[53,207],[22,157],[14,140]]],["transportation","minor",0,[[-22,174],[-25,140]]],["transportation","minor",0,[[-29,140],[-29,156],[-22,174]]],["transportation","secondary",0,[[22,157],[15,152],[10,140]]],["transportation","minor",0,[[35,466],[126,413]]],["transportation","minor",0,[[-301,748],[-306,761]]],["transportation","minor",0,[[126,407],[34,462]]],["transportation","tertiary",0,[[53,207],[126,165]]],["transportation","tertiary",0,[[-393,362],[-421,360],[-440,361]]],["transportation","tertiary",0,[[-440,377],[-391,369]]],["transportation","secondary",0,[[-333,720],[-356,715]]],["transportation","secondary",0,[[-336,743],[-301,764],[-223,820]]],["transportation","secondary",0,[[-356,715],[-361,739]]],["transportation","secondary",0,[[-336,743],[-333,720]]],["transportation","secondary",0,[[-361,739],[-397,820]]],["transportation","secondary",0,[[-203,820],[-293,755],[-333,720]]],["transportation","secondary",0,[[-440,739],[-361,739]]],["transportation","secondary",0,[[-361,739],[-336,743]]],["transportation","secondary",0,[[-393,362],[-428,140]]],["transportation","secondary",0,[[-369,820],[-343,772],[-336,743]]],["transportation","secondary",0,[[-356,715],[-380,711],[-440,710]]],["transportation","secondary",0,[[-440,165],[-410,361],[-410,382],[-401,427],[-362,685],[-356,715]]],["transportation","secondary",0,[[-376,429],[-393,362]]],["transportation","secondary",0,[[-333,720],[-354,568],[-376,429]]],["transportation","secondary",0,[[-382,820],[-354,769],[-336,743]]],["transportation","secondary",0,[[126,273],[113,264]]],["transportation","secondary",0,[[86,275],[108,289],[126,297]]],["transportation","secondary",0,[[-22,140],[-3,182],[28,226],[50,250],[68,266],[86,275]]],["transportation","secondary",0,[[113,264],[99,257],[72,233],[37,194],[17,164],[5,140]]],["transportation","path",0,[[77,214],[81,215]]],["transportation","path",0,[[-25,240],[-24,248]]],["transportation","path",0,[[96,504],[115,494]]],["transportation","path",0,[[-356,335],[-352,359]]],["transportation","trunk",0,[[65,253],[86,275]]],["transportation","path",0,[[-287,680],[-296,686]]],["transportation","path",0,[[15,440],[13,440]]],["transportation","path",0,[[36,488],[69,466]]],["transportation","path",0,[[-15,274],[-12,274]]],["transportation","path",0,[[113,713],[126,711]]],["transportation","path",0,[[-366,289],[-368,289]]],["transportation","path",0,[[22,767],[25,766],[25,769]]],["transportation","path",0,[[14,766],[24,765]]],["transportation","path",0,[[-76,773],[-74,773],[-74,776]]],["transportation","path",0,[[-81,772],[-74,772]]],["transportation","path",0,[[-257,713],[-262,705]]],["transportation","path",0,[[-263,709],[-264,706]]],["transportation","path",0,[[-262,714],[-269,709],[-270,710]]],["transportation","path",0,[[10,433],[13,440]]],["transportation","path",0,[[13,432],[15,440]]],["transportation","path",0,[[69,466],[84,458]]],["transportation","path",0,[[-16,268],[-15,274]]],["transportation","path",0,[[-13,267],[-12,274]]],["transportation","path",0,[[-22,249],[-21,254],[-24,255],[-24,248]]],["transportation","path",0,[[28,241],[21,234],[23,231],[29,238]]],["transportation","path",0,[[78,206],[74,208],[75,211],[79,211],[80,207]]],["transportation","path",0,[[121,742],[126,741]]],["transportation","path",0,[[-365,299],[-366,289]]],["transportation","path",0,[[-367,299],[-368,289]]],["transportation","path",0,[[-26,231],[-34,180],[-35,182],[-25,240]]],["transportation","path",0,[[-315,697],[-296,686]]],["transportation","trunk",0,[[-3,140],[18,179]]],["transportation","trunk",0,[[22,173],[4,140]]],["transportation","path",0,[[77,214],[66,233],[58,237],[-25,240]]],["transportation","path",0,[[-307,620],[-301,644],[-287,680]]],["transportation","path",0,[[36,488],[20,462],[11,443],[5,426],[-3,378]]],["transportation","path",0,[[25,769],[22,769],[22,767],[25,766],[24,765]]],["transportation","path",0,[[-74,776],[-77,776],[-77,773],[-74,772]]],["transportation","path",0,[[-264,706],[-262,705]]],["transportation","path",0,[[-270,710],[-264,715],[-263,713],[-270,707]]],["transportation","path",0,[[80,207],[75,207],[75,211]]],["transportation","path",0,[[-270,707],[-196,667],[47,525],[96,504]]],["transportation","path",0,[[77,214],[75,211]]],["transportation","path",0,[[-287,680],[-264,667],[-260,666],[36,488]]],["transportation","minor",0,[[126,435],[70,468],[30,494],[-214,639],[-296,692],[-333,707],[-365,715],[-387,716],[-440,715]]],["transportation","minor",0,[[-440,733],[-373,736],[-334,733],[-308,726],[-198,666],[-45,575],[46,523],[89,505],[126,484]]],["transportation","secondary",0,[[-440,722],[-343,724],[-320,720],[-302,715],[-284,705],[126,463]]],["transportation","secondary",0,[[126,446],[-301,700],[-323,710],[-343,717],[-368,720],[-440,720]]],["transportation","trunk",0,[[-336,296],[-352,306],[-385,339],[-403,352],[-419,360],[-440,366]]],["transportation","trunk",0,[[-349,670],[-386,428],[-387,407],[-380,388]]],["transportation","trunk",0,[[126,277],[111,268],[86,248],[62,225],[38,197],[22,173]]],["transportation","trunk",0,[[18,179],[55,227],[83,254],[111,276],[126,285]]],["transportation","trunk",0,[[-13,140],[-5,158],[8,183],[27,212],[43,231],[65,253]]],["transportation","trunk",0,[[100,479],[126,457]]],["transportation","trunk",0,[[126,453],[95,464]]],["transportation","trunk",0,[[-188,140],[-362,326],[-385,368],[-392,400],[-393,421],[-371,578]]],["transportation","trunk",0,[[-345,657],[-379,439],[-381,414],[-380,388],[-375,368],[-360,338],[-346,319],[-177,140]]],["transportation","trunk",0,[[-262,677],[-293,698],[-322,725],[-363,791],[-379,820]]],["transportation","trunk",0,[[126,446],[95,464]]],["transportation","trunk",0,[[100,479],[126,464]]],["transportation","trunk",0,[[95,464],[-262,677]]],["transportation","trunk",0,[[-160,633],[100,479]]],["transportation","trunk",0,[[-371,578],[-358,668],[-355,693],[-356,722],[-360,745],[-366,770],[-378,799],[-389,820]]],["transportation","trunk",0,[[-257,690],[-160,633]]],["transportation","trunk",0,[[-389,820],[-362,770],[-346,725],[-342,706],[-345,657]]],["transportation","trunk",0,[[-378,820],[-350,776],[-332,753],[-307,728],[-283,707],[-257,690]]],["water","river",0,[[-277,219],[-274,298],[-278,450],[-274,485],[-267,520],[-252,562],[-229,599],[-196,635],[-109,696],[-33,716],[41,716],[126,704],[126,624],[96,631],[48,628],[-41,610],[-136,541],[-168,505],[-179,485],[-190,450],[-191,419],[-183,380],[-174,284],[-171,187],[-172,140],[-284,140],[-277,219]]],["building","",4,[[269,541],[279,539],[278,536],[268,538],[269,541]]],["building","",4,[[218,160],[221,158],[225,165],[244,154],[238,143],[233,148],[215,156],[218,160]]],["building","",4,[[214,148],[218,145],[215,141],[212,143],[214,148]]],["building","",4,[[201,169],[209,165],[207,160],[199,165],[201,169]]],["building","",5,[[412,792],[417,809],[414,809],[416,817],[418,816],[419,820],[430,820],[430,786],[424,788],[423,785],[430,783],[430,768],[409,773],[412,792]]],["building","",5,[[405,389],[430,380],[430,369],[403,377],[405,389]]],["building","",5,[[407,416],[430,410],[430,397],[404,403],[407,416]]],["building","",5,[[417,460],[425,458],[424,452],[430,450],[430,442],[413,447],[417,460]]],["building","",5,[[418,354],[430,356],[430,332],[424,336],[418,354]]],["building","",5,[[417,493],[430,490],[430,477],[416,480],[417,493]]],["building","",5,[[410,696],[405,698],[407,707],[411,706],[412,710],[415,709],[418,712],[419,718],[418,718],[419,722],[414,723],[416,726],[412,728],[415,738],[430,734],[430,705],[426,691],[410,696]]],["building","",5,[[401,372],[426,363],[424,357],[417,358],[415,350],[399,355],[401,372]]],["building","",5,[[397,498],[411,494],[407,485],[397,490],[397,498]]],["building","",5,[[408,750],[396,692],[367,698],[379,756],[408,750]]],["building","",5,[[372,492],[399,486],[400,476],[370,483],[372,492]]],["building","",5,[[390,473],[399,470],[397,460],[388,461],[390,473]]],["building","",5,[[375,506],[396,500],[393,489],[373,494],[375,506]]],["building","",5,[[367,459],[396,452],[394,442],[366,449],[367,459]]],["building","",5,[[382,474],[388,474],[387,462],[381,465],[382,474]]],["building","",5,[[359,448],[386,442],[387,432],[356,439],[359,448]]],["building","",5,[[372,476],[380,474],[380,465],[371,466],[372,476]]],["building","",5,[[360,427],[376,421],[373,404],[355,408],[360,427]]],["building","",5,[[358,508],[368,509],[370,493],[358,492],[358,508]]],["building","",5,[[346,401],[370,400],[366,381],[348,385],[346,401]]],["building","",5,[[338,432],[357,428],[351,410],[337,412],[338,432]]],["building","",5,[[334,506],[353,505],[356,486],[336,484],[334,506]]],["building","",5,[[339,458],[353,454],[351,443],[337,445],[339,458]]],["building","",5,[[331,402],[344,402],[345,387],[331,391],[331,402]]],["building","",5,[[315,521],[334,517],[335,512],[314,513],[315,521]]],["building","",5,[[307,464],[332,458],[329,449],[306,454],[307,464]]],["building","",5,[[325,507],[331,506],[331,487],[324,487],[325,507]]],["building","",5,[[303,481],[329,480],[330,471],[303,472],[303,481]]],["building","",5,[[303,437],[324,433],[321,420],[325,419],[324,412],[296,416],[298,426],[301,426],[303,437]]],["building","",5,[[314,505],[321,506],[319,484],[312,484],[314,505]]],["building","",5,[[307,522],[313,520],[311,513],[305,514],[307,522]]],["building","",5,[[302,505],[311,504],[307,482],[298,484],[302,505]]],["building","",5,[[285,469],[306,464],[303,456],[282,458],[285,469]]],["building","",5,[[295,526],[305,524],[301,513],[292,514],[295,526]]],["building","",5,[[286,482],[300,481],[298,471],[287,473],[286,482]]],["building","",5,[[290,505],[299,506],[294,484],[286,485],[290,505]]],["building","",5,[[276,530],[289,527],[288,518],[273,521],[276,530]]],["building","",5,[[278,446],[287,444],[283,423],[276,425],[278,446]]],["building","",5,[[272,518],[287,515],[287,511],[270,510],[272,518]]],["building","",5,[[274,728],[248,735],[259,773],[285,766],[274,728]]],["building","",5,[[268,505],[285,506],[285,500],[269,498],[268,505]]],["building","",5,[[262,488],[272,486],[268,473],[260,475],[262,488]]],["building","",5,[[259,452],[272,449],[269,429],[254,437],[259,452]]],["building","",5,[[249,535],[270,531],[266,516],[247,519],[249,535]]],["building","",5,[[258,454],[259,469],[269,471],[269,454],[258,454]]],["building","",5,[[254,515],[267,514],[264,506],[252,510],[254,515]]],["building","",5,[[239,510],[262,505],[260,493],[238,497],[239,510]]],["building","",5,[[240,785],[257,781],[245,733],[228,738],[240,785]]],["building","",5,[[251,461],[214,480],[221,490],[252,474],[251,461]]],["building","",5,[[241,518],[251,515],[249,509],[241,512],[241,518]]],["building","",5,[[245,460],[249,458],[246,445],[236,448],[245,460]]],["building","",5,[[212,478],[240,460],[234,451],[206,466],[212,478]]],["building","",5,[[215,806],[218,820],[230,820],[227,804],[215,806]]],["building","",5,[[149,140],[105,140],[115,159],[149,140]]],["building","",5,[[131,778],[140,776],[134,755],[126,757],[131,778]]],["building","",5,[[57,406],[115,399],[103,303],[81,306],[78,287],[61,289],[63,307],[57,307],[57,406]]],["building","",5,[[57,181],[57,183],[98,161],[88,140],[57,140],[57,181]]],["building","",5,[[57,773],[57,818],[69,816],[62,772],[57,773]]],["building","",5,[[205,176],[220,169],[221,167],[244,154],[236,140],[210,140],[214,148],[200,154],[195,158],[205,176]]],["building","",8,[[290,169],[293,168],[303,188],[319,180],[310,164],[308,165],[304,159],[299,162],[294,154],[284,159],[290,169]]],["building","",8,[[256,211],[273,202],[272,201],[275,198],[278,202],[288,196],[282,185],[276,189],[274,185],[265,189],[263,186],[247,195],[256,211]]],["building","",19,[[303,802],[375,789],[371,773],[301,786],[303,802]]],["building","",19,[[299,757],[304,775],[374,760],[370,740],[299,757]]],["building","",19,[[241,812],[300,819],[293,786],[239,800],[241,812]]],["building","",19,[[192,783],[195,801],[209,798],[206,780],[192,783]]],["building","",19,[[189,820],[204,820],[202,809],[188,810],[189,820]]],["building","",30,[[400,143],[399,142],[390,148],[397,161],[407,157],[405,150],[410,148],[415,152],[426,144],[426,147],[430,152],[430,140],[419,140],[416,142],[416,140],[404,140],[400,143]]],["building","",30,[[296,142],[304,155],[313,151],[313,149],[319,146],[324,155],[322,156],[328,164],[324,166],[328,172],[338,169],[337,168],[340,166],[341,168],[344,166],[343,164],[350,161],[346,155],[337,160],[334,155],[343,150],[340,143],[333,147],[333,145],[329,147],[331,149],[329,149],[325,140],[299,140],[296,142]]],["building","",30,[[323,211],[324,215],[325,215],[321,218],[325,224],[332,222],[340,216],[342,221],[349,217],[345,210],[347,210],[345,207],[344,208],[343,206],[352,201],[353,203],[355,201],[355,200],[361,198],[361,196],[367,193],[364,187],[354,191],[352,187],[361,182],[357,175],[351,179],[350,178],[345,182],[345,181],[341,182],[342,184],[336,187],[339,194],[344,191],[346,196],[334,201],[335,208],[331,210],[326,201],[320,205],[323,211]]],["building","",30,[[215,196],[219,194],[220,198],[221,197],[227,207],[221,207],[222,209],[216,212],[220,218],[228,214],[231,218],[222,223],[226,230],[232,226],[233,228],[238,223],[239,224],[247,218],[243,211],[239,214],[235,208],[237,207],[235,204],[234,205],[229,196],[235,193],[236,194],[245,187],[238,175],[231,178],[230,177],[227,178],[228,184],[223,186],[220,183],[217,184],[218,186],[211,189],[215,196]]],["building","",30,[[102,217],[101,218],[104,222],[109,220],[112,224],[107,229],[114,237],[126,231],[122,224],[123,223],[122,221],[121,222],[117,215],[126,210],[127,211],[135,205],[137,209],[144,206],[140,200],[142,199],[138,196],[142,193],[139,187],[129,191],[131,197],[126,200],[121,191],[115,194],[118,201],[117,202],[121,205],[111,210],[111,209],[108,212],[105,207],[98,211],[102,217]]],["building","",30,[[132,250],[136,248],[136,249],[142,257],[148,254],[143,246],[148,243],[150,247],[153,248],[156,247],[155,245],[164,240],[166,244],[162,247],[166,254],[172,250],[176,250],[175,248],[177,247],[179,248],[187,241],[183,235],[175,240],[172,235],[177,231],[170,222],[164,226],[167,230],[165,231],[164,229],[162,231],[162,233],[154,237],[153,236],[154,235],[153,233],[151,233],[148,227],[141,230],[143,235],[137,238],[137,237],[129,243],[132,250]]],["building","",30,[[191,274],[201,270],[202,268],[200,264],[204,261],[211,274],[209,275],[213,278],[208,281],[212,287],[222,283],[223,281],[220,277],[225,274],[230,283],[236,279],[233,269],[231,270],[230,269],[235,267],[231,260],[216,268],[212,257],[209,256],[214,254],[210,248],[204,251],[203,250],[194,257],[190,257],[191,258],[185,262],[191,274]]],["building","",30,[[254,277],[252,279],[254,281],[260,280],[263,284],[254,289],[258,296],[264,292],[265,294],[268,292],[267,290],[270,289],[271,290],[273,289],[273,287],[281,282],[282,283],[281,284],[282,287],[284,287],[287,293],[294,289],[289,280],[293,278],[298,283],[301,281],[300,280],[309,275],[308,277],[315,285],[322,282],[317,273],[321,270],[326,279],[333,275],[329,269],[331,268],[329,266],[327,266],[327,262],[321,254],[314,257],[317,262],[311,266],[310,264],[307,266],[308,267],[299,272],[298,267],[293,262],[286,265],[289,269],[283,273],[282,271],[279,273],[280,275],[271,280],[267,270],[262,264],[250,271],[254,277]]],["building","",30,[[251,243],[260,238],[262,243],[254,248],[257,254],[263,250],[264,252],[267,250],[266,249],[270,249],[281,241],[282,242],[280,243],[282,246],[284,245],[287,251],[293,248],[291,243],[301,240],[300,238],[307,235],[303,228],[298,230],[299,229],[298,226],[296,227],[292,220],[286,224],[291,233],[286,235],[284,231],[282,230],[271,238],[268,234],[273,231],[269,224],[262,228],[262,227],[256,231],[256,230],[253,231],[254,233],[247,236],[251,243]]],["building","",30,[[337,254],[335,254],[340,259],[339,260],[345,269],[352,265],[346,256],[351,254],[356,262],[362,259],[359,253],[360,252],[359,249],[357,248],[370,243],[368,236],[372,234],[377,243],[384,239],[381,232],[378,229],[391,223],[391,221],[393,226],[400,222],[396,212],[394,213],[391,205],[392,204],[385,196],[373,203],[377,213],[381,212],[384,217],[372,223],[372,222],[368,223],[370,225],[363,228],[361,224],[354,227],[358,234],[357,235],[360,238],[347,243],[342,248],[340,243],[333,247],[337,254]]],["building","",33,[[400,189],[404,187],[406,191],[402,194],[406,201],[416,195],[421,203],[419,204],[421,207],[423,207],[419,210],[423,217],[430,214],[430,196],[426,198],[421,185],[419,184],[414,187],[412,182],[420,177],[417,171],[407,175],[408,176],[402,178],[403,180],[397,183],[400,189]]],["building","",33,[[214,148],[200,154],[195,158],[199,165],[207,160],[209,165],[201,169],[205,176],[220,169],[225,165],[221,158],[212,164],[209,158],[218,154],[214,148]]],["building","",33,[[147,191],[152,188],[152,193],[154,193],[157,198],[163,195],[161,191],[166,189],[170,197],[170,201],[172,200],[176,208],[175,209],[176,212],[178,211],[181,217],[194,210],[190,201],[188,200],[183,202],[181,197],[190,193],[186,186],[180,189],[179,188],[176,192],[169,178],[173,176],[169,170],[160,174],[160,175],[159,176],[161,180],[156,183],[154,178],[153,180],[152,178],[143,184],[147,191]]],["building","",37,[[224,143],[214,148],[218,154],[233,148],[238,143],[236,140],[222,140],[224,143]]],["building","",37,[[212,164],[218,161],[215,155],[209,158],[212,164]]],["building","",37,[[353,808],[383,802],[380,789],[351,795],[353,808]]],["building","",41,[[215,141],[218,146],[224,143],[222,140],[215,141]]],["landcover","grass",0,[[304,376],[324,379],[430,315],[430,301],[304,376]]],["landcover","grass",0,[[216,529],[224,525],[194,474],[130,509],[131,513],[216,529]]],["landcover","grass",0,[[216,350],[212,341],[159,322],[110,298],[124,398],[216,350]]],["landcover","grass",0,[[239,548],[214,549],[185,544],[100,524],[71,513],[57,503],[57,620],[69,623],[124,619],[182,604],[256,589],[305,573],[430,544],[430,504],[239,548]]],["landcover","grass",0,[[142,702],[120,714],[73,723],[57,717],[57,759],[430,668],[430,634],[142,702]]],["landcover","grass",0,[[299,311],[342,299],[430,248],[430,235],[299,311]]],["transportation","path",0,[[421,820],[419,812]]],["transportation","service",0,[[197,461],[215,492],[240,540]]],["transportation","service",0,[[269,416],[276,452]]],["transportation","service",0,[[276,452],[288,507]]],["transportation","service",0,[[288,507],[293,528]]],["transportation","service",0,[[258,485],[218,495]]],["transportation","service",0,[[276,452],[333,438]]],["transportation","service",0,[[333,438],[399,422],[430,413]]],["transportation","service",0,[[333,438],[333,438]]],["transportation","service",0,[[333,438],[338,465]]],["transportation","service",0,[[374,459],[405,452]]],["transportation","service",0,[[374,480],[408,472]]],["transportation","service",0,[[354,514],[347,509],[288,507]]],["transportation","service",0,[[288,507],[266,506]]],["transportation","service",0,[[274,533],[266,506]]],["transportation","service",0,[[266,506],[258,485]]],["transportation","service",0,[[258,485],[248,429]]],["transportation","path",0,[[268,140],[270,145]]],["transportation","path",0,[[270,145],[299,199]]],["transportation","path",0,[[247,140],[255,154]]],["transportation","path",0,[[279,140],[270,145]]],["transportation","path",0,[[270,145],[194,188]]],["transportation","path",0,[[355,157],[382,142]]],["transportation","path",0,[[382,142],[385,140]]],["transportation","path",0,[[359,165],[371,182],[378,185],[386,184],[394,178],[396,167],[382,142]]],["transportation","path",0,[[382,142],[381,142]]],["transportation","path",0,[[296,780],[302,820]]],["transportation","path",0,[[212,801],[215,820]]],["transportation","path",0,[[308,820],[391,805]]],["transportation","path",0,[[394,763],[296,780],[195,804],[104,820]]],["transportation","path",0,[[226,557],[187,550],[96,528],[77,521],[57,508]]],["transportation","path",0,[[430,511],[226,557]]],["transportation","path",0,[[226,557],[181,569],[152,573],[95,575],[57,572]]],["transportation","path",0,[[411,746],[430,740]]],["transportation","service",0,[[400,399],[430,392]]],["transportation","service",0,[[399,422],[400,399]]],["transportation","service",0,[[400,399],[397,373]]],["transportation","service",0,[[270,682],[263,658]]],["transportation","service",0,[[430,365],[397,373]]],["transportation","service",0,[[397,373],[331,381]]],["transportation","path",0,[[430,241],[344,293],[306,320],[293,324],[276,335],[256,338],[245,331]]],["transportation","path",0,[[266,706],[241,713],[235,711]]],["transportation","path",0,[[430,221],[276,311],[239,312],[187,296],[131,270],[83,228],[79,222]]],["transportation","path",0,[[60,194],[57,191]]],["transportation","path",0,[[166,220],[164,223],[160,225],[154,222]]],["transportation","path",0,[[154,222],[153,218],[156,213]]],["transportation","path",0,[[156,213],[160,211],[164,213],[166,220]]],["transportation","path",0,[[166,220],[169,220],[177,215],[187,235],[213,222]]],["transportation","path",0,[[60,194],[156,140]]],["transportation","path",0,[[135,171],[135,172]]],["transportation","path",0,[[135,172],[156,213]]],["transportation","path",0,[[77,204],[135,172]]],["transportation","path",0,[[135,172],[192,140]]],["transportation","path",0,[[114,254],[124,248],[130,233],[154,222]]],["transportation","path",0,[[222,343],[257,374],[287,394],[299,393]]],["transportation","path",0,[[57,444],[71,436]]],["transportation","path",0,[[71,436],[215,344]]],["transportation","path",0,[[57,482],[84,501],[101,508]]],["transportation","path",0,[[209,495],[215,492]]],["transportation","path",0,[[219,499],[213,502]]],["transportation","path",0,[[277,419],[277,418]]],["transportation","path",0,[[277,418],[270,407],[231,428]]],["transportation","path",0,[[231,428],[203,442],[200,448],[177,461],[170,462],[137,482],[139,485],[118,497]]],["transportation","path",0,[[230,428],[231,428]]],["transportation","path",0,[[231,428],[238,442]]],["transportation","path",0,[[329,387],[322,375],[430,310]]],["transportation","path",0,[[318,301],[394,256]]],["transportation","path",0,[[394,256],[430,235]]],["transportation","path",0,[[252,327],[245,331]]],["transportation","path",0,[[318,233],[322,231],[328,236],[328,241],[325,244],[320,246],[315,241],[315,236],[318,233]]],["transportation","path",0,[[318,233],[299,199]]],["transportation","path",0,[[398,264],[394,256]]],["transportation","path",0,[[394,256],[394,256]]],["transportation","path",0,[[430,670],[425,671],[420,675]]],["transportation","path",0,[[420,675],[413,674],[397,679],[394,682],[375,686],[370,685],[343,692],[336,696],[325,699]]],["transportation","path",0,[[325,699],[286,708]]],["transportation","path",0,[[286,708],[277,711]]],["transportation","path",0,[[419,672],[420,675]]],["transportation","path",0,[[411,670],[410,668]]],["transportation","path",0,[[379,765],[366,700]]],["transportation","path",0,[[286,706],[286,708]]],["transportation","path",0,[[286,708],[286,709]]],["transportation","path",0,[[275,704],[276,709]]],["transportation","path",0,[[276,709],[278,716]]],["transportation","path",0,[[276,709],[276,709]]],["transportation","path",0,[[276,709],[225,722],[221,724]]],["transportation","path",0,[[221,724],[216,724],[129,746]]],["transportation","path",0,[[129,746],[125,746],[57,763]]],["transportation","path",0,[[256,707],[254,705]]],["transportation","path",0,[[264,705],[266,706],[285,702]]],["transportation","path",0,[[311,700],[312,702]]],["transportation","path",0,[[325,697],[325,699]]],["transportation","path",0,[[325,699],[325,699]]],["transportation","path",0,[[301,532],[293,534]]],["transportation","path",0,[[299,532],[298,527]]],["transportation","path",0,[[247,536],[230,533]]],["transportation","path",0,[[230,533],[194,471]]],["transportation","path",0,[[236,547],[248,544],[251,544]]],["transportation","path",0,[[251,548],[252,552]]],["transportation","path",0,[[187,550],[182,559],[176,564],[170,565],[162,565],[136,553],[123,554],[113,560],[104,560],[96,559],[90,554],[85,547],[87,543]]],["transportation","path",0,[[132,530],[132,529]]],["transportation","path",0,[[131,533],[130,536]]],["transportation","path",0,[[126,513],[129,509],[194,471]]],["transportation","path",0,[[194,471],[277,418]]],["transportation","path",0,[[277,418],[430,328]]],["transportation","path",0,[[126,513],[229,535],[230,533]]],["transportation","path",0,[[128,711],[133,710],[134,714]]],["transportation","path",0,[[212,720],[210,717]]],["transportation","path",0,[[220,721],[221,724]]],["transportation","path",0,[[218,715],[211,708],[167,712],[163,708],[430,645]]],["transportation","path",0,[[128,743],[129,746]]],["transportation","path",0,[[219,799],[223,820]]],["transportation","path",0,[[400,816],[414,813]]],["transportation","path",0,[[223,241],[248,290]]],["transportation","path",0,[[325,389],[333,438]]],["transportation","path",0,[[398,685],[413,756]]],["transportation","path",0,[[57,756],[95,745]]],["transportation","path",0,[[430,761],[420,764],[404,774],[401,778],[398,795],[401,820]]],["transportation","service",0,[[169,142],[223,241],[359,165],[346,140]]],["transportation","path",0,[[299,393],[308,400]]],["transportation","path",0,[[245,331],[227,342],[215,344]]],["transportation","path",0,[[253,312],[252,327]]],["transportation","path",0,[[401,778],[381,777]]],["transportation","path",0,[[380,774],[380,763]]],["transportation","path",0,[[57,596],[95,598],[152,596],[215,584],[430,534]]],["transportation","path",0,[[57,749],[95,745]]],["transportation","path",0,[[57,743],[70,729],[77,725],[163,708]]],["transportation","path",0,[[414,745],[420,764]]],["transportation","path",0,[[419,537],[415,514]]],["transportation","path",0,[[371,659],[375,677]]],["transportation","path",0,[[256,707],[264,705]]],["transportation","path",0,[[315,561],[310,539]]],["transportation","path",0,[[215,584],[210,562]]],["transportation","minor",0,[[57,492],[82,508],[100,514],[224,542],[240,540],[354,514]]],["transportation","minor",0,[[414,498],[399,422]]],["transportation","path",0,[[230,691],[235,711]]],["transportation","path",0,[[229,535],[236,547]]],["transportation","path",0,[[392,515],[393,519]]],["transportation","path",0,[[95,745],[235,711],[239,708],[430,663]]],["transportation","path",0,[[57,467],[181,393]]],["transportation","path",0,[[366,700],[365,694]]],["transportation","path",0,[[419,812],[414,813]]],["transportation","path",0,[[374,279],[398,264]]],["transportation","path",0,[[57,499],[73,510],[107,523],[212,547],[236,547]]],["transportation","service",0,[[248,539],[232,500]]],["transportation","minor",0,[[430,678],[286,714]]],["transportation","minor",0,[[286,714],[57,769]]],["transportation","minor",0,[[430,750],[394,763],[390,769],[387,784],[392,820]]],["transportation","minor",0,[[286,713],[286,714]]],["transportation","minor",0,[[286,714],[299,780]]],["transportation","minor",0,[[354,514],[430,495]]],["transportation","trunk",0,[[366,313],[430,275]]],["transportation","minor",0,[[430,228],[252,335]]],["transportation","minor",0,[[113,517],[115,511],[269,416]]],["transportation","secondary",0,[[284,379],[291,382]]],["transportation","minor",0,[[113,264],[57,211]]],["transportation","secondary",0,[[192,323],[221,343],[226,350],[228,362],[221,389]]],["transportation","secondary",0,[[286,314],[268,317],[253,317],[235,314],[204,303],[181,300]]],["transportation","minor",0,[[226,350],[213,363],[187,397],[180,402]]],["transportation","minor",0,[[57,453],[199,370],[203,370],[204,372],[194,388]]],["transportation","minor",0,[[206,435],[253,409],[268,403]]],["transportation","minor",0,[[268,403],[280,396],[291,382]]],["transportation","minor",0,[[226,350],[216,353],[57,448]]],["transportation","minor",0,[[291,382],[293,374]]],["transportation","secondary",0,[[291,382],[306,387],[323,386]]],["transportation","minor",0,[[323,386],[331,381]]],["transportation","minor",0,[[331,381],[430,322]]],["transportation","minor",0,[[300,398],[323,386]]],["transportation","minor",0,[[269,416],[300,398]]],["transportation","minor",0,[[268,403],[300,398]]],["transportation","minor",0,[[252,335],[226,350]]],["transportation","tertiary",0,[[57,204],[171,140]]],["transportation","secondary",0,[[293,374],[430,291]]],["transportation","secondary",0,[[273,358],[205,311],[181,300]]],["transportation","secondary",0,[[430,263],[273,358]]],["transportation","secondary",0,[[181,300],[142,282],[113,264]]],["transportation","secondary",0,[[86,275],[108,289],[135,301],[192,323]]],["transportation","secondary",0,[[57,256],[68,266],[86,275]]],["transportation","secondary",0,[[227,405],[284,379]]],["transportation","secondary",0,[[193,423],[227,405]]],["transportation","secondary",0,[[273,358],[265,364]]],["transportation","secondary",0,[[192,323],[213,329],[265,364]]],["transportation","secondary",0,[[113,264],[99,257],[72,233],[57,216]]],["transportation","secondary",0,[[293,374],[273,358]]],["transportation","secondary",0,[[284,379],[293,374]]],["transportation","secondary",0,[[265,364],[284,379]]],["transportation","secondary",0,[[265,364],[185,411]]],["transportation","path",0,[[309,699],[306,700],[293,677],[288,659],[286,641],[287,626],[292,609],[292,584],[287,565],[275,542]]],["transportation","path",0,[[275,542],[274,539]]],["transportation","path",0,[[301,532],[298,533],[298,536],[275,542]]],["transportation","path",0,[[286,706],[299,703]]],["transportation","path",0,[[285,702],[298,698]]],["transportation","path",0,[[298,700],[305,698]]],["transportation","path",0,[[313,695],[305,697]]],["transportation","path",0,[[325,697],[314,699]]],["transportation","path",0,[[251,544],[293,534]]],["transportation","path",0,[[251,548],[275,542]]],["transportation","path",0,[[57,474],[69,466]]],["transportation","path",0,[[142,536],[142,532]]],["transportation","path",0,[[113,713],[128,711]]],["transportation","path",0,[[419,672],[422,671],[423,673]]],["transportation","path",0,[[411,670],[421,667]]],["transportation","path",0,[[132,530],[142,532]]],["transportation","path",0,[[131,533],[142,536]]],["transportation","path",0,[[212,720],[221,718]]],["transportation","path",0,[[220,721],[222,720],[222,722]]],["transportation","path",0,[[128,743],[131,743],[131,745]]],["transportation","path",0,[[121,742],[130,740]]],["transportation","path",0,[[298,698],[299,703]]],["transportation","path",0,[[313,695],[314,699]]],["transportation","path",0,[[392,515],[298,536]]],["transportation","trunk",0,[[430,255],[363,294],[344,303],[301,315]]],["transportation","trunk",0,[[366,313],[134,450]]],["transportation","trunk",0,[[430,266],[291,348]]],["transportation","trunk",0,[[298,363],[430,284]]],["transportation","path",0,[[77,214],[66,233],[57,237]]],["transportation","path",0,[[57,521],[96,504]]],["transportation","path",0,[[423,673],[419,674],[419,672],[422,671],[421,667]]],["transportation","path",0,[[222,722],[220,723],[221,718]]],["transportation","path",0,[[131,745],[128,745],[128,743],[131,743],[130,740]]],["transportation","minor",0,[[180,402],[57,477]]],["transportation","minor",0,[[57,518],[89,505],[206,435]]],["transportation","secondary",0,[[57,504],[193,423]]],["transportation","secondary",0,[[185,411],[57,488]]],["transportation","trunk",0,[[301,315],[275,318],[252,317],[225,314],[195,307],[167,297],[137,283],[111,268],[86,248],[57,218]]],["transportation","trunk",0,[[57,229],[83,254],[111,276],[140,294],[191,315],[241,326],[284,326],[328,320],[377,304],[405,291],[430,276]]],["transportation","trunk",0,[[57,245],[65,253]]],["transportation","trunk",0,[[100,479],[134,450]]],["transportation","trunk",0,[[134,450],[95,464]]],["transportation","trunk",0,[[291,348],[95,464]]],["transportation","trunk",0,[[100,479],[298,363]]],["transportation","trunk",0,[[95,464],[57,487]]],["transportation","trunk",0,[[57,505],[100,479]]],["water","river",0,[[96,631],[57,629],[57,714],[117,706],[430,632],[430,549],[96,631]]]];
const finishGeometry=[["building","",4,[[-352,35],[-337,35],[-337,2],[-351,2],[-352,35]]],["building","",4,[[-403,-183],[-394,-183],[-394,-168],[-403,-169],[-403,-160],[-389,-159],[-388,-192],[-403,-192],[-403,-183]]],["building","",4,[[-488,-261],[-476,-261],[-476,-276],[-488,-276],[-488,-261]]],["building","",4,[[-592,-134],[-577,-134],[-577,-155],[-604,-156],[-592,-134]]],["building","",5,[[-124,-299],[-123,-299],[-123,-312],[-125,-312],[-124,-299]]],["building","",5,[[-125,-244],[-124,-244],[-123,-241],[-123,-256],[-127,-256],[-125,-244]]],["building","",5,[[-141,238],[-124,239],[-123,220],[-140,220],[-141,238]]],["building","",5,[[-150,58],[-144,58],[-142,61],[-123,62],[-123,18],[-137,17],[-138,21],[-142,22],[-142,26],[-147,29],[-148,33],[-150,33],[-150,58]]],["building","",5,[[-125,-237],[-124,-224],[-123,-224],[-123,-238],[-125,-237]]],["building","",5,[[-144,-134],[-128,-134],[-127,-150],[-144,-151],[-144,-134]]],["building","",5,[[-152,-61],[-145,-60],[-145,-66],[-138,-65],[-137,-81],[-151,-82],[-152,-61]]],["building","",5,[[-156,216],[-144,217],[-143,193],[-156,192],[-156,216]]],["building","",5,[[-157,244],[-145,245],[-144,222],[-156,222],[-157,244]]],["building","",5,[[-145,270],[-145,253],[-156,253],[-156,270],[-145,270]]],["building","",5,[[-207,-313],[-148,-312],[-148,-324],[-207,-324],[-207,-313]]],["building","",5,[[-172,-253],[-153,-253],[-150,-256],[-149,-284],[-171,-285],[-172,-253]]],["building","",5,[[-149,-284],[-148,-294],[-151,-297],[-170,-297],[-171,-285],[-149,-284]]],["building","",5,[[-164,-38],[-154,-38],[-154,-57],[-164,-57],[-164,-38]]],["building","",5,[[-172,8],[-189,8],[-189,23],[-210,22],[-211,74],[-172,74],[-172,8]]],["building","",5,[[-190,78],[-200,82],[-204,91],[-204,95],[-200,104],[-191,108],[-182,106],[-178,103],[-175,94],[-175,89],[-181,81],[-190,78]]],["building","",5,[[-337,273],[-332,286],[-324,299],[-313,310],[-300,297],[-291,305],[-279,312],[-264,317],[-251,317],[-238,315],[-226,310],[-212,300],[-205,308],[-197,301],[-189,291],[-183,279],[-180,265],[-176,171],[-177,156],[-182,144],[-198,120],[-207,127],[-229,111],[-247,106],[-268,108],[-280,112],[-294,123],[-307,108],[-317,117],[-328,132],[-338,161],[-341,256],[-337,273]]],["building","",5,[[-176,-257],[-176,-273],[-191,-274],[-192,-257],[-176,-257]]],["building","",5,[[-203,-184],[-190,-184],[-190,-180],[-203,-180],[-203,-168],[-177,-168],[-177,-196],[-203,-196],[-203,-184]]],["building","",5,[[-200,-39],[-182,-38],[-177,-42],[-177,-70],[-200,-70],[-200,-39]]],["building","",5,[[-209,-151],[-180,-151],[-180,-163],[-208,-163],[-209,-151]]],["building","",5,[[-190,-126],[-181,-126],[-181,-138],[-187,-138],[-187,-141],[-190,-141],[-190,-126]]],["building","",5,[[-184,331],[-233,331],[-233,335],[-241,334],[-241,340],[-184,340],[-184,331]]],["building","",5,[[-241,331],[-300,330],[-300,340],[-241,340],[-241,331]]],["building","",5,[[-241,-164],[-257,-164],[-257,-155],[-211,-154],[-210,-176],[-240,-177],[-241,-164]]],["building","",5,[[-264,73],[-213,74],[-211,15],[-264,13],[-264,73]]],["building","",5,[[-256,-316],[-219,-315],[-219,-329],[-256,-329],[-256,-316]]],["building","",5,[[-229,-208],[-220,-208],[-220,-243],[-229,-243],[-229,-208]]],["building","",5,[[-243,-258],[-229,-258],[-229,-273],[-242,-274],[-243,-258]]],["building","",5,[[-313,-231],[-230,-228],[-230,-243],[-313,-245],[-313,-231]]],["building","",5,[[-240,-210],[-230,-210],[-230,-225],[-239,-225],[-240,-210]]],["building","",5,[[-256,-337],[-250,-337],[-251,-335],[-237,-335],[-237,-337],[-231,-337],[-231,-349],[-256,-349],[-256,-337]]],["building","",5,[[-247,-179],[-247,-181],[-231,-180],[-231,-194],[-263,-195],[-263,-179],[-247,-179]]],["building","",5,[[-271,-261],[-244,-260],[-244,-273],[-270,-274],[-271,-261]]],["building","",5,[[-270,-211],[-254,-211],[-254,-225],[-270,-226],[-270,-211]]],["building","",5,[[-263,-316],[-263,-334],[-274,-334],[-274,-316],[-263,-316]]],["building","",5,[[-291,-261],[-272,-261],[-271,-272],[-291,-273],[-291,-261]]],["building","",5,[[-314,-282],[-274,-281],[-273,-297],[-314,-298],[-314,-282]]],["building","",5,[[-275,-167],[-280,-167],[-279,-173],[-294,-173],[-294,-165],[-275,-164],[-275,-167]]],["building","",5,[[-277,-350],[-300,-349],[-299,-333],[-277,-334],[-277,-350]]],["building","",5,[[-284,-211],[-284,-226],[-314,-226],[-314,-212],[-284,-211]]],["building","",5,[[-292,-260],[-292,-273],[-312,-273],[-312,-260],[-292,-260]]],["building","",5,[[-314,-196],[-314,-180],[-306,-180],[-306,-196],[-314,-196]]],["building","",5,[[-354,-334],[-354,-322],[-313,-321],[-313,-332],[-354,-334]]],["building","",5,[[-316,-338],[-315,-349],[-356,-350],[-357,-339],[-316,-338]]],["building","",5,[[-356,-178],[-356,-182],[-338,-181],[-338,-196],[-369,-196],[-370,-178],[-356,-178]]],["building","",5,[[-486,54],[-493,66],[-498,79],[-500,92],[-497,118],[-485,142],[-475,151],[-464,159],[-439,167],[-425,168],[-412,166],[-399,161],[-388,154],[-378,146],[-357,121],[-342,87],[-341,36],[-381,36],[-389,26],[-399,18],[-422,8],[-435,6],[-460,10],[-482,22],[-492,31],[-477,45],[-486,54]]],["building","",5,[[-414,217],[-415,335],[-422,335],[-422,340],[-372,339],[-371,331],[-395,330],[-393,278],[-378,278],[-377,219],[-414,217]]],["building","",5,[[-372,-264],[-372,-283],[-391,-283],[-391,-264],[-372,-264]]],["building","",5,[[-381,-215],[-375,-215],[-375,-228],[-380,-228],[-381,-215]]],["building","",5,[[-392,-338],[-376,-337],[-375,-349],[-424,-351],[-425,-339],[-392,-338]]],["building","",5,[[-379,-322],[-379,-333],[-431,-335],[-431,-324],[-379,-322]]],["building","",5,[[-403,-192],[-387,-192],[-387,-200],[-403,-200],[-403,-192]]],["building","",5,[[-461,-165],[-455,-165],[-456,-158],[-462,-159],[-465,-135],[-457,-133],[-458,-123],[-450,-122],[-452,-111],[-427,-107],[-421,-144],[-422,-170],[-420,-170],[-427,-215],[-452,-212],[-450,-201],[-459,-200],[-457,-189],[-465,-188],[-461,-165]]],["building","",5,[[-499,-354],[-495,-354],[-495,-360],[-499,-360],[-499,-354]]],["building","",5,[[-628,179],[-621,179],[-621,180],[-617,180],[-617,179],[-580,180],[-580,166],[-628,164],[-628,179]]],["building","",5,[[-682,217],[-681,223],[-678,223],[-678,217],[-663,217],[-664,234],[-682,234],[-682,247],[-673,247],[-673,251],[-660,247],[-661,285],[-653,285],[-666,286],[-666,281],[-671,280],[-671,299],[-581,299],[-581,286],[-650,286],[-650,249],[-638,249],[-638,245],[-581,246],[-581,234],[-585,234],[-585,232],[-645,232],[-645,234],[-650,234],[-650,219],[-639,219],[-639,214],[-581,215],[-581,205],[-682,204],[-682,217]]],["building","",5,[[-583,144],[-582,108],[-604,107],[-604,143],[-583,144]]],["building","",5,[[-633,105],[-633,116],[-612,117],[-612,106],[-619,105],[-619,102],[-624,101],[-624,105],[-633,105]]],["building","",5,[[-640,143],[-614,143],[-613,131],[-622,131],[-625,130],[-624,123],[-640,123],[-639,128],[-640,131],[-651,130],[-651,140],[-640,143]]],["building","",5,[[-621,-342],[-617,-354],[-623,-358],[-622,-360],[-630,-360],[-630,-342],[-621,-342]]],["building","",5,[[-678,182],[-677,192],[-664,192],[-665,194],[-659,194],[-659,192],[-653,192],[-653,204],[-649,204],[-649,192],[-632,193],[-631,165],[-658,164],[-658,161],[-664,161],[-664,164],[-680,164],[-680,175],[-678,175],[-678,182]]],["building","",5,[[-644,101],[-644,118],[-638,118],[-637,106],[-633,106],[-633,101],[-644,101]]],["building","",5,[[-674,-272],[-640,-271],[-639,-312],[-652,-312],[-653,-288],[-673,-288],[-674,-272]]],["building","",5,[[-678,61],[-678,73],[-640,74],[-640,62],[-678,61]]],["building","",5,[[-641,89],[-640,77],[-678,76],[-678,88],[-641,89]]],["building","",5,[[-641,-261],[-671,-262],[-671,-240],[-642,-240],[-641,-261]]],["building","",5,[[-679,118],[-645,119],[-645,104],[-679,102],[-679,118]]],["building","",5,[[-675,42],[-662,43],[-661,32],[-663,32],[-663,26],[-661,26],[-660,16],[-673,16],[-675,42]]],["building","",5,[[-680,143],[-663,144],[-662,128],[-679,127],[-680,143]]],["building","",5,[[-651,-80],[-650,-100],[-646,-100],[-644,-94],[-639,-91],[-632,-90],[-627,-91],[-622,-94],[-619,-103],[-599,-103],[-599,-87],[-579,-86],[-577,-88],[-577,-105],[-578,-110],[-592,-134],[-577,-135],[-577,-155],[-604,-156],[-602,-165],[-605,-171],[-609,-174],[-614,-175],[-620,-181],[-630,-186],[-637,-187],[-650,-184],[-656,-180],[-666,-169],[-669,-158],[-670,-80],[-651,-80]]],["building","",6,[[-405,-100],[-386,-100],[-387,-149],[-405,-149],[-405,-100]]],["building","",8,[[-374,-216],[-322,-215],[-321,-229],[-374,-229],[-374,-216]]],["building","",8,[[-387,-216],[-381,-216],[-381,-231],[-387,-231],[-387,-216]]],["building","",8,[[-403,-216],[-389,-216],[-389,-229],[-403,-229],[-403,-216]]],["building","",8,[[-502,-261],[-488,-261],[-488,-276],[-502,-276],[-502,-261]]],["building","",8,[[-594,336],[-611,336],[-611,333],[-623,333],[-623,335],[-646,335],[-646,333],[-659,333],[-659,335],[-666,335],[-666,327],[-664,327],[-664,304],[-679,304],[-679,338],[-683,338],[-683,340],[-594,340],[-594,336]]],["building","",11,[[-606,-103],[-608,-105],[-608,-111],[-621,-111],[-619,-103],[-606,-103]]],["building","",11,[[-649,-148],[-650,-100],[-646,-100],[-646,-148],[-649,-148]]],["building","",11,[[-491,-89],[-473,-89],[-473,-112],[-491,-112],[-491,-89]]],["building","",12,[[-376,-79],[-340,-78],[-339,-86],[-376,-87],[-376,-79]]],["building","",13,[[-190,-126],[-190,-138],[-198,-138],[-198,-141],[-201,-141],[-201,-138],[-209,-138],[-209,-126],[-190,-126]]],["building","",13,[[-346,-109],[-324,-108],[-324,-118],[-368,-119],[-368,-110],[-346,-109]]],["building","",13,[[-368,-107],[-368,-98],[-325,-97],[-324,-107],[-368,-107]]],["building","",13,[[-365,-125],[-325,-124],[-325,-145],[-364,-146],[-365,-125]]],["building","",14,[[-402,-232],[-323,-230],[-322,-245],[-402,-247],[-402,-232]]],["building","",15,[[-340,-78],[-319,-78],[-319,-86],[-339,-86],[-340,-78]]],["building","",15,[[-338,-196],[-338,-177],[-322,-176],[-321,-196],[-338,-196]]],["building","",15,[[-383,-196],[-383,-178],[-370,-178],[-369,-196],[-383,-196]]],["building","",15,[[-388,-157],[-376,-157],[-376,-170],[-388,-171],[-388,-157]]],["building","",15,[[-481,-234],[-411,-232],[-411,-247],[-480,-248],[-481,-234]]],["building","",15,[[-626,-239],[-626,-234],[-604,-233],[-605,-248],[-603,-248],[-603,-256],[-599,-256],[-600,-263],[-626,-263],[-630,-260],[-630,-239],[-626,-239]]],["building","",15,[[-647,-103],[-644,-96],[-639,-91],[-632,-90],[-627,-91],[-619,-99],[-619,-106],[-621,-111],[-608,-111],[-608,-119],[-620,-121],[-621,-114],[-629,-113],[-629,-111],[-632,-111],[-632,-113],[-638,-111],[-638,-113],[-646,-113],[-647,-103]]],["building","",15,[[-624,-136],[-625,-138],[-625,-147],[-631,-148],[-632,-144],[-644,-144],[-646,-148],[-646,-136],[-624,-136]]],["building","",15,[[-683,-112],[-683,-130],[-685,-130],[-685,-112],[-683,-112]]],["building","",19,[[-128,-105],[-123,-105],[-123,-126],[-125,-126],[-125,-121],[-128,-121],[-128,-105]]],["building","",19,[[-131,-60],[-123,-59],[-123,-77],[-131,-77],[-131,-60]]],["building","",19,[[-158,-182],[-123,-183],[-123,-198],[-158,-196],[-158,-182]]],["building","",19,[[-164,-90],[-123,-89],[-123,-103],[-164,-104],[-164,-90]]],["building","",19,[[-162,-156],[-158,-156],[-158,-158],[-135,-157],[-135,-155],[-124,-155],[-124,-165],[-127,-165],[-127,-161],[-129,-161],[-129,-168],[-124,-168],[-124,-175],[-141,-175],[-141,-171],[-151,-171],[-151,-174],[-161,-174],[-162,-156]]],["building","",19,[[-162,-135],[-144,-134],[-144,-151],[-161,-151],[-162,-135]]],["building","",19,[[-200,-278],[-174,-277],[-174,-297],[-183,-297],[-184,-286],[-187,-286],[-189,-287],[-189,-297],[-200,-297],[-200,-278]]],["building","",19,[[-210,-108],[-176,-108],[-176,-121],[-209,-123],[-210,-108]]],["building","",19,[[-208,-100],[-208,-83],[-180,-83],[-179,-99],[-208,-100]]],["building","",19,[[-208,-258],[-193,-258],[-193,-275],[-207,-275],[-208,-258]]],["building","",19,[[-208,-278],[-202,-278],[-201,-296],[-208,-296],[-208,-278]]],["building","",19,[[-230,-180],[-214,-180],[-213,-195],[-230,-195],[-230,-180]]],["building","",19,[[-229,-256],[-221,-256],[-220,-273],[-229,-274],[-229,-256]]],["building","",19,[[-270,-278],[-221,-277],[-221,-299],[-269,-300],[-270,-278]]],["building","",19,[[-254,-211],[-240,-210],[-239,-225],[-254,-225],[-254,-211]]],["building","",19,[[-314,-156],[-257,-155],[-257,-164],[-314,-165],[-314,-156]]],["building","",19,[[-306,-180],[-263,-179],[-263,-195],[-306,-196],[-306,-180]]],["building","",19,[[-284,-211],[-270,-211],[-270,-226],[-284,-226],[-284,-211]]],["building","",19,[[-348,-259],[-323,-259],[-323,-272],[-348,-273],[-348,-259]]],["building","",19,[[-345,-291],[-333,-291],[-333,-294],[-325,-294],[-325,-301],[-345,-301],[-345,-291]]],["building","",19,[[-375,-290],[-352,-291],[-352,-302],[-375,-302],[-375,-290]]],["building","",19,[[-403,-291],[-381,-291],[-380,-302],[-403,-302],[-403,-291]]],["building","",19,[[-638,-113],[-638,-111],[-635,-111],[-635,-113],[-629,-111],[-629,-113],[-621,-114],[-621,-121],[-617,-121],[-617,-136],[-646,-136],[-646,-113],[-638,-113]]],["building","",21,[[-680,-294],[-680,-303],[-685,-305],[-685,-294],[-680,-294]]],["building","",21,[[-684,-308],[-684,-311],[-671,-311],[-671,-308],[-667,-308],[-669,-303],[-672,-303],[-672,-292],[-659,-293],[-660,-298],[-657,-298],[-657,-304],[-663,-303],[-663,-310],[-660,-310],[-660,-306],[-654,-307],[-653,-321],[-685,-321],[-684,-308]]],["building","",21,[[-685,-276],[-685,-271],[-678,-271],[-677,-278],[-675,-278],[-675,-286],[-681,-286],[-681,-283],[-685,-283],[-685,-276]]],["building","",22,[[-345,-276],[-326,-276],[-326,-290],[-346,-290],[-345,-276]]],["building","",22,[[-369,-275],[-366,-275],[-366,-269],[-370,-270],[-369,-263],[-349,-264],[-349,-283],[-356,-281],[-356,-285],[-361,-284],[-360,-282],[-370,-283],[-369,-275]]],["building","",22,[[-432,-264],[-393,-264],[-392,-285],[-413,-286],[-413,-278],[-432,-279],[-432,-264]]],["building","",22,[[-465,-267],[-457,-265],[-457,-263],[-447,-263],[-447,-271],[-444,-271],[-444,-277],[-457,-278],[-460,-280],[-465,-279],[-465,-267]]],["building","",22,[[-499,-254],[-501,-254],[-502,-233],[-482,-233],[-482,-242],[-484,-242],[-484,-247],[-486,-247],[-486,-255],[-499,-254]]],["building","",22,[[-594,-123],[-587,-123],[-585,-121],[-586,-107],[-577,-106],[-594,-138],[-594,-123]]],["building","",24,[[-678,-231],[-678,-221],[-681,-221],[-681,-214],[-639,-213],[-639,-237],[-680,-237],[-681,-231],[-678,-231]]],["building","",24,[[-684,-235],[-685,-237],[-685,-215],[-682,-215],[-682,-235],[-684,-235]]],["building","",26,[[-163,-106],[-128,-105],[-128,-121],[-162,-122],[-163,-106]]],["building","",26,[[-160,330],[-148,330],[-148,321],[-159,320],[-160,330]]],["building","",26,[[-241,-164],[-241,-172],[-256,-172],[-257,-167],[-261,-167],[-261,-172],[-275,-172],[-275,-164],[-241,-164]]],["building","",26,[[-294,-168],[-298,-168],[-298,-173],[-309,-173],[-309,-168],[-314,-169],[-314,-165],[-294,-165],[-294,-168]]],["building","",26,[[-436,-289],[-405,-288],[-405,-302],[-436,-303],[-436,-289]]],["building","",26,[[-470,-291],[-461,-290],[-459,-291],[-456,-288],[-446,-288],[-446,-302],[-469,-304],[-470,-291]]],["building","",28,[[-323,-158],[-322,-167],[-326,-167],[-325,-174],[-346,-175],[-346,-168],[-350,-168],[-350,-175],[-373,-176],[-375,-159],[-323,-158]]],["building","",30,[[-128,-136],[-125,-136],[-125,-126],[-123,-126],[-123,-149],[-127,-149],[-128,-136]]],["building","",30,[[-353,-42],[-341,-42],[-341,-73],[-352,-74],[-353,-42]]],["building","",30,[[-388,-73],[-434,-74],[-434,-44],[-389,-42],[-388,-73]]],["building","",30,[[-611,-143],[-610,-140],[-594,-139],[-604,-157],[-611,-152],[-611,-143]]],["building","",33,[[-622,-156],[-624,-159],[-624,-168],[-619,-173],[-614,-175],[-619,-179],[-619,-177],[-622,-177],[-638,-157],[-632,-157],[-631,-152],[-618,-152],[-622,-156]]],["building","",34,[[-377,-42],[-364,-42],[-364,-52],[-370,-52],[-370,-58],[-364,-58],[-363,-72],[-374,-72],[-374,-63],[-377,-63],[-377,-42]]],["building","",37,[[-158,302],[-145,302],[-145,284],[-158,284],[-158,302]]],["building","",37,[[-353,-42],[-352,-73],[-363,-73],[-364,-62],[-357,-62],[-357,-54],[-364,-54],[-364,-42],[-353,-42]]],["building","",40,[[-341,-42],[-327,-41],[-327,-72],[-341,-73],[-341,-42]]],["building","",40,[[-386,-124],[-380,-124],[-380,-115],[-386,-115],[-386,-105],[-370,-105],[-370,-133],[-386,-133],[-386,-124]]],["building","",41,[[-653,13],[-653,3],[-650,3],[-650,1],[-645,1],[-645,-6],[-675,-7],[-675,13],[-653,13]]],["building","",41,[[-615,-152],[-606,-154],[-602,-163],[-603,-167],[-606,-172],[-612,-175],[-618,-174],[-624,-168],[-624,-159],[-621,-155],[-615,-152]]],["building","",44,[[-130,327],[-137,327],[-140,340],[-129,340],[-130,327]]],["building","",44,[[-146,332],[-159,332],[-159,340],[-146,340],[-146,332]]],["building","",44,[[-320,-41],[-320,-68],[-327,-68],[-327,-41],[-320,-41]]],["building","",44,[[-502,-279],[-477,-279],[-476,-305],[-501,-306],[-502,-279]]],["building","",44,[[-604,-343],[-599,-343],[-598,-338],[-578,-339],[-578,-343],[-574,-343],[-574,-360],[-604,-360],[-604,-343]]],["building","",44,[[-597,-238],[-593,-237],[-595,-236],[-594,-234],[-592,-236],[-592,-232],[-593,-232],[-592,-229],[-576,-229],[-576,-239],[-579,-239],[-581,-241],[-581,-249],[-579,-251],[-576,-251],[-574,-261],[-593,-261],[-592,-255],[-594,-257],[-593,-253],[-597,-252],[-597,-238]]],["building","",44,[[-618,-152],[-631,-152],[-631,-148],[-625,-147],[-625,-138],[-624,-136],[-617,-136],[-615,-140],[-610,-140],[-611,-143],[-611,-152],[-618,-152]]],["building","",44,[[-620,-176],[-619,-177],[-619,-179],[-627,-185],[-638,-157],[-622,-177],[-620,-176]]],["building","",44,[[-627,41],[-627,23],[-618,23],[-618,-7],[-644,-6],[-644,29],[-647,29],[-647,34],[-644,34],[-644,41],[-627,41]]],["building","",44,[[-677,-342],[-677,-347],[-669,-345],[-669,-348],[-666,-347],[-666,-359],[-685,-359],[-685,-342],[-677,-342]]],["building","",44,[[-376,-115],[-370,-115],[-370,-124],[-376,-124],[-376,-115]]],["building","",44,[[-618,-165],[-617,-160],[-615,-159],[-610,-159],[-609,-164],[-612,-169],[-617,-167],[-618,-165]]],["building","",46,[[-387,-73],[-385,-73],[-385,-58],[-388,-58],[-388,-45],[-378,-45],[-377,-86],[-387,-86],[-387,-73]]],["building","",48,[[-599,-103],[-598,-87],[-593,-86],[-592,-88],[-590,-88],[-590,-86],[-577,-87],[-577,-106],[-586,-107],[-587,-103],[-599,-103]]],["building","",48,[[-627,-185],[-637,-187],[-638,-157],[-627,-185]]],["building","",48,[[-619,-145],[-623,-144],[-623,-141],[-620,-138],[-617,-140],[-612,-140],[-612,-143],[-617,-143],[-619,-145]]],["building","",52,[[-445,-45],[-446,-68],[-451,-68],[-450,-71],[-455,-72],[-455,-73],[-459,-74],[-459,-75],[-480,-75],[-485,-74],[-485,-72],[-490,-72],[-489,-70],[-494,-70],[-494,-67],[-499,-67],[-499,-58],[-494,-58],[-494,-51],[-487,-51],[-487,-46],[-445,-45]]],["building","",52,[[-603,2],[-602,40],[-591,49],[-574,51],[-574,2],[-577,-3],[-580,-6],[-597,-7],[-598,2],[-603,2]]],["building","",52,[[-617,-138],[-616,-120],[-596,-119],[-608,-119],[-607,-103],[-586,-104],[-586,-122],[-594,-123],[-594,-139],[-614,-140],[-617,-138]]],["building","",52,[[-591,-199],[-590,-215],[-592,-217],[-598,-217],[-597,-220],[-602,-221],[-604,-225],[-624,-224],[-624,-200],[-591,-199]]],["building","",55,[[-676,-79],[-677,-51],[-589,-48],[-583,-52],[-579,-59],[-580,-72],[-583,-75],[-587,-78],[-676,-79]]],["building","",55,[[-584,-276],[-583,-316],[-622,-317],[-623,-277],[-584,-276]]],["building","",55,[[-670,-80],[-651,-80],[-649,-148],[-645,-148],[-644,-157],[-638,-157],[-637,-187],[-650,-184],[-656,-180],[-662,-176],[-667,-165],[-669,-143],[-667,-153],[-663,-153],[-662,-141],[-660,-141],[-660,-145],[-652,-145],[-652,-137],[-669,-137],[-670,-80]]],["building","",55,[[-605,-123],[-596,-123],[-596,-135],[-605,-135],[-605,-123]]],["building","",59,[[-645,-145],[-632,-144],[-631,-156],[-644,-157],[-645,-145]]],["building","",59,[[-652,-137],[-652,-145],[-660,-145],[-660,-141],[-662,-141],[-663,-153],[-667,-153],[-669,-137],[-652,-137]]],["building","",63,[[-123,100],[-123,86],[-150,85],[-150,100],[-123,100]]],["building","",66,[[-123,150],[-124,158],[-143,158],[-143,136],[-125,137],[-125,142],[-123,142],[-123,122],[-152,121],[-153,172],[-123,172],[-123,150]]],["building","",66,[[-496,-343],[-493,-343],[-493,-323],[-449,-323],[-449,-360],[-495,-360],[-496,-343]]],["landcover","grass",0,[[-208,-212],[-150,-212],[-149,-245],[-208,-246],[-208,-212]]],["landcover","grass",0,[[-488,313],[-486,322],[-482,329],[-476,335],[-460,340],[-445,335],[-434,322],[-432,313],[-432,248],[-438,234],[-449,225],[-457,224],[-471,225],[-478,229],[-487,240],[-489,247],[-488,313]]],["landcover","grass",0,[[-327,98],[-270,98],[-269,27],[-326,26],[-327,98]]],["landcover","grass",0,[[-162,6],[-489,-4],[-503,13],[-504,337],[-502,340],[-173,340],[-162,6]]],["landcover","grass",0,[[-495,198],[-495,185],[-473,185],[-473,198],[-457,198],[-457,192],[-466,186],[-470,178],[-475,176],[-501,174],[-501,198],[-495,198]]],["transportation","service",0,[[-205,-79],[-169,-79]]],["transportation","service",0,[[-168,-104],[-207,-104]]],["transportation","service",0,[[-319,-121],[-361,-122]]],["transportation","service",0,[[-392,-152],[-319,-155],[-251,-153]]],["transportation","service",0,[[-635,-203],[-677,-201]]],["transportation","service",0,[[-302,-360],[-214,-356]]],["transportation","service",0,[[-164,248],[-123,249]]],["transportation","service",0,[[-123,316],[-167,315]]],["transportation","path",0,[[-134,248],[-134,315]]],["transportation","service",0,[[-158,75],[-123,76]]],["transportation","path",0,[[-685,-339],[-571,-337]]],["transportation","path",0,[[-477,156],[-499,127],[-506,114]]],["transportation","path",0,[[-461,174],[-460,166]]],["transportation","path",0,[[-437,186],[-436,175]]],["transportation","path",0,[[-438,204],[-438,190]]],["transportation","path",0,[[-496,210],[-474,207]]],["transportation","path",0,[[-507,159],[-498,151],[-490,150],[-477,156]]],["transportation","path",0,[[-477,156],[-460,166]]],["transportation","path",0,[[-460,166],[-447,173],[-436,175]]],["transportation","path",0,[[-436,175],[-422,175],[-408,172],[-394,166],[-374,150],[-361,131]]],["transportation","path",0,[[-508,225],[-496,225]]],["transportation","path",0,[[-496,225],[-487,233]]],["transportation","path",0,[[-496,225],[-496,210]]],["transportation","path",0,[[-496,210],[-496,201],[-507,201]]],["transportation","path",0,[[-376,340],[-372,285]]],["transportation","path",0,[[-160,340],[-160,319]]],["transportation","path",0,[[-160,319],[-160,312]]],["transportation","path",0,[[-160,312],[-157,245]]],["transportation","path",0,[[-157,245],[-156,191]]],["transportation","path",0,[[-156,191],[-155,179]]],["transportation","path",0,[[-155,179],[-150,3]]],["transportation","path",0,[[-160,319],[-174,318]]],["transportation","path",0,[[-160,312],[-174,311]]],["transportation","path",0,[[-174,311],[-174,311]]],["transportation","path",0,[[-312,340],[-312,335],[-346,334]]],["transportation","path",0,[[-346,334],[-351,334]]],["transportation","path",0,[[-351,334],[-356,334],[-360,329]]],["transportation","path",0,[[-332,313],[-331,305],[-308,311],[-260,319],[-233,318],[-211,312],[-204,308],[-185,288],[-181,277],[-177,253],[-172,253]]],["transportation","path",0,[[-346,329],[-346,334]]],["transportation","path",0,[[-346,334],[-346,340]]],["transportation","path",0,[[-361,340],[-360,329]]],["transportation","path",0,[[-360,329],[-360,324],[-354,319]]],["transportation","path",0,[[-354,319],[-349,321],[-346,324],[-347,331],[-351,334]]],["transportation","path",0,[[-371,340],[-370,326]]],["transportation","path",0,[[-370,326],[-367,287]]],["transportation","path",0,[[-367,287],[-367,271],[-369,259],[-367,158]]],["transportation","path",0,[[-367,158],[-365,146],[-338,104],[-336,-4]]],["transportation","path",0,[[-370,326],[-370,326]]],["transportation","path",0,[[-370,326],[-361,326]]],["transportation","path",0,[[-359,245],[-352,245]]],["transportation","path",0,[[-356,288],[-367,287]]],["transportation","path",0,[[-349,176],[-355,176]]],["transportation","path",0,[[-355,176],[-355,176]]],["transportation","path",0,[[-381,203],[-368,203]]],["transportation","path",0,[[-412,202],[-417,174]]],["transportation","path",0,[[-381,184],[-378,188],[-368,188]]],["transportation","path",0,[[-375,166],[-367,158]]],["transportation","path",0,[[-340,107],[-332,108]]],["transportation","path",0,[[-332,108],[-304,108],[-295,112],[-256,104],[-237,106],[-221,112],[-209,119],[-169,120]]],["transportation","path",0,[[-267,-2],[-268,106]]],["transportation","path",0,[[-175,-88],[-164,-88]]],["transportation","path",0,[[-330,-4],[-332,108]]],["transportation","path",0,[[-332,108],[-354,150],[-355,176]]],["transportation","path",0,[[-355,176],[-359,245]]],["transportation","path",0,[[-359,245],[-356,288]]],["transportation","path",0,[[-356,288],[-354,319]]],["transportation","path",0,[[-504,-47],[-502,-306]]],["transportation","path",0,[[-528,-48],[-525,-116],[-523,-304]]],["transportation","path",0,[[-446,-317],[-446,-304],[-434,-304],[-434,-317]]],["transportation","path",0,[[-550,-305],[-550,-156],[-545,-131],[-545,-93]]],["transportation","path",0,[[-403,-201],[-322,-199]]],["transportation","path",0,[[-322,-199],[-314,-199]]],["transportation","path",0,[[-314,-199],[-176,-199],[-173,-196],[-176,-43]]],["transportation","path",0,[[-403,-206],[-322,-205]]],["transportation","path",0,[[-322,-205],[-314,-205]]],["transportation","path",0,[[-314,-205],[-222,-204],[-217,-207],[-217,-246]]],["transportation","path",0,[[-322,-205],[-322,-199]]],["transportation","path",0,[[-314,-205],[-314,-199]]],["transportation","path",0,[[-309,-312],[-309,-302],[-323,-302],[-323,-312]]],["transportation","path",0,[[-217,-256],[-217,-297]]],["transportation","path",0,[[-217,-297],[-218,-310]]],["transportation","path",0,[[-218,-310],[-218,-352]]],["transportation","path",0,[[-218,-352],[-218,-360]]],["transportation","path",0,[[-208,-248],[-208,-254],[-209,-256]]],["transportation","path",0,[[-209,-256],[-217,-256]]],["transportation","path",0,[[-217,-256],[-220,-255],[-220,-248],[-217,-246]]],["transportation","path",0,[[-217,-246],[-211,-246]]],["transportation","path",0,[[-211,-246],[-208,-248]]],["transportation","path",0,[[-208,-248],[-148,-247],[-149,-211]]],["transportation","path",0,[[-211,-246],[-210,-212],[-208,-210],[-149,-211]]],["transportation","path",0,[[-149,-211],[-134,-212]]],["transportation","path",0,[[-134,-212],[-123,-212]]],["transportation","path",0,[[-208,-297],[-217,-297]]],["transportation","path",0,[[-217,-360],[-209,-360]]],["transportation","path",0,[[-209,-360],[-180,-360]]],["transportation","path",0,[[-209,-360],[-209,-360]]],["transportation","path",0,[[-209,-360],[-209,-351]]],["transportation","path",0,[[-209,-351],[-209,-310]]],["transportation","path",0,[[-209,-310],[-208,-297]]],["transportation","path",0,[[-208,-297],[-209,-256]]],["transportation","path",0,[[-218,-352],[-209,-351]]],["transportation","path",0,[[-123,-337],[-132,-336],[-132,-360]]],["transportation","path",0,[[-145,-351],[-145,-309],[-209,-310]]],["transportation","path",0,[[-209,-310],[-218,-310]]],["transportation","path",0,[[-218,-310],[-309,-312]]],["transportation","path",0,[[-309,-312],[-323,-312]]],["transportation","path",0,[[-323,-312],[-434,-317]]],["transportation","path",0,[[-434,-317],[-446,-317]]],["transportation","path",0,[[-446,-317],[-501,-318]]],["transportation","path",0,[[-146,-297],[-148,-253]]],["transportation","path",0,[[-133,-199],[-134,-212]]],["transportation","path",0,[[-134,-212],[-138,-217],[-134,-321],[-123,-321]]],["transportation","path",0,[[-145,-35],[-163,-35],[-166,-39],[-164,-88]]],["transportation","path",0,[[-164,-88],[-161,-197],[-123,-199]]],["transportation","path",0,[[-155,179],[-171,179]]],["transportation","path",0,[[-171,179],[-171,179]]],["transportation","path",0,[[-156,191],[-171,191]]],["transportation","path",0,[[-157,245],[-172,245]]],["transportation","path",0,[[-172,245],[-172,245]]],["transportation","path",0,[[-175,340],[-174,311]]],["transportation","path",0,[[-174,311],[-172,245]]],["transportation","path",0,[[-172,245],[-171,179]]],["transportation","path",0,[[-171,179],[-166,2]]],["transportation","service",0,[[-685,153],[-539,156]]],["transportation","service",0,[[-367,340],[-362,314]]],["transportation","service",0,[[-362,314],[-362,295]]],["transportation","service",0,[[-362,295],[-365,259],[-360,147],[-335,108],[-333,-14]]],["transportation","service",0,[[-182,292],[-165,293]]],["transportation","service",0,[[-347,314],[-362,314]]],["transportation","service",0,[[-362,295],[-341,296]]],["transportation","service",0,[[-335,100],[-322,100]]],["transportation","service",0,[[-205,83],[-205,78]]],["transportation","service",0,[[-205,78],[-205,75]]],["transportation","service",0,[[-158,78],[-205,78]]],["transportation","service",0,[[-251,-153],[-211,-153],[-211,-145]]],["transportation","service",0,[[-318,-105],[-306,-104],[-303,-107]]],["transportation","service",0,[[-303,-107],[-254,-107]]],["transportation","service",0,[[-303,-107],[-303,-116]]],["transportation","service",0,[[-303,-116],[-301,-132],[-253,-132]]],["transportation","service",0,[[-303,-116],[-273,-121],[-254,-121]]],["transportation","service",0,[[-144,106],[-160,106]]],["transportation","path",0,[[-685,-323],[-640,-322],[-634,-319],[-626,-323],[-572,-320],[-570,-306],[-572,-55],[-577,-49]]],["transportation","path",0,[[-490,340],[-483,335]]],["transportation","path",0,[[-449,-28],[-448,-43]]],["transportation","path",0,[[-498,-44],[-504,-47]]],["transportation","path",0,[[-644,-26],[-644,-11]]],["transportation","path",0,[[-176,-199],[-176,-212]]],["transportation","path",0,[[-173,-196],[-161,-197]]],["transportation","path",0,[[-132,-336],[-134,-321]]],["transportation","path",0,[[-144,-360],[-145,-351]]],["transportation","path",0,[[-134,-309],[-145,-309],[-146,-297],[-134,-297]]],["transportation","path",0,[[-148,-247],[-148,-253]]],["transportation","minor",0,[[-565,98],[-684,96]]],["transportation","minor",0,[[-211,-145],[-167,-144]]],["transportation","minor",0,[[-680,-21],[-685,111]]],["transportation","minor",0,[[-319,-203],[-407,-204]]],["transportation","minor",0,[[-214,-360],[-214,-205]]],["transportation","minor",0,[[-123,-330],[-141,-329]]],["transportation","minor",0,[[-143,-250],[-140,-360]]],["transportation","service",0,[[-305,-360],[-306,-307]]],["transportation","service",0,[[-406,-94],[-407,-204]]],["transportation","service",0,[[-441,-35],[-440,-95],[-406,-94]]],["transportation","service",0,[[-317,-306],[-319,-253],[-317,-91],[-318,-28]]],["transportation","service",0,[[-634,-360],[-634,-329]]],["transportation","service",0,[[-192,328],[-191,300],[-186,300]]],["transportation","service",0,[[-186,300],[-182,300],[-183,328],[-187,328]]],["transportation","service",0,[[-187,328],[-192,328]]],["transportation","service",0,[[-192,328],[-198,328]]],["transportation","service",0,[[-198,328],[-204,328]]],["transportation","service",0,[[-204,328],[-210,328]]],["transportation","service",0,[[-210,328],[-214,328]]],["transportation","service",0,[[-214,328],[-230,328]]],["transportation","service",0,[[-214,328],[-213,320]]],["transportation","service",0,[[-210,328],[-210,318]]],["transportation","service",0,[[-204,328],[-204,314]]],["transportation","service",0,[[-198,328],[-198,309]]],["transportation","service",0,[[-182,292],[-188,292],[-197,306],[-214,317],[-231,322],[-258,322],[-319,315],[-347,314]]],["transportation","service",0,[[-186,300],[-187,328]]],["transportation","service",0,[[-516,163],[-483,165],[-472,172]]],["transportation","path",0,[[-438,190],[-437,186]]],["transportation","path",0,[[-352,245],[-351,230]]],["transportation","path",0,[[-349,187],[-349,176]]],["transportation","path",0,[[-392,202],[-381,203]]],["transportation","path",0,[[-374,180],[-375,166]]],["transportation","path",0,[[-574,161],[-559,163]]],["transportation","path",0,[[-520,174],[-507,175]]],["transportation","path",0,[[-548,163],[-533,164]]],["transportation","path",0,[[-184,0],[-183,-35]]],["transportation","path",0,[[-180,-39],[-166,-39]]],["transportation","path",0,[[-504,-47],[-577,-49]]],["transportation","path",0,[[-498,-44],[-499,-5],[-578,-7]]],["transportation","path",0,[[-579,-48],[-579,-8]]],["transportation","path",0,[[-502,-304],[-518,-304]]],["transportation","path",0,[[-528,-304],[-543,-305]]],["transportation","path",0,[[-556,-305],[-570,-306]]],["transportation","path",0,[[-556,-338],[-571,-337],[-572,-320]]],["transportation","path",0,[[-544,-338],[-529,-338]]],["transportation","path",0,[[-518,-338],[-502,-338]]],["transportation","path",0,[[-145,-35],[-145,0]]],["transportation","path",0,[[-150,3],[-166,2]]],["transportation","minor",0,[[-168,-26],[-160,-11],[-156,2],[-162,183]]],["transportation","minor",0,[[-162,183],[-167,340]]],["transportation","minor",0,[[-166,-204],[-214,-205]]],["transportation","minor",0,[[-145,-205],[-143,-250]]],["transportation","minor",0,[[-123,184],[-162,183]]],["transportation","minor",0,[[-162,183],[-162,183]]],["transportation","path",0,[[-635,-203],[-634,-192],[-585,-178],[-564,-178]]],["transportation","service",0,[[-123,112],[-160,111]]],["transportation","path",0,[[-165,-60],[-136,-59]]],["transportation","path",0,[[-162,-153],[-135,-152]]],["transportation","path",0,[[-123,-273],[-135,-273]]],["transportation","path",0,[[-523,-360],[-524,-338]]],["transportation","path",0,[[-166,2],[-184,0],[-490,-7]]],["transportation","path",0,[[-176,-43],[-183,-35],[-498,-44]]],["transportation","path",0,[[-518,-304],[-528,-304]]],["transportation","path",0,[[-543,-305],[-556,-305]]],["transportation","path",0,[[-544,-338],[-556,-338]]],["transportation","path",0,[[-529,-338],[-518,-338]]],["transportation","path",0,[[-150,3],[-145,0],[-123,1]]],["transportation","path",0,[[-579,-8],[-685,-12]]],["transportation","path",0,[[-577,-49],[-579,-48]]],["transportation","path",0,[[-501,-318],[-502,-360]]],["transportation","path",0,[[-571,-337],[-571,-360]]],["transportation","path",0,[[-123,-35],[-145,-35]]],["transportation","path",0,[[-576,340],[-572,53],[-573,3],[-579,-8]]],["transportation","path",0,[[-505,5],[-510,339]]],["transportation","service",0,[[-679,-102],[-685,-102]]],["transportation","service",0,[[-685,-151],[-678,-151]]],["transportation","path",0,[[-553,340],[-548,310]]],["transportation","path",0,[[-498,-30],[-395,-27]]],["transportation","path",0,[[-550,-48],[-549,-65],[-545,-78],[-545,-93]]],["transportation","path",0,[[-679,-27],[-579,-25]]],["transportation","path",0,[[-550,-338],[-550,-360]]],["transportation","path",0,[[-510,339],[-510,340]]],["transportation","path",0,[[-490,-7],[-499,-5],[-505,5]]],["transportation","service",0,[[-677,-201],[-685,-201]]],["transportation","service",0,[[-140,-357],[-214,-356]]],["transportation","service",0,[[-407,-204],[-406,-256]]],["transportation","service",0,[[-169,-85],[-123,-84]]],["transportation","service",0,[[-406,-94],[-317,-91]]],["transportation","path",0,[[-533,164],[-525,165],[-525,172],[-520,174]]],["transportation","path",0,[[-559,163],[-548,163]]],["transportation","service",0,[[-332,-28],[-343,-24],[-393,-23],[-498,-27],[-515,-35]]],["transportation","service",0,[[-685,-29],[-579,-27],[-564,-19]]],["transportation","path",0,[[-579,-48],[-587,-46],[-685,-48]]],["transportation","service",0,[[-142,315],[-142,340]]],["transportation","service",0,[[-165,265],[-173,266],[-176,269],[-176,288]]],["transportation","service",0,[[-178,325],[-177,301],[-170,298],[-166,299]]],["transportation","service",0,[[-181,299],[-174,293]]],["transportation","service",0,[[-167,328],[-182,328]]],["transportation","service",0,[[-182,300],[-181,299]]],["transportation","service",0,[[-182,328],[-183,328]]],["transportation","service",0,[[-167,330],[-180,330]]],["transportation","service",0,[[-160,127],[-190,127]]],["transportation","path",0,[[-368,203],[-357,204]]],["transportation","minor",0,[[-565,60],[-683,53]]],["transportation","minor",0,[[-512,-312],[-142,-302]]],["transportation","minor",0,[[-440,-256],[-439,-360]]],["transportation","minor",0,[[-143,-250],[-513,-259]]],["transportation","minor",0,[[-680,-39],[-677,-201]]],["transportation","minor",0,[[-635,-203],[-634,-329]]],["transportation","minor",0,[[-563,-264],[-685,-267]]],["transportation","minor",0,[[-319,-203],[-221,-202],[-214,-205]]],["transportation","minor",0,[[-540,212],[-517,212]]],["transportation","tertiary",0,[[-512,-312],[-562,-327],[-685,-331]]],["transportation","tertiary",0,[[-166,-204],[-170,-39],[-168,-26]]],["transportation","tertiary",0,[[-123,-206],[-166,-204]]],["transportation","secondary",0,[[-517,340],[-517,212]]],["transportation","secondary",0,[[-538,-19],[-515,-18]]],["transportation","secondary",0,[[-538,-35],[-564,-35]]],["transportation","secondary",0,[[-536,-360],[-541,340]]],["transportation","secondary",0,[[-512,-312],[-512,-360]]],["transportation","secondary",0,[[-564,-35],[-564,-19]]],["transportation","secondary",0,[[-562,-327],[-564,-67]]],["transportation","secondary",0,[[-515,-35],[-512,-312]]],["transportation","secondary",0,[[-562,-360],[-562,-327]]],["transportation","secondary",0,[[-564,-19],[-568,340]]],["transportation","secondary",0,[[-515,-18],[-515,-35]]],["transportation","secondary",0,[[-564,-67],[-564,-35]]],["transportation","secondary",0,[[-515,16],[-515,-18]]],["transportation","secondary",0,[[-564,-19],[-538,-19]]],["transportation","secondary",0,[[-564,-35],[-579,-36]]],["transportation","secondary",0,[[-515,-35],[-538,-35]]],["transportation","secondary",0,[[-499,-18],[-184,-12]]],["transportation","secondary",0,[[-579,-36],[-685,-38]]],["transportation","secondary",0,[[-332,-28],[-343,-30],[-394,-33],[-498,-36],[-515,-35]]],["transportation","secondary",0,[[-123,-25],[-168,-26]]],["transportation","secondary",0,[[-168,-26],[-332,-28]]],["transportation","secondary",0,[[-145,-9],[-123,-9]]],["transportation","secondary",0,[[-685,-21],[-579,-18]]],["transportation","secondary",0,[[-160,-11],[-145,-9]]],["transportation","secondary",0,[[-184,-12],[-160,-11]]],["transportation","secondary",0,[[-515,-18],[-499,-18]]],["transportation","secondary",0,[[-579,-18],[-564,-19]]],["transportation","secondary",0,[[-517,212],[-515,16]]],["transportation","path",0,[[-501,-318],[-502,-306]]],["transportation","path",0,[[-474,207],[-409,201]]],["transportation","path",0,[[-409,201],[-392,202]]],["transportation","path",0,[[-372,285],[-374,258],[-373,211]]],["transportation","path",0,[[-373,211],[-373,211]]],["transportation","path",0,[[-351,230],[-350,213]]],["transportation","path",0,[[-350,213],[-349,193]]],["transportation","path",0,[[-349,193],[-349,187]]],["transportation","path",0,[[-345,213],[-350,213]]],["transportation","path",0,[[-350,213],[-371,211]]],["transportation","path",0,[[-371,211],[-373,211]]],["transportation","path",0,[[-373,211],[-393,210],[-409,201]]],["transportation","path",0,[[-409,201],[-393,195],[-379,192]]],["transportation","path",0,[[-379,192],[-375,193]]],["transportation","path",0,[[-375,193],[-349,193]]],["transportation","path",0,[[-349,193],[-345,193]]],["transportation","path",0,[[-370,193],[-371,211]]],["transportation","path",0,[[-371,211],[-371,212]]],["transportation","path",0,[[-375,193],[-375,193]]],["transportation","path",0,[[-375,193],[-374,180]]],["transportation","path",0,[[-382,185],[-379,189],[-379,192]]],["transportation","path",0,[[-379,192],[-379,193]]],["building","",4,[[264,-183],[266,-179],[274,-179],[272,-185],[264,-183]]],["building","",5,[[290,-356],[291,-347],[295,-347],[295,-341],[325,-343],[325,-359],[290,-356]]],["building","",5,[[296,-326],[296,-323],[293,-323],[293,-316],[296,-316],[297,-310],[325,-312],[325,-328],[296,-326]]],["building","",5,[[305,169],[290,169],[290,190],[325,191],[325,156],[305,155],[305,169]]],["building","",5,[[325,267],[325,255],[321,249],[314,250],[320,266],[325,267]]],["building","",5,[[296,340],[318,340],[315,332],[323,330],[320,320],[313,322],[311,316],[292,321],[296,340]]],["building","",5,[[289,259],[281,261],[283,271],[295,269],[295,271],[304,270],[303,266],[313,265],[311,255],[289,258],[289,259]]],["building","",5,[[277,240],[285,238],[290,238],[290,240],[305,233],[303,223],[285,225],[286,227],[274,229],[277,240]]],["building","",5,[[289,-294],[288,-310],[295,-310],[295,-315],[292,-315],[291,-322],[294,-324],[293,-346],[290,-346],[289,-354],[279,-353],[279,-357],[270,-356],[274,-292],[289,-294]]],["building","",5,[[277,55],[286,55],[288,43],[272,42],[272,51],[277,55]]],["building","",5,[[257,274],[258,277],[261,276],[264,286],[280,282],[277,267],[273,269],[268,255],[264,256],[268,270],[260,272],[257,258],[252,260],[257,274]]],["building","",5,[[253,275],[256,289],[260,288],[257,274],[253,275]]],["building","",5,[[271,54],[271,42],[245,42],[245,53],[271,54]]],["building","",5,[[202,-327],[233,-286],[270,-289],[264,-356],[201,-350],[202,-327]]],["building","",5,[[267,175],[268,158],[246,158],[246,175],[267,175]]],["building","",5,[[264,209],[266,209],[266,200],[243,199],[243,209],[246,209],[246,214],[243,214],[242,222],[266,223],[266,214],[264,214],[264,209]]],["building","",5,[[253,290],[248,277],[228,284],[233,298],[253,290]]],["building","",5,[[249,244],[246,234],[242,236],[245,245],[249,244]]],["building","",5,[[218,-81],[246,-80],[247,-99],[219,-100],[218,-81]]],["building","",5,[[243,54],[243,42],[237,42],[237,54],[243,54]]],["building","",5,[[215,244],[239,245],[239,226],[224,225],[240,225],[240,214],[237,214],[237,209],[241,209],[241,200],[209,201],[209,212],[216,212],[215,244]]],["building","",5,[[236,54],[236,41],[231,41],[231,54],[236,54]]],["building","",5,[[228,183],[229,159],[215,159],[215,183],[228,183]]],["building","",5,[[223,300],[221,294],[209,299],[211,305],[223,300]]],["building","",5,[[194,-133],[195,-151],[191,-151],[190,-133],[194,-133]]],["building","",5,[[195,-137],[213,-136],[213,-151],[195,-151],[195,-137]]],["building","",5,[[130,63],[129,79],[205,79],[205,64],[130,63]]],["building","",5,[[119,142],[204,144],[205,129],[120,127],[119,142]]],["building","",5,[[110,151],[109,165],[203,166],[203,153],[110,151]]],["building","",5,[[132,82],[132,97],[203,99],[203,84],[132,82]]],["building","",5,[[133,111],[133,124],[202,125],[202,113],[133,111]]],["building","",5,[[166,340],[199,340],[200,330],[167,329],[166,340]]],["building","",5,[[146,-250],[152,-251],[152,-244],[160,-245],[159,-258],[181,-259],[181,-253],[190,-254],[188,-288],[170,-287],[171,-272],[176,-273],[176,-270],[179,-270],[179,-268],[151,-266],[151,-262],[148,-261],[149,-255],[146,-255],[146,-250]]],["building","",5,[[175,-159],[185,-160],[185,-165],[182,-171],[176,-171],[175,-159]]],["building","",5,[[97,-187],[100,-187],[100,-191],[111,-191],[111,-187],[114,-187],[114,-191],[125,-191],[125,-186],[128,-186],[128,-191],[133,-191],[139,-190],[139,-185],[142,-185],[142,-190],[154,-190],[153,-186],[156,-186],[156,-190],[162,-190],[162,-202],[91,-204],[90,-192],[97,-191],[97,-187]]],["building","",5,[[106,-316],[105,-330],[106,-319],[111,-320],[111,-317],[132,-318],[133,-304],[141,-304],[140,-324],[141,-314],[146,-315],[147,-311],[161,-312],[161,-321],[155,-321],[154,-335],[145,-335],[146,-327],[120,-326],[119,-341],[109,-340],[110,-332],[90,-332],[92,-315],[106,-316]]],["building","",5,[[122,-206],[158,-209],[157,-218],[121,-216],[122,-206]]],["building","",5,[[116,-250],[114,-239],[121,-240],[121,-233],[128,-234],[127,-247],[146,-248],[146,-256],[147,-256],[146,-271],[137,-271],[137,-256],[119,-255],[119,-250],[116,-250]]],["building","",5,[[129,292],[129,290],[140,290],[140,278],[120,279],[120,292],[129,292]]],["building","",5,[[104,110],[103,124],[128,125],[128,121],[131,121],[132,110],[104,110]]],["building","",5,[[113,311],[113,321],[130,321],[130,311],[113,311]]],["building","",5,[[122,86],[122,65],[97,65],[97,86],[122,86]]],["building","",5,[[100,-236],[114,-237],[113,-253],[100,-253],[100,-236]]],["building","",5,[[86,272],[113,272],[113,261],[87,261],[86,272]]],["building","",5,[[94,321],[102,321],[102,308],[94,307],[94,310],[85,309],[84,318],[94,319],[94,321]]],["building","",5,[[99,143],[100,109],[88,109],[87,143],[99,143]]],["building","",5,[[58,-355],[66,-355],[65,-359],[71,-359],[71,-355],[78,-356],[78,-360],[58,-360],[58,-355]]],["building","",5,[[7,260],[7,271],[74,272],[71,263],[7,260]]],["building","",5,[[50,284],[73,284],[73,273],[28,272],[28,283],[50,284]]],["building","",5,[[58,249],[69,248],[69,240],[58,240],[58,249]]],["building","",5,[[15,-252],[16,-252],[17,-244],[15,-244],[15,-233],[23,-234],[23,-239],[41,-239],[41,-228],[50,-229],[50,-233],[67,-235],[66,-249],[54,-249],[54,-243],[51,-246],[51,-239],[49,-238],[49,-248],[25,-247],[25,-252],[31,-252],[30,-264],[14,-263],[15,-252]]],["building","",5,[[33,-310],[46,-310],[46,-321],[47,-321],[47,-315],[50,-316],[50,-311],[63,-311],[62,-328],[45,-327],[45,-331],[36,-331],[37,-318],[33,-318],[33,-310]]],["building","",5,[[46,-174],[45,-157],[60,-157],[61,-174],[46,-174]]],["building","",5,[[47,247],[57,247],[57,239],[47,239],[47,247]]],["building","",5,[[48,236],[57,236],[57,228],[48,228],[48,236]]],["building","",5,[[56,339],[56,324],[10,323],[10,337],[56,339]]],["building","",5,[[33,206],[44,206],[44,196],[32,196],[33,206]]],["building","",5,[[14,-303],[14,-290],[29,-291],[28,-304],[19,-303],[18,-305],[23,-306],[23,-309],[31,-310],[30,-318],[21,-317],[20,-321],[12,-321],[14,-303]]],["building","",5,[[30,110],[31,95],[-37,91],[-38,106],[30,110]]],["building","",5,[[-50,186],[-50,198],[15,199],[15,188],[-50,186]]],["building","",5,[[1,21],[1,6],[-20,6],[-20,21],[1,21]]],["building","",5,[[-39,-227],[-34,-227],[-34,-222],[-25,-222],[-26,-235],[-10,-235],[-10,-231],[-2,-232],[-3,-261],[-19,-261],[-19,-248],[-13,-248],[-12,-243],[-34,-242],[-33,-236],[-39,-236],[-39,-227]]],["building","",5,[[-55,-311],[-50,-311],[-50,-298],[-42,-299],[-43,-319],[-55,-319],[-55,-311]]],["building","",5,[[-42,-310],[-37,-310],[-37,-304],[-13,-306],[-13,-301],[-20,-301],[-19,-288],[-3,-289],[-5,-319],[-13,-319],[-12,-314],[-29,-312],[-30,-324],[-38,-323],[-38,-320],[-43,-319],[-42,-310]]],["building","",5,[[-50,249],[-3,249],[-3,238],[-50,238],[-50,249]]],["building","",5,[[-23,284],[-12,284],[-12,267],[-23,267],[-23,284]]],["building","",5,[[-13,237],[-12,200],[-39,200],[-39,209],[-33,209],[-34,237],[-13,237]]],["building","",5,[[-32,5],[-57,5],[-57,27],[-32,27],[-32,5]]],["building","",5,[[-37,-346],[-38,-360],[-68,-360],[-67,-345],[-37,-346]]],["building","",5,[[-46,-233],[-51,-232],[-50,-224],[-39,-224],[-39,-245],[-47,-245],[-46,-233]]],["building","",5,[[-44,138],[-61,137],[-63,179],[-46,179],[-44,138]]],["building","",5,[[-45,77],[-44,67],[-60,67],[-61,76],[-45,77]]],["building","",5,[[-45,121],[-58,121],[-58,135],[-46,135],[-45,121]]],["building","",5,[[-46,62],[-45,51],[-59,51],[-60,62],[-46,62]]],["building","",5,[[-46,41],[-46,28],[-60,28],[-60,41],[-46,41]]],["building","",5,[[-51,180],[-64,180],[-65,247],[-51,247],[-51,180]]],["building","",5,[[-71,15],[-71,3],[-98,3],[-99,15],[-71,15]]],["building","",5,[[-72,33],[-72,18],[-96,18],[-97,32],[-72,33]]],["building","",5,[[-86,-235],[-89,-235],[-90,-225],[-72,-224],[-73,-233],[-77,-233],[-78,-246],[-86,-246],[-86,-235]]],["building","",5,[[-124,-299],[-123,-299],[-122,-294],[-124,-294],[-123,-280],[-107,-281],[-108,-294],[-114,-294],[-115,-299],[-90,-301],[-91,-312],[-86,-312],[-85,-295],[-77,-296],[-78,-310],[-73,-310],[-74,-318],[-91,-317],[-91,-322],[-100,-321],[-99,-309],[-117,-308],[-117,-312],[-125,-312],[-124,-299]]],["building","",5,[[-76,256],[-98,255],[-100,312],[-77,313],[-76,256]]],["building","",5,[[-76,92],[-76,79],[-99,79],[-99,92],[-76,92]]],["building","",5,[[-85,131],[-76,131],[-76,127],[-85,126],[-85,131]]],["building","",5,[[-78,65],[-78,39],[-94,38],[-94,65],[-78,65]]],["building","",5,[[-124,-352],[-112,-354],[-112,-360],[-125,-360],[-124,-352]]],["building","",5,[[-108,-354],[-107,-343],[-99,-343],[-99,-347],[-94,-347],[-94,-344],[-86,-344],[-87,-355],[-83,-356],[-84,-360],[-112,-360],[-112,-354],[-108,-354]]],["building","",5,[[-125,-244],[-124,-244],[-123,-238],[-125,-237],[-124,-224],[-115,-225],[-116,-230],[-101,-231],[-99,-218],[-90,-219],[-92,-240],[-114,-239],[-115,-243],[-108,-244],[-109,-257],[-127,-256],[-125,-244]]],["building","",5,[[-141,238],[-124,239],[-124,232],[-114,232],[-114,242],[-102,242],[-101,221],[-140,220],[-141,238]]],["building","",5,[[-150,58],[-144,58],[-142,61],[-104,62],[-102,8],[-111,5],[-117,5],[-117,7],[-120,8],[-122,18],[-137,17],[-138,21],[-142,22],[-142,26],[-147,29],[-148,33],[-150,33],[-150,58]]],["building","",5,[[-110,-153],[-110,-176],[-122,-176],[-123,-153],[-110,-153]]],["building","",5,[[-193,-313],[-148,-312],[-148,-324],[-193,-324],[-193,-313]]],["building","",5,[[-172,8],[-189,8],[-189,23],[-193,23],[-193,74],[-172,74],[-172,8]]],["building","",5,[[-190,78],[-193,79],[-193,108],[-191,108],[-182,106],[-178,103],[-175,94],[-175,89],[-181,81],[-190,78]]],["building","",5,[[-193,295],[-183,279],[-180,265],[-176,171],[-177,156],[-182,144],[-193,127],[-193,295]]],["building","",5,[[-193,-184],[-190,-184],[-190,-180],[-193,-180],[-193,-168],[-177,-168],[-177,-196],[-193,-196],[-193,-184]]],["building","",5,[[-193,-39],[-182,-38],[-177,-42],[-177,-70],[-193,-70],[-193,-39]]],["building","",5,[[-193,-151],[-180,-151],[-180,-163],[-193,-163],[-193,-151]]],["building","",5,[[-193,340],[-184,340],[-184,331],[-193,331],[-193,340]]],["building","",8,[[251,-27],[259,-27],[259,-48],[244,-47],[244,-41],[239,-41],[239,-28],[251,-27]]],["building","",11,[[119,-31],[119,-53],[108,-53],[108,-31],[119,-31]]],["building","",11,[[15,-34],[15,-58],[11,-58],[11,-34],[15,-34]]],["building","",11,[[-6,-34],[-6,-58],[-20,-58],[-20,-34],[-6,-34]]],["building","",11,[[309,-226],[310,-215],[283,-212],[283,-216],[280,-215],[281,-212],[266,-211],[267,-190],[282,-191],[282,-187],[301,-189],[301,-187],[313,-188],[313,-194],[325,-195],[325,-227],[309,-226]]],["building","",13,[[-193,-126],[-190,-126],[-190,-138],[-193,-138],[-193,-126]]],["building","",15,[[298,-103],[306,-103],[306,-119],[298,-119],[298,-103]]],["building","",15,[[241,-58],[251,-58],[251,-59],[255,-60],[271,-60],[280,-63],[277,-70],[241,-70],[241,-58]]],["building","",15,[[268,-59],[269,-54],[282,-58],[280,-63],[268,-59]]],["building","",15,[[268,-54],[271,-45],[285,-50],[282,-58],[268,-54]]],["building","",15,[[277,267],[280,282],[284,280],[277,252],[272,253],[277,267]]],["building","",15,[[265,271],[268,270],[264,256],[260,257],[265,271]]],["building","",15,[[265,-27],[265,-55],[259,-55],[259,-27],[265,-27]]],["building","",15,[[253,-132],[256,-136],[253,-144],[236,-144],[238,-132],[253,-132]]],["building","",15,[[235,-207],[221,-203],[221,-195],[223,-195],[225,-189],[223,-188],[227,-183],[239,-183],[241,-186],[235,-207]]],["building","",15,[[228,-102],[240,-102],[241,-120],[229,-120],[228,-102]]],["building","",15,[[235,-61],[236,-71],[216,-70],[216,-61],[235,-61]]],["building","",15,[[216,-49],[232,-48],[232,-61],[216,-61],[216,-49]]],["building","",15,[[213,-136],[218,-136],[218,-133],[229,-133],[229,-143],[220,-143],[221,-150],[213,-151],[213,-136]]],["building","",15,[[216,-103],[226,-102],[226,-120],[217,-120],[216,-103]]],["building","",15,[[189,-102],[206,-102],[207,-117],[189,-118],[189,-102]]],["building","",15,[[167,125],[204,126],[205,112],[194,112],[194,110],[189,110],[189,112],[178,112],[178,110],[173,110],[173,112],[160,112],[160,110],[156,110],[156,112],[143,111],[143,109],[139,109],[139,111],[132,111],[132,124],[167,125]]],["building","",15,[[120,-57],[136,-57],[136,-72],[120,-73],[120,-57]]],["building","",15,[[89,-58],[116,-57],[116,-72],[89,-72],[89,-58]]],["building","",15,[[33,-60],[74,-59],[75,-73],[33,-73],[33,-60]]],["building","",19,[[300,-152],[325,-151],[325,-168],[300,-169],[300,-152]]],["building","",19,[[300,-129],[325,-128],[325,-147],[300,-147],[300,-129]]],["building","",19,[[325,309],[325,282],[320,284],[319,309],[325,309]]],["building","",19,[[322,146],[322,132],[303,132],[302,146],[322,146]]],["building","",19,[[294,-86],[295,-86],[295,-81],[299,-77],[306,-77],[306,-97],[294,-97],[294,-86]]],["building","",19,[[211,129],[211,143],[301,145],[301,131],[211,129]]],["building","",19,[[297,-99],[298,-119],[286,-119],[286,-103],[288,-103],[288,-99],[297,-99]]],["building","",19,[[270,-171],[269,-169],[272,-156],[282,-158],[279,-171],[270,-171]]],["building","",19,[[273,269],[277,267],[272,253],[268,255],[273,269]]],["building","",19,[[260,272],[265,271],[260,257],[257,258],[260,272]]],["building","",19,[[253,275],[257,274],[252,260],[248,261],[253,275]]],["building","",19,[[253,256],[250,246],[245,247],[248,257],[253,256]]],["building","",19,[[221,340],[228,340],[220,318],[214,321],[221,340]]],["building","",19,[[186,-166],[189,-166],[189,-156],[196,-156],[196,-173],[186,-173],[186,-166]]],["building","",19,[[211,-156],[225,-156],[225,-175],[196,-176],[196,-156],[211,-156]]],["building","",19,[[214,101],[224,102],[224,85],[214,85],[214,101]]],["building","",19,[[178,-200],[177,-185],[216,-184],[216,-199],[178,-200]]],["building","",19,[[163,-57],[205,-57],[205,-71],[163,-72],[163,-57]]],["building","",19,[[188,-84],[204,-84],[204,-101],[188,-101],[188,-84]]],["building","",19,[[188,254],[200,255],[203,252],[202,245],[189,245],[188,254]]],["building","",19,[[145,181],[200,183],[200,170],[145,168],[145,181]]],["building","",19,[[90,-136],[190,-133],[191,-153],[90,-156],[90,-136]]],["building","",19,[[89,-106],[189,-104],[189,-121],[90,-124],[89,-106]]],["building","",19,[[92,-159],[175,-158],[175,-177],[91,-178],[92,-159]]],["building","",19,[[159,-84],[174,-84],[174,-100],[159,-101],[159,-84]]],["building","",19,[[146,319],[169,319],[169,297],[147,296],[146,319]]],["building","",19,[[148,291],[167,291],[167,278],[154,276],[154,278],[148,278],[148,291]]],["building","",19,[[154,-30],[154,-52],[133,-52],[133,-30],[154,-30]]],["building","",19,[[132,-85],[146,-85],[146,-101],[132,-102],[132,-85]]],["building","",19,[[132,111],[117,111],[117,124],[132,124],[132,111]]],["building","",19,[[106,142],[119,142],[120,127],[106,127],[106,142]]],["building","",19,[[86,165],[98,165],[98,163],[106,163],[106,151],[93,150],[93,152],[86,152],[86,165]]],["building","",19,[[86,224],[95,223],[95,209],[85,209],[86,224]]],["building","",19,[[61,-55],[60,-33],[79,-32],[79,-55],[61,-55]]],["building","",19,[[60,-157],[77,-157],[78,-173],[61,-174],[60,-157]]],["building","",19,[[11,-184],[78,-183],[78,-200],[12,-202],[11,-184]]],["building","",19,[[-23,-110],[77,-108],[77,-125],[-22,-126],[-23,-110]]],["building","",19,[[34,-86],[76,-85],[77,-103],[34,-104],[34,-86]]],["building","",19,[[-52,-138],[53,-137],[54,-154],[-51,-156],[-52,-138]]],["building","",19,[[-55,-159],[45,-157],[46,-174],[-55,-176],[-55,-159]]],["building","",19,[[-20,-61],[32,-60],[33,-74],[-20,-75],[-20,-61]]],["building","",19,[[-22,-90],[31,-89],[31,-105],[-22,-106],[-22,-90]]],["building","",19,[[3,283],[27,284],[27,272],[3,272],[3,283]]],["building","",19,[[-51,-185],[8,-184],[8,-202],[-51,-202],[-51,-185]]],["building","",19,[[-53,-91],[-27,-90],[-27,-107],[-53,-107],[-53,-91]]],["building","",19,[[-56,-112],[-29,-112],[-29,-127],[-56,-127],[-56,-112]]],["building","",19,[[-96,-182],[-63,-182],[-63,-199],[-96,-200],[-96,-182]]],["building","",19,[[-99,-137],[-64,-137],[-64,-154],[-99,-155],[-99,-137]]],["building","",19,[[-97,-160],[-66,-159],[-66,-176],[-97,-177],[-97,-160]]],["building","",19,[[-131,-60],[-71,-59],[-71,-75],[-131,-77],[-131,-60]]],["building","",19,[[-101,-89],[-86,-89],[-85,-136],[-99,-137],[-101,-89]]],["building","",19,[[-158,-182],[-109,-184],[-110,-198],[-158,-196],[-158,-182]]],["building","",19,[[-128,-105],[-116,-105],[-116,-125],[-125,-126],[-125,-121],[-128,-121],[-128,-105]]],["building","",19,[[-164,-90],[-116,-89],[-116,-103],[-164,-104],[-164,-90]]],["building","",19,[[-193,-278],[-174,-277],[-174,-297],[-183,-297],[-184,-286],[-187,-286],[-189,-287],[-189,-297],[-193,-297],[-193,-278]]],["building","",19,[[-193,-108],[-176,-108],[-176,-121],[-193,-122],[-193,-108]]],["building","",19,[[-193,-100],[-193,-83],[-180,-83],[-179,-99],[-193,-100]]],["building","",22,[[214,109],[213,126],[305,127],[306,111],[214,109]]],["building","",22,[[103,123],[117,124],[117,111],[103,110],[103,123]]],["building","",22,[[2,301],[15,302],[15,290],[2,290],[2,301]]],["building","",26,[[321,106],[325,106],[325,94],[322,94],[321,106]]],["building","",26,[[303,-59],[324,-60],[324,-68],[304,-70],[300,-64],[303,-59]]],["building","",26,[[298,-127],[299,-149],[274,-149],[276,-139],[289,-138],[288,-127],[298,-127]]],["building","",26,[[252,-90],[249,-90],[249,-79],[270,-79],[270,-89],[265,-89],[266,-104],[264,-104],[264,-107],[262,-107],[262,-112],[259,-112],[260,-120],[244,-120],[243,-103],[252,-103],[253,-109],[252,-90]]],["building","",26,[[244,-144],[244,-172],[240,-176],[229,-176],[229,-144],[244,-144]]],["building","",26,[[215,273],[244,273],[244,252],[229,252],[229,245],[215,245],[215,273]]],["building","",26,[[125,180],[143,181],[143,168],[89,167],[88,180],[125,180]]],["building","",26,[[100,325],[86,325],[85,340],[100,340],[100,325]]],["building","",30,[[-128,-136],[-125,-136],[-125,-126],[-116,-125],[-115,-149],[-127,-149],[-128,-136]]],["building","",37,[[283,-212],[283,-216],[280,-215],[281,-212],[266,-211],[267,-195],[277,-196],[275,-207],[320,-211],[321,-195],[325,-195],[325,-215],[283,-212]]],["building","",37,[[189,31],[208,32],[208,14],[190,14],[189,31]]],["building","",37,[[165,13],[164,29],[189,30],[190,14],[165,13]]],["building","",41,[[187,-30],[187,-46],[176,-46],[176,-50],[161,-50],[161,-46],[154,-46],[154,-30],[187,-30]]],["building","",44,[[322,233],[325,234],[325,200],[323,200],[322,233]]],["building","",44,[[301,-189],[301,-187],[313,-188],[313,-194],[321,-195],[320,-211],[275,-207],[277,-196],[282,-196],[282,-187],[301,-189]]],["building","",44,[[271,14],[247,13],[247,34],[271,33],[271,14]]],["building","",44,[[271,38],[297,38],[297,27],[291,15],[271,14],[271,38]]],["building","",44,[[292,-31],[286,-47],[272,-42],[265,-42],[265,-27],[289,-27],[292,-31]]],["building","",44,[[239,-28],[239,-44],[215,-45],[215,-28],[239,-28]]],["building","",44,[[189,-29],[208,-28],[209,-51],[189,-52],[189,-29]]],["building","",44,[[147,25],[147,35],[162,35],[162,28],[163,28],[162,12],[130,11],[130,25],[147,25]]],["building","",44,[[132,-31],[133,-51],[120,-51],[120,-31],[132,-31]]],["building","",44,[[107,-31],[107,-54],[89,-54],[89,-31],[107,-31]]],["building","",44,[[60,-33],[60,-54],[16,-54],[16,-33],[60,-33]]],["building","",44,[[11,-34],[11,-54],[-6,-54],[-6,-34],[11,-34]]],["building","",44,[[-2,339],[3,340],[3,328],[-2,325],[-2,339]]],["building","",44,[[-21,-34],[-21,-68],[-27,-68],[-27,-73],[-49,-74],[-49,-66],[-54,-67],[-55,-35],[-21,-34]]],["building","",44,[[-62,-37],[-62,-54],[-88,-54],[-88,-59],[-102,-59],[-102,-37],[-62,-37]]],["building","",44,[[-94,338],[-103,338],[-103,335],[-119,334],[-119,340],[-94,340],[-94,338]]],["building","",48,[[315,-47],[313,-31],[316,-27],[325,-24],[325,-47],[315,-47]]],["building","",48,[[213,34],[247,35],[247,13],[214,12],[213,34]]],["building","",52,[[296,23],[302,24],[301,40],[318,40],[318,34],[325,34],[325,16],[296,15],[296,23]]],["building","",52,[[323,45],[323,60],[325,60],[325,45],[323,45]]],["building","",52,[[179,296],[201,295],[201,263],[179,264],[179,296]]],["building","",55,[[32,19],[40,20],[40,26],[22,26],[22,34],[39,35],[39,41],[54,42],[59,34],[59,20],[65,20],[65,16],[67,16],[69,13],[65,9],[65,7],[33,6],[32,19]]],["building","",63,[[-104,101],[-103,87],[-150,85],[-150,100],[-104,101]]],["building","",66,[[-124,150],[-124,158],[-143,158],[-143,136],[-125,137],[-125,142],[-110,142],[-110,122],[-152,121],[-153,172],[-111,172],[-111,150],[-124,150]]],["building","",77,[[92,39],[92,44],[125,45],[125,40],[129,40],[130,11],[87,10],[87,39],[92,39]]],["landcover","grass",0,[[-63,291],[-31,290],[-32,265],[-7,265],[-4,251],[-65,250],[-63,291]]],["landcover","grass",0,[[57,51],[44,111],[38,150],[74,150],[71,33],[69,32],[57,51]]],["landcover","grass",0,[[-193,-212],[-150,-212],[-149,-245],[-193,-246],[-193,-212]]],["landcover","grass",0,[[-95,181],[-70,181],[-68,120],[-94,120],[-95,181]]],["landcover","grass",0,[[-96,245],[-70,245],[-70,193],[-95,194],[-96,245]]],["landcover","grass",0,[[195,-239],[214,-240],[208,-254],[194,-253],[195,-239]]],["landcover","grass",0,[[-162,6],[-193,5],[-193,340],[-173,340],[-162,6]]],["transportation","service",0,[[-97,-8],[-97,28]]],["transportation","service",0,[[75,-228],[73,-265]]],["transportation","service",0,[[70,-304],[66,-347]]],["transportation","service",0,[[-168,-104],[-193,-104]]],["transportation","service",0,[[-193,-79],[-169,-79]]],["transportation","service",0,[[-96,113],[-103,318]]],["transportation","service",0,[[-64,114],[-69,250],[-72,262],[-72,319]]],["transportation","service",0,[[-72,319],[-73,340]]],["transportation","service",0,[[77,289],[102,289]]],["transportation","service",0,[[-72,319],[-7,319]]],["transportation","service",0,[[-61,-6],[-64,114]]],["transportation","service",0,[[-72,319],[-167,315]]],["transportation","service",0,[[-164,248],[-69,250]]],["transportation","path",0,[[-4,265],[-33,264]]],["transportation","path",0,[[-6,289],[-73,292]]],["transportation","service",0,[[-59,-210],[-60,-223],[-64,-225]]],["transportation","service",0,[[75,-219],[75,-228]]],["transportation","service",0,[[193,-358],[192,-360]]],["transportation","service",0,[[206,-360],[193,-358]]],["transportation","service",0,[[193,-358],[176,-358],[162,-353]]],["transportation","service",0,[[323,-290],[295,-287]]],["transportation","service",0,[[295,-287],[248,-283],[251,-272],[254,-265],[297,-268],[295,-287]]],["transportation","service",0,[[295,-287],[295,-288]]],["transportation","service",0,[[-158,78],[-193,78]]],["transportation","service",0,[[278,251],[247,260]]],["transportation","service",0,[[270,194],[269,224],[240,232],[247,260]]],["transportation","service",0,[[247,260],[258,296]]],["transportation","service",0,[[325,154],[208,150]]],["transportation","service",0,[[80,104],[208,106]]],["transportation","service",0,[[325,62],[209,59]]],["transportation","service",0,[[79,226],[205,231]]],["transportation","service",0,[[173,258],[173,324]]],["transportation","service",0,[[173,292],[123,294]]],["transportation","service",0,[[77,289],[-6,286]]],["transportation","service",0,[[204,259],[78,257]]],["transportation","service",0,[[-158,75],[-64,78],[44,88]]],["transportation","service",0,[[40,117],[-64,114]]],["transportation","path",0,[[-24,-360],[-23,-346]]],["transportation","path",0,[[-33,-345],[-35,-360]]],["transportation","path",0,[[-59,-343],[-59,-343]]],["transportation","path",0,[[-59,-343],[-58,-327]]],["transportation","path",0,[[-76,-341],[-75,-325]]],["transportation","path",0,[[-145,-351],[-145,-309],[-193,-310]]],["transportation","path",0,[[-193,-248],[-148,-247],[-149,-211]]],["transportation","path",0,[[-134,-212],[-138,-217],[-134,-321],[62,-337]]],["transportation","path",0,[[62,-337],[73,-338]]],["transportation","path",0,[[73,-338],[159,-342]]],["transportation","path",0,[[159,-342],[177,-349]]],["transportation","path",0,[[-193,-210],[-149,-211]]],["transportation","path",0,[[-134,-212],[-65,-216]]],["transportation","path",0,[[-98,-201],[-64,-205]]],["transportation","path",0,[[-64,-205],[-52,-205]]],["transportation","path",0,[[-52,-205],[74,-214]]],["transportation","path",0,[[74,-214],[89,-212],[89,-215]]],["transportation","path",0,[[89,-215],[86,-226]]],["transportation","path",0,[[-52,-217],[69,-226]]],["transportation","path",0,[[69,-226],[70,-228],[80,-228]]],["transportation","path",0,[[80,-228],[86,-226]]],["transportation","path",0,[[86,-226],[222,-238]]],["transportation","path",0,[[222,-238],[231,-236]]],["transportation","path",0,[[231,-236],[245,-231]]],["transportation","path",0,[[-52,-205],[-52,-217]]],["transportation","path",0,[[-52,-217],[-55,-220],[-63,-219],[-65,-216]]],["transportation","path",0,[[-65,-216],[-64,-205]]],["transportation","path",0,[[74,-214],[69,-226]]],["transportation","path",0,[[80,-228],[78,-261],[73,-261]]],["transportation","path",0,[[89,-215],[226,-226]]],["transportation","path",0,[[226,-226],[229,-224],[245,-230]]],["transportation","path",0,[[69,-315],[64,-314],[62,-337]]],["transportation","path",0,[[62,-337],[60,-352]]],["transportation","path",0,[[69,-307],[76,-308],[73,-338]]],["transportation","path",0,[[73,-338],[72,-353]]],["transportation","path",0,[[159,-360],[149,-359]]],["transportation","path",0,[[149,-359],[60,-352]]],["transportation","path",0,[[60,-352],[-23,-346]]],["transportation","path",0,[[-23,-346],[-33,-345]]],["transportation","path",0,[[-33,-345],[-59,-343]]],["transportation","path",0,[[-59,-343],[-132,-336],[-132,-360]]],["transportation","path",0,[[188,-353],[187,-360]]],["transportation","path",0,[[226,-226],[222,-238]]],["transportation","path",0,[[222,-238],[218,-248]]],["transportation","path",0,[[218,-248],[210,-255],[159,-342]]],["transportation","path",0,[[159,-342],[149,-359]]],["transportation","path",0,[[149,-359],[149,-360]]],["transportation","path",0,[[233,-256],[218,-248]]],["transportation","path",0,[[238,-253],[325,-261]]],["transportation","path",0,[[236,-253],[231,-236]]],["transportation","path",0,[[231,-236],[227,-225]]],["transportation","path",0,[[246,-233],[255,-235],[325,-241]]],["transportation","path",0,[[247,-174],[263,-170]]],["transportation","path",0,[[298,-71],[281,-69]]],["transportation","path",0,[[280,-120],[263,-123],[259,-133],[275,-132]]],["transportation","path",0,[[291,-86],[276,-81],[281,-69]]],["transportation","path",0,[[281,-69],[294,-28]]],["transportation","path",0,[[196,-28],[195,-13]]],["transportation","path",0,[[18,3],[19,-11]]],["transportation","path",0,[[-176,-43],[-173,-196],[-176,-199],[-193,-199]]],["transportation","path",0,[[-164,-88],[-161,-197],[-109,-200]]],["transportation","path",0,[[-169,120],[-193,119]]],["transportation","path",0,[[-33,264],[-72,262]]],["transportation","path",0,[[-193,297],[-185,288],[-181,277],[-177,253],[-172,253]]],["transportation","path",0,[[205,278],[251,275]]],["transportation","path",0,[[325,-22],[320,-22],[311,-28],[298,-71]]],["transportation","path",0,[[298,-71],[297,-78],[291,-86]]],["transportation","path",0,[[291,-86],[280,-120]]],["transportation","path",0,[[280,-120],[275,-132]]],["transportation","path",0,[[275,-132],[245,-230]]],["transportation","path",0,[[245,-230],[246,-233]]],["transportation","path",0,[[246,-233],[238,-253]]],["transportation","path",0,[[238,-253],[233,-256]]],["transportation","path",0,[[233,-256],[177,-349]]],["transportation","path",0,[[177,-349],[170,-360]]],["transportation","service",0,[[-59,-180],[84,-178]]],["transportation","service",0,[[268,-126],[213,-128]]],["transportation","service",0,[[213,-77],[285,-75]]],["transportation","service",0,[[-104,-207],[-106,-84]]],["transportation","path",0,[[-109,-200],[-98,-201]]],["transportation","path",0,[[1,-332],[7,-221]]],["transportation","path",0,[[229,-224],[245,-180],[259,-133]]],["transportation","path",0,[[263,-123],[276,-81]]],["transportation","path",0,[[-72,-342],[-74,-360]]],["transportation","path",0,[[-55,-220],[-60,-225],[-64,-278]]],["transportation","path",0,[[-64,-278],[-68,-326]]],["transportation","path",0,[[73,-265],[71,-288]]],["transportation","path",0,[[71,-288],[70,-304]]],["transportation","path",0,[[98,-360],[98,-356]]],["transportation","path",0,[[186,-296],[71,-288]]],["transportation","path",0,[[71,-288],[-64,-278]]],["transportation","path",0,[[-64,-278],[-135,-273]]],["transportation","service",0,[[-64,114],[-160,111]]],["transportation","service",0,[[9,223],[79,226]]],["transportation","service",0,[[78,257],[0,255]]],["transportation","service",0,[[-7,319],[77,322]]],["transportation","service",0,[[77,322],[173,324],[205,315]]],["transportation","service",0,[[203,340],[205,315]]],["transportation","path",0,[[95,-30],[284,-25],[290,-25],[294,-28]]],["transportation","path",0,[[-193,-35],[-183,-35],[-176,-43]]],["transportation","path",0,[[-166,2],[-193,0]]],["transportation","path",0,[[-150,3],[-145,0],[66,6]]],["transportation","path",0,[[123,294],[77,310]]],["transportation","service",0,[[207,193],[211,0]]],["transportation","service",0,[[35,152],[80,154]]],["transportation","service",0,[[-182,292],[-188,292],[-193,299]]],["transportation","service",0,[[-192,328],[-193,328]]],["transportation","path",0,[[294,-28],[311,-28]]],["transportation","path",0,[[325,14],[95,7]]],["transportation","path",0,[[95,7],[66,6]]],["transportation","path",0,[[284,13],[284,-25]]],["transportation","path",0,[[59,5],[60,-31]]],["transportation","path",0,[[95,7],[95,-30],[-145,-35]]],["transportation","service",0,[[325,-296],[323,-290],[325,-281]]],["transportation","service",0,[[209,59],[82,57]]],["transportation","service",0,[[208,106],[325,108]]],["transportation","service",0,[[208,150],[79,147]]],["transportation","service",0,[[205,315],[204,259],[207,193]]],["transportation","service",0,[[-140,-357],[-193,-356]]],["transportation","service",0,[[213,-128],[83,-131]]],["transportation","service",0,[[82,-78],[213,-77]]],["transportation","service",0,[[-59,-83],[82,-78]]],["transportation","service",0,[[-59,-135],[83,-131]]],["transportation","service",0,[[84,-178],[91,-182],[245,-180],[251,-178]]],["transportation","service",0,[[-106,-84],[-59,-83]]],["transportation","service",0,[[-169,-85],[-106,-84]]],["transportation","service",0,[[325,340],[323,340]]],["transportation","service",0,[[246,-17],[234,-13],[197,-10],[95,-13],[82,-21]]],["transportation","service",0,[[-78,-8],[-71,-13],[-43,-14],[54,-13],[82,-4]]],["transportation","minor",0,[[-166,-204],[-193,-205]]],["transportation","minor",0,[[-67,186],[-162,183]]],["transportation","minor",0,[[205,315],[325,273]]],["transportation","minor",0,[[325,195],[79,190]]],["transportation","minor",0,[[-30,-360],[-28,-338]]],["transportation","minor",0,[[83,-220],[82,6]]],["transportation","minor",0,[[162,-353],[147,-348],[73,-347],[-141,-329]]],["transportation","minor",0,[[-193,-145],[-167,-144]]],["transportation","minor",0,[[79,190],[20,190]]],["transportation","minor",0,[[212,-19],[213,-128]]],["transportation","minor",0,[[-59,-24],[-59,-210]]],["transportation","minor",0,[[-193,-304],[-142,-302]]],["transportation","minor",0,[[-143,-250],[-193,-251]]],["transportation","minor",0,[[-29,39],[54,48]]],["transportation","minor",0,[[-7,319],[-10,340]]],["transportation","minor",0,[[77,340],[79,190]]],["transportation","minor",0,[[79,190],[82,57],[82,6]]],["transportation","minor",0,[[251,-178],[261,-177],[325,-175]]],["transportation","minor",0,[[325,-125],[268,-126]]],["transportation","minor",0,[[285,-75],[298,-73],[325,-73]]],["transportation","minor",0,[[82,6],[54,48],[44,88],[35,152],[20,190],[-4,265],[-6,289],[-7,319]]],["transportation","tertiary",0,[[308,2],[236,-226],[162,-353],[161,-360]]],["transportation","tertiary",0,[[231,-236],[255,-240],[325,-245]]],["transportation","tertiary",0,[[231,-236],[224,-232],[88,-220],[-166,-204]]],["transportation","tertiary",0,[[325,-258],[254,-251],[242,-245],[231,-236]]],["transportation","secondary",0,[[-193,-12],[-184,-12]]],["transportation","secondary",0,[[-78,-8],[-72,-6],[59,-2]]],["transportation","secondary",0,[[95,-4],[211,0]]],["transportation","secondary",0,[[82,-21],[-168,-26]]],["transportation","secondary",0,[[246,-17],[219,-19],[82,-21]]],["transportation","secondary",0,[[304,-15],[246,-17]]],["transportation","secondary",0,[[-168,-26],[-193,-25]]],["transportation","secondary",0,[[-145,-9],[-78,-8]]],["transportation","secondary",0,[[284,1],[308,2]]],["transportation","secondary",0,[[82,-4],[95,-4]]],["transportation","secondary",0,[[211,0],[256,1]]],["transportation","secondary",0,[[256,1],[284,1]]],["transportation","secondary",0,[[59,-2],[82,-4]]],["transportation","secondary",0,[[308,2],[325,2]]],["transportation","secondary",0,[[325,-14],[304,-15]]]];
const startGeometry=[["building","",1,[[120,-66],[120,-48],[121,-48],[121,-65],[120,-66]]],["building","",1,[[117,106],[118,106],[119,87],[117,87],[117,106]]],["building","",1,[[-37,261],[-37,260],[-70,259],[-70,260],[-37,261]]],["building","",3,[[-288,77],[-291,77],[-291,81],[-280,81],[-279,67],[-282,65],[-288,67],[-288,77]]],["building","",4,[[508,431],[508,433],[520,434],[520,432],[508,431]]],["building","",4,[[519,464],[508,464],[508,468],[519,469],[519,464]]],["building","",4,[[513,186],[505,186],[505,197],[513,197],[513,186]]],["building","",4,[[504,-392],[504,-400],[486,-400],[486,-393],[504,-392]]],["building","",4,[[475,-357],[475,-360],[469,-360],[469,-357],[475,-357]]],["building","",4,[[432,172],[432,187],[468,187],[469,173],[464,173],[464,181],[434,181],[434,172],[432,172]]],["building","",4,[[433,17],[466,18],[466,15],[436,15],[436,-17],[434,-17],[433,17]]],["building","",4,[[435,38],[466,38],[466,35],[432,35],[431,68],[435,68],[435,38]]],["building","",4,[[449,301],[433,301],[433,304],[449,304],[449,301]]],["building","",4,[[442,474],[442,477],[440,477],[439,482],[446,480],[446,477],[448,478],[448,474],[442,474]]],["building","",4,[[439,492],[441,492],[444,496],[448,497],[448,491],[446,491],[446,489],[443,489],[443,486],[439,486],[439,492]]],["building","",4,[[446,445],[446,431],[436,431],[436,445],[446,445]]],["building","",4,[[434,443],[429,443],[428,446],[434,446],[434,443]]],["building","",4,[[428,-14],[421,-14],[421,-7],[428,-7],[428,-14]]],["building","",4,[[427,496],[421,496],[420,510],[427,510],[427,496]]],["building","",4,[[427,-342],[423,-342],[424,-346],[409,-346],[408,-313],[423,-313],[423,-309],[426,-309],[427,-342]]],["building","",4,[[413,496],[414,502],[418,502],[420,495],[413,496]]],["building","",4,[[400,37],[400,29],[393,29],[393,37],[400,37]]],["building","",4,[[396,16],[394,16],[394,19],[397,19],[397,16],[400,17],[400,11],[397,11],[396,16]]],["building","",4,[[398,503],[398,499],[387,498],[385,502],[398,503]]],["building","",4,[[249,-190],[253,-190],[253,-219],[266,-219],[266,-226],[261,-226],[261,-228],[260,-226],[254,-226],[255,-256],[381,-253],[380,-188],[383,-188],[385,-257],[251,-260],[249,-190]]],["building","",4,[[376,502],[380,499],[380,495],[375,494],[374,496],[374,502],[376,502]]],["building","",4,[[374,425],[372,425],[372,432],[377,430],[377,424],[374,424],[374,425]]],["building","",4,[[373,64],[373,57],[366,56],[366,64],[373,64]]],["building","",4,[[372,-102],[370,-102],[369,-90],[372,-89],[372,-102]]],["building","",4,[[337,-420],[333,-420],[333,-413],[337,-413],[337,-420]]],["building","",4,[[333,-402],[333,-411],[329,-411],[329,-402],[333,-402]]],["building","",4,[[306,456],[306,444],[296,443],[295,456],[306,456]]],["building","",4,[[299,-84],[299,-90],[291,-91],[291,-84],[299,-84]]],["building","",4,[[296,380],[296,365],[289,365],[289,380],[296,380]]],["building","",4,[[287,134],[296,134],[296,128],[288,128],[287,134]]],["building","",4,[[284,-128],[284,-138],[267,-139],[267,-128],[284,-128]]],["building","",4,[[269,482],[257,482],[257,492],[269,492],[269,482]]],["building","",4,[[268,84],[268,80],[259,80],[259,83],[268,84]]],["building","",4,[[259,89],[258,97],[268,97],[268,89],[259,89]]],["building","",4,[[261,-341],[260,-347],[264,-352],[254,-352],[252,-345],[242,-344],[232,-333],[242,-338],[244,-333],[264,-339],[261,-341]]],["building","",4,[[229,-140],[228,-103],[225,-100],[225,-94],[235,-94],[235,-129],[252,-129],[252,-139],[229,-140]]],["building","",4,[[241,347],[242,345],[217,344],[217,352],[242,352],[241,347]]],["building","",4,[[194,-261],[194,-257],[232,-256],[231,-228],[235,-228],[236,-260],[194,-261]]],["building","",4,[[198,-197],[198,-193],[205,-193],[205,-197],[198,-197]]],["building","",4,[[179,478],[193,479],[193,472],[179,471],[179,478]]],["building","",4,[[110,-122],[113,-129],[124,-130],[111,-130],[113,-129],[109,-122],[87,-133],[91,-142],[87,-143],[87,-151],[77,-151],[76,-117],[87,-114],[86,-118],[87,-124],[93,-127],[99,-126],[103,-118],[101,-113],[96,-110],[112,-94],[124,-100],[124,-113],[123,-113],[123,-117],[110,-117],[110,-122]]],["building","",4,[[119,-30],[119,-38],[114,-38],[114,-30],[119,-30]]],["building","",4,[[117,68],[113,68],[113,78],[117,78],[117,68]]],["building","",4,[[113,267],[100,267],[99,281],[112,281],[113,267]]],["building","",4,[[97,163],[101,163],[101,142],[97,142],[97,163]]],["building","",4,[[90,309],[90,318],[99,318],[99,309],[90,309]]],["building","",4,[[24,-47],[20,-47],[20,-42],[15,-42],[15,-31],[79,-30],[79,-40],[71,-40],[71,-37],[68,-37],[68,-33],[27,-35],[27,-41],[29,-41],[29,-44],[24,-47]]],["building","",4,[[67,78],[72,78],[72,69],[67,69],[67,78]]],["building","",4,[[66,141],[66,163],[71,163],[71,141],[66,141]]],["building","",4,[[67,-118],[68,-124],[58,-124],[58,-118],[67,-118]]],["building","",4,[[46,-124],[46,-134],[44,-134],[44,-124],[46,-124]]],["building","",4,[[-1,496],[-1,506],[1,509],[26,510],[29,507],[29,496],[27,494],[1,493],[-1,496]]],["building","",4,[[26,-123],[26,-112],[28,-112],[28,-135],[13,-135],[13,-123],[26,-123]]],["building","",4,[[0,74],[13,67],[24,52],[23,48],[19,51],[11,63],[-2,70],[0,74]]],["building","",4,[[2,139],[2,141],[-5,141],[-5,157],[5,157],[5,139],[2,139]]],["building","",4,[[-16,255],[-25,255],[-25,271],[-16,271],[-16,255]]],["building","",4,[[-35,-148],[-45,-148],[-45,-141],[-35,-141],[-35,-148]]],["building","",4,[[-78,341],[-77,339],[-89,332],[-91,334],[-78,341]]],["building","",4,[[-120,381],[-124,387],[-105,398],[-101,392],[-120,381]]],["building","",4,[[-118,346],[-122,344],[-127,354],[-124,357],[-118,346]]],["building","",4,[[-146,496],[-146,503],[-143,505],[-131,505],[-129,503],[-128,497],[-146,496]]],["building","",4,[[-305,-343],[-309,-343],[-310,-327],[-305,-327],[-305,-343]]],["building","",4,[[-315,-325],[-312,-325],[-312,-334],[-317,-334],[-318,-284],[-316,-284],[-315,-325]]],["building","",4,[[-360,-210],[-360,-206],[-323,-205],[-323,-212],[-338,-213],[-338,-209],[-360,-210]]],["building","",4,[[-338,-248],[-338,-234],[-335,-234],[-334,-243],[-329,-245],[-327,-248],[-338,-248]]],["building","",4,[[-327,-69],[-327,-74],[-334,-74],[-334,-69],[-327,-69]]],["building","",4,[[208,130],[211,130],[210,152],[211,154],[220,155],[220,133],[222,131],[222,127],[208,127],[208,130]]],["building","",4,[[187,67],[180,67],[179,111],[186,111],[187,67]]],["building","",4,[[226,-87],[226,-90],[224,-90],[225,-114],[216,-114],[216,-90],[212,-90],[212,-87],[226,-87]]],["building","",4,[[183,-72],[182,-28],[189,-28],[190,-72],[183,-72]]],["building","",4,[[110,480],[105,483],[105,499],[113,499],[113,486],[110,480]]],["building","",4,[[-46,512],[-33,512],[-28,510],[-29,507],[-46,506],[-46,512]]],["building","",5,[[85,-282],[85,-295],[52,-296],[52,-282],[85,-282]]],["building","",5,[[-52,-200],[36,-197],[36,-209],[28,-209],[29,-225],[18,-225],[18,-210],[2,-210],[2,-225],[-8,-226],[-9,-211],[-24,-212],[-24,-226],[-34,-227],[-35,-212],[-42,-213],[-42,-229],[-55,-229],[-56,-203],[-52,-200]]],["building","",5,[[-13,-260],[17,-259],[18,-272],[-13,-272],[-13,-260]]],["building","",5,[[-12,-249],[-9,-249],[-9,-245],[16,-244],[16,-255],[-11,-255],[-12,-249]]],["building","",5,[[-28,-305],[-25,-305],[-25,-303],[1,-302],[2,-319],[-28,-320],[-28,-305]]],["building","",5,[[-54,-275],[-53,-265],[-32,-262],[-33,-256],[-54,-253],[-55,-245],[-51,-241],[-25,-241],[-25,-246],[-19,-246],[-19,-251],[-17,-252],[-18,-271],[-25,-271],[-25,-276],[-52,-278],[-54,-275]]],["building","",5,[[-28,-299],[-29,-286],[-19,-286],[-18,-299],[-28,-299]]],["building","",5,[[-48,-285],[-34,-285],[-33,-322],[-48,-323],[-52,-320],[-52,-288],[-48,-285]]],["building","",5,[[-88,56],[-83,56],[-83,60],[-69,60],[-69,68],[-62,68],[-61,48],[-88,47],[-88,56]]],["building","",5,[[-89,-354],[-88,-361],[-99,-361],[-98,-354],[-100,-352],[-98,-350],[-93,-349],[-87,-352],[-89,-354]]],["building","",5,[[-118,73],[-123,79],[-120,84],[-111,84],[-111,82],[-108,84],[-103,76],[-103,72],[-110,74],[-110,71],[-118,71],[-118,73]]],["building","",5,[[-140,97],[-132,97],[-132,100],[-130,100],[-130,96],[-127,96],[-127,100],[-116,99],[-114,87],[-140,85],[-140,97]]],["building","",5,[[-133,83],[-124,83],[-124,74],[-126,74],[-126,71],[-133,71],[-133,83]]],["building","",5,[[-179,82],[-134,83],[-134,72],[-143,71],[-143,70],[-145,69],[-146,71],[-165,71],[-165,68],[-168,68],[-168,70],[-178,70],[-179,82]]],["building","",5,[[-171,98],[-169,98],[-169,96],[-161,96],[-153,97],[-153,99],[-150,100],[-150,97],[-141,97],[-141,85],[-179,84],[-180,96],[-171,96],[-171,98]]],["building","",5,[[-165,258],[-174,252],[-183,267],[-168,275],[-171,284],[-172,283],[-180,298],[-179,298],[-181,302],[-183,301],[-186,308],[-202,300],[-209,314],[-204,320],[-203,317],[-199,320],[-204,328],[-187,337],[-145,259],[-161,250],[-165,258]]],["building","",5,[[-147,155],[-148,146],[-154,146],[-154,155],[-147,155]]],["building","",5,[[-164,172],[-160,167],[-160,160],[-158,157],[-158,144],[-178,143],[-183,147],[-184,171],[-180,173],[-164,172]]],["building","",5,[[-259,190],[-259,184],[-282,183],[-282,189],[-277,189],[-277,202],[-271,202],[-271,195],[-255,196],[-237,197],[-238,203],[-232,204],[-231,191],[-220,192],[-221,205],[-215,205],[-215,197],[-182,199],[-182,206],[-176,206],[-175,193],[-170,194],[-170,187],[-192,187],[-192,193],[-197,193],[-204,192],[-204,186],[-248,184],[-248,190],[-259,190]]],["building","",5,[[-271,249],[-265,248],[-266,243],[-246,240],[-245,249],[-201,243],[-203,234],[-184,231],[-183,236],[-177,235],[-181,214],[-192,217],[-190,226],[-214,229],[-215,221],[-221,222],[-219,235],[-230,237],[-232,224],[-238,225],[-237,233],[-261,236],[-263,221],[-269,221],[-268,227],[-275,228],[-271,249]]],["building","",5,[[-187,557],[-193,555],[-200,560],[-186,560],[-187,557]]],["building","",5,[[-188,289],[-191,267],[-199,268],[-200,262],[-208,263],[-205,281],[-210,281],[-210,280],[-228,284],[-229,279],[-236,279],[-233,291],[-245,292],[-246,280],[-253,281],[-252,287],[-265,288],[-263,305],[-213,297],[-215,293],[-188,289]]],["building","",5,[[-231,314],[-230,317],[-242,318],[-242,315],[-274,320],[-279,280],[-287,281],[-288,277],[-297,278],[-295,291],[-331,295],[-332,289],[-348,292],[-348,297],[-349,298],[-343,320],[-338,319],[-338,314],[-313,312],[-313,310],[-310,309],[-308,322],[-314,322],[-311,345],[-300,344],[-301,340],[-274,336],[-274,341],[-266,340],[-267,330],[-272,331],[-272,328],[-258,326],[-258,339],[-250,338],[-251,331],[-217,326],[-216,332],[-209,331],[-211,319],[-208,311],[-231,314]]],["building","",5,[[-235,427],[-256,416],[-276,452],[-256,464],[-235,427]]],["building","",5,[[-274,456],[-282,456],[-288,459],[-292,469],[-302,469],[-303,498],[-279,498],[-274,495],[-257,465],[-274,456]]],["building","",5,[[-288,433],[-269,432],[-259,416],[-273,408],[-288,433]]],["building","",5,[[-338,255],[-322,253],[-321,260],[-314,259],[-316,245],[-306,244],[-304,257],[-297,256],[-298,249],[-282,247],[-283,241],[-289,241],[-290,235],[-334,242],[-333,248],[-339,249],[-338,255]]],["building","",5,[[-347,215],[-342,214],[-341,220],[-336,220],[-323,219],[-323,217],[-301,215],[-301,214],[-296,213],[-297,207],[-291,207],[-292,200],[-304,200],[-303,201],[-309,202],[-309,195],[-316,196],[-314,209],[-324,210],[-325,198],[-332,199],[-331,204],[-348,208],[-347,215]]],["building","",5,[[-334,426],[-331,426],[-331,430],[-314,428],[-314,431],[-302,431],[-302,429],[-298,429],[-298,416],[-334,415],[-334,426]]],["building","",5,[[-323,189],[-310,189],[-310,179],[-320,179],[-320,175],[-323,175],[-323,189]]],["building","",5,[[-327,497],[-311,498],[-311,467],[-318,467],[-318,465],[-326,465],[-327,497]]],["building","",5,[[-325,91],[-324,92],[-324,95],[-319,95],[-319,89],[-317,89],[-317,82],[-325,81],[-325,91]]],["building","",5,[[-351,429],[-351,432],[-354,432],[-354,429],[-360,429],[-360,443],[-354,443],[-354,447],[-351,447],[-351,443],[-334,443],[-334,448],[-331,448],[-331,444],[-325,444],[-325,437],[-318,438],[-318,434],[-335,433],[-335,430],[-351,429]]],["building","",5,[[-323,-177],[-323,-196],[-360,-198],[-360,-179],[-323,-177]]],["building","",5,[[-353,179],[-353,176],[-360,176],[-360,189],[-344,189],[-342,190],[-342,192],[-324,192],[-324,177],[-330,177],[-330,175],[-335,175],[-335,177],[-342,177],[-342,175],[-344,175],[-344,179],[-353,179]]],["building","",5,[[-335,95],[-327,95],[-326,82],[-334,81],[-335,95]]],["building","",5,[[-347,473],[-327,473],[-327,459],[-345,459],[-347,473]]],["building","",5,[[-327,377],[-329,368],[-344,369],[-344,371],[-350,371],[-349,380],[-327,377]]],["building","",5,[[-354,347],[-351,347],[-351,349],[-337,345],[-337,351],[-332,350],[-333,340],[-335,338],[-328,337],[-329,330],[-350,333],[-350,340],[-359,341],[-360,335],[-360,349],[-354,347]]],["building","",5,[[-345,88],[-345,95],[-336,95],[-335,81],[-353,81],[-353,88],[-345,88]]],["building","",5,[[-360,257],[-360,270],[-340,267],[-342,254],[-360,257]]],["building","",5,[[-355,250],[-342,248],[-344,236],[-360,238],[-360,251],[-355,250]]],["building","",5,[[-348,496],[-348,478],[-358,478],[-358,474],[-347,473],[-345,457],[-351,457],[-351,464],[-360,464],[-360,496],[-348,496]]],["building","",5,[[-355,227],[-347,226],[-350,210],[-357,212],[-355,227]]],["building","",5,[[-353,379],[-354,368],[-360,369],[-360,380],[-353,379]]],["building","",5,[[463,220],[455,221],[453,223],[430,223],[429,301],[433,301],[433,304],[449,304],[449,308],[462,307],[461,311],[466,311],[468,221],[463,220]]],["building","",5,[[512,228],[508,226],[508,228],[493,228],[493,242],[486,242],[485,309],[506,310],[506,312],[520,310],[520,228],[512,228]]],["building","",5,[[501,47],[501,50],[493,50],[486,57],[484,176],[488,176],[488,184],[505,186],[505,197],[513,197],[513,186],[520,186],[520,47],[501,47]]],["building","",5,[[481,311],[506,312],[506,310],[485,309],[487,228],[508,228],[508,226],[520,228],[520,226],[483,226],[482,250],[467,250],[467,255],[482,255],[481,311]]],["building","",5,[[486,-133],[441,-134],[438,4],[465,6],[466,3],[482,5],[487,0],[489,-123],[485,-123],[486,-133]]],["building","",5,[[470,56],[443,55],[443,49],[438,49],[438,55],[436,55],[435,120],[431,120],[431,124],[434,124],[435,137],[434,172],[432,172],[432,187],[468,187],[470,56]]],["building","",5,[[432,352],[433,342],[360,341],[358,342],[357,391],[369,391],[369,397],[427,398],[427,390],[431,390],[431,379],[468,380],[468,353],[432,352]]],["building","",5,[[411,-416],[410,-398],[429,-397],[429,-399],[454,-397],[457,-399],[458,-420],[434,-420],[434,-414],[439,-414],[439,-416],[447,-416],[447,-408],[442,-408],[442,-410],[422,-410],[422,-420],[389,-420],[389,-411],[375,-410],[375,-400],[381,-400],[381,-398],[400,-398],[400,-416],[411,-416]]],["building","",5,[[367,178],[368,180],[372,182],[402,183],[407,181],[408,143],[406,140],[403,139],[403,133],[407,130],[408,126],[409,105],[405,97],[391,90],[378,93],[372,97],[369,104],[368,124],[370,129],[373,132],[373,139],[369,140],[368,143],[367,178]]],["building","",5,[[360,-401],[360,-413],[354,-412],[354,-418],[358,-418],[358,-420],[333,-420],[333,-413],[342,-412],[334,-411],[334,-401],[360,-401]]],["building","",5,[[91,-142],[87,-143],[87,-151],[77,-151],[76,-117],[87,-114],[90,-111],[96,-110],[112,-94],[124,-100],[124,-113],[123,-113],[123,-117],[110,-117],[110,-122],[113,-129],[124,-130],[111,-130],[113,-129],[109,-122],[87,-133],[91,-142]]],["building","",5,[[98,411],[105,411],[105,390],[98,390],[99,373],[106,374],[106,354],[99,354],[99,338],[106,338],[107,318],[99,318],[99,309],[-17,307],[-17,322],[-52,355],[-78,341],[-77,339],[-89,332],[-91,334],[-103,327],[-105,331],[-68,351],[-66,358],[-86,394],[-93,397],[-66,412],[-66,421],[-73,421],[-73,442],[-66,442],[-67,459],[-74,458],[-74,478],[-67,478],[-67,487],[-65,487],[-65,493],[-59,493],[-59,496],[-3,498],[-1,496],[-1,506],[1,509],[26,510],[29,507],[29,496],[31,498],[87,499],[87,497],[93,497],[93,491],[96,491],[96,482],[103,482],[104,458],[97,457],[97,446],[104,446],[104,425],[97,425],[98,411]]],["building","",5,[[7,-128],[-6,-128],[-6,-124],[-31,-125],[-31,-129],[-44,-129],[-45,-59],[-39,-59],[-38,-48],[-28,-38],[-20,-36],[-12,-38],[-2,-47],[0,-58],[5,-58],[7,-128]]],["building","",5,[[409,220],[368,219],[363,223],[361,233],[360,304],[373,304],[373,309],[404,310],[404,296],[414,296],[415,227],[409,220]]],["building","",5,[[507,-255],[506,-196],[510,-196],[516,-190],[516,-185],[519,-185],[520,-255],[507,-255]]],["building","",5,[[457,-253],[416,-255],[416,-251],[412,-251],[411,-218],[409,-218],[409,-215],[407,-215],[407,-210],[408,-210],[408,-199],[415,-199],[415,-188],[480,-189],[488,-193],[490,-199],[492,-241],[490,-246],[487,-250],[481,-252],[457,-253]]],["building","",5,[[505,-118],[502,5],[509,6],[520,17],[520,-118],[505,-118]]],["building","",5,[[512,431],[512,429],[508,429],[508,468],[519,469],[519,464],[520,464],[520,432],[512,431]]],["building","",6,[[-81,84],[-90,80],[-98,93],[-88,98],[-81,84]]],["building","",6,[[-162,122],[-170,122],[-171,135],[-176,135],[-177,138],[-153,138],[-152,122],[-162,122]]],["building","",6,[[172,111],[172,127],[186,127],[187,119],[179,119],[179,111],[172,111]]],["building","",6,[[176,-88],[176,-72],[183,-72],[183,-80],[190,-80],[191,-88],[176,-88]]],["building","",7,[[233,-334],[226,-327],[222,-315],[222,-304],[225,-295],[213,-293],[215,-288],[215,-284],[233,-283],[233,-279],[242,-278],[242,-280],[253,-279],[238,-284],[246,-294],[261,-291],[275,-293],[288,-299],[297,-307],[295,-317],[298,-327],[289,-333],[261,-341],[260,-347],[264,-352],[254,-352],[252,-345],[242,-344],[232,-333],[233,-334]]],["building","",8,[[508,-71],[509,-114],[520,-113],[520,-118],[505,-118],[503,-71],[508,-71]]],["building","",8,[[506,312],[506,310],[485,309],[485,311],[506,312]]],["building","",8,[[416,-251],[416,-255],[457,-254],[484,-252],[489,-247],[486,-252],[480,-254],[411,-256],[410,-218],[404,-218],[404,-195],[413,-195],[413,-187],[456,-186],[456,-188],[415,-188],[416,-251]]],["building","",8,[[407,-287],[422,-287],[422,-291],[426,-291],[426,-309],[423,-309],[423,-313],[408,-313],[407,-287]]],["building","",8,[[360,304],[373,304],[373,302],[367,302],[367,299],[362,299],[364,233],[368,233],[368,229],[374,230],[374,223],[400,223],[400,230],[415,230],[415,227],[412,222],[409,220],[368,219],[363,223],[361,233],[360,304]]],["building","",8,[[404,302],[399,302],[399,308],[385,309],[404,310],[404,302]]],["building","",8,[[385,-81],[372,-81],[371,-89],[371,-78],[385,-78],[385,-81]]],["building","",8,[[270,-340],[267,-342],[266,-346],[269,-349],[273,-350],[276,-346],[277,-350],[306,-348],[306,-351],[372,-349],[371,-337],[373,-329],[373,-350],[359,-350],[359,-356],[265,-359],[264,-351],[259,-346],[262,-340],[283,-336],[298,-327],[295,-331],[282,-339],[275,-341],[270,-340]]],["building","",8,[[266,-215],[273,-215],[273,-230],[266,-230],[266,-215]]],["building","",8,[[224,-198],[227,-200],[227,-232],[224,-234],[222,-234],[226,-232],[224,-198]]],["building","",8,[[101,-124],[93,-127],[87,-124],[86,-118],[87,-113],[95,-110],[101,-113],[103,-118],[101,-124]]],["building","",8,[[90,243],[90,271],[100,271],[100,239],[74,239],[74,243],[75,243],[90,243]]],["building","",8,[[99,309],[99,278],[89,278],[88,305],[82,305],[81,309],[99,309]]],["building","",8,[[49,495],[27,494],[31,498],[49,499],[49,495]]],["building","",8,[[-17,322],[-57,360],[-53,362],[-13,324],[-13,307],[0,307],[0,302],[-6,302],[-5,241],[9,242],[9,237],[-15,236],[-17,322]]],["building","",8,[[-103,327],[-105,331],[-55,358],[-52,355],[-103,327]]],["building","",8,[[183,-417],[219,-415],[222,-420],[183,-420],[183,-417]]],["building","",8,[[87,497],[86,492],[82,488],[78,488],[78,490],[60,490],[60,499],[87,499],[87,497]]],["building","",8,[[27,494],[22,489],[6,489],[1,493],[27,494]]],["building","",8,[[-21,493],[-21,497],[-3,498],[1,493],[-21,493]]],["building","",8,[[-57,488],[-59,496],[-32,497],[-32,488],[-50,487],[-50,485],[-54,485],[-57,488]]],["building","",8,[[-65,486],[-59,486],[-56,483],[-56,478],[-67,478],[-67,487],[-65,486]]],["building","",8,[[-74,473],[-67,473],[-67,464],[-74,464],[-74,473]]],["building","",8,[[-67,459],[-58,459],[-58,442],[-66,442],[-67,459]]],["building","",8,[[-73,437],[-66,437],[-66,427],[-73,427],[-73,437]]],["building","",8,[[-57,417],[-66,412],[-66,421],[-57,422],[-57,417]]],["building","",8,[[88,445],[87,462],[104,463],[104,458],[97,457],[97,446],[88,445]]],["building","",8,[[104,440],[104,431],[97,431],[97,440],[104,440]]],["building","",8,[[103,477],[104,467],[97,467],[96,477],[103,477]]],["building","",8,[[85,482],[85,486],[88,490],[96,491],[96,482],[85,482]]],["building","",8,[[89,410],[88,425],[97,425],[98,411],[89,410]]],["building","",8,[[105,405],[105,395],[98,395],[98,405],[105,405]]],["building","",8,[[106,359],[99,359],[99,368],[106,368],[106,359]]],["building","",8,[[90,373],[89,390],[98,390],[99,373],[90,373]]],["building","",8,[[99,338],[91,337],[90,354],[99,354],[99,338]]],["building","",8,[[107,324],[100,323],[99,332],[106,332],[107,324]]],["building","",8,[[186,127],[194,127],[194,120],[187,119],[186,127]]],["building","",8,[[193,111],[194,67],[187,67],[186,111],[193,111]]],["building","",8,[[179,111],[179,119],[187,119],[186,111],[179,111]]],["building","",8,[[229,128],[222,127],[222,135],[229,135],[229,128]]],["building","",8,[[170,58],[170,67],[180,67],[180,60],[170,58]]],["building","",8,[[172,-28],[171,-20],[182,-21],[182,-28],[172,-28]]],["building","",8,[[291,-19],[302,-17],[302,-26],[292,-26],[291,-19]]],["building","",8,[[297,62],[290,62],[290,69],[301,69],[301,61],[297,62]]],["building","",8,[[226,-87],[233,-87],[233,-94],[226,-94],[226,-87]]],["building","",8,[[198,-80],[198,-88],[191,-88],[190,-80],[198,-80]]],["building","",8,[[190,-76],[190,-80],[183,-80],[183,-72],[190,-72],[190,-76]]],["building","",8,[[189,-28],[196,-28],[197,-71],[190,-72],[189,-28]]],["building","",8,[[149,450],[167,451],[168,444],[142,443],[141,458],[104,458],[104,463],[107,464],[107,468],[112,469],[112,464],[149,465],[149,450]]],["building","",8,[[190,340],[190,351],[197,352],[198,333],[150,332],[150,312],[99,313],[99,317],[143,319],[143,339],[190,340]]],["building","",8,[[269,341],[356,344],[356,340],[368,341],[368,337],[356,336],[357,307],[373,307],[373,304],[357,304],[357,300],[350,300],[349,335],[262,334],[262,353],[269,353],[269,341]]],["building","",8,[[513,328],[505,329],[505,327],[493,327],[467,335],[467,348],[437,347],[437,313],[441,310],[461,311],[462,307],[449,308],[449,306],[418,303],[404,306],[404,310],[401,309],[404,313],[411,315],[432,314],[432,352],[468,353],[469,340],[471,338],[492,332],[519,332],[520,335],[520,328],[513,328]]],["building","",8,[[487,226],[484,180],[488,176],[483,176],[478,169],[469,163],[469,168],[479,176],[483,226],[487,226]]],["building","",8,[[467,250],[467,255],[482,255],[482,250],[467,250]]],["building","",8,[[519,17],[516,12],[513,20],[510,36],[501,36],[501,47],[505,47],[505,39],[516,39],[516,36],[514,36],[516,21],[520,21],[520,17],[519,17]]],["building","",8,[[502,-16],[502,-20],[487,-16],[487,-13],[502,-16]]],["building","",8,[[470,4],[466,3],[466,55],[470,56],[470,4]]],["building","",8,[[470,72],[486,72],[486,70],[470,70],[470,72]]],["building","",8,[[488,-250],[490,-246],[490,-270],[485,-271],[484,-252],[488,-250]]],["building","",8,[[456,-186],[487,-186],[485,-123],[489,-123],[490,-197],[506,-197],[506,-202],[490,-203],[490,-196],[483,-189],[456,-189],[456,-186]]],["building","",8,[[505,-107],[505,-110],[489,-112],[489,-109],[505,-107]]],["building","",9,[[-178,59],[-167,59],[-167,46],[-178,46],[-178,59]]],["building","",9,[[-232,54],[-230,54],[-230,60],[-224,60],[-224,54],[-213,55],[-213,60],[-204,58],[-204,56],[-198,56],[-198,61],[-194,61],[-194,59],[-187,59],[-187,44],[-196,44],[-196,50],[-199,50],[-199,44],[-211,43],[-211,50],[-215,50],[-215,43],[-230,43],[-232,54]]],["building","",9,[[-332,77],[-314,78],[-314,68],[-331,67],[-332,77]]],["building","",11,[[516,-190],[516,-185],[520,-186],[520,-255],[507,-255],[506,-196],[510,-196],[516,-190]]],["building","",11,[[517,-36],[517,-23],[514,-24],[514,-21],[507,-21],[508,-71],[503,-71],[502,5],[509,6],[520,17],[520,-36],[517,-36]]],["building","",11,[[483,-189],[490,-196],[492,-241],[489,-247],[484,-252],[457,-253],[456,-189],[483,-189]]],["building","",11,[[487,0],[489,-123],[485,-123],[482,4],[487,0]]],["building","",11,[[455,302],[462,303],[462,307],[466,307],[468,221],[463,221],[463,226],[454,225],[453,223],[430,223],[429,301],[449,301],[449,308],[456,308],[455,302]]],["building","",11,[[446,5],[465,6],[465,4],[446,4],[446,5]]],["building","",11,[[420,-97],[421,-116],[418,-116],[418,-97],[420,-97]]],["building","",11,[[418,-133],[418,-136],[375,-137],[375,-134],[418,-133]]],["building","",11,[[409,-80],[393,-81],[411,-77],[413,-80],[409,-80]]],["building","",11,[[215,-199],[188,-199],[188,-197],[215,-196],[215,-199]]],["building","",11,[[90,271],[90,243],[75,243],[75,248],[83,249],[82,271],[90,271]]],["building","",11,[[89,278],[99,278],[100,271],[90,271],[89,278]]],["building","",11,[[82,278],[82,305],[88,305],[89,278],[82,278]]],["building","",11,[[1,247],[9,246],[9,242],[-5,241],[-6,302],[0,302],[1,247]]],["building","",11,[[-60,362],[-52,367],[-8,325],[-8,307],[-13,307],[-13,324],[-53,362],[-57,360],[-60,362]]],["building","",11,[[-55,358],[-68,351],[-66,358],[-59,362],[-55,358]]],["building","",11,[[-66,406],[-86,394],[-93,397],[-66,412],[-66,406]]],["building","",11,[[-192,478],[-192,463],[-197,463],[-202,467],[-202,478],[-197,482],[-189,483],[-192,478]]],["building","",11,[[-335,-302],[-322,-303],[-322,-314],[-337,-314],[-337,-318],[-360,-319],[-360,-303],[-335,-302]]],["building","",11,[[74,-339],[78,-339],[78,-334],[83,-334],[82,-330],[113,-329],[113,-333],[117,-333],[117,-338],[122,-338],[122,-364],[74,-365],[74,-339]]],["building","",11,[[85,486],[85,489],[82,488],[86,492],[86,497],[93,497],[93,490],[88,490],[85,486]]],["building","",11,[[60,495],[49,495],[49,499],[60,499],[60,495]]],["building","",11,[[6,484],[6,489],[22,489],[22,485],[6,484]]],["building","",11,[[-21,497],[-21,493],[-32,492],[-32,497],[-21,497]]],["building","",11,[[-57,488],[-54,485],[-56,483],[-59,486],[-65,486],[-65,493],[-57,494],[-57,488]]],["building","",11,[[-66,406],[-66,412],[-57,417],[-57,412],[-66,406]]],["building","",11,[[-74,473],[-74,478],[-67,478],[-67,473],[-74,473]]],["building","",11,[[-67,459],[-74,458],[-74,464],[-67,464],[-67,459]]],["building","",11,[[-66,437],[-73,437],[-73,442],[-66,442],[-66,437]]],["building","",11,[[-66,427],[-66,421],[-73,421],[-73,427],[-66,427]]],["building","",11,[[104,431],[104,425],[97,425],[97,431],[104,431]]],["building","",11,[[104,440],[97,440],[97,446],[104,446],[104,440]]],["building","",11,[[104,463],[97,463],[97,467],[104,467],[104,463]]],["building","",11,[[96,477],[96,482],[103,482],[103,477],[96,477]]],["building","",11,[[105,405],[98,405],[98,411],[105,411],[105,405]]],["building","",11,[[105,395],[105,390],[98,390],[98,395],[105,395]]],["building","",11,[[106,368],[99,368],[99,373],[106,374],[106,368]]],["building","",11,[[106,359],[106,354],[99,354],[99,359],[106,359]]],["building","",11,[[89,323],[90,318],[11,316],[11,325],[81,326],[81,353],[90,354],[91,337],[89,337],[89,332],[99,332],[100,323],[89,323]]],["building","",11,[[107,324],[107,318],[100,318],[100,323],[107,324]]],["building","",11,[[99,338],[106,338],[106,332],[99,332],[99,338]]],["building","",11,[[291,3],[290,40],[297,40],[298,3],[291,3]]],["building","",11,[[501,47],[501,50],[493,50],[486,57],[484,176],[488,176],[489,165],[489,109],[506,108],[506,105],[514,106],[514,109],[520,109],[520,47],[501,47]]],["building","",11,[[447,-47],[446,-22],[439,-22],[439,-3],[445,-3],[445,-5],[446,-3],[455,-3],[457,-5],[456,-2],[465,-2],[465,-5],[467,-5],[466,3],[482,5],[483,-29],[476,-29],[476,-46],[483,-46],[483,-52],[440,-53],[439,-47],[447,-47]]],["building","",11,[[434,181],[464,181],[464,173],[469,173],[470,56],[468,56],[467,138],[435,137],[434,181]]],["building","",12,[[348,-276],[348,-288],[345,-289],[321,-289],[321,-291],[304,-291],[295,-284],[275,-279],[348,-276]]],["building","",12,[[-151,132],[-139,136],[-139,134],[-131,133],[-128,128],[-128,124],[-151,123],[-151,132]]],["building","",12,[[-199,50],[-196,50],[-196,44],[-199,44],[-199,50]]],["building","",12,[[-215,50],[-211,50],[-211,43],[-215,43],[-215,50]]],["building","",12,[[275,-279],[268,-279],[268,-275],[349,-273],[349,-276],[275,-279]]],["building","",15,[[486,242],[487,228],[508,228],[508,226],[520,228],[520,226],[483,226],[481,311],[485,311],[486,242]]],["building","",15,[[507,-62],[520,-62],[520,-81],[508,-80],[510,-103],[508,-103],[507,-62]]],["building","",15,[[476,-29],[483,-29],[484,-46],[476,-46],[476,-29]]],["building","",15,[[467,-5],[465,-5],[465,-2],[456,-2],[457,-5],[455,-3],[446,-3],[446,-5],[445,-3],[439,-3],[439,-5],[438,4],[466,4],[467,-5]]],["building","",15,[[446,-22],[447,-47],[439,-47],[439,-22],[446,-22]]],["building","",15,[[446,253],[441,253],[441,272],[446,272],[446,253]]],["building","",15,[[443,55],[443,49],[438,49],[438,55],[443,55]]],["building","",15,[[436,243],[435,227],[431,227],[431,243],[436,243]]],["building","",15,[[434,297],[435,280],[430,280],[430,297],[434,297]]],["building","",15,[[415,230],[406,230],[404,296],[414,296],[415,230]]],["building","",15,[[89,278],[90,271],[82,271],[82,278],[89,278]]],["building","",15,[[-66,406],[-65,386],[9,316],[90,318],[90,309],[81,309],[82,287],[63,306],[19,305],[0,286],[0,307],[-8,307],[-8,325],[-52,367],[-60,362],[-74,375],[-59,362],[-66,358],[-86,394],[-66,406]]],["building","",15,[[71,243],[71,253],[75,252],[75,243],[71,243]]],["building","",15,[[62,270],[65,226],[22,225],[22,269],[62,270]]],["building","",15,[[55,-298],[56,-318],[45,-318],[44,-299],[55,-298]]],["building","",15,[[52,-295],[44,-295],[43,-283],[51,-283],[52,-295]]],["building","",15,[[10,250],[14,251],[14,242],[9,242],[10,250]]],["building","",15,[[-39,-51],[-32,-41],[-25,-37],[-16,-37],[-8,-40],[-4,-44],[0,-58],[-4,-58],[-4,-57],[-36,-57],[-36,-59],[-39,-59],[-39,-51]]],["building","",15,[[-108,497],[-110,492],[-117,492],[-119,497],[-108,497]]],["building","",15,[[-140,118],[-124,120],[-124,114],[-120,115],[-119,114],[-119,108],[-137,108],[-137,115],[-140,115],[-140,118]]],["building","",15,[[-144,416],[-146,416],[-144,419],[-126,419],[-125,416],[-144,416]]],["building","",15,[[-128,497],[-126,497],[-128,495],[-146,494],[-147,496],[-128,497]]],["building","",15,[[-238,-208],[-211,-207],[-209,-201],[-179,-200],[-177,-206],[-150,-205],[-140,-202],[-143,-212],[-140,-301],[-137,-311],[-146,-308],[-235,-311],[-245,-315],[-242,-305],[-245,-215],[-249,-205],[-238,-208]]],["building","",15,[[-180,119],[-167,120],[-167,117],[-165,118],[-165,114],[-163,114],[-163,119],[-141,120],[-141,109],[-150,108],[-150,110],[-153,110],[-153,109],[-163,108],[-163,110],[-165,109],[-165,105],[-180,105],[-180,119]]],["building","",15,[[-155,496],[-156,491],[-164,491],[-165,496],[-155,496]]],["building","",15,[[-174,483],[-174,480],[-182,480],[-184,478],[-183,450],[-187,450],[-192,454],[-192,478],[-189,483],[-174,483]]],["building","",15,[[-185,123],[-185,127],[-184,127],[-184,138],[-179,138],[-179,123],[-185,123]]],["building","",15,[[-223,107],[-223,103],[-226,103],[-226,106],[-236,106],[-236,117],[-187,118],[-187,107],[-199,107],[-198,104],[-201,104],[-201,106],[-223,107]]],["building","",15,[[-193,121],[-193,129],[-188,129],[-188,122],[-193,121]]],["building","",15,[[-233,145],[-234,156],[-200,157],[-201,145],[-233,145]]],["building","",15,[[-189,157],[-189,146],[-193,144],[-200,146],[-200,157],[-189,157]]],["building","",15,[[-234,167],[-226,168],[-226,172],[-223,172],[-223,168],[-213,170],[-213,168],[-202,170],[-189,169],[-189,160],[-234,158],[-234,167]]],["building","",15,[[-209,96],[-202,96],[-202,94],[-200,94],[-200,96],[-192,96],[-192,84],[-209,83],[-209,96]]],["building","",15,[[-229,129],[-210,130],[-210,120],[-229,120],[-229,129]]],["building","",15,[[-231,95],[-221,95],[-221,93],[-219,93],[-219,95],[-210,96],[-210,83],[-225,84],[-231,82],[-231,95]]],["building","",15,[[-237,71],[-255,69],[-271,70],[-271,81],[-227,82],[-227,71],[-237,71]]],["building","",15,[[-236,128],[-236,133],[-231,131],[-230,120],[-236,120],[-236,128]]],["building","",15,[[-253,91],[-243,91],[-243,86],[-240,86],[-240,91],[-231,92],[-231,82],[-253,82],[-253,91]]],["building","",15,[[-259,105],[-260,117],[-237,117],[-237,106],[-259,105]]],["building","",15,[[-262,155],[-237,156],[-237,144],[-262,143],[-262,155]]],["building","",15,[[-270,166],[-262,166],[-262,170],[-259,170],[-259,166],[-251,167],[-251,170],[-249,170],[-249,167],[-240,167],[-240,171],[-237,171],[-237,159],[-270,157],[-270,166]]],["building","",15,[[-260,129],[-256,130],[-256,133],[-253,133],[-253,130],[-250,130],[-250,118],[-260,118],[-260,129]]],["building","",15,[[-322,114],[-322,102],[-360,100],[-360,112],[-322,114]]],["building","",15,[[-324,-249],[-322,-302],[-334,-302],[-336,-255],[-340,-254],[-342,-252],[-338,-249],[-324,-249]]],["building","",15,[[-323,129],[-323,116],[-360,116],[-360,129],[-323,129]]],["building","",15,[[-337,-314],[-325,-314],[-323,-375],[-332,-375],[-332,-377],[-335,-377],[-335,-375],[-337,-314]]],["building","",15,[[-360,-234],[-360,-221],[-325,-220],[-324,-233],[-327,-233],[-329,-236],[-333,-236],[-334,-233],[-360,-234]]],["building","",15,[[-345,399],[-328,398],[-328,386],[-360,388],[-360,400],[-345,399]]],["building","",15,[[-329,167],[-329,154],[-360,153],[-360,166],[-329,167]]],["building","",15,[[-332,77],[-331,67],[-360,65],[-360,77],[-332,77]]],["building","",15,[[-350,426],[-334,426],[-334,415],[-360,414],[-360,426],[-350,426]]],["building","",15,[[-335,-285],[-353,-285],[-353,-272],[-336,-272],[-335,-285]]],["building","",15,[[-358,-271],[-354,-273],[-356,-284],[-353,-288],[-360,-294],[-360,-269],[-358,-271]]],["building","",15,[[-356,91],[-355,79],[-360,79],[-360,91],[-356,91]]],["building","",15,[[22,489],[27,494],[40,494],[40,488],[51,489],[51,495],[60,495],[60,490],[78,490],[78,488],[77,488],[77,483],[73,479],[69,479],[69,481],[51,481],[51,485],[22,485],[22,489]]],["building","",15,[[-66,406],[-57,412],[-57,422],[-48,422],[-48,411],[-66,401],[-66,406]]],["building","",15,[[-56,477],[-50,477],[-47,474],[-47,470],[-49,470],[-48,443],[-58,442],[-57,464],[-67,464],[-67,473],[-57,473],[-57,478],[-56,477]]],["building","",15,[[-57,428],[-66,427],[-66,437],[-57,437],[-57,428]]],["building","",15,[[-22,484],[-22,479],[-40,479],[-40,476],[-45,476],[-48,479],[-50,487],[-32,488],[-32,492],[-22,493],[-22,487],[-12,487],[-12,493],[1,493],[6,489],[6,484],[-22,484]]],["building","",15,[[22,476],[6,475],[6,484],[22,485],[22,476]]],["building","",15,[[89,410],[80,410],[79,425],[88,425],[89,410]]],["building","",15,[[97,431],[88,431],[88,440],[97,440],[97,431]]],["building","",15,[[86,477],[96,477],[97,467],[86,467],[88,445],[79,445],[78,473],[76,472],[76,477],[79,480],[85,482],[86,477]]],["building","",15,[[98,405],[98,395],[89,395],[89,404],[98,405]]],["building","",15,[[90,373],[80,373],[80,390],[89,390],[90,373]]],["building","",15,[[99,368],[99,359],[90,359],[90,368],[99,368]]],["building","",15,[[11,325],[11,334],[72,335],[72,353],[81,353],[81,326],[11,325]]],["building","",15,[[265,3],[265,7],[250,6],[250,35],[265,35],[265,39],[278,40],[279,3],[265,3]]],["building","",15,[[193,111],[186,111],[187,119],[194,120],[194,127],[222,127],[223,68],[194,67],[193,111]]],["building","",15,[[185,31],[171,30],[171,38],[185,38],[185,31]]],["building","",15,[[172,1],[171,8],[185,8],[186,1],[172,1]]],["building","",15,[[226,-87],[198,-88],[198,-80],[190,-80],[190,-72],[197,-71],[196,-28],[225,-28],[226,-87]]],["building","",15,[[520,-236],[514,-233],[514,-207],[519,-204],[520,-205],[520,-236]]],["building","",15,[[65,-369],[42,-370],[41,-334],[64,-333],[65,-369]]],["building","",15,[[516,56],[516,49],[506,48],[506,56],[516,56]]],["building","",15,[[496,67],[490,67],[489,102],[495,102],[496,67]]],["building","",17,[[275,-341],[286,-337],[298,-327],[295,-317],[297,-307],[285,-297],[272,-292],[258,-291],[246,-294],[238,-284],[256,-279],[275,-279],[291,-282],[304,-291],[301,-291],[302,-349],[277,-350],[277,-346],[276,-346],[276,-344],[275,-341]]],["building","",17,[[276,-347],[273,-350],[269,-349],[266,-346],[267,-342],[270,-340],[274,-341],[276,-344],[276,-347]]],["building","",18,[[-71,121],[-51,84],[-72,73],[-78,84],[-70,88],[-84,113],[-71,121]]],["building","",18,[[-138,231],[-131,231],[-121,216],[-124,208],[-156,191],[-169,214],[-138,231]]],["building","",18,[[-140,115],[-137,115],[-137,107],[-140,107],[-140,115]]],["building","",18,[[-173,126],[-173,124],[-179,123],[-179,138],[-177,138],[-176,135],[-171,135],[-171,126],[-173,126]]],["building","",18,[[-243,94],[-240,94],[-240,86],[-243,86],[-243,94]]],["building","",19,[[507,-21],[514,-21],[514,-24],[517,-23],[517,-36],[520,-36],[520,-62],[507,-62],[507,-21]]],["building","",19,[[512,235],[507,235],[508,228],[493,228],[493,242],[496,242],[496,247],[486,247],[486,259],[495,260],[495,264],[486,264],[486,273],[495,273],[495,278],[486,278],[486,291],[495,291],[495,295],[485,295],[485,309],[506,310],[506,302],[510,303],[510,310],[520,310],[520,228],[512,228],[512,235]]],["building","",19,[[463,220],[455,221],[453,225],[463,226],[463,220]]],["building","",19,[[462,303],[455,302],[455,307],[462,307],[462,303]]],["building","",19,[[461,353],[432,352],[433,342],[360,341],[358,342],[357,391],[369,391],[369,383],[362,383],[363,346],[427,347],[427,390],[431,390],[431,379],[460,379],[461,353]]],["building","",19,[[94,-284],[112,-314],[111,-317],[98,-318],[85,-296],[90,-284],[94,-284]]],["building","",19,[[83,-302],[92,-317],[57,-318],[56,-298],[79,-298],[79,-305],[83,-302]]],["building","",19,[[62,270],[22,269],[22,276],[30,285],[37,285],[38,281],[46,281],[46,285],[53,285],[61,277],[62,270]]],["building","",19,[[13,-285],[13,-293],[11,-293],[11,-301],[-7,-302],[-7,-296],[-18,-297],[-18,-286],[13,-285]]],["building","",19,[[-10,340],[-10,333],[-46,368],[-40,368],[-10,340]]],["building","",19,[[-174,494],[-173,496],[-165,496],[-164,491],[-156,491],[-155,496],[-147,496],[-146,494],[-128,495],[-126,497],[-119,497],[-117,492],[-110,492],[-108,497],[-101,497],[-99,491],[-101,492],[-108,492],[-110,486],[-117,486],[-119,492],[-126,491],[-127,489],[-155,491],[-156,485],[-164,485],[-165,491],[-173,491],[-174,489],[-174,494]]],["building","",19,[[-153,421],[-146,421],[-144,424],[-126,424],[-125,422],[-117,422],[-116,427],[-107,428],[-108,423],[-116,423],[-116,418],[-117,416],[-125,416],[-126,419],[-144,419],[-146,416],[-153,416],[-154,417],[-154,421],[-162,421],[-164,426],[-155,427],[-153,421]]],["building","",19,[[-322,-243],[-322,-247],[-325,-248],[-328,-247],[-328,-243],[-325,-241],[-322,-243]]],["building","",19,[[85,480],[79,480],[76,477],[76,479],[73,479],[77,483],[77,488],[85,489],[85,480]]],["building","",19,[[51,489],[40,488],[40,494],[51,495],[51,489]]],["building","",19,[[-12,493],[-12,487],[-22,487],[-22,493],[-12,493]]],["building","",19,[[-48,485],[-48,479],[-45,476],[-47,476],[-47,474],[-50,477],[-56,477],[-56,485],[-48,485]]],["building","",19,[[-67,478],[-57,478],[-57,473],[-67,473],[-67,478]]],["building","",19,[[-67,459],[-67,464],[-57,464],[-56,459],[-67,459]]],["building","",19,[[-57,437],[-66,437],[-66,442],[-58,442],[-57,437]]],["building","",19,[[-66,421],[-66,427],[-57,428],[-57,422],[-66,421]]],["building","",19,[[6,469],[6,475],[22,476],[22,470],[6,469]]],["building","",19,[[97,431],[97,425],[88,425],[88,431],[97,431]]],["building","",19,[[97,440],[88,440],[88,445],[97,446],[97,440]]],["building","",19,[[96,477],[86,477],[86,482],[96,482],[96,477]]],["building","",19,[[97,463],[86,462],[86,467],[97,467],[97,463]]],["building","",19,[[98,405],[89,404],[89,410],[98,411],[98,405]]],["building","",19,[[89,390],[89,395],[98,395],[98,390],[89,390]]],["building","",19,[[99,368],[90,368],[90,373],[99,373],[99,368]]],["building","",19,[[90,354],[90,359],[99,359],[99,354],[90,354]]],["building","",19,[[90,318],[89,323],[100,323],[100,318],[90,318]]],["building","",19,[[99,332],[89,332],[89,337],[99,338],[99,332]]],["building","",19,[[278,40],[290,40],[291,3],[279,3],[278,40]]],["building","",19,[[250,2],[250,6],[265,7],[265,3],[250,2]]],["building","",19,[[265,39],[265,35],[250,35],[250,39],[265,39]]],["building","",19,[[202,1],[186,1],[185,8],[171,8],[172,1],[157,1],[156,38],[171,38],[171,30],[185,31],[185,38],[201,38],[201,44],[222,45],[222,-4],[202,-4],[202,1]]],["building","",19,[[518,-321],[507,-326],[481,-331],[453,-330],[435,-325],[434,-285],[448,-280],[470,-277],[492,-278],[510,-282],[520,-287],[520,-320],[518,-321]]],["building","",19,[[460,379],[468,380],[468,353],[461,353],[460,379]]],["building","",20,[[66,-236],[67,-237],[67,-240],[69,-240],[69,-243],[71,-243],[72,-251],[68,-251],[68,-243],[64,-243],[64,-240],[57,-240],[57,-236],[66,-236]]],["building","",20,[[23,-238],[27,-238],[27,-241],[18,-241],[23,-238]]],["building","",20,[[53,-237],[53,-240],[31,-241],[31,-238],[53,-237]]],["building","",21,[[-208,72],[-216,71],[-216,74],[-221,74],[-221,71],[-231,71],[-231,80],[-190,81],[-190,69],[-197,69],[-197,74],[-202,74],[-202,71],[-204,71],[-204,73],[-208,72]]],["building","",21,[[-202,130],[-202,127],[-200,130],[-193,130],[-193,121],[-210,120],[-210,130],[-202,130]]],["building","",21,[[-249,129],[-244,130],[-237,129],[-237,120],[-249,119],[-249,129]]],["building","",21,[[-266,94],[-261,95],[-261,91],[-258,91],[-258,95],[-253,94],[-253,84],[-266,83],[-266,94]]],["building","",21,[[-290,129],[-286,133],[-261,133],[-261,119],[-264,119],[-264,102],[-286,101],[-290,104],[-290,129]]],["building","",21,[[-271,143],[-271,141],[-286,140],[-286,142],[-289,142],[-290,153],[-284,154],[-284,157],[-290,159],[-290,166],[-286,167],[-286,168],[-274,168],[-272,158],[-276,158],[-276,154],[-267,155],[-266,143],[-271,143]]],["building","",21,[[-292,92],[-282,92],[-282,88],[-280,88],[-280,92],[-268,93],[-267,83],[-292,82],[-292,92]]],["building","",21,[[-316,93],[-307,93],[-306,69],[-313,69],[-316,93]]],["building","",21,[[-322,115],[-307,115],[-307,102],[-322,102],[-322,115]]],["building","",21,[[-323,129],[-307,130],[-307,117],[-322,117],[-323,129]]],["building","",21,[[-327,168],[-310,168],[-310,155],[-327,154],[-327,168]]],["building","",21,[[-327,151],[-311,152],[-311,140],[-327,139],[-327,151]]],["building","",21,[[-329,152],[-328,139],[-360,138],[-360,151],[-329,152]]],["building","",22,[[514,106],[506,105],[506,108],[514,109],[514,106]]],["building","",22,[[512,227],[508,226],[507,235],[512,235],[512,227]]],["building","",22,[[510,303],[506,302],[506,312],[510,312],[510,303]]],["building","",22,[[486,242],[486,247],[496,247],[496,242],[486,242]]],["building","",22,[[486,273],[486,278],[495,278],[495,273],[486,273]]],["building","",22,[[486,259],[486,264],[495,264],[495,260],[486,259]]],["building","",22,[[486,291],[485,295],[495,295],[495,291],[486,291]]],["building","",22,[[398,302],[398,307],[385,307],[385,308],[399,308],[398,302]]],["building","",22,[[31,-284],[31,-300],[27,-300],[27,-303],[31,-303],[31,-319],[7,-319],[8,-312],[10,-312],[10,-305],[12,-305],[13,-296],[15,-296],[15,-285],[31,-284]]],["building","",22,[[-40,368],[-34,369],[-10,346],[-10,340],[-40,368]]],["building","",22,[[-155,491],[-127,489],[-126,491],[-119,492],[-117,486],[-110,486],[-108,492],[-101,492],[-99,491],[-99,485],[-101,487],[-108,486],[-110,482],[-117,481],[-119,486],[-126,486],[-127,484],[-154,485],[-156,480],[-164,480],[-165,485],[-172,485],[-174,484],[-173,491],[-165,491],[-164,485],[-156,485],[-155,491]]],["building","",22,[[-155,427],[-168,426],[-170,432],[-155,432],[-153,427],[-146,427],[-144,430],[-126,430],[-125,427],[-118,427],[-116,433],[-101,433],[-103,428],[-116,427],[-117,422],[-125,422],[-126,424],[-144,424],[-146,421],[-153,421],[-155,427]]],["building","",22,[[-176,480],[-178,478],[-177,438],[-178,438],[-183,442],[-184,478],[-182,480],[-176,480]]],["building","",22,[[32,485],[32,479],[42,479],[42,485],[51,485],[51,481],[69,481],[68,473],[65,470],[60,470],[60,472],[42,472],[42,476],[22,476],[22,485],[32,485]]],["building","",22,[[-57,428],[-57,437],[-48,437],[-48,428],[-57,428]]],["building","",22,[[-49,470],[-41,469],[-38,465],[-37,461],[-40,460],[-39,443],[-48,443],[-49,470]]],["building","",22,[[-39,471],[-40,479],[-22,479],[-22,484],[-13,484],[-13,478],[-3,478],[-3,484],[6,484],[6,475],[-13,474],[-13,470],[-31,470],[-31,467],[-35,467],[-39,471]]],["building","",22,[[22,470],[23,467],[6,466],[6,469],[22,470]]],["building","",22,[[-48,422],[-39,422],[-39,407],[-47,407],[-47,389],[-65,388],[-66,401],[-48,411],[-48,422]]],["building","",22,[[80,373],[72,373],[71,390],[80,390],[80,373]]],["building","",22,[[78,473],[79,445],[70,445],[70,463],[67,463],[67,467],[70,471],[78,473]]],["building","",22,[[88,440],[88,431],[79,431],[79,440],[88,440]]],["building","",22,[[80,410],[71,410],[71,425],[79,425],[80,410]]],["building","",22,[[89,395],[80,395],[80,404],[89,404],[89,395]]],["building","",22,[[90,359],[81,359],[81,368],[90,368],[90,359]]],["building","",22,[[489,109],[488,184],[490,184],[492,109],[489,109]]],["building","",23,[[27,-241],[27,-236],[31,-236],[31,-241],[53,-240],[53,-235],[57,-235],[57,-240],[64,-240],[64,-243],[68,-243],[68,-251],[24,-251],[22,-247],[20,-247],[20,-243],[18,-243],[18,-241],[27,-241]]],["building","",24,[[-286,122],[-276,122],[-276,114],[-286,114],[-286,122]]],["building","",24,[[-221,74],[-216,74],[-216,69],[-221,69],[-221,74]]],["building","",24,[[-202,74],[-197,74],[-197,68],[-202,68],[-202,74]]],["building","",24,[[-283,159],[-276,159],[-276,153],[-283,153],[-283,159]]],["building","",25,[[231,463],[230,480],[253,481],[253,479],[272,479],[272,482],[295,482],[296,417],[279,417],[279,392],[252,392],[251,421],[271,420],[271,422],[285,423],[285,425],[289,424],[288,428],[291,428],[291,457],[290,457],[290,471],[286,471],[288,473],[287,474],[284,473],[284,476],[270,477],[241,476],[242,472],[238,474],[237,473],[239,470],[236,470],[236,456],[235,456],[237,436],[207,435],[206,463],[231,463]]],["building","",26,[[42,479],[32,479],[32,485],[42,485],[42,479]]],["building","",26,[[-3,478],[-13,478],[-13,484],[-3,484],[-3,478]]],["building","",26,[[-48,422],[-57,422],[-57,428],[-48,428],[-48,422]]],["building","",26,[[-57,437],[-58,442],[-48,443],[-48,437],[-57,437]]],["building","",26,[[-35,467],[-38,467],[-38,465],[-41,469],[-47,469],[-47,476],[-39,476],[-39,471],[-35,467]]],["building","",26,[[70,395],[72,373],[61,373],[62,353],[72,353],[72,335],[11,334],[11,327],[1,336],[-10,335],[-11,359],[-21,369],[-45,368],[-45,380],[-54,388],[-47,389],[-47,387],[-28,387],[-28,392],[-47,392],[-47,401],[-28,401],[-28,407],[-39,407],[-38,428],[-48,428],[-48,437],[-38,437],[-40,460],[-29,460],[-31,470],[-13,470],[-13,474],[-4,475],[-4,469],[6,469],[6,466],[23,467],[22,470],[33,470],[33,476],[42,476],[42,472],[60,472],[59,462],[70,463],[70,445],[68,445],[68,440],[79,440],[79,431],[69,431],[71,410],[69,410],[70,404],[80,404],[80,395],[70,395]]],["building","",26,[[72,359],[72,367],[81,368],[81,359],[72,359]]],["building","",26,[[80,373],[90,373],[90,368],[81,368],[80,373]]],["building","",26,[[76,479],[76,471],[70,471],[67,467],[67,470],[65,470],[68,473],[68,479],[76,479]]],["building","",26,[[88,431],[88,425],[79,425],[79,431],[88,431]]],["building","",26,[[79,445],[88,445],[88,440],[79,440],[79,445]]],["building","",26,[[80,410],[89,410],[89,404],[80,404],[80,410]]],["building","",26,[[89,395],[89,390],[80,390],[80,395],[89,395]]],["building","",26,[[90,359],[90,354],[81,353],[81,359],[90,359]]],["building","",26,[[369,397],[427,398],[427,384],[369,383],[369,397]]],["building","",26,[[400,230],[400,223],[374,223],[374,230],[400,230]]],["building","",26,[[373,302],[373,309],[385,309],[385,307],[398,307],[398,302],[373,302]]],["building","",26,[[75,-259],[75,-263],[78,-263],[79,-266],[79,-272],[24,-273],[27,-260],[75,-259]]],["building","",26,[[64,-333],[65,-369],[42,-370],[41,-339],[49,-339],[48,-334],[64,-333]]],["building","",26,[[-34,369],[-27,369],[-10,352],[-10,346],[-34,369]]],["building","",26,[[-174,476],[-172,474],[-165,474],[-164,480],[-156,480],[-156,476],[-154,475],[-147,475],[-145,477],[-146,484],[-127,484],[-127,477],[-118,476],[-117,481],[-112,482],[-113,480],[-112,434],[-111,433],[-116,433],[-118,438],[-125,438],[-126,430],[-144,430],[-146,438],[-153,438],[-155,432],[-174,432],[-177,434],[-178,478],[-174,480],[-174,476]]],["building","",26,[[492,130],[491,163],[520,164],[520,131],[492,130]]],["building","",30,[[494,148],[494,154],[501,154],[501,148],[494,148]]],["building","",30,[[367,302],[404,302],[404,297],[397,297],[397,285],[374,284],[373,295],[374,237],[375,235],[406,236],[406,230],[368,229],[368,235],[364,235],[363,296],[367,296],[367,302]]],["building","",30,[[206,472],[207,435],[237,436],[237,427],[240,427],[239,423],[242,425],[243,421],[251,421],[252,392],[289,392],[290,353],[170,351],[167,471],[206,472]]],["building","",30,[[269,482],[269,479],[257,479],[257,482],[269,482]]],["building","",30,[[-27,369],[-21,369],[-11,359],[-10,352],[-27,369]]],["building","",30,[[-25,375],[-20,379],[-17,377],[-21,372],[-25,375]]],["building","",30,[[-23,400],[-18,400],[-17,388],[-22,388],[-23,400]]],["building","",30,[[-23,411],[-24,423],[-18,423],[-18,411],[-23,411]]],["building","",30,[[-112,482],[-110,482],[-108,486],[-101,487],[-99,482],[-97,480],[-96,435],[-97,433],[-111,433],[-112,434],[-113,480],[-112,482]]],["building","",30,[[-126,429],[-125,438],[-118,438],[-116,437],[-116,429],[-118,427],[-125,427],[-126,429]]],["building","",30,[[-118,476],[-127,477],[-126,486],[-119,486],[-117,485],[-118,476]]],["building","",30,[[-145,436],[-144,429],[-146,427],[-153,427],[-155,429],[-155,436],[-153,438],[-146,438],[-145,436]]],["building","",30,[[-145,477],[-147,475],[-156,476],[-156,484],[-147,486],[-145,477]]],["building","",30,[[-165,485],[-164,484],[-164,476],[-165,474],[-172,474],[-174,476],[-174,484],[-172,485],[-165,485]]],["building","",30,[[-140,-301],[-137,-311],[-146,-308],[-235,-311],[-245,-315],[-242,-305],[-245,-215],[-249,-205],[-238,-208],[-211,-207],[-209,-201],[-180,-200],[-177,-206],[-150,-205],[-140,-202],[-143,-212],[-140,-301]]],["building","",30,[[492,108],[492,130],[520,131],[520,109],[492,108]]],["building","",30,[[491,163],[490,185],[520,186],[520,164],[491,163]]],["building","",30,[[484,-87],[476,-87],[475,-52],[483,-52],[484,-87]]],["building","",30,[[441,-131],[440,-92],[448,-91],[449,-131],[441,-131]]],["building","",30,[[451,-123],[475,-123],[475,-133],[451,-133],[451,-123]]],["building","",30,[[440,-88],[439,-53],[447,-52],[448,-87],[440,-88]]],["building","",30,[[486,-130],[477,-130],[476,-91],[484,-91],[486,-130]]],["building","",30,[[441,-134],[441,-131],[449,-131],[448,-91],[441,-92],[441,-88],[448,-87],[447,-52],[475,-52],[476,-87],[483,-87],[483,-91],[476,-91],[477,-130],[486,-130],[486,-133],[441,-134]]],["building","",30,[[-10,335],[1,336],[11,327],[11,316],[9,316],[-10,333],[-10,335]]],["building","",30,[[-48,428],[-38,428],[-38,422],[-48,422],[-48,428]]],["building","",30,[[-48,443],[-38,443],[-38,437],[-48,437],[-48,443]]],["building","",30,[[-38,467],[-29,467],[-29,460],[-37,459],[-38,467]]],["building","",30,[[6,469],[-4,469],[-4,475],[6,475],[6,469]]],["building","",30,[[-28,407],[-28,401],[-47,401],[-47,407],[-28,407]]],["building","",30,[[-47,392],[-28,392],[-28,387],[-47,387],[-47,392]]],["building","",30,[[-65,386],[-65,388],[-54,388],[-45,380],[-45,368],[-65,386]]],["building","",30,[[81,359],[81,353],[72,353],[72,359],[81,359]]],["building","",30,[[72,367],[72,373],[80,373],[81,368],[72,367]]],["building","",30,[[80,390],[70,390],[70,395],[80,395],[80,390]]],["building","",30,[[70,404],[69,410],[80,410],[80,404],[70,404]]],["building","",30,[[33,476],[33,470],[22,470],[22,476],[33,476]]],["building","",30,[[67,470],[67,462],[59,462],[59,470],[67,470]]],["building","",30,[[79,440],[68,440],[68,445],[79,445],[79,440]]],["building","",30,[[79,425],[69,425],[69,431],[79,431],[79,425]]],["building","",33,[[402,352],[394,352],[394,377],[417,378],[417,375],[427,375],[427,347],[402,347],[402,352]]],["building","",33,[[252,397],[252,388],[227,362],[218,361],[252,397]]],["building","",33,[[203,435],[212,435],[178,400],[178,409],[203,435]]],["building","",33,[[-13,443],[43,445],[45,372],[-11,371],[-13,443]]],["building","",33,[[415,-188],[456,-188],[457,-254],[416,-255],[415,-188]]],["building","",33,[[468,55],[436,55],[434,137],[467,138],[468,55]]],["building","",33,[[72,353],[62,353],[61,373],[72,373],[72,353]]],["building","",36,[[-117,58],[-94,59],[-94,50],[-117,50],[-117,58]]],["building","",36,[[-54,54],[-61,71],[-46,80],[-32,55],[-39,45],[-50,47],[-58,45],[-54,54]]],["building","",36,[[-150,63],[-139,63],[-139,57],[-143,57],[-143,52],[-138,52],[-138,54],[-131,52],[-131,57],[-137,57],[-137,63],[-126,63],[-126,48],[-128,49],[-127,47],[-134,47],[-136,51],[-139,51],[-140,46],[-148,46],[-148,49],[-150,49],[-150,63]]],["building","",36,[[-289,55],[-240,57],[-240,43],[-290,42],[-289,55]]],["building","",37,[[519,464],[519,453],[513,453],[513,444],[520,444],[520,434],[508,433],[508,464],[519,464]]],["building","",37,[[464,118],[465,97],[460,97],[459,118],[464,118]]],["building","",37,[[445,91],[445,80],[440,80],[440,91],[445,91]]],["building","",37,[[443,118],[443,91],[436,91],[436,118],[443,118]]],["building","",37,[[436,125],[436,133],[443,134],[443,126],[436,125]]],["building","",37,[[417,375],[417,378],[426,378],[427,375],[417,375]]],["building","",37,[[394,377],[394,352],[402,352],[402,347],[387,346],[387,348],[391,348],[391,353],[393,355],[393,378],[386,378],[385,383],[408,384],[408,377],[394,377]]],["building","",37,[[375,235],[374,284],[397,285],[398,253],[397,297],[404,297],[406,236],[375,235]]],["building","",37,[[377,369],[377,347],[375,347],[374,369],[377,369]]],["building","",37,[[287,-246],[314,-245],[314,-239],[319,-239],[319,-205],[313,-205],[319,-203],[319,-199],[316,-199],[316,-195],[365,-195],[365,-197],[362,-197],[362,-206],[372,-204],[375,-226],[373,-238],[371,-236],[363,-236],[363,-244],[360,-244],[360,-253],[298,-254],[297,-247],[297,-249],[287,-249],[287,-246]]],["building","",37,[[321,-291],[322,-314],[323,-313],[346,-312],[347,-338],[371,-337],[372,-349],[306,-351],[306,-348],[309,-348],[309,-344],[302,-344],[301,-291],[321,-291]]],["building","",37,[[252,406],[252,397],[218,361],[209,361],[252,406]]],["building","",37,[[212,435],[222,436],[179,391],[178,400],[212,435]]],["building","",37,[[-45,-59],[-4,-57],[-4,-58],[5,-58],[7,-124],[-1,-124],[0,-128],[-6,-128],[-6,-124],[-31,-125],[-31,-129],[-37,-129],[-36,-125],[-44,-126],[-45,-59]]],["building","",37,[[-55,-365],[-54,-341],[-52,-337],[-52,-332],[-21,-331],[-21,-335],[-18,-339],[-14,-339],[-14,-363],[-22,-366],[-22,-372],[-47,-373],[-55,-365]]],["building","",37,[[-189,338],[-202,331],[-209,344],[-196,350],[-189,338]]],["building","",37,[[156,-412],[173,-411],[173,-420],[156,-420],[156,-412]]],["building","",39,[[-143,57],[-131,57],[-131,52],[-136,52],[-136,54],[-143,52],[-143,57]]],["building","",39,[[-356,56],[-312,54],[-312,42],[-357,38],[-356,56]]],["building","",40,[[338,-200],[350,-200],[350,-206],[338,-206],[338,-200]]],["building","",40,[[312,-246],[320,-246],[320,-251],[312,-251],[312,-246]]],["building","",40,[[365,-215],[371,-215],[372,-226],[365,-226],[365,-215]]],["building","",40,[[364,-209],[369,-209],[369,-213],[364,-213],[364,-209]]],["building","",40,[[370,-205],[362,-206],[362,-197],[370,-197],[370,-205]]],["building","",40,[[319,-199],[319,-203],[313,-203],[313,-199],[319,-199]]],["building","",40,[[363,-236],[371,-236],[371,-244],[363,-244],[363,-236]]],["building","",41,[[426,378],[408,377],[408,384],[426,384],[426,378]]],["building","",41,[[362,383],[385,383],[386,378],[393,378],[393,355],[391,353],[391,348],[387,348],[387,346],[363,346],[362,383]]],["building","",41,[[251,415],[252,406],[209,361],[200,361],[251,415]]],["building","",41,[[179,382],[179,391],[222,436],[230,436],[179,382]]],["building","",41,[[-5,-78],[2,-77],[2,-93],[-5,-93],[-5,-78]]],["building","",41,[[-34,-78],[-34,-93],[-41,-93],[-41,-78],[-34,-78]]],["building","",41,[[-347,497],[-327,497],[-327,478],[-334,478],[-334,481],[-337,482],[-340,482],[-339,478],[-346,478],[-347,497]]],["building","",41,[[230,119],[230,113],[228,113],[229,83],[231,83],[231,68],[224,68],[224,67],[222,67],[224,64],[224,-26],[233,-27],[233,-42],[231,-42],[231,-71],[233,-71],[233,-78],[226,-78],[225,-28],[190,-28],[190,-5],[222,-4],[222,45],[189,44],[189,67],[223,68],[222,119],[230,119]]],["building","",41,[[247,68],[281,69],[282,46],[249,45],[250,-4],[283,-3],[283,-27],[249,-27],[250,-78],[238,-78],[238,-71],[244,-71],[243,-42],[237,-42],[237,-27],[248,-27],[250,-23],[248,-23],[249,-12],[246,54],[248,54],[248,56],[246,56],[246,65],[248,65],[248,67],[236,68],[235,83],[241,83],[240,113],[235,113],[235,118],[236,119],[246,119],[247,68]]],["building","",41,[[373,139],[403,139],[403,133],[373,132],[373,139]]],["building","",42,[[193,394],[209,411],[224,423],[227,412],[239,408],[217,382],[193,362],[192,365],[185,368],[185,372],[180,375],[193,394]]],["building","",43,[[319,-291],[319,-295],[314,-295],[313,-291],[319,-291]]],["building","",43,[[315,-348],[319,-348],[318,-340],[341,-339],[341,-344],[349,-344],[350,-348],[315,-350],[315,-348]]],["building","",43,[[302,-349],[302,-344],[309,-344],[309,-348],[302,-349]]],["building","",44,[[513,444],[513,453],[520,453],[520,444],[513,444]]],["building","",44,[[434,-418],[447,-416],[449,-403],[446,-403],[446,-398],[442,-398],[442,-410],[422,-410],[422,-420],[389,-420],[389,-411],[375,-410],[375,-400],[381,-400],[381,-398],[400,-398],[400,-416],[411,-416],[410,-398],[456,-398],[458,-420],[434,-420],[434,-418]]],["building","",44,[[337,-412],[342,-411],[334,-411],[334,-401],[360,-401],[360,-413],[354,-412],[354,-418],[358,-418],[358,-420],[337,-420],[337,-412]]],["building","",44,[[193,362],[217,382],[239,408],[244,410],[245,418],[233,418],[233,430],[228,430],[224,423],[200,403],[180,375],[179,382],[230,436],[237,436],[237,427],[240,427],[239,423],[242,425],[243,421],[251,421],[251,415],[200,361],[193,362]]],["building","",44,[[224,45],[236,45],[236,44],[238,44],[238,45],[247,45],[248,-4],[239,-4],[239,-3],[237,-3],[237,-4],[225,-4],[224,45]]],["building","",44,[[4,-371],[4,-364],[-5,-365],[-5,-345],[3,-345],[3,-336],[24,-335],[24,-343],[32,-342],[33,-364],[24,-364],[24,-371],[4,-371]]],["building","",44,[[7,-128],[0,-128],[-1,-124],[7,-124],[7,-128]]],["building","",44,[[-44,-129],[-44,-126],[-36,-125],[-37,-129],[-44,-129]]],["building","",44,[[-239,392],[-243,398],[-246,396],[-250,404],[-246,406],[-251,413],[-235,422],[-223,401],[-239,392]]],["building","",44,[[247,68],[301,69],[301,61],[297,61],[298,47],[249,45],[250,39],[297,40],[298,3],[250,2],[250,-4],[298,-3],[299,-18],[302,-17],[302,-26],[249,-27],[250,-94],[226,-94],[226,-90],[224,-90],[225,-114],[216,-114],[216,-90],[212,-90],[212,-87],[176,-88],[176,-72],[183,-72],[182,-28],[172,-28],[171,-20],[174,-20],[174,-5],[202,-4],[202,1],[157,1],[156,38],[201,38],[201,44],[173,44],[173,58],[170,58],[170,67],[180,67],[179,111],[172,111],[172,127],[208,127],[208,130],[211,130],[211,154],[220,155],[220,131],[222,131],[222,135],[245,135],[247,68]]],["building","",44,[[231,83],[229,83],[228,113],[230,113],[230,119],[222,119],[222,127],[229,128],[229,135],[245,135],[246,119],[235,118],[235,113],[240,113],[241,83],[235,83],[236,68],[235,70],[231,68],[231,83]]],["building","",44,[[173,44],[173,60],[180,60],[180,67],[189,67],[189,44],[173,44]]],["building","",44,[[190,-28],[182,-28],[182,-21],[174,-21],[174,-5],[190,-5],[190,-28]]],["building","",44,[[237,-42],[243,-42],[244,-71],[238,-71],[238,-78],[250,-78],[250,-94],[233,-94],[233,-87],[226,-87],[226,-78],[233,-78],[233,-71],[231,-71],[231,-42],[233,-42],[233,-27],[234,-29],[237,-27],[237,-42]]],["building","",44,[[283,-27],[283,-3],[298,-3],[299,-19],[291,-19],[292,-26],[283,-27]]],["building","",44,[[298,47],[282,46],[281,69],[290,69],[290,62],[297,62],[298,47]]],["building","",48,[[78,-362],[77,-340],[82,-338],[82,-335],[85,-333],[110,-332],[113,-335],[113,-338],[118,-340],[118,-361],[117,-364],[106,-364],[104,-362],[104,-355],[100,-355],[99,-358],[92,-355],[92,-362],[90,-364],[80,-365],[78,-362]]],["building","",48,[[-303,557],[-296,545],[-300,538],[-318,537],[-307,557],[-303,557]]],["building","",48,[[-221,397],[-210,377],[-225,369],[-228,375],[-230,375],[-236,389],[-221,397]]],["building","",48,[[407,130],[409,105],[405,97],[397,91],[391,90],[383,91],[375,95],[369,104],[368,124],[370,129],[373,132],[403,133],[407,130]]],["building","",48,[[442,-398],[446,-398],[446,-403],[449,-403],[449,-408],[443,-408],[442,-398]]],["building","",48,[[236,45],[224,45],[223,54],[224,64],[222,67],[224,68],[232,68],[232,70],[235,70],[235,68],[248,67],[248,65],[246,65],[246,56],[248,56],[248,54],[246,54],[247,45],[238,45],[238,44],[236,44],[236,45]]],["building","",48,[[225,-27],[225,-15],[224,-15],[224,-13],[225,-13],[225,-4],[237,-4],[237,-3],[239,-3],[239,-4],[248,-4],[249,-12],[248,-23],[250,-23],[250,-25],[248,-27],[236,-27],[236,-29],[234,-29],[234,-27],[225,-27]]],["building","",48,[[390,-400],[397,-400],[398,-405],[390,-405],[390,-400]]],["building","",48,[[413,-416],[413,-419],[405,-419],[405,-416],[413,-416]]],["building","",48,[[413,-399],[420,-399],[420,-404],[413,-404],[413,-399]]],["building","",48,[[345,-412],[352,-412],[353,-420],[345,-420],[345,-412]]],["building","",49,[[-101,497],[-99,496],[-99,482],[-97,480],[-96,435],[-101,433],[-103,428],[-107,428],[-108,423],[-116,423],[-116,418],[-117,416],[-153,416],[-154,417],[-154,421],[-162,421],[-164,426],[-170,428],[-170,432],[-174,432],[-177,434],[-177,438],[-183,442],[-183,450],[-187,450],[-192,454],[-192,463],[-197,463],[-202,467],[-202,478],[-197,482],[-174,483],[-174,494],[-173,496],[-146,496],[-146,503],[-143,505],[-131,505],[-129,503],[-128,497],[-101,497]]],["building","",49,[[150,-315],[169,-314],[189,-351],[179,-366],[157,-367],[138,-332],[150,-315]]],["building","",52,[[265,-407],[270,-399],[312,-398],[322,-416],[314,-420],[306,-420],[303,-413],[289,-414],[288,-417],[290,-420],[272,-420],[265,-407]]],["building","",55,[[-209,377],[-197,353],[-210,346],[-217,361],[-218,360],[-223,368],[-209,377]]],["building","",59,[[-115,550],[-120,550],[-120,544],[-126,544],[-126,543],[-143,541],[-165,543],[-165,560],[-115,560],[-115,550]]],["building","",59,[[96,556],[68,555],[68,560],[96,560],[96,556]]],["building","",63,[[-206,542],[-237,541],[-241,544],[-245,540],[-251,541],[-256,546],[-255,552],[-259,553],[-262,560],[-206,560],[-206,542]]],["building","",73,[[61,-206],[64,-202],[104,-202],[103,-205],[71,-224],[61,-206]]],["building","",74,[[22,259],[18,259],[18,263],[22,264],[22,259]]],["building","",74,[[186,367],[190,367],[194,361],[192,355],[187,353],[176,357],[171,368],[176,375],[181,375],[186,367]]],["building","",74,[[230,410],[226,414],[224,423],[226,428],[231,430],[233,430],[233,418],[245,418],[246,416],[242,408],[230,410]]],["building","",74,[[71,-416],[121,-416],[121,-420],[71,-420],[71,-416]]],["building","",77,[[86,-243],[93,-235],[112,-227],[119,-229],[126,-243],[128,-258],[108,-267],[95,-262],[86,-243]]],["building","",77,[[509,-114],[508,-80],[520,-81],[520,-113],[509,-114]]],["building","",81,[[72,252],[71,253],[70,257],[74,256],[75,252],[72,252]]],["building","",81,[[66,266],[70,265],[70,260],[66,261],[66,266]]],["building","",81,[[18,259],[14,259],[14,263],[18,264],[18,259]]],["building","",85,[[22,225],[21,259],[18,259],[18,255],[14,255],[14,242],[9,242],[9,237],[-15,236],[-16,255],[-25,255],[-25,271],[-16,271],[-17,307],[99,309],[99,281],[112,281],[113,267],[100,267],[100,239],[74,239],[74,243],[71,243],[70,256],[67,256],[66,260],[64,260],[65,226],[22,225]]],["building","",85,[[9,246],[2,246],[1,250],[10,251],[9,246]]],["building","",85,[[10,254],[9,259],[14,260],[14,255],[10,254]]],["building","",85,[[66,266],[66,270],[70,269],[70,265],[66,266]]],["building","",85,[[82,248],[75,248],[75,253],[83,253],[82,248]]],["building","",85,[[18,263],[14,263],[14,268],[18,268],[18,263]]],["building","",88,[[2,254],[10,255],[10,251],[2,250],[2,254]]],["building","",88,[[9,259],[9,263],[14,264],[14,260],[9,259]]],["building","",88,[[82,252],[75,252],[74,257],[83,257],[82,252]]],["building","",92,[[82,256],[74,257],[74,265],[71,265],[70,269],[66,270],[66,276],[62,276],[53,285],[68,301],[82,287],[82,256]]],["building","",92,[[21,275],[18,275],[18,268],[14,268],[14,264],[9,263],[10,255],[2,254],[0,286],[14,300],[30,285],[21,275]]],["building","",96,[[418,-133],[374,-134],[373,-119],[410,-118],[410,-117],[416,-117],[417,-82],[409,-82],[409,-80],[417,-80],[418,-133]]],["building","",99,[[511,-112],[510,-106],[516,-104],[516,-91],[520,-91],[520,-112],[511,-112]]],["building","",99,[[372,-81],[409,-80],[409,-82],[417,-82],[416,-117],[410,-117],[410,-118],[373,-119],[372,-81]]],["building","",99,[[188,-199],[188,-203],[183,-203],[183,-206],[178,-206],[178,-203],[182,-201],[182,-199],[188,-199]]],["building","",99,[[222,-200],[224,-200],[225,-205],[221,-205],[221,-202],[216,-202],[215,-199],[222,-198],[222,-200]]],["building","",99,[[216,-230],[222,-230],[222,-227],[226,-227],[226,-230],[222,-234],[216,-234],[216,-230]]],["building","",99,[[189,-234],[183,-234],[180,-231],[179,-232],[179,-228],[184,-228],[184,-230],[189,-230],[189,-234]]],["building","",100,[[-321,558],[-320,541],[-360,541],[-360,560],[-323,560],[-321,558]]],["building","",103,[[37,285],[30,285],[14,300],[19,305],[36,306],[31,300],[32,291],[37,285]]],["building","",103,[[46,285],[51,291],[51,301],[46,306],[63,306],[68,301],[53,285],[46,285]]],["building","",103,[[381,-93],[406,-92],[406,-97],[402,-97],[402,-101],[396,-101],[396,-103],[381,-104],[381,-93]]],["building","",105,[[118,-306],[106,-282],[112,-272],[126,-265],[137,-267],[147,-289],[146,-301],[134,-308],[118,-306]]],["building","",107,[[46,306],[51,301],[51,291],[46,286],[46,281],[38,281],[37,286],[32,291],[31,300],[36,306],[46,306]]],["building","",107,[[184,-228],[179,-228],[178,-206],[183,-206],[184,-228]]],["building","",107,[[215,-199],[216,-202],[188,-203],[188,-199],[215,-199]]],["building","",107,[[225,-205],[226,-227],[222,-227],[221,-205],[225,-205]]],["building","",107,[[216,-230],[216,-234],[189,-234],[189,-230],[216,-230]]],["building","",110,[[394,-103],[394,-114],[384,-114],[384,-104],[394,-103]]],["building","",110,[[183,-203],[221,-202],[222,-230],[184,-230],[183,-203]]],["building","",121,[[187,-208],[190,-208],[190,-206],[213,-206],[213,-207],[217,-207],[217,-225],[213,-225],[213,-227],[190,-227],[190,-226],[187,-226],[187,-208]]],["building","",125,[[-111,332],[-131,369],[-129,376],[-93,397],[-86,394],[-66,358],[-68,351],[-105,331],[-111,332]]],["building","",129,[[-90,379],[-81,363],[-107,348],[-116,364],[-90,379]]],["building","",135,[[375,-137],[372,-102],[370,-102],[369,-90],[371,-89],[371,-78],[385,-78],[385,-81],[411,-77],[412,-79],[418,-79],[421,-116],[418,-116],[418,-136],[375,-137]]],["building","",143,[[-86,394],[-66,358],[-68,351],[-105,331],[-111,332],[-118,346],[-122,344],[-127,354],[-124,357],[-131,369],[-129,376],[-120,381],[-124,387],[-105,398],[-101,392],[-93,397],[-86,394]]],["building","",143,[[323,-313],[322,-314],[321,-289],[345,-289],[346,-312],[323,-313]]],["building","",143,[[371,-311],[372,-327],[365,-328],[365,-333],[372,-333],[372,-337],[347,-338],[346,-312],[371,-311]]],["building","",146,[[264,-352],[254,-352],[252,-345],[242,-344],[226,-327],[221,-311],[222,-304],[225,-295],[213,-293],[215,-288],[215,-284],[233,-283],[233,-279],[242,-278],[242,-280],[268,-279],[268,-275],[349,-273],[349,-276],[348,-276],[348,-288],[371,-287],[373,-350],[359,-350],[359,-356],[265,-359],[264,-352]]],["building","",146,[[100,-418],[111,-418],[111,-420],[100,-420],[100,-418]]],["building","",146,[[79,-418],[90,-418],[90,-420],[79,-420],[79,-418]]],["building","",146,[[345,-288],[371,-287],[371,-311],[346,-312],[345,-288]]],["building","",151,[[455,-286],[455,-312],[476,-313],[494,-312],[494,-316],[474,-318],[443,-315],[443,-288],[455,-286]]],["building","",151,[[271,422],[271,420],[257,420],[257,421],[271,422]]],["building","",151,[[237,441],[235,441],[235,456],[236,456],[237,441]]],["building","",151,[[256,476],[256,477],[270,477],[270,476],[256,476]]],["building","",151,[[291,457],[291,442],[290,442],[290,457],[291,457]]],["building","",154,[[374,-215],[375,-226],[371,-244],[360,-244],[360,-253],[298,-254],[298,-249],[287,-249],[287,-246],[279,-246],[279,-240],[272,-240],[273,-230],[266,-230],[266,-215],[273,-215],[273,-207],[271,-206],[279,-205],[278,-198],[313,-197],[313,-199],[316,-199],[316,-195],[365,-195],[365,-197],[370,-197],[370,-204],[372,-204],[374,-215]]],["building","",154,[[279,-246],[279,-240],[272,-240],[273,-207],[271,-206],[279,-205],[278,-198],[313,-197],[313,-205],[319,-205],[319,-239],[314,-239],[314,-245],[279,-246]]],["building","",154,[[365,-328],[372,-327],[372,-333],[365,-333],[365,-328]]],["building","",154,[[330,-292],[335,-291],[336,-295],[330,-295],[330,-292]]],["building","",158,[[504,343],[506,343],[506,340],[491,339],[492,348],[505,349],[504,343]]],["building","",158,[[503,385],[492,385],[490,394],[505,394],[505,391],[503,391],[503,385]]],["building","",165,[[506,385],[507,349],[490,348],[489,385],[506,385]]],["building","",169,[[504,378],[505,354],[492,354],[491,378],[504,378]]],["building","",176,[[509,336],[506,340],[506,343],[504,343],[505,349],[507,349],[506,385],[503,385],[503,391],[505,391],[505,394],[508,398],[520,395],[520,339],[509,336]]],["building","",176,[[490,391],[492,391],[492,385],[489,385],[490,348],[492,348],[493,343],[491,343],[491,339],[488,335],[469,340],[468,392],[487,397],[490,394],[490,391]]],["building","",202,[[493,-281],[505,-283],[506,-309],[493,-312],[493,-281]]],["building","",205,[[455,-281],[473,-280],[493,-281],[493,-292],[455,-293],[455,-281]]],["building","",208,[[224,-198],[225,-200],[226,-232],[224,-234],[179,-233],[179,-199],[198,-197],[198,-193],[205,-193],[205,-197],[224,-198]]],["building","",209,[[455,-305],[493,-305],[493,-312],[476,-313],[455,-312],[455,-305]]],["building","",212,[[519,-341],[499,-347],[492,-348],[427,-350],[427,-342],[423,-342],[424,-346],[409,-346],[407,-287],[422,-287],[422,-291],[426,-291],[426,-272],[490,-270],[518,-277],[520,-278],[519,-341]]],["building","",216,[[469,-293],[486,-292],[486,-298],[492,-297],[492,-299],[489,-299],[489,-305],[469,-305],[469,-293]]],["building","",220,[[455,-293],[469,-293],[469,-305],[455,-305],[455,-293]]],["building","",220,[[489,-299],[492,-299],[492,-297],[486,-298],[486,-292],[493,-292],[493,-305],[489,-305],[489,-299]]],["building","",273,[[509,336],[506,340],[491,339],[488,335],[469,340],[468,392],[487,397],[490,394],[505,394],[508,398],[520,395],[520,339],[509,336]]],["building","",280,[[373,139],[369,140],[368,143],[368,180],[372,182],[402,183],[407,181],[408,141],[403,139],[373,139]]],["building","",337,[[249,446],[251,446],[251,451],[249,451],[248,464],[261,464],[261,461],[265,461],[265,464],[278,464],[278,451],[276,451],[276,447],[278,447],[278,434],[265,434],[265,437],[262,437],[262,434],[249,434],[249,446]]],["building","",386,[[236,470],[239,470],[237,473],[238,474],[242,472],[241,476],[284,476],[284,473],[287,474],[288,473],[286,471],[290,471],[291,428],[288,428],[289,424],[285,425],[285,423],[243,421],[241,425],[239,423],[240,427],[237,427],[236,470]]],["building","",391,[[286,439],[276,428],[266,424],[256,425],[247,430],[241,438],[239,449],[240,458],[246,467],[255,472],[265,473],[275,470],[285,459],[288,450],[286,439]]],["building","",439,[[273,460],[274,438],[253,438],[252,459],[273,460]]],["building","",448,[[269,444],[265,441],[258,444],[256,449],[258,453],[262,456],[269,453],[270,449],[269,444]]],["building","",508,[[167,471],[179,471],[179,478],[193,479],[193,472],[206,472],[206,463],[231,463],[230,480],[253,481],[253,479],[257,479],[257,492],[269,492],[269,479],[272,479],[272,482],[295,482],[295,456],[306,456],[306,444],[296,443],[296,417],[279,417],[279,392],[289,392],[289,380],[296,380],[296,365],[289,365],[290,353],[242,352],[242,345],[217,344],[217,352],[170,351],[167,471]]],["landcover","grass",0,[[-86,-10],[-84,-12],[-76,-370],[-317,-378],[-321,-214],[-360,-215],[-360,-19],[-86,-10]]],["landcover","grass",0,[[32,-194],[-59,-196],[-59,-179],[-57,-176],[32,-174],[32,-194]]],["landcover","grass",0,[[36,-174],[78,-174],[90,-178],[99,-186],[104,-193],[36,-194],[36,-174]]],["landcover","grass",0,[[350,-148],[346,-144],[344,-32],[348,-28],[363,-28],[366,-148],[350,-148]]],["landcover","grass",0,[[359,194],[362,78],[345,77],[342,81],[339,190],[343,194],[359,194]]],["landcover","grass",0,[[362,68],[363,-18],[348,-18],[343,-15],[342,64],[347,68],[362,68]]],["landcover","grass",0,[[249,-190],[249,-173],[281,-173],[291,-169],[377,-168],[382,-170],[383,-173],[383,-188],[249,-190]]],["landcover","grass",0,[[506,-186],[505,-166],[520,-165],[520,-185],[506,-186]]],["landcover","grass",0,[[403,-175],[406,-168],[490,-166],[491,-186],[403,-187],[403,-175]]],["landcover","grass",0,[[157,-192],[157,-181],[160,-176],[170,-172],[191,-172],[202,-174],[234,-174],[235,-190],[157,-192]]],["landcover","grass",0,[[431,70],[433,-16],[363,-18],[362,68],[431,70]]],["landcover","grass",0,[[448,511],[450,425],[345,423],[343,502],[361,503],[361,506],[365,506],[365,509],[448,511]]],["landcover","grass",0,[[123,-153],[13,-155],[10,-5],[-11,-6],[-14,185],[-13,187],[116,189],[118,183],[121,119],[126,-149],[123,-153]]],["landcover","grass",0,[[-206,-319],[-208,-314],[-173,-313],[-174,-318],[-206,-319]]],["landcover","grass",0,[[-322,405],[-285,404],[-253,358],[-323,367],[-322,405]]],["landcover","grass",0,[[-126,-39],[-138,-40],[-137,-54],[-134,-54],[-134,-67],[-118,-66],[-118,-71],[-113,-71],[-113,-85],[-149,-86],[-148,-103],[-129,-102],[-128,-111],[-173,-113],[-177,-26],[-126,-24],[-126,-39]]],["landcover","grass",0,[[-283,194],[-289,175],[-301,174],[-303,194],[-283,194]]],["landcover","grass",0,[[353,249],[353,246],[355,245],[355,231],[348,230],[345,252],[347,258],[354,258],[356,256],[355,250],[353,249]]],["landcover","grass",0,[[350,294],[355,295],[355,275],[354,273],[347,273],[345,275],[346,295],[350,294]]],["landcover","grass",0,[[258,-76],[259,-88],[263,-88],[263,-90],[278,-90],[271,-103],[263,-111],[262,-109],[261,-111],[258,-102],[256,-102],[257,-76],[258,-76]]],["landcover","grass",0,[[288,140],[286,181],[292,180],[289,165],[291,154],[293,154],[298,144],[299,146],[300,145],[298,127],[297,127],[297,135],[286,135],[285,134],[284,126],[278,128],[256,154],[256,161],[262,174],[262,180],[280,181],[281,140],[288,140]]],["landcover","grass",0,[[-103,327],[-52,355],[-17,322],[-17,300],[-26,300],[-24,210],[-20,207],[-65,206],[-73,210],[-130,313],[-103,327]]],["landcover","grass",0,[[444,555],[443,560],[520,560],[520,557],[444,555]]],["landcover","grass",0,[[107,481],[110,480],[113,486],[113,478],[105,478],[105,483],[107,481]]],["landcover","grass",0,[[-99,-416],[-132,-417],[-133,-417],[-133,-414],[-83,-413],[-83,-416],[-90,-416],[-90,-420],[-99,-420],[-99,-416]]],["landcover","grass",0,[[-129,-370],[-133,-371],[-136,-362],[-136,-349],[-134,-345],[-131,-346],[-130,-348],[-129,-370]]],["landcover","grass",0,[[-146,-368],[-164,-368],[-166,-365],[-151,-365],[-151,-360],[-144,-360],[-146,-368]]],["landcover","grass",0,[[-226,-368],[-187,-367],[-184,-372],[-229,-374],[-226,-368]]],["landcover","grass",0,[[-244,-349],[-238,-366],[-240,-374],[-248,-374],[-249,-352],[-246,-349],[-244,-349]]],["landcover","grass",0,[[-219,-354],[-229,-355],[-231,-348],[-146,-346],[-145,-348],[-145,-353],[-218,-356],[-219,-354]]],["landcover","grass",0,[[-126,-334],[-260,-339],[-126,-334],[-126,-334]]],["landcover","grass",0,[[-179,-200],[-180,-193],[-138,-192],[-134,-196],[-132,-248],[-141,-248],[-143,-212],[-140,-202],[-150,-205],[-177,-206],[-179,-200]]],["landcover","grass",0,[[-255,-200],[-251,-196],[-208,-194],[-208,-201],[-211,-207],[-238,-208],[-249,-205],[-245,-215],[-244,-252],[-253,-252],[-255,-200]]],["landcover","grass",0,[[-146,-308],[-137,-311],[-140,-301],[-141,-264],[-132,-264],[-130,-313],[-134,-317],[-162,-318],[-163,-309],[-146,-308]]],["landcover","grass",0,[[-243,-267],[-242,-305],[-245,-315],[-235,-311],[-219,-311],[-218,-320],[-246,-321],[-251,-317],[-252,-268],[-243,-267]]],["landcover","grass",0,[[-318,-61],[-316,-58],[-313,-58],[-310,-59],[-308,-65],[-310,-68],[-315,-69],[-318,-66],[-318,-61]]],["landcover","grass",0,[[-318,-74],[-322,-77],[-332,-77],[-338,-75],[-341,-70],[-341,-65],[-337,-63],[-328,-66],[-318,-74]]],["landcover","grass",0,[[-185,-56],[-182,-56],[-181,-82],[-184,-82],[-185,-56]]],["landcover","grass",0,[[-180,-111],[-183,-111],[-184,-84],[-181,-84],[-180,-111]]],["landcover","grass",0,[[-186,-27],[-183,-27],[-182,-54],[-185,-54],[-186,-27]]],["landcover","grass",0,[[-212,-83],[-215,-83],[-216,-57],[-213,-57],[-212,-83]]],["landcover","grass",0,[[-217,-28],[-214,-28],[-213,-55],[-216,-55],[-217,-28]]],["landcover","grass",0,[[-211,-112],[-214,-113],[-215,-85],[-212,-85],[-211,-112]]],["landcover","grass",0,[[-178,-71],[-177,-71],[-177,-67],[-178,-67],[-179,-43],[-177,-43],[-178,-39],[-179,-39],[-180,-27],[-177,-26],[-173,-113],[-177,-113],[-177,-99],[-176,-98],[-176,-95],[-178,-95],[-178,-71]]],["landcover","grass",0,[[-222,-40],[-222,-44],[-219,-44],[-218,-68],[-220,-68],[-220,-72],[-218,-72],[-218,-96],[-219,-96],[-219,-100],[-217,-100],[-217,-114],[-220,-114],[-224,-28],[-220,-28],[-219,-40],[-222,-40]]],["landcover","grass",0,[[-127,-47],[-119,-47],[-119,-43],[-111,-43],[-113,-56],[-127,-56],[-127,-47]]],["landcover","grass",0,[[-93,-64],[-99,-63],[-100,-74],[-95,-75],[-97,-84],[-107,-84],[-107,-78],[-103,-78],[-103,-69],[-107,-69],[-107,-56],[-100,-56],[-100,-48],[-107,-48],[-94,-40],[-93,-64]]],["landcover","grass",0,[[-98,-89],[-99,-96],[-97,-109],[-104,-110],[-104,-106],[-108,-106],[-108,-90],[-98,-89]]],["landcover","grass",0,[[-83,-23],[-80,-168],[-86,-169],[-88,-124],[-95,-96],[-89,-65],[-90,-23],[-83,-23]]],["landcover","grass",0,[[-127,-128],[-126,-115],[-120,-115],[-120,-109],[-116,-109],[-115,-115],[-99,-115],[-97,-146],[-103,-146],[-103,-152],[-91,-154],[-91,-166],[-125,-168],[-125,-161],[-126,-160],[-125,-145],[-127,-143],[-126,-129],[-127,-128]]],["landcover","grass",0,[[-94,-23],[-94,-34],[-107,-43],[-107,-38],[-121,-38],[-120,-24],[-94,-23]]],["landcover","grass",0,[[-94,-197],[-93,-197],[-97,-205],[-103,-198],[-102,-196],[-94,-197]]],["landcover","grass",0,[[-89,-305],[-88,-334],[-96,-343],[-112,-344],[-113,-305],[-89,-305]]],["landcover","grass",0,[[-113,-300],[-116,-228],[-92,-228],[-89,-301],[-113,-300]]],["landcover","grass",0,[[-98,-350],[-100,-352],[-98,-354],[-99,-361],[-88,-361],[-89,-354],[-87,-352],[-92,-350],[-92,-344],[-84,-336],[-86,-232],[-92,-211],[-88,-202],[-88,-192],[-80,-192],[-76,-370],[-111,-372],[-112,-346],[-96,-346],[-96,-350],[-98,-350]]],["landcover","grass",0,[[-116,-224],[-116,-194],[-93,-193],[-104,-194],[-110,-203],[-101,-206],[-96,-212],[-93,-223],[-116,-224]]],["landcover","grass",0,[[-324,-174],[-324,-177],[-360,-178],[-360,-175],[-324,-174]]],["landcover","grass",0,[[-303,-118],[-306,-121],[-314,-120],[-314,-118],[-303,-118]]],["landcover","grass",0,[[-311,-128],[-311,-122],[-305,-122],[-305,-128],[-311,-128]]],["landcover","grass",0,[[-323,-111],[-322,-121],[-327,-124],[-325,-130],[-334,-130],[-348,-124],[-344,-114],[-323,-111]]],["landcover","grass",0,[[-248,-29],[-248,-33],[-266,-42],[-274,-41],[-272,-36],[-283,-34],[-284,-31],[-284,-30],[-248,-29]]],["landcover","grass",0,[[-291,-31],[-292,-36],[-322,-38],[-322,-37],[-325,-37],[-325,-39],[-334,-40],[-335,-36],[-348,-37],[-348,-32],[-291,-31]]],["landcover","grass",0,[[-351,-32],[-351,-38],[-355,-45],[-360,-42],[-360,-33],[-351,-32]]],["landcover","grass",0,[[-349,-52],[-339,-53],[-348,-55],[-360,-48],[-349,-52]]],["landcover","grass",0,[[-270,-105],[-267,-101],[-267,-88],[-269,-78],[-266,-76],[-266,-72],[-276,-53],[-283,-48],[-298,-44],[-307,-44],[-323,-54],[-331,-54],[-337,-53],[-336,-51],[-326,-50],[-304,-43],[-283,-47],[-279,-49],[-274,-54],[-266,-69],[-265,-77],[-267,-79],[-265,-88],[-265,-101],[-270,-107],[-281,-109],[-283,-107],[-270,-105]]],["landcover","grass",0,[[-310,-96],[-298,-103],[-295,-109],[-286,-108],[-292,-111],[-297,-111],[-300,-104],[-307,-98],[-315,-102],[-315,-99],[-310,-96]]],["landcover","grass",0,[[-357,-111],[-347,-108],[-341,-103],[-317,-101],[-317,-102],[-339,-106],[-360,-115],[-360,-113],[-357,-111]]],["landcover","grass",0,[[-354,-127],[-334,-135],[-334,-138],[-360,-139],[-360,-129],[-354,-127]]],["landcover","grass",0,[[-284,-146],[-297,-150],[-305,-149],[-318,-137],[-313,-137],[-313,-130],[-302,-130],[-302,-121],[-291,-121],[-291,-114],[-281,-114],[-281,-118],[-284,-119],[-284,-146]]],["landcover","grass",0,[[-267,-127],[-265,-128],[-265,-172],[-320,-173],[-321,-145],[-325,-138],[-313,-148],[-308,-154],[-296,-155],[-281,-150],[-280,-126],[-278,-126],[-278,-123],[-274,-123],[-274,-120],[-267,-120],[-267,-127]]],["landcover","grass",0,[[-224,-28],[-220,-114],[-266,-116],[-266,-108],[-255,-108],[-254,-71],[-263,-71],[-257,-47],[-262,-44],[-240,-33],[-240,-28],[-224,-28]]],["landcover","grass",0,[[-334,-201],[-335,-203],[-360,-204],[-360,-202],[-334,-201]]],["landcover","grass",0,[[-291,-309],[-293,-306],[-295,-296],[-284,-290],[-285,-312],[-291,-309]]],["landcover","grass",0,[[-280,-357],[-282,-358],[-282,-362],[-277,-363],[-275,-360],[-279,-348],[-267,-347],[-266,-375],[-317,-378],[-318,-346],[-288,-345],[-282,-355],[-281,-355],[-280,-357]]],["landcover","grass",0,[[-276,-339],[-282,-339],[-284,-335],[-282,-332],[-277,-332],[-275,-335],[-276,-339]]],["landcover","grass",0,[[-276,-341],[-272,-338],[-272,-335],[-275,-330],[-281,-328],[-278,-277],[-271,-277],[-272,-265],[-270,-265],[-267,-342],[-282,-342],[-276,-341]]],["landcover","grass",0,[[-338,-209],[-338,-213],[-323,-212],[-323,-202],[-328,-202],[-328,-200],[-272,-200],[-270,-255],[-276,-255],[-276,-245],[-304,-246],[-303,-278],[-292,-278],[-291,-281],[-283,-281],[-282,-277],[-282,-282],[-298,-294],[-302,-283],[-303,-284],[-300,-295],[-299,-307],[-295,-314],[-286,-319],[-288,-342],[-304,-344],[-305,-284],[-320,-284],[-321,-214],[-360,-215],[-360,-210],[-338,-209]]],["landcover","grass",0,[[-154,-21],[-179,-21],[-180,-13],[-154,-12],[-154,-21]]],["landcover","grass",0,[[-194,-16],[-206,-16],[-206,-14],[-194,-14],[-194,-16]]],["landcover","grass",0,[[-194,-22],[-206,-22],[-206,-18],[-194,-18],[-194,-22]]],["landcover","grass",0,[[-246,-15],[-221,-14],[-220,-23],[-246,-23],[-246,-15]]],["landcover","grass",0,[[-258,-15],[-257,-24],[-360,-27],[-360,-19],[-258,-15]]],["landcover","grass",0,[[-292,-266],[-292,-258],[-284,-257],[-284,-265],[-292,-266]]],["landcover","grass",0,[[-154,-12],[-86,-10],[-84,-11],[-83,-18],[-154,-21],[-154,-12]]],["landcover","grass",0,[[-246,-23],[-255,-24],[-256,-15],[-246,-15],[-246,-23]]],["landcover","grass",0,[[110,-122],[110,-117],[123,-117],[123,-129],[113,-129],[110,-122]]],["landcover","grass",0,[[-45,-141],[-45,-138],[-33,-137],[-33,-141],[-45,-141]]],["landcover","grass",0,[[-33,-144],[-33,-153],[-45,-153],[-46,-147],[-45,-152],[-36,-152],[-35,-144],[-33,-144]]],["landcover","grass",0,[[8,-133],[8,-151],[-4,-151],[-4,-134],[8,-133]]],["landcover","grass",0,[[28,-135],[28,-146],[13,-146],[13,-135],[28,-135]]],["landcover","grass",0,[[38,-150],[35,-150],[36,-121],[37,-122],[38,-150]]],["landcover","grass",0,[[22,-107],[34,-110],[47,-108],[52,-123],[68,-124],[68,-144],[45,-145],[46,-124],[44,-124],[44,-114],[28,-114],[28,-112],[26,-112],[26,-123],[13,-123],[22,-107]]],["landcover","grass",0,[[46,-87],[50,-97],[41,-102],[41,-87],[46,-87]]],["landcover","grass",0,[[39,-41],[47,-57],[36,-63],[33,-57],[34,-56],[35,-58],[42,-54],[38,-44],[34,-44],[34,-41],[39,-41]]],["landcover","grass",0,[[11,-61],[16,-58],[21,-65],[28,-61],[29,-65],[26,-66],[26,-84],[28,-84],[12,-111],[11,-61]]],["landcover","grass",0,[[114,-30],[114,-38],[119,-38],[119,-33],[119,-41],[105,-42],[105,-29],[119,-28],[119,-31],[114,-30]]],["landcover","grass",0,[[59,-82],[62,-93],[60,-93],[57,-82],[59,-82]]],["landcover","grass",0,[[7,-98],[6,-98],[6,-78],[7,-78],[7,-98]]],["landcover","grass",0,[[7,-57],[7,-62],[5,-63],[5,-58],[0,-58],[-1,-57],[7,-57]]],["landcover","grass",0,[[-47,-63],[-46,-63],[-44,-95],[-47,-94],[-47,-63]]],["landcover","grass",0,[[-57,-152],[-60,-152],[-61,-113],[-58,-111],[-57,-152]]],["landcover","grass",0,[[-62,-67],[-59,-64],[-58,-107],[-61,-104],[-62,-67]]],["landcover","grass",0,[[-47,-62],[-55,-60],[-55,-58],[-47,-58],[-47,-62]]],["landcover","grass",0,[[-45,-55],[-45,-45],[-44,-45],[-41,-41],[-36,-45],[-39,-55],[-45,-55]]],["landcover","grass",0,[[-55,-47],[-48,-45],[-47,-52],[-55,-53],[-55,-47]]],["landcover","grass",0,[[-26,-13],[-25,-8],[-22,-5],[-19,-6],[-17,-9],[-18,-14],[-26,-13]]],["landcover","grass",0,[[-60,-7],[-30,-7],[-30,-10],[-34,-14],[-59,-14],[-60,-7]]],["landcover","grass",0,[[10,-5],[11,-12],[-8,-13],[-11,-9],[-11,-6],[10,-5]]],["landcover","grass",0,[[4,-30],[1,-29],[2,-17],[9,-17],[10,-54],[-1,-54],[-4,-44],[0,-41],[1,-43],[1,-52],[9,-52],[9,-30],[4,-30]]],["landcover","grass",0,[[-33,-21],[-22,-17],[-8,-20],[-8,-36],[-33,-36],[-34,-33],[-33,-21]]],["landcover","grass",0,[[-55,-21],[-53,-18],[-44,-18],[-44,-30],[-55,-31],[-55,-21]]],["landcover","grass",0,[[-60,186],[-36,186],[-34,184],[-32,67],[-47,96],[-38,102],[-90,183],[-69,185],[-40,139],[-34,143],[-60,186]]],["landcover","grass",0,[[72,78],[67,78],[67,69],[72,69],[72,60],[60,56],[58,58],[64,66],[66,82],[73,87],[79,87],[79,81],[75,81],[72,78]]],["landcover","grass",0,[[107,83],[107,87],[113,99],[113,110],[117,110],[117,83],[107,83]]],["landcover","grass",0,[[100,119],[96,120],[84,131],[66,136],[57,150],[48,156],[47,178],[71,179],[72,141],[95,141],[95,179],[116,179],[117,119],[100,119]]],["landcover","grass",0,[[38,178],[38,155],[27,151],[20,155],[17,168],[4,177],[38,178]]],["landcover","grass",0,[[15,142],[18,139],[23,122],[35,112],[48,110],[57,92],[58,82],[57,77],[39,65],[37,57],[31,52],[22,53],[19,57],[19,61],[33,64],[32,82],[15,82],[15,67],[11,70],[4,71],[-4,79],[-6,91],[-6,114],[-8,121],[-4,121],[-2,120],[11,98],[26,108],[13,130],[8,135],[2,138],[-8,139],[-9,173],[0,173],[9,169],[14,161],[15,156],[14,153],[10,149],[10,160],[-8,160],[-8,140],[11,140],[11,142],[15,142]]],["landcover","grass",0,[[60,93],[54,107],[57,110],[72,116],[75,115],[83,106],[93,100],[91,93],[74,94],[68,93],[60,87],[60,93]]],["landcover","grass",0,[[113,68],[117,68],[104,68],[104,78],[113,78],[113,68]]],["landcover","grass",0,[[-1,128],[-9,129],[-9,131],[0,130],[4,128],[19,104],[18,103],[5,124],[-1,128]]],["landcover","grass",0,[[64,123],[57,118],[43,121],[49,123],[58,130],[64,127],[64,123]]],["landcover","grass",0,[[67,129],[73,129],[73,126],[67,122],[67,129]]],["landcover","grass",0,[[82,179],[83,180],[84,179],[85,141],[82,141],[82,179]]],["landcover","grass",0,[[403,523],[402,521],[380,520],[379,522],[403,523]]],["landcover","grass",0,[[342,519],[342,522],[374,522],[374,520],[342,519]]],["landcover","grass",0,[[370,417],[355,417],[355,418],[370,419],[370,417]]],["landcover","grass",0,[[390,419],[407,419],[407,418],[390,418],[390,419]]],["landcover","grass",0,[[340,462],[339,502],[337,502],[338,429],[335,427],[334,510],[339,510],[340,462]]],["landcover","grass",0,[[418,489],[418,502],[411,503],[411,496],[414,495],[414,492],[410,495],[410,510],[420,510],[421,496],[427,496],[427,510],[448,511],[448,497],[444,496],[441,492],[439,492],[439,486],[422,486],[418,489]]],["landcover","grass",0,[[436,448],[427,446],[431,464],[426,482],[439,482],[440,477],[442,477],[442,474],[449,474],[450,425],[446,425],[446,445],[436,445],[436,448]]],["landcover","grass",0,[[431,425],[428,425],[427,440],[423,440],[425,444],[434,443],[434,445],[436,445],[436,432],[431,425]]],["landcover","grass",0,[[381,431],[408,431],[408,424],[381,424],[381,431]]],["landcover","grass",0,[[359,424],[358,424],[369,437],[376,432],[375,430],[375,432],[372,432],[372,425],[374,425],[374,424],[359,424]]],["landcover","grass",0,[[351,458],[351,454],[358,454],[362,444],[344,433],[344,458],[351,458]]],["landcover","grass",0,[[368,487],[361,477],[356,491],[356,503],[361,503],[361,506],[365,506],[365,509],[401,510],[401,507],[403,507],[404,497],[398,498],[398,503],[395,503],[385,502],[386,497],[380,495],[378,500],[374,502],[375,492],[368,487]]],["landcover","grass",0,[[343,502],[350,503],[350,486],[359,469],[358,466],[351,466],[351,462],[344,462],[343,502]]],["landcover","grass",0,[[417,474],[421,463],[418,453],[408,436],[384,436],[373,441],[376,445],[387,441],[395,441],[401,445],[407,451],[409,458],[408,469],[417,474]]],["landcover","grass",0,[[364,457],[364,467],[368,477],[374,485],[384,490],[394,491],[404,488],[414,480],[404,474],[397,479],[390,482],[383,480],[376,477],[370,468],[369,457],[371,450],[368,448],[364,457]]],["landcover","grass",0,[[373,464],[379,474],[390,477],[401,472],[404,464],[405,458],[399,449],[391,445],[388,450],[373,457],[373,464]]],["landcover","grass",0,[[308,365],[308,354],[292,353],[292,365],[308,365]]],["landcover","grass",0,[[282,413],[296,414],[296,403],[307,403],[308,381],[296,381],[296,395],[282,395],[282,413]]],["landcover","grass",0,[[249,485],[229,484],[228,496],[249,497],[249,485]]],["landcover","grass",0,[[294,498],[294,492],[298,491],[298,486],[276,485],[276,497],[294,498]]],["landcover","grass",0,[[306,442],[307,413],[300,413],[299,442],[306,442]]],["landcover","grass",0,[[196,331],[166,329],[166,332],[196,333],[196,331]]],["landcover","grass",0,[[202,338],[200,340],[200,347],[218,348],[217,344],[221,344],[221,340],[219,338],[202,338]]],["landcover","grass",0,[[242,345],[241,348],[262,348],[262,341],[260,339],[240,339],[238,340],[238,345],[242,345]]],["landcover","grass",0,[[269,341],[269,349],[279,349],[279,342],[269,341]]],["landcover","grass",0,[[154,417],[153,434],[165,435],[165,417],[154,417]]],["landcover","grass",0,[[165,405],[166,381],[154,381],[154,404],[165,405]]],["landcover","grass",0,[[166,376],[166,361],[163,361],[163,352],[166,353],[166,351],[155,351],[154,376],[166,376]]],["landcover","grass",0,[[256,77],[268,77],[268,73],[300,74],[302,69],[256,69],[256,77]]],["landcover","grass",0,[[273,75],[273,78],[277,78],[279,91],[277,95],[272,95],[272,98],[282,98],[282,75],[273,75]]],["landcover","grass",0,[[291,-91],[284,-84],[286,-80],[292,-83],[291,-91],[299,-90],[299,-84],[286,-78],[288,-61],[291,-57],[295,-57],[295,-61],[300,-61],[298,-44],[294,-41],[303,-35],[306,-35],[312,-39],[314,-93],[309,-93],[309,-100],[303,-99],[291,-91]]],["landcover","grass",0,[[285,-97],[285,-127],[276,-127],[275,-121],[271,-121],[267,-113],[274,-106],[284,-86],[304,-103],[305,-113],[302,-118],[302,-123],[305,-132],[304,-136],[302,-137],[292,-138],[292,-96],[285,-97]]],["landcover","grass",0,[[265,-87],[264,-72],[271,-72],[271,-66],[258,-65],[258,-60],[265,-60],[265,-46],[271,-46],[270,-41],[262,-41],[262,-47],[259,-47],[259,-31],[261,-30],[291,-29],[292,-37],[283,-48],[283,-74],[279,-87],[265,-87]]],["landcover","grass",0,[[246,136],[224,135],[224,153],[225,154],[247,157],[252,153],[261,143],[262,123],[255,123],[255,118],[257,118],[258,79],[253,79],[253,75],[248,74],[246,136]]],["landcover","wood",0,[[165,-93],[211,-93],[212,-127],[209,-130],[202,-131],[199,-128],[191,-128],[191,-95],[184,-95],[185,-127],[180,-127],[165,-111],[165,-93]]],["landcover","wood",0,[[177,168],[179,168],[180,134],[187,134],[186,167],[193,167],[198,171],[204,171],[207,168],[207,132],[160,131],[160,149],[177,168]]],["landcover","wood",0,[[176,-76],[158,-76],[158,-38],[165,-37],[165,-42],[174,-42],[176,-76]]],["landcover","wood",0,[[172,77],[163,77],[163,72],[156,72],[154,115],[172,115],[172,77]]],["landcover","grass",0,[[225,-100],[228,-103],[229,-122],[226,-122],[225,-100]]],["landcover","grass",0,[[294,-28],[302,-27],[304,-25],[312,-24],[312,-26],[294,-36],[294,-28]]],["landcover","grass",0,[[255,-75],[250,-75],[250,-68],[254,-68],[255,-75]]],["landcover","grass",0,[[254,-62],[254,-67],[250,-67],[250,-62],[254,-62]]],["landcover","grass",0,[[255,-49],[255,-52],[250,-52],[250,-49],[255,-49]]],["landcover","grass",0,[[250,-35],[250,-31],[258,-31],[258,-35],[250,-35]]],["landcover","grass",0,[[256,-82],[256,-87],[254,-87],[254,-102],[235,-103],[235,-95],[251,-94],[250,-82],[256,-82]]],["landcover","grass",0,[[260,-115],[263,-114],[266,-117],[264,-121],[262,-121],[260,-115]]],["landcover","grass",0,[[297,164],[299,164],[302,162],[300,160],[297,160],[297,164]]],["landcover","grass",0,[[238,175],[240,177],[243,176],[245,175],[245,172],[247,172],[246,175],[250,173],[250,175],[252,175],[253,173],[253,176],[256,176],[256,170],[243,167],[242,170],[238,169],[238,175]]],["landcover","grass",0,[[233,177],[235,170],[231,168],[231,172],[229,172],[229,174],[226,174],[227,171],[225,171],[223,180],[232,180],[233,177]]],["landcover","grass",0,[[335,400],[339,403],[341,324],[337,324],[335,400]]],["landcover","grass",0,[[349,324],[343,324],[343,331],[349,331],[349,324]]],["landcover","grass",0,[[348,371],[346,371],[345,383],[348,383],[348,371]]],["landcover","grass",0,[[345,396],[348,396],[348,386],[345,386],[345,396]]],["landcover","grass",0,[[342,396],[344,396],[345,387],[342,391],[342,396]]],["landcover","grass",0,[[342,389],[345,383],[345,375],[342,376],[342,389]]],["landcover","grass",0,[[349,367],[350,343],[343,343],[342,375],[345,367],[349,367]]],["landcover","grass",0,[[357,396],[356,403],[372,402],[382,399],[427,400],[427,398],[357,396]]],["landcover","grass",0,[[459,341],[459,334],[440,333],[440,340],[459,341]]],["landcover","grass",0,[[474,397],[460,397],[460,399],[474,400],[474,397]]],["landcover","grass",0,[[460,401],[460,406],[492,407],[492,402],[460,401]]],["landcover","grass",0,[[502,402],[502,407],[520,407],[520,402],[502,402]]],["landcover","grass",0,[[451,397],[437,397],[437,399],[451,399],[451,397]]],["landcover","grass",0,[[437,405],[451,405],[451,401],[437,400],[437,405]]],["landcover","grass",0,[[438,393],[460,393],[460,385],[438,385],[438,393]]],["landcover","grass",0,[[339,308],[341,308],[342,269],[340,269],[339,308]]],["landcover","grass",0,[[343,223],[341,223],[341,259],[342,259],[343,223]]],["landcover","grass",0,[[351,297],[349,297],[347,299],[350,302],[353,300],[351,297]]],["landcover","grass",0,[[354,222],[348,223],[349,228],[355,227],[354,222]]],["landcover","grass",0,[[385,404],[380,406],[374,449],[427,408],[427,405],[385,404]]],["landcover","grass",0,[[360,-12],[351,-12],[350,14],[359,16],[360,-12]]],["landcover","grass",0,[[350,28],[359,27],[359,21],[350,19],[350,28]]],["landcover","grass",0,[[349,64],[358,64],[358,32],[350,34],[349,64]]],["landcover","grass",0,[[371,38],[369,30],[364,31],[364,42],[371,38]]],["landcover","grass",0,[[365,45],[365,56],[373,57],[373,45],[371,43],[365,45]]],["landcover","grass",0,[[432,1],[432,-11],[428,-11],[428,-7],[422,-7],[421,8],[432,1]]],["landcover","grass",0,[[396,21],[394,20],[394,9],[401,10],[406,6],[416,11],[406,2],[393,1],[386,3],[381,7],[375,18],[396,22],[400,21],[396,21]]],["landcover","grass",0,[[373,12],[382,0],[395,-4],[395,-11],[371,-12],[371,5],[364,5],[365,-12],[363,-12],[363,17],[371,18],[373,12]]],["landcover","grass",0,[[400,-11],[400,-4],[411,0],[420,6],[420,-11],[400,-11]]],["landcover","grass",0,[[388,51],[395,53],[405,51],[411,48],[416,43],[420,34],[401,29],[401,38],[396,38],[389,45],[387,45],[384,49],[388,51]]],["landcover","grass",0,[[394,65],[394,57],[384,55],[375,49],[375,64],[394,65]]],["landcover","grass",0,[[423,65],[424,47],[430,47],[429,64],[431,64],[432,35],[423,34],[421,41],[416,49],[410,53],[398,57],[398,65],[423,65]]],["landcover","grass",0,[[369,-45],[373,-36],[382,-40],[384,-35],[388,-37],[386,-42],[390,-44],[388,-50],[383,-49],[377,-64],[372,-63],[374,-60],[369,-58],[372,-51],[376,-53],[377,-49],[369,-45]]],["landcover","grass",0,[[370,-89],[370,-75],[374,-75],[374,-78],[371,-78],[371,-89],[370,-89]]],["landcover","grass",0,[[393,-73],[396,-72],[395,-64],[401,-63],[402,-65],[397,-66],[399,-74],[394,-75],[393,-73]]],["landcover","grass",0,[[411,-64],[405,-65],[404,-63],[416,-61],[418,-79],[414,-79],[411,-64]]],["landcover","grass",0,[[407,-31],[408,-50],[414,-50],[414,-31],[417,-31],[416,-42],[417,-42],[418,-54],[395,-58],[394,-53],[404,-31],[407,-31]]],["landcover","grass",0,[[362,-135],[361,-137],[353,-137],[352,-127],[355,-127],[355,-120],[352,-120],[352,-101],[362,-103],[362,-135]]],["landcover","grass",0,[[351,-69],[354,-69],[354,-61],[351,-61],[351,-35],[360,-39],[361,-88],[352,-86],[351,-69]]],["landcover","grass",0,[[519,-174],[519,-180],[506,-180],[505,-170],[520,-170],[520,-174],[519,-174]]],["landcover","grass",0,[[478,-170],[479,-175],[467,-170],[478,-170]]],["landcover","grass",0,[[486,-180],[487,-183],[475,-183],[474,-176],[486,-180]]],["landcover","grass",0,[[411,-185],[411,-174],[421,-173],[422,-185],[411,-185]]],["landcover","grass",0,[[469,-183],[462,-178],[454,-175],[454,-173],[466,-173],[473,-175],[473,-183],[469,-183]]],["landcover","grass",0,[[443,-173],[443,-175],[428,-184],[423,-185],[422,-173],[443,-173]]],["landcover","grass",0,[[281,-173],[291,-169],[298,-169],[298,-172],[291,-172],[282,-175],[251,-175],[251,-173],[281,-173]]],["landcover","grass",0,[[227,-228],[233,-223],[233,-196],[235,-196],[235,-228],[231,-228],[231,-240],[186,-241],[180,-234],[224,-234],[227,-231],[227,-228]]],["landcover","grass",0,[[226,-175],[206,-175],[206,-174],[225,-174],[226,-175]]],["landcover","grass",0,[[176,-176],[176,-172],[197,-173],[197,-175],[176,-176]]],["landcover","grass",0,[[176,-183],[197,-183],[197,-189],[176,-189],[176,-183]]],["landcover","grass",0,[[206,-183],[226,-182],[226,-189],[206,-189],[206,-183]]],["landcover","grass",0,[[505,-167],[505,-166],[520,-165],[520,-167],[505,-167]]],["landcover","grass",0,[[443,-168],[405,-169],[443,-167],[443,-168]]],["landcover","grass",0,[[381,-248],[364,-248],[364,-253],[360,-253],[360,-244],[371,-244],[371,-238],[381,-236],[381,-248]]],["landcover","grass",0,[[380,-228],[374,-228],[376,-202],[380,-199],[380,-228]]],["landcover","grass",0,[[380,-193],[374,-196],[370,-204],[370,-197],[365,-197],[365,-195],[363,-195],[363,-192],[380,-192],[380,-193]]],["landcover","grass",0,[[381,-174],[381,-188],[363,-188],[362,-174],[381,-174]]],["landcover","grass",0,[[316,-196],[315,-193],[338,-192],[338,-193],[330,-195],[316,-196]]],["landcover","grass",0,[[264,-242],[269,-251],[273,-251],[278,-255],[259,-256],[259,-247],[254,-247],[254,-230],[260,-230],[264,-242]]],["landcover","grass",0,[[272,-245],[266,-230],[273,-230],[272,-240],[279,-240],[279,-246],[287,-246],[287,-249],[298,-249],[298,-254],[280,-254],[272,-245]]],["landcover","grass",0,[[293,-194],[293,-197],[278,-198],[279,-205],[271,-206],[273,-207],[273,-215],[265,-215],[268,-205],[275,-194],[293,-194]]],["landcover","grass",0,[[253,-216],[253,-205],[258,-205],[258,-197],[261,-197],[261,-194],[268,-194],[263,-202],[259,-216],[253,-216]]],["landcover","grass",0,[[311,-175],[350,-175],[350,-188],[337,-189],[325,-181],[311,-177],[311,-175]]],["landcover","grass",0,[[283,-184],[277,-189],[249,-190],[249,-180],[282,-179],[291,-176],[299,-176],[299,-177],[283,-184]]],["landcover","grass",0,[[376,-170],[363,-170],[363,-168],[376,-168],[376,-170]]],["landcover","grass",0,[[350,-168],[350,-170],[326,-171],[326,-169],[350,-168]]],["landcover","grass",0,[[321,-171],[311,-171],[311,-169],[321,-169],[321,-171]]],["landcover","grass",0,[[427,-360],[427,-358],[439,-358],[439,-360],[427,-360]]],["landcover","grass",0,[[427,-356],[427,-353],[439,-352],[439,-355],[427,-356]]],["landcover","grass",0,[[451,-352],[451,-355],[441,-355],[441,-352],[451,-352]]],["landcover","grass",0,[[462,-352],[462,-355],[453,-355],[453,-352],[462,-352]]],["landcover","grass",0,[[475,-352],[475,-355],[464,-355],[463,-352],[475,-352]]],["landcover","grass",0,[[486,-352],[486,-354],[477,-355],[477,-352],[486,-352]]],["landcover","grass",0,[[516,-351],[516,-354],[508,-354],[508,-351],[516,-351]]],["landcover","grass",0,[[516,-356],[516,-359],[506,-359],[506,-356],[516,-356]]],["landcover","grass",0,[[441,-360],[441,-357],[451,-357],[451,-360],[441,-360]]],["landcover","grass",0,[[448,51],[454,51],[454,48],[448,48],[448,51]]],["landcover","grass",0,[[443,49],[444,55],[444,50],[448,48],[448,38],[441,38],[441,49],[443,49]]],["landcover","grass",0,[[439,38],[436,38],[436,55],[438,55],[439,38]]],["landcover","grass",0,[[513,39],[513,44],[520,44],[520,40],[513,39]]],["landcover","grass",0,[[461,9],[455,14],[463,14],[465,9],[461,9]]],["landcover","grass",0,[[459,8],[459,5],[450,5],[450,11],[455,11],[459,8]]],["landcover","grass",0,[[444,11],[446,10],[446,4],[436,4],[436,10],[437,11],[444,11]]],["landcover","grass",0,[[494,194],[490,196],[520,197],[520,194],[494,194]]],["landcover","grass",0,[[-93,285],[-83,271],[-78,268],[-68,267],[-64,268],[-55,273],[-46,286],[-37,294],[-35,301],[-34,217],[-67,216],[-67,225],[-106,295],[-93,285]]],["landcover","grass",0,[[-99,496],[-101,497],[-97,497],[-97,480],[-99,482],[-99,496]]],["landcover","grass",0,[[-97,499],[-120,498],[-120,501],[-116,505],[-97,506],[-97,499]]],["landcover","grass",0,[[-174,504],[-159,504],[-154,500],[-154,498],[-174,497],[-174,504]]],["landcover","grass",0,[[-206,503],[-183,504],[-183,496],[-192,495],[-191,484],[-198,484],[-203,478],[-203,475],[-215,472],[-219,481],[-209,482],[-203,489],[-204,498],[-208,501],[-206,503]]],["landcover","grass",0,[[-203,466],[-197,462],[-193,462],[-193,453],[-191,451],[-190,437],[-195,435],[-197,439],[-195,440],[-206,458],[-205,458],[-211,469],[-209,470],[-210,472],[-203,473],[-203,466]]],["landcover","grass",0,[[-153,372],[-139,348],[-144,345],[-157,370],[-153,372]]],["landcover","grass",0,[[-177,430],[-183,440],[-183,442],[-177,438],[-177,434],[-174,432],[-177,430]]],["landcover","grass",0,[[-191,428],[-185,429],[-182,423],[-174,428],[-167,426],[-167,424],[-151,397],[-162,391],[-163,392],[-160,395],[-159,400],[-162,404],[-166,406],[-171,405],[-172,403],[-173,396],[-191,428]]],["landcover","grass",0,[[-107,424],[-107,428],[-103,428],[-101,433],[-97,433],[-108,421],[-107,424]]],["landcover","grass",0,[[-153,416],[-144,416],[-145,401],[-154,417],[-153,416]]],["landcover","grass",0,[[-126,416],[-117,416],[-126,411],[-126,416]]],["landcover","grass",0,[[-136,350],[-149,373],[-143,378],[-129,354],[-136,350]]],["landcover","grass",0,[[-103,328],[-119,319],[-130,340],[-118,346],[-111,332],[-105,331],[-103,328]]],["landcover","grass",0,[[-128,314],[-139,335],[-133,338],[-122,317],[-128,314]]],["landcover","grass",0,[[-123,305],[-117,308],[-72,227],[-80,227],[-123,305]]],["landcover","grass",0,[[-72,277],[-64,276],[-55,279],[-61,273],[-68,270],[-80,274],[-88,282],[-79,281],[-72,277]]],["landcover","grass",0,[[-68,283],[-56,287],[-51,294],[-51,289],[-57,281],[-67,279],[-73,281],[-68,283]]],["landcover","grass",0,[[-87,286],[-94,294],[-94,300],[-89,309],[-86,292],[-82,285],[-87,286]]],["landcover","grass",0,[[-47,292],[-48,299],[-45,307],[-47,314],[-50,319],[-41,313],[-38,303],[-40,295],[-48,288],[-47,292]]],["landcover","grass",0,[[-68,322],[-79,322],[-86,317],[-84,323],[-76,329],[-66,329],[-59,323],[-68,322]]],["landcover","grass",0,[[-51,303],[-55,309],[-57,315],[-65,320],[-59,320],[-51,315],[-48,311],[-50,300],[-51,303]]],["landcover","grass",0,[[-80,294],[-77,293],[-72,287],[-67,287],[-73,284],[-80,286],[-83,289],[-84,298],[-80,294]]],["landcover","grass",0,[[-73,318],[-83,309],[-86,302],[-87,308],[-84,316],[-78,319],[-71,319],[-73,318]]],["landcover","grass",0,[[-63,311],[-66,311],[-68,313],[-74,313],[-71,317],[-65,318],[-60,315],[-58,309],[-63,311]]],["landcover","grass",0,[[-53,302],[-52,295],[-54,291],[-63,288],[-60,292],[-60,297],[-57,300],[-55,306],[-53,302]]],["landcover","grass",0,[[-81,299],[-82,303],[-78,308],[-77,297],[-81,299]]],["landcover","grass",0,[[-69,294],[-67,295],[-64,295],[-64,292],[-67,290],[-70,291],[-72,293],[-69,294]]],["landcover","grass",0,[[-61,300],[-65,305],[-66,304],[-64,301],[-64,299],[-67,299],[-73,296],[-74,307],[-73,309],[-61,307],[-59,305],[-61,300]]],["landcover","grass",0,[[-108,319],[-111,309],[-110,302],[-118,317],[-104,324],[-108,319]]],["landcover","grass",0,[[-78,335],[-84,332],[-96,328],[-70,342],[-78,335]]],["landcover","grass",0,[[-51,346],[-56,347],[-61,347],[-54,351],[-46,343],[-51,346]]],["landcover","grass",0,[[-35,324],[-35,307],[-41,319],[-41,334],[-35,324]]],["landcover","grass",0,[[-70,339],[-62,344],[-58,345],[-49,341],[-44,331],[-44,319],[-55,324],[-64,332],[-73,333],[-77,332],[-70,339]]],["landcover","grass",0,[[-104,298],[-106,301],[-108,309],[-103,320],[-83,329],[-87,325],[-91,312],[-97,301],[-97,292],[-104,298]]],["landcover","grass",0,[[19,229],[21,230],[22,225],[24,225],[24,222],[26,221],[26,217],[19,217],[19,229]]],["landcover","grass",0,[[60,220],[62,226],[65,226],[65,231],[66,219],[60,220]]],["landcover","grass",0,[[100,257],[104,257],[105,226],[112,226],[112,253],[117,251],[118,221],[114,218],[98,218],[98,234],[90,234],[91,219],[76,219],[75,221],[88,221],[88,239],[100,239],[100,257]]],["landcover","grass",0,[[-20,234],[-2,235],[-2,219],[8,219],[9,217],[-5,216],[-5,233],[-12,233],[-12,215],[-16,215],[-19,218],[-20,234]]],["landcover","grass",0,[[-16,255],[-15,250],[-19,249],[-19,238],[-15,236],[-21,236],[-21,255],[-16,255]]],["landcover","grass",0,[[-16,271],[-21,271],[-21,299],[-17,299],[-16,271]]],["landcover","grass",0,[[-129,376],[-131,369],[-124,357],[-125,355],[-135,372],[-133,378],[-130,380],[-129,376]]],["landcover","grass",0,[[-94,395],[-96,398],[-89,402],[-85,401],[-94,395]]],["landcover","grass",0,[[-86,412],[-81,415],[-77,415],[-74,412],[-74,407],[-81,403],[-86,412]]],["landcover","grass",0,[[-74,482],[-74,496],[-70,496],[-70,482],[-74,482]]],["landcover","grass",0,[[99,309],[116,309],[116,305],[108,305],[108,301],[105,301],[105,308],[99,308],[99,309]]],["landcover","grass",0,[[99,291],[104,291],[116,295],[104,286],[99,286],[99,291]]],["landcover","grass",0,[[198,333],[197,352],[217,352],[217,344],[242,345],[242,352],[262,353],[262,334],[317,335],[317,308],[144,304],[143,332],[198,333]]],["landcover","grass",0,[[519,489],[514,489],[512,493],[518,493],[519,489]]],["landcover","grass",0,[[509,515],[509,512],[512,512],[512,504],[507,503],[507,485],[506,485],[505,515],[509,515]]],["transportation","path",0,[[-27,533],[125,537],[125,525],[-27,522],[-27,533]]],["transportation","path",0,[[296,-345],[296,-320],[262,-321],[260,-134]]],["transportation","secondary",0,[[245,-420],[111,-169],[-103,217]]],["transportation","secondary",0,[[-96,221],[118,-166],[254,-420]]],["transportation","path",0,[[-73,408],[-72,377],[-5,313],[94,315]]],["transportation","path",0,[[94,315],[99,315]]],["transportation","path",0,[[99,311],[94,315]]],["transportation","path",0,[[94,315],[94,315]]],["transportation","path",0,[[197,350],[190,349]]],["transportation","path",0,[[166,451],[166,444]]],["transportation","path",0,[[186,472],[186,474]]],["transportation","path",0,[[186,474],[186,479]]],["transportation","path",0,[[193,474],[186,474]]],["transportation","path",0,[[186,474],[179,474]]],["transportation","path",0,[[263,482],[263,483]]],["transportation","path",0,[[263,483],[263,492]]],["transportation","path",0,[[269,484],[263,483]]],["transportation","path",0,[[263,483],[257,483]]],["transportation","path",0,[[230,352],[230,350]]],["transportation","path",0,[[230,350],[230,344]]],["transportation","path",0,[[241,351],[230,350]]],["transportation","path",0,[[230,350],[217,350]]],["transportation","path",0,[[269,351],[262,351]]],["transportation","path",0,[[289,373],[291,373]]],["transportation","path",0,[[291,373],[296,373]]],["transportation","path",0,[[291,365],[291,373]]],["transportation","path",0,[[291,373],[290,380]]],["transportation","path",0,[[297,443],[297,450]]],["transportation","path",0,[[297,450],[297,456]]],["transportation","path",0,[[295,450],[297,450]]],["transportation","path",0,[[297,450],[306,450]]],["transportation","path",0,[[499,-339],[487,-339]]],["transportation","path",0,[[499,-271],[499,-339]]],["transportation","path",0,[[499,-339],[499,-347]]],["transportation","path",0,[[260,-134],[238,-134]]],["transportation","path",0,[[261,-224],[266,-224]]],["transportation","path",0,[[-176,-360],[-174,-420]]],["transportation","service",0,[[-21,112],[-18,95]]],["transportation","service",0,[[-30,88],[-43,99]]],["transportation","service",0,[[21,237],[64,238]]],["transportation","service",0,[[-104,396],[-123,386]]],["transportation","path",0,[[29,500],[-1,500]]],["transportation","service",0,[[107,267],[106,281]]],["transportation","minor",0,[[-37,141],[168,-245]]],["transportation","minor",0,[[113,-190],[-43,99]]],["transportation","path",0,[[-28,208],[-29,335]]],["transportation","path",0,[[220,318],[218,325],[220,328],[225,331],[238,330],[240,328],[242,325],[240,319]]],["transportation","path",0,[[240,319],[235,316],[223,316],[220,318]]],["transportation","path",0,[[220,318],[144,317]]],["transportation","path",0,[[313,320],[240,319]]],["transportation","path",0,[[465,318],[464,395],[354,393]]],["transportation","path",0,[[202,-179],[202,-197]]],["transportation","path",0,[[276,-192],[265,-210],[265,-228],[271,-246],[283,-258]]],["transportation","path",0,[[264,-222],[243,-222]]],["transportation","path",0,[[499,-275],[508,-275]]],["transportation","path",0,[[-193,263],[-189,271],[-188,282],[-199,294],[-211,325],[-266,331],[-301,338]]],["transportation","path",0,[[193,352],[193,356]]],["transportation","path",0,[[168,447],[173,447],[174,355],[193,356]]],["transportation","path",0,[[193,356],[265,357],[265,353]]],["transportation","service",0,[[222,-301],[231,-302],[252,-293],[268,-291],[281,-293],[289,-297],[296,-304],[299,-309],[301,-318],[299,-327],[295,-333],[289,-338],[278,-339],[250,-334],[236,-319],[228,-316],[222,-318]]],["transportation","path",0,[[382,-189],[381,-172],[291,-174],[282,-177],[159,-180],[159,-194]]],["transportation","path",0,[[364,-143],[354,393]]],["transportation","path",0,[[383,-260],[383,-255]]],["transportation","path",0,[[403,-261],[402,-171]]],["transportation","path",0,[[46,-152],[125,-148],[122,0]]],["transportation","path",0,[[-58,-17],[-55,-154],[25,-152]]],["transportation","path",0,[[-50,355],[-128,311]]],["transportation","path",0,[[382,-189],[383,-255],[252,-258]]],["transportation","path",0,[[252,-258],[189,-259]]],["transportation","path",0,[[251,-192],[252,-258]]],["transportation","path",0,[[508,-284],[507,-287],[503,-287],[508,-275]]],["transportation","service",0,[[189,345],[138,344]]],["transportation","service",0,[[395,-251],[363,-251]]],["transportation","service",0,[[-34,-41],[-38,-36],[-38,-23],[-35,-18],[-32,-16],[-11,-16],[-5,-19],[-4,-33],[-5,-39],[-11,-44],[-20,-46],[-28,-45],[-34,-41]]],["transportation","service",0,[[374,-214],[375,-199],[377,-196],[394,-194]]],["transportation","path",0,[[382,-189],[159,-194]]],["transportation","service",0,[[-113,517],[-129,500],[-146,500],[-162,515]]],["transportation","service",0,[[46,520],[37,511],[-12,510],[-21,519]]],["transportation","minor",0,[[422,289],[422,304]]],["transportation","service",0,[[-65,-238],[71,-235]]],["transportation","service",0,[[36,-279],[38,-383]]],["transportation","service",0,[[71,-235],[116,-208]]],["transportation","service",0,[[34,-165],[34,-196],[50,-196],[71,-235]]],["transportation","service",0,[[71,-235],[91,-276],[119,-321]]],["transportation","service",0,[[119,-321],[152,-380]]],["transportation","service",0,[[-360,452],[-305,453],[-308,507]]],["transportation","service",0,[[-281,408],[-360,407]]],["transportation","service",0,[[-360,234],[-335,232]]],["transportation","service",0,[[-171,248],[-172,208],[-157,181]]],["transportation","service",0,[[167,-296],[119,-321]]],["transportation","service",0,[[-64,-282],[91,-276]]],["transportation","service",0,[[-14,-260],[-14,-236]]],["transportation","service",0,[[429,289],[422,289]]],["transportation","service",0,[[350,-282],[396,-282]]],["transportation","service",0,[[462,-384],[463,-420]]],["transportation","service",0,[[-257,-391],[-258,-341],[-123,-338],[-121,-387]]],["transportation","service",0,[[37,-154],[37,-165]]],["transportation","service",0,[[94,143],[93,199]]],["transportation","service",0,[[82,189],[82,199]]],["transportation","service",0,[[-14,130],[-24,129]]],["transportation","service",0,[[-158,420],[-158,416],[-141,388]]],["transportation","service",0,[[-67,451],[-83,451]]],["transportation","service",0,[[97,453],[125,454]]],["transportation","service",0,[[98,381],[126,382]]],["transportation","service",0,[[443,431],[443,413]]],["transportation","service",0,[[437,431],[431,421],[431,412]]],["transportation","service",0,[[514,522],[514,531]]],["transportation","service",0,[[423,510],[423,530]]],["transportation","service",0,[[439,-27],[428,-28]]],["transportation","service",0,[[435,155],[424,155]]],["transportation","service",0,[[411,-48],[410,-22]]],["transportation","service",0,[[230,-219],[230,-178],[233,-159]]],["transportation","service",0,[[411,-224],[403,-225],[400,-221],[395,-221]]],["transportation","service",0,[[423,-281],[396,-282]]],["transportation","service",0,[[-305,453],[-281,408],[-244,349]]],["transportation","service",0,[[-360,95],[-112,104]]],["transportation","service",0,[[-94,68],[-360,59]]],["transportation","service",0,[[-134,140],[-360,132]]],["transportation","service",0,[[-360,171],[-157,181],[-107,206]]],["transportation","path",0,[[190,-268],[520,-262]]],["transportation","path",0,[[-360,-384],[-318,-383]]],["transportation","path",0,[[-70,-374],[-80,-7]]],["transportation","path",0,[[-360,24],[-38,36],[-35,38]]],["transportation","path",0,[[147,548],[152,506],[146,506],[144,503],[29,500]]],["transportation","path",0,[[-1,500],[-60,498]]],["transportation","path",0,[[-60,498],[-77,498]]],["transportation","path",0,[[-72,539],[54,546],[147,548]]],["transportation","path",0,[[147,548],[161,546],[316,549],[329,552],[337,548],[429,549],[520,553]]],["transportation","path",0,[[-60,498],[-68,504]]],["transportation","path",0,[[-91,539],[-76,540]]],["transportation","path",0,[[-263,541],[-242,533],[-112,537],[-94,539]]],["transportation","path",0,[[-226,497],[-170,388],[-164,386],[-105,420],[-96,430],[-93,448],[-93,503]]],["transportation","path",0,[[-160,369],[-73,212],[-66,207],[94,210],[118,212]]],["transportation","path",0,[[343,189],[315,189]]],["transportation","path",0,[[315,189],[213,183],[158,185],[155,38],[163,-148],[183,-149],[238,-144],[316,-143],[314,130],[320,135],[318,185],[315,189]]],["transportation","path",0,[[315,189],[314,215],[318,217],[341,218]]],["transportation","path",0,[[348,-143],[520,-143]]],["transportation","path",0,[[159,-194],[159,-203],[220,-318],[249,-368],[253,-370],[383,-366]]],["transportation","path",0,[[383,-366],[409,-365]]],["transportation","path",0,[[409,-365],[520,-362]]],["transportation","path",0,[[409,-365],[409,-394]]],["transportation","path",0,[[409,-394],[409,-394]]],["transportation","path",0,[[383,-366],[383,-395]]],["transportation","path",0,[[383,-395],[383,-395]]],["transportation","path",0,[[262,-404],[271,-420]]],["transportation","path",0,[[520,-390],[409,-394]]],["transportation","path",0,[[409,-394],[383,-395]]],["transportation","path",0,[[383,-395],[266,-398],[262,-404]]],["transportation","path",0,[[262,-404],[234,-420]]],["transportation","path",0,[[60,-420],[59,-372]]],["transportation","path",0,[[47,-372],[48,-411]]],["transportation","path",0,[[-77,-416],[-77,-377]]],["transportation","path",0,[[-70,-374],[-48,-375],[47,-372]]],["transportation","path",0,[[47,-372],[195,-367],[197,-366],[197,-361],[116,-216],[86,-234]]],["transportation","path",0,[[-57,-374],[-60,-238],[-58,-200]]],["transportation","path",0,[[-94,-349],[-95,-345]]],["transportation","path",0,[[-112,-378],[-113,-345]]],["transportation","path",0,[[-113,-345],[-114,-303]]],["transportation","path",0,[[-114,-303],[-117,-226]]],["transportation","path",0,[[-117,-226],[-117,-192]]],["transportation","path",0,[[-145,-357],[-140,-356]]],["transportation","path",0,[[-140,-356],[-140,-356]]],["transportation","path",0,[[-177,-358],[-176,-360]]],["transportation","path",0,[[-177,-364],[-171,-379]]],["transportation","path",0,[[-192,-360],[-192,-358]]],["transportation","path",0,[[-192,-358],[-192,-356]]],["transportation","path",0,[[-192,-358],[-167,-357],[-167,-362]]],["transportation","path",0,[[-233,-361],[-233,-361]]],["transportation","path",0,[[-233,-361],[-214,-360]]],["transportation","path",0,[[-233,-357],[-214,-357]]],["transportation","path",0,[[-238,-381],[-232,-370],[-233,-361]]],["transportation","path",0,[[-233,-361],[-233,-357]]],["transportation","path",0,[[-233,-357],[-237,-349],[-238,-341]]],["transportation","path",0,[[-232,-366],[-177,-364]]],["transportation","path",0,[[-177,-364],[-169,-364]]],["transportation","path",0,[[-279,-363],[-276,-360],[-279,-357],[-282,-358],[-279,-363]]],["transportation","path",0,[[-279,-363],[-281,-367],[-283,-367],[-290,-368],[-298,-365],[-307,-369],[-314,-366],[-314,-360],[-303,-351],[-303,-345]]],["transportation","path",0,[[-303,-345],[-303,-345]]],["transportation","path",0,[[-317,-345],[-303,-345]]],["transportation","path",0,[[-303,-345],[-284,-344]]],["transportation","path",0,[[-284,-339],[-284,-344]]],["transportation","path",0,[[-284,-344],[-283,-346]]],["transportation","path",0,[[-283,-346],[-278,-357]]],["transportation","path",0,[[-284,-346],[-283,-346]]],["transportation","path",0,[[-283,-346],[-258,-344]]],["transportation","path",0,[[-298,-296],[-281,-285]]],["transportation","path",0,[[-281,-275],[-283,-317]]],["transportation","path",0,[[-283,-317],[-284,-331]]],["transportation","path",0,[[-284,-331],[-278,-330],[-274,-332],[-276,-340],[-281,-341],[-284,-338],[-285,-335],[-284,-331]]],["transportation","path",0,[[-268,-261],[-261,-260]]],["transportation","path",0,[[-275,-261],[-274,-275],[-281,-275]]],["transportation","path",0,[[-281,-275],[-301,-275],[-302,-248],[-277,-247],[-276,-256]]],["transportation","path",0,[[-310,-209],[-310,-210]]],["transportation","path",0,[[-310,-210],[-312,-214],[-314,-233],[-311,-278],[-302,-284],[-295,-308],[-283,-317]]],["transportation","path",0,[[-360,-205],[-331,-203]]],["transportation","path",0,[[-331,-203],[-319,-204],[-312,-208]]],["transportation","path",0,[[-312,-208],[-310,-210]]],["transportation","path",0,[[-310,-210],[-303,-220],[-284,-233],[-275,-242],[-269,-243]]],["transportation","path",0,[[-316,-102],[-316,-106]]],["transportation","path",0,[[-316,-106],[-315,-129],[-322,-136]]],["transportation","path",0,[[-322,-136],[-322,-136]]],["transportation","path",0,[[-271,-118],[-271,-108]]],["transportation","path",0,[[-263,-174],[-318,-176],[-321,-173],[-322,-145],[-324,-141],[-328,-140]]],["transportation","path",0,[[-328,-140],[-360,-141]]],["transportation","path",0,[[-328,-140],[-326,-134]]],["transportation","path",0,[[-326,-134],[-321,-121],[-322,-108]]],["transportation","path",0,[[-331,-199],[-331,-203]]],["transportation","path",0,[[-312,-208],[-312,-208]]],["transportation","path",0,[[-312,-208],[-306,-198]]],["transportation","path",0,[[-272,-197],[-263,-196],[-263,-174]]],["transportation","path",0,[[-263,-174],[-265,-118],[-271,-118]]],["transportation","path",0,[[-271,-118],[-282,-121],[-282,-147],[-297,-153],[-306,-153],[-322,-136]]],["transportation","path",0,[[-322,-136],[-326,-134]]],["transportation","path",0,[[-326,-134],[-330,-134],[-360,-121]]],["transportation","path",0,[[-178,-124],[-178,-115],[-197,-115],[-215,-116],[-215,-126]]],["transportation","path",0,[[-124,-107],[-124,-107]]],["transportation","path",0,[[-124,-107],[-112,-106]]],["transportation","path",0,[[-125,-227],[-117,-226]]],["transportation","path",0,[[-117,-226],[-90,-226]]],["transportation","path",0,[[-90,-226],[-90,-226]]],["transportation","path",0,[[-208,-319],[-208,-329]]],["transportation","path",0,[[-172,-328],[-173,-317]]],["transportation","path",0,[[-140,-338],[-140,-356]]],["transportation","path",0,[[-140,-356],[-139,-378]]],["transportation","path",0,[[-122,-345],[-113,-345]]],["transportation","path",0,[[-113,-345],[-95,-345]]],["transportation","path",0,[[-95,-345],[-86,-335],[-87,-303]]],["transportation","path",0,[[-87,-303],[-88,-233],[-90,-226]]],["transportation","path",0,[[-90,-226],[-94,-210]]],["transportation","path",0,[[-94,-210],[-91,-201],[-91,-195]]],["transportation","path",0,[[-91,-195],[-91,-191]]],["transportation","path",0,[[-91,-191],[-88,-168]]],["transportation","path",0,[[-88,-168],[-91,-123],[-97,-96],[-95,-87]]],["transportation","path",0,[[-95,-87],[-91,-65],[-92,-36]]],["transportation","path",0,[[-92,-36],[-92,-21]]],["transportation","path",0,[[-87,-303],[-87,-303]]],["transportation","path",0,[[-87,-303],[-114,-303]]],["transportation","path",0,[[-114,-303],[-123,-303]]],["transportation","path",0,[[-116,-256],[-124,-256]]],["transportation","path",0,[[-94,-210],[-106,-200],[-103,-196],[-91,-195]]],["transportation","path",0,[[37,-298],[82,-297],[97,-322]]],["transportation","path",0,[[46,-152],[46,-176],[26,-176],[25,-152],[46,-152]]],["transportation","path",0,[[125,-174],[164,-175]]],["transportation","path",0,[[-88,-168],[-127,-169]]],["transportation","path",0,[[-75,-190],[-91,-191]]],["transportation","path",0,[[-91,-191],[-117,-192]]],["transportation","path",0,[[-117,-192],[-126,-192],[-127,-169]]],["transportation","path",0,[[-127,-169],[-129,-113]]],["transportation","path",0,[[-124,-113],[-124,-107]]],["transportation","path",0,[[-124,-107],[-125,-88],[-110,-87]]],["transportation","path",0,[[-110,-87],[-95,-87]]],["transportation","path",0,[[-95,-87],[-95,-87]]],["transportation","path",0,[[-110,-61],[-131,-62],[-131,-41],[-110,-41],[-110,-47]]],["transportation","path",0,[[-110,-47],[-110,-61]]],["transportation","path",0,[[-110,-61],[-110,-87]]],["transportation","path",0,[[-110,-87],[-112,-90],[-112,-106]]],["transportation","path",0,[[-112,-106],[-111,-113],[-93,-111]]],["transportation","path",0,[[-123,-41],[-124,-22]]],["transportation","path",0,[[-92,-36],[-92,-36]]],["transportation","path",0,[[-92,-36],[-110,-47]]],["transportation","path",0,[[-61,-17],[-32,-16]]],["transportation","path",0,[[-35,38],[-8,38]]],["transportation","path",0,[[-6,36],[-6,-3]]],["transportation","path",0,[[-6,-3],[-6,-3]]],["transportation","path",0,[[-41,-16],[-41,-28],[-44,-32],[-61,-34],[-61,-17]]],["transportation","path",0,[[-61,-17],[-61,-7],[-59,-4],[-6,-3]]],["transportation","path",0,[[-6,-3],[122,0]]],["transportation","path",0,[[122,0],[156,1]]],["transportation","path",0,[[93,56],[100,81],[93,78],[75,77],[75,60]]],["transportation","path",0,[[36,52],[41,47]]],["transportation","path",0,[[41,47],[41,36]]],["transportation","path",0,[[35,117],[26,123],[22,130],[24,145]]],["transportation","path",0,[[24,145],[18,152],[15,166],[10,172],[-11,179]]],["transportation","path",0,[[61,83],[54,101],[52,112]]],["transportation","path",0,[[72,74],[75,74]]],["transportation","path",0,[[117,74],[120,74]]],["transportation","path",0,[[119,184],[138,200]]],["transportation","path",0,[[138,200],[152,212]]],["transportation","path",0,[[56,144],[47,136]]],["transportation","path",0,[[42,182],[43,152]]],["transportation","path",0,[[5,144],[24,145]]],["transportation","path",0,[[24,145],[43,152]]],["transportation","path",0,[[43,152],[51,150],[56,144]]],["transportation","path",0,[[56,144],[62,135],[70,131],[77,131],[82,128],[91,117],[96,114],[120,115]]],["transportation","path",0,[[120,115],[120,115]]],["transportation","path",0,[[-186,-24],[-187,-9]]],["transportation","path",0,[[-213,-24],[-213,-9]]],["transportation","path",0,[[-244,-25],[-243,-33],[-271,-47]]],["transportation","path",0,[[-271,-47],[-287,-42]]],["transportation","path",0,[[-287,-42],[-298,-39],[-324,-44],[-338,-49]]],["transportation","path",0,[[-338,-49],[-348,-50]]],["transportation","path",0,[[-348,-50],[-360,-45]]],["transportation","path",0,[[-360,-118],[-344,-111],[-322,-108]]],["transportation","path",0,[[-322,-108],[-316,-106]]],["transportation","path",0,[[-316,-106],[-309,-103],[-303,-108],[-299,-114],[-266,-107],[-263,-101],[-264,-73],[-271,-47]]],["transportation","path",0,[[-288,-27],[-287,-42]]],["transportation","path",0,[[-287,-42],[-287,-43]]],["transportation","path",0,[[-331,-67],[-324,-71],[-328,-76],[-332,-76],[-336,-73],[-336,-69],[-331,-67]]],["transportation","path",0,[[-349,-29],[-348,-50]]],["transportation","path",0,[[-338,-53],[-338,-49]]],["transportation","path",0,[[105,508],[105,510],[98,510],[98,507],[103,507],[103,502]]],["transportation","path",0,[[109,499],[109,503]]],["transportation","path",0,[[54,546],[54,560]]],["transportation","path",0,[[-54,509],[-54,498]]],["transportation","path",0,[[-46,509],[-54,509]]],["transportation","path",0,[[-54,509],[-68,504],[-74,507]]],["transportation","path",0,[[-93,503],[-91,507]]],["transportation","path",0,[[-94,539],[-91,535]]],["transportation","path",0,[[-94,560],[-94,539]]],["transportation","path",0,[[-94,539],[-95,534]]],["transportation","path",0,[[-227,505],[-223,500],[-229,500]]],["transportation","path",0,[[-193,552],[-189,553],[-183,560]]],["transportation","path",0,[[-79,222],[-116,206]]],["transportation","path",0,[[-11,208],[-11,187],[1,182],[119,184]]],["transportation","path",0,[[119,184],[158,185]]],["transportation","path",0,[[158,185],[160,190],[160,212]]],["transportation","path",0,[[-81,418],[-73,414],[-73,408]]],["transportation","path",0,[[117,311],[99,311]]],["transportation","path",0,[[118,212],[119,184]]],["transportation","path",0,[[119,184],[120,115]]],["transportation","path",0,[[120,115],[121,37]]],["transportation","path",0,[[121,37],[122,0]]],["transportation","path",0,[[121,213],[138,200]]],["transportation","path",0,[[138,200],[158,185]]],["transportation","path",0,[[230,344],[230,331]]],["transportation","path",0,[[161,348],[144,348]]],["transportation","path",0,[[190,349],[168,349]]],["transportation","path",0,[[168,349],[166,349]]],["transportation","path",0,[[217,350],[197,350]]],["transportation","path",0,[[166,444],[168,349]]],["transportation","path",0,[[186,479],[186,493]]],["transportation","path",0,[[186,493],[186,507]]],["transportation","path",0,[[179,474],[165,473],[166,451]]],["transportation","path",0,[[257,483],[227,483],[227,465],[209,465],[209,474],[193,474]]],["transportation","path",0,[[290,380],[290,394],[281,394],[281,415],[298,416],[297,443]]],["transportation","path",0,[[262,351],[241,351]]],["transportation","path",0,[[291,351],[291,352]]],["transportation","path",0,[[291,352],[291,365]]],["transportation","path",0,[[292,352],[291,352]]],["transportation","path",0,[[291,352],[269,351]]],["transportation","path",0,[[296,373],[312,373]]],["transportation","path",0,[[312,352],[297,352]]],["transportation","path",0,[[341,399],[340,400]]],["transportation","path",0,[[340,400],[325,411]]],["transportation","path",0,[[325,411],[311,417]]],["transportation","path",0,[[297,456],[297,484],[269,484]]],["transportation","path",0,[[306,450],[310,450]]],["transportation","path",0,[[339,417],[325,411]]],["transportation","path",0,[[325,411],[311,404],[340,400]]],["transportation","path",0,[[340,400],[343,399]]],["transportation","path",0,[[377,430],[379,430]]],["transportation","path",0,[[379,419],[379,430]]],["transportation","path",0,[[379,430],[379,433]]],["transportation","path",0,[[405,470],[418,479]]],["transportation","path",0,[[429,444],[418,444]]],["transportation","path",0,[[422,304],[421,317]]],["transportation","path",0,[[410,305],[408,305],[408,339]]],["transportation","path",0,[[371,339],[439,340],[439,345],[464,345]]],["transportation","path",0,[[314,215],[327,203]]],["transportation","path",0,[[327,203],[343,189]]],["transportation","path",0,[[520,422],[379,419]]],["transportation","path",0,[[379,419],[343,417]]],["transportation","path",0,[[433,394],[432,400],[455,400]]],["transportation","path",0,[[455,400],[490,401]]],["transportation","path",0,[[490,401],[520,401]]],["transportation","path",0,[[464,395],[475,395],[490,401]]],["transportation","path",0,[[490,401],[490,401]]],["transportation","path",0,[[455,395],[455,400]]],["transportation","path",0,[[455,400],[455,420]]],["transportation","path",0,[[416,495],[416,491],[413,486]]],["transportation","path",0,[[377,495],[377,491]]],["transportation","path",0,[[263,492],[262,509]]],["transportation","path",0,[[220,485],[211,493]]],["transportation","path",0,[[212,485],[224,485]]],["transportation","path",0,[[196,493],[186,493]]],["transportation","path",0,[[186,493],[186,493]]],["transportation","path",0,[[186,484],[196,485]]],["transportation","path",0,[[161,546],[161,560]]],["transportation","path",0,[[433,-18],[433,-15],[421,-15]]],["transportation","path",0,[[421,-15],[399,-15]]],["transportation","path",0,[[399,-15],[349,-16]]],["transportation","path",0,[[315,189],[327,203]]],["transportation","path",0,[[327,203],[343,217]]],["transportation","path",0,[[213,183],[213,161],[253,163],[265,153],[265,131],[314,130]]],["transportation","path",0,[[155,38],[121,37]]],["transportation","path",0,[[121,37],[93,56]]],["transportation","path",0,[[93,56],[75,60]]],["transportation","path",0,[[75,60],[69,55],[49,52],[41,47]]],["transportation","path",0,[[316,-31],[296,-35],[288,-43],[285,-49],[282,-83],[278,-94],[268,-110],[261,-117],[252,-121],[238,-124]]],["transportation","path",0,[[238,-124],[219,-126],[219,-144]]],["transportation","path",0,[[345,32],[370,28]]],["transportation","path",0,[[372,21],[349,16],[345,21],[315,22]]],["transportation","path",0,[[397,55],[395,73]]],["transportation","path",0,[[420,11],[423,19],[423,28],[420,41],[414,49],[406,54],[397,55]]],["transportation","path",0,[[397,55],[383,52],[376,45],[371,37],[370,28]]],["transportation","path",0,[[370,28],[372,21]]],["transportation","path",0,[[372,21],[375,11],[381,4],[394,-1],[403,-1],[413,4],[420,11]]],["transportation","path",0,[[420,11],[421,-15]]],["transportation","path",0,[[402,-28],[383,-62]]],["transportation","path",0,[[383,-62],[379,-73],[363,-73]]],["transportation","path",0,[[398,-2],[399,-15]]],["transportation","path",0,[[399,-15],[399,-16]]],["transportation","path",0,[[383,-62],[428,-57]]],["transportation","path",0,[[402,-171],[381,-172]]],["transportation","path",0,[[353,-169],[353,-173]]],["transportation","path",0,[[305,-174],[305,-197]]],["transportation","path",0,[[325,-170],[324,-173]]],["transportation","path",0,[[159,-180],[164,-175]]],["transportation","path",0,[[164,-175],[163,-148],[158,-146]]],["transportation","path",0,[[238,-144],[238,-124]]],["transportation","path",0,[[243,-268],[242,-178],[244,-159]]],["transportation","path",0,[[383,-260],[403,-261]]],["transportation","path",0,[[486,-173],[498,-173]]],["transportation","path",0,[[448,-169],[448,-185]]],["transportation","path",0,[[506,-183],[520,-183]]],["transportation","path",0,[[520,-266],[499,-266]]],["transportation","path",0,[[499,-347],[500,-363]]],["transportation","path",0,[[-11,187],[-8,36],[121,37]]],["transportation","path",0,[[-303,560],[-290,537]]],["transportation","path",0,[[144,503],[143,372]]],["transportation","path",0,[[143,372],[147,215]]],["transportation","path",0,[[-76,540],[-72,539]]],["transportation","path",0,[[-94,539],[-91,539]]],["transportation","path",0,[[118,372],[143,372]]],["transportation","path",0,[[118,212],[124,215]]],["transportation","path",0,[[124,215],[147,215]]],["transportation","path",0,[[147,215],[152,212],[314,215],[311,417]]],["transportation","path",0,[[311,417],[308,509]]],["transportation","path",0,[[308,509],[310,515]]],["transportation","path",0,[[310,515],[308,549]]],["transportation","path",0,[[124,215],[120,258],[116,503]]],["transportation","path",0,[[343,417],[311,417]]],["transportation","path",0,[[342,315],[474,318]]],["transportation","path",0,[[474,318],[520,319]]],["transportation","path",0,[[474,318],[474,318]]],["transportation","path",0,[[474,318],[476,218]]],["transportation","path",0,[[476,218],[476,194]]],["transportation","path",0,[[476,194],[479,28]]],["transportation","path",0,[[520,219],[476,218]]],["transportation","path",0,[[476,218],[414,216],[341,218]]],["transportation","path",0,[[520,528],[511,528],[505,523],[341,517],[337,515]]],["transportation","path",0,[[337,515],[310,515]]],["transportation","path",0,[[337,548],[337,515]]],["transportation","path",0,[[308,509],[152,506]]],["transportation","path",0,[[520,28],[493,28]]],["transportation","path",0,[[493,28],[479,28]]],["transportation","path",0,[[479,28],[434,27],[434,33],[423,32]]],["transportation","path",0,[[520,195],[476,194]]],["transportation","path",0,[[476,194],[343,193]]],["transportation","path",0,[[402,-186],[498,-184]]],["transportation","path",0,[[498,-184],[506,-183]]],["transportation","path",0,[[348,-143],[325,-144]]],["transportation","path",0,[[325,-144],[316,-143]]],["transportation","path",0,[[325,-144],[325,-170],[339,-157]]],["transportation","path",0,[[339,-157],[353,-143],[353,-169],[339,-157]]],["transportation","path",0,[[339,-157],[325,-144]]],["transportation","path",0,[[499,-271],[498,-184]]],["transportation","path",0,[[498,-184],[498,-167]]],["transportation","path",0,[[498,-167],[493,28]]],["transportation","path",0,[[520,-167],[498,-167]]],["transportation","path",0,[[498,-167],[402,-171]]],["transportation","path",0,[[406,-364],[403,-261]]],["transportation","path",0,[[384,-365],[383,-260]]],["transportation","path",0,[[-179,560],[-178,527]]],["transportation","service",0,[[-69,-39],[-47,-38],[-38,-36]]],["transportation","service",0,[[-21,16],[-21,3]]],["transportation","service",0,[[126,410],[169,411]]],["transportation","path",0,[[48,-411],[48,-420]]],["transportation","path",0,[[-48,-375],[-47,-414]]],["transportation","path",0,[[-77,-420],[-77,-416],[-47,-414]]],["transportation","path",0,[[-47,-414],[48,-411]]],["transportation","path",0,[[48,-411],[214,-406]]],["transportation","path",0,[[-264,-381],[-270,-199],[-272,-197],[-360,-200]]],["transportation","path",0,[[-76,-155],[-58,-154]]],["transportation","path",0,[[-58,-154],[-55,-154]]],["transportation","path",0,[[-61,-34],[-58,-154]]],["transportation","path",0,[[-58,-154],[-58,-200],[-75,-201]]],["transportation","path",0,[[-60,-6],[-80,-7]]],["transportation","path",0,[[-95,35],[-94,-5]]],["transportation","path",0,[[77,37],[83,47],[93,56],[112,59],[120,63]]],["transportation","path",0,[[109,114],[108,93],[100,81],[120,81]]],["transportation","path",0,[[-1,72],[9,67],[20,51],[32,50],[36,52],[40,62],[55,70],[59,75],[64,89],[70,93],[89,90],[94,93],[95,102],[85,107],[79,116],[75,118],[55,111],[45,113],[35,117],[30,124],[29,134],[34,140],[40,141],[46,139],[48,130],[46,124],[51,125],[56,132],[70,131]]],["transportation","path",0,[[-182,-23],[-178,-115],[-124,-113]]],["transportation","path",0,[[-218,-24],[-215,-116],[-265,-118]]],["transportation","path",0,[[-91,535],[-83,522]]],["transportation","path",0,[[-83,522],[-74,507]]],["transportation","path",0,[[-95,534],[-94,508]]],["transportation","path",0,[[-94,508],[-93,503],[-89,502],[-68,504]]],["transportation","path",0,[[-303,498],[-283,500],[-272,495],[-143,261],[-116,206],[-68,123],[-32,56],[-32,48],[-35,38]]],["transportation","path",0,[[-290,537],[-320,537],[-307,560]]],["transportation","path",0,[[-226,497],[-217,507],[-94,508]]],["transportation","path",0,[[-195,526],[-193,552],[-202,557],[-203,560]]],["transportation","path",0,[[-170,388],[-160,369],[-141,380],[-137,378],[-131,381],[-125,388],[-106,399],[-97,400],[-90,404],[-88,411],[-81,418],[-77,428],[-75,440]]],["transportation","path",0,[[-75,440],[-77,498],[-68,504]]],["transportation","path",0,[[-68,504],[-72,539],[-83,522]]],["transportation","path",0,[[-83,522],[-91,507]]],["transportation","path",0,[[-75,440],[-93,448]]],["transportation","path",0,[[343,417],[369,440]]],["transportation","path",0,[[369,440],[376,447]]],["transportation","path",0,[[410,434],[377,433],[369,440]]],["transportation","path",0,[[369,440],[365,444],[360,458],[361,473]]],["transportation","path",0,[[361,473],[367,483],[380,492],[390,494],[406,491]]],["transportation","path",0,[[406,491],[417,482],[423,467],[423,456],[420,446],[410,434]]],["transportation","path",0,[[410,434],[418,432],[418,419]]],["transportation","path",0,[[406,519],[406,491]]],["transportation","path",0,[[352,517],[352,492],[359,474],[361,473]]],["transportation","path",0,[[158,-146],[127,-147],[125,-148]]],["transportation","path",0,[[125,-148],[125,-174],[143,-161]]],["transportation","path",0,[[143,-161],[163,-148]]],["transportation","path",0,[[164,-175],[143,-161]]],["transportation","path",0,[[143,-161],[125,-148]]],["transportation","path",0,[[327,-419],[326,-420]]],["transportation","path",0,[[253,-370],[261,-390],[266,-398]]],["transportation","path",0,[[247,-365],[197,-366]]],["transportation","path",0,[[195,-367],[214,-406]]],["transportation","path",0,[[214,-406],[225,-420]]],["transportation","path",0,[[178,-407],[178,-420]]],["transportation","path",0,[[-167,-357],[-145,-357]]],["transportation","path",0,[[-214,-360],[-192,-360]]],["transportation","path",0,[[-214,-357],[-192,-356]]],["transportation","path",0,[[-275,-261],[-268,-261]]],["transportation","path",0,[[-124,-256],[-141,-257]]],["transportation","path",0,[[-261,-260],[-244,-260]]],["transportation","path",0,[[-213,-330],[-213,-311]]],["transportation","path",0,[[-166,-328],[-167,-309]]],["transportation","path",0,[[166,349],[161,348]]],["transportation","path",0,[[297,352],[292,352]]],["transportation","path",0,[[410,308],[410,307],[420,307],[420,305],[410,305]]],["transportation","path",0,[[364,338],[371,339]]],["transportation","path",0,[[211,493],[196,493]]],["transportation","path",0,[[196,485],[212,485]]],["transportation","path",0,[[337,515],[344,224],[341,218],[348,-143]]],["transportation","path",0,[[-195,-184],[-195,-200]]],["transportation","service",0,[[112,392],[111,435],[125,454]]],["transportation","service",0,[[119,-321],[-64,-328]]],["transportation","service",0,[[-205,-88],[-191,-87],[-190,-97],[-197,-98]]],["transportation","service",0,[[-197,-98],[-204,-98],[-205,-88]]],["transportation","service",0,[[-197,-97],[-197,-98]]],["transportation","service",0,[[-197,-98],[-196,-125]]],["transportation","service",0,[[-123,-338],[-121,-326]]],["transportation","service",0,[[-121,-326],[-126,-192],[-134,-182]]],["transportation","service",0,[[-134,-182],[-146,-168],[-147,-123],[-246,-127],[-245,-172],[-255,-186]]],["transportation","service",0,[[-255,-186],[-263,-196],[-258,-331]]],["transportation","service",0,[[-258,-331],[-262,-339],[-258,-341]]],["transportation","service",0,[[-121,-326],[-258,-331]]],["transportation","service",0,[[-200,-24],[-198,-87]]],["transportation","service",0,[[-360,-189],[-255,-186]]],["transportation","service",0,[[-255,-186],[-134,-182]]],["transportation","service",0,[[-134,-182],[-66,-180]]],["transportation","path",0,[[429,560],[429,549]]],["transportation","path",0,[[-289,175],[-283,194],[-281,223]]],["transportation","path",0,[[-281,223],[-274,263]]],["transportation","path",0,[[-263,351],[-269,312]]],["transportation","path",0,[[-335,232],[-281,223]]],["transportation","path",0,[[-281,223],[-252,218],[-185,213],[-172,208]]],["transportation","service",0,[[368,3],[368,-22]]],["transportation","service",0,[[-14,130],[-9,135],[0,135],[5,132],[21,108]]],["transportation","path",0,[[-156,-8],[-158,32]]],["transportation","path",0,[[-303,498],[-360,497]]],["transportation","service",0,[[-360,-150],[-325,-150],[-325,-164],[-360,-165]]],["transportation","service",0,[[206,-299],[222,-301]]],["transportation","service",0,[[222,-318],[217,-319]]],["transportation","path",0,[[343,417],[343,399],[354,399],[354,393]]],["transportation","path",0,[[353,-143],[343,217]]],["transportation","path",0,[[520,-259],[191,-262]]],["transportation","path",0,[[-318,-383],[-73,-377],[-70,-374]]],["transportation","path",0,[[-80,-7],[-83,-5],[-94,-5],[-360,-13]]],["transportation","path",0,[[-60,36],[-60,-6]]],["transportation","path",0,[[-360,536],[-320,537]]],["transportation","path",0,[[-295,536],[-283,500]]],["transportation","path",0,[[-229,500],[-251,499],[-250,495],[-272,495]]],["transportation","path",0,[[-242,533],[-227,505]]],["transportation","path",0,[[-273,560],[-263,541],[-274,537],[-290,537]]],["transportation","service",0,[[128,254],[107,265],[107,267]]],["transportation","service",0,[[-58,-197],[34,-196]]],["transportation","service",0,[[128,321],[113,337],[112,372]]],["transportation","service",0,[[369,-387],[370,-412],[366,-420]]],["transportation","service",0,[[284,143],[283,203]]],["transportation","service",0,[[182,201],[183,137]]],["transportation","service",0,[[291,-157],[289,-100]]],["transportation","service",0,[[187,-97],[192,-160]]],["transportation","service",0,[[302,460],[301,485],[325,510]]],["transportation","service",0,[[135,499],[161,483],[161,452]]],["transportation","service",0,[[94,232],[94,199]]],["transportation","service",0,[[-6,197],[-6,232]]],["transportation","service",0,[[327,346],[282,345]]],["transportation","service",0,[[-28,-16],[-28,-4],[-21,3],[-14,-3],[-14,-16]]],["transportation","service",0,[[397,-347],[384,-342],[378,-338],[375,-291],[373,-282]]],["transportation","path",0,[[-94,5],[-156,3]]],["transportation","path",0,[[-157,19],[-94,22]]],["transportation","minor",0,[[-184,23],[-188,180]]],["transportation","minor",0,[[-300,18],[-301,174]]],["transportation","minor",0,[[-360,366],[-211,344],[-190,357]]],["transportation","minor",0,[[-357,306],[-360,291]]],["transportation","minor",0,[[-138,264],[-171,248],[-297,266],[-360,278]]],["transportation","minor",0,[[423,206],[422,289]]],["transportation","minor",0,[[334,-23],[427,-22],[430,-157]]],["transportation","service",0,[[-268,510],[-305,513],[-360,513]]],["transportation","service",0,[[-102,-420],[-107,-420]]],["transportation","service",0,[[-143,-420],[-174,-406]]],["transportation","service",0,[[-65,-420],[-65,-415],[-62,-400]]],["transportation","service",0,[[-62,-400],[-52,-414],[-52,-420]]],["transportation","service",0,[[40,-116],[41,-149],[37,-154]]],["transportation","service",0,[[37,-154],[32,-150],[31,-116]]],["transportation","service",0,[[13,103],[2,122],[-4,125],[-9,125],[-14,130]]],["transportation","service",0,[[82,189],[88,179],[89,143]]],["transportation","service",0,[[78,142],[77,179],[82,189]]],["transportation","service",0,[[136,493],[156,480],[157,452]]],["transportation","service",0,[[424,403],[383,401],[363,405],[337,405],[325,411]]],["transportation","service",0,[[426,74],[427,50]]],["transportation","service",0,[[412,-248],[395,-249]]],["transportation","service",0,[[400,-221],[411,-221]]],["transportation","service",0,[[119,299],[128,299]]],["transportation","service",0,[[-84,403],[-93,419]]],["transportation","service",0,[[-141,388],[-141,380],[-128,357]]],["transportation","service",0,[[-12,510],[-17,505],[-48,504]]],["transportation","service",0,[[74,507],[42,506],[37,511]]],["transportation","service",0,[[64,238],[71,232],[72,199]]],["transportation","service",0,[[15,197],[15,230],[21,237]]],["transportation","service",0,[[-123,386],[-127,384],[-133,393]]],["transportation","service",0,[[-106,408],[-101,398],[-104,396]]],["transportation","service",0,[[106,281],[106,285],[128,299]]],["transportation","service",0,[[119,299],[99,293]]],["transportation","service",0,[[99,299],[119,299]]],["transportation","service",0,[[514,522],[520,518]]],["transportation","service",0,[[520,487],[510,487],[510,500]]],["transportation","service",0,[[515,496],[514,522]]],["transportation","service",0,[[-66,-198],[-58,-197]]],["transportation","minor",0,[[54,-420],[54,-383]]],["transportation","minor",0,[[-157,181],[-112,104],[-94,68],[-92,35],[-78,27],[-77,15]]],["transportation","minor",0,[[520,416],[455,413],[325,411]]],["transportation","minor",0,[[515,-383],[516,-420]]],["transportation","minor",0,[[145,-420],[145,-392]]],["transportation","minor",0,[[-214,307],[-269,312],[-276,263]]],["transportation","minor",0,[[202,-306],[235,-365],[240,-379]]],["transportation","minor",0,[[-43,99],[-84,167]]],["transportation","minor",0,[[-22,46],[-91,171],[-101,195]]],["transportation","minor",0,[[331,72],[426,74],[423,206]]],["transportation","minor",0,[[328,-420],[312,-389]]],["transportation","secondary",0,[[249,-420],[252,-418],[258,-420]]],["transportation","minor",0,[[164,-288],[156,-280],[140,-255],[107,-193],[94,-178],[83,-172],[61,-164]]],["transportation","minor",0,[[187,-326],[164,-288]]],["transportation","minor",0,[[-61,180],[-37,141]]],["transportation","minor",0,[[-327,327],[-322,360]]],["transportation","minor",0,[[-84,167],[-101,195]]],["transportation","minor",0,[[-70,196],[-61,180]]],["transportation","minor",0,[[168,-245],[202,-306]]],["transportation","minor",0,[[144,-249],[113,-190]]],["transportation","minor",0,[[164,-288],[144,-249]]],["transportation","tertiary",0,[[323,560],[327,346],[327,203],[336,-143],[339,-156]]],["transportation","tertiary",0,[[-66,-167],[339,-156],[353,-159],[393,-158]]],["transportation","tertiary",0,[[393,-158],[520,-156]]],["transportation","tertiary",0,[[-77,15],[-70,-6],[-66,-167]]],["transportation","tertiary",0,[[-66,-167],[-62,-400]]],["transportation","tertiary",0,[[-22,46],[-21,16]]],["transportation","tertiary",0,[[138,201],[327,203],[520,208]]],["transportation","tertiary",0,[[-169,373],[-100,412],[-89,423],[-85,434],[-83,451],[-84,560]]],["transportation","tertiary",0,[[397,-373],[393,-158]]],["transportation","tertiary",0,[[149,-187],[160,-214],[206,-299]]],["transportation","tertiary",0,[[135,523],[141,214],[138,201]]],["transportation","tertiary",0,[[138,201],[130,214],[125,454],[122,523]]],["transportation","tertiary",0,[[206,-299],[217,-319]]],["transportation","tertiary",0,[[217,-319],[236,-356],[240,-379]]],["transportation","tertiary",0,[[-25,196],[-22,46]]],["transportation","secondary",0,[[-156,-1],[-360,-8]]],["transportation","secondary",0,[[-268,510],[-274,523]]],["transportation","secondary",0,[[-260,524],[-83,530]]],["transportation","secondary",0,[[187,-326],[172,-285],[144,-227],[138,-207]]],["transportation","secondary",0,[[-223,462],[-196,422],[-70,196]]],["transportation","secondary",0,[[-251,511],[-223,462]]],["transportation","secondary",0,[[160,-242],[229,-365],[240,-379]]],["transportation","secondary",0,[[-101,195],[-203,382],[-238,453]]],["transportation","secondary",0,[[520,532],[324,528]]],["transportation","secondary",0,[[143,-161],[149,-174],[149,-187]]],["transportation","secondary",0,[[240,-379],[247,-390]]],["transportation","secondary",0,[[-274,523],[-260,524]]],["transportation","secondary",0,[[-274,523],[-292,560]]],["transportation","secondary",0,[[122,523],[-83,518]]],["transportation","secondary",0,[[-238,453],[-262,495],[-268,510]]],["transportation","secondary",0,[[-260,524],[-251,511]]],["transportation","secondary",0,[[-280,560],[-260,524]]],["transportation","secondary",0,[[-94,14],[-360,5]]],["transportation","secondary",0,[[216,-380],[187,-326]]],["transportation","secondary",0,[[-251,511],[-268,510]]],["transportation","secondary",0,[[-360,522],[-274,523]]],["transportation","secondary",0,[[139,20],[-60,15]]],["transportation","secondary",0,[[-70,196],[138,201],[139,20]]],["transportation","secondary",0,[[139,20],[143,-161]]],["transportation","secondary",0,[[-360,17],[-78,27]]],["transportation","secondary",0,[[221,-389],[216,-380]]],["transportation","secondary",0,[[-83,518],[-231,514],[-251,511]]],["transportation","secondary",0,[[324,540],[520,547]]],["transportation","secondary",0,[[324,528],[135,523]]],["transportation","secondary",0,[[-83,530],[324,540]]],["transportation","secondary",0,[[-70,196],[-101,195]]],["transportation","secondary",0,[[247,-390],[264,-420]]],["transportation","secondary",0,[[135,523],[122,523]]],["transportation","secondary",0,[[-360,507],[-268,510]]],["transportation","secondary",0,[[236,-420],[221,-389]]],["transportation","secondary",0,[[-223,462],[-209,427],[-167,352]]],["transportation","secondary",0,[[-175,347],[-217,423],[-238,453]]],["transportation","secondary",0,[[-167,352],[-96,221]]],["transportation","secondary",0,[[-103,217],[-175,347]]],["transportation","secondary",0,[[138,-207],[136,-189],[136,-174],[143,-161]]],["transportation","secondary",0,[[149,-187],[151,-219],[160,-242]]],["transportation","secondary",0,[[-60,15],[-72,2],[-94,1]]],["transportation","secondary",0,[[-60,15],[-94,14]]],["transportation","secondary",0,[[-94,1],[-156,-1]]],["transportation","secondary",0,[[-78,27],[-60,15]]],["transportation","primary",0,[[240,-379],[291,-377]]],["transportation","primary",0,[[397,-373],[520,-369]]],["transportation","primary",0,[[247,-390],[221,-389]]],["transportation","primary",0,[[520,-383],[247,-390]]],["transportation","primary",0,[[-360,-395],[-63,-385]]],["transportation","primary",0,[[-62,-400],[-360,-412]]],["transportation","primary",0,[[216,-380],[240,-379]]],["transportation","primary",0,[[221,-389],[-62,-400]]],["transportation","primary",0,[[-63,-385],[216,-380]]],["transportation","primary",0,[[291,-377],[397,-373]]],["transportation","path",0,[[-360,-30],[-79,-21]]],["transportation","path",0,[[-276,-256],[-269,-256]]],["transportation","path",0,[[-330,-76],[-330,-82],[-323,-85],[-323,-93],[-316,-97],[-316,-102]]],["transportation","path",0,[[-208,-311],[-191,-311]]],["transportation","path",0,[[-191,-311],[-173,-309]]],["transportation","path",0,[[-173,-317],[-173,-312],[-208,-313],[-208,-319]]],["transportation","path",0,[[-191,-313],[-191,-311]]],["transportation","path",0,[[-191,-311],[-191,-310]]],["transportation","path",0,[[-331,-67],[-331,-61],[-338,-57],[-338,-53]]],["transportation","path",0,[[373,451],[376,447],[385,443],[389,443],[398,445],[405,452],[407,456],[405,470],[399,477],[395,479],[385,480],[377,476],[370,464],[373,451]]],["transportation","path",0,[[107,460],[108,461]]],["transportation","path",0,[[114,315],[99,315]]],["transportation","path",0,[[488,-170],[479,-170],[479,-173],[486,-173]]],["transportation","path",0,[[114,315],[147,315],[146,335],[194,337],[193,352]]],["transportation","path",0,[[515,18],[516,18]]],["transportation","path",0,[[516,18],[520,19]]],["transportation","path",0,[[505,-19],[485,-14]]],["transportation","path",0,[[485,-14],[484,-14]]],["transportation","path",0,[[469,71],[469,71]]],["transportation","path",0,[[469,71],[488,71]]],["transportation","path",0,[[482,179],[486,176],[488,59],[494,53],[503,53],[503,38],[512,38],[516,18]]],["transportation","path",0,[[516,18],[519,12],[510,4],[504,4],[505,-19]]],["transportation","path",0,[[505,-19],[507,-108],[487,-111]]],["transportation","path",0,[[487,-111],[487,-111]]],["transportation","path",0,[[487,-271],[486,-200]]],["transportation","path",0,[[486,-200],[486,-191],[488,-186],[487,-111]]],["transportation","path",0,[[487,-111],[485,-14]]],["transportation","path",0,[[485,-14],[484,-1],[481,2],[468,2],[468,55],[469,57],[469,71]]],["transportation","path",0,[[469,71],[468,164],[478,172],[482,179]]],["transportation","path",0,[[482,179],[485,226],[484,253],[465,252],[464,309],[354,305],[352,339],[265,338],[265,353]]],["transportation","path",0,[[486,-200],[486,-200]]],["transportation","path",0,[[486,-200],[507,-200]]],["transportation","path",0,[[104,460],[145,461],[145,446],[168,447]]],["transportation","path",0,[[91,104],[96,114]]],["transportation","path",0,[[352,339],[364,338],[364,343],[434,345]]],["transportation","path",0,[[520,331],[491,330],[469,337],[469,351],[434,350],[434,345]]],["transportation","path",0,[[434,345],[435,309]]],["water","lake",0,[[-358,-50],[-351,-54],[-344,-55],[-339,-53],[-323,-54],[-307,-44],[-298,-44],[-283,-48],[-273,-57],[-266,-70],[-266,-76],[-269,-78],[-267,-88],[-267,-101],[-270,-105],[-285,-106],[-294,-110],[-298,-103],[-305,-97],[-310,-96],[-317,-101],[-341,-103],[-347,-108],[-360,-113],[-360,-50],[-358,-50]]],["water","lake",0,[[-218,-169],[-225,-167],[-227,-159],[-226,-140],[-221,-139],[-219,-134],[-201,-131],[-174,-132],[-172,-136],[-166,-137],[-164,-156],[-165,-164],[-170,-166],[-172,-170],[-189,-173],[-209,-173],[-218,-172],[-218,-169]]],["water","swimming_pool",0,[[38,252],[42,254],[46,250],[52,249],[53,248],[53,242],[47,240],[42,236],[38,240],[33,241],[32,242],[32,248],[38,250],[38,252]]],["water","pond",0,[[79,-30],[93,-43],[99,-55],[101,-68],[101,-75],[98,-85],[94,-90],[92,-87],[95,-76],[93,-60],[87,-51],[80,-44],[79,-30]]],["water","pond",0,[[99,-133],[113,-133],[102,-138],[101,-135],[90,-140],[89,-137],[99,-133]]],["water","pond",0,[[4,67],[7,71],[14,68],[20,57],[9,54],[7,59],[4,60],[4,67]]],["water","pond",0,[[41,58],[44,61],[55,67],[59,71],[62,82],[68,90],[74,91],[87,89],[93,90],[96,92],[97,101],[94,105],[85,109],[83,116],[80,120],[55,114],[48,115],[38,119],[32,127],[31,131],[33,136],[37,139],[44,136],[46,131],[46,129],[42,125],[37,124],[42,120],[54,117],[61,118],[72,126],[80,124],[85,120],[89,113],[99,109],[104,101],[107,100],[107,96],[101,87],[97,85],[98,88],[94,88],[94,84],[92,84],[75,89],[70,87],[64,81],[63,67],[60,62],[53,57],[46,55],[42,49],[39,52],[41,58]]],["water","pond",0,[[32,43],[25,42],[12,44],[0,53],[-4,61],[-4,65],[7,59],[12,51],[18,47],[26,45],[37,49],[37,46],[32,43]]],["water","pond",0,[[300,410],[302,411],[308,408],[302,405],[300,406],[300,410]]],["water","pond",0,[[250,-81],[250,-75],[255,-75],[256,-81],[250,-81]]],["water","pond",0,[[254,-62],[250,-62],[250,-61],[257,-61],[257,-67],[254,-67],[254,-62]]],["water","pond",0,[[252,-56],[252,-60],[250,-60],[250,-54],[256,-53],[256,-56],[252,-56]]],["water","pond",0,[[255,-49],[250,-49],[250,-46],[258,-46],[258,-52],[255,-52],[255,-49]]],["water","pond",0,[[258,-35],[258,-38],[250,-38],[250,-35],[258,-35]]],["water","pond",0,[[254,-41],[250,-42],[250,-39],[258,-39],[258,-45],[254,-45],[254,-41]]],["water","pond",0,[[226,-190],[206,-191],[206,-189],[226,-189],[226,-190]]],["water","pond",0,[[197,-191],[176,-192],[176,-189],[197,-189],[197,-191]]],["water","pond",0,[[288,-181],[299,-178],[299,-184],[297,-186],[282,-186],[288,-181]]],["water","pond",0,[[319,-179],[325,-181],[332,-185],[313,-186],[311,-183],[311,-178],[319,-179]]],["water","pond",0,[[-210,489],[-213,486],[-217,487],[-218,494],[-215,496],[-210,495],[-209,492],[-210,489]]],["water","pond",0,[[-78,308],[-82,303],[-81,299],[-77,295],[-82,298],[-84,303],[-81,308],[-77,310],[-78,308]]],["water","pond",0,[[-72,293],[-70,291],[-67,290],[-62,296],[-64,290],[-67,288],[-72,289],[-74,293],[-72,293]]],["water","pond",0,[[-61,300],[-59,303],[-60,307],[-73,309],[-74,307],[-74,297],[-65,299],[-65,302],[-63,299],[-64,297],[-67,298],[-72,295],[-75,296],[-75,309],[-71,311],[-66,308],[-59,308],[-58,303],[-61,299],[-61,300]]],["water","pond",0,[[30,219],[31,222],[55,222],[55,219],[30,219]]],["water","pond",0,[[224,319],[222,322],[223,326],[226,328],[238,326],[238,321],[235,319],[224,319]]]];
function buildBridge(bridge){
 const startScene=bridge===startSite;
 const finish=bridge===finishSite;
 const mac=bridge===bridges[1];const group=new T.Group(),vertices=[],colors=[],normals=[];
 const pen=new T.Object3D(),v=new T.Vector3(),normal=new T.Vector3(),nm=new T.Matrix3();
 function stamp(geo,c){
  pen.updateMatrix();nm.getNormalMatrix(pen.matrix);
  const tint=new T.Color(c),pos=geo.attributes.position,n=geo.attributes.normal,idx=geo.index;
  for(let i=0,count=idx?idx.count:pos.count;i<count;i++){
   const j=idx?idx.getX(i):i;v.fromBufferAttribute(pos,j).applyMatrix4(pen.matrix);normal.fromBufferAttribute(n,j).applyMatrix3(nm).normalize();
   vertices.push(v.x,v.y,v.z);normals.push(normal.x,normal.y,normal.z);colors.push(tint.r,tint.g,tint.b)
  }
 }
 function shape(geo,x,y,z,w,h,d,c,yaw=0){
  pen.position.set(x,y,z);pen.scale.set(w,h,d);pen.rotation.set(0,yaw,0);stamp(geo,c)
 }
 function block(x,y,z,w,h,d,c){shape(cube,x,y,z,w,h,d,c)}
 function beam(a,b,width,depth,c){
  const u=new T.Vector3(...a),v=new T.Vector3(...b),dir=v.clone().sub(u);
  pen.position.copy(u).lerp(v,.5);pen.scale.set(width,depth,dir.length());pen.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),dir.normalize());stamp(cube,c)
 }
 function road(path,y,w,c){for(let i=1;i<path.length;i++){
  const [x,z]=path[i-1],[u,v]=path[i];shape(cube,(x+u)/2,y,(z+v)/2,w,.24,Math.hypot(x-u,z-v)+.4,c,Math.atan2(u-x,v-z))
 }}
 function footprint(poly,h,y,c){
  const points=poly.slice(0,-1).map(([x,z])=>new T.Vector2(x,-z));
  if(points.length<3)return;
  const geom=new T.ExtrudeGeometry(new T.Shape(points),{depth:h,bevelEnabled:false});geom.rotateX(-Math.PI/2);
  shape(geom,0,y,0,1,1,1,c);geom.dispose()
 }
 block(0,-1.6,0,2200,2.2,2200,0xe9eadf);
 const widths={motorway:12,trunk:13,primary:15,secondary:12,tertiary:9,minor:6,service:3,path:2};
 for(const [layer,kind,h,p] of (startScene?startGeometry:finish?finishGeometry:mac?macarthurGeometry:bridgeGeometry)){
  const [x,z]=p[0];
  if(layer==='building'){
   const xs=p.map(a=>a[0]),zs=p.map(a=>a[1]);
   const around=(a,b)=>Math.min(...xs)<=a&&Math.max(...xs)>=a&&Math.min(...zs)<=b&&Math.max(...zs)>=b;
   if((startScene&&around(263,465))||(bridge===bridges[0]&&around(263,-419))||(finish&&around(-423,87)))continue;
   footprint(p,Math.min(130,h||10),0,[0xd9dad6,0xd5d8db,0xe3dcd0,0xe0e1d9][Math.abs(x+z)%4])
  }else if(layer==='transportation')road(p,kind==='path'?.15:.3,widths[kind]||5,kind==='path'?0xdad6c6:0xc5c9c9);
  else footprint(p,.18,layer==='water'?0:-.4,layer==='water'?0x83c7ce:0xb9d1a6)
 }
 function sign(text,x,y,z,width){
  const cv=document.createElement('canvas');cv.width=1024;cv.height=144;const c=cv.getContext('2d');c.fillStyle='#193e64';c.fillRect(0,0,1024,144);c.fillStyle='white';c.font='bold 72px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(text,512,73,980);
  const texture=new T.CanvasTexture(cv);texture.colorSpace=T.SRGBColorSpace;
  const s=new T.Sprite(new T.SpriteMaterial({map:texture}));s.position.set(x,y,z);s.scale.set(width,width*144/1024,1);group.add(s)
 }
 const route=bridge.deck,y=bridge.height;
 road(route,y+.55,startScene?17:finish?23:mac?39:29,0xb9bdbd);
 for(const side of [-1,1]){
  const p=route.map(([x,z],i)=>{const a=route[Math.max(0,i-1)],b=route[Math.min(route.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],n=Math.hypot(dx,dz);return [x+side*dz/n*(mac?19:14),z-side*dx/n*(mac?19:14)]});
  if(y){road(p,y+1.6,1,0x9ca9ad);road(p,y-1,1.6,0x7e9397);p.forEach(([x,z])=>block(x,y/2,z,2.5,y,3.3,0xaab1ae))}
 }
 const raceLine=mac?route.map(([x,z],i)=>{
  const a=route[Math.max(0,i-1)],b=route[Math.min(i+1,route.length-1)];
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  return [x+5*dz/length,z-5*dx/length];
 }):route;
 road(raceLine,y+.88,3.4,0x078df5);
 function gate(x,z,end){
  const span=end?29:25, top=end?13:10, panelHeight=end?5:3.6;
  for(const side of [-1,1]){
   const post=z+side*(span/2-1);
   block(x,top/2,post,3,top,2.6,0x153962);
   block(x,1,post,4,2,3.5,0x227bc3);
   if(end){
    for(let i=0;i<4;i++)block(x+1.52,3+i*1.8,post,.09,.44,2.6,0xffbd55);
    for(let j=0;j<4;j++){
     const fx=x+10+j*11,fz=z+side*9;
     block(fx,2.8,fz,.16,5.6,.16,0x465773);
     block(fx+.7,4.3,fz,1.4,2,.14,j%2?0xffb54b:0x297ac2);
    }
   }
  }
  block(x,top,z,3,panelHeight,span,0x18385d);
  const cv=document.createElement('canvas');cv.width=1536;cv.height=256;
  const c=cv.getContext('2d');c.fillStyle='#132e55';c.fillRect(0,0,1536,256);
  c.fillStyle='#61bbff';c.fillRect(0,0,1536,12);c.fillStyle='#ffbf53';c.fillRect(0,244,1536,12);
  c.fillStyle='white';c.textAlign='center';c.textBaseline='middle';c.font='italic 900 127px Arial';c.fillText(end?'FINISH':'START',520,133);
  c.font='bold 70px system-ui';c.fillText('Taipei Marathon',1100,103,700);
  c.font='bold 44px system-ui';c.fillText('半程馬拉松',1100,181);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const faceMaterial=new T.MeshBasicMaterial({map:tex});
  for(const side of [-1,1]){
   const face=new T.Mesh(new T.PlaneGeometry(span,panelHeight),faceMaterial);
   face.rotation.y=side*Math.PI/2;face.position.set(x+side*1.53,top,z);group.add(face)
  }
  // Event flags frame the line and give the moving camera a foreground.
  for(const side of [-1,1])for(let i=0;i<5;i++){
   const px=x+6+i*7,pz=z+side*(span/2+1.4);
   block(px,3.1,pz,.14,6.2,.14,0x536377);
   block(px+.88,5.15,pz,1.8,2.0,.09,i%2?0x15767c:0xe2a74c);
  }
  if(end)for(let i=0;i<20;i++)for(let j=0;j<3;j++)
   block(x+(j-1)*.8,1.08,z+(i-9.5)*.8,.8,.09,.8,(i+j)%2?0x172f4c:0xfff8eb);

 }
 if(startScene){
  block(87,.19,18,131,.3,113,0xe3d8c5);road(route,1,3.4,0x078df5);
  gate(53,18,false);sign('臺北市政府',149,45,17,59);
  // Telescoping Taipei 101 silhouette on its mapped tower footprint.
  block(263,12,465,59,24,59,0xabc0ba);
  for(let k=0;k<8;k++)shape(new T.CylinderGeometry(1,.83,1,4),263,43+k*38,465,39-k*.9,37,39-k*.9,0x559b99,.785);
  block(263,355,465,7,49,7,0x588e91);block(263,399,465,2.5,52,2.5,0x718988);
  for(const z of [-55,72]){
   block(157,21,z,3,39,43,0xb2bdbd);
   for(let k=0;k<8;k++)block(154,6+k*4.3,z,2,1.1,42,0xe5e2d7)
  }
 }else if(finish){
  for(let x=-192;x<195;x+=18){
   block(x,.7,-13,9,.13,1.8,0xd4d6c7);
   shape(cylinder,x,2.4,-13,.35,4.7,.35,0x9d896b);
   shape(leaf,x,6,-13,2.6,3.4,2.6,0x89b89c);
   for(const z of [-27,-19])block(x,.8,z,6,.12,.23,0xfffbdf)
  }
  gate(-80,-24,true);
  // Arena's mapped footprint lies west of the finish, south of Nanjing Road.
  shape(cylinder,-423,9,87,77,18,78,0x96a6b0);
  shape(ball,-423,17,87,78,19,79,0xc7d3d8);
  block(-423,14,12,81,9,2.2,0x366982);
  // The stadium precinct lies south of Nanjing Road; MRT exit 5 is northwest of the junction.
  block(-102,2,-41,12,4,5,0xa9c2c4);
  
  shape(cylinder,-261,1.1,214,88,1.5,58,0xb76e58);shape(cylinder,-261,2,214,73,.4,45,0x82b783);
  for(let n=0;n<8;n++)block(-93,1,-40+n*4,4,.13,1.5,0xfff7e6)

 }else if(!mac){
  // Updated road bridge; palace-style Grand Hotel on the northern hillside.
  shape(leaf,267,-8,-424,180,52,145,0x8da57a);
  block(270,60,-404,117,42,65,0xb04b36);
  for(let level=0;level<6;level++)block(270,44+level*6.6,-404,124,1.8,69,0xf1c383);
  for(let j=-8;j<=8;j++)block(270+j*6.7,60,-369,1.4,40,1.6,0xba3e32);
  for(let n=0;n<5;n++)block(270,81+n*2,-404,135-11*n,2.4,82-8*n,0xc98034);
  sign('圓山大飯店',270,89,-365,87);
  // The approach seen in the course film opens from roadside trees toward the hotel.
  for(let j=0;j<9;j++){
   const x=55-j*2,z=184+j*15;
   shape(cylinder,x,3,z,.65,6,.65,0x826c55);shape(leaf,x,8,z,4.7,5.5,4.7,0x739074);
  }
  for(let j=0;j<8;j++){
   const x=80+j*9,z=145-j*6;
   shape(new T.ConeGeometry(.7,2.1,8),x,11.6,z,1,1,1,0xe96836);
   block(x,11.5,z,1,.24,1,0xfff3d8);
  }
 }else{
  // Single central Lohse arch, 170 m span, 30 m rise; upper and lower decks.
  const dx=-.859,dz=.512,cx=-135,cz=610;
  const xyz=(u,l,h)=>[cx+dx*u+dz*l,h,cz+dz*u-dx*l];
  for(let j=-85;j<85;j+=5){
   const top=u=>y+2+30*(1-(u/85)**2);
   beam(xyz(j,0,top(j)),xyz(j+5,0,top(j+5)),2.1,2.3,0x9b6573);
   if((j+85)%10===0){beam(xyz(j,0,y+.5),xyz(j,0,top(j)),.65,.65,0x927983);
    for(const l of [-17,17])beam(xyz(j,l,y-6),xyz(j,l,y),1,1,0x8e7983)}
  }
  for(const l of [-17,17])beam(xyz(-85,l,y-5),xyz(85,l,y-5),2,2,0x957784);
  beam(xyz(-85,0,y-6),xyz(85,0,y-6),34,1,0xb0adb1);
  // Cross-girders distinguish the lower road deck in the outboard view.
  for(let u=-80;u<=80;u+=10){
   beam(xyz(u,-16,y-.9),xyz(u,16,y-.9),1,1.1,0xb48164);
   for(const l of [-16,16])beam(xyz(u,l,y-5.4),xyz(u+6,l,y-.9),.48,.55,0xbb896c);
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.95}));mesh.receiveShadow=true;mesh.castShadow=true;group.add(mesh);
 scene.add(group);return group;
}
 const models=new Map();
 let visibleBridge=null;
 function showModel(bridge){
  if(visibleBridge===bridge)return;
  if(!models.has(bridge))models.set(bridge,buildBridge(bridge));
  if(visibleBridge)models.get(visibleBridge).visible=false;
  models.get(bridge).visible=true;visibleBridge=bridge;
 }
 function body(parent,geo,c,x,y,z,w,h,d){
 const obj=new T.Mesh(geo,new T.MeshStandardMaterial({color:c,roughness:.84}));obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;
}
function avatar(color,parent=scene){
 const group=new T.Group();parent.add(group);
 const colorables=[];
 const skin=0xffd2a8,maleHairCol=0x3b2c26,femaleHairCol=0x5c3d2e,maleShortCol=0x1e2e42,femaleShortCol=0x263859;
 const maleAccent=0xffb84d,femaleAccent=0xf46b92;

 // Male & Female athletic torso groups (toggled cleanly by avatarStyle)
 const maleBody=new T.Group();group.add(maleBody);
 colorables.push(body(maleBody,maleTorsoGeo,color,0,1.72,0,1.08,1,.86));
 colorables.push(body(maleBody,avatarBall,color,0,2.06,0,.50,.22,.39));
 const mCollar=body(maleBody,avatarTorus,0xffffff,0,2.16,.05,.26,.23,.18);mCollar.rotation.x=Math.PI/2+.16;
 body(maleBody,cylinder,maleShortCol,0,1.24,0,.46,.34,.38);
 body(maleBody,cylinder,maleAccent,0,1.39,0,.465,.06,.385);
 for(const s of [-1,1])body(maleBody,cube,0xffffff,s*.45,1.23,0,.04,.26,.10);

 const femaleBody=new T.Group();group.add(femaleBody);femaleBody.visible=false;
 colorables.push(body(femaleBody,avatarBall,color,0,1.66,0,.47,.62,.38));
 const fCollar=body(femaleBody,avatarTorus,0xffffff,0,2.13,.06,.25,.22,.18);fCollar.rotation.x=Math.PI/2+.18;
 body(femaleBody,cylinder,femaleShortCol,0,1.22,0,.44,.34,.37);
 body(femaleBody,cylinder,femaleAccent,0,1.38,0,.43,.065,.36);

 // Collectible Q-version head, ears, and subtle button nose
 body(group,avatarBall,skin,0,2.74,.05,.77,.79,.70);
 for(const s of [-1,1]){
  body(group,avatarBall,skin,s*.74,2.66,.03,.13,.15,.10);
  body(group,avatarBall,0xefa984,s*.76,2.65,.08,.06,.075,.04);
 }
 body(group,avatarBall,0xf2b48d,0,2.60,.745,.048,.038,.045);

 // Two-tone sporty marathon cap (shared silhouette, gender-tinted front emblem)
 const capGroup=new T.Group();group.add(capGroup);
 colorables.push(body(capGroup,avatarBall,color,0,3.09,-.04,.80,.54,.74));
 body(capGroup,avatarBall,0xffffff,0,3.16,.34,.46,.31,.39);
 const capBadge=body(capGroup,cube,maleAccent,0,3.21,.71,.18,.10,.04);capBadge.rotation.x=-.25;
 const capBrim=body(capGroup,avatarBall,color,0,3.01,.54,.65,.10,.48);capBrim.rotation.x=-.06;colorables.push(capBrim);

 // Expressive face: eyes + white catchlights + female outer lashes + brows + cheeks + mouth
 const brows=[],eyes=[],catchlights=[],lashes=[],cheeks=[];
 for(const s of [-1,1]){
  eyes.push(body(group,avatarBall,0x2a2c33,s*.24,2.71,.70,.078,.096,.048));
  catchlights.push(body(group,avatarBall,0xffffff,s*.24-.025,2.742,.740,.025,.029,.016));
  const lash=body(group,avatarBall,0x2a2424,s*.325,2.755,.675,.055,.022,.025);lash.rotation.z=s*.42;lash.visible=false;lashes.push(lash);
  brows.push(body(group,avatarBall,0x4e382e,s*.24,2.86,.695,.135,.034,.035));
  const cheek=body(group,avatarBall,0xf7999c,s*.40,2.55,.615,.11,.062,.038);
  cheek.visible=false;cheeks.push(cheek);
 }
 const mouth=body(group,avatarBall,0x9b4b46,0,2.47,.705,.115,.036,.028);
 const sweat=body(group,avatarBall,0x76d7e8,.58,2.7,.48,.07,.14,.065);

 // Athletic limbs with white crew socks & two-tone running shoes
 const limbs=[],maleLimbParts=[],femaleLimbParts=[],sleeves=[];
 for(const s of [-1,1]){
  const leg=new T.Group();leg.position.set(s*.22,1.17,0);group.add(leg);
  const mLeg=new T.Group();leg.add(mLeg);maleLimbParts.push(mLeg);
  body(mLeg,avatarBall,maleShortCol,0,-.20,0,.20,.29,.19);
  body(mLeg,avatarBall,skin,0,-.49,0,.135,.26,.135);
  body(mLeg,cylinder,0xf7f8fa,0,-.71,0,.13,.22,.13);
  colorables.push(body(mLeg,cylinder,color,0,-.63,0,.134,.038,.134));
  body(mLeg,avatarBall,0xffffff,0,-.87,.09,.18,.115,.29);
  body(mLeg,avatarBall,maleAccent,0,-.85,.08,.186,.055,.23);

  const fLeg=new T.Group();leg.add(fLeg);fLeg.visible=false;femaleLimbParts.push(fLeg);
  body(fLeg,avatarBall,femaleShortCol,0,-.18,0,.185,.27,.18);
  body(fLeg,avatarBall,skin,0,-.48,0,.12,.27,.12);
  body(fLeg,cylinder,0xf7f8fa,0,-.71,0,.118,.22,.118);
  body(fLeg,cylinder,femaleAccent,0,-.63,0,.122,.035,.122);
  body(fLeg,avatarBall,0xffffff,0,-.87,.08,.165,.11,.27);
  body(fLeg,avatarBall,femaleAccent,0,-.85,.07,.172,.055,.22);

  const arm=new T.Group();arm.position.set(s*.48,1.91,0);group.add(arm);
  const mArm=new T.Group();arm.add(mArm);maleLimbParts.push(mArm);
  colorables.push(body(mArm,avatarBall,color,0,-.11,0,.165,.21,.17));
  body(mArm,avatarBall,skin,0,-.33,.11,.14,.21,.20);

  const fArm=new T.Group();arm.add(fArm);fArm.visible=false;femaleLimbParts.push(fArm);
  colorables.push(body(fArm,avatarBall,color,0,-.07,0,.135,.15,.14));
  body(fArm,avatarBall,skin,0,-.30,.10,.122,.22,.18);

  sleeves.push(body(arm,avatarBall,0x25354b,0,-.31,.09,.152,.185,.235));
  limbs.push([s,leg,arm]);
 }

 // Glasses & Headband
 const glasses=new T.Group();group.add(glasses);
 for(const side of [-1,1]){
  const lens=body(glasses,avatarBall,0x123b50,side*.27,2.73,.725,.27,.155,.09);
  lens.rotation.z=side*.10;
  body(glasses,avatarBall,0x243342,side*.56,2.74,.46,.07,.04,.28);
  body(glasses,avatarBall,0x85bcc8,side*.27-.05,2.78,.795,.12,.018,.014);
 }
 body(glasses,avatarBall,0x182e35,0,2.75,.75,.12,.033,.055);
 const band=body(group,cylinder,0xffca51,0,2.99,.045,.775,.15,.705);

 // Male layered short hair (base + cap-on peeking tufts + cap-off crown)
 const maleHairBase=new T.Group();group.add(maleHairBase);
 body(maleHairBase,avatarBall,maleHairCol,0,2.98,-.10,.75,.62,.67);
 for(const s of [-1,1])body(maleHairBase,avatarBall,maleHairCol,s*.68,2.82,.10,.11,.20,.18);
 const maleHairPeek=new T.Group();maleHairBase.add(maleHairPeek);
 const peekL=body(maleHairPeek,avatarBall,maleHairCol,-.26,2.97,.56,.26,.12,.13);peekL.rotation.z=.22;
 const peekR=body(maleHairPeek,avatarBall,maleHairCol,.24,2.97,.56,.24,.12,.13);peekR.rotation.z=-.22;
 const maleHairTop=new T.Group();maleHairBase.add(maleHairTop);maleHairTop.visible=false;
 body(maleHairTop,avatarBall,maleHairCol,0,3.15,-.02,.77,.45,.70);
 const tuft1=body(maleHairTop,avatarBall,maleHairCol,-.22,3.04,.54,.28,.18,.18);tuft1.rotation.z=.26;
 const tuft2=body(maleHairTop,avatarBall,maleHairCol,.18,3.06,.56,.30,.18,.18);tuft2.rotation.z=-.22;
 const tuft3=body(maleHairTop,avatarBall,maleHairCol,.45,2.98,.45,.22,.16,.16);tuft3.rotation.z=-.35;

 // Female Version A hair: KIPRUN-style curved side-swept bangs + cheek locks + bouncy high ponytail
 const femaleHair=new T.Group();group.add(femaleHair);group.userData.femaleHair=femaleHair;
 femaleHair.visible=false;
 body(femaleHair,avatarBall,femaleHairCol,0,2.94,-.14,.76,.68,.68);
 const femaleHairTop=body(femaleHair,avatarBall,femaleHairCol,0,3.12,-.03,.77,.48,.70);
 femaleHairTop.visible=false;
 const bangL=body(femaleHair,avatarBall,femaleHairCol,-.32,2.98,.58,.39,.19,.15);bangL.rotation.set(0,-.22,.32);
 const bangR=body(femaleHair,avatarBall,femaleHairCol,.36,2.96,.56,.33,.17,.14);bangR.rotation.set(0,.24,-.36);
 for(const s of [-1,1]){
  const lock=body(femaleHair,avatarBall,femaleHairCol,s*.67,2.75,.14,.14,.32,.20);
  lock.rotation.z=-s*.15;
 }
 const tie=body(femaleHair,avatarTorus,femaleAccent,0,3.10,-.78,.20,.20,.20);tie.rotation.x=.35;
 body(femaleHair,avatarBall,femaleHairCol,0,3.16,-.98,.26,.28,.26);
 const tailMid=body(femaleHair,avatarBall,femaleHairCol,0,2.86,-1.12,.25,.42,.23);tailMid.rotation.x=.28;
 const tailTip=body(femaleHair,avatarCone,femaleHairCol,0,2.44,-1.18,.20,.40,.19);tailTip.rotation.x=Math.PI+.16;

 return {
  group,limbs,brows,eyes,catchlights,lashes,cheeks,mouth,sweat,glasses,band,sleeves,
  capGroup,capBadge,colorables,maleBody,femaleBody,maleLimbParts,femaleLimbParts,
  maleHairBase,maleHairPeek,maleHairTop,femaleHair,femaleHairTop,isFemale:false,styleKey:''
 };
}
// Each camera reuses its actor. Only repaint the fabric when that actor's number changes.
function updateChestBib(person,number){
 if(person.bibMesh)person.bibMesh.position.set(0,person.isFemale?1.66:1.68,person.isFemale?.40:.425);
 if(person.bibNumber===number)return;
 person.bibNumber=number;
 if(!number){if(person.bibMesh)person.bibMesh.visible=false;return}
 if(!person.bibMesh){
  const fabric=document.createElement('canvas');fabric.width=384;fabric.height=174;
  const texture=new T.CanvasTexture(fabric);texture.colorSpace=T.SRGBColorSpace;
  const shape=new T.PlaneGeometry(.78,.36,8,1),vertices=shape.attributes.position;
  for(let i=0;i<vertices.count;i++)vertices.setZ(i,-.10*(vertices.getX(i)/.39)**2);
  const bib=new T.Mesh(shape,new T.MeshBasicMaterial({map:texture}));
  bib.position.set(0,person.isFemale?1.66:1.68,person.isFemale?.40:.425);person.group.add(bib);person.bibMesh=bib;
 }
 const bib=person.bibMesh,texture=bib.material.map,canvas=texture.image,pen=canvas.getContext('2d');
 pen.fillStyle='#fffcf1';pen.fillRect(0,0,canvas.width,canvas.height);
 pen.fillStyle='#d8ab46';pen.fillRect(0,0,canvas.width,12);
 pen.fillStyle='#102734';pen.font='900 132px Arial, sans-serif';
 pen.textAlign='center';pen.textBaseline='middle';pen.fillText(number,192,98,358);
 texture.needsUpdate=true;bib.visible=true;
}
function animateFace(person,index,time,overrideMood){
 const gear=runners[index].gear;
 const isFemale=runners[index].avatarStyle==='female';
 const cap=gear?.cap??true;
 person.isFemale=isFemale;
 person.maleBody.visible=!isFemale;person.femaleBody.visible=isFemale;
 for(const p of person.maleLimbParts)p.visible=!isFemale;
 for(const p of person.femaleLimbParts)p.visible=isFemale;
 person.maleHairBase.visible=!isFemale;
 person.maleHairPeek.visible=!isFemale&&cap;
 person.maleHairTop.visible=!isFemale&&!cap;
 person.femaleHair.visible=isFemale;
 person.femaleHairTop.visible=isFemale&&!cap;
 person.capGroup.visible=cap;
 person.capBadge.material.color.setHex(isFemale?0xf46b92:0xffb84d);
 person.glasses.visible=!!gear?.glasses;person.band.visible=!!gear?.headband;
 for(const sleeve of person.sleeves)sleeve.visible=!!gear?.sleeves;
 for(const [s,leg,arm] of person.limbs){
  leg.position.x=s*(isFemale?.20:.23);
  if(Math.abs(arm.position.x)<.52)arm.position.x=s*(isFemale?.44:.48);
 }
 updateChestBib(person,runners[index].bib);
 const mood=overrideMood??runnerMood(runners[index],time);
 const styleKey=`${isFemale?'f':'m'}:${mood}`;
 if(person.styleKey===styleKey)return;
 person.styleKey=styleKey;person.mood=mood;
 const celebrate=mood==='celebrate';
 person.sweat.visible=mood==='effort';
 person.mouth.material.color.setHex(isFemale?(celebrate?0xa83e4a:0xc75c62):(celebrate?0x9c3e42:0x9b4b46));
 person.mouth.scale.set(
  celebrate?(isFemale?.15:.16):mood==='easy'?.145:.115,
  celebrate?.08:mood==='effort'?.095:mood==='fast'?.055:.036,
  .028
 );
 person.mouth.position.y=celebrate?2.465:2.47;
 person.brows.forEach((b,i)=>{
  b.material.color.setHex(isFemale?0x6b4b3c:0x4a352c);
  b.scale.set(isFemale?.105:.135,isFemale?.022:.034,isFemale?.028:.035);
  b.rotation.z=celebrate?(i?-1:1)*(isFemale?.18:.15):(i?1:-1)*(mood==='fast'?.36:mood==='effort'?.24:(isFemale?-.10:-.06));
  b.position.y=celebrate?2.91:(isFemale?2.87:2.86);
 });
 person.eyes.forEach((eye,i)=>{
  eye.scale.set(
   celebrate?.108:(isFemale?.092:.078),
   celebrate?.040:(isFemale?.112:.096),
   .048
  );
  eye.rotation.z=celebrate?(i?-1:1)*.13:0;
  person.catchlights[i].visible=!celebrate;
  person.catchlights[i].scale.set(isFemale?.029:.024,isFemale?.034:.028,.016);
  person.lashes[i].visible=isFemale;
 });
 for(const cheek of person.cheeks){
  cheek.visible=isFemale||celebrate;
  cheek.scale.set(celebrate?.13:.11,celebrate?.075:.062,.038);
 }
}

 // The finish celebration is keyed to the verified line time, so seeking and pausing are repeatable.
 const paper=new T.InstancedMesh(new T.PlaneGeometry(.48,.23),new T.MeshBasicMaterial({side:T.DoubleSide}),64);
 paper.frustumCulled=false;paper.visible=false;scene.add(paper);
 const paperPose=new T.Object3D();
 for(let i=0;i<paper.count;i++)paper.setColorAt(i,new T.Color([0xeab947,0x067c80,0xf57848,0xfff3cc][i%4]));
 function finishStreamers(seconds){
  paper.visible=seconds>=0&&seconds<7.5;
  if(!paper.visible)return;
  for(let i=0;i<paper.count;i++){
   const t=seconds-(i%13)*.11,side=i%2?1:-1;
   const height=t<0?-1:2+(8+(i%7)*.6)*t-2.6*t*t;
   paperPose.position.set(-81+Math.sin(i*2.1)*(1+2*t),height,-24+side*(12-(1.2+i%4)*t));
   paperPose.rotation.set(i*.4+t*5,i*.7+t*3,i+t*4);
   paperPose.scale.setScalar(height>.2?1:0);paperPose.updateMatrix();paper.setMatrixAt(i,paperPose.matrix);
  }
  paper.instanceMatrix.needsUpdate=true;
 }
 const actor=avatar(0xffffff);
 // Both the live finish and the portrait sample this pose using time since the line crossing.
 function finishProps(person){
  if(person.finishProps)return person.finishProps;
  const sign=new T.Group(),fabric=document.createElement('canvas');
  fabric.width=768;fabric.height=220;
  const pen=fabric.getContext('2d');
  pen.fillStyle='#113e42';pen.fillRect(0,0,768,220);
  pen.strokeStyle='#eac971';pen.lineWidth=8;pen.strokeRect(9,9,750,202);
  pen.font='bold 132px Arial';pen.textAlign='center';pen.fillStyle='#fff5d6';pen.fillText('FINISH!',384,159);
  const texture=new T.CanvasTexture(fabric);texture.colorSpace=T.SRGBColorSpace;
  const panel=new T.Mesh(new T.BoxGeometry(2.66,.76,.065),new T.MeshBasicMaterial({map:texture}));
  sign.add(panel);person.group.add(sign);
  const poles=[-1,1].map(side=>body(sign,cylinder,0x936841,side*.89,3,.10,.03,1.66,.03));
  // A pair of matching quadratic arcs gives the pant and smile identical topology for morphing.
  const vertices=[],happy=[],samples=22;
  for(let i=0;i<samples;i++){
   for(const [x,top] of [[i,0],[i+1,0],[i+1,1],[i,0],[i+1,1],[i,1]]){
    const u=x/samples,arc=4*u*(1-u);
    vertices.push((2*u-1)*.106,(top?.091:-.091)*arc,0);
    happy.push((2*u-1)*.205,(top?-.014:-.112)*arc,.001);
   }
  }
  const shape=new T.BufferGeometry();
  shape.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  shape.morphAttributes.position=[new T.Float32BufferAttribute(happy,3)];
  const smile=new T.Mesh(shape,new T.MeshBasicMaterial({color:0x713336,side:T.DoubleSide}));
  smile.position.set(0,2.49,.74);person.group.add(smile);
  return person.finishProps={sign,panel,poles,smile};
 }
 const finishHand=new T.Vector3(),finishEdge=new T.Vector3(),poleAxis=new T.Vector3(0,1,0);
 function poseFinish(person,seconds){
  const {sign,panel,poles,smile}=finishProps(person),mix=T.MathUtils.lerp,smooth=T.MathUtils.smoothstep;
  const recovered=smooth(seconds,1.25,3.1),lift=smooth(seconds,3.15,5.85);
  const unfurl=smooth(lift,.12,.58);
  const breath=Math.sin(seconds*5.4)*(1-recovered),angle=mix(.18,2.25,lift);
  sign.visible=unfurl>.01;smile.visible=true;person.mouth.visible=false;
  smile.morphTargetInfluences[0]=recovered;smile.scale.y=1+.24*breath;
  person.sweat.visible=recovered<.35;
  for(const cheek of person.cheeks)cheek.visible=person.isFemale||recovered>.12;
  person.group.rotation.x=.064*(1-recovered)+.014*breath;
  // Keep the finish banner cleanly above the head & cap throughout the entire lift (zero head/cap clipping).
  panel.position.set(0,mix(3.96,4.24,lift),.16);
  panel.scale.set(Math.max(.001,unfurl),Math.max(.001,unfurl),1);
  const armBase=person.isFemale?.44:.48;
  person.limbs.forEach(([side,leg,arm],i)=>{
   leg.rotation.x=0;arm.position.set(side*mix(armBase,.58,lift),1.91,0);
   arm.rotation.set(-.1*(1-lift)+breath*.055,0,side*angle);
   finishHand.set(side*(mix(armBase,.58,lift)+.38*Math.sin(angle)),1.91-.39*Math.cos(angle),.16);
   finishEdge.set(side*.89*unfurl,panel.position.y-.04*unfurl,panel.position.z-.04);
   const pole=poles[i];pole.position.copy(finishHand).lerp(finishEdge,.5);
   pole.scale.y=finishHand.distanceTo(finishEdge);
   pole.quaternion.setFromUnitVectors(poleAxis,finishEdge.sub(finishHand).normalize());
  });
 }
 // Split each leg at the knee. Bind the palm to the animated cap in world space.
 function petRig(person){
  const g=person.group,neck=new T.Group(),face=new T.Group();
  const props=finishProps(person);
  neck.position.y=2.24;face.position.y=-2.24;neck.add(face);
  for(const part of [...g.children]){
   if(![person.maleBody,person.femaleBody,props.sign,person.bibMesh].includes(part)&&
      !person.limbs.some(([,leg,arm])=>part===leg||part===arm))face.add(part);
  }
  g.add(neck);
  const knees=[];
  for(const [,leg] of person.limbs)for(const variant of leg.children){
   const knee=new T.Group(),ankle=new T.Group();
   knee.position.y=-.44;ankle.position.y=-.43;knee.add(ankle);
   for(const part of [...variant.children]){
    if(part.position.y>-.6)continue;
    const shoe=part.position.y<-.8;
    part.position.y+=shoe?.87:.44;
    (shoe?ankle:knee).add(part);
   }
   body(knee,avatarBall,0xffd2a8,0,-.11,0,.135,.22,.14);
   variant.add(knee);knees.push({knee,ankle});
  }
  const reach=new T.Group();g.add(reach);
  const upper=body(reach,avatarBall,0xffffff,0,0,0,.155,1,.155);
  const lower=body(reach,avatarBall,0xffd2a8,0,0,0,.125,1,.125);
  const palm=body(reach,avatarBall,0xffd2a8,0,0,0,.21,.092,.158);
  body(palm,avatarBall,0xf5bc92,-.25,-.13,.79,.47,.65,.39);
  return {knees,neck,reach,upper,lower,palm};
 }
 function petPose(person,beat,cap){
  const {knees,neck,reach,upper,lower,palm}=person.petRig??=petRig(person);
  const {bend,pat,stroke}=beat,g=person.group;
  const angle=.94*bend;
  g.position.y-=.87*(1-Math.cos(angle))*g.scale.y;
  neck.rotation.set(.21*bend,.86*bend,-.1*bend,'YXZ');
  for(const [side,leg,arm] of person.limbs){
   leg.rotation.x=-angle;
   if(side<0)arm.rotation.x=-.65*bend;
  }
  for(const {knee,ankle} of knees){knee.rotation.x=2*angle;ankle.rotation.x=-angle}
  const arm=person.limbs[1][2];
  arm.visible=pat<=.001;reach.visible=!arm.visible;
  if(!reach.visible)return;
  upper.material.color.copy(person.colorables[0].material.color);
  lower.material.color.setHex(person.sleeves[1].visible?0x25354b:0xffd2a8);
  const target=g.worldToLocal(cap.localToWorld(new T.Vector3(.13*stroke,.448-.017*stroke*stroke,0)));
  target.y+=.092;
  const shoulder=arm.position;
  palm.position.copy(shoulder).add(new T.Vector3(.11,-.43,.13)).lerp(target,pat);
  palm.position.z+=.21*Math.sin(pat*Math.PI);
  const elbow=shoulder.clone().lerp(palm.position,.5);
  elbow.y-=.14;elbow.z+=.14;
  for(const [piece,start,end] of [[upper,shoulder,elbow],[lower,elbow,palm.position]]){
   piece.position.copy(start).lerp(end,.5);
   piece.scale.y=start.distanceTo(end)/2+.095;
   piece.quaternion.setFromUnitVectors(poleAxis,end.clone().sub(start).normalize());
  }
 }
 let photoStage;
 function finishPhoto(index,pacer,beat){
  if(!photoStage){
   const set=new T.Scene(),lens=new T.PerspectiveCamera(33,1,.1,60);
   const backdrop=document.createElement('canvas');backdrop.width=backdrop.height=800;
   const ctx=backdrop.getContext('2d'),sky=ctx.createLinearGradient(0,0,0,670);
   sky.addColorStop(0,'#80caca');sky.addColorStop(.7,'#ffebbe');sky.addColorStop(1,'#ffc580');
   ctx.fillStyle=sky;ctx.fillRect(0,0,800,800);
   ctx.fillStyle='#fff4cc';ctx.beginPath();ctx.arc(623,175,92,0,2*Math.PI);ctx.fill();
   ctx.fillStyle='#71aca7';ctx.fillRect(668,106,5,344);
   for(let i=0;i<8;i++)ctx.fillRect(640,165+i*31,61,27);
   ctx.fillRect(630,411,82,110);
   for(let i=0;i<32;i++){
    ctx.fillStyle=i%2?'#85b8b2':'#9ac5b6';ctx.fillRect(i*27,415+i*73%145,36,260);
   }
   ctx.fillStyle='#60958d';ctx.fillRect(0,563,800,237);
   ctx.fillStyle='#76ada0';ctx.fillRect(0,590,800,210);
   ctx.fillStyle='#fee7ad';ctx.fillRect(0,632,800,5);
   for(let i=0;i<34;i++){
    ctx.save();ctx.translate(i*127%800,i*61%540);ctx.rotate(i*2);
    ctx.fillStyle=['#fff8d7','#f48758','#ffc14b','#148984'][i%4];ctx.fillRect(-4,-9,8,18);ctx.restore();
   }
   set.background=new T.CanvasTexture(backdrop);set.background.colorSpace=T.SRGBColorSpace;
   const key=new T.DirectionalLight(0xfff1d4,2.15);key.position.set(-4,7,5);
   set.add(key,new T.HemisphereLight(0xfffdfa,0xffdfbf,1.95));
   for(const x of [-1.27,1.11]){
    const shade=new T.Mesh(new T.CircleGeometry(1,48),new T.MeshBasicMaterial({color:0x173431,transparent:true,opacity:.29}));
    shade.userData.runner=x<0;shade.position.set(x,0,.14);shade.rotation.x=-Math.PI/2;shade.scale.set(1.03,.78,1);set.add(shade);
   }
   const photo=document.createElement('canvas');photo.width=photo.height=800;
   photoStage={set,lens,person:avatar(0xffffff,set),photo};
  }
  const {set,lens,person,photo}=photoStage;
  paintActor(person,palette[index]);animateFace(person,index,now,'celebrate');poseFinish(person,7);
  person.group.position.set(pacer?-1.27:0,-.12,0);person.group.rotation.y=pacer?.11:.24*(1-beat.settle);
  if(!pacer)poseFinish(person,3.5+3.5*beat.soloLift);
  for(const shadow of set.children.filter(o=>o.isMesh)){
   shadow.visible=!!pacer||shadow.userData.runner;
   if(shadow.userData.runner)shadow.position.x=pacer?-1.27:0;
  }
  const dog=pacer?.dog;
  if(dog){
  dog.sit(beat.time);
  dog.root.position.set(1.17,0,.2);dog.root.rotation.set(0,-.59,0);dog.root.scale.setScalar(1.23);
  set.add(dog.root);
  }
  const orbit=1-beat.settle;
  lens.position.set(orbit*2.3,3.54+orbit*.85,9.85+orbit*.68);lens.lookAt(0,2.13,0);
  const prev=renderer.getSize(new T.Vector2());
  try{
   renderer.setSize(800,800,false);renderer.render(set,lens);
   photo.getContext('2d').drawImage(canvas,0,0,800,800);
  }finally{dog?.root.removeFromParent();renderer.setSize(prev.x,prev.y,false)}
  return photo;
 }
 let portraitStage;
 function finishPortrait(index){
  const subject=runners[index];if(!Number.isFinite(subject?.finish?.crossed))return null;
  if(!portraitStage){
   const studio=new T.Scene();studio.background=new T.Color(0xb2a499);
   const key=new T.DirectionalLight(0xffe9cd,2);key.position.set(-3,6,5);
   studio.add(key,new T.HemisphereLight(0xfff4de,0xc1a695,1.8));
   const lens=new T.OrthographicCamera(-1.56,1.56,2.7,-2.7,.1,100);
   lens.position.set(.42,2.48,10);lens.lookAt(0,2.16,0);
   portraitStage={studio,lens,person:avatar(0xffffff,studio)};
  }
  const {studio,lens,person}=portraitStage;
  paintActor(person,palette[index%palette.length]);
  animateFace(person,index,subject.finish.crossed,'celebrate');poseFinish(person,7);
  const portrait=document.createElement('canvas');portrait.width=416;portrait.height=720;
  const prev=renderer.getSize(new T.Vector2());
  try{
   renderer.setSize(416,720,false);renderer.render(studio,lens);
   portrait.getContext('2d').drawImage(canvas,0,0,416,720);
  }finally{renderer.setSize(prev.x,prev.y,false)}
  return portrait;
 }
 function paintActor(actor,color){
  for(const mesh of actor.colorables)mesh.material.color.set(color);
 }
 const aim=new T.Vector3(),eye=new T.Vector3(),hotel=new T.Vector3(270,75,-404);
 const runner=new T.Vector3(),mid=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 let width=0,height=0,previousColor='';
 function draw(m,color,pass,time){
  const bridge=pass.bridge,finish=bridge===finishSite,startScene=bridge===startSite;
  showModel(bridge);
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(w!==width||h!==height){width=w;height=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
  if(color!==previousColor){paintActor(actor,color);previousColor=color}
  const gateX=startScene?53:-80,gateZ=startScene?18:-24;
  // Keep the avatar inside the modelled lane, without changing the watch or gate timing.
  const lateral=(startScene||finish)?bridgeDistance(pass,time,2):0;
  const lane=course===raceCourse?T.MathUtils.clamp(lateral,-2,2):lateral;
  const p=(finish||startScene)?{x:gateX+m,z:gateZ+lane,yaw:-Math.PI/2}:deckPosition(m,bridge);
  const elapsed=(time-(pass.crossed??time))/1000,mobile=camera.aspect<1.15,mac=bridge===bridges[1];
  const smooth=T.MathUtils.smoothstep,lerp=T.MathUtils.lerp;
  const celebrate=finish&&Number.isFinite(pass.crossed)&&elapsed>=0;
  const companion=film?.personal?.pacer?.state;
  const together=celebrate&&companion?.done&&companion.finished;
  const beat=together?GoldenPacer.finishGreeting(elapsed):null;
  if(beat){
   // Pose on the stripe rather than following the watch into the finish chute.
   p.x=gateX-1.1;
   const lineSide=bridgeDistance(pass,pass.crossed,2)??0;
   p.z=gateZ+(course===raceCourse?T.MathUtils.clamp(lineSide,-2,2):lineSide);
  }
  if(actor.petRig){
   const {knees,neck,reach}=actor.petRig;
   neck.rotation.set(0,0,0);reach.visible=false;actor.limbs[1][2].visible=true;
   for(const {knee,ankle} of knees)knee.rotation.x=ankle.rotation.x=0;
  }
  const swing=finish&&time>=runners[selected].points.at(-1)[0]?0:Math.sin(m*1.7);
  animateFace(actor,selected,time,celebrate?'celebrate':undefined);
  actor.group.visible=!startScene||time>=pass.visibleFrom;
  if(celebrate){
   actor.group.position.set(p.x,bridge.height+(beat ? .86 : 1.45),p.z);
   actor.group.rotation.set(0,p.yaw,0);actor.group.scale.setScalar(1.92);
   poseFinish(actor,beat?.pose??elapsed);
  }else{
   if(actor.finishProps){
    actor.finishProps.sign.visible=false;actor.finishProps.smile.visible=false;actor.mouth.visible=true;
   }
   actor.group.position.set(p.x,bridge.height+1.45+.13*Math.abs(swing),p.z);
   actor.group.rotation.set(0,p.yaw,0);actor.group.scale.setScalar(1.92);
   const armBase=actor.isFemale?.44:.48;
   for(const [side,leg,arm] of actor.limbs){
    leg.rotation.x=side*swing*.65;
    arm.position.set(side*armBase,1.91,0);
    arm.rotation.x=-side*swing*.8;arm.rotation.z=0;
   }
  }
  const mix=finish?(beat?smooth(elapsed,8.5,9.9):smooth(elapsed,6.1,7.5)):startScene?smooth(elapsed,-4,0):smooth(m,16,mac?46:48);
  let shot='';
  finishStreamers(finish?elapsed:-1);
  runner.copy(actor.group.position);runner.y+=3.3;
  if(startScene){
   if(elapsed<0){
    // Descend from the skyline into the plaza, then cut on the runner's own line crossing.
    const entry=smooth(elapsed,-8,0),angle=-2.78-entry*.22;
    const radius=lerp(775,410,entry)*(mobile?1.25:1);
    aim.set(lerp(133,87,entry),lerp(94,50,entry),lerp(100,63,entry));
    eye.set(aim.x+Math.sin(angle)*radius,aim.y+lerp(145,55,entry),aim.z+Math.cos(angle)*radius);
    shot='市民廣場 · 起跑門與臺北 101';
   }else if(elapsed<3.6){
    const launch=smooth(elapsed,0,3.6);
    aim.set(p.x-4,4.1,p.z);eye.set(p.x+lerp(16,10,launch),3.4+launch*2,p.z+5-launch*3);
    shot='通過起跑線 · 身後跟拍';
   }else if(elapsed<9){
    const push=smooth(elapsed,3.6,9);
    aim.set(p.x,5.95,p.z);eye.set(p.x-lerp(9,6.8,push),6.05,p.z-lerp(3.4,1.4,push));
    shot='起跑 · 跑者正面';
   }else{
    const release=smooth(elapsed,9,12);
    aim.set(p.x-1,4,p.z);eye.set(p.x+8+release*10,7+release*5,p.z+9);
    shot='離開市府 · 仁愛路';
   }
  }else if(finish){
   if(elapsed < -4.2){
    const close=smooth(elapsed,-8,-4.2);
    aim.set(p.x-5,4.4,p.z);eye.set(p.x+lerp(20,11,close),lerp(7,5,close),p.z-4);
    shot='南京東路 · 最後直線';
   }else if(elapsed<0){
    const close=smooth(elapsed,-4.2,0);
    aim.set(p.x,5.85,p.z);eye.set(p.x-lerp(9,6.2,close),6.1,p.z-lerp(3.4,1.7,close));
    shot='終點前 · 跑者正面';
   }else if(elapsed<6.1){
    const pull=smooth(elapsed,2.85,5.85);
    aim.set(p.x,bridge.height+lerp(6.3,5.65,pull),p.z);
    eye.set(p.x-lerp(6.7,15,pull),aim.y+.35,p.z-lerp(1.1,.7,pull));
    shot=elapsed<1.25?'衝線 · 調整呼吸':elapsed<3.15?'完賽 · 露出笑容':'完賽 · 舉起完賽牌';
   }else{
    const lowEye=new T.Vector3(p.x-15,bridge.height+6,p.z-.7);
    const wideEye=mobile?new T.Vector3(45,65,-23):new T.Vector3(-7,44,-23);
    a.set(-80,7,-24).sub(wideEye).normalize();b.set(-423,23,87).sub(wideEye).normalize();
    const wideAim=a.add(b).normalize().multiplyScalar(120).add(wideEye);
    aim.set(p.x,bridge.height+5.65,p.z).lerp(wideAim,mix);eye.copy(lowEye).lerp(wideEye,mix);
    eye.y+=Math.sin(Math.PI*mix)*10;
    shot=mix<.85?'越過終點 · 鏡頭拉高':'終點門 · 臺北小巨蛋';
   }
  }else if(mac){
   // Look along the runner's lane, then arc outside the bridge to frame the entire arch and both decks.
   const rear=p.yaw+Math.PI-.28,side=.60;
   const angle=rear+Math.atan2(Math.sin(side-rear),Math.cos(side-rear))*mix;
   const sideDistance=Math.max(132,112/(camera.aspect*Math.tan(T.MathUtils.degToRad(camera.fov/2))));
   const radius=T.MathUtils.lerp(23,sideDistance,mix);
   aim.set(T.MathUtils.lerp(p.x+5*Math.sin(p.yaw),-135,mix),
           T.MathUtils.lerp(bridge.height+5,24,mix),
           T.MathUtils.lerp(p.z+5*Math.cos(p.yaw),610,mix));
   eye.set(aim.x+Math.sin(angle)*radius,aim.y+T.MathUtils.lerp(5,11,mix),aim.z+Math.cos(angle)*radius);
  }else{
  const rear=p.yaw+Math.PI,side=Math.atan2(182,168);
  const angle=rear+Math.atan2(Math.sin(side-rear),Math.cos(side-rear))*mix;
  aim.set(p.x+8*mix,14+8*mix,p.z-(mobile?80:48)*mix);
  const radius=T.MathUtils.lerp(20,mobile?314:248,mix);
  eye.set(aim.x+Math.sin(angle)*radius,aim.y+T.MathUtils.lerp(6,mobile?110:72,mix),aim.z+Math.cos(angle)*radius);
  if(mix>0){
   mid.copy(runner).lerp(hotel,.5);
   const retreat=eye.clone().sub(runner).normalize();
   const vfov=T.MathUtils.degToRad(camera.fov),hfov=2*Math.atan(Math.tan(vfov/2)*camera.aspect);
   const limit=Math.min(hfov*.64,vfov*1.22);
   for(let i=0;i<100;i++){
    a.copy(runner).sub(eye).normalize();b.copy(hotel).sub(eye).normalize();
    if(a.angleTo(b)<limit)break;
    eye.addScaledVector(retreat,14*mix);
   }
   a.copy(runner).sub(eye).normalize();b.copy(hotel).sub(eye).normalize();
   const center=a.add(b).normalize().multiplyScalar(eye.distanceTo(mid)).add(eye);
   aim.lerp(center,mix);
  }
  }
  if(companion&&companion.gap!=null&&Math.abs(companion.gap)<10){
   if(startScene&&elapsed>=0&&elapsed<9){
    if(elapsed<3.6){
     aim.set(p.x-3,3.9,p.z+1.55);eye.set(p.x+16,5.4,p.z-2);
    }else{
     const arc=smooth(elapsed,3.6,9);
     aim.set(p.x,3.95,p.z+1.65);eye.set(p.x-15,5.2,p.z-2+5*arc);
    }
   }else if(beat){
    const pull=smooth(elapsed,4.35,6.8);
    aim.lerp(new T.Vector3(p.x,bridge.height+4.18-.41*beat.bend+1.47*pull,p.z+1.9),1-mix);
    eye.lerp(new T.Vector3(p.x-13.4-4.9*pull,bridge.height+5.4+.7*pull,p.z+1.5-5*beat.bend),1-mix);
    if(mix<.5)shot=elapsed<1?'衝線 · 迎接':elapsed<5?'謝謝你陪我跑！':'一起完賽！';
   }
  }
  camera.position.copy(eye);camera.lookAt(aim);renderRaceScene(scene,time,actor.group.position,new T.Vector3(p.x,bridge.height+(beat?1.03:1.38),p.z),p.yaw,2.05,beat?3.9:3.6,beat);
  a.copy(runner).project(camera);
  actorAnchor=actor.group.visible&&a.z>=-1&&a.z<=1?[(a.x+1)*w/2,(1-a.y)*h/2]:null;
  placeMoments(true);
  const arena=$('arenaLabel');
  arena.hidden=!finish||mix<.55;
  if(!arena.hidden){
   a.set(-423,32,87).project(camera);
   arena.style.left=Math.max(48,Math.min(w-48,(1+a.x)*w/2))+'px';arena.style.top=(1-a.y)*h/2+'px';
  }
  const gate=$('startLabel');gate.hidden=!startScene||mix>.15;
  const hall=$('hallLabel');hall.hidden=gate.hidden;
  if(!gate.hidden){
   a.set(149,45,17).project(camera);hall.style.left=(1+a.x)*w/2+'px';hall.style.top=(1-a.y)*h/2+'px';
   a.set(53,12,18).project(camera);gate.style.left=(1+a.x)*w/2+'px';gate.style.top=(1-a.y)*h/2+'px';
  }
  const label=$('bridgePin');label.hidden=startScene||finish||mix<.55;
  if(!label.hidden){
   a.copy(runner);a.y+=4;a.project(camera);
   label.style.left=(a.x+1)*w/2+'px';label.style.top=(1-a.y)*h/2+'px';label.style.background=color;
  }
  if(startScene||finish)$('shot').textContent=shot;
  else if(mac)$('shot').textContent=m<16?'麥帥一橋 · 身後跟拍':m<46?'鏡頭移向橋外側':'基隆河 · 鋼拱與雙層橋面';
  else $('shot').textContent=m<16?'橋面 · 身後跟拍':m<48?'橋面 · 鏡頭轉向河面':'基隆河 · 圓山大飯店';
 }
 let duelScene,duelActors,street,turnMarker,lastRoadEvent,origin,laneSide;
 function prepareRoad(){
  if(duelScene)return;
  duelScene=new T.Scene();duelScene.background=new T.Color(0xe1eff0);duelScene.fog=new T.Fog(0xe1eff0,32,105);
  duelScene.add(new T.HemisphereLight(0xfffaf0,0xacbec1,1.6),new T.DirectionalLight(0xfff1da,1.85));
  street=new T.Group();duelScene.add(street);
  const ground=(geo,c,x,y,z,w,h,d)=>body(street,geo,c,x,y,z,w,h,d);
  ground(cube,0xb9d5b9,0,-.36,0,250,.5,280);
  ground(cube,0x718390,0,-.11,0,15,.2,250);
  for(const side of [-1,1]){
   ground(cube,0xe4e1cd,side*9,-.07,0,3,.28,250);
   ground(cube,0xf0e3b4,side*7.1,.01,0,.09,.02,250);
  }
  for(let z=-72;z<=84;z+=12){
   for(const x of [-3.6,3.6])ground(cube,0xf5f1dd,x,.015,z,.12,.025,3.2);
   ground(cylinder,0x816e51,-11,1.5,z,.26,3,.26);
   ground(leaf,0x649a77,-11,4,z,2,2.4,2);
   ground(cube,0xb7c9c8,-21,4,z,7,8,9);
   for(const side of [-1,1]){
    ground(cube,0xd1dad5,side*8,.6,z,.14,1.2,.14);
    ground(cube,0x527e82,side*8,1.05,z+3.0,.12,.12,6.1);
   }
  }
  turnMarker=new T.Group();duelScene.add(turnMarker);turnMarker.visible=false;
  const cone=new T.ConeGeometry(.33,1.0,12);
  for(const [x,z] of [[-1,1.2],[0,1.8],[1,1.2],[0,-4],[0,-9]]){
   body(turnMarker,cube,0x594b44,x,.06,z,.7,.12,.7);
   body(turnMarker,cone,0xe46a32,x,.6,z,1,1,1);
   body(turnMarker,cylinder,0xffecd4,x,.56,z,.22,.17,.22);
  }
  const cv=document.createElement('canvas');cv.width=384;cv.height=128;
  const cc=cv.getContext('2d');cc.fillStyle='#173859';cc.fillRect(0,0,384,128);
  cc.fillStyle='#fff';cc.textAlign='center';cc.font='bold 53px system-ui';cc.fillText('↶  折返點',192,81);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
  const board=new T.Sprite(new T.SpriteMaterial({map:tex}));board.position.set(2.9,2.3,1.2);board.scale.set(4.2,1.4,1);turnMarker.add(board);
  duelActors=[avatar(0xffffff,duelScene),avatar(0xffffff,duelScene)];
  for(const person of duelActors){
   person.group.scale.setScalar(.76);
   body(person.group,ball,0x515f66,0,-.04,0,.53,.05,.45);
  }
 }
 function prepareDuel(duel){
  prepareRoad();
  if(lastRoadEvent!==duel){
   lastRoadEvent=duel;origin=at(runners[duel.index].points,duel.time).p;
   duelActors[1].group.visible=true;
   const entry=trackStep(at(runners[duel.other].points,duel.from).p,at(runners[duel.index].points,duel.from).p);
   laneSide=entry.dx*duel.heading[1]-entry.dy*duel.heading[0]<0?-1:1;
   paintActor(duelActors[0],palette[duel.index%palette.length]);
   paintActor(duelActors[1],palette[duel.other%palette.length]);
  }
 }
 function drawDuel(duel,fix,time){
  prepareDuel(duel);turnMarker.visible=false;duelActors[0].group.rotation.y=0;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(w!==width||h!==height){width=w;height=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
  const progress=trackStep(origin,fix.front);
  const travel=progress.dx*duel.heading[0]+progress.dy*duel.heading[1];
  // Use metres along/across travel. Separate overlapping watches laterally by one character width.
  const lane=fix.across+laneSide*1.8*(1-T.MathUtils.smoothstep(Math.abs(fix.across),0,2.5));
  const positions=[duelActors[0].group.position,duelActors[1].group.position];
  positions[0].set(lane/2,.06,fix.gap/2);positions[1].set(-lane/2,.06,-fix.gap/2);
  street.rotation.x=0;street.position.y=0;street.position.z=-((travel-fix.gap/2)%12);
  duelActors.forEach((person,i)=>{
   animateFace(person,i===0?duel.index:duel.other,time);
   const stride=Math.sin((time-duel.time)*.009+i);
   person.group.position.y+=.04*Math.abs(stride);
   for(const [side,leg,arm] of person.limbs){leg.rotation.x=side*stride*.64;arm.rotation.x=-side*stride*.76}
  });
  const side=T.MathUtils.smoothstep(fix.gap,-2.4,-.8);
  const wide=T.MathUtils.smoothstep(fix.gap,.8,3.8);
  const angle=T.MathUtils.lerp(.25,2.95,side)-wide*1.35;
  const span=Math.hypot(lane,fix.gap),halfFov=T.MathUtils.degToRad(camera.fov/2);
  const fit=(span*.5+1.6)/Math.tan(halfFov)/Math.min(1,camera.aspect);
  const radius=Math.max(6.8-side*3.3+wide*8,fit*(1-side*.3));
  aim.copy(positions[0]).lerp(mid.copy(positions[0]).lerp(positions[1],.5),.35+side*.65);aim.y=1.35+side*.53;
  eye.set(aim.x+Math.sin(angle)*radius,3.4-side*1.25+wide*4,aim.z-Math.cos(angle)*radius);
  camera.position.copy(eye);camera.lookAt(aim);renderRaceScene(duelScene,time,mid,positions[0],0,1,lane>0?1.7:-1.7);
  const labels=positions.map(v=>{a.copy(v);a.y+=2.95;a.project(camera);return [(1+a.x)*w/2,(1-a.y)*h/2]});
  if(Math.abs(labels[0][0]-labels[1][0])<55&&Math.abs(labels[0][1]-labels[1][1])<24)labels[1][1]-=24;
  for(const [i,id] of ['duelChaser','duelPeer'].entries()){
   const el=$(id),index=i===0?duel.index:duel.other;
   el.textContent=runners[index].name;el.style.background=palette[index%palette.length];
   el.style.left=Math.max(el.offsetWidth/2,Math.min(w-el.offsetWidth/2,labels[i][0]))+'px';
   el.style.top=Math.max(24,labels[i][1])+'px';
  }
  actorAnchor=labels[0];
  $('shot').textContent=fix.gap<-.5?'身後跟拍 · 追近':fix.gap<=.5?'斜前特寫 · 並肩':'拉遠同框 · 領先';
  a.set(0,0,1).project(camera);b.set(0,0,0).project(camera);
  $('duelArrow').style.transform='rotate('+Math.atan2((b.y-a.y)*h,(a.x-b.x)*w)+'rad)';
 }
 const poiViews=new Map();
 function drawLandmark(event,travel,fix){
  const site=event.site,w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(w!==width||h!==height){width=w;height=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
  if(!poiViews.has(site)){
   const set=LandmarkScenes.makeScene(T,site),person=avatar(0xffffff,set);
   person.group.scale.setScalar(.78);poiViews.set(site,{set,person});
  }
  const {set,person}=poiViews.get(site);
  if(person.index!==event.index){paintActor(person,palette[event.index%palette.length]);person.index=event.index}
  animateFace(person,event.index,now);
  const stride=Math.sin(travel*2.8);
  const z=(fix[site.axis+1]-event.line)*(site.axis===0?northMetres:eastMetres)*site.sign;
  person.group.position.set(0,.08+Math.abs(stride)*.045,z);
  for(const [side,leg,arm] of person.limbs){leg.rotation.x=side*stride*.64;arm.rotation.x=-side*stride*.76}
  const reveal=T.MathUtils.smoothstep(now,event.time-5100,event.time+700);
  const side=Math.sign(site.x),lift=site.id==='circle'?15:6;
  const frame=Math.max(1,1.5/camera.aspect);
  if(site.id==='water15'){
   // Follow the eye line along the curb, turning toward the offered cup as it passes.
   const followStation=!!reel;
   const near=T.MathUtils.smoothstep(z,-10,-3);
   person.group.visible=followStation;
   person.group.position.x=-3.45;
   if(followStation){
    // Keep the runner on the left, then move alongside for an unobstructed cup and crowd.
    camera.position.set(-4.4+near*.65,2.25-.62*near,z-6.2+near*4.7);
    camera.lookAt(-4.6-1.7*near,1.48,z+3-2*near);
   }else{
    camera.position.set(-3.3,1.62+.025*Math.sin(travel*2.8),z);
    camera.lookAt(-5.7,1.43,z+Math.max(1.1,Math.min(9,1.4-z)));
   }
   set.userData.animateStation((now-event.time)/1000);
  }else if(site.id==='viaduct'){
   camera.position.set(1.3+1.8*reveal,2.5+.6*reveal,z-(9+23*reveal)*frame);
   camera.lookAt(0,3.4+2.0*reveal,z+8);
  }else if(['meiti','eastGate'].includes(site.id)){
   const meiti=site.id==='meiti';
   // Keep the horizon at athlete height while crossing the opening in the levee.
   camera.position.set(1.1+(meiti?2:0)*reveal,2.4+.35*reveal,z-(7.4+(meiti?10*reveal:0))*frame);
   camera.lookAt(meiti?-5.6*reveal:site.x*.4,2.1+reveal*(meiti?.65:1.4),meiti?z*(1-.60*reveal)+7:z+10);
  }else{
   camera.position.set(-side*(1.4+reveal*15)*frame,3.25+reveal*lift*frame,z-6-reveal*16*frame);
   camera.lookAt(site.x*reveal*.48,1.5+reveal*2,z*(1-reveal*.63));
  }
  renderRaceScene(set,now,person.group.position);
  a.copy(person.group.position);a.y+=2.85;a.project(camera);actorAnchor=[(1+a.x)*w/2,(1-a.y)*h/2];
 }
 function drawPeak(event,travel,fix){
  if(event.site){drawLandmark(event,travel,fix);return}
  prepareRoad();
  const person=duelActors[0],w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(w!==width||h!==height){width=w;height=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
  if(lastRoadEvent!==event){
   lastRoadEvent=event;duelActors[1].group.visible=false;
   paintActor(person,palette[event.index%palette.length]);
  }
  const slope=event.kind==='grade';
  const ratio=slope?event.grade/100:0;
  // Grade is rise over horizontal travel along +Z. Keep the road touching the runner as it scrolls.
  street.rotation.x=-Math.atan(ratio);
  street.position.z=-(travel%12)*Math.cos(street.rotation.x);
  street.position.y=street.position.z*ratio;
  animateFace(person,event.index,now);
  const stride=Math.sin(travel*2.8);
  person.group.position.set(0,.06+.04*Math.abs(stride),0);
  for(const [side,leg,arm] of person.limbs){leg.rotation.x=side*stride*.64;arm.rotation.x=-side*stride*.76}
  turnMarker.visible=event.kind==='turn';person.group.rotation.y=0;
  if(turnMarker.visible){
   street.position.set(0,0,0);
   const step=trackStep(event.origin,fix),[hx,hy]=event.heading;
   const z=step.dx*hx+step.dy*hy,x=step.dx*hy-step.dy*hx;
   person.group.position.x=x;person.group.position.z=z;
   const sweep=T.MathUtils.smoothstep(now,event.time-3400,event.time+800);
   person.group.rotation.y=Math.PI*T.MathUtils.smoothstep(now,event.time-550,event.time+550);
   camera.position.set(x+2+sweep*7,3+sweep*2,z-6+sweep*5);
   camera.lookAt(x,1.15,z+1);
  }else if(slope){
   const side=T.MathUtils.smoothstep((travel-event.startMetres)/30,.16,.58);
   const angle=T.MathUtils.lerp(-.14,-Math.PI/2,side),radius=6+side*2;
   camera.position.set(Math.sin(angle)*radius,2.8-side*.8,-Math.cos(angle)*radius);
   camera.lookAt(0,1.05,.4);
  }else{
   // The retreating camera faces the athlete as the TCX value crests.
   const orbit=T.MathUtils.smoothstep(now,event.time-3400,event.time+450);
   const angle=.38+orbit*2.54,radius=T.MathUtils.lerp(5.9,2.95,orbit);
   camera.position.set(Math.sin(angle)*radius,2.45,-Math.cos(angle)*radius);
   camera.lookAt(0,T.MathUtils.lerp(1.35,1.91,orbit),0);
  }
  renderRaceScene(duelScene,now,person.group.position,person.group.position,person.group.rotation.y);
  a.copy(person.group.position);a.y+=2.85;a.project(camera);actorAnchor=[(1+a.x)*w/2,(1-a.y)*h/2];
 }
 const gridActors=[];
 function drawGrid(c,indices,time,seconds){
  const progress=Math.min(1,seconds/7);
  const running=Math.max(0,seconds-10);
  const drive=T.MathUtils.smoothstep(running,0,.55);
  const travel=5.6*(running-.3*(1-Math.exp(-running/.3)));
  showModel(startSite);actor.group.visible=false;finishStreamers(-1);
  if(width!==960||height!==540){
   width=960;height=540;renderer.setSize(width,height,false);
   camera.aspect=width/height;camera.updateProjectionMatrix();
  }
  const quartet=indices.length===4;
  indices.forEach((index,i)=>{
   const person=gridActors[i]??(gridActors[i]=avatar(palette[index]));
   paintActor(person,palette[index]);animateFace(person,index,time);
   const sway=Math.sin(progress*9+i);
   person.group.visible=true;person.group.scale.setScalar(1.52);
   const lane=i-(indices.length-1)/2;
   // Bend the outer lanes toward the lens so all four bibs stay in frame.
   const depth=quartet?1.1-Math.abs(lane)*.85:i%2*1.1;
   const stride=Math.sin(running*10+i*1.6)*drive;
   person.group.rotation.y=-Math.PI/2-(quartet?lane*.15:0)*(1-drive);
   person.group.rotation.order='YXZ';
   person.group.rotation.x=.12*drive;
   person.group.position.set(66+depth-travel,1.05+.055*sway+.17*Math.abs(stride),18+lane*(quartet?3.25:3.6));
   for(const [side,leg,arm] of person.limbs){
    leg.rotation.x=side*(.08*(1-drive)+stride*.72);
    arm.rotation.x=(-.28+sway*.12*side)*(1-drive)-side*stride*.83;
   }
  });
  const orbit=T.MathUtils.smoothstep(progress,.18,.78);
  const settle=T.MathUtils.smoothstep(progress,.78,1);
  const angle=.06+2.90*orbit+(quartet?.18*settle:0);
  const radius=quartet?T.MathUtils.lerp(24,12.2,orbit)-.6*settle:T.MathUtils.lerp(23,9.8,orbit);
  const lift=Math.sin(Math.PI*orbit)*(quartet?13:3);
  camera.position.set(66+radius*Math.cos(angle),8.8-3.9*orbit+lift,18+radius*Math.sin(angle));
  const focus=quartet?T.MathUtils.smoothstep(orbit,0,.54):orbit;
  camera.lookAt(55+11*focus,7-3.2*focus,18);
  if(running>0){
   const rise=T.MathUtils.smoothstep(running,1.6,5.5);
   camera.position.x-=travel+rise*14;
   camera.position.y+=rise*64;
   camera.position.z+=rise*17;
   camera.lookAt(66-travel+rise*7,3.8-rise*2,18);
  }
  renderRaceScene(scene,time,gridActors[0].group.position);
  c.drawImage(canvas,0,0,1280,720);
  for(const person of gridActors)person.group.visible=false;
  actor.group.visible=true;
 }
 // Isolate the exchange rig from bridge, finish and two-runner poses.
 let replyActor;
 function makeReplyActor(){
  const person=avatar(0xffffff,duelScene),g=person.group;
  g.scale.setScalar(.76);
  const neck=new T.Group(),face=new T.Group();
  neck.position.y=2.21;face.position.y=-2.21;neck.add(face);
  for(const part of [...g.children]){
   if(part!==person.maleBody&&part!==person.femaleBody&&!person.limbs.some(([,leg,arm])=>part===leg||part===arm))face.add(part);
  }
  g.add(neck);
  const arc=new T.QuadraticBezierCurve3(new T.Vector3(-.16,2.50,.712),new T.Vector3(0,2.31,.75),new T.Vector3(.16,2.50,.712));
  const smile=body(face,new T.TubeGeometry(arc,20,.026,8,false),0x842d2a,0,0,0,1,1,1);
  const arms=person.limbs.map(([side,,arm])=>{
   const elbow=new T.Group();arm.add(elbow);elbow.position.set(0,-.36,.15);
   const forearm=body(elbow,avatarBall,0xffd2a8,0,0,.17,.115,.122,.25);
   const fist=new T.Group();elbow.add(fist);fist.position.z=.415;
   body(fist,avatarBall,0xffd2a8,0,0,0,.168,.175,.167);
   for(let i=-1;i<=1;i++)body(fist,avatarBall,0xffcf9f,-side*.062,i*.079,.085,.101,.066,.092);
   body(fist,avatarBall,0xf4af82,-side*.12,.06,.01,.076,.12,.092).rotation.x=.55;
   return {elbow,forearm,fist};
  });
  return Object.assign(person,{neck,smile,arms});
 }
 function drawExchange(c,owner,p,event,progress){
  prepareRoad();
  lastRoadEvent=null;
  turnMarker.visible=false;duelActors[1].group.visible=false;
  const person=replyActor??=makeReplyActor(),g=person.group,gap=p.state.gap;
  const sign=event.dog?1:-1;
  const {smile,glance,pump,drive}=GoldenPacer.runnerReply(event.dog,progress);
  paintActor(person,palette[owner]);
  animateFace(person,owner,now,smile>.32?'celebrate':pump+drive>.08?'fast':undefined);
  person.neck.rotation.set(.24*glance-.12*drive,(event.dog?.45:.9)*glance,-.08*glance,'YXZ');
  person.mouth.visible=smile<=.2;person.smile.visible=!person.mouth.visible;
  person.smile.scale.x=.65+.35*smile;
  if(pump+drive>.12)person.sweat.visible=true;
  const stride=Math.sin(p.frame*.32+Math.max(0,progress-.77)*18);
  g.rotation.set(.13*drive,0,0);g.position.set(-1,.06+.04*Math.abs(stride),gap/2-.15*drive);
  person.limbs.forEach(([side,leg,arm],i)=>{
   const {elbow,forearm,fist}=person.arms[i],lift=side<0?pump:0;
   leg.rotation.x=side*stride*(.64+.1*drive);
   arm.rotation.x=T.MathUtils.lerp(-side*stride*(.56+.17*drive),-1.48,lift);
   arm.rotation.z=side*(.16+.38*lift);
   elbow.rotation.x=-.18+.48*lift;
   forearm.material.color.setHex(runners[owner].gear?.sleeves?0x25354b:0xffd2a8);
   fist.scale.setScalar(.86+.42*lift);
  });
  street.rotation.x=0;street.position.set(0,0,-(p.frame*.1%12));
  width=1280;height=720;
  if(canvas.width!==Math.floor(width*renderer.getPixelRatio())||camera.aspect!==16/9)renderer.setSize(width,height,false);
  camera.aspect=16/9;camera.updateProjectionMatrix();
  const wide=T.MathUtils.smoothstep(progress,.79,1);
  const turn=T.MathUtils.smoothstep(progress,event.dog?.64:.57,.85);
  const rear=progress<.37;
  const angle=rear?-.32*sign:Math.PI+(event.dog?.19+1.31*turn+.04*wide:-.08-1.43*turn);
  const radius=rear?6.5+Math.abs(gap)*.54:Math.max(5.55+5.95*wide,4.1+Math.abs(gap)*.75);
  camera.position.set(Math.sin(angle)*radius,rear?3.4:1.88+.65*turn+3.4*wide,-Math.cos(angle)*radius);
  camera.lookAt(0,rear?1.22:1.55,0);
  mid.set(0,0,0);
  duelActors[0].group.visible=false;g.visible=true;
  try{renderRaceScene(duelScene,now,mid,g.position,0,1,2)}
  finally{g.visible=false;duelActors[0].group.visible=true}
  c.drawImage(canvas,0,0,1280,720);
 }
 return {draw,drawExchange,drawDuel,drawPeak,drawGrid,finishPortrait,finishPhoto};
}
let bridgeView=null,bridgeUnavailable=false,shownPass=null;
function selectedPass(time,bridge){
 let passes=runners[selected]?.passages;
 if(bridge)passes=passes?.filter(p=>p.bridge===bridge);
 if(!passes?.length)return null;
 return passes.find(pass=>time<=pass.at(-1)[0])||passes.at(-1);
}
function get3DView(){
 if(!bridgeUnavailable&&!bridgeView){
  try{bridgeView=createBridgeView()}catch(error){bridgeUnavailable=true;console.warn('橋段 3D 無法啟動',error)}
 }
 return bridgeView;
}
function showBridge(time,pass){
 const m=bridgeDistance(pass,time),box=$('mapbox');
 const visible=m!==null&&!!get3DView();
 box.classList.toggle('in-bridge',visible);
 if(visible){
  $('bridgePin').textContent=runners[selected].name;
  bridgeView.draw(m,palette[selected%palette.length],pass,time);
 }
 return visible;
}
function updateBridge(){
 shownPass=reel?reelView(now).pass:selectedPass(now);
 $('bridgeNav').hidden=selected<0;
 for(const [i,bridge] of bridges.entries()){
  const suffix=i===0?'':'Mac',pass=selectedPass(now,bridge);
  const button=$('bridgeJump'+suffix),note=$('bridgeNote'+suffix),band=$('passband'+suffix);
  button.hidden=!pass;band.hidden=!pass;
  note.textContent=bridge.name+' · '+(pass?clock(pass[0][0])+'–'+clock(pass.at(-1)[0]):'此人沒有通過橋段的定位紀錄');
  if(pass){
   const from=(pass[0][0]-start)/(end-start),to=(pass.at(-1)[0]-start)/(end-start);
   band.style.left='calc('+from*100+'% + '+(8-16*from)+'px)';
   band.style.width='calc('+(to-from)*100+'% - '+(16*(to-from))+'px)';
  }
 }
 const current=runners[selected],startPass=current?.startPass;
 const startNote=$('startNote'),startJump=$('startJump'),startMark=$('startMark');
 startMark.hidden=!startPass;startJump.hidden=!current;
 if(current){
  const first=startPoint(current.points[0]);
  if(startPass){
   const prefix=startPass.kind==='lineFix'?'線上定位後向西起跑':'估計過線';
   startNote.textContent='市府起跑 · '+prefix+' '+clock(startPass.crossed);
   startJump.textContent='跳到起跑前';startMark.style.left=((startPass.crossed-start)/(end-start)*100)+'%';
  }else{
   const west=first[1]<-.1&&first[1]>-1200&&Math.abs(first[2])<28;
   startNote.textContent='市府起跑 · '+(west?'首筆已在門線西側，過線時刻未知':'未偵測到通過起跑線')+' ｜ 首筆 '+clock(first[0]);
   startJump.textContent='查看首筆定位';
  }
 }
 const finish=runners[selected]?.finish;
 const note=$('finishNote'),jump=$('finishJump'),marker=$('finishMark');
 jump.hidden=!finish;marker.hidden=!finish;
 note.textContent=finish?'南京東路四段 · 估計過線 '+clock(finish.crossed)+' ｜ 末筆定位 '+clock(runners[selected].points.at(-1)[0]):'南京東路四段 · 未偵測到通過終點線';
 if(finish){
  const at=(finish.crossed-start)/(end-start);
  marker.style.left='calc('+at*100+'% + '+(8-16*at)+'px)';
 }
 const visible=showBridge(now,shownPass);
 $('mapCaption').textContent=visible&&shownPass.bridge===startSite?'市府起跑門依固定模擬門線定位':visible&&shownPass.bridge===finishSite?'終點依固定模擬門線與 TCX 定位估算':visible?'藍線為橋面模型 · 角色依 TCX 定位投影':course===raceCourse?'橘線為校準參考路線 · 圓點為手錶定位':'橘線為模擬賽線 · 圓點為手錶定位';
 if(visible)$('maptitle').textContent=shownPass.bridge.name+' 3D · '+runners[selected].name;
 else if(bridgeUnavailable&&bridgeDistance(shownPass,now)!==null)$('mapCaption').textContent='WebGL 無法使用，顯示平面定位';
 return visible;
}
for(const [i,bridge] of bridges.entries()){
 $('bridgeJump'+(i?'Mac':'')).onclick=()=>{
  const pass=selectedPass(now,bridge);
  if(pass)setClock(pass[0][0]);
 };
}

$('startJump').onclick=()=>{
 const r=runners[selected];if(!r)return;
 setClock(r.startPass?Math.max(r.startPass[0][0],r.startPass.crossed-8000):r.points[0][0]);
};
$('finishJump').onclick=()=>{
 const pass=runners[selected]?.finish;
 if(pass)setClock(Math.max(pass[0][0],pass.crossed-8000));
};
function selectRunner(i){resultsVisible(false);leaveReel();selected=i;render()}
$('all').onclick=()=>selectRunner(-1);
function element(tag,cls,txt){const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el}
function duration(ms){
 const seconds=Math.floor(ms/1000);
 return pad(Math.floor(seconds/3600))+':'+pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60);
}

function summarizeRunner(runner){
 const samples=runner.samples??runner.points;
 const startTime=runner.startPass?.crossed,finishTime=runner.finish?.crossed;
 const complete=finishTime>startTime;
 const from=complete?startTime:samples[0][0],to=complete?finishTime:samples.at(-1)[0];
 let firstDistance=null,lastDistance=null,reset=false,heartTotal=0,heartMs=0;
 function captureDistance(t,d){
  if(d==null||d<0)return;
  if(t===from)firstDistance=d;
  if(t===to)lastDistance=d;
 }
 for(let i=0;i<samples.length;i++){
  const b=samples[i];
  captureDistance(b[0],b[3]);
  if(!i)continue;
  const a=samples[i-1],span=b[0]-a[0];
  const left=Math.max(from,a[0]),right=Math.min(to,b[0]);
  if(right<=left)continue;
  const mix=(v,w,t)=>v+(w-v)*(t-a[0])/span;
  if(a[3]!=null&&b[3]!=null&&a[3]>=0&&b[3]>=0){
   if(b[3]<a[3])reset=true;
   captureDistance(left,mix(a[3],b[3],left));
   captureDistance(right,mix(a[3],b[3],right));
  }
  if(span<=15000&&a[4]>0&&b[4]>0){
   heartTotal+=(mix(a[4],b[4],left)+mix(a[4],b[4],right))/2*(right-left);
   heartMs+=right-left;
  }
 }
 const metres=firstDistance==null||lastDistance==null||reset?null:lastDistance-firstDistance;
 const secondsPerKm=metres>0&&to>from?Math.round((to-from)/metres):null;
 return {
  elapsed:complete?to-from:null,
  status:complete?'已完賽':startTime!=null&&finishTime==null?'未記錄到終點':finishTime!=null&&startTime==null?'缺起點過線':'過線資料不足',
  distance:metres!=null&&metres>=0?kmLabel(metres):'—',
  finish:complete?duration(to-from):'—',
  recorded:duration(samples.at(-1)[0]-samples[0][0]),
  pace:secondsPerKm==null?'—':Math.floor(secondsPerKm/60)+':'+pad(secondsPerKm%60)+' /km',
  hr:heartMs?Math.round(heartTotal/heartMs)+' bpm':'—',
  start:startTime==null?'—':clock(startTime),end:finishTime==null?'—':clock(finishTime)
 };
}

function renderResults(list){
 const ordered=list.map((runner,i)=>({runner,i,summary:summarizeRunner(runner)}))
  .sort((a,b)=>(a.summary.elapsed??Infinity)-(b.summary.elapsed??Infinity)||a.i-b.i);
 let rank=0;
 const awards=$('awards');awards.replaceChildren();
 ordered.forEach(({runner,i:runnerIndex,summary},i)=>{
  if(i===0||summary.elapsed!==ordered[i-1].summary.elapsed)rank=i+1;
  summary.rank=summary.elapsed==null?'未列名次':'第 '+rank+' 名';
  const finished=summary.elapsed!=null;
  const card=element('article','award'),heading=element('div','award-head'),identity=element('div');
  card.style.setProperty('--color',palette[runnerIndex%palette.length]);
  if(finished)card.dataset.rank=rank;
  const medal=finished?(['🥇','🥈','🥉'][rank-1]??''):'';
  identity.append(element('small','',medal+' '+summary.rank),element('h3','',runner.name));
  const avatar=element('canvas','mascot');avatar.width=avatar.height=80;
  paintPortrait(avatar.getContext('2d'),finished?'celebrate':'neutral',palette[runnerIndex%palette.length],runner.gear,runner.avatarStyle);
  avatar.dataset.bib=runner.id;avatar.setAttribute('aria-hidden','true');
  heading.append(avatar,identity);
  card.append(heading,element('small','',finished?'完賽時間':'紀錄用時'),element('strong','award-time',finished?summary.finish:summary.recorded));
  const stats=element('dl','award-stats');
  for(const [key,label] of [['distance','里程'],['pace','平均配速'],['hr','平均心率']]){
   const pair=element('div');pair.append(element('dt','',label),element('dd','',summary[key]));stats.append(pair);
  }
  card.append(stats);if(!finished)card.append(element('small','',summary.status));awards.append(card);
 });
 const table=$('resultsTable');table.replaceChildren();
 const head=table.createTHead().insertRow();
 for(const [i,title] of ['項目',...ordered.map(r=>r.runner.name)].entries()){
  const th=element('th','',title);th.scope='col';
  if(i)th.style.setProperty('--color',palette[ordered[i-1].i%palette.length]);
  head.append(th);
 }
 const summaries=ordered.map(r=>r.summary),body=table.createTBody();
 for(const [key,label] of [['rank','完賽排名'],['status','過線狀態'],['distance','里程'],['finish','完賽時間'],['recorded','紀錄用時'],['pace','平均配速'],['hr','平均心率'],['start','起點過線'],['end','終點過線']]){
  const row=body.insertRow(),th=element('th','',label);th.scope='row';row.append(th);
  if(key==='finish')row.className='result-time';
  for(const summary of summaries)row.insertCell().textContent=summary[key];
 }
}
const momentKinds={
 speed:['最快配速','↗'],heart:['最高心率','♥'],grade:['最陡坡度','△'],pass:['超越','⇄'],turn:['杭州南路折返','↶'],poi:['沿線地標','⌖']
};
const eastMetres=100850,northMetres=111200;
function trackStep(a,b){
 const dx=(b[2]-a[2])*eastMetres,dy=(b[1]-a[1])*northMetres;
 return {dx,dy,length:Math.hypot(dx,dy),seconds:(b[0]-a[0])/1000};
}
function raceWindow(r){
 return [r.startPass?.crossed??r.points[0][0],r.finish?.crossed??(r.samples??r.points).at(-1)[0]];
}
function individualMoments(r,index){
 const best={},[from,to]=raceWindow(r);
 function peak(kind,score,time,label){
  if(score>0&&(!best[kind]||score>best[kind].score))best[kind]={kind,score,time,label,index};
 }
 for(const p of r.samples??r.points){
  if(p[0]>=from&&p[0]<=to&&p[4]>0)peak('heart',p[4],p[0],p[4]+' bpm');
 }
 // Measure grade over 30 horizontal metres to avoid treating a single altitude step as a hill.
 const points=r.points,chain=new Float64Array(points.length);
 r.pathMetres=chain;r.samplePaces=new Array(points.length);r.speeds=new Float32Array(points.length);
 let base=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],step=trackStep(a,b);
  const valid=a[0]>=from&&b[0]<=to&&step.seconds>0&&step.seconds<=15&&step.length<=12*step.seconds+3;
  if(!valid){chain[i]=chain[i-1];base=i;continue}
  const metres=a[3]!=null&&b[3]!=null?b[3]-a[3]:step.length;
  const speed=Math.round(metres/step.seconds*36)/10;
  if(speed>0&&metres<=12*step.seconds+3){
   r.speeds[i]=speed;
   const secondsPerKm=Math.round(1000*step.seconds/metres);
   r.samplePaces[i]=pad(Math.floor(secondsPerKm/60))+':'+pad(secondsPerKm%60)+'/公里';
   peak('speed',speed,b[0],r.samplePaces[i]);
  }
  chain[i]=chain[i-1]+step.length;
  if(a[5]==null||b[5]==null){base=i;continue}
  const target=chain[i]-30;
  while(base+1<i&&chain[base+1]<=target)base++;
  if(chain[base]>target||chain[base+1]<=chain[base])continue;
  const f=(target-chain[base])/(chain[base+1]-chain[base]);
  const height=points[base][5]+f*(points[base+1][5]-points[base][5]);
  const grade=(b[5]-height)/30*100,score=Math.abs(grade);
  if(score>=.05&&(!best.grade||score>best.grade.score+1e-7)){
   const from=points[base][0]+f*(points[base+1][0]-points[base][0]);
   best.grade={kind:'grade',score,grade,index,from,time:b[0],startMetres:target,
    label:(grade>0?'上坡 +':'下坡 ')+grade.toFixed(1)+'%'};
  }
 }
 r.heartRange=metricRange((r.samples??points).map(p=>p[4]));
 r.speedRange=metricRange(r.speeds);
 return Object.values(best);
}

// Compare simultaneous GPS positions in the common direction of travel.
// Separate watch odometers may have different zero points.
function metricRange(values){
 const v=Array.from(values).filter(n=>n>0&&Number.isFinite(n)).sort((a,b)=>a-b);
 return v.length?[v[Math.floor((v.length-1)*.25)],v[Math.floor((v.length-1)*.85)]]:null;
}
function runnerMood(r,time){
 const fix=at(r.points,time),sample=at(r.samples??r.points,time).p;
 if(!sample||time-sample[0]>15000||time>(r.samples??r.points).at(-1)[0])return 'neutral';
 const hr=sample[4],speed=fix.state==='active'?r.speeds[fix.index]:0;
 const [hl,hh]=r.heartRange??[],[sl,sh]=r.speedRange??[];
 if(hr>0&&hh-hl>=4&&hr>=hh)return 'effort';
 if(speed>0&&sh-sl>=.3&&speed>=sh)return 'fast';
 if(hr>0&&hh-hl>=4&&hr<=hl||speed>0&&sh-sl>=.3&&speed<=sl)return 'easy';
 return hr>0||speed>0?'steady':'neutral';
}
function paintPortrait(c,mood,color,gear,avatarStyle){
 c.clearRect(0,0,80,80);
 function oval(x,y,w,h,fill){c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=fill;c.fill()}
 const isFemale=avatarStyle==='female',cap=gear?.cap??true;
 const hairCol=isFemale?'#5c3d2e':'#3b2c26',accent=isFemale?'#f46b92':'#ffb84d';
 oval(40,40,39,39,'#e8eeee');
 if(isFemale){
  oval(40,15,11,9,hairCol);oval(40,20,7,3.5,accent);
 }
 oval(40,72,isFemale?21:24,13,color);
 oval(40,63,isFemale?9:10,4,'#ffffff');
 for(const s of [-1,1])oval(40+s*24,44,4.5,5.5,isFemale?'#ffd5b0':'#ffcca0');
 oval(40,43,24,24,isFemale?'#ffd5b0':'#ffcca0');
 if(isFemale){
  oval(27,29,13,7,hairCol);oval(53,30,11,6.5,hairCol);
  for(const s of [-1,1])oval(40+s*21,41,4,10,hairCol);
 }else{
  oval(28,29,9,4.5,hairCol);oval(52,29,9,4.5,hairCol);
 }
 if(cap){
  oval(40,21,25,12,color);oval(40,21,13,9,'#ffffff');oval(40,21,4.5,2.5,accent);
  oval(40,27,24,3.5,color);
 }else{
  oval(40,22,23,11,hairCol);
  if(!isFemale){oval(32,26,9,5.5,hairCol);oval(48,26,9,5.5,hairCol)}
 }
 if(gear?.headband){c.fillStyle='#ffca51';c.fillRect(16,29,48,5.5)}
 for(const side of [-1,1]){
  const x=40+side*9.5;
  if(isFemale||mood==='celebrate')oval(40+side*13,49,4.5,2.8,'rgba(247,142,155,0.68)');
  oval(x,43,isFemale?3.1:2.8,isFemale?3.8:3.5,'#2a2c33');
  oval(x-1,41.8,isFemale?1.1:1.0,isFemale?1.3:1.1,'#ffffff');
  c.strokeStyle=isFemale?'#6b4b3c':'#4a352c';c.lineWidth=isFemale?1.9:2.8;
  c.beginPath();c.moveTo(x-side*3.8,mood==='fast'||mood==='effort'?38.5:36.5);c.lineTo(x+side*3.8,35.8);c.stroke();
 }
 if(gear?.glasses){c.fillStyle='#243342';c.fillRect(21,40,38,3);for(const x of [30,50])oval(x,43,10,6,'#123b50')}
 if(mood==='effort'){oval(40,54,4.6,6,'#913e3c');oval(63,43,2.7,5,'#49afcb')}
 else{
  c.strokeStyle=isFemale?'#c75c62':'#9b4b46';c.lineWidth=2.3;
  c.beginPath();c.moveTo(34,53.5);c.quadraticCurveTo(40,mood==='easy'||mood==='celebrate'?62:mood==='neutral'?54:58,46,53);c.stroke();
 }
}

function passingMoments(list,i,j){
 if(course&&globalThis.MapMatcher?.passingMoments)return globalThis.MapMatcher.passingMoments(list,i,j,course);
 const p=list[i].points,q=list[j].points,wi=raceWindow(list[i]),wj=raceWindow(list[j]);
 const events=[];let a=1,b=1,side=0,crossing=null,lastEnd=null,sideAt=null;
 while(a<p.length&&b<q.length){
  const p0=p[a-1],p1=p[a],q0=q[b-1],q1=q[b];
  if(p1[0]<=q1[0])a++;
  if(q1[0]<=p1[0])b++;
  const left=Math.max(p0[0],q0[0],wi[0],wj[0]),right=Math.min(p1[0],q1[0],wi[1],wj[1]);
  if(left>=right)continue;
  const u=trackStep(p0,p1),v=trackStep(q0,q1);
  if(left!==lastEnd){side=0;crossing=null}
  lastEnd=null;
  if(u.seconds>15||v.seconds>15||u.length<.1||v.length<.1||u.length>12*u.seconds+3||v.length>12*v.seconds+3)continue;
  if((u.dx*v.dx+u.dy*v.dy)/(u.length*v.length)<.85)continue;
  const tx=u.dx/u.length+v.dx/v.length,ty=u.dy/u.length+v.dy/v.length,n=Math.hypot(tx,ty);
  function separation(t){
   const f=(t-p0[0])/(p1[0]-p0[0]),g=(t-q0[0])/(q1[0]-q0[0]);
   const x=(p0[2]-q0[2])*eastMetres+f*u.dx-g*v.dx,y=(p0[1]-q0[1])*northMetres+f*u.dy-g*v.dy;
   return Math.hypot(x,y)<=55&&Math.abs(x*ty-y*tx)/n<=12?(x*tx+y*ty)/n:null;
  }
  const before=separation(left),after=separation(right);
  if(before==null||after==null)continue;
  lastEnd=right;
  if(!side&&Math.abs(before)>=5){side=Math.sign(before);sideAt=left}
  if(side&&side*before>=0&&side*after<=0&&before!==after){
   crossing=Math.round(left+(right-left)*before/(before-after));
  }
  if(Math.abs(after)<5)continue;
  const next=Math.sign(after);
  if(side&&next!==side&&crossing!=null){
   const index=next>0?i:j,other=next>0?j:i;
   events.push({kind:'pass',time:crossing,index,other,from:sideAt,to:right,heading:[tx/n,ty/n],label:'超越'+list[other].name});
  }
  side=next;sideAt=right;crossing=null;
 }
 return events;
}

let moments=[];
// Check both directions within one continuous approach. A GPS point near the junction alone is insufficient.
function hangzhouTurn(runner,index){
 if(course&&globalThis.MapMatcher?.hangzhouTurn)return globalThis.MapMatcher.hangzhouTurn(runner,index,course);
 const center=[0,25.03125,121.52012],points=runner.points,[from,to]=raceWindow(runner);
 let group=[];
 function inspect(){
  if(group.length<3)return null;
  const tip=group.reduce((best,p)=>p[1]<best[1]?p:best);
  const entry=trackStep(group[0],tip),exit=trackStep(tip,group.at(-1));
  if(trackStep(center,tip).length>80||entry.length<12||exit.length<12||
     entry.dy/entry.length>-.65||exit.dy/exit.length<.65||
     (entry.dx*exit.dx+entry.dy*exit.dy)/(entry.length*exit.length)>-.7)return null;
  return {kind:'turn',index,time:tip[0],origin:tip,heading:[entry.dx/entry.length,entry.dy/entry.length],
   from:Math.max(group[0][0],tip[0]-8000),to:Math.min(group.at(-1)[0],tip[0]+8000),label:'金華街口以南'};
 }
 for(const point of points){
  const near=point[0]>=from&&point[0]<=to&&trackStep(center,point).length<=110;
  const step=group.length?trackStep(group.at(-1),point):null;
  if(!near||(step&&(step.seconds<=0||step.seconds>15||step.length>12*step.seconds+3))){
   const event=inspect();if(event)return event;group=[];
  }
  if(near)group.push(point);
 }
 return inspect();
}
function buildMoments(list){
 moments=list.flatMap((runner,index)=>{
  const events=individualMoments(runner,index),turn=hangzhouTurn(runner,index);
  if(turn)events.push(turn);
  const simulated=isDemo||CourseLandmarks.followsFixture(runner.points);
  for(const site of CourseLandmarks.sites){
   const passage=CourseLandmarks.passage(runner.points,site,index,raceWindow(runner),simulated);
   if(passage)events.push(passage);
  }
  return events;
 });
 for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
  for(const e of passingMoments(list,i,j))moments.push(e);
 }
 moments.sort((a,b)=>a.time-b.time);
 const picker=$('momentPicker');picker.replaceChildren(new Option('跳至關鍵時刻…',''));
 list.forEach((runner,index)=>{
  const group=element('optgroup');group.label=runner.name;
  moments.forEach((e,k)=>{
   if(e.index===index)group.append(new Option(clock(e.time)+' · '+(e.kind==='pass'?e.label:momentKinds[e.kind][0]+' '+e.label),k));
  });
  if(group.children.length)picker.append(group);
 });
 picker.disabled=!moments.length;
}
$('momentPicker').onchange=e=>{
 if(e.target.value==='')return;
 const m=moments[Number(e.target.value)];selected=m.index;setClock(m.time);e.target.value='';
};
let shownMomentKey='',actorAnchor=null;
function drawMoments(is3d){
 const rate=Number($('rate').value);
 const active=moments.filter(e=>{
  if(currentPeak&&e!==currentPeak)return false;
  const windowMs=playing&&e.time>=anchorMs?Math.max(6500,rate*1800):6500;
  return e.time<=now&&now<e.time+windowMs&&(selected<0||selected===e.index);
 });
 const layer=$('momentLayer');
 const key=active.map(e=>[e.index,e.time,e.kind,e.label].join('/')).join('|');
 if(key!==shownMomentKey){
  shownMomentKey=key;layer.replaceChildren();
  for(const index of new Set(active.map(e=>e.index))){
   const runner=runners[index],group=active.filter(e=>e.index===index),card=element('div','moment-card');
   card.dataset.runner=index;card.style.setProperty('--color',palette[index%palette.length]);
   card.append(element('small','',runner.name+' · '+clock(group[0].time)));
   for(const e of group){
    const [title,icon]=momentKinds[e.kind];
    card.append(element('strong','',icon+' '+(e.kind==='pass'?e.label:title+' '+e.label)));
   }
   layer.append(card);
  }
 }
 placeMoments(is3d);
}
function placeMoments(is3d){
 const layer=$('momentLayer'),occupied=[];
 for(const card of layer.children){
  const i=Number(card.dataset.runner),pin=pins[i];
  const pos=is3d?actorAnchor:!pin?.hidden?[pin.offsetLeft,pin.offsetTop]:currentPeak?[layer.clientWidth/2,layer.clientHeight/2]:null;
  card.hidden=!pos;if(!pos)continue;
  const w=card.offsetWidth,h=card.offsetHeight;
  const x=Math.max(4,Math.min(layer.clientWidth-w-4,pos[0]-w/2));
  let y=Math.max(4,Math.min(layer.clientHeight-h-4,pos[1]-h-20));
  for(const r of occupied)if(x<r.x+r.w&&x+w>r.x&&y<r.y+r.h+4&&y+h>r.y)y=Math.min(layer.clientHeight-h-4,r.y+r.h+5);
  occupied.push({x,y,w,h});card.style.left=x+'px';card.style.top=y+'px';
 }
}

function setup(list,demoMode){
 course=demoMode||list.every(r=>CourseLandmarks.followsFixture(r.points))?demoCourse:raceCourse;
 route=course.route.map(pair=>tile(...pair));
 $('referenceCredit').hidden=course===demoCourse;
 endFieldPreview();
 ++importVersion;stop();leaveReel();resetFilmDownload();runners=list;
 $('giftRunner').replaceChildren(...list.map((r,i)=>new Option(r.name+(r.bib?' · '+r.bib:''),i)));
 isDemo=demoMode;selected=-1;resultsAt=null;resultsVisible(false);shownMomentKey='';$('momentLayer').replaceChildren();
 for(const runner of runners){
  runner.startPass=findStart(runner.points);
  runner.finish=findFinish(runner.points);
  runner.passages=bridges.flatMap(bridge=>findPassages(runner.points,bridge));
  if(runner.startPass)runner.passages.push(runner.startPass);
  if(runner.finish)runner.passages.push(runner.finish);
  runner.passages.sort((a,b)=>a[0][0]-b[0][0]);
 }
 renderResults(list);buildMoments(list);
 list.forEach((runner,i)=>{runner.clips=compileHighlights(runner,moments.filter(e=>e.index===i),i)});
 const first=Math.min(...list.map(r=>Math.min(r.points[0][0],r.startPass?.[0][0]??Infinity)));
 start=Math.floor((localISO(first).startsWith(baseDate)?Math.min(gun,first):first)/1000)*1000;
 end=Math.max(...list.map(r=>Math.max((r.samples??r.points).at(-1)[0],r.finish?.at(-1)[0]??-Infinity)));
 fieldClips=fieldProgram(list.flatMap(r=>r.clips.flatMap(c=>c.parts)));
 buildFieldCutList();
 $('chapterFilter').value='all';
 now=demoMode?gun+1080000:start;
 $('slider').max=Math.ceil((end-start)/1000);$('events').hidden=!isDemo;$('reset').hidden=isDemo;
 $('dataset').textContent=demoMode?'半程馬拉松 · 21.10 km · 四人模擬紀錄':'匯入活動 · '+runners.length+' 位跑者';
 const collect=route.slice();for(const r of list)for(const p of r.points)collect.push(xy(p));
 fullBounds=[Infinity,Infinity,-Infinity,-Infinity];for(const [x,y] of collect){fullBounds[0]=Math.min(fullBounds[0],x);fullBounds[1]=Math.min(fullBounds[1],y);fullBounds[2]=Math.max(fullBounds[2],x);fullBounds[3]=Math.max(fullBounds[3],y)}
 $('roster').replaceChildren();$('pins').replaceChildren();cards=[];pins=[];
 for(const [i,r] of list.entries()){
  const c=palette[i%palette.length],button=element('button','runner');button.style.setProperty('--color',c);button.onclick=()=>selectRunner(i);
  const badge=element('canvas');badge.width=badge.height=80;badge.setAttribute('aria-hidden','true');const identity=element('span','rname'), metrics=element('span','metrics');
  const status=element('small'),km=element('b'),hr=element('small');identity.append(element('b','',r.name),status);metrics.append(km,hr);button.append(badge,identity,metrics);$('roster').append(button);cards.push({button,status,km,hr,badge});
  const pin=element('button','pin'+(demoMode?'':' named'),demoMode?r.id:r.name);pin.style.background=c;pin.style.setProperty('--color',c);pin.setAttribute('aria-label','地圖跟隨 '+r.name);pin.onclick=button.onclick;$('pins').append(pin);pins.push(pin);
 }
 $('start').textContent=clock(start);$('end').textContent=clock(end);render()
}
let currentDuel=null,currentPeak=null;
function drawPeakFrame(states){
 const event=currentPeak,r=runners[event.index],state=states[event.index],fix=pairFix(state);
 const samples=r.samples??r.points,reading=at(samples,now).p;
 const bpm=reading&&now-reading[0]<=15000&&reading[4]>0?reading[4]+' bpm':'—';
 const pace=state.p&&now-state.p[0]<=15000?r.samplePaces[state.index]:null;
 const slope=event.kind==='grade';
 const direction=slope?(event.grade>0?'上坡':'下坡'):'';
 $('peakValue').textContent=event.site?event.site.feature:event.kind==='turn'?(now<event.time?'接近折返點':'回程'):slope?direction:event.kind==='heart'?bpm:pace??'—';
 const in3d=!!(fix&&get3DView());
 $('mapbox').classList.toggle('in-peak',in3d);
 if(in3d){
  let travel=r.pathMetres[state.index];
  if(state.next)travel+=(r.pathMetres[state.index+1]-travel)*(now-state.p[0])/(state.next[0]-state.p[0]);
  bridgeView.drawPeak(event,travel,fix);
  if(slope)$('peakMetric').textContent=r.name+' · '+(travel<event.startMetres+30*.58?'身後跟拍':'坡面側拍');
 }else drawMap(states);
 drawMoments(in3d);
 return in3d;
}
function pairFix(state,time=now){
 const {p,next}=state;
 if(!p)return null;
 if(time===p[0])return p;
 if(!next||next[0]-p[0]>15000)return null;
 const f=(time-p[0])/(next[0]-p[0]);
 return [time,p[1]+(next[1]-p[1])*f,p[2]+(next[2]-p[2])*f];
}
function pairPosition(states,event,time=now){
 const {index,other,heading}=event,front=pairFix(states[index],time),peer=pairFix(states[other],time);
 if(!front||!peer)return null;
 const next=states[index].next,step=next&&trackStep(front,next);
 const [dx,dy]=step?.length>.01?[step.dx/step.length,step.dy/step.length]:heading;
 const offset=trackStep(peer,front),gap=offset.dx*dx+offset.dy*dy;
 return {index,other,front,peer,gap,across:offset.dx*dy-offset.dy*dx,dx,dy};
}
function duelFix(states){
 const fix=pairPosition(states,currentDuel);
 if(!fix)return null;
 const {index,other,gap,dx,dy}=fix;
 const runnerName=runners[index].name,peerName=runners[other].name;
 $('duelOrder').textContent=Math.abs(gap)<.5?runnerName+' 與 '+peerName+' 並肩':runnerName+(gap<0?' 落後 ':' 領先 ')+peerName+' 約 '+kmLabel(Math.abs(gap),true);
 $('duelArrow').style.transform='rotate('+Math.atan2(-dy,dx)+'rad)';
 return fix;
}
function drawDuelFrame(states){
 const fix=duelFix(states);
 const in3d=!!(fix&&get3DView());
 $('mapbox').classList.toggle('in-duel',in3d);
 if(in3d)bridgeView.drawDuel(currentDuel,fix,now);
 else drawMap(states,fix);
 drawMoments(in3d);
 return in3d;
}
function drawMap(states,fix){
 const w=map.clientWidth,h=map.clientHeight;if(!w||!h)return;
 const ratio=Math.min(2,devicePixelRatio);if(map.width!==Math.round(w*ratio)||map.height!==Math.round(h*ratio)){map.width=Math.round(w*ratio);map.height=Math.round(h*ratio)}
 ctx.setTransform(ratio,0,0,ratio,0,0);ctx.fillStyle='#e8ede7';ctx.fillRect(0,0,w,h);
 const [l,t,r,b]=fullBounds;let scale=Math.min((w-74)/(r-l),(h-72)/(b-t)),cx=(l+r)/2,cy=(t+b)/2;
 if(selected>=0&&states[selected].p){[cx,cy]=xy(states[selected].p);scale=Math.max(scale,Math.min(w,h)*2.0)}
 if(fix){
   const {index,other,front,peer}=fix;
   const [x,y]=xy(front),[u,v]=xy(peer);
   cx=(x+u)/2;cy=(y+v)/2;
   scale=Math.min(10000,(w-90)/Math.max(.001,Math.abs(x-u)),(h-130)/Math.max(.001,Math.abs(y-v)));
   states=states.map((s,i)=>({...s,p:i===index?front:i===other?peer:null}));
 }
 const project=([x,y])=>[w/2+(x-cx)*scale,h/2+(y-cy)*scale];
 if(image.complete&&image.naturalWidth){const [ix,iy]=project(bounds);ctx.drawImage(image,ix,iy,(bounds[2]-bounds[0])*scale,(bounds[3]-bounds[1])*scale)}
 ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();route.forEach((v,i)=>{const [x,y]=project(v);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
 ctx.strokeStyle='#fff9ed';ctx.lineWidth=7;ctx.stroke();ctx.strokeStyle='#c24e26';ctx.lineWidth=3;ctx.stroke();
 const occupied=[];const pinTargets=[];
 const pacer=film?.personal?.pacer;
 if(pacer?.state){
  const {point,waiting,done}=pacer.state;
  const [x,y]=project(tile(point.lat,point.lon));
  if(x>=0&&y>=0&&x<=w&&y<=h){
   const px=Math.min(w-26,x+34),py=y<h-65?y+36:y-36;
   ctx.strokeStyle='#14675d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(px,py);ctx.stroke();
   ctx.beginPath();ctx.arc(px,py,22,0,Math.PI*2);ctx.fillStyle='#fff3d6';ctx.fill();ctx.stroke();
   ctx.drawImage(pacer.sprite(pacer.frame,!waiting&&!done),px-24,py-24,48,48);
   occupied.push([px,py,24]);
  }
 }
 states.forEach((s,i)=>{const pin=pins[i];pin.hidden=true;if(!s.p)return;
  const [x,y]=project(xy(s.p));if(x<3||y<3||x>w-3||y>h-3)return;
  pin.hidden=false;const half=pin.offsetWidth/2;const shifts=currentDuel?[[0,i===currentDuel.index?-24:24]]:[[0,-22],[26,-12],[-26,-12],[0,25],[28,20],[-28,20],[48,0],[-48,0]];
  let pos;for(const [dx,dy] of shifts){const a=Math.max(half+2,Math.min(w-half-2,x+dx)),b=Math.max(15,Math.min(h-15,y+dy));if(!pos)pos=[a,b];if(occupied.every(([u,v,width])=>Math.abs(u-a)>half+(width??13)+3||Math.abs(v-b)>24)){pos=[a,b];break}}
  occupied.push([...pos,half]);pinTargets.push({i,x,y,pos,s});pin.style.left=pos[0]+'px';pin.style.top=pos[1]+'px';pin.hidden=false;pin.classList.toggle('selected',selected===i);pin.classList.toggle('stale',s.state!=='active');pin.title=runners[i].name+' · '+s.label+' · '+distance(s.p);
 });
 ctx.font='bold 12px system-ui';ctx.textBaseline='middle';
 for(const [name,lat,lon] of landmarks){
  const [x,y]=project(tile(lat,lon));if(x<3||x>w-5||y<6||y>h-5)continue;
  const width=ctx.measureText(name).width;const dx=x+width+14<w?7:-width-7;
  const offsets=[0,16,-16,30,-30];const off=offsets.find(o=>occupied.every(([a,b])=>Math.abs(a-(x+dx+width/2))>width/2+15||Math.abs(b-y-o)>16));if(off==null)continue;
  ctx.lineWidth=3.5;ctx.strokeStyle='#f4f5ed';ctx.strokeText(name,x+dx,y+off);ctx.fillStyle='#466166';ctx.fillText(name,x+dx,y+off)
 }
 for(const {i,x,y,pos,s} of pinTargets){const color=palette[i%palette.length];ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.setLineDash(s.state==='active'?[]:[3,2]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(...pos);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.arc(x,y,3.7,0,7);ctx.fillStyle=color;ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='white';ctx.stroke()}
}
function render(){
 if(!film){
  if(selected>=0&&!previewJob&&!reel?.field&&+$('giftRunner').value!==selected)$('giftRunner').value=String(selected);
  syncGifts();
  const r=runners[+$('giftRunner').value];
  $('bibHint').textContent=r?(r.bib?'號碼布 '+r.bib:'未填號碼布，胸前將留白'):'請先選擇跑者';
 }
 const view=reelView(now);currentDuel=view.duel;currentPeak=view.peak;
 if(reel?.field&&view.owner!=null)selected=view.owner;
 const current=runners[selected],clips=reel?.clips??current?.clips;
 const program=reel?.source??clips??fieldClips;
 if(program!==listedClips)renderChapters(program);else markChapter();
 $('duelInfo').hidden=!currentDuel;
 const highlightButton=$('highlights'),info=$('highlightInfo');
 highlightButton.disabled=!current?.clips.length;
 highlightButton.title=current?.clips.length?'播放 '+current.name+' 的 '+current.clips.length+' 段精華':'先選取有精華紀錄的跑者';
 highlightButton.textContent=reel&&!reel.field?'■ 結束精華':'▶ 跑者精華回顧';
 $('fieldHighlights').disabled=!fieldClips.length;
 $('fieldHighlights').textContent=reel?.field?'■ 結束全場精華':'▶ 全場精華回顧';
 const rate=reel?playbackRate(clips[reel.index]):0;
 const speedNote=playing&&rate<Number($('rate').value)?' · 片段 '+Number(rate.toFixed(1))+' 倍速':'';
 const status=reel?(reel.field?'全場精華 · ':'')+(playing?'播放中':'已暫停')+speedNote+' · '+(current?.name??'全體視角')+' · '+((clips[reel.index].chapter??reel.index)+1)+' / '+program.length+' · '+view.title:
  recap||(current&&!clips.length?'這份 TCX 沒有可播放的精華路段。':'');
 info.hidden=!status;if(info.textContent!==status)info.textContent=status;
 const states=runners.map(r=>at(r.points,now));
 $('clock').textContent=clock(now);$('date').textContent=localISO(now).slice(0,10).replaceAll('-',' / ');$('slider').value=now===end?$('slider').max:Math.floor((now-start)/1000);
 $('slider').setAttribute('aria-valuetext',clock(now)+' 臺北時間');
 $('maptitle').textContent=selected<0?'賽道全景':'跟隨 '+runners[selected].name;
 for(const [i,s] of states.entries()){
  const c=cards[i],mood=runnerMood(runners[i],now);
  if(c.mood!==mood){paintPortrait(c.badge.getContext('2d'),mood,palette[i],runners[i].gear,runners[i].avatarStyle);c.mood=mood}
  c.status.textContent=s.label+(s.state==='gap'?' · '+s.age+' 秒':'');c.status.className=s.state==='gap'?'warn':'';
  c.km.textContent=distance(s.p);c.hr.textContent=s.p?(s.state==='active'?'心率 ':'末筆心率 ')+heart(s.p):'心率 —';c.button.setAttribute('aria-pressed',String(selected===i))
 }
 const detail=$('detail');detail.replaceChildren();
 if(selected<0)detail.textContent='點選跑者可查看市府起跑、兩座橋與南京終點時刻；拖入該時段即開啟 3D 跟拍。定位超過 15 秒未更新時標示中斷。';
 else{const s=states[selected],r=runners[selected];detail.append(element('b','',r.name+' · '+s.label),element('br'));
  detail.append(document.createTextNode(s.p?'最後定位 '+clock(s.p[0])+' ｜ '+s.p[1].toFixed(7)+', '+s.p[2].toFixed(7):'首筆定位 '+clock(r.points[0][0])))}
 for(const btn of $('events').querySelectorAll('button'))btn.classList.toggle('active',clock(now)===btn.dataset.time);
 if(!currentDuel)$('mapbox').classList.remove('in-duel');
 if(!currentPeak)$('mapbox').classList.remove('in-peak');
 $('peakInfo').hidden=!currentPeak;
 const is3d=updateBridge();
 if(currentDuel){
  const pair3d=drawDuelFrame(states);
  $('maptitle').textContent=(pair3d?'雙人超越 3D':'雙人跟拍')+' · '+current.name+'、'+runners[currentDuel.other].name;
  $('mapCaption').textContent=pair3d?'示意賽道 · 前後差距依 TCX 定位估算，重疊角色橫向錯開。':'雙人位置按同一時刻的 TCX 定位內插，前後差距沿跑進方向估算。';
 }else if(currentPeak){
  const in3d=drawPeakFrame(states);
  if(currentPeak.kind!=='grade'||!in3d)$('peakMetric').textContent=current.name+' · '+({heart:'目前心率',speed:'目前配速',grade:'坡段方向',turn:'杭州南路',poi:currentPeak.site?.road}[currentPeak.kind]);
  $('maptitle').textContent=current.name+' · '+(currentPeak.site?.name??momentKinds[currentPeak.kind][0])+(in3d?' 3D 跟拍':'跟拍');
  $('mapCaption').textContent=currentPeak.site?currentPeak.site.road+' · '+currentPeak.site.feature+'。建物比例與街景為示意，時刻依跑者定位內插。':currentPeak.kind==='turn'?'杭州南路 · TCX 在金華街口以南轉往北行，交通錐及折返牌為示意。':currentPeak.kind==='grade'?'坡面依 TCX 的 30 公尺平均坡度示意，圖卡標在該段末端。':in3d?'示意賽道 · 跟拍進度與數值取自跑者 TCX。':'顯示手錶最近定位與有效取樣數值。';
  if(currentPeak.site?.filmSecond){
   const sec=currentPeak.site.filmSecond,link=document.createElement('a');
   link.href='https://www.youtube.com/watch?v=AZuWVHg2qQk&t='+sec+'s';link.target='_blank';link.rel='noopener';
   link.textContent='官方路線影片 '+pad(Math.floor(sec/60))+':'+pad(sec%60)+' ↗';
   const note=currentPeak.site.nearby?' 小圖標示摩天輪方位；官方前向影像未能辨識輪圈。 ':' ';
   $('mapCaption').append(note,link);
  }
 }else{if(!is3d)drawMap(states);drawMoments(is3d)}
 updateInset();
 const shot=reel?.clips[reel.index];
 if(isMapShot(shot))drawLiveMap(shot);
 else reel?.mapCanvas?.remove();
}
for(const btn of $('events').querySelectorAll('button'))btn.onclick=()=>setClock(Date.parse(baseDate+'T'+btn.dataset.time+'+08:00'));
$('reset').onclick=()=>{setup(demo,true);$('error').hidden=true};
$('load').onclick=()=>$('files').click();
function readRunner(xml,name,i){
 if(globalThis.TrackParser?.parseFile)return globalThis.TrackParser.parseFile(xml,name,i);
 const doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.querySelector('parsererror'))throw Error(name+' 無法讀取 XML');
 const ns='http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2';
 const activities=doc.getElementsByTagNameNS(ns,'Activity');if(activities.length!==1)throw Error(name+' 需含一筆 TCX v2 活動');
 const points=[],samples=[];for(const n of activities[0].getElementsByTagNameNS(ns,'Trackpoint')){
  const val=tag=>n.getElementsByTagNameNS(ns,tag)[0]?.textContent?.trim();
  const num=tag=>{const v=val(tag);return v&&Number.isFinite(Number(v))?Number(v):null};
  const time=val('Time');if(!time||!/(Z|[+-]\d\d:\d\d)$/i.test(time))throw Error(name+' 有採樣時間缺少時區');
  const ms=Date.parse(time),lat=num('LatitudeDegrees'),lon=num('LongitudeDegrees');
  if(!Number.isFinite(ms))continue;
  const rawHR=n.getElementsByTagNameNS(ns,'HeartRateBpm')[0]?.getElementsByTagNameNS(ns,'Value')[0]?.textContent?.trim();
  const sample=[ms,lat,lon,num('DistanceMeters'),rawHR&&Number.isFinite(+rawHR)?+rawHR:null,num('AltitudeMeters')];
  samples.push(sample);
  if(lat!=null&&lon!=null&&Math.abs(lat)<=85&&Math.abs(lon)<=180)points.push(sample);
 }
 if(!points.length)throw Error(name+' 缺少帶時間的 GPS 定位');
 points.sort((a,b)=>a[0]-b[0]);samples.sort((a,b)=>a[0]-b[0]);
 return {name:name.replace(/\.tcx$/i,''),id:i<26?String.fromCharCode(65+i):String(i+1),points,samples};
}
// Two short synthetic profiles for trying the camera when the four race fixtures have no elevation change.
function showGradeDemo(){
 const profiles=[{name:'上坡示範',rise:3},{name:'下坡示範',rise:-2.4}];
 const list=profiles.map(({name,rise},i)=>{
  const points=[];
  for(let metres=0;metres<=210;metres+=6){
   const time=gun+(45+i)*60000+metres/3*1000;
   const height=18+rise*Math.max(0,Math.min(1,(metres-60)/30));
   points.push([time,25.038,121.55-metres/eastMetres,metres,metres>=174?162:150,height]);
  }
  return {id:String.fromCharCode(65+i),name,points};
 });
 setup(list,false);$('dataset').textContent='坡度示範 · 兩位虛構跑者';
 setClock(list[0].points[0][0]);
 $('chapterFilter').value='grade';renderChapters(fieldClips);
}
let importVersion=0,pendingNames=null;
$('cancelNames').onclick=()=>{pendingNames=null;$('names').close()};
$('names').oncancel=()=>{pendingNames=null};
$('nameForm').onsubmit=e=>{
 e.preventDefault();if(!pendingNames)return;
 const rows=[...$('nameRows').children];
 const list=pendingNames;
 for(const [i,row] of rows.entries()){
  const name=row.querySelector('[name="runnerName"]'),bib=row.querySelector('[name="runnerBib"]');
  if(!name.value.trim()){name.setCustomValidity('請填寫姓名或暱稱');name.reportValidity();return}
  if(bib.value&&!/^[0-9]{5}$/.test(bib.value)){bib.setCustomValidity('號碼布請輸入五位數字');bib.reportValidity();return}
  list[i].name=name.value.trim();list[i].bib=bib.value;
  list[i].avatarStyle=row.querySelector('[name=avatarStyle]').value;
  list[i].gear=Object.fromEntries([...row.querySelectorAll('[name=gear]')].map(input=>[input.value,input.checked]));
 }
 pendingNames=null;
 $('names').close();setup(list,false);
};
$('files').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';if(!files.length)return;const version=++importVersion;
 try{
  if(files.length>4)throw Error('一次可匯入 1–4 份 TCX / GPX，請重新選取。');
  const list=await Promise.all(files.map(async(f,i)=>readRunner(await f.text(),f.name,i)));if(version!==importVersion)return;
  $('error').hidden=true;stop();leaveReel();render();pendingNames=list;
  const rows=$('nameRows');rows.replaceChildren();
  files.forEach((f,i)=>{
   const row=element('fieldset','runner-profile');
   row.append(element('legend','',String.fromCharCode(65+i)+' · '+f.name));
   const name=element('input');name.name='runnerName';name.required=true;name.maxLength=32;name.autocomplete='off';
   name.oninput=()=>name.setCustomValidity('');
   const bib=element('input');bib.name='runnerBib';bib.inputMode='numeric';bib.pattern='[0-9]{5}';bib.placeholder='例如 00123';bib.autocomplete='off';
   bib.oninput=()=>bib.setCustomValidity(bib.validity.patternMismatch?'號碼布請輸入五位數字':'');
   const nameLabel=element('label','','姓名或暱稱'),bibLabel=element('label','','號碼布（選填）');
   const styleLabel=element('label','','角色造型'),style=element('select');style.name='avatarStyle';
   for(const [value,title] of [['male','男性跑者'],['female','女性跑者']]){
    const option=element('option','',title);option.value=value;style.append(option);
   }
   nameLabel.append(name);bibLabel.append(bib);styleLabel.append(style);row.append(nameLabel,bibLabel,styleLabel);
   const choices=element('div','gear-options');
   for(const [key,title] of Object.entries({glasses:'墨鏡',sleeves:'袖套',headband:'運動頭帶',cap:'帽子'})){
    const label=element('label'),input=element('input');input.type='checkbox';input.name='gear';input.value=key;
    label.append(input,title);choices.append(label);
   }
   row.append(choices);rows.append(row);
  });
  $('names').showModal();
 }catch(err){if(version===importVersion){$('error').textContent=err.message;$('error').hidden=false}}
};
let film=null,filmURL='';
const filmTypes=['video/mp4;codecs=avc1.42E01E','video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','video/webm'];
let storyURL='',giftKey=null;
function giftSpec(){
 const owner=+$('giftRunner').value,r=runners[owner],minutes=+$('pacerGoal').value;
 const ready=Number.isFinite(r?.startPass?.crossed)&&r.finish?.crossed>r.startPass.crossed;
 return {owner,r,minutes,ready};
}
function clearStory(){
 if(storyURL)URL.revokeObjectURL(storyURL);
 storyURL='';$('storyVideo').hidden=true;$('storyVideo').removeAttribute('href');
}
function syncGifts(){
 const {owner,r,minutes,ready}=giftSpec();
 const key=owner+'-'+minutes;
 if(giftKey===key&&$('giftRunner').disabled===!!film)return;
 if(giftKey!==key){
  if(giftKey!==null){
   if(filmURL&&$('filmMode').value!=='runner')clearGiftDownloads();
   else resetFilmDownload();
  }
  giftKey=key;
 }
 $('giftRunner').disabled=!!film;
 for(const id of ['giftWide','giftTall','giftPreview','storyMake'])$(id).disabled=!!film||!ready;
 $('giftHint').textContent=ready?'可直接下載或製作短片，無需先匯出完整影片。':
  !r?'請選擇跑者。':'缺少完整起終點過線紀錄，無法製作完賽紀念照與短片。';
}
function giftBase(r,minutes){
 return ('Taipei Marathon-'+r.name+(r.bib?'-'+r.bib:'')+(minutes?'-配速員'+minutes+'分':'')+'-'+localISO(r.finish.crossed).slice(0,10)).replace(/[/\\:*?"<>|]/g,'_');
}
function stillCards(owner,minutes){
 const art=runnerMapArt(owner),view=get3DView();
 if(!view)throw Error('無法啟用 3D 畫面');
 const pacer=GoldenPacer.create(runners[owner],course,minutes);
 if(minutes&&!pacer)throw Error('無法建立配速員');
 try{
  if(pacer){
   GoldenPacer.attach(pacer,THREE);
   pacer.state=pacer.at(art.finishCross);
   art.pacer=pacer;art.photo=GoldenPacer.photoBeat(1);
   art.portrait=view.finishPhoto(owner,pacer,art.photo);
  }else art.portrait=view.finishPortrait(owner);
  if(!art.portrait)throw Error('無法取得完賽人物');
  const wide=document.createElement('canvas');wide.width=1280;wide.height=720;
  PersonalRouteFilm.draw(wide.getContext('2d'),art,'outro',1);
  return [wide,PersonalRouteFilm.story(art)];
 }finally{pacer?.dispose?.();render()}
}
function showGifts(download){
 const {owner,r,minutes,ready}=giftSpec();
 if(film||!ready)return;
 try{
  if(!$('wideSave').hasAttribute('href')||!$('tallSave').hasAttribute('href')){
   const cards=stillCards(owner,minutes);
   const base=giftBase(r,minutes);
   for(const [i,id] of ['wide','tall'].entries()){
    const a=$(id+'Save');
    a.href=cards[i].toDataURL('image/png');a.download=base+(i?'-直式':'-橫式')+'.png';
    $(id+'Image').src=a.href;
   }
  }
  if(download)$(download+'Save').click();
  else{
   $('giftTitle').textContent=r.name+' · 完賽紀念照'+(minutes?' · 配速員 '+minutes+' 分':'');
   $('giftDialog').showModal();
  }
 }catch(err){$('filmStatus').textContent='紀念照未完成。'+err.message}
}
$('giftClose').onclick=()=>$('giftDialog').close();
$('giftRunner').onchange=()=>{endFieldPreview();selectRunner(+$('giftRunner').value)};
$('pacerGoal').onchange=syncGifts;
$('giftWide').onclick=()=>showGifts('wide');
$('giftTall').onclick=()=>showGifts('tall');
$('giftPreview').onclick=()=>showGifts();
$('storyMake').onclick=()=>{
 const {owner,r,minutes,ready}=giftSpec();
 if(!film&&ready){endFieldPreview();exportStory(owner,minutes,giftBase(r,minutes))}
};
async function exportStory(owner,minutes,base){
 if(film)return;
 clearStory();
 const link=$('storyVideo');
 const job={offline:true,cancelled:false,stopping:false};
 film=job;stop();leaveReel();filmControls(true);$('filmPause').hidden=true;
 let clip;
 try{
  $('filmStatus').textContent='正在製作 IG 直式短片…';
  if(!await VideoExporter.isWebCodecsSupported(1080,1920,30,7000000))
   throw Error('此瀏覽器無法編碼直式 MP4，請改用支援 WebCodecs H.264 的瀏覽器。');
  clip=storyPreview(owner,minutes);
  const bytes=str=>Uint8Array.from(atob(str),s=>s.charCodeAt(0));
  const audio={track:bytes(data.storyAudio.track),offset:data.storyAudio.offset,samples:bytes(data.storyAudio.samples)};
  const result=await VideoExporter.exportOffline({
   canvas:clip.canvas,width:1080,height:1920,fps:30,bitrate:7000000,audio,
   shouldCancel:()=>job.cancelled,
   stepFrame:n=>{if(n>=420)return false;clip.frame(n);return true},
   onProgress:({frameIndex})=>{if(frameIndex%10===0)$('filmStatus').textContent='IG 直式短片 · '+Math.floor(frameIndex/4.2)+'%'}
  });
  if(job.cancelled)throw Error('取消');
  storyURL=URL.createObjectURL(result.blob);link.href=storyURL;
  link.download=base+'-IG限時動態.mp4';link.hidden=false;link.click();
  $('filmStatus').textContent='IG 短片已產生 · 14 秒 · 若瀏覽器阻擋多檔下載，請點選下方連結。';
 }catch(err){
  $('filmStatus').textContent=job.cancelled?'已取消直式短片。':'直式短片未完成。'+err.message;
 }finally{
  clip?.dispose();film=null;filmControls(false);render();
 }
}
function offerFinishCards(job,link){
 const personal=job.personal,art=personal?.art;
 if(!personal||personal.field||!Number.isFinite(art?.finishCross)||!Number.isFinite(art.summary.elapsed))return;
 const base=link.download.slice(0,link.download.lastIndexOf('.'));
 const minutes=personal.pacer?.minutes??0,owner=personal.owner;
 $('giftRunner').value=String(owner);syncGifts();
 function offer(id,canvas,suffix,automatic){
  const a=$(id);
  a.href=canvas.toDataURL('image/png');
  a.download=base+'-'+suffix+'.png';a.hidden=false;
  if(automatic)a.click();
 }
 try{
  // The detached canvas retains the exact last frame, including the printed photograph.
  offer('cardDownload',job.context.canvas,'完賽紀念照',true);
  $('filmStatus').textContent+=' · 若未自動下載紀念照，請點選橫式 PNG。';
  if(art.portrait)offer('storyDownload',PersonalRouteFilm.story(art),'IG限時動態',false);
 }catch(err){
  $('filmStatus').textContent+=' · 部分紀念照未能產生，影片仍可下載。';
 }
 if($('includeStory').checked)return exportStory(owner,minutes,base);
}
function clearGiftDownloads(){
 clearStory();giftKey=null;
 for(const id of ['wide','tall']){
  $(id+'Image').removeAttribute('src');
  $(id+'Save').removeAttribute('href');
 }
 for(const id of ['cardDownload','storyDownload','storyVideo']){
  const a=$(id);a.hidden=true;a.removeAttribute('href');a.removeAttribute('download');
 }
}
function resetFilmDownload(){
 clearGiftDownloads();
 if(filmURL)URL.revokeObjectURL(filmURL);filmURL='';
 $('filmDownload').hidden=true;$('filmDownload').removeAttribute('href');$('filmStatus').textContent='';
}
function filmControls(active){
 for(const el of document.querySelectorAll('.top,.grid,.timeline'))el.inert=active;
 for(const id of ['filmMode','filmSpeed','pacerGoal','includeStory'])$(id).disabled=active;
 syncGifts();if(!active)syncFilmSpeed();
 $('filmStart').hidden=active;$('filmPause').hidden=!active;$('filmCancel').hidden=!active;
 $('filmPause').textContent='暫停錄製';
}
const extent=route.concat(raceCourse.route.map(p=>tile(...p)));
const insetXs=extent.map(p=>p[0]),insetYs=extent.map(p=>p[1]);
const insetLeft=Math.min(...insetXs),insetTop=Math.min(...insetYs);
const insetScale=Math.min(188/(Math.max(...insetXs)-insetLeft),94/(Math.max(...insetYs)-insetTop));
function updateInset(){
 const el=$('routeInset'),box=$('mapbox');
 el.hidden=!(box.classList.contains('in-bridge')||currentDuel||currentPeak?.kind==='turn'||currentPeak?.kind==='poi');
 if(el.hidden)return;
 const c=el.getContext('2d');c.fillStyle='#12343bee';c.clearRect(0,0,216,144);c.fillRect(0,0,216,144);
 const x=v=>14+(v-insetLeft)*insetScale,y=v=>34+(v-insetTop)*insetScale;
 c.strokeStyle='#d5e6dc';c.lineWidth=2.5;c.beginPath();
 route.forEach(([u,v],i)=>i?c.lineTo(x(u),y(v)):c.moveTo(x(u),y(v)));c.stroke();
 c.fillStyle='white';c.font='bold 15px system-ui';c.fillText('半馬路線',12,22);
 const index=currentDuel?.index??selected,r=runners[index];if(!r)return;
 const fix=pairFix(at(r.points,now))??(shownPass?r.points.find(p=>p[0]>=shownPass.crossed):null);
 const nearby=currentPeak?.site?.nearby;
 if(nearby){
  const [u,v]=tile(...nearby.point),px=x(u),py=y(v);
  c.strokeStyle='#88dddf';c.lineWidth=1.5;c.beginPath();c.arc(px,py,3,0,Math.PI*2);c.moveTo(px+3,py);c.lineTo(px+13,py-6);c.stroke();
  c.font='bold 12px system-ui';c.fillStyle='#acf1ee';c.fillText(nearby.name,Math.min(px+14,143),Math.max(16,py-7));
 }
 const dog=film?.personal?.pacer?.state?.point;
 if(dog){
  const [u,v]=tile(dog.lat,dog.lon);
  c.fillStyle='#62edca';c.fillRect(x(u)-2,y(v)-15,4,15);c.fillRect(x(u),y(v)-15,11,7);
  c.font='bold 12px system-ui';c.fillText('⚑ 配速員',135,22);
 }
 if(fix){const [u,v]=xy(fix);c.beginPath();c.arc(x(u),y(v),5.5,0,Math.PI*2);c.fillStyle='#ffad49';c.fill();c.strokeStyle='white';c.lineWidth=2;c.stroke()}
}
function filmPassages(site){
 const rows=[];
 runners.forEach((runner,i)=>{
  const event=site===startSite?runner.startPass:site===finishSite?runner.finish:null;
  const time=event?.crossed??moments.find(e=>e.site===site&&e.index===i)?.time;
  if(time!=null&&time<=now)rows.push({time,name:runner.name,color:palette[i%palette.length]});
 });
 rows.sort((a,b)=>a.time-b.time);
 let place=0;
 return rows.map((r,i)=>{
  if(!i||r.time!==rows[i-1].time)place=i+1;
  const gap=r.time-rows[0].time;
  return {...r,prefix:String(place),value:gap?'+'+duration(gap):'同組最先'};
 });
}

function composeFilm(job){
 const c=job.context,G=BroadcastGraphics,screen=$('mapbox');
 const three=['in-peak','in-bridge','in-duel'].some(cls=>screen.classList.contains(cls));
 const w=Math.max(1,screen.clientWidth),h=Math.max(1,screen.clientHeight);
 const athlete=runners[selected],site=currentPeak?.site??shownPass?.bridge;
 const checkpoint=site&&(currentPeak?.site||isGate(site));
 const gate=isGate(site),past=gate&&now>=shownPass.crossed;
 const key=job.ending?'end':[selected,currentDuel?.time,currentPeak?.time,site?.name,reel?.index].join('|');
 const tick=job.offline?(job.graphicFrame??0)*1000/30:performance.now();
 job.graphicFrame=(job.graphicFrame??0)+1;
 if(job.graphicKey!==key){job.graphicKey=key;job.graphicStart=tick}
 const slide=1-Math.pow(1-Math.min(1,(tick-job.graphicStart)/340),3);
 c.save();
 if(job.ending){
  const rows=[...$('awards').children].map(card=>{
   const index=runners.findIndex(r=>r.id===card.querySelector('.mascot').dataset.bib);
   return {rank:card.dataset.rank,name:runners[index].name,color:palette[index%palette.length],badge:card.querySelector('.mascot'),
    time:card.querySelector('.award-time').textContent,
    stats:[...card.querySelectorAll('.award-stats div')].map(p=>({label:p.firstChild.textContent,value:p.lastChild.textContent}))};
  });
  G.finish(c,rows,clock(now),slide);
 }else{
  // The map needs clear space for all pins and the field list. Use the full
  // camera aperture for 3D so a facial close-up survives the broadcast layout.
  const scale=three?Math.min(1280/w,720/h):Math.min(935/w,525/h);
  const dw=w*scale,dh=h*scale,x=three?(1280-dw)/2:22+(935-dw)/2,y=three?(720-dh)/2:136+(525-dh)/2;
  G.rect(c,0,0,1280,720,'#172e3b');
  c.drawImage(three?$('bridgeCanvas'):map,x,y,dw,dh);
  const shade=c.createLinearGradient(0,538,0,720);
  shade.addColorStop(0,'#0b192500');shade.addColorStop(1,'#0b1925a8');c.fillStyle=shade;c.fillRect(0,538,1280,182);
  const states=runners.map(r=>at(r.points,now)),state=states[selected];
  const fix=currentDuel?duelFix(states):null;
  let title=site?.name??'賽道全景',detail=site&&currentPeak?.site?site.road:'',tag='';
  if(currentDuel){title='雙人追逐';detail='同時刻 GPS 相對位置';tag=$('shot').textContent}
  else if(gate){tag=site===startSite?(past?'通過起跑線':'起跑準備'):(past?'通過終點線':'最後直線');detail=site===startSite?'市民廣場':'南京東路四段'}
  else if(currentPeak?.site){tag=site.feature}
  else if(shownPass){tag=$('shot').textContent}
  else if(currentPeak){
   const e=currentPeak,reached=now>=e.time;
   title=reached?momentKinds[e.kind][0]:({heart:'心率跟拍',speed:'配速跟拍',grade:'坡段跟拍',turn:'接近折返點'}[e.kind]??'跑者跟拍');
   detail=reached?e.label:'接近關鍵時刻';tag=reached?clock(e.time)+'　'+e.label:$('peakMetric').textContent;
  }else if(athlete){title='跑者定位';tag=state.label}
  else detail=reel?.clips[reel.index]?.overview??'全體跑者位置';
  G.masthead(c,title,detail);G.raceClock(c,clock(now),job.personal?.pacer?athlete.name+' 個人精華':job.title);
  if(checkpoint){
   const rows=filmPassages(site);
   G.board(c,'本組通過順序　／　差距',rows);
  }else if(currentPeak?.kind==='heart'&&athlete){
   const points=athlete.samples??athlete.points,endIndex=at(points,now).index;
   if(endIndex!=null){
    let first=endIndex;
    while(first>0&&points[first-1][0]>=now-20000)first--;
    G.heartTrace(c,points.slice(first,endIndex+1),now);
   }
  }else if(!three&&!currentDuel){
   G.board(c,'跑者動態',states.map((s,i)=>({prefix:runners[i].id,name:runners[i].name,
    value:s.state==='active'?distance(s.p):s.label,color:palette[i%palette.length]})));
  }
  function nameChip(name,color,px,py){
   c.font='bold 17px system-ui';const sw=Math.min(166,c.measureText(name).width+20);
   const left=Math.max(18,Math.min(1262-sw,px-sw/2)),bottom=Math.max(153,Math.min(557,py));
   G.rect(c,left,bottom-26,sw,26,color);G.type(c,name,left+9,bottom-7,17,'#fff',720,sw-15);
  }
  if(!three)pins.forEach((p,i)=>{if(!p.hidden)nameChip(runners[i].name,palette[i],x+p.offsetLeft*scale,y+p.offsetTop*scale)});
  if(three&&currentDuel){
   for(const [id,i] of [['duelChaser',currentDuel.index],['duelPeer',currentDuel.other]]){
    const p=$(id);nameChip(runners[i].name,palette[i],x+p.offsetLeft*scale,y+p.offsetTop*scale);
   }
  }
  if(!reel&&!currentPeak&&!currentDuel){
   const events=[...$('momentLayer').children].filter(card=>!card.hidden).map(card=>card.innerText.replaceAll('\n',' · '));
   if(events.length){
    G.rect(c,32,539,885,34,'#173446');G.type(c,events.join('　／　'),46,563,18,'#fff',700,854);
   }
  }
  if(athlete){
   const sample=at(athlete.samples??athlete.points,now).p;
   const hr=sample&&now-sample[0]<=15000?heart(sample):'—';
   const pace=state.p&&now-state.p[0]<=15000?athlete.samplePaces[state.index]:null;
   let metrics=[{label:state.state==='gap'?'最後紀錄里程':course===raceCourse?'軌跡累計里程':'手錶里程',value:distance(state.p),width:158},{label:'配速',value:pace??'—',width:174},{label:'心率',value:hr,width:132}];
   if(fix){
    const gap=fix.gap,peer=runners[currentDuel.other];
    metrics=[{label:'同框選手',value:peer.name,width:185},{label:'沿跑進方向估算',value:Math.abs(gap)<.5?'並肩':(gap>0?'領先 ':'落後 ')+kmLabel(Math.abs(gap),true),width:204,gap},{label:'心率',value:hr,width:122}];
   }else if(gate&&past){
    const elapsed=shownPass.crossed-athlete.startPass?.crossed;
    metrics=[{label:site===startSite?'起跑過線':'終點過線',value:clock(shownPass.crossed),width:228},
     site===finishSite&&elapsed>0?{label:'兩線用時',value:duration(elapsed),width:223}:metrics[0],metrics[2]];
   }
   if(gate){
    const peak=moments.find(e=>e.index===selected&&isPeak(e)&&now>=e.time&&now-e.time<5500);
    if(peak)tag+='　·　'+momentKinds[peak.kind][0]+' '+peak.label;
   }
   G.lowerThird(c,{name:athlete.name,bib:athlete.bib,badge:cards[selected].badge,color:palette[selected]},metrics,tag||state.label,slide);
  }
  if(!$('routeInset').hidden)c.drawImage($('routeInset'),1045,529,199,133);
 }
 G.type(c,(course===raceCourse?'Rayvik · ':'')+'© OpenStreetMap contributors · OpenFreeMap',32,701,13,'#c6d5d7',550);
 G.type(c,localISO(now).slice(0,10),1140,701,15,'#c6d5d7',650);
 c.restore();
}
// Stop the map shot at the first recording gap, even if both watches resume later.
function mapLimit(indices,edge,limit){
 const direction=Math.sign(limit-edge);
 for(const i of indices){
  const points=runners[i].points;
  let j=at(points,edge).index;
  if(j==null)return edge;
  if(direction<0&&points[j][0]<edge)j++;
  while(points[j]&&direction*(limit-points[j][0])>0){
   const next=points[j+direction];
   if(!next||Math.abs(next[0]-points[j][0])>15000){
    limit=points[j][0];break;
   }
   j+=direction;
  }
 }
 return limit;
}
function duelScale(duel,before,after){
 let maxGap=0;
 for(let t=before;t<after+1000;t+=1000){
  const time=Math.min(t,after);
  const fix=pairPosition(runners.map(r=>at(r.points,time)),duel,time);
  if(fix)maxGap=Math.max(maxGap,Math.abs(fix.gap));
 }
 return maxGap<=10?10:Math.ceil(maxGap/10)*10;
}
function duelShots(clip,duel,lower,upper){
 const from=Math.max(clip.from,duel.time-27000);
 const to=Math.min(clip.to,duel.time+27000);
 const before=mapLimit([duel.index,duel.other],from,Math.max(lower,duel.time-65000));
 const after=mapLimit([duel.index,duel.other],to,Math.min(upper,duel.time+75000));
 const span=duelScale(duel,before,after);
 const shots=[];
 if(before<from)shots.push({phase:'overview',duel,span,approach:true,from:before,to:from,frames:165});
 shots.push({phase:'scene',clip,from,to,frames:315,continuation:before<from});
 if(after>to)shots.push({phase:'overview',duel,span,continuation:true,from:to,to:after,frames:195});
 return shots;
}
function bridgeShots(clip,lower,upper){
 const part=clip.parts[0],{pass,owner}=part;
 const from=clip.from,to=Math.min(upper,pass.at(-1)[0]);
 const crossing={...clip,to,parts:[{...part,to}]};
 const shots=[];
 const bridgeMap={owner,name:pass.bridge.name,entry:pass[0][0],exit:pass.at(-1)[0]};
 const before=mapLimit([owner],from,Math.max(lower,from-45000));
 const after=mapLimit([owner],to,Math.min(upper,to+45000));
 if(before<from&&from===bridgeMap.entry)shots.push({phase:'overview',bridgeMap,approach:true,from:before,to:from,frames:120});
 shots.push({phase:'scene',clip:crossing,from,to,frames:285});
 if(after>to&&to===bridgeMap.exit)shots.push({phase:'overview',bridgeMap,from:to,to:after,frames:105});
 return shots;
}
function stationShots(clip,lower,upper,personal=false){
 const {owner,event}=clip.parts[0],from=clip.from;
 // Leave the close-up while the roadside crowd is still visible.
 const to=personal?Math.min(clip.to,event.time+4200):clip.to;
 const bridgeMap={owner,name:event.site.name,stationTime:event.time,entry:event.time,exit:event.time};
 const before=mapLimit([owner],from,Math.max(lower,from-45000));
 const after=mapLimit([owner],to,Math.min(upper,to+45000));
 const shots=[];
 if(before<from)shots.push({phase:'overview',bridgeMap,approach:true,from:before,to:from,frames:personal?105:135});
 shots.push({phase:'scene',clip:{...clip,to},event,from,to,frames:personal?345:405,continuation:before<from});
 if(after>to)shots.push({phase:'overview',bridgeMap,from:to,to:after,frames:personal?90:115,continuation:true});
 return shots;
}
function finishApproach({owner,pass},to,lower){
 const entry=pass.crossed;
 if(!Number.isFinite(entry)||to>=entry||lower>=to)return null;
 const from=mapLimit([owner],to,Math.max(lower,to-60000));
 if(from>=to)return null;
 return {phase:'overview',from,to,frames:165,approach:true,
  bridgeMap:{owner,name:finishSite.name,finish:true,entry,exit:entry}};
}
function runnerFilmPlan(runner,owner,pacer){
 const plan=PersonalFilmPlan.create(runner,owner);
 const segments=plan.segments.flatMap((segment,i,list)=>{
  if(segment.phase==='intro')return [{...segment,frames:300}];
  const part=segment.clip?.parts[0];
  if(part?.pass?.bridge===finishSite){
   const approach=finishApproach(part,segment.from,list[i-1].to);
   return approach?[approach,segment]:[segment];
  }
  if(bridges.includes(part?.pass?.bridge)){
   return bridgeShots({...segment.clip,from:segment.from,to:segment.to},list[i-1].to,list[i+1].from);
  }
  if(segment.event?.site?.id==='water15')return stationShots(segment.clip,list[i-1].to,list[i+1].from,true);
  if(segment.event?.kind!=='pass')return [segment];
  const shots=duelShots(segment.clip,segment.event,list[i-1].to,list[i+1].from);
  return shots.map(shot=>shot.duel?shot:{...shot,event:segment.event});
 });
 if(pacer)GoldenPacer.insertExchanges(segments,pacer,runner.points.at(-1)[0]);
 // Keep the chart and souvenir readable within the existing personal film budget.
 const chart=PaceChart.prepare(runner,pacer&&runner.finish?.crossed?GoldenPacer.exchanges(pacer,runner.finish.crossed):[]);
 const endCard=segments.at(-1);
 if(chart&&endCard.phase==='outro'){
  segments.splice(-1,0,{phase:'paceChart',chart,from:endCard.from,to:endCard.from,frames:270});
 }
 const limit=119*30;
 const total=segments.reduce((sum,s)=>sum+s.frames,0);
 if(total>limit){
  const fixed=segments[0].frames+endCard.frames+(chart?270:0);
  const factor=(limit-fixed)/(total-fixed);
  for(const s of segments.slice(1,-1))if(!s.chart)s.frames=Math.max(1,Math.floor(s.frames*factor));
 }
 return {segments,totalFrames:segments.reduce((sum,s)=>sum+s.frames,0)};
}
function runnerMapArt(i){
 const r=runners[i];
 return PersonalRouteFilm.prepare(r,summarizeRunner(r),{route:course.route,reference:course===raceCourse,bounds,basemap:image,viewport:fullBounds,color:palette[i],badge:cards[i].badge});
}
function drawTransitionMap(context,art,segment,progress){
 if(segment.bridgeMap){
  const bridge=segment.bridgeMap;
  PersonalRouteFilm.drawField(context,[art[bridge.owner]],now,bridge.name,null,progress,null,
   {...bridge,approach:segment.approach});
  return;
 }
 const {duel,approach,span}=segment;
 const pair=[art[duel.index],art[duel.other]];
 const fix=pairPosition(runners.map(r=>at(r.points,now)),duel);
 PersonalRouteFilm.drawField(context,pair,now,approach?'雙人追近':'超越後的距離',null,progress,
  {approach,gap:fix?.gap,time:duel.time,span,vertical:Math.abs(duel.heading[1])>Math.abs(duel.heading[0])});
}
function fieldFilmPlan(){
 const first=Math.min(...runners.map(r=>r.points[0][0]));
 const last=Math.max(...runners.map(r=>r.points.at(-1)[0]));
 const scenes=[];
 let previous=first;
 function overview(from,to,title){
  scenes.push({phase:'overview',from,to,title,frames:3*30});
 }
 const clips=fieldClips.filter(clip=>clip.overview?!['橋段前的全場位置','超越前的全場位置'].includes(clip.overview):clip.parts.some(p=>!p.wide));
 for(const r of runners){
  if(r.finish)continue;
  const stopTime=r.points.at(-1)[0];
  const atStop=clips.find(clip=>clip.from<stopTime&&clip.to>stopTime);
  if(!atStop)clips.push({from:stopTime,to:stopTime,overview:r.name+' · 最後定位',parts:[]});
 }
 const grouped=new Set();
 const starters=runners.map((r,i)=>({i,time:r.startPass?.crossed})).filter(r=>Number.isFinite(r.time)).sort((a,b)=>a.time-b.time);
 while(starters.length){
  const wave=[starters.shift()];
  while(starters.length&&starters[0].time-wave[0].time<=10*60000)wave.push(starters.shift());
  if(wave.length<2)continue;
  const from=wave[0].time-8000;
  const grid=wave.map(r=>r.i);
  clips.push({from,to:from,grid,parts:[]});
  // Use a single continuous map sequence, with a chapter at each distinct crossing.
  const crossings=[...new Set(wave.map(r=>r.time))];
  wave.forEach(r=>grouped.add(r.i));
  crossings.forEach((time,i)=>{
   const names=wave.filter(r=>r.time===time).map(r=>runners[r.i].name);
   clips.push({from:time,to:crossings[i+1]??time+12000,overview:names.join('、')+' 起跑過線',launch:{index:i,count:crossings.length,owner:grid[0]},parts:[]});
  });
 }
 const timeline=[];
 for(const original of clips){
  if(original.parts.some(p=>p.pass?.bridge===startSite&&grouped.has(p.owner))){
   // Keep independent events even when the clip spans another runner's start.
   const parts=original.parts.filter(p=>{
    if(!grouped.has(p.owner))return true;
    if(p.pass?.bridge===startSite)return false;
    return !(['speed','heart','grade'].includes(p.event?.kind)&&p.event.time<=runners[p.owner].startPass.crossed+12000);
   });
   if(!parts.length)continue;
   timeline.push(...groupClips(parts));
  }else timeline.push(original);
 }
 timeline.sort((a,b)=>a.from-b.from||Number(!!b.grid)-Number(!!a.grid));
 for(const [i,clip] of timeline.entries()){
  // An intervening highlight takes over the clock at its own approach.
  if(clip.launch&&timeline[i+1])clip.to=Math.min(clip.to,timeline[i+1].from);
  while(clip.from-previous>PersonalFilmPlan.maxGapMs){
   const from=previous+PersonalFilmPlan.maxGapMs-30000;
   previous=Math.min(clip.from,from+30000);
   overview(from,previous,'全場賽道推進');
  }
  const duel=clip.parts.length===1&&clip.parts[0].event?.kind==='pass'?clip.parts[0].event:null;
  // Replace the old static lead-in. Keep one chapter for the map, chase and exit.
  if(duel){
   const shots=duelShots(clip,duel,scenes.at(-1)?.to??first,timeline[i+1]?.from??last);
   scenes.push(...shots);
   previous=shots.at(-1).to;
   continue;
  }
  const featuredParts=clip.parts.filter(p=>!p.wide);
  const station=featuredParts.length===1&&featuredParts[0].event?.site?.id==='water15'?featuredParts[0]:null;
  if(station){
   const shots=stationShots({parts:[station],from:station.from,to:station.to},scenes.at(-1)?.to??first,timeline[i+1]?.from??last);
   scenes.push(...shots);
   previous=shots.at(-1).to;
   continue;
  }
  if(featuredParts.length===1&&bridges.includes(featuredParts[0].pass?.bridge)){
   const part=featuredParts[0],next=timeline[i+1];
   const exit=part.pass.at(-1)[0];
   let upper=next?.from??last;
   // Split short gaps so the next chase still has a lead-in.
   const chase=next?.parts.length===1&&next.parts[0].event;
   if(chase?.kind==='pass'){
    const chaseStart=Math.max(upper,chase.time-27000);
    upper=Math.min(chaseStart,Math.round((chaseStart+exit)/2));
   }
   const shots=bridgeShots({parts:[part],from:part.from,to:part.to},scenes.at(-1)?.to??first,upper);
   shots.forEach((shot,index)=>shot.continuation=index>0);
   scenes.push(...shots);
   previous=shots.at(-1).to;
   continue;
  }
  if(clip.grid)scenes.push({phase:'grid',grid:clip.grid,title:'倒數齊跑 · '+clip.grid.map(i=>runners[i].name).join('、'),frames:465,from:clip.from,to:clip.to});
  else if(clip.launch)scenes.push({phase:'overview',launch:clip.launch,title:clip.overview,from:clip.from,to:clip.to,frames:150});
  else if(clip.overview)overview(clip.from,clip.to,clip.overview);
  else{
   const seconds=clip.parts.some(p=>p.event?.kind==='pass')?10:
     clip.parts.some(p=>p.pass&&isGate(p.pass.bridge))?9:6;
   scenes.push({phase:'scene',from:clip.from,to:clip.to,clip,frames:seconds*30});
  }
  previous=clip.to;
 }
 if(last>previous)overview(previous,last,'最後紀錄');
 const budget=163*30,sum=scenes.reduce((n,s)=>n+s.frames,0);
 // The countdown uses real seconds, independent of the number of later highlights.
 const fixed=scenes.filter(s=>s.phase==='grid').length*465;
 if(sum>budget)for(const s of scenes){
  if(s.phase!=='grid')s.frames=Math.max(1,Math.floor(s.frames*(budget-fixed)/(sum-fixed)));
 }
 const segments=[{phase:'overview',title:'全場路線預覽',from:first,to:last,frames:240},...scenes,
  {phase:'outro',from:Math.max(last,previous),to:Math.max(last,previous),frames:240}];
 return {segments,totalFrames:segments.reduce((n,s)=>n+s.frames,0)};
}
let previewJob=null;
function buildFieldCutList(){
 const list=$('fieldCutList');list.replaceChildren();
 const plan=fieldFilmPlan();let offset=0;
 for(const segment of plan.segments){
  if(segment.continuation){offset+=segment.frames;continue}
  const parts=segment.clip?.parts??[];
  const part=parts.find(p=>p.event?.kind==='pass')??parts.find(p=>!p.wide);
  const stamp=segment.bridgeMap?.entry??segment.duel?.time??part?.event?.time??part?.pass?.crossed??segment.from;
  const title=segment.bridgeMap?runners[segment.bridgeMap.owner].name+' '+segment.bridgeMap.name:segment.duel?runners[segment.duel.index].name+' 超越 '+runners[segment.duel.other].name:part?runners[part.owner].name+' '+(part.event?.kind==='pass'?'超越 '+runners[part.event.other].name:part.event?.site?'經過 '+part.event.site.name:partName(part)):segment.title??'完賽排名';
  const button=element('button','chapter'),startFrame=offset;
  button.append(element('time','',clock(stamp)),element('small','camera-kind',segment.bridgeMap?'跟拍':segment.duel?'雙人':segment.phase==='scene'?'跟拍':'全景'),element('span','',title));
  button.dataset.frame=startFrame;button.onclick=()=>playFieldCut(startFrame);list.append(button);
  offset+=segment.frames;
 }
}
function endFieldPreview(){
 if(!previewJob)return;
 cancelAnimationFrame(previewJob.frame);previewJob.context.canvas.remove();previewJob=null;
 leaveReel();selected=-1;render();
 $('previewPause').hidden=$('previewEnd').hidden=true;
 for(const button of $('fieldCutList').children)button.removeAttribute('aria-current');
}
function tickFieldPreview(t){
 const job=previewJob;if(!job||job.paused)return;
 const frame=Math.min(job.personal.plan.totalFrames-1,job.fromFrame+Math.floor((t-job.started)*.03));
 job.currentFrame=frame;
 renderPersonalFilmFrame(job,frame);
 $('clock').textContent=clock(now);$('slider').value=Math.floor((now-start)/1000);
 $('fieldHighlights').textContent='■ 結束全場預覽';
 const buttons=[...$('fieldCutList').children];
 const active=buttons.filter(b=>Number(b.dataset.frame)<=frame).at(-1);
 for(const b of buttons)b.setAttribute('aria-current',b===active?'step':'false');
 if(frame===job.personal.plan.totalFrames-1){endFieldPreview();resultsAt=now;resultsVisible(true);return}
 job.frame=requestAnimationFrame(tickFieldPreview);
}
function playFieldCut(frame){
 if(film)return;
 endFieldPreview();stop();leaveReel();resultsVisible(false);
 const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
 const job={context:canvas.getContext('2d'),offline:true,title:'全場精華',fromFrame:frame,started:performance.now()};
 preparePersonalFilm(job,-1,true);previewJob=job;
 $('previewPause').hidden=$('previewEnd').hidden=false;$('previewPause').textContent='暫停預覽';
 tickFieldPreview(job.started);
 if($('mapbox').getBoundingClientRect().bottom<100)$('mapbox').scrollIntoView({block:'center'});
}
$('previewEnd').onclick=endFieldPreview;
$('previewPause').onclick=()=>{
 const job=previewJob;if(!job)return;
 job.paused=!job.paused;cancelAnimationFrame(job.frame);
 $('previewPause').textContent=job.paused?'繼續預覽':'暫停預覽';
 if(!job.paused){job.fromFrame=job.currentFrame;job.started=performance.now();tickFieldPreview(job.started)}
};
document.addEventListener('click',e=>{
 if(previewJob&&e.target.closest('button,select,input,a')&&!e.target.closest('#fieldCuts,#fieldHighlights'))endFieldPreview();
},true);
$('slider').addEventListener('input',endFieldPreview,true);
function introEvents(owner,plan){
 const events=moments.filter(e=>e.index===owner);
 const picks=[];
 for(const e of events){
  if(e.kind==='speed'||e.kind==='heart')picks.push({kind:e.kind,time:e.time,label:momentKinds[e.kind][0],value:e.label});
 }
 for(const e of events.filter(e=>e.kind==='pass').slice(0,2)){
  picks.push({kind:'pass',time:e.time,label:'超越 '+runners[e.other].name});
 }
 for(const segment of plan.segments){
  const pass=segment.clip?.parts[0]?.pass;
  if(bridges.includes(pass?.bridge))picks.push({kind:'site',time:pass[0][0],label:pass.bridge.name});
 }
 const sites=events.filter(e=>e.site?.id==='water15'||e.kind==='turn');
 for(const e of [...sites,...events.filter(e=>e.kind==='poi'&&!sites.includes(e))]){
  if(picks.length>=6)break;
  picks.push({kind:'site',time:e.time,label:e.kind==='turn'?'杭州南路折返':e.site.name});
 }
 return picks.sort((a,b)=>a.time-b.time);
}
function preparePersonalFilm(job, owner,field=false){
 const runner=runners[owner],pacer=field?null:GoldenPacer.create(runner,course,+$('pacerGoal').value);
 const plan=field?fieldFilmPlan():runnerFilmPlan(runner,owner,pacer);
 const mapArt=field||plan.segments.some(isMapShot)?runners.map((_,i)=>runnerMapArt(i)):null;
 const art=field?mapArt:PersonalRouteFilm.prepare(runner,summarizeRunner(runner),{
  events:introEvents(owner,plan),route:course.route,reference:course===raceCourse,bounds,basemap:image,color:palette[owner],badge:cards[owner].badge
 });
 if(pacer){
  GoldenPacer.attach(pacer,THREE);
  art.pacer=pacer;
  if(mapArt)mapArt[owner].pacer=pacer;
 }
 const canvas=job.context.canvas;
 canvas.className='personal-film-preview';
 $('mapbox').append(canvas);
 job.personal={field,owner,art,mapArt,pacer,plan,elapsed:0,segment:null};
}
function renderPersonalFilmFrame(job,frameIndex){
 const personal=job.personal;
 if(frameIndex>=personal.plan.totalFrames)return false;
 let offset=frameIndex;
 const segment=personal.plan.segments.find(part=>{
  if(offset<part.frames)return true;
  offset-=part.frames;return false;
 });
 const changed=segment!==personal.segment;
 const progress=offset/Math.max(1,segment.frames-1);
 const previous=now;
 // Keep the rear chase leg readable before accelerating through the wide bridge shot.
 const bridgeScene=bridges.includes(segment.clip?.parts[0]?.pass?.bridge);
 const travel=bridgeScene?progress*(.35+.65*progress):progress;
 now=Math.round(segment.from+(segment.to-segment.from)*travel);
 const pacer=personal.pacer;
 const gate=segment.clip?.parts[0]?.pass;
 if(pacer&&gate?.bridge===finishSite&&gate.crossed>=pacer.start+pacer.goal&&segment.to>gate.crossed&&segment.from<gate.crossed){
  const dt=progress-.29;
  now=Math.round(gate.crossed+dt*(dt<0?(gate.crossed-segment.from)/.29:(segment.to-gate.crossed)/.71));
 }
 if(segment.hold!=null){
  now=Math.round(progress<.18?segment.from+(segment.hold-segment.from)*progress/.18:
   segment.hold+(segment.to-segment.hold)*Math.max(0,(progress-.46)/.54));
 }
 if(segment.exchange){
  const t=segment.exchange.time;
  const keys=[segment.from,t-4500,t,t+4000,segment.to],fractions=[0,.37,.54,.73,1];
  const i=fractions.findIndex(x=>x>=progress&&x>0);
  now=Math.round(keys[i-1]+(keys[i]-keys[i-1])*(progress-fractions[i-1])/(fractions[i]-fractions[i-1]));
 }
 if(pacer){
  let atTime=now;
  if(segment.phase==='intro'){
   const track=personal.art.track;
   const fraction=Math.min(1,progress/(personal.art.events.length?0.9:1));
   atTime=track[0].t+(track.at(-1).t-track[0].t)*fraction;
  }
  pacer.state=pacer.at(atTime);pacer.frame=frameIndex;
  pacer.gesture=segment.exchange?GoldenPacer.reaction(segment.exchange.dog,progress,pacer.state.gap):null;
 }
 if(!personal.field||changed)selected=personal.field?-1:personal.owner;
 if(changed){
  personal.segment=segment;
  reel=segment.clip?{clips:[segment.clip],index:0,preferred:segment.event,field:personal.field}:null;
 }
 if(segment.exchange){
  const c=job.context,e=segment.exchange,view=get3DView(),G=BroadcastGraphics;
  if(view)view.drawExchange(c,personal.owner,pacer,e,progress);
  else PersonalRouteFilm.drawField(c,[personal.art],now,'配速追逐');
  const chaser=e.dog?'黃金獵犬':runners[personal.owner].name;
  const label=Math.abs(pacer.state.gap)<.8?'並肩！':now<e.time?'追近中':'超前了！';
  G.masthead(c,'配速追逐','黃金獵犬  ·  '+pacer.pace);
  G.raceClock(c,clock(now),'個人精華');
  G.rect(c,36,610,408,68,'#113641');
  G.type(c,e.dog&&progress>=.735?runners[personal.owner].name+'  「好，跟上！」':pacer.gesture.cheer>.6?'黃金獵犬  「跟上我！」':chaser+'  '+label,55,655,28,'#ffd487',800,365);
 }else if(personal.field&&segment.phase==='grid'){
  if(changed)render();
  const c=job.context,view=get3DView();
  const seconds=offset/30;
  if(view)view.drawGrid(c,segment.grid,now,seconds);
  else PersonalRouteFilm.drawField(c,personal.art,now,'起跑集合');
  if(seconds<7||seconds>=11)BroadcastGraphics.masthead(c,'市府起跑集合','齊跑示意');
  if(seconds>=7&&seconds<11){
   const beat=Math.floor(seconds);
   const fraction=seconds-beat;
   c.save();c.translate(640,106);
   const scale=1+.16*(1-fraction)**4;
   c.scale(scale,scale);
   c.fillStyle='#102b37';c.beginPath();c.arc(0,0,72,0,2*Math.PI);c.fill();
   c.strokeStyle='#ffce62';c.lineWidth=7;c.beginPath();
   c.arc(0,0,67,-Math.PI/2,Math.PI*(1.5-2*fraction));c.stroke();
   c.textAlign='center';c.textBaseline='middle';c.fillStyle=beat===10?'#ffce62':'#fff';
   c.font=beat===10?'900 55px Arial':'900 96px Arial';
   c.fillText(beat===10?'GO!':String(10-beat),0,5);c.restore();
  }
  const lineup=segment.grid.map(i=>runners[i].name+'  '+clock(runners[i].startPass.crossed)).join('　／　');
  BroadcastGraphics.rect(c,32,630,1216,55,'#173446');
  BroadcastGraphics.type(c,'實際過線　'+lineup,52,666,23,'#fff',720,1170);
 }else if(isMapShot(segment)){
  if(changed)render();
  drawTransitionMap(job.context,personal.mapArt,segment,progress);
 }else if(personal.field&&segment.phase==='overview'){
  if(changed)render();
  PersonalRouteFilm.drawField(job.context,personal.art,now,segment.title,segment.launch,progress);
  if(segment.launch){
   const peaks=moments.filter(e=>['speed','heart','grade'].includes(e.kind)&&e.time>=segment.from&&e.time<=now&&e.time<=runners[e.index].startPass?.crossed+12000);
   const peak=peaks.at(-1);
   if(peak){
    const label=runners[peak.index].name+'  '+clock(peak.time)+'  '+momentKinds[peak.kind][0]+'  '+peak.label;
    BroadcastGraphics.type(job.context,label,278,690,20,'#edc770',700,540);
   }
  }
 }else if(personal.field&&segment.phase==='outro'){
  if(changed){render();resultsAt=now;resultsVisible(true)}
  job.ending=true;composeFilm(job);
 }else if(segment.phase==='paceChart'){
  PaceChart.draw(job.context,segment.chart,personal.art.summary,runners[personal.owner],progress);
  return true;
 }else if(segment.phase!=='scene'){
  if(changed)render();
  if(segment.phase==='outro'&&Number.isFinite(personal.art.finishCross)){
   if(pacer&&pacer.state.finished){
    const beat=GoldenPacer.photoBeat(progress);
    if(changed||personal.art.photo?.time!==beat.time)personal.art.portrait=get3DView()?.finishPhoto(personal.owner,pacer,beat);
    personal.art.photo=beat;
   }else if(changed)personal.art.portrait=get3DView()?.finishPortrait(personal.owner);
  }
  PersonalRouteFilm.draw(job.context,personal.art,segment.phase,progress);
 }else{
  if(personal.field||changed||Math.floor(now/1000)!==Math.floor(previous/1000))render();
  else if(currentPeak)drawPeakFrame(runners.map(r=>at(r.points,now)));
  else if(currentDuel)drawDuelFrame(runners.map(r=>at(r.points,now)));
  else if(shownPass)showBridge(now,shownPass);
  composeFilm(job);
 }
 if(pacer&&!(segment.phase==='outro'&&personal.art.photo&&personal.art.portrait))GoldenPacer.draw(job.context,pacer,segment.phase,!!personal.art.portrait);
 return true;
}
function closePersonalFilm(job,completed){
 if(!job?.personal)return;
 job.personal.pacer?.dispose();
 job.context.canvas.remove();
 if(completed){
  now=job.personal.field?job.personal.plan.segments.at(-1).to:runners[job.personal.owner].points.at(-1)[0];
  selected=-1;
 }
}
function finishFilm(job,success,message){
 if(job.stopping)return;job.stopping=true;job.success=success;job.message=message;
 if(job.offline){job.cancelled=true;return}
 cancelAnimationFrame(job.frame);stop();
 if(job.recorder&&job.recorder.state!=='inactive')job.recorder.stop();
}
function drawFilmFrame(job,t){
 if(film!==job||job.stopping||job.paused)return;
 try{
  if(job.personal){
   job.personal.elapsed+=Math.max(0,t-job.last);job.last=t;
   const index=Math.floor(job.personal.elapsed*30/1000);
   if(!renderPersonalFilmFrame(job,index)){
    renderPersonalFilmFrame(job,job.personal.plan.totalFrames-1);
    finishFilm(job,true);return;
   }
   job.frame=requestAnimationFrame(next=>drawFilmFrame(job,next));return;
  }
  if(!playing&&!reel&&!job.ending){job.ending=true;job.remaining=4500;job.last=t}
  composeFilm(job);
  if(job.ending){
   job.remaining-=Math.max(0,t-job.last);job.last=t;
   if(job.remaining<=0){finishFilm(job,true);return}
  }
  job.frame=requestAnimationFrame(next=>drawFilmFrame(job,next));
 }catch(err){finishFilm(job,false,'影片輸出失敗：'+err.message)}
}
async function startFilmOffline(mode,person){
 const title=mode==='classic'?'全場精華（自訂倍速）':mode==='field'?'全場精華':mode==='race'?'全程回顧':runners[person].name+' 個人精華'+(+$('pacerGoal').value?' 配速員'+$('pacerGoal').value+'分':'');
 const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
 const context=canvas.getContext('2d');
 const job={offline:true,cancelled:false,stopping:false,context,title,oldRate:$('rate').value,ending:false,remaining:0};
 film=job;++importVersion;
 let result=null,errorMessage='';
 try{
  stop();leaveReel();resultsVisible(false);$('rate').value=$('filmSpeed').value;
  if(mode==='runner'||mode==='field'){preparePersonalFilm(job,person,mode==='field')}
  else if(mode==='race'){
   now=start;anchorMs=now;selected=runners.length===1?0:person;playing=true;render();
  }else{
   const clips=fieldClips;
   recap='';reel={clips,index:0,field:true,holdUntil:null};
   now=clips[0].from;anchorMs=now;playing=true;resultsVisible(false);render();
  }
  filmControls(true);$('filmPause').hidden=true;
  $('filmStatus').textContent='極速渲染中（WebCodecs MP4）…';
  let simMs=0,clipStartSimMs=0,clipStartRaceMs=now;
  result=await globalThis.VideoExporter.exportOffline({
   canvas,width:1280,height:720,fps:30,bitrate:5000000,
   shouldCancel:()=>job.cancelled,
   onProgress:({frameIndex,elapsedSec})=>{
    if(frameIndex===1||frameIndex%10===0){
     $('filmStatus').textContent='極速渲染中（WebCodecs MP4）· 已輸出 '+elapsedSec.toFixed(1)+' 秒（'+frameIndex+' 幀）';
    }
   },
   stepFrame:(frameIndex,dtMs)=>{
    if(job.personal)return renderPersonalFilmFrame(job,frameIndex);
    if(frameIndex===0){composeFilm(job);return true}
    simMs+=dtMs;
    if(job.ending){
     composeFilm(job);
     job.remaining-=dtMs;
     return job.remaining>0;
    }
    if(!playing&&!reel){
     job.ending=true;job.remaining=4500;
     composeFilm(job);
     job.remaining-=dtMs;
     return job.remaining>0;
    }
    const limit=reel?reel.clips[reel.index].to:end;
    const clip=reel?.clips[reel.index];
    const next=Math.min(limit,clipStartRaceMs+Math.max(0,simMs-clipStartSimMs)*playbackRate(clip));
    const instant=next===end?end:Math.max(anchorMs,Math.floor(next/1000)*1000);
    const refresh=next===end||Math.floor(instant/1000)!==Math.floor(now/1000);
    now=next;
    const view=reel&&reelView(now);
    if(refresh||view&&(view.duel!==currentDuel||view.peak!==currentPeak||view.owner!==selected||view.pass!==shownPass)){render()}
    else if(currentPeak){drawPeakFrame(runners.map(r=>at(r.points,now)))}
    else if(currentDuel){drawDuelFrame(runners.map(r=>at(r.points,now)))}
    else if(selected>=0&&shownPass){
     const wasVisible=$('mapbox').classList.contains('in-bridge');
     const shouldShow=bridgeDistance(shownPass,now)!==null&&!bridgeUnavailable;
     if(wasVisible!==shouldShow)render();
     else if(shouldShow)showBridge(now,shownPass);
    }
    composeFilm(job);
    if(next>=limit){
     if(currentPeak&&now>=currentPeak.time){
      const exposure=(limit-currentPeak.time)/playbackRate(clip);
      if(reel.holdUntil==null)reel.holdUntil=simMs+Math.max(0,1300-exposure);
      if(simMs<reel.holdUntil)return true;
     }
     if(reel&&reel.index+1<reel.clips.length){
      reel.index++;reel.holdUntil=null;
      now=reel.clips[reel.index].from;anchorMs=now;clipStartRaceMs=now;clipStartSimMs=simMs;
      resultsVisible(false);render();
     }else if(reel){
      const field=reel.field,name=field?'全場':runners[selected].name,count=(reel.source??reel.clips).length;
      playing=false;leaveReel();selected=-1;
      recap=name+' · '+count+' 段精華播畢，全景停在 '+clock(now);
      render();
      if(field){resultsAt=now;resultsVisible(true)}
      job.ending=true;job.remaining=4500;
     }else{
      playing=false;selected=-1;resultsAt=now;render();resultsVisible(true);
      job.ending=true;job.remaining=4500;
     }
    }
    return true;
   }
  });
 }catch(err){
  if(err?.cancelled||err?.name==='AbortError'||job.cancelled)errorMessage=job.message||'此次錄製已取消。';
  else errorMessage='影片輸出失敗：'+err.message;
 }finally{
  closePersonalFilm(job,!!result);stop();leaveReel();film=null;filmControls(false);$('rate').value=job.oldRate;render();
 }
 if(result&&result.blob){
  resetFilmDownload();filmURL=URL.createObjectURL(result.blob);
  const link=$('filmDownload');link.href=filmURL;
  link.download=('Taipei Marathon-半程馬拉松-'+title+'-'+localISO(now).slice(0,10)).replace(/[/\\:*?"<>|]/g,'_')+'.'+result.extension;
  link.hidden=false;link.click();
  $('filmStatus').textContent='影片已產生（極速渲染）· '+result.extension.toUpperCase()+' · 1280 × 720 · '+result.durationSec.toFixed(1)+'s';
  await offerFinishCards(job,link);
 }else{
  $('filmStatus').textContent=errorMessage||'此次錄製已取消。';
 }
}
async function startFilm(){
 if(film)return;
 endFieldPreview();
 const mode=$('filmMode').value,person=mode==='runner'?+$('giftRunner').value:selected;
 if(mode==='classic'&&!fieldClips.length){$('filmStatus').textContent='請改用全場精華（180 秒內）。';return}
 if(mode==='runner'&&!runners[person]){$('filmStatus').textContent='請先點選要製作個人回顧的跑者。';return}
 if(mode==='runner'&&+$('pacerGoal').value&&!Number.isFinite(runners[person].startPass?.crossed)){
  $('filmStatus').textContent='無法判定起跑過線時間，請選擇「不加入」配速員或改用含起點的紀錄。';return;
 }
 if(globalThis.VideoExporter?.isWebCodecsSupported&&globalThis.VideoExporter?.exportOffline){
  film={starting:true};
  let webCodecsOk=false;
  try{webCodecsOk=await globalThis.VideoExporter.isWebCodecsSupported(1280,720,30,5000000)}catch(_){webCodecsOk=false}
  film=null;
  if(webCodecsOk){await startFilmOffline(mode,person);return}
 }
 const mime=window.MediaRecorder&&filmTypes.find(type=>MediaRecorder.isTypeSupported(type));
 if(!mime||!HTMLCanvasElement.prototype.captureStream){$('filmStatus').textContent='此瀏覽器無法錄製影片，請用支援影片錄製的瀏覽器開啟。';return}
 let stream;
 try{
  const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
  const context=canvas.getContext('2d');stream=canvas.captureStream(30);
  const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
  const title=mode==='classic'?'全場精華（自訂倍速）':mode==='field'?'全場精華':mode==='race'?'全程回顧':runners[person].name+' 個人精華'+(+$('pacerGoal').value?' 配速員'+$('pacerGoal').value+'分':'');
  const job={context,stream,recorder,title,chunks:[],oldRate:$('rate').value};film=job;++importVersion;
  recorder.ondataavailable=e=>{if(e.data.size)job.chunks.push(e.data)};
  recorder.onerror=()=>finishFilm(job,false,'錄製遇到錯誤，可重新錄製。');
  recorder.onstop=()=>{
   closePersonalFilm(job,job.success);stream.getTracks().forEach(t=>t.stop());cancelAnimationFrame(job.frame);stop();leaveReel();film=null;filmControls(false);$('rate').value=job.oldRate;render();
   if(job.success&&job.chunks.length){
    const type=recorder.mimeType||mime,blob=new Blob(job.chunks,{type}),extension=type.includes('mp4')?'mp4':'webm';
    resetFilmDownload();filmURL=URL.createObjectURL(blob);
    const link=$('filmDownload');link.href=filmURL;link.download=('Taipei Marathon-半程馬拉松-'+title+'-'+localISO(now).slice(0,10)).replace(/[/\\:*?"<>|]/g,'_')+'.'+extension;
    link.hidden=false;link.click();$('filmStatus').textContent='影片已產生 · '+extension.toUpperCase()+' · 1280 × 720';
    offerFinishCards(job,link);
   }else $('filmStatus').textContent=job.message||'此次錄製已取消。';
  };
  stop();leaveReel();resultsVisible(false);$('rate').value=$('filmSpeed').value;
  if(mode==='runner'||mode==='field'){preparePersonalFilm(job,person,mode==='field');renderPersonalFilmFrame(job,0)}
  else if(mode==='race'){now=start;selected=runners.length===1?0:person;resumePlayback()}
  else startReel(true,0);
  filmControls(true);if(!job.personal)composeFilm(job);recorder.start(1000);job.last=performance.now();
  $('filmStatus').textContent='錄製中 · 請保留此分頁，播畢將自動下載。';
  job.frame=requestAnimationFrame(t=>drawFilmFrame(job,t));
 }catch(err){
  closePersonalFilm(film,false);stream?.getTracks().forEach(t=>t.stop());stop();leaveReel();if(film)$('rate').value=film.oldRate;
  film=null;filmControls(false);render();$('filmStatus').textContent='無法開始錄製：'+err.message;
 }
}
function pauseFilm(){
 const job=film;if(!job||job.stopping)return;
 if(!job.paused){
  job.paused=true;cancelAnimationFrame(job.frame);job.recorder.pause();stop();render();
  $('filmPause').textContent='繼續錄製';$('filmStatus').textContent='已暫停，續錄時從同一刻開始。';
 }else{
  job.paused=false;job.last=performance.now();job.recorder.resume();if(!job.ending&&!job.personal)resumePlayback();
  $('filmPause').textContent='暫停錄製';$('filmStatus').textContent='錄製中 · 播畢將自動下載。';
  job.frame=requestAnimationFrame(t=>drawFilmFrame(job,t));
 }
}
function syncFilmSpeed(){ $('keepsakes').hidden=$('pacerOptions').hidden=$('filmMode').value!=='runner'; $('filmSpeed').disabled=!!film||['field','runner'].includes($('filmMode').value) }
$('filmMode').onchange=()=>{syncFilmSpeed();render()};
$('filmStart').onclick=startFilm;$('filmPause').onclick=pauseFilm;
$('filmCancel').onclick=()=>{if(film)finishFilm(film,false,'此次錄製已取消。')};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&film&&!film.paused&&!film.offline&&!film.starting)pauseFilm()});

syncFilmSpeed();setup(demo,true);image.onload=render;new ResizeObserver(render).observe($('mapbox'));
