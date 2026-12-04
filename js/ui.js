/* ==========================================================================
   ui.js — 场景渲染、实时心电图 Canvas、装备箱、文档库、知识弹窗与通关报告
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  var dom = {};
  var ecgPhase = 0;
  var ecgRaf = null;
  var activeModalCleanup = null;

  function cacheDom() {
    dom = {
      dangerVignette: document.getElementById('dangerVignette'),
      titleScreen: document.getElementById('titleScreen'),
      gameShell: document.getElementById('gameShell'),
      failScreen: document.getElementById('failScreen'),
      failReason: document.getElementById('failReason'),
      winScreen: document.getElementById('winScreen'),
      winCardBody: document.getElementById('winCardBody'),

      roomCode: document.getElementById('roomCode'),
      roomTitle: document.getElementById('roomTitle'),
      roomNavPips: document.getElementById('roomNavPips'),
      ecgWidget: document.getElementById('ecgWidget'),
      ecgCanvas: document.getElementById('ecgCanvas'),
      ecgStatusText: document.getElementById('ecgStatusText'),
      ecgValueText: document.getElementById('ecgValueText'),
      missionTimer: document.getElementById('missionTimer'),
      ppeBadge: document.getElementById('ppeBadge'),

      filesBadge: document.getElementById('filesBadge'),
      knowledgeBadge: document.getElementById('knowledgeBadge'),
      btnToggleMarkers: document.getElementById('btnToggleMarkers'),
      audioIcon: document.getElementById('audioIcon'),

      activeItemBanner: document.getElementById('activeItemBanner'),
      activeItemText: document.getElementById('activeItemText'),
      sceneTransition: document.getElementById('sceneTransition'),

      narrationBar: document.getElementById('narrationBar'),
      narrationPrefix: document.getElementById('narrationPrefix'),
      narrationText: document.getElementById('narrationText'),

      inventoryGrid: document.getElementById('inventoryGrid'),
      selectedItemName: document.getElementById('selectedItemName'),
      btnExamineItem: document.getElementById('btnExamineItem'),
      btnUseItem: document.getElementById('btnUseItem'),

      modalBackdrop: document.getElementById('modalBackdrop'),
      modalTag: document.getElementById('modalTag'),
      modalTitle: document.getElementById('modalTitle'),
      modalBody: document.getElementById('modalBody'),

      roomGuideBackdrop: document.getElementById('roomGuideBackdrop'),
      roomGuideModal: document.getElementById('roomGuideModal'),
      roomGuideBadge: document.getElementById('roomGuideBadge'),
      roomGuideTitle: document.getElementById('roomGuideTitle'),
      roomGuideSubtitle: document.getElementById('roomGuideSubtitle'),
      roomGuideBody: document.getElementById('roomGuideBody'),

      knowledgeBackdrop: document.getElementById('knowledgeBackdrop'),
      knowledgeModal: document.getElementById('knowledgeModal'),
      kmBadge: document.getElementById('kmBadge'),
      kmBody: document.getElementById('kmBody')
    };
  }

  /* ------------------------------------------------------------------------
     经典生化危机心电图（ECG）实时波形动画
     ------------------------------------------------------------------------ */
  function ecgWaveValue(t) {
    // 归一化周期 [0, 1) 上的标准 P-QRS-T 波形
    var x = t % 1;
    if (x > 0.12 && x < 0.20) {
      return Math.sin(((x - 0.12) / 0.08) * Math.PI) * 0.18; // P 波
    }
    if (x >= 0.28 && x < 0.31) {
      return -0.22 * ((x - 0.28) / 0.03); // Q 波
    }
    if (x >= 0.31 && x < 0.35) {
      var u = (x - 0.31) / 0.04;
      return u < 0.5 ? -0.22 + u * 2 * 1.18 : 0.96 - (u - 0.5) * 2 * 1.32; // R 尖峰
    }
    if (x >= 0.35 && x < 0.39) {
      return -0.36 * (1 - (x - 0.35) / 0.04); // S 波回基线
    }
    if (x >= 0.48 && x < 0.62) {
      return Math.sin(((x - 0.48) / 0.14) * Math.PI) * 0.28; // T 波
    }
    return 0;
  }

  function startEcgLoop() {
    if (ecgRaf) cancelAnimationFrame(ecgRaf);
    var ctx = dom.ecgCanvas.getContext('2d');
    var w = dom.ecgCanvas.width;
    var h = dom.ecgCanvas.height;

    function draw() {
      var level = Sector7.State.getEcgLevel();
      var speed = level === 'fine' ? 0.011 : level === 'caution' ? 0.017 : 0.026;
      var color = level === 'fine' ? '#2ee59d' : level === 'caution' ? '#f5a623' : '#e03b3b';
      ecgPhase += speed;

      ctx.clearRect(0, 0, w, h);
      ctx.beginPath();
      for (var x = 0; x < w; x++) {
        var t = ecgPhase + (x / w) * 1.45;
        var y = h * 0.58 - ecgWaveValue(t) * (h * 0.42);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.shadowColor = color;
      ctx.shadowBlur = 6;
      ctx.stroke();

      ecgRaf = requestAnimationFrame(draw);
    }
    ecgRaf = requestAnimationFrame(draw);
  }

  /* ------------------------------------------------------------------------
     HUD / 字幕 / 场景底图与热区渲染
     ------------------------------------------------------------------------ */
  function setNarration(text, tone, prefix) {
    var wasOpen = dom.narrationBar && dom.narrationBar.classList.contains('drawer-open');
    dom.narrationBar.className = 'narration-bar' + (tone ? ' ' + tone : '') + (wasOpen ? ' drawer-open' : '');
    dom.narrationPrefix.textContent = prefix || '[现场勘查]';
    dom.narrationText.textContent = text;
    var dot = document.getElementById('mobileHintDot');
    if (dot && !wasOpen) {
      dot.hidden = false;
    }
  }

  function flashAlert() {
    dom.dangerVignette.classList.add('alert-flash');
    setTimeout(function () {
      dom.dangerVignette.classList.remove('alert-flash');
    }, 520);
  }

  function renderHud() {
    var s = Sector7.State.get();
    var room = Sector7.ROOMS[s.currentRoom];
    var level = Sector7.State.getEcgLevel();

    dom.roomCode.textContent = room.code;
    dom.roomTitle.textContent = room.title;
    dom.missionTimer.textContent = Sector7.State.formatTime(s.elapsedSeconds);

    // ECG 状态同步
    dom.ecgWidget.className = 'ecg-widget ' + level;
    dom.ecgStatusText.textContent = level.toUpperCase();
    dom.ecgValueText.textContent = s.safety + '%';
    dom.dangerVignette.classList.toggle('danger-steady', level === 'danger');

    // PPE 状态牌
    if (s.flags.scbaEquipped) {
      dom.ppeBadge.textContent = '防护: SCBA (29MPa)';
      dom.ppeBadge.classList.add('equipped');
    } else {
      dom.ppeBadge.textContent = '防护: 未穿戴';
      dom.ppeBadge.classList.remove('equipped');
    }

    // 文档与知识角标
    if (s.unreadFiles > 0) {
      dom.filesBadge.hidden = false;
      dom.filesBadge.textContent = String(s.unreadFiles);
    } else {
      dom.filesBadge.hidden = true;
    }
    dom.knowledgeBadge.textContent = s.unlockedKnowledge.length + '/' + Sector7.KNOWLEDGE_ORDER.length;
    dom.btnToggleMarkers.classList.toggle('active-toggle', s.showAllMarkers);
    dom.audioIcon.textContent = Sector7.Audio.isEnabled() ? '🔊' : '🔇';

    // 房间快捷导航进度点（允许回看已解锁房间，防卡关）
    dom.roomNavPips.innerHTML = '';
    Sector7.ROOM_ORDER.forEach(function (rid, idx) {
      var btn = document.createElement('button');
      var unlocked = s.unlockedRooms.indexOf(rid) !== -1;
      btn.className = 'room-pip' + (unlocked ? ' unlocked' : '') + (rid === s.currentRoom ? ' current' : '');
      btn.textContent = 'R' + (idx + 1);
      btn.disabled = !unlocked || rid === s.currentRoom;
      btn.title = unlocked ? '切换至：' + Sector7.ROOMS[rid].title : '尚未解锁';
      if (unlocked && rid !== s.currentRoom) {
        btn.addEventListener('click', function () {
          Sector7.State.goToRoom(rid);
        });
      }
      dom.roomNavPips.appendChild(btn);
    });
  }

  function renderScene(withTransition, targetRoomId) {
    var s = Sector7.State.get();
    var rid = targetRoomId || s.currentRoom;
    var room = Sector7.ROOMS[rid];

    function sync3d() {
      if (Sector7.World3D && Sector7.World3D.forceRefreshMarkers) {
        Sector7.World3D.forceRefreshMarkers();
      }
    }

    if (withTransition) {
      if (Sector7.Player3D && Sector7.Player3D.lockRoomSync) {
        Sector7.Player3D.lockRoomSync(450);
      }
      dom.sceneTransition.classList.add('active');
      setTimeout(function () {
        if (Sector7.Player3D) {
          Sector7.Player3D.teleportToRoom(rid);
        }
        sync3d();
        setNarration(room.entryNarration, '', '[' + room.title + ']');
        setTimeout(function () {
          dom.sceneTransition.classList.remove('active');
        }, 70);
      }, 210);
    } else {
      sync3d();
    }
  }

  /* ------------------------------------------------------------------------
     底部战术装备箱（Tactical Case）渲染
     ------------------------------------------------------------------------ */
  function renderInventory() {
    var s = Sector7.State.get();
    dom.inventoryGrid.innerHTML = '';

    for (var i = 0; i < 8; i++) {
      var itemId = s.inventory[i];
      var slot = document.createElement('button');
      slot.type = 'button';

      if (itemId && Sector7.ITEMS[itemId]) {
        var item = Sector7.ITEMS[itemId];
        var isSel = s.selectedItem === itemId;
        var isAct = s.activeItem === itemId;
        var isEq = itemId === 'scba_good' && s.flags.scbaEquipped;

        slot.className = 'inv-slot filled' + (isSel ? ' selected' : '') + (isAct ? ' active-use' : '');
        slot.innerHTML =
          (isEq ? '<span class="inv-tag">已穿戴</span>' : '') +
          (isAct ? '<span class="inv-tag">手持中</span>' : '') +
          '<span class="inv-icon">' + item.icon + '</span>' +
          '<span class="inv-name">' + item.shortName + '</span>';

        (function (capturedId) {
          slot.addEventListener('click', function () {
            Sector7.Audio.click();
            Sector7.State.selectItem(capturedId);
          });
        })(itemId);
      } else {
        slot.className = 'inv-slot empty';
        slot.disabled = true;
        slot.innerHTML = '<span class="inv-name">空槽位</span>';
      }
      dom.inventoryGrid.appendChild(slot);
    }

    // 更新选中道具操作栏
    var selItem = s.selectedItem ? Sector7.ITEMS[s.selectedItem] : null;
    if (selItem) {
      dom.selectedItemName.textContent = selItem.icon + ' ' + selItem.name;
      dom.btnExamineItem.disabled = false;
      dom.btnUseItem.disabled = false;
      dom.btnUseItem.textContent = selItem.equipable ? '🤿 穿戴状态' : '⚡ 手持使用 (USE)';
    } else {
      dom.selectedItemName.textContent = '未选中道具';
      dom.btnExamineItem.disabled = true;
      dom.btnUseItem.disabled = true;
    }

    // 同步更新手机端左上「🎒 装备」角标数字
    var mobBagCount = document.getElementById('mobileBagCount');
    var mobBagBtn = document.getElementById('btnMobileBagDrawer');
    if (mobBagCount) mobBagCount.textContent = String(s.inventory.length);
    if (mobBagBtn) mobBagBtn.classList.toggle('has-items', s.inventory.length > 0);

    // 更新当前手持横幅
    if (s.activeItem && Sector7.ITEMS[s.activeItem]) {
      var act = Sector7.ITEMS[s.activeItem];
      dom.activeItemBanner.hidden = false;
      dom.activeItemText.textContent = '当前手持：' + act.icon + ' ' + act.name + ' — 请点击场景中对应目标使用';
    } else {
      dom.activeItemBanner.hidden = true;
    }
  }

  /* ------------------------------------------------------------------------
     模态框 / 知识浮层 / 文档库 / 通关结案屏
     ------------------------------------------------------------------------ */
  function openModal(tag, title, contentHtmlOrNode, onCleanup) {
    closeModal();
    activeModalCleanup = onCleanup || null;
    dom.modalTag.textContent = tag;
    dom.modalTitle.textContent = title;
    dom.modalBody.innerHTML = '';
    if (typeof contentHtmlOrNode === 'string') {
      dom.modalBody.innerHTML = contentHtmlOrNode;
    } else if (contentHtmlOrNode) {
      dom.modalBody.appendChild(contentHtmlOrNode);
    }
    dom.modalBackdrop.hidden = false;
  }

  function closeModal() {
    if (activeModalCleanup) {
      try { activeModalCleanup(); } catch (e) {}
      activeModalCleanup = null;
    }
    dom.modalBackdrop.hidden = true;
    dom.modalBody.innerHTML = '';
  }

  function showKnowledgeCard(opts) {
    // opts: { mode: 'error'|'success'|'info', badge, penaltyText, knowledgeId, customDetail }
    var kb = opts.knowledgeId ? Sector7.KNOWLEDGE[opts.knowledgeId] : null;
    dom.knowledgeModal.className = 'knowledge-modal' +
      (opts.mode === 'error' ? ' is-error' : opts.mode === 'success' ? ' is-success' : '');
    dom.kmBadge.textContent = opts.badge || '安全规程提示';

    var html = '';
    if (opts.penaltyText) {
      html += '<div class="km-penalty">⚠ ' + opts.penaltyText + '</div>';
    }
    if (kb) {
      html += '<div class="km-rule-title">#' + kb.index + ' ' + kb.title + '</div>';
      html += '<div class="km-explain">' + (opts.customDetail || kb.detail).replace(/\n/g, '<br/>') + '</div>';
      html += '<div class="km-standard"><strong>权威规范依据：</strong>' + kb.standard + '</div>';
    } else if (opts.customDetail) {
      html += '<div class="km-explain">' + opts.customDetail.replace(/\n/g, '<br/>') + '</div>';
    }

    dom.kmBody.innerHTML = html;
    dom.knowledgeBackdrop.hidden = false;
  }

  function closeKnowledgeCard() {
    dom.knowledgeBackdrop.hidden = true;
  }

  /* ------------------------------------------------------------------------
     每关进入时双端新手大引导栏（突脸简报 + 醒目关闭按钮）
     ------------------------------------------------------------------------ */
  var roomGuideTimer = null;

  function showRoomGuide(roomId, force) {
    if (!dom.roomGuideBackdrop) return;
    var s = Sector7.State.get();
    var rid = roomId || s.currentRoom;
    var room = Sector7.ROOMS[rid];
    if (!room || !room.guide) return;

    if (!force && Sector7.State.hasSeenRoomGuide && Sector7.State.hasSeenRoomGuide(rid)) {
      return;
    }
    if (Sector7.State.markRoomGuideSeen) {
      Sector7.State.markRoomGuideSeen(rid);
    }

    // 自动释放 FPS 鼠标锁定并收起手机端侧边抽屉，保证玩家可直接点击关闭按钮
    if (document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    if (dom.narrationBar) dom.narrationBar.classList.remove('drawer-open');
    var mobHintBtn = document.getElementById('btnMobileHintDrawer');
    if (mobHintBtn) mobHintBtn.classList.remove('active');
    var dockEl = document.querySelector('.tactical-dock');
    if (dockEl) dockEl.classList.remove('bag-open');
    var mobBagBtn = document.getElementById('btnMobileBagDrawer');
    if (mobBagBtn) mobBagBtn.classList.remove('active');

    var g = room.guide;
    var stagePrefixMap = { room1: '第一关', room2: '第二关', room_hazmat: '第三关', room3: '第四关', room4: '第五关' };
    dom.roomGuideBadge.textContent = g.stage || (room.code + ' · 本关新手引导');
    dom.roomGuideTitle.textContent = (stagePrefixMap[rid] ? stagePrefixMap[rid] + '：' : '') + room.title;
    dom.roomGuideSubtitle.textContent = g.subtitle || '';

    var stepsHtml = (g.steps || []).map(function (st) {
      return (
        '<div class="rg-step-card">' +
        '  <div class="rg-step-top">' +
        '    <span class="rg-step-num">' + st.num + '</span>' +
        '    <span class="rg-step-loc">' + st.loc + '</span>' +
        '  </div>' +
        '  <div class="rg-step-title">' + st.title + '</div>' +
        '  <p class="rg-step-desc">' + st.desc + '</p>' +
        '</div>'
      );
    }).join('');

    dom.roomGuideBody.innerHTML =
      '<div class="rg-situation">' +
      '  <span class="rg-sit-tag">本关目标</span>' +
      '  <span class="rg-sit-text">' + g.situation + '</span>' +
      '</div>' +
      '<div class="rg-steps-grid">' + stepsHtml + '</div>' +
      '<div class="rg-controls-strip">' +
      '  <span class="rg-ctrl-desktop"><strong>操作速览：</strong><code>WASD</code> 走动 · 按住鼠标拖动环顾 · 点击物体或按 <code>E</code> 交互 · <code>F</code> 手电 · <code>G</code> 重看引导</span>' +
      '  <span class="rg-ctrl-mobile"><strong>操作速览：</strong>左下摇杆走动 · 滑屏环顾 · 点物体或右下 <code>⚡交互</code> · 左上 <code>🎒装备</code> · 顶部 <code>📖</code> 重看引导</span>' +
      '</div>';

    dom.roomGuideBackdrop.hidden = false;
    if (dom.roomGuideModal) {
      dom.roomGuideModal.classList.remove('rg-animate');
      void dom.roomGuideModal.offsetWidth;
      dom.roomGuideModal.classList.add('rg-animate');
    }
    if (Sector7.Audio && Sector7.Audio.click) {
      Sector7.Audio.click();
    }
  }

  function scheduleRoomGuide(roomId, delayMs) {
    if (roomGuideTimer) {
      clearTimeout(roomGuideTimer);
      roomGuideTimer = null;
    }
    var s = Sector7.State.get();
    if (!s.started || s.ended) return;
    if (Sector7.State.hasSeenRoomGuide && Sector7.State.hasSeenRoomGuide(roomId)) return;
    roomGuideTimer = setTimeout(function () {
      roomGuideTimer = null;
      var cur = Sector7.State.get();
      if (!cur.started || cur.ended) return;
      if (cur.currentRoom !== roomId) return;
      if (Sector7.Cinematics && Sector7.Cinematics.isRunning && Sector7.Cinematics.isRunning()) return;
      showRoomGuide(roomId, false);
    }, delayMs || 0);
  }

  function closeRoomGuide() {
    if (roomGuideTimer) {
      clearTimeout(roomGuideTimer);
      roomGuideTimer = null;
    }
    if (dom.roomGuideBackdrop) {
      dom.roomGuideBackdrop.hidden = true;
    }
  }

  function openItemExamine(itemId) {
    var item = Sector7.ITEMS[itemId];
    if (!item) return;
    var specsHtml = item.specs.map(function (sp) {
      return '<div class="spec-box"><span class="spec-label">' + sp.label + '</span><span class="spec-val ' + (sp.cls || '') + '">' + sp.val + '</span></div>';
    }).join('');
    var html =
      '<div class="examine-stage">' +
      '  <div class="examine-svg-wrap">' + item.examineSvg + '</div>' +
      '  <p style="font-size:0.9rem;color:#cde0eb;text-align:center;">' + item.brief + '</p>' +
      '  <div class="examine-specs">' + specsHtml + '</div>' +
      '</div>';
    openModal('EXAMINE', '装备特写检视 · ' + item.name, html);
  }

  function openFilesModal(initialFileId) {
    var s = Sector7.State.get();
    Sector7.State.markFilesRead();
    if (s.files.length === 0) {
      openModal('FILES', '现场收集文档', '<div class="puzzle-intro">尚未收集到现场文档。请检查中控台、工作台等处散落的日志与 SDS 说明书。</div>');
      return;
    }

    var currentId = initialFileId && s.files.indexOf(initialFileId) !== -1 ? initialFileId : s.files[s.files.length - 1];
    var wrap = document.createElement('div');
    wrap.className = 'files-layout';

    function renderDocView() {
      var listHtml = s.files.map(function (fid) {
        var f = Sector7.FILES[fid];
        return '<button class="file-tab' + (fid === currentId ? ' active' : '') + '" data-fid="' + fid + '">' +
          '<strong>' + f.code + '</strong><br/>' + f.title + '</button>';
      }).join('');
      var doc = Sector7.FILES[currentId];
      wrap.innerHTML =
        '<div class="files-list">' + listHtml + '</div>' +
        '<div class="file-doc">' + doc.content + '</div>';

      var tabs = wrap.querySelectorAll('.file-tab');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].addEventListener('click', function () {
          Sector7.Audio.click();
          currentId = this.getAttribute('data-fid');
          renderDocView();
        });
      }
    }
    renderDocView();
    openModal('FILES', '现场日志与安全文档（已收集 ' + s.files.length + '/' + Object.keys(Sector7.FILES).length + '）', wrap);
  }

  function openKnowledgeLibrary() {
    var s = Sector7.State.get();
    var totalKb = Sector7.KNOWLEDGE_ORDER.length;
    var html = '<div class="puzzle-intro">全程共嵌入 ' + totalKb + ' 项化工安全核心机制，均对照现行中国国家标准（GB）设计。随着探索与排险自动解锁：</div><div class="kb-list">';
    Sector7.KNOWLEDGE_ORDER.forEach(function (kid) {
      var kb = Sector7.KNOWLEDGE[kid];
      var unlocked = s.unlockedKnowledge.indexOf(kid) !== -1;
      if (unlocked) {
        html +=
          '<div class="kb-card">' +
          '  <h4>✓ #' + kb.index + ' ' + kb.title + '</h4>' +
          '  <p>' + kb.summary + '</p>' +
          '  <span class="kb-std-tag">' + kb.standard + '</span>' +
          '</div>';
      } else {
        html +=
          '<div class="kb-card locked">' +
          '  <h4>🔒 #' + kb.index + ' [' + kb.room + '] 待探索解锁</h4>' +
          '  <p>完成该区域安全处置机制后自动收录权威国标条文。</p>' +
          '</div>';
      }
    });
    html += '</div>';
    openModal('SAFETY GUIDE', '化工安全国标知识库（' + s.unlockedKnowledge.length + '/' + totalKb + '）', html);
  }

  function openRadioHint() {
    var s = Sector7.State.get();
    s.hintsUsed += 1;
    Sector7.Audio.radio();
    var room = Sector7.ROOMS[s.currentRoom];
    var fullText = room.getHint(s);

    // 检查当前房间是否已有任意题目累计错选 >= 2 次；否则优先引导自主查阅文档，同时保留“强制获取提示”防卡关
    var roomPrefixMap = { room1: 'r1_', room2: 'r2_', room_hazmat: 'rh_', room3: 'r3_', room4: 'r4_' };
    var pfx = roomPrefixMap[s.currentRoom] || '';
    var hasTwoFail = false;
    if (s.puzzleMistakes) {
      Object.keys(s.puzzleMistakes).forEach(function (k) {
        if (k.indexOf(pfx) === 0 && s.puzzleMistakes[k] >= 2) hasTwoFail = true;
      });
    }

    var wrap = document.createElement('div');
    wrap.className = 'examine-stage';
    wrap.style.alignItems = 'flex-start';

    if (hasTwoFail) {
      wrap.innerHTML =
        '<div style="font-family:var(--font-mono);color:var(--caution-amber);font-size:0.82rem;">CH-07 // 应急安全指挥频道（已解锁详细提示）</div>' +
        '<p style="font-size:0.95rem;color:#eaf6fc;line-height:1.7;">' + fullText + '</p>' +
        '<p style="font-size:0.78rem;color:var(--text-dim);">提示不扣减安全值，可随时打开顶部「📁 文档」查阅 SDS 与 SOP 卡。</p>';
    } else {
      wrap.innerHTML =
        '<div style="font-family:var(--font-mono);color:var(--crt-cyan);font-size:0.82rem;">CH-07 // 应急安全指挥频道（自主研判模式）</div>' +
        '<p style="font-size:0.94rem;color:#dceaf2;line-height:1.7;">为保证演练实效，请优先查阅本区控制台/工作台收集的<strong>现场文档（📁）</strong>并通过「🔍 检查细节」独立研判。同一环节<strong>连续误选 2 次后</strong>会自动解锁详细规程提示。</p>' +
        '<button type="button" class="btn btn-secondary btn-sm" id="btnRevealFullRadio">📻 若仍卡关：请求指挥官播报详细指引</button>' +
        '<div id="radioFullReveal" hidden style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border-steel);font-size:0.92rem;color:#ffe4b0;line-height:1.65;"></div>';
      wrap.querySelector('#btnRevealFullRadio').addEventListener('click', function () {
        Sector7.Audio.click();
        var box = wrap.querySelector('#radioFullReveal');
        box.hidden = false;
        box.textContent = fullText;
        this.hidden = true;
      });
    }
    openModal('RADIO HINT', '应急对讲机安全提示', wrap);
  }

  function renderWinScreen() {
    var s = Sector7.State.get();
    var grade = Sector7.State.computeGrade();
    var playerName = (s.playerId || '匿名巡检员').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    var lbHtml = (Sector7.Leaderboard && Sector7.Leaderboard.renderBoardHtml)
      ? Sector7.Leaderboard.renderBoardHtml(8)
      : '';
    var kbHtml = Sector7.KNOWLEDGE_ORDER.map(function (kid) {
      var kb = Sector7.KNOWLEDGE[kid];
      return (
        '<div class="kb-card">' +
        '  <h4>#' + kb.index + ' ' + kb.title + '</h4>' +
        '  <p>' + kb.summary + '</p>' +
        '  <span class="kb-std-tag">' + kb.standard + '</span>' +
        '</div>'
      );
    }).join('');

    dom.winCardBody.innerHTML =
      '<div class="title-badge" style="color:var(--fine-green);border-color:var(--fine-green);background:rgba(46,229,157,0.1);">ESCAPE COMPLETE // 七号车间应急撤离成功</div>' +
      '<h2 style="font-size:1.45rem;margin-bottom:4px;">已安全抵达西北方上风侧高地集合点</h2>' +
      '<p style="font-size:0.88rem;color:var(--text-muted);">巡检员 <strong style="color:#fff;">' + playerName + '</strong> 已规范完成全部 8 项化工应急处置，本次成绩已自动录入公开排行榜！</p>' +
      '<div class="rank-banner">' +
      '  <div>' +
      '    <div style="font-family:var(--font-mono);font-size:0.78rem;color:var(--text-dim);">INSPECTOR // ' + playerName + '</div>' +
      '    <div style="font-size:1.08rem;font-weight:700;margin-top:4px;">' + grade.label + '</div>' +
      '  </div>' +
      '  <div class="rank-letter rank-' + grade.rank + '">' + grade.rank + '</div>' +
      '</div>' +
      '<div class="stats-grid">' +
      '  <div class="stat-tile"><span class="num">' + Sector7.State.formatTime(s.elapsedSeconds) + '</span><span class="lbl">总演练用时</span></div>' +
      '  <div class="stat-tile"><span class="num">' + s.safety + '%</span><span class="lbl">最终安全状态</span></div>' +
      '  <div class="stat-tile"><span class="num">' + s.mistakes + ' 次</span><span class="lbl">违规操作次数</span></div>' +
      '</div>' +
      '<div class="win-lb-section">' +
      '  <div class="win-lb-title">🏆 双端互通应急演练光荣榜（按等级 → 用时实时排行）</div>' +
      '  <div class="win-lb-wrap" id="winLbWrap">' + lbHtml + '</div>' +
      '</div>' +
      '<div style="max-height:155px;overflow-y:auto;margin-bottom:14px;" class="kb-list">' + kbHtml + '</div>' +
      '<div class="result-actions">' +
      '  <button class="btn btn-primary btn-lg" id="btnReplayGame">重新挑战（冲击 S 级零失误）</button>' +
      '  <button class="btn btn-secondary" id="btnBackToTitle">🏠 返回开屏页查看排行榜</button>' +
      '</div>';

    document.getElementById('btnReplayGame').addEventListener('click', function () {
      Sector7.Audio.click();
      dom.winScreen.hidden = true;
      Sector7.State.resetAll();
    });
    document.getElementById('btnBackToTitle').addEventListener('click', function () {
      Sector7.Audio.click();
      dom.winScreen.hidden = true;
      dom.titleScreen.hidden = false;
      dom.gameShell.classList.add('title-bg-mode');
      if (Sector7.Leaderboard) Sector7.Leaderboard.refreshTitleBoard();
      if (Sector7.World3D && Sector7.World3D.setTitlePreview) {
        Sector7.World3D.setTitlePreview(true);
        setTimeout(function () { Sector7.World3D.resize(); }, 40);
      }
    });
    dom.winScreen.hidden = false;
  }

  Sector7.UI = {
    init: function () {
      cacheDom();
      startEcgLoop();
    },
    dom: function () { return dom; },
    setNarration: setNarration,
    flashAlert: flashAlert,
    renderHud: renderHud,
    renderScene: renderScene,
    renderInventory: renderInventory,
    openModal: openModal,
    closeModal: closeModal,
    showRoomGuide: showRoomGuide,
    scheduleRoomGuide: scheduleRoomGuide,
    closeRoomGuide: closeRoomGuide,
    showKnowledgeCard: showKnowledgeCard,
    closeKnowledgeCard: closeKnowledgeCard,
    openItemExamine: openItemExamine,
    openFilesModal: openFilesModal,
    openKnowledgeLibrary: openKnowledgeLibrary,
    openRadioHint: openRadioHint,
    renderWinScreen: renderWinScreen
  };
})(window);
