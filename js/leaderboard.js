/* ==========================================================================
   leaderboard.js — 玩家自拟 ID 档案与 PC/手机/微信双端自动互通云端排行榜
   - 云端存储：公开免鉴权 CORS KV (textdb.online)，自动拉取/合并/同步，无需手动导入
   - 离线容错：本地 localStorage 缓存兜底，断网或 file:// 打开同样零报错流畅运行
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  var STORAGE_KEY = 'sector07_leaderboard_v2';
  var PLAYER_ID_KEY = 'sector07_player_id_v1';
  var CLOUD_KEY = 'sector07_wuhaoyu505_lb_v1';
  var CLOUD_GET_URL = 'https://textdb.online/' + CLOUD_KEY;
  var CLOUD_POST_URL = 'https://textdb.online/update/?key=' + CLOUD_KEY;

  var RANK_WEIGHT = { S: 3, A: 2, B: 1 };

  var SEED_RECORDS = [
    { id: 'seed_1', playerId: '化工2301-林工', rank: 'S', elapsedSeconds: 222, safety: 100, mistakes: 0, ts: '基准纪录', isSeed: true },
    { id: 'seed_2', playerId: '安全2302-陈巡检', rank: 'A', elapsedSeconds: 318, safety: 85, mistakes: 1, ts: '基准纪录', isSeed: true },
    { id: 'seed_3', playerId: '演练参考基准', rank: 'B', elapsedSeconds: 425, safety: 60, mistakes: 3, ts: '基准纪录', isSeed: true }
  ];

  var lastInsertedId = null;
  var cloudStatusText = 'CLOUD SYNC // 双端实时互通榜单';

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

  function sanitizeRecord(r) {
    if (!r || !r.playerId) return null;
    return {
      id: String(r.id || ('r_' + Date.now() + '_' + Math.floor(Math.random() * 1000))).slice(0, 40),
      playerId: String(r.playerId).trim().slice(0, 18),
      rank: RANK_WEIGHT[r.rank] ? r.rank : 'B',
      elapsedSeconds: Math.max(1, parseInt(r.elapsedSeconds, 10) || 60),
      safety: Math.max(0, Math.min(100, parseInt(r.safety, 10) || 70)),
      mistakes: Math.max(0, parseInt(r.mistakes, 10) || 0),
      ts: String(r.ts || formatNowStamp()).slice(0, 20),
      isSeed: !!r.isSeed
    };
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

  function mergeLists(listA, listB) {
    var map = {};
    var out = [];
    function ingest(arr) {
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i++) {
        var clean = sanitizeRecord(arr[i]);
        if (!clean) continue;
        if (!map[clean.id]) {
          map[clean.id] = true;
          out.push(clean);
        }
      }
    }
    ingest(listA);
    ingest(listB);
    if (out.length === 0) ingest(SEED_RECORDS);
    return sortRecords(out).slice(0, 40);
  }

  function loadLocal() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return sortRecords(parsed);
      }
    } catch (e) {}
    return SEED_RECORDS.slice();
  }

  function saveLocal(list) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      }
    } catch (e) {}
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

  function setSyncBadge(text) {
    cloudStatusText = text;
    var el = document.getElementById('lbSyncBadge');
    if (el) el.textContent = text;
  }

  function canUseCloud() {
    return typeof fetch === 'function';
  }

  function fetchCloudRecords() {
    if (!canUseCloud()) return Promise.resolve(null);
    return fetch(CLOUD_GET_URL + '?_t=' + Date.now(), { method: 'GET', cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) return null;
        return res.text();
      })
      .then(function (txt) {
        if (!txt) return null;
        var parsed = JSON.parse(txt);
        if (parsed && Array.isArray(parsed.records)) return parsed.records;
        if (Array.isArray(parsed)) return parsed;
        return null;
      })
      .catch(function () {
        return null;
      });
  }

  function pushCloudRecords(records) {
    if (!canUseCloud()) return Promise.resolve(false);
    var payload = JSON.stringify({ records: records.slice(0, 40) });
    return fetch(CLOUD_POST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'value=' + encodeURIComponent(payload)
    })
      .then(function (res) { return res.ok; })
      .catch(function () { return false; });
  }

  function syncFromCloud(onDone) {
    setSyncBadge('CLOUD SYNC // 正在同步云端榜单…');
    return fetchCloudRecords().then(function (remote) {
      if (remote && remote.length > 0) {
        var merged = mergeLists(remote, loadLocal());
        saveLocal(merged);
        setSyncBadge('☁️ CLOUD SYNC // 双端实时已同步');
      } else {
        setSyncBadge('💾 LOCAL MODE // 离线本地榜单');
      }
      refreshTitleBoard();
      refreshWinBoard();
      if (onDone) onDone();
    });
  }

  function addRecord(entry) {
    var newRec = sanitizeRecord({
      id: 'run_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      playerId: entry.playerId || getPlayerId() || '匿名巡检员',
      rank: entry.rank,
      elapsedSeconds: entry.elapsedSeconds,
      safety: entry.safety,
      mistakes: entry.mistakes,
      ts: formatNowStamp(),
      isSeed: false
    });
    lastInsertedId = newRec.id;

    // 1. 立即落盘本地并渲染，零等待
    var localMerged = mergeLists(loadLocal(), [newRec]);
    saveLocal(localMerged);
    refreshTitleBoard();
    refreshWinBoard();

    // 2. 自动与云端做「拉取 -> 合并去重 -> 写回」，实现手机/电脑/微信双端免导入实时互通！
    if (canUseCloud()) {
      setSyncBadge('☁️ 正在上传成绩至双端云榜…');
      fetchCloudRecords().then(function (remote) {
        var merged = mergeLists(remote || [], loadLocal());
        merged = mergeLists(merged, [newRec]);
        saveLocal(merged);
        return pushCloudRecords(merged).then(function (ok) {
          setSyncBadge(ok ? '☁️ CLOUD SYNC // 成绩已双端同步' : '💾 LOCAL MODE // 成绩已存本地');
          refreshTitleBoard();
          refreshWinBoard();
        });
      });
    }
    return newRec;
  }

  function getAll() {
    return loadLocal();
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
    var badge = document.getElementById('lbSyncBadge');
    if (badge) badge.textContent = cloudStatusText;
  }

  function refreshWinBoard() {
    var winWrap = document.getElementById('winLbWrap');
    if (winWrap) {
      winWrap.innerHTML = renderBoardHtml(8);
    }
  }

  function openFullLeaderboardModal() {
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="puzzle-intro" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">' +
      '  <span>PC 端、手机浏览器与微信端通关成绩<strong>自动云端实时互通</strong>（按等级 S&gt;A&gt;B → 用时 → 失误排序）。</span>' +
      '  <button type="button" class="btn btn-secondary btn-sm" id="btnModalRefreshLb">🔄 立即同步最新榜单</button>' +
      '</div>' +
      '<div class="lb-modal-scroll" id="lbModalTableBox">' + renderBoardHtml(40) + '</div>';

    wrap.querySelector('#btnModalRefreshLb').addEventListener('click', function () {
      var btn = this;
      btn.disabled = true;
      btn.textContent = '同步中…';
      syncFromCloud(function () {
        var box = wrap.querySelector('#lbModalTableBox');
        if (box) box.innerHTML = renderBoardHtml(40);
        btn.disabled = false;
        btn.textContent = '✓ 已刷新云端最新数据';
      });
    });

    Sector7.UI.openModal('CLOUD LEADERBOARD', '七号化工厂 · 双端互通完整排行榜', wrap);
    syncFromCloud(function () {
      var box = wrap.querySelector('#lbModalTableBox');
      if (box) box.innerHTML = renderBoardHtml(40);
    });
  }

  Sector7.Leaderboard = {
    getPlayerId: getPlayerId,
    setPlayerId: setPlayerId,
    getAll: getAll,
    addRecord: addRecord,
    syncFromCloud: syncFromCloud,
    renderBoardHtml: renderBoardHtml,
    refreshTitleBoard: refreshTitleBoard,
    openFullLeaderboardModal: openFullLeaderboardModal
  };
})(window);
