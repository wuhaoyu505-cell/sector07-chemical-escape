/* ==========================================================================
   puzzles.js — 六大化工安全交互子谜题控制器（全程实操机制，零答题换皮）
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  /* ------------------------------------------------------------------------
     跨房间访问守卫 + 错选 2 次后渐进提示辅助工具
     ------------------------------------------------------------------------ */
  function getHotspotOwnerRoom(hotspotId) {
    if (!Sector7.ROOMS) return null;
    var ids = Object.keys(Sector7.ROOMS);
    for (var i = 0; i < ids.length; i++) {
      var rm = Sector7.ROOMS[ids[i]];
      if (rm && rm.hotspots) {
        for (var j = 0; j < rm.hotspots.length; j++) {
          if (rm.hotspots[j].id === hotspotId) return rm.id;
        }
      }
    }
    return null;
  }

  // 在任意谜题弹窗内：未错满 2 次时不泄露答案，错选 >= 2 次后自动展示温和规程提示栏
  function updateTwoFailHint(el, puzzleKey, hintText) {
    if (!el) return;
    var cnt = Sector7.State.getPuzzleMistakes(puzzleKey);
    if (cnt >= 2) {
      el.hidden = false;
      el.className = 'two-fail-hint';
      el.innerHTML = '<strong>💡 已连续误选 ' + cnt + ' 次 · 规程提示：</strong>' + hintText;
    } else {
      el.hidden = true;
      el.innerHTML = '';
    }
  }

  // 解锁气密门时播放明显 3D 开门动画后再弹出知识卡
  function triggerDoorUnlockSequence(doorId, afterFn) {
    if (Sector7.Cinematics && Sector7.Cinematics.playDoorOpen) {
      Sector7.Cinematics.playDoorOpen(doorId, afterFn);
    } else if (afterFn) {
      afterFn();
    }
  }

  /* ------------------------------------------------------------------------
     GHS 菱形危险象形图 SVG 生成器（用于房间1 氯气 SDS 联锁核验）
     ------------------------------------------------------------------------ */
  function makeGhsSvg(iconText) {
    return (
      '<svg class="ghs-diamond" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
      '  <polygon points="32,4 60,32 32,60 4,32" fill="#f7fafc" stroke="#d92626" stroke-width="4.5"/>' +
      '  <text x="32" y="38" text-anchor="middle" font-size="22">' + iconText + '</text>' +
      '</svg>'
    );
  }

  /* ------------------------------------------------------------------------
     ROOM 1 谜题 1A：PPE 应急装备柜（SCBA 气瓶检视与合规穿戴）
     ------------------------------------------------------------------------ */
  function openPpeCabinet() {
    var s = Sector7.State.get();
    if (s.flags.scbaEquipped) {
      Sector7.UI.setNarration('你已穿戴经检视合格的 SCBA 正压式空气呼吸器（29.0 MPa），可继续解除右侧气密门联锁。', 'success', '[PPE柜]');
      return;
    }

    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">柜内共有 3 套呼吸防护装备。请通过「检查细节」核对气瓶状态与防护类型，再结合现场安全规程选择穿戴。</div>' +
      '<div class="choice-grid">' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">😷</span><span class="device-name">KN95 防尘口罩</span></div>' +
      '    <p class="device-desc">轻便折叠式颗粒物过滤口罩，常用于粉尘清扫作业。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-act="ex_n95">🔍 检查</button>' +
      '      <button class="btn btn-sm btn-amber" data-act="wear_n95">穿戴</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🧯</span><span class="device-name">SCBA 呼吸器 (#A)</span></div>' +
      '    <p class="device-desc">左侧挂架上的备用正压式空气呼吸器，配有全面罩与压力表。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-act="ex_a">🔍 检查表盘</button>' +
      '      <button class="btn btn-sm btn-amber" data-act="wear_a">穿戴</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🤿</span><span class="device-name">SCBA 呼吸器 (#B)</span></div>' +
      '    <p class="device-desc">右侧应急位上的正压式空气呼吸器，配有全面罩与压力表。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-act="ex_b">🔍 检查表盘</button>' +
      '      <button class="btn btn-sm btn-amber" data-act="wear_b">穿戴</button>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      '<div id="ppeHintBox" hidden></div>' +
      '<div id="ppeInspectArea"></div>';

    var inspectArea = wrap.querySelector('#ppeInspectArea');
    var ppeHintBox = wrap.querySelector('#ppeHintBox');
    var ppeHintText = '有毒氯气泄漏严禁戴 KN95；SCBA 气瓶压力须高于 24 MPa（推荐 28–30 MPa 满压），请检查右侧 #B 表盘并测试 5.5 MPa 报警哨后再穿戴。';
    updateTwoFailHint(ppeHintBox, 'r1_ppe', ppeHintText);

    function showInspectB() {
      var st = Sector7.State.get();
      inspectArea.innerHTML =
        '<div class="examine-stage" style="margin-top:8px;">' +
        '  <div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.pressureGauge(29.0, true) + '</div>' +
        '  <div class="examine-specs">' +
        '    <div class="spec-box"><span class="spec-label">气瓶当前读数</span><span class="spec-val">29.0 MPa（额定 30 MPa 碳纤维瓶）</span></div>' +
        '    <div class="spec-box"><span class="spec-label">余压报警哨自检</span><span class="spec-val ' + (st.flags.scbaAlertTested ? '' : 'warn') + '">' +
        (st.flags.scbaAlertTested ? '已测试（5.5±0.5 MPa 哨音正常）' : '尚未测试（请先点击自检）') + '</span></div>' +
        '  </div>' +
        '  <div style="display:flex;gap:10px;flex-wrap:wrap;">' +
        '    <button class="btn btn-secondary" id="btnTestWhistle">📣 缓慢泄压测试报警哨</button>' +
        '    <button class="btn btn-amber" id="btnEquipBNow"' + (st.flags.scbaAlertTested ? '' : ' disabled') + '>🤿 确认穿戴 SCBA #B</button>' +
        '  </div>' +
        '</div>';

      inspectArea.querySelector('#btnTestWhistle').addEventListener('click', function () {
        Sector7.Audio.whistle();
        Sector7.State.setFlag('scbaAlertTested', true);
        Sector7.UI.setNarration('报警哨在 5.5 MPa 处发出清脆连续哨响，SCBA #B 气密性与报警功能全部合格！', 'success', '[自检通过]');
        showInspectB();
      });

      inspectArea.querySelector('#btnEquipBNow').addEventListener('click', function () {
        equipValidScba();
      });
    }

    function equipValidScba() {
      Sector7.State.setFlag('scbaEquipped', true);
      Sector7.State.addItem('scba_good');
      Sector7.UI.closeModal();
      Sector7.UI.setNarration('正在穿戴 29.0 MPa 正压式空气呼吸器（SCBA #B），全面罩气密锁定中……', 'success', '[佩戴动作]');
      if (Sector7.Cinematics && Sector7.Cinematics.playMaskDon) {
        Sector7.Cinematics.playMaskDon(function () {
          Sector7.Audio.success();
          Sector7.UI.setNarration('SCBA 正压呼吸防护已就绪！接下来请在门旁联锁终端核验氯气 SDS 象形图。', 'success', '[防护就绪]');
        });
      }
    }

    wrap.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      Sector7.Audio.click();

      if (act === 'ex_n95') {
        inspectArea.innerHTML =
          '<div class="examine-stage" style="margin-top:8px;">' +
          '  <p style="color:#d2e2ec;font-weight:600;">检视记录：KN95 颗粒物过滤式口罩，执行防尘标准，不含化学毒气过滤盒，非隔绝式供气呼吸器。</p>' +
          '</div>';
      } else if (act === 'wear_n95') {
        Sector7.State.recordPuzzleMistake('r1_ppe');
        updateTwoFailHint(ppeHintBox, 'r1_ppe', ppeHintText);
        Sector7.State.applyPenalty(
          15,
          '错误选用过滤式防尘口罩',
          '氯气为剧毒刺激性气体，KN95 防尘口罩完全无法阻隔有毒气体！违规穿戴导致监测警报触发，安全值 -15%。',
          'scba_sds'
        );
      } else if (act === 'ex_a') {
        inspectArea.innerHTML =
          '<div class="examine-stage" style="margin-top:8px;">' +
          '  <div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.pressureGauge(19.0, false) + '</div>' +
          '  <p style="color:#d2e2ec;font-size:0.88rem;font-weight:600;">表盘读数：当前气瓶余压 19.0 MPa（额定工作压力 30 MPa）。</p>' +
          '</div>';
      } else if (act === 'wear_a') {
        Sector7.State.recordPuzzleMistake('r1_ppe');
        updateTwoFailHint(ppeHintBox, 'r1_ppe', ppeHintText);
        Sector7.State.applyPenalty(
          15,
          '强行使用欠压 SCBA 气瓶（19.0 MPa）',
          '气瓶压力低于 24 MPa（额定 30 MPa 的 80%）会导致供气撤离时间严重不足，规范严禁投入使用！安全值 -15%。',
          'scba_sds'
        );
      } else if (act === 'ex_b') {
        showInspectB();
      } else if (act === 'wear_b') {
        if (!Sector7.State.get().flags.scbaAlertTested) {
          showInspectB();
          Sector7.UI.setNarration('穿戴前请先核对压力表并点击「测试报警哨」，确保气瓶满压且余压预警正常！', 'warn', '[穿戴前检查]');
        } else {
          equipValidScba();
        }
      }
    });

    Sector7.UI.openModal('PPE CABINET', '中控室应急呼吸防护装备柜', wrap);
  }

  /* ------------------------------------------------------------------------
     ROOM 1 谜题 1B：气密门安全联锁终端（氯气 GHS 象形图核验）
     ------------------------------------------------------------------------ */
  function openRoom1Keypad() {
    var s = Sector7.State.get();
    if (s.flags.r1DoorUnlocked) {
      Sector7.UI.setNarration('中控室气密门安全联锁已解除，点击右侧重型钢门即可进入反应釜区。', 'success', '[联锁已解]');
      return;
    }

    var selected = {};
    var ghsList = [
      { id: 'gas', name: '高压气体', icon: '🧪' },
      { id: 'toxic', name: '急性毒性', icon: '☠️' },
      { id: 'oxidizer', name: '氧化性气体', icon: '🔥' },
      { id: 'flammable', name: '易燃气体', icon: '💥' },
      { id: 'explosive', name: '爆炸品', icon: '💣' },
      { id: 'radiation', name: '电离辐射', icon: '☢️' }
    ];

    // 使用精确标准的文字图形区分氧化性(⭕🔥)与易燃(🔥)
    ghsList[0].icon = '🧴';
    ghsList[2].icon = '⭕';
    ghsList[3].icon = '🔥';

    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">' +
      '  <strong>安全联锁条件 1（呼吸防护感应）：</strong>' +
      (s.flags.scbaEquipped
        ? '<span style="color:var(--fine-green);font-weight:700;"> ✓ 已检测到合规 SCBA 正压空气呼吸器</span>'
        : '<span style="color:#ff7b7b;font-weight:700;"> ✕ 未检测到合规 SCBA！请先前往左侧 PPE 柜检视并穿戴</span>') +
      '  <br/><strong>安全联锁条件 2（SDS 危险特性核验）：</strong>对照中控台《氯气 SDS》，点选氯气（UN 1017）对应的 <strong>3 项 GHS 危险象形图</strong>。' +
      '</div>' +
      '<div class="ghs-grid" id="ghsGrid"></div>' +
      '<div id="ghsHintBox" hidden></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">' +
      '  <button class="btn btn-ghost btn-sm" id="btnQuickOpenSds">📁 查阅氯气 SDS 文档</button>' +
      '  <button class="btn btn-amber" id="btnVerifyGhs"' + (s.flags.scbaEquipped ? '' : ' disabled') + '>验证并解除气密门封锁</button>' +
      '</div>';

    var ghsHintBox = wrap.querySelector('#ghsHintBox');
    var ghsHintText = '对照《氯气 SDS》（UN 1017）：氯气不燃、不爆、无辐射，对应「高压气体」「急性毒性」「氧化性气体」3 项象形图。';
    updateTwoFailHint(ghsHintBox, 'r1_keypad', ghsHintText);

    var grid = wrap.querySelector('#ghsGrid');
    ghsList.forEach(function (g) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ghs-btn';
      btn.setAttribute('data-ghs', g.id);
      btn.innerHTML = makeGhsSvg(g.icon) + '<span class="ghs-label">' + g.name + '</span>';
      btn.addEventListener('click', function () {
        Sector7.Audio.click();
        selected[g.id] = !selected[g.id];
        btn.classList.toggle('selected', !!selected[g.id]);
      });
      grid.appendChild(btn);
    });

    wrap.querySelector('#btnQuickOpenSds').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.UI.openFilesModal('chlorine_sds');
    });

    wrap.querySelector('#btnVerifyGhs').addEventListener('click', function () {
      var picked = Object.keys(selected).filter(function (k) { return selected[k]; }).sort().join(',');
      if (picked === 'gas,oxidizer,toxic') {
        Sector7.State.setFlag('r1DoorUnlocked', true);
        Sector7.State.unlockRoom('room2');
        Sector7.State.unlockKnowledge('scba_sds');
        Sector7.UI.closeModal();
        Sector7.UI.setNarration('联锁核验通过！气密门红灯转绿，通往「反应釜与配电区」的重型钢门正在开启！', 'success', '[封锁解除]');
        triggerDoorUnlockSequence('r1_door', function () {
          Sector7.Audio.success();
          Sector7.UI.showKnowledgeCard({
            mode: 'success',
            badge: '知识卡 #1 已解锁 · 防护与 SDS 核验通过',
            knowledgeId: 'scba_sds'
          });
        });
      } else {
        Sector7.State.recordPuzzleMistake('r1_keypad');
        updateTwoFailHint(ghsHintBox, 'r1_keypad', ghsHintText);
        Sector7.State.applyPenalty(
          10,
          '氯气 GHS 危险特性核验错误',
          '氯气（UN 1017）危险特性核验未通过！请点击「📁 文档」核对《氯气 SDS》中的 3 项分类。安全值 -10%。',
          'scba_sds'
        );
      }
    });

    Sector7.UI.openModal('INTERLOCK TERMINAL', '气密门安全联锁核验终端', wrap);
  }

  /* ------------------------------------------------------------------------
     ROOM 2 谜题 2：灭火器材架（E 类带电火灾选型与金属喷筒甄别）
     ------------------------------------------------------------------------ */
  function openExtinguisherRack() {
    var s = Sector7.State.get();
    if (s.flags.r2FireOut) {
      Sector7.UI.setNarration('配电柜初期火情已成功扑灭，无需再取用灭火器材。', 'success', '[灭火架]');
      return;
    }

    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">中央配电柜正发生 <strong>E 类带电火灾</strong>！请务必先点「🔍 检查细节」看清喷嘴材质与适用火类，再选择合规器材取用。</div>' +
      '<div class="choice-grid">' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">💧</span><span class="device-name">室内消火栓水枪</span></div>' +
      '    <p class="device-desc">高压直流消防水带，出水量大，常用于扑救普通固体火灾。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-ext="ex_water">🔍 检查</button>' +
      '      <button class="btn btn-sm btn-amber" data-ext="use_water">取用灭火</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🫧</span><span class="device-name">普通化学泡沫灭火器</span></div>' +
      '    <p class="device-desc">水基发泡覆盖液面隔绝空气，常用于普通油类/固体火灾。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-ext="ex_foam">🔍 检查</button>' +
      '      <button class="btn btn-sm btn-amber" data-ext="use_foam">取用灭火</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🧯</span><span class="device-name">#03 老旧 CO₂ 灭火器</span></div>' +
      '    <p class="device-desc">二氧化碳灭火器，筒身较重，配有早期规格喇叭口喷筒。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-ext="ex_co2">🔍 检查细节</button>' +
      '      <button class="btn btn-sm btn-amber" data-ext="use_co2">取用灭火</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🧯</span><span class="device-name">ABC 磷酸铵盐干粉</span></div>' +
      '    <p class="device-desc">手提式干粉灭火器，配橡胶软管喷嘴，压力表指针正常。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-ext="ex_abc">🔍 检查细节</button>' +
      '      <button class="btn btn-sm btn-amber" data-ext="use_abc">取用灭火</button>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      '<div id="extHintBox" hidden></div>' +
      '<div id="extInspectArea"></div>';

    var area = wrap.querySelector('#extInspectArea');
    var extHintBox = wrap.querySelector('#extHintBox');
    var extHintText = 'E 类带电火灾严禁使用水枪、普通泡沫，且依据 GB 50140-2005 第 4.2.5 条严禁使用带导电金属喇叭喷筒的 #03 老旧 CO₂！请选用绝缘软管的 ABC 干粉灭火器。';
    updateTwoFailHint(extHintBox, 'r2_extinguishers', extHintText);

    wrap.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-ext]');
      if (!btn) return;
      var act = btn.getAttribute('data-ext');
      Sector7.Audio.click();

      if (act === 'ex_water') {
        area.innerHTML = '<div class="examine-stage" style="margin-top:8px;"><div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.extinguisher('water') + '</div></div>';
      } else if (act === 'ex_foam') {
        area.innerHTML = '<div class="examine-stage" style="margin-top:8px;"><div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.extinguisher('foam') + '</div></div>';
      } else if (act === 'ex_co2') {
        area.innerHTML = '<div class="examine-stage" style="margin-top:8px;"><div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.extinguisher('co2_metal') + '</div></div>';
      } else if (act === 'ex_abc') {
        area.innerHTML = '<div class="examine-stage" style="margin-top:8px;"><div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.extinguisher('abc_powder') + '</div></div>';
      } else if (act === 'use_water' || act === 'use_foam' || act === 'use_co2') {
        Sector7.State.recordPuzzleMistake('r2_extinguishers');
        updateTwoFailHint(extHintBox, 'r2_extinguishers', extHintText);
        if (Sector7.Cinematics && Sector7.Cinematics.playCollapseCutscene) {
          Sector7.Cinematics.playCollapseCutscene('electric_shock');
        } else {
          Sector7.State.applyPenalty(
            15,
            '带电火灾误用导电灭火介质或金属喷筒 CO₂',
            '依据 GB 50140-2005 第 4.2.5 条，E 类带电火灾严禁使用普通水、泡沫及带金属喇叭喷筒的 CO₂ 灭火器！安全值 -15%。',
            'class_e_fire'
          );
        }
      } else if (act === 'use_abc') {
        Sector7.State.addItem('abc_extinguisher');
        Sector7.State.setActiveItem('abc_extinguisher');
        Sector7.UI.closeModal();
        Sector7.UI.setNarration('已取用合规的「ABC 磷酸铵盐干粉灭火器」（当前手持中），请点击中央起火的带电配电柜进行扑救！', 'success', '[器材就绪]');
      }
    });

    Sector7.UI.openModal('FIRE RACK', '反应釜区灭火器材检视架', wrap);
  }

  /* ------------------------------------------------------------------------
     ROOM 2 谜题 3：LOTO 危险能量隔离控制台（GB/T 33579-2017）
     ------------------------------------------------------------------------ */
  function openLotoConsole() {
    var s = Sector7.State.get();
    if (!s.flags.r2FireOut) {
      Sector7.Audio.alarm();
      Sector7.UI.setNarration('旁边配电柜仍在带电燃烧冒烟！必须先取用合规灭火器扑灭初期火情，再靠近操作隔离箱。', 'danger', '[危险阻断]');
      return;
    }
    if (s.flags.r2LotoDone) {
      Sector7.UI.setNarration('反应釜泵组 LOTO 危险能量隔离与零能量验证已全部完成，气闸滑门已解锁。', 'success', '[LOTO完成]');
      return;
    }

    var wrap = document.createElement('div');
    wrap.className = 'loto-panel';

    // 刻意打乱物理按钮面板位置，确保玩家依据 LOTO 安全逻辑操作而非盲点 1-2-3-4-5
    var controls = [
      { step: 4, key: 'bleed', title: '打开工艺泄压手轮', desc: '排空管道内 1.6 MPa 残余介质压力' },
      { step: 1, key: 'stop', title: '通知现场并正常停机', desc: '先按常规控制钮停止故障泵组运转' },
      { step: 5, key: 'verify', title: '零能量验证 (Try It)', desc: '点动试启动确认无法启动，并将开关复位至 OFF' },
      { step: 2, key: 'isolate', title: '拉下主断路器与进料阀', desc: '物理切断主电源与危化介质进料源' },
      { step: 3, key: 'lock', title: '加装个人安全锁与警示牌', desc: '使用装备箱 LOTO 锁具防止他人误合闸' }
    ];

    function renderPanel() {
      var st = Sector7.State.get();
      var cur = st.flags.r2LotoStep;
      var motorText = cur >= 1 ? '已停机 (OFF)' : '运行中 (RUN)';
      var powerText = cur >= 3 ? '已断电 + 上锁挂牌' : (cur >= 2 ? '已断电 (未上锁)' : '带电接通 (ON)');
      var pressText = cur >= 4 ? '0.0 MPa (零压)' : '1.6 MPa (高压)';

      wrap.innerHTML =
        '<div class="puzzle-intro">请严格依据 <strong>GB/T 33579-2017</strong> 与《SOP 隔离卡》顺序操作下列 5 项物理隔离控件（当前已完成 ' + cur + '/5 步）：</div>' +
        '<div class="loto-telemetry">' +
        '  <div class="tele-box"><span class="k">泵组电机状态</span><span class="v ' + (cur >= 1 ? 'safe' : 'hot') + '">' + motorText + '</span></div>' +
        '  <div class="tele-box"><span class="k">主断路器 / 锁牌</span><span class="v ' + (cur >= 3 ? 'safe' : 'hot') + '">' + powerText + '</span></div>' +
        '  <div class="tele-box"><span class="k">管路残余压力</span><span class="v ' + (cur >= 4 ? 'safe' : 'hot') + '">' + pressText + '</span></div>' +
        '</div>' +
        '<div class="loto-controls" id="lotoBtns"></div>' +
        '<div id="lotoHintBox" hidden></div>' +
        '<div style="display:flex;justify-content:flex-start;">' +
        '  <button class="btn btn-ghost btn-sm" id="btnReadLotoSop">📁 查阅 LOTO 标准作业卡</button>' +
        '</div>';

      var lotoHintBox = wrap.querySelector('#lotoHintBox');
      updateTwoFailHint(lotoHintBox, 'r2_loto', '标准 LOTO 能量隔离五步顺序：① 通知并正常停机 → ② 拉下主断路器与进料阀 → ③ 加装个人安全锁与警示牌 → ④ 打开工艺泄压手轮至 0.0 MPa → ⑤ 零能量验证 (Try It)。');

      var btnArea = wrap.querySelector('#lotoBtns');
      controls.forEach(function (c) {
        var done = cur >= c.step;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'loto-switch' + (done ? ' done' : '');
        b.disabled = done;
        b.innerHTML =
          '<div class="loto-switch-head"><span>' + c.title + '</span><span class="loto-led"></span></div>' +
          '<span style="font-size:0.78rem;color:var(--text-muted);">' + (done ? '✓ 已规范执行' : c.desc) + '</span>';

        b.addEventListener('click', function () {
          handleLotoAction(c.step);
        });
        btnArea.appendChild(b);
      });

      wrap.querySelector('#btnReadLotoSop').addEventListener('click', function () {
        Sector7.Audio.click();
        Sector7.UI.openFilesModal('fire_loto_sop');
      });
    }

    function handleLotoAction(stepNum) {
      var st = Sector7.State.get();
      var expected = st.flags.r2LotoStep + 1;

      if (stepNum === expected) {
        if (stepNum === 3 && !st.flags.hasLotoKit) {
          Sector7.Audio.alarm();
          Sector7.UI.setNarration('缺少个人安全锁具与警示挂牌！请先点击已灭火的配电柜取出「LOTO 锁具与挂牌」。', 'warn', '[缺少锁具]');
          return;
        }
        Sector7.State.setFlag('r2LotoStep', stepNum);
        if (stepNum === 3) {
          Sector7.State.removeItem('loto_kit');
          Sector7.Audio.pickup();
        } else if (stepNum === 4) {
          Sector7.Audio.spray();
        } else {
          Sector7.Audio.click();
        }

        if (stepNum === 5) {
          Sector7.State.setFlag('r2LotoDone', true);
          Sector7.State.unlockRoom('room_hazmat');
          Sector7.State.unlockKnowledge('loto_isolation');
          Sector7.UI.closeModal();
          Sector7.UI.setNarration('零能量验证通过并复位！故障泵组已安全隔离，通往「危化品分储与防爆库房（R3）」的气闸滑门正在开启！', 'success', '[隔离完成]');
          triggerDoorUnlockSequence('r2_door', function () {
            Sector7.Audio.success();
            Sector7.UI.showKnowledgeCard({
              mode: 'success',
              badge: '知识卡 #3 已解锁 · LOTO 能量隔离完成',
              knowledgeId: 'loto_isolation'
            });
          });
        } else {
          renderPanel();
        }
      } else {
        Sector7.State.recordPuzzleMistake('r2_loto');
        renderPanel();
        var errMap = {
          2: '设备尚在带负荷运转中直接拉断主断路器，会产生严重负荷电弧！请先按正常停机键。',
          3: '尚未停机并切断主电源/进料阀，不能在带能状态下直接上锁挂牌！',
          4: '必须先完成「停机 → 切断主电源进料阀 → 上锁挂牌」，再打开工艺泄压手轮排空残压！',
          5: '能源尚未彻底隔离上锁且管路残压未归零，此时执行试启动验零极度危险！'
        };
        Sector7.State.applyPenalty(
          10,
          'LOTO 危险能量隔离顺序违规',
          (errMap[stepNum] || '操作顺序不符合 LOTO 标准流程，请参照《SOP 隔离卡》逐步执行。') + ' 安全值 -10%。',
          'loto_isolation'
        );
      }
    }

    renderPanel();
    Sector7.UI.openModal('LOTO PANEL', '反应釜泵组危险能量隔离控制台', wrap);
  }

  /* ------------------------------------------------------------------------
     NEW ROOM 3（room_hazmat）：危化品配伍分储 + 金属钠干砂围堵 + Ex 防爆无火花扳手
     ------------------------------------------------------------------------ */
  function openHazmatCompatRack() {
    var s = Sector7.State.get();
    if (s.flags.rhCompatDone) {
      Sector7.UI.setNarration('三类高危化学品已严格依据 GB 15603-2022 完成禁忌隔离归位！', 'success', '[分储合规]');
      return;
    }

    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">依据 <strong>GB 15603-2022《危险化学品仓库储存通则》</strong>，请将转运托盘上错位的 3 种危化品分别归入合规隔离库位（严禁酸碱混存、氧化剂与易燃物混存，遇湿易燃物须分离储存）：</div>' +
      '<div class="choice-grid">' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">⚗️</span><span class="device-name">浓硫酸（98% 强酸）</span></div>' +
      '    <p class="device-desc">强腐蚀性无机酸，遇强碱剧烈中和放热飞溅。</p>' +
      '    <select class="btn btn-secondary btn-sm" id="selAcid" style="width:100%;text-align:left;">' +
      '      <option value="">— 选择存放库位 —</option>' +
      '      <option value="alkali">强碱（氢氧化钠）库位</option>' +
      '      <option value="acid">防腐强酸专用库位</option>' +
      '      <option value="flam">易燃有机溶剂库位</option>' +
      '    </select>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🔥</span><span class="device-name">丙酮（易燃溶剂）</span></div>' +
      '    <p class="device-desc">低闪点易燃液体，遇强氧化剂易自燃爆燃。</p>' +
      '    <select class="btn btn-secondary btn-sm" id="selAcetone" style="width:100%;text-align:left;">' +
      '      <option value="">— 选择存放库位 —</option>' +
      '      <option value="ox">强氧化剂（过氧化氢）库位</option>' +
      '      <option value="flam">易燃液体防爆库位</option>' +
      '      <option value="water">普通潮湿杂物区</option>' +
      '    </select>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">⚡</span><span class="device-name">金属钠（遇湿易燃）</span></div>' +
      '    <p class="device-desc">浸于矿物油中的活泼碱金属，遇水剧烈放氢。</p>' +
      '    <select class="btn btn-secondary btn-sm" id="selSodium" style="width:100%;text-align:left;">' +
      '      <option value="">— 选择存放库位 —</option>' +
      '      <option value="acid">防腐强酸专用库位</option>' +
      '      <option value="sep">干燥独立分离储存室（第5.9条）</option>' +
      '      <option value="alkali">含水碱液区</option>' +
      '    </select>' +
      '  </div>' +
      '</div>' +
      '<div id="hazHintBox" hidden></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">' +
      '  <button class="btn btn-ghost btn-sm" id="btnOpenHazSop">📁 查阅危化品配伍 SOP 卡</button>' +
      '  <button class="btn btn-amber" id="btnConfirmCompat">确认执行安全隔离归位</button>' +
      '</div>';

    var hazHintBox = wrap.querySelector('#hazHintBox');
    var hazHintText = '按 GB 15603-2022 禁忌配伍：浓硫酸 → 防腐强酸专用库位；丙酮 → 易燃液体防爆库位；金属钠 → 干燥独立分离储存室（第 5.9 条）。';
    updateTwoFailHint(hazHintBox, 'rh_rack', hazHintText);

    wrap.querySelector('#btnOpenHazSop').addEventListener('click', function () {
      Sector7.Audio.click();
      Sector7.State.addFile('hazmat_ex_sop');
      Sector7.UI.openFilesModal('hazmat_ex_sop');
    });

    wrap.querySelector('#btnConfirmCompat').addEventListener('click', function () {
      var v1 = wrap.querySelector('#selAcid').value;
      var v2 = wrap.querySelector('#selAcetone').value;
      var v3 = wrap.querySelector('#selSodium').value;
      if (!v1 || !v2 || !v3) {
        Sector7.Audio.alarm();
        Sector7.UI.setNarration('请为全部 3 种危化品都选择对应的合规隔离库位！', 'warn', '[尚未选全]');
        return;
      }
      if (v1 === 'acid' && v2 === 'flam' && v3 === 'sep') {
        Sector7.State.setFlag('rhCompatDone', true);
        Sector7.State.unlockKnowledge('hazmat_storage');
        Sector7.Audio.success();
        Sector7.UI.closeModal();
        Sector7.UI.setNarration('危化品禁忌隔离归位完成！接下来请处理地面围堰内渗漏的金属钠。', 'success', '[配伍合规]');
      } else {
        Sector7.State.recordPuzzleMistake('rh_rack');
        updateTwoFailHint(hazHintBox, 'rh_rack', hazHintText);
        var reason = v1 !== 'acid'
          ? '浓硫酸属于强酸，严禁与强碱或易燃有机物混存，否则将引发剧烈放热或碳化燃烧！'
          : v2 !== 'flam'
          ? '丙酮属于易燃液体，严禁与过氧化氢等强氧化剂混存！'
          : '依据 GB 15603-2022 第 5.9 条，遇水放出易燃气体的金属钠必须独立「分离储存」于干燥专用室！';
        Sector7.State.applyPenalty(10, '危化品禁忌配伍违规', reason + ' 安全值 -10%。', 'hazmat_storage');
      }
    });

    Sector7.UI.openModal('HAZMAT MATRIX', '危化品隔离分储配伍操作台（GB 15603-2022）', wrap);
  }

  function openSodiumSpill() {
    var s = Sector7.State.get();
    if (s.flags.rhSodiumDone) {
      Sector7.UI.setNarration('渗漏的金属钠已被厚层干燥黄沙完全覆盖隔绝空气，无遇湿放氢风险。', 'success', '[干砂覆盖]');
      return;
    }

    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">围堰内的<strong>金属钠（Na · D 类遇湿易燃物）</strong>铁桶倾倒渗漏，活性钠块已暴露在空气中并轻微冒烟！请选择正确的应急处置措施：</div>' +
      '<div class="choice-grid">' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">💧</span><span class="device-name">打开消防水管冲水稀释</span></div>' +
      '    <p class="device-desc">拉出墙边消防水枪，试图用大量冷水把金属钠冲进地漏。</p>' +
      '    <button class="btn btn-sm btn-amber" id="btnNaWater">开水冲洗</button>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🧯</span><span class="device-name">喷射普通 CO₂ 灭火器</span></div>' +
      '    <p class="device-desc">取普通二氧化碳灭火器朝暴露的活泼碱金属喷射。</p>' +
      '    <button class="btn btn-sm btn-amber" id="btnNaCo2">喷射 CO₂</button>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🏜️</span><span class="device-name">铲取干燥黄沙（干砂）覆盖</span></div>' +
      '    <p class="device-desc">从旁侧消防干砂箱铲取干燥黄沙覆盖隔离。</p>' +
      '    <button class="btn btn-sm btn-amber" id="btnNaSand">覆砂隔绝空气</button>' +
      '  </div>' +
      '</div>' +
      '<div id="naHintBox" hidden></div>';

    var naHintBox = wrap.querySelector('#naHintBox');
    var naHintText = 'D 类活泼金属钠遇水会剧烈放氢爆燃，遇 CO₂ 也会继续剧烈燃烧！必须选用「干燥黄沙（干砂）」覆压窒息隔离。';
    updateTwoFailHint(naHintBox, 'rh_spill', naHintText);

    wrap.querySelector('#btnNaWater').addEventListener('click', function () {
      Sector7.State.recordPuzzleMistake('rh_spill');
      if (Sector7.Cinematics && Sector7.Cinematics.playCollapseCutscene) {
        Sector7.Cinematics.playCollapseCutscene('sodium_water_flash');
      }
    });

    wrap.querySelector('#btnNaCo2').addEventListener('click', function () {
      Sector7.State.recordPuzzleMistake('rh_spill');
      updateTwoFailHint(naHintBox, 'rh_spill', naHintText);
      Sector7.State.applyPenalty(
        10,
        'D 类金属钠火灾禁用普通 CO₂ 灭火器',
        '高温活跃的金属钠会直接夺取二氧化碳中的氧原子继续剧烈燃烧！必须使用干燥黄沙（干砂）或 D 类专用金属灭火剂覆盖窒息。安全值 -10%。',
        'hazmat_storage'
      );
    });

    wrap.querySelector('#btnNaSand').addEventListener('click', function () {
      Sector7.State.setFlag('rhSodiumDone', true);
      Sector7.State.unlockKnowledge('hazmat_storage');
      Sector7.Audio.barrelScrape();
      Sector7.UI.closeModal();
      Sector7.UI.setNarration('已铲取干燥黄沙将围堰内金属钠完全覆盖窒息隔离！现在请去右侧 Ex 防爆工具架选对无火花工具开启卡死的防爆门栓。', 'success', '[干砂隔离成功]');
      Sector7.UI.showKnowledgeCard({
        mode: 'success',
        badge: '知识卡 #4 已解锁 · 危化品分储与金属钠干砂处置',
        knowledgeId: 'hazmat_storage'
      });
    });

    Sector7.UI.openModal('D-CLASS SPILL', '金属钠围堰渗漏应急处置（GB 50140 / GB 15603）', wrap);
  }

  function openExToolRack() {
    var s = Sector7.State.get();
    Sector7.State.addFile('hazmat_ex_sop');
    if (s.flags.hasExWrench) {
      Sector7.UI.openFilesModal('hazmat_ex_sop');
      return;
    }

    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">本库房为 <strong>Ex d IIB T4 易燃蒸气防爆区（GB 50058）</strong>，现场弥漫微量丙酮蒸气！请先「🔍 检查材质」，再选用不会产生机械火花的防爆工具去开启卡死门栓（已自动收录 FILE-04 作业卡）：</div>' +
      '<div class="choice-grid">' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🔩</span><span class="device-name">45# 高碳钢重型扳手</span></div>' +
      '    <p class="device-desc">银灰色普通工业碳钢扳手，硬度高、扭矩大。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-wr="ex_steel">🔍 检查材质</button>' +
      '      <button class="btn btn-sm btn-amber" data-wr="use_steel">取用开栓</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🔧</span><span class="device-name">铍青铜防爆扳手 (Ex)</span></div>' +
      '    <p class="device-desc">金铜色铜合金专用扳手，柄身刻有 Ex 钢印。</p>' +
      '    <div class="device-actions">' +
      '      <button class="btn btn-sm btn-secondary" data-wr="ex_cu">🔍 检查材质</button>' +
      '      <button class="btn btn-sm btn-amber" data-wr="use_cu">取用开栓</button>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      '<div id="wrHintBox" hidden></div>' +
      '<div id="wrInspectArea"></div>';

    var area = wrap.querySelector('#wrInspectArea');
    var wrHintBox = wrap.querySelector('#wrHintBox');
    var wrHintText = '易燃蒸气 Ex 防爆区严禁铁器撞击产生火花（45# 高碳钢禁用），请选用金铜色的「铍青铜（Be-Cu）防爆扳手」。';
    updateTwoFailHint(wrHintBox, 'rh_tools', wrHintText);
    wrap.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-wr]');
      if (!btn) return;
      var act = btn.getAttribute('data-wr');
      Sector7.Audio.click();

      if (act === 'ex_steel') {
        area.innerHTML = '<div class="examine-stage" style="margin-top:8px;"><div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.wrench(false) + '</div></div>';
      } else if (act === 'ex_cu') {
        area.innerHTML = '<div class="examine-stage" style="margin-top:8px;"><div class="examine-svg-wrap">' + Sector7.ItemSvgHelper.wrench(true) + '</div></div>';
      } else if (act === 'use_steel') {
        Sector7.State.recordPuzzleMistake('rh_tools');
        if (Sector7.Cinematics && Sector7.Cinematics.playCollapseCutscene) {
          Sector7.Cinematics.playCollapseCutscene('explosion_spark');
        }
      } else if (act === 'use_cu') {
        Sector7.State.setFlag('hasExWrench', true);
        Sector7.State.addItem('ex_wrench');
        Sector7.State.setActiveItem('ex_wrench');
        Sector7.UI.closeModal();
        Sector7.UI.setNarration('已手持「铍青铜（Be-Cu）无火花防爆扳手」！请前往前方门旁点击「卡死防爆门栓」安全解锁。', 'success', '[获得防爆工具]');
      }
    });

    Sector7.UI.openModal('EX TOOL BOARD', 'Ex 防爆区工具检视挂板（GB 50058）', wrap);
  }

  /* ------------------------------------------------------------------------
     ROOM 4（内部ID room3）谜题：应急喷淋与洗眼站（清障 + ≥15 分钟持续冲洗）
     ------------------------------------------------------------------------ */
  function openEyewashStation() {
    var s = Sector7.State.get();
    if (!s.flags.r3BarrelsCleared) {
      Sector7.State.applyPenalty(
        10,
        '应急洗眼喷淋通道被废液桶堵塞',
        '依据 GB 38144-2025，应急喷淋洗眼设施须保证 10 秒步行距离内零障碍可达！请先点击移开挡在洗眼站前方的两只蓝色废液桶。安全值 -10%。',
        'decon_eyewash'
      );
      return;
    }
    if (s.flags.r3DeconDone) {
      Sector7.UI.setNarration('强酸溅洒部位已规范完成 15 分钟流动清水应急冲洗。', 'success', '[洗消完成]');
      return;
    }

    var flushInterval = null;
    var minutesFlushed = 0;

    function stopFlushTimer() {
      if (flushInterval) {
        clearInterval(flushInterval);
        flushInterval = null;
      }
      if (Sector7.Cinematics && Sector7.Cinematics.setShowerVisual) {
        Sector7.Cinematics.setShowerVisual(false);
      }
    }

    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">通道障碍已清除！巡检防护袖口不慎沾染强酸残渍，请选择正确的现场应急洗消处置方式：</div>' +
      '<div class="choice-grid">' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🧪</span><span class="device-name">用强碱溶液直接中和</span></div>' +
      '    <p class="device-desc">手推车上放着一瓶高浓度氢氧化钠碱液，试图“以碱中和酸”。</p>' +
      '    <button class="btn btn-sm btn-amber" id="btnDeconAlkali">倒入中和</button>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🧻</span><span class="device-name">干抹布反复猛擦</span></div>' +
      '    <p class="device-desc">不经过清水冲洗，直接用干燥棉布用力擦拭酸液。</p>' +
      '    <button class="btn btn-sm btn-amber" id="btnDeconWipe">直接干擦</button>' +
      '  </div>' +
      '  <div class="device-card">' +
      '    <div class="device-card-head"><span class="device-emoji">🚿</span><span class="device-name">启动应急喷淋持续冲洗</span></div>' +
      '    <p class="device-desc">拉下紧急冲淋拉杆，以大量流动清水持续稀释冲洗。</p>' +
      '    <button class="btn btn-sm btn-amber" id="btnStartFlush">拉下喷淋拉杆</button>' +
      '  </div>' +
      '</div>' +
      '<div id="eyeHintBox" hidden></div>' +
      '<div class="flush-meter-wrap" id="flushBox" hidden>' +
      '  <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:0.86rem;">' +
      '    <span>应急流动清水连续冲洗计时（演练加速）</span>' +
      '    <strong id="flushTimeText" style="color:var(--crt-cyan);">0.0 / 15.0 分钟</strong>' +
      '  </div>' +
      '  <div class="flush-bar-track"><div class="flush-bar-fill" id="flushFill"></div></div>' +
      '  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
      '    <span id="flushHint" style="font-size:0.8rem;color:var(--text-muted);">水流持续冲洗中，请勿提前关闭阀门，须冲满 15 分钟！</span>' +
      '    <button class="btn btn-sm btn-danger" id="btnStopEarly">提前关闭水阀</button>' +
      '  </div>' +
      '</div>';

    var eyeHintBox = wrap.querySelector('#eyeHintBox');
    var eyeHintText = '强酸溅洒严禁用强碱中和（放热二次灼伤）或干布猛擦，请拉下应急喷淋拉杆用大量流动清水持续冲洗满 15 分钟（GB 38144-2025）。';
    updateTwoFailHint(eyeHintBox, 'r3_eyewash', eyeHintText);

    wrap.querySelector('#btnDeconAlkali').addEventListener('click', function () {
      Sector7.State.recordPuzzleMistake('r3_eyewash');
      updateTwoFailHint(eyeHintBox, 'r3_eyewash', eyeHintText);
      Sector7.State.applyPenalty(
        15,
        '严禁用强碱直接中和强酸灼伤',
        '强酸与强碱中和会在局部瞬间释放大量反应热，导致严重的二次热灼伤！必须立即使用大量流动清水冲洗。安全值 -15%。',
        'decon_eyewash'
      );
    });

    wrap.querySelector('#btnDeconWipe').addEventListener('click', function () {
      Sector7.State.recordPuzzleMistake('r3_eyewash');
      updateTwoFailHint(eyeHintBox, 'r3_eyewash', eyeHintText);
      Sector7.State.applyPenalty(
        10,
        '禁止干布反复擦拭强酸残留',
        '直接用力干擦会破坏表层防护并扩大强酸接触渗透面积，应第一时间用大量流动清水冲洗。安全值 -10%。',
        'decon_eyewash'
      );
    });

    var flushBox = wrap.querySelector('#flushBox');
    var flushFill = wrap.querySelector('#flushFill');
    var flushTimeText = wrap.querySelector('#flushTimeText');
    var btnStart = wrap.querySelector('#btnStartFlush');

    btnStart.addEventListener('click', function () {
      if (flushInterval) return;
      flushBox.hidden = false;
      btnStart.disabled = true;
      minutesFlushed = 0;
      Sector7.Audio.spray();
      if (Sector7.Cinematics && Sector7.Cinematics.setShowerVisual) {
        Sector7.Cinematics.setShowerVisual(true);
      }

      flushInterval = setInterval(function () {
        minutesFlushed = Math.min(15, minutesFlushed + 0.5);
        var pct = (minutesFlushed / 15) * 100;
        flushFill.style.width = pct.toFixed(1) + '%';
        flushTimeText.textContent = minutesFlushed.toFixed(1) + ' / 15.0 分钟';

        if (minutesFlushed >= 15) {
          stopFlushTimer();
          Sector7.State.setFlag('r3DeconDone', true);
          Sector7.State.unlockKnowledge('decon_eyewash');
          var bothReady = Sector7.State.get().flags.r3GasPassed;
          if (bothReady) {
            Sector7.State.unlockRoom('room4');
          }
          Sector7.UI.closeModal();
          Sector7.UI.setNarration(
            bothReady ? '洗消与气体检测均已达标！户外逃生门正在开启！' : '已完成 ≥ 15 分钟流动清水持续冲洗，酸液彻底稀释清除！请继续完成气闸室通风与气体检测。',
            'success',
            '[洗消达标]'
          );
          var showEyeKb = function () {
            Sector7.Audio.success();
            Sector7.UI.showKnowledgeCard({
              mode: 'success',
              badge: '知识卡 #6 已解锁 · 15 分钟应急冲洗完成',
              knowledgeId: 'decon_eyewash'
            });
          };
          if (bothReady) {
            triggerDoorUnlockSequence('r3_door', showEyeKb);
          } else {
            showEyeKb();
          }
        }
      }, 110);
    });

    wrap.querySelector('#btnStopEarly').addEventListener('click', function () {
      if (minutesFlushed < 15) {
        stopFlushTimer();
        btnStart.disabled = false;
        Sector7.State.applyPenalty(
          10,
          '应急冲洗时间不足 15 分钟',
          '当前仅冲洗 ' + minutesFlushed.toFixed(1) + ' 分钟便提前关阀！化学残留未彻底稀释，依据 GB 38144 须连续冲洗不少于 15 分钟。安全值 -10%。',
          'decon_eyewash'
        );
      }
    });

    Sector7.UI.openModal('DECON STATION', '应急喷淋与洗眼站（GB 38144-2025）', wrap, stopFlushTimer);
  }

  /* ------------------------------------------------------------------------
     ROOM 3 谜题 5：气闸环境监测终端（先通风、再检测、O2 19.5%-21%）
     ------------------------------------------------------------------------ */
  function openGasTerminal() {
    var s = Sector7.State.get();
    if (!s.flags.hasGasDetector) {
      Sector7.Audio.alarm();
      Sector7.UI.setNarration('你还未携带「四合一气体检测仪」！可点击顶部进度条「R2」返回反应釜区巡检工作台拾取。', 'warn', '[缺少仪器]');
      return;
    }
    if (s.flags.r3GasPassed) {
      Sector7.UI.setNarration('气闸室气体复测已合格（30 分钟有效期内），高压逃生门联锁已解除。', 'success', '[检测合格]');
      return;
    }

    var animTimer = null;
    var stabilized = s.flags.r3FanRunning && s.flags.r3GasSampled;

    function clearAnim() {
      if (animTimer) {
        clearInterval(animTimer);
        animTimer = null;
      }
    }

    var wrap = document.createElement('div');

    function renderTerminal(o2, cl2, lel, isAnimating) {
      var st = Sector7.State.get();
      var sampled = st.flags.r3GasSampled;
      var fanOn = st.flags.r3FanRunning;
      var o2Ok = sampled && o2 >= 19.5 && o2 <= 21.0;
      var cl2Ok = sampled && cl2 <= 0.1;
      var lelOk = sampled && lel <= 0.2;
      var allOk = o2Ok && cl2Ok && lelOk && !isAnimating;

      wrap.innerHTML =
        '<div class="puzzle-intro">依据 <strong>GB 30871-2022 第 6.4 条</strong>，密闭气闸开启前须严格执行「先通风、再检测、后开启」，确认氧含量 19.5%–21%、有毒与可燃气体达标。</div>' +
        '<div class="gas-meter-screen">' +
        '  <div style="display:flex;justify-content:space-between;font-size:0.78rem;color:#7ec4b0;">' +
        '    <span>四合一便携检测仪联动数据</span>' +
        '    <span>强排风机：' + (fanOn ? '<strong style="color:var(--fine-green);">运行中 (ON)</strong>' : '<strong style="color:#ff7b7b;">未启动 (OFF)</strong>') + '</span>' +
        '  </div>' +
        '  <div class="gas-grid">' +
        '    <div class="gas-cell"><span class="g-name">氧气 O₂</span><span class="g-num ' + (!sampled ? '' : (o2Ok ? 'ok' : 'alarm')) + '">' + (sampled ? o2.toFixed(1) + '%' : '--.-%') + '</span><span class="g-std">合格: 19.5% ~ 21.0%</span></div>' +
        '    <div class="gas-cell"><span class="g-name">氯气 Cl₂</span><span class="g-num ' + (!sampled ? '' : (cl2Ok ? 'ok' : 'alarm')) + '">' + (sampled ? cl2.toFixed(1) + ' ppm' : '--.- ppm') + '</span><span class="g-std">限值: 未检出/符合GBZ 2.1</span></div>' +
        '    <div class="gas-cell"><span class="g-name">可燃气 LEL</span><span class="g-num ' + (!sampled ? '' : (lelOk ? 'ok' : 'alarm')) + '">' + (sampled ? lel.toFixed(1) + '%' : '--.-%') + '</span><span class="g-std">合格: ≤ 0.2% / 0.5%</span></div>' +
        '  </div>' +
        '  <div style="font-size:0.8rem;color:' + (allOk ? 'var(--fine-green)' : '#ffd28a') + ';">' +
        (!sampled
          ? '▶ 请先使用四合一气体检测仪对气闸室采样。'
          : isAnimating
          ? '⏳ 强制机械排风换气中，气体浓度正在持续回稳……'
          : allOk
          ? '✓ 全部气体指标已进入 GB 30871-2022 合格区间（30 分钟有效窗口），可确认解锁气闸！'
          : '⚠ 警报：当前环境缺氧（O₂ 仅 17.6%）且氯气、可燃气超标！请立即开启强制机械排风机换气！') +
        '  </div>' +
        '</div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;">' +
        '  <div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        (!sampled ? '<button class="btn btn-primary" id="btnSampleGas">📟 启动四合一采样检测</button>' : '') +
        (!fanOn ? '<button class="btn btn-secondary" id="btnStartFanHere">🌀 启动强制机械排风机</button>' : '') +
        (allOk ? '<button class="btn btn-primary" id="btnConfirmGasPass">✓ 确认复测合格并解锁气闸门</button>' : '') +
        '  </div>' +
        (!allOk ? '<button class="btn btn-danger btn-sm" id="btnForceOpenAirlock">忽略警报，强行解锁气闸</button>' : '') +
        '</div>';

      var btnSample = wrap.querySelector('#btnSampleGas');
      if (btnSample) {
        btnSample.addEventListener('click', function () {
          Sector7.Audio.click();
          Sector7.State.setFlag('r3GasSampled', true);
          if (Sector7.State.get().flags.r3FanRunning) {
            runStabilizeAnimation();
          } else {
            Sector7.Audio.alarm();
            renderTerminal(17.6, 8.4, 0.8, false);
          }
        });
      }

      var btnFan = wrap.querySelector('#btnStartFanHere');
      if (btnFan) {
        btnFan.addEventListener('click', function () {
          Sector7.State.setFlag('r3FanRunning', true);
          Sector7.Audio.fan();
          if (Sector7.State.get().flags.r3GasSampled) {
            runStabilizeAnimation();
          } else {
            Sector7.State.setFlag('r3GasSampled', true);
            runStabilizeAnimation();
          }
        });
      }

      var btnForce = wrap.querySelector('#btnForceOpenAirlock');
      if (btnForce) {
        btnForce.addEventListener('click', function () {
          if (Sector7.Cinematics && Sector7.Cinematics.playCollapseCutscene) {
            Sector7.Cinematics.playCollapseCutscene('hypoxia_airlock');
          } else {
            Sector7.State.applyPenalty(
              15,
              '未达标强开受限气闸违反 GB 30871-2022',
              '当前气体未检测合格（缺氧且有毒/可燃气体超标），强行开启气闸极易引发窒息与中毒风险！须先强排通风再复测合格。安全值 -15%。',
              'gas_detection'
            );
          }
        });
      }

      var btnConfirm = wrap.querySelector('#btnConfirmGasPass');
      if (btnConfirm) {
        btnConfirm.addEventListener('click', function () {
          Sector7.State.setFlag('r3GasPassed', true);
          Sector7.State.unlockKnowledge('gas_detection');
          var bothReady = Sector7.State.get().flags.r3DeconDone;
          if (bothReady) {
            Sector7.State.unlockRoom('room4');
          }
          Sector7.UI.closeModal();
          Sector7.UI.setNarration(
            bothReady ? '气闸室洗消与气体检测全部合格，户外逃生门正在开启！' : '气闸室气体检测合格（O₂ 20.6% / Cl₂ 0.0 ppm / LEL 0.0%），请确保完成左侧 15 分钟应急洗消后再出门！',
            'success',
            '[气体达标]'
          );
          var showGasKb = function () {
            Sector7.Audio.success();
            Sector7.UI.showKnowledgeCard({
              mode: 'success',
              badge: '知识卡 #7 已解锁 · 先通风再检测合格',
              knowledgeId: 'gas_detection'
            });
          };
          if (bothReady) {
            triggerDoorUnlockSequence('r3_door', showGasKb);
          } else {
            showGasKb();
          }
        });
      }
    }

    function runStabilizeAnimation() {
      clearAnim();
      var step = 0;
      var total = 12;
      animTimer = setInterval(function () {
        step += 1;
        var ratio = step / total;
        var o2 = 17.6 + (20.6 - 17.6) * ratio;
        var cl2 = Math.max(0, 8.4 * (1 - ratio));
        var lel = Math.max(0, 0.8 * (1 - ratio));
        if (step >= total) {
          clearAnim();
          stabilized = true;
          Sector7.Audio.pickup();
          renderTerminal(20.6, 0.0, 0.0, false);
        } else {
          renderTerminal(o2, cl2, lel, true);
        }
      }, 140);
    }

    if (stabilized) {
      renderTerminal(20.6, 0.0, 0.0, false);
    } else if (s.flags.r3GasSampled) {
      if (s.flags.r3FanRunning) {
        renderTerminal(17.6, 8.4, 0.8, true);
        runStabilizeAnimation();
      } else {
        renderTerminal(17.6, 8.4, 0.8, false);
      }
    } else {
      renderTerminal(0, 0, 0, false);
    }

    Sector7.UI.openModal('GAS MONITOR', '气闸室四合一气体检测与通风联动', wrap, clearAnim);
  }

  /* ------------------------------------------------------------------------
     ROOM 4 谜题 6：风向标观测 & 上风向高地集合点应急报警
     ------------------------------------------------------------------------ */
  function openWindsockCloseup() {
    Sector7.State.setFlag('r4WindChecked', true);
    var fails = Sector7.State.getPuzzleMistakes('r4_evac');
    var hintBlock = fails >= 2
      ? '<div class="two-fail-hint" style="width:100%;text-align:left;">' +
        '  <strong>💡 已连续误判 ' + fails + ' 次 · 规程提示（GB 11984-2024）：</strong>' +
        '  风袋被吹向屏幕右侧（东南），说明当前为<strong>西北风</strong>；氯气相对密度 ≈ 2.48（远重于空气），会顺风贴地流向右侧东南主大门，并大量沉降积聚在正前方低洼地下管廊！唯一安全撤离方向是沿左侧钢梯登上<strong>西北上风侧高架平台</strong>。' +
        '</div>'
      : '<div style="width:100%;padding:10px 12px;border-radius:5px;background:rgba(12,18,24,0.85);border:1px solid var(--border-steel);font-size:0.84rem;color:#c7d8e3;line-height:1.65;">' +
        '  <div style="color:#f5b864;font-weight:700;margin-bottom:4px;">📻 厂区混乱对讲杂音（仅供参考，切勿盲从）：</div>' +
        '  <div>• 老张：“雨太大了！右侧<strong>东南主大门</strong>平时就是厂区常规出口，路面宽阔能直冲公路，顺风跑还省力！”</div>' +
        '  <div>• 小刘：“外面风吹得睁不开眼，要不钻进正前方<strong>封闭的地下综合管廊</strong>？密闭无风，应该能避开外面的雨雾吧……”</div>' +
        '  <div style="margin-top:6px;color:var(--text-muted);font-size:0.78rem;">提示：本次不直接给出结论，请结合上方风袋摆向与「📁 文档 → 氯气 SDS」中的理化密度参数自主研判！</div>' +
        '</div>';

    var html =
      '<div class="examine-stage">' +
      '  <div class="examine-svg-wrap">' +
      '    <svg viewBox="0 0 300 170" xmlns="http://www.w3.org/2000/svg">' +
      '      <rect x="8" y="8" width="284" height="154" rx="10" fill="#071117" stroke="#365366" stroke-width="2"/>' +
      '      <line x1="72" y1="26" x2="72" y2="146" stroke="#9db4c2" stroke-width="5"/>' +
      '      <polygon points="78,38 192,48 192,70 78,80" fill="#f97316"/>' +
      '      <polygon points="106,40.5 132,43 132,75 106,77.5" fill="#f8fafc"/>' +
      '      <polygon points="156,45 176,47 176,71 156,73" fill="#f8fafc"/>' +
      '      <path d="M 96 106 H 236 M 224 96 L 242 106 L 224 116" fill="none" stroke="#94a3b8" stroke-width="2.5" stroke-dasharray="5 4" stroke-linecap="round"/>' +
      '      <text x="165" y="138" text-anchor="middle" fill="#cbd5e1" font-size="11.5">高杆红白风袋正朝屏幕右侧（东南方向）强烈摆动</text>' +
      '    </svg>' +
      '  </div>' +
      hintBlock +
      '</div>';
    Sector7.UI.openModal('WIND OBSERVATION', '夜间厂区风向标现场观测', html);
  }

  function openFinalEmergencyReport() {
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">' +
      '  你已避开下风向毒气羽流与低洼管廊，安全登上<strong>西北方上风侧高地应急集合点</strong>！<br/>' +
      '  请最后一步通过应急专线，勾选规范报警必须向厂区调度与 119 报告的关键信息：' +
      '</div>' +
      '<div class="report-checklist">' +
      '  <label class="report-check-item"><input type="checkbox" value="loc" /> <strong>事故准确地点：</strong>七号精细化工中试车间及 2 号液氯储罐区</label>' +
      '  <label class="report-check-item"><input type="checkbox" value="chem" /> <strong>泄漏介质与处置进展：</strong>液氯钢瓶阀微漏；配电柜 E 类火已扑灭且泵组已完成 LOTO 隔离</label>' +
      '  <label class="report-check-item"><input type="checkbox" value="wind" /> <strong>现场气象风向：</strong>当前西北风，毒气正向东南下风向低空扩散，须设立警戒线</label>' +
      '  <label class="report-check-item"><input type="checkbox" value="people" /> <strong>人员撤离情况：</strong>值班员已撤至西北高地集合点，现场无滞留被困人员</label>' +
      '  <label class="report-check-item"><input type="checkbox" value="hide" /> 暂不向外部应急部门通报介质名称，天亮后内部自行处理即可</label>' +
      '</div>' +
      '<div id="callHintBox" hidden></div>' +
      '<div style="display:flex;justify-content:flex-end;">' +
      '  <button class="btn btn-amber btn-lg" id="btnSubmitReport">📡 发送应急报警并结束演练</button>' +
      '</div>';

    var callHintBox = wrap.querySelector('#callHintBox');
    var callHintText = '规范危化品报警必须勾选前 4 项（准确地点、泄漏介质与处置进展、风向气象、人员撤离情况），严禁勾选最后一项隐瞒不报！';
    updateTwoFailHint(callHintBox, 'r4_call', callHintText);

    wrap.querySelector('#btnSubmitReport').addEventListener('click', function () {
      var boxes = wrap.querySelectorAll('input[type="checkbox"]');
      var vals = [];
      for (var i = 0; i < boxes.length; i++) {
        if (boxes[i].checked) vals.push(boxes[i].value);
      }
      if (vals.indexOf('hide') !== -1) {
        Sector7.State.recordPuzzleMistake('r4_call');
        updateTwoFailHint(callHintBox, 'r4_call', callHintText);
        Sector7.State.applyPenalty(
          15,
          '严禁瞒报迟报危化品泄漏事故',
          '液氯属于剧毒危险化学品，发生泄漏必须第一时间如实上报事故地点、泄漏介质与风向以便启动周边应急疏散！安全值 -15%。',
          'chlorine_evac'
        );
        return;
      }
      if (vals.length < 4) {
        Sector7.State.recordPuzzleMistake('r4_call');
        updateTwoFailHint(callHintBox, 'r4_call', callHintText);
        Sector7.Audio.alarm();
        Sector7.UI.setNarration('应急报警要素不完整！请完整勾选事故地点、泄漏介质、当前风向与人员撤离情况 4 项核心信息。', 'warn', '[信息缺漏]');
        return;
      }
      Sector7.UI.closeModal();
      Sector7.State.completeEscape();
    });

    Sector7.UI.openModal('EMERGENCY CALL', '西北高地集合点 · 规范应急报警终端', wrap);
  }

  /* ------------------------------------------------------------------------
     统一场景热区点击分发器（含严格跨房间/未解锁拦截守卫，杜绝隔墙瞬移 Bug！）
     ------------------------------------------------------------------------ */
  function handleHotspot(hotspotId) {
    var s = Sector7.State.get();

    // 严格校验目标归属区域：处于当前房间且目标房间未解锁或未进入时，禁止任何跨房间交互！
    var ownerRoom = getHotspotOwnerRoom(hotspotId);
    if (ownerRoom) {
      var isUnlocked = s.unlockedRooms.indexOf(ownerRoom) !== -1;
      if (!isUnlocked || ownerRoom !== s.currentRoom) {
        Sector7.Audio.alarm();
        Sector7.UI.setNarration(
          '当前区域封锁尚未解除或尚未进入目标区域，无法隔墙跨房间操作下一区设备！请先完成本区处置。',
          'warn',
          '[跨区拦截]'
        );
        return;
      }
    }

    // --- ROOM 1 ---
    if (hotspotId === 'r1_desk') {
      var added1 = Sector7.State.addFile('shift_log');
      var added2 = Sector7.State.addFile('chlorine_sds');
      if (added1 || added2) {
        Sector7.UI.setNarration('已从中控台收集《七号车间夜间值班日志》与《氯气 SDS 说明书》，随时可在右上角「📁 文档」查阅。', 'success', '[获得文档]');
      }
      Sector7.UI.openFilesModal('chlorine_sds');
      return;
    }

    if (hotspotId === 'r1_ppe') {
      openPpeCabinet();
      return;
    }

    if (hotspotId === 'r1_keypad') {
      openRoom1Keypad();
      return;
    }

    if (hotspotId === 'r1_door') {
      if (s.flags.r1DoorUnlocked) {
        Sector7.State.goToRoom('room2');
      } else if (!s.flags.scbaEquipped) {
        Sector7.State.applyPenalty(
          10,
          '未穿戴呼吸防护试图强闯泄漏区域',
          '气密门传感器检测到门外存在氯气泄漏！必须先在左侧 PPE 柜检查并穿戴 29 MPa 合格 SCBA 正压式空气呼吸器，再核验 SDS 解锁门禁。安全值 -10%。',
          'scba_sds'
        );
      } else {
        Sector7.UI.setNarration('气密门联锁尚未解除，请点击门左侧的电子联锁终端核验氯气 SDS 象形图。', 'warn', '[门禁锁定]');
      }
      return;
    }

    // --- ROOM 2 ---
    if (hotspotId === 'r2_bench') {
      var gotSop = Sector7.State.addFile('fire_loto_sop');
      var gotMeter = !s.flags.hasGasDetector;
      if (gotMeter) {
        Sector7.State.setFlag('hasGasDetector', true);
        Sector7.State.addItem('gas_detector');
      }
      if (gotSop || gotMeter) {
        Sector7.UI.setNarration('已从巡检工作台拾取「四合一气体检测仪」并收集《带电灭火与 LOTO 隔离卡》！', 'success', '[获得装备]');
      }
      Sector7.UI.openFilesModal('fire_loto_sop');
      return;
    }

    if (hotspotId === 'r2_extinguishers') {
      openExtinguisherRack();
      return;
    }

    if (hotspotId === 'r2_fire') {
      if (s.flags.r2FireOut) {
        if (!s.flags.hasLotoKit) {
          Sector7.State.setFlag('hasLotoKit', true);
          Sector7.State.addItem('loto_kit');
          Sector7.UI.setNarration('已从配电柜侧盒取出个人「LOTO 锁具与挂牌」，请前往反应釜黄色隔离箱执行能量隔离。', 'success', '[获得锁具]');
        } else {
          Sector7.UI.setNarration('配电柜电弧火情已扑灭，无复燃迹象。', 'success', '[火情解除]');
        }
        return;
      }

      // 只要背包里有合规 ABC 干粉灭火器，播放第一人称手持 3D 灭火器喷射干粉压灭火苗的实景动作！
      if (s.inventory.indexOf('abc_extinguisher') !== -1) {
        function finishExtinguish() {
          Sector7.State.removeItem('abc_extinguisher');
          Sector7.State.setFlag('r2FireOut', true);
          Sector7.State.setFlag('hasLotoKit', true);
          Sector7.State.addItem('loto_kit');
          Sector7.State.unlockKnowledge('class_e_fire');
          Sector7.Audio.success();
          Sector7.UI.setNarration('干粉精准覆盖电弧起火点，配电柜火情彻底扑灭！同时从柜旁安全盒取得了「LOTO 锁具与挂牌」。', 'success', '[灭火成功]');
          Sector7.UI.showKnowledgeCard({
            mode: 'success',
            badge: '知识卡 #2 已解锁 · E 类带电火灾规范扑灭',
            knowledgeId: 'class_e_fire'
          });
        }

        if (Sector7.Cinematics && Sector7.Cinematics.playExtinguishFire) {
          Sector7.Cinematics.playExtinguishFire(finishExtinguish);
        } else {
          Sector7.Audio.spray();
          finishExtinguish();
        }
      } else {
        Sector7.Audio.alarm();
        Sector7.UI.setNarration('配电柜正发生 E 类带电火灾！请先点击左侧「灭火器材架」，通过检查细节甄别并取用合规的灭火器。', 'warn', '[带电火情]');
      }
      return;
    }

    if (hotspotId === 'r2_loto') {
      openLotoConsole();
      return;
    }

    if (hotspotId === 'r2_door') {
      if (!s.flags.r2LotoDone) {
        Sector7.UI.setNarration('气闸滑门受工艺安全联锁保护：须先扑灭带电火情并完成反应釜 LOTO 能量隔离。', 'warn', '[联锁锁定]');
        return;
      }
      if (!s.flags.hasGasDetector) {
        Sector7.UI.setNarration('提示：右侧小工作台上还放着「四合一气体检测仪」，建议先拿上再继续前进！', 'warn', '[遗漏装备]');
        return;
      }
      Sector7.State.goToRoom('room_hazmat');
      return;
    }

    // --- NEW ROOM 3 (room_hazmat: 危化品分储与防爆库房) ---
    if (hotspotId === 'rh_rack') {
      openHazmatCompatRack();
      return;
    }

    if (hotspotId === 'rh_spill') {
      openSodiumSpill();
      return;
    }

    if (hotspotId === 'rh_tools') {
      openExToolRack();
      return;
    }

    if (hotspotId === 'rh_latch') {
      if (s.flags.rhDoorUnlocked) {
        Sector7.UI.setNarration('防爆门栓已旋开，Ex 防爆气密门已解锁，可进入「缓冲与洗消气闸（R4）」。', 'success', '[门栓已开]');
        return;
      }
      if (!s.flags.rhCompatDone || !s.flags.rhSodiumDone) {
        Sector7.Audio.alarm();
        Sector7.UI.setNarration('库房险情尚未解除！请先完成左侧「危化品分储架」归位，并用干砂覆盖围堰内的「金属钠泄漏」。', 'warn', '[险情未除]');
        return;
      }
      if (!s.flags.hasExWrench) {
        Sector7.Audio.alarm();
        Sector7.UI.setNarration('防爆门栓严重锈死卡住！请前往右侧「Ex 防爆工具架」甄别并取用无火花防爆扳手。', 'warn', '[缺少防爆工具]');
        return;
      }

      function finishUnlockExDoor() {
        Sector7.State.removeItem('ex_wrench');
        Sector7.State.setFlag('rhDoorUnlocked', true);
        Sector7.State.unlockRoom('room3');
        Sector7.State.unlockKnowledge('ex_tools');
        Sector7.UI.setNarration('铍青铜防爆扳手无火花安全旋开卡死门栓！Ex 防爆气密门正在液压滑开！', 'success', '[防爆门解锁]');
        triggerDoorUnlockSequence('rh_door', function () {
          Sector7.Audio.success();
          Sector7.UI.showKnowledgeCard({
            mode: 'success',
            badge: '知识卡 #5 已解锁 · Ex 防爆区铜合金无火花工具',
            knowledgeId: 'ex_tools'
          });
        });
      }

      if (Sector7.Cinematics && Sector7.Cinematics.playWrenchTurn) {
        Sector7.Cinematics.playWrenchTurn(finishUnlockExDoor);
      } else {
        finishUnlockExDoor();
      }
      return;
    }

    if (hotspotId === 'rh_door') {
      if (!s.flags.rhDoorUnlocked) {
        Sector7.UI.setNarration('Ex 防爆气密门被门旁卡死的手动门栓锁死，请先消除库房危化品隐患并用防爆铜扳手旋开门栓。', 'warn', '[防爆门锁定]');
        return;
      }
      Sector7.State.goToRoom('room3');
      return;
    }

    // --- ROOM 4 (内部ID room3: 洗消缓冲气闸) ---
    if (hotspotId === 'r3_spill') {
      if (Sector7.State.addFile('decon_gas_sop')) {
        Sector7.UI.setNarration('已收集前班操作工留下的《洗消应急处理与气闸检测记录》（FILE-04）。', 'success', '[获得文档]');
      }
      Sector7.UI.openFilesModal('decon_gas_sop');
      return;
    }

    if (hotspotId === 'r3_barrels') {
      if (!s.flags.r3BarrelsCleared) {
        Sector7.State.setFlag('r3BarrelsCleared', true);
        Sector7.Audio.barrelScrape();
        Sector7.UI.setNarration('已将违规堆放的两只蓝色废液桶推离至暂存角，应急喷淋洗眼站恢复 10 秒零障碍可达！现在可点击洗眼站进行冲洗。', 'success', '[通道清障]');
      } else {
        Sector7.UI.setNarration('应急洗眼站前方通道已清空畅通。', 'success', '[通道畅通]');
      }
      return;
    }

    if (hotspotId === 'r3_eyewash') {
      openEyewashStation();
      return;
    }

    if (hotspotId === 'r3_fan') {
      if (!s.flags.r3FanRunning) {
        Sector7.State.setFlag('r3FanRunning', true);
        Sector7.Audio.fan();
        Sector7.UI.setNarration('强制机械排风机已启动！新鲜空气正在快速置换气闸室，请点击最右侧「气闸环境监测终端」进行气体检测。', 'success', '[通风启动]');
      } else {
        Sector7.UI.setNarration('强制机械排风机正在稳定运行，可前往右侧监测终端确认气体合格。', 'success', '[通风运行]');
      }
      return;
    }

    if (hotspotId === 'r3_sensor') {
      openGasTerminal();
      return;
    }

    if (hotspotId === 'r3_door') {
      if (!s.flags.r3DeconDone) {
        Sector7.Audio.alarm();
        Sector7.UI.setNarration('防护袖口沾染的强酸残液尚未洗消！请先清障并使用左侧应急喷淋持续冲洗满 15 分钟。', 'warn', '[须先洗消]');
        return;
      }
      if (!s.flags.r3GasPassed) {
        Sector7.State.applyPenalty(
          10,
          '未通过气体检测试图开启高压气闸门',
          '受限气闸必须严格执行「先通风、再检测、后开启」，请点击最右侧环境监测终端确认 O₂ 及有毒气体达标。安全值 -10%。',
          'gas_detection'
        );
        return;
      }
      Sector7.State.unlockRoom('room4');
      Sector7.State.goToRoom('room4');
      return;
    }

    // --- ROOM 4 ---
    if (hotspotId === 'r4_windsock') {
      openWindsockCloseup();
      return;
    }

    if (hotspotId === 'r4_downwind') {
      if (Sector7.Cinematics && Sector7.Cinematics.playCollapseCutscene) {
        Sector7.Cinematics.playCollapseCutscene('downwind_chlorine');
      } else {
        Sector7.State.applyPenalty(
          15,
          '严禁沿下风向撤离（东南方厂区主大门）',
          '高杆风向标显示当前为西北风，东南主大门正处于液氯低空羽流扩散路径中！GB 11984-2024 严禁顺风撤离，请向上风侧高地转移。安全值 -15%。',
          'chlorine_evac'
        );
      }
      return;
    }

    if (hotspotId === 'r4_culvert') {
      if (Sector7.Cinematics && Sector7.Cinematics.playCollapseCutscene) {
        Sector7.Cinematics.playCollapseCutscene('culvert_chlorine');
      } else {
        Sector7.State.applyPenalty(
          15,
          '严禁进入地下管廊等低洼区域',
          '氯气相对密度约为空气的 2.5 倍，泄漏后会大量沉降积聚在地下管沟与低洼死角！请立刻避开低洼处，前往上风侧高地。安全值 -15%。',
          'chlorine_evac'
        );
      }
      return;
    }

    if (hotspotId === 'r4_upwind') {
      openFinalEmergencyReport();
      return;
    }
  }

  Sector7.Puzzles = {
    handleHotspot: handleHotspot
  };
})(window);
