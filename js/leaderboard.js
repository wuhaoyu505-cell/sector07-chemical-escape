/* ==========================================================================
   leaderboard.js — 玩家自拟 ID 档案与应急演练公开排行榜（纯前端本地持久化 + 成绩码跨端汇入）
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  var STORAGE_KEY = 'sector07_leaderboard_v1';
  var PLAYER_ID_KEY = 'sector07_player_id_v1';

  var RANK_WEIGHT = { S: 3, A: 2, B: 1 };

  // 内置 3 条演示基准成绩，确保首次打开开屏页榜单即有参考标杆
  var SEED_RECORDS = [
    { id: 'seed_1', playerId: '化工2301-林工', rank: 'S', elapsedSeconds: 222, safety: 100, mistakes: 0, ts: '基准纪录', isSeed: true },
    { id: 'seed_2', playerId: '安全2302-陈巡检', rank: 'A', elapsedSeconds: 318, safety: 85, mistakes: 1, ts: '基准纪录', isSeed: true },
    { id: 'seed_3', playerId: '演练参考基准', rank: 'B', elapsedSeconds: 425, safety: 60, mistakes: 3, ts: '基准纪录', isSeed: true }
  ];

  var lastInsertedId = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTime(sec) {
    var s = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function formatNowStamp() {
    var d = new Date();
    var mo = d.getMonth() + 1;
    var da = d.getDate();
    var hh = d.getHours();
    var mm = d.getMinutes();
    return (mo < 10 ? '0' : '') + mo + '-' + (da < 10 ? '0' : '') + da + ' ' +
      (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }

  function loadRaw() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return SEED_RECORDS.slice();
  }

  function saveRaw(list) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      }
    } catch (e) {}
  }

  function sortRecords(list) {
    return list.slice().sort(function (a, b) {
      var wa = RANK_WEIGHT[a.rank] || 0;
      var wb = RANK_WEIGHT[b.rank] || 0;
      if (wb !== wa) return wb - wa;
      if ((a.elapsedSeconds || 9999) !== (b.elapsedSeconds || 9999)) {
        return (a.elapsedSeconds || 9999) - (b.elapsedSeconds || 9999);
      }
      return (a.mistakes || 0) - (b.mistakes || 0);
    });
  }

  function getPlayerId() {
    try {
      return (global.localStorage && global.localStorage.getItem(PLAYER_ID_KEY)) || '';
    } catch (e) {
      return '';
    }
  }

  function setPlayerId(name) {
    var clean = String(name || '').trim().slice(0, 18);
    try {
      if (global.localStorage) {
        global.localStorage.setItem(PLAYER_ID_KEY, clean);
      }
    } catch (e) {}
    return clean;
  }

  function mergeExternalRecord(rec) {
    if (!rec || !rec.playerId || !rec.rank) return false;
    var list = loadRaw();
    var dup = list.some(function (item) {
      return item.id && rec.id && item.id === rec.id;
    });
    if (dup) return false;
    list.push({
      id: rec.id || ('imp_' + Date.now() + '_' + Math.floor(Math.random() * 1000)),
      playerId: String(rec.playerId).trim().slice(0, 18),
      rank: RANK_WEIGHT[rec.rank] ? rec.rank : 'B',
      elapsedSeconds: Math.max(1, parseInt(rec.elapsedSeconds, 10) || 60),
      safety: Math.max(0, Math.min(100, parseInt(rec.safety, 10) || 70)),
      mistakes: Math.max(0, parseInt(rec.mistakes, 10) || 0),
      ts: rec.ts || formatNowStamp(),
      isSeed: false
    });
    var sorted = sortRecords(list).slice(0, 30);
    saveRaw(sorted);
    return true;
  }

  function tryImportFromUrlHash() {
    try {
      var hash = global.location && global.location.hash;
      if (!hash || hash.indexOf('lb=') === -1) return;
      var part = hash.split('lb=')[1].split('&')[0];
      if (!part) return;
      var jsonStr = decodeURIComponent(escape(atob(decodeURIComponent(part))));
      var arr = JSON.parse(jsonStr);
      if (Array.isArray(arr)) {
        arr.forEach(mergeExternalRecord);
      } else if (arr && arr.playerId) {
        mergeExternalRecord(arr);
      }
    } catch (e) {}
  }

  function addRecord(entry) {
    var list = loadRaw();
    var newRec = {
      id: 'run_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      playerId: String(entry.playerId || getPlayerId() || '匿名巡检员').trim().slice(0, 18),
      rank: RANK_WEIGHT[entry.rank] ? entry.rank : 'B',
      elapsedSeconds: Math.max(1, Math.floor(entry.elapsedSeconds || 1)),
      safety: Math.max(0, Math.min(100, Math.floor(entry.safety || 0))),
      mistakes: Math.max(0, Math.floor(entry.mistakes || 0)),
      ts: formatNowStamp(),
      isSeed: false
    };
    list.push(newRec);
    var sorted = sortRecords(list).slice(0, 30);
    lastInsertedId = newRec.id;
    saveRaw(sorted);
    refreshTitleBoard();
    return newRec;
  }

  function getAll() {
    return sortRecords(loadRaw());
  }

  function exportShareCode() {
    var reals = getAll().filter(function (r) { return !r.isSeed; }).slice(0, 10);
    if (reals.length === 0) reals = getAll().slice(0, 3);
    try {
      return btoa(unescape(encodeURIComponent(JSON.stringify(reals))));
    } catch (e) {
      return '';
    }
  }

  function importShareCode(code) {
    try {
      var clean = String(code || '').trim();
      if (clean.indexOf('lb=') !== -1) {
        clean = clean.split('lb=')[1].split('&')[0];
      }
      var jsonStr = decodeURIComponent(escape(atob(decodeURIComponent(clean))));
      var parsed = JSON.parse(jsonStr);
      var added = 0;
      if (Array.isArray(parsed)) {
        parsed.forEach(function (r) { if (mergeExternalRecord(r)) added += 1; });
      } else if (parsed && parsed.playerId) {
        if (mergeExternalRecord(parsed)) added += 1;
      }
      refreshTitleBoard();
      return added;
    } catch (e) {
      return -1;
    }
  }

  function renderBoardHtml(maxRows) {
    var all = getAll();
    var rows = maxRows ? all.slice(0, maxRows) : all;
    if (rows.length === 0) {
      return '<div class="lb-empty">暂无通关记录，快来成为第一位完成演练的巡检员！</div>';
    }
    var html =
      '<table class="lb-table">' +
      '  <thead><tr><th>#</th><th>巡检员 ID</th><th>等级</th><th>耗时</th><th>失误</th></tr></thead>' +
      '  <tbody>';
    rows.forEach(function (r, idx) {
      var medal = idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : String(idx + 1)));
      var isMe = lastInsertedId && r.id === lastInsertedId;
      html +=
        '<tr class="' + (isMe ? 'lb-row-me' : (r.isSeed ? 'lb-row-seed' : '')) + '">' +
        '  <td class="lb-col-rank">' + medal + '</td>' +
        '  <td class="lb-col-id">' + escapeHtml(r.playerId) + (isMe ? ' <span class="lb-tag-new">NEW</span>' : '') + '</td>' +
        '  <td><span class="lb-grade grade-' + r.rank + '">' + r.rank + '</span></td>' +
        '  <td class="lb-col-time">' + formatTime(r.elapsedSeconds) + '</td>' +
        '  <td class="lb-col-err">' + r.mistakes + '</td>' +
        '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function refreshTitleBoard() {
    var body = document.getElementById('titleLeaderboardBody');
    if (body) {
      body.innerHTML = renderBoardHtml(8);
    }
    var countEl = document.getElementById('lbTotalCount');
    if (countEl) {
      countEl.textContent = String(getAll().length);
    }
  }

  function openFullLeaderboardModal() {
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro">按「通关等级（S &gt; A &gt; B）→ 通关耗时 → 失误次数」实时排序。所有人均可直接查看榜单，也可复制成绩码与同学跨设备汇入排行。</div>' +
      '<div class="lb-modal-scroll">' + renderBoardHtml(30) + '</div>' +
      '<div class="lb-share-box">' +
      '  <div class="lb-share-row">' +
      '    <button class="btn btn-secondary btn-sm" id="btnCopyLbLink">🔗 复制我的成绩分享链接</button>' +
      '    <span id="lbShareStatus" style="font-size:0.78rem;color:var(--text-muted);"></span>' +
      '  </div>' +
      '  <div class="lb-import-row">' +
      '    <input type="text" class="lb-input" id="lbImportInput" placeholder="粘贴同学分享的成绩链接或成绩码汇入榜单…" />' +
      '    <button class="btn btn-amber btn-sm" id="btnImportLb">导入榜单</button>' +
      '  </div>' +
      '</div>';

    wrap.querySelector('#btnCopyLbLink').addEventListener('click', function () {
      var code = exportShareCode();
      var base = (global.location && global.location.href) ? global.location.href.split('#')[0] : '';
      var link = base ? (base + '#lb=' + encodeURIComponent(code)) : code;
      var status = wrap.querySelector('#lbShareStatus');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(function () {
          status.textContent = '✓ 已复制分享链接，发给同学打开即可自动合并你的成绩！';
        }).catch(function () {
          status.textContent = '请手动复制：' + code.slice(0, 28) + '...';
        });
      } else {
        status.textContent = '成绩码已生成，可粘贴导入。';
      }
    });

    wrap.querySelector('#btnImportLb').addEventListener('click', function () {
      var inp = wrap.querySelector('#lbImportInput');
      var status = wrap.querySelector('#lbShareStatus');
      var n = importShareCode(inp.value);
      if (n > 0) {
        status.textContent = '✓ 成功汇入 ' + n + ' 条同学成绩！';
        wrap.querySelector('.lb-modal-scroll').innerHTML = renderBoardHtml(30);
        inp.value = '';
      } else if (n === 0) {
        status.textContent = '这些成绩已在当前榜单中，无需重复导入。';
      } else {
        status.textContent = '⚠ 成绩码格式无效，请检查是否粘贴完整。';
      }
    });

    Sector7.UI.openModal('LEADERBOARD', '七号化工厂 · 应急演练完整排行榜', wrap);
  }

  tryImportFromUrlHash();

  Sector7.Leaderboard = {
    getPlayerId: getPlayerId,
    setPlayerId: setPlayerId,
    getAll: getAll,
    addRecord: addRecord,
    renderBoardHtml: renderBoardHtml,
    refreshTitleBoard: refreshTitleBoard,
    openFullLeaderboardModal: openFullLeaderboardModal
  };
})(window);
