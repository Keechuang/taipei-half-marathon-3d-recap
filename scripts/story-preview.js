// 14 s portrait renderer for a recorded half marathon finish.
// storyPreview(index, minutes).frame(n) returns the 1080×1920 canvas at 30 fps.
function storyPreview(index,minutes){
 const r=runners[index],p=GoldenPacer.create(r,course,minutes),s=summarizeRunner(r);
 if((minutes&&!p)||!Number.isFinite(s.elapsed))throw Error('需要完整的起終點紀錄');
 if(p)GoldenPacer.attach(p,THREE);
 const end=r.finish.crossed,view=get3DView(),date=new Date(end+28800000).toISOString().slice(0,10).replaceAll('-','.');
 if(!view)throw Error('無法啟用 3D 畫面');
 if(p)p.state=p.at(end);
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
 const c=canvas.getContext('2d'),white='#fff8e9',gold='#ffcf68',mint='#b9ded6',navy='#0b303a';
 const box=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
 const circle=(x,y,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill()};
 const type=(v,x,y,size,col=white,weight=750,align='left',max=900)=>{
  c.textAlign=align;c.fillStyle=col;c.font=weight+' '+size+'px system-ui,sans-serif';c.fillText(v,x,y,max)
 };
 const bg=c.createLinearGradient(0,0,860,1920);
 bg.addColorStop(0,'#076968');bg.addColorStop(.6,'#103b40');bg.addColorStop(1,'#08272f');
 function camera(u,t){
  c.save();c.translate(540,1076+204*(1-u));c.scale(u,u);c.rotate(-.16*(1-u));
  const rect=(x,y,w,h,r,col)=>{c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
  c.shadowColor='#00192099';c.shadowBlur=20;c.shadowOffsetY=10;
  rect(-127,-71,254,160,26,navy);c.shadowColor='transparent';
  rect(-93,-86+10*Math.exp(-800*(t-6.47)**2),52,24,6,gold);
  rect(20,-98,77,40,9,navy);rect(-121,-65,242,47,15,white);
  circle(93,-41,10,t>6.26?'#fff':'#ff6247');
  for(const [rad,col] of [[71,gold],[62,navy],[48,'#477d83'],[39,'#1c4950'],[30,'#071f2e']])circle(0,6,rad,col);
  circle(-11,-9,11,white);circle(11,19,5,'#77c6cd');c.restore()
 }
 const still=document.createElement('canvas');still.width=still.height=800;
 let captured=false;
 function frame(n){
  const t=n/30,clamp=x=>Math.min(1,Math.max(0,x));
  const smooth=(a,b)=>{let u=clamp((t-a)/(b-a));return u*u*(3-2*u)};
  const reveal=(a,d,fn)=>{let u=smooth(a,a+d);if(!u)return;c.save();c.globalAlpha=u;c.translate(0,(1-u)*35);fn();c.restore()};
  const snap=6.5,print=smooth(snap,7.4),focus=smooth(3.7,4.25)*(1-smooth(snap,6.85));
  box(0,0,1080,1920,bg);
  c.strokeStyle='#ffffff18';c.lineWidth=4;
  for(let i=0;i<7;i++){
   c.beginPath();c.arc(-220,40,590+i*33+26*Math.sin(t*.8),0,Math.PI);c.stroke();
   c.beginPath();c.arc(1140,2110,380+i*37+25*Math.cos(t*.7),Math.PI,2*Math.PI);c.stroke()
  }
  type('Taipei Marathon',92,241,74,white,900,'left',690);type('半程馬拉松',988,238,34,gold,750,'right');
  if(t<snap||!captured){
   const shot=view.finishPhoto(index,p,{time:Math.min(t,snap)*.86,settle:smooth(0,4.9),soloLift:smooth(.25,2.1)});
   still.getContext('2d').drawImage(shot,0,0);captured=t>=snap;
  }
  c.save();c.translate(540,750+20*(1-smooth(0,.6)));c.rotate(-.027*print);
  const scale=1+.043*(1-print)+.019*Math.sin(Math.PI*smooth(6.5,7.25));c.scale(scale,scale);
  c.shadowColor='#00182077';c.shadowBlur=38;c.shadowOffsetY=20;
  box(-440,-456,880,912,white);c.shadowColor='transparent';
  c.drawImage(still,-418,-434,836,814);
  type('FINISHER    /    完賽紀念',-403,430,30,navy,820);type(date,403,430,30,navy,780,'right');
  if(focus){
   c.save();c.globalAlpha=focus;
   for(const x of [-1,1])for(const y of [-1,1]){
    const a=x*(382+28*(1-focus)),b=y*(372+28*(1-focus))-27;
    box(a,b,-x*64,-y*7,white);box(a,b,-x*7,-y*64,white)
   }
   c.restore()
  }
  c.restore();
  if(focus)camera(focus,t);
  const flash=smooth(6.45,6.5)*(1-smooth(6.5,6.78));
  if(flash){c.save();c.globalAlpha=flash;box(100,284,880,943,'white');c.restore()}
  reveal(.18,.55,()=>{type(r.name+(r.bib?'  #'+r.bib:''),94,1322,47,white,800,'left',610);
    type(t<7.5?'比賽用時':'完賽時間',985,1320,30,mint,680,'right')});
  const clockProgress=1-(1-clamp((t-.85)/6.65))**2;
  const count=GoldenPacer.hms(Math.floor(s.elapsed/1000*clockProgress)*1000);
  reveal(.6,.42,()=>{
   c.save();c.translate(540,1464);const pulse=1+.053*Math.sin(Math.PI*smooth(7.42,8.05));c.scale(pulse,pulse);
   type(t>=7.5?s.finish:count,0,0,166,t>7.44&&t<7.95?gold:white,870,'center',880);c.restore();
  });
  box(94,1508,892,5,'#ffffff28');box(94,1508,892*clockProgress,5,gold);
  reveal(1.35,.6,()=>type(p?'配速目標  '+GoldenPacer.hms(p.goal):'起跑  '+s.start,94,1582,38,gold,760,'left',425));
  reveal(7.72,.6,()=>type(p?GoldenPacer.caption(p.state):'衝線  '+s.end,986,1582,38,gold,760,'right',446));
  reveal(8.4,.55,()=>type('過線間里程  '+s.distance,94,1660,34,mint,680,'left',430));
  reveal(8.83,.55,()=>type('平均配速  '+s.pace,986,1660,34,mint,680,'right',430));
  for(let i=0;i<74;i++){
   const u=(t-7.45-i%9*.047)/3.2;if(u<0||u>1)continue;
   const side=i%2?1:-1;
   c.save();c.globalAlpha=(1-u*u)*.94;
   c.translate(540+side*(520-315*Math.sin(Math.PI*u)*(i%7)/7),1190-((i*113)%750+310)*4*u*(1-u)+460*u);
   c.rotate(i+u*14);box(-6,-12,12*Math.cos(i+u*10),25,[gold,white,'#ff8769','#81deca'][i%4]);c.restore()
  }
  return canvas;
 }
 return {canvas,frame,dispose:()=>p?.dispose(),summary:s}
}
