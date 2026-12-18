// Golden retriever meshes and textures adapted from the supplied 3d.html.
// Only the model is embedded. Race time and animation frames are supplied by the film.
globalThis.GoldenPacer=(()=>{
'use strict';
// The clock is the shot fraction, so seeking or offline rendering gives the same pose.
function reaction(dog,u,gap){
 const ease=(a,b)=>{const v=Math.max(0,Math.min(1,(u-a)/(b-a)));return v*v*(3-2*v)};
 const look=dog?ease(.54,.71)*(1-ease(.88,.99)):ease(.37,.52)*(1-ease(.68,.84));
 const cheer=dog?ease(.55,.67)*(1-ease(.91,1)):0;
 const yaw=dog?Math.min(1.95,Math.atan2(2,gap-.42)):Math.min(1.44,Math.atan2(2,gap));
 const joy=dog?ease(.65,.71)*(1-ease(.765,.82)):ease(.50,.55)*(1-ease(.60,.65));
 return {yaw:-yaw*look,look,cheer,joy};
}
// Respond just after the dog looks across. Extra cadence is visual only.
function runnerReply(dog,u){
 const ease=(a,b)=>{const x=Math.max(0,Math.min(1,(u-a)/(b-a)));return x*x*(3-2*x)};
 const smile=dog?0:ease(.44,.54)*(1-ease(.72,.83));
 const glance=dog?ease(.55,.64)*(1-ease(.67,.76)):ease(.39,.53)*(1-ease(.61,.73));
 const pump=dog?ease(.64,.715)*(1-ease(.775,.845)):0;
 const drive=dog?ease(.70,.84):0;
 return {smile,glance,pump,drive};
}
function finishGreeting(seconds){
 const ease=(a,b)=>{const v=Math.max(0,Math.min(1,(seconds-a)/(b-a)));return v*v*(3-2*v)};
 const bend=ease(.55,1.85)*(1-ease(4.1,5.35));
 const pat=ease(.93,2.04)*(1-ease(3.94,4.9));
 const stroke=Math.sin((seconds-2.04)*Math.PI*2);
 const cheer=.55+.45*(1-ease(4,5.6));
 return {bend,pat,stroke,cheer,look:bend,yaw:-.38*bend,joy:ease(1.9,2.3)*(1-ease(3.75,4.1)),
  facing:-.44-.76*ease(0,.55)+.36*ease(.55,1.9)+.84*ease(4,5.55),
  pose:seconds<5.1?Math.min(3.1,seconds*1.85):3.1+(seconds-5.1)*1.32};
}
function photoBeat(progress){
 const ease=(a,b)=>{const u=Math.max(0,Math.min(1,(progress-a)/(b-a)));return u*u*(3-2*u)};
 return {time:7*Math.min(.67,progress),settle:ease(0,.55),camera:ease(.32,.45)*(1-ease(.67,.74)),
  flash:ease(.655,.67)*(1-ease(.67,.725)),print:ease(.69,.83)};
}
function model(THREE,minutes){
  const eyes=[],brows=[];
  const pacerHours=Math.floor(minutes/60),pacerMinutes=minutes%60;
  let characterRoot, bodyGroup, headGroup,cap,photoFlag;
  let leftEarPivot, rightEarPivot, leftEyelid, rightEyelid;
  let tongueGroup, tailPivot;
  let legFL, legFR, legBL, legBR;
  let flagMesh, flagGeo, flagBasePositions;
  let bibFrontMesh, bibLeftMesh, bibRightMesh;
  function formatTimeText(h, m) {
      const mm = String(m).padStart(2, '0');
      return `${h}:${mm}`;
  }

  function createBibTexture(timeText) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');

      ctx.clearRect(0, 0, 512, 512);

      // 圓角卡片底框
      const pad = 18;
      const w = 512 - pad * 2;
      const h = 512 - pad * 2;
      const r = 44;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pad + r, pad);
      ctx.lineTo(pad + w - r, pad);
      ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
      ctx.lineTo(pad + w, pad + h - r);
      ctx.quadraticCurveTo(pad + w, pad + h, pad + w - r, pad + h);
      ctx.lineTo(pad + r, pad + h);
      ctx.quadraticCurveTo(pad, pad + h, pad, pad + h - r);
      ctx.lineTo(pad, pad + r);
      ctx.quadraticCurveTo(pad, pad, pad + r, pad);
      ctx.closePath();
      ctx.clip();

      // 白色主背景
      ctx.fillStyle = '#F7F6F2';
      ctx.fillRect(pad, pad, w, h);

      // 頂部深藍橫幅 (PACER)
      const headerH = 122;
      ctx.fillStyle = '#243442';
      ctx.fillRect(pad, pad, w, headerH);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 56px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PACER', 256, pad + headerH * 0.54);

      // 中央大字完賽時間
      ctx.fillStyle = '#1E293B';
      ctx.font = '900 156px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(timeText, 256, 286);

      // 底部「配速員」字樣
      ctx.fillStyle = '#334155';
      ctx.font = '800 54px "Noto Sans TC", sans-serif';
      ctx.fillText('配速員', 256, 424);

      // 外框線
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#243442';
      ctx.stroke();
      ctx.restore();

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
  }

  function createFlagTexture(timeText, isBackFace) {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');

      ctx.save();
      // 背面貼圖水平翻轉以確保從背面看文字也是正向可讀
      if (isBackFace) {
          ctx.translate(768, 0);
          ctx.scale(-1, 1);
      }

      // 上半部：活力橘 (PACER)
      ctx.fillStyle = '#E87534';
      ctx.fillRect(0, 0, 768, 200);

      // 下半部：青綠色 (時間)
      ctx.fillStyle = '#1E786E';
      ctx.fillRect(0, 200, 768, 312);

      // 細微縫線分隔線
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, 198, 768, 4);

      // PACER 文字
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 94px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PACER', 384, 105);

      // 完賽時間大字
      ctx.font = '900 178px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(timeText, 384, 362);

      ctx.restore();

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
  }

  // 建立 3D 場景與黃金獵犬配速員模型
  function srgb(hex) {
      return new THREE.Color(hex);
  }

  // 建立微幅彎曲的立體號碼布網格，讓胸前與側面資訊緊貼背心且絕不穿模
  function createCurvedBibMesh(width, height, curveRadius, material) {
      const geo = new THREE.PlaneGeometry(width, height, 14, 6);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          const bendX = curveRadius - Math.sqrt(Math.max(0.001, curveRadius * curveRadius - px * px));
          const rY = curveRadius * 1.45;
          const bendY = rY - Math.sqrt(Math.max(0.001, rY * rY - py * py));
          pos.setZ(i, -(bendX + bendY * 0.65));
      }
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, material);
  }
  function buildGoldenRetrieverPacer() {
      // 公仔材質庫 (全數採用 srgb 線性轉換，還原濃郁暖金毛與深青綠布料)
      const MAT = {
          furMain: new THREE.MeshStandardMaterial({ color: srgb(0xE0AC52), roughness: 0.56, metalness: 0.02 }),
          furLight: new THREE.MeshStandardMaterial({ color: srgb(0xF3D492), roughness: 0.58, metalness: 0.02 }),
          furEar: new THREE.MeshStandardMaterial({ color: srgb(0xD2973E), roughness: 0.58, metalness: 0.02 }),
          furDark: new THREE.MeshStandardMaterial({ color: srgb(0xBE822D), roughness: 0.62, metalness: 0.02 }),
          brow: new THREE.MeshStandardMaterial({ color: srgb(0x6E411E), roughness: 0.50 }),
          nose: new THREE.MeshStandardMaterial({ color: srgb(0x2E221B), roughness: 0.26, metalness: 0.08 }),
          eye: new THREE.MeshStandardMaterial({ color: srgb(0x1E1510), roughness: 0.14, metalness: 0.10 }),
          eyeShine: new THREE.MeshBasicMaterial({ color: 0xFFFFFF }),
          blush: new THREE.MeshStandardMaterial({ color: srgb(0xE87A68), roughness: 0.72, transparent: true, opacity: 0.45 }),
          mouthInside: new THREE.MeshStandardMaterial({ color: srgb(0x6A2226), roughness: 0.72 }),
          tongue: new THREE.MeshStandardMaterial({ color: srgb(0xF07B93), roughness: 0.44 }),
          teeth: new THREE.MeshStandardMaterial({ color: srgb(0xFFFDF8), roughness: 0.30 }),
          teal: new THREE.MeshStandardMaterial({ color: srgb(0x1F756C), roughness: 0.52, metalness: 0.03 }),
          tealDark: new THREE.MeshStandardMaterial({ color: srgb(0x14524B), roughness: 0.58 }),
          orange: new THREE.MeshStandardMaterial({ color: srgb(0xE87132), roughness: 0.46, metalness: 0.03 }),
          navy: new THREE.MeshStandardMaterial({ color: srgb(0x2A3D4B), roughness: 0.50 }),
          whitePatch: new THREE.MeshStandardMaterial({ color: srgb(0xF5F2EB), roughness: 0.46 }),
          goldBadge: new THREE.MeshStandardMaterial({ color: srgb(0xE6BA4E), roughness: 0.36 }),
          silverPole: new THREE.MeshStandardMaterial({ color: srgb(0xB4BCC4), roughness: 0.30, metalness: 0.55 })
      };

      characterRoot = new THREE.Group();


      bodyGroup = new THREE.Group();
      characterRoot.add(bodyGroup);

      // 1. Q 版黃金獵犬身體軀幹與脖子
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.535, 32, 24), MAT.furMain);
      torso.scale.set(0.94, 0.86, 1.12);
      torso.position.set(0, 0.89, 0.02);
      torso.castShadow = true;
      torso.receiveShadow = true;
      bodyGroup.add(torso);

      const rump = new THREE.Mesh(new THREE.SphereGeometry(0.46, 26, 20), MAT.furMain);
      rump.scale.set(0.96, 0.90, 0.95);
      rump.position.set(0, 0.88, -0.36);
      rump.castShadow = true;
      rump.receiveShadow = true;
      bodyGroup.add(rump);

      // 頸部下方暖金毛過渡 (嚴格位於背心領口上方，絕不穿過胸前號碼布)
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.40, 0.46, 24), MAT.furMain);
      neck.position.set(0, 1.24, 0.34);
      neck.rotation.x = 0.34;
      neck.castShadow = true;
      bodyGroup.add(neck);

      // 2. 四隻短萌粗壯腿部與奶油色腳掌
      function createLeg(side, isFront) {
          const pivot = new THREE.Group();
          if (isFront) {
              pivot.position.set(side * 0.31, 0.74, 0.38);

              const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.145, 0.44, 20), MAT.furMain);
              upper.position.set(0, -0.22, 0);
              upper.castShadow = true;
              upper.receiveShadow = true;
              pivot.add(upper);

              const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 14), MAT.furMain);
              ankle.position.set(0, -0.46, 0.01);
              pivot.add(ankle);

              const paw = new THREE.Mesh(new THREE.SphereGeometry(0.165, 20, 16), MAT.furLight);
              paw.scale.set(0.96, 0.68, 1.24);
              paw.position.set(0, -0.63, 0.055);
              paw.castShadow = true;
              paw.receiveShadow = true;
              pivot.add(paw);

              [-0.052, 0.052].forEach(tx => {
                  const toeLine = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.065, 0.08), MAT.furDark);
                  toeLine.position.set(tx, -0.655, 0.21);
                  toeLine.rotation.x = 0.35;
                  pivot.add(toeLine);
              });
          } else {
              pivot.position.set(side * 0.32, 0.76, -0.36);

              const hip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 18), MAT.furMain);
              hip.scale.set(0.84, 1.12, 1.16);
              hip.position.set(side * 0.02, -0.10, -0.02);
              hip.castShadow = true;
              hip.receiveShadow = true;
              pivot.add(hip);

              const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.138, 0.42, 20), MAT.furMain);
              shin.position.set(0, -0.34, -0.02);
              shin.rotation.x = 0.06;
              shin.castShadow = true;
              pivot.add(shin);

              const paw = new THREE.Mesh(new THREE.SphereGeometry(0.162, 20, 16), MAT.furLight);
              paw.scale.set(0.95, 0.68, 1.22);
              paw.position.set(0, -0.65, 0.035);
              paw.castShadow = true;
              paw.receiveShadow = true;
              pivot.add(paw);

              [-0.05, 0.05].forEach(tx => {
                  const toeLine = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.06, 0.08), MAT.furDark);
                  toeLine.position.set(tx, -0.675, 0.185);
                  toeLine.rotation.x = 0.35;
                  pivot.add(toeLine);
              });
          }
          bodyGroup.add(pivot);
          return pivot;
      }

      legFL = createLeg(-1, true);
      legFR = createLeg(1, true);
      legBL = createLeg(-1, false);
      legBR = createLeg(1, false);

      // 3. 圓滑上翹的蓬鬆黃金獵犬尾巴
      tailPivot = new THREE.Group();
      tailPivot.position.set(0, 1.00, -0.64);
      bodyGroup.add(tailPivot);

      const tailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0.04),
          new THREE.Vector3(0, 0.10, -0.16),
          new THREE.Vector3(0, 0.28, -0.32),
          new THREE.Vector3(0, 0.48, -0.40),
          new THREE.Vector3(0, 0.64, -0.38)
      ]);

      const tSegs = 28;
      const rSegs = 16;
      const tailGeo = new THREE.TubeGeometry(tailCurve, tSegs, 1, rSegs, false);
      const tPos = tailGeo.attributes.position;
      for (let i = 0; i <= tSegs; i++) {
          const u = i / tSegs;
          const center = tailCurve.getPointAt(u);
          const radius = Math.max(0.012, Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.145 + (1 - u) * 0.075);
          for (let j = 0; j <= rSegs; j++) {
              const idx = i * (rSegs + 1) + j;
              const vx = (tPos.getX(idx) - center.x) * radius * 0.85 + center.x;
              const vy = (tPos.getY(idx) - center.y) * radius * 1.12 + center.y;
              const vz = (tPos.getZ(idx) - center.z) * radius * 1.12 + center.z;
              tPos.setXYZ(idx, vx, vy, vz);
          }
      }
      tailGeo.computeVertexNormals();
      const tailMesh = new THREE.Mesh(tailGeo, MAT.furMain);
      tailMesh.castShadow = true;
      tailPivot.add(tailMesh);

      // 4. Q 版黃金獵犬頭部與自信興奮微笑表情
      headGroup = new THREE.Group();
      headGroup.position.set(0, 1.56, 0.48);
      characterRoot.add(headGroup);

      // 圓潤頭顱
      const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.49, 32, 26), MAT.furMain);
      cranium.scale.set(1.04, 0.96, 0.98);
      cranium.castShadow = true;
      cranium.receiveShadow = true;
      headGroup.add(cranium);

      // 雙頰圓潤腮幫子 (增加微笑蘋果肌立體感)
      [-1, 1].forEach(side => {
          const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 18), MAT.furMain);
          cheek.scale.set(1.06, 0.92, 0.96);
          cheek.position.set(side * 0.27, -0.10, 0.23);
          cheek.castShadow = true;
          headGroup.add(cheek);

          // 興奮紅暈
          const blush = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), MAT.blush);
          blush.scale.set(1.25, 0.72, 0.45);
          blush.position.set(side * 0.30, -0.05, 0.41);
          blush.rotation.y = side * 0.42;
          headGroup.add(blush);
      });

      // 奶油色吻部 (Muzzle)
      const muzzleUpper = new THREE.Mesh(new THREE.SphereGeometry(0.24, 26, 20), MAT.furLight);
      muzzleUpper.scale.set(1.12, 0.82, 1.18);
      muzzleUpper.position.set(0, -0.08, 0.43);
      muzzleUpper.castShadow = true;
      headGroup.add(muzzleUpper);

      // 飽滿黑亮鼻頭 + 高光
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.088, 22, 18), MAT.nose);
      nose.scale.set(1.24, 0.88, 0.95);
      nose.position.set(0, 0.005, 0.67);
      headGroup.add(nose);

      const noseHighlight = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), MAT.eyeShine);
      noseHighlight.scale.set(1.4, 0.75, 0.7);
      noseHighlight.position.set(-0.028, 0.032, 0.74);
      headGroup.add(noseHighlight);

      // 自信上揚濃眉
      [-1, 1].forEach(side => {
          const browCurve = new THREE.QuadraticBezierCurve3(
              new THREE.Vector3(side * 0.085, 0.145, 0.46),
              new THREE.Vector3(side * 0.175, 0.195, 0.44),
              new THREE.Vector3(side * 0.265, 0.178, 0.38)
          );
          const browMesh = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 14, 0.024, 10, false), MAT.brow);
          headGroup.add(browMesh);brows.push(browMesh);
      });

      // 閃亮興奮大眼 (含主高光與星芒反光)
      [-1, 1].forEach(side => {
          const eyeGroup = new THREE.Group();
          eyeGroup.position.set(side * 0.185, 0.068, 0.435);
          eyeGroup.rotation.y = side * 0.24;
          eyeGroup.rotation.x = -0.06;
          headGroup.add(eyeGroup);
          const arch=new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-.064,-.012,0),new THREE.Vector3(0,.075,.02),new THREE.Vector3(.064,-.012,0));
          const smile=new THREE.Mesh(new THREE.TubeGeometry(arch,12,.016,8,false),MAT.eye);
          smile.position.copy(eyeGroup.position);smile.position.z+=.026;
          smile.rotation.copy(eyeGroup.rotation);headGroup.add(smile);
          eyes.push({eyeGroup,smile});

          const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.068, 20, 16), MAT.eye);
          eyeball.scale.set(0.95, 1.12, 0.75);
          eyeGroup.add(eyeball);

          // 主高光
          const shineMain = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), MAT.eyeShine);
          shineMain.position.set(-0.018, 0.026, 0.044);
          eyeGroup.add(shineMain);

          // 次高光 (興奮水汪汪感)
          const shineSub = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), MAT.eyeShine);
          shineSub.position.set(0.020, -0.018, 0.045);
          eyeGroup.add(shineSub);
      });

      // 眨眼眼皮
      leftEyelid = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), MAT.furMain);
      leftEyelid.position.set(-0.185, 0.068, 0.436);
      leftEyelid.rotation.set(Math.PI * 0.5, -0.24, 0);
      leftEyelid.visible = false;
      headGroup.add(leftEyelid);

      rightEyelid = leftEyelid.clone();
      rightEyelid.position.set(0.185, 0.068, 0.436);
      rightEyelid.rotation.set(Math.PI * 0.5, 0.24, 0);
      rightEyelid.visible = false;
      headGroup.add(rightEyelid);

      // 開懷自信微笑與活力吐舌
      const philtrum = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 8), MAT.nose);
      philtrum.position.set(0, -0.065, 0.675);
      headGroup.add(philtrum);

      // 上揚燦笑嘴角弧線
      const smileCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.175, -0.105, 0.49),
          new THREE.Vector3(-0.085, -0.145, 0.62),
          new THREE.Vector3(0, -0.105, 0.672),
          new THREE.Vector3(0.085, -0.145, 0.62),
          new THREE.Vector3(0.175, -0.105, 0.49)
      ]);
      const smileLine = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 24, 0.013, 8, false), MAT.nose);
      headGroup.add(smileLine);

      // 張開的快樂口腔
      const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), MAT.mouthInside);
      mouthCavity.scale.set(1.05, 0.78, 0.85);
      mouthCavity.position.set(0, -0.185, 0.50);
      headGroup.add(mouthCavity);

      // 可愛上排微笑白齒高光
      const teethArch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.04), MAT.teeth);
      teethArch.position.set(0, -0.138, 0.59);
      headGroup.add(teethArch);

      // 粉嫩立體舌頭
      tongueGroup = new THREE.Group();
      tongueGroup.position.set(0, -0.19, 0.53);
      tongueGroup.rotation.x = 0.36;
      headGroup.add(tongueGroup);

      const tongueBody = new THREE.Mesh(new THREE.SphereGeometry(0.082, 18, 14), MAT.tongue);
      tongueBody.scale.set(0.95, 0.36, 1.48);
      tongueBody.position.set(0, -0.01, 0.055);
      tongueGroup.add(tongueBody);

      const tongueGroove = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.14), MAT.mouthInside);
      tongueGroove.position.set(0, 0.016, 0.055);
      tongueGroup.add(tongueGroove);

      // 下巴托
      const chin = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), MAT.furLight);
      chin.scale.set(1.05, 0.68, 1.08);
      chin.position.set(0, -0.245, 0.48);
      headGroup.add(chin);

      // 5. 黃金獵犬蓬鬆大垂耳 (柔化色階過渡)
      function createFloppyEar(side) {
          const earPivot = new THREE.Group();
          earPivot.position.set(side * 0.42, 0.16, 0.02);
          earPivot.rotation.z = side * -0.06;
          headGroup.add(earPivot);

          const earUpper = new THREE.Mesh(new THREE.SphereGeometry(0.21, 22, 18), MAT.furMain);
          earUpper.scale.set(0.56, 1.25, 0.94);
          earUpper.position.set(side * 0.05, -0.18, 0.02);
          earUpper.rotation.z = side * 0.14;
          earUpper.castShadow = true;
          earPivot.add(earUpper);

          const earLower = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 16), MAT.furEar);
          earLower.scale.set(0.52, 0.98, 0.88);
          earLower.position.set(side * 0.08, -0.34, 0.01);
          earLower.rotation.z = side * 0.08;
          earLower.castShadow = true;
          earPivot.add(earLower);

          return earPivot;
      }
      leftEarPivot = createFloppyEar(-1);
      rightEarPivot = createFloppyEar(1);

      // 6. 青綠色運動棒球帽 (帽簷自然向下包覆 + 前徽章 + 後調節孔)
      const capGroup = cap = new THREE.Group();
      capGroup.position.set(0, 0.255, -0.01);
      capGroup.rotation.x = -0.07;
      headGroup.add(capGroup);

      // 帽冠半球
      const capDome = new THREE.Mesh(
          new THREE.SphereGeometry(0.478, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.54),
          MAT.teal
      );
      capDome.scale.set(1.04, 0.94, 1.03);
      capDome.castShadow = true;
      capGroup.add(capDome);

      // 帽頂鈕扣
      const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), MAT.tealDark);
      capButton.scale.set(1, 0.55, 1);
      capButton.position.set(0, 0.448, 0);
      capGroup.add(capButton);

      // 前方白色底框 + 暖黃色區塊徽章
      const patchWhite = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.125, 0.03), MAT.whitePatch);
      patchWhite.position.set(0, 0.20, 0.448);
      patchWhite.rotation.x = -0.44;
      capGroup.add(patchWhite);

      const patchGold = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.055, 0.036), MAT.goldBadge);
      patchGold.position.set(0, 0.202, 0.453);
      patchGold.rotation.x = -0.44;
      capGroup.add(patchGold);

      // 立體向下包覆弧形帽簷 (ExtrudeGeometry)
      const brimShape = new THREE.Shape();
      brimShape.moveTo(-0.33, 0);
      brimShape.quadraticCurveTo(0, 0.08, 0.33, 0);
      brimShape.quadraticCurveTo(0.36, 0.24, 0, 0.34);
      brimShape.quadraticCurveTo(-0.36, 0.24, -0.33, 0);

      const brimGeo = new THREE.ExtrudeGeometry(brimShape, {
          depth: 0.026,
          bevelEnabled: true,
          bevelSegments: 3,
          steps: 1,
          bevelSize: 0.008,
          bevelThickness: 0.008
      });
      // 讓左右兩側自然向下彎曲包覆前額 (旋轉 +90° 後 +Z 轉為 -Y 向下弧度)
      const bPos = brimGeo.attributes.position;
      for (let i = 0; i < bPos.count; i++) {
          const bx = bPos.getX(i);
          const by = bPos.getY(i);
          const bz = bPos.getZ(i);
          const archDrop = Math.pow(bx / 0.34, 2) * 0.072;
          bPos.setZ(i, bz + archDrop);
          bPos.setY(i, by);
      }
      brimGeo.computeVertexNormals();

      const capBrim = new THREE.Mesh(brimGeo, MAT.teal);
      capBrim.rotation.x = Math.PI * 0.5 + 0.12;
      capBrim.position.set(0, 0.095, 0.41);
      capBrim.castShadow = true;
      capGroup.add(capBrim);

      // 後方棒球帽調節扣帶裝飾
      const backStrap = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 10, 22, Math.PI), MAT.tealDark);
      backStrap.position.set(0, 0.04, -0.465);
      backStrap.rotation.y = Math.PI;
      capGroup.add(backStrap);

      // 7. 青綠色配速員跑步背心、亮橘滾邊與反光肩帶
      const vestGroup = new THREE.Group();
      bodyGroup.add(vestGroup);

      // 背心主體 (包覆軀幹中段與前胸，後方自然露出尾巴與臀部)
      const vestBody = new THREE.Mesh(new THREE.SphereGeometry(0.558, 32, 24), MAT.teal);
      vestBody.scale.set(0.97, 0.88, 1.12);
      vestBody.position.set(0, 0.90, 0.04);
      vestBody.castShadow = true;
      vestBody.receiveShadow = true;
      vestGroup.add(vestBody);

      // 領口亮橘滾邊 (貼合肩頸交界，位於胸前號碼布上方)
      const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 12, 32), MAT.orange);
      collarTrim.position.set(0, 1.17, 0.32);
      collarTrim.rotation.x = Math.PI * 0.34;
      vestGroup.add(collarTrim);

      // 背心下擺亮橘滾邊
      const hemTrim = new THREE.Mesh(new THREE.TorusGeometry(0.485, 0.024, 12, 36), MAT.orange);
      hemTrim.scale.set(0.98, 1.12, 1);
      hemTrim.position.set(0, 0.67, 0.04);
      hemTrim.rotation.x = Math.PI * 0.52;
      vestGroup.add(hemTrim);

      // 左右前腿袖口亮橘滾邊 (緊貼背心兩側不外凸)
      [-1, 1].forEach(side => {
          const armhole = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.022, 12, 28), MAT.orange);
          armhole.scale.set(0.84, 1.10, 1);
          armhole.position.set(side * 0.445, 0.77, 0.35);
          armhole.rotation.y = side * (Math.PI * 0.42);
          armhole.rotation.x = 0.14;
          vestGroup.add(armhole);

          // 深藍肩帶與反光條 (精準收於胸前號碼布上緣左右角，絕不覆蓋文字)
          const strapCurve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(side * 0.145, 1.01, 0.635),
              new THREE.Vector3(side * 0.28, 1.18, 0.45),
              new THREE.Vector3(side * 0.33, 1.30, 0.16),
              new THREE.Vector3(side * 0.22, 1.33, -0.04)
          ]);
          const strapMesh = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 20, 0.026, 10, false), MAT.navy);
          vestGroup.add(strapMesh);

          // 兩段白色反光環
          [0.26, 0.58].forEach(tPos => {
              const pt = strapCurve.getPointAt(tPos);
              const tangent = strapCurve.getTangentAt(tPos);
              const refRing = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.042, 12), MAT.whitePatch);
              refRing.position.copy(pt);
              refRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
              vestGroup.add(refRing);
          });
      });

      // 背部深藍固定束帶環 (緊貼背心表面，完整收納於側面號碼布內側)
      const girthBand = new THREE.Mesh(new THREE.TorusGeometry(0.536, 0.026, 12, 36), MAT.navy);
      girthBand.scale.set(0.985, 0.895, 1);
      girthBand.position.set(0, 0.90, -0.02);
      vestGroup.add(girthBand);

      // 8. 胸前與左右兩側曲面號碼布 (高解析即時更新貼圖，完全無遮擋)
      const initialTimeText = formatTimeText(pacerHours, pacerMinutes);
      const bibTex = createBibTexture(initialTimeText);
      const bibMat = new THREE.MeshStandardMaterial({
          map: bibTex,
          transparent: true,
          roughness: 0.48,
          metalness: 0.02,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1
      });

      // 胸前曲面號碼布 (浮貼於背心最前側，清楚展現 PACER / 時間 / 配速員)
      bibFrontMesh = createCurvedBibMesh(0.36, 0.34, 0.54, bibMat);
      bibFrontMesh.position.set(0, 0.85, 0.684);
      bibFrontMesh.rotation.x = 0.06;
      vestGroup.add(bibFrontMesh);

      // 左右兩側曲面號碼布 (位於深藍腹帶外側，完整清晰不被切斷)
      bibLeftMesh = createCurvedBibMesh(0.36, 0.34, 0.58, bibMat);
      bibLeftMesh.position.set(-0.578, 0.91, -0.02);
      bibLeftMesh.rotation.y = -Math.PI * 0.5;
      vestGroup.add(bibLeftMesh);

      bibRightMesh = createCurvedBibMesh(0.36, 0.34, 0.58, bibMat);
      bibRightMesh.position.set(0.578, 0.91, -0.02);
      bibRightMesh.rotation.y = Math.PI * 0.5;
      vestGroup.add(bibRightMesh);

      // 9. 背部配速旗桿與向後隨風飄揚雙色旗幟
      const flagAssembly = photoFlag = new THREE.Group();
      flagAssembly.position.set(0, 1.38, -0.04);
      // 旗桿沿脊椎方向自然微向後傾，正面與背面保持筆直對稱
      flagAssembly.rotation.x = -0.10;
      vestGroup.add(flagAssembly);

      // 旗桿固定底座
      const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, 0.14, 18), MAT.navy);
      socket.position.set(0, 0.03, 0);
      flagAssembly.add(socket);

      // 金屬銀色旗桿
      const poleHeight = 1.22;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, poleHeight, 16), MAT.silverPole);
      pole.position.set(0, poleHeight * 0.5 + 0.04, 0);
      pole.castShadow = true;
      flagAssembly.add(pole);

      // 旗桿頂端圓球裝飾
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 14), MAT.silverPole);
      finial.position.set(0, poleHeight + 0.05, 0);
      flagAssembly.add(finial);

      // 旗幟布面旋轉支點：朝向尾端 (-Z) 並帶自然微風偏角，讓各視角皆清晰可讀
      const flagClothPivot = new THREE.Group();
      flagClothPivot.position.set(0, poleHeight - 0.215, 0);
      flagClothPivot.rotation.y = Math.PI * 0.5 - 0.18;
      flagAssembly.add(flagClothPivot);

      // 雙面高解析飄動旗幟網格
      const flagW = 0.68;
      const flagH = 0.45;
      flagGeo = new THREE.PlaneGeometry(flagW, flagH, 24, 12);
      flagGeo.translate(flagW * 0.5 + 0.015, 0, 0);
      flagBasePositions = new Float32Array(flagGeo.attributes.position.array);

      const frontFlagTex = createFlagTexture(initialTimeText, false);
      const backFlagTex = createFlagTexture(initialTimeText, true);

      const flagFrontMat = new THREE.MeshStandardMaterial({
          map: frontFlagTex,
          roughness: 0.54,
          side: THREE.FrontSide
      });
      const flagBackMat = new THREE.MeshStandardMaterial({
          map: backFlagTex,
          roughness: 0.54,
          side: THREE.BackSide
      });

      flagMesh = new THREE.Group();
      const fFront = new THREE.Mesh(flagGeo, flagFrontMat);
      const fBack = new THREE.Mesh(flagGeo, flagBackMat);
      fFront.castShadow = true;
      flagMesh.add(fFront);
      flagMesh.add(fBack);
      flagClothPivot.add(flagMesh);
  }

  buildGoldenRetrieverPacer();
  characterRoot.traverse(node=>{if(node.isMesh)node.castShadow=true});
  function pose(t,running,turn=0,gesture){
    const animMode=running?'run':'idle';
    leftEyelid.visible=rightEyelid.visible=t%3.6>3.47;
    const {look=0,cheer=0,joy=0}=gesture||{};
    headGroup.rotation.order='YXZ';
    headGroup.rotation.y=gesture?.yaw??turn;
    if(look>0)leftEyelid.visible=rightEyelid.visible=false;
    for(const {eyeGroup,smile} of eyes){
      eyeGroup.visible=joy<.55;smile.visible=!eyeGroup.visible;
      eyeGroup.scale.y=1-.72*joy;
    }
    for(const brow of brows)brow.position.y=.035*look;
    tailPivot.scale.setScalar(1+.23*cheer);
    tailPivot.rotation.y=cheer*.46*Math.sin(15*t+.4);

  // 1. 旗幟隨風波浪飄動
  if (flagGeo && flagBasePositions) {
      const pos = flagGeo.attributes.position;
      const speed = animMode === 'run' ? 8.5 : 5.2;
      const amp = animMode === 'run' ? 0.052 : 0.036;
      for (let i = 0; i < pos.count; i++) {
          const bx = flagBasePositions[i * 3];
          const by = flagBasePositions[i * 3 + 1];
          const distRatio = Math.max(0, bx / 0.68);
          const wave = Math.sin(distRatio * 5.2 - t * speed + by * 2.0) * amp * Math.pow(distRatio, 1.25);
          pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
      flagGeo.computeVertexNormals();
  }
  // 3. 角色待機或慢跑肢體動態
  if (bodyGroup && headGroup) {
      if (animMode === 'run') {
          const stride = t * 9.5;
          const bounce = Math.abs(Math.sin(stride)) * 0.075;

          bodyGroup.position.y = bounce;
          bodyGroup.rotation.x = 0.06;

          headGroup.position.y = 1.56 + Math.abs(Math.sin(stride - 0.35)) * 0.068;
          headGroup.rotation.z = Math.sin(stride * 0.5) * 0.06;
          headGroup.rotation.x = -.07-.22*look+.09*cheer*Math.sin(t*10);
          headGroup.rotation.z+=.14*look;
          headGroup.position.y+=.09*look;
          bodyGroup.rotation.y=-.11*cheer;

          if (tongueGroup) {
              tongueGroup.scale.z = 1.04 + .55*look + Math.sin(t * 11) * 0.08;
          }

          if (leftEarPivot && rightEarPivot) {
              leftEarPivot.rotation.z = 0.11 + .34*look + Math.abs(Math.sin(stride)) * 0.15;
              rightEarPivot.rotation.z = -0.11 - .34*look - Math.abs(Math.sin(stride)) * 0.15;
          }

          if (legFL && legFR && legBL && legBR) {
              legFL.rotation.x = Math.sin(stride) * 0.48;
              legBR.rotation.x = Math.sin(stride) * 0.48;
              legFR.rotation.x = -Math.sin(stride) * 0.48;
              legBL.rotation.x = -Math.sin(stride) * 0.48;
          }

          if (tailPivot) {
              tailPivot.rotation.z = Math.sin(t * 12) * .35*(1-cheer)+cheer*.94*Math.sin(15*t);
              tailPivot.rotation.x = .18-.43*cheer;
          }
      } else {
          bodyGroup.position.y = Math.sin(t * 2.6) * 0.016;
          bodyGroup.rotation.x = 0;bodyGroup.rotation.y=0;

          headGroup.position.y = 1.56 + Math.sin(t * 2.6 - 0.4) * 0.015;
          headGroup.rotation.z = Math.sin(t * 1.6) * 0.04;
          headGroup.rotation.x = -0.055 + Math.sin(t * 2.2) * 0.025;

          if (tongueGroup) {
              tongueGroup.scale.z = 1.0 + Math.sin(t * 7.2) * 0.055;
          }

          if (leftEarPivot && rightEarPivot) {
              leftEarPivot.rotation.z = 0.06 + Math.sin(t * 2.8) * 0.035;
              rightEarPivot.rotation.z = -0.06 - Math.sin(t * 2.8) * 0.035;
          }

          if (legFL && legFR && legBL && legBR) {
              legFL.rotation.x = 0;
              legFR.rotation.x = 0;
              legBL.rotation.x = 0;
              legBR.rotation.x = 0;
          }

          if (tailPivot) {
              tailPivot.rotation.z = Math.sin(t * 6.8) * .30*(1-cheer)+Math.sin(t*14)*cheer*.99;
              if(gesture?.pat!=null){
                headGroup.position.y-=.18*gesture.pat;
                headGroup.rotation.x+=.28*gesture.pat-.15*look;
                headGroup.rotation.z+=gesture.stroke*.065*gesture.pat;
                tongueGroup.scale.z+=.45*cheer;
                leftEarPivot.rotation.z+=.22*cheer;
                rightEarPivot.rotation.z-=.22*cheer;
              }
              tailPivot.rotation.x = .08-.4*cheer;
          }
      }
  }

  }
  // Fold the hind legs and bring the forepaws under the shoulders.
  function sit(t){
    pose(t,false,0,{look:.85,cheer:.86,joy:t>1.4&&t<2.05?1:0});
    bodyGroup.rotation.x=-.48;bodyGroup.position.y=-.102;photoFlag.rotation.x=.29;
    for(const leg of [legFL,legFR])leg.rotation.x=.48;
    for(const leg of [legBL,legBR]){
      leg.position.x=Math.sign(leg.position.x)*.44;
      leg.rotation.x=-.62;
      leg.children[0].scale.set(1.05,1.42,1.34);
    }
    headGroup.position.set(0,1.53+.03*Math.sin(t*6),.12);
    headGroup.rotation.set(-.06,.56,.08*Math.sin(t*4),'YXZ');
    tailPivot.rotation.set(.24,-.83+.26*Math.cos(t*10),-.84+.67*Math.sin(t*10));
    tailPivot.scale.setScalar(1.49);
  }
  return {root:characterRoot,pose,cap,sit};
}

