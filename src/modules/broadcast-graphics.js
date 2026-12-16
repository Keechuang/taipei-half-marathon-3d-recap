// Fixed 1280 × 720 title-safe layout shared by both video encoders.
globalThis.BroadcastGraphics = (() => {
  const navy='#112638', deep='#0b1d2b', slate='#244357', gold='#edc770';
  const white='#fffdf6', muted='#c6d6db', ivory='#f4f0e4';
  function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function type(c,value,x,y,size,color=white,weight=650,max=1200){
    c.fillStyle=color;c.font=weight+' '+size+'px system-ui,sans-serif';
    let str=String(value??'—');
    if(c.measureText(str).width>max){
      const chars=Array.from(str);
      while(chars.length&&c.measureText(chars.join('')+'…').width>max)chars.pop();
      str=chars.join('')+'…';
    }
    c.fillText(str,x,y);
  }
  function angle(c,x,y,w,h,color){
    c.fillStyle=color;c.beginPath();c.moveTo(x,y);c.lineTo(x+w+11,y);
    c.lineTo(x+w,y+h);c.lineTo(x,y+h);c.closePath();c.fill();
  }
  function masthead(c,title,detail){
    rect(c,32,25,305,30,navy);rect(c,32,25,5,30,gold);
    type(c,'Taipei Marathon',46,47,20,white,800);
    type(c,'半程馬拉松',222,46,15,gold,700);
    angle(c,32,57,294,42,ivory);type(c,title,46,87,26,navy,820,272);
    if(detail){
      const w=Math.min(322,Math.max(191,detail.length*17+26));
      angle(c,32,101,w,28,slate);type(c,detail,46,122,16,white,640,w-17);
    }
  }
  function raceClock(c,time,caption){
    rect(c,1018,25,230,75,navy);rect(c,1018,25,230,3,gold);
    type(c,'臺北時間',1031,49,15,gold);type(c,caption,1115,49,14,muted,600,121);
    type(c,time,1031,87,33,white,800);
  }
  function board(c,title,rows){
    if(!rows.length)return;
    const x=1018,y=107;
    rect(c,x,y,230,24,slate);type(c,title,x+10,y+18,15,white,700,210);
    rows.forEach((row,i)=>{
      const top=y+26+i*31;rect(c,x,top,230,29,navy);rect(c,x,top,4,29,row.color);
      type(c,row.prefix,x+11,top+21,16,gold,800,29);
      type(c,row.name,x+43,top+21,16,white,650,78);
      type(c,row.value,x+125,top+21,15,muted,650,101);
    });
  }
  function heartTrace(c,points,time){
    const x=1018,y=108,w=230,h=87;
    rect(c,x,y,w,h,navy);type(c,'近 20 秒心率',x+13,y+22,15,muted);
    const valid=points.filter(p=>p[4]>0);
    if(!valid.length)return;
    const lo=Math.min(...valid.map(p=>p[4]))-1,hi=Math.max(...valid.map(p=>p[4]))+1;
    const plotX=t=>x+13+(1-(time-t)/20000)*(w-26);
    const plotY=v=>y+72-(v-lo)/(hi-lo)*36;
    rect(c,x+13,y+73,w-26,1,slate);
    let last=null;
    c.beginPath();c.strokeStyle=gold;c.lineWidth=2.5;c.lineJoin='round';
    for(const p of points){
      if(!(p[4]>0)){last=null;continue}
      const a=plotX(p[0]),b=plotY(p[4]);
      if(!last||p[0]-last[0]>15000)c.moveTo(a,b);else c.lineTo(a,b);
      last=p;
    }
    c.stroke();
    for(const p of valid){
      c.fillStyle=p===last?white:gold;c.beginPath();c.arc(plotX(p[0]),plotY(p[4]),p===last?3.5:1.7,0,2*Math.PI);c.fill();
    }
  }
  function metric(c,x,label,value,width,gap){
    rect(c,x,621,1,37,'#4f6976');type(c,label,x+15,631,14,muted,600,width-20);
    type(c,value,x+15,656,22,white,750,width-20);
    if(Number.isFinite(gap)){
      const start=x+15,span=width-32,mid=start+span/2;
      rect(c,start,664,span,2,slate);rect(c,mid,661,1,7,muted);
      const pointer=mid+Math.max(-1,Math.min(1,gap/8))*span/2;
      rect(c,Math.min(mid,pointer),664,Math.abs(pointer-mid),2,gold);
      c.fillStyle=gold;c.beginPath();c.arc(pointer,665,3,0,Math.PI*2);c.fill();
    }
  }
  function lowerThird(c,runner,metrics,tag,slide){
    c.save();c.translate(-32*(1-slide),0);c.globalAlpha=.45+slide*.55;
    const w=metrics.reduce((sum,m)=>sum+m.width,0);
    angle(c,32,580,Math.min(850,Math.max(154,tag.length*19+28)),28,slate);
    type(c,tag,44,601,17,white,700,820);
    rect(c,32,611,314+w,60,navy);angle(c,32,611,297,60,ivory);
    rect(c,32,611,7,60,runner.color);
    c.drawImage(runner.badge,47,618,47,47);
    if(runner.bib){
      type(c,runner.name,103,638,24,navy,820,189);
      type(c,'號碼布 '+runner.bib,104,660,17,slate,750,188);
    }else type(c,runner.name,103,651,29,navy,820,188);
    let x=340;for(const m of metrics){metric(c,x,m.label,m.value,m.width,m.gap);x+=m.width}
    c.restore();
  }
  function finish(c,rows,time,slide){
    rect(c,0,0,1280,720,deep);
    // Repeated lane lines frame the results without competing with the names.
    c.strokeStyle='#1e3846';c.lineWidth=2;
    for(let i=0;i<6;i++){c.beginPath();c.moveTo(585+i*50,720);c.lineTo(1180+i*50,0);c.stroke()}
    masthead(c,'完賽排名','依起終點過線用時');raceClock(c,time,'賽後總結');
    const slot=102,top=158+(4-rows.length)*35;
    rows.forEach((r,i)=>{
      const y=top+i*slot,lead=r.rank==='1',accent=lead?gold:r.color;
      c.save();c.translate(-18*(1-slide),0);
      rect(c,32,y,1216,90,lead?'#f3e8c9':slate);rect(c,32,y,7,90,accent);
      const ink=lead?navy:white,secondary=lead?'#49606a':muted;
      type(c,r.rank?'名次':'未列名次',50,y+28,r.rank?15:12,secondary);
      type(c,r.rank||'—',50,y+70,36,ink,820);
      c.drawImage(r.badge,101,y+11,69,69);
      type(c,r.name,188,y+56,28,ink,800,217);
      const cols=[{x:431,label:r.rank?'過線用時':'紀錄用時',value:r.time},...r.stats.map((s,j)=>({...s,x:[727,894,1082][j]}))];
      for(const v of cols){
        type(c,v.label,v.x,y+31,15,secondary,650);
        type(c,v.value,v.x,y+62,v.x===431?27:22,ink,750,v.x===431?277:153);
      }
      c.restore();
    });
  }
  return {rect,type,masthead,raceClock,board,heartTrace,lowerThird,finish};
})();
