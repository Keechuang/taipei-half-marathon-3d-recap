// The local +Z axis follows the athlete. Positive X is on their left.
// All distances here are scenic proportions. Passage timing uses GPS separately.
(function(root){
  function makeScene(T,site){
    const scene=new T.Scene();
    scene.background=new T.Color(0xe6f1ee);
    scene.fog=new T.FogExp2(0xe6f1ee,0.006);
    scene.add(new T.HemisphereLight(0xfffcf6,0xa5b5bf,1.55));
    const sun=new T.DirectionalLight(0xfff1df,1.65);
    sun.position.set(-25,48,-32);scene.add(sun);
    const block=new T.BoxGeometry(),tube=new T.CylinderGeometry(1,1,1,32);
    const crown=new T.IcosahedronGeometry(1,1),materials=new Map();
    function mesh(shape,color,x,y,z,w,h,d,parent=scene){
      if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.85}));
      const m=new T.Mesh(shape,materials.get(color));
      m.castShadow=true;m.receiveShadow=true;
      m.scale.set(w,h,d);m.position.set(x,y,z);parent.add(m);return m;
    }
    const box=(...args)=>mesh(block,...args);
    function tree(x,z,size=1){
      mesh(tube,0x866e55,x,1.65*size,z,.31*size,3.3*size,.31*size);
      mesh(crown,0x638f70,x,4.15*size,z,2.3*size,2.5*size,2.4*size);
      mesh(crown,0x85a879,x+.95*size,4.55*size,z+.35*size,1.7*size,1.65*size,1.8*size);
    }
    box(0xb7c6a4,0,-.42,0,260,.7,260);
    box(0x75838a,0,-.08,0,14,.16,220);
    for(const x of [-8,8])box(0xdad5bf,x,.02,0,1.9,.16,220);
    for(let z=-84;z<96;z+=12){
      for(const x of [-3.6,3.6])box(0xe8e1bd,x,.02,z,.12,.04,4);
      if(Math.abs(z)>18){tree(-11,z,.95);tree(11,z+4,1.05)}
    }
    for(let i=0;i<16;i++){
      const z=-70+i*10,h=6+(i*7)%13;
      for(const side of [-1,1]){
        const x=side*(site.id==='meiti'?62:50);
        box(i%3===0?0xa2b4b6:0xc3c4b7,x,h/2,z,8,h,8);
        for(let y=2;y<h-1;y+=3)box(0x93a6aa,x-side*4.02,y,z,.08,.8,6);
      }
    }
    function tiledRoof(cx,y,cz,width,depth,rise,color){
      // Build four sloped faces with raised eave corners and a short central ridge.
      const vertices=[];
      function rim(t,edge,level){
        const h=width*(1-level*.77)/2,d=depth*(1-level*.96)/2;
        const plan=[[t*h,-d],[h,t*d],[-t*h,d],[-h,-t*d]][edge];
        return [cx+plan[0],y+rise*level**1.4+.65*(1-level)*Math.abs(t)**4,cz+plan[1]];
      }
      for(let edge=0;edge<4;edge++)for(let j=0;j<12;j++)for(let k=0;k<3;k++){
        const u=j/6-1,v=(j+1)/6-1,l=k/3,h=(k+1)/3;
        vertices.push(...rim(u,edge,l),...rim(v,edge,h),...rim(v,edge,l),
                      ...rim(u,edge,l),...rim(u,edge,h),...rim(v,edge,h));
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();
      const skin=mesh(geo,color,0,0,0,1,1,1);skin.material.side=T.DoubleSide;
      box(color,cx,y+rise,cz,width*.23,.25,depth*.045);
    }
    const x=site.x;
    if(site.id==='circle'){
      mesh(tube,0x738189,x,.04,0,21,.1,21);
      mesh(tube,0xe4d8b7,x,.14,0,15.6,.25,15.6);
      mesh(tube,0x99b584,x,.28,0,15.2,.15,15.2);
      for(let i=0;i<9;i++){
        const t=i*2*Math.PI/9;
        tree(x+Math.cos(t)*10,Math.sin(t)*10,1.05+(i%3)*.15);
      }
      tree(x,0,1.7);
      const stripe=new T.TorusGeometry(18.3,.085,5,8,.17);
      for(let i=0;i<18;i++){
        const dash=mesh(stripe,0xeadfbd,x,.113,0,1,1,1);
        dash.rotation.set(-Math.PI/2,0,i*Math.PI/9);
      }
    }else if(site.id==='cinema'){
      const cream=0xf1e8d2,green=0x365b50;
      box(cream,x+1.8,3.45,0,10.6,6.9,17);
      box(0x635e55,x,7.2,0,8.4,.65,18.4);
      for(const y of [1.7,4.95]){
        for(const z of [-6,-3,0,3,6]){
          box(green,x-3.53,y,z,.12,1.8,1.15);
          box(0xb7d1c8,x-3.62,y,z,.1,1.42,.74);
          mesh(tube,cream,x-5.8,y+.02,z,.16,3.05,.16);
        }
        box(cream,x-4.8,y+1.42,0,3.4,.28,17.8);
      }
      for(let z=-8;z<=8;z+=.62)box(cream,x-5.86,3.88,z,.13,1,.1);
      box(cream,x-5.86,4.39,0,.17,.17,16.8);
      box(0xcbbc9e,x-4.7,.19,0,3.8,.38,18);
      for(const z of [-6,-3,0,3,6])for(const y of [.28,3.46,6.15]){
        box(cream,x-5.8,y,z,.52,.21,.52);
      }
      for(const z of [-9,9])box(0x608463,x-1,.52,z,8,1.05,1);
      tree(x+2,-12,1.25);tree(x+4,12,1.35);
    }else if(site.id==='museum'){
      box(0x96aeb1,x,2.2,0,10,4.4,16);
      // Staggered, intersecting galleries with recessed horizontal glazing.
      for(const [dx,y,z,w,h,d] of [[0,4.6,0,12,3.3,20],[-1,8,1,22,3.2,6.7],[2,10.8,0,6.6,2.9,16]]){
        box(0xf1eee3,x+dx,y,z,w,h,d);
        box(0x637f8b,x+dx+w/2+.02,y,z,.08,h*.48,d*.86);
        box(0x77949d,x+dx,y,z-d/2-.02,w*.85,h*.48,.08);
        for(let off=-d*.35;off<d*.42;off+=2.3)box(0xe5e5d9,x+dx+w/2+.08,y,z+off,.09,h*.51,.13);
      }
      box(0xc7ccbe,x,.08,0,25,.18,27);
      for(const z of [-6,6])box(0xe0dece,x+4.1,1.3,z,.75,2.6,.75);
      for(let i=0;i<3;i++)box(0xd6d5c5,x+8.2+i*.48,.35-i*.10,0,1,.45-i*.10,7);
    }else if(site.id==='viaduct'){
      for(const z of [-4.2,4.2]){
        box(0x858d85,0,9.2,z,98,1.2,7.8);
        for(const edge of [-3.6,3.6])box(0xb5b8a9,0,10.05,z+edge,98,.85,.3);
        for(const offset of [-2,0,2])box(0x737d75,0,8.35,z+offset,98,.9,.62);
        for(const pier of [-13,13]){box(0x979e94,pier,4.1,z,1.8,8.2,2.2);box(0x8e978d,pier,7.8,z,4,.9,6.7)}
      }
      for(let i=0;i<6;i++)box(0xe7e5d5,-6+i*2.4,.03,-11,1.2,.03,3.2);
    }else if(site.id==='theatre'){
      box(0xc6c0ac,x,1.4,2,15,2.8,22);
      box(0xb65942,x,5.1,2,11,4.8,19);
      for(const z of [-7,-4,-1,2,5,8,11]){
        mesh(tube,0xa9382c,x+6,4.9,z,.36,4.4,.36);
        box(0x4c7467,x+6,7.05,z,.95,.5,.9);
      }
      tiledRoof(x,7.45,2,18,25,3.4,0xb57a29);
      tiledRoof(x,9.55,2,14.6,21,3.85,0xd79539);
      for(const z of [-12,14]){box(0xe9e4d4,x+9.8,1.6,z,2,3.2,3);tiledRoof(x+9.8,3.1,z,5,5,1.35,0x354f62)}
      box(0xe9e3cf,x+10.3,1.12,1,.55,2.24,26);
      box(0x4e6670,x+10.3,2.35,1,.88,.25,26);
    }else if(site.id==='eastGate'){
      const z=35;
      mesh(tube,0x9aa88e,x,.13,z,10,.30,11);
      // The opening is cut through the plinth so sky and pavement show through.
      const outline=new T.Shape();outline.moveTo(-6,0);outline.lineTo(-6,4.6);outline.lineTo(6,4.6);outline.lineTo(6,0);outline.lineTo(1.65,0);
      outline.lineTo(1.65,1.55);outline.absarc(0,1.55,1.65,0,Math.PI,false);outline.lineTo(-1.65,0);outline.closePath();
      mesh(new T.ExtrudeGeometry(outline,{depth:4.8,bevelEnabled:false}),0x827e72,x,.24,z-2.4,1,1,1);
      box(0xe5dfc9,x,4.92,z,12.5,.45,5.3);
      box(0xb87655,x,6.1,z,8.6,2.25,3.4);
      for(const dx of [-4,-2,0,2,4]){box(0x427268,x+dx,6.1,z-1.76,1.24,1.12,.1);mesh(tube,0xaa4633,x+dx,6.05,z-2.2,.15,2.3,.15)}
      tiledRoof(x,7.15,z,12,6.8,2.6,0x416d62);
      for(let i=0;i<8;i++)mesh(new T.ConeGeometry(.2,.75,8),0xda823b,-4,.4,z-22+i*2,.9,1,.9);
    }else if(site.id==='water15'){
      const round=new T.SphereGeometry(1,14,10),arms=[];
      const skin=0xe9b28c;
      function attendant(z,volunteer,i){
        const x=volunteer?-6.05:-7.5,shirt=volunteer?0x139aab:[0xf1855d,0xf4c445,0x677dd4][i%3];
        for(const dz of [-.14,.14])box(0x303f52,x,.43,z+dz,.21,.83,.18);
        mesh(round,shirt,x,1.13,z,.26,.43,.36);
        mesh(round,skin,x,1.78,z,.275,.31,.27);
        mesh(round,volunteer?0xf0f1e9:0x4a3836,x-.035,1.98,z,.27,.15,.28);
        for(const dz of [-.115,.115])mesh(round,0x40312f,x+.245,1.79,z+dz,.022,.033,.026);
        for(const side of [-1,1]){
          const arm=new T.Group();scene.add(arm);arm.position.set(x,1.38,z+side*.28);
          mesh(round,shirt,.14,0,0,.21,.12,.12,arm);
          mesh(round,skin,.42,0,0,.22,.083,.083,arm);
          if(volunteer&&side===-1)mesh(tube,0xf6fcff,.61,.09,0,.096,.20,.096,arm);
          if(!volunteer)mesh(round,shirt,.64,0,0,.15,.15,.15,arm);
          arms.push({arm,side,z,volunteer});
        }
      }
      for(const z of [-7,0,7]){
        box(0x168799,-6.85,.97,z,1.02,.14,3.8);
        for(const end of [-1.55,1.55])box(0x394f5b,-6.85,.46,z+end,.68,.9,.11);
        for(let j=-2;j<=2;j++)mesh(tube,0xffffff,-6.65,1.15,z+j*.48,.10,.20,.10);
        attendant(z,true,0);
      }
      [-10,-4,3,5,10,13].forEach((z,i)=>attendant(z,false,i));
      function sign(label,z,color){
        const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
        const c=canvas.getContext('2d');c.fillStyle=color;c.fillRect(0,0,512,128);
        c.fillStyle='white';c.textAlign='center';c.font='bold 68px sans-serif';c.fillText(label,256,88,490);
        const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
        const banner=new T.Sprite(new T.SpriteMaterial({map}));banner.position.set(-7.5,2.85,z);banner.scale.set(3.8,.95,1);scene.add(banner);
      }
      sign('15.00 km 飲水站',-5,'#08768b');sign('加 油！',5,'#cd5439');
      scene.userData.animateStation=time=>{
        for(const {arm,side,z,volunteer} of arms){
          arm.rotation.z=volunteer?(side<0?.12+.20*Math.sin(time*2-z):-.95):.98+.48*Math.sin(4*time+z+side);
          arm.rotation.y=volunteer?0:side*.42;
        }
      };
    }else if(site.id==='meiti'){
      for(const z of [-46,46]){box(0x92988a,-10,3.25,z,1.8,6.5,79);box(0xafb6a7,-10,6.55,z,2.1,.32,79)}
      for(const z of [-5,5])box(0xc4c7bd,-10.4,3.8,z,3.8,7.6,1.8);
      box(0xadb5a9,-10.4,7.45,0,4.1,1.25,12);
      box(0x515951,-12.6,.05,0,9,.12,7.9);
      for(let i=0;i<13;i++)box(0xc1c6bb,-8.3,.16+i*.17,7+i*.44,1.5,.35+i*.34,.48);
      for(const z of [12,16,20,24]){
        box(0x6a978c,-6.8,.87,z,1.2,.15,3.2);
        for(const leg of [-1.22,1.22])box(0x586c67,-6.8,.43,z+leg,.14,.86,.12);
        for(const cup of [-.9,-.3,.3,.9])mesh(tube,0xefeee2,-6.6,1.04,z+cup,.12,.23,.12);
      }
      for(const z of [-24,-18,18,30,42])tree(-9.1,z,1.4);
      for(let i=0;i<7;i++)box(0xe4e3d6,-6+i*2,.03,-3,1.05,.04,3.3);
      box(0x848e86,6.8,3.2,0,.28,6.4,.28);box(0x848e86,3.6,6.3,0,6.6,.2,.2);
      box(0x276956,2.1,5.95,0,2.5,.85,.13);

    }
    return scene;
  }
  root.LandmarkScenes={makeScene};
})(globalThis);
