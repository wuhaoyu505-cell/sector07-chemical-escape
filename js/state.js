/* ==========================================================================
   state.js — 全局状态机、安全生命值（ECG）、防死锁恢复与评级计算
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  function createInitialState() {
    var savedId = '';
    if (Sector7.Leaderboard && Sector7.Leaderboard.getPlayerId) {
      savedId = Sector7.Leaderboard.getPlayerId();
    }
    return {
      playerId: savedId || '匿名巡检员',
      started: false,
      ended: false,
      currentRoom: 'room1',
      unlockedRooms: ['room1'],
      safety: 100,          // 100~70 FINE, 69~35 CAUTION, 34~1 DANGER, 0 演练中止
      mistakes: 0,
      puzzleMistakes: {},   // 每个谜题独立计数，错选 >= 2 次后再解锁详细提示
      hintsUsed: 0,
      elapsedSeconds: 0,

      // 装备箱与文档
      inventory: [],        // itemId[]
      selectedItem: null,   // 当前在装备箱选中的 itemId
      activeItem: null,     // 当前手持待使用的 itemId
      files: [],            // 已收集 fileId[]
      unreadFiles: 0,
      unlockedKnowledge: [], // 已解锁 knowledgeId[]
      showAllMarkers: true,
      guidedRooms: {},      // 记录本局已自动弹出过新手大引导栏的房间 ID

      // 房间与谜题推进标志位（严格单调推进，杜绝软锁）
      flags: {
        // Room 1
        scbaEquipped: false,
        scbaAlertTested: false,
        r1DoorUnlocked: false,
        // Room 2
        r2FireOut: false,
        hasLotoKit: false,
        r2LotoStep: 0,       // 0~5 逐步记录 LOTO 进度
        r2LotoDone: false,
        hasGasDetector: false,
        // Room 3 (NEW: 危化品分储与防爆库房)
        rhCompatDone: false,
        rhSodiumDone: false,
        hasExWrench: false,
        rhDoorUnlocked: false,
        // Room 4 (洗消气闸，内部ID仍保持 room3)
        r3BarrelsCleared: false,
        r3DeconDone: false,
        r3GasSampled: false,
        r3FanRunning: false,
        r3GasPassed: false,
        // Room 4
        r4WindChecked: false,
        escaped: false
      }
    };
  }

  var state = createInitialState();
  var timerHandle = null;
  var listeners = [];

  function emit(eventName, payload) {
    for (var i = 0; i < listeners.length; i++) {
      listeners[i](eventName, state, payload);
    }
  }

  function startTimer() {
    stopTimer();
    timerHandle = setInterval(function () {
      if (state.started && !state.ended) {
        state.elapsedSeconds += 1;
        emit('tick');
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  Sector7.State = {
    get: function () {
      return state;
    },
    subscribe: function (fn) {
      listeners.push(fn);
    },
    resetAll: function () {
      stopTimer();
      state = createInitialState();
      state.started = true;
      startTimer();
      emit('reset');
    },
    retryCurrentRoom: function () {
      // 安全值恢复至 75% (FINE)，保留当前房间与之前已解锁进度，避免重头折磨玩家
      state.safety = 75;
      state.ended = false;
      state.activeItem = null;
      startTimer();
      emit('retry');
    },
    getEcgLevel: function () {
      if (state.safety >= 70) return 'fine';
      if (state.safety >= 35) return 'caution';
      return 'danger';
    },
    addItem: function (itemId) {
      if (state.inventory.indexOf(itemId) === -1) {
        state.inventory.push(itemId);
        state.selectedItem = itemId;
        Sector7.Audio.pickup();
        emit('inventory');
        return true;
      }
      return false;
    },
    removeItem: function (itemId) {
      var idx = state.inventory.indexOf(itemId);
      if (idx !== -1) {
        state.inventory.splice(idx, 1);
      }
      if (state.selectedItem === itemId) state.selectedItem = null;
      if (state.activeItem === itemId) state.activeItem = null;
      emit('inventory');
    },
    selectItem: function (itemId) {
      state.selectedItem = itemId;
      emit('inventory');
    },
    setActiveItem: function (itemId) {
      state.activeItem = itemId;
      emit('inventory');
    },
    addFile: function (fileId) {
      if (state.files.indexOf(fileId) === -1) {
        state.files.push(fileId);
        state.unreadFiles += 1;
        Sector7.Audio.pickup();
        emit('files');
        return true;
      }
      return false;
    },
    markFilesRead: function () {
      state.unreadFiles = 0;
      emit('files');
    },
    unlockKnowledge: function (knowledgeId) {
      if (knowledgeId && state.unlockedKnowledge.indexOf(knowledgeId) === -1) {
        state.unlockedKnowledge.push(knowledgeId);
        emit('knowledge');
      }
    },
    unlockRoom: function (roomId) {
      if (state.unlockedRooms.indexOf(roomId) === -1) {
        state.unlockedRooms.push(roomId);
      }
      emit('rooms');
    },
    goToRoom: function (roomId) {
      if (state.unlockedRooms.indexOf(roomId) === -1) return;
      state.currentRoom = roomId;
      state.activeItem = null;
      Sector7.Audio.door();
      emit('roomChange', roomId);
    },
    syncRoomWalkedIn: function (roomId) {
      if (state.unlockedRooms.indexOf(roomId) === -1) return;
      if (state.currentRoom === roomId) return;
      state.currentRoom = roomId;
      emit('roomWalkIn', roomId);
    },
    setPlayerId: function (id) {
      state.playerId = (id || '').trim() || '匿名巡检员';
      emit('playerId', state.playerId);
    },
    recordPuzzleMistake: function (puzzleKey) {
      if (!puzzleKey) return 0;
      state.puzzleMistakes[puzzleKey] = (state.puzzleMistakes[puzzleKey] || 0) + 1;
      state.lastPuzzleMistakeCount = state.puzzleMistakes[puzzleKey];
      state.lastPuzzleMistakeAt = Date.now();
      return state.puzzleMistakes[puzzleKey];
    },
    getPuzzleMistakes: function (puzzleKey) {
      return (puzzleKey && state.puzzleMistakes[puzzleKey]) ? state.puzzleMistakes[puzzleKey] : 0;
    },
    setFlag: function (key, val) {
      state.flags[key] = val;
      emit('flag', { key: key, val: val });
    },
    toggleMarkers: function () {
      state.showAllMarkers = !state.showAllMarkers;
      emit('markers');
    },
    hasSeenRoomGuide: function (roomId) {
      return !!(state.guidedRooms && state.guidedRooms[roomId]);
    },
    markRoomGuideSeen: function (roomId) {
      if (!state.guidedRooms) state.guidedRooms = {};
      if (roomId) state.guidedRooms[roomId] = true;
    },
    applyPenalty: function (amount, reasonTitle, detailText, knowledgeId) {
      state.mistakes += 1;
      state.safety = Math.max(0, state.safety - amount);
      if (knowledgeId) {
        this.unlockKnowledge(knowledgeId);
      }
      Sector7.Audio.alarm();
      emit('penalty', {
        amount: amount,
        reasonTitle: reasonTitle,
        detailText: detailText,
        knowledgeId: knowledgeId
      });
      if (state.safety <= 0) {
        state.ended = true;
        stopTimer();
        emit('fail', { reasonTitle: reasonTitle, detailText: detailText });
      }
    },
    completeEscape: function () {
      if (state.flags.escaped) return;
      state.flags.escaped = true;
      state.ended = true;
      this.unlockKnowledge('chlorine_evac');
      stopTimer();
      var grade = this.computeGrade();
      if (Sector7.Leaderboard && Sector7.Leaderboard.addRecord) {
        Sector7.Leaderboard.addRecord({
          playerId: state.playerId || '匿名巡检员',
          rank: grade.rank,
          elapsedSeconds: state.elapsedSeconds,
          safety: state.safety,
          mistakes: state.mistakes
        });
      }
      Sector7.Audio.success();
      emit('win');
    },
    computeGrade: function () {
      if (state.mistakes === 0 && state.safety >= 90) {
        return { rank: 'S', label: '特级应急处置专家（零违规通关）' };
      }
      if (state.mistakes <= 2 && state.safety >= 65) {
        return { rank: 'A', label: '优秀安全巡检员（处置规范高效）' };
      }
      return { rank: 'B', label: '合格应急响应员（建议复盘国标卡片）' };
    },
    formatTime: function (sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
  };
})(window);
