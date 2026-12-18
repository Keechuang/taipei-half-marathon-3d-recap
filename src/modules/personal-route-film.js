// Intro and closing cards for the personal film. Graphics use the same 1280×720
// design space as the broadcast package; positions come from the athlete's GPS.
globalThis.PersonalRouteFilm = (() => {
  'use strict';
  const W=1280,H=720, zoomTiles=16384;
  const map={x:32,y:121,w:805,h:524};
  const ink='#102b37',paper='#f6f2e6',gold='#edc770',muted='#bfced0';

  function mercator(lat,lon){
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
    const clamped=Math.max(-85.0511,Math.min(85.0511,lat));
    return [(lon+180)/360*zoomTiles,(1-Math.asinh(Math.tan(clamped*Math.PI/180))/Math.PI)*zoomTiles/2];
  }
  function km(metres,relative=false){
    if(!Number.isFinite(metres))return '—';
    if(relative&&metres>0&&metres<5)return '< 0.01 km';
    return (Math.round(metres/10)/100).toFixed(2)+' km';
  }
  function clock(ms){
    return Number.isFinite(ms)?new Date(ms+28800000).toISOString().slice(11,19):'—';
  }
  function text(c,str,x,y,size,color,weight=650,max=1000){
    c.fillStyle=color;c.font=weight+' '+size+'px system-ui,sans-serif';
    const value=String(str??'—');
    if(c.measureText(value).width<=max){c.fillText(value,x,y);return}
    const chars=Array.from(value);
    while(chars.length&&c.measureText(chars.join('')+'…').width>max)chars.pop();
    c.fillText(chars.join('')+'…',x,y);
  }
  function box(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function dot(c,x,y,r,fill,stroke){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke()}
  }
  function boundsOf(points){
    const bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [x,y] of points){
      bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);
      bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);
    }
    return bounds;
  }
  function nearCourse(x,y,course){
    for(let i=1;i<course.length;i++){
      const a=course[i-1],b=course[i],dx=b[0]-a[0],dy=b[1]-a[1];
      const len=dx*dx+dy*dy;
      const f=len?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/len)):0;
      if(Math.hypot(x-a[0]-f*dx,y-a[1]-f*dy)<.12)return true;
    }
    return false;
  }
  function prepare(runner={},summary={},contextData={}){
    const raw=runner.points??[],course=(contextData.route??[]).map(v=>mercator(v?.[0],v?.[1])).filter(Boolean);
    const track=[];
    let broken=true;
    for(const point of raw){
      const pos=mercator(point?.[1],point?.[2]),time=point?.[0];
      if(!Number.isFinite(time)||!pos){broken=true;continue}
      const previous=track.at(-1);
      if(previous&&time<=previous.t){broken=true;continue}
      // Keep ±180° tracks local; the Taipei basemap is used only at its own bounds.
      if(previous)pos[0]+=zoomTiles*Math.round((previous.x-pos[0])/zoomTiles);
      const dt=previous?(time-previous.t)/1000:0;
      const metresPerTile=40075016.686/zoomTiles*Math.cos(point[1]*Math.PI/180);
      const metres=previous?Math.hypot(pos[0]-previous.x,pos[1]-previous.y)*metresPerTile:0;
      track.push({x:pos[0],y:pos[1],t:time,distance:Number.isFinite(point[3])&&point[3]>=0?point[3]:null,move:broken||!previous||dt>15||metres>12*dt+3});
      broken=false;
    }
    let hits=0,probes=0;
    const stride=Math.max(1,Math.floor(track.length/18));
    for(let i=0;i<track.length;i+=stride){
      probes++;if(nearCourse(track[i].x,track[i].y,course))hits++;
    }
    const showCourse=course.length>=2&&probes>0&&hits/probes>=.6;
    const world=track.map(p=>[p.x,p.y]);
    if(showCourse)for(const p of course)world.push(p);
    const [left,top,right,bottom]=contextData.viewport??(world.length?boundsOf(world):[0,0,1,1]);
    const scale=Math.min((map.w-106)/Math.max(.32,right-left),(map.h-126)/Math.max(.32,bottom-top));
    function project(x,y){return [map.x+map.w/2+(x-(left+right)/2)*scale,map.y+map.h/2+(y-(top+bottom)/2)*scale]}
    // Cache one screen-space path. Within a continuous run, sub-pixel samples
    // are redundant for the static path; all timestamps survive for the marker.
    const vertices=[];
    let lastVertex;
    for(let i=0;i<track.length;i++){
      const p=track[i];[p.x,p.y]=project(p.x,p.y);
      if(!lastVertex||p.move||i===track.length-1||track[i+1]?.move||Math.hypot(p.x-lastVertex.x,p.y-lastVertex.y)>=1.1){
        vertices.push(p);lastVertex=p;
      }
    }
    let imageRect=null;
    const bounds=contextData.bounds;
    if(bounds?.length===4&&bounds.every(Number.isFinite)&&bounds[0]<right&&bounds[2]>left&&bounds[1]<bottom&&bounds[3]>top){
      const [x,y]=project(bounds[0],bounds[1]);
      imageRect=[x,y,(bounds[2]-bounds[0])*scale,(bounds[3]-bounds[1])*scale];
    }
    const samples=runner.samples??raw;
    return {
      events:(contextData.events??[]).flatMap(e=>{
        if(!track.length||e.time<track[0].t||e.time>track.at(-1).t)return [];
        const point=cursorAt(track,e.time);
        return point.gap?[]:[{...e,point}];
      }),
      credit:(contextData.reference?'Rayvik · ':'')+'© OpenStreetMap contributors · OpenFreeMap',
      project,track,vertices,course:showCourse?course.map(p=>project(...p)):[],imageRect,basemap:contextData.basemap,
      badge:contextData.badge,color:contextData.color??'#007470',name:String(runner.name??'跑者'),
      bib:[runner.bib,runner.bibNumber].find(s=>typeof s==='string'&&/^\d{5}$/.test(s)),
      firstSample:samples[0]?.[0],lastSample:samples.at(-1)?.[0],
      startCross:runner.startPass?.crossed,finishCross:runner.finish?.crossed,summary
    };
  }

  function cursorAt(track,time){
    if(!track.length)return null;
    let lo=0,hi=track.length;
    while(lo<hi){const m=(lo+hi)>>>1;if(track[m].t<=time)lo=m+1;else hi=m}
    const p=track[Math.max(0,lo-1)],next=track[lo];
    if(!next||next.move||p.t>=time)return {...p,gap:!!next&&time>p.t&&next.move};
    const f=(time-p.t)/(next.t-p.t);
    return {x:p.x+(next.x-p.x)*f,y:p.y+(next.y-p.y)*f,t:time,distance:p.distance!=null&&next.distance>=p.distance&&next.distance!=null?p.distance+(next.distance-p.distance)*f:p.distance,move:false};
  }
  function mapLabel(c,label,p,preferRight){
    c.font='700 15px system-ui';const w=c.measureText(label).width+13;
    const x=Math.max(map.x+4,Math.min(map.x+map.w-w-4,preferRight?p[0]+7:p[0]-w-7));
    const y=Math.max(map.y+22,Math.min(map.y+map.h-6,p[1]+6));
    box(c,x,y-18,w,22,'#faf7eede');text(c,label,x+6,y-2,15,ink,700);
  }
  const cueColors={speed:'#ffce62',heart:'#ff8490',pass:'#58ded2',site:'#a5cfff'};
  function drawCues(c,p,time){
    const used=[[map.x+10,map.y+9,160,40],[map.x+8,map.y+map.h-48,250,48]];
    for(const [i,e] of p.events.entries()){
      if(e.time>time)break;
      const {x,y}=e.point,color=cueColors[e.kind];
      const title=Array.from(e.label).length>14?Array.from(e.label).slice(0,13).join('')+'…':e.label;
      c.font='750 17px system-ui';
      const w=Math.ceil(c.measureText(title).width)+47;
      const options=[];
      for(const dy of [-54,22,-94,62])for(const dx of [-w/2,12,-w-12]){
        const l=Math.round(Math.max(map.x+6,Math.min(map.x+map.w-w-6,x+dx))),top=Math.round(y+dy);
        if(top<map.y+6||top+32>map.y+map.h-6)continue;
        const overlaps=used.filter(([a,b,u,v])=>l<a+u+5&&l+w+5>a&&top<b+v+5&&top+37>b).length;
        options.push({l,top,overlaps});
      }
      const best=options.sort((a,b)=>a.overlaps-b.overlaps)[0];
      if(!best)continue;
      const {l,top}=best;
      used.push([l,top,w,32]);
      c.strokeStyle=ink;c.lineWidth=2;c.beginPath();c.moveTo(x,y);c.lineTo(Math.max(l+10,Math.min(l+w-10,x)),top+16);c.stroke();
      dot(c,x,y,6,color,ink);
      box(c,l,top,w,32,ink);box(c,l+3,top+3,26,26,color);
      text(c,i+1,l+11,top+22,16,ink,850);text(c,title,l+36,top+22,17,paper,750,w-41);
    }
  }
  function cuePanel(c,p,t,pct,x,y){
    text(c,'累計里程',x+22,y+156,17,muted);
    text(c,km(cursorAt(p.track,t)?.distance),x+141,y+159,30,paper,800,232);
    box(c,x+22,y+180,346,4,'#41606a');box(c,x+22,y+180,346*pct,4,gold);
    text(c,'關鍵時刻',x+22,y+222,20,gold,800);
    text(c,clock(p.firstSample)+' — '+clock(p.lastSample),x+177,y+221,16,muted,650,196);
    const count=p.events.filter(e=>e.time<=t).length;
    for(let i=0;i<count;i++){
      const e=p.events[i],top=y+237+i*46;
      if(i===count-1)box(c,x+12,top,366,42,'#30545d');
      box(c,x+22,top+8,26,26,cueColors[e.kind]);text(c,i+1,x+30,top+27,16,ink,850);
      text(c,clock(e.time),x+58,top+27,17,muted,700,85);
      text(c,e.label,x+147,top+28,18,paper,750,e.value?98:220);
      if(e.value)text(c,e.value,x+245,top+28,18,cueColors[e.kind],750,130);
    }
  }
  function pacerPin(c,p,view={dx:0,dy:0,scale:1}){
    const pacer=p.pacer;
    if(!pacer?.state)return;
    const {lat,lon}=pacer.state.point;
    const [u,v]=p.project(...mercator(lat,lon));
    const x=view.dx+u*view.scale,y=view.dy+v*view.scale;
    if(x<map.x||x>map.x+map.w||y<map.y||y>map.y+map.h)return;
    const a=Math.max(map.x+34,Math.min(map.x+map.w-34,x+(pacer.state.done?86:34)));
    const b=y+67<map.y+map.h?y+37:y-40;
    c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle='#14675d';c.lineWidth=3;c.stroke();
    dot(c,x,y,6,'#f6b24c',ink);dot(c,a,b,25,'#fff5dd','#14675d');
    c.drawImage(pacer.sprite(pacer.frame,!pacer.state.done&&!pacer.state.waiting),a-27,b-27,54,54);
  }
  function renderMap(c,p,time,outro){
    c.save();c.beginPath();c.rect(map.x,map.y,map.w,map.h);c.clip();
    box(c,map.x,map.y,map.w,map.h,'#dde6dd');
    const img=p.basemap;
    const useMap=img&&p.imageRect&&(img.naturalWidth||img.width)&&img.complete!==false;
    if(useMap){
      c.drawImage(img,...p.imageRect);box(c,map.x,map.y,map.w,map.h,'#f6f2e450');
    }
    c.lineCap='round';c.lineJoin='round';
    if(p.course.length){
      c.beginPath();p.course.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      c.setLineDash([6,6]);c.strokeStyle='#53696c';c.lineWidth=2;c.stroke();c.setLineDash([]);
    }
    const cursor=cursorAt(p.track,time);
    if(cursor){
      // Reuse vertices, drawing separate subpaths on each side of GPS gaps.
      c.beginPath();
      for(const v of p.vertices){
        if(v.t>time)break;
        if(v.move)c.moveTo(v.x,v.y);else c.lineTo(v.x,v.y);
      }
      c.lineTo(cursor.x,cursor.y);
      c.strokeStyle='#fffaf0';c.lineWidth=7;c.stroke();
      c.strokeStyle=p.color;c.lineWidth=4;c.stroke();
      if(p.course.length){
        const first=p.course[0],last=p.course.at(-1);
        for(const pt of [first,last])dot(c,pt[0],pt[1],3,ink);
        if(outro||!p.events.length)mapLabel(c,'賽道起點',first,true);
        mapLabel(c,'賽道終點',last,false);
      }
      if(!outro)drawCues(c,p,time);
      pacerPin(c,p);
      dot(c,cursor.x,cursor.y,10,'#fffbef',p.color);dot(c,cursor.x,cursor.y,5,p.color);
    }else{
      text(c,'缺少可用定位',map.x+36,map.y+map.h/2,22,ink);
    }
    box(c,map.x+16,map.y+17,143,27,'#102b37ed');
    text(c,outro?'個人軌跡':'個人路線預覽',map.x+26,map.y+36,15,'#fff');
    if(cursor){
      const caption=outro?'末筆定位':cursor.gap?'定位中斷 · 上次定位':'軌跡時間';
      const label=caption+'  '+clock(cursor.t);
      c.font='700 17px system-ui';const size=c.measureText(label).width+34;
      box(c,map.x+16,map.y+map.h-43,size,28,'#102b37ee');
      dot(c,map.x+27,map.y+map.h-29,3,gold);
      text(c,label,map.x+37,map.y+map.h-22,17,'#fff');
    }
    if(p.course.length)text(c,'虛線　參考賽道',map.x+map.w-142,map.y+map.h-20,14,ink);
    c.restore();
  }
  // Compose a fresh story from the portrait, leaving room for the viewer's controls.
  function story(p){
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
    const c=canvas.getContext('2d'),s=p.summary;
    const date=new Date(p.finishCross+28800000).toISOString().slice(0,10).replaceAll('-','.');
    const bg=c.createLinearGradient(0,0,860,1920);
    bg.addColorStop(0,'#076968');bg.addColorStop(.6,'#103b40');bg.addColorStop(1,'#08272f');
    box(c,0,0,1080,1920,bg);
    c.save();c.strokeStyle='#ffffff18';c.lineWidth=4;
    for(let i=0;i<7;i++){
      c.beginPath();c.arc(-220,40,590+i*33,0,Math.PI);c.stroke();
      c.beginPath();c.arc(1140,2110,380+i*37,Math.PI,2*Math.PI);c.stroke();
    }
    c.restore();
    text(c,'Taipei Marathon',92,241,74,paper,900,690);
    c.textAlign='right';text(c,'半程馬拉松',988,238,34,gold,740);c.textAlign='left';
    c.save();c.translate(540,750);c.rotate(-.027);
    c.shadowColor='#00182077';c.shadowBlur=38;c.shadowOffsetY=20;
    box(c,-440,-456,880,912,paper);c.shadowColor='transparent';
    if(p.photo)c.drawImage(p.portrait,-418,-434,836,814);
    else{
      box(c,-418,-434,836,814,'#b2a499');
      c.drawImage(p.portrait,-235,-434,470,814);
    }
    text(c,'FINISHER    /    完賽紀念',-403,430,30,ink,820);
    c.textAlign='right';text(c,date,403,430,30,ink,780);c.restore();
    text(c,p.name+(p.bib?'   #'+p.bib:''),94,1300,48,paper,820,620);
    c.textAlign='right';text(c,'完賽時間',984,1298,30,muted,680);c.textAlign='left';
    text(c,s.finish,84,1452,154,paper,870,902);
    box(c,94,1497,892,2,'#ffffff55');
    if(p.pacer){
      text(c,'配速目標  '+GoldenPacer.hms(p.pacer.goal),94,1564,38,gold,760,420);
      c.textAlign='right';text(c,GoldenPacer.caption(p.pacer.state),986,1564,38,gold,760,440);c.textAlign='left';
    }
    text(c,'過線間里程  '+s.distance,94,1643,34,muted,680,430);
    c.textAlign='right';text(c,'平均配速  '+s.pace,986,1643,34,muted,680,430);
    return canvas;
  }
  function finishMetrics(s,compact){
    const items=[['過線間里程',s.distance],['平均配速',s.pace.replace(/^(\d):/,'0$1:').replace(' /km','/km')]];
    if(s.hr!=='—')items.push(['平均心率',s.hr]);
    return items.map(([key,value],i)=>[48+i*(compact?211:275)*(items.length===2?1.4:1),key,value]);
  }
  function souvenir(c,p,beat){
    const s=p.summary;
    box(c,0,0,W,H,'#102e34');box(c,0,0,W,7,gold);
    text(c,'TAIPEI MARATHON    /    半程馬拉松',48,65,21,gold,780);
    text(c,p.name,48,152,56,paper,800,430);
    if(p.bib)text(c,'#'+p.bib,482,148,26,gold);
    text(c,'完賽時間',48,216,22,muted);
    text(c,s.finish,44,299,84,paper,840);
    box(c,48,333,559,109,'#19464a');box(c,48,333,5,109,gold);
    text(c,'黃金獵犬配速員  /  目標時間',70,369,18,muted);
    text(c,GoldenPacer.hms(p.pacer.goal),68,419,38,paper,790);
    text(c,GoldenPacer.caption(p.pacer.state),303,416,26,gold,740,284);
    finishMetrics(s,true).forEach(([x,label,v])=>{
      text(c,label,x,505,19,muted);text(c,v,x,549,27,paper,760,180);
    });
    box(c,48,588,559,2,'#426366');
    text(c,'起點過線  '+s.start+'      /      終點過線  '+s.end,48,643,21,muted);
    c.save();c.translate(946,362);c.rotate(.026*beat.print);
    const scale=1-.055*beat.print;c.scale(scale,scale);
    box(c,-302,-327,604,654,paper);c.drawImage(p.portrait,-288,-313,576,576);
    text(c,'FINISHER   /   完賽紀念',-273,304,23,ink,820);
    const date=new Date(p.finishCross+28800000).toISOString().slice(0,10).replaceAll('-','.');
    text(c,date,133,304,23,ink,720);
    if(beat.camera>0){
      c.save();c.globalAlpha=beat.camera;
      for(const sx of [-1,1])for(const sy of [-1,1]){
        const x=sx*265,y=-25+sy*264;
        box(c,x,y,-sx*39,-sy*4,'#fff');box(c,x,y,-sx*4,-sy*39,'#fff');
      }
      c.translate(38,268+60*(1-beat.camera));c.scale(beat.camera,beat.camera);
      const round=(x,y,w,h,r,color)=>{c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
      round(-34,-47,30,19,5,gold);round(6,-52,36,23,6,ink);
      round(-61,-38,122,80,13,ink);round(-56,-33,112,21,8,'#dfdfcf');
      dot(c,0,2,33,gold);dot(c,0,2,28,ink);dot(c,0,2,21,'#317477');dot(c,0,2,14,'#091f30');dot(c,-6,-5,5,paper);
      dot(c,43,-23,5,'#f75d40');c.restore();
    }
    if(beat.flash){c.globalAlpha=beat.flash;box(c,-288,-313,576,576,'#fff')}
    c.restore();
  }
  function draw(c,p,phase,progress){
    const outro=phase==='outro',pct=Math.max(0,Math.min(1,(Number(progress)||0)/(phase==='intro' && p.events.length ? 0.90 : 1)));
    const first=p.track[0],last=p.track.at(-1);
    const t=first&&last?(outro?last.t:first.t+(last.t-first.t)*pct):null;
    const s=p.summary,complete=Number.isFinite(s.elapsed);
    c.save();
    c.scale(c.canvas.width/W,c.canvas.height/H);c.textBaseline='alphabetic';c.textAlign='left';
    if(outro && Number.isFinite(p.finishCross) && p.portrait){
      if(p.photo&&p.pacer){souvenir(c,p,p.photo);c.restore();return}
      box(c,0,0,W,H,'#132f33');box(c,0,0,864,7,gold);
      c.drawImage(p.portrait,864,0,416,720);
      text(c,'TAIPEI MARATHON    /    半程馬拉松',48,69,20,gold);
      text(c,p.name,48,161,59,paper,800,765);
      if(p.bib)text(c,'號碼布 '+p.bib,48,211,28,paper);
      text(c,complete?'完賽時間':'紀錄用時',48,263,20,muted);
      text(c,complete?s.finish:s.recorded,48,340,76,paper,800,760);
      box(c,48,381,768,2,'#45616a');
      finishMetrics(s,false).forEach(([x,key,value])=>{
        text(c,key,x,427,20,muted);text(c,value,x,470,29,paper,750,247);
      });
      text(c,'起點過線　'+s.start+'　 /　 終點過線　'+s.end,48,539,22,muted);
      c.restore();return;
    }
    box(c,0,0,W,H,ink);box(c,32,28,5,68,gold);
    text(c,'Taipei Marathon',49,64,35,'#fff',820);text(c,'半程馬拉松',51,91,18,gold);
    text(c,outro?'個人成績':'個人精華回顧',855,67,31,paper,760);
    renderMap(c,p,t,outro);
    const x=858,y=121;
    box(c,x,y,390,524,'#1b3b46');box(c,x,y,390,4,p.color);
    if(p.badge&&(p.badge.naturalWidth||p.badge.width))c.drawImage(p.badge,x+18,y+24,72,72);
    const nx=x+(p.badge?103:24);
    text(c,p.name,nx,y+62,31,paper,800,x+374-nx);
    if(p.bib)text(c,'號碼布　'+p.bib,nx,y+89,18,gold);
    box(c,x+21,y+116,348,1,'#45616a');
    if(outro){
      const rows=[[complete?'完賽時間':'紀錄用時',complete?s.finish:s.recorded],['里程',s.distance],['平均配速',s.pace],['平均心率',s.hr]];
      rows.forEach(([label,value],i)=>{
        const top=y+153+i*58;text(c,label,x+23,top,16,muted);
        text(c,value,x+130,top+2,24,paper,760,241);
      });
      text(c,s.status??(complete?'已完賽':'過線資料不足'),x+23,y+403,23,gold,760,345);
      if(Number.isFinite(p.finishCross))text(c,'終點過線　'+clock(p.finishCross),x+23,y+445,18,paper);
      text(c,'紀錄結束　'+clock(p.lastSample),x+23,y+478,18,paper);
    }else if(p.events.length){
      cuePanel(c,p,t,pct,x,y);
    }else{
      text(c,'活動紀錄',x+23,y+164,17,muted);
      text(c,clock(p.firstSample)+' — '+clock(p.lastSample),x+23,y+202,25,paper,760,348);
      const metres=cursorAt(p.track,t)?.distance;
      text(c,'累計里程',x+23,y+266,17,muted);
      text(c,km(metres),x+23,y+322,43,paper,800,349);
      text(c,'實錄軌跡',x+23,y+399,17,muted);
      box(c,x+23,y+422,345,4,'#41606a');box(c,x+23,y+422,345*pct,4,gold);
    }
    text(c,'臺北時間 UTC+8',32,691,16,muted);
    if(p.imageRect&&p.basemap)text(c,p.credit,843,691,13,muted,550,414);
    c.restore();
  }
  // Anchor the opening view just west of the gate. Compute it from the current
  // frame so seeking to a crossing matches continuous playback and export.
  function launchCamera(athletes,positions,launch,progress){
    const leader=athletes[launch.owner];
    const gate=cursorAt(leader.track,leader.startCross);
    const centerX=map.x+map.w/2,centerY=map.y+map.h/2;
    const fraction=(launch.index+progress)/launch.count;
    const closeZoom=11-5*fraction;
    const west=gate.x-map.w*.28/closeZoom;
    const [left,top,right,bottom]=boundsOf([[gate.x,gate.y],...positions.filter(Boolean).map(p=>[p.x,p.y])]);
    const zoom=Math.min(closeZoom,(map.w-150)/Math.max(1,right-left),(map.h-190)/Math.max(1,bottom-top));
    const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    const x=clamp(west,right-(map.w/2-75)/zoom,left+(map.w/2-75)/zoom);
    const y=clamp(gate.y,bottom-(map.h/2-95)/zoom,top+(map.h/2-95)/zoom);
    // Ease out across the last crossing, reaching the exact full-course transform.
    const t=clamp((fraction-.68)/.30,0,1);
    const weight=1-t*t*(3-2*t);
    return {scale:1+(zoom-1)*weight,dx:(centerX-x*zoom)*weight,dy:(centerY-y*zoom)*weight};
  }

  function drawMarkers(c,athletes,positions,view,vertical=false){
    const labels=[];
    positions.forEach((point,i)=>{
      if(!point)return;
      const runner=athletes[i],x=point.x*view.scale+view.dx,y=point.y*view.scale+view.dy;
      c.font='750 18px system-ui';
      const width=52+Math.min(115,c.measureText(runner.name).width);
      const offset=vertical?(i===0?1:-1)*(width/2+40):0;
      const left=Math.max(map.x+5,Math.min(x+offset-width/2,map.x+map.w-width-5));
      const row=i%2;
      const cy=Math.max(map.y+26,Math.min(map.y+map.h-26,y+(vertical?0:row?60:-60)));
      labels.push({x,y,left,cy,width,runner,row});
    });
    // Each row contains at most two of the four runners. Fan labels sideways
    // as the map recedes, keeping every connector on the original GPS point.
    for(const row of [0,1]){
      const [a,b]=labels.filter(l=>l.row===row).sort((a,b)=>a.x-b.x);
      if(!b)continue;
      const overlap=a.left+a.width+12-b.left;
      if(overlap<=0)continue;
      a.left=Math.max(map.x+5,Math.min(a.left-overlap/2,map.x+map.w-5-b.width-12-a.width));
      b.left=a.left+a.width+12;
    }
    for(const {x,y,left,cy,width,runner} of labels){
      c.beginPath();c.moveTo(x,y);c.lineTo(left+width/2,cy);c.strokeStyle=runner.color;c.lineWidth=2;c.stroke();
      dot(c,x,y,6,runner.color,'white');
    }
    for(const {left,cy,width,runner} of labels){
      c.fillStyle=runner.color;c.beginPath();c.roundRect(left,cy-21,width,42,21);c.fill();
      if(runner.badge)c.drawImage(runner.badge,left+3,cy-18,36,36);
      text(c,runner.name,left+42,cy+6,18,'white',750,width-50);
    }
  }

  function duelCamera(positions,duel,progress){
    const [a,b]=positions;
    if(!a||!b)return {scale:1,dx:0,dy:0};
    const ease=progress*progress*(3-2*progress);
    const focus=duel.approach?ease:1;
    const zoom=Math.min(duel.approach?22:22-3*ease,
      (map.w-180)/Math.max(1,Math.abs(a.x-b.x)),(map.h-190)/Math.max(1,Math.abs(a.y-b.y)));
    return {scale:1+(zoom-1)*focus,
      dx:(map.x+map.w/2-zoom*(a.x+b.x)/2)*focus,
      dy:(map.y+map.h/2-zoom*(a.y+b.y)/2)*focus};
  }
  function drawSeparation(c,pair,duel){
    const gap=duel.gap;
    box(c,855,380,391,228,'#203f4b');
    text(c,'沿跑進方向估算',878,419,18,muted);
    if(!Number.isFinite(gap)){text(c,'定位不足',878,480,28,paper);return}
    const distance=Math.abs(gap);
    const leader=gap>=0?pair[0]:pair[1],behind=gap>=0?pair[1]:pair[0];
    text(c,distance<.5?'並肩':leader.name+' 領先 '+behind.name,878,464,28,paper,800,340);
    text(c,km(distance,true),878,530,50,gold,800,346);
    const span=duel.span;
    box(c,882,559,326,4,'#57727a');
    box(c,882,559,326*Math.min(1,distance/span),4,gold);
    dot(c,882,561,7,behind.color,'white');
    dot(c,882+326*Math.min(1,distance/span),561,7,leader.color,'white');
    text(c,km(0),877,592,15,muted);text(c,km(span),1136,592,15,muted);
  }
  function bridgeCamera(track,bridge,progress){
    const entry=cursorAt(track,bridge.entry),exit=cursorAt(track,bridge.exit);
    const focus=bridge.approach?progress:1-progress;
    const ease=focus*focus*(3-2*focus);
    const scale=1+ease*Math.min(15,400/Math.max(1,Math.abs(exit.x-entry.x)),245/Math.max(1,Math.abs(exit.y-entry.y)));
    const x=(entry.x+exit.x)/2,y=(entry.y+exit.y)/2;
    return {scale,dx:(map.x+map.w/2-x)*ease-(scale-1)*x,dy:(map.y+map.h/2-y)*ease-(scale-1)*y};
  }
  function bridgePanel(c,runner,bridge,position){
    const gate=cursorAt(runner.track,bridge.approach?bridge.entry:bridge.exit);
    box(c,855,254,391,266,'#203f4b');
    const station=bridge.stationTime!=null;
    text(c,bridge.finish?'距離終點':station?(bridge.approach?'距補給站':'離站後已跑'):(bridge.approach?'距離上橋':'下橋後已跑'),878,298,22,muted);
    const metres=gate.distance!=null&&position?.distance!=null?Math.abs(gate.distance-position.distance):null;
    text(c,km(metres,true),878,372,54,gold,800,345);
    box(c,878,396,345,1,'#47626c');
    if(bridge.finish){
      text(c,'終點',878,441,20,muted);text(c,'南京東路四段',1000,441,24,paper);
      text(c,km(21097.5),878,489,25,gold,800);
      text(c,'剩餘距離依過線位置與軌跡估算',857,558,17,muted);
      return;
    }
    if(station){
      text(c,'通過時間',878,441,20,muted);text(c,clock(bridge.stationTime),1050,441,25,paper);
      text(c,'樂群一路 · 志工遞水與加油團',878,488,22,paper);
      return;
    }
    text(c,'上橋時間',878,441,20,muted);text(c,clock(bridge.entry),1050,441,25,paper);
    text(c,'下橋時間',878,488,20,muted);text(c,clock(bridge.exit),1050,488,25,paper);
    text(c,'橋段依軌跡定位估算',857,558,17,muted);
  }
  function drawField(c,athletes,time,title,launch=null,progress=0,duel=null,bridge=null){
    c.save();box(c,0,0,W,H,ink);
    text(c,'Taipei Marathon',32,65,38,paper,800);text(c,'半程馬拉松',34,97,17,gold);
    text(c,title,855,70,32,paper,800,390);
    if(launch)text(c,'實際過線時間',855,103,18,gold);
    const first=athletes[0];
    const positions=athletes.map(p=>time<p.track[0]?.t||launch&&time<p.startCross?null:cursorAt(p.track,time));
    const view=bridge?bridgeCamera(first.track,bridge,progress):duel?duelCamera(positions,duel,progress):launch?launchCamera(athletes,positions,launch,progress):{scale:1,dx:0,dy:0};
    c.save();c.beginPath();c.rect(map.x,map.y,map.w,map.h);c.clip();
    box(c,map.x,map.y,map.w,map.h,'#dde6dd');
    c.save();c.translate(view.dx,view.dy);c.scale(view.scale,view.scale);
    if(first.imageRect&&first.basemap?.naturalWidth)c.drawImage(first.basemap,...first.imageRect);
    box(c,(map.x-view.dx)/view.scale,(map.y-view.dy)/view.scale,map.w/view.scale,map.h/view.scale,'#f6f2e450');
    if((launch||duel||bridge)&&first.course.length){
      c.beginPath();
      first.course.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      c.setLineDash([6/view.scale,6/view.scale]);c.strokeStyle='#53696c';c.lineWidth=2/view.scale;c.stroke();c.setLineDash([]);
    }
    athletes.forEach((p,i)=>{
      const at=positions[i];if(!at)return;
      c.beginPath();
      for(const v of p.vertices){if(v.t>time)break;if(v.move)c.moveTo(v.x,v.y);else c.lineTo(v.x,v.y)}
      c.lineTo(at.x,at.y);c.lineWidth=4/view.scale;c.strokeStyle=p.color;c.stroke();
    });
    c.restore();
    if(bridge){
      c.beginPath();
      for(const v of first.track){
        if(v.t<bridge.entry)continue;
        if(v.t>bridge.exit)break;
        c.lineTo(view.dx+v.x*view.scale,view.dy+v.y*view.scale);
      }
      c.lineCap='round';c.strokeStyle=ink;c.lineWidth=9;c.stroke();
      c.strokeStyle=gold;c.lineWidth=5;c.stroke();
      if(bridge.finish){
        const point=cursorAt(first.track,bridge.entry);
        const x=view.dx+point.x*view.scale,y=view.dy+point.y*view.scale;
        box(c,x-2,y-32,4,34,ink);
        for(let i=0;i<5;i++)for(let j=0;j<3;j++)box(c,x-32+i*6,y-32+j*6,6,6,(i+j)%2?paper:ink);
        box(c,x-44,y+12,88,30,ink);text(c,'FINISH',x-33,y+34,18,gold,800);
      }else if(bridge.stationTime!=null){
        const point=cursorAt(first.track,bridge.stationTime);
        const x=view.dx+point.x*view.scale,y=view.dy+point.y*view.scale;
        c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fillStyle=gold;c.fill();c.strokeStyle=ink;c.lineWidth=3;c.stroke();
        box(c,x-58,y+14,116,30,ink);text(c,km(15000),x-46,y+36,19,gold,800);
      }
      drawMarkers(c,athletes,positions,view);
      box(c,map.x+16,map.y+16,178,36,ink);
      text(c,bridge.finish?'最後衝刺':bridge.stationTime!=null?(bridge.approach?'即將抵達補給站':'已通過補給站'):(bridge.approach?'即將上橋':'已通過橋段'),map.x+30,map.y+41,19,paper);
    }else if(duel){
      drawMarkers(c,athletes,positions,view,duel.vertical);
      const target=cursorAt(first.track,duel.time);
      const x=view.dx+view.scale*target.x,y=view.dy+view.scale*target.y;
      c.strokeStyle=ink;c.lineWidth=3;c.beginPath();c.arc(x,y,12,0,Math.PI*2);c.stroke();
      c.strokeStyle=gold;c.lineWidth=2;c.beginPath();c.arc(x,y,10,0,Math.PI*2);c.stroke();
      box(c,map.x+16,map.y+16,232,36,ink);
      text(c,'◎  交會點   '+clock(duel.time),map.x+28,map.y+41,19,paper);
    }else if(launch){
      drawMarkers(c,athletes,positions,view);
      const caption=view.scale>2?'市府起點　／　仁愛路':'半馬路線全景';
      box(c,map.x+16,map.y+16,view.scale>2?212:156,36,ink);
      text(c,caption,map.x+29,map.y+41,19,paper,750);
    }else athletes.forEach((p,i)=>{
      const at=positions[i];
      if(at){dot(c,at.x,at.y,8,p.color,'white');mapLabel(c,p.name,[at.x,at.y],true)}
    });
    pacerPin(c,first,view);
    c.restore();
    athletes.forEach((p,i)=>{
      const y=130+i*120,at=positions[i];
      box(c,855,y,391,108,'#203f4b');box(c,855,y,5,108,p.color);
      if(p.badge)c.drawImage(p.badge,869,y+18,62,62);
      text(c,p.name+(p.bib?'  '+p.bib:''),944,y+36,23,paper,780,launch?177:280);
      if(launch&&Number.isFinite(p.startCross)){
        text(c,clock(p.startCross),1132,y+36,19,muted,700);
        if(time<p.startCross){text(c,'尚未過線',944,y+77,20,muted);return}
      }
      const state=!at?'尚未起記':time>=p.track.at(-1).t?'紀錄結束':at.gap?'上次定位':'累計里程';
      text(c,state+'  '+km(at?.distance),944,y+77,20,gold,700);
    });
    if(bridge)bridgePanel(c,first,bridge,positions[0]);
    if(duel)drawSeparation(c,athletes,duel);
    text(c,'臺北時間  '+clock(time),32,690,23,paper,700);
    text(c,first.credit,843,690,13,muted,550,414);
    c.restore();
  }
  return {prepare,draw,drawField,km,story};
})();
