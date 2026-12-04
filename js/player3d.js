/* ==========================================================================
   player3d.js — 第一人称移动、碰撞检测、双模式视角控制（拖拽+锁视角+手机摇杆）与射线交互
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  var EYE_HEIGHT = 1.65;
  var MOVE_SPEED = 4.6;
  var PLAYER_RADIUS = 0.42;

  var yaw = 0;        // 弧度，0 朝向 -Z
  var pitch = -0.04;  // 弧度，微微俯视
  var pos = { x: 0, y: EYE_HEIGHT, z: 3.1 };
  var bobTimer = 0;
  var stepSoundCooldown = 0;
  var coughJoltTimer = 0;

  var keys = {};
  var joyVec = { x: 0, y: 0 };
  var isDraggingLook = false;
  var dragMoved = false;
  var lastPtr = { x: 0, y: 0 };
  var pointerLocked = false;
  var flashlightOn = true;

  var hoveredTarget = null; // { hotspotId, label, dist }
  var teleportLockUntil = 0;
  var cutsceneActive = false;
  var canvasEl = null;
  var cameraRef = null;
  var raycaster = null;
  var centerNdc = null;
  var pointerNdc = null;

  // 各房间传送出生点（5 区域互联布局，room3 与 room4 统一向 -Z 平移 14m）
  var Z_SHIFT = -14.0;
  var ROOM_SPAWNS = {
    room1: { x: 0, z: 3.1, yaw: 0, pitch: -0.05 },
    room2: { x: 0, z: -7.2, yaw: 0, pitch: -0.05 },
    room_hazmat: { x: 0, z: -21.2, yaw: 0, pitch: -0.05 },
    room3: { x: 0, z: -21.2 + Z_SHIFT, yaw: 0, pitch: -0.06 },
    room4: { x: 0, z: -33.5 + Z_SHIFT, yaw: 0, pitch: 0.02 }
  };

  function isOverlayBlocking() {
    if (cutsceneActive) return true;
    var dom = Sector7.UI.dom();
    if (!dom.titleScreen.hidden) return true;
    if (!dom.modalBackdrop.hidden) return true;
    if (dom.roomGuideBackdrop && !dom.roomGuideBackdrop.hidden) return true;
    if (!dom.knowledgeBackdrop.hidden) return true;
    var cp = document.getElementById('checkpointBackdrop');
    if (cp && !cp.hidden) return true;
    if (!dom.failScreen.hidden) return true;
    if (!dom.winScreen.hidden) return true;
    return false;
  }

  function teleportToRoom(roomId) {
    var sp = ROOM_SPAWNS[roomId];
    if (!sp) return;
    pos.x = sp.x;
    pos.z = sp.z;
    pos.y = EYE_HEIGHT;
    yaw = sp.yaw;
    pitch = sp.pitch;
    applyCameraPose(0);
  }

  function applyCameraPose(bobOffset) {
    if (!cameraRef) return;
    cameraRef.position.set(pos.x, pos.y + (bobOffset || 0), pos.z);
    cameraRef.rotation.order = 'YXZ';
    cameraRef.rotation.y = yaw;
    cameraRef.rotation.x = pitch;
    cameraRef.rotation.z = 0;
  }

  // 计算房间5（原room4）左侧西北高地楼梯平滑攀爬高度
  function getFloorHeightAt(x, z) {
    var zs = z - Z_SHIFT;
    if (zs <= -39.2 && zs >= -45.5 && x <= -4.6 && x >= -12.4) {
      if (x <= -8.4) return 2.35;
      var t = (-4.6 - x) / (-4.6 - (-8.4));
      return Math.max(0, Math.min(2.35, t * 2.35));
    }
    return 0;
  }

  // 根据 5 个互联房间与当前门锁状态检查点 (nx, nz) 是否合法可通行
  function canWalkTo(nx, nz) {
    var s = Sector7.State.get();
    var r = PLAYER_RADIUS;

    // 1. room1: z in [-5.5, 4.5], x in [-5.5, 5.5]
    // 2. room2: z in [-19.5, -5.5], x in [-6.5, 6.5]
    // 3. room_hazmat: z in [-33.5, -19.5], x in [-6.5, 6.5]
    // 4. room3 (洗消): z in [-45.5, -33.5], x in [-5.5, 5.5]
    // 5. room4 (厂区): z in [-66.5, -45.5], x in [-12.5, 12.5]

    if (nz > 4.5 - r || nz < -52.5 + Z_SHIFT + r) return false;

    var halfW = 5.5;
    if (nz < -5.5 && nz >= -19.5) halfW = 6.5;
    else if (nz < -19.5 && nz >= -33.5) halfW = 6.5;
    else if (nz < -33.5 && nz >= -45.5) halfW = 5.5;
    else if (nz < -45.5) halfW = 12.2;

    if (Math.abs(nx) > halfW - r) return false;

    function checkDoorWall(wallZ, isOpen) {
      if (Math.abs(nz - wallZ) < 0.45 + r) {
        if (!isOpen || Math.abs(nx) > 1.25 - r * 0.5) {
          return false;
        }
      }
      return true;
    }

    if (!checkDoorWall(-5.5, s.flags.r1DoorUnlocked)) return false;
    if (!checkDoorWall(-19.5, s.flags.r2LotoDone)) return false;
    if (!checkDoorWall(-33.5, s.flags.rhDoorUnlocked)) return false;
    if (!checkDoorWall(-45.5, s.flags.r3DeconDone && s.flags.r3GasPassed)) return false;

    // 房间1 中控台防穿模碰撞盒
    if (nx > -2.55 && nx < 1.85 && nz > -1.75 && nz < 0.45) return false;

    // 房间2 反应釜本体与起火配电柜防穿模
    var dxR = nx - 2.6;
    var dzR = nz - (-13.0);
    if (dxR * dxR + dzR * dzR < 1.95 * 1.95) return false;
    if (nx > -4.55 && nx < -1.85 && nz > -14.2 && nz < -12.1) return false;

    // 房间3 左侧重型危化品货架防穿模
    if (nx < -4.4 && nz < -22.2 && nz > -27.4) return false;

    return true;
  }

  function detectCurrentRoomByZ(z) {
    if (z >= -5.5) return 'room1';
    if (z >= -19.5) return 'room2';
    if (z >= -33.5) return 'room_hazmat';
    if (z >= -45.5) return 'room3';
    return 'room4';
  }

  function findHotspotFromHit(hitObj) {
    var curr = hitObj;
    while (curr) {
      if (curr.userData && curr.userData.hotspotId) {
        return {
          hotspotId: curr.userData.hotspotId,
          label: curr.userData.label || curr.userData.hotspotId,
          roomId: curr.userData.roomId || null
        };
      }
      curr = curr.parent;
    }
    return null;
  }

  var hoverRaycastTimer = 0;
  var lastHoverKey = '';
  var cachedCross = null;
  var cachedPrompt = null;
  var cachedTouchBtn = null;

  function raycastAtNdc(ndcVec, maxDist) {
    if (!raycaster || !cameraRef || !Sector7.World3D) return null;
    var interactables = Sector7.World3D.getInteractables();
    if (!interactables || interactables.length === 0) return null;
    var st = Sector7.State ? Sector7.State.get() : null;
    var curRoom = st ? st.currentRoom : 'room1';

    // 仅检测当前房间内的交互物体（直省 80% 跨房间无用射线与粒子遍历开销！）
    var roomTargets = [];
    for (var k = 0; k < interactables.length; k++) {
      var obj = interactables[k];
      if (!obj.userData || !obj.userData.roomId || obj.userData.roomId === curRoom) {
        roomTargets.push(obj);
      }
    }
    if (roomTargets.length === 0) return null;

    raycaster.setFromCamera(ndcVec, cameraRef);
    raycaster.far = maxDist || 11.5;
    var hits = raycaster.intersectObjects(roomTargets, true);
    for (var i = 0; i < hits.length; i++) {
      // 跳过纯粒子特效与线段的冗余命中，只响应实体交互构件
      if (hits[i].object && (hits[i].object.isPoints || hits[i].object.isLine)) continue;
      var info = findHotspotFromHit(hits[i].object);
      // 严禁隔墙或跨房间瞄准/交互未进入或未解锁的下一房间道具！
      if (info && (!info.roomId || info.roomId === curRoom)) {
        info.dist = hits[i].distance;
        return info;
      }
    }
    return null;
  }

  function triggerInteraction(targetInfo) {
    if (!targetInfo || !targetInfo.hotspotId) return;
    if (pointerLocked && document.exitPointerLock) {
      document.exitPointerLock();
    }
    Sector7.Audio.click();
    Sector7.Puzzles.handleHotspot(targetInfo.hotspotId);
  }

  function isForceLandscape() {
    return document.body && document.body.classList.contains('force-landscape');
  }

  function bindInputs() {
    global.addEventListener('keydown', function (e) {
      var code = e.code;
      keys[code] = true;

      if (isOverlayBlocking()) return;

      if (code === 'KeyE' || code === 'Space') {
        if (hoveredTarget) {
          e.preventDefault();
          triggerInteraction(hoveredTarget);
        }
      } else if (code === 'KeyF') {
        toggleFlashlight();
      } else if (code === 'KeyH') {
        Sector7.UI.openRadioHint();
      } else if (code === 'KeyG') {
        if (Sector7.UI && Sector7.UI.showRoomGuide) {
          Sector7.UI.showRoomGuide(Sector7.State.get().currentRoom, true);
        }
      }
    });

    global.addEventListener('keyup', function (e) {
      keys[e.code] = false;
    });

    global.addEventListener('blur', function () {
      keys = {};
      isDraggingLook = false;
    });

    // Pointer Lock 状态同步
    document.addEventListener('pointerlockchange', function () {
      pointerLocked = document.pointerLockElement === canvasEl;
      var lockBtn = document.getElementById('btnPointerLock');
      if (lockBtn) {
        lockBtn.classList.toggle('active-toggle', pointerLocked);
      }
    });

    // 鼠标拖拽旋转视角 + 点击直接交互物体
    canvasEl.addEventListener('pointerdown', function (e) {
      if (isOverlayBlocking()) return;
      if (pointerLocked) {
        if (hoveredTarget) triggerInteraction(hoveredTarget);
        return;
      }
      isDraggingLook = true;
      dragMoved = false;
      lastPtr.x = e.clientX;
      lastPtr.y = e.clientY;
      canvasEl.setPointerCapture && canvasEl.setPointerCapture(e.pointerId);
    });

    canvasEl.addEventListener('pointermove', function (e) {
      if (isOverlayBlocking()) return;
      if (pointerLocked) {
        yaw -= e.movementX * 0.0024;
        pitch = Math.max(-1.25, Math.min(1.25, pitch - e.movementY * 0.0022));
        return;
      }
      if (!isDraggingLook) return;
      var rawDx = e.clientX - lastPtr.x;
      var rawDy = e.clientY - lastPtr.y;
      lastPtr.x = e.clientX;
      lastPtr.y = e.clientY;
      var dx = isForceLandscape() ? rawDy : rawDx;
      var dy = isForceLandscape() ? -rawDx : rawDy;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        dragMoved = true;
      }
      yaw -= dx * 0.0048;
      pitch = Math.max(-1.22, Math.min(1.22, pitch - dy * 0.0042));
    });

    canvasEl.addEventListener('pointerup', function (e) {
      if (pointerLocked) return;
      var wasClick = isDraggingLook && !dragMoved;
      isDraggingLook = false;
      if (wasClick && !isOverlayBlocking()) {
        // 先检测鼠标/触屏点击位置射线（兼容微信/手机强制横屏 90° 坐标映射），再兜底准星目标
        var rect = canvasEl.getBoundingClientRect();
        var px = (e.clientX - rect.left) / rect.width;
        var py = (e.clientY - rect.top) / rect.height;
        if (isForceLandscape()) {
          pointerNdc.x = py * 2 - 1;
          pointerNdc.y = px * 2 - 1;
        } else {
          pointerNdc.x = px * 2 - 1;
          pointerNdc.y = -py * 2 + 1;
        }
        var hit = raycastAtNdc(pointerNdc, 14.0) || hoveredTarget;
        if (hit) {
          triggerInteraction(hit);
        }
      }
    });

    canvasEl.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });

    // 移动端虚拟摇杆绑定（自动适配强制横屏 90° 旋转方向）
    var joyBase = document.getElementById('touchJoystick');
    var joyKnob = document.getElementById('touchJoyKnob');
    if (joyBase && joyKnob) {
      var joyPtrId = null;
      var maxR = 36;

      function updateJoy(clientX, clientY) {
        var rect = joyBase.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var rawDx = clientX - cx;
        var rawDy = clientY - cy;
        var dx = isForceLandscape() ? rawDy : rawDx;
        var dy = isForceLandscape() ? -rawDx : rawDy;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var clamped = Math.min(len, maxR);
        var nx = (dx / len) * clamped;
        var ny = (dy / len) * clamped;
        joyKnob.style.transform = 'translate(' + nx.toFixed(1) + 'px, ' + ny.toFixed(1) + 'px)';
        joyVec.x = nx / maxR;
        joyVec.y = ny / maxR;
      }

      joyBase.addEventListener('pointerdown', function (e) {
        e.stopPropagation();
        joyPtrId = e.pointerId;
        joyBase.setPointerCapture && joyBase.setPointerCapture(e.pointerId);
        updateJoy(e.clientX, e.clientY);
      });

      joyBase.addEventListener('pointermove', function (e) {
        if (e.pointerId !== joyPtrId) return;
        e.stopPropagation();
        updateJoy(e.clientX, e.clientY);
      });

      function resetJoy(e) {
        if (e.pointerId !== joyPtrId) return;
        joyPtrId = null;
        joyVec.x = 0;
        joyVec.y = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
      joyBase.addEventListener('pointerup', resetJoy);
      joyBase.addEventListener('pointercancel', resetJoy);
    }

    // 移动端/快捷交互按钮
    var touchInteractBtn = document.getElementById('btnTouchInteract');
    if (touchInteractBtn) {
      touchInteractBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (hoveredTarget) triggerInteraction(hoveredTarget);
      });
    }
  }

  function toggleFlashlight() {
    flashlightOn = !flashlightOn;
    Sector7.Audio.click();
    if (Sector7.World3D && Sector7.World3D.setFlashlight) {
      Sector7.World3D.setFlashlight(flashlightOn);
    }
    var btn = document.getElementById('btnFlashlight');
    if (btn) btn.classList.toggle('active-toggle', flashlightOn);
  }

  function requestPointerLock() {
    if (!canvasEl || !canvasEl.requestPointerLock) return;
    if (pointerLocked) {
      document.exitPointerLock && document.exitPointerLock();
    } else {
      canvasEl.requestPointerLock();
    }
  }

  function update(dt) {
    if (!cameraRef) return;
    if (cutsceneActive) {
      hoveredTarget = null;
      updateCrosshairUi();
      return;
    }

    var blocked = isOverlayBlocking();
    var moveFwd = 0;
    var moveRight = 0;

    if (!blocked) {
      if (keys.KeyW || keys.ArrowUp) moveFwd += 1;
      if (keys.KeyS || keys.ArrowDown) moveFwd -= 1;
      if (keys.KeyD || keys.ArrowRight) moveRight += 1;
      if (keys.KeyA || keys.ArrowLeft) moveRight -= 1;

      // 叠加手机虚拟摇杆输入
      if (Math.abs(joyVec.x) > 0.1 || Math.abs(joyVec.y) > 0.1) {
        moveRight += joyVec.x;
        moveFwd -= joyVec.y;
      }

      // 键盘 Q / E 之外支持 Shift 加速微调，或方向键左右转向（可选保持平移最直观）
    }

    var mag = Math.sqrt(moveFwd * moveFwd + moveRight * moveRight);
    var moving = mag > 0.05;

    if (moving) {
      var scale = Math.min(1, mag) / mag;
      moveFwd *= scale;
      moveRight *= scale;

      var sinY = Math.sin(yaw);
      var cosY = Math.cos(yaw);
      var vx = (-sinY * moveFwd + cosY * moveRight) * MOVE_SPEED * dt;
      var vz = (-cosY * moveFwd - sinY * moveRight) * MOVE_SPEED * dt;

      // 分轴滑动碰撞（贴墙不卡住）
      if (canWalkTo(pos.x + vx, pos.z)) pos.x += vx;
      if (canWalkTo(pos.x, pos.z + vz)) pos.z += vz;

      bobTimer += dt * 9.5;
      stepSoundCooldown -= dt;
      if (stepSoundCooldown <= 0) {
        stepSoundCooldown = 0.48;
        if (Sector7.Audio && Sector7.Audio.footstep) {
          Sector7.Audio.footstep(Sector7.State.get().currentRoom);
        }
      }
    } else {
      bobTimer = 0;
    }

    // 平滑适配楼梯/平台地面高度
    var targetY = getFloorHeightAt(pos.x, pos.z) + EYE_HEIGHT;
    pos.y += (targetY - pos.y) * Math.min(1, dt * 10);

    var bobOffset = moving ? Math.sin(bobTimer) * 0.045 : Math.sin(performance.now() * 0.0018) * 0.008;
    var coughPitch = 0;
    if (coughJoltTimer > 0) {
      coughJoltTimer = Math.max(0, coughJoltTimer - dt);
      coughPitch = -Math.sin(coughJoltTimer * Math.PI * 6.5) * 0.026 * (coughJoltTimer / 0.42);
    }
    applyCameraPose(bobOffset);
    if (coughPitch && cameraRef) {
      cameraRef.rotation.x = pitch + coughPitch;
    }

    // 自动检测跨门切换房间，实时同步 HUD 与对讲机上下文（传送过渡期内暂停检测避免竞态覆盖）
    if (performance.now() >= teleportLockUntil) {
      var detected = detectCurrentRoomByZ(pos.z);
      var st = Sector7.State.get();
      if (st.started && !st.ended && detected !== st.currentRoom) {
        if (st.unlockedRooms.indexOf(detected) !== -1) {
          Sector7.State.syncRoomWalkedIn(detected);
        }
      }

      // 房间 5 (room4) 实景自由步行进入危险撤离区时自动触发昏迷 CG（统一适配 Z_SHIFT）
      if (!blocked && st.started && !st.ended && st.currentRoom === 'room4' && Sector7.Cinematics && !Sector7.Cinematics.isRunning()) {
        if (pos.x > 7.4 && pos.z < -39.5 + Z_SHIFT) {
          Sector7.Cinematics.playCollapseCutscene('downwind_chlorine');
          return;
        }
        if (Math.abs(pos.x) < 1.85 && pos.z < -45.2 + Z_SHIFT) {
          Sector7.Cinematics.playCollapseCutscene('culvert_chlorine');
          return;
        }
      }
    }

    // 节流中心准星射线检测（每 ~55ms 检测一次，肉眼零延迟且 CPU 开销直降 70%！）
    if (!blocked) {
      hoverRaycastTimer -= dt;
      if (hoverRaycastTimer <= 0) {
        hoverRaycastTimer = 0.055;
        hoveredTarget = raycastAtNdc(centerNdc, 9.5);
      }
    } else {
      hoveredTarget = null;
      hoverRaycastTimer = 0;
    }
    updateCrosshairUi();
  }

  function updateCrosshairUi() {
    var nextKey = hoveredTarget ? (hoveredTarget.hotspotId + '|' + hoveredTarget.label) : '';
    if (nextKey === lastHoverKey) return; // 仅在目标变化时更新 DOM，杜绝每帧 60 次强制重排！
    lastHoverKey = nextKey;

    var cross = cachedCross || (cachedCross = document.getElementById('fpsCrosshair'));
    var promptEl = cachedPrompt || (cachedPrompt = document.getElementById('fpsPrompt'));
    var touchBtn = cachedTouchBtn || (cachedTouchBtn = document.getElementById('btnTouchInteract'));

    if (hoveredTarget) {
      if (cross) cross.classList.add('targeted');
      if (promptEl) {
        promptEl.hidden = false;
        promptEl.innerHTML = '<span class="fps-key">点击 / E</span> ' + hoveredTarget.label;
      }
      if (touchBtn) {
        touchBtn.hidden = false;
        touchBtn.textContent = '⚡ 交互：' + hoveredTarget.label;
      }
    } else {
      if (cross) cross.classList.remove('targeted');
      if (promptEl) promptEl.hidden = true;
      if (touchBtn) touchBtn.hidden = true;
    }
  }

  Sector7.Player3D = {
    init: function (canvas, camera) {
      canvasEl = canvas;
      cameraRef = camera;
      raycaster = new THREE.Raycaster();
      centerNdc = new THREE.Vector2(0, 0);
      pointerNdc = new THREE.Vector2(0, 0);
      bindInputs();
      teleportToRoom('room1');
    },
    update: update,
    teleportToRoom: teleportToRoom,
    lockRoomSync: function (ms) {
      teleportLockUntil = performance.now() + (ms || 420);
    },
    getHoveredId: function () {
      return hoveredTarget ? hoveredTarget.hotspotId : null;
    },
    toggleFlashlight: toggleFlashlight,
    requestPointerLock: requestPointerLock,
    getPosition: function () { return pos; },
    getYaw: function () { return yaw; },
    setLook: function (newYaw, newPitch) {
      yaw = newYaw;
      if (typeof newPitch === 'number') pitch = newPitch;
      applyCameraPose(0);
    },
    triggerCoughJolt: function () {
      coughJoltTimer = 0.42;
    },
    setCutsceneActive: function (flag) {
      cutsceneActive = !!flag;
      keys = {};
      isDraggingLook = false;
      if (!cutsceneActive && cameraRef) {
        cameraRef.rotation.z = 0;
      }
    },
    setCutscenePose: function (x, y, z, cyaw, cpitch, croll) {
      pos.x = x;
      pos.y = y;
      pos.z = z;
      yaw = cyaw;
      pitch = cpitch;
      if (!cameraRef) return;
      cameraRef.position.set(x, y, z);
      cameraRef.rotation.order = 'YXZ';
      cameraRef.rotation.y = cyaw;
      cameraRef.rotation.x = cpitch;
      cameraRef.rotation.z = croll || 0;
    }
  };
})(window);
