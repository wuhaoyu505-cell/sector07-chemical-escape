/* ==========================================================================
   audio.js — 双引擎 3D 动态恐怖氛围与交互动作音效系统
   - 背景音乐/呼吸/雨声：本地 CC0 MP3 平滑循环
   - 电流声：改用拟真「间歇短促电弧/镇流器滋滋声」（偶尔响 1-2 声，绝不持续吵耳）
   - 交互与演出音效：Web Audio API 实时合成（戴面罩气密、干粉喷射、电弧晕厥、倒地昏迷等）
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  var ctx = null;
  var masterEnabled = true;
  var bgmEnabled = true;
  var ambienceStarted = false;

  var tracks = null;
  var targetVols = { bgm: 0, breath: 0, rain: 0 };

  // 间歇电流声、远距应急警报脉冲与心跳计时器
  var electricCooldown = 5.0;
  var klaxonCooldown = 9.0;
  var electricStopTimeout = null;
  var heartbeatTimer = 0;

  function ensureContext() {
    if (!masterEnabled) return null;
    if (!ctx) {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function initTracks() {
    if (tracks) return;
    function makeTrack(src, shouldLoop) {
      var a = new Audio(src);
      a.loop = !!shouldLoop;
      a.preload = 'auto';
      a.volume = 0;
      return a;
    }
    tracks = {
      bgm: makeTrack('assets/audio/bgm_horror.mp3', true),
      breath: makeTrack('assets/audio/amb_breath.mp3', true),
      electric: makeTrack('assets/audio/amb_electric.mp3', false), // 不再一直循环，改为间歇短促触发！
      rain: makeTrack('assets/audio/amb_rain.mp3', true)
    };
  }

  function startAmbience() {
    initTracks();
    ambienceStarted = true;
    electricCooldown = 4.5;
    if (!masterEnabled || !bgmEnabled) return;

    ['bgm', 'breath', 'rain'].forEach(function (k) {
      var a = tracks[k];
      if (a.paused) {
        var p = a.play();
        if (p && p.catch) p.catch(function () {});
      }
    });
  }

  function syncPlayPause() {
    if (!tracks) return;
    var active = masterEnabled && bgmEnabled && ambienceStarted;
    ['bgm', 'breath', 'rain'].forEach(function (k) {
      var a = tracks[k];
      if (active) {
        if (a.paused) {
          var p = a.play();
          if (p && p.catch) p.catch(function () {});
        }
      } else {
        if (!a.paused) a.pause();
      }
    });
    if (!active && tracks.electric && !tracks.electric.paused) {
      tracks.electric.pause();
    }
  }

  function playTone(freq, duration, type, volume, slideTo) {
    var c = ensureContext();
    if (!c) return;
    var now = c.currentTime;
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume || 0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playNoise(duration, volume, filterFreq, filterType) {
    var c = ensureContext();
    if (!c) return;
    var sampleRate = c.sampleRate;
    var length = Math.floor(sampleRate * duration);
    var buffer = c.createBuffer(1, length, sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    var src = c.createBufferSource();
    src.buffer = buffer;

    var filter = c.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.value = filterFreq || 900;

    var gain = c.createGain();
    var now = c.currentTime;
    gain.gain.setValueAtTime(volume || 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
  }

  // 触发一到两声短促拟真电流声（“滋—滋—”），然后恢复安静
  function triggerElectricBurst(vol, doubleZap) {
    if (!masterEnabled || !bgmEnabled || !tracks || !tracks.electric) return;
    var el = tracks.electric;
    if (electricStopTimeout) clearTimeout(electricStopTimeout);

    function playOnce(durationMs, v) {
      try {
        el.currentTime = 0;
        el.volume = Math.max(0.04, Math.min(0.55, v));
        var p = el.play();
        if (p && p.catch) p.catch(function () {});
        electricStopTimeout = setTimeout(function () {
          try { el.pause(); } catch (e) {}
        }, durationMs);
      } catch (e) {}
    }

    playOnce(doubleZap ? 360 : 520, vol);
    if (doubleZap) {
      setTimeout(function () {
        if (masterEnabled && bgmEnabled) {
          playOnce(420, vol * 0.85);
        }
      }, 520);
    }
  }

  function playHeartbeat(intensity) {
    var vol = Math.min(0.16, 0.06 + intensity * 0.09);
    playTone(58, 0.12, 'sine', vol, 36);
    setTimeout(function () {
      playTone(50, 0.14, 'sine', vol * 0.72, 32);
    }, 185);
  }

  // 厂区远距低沉回响警报（经过低通滤波模拟混凝土回音，紧张克制不刺耳）
  function playKlaxonPulse(volScale) {
    var c = ensureContext();
    if (!c) return;
    var scale = volScale || 1.0;

    function sweep(delaySec) {
      var start = c.currentTime + delaySec;
      var osc = c.createOscillator();
      var filter = c.createBiquadFilter();
      var gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(430, start);
      osc.frequency.exponentialRampToValueAtTime(310, start + 0.58);
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.036 * scale, start + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.62);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      osc.start(start);
      osc.stop(start + 0.66);
    }

    sweep(0);
    sweep(0.75);
  }

  /* ------------------------------------------------------------------------
     每帧根据 3D 位置、所在房间、火情与安全状态平滑混音
     ------------------------------------------------------------------------ */
  function updateAmbience(dt, state, playerPos) {
    if (!tracks || !ambienceStarted) return;
    var active = masterEnabled && bgmEnabled && state.started;
    if (!active) return;

    var room = state.currentRoom;
    var level = Sector7.State.getEcgLevel();

    // 1. 阴森悬疑背景音乐
    if (state.ended && state.flags.escaped) {
      targetVols.bgm = 0.12;
    } else if (level === 'danger') {
      targetVols.bgm = 0.44;
    } else if (level === 'caution') {
      targetVols.bgm = 0.36;
    } else {
      targetVols.bgm = 0.28;
    }

    // 2. 紧张呼吸声（穿戴 SCBA 后变深沉，危险时加速加重）
    if (state.ended) {
      targetVols.breath = 0.04;
    } else if (level === 'danger') {
      targetVols.breath = 0.46;
      tracks.breath.playbackRate = 1.18;
    } else if (level === 'caution') {
      targetVols.breath = 0.34;
      tracks.breath.playbackRate = 1.05;
    } else if (state.flags.scbaEquipped) {
      targetVols.breath = 0.25;
      tracks.breath.playbackRate = 0.84;
    } else {
      targetVols.breath = 0.14;
      tracks.breath.playbackRate = 0.94;
    }

    // 3. 间歇性电流声（偶尔响 1-2 声，绝不持续嗡鸣）
    if (!state.ended && room !== 'room4') {
      electricCooldown -= dt;
      if (electricCooldown <= 0) {
        if (room === 'room2' && !state.flags.r2FireOut) {
          var dist = 5;
          if (playerPos) {
            var dx = playerPos.x - (-3.2);
            var dz = playerPos.z - (-13.1);
            dist = Math.sqrt(dx * dx + dz * dz);
          }
          var vol = Math.max(0.14, Math.min(0.48, 0.54 - dist * 0.05));
          triggerElectricBurst(vol, true); // 配电柜起火时偶尔发两声电弧滋滋声
          electricCooldown = 4.5 + Math.random() * 4.5;
        } else {
          // 房间1 / 房间3 / 灭火后的房间2：偶尔极轻微响一声日光灯/仪表电流声
          triggerElectricBurst(0.14, Math.random() < 0.35);
          electricCooldown = 11.0 + Math.random() * 8.0;
        }
      }
    }

    // 4. 雨夜厂区雨声
    if (room === 'room4') {
      targetVols.rain = 0.42;
    } else if (room === 'room3') {
      targetVols.rain = 0.08;
    } else {
      targetVols.rain = 0.015;
    }

    var smooth = Math.min(1, dt * 2.8);
    ['bgm', 'breath', 'rain'].forEach(function (k) {
      var a = tracks[k];
      var nextV = a.volume + (targetVols[k] - a.volume) * smooth;
      a.volume = Math.max(0, Math.min(1, nextV));
      if (a.paused && targetVols[k] > 0.01) {
        var p = a.play();
        if (p && p.catch) p.catch(function () {});
      }
    });

    // 5. 间歇远距厂区应急警报脉冲（每隔 16~23 秒低沉响两声，营造封锁紧张氛围）
    if (!state.ended && room !== 'room4') {
      klaxonCooldown -= dt;
      if (klaxonCooldown <= 0) {
        playKlaxonPulse(level === 'danger' ? 1.25 : 0.78);
        klaxonCooldown = 16.0 + Math.random() * 7.0;
      }
    }

    if (!state.ended && (level === 'caution' || level === 'danger')) {
      heartbeatTimer -= dt;
      if (heartbeatTimer <= 0) {
        heartbeatTimer = level === 'danger' ? 0.78 : 1.15;
        playHeartbeat(level === 'danger' ? 1.0 : 0.45);
      }
    }
  }

  Sector7.Audio = {
    isEnabled: function () { return masterEnabled; },
    isBgmEnabled: function () { return bgmEnabled; },
    toggle: function () {
      masterEnabled = !masterEnabled;
      syncPlayPause();
      if (masterEnabled) this.click();
      return masterEnabled;
    },
    toggleBgm: function () {
      bgmEnabled = !bgmEnabled;
      syncPlayPause();
      if (masterEnabled) this.click();
      return bgmEnabled;
    },
    startAmbience: startAmbience,
    updateAmbience: updateAmbience,

    // 材质感知 3D 脚步声
    footstep: function (roomId) {
      if (!masterEnabled) return;
      if (roomId === 'room2') {
        playNoise(0.06, 0.032, 1650, 'bandpass');
        playTone(175 + Math.random() * 25, 0.05, 'triangle', 0.028, 90);
      } else if (roomId === 'room4') {
        playNoise(0.085, 0.042, 2200, 'highpass');
        playTone(105, 0.05, 'sine', 0.025, 65);
      } else {
        playNoise(0.055, 0.026, 620, 'lowpass');
        playTone(95 + Math.random() * 14, 0.055, 'sine', 0.035, 52);
      }
    },

    // 交互动作专属音效
    klaxon: function (scale) {
      if (!masterEnabled) return;
      playKlaxonPulse(scale || 1.15);
    },
    flashlightSwitch: function () {
      if (!masterEnabled) return;
      playTone(1180, 0.032, 'square', 0.05, 780);
    },
    maskDon: function () {
      if (!masterEnabled) return;
      // 束带扣紧 -> 正压供气阀开启嘶声 -> 气密咔哒锁定
      playNoise(0.28, 0.06, 650, 'lowpass');
      setTimeout(function () { playNoise(0.55, 0.085, 1900, 'bandpass'); }, 260);
      setTimeout(function () { playTone(520, 0.07, 'triangle', 0.09, 860); }, 720);
    },
    extinguishStream: function () {
      if (!masterEnabled) return;
      playNoise(2.1, 0.11, 1450, 'bandpass');
      playNoise(2.0, 0.06, 3200, 'highpass');
    },
    barrelScrape: function () {
      if (!masterEnabled) return;
      playNoise(0.55, 0.09, 320, 'lowpass');
      playTone(92, 0.42, 'sawtooth', 0.045, 58);
    },
    electricShock: function () {
      if (!masterEnabled) return;
      triggerElectricBurst(0.55, true);
      playNoise(0.35, 0.13, 2800, 'bandpass');
      playTone(140, 0.45, 'sawtooth', 0.09, 55);
      setTimeout(function () { playTone(68, 0.35, 'sine', 0.12, 34); }, 580);
    },
    collapseFaint: function () {
      if (!masterEnabled) return;
      // 耳鸣微响 + 急促心跳 + 缓缓倒地闷响（无血腥，纯生理失能氛围）
      playTone(1850, 1.4, 'sine', 0.025, 1420);
      playHeartbeat(1.0);
      setTimeout(function () { playHeartbeat(0.8); }, 650);
      setTimeout(function () {
        playTone(72, 0.38, 'sine', 0.13, 28);
        playNoise(0.28, 0.08, 280, 'lowpass');
      }, 1550);
    },

    click: function () { playTone(620, 0.055, 'triangle', 0.07, 420); },
    pickup: function () {
      playTone(520, 0.09, 'sine', 0.08);
      setTimeout(function () { playTone(780, 0.14, 'sine', 0.08); }, 85);
    },
    success: function () {
      playTone(440, 0.12, 'triangle', 0.08);
      setTimeout(function () { playTone(554.37, 0.14, 'triangle', 0.08); }, 90);
      setTimeout(function () { playTone(659.25, 0.28, 'triangle', 0.09); }, 180);
    },
    alarm: function () {
      playTone(195, 0.18, 'sawtooth', 0.07, 155);
      setTimeout(function () { playTone(175, 0.24, 'sawtooth', 0.07, 130); }, 210);
    },
    whistle: function () {
      playTone(2350, 0.14, 'sine', 0.055);
      setTimeout(function () { playTone(2480, 0.22, 'sine', 0.055); }, 150);
    },
    spray: function () { playNoise(0.75, 0.09, 1300); },
    fan: function () {
      playNoise(1.4, 0.06, 380);
      playTone(110, 1.3, 'sine', 0.04, 150);
    },
    door: function () {
      playTone(120, 0.45, 'sawtooth', 0.06, 68);
      playNoise(0.45, 0.05, 420);
    },
    radio: function () {
      playNoise(0.08, 0.06, 2200);
      setTimeout(function () { playTone(980, 0.06, 'square', 0.035); }, 65);
    }
  };
})(window);
