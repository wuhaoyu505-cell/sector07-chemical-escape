/* ==========================================================================
   textures3d.js — 高精度程序化 PBR 工业材质工厂（含 Color / BumpMap / RoughnessMap + 满级各向异性过滤）
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});
  var cache = {};
  var maxAnisotropy = 8;

  function setMaxAnisotropy(val) {
    maxAnisotropy = Math.max(4, Math.min(16, val || 8));
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function finishTex(canvas, rx, ry, isColor) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (rx || ry) tex.repeat.set(rx || 1, ry || 1);
    if (isColor !== false) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  // Sobel 高度图 -> 真实切线空间法线贴图（RGB NormalMap），让所有砖缝、铆钉、金属划痕与混凝土肌理呈现 3A 级立体受光！
  function heightCanvasToNormalTex(bumpCanvas, rx, ry, strength) {
    var w = bumpCanvas.width;
    var h = bumpCanvas.height;
    var srcCtx = bumpCanvas.getContext('2d');
    var src = srcCtx.getImageData(0, 0, w, h).data;
    var dstCanvas = makeCanvas(w, h);
    var dstCtx = dstCanvas.getContext('2d');
    var dstImg = dstCtx.createImageData(w, h);
    var dst = dstImg.data;
    var s = strength || 2.4;

    for (var y = 0; y < h; y++) {
      var ym = (y - 1 + h) % h;
      var yp = (y + 1) % h;
      for (var x = 0; x < w; x++) {
        var xm = (x - 1 + w) % w;
        var xp = (x + 1) % w;

        var tl = src[(ym * w + xm) * 4] / 255;
        var tc = src[(ym * w + x) * 4] / 255;
        var tr = src[(ym * w + xp) * 4] / 255;
        var ml = src[(y * w + xm) * 4] / 255;
        var mr = src[(y * w + xp) * 4] / 255;
        var bl = src[(yp * w + xm) * 4] / 255;
        var bc = src[(yp * w + x) * 4] / 255;
        var br = src[(yp * w + xp) * 4] / 255;

        var dx = (tr + 2 * mr + br - tl - 2 * ml - bl) * s;
        var dy = (bl + 2 * bc + br - tl - 2 * tc - tr) * s;
        var dz = 1.0;
        var inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

        var idx = (y * w + x) * 4;
        dst[idx]     = Math.max(0, Math.min(255, Math.floor((-dx * inv * 0.5 + 0.5) * 255)));
        dst[idx + 1] = Math.max(0, Math.min(255, Math.floor((-dy * inv * 0.5 + 0.5) * 255)));
        dst[idx + 2] = Math.max(0, Math.min(255, Math.floor((dz * inv * 0.5 + 0.5) * 255)));
        dst[idx + 3] = 255;
      }
    }
    dstCtx.putImageData(dstImg, 0, 0);
    return finishTex(dstCanvas, rx, ry, false);
  }

  /* ------------------------------------------------------------------------
     1. 工业混凝土墙（Color + Bump + Roughness PBR 材质套装）
     ------------------------------------------------------------------------ */
  function createConcreteWallSet(rx, ry) {
    var key = 'concreteSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var cCol = makeCanvas(512, 512);
    var g = cCol.getContext('2d');
    var cBmp = makeCanvas(512, 512);
    var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(512, 512);
    var gr = cRgh.getContext('2d');

    // 基础色调（偏冷暗深青灰）
    g.fillStyle = '#1f2d36';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#131d23';
    g.fillRect(0, 315, 512, 197);

    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, 512, 512);
    gr.fillStyle = '#d4d4d4'; // 默认较粗糙
    gr.fillRect(0, 0, 512, 512);

    // 混凝土骨料噪点 + 凹凸颗粒
    for (var i = 0; i < 4800; i++) {
      var x = Math.random() * 512;
      var y = Math.random() * 512;
      var sz = 1.5 + Math.random() * 3.5;
      var hi = Math.random() > 0.48;
      g.fillStyle = hi ? 'rgba(175,205,220,0.055)' : 'rgba(4,8,11,0.12)';
      g.fillRect(x, y, sz, sz);
      gb.fillStyle = hi ? 'rgba(220,220,220,0.16)' : 'rgba(30,30,30,0.22)';
      gb.fillRect(x, y, sz, sz);
    }

    // 墙面渗水竖纹（暗湿高光，降低局部粗糙度）
    for (var s = 0; s < 16; s++) {
      var sx = Math.random() * 512;
      var sw = 5 + Math.random() * 14;
      var sh = 120 + Math.random() * 280;
      var grd = g.createLinearGradient(sx, 0, sx, sh);
      grd.addColorStop(0, 'rgba(6, 12, 16, 0.35)');
      grd.addColorStop(1, 'rgba(6, 12, 16, 0)');
      g.fillStyle = grd;
      g.fillRect(sx, 0, sw, sh);

      gr.fillStyle = 'rgba(70, 70, 70, 0.38)';
      gr.fillRect(sx, 0, sw, sh * 0.75);
    }

    // 预制板接缝槽 & 铆钉孔
    g.strokeStyle = 'rgba(5,9,12,0.85)';
    g.lineWidth = 4;
    gb.strokeStyle = '#181818';
    gb.lineWidth = 5;
    [g, gb].forEach(function (ctx) {
      ctx.beginPath();
      ctx.moveTo(0, 315); ctx.lineTo(512, 315);
      ctx.moveTo(256, 0); ctx.lineTo(256, 512);
      ctx.moveTo(0, 156); ctx.lineTo(512, 156);
      ctx.stroke();
    });

    // 底部与顶部烘焙环境光遮蔽（AO 暗角污渍，显著强化墙体体积感）
    var aoBot = g.createLinearGradient(0, 440, 0, 512);
    aoBot.addColorStop(0, 'rgba(0,0,0,0)');
    aoBot.addColorStop(1, 'rgba(3,6,9,0.55)');
    g.fillStyle = aoBot;
    g.fillRect(0, 440, 512, 72);
    var aoTop = g.createLinearGradient(0, 0, 0, 58);
    aoTop.addColorStop(0, 'rgba(3,6,9,0.45)');
    aoTop.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = aoTop;
    g.fillRect(0, 0, 512, 58);

    // 细警示黄腰线
    g.fillStyle = 'rgba(204, 150, 16, 0.55)';
    g.fillRect(0, 308, 512, 6);

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      bumpMap: finishTex(cBmp, rx, ry, false),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 2.5),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     2. 洗消间釉面瓷砖墙（Color + Bump + Roughness）
     ------------------------------------------------------------------------ */
  function createDeconTileSet(rx, ry) {
    var key = 'tileSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var cCol = makeCanvas(512, 512);
    var g = cCol.getContext('2d');
    var cBmp = makeCanvas(512, 512);
    var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(512, 512);
    var gr = cRgh.getContext('2d');

    // 上部暗拉丝钢板，下部冷白灰瓷砖
    g.fillStyle = '#22313a';
    g.fillRect(0, 0, 512, 210);
    g.fillStyle = '#58707d';
    g.fillRect(0, 210, 512, 302);

    gb.fillStyle = '#909090';
    gb.fillRect(0, 0, 512, 512);
    gr.fillStyle = '#969696';
    gr.fillRect(0, 0, 512, 210);
    gr.fillStyle = '#4a4a4a'; // 瓷砖釉面更光滑反光
    gr.fillRect(0, 210, 512, 302);

    // 逐块微妙色差瓷砖与凹陷填缝
    for (var tx = 0; tx < 512; tx += 32) {
      for (var ty = 210; ty < 512; ty += 32) {
        var delta = Math.floor((Math.random() - 0.5) * 14);
        g.fillStyle = 'rgb(' + (82 + delta) + ',' + (106 + delta) + ',' + (120 + delta) + ')';
        g.fillRect(tx + 2, ty + 2, 28, 28);
      }
    }
    g.strokeStyle = '#1e2c34';
    g.lineWidth = 3;
    gb.strokeStyle = '#151515';
    gb.lineWidth = 4;
    gr.strokeStyle = '#e5e5e5';
    gr.lineWidth = 4;
    [g, gb, gr].forEach(function (ctx) {
      for (var x = 0; x <= 512; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, 210); ctx.lineTo(x, 512); ctx.stroke();
      }
      for (var y = 210; y <= 512; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
      }
    });

    // 冷雾水珠反光污渍
    for (var i = 0; i < 650; i++) {
      g.fillStyle = 'rgba(10, 18, 24, 0.08)';
      g.fillRect(Math.random() * 512, Math.random() * 512, 6, 9);
    }

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      bumpMap: finishTex(cBmp, rx, ry, false),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 2.2),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     3. 工业防滑钢格栅地板（Color + Normal + Roughness）
     ------------------------------------------------------------------------ */
  function createMetalGrateSet(rx, ry) {
    var key = 'grateSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var cCol = makeCanvas(512, 512);
    var g = cCol.getContext('2d');
    var cBmp = makeCanvas(512, 512);
    var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(512, 512);
    var gr = cRgh.getContext('2d');

    g.fillStyle = '#0e161b';
    g.fillRect(0, 0, 512, 512);
    gb.fillStyle = '#181818';
    gb.fillRect(0, 0, 512, 512);
    gr.fillStyle = '#c8c8c8';
    gr.fillRect(0, 0, 512, 512);

    // 金属网格肋条（凸起且金属光滑）
    g.strokeStyle = '#334854';
    g.lineWidth = 7;
    gb.strokeStyle = '#f0f0f0';
    gb.lineWidth = 7;
    gr.strokeStyle = '#404040';
    gr.lineWidth = 7;
    [g, gb, gr].forEach(function (ctx) {
      for (var i = 0; i <= 512; i += 32) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
      }
    });

    // 螺栓角钢边框
    g.strokeStyle = '#4c6574';
    g.lineWidth = 10;
    g.strokeRect(5, 5, 502, 502);
    gb.strokeStyle = '#ffffff';
    gb.lineWidth = 10;
    gb.strokeRect(5, 5, 502, 502);

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      bumpMap: finishTex(cBmp, rx, ry, false),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 3.2),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     4. 室水泥/环氧地坪（Color + Normal + Roughness）
     ------------------------------------------------------------------------ */
  function createConcreteFloorSet(rx, ry) {
    var key = 'cfloorSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var cCol = makeCanvas(512, 512);
    var g = cCol.getContext('2d');
    var cBmp = makeCanvas(512, 512);
    var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(512, 512);
    var gr = cRgh.getContext('2d');

    g.fillStyle = '#162128';
    g.fillRect(0, 0, 512, 512);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, 512, 512);
    gr.fillStyle = '#a8a8a8';
    gr.fillRect(0, 0, 512, 512);

    for (var i = 0; i < 4500; i++) {
      var x = Math.random() * 512;
      var y = Math.random() * 512;
      var hi = Math.random() > 0.5;
      g.fillStyle = hi ? 'rgba(140,175,192,0.055)' : 'rgba(3,7,10,0.12)';
      g.fillRect(x, y, 3, 3);
      gb.fillStyle = hi ? 'rgba(200,200,200,0.15)' : 'rgba(40,40,40,0.2)';
      gb.fillRect(x, y, 3, 3);
    }

    // 潮湿光泽片区
    for (var p = 0; p < 10; p++) {
      var px = Math.random() * 512;
      var py = Math.random() * 512;
      var rad = 30 + Math.random() * 75;
      var grd = gr.createRadialGradient(px, py, 4, px, py, rad);
      grd.addColorStop(0, 'rgba(35,35,35,0.85)');
      grd.addColorStop(1, 'rgba(168,168,168,0)');
      gr.fillStyle = grd;
      gr.beginPath(); gr.arc(px, py, rad, 0, Math.PI * 2); gr.fill();
    }

    g.strokeStyle = 'rgba(5,10,14,0.85)';
    g.lineWidth = 4;
    gb.strokeStyle = '#202020';
    gb.lineWidth = 4;
    [g, gb].forEach(function (ctx) {
      ctx.strokeRect(2, 2, 508, 508);
      ctx.beginPath();
      ctx.moveTo(256, 0); ctx.lineTo(256, 512);
      ctx.moveTo(0, 256); ctx.lineTo(512, 256);
      ctx.stroke();
    });

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      bumpMap: finishTex(cBmp, rx, ry, false),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 2.1),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     5. 雨夜厂区潮湿反光沥青（真镜面水洼 RoughnessMap + NormalMap！）
     ------------------------------------------------------------------------ */
  function createWetAsphaltSet(rx, ry) {
    var key = 'asphaltSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var cCol = makeCanvas(512, 512);
    var g = cCol.getContext('2d');
    var cBmp = makeCanvas(512, 512);
    var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(512, 512);
    var gr = cRgh.getContext('2d');

    g.fillStyle = '#0e1419';
    g.fillRect(0, 0, 512, 512);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, 512, 512);
    gr.fillStyle = '#c8c8c8'; // 干湿沥青主体粗糙
    gr.fillRect(0, 0, 512, 512);

    for (var i = 0; i < 6000; i++) {
      var x = Math.random() * 512;
      var y = Math.random() * 512;
      var hi = Math.random() > 0.5;
      g.fillStyle = hi ? 'rgba(180,200,215,0.06)' : 'rgba(3,5,7,0.16)';
      g.fillRect(x, y, 2, 2);
      gb.fillStyle = hi ? 'rgba(235,235,235,0.28)' : 'rgba(20,20,20,0.32)';
      gb.fillRect(x, y, 2, 2);
    }

    // 真实积水水洼（平滑凹凸 + 极低粗糙度 = 炫酷雨夜倒影反光！）
    for (var p = 0; p < 14; p++) {
      var px = Math.random() * 512;
      var py = Math.random() * 512;
      var rad = 28 + Math.random() * 72;

      var gDark = g.createRadialGradient(px, py, 6, px, py, rad);
      gDark.addColorStop(0, 'rgba(6, 12, 18, 0.55)');
      gDark.addColorStop(1, 'rgba(14, 20, 25, 0)');
      g.fillStyle = gDark;
      g.beginPath(); g.arc(px, py, rad, 0, Math.PI * 2); g.fill();

      var gSmooth = gr.createRadialGradient(px, py, 6, px, py, rad);
      gSmooth.addColorStop(0, 'rgba(18, 18, 18, 0.96)'); // 极光滑镜面水洼
      gSmooth.addColorStop(1, 'rgba(200, 200, 200, 0)');
      gr.fillStyle = gSmooth;
      gr.beginPath(); gr.arc(px, py, rad, 0, Math.PI * 2); gr.fill();

      gb.fillStyle = 'rgba(128,128,128,0.85)';
      gb.beginPath(); gb.arc(px, py, rad * 0.65, 0, Math.PI * 2); gb.fill();
    }

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      bumpMap: finishTex(cBmp, rx, ry, false),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 2.4),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     6. 拉丝不锈钢金属材质（用于反应釜与管道高光）
     ------------------------------------------------------------------------ */
  function createBrushedMetalBump() {
    if (cache.brushedMetal) return cache.brushedMetal;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 256, 256);
    for (var y = 0; y < 256; y += 2) {
      var v = 105 + Math.floor(Math.random() * 50);
      g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      g.fillRect(0, y, 256, 2);
    }
    // 焊缝环线
    g.fillStyle = '#404040';
    g.fillRect(0, 84, 256, 4);
    g.fillRect(0, 172, 256, 4);
    cache.brushedMetal = finishTex(c, 2, 2, false);
    return cache.brushedMetal;
  }

  function createHazardStripe(rx, ry) {
    var key = 'hazard_' + rx + '_' + ry;
    if (cache[key]) return cache[key];
    var c = makeCanvas(256, 64);
    var g = c.getContext('2d');
    g.fillStyle = '#cfa008';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#101316';
    for (var x = -64; x < 320; x += 48) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 24, 0);
      g.lineTo(x - 16, 64);
      g.lineTo(x - 40, 64);
      g.closePath();
      g.fill();
    }
    // 轻微工业做旧划痕
    for (var i = 0; i < 400; i++) {
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(Math.random() * 256, Math.random() * 64, 3, 2);
    }
    cache[key] = finishTex(c, rx, ry, true);
    return cache[key];
  }

  function createWindsockStripe() {
    if (cache.windsock) return cache.windsock;
    var c = makeCanvas(256, 64);
    var g = c.getContext('2d');
    var colors = ['#f97316', '#f1f5f9', '#f97316', '#f1f5f9', '#f97316'];
    var seg = 256 / colors.length;
    for (var i = 0; i < colors.length; i++) {
      g.fillStyle = colors[i];
      g.fillRect(i * seg, 0, seg + 1, 64);
    }
    cache.windsock = finishTex(c, 1, 1, true);
    return cache.windsock;
  }

  function createCrtScreen(mode) {
    var key = 'crt_' + mode;
    if (cache[key]) return cache[key];
    var c = makeCanvas(512, 384);
    var g = c.getContext('2d');
    g.fillStyle = '#03120e';
    g.fillRect(0, 0, 512, 384);

    g.strokeStyle = 'rgba(46, 229, 157, 0.14)';
    g.lineWidth = 1.5;
    for (var x = 0; x < 512; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 384); g.stroke(); }
    for (var y = 0; y < 384; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }

    g.strokeStyle = '#2ee59d';
    g.fillStyle = '#2ee59d';
    g.lineWidth = 4;

    if (mode === 'wave') {
      g.beginPath();
      for (var wx = 18; wx < 494; wx += 4) {
        var wy = 192 + Math.sin(wx * 0.045) * 68 * Math.sin(wx * 0.012);
        if (wx === 18) g.moveTo(wx, wy); else g.lineTo(wx, wy);
      }
      g.stroke();
      g.font = 'bold 26px monospace';
      g.fillText('CL2 SENSOR : LEVEL-1 ALARM', 24, 48);
      g.fillStyle = '#f5a623';
      g.font = '20px monospace';
      g.fillText('TANK-02 VALVE MICRO-LEAK', 24, 348);
    } else if (mode === 'radar') {
      g.beginPath(); g.arc(256, 204, 118, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(256, 204, 64, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(138, 204); g.lineTo(374, 204); g.moveTo(256, 86); g.lineTo(256, 322); g.stroke();
      g.fillStyle = '#f5a623';
      g.beginPath(); g.arc(308, 162, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2ee59d';
      g.font = 'bold 24px monospace';
      g.fillText('SECTOR-07 PLUME RADAR', 24, 44);
    } else {
      g.fillStyle = '#ff6b6b';
      g.font = 'bold 30px monospace';
      g.fillText('LOCKDOWN ACTIVE', 44, 78);
      g.fillStyle = '#2ee59d';
      g.font = '24px monospace';
      g.fillText('UN 1017 : CHLORINE', 44, 152);
      g.fillText('O2  : CHECK AIRLOCK', 44, 212);
      g.fillText('PPE : SCBA >= 28MPa', 44, 272);
      g.fillStyle = '#f5a623';
      g.fillText('PRESS E / CLICK DESK', 44, 336);
    }

    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  function createPressureDial() {
    if (cache.dial) return cache.dial;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.fillStyle = '#0a1216';
    g.fillRect(0, 0, 256, 256);
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2);
    g.fillStyle = '#e8f0f4'; g.fill();
    g.lineWidth = 10; g.strokeStyle = '#3c4f5c'; g.stroke();
    // 刻度线与红区
    g.beginPath(); g.arc(128, 128, 92, -0.4, 0.9);
    g.lineWidth = 14; g.strokeStyle = '#e03b3b'; g.stroke();
    g.beginPath(); g.moveTo(128, 128); g.lineTo(192, 86);
    g.lineWidth = 6; g.strokeStyle = '#c92a2a'; g.stroke();
    g.beginPath(); g.arc(128, 128, 10, 0, Math.PI * 2);
    g.fillStyle = '#111'; g.fill();
    cache.dial = finishTex(c, 1, 1, true);
    return cache.dial;
  }

  function createSafetySign(title, subtitle, bgHex, accentHex) {
    var key = 'sign_' + title + '_' + subtitle;
    if (cache[key]) return cache[key];
    var c = makeCanvas(512, 192);
    var g = c.getContext('2d');
    g.fillStyle = bgHex || '#0b161e';
    g.fillRect(0, 0, 512, 192);

    g.strokeStyle = accentHex || '#4fd1c5';
    g.lineWidth = 8;
    g.strokeRect(8, 8, 496, 176);

    g.fillStyle = accentHex || '#4fd1c5';
    g.fillRect(8, 8, 496, 44);

    g.fillStyle = '#070e13';
    g.font = 'bold 26px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText(subtitle || 'SECTOR-07 SAFETY', 256, 39);

    g.fillStyle = '#eef7fb';
    g.font = 'bold 42px "Microsoft YaHei", sans-serif';
    g.fillText(title, 256, 128);

    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  function createSoftParticle() {
    if (cache.particle) return cache.particle;
    var c = makeCanvas(64, 64);
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    cache.particle = finishTex(c, 1, 1, true);
    return cache.particle;
  }

  // 有机写实火焰舌贴图（多层不规则炽热白黄核 → 橘红焰舌 → 暗红羽化，无生硬几何边）
  function createFlameSprite() {
    if (cache.flameSprite) return cache.flameSprite;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);

    // 多个错落有机热羽团叠加
    var puffs = [
      { x: 64, y: 84, r: 44, c0: 'rgba(255,250,210,0.95)', c1: 'rgba(255,130,20,0.55)', c2: 'rgba(180,25,0,0)' },
      { x: 54, y: 62, r: 34, c0: 'rgba(255,220,120,0.75)', c1: 'rgba(255,95,12,0.45)', c2: 'rgba(160,18,0,0)' },
      { x: 74, y: 58, r: 30, c0: 'rgba(255,210,110,0.7)', c1: 'rgba(255,85,10,0.4)', c2: 'rgba(150,15,0,0)' },
      { x: 64, y: 36, r: 24, c0: 'rgba(255,165,45,0.55)', c1: 'rgba(230,55,8,0.28)', c2: 'rgba(120,10,0,0)' }
    ];
    puffs.forEach(function (p) {
      var grd = g.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r);
      grd.addColorStop(0, p.c0);
      grd.addColorStop(0.5, p.c1);
      grd.addColorStop(1, p.c2);
      g.fillStyle = grd;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    });

    cache.flameSprite = finishTex(c, 1, 1, true);
    return cache.flameSprite;
  }

  // 翻涌浓黑工业烟雾贴图（不规则絮状黑灰烟团）
  function createSmokeSprite() {
    if (cache.smokeSprite) return cache.smokeSprite;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    var lobes = [
      { x: 64, y: 66, r: 42 }, { x: 46, y: 58, r: 32 }, { x: 82, y: 60, r: 30 },
      { x: 62, y: 44, r: 28 }, { x: 56, y: 80, r: 28 }
    ];
    lobes.forEach(function (lb) {
      var grd = g.createRadialGradient(lb.x, lb.y, 4, lb.x, lb.y, lb.r);
      grd.addColorStop(0, 'rgba(34, 40, 46, 0.55)');
      grd.addColorStop(0.55, 'rgba(22, 27, 32, 0.28)');
      grd.addColorStop(1, 'rgba(12, 16, 20, 0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2);
      g.fill();
    });
    cache.smokeSprite = finishTex(c, 1, 1, true);
    return cache.smokeSprite;
  }

  /* ------------------------------------------------------------------------
     7. 真实感高精新增贴图：透明铁丝围网 / GHS危化桶标 / 安全出口灯箱 / 干砂颗粒 / 墙体编号喷涂
     ------------------------------------------------------------------------ */
  function createChainLinkFence(rx, ry) {
    var key = 'fence_' + rx + '_' + ry;
    if (cache[key]) return cache[key];
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(170, 195, 210, 0.88)';
    g.lineWidth = 4;
    for (var i = -128; i < 256; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke();
      g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke();
    }
    cache[key] = finishTex(c, rx || 6, ry || 2, true);
    return cache[key];
  }

  function createDrumLabel(title, formula, bandColor, symbol) {
    var key = 'drum_' + title + '_' + formula;
    if (cache[key]) return cache[key];
    var c = makeCanvas(512, 256);
    var g = c.getContext('2d');
    g.fillStyle = '#1b262e';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = bandColor || '#d97706';
    g.fillRect(0, 26, 512, 18);
    g.fillRect(0, 212, 512, 18);

    // 中央白色危化品标签与红色 GHS 菱形警示框
    g.fillStyle = '#edf3f7';
    g.fillRect(66, 58, 380, 140);
    g.strokeStyle = '#111820';
    g.lineWidth = 4;
    g.strokeRect(66, 58, 380, 140);

    g.save();
    g.translate(132, 128);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#fff';
    g.fillRect(-34, -34, 68, 68);
    g.strokeStyle = '#dc2626';
    g.lineWidth = 7;
    g.strokeRect(-34, -34, 68, 68);
    g.restore();

    g.fillStyle = '#111';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.fillText(symbol || '!', 132, 140);

    g.textAlign = 'left';
    g.fillStyle = '#0f172a';
    g.font = 'bold 34px "Microsoft YaHei", sans-serif';
    g.fillText(title, 198, 118);
    g.fillStyle = '#b91c1c';
    g.font = 'bold 24px monospace';
    g.fillText(formula, 198, 162);

    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  function createExitSign() {
    if (cache.exitSign) return cache.exitSign;
    var c = makeCanvas(384, 128);
    var g = c.getContext('2d');
    g.fillStyle = '#063d28';
    g.fillRect(0, 0, 384, 128);
    g.strokeStyle = '#2ee59d';
    g.lineWidth = 8;
    g.strokeRect(6, 6, 372, 116);
    g.fillStyle = '#eafff6';
    g.font = 'bold 46px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText('安全出口  EXIT', 192, 80);
    cache.exitSign = finishTex(c, 1, 1, true);
    return cache.exitSign;
  }

  function createDrySandSet() {
    if (cache.drySand) return cache.drySand;
    var cCol = makeCanvas(256, 256);
    var g = cCol.getContext('2d');
    var cBmp = makeCanvas(256, 256);
    var gb = cBmp.getContext('2d');
    g.fillStyle = '#c8a15a';
    g.fillRect(0, 0, 256, 256);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 4200; i++) {
      var x = Math.random() * 256;
      var y = Math.random() * 256;
      var hi = Math.random() > 0.45;
      g.fillStyle = hi ? 'rgba(245, 224, 168, 0.35)' : 'rgba(110, 78, 32, 0.32)';
      g.fillRect(x, y, 2, 2);
      gb.fillStyle = hi ? 'rgba(245,245,245,0.4)' : 'rgba(25,25,25,0.4)';
      gb.fillRect(x, y, 2, 2);
    }
    cache.drySand = {
      map: finishTex(cCol, 2, 2, true),
      bumpMap: finishTex(cBmp, 2, 2, false)
    };
    return cache.drySand;
  }

  function createZoneStencil(codeText, subText) {
    var key = 'stencil_' + codeText;
    if (cache[key]) return cache[key];
    var c = makeCanvas(512, 160);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = 'rgba(220, 236, 244, 0.22)';
    g.font = '900 72px monospace';
    g.fillText(codeText, 16, 86);
    g.fillStyle = 'rgba(234, 179, 8, 0.35)';
    g.fillRect(16, 102, 460, 5);
    g.font = 'bold 26px "Microsoft YaHei", sans-serif';
    g.fillStyle = 'rgba(220, 236, 244, 0.32)';
    g.fillText(subText, 18, 142);
    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     8. 写实真人手部皮肤 PBR 材质 + 工装织物凹凸 + 真实光学红灯辉光 Sprite（无生硬几何边）
     ------------------------------------------------------------------------ */
  function createHumanSkinSet() {
    if (cache.humanSkin) return cache.humanSkin;
    var cCol = makeCanvas(256, 256);
    var g = cCol.getContext('2d');
    var cBmp = makeCanvas(256, 256);
    var gb = cBmp.getContext('2d');

    // 自然暖肤色基底（避免发灰或塑料感）
    g.fillStyle = '#d9a484';
    g.fillRect(0, 0, 256, 256);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, 256, 256);

    // 皮下微血管与柔和自然色差斑块
    for (var p = 0; p < 26; p++) {
      var px = Math.random() * 256;
      var py = Math.random() * 256;
      var pr = 22 + Math.random() * 48;
      var grd = g.createRadialGradient(px, py, 2, px, py, pr);
      if (p % 3 === 0) {
        grd.addColorStop(0, 'rgba(208, 128, 104, 0.14)');
      } else if (p % 3 === 1) {
        grd.addColorStop(0, 'rgba(232, 186, 154, 0.14)');
      } else {
        grd.addColorStop(0, 'rgba(176, 122, 95, 0.10)');
      }
      grd.addColorStop(1, 'rgba(217, 164, 132, 0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.fill();
    }

    // 细腻皮肤微毛孔与轻微颗粒质感
    for (var i = 0; i < 3600; i++) {
      var x = Math.random() * 256;
      var y = Math.random() * 256;
      var hi = Math.random() > 0.5;
      g.fillStyle = hi ? 'rgba(248,215,190,0.055)' : 'rgba(128,78,56,0.065)';
      g.fillRect(x, y, 2, 2);
      gb.fillStyle = hi ? 'rgba(165,165,165,0.22)' : 'rgba(95,95,95,0.22)';
      gb.fillRect(x, y, 2, 2);
    }

    // 极柔和指节横纹细节
    gb.strokeStyle = 'rgba(85, 85, 85, 0.25)';
    gb.lineWidth = 1.2;
    g.strokeStyle = 'rgba(155, 98, 74, 0.14)';
    g.lineWidth = 1.0;
    for (var ly = 32; ly < 240; ly += 42) {
      [g, gb].forEach(function (ctx) {
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.quadraticCurveTo(128, ly + 4, 256, ly - 1);
        ctx.stroke();
      });
    }

    cache.humanSkin = {
      map: finishTex(cCol, 1, 1, true),
      bumpMap: finishTex(cBmp, 1, 1, false)
    };
    return cache.humanSkin;
  }

  function createFabricBump() {
    if (cache.fabricBump) return cache.fabricBump;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 128, 128);
    for (var x = 0; x < 128; x += 4) {
      g.fillStyle = (x % 8 === 0) ? 'rgba(210,210,210,0.24)' : 'rgba(50,50,50,0.24)';
      g.fillRect(x, 0, 2, 128);
    }
    for (var y = 0; y < 128; y += 4) {
      g.fillStyle = (y % 8 === 0) ? 'rgba(210,210,210,0.22)' : 'rgba(50,50,50,0.22)';
      g.fillRect(0, y, 128, 2);
    }
    cache.fabricBump = finishTex(c, 3, 3, false);
    return cache.fabricBump;
  }

  // 真实光学红光警灯羽化辉光（极柔和指数衰减 + 轻微水平镜头光晕，彻底杜绝圆柱/圆锥生硬几何体！）
  function createRedBeaconHalo() {
    if (cache.redBeaconHalo) return cache.redBeaconHalo;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);

    // 1. 宽广柔和的空气红雾散射晕（平滑衰减至 0）
    var outer = g.createRadialGradient(128, 128, 4, 128, 128, 122);
    outer.addColorStop(0, 'rgba(255, 228, 218, 0.96)');
    outer.addColorStop(0.11, 'rgba(255, 92, 72, 0.72)');
    outer.addColorStop(0.28, 'rgba(226, 28, 28, 0.36)');
    outer.addColorStop(0.55, 'rgba(168, 12, 12, 0.11)');
    outer.addColorStop(0.84, 'rgba(110, 6, 6, 0.02)');
    outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = outer;
    g.fillRect(0, 0, 256, 256);

    // 2. 轻微细长水平光学眩光（真实工业频闪警灯在暗夜镜头的衍射感）
    g.save();
    g.translate(128, 128);
    g.scale(1.0, 0.16);
    var streak = g.createRadialGradient(0, 0, 2, 0, 0, 118);
    streak.addColorStop(0, 'rgba(255, 210, 195, 0.55)');
    streak.addColorStop(0.32, 'rgba(255, 58, 48, 0.24)');
    streak.addColorStop(1, 'rgba(255, 20, 20, 0)');
    g.fillStyle = streak;
    g.beginPath();
    g.arc(0, 0, 118, 0, Math.PI * 2);
    g.fill();
    g.restore();

    cache.redBeaconHalo = finishTex(c, 1, 1, true);
    return cache.redBeaconHalo;
  }

  // 可染色通用光学指示灯柔光辉晕（用于门顶半球灯、手电灯头光学微晕）
  function createSoftGlowSprite() {
    if (cache.softGlowSprite) return cache.softGlowSprite;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    var grd = g.createRadialGradient(64, 64, 2, 64, 64, 60);
    grd.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grd.addColorStop(0.18, 'rgba(255, 255, 255, 0.55)');
    grd.addColorStop(0.45, 'rgba(255, 255, 255, 0.16)');
    grd.addColorStop(0.78, 'rgba(255, 255, 255, 0.03)');
    grd.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    cache.softGlowSprite = finishTex(c, 1, 1, true);
    return cache.softGlowSprite;
  }

  /* ------------------------------------------------------------------------
     9. 全场景 3A 写实 PBR 工业纹理套装（告别纯色方块：烤漆铆钉钢板 / 压型顶棚 / 锈蚀工字钢 / 316L拉丝焊缝不锈钢 / 磨砂警示条纹）
     ------------------------------------------------------------------------ */
  function createPaintedSteelSet(baseHex, rx, ry) {
    var key = 'psteel_' + baseHex + '_' + (rx || 1) + '_' + (ry || 1);
    if (cache[key]) return cache[key];
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    g.fillStyle = baseHex || '#202e38';
    g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#787878';
    gr.fillRect(0, 0, sz, sz);

    // 柔和工业做旧脏迹与喷漆细粒
    for (var i = 0; i < 1600; i++) {
      var x = Math.random() * sz;
      var y = Math.random() * sz;
      var hi = Math.random() > 0.5;
      g.fillStyle = hi ? 'rgba(215,232,245,0.045)' : 'rgba(4,8,12,0.09)';
      g.fillRect(x, y, 2, 2);
      gb.fillStyle = hi ? 'rgba(155,155,155,0.22)' : 'rgba(95,95,95,0.22)';
      gb.fillRect(x, y, 2, 2);
    }

    // 边缘磨损金属划痕（高反光露底金属，显著增加 3A 质感！）
    for (var sc = 0; sc < 24; sc++) {
      var sx = Math.random() * sz;
      var sy = Math.random() * sz;
      var sl = 8 + Math.random() * 28;
      var ang = (Math.random() - 0.5) * 0.6;
      g.strokeStyle = 'rgba(180,202,216,0.16)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(ang) * sl, sy + Math.sin(ang) * sl); g.stroke();
      gr.strokeStyle = 'rgba(32,32,32,0.65)';
      gr.beginPath(); gr.moveTo(sx, sy); gr.lineTo(sx + Math.cos(ang) * sl, sy + Math.sin(ang) * sl); gr.stroke();
    }

    // 油污垂流与微微氧化锈斑
    for (var d = 0; d < 8; d++) {
      var dx = 16 + Math.random() * (sz - 32);
      var dh = 40 + Math.random() * 110;
      var grd = g.createLinearGradient(dx, 0, dx, dh);
      grd.addColorStop(0, d % 2 === 0 ? 'rgba(12,16,20,0.28)' : 'rgba(92,42,18,0.18)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(dx, 0, 4 + Math.random() * 6, dh);
    }

    // 机箱拼接凹缝 + 倒角高光边（AO + Edge Wear）
    g.strokeStyle = 'rgba(4,8,12,0.72)';
    g.lineWidth = 4;
    g.strokeRect(4, 4, sz - 8, sz - 8);
    g.strokeStyle = 'rgba(205,225,238,0.14)';
    g.lineWidth = 1.5;
    g.strokeRect(8, 8, sz - 16, sz - 16);

    gb.strokeStyle = '#222222';
    gb.lineWidth = 5;
    gb.strokeRect(4, 4, sz - 8, sz - 8);
    gb.strokeStyle = '#c8c8c8';
    gb.lineWidth = 2;
    gb.strokeRect(8, 8, sz - 16, sz - 16);

    // 四角与中边六角工业铆钉凸起
    var bolts = [[16,16],[sz-16,16],[16,sz-16],[sz-16,sz-16],[sz/2,16],[sz/2,sz-16],[16,sz/2],[sz-16,sz/2]];
    bolts.forEach(function (pt) {
      g.fillStyle = 'rgba(195,212,224,0.34)';
      g.beginPath(); g.arc(pt[0], pt[1], 3.2, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(5,10,14,0.65)';
      g.lineWidth = 1;
      g.stroke();
      gb.fillStyle = '#f2f2f2';
      gb.beginPath(); gb.arc(pt[0], pt[1], 3.4, 0, Math.PI * 2); gb.fill();
    });

    cache[key] = {
      map: finishTex(cCol, rx || 1, ry || 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 1, ry || 1, 2.6),
      roughnessMap: finishTex(cRgh, rx || 1, ry || 1, false)
    };
    return cache[key];
  }

  function createIndustrialCeilingSet(rx, ry) {
    var key = 'ceilSet_' + (rx || 3) + '_' + (ry || 3);
    if (cache[key]) return cache[key];
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    g.fillStyle = '#111a21';
    g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#707070';
    gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#b4b4b4';
    gr.fillRect(0, 0, sz, sz);

    // 压型钢板/混凝土肋槽纹理
    for (var x = 0; x < sz; x += 32) {
      g.fillStyle = '#19252e';
      g.fillRect(x + 4, 0, 18, sz);
      g.fillStyle = '#090f14';
      g.fillRect(x, 0, 4, sz);
      gb.fillStyle = '#d4d4d4';
      gb.fillRect(x + 5, 0, 16, sz);
      gb.fillStyle = '#242424';
      gb.fillRect(x, 0, 4, sz);
      gr.fillStyle = '#7e7e7e';
      gr.fillRect(x + 5, 0, 16, sz);
    }
    // 横向吊顶接缝与水渍
    g.strokeStyle = 'rgba(3,6,9,0.85)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, 128); g.lineTo(sz, 128); g.stroke();
    gb.strokeStyle = '#161616';
    gb.lineWidth = 5;
    gb.beginPath(); gb.moveTo(0, 128); gb.lineTo(sz, 128); gb.stroke();

    for (var n = 0; n < 1400; n++) {
      g.fillStyle = Math.random() > 0.5 ? 'rgba(140,170,190,0.04)' : 'rgba(0,0,0,0.12)';
      g.fillRect(Math.random() * sz, Math.random() * sz, 2, 2);
    }

    cache[key] = {
      map: finishTex(cCol, rx || 3, ry || 3, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 3, ry || 3, 2.8),
      roughnessMap: finishTex(cRgh, rx || 3, ry || 3, false)
    };
    return cache[key];
  }

  function createRustedBeamSet(rx, ry) {
    var key = 'rbeam_' + (rx || 1) + '_' + (ry || 1);
    if (cache[key]) return cache[key];
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    g.fillStyle = '#1d2831';
    g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#686868';
    gr.fillRect(0, 0, sz, sz);

    // 铸铁细孔 + 局部红褐色氧化锈斑（高粗糙度哑光锈面 vs 光滑钢面对比）
    for (var i = 0; i < 2200; i++) {
      var x = Math.random() * sz;
      var y = Math.random() * sz;
      var hi = Math.random() > 0.5;
      g.fillStyle = hi ? 'rgba(170,195,212,0.06)' : 'rgba(6,10,14,0.14)';
      g.fillRect(x, y, 2, 2);
      gb.fillStyle = hi ? 'rgba(175,175,175,0.28)' : 'rgba(75,75,75,0.28)';
      gb.fillRect(x, y, 2, 2);
    }
    for (var r = 0; r < 14; r++) {
      var rxp = Math.random() * sz;
      var ryp = Math.random() * sz;
      var rad = 12 + Math.random() * 28;
      var grd = g.createRadialGradient(rxp, ryp, 2, rxp, ryp, rad);
      grd.addColorStop(0, 'rgba(116, 48, 22, 0.34)');
      grd.addColorStop(1, 'rgba(116, 48, 22, 0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(rxp, ryp, rad, 0, Math.PI * 2); g.fill();

      gr.fillStyle = 'rgba(225,225,225,0.45)';
      gr.beginPath(); gr.arc(rxp, ryp, rad * 0.7, 0, Math.PI * 2); gr.fill();
    }
    // 钢结构法兰拼接线与螺栓排
    g.fillStyle = 'rgba(5,9,12,0.75)';
    g.fillRect(0, 126, sz, 4);
    gb.fillStyle = '#1e1e1e';
    gb.fillRect(0, 126, sz, 4);
    for (var bx = 24; bx < sz; bx += 42) {
      gb.fillStyle = '#eeeeee';
      gb.beginPath(); gb.arc(bx, 114, 3.2, 0, Math.PI * 2); gb.fill();
      gb.beginPath(); gb.arc(bx, 142, 3.2, 0, Math.PI * 2); gb.fill();
      g.fillStyle = 'rgba(190,210,224,0.35)';
      g.beginPath(); g.arc(bx, 114, 3.0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(bx, 142, 3.0, 0, Math.PI * 2); g.fill();
    }

    cache[key] = {
      map: finishTex(cCol, rx || 1, ry || 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 1, ry || 1, 2.9),
      roughnessMap: finishTex(cRgh, rx || 1, ry || 1, false)
    };
    return cache[key];
  }

  function createBrushedStainlessSet(rx, ry) {
    var key = 'stainless_' + (rx || 2) + '_' + (ry || 2);
    if (cache[key]) return cache[key];
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    g.fillStyle = '#9bb2bf';
    g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#808080';
    gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#484848'; // 光洁金属高反光
    gr.fillRect(0, 0, sz, sz);

    // 高密水平拉丝纹路
    for (var y = 0; y < sz; y++) {
      var v = 138 + Math.floor(Math.random() * 38);
      g.fillStyle = 'rgb(' + v + ',' + (v + 14) + ',' + (v + 24) + ')';
      g.fillRect(0, y, sz, 1);
      var bv = 108 + Math.floor(Math.random() * 44);
      gb.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      gb.fillRect(0, y, sz, 1);
      var rv = 52 + Math.floor(Math.random() * 42);
      gr.fillStyle = 'rgb(' + rv + ',' + rv + ',' + rv + ')';
      gr.fillRect(0, y, sz, 1);
    }

    // 压力容器双环焊缝 + 微暗高温回火色带 + 铆钉
    [84, 172].forEach(function (wy) {
      g.fillStyle = 'rgba(32, 42, 48, 0.55)';
      g.fillRect(0, wy - 2, sz, 5);
      g.fillStyle = 'rgba(130, 96, 52, 0.16)';
      g.fillRect(0, wy - 8, sz, 16);
      gb.fillStyle = '#2a2a2a';
      gb.fillRect(0, wy - 2, sz, 4);
      gb.fillStyle = '#dcdcdc';
      gb.fillRect(0, wy + 2, sz, 2);
      gr.fillStyle = '#a8a8a8';
      gr.fillRect(0, wy - 4, sz, 8);
    });

    cache[key] = {
      map: finishTex(cCol, rx || 2, ry || 2, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 2, ry || 2, 2.2),
      roughnessMap: finishTex(cRgh, rx || 2, ry || 2, false)
    };
    return cache[key];
  }

  function createHazardStripeSet(rx, ry) {
    var key = 'hazSet_' + (rx || 3) + '_' + (ry || 1);
    if (cache[key]) return cache[key];
    var cCol = makeCanvas(256, 64); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(256, 64); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(256, 64); var gr = cRgh.getContext('2d');

    g.fillStyle = '#cfa008';
    g.fillRect(0, 0, 256, 64);
    gb.fillStyle = '#929292';
    gb.fillRect(0, 0, 256, 64);
    gr.fillStyle = '#787878';
    gr.fillRect(0, 0, 256, 64);

    g.fillStyle = '#11161a';
    gb.fillStyle = '#747474';
    for (var x = -64; x < 320; x += 48) {
      [g, gb].forEach(function (ctx) {
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x + 24, 0);
        ctx.lineTo(x - 16, 64); ctx.lineTo(x - 40, 64);
        ctx.closePath();
        ctx.fill();
      });
    }
    // 真实金属刮擦掉漆磨损与油渍
    for (var i = 0; i < 650; i++) {
      var sx = Math.random() * 256;
      var sy = Math.random() * 64;
      g.fillStyle = Math.random() > 0.72 ? 'rgba(175,192,204,0.22)' : 'rgba(0,0,0,0.16)';
      g.fillRect(sx, sy, 3, 2);
      gb.fillStyle = Math.random() > 0.5 ? 'rgba(40,40,40,0.35)' : 'rgba(200,200,200,0.2)';
      gb.fillRect(sx, sy, 3, 2);
      gr.fillStyle = Math.random() > 0.5 ? 'rgba(35,35,35,0.45)' : 'rgba(205,205,205,0.35)';
      gr.fillRect(sx, sy, 4, 2);
    }

    cache[key] = {
      map: finishTex(cCol, rx || 3, ry || 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 3, ry || 1, 2.0),
      roughnessMap: finishTex(cRgh, rx || 3, ry || 1, false)
    };
    return cache[key];
  }

  function createLightBeamHaze() {
    if (cache.lightBeamHaze) return cache.lightBeamHaze;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    var grd = g.createRadialGradient(64, 42, 4, 64, 68, 60);
    grd.addColorStop(0, 'rgba(215, 242, 255, 0.34)');
    grd.addColorStop(0.42, 'rgba(165, 222, 245, 0.12)');
    grd.addColorStop(1, 'rgba(120, 200, 230, 0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    cache.lightBeamHaze = finishTex(c, 1, 1, true);
    return cache.lightBeamHaze;
  }

  Sector7.Textures3D = {
    setMaxAnisotropy: setMaxAnisotropy,
    concreteWallSet: createConcreteWallSet,
    deconTileSet: createDeconTileSet,
    metalGrateSet: createMetalGrateSet,
    concreteFloorSet: createConcreteFloorSet,
    wetAsphaltSet: createWetAsphaltSet,
    brushedMetalBump: createBrushedMetalBump,
    hazardStripe: createHazardStripe,
    hazardStripeSet: createHazardStripeSet,
    paintedSteelSet: createPaintedSteelSet,
    industrialCeilingSet: createIndustrialCeilingSet,
    rustedBeamSet: createRustedBeamSet,
    brushedStainlessSet: createBrushedStainlessSet,
    lightBeamHaze: createLightBeamHaze,
    windsockStripe: createWindsockStripe,
    crtScreen: createCrtScreen,
    pressureDial: createPressureDial,
    safetySign: createSafetySign,
    softParticle: createSoftParticle,
    flameSprite: createFlameSprite,
    smokeSprite: createSmokeSprite,
    chainLinkFence: createChainLinkFence,
    drumLabel: createDrumLabel,
    exitSign: createExitSign,
    drySandSet: createDrySandSet,
    zoneStencil: createZoneStencil,
    humanSkinSet: createHumanSkinSet,
    fabricBump: createFabricBump,
    redBeaconHalo: createRedBeaconHalo,
    softGlowSprite: createSoftGlowSprite
  };
})(window);
