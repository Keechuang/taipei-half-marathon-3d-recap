/* Road checkpoints are separate from the buildings seen from them. Coordinates are
   [latitude, longitude]. Coordinates hand-checked against OSM street geometry. */
(function(root){
  const sites = [
    {id:'circle', name:'仁愛敦南圓環', road:'仁愛路', feature:'環形車道與樹島', point:[25.03786,121.54884],
     axis:1, sign:-1, gates:[[25.03867,121.5488],[25.03831,121.5488]], demo:[25.03817,121.5488], x:16},
    {id:'viaduct', name:'穿越建國高架', road:'仁愛路、建國南路口', feature:'橋下橫梁與林蔭大道', point:[25.03816,121.53754],
     axis:1, sign:-1, gates:[[25.03818,121.53754]], demo:[25.03813,121.53754], x:0, filmSecond:80},
    {id:'theatre', name:'國家戲劇院', road:'愛國東路', feature:'右側紅柱金瓦與園區藍頂白牆', point:[25.03532,121.51825],
     axis:1, sign:-1, gates:[[25.03421,121.51854]], demo:[25.03456,121.51854], x:-21, filmSecond:250},
    {id:'eastGate', name:'景福門', road:'中山南路、東門圓環前', feature:'前方城樓與環島分流', point:[25.03902,121.51767],
     axis:0, sign:1, gates:[[25.03832,121.51746],[25.03832,121.51758]], demo:[25.03832,121.51948], x:4, filmSecond:284},
    {id:'cinema', name:'光點台北', road:'中山北路二段', feature:'白色洋樓與兩層迴廊', point:[25.053279,121.52216],
     axis:0, sign:1, gates:[[25.05327,121.52250]], demo:[25.05327,121.52047], x:17},
    {id:'museum', name:'臺北市立美術館', road:'中山北路三段', feature:'白色懸臂展廳與長窗', point:[25.0726,121.5248],
     axis:0, sign:1, gates:[[25.07276,121.52406]], demo:[25.07276,121.52355], x:-19},
    {id:'meiti', name:'美堤疏散門', road:'樂群一路、敬業三路口', feature:'右側堤門與補給區', point:[25.077048,121.556469],
     axis:1, sign:1, gates:[[25.07713,121.55630]], demo:[25.07636,121.55630], x:-10, filmSecond:661,
     nearby:{name:'美麗華摩天輪',point:[25.082807,121.557716]}},
    {id:'water15',name:'15.00 km 補給站',road:'半程馬拉松 · 15.00 km',feature:'路旁遞水與加油團',point:[25.0765438,121.5647246],
      axis:1,sign:1,gates:[],demo:[25.0765438,121.5647246],x:-6}
  ];
  const scales=[111200,100850];
  function continuous(a,b){
    const dt=(b[0]-a[0])/1000;
    return dt>0 && dt<=15 && Math.hypot((b[1]-a[1])*scales[0],(b[2]-a[2])*scales[1])<=12*dt+3;
  }
  function passage(points,site,index,range,demo){
    const axis=site.axis, cross=1-axis;
    const gates=demo?[site.demo]:site.gates;
    if(!gates.length)return null; // Actual table coordinates await race-day confirmation.
    const at=p=>(p[axis+1]-gates[0][axis])*scales[axis]*site.sign;
    // The mock and street gates share their along-course coordinate.
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],s=at(a),e=at(b);
      if(s>0 || e<=0 || !continuous(a,b))continue;
      const f=-s/(e-s),time=Math.round(a[0]+f*(b[0]-a[0]));
      if(time<range[0] || time>range[1])continue;
      const lateral=a[cross+1]+f*(b[cross+1]-a[cross+1]);
      if(!gates.some(g=>Math.abs(lateral-g[cross])*scales[cross]<=35))continue;
      let first=i-1,last=i;
      while(first>0 && points[first][0]>time-6000 && continuous(points[first-1],points[first]))first--;
      while(last+1<points.length && points[last][0]<time+6500 && continuous(points[last],points[last+1]))last++;
      const before=points[first],after=points[last];
      const advance=at(after)-at(before);
      const across=(after[cross+1]-before[cross+1])*scales[cross];
      if(at(before)>-3 || at(after)<3 || advance<.60*Math.hypot(advance,across))continue;
      return {kind:'poi',index,site,label:site.name,time,from:Math.max(range[0],time-6000,points[first][0]),
        to:Math.min(range[1],time+6500,points[last][0]),line:gates[0][axis]};
    }
    return null;
  }
  // Recognise re-imports of our synthetic course at two control points on its
  // hand-drawn Zhongshan alignment. Real road crossings use the street gates.
  function followsFixture(points){
    return [[25.046246,121.5198404],[25.0525163,121.5202697]].every(([lat,lon])=>
      points.some(p=>Math.hypot((p[1]-lat)*scales[0],(p[2]-lon)*scales[1])<=12));
  }
  root.CourseLandmarks={sites,passage,followsFixture};
})(globalThis);
