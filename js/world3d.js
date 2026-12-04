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
  var scene = null;
  var camera = null;
  var flashlight = null;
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

  var dyn = {
    // 故障日光灯频闪组 + 旋转警戒红灯组
    flickerLights: [],
    redSpinners: [],
    // Room 1
    door1L: null, door1R: null, beacon1: null, beacon1Light: null, beacon1Halo: null, keypadLed: null,
    // Room 2 (四层写实火焰 + 重力火花 + 翻涌黑烟)
    fireGroup: null, fireLight: null, flamePoints: null, flameData: null,
    sparkPoints: null, sparkVel: null, smokePoints: null, smokeData: null,
    lotoWheel: null, lotoLed: null, lotoPadlock: null, benchMeter: null,
    door2L: null, door2R: null, beacon2: null, beacon2Light: null, beacon2Halo: null,
    // Room 3 (NEW: Hazmat & Ex Vault)
    sodiumGlow: null, sandMound: null, rackExWrench: null,
    latchWheel: null, latchLed: null,
    doorHL: null, doorHR: null, beaconH: null, beaconHLight: null, beaconHHalo: null,
    // Room 4 (Decon Airlock, id=room3)
    barrelsGroup: null, fanBlades: null, fanLed: null, showerWater: null, showerActive: false,
    door3L: null, door3R: null, beacon3: null, beacon3Light: null, beacon3Halo: null,
    // Room 5 (Yard, id=room4)
    windsockSegments: [],
    chlorinePoints: null, chlorineBase: null,
    rainPoints: null,
    upwindBeacon: null,
    // 全局悬浮工业微尘
    dustPoints: null,
    // 第一人称写实真人双手：右手持战术手电筒（偏移发光源）+ 左手持应急道具/自然待机 + 双手举戴 SCBA 面罩
    vmRoot: null, vmRightTorch: null, vmTorchTip: null, vmTorchLens: null, vmTorchGlow: null,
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

  function makePbrMat(setObj, opts) {
    var o = opts || {};
    var cfg = {
      map: setObj.map,
      roughnessMap: setObj.roughnessMap || null,
      roughness: typeof o.roughness === 'number' ? o.roughness : 0.88,
      metalness: typeof o.metalness === 'number' ? o.metalness : 0.14,
      envMapIntensity: typeof o.envMapIntensity === 'number' ? o.envMapIntensity : 1.15
    };
    if (setObj.normalMap) {
      var ns = typeof o.normalScale === 'number' ? o.normalScale : 1.15;
      cfg.normalMap = setObj.normalMap;
      cfg.normalScale = new THREE.Vector2(ns, ns);
    } else if (setObj.bumpMap) {
      cfg.bumpMap = setObj.bumpMap;
      cfg.bumpScale = o.bumpScale || 0.035;
    }
    return new THREE.MeshStandardMaterial(cfg);
  }

  // 生成高对比度程序化 HDR 感工业环境反射贴图（PMREM IBL），赋予不锈钢反应釜、烤漆钢板与潮湿格栅 3A 物理高光反射！
  function buildIndustrialEnvMap(webglRenderer) {
    try {
      var pmrem = new THREE.PMREMGenerator(webglRenderer);
      pmrem.compileEquirectangularShader();
      var envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x071018);

      // 顶部冷白高光灯带、暖橙火光侧反射、深蓝冷阴影与暗红警示反光面
      var stripMat = new THREE.MeshBasicMaterial({ color: 0xc2eeff });
      var coolMat = new THREE.MeshBasicMaterial({ color: 0x3b6c85 });
      var amberMat = new THREE.MeshBasicMaterial({ color: 0xffa638 });
      var redAccent = new THREE.MeshBasicMaterial({ color: 0xc92a2a });
      var greenMat = new THREE.MeshBasicMaterial({ color: 0x26b882 });
      envScene.add(makeBox(14, 0.35, 1.5, stripMat, 0, 6.2, -3.2));
      envScene.add(makeBox(14, 0.35, 1.5, stripMat, 0, 6.2, 3.2));
      envScene.add(makeBox(12, 2.2, 0.4, coolMat, 0, 2.8, -7.2));
      envScene.add(makeBox(1.8, 2.0, 1.8, amberMat, -6.5, 2.2, -1.0));
      envScene.add(makeBox(1.2, 1.2, 1.2, redAccent, 6.2, 4.5, -2.5));
      envScene.add(makeBox(1.2, 1.4, 1.2, greenMat, 6.4, 1.8, 2.0));

      var rt = pmrem.fromScene(envScene, 0.035);
      pmrem.dispose();
      return rt.texture;
    } catch (e) {
      return null;
    }
  }

  // 工业钢结构立柱 + 横梁 + 踢脚线 + 国标着色工艺管道（全套 3A 锈蚀铆钉 PBR 纹理）
  function addIndustrialFraming(xHalf, zStart, zEnd, height, stepZ) {
    var T = Sector7.Textures3D;
    var beamMat = makePbrMat(T.rustedBeamSet(1, 2), { metalness: 0.72, roughness: 0.62, normalScale: 1.25, envMapIntensity: 1.35 });
    var skirtMat = makePbrMat(T.rustedBeamSet(4, 1), { metalness: 0.45, roughness: 0.78, normalScale: 1.0 });
    var firePipeMat = new THREE.MeshStandardMaterial({ color: 0x5c1c1c, metalness: 0.48, roughness: 0.54 });
    var gasPipeMat = new THREE.MeshStandardMaterial({ color: 0xb88b12, metalness: 0.58, roughness: 0.36 });
    var waterPipeMat = new THREE.MeshStandardMaterial({ color: 0x1e6b48, metalness: 0.58, roughness: 0.36 });
    var flangeMat = makePbrMat(T.rustedBeamSet(1, 1), { metalness: 0.85, roughness: 0.38, normalScale: 1.1 });

    var len = Math.abs(zStart - zEnd);
    var midZ = (zStart + zEnd) / 2;

    // 墙脚防撞踢脚线
    scene.add(makeBox(0.08, 0.16, len, skirtMat, -xHalf + 0.04, 0.08, midZ, false, true));
    scene.add(makeBox(0.08, 0.16, len, skirtMat, xHalf - 0.04, 0.08, midZ, false, true));

    for (var z = zStart; z >= zEnd; z -= stepZ) {
      scene.add(makeBox(0.24, height, 0.28, beamMat, -xHalf + 0.14, height / 2, z, true, true));
      scene.add(makeBox(0.24, height, 0.28, beamMat, xHalf - 0.14, height / 2, z, true, true));
      scene.add(makeBox(xHalf * 2, 0.22, 0.22, beamMat, 0, height - 0.12, z, false, true));
    }

    // 顶部偏置暗红消防喷淋主管 + 黄铜喷淋头（偏离门顶中轴线，避免与门顶警示灯重影）
    var pipeX = -Math.min(2.2, xHalf * 0.42);
    var firePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, len, 10), firePipeMat);
    firePipe.rotation.x = Math.PI / 2;
    firePipe.position.set(pipeX, height - 0.26, midZ);
    scene.add(firePipe);
    var brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a438, metalness: 0.88, roughness: 0.25 });
    for (var sz = zStart - 2.2; sz > zEnd + 1.5; sz -= 4.2) {
      var spHead = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 0.1, 8), brassMat);
      spHead.position.set(pipeX, height - 0.34, sz);
      scene.add(spHead);
    }

    // 两侧纵向着色彩管与法兰环（左绿水/右黄气）
    [
      { x: -xHalf + 0.45, mat: waterPipeMat },
      { x: xHalf - 0.45, mat: gasPipeMat }
    ].forEach(function (cfg) {
      var pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, len, 12), cfg.mat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(cfg.x, height - 0.36, midZ);
      scene.add(pipe);
      for (var fz = zStart - 1.5; fz > zEnd + 1.0; fz -= 3.2) {
        var flange = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12), flangeMat);
        flange.rotation.x = Math.PI / 2;
        flange.position.set(cfg.x, height - 0.36, fz);
        scene.add(flange);
      }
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

  function addSign(parent, title, sub, bg, accent, w, h, x, y, z, ry) {
    var tex = Sector7.Textures3D.safetySign(title, sub, bg, accent);
    var mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(accent || '#4fd1c5'),
      emissiveMap: tex,
      emissiveIntensity: 0.44,
      roughness: 0.38
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    if (ry) mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  }

  function addCeilingLight(x, y, z, colorHex, intensity, distance, shouldFlicker) {
    var housing = makeBox(1.55, 0.09, 0.26, new THREE.MeshStandardMaterial({ color: 0x1a242b, metalness: 0.7, roughness: 0.38 }), x, y, z, false, false);
    scene.add(housing);
    var baseCol = new THREE.Color(colorHex || 0x8cc7d9);
    var tubeMat = new THREE.MeshBasicMaterial({ color: baseCol.clone() });
    var tube = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 0.14), tubeMat);
    tube.position.set(x, y - 0.05, z);
    scene.add(tube);
    var baseInt = (intensity || 0.24) * 0.72; // 压暗基础照明同时保留清晰冷光反射层次
    var light = new THREE.PointLight(colorHex || 0x8cc7d9, baseInt, distance || 7.6, 1.9);
    light.position.set(x, y - 0.32, z);
    scene.add(light);

    // 柔和雾化体积光晕（模拟潮湿化工车间空气中灯管散射丁达尔氛围，绝无生硬几何边）
    var hazeSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: Sector7.Textures3D.lightBeamHaze(),
      color: baseCol,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    hazeSprite.position.set(x, y - 0.52, z);
    hazeSprite.scale.set(2.4, 1.45, 1);
    scene.add(hazeSprite);

    if (shouldFlicker !== false) {
      dyn.flickerLights.push({
        light: light,
        tubeMat: tubeMat,
        baseCol: baseCol,
        baseInt: baseInt,
        timer: 1.5 + Math.random() * 5.0,
        stutterLeft: 0,
        seed: Math.random() * 100
      });
    }
    return light;
  }

  // 写实 Ex 防爆半球罩旋转红光警灯（半球玻璃罩 + 金属护网 + 内部旋转抛物反光镜 + 真实 SpotLight 扫墙红光 + 柔和光学散射辉光，杜绝生硬圆柱/圆锥！）
  function addRotatingRedBeacon(x, y, z, speed) {
    var T = Sector7.Textures3D;
    var pivot = new THREE.Group();
    pivot.position.set(x, y, z);

    var castMetal = new THREE.MeshStandardMaterial({ color: 0x1a2228, metalness: 0.78, roughness: 0.36 });
    var cageMat = new THREE.MeshStandardMaterial({ color: 0x10161b, metalness: 0.85, roughness: 0.3 });

    // 贴顶铸铁法兰底座
    var flange = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.032, 16), castMetal);
    flange.position.y = -0.012;
    pivot.add(flange);
    var collar = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.105, 0.028, 16), castMetal);
    collar.position.y = -0.04;
    pivot.add(collar);

    // 真实弧面吹制红色半球玻璃罩（不再是生硬圆柱体！）
    var glassDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 22, 14, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({
        color: 0xd41c1c,
        emissive: 0xe61c1c,
        emissiveIntensity: 1.05,
        roughness: 0.1,
        metalness: 0.08,
        transparent: true,
        opacity: 0.72
      })
    );
    glassDome.position.y = -0.048;
    pivot.add(glassDome);

    // Ex 防爆金属细铁丝防护罩笼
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

    // 内部旋转金属抛物面反光碗 + 炽热卤素灯芯
    var spinner = new THREE.Group();
    spinner.position.y = -0.082;
    var filament = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe8dc })
    );
    spinner.add(filament);
    var reflector = new THREE.Mesh(
      new THREE.SphereGeometry(0.064, 14, 10, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.18, Math.PI * 0.64),
      new THREE.MeshStandardMaterial({ color: 0xeaf4fa, metalness: 0.96, roughness: 0.08, side: THREE.DoubleSide })
    );
    spinner.add(reflector);
    pivot.add(spinner);

    // 柔软空气光学红光散射晕（无任何几何体边缘！）
    var haloMat = new THREE.SpriteMaterial({
      map: T.redBeaconHalo(),
      color: 0xff3b30,
      transparent: true,
      opacity: 0.66,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var haloSprite = new THREE.Sprite(haloMat);
    haloSprite.position.y = -0.092;
    haloSprite.scale.set(1.85, 1.85, 1);
    pivot.add(haloSprite);

    scene.add(pivot);

    // 真实旋转 SpotLight：柔和羽化边缘 (penumbra 0.92) 将真实暗红光束扫过四周混凝土墙、反应釜与管线！
    var spot = new THREE.SpotLight(0xff1c1c, 4.8, 18.0, Math.PI / 2.6, 0.92, 1.48);
    spot.position.set(x, y - 0.16, z);
    var spotTarget = new THREE.Object3D();
    spotTarget.position.set(x + 5.0, y - 2.2, z);
    scene.add(spot);
    scene.add(spotTarget);
    spot.target = spotTarget;

    // 局部天花板近场红晕补光
    var fillLight = new THREE.PointLight(0xe61c1c, 1.05, 6.2, 1.9);
    fillLight.position.set(x, y - 0.22, z);
    scene.add(fillLight);

    dyn.redSpinners.push({
      spinner: spinner,
      spot: spot,
      spotTarget: spotTarget,
      fillLight: fillLight,
      halo: haloSprite,
      domeMat: glassDome.material,
      origin: new THREE.Vector3(x, y, z),
      angle: Math.random() * Math.PI * 2,
      speed: speed || 2.3
    });
    return pivot;
  }

  function buildPartitionWallWithDoor(zPos, width, height, wallMat, hazardMat, doorId, doorLabel, roomId) {
    var halfW = width / 2;
    var doorHalf = 1.45;
    var doorH = 2.85;
    var sideW = halfW - doorHalf;

    if (sideW > 0.05) {
      scene.add(makeBox(sideW, height, 0.42, wallMat, -(doorHalf + sideW / 2), height / 2, zPos, false, true));
      scene.add(makeBox(sideW, height, 0.42, wallMat, (doorHalf + sideW / 2), height / 2, zPos, false, true));
    }
    var topH = height - doorH;
    if (topH > 0.05) {
      scene.add(makeBox(doorHalf * 2, topH, 0.42, wallMat, 0, doorH + topH / 2, zPos, false, true));
    }

    var T = Sector7.Textures3D;
    var frameMat = makePbrMat(T.hazardStripeSet(3, 1), { roughness: 0.62, metalness: 0.28, normalScale: 1.0 });
    scene.add(makeBox(0.2, doorH, 0.5, frameMat, -doorHalf, doorH / 2, zPos, true, true));
    scene.add(makeBox(0.2, doorH, 0.5, frameMat, doorHalf, doorH / 2, zPos, true, true));
    scene.add(makeBox(doorHalf * 2 + 0.4, 0.2, 0.5, frameMat, 0, doorH + 0.1, zPos, true, true));

    // 门楣上方发光绿色「安全出口 EXIT」灯箱
    var exitBox = makeBox(1.05, 0.34, 0.14, new THREE.MeshStandardMaterial({ color: 0x0b261b, metalness: 0.5 }), -2.35, doorH + 0.26, zPos + 0.26);
    scene.add(exitBox);
    var exitFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.28),
      new THREE.MeshBasicMaterial({ map: T.exitSign() })
    );
    exitFace.position.set(-2.35, doorH + 0.26, zPos + 0.34);
    scene.add(exitFace);

    var doorMat = makePbrMat(T.paintedSteelSet('#202e38', 1, 2), { metalness: 0.68, roughness: 0.52, normalScale: 1.25, envMapIntensity: 1.35 });
    var panelMat = makePbrMat(T.paintedSteelSet('#141e26', 1, 1), { metalness: 0.62, roughness: 0.58, normalScale: 1.15 });
    var barMat = makePbrMat(T.brushedStainlessSet(2, 1), { metalness: 0.88, roughness: 0.28, normalScale: 0.9, envMapIntensity: 1.5 });

    var doorGroup = new THREE.Group();
    doorGroup.position.set(0, 0, zPos);

    var leftLeaf = new THREE.Group();
    leftLeaf.add(makeBox(doorHalf, doorH, 0.18, doorMat, -doorHalf / 2, doorH / 2, 0, true, true));
    leftLeaf.add(makeBox(doorHalf * 0.74, 0.92, 0.21, panelMat, -doorHalf / 2, 2.05, 0, false, true));
    leftLeaf.add(makeBox(doorHalf * 0.74, 0.62, 0.21, panelMat, -doorHalf / 2, 0.78, 0, false, true));
    leftLeaf.add(makeBox(doorHalf * 0.86, 0.08, 0.26, barMat, -doorHalf / 2, 1.46, 0, true, true));
    leftLeaf.add(makeBox(doorHalf * 0.86, 0.06, 0.26, barMat, -doorHalf / 2, 1.24, 0, true, true));
    leftLeaf.add(makeBox(doorHalf * 0.88, 0.24, 0.2, frameMat, -doorHalf / 2, 0.2, 0, false, true));

    var rightLeaf = new THREE.Group();
    rightLeaf.add(makeBox(doorHalf, doorH, 0.18, doorMat, doorHalf / 2, doorH / 2, 0, true, true));
    rightLeaf.add(makeBox(doorHalf * 0.74, 0.92, 0.21, panelMat, doorHalf / 2, 2.05, 0, false, true));
    rightLeaf.add(makeBox(doorHalf * 0.74, 0.62, 0.21, panelMat, doorHalf / 2, 0.78, 0, false, true));
    rightLeaf.add(makeBox(doorHalf * 0.86, 0.08, 0.26, barMat, doorHalf / 2, 1.46, 0, true, true));
    rightLeaf.add(makeBox(doorHalf * 0.86, 0.06, 0.26, barMat, doorHalf / 2, 1.24, 0, true, true));
    rightLeaf.add(makeBox(doorHalf * 0.88, 0.24, 0.2, frameMat, doorHalf / 2, 0.2, 0, false, true));

    doorGroup.add(leftLeaf);
    doorGroup.add(rightLeaf);
    scene.add(doorGroup);

    tagInteractable(doorGroup, doorId, doorLabel, roomId, new THREE.Vector3(0, 2.52, zPos + 0.35));

    // 门楣写实壁挂半球防爆状态警示灯（替代生硬圆柱体 + 柔和光学辉光）
    var bulkGroup = new THREE.Group();
    bulkGroup.position.set(0, doorH + 0.34, zPos + 0.24);
    var bulkMetal = new THREE.MeshStandardMaterial({ color: 0x1a2228, metalness: 0.78, roughness: 0.36 });
    var bulkFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.04, 16), bulkMetal);
    bulkFlange.rotation.x = Math.PI / 2;
    bulkGroup.add(bulkFlange);

    var beaconMat = new THREE.MeshStandardMaterial({
      color: 0xe03b3b,
      emissive: 0xe03b3b,
      emissiveIntensity: 1.45,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.84
    });
    var beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.082, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      beaconMat
    );
    beacon.rotation.x = Math.PI / 2;
    beacon.position.z = 0.015;
    bulkGroup.add(beacon);

    // 细防爆金属防护弓架（沿 +Z 罩住半球玻璃罩）
    for (var bg = 0; bg < 2; bg++) {
      var bArc = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.005, 6, 16, Math.PI), bulkMetal);
      bArc.rotation.x = Math.PI / 2;
      bArc.rotation.z = (bg * Math.PI) / 2;
      bArc.position.z = 0.015;
      bulkGroup.add(bArc);
    }

    var haloSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: Sector7.Textures3D.softGlowSprite(),
      color: 0xe03b3b,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    haloSprite.position.z = 0.095;
    haloSprite.scale.set(0.76, 0.76, 1);
    bulkGroup.add(haloSprite);
    scene.add(bulkGroup);

    var bLight = new THREE.PointLight(0xe03b3b, 0.82, 6.0, 2.0);
    bLight.position.set(0, doorH + 0.35, zPos + 0.72);
    scene.add(bLight);

    return { left: leftLeaf, right: rightLeaf, beacon: beacon, light: bLight, halo: haloSprite };
  }

  /* ------------------------------------------------------------------------
     构建 ROOM 1：中控值班室 (z: +4.5 .. -5.5, x: -5.5 .. +5.5)
     ------------------------------------------------------------------------ */
  function buildRoom1() {
    var T = Sector7.Textures3D;
    var wallMat = makePbrMat(T.concreteWallSet(3, 1), { normalScale: 1.25, roughness: 0.90, metalness: 0.08 });
    var floorMat = makePbrMat(T.concreteFloorSet(4, 4), { normalScale: 1.1, roughness: 0.72, metalness: 0.18, envMapIntensity: 1.3 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(4, 4), { normalScale: 1.3, roughness: 0.86, metalness: 0.22 });
    var hazard = T.hazardStripe(3, 1);

    scene.add(makeBox(11, 0.2, 10, floorMat, 0, -0.1, -0.5, false, true));
    scene.add(makeBox(11, 0.2, 10, ceilMat, 0, 3.9, -0.5, false, false));
    scene.add(makeBox(11, 4.0, 0.35, wallMat, 0, 1.9, 4.65, false, true));
    scene.add(makeBox(0.35, 4.0, 10, wallMat, -5.65, 1.9, -0.5, false, true));
    scene.add(makeBox(0.35, 4.0, 10, wallMat, 5.65, 1.9, -0.5, false, true));

    addIndustrialFraming(5.5, 3.5, -4.5, 3.85, 4.0);
    addWallStencil('ZONE-01', 'SECTOR-07 中控值班室', 5.44, 2.55, -0.6, -Math.PI / 2);

    addCeilingLight(0, 3.74, 1.2, 0x8cc7d9, 0.26, 7.0, true);
    addCeilingLight(0, 3.74, -3.1, 0x8cc7d9, 0.22, 6.6, true);
    addRotatingRedBeacon(3.6, 3.78, -3.6, 2.1);

    // 真实环境微细节：中控椅 + 墙面紧急急停蘑菇按钮与对讲机盒
    var chairMat = new THREE.MeshStandardMaterial({ color: 0x161f26, roughness: 0.72, metalness: 0.25 });
    var chair = new THREE.Group();
    chair.position.set(1.35, 0, 1.05);
    chair.rotation.y = -0.55;
    chair.add(makeBox(0.54, 0.08, 0.54, chairMat, 0, 0.5, 0, true, true));
    chair.add(makeBox(0.52, 0.58, 0.08, chairMat, 0, 0.82, 0.24, true, true));
    var chairLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.48, 10), chairMat);
    chairLeg.position.y = 0.24;
    chair.add(chairLeg);
    scene.add(chair);

    // 墙面急停开关箱（右侧墙）
    scene.add(makeBox(0.14, 0.32, 0.24, new THREE.MeshStandardMaterial({ color: 0xd9a404 }), 5.42, 1.35, 1.6));
    var estopBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x6b0f0f }));
    estopBtn.rotation.z = Math.PI / 2;
    estopBtn.position.set(5.33, 1.35, 1.6);
    scene.add(estopBtn);

    // 1. 左侧中空高精度玻璃门 PPE 应急装备柜 (r1_ppe)
    var ppeGroup = new THREE.Group();
    ppeGroup.position.set(-4.92, 0, -0.3);
    var cabMat = makePbrMat(T.paintedSteelSet('#202f3a', 1, 2), { metalness: 0.65, roughness: 0.48, normalScale: 1.15 });
    var cabInnerMat = makePbrMat(T.paintedSteelSet('#0f1920', 1, 1), { metalness: 0.45, roughness: 0.72, normalScale: 0.9 });
    var yelMat = makePbrMat(T.paintedSteelSet('#c9960a', 2, 1), { metalness: 0.38, roughness: 0.52, normalScale: 1.0 });
    var glassMat = new THREE.MeshStandardMaterial({ color: 0x6ec7de, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.25 });

    ppeGroup.add(makeBox(0.12, 2.36, 2.02, cabInnerMat, -0.46, 1.18, 0, false, true));
    ppeGroup.add(makeBox(0.92, 2.36, 0.1, cabMat, -0.06, 1.18, -0.98, true, true));
    ppeGroup.add(makeBox(0.92, 2.36, 0.1, cabMat, -0.06, 1.18, 0.98, true, true));
    ppeGroup.add(makeBox(0.96, 0.12, 2.1, yelMat, -0.05, 2.38, 0, true, true));
    ppeGroup.add(makeBox(0.96, 0.1, 2.1, yelMat, -0.05, 0.05, 0, false, true));
    ppeGroup.add(makeBox(0.76, 0.05, 1.88, cabMat, -0.05, 0.96, 0, false, true));
    ppeGroup.add(makeBox(0.04, 2.16, 0.05, yelMat, 0.39, 1.2, 0, false, false));
    ppeGroup.add(makeBox(0.03, 2.14, 1.86, glassMat, 0.37, 1.2, 0, false, false));

    var tankGoodMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.42, roughness: 0.28 });
    var tankOldMat = new THREE.MeshStandardMaterial({ color: 0x8a6d1a, metalness: 0.3, roughness: 0.65 });
    var chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe7ef, metalness: 0.92, roughness: 0.14 });
    var maskMat = new THREE.MeshStandardMaterial({ color: 0x161f26, roughness: 0.48 });

    [{ z: -0.48, mat: tankOldMat }, { z: 0.18, mat: tankGoodMat }].forEach(function (tk) {
      var cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.82, 18), tk.mat);
      cyl.position.set(0.02, 1.44, tk.z);
      cyl.castShadow = true;
      ppeGroup.add(cyl);
      var dome = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 10), tk.mat);
      dome.position.set(0.02, 1.85, tk.z);
      ppeGroup.add(dome);
      var valve = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.048, 0.14, 10), chromeMat);
      valve.position.set(0.02, 2.0, tk.z);
      ppeGroup.add(valve);
      var mask = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), maskMat);
      mask.scale.set(0.85, 1.1, 0.9);
      mask.position.set(0.08, 0.5, tk.z);
      ppeGroup.add(mask);
    });
    ppeGroup.add(makeBox(0.34, 0.22, 0.44, new THREE.MeshStandardMaterial({ color: 0xc2d4de }), 0.06, 0.5, 0.64, true, true));

    var cabGlow = new THREE.PointLight(0xf5c84c, 0.68, 3.4, 2.0);
    cabGlow.position.set(0.12, 2.1, 0);
    ppeGroup.add(cabGlow);

    addSign(ppeGroup, 'PPE 呼吸防护柜', 'SCBA / 28-30MPa', '#0a1820', '#f5a623', 1.4, 0.48, 0.42, 2.68, 0, Math.PI / 2);
    scene.add(ppeGroup);
    tagInteractable(ppeGroup, 'r1_ppe', 'PPE 装备柜', 'room1', new THREE.Vector3(-4.4, 1.65, -0.3));

    // 2. 中央工业控制台 + 4台 CRT 显示器 + SDS 活页夹 (r1_desk)
    var deskGroup = new THREE.Group();
    deskGroup.position.set(-0.35, 0, -0.65);
    var steelDark = makePbrMat(T.paintedSteelSet('#18252f', 2, 1), { metalness: 0.62, roughness: 0.50, normalScale: 1.2, envMapIntensity: 1.3 });
    var steelTop = makePbrMat(T.paintedSteelSet('#243542', 3, 1), { metalness: 0.58, roughness: 0.42, normalScale: 1.0, envMapIntensity: 1.35 });
    deskGroup.add(makeBox(0.95, 0.88, 1.42, steelDark, -1.45, 0.44, 0, true, true));
    deskGroup.add(makeBox(0.95, 0.88, 1.42, steelDark, 1.45, 0.44, 0, true, true));
    deskGroup.add(makeBox(1.95, 0.72, 0.22, steelDark, 0, 0.48, -0.52, true, true));
    deskGroup.add(makeBox(4.06, 0.08, 1.68, steelTop, 0, 0.9, 0, true, true));
    for (var sLed = 0; sLed < 4; sLed++) {
      deskGroup.add(makeBox(0.05, 0.03, 0.03, new THREE.MeshBasicMaterial({ color: sLed === 0 ? 0xe03b3b : 0x2ee59d }), 1.2 + sLed * 0.12, 0.72, 0.72));
    }
    var slope = makeBox(3.6, 0.14, 0.42, steelDark, 0, 1.0, 0.25, true, true);
    slope.rotation.x = 0.38;
    deskGroup.add(slope);
    for (var bi = 0; bi < 8; bi++) {
      var ledCol = bi % 3 === 0 ? 0xf5a623 : (bi % 3 === 1 ? 0x2ee59d : 0xe03b3b);
      deskGroup.add(makeBox(0.08, 0.04, 0.06, new THREE.MeshBasicMaterial({ color: ledCol }), -1.25 + bi * 0.26, 1.08, 0.26));
    }

    var crtModes = ['wave', 'radar', 'alarm', 'wave'];
    for (var i = 0; i < 4; i++) {
      var mx = -1.35 + i * 0.9;
      deskGroup.add(makeBox(0.76, 0.62, 0.52, steelDark, mx, 1.26, -0.25, true, true));
      var crtTex = T.crtScreen(crtModes[i]);
      var crtFace = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.48), new THREE.MeshBasicMaterial({ map: crtTex }));
      crtFace.position.set(mx, 1.27, 0.02);
      deskGroup.add(crtFace);
    }
    var binderMat = new THREE.MeshStandardMaterial({ color: 0xc7d6e0, roughness: 0.6 });
    var clipMat = new THREE.MeshStandardMaterial({ color: 0xc99606, roughness: 0.55 });
    deskGroup.add(makeBox(0.45, 0.07, 0.34, binderMat, 0.78, 0.98, 0.54, true, true));
    deskGroup.add(makeBox(0.36, 0.04, 0.28, clipMat, -0.45, 0.96, 0.56, true, true));
    deskGroup.add(makeBox(0.11, 0.36, 0.32, binderMat, 1.56, 1.12, 0.28, true, true));
    deskGroup.add(makeBox(0.11, 0.36, 0.32, new THREE.MeshStandardMaterial({ color: 0x768d9b }), 1.7, 1.12, 0.28, true, true));

    var deskGlow = new THREE.PointLight(0x2ee59d, 0.52, 4.6, 2.0);
    deskGlow.position.set(0, 1.42, 0.65);
    deskGroup.add(deskGlow);

    scene.add(deskGroup);
    tagInteractable(deskGroup, 'r1_desk', '中控日志 / SDS', 'room1', new THREE.Vector3(-1.35, 1.02, -0.15));

    // 3. 联锁终端 (r1_keypad)
    var kpGroup = new THREE.Group();
    kpGroup.position.set(2.35, 1.45, -5.26);
    kpGroup.add(makeBox(0.7, 0.92, 0.18, steelDark, 0, 0, 0, true, true));
    var kpScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.36), new THREE.MeshBasicMaterial({ map: T.crtScreen('alarm') }));
    kpScreen.position.set(0, 0.18, 0.1);
    kpGroup.add(kpScreen);
    dyn.keypadLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshBasicMaterial({ color: 0xe03b3b }));
    dyn.keypadLed.position.set(0.22, -0.22, 0.1);
    kpGroup.add(dyn.keypadLed);
    addSign(kpGroup, '安全联锁终端', 'GHS / SDS 核验', '#09141b', '#4fd1c5', 0.96, 0.34, 0, 0.7, 0.03, 0);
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
    var wallMat = makePbrMat(T.concreteWallSet(4, 1), { normalScale: 1.3, roughness: 0.88, metalness: 0.1 });
    var grateMat = makePbrMat(T.metalGrateSet(7, 8), { normalScale: 1.4, roughness: 0.46, metalness: 0.72, envMapIntensity: 1.5 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(5, 5), { normalScale: 1.3, roughness: 0.85, metalness: 0.24 });
    var hazard = T.hazardStripe(3, 1);

    scene.add(makeBox(13, 0.2, 14, grateMat, 0, -0.1, -12.5, false, true));
    scene.add(makeBox(13, 0.2, 14, ceilMat, 0, 4.7, -12.5, false, false));
    scene.add(makeBox(0.35, 4.8, 14, wallMat, -6.65, 2.3, -12.5, false, true));
    scene.add(makeBox(0.35, 4.8, 14, wallMat, 6.65, 2.3, -12.5, false, true));

    addIndustrialFraming(6.5, -7.0, -18.5, 4.65, 3.8);
    addWallStencil('ZONE-02', '反应釜合成与配电区', -6.44, 3.1, -15.2, Math.PI / 2);

    // 高架检修钢走道与黄色护栏（右侧高空工业细节！）
    var catwalkMat = makePbrMat(T.rustedBeamSet(2, 6), { metalness: 0.74, roughness: 0.52, normalScale: 1.25 });
    var railYel = makePbrMat(T.paintedSteelSet('#d9a404', 2, 1), { metalness: 0.42, roughness: 0.46, normalScale: 0.9 });
    scene.add(makeBox(1.4, 0.12, 11.5, catwalkMat, 5.75, 2.75, -12.5, true, true));
    scene.add(makeBox(0.06, 0.06, 11.5, railYel, 5.08, 3.65, -12.5));
    scene.add(makeBox(0.06, 0.06, 11.5, railYel, 5.08, 3.22, -12.5));
    for (var cp = -18; cp <= -7; cp += 2.2) {
      scene.add(makeBox(0.06, 0.96, 0.06, railYel, 5.08, 3.23, cp));
    }

    addCeilingLight(-3.0, 4.54, -9.2, 0x89c7db, 0.28, 7.8, true);
    addCeilingLight(3.0, 4.54, -10.5, 0x89c7db, 0.30, 8.2, true);
    addCeilingLight(0, 4.54, -16.5, 0x89c7db, 0.26, 7.6, true);
    addRotatingRedBeacon(-4.0, 4.58, -15.4, 2.3);

    // 1. 灭火器材架与消火栓箱 (r2_extinguishers)
    var rackGroup = new THREE.Group();
    rackGroup.position.set(-6.12, 0, -9.8);
    var redBoard = makePbrMat(T.paintedSteelSet('#7d1818', 2, 1), { roughness: 0.5, metalness: 0.36, normalScale: 1.1 });
    var redBody = new THREE.MeshStandardMaterial({ color: 0xb82222, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.4 });
    var chrome = new THREE.MeshStandardMaterial({ color: 0xe2eef5, metalness: 0.94, roughness: 0.12 });
    var rubber = new THREE.MeshStandardMaterial({ color: 0x161c21, roughness: 0.8 });

    rackGroup.add(makeBox(0.14, 1.58, 2.45, redBoard, -0.2, 1.2, 0, true, true));
    for (var k = 0; k < 3; k++) {
      var ez = -0.75 + k * 0.65;
      var cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.68, 18), redBody);
      cyl.position.set(0.05, 0.85, ez);
      cyl.castShadow = true;
      rackGroup.add(cyl);
      var shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), redBody);
      shoulder.position.set(0.05, 1.19, ez);
      rackGroup.add(shoulder);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.052, 0.12, 10), chrome);
      cap.position.set(0.05, 1.32, ez);
      rackGroup.add(cap);
      if (k === 1) {
        var horn = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.3, 14), chrome);
        horn.rotation.z = -Math.PI / 3;
        horn.position.set(0.24, 1.28, ez);
        rackGroup.add(horn);
      } else {
        var hose = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.45, 8), rubber);
        hose.position.set(0.17, 0.96, ez);
        rackGroup.add(hose);
      }
    }
    rackGroup.add(makeBox(0.34, 0.9, 0.74, redBoard, -0.08, 1.1, 1.62, true, true));
    addSign(rackGroup, '消防器材检视架', 'E类火灾慎选介质', '#240b0b', '#ff6b6b', 1.65, 0.5, 0.02, 2.32, 0.2, Math.PI / 2);
    scene.add(rackGroup);
    tagInteractable(rackGroup, 'r2_extinguishers', '灭火器材架', 'room2', new THREE.Vector3(-5.7, 1.35, -9.8));

    // 2. 起火 380V 带电配电柜（含铆钉烤漆柜体 + 敞开柜内铜母排与断路器立体细节）(r2_fire)
    var breakerGroup = new THREE.Group();
    breakerGroup.position.set(-3.2, 0, -13.1);
    var darkMetal = makePbrMat(T.paintedSteelSet('#212f39', 2, 2), { metalness: 0.72, roughness: 0.48, normalScale: 1.25, envMapIntensity: 1.4 });
    breakerGroup.add(makeBox(2.04, 2.58, 1.08, darkMetal, 0, 1.29, 0, true, true));
    breakerGroup.add(makeBox(1.8, 0.16, 0.85, darkMetal, 0, 2.66, 0, true, true));
    // 柜内可见 3 相高压铜母排与黑色断路器开关，火光照射下极具真实工业立体感！
    var busbarCopper = new THREE.MeshStandardMaterial({ color: 0xd9843b, metalness: 0.92, roughness: 0.22 });
    for (var bb = 0; bb < 3; bb++) {
      breakerGroup.add(makeBox(0.055, 1.45, 0.04, busbarCopper, -0.05 + bb * 0.18, 1.42, 0.55));
    }
    for (var lv = 0; lv < 5; lv++) {
      breakerGroup.add(makeBox(0.65, 0.035, 0.04, new THREE.MeshStandardMaterial({ color: 0x0d1317 }), -0.52, 0.45 + lv * 0.08, 0.56));
    }
    var openDoor = makeBox(0.96, 2.38, 0.08, darkMetal, 0.86, 1.25, 0.86, true, true);
    openDoor.rotation.y = -0.68;
    breakerGroup.add(openDoor);
    addSign(breakerGroup, '380V 带电配电柜', 'E CLASS HAZARD', '#240f06', '#f5a623', 1.45, 0.46, 0, 2.94, 0.52, 0);

    // 四层写实电气火灾系统：炽热电弧内核 + 68层翻涌有机火舌 + 85颗重力电弧火花 + 36团上升黑烟
    var fireGroup = new THREE.Group();
    fireGroup.position.set(0.12, 0.92, 0.56);

    // A. 配电柜内部炽热白橘色短路核心
    var coreGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.92 })
    );
    coreGlow.scale.set(1.2, 1.6, 0.65);
    coreGlow.position.set(0, 0.2, -0.05);
    fireGroup.add(coreGlow);

    // B. 68 团动态翻涌有机火舌（T.flameSprite + AdditiveBlending）
    var flameCount = 68;
    var flameGeo = new THREE.BufferGeometry();
    var flPos = new Float32Array(flameCount * 3);
    var flData = [];
    for (var fi = 0; fi < flameCount; fi++) {
      var life = Math.random();
      flPos[fi * 3] = (Math.random() - 0.5) * 0.52;
      flPos[fi * 3 + 1] = life * 1.25;
      flPos[fi * 3 + 2] = (Math.random() - 0.5) * 0.28;
      flData.push({
        life: life,
        speed: 0.9 + Math.random() * 1.15,
        swirl: Math.random() * Math.PI * 2,
        amp: 0.08 + Math.random() * 0.16,
        ox: (Math.random() - 0.5) * 0.44
      });
    }
    flameGeo.setAttribute('position', new THREE.BufferAttribute(flPos, 3));
    dyn.flamePoints = new THREE.Points(flameGeo, new THREE.PointsMaterial({
      color: 0xffa640,
      size: 0.72,
      map: T.flameSprite(),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    dyn.flameData = flData;
    fireGroup.add(dyn.flamePoints);

    // C. 85 颗受重力抛物线溅射的炽热电弧火花
    var sparkCount = 85;
    var sparkGeo = new THREE.BufferGeometry();
    var sPos = new Float32Array(sparkCount * 3);
    var sVel = [];
    for (var si = 0; si < sparkCount; si++) {
      sPos[si * 3] = (Math.random() - 0.5) * 0.4;
      sPos[si * 3 + 1] = Math.random() * 0.8;
      sPos[si * 3 + 2] = Math.random() * 0.3;
      sVel.push({
        vx: (Math.random() - 0.5) * 1.6,
        vy: 1.2 + Math.random() * 2.1,
        vz: 0.45 + Math.random() * 1.4
      });
    }
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    dyn.sparkPoints = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
      color: 0xffd275, size: 0.14, map: T.softParticle(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    dyn.sparkVel = sVel;
    fireGroup.add(dyn.sparkPoints);

    // D. 36 团从火苗上方翻涌升腾的工业浓黑烟雾
    var smokeCount = 36;
    var smokeGeo = new THREE.BufferGeometry();
    var smPos = new Float32Array(smokeCount * 3);
    var smData = [];
    for (var smi = 0; smi < smokeCount; smi++) {
      var sml = Math.random();
      smPos[smi * 3] = (Math.random() - 0.5) * 0.65;
      smPos[smi * 3 + 1] = 0.85 + sml * 2.4;
      smPos[smi * 3 + 2] = (Math.random() - 0.5) * 0.45;
      smData.push({ life: sml, speed: 0.28 + Math.random() * 0.25, phase: Math.random() * Math.PI * 2 });
    }
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smPos, 3));
    dyn.smokePoints = new THREE.Points(smokeGeo, new THREE.PointsMaterial({
      color: 0x2a3238, size: 1.35, map: T.smokeSprite(), transparent: true, opacity: 0.52, depthWrite: false
    }));
    dyn.smokeData = smData;
    fireGroup.add(dyn.smokePoints);

    dyn.fireLight = new THREE.PointLight(0xff6b1a, 3.1, 13.5, 1.65);
    dyn.fireLight.position.set(0.15, 0.55, 0.78);
    dyn.fireLight.castShadow = true;
    dyn.fireLight.shadow.mapSize.width = 512;
    dyn.fireLight.shadow.mapSize.height = 512;
    dyn.fireLight.shadow.bias = -0.0015;
    fireGroup.add(dyn.fireLight);
    dyn.fireGroup = fireGroup;
    breakerGroup.add(fireGroup);
    scene.add(breakerGroup);
    tagInteractable(breakerGroup, 'r2_fire', '起火配电柜', 'room2', new THREE.Vector3(-3.2, 1.65, -12.4));

    // 3. 高精 316L 拉丝焊缝不锈钢反应釜 + 底部接液盘 + 烤漆 LOTO 隔离箱 (r2_loto)
    var reactorGroup = new THREE.Group();
    reactorGroup.position.set(2.6, 0, -13.0);
    var steelShiny = makePbrMat(T.brushedStainlessSet(3, 2), { metalness: 0.90, roughness: 0.34, normalScale: 1.15, envMapIntensity: 1.65 });
    var yellowMat = makePbrMat(T.paintedSteelSet('#d9a408', 1, 1), { metalness: 0.40, roughness: 0.46, normalScale: 1.1, envMapIntensity: 1.25 });

    // 底部防漏接液盘
    reactorGroup.add(makeBox(3.1, 0.08, 3.1, darkMetal, 0, 0.04, 0, false, true));

    var body = new THREE.Mesh(new THREE.CylinderGeometry(1.34, 1.34, 2.65, 32), steelShiny);
    body.position.y = 1.95;
    body.castShadow = true;
    body.receiveShadow = true;
    reactorGroup.add(body);
    var dome = new THREE.Mesh(new THREE.SphereGeometry(1.34, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), steelShiny);
    dome.position.y = 3.27;
    dome.castShadow = true;
    reactorGroup.add(dome);

    [1.05, 2.85].forEach(function (ry) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.055, 10, 32), steelShiny);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      reactorGroup.add(ring);
    });
    var motor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.72, 18), darkMetal);
    motor.position.y = 4.55;
    reactorGroup.add(motor);

    var dialMesh = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ map: T.pressureDial() }));
    dialMesh.position.set(0, 2.45, 1.39);
    reactorGroup.add(dialMesh);

    for (var li = 0; li < 4; li++) {
      var ang = (li * Math.PI) / 2 + Math.PI / 4;
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.82, 12), steelShiny);
      leg.position.set(Math.cos(ang) * 1.02, 0.41, Math.sin(ang) * 1.02);
      leg.castShadow = true;
      reactorGroup.add(leg);
    }
    reactorGroup.add(makeBox(0.05, 3.3, 0.05, yellowMat, 1.48, 1.65, 0.25, true, true));
    reactorGroup.add(makeBox(0.05, 3.3, 0.05, yellowMat, 1.48, 1.65, -0.25, true, true));
    for (var rung = 0; rung < 9; rung++) {
      reactorGroup.add(makeBox(0.04, 0.04, 0.5, yellowMat, 1.48, 0.4 + rung * 0.34, 0));
    }

    var wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 1.58, 1.44);
    wheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.048, 12, 24), yellowMat));
    wheelGroup.add(makeBox(0.72, 0.05, 0.05, yellowMat, 0, 0, 0));
    wheelGroup.add(makeBox(0.05, 0.72, 0.05, yellowMat, 0, 0, 0));
    dyn.lotoWheel = wheelGroup;
    reactorGroup.add(wheelGroup);

    reactorGroup.add(makeBox(0.64, 0.86, 0.36, yellowMat, -1.65, 1.42, 0.72, true, true));
    reactorGroup.add(makeBox(0.08, 1.4, 0.08, steelShiny, -1.65, 0.7, 0.72, true, true));
    dyn.lotoLed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), new THREE.MeshBasicMaterial({ color: 0xe03b3b }));
    dyn.lotoLed.position.set(-1.65, 1.72, 0.93);
    reactorGroup.add(dyn.lotoLed);

    dyn.lotoPadlock = makeBox(0.16, 0.2, 0.1, new THREE.MeshStandardMaterial({ color: 0xe03b3b }), -1.65, 1.28, 0.95, true, false);
    dyn.lotoPadlock.visible = false;
    reactorGroup.add(dyn.lotoPadlock);

    addSign(reactorGroup, '反应釜 LOTO 隔离箱', 'GB/T 33579-2017', '#1e1603', '#eab308', 1.52, 0.48, -1.65, 2.2, 0.93, 0);
    scene.add(reactorGroup);
    tagInteractable(reactorGroup, 'r2_loto', 'LOTO 隔离箱', 'room2', new THREE.Vector3(1.4, 1.65, -11.9));

    // 4. 巡检工作台 (r2_bench)
    var benchGroup = new THREE.Group();
    benchGroup.position.set(4.85, 0, -15.6);
    benchGroup.add(makeBox(1.52, 0.08, 0.96, steelShiny, 0, 0.92, 0, true, true));
    benchGroup.add(makeBox(1.4, 0.88, 0.85, darkMetal, 0, 0.44, 0, true, true));
    dyn.benchMeter = makeBox(0.24, 0.1, 0.36, yellowMat, -0.22, 1.01, 0.08, true, true);
    benchGroup.add(dyn.benchMeter);
    benchGroup.add(makeBox(0.36, 0.05, 0.28, new THREE.MeshStandardMaterial({ color: 0xe6f0f5 }), 0.32, 0.99, 0.05, true, true));
    addSign(benchGroup, '巡检台：检测仪/SOP', '四合一气体监测', '#0a1820', '#4fd1c5', 1.32, 0.42, 0, 1.48, -0.42, 0);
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
    var wallMat = makePbrMat(T.concreteWallSet(4, 1), { normalScale: 1.25, roughness: 0.9, metalness: 0.08 });
    var floorMat = makePbrMat(T.concreteFloorSet(5, 5), { normalScale: 1.1, roughness: 0.70, metalness: 0.2, envMapIntensity: 1.3 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(5, 5), { normalScale: 1.3, roughness: 0.86, metalness: 0.22 });
    var hazard = T.hazardStripe(3, 1);
    var hazardMat = makePbrMat(T.hazardStripeSet(3, 1), { roughness: 0.62, metalness: 0.28, normalScale: 1.0 });
    var orangeBeam = makePbrMat(T.paintedSteelSet('#b83e0e', 2, 1), { metalness: 0.52, roughness: 0.48, normalScale: 1.15 });
    var darkSteel = makePbrMat(T.rustedBeamSet(1, 2), { metalness: 0.74, roughness: 0.48, normalScale: 1.2, envMapIntensity: 1.35 });

    scene.add(makeBox(13, 0.2, 14, floorMat, 0, -0.1, -26.5, false, true));
    scene.add(makeBox(13, 0.2, 14, ceilMat, 0, 4.5, -26.5, false, false));
    scene.add(makeBox(0.35, 4.6, 14, wallMat, -6.65, 2.2, -26.5, false, true));
    scene.add(makeBox(0.35, 4.6, 14, wallMat, 6.65, 2.2, -26.5, false, true));

    // 中央黄色叉车通行通道标线
    var lineYel = new THREE.MeshBasicMaterial({ color: 0xb88b12, transparent: true, opacity: 0.5 });
    scene.add(makeBox(0.08, 0.01, 13.0, lineYel, -1.65, 0.006, -26.5, false, false));
    scene.add(makeBox(0.08, 0.01, 13.0, lineYel, 1.65, 0.006, -26.5, false, false));

    addIndustrialFraming(6.5, -21.0, -32.5, 4.45, 3.8);
    addWallStencil('ZONE-03 Ex', '危化品分储与防爆库房', 6.44, 2.85, -29.2, -Math.PI / 2);

    // 偏暗琥珀/冷白防爆灯，突显防爆危化库压迫感
    addCeilingLight(-2.6, 4.34, -23.5, 0xd4b678, 0.26, 7.6, true);
    addCeilingLight(2.6, 4.34, -25.0, 0x89c7db, 0.24, 7.4, true);
    addCeilingLight(0, 4.34, -30.5, 0xd4b678, 0.24, 7.4, true);
    addRotatingRedBeacon(5.0, 4.32, -31.8, 2.5);

    // 1. 左侧重型 3 层危化品货架 + 带 GHS 标签的 3D 危化品桶 (rh_rack)
    var rackGroup = new THREE.Group();
    rackGroup.position.set(-5.35, 0, -24.8);
    // 4 根深钢立柱 + 3 层橙色横梁层板
    [[-0.65, -2.2], [0.65, -2.2], [-0.65, 2.2], [0.65, 2.2]].forEach(function (pt) {
      rackGroup.add(makeBox(0.12, 3.6, 0.12, darkSteel, pt[0], 1.8, pt[1], true, true));
    });
    [0.2, 1.45, 2.7].forEach(function (ly) {
      rackGroup.add(makeBox(1.38, 0.1, 4.5, orangeBeam, 0, ly, 0, true, true));
    });

    // 真实 GHS 警示标签化工钢桶（浓硫酸 / 丙酮 / 氢氧化钠 / 过氧化氢）
    var drumConfigs = [
      { title: '浓硫酸', f: 'H2SO4 98%', col: '#dc2626', sym: '⚗', y: 0.7, z: -1.45 },
      { title: '丙酮溶剂', f: 'C3H6O Ex', col: '#ea580c', sym: '🔥', y: 0.7, z: -0.35 },
      { title: '氢氧化钠', f: 'NaOH 强碱', col: '#2563eb', sym: '⚠', y: 0.7, z: 0.8 },
      { title: '金属钠', f: 'Na 遇水燃', col: '#ca8a04', sym: '⚡', y: 1.95, z: -1.2 },
      { title: '过氧化氢', f: 'H2O2 氧化', col: '#9333ea', sym: '⭕', y: 1.95, z: 0.3 }
    ];
    drumConfigs.forEach(function (dc) {
      var dTex = T.drumLabel(dc.title, dc.f, dc.col, dc.sym);
      var dMat = new THREE.MeshStandardMaterial({ map: dTex, roughness: 0.42, metalness: 0.45 });
      var drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 20), dMat);
      drum.position.set(0.05, dc.y, dc.z);
      drum.rotation.y = Math.PI / 2;
      drum.castShadow = true;
      drum.receiveShadow = true;
      rackGroup.add(drum);
    });

    // 货架上方白色 HDPE 试剂桶群
    var hdpeMat = new THREE.MeshStandardMaterial({ color: 0xdce7ee, roughness: 0.38 });
    for (var jc = -1.6; jc <= 1.6; jc += 0.8) {
      rackGroup.add(makeBox(0.32, 0.46, 0.28, hdpeMat, 0.1, 2.98, jc, true, true));
    }

    addSign(rackGroup, '危化品配伍分储货架', 'GB 15603-2022 禁混存', '#211404', '#f5a623', 1.85, 0.54, 0.72, 3.35, 0, Math.PI / 2);
    scene.add(rackGroup);
    tagInteractable(rackGroup, 'rh_rack', '危化品分储架', 'room_hazmat', new THREE.Vector3(-4.5, 1.7, -24.8));

    // 2. 中左地面围堰：金属钠渗漏桶 + 干砂箱 + 3D干砂覆盖堆 (rh_spill)
    var spillGroup = new THREE.Group();
    spillGroup.position.set(-2.5, 0, -28.6);
    // 凸起黄黑防泄漏围堰边沿
    spillGroup.add(makeBox(2.5, 0.18, 0.16, hazardMat, 0, 0.09, -1.15, true, true));
    spillGroup.add(makeBox(2.5, 0.18, 0.16, hazardMat, 0, 0.09, 1.15, true, true));
    spillGroup.add(makeBox(0.16, 0.18, 2.46, hazardMat, -1.25, 0.09, 0, true, true));
    spillGroup.add(makeBox(0.16, 0.18, 2.46, hazardMat, 1.25, 0.09, 0, true, true));

    // 倾斜渗漏的银灰金属钠铁桶
    var naTex = T.drumLabel('金属钠', 'Na 遇湿易燃', '#eab308', '🔥');
    var naDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.78, 18), new THREE.MeshStandardMaterial({ map: naTex, metalness: 0.65, roughness: 0.35 }));
    naDrum.rotation.z = 1.22;
    naDrum.position.set(-0.32, 0.34, 0.1);
    naDrum.castShadow = true;
    spillGroup.add(naDrum);

    // 围堰内渗漏矿物油与活性钠块微光
    var naPuddle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.74, 0.03, 20),
      new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0x854d0e, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.4 })
    );
    naPuddle.position.set(0.25, 0.03, 0);
    spillGroup.add(naPuddle);
    dyn.sodiumGlow = new THREE.PointLight(0xf59e0b, 0.75, 4.5, 2.0);
    dyn.sodiumGlow.position.set(0.25, 0.55, 0);
    spillGroup.add(dyn.sodiumGlow);

    // 旁侧黄色「消防干砂箱」
    var sandSet = T.drySandSet();
    var sandMat = new THREE.MeshStandardMaterial({ map: sandSet.map, bumpMap: sandSet.bumpMap, bumpScale: 0.06, roughness: 0.92 });
    spillGroup.add(makeBox(0.95, 0.68, 0.65, new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.5 }), -0.75, 0.34, -1.7, true, true));
    spillGroup.add(makeBox(0.84, 0.06, 0.54, sandMat, -0.75, 0.68, -1.7));

    // 覆盖后的 3D 金色干砂堆（处理完成后可见！）
    dyn.sandMound = new THREE.Mesh(new THREE.SphereGeometry(0.82, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), sandMat);
    dyn.sandMound.scale.set(1.05, 0.42, 1.0);
    dyn.sandMound.position.set(0.18, 0.02, 0.05);
    dyn.sandMound.visible = false;
    spillGroup.add(dyn.sandMound);

    addSign(spillGroup, '金属钠渗漏围堰', 'D类禁用水 · 干砂箱', '#241404', '#f5a623', 1.45, 0.44, -0.75, 1.12, -1.7, 0);
    scene.add(spillGroup);
    tagInteractable(spillGroup, 'rh_spill', '金属钠围堰泄漏', 'room_hazmat', new THREE.Vector3(-2.4, 0.85, -28.5));

    // 3. 右侧 Ex 防爆工具架 + SOP 作业卡 (rh_tools)
    var toolGroup = new THREE.Group();
    toolGroup.position.set(6.05, 0, -24.8);
    toolGroup.add(makeBox(0.16, 1.55, 2.2, darkSteel, 0.25, 1.45, 0, true, true));
    // 普通灰色碳钢扳手（挂在左侧）
    var ironMat = new THREE.MeshStandardMaterial({ color: 0x6f7e88, metalness: 0.82, roughness: 0.38 });
    toolGroup.add(makeBox(0.06, 0.68, 0.1, ironMat, 0.14, 1.35, -0.45, true, false));
    // 金铜色铍青铜防爆扳手（挂在右侧，拾取后消失）
    var copperMat = new THREE.MeshStandardMaterial({ color: 0xe6a63c, metalness: 0.88, roughness: 0.22 });
    dyn.rackExWrench = makeBox(0.06, 0.68, 0.11, copperMat, 0.14, 1.35, 0.35, true, false);
    toolGroup.add(dyn.rackExWrench);
    // 工具台面与 FILE-04 作业卡
    toolGroup.add(makeBox(0.75, 0.08, 2.0, darkSteel, -0.05, 0.86, 0, true, true));
    toolGroup.add(makeBox(0.32, 0.04, 0.26, new THREE.MeshStandardMaterial({ color: 0xe8f1f6 }), -0.1, 0.92, 0.55));
    addSign(toolGroup, 'Ex d IIB T4 防爆工具架', '严禁铁器火花 · GB 50058', '#211805', '#eab308', 1.85, 0.54, 0.1, 2.48, 0, -Math.PI / 2);
    scene.add(toolGroup);
    tagInteractable(toolGroup, 'rh_tools', 'Ex 防爆工具架', 'room_hazmat', new THREE.Vector3(5.5, 1.5, -24.8));

    // 4. 门旁卡死的防爆手动门栓 (rh_latch)
    var latchGroup = new THREE.Group();
    latchGroup.position.set(2.3, 1.42, -33.24);
    latchGroup.add(makeBox(0.68, 0.84, 0.22, darkSteel, 0, 0, 0, true, true));
    var lw = new THREE.Group();
    lw.position.set(0, -0.04, 0.18);
    var rustMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2a, metalness: 0.65, roughness: 0.58 });
    lw.add(new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 10, 18), rustMat));
    lw.add(makeBox(0.46, 0.04, 0.04, rustMat, 0, 0, 0));
    lw.add(makeBox(0.04, 0.46, 0.04, rustMat, 0, 0, 0));
    dyn.latchWheel = lw;
    latchGroup.add(lw);
    dyn.latchLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshBasicMaterial({ color: 0xe03b3b }));
    dyn.latchLed.position.set(0.22, 0.28, 0.14);
    latchGroup.add(dyn.latchLed);
    addSign(latchGroup, '卡死防爆门栓', '需 Ex 无火花扳手', '#221406', '#f5a623', 1.0, 0.34, 0, 0.66, 0.03, 0);
    scene.add(latchGroup);
    tagInteractable(latchGroup, 'rh_latch', '卡死防爆门栓', 'room_hazmat', new THREE.Vector3(2.3, 1.55, -33.0));

    // 5. 通往房间4（洗消气闸）的 Ex 防爆气密门 (rh_door)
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
    var tileMat = makePbrMat(T.deconTileSet(4, 1), { normalScale: 1.2, roughness: 0.46, metalness: 0.16, envMapIntensity: 1.4 });
    var floorMat = makePbrMat(T.concreteFloorSet(4, 4), { normalScale: 1.1, roughness: 0.52, metalness: 0.24, envMapIntensity: 1.45 });
    var ceilMat = makePbrMat(T.industrialCeilingSet(4, 4), { normalScale: 1.2, roughness: 0.85, metalness: 0.22 });
    var hazard = T.hazardStripe(3, 1);

    scene.add(makeBox(11, 0.2, 12, floorMat, 0, -0.1, -25.5 + Z_SHIFT, false, true));
    scene.add(makeBox(11, 0.2, 12, ceilMat, 0, 3.9, -25.5 + Z_SHIFT, false, false));
    scene.add(makeBox(0.35, 4.0, 12, tileMat, -5.65, 1.9, -25.5 + Z_SHIFT, false, true));
    scene.add(makeBox(0.35, 4.0, 12, tileMat, 5.65, 1.9, -25.5 + Z_SHIFT, false, true));

    // 地面排水地漏格栅 + 墙角黄色危废回收桶
    var drainMat = makePbrMat(T.metalGrateSet(3, 1), { bumpScale: 0.04, metalness: 0.72 });
    scene.add(makeBox(1.8, 0.025, 0.42, drainMat, 0, 0.012, -23.0 + Z_SHIFT));
    scene.add(makeBox(0.65, 0.92, 0.65, new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.5 }), 4.85, 0.46, -21.2 + Z_SHIFT, true, true));

    addIndustrialFraming(5.5, -20.8 + Z_SHIFT, -30.5 + Z_SHIFT, 3.85, 4.8);
    addWallStencil('ZONE-04', '洗消与受限缓冲气闸', 5.44, 2.75, -22.2 + Z_SHIFT, -Math.PI / 2);

    addCeilingLight(0, 3.74, -22.5 + Z_SHIFT, 0x92d4e6, 0.30, 7.4, true);
    addCeilingLight(0, 3.74, -28.2 + Z_SHIFT, 0x92d4e6, 0.26, 7.2, true);
    addRotatingRedBeacon(-4.2, 3.72, -30.2 + Z_SHIFT, 2.6);

    // 1. 左侧应急喷淋与洗眼站 (r3_eyewash)
    var eyeGroup = new THREE.Group();
    eyeGroup.position.set(-5.0, 0, -24.5 + Z_SHIFT);
    var safeGreen = new THREE.MeshStandardMaterial({ color: 0x16a34a, metalness: 0.42, roughness: 0.28 });
    var safeYel = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.32, roughness: 0.34 });
    var mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 2.85, 16), safeGreen);
    mainPipe.position.set(-0.2, 1.42, 0);
    mainPipe.castShadow = true;
    eyeGroup.add(mainPipe);
    var baseDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 16), safeYel);
    baseDisk.position.set(-0.2, 0.03, 0);
    eyeGroup.add(baseDisk);
    eyeGroup.add(makeBox(0.32, 0.05, 0.16, safeYel, 0.05, 0.08, 0, true, true));

    var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.92, 12), safeGreen);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.25, 2.76, 0);
    eyeGroup.add(arm);
    var head = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.18, 20), safeGreen);
    head.position.set(0.62, 2.62, 0);
    eyeGroup.add(head);
    var rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.95, 8), safeYel);
    rod.position.set(0.32, 2.25, 0);
    eyeGroup.add(rod);
    var pullRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 3), safeYel);
    pullRing.position.set(0.32, 1.72, 0);
    eyeGroup.add(pullRing);
    var bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.12, 0.18, 20), safeGreen);
    bowl.position.set(0.22, 1.12, 0);
    eyeGroup.add(bowl);

    var wCount = 90;
    var wGeo = new THREE.BufferGeometry();
    var wPos = new Float32Array(wCount * 3);
    for (var wi2 = 0; wi2 < wCount; wi2++) {
      wPos[wi2 * 3] = 0.62 + (Math.random() - 0.5) * 0.42;
      wPos[wi2 * 3 + 1] = Math.random() * 2.55;
      wPos[wi2 * 3 + 2] = (Math.random() - 0.5) * 0.42;
    }
    wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
    dyn.showerWater = new THREE.Points(wGeo, new THREE.PointsMaterial({
      color: 0x7ce8ff, size: 0.12, map: T.softParticle(), transparent: true, opacity: 0.74, depthWrite: false
    }));
    dyn.showerWater.visible = false;
    eyeGroup.add(dyn.showerWater);

    addSign(eyeGroup, '应急喷淋洗眼站', '≥15min · 10秒可达', '#061d12', '#2ee59d', 1.48, 0.48, -0.32, 3.16, 0, Math.PI / 2);
    scene.add(eyeGroup);
    tagInteractable(eyeGroup, 'r3_eyewash', '应急喷淋洗眼', 'room3', new THREE.Vector3(-4.6, 1.85, -24.5 + Z_SHIFT));

    // 2. 挡道蓝色废液桶 (r3_barrels)
    var barrelsGroup = new THREE.Group();
    barrelsGroup.position.set(-3.75, 0, -24.4 + Z_SHIFT);
    var blueDrum = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4, metalness: 0.2 });
    var drumCap = new THREE.MeshStandardMaterial({ color: 0x0d1524, roughness: 0.6 });
    [{ x: 0, z: -0.38 }, { x: 0.18, z: 0.42 }].forEach(function (bp) {
      var d = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.98, 20), blueDrum);
      d.position.set(bp.x, 0.49, bp.z);
      d.castShadow = true;
      d.receiveShadow = true;
      barrelsGroup.add(d);
      [0.28, 0.68].forEach(function (hy) {
        var hoop = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.022, 8, 20), drumCap);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.set(bp.x, hy, bp.z);
        barrelsGroup.add(hoop);
      });
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 20), drumCap);
      cap.position.set(bp.x, 0.98, bp.z);
      barrelsGroup.add(cap);
    });
    dyn.barrelsGroup = barrelsGroup;
    scene.add(barrelsGroup);
    tagInteractable(barrelsGroup, 'r3_barrels', '障碍废液桶', 'room3', new THREE.Vector3(-3.65, 1.05, -24.4 + Z_SHIFT));

    // 3. 地面强酸溅洒残渍 + 手推车 (r3_spill)
    var spillGroup = new THREE.Group();
    spillGroup.position.set(-0.3, 0, -25.4 + Z_SHIFT);
    var puddle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.92, 0.02, 24),
      new THREE.MeshStandardMaterial({ color: 0xd9a404, emissive: 0x6b4d00, emissiveIntensity: 0.42, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.88 })
    );
    puddle.position.set(-0.2, 0.015, 0.35);
    spillGroup.add(puddle);
    var steelShiny = new THREE.MeshStandardMaterial({ color: 0xa2b6c2, bumpMap: T.brushedMetalBump(), bumpScale: 0.02, metalness: 0.86, roughness: 0.22 });
    spillGroup.add(makeBox(1.12, 0.06, 0.66, steelShiny, 0.75, 0.88, -0.35, true, true));
    spillGroup.add(makeBox(1.12, 0.06, 0.66, steelShiny, 0.75, 0.28, -0.35, true, true));
    [[0.24, -0.64], [1.26, -0.64], [0.24, -0.06], [1.26, -0.06]].forEach(function (pt) {
      spillGroup.add(makeBox(0.05, 0.92, 0.05, steelShiny, pt[0], 0.46, pt[1], true, true));
    });
    spillGroup.add(makeBox(0.32, 0.04, 0.24, new THREE.MeshStandardMaterial({ color: 0xeef5f8 }), 0.72, 0.93, -0.32, true, true));
    var bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.2 }));
    bottle.position.set(1.06, 1.02, -0.38);
    spillGroup.add(bottle);
    scene.add(spillGroup);
    tagInteractable(spillGroup, 'r3_spill', '酸液与记录', 'room3', new THREE.Vector3(0.2, 0.9, -25.4 + Z_SHIFT));

    // 4. 强制机械排风机开关 + 顶部旋转叶片 (r3_fan)
    var fanGroup = new THREE.Group();
    fanGroup.position.set(4.95, 0, -25.2 + Z_SHIFT);
    fanGroup.add(makeBox(0.68, 3.9, 0.78, new THREE.MeshStandardMaterial({ color: 0x2c3842, roughness: 0.88 }), 0.2, 1.95, 0, true, true));
    fanGroup.add(makeBox(0.34, 0.8, 0.58, new THREE.MeshStandardMaterial({ color: 0x245244, metalness: 0.48, roughness: 0.4 }), -0.22, 1.48, 0, true, true));
    dyn.fanLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshBasicMaterial({ color: 0xe03b3b }));
    dyn.fanLed.position.set(-0.42, 1.72, 0);
    fanGroup.add(dyn.fanLed);
    addSign(fanGroup, '强制排风机开关', '先通风 · 再检测', '#081b17', '#2ee59d', 1.22, 0.44, -0.16, 2.28, 0, -Math.PI / 2);
    scene.add(fanGroup);
    tagInteractable(fanGroup, 'r3_fan', '强排风机', 'room3', new THREE.Vector3(4.45, 1.55, -25.2 + Z_SHIFT));

    scene.add(makeBox(2.25, 0.65, 2.25, steelShiny, 0, 3.5, -25.2 + Z_SHIFT, false, true));
    var blades = new THREE.Group();
    blades.position.set(0, 3.12, -25.2 + Z_SHIFT);
    var bladeMat = new THREE.MeshStandardMaterial({ color: 0x566a76, metalness: 0.8, roughness: 0.25 });
    for (var bi = 0; bi < 4; bi++) {
      var b = makeBox(1.55, 0.04, 0.24, bladeMat, 0, 0, 0);
      b.rotation.y = (bi * Math.PI) / 4;
      blades.add(b);
    }
    dyn.fanBlades = blades;
    scene.add(blades);

    // 5. 气闸环境监测终端 (r3_sensor)
    var sensGroup = new THREE.Group();
    sensGroup.position.set(2.35, 1.48, -31.26 + Z_SHIFT);
    sensGroup.add(makeBox(0.9, 0.66, 0.18, new THREE.MeshStandardMaterial({ color: 0x1b2a33, metalness: 0.68 }), 0, 0, 0, true, true));
    var sScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.48), new THREE.MeshBasicMaterial({ map: T.crtScreen('alarm') }));
    sScreen.position.set(0, 0, 0.1);
    sensGroup.add(sScreen);
    addSign(sensGroup, '气闸气体监测终端', 'GB 30871-2022', '#08151a', '#4fd1c5', 1.15, 0.38, 0, 0.58, 0.03, 0);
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
     构建 ROOM 5 (内部ID room4)：厂区夜间应急通道 (z: -45.5 .. -66.5, 露天雨夜!)
     ------------------------------------------------------------------------ */
  function buildRoom4() {
    var T = Sector7.Textures3D;
    var asphalt = makePbrMat(T.wetAsphaltSet(7, 7), { normalScale: 1.25, roughness: 0.76, metalness: 0.34, envMapIntensity: 1.6 });
    var concrete = makePbrMat(T.concreteWallSet(6, 1), { normalScale: 1.25, roughness: 0.9, metalness: 0.08 });
    var steel = makePbrMat(T.rustedBeamSet(2, 1), { metalness: 0.78, roughness: 0.44, normalScale: 1.15, envMapIntensity: 1.4 });
    var hazard = makePbrMat(T.hazardStripeSet(4, 1), { roughness: 0.6, metalness: 0.25, normalScale: 1.0 });
    var fenceMat = new THREE.MeshStandardMaterial({
      map: T.chainLinkFence(12, 2),
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      metalness: 0.7,
      roughness: 0.4
    });

    scene.add(makeBox(26, 0.2, 22, asphalt, 0, -0.1, -42.5 + Z_SHIFT, false, true));
    // 低矮混凝土基座 + 上方透视铁丝安全围网（看得见远处雨夜天际线！）
    scene.add(makeBox(26, 1.4, 0.45, concrete, 0, 0.7, -53.2 + Z_SHIFT, false, true));
    var backFence = new THREE.Mesh(new THREE.PlaneGeometry(25.6, 2.8), fenceMat);
    backFence.position.set(0, 2.8, -53.2 + Z_SHIFT);
    scene.add(backFence);

    scene.add(makeBox(0.45, 1.4, 22, concrete, -12.8, 0.7, -42.5 + Z_SHIFT, false, true));
    var leftFence = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 2.8), fenceMat);
    leftFence.rotation.y = Math.PI / 2;
    leftFence.position.set(-12.8, 2.8, -42.5 + Z_SHIFT);
    scene.add(leftFence);

    scene.add(makeBox(0.45, 1.4, 22, concrete, 12.8, 0.7, -42.5 + Z_SHIFT, false, true));
    var rightFence = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 2.8), fenceMat);
    rightFence.rotation.y = Math.PI / 2;
    rightFence.position.set(12.8, 2.8, -42.5 + Z_SHIFT);
    scene.add(rightFence);

    scene.add(makeBox(7.2, 4.0, 0.45, concrete, -9.1, 2.0, -31.5 + Z_SHIFT, false, true));
    scene.add(makeBox(7.2, 4.0, 0.45, concrete, 9.1, 2.0, -31.5 + Z_SHIFT, false, true));

    // 围栏外远处暗影化工厂塔楼剪影（增加宏大真实空间纵深！）
    var silMat = new THREE.MeshBasicMaterial({ color: 0x050c12 });
    scene.add(makeBox(3.5, 12, 3.5, silMat, -16, 6, -64 + Z_SHIFT));
    scene.add(makeBox(2.2, 15, 2.2, silMat, 6, 7.5, -67 + Z_SHIFT));
    var stack = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 17, 12), silMat);
    stack.position.set(-4, 8.5, -69 + Z_SHIFT);
    scene.add(stack);

    // 地面黄色厂区人行撤离引导标线
    var walkLine = new THREE.MeshBasicMaterial({ color: 0xc99606, transparent: true, opacity: 0.45 });
    scene.add(makeBox(0.14, 0.01, 9.0, walkLine, -2.6, 0.008, -36.5 + Z_SHIFT));
    scene.add(makeBox(0.14, 0.01, 9.0, walkLine, 2.6, 0.008, -36.5 + Z_SHIFT));

    var yardLight = new THREE.PointLight(0x6ea9cf, 0.72, 28, 1.6);
    yardLight.position.set(0, 8.2, -40.5 + Z_SHIFT);
    scene.add(yardLight);

    // 1. 中央高杆红白风向标 + 泛光灯体积光束锥 (r4_windsock)
    var mastGroup = new THREE.Group();
    mastGroup.position.set(0, 0, -40.5 + Z_SHIFT);
    var mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.8, 16), steel);
    mastPole.position.y = 3.4;
    mastPole.castShadow = true;
    mastGroup.add(mastPole);
    mastGroup.add(makeBox(0.65, 0.45, 0.65, concrete, 0, 0.22, 0));
    mastGroup.add(makeBox(1.0, 0.26, 0.34, new THREE.MeshBasicMaterial({ color: 0xdff5ff }), 0, 6.85, 0));

    // 雨夜泛光灯向下投射的微弱体积光雾锥！
    var beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 6.8, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x9cd6f0, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false })
    );
    beamCone.position.y = 3.4;
    mastGroup.add(beamCone);

    var sockTex = T.windsockStripe();
    var sockMat = new THREE.MeshStandardMaterial({
      map: sockTex, emissive: 0xf97316, emissiveIntensity: 0.48, side: THREE.DoubleSide, roughness: 0.5
    });
    var sockPivot = new THREE.Group();
    sockPivot.position.set(0.16, 5.45, 0);
    for (var wi = 0; wi < 4; wi++) {
      var r1 = 0.34 - wi * 0.045;
      var r2 = 0.34 - (wi + 1) * 0.045;
      var seg = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 0.62, 16, 1, true), sockMat);
      seg.rotation.z = -Math.PI / 2;
      seg.position.set(0.32 + wi * 0.6, 0, 0);
      sockPivot.add(seg);
      dyn.windsockSegments.push(seg);
    }
    mastGroup.add(sockPivot);
    addSign(mastGroup, '高杆气象风向标', '请自行观测风袋指向', '#1c1204', '#d97706', 2.25, 0.64, 0, 2.3, 0.22, 0);
    scene.add(mastGroup);
    tagInteractable(mastGroup, 'r4_windsock', '红白风向标', 'room4', new THREE.Vector3(0.4, 3.2, -40.5 + Z_SHIFT));

    // 2. 左侧西北侧高架平台与可攀爬钢制楼梯（采用中性工业灯色，不直接绿色剧透！）(r4_upwind)
    var upwindGroup = new THREE.Group();
    var deckMat = makePbrMat(T.concreteFloorSet(2, 3), { bumpScale: 0.035, roughness: 0.78, metalness: 0.16 });
    upwindGroup.add(makeBox(4.0, 2.35, 6.2, deckMat, -10.3, 1.175, -42.4 + Z_SHIFT, true, true));
    for (var st = 0; st < 10; st++) {
      var sx = -4.8 - st * 0.38;
      var sy = 0.12 + st * 0.235;
      upwindGroup.add(makeBox(0.42, 0.12, 3.2, steel, sx, sy, -42.4 + Z_SHIFT, true, true));
    }
    [-40.7 + Z_SHIFT, -44.1 + Z_SHIFT].forEach(function (rz) {
      var rail = makeBox(4.4, 0.07, 0.07, steel, -6.5, 1.85, rz);
      rail.rotation.z = -0.55;
      upwindGroup.add(rail);
    });
    upwindGroup.add(makeBox(0.12, 1.5, 0.12, steel, -8.45, 3.1, -40.5 + Z_SHIFT, true, true));
    dyn.upwindBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 16), new THREE.MeshBasicMaterial({ color: 0xeab308 }));
    dyn.upwindBeacon.position.set(-8.45, 3.92, -40.5 + Z_SHIFT);
    upwindGroup.add(dyn.upwindBeacon);
    var gLight = new THREE.PointLight(0xd9a441, 1.15, 11.5, 1.7);
    gLight.position.set(-8.45, 3.95, -40.5 + Z_SHIFT);
    upwindGroup.add(gLight);

    upwindGroup.add(makeBox(0.55, 1.38, 0.46, new THREE.MeshStandardMaterial({ color: 0x263540, metalness: 0.48 }), -9.6, 3.04, -42.4 + Z_SHIFT, true, true));
    addSign(upwindGroup, '西北侧高架观测台', '露天高处 · 须攀爬钢梯', '#121a20', '#94a3b8', 3.05, 0.92, -8.35, 3.28, -42.4 + Z_SHIFT, Math.PI / 2);
    scene.add(upwindGroup);
    tagInteractable(upwindGroup, 'r4_upwind', '西北高架平台', 'room4', new THREE.Vector3(-8.2, 3.2, -42.4 + Z_SHIFT));

    // 3. 中央前方地下综合管廊低洼入口 (r4_culvert)
    var culvGroup = new THREE.Group();
    culvGroup.position.set(0, 0, -47.6 + Z_SHIFT);
    var pitDark = new THREE.MeshStandardMaterial({ color: 0x05090d, roughness: 0.96 });
    culvGroup.add(makeBox(3.5, 0.46, 4.3, concrete, 0, 0.23, 0, true, true));
    culvGroup.add(makeBox(2.4, 0.52, 3.6, pitDark, 0, 0.26, 0, false, true));
    culvGroup.add(makeBox(0.14, 0.95, 3.85, hazard, -1.58, 0.65, 0, true, true));
    culvGroup.add(makeBox(0.14, 0.95, 3.85, hazard, 1.58, 0.65, 0, true, true));
    var pitGlow = new THREE.PointLight(0x88a85a, 0.72, 6.2, 2.0);
    pitGlow.position.set(0, 0.8, 0);
    culvGroup.add(pitGlow);
    addSign(culvGroup, '地下封闭综合管廊', '防风避雨 · 地下直通捷径', '#1a1a12', '#d4a438', 2.65, 0.72, 0, 1.48, -1.9, 0);
    scene.add(culvGroup);
    tagInteractable(culvGroup, 'r4_culvert', '地下封闭管廊', 'room4', new THREE.Vector3(0, 1.25, -47.2 + Z_SHIFT));

    // 4. 右侧液氯储罐区与东南方厂区主大门 (r4_downwind)
    var downGroup = new THREE.Group();
    downGroup.position.set(9.6, 0, -43.5 + Z_SHIFT);
    var tankMat = makePbrMat(T.brushedStainlessSet(4, 3), { metalness: 0.84, roughness: 0.38, normalScale: 1.15, envMapIntensity: 1.5 });
    var tk1 = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 5.4, 28), tankMat);
    tk1.position.set(-0.6, 2.7, -4.2);
    tk1.castShadow = true;
    downGroup.add(tk1);
    // 储罐顶部安全护栏与侧扶梯
    var topRail = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.04, 8, 24), steel);
    topRail.rotation.x = Math.PI / 2;
    topRail.position.set(-0.6, 5.8, -4.2);
    downGroup.add(topRail);

    var tk2 = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 4.5, 28), tankMat);
    tk2.position.set(1.2, 2.25, -1.2);
    tk2.castShadow = true;
    downGroup.add(tk2);
    for (var gi = -3; gi <= 3; gi++) {
      downGroup.add(makeBox(0.12, 3.25, 0.12, steel, 2.2, 1.62, gi * 0.72, true, true));
    }
    downGroup.add(makeBox(0.16, 0.16, 4.65, steel, 2.2, 3.2, 0));
    downGroup.add(makeBox(0.16, 0.16, 4.65, steel, 2.2, 1.5, 0));
    var clGlow = new THREE.PointLight(0x96b868, 0.88, 10, 1.8);
    clGlow.position.set(-0.5, 1.4, 0);
    downGroup.add(clGlow);
    addSign(downGroup, '东南方厂区主大门', '常规撤离主通道 · 直通公路', '#1e1608', '#d99a2b', 2.95, 0.82, 1.9, 2.82, 0.5, -Math.PI / 2);
    scene.add(downGroup);
    tagInteractable(downGroup, 'r4_downwind', '东南主大门（常规出口）', 'room4', new THREE.Vector3(10.5, 2.1, -43.5 + Z_SHIFT));

    // 5. 低空漂浮黄绿色氯气雾粒子群（略微克制透明度，营造雨夜隐蔽毒雾感，不直接高光剧透）
    var clCount = 155;
    var clGeo = new THREE.BufferGeometry();
    var clPos = new Float32Array(clCount * 3);
    var clBase = [];
    for (var ci = 0; ci < clCount; ci++) {
      var inPit = ci < 42;
      var cx = inPit ? (Math.random() - 0.5) * 2.8 : (2.0 + Math.random() * 10.4);
      var cy = inPit ? (0.25 + Math.random() * 0.95) : (0.35 + Math.random() * 1.95);
      var cz = (inPit ? (-45.8 - Math.random() * 3.4) : (-36.0 - Math.random() * 14.5)) + Z_SHIFT;
      clPos[ci * 3] = cx;
      clPos[ci * 3 + 1] = cy;
      clPos[ci * 3 + 2] = cz;
      clBase.push({ x: cx, y: cy, z: cz, phase: Math.random() * Math.PI * 2, inPit: inPit });
    }
    clGeo.setAttribute('position', new THREE.BufferAttribute(clPos, 3));
    dyn.chlorinePoints = new THREE.Points(clGeo, new THREE.PointsMaterial({
      color: 0xa6c46a, size: 2.5, map: T.softParticle(), transparent: true, opacity: 0.24, depthWrite: false
    }));
    dyn.chlorineBase = clBase;
    scene.add(dyn.chlorinePoints);

    // 6. 厂区夜雨粒子
    var rCount = 440;
    var rGeo = new THREE.BufferGeometry();
    var rPos = new Float32Array(rCount * 3);
    for (var ri = 0; ri < rCount; ri++) {
      rPos[ri * 3] = (Math.random() - 0.5) * 24;
      rPos[ri * 3 + 1] = Math.random() * 11;
      rPos[ri * 3 + 2] = -32.2 + Z_SHIFT - Math.random() * 20;
    }
    rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    dyn.rainPoints = new THREE.Points(rGeo, new THREE.PointsMaterial({
      color: 0xa0cde6, size: 0.11, transparent: true, opacity: 0.45, depthWrite: false
    }));
    scene.add(dyn.rainPoints);
  }

  // 全室内漂浮微尘/湿气粒子（手电筒照亮时极富电影质感）
  function buildIndoorDust() {
    var count = 240;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 11.5;
      pos[i * 3 + 1] = 0.4 + Math.random() * 3.4;
      pos[i * 3 + 2] = 4.0 - Math.random() * 48.0;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dyn.dustPoints = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0x9ac3d4,
      size: 0.045,
      map: Sector7.Textures3D.softParticle(),
      transparent: true,
      opacity: 0.32,
      depthWrite: false
    }));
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
    var vec = new THREE.Vector3();
    var hoveredId = Sector7.Player3D && Sector7.Player3D.getHoveredId ? Sector7.Player3D.getHoveredId() : null;

    for (var i = 0; i < markersMeta.length; i++) {
      var m = markersMeta[i];
      if (!m.el) continue;

      if (m.roomId !== s.currentRoom || m.hotspotId === hoveredId) {
        m.el.hidden = true;
        continue;
      }

      vec.copy(m.anchor);
      if (m.hotspotId === 'r3_barrels' && s.flags.r3BarrelsCleared) {
        vec.set(-4.4, 1.05, -21.2 + Z_SHIFT);
      }

      vec.project(camera);
      var inFront = vec.z > -1 && vec.z < 1;
      var sx = (vec.x * 0.5 + 0.5) * w;
      var sy = (-vec.y * 0.5 + 0.5) * h;

      if (!inFront || sx < 10 || sx > w - 10 || sy < 10 || sy > h - 10) {
        m.el.hidden = true;
        continue;
      }

      sx = Math.max(66, Math.min(w - 66, sx));
      sy = Math.max(36, Math.min(h - 26, sy));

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

      m.el.hidden = false;
      m.el.className = 'world-marker-pin' + (isSolved ? ' solved' : '') + (isDanger ? ' danger-zone' : '');
      m.el.style.transform = 'translate(-50%, -50%) translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
      var textEl = m.el.querySelector('.wm-text');
      if (textEl) textEl.textContent = (isSolved ? '✓ ' : '') + m.label;
    }
  }

  function syncDynamicObjects(dt, nowSec) {
    var s = Sector7.State.get();
    var lerpRate = Math.min(1, dt * 4.5);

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
    }

    for (var rs = 0; rs < dyn.redSpinners.length; rs++) {
      var spObj = dyn.redSpinners[rs];
      spObj.angle += spObj.speed * dt;
      spObj.spinner.rotation.y = spObj.angle;

      // 旋转真实物理 SpotLight，在暗黑混凝土墙面、反应釜不锈钢外壁与钢格栅上扫出柔和真实红光
      var bx = spObj.origin.x + Math.cos(spObj.angle) * 6.0;
      var bz = spObj.origin.z + Math.sin(spObj.angle) * 6.0;
      var by = spObj.origin.y - 2.35;
      spObj.spotTarget.position.set(bx, by, bz);
      spObj.spotTarget.updateMatrixWorld();

      // 计算光束朝向与玩家视线的夹角，当红灯反光碗扫过镜头方向时柔和增强光学晕光（真实频闪警灯镜头感！）
      var camDx = camera ? (camera.position.x - spObj.origin.x) : 0;
      var camDz = camera ? (camera.position.z - spObj.origin.z) : 1;
      var camDist = Math.sqrt(camDx * camDx + camDz * camDz) || 1;
      var facing = (Math.cos(spObj.angle) * camDx + Math.sin(spObj.angle) * camDz) / camDist;
      var flare = Math.pow(Math.max(0, facing), 3.0);

      // 远离当前区域的旋转警灯自动降低开销，近处清晰柔和
      var nearMult = camDist < 19 ? 1.0 : 0.25;
      spObj.spot.intensity = (4.6 + flare * 1.2) * nearMult;
      spObj.fillLight.intensity = (0.85 + flare * 0.65) * nearMult;
      spObj.domeMat.emissiveIntensity = 0.85 + flare * 1.45;
      if (spObj.halo) {
        var hScale = 1.45 + flare * 1.15;
        spObj.halo.scale.set(hScale, hScale, 1);
        spObj.halo.material.opacity = (0.42 + flare * 0.44) * nearMult;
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
    dyn.beacon1Light.color.setHex(c1);
    dyn.beacon1Light.intensity = s.flags.r1DoorUnlocked ? 0.85 : (0.4 + p1 * 0.52);
    if (dyn.beacon1Halo) {
      dyn.beacon1Halo.material.color.setHex(c1);
      dyn.beacon1Halo.material.opacity = 0.26 + p1 * 0.34;
    }
    dyn.keypadLed.material.color.setHex(c1);

    // Room 2 四层写实火灾（有机火舌 + 重力火花 + 上升黑烟 + 闪烁红橘火光）
    if (dyn.fireGroup) {
      var showFire = !s.flags.r2FireOut;
      dyn.fireGroup.visible = showFire;
      if (showFire) {
        var fScale = dyn.fireScaleOverride !== null ? dyn.fireScaleOverride : 1.0;
        dyn.fireGroup.scale.set(fScale, fScale, fScale);
        dyn.fireLight.intensity = (2.6 + Math.sin(nowSec * 17) * 0.75 + Math.cos(nowSec * 33) * 0.48) * fScale;

        // 有机翻涌火舌
        var fp = dyn.flamePoints.geometry.attributes.position.array;
        for (var fli = 0; fli < dyn.flameData.length; fli++) {
          var fd = dyn.flameData[fli];
          fd.life += fd.speed * dt;
          if (fd.life >= 1.0) {
            fd.life = 0;
            fd.ox = (Math.random() - 0.5) * 0.44;
          }
          fp[fli * 3] = fd.ox * (1 - fd.life * 0.55) + Math.sin(nowSec * 8 + fd.swirl + fd.life * 6) * fd.amp * fd.life;
          fp[fli * 3 + 1] = fd.life * 1.32;
          fp[fli * 3 + 2] = Math.cos(nowSec * 6 + fd.swirl) * 0.14 * fd.life + 0.08 * fd.life;
        }
        dyn.flamePoints.geometry.attributes.position.needsUpdate = true;

        // 受重力弧线飞溅的电弧火花
        var sp = dyn.sparkPoints.geometry.attributes.position.array;
        for (var i = 0; i < dyn.sparkVel.length; i++) {
          var v = dyn.sparkVel[i];
          v.vy -= 3.2 * dt; // 重力下坠弧线
          sp[i * 3] += v.vx * dt;
          sp[i * 3 + 1] += v.vy * dt;
          sp[i * 3 + 2] += v.vz * dt;
          if (sp[i * 3 + 1] < -0.5 || sp[i * 3 + 2] > 1.8) {
            sp[i * 3] = (Math.random() - 0.5) * 0.35;
            sp[i * 3 + 1] = 0.1 + Math.random() * 0.3;
            sp[i * 3 + 2] = Math.random() * 0.12;
            v.vx = (Math.random() - 0.5) * 1.6;
            v.vy = 1.2 + Math.random() * 2.1;
            v.vz = 0.45 + Math.random() * 1.35;
          }
        }
        dyn.sparkPoints.geometry.attributes.position.needsUpdate = true;

        // 上升翻涌浓黑烟雾
        var smp = dyn.smokePoints.geometry.attributes.position.array;
        for (var smi = 0; smi < dyn.smokeData.length; smi++) {
          var sd = dyn.smokeData[smi];
          sd.life += sd.speed * dt;
          if (sd.life >= 1.0) sd.life = 0;
          smp[smi * 3] = Math.sin(nowSec * 1.8 + sd.phase) * (0.25 + sd.life * 0.55);
          smp[smi * 3 + 1] = 0.85 + sd.life * 2.5;
          smp[smi * 3 + 2] = 0.1 + sd.life * 0.45 + Math.cos(nowSec * 1.5 + sd.phase) * 0.2;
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
    dyn.beacon2Light.color.setHex(c2);
    if (dyn.beacon2Halo) dyn.beacon2Halo.material.color.setHex(c2);

    // Room 3 (NEW Hazmat Vault) 干砂覆盖堆、防爆铜扳手、防爆门栓与门
    if (dyn.sandMound) dyn.sandMound.visible = !!s.flags.rhSodiumDone;
    if (dyn.sodiumGlow) dyn.sodiumGlow.intensity = s.flags.rhSodiumDone ? 0 : (0.55 + Math.sin(nowSec * 4) * 0.25);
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
    dyn.beaconHLight.color.setHex(cH);
    if (dyn.beaconHHalo) dyn.beaconHHalo.material.color.setHex(cH);

    // Room 4 (Decon Airlock)
    if (dyn.barrelsGroup) {
      var bx = s.flags.r3BarrelsCleared ? -4.4 : -3.75;
      var bz = (s.flags.r3BarrelsCleared ? -21.2 : -24.4) + Z_SHIFT;
      dyn.barrelsGroup.position.x += (bx - dyn.barrelsGroup.position.x) * lerpRate;
      dyn.barrelsGroup.position.z += (bz - dyn.barrelsGroup.position.z) * lerpRate;
    }
    if (dyn.fanBlades) dyn.fanBlades.rotation.y += (s.flags.r3FanRunning ? 11.5 : 0.5) * dt;
    if (dyn.fanLed) dyn.fanLed.material.color.setHex(s.flags.r3FanRunning ? 0x2ee59d : 0xe03b3b);

    var r3Open = s.flags.r3DeconDone && s.flags.r3GasPassed;
    var d3Target = r3Open ? 1.42 : 0;
    dyn.door3L.position.x += (-d3Target - dyn.door3L.position.x) * doorLerp;
    dyn.door3R.position.x += (d3Target - dyn.door3R.position.x) * doorLerp;
    var c3 = r3Open ? 0x2ee59d : 0xf5a623;
    dyn.beacon3.material.color.setHex(c3);
    dyn.beacon3.material.emissive.setHex(c3);
    dyn.beacon3Light.color.setHex(c3);
    if (dyn.beacon3Halo) dyn.beacon3Halo.material.color.setHex(c3);

    // Room 5 (Yard)
    for (var wi = 0; wi < dyn.windsockSegments.length; wi++) {
      var seg = dyn.windsockSegments[wi];
      seg.position.y = Math.sin(nowSec * 6.5 - wi * 0.9) * (0.04 + wi * 0.03);
      seg.position.z = Math.cos(nowSec * 5.2 - wi * 0.7) * (0.03 + wi * 0.025);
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
    if (dyn.rainPoints) {
      var rp = dyn.rainPoints.geometry.attributes.position.array;
      for (var ri = 0; ri < rp.length; ri += 3) {
        rp[ri + 1] -= 13.5 * dt;
        rp[ri] += 1.6 * dt;
        if (rp[ri + 1] < 0) {
          rp[ri + 1] = 10.5;
          rp[ri] = (Math.random() - 0.5) * 24;
        }
      }
      dyn.rainPoints.geometry.attributes.position.needsUpdate = true;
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
        dyn.vmFillLight.intensity = inPureCine ? 0 : (maskDonning ? 0.92 : (flashEnabled ? 0.62 : 0.22));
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

    // 手电筒光束真正从【右手手电筒灯头偏移坐标】发出，并带轻微惯性向正前方汇聚照射！
    if (flashlight && flashTarget && camera) {
      if (titlePreviewActive) {
        flashlight.intensity = 0;
      } else {
        flashlight.intensity = flashEnabled ? 2.9 : 0;
        if (dyn.vmTorchTip && !titlePreviewActive) {
          var tipWorld = new THREE.Vector3();
          dyn.vmTorchTip.getWorldPosition(tipWorld);
          flashlight.position.copy(tipWorld);
          var aimLocal = new THREE.Vector3(
            0.07 + handLagX * 4.5 + Math.sin(nowSec * 1.8) * 0.055,
            -0.05 + handLagY * 3.8 + Math.cos(nowSec * 3.6) * 0.038,
            -6.4
          );
          aimLocal.applyMatrix4(camera.matrixWorld);
          flashTarget.position.copy(aimLocal);
          flashTarget.updateMatrixWorld();
        } else {
          flashlight.position.copy(camera.position);
          var dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
          flashTarget.position.copy(camera.position).add(dir.multiplyScalar(6.5));
          flashTarget.updateMatrixWorld();
        }
      }
    }
  }

  function applyQualityMode() {
    if (!renderer) return;
    var dpr = global.devicePixelRatio || 1;
    renderer.setPixelRatio(ultraQuality ? Math.min(Math.max(dpr, 1.5), 2.0) : 1.0);
    renderer.shadowMap.enabled = ultraQuality;
    if (flashlight) flashlight.castShadow = ultraQuality;
    if (dyn.fireLight) dyn.fireLight.castShadow = ultraQuality;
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
    syncDynamicObjects(dt, now * 0.001);
    updateProjectedMarkers();
    renderer.render(scene, camera);
  }

  function init() {
    var canvas = document.getElementById('worldCanvas');
    if (!canvas || typeof THREE === 'undefined') return false;

    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.78; // 深沉阴暗同时让 3A 法线凹凸、铆钉与湿润金属高光层次分明
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    if (renderer.capabilities && renderer.capabilities.getMaxAnisotropy) {
      Sector7.Textures3D.setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
    }

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010306);
    scene.fog = new THREE.FogExp2(0x010408, 0.06); // 更浓重阴暗迷雾

    var envTex = buildIndustrialEnvMap(renderer);
    if (envTex) scene.environment = envTex;

    camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.04, 95);
    scene.add(camera);

    // 专属极近场手部局部反光灯（仅覆盖 1.2m 臂展范围，确保暗黑场景中真人皮肤、指节、指甲与金属滚花清晰立体，且绝不照亮远处暗黑墙壁！）
    var vmFill = new THREE.PointLight(0xffe9d4, 0.62, 1.25, 2.0);
    vmFill.position.set(0.06, 0.06, -0.26);
    camera.add(vmFill);
    dyn.vmFillLight = vmFill;

    // 构建第一人称写实解剖级真人双手：右手握持战术手电筒 + 左手持应急工具/自然待机
    (function buildViewmodels() {
      var T = Sector7.Textures3D;
      var root = new THREE.Group();
      camera.add(root);
      dyn.vmRoot = root;

      var skinSet = T.humanSkinSet();
      var skinMat = new THREE.MeshStandardMaterial({
        map: skinSet.map,
        bumpMap: skinSet.bumpMap,
        bumpScale: 0.0022,
        roughness: 0.56,
        metalness: 0.02
      });
      var nailMat = new THREE.MeshStandardMaterial({
        color: 0xeed4c4,
        roughness: 0.24,
        metalness: 0.05
      });
      var sleeveMat = new THREE.MeshStandardMaterial({
        color: 0x1a2630,
        bumpMap: T.fabricBump(),
        bumpScale: 0.006,
        roughness: 0.86,
        metalness: 0.08
      });
      var cuffDarkMat = new THREE.MeshStandardMaterial({ color: 0x111920, roughness: 0.9, metalness: 0.05 });
      var trimMat = new THREE.MeshStandardMaterial({ color: 0xc99c18, roughness: 0.42, metalness: 0.35 });
      var torchBodyMat = new THREE.MeshStandardMaterial({
        color: 0x1e262c,
        bumpMap: T.brushedMetalBump(),
        bumpScale: 0.008,
        metalness: 0.82,
        roughness: 0.32
      });
      var torchAccentMat = new THREE.MeshStandardMaterial({ color: 0x384650, metalness: 0.88, roughness: 0.22 });
      var rubberMat = new THREE.MeshStandardMaterial({ color: 0x0e1317, roughness: 0.85, metalness: 0.05 });
      var redMat = new THREE.MeshStandardMaterial({ color: 0xc92a2a, metalness: 0.48, roughness: 0.28 });
      var blkMat = new THREE.MeshStandardMaterial({ color: 0x182026, roughness: 0.72 });
      var chrMat = new THREE.MeshStandardMaterial({ color: 0xdce8f0, metalness: 0.92, roughness: 0.14 });
      var copMat = new THREE.MeshStandardMaterial({ color: 0xe6a63c, metalness: 0.9, roughness: 0.2 });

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
        // 使指甲面贴合指尖外背侧
        var m = new THREE.Matrix4();
        var side = new THREE.Vector3().crossVectors(dir, outDir).normalize();
        var norm = new THREE.Vector3().crossVectors(side, dir).normalize();
        m.makeBasis(side, dir, norm);
        nail.quaternion.setFromRotationMatrix(m);
        parent.add(nail);
      }

      // 构建解剖级精细写实真人手部（含前臂工装袖口、椭圆手腕与尺骨突、大/小鱼际肌、4条掌骨轮廓、5根多关节渐细手指与指甲！）
      function makeHumanHand(isRight, pose) {
        var g = new THREE.Group();
        var sgn = isRight ? 1 : -1;
        var isRelaxed = pose === 'relaxed';

        if (!isRelaxed) {
          // --- 写实握持姿势（精准包覆半径 R=0.020 的手电筒/工具手柄，袖口自然衔接手腕无黑缝，虎口饱满，大拇指长度自然弯曲！）---
          var pElbow = new THREE.Vector3(0.145 * sgn, -0.145, 0.36);
          var pCuff = new THREE.Vector3(0.056 * sgn, -0.044, 0.104);
          var pWrist = new THREE.Vector3(0.042 * sgn, -0.026, 0.072);

          // 1. 深色化工防护工装前臂袖筒 + 贴合针织收口 + 纤细反光安全边条（与手腕自然无缝衔接）
          addLimb(g, pCuff, pElbow, 0.039, 0.055, sleeveMat, 16);
          var cuffDir = new THREE.Vector3().subVectors(pElbow, pCuff).normalize();
          var cuffRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0405, 0.0355, 0.022, 16), cuffDarkMat);
          cuffRing.position.copy(pCuff);
          cuffRing.quaternion.setFromUnitVectors(UP_AXIS, cuffDir);
          g.add(cuffRing);
          var trimRing = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.041, 0.009, 16), trimMat);
          trimRing.position.copy(pCuff).addScaledVector(cuffDir, 0.020);
          trimRing.quaternion.setFromUnitVectors(UP_AXIS, cuffDir);
          g.add(trimRing);

          // 2. 真实裸露人手腕（圆润自然衔接袖口与掌背 + 外侧柔和尺骨茎突）
          var wristMesh = addLimb(g, pWrist, pCuff, 0.030, 0.0335, skinMat, 16);
          if (wristMesh) wristMesh.scale.set(0.95, 1.0, 1.10);
          addJoint(g, pWrist, 0.0305, skinMat);
          var ulnaBump = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), skinMat);
          ulnaBump.position.set(0.055 * sgn, -0.030, 0.078);
          g.add(ulnaBump);

          // 3. 饱满写实手掌主体 + 手背肌肉 + 虎口肉垫 + 4根掌背掌骨轮廓
          var palmCore = new THREE.Mesh(new THREE.SphereGeometry(0.040, 20, 14), skinMat);
          palmCore.scale.set(0.74, 0.66, 1.32);
          palmCore.position.set(0.031 * sgn, -0.012, 0.020);
          palmCore.rotation.set(0.06, sgn * 0.14, sgn * -0.15);
          g.add(palmCore);

          // 虎口第一背侧骨间肌（平滑连接手背与大拇指根部，消除手指根部凹陷）
          var thumbWeb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), skinMat);
          thumbWeb.scale.set(0.85, 0.78, 1.35);
          thumbWeb.position.set(0.026 * sgn, 0.008, 0.006);
          g.add(thumbWeb);

          // 4 根关节手指（食/中/无名/小指）沿手柄从前到后紧密并列，从右下方绕过筒底并沿左侧自然握紧！
          var fingerSpecs = [
            { z: -0.041, r: [0.0102, 0.0092, 0.0080, 0.0067] }, // 食指（最靠灯头）
            { z: -0.020, r: [0.0106, 0.0095, 0.0083, 0.0069] }, // 中指
            { z:  0.001, r: [0.0098, 0.0088, 0.0077, 0.0064] }, // 无名指
            { z:  0.021, r: [0.0086, 0.0077, 0.0067, 0.0056] }  // 小指
          ];
          var wristHeel = new THREE.Vector3(0.040 * sgn, -0.022, 0.068);

          for (var fi = 0; fi < fingerSpecs.length; fi++) {
            var sp = fingerSpecs[fi];
            var fz = sp.z;
            var rs = sp.r;

            var pMCP = new THREE.Vector3(0.0285 * sgn, -0.010 - fi * 0.0022, fz + 0.006);
            var pPIP = new THREE.Vector3(-0.003 * sgn, -0.0285, fz + 0.002);
            var pDIP = new THREE.Vector3(-0.0248 * sgn, -0.0105, fz - 0.001);
            var pTip = new THREE.Vector3(-0.0225 * sgn, 0.0082 - fi * 0.0014, fz - 0.003);

            // 掌骨连接手腕与指根掌指关节
            addLimb(g, wristHeel, pMCP, 0.0125, rs[0] * 1.08, skinMat, 10);
            addJoint(g, pMCP, rs[0] * 1.10, skinMat);

            // 近节 -> 中节 -> 远节三段解剖指骨 + 圆润指关节 + 自然弧面指甲
            addLimb(g, pMCP, pPIP, rs[0], rs[1], skinMat, 12);
            addJoint(g, pPIP, rs[1] * 1.04, skinMat);
            addLimb(g, pPIP, pDIP, rs[1], rs[2], skinMat, 12);
            addJoint(g, pDIP, rs[2] * 1.03, skinMat);
            addLimb(g, pDIP, pTip, rs[2], rs[3], skinMat, 12);
            addJoint(g, pTip, rs[3] * 1.02, skinMat);

            addNail(g, pDIP, pTip, new THREE.Vector3(-1.0 * sgn, 0.25, 0), rs[3]);
          }

          // 小鱼际肌丰满外沿
          var pHypo = new THREE.Vector3(0.034 * sgn, -0.020, 0.026);
          addLimb(g, new THREE.Vector3(0.045 * sgn, -0.030, 0.070), pHypo, 0.0175, 0.013, skinMat, 12);

          // 4. 写实自然比例大拇指（饱满大鱼际过渡 -> 掌指关节微弓 -> 短粗远节指腹轻压橡胶开关 + 拇指甲，不再过长僵直！）
          var tCMC = new THREE.Vector3(0.034 * sgn, -0.004, 0.046);
          var tMCP = new THREE.Vector3(0.023 * sgn, 0.018, 0.006);
          var tIP  = new THREE.Vector3(0.009 * sgn, 0.0275, -0.022);
          var tTip = new THREE.Vector3(-0.003 * sgn, 0.0255, -0.045);

          addLimb(g, tCMC, tMCP, 0.0205, 0.0138, skinMat, 14);
          addJoint(g, tMCP, 0.0132, skinMat);
          addLimb(g, tMCP, tIP, 0.0124, 0.0108, skinMat, 12);
          addJoint(g, tIP, 0.0108, skinMat);
          addLimb(g, tIP, tTip, 0.0102, 0.0090, skinMat, 12);
          addJoint(g, tTip, 0.0092, skinMat);
          addNail(g, tIP, tTip, new THREE.Vector3(0.18 * sgn, 1.0, 0.1), 0.0090);
        } else {
          // --- 自然松弛空手姿势（左手未持工具时低垂微曲，还原真实人手生理弧度）---
          var rElbow = new THREE.Vector3(0.085 * sgn, -0.11, 0.34);
          var rCuff  = new THREE.Vector3(0.026 * sgn, -0.032, 0.12);
          var rWrist = new THREE.Vector3(0.008 * sgn, -0.012, 0.074);

          addLimb(g, rCuff, rElbow, 0.042, 0.055, sleeveMat, 16);
          var rDir = new THREE.Vector3().subVectors(rElbow, rCuff).normalize();
          var rCuffMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.0385, 0.024, 16), cuffDarkMat);
          rCuffMesh.position.copy(rCuff);
          rCuffMesh.quaternion.setFromUnitVectors(UP_AXIS, rDir);
          g.add(rCuffMesh);
          var rTrimMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0435, 0.043, 0.01, 16), trimMat);
          rTrimMesh.position.copy(rCuff).addScaledVector(rDir, 0.02);
          rTrimMesh.quaternion.setFromUnitVectors(UP_AXIS, rDir);
          g.add(rTrimMesh);

          var rWMesh = addLimb(g, rWrist, rCuff, 0.029, 0.032, skinMat, 16);
          if (rWMesh) rWMesh.scale.set(1.12, 1.0, 0.85);
          addJoint(g, rWrist, 0.028, skinMat);

          var rPalm = new THREE.Mesh(new THREE.SphereGeometry(0.041, 18, 14), skinMat);
          rPalm.scale.set(0.95, 0.42, 1.14);
          rPalm.position.set(0, -0.004, 0.022);
          g.add(rPalm);

          var relSpecs = [
            { x: -0.026, z0: -0.018, curl: 0.72, r: [0.0094, 0.0084, 0.0074, 0.0062], len: [0.034, 0.022, 0.016] },
            { x: -0.008, z0: -0.022, curl: 0.90, r: [0.0098, 0.0088, 0.0078, 0.0065], len: [0.038, 0.024, 0.017] },
            { x:  0.011, z0: -0.019, curl: 1.08, r: [0.0092, 0.0082, 0.0072, 0.0060], len: [0.035, 0.022, 0.016] },
            { x:  0.029, z0: -0.012, curl: 1.24, r: [0.0080, 0.0072, 0.0062, 0.0052], len: [0.027, 0.018, 0.014] }
          ];
          for (var ri = 0; ri < relSpecs.length; ri++) {
            var rf = relSpecs[ri];
            var fx = rf.x * sgn;
            var p0 = new THREE.Vector3(fx, 0.002 - ri * 0.0015, rf.z0);
            var a1 = -0.25 * rf.curl;
            var a2 = a1 - 0.55 * rf.curl;
            var a3 = a2 - 0.45 * rf.curl;
            var p1 = new THREE.Vector3(fx * 1.03, p0.y + Math.sin(a1) * rf.len[0], p0.z - Math.cos(a1) * rf.len[0]);
            var p2 = new THREE.Vector3(fx * 1.04, p1.y + Math.sin(a2) * rf.len[1], p1.z - Math.cos(a2) * rf.len[1]);
            var p3 = new THREE.Vector3(fx * 1.02, p2.y + Math.sin(a3) * rf.len[2], p2.z - Math.cos(a3) * rf.len[2]);

            addLimb(g, rWrist, p0, 0.012, rf.r[0] * 1.05, skinMat, 10);
            addJoint(g, p0, rf.r[0] * 1.06, skinMat);
            addLimb(g, p0, p1, rf.r[0], rf.r[1], skinMat, 12);
            addJoint(g, p1, rf.r[1] * 1.04, skinMat);
            addLimb(g, p1, p2, rf.r[1], rf.r[2], skinMat, 12);
            addJoint(g, p2, rf.r[2] * 1.03, skinMat);
            addLimb(g, p2, p3, rf.r[2], rf.r[3], skinMat, 12);
            addJoint(g, p3, rf.r[3], skinMat);
            addNail(g, p2, p3, new THREE.Vector3(0, 0.7, -0.7), rf.r[3]);
          }
          // 松弛左手拇指
          var rt0 = new THREE.Vector3(-0.018 * sgn, -0.008, 0.052);
          var rt1 = new THREE.Vector3(-0.044 * sgn, -0.006, 0.012);
          var rt2 = new THREE.Vector3(-0.052 * sgn, -0.012, -0.022);
          var rt3 = new THREE.Vector3(-0.046 * sgn, -0.020, -0.046);
          addLimb(g, rt0, rt1, 0.018, 0.0125, skinMat, 12);
          addJoint(g, rt1, 0.012, skinMat);
          addLimb(g, rt1, rt2, 0.0115, 0.010, skinMat, 12);
          addJoint(g, rt2, 0.010, skinMat);
          addLimb(g, rt2, rt3, 0.0098, 0.0086, skinMat, 12);
          addJoint(g, rt3, 0.0086, skinMat);
          addNail(g, rt2, rt3, new THREE.Vector3(-0.6 * sgn, 0.8, 0), 0.0086);
        }
        return g;
      }

      // === 右手握持高精度战术金属手电筒（位于右下角，大拇指稳压橡胶开关，光线从右手灯头真实偏移发射！）===
      var rightTorch = makeHumanHand(true, 'grip');
      rightTorch.position.set(0.25, -0.21, -0.43);
      rightTorch.rotation.set(0.04, 0.14, 0);

      // 战术手电筒主体（滚花握柄 + 尾盖 + 侧按橡胶开关 + 散热鳍片 + 金属攻击头灯杯 + 发光光学镜片）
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

      // 喇叭形金属灯头外壳 + 深抛物面反光杯
      var torchHead = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.023, 0.052, 20), torchBodyMat);
      torchHead.rotation.x = Math.PI / 2;
      torchHead.position.set(0, 0, -0.138);
      rightTorch.add(torchHead);
      var bezel = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0038, 8, 20), chrMat);
      bezel.position.set(0, 0, -0.164);
      rightTorch.add(bezel);

      var torchLens = new THREE.Mesh(
        new THREE.CircleGeometry(0.0285, 18),
        new THREE.MeshBasicMaterial({ color: 0xf0fbff })
      );
      torchLens.rotation.y = Math.PI;
      torchLens.position.set(0, 0, -0.162);
      rightTorch.add(torchLens);

      var torchGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: T.softGlowSprite(),
        color: 0xdff6ff,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }));
      torchGlow.position.set(0, 0, -0.171);
      torchGlow.scale.set(0.16, 0.16, 1);
      rightTorch.add(torchGlow);

      var tipMarker = new THREE.Object3D();
      tipMarker.position.set(0, 0, -0.190);
      rightTorch.add(tipMarker);

      root.add(rightTorch);
      dyn.vmRightTorch = rightTorch;
      dyn.vmTorchLens = torchLens;
      dyn.vmTorchGlow = torchGlow;
      dyn.vmTorchTip = tipMarker;

      // === 空手状态时的自然写实左手（左下角微露，手势松弛自然）===
      var leftIdle = makeHumanHand(false, 'relaxed');
      leftIdle.position.set(-0.32, -0.29, -0.45);
      leftIdle.rotation.set(0.20, -0.22, 0.15);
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

    // 压低基础环境光保留深暗阴影角落，同时配合法线贴图与 HDR IBL 凸显 3A 金属/混凝土立体层次
    var hemi = new THREE.HemisphereLight(0x234257, 0x04070c, 0.11);
    scene.add(hemi);

    flashlight = new THREE.SpotLight(0xebf7ff, 3.05, 23, Math.PI / 6.2, 0.55, 1.5);
    flashlight.castShadow = true;
    flashlight.shadow.mapSize.width = 2048;
    flashlight.shadow.mapSize.height = 2048;
    flashlight.shadow.camera.near = 0.2;
    flashlight.shadow.camera.far = 23;
    flashlight.shadow.bias = -0.0005;

    flashTarget = new THREE.Object3D();
    scene.add(flashlight);
    scene.add(flashTarget);
    flashlight.target = flashTarget;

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
      if (flashlight) flashlight.intensity = flashEnabled ? 2.85 : 0;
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
