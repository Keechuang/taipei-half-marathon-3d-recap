// Personal film chart. Use the same gate times and cumulative distances as the result card.
globalThis.PaceChart=(()=>{
'use strict';
function pace(seconds){
 if(!Number.isFinite(seconds))return '—';
 const s=Math.round(seconds);
 return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
}
function scale(values,minimum){
 const lo=Math.min(...values),hi=Math.max(...values);
 let step=Math.max(minimum,Math.ceil((hi-lo)/(5*minimum))*minimum);
 while(Math.floor(lo/step)*step+5*step<hi)step+=minimum;
 return [Math.max(0,Math.floor(((lo+hi)/2-2.5*step)/minimum)*minimum,Math.ceil((hi-5*step)/minimum)*minimum),step];
}
function prepare(r,passes=[]){
 const pts=r.samples??r.points,from=r.startPass?.crossed,to=r.finish?.crossed;
 if(!(to>from))return null;
 const spans=[];
 for(let i=1;i<pts.length;i++){
  const a=pts[i-1],b=pts[i],dt=b[0]-a[0],l=Math.max(from,a[0]),h=Math.min(to,b[0]);
  if(l>=h)continue;
  if(!Number.isFinite(a[3])||!Number.isFinite(b[3])||b[3]<a[3])return null;
  const f=(l-a[0])/dt,g=(h-a[0])/dt;
  const mix=(i,t)=>a[i]+(b[i]-a[i])*t;
  const hr=a[4]>0&&b[4]>0;
  spans.push({time:l,l:mix(3,f),h:mix(3,g),dt:h-l,valid:dt<=15000&&b[3]-a[3]<=dt*.012+3,
   a:hr?mix(4,f):null,b:hr?mix(4,g):null});
 }
 if(!spans.length)return null;
 const start=spans[0].l,D=spans.at(-1).h-start;
 if(D<100||D>100000)return null;
 const rows=[];
 let i=0;
 function sample(m){
  // Shift the window inward at the gates so every reading covers a full 100 m.
  const lo=start+Math.min(D-100,Math.max(0,m-50)),hi=lo+100;
  while(i<spans.length&&spans[i].h<lo)i++;
  let ms=0,bpm=0,heartMs=0,valid=true;
  for(let j=i;j<spans.length&&spans[j].l<hi;j++){
   const s=spans[j],len=s.h-s.l;
   if(s.h<=lo&&len>0)continue;
   if(!s.valid){valid=false;break}
   const f=len?Math.max(0,(lo-s.l)/len):0,g=len?Math.min(1,(hi-s.l)/len):1;
   const t=s.dt*(g-f);ms+=t;
   if(s.a!=null){heartMs+=t;bpm+=(s.a+(s.b-s.a)*(f+g)/2)*t}
  }
  rows.push([m,valid&&ms>0?ms/(hi-lo):null,valid&&heartMs>0&&heartMs>=.8*ms?bpm/heartMs:null]);
 }
 for(let m=0;m<D-10;m+=50)sample(m);
 sample(D);
 const speeds=rows.map(v=>v[1]).filter(Number.isFinite),hearts=rows.map(v=>v[2]).filter(Number.isFinite);
 if(speeds.length<2)return null;
 const events=[],hasHR=hearts.length>=2,fastest=Math.min(...speeds);
 const fast=rows.find(row=>row[1]===fastest);
 const m=Math.min(D-50,Math.max(50,fast[0]));
 const span=spans.find(s=>s.h>=start+m&&s.h>s.l);
 events.push({kind:'pace',m,value:fastest,time:span.time+span.dt*(start+m-span.l)/(span.h-span.l)});
 // Retain the watch's actual peak, distinct from the smoothed trace.
 if(hasHR){
  let peak;
  for(const a of pts)if(a[0]>=from&&a[0]<=to&&a[4]>(peak?.[4]??0))peak=a;
  if(peak){
   events.push({kind:'heart',time:peak[0],m:peak[3]-start,value:peak[4]});
   hearts.push(peak[4]);
  }
 }
 for(const {time,dog} of passes){
  const s=spans.find(s=>time>=s.time&&time<=s.time+s.dt);
  if(!s?.valid)continue;
  events.push({kind:dog?'dog':'runner',time,m:s.l-start+(s.h-s.l)*(time-s.time)/s.dt});
 }
 events.sort((a,b)=>a.time-b.time);
 return {rows,D,events,hasHR,paceAxis:scale(speeds,5),hrAxis:hearts.length?scale(hearts,5):null,
  fastest,average:(to-from)/D,date:new Date(from+28800000).toISOString().slice(0,10).replaceAll('-','.')};
}
function cursor(p,progress){
 const hold=Math.min(.68,3/Math.max(1,p.events.length)),travel=7.1-hold*p.events.length;
 let t=progress*9;
 for(const e of p.events){
  const hit=travel*e.m/p.D;
  if(t<hit)break;
  if(t<hit+hold)return e.m;
  t-=hold;
 }
 return Math.min(1,t/travel)*p.D;
}
function draw(ctx,p,summary,runner,progress){
 const {D,rows,hasHR,paceAxis:[minV,step]}=p,[minH,hStep]=p.hrAxis??[0,1];
 const m=cursor(p,progress),fade=.18;
 const navy='#0b3138',muted='#537078',red='#ed4c56',teal='#007e68',gold='#ffce69',white='#fff';
function txt(str,x,y,n,col,weight=660,align='left'){
 ctx.font=weight+' '+n+'px system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=col;ctx.fillText(str,x,y)
}
function rect(x,y,w,h,color,r=0){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
function line(x,y,u,v,col,w=1){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()}
function dot(x,y,r,col){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=col;ctx.fill()}
function stroke(d,col,w){ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke(new Path2D(d))}
const X=m=>88+1104*m/D;
 const c=ctx;
 const bottom=p.events.some(e=>e.value==null)?469:530,dy=(bottom-304)/5;
 const Y=(k,v)=>k===1?304+dy*(v-minV)/step:bottom-dy*(v-minH)/hStep;
 const j=Math.min(rows.length-2,Math.floor(m/50)),a=rows[j],b=rows[j+1];
 const val=k=>m===b[0]?b[k]:m===a[0]?a[k]:a[k]==null||b[k]==null?null:a[k]+(b[k]-a[k])*(m-a[0])/(b[0]-a[0]);
 c.save();c.setTransform(c.canvas.width/1280,0,0,c.canvas.height/720,0,0);c.lineCap='round';c.lineJoin='round';rect(0,0,1280,720,'#fcfcf8');
 rect(0,0,1280,115,navy);
 c.save();c.beginPath();c.rect(0,0,1280,115);c.clip();
 for(let i=0;i<7;i++){c.beginPath();c.arc(724,-260,295+13*i,.48,2.5);c.strokeStyle='#255058';c.lineWidth=2;c.stroke()}c.restore();
 for(let i=0;i<3;i++)stroke('M'+(39+13*i)+' 72 l16 -33',i===2?gold:'#6bdec0',8);
 txt('Taipei Marathon',100,43,32,white,860);txt('半程馬拉松    /    '+p.date,101,82,17,'#bbe1d9',590);
 c.font='780 38px system-ui';c.fillStyle=white;c.textAlign='right';c.fillText(runner.name,runner.bib?845:985,56,410);
 if(runner.bib){rect(865,36,130,40,'#205059',18);txt('#'+runner.bib,930,56,22,'#cdf7e9',760,'center')}
 line(1020,30,1020,85,'#447177');txt('完賽時間',1234,31,17,gold,670,'right');txt(summary.finish,1236,75,43,white,820,'right');
 txt(hasHR?'配速與心率':'配速變化',45,163,30,navy,830);txt('100 公尺區間平均',48,201,16,muted,540);
 const left=88,right=1192,top=304;
 for(let i=0;i<=5;i++){
  const y=bottom-dy*i;
  line(left,y,right,y,i?'#d9e4e1':'#b5c6c5',i?1.2:1.7);
  txt(pace(minV+(5-i)*step),left-15,y,17,teal,640,'right');
  if(hasHR)txt(minH+i*hStep,right+15,y,17,'#ca394b',640);
 }
 const interval=D>30000?5:D>15000?2.5:D>7000?1:D>3000?.5:D/5000;
 for(let k=0;k*interval*1000<=D;k++){
  const km=+(k*interval).toFixed(2);
  const x=X(km*1000);if(km%5===0){c.setLineDash([3,6]);line(x,top,x,bottom,'#d2dedb');c.setLineDash([])}
  txt(km,x,557,17,muted,620,'center');
 }
 txt('km',1222,557,17,muted,650,'center');
 const grad=c.createLinearGradient(0,bottom,0,304);grad.addColorStop(0,'#e7a21a');grad.addColorStop(.43,'#66bf31');grad.addColorStop(1,'#009377');
 const under=c.createLinearGradient(0,304,0,bottom);under.addColorStop(0,'#6fce6b33');under.addColorStop(1,'#89d96802');
 const paths=[null,new Path2D(),new Path2D()];
 const area=new Path2D();
 for(const k of hasHR?[1,2]:[1]){
  let prev=null;
  for(const row of rows){
   if(row[k]==null){prev=null;continue}
   const x=X(row[0]),y=Y(k,row[k]);
   if(!prev)paths[k].moveTo(x,y);else{
    paths[k].lineTo(x,y);
    if(k===1){area.moveTo(prev.x,bottom);area.lineTo(prev.x,prev.y);area.lineTo(x,y);area.lineTo(x,bottom);area.closePath()}
   }
   prev={x,y};
  }
 }
 function plot(alpha){c.globalAlpha=alpha;c.fillStyle=under;c.fill(area);for(const k of [2,1]){
  c.lineWidth=k===1?10:11;c.strokeStyle='#ffffffbf';c.stroke(paths[k]);
  c.lineWidth=k===1?6:7;c.strokeStyle=k===1?grad:red;c.stroke(paths[k]);
 }c.globalAlpha=1}
 const x=X(m);plot(fade);c.save();c.beginPath();c.rect(0,0,x,570);c.clip();plot(1);c.restore();
 line(45,232,72,232,teal,5);txt('配速  mm:ss/km',83,232,16,teal,750);
 if(hasHR){line(1103,232,1130,232,red,6);txt('心率  bpm',1140,232,16,'#c33347',740)}
 const cx=414;
 c.setLineDash([4,5]);line(x,298,x,bottom,'#395960',1.7);c.setLineDash([]);
 for(let k=hasHR?2:1;k>=1;k--){if(val(k)==null)continue;const y=Y(k,val(k));dot(x,y,10,white);dot(x,y,7,k===1?teal:red);dot(x,y,2.5,white)}
 const w=hasHR?342:242,l=cx-w/2;
 rect(l,136,w,82,navy,14);
 txt((m/1000).toFixed(2)+' km',l+62,177,20,gold,740,'center');
 line(l+120,154,l+120,200,'#476873');
 txt('配速',l+182,158,15,'#83e6ba',670,'center');txt(pace(val(1))+(val(1)==null?'':'/km'),l+182,190,21,white,810,'center');
 if(hasHR){txt('心率 bpm',l+294,158,14,'#ff9fa3',670,'center');txt(val(2)==null?'—':Math.round(val(2)),l+294,191,25,white,810,'center')}
 // Keep peak labels above the trace and exchanges below it, even at the finish.
 const stamp=t=>new Date(t+28800000).toISOString().slice(11,19);
 const peaks=p.events.filter(e=>e.value!=null),passes=p.events.filter(e=>e.value==null);
 function slots(list,width){
  const desired=list.map(e=>X(e.m));
  // Share the offset between adjacent labels instead of pushing the entire queue right.
  for(let k=0;k<list.length*3;k++)for(let i=1;i<list.length;i++){
   const shift=Math.max(0,width-desired[i]+desired[i-1])/2;
   desired[i-1]-=shift;desired[i]+=shift;
  }
  let last=60-width/2;
  return list.map((e,i)=>{
   last=Math.min(1220-width*(list.length-i-.5),Math.max(last+width,desired[i]));
   return last;
  });
 }
 const peakX=slots(peaks,302),passX=slots(passes,Math.min(109,1160/Math.max(1,passes.length)));
 const label=e=>e.kind==='pace'?'最快配速  '+pace(e.value)+'/km':e.kind==='heart'?'最高心率  '+Math.round(e.value)+' bpm':e.kind==='dog'?'配速犬超越我':'我超越配速犬';
 const color=e=>({heart:'#c33450',pace:teal,dog:'#a84e0d',runner:'#225eaa'})[e.kind];
 const revealed=p.events.filter(e=>e.m<=m),latest=revealed.at(-1);
 if(latest){
  rect(620,136,588,82,'#edf3f0',14);
  rect(636,151,125,52,color(latest),11);
  txt(stamp(latest.time),698,177,22,white,760,'center');
  txt(label(latest),784,177,23,navy,810);
  txt((latest.m/1000).toFixed(2)+' km',1186,177,20,muted,700,'right');
 }
 peaks.forEach((e,i)=>{
  if(e.m>m)return;
  const u=X(e.m),v=Y(e.kind==='pace'?1:2,e.value),col=color(e),px=peakX[i];
  line(px,289,u,300,col,2);line(u,300,u,v,col,2);
  dot(u,v,10,white);dot(u,v,7,col);dot(u,v,3,white);
  rect(px-148,252,296,38,col,10);
  txt(label(e),px-134,271,17,white,780);
  txt(stamp(e.time),px+135,271,17,white,690,'right');
 });
 passes.forEach((e,i)=>{
  if(e.m>m)return;
  const u=X(e.m),col=color(e),px=passX[i];
  c.setLineDash([3,5]);line(u,304,u,bottom,col,1.5);c.setLineDash([]);
  dot(u,bottom,6,col);
  if(passes.length>11&&e!==latest)return;
  const anchor=passes.length>11?Math.max(110,Math.min(1170,u)):px;
  line(u,bottom,anchor,484,col,2);
  rect(anchor-50,483,100,54,col,9);
  txt(e.kind==='dog'?'配速犬超前':'跑者超前',anchor,498,16,white,760,'center');
  txt(stamp(e.time),anchor,522,17,white,720,'center');
 });
 rect(0,590,1280,130,'#eaf1ed');line(0,590,1280,590,'#c9dcd5');
 const stats=[['過線間里程',(D/1000).toFixed(2),'km'],['最快 100 m 配速',pace(p.fastest),'/km'],['平均配速',pace(p.average),'/km']];
 if(hasHR)stats.push(['平均心率',summary.hr.split(' ')[0],'bpm']);
 for(let i=0;i<stats.length;i++){
  const x=(hasHR?54:86)+i*(hasHR?313:407),col=i===3?red:teal;
  if(i)line(x-34,620,x-34,689,'#c7d8d2',1.5);
  c.save();c.translate(x,645);
  if(!i){stroke('M0 29 V-6 Q10 -11 18 -6 T35 -6 V12 Q26 17 18 12 T0 12',col,3)}
  if(i===1)stroke('M1 21 A18 18 0 1 1 34 21 M18 15 L27 3 M18 -5 v3 M6 3 l2 2',col,3.5);
  if(i===2)stroke('M18 -5 A16 16 0 1 1 17.9 -5 M13 -11 h10 M18 -10 v5 M18 11 l7 -6',col,3.3);
  if(i===3){c.fillStyle=col;c.fill(new Path2D('M18 28 C-16 5 5 -14 18 0 C31 -14 52 5 18 28'));stroke('M3 10 H12 L16 4 L20 16 L24 10 H34',white,2.5)}
  c.restore();
  txt(stats[i][0],x+60,632,17,muted,630);
  txt(stats[i][1],x+59,676,37,navy,810);
  txt(stats[i][2],x+68+c.measureText(stats[i][1]).width,681,19,muted,650);
 }
 c.restore();
}
return {prepare,draw,pace,cursor};
})();
