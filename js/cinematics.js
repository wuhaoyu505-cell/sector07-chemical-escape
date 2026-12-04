/* ==========================================================================
   cinematics.js — 第一人称交互动作动画（戴面罩/手持灭火器喷粉）与错选昏迷 CG + 存档回溯系统
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  var running = false;
  var rafId = null;
  var pendingCheckpoint = null;

  function getEls() {
    return {
      mask: document.getElementById('scbaMaskOverlay'),
      layer: document.getElementById('cinematicLayer'),
      fx: document.getElementById('cineFx'),
      blackout: document.getElementById('cineBlackout'),
      caption: document.getElementById('cineCaption'),
      recHud: document.getElementById('cineRecHud'),
      camText: document.getElementById('cineCamText'),
      btnSkip: document.getElementById('btnSkipIntro'),
      gameShell: document.getElementById('gameShell'),
      cpBackdrop: document.getElementById('checkpointBackdrop'),
      cpBadge: document.getElementById('cpBadge'),
      cpBody: document.getElementById('cpBody'),
      btnReturn: document.getElementById('btnReturnCheckpoint')
    };
  }

  function clearFx() {
    var els = getEls();
    if (!els.layer) return;
    els.layer.classList.remove('active');
    els.fx.className = 'cine-fx';
    els.blackout.classList.remove('on');
    els.caption.classList.remove('show');
    els.caption.textContent = '';
    if (els.recHud) els.recHud.hidden = true;
    if (els.btnSkip) els.btnSkip.hidden = true;
  }

  function setCaption(text) {
    var els = getEls();
    if (!els.caption) return;
    if (text) {
      els.caption.textContent = text;
      els.caption.classList.add('show');
    } else {
      els.caption.classList.remove('show');
    }
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  // 通用第一人称 3D 镜头关键帧动画驱动器
  function runScript(durationMs, onFrame, onDone) {
    if (rafId) cancelAnimationFrame(rafId);
    running = true;
    if (Sector7.Player3D && Sector7.Player3D.setCutsceneActive) {
      Sector7.Player3D.setCutsceneActive(true);
    }
    var start = performance.now();
    function tick(now) {
      var elapsed = now - start;
      var t = Math.min(1, elapsed / durationMs);
      onFrame(t, elapsed / 1000);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        if (onDone) onDone();
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------------
     0. 开场 13 秒实机 3D 剧情演绎视频（4 组厂区监控/过场运镜 + 可随时跳过）
     ------------------------------------------------------------------------ */
  var introSkipCallback = null;

  function stopIntroVideo() {
    if (!introSkipCallback) return;
    var cb = introSkipCallback;
    introSkipCallback = null;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    var els = getEls();
    if (els.gameShell) els.gameShell.classList.remove('intro-cinema-mode');
    running = false;
    clearFx();
    if (Sector7.Player3D && Sector7.Player3D.setCutsceneActive) {
      Sector7.Player3D.setCutsceneActive(false);
    }
    if (Sector7.World3D) {
      Sector7.World3D.setFlashlight(true);
      setTimeout(function () { Sector7.World3D.resize(); }, 30);
    }
    cb();
  }

  function playIntroStoryVideo(onComplete) {
    var els = getEls();
    var zs = (Sector7.World3D && Sector7.World3D.Z_SHIFT) || -14.0;
    var cam = Sector7.World3D && Sector7.World3D.getCamera ? Sector7.World3D.getCamera() : null;

    if (els.gameShell) {
      els.gameShell.classList.remove('title-bg-mode');
      els.gameShell.classList.add('intro-cinema-mode');
    }
    if (Sector7.World3D) {
      Sector7.World3D.setTitlePreview(false);
      Sector7.World3D.setFlashlight(false);
      Sector7.World3D.resize();
    }

    if (els.layer) els.layer.classList.add('active');
    if (els.recHud) els.recHud.hidden = false;
    if (els.btnSkip) els.btnSkip.hidden = false;

    Sector7.Audio.klaxon(1.0);
    var shot2Klaxon = false;
    var shot4Click = false;
    introSkipCallback = onComplete || function () {};

    runScript(13200, function (t) {
      if (!cam) return;
      if (t < 0.26) {
        // 镜头 1：雨夜室外 2 号液氯储罐区微漏 + 风向标
        var u1 = t / 0.26;
        if (els.camText) els.camText.textContent = 'CAM-05 · 室外液氯储罐区 // 02:11:08';
        setCaption('凌晨 02:11 · 七号精细化工厂 2 号液氯储罐输出阀突发微漏，黄绿色剧毒氯气顺西北风贴地蔓延……');
        cam.position.set(lerp(2.5, 5.2, u1), lerp(3.8, 2.5, u1), lerp(-36.5 + zs, -41.5 + zs, u1));
        cam.lookAt(8.5, 2.2, -44.2 + zs);
      } else if (t < 0.52) {
        // 镜头 2：反应釜区 380V 配电柜电弧短路燃起立体火焰
        var u2 = (t - 0.26) / 0.26;
        if (!shot2Klaxon) {
          shot2Klaxon = true;
          Sector7.Audio.klaxon(1.1);
        }
        if (els.camText) els.camText.textContent = 'CAM-02 · 反应釜与配电区 // 02:13:22';
        setCaption('02:13 · 潮湿气流引发 380V 配电柜电弧短路起火，应急红灯全面亮起，火势逼近高压反应釜……');
        cam.position.set(lerp(1.4, -0.9, u2), lerp(2.5, 1.55, u2), lerp(-8.2, -10.5, u2));
        cam.lookAt(-3.1, 1.45, -13.1);
      } else if (t < 0.76) {
        // 镜头 3：危化品防爆库房（GHS货架与金属钠围堰）封锁落闸
        var u3 = (t - 0.52) / 0.24;
        if (els.camText) els.camText.textContent = 'CAM-03 · Ex 防爆危化库 // 02:14:00';
        setCaption('02:14 · 全厂触发二级安全联锁封锁！所有气密通道自动闭锁，防爆库房与气闸室多项隐患叠加……');
        cam.position.set(lerp(2.8, -0.4, u3), lerp(2.6, 1.7, u3), lerp(-21.8, -26.5, u3));
        cam.lookAt(-3.6, 1.15, -27.5);
      } else {
        // 镜头 4：切入中控值班室，缓缓推入当班安全巡检员第一人称视角并开启手电筒！
        var u4 = easeInOut((t - 0.76) / 0.24);
        if (els.camText) els.camText.textContent = 'BODYCAM-07 · 值班安全巡检员 // 02:14:15';
        setCaption('你是当班安全巡检员。严守国家化工安全标准，完成防护、灭火、隔离、处置并沿上风向撤离！');
        var cx = lerp(-2.4, 0, u4);
        var cy = lerp(2.35, 1.65, u4);
        var cz = lerp(1.4, 3.1, u4);
        cam.position.set(cx, cy, cz);
        cam.lookAt(lerp(-0.5, 0, u4), lerp(1.25, 1.45, u4), lerp(-1.2, -5.2, u4));
        if (u4 > 0.78 && !shot4Click) {
          shot4Click = true;
          if (Sector7.World3D) Sector7.World3D.setFlashlight(true);
        }
      }
    }, function () {
      stopIntroVideo();
    });
  }

  /* ------------------------------------------------------------------------
     1. 动作演出：第一人称双手举戴 SCBA 防毒面罩（3.2 秒完整动作：双手托举 3D 面罩 -> 扣紧头带 -> 气密供气视界）
     ------------------------------------------------------------------------ */
  function playMaskDon(onDone) {
    if (running) {
      if (onDone) onDone();
      return;
    }
    var els = getEls();
    Sector7.Audio.maskDon();
    if (els.layer) els.layer.classList.add('active');
    setCaption('双手举起 SCBA 正压式空气呼吸器全面罩，对准面部扣合……');

    var pStart = Sector7.Player3D ? Sector7.Player3D.getPosition() : { x: 0, y: 1.65, z: 3.1 };
    var startYaw = Sector7.Player3D ? Sector7.Player3D.getYaw() : 0;
    var visorTriggered = false;

    runScript(3200, function (t) {
      if (Sector7.World3D && Sector7.World3D.setMaskDonProgress) {
        Sector7.World3D.setMaskDonProgress(t);
      }
      // 模拟双手戴面罩时头部微微仰起、拉紧束带与气密深呼吸的自然体感微晃
      var pitchLift = t < 0.44 ? (t / 0.44) * 0.14 : (t < 0.74 ? 0.14 : 0.14 * (1 - (t - 0.74) / 0.26));
      var strapRoll = (t > 0.44 && t < 0.74) ? Math.sin((t - 0.44) * Math.PI * 6) * 0.025 : 0;
      if (Sector7.Player3D && Sector7.Player3D.setCutscenePose) {
        Sector7.Player3D.setCutscenePose(pStart.x, pStart.y, pStart.z, startYaw, -0.04 + pitchLift, strapRoll);
      }

      if (t >= 0.56 && !visorTriggered) {
        visorTriggered = true;
        setCaption('正在拉紧头带束紧气密圈……打开正压供气阀，气密测试正常！');
        if (els.mask) {
          els.mask.classList.remove('equipped', 'donning');
          void els.mask.offsetWidth;
          els.mask.classList.add('donning');
        }
      }
    }, function () {
      running = false;
      if (Sector7.World3D && Sector7.World3D.setMaskDonProgress) {
        Sector7.World3D.setMaskDonProgress(null);
      }
      if (els.mask) {
        els.mask.classList.remove('donning');
        els.mask.classList.add('equipped');
      }
      if (Sector7.Player3D && Sector7.Player3D.setCutsceneActive) {
        Sector7.Player3D.setCutsceneActive(false);
      }
      clearFx();
      if (onDone) onDone();
    });
  }

  /* ------------------------------------------------------------------------
     1B. 动作演出：重型防爆气密门液压滑开特写动画（绿灯亮起 + 门缝泄压白雾 + 门扇缓缓滑开）
     ------------------------------------------------------------------------ */
  function playDoorOpen(doorId, onDone) {
    if (running) {
      if (onDone) onDone();
      return;
    }
    var zs = (Sector7.World3D && Sector7.World3D.Z_SHIFT) || -14.0;
    var doorMap = {
      r1_door: { doorZ: -5.5, camX: 0.4, camZ: -2.2, title: '中控室重型气密门液压解锁开启中……' },
      r2_door: { doorZ: -19.5, camX: 0.2, camZ: -15.6, title: '反应釜区气闸滑门液压解锁开启中……' },
      rh_door: { doorZ: -33.5, camX: 0.2, camZ: -29.6, title: 'Ex 防爆气密门解除闭锁，门扇正在滑开……' },
      r3_door: { doorZ: -31.5 + zs, camX: 0.2, camZ: -27.8 + zs, title: '户外高压逃生门联锁解除，通道正在开启……' }
    };
    var cfg = doorMap[doorId];
    if (!cfg) {
      if (onDone) onDone();
      return;
    }

    var els = getEls();
    if (els.layer) els.layer.classList.add('active');
    setCaption(cfg.title);
    if (Sector7.Audio && Sector7.Audio.doorOpenHeavy) {
      Sector7.Audio.doorOpenHeavy();
    }
    if (Sector7.World3D && Sector7.World3D.triggerDoorSteam) {
      Sector7.World3D.triggerDoorSteam(cfg.doorZ);
    }

    var pStart = Sector7.Player3D.getPosition();
    var startX = pStart.x;
    var startY = pStart.y;
    var startZ = pStart.z;
    var startYaw = Sector7.Player3D.getYaw();
    var targetYaw = Math.atan2(-(0 - cfg.camX), -(cfg.doorZ - cfg.camZ));
    // 最短角差归一化避免镜头绕圈
    var dYaw = targetYaw - startYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    var endYaw = startYaw + dYaw;

    runScript(1950, function (t) {
      var u = easeInOut(Math.min(1, t / 0.36));
      var cx = lerp(startX, cfg.camX, u);
      var cz = lerp(startZ, cfg.camZ, u);
      var cyaw = lerp(startYaw, endYaw, u);
      // 液压门滑开时的轻微地面震动体感
      var rumble = (t > 0.18 && t < 0.85) ? Math.sin(t * 75) * 0.006 : 0;
      Sector7.Player3D.setCutscenePose(cx, startY + rumble, cz, cyaw, 0.04, rumble * 0.6);
    }, function () {
      running = false;
      if (Sector7.Player3D && Sector7.Player3D.setCutsceneActive) {
        Sector7.Player3D.setCutsceneActive(false);
      }
      clearFx();
      if (onDone) onDone();
    });
  }

  function resetMaskVisual() {
    var els = getEls();
    if (els.mask) {
      els.mask.classList.remove('donning', 'equipped');
    }
  }

  /* ------------------------------------------------------------------------
     2. 动作演出：第一人称手持 ABC 干粉灭火器，实景喷射 3D 白色干粉流压灭配电柜火焰！
     ------------------------------------------------------------------------ */
  function playExtinguishFire(onDone) {
    if (running) return;
    var els = getEls();
    Sector7.UI.closeModal();
    if (els.layer) els.layer.classList.add('active');
    setCaption('拔下保险销，对准 380V 配电柜火焰根部扫射 ABC 磷酸铵盐干粉……');
    Sector7.Audio.extinguishStream();

    var pStart = Sector7.Player3D.getPosition();
    var startX = pStart.x;
    var startZ = pStart.z;
    var startYaw = Sector7.Player3D.getYaw();

    // 站到起火配电柜正前方安全扑救距离 (-2.3, 1.65, -10.3) 并瞄准火点 (-3.2, 1.25, -13.1)
    var targetX = -2.45;
    var targetZ = -10.45;
    var targetYaw = Math.atan2(-( -3.2 - targetX), -( -13.1 - targetZ)); // 指向配电柜

    if (Sector7.World3D && Sector7.World3D.setExtinguisherSpray) {
      Sector7.World3D.setExtinguisherSpray(true, 1.0);
    }

    runScript(2350, function (t) {
      var moveT = easeInOut(Math.min(1, t / 0.28));
      var cx = lerp(startX, targetX, moveT);
      var cz = lerp(startZ, targetZ, moveT);
      var cyaw = lerp(startYaw, targetYaw, moveT);
      // 喷射时略微左右扫射动作（真实灭火扫射手法！）
      var sweep = t > 0.22 ? Math.sin((t - 0.22) * Math.PI * 5) * 0.08 : 0;
      var fireScale = Math.max(0.02, 1 - Math.max(0, (t - 0.25) / 0.72));

      Sector7.Player3D.setCutscenePose(cx, 1.65, cz, cyaw + sweep, -0.1, 0);
      if (Sector7.World3D && Sector7.World3D.setExtinguisherSpray) {
        Sector7.World3D.setExtinguisherSpray(t > 0.16 && t < 0.94, fireScale);
      }
    }, function () {
      running = false;
      if (Sector7.World3D && Sector7.World3D.setExtinguisherSpray) {
        Sector7.World3D.setExtinguisherSpray(false, 0);
      }
      if (Sector7.Player3D && Sector7.Player3D.setCutsceneActive) {
        Sector7.Player3D.setCutsceneActive(false);
      }
      clearFx();
      if (onDone) onDone();
    });
  }

  /* ------------------------------------------------------------------------
     2B. 动作演出：第一人称手持铍青铜防爆扳手旋开卡死防爆门栓！
     ------------------------------------------------------------------------ */
  function playWrenchTurn(onDone) {
    if (running) return;
    var els = getEls();
    Sector7.UI.closeModal();
    if (els.layer) els.layer.classList.add('active');
    setCaption('使用铍青铜（Be-Cu）无火花防爆扳手安全旋开卡死的防爆门栓……');
    Sector7.Audio.barrelScrape();
    if (Sector7.World3D && Sector7.World3D.setWrenchTurn) {
      Sector7.World3D.setWrenchTurn(true);
    }

    var pStart = Sector7.Player3D.getPosition();
    runScript(1650, function (t) {
      var m = easeInOut(Math.min(1, t / 0.3));
      var cx = lerp(pStart.x, 2.42, m);
      var cz = lerp(pStart.z, -31.15, m);
      var shake = t > 0.28 ? Math.sin(t * 28) * 0.03 : 0;
      Sector7.Player3D.setCutscenePose(cx, 1.56, cz, 0.08 + shake, -0.06, shake * 0.8);
    }, function () {
      running = false;
      if (Sector7.World3D && Sector7.World3D.setWrenchTurn) {
        Sector7.World3D.setWrenchTurn(false);
      }
      if (Sector7.Player3D && Sector7.Player3D.setCutsceneActive) {
        Sector7.Player3D.setCutsceneActive(false);
      }
      clearFx();
      if (onDone) onDone();
    });
  }

  /* ------------------------------------------------------------------------
     3. 动作演出：洗消喷淋水流幕布反馈
     ------------------------------------------------------------------------ */
  function setShowerVisual(active) {
    var els = getEls();
    if (Sector7.World3D && Sector7.World3D.setShowerWater) {
      Sector7.World3D.setShowerWater(active);
    }
    if (els.fx) {
      if (active) els.fx.className = 'cine-fx water-rinse';
      else if (!running) els.fx.className = 'cine-fx';
    }
  }

  /* ------------------------------------------------------------------------
     4. 错选昏迷 / 失能 CG 演出引擎（零血腥合规 + 事故复盘 + 返回本区存档点）
     ------------------------------------------------------------------------ */
  function showCheckpointDebrief(cfg) {
    var els = getEls();
    pendingCheckpoint = cfg;

    var kb = cfg.knowledgeId ? Sector7.KNOWLEDGE[cfg.knowledgeId] : null;
    els.cpBadge.textContent = cfg.badge || 'INCIDENT REPLAY // 生理失能 · 已触发存档保护';

    var html =
      '<div class="cp-incident-tag">⚠ 事故后果模拟（非血腥演练）· 扣减安全值 ' + (cfg.penalty || 15) + '%</div>' +
      '<div class="km-rule-title">' + cfg.title + '</div>' +
      '<div class="km-explain">' + cfg.story + '</div>';

    if (kb) {
      html +=
        '<div class="km-standard">' +
        '  <strong>权威国标规范（#' + kb.index + '）：</strong>' + kb.summary + '<br/>' +
        '  <span style="opacity:0.85;">' + kb.standard + '</span>' +
        '</div>';
    }

    els.cpBody.innerHTML = html;
    els.btnReturn.textContent = cfg.returnBtnText || '↺ 回到当前区域存档点，重新选择';
    els.cpBackdrop.hidden = false;
  }

  function returnToCheckpoint() {
    var els = getEls();
    els.cpBackdrop.hidden = true;
    clearFx();
    running = false;
    if (Sector7.Player3D && Sector7.Player3D.setCutsceneActive) {
      Sector7.Player3D.setCutsceneActive(false);
    }
    var cfg = pendingCheckpoint;
    pendingCheckpoint = null;

    if (cfg) {
      var st = Sector7.State.get();
      // 若安全值已归零，确保回溯后仍能从存档点继续演练（恢复至 50% CAUTION）或进入正常游戏流
      if (st.safety <= 0) {
        st.safety = 50;
        st.ended = false;
      }
      Sector7.Player3D.teleportToRoom(cfg.checkpointRoom || st.currentRoom);
      Sector7.UI.renderHud();
      Sector7.UI.setNarration(
        '已回溯至「' + Sector7.ROOMS[cfg.checkpointRoom || st.currentRoom].title + '」存档点，请结合刚复盘的国标知识重新抉择！',
        'warn',
        '[存档回溯]'
      );
    }
  }

  function playCollapseCutscene(type) {
    if (running) return;
    var els = getEls();
    Sector7.UI.closeModal();
    Sector7.UI.closeKnowledgeCard();
    if (els.layer) els.layer.classList.add('active');

    // 先记录违规扣分（但不直接弹普通知识卡，改由 CG 后的事故复盘面板呈现）
    function recordIncidentPenalty(amount, knowledgeId) {
      var st = Sector7.State.get();
      st.mistakes += 1;
      st.safety = Math.max(10, st.safety - amount); // 保留至 10% 以便顺利回溯存档点重新挑战
      if (knowledgeId) Sector7.State.unlockKnowledge(knowledgeId);
      Sector7.UI.flashAlert();
      Sector7.UI.renderHud();
    }

    // === CG 1：房间 5 强闯东南方厂区主大门（下风向高浓度氯气羽流昏迷）===
    var zs = (Sector7.World3D && Sector7.World3D.Z_SHIFT) || -14.0;
    if (type === 'downwind_chlorine') {
      var evacFails1 = Sector7.State.recordPuzzleMistake('r4_evac');
      recordIncidentPenalty(15, evacFails1 >= 2 ? 'chlorine_evac' : null);
      setCaption('你听信了“常规主大门路宽好跑”的直觉冲向东南大门，空气中突然涌来刺鼻气浪……');
      var faintPlayed = false;

      runScript(4200, function (t) {
        if (t < 0.44) {
          var u = t / 0.44;
          var x = lerp(3.4, 9.4, u);
          var z = lerp(-41.8 + zs, -43.2 + zs, u);
          var bob = Math.sin(u * Math.PI * 8) * 0.05;
          Sector7.Player3D.setCutscenePose(x, 1.65 + bob, z, -Math.PI / 2, -0.05, Math.sin(u * 6) * 0.04);
          if (u > 0.55) els.fx.className = 'cine-fx toxic';
        } else if (t < 0.80) {
          if (!faintPlayed) {
            faintPlayed = true;
            Sector7.Audio.collapseFaint();
            setCaption('强烈刺激性毒雾瞬间袭来，胸闷眩晕，视野失焦，身体不受控制地倒向地面……');
          }
          var d = easeInOut((t - 0.44) / 0.36);
          var y = lerp(1.65, 0.34, d);
          var roll = lerp(0, 0.68, d);
          var pitch = lerp(-0.05, 0.32, d);
          Sector7.Player3D.setCutscenePose(9.4 + d * 0.6, y, -43.2 + zs, -Math.PI / 2 + d * 0.25, pitch, roll);
        } else {
          els.blackout.classList.add('on');
          setCaption('[生理失能] 在东南主大门通道陷入昏迷，演练系统自动回溯存档……');
        }
      }, function () {
        showCheckpointDebrief({
          checkpointRoom: 'room4',
          penalty: 15,
          knowledgeId: evacFails1 >= 2 ? 'chlorine_evac' : null,
          badge: 'INCIDENT CG // 撤离路线失误导致昏迷',
          title: '强闯东南方厂区主大门后吸入毒雾昏迷',
          story: evacFails1 >= 2
            ? '高杆红白风向标正被西北风吹向右侧（东南方）！顺风奔跑正好追着有毒氯气羽流吸入高浓度毒气；且氯气比空气重会沉积低洼处。请回到存档点，沿左侧钢梯撤至「西北上风侧高架平台」！'
            : '尽管东南主大门平时是宽阔的常规出厂通道，但你在冲向大门的过程中遭遇了高浓度刺激性气浪迅速失能！本次不直接公布结论，请回到存档点仔细观察高杆风向标并查阅《氯气 SDS》重新抉择（累计误判 2 次将解锁详细规程结论）。',
          returnBtnText: '↺ 回到厂区通道存档点，重新选择撤离路线'
        });
      });
      return;
    }

    // === CG 2：房间 5 钻入地下综合管廊捷径（低洼氯气沉积窒息昏迷）===
    if (type === 'culvert_chlorine') {
      var evacFails2 = Sector7.State.recordPuzzleMistake('r4_evac');
      recordIncidentPenalty(15, evacFails2 >= 2 ? 'chlorine_evac' : null);
      setCaption('你沿着台阶快步走入看似避风避雨的地下封闭管廊，越往下走空气越显浑浊沉闷……');
      var faintPlayed2 = false;

      runScript(4200, function (t) {
        if (t < 0.45) {
          var u = t / 0.45;
          var z = lerp(-43.6 + zs, -47.8 + zs, u);
          var y = lerp(1.65, 0.72, u);
          var bob = Math.sin(u * Math.PI * 7) * 0.04;
          Sector7.Player3D.setCutscenePose(0, y + bob, z, 0, -0.22 + u * 0.1, Math.sin(u * 5) * 0.04);
          if (u > 0.42) els.fx.className = 'cine-fx toxic';
        } else if (t < 0.80) {
          if (!faintPlayed2) {
            faintPlayed2 = true;
            Sector7.Audio.collapseFaint();
            setCaption('地下管廊内异常憋闷刺鼻！视线迅速模糊发黑，身体缓缓倒在台阶上……');
          }
          var d = easeInOut((t - 0.45) / 0.35);
          var y2 = lerp(0.72, 0.2, d);
          var roll = lerp(0, -0.72, d);
          var pitch = lerp(-0.12, 0.38, d);
          Sector7.Player3D.setCutscenePose(0.25 * d, y2, -47.8 + zs - d * 0.4, -0.2 * d, pitch, roll);
        } else {
          els.blackout.classList.add('on');
          setCaption('[生理失能] 在地下综合管廊内陷入昏迷，演练系统自动回溯存档……');
        }
      }, function () {
        showCheckpointDebrief({
          checkpointRoom: 'room4',
          penalty: 15,
          knowledgeId: evacFails2 >= 2 ? 'chlorine_evac' : null,
          badge: 'INCIDENT CG // 地下通道失能昏迷',
          title: '钻入地下封闭管廊后缺氧中毒昏迷',
          story: evacFails2 >= 2
            ? '液氯气化后相对蒸气密度高达 2.48（远重于空气），泄漏后会迅速沉降至地沟、地下室与地下管廊形成致命高浓度积聚区！且东南主大门处于下风向，请回到存档点沿左侧钢梯撤至「西北上风侧高架平台」！'
            : '虽然地下综合管廊看似密闭防风避雨，但进入台阶下方不久便出现严重窒息与中毒失能！本次不直接公布结论，请回到存档点重新查阅《氯气 SDS》中的蒸气密度并结合风向标独立判断（累计误判 2 次将解锁详细规程结论）。',
          returnBtnText: '↺ 回到厂区通道存档点，重新选择撤离路线'
        });
      });
      return;
    }

    // === CG 3：房间 2 带电火灾误用导电灭火器/金属喷筒 CO2（高压电弧触电晕厥 CG）===
    if (type === 'electric_shock') {
      recordIncidentPenalty(15, 'class_e_fire');
      els.fx.className = 'cine-fx electric';
      Sector7.Audio.electricShock();
      setCaption('危险！导电介质/裸露金属喷筒瞬间引燃 380V 高压电弧回流！');

      runScript(3100, function (t) {
        if (t < 0.32) {
          var shakeX = (Math.random() - 0.5) * 0.16;
          var shakeY = (Math.random() - 0.5) * 0.12;
          Sector7.Player3D.setCutscenePose(-2.5 + shakeX, 1.65 + shakeY, -10.6 + t * 1.4, 0.28, -0.05, (Math.random() - 0.5) * 0.18);
        } else if (t < 0.76) {
          els.fx.className = 'cine-fx hypoxia';
          var d = easeInOut((t - 0.32) / 0.44);
          Sector7.Player3D.setCutscenePose(-2.3, lerp(1.65, 0.32, d), -10.1 + d * 0.5, 0.28 + d * 0.2, lerp(-0.05, 0.32, d), lerp(0, 0.62, d));
          setCaption('电击冲击导致短暂晕厥，倒在防滑钢格栅地板上……');
        } else {
          els.blackout.classList.add('on');
          setCaption('[生理失能] E 类带电火灾触电事故，正在回溯至反应釜区存档点……');
        }
      }, function () {
        showCheckpointDebrief({
          checkpointRoom: 'room2',
          penalty: 15,
          knowledgeId: 'class_e_fire',
          badge: 'INCIDENT CG // E 类带电火灾导电触电晕厥',
          title: '误用导电灭火介质或金属喇叭喷筒 CO₂ 导致触电',
          story:
            '380V 配电柜带电起火属于 E 类火灾！普通水枪与泡沫液导电，而 #03 号老旧 CO₂ 灭火器装有裸露金属喇叭喷筒，依据 GB 50140-2005 第 4.2.5 条严禁用于带电火灾！请返回存档点，通过「检查细节」选用带绝缘软管的 ABC 干粉灭火器。',
          returnBtnText: '↺ 回到反应釜区存档点，重新选择灭火器'
        });
      });
      return;
    }

    // === NEW CG 4：房间 3 金属钠遇水剧烈放氢爆燃晕厥 CG ===
    if (type === 'sodium_water_flash') {
      recordIncidentPenalty(15, 'hazmat_storage');
      els.fx.className = 'cine-fx electric';
      Sector7.Audio.electricShock();
      setCaption('危险！水流接触金属钠瞬间剧烈反应（2Na+2H₂O→H₂↑+大量热）引发氢气爆燃！');

      runScript(3200, function (t) {
        if (t < 0.35) {
          var sx = (Math.random() - 0.5) * 0.18;
          Sector7.Player3D.setCutscenePose(-1.6 + sx, 1.65, -26.2 + t * 2.2, 0.35, -0.2, (Math.random() - 0.5) * 0.16);
        } else if (t < 0.78) {
          els.fx.className = 'cine-fx hypoxia';
          var d = easeInOut((t - 0.35) / 0.43);
          setCaption('氢气闪爆冲击波令你失衡倒地，意识短暂中断……');
          Sector7.Player3D.setCutscenePose(-1.2, lerp(1.65, 0.32, d), -25.4 + d * 0.6, 0.5, lerp(-0.2, 0.32, d), lerp(0, -0.65, d));
        } else {
          els.blackout.classList.add('on');
          setCaption('[生理失能] 金属钠遇水爆燃事故，正在回溯至危化品库房存档点……');
        }
      }, function () {
        showCheckpointDebrief({
          checkpointRoom: 'room_hazmat',
          penalty: 15,
          knowledgeId: 'hazmat_storage',
          badge: 'INCIDENT CG // D类遇湿易燃金属钠遇水爆燃',
          title: '用水冲洗渗漏金属钠，引发剧烈放氢爆燃',
          story:
            '金属钠属于遇水放出易燃气体的 D 类高危物质，遇水瞬间生成大量易爆氢气并剧烈放热引发爆燃！严禁用水、泡沫及普通 CO₂ 处置，请回到库房存档点改用旁侧「消防干砂箱」的干燥黄沙覆盖隔绝空气。',
          returnBtnText: '↺ 回到危化品库房存档点，改用干砂覆盖'
        });
      });
      return;
    }

    // === NEW CG 5：房间 3 Ex 防爆区误用普通碳钢扳手产生火花闪爆 CG ===
    if (type === 'explosion_spark') {
      recordIncidentPenalty(15, 'ex_tools');
      els.fx.className = 'cine-fx electric';
      Sector7.Audio.electricShock();
      setCaption('铿锵一声！普通碳钢扳手摩擦金属门栓迸发高温机械火花，引燃丙酮易燃蒸气！');

      runScript(3200, function (t) {
        if (t < 0.34) {
          var sx = (Math.random() - 0.5) * 0.18;
          Sector7.Player3D.setCutscenePose(2.1 + sx, 1.65, -31.0 + t * 2.4, -0.1, -0.05, (Math.random() - 0.5) * 0.2);
        } else if (t < 0.78) {
          els.fx.className = 'cine-fx hypoxia';
          var d = easeInOut((t - 0.34) / 0.44);
          setCaption('防爆区蒸气闪爆引发剧烈眩晕，缓缓倒在库房地面……');
          Sector7.Player3D.setCutscenePose(1.9, lerp(1.65, 0.32, d), -30.2 + d * 0.6, -0.35, lerp(-0.05, 0.34, d), lerp(0, 0.66, d));
        } else {
          els.blackout.classList.add('on');
          setCaption('[生理失能] Ex 防爆区违规使用铁器火花闪爆，正在回溯至库房存档点……');
        }
      }, function () {
        showCheckpointDebrief({
          checkpointRoom: 'room_hazmat',
          penalty: 15,
          knowledgeId: 'ex_tools',
          badge: 'INCIDENT CG // Ex 防爆区铁器机械火花闪爆',
          title: '在 Ex 易燃蒸气防爆区误用普通高碳钢扳手',
          story:
            '本库房存在挥发性丙酮易燃蒸气（GB 50058 爆炸危险环境），普通 45# 碳钢扳手撞击摩擦极易产生机械火花引燃混合蒸气！请返回存档点，通过「检查」甄别并取用金铜色「铍青铜（Be-Cu）无火花防爆扳手」。',
          returnBtnText: '↺ 回到危化品库房存档点，换用防爆铜扳手'
        });
      });
      return;
    }

    // === CG 6：房间 4 (room3) 气体未达标强开高压气闸（缺氧中毒昏迷 CG）===
    if (type === 'hypoxia_airlock') {
      recordIncidentPenalty(15, 'gas_detection');
      els.fx.className = 'cine-fx hypoxia';
      Sector7.Audio.collapseFaint();
      setCaption('强行解锁未通风气闸——氧含量仅 17.6%（严重缺氧）且有毒氯气超标！');

      runScript(3300, function (t) {
        if (t < 0.35) {
          var u = t / 0.35;
          Sector7.Player3D.setCutscenePose(Math.sin(u * 8) * 0.14, 1.65 - u * 0.1, lerp(-28.4 + zs, -30.2 + zs, u), 0, -0.05, Math.sin(u * 6) * 0.12);
        } else if (t < 0.78) {
          var d = easeInOut((t - 0.35) / 0.43);
          setCaption('缺氧与毒气引发剧烈眩晕，视野缩成黑圈，重重倒在洗消间瓷砖地面……');
          Sector7.Player3D.setCutscenePose(0.15 * d, lerp(1.55, 0.3, d), -30.2 + zs, -0.18 * d, lerp(-0.05, 0.28, d), lerp(0, -0.66, d));
        } else {
          els.blackout.classList.add('on');
          setCaption('[生理失能] 受限气闸缺氧窒息晕厥，正在回溯至洗消气闸存档点……');
        }
      }, function () {
        showCheckpointDebrief({
          checkpointRoom: 'room3',
          penalty: 15,
          knowledgeId: 'gas_detection',
          badge: 'INCIDENT CG // 受限空间缺氧昏迷',
          title: '未先通风检测便强行开启气闸导致缺氧昏迷',
          story:
            '受限/密闭气闸内当前氧含量仅 17.6%（低于 GB 30871-2022 规定的 19.5% 红线）且氯气、可燃气均超标！必须严格遵循「先通风、再检测、后开启」，启动强排风机待数值全部进入绿区后再开门。',
          returnBtnText: '↺ 回到洗消气闸存档点，先通风再检测'
        });
      });
    }
  }

  function init() {
    var els = getEls();
    if (els.btnReturn) {
      els.btnReturn.addEventListener('click', function () {
        Sector7.Audio.click();
        returnToCheckpoint();
      });
    }
    if (els.btnSkip) {
      els.btnSkip.addEventListener('click', function () {
        Sector7.Audio.click();
        stopIntroVideo();
      });
    }
    global.addEventListener('keydown', function (e) {
      if (introSkipCallback && (e.code === 'Space' || e.code === 'Enter' || e.key === 'Escape')) {
        e.preventDefault();
        stopIntroVideo();
      }
    });
  }

  Sector7.Cinematics = {
    init: init,
    isRunning: function () { return running; },
    playIntroStoryVideo: playIntroStoryVideo,
    stopIntroVideo: stopIntroVideo,
    playMaskDon: playMaskDon,
    playDoorOpen: playDoorOpen,
    resetMaskVisual: resetMaskVisual,
    playExtinguishFire: playExtinguishFire,
    playWrenchTurn: playWrenchTurn,
    setShowerVisual: setShowerVisual,
    playCollapseCutscene: playCollapseCutscene
  };
})(window);
