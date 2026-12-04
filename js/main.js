/* ==========================================================================
   main.js — 第一人称 3D 场景初始化、事件绑定与状态订阅同步
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});
  var worldInitialized = false;

  function ensureWorldReady() {
    if (!worldInitialized) {
      worldInitialized = Sector7.World3D.init();
      if (!worldInitialized) {
        Sector7.UI.setNarration('当前浏览器未启用 WebGL 3D 渲染，请使用新版 Chrome / Edge / Safari 浏览器打开。', 'danger', '[渲染提示]');
      }
    } else {
      Sector7.World3D.resize();
    }
  }

  function openTitleGuide() {
    var html =
      '<div class="puzzle-intro">' +
      '  <strong>第一人称 3D 操作说明：</strong><br/>' +
      '  1. <strong>桌面端</strong>：<code>W/A/S/D</code> 或方向键自由行走；鼠标按住拖拽即可 360° 环顾四周（也可点右上角「🔒 锁视角」开启纯 FPS 鼠标锁定）；准星对准设备按 <code>E</code> 或直接左键点击 3D 物体即可交互；按 <code>F</code> 开关手电筒；<br/>' +
      '  2. <strong>移动端</strong>：左下角虚拟摇杆自由走动，手指在画面滑动旋转视角，直接点按 3D 物体或右下角「⚡ 交互」按钮即可操作；<br/>' +
      '  3. 气密门解锁后会<strong>在 3D 场景中自动滑开</strong>，既可直接走入下一区域，也可点击左上角 <code>R1-R4</code> 快捷传送；<br/>' +
      '  4. 顶部<strong>心电图（ECG）</strong>代表安全状态（FINE → CAUTION → DANGER），每次违规操作弹出权威现行国标知识卡，随时可点「📻 提示」呼叫对讲机。' +
      '</div>' +
      '<div class="kb-list">' +
      Sector7.KNOWLEDGE_ORDER.map(function (kid) {
        var kb = Sector7.KNOWLEDGE[kid];
        return '<div class="kb-card"><h4>#' + kb.index + ' ' + kb.title + '</h4><span class="kb-std-tag">' + kb.standard + '</span></div>';
      }).join('') +
      '</div>';
    Sector7.UI.openModal('BRIEFING', '3D 第一人称操作说明与国标依据总览', html);
  }

  function enterPlayableGame(withIntroVideo) {
    var dom = Sector7.UI.dom();
    dom.titleScreen.hidden = true;
    ensureWorldReady();
    Sector7.Audio.startAmbience();

    function beginMission() {
      dom.gameShell.classList.remove('title-bg-mode', 'intro-cinema-mode');
      if (Sector7.World3D) {
        Sector7.World3D.setTitlePreview(false);
        Sector7.World3D.setFlashlight(true);
      }
      Sector7.State.resetAll();
      setTimeout(function () {
        if (Sector7.World3D) Sector7.World3D.resize();
      }, 45);
    }

    if (withIntroVideo && Sector7.Cinematics && Sector7.Cinematics.playIntroStoryVideo) {
      Sector7.Cinematics.playIntroStoryVideo(beginMission);
    } else {
      beginMission();
    }
  }

  function isTouchMobile() {
    return /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(navigator.userAgent || '');
  }

  // 自动检测手机竖屏（含微信内置浏览器、iPhone Safari、锁定竖屏的安卓机），直接启用 90° 强制全屏横屏渲染！
  function syncMobileLandscapeMode() {
    var vw = global.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = global.innerHeight || document.documentElement.clientHeight || 768;
    var shouldForce = vw <= 760 && vh > vw;
    var isNativeMobileLand = vh <= 540 && vw > vh;
    document.documentElement.classList.toggle('force-landscape-html', shouldForce);
    document.body.classList.toggle('force-landscape', shouldForce);
    document.body.classList.toggle('mobile-landscape', shouldForce || isNativeMobileLand);
    setTimeout(function () {
      if (Sector7.World3D) Sector7.World3D.resize();
    }, 60);
  }

  function tryEnterLandscape() {
    try {
      var el = document.documentElement;
      var req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      var p = req ? req.call(el) : null;
      var lock = function () {
        try {
          if (global.screen && global.screen.orientation && global.screen.orientation.lock) {
            var lp = global.screen.orientation.lock('landscape');
            if (lp && lp.catch) lp.catch(function () {});
          }
        } catch (e) {}
        syncMobileLandscapeMode();
      };
      if (p && p.then) {
        p.then(lock).catch(lock);
      } else {
        lock();
      }
    } catch (e) {}
  }

  function bindGlobalEvents() {
    var dom = Sector7.UI.dom();

    syncMobileLandscapeMode();
    global.addEventListener('resize', syncMobileLandscapeMode);
    global.addEventListener('orientationchange', function () {
      setTimeout(syncMobileLandscapeMode, 140);
    });

    var btnLandscape = document.getElementById('btnEnterLandscape');
    if (btnLandscape) {
      btnLandscape.addEventListener('click', function () {
        tryEnterLandscape();
        document.body.classList.add('allow-portrait');
      });
    }
    var btnDismissRotate = document.getElementById('btnDismissRotate');
    if (btnDismissRotate) {
      btnDismissRotate.addEventListener('click', function () {
        document.body.classList.add('allow-portrait');
        setTimeout(function () {
          if (Sector7.World3D) Sector7.World3D.resize();
        }, 60);
      });
    }

    // 玩家自拟 ID 校验 + 预填上次记录
    var idInput = document.getElementById('playerIdInput');
    var idErr = document.getElementById('playerIdError');
    if (idInput && Sector7.Leaderboard) {
      idInput.value = Sector7.Leaderboard.getPlayerId() || '';
      idInput.addEventListener('input', function () {
        if (idErr) idErr.hidden = true;
        idInput.classList.remove('input-error');
      });
    }

    function requirePlayerId() {
      if (!idInput) return true;
      var val = idInput.value.trim();
      if (!val) {
        Sector7.Audio.alarm();
        if (idErr) idErr.hidden = false;
        idInput.classList.add('input-error');
        idInput.focus();
        return false;
      }
      if (idErr) idErr.hidden = true;
      idInput.classList.remove('input-error');
      if (Sector7.Leaderboard) Sector7.Leaderboard.setPlayerId(val);
      Sector7.State.setPlayerId(val);
      return true;
    }

    var btnRefreshLb = document.getElementById('btnRefreshLeaderboard');
    if (btnRefreshLb) {
      btnRefreshLb.addEventListener('click', function () {
        Sector7.Audio.click();
        btnRefreshLb.disabled = true;
        btnRefreshLb.textContent = '同步中…';
        if (Sector7.Leaderboard && Sector7.Leaderboard.syncFromCloud) {
          Sector7.Leaderboard.syncFromCloud(function () {
            btnRefreshLb.disabled = false;
            btnRefreshLb.textContent = '🔄 刷新云端榜单';
          });
        }
      });
    }

    var btnFullLb = document.getElementById('btnOpenFullLeaderboard');
    if (btnFullLb) {
      btnFullLb.addEventListener('click', function () {
        Sector7.Audio.click();
        if (Sector7.Leaderboard) Sector7.Leaderboard.openFullLeaderboardModal();
      });
    }

    // 移动端左侧半透明可折叠提示小窗 & 装备箱清晰弹出层开关
    var btnMobHint = document.getElementById('btnMobileHintDrawer');
    var btnCloseNar = document.getElementById('btnCloseNarration');
    var mobDot = document.getElementById('mobileHintDot');
    var btnMobBag = document.getElementById('btnMobileBagDrawer');
    var btnCloseBag = document.getElementById('btnCloseMobileBag');
    var dockEl = document.querySelector('.tactical-dock');

    function closeMobileBag() {
      if (dockEl) dockEl.classList.remove('bag-open');
      if (btnMobBag) btnMobBag.classList.remove('active');
    }

    if (btnMobHint && dom.narrationBar) {
      btnMobHint.addEventListener('click', function (e) {
        e.stopPropagation();
        Sector7.Audio.click();
        closeMobileBag();
        var open = dom.narrationBar.classList.toggle('drawer-open');
        btnMobHint.classList.toggle('active', open);
        if (open && mobDot) mobDot.hidden = true;
      });
    }
    if (btnCloseNar && dom.narrationBar) {
      btnCloseNar.addEventListener('click', function (e) {
        e.stopPropagation();
        Sector7.Audio.click();
        dom.narrationBar.classList.remove('drawer-open');
        if (btnMobHint) btnMobHint.classList.remove('active');
      });
    }
    if (btnMobBag && dockEl) {
      btnMobBag.addEventListener('click', function (e) {
        e.stopPropagation();
        Sector7.Audio.click();
        if (dom.narrationBar) dom.narrationBar.classList.remove('drawer-open');
        if (btnMobHint) btnMobHint.classList.remove('active');
        var open = dockEl.classList.toggle('bag-open');
        btnMobBag.classList.toggle('active', open);
      });
    }
    if (btnCloseBag) {
      btnCloseBag.addEventListener('click', function (e) {
        e.stopPropagation();
        Sector7.Audio.click();
        closeMobileBag();
      });
    }

    document.getElementById('btnStartGame').addEventListener('click', function () {
      if (!requirePlayerId()) return;
      Sector7.Audio.click();
      enterPlayableGame(true);
    });

    var btnQuick = document.getElementById('btnQuickStart');
    if (btnQuick) {
      btnQuick.addEventListener('click', function () {
        if (!requirePlayerId()) return;
        Sector7.Audio.click();
        enterPlayableGame(false);
      });
    }

    document.getElementById('btnShowGuideFromTitle').addEventListener('click', function () {
      Sector7.Audio.click();
      openTitleGuide();
    });

    var btnFlash = document.getElementById('btnFlashlight');
    if (btnFlash) {
      btnFlash.addEventListener('click', function () {
        if (Sector7.Player3D) Sector7.Player3D.toggleFlashlight();
      });
    }

    var btnQuality = document.getElementById('btnQuality');
    var qualityLabel = document.getElementById('qualityLabel');
    if (btnQuality) {
      btnQuality.addEventListener('click', function () {
        Sector7.Audio.click();
        if (Sector7.World3D && Sector7.World3D.toggleQuality) {
          var ultra = Sector7.World3D.toggleQuality();
          btnQuality.classList.toggle('active-toggle', ultra);
          if (qualityLabel) qualityLabel.textContent = ultra ? '超清' : '均衡';
          Sector7.UI.setNarration(
            ultra ? '已开启超清渲染模式（高分超采样抗锯齿 + 实时软阴影 + 满级各向异性过滤）。' : '已切换至均衡性能模式（1x 渲染，适合低配设备流畅游玩）。',
            'success',
            '[画质设置]'
          );
        }
      });
    }

    var btnLock = document.getElementById('btnPointerLock');
    if (btnLock) {
      btnLock.addEventListener('click', function () {
        Sector7.Audio.click();
        if (Sector7.Player3D) Sector7.Player3D.requestPointerLock();
      });
    }

    var btnRoomGuide = document.getElementById('btnRoomGuide');
    if (btnRoomGuide) {
      btnRoomGuide.addEventListener('click', function () {
        Sector7.Audio.click();
        Sector7.UI.showRoomGuide(Sector7.State.get().currentRoom, true);
      });
    }

    document.getElementById('btnHint').addEventListener('click', function () {
      Sector7.UI.openRadioHint();
    });

    document.getElementById('btnFiles').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.UI.openFilesModal();
    });

    document.getElementById('btnKnowledge').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.UI.openKnowledgeLibrary();
    });

    document.getElementById('btnToggleMarkers').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.State.toggleMarkers();
    });

    var btnBgm = document.getElementById('btnBgm');
    if (btnBgm) {
      btnBgm.addEventListener('click', function () {
        var on = Sector7.Audio.toggleBgm();
        btnBgm.classList.toggle('active-toggle', on);
        Sector7.UI.setNarration(
          on ? '已开启阴森背景音乐与呼吸/电流/雨夜环境音。' : '已静音背景音乐与环境底噪（保留操作与警报提示音）。',
          '',
          '[音频设置]'
        );
      });
    }

    document.getElementById('btnAudio').addEventListener('click', function () {
      Sector7.Audio.toggle();
      Sector7.UI.renderHud();
    });

    document.getElementById('btnCancelActiveItem').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.State.setActiveItem(null);
    });

    dom.btnExamineItem.addEventListener('click', function () {
      var sel = Sector7.State.get().selectedItem;
      if (!sel) return;
      Sector7.Audio.click();
      closeMobileBag();
      Sector7.UI.openItemExamine(sel);
    });

    dom.btnUseItem.addEventListener('click', function () {
      var s = Sector7.State.get();
      var sel = s.selectedItem;
      if (!sel) return;
      var item = Sector7.ITEMS[sel];
      Sector7.Audio.click();
      closeMobileBag();
      if (item.equipable) {
        Sector7.UI.setNarration(item.name + ' 当前已处于穿戴供气状态（气瓶 29.0 MPa 正常）。', 'success', '[装备状态]');
        return;
      }
      if (s.activeItem === sel) {
        Sector7.State.setActiveItem(null);
      } else {
        Sector7.State.setActiveItem(sel);
        Sector7.UI.setNarration('已手持「' + item.name + '」，请靠近 3D 场景中对应目标点击或按 E 执行操作。', 'warn', '[手持道具]');
      }
    });

    document.getElementById('btnCloseModal').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.UI.closeModal();
    });

    dom.modalBackdrop.addEventListener('click', function (e) {
      if (e.target === dom.modalBackdrop) {
        Sector7.Audio.click();
        Sector7.UI.closeModal();
      }
    });

    var btnCloseRoomGuide = document.getElementById('btnCloseRoomGuide');
    if (btnCloseRoomGuide) {
      btnCloseRoomGuide.addEventListener('click', function () {
        Sector7.Audio.click();
        Sector7.UI.closeRoomGuide();
      });
    }

    var btnStartRoomAction = document.getElementById('btnStartRoomAction');
    if (btnStartRoomAction) {
      btnStartRoomAction.addEventListener('click', function () {
        Sector7.Audio.click();
        Sector7.UI.closeRoomGuide();
      });
    }

    if (dom.roomGuideBackdrop) {
      dom.roomGuideBackdrop.addEventListener('click', function (e) {
        if (e.target === dom.roomGuideBackdrop) {
          Sector7.Audio.click();
          Sector7.UI.closeRoomGuide();
        }
      });
    }

    document.getElementById('btnCloseKnowledge').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.UI.closeKnowledgeCard();
    });

    document.getElementById('btnAckKnowledge').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.UI.closeKnowledgeCard();
    });

    document.getElementById('btnRetryRoom').addEventListener('click', function () {
      Sector7.Audio.click();
      dom.failScreen.hidden = true;
      Sector7.State.retryCurrentRoom();
    });

    document.getElementById('btnRestartAllFromFail').addEventListener('click', function () {
      Sector7.Audio.click();
      dom.failScreen.hidden = true;
      Sector7.State.resetAll();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!dom.knowledgeBackdrop.hidden) {
          Sector7.UI.closeKnowledgeCard();
        } else if (dom.roomGuideBackdrop && !dom.roomGuideBackdrop.hidden) {
          Sector7.UI.closeRoomGuide();
        } else if (!dom.modalBackdrop.hidden) {
          Sector7.UI.closeModal();
        }
      }
    });
  }

  function subscribeState() {
    var dom = Sector7.UI.dom();

    Sector7.State.subscribe(function (eventName, state, payload) {
      if (eventName === 'tick') {
        dom.missionTimer.textContent = Sector7.State.formatTime(state.elapsedSeconds);
        return;
      }

      if (eventName === 'reset') {
        Sector7.UI.closeModal();
        Sector7.UI.closeRoomGuide();
        Sector7.UI.closeKnowledgeCard();
        if (Sector7.Cinematics && Sector7.Cinematics.resetMaskVisual) {
          Sector7.Cinematics.resetMaskVisual();
        }
        if (Sector7.Player3D) {
          Sector7.Player3D.teleportToRoom('room1');
        }
        Sector7.UI.renderHud();
        Sector7.UI.renderInventory();
        Sector7.UI.renderScene(false);
        var room = Sector7.ROOMS[state.currentRoom];
        Sector7.UI.setNarration(room.entryNarration, '', '[' + room.title + ']');
        Sector7.UI.scheduleRoomGuide('room1', 120);
        return;
      }

      if (eventName === 'retry') {
        Sector7.UI.closeModal();
        Sector7.UI.closeRoomGuide();
        Sector7.UI.closeKnowledgeCard();
        if (Sector7.Player3D) {
          Sector7.Player3D.teleportToRoom(state.currentRoom);
        }
        Sector7.UI.renderHud();
        Sector7.UI.renderInventory();
        Sector7.UI.renderScene(false);
        Sector7.UI.setNarration('安全状态已恢复至 75%（FINE），请结合国标知识卡继续处置当前 3D 封锁区域！', 'success', '[重新演练]');
        return;
      }

      if (eventName === 'roomChange') {
        Sector7.UI.closeModal();
        Sector7.UI.closeRoomGuide();
        Sector7.UI.renderHud();
        Sector7.UI.renderInventory();
        Sector7.UI.renderScene(true, payload);
        Sector7.UI.scheduleRoomGuide(payload || state.currentRoom, 320);
        return;
      }

      if (eventName === 'roomWalkIn') {
        Sector7.UI.renderHud();
        Sector7.UI.renderScene(false);
        var walkedRoom = Sector7.ROOMS[state.currentRoom];
        Sector7.UI.setNarration(walkedRoom.entryNarration, '', '[' + walkedRoom.title + ']');
        Sector7.UI.scheduleRoomGuide(state.currentRoom, 90);
        return;
      }

      if (eventName === 'penalty') {
        Sector7.UI.flashAlert();
        Sector7.UI.renderHud();
        // 精确按单题计数：同一题目第 1 次错选仅提示拦截，不直接泄题；错选 >= 2 次后再弹出完整规程提示与知识卡！
        var justFirstPuzzleErr = state.lastPuzzleMistakeAt && (Date.now() - state.lastPuzzleMistakeAt < 600) && state.lastPuzzleMistakeCount === 1;
        var modalIsOpen = dom.modalBackdrop && !dom.modalBackdrop.hidden;
        if (modalIsOpen && justFirstPuzzleErr) {
          Sector7.UI.setNarration(
            payload.reasonTitle + '（安全值 -' + payload.amount + '%）— 请结合现场文档重新思考（本题再错 1 次后将解锁规程提示）。',
            'danger',
            '[违规拦截]'
          );
          return;
        }
        Sector7.UI.setNarration(payload.reasonTitle + '（安全值 -' + payload.amount + '%）', 'danger', '[安全警报]');
        if (state.safety > 0) {
          Sector7.UI.showKnowledgeCard({
            mode: 'error',
            badge: '安全规程警报 · 违规拦截',
            penaltyText: payload.reasonTitle + ' — ' + payload.detailText,
            knowledgeId: payload.knowledgeId
          });
        }
        return;
      }

      if (eventName === 'fail') {
        Sector7.UI.closeModal();
        Sector7.UI.closeRoomGuide();
        Sector7.UI.closeKnowledgeCard();
        dom.failReason.textContent = '触发中止原因：' + payload.reasonTitle + '。演练已自动保护性暂停，可恢复安全状态直接从当前房间重试！';
        dom.failScreen.hidden = false;
        return;
      }

      if (eventName === 'win') {
        Sector7.UI.closeModal();
        Sector7.UI.closeRoomGuide();
        Sector7.UI.closeKnowledgeCard();
        Sector7.UI.renderHud();
        Sector7.UI.renderWinScreen();
        return;
      }

      // 常规状态变更同步刷新 HUD / 背包 / 3D 标记状态
      Sector7.UI.renderHud();
      Sector7.UI.renderInventory();
      Sector7.UI.renderScene(false);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    Sector7.UI.init();
    if (Sector7.Cinematics && Sector7.Cinematics.init) {
      Sector7.Cinematics.init();
    }
    bindGlobalEvents();
    subscribeState();
    if (Sector7.Leaderboard) {
      Sector7.Leaderboard.refreshTitleBoard();
      if (Sector7.Leaderboard.syncFromCloud) {
        Sector7.Leaderboard.syncFromCloud();
      }
    }
    // 页面加载即在封面底层启动实时暗黑 3D 巡镜背景（游戏级主菜单体验！）
    ensureWorldReady();
    if (Sector7.World3D && Sector7.World3D.setTitlePreview) {
      Sector7.World3D.setTitlePreview(true);
      setTimeout(function () { Sector7.World3D.resize(); }, 60);
    }
  });
})(window);
