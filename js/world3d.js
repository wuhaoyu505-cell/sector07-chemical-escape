/* ==========================================================================
   world3d.js — 五区域无缝互联高精度第一人称 3D 化工厂
   - PMREMGenerator 工业环境反射贴图（IBL）提升金属/瓷砖/水洼物理真实度
   - 新增房间 3：危化品分储与 Ex 防爆库房（GHS标签桶/围堰/金属钠干砂堆/防爆工具架）
   - 全厂细节：国标着色管道/消防喷淋头/安全出口灯箱/悬浮微尘/转椅/高架走道/铁丝围网/体积光束
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  // 原洗消间(room3)与室外厂区(room4)因插入新房间3(14m长)统一向 -Z 平移 14m
  var Z_SHIFT = -14.0;

  var renderer = null;
  var postFX = null;
  var scene = null;
  var camera = null;
  var flashlight = null;
  var flashlightSpill = null;
  var flashTarget = null;
  var flashEnabled = true;
  var titlePreviewActive = false;
  var prevCamYaw = 0;
  var prevCamPitch = 0;
  var handLagX = 0;
  var handLagY = 0;
  var rafId = null;
  var lastTime = 0;
  var ultraQuality = true;

  var interactables = [];
  var markersMeta = [];
  var occluders = []; // 大型不透明实体遮挡物（如 2 号房巨型反应釜），防止背后标签透视贴在前面物体上！
  var markerRaycaster = null;
  var _tmpVecA = null;
  var _tmpVecB = null;
  var _tmpVecC = null;

  var dyn = {
    // 故障日光灯频闪组 + 旋转警戒红灯组 + 远景航空障碍灯
    flickerLights: [],
    redSpinners: [],
    aviationLights: [],
    // Room 1
    door1L: null, door1R: null, beacon1: null, beacon1Light: null, beacon1Halo: null, keypadLed: null,
    // Room 2 (自定义着色器火舌 + 3层立体舞动火舌片 + 380V 蓝白电弧闪电 + 速度拉丝弹跳火星 + 火光映照底烟 + 浓黑炭烟)
    fireGroup: null, fireLight: null, fireCoreSprite: null, flameTongues: [], arcLight: null, arcFlashSprite: null, arcBolts: [], arcTimer: 0,
    flamePoints: null, flameData: null, flameMat: null,
    sparkLines: null, sparkVel: null, sparkPosData: null,
    smokePoints: null, smokeData: null, warmSmokePoints: null, warmSmokeData: null,
    lotoWheel: null, lotoLed: null, lotoPadlock: null, benchMeter: null,
    door2L: null, door2R: null, beacon2: null, beacon2Light: null, beacon2Halo: null,
    // Room 3 (NEW: Hazmat & Ex Vault)
    sodiumGlow: null, sodiumVapor: null, sodiumVaporData: null, sandMound: null, rackExWrench: null,
    latchWheel: null, latchLed: null,
    doorHL: null, doorHR: null, beaconH: null, beaconHLight: null, beaconHHalo: null,
    // Room 4 (Decon Airlock, id=room3)
    barrelsGroup: null, acidVapor: null, acidVaporData: null, fanBlades: null, fanLed: null, showerWater: null, showerActive: false,
    door3L: null, door3R: null, beacon3: null, beacon3Light: null, beacon3Halo: null,
    // Room 5 (Yard, id=room4)
    windsockMesh: null, windsockBasePos: null,
    chlorinePoints: null, chlorineBase: null, chlorineUpperPoints: null, chlorineUpperBase: null,
    rainLines: null, rainData: null,
    upwindBeacon: null,
    // 全局悬浮工业微尘（自定义近距离淡出着色器，杜绝白色幽灵大球！）
    dustPoints: null,
    // 第一人称写实真人双手：右手持精密滚花战术手电筒 + 左手持应急道具/自然待机 + 双手举戴 SCBA 面罩
    vmRoot: null, vmRightTorch: null, vmTorchTip: null, vmTorchLens: null, vmTorchGlow: null, vmTorchBeam: null,
    vmLeftIdleHand: null, vmFillLight: null,
    vmScbaMask: null, maskDonProgress: null,
    vmExtinguisher: null, vmPowderPoints: null, vmPowderVel: null,
    vmWrench: null, vmGasMeter: null, vmLotoKit: null,
    doorSteam: null, doorSteamData: null, doorSteamTimer: 0,
    extSprayActive: false, wrenchTurnActive: false, fireScaleOverride: null
  };

  function tagInteractable(obj, hotspotId, label, roomId, anchorPos) {
    obj.userData.hotspotId = hotspotId;
    obj.userData.label = label;
    obj.userData.roomId = roomId;
    interactables.push(obj);
    markersMeta.push({
      hotspotId: hotspotId,
      label: label,
      roomId: roomId,
      anchor: anchorPos.clone(),
      el: null
    });
    return obj;
  }

  function makeBox(w, h, d, mat, x, y, z, cast, recv) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (cast) m.castShadow = true;
    if (recv !== false) m.receiveShadow = true;
    return m;
  }

  // 严格物理 PBR 材质封装：若含 calibrated roughnessMap 则强制 roughness=1.0（绝不双乘！），支持 color 覆盖与物理清漆水膜 clearcoat！
  function makePbrMat(setObj, opts) {
    var o = opts || {};
    var hasRghMap = !!setObj.roughnessMap;
    var cfg = {
      map: setObj.map,
      roughnessMap: hasRghMap ? setObj.roughnessMap : null,
      roughness: typeof o.roughness === 'number' ? o.roughness : (hasRghMap ? 1.0 : 0.85),
      metalness: typeof o.metalness === 'number' ? o.metalness : 0.0,
      envMapIntensity: typeof o.envMapIntensity === 'number' ? o.envMapIntensity : 1.0
    };
    if (o.color !== undefined) cfg.color = o.color;
    if (o.transparent) {
      cfg.transparent = true;
      if (typeof o.opacity === 'number') cfg.opacity = o.opacity;
      if (o.depthWrite !== undefined) cfg.depthWrite = o.depthWrite;
    }
    if (setObj.normalMap) {
      var ns = typeof o.normalScale === 'number' ? o.normalScale : 1.0;
      cfg.normalMap = setObj.normalMap;
      cfg.normalScale = new THREE.Vector2(ns, ns);
    } else if (setObj.bumpMap) {
      cfg.bumpMap = setObj.bumpMap;
      cfg.bumpScale = o.bumpScale || 0.03;
    }
    if (o.physical && THREE.MeshPhysicalMaterial) {
      cfg.clearcoat = typeof o.clearcoat === 'number' ? o.clearcoat : 1.0;
      cfg.clearcoatRoughness = typeof o.clearcoatRoughness === 'number' ? o.clearcoatRoughness : 0.12;
      if (o.clearcoatRoughnessMap) cfg.clearcoatRoughnessMap = o.clearcoatRoughnessMap;
      return new THREE.MeshPhysicalMaterial(cfg);
    }
    return new THREE.MeshStandardMaterial(cfg);
  }

  // 线性暗部校准工业环境反射贴图（PMREM IBL）：比此前压暗 ~4 倍至真实暗黑厂房线性亮度，彻底消除白银牛奶不锈钢！
  function buildIndustrialEnvMap(webglRenderer) {
    try {
      var pmrem = new THREE.PMREMGenerator(webglRenderer);
      pmrem.compileEquirectangularShader();
      var envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x010203);

      var ceilBounce   = new THREE.MeshBasicMaterial({ color: 0x05080b });
      var tubeStripMat = new THREE.MeshBasicMaterial({ color: 0x222e36 });
      var dimWallMat   = new THREE.MeshBasicMaterial({ color: 0x040608 });
      var sideWallMat  = new THREE.MeshBasicMaterial({ color: 0x030406 });
      var warmBounce   = new THREE.MeshBasicMaterial({ color: 0x1a0e06 });
      var redAccent    = new THREE.MeshBasicMaterial({ color: 0x1a0404 });
      var floorDark    = new THREE.MeshBasicMaterial({ color: 0x010202 });

      envScene.add(makeBox(16, 0.4, 16, ceilBounce, 0, 7.2, 0));
      envScene.add(makeBox(12, 0.35, 1.4, tubeStripMat, 0, 6.2, -3.2));
      envScene.add(makeBox(12, 0.35, 1.4, tubeStripMat, 0, 6.2, 3.2));
      envScene.add(makeBox(16, 5.2, 0.4, dimWallMat, 0, 2.4, -7.5));
      envScene.add(makeBox(16, 5.2, 0.4, dimWallMat, 0, 2.4, 7.5));
      envScene.add(makeBox(0.4, 5.2, 16, sideWallMat, -7.5, 2.4, 0));
      envScene.add(makeBox(0.4, 5.2, 16, sideWallMat, 7.5, 2.4, 0));
      envScene.add(makeBox(2.4, 2.2, 2.4, warmBounce, -6.5, 2.2, -1.2));
      envScene.add(makeBox(1.4, 1.4, 1.4, redAccent, 6.4, 4.4, -2.5));
      envScene.add(makeBox(16, 0.4, 16, floorDark, 0, -2.6, 0));

      var rt = pmrem.fromScene(envScene, 0.085);
      pmrem.dispose();
      return rt.texture;
    } catch (e) {
      return null;
    }
  }

  // 轻量高反射积水洼贴花（Standard 材质低着色器开销，同样呈现清晰暗黑镜面水光！）
  function addFloorPuddle(x, z, sx, sz, rotY) {
    var T = Sector7.Textures3D;
    var mat = new THREE.MeshStandardMaterial({
      color: 0x05080b,
      map: T.puddleDecal(),
      transparent: true,
      opacity: 0.72,
      roughness: 0.04,
      metalness: 0.0,
      envMapIntensity: 2.0,
      depthWrite: false
    });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(sx || 2.0, sz || 1.6), mat);
    m.rotation.x = -Math.PI / 2;
    if (rotY) m.rotation.z = rotY;
    m.position.set(x, 0.012, z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  // 真实工字钢 H 型结构柱 + 螺栓底脚板 + 顶部电缆桥架 + 国标着色工艺管线 + 墙面穿线盒与百叶风口
  function addIndustrialFraming(xHalf, zStart, zEnd, height, stepZ) {
    var T = Sector7.Textures3D;
    // 移除硬编码 roughness 覆写，让 rustedBeamSet 绝对物理 roughnessMap 直接驱动绝不双乘！
    var beamMat = makePbrMat(T.rustedBeamSet(1, 2), { metalness: 0.72, normalScale: 1.10, envMapIntensity: 1.05 });
    var skirtMat = makePbrMat(T.rustedBeamSet(4, 1), { metalness: 0.44, normalScale: 0.90 });
    var firePipeMat = new THREE.MeshStandardMaterial({ color: 0x5c1e1e, metalness: 0.48, roughness: 0.52 });
    var gasPipeMat = new THREE.MeshStandardMaterial({ color: 0x947018, metalness: 0.56, roughness: 0.42 });
    var waterPipeMat = new THREE.MeshStandardMaterial({ color: 0x1c593c, metalness: 0.56, roughness: 0.42 });
    var conduitMat = new THREE.MeshStandardMaterial({ color: 0x45525c, metalness: 0.78, roughness: 0.42 });
    var flangeMat = makePbrMat(T.rustedBeamSet(1, 1), { metalness: 0.78, normalScale: 0.95 });
    var ventMat = new THREE.MeshStandardMaterial({ map: T.ceilingVentTex(), roughness: 0.62, metalness: 0.52 });

    var len = Math.abs(zStart - zEnd);
    var midZ = (zStart + zEnd) / 2;

    // 墙脚防撞踢脚线（带斜角立体轮廓）
    scene.add(makeBox(0.10, 0.18, len, skirtMat, -xHalf + 0.05, 0.09, midZ, false, true));
    scene.add(makeBox(0.10, 0.18, len, skirtMat, xHalf - 0.05, 0.09, midZ, false, true));

    // 真实 H 型工字钢立柱（翼缘 + 凹陷腹板 + 螺栓柱脚钢板）+ 屋顶钢桁架横梁
    for (var z = zStart; z >= zEnd; z -= stepZ) {
      [-1, 1].forEach(function (side) {
        var cx = side * (xHalf - 0.13);
        // 腹板 + 前后翼缘组成真实工字钢截面！
        scene.add(makeBox(0.22, height, 0.06, beamMat, cx, height / 2, z, true, true));
        scene.add(makeBox(0.26, height, 0.045, beamMat, cx, height / 2, z - 0.12, true, true));
        scene.add(makeBox(0.26, height, 0.045, beamMat, cx, height / 2, z + 0.12, true, true));
        // 底部柱脚加劲板
        scene.add(makeBox(0.36, 0.05, 0.40, flangeMat, cx, 0.025, z, false, true));
        // 梁柱斜撑三角托板（真实工业厂房标志性结构！）
        var brace = makeBox(0.55, 0.08, 0.12, beamMat, cx - side * 0.28, height - 0.34, z, false, true);
        brace.rotation.z = side * 0.72;
        scene.add(brace);
      });
      // 屋顶工字横梁（上下翼缘 + 腹板）
      scene.add(makeBox(xHalf * 2, 0.22, 0.08, beamMat, 0, height - 0.13, z, false, true));
      scene.add(makeBox(xHalf * 2, 0.04, 0.24, beamMat, 0, height - 0.24, z, false, true));
    }

    // 顶部金属桥架 + 双排强电穿线管（大幅提升空间层次与头顶真实感！）
    var trayX = Math.min(2.1, xHalf * 0.40);
    scene.add(makeBox(0.46, 0.05, len, flangeMat, trayX, height - 0.34, midZ, false, false));
    scene.add(makeBox(0.03, 0.10, len, flangeMat, trayX - 0.22, height - 0.31, midZ, false, false));
    scene.add(makeBox(0.03, 0.10, len, flangeMat, trayX + 0.22, height - 0.31, midZ, false, false));
    var cableMat = new THREE.MeshStandardMaterial({ color: 0x121619, roughness: 0.78, metalness: 0.12 });
    [-0.10, 0.0, 0.10].forEach(function (ox) {
      var cab = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, len, 8), cableMat);
      cab.rotation.x = Math.PI / 2;
      cab.position.set(trayX + ox, height - 0.30, midZ);
      scene.add(cab);
    });

    // 顶部偏置暗红消防喷淋主管 + 黄铜喷淋头
    var pipeX = -Math.min(2.2, xHalf * 0.42);
    var firePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, len, 10), firePipeMat);
    firePipe.rotation.x = Math.PI / 2;
    firePipe.position.set(pipeX, height - 0.28, midZ);
    scene.add(firePipe);
    var brassMat = new THREE.MeshStandardMaterial({ color: 0xb88b2e, metalness: 0.85, roughness: 0.28 });
    for (var sz = zStart - 2.2; sz > zEnd + 1.5; sz -= 4.2) {
      var spHead = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.052, 0.1, 8), brassMat);
      spHead.position.set(pipeX, height - 0.36, sz);
      scene.add(spHead);
    }

    // 两侧纵向着色彩管 + 法兰环 + 墙面镀锌电线套管与分线盒
    [
      { x: -xHalf + 0.42, mat: waterPipeMat, side: -1 },
      { x: xHalf - 0.42, mat: gasPipeMat, side: 1 }
    ].forEach(function (cfg) {
      var pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, len, 12), cfg.mat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(cfg.x, height - 0.38, midZ);
      scene.add(pipe);
      // 伴行细镀锌穿线管
      var cPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 8), conduitMat);
      cPipe.rotation.x = Math.PI / 2;
      cPipe.position.set(cfg.side * (xHalf - 0.06), 2.55, midZ);
      scene.add(cPipe);

      for (var fz = zStart - 1.5; fz > zEnd + 1.0; fz -= 3.2) {
        var flange = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.055, 12), flangeMat);
        flange.rotation.x = Math.PI / 2;
        flange.position.set(cfg.x, height - 0.38, fz);
        scene.add(flange);
        // 墙面分线盒
        scene.add(makeBox(0.08, 0.15, 0.12, conduitMat, cfg.side * (xHalf - 0.05), 2.55, fz, false, true));
      }
      // 墙面高处 HVAC 百叶排风口
      var vent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.92), ventMat);
      vent.position.set(cfg.side * (xHalf - 0.04), height - 0.88, midZ + cfg.side * 1.6);
      scene.add(vent);
    });
  }

  function addWallStencil(codeText, subText, x, y, z, ry) {
    var tex = Sector7.Textures3D.zoneStencil(codeText, subText);
    var mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.82),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    mesh.position.set(x, y, z);
    if (ry) mesh.rotation.y = ry;
    scene.add(mesh);
  }

  // 实体 3D 哑光搪瓷铆钉金属铭牌（三通道 PBR：绝不因强手电直射发白过曝！）
  function addSign(parent, title, sub, bg, accent, w, h, x, y, z, ry) {
    var set = Sector7.Textures3D.safetySignSet(title, sub, bg, accent);
    var holder = new THREE.Group();
    holder.position.set(x, y, z);
    if (ry) holder.rotation.y = ry;

    var backMat = new THREE.MeshStandardMaterial({ color: 0x161c20, metalness: 0.70, roughness: 0.62 });
    var backing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.024), backMat);
    backing.position.z = -0.014;
    holder.add(backing);

    var mat = new THREE.MeshStandardMaterial({
      map: set.map,
      normalMap: set.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: set.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      emissive: new THREE.Color(accent || '#6a828c'),
      emissiveMap: set.map,
      emissiveIntensity: 0.014
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.z = 0.002;
    holder.add(mesh);

    parent.add(holder);
    return holder;
  }

  // 写实吊杆式工业防爆双管日光灯架（向下定向 SpotLight 光池！绝不向上漏光照亮压型顶棚，保留深邃压迫感！）
  function addCeilingLight(x, y, z, colorHex, intensity, distance, shouldFlicker) {
    var hoodMat = new THREE.MeshStandardMaterial({ color: 0x1a2025, metalness: 0.70, roughness: 0.56 });
    var rodMat  = new THREE.MeshStandardMaterial({ color: 0x354048, metalness: 0.78, roughness: 0.40 });
    var fixture = new THREE.Group();
    fixture.position.set(x, y - 0.10, z);

    [-0.58, 0.58].forEach(function (rx) {
      var rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), rodMat);
      rod.position.set(rx, 0.08, 0);
      fixture.add(rod);
    });
    fixture.add(makeBox(1.58, 0.055, 0.32, hoodMat, 0, 0.01, 0, false, false));
    var lipF = makeBox(1.58, 0.025, 0.12, hoodMat, 0, -0.035, 0.18, false, false);
    lipF.rotation.x = 0.55;
    fixture.add(lipF);
    var lipB = makeBox(1.58, 0.025, 0.12, hoodMat, 0, -0.035, -0.18, false, false);
    lipB.rotation.x = -0.55;
    fixture.add(lipB);

    var baseCol = new THREE.Color(colorHex || 0xbcd4dc);
    var tubeMat = new THREE.MeshBasicMaterial({ color: baseCol.clone() });
    [-0.065, 0.065].forEach(function (tz) {
      var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.44, 10), tubeMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(0, -0.038, tz);
      fixture.add(tube);
    });
    scene.add(fixture);

    // 真实向下聚光光池（彻底消灭顶棚反光泛白，让地板/工作台形成明暗分明的 RE Engine 光池！）
    var baseInt = (intensity || 0.30) * 2.15;
    var light = new THREE.SpotLight(colorHex || 0xbcd4dc, baseInt, (distance || 8.2) * 1.25, Math.PI / 2.25, 0.88, 1.75);
    light.position.set(x, y - 0.18, z);
    var lTarget = new THREE.Object3D();
    lTarget.position.set(x, 0, z);
    scene.add(light);
    scene.add(lTarget);
    light.target = lTarget;

    var hazeSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: Sector7.Textures3D.lightBeamHaze(),
      color: baseCol,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    hazeSprite.position.set(x, y - 0.55, z);
    hazeSprite.scale.set(2.3, 1.35, 1);
    scene.add(hazeSprite);

    if (shouldFlicker !== false) {
      dyn.flickerLights.push({
        light: light,
        tubeMat: tubeMat,
        haze: hazeSprite,
        baseCol: baseCol,
        baseInt: baseInt,
        timer: 1.5 + Math.random() * 5.0,
        stutterLeft: 0,
        seed: Math.random() * 100
      });
    }
    return light;
  }

  // 写实 Ex 防爆半球罩旋转红光警灯（紧致深红光束锥角 Math.PI/5.5 + 压低泛光底噪，扫墙锐利而不泛粉白！）
  function addRotatingRedBeacon(x, y, z, speed) {
    var T = Sector7.Textures3D;
    var pivot = new THREE.Group();
    pivot.position.set(x, y, z);

    var castMetal = new THREE.MeshStandardMaterial({ color: 0x1a2024, metalness: 0.78, roughness: 0.42 });
    var cageMat = new THREE.MeshStandardMaterial({ color: 0x101418, metalness: 0.85, roughness: 0.36 });

    var flange = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.032, 16), castMetal);
    flange.position.y = -0.012;
    pivot.add(flange);
    var collar = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.105, 0.028, 16), castMetal);
    collar.position.y = -0.04;
    pivot.add(collar);

    var glassDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 22, 14, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({
        color: 0xb8120c,
        emissive: 0xd91610,
        emissiveIntensity: 1.35,
        roughness: 0.12,
        metalness: 0.05,
        transparent: true,
        opacity: 0.76
      })
    );
    glassDome.position.y = -0.048;
    pivot.add(glassDome);

    var cageRing = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.006, 6, 20), cageMat);
    cageRing.rotation.x = Math.PI / 2;
    cageRing.position.y = -0.058;
    pivot.add(cageRing);
    for (var ci = 0; ci < 2; ci++) {
      var arch = new THREE.Mesh(new THREE.TorusGeometry(0.113, 0.006, 6, 18, Math.PI), cageMat);
      arch.rotation.x = Math.PI;
      arch.rotation.y = (ci * Math.PI) / 2;
      arch.position.y = -0.052;
      pivot.add(arch);
    }

    var spinner = new THREE.Group();
    spinner.position.y = -0.082;
    var filament = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd2be })
    );
    spinner.add(filament);
    var reflector = new THREE.Mesh(
      new THREE.SphereGeometry(0.064, 14, 10, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.18, Math.PI * 0.64),
      new THREE.MeshStandardMaterial({ color: 0xeaf4fa, metalness: 0.96, roughness: 0.10, side: THREE.DoubleSide })
    );
    spinner.add(reflector);
    pivot.add(spinner);

    var haloMat = new THREE.SpriteMaterial({
      map: T.redBeaconHalo(),
      color: 0xef261e,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var haloSprite = new THREE.Sprite(haloMat);
    haloSprite.position.y = -0.092;
    haloSprite.scale.set(1.45, 1.45, 1);
    pivot.add(haloSprite);

    scene.add(pivot);

    // 紧致纯正深红扫墙光束（省去冗余点光源 fillLight，由自发光穹顶+柔晕精灵承接局部发光，全场景立省 4 个实时动态光源！）
    var spot = new THREE.SpotLight(0xc20a08, 2.45, 15.5, Math.PI / 6.2, 0.62, 1.65);
    spot.position.set(x, y - 0.16, z);
    var spotTarget = new THREE.Object3D();
    spotTarget.position.set(x + 5.0, y - 2.3, z);
    scene.add(spot);
    scene.add(spotTarget);
    spot.target = spotTarget;

    dyn.redSpinners.push({
      spinner: spinner,
      spot: spot,
      spotTarget: spotTarget,
      fillLight: null,
      halo: haloSprite,
      domeMat: glassDome.material,
      origin: new THREE.Vector3(x, y, z),
      angle: Math.random() * Math.PI * 2,
      speed: speed || 2.3
    });
    return pivot;
  }

  // 重型防爆气密隔墙与双开装甲门（按块等比克隆墙面 UV 杜绝门楣挤压闪烁 + 光学平整铆钉钢门 + 深色夹丝安全玻璃）
  function buildPartitionWallWithDoor(zPos, width, height, wallMat, hazardMat, doorId, doorLabel, roomId) {
    var T = Sector7.Textures3D;
    var halfW = width / 2;
    var doorHalf = 1.45;
    var doorH = 2.85;
    var sideW = halfW - doorHalf;

    // 克隆墙面材质并按实际几何宽高缩放平铺比例，彻底消灭门楣上方的挤压细条摩尔纹！
    function makeScaledWallMat(boxW, boxH) {
      var m = wallMat.clone();
      var rx = Math.max(0.5, boxW / 3.4);
      var ry = Math.max(0.25, boxH / 4.0);
      ['map', 'normalMap', 'roughnessMap'].forEach(function (k) {
        if (wallMat[k]) {
          var t = wallMat[k].clone();
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(rx, ry);
          // 门楣从墙体顶部截出，确保瓷砖墙门楣显示顶部钢板区而非被压扁的小瓷砖！
          if (boxH < 2.0) t.offset.set(0, 1.0 - ry);
          t.needsUpdate = true;
          m[k] = t;
        }
      });
      return m;
    }

    if (sideW > 0.05) {
      var sideMat = makeScaledWallMat(sideW, height);
      scene.add(makeBox(sideW, height, 0.46, sideMat, -(doorHalf + sideW / 2), height / 2, zPos, false, true));
      scene.add(makeBox(sideW, height, 0.46, sideMat, (doorHalf + sideW / 2), height / 2, zPos, false, true));
    }
    var topH = height - doorH;
    if (topH > 0.05) {
      var topMat = makeScaledWallMat(doorHalf * 2, topH);
      scene.add(makeBox(doorHalf * 2, topH, 0.46, topMat, 0, doorH + topH / 2, zPos, false, true));
    }

    var frameSteel = makePbrMat(T.rustedBeamSet(1, 2), { metalness: 0.72, normalScale: 1.0 });
    var frameMat = makePbrMat(T.hazardStripeSet(3, 1), { metalness: 0.14, normalScale: 0.8 });
    scene.add(makeBox(0.24, doorH + 0.18, 0.56, frameSteel, -doorHalf - 0.02, (doorH + 0.18) / 2, zPos, true, true));
    scene.add(makeBox(0.24, doorH + 0.18, 0.56, frameSteel, doorHalf + 0.02, (doorH + 0.18) / 2, zPos, true, true));
    scene.add(makeBox(doorHalf * 2 + 0.52, 0.24, 0.58, frameSteel, 0, doorH + 0.12, zPos, true, true));
    scene.add(makeBox(0.06, doorH, 0.59, frameMat, -doorHalf + 0.08, doorH / 2, zPos, false, true));
    scene.add(makeBox(0.06, doorH, 0.59, frameMat, doorHalf - 0.08, doorH / 2, zPos, false, true));

    var exitBox = makeBox(1.06, 0.34, 0.15, new THREE.MeshStandardMaterial({ color: 0x101c16, metalness: 0.50, roughness: 0.62 }), -2.35, doorH + 0.28, zPos + 0.28);
    scene.add(exitBox);
    var exitFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.28),
      new THREE.MeshStandardMaterial({ map: T.exitSign(), emissive: 0x1f9968, emissiveMap: T.exitSign(), emissiveIntensity: 0.48, roughness: 0.45 })
    );
    exitFace.position.set(-2.35, doorH + 0.28, zPos + 0.36);
    scene.add(exitFace);

    // 光学平整烤漆装甲钢门（roughness=1.0 由校准 roughnessMap 驱动，彻底消除皱铝箔蜡质感！）
    var doorMat = makePbrMat(T.paintedSteelSet('#253038', 1, 2), { metalness: 0.55, normalScale: 0.9, envMapIntensity: 1.0 });
    var panelMat = makePbrMat(T.paintedSteelSet('#1a2228', 1, 1), { metalness: 0.52, normalScale: 0.85, envMapIntensity: 0.95 });
    var barMat = makePbrMat(T.brushedStainlessSet(2, 1), { metalness: 0.86, normalScale: 0.45, envMapIntensity: 1.25 });
    // 真实低反光深色夹丝安全玻璃（metalness=0.05 非镜面塑料！）
    var glassPortMat = new THREE.MeshStandardMaterial({ color: 0x0b141a, roughness: 0.16, metalness: 0.06, transparent: true, opacity: 0.78, envMapIntensity: 1.1 });

    var doorGroup = new THREE.Group();
    doorGroup.position.set(0, 0, zPos);

    function buildDoorLeaf(sign) {
      var leaf = new THREE.Group();
      var cx = sign * (doorHalf / 2);
      leaf.add(makeBox(doorHalf, doorH, 0.18, doorMat, cx, doorH / 2, 0, true, true));
      leaf.add(makeBox(doorHalf * 0.74, 0.72, 0.21, panelMat, cx, 0.72, 0, false, true));
      // 夹丝装甲玻璃视窗
      leaf.add(makeBox(0.56, 0.68, 0.22, frameSteel, cx, 1.98, 0, true, true));
      leaf.add(makeBox(0.44, 0.56, 0.23, glassPortMat, cx, 1.98, 0, false, false));
      leaf.add(makeBox(0.44, 0.025, 0.24, frameSteel, cx, 1.98, 0));
      leaf.add(makeBox(0.025, 0.56, 0.24, frameSteel, cx, 1.98, 0));
      // 不锈钢防恐慌横向推杆（带支架座）
      leaf.add(makeBox(doorHalf * 0.78, 0.055, 0.04, barMat, cx, 1.18, 0.16, true, true));
      leaf.add(makeBox(0.06, 0.10, 0.09, frameSteel, cx - 0.44, 1.18, 0.12));
      leaf.add(makeBox(0.06, 0.10, 0.09, frameSteel, cx + 0.44, 1.18, 0.12));
      // 顶部液压闭门器缸体与连杆
      leaf.add(makeBox(0.38, 0.09, 0.09, frameSteel, cx + sign * 0.22, 2.66, 0.12));
      var piston = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 8), barMat);
      piston.rotation.z = Math.PI / 2 - sign * 0.22;
      piston.position.set(cx - sign * 0.14, 2.72, 0.12);
      leaf.add(piston);
      leaf.add(makeBox(doorHalf * 0.90, 0.24, 0.20, frameMat, cx, 0.18, 0, false, true));
      leaf.add(makeBox(0.04, doorH, 0.20, new THREE.MeshStandardMaterial({ color: 0x0b0e11, roughness: 0.92 }), sign * 0.02, doorH / 2, 0));
      return leaf;
    }

    var leftLeaf = buildDoorLeaf(-1);
    var rightLeaf = buildDoorLeaf(1);

    doorGroup.add(leftLeaf);
    doorGroup.add(rightLeaf);
    scene.add(doorGroup);

    var doorMarkerX = (doorId === 'r2_door') ? -0.58 : 0;
    var doorMarkerY = (doorId === 'r2_door') ? 2.98 : 2.52;
    tagInteractable(doorGroup, doorId, doorLabel, roomId, new THREE.Vector3(doorMarkerX, doorMarkerY, zPos + 0.35));

    var bulkGroup = new THREE.Group();
    bulkGroup.position.set(0, doorH + 0.36, zPos + 0.28);
    var bulkMetal = new THREE.MeshStandardMaterial({ color: 0x1a2024, metalness: 0.78, roughness: 0.40 });
    var bulkFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.04, 16), bulkMetal);
    bulkFlange.rotation.x = Math.PI / 2;
    bulkGroup.add(bulkFlange);

    var beaconMat = new THREE.MeshStandardMaterial({
      color: 0xc92222,
      emissive: 0xd92622,
      emissiveIntensity: 1.55,
      roughness: 0.16,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86
    });
    var beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.082, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      beaconMat
    );
    beacon.rotation.x = Math.PI / 2;
    beacon.position.z = 0.015;
    bulkGroup.add(beacon);

    for (var bg = 0; bg < 2; bg++) {
      var bArc = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.005, 6, 16, Math.PI), bulkMetal);
      bArc.rotation.x = Math.PI / 2;
      bArc.rotation.z = (bg * Math.PI) / 2;
      bArc.position.z = 0.015;
      bulkGroup.add(bArc);
    }

    var haloSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: Sector7.Textures3D.softGlowSprite(),
      color: 0xd92622,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    haloSprite.position.z = 0.095;
    haloSprite.scale.set(0.68, 0.68, 1);
    bulkGroup.add(haloSprite);
    scene.add(bulkGroup);

    // 门顶状态灯由自发光罩 + 柔光晕精灵呈现，省去 4 个低效小点光源大幅提升全场景着色器帧率！
    return { left: leftLeaf, right: rightLeaf, beacon: beacon, light: null, halo: haloSprite };
  }

  /* ------------------------------------------------------------------------
     构建 ROOM 1：中控值班室 (z: +4.5 .. -5.5, x: -5.5 .. +5.5)
     ------------------------------------------------------------------------ */
  function buildRoom1() {
    var T = Sector7.Textures3D;
    var wallMat = makePbrMat(T.concreteWallSet(3, 1), { normalScale: 1.05, metalness: 0.0 });
    var floorMat = makePbrMat(T.concreteFloorSet(4, 4), { normalScale: 0.90, metalness: 0.0, envMapIntensity: 1.35 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(4, 4), { normalScale: 0.85, metalness: 0.06, envMapIntensity: 0.6 });
    var hazard = T.hazardStripe(3, 1);

    scene.add(makeBox(11, 0.2, 10, floorMat, 0, -0.1, -0.5, false, true));
    scene.add(makeBox(11, 0.2, 10, ceilMat, 0, 3.9, -0.5, false, false));
    scene.add(makeBox(11, 4.0, 0.35, wallMat, 0, 1.9, 4.65, false, true));
    scene.add(makeBox(0.35, 4.0, 10, wallMat, -5.65, 1.9, -0.5, false, true));
    scene.add(makeBox(0.35, 4.0, 10, wallMat, 5.65, 1.9, -0.5, false, true));

    addIndustrialFraming(5.5, 3.5, -4.5, 3.85, 4.0);
    addWallStencil('ZONE-01', 'SECTOR-07 中控值班室', 5.44, 2.55, -0.6, -Math.PI / 2);

    addFloorPuddle(-1.2, -3.9, 2.3, 1.5, 0.4);
    addFloorPuddle(-3.8, 1.9, 1.8, 1.3, -0.6);

    addCeilingLight(0, 3.78, 1.2, 0xc4dce2, 0.30, 7.8, true);
    addCeilingLight(0, 3.78, -3.1, 0xc4dce2, 0.24, 7.2, true);
    addRotatingRedBeacon(3.6, 3.78, -3.6, 2.1);

    // 写实 5 爪带滚轮人体工学中控转椅（暗色织物面料 + 背部骨架 + 向右挪离镜头近景！）
    var chairFabric = makePbrMat(T.wovenFabricSet(), { color: 0x20272e, normalScale: 0.90, metalness: 0.0, envMapIntensity: 0.45 });
    var chairChrome = new THREE.MeshStandardMaterial({ color: 0x525e66, metalness: 0.84, roughness: 0.34 });
    var chair = new THREE.Group();
    chair.position.set(1.56, 0, 1.12);
    chair.rotation.y = -0.96;
    for (var cl = 0; cl < 5; cl++) {
      var ca = (cl * Math.PI * 2) / 5;
      var legArm = makeBox(0.04, 0.035, 0.32, chairChrome, Math.sin(ca) * 0.16, 0.075, Math.cos(ca) * 0.16);
      legArm.rotation.y = ca;
      chair.add(legArm);
      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), chairFabric);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(Math.sin(ca) * 0.30, 0.035, Math.cos(ca) * 0.30);
      chair.add(wheel);
    }
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.40, 12), chairChrome);
    stem.position.y = 0.26;
    chair.add(stem);
    chair.add(makeBox(0.52, 0.08, 0.50, chairFabric, 0, 0.48, 0, true, true));
    // 椅背深色织物主垫 + 金属脊柱支撑杆 + 两侧包裹护翼（告别平整灰色纸板方块！）
    chair.add(makeBox(0.42, 0.50, 0.06, chairFabric, 0, 0.78, 0.24, true, true));
    chair.add(makeBox(0.06, 0.56, 0.035, chairChrome, 0, 0.76, 0.285));
    chair.add(makeBox(0.07, 0.46, 0.07, chairFabric, -0.23, 0.78, 0.22));
    chair.add(makeBox(0.07, 0.46, 0.07, chairFabric,  0.23, 0.78, 0.22));
    chair.add(makeBox(0.28, 0.12, 0.055, chairFabric, 0, 1.10, 0.24, true, true));
    [-0.27, 0.27].forEach(function (ax) {
      chair.add(makeBox(0.04, 0.20, 0.04, chairChrome, ax, 0.58, 0.05));
      chair.add(makeBox(0.06, 0.035, 0.34, chairFabric, ax, 0.69, 0.02));
    });
    scene.add(chair);

    // 地面黑色重型防踩线槽垫
    var rubberFloor = new THREE.MeshStandardMaterial({ color: 0x121619, roughness: 0.90, metalness: 0.0 });
    scene.add(makeBox(3.4, 0.03, 0.28, rubberFloor, 3.2, 0.015, -0.65, false, true));

    // 右侧墙面急停蘑菇开关箱 + 手动消防破玻报警盒
    var yelEstop = makePbrMat(T.paintedSteelSet('#9e7614', 1, 1), { metalness: 0.34, normalScale: 0.8 });
    scene.add(makeBox(0.14, 0.32, 0.24, yelEstop, 5.42, 1.35, 1.6, true, true));
    var estopBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 14), new THREE.MeshStandardMaterial({ color: 0x9e1a1a, roughness: 0.45 }));
    estopBtn.rotation.z = Math.PI / 2;
    estopBtn.position.set(5.33, 1.35, 1.6);
    scene.add(estopBtn);
    scene.add(makeBox(0.09, 0.22, 0.18, new THREE.MeshStandardMaterial({ color: 0x801818, roughness: 0.52, metalness: 0.25 }), 5.45, 1.38, -2.2));
    scene.add(makeBox(0.02, 0.10, 0.10, new THREE.MeshStandardMaterial({ color: 0x9aa4aa, roughness: 0.28 }), 5.40, 1.38, -2.2));

    // 1. 左侧中空高精度玻璃门 PPE 应急装备柜（写实气瓶涂装 + 精雕全面罩 + 带十字标应急药箱）(r1_ppe)
    var ppeGroup = new THREE.Group();
    ppeGroup.position.set(-4.92, 0, -0.3);
    var cabMat = makePbrMat(T.paintedSteelSet('#212b32', 1, 2), { metalness: 0.54, normalScale: 0.85 });
    var cabInnerMat = makePbrMat(T.paintedSteelSet('#11171c', 1, 1), { metalness: 0.35, normalScale: 0.7 });
    var yelMat = makePbrMat(T.paintedSteelSet('#967016', 2, 1), { metalness: 0.32, normalScale: 0.8 });
    var glassMat = new THREE.MeshStandardMaterial({ color: 0x6ea8b8, transparent: true, opacity: 0.12, roughness: 0.10, metalness: 0.05 });

    ppeGroup.add(makeBox(0.12, 2.36, 2.02, cabInnerMat, -0.46, 1.18, 0, false, true));
    ppeGroup.add(makeBox(0.92, 2.36, 0.1, cabMat, -0.06, 1.18, -0.98, true, true));
    ppeGroup.add(makeBox(0.92, 2.36, 0.1, cabMat, -0.06, 1.18, 0.98, true, true));
    ppeGroup.add(makeBox(0.96, 0.12, 2.1, yelMat, -0.05, 2.38, 0, true, true));
    ppeGroup.add(makeBox(0.96, 0.1, 2.1, yelMat, -0.05, 0.05, 0, false, true));
    ppeGroup.add(makeBox(0.76, 0.05, 1.88, cabMat, -0.05, 0.96, 0, false, true));
    ppeGroup.add(makeBox(0.04, 2.16, 0.05, yelMat, 0.39, 1.2, 0, false, false));
    ppeGroup.add(makeBox(0.04, 0.24, 0.03, chairChrome, 0.42, 1.26, -0.10));
    ppeGroup.add(makeBox(0.04, 0.24, 0.03, chairChrome, 0.42, 1.26, 0.10));
    ppeGroup.add(makeBox(0.03, 2.14, 1.86, glassMat, 0.37, 1.2, 0, false, false));

    var tankGoodMat = makePbrMat(T.cylindricalPaintSet('#b58d1c', false), { metalness: 0.36, normalScale: 0.6 });
    var tankOldMat  = makePbrMat(T.cylindricalPaintSet('#6b561c', false), { metalness: 0.28, normalScale: 0.7 });
    var chromeMat   = new THREE.MeshStandardMaterial({ color: 0xbcc8cf, metalness: 0.88, roughness: 0.22 });
    var maskMat     = new THREE.MeshStandardMaterial({ color: 0x161c21, roughness: 0.78, metalness: 0.04 });
    var visorGlass  = new THREE.MeshStandardMaterial({ color: 0x20353e, roughness: 0.14, metalness: 0.08 });

    [{ z: -0.48, mat: tankOldMat }, { z: 0.18, mat: tankGoodMat }].forEach(function (tk) {
      var cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.82, 20), tk.mat);
      cyl.position.set(0.02, 1.44, tk.z);
      cyl.castShadow = true;
      ppeGroup.add(cyl);
      var dome = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 12), tk.mat);
      dome.position.set(0.02, 1.85, tk.z);
      ppeGroup.add(dome);
      var strap = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.014, 6, 18), maskMat);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0.02, 1.38, tk.z);
      ppeGroup.add(strap);
      var valve = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.048, 0.14, 12), chromeMat);
      valve.position.set(0.02, 2.0, tk.z);
      ppeGroup.add(valve);
      var dial = new THREE.Mesh(new THREE.CircleGeometry(0.042, 14), new THREE.MeshStandardMaterial({ map: T.pressureDial(), roughness: 0.35 }));
      dial.rotation.y = Math.PI / 2;
      dial.position.set(0.18, 1.98, tk.z);
      ppeGroup.add(dial);
      // 精雕 SCBA 全面罩（橡胶边框 + 深色弧面视窗 + 供气需求阀，告别灰色保龄球！）
      var mGroup = new THREE.Group();
      mGroup.position.set(0.08, 0.50, tk.z);
      mGroup.rotation.y = Math.PI / 2;
      var mRim = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.024, 10, 20), maskMat);
      mRim.scale.set(0.92, 1.12, 0.72);
      mGroup.add(mRim);
      var mVisor = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), visorGlass);
      mVisor.rotation.x = Math.PI / 2;
      mVisor.scale.set(0.9, 1.05, 0.55);
      mGroup.add(mVisor);
      var mValve = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.06, 12), chromeMat);
      mValve.rotation.x = Math.PI / 2;
      mValve.position.set(0, -0.095, 0.04);
      mGroup.add(mValve);
      ppeGroup.add(mGroup);
    });
    // 带红十字标志与双金属搭扣的急救箱（告别纯白空白方盒！）
    var aidBox = new THREE.Group();
    aidBox.position.set(0.06, 0.52, 0.64);
    aidBox.add(makeBox(0.32, 0.22, 0.42, new THREE.MeshStandardMaterial({ color: 0x8f9aa0, roughness: 0.62, metalness: 0.1 }), 0, 0, 0, true, true));
    var crossMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 });
    aidBox.add(makeBox(0.01, 0.11, 0.034, crossMat, 0.162, 0, 0));
    aidBox.add(makeBox(0.01, 0.034, 0.11, crossMat, 0.162, 0, 0));
    aidBox.add(makeBox(0.02, 0.04, 0.03, chromeMat, 0.16, 0.08, -0.12));
    aidBox.add(makeBox(0.02, 0.04, 0.03, chromeMat, 0.16, 0.08, 0.12));
    ppeGroup.add(aidBox);

    var cabGlow = new THREE.PointLight(0xffdca0, 0.68, 3.4, 2.0);
    cabGlow.position.set(0.15, 2.12, 0);
    ppeGroup.add(cabGlow);

    addSign(ppeGroup, 'PPE 呼吸防护柜', 'SCBA / 28-30MPa', '#10181d', '#c78c1e', 1.4, 0.48, 0.42, 2.68, 0, Math.PI / 2);
    scene.add(ppeGroup);
    tagInteractable(ppeGroup, 'r1_ppe', 'PPE 装备柜', 'room1', new THREE.Vector3(-4.4, 1.65, -0.3));

    // 2. 中央工业控制台 + 4台深框 CRT + 真实弯管鹅颈 SpotLight 台灯 + 印刷书脊手册 (r1_desk)
    var deskGroup = new THREE.Group();
    deskGroup.position.set(-0.35, 0, -0.65);
    var steelDark = makePbrMat(T.paintedSteelSet('#1a2329', 2, 1), { metalness: 0.54, normalScale: 0.85, envMapIntensity: 1.0 });
    var steelTop = makePbrMat(T.paintedSteelSet('#26323a', 3, 1), { metalness: 0.48, normalScale: 0.75, envMapIntensity: 1.05 });
    deskGroup.add(makeBox(0.95, 0.88, 1.42, steelDark, -1.45, 0.44, 0, true, true));
    deskGroup.add(makeBox(0.95, 0.88, 1.42, steelDark, 1.45, 0.44, 0, true, true));
    deskGroup.add(makeBox(1.95, 0.72, 0.22, steelDark, 0, 0.48, -0.52, true, true));
    deskGroup.add(makeBox(4.06, 0.08, 1.68, steelTop, 0, 0.9, 0, true, true));
    [0.32, 0.60].forEach(function (dy) {
      deskGroup.add(makeBox(0.32, 0.025, 0.03, chairChrome, -1.45, dy, 0.72));
      deskGroup.add(makeBox(0.32, 0.025, 0.03, chairChrome, 1.45, dy, 0.72));
    });
    for (var sLed = 0; sLed < 4; sLed++) {
      deskGroup.add(makeBox(0.05, 0.025, 0.03, new THREE.MeshBasicMaterial({ color: sLed === 0 ? 0xc83030 : 0x22a674 }), 1.2 + sLed * 0.12, 0.74, 0.72));
    }
    var slope = makeBox(3.6, 0.14, 0.42, steelDark, 0, 1.0, 0.25, true, true);
    slope.rotation.x = 0.38;
    deskGroup.add(slope);
    for (var bi = 0; bi < 8; bi++) {
      var ledCol = bi % 3 === 0 ? 0xc48220 : (bi % 3 === 1 ? 0x22a674 : 0xc83030);
      deskGroup.add(makeBox(0.075, 0.035, 0.055, new THREE.MeshBasicMaterial({ color: ledCol }), -1.25 + bi * 0.26, 1.08, 0.26));
    }

    var crtModes = ['wave', 'radar', 'alarm', 'wave'];
    for (var i = 0; i < 4; i++) {
      var mx = -1.35 + i * 0.9;
      deskGroup.add(makeBox(0.76, 0.62, 0.52, steelDark, mx, 1.26, -0.25, true, true));
      deskGroup.add(makeBox(0.76, 0.04, 0.12, steelDark, mx, 1.56, 0.04));
      var crtTex = T.crtScreen(crtModes[i]);
      // 真实吸光暗玻璃荧光屏（移除 diffuse map 避免强手电直射发白过曝，仅由 emissiveMap 清晰显字！）
      var crtFace = new THREE.Mesh(
        new THREE.PlaneGeometry(0.64, 0.48),
        new THREE.MeshStandardMaterial({ color: 0x020504, emissive: 0xffffff, emissiveMap: crtTex, emissiveIntensity: 0.94, roughness: 0.12, metalness: 0.0, envMapIntensity: 0.22 })
      );
      crtFace.position.set(mx, 1.27, 0.02);
      deskGroup.add(crtFace);
    }

    // 写实桌面微道具：机械键盘、鼠标、陶瓷咖啡杯、印刷书脊安全手册（彻底消灭白色豆腐方块！）
    deskGroup.add(makeBox(0.46, 0.028, 0.17, new THREE.MeshStandardMaterial({ color: 0x22292e, roughness: 0.76 }), -0.05, 0.955, 0.56, true, true));
    deskGroup.add(makeBox(0.07, 0.026, 0.11, new THREE.MeshStandardMaterial({ color: 0x1e2429, roughness: 0.68 }), 0.29, 0.953, 0.58, true, true));
    var mug = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.040, 0.10, 14), new THREE.MeshStandardMaterial({ color: 0x6c767a, roughness: 0.36 }));
    mug.position.set(-1.12, 0.99, 0.55);
    mug.castShadow = true;
    deskGroup.add(mug);

    var binderA = new THREE.MeshStandardMaterial({ map: T.binderTex('#2b3b44', 'SDS-CL2'), roughness: 0.82 });
    var binderB = new THREE.MeshStandardMaterial({ map: T.binderTex('#4a3c2d', 'OPS LOG'), roughness: 0.84 });
    var binderC = new THREE.MeshStandardMaterial({ map: T.binderTex('#3b282c', 'GB-STD'), roughness: 0.84 });
    var clipMat = new THREE.MeshStandardMaterial({ color: 0x7c5c1a, roughness: 0.72 });
    deskGroup.add(makeBox(0.45, 0.055, 0.34, binderA, 0.76, 0.968, 0.54, true, true));
    var loosePaper = makeBox(0.28, 0.008, 0.22, new THREE.MeshStandardMaterial({ color: 0x9aa4a8, roughness: 0.90 }), -0.68, 0.945, 0.58);
    loosePaper.rotation.y = 0.24;
    deskGroup.add(loosePaper);
    deskGroup.add(makeBox(0.36, 0.032, 0.28, clipMat, -0.45, 0.958, 0.56, true, true));
    var b1 = makeBox(0.09, 0.34, 0.29, binderB, 1.54, 1.11, 0.26, true, true);
    b1.rotation.y = -0.06;
    deskGroup.add(b1);
    var b2 = makeBox(0.09, 0.32, 0.28, binderC, 1.66, 1.10, 0.30, true, true);
    b2.rotation.z = 0.10;
    deskGroup.add(b2);

    // 真实弯管工业鹅颈工作台灯（TubeGeometry 弧形鹅颈 + DoubleSide 灯罩 + 向下聚光 SpotLight！）
    var lampMat = new THREE.MeshStandardMaterial({ color: 0x20272b, metalness: 0.70, roughness: 0.44, side: THREE.DoubleSide });
    var lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.036, 16), lampMat);
    lampBase.position.set(1.24, 0.96, 0.42);
    deskGroup.add(lampBase);
    var neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.24, 0.97, 0.42),
      new THREE.Vector3(1.26, 1.24, 0.42),
      new THREE.Vector3(1.18, 1.44, 0.43),
      new THREE.Vector3(1.03, 1.42, 0.45)
    ]);
    var lampArm = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 14, 0.012, 8, false), chairChrome);
    deskGroup.add(lampArm);
    var lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.14, 18, 1, true), lampMat);
    lampShade.position.set(0.99, 1.37, 0.46);
    lampShade.rotation.z = 0.45;
    deskGroup.add(lampShade);
    var lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
    lampBulb.position.set(0.98, 1.34, 0.46);
    deskGroup.add(lampBulb);
    // 聚焦向下的暖琥珀钨光 SpotLight（将桌面 SDS 与日志照亮成暖冷对比强烈的电影焦点！）
    var deskTaskLight = new THREE.SpotLight(0xffa64a, 2.85, 4.4, Math.PI / 3.8, 0.72, 1.85);
    deskTaskLight.position.set(0.96, 1.33, 0.47);
    var deskLightTarget = new THREE.Object3D();
    deskLightTarget.position.set(0.45, 0.92, 0.56);
    deskGroup.add(deskTaskLight);
    deskGroup.add(deskLightTarget);
    deskTaskLight.target = deskLightTarget;

    var deskGlow = new THREE.PointLight(0x24a874, 0.36, 3.8, 2.0);
    deskGlow.position.set(-0.35, 1.42, 0.55);
    deskGroup.add(deskGlow);

    scene.add(deskGroup);
    tagInteractable(deskGroup, 'r1_desk', '中控日志 / SDS', 'room1', new THREE.Vector3(-1.35, 1.02, -0.15));

    // 3. 联锁终端 (r1_keypad)
    var kpGroup = new THREE.Group();
    kpGroup.position.set(2.35, 1.45, -5.26);
    kpGroup.add(makeBox(0.7, 0.92, 0.18, steelDark, 0, 0, 0, true, true));
    var kpScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x020504, emissive: 0xffffff, emissiveMap: T.crtScreen('alarm'), emissiveIntensity: 0.92, roughness: 0.12, metalness: 0.0, envMapIntensity: 0.22 })
    );
    kpScreen.position.set(0, 0.18, 0.1);
    kpGroup.add(kpScreen);
    dyn.keypadLed = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), new THREE.MeshBasicMaterial({ color: 0xd63636 }));
    dyn.keypadLed.position.set(0.22, -0.22, 0.1);
    kpGroup.add(dyn.keypadLed);
    addSign(kpGroup, '安全联锁终端', 'GHS / SDS 核验', '#0d161b', '#4b9ca3', 0.96, 0.34, 0, 0.7, 0.03, 0);
    scene.add(kpGroup);
    tagInteractable(kpGroup, 'r1_keypad', '联锁终端', 'room1', new THREE.Vector3(2.35, 1.6, -5.1));

    var d1 = buildPartitionWallWithDoor(-5.5, 11.0, 3.9, wallMat, hazard, 'r1_door', '重型气密门 →', 'room1');
    dyn.door1L = d1.left;
    dyn.door1R = d1.right;
    dyn.beacon1 = d1.beacon;
    dyn.beacon1Light = d1.light;
    dyn.beacon1Halo = d1.halo;
  }

  /* ------------------------------------------------------------------------
     构建 ROOM 2：反应釜与配电区 (z: -5.5 .. -19.5, x: -6.5 .. +6.5)
     ------------------------------------------------------------------------ */
  function buildRoom2() {
    var T = Sector7.Textures3D;
    var wallMat = makePbrMat(T.concreteWallSet(4, 1), { normalScale: 1.05, metalness: 0.0 });
    var grateMat = makePbrMat(T.metalGrateSet(7, 8), { normalScale: 0.65, metalness: 0.54, envMapIntensity: 0.90 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(5, 5), { normalScale: 0.85, metalness: 0.06, envMapIntensity: 0.6 });
    var hazard = T.hazardStripe(3, 1);

    scene.add(makeBox(13, 0.2, 14, grateMat, 0, -0.1, -12.5, false, true));
    scene.add(makeBox(13, 0.2, 14, ceilMat, 0, 4.7, -12.5, false, false));
    scene.add(makeBox(0.35, 4.8, 14, wallMat, -6.65, 2.3, -12.5, false, true));
    scene.add(makeBox(0.35, 4.8, 14, wallMat, 6.65, 2.3, -12.5, false, true));

    addIndustrialFraming(6.5, -7.0, -18.5, 4.65, 3.8);
    addWallStencil('ZONE-02', '反应釜合成与配电区', -6.44, 3.1, -15.2, Math.PI / 2);

    addFloorPuddle(0.6, -17.6, 2.5, 1.8, 0.25);
    var scorchFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.6),
      new THREE.MeshStandardMaterial({ map: T.scorchDecal(), transparent: true, opacity: 0.86, roughness: 0.96, metalness: 0.0, depthWrite: false })
    );
    scorchFloor.rotation.x = -Math.PI / 2;
    scorchFloor.position.set(-3.1, 0.016, -12.1);
    scene.add(scorchFloor);

    var catwalkMat = makePbrMat(T.rustedBeamSet(2, 6), { metalness: 0.72, normalScale: 1.0 });
    var railYel = makePbrMat(T.paintedSteelSet('#8c6618', 2, 1), { metalness: 0.36, normalScale: 0.75 });
    scene.add(makeBox(1.4, 0.12, 11.5, catwalkMat, 5.75, 2.75, -12.5, true, true));
    scene.add(makeBox(0.04, 0.14, 11.5, railYel, 5.08, 2.86, -12.5));
    scene.add(makeBox(0.055, 0.055, 11.5, railYel, 5.08, 3.65, -12.5));
    scene.add(makeBox(0.055, 0.055, 11.5, railYel, 5.08, 3.24, -12.5));
    for (var cp = -18; cp <= -7; cp += 2.2) {
      scene.add(makeBox(0.055, 0.96, 0.055, railYel, 5.08, 3.23, cp));
      var strut = makeBox(1.5, 0.08, 0.08, catwalkMat, 5.8, 2.18, cp);
      strut.rotation.z = 0.78;
      scene.add(strut);
    }

    addCeilingLight(-3.0, 4.56, -9.2, 0xbfd4dc, 0.28, 8.2, true);
    addCeilingLight(3.0, 4.56, -10.5, 0xbfd4dc, 0.30, 8.6, true);
    addCeilingLight(0, 4.56, -16.5, 0xbfd4dc, 0.26, 8.0, true);
    addRotatingRedBeacon(-4.0, 4.58, -15.4, 2.3);

    // 1. 灭火器材架与消火栓箱 (r2_extinguishers)
    var rackGroup = new THREE.Group();
    rackGroup.position.set(-6.12, 0, -9.8);
    var redBoard = makePbrMat(T.paintedSteelSet('#631717', 2, 1), { metalness: 0.32, normalScale: 0.85 });
    var redBody  = makePbrMat(T.cylindricalPaintSet('#821a1a', false), { metalness: 0.42, normalScale: 0.6 });
    var chrome   = new THREE.MeshStandardMaterial({ color: 0xbcc8cf, metalness: 0.88, roughness: 0.22 });
    var brass    = new THREE.MeshStandardMaterial({ color: 0xb0842c, metalness: 0.84, roughness: 0.30 });
    var rubber   = new THREE.MeshStandardMaterial({ color: 0x15191d, roughness: 0.86, metalness: 0.0 });

    rackGroup.add(makeBox(0.14, 1.58, 2.45, redBoard, -0.2, 1.2, 0, true, true));
    for (var k = 0; k < 3; k++) {
      var ez = -0.75 + k * 0.65;
      var cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.68, 20), redBody);
      cyl.position.set(0.05, 0.85, ez);
      cyl.castShadow = true;
      rackGroup.add(cyl);
      var shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), redBody);
      shoulder.position.set(0.05, 1.19, ez);
      rackGroup.add(shoulder);
      var clamp = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.012, 6, 16), chrome);
      clamp.rotation.x = Math.PI / 2;
      clamp.position.set(0.05, 0.96, ez);
      rackGroup.add(clamp);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.050, 0.12, 12), brass);
      cap.position.set(0.05, 1.32, ez);
      rackGroup.add(cap);
      var gauge = new THREE.Mesh(new THREE.CircleGeometry(0.026, 12), new THREE.MeshStandardMaterial({ map: T.pressureDial(), roughness: 0.35 }));
      gauge.rotation.y = Math.PI / 2;
      gauge.position.set(0.11, 1.34, ez);
      rackGroup.add(gauge);
      if (k === 1) {
        var horn = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.3, 16), rubber);
        horn.rotation.z = -Math.PI / 3;
        horn.position.set(0.24, 1.28, ez);
        rackGroup.add(horn);
      } else {
        var hose = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.45, 8), rubber);
        hose.position.set(0.17, 0.96, ez);
        rackGroup.add(hose);
      }
    }
    rackGroup.add(makeBox(0.34, 0.9, 0.74, redBoard, -0.08, 1.1, 1.62, true, true));
    addSign(rackGroup, '消防器材检视架', 'E类火灾慎选介质', '#1b0d0d', '#a63838', 1.65, 0.5, 0.02, 2.32, 0.2, Math.PI / 2);
    scene.add(rackGroup);
    tagInteractable(rackGroup, 'r2_extinguishers', '灭火器材架', 'room2', new THREE.Vector3(-5.7, 1.35, -9.8));

    // 2. 起火 380V 带电配电柜（焦黑碳化内壁 + 外开铰链门 + 修复双重 Alpha 的烈焰火舌 + 火光暖底烟 + 蓝白电弧闪光 + 弹跳火星！）(r2_fire)
    var breakerGroup = new THREE.Group();
    breakerGroup.position.set(-3.2, 0, -13.1);
    var darkMetal = makePbrMat(T.paintedSteelSet('#212a30', 2, 2), { metalness: 0.56, normalScale: 0.85, envMapIntensity: 0.95 });
    var innerChar = makePbrMat(T.charredCabinetSet(), { metalness: 0.05, normalScale: 1.0, envMapIntensity: 0.35 });
    breakerGroup.add(makeBox(2.04, 2.58, 0.88, darkMetal, 0, 1.29, -0.10, true, true));
    breakerGroup.add(makeBox(1.86, 2.34, 0.24, innerChar, 0, 1.28, 0.36, false, true));
    breakerGroup.add(makeBox(0.10, 2.58, 0.26, darkMetal, -0.97, 1.29, 0.46, true, true));
    breakerGroup.add(makeBox(0.10, 2.58, 0.26, darkMetal, 0.97, 1.29, 0.46, true, true));
    breakerGroup.add(makeBox(2.04, 0.14, 0.30, darkMetal, 0, 2.54, 0.46, true, true));
    breakerGroup.add(makeBox(1.82, 0.16, 0.88, darkMetal, 0, 2.66, 0, true, true));

    // 柜内隔板 + 焦黑电缆槽 + 3 相高压氧化铜母排 + 6 组断路器开关
    breakerGroup.add(makeBox(0.05, 2.18, 0.16, innerChar, -0.18, 1.28, 0.48));
    var busbarCopper = new THREE.MeshStandardMaterial({ color: 0x9e5e28, metalness: 0.82, roughness: 0.40 });
    for (var bb = 0; bb < 3; bb++) {
      breakerGroup.add(makeBox(0.055, 1.55, 0.035, busbarCopper, 0.02 + bb * 0.18, 1.48, 0.49));
      var wire = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8), rubber);
      wire.position.set(0.02 + bb * 0.18, 0.42, 0.49);
      breakerGroup.add(wire);
    }
    var mccbMat = new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.80, metalness: 0.10 });
    for (var row = 0; row < 3; row++) {
      breakerGroup.add(makeBox(0.46, 0.24, 0.10, mccbMat, -0.54, 0.86 + row * 0.42, 0.50));
      breakerGroup.add(makeBox(0.08, 0.04, 0.05, new THREE.MeshStandardMaterial({ color: 0x8e1e1e, roughness: 0.55 }), -0.54, 0.86 + row * 0.42, 0.56));
    }
    var scorchHood = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.1),
      new THREE.MeshStandardMaterial({ map: T.scorchDecal(), transparent: true, opacity: 0.92, roughness: 0.98, metalness: 0.0, depthWrite: false })
    );
    scorchHood.position.set(0.12, 2.38, 0.48); // 置于火焰后方柜楣内壁，绝不遮挡前方立体火舌！
    breakerGroup.add(scorchHood);

    // 外开重型配电柜门（+2.18 rad 向室外敞开承接火光，彻底修复此前 -0.76 内穿进柜体！）
    var openDoorGroup = new THREE.Group();
    openDoorGroup.position.set(0.95, 1.25, 0.56);
    openDoorGroup.rotation.y = 2.18;
    openDoorGroup.add(makeBox(0.96, 2.38, 0.07, darkMetal, -0.44, 0, 0.02, true, true));
    openDoorGroup.add(makeBox(0.04, 0.22, 0.06, chrome, -0.82, 0.02, 0.07));
    openDoorGroup.add(makeBox(0.06, 0.14, 0.09, catwalkMat, 0.02, 0.75, 0.02));
    openDoorGroup.add(makeBox(0.06, 0.14, 0.09, catwalkMat, 0.02, -0.75, 0.02));
    breakerGroup.add(openDoorGroup);
    addSign(breakerGroup, '380V 带电配电柜', 'E CLASS HAZARD', '#1c1008', '#c47b1e', 1.45, 0.46, 0, 2.94, 0.52, 0);

    // 电影级 380V 电气起火系统（炽烈着色器火舌 + 3层立体舔舐火舌片 + 暖光映照底烟 + 蓝白电弧闪点 + 弹跳火星 + 浓黑炭烟！）
    var fireGroup = new THREE.Group();
    fireGroup.position.set(0.16, 0.88, 0.62);

    // A. 自定义着色器有机舔舐烈焰（炽金芯 -> 烈橘 -> 深红火尖，放大近远可见度，绝不发虚！）
    var flameCount = 96;
    var flameGeo = new THREE.BufferGeometry();
    var flPos = new Float32Array(flameCount * 3);
    var flLife = new Float32Array(flameCount);
    var flSize = new Float32Array(flameCount);
    var flData = [];
    for (var fi = 0; fi < flameCount; fi++) {
      var life = Math.random();
      flPos[fi * 3] = (Math.random() - 0.5) * 0.58;
      flPos[fi * 3 + 1] = life * 1.48;
      flPos[fi * 3 + 2] = (Math.random() - 0.5) * 0.20;
      flLife[fi] = life;
      flSize[fi] = 0.52 + Math.random() * 0.34;
      flData.push({
        life: life,
        speed: 1.15 + Math.random() * 1.25,
        swirl: Math.random() * Math.PI * 2,
        amp: 0.08 + Math.random() * 0.14,
        ox: (Math.random() - 0.5) * 0.56
      });
    }
    flameGeo.setAttribute('position', new THREE.BufferAttribute(flPos, 3));
    flameGeo.setAttribute('aLife', new THREE.BufferAttribute(flLife, 1));
    flameGeo.setAttribute('aSize', new THREE.BufferAttribute(flSize, 1));
    var flameMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uMap: { value: T.flameSprite() } },
      vertexShader: [
        'attribute float aLife;',
        'attribute float aSize;',
        'varying float vLife;',
        'void main() {',
        '  vLife = aLife;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float taper = (1.0 - aLife * 0.48) * smoothstep(0.0, 0.12, aLife);',
        '  gl_PointSize = clamp(aSize * taper * (760.0 / max(0.5, -mv.z)), 8.0, 175.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision mediump float;',
        'uniform sampler2D uMap;',
        'varying float vLife;',
        'void main() {',
        '  vec4 tex = texture2D(uMap, gl_PointCoord);',
        '  if (tex.a < 0.02) discard;',
        '  vec3 cHot = vec3(2.0, 1.48, 0.68);',
        '  vec3 cMid = vec3(1.75, 0.54, 0.06);',
        '  vec3 cTip = vec3(0.85, 0.12, 0.02);',
        '  vec3 col = vLife < 0.38 ? mix(cHot, cMid, vLife / 0.38) : mix(cMid, cTip, (vLife - 0.38) / 0.62);',
        '  float alpha = tex.a * (1.0 - vLife) * smoothstep(0.0, 0.10, vLife) * 0.86;',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n')
    });
    dyn.flamePoints = new THREE.Points(flameGeo, flameMat);
    dyn.flameData = flData;
    dyn.flameMat = flameMat;
    fireGroup.add(dyn.flamePoints);

    // 3 层交叉立体舔舐主火舌片（确保从入口远距一眼清晰辨识剧烈电气火灾火舌！）
    dyn.flameTongues = [];
    var tongueSpecs = [
      { x: -0.10, y: 0.56, z: 0.02, w: 0.58, h: 1.15, ry: -0.18, ph: 0.0 },
      { x:  0.14, y: 0.62, z: 0.06, w: 0.64, h: 1.28, ry:  0.22, ph: 2.1 },
      { x:  0.02, y: 0.48, z: 0.11, w: 0.50, h: 0.96, ry:  0.04, ph: 4.2 }
    ];
    tongueSpecs.forEach(function (ts) {
      var tMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(ts.w, ts.h),
        new THREE.MeshBasicMaterial({
          map: T.flameSprite(),
          color: 0xffa638,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      tMesh.position.set(ts.x, ts.y, ts.z);
      tMesh.rotation.y = ts.ry;
      fireGroup.add(tMesh);
      dyn.flameTongues.push({ mesh: tMesh, baseX: ts.x, baseY: ts.y, ph: ts.ph });
    });

    // 铜母排根部灼热火芯微晕（克制局部尺度，凸显火焰内部热核！）
    dyn.fireCoreSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.softGlowSprite(),
      color: 0xff8220,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    dyn.fireCoreSprite.position.set(0.02, 0.46, 0.06);
    dyn.fireCoreSprite.scale.set(0.84, 1.05, 1);
    fireGroup.add(dyn.fireCoreSprite);

    // B. 3 道 380V 蓝白高压电弧闪电折线 + 跳弧瞬时蓝白电光晕点
    dyn.arcBolts = [];
    for (var ab = 0; ab < 3; ab++) {
      var boltGeo = new THREE.BufferGeometry();
      var boltArr = new Float32Array(7 * 3);
      boltGeo.setAttribute('position', new THREE.BufferAttribute(boltArr, 3));
      var boltLine = new THREE.Line(boltGeo, new THREE.LineBasicMaterial({
        color: ab === 0 ? 0xe6f8ff : 0x7ad4ff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending
      }));
      boltLine.visible = false;
      fireGroup.add(boltLine);
      dyn.arcBolts.push(boltLine);
    }
    dyn.arcFlashSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.softGlowSprite(),
      color: 0x9ce2ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    dyn.arcFlashSprite.position.set(0.05, 0.55, 0.14);
    dyn.arcFlashSprite.scale.set(0.55, 0.55, 1);
    fireGroup.add(dyn.arcFlashSprite);

    // 将火光与电弧灯适当外移远离碳化内壁，并收敛电弧灯强度，彻底杜绝配电柜内壁发灰过曝！
    dyn.arcLight = new THREE.PointLight(0x8cd8ff, 0.0, 7.5, 2.2);
    dyn.arcLight.position.set(0.08, 0.46, 0.88);
    fireGroup.add(dyn.arcLight);

    // C. 140 根速度拉伸炽热电弧火花（LineSegments 真飞溅火丝 + 落至格栅地面弹跳一次，彻底淘汰圆点！）
    var sparkCount = 140;
    var sparkPosArr = new Float32Array(sparkCount * 6); // 每根火花 2 端点 (tail, head)
    var sparkPosData = [];
    var sVel = [];
    for (var si = 0; si < sparkCount; si++) {
      var sx0 = (Math.random() - 0.5) * 0.36;
      var sy0 = Math.random() * 0.65;
      var sz0 = Math.random() * 0.20;
      sparkPosData.push({ x: sx0, y: sy0, z: sz0, bounced: false });
      sVel.push({
        vx: (Math.random() - 0.5) * 2.1,
        vy: 1.0 + Math.random() * 2.4,
        vz: 0.55 + Math.random() * 1.85
      });
      sparkPosArr[si * 6] = sx0; sparkPosArr[si * 6 + 1] = sy0; sparkPosArr[si * 6 + 2] = sz0;
      sparkPosArr[si * 6 + 3] = sx0; sparkPosArr[si * 6 + 4] = sy0; sparkPosArr[si * 6 + 5] = sz0;
    }
    var sparkLineGeo = new THREE.BufferGeometry();
    sparkLineGeo.setAttribute('position', new THREE.BufferAttribute(sparkPosArr, 3));
    dyn.sparkLines = new THREE.LineSegments(sparkLineGeo, new THREE.LineBasicMaterial({
      color: 0xffc668,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending
    }));
    dyn.sparkVel = sVel;
    dyn.sparkPosData = sparkPosData;
    fireGroup.add(dyn.sparkLines);

    // D1. 14 团被下方火舌橘光映红的过渡烟气（让黑烟与火焰自然融接，彻底消除生硬孤立黑斑！）
    var wsCount = 14;
    var wsGeo = new THREE.BufferGeometry();
    var wsPos = new Float32Array(wsCount * 3);
    var wsData = [];
    for (var wsi = 0; wsi < wsCount; wsi++) {
      var wl = Math.random();
      wsPos[wsi * 3] = (Math.random() - 0.5) * 0.45;
      wsPos[wsi * 3 + 1] = 0.72 + wl * 0.85;
      wsPos[wsi * 3 + 2] = 0.08 + wl * 0.28;
      wsData.push({ life: wl, speed: 0.55 + Math.random() * 0.35, phase: Math.random() * Math.PI * 2 });
    }
    wsGeo.setAttribute('position', new THREE.BufferAttribute(wsPos, 3));
    dyn.warmSmokePoints = new THREE.Points(wsGeo, new THREE.PointsMaterial({
      color: 0x703012, size: 1.15, map: T.gasCloudSprite(), transparent: true, opacity: 0.34, depthWrite: false
    }));
    dyn.warmSmokeData = wsData;
    fireGroup.add(dyn.warmSmokePoints);

    // D2. 46 团翻涌升腾的工业浓黑炭烟（向柜门外上方滚滚涌出）
    var smokeCount = 46;
    var smokeGeo = new THREE.BufferGeometry();
    var smPos = new Float32Array(smokeCount * 3);
    var smData = [];
    for (var smi = 0; smi < smokeCount; smi++) {
      var sml = Math.random();
      smPos[smi * 3] = (Math.random() - 0.5) * 0.65;
      smPos[smi * 3 + 1] = 1.05 + sml * 2.55;
      smPos[smi * 3 + 2] = 0.18 + sml * 0.72;
      smData.push({ life: sml, speed: 0.30 + Math.random() * 0.25, phase: Math.random() * Math.PI * 2 });
    }
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smPos, 3));
    dyn.smokePoints = new THREE.Points(smokeGeo, new THREE.PointsMaterial({
      color: 0x161a1e, size: 1.48, map: T.smokeSprite(), transparent: true, opacity: 0.58, depthWrite: false
    }));
    dyn.smokeData = smData;
    fireGroup.add(dyn.smokePoints);

    // 关闭点光源 6 面立方体阴影贴图（每帧直省 6 遍全场景阴影渲染 Pass，帧率飞跃且火光视觉保持不变！）
    dyn.fireLight = new THREE.PointLight(0xff520c, 2.55, 14.5, 1.85);
    dyn.fireLight.position.set(0.16, 0.62, 1.16);
    dyn.fireLight.castShadow = false;
    fireGroup.add(dyn.fireLight);
    dyn.fireGroup = fireGroup;
    breakerGroup.add(fireGroup);
    scene.add(breakerGroup);
    tagInteractable(breakerGroup, 'r2_fire', '起火配电柜', 'room2', new THREE.Vector3(-3.2, 2.65, -12.4));

    // 3. 真实裸金属 316L 拉丝焊缝不锈钢反应釜（深沉厚重拉丝质感 + 独立错开绝不穿模的 LOTO 隔离箱！）(r2_loto)
    var reactorGroup = new THREE.Group();
    reactorGroup.position.set(2.6, 0, -13.0);
    var steelShiny = makePbrMat(T.brushedStainlessSet(3, 2), { metalness: 0.85, normalScale: 0.44, envMapIntensity: 0.92 });
    var yellowMat  = makePbrMat(T.paintedSteelSet('#8c681a', 1, 1), { metalness: 0.34, normalScale: 0.8, envMapIntensity: 0.95 });

    reactorGroup.add(makeBox(3.15, 0.10, 3.15, darkMetal, 0, 0.05, 0, false, true));
    reactorGroup.add(makeBox(3.15, 0.16, 0.08, catwalkMat, 0, 0.11, 1.54));
    reactorGroup.add(makeBox(3.15, 0.16, 0.08, catwalkMat, 0, 0.11, -1.54));

    var body = new THREE.Mesh(new THREE.CylinderGeometry(1.34, 1.34, 2.45, 36), steelShiny);
    body.position.y = 2.05;
    body.castShadow = true;
    body.receiveShadow = true;
    reactorGroup.add(body);
    var dome = new THREE.Mesh(new THREE.SphereGeometry(1.34, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), steelShiny);
    dome.position.y = 3.27;
    dome.castShadow = true;
    reactorGroup.add(dome);
    // 底部锥形下封头 + 底部排料弯管
    var lowerCone = new THREE.Mesh(new THREE.CylinderGeometry(1.34, 0.32, 0.56, 32), steelShiny);
    lowerCone.position.y = 0.55;
    reactorGroup.add(lowerCone);
    var drainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 12), catwalkMat);
    drainPipe.position.y = 0.24;
    reactorGroup.add(drainPipe);
    // 注册进遮挡器列表（防止后方「检测仪/SOP」标记穿透不锈钢反应釜贴在前面！）
    occluders.push(body, dome);

    [1.12, 2.86].forEach(function (ry) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.052, 10, 36), steelShiny);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      reactorGroup.add(ring);
    });
    var motor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.72, 20), darkMetal);
    motor.position.y = 4.55;
    reactorGroup.add(motor);
    for (var mf = 0; mf < 4; mf++) {
      var mRing = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.018, 6, 18), catwalkMat);
      mRing.rotation.x = Math.PI / 2;
      mRing.position.y = 4.30 + mf * 0.14;
      reactorGroup.add(mRing);
    }

    // 面向入口可见的【前左侧】螺栓人孔检修盖 + 装甲玻璃视镜（打破入口视角大圆筒单调轮廓！）
    var manwayGrp = new THREE.Group();
    manwayGrp.position.set(-0.92, 2.38, 0.96);
    manwayGrp.rotation.y = -0.76;
    var manwayFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.14, 20), catwalkMat);
    manwayFlange.rotation.x = Math.PI / 2;
    manwayGrp.add(manwayFlange);
    var sightGlass = new THREE.Mesh(new THREE.CircleGeometry(0.16, 18), new THREE.MeshStandardMaterial({ color: 0x0d1b22, roughness: 0.14, metalness: 0.1 }));
    sightGlass.position.z = 0.075;
    manwayGrp.add(sightGlass);
    for (var mb = 0; mb < 8; mb++) {
      var mba = (mb * Math.PI * 2) / 8;
      var bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.04, 6), chrome);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(Math.cos(mba) * 0.25, Math.sin(mba) * 0.25, 0.07);
      manwayGrp.add(bolt);
    }
    reactorGroup.add(manwayGrp);

    // 双路顶部联通工艺管与法兰直达屋顶管廊！
    [{ x: -0.68, z: 0.45, mat: steelShiny }, { x: 0.62, z: -0.35, mat: new THREE.MeshStandardMaterial({ color: 0x8e6b1a, metalness: 0.56, roughness: 0.44 }) }].forEach(function (pc) {
      var pVert = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.35, 14), pc.mat);
      pVert.position.set(pc.x, 4.18, pc.z);
      reactorGroup.add(pVert);
      var pFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 14), catwalkMat);
      pFlange.position.set(pc.x, 3.82, pc.z);
      reactorGroup.add(pFlange);
    });

    // 压力表经由弯管虹吸座凸出釜壁（不再像平面贴纸贴在曲面上！）
    var siphon = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.18, 10), brass);
    siphon.rotation.x = Math.PI / 2;
    siphon.position.set(0, 2.45, 1.38);
    reactorGroup.add(siphon);
    var dialCase = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 22), catwalkMat);
    dialCase.rotation.x = Math.PI / 2;
    dialCase.position.set(0, 2.45, 1.46);
    reactorGroup.add(dialCase);
    var dialMesh = new THREE.Mesh(new THREE.CircleGeometry(0.195, 22), new THREE.MeshStandardMaterial({ map: T.pressureDial(), roughness: 0.34, metalness: 0.08 }));
    dialMesh.position.set(0, 2.45, 1.495);
    reactorGroup.add(dialMesh);

    // 4 根釜腿 + 底部法兰钢靴与侧向加强三角筋板
    for (var li = 0; li < 4; li++) {
      var ang = (li * Math.PI) / 2 + Math.PI / 4;
      var lx = Math.cos(ang) * 1.04, lz = Math.sin(ang) * 1.04;
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.92, 14), catwalkMat);
      leg.position.set(lx, 0.46, lz);
      leg.castShadow = true;
      reactorGroup.add(leg);
      reactorGroup.add(makeBox(0.32, 0.06, 0.32, catwalkMat, lx, 0.12, lz));
    }
    reactorGroup.add(makeBox(0.05, 3.3, 0.05, yellowMat, 1.48, 1.65, 0.25, true, true));
    reactorGroup.add(makeBox(0.05, 3.3, 0.05, yellowMat, 1.48, 1.65, -0.25, true, true));
    for (var rung = 0; rung < 9; rung++) {
      reactorGroup.add(makeBox(0.04, 0.04, 0.5, yellowMat, 1.48, 0.4 + rung * 0.34, 0));
    }

    // 带法兰阀体与丝杆的手轮（彻底连接反应釜主体！）
    var valveBonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.26, 14), catwalkMat);
    valveBonnet.rotation.x = Math.PI / 2;
    valveBonnet.position.set(0, 1.58, 1.38);
    reactorGroup.add(valveBonnet);
    var valveStem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 10), chrome);
    valveStem.rotation.x = Math.PI / 2;
    valveStem.position.set(0, 1.58, 1.48);
    reactorGroup.add(valveStem);

    var wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 1.58, 1.58);
    wheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.042, 12, 26), yellowMat));
    wheelGroup.add(makeBox(0.68, 0.042, 0.042, yellowMat, 0, 0, 0));
    wheelGroup.add(makeBox(0.042, 0.68, 0.042, yellowMat, 0, 0, 0));
    dyn.lotoWheel = wheelGroup;
    reactorGroup.add(wheelGroup);

    // 将 LOTO 隔离立柱与精炼铭牌外移前移并微斜面向通道（彻底解决铭牌穿插反应釜视镜人孔与「防爆库房门」标签重影！）
    var lotoPed = new THREE.Group();
    lotoPed.position.set(-1.98, 0, 1.24);
    lotoPed.rotation.y = 0.22;
    lotoPed.add(makeBox(0.62, 0.82, 0.34, yellowMat, 0, 1.32, 0, true, true));
    lotoPed.add(makeBox(0.52, 0.70, 0.03, darkMetal, 0, 1.32, 0.17));
    lotoPed.add(makeBox(0.05, 0.22, 0.08, redBody, 0.33, 1.36, 0));
    lotoPed.add(makeBox(0.09, 1.30, 0.09, catwalkMat, 0, 0.65, 0, true, true));
    lotoPed.add(makeBox(0.32, 0.05, 0.32, catwalkMat, 0, 0.025, 0));
    dyn.lotoLed = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), new THREE.MeshBasicMaterial({ color: 0xd63636 }));
    dyn.lotoLed.position.set(0, 1.60, 0.20);
    lotoPed.add(dyn.lotoLed);

    dyn.lotoPadlock = makeBox(0.15, 0.19, 0.10, new THREE.MeshStandardMaterial({ color: 0x992020, roughness: 0.45 }), 0, 1.18, 0.22, true, false);
    dyn.lotoPadlock.visible = false;
    lotoPed.add(dyn.lotoPadlock);

    var lotoSign = addSign(lotoPed, '反应釜 LOTO 隔离箱', 'GB/T 33579-2017', '#1a1509', '#b88b1e', 1.04, 0.34, 0, 1.98, 0.18, 0);
    lotoSign.rotation.x = 0.08;
    reactorGroup.add(lotoPed);
    scene.add(reactorGroup);
    tagInteractable(reactorGroup, 'r2_loto', 'LOTO 隔离箱', 'room2', new THREE.Vector3(0.75, 1.52, -11.45));

    // 4. 巡检工作台 (r2_bench)
    var benchGroup = new THREE.Group();
    benchGroup.position.set(4.85, 0, -15.6);
    benchGroup.add(makeBox(1.52, 0.08, 0.96, steelShiny, 0, 0.92, 0, true, true));
    benchGroup.add(makeBox(1.4, 0.88, 0.85, darkMetal, 0, 0.44, 0, true, true));
    dyn.benchMeter = makeBox(0.24, 0.1, 0.36, yellowMat, -0.22, 1.01, 0.08, true, true);
    benchGroup.add(dyn.benchMeter);
    benchGroup.add(makeBox(0.36, 0.04, 0.28, new THREE.MeshStandardMaterial({ color: 0xa4b0b5, roughness: 0.82 }), 0.32, 0.99, 0.05, true, true));
    addSign(benchGroup, '巡检台：检测仪/SOP', '四合一气体监测', '#0e161b', '#4b9ca3', 1.32, 0.42, 0, 1.48, -0.42, 0);
    scene.add(benchGroup);
    tagInteractable(benchGroup, 'r2_bench', '检测仪/SOP', 'room2', new THREE.Vector3(4.85, 1.25, -15.6));

    var d2 = buildPartitionWallWithDoor(-19.5, 13.0, 4.7, wallMat, hazard, 'r2_door', '防爆库房门 →', 'room2');
    dyn.door2L = d2.left;
    dyn.door2R = d2.right;
    dyn.beacon2 = d2.beacon;
    dyn.beacon2Light = d2.light;
    dyn.beacon2Halo = d2.halo;
  }

  /* ------------------------------------------------------------------------
     构建 NEW ROOM 3：危化品分储与防爆库房 (z: -19.5 .. -33.5, x: -6.5 .. +6.5)
     ------------------------------------------------------------------------ */
  function buildRoomHazmat() {
    var T = Sector7.Textures3D;
    var wallMat = makePbrMat(T.concreteWallSet(4, 1), { normalScale: 1.05, metalness: 0.0 });
    var floorMat = makePbrMat(T.concreteFloorSet(5, 5), { normalScale: 0.90, metalness: 0.0, envMapIntensity: 1.35 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(5, 5), { normalScale: 0.85, metalness: 0.06, envMapIntensity: 0.55 });
    var hazard = T.hazardStripe(3, 1);
    var hazardMat = makePbrMat(T.hazardStripeSet(3, 1), { metalness: 0.14, normalScale: 0.8 });
    var orangeBeam = makePbrMat(T.paintedSteelSet('#8c3312', 2, 1), { metalness: 0.44, normalScale: 0.8 });
    var darkSteel = makePbrMat(T.rustedBeamSet(1, 2), { metalness: 0.72, normalScale: 1.0, envMapIntensity: 1.15 });
    var woodMat = makePbrMat(T.woodPalletSet(1, 1), { metalness: 0.0, normalScale: 1.0 });

    scene.add(makeBox(13, 0.2, 14, floorMat, 0, -0.1, -26.5, false, true));
    scene.add(makeBox(13, 0.2, 14, ceilMat, 0, 4.5, -26.5, false, false));
    scene.add(makeBox(0.35, 4.6, 14, wallMat, -6.65, 2.2, -26.5, false, true));
    scene.add(makeBox(0.35, 4.6, 14, wallMat, 6.65, 2.2, -26.5, false, true));

    // 地面水渍 + 做旧剥落磨痕黄色叉车通行标线（告别纯色无纹理黄条！）
    addFloorPuddle(1.2, -31.6, 2.4, 1.6, -0.3);
    addFloorPuddle(-0.8, -22.2, 2.0, 1.4, 0.5);
    var lineYel = makePbrMat(T.roadStripeSet(1, 10), { metalness: 0.0, transparent: true, opacity: 0.94, depthWrite: false });
    var hLineL = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 13.0), lineYel);
    hLineL.rotation.x = -Math.PI / 2; hLineL.position.set(-1.65, 0.013, -26.5); hLineL.receiveShadow = true;
    var hLineR = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 13.0), lineYel);
    hLineR.rotation.x = -Math.PI / 2; hLineR.position.set(1.65, 0.013, -26.5); hLineR.receiveShadow = true;
    scene.add(hLineL, hLineR);

    // 打破空旷库房中段的空间布景：堆叠木托盘 + 装载化料桶与塑料壶的钢制滚轮推车 + 门前防撞警示立柱！
    var palletStack = new THREE.Group();
    palletStack.position.set(3.55, 0, -29.2);
    palletStack.rotation.y = 0.28;
    for (var pl = 0; pl < 3; pl++) {
      var pBox = makeBox(1.25, 0.12, 1.05, woodMat, (pl % 2) * 0.04, 0.06 + pl * 0.13, 0, true, true);
      pBox.rotation.y = (pl - 1) * 0.06;
      palletStack.add(pBox);
    }
    scene.add(palletStack);

    // 门前防撞钢柱（安全防撞 bollards）
    [-2.05, 2.05].forEach(function (bx) {
      var bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.92, 14), hazardMat);
      bollard.position.set(bx, 0.46, -32.65);
      bollard.castShadow = true;
      scene.add(bollard);
      var bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 14), darkSteel);
      bBase.position.set(bx, 0.02, -32.65);
      scene.add(bBase);
    });

    // 右侧移出手电主光路的满载危化品搬运推车（捆扎 50L 钢桶 + 两只 HDPE 试剂壶，告别孤零零黑色跨栏架！）
    var dolly = new THREE.Group();
    dolly.position.set(3.22, 0, -25.4);
    dolly.rotation.y = -0.68;
    var dollySteel = makePbrMat(T.paintedSteelSet('#2e3840', 1, 1), { metalness: 0.68, normalScale: 0.85, envMapIntensity: 0.95 });
    dolly.add(makeBox(0.92, 0.06, 0.92, dollySteel, 0, 0.14, 0, true, true));
    dolly.add(makeBox(0.04, 0.86, 0.04, dollySteel, -0.40, 0.56, -0.40));
    dolly.add(makeBox(0.04, 0.86, 0.04, dollySteel, 0.40, 0.56, -0.40));
    dolly.add(makeBox(0.84, 0.04, 0.04, dollySteel, 0, 0.96, -0.40));
    [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]].forEach(function (wp) {
      var wh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), new THREE.MeshStandardMaterial({ color: 0x161a1e, roughness: 0.85 }));
      wh.rotation.z = Math.PI / 2;
      wh.position.set(wp[0], 0.055, wp[1]);
      dolly.add(wh);
    });
    // 车上装载高度做旧的危化品标签钢桶 + 暗金属桶盖 + 粗木危废箱与深色金属溶剂罐（与左侧货架质感完全统一！）
    var dollyDrumMat = new THREE.MeshStandardMaterial({ map: T.drumLabel('异丙醇', 'C3H8O Ex', '#8a3c12', '🔥'), metalness: 0.42, roughness: 0.58 });
    var dollyDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.66, 20), dollyDrumMat);
    dollyDrum.position.set(-0.16, 0.50, 0.04);
    dollyDrum.rotation.y = -0.8;
    dollyDrum.castShadow = true;
    dolly.add(dollyDrum);
    var dollyCap = new THREE.Mesh(new THREE.CylinderGeometry(0.246, 0.246, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0x161c21, metalness: 0.65, roughness: 0.56 }));
    dollyCap.position.set(-0.16, 0.83, 0.04);
    dolly.add(dollyCap);
    var strapMat = new THREE.MeshStandardMaterial({ color: 0x6e5416, roughness: 0.86 });
    var dStrap = new THREE.Mesh(new THREE.TorusGeometry(0.248, 0.012, 6, 20), strapMat);
    dStrap.rotation.x = Math.PI / 2;
    dStrap.position.set(-0.16, 0.52, 0.04);
    dolly.add(dStrap);
    var jCanA = makeBox(0.26, 0.30, 0.24, woodMat, 0.22, 0.32, 0.14, true, true);
    var jCanB = makeBox(0.20, 0.32, 0.16, makePbrMat(T.paintedSteelSet('#2b383e', 1, 1), { metalness: 0.45 }), 0.24, 0.33, -0.16, true, true);
    dolly.add(jCanA, jCanB);
    scene.add(dolly);

    addIndustrialFraming(6.5, -21.0, -32.5, 4.45, 3.8);
    addWallStencil('ZONE-03 Ex', '危化品分储与防爆库房', 6.44, 2.85, -29.2, -Math.PI / 2);

    addCeilingLight(-2.6, 4.38, -23.5, 0xd8bd88, 0.28, 8.2, true);
    addCeilingLight(2.6, 4.38, -25.0, 0xbfd4dc, 0.26, 7.8, true);
    addCeilingLight(0, 4.38, -30.5, 0xd8bd88, 0.26, 8.0, true);
    addRotatingRedBeacon(5.0, 4.32, -31.8, 2.5);

    // 1. 左侧重型 3 层危化品货架 + 木托盘 + 带卷边加劲肋 GHS 标签钢桶 (rh_rack)
    var rackGroup = new THREE.Group();
    rackGroup.position.set(-5.35, 0, -24.8);
    [[-0.65, -2.2], [0.65, -2.2], [-0.65, 2.2], [0.65, 2.2]].forEach(function (pt) {
      rackGroup.add(makeBox(0.12, 3.6, 0.12, darkSteel, pt[0], 1.8, pt[1], true, true));
    });
    [-2.2, 2.2].forEach(function (sz) {
      var diag = makeBox(1.55, 0.05, 0.05, darkSteel, 0, 1.5, sz);
      diag.rotation.z = 0.72;
      rackGroup.add(diag);
      var diag2 = makeBox(1.55, 0.05, 0.05, darkSteel, 0, 2.4, sz);
      diag2.rotation.z = -0.72;
      rackGroup.add(diag2);
    });
    [0.2, 1.45, 2.7].forEach(function (ly) {
      rackGroup.add(makeBox(1.38, 0.1, 4.5, orangeBeam, 0, ly, 0, true, true));
      if (ly < 2.5) {
        [-1.1, 0.6].forEach(function (pz) {
          rackGroup.add(makeBox(1.18, 0.09, 1.45, woodMat, 0.04, ly + 0.095, pz, true, true));
        });
      }
    });

    var drumRimMat = new THREE.MeshStandardMaterial({ color: 0x182026, metalness: 0.72, roughness: 0.48 });
    var drumConfigs = [
      { title: '浓硫酸', f: 'H2SO4 98%', col: '#a82222', sym: '⚗', y: 0.78, z: -1.45 },
      { title: '丙酮溶剂', f: 'C3H6O Ex', col: '#b84c14', sym: '🔥', y: 0.78, z: -0.35 },
      { title: '氢氧化钠', f: 'NaOH 强碱', col: '#1f4b8f', sym: '⚠', y: 0.78, z: 0.8 },
      { title: '金属钠', f: 'Na 遇水燃', col: '#9c7414', sym: '⚡', y: 2.03, z: -1.2 },
      { title: '过氧化氢', f: 'H2O2 氧化', col: '#6e2ea6', sym: '⭕', y: 2.03, z: 0.3 }
    ];
    drumConfigs.forEach(function (dc) {
      var dTex = T.drumLabel(dc.title, dc.f, dc.col, dc.sym);
      var dMat = new THREE.MeshStandardMaterial({ map: dTex, roughness: 0.56, metalness: 0.38 });
      var drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 22), dMat);
      drum.position.set(0.05, dc.y, dc.z);
      drum.rotation.y = Math.PI / 2;
      drum.castShadow = true;
      drum.receiveShadow = true;
      rackGroup.add(drum);
      [-0.43, -0.14, 0.14, 0.43].forEach(function (hy) {
        var hoop = new THREE.Mesh(new THREE.TorusGeometry(0.326, 0.015, 6, 20), drumRimMat);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.set(0.05, dc.y + hy, dc.z);
        rackGroup.add(hoop);
      });
    });

    var hdpeMat = new THREE.MeshStandardMaterial({ color: 0xa4afb4, roughness: 0.58, metalness: 0.0 });
    for (var jc = -1.6; jc <= 1.6; jc += 0.8) {
      rackGroup.add(makeBox(0.32, 0.46, 0.28, hdpeMat, 0.1, 2.98, jc, true, true));
    }

    addSign(rackGroup, '危化品配伍分储货架', 'GB 15603-2022 禁混存', '#1b1409', '#b8821c', 1.85, 0.54, 0.72, 3.35, 0, Math.PI / 2);
    scene.add(rackGroup);
    tagInteractable(rackGroup, 'rh_rack', '危化品分储架', 'room_hazmat', new THREE.Vector3(-4.5, 1.7, -24.8));

    // 2. 中左地面围堰：暗钢防漏底盘 + 有机煤油/氧化钠结壳贴花 + 不规则活性钠块 + 消防干砂箱与铁锹 (rh_spill)
    var spillGroup = new THREE.Group();
    spillGroup.position.set(-2.5, 0, -28.6);
    spillGroup.add(makeBox(2.42, 0.03, 2.32, darkSteel, 0, 0.015, 0, false, true)); // 钢制接液底盘
    spillGroup.add(makeBox(2.5, 0.18, 0.16, hazardMat, 0, 0.09, -1.15, true, true));
    spillGroup.add(makeBox(2.5, 0.18, 0.16, hazardMat, 0, 0.09, 1.15, true, true));
    spillGroup.add(makeBox(0.16, 0.18, 2.46, hazardMat, -1.25, 0.09, 0, true, true));
    spillGroup.add(makeBox(0.16, 0.18, 2.46, hazardMat, 1.25, 0.09, 0, true, true));

    var naTex = T.drumLabel('金属钠', 'Na 遇湿易燃', '#a87d14', '🔥');
    var naDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.78, 20), new THREE.MeshStandardMaterial({ map: naTex, metalness: 0.58, roughness: 0.48 }));
    naDrum.rotation.z = 1.22;
    naDrum.position.set(-0.32, 0.34, 0.1);
    naDrum.castShadow = true;
    spillGroup.add(naDrum);

    // 彻底替换黄色煎饼圆盘！改为有机渗漏矿物油/氧化钠结壳贴花 + 真实银灰氧化金属钠块体！
    var naSet = T.sodiumSpillDecalSet();
    var naStain = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.55),
      new THREE.MeshStandardMaterial({
        map: naSet.map,
        roughnessMap: naSet.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        depthWrite: false
      })
    );
    naStain.rotation.x = -Math.PI / 2;
    naStain.position.set(0.24, 0.036, 0.02);
    spillGroup.add(naStain);

    var naChunkMat = new THREE.MeshStandardMaterial({ color: 0x767e85, roughness: 0.64, metalness: 0.52 });
    [[0.18, 0.06, 0.08, 0.11], [0.42, 0.05, -0.10, 0.09], [0.28, 0.05, 0.24, 0.075], [0.05, 0.05, -0.18, 0.08]].forEach(function (ck) {
      var chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(ck[3], 0), naChunkMat);
      chunk.scale.set(1.2, 0.55, 1.0);
      chunk.position.set(ck[0], ck[1], ck[2]);
      spillGroup.add(chunk);
    });
    // 金属钠遇潮缓慢升腾的微弱白色碱雾细烟（增强危机真实感！）
    var nvCount = 16;
    var nvGeo = new THREE.BufferGeometry();
    var nvPos = new Float32Array(nvCount * 3);
    var nvData = [];
    for (var nvi = 0; nvi < nvCount; nvi++) {
      var nl = Math.random();
      nvPos[nvi * 3] = 0.22 + (Math.random() - 0.5) * 0.55;
      nvPos[nvi * 3 + 1] = 0.06 + nl * 0.58;
      nvPos[nvi * 3 + 2] = (Math.random() - 0.5) * 0.45;
      nvData.push({ life: nl, speed: 0.34 + Math.random() * 0.22, ox: nvPos[nvi * 3], oz: nvPos[nvi * 3 + 2], phase: Math.random() * Math.PI * 2 });
    }
    nvGeo.setAttribute('position', new THREE.BufferAttribute(nvPos, 3));
    dyn.sodiumVapor = new THREE.Points(nvGeo, new THREE.PointsMaterial({
      color: 0xd4dee4, size: 0.52, map: T.gasCloudSprite(), transparent: true, opacity: 0.22, depthWrite: false
    }));
    dyn.sodiumVaporData = nvData;
    spillGroup.add(dyn.sodiumVapor);
    dyn.sodiumGlow = new THREE.PointLight(0xd98628, 0.42, 3.4, 2.0);
    dyn.sodiumGlow.position.set(0.25, 0.45, 0);
    spillGroup.add(dyn.sodiumGlow);

    var sandSet = T.drySandSet();
    var sandMat = makePbrMat(sandSet, { roughness: 0.94, metalness: 0.0, normalScale: 1.1 });
    var sandBoxMat = makePbrMat(T.paintedSteelSet('#844214', 1, 1), { metalness: 0.36, normalScale: 0.85 });
    spillGroup.add(makeBox(0.95, 0.68, 0.65, sandBoxMat, -0.75, 0.34, -1.7, true, true));
    spillGroup.add(makeBox(0.84, 0.06, 0.54, sandMat, -0.75, 0.68, -1.7));

    var shovel = new THREE.Group();
    shovel.position.set(-0.18, 0, -1.72);
    shovel.rotation.z = 0.24;
    var shHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 1.05, 10), woodMat);
    shHandle.position.y = 0.68;
    shovel.add(shHandle);
    shovel.add(makeBox(0.24, 0.30, 0.02, darkSteel, 0, 0.16, 0, true, true));
    spillGroup.add(shovel);

    dyn.sandMound = new THREE.Mesh(new THREE.SphereGeometry(0.82, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2), sandMat);
    dyn.sandMound.scale.set(1.05, 0.42, 1.0);
    dyn.sandMound.position.set(0.18, 0.03, 0.05);
    dyn.sandMound.visible = false;
    spillGroup.add(dyn.sandMound);

    addSign(spillGroup, '金属钠渗漏围堰', 'D类禁用水 · 干砂箱', '#1d1208', '#b8821c', 1.45, 0.44, -0.75, 1.12, -1.7, 0);
    scene.add(spillGroup);
    tagInteractable(spillGroup, 'rh_spill', '金属钠围堰泄漏', 'room_hazmat', new THREE.Vector3(-2.4, 0.85, -28.5));

    // 3. 右侧 Ex 防爆工具架（补全 4 条落地钢桌腿 + 下层储物隔板 + 穿孔洞洞挂板 + 挂钩，彻底消灭浮空桌板！）(rh_tools)
    var toolGroup = new THREE.Group();
    toolGroup.position.set(6.05, 0, -24.8);
    var pegMat = makePbrMat(T.pegboardSet(), { metalness: 0.62, normalScale: 1.0 });
    toolGroup.add(makeBox(0.12, 1.45, 2.2, pegMat, 0.28, 1.56, 0, true, true));

    function makeWallWrench(mat, zOff) {
      var wg = new THREE.Group();
      wg.position.set(0.14, 1.46, zOff);
      // 金属挂钩钉
      wg.add(makeBox(0.10, 0.02, 0.02, darkSteel, 0.07, 0.32, 0));
      wg.add(makeBox(0.028, 0.56, 0.055, mat, 0, 0, 0, true, false));
      var jawTop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 16, Math.PI * 1.45), mat);
      jawTop.rotation.y = Math.PI / 2;
      jawTop.rotation.z = 0.65;
      jawTop.position.set(0, 0.30, 0);
      wg.add(jawTop);
      var jawBot = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 8, 14), mat);
      jawBot.rotation.y = Math.PI / 2;
      jawBot.position.set(0, -0.29, 0);
      wg.add(jawBot);
      return wg;
    }

    var ironMat = new THREE.MeshStandardMaterial({ color: 0x62707a, metalness: 0.84, roughness: 0.36 });
    toolGroup.add(makeWallWrench(ironMat, -0.45));
    var copperMat = new THREE.MeshStandardMaterial({ color: 0xc99232, metalness: 0.88, roughness: 0.26 });
    dyn.rackExWrench = makeWallWrench(copperMat, 0.35);
    toolGroup.add(dyn.rackExWrench);

    // 带 4 条落地钢桌腿与下层隔板的实心重型工装台（绝不再悬空！）
    toolGroup.add(makeBox(0.78, 0.07, 2.1, darkSteel, -0.05, 0.88, 0, true, true));
    toolGroup.add(makeBox(0.70, 0.05, 1.98, darkSteel, -0.05, 0.26, 0, false, true));
    [[-0.38, -0.96], [0.28, -0.96], [-0.38, 0.96], [0.28, 0.96]].forEach(function (lp) {
      toolGroup.add(makeBox(0.065, 0.86, 0.065, darkSteel, lp[0], 0.43, lp[1], true, true));
    });
    toolGroup.add(makeBox(0.32, 0.032, 0.26, new THREE.MeshStandardMaterial({ map: T.binderTex('#3b464c', 'EX-SOP'), roughness: 0.82 }), -0.1, 0.93, 0.55));
    addSign(toolGroup, 'Ex d IIB T4 防爆工具架', '严禁铁器火花 · GB 50058', '#1c1508', '#b88b1e', 1.85, 0.54, 0.1, 2.52, 0, -Math.PI / 2);
    scene.add(toolGroup);
    tagInteractable(toolGroup, 'rh_tools', 'Ex 防爆工具架', 'room_hazmat', new THREE.Vector3(5.5, 1.5, -24.8));

    // 4. 门旁卡死的防爆手动门栓 (rh_latch)
    var latchGroup = new THREE.Group();
    latchGroup.position.set(2.3, 1.42, -33.24);
    latchGroup.add(makeBox(0.68, 0.84, 0.22, darkSteel, 0, 0, 0, true, true));
    var lw = new THREE.Group();
    lw.position.set(0, -0.04, 0.18);
    var rustMat = new THREE.MeshStandardMaterial({ color: 0x6b3e22, metalness: 0.65, roughness: 0.60 });
    lw.add(new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 10, 20), rustMat));
    lw.add(makeBox(0.46, 0.04, 0.04, rustMat, 0, 0, 0));
    lw.add(makeBox(0.04, 0.46, 0.04, rustMat, 0, 0, 0));
    dyn.latchWheel = lw;
    latchGroup.add(lw);
    dyn.latchLed = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), new THREE.MeshBasicMaterial({ color: 0xd63636 }));
    dyn.latchLed.position.set(0.22, 0.28, 0.14);
    latchGroup.add(dyn.latchLed);
    addSign(latchGroup, '卡死防爆门栓', '需 Ex 无火花扳手', '#1c1208', '#b8821c', 1.0, 0.34, 0, 0.66, 0.03, 0);
    scene.add(latchGroup);
    tagInteractable(latchGroup, 'rh_latch', '卡死防爆门栓', 'room_hazmat', new THREE.Vector3(2.3, 1.55, -33.0));

    var dH = buildPartitionWallWithDoor(-33.5, 13.0, 4.5, wallMat, hazard, 'rh_door', 'Ex 防爆气密门 →', 'room_hazmat');
    dyn.doorHL = dH.left;
    dyn.doorHR = dH.right;
    dyn.beaconH = dH.beacon;
    dyn.beaconHLight = dH.light;
    dyn.beaconHHalo = dH.halo;
  }

  /* ------------------------------------------------------------------------
     构建 ROOM 4 (内部ID room3)：缓冲与洗消气闸 (z: -33.5 .. -45.5, 平移 Z_SHIFT)
     ------------------------------------------------------------------------ */
  function buildRoom3() {
    var T = Sector7.Textures3D;
    // 物理校准陶瓷砖（metalness=0, roughness=1.0 由校准 roughnessMap 驱动，彻底消除镜面迪厅炫光！）
    var tileMat = makePbrMat(T.deconTileSet(4, 1), { normalScale: 0.58, metalness: 0.0, envMapIntensity: 0.90 });
    var floorMat = makePbrMat(T.concreteFloorSet(4, 4), { normalScale: 0.88, metalness: 0.0, envMapIntensity: 1.30 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(4, 4), { normalScale: 0.85, metalness: 0.06, envMapIntensity: 0.55 });
    var hazard = T.hazardStripe(3, 1);

    scene.add(makeBox(11, 0.2, 12, floorMat, 0, -0.1, -25.5 + Z_SHIFT, false, true));
    scene.add(makeBox(11, 0.2, 12, ceilMat, 0, 3.9, -25.5 + Z_SHIFT, false, false));
    scene.add(makeBox(0.35, 4.0, 12, tileMat, -5.65, 1.9, -25.5 + Z_SHIFT, false, true));
    scene.add(makeBox(0.35, 4.0, 12, tileMat, 5.65, 1.9, -25.5 + Z_SHIFT, false, true));

    var drainMat = makePbrMat(T.metalGrateSet(3, 1), { normalScale: 0.85, metalness: 0.66 });
    scene.add(makeBox(1.8, 0.025, 0.42, drainMat, 0, 0.012, -23.0 + Z_SHIFT));
    addFloorPuddle(-4.2, -24.5 + Z_SHIFT, 2.6, 2.2, 0.2);
    addFloorPuddle(0.2, -23.0 + Z_SHIFT, 2.4, 1.5, -0.15);

    var wetConeMat = makePbrMat(T.paintedSteelSet('#9a7416', 1, 1), { metalness: 0.12, normalScale: 0.65 });
    var aFrame = new THREE.Group();
    aFrame.position.set(2.85, 0, -27.0 + Z_SHIFT); // 移离右下前景避免与右手手腕重叠！
    aFrame.rotation.y = -0.55;
    var afL = makeBox(0.36, 0.56, 0.03, wetConeMat, 0, 0.27, -0.09, true, true); afL.rotation.x = 0.22;
    var afR = makeBox(0.36, 0.56, 0.03, wetConeMat, 0, 0.27,  0.09, true, true); afR.rotation.x = -0.22;
    aFrame.add(afL); aFrame.add(afR);
    scene.add(aFrame);

    scene.add(makeBox(0.65, 0.92, 0.65, wetConeMat, 4.85, 0.46, -21.2 + Z_SHIFT, true, true));
    var hoseMat = new THREE.MeshStandardMaterial({ color: 0x161b1f, roughness: 0.84, metalness: 0.0 });
    for (var hc = 0; hc < 3; hc++) {
      var hoseCoil = new THREE.Mesh(new THREE.TorusGeometry(0.24 + hc * 0.025, 0.022, 8, 22), hoseMat);
      hoseCoil.rotation.y = Math.PI / 2;
      hoseCoil.position.set(-5.38, 1.45, -21.6 + Z_SHIFT);
      scene.add(hoseCoil);
    }

    addIndustrialFraming(5.5, -20.8 + Z_SHIFT, -30.5 + Z_SHIFT, 3.85, 4.8);
    addWallStencil('ZONE-04', '洗消与受限缓冲气闸', 5.44, 2.75, -22.2 + Z_SHIFT, -Math.PI / 2);

    addCeilingLight(0, 3.78, -22.5 + Z_SHIFT, 0xc8dce0, 0.30, 7.8, true);
    addCeilingLight(0, 3.78, -28.2 + Z_SHIFT, 0xc8dce0, 0.28, 7.6, true);
    addRotatingRedBeacon(-4.2, 3.72, -30.2 + Z_SHIFT, 2.6);

    // 1. 左侧应急喷淋与洗眼站（补全实体横向供水支管 + 三通管件 + 下排水弯管，彻底修复洗眼盆与推手浮空穿帮！）(r3_eyewash)
    var eyeGroup = new THREE.Group();
    eyeGroup.position.set(-5.0, 0, -24.5 + Z_SHIFT);
    var safeGreen  = makePbrMat(T.cylindricalPaintSet('#18663a', false), { metalness: 0.34, normalScale: 0.6 });
    var safeYel    = makePbrMat(T.cylindricalPaintSet('#9e7c18', false), { metalness: 0.24, normalScale: 0.6 });
    var chromePipe = new THREE.MeshStandardMaterial({ color: 0xb6c2ca, metalness: 0.86, roughness: 0.26 });

    var mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 2.85, 16), safeGreen);
    mainPipe.position.set(-0.2, 1.42, 0);
    mainPipe.castShadow = true;
    eyeGroup.add(mainPipe);
    var baseDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.06, 16), safeYel);
    baseDisk.position.set(-0.2, 0.03, 0);
    eyeGroup.add(baseDisk);
    eyeGroup.add(makeBox(0.32, 0.05, 0.16, safeYel, 0.05, 0.08, 0, true, true));

    // 横向供水支管 + 三通接头 + 盆底排水支管（物理连通洗眼盆与立柱！）
    var teeJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.14, 14), chromePipe);
    teeJoint.position.set(-0.2, 1.04, 0);
    eyeGroup.add(teeJoint);
    var branchPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.44, 12), safeGreen);
    branchPipe.rotation.z = Math.PI / 2;
    branchPipe.position.set(0.02, 1.04, 0);
    eyeGroup.add(branchPipe);
    var bowlStem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 12), chromePipe);
    bowlStem.position.set(0.22, 1.04, 0);
    eyeGroup.add(bowlStem);

    var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.92, 12), safeGreen);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.25, 2.76, 0);
    eyeGroup.add(arm);
    var head = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.18, 22), safeGreen);
    head.position.set(0.62, 2.62, 0);
    eyeGroup.add(head);
    var rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.95, 8), chromePipe);
    rod.position.set(0.32, 2.25, 0);
    eyeGroup.add(rod);
    // 焊接式三角应急拉手环
    var pullBarH = makeBox(0.18, 0.02, 0.02, safeYel, 0.32, 1.72, 0);
    var pullBarL = makeBox(0.018, 0.14, 0.018, safeYel, 0.26, 1.78, 0); pullBarL.rotation.z = -0.45;
    var pullBarR = makeBox(0.018, 0.14, 0.018, safeYel, 0.38, 1.78, 0); pullBarR.rotation.z = 0.45;
    eyeGroup.add(pullBarH, pullBarL, pullBarR);

    var bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.12, 0.18, 22), safeGreen);
    bowl.position.set(0.22, 1.12, 0);
    eyeGroup.add(bowl);
    [-0.08, 0.08].forEach(function (nz) {
      var noz = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.09, 10), chromePipe);
      noz.position.set(0.22, 1.24, nz);
      eyeGroup.add(noz);
    });
    // 物理连接至洗眼阀杆的黄色推手阀片
    var paddleArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 8), chromePipe);
    paddleArm.rotation.x = Math.PI / 2;
    paddleArm.position.set(0.24, 1.08, 0.14);
    eyeGroup.add(paddleArm);
    eyeGroup.add(makeBox(0.14, 0.11, 0.024, safeYel, 0.24, 1.13, 0.23));

    var wCount = 110;
    var wGeo = new THREE.BufferGeometry();
    var wPos = new Float32Array(wCount * 3);
    for (var wi2 = 0; wi2 < wCount; wi2++) {
      wPos[wi2 * 3] = 0.62 + (Math.random() - 0.5) * 0.42;
      wPos[wi2 * 3 + 1] = Math.random() * 2.55;
      wPos[wi2 * 3 + 2] = (Math.random() - 0.5) * 0.42;
    }
    wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
    dyn.showerWater = new THREE.Points(wGeo, new THREE.PointsMaterial({
      color: 0xaad8e6, size: 0.14, map: T.rainStreakSprite(), transparent: true, opacity: 0.68, depthWrite: false
    }));
    dyn.showerWater.visible = false;
    eyeGroup.add(dyn.showerWater);

    addSign(eyeGroup, '应急喷淋洗眼站', '≥15min · 10秒可达', '#0b1c12', '#269e68', 1.48, 0.48, -0.32, 3.16, 0, Math.PI / 2);
    scene.add(eyeGroup);
    tagInteractable(eyeGroup, 'r3_eyewash', '应急喷淋洗眼', 'room3', new THREE.Vector3(-4.6, 1.85, -24.5 + Z_SHIFT));

    // 2. 挡道蓝色废液桶（换用无铆钉圆柱形危废桶专属贴图！）(r3_barrels)
    var barrelsGroup = new THREE.Group();
    barrelsGroup.position.set(-3.75, 0, -24.4 + Z_SHIFT);
    var blueDrum = makePbrMat(T.cylindricalPaintSet('#1c3c6e', true), { metalness: 0.22, normalScale: 0.5 });
    var drumCap = new THREE.MeshStandardMaterial({ color: 0x0e141c, roughness: 0.72, metalness: 0.15 });
    [{ x: 0, z: -0.38 }, { x: 0.18, z: 0.42 }].forEach(function (bp) {
      var d = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.98, 22), blueDrum);
      d.position.set(bp.x, 0.49, bp.z);
      d.castShadow = true;
      d.receiveShadow = true;
      barrelsGroup.add(d);
      [0.28, 0.68].forEach(function (hy) {
        var hoop = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.022, 8, 22), drumCap);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.set(bp.x, hy, bp.z);
        barrelsGroup.add(hoop);
      });
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 22), drumCap);
      cap.position.set(bp.x, 0.98, bp.z);
      barrelsGroup.add(cap);
    });
    dyn.barrelsGroup = barrelsGroup;
    scene.add(barrelsGroup);
    tagInteractable(barrelsGroup, 'r3_barrels', '障碍废液桶', 'room3', new THREE.Vector3(-3.65, 1.05, -24.4 + Z_SHIFT));

    // 3. 地面强酸溅洒有机贴花（带弯月面与腐蚀气泡法线贴图 + 缓慢升腾微酸雾！）+ 多部件半透明暗琥珀玻璃试剂瓶 + 沉稳 316L 实验推车 (r3_spill)
    var spillGroup = new THREE.Group();
    spillGroup.position.set(-0.3, 0, -25.4 + Z_SHIFT);
    var acidSet = T.acidSpillDecalSet();
    var puddle = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 2.05),
      new THREE.MeshStandardMaterial({
        map: acidSet.map,
        normalMap: acidSet.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: acidSet.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0.94,
        envMapIntensity: 1.65,
        depthWrite: false
      })
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(-0.22, 0.015, 0.38);
    puddle.receiveShadow = true;
    spillGroup.add(puddle);

    // 酸液滩上方缓慢飘散的微弱淡黄白腐蚀酸雾
    var avCount = 14;
    var avGeo = new THREE.BufferGeometry();
    var avPos = new Float32Array(avCount * 3);
    var avData = [];
    for (var avi = 0; avi < avCount; avi++) {
      var al = Math.random();
      avPos[avi * 3] = -0.22 + (Math.random() - 0.5) * 1.1;
      avPos[avi * 3 + 1] = 0.04 + al * 0.52;
      avPos[avi * 3 + 2] = 0.38 + (Math.random() - 0.5) * 0.9;
      avData.push({ life: al, speed: 0.28 + Math.random() * 0.18, ox: avPos[avi * 3], oz: avPos[avi * 3 + 2], phase: Math.random() * Math.PI * 2 });
    }
    avGeo.setAttribute('position', new THREE.BufferAttribute(avPos, 3));
    dyn.acidVapor = new THREE.Points(avGeo, new THREE.PointsMaterial({
      color: 0xd4dca2, size: 0.48, map: T.gasCloudSprite(), transparent: true, opacity: 0.13, depthWrite: false
    }));
    dyn.acidVaporData = avData;
    spillGroup.add(dyn.acidVapor);

    // 倒在酸液边缘的多部件半透明深琥珀玻璃试剂瓶（瓶身 + 收肩锥 + 窄瓶口 + 螺纹黑盖 + 白色化学标贴，告别橘色粉笔棒！）
    var amberGlass = new THREE.MeshStandardMaterial({ color: 0x4c1c06, roughness: 0.10, metalness: 0.04, transparent: true, opacity: 0.84 });
    var bottleCapMat = new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.72, metalness: 0.08 });
    var bottleLblMat = new THREE.MeshStandardMaterial({ color: 0xb0b6b2, roughness: 0.85, metalness: 0.0 });
    function makeReagentBottle(scale) {
      var sc = scale || 1.0;
      var bg = new THREE.Group();
      var bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.062 * sc, 0.062 * sc, 0.16 * sc, 16), amberGlass);
      bBody.position.y = 0.08 * sc;
      var bLbl = new THREE.Mesh(new THREE.CylinderGeometry(0.0632 * sc, 0.0632 * sc, 0.075 * sc, 16, 1, true), bottleLblMat);
      bLbl.position.y = 0.085 * sc;
      var bShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.024 * sc, 0.062 * sc, 0.055 * sc, 16), amberGlass);
      bShoulder.position.y = 0.187 * sc;
      var bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * sc, 0.024 * sc, 0.032 * sc, 14), amberGlass);
      bNeck.position.y = 0.230 * sc;
      var bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.026 * sc, 0.026 * sc, 0.024 * sc, 14), bottleCapMat);
      bCap.position.y = 0.252 * sc;
      bg.add(bBody, bLbl, bShoulder, bNeck, bCap);
      return bg;
    }
    var fallenBottle = makeReagentBottle(1.0);
    fallenBottle.rotation.z = Math.PI / 2;
    fallenBottle.rotation.y = 0.65;
    fallenBottle.position.set(-0.62, 0.062, 0.56);
    spillGroup.add(fallenBottle);

    // 带 4 个万向脚轮、围边护栏与推手的深沉做旧 316L 不锈钢化工实验车（压低顶灯直射高光，杜绝粉白过曝！）
    var steelShiny = makePbrMat(T.brushedStainlessSet(2, 2), { color: 0x768088, metalness: 0.78, normalScale: 0.44, envMapIntensity: 0.52 });
    var wheelMat = new THREE.MeshStandardMaterial({ color: 0x161a1e, roughness: 0.86 });
    spillGroup.add(makeBox(1.12, 0.05, 0.66, steelShiny, 0.75, 0.88, -0.35, true, true));
    spillGroup.add(makeBox(1.12, 0.05, 0.66, steelShiny, 0.75, 0.32, -0.35, true, true));
    // 顶部四周防滑落围栏边
    spillGroup.add(makeBox(1.12, 0.06, 0.02, steelShiny, 0.75, 0.93, -0.67));
    spillGroup.add(makeBox(1.12, 0.06, 0.02, steelShiny, 0.75, 0.93, -0.03));
    // 左侧管状推手
    spillGroup.add(makeBox(0.03, 0.14, 0.03, steelShiny, 0.19, 0.98, -0.62));
    spillGroup.add(makeBox(0.03, 0.14, 0.03, steelShiny, 0.19, 0.98, -0.08));
    spillGroup.add(makeBox(0.03, 0.03, 0.58, steelShiny, 0.19, 1.05, -0.35));
    [[0.24, -0.64], [1.26, -0.64], [0.24, -0.06], [1.26, -0.06]].forEach(function (pt) {
      spillGroup.add(makeBox(0.045, 0.84, 0.045, steelShiny, pt[0], 0.50, pt[1], true, true));
      var caster = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.032, 10), wheelMat);
      caster.rotation.x = Math.PI / 2;
      caster.position.set(pt[0], 0.045, pt[1]);
      spillGroup.add(caster);
    });
    spillGroup.add(makeBox(0.32, 0.03, 0.24, new THREE.MeshStandardMaterial({ map: T.binderTex('#404c52', 'DECON'), roughness: 0.82 }), 0.72, 0.92, -0.32, true, true));
    var bottle = makeReagentBottle(0.92);
    bottle.position.set(1.06, 0.90, -0.38);
    spillGroup.add(bottle);
    var bottle2 = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.18, 12), new THREE.MeshStandardMaterial({ color: 0x8a9aa4, roughness: 0.22, transparent: true, opacity: 0.75 }));
    bottle2.position.set(0.95, 0.99, -0.22);
    spillGroup.add(bottle2);
    scene.add(spillGroup);
    tagInteractable(spillGroup, 'r3_spill', '酸液与记录', 'room3', new THREE.Vector3(0.2, 0.9, -25.4 + Z_SHIFT));

    // 4. 强制机械排风机开关 + 深邃圆柱风道罩 + 6叶斜角金属扇叶 + 同心钢丝防护网 (r3_fan)
    var fanGroup = new THREE.Group();
    fanGroup.position.set(4.95, 0, -25.2 + Z_SHIFT);
    var ductSteel = makePbrMat(T.paintedSteelSet('#242f36', 1, 2), { metalness: 0.56, normalScale: 0.85 });
    var ctrlBoxMat = makePbrMat(T.paintedSteelSet('#1f4238', 1, 1), { metalness: 0.42, normalScale: 0.8 });
    fanGroup.add(makeBox(0.68, 3.9, 0.78, ductSteel, 0.2, 1.95, 0, true, true));
    fanGroup.add(makeBox(0.34, 0.8, 0.58, ctrlBoxMat, -0.22, 1.48, 0, true, true));
    dyn.fanLed = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), new THREE.MeshBasicMaterial({ color: 0xd63636 }));
    dyn.fanLed.position.set(-0.42, 1.72, 0);
    fanGroup.add(dyn.fanLed);
    addSign(fanGroup, '强制排风机开关', '先通风 · 再检测', '#0b1815', '#269e68', 1.22, 0.44, -0.16, 2.28, 0, -Math.PI / 2);
    scene.add(fanGroup);
    tagInteractable(fanGroup, 'r3_fan', '强排风机', 'room3', new THREE.Vector3(4.45, 1.55, -25.2 + Z_SHIFT));

    // 顶部深暗圆柱形排风罩腔 + 同心防护网 + 6 片倾角工业金属扇叶（彻底取代平面纸片十字！）
    var fanCenterZ = -25.2 + Z_SHIFT;
    var darkShroud = makePbrMat(T.rustedBeamSet(2, 1), { metalness: 0.76, normalScale: 0.9 });
    var fanCavity = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.55, 28, 1, true), darkShroud);
    fanCavity.position.set(0, 3.55, fanCenterZ);
    scene.add(fanCavity);
    var fanWell = new THREE.Mesh(new THREE.CircleGeometry(1.05, 28), new THREE.MeshStandardMaterial({ color: 0x06080b, roughness: 0.98 }));
    fanWell.rotation.x = Math.PI / 2;
    fanWell.position.set(0, 3.72, fanCenterZ);
    scene.add(fanWell);
    [0.38, 0.70, 1.02].forEach(function (gr) {
      var cageRing = new THREE.Mesh(new THREE.TorusGeometry(gr, 0.018, 6, 28), darkShroud);
      cageRing.rotation.x = Math.PI / 2;
      cageRing.position.set(0, 3.26, fanCenterZ);
      scene.add(cageRing);
    });
    for (var cg = 0; cg < 4; cg++) {
      var bar = makeBox(2.04, 0.018, 0.018, darkShroud, 0, 3.26, fanCenterZ);
      bar.rotation.y = (cg * Math.PI) / 4;
      scene.add(bar);
    }
    var blades = new THREE.Group();
    blades.position.set(0, 3.44, fanCenterZ);
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.24, 16), darkShroud);
    blades.add(hub);
    var bladeMat = makePbrMat(T.rustedBeamSet(1, 1), { metalness: 0.78, normalScale: 0.8 });
    for (var bi = 0; bi < 6; bi++) {
      var bHolder = new THREE.Group();
      bHolder.rotation.y = (bi * Math.PI * 2) / 6;
      var b = makeBox(0.76, 0.025, 0.22, bladeMat, 0.54, 0, 0);
      b.rotation.x = 0.34; // 真实涡轮风扇倾角！
      bHolder.add(b);
      blades.add(bHolder);
    }
    dyn.fanBlades = blades;
    scene.add(blades);

    // 5. 气闸环境监测终端 (r3_sensor)
    var sensGroup = new THREE.Group();
    sensGroup.position.set(2.35, 1.48, -31.26 + Z_SHIFT);
    sensGroup.add(makeBox(0.9, 0.66, 0.18, ductSteel, 0, 0, 0, true, true));
    var sScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x020504, emissive: 0xffffff, emissiveMap: T.crtScreen('alarm'), emissiveIntensity: 0.92, roughness: 0.12, metalness: 0.0, envMapIntensity: 0.22 })
    );
    sScreen.position.set(0, 0, 0.1);
    sensGroup.add(sScreen);
    addSign(sensGroup, '气闸气体监测终端', 'GB 30871-2022', '#0b1519', '#4b9ca3', 1.15, 0.38, 0, 0.58, 0.03, 0);
    scene.add(sensGroup);
    tagInteractable(sensGroup, 'r3_sensor', '监测终端', 'room3', new THREE.Vector3(2.35, 1.55, -31.0 + Z_SHIFT));

    var d3 = buildPartitionWallWithDoor(-31.5 + Z_SHIFT, 11.0, 3.9, tileMat, hazard, 'r3_door', '户外逃生门 →', 'room3');
    dyn.door3L = d3.left;
    dyn.door3R = d3.right;
    dyn.beacon3 = d3.beacon;
    dyn.beacon3Light = d3.light;
    dyn.beacon3Halo = d3.halo;
  }

  /* ------------------------------------------------------------------------
     构建 ROOM 5 (内部ID room4)：厂区夜间应急通道 (z: -45.5 .. -66.5, 雨夜 RE2 风格工业厂区!)
     ------------------------------------------------------------------------ */
  function buildRoom4() {
    var T = Sector7.Textures3D;
    // RE2 暴雨夜漆黑湿润反光沥青（MeshPhysicalMaterial clearcoat 水膜 + metalness=0，告别干棕泥地与黑虫裂纹！）
    var asphaltSet = T.wetAsphaltSet(7, 7);
    var asphalt = makePbrMat(asphaltSet, {
      physical: true,
      clearcoat: 1.0,
      clearcoatRoughness: 0.78,
      clearcoatRoughnessMap: asphaltSet.roughnessMap,
      normalScale: 0.88,
      metalness: 0.0,
      envMapIntensity: 2.35
    });
    var concrete = makePbrMat(T.concreteWallSet(6, 1), { normalScale: 1.0, metalness: 0.0 });
    var steel = makePbrMat(T.rustedBeamSet(2, 1), { metalness: 0.76, normalScale: 0.95, envMapIntensity: 1.25 });
    var hazard = makePbrMat(T.hazardStripeSet(4, 1), { metalness: 0.14, normalScale: 0.8 });
    var fenceMat = new THREE.MeshStandardMaterial({
      map: T.chainLinkFence(12, 2),
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      metalness: 0.65,
      roughness: 0.52
    });

    // 深沉暴风雨云幕天空穹顶（让远景炼化塔楼剪影与闪烁航空灯极具层次！）
    var skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(86, 24, 16),
      new THREE.MeshBasicMaterial({ map: T.stormSkyTex(), side: THREE.BackSide, fog: false })
    );
    skyDome.position.set(0, 6, -44 + Z_SHIFT);
    scene.add(skyDome);

    scene.add(makeBox(26, 0.2, 22, asphalt, 0, -0.1, -42.5 + Z_SHIFT, false, true));
    addFloorPuddle(-2.4, -38.0 + Z_SHIFT, 4.2, 3.0, 0.3);
    addFloorPuddle(3.6, -42.2 + Z_SHIFT, 3.8, 2.8, -0.4);

    // 带真实镀锌立柱、上下横杆与顶部 Y 型防攀铁丝网臂的厂区围栏！
    function addFenceRun(x1, z1, x2, z2) {
      var dx = x2 - x1, dz = z2 - z1;
      var len = Math.hypot(dx, dz);
      var midX = (x1 + x2) / 2, midZ = (z1 + z2) / 2;
      var rotY = Math.atan2(dx, dz);
      var grp = new THREE.Group();
      grp.position.set(midX, 0, midZ);
      grp.rotation.y = rotY;
      // 混凝土低墙基座 + 透视铁丝网
      grp.add(makeBox(0.45, 1.4, len, concrete, 0, 0.7, 0, false, true));
      var mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.8), fenceMat);
      mesh.rotation.y = Math.PI / 2;
      mesh.position.set(0, 2.8, 0);
      grp.add(mesh);
      // 顶部与底部水平钢管横栏
      grp.add(makeBox(0.06, 0.06, len, steel, 0, 4.18, 0));
      grp.add(makeBox(0.06, 0.06, len, steel, 0, 1.44, 0));
      // 每 3.2m 一根实体钢立柱 + 顶部外倾 Y 型刺网撑臂
      var posts = Math.max(2, Math.floor(len / 3.2));
      for (var pi = 0; pi <= posts; pi++) {
        var pz = -len / 2 + (pi / posts) * len;
        grp.add(makeBox(0.08, 2.88, 0.08, steel, 0, 2.84, pz));
        var armL = makeBox(0.04, 0.42, 0.04, steel, -0.14, 4.38, pz); armL.rotation.z = 0.65;
        var armR = makeBox(0.04, 0.42, 0.04, steel,  0.14, 4.38, pz); armR.rotation.z = -0.65;
        grp.add(armL, armR);
      }
      scene.add(grp);
    }
    addFenceRun(-12.8, -53.2 + Z_SHIFT,  12.8, -53.2 + Z_SHIFT);
    addFenceRun(-12.8, -31.5 + Z_SHIFT, -12.8, -53.2 + Z_SHIFT);
    addFenceRun( 12.8, -31.5 + Z_SHIFT,  12.8, -53.2 + Z_SHIFT);

    scene.add(makeBox(7.2, 4.0, 0.45, concrete, -9.1, 2.0, -31.5 + Z_SHIFT, false, true));
    scene.add(makeBox(7.2, 4.0, 0.45, concrete, 9.1, 2.0, -31.5 + Z_SHIFT, false, true));

    // 多层次精细远景化工天际线（精馏塔 + 检修平台环 + 暖色工艺平台工作灯 + 高架管桥 + LPG 球罐 + 红色航空障碍灯！）
    var silMat = new THREE.MeshStandardMaterial({ color: 0x0b1218, roughness: 0.92, metalness: 0.25 });
    var deckGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb866 });

    function addDistantTower(tx, tz, rad, h) {
      var tw = new THREE.Group();
      tw.position.set(tx, 0, tz);
      var col = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.12, h, 16), silMat);
      col.position.y = h / 2;
      tw.add(col);
      // 3 层环形检修平台与远景暖钠工作灯点
      for (var lv = 1; lv <= 3; lv++) {
        var py = h * (lv * 0.26);
        var ring = new THREE.Mesh(new THREE.CylinderGeometry(rad + 0.7, rad + 0.7, 0.22, 16), silMat);
        ring.position.y = py;
        tw.add(ring);
        var wkDot = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.25), deckGlowMat);
        wkDot.position.set(0, py + 0.65, rad + 0.68);
        tw.add(wkDot);
      }
      scene.add(tw);
    }
    addDistantTower(-15.5, -65 + Z_SHIFT, 1.5, 14.5);
    addDistantTower(6.5, -68 + Z_SHIFT, 1.2, 17.5);
    addDistantTower(-4.2, -71 + Z_SHIFT, 0.95, 20.5);
    scene.add(makeBox(28, 0.85, 1.4, silMat, -3, 7.8, -64 + Z_SHIFT));
    var lpgSphere = new THREE.Mesh(new THREE.SphereGeometry(4.2, 20, 14), silMat);
    lpgSphere.position.set(14.5, 5.2, -66 + Z_SHIFT);
    scene.add(lpgSphere);

    [[-4.2, 20.8, -71 + Z_SHIFT], [6.5, 17.8, -68 + Z_SHIFT], [-15.5, 14.8, -65 + Z_SHIFT]].forEach(function (pt, idx) {
      var avSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: T.softGlowSprite(),
        color: 0xff2a22,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }));
      avSprite.position.set(pt[0], pt[1], pt[2]);
      avSprite.scale.set(1.4, 1.4, 1);
      scene.add(avSprite);
      dyn.aviationLights.push({ sprite: avSprite, phase: idx * 2.1 });
    });

    // 做旧剥落车行黄色撤离标线（真实磨蚀沥青透底，双侧等高贴地！）
    var walkLine = makePbrMat(T.roadStripeSet(1, 7), { metalness: 0.0, transparent: true, opacity: 0.92, depthWrite: false });
    var yLineL = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 9.0), walkLine);
    yLineL.rotation.x = -Math.PI / 2; yLineL.position.set(-2.6, 0.014, -36.5 + Z_SHIFT); yLineL.receiveShadow = true;
    var yLineR = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 9.0), walkLine);
    yLineR.rotation.x = -Math.PI / 2; yLineR.position.set(2.6, 0.014, -36.5 + Z_SHIFT); yLineR.receiveShadow = true;
    scene.add(yLineL, yLineR);

    // 冷雨夜阴云顶反射光 + 暖钠高杆泛光灯双色调对比（让湿黑沥青与积水洼拉出电影级雨夜高光带！）
    var yardMoon = new THREE.PointLight(0x648ca8, 0.72, 36, 1.45);
    yardMoon.position.set(-4, 10.2, -38.5 + Z_SHIFT);
    scene.add(yardMoon);
    var yardSkyGlint = new THREE.PointLight(0x4b7496, 0.85, 28, 1.4);
    yardSkyGlint.position.set(2.5, 6.2, -48.5 + Z_SHIFT);
    scene.add(yardSkyGlint);
    var yardSodium = new THREE.SpotLight(0xffb45c, 2.3, 26, Math.PI / 2.6, 0.82, 1.55);
    yardSodium.position.set(0.2, 6.75, -40.5 + Z_SHIFT);
    var ysTarget = new THREE.Object3D();
    ysTarget.position.set(0.2, 0, -40.5 + Z_SHIFT);
    scene.add(yardSodium);
    scene.add(ysTarget);
    yardSodium.target = ysTarget;

    // 1. 中央高杆红白连续织物风向标 + 极柔和 Fresnel 羽化泛光雨雾锥（彻底消灭生硬三角形 UFO 光锥！）(r4_windsock)
    var mastGroup = new THREE.Group();
    mastGroup.position.set(0, 0, -40.5 + Z_SHIFT);
    var mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.16, 6.8, 18), steel);
    mastPole.position.y = 3.4;
    mastPole.castShadow = true;
    mastGroup.add(mastPole);
    mastGroup.add(makeBox(0.68, 0.48, 0.68, concrete, 0, 0.24, 0));
    // 顶部双联钠灯灯头 + 柔和光源微晕
    mastGroup.add(makeBox(1.05, 0.24, 0.34, steel, 0, 6.88, 0));
    mastGroup.add(makeBox(0.86, 0.06, 0.24, new THREE.MeshBasicMaterial({ color: 0xffdfb0 }), 0, 6.75, 0));
    var lampHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.softGlowSprite(),
      color: 0xffcc88,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    lampHalo.position.set(0, 6.72, 0);
    lampHalo.scale.set(2.4, 2.4, 1);
    mastGroup.add(lampHalo);

    // 边缘完全 Fresnel 物理消融 + 上下柔和归零的雨夜空气散射光柱（绝无任何直线三角形硬边，且在触地前完全淡出！）
    var yardBeamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color(0xffc982) },
        uOpacity: { value: 0.014 }
      },
      vertexShader: [
        'varying vec3 vNormV;',
        'varying vec3 vViewPos;',
        'varying float vY;',
        'void main() {',
        '  vY = uv.y;', // 1.0=顶部灯头, 0.0=底部
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vViewPos = -mv.xyz;',
        '  vNormV = normalize(normalMatrix * normal);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision mediump float;',
        'uniform vec3 uColor;',
        'uniform float uOpacity;',
        'varying vec3 vNormV;',
        'varying vec3 vViewPos;',
        'varying float vY;',
        'void main() {',
        '  vec3 N = normalize(vNormV);',
        '  vec3 V = normalize(vViewPos);',
        '  float edge = pow(abs(dot(N, V)), 2.9);',
        '  float topFade = smoothstep(1.0, 0.84, vY);',
        '  float botFade = smoothstep(0.08, 0.58, vY);',
        '  float a = edge * topFade * botFade * uOpacity;',
        '  gl_FragColor = vec4(uColor * a, a);',
        '}'
      ].join('\n')
    });
    var beamCone = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 3.6, 5.4, 24, 1, true), yardBeamMat);
    beamCone.position.y = 4.05; // 悬于离地 1.35m 处便提前消融，绝不在湿沥青上切出多边形亮圈！
    mastGroup.add(beamCone);

    // 一体化细分连续帆布风向袋（+ 镀锌旋转环与 4 根拉绳，告别断裂跳动分段圆筒！）
    var sockTex = T.windsockStripe();
    var sockMat = new THREE.MeshStandardMaterial({
      map: sockTex,
      emissive: 0xa64416,
      emissiveIntensity: 0.03,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0
    });
    var sockGeo = new THREE.CylinderGeometry(0.13, 0.33, 2.45, 20, 18, true);
    sockGeo.rotateZ(-Math.PI / 2); // 沿 +X 轴向右飘扬（风从西北吹向东南！）
    sockGeo.translate(1.50, 0, 0);
    var sockMesh = new THREE.Mesh(sockGeo, sockMat);
    sockMesh.position.set(0.12, 5.45, 0);
    mastGroup.add(sockMesh);
    dyn.windsockMesh = sockMesh;
    dyn.windsockBasePos = new Float32Array(sockGeo.attributes.position.array);
    // 风袋镀锌骨架支撑圈与连接横杆
    var sockRing = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.016, 6, 18), steel);
    sockRing.rotation.y = Math.PI / 2;
    sockRing.position.set(0.39, 5.45, 0);
    mastGroup.add(sockRing);
    mastGroup.add(makeBox(0.32, 0.024, 0.024, steel, 0.24, 5.45, 0));

    addSign(mastGroup, '高杆气象风向标', '请自行观测风袋指向', '#1a1308', '#b8761c', 2.15, 0.60, 0, 2.45, 0.22, 0);
    scene.add(mastGroup);
    tagInteractable(mastGroup, 'r4_windsock', '红白风向标', 'room4', new THREE.Vector3(0.45, 4.35, -40.5 + Z_SHIFT));

    // 2. 左侧西北侧高架平台与完整双斜梁+立柱钢楼梯 + 真实防爆金属护笼灯具（告别光秃黄色棒棒糖圆球！）(r4_upwind)
    var upwindGroup = new THREE.Group();
    var deckMat = makePbrMat(T.concreteFloorSet(2, 3), { normalScale: 0.85, metalness: 0.0 });
    upwindGroup.add(makeBox(4.0, 2.35, 6.2, deckMat, -10.3, 1.175, -42.4 + Z_SHIFT, true, true));
    for (var st = 0; st < 10; st++) {
      var sx = -4.8 - st * 0.38;
      var sy = 0.12 + st * 0.235;
      upwindGroup.add(makeBox(0.42, 0.09, 3.2, steel, sx, sy, -42.4 + Z_SHIFT, true, true));
    }
    // 两侧斜向承重梯梁 + 竖向扶手立柱（让楼梯扎实落地绝不悬空！）
    [-40.75 + Z_SHIFT, -44.05 + Z_SHIFT].forEach(function (rz) {
      var stringer = makeBox(4.55, 0.24, 0.08, steel, -6.52, 1.16, rz, true, true);
      stringer.rotation.z = -0.55;
      upwindGroup.add(stringer);
      var rail = makeBox(4.45, 0.06, 0.06, steel, -6.5, 1.98, rz);
      rail.rotation.z = -0.55;
      upwindGroup.add(rail);
      for (var sp = 0; sp < 4; sp++) {
        var px = -4.85 - sp * 1.15;
        var py = 0.56 + sp * 0.72;
        upwindGroup.add(makeBox(0.055, 0.96, 0.055, steel, px, py, rz));
      }
    });

    // 真实工业防爆笼罩警示柱灯（取代裸露纯黄圆球！）
    upwindGroup.add(makeBox(0.12, 1.55, 0.12, steel, -8.45, 3.12, -40.5 + Z_SHIFT, true, true));
    var lanternCap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.08, 16), steel);
    lanternCap.position.set(-8.45, 4.14, -40.5 + Z_SHIFT);
    upwindGroup.add(lanternCap);
    var lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.10, 16), steel);
    lanternBase.position.set(-8.45, 3.84, -40.5 + Z_SHIFT);
    upwindGroup.add(lanternBase);
    dyn.upwindBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.24, 16),
      new THREE.MeshStandardMaterial({ color: 0xc99220, emissive: 0xe69f22, emissiveIntensity: 1.35, roughness: 0.22, transparent: true, opacity: 0.88 })
    );
    dyn.upwindBeacon.position.set(-8.45, 3.99, -40.5 + Z_SHIFT);
    upwindGroup.add(dyn.upwindBeacon);
    for (var lc = 0; lc < 4; lc++) {
      var la = (lc * Math.PI) / 2;
      var lBar = makeBox(0.018, 0.28, 0.018, steel, -8.45 + Math.cos(la) * 0.135, 3.99, -40.5 + Z_SHIFT + Math.sin(la) * 0.135);
      upwindGroup.add(lBar);
    }
    var upHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.softGlowSprite(),
      color: 0xffb84d,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    upHalo.position.set(-8.45, 3.99, -40.5 + Z_SHIFT);
    upHalo.scale.set(1.3, 1.3, 1);
    upwindGroup.add(upHalo);
    var gLight = new THREE.PointLight(0xd99b3c, 1.05, 11.5, 1.75);
    gLight.position.set(-8.45, 4.0, -40.5 + Z_SHIFT);
    upwindGroup.add(gLight);

    upwindGroup.add(makeBox(0.55, 1.38, 0.46, makePbrMat(T.paintedSteelSet('#243038', 1, 1), { metalness: 0.50 }), -9.6, 3.04, -42.4 + Z_SHIFT, true, true));
    addSign(upwindGroup, '西北侧高架观测台', '露天高处 · 须攀爬钢梯', '#13191e', '#7e909c', 3.05, 0.92, -8.35, 3.28, -42.4 + Z_SHIFT, Math.PI / 2);
    scene.add(upwindGroup);
    tagInteractable(upwindGroup, 'r4_upwind', '西北高架平台', 'room4', new THREE.Vector3(-8.2, 3.2, -42.4 + Z_SHIFT));

    // 3. 中央前方地下综合管廊低洼入口 (r4_culvert)
    var culvGroup = new THREE.Group();
    culvGroup.position.set(0, 0, -47.6 + Z_SHIFT);
    var pitDark = new THREE.MeshStandardMaterial({ color: 0x040608, roughness: 0.96, metalness: 0.0 });
    culvGroup.add(makeBox(3.5, 0.46, 4.3, concrete, 0, 0.23, 0, true, true));
    culvGroup.add(makeBox(2.4, 0.52, 3.6, pitDark, 0, 0.26, 0, false, true));
    culvGroup.add(makeBox(0.14, 0.95, 3.85, hazard, -1.58, 0.65, 0, true, true));
    culvGroup.add(makeBox(0.14, 0.95, 3.85, hazard, 1.58, 0.65, 0, true, true));
    var pitGlow = new THREE.PointLight(0x7c9c42, 0.36, 7.2, 1.85);
    pitGlow.position.set(0, 1.35, 0);
    culvGroup.add(pitGlow);
    addSign(culvGroup, '地下封闭综合管廊', '防风避雨 · 地下直通捷径', '#171710', '#a6822c', 2.65, 0.72, 0, 1.48, -1.9, 0);
    scene.add(culvGroup);
    tagInteractable(culvGroup, 'r4_culvert', '地下封闭管廊', 'room4', new THREE.Vector3(-2.35, 0.95, -47.2 + Z_SHIFT));

    // 4. 右侧液氯储罐区与东南主大门（深沉 316L 裸不锈钢 + 混凝土基座 + 护栏立柱 + 爬梯 + 顶管联通 + UN1017 铭牌！）(r4_downwind)
    var downGroup = new THREE.Group();
    downGroup.position.set(9.6, 0, -43.5 + Z_SHIFT);
    var tankMat = makePbrMat(T.brushedStainlessSet(4, 3), { metalness: 0.84, normalScale: 0.44, envMapIntensity: 0.94 });

    // 储罐 1（含混凝土基座、护栏立柱与直爬梯）
    var pad1 = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.98, 0.36, 28), concrete);
    pad1.position.set(-0.6, 0.18, -4.2);
    downGroup.add(pad1);
    var tk1 = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 5.4, 32), tankMat);
    tk1.position.set(-0.6, 2.88, -4.2);
    tk1.castShadow = true;
    downGroup.add(tk1);
    var tk1Dome = new THREE.Mesh(new THREE.SphereGeometry(1.65, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
    tk1Dome.position.set(-0.6, 5.58, -4.2);
    downGroup.add(tk1Dome);
    var topRail = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.036, 8, 28), steel);
    topRail.rotation.x = Math.PI / 2;
    topRail.position.set(-0.6, 6.45, -4.2);
    downGroup.add(topRail);
    // 8 根支撑顶部护栏环的实体钢立柱（绝不再浮空！）
    for (var tp = 0; tp < 8; tp++) {
      var ta = (tp * Math.PI * 2) / 8;
      var tPost = makeBox(0.05, 0.95, 0.05, steel, -0.6 + Math.cos(ta) * 1.52, 6.02, -4.2 + Math.sin(ta) * 1.52);
      downGroup.add(tPost);
    }
    // 储罐 1 侧壁垂直爬梯 + UN1017 铭牌
    downGroup.add(makeBox(0.05, 5.6, 0.05, steel, -2.32, 3.1, -3.95));
    downGroup.add(makeBox(0.05, 5.6, 0.05, steel, -2.32, 3.1, -4.45));
    for (var lr = 0; lr < 13; lr++) {
      downGroup.add(makeBox(0.035, 0.035, 0.5, steel, -2.32, 0.6 + lr * 0.42, -4.2));
    }
    addSign(downGroup, '液氯储罐 T-01', 'UN 1017 · CL2 剧毒', '#1c1808', '#b88b1e', 1.4, 0.52, -2.28, 2.6, -4.2, -Math.PI / 2);

    // 储罐 2 + 跨罐顶部联通工艺总管
    var pad2 = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.72, 0.36, 28), concrete);
    pad2.position.set(1.2, 0.18, -1.2);
    downGroup.add(pad2);
    var tk2 = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 4.5, 32), tankMat);
    tk2.position.set(1.2, 2.43, -1.2);
    tk2.castShadow = true;
    downGroup.add(tk2);
    var tk2Dome = new THREE.Mesh(new THREE.SphereGeometry(1.42, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
    tk2Dome.position.set(1.2, 4.68, -1.2);
    downGroup.add(tk2Dome);
    // 前罐面向广场的 UN 1017 CL2 危险警示牌
    addSign(downGroup, 'UN 1017 · 液氯 T-02', '剧毒重气 · 顺风下沉', '#1b1808', '#a6861e', 1.35, 0.48, 0.22, 2.35, -0.18, -0.68);
    // 跨罐管道连接
    var bridgePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 3.6, 12), steel);
    bridgePipe.rotation.x = Math.PI / 2;
    bridgePipe.rotation.z = -0.54;
    bridgePipe.position.set(0.3, 5.65, -2.7);
    downGroup.add(bridgePipe);

    for (var gi = -3; gi <= 3; gi++) {
      downGroup.add(makeBox(0.12, 3.25, 0.12, steel, 2.2, 1.62, gi * 0.72, true, true));
    }
    downGroup.add(makeBox(0.16, 0.16, 4.65, steel, 2.2, 3.2, 0));
    downGroup.add(makeBox(0.16, 0.16, 4.65, steel, 2.2, 1.5, 0));
    // 压低并抬高氯气区地面补光，使湿沥青仅映出幽暗橄榄绿水光，彻底消灭水洼高光白斑过曝！
    var clGlow = new THREE.PointLight(0x7c9c42, 0.26, 11.5, 1.85);
    clGlow.position.set(-0.6, 2.45, 0);
    downGroup.add(clGlow);
    addSign(downGroup, '东南方厂区主大门', '常规撤离主通道 · 直通公路', '#1a1409', '#b58424', 2.95, 0.82, 1.9, 2.82, 0.5, -Math.PI / 2);
    scene.add(downGroup);
    tagInteractable(downGroup, 'r4_downwind', '东南主大门（常规出口）', 'room4', new THREE.Vector3(10.5, 2.1, -43.5 + Z_SHIFT));

    // 5. 双层真 fBm 湍流贴地黄绿氯气毒雾（边缘如流动气体丝缕消散，彻底告别圆形棉球边！）
    var clCount = 165;
    var clGeo = new THREE.BufferGeometry();
    var clPos = new Float32Array(clCount * 3);
    var clBase = [];
    for (var ci = 0; ci < clCount; ci++) {
      var inPit = ci < 55;
      var cx = inPit ? (Math.random() - 0.5) * 3.1 : (2.4 + Math.random() * 10.0);
      var cy = inPit ? (0.20 + Math.random() * 0.72) : (0.22 + Math.random() * 0.92);
      var cz = (inPit ? (-45.4 - Math.random() * 4.0) : (-36.5 - Math.random() * 14.0)) + Z_SHIFT;
      clPos[ci * 3] = cx;
      clPos[ci * 3 + 1] = cy;
      clPos[ci * 3 + 2] = cz;
      clBase.push({ x: cx, y: cy, z: cz, phase: Math.random() * Math.PI * 2, inPit: inPit });
    }
    clGeo.setAttribute('position', new THREE.BufferAttribute(clPos, 3));
    dyn.chlorinePoints = new THREE.Points(clGeo, new THREE.PointsMaterial({
      color: 0x8ea848, size: 3.55, map: T.gasCloudSprite(), transparent: true, opacity: 0.16, depthWrite: false
    }));
    dyn.chlorineBase = clBase;
    scene.add(dyn.chlorinePoints);

    // 上层轻薄飘散毒雾薄霭（平滑过渡至夜空）
    var cuCount = 56;
    var cuGeo = new THREE.BufferGeometry();
    var cuPos = new Float32Array(cuCount * 3);
    var cuBase = [];
    for (var cui = 0; cui < cuCount; cui++) {
      var uInPit = cui < 18;
      var ux = uInPit ? (Math.random() - 0.5) * 3.4 : (3.0 + Math.random() * 9.5);
      var uy = uInPit ? (0.85 + Math.random() * 0.70) : (0.95 + Math.random() * 1.15);
      var uz = (uInPit ? (-45.6 - Math.random() * 3.8) : (-37.0 - Math.random() * 13.5)) + Z_SHIFT;
      cuPos[cui * 3] = ux; cuPos[cui * 3 + 1] = uy; cuPos[cui * 3 + 2] = uz;
      cuBase.push({ x: ux, y: uy, z: uz, phase: Math.random() * Math.PI * 2, inPit: uInPit });
    }
    cuGeo.setAttribute('position', new THREE.BufferAttribute(cuPos, 3));
    dyn.chlorineUpperPoints = new THREE.Points(cuGeo, new THREE.PointsMaterial({
      color: 0x7c9646, size: 4.65, map: T.gasCloudSprite(), transparent: true, opacity: 0.085, depthWrite: false
    }));
    dyn.chlorineUpperBase = cuBase;
    scene.add(dyn.chlorineUpperPoints);

    // 6. 850 根带远近明暗梯度与端头渐隐的 3D 斜风夜雨丝（告别均匀亮白线段！）
    var rCount = 850;
    var rPositions = new Float32Array(rCount * 6);
    var rColors = new Float32Array(rCount * 6);
    var rData = [];
    for (var ri = 0; ri < rCount; ri++) {
      var rx = (Math.random() - 0.5) * 26;
      var ry = Math.random() * 11.5;
      var rz = -31.8 + Z_SHIFT - Math.random() * 22;
      var rLen = 0.22 + Math.random() * 0.34;
      rData.push({ x: rx, y: ry, z: rz, len: rLen, spd: 13.5 + Math.random() * 4.5 });
      rPositions[ri * 6]     = rx;
      rPositions[ri * 6 + 1] = ry;
      rPositions[ri * 6 + 2] = rz;
      rPositions[ri * 6 + 3] = rx - rLen * 0.16;
      rPositions[ri * 6 + 4] = ry + rLen;
      rPositions[ri * 6 + 5] = rz;
      // 距离越远越暗，且雨丝尾部暗于前端，呈现真实高速快门雨痕！
      var depthFade = 0.32 + 0.68 * Math.max(0, 1.0 - ((-31.8 + Z_SHIFT) - rz) / 22.0);
      var randB = (0.45 + Math.random() * 0.55) * depthFade;
      rColors[ri * 6]     = 0.48 * randB; rColors[ri * 6 + 1] = 0.62 * randB; rColors[ri * 6 + 2] = 0.74 * randB;
      rColors[ri * 6 + 3] = 0.14 * randB; rColors[ri * 6 + 4] = 0.20 * randB; rColors[ri * 6 + 5] = 0.26 * randB;
    }
    var rLineGeo = new THREE.BufferGeometry();
    rLineGeo.setAttribute('position', new THREE.BufferAttribute(rPositions, 3));
    rLineGeo.setAttribute('color', new THREE.BufferAttribute(rColors, 3));
    dyn.rainLines = new THREE.LineSegments(rLineGeo, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    }));
    dyn.rainData = rData;
    scene.add(dyn.rainLines);
  }

  // 全室内悬浮微尘（自定义近距离自动淡出 + 像素上限钳制 Shader，彻底消灭镜头前 45px 白色幽灵大球！）
  function buildIndoorDust() {
    var count = 240;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 11.2;
      pos[i * 3 + 1] = 0.45 + Math.random() * 3.3;
      pos[i * 3 + 2] = 3.8 - Math.random() * 48.0;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(0x9cb4c2) },
        uOpacity: { value: 0.24 }
      },
      vertexShader: [
        'varying float vFade;',
        'void main() {',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float dist = -mv.z;',
        '  // 近镜头 1.5m~3.2m 内平滑隐去，绝不出现巨大模糊白球！',
        '  vFade = smoothstep(1.5, 3.2, dist) * smoothstep(16.0, 6.0, dist);',
        '  gl_PointSize = clamp(24.0 / max(1.2, dist), 1.2, 3.5);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision mediump float;',
        'uniform vec3 uColor;',
        'uniform float uOpacity;',
        'varying float vFade;',
        'void main() {',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  if (d > 0.5) discard;',
        '  float a = smoothstep(0.5, 0.08, d) * vFade * uOpacity;',
        '  gl_FragColor = vec4(uColor, a);',
        '}'
      ].join('\n')
    });
    dyn.dustPoints = new THREE.Points(geo, dustMat);
    scene.add(dyn.dustPoints);
  }

  function buildProjectedMarkers() {
    var layer = document.getElementById('worldMarkersLayer');
    if (!layer) return;
    layer.innerHTML = '';
    markersMeta.forEach(function (m) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'world-marker-pin';
      btn.innerHTML = '<span class="hotspot-dot"></span><span class="wm-text">' + m.label + '</span>';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        Sector7.Audio.click();
        Sector7.Puzzles.handleHotspot(m.hotspotId);
      });
      layer.appendChild(btn);
      m.el = btn;
    });
  }

  function updateProjectedMarkers() {
    var layer = document.getElementById('worldMarkersLayer');
    if (!layer || !camera || !renderer) return;
    var s = Sector7.State.get();
    var show = s.showAllMarkers;
    layer.hidden = !show;
    if (!show) return;

    var w = renderer.domElement.clientWidth;
    var h = renderer.domElement.clientHeight;
    var roomObj = Sector7.ROOMS[s.currentRoom];
    if (!_tmpVecA) {
      _tmpVecA = new THREE.Vector3();
      _tmpVecB = new THREE.Vector3();
      _tmpVecC = new THREE.Vector3();
    }
    var vec = _tmpVecA;
    var worldAnchor = _tmpVecB;
    var rayDir = _tmpVecC;
    var hoveredId = Sector7.Player3D && Sector7.Player3D.getHoveredId ? Sector7.Player3D.getHoveredId() : null;
    var placed = [];
    // 当屏幕中心准星正显示「点击 / E 交互提示」时，预留屏幕中心禁区，彻底杜绝 Room 5「地下封闭管廊」与中心提示重叠！
    if (hoveredId) {
      placed.push({ sx: w * 0.5, sy: h * 0.5 + 34, minX: 148, minY: 44 });
    }

    for (var i = 0; i < markersMeta.length; i++) {
      var m = markersMeta[i];
      if (!m.el) continue;

      if (m.roomId !== s.currentRoom || m.hotspotId === hoveredId) {
        if (!m.el.hidden) m.el.hidden = true;
        continue;
      }

      worldAnchor.copy(m.anchor);
      if (m.hotspotId === 'r3_barrels' && s.flags.r3BarrelsCleared) {
        worldAnchor.set(-4.4, 1.05, -21.2 + Z_SHIFT);
      }

      // 仅在 Room 2 存在反应釜大型遮挡物时执行视线射线检测，其他房间零开销！
      if (s.currentRoom === 'room2' && occluders.length > 0 && m.hotspotId !== 'r2_loto') {
        if (!markerRaycaster) markerRaycaster = new THREE.Raycaster();
        rayDir.subVectors(worldAnchor, camera.position);
        var anchorDist = rayDir.length();
        if (anchorDist > 0.6) {
          rayDir.divideScalar(anchorDist);
          markerRaycaster.set(camera.position, rayDir);
          markerRaycaster.far = anchorDist - 0.55;
          var hits = markerRaycaster.intersectObjects(occluders, false);
          if (hits.length > 0) {
            if (!m.el.hidden) m.el.hidden = true;
            continue;
          }
        }
      }

      vec.copy(worldAnchor).project(camera);
      var inFront = vec.z > -1 && vec.z < 1;
      var sx = (vec.x * 0.5 + 0.5) * w;
      var sy = (-vec.y * 0.5 + 0.5) * h;

      if (!inFront || sx < 10 || sx > w - 10 || sy < 10 || sy > h - 10) {
        if (!m.el.hidden) m.el.hidden = true;
        continue;
      }

      sx = Math.max(66, Math.min(w - 66, sx));
      sy = Math.max(36, Math.min(h - 26, sy));

      // 2D 屏幕空间自动防重叠错位
      for (var pass = 0; pass < 3; pass++) {
        for (var p = 0; p < placed.length; p++) {
          var limX = placed[p].minX || 118;
          var limY = placed[p].minY || 32;
          var dx = Math.abs(sx - placed[p].sx);
          var dy = sy - placed[p].sy;
          if (dx < limX && Math.abs(dy) < limY) {
            sy = (dy >= 0) ? (placed[p].sy + limY + 4) : (placed[p].sy - limY - 4);
            sy = Math.max(36, Math.min(h - 26, sy));
          }
        }
      }
      placed.push({ sx: sx, sy: sy });

      var isSolved = false;
      var isDanger = false;
      if (roomObj && roomObj.hotspots) {
        for (var j = 0; j < roomObj.hotspots.length; j++) {
          if (roomObj.hotspots[j].id === m.hotspotId) {
            isSolved = roomObj.hotspots[j].solvedWhen ? roomObj.hotspots[j].solvedWhen(s) : false;
            isDanger = roomObj.hotspots[j].dangerWhen ? roomObj.hotspots[j].dangerWhen(s) : false;
            break;
          }
        }
      }

      if (m.el.hidden) m.el.hidden = false;
      var nextCls = 'world-marker-pin' + (isSolved ? ' solved' : '') + (isDanger ? ' danger-zone' : '');
      if (m._lastCls !== nextCls) {
        m.el.className = nextCls;
        m._lastCls = nextCls;
      }
      m.el.style.transform = 'translate(-50%, -50%) translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
      var nextTxt = (isSolved ? '✓ ' : '') + m.label;
      if (m._lastTxt !== nextTxt) {
        var textEl = m._textEl || (m._textEl = m.el.querySelector('.wm-text'));
        if (textEl) textEl.textContent = nextTxt;
        m._lastTxt = nextTxt;
      }
    }
  }

  function syncDynamicObjects(dt, nowSec) {
    var s = Sector7.State.get();
    var lerpRate = Math.min(1, dt * 4.5);

    // 动态线性空间暗部雾效校准（室外雨夜深冷雾稍远，室内纯黑暗角彻底杜绝乳灰发雾！）
    if (scene && scene.fog) {
      var isYard = s.currentRoom === 'room4' && !titlePreviewActive;
      var targetFogHex = isYard ? 0x000205 : 0x000102;
      var targetFogDen = isYard ? 0.022 : 0.036;
      scene.fog.color.setHex(targetFogHex);
      scene.fog.density += (targetFogDen - scene.fog.density) * Math.min(1, dt * 3.0);
    }

    // 0. 故障日光灯管不规则频闪 + 旋转应急红光警灯扫描
    for (var fiL = 0; fiL < dyn.flickerLights.length; fiL++) {
      var fl = dyn.flickerLights[fiL];
      fl.timer -= dt;
      if (fl.timer <= 0 && fl.stutterLeft <= 0) {
        fl.stutterLeft = 0.25 + Math.random() * 0.45;
        fl.timer = 2.6 + Math.random() * 6.5;
      }
      var mult = 1.0;
      if (fl.stutterLeft > 0) {
        fl.stutterLeft -= dt;
        var wave = Math.sin(nowSec * 52 + fl.seed) * Math.cos(nowSec * 37);
        mult = wave > 0.15 ? 1.15 : (wave > -0.3 ? 0.18 : 0.04);
      } else {
        mult = 0.92 + Math.sin(nowSec * 9 + fl.seed) * 0.08;
      }
      fl.light.intensity = fl.baseInt * mult;
      fl.tubeMat.color.copy(fl.baseCol).multiplyScalar(0.25 + 0.75 * mult);
      if (fl.haze) fl.haze.material.opacity = 0.24 * (0.2 + 0.8 * mult);
    }

    // 远景化工精馏塔顶红色航空障碍闪烁灯
    for (var av = 0; av < dyn.aviationLights.length; av++) {
      var al = dyn.aviationLights[av];
      var pulse = Math.pow(Math.max(0, Math.sin(nowSec * 1.9 + al.phase)), 6.0);
      al.sprite.material.opacity = 0.12 + pulse * 0.85;
      var sc = 0.9 + pulse * 0.9;
      al.sprite.scale.set(sc, sc, 1);
    }

    for (var rs = 0; rs < dyn.redSpinners.length; rs++) {
      var spObj = dyn.redSpinners[rs];
      spObj.angle += spObj.speed * dt;
      spObj.spinner.rotation.y = spObj.angle;

      // 旋转真实物理 SpotLight，在暗黑混凝土墙面、反应釜不锈钢外壁与钢格栅上扫出紧致真实深红光束
      var bx = spObj.origin.x + Math.cos(spObj.angle) * 6.0;
      var bz = spObj.origin.z + Math.sin(spObj.angle) * 6.0;
      var by = spObj.origin.y - 2.35;
      spObj.spotTarget.position.set(bx, by, bz);
      spObj.spotTarget.updateMatrixWorld();

      var camDx = camera ? (camera.position.x - spObj.origin.x) : 0;
      var camDz = camera ? (camera.position.z - spObj.origin.z) : 1;
      var camDist = Math.sqrt(camDx * camDx + camDz * camDz) || 1;
      var facing = (Math.cos(spObj.angle) * camDx + Math.sin(spObj.angle) * camDz) / camDist;
      var flare = Math.pow(Math.max(0, facing), 3.2);

      var nearMult = camDist < 19 ? 1.0 : 0.0;
      spObj.spot.intensity = (2.45 + flare * 0.65) * nearMult;
      if (spObj.fillLight) spObj.fillLight.intensity = (0.22 + flare * 0.18) * nearMult;
      spObj.domeMat.emissiveIntensity = 0.85 + flare * 1.25;
      if (spObj.halo) {
        var hScale = 1.22 + flare * 0.88;
        spObj.halo.scale.set(hScale, hScale, 1);
        spObj.halo.material.opacity = (0.30 + flare * 0.34) * (nearMult || 0.25);
      }
    }

    // 门 1（采用厚重液压滑门节奏，确保开门动画清晰可见）
    var doorLerp = Math.min(1, dt * 2.15);
    var d1Target = s.flags.r1DoorUnlocked ? 1.42 : 0;
    dyn.door1L.position.x += (-d1Target - dyn.door1L.position.x) * doorLerp;
    dyn.door1R.position.x += (d1Target - dyn.door1R.position.x) * doorLerp;
    var c1 = s.flags.r1DoorUnlocked ? 0x2ee59d : 0xe03b3b;
    var p1 = s.flags.r1DoorUnlocked ? 1.0 : (0.55 + Math.sin(nowSec * 4.6) * 0.45);
    dyn.beacon1.material.color.setHex(c1);
    dyn.beacon1.material.emissive.setHex(c1);
    dyn.beacon1.material.emissiveIntensity = 0.75 + p1 * 0.85;
    if (dyn.beacon1Light) {
      dyn.beacon1Light.color.setHex(c1);
      dyn.beacon1Light.intensity = s.flags.r1DoorUnlocked ? 0.85 : (0.4 + p1 * 0.52);
    }
    if (dyn.beacon1Halo) {
      dyn.beacon1Halo.material.color.setHex(c1);
      dyn.beacon1Halo.material.opacity = 0.26 + p1 * 0.34;
    }
    dyn.keypadLed.material.color.setHex(c1);

    // Room 2 电影级 380V 电气火灾（按房间门控更新与渲染，远离房间 2 时零 CPU/GPU 粒子开销！）
    var inOrNearR2 = titlePreviewActive || s.currentRoom === 'room2' || (s.currentRoom === 'room1' && s.flags.r1DoorUnlocked) || (s.currentRoom === 'room_hazmat' && s.flags.r2LotoDone);
    if (dyn.fireGroup) {
      var showFire = !s.flags.r2FireOut && inOrNearR2;
      dyn.fireGroup.visible = showFire;
      if (showFire) {
        var fScale = dyn.fireScaleOverride !== null ? dyn.fireScaleOverride : 1.0;
        dyn.fireGroup.scale.set(fScale, fScale, fScale);
        var fireFlick = 0.88 + Math.sin(nowSec * 17) * 0.18 + Math.cos(nowSec * 33) * 0.12;
        dyn.fireLight.intensity = 2.55 * fireFlick * fScale;
        if (dyn.fireCoreSprite) {
          dyn.fireCoreSprite.material.opacity = 0.48 * fireFlick;
          var cs = 0.78 + Math.sin(nowSec * 21) * 0.10;
          dyn.fireCoreSprite.scale.set(cs, cs * 1.28, 1);
        }
        if (dyn.flameTongues && dyn.flameTongues.length > 0) {
          for (var fti = 0; fti < dyn.flameTongues.length; fti++) {
            var ft = dyn.flameTongues[fti];
            var fWave = Math.sin(nowSec * 14.5 + ft.ph) * 0.14 + Math.cos(nowSec * 23.0 + ft.ph) * 0.08;
            ft.mesh.scale.set(0.92 + Math.sin(nowSec * 11.0 + ft.ph) * 0.12, 0.94 + fWave, 1);
            ft.mesh.position.x = ft.baseX + Math.sin(nowSec * 9.5 + ft.ph) * 0.045;
            ft.mesh.material.opacity = 0.62 + Math.abs(fWave) * 1.1;
          }
        }

        // A. 有机翻涌着色器烈焰火舌（同时更新位置与生命周期属性 aLife）
        var fp = dyn.flamePoints.geometry.attributes.position.array;
        var flAttr = dyn.flamePoints.geometry.attributes.aLife;
        var flArr = flAttr ? flAttr.array : null;
        for (var fli = 0; fli < dyn.flameData.length; fli++) {
          var fd = dyn.flameData[fli];
          fd.life += fd.speed * dt;
          if (fd.life >= 1.0) {
            fd.life = 0;
            fd.ox = (Math.random() - 0.5) * 0.54;
          }
          fp[fli * 3] = fd.ox * (1 - fd.life * 0.45) + Math.sin(nowSec * 8 + fd.swirl + fd.life * 6) * fd.amp * fd.life;
          fp[fli * 3 + 1] = fd.life * 1.42;
          fp[fli * 3 + 2] = Math.cos(nowSec * 6 + fd.swirl) * 0.12 * fd.life + 0.08 * fd.life;
          if (flArr) flArr[fli] = fd.life;
        }
        dyn.flamePoints.geometry.attributes.position.needsUpdate = true;
        if (flAttr) flAttr.needsUpdate = true;

        // B. 380V 蓝白高压电弧闪电折线（脉冲式跳弧横劈三相铜母排 + 局部蓝白电弧闪光点，绝不照白柜内壁！）
        if (dyn.arcBolts && dyn.arcBolts.length > 0) {
          dyn.arcTimer -= dt;
          if (dyn.arcTimer <= 0) {
            dyn.arcTimer = 0.055 + Math.random() * 0.16;
            var firing = Math.random() < 0.58;
            var flashX = 0.04, flashY = 0.50;
            for (var ab = 0; ab < dyn.arcBolts.length; ab++) {
              var bolt = dyn.arcBolts[ab];
              var activeBolt = firing && (ab === 0 || Math.random() < 0.56);
              bolt.visible = activeBolt;
              if (activeBolt) {
                var bArr = bolt.geometry.attributes.position.array;
                var xStart = -0.16 + Math.random() * 0.16;
                var yStart = 0.20 + Math.random() * 0.72;
                var xEnd = xStart + 0.18 + Math.random() * 0.24;
                var yEnd = yStart + (Math.random() - 0.5) * 0.36;
                if (ab === 0) { flashX = (xStart + xEnd) * 0.5; flashY = (yStart + yEnd) * 0.5; }
                for (var pt = 0; pt < 7; pt++) {
                  var u = pt / 6;
                  var jag = (pt === 0 || pt === 6) ? 0 : 1;
                  bArr[pt * 3]     = xStart + (xEnd - xStart) * u + (Math.random() - 0.5) * 0.11 * jag;
                  bArr[pt * 3 + 1] = yStart + (yEnd - yStart) * u + (Math.random() - 0.5) * 0.12 * jag;
                  bArr[pt * 3 + 2] = 0.04 + Math.sin(u * Math.PI) * 0.16 + (Math.random() - 0.5) * 0.06 * jag;
                }
                bolt.geometry.attributes.position.needsUpdate = true;
              }
            }
            if (dyn.arcFlashSprite) {
              dyn.arcFlashSprite.position.set(flashX, flashY, 0.16);
              dyn.arcFlashSprite.material.opacity = firing ? (0.58 + Math.random() * 0.25) : 0.0;
            }
            if (dyn.arcLight) {
              dyn.arcLight.intensity = firing ? (1.25 + Math.random() * 0.85) * fScale : 0.0;
            }
          }
        }

        // C. 140 根速度拉伸炽热火星（LineSegments 真飞溅火丝 + 落至格栅地面弹跳一次！）
        if (dyn.sparkLines && dyn.sparkPosData) {
          var sArr = dyn.sparkLines.geometry.attributes.position.array;
          for (var si = 0; si < dyn.sparkVel.length; si++) {
            var sv = dyn.sparkVel[si];
            var spData = dyn.sparkPosData[si];
            sv.vy -= 5.4 * dt; // 真实重力加速下坠
            spData.x += sv.vx * dt;
            spData.y += sv.vy * dt;
            spData.z += sv.vz * dt;
            if (spData.y < -0.84 && !spData.bounced) {
              spData.y = -0.84;
              sv.vy = Math.abs(sv.vy) * (0.34 + Math.random() * 0.24);
              sv.vx *= 0.68;
              sv.vz *= 0.68;
              spData.bounced = true;
            }
            if ((spData.y < -0.86 && spData.bounced) || spData.z > 2.35 || Math.abs(spData.x) > 1.8) {
              spData.x = (Math.random() - 0.5) * 0.34;
              spData.y = 0.08 + Math.random() * 0.42;
              spData.z = Math.random() * 0.14;
              spData.bounced = false;
              sv.vx = (Math.random() - 0.5) * 2.1;
              sv.vy = 0.95 + Math.random() * 2.35;
              sv.vz = 0.55 + Math.random() * 1.85;
            }
            var tailDt = 0.036;
            sArr[si * 6]     = spData.x - sv.vx * tailDt;
            sArr[si * 6 + 1] = spData.y - sv.vy * tailDt;
            sArr[si * 6 + 2] = spData.z - sv.vz * tailDt;
            sArr[si * 6 + 3] = spData.x;
            sArr[si * 6 + 4] = spData.y;
            sArr[si * 6 + 5] = spData.z;
          }
          dyn.sparkLines.geometry.attributes.position.needsUpdate = true;
        }

        // D1. 火焰顶端映红的橘棕暖烟过渡层
        if (dyn.warmSmokePoints && dyn.warmSmokeData) {
          var wsp = dyn.warmSmokePoints.geometry.attributes.position.array;
          for (var wsi = 0; wsi < dyn.warmSmokeData.length; wsi++) {
            var wd = dyn.warmSmokeData[wsi];
            wd.life += wd.speed * dt;
            if (wd.life >= 1.0) wd.life = 0;
            wsp[wsi * 3] = Math.sin(nowSec * 2.4 + wd.phase) * (0.18 + wd.life * 0.32);
            wsp[wsi * 3 + 1] = 0.72 + wd.life * 0.90;
            wsp[wsi * 3 + 2] = 0.08 + wd.life * 0.28;
          }
          dyn.warmSmokePoints.geometry.attributes.position.needsUpdate = true;
        }

        // D2. 上升翻涌浓黑炭烟
        var smp = dyn.smokePoints.geometry.attributes.position.array;
        for (var smi = 0; smi < dyn.smokeData.length; smi++) {
          var sd = dyn.smokeData[smi];
          sd.life += sd.speed * dt;
          if (sd.life >= 1.0) sd.life = 0;
          smp[smi * 3] = Math.sin(nowSec * 1.8 + sd.phase) * (0.25 + sd.life * 0.55);
          smp[smi * 3 + 1] = 1.05 + sd.life * 2.4;
          smp[smi * 3 + 2] = 0.16 + sd.life * 0.48 + Math.cos(nowSec * 1.5 + sd.phase) * 0.2;
        }
        dyn.smokePoints.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (dyn.lotoWheel) {
      var targetRot = s.flags.r2LotoStep >= 4 ? Math.PI * 3 : 0;
      dyn.lotoWheel.rotation.z += (targetRot - dyn.lotoWheel.rotation.z) * lerpRate;
    }
    if (dyn.lotoLed) dyn.lotoLed.material.color.setHex(s.flags.r2LotoDone ? 0x2ee59d : 0xe03b3b);
    if (dyn.lotoPadlock) dyn.lotoPadlock.visible = s.flags.r2LotoStep >= 3;
    if (dyn.benchMeter) dyn.benchMeter.visible = !s.flags.hasGasDetector;

    var d2Target = s.flags.r2LotoDone ? 1.42 : 0;
    dyn.door2L.position.x += (-d2Target - dyn.door2L.position.x) * doorLerp;
    dyn.door2R.position.x += (d2Target - dyn.door2R.position.x) * doorLerp;
    var c2 = s.flags.r2LotoDone ? 0x2ee59d : 0xf5a623;
    dyn.beacon2.material.color.setHex(c2);
    dyn.beacon2.material.emissive.setHex(c2);
    if (dyn.beacon2Light) dyn.beacon2Light.color.setHex(c2);
    if (dyn.beacon2Halo) dyn.beacon2Halo.material.color.setHex(c2);

    // Room 3 (NEW Hazmat Vault) 干砂覆盖堆、微弱碱雾（按房间门控更新）、防爆铜扳手、防爆门栓与门
    var inR3Hazmat = !titlePreviewActive && s.currentRoom === 'room_hazmat';
    if (dyn.sandMound) dyn.sandMound.visible = !!s.flags.rhSodiumDone;
    if (dyn.sodiumGlow) dyn.sodiumGlow.intensity = (s.flags.rhSodiumDone || !inR3Hazmat) ? 0 : (0.55 + Math.sin(nowSec * 4) * 0.25);
    if (dyn.sodiumVapor && dyn.sodiumVaporData) {
      dyn.sodiumVapor.visible = !s.flags.rhSodiumDone && inR3Hazmat;
      if (dyn.sodiumVapor.visible) {
        var nvp = dyn.sodiumVapor.geometry.attributes.position.array;
        for (var nvi = 0; nvi < dyn.sodiumVaporData.length; nvi++) {
          var nd = dyn.sodiumVaporData[nvi];
          nd.life += nd.speed * dt;
          if (nd.life >= 1.0) nd.life = 0;
          nvp[nvi * 3] = nd.ox + Math.sin(nowSec * 1.6 + nd.phase) * 0.08 * nd.life;
          nvp[nvi * 3 + 1] = 0.06 + nd.life * 0.62;
          nvp[nvi * 3 + 2] = nd.oz + Math.cos(nowSec * 1.3 + nd.phase) * 0.06 * nd.life;
        }
        dyn.sodiumVapor.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (dyn.rackExWrench) dyn.rackExWrench.visible = !s.flags.hasExWrench;
    if (dyn.latchWheel) {
      var lwTarget = s.flags.rhDoorUnlocked ? Math.PI * 3.5 : 0;
      dyn.latchWheel.rotation.z += (lwTarget - dyn.latchWheel.rotation.z) * lerpRate;
    }
    if (dyn.latchLed) dyn.latchLed.material.color.setHex(s.flags.rhDoorUnlocked ? 0x2ee59d : 0xe03b3b);

    var dHTarget = s.flags.rhDoorUnlocked ? 1.42 : 0;
    dyn.doorHL.position.x += (-dHTarget - dyn.doorHL.position.x) * doorLerp;
    dyn.doorHR.position.x += (dHTarget - dyn.doorHR.position.x) * doorLerp;
    var cH = s.flags.rhDoorUnlocked ? 0x2ee59d : 0xf5a623;
    dyn.beaconH.material.color.setHex(cH);
    dyn.beaconH.material.emissive.setHex(cH);
    if (dyn.beaconHLight) dyn.beaconHLight.color.setHex(cH);
    if (dyn.beaconHHalo) dyn.beaconHHalo.material.color.setHex(cH);

    // Room 4 (Decon Airlock — 仅当前在洗消间时更新粒子)
    var inR4Decon = !titlePreviewActive && s.currentRoom === 'room3';
    if (dyn.acidVapor && dyn.acidVaporData) {
      dyn.acidVapor.visible = inR4Decon;
      if (inR4Decon) {
        var avp = dyn.acidVapor.geometry.attributes.position.array;
        for (var avi = 0; avi < dyn.acidVaporData.length; avi++) {
          var ad = dyn.acidVaporData[avi];
          ad.life += ad.speed * dt;
          if (ad.life >= 1.0) ad.life = 0;
          avp[avi * 3] = ad.ox + Math.sin(nowSec * 1.4 + ad.phase) * 0.10 * ad.life;
          avp[avi * 3 + 1] = 0.04 + ad.life * 0.56;
          avp[avi * 3 + 2] = ad.oz + Math.cos(nowSec * 1.2 + ad.phase) * 0.08 * ad.life;
        }
        dyn.acidVapor.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (dyn.barrelsGroup) {
      var bx = s.flags.r3BarrelsCleared ? -4.4 : -3.75;
      var bz = (s.flags.r3BarrelsCleared ? -21.2 : -24.4) + Z_SHIFT;
      dyn.barrelsGroup.position.x += (bx - dyn.barrelsGroup.position.x) * lerpRate;
      dyn.barrelsGroup.position.z += (bz - dyn.barrelsGroup.position.z) * lerpRate;
    }
    if (dyn.fanBlades && inR4Decon) dyn.fanBlades.rotation.y += (s.flags.r3FanRunning ? 11.5 : 0.5) * dt;
    if (dyn.fanLed) dyn.fanLed.material.color.setHex(s.flags.r3FanRunning ? 0x2ee59d : 0xe03b3b);

    var r3Open = s.flags.r3DeconDone && s.flags.r3GasPassed;
    var d3Target = r3Open ? 1.42 : 0;
    dyn.door3L.position.x += (-d3Target - dyn.door3L.position.x) * doorLerp;
    dyn.door3R.position.x += (d3Target - dyn.door3R.position.x) * doorLerp;
    var c3 = r3Open ? 0x2ee59d : 0xf5a623;
    dyn.beacon3.material.color.setHex(c3);
    dyn.beacon3.material.emissive.setHex(c3);
    if (dyn.beacon3Light) dyn.beacon3Light.color.setHex(c3);
    if (dyn.beacon3Halo) dyn.beacon3Halo.material.color.setHex(c3);

    // Room 5 (Yard): 仅进入室外厂区（或室外门开启时）才渲染与更新风向标、双层氯气与 850 根雨丝，室内零开销！
    var inOrNearYard = !titlePreviewActive && (s.currentRoom === 'room4' || (s.currentRoom === 'room3' && r3Open));
    if (dyn.chlorinePoints) dyn.chlorinePoints.visible = inOrNearYard;
    if (dyn.chlorineUpperPoints) dyn.chlorineUpperPoints.visible = inOrNearYard;
    if (dyn.rainLines) dyn.rainLines.visible = inOrNearYard;
    if (inOrNearYard) {
      if (dyn.windsockMesh && dyn.windsockBasePos) {
        var wPos = dyn.windsockMesh.geometry.attributes.position.array;
        var wBase = dyn.windsockBasePos;
        for (var vi = 0; vi < wPos.length; vi += 3) {
          var bx0 = wBase[vi];
          var by0 = wBase[vi + 1];
          var bz0 = wBase[vi + 2];
          var tAlong = Math.max(0, (bx0 - 0.275) / 2.45);
          var amp = tAlong * tAlong;
          wPos[vi]     = bx0;
          wPos[vi + 1] = by0 - amp * 0.20 + Math.sin(nowSec * 7.2 - tAlong * 6.5) * 0.14 * amp;
          wPos[vi + 2] = bz0 + Math.cos(nowSec * 5.8 - tAlong * 5.4) * 0.11 * amp;
        }
        dyn.windsockMesh.geometry.attributes.position.needsUpdate = true;
      }
      if (dyn.chlorinePoints) {
        var cp = dyn.chlorinePoints.geometry.attributes.position.array;
        for (var ci = 0; ci < dyn.chlorineBase.length; ci++) {
          var b = dyn.chlorineBase[ci];
          if (b.inPit) {
            cp[ci * 3 + 1] = b.y + Math.sin(nowSec * 1.4 + b.phase) * 0.14;
          } else {
            cp[ci * 3] += 0.95 * dt;
            if (cp[ci * 3] > 12.2) cp[ci * 3] = 2.0;
            cp[ci * 3 + 1] = b.y + Math.sin(nowSec * 1.1 + b.phase) * 0.12;
          }
        }
        dyn.chlorinePoints.geometry.attributes.position.needsUpdate = true;
      }
      if (dyn.chlorineUpperPoints && dyn.chlorineUpperBase) {
        var cup = dyn.chlorineUpperPoints.geometry.attributes.position.array;
        for (var cui = 0; cui < dyn.chlorineUpperBase.length; cui++) {
          var ub = dyn.chlorineUpperBase[cui];
          if (ub.inPit) {
            cup[cui * 3 + 1] = ub.y + Math.sin(nowSec * 1.1 + ub.phase) * 0.16;
          } else {
            cup[cui * 3] += 1.25 * dt;
            if (cup[cui * 3] > 12.4) cup[cui * 3] = 2.6;
            cup[cui * 3 + 1] = ub.y + Math.sin(nowSec * 0.9 + ub.phase) * 0.15;
          }
        }
        dyn.chlorineUpperPoints.geometry.attributes.position.needsUpdate = true;
      }
      if (dyn.rainLines && dyn.rainData) {
        var rArr = dyn.rainLines.geometry.attributes.position.array;
        for (var ri = 0; ri < dyn.rainData.length; ri++) {
          var rd = dyn.rainData[ri];
          rd.y -= rd.spd * dt;
          rd.x += rd.spd * 0.16 * dt;
          if (rd.y < 0.05) {
            rd.y = 10.8 + Math.random() * 1.5;
            rd.x = (Math.random() - 0.5) * 26;
          }
          rArr[ri * 6]     = rd.x;
          rArr[ri * 6 + 1] = rd.y;
          rArr[ri * 6 + 2] = rd.z;
          rArr[ri * 6 + 3] = rd.x - rd.len * 0.16;
          rArr[ri * 6 + 4] = rd.y + rd.len;
          rArr[ri * 6 + 5] = rd.z;
        }
        dyn.rainLines.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (dyn.dustPoints) {
      dyn.dustPoints.position.y = Math.sin(nowSec * 0.45) * 0.12;
    }
    if (dyn.showerWater) {
      dyn.showerWater.visible = !!dyn.showerActive;
      if (dyn.showerActive) {
        var wp = dyn.showerWater.geometry.attributes.position.array;
        for (var sw = 0; sw < wp.length; sw += 3) {
          wp[sw + 1] -= 4.8 * dt;
          if (wp[sw + 1] < 0.05) wp[sw + 1] = 2.55;
        }
        dyn.showerWater.geometry.attributes.position.needsUpdate = true;
      }
    }

    if (dyn.doorSteam) {
      if (dyn.doorSteamTimer > 0) {
        dyn.doorSteamTimer = Math.max(0, dyn.doorSteamTimer - dt);
        dyn.doorSteam.visible = true;
        var stArr = dyn.doorSteam.geometry.attributes.position.array;
        for (var sti = 0; sti < dyn.doorSteamData.length; sti++) {
          var sd = dyn.doorSteamData[sti];
          stArr[sti * 3] += sd.vx * dt;
          stArr[sti * 3 + 1] += sd.vy * dt;
          stArr[sti * 3 + 2] += sd.vz * dt;
        }
        dyn.doorSteam.geometry.attributes.position.needsUpdate = true;
        dyn.doorSteam.material.opacity = Math.min(0.62, dyn.doorSteamTimer * 0.45);
      } else {
        dyn.doorSteam.visible = false;
      }
    }

    // 第一人称写实真人双手：右手握持战术手电筒（偏移发光源）+ 左手持应急道具 / 自然待机 + 双手举戴 SCBA 面罩
    if (dyn.vmRoot) {
      var maskDonning = dyn.maskDonProgress !== null;
      var inPureCine = titlePreviewActive || (Sector7.Cinematics && Sector7.Cinematics.isRunning && Sector7.Cinematics.isRunning() && !dyn.extSprayActive && !dyn.wrenchTurnActive && !maskDonning);
      dyn.vmRoot.visible = !inPureCine;

      if (dyn.vmFillLight) {
        dyn.vmFillLight.intensity = inPureCine ? 0 : (maskDonning ? 0.42 : (flashEnabled ? 0.12 : 0.06));
      }

      // 播放双手举戴 SCBA 防毒面罩 3D 第一人称动作（双手托举面罩 -> 贴合拉紧头带 -> 放下双手）
      if (dyn.vmScbaMask) {
        dyn.vmScbaMask.visible = maskDonning;
        if (maskDonning) {
          var mp = dyn.maskDonProgress;
          if (dyn.vmRightTorch) dyn.vmRightTorch.visible = false;
          if (dyn.vmLeftIdleHand) dyn.vmLeftIdleHand.visible = false;
          if (dyn.vmExtinguisher) dyn.vmExtinguisher.visible = false;
          if (dyn.vmWrench) dyn.vmWrench.visible = false;
          if (dyn.vmLotoKit) dyn.vmLotoKit.visible = false;
          if (dyn.vmGasMeter) dyn.vmGasMeter.visible = false;

          if (mp < 0.44) {
            // 阶段 1：双手将 3D SCBA 全面罩从胸前稳稳举升至眼前
            var u1 = mp / 0.44;
            var e1 = 1 - Math.pow(1 - u1, 2.2);
            dyn.vmScbaMask.position.set(0, -0.48 + e1 * 0.47, -0.46 + e1 * 0.16);
            dyn.vmScbaMask.rotation.set(0.45 * (1 - e1), 0, Math.sin(u1 * Math.PI) * 0.04);
          } else if (mp < 0.74) {
            // 阶段 2：双手扣合面罩并微调气密束带（贴近面部）
            var u2 = (mp - 0.44) / 0.30;
            var e2 = u2 * u2 * (3 - 2 * u2);
            dyn.vmScbaMask.position.set(Math.sin(u2 * Math.PI * 3) * 0.012, -0.01, -0.30 + e2 * 0.19);
            dyn.vmScbaMask.rotation.set(-0.04 * e2, 0, Math.sin(u2 * Math.PI * 2) * 0.03);
          } else {
            // 阶段 3：面罩气密锁定完成，双手缓缓放下离开视野
            var u3 = (mp - 0.74) / 0.26;
            dyn.vmScbaMask.position.set(0, -0.01 - u3 * 0.48, -0.11 - u3 * 0.12);
            dyn.vmScbaMask.rotation.set(-0.04, 0, 0);
          }
          dyn.vmRoot.position.set(0, 0, 0);
        } else {
          if (dyn.vmRightTorch) dyn.vmRightTorch.visible = true;
        }
      }

      if (!maskDonning) {

      // 计算视角转向角速度，给右手手电筒与左手叠加真实生理惯性滞后（不再僵硬锁死中央！）
      var curYaw = Sector7.Player3D ? Sector7.Player3D.getYaw() : 0;
      var curPitch = camera ? camera.rotation.x : 0;
      var dYaw = curYaw - prevCamYaw;
      if (dYaw > Math.PI) dYaw -= Math.PI * 2;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2;
      var dPitch = curPitch - prevCamPitch;
      prevCamYaw = curYaw;
      prevCamPitch = curPitch;

      handLagX += (Math.max(-0.075, Math.min(0.075, -dYaw * 2.3)) - handLagX) * Math.min(1, dt * 8.5);
      handLagY += (Math.max(-0.055, Math.min(0.055, -dPitch * 1.9)) - handLagY) * Math.min(1, dt * 8.5);

      var hasExt = s.inventory.indexOf('abc_extinguisher') !== -1 || dyn.extSprayActive;
      var hasWrench = s.inventory.indexOf('ex_wrench') !== -1 || dyn.wrenchTurnActive;
      var hasLoto = s.inventory.indexOf('loto_kit') !== -1;
      var hasGas = s.inventory.indexOf('gas_detector') !== -1;

      var showExt = hasExt;
      var showWrench = !showExt && hasWrench && (s.activeItem === 'ex_wrench' || s.currentRoom === 'room_hazmat' || dyn.wrenchTurnActive);
      var showLoto = !showExt && !showWrench && hasLoto && (s.activeItem === 'loto_kit' || s.currentRoom === 'room2');
      var showGas = !showExt && !showWrench && !showLoto && hasGas && (s.activeItem === 'gas_detector' || (s.currentRoom === 'room3' && !s.flags.r3GasPassed));

      dyn.vmExtinguisher.visible = showExt;
      dyn.vmWrench.visible = showWrench;
      dyn.vmLotoKit.visible = showLoto;
      dyn.vmGasMeter.visible = showGas;
      if (dyn.vmLeftIdleHand) {
        dyn.vmLeftIdleHand.visible = !showExt && !showWrench && !showLoto && !showGas;
      }

      // 随呼吸起伏与视角转向的自然手部微摆
      var swayX = Math.sin(nowSec * 2.0) * 0.009 + handLagX;
      var swayY = Math.cos(nowSec * 4.0) * 0.0075 + handLagY;
      dyn.vmRoot.position.set(swayX, swayY, 0);

      if (dyn.vmRightTorch) {
        dyn.vmRightTorch.rotation.y = 0.14 + handLagX * 1.45;
        dyn.vmRightTorch.rotation.x = 0.04 + handLagY * 1.2;
      }
      if (dyn.vmTorchLens) {
        dyn.vmTorchLens.visible = flashEnabled;
      }
      if (dyn.vmTorchGlow) {
        dyn.vmTorchGlow.visible = flashEnabled;
      }
      if (dyn.vmTorchBeam) {
        dyn.vmTorchBeam.visible = flashEnabled && !titlePreviewActive;
      }

      if (showWrench) {
        var turnSpin = dyn.wrenchTurnActive ? Math.sin(nowSec * 14) * 0.55 : 0;
        dyn.vmWrench.rotation.z = -0.18 + turnSpin;
        dyn.vmWrench.position.y = dyn.wrenchTurnActive ? -0.22 : -0.32;
      }

      if (showExt) {
        var targetY = dyn.extSprayActive ? -0.26 : -0.40;
        var targetX = dyn.extSprayActive ? -0.26 : -0.39;
        var recoil = dyn.extSprayActive ? (Math.random() - 0.5) * 0.015 : 0;
        dyn.vmExtinguisher.position.x += (targetX + recoil - dyn.vmExtinguisher.position.x) * Math.min(1, dt * 10);
        dyn.vmExtinguisher.position.y += (targetY + recoil - dyn.vmExtinguisher.position.y) * Math.min(1, dt * 10);
        dyn.vmPowderPoints.visible = dyn.extSprayActive;

        if (dyn.extSprayActive) {
          var pp = dyn.vmPowderPoints.geometry.attributes.position.array;
          for (var pi = 0; pi < dyn.vmPowderVel.length; pi++) {
            var pv = dyn.vmPowderVel[pi];
            pp[pi * 3] += pv.vx * dt;
            pp[pi * 3 + 1] += pv.vy * dt;
            pp[pi * 3 + 2] += pv.vz * dt;
            if (pp[pi * 3 + 2] < -3.6) {
              pp[pi * 3] = (Math.random() - 0.5) * 0.05;
              pp[pi * 3 + 1] = (Math.random() - 0.5) * 0.05;
              pp[pi * 3 + 2] = -0.1;
            }
          }
          dyn.vmPowderPoints.geometry.attributes.position.needsUpdate = true;
        }
      }
      } // end !maskDonning
    }

    // 双光锥战术手电筒（主聚光中心热点 + 宽角柔和漫反射泛光），真实从【右手灯头偏移坐标】发出！
    if (flashlight && flashTarget && camera) {
      if (titlePreviewActive) {
        flashlight.intensity = 0;
        if (flashlightSpill) flashlightSpill.intensity = 0;
      } else {
        flashlight.intensity = flashEnabled ? 2.75 : 0;
        if (flashlightSpill) flashlightSpill.intensity = flashEnabled ? 0.72 : 0;
        if (dyn.vmTorchTip && !titlePreviewActive) {
          if (!_tmpVecA) {
            _tmpVecA = new THREE.Vector3();
            _tmpVecB = new THREE.Vector3();
            _tmpVecC = new THREE.Vector3();
          }
          dyn.vmTorchTip.getWorldPosition(_tmpVecA);
          flashlight.position.copy(_tmpVecA);
          if (flashlightSpill) flashlightSpill.position.copy(_tmpVecA);
          _tmpVecB.set(
            0.06 + handLagX * 4.5 + Math.sin(nowSec * 1.8) * 0.05,
            -0.05 + handLagY * 3.8 + Math.cos(nowSec * 3.6) * 0.035,
            -6.4
          );
          _tmpVecB.applyMatrix4(camera.matrixWorld);
          flashTarget.position.copy(_tmpVecB);
          flashTarget.updateMatrixWorld();
        } else {
          if (!_tmpVecC) _tmpVecC = new THREE.Vector3();
          flashlight.position.copy(camera.position);
          if (flashlightSpill) flashlightSpill.position.copy(camera.position);
          _tmpVecC.set(0, 0, -1).applyQuaternion(camera.quaternion);
          flashTarget.position.copy(camera.position).add(_tmpVecC.multiplyScalar(6.5));
          flashTarget.updateMatrixWorld();
        }
      }
    }
  }

  function applyQualityMode() {
    if (!renderer) return;
    var dpr = global.devicePixelRatio || 1;
    var isTouch = ('ontouchstart' in global) || (navigator.maxTouchPoints > 0);
    // 取消强制 1.35-1.85x 过采样，采用原生清晰 1.10-1.25x 上限，GPU 像素填充压力立降 60%+！
    var maxDpr = isTouch ? 1.10 : 1.25;
    renderer.setPixelRatio(ultraQuality ? Math.min(dpr, maxDpr) : 0.90);
    renderer.shadowMap.enabled = ultraQuality;
    if (flashlight) flashlight.castShadow = ultraQuality;
    if (dyn.fireLight) dyn.fireLight.castShadow = false;
    if (postFX) postFX.setEnabled(ultraQuality);
    resize();
  }

  function resize() {
    if (!renderer || !camera) return;
    var wrap = document.getElementById('sceneFrame');
    if (!wrap) return;
    var w = wrap.clientWidth || 800;
    var h = wrap.clientHeight || 450;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (postFX) postFX.setSize(w, h, renderer.getPixelRatio());
  }

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    var dt = Math.min(0.06, (now - lastTime) / 1000 || 0.016);
    lastTime = now;

    if (titlePreviewActive && camera) {
      // 游戏封面实时 3D 缓慢环绕巡镜（展现反应釜火焰、红光扫描与频闪氛围！）
      var t = now * 0.00022;
      camera.position.set(Math.sin(t) * 2.4, 1.95 + Math.sin(t * 2) * 0.12, -8.8 + Math.cos(t) * 1.4);
      camera.lookAt(-0.5, 1.45, -13.4);
    } else if (Sector7.Player3D) {
      Sector7.Player3D.update(dt);
    }
    if (Sector7.Audio && Sector7.Audio.updateAmbience) {
      Sector7.Audio.updateAmbience(dt, Sector7.State.get(), Sector7.Player3D ? Sector7.Player3D.getPosition() : null);
    }
    var nowSec = now * 0.001;
    syncDynamicObjects(dt, nowSec);
    updateProjectedMarkers();
    if (postFX && postFX.enabled && postFX.ready) {
      postFX.render(scene, camera, nowSec);
    } else {
      renderer.render(scene, camera);
    }
  }

  function init() {
    var canvas = document.getElementById('worldCanvas');
    if (!canvas || typeof THREE === 'undefined') return false;

    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    if (renderer.capabilities && renderer.capabilities.getMaxAnisotropy) {
      Sector7.Textures3D.setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
    }

    if (Sector7.PostFX3D && Sector7.PostFX3D.create) {
      postFX = Sector7.PostFX3D.create(renderer);
    }

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000102);
    scene.fog = new THREE.FogExp2(0x000102, 0.036); // 线性空间真正漆黑深沉大气迷雾（告别伽马提亮乳灰发雾！）

    var envTex = buildIndustrialEnvMap(renderer);
    if (envTex) scene.environment = envTex;

    camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.04, 95);
    scene.add(camera);

    // 专属极近场手部冷中性微弱补光（与工业冷光融为一体，保留深邃指腹暗部立体感！）
    var vmFill = new THREE.PointLight(0xe4eef5, 0.12, 1.0, 2.2);
    vmFill.position.set(0.06, 0.06, -0.26);
    camera.add(vmFill);
    dyn.vmFillLight = vmFill;

    // 构建第一人称写实解剖级真人双手：连续放样无接缝有机手指 + 顶点缝隙 AO + 写实真皮 SSS + 斜纹工装袖口 + 暗枪灰滚花战术手电！
    (function buildViewmodels() {
      var T = Sector7.Textures3D;
      var root = new THREE.Group();
      camera.add(root);
      dyn.vmRoot = root;

      var skinSet = T.humanSkinSet();
      function makeSkinMat(useVertCols) {
        var mat = new THREE.MeshStandardMaterial({
          map: skinSet.map,
          normalMap: skinSet.normalMap,
          normalScale: new THREE.Vector2(0.82, 0.82),
          roughnessMap: skinSet.roughnessMap,
          roughness: 1.0, // roughnessMap 已按 0.62~0.78 绝对物理校准，杜绝塑料手反光！
          metalness: 0.0,
          envMapIntensity: 0.34,
          vertexColors: !!useVertCols
        });
        // 克制写实皮肤包裹漫反射 + 血红素暗部交界次表面散射 + 掠射皮肤细绒毛微光泽（告别暖橘扁平蜡像！）
        mat.onBeforeCompile = function (shader) {
          var chunk = THREE.ShaderChunk && THREE.ShaderChunk.lights_physical_pars_fragment;
          var targetLine = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
          if (chunk && chunk.indexOf(targetLine) !== -1) {
            var sssBlock = [
              'float rawNL = dot( geometry.normal, directLight.direction );',
              'float wrapNL = saturate( (rawNL + 0.18) / 1.18 );',
              'float sssBand = smoothstep( -0.32, 0.18, rawNL ) * (1.0 - smoothstep( 0.04, 0.54, rawNL ));',
              'vec3 sssScatter = vec3( 0.11, 0.022, 0.010 ) * sssBand * directLight.color;',
              'float skinVelvet = pow( 1.0 - saturate( dot( geometry.normal, geometry.viewDir ) ), 3.2 ) * 0.05 * wrapNL;',
              'reflectedLight.directDiffuse += (wrapNL * directLight.color + sssScatter + directLight.color * skinVelvet) * BRDF_Lambert( material.diffuseColor );'
            ].join('\n');
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <lights_physical_pars_fragment>',
              chunk.replace(targetLine, sssBlock)
            );
          }
        };
        return mat;
      }
      var skinMat = makeSkinMat(false);
      var fingerSkinMat = makeSkinMat(true);

      var nailMat = new THREE.MeshStandardMaterial({
        color: 0xe6c8b6,
        roughness: 0.25,
        metalness: 0.0
      });
      // 斜纹重磅工装防化袖口（高对比 8x8 斜纹织布，暗角下亦能看清真实防化服布纹！）
      var sleeveMat = makePbrMat(T.wovenFabricSet(), {
        color: 0xc2d0dc,
        normalScale: 1.25,
        metalness: 0.0,
        envMapIntensity: 0.62
      });
      var cuffDarkMat = makePbrMat(T.wovenFabricSet(), {
        color: 0x82929e,
        normalScale: 1.30,
        metalness: 0.0,
        envMapIntensity: 0.50
      });
      var trimMat = new THREE.MeshStandardMaterial({ color: 0x8a6b19, roughness: 0.54, metalness: 0.15 });
      var torchBodyMat = makePbrMat(T.knurledTorchSet(), {
        metalness: 0.86,
        normalScale: 1.15,
        envMapIntensity: 1.05
      });
      var torchAccentMat = new THREE.MeshStandardMaterial({ color: 0x263038, metalness: 0.85, roughness: 0.34 });
      var torchBezelMat = new THREE.MeshStandardMaterial({ color: 0x1e262c, metalness: 0.84, roughness: 0.36 });
      var rubberMat = new THREE.MeshStandardMaterial({ color: 0x0d1115, roughness: 0.88, metalness: 0.0 });
      var redMat = new THREE.MeshStandardMaterial({ color: 0x8f1f1f, metalness: 0.42, roughness: 0.38 });
      var blkMat = new THREE.MeshStandardMaterial({ color: 0x161c21, roughness: 0.78, metalness: 0.0 });
      var chrMat = new THREE.MeshStandardMaterial({ color: 0xbac8d0, metalness: 0.88, roughness: 0.24 });
      var copMat = new THREE.MeshStandardMaterial({ color: 0xc99232, metalness: 0.88, roughness: 0.26 });

      var UP_AXIS = new THREE.Vector3(0, 1, 0);

      function addLimb(parent, pA, pB, rA, rB, mat, segs) {
        var dir = new THREE.Vector3().subVectors(pB, pA);
        var len = dir.length();
        if (len < 0.0005) return null;
        var mesh = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, segs || 12), mat);
        mesh.position.addVectors(pA, pB).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
        parent.add(mesh);
        return mesh;
      }

      function addJoint(parent, p, r, mat) {
        var sph = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
        sph.position.copy(p);
        parent.add(sph);
        return sph;
      }

      // 单一连续有机放样手指网格生成器（沿 4 关节 CatmullRomCurve3 丝滑渐细 + 微凸指节 + 圆润指肚封顶 + 顶点缝隙 AO，零圆柱接缝！）
      function addOrganicFinger(parent, points, radii, mat, radialSegs, tubularSegs) {
        var rSegs = radialSegs || 14;
        var tSegs = tubularSegs || 22;
        var curve = new THREE.CatmullRomCurve3(points);
        var frames = curve.computeFrenetFrames(tSegs, false);
        var positions = [];
        var uvs = [];
        var colors = [];
        var indices = [];

        for (var i = 0; i <= tSegs; i++) {
          var u = i / tSegs;
          var C = curve.getPointAt(u);
          var t = u * 3.0;
          var segIdx = Math.min(2, Math.floor(t));
          var localF = t - segIdx;
          var smoothF = localF * localF * (3 - 2 * localF);
          var r = radii[segIdx] + (radii[segIdx + 1] - radii[segIdx]) * smoothF;
          // 细微解剖指关节微膨 + 指尖自然圆润收口
          r *= 1.0 + 0.055 * Math.exp(-Math.pow(t - 1.0, 2) / 0.09) + 0.045 * Math.exp(-Math.pow(t - 2.0, 2) / 0.09);
          if (u > 0.88) {
            var tipU = (u - 0.88) / 0.12;
            r *= Math.max(0.14, Math.cos(tipU * Math.PI * 0.46));
          }

          var N = frames.normals[i];
          var B = frames.binormals[i];
          var baseAO = 0.91 + 0.09 * Math.min(1.0, u / 0.22);
          var knuckleWarm = Math.exp(-Math.pow(t - 1.0, 2) / 0.16) * 0.04;

          for (var j = 0; j <= rSegs; j++) {
            var theta = (j / rSegs) * Math.PI * 2;
            var cs = Math.cos(theta), sn = Math.sin(theta);
            var dx = N.x * cs + B.x * sn;
            var dy = N.y * cs + B.y * sn;
            var dz = N.z * cs + B.z * sn;

            positions.push(C.x + dx * r, C.y + dy * r, C.z + dz * r);
            uvs.push(j / rSegs, u * 1.6);

            var underAO = 0.92 + 0.08 * Math.max(0, Math.min(1, dy * 0.5 + 0.5));
            var ao = baseAO * underAO;
            colors.push(
              Math.min(1.0, ao * (1.0 + knuckleWarm)),
              ao * (1.0 - knuckleWarm * 0.45),
              ao * (1.0 - knuckleWarm * 0.65)
            );
          }
        }

        var stride = rSegs + 1;
        for (var ti = 0; ti < tSegs; ti++) {
          for (var rj = 0; rj < rSegs; rj++) {
            var a = ti * stride + rj;
            var b = (ti + 1) * stride + rj;
            var c = ti * stride + (rj + 1);
            var d = (ti + 1) * stride + (rj + 1);
            // dP/dtheta x dP/du 严格朝外！
            indices.push(a, c, b);
            indices.push(b, c, d);
          }
        }

        // 圆润封闭指尖穹顶
        var tipIdx = positions.length / 3;
        var tipPt = curve.getPointAt(1.0);
        var tipTan = frames.tangents[tSegs];
        var tipEndR = radii[3] * 0.42;
        positions.push(tipPt.x + tipTan.x * tipEndR, tipPt.y + tipTan.y * tipEndR, tipPt.z + tipTan.z * tipEndR);
        uvs.push(0.5, 1.68);
        colors.push(0.95, 0.90, 0.88);
        var lastRow = tSegs * stride;
        for (var cj = 0; cj < rSegs; cj++) {
          indices.push(lastRow + cj, lastRow + cj + 1, tipIdx);
        }

        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        var mesh = new THREE.Mesh(geo, mat);
        parent.add(mesh);
        return mesh;
      }

      function addNail(parent, pDIP, pTip, outDir, rTip) {
        var dir = new THREE.Vector3().subVectors(pTip, pDIP);
        var len = dir.length();
        if (len < 0.002) return;
        dir.normalize();
        var nail = new THREE.Mesh(new THREE.SphereGeometry(rTip * 0.78, 10, 8), nailMat);
        nail.scale.set(0.84, 1.15, 0.34);
        var pos = new THREE.Vector3().lerpVectors(pDIP, pTip, 0.62);
        pos.addScaledVector(outDir.clone().normalize(), rTip * 0.76);
        nail.position.copy(pos);
        var m = new THREE.Matrix4();
        var side = new THREE.Vector3().crossVectors(dir, outDir).normalize();
        var norm = new THREE.Vector3().crossVectors(side, dir).normalize();
        m.makeBasis(side, dir, norm);
        nail.quaternion.setFromRotationMatrix(m);
        parent.add(nail);
      }

      // 构建解剖级精细写实真人手部（单网格无接缝放样手指 + 斜纹工装袖口自然包覆手腕 + 饱满虎口与手背肌腱！）
      function makeHumanHand(isRight, pose) {
        var g = new THREE.Group();
        var sgn = isRight ? 1 : -1;
        var isRelaxed = pose === 'relaxed';

        if (!isRelaxed) {
          // --- 写实握持姿势（斜纹织物袖口自然包覆手腕，5 根连续有机放样手指紧密包裹滚花手柄！）---
          var pElbow = new THREE.Vector3(0.145 * sgn, -0.145, 0.36);
          var pCuff = new THREE.Vector3(0.044 * sgn, -0.028, 0.060);
          var pWrist = new THREE.Vector3(0.036 * sgn, -0.019, 0.048);

          addLimb(g, pCuff, pElbow, 0.038, 0.055, sleeveMat, 18);
          var cuffDir = new THREE.Vector3().subVectors(pElbow, pCuff).normalize();
          var cuffRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0395, 0.0345, 0.030, 18), cuffDarkMat);
          cuffRing.position.copy(pCuff);
          cuffRing.quaternion.setFromUnitVectors(UP_AXIS, cuffDir);
          g.add(cuffRing);
          var trimRing = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.040, 0.008, 18), trimMat);
          trimRing.position.copy(pCuff).addScaledVector(cuffDir, 0.022);
          trimRing.quaternion.setFromUnitVectors(UP_AXIS, cuffDir);
          g.add(trimRing);

          var wristMesh = addLimb(g, pWrist, pCuff, 0.028, 0.031, skinMat, 16);
          if (wristMesh) wristMesh.scale.set(0.96, 1.0, 1.08);
          addJoint(g, pWrist, 0.027, skinMat);

          var palmCore = new THREE.Mesh(new THREE.SphereGeometry(0.040, 20, 14), skinMat);
          palmCore.scale.set(0.76, 0.68, 1.30);
          palmCore.position.set(0.031 * sgn, -0.012, 0.020);
          palmCore.rotation.set(0.06, sgn * 0.14, sgn * -0.15);
          g.add(palmCore);

          var thumbWeb = new THREE.Mesh(new THREE.SphereGeometry(0.023, 14, 10), skinMat);
          thumbWeb.scale.set(0.88, 0.80, 1.35);
          thumbWeb.position.set(0.026 * sgn, 0.008, 0.006);
          g.add(thumbWeb);

          // 4 根连续无接缝放样手指（零圆柱球接缝 + 顶点缝隙 AO！）
          var fingerSpecs = [
            { z: -0.041, r: [0.0102, 0.0092, 0.0080, 0.0067] },
            { z: -0.020, r: [0.0105, 0.0095, 0.0083, 0.0069] },
            { z:  0.001, r: [0.0097, 0.0088, 0.0077, 0.0064] },
            { z:  0.021, r: [0.0086, 0.0077, 0.0067, 0.0056] }
          ];
          var wristHeel = new THREE.Vector3(0.036 * sgn, -0.018, 0.050);

          for (var fi = 0; fi < fingerSpecs.length; fi++) {
            var sp = fingerSpecs[fi];
            var fz = sp.z;
            var rs = sp.r;

            var pMCP = new THREE.Vector3(0.0285 * sgn, -0.010 - fi * 0.0022, fz + 0.006);
            var pPIP = new THREE.Vector3(-0.003 * sgn, -0.0285, fz + 0.002);
            var pDIP = new THREE.Vector3(-0.0248 * sgn, -0.0105, fz - 0.001);
            var pTip = new THREE.Vector3(-0.0225 * sgn, 0.0082 - fi * 0.0014, fz - 0.003);

            addLimb(g, wristHeel, pMCP, 0.012, rs[0] * 1.04, skinMat, 12);
            addOrganicFinger(g, [pMCP, pPIP, pDIP, pTip], rs, fingerSkinMat, 14, 22);
            addNail(g, pDIP, pTip, new THREE.Vector3(-1.0 * sgn, 0.25, 0), rs[3]);
          }

          var pHypo = new THREE.Vector3(0.034 * sgn, -0.020, 0.026);
          addLimb(g, new THREE.Vector3(0.039 * sgn, -0.024, 0.054), pHypo, 0.0165, 0.013, skinMat, 12);

          // 连续放样写实大拇指（饱满大鱼际过渡 -> 微弓指腹轻压橡胶开关）
          var tCMC = new THREE.Vector3(0.033 * sgn, -0.004, 0.044);
          var tMCP = new THREE.Vector3(0.023 * sgn, 0.018, 0.006);
          var tIP  = new THREE.Vector3(0.009 * sgn, 0.0272, -0.022);
          var tTip = new THREE.Vector3(-0.002 * sgn, 0.0252, -0.044);

          addOrganicFinger(g, [tCMC, tMCP, tIP, tTip], [0.0195, 0.0132, 0.0108, 0.0090], fingerSkinMat, 14, 22);
          addNail(g, tIP, tTip, new THREE.Vector3(0.18 * sgn, 1.0, 0.1), 0.0088);
        } else {
          // --- 自然松弛空手姿势（袖口前移无缝包裹手腕 + 饱满虎口肌过渡 + 手背掌骨微棱 + 自然扇形微张连续放样手指！）---
          var rElbow = new THREE.Vector3(0.085 * sgn, -0.10, 0.31);
          var rCuff  = new THREE.Vector3(0.012 * sgn, -0.014, 0.056);
          var rWrist = new THREE.Vector3(0.005 * sgn, -0.009, 0.046);

          addLimb(g, rCuff, rElbow, 0.040, 0.054, sleeveMat, 18);
          var rDir = new THREE.Vector3().subVectors(rElbow, rCuff).normalize();
          var rCuffMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0415, 0.0375, 0.032, 18), cuffDarkMat);
          rCuffMesh.position.copy(rCuff);
          rCuffMesh.quaternion.setFromUnitVectors(UP_AXIS, rDir);
          g.add(rCuffMesh);
          var rTrimMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.0425, 0.009, 18), trimMat);
          rTrimMesh.position.copy(rCuff).addScaledVector(rDir, 0.022);
          rTrimMesh.quaternion.setFromUnitVectors(UP_AXIS, rDir);
          g.add(rTrimMesh);

          // 宽厚自然过渡腕背，无缝接入手背掌骨（彻底消除腕部捏痕！）
          var rWMesh = addLimb(g, rWrist, rCuff, 0.031, 0.033, skinMat, 16);
          if (rWMesh) rWMesh.scale.set(1.20, 0.72, 0.90);

          var rPalm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 20, 14), skinMat);
          rPalm.scale.set(0.98, 0.44, 1.18);
          rPalm.position.set(0.002 * sgn, -0.004, 0.018);
          g.add(rPalm);

          // 饱满左手虎口大鱼际肌桥接（彻底消除大拇指根部与手背之间的深凹断层！）
          var lThumbWeb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), skinMat);
          lThumbWeb.scale.set(1.18, 0.58, 1.38);
          lThumbWeb.position.set(-0.028 * sgn, -0.005, 0.016);
          lThumbWeb.rotation.y = 0.36 * sgn;
          g.add(lThumbWeb);

          // 4 根自然微张连续放样手指 + 手背隐约伸指肌腱轮廓
          var relSpecs = [
            { x: -0.027, splay: -0.055, z0: -0.018, curl: 0.68, r: [0.0093, 0.0084, 0.0074, 0.0062], len: [0.034, 0.022, 0.016] },
            { x: -0.008, splay: -0.015, z0: -0.022, curl: 0.88, r: [0.0097, 0.0088, 0.0078, 0.0065], len: [0.038, 0.024, 0.017] },
            { x:  0.012, splay:  0.025, z0: -0.019, curl: 1.08, r: [0.0091, 0.0082, 0.0072, 0.0060], len: [0.035, 0.022, 0.016] },
            { x:  0.030, splay:  0.068, z0: -0.011, curl: 1.26, r: [0.0080, 0.0072, 0.0062, 0.0052], len: [0.027, 0.018, 0.014] }
          ];
          for (var ri = 0; ri < relSpecs.length; ri++) {
            var rf = relSpecs[ri];
            var fx = rf.x * sgn;
            var spX = rf.splay * sgn;
            var p0 = new THREE.Vector3(fx, 0.001 - ri * 0.0014, rf.z0 + 0.006);
            var a1 = -0.24 * rf.curl;
            var a2 = a1 - 0.54 * rf.curl;
            var a3 = a2 - 0.44 * rf.curl;
            var p1 = new THREE.Vector3(p0.x + spX * rf.len[0] * 1.4, p0.y + Math.sin(a1) * rf.len[0], p0.z - Math.cos(a1) * rf.len[0]);
            var p2 = new THREE.Vector3(p1.x + spX * rf.len[1] * 1.3, p1.y + Math.sin(a2) * rf.len[1], p1.z - Math.cos(a2) * rf.len[1]);
            var p3 = new THREE.Vector3(p2.x + spX * rf.len[2] * 1.1, p2.y + Math.sin(a3) * rf.len[2], p2.z - Math.cos(a3) * rf.len[2]);

            // 圆润过渡掌指关节隆起（告别圆柱端面暗环接缝！）
            var knuckleSph = new THREE.Mesh(new THREE.SphereGeometry(rf.r[0] * 1.04, 12, 10), skinMat);
            knuckleSph.scale.set(1.0, 0.82, 1.35);
            knuckleSph.position.set(fx, 0.001 - ri * 0.0014, rf.z0 + 0.008);
            g.add(knuckleSph);

            addOrganicFinger(g, [p0, p1, p2, p3], rf.r, fingerSkinMat, 14, 22);
            addNail(g, p2, p3, new THREE.Vector3(0, 0.7, -0.7), rf.r[3]);
          }
          // 连续放样松弛左手大拇指
          var rt0 = new THREE.Vector3(-0.020 * sgn, -0.006, 0.042);
          var rt1 = new THREE.Vector3(-0.042 * sgn, -0.005, 0.008);
          var rt2 = new THREE.Vector3(-0.050 * sgn, -0.011, -0.022);
          var rt3 = new THREE.Vector3(-0.044 * sgn, -0.019, -0.045);
          addOrganicFinger(g, [rt0, rt1, rt2, rt3], [0.0175, 0.0124, 0.0100, 0.0085], fingerSkinMat, 14, 22);
          addNail(g, rt2, rt3, new THREE.Vector3(-0.6 * sgn, 0.8, 0), 0.0084);
        }
        return g;
      }

      // === 右手握持高精度战术金属手电筒（位于右下角，大拇指稳压橡胶开关，光线从右手灯头真实偏移发射！）===
      var rightTorch = makeHumanHand(true, 'grip');
      rightTorch.position.set(0.25, -0.21, -0.43);
      rightTorch.rotation.set(0.04, 0.14, 0);

      // 战术手电筒主体（滚花握柄 + 尾盖 + 侧按橡胶开关 + 散热鳍片 + 光面暗枪灰灯头罩 + 深嵌灯杯镜片，彻底消灭刺眼白光环！）
      var torchShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.0195, 0.165, 18), torchBodyMat);
      torchShaft.rotation.x = Math.PI / 2;
      torchShaft.position.set(0, 0, -0.030);
      rightTorch.add(torchShaft);

      var tailCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.020, 0.024, 16), torchAccentMat);
      tailCap.rotation.x = Math.PI / 2;
      tailCap.position.set(0, 0, 0.052);
      rightTorch.add(tailCap);

      // 侧按橡胶开关（正好位于右手大拇指指腹正下方！）
      var switchBase = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.010, 0.007, 12), torchAccentMat);
      switchBase.position.set(0, 0.020, -0.048);
      rightTorch.add(switchBase);
      var switchBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.006, 12), rubberMat);
      switchBtn.position.set(0, 0.023, -0.048);
      rightTorch.add(switchBtn);

      // 灯头三道精密散热鳍片环
      for (var fin = 0; fin < 3; fin++) {
        var finRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0255, 0.0255, 0.006, 18), torchAccentMat);
        finRing.rotation.x = Math.PI / 2;
        finRing.position.set(0, 0, -0.088 - fin * 0.013);
        rightTorch.add(finRing);
      }

      // 喇叭形暗枪灰光滑阳极氧化灯头外壳（前伸 8mm 遮光罩，无滚花！）+ 暗枪灰攻击头压环（告别亮铬白光环！）
      var torchHead = new THREE.Mesh(new THREE.CylinderGeometry(0.0325, 0.023, 0.060, 22), torchAccentMat);
      torchHead.rotation.x = Math.PI / 2;
      torchHead.position.set(0, 0, -0.140);
      rightTorch.add(torchHead);
      var bezel = new THREE.Mesh(new THREE.TorusGeometry(0.0315, 0.0036, 8, 22), torchBezelMat);
      bezel.position.set(0, 0, -0.169);
      rightTorch.add(bezel);

      // 深嵌在暗色遮光罩内部的光学镜片与微弱内晕（后方视角绝无白色贴图光圈溢出！）
      var torchLens = new THREE.Mesh(
        new THREE.CircleGeometry(0.027, 18),
        new THREE.MeshBasicMaterial({ color: 0xffe8c2 })
      );
      torchLens.rotation.y = Math.PI;
      torchLens.position.set(0, 0, -0.156);
      rightTorch.add(torchLens);

      var torchGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: T.softGlowSprite(),
        color: 0xffebc6,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }));
      torchGlow.position.set(0, 0, -0.160);
      torchGlow.scale.set(0.046, 0.046, 1);
      rightTorch.add(torchGlow);

      // RE2 Remake 标志性克制柔和 Fresnel 体积光束（边缘与远端物理羽化衰减，绝无白色冲刷锥体！）
      var beamLen = 3.2;
      var beamGeo = new THREE.CylinderGeometry(0.032, 0.62, beamLen, 20, 1, true);
      beamGeo.translate(0, -beamLen / 2, 0);
      beamGeo.rotateX(Math.PI / 2);
      var beamMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uColor: { value: new THREE.Color(0xffecc8) },
          uOpacity: { value: 0.024 }
        },
        vertexShader: [
          'varying vec3 vNormalV;',
          'varying vec3 vViewPos;',
          'varying float vAlong;',
          'void main() {',
          '  vAlong = 1.0 - uv.y;',
          '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
          '  vViewPos = -mvPos.xyz;',
          '  vNormalV = normalize(normalMatrix * normal);',
          '  gl_Position = projectionMatrix * mvPos;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'precision mediump float;',
          'uniform vec3 uColor;',
          'uniform float uOpacity;',
          'varying vec3 vNormalV;',
          'varying vec3 vViewPos;',
          'varying float vAlong;',
          'void main() {',
          '  vec3 N = normalize(vNormalV);',
          '  vec3 V = normalize(vViewPos);',
          '  float edge = pow(abs(dot(N, V)), 2.35);',
          '  float nearFade = smoothstep(0.0, 0.12, vAlong);',
          '  float farFade = pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.85);',
          '  float a = edge * nearFade * farFade * uOpacity;',
          '  gl_FragColor = vec4(uColor, a);',
          '}'
        ].join('\n')
      });
      var torchBeam = new THREE.Mesh(beamGeo, beamMat);
      torchBeam.position.set(0, 0, -0.172);
      rightTorch.add(torchBeam);

      var tipMarker = new THREE.Object3D();
      tipMarker.position.set(0, 0, -0.190);
      rightTorch.add(tipMarker);

      root.add(rightTorch);
      dyn.vmRightTorch = rightTorch;
      dyn.vmTorchLens = torchLens;
      dyn.vmTorchGlow = torchGlow;
      dyn.vmTorchBeam = torchBeam;
      dyn.vmTorchTip = tipMarker;

      // === 空手状态时的自然写实左手（左下角织物袖口自然切入画框，手指微曲绝无悬浮断指感）===
      var leftIdle = makeHumanHand(false, 'relaxed');
      leftIdle.position.set(-0.27, -0.24, -0.41);
      leftIdle.rotation.set(0.16, -0.18, 0.14);
      root.add(leftIdle);
      dyn.vmLeftIdleHand = leftIdle;

      // === 以下应急道具全部由【左手】真实解剖人手握持，位于左下角，与右手战术手电筒形成双持协同！===

      // 1. 左手握持 ABC 干粉灭火器 + 3D 白色干粉射流（喷口微向中前方，精准扑向火源）
      var ext = new THREE.Group();
      ext.position.set(-0.39, -0.40, -0.72);
      ext.rotation.set(0.10, 0.22, -0.06);
      var extHand = makeHumanHand(false, 'grip');
      extHand.position.set(0.0, 0.30, 0.01);
      extHand.rotation.set(0.08, 0.05, 0.06);
      ext.add(extHand);
      ext.add(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.42, 18), redMat));
      var topDome = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 10), redMat);
      topDome.position.y = 0.21;
      ext.add(topDome);
      ext.add(makeBox(0.036, 0.042, 0.16, chrMat, 0, 0.30, -0.02));
      var nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.027, 0.36, 12), blkMat);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(0.07, 0.24, -0.20);
      ext.add(nozzle);

      var pCount = 95;
      var pGeo = new THREE.BufferGeometry();
      var pPos = new Float32Array(pCount * 3);
      var pVel = [];
      for (var i = 0; i < pCount; i++) {
        pPos[i * 3] = (Math.random() - 0.5) * 0.08;
        pPos[i * 3 + 1] = (Math.random() - 0.5) * 0.08;
        pPos[i * 3 + 2] = -Math.random() * 3.4;
        pVel.push({ vx: (Math.random() - 0.5) * 0.85 + 0.22, vy: (Math.random() - 0.5) * 0.55 + 0.12, vz: -4.2 - Math.random() * 2.5 });
      }
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      var powder = new THREE.Points(pGeo, new THREE.PointsMaterial({
        color: 0xf4fbff, size: 0.36, map: T.softParticle(), transparent: true, opacity: 0.78, depthWrite: false
      }));
      powder.position.set(0.07, 0.24, -0.38);
      powder.visible = false;
      ext.add(powder);
      ext.visible = false;
      root.add(ext);
      dyn.vmExtinguisher = ext;
      dyn.vmPowderPoints = powder;
      dyn.vmPowderVel = pVel;

      // 2. 左手握持铍青铜防爆无火花扳手（前臂自然向后延伸，扳手沿握柄轴线斜前伸出）
      var wr = new THREE.Group();
      wr.position.set(-0.33, -0.28, -0.54);
      wr.rotation.set(0.14, 0.20, -0.16);
      var wrHand = makeHumanHand(false, 'grip');
      wrHand.rotation.set(0.28, 0, 0);
      wr.add(wrHand);
      var wrTool = new THREE.Group();
      wrTool.rotation.x = -Math.PI / 2 + 0.28;
      wrTool.add(makeBox(0.036, 0.30, 0.018, copMat, 0, 0.06, 0));
      var jaw = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.018, 10, 16, Math.PI * 1.45), copMat);
      jaw.position.set(0, 0.23, 0);
      jaw.rotation.z = 0.8;
      wrTool.add(jaw);
      wr.add(wrTool);
      wr.visible = false;
      root.add(wr);
      dyn.vmWrench = wr;

      // 3. 左手握持四合一气体检测仪（屏幕朝向玩家便于实时读取 O2/LEL 数值）
      var gm = new THREE.Group();
      gm.position.set(-0.32, -0.26, -0.52);
      gm.rotation.set(0.06, 0.30, -0.06);
      var gmHand = makeHumanHand(false, 'grip');
      gmHand.position.set(0, -0.04, 0.02);
      gmHand.rotation.set(0.32, 0.06, 0.14);
      gm.add(gmHand);
      var gmBody = new THREE.Group();
      gmBody.position.set(0.01, 0.03, -0.02);
      gmBody.rotation.set(-0.32, 0.18, 0);
      gmBody.add(makeBox(0.115, 0.18, 0.042, new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 }), 0, 0, 0));
      var gmScr = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.074), new THREE.MeshBasicMaterial({ map: T.crtScreen('wave') }));
      gmScr.position.set(0, 0.032, 0.023);
      gmBody.add(gmScr);
      gm.add(gmBody);
      gm.visible = false;
      root.add(gm);
      dyn.vmGasMeter = gm;

      // 4. 左手握持 LOTO 个人安全挂锁
      var lk = new THREE.Group();
      lk.position.set(-0.33, -0.28, -0.54);
      lk.rotation.set(0.08, 0.26, -0.08);
      var lkHand = makeHumanHand(false, 'grip');
      lkHand.position.set(0, -0.03, 0.02);
      lkHand.rotation.set(0.26, 0.05, 0.1);
      lk.add(lkHand);
      var lkBody = new THREE.Group();
      lkBody.position.set(0.01, 0.02, -0.03);
      lkBody.add(makeBox(0.095, 0.11, 0.04, redMat, 0, 0, 0));
      var shackle = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.0085, 8, 16, Math.PI), chrMat);
      shackle.position.set(0, 0.058, 0);
      lkBody.add(shackle);
      lk.add(lkBody);
      lk.visible = false;
      root.add(lk);
      dyn.vmLotoKit = lk;

      // 5. 双手托举穿戴 3D SCBA 正压式空气呼吸器全面罩模型（戴口罩过程可见双手将面罩举到眼前扣合！）
      var scbaGroup = new THREE.Group();
      scbaGroup.position.set(0, -0.45, -0.45);
      var maskRimMat = new THREE.MeshStandardMaterial({ color: 0x12191f, roughness: 0.65, metalness: 0.2 });
      var visorMat = new THREE.MeshStandardMaterial({
        color: 0x6ec7de, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.25, side: THREE.DoubleSide
      });
      var valveMat = new THREE.MeshStandardMaterial({ color: 0x263540, metalness: 0.72, roughness: 0.3 });
      var hoseYelMat = new THREE.MeshStandardMaterial({ color: 0xd9a404, roughness: 0.48, metalness: 0.2 });

      // 面罩橡胶外框 + 透明全景弧面护目镜 + 下部供气需求阀
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 12, 24), maskRimMat);
      rim.scale.set(0.95, 1.15, 0.75);
      scbaGroup.add(rim);
      var visor = new THREE.Mesh(new THREE.SphereGeometry(0.112, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), visorMat);
      visor.rotation.x = -Math.PI / 2;
      visor.scale.set(0.92, 1.08, 0.55);
      scbaGroup.add(visor);
      var demandValve = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.055, 14), valveMat);
      demandValve.rotation.x = Math.PI / 2;
      demandValve.position.set(0, -0.095, -0.025);
      scbaGroup.add(demandValve);
      var supplyHose = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 10), hoseYelMat);
      supplyHose.rotation.z = 0.55;
      supplyHose.position.set(0.065, -0.135, -0.02);
      scbaGroup.add(supplyHose);

      // 左右两只写实人手稳稳握住面罩两侧边缘，随动画举起戴上！
      var maskLHand = makeHumanHand(false, 'grip');
      maskLHand.position.set(-0.145, -0.02, 0.02);
      maskLHand.rotation.set(0.18, 0.22, -0.35);
      scbaGroup.add(maskLHand);

      var maskRHand = makeHumanHand(true, 'grip');
      maskRHand.position.set(0.145, -0.02, 0.02);
      maskRHand.rotation.set(0.18, -0.22, 0.35);
      scbaGroup.add(maskRHand);

      scbaGroup.visible = false;
      root.add(scbaGroup);
      dyn.vmScbaMask = scbaGroup;
    })();

    // 气密门液压开启时的门缝泄压白雾粒子系统
    (function buildDoorSteam() {
      var count = 56;
      var geo = new THREE.BufferGeometry();
      var pos = new Float32Array(count * 3);
      var data = [];
      for (var i = 0; i < count; i++) {
        pos[i * 3] = 0; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = 0;
        data.push({ vx: 0, vy: 0, vz: 0 });
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      dyn.doorSteam = new THREE.Points(geo, new THREE.PointsMaterial({
        color: 0xdff4ff, size: 0.58, map: Sector7.Textures3D.softParticle(), transparent: true, opacity: 0.5, depthWrite: false
      }));
      dyn.doorSteam.visible = false;
      dyn.doorSteamData = data;
      scene.add(dyn.doorSteam);
    })();

    // 极低基础环境光保留 RE Engine 真正深黑阴影角落，凸显定向实用灯与双光锥手电筒质感
    var hemi = new THREE.HemisphereLight(0x1e303c, 0x030508, 0.10);
    scene.add(hemi);

    // 主光锥：紧致锐利暖白战术光斑 + 1024px 高效柔化阴影（比 2048px 快 4 倍且画面柔和自然！）
    flashlight = new THREE.SpotLight(0xffecd2, 2.75, 24, Math.PI / 7.8, 0.50, 1.70);
    flashlight.castShadow = true;
    flashlight.shadow.mapSize.width = 1024;
    flashlight.shadow.mapSize.height = 1024;
    flashlight.shadow.camera.near = 0.2;
    flashlight.shadow.camera.far = 24;
    flashlight.shadow.bias = -0.00045;
    flashlight.shadow.normalBias = 0.02;

    // 副光锥：宽角柔和漫反射外溢光环（克制照亮近处墙面、管道与道具轮廓）
    flashlightSpill = new THREE.SpotLight(0xd6e6f0, 0.72, 13.5, Math.PI / 3.4, 0.90, 1.85);
    flashlightSpill.castShadow = false;

    flashTarget = new THREE.Object3D();
    scene.add(flashlight);
    scene.add(flashlightSpill);
    scene.add(flashTarget);
    flashlight.target = flashTarget;
    flashlightSpill.target = flashTarget;

    buildRoom1();
    buildRoom2();
    buildRoomHazmat();
    buildRoom3();
    buildRoom4();
    buildIndoorDust();
    buildProjectedMarkers();

    Sector7.Player3D.init(canvas, camera);
    applyQualityMode();
    global.addEventListener('resize', resize);
    global.addEventListener('orientationchange', function () {
      setTimeout(resize, 160);
    });

    lastTime = performance.now();
    rafId = requestAnimationFrame(animate);
    return true;
  }

  Sector7.World3D = {
    Z_SHIFT: Z_SHIFT,
    init: init,
    resize: resize,
    getInteractables: function () { return interactables; },
    setFlashlight: function (on) {
      flashEnabled = !!on;
      if (flashlight) flashlight.intensity = flashEnabled ? 2.75 : 0;
      if (flashlightSpill) flashlightSpill.intensity = flashEnabled ? 0.72 : 0;
      if (Sector7.Audio && Sector7.Audio.flashlightSwitch) {
        Sector7.Audio.flashlightSwitch();
      }
    },
    setTitlePreview: function (flag) {
      titlePreviewActive = !!flag;
    },
    getCamera: function () { return camera; },
    toggleQuality: function () {
      ultraQuality = !ultraQuality;
      applyQualityMode();
      return ultraQuality;
    },
    isUltraQuality: function () { return ultraQuality; },
    setExtinguisherSpray: function (active, fireScale) {
      dyn.extSprayActive = !!active;
      dyn.fireScaleOverride = typeof fireScale === 'number' ? fireScale : null;
    },
    setWrenchTurn: function (active) {
      dyn.wrenchTurnActive = !!active;
    },
    setShowerWater: function (active) {
      dyn.showerActive = !!active;
    },
    setMaskDonProgress: function (p) {
      dyn.maskDonProgress = typeof p === 'number' ? Math.max(0, Math.min(1, p)) : null;
    },
    triggerDoorSteam: function (doorZ) {
      if (!dyn.doorSteam || !dyn.doorSteamData) return;
      var arr = dyn.doorSteam.geometry.attributes.position.array;
      for (var i = 0; i < dyn.doorSteamData.length; i++) {
        arr[i * 3] = (Math.random() - 0.5) * 0.45;
        arr[i * 3 + 1] = 0.25 + Math.random() * 2.55;
        arr[i * 3 + 2] = doorZ + 0.22 + (Math.random() - 0.5) * 0.15;
        dyn.doorSteamData[i].vx = (Math.random() - 0.5) * 2.4;
        dyn.doorSteamData[i].vy = 0.25 + Math.random() * 0.85;
        dyn.doorSteamData[i].vz = 0.45 + Math.random() * 1.1;
      }
      dyn.doorSteam.geometry.attributes.position.needsUpdate = true;
      dyn.doorSteamTimer = 1.65;
    },
    forceRefreshMarkers: updateProjectedMarkers
  };
})(window);