// Distance is measured along the common race course, not from each watch's start.
const targets=[100,110,120,140];
function create(runner,course,minutes,matcher=globalThis.MapMatcher){
 const start=runner.startPass?.crossed,finish=runner.finish?.crossed;
 if(!targets.includes(minutes)||!Number.isFinite(start)||!course)return null;
 const total=course.totalMeters,goal=minutes*60000;
 const fixes=matcher.raceProgress(runner.points,course,start,finish);
 const end=finish??runner.points.at(-1)[0];
 function locate(t){
  if(t<=start)return 0;
  if(Number.isFinite(finish)&&t>=finish)return total;
  let lo=0,hi=fixes.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(fixes[mid].time<=t)lo=mid+1;else hi=mid}
  const a=fixes[lo-1],b=fixes[lo];
  if(!a?.matched)return null;
  if(a.time===t)return a.s;
  if(!b?.matched||b.breakBefore||b.time-a.time>15000||Math.abs(b.s-a.s)>12*(b.time-a.time)/1000+3)return null;
  return a.s+(b.s-a.s)*(t-a.time)/(b.time-a.time);
 }
 function at(time){
  const t=Math.min(time,end),elapsed=Math.max(0,t-start);
  const s=Math.min(total,total*elapsed/goal);
  const runnerS=locate(t),gap=runnerS==null?null:runnerS-s;
  const delta=runnerS==null?null:Math.round(goal*runnerS/total-elapsed);
  return {s,runnerS,gap,delta,goal,elapsed,point:course.pointAtS(s),waiting:t<start,done:elapsed>=goal,
   finished:finish!=null&&t>=finish,stopped:finish==null&&t>=end};
 }
 const seconds=Math.round(goal/total);
 return {at,minutes,start,goal,pace:Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'/km'};
}
// Require a sustained change of leader, not repeated sign flips inside GPS noise.
function exchanges(p,end){
 const passes=[];
 let previous,leader=0,cross=null;
 for(let t=p.start;t<Math.min(end,p.start+p.goal);t+=1000){
  const gap=p.at(t).gap;
  if(!Number.isFinite(gap)){previous=null;leader=0;cross=null;continue}
  if(!leader&&Math.abs(gap)>=6)leader=Math.sign(gap);
  if(leader&&previous){
   if(gap*leader>=0)cross=null;
   else if(!cross)cross=previous.t+1000*previous.gap/(previous.gap-gap);
   if(cross&&t-cross>=10000&&gap*leader<=-4){
    passes.push({time:Math.round(cross),dog:leader>0});
    leader=-leader;cross=null;
   }
  }
  previous={t,gap};
 }
 return passes;
}
function insertExchanges(segments,p,end){
 const used=new Set();
 for(const event of exchanges(p,end).reverse()){
  if(used.has(event.dog))continue;
  const i=segments.findIndex(s=>s.from>event.time);
  if(i<1)continue;
  const from=Math.max(segments[i-1].to,event.time-26000);
  const to=Math.min(segments[i].from,event.time+19000,end,p.start+p.goal);
  if(from>event.time-7000||to<event.time+7000)continue;
  const sign=event.dog?1:-1;
  const valid=t=>{const g=p.at(t).gap;return Number.isFinite(g)&&Math.abs(g)<17};
  let a=event.time,b=a;
  while(a-500>=from&&valid(a-500))a-=500;
  while(b+500<=to&&valid(b+500))b+=500;
  if(a>event.time-6000||b<event.time+6000||sign*p.at(a).gap<2||sign*p.at(b).gap>-2)continue;
  // Let the preceding map show the lead, then compress the approach to the chase.
  const map=segments[i-1];
  if(map.clip?.overview&&a-map.to<300000){
   let best=0,hold;
   for(let t=map.from;t<=map.to;t+=1000){
    const lead=sign*p.at(t).delta;
    if(lead>best){best=lead;hold=t}
   }
   if(best>=2000){
    map.hold=hold;map.to=a;map.clip={...map.clip,to:a};map.frames=195;
   }
  }
  segments.splice(i,0,{phase:'scene',exchange:event,from:a,to:b,frames:event.dog?315:240});
  used.add(event.dog);
 }
}
function hms(ms){
 const s=Math.floor(Math.abs(ms)/1000);
 return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':');
}
function caption(state){
 if(state.waiting)return '準備一起出發';
 if(state.delta==null)return '暫無賽道進度';
 if(state.stopped)return '紀錄結束 · 未完賽';
 if(!state.finished&&Math.abs(state.delta)<1000)return '與配速員同步';
 // Subtract the same whole seconds shown on the finish card. Keep raw delta for motion.
 if(state.finished&&Number.isFinite(state.elapsed)){
  state={...state,delta:state.goal-1000*Math.floor(state.elapsed/1000)};
 }
 if(state.finished&&state.delta===0)return '準時達標！';
 const label=state.finished?(state.delta>0?'達標 · 快 ':'比目標慢 '):(state.delta>0?'跑者領先 ':'跑者落後 ');
 return label+(Math.abs(state.delta)<1000?'不到 1 秒':hms(state.delta));
}
let studio;
function attach(p,T){
 const dog=model(T,p.minutes);
 p.dog=dog;
 if(!studio){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
  renderer.setSize(192,192,false);
  const stage=new T.Scene(),lens=new T.OrthographicCamera(-1.68,1.68,1.68,-1.68,.1,50);
  lens.position.set(5,3,5);lens.lookAt(0,1.35,0);
  const key=new T.DirectionalLight(0xfff3dc,2.5);key.position.set(4,6,5);
  stage.add(new T.HemisphereLight(0xfffafa,0xffdfbb,2),key);
  studio={stage,lens,renderer};
 }
 const {stage,lens,renderer}=studio;
 const poses=new Map();
 p.sprite=(frame,running)=>{
  const n=frame%20+(running?0:20);
  if(!poses.has(n)){
   const root=dog.root;
   stage.add(root);root.position.set(0,0,0);root.rotation.set(0,0,0);root.scale.setScalar(1);
   dog.pose(n*Math.PI*2/(20*9.5),running);
   renderer.render(stage,lens);stage.remove(root);
   const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
   canvas.getContext('2d').drawImage(renderer.domElement,0,0);
   poses.set(n,canvas);
  }
  return poses.get(n);
 };
 p.dispose=()=>{
  dog.root.removeFromParent();
  const assets=new Set();
  dog.root.traverse(o=>{if(o.isMesh){assets.add(o.geometry);assets.add(o.material);if(o.material.map)assets.add(o.material.map)}});
  for(const a of assets)a.dispose();
  poses.clear();
 };
}
function place(p,scene,anchor,yaw,scale,side,beat){
 const {gap,waiting,done}=p.state;
 if(gap==null||Math.abs(gap)>18||waiting)return;
 const root=p.dog.root;
 scene.add(root);
 root.position.set(anchor.x+side*Math.cos(yaw)-gap*Math.sin(yaw),anchor.y,
                   anchor.z-side*Math.sin(yaw)-gap*Math.cos(yaw));
 // Face the incoming runner, then turn toward the finish camera together.
 const greeting=done?Math.min(1,Math.max(0,1+gap/8)):0;
 root.rotation.set(0,yaw+(beat?beat.facing:0)-(!beat&&done?Math.PI*(1-greeting)+.44*greeting:0),0);root.scale.setScalar(scale);
 p.dog.pose(p.frame/30,!done,Math.abs(gap)<3?-.35*Math.sign(side):0,beat??p.gesture);
}
function draw(c,p,phase,complete){
 const s=p.state,ending=phase==='outro',scene=phase==='scene';
 const x=ending?42:scene?396:357,y=ending?(complete?580:584):10;
 const width=ending?488:472;
 c.save();
 c.fillStyle='#10383e';c.fillRect(x,y,width,96);c.fillStyle='#faba59';c.fillRect(x,y,5,96);
 c.fillStyle='#e5efe5';c.beginPath();c.arc(x+56,y+48,42,0,Math.PI*2);c.fill();
 c.drawImage(p.sprite(p.frame,!s.waiting&&!s.done&&!ending),x+8,y,96,96);
 c.textAlign='left';c.textBaseline='middle';
 c.font='bold 17px system-ui';c.fillStyle='#ffd487';
 const call=!scene?'黃金獵犬配速員':s.waiting?'一起出發！':s.stopped?'辛苦了！':s.finished?(s.delta>=0?'達標啦！':'完賽啦！'):
  s.done?'終點等你！':s.gap==null?'等你回來！':Math.abs(s.gap)<3?'並肩跑！':s.delta>0?'換我追你！':'追上我！';
 c.fillText(call+'   '+hms(p.goal)+'   ·   '+p.pace,x+111,y+26,width-123);
 c.font='800 24px system-ui';c.fillStyle='white';
 c.fillText(caption(s),x+111,y+61,236);
 c.font='bold 15px system-ui';c.fillStyle='#abebdb';
 if(s.waiting||s.done){
  c.fillText(s.done?'配速員已完賽':'起跑線',x+355,y+61,110);
 }else{
  const km=m=>m==null?'—':(m/1000).toFixed(2)+' km';
  c.fillText('跑者  '+km(s.runnerS),x+340,y+51,124);
  c.fillText('配速  '+km(s.s),x+340,y+75,124);
 }
 c.restore();
}
return {photoBeat,hms,finishGreeting,runnerReply,reaction,create,exchanges,insertExchanges,attach,place,draw,caption,targets};
})();
