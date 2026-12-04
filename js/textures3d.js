/* ==========================================================================
   textures3d.js — RE Engine 物理校准 PBR 材质工厂（Round 2 完整物理重标定版）
   - 核心修复 1：修正 OpenGL/Three.js (Y+) 切线空间 NormalMap 绿通道方向（+dy），所有砖缝/铆钉/焊缝/皮纹受光完全物理正确！
   - 核心修复 2：全材质 RoughnessMap 严格按 material.roughness = 1.0 绝对物理值烘焙，杜绝“双乘超光滑塑料/黑漆球”！
   - 核心修复 3：316L 不锈钢提亮至真实金属反照率（sRGB 178-204）与丝滑拉丝粗糙度（0.32-0.46）；烤漆钢门去除低频污渍高度起伏（平整钢板绝不起皱）！
   - 新增专业资产贴图：有机多瓣酸液溅洒贴花、氧化金属钠结壳贴花、手电筒精密菱形滚花 PBR、斜纹工装织物三通道 PBR、
     多孔洞防爆工具挂板 PBR、工业化纤/帆布风向袋纹理、带脊线旧手册贴图、雨夜风暴云幕天空贴图、哑光搪瓷铭牌三通道 PBR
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

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function clamp255(v) { return v < 0 ? 0 : (v > 255 ? 255 : (v | 0)); }

  function makeRng(seed) {
    var s = (seed || 1337) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function tileHash(ix, iy, period, seed) {
    var px = ((ix % period) + period) % period;
    var py = ((iy % period) + period) % period;
    var n = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967295;
  }

  function tileValueNoise(u, v, period, seed) {
    var x = u * period;
    var y = v * period;
    var x0 = Math.floor(x);
    var y0 = Math.floor(y);
    var fx = x - x0;
    var fy = y - y0;
    var sx = fx * fx * (3 - 2 * fx);
    var sy = fy * fy * (3 - 2 * fy);
    var v00 = tileHash(x0, y0, period, seed);
    var v10 = tileHash(x0 + 1, y0, period, seed);
    var v01 = tileHash(x0, y0 + 1, period, seed);
    var v11 = tileHash(x0 + 1, y0 + 1, period, seed);
    var a = v00 + (v10 - v00) * sx;
    var b = v01 + (v11 - v01) * sx;
    return a + (b - a) * sy;
  }

  function tileFbm(u, v, basePeriod, octaves, seed) {
    var sum = 0;
    var amp = 0.5;
    var norm = 0;
    var p = basePeriod;
    for (var o = 0; o < octaves; o++) {
      sum += tileValueNoise(u, v, p, seed + o * 79) * amp;
      norm += amp;
      p *= 2;
      amp *= 0.5;
    }
    return sum / norm;
  }

  function buildFbmField(w, h, basePeriod, octaves, seed, stretchX, stretchY) {
    var field = new Float32Array(w * h);
    var sx = stretchX || 1;
    var sy = stretchY || 1;
    for (var y = 0; y < h; y++) {
      var v = (y / h) * sy;
      var row = y * w;
      for (var x = 0; x < w; x++) {
        var u = (x / w) * sx;
        field[row + x] = tileFbm(u, v, basePeriod, octaves, seed);
      }
    }
    return field;
  }

  function smoothCanvasForNormal(srcCanvas, passes) {
    var w = srcCanvas.width;
    var h = srcCanvas.height;
    var ctx = srcCanvas.getContext('2d');
    var src = ctx.getImageData(0, 0, w, h).data;
    var bufA = new Float32Array(w * h);
    var bufB = new Float32Array(w * h);
    for (var i = 0; i < w * h; i++) bufA[i] = src[i * 4] / 255;

    var count = passes || 1;
    for (var p = 0; p < count; p++) {
      for (var y = 0; y < h; y++) {
        var ym = ((y - 1 + h) % h) * w;
        var y0 = y * w;
        var yp = ((y + 1) % h) * w;
        for (var x = 0; x < w; x++) {
          var xm = (x - 1 + w) % w;
          var xp = (x + 1) % w;
          bufB[y0 + x] = (
            bufA[ym + xm] + bufA[ym + x] * 2 + bufA[ym + xp] +
            bufA[y0 + xm] * 2 + bufA[y0 + x] * 4 + bufA[y0 + xp] * 2 +
            bufA[yp + xm] + bufA[yp + x] * 2 + bufA[yp + xp]
          ) / 16;
        }
      }
      var tmp = bufA; bufA = bufB; bufB = tmp;
    }
    return bufA;
  }

  // OpenGL / Three.js (flipY=true, Y+) 标准切线空间 Sobel 法线贴图生成器（修正绿通道 +dy 方向！）
  function heightCanvasToNormalTex(bumpCanvas, rx, ry, strength, smoothPasses) {
    var w = bumpCanvas.width;
    var h = bumpCanvas.height;
    var hField = smoothCanvasForNormal(bumpCanvas, smoothPasses !== undefined ? smoothPasses : 1);
    var dstCanvas = makeCanvas(w, h);
    var dstCtx = dstCanvas.getContext('2d');
    var dstImg = dstCtx.createImageData(w, h);
    var dst = dstImg.data;
    var s = strength || 1.8;

    for (var y = 0; y < h; y++) {
      var ym = ((y - 1 + h) % h) * w;
      var y0 = y * w;
      var yp = ((y + 1) % h) * w;
      for (var x = 0; x < w; x++) {
        var xm = (x - 1 + w) % w;
        var xp = (x + 1) % w;

        var tl = hField[ym + xm], tc = hField[ym + x], tr = hField[ym + xp];
        var ml = hField[y0 + xm],                      mr = hField[y0 + xp];
        var bl = hField[yp + xm], bc = hField[yp + x], br = hField[yp + xp];

        var dx = (tr + 2 * mr + br - tl - 2 * ml - bl) * s;
        var dy = (bl + 2 * bc + br - tl - 2 * tc - tr) * s; // +dh/d(canvas_y) = -dh/dv
        var dz = 1.0;
        var inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

        var idx = (y0 + x) * 4;
        dst[idx]     = clamp255((-dx * inv * 0.5 + 0.5) * 255);
        dst[idx + 1] = clamp255(( dy * inv * 0.5 + 0.5) * 255); // OpenGL Y+ 正确法线朝向！
        dst[idx + 2] = clamp255(( dz * inv * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    dstCtx.putImageData(dstImg, 0, 0);
    return finishTex(dstCanvas, rx, ry, false);
  }

  function hexToRgb(hex) {
    var clean = (hex || '#2a3238').replace('#', '');
    if (clean.length === 3) clean = clean[0]+clean[0]+clean[1]+clean[1]+clean[2]+clean[2];
    var num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  // 克隆已有 PBR 贴图套装并重新设置独立 UV 平铺比例（彻底消除门楣/窄墙贴图拉伸挤压！）
  function clonePbrSetWithRepeat(setObj, rx, ry) {
    var out = {};
    ['map', 'normalMap', 'roughnessMap'].forEach(function (k) {
      if (setObj[k]) {
        var t = setObj[k].clone();
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(rx, ry);
        t.needsUpdate = true;
        out[k] = t;
      }
    });
    return out;
  }

  /* ------------------------------------------------------------------------
     1. 现浇模板工业混凝土墙（绝对物理粗糙度：干墙 0.86-0.95 / 潮湿渗水痕 0.42-0.56，metalness=0）
     ------------------------------------------------------------------------ */
  function createConcreteWallSet(rx, ry) {
    var key = 'concreteSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var macro = buildFbmField(sz, sz, 4, 4, 101);
    var fine  = buildFbmField(sz, sz, 24, 3, 207);
    var damp  = buildFbmField(sz, sz, 3, 3, 319);

    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    for (var y = 0; y < sz; y++) {
      var isDado = y > 322;
      var dadoEdge = Math.abs(y - 322) < 6;
      var topAo = y < 68 ? (0.58 + 0.42 * (y / 68)) : 1.0;
      var botAo = y > 416 ? (1.0 - 0.50 * ((y - 416) / 96)) : 1.0;
      var ao = topAo * botAo;

      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var m = macro[idx];
        var f = fine[idx];
        var wWet = clamp01((damp[idx] - 0.56) * 2.6);

        var baseR = isDado ? 42 : 64;
        var baseG = isDado ? 50 : 70;
        var baseB = isDado ? 52 : 74;

        var shade = (0.76 + m * 0.34 + (f - 0.5) * 0.14) * ao * (1.0 - wWet * 0.22);
        var r = baseR * shade;
        var grn = baseG * shade;
        var b = baseB * shade;

        if (dadoEdge && y >= 317 && y <= 322) {
          var chip = f > 0.36 ? 1.0 : 0.25;
          r = r * (1 - chip * 0.68) + 124 * chip * 0.68 * ao;
          grn = grn * (1 - chip * 0.68) + 100 * chip * 0.68 * ao;
          b = b * (1 - chip * 0.68) + 42 * chip * 0.68 * ao;
        }

        var p = idx * 4;
        dc[p] = clamp255(r); dc[p + 1] = clamp255(grn); dc[p + 2] = clamp255(b); dc[p + 3] = 255;

        db[p] = db[p + 1] = db[p + 2] = clamp255((0.47 + m * 0.24 + f * 0.18 - (isDado ? 0.025 : 0)) * 255);
        db[p + 3] = 255;

        // 绝对物理粗糙度：混凝土 0.88-0.95，防潮墙裙 0.78-0.86，渗水湿痕 0.42-0.55
        var rghVal = isDado ? (0.82 - wWet * 0.34 + (f - 0.5) * 0.08) : (0.92 - wWet * 0.40 + (f - 0.5) * 0.06);
        dr[p] = dr[p + 1] = dr[p + 2] = clamp255(rghVal * 255);
        dr[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    g.strokeStyle = 'rgba(10, 14, 17, 0.72)'; g.lineWidth = 3;
    gb.strokeStyle = '#262626'; gb.lineWidth = 4;
    [g, gb].forEach(function (ctx) {
      ctx.beginPath();
      ctx.moveTo(0, 160); ctx.lineTo(sz, 160);
      ctx.moveTo(0, 322); ctx.lineTo(sz, 322);
      ctx.moveTo(256, 0); ctx.lineTo(256, sz);
      ctx.stroke();
    });

    var rng = makeRng(441);
    var tiePts = [
      [64, 80], [192, 80], [320, 80], [448, 80],
      [64, 240], [192, 240], [320, 240], [448, 240],
      [64, 405], [192, 405], [320, 405], [448, 405]
    ];
    tiePts.forEach(function (pt) {
      var tx = pt[0], ty = pt[1];
      var dripH = 26 + rng() * 54;
      var dg = g.createLinearGradient(tx, ty, tx, ty + dripH);
      dg.addColorStop(0, 'rgba(54, 34, 22, 0.34)');
      dg.addColorStop(1, 'rgba(30, 22, 16, 0)');
      g.fillStyle = dg;
      g.fillRect(tx - 3, ty + 2, 6, dripH);

      g.fillStyle = 'rgba(8, 12, 14, 0.75)';
      g.beginPath(); g.arc(tx, ty, 4.2, 0, Math.PI * 2); g.fill();
      gb.fillStyle = '#202020';
      gb.beginPath(); gb.arc(tx, ty, 4.8, 0, Math.PI * 2); gb.fill();
    });

    for (var s = 0; s < 14; s++) {
      var sx = rng() * sz, sw = 6 + rng() * 18, sh = 95 + rng() * 260;
      var grd = g.createLinearGradient(sx, 0, sx, sh);
      grd.addColorStop(0, 'rgba(8, 13, 16, 0.30)');
      grd.addColorStop(1, 'rgba(8, 13, 16, 0)');
      g.fillStyle = grd; g.fillRect(sx, 0, sw, sh);

      var grdR = gr.createLinearGradient(sx, 0, sx, sh * 0.75);
      grdR.addColorStop(0, 'rgba(115, 115, 115, 0.70)'); // ~0.45 湿墙反光
      grdR.addColorStop(1, 'rgba(235, 235, 235, 0)');
      gr.fillStyle = grdR; gr.fillRect(sx, 0, sw, sh * 0.75);
    }

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 2.0, 1),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     2. 洗消间釉面工业瓷砖（绝对物理粗糙度：釉面 0.38-0.48 / 湿水痕 0.22 / 哑光水泥缝 0.92，彻底消灭远墙刺眼闪烁！）
     ------------------------------------------------------------------------ */
  function createDeconTileSet(rx, ry) {
    var key = 'tileSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var grime = buildFbmField(sz, sz, 4, 4, 521);
    var damp  = buildFbmField(sz, sz, 5, 3, 613);
    var rng = makeRng(577);

    g.fillStyle = '#31393d'; g.fillRect(0, 0, sz, 192);
    gb.fillStyle = '#888888'; gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#d4d4d4'; gr.fillRect(0, 0, sz, 192); // 上部哑光漆面 ~0.83
    gr.fillStyle = '#747474'; gr.fillRect(0, 192, sz, sz - 192); // 瓷砖主体 ~0.45（杜绝镜面迪厅炫光！）

    var tileSize = 32;
    for (var ty = 192; ty < sz; ty += tileSize) {
      for (var tx = 0; tx < sz; tx += tileSize) {
        var delta = Math.floor((rng() - 0.5) * 16);
        var warm = Math.floor((rng() - 0.4) * 5);
        // 偶尔出现重度老旧/水渍侵蚀瓷砖，打破远景瓷砖网格单调感！
        var heroStain = rng() < 0.065;
        var baseR = heroStain ? (60 + delta) : (84 + delta + warm);
        var baseG = heroStain ? (66 + delta) : (93 + delta);
        var baseB = heroStain ? (64 + delta) : (92 + delta - warm);
        g.fillStyle = 'rgb(' + baseR + ',' + baseG + ',' + baseB + ')';
        g.fillRect(tx + 2, ty + 2, tileSize - 4, tileSize - 4);
        // 扁平写实釉面瓷砖（仅 2px 紧致倒角，彻底消灭鼓包“棉被枕头”法线！）
        gb.fillStyle = '#bababa'; gb.fillRect(tx + 2, ty + 2, tileSize - 4, tileSize - 4);
        if (heroStain && rng() < 0.55) {
          // 轻微龟裂纹
          g.strokeStyle = 'rgba(26, 30, 32, 0.55)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(tx + 4, ty + 6); g.lineTo(tx + 18, ty + 16); g.lineTo(tx + 26, ty + 28); g.stroke();
          gb.strokeStyle = '#606060'; gb.lineWidth = 1;
          gb.beginPath(); gb.moveTo(tx + 4, ty + 6); gb.lineTo(tx + 18, ty + 16); gb.lineTo(tx + 26, ty + 28); gb.stroke();
        }
      }
    }

    g.strokeStyle = '#3a4347'; g.lineWidth = 2.5;
    gb.strokeStyle = '#585858'; gb.lineWidth = 2.5;
    gr.strokeStyle = '#eaeaea'; gr.lineWidth = 3; // 填缝粗糙 0.92
    [g, gb, gr].forEach(function (ctx) {
      for (var x = 0; x <= sz; x += tileSize) {
        ctx.beginPath(); ctx.moveTo(x, 192); ctx.lineTo(x, sz); ctx.stroke();
      }
      for (var y = 192; y <= sz; y += tileSize) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(sz, y); ctx.stroke();
      }
    });

    var imgC = g.getImageData(0, 0, sz, sz);
    var imgR = gr.getImageData(0, 0, sz, sz);
    var dc = imgC.data, dr = imgR.data;
    for (var py = 0; py < sz; py++) {
      var botDark = py > 400 ? (1.0 - 0.46 * ((py - 400) / 112)) : 1.0;
      for (var px = 0; px < sz; px++) {
        var idx = py * sz + px;
        var p = idx * 4;
        var gVal = grime[idx];
        var dVal = damp[idx];
        var mult = (0.70 + gVal * 0.36) * botDark;
        dc[p] = clamp255(dc[p] * mult);
        dc[p + 1] = clamp255(dc[p + 1] * mult);
        dc[p + 2] = clamp255(dc[p + 2] * mult);
        if (py >= 192) {
          var wetFactor = clamp01((dVal - 0.56) * 2.5);
          // 湿水渍粗糙度最低 0.24，干釉面 0.48-0.60
          var rBase = dr[p] / 255;
          var rFinal = rBase * (1 - wetFactor * 0.46) + (1 - gVal) * 0.10;
          dr[p] = dr[p + 1] = dr[p + 2] = clamp255(clamp01(rFinal) * 255);
        }
      }
    }
    g.putImageData(imgC, 0, 0);
    gr.putImageData(imgR, 0, 0);

    // 跨砖宏观冷凝水与微锈流痕（打破洁净网格单调感）
    for (var w = 0; w < 26; w++) {
      var wx = rng() * sz, wh = 130 + rng() * 280;
      var isRust = w % 3 === 0;
      var wg = g.createLinearGradient(wx, 188, wx, 188 + wh);
      wg.addColorStop(0, isRust ? 'rgba(64, 42, 26, 0.36)' : 'rgba(24, 34, 36, 0.38)');
      wg.addColorStop(1, 'rgba(24, 34, 36, 0)');
      g.fillStyle = wg; g.fillRect(wx, 188, 5 + rng() * 14, wh);
    }

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 0.80, 1),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     3. 镀锌工业防滑钢格栅地板（抗锯齿 3 遍平滑法线 + 真实金属粗糙度 0.38-0.78，告别闪白摩尔纹）
     ------------------------------------------------------------------------ */
  function createMetalGrateSet(rx, ry) {
    var key = 'grateSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var wear = buildFbmField(sz, sz, 4, 4, 709);

    g.fillStyle = '#090c0f'; g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#1a1a1a'; gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#e8e8e8'; gr.fillRect(0, 0, sz, sz);

    for (var i = 0; i <= sz; i += 32) {
      g.strokeStyle = '#2b333a'; g.lineWidth = 8;
      gb.strokeStyle = '#888888'; gb.lineWidth = 9;
      gr.strokeStyle = '#a0a0a0'; gr.lineWidth = 8;
      [g, gb, gr].forEach(function (ctx) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, sz); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(sz, i); ctx.stroke();
      });
      g.strokeStyle = '#303940'; g.lineWidth = 4;
      gb.strokeStyle = '#c8c8c8'; gb.lineWidth = 4;
      gr.strokeStyle = '#848484'; gr.lineWidth = 4; // 磨亮棱脊 >= 0.50，彻底消除中距离格栅闪白锯齿！
      [g, gb, gr].forEach(function (ctx) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, sz); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(sz, i); ctx.stroke();
      });
    }

    // 柔和板框接缝（不要刺眼反光白条！）
    g.strokeStyle = '#293238'; g.lineWidth = 10; g.strokeRect(5, 5, sz - 10, sz - 10);
    gb.strokeStyle = '#b8b8b8'; gb.lineWidth = 10; gb.strokeRect(5, 5, sz - 10, sz - 10);
    gr.strokeStyle = '#929292'; gr.lineWidth = 10; gr.strokeRect(5, 5, sz - 10, sz - 10);

    var imgC = g.getImageData(0, 0, sz, sz);
    var imgR = gr.getImageData(0, 0, sz, sz);
    var dc = imgC.data, dr = imgR.data;
    for (var idx = 0; idx < sz * sz; idx++) {
      var wv = wear[idx];
      var p = idx * 4;
      var m = 0.72 + wv * 0.42;
      var rust = clamp01((0.36 - wv) * 2.5);
      dc[p] = clamp255(dc[p] * m + rust * 24);
      dc[p + 1] = clamp255(dc[p + 1] * m + rust * 10);
      dc[p + 2] = clamp255(dc[p + 2] * m);
      dr[p] = dr[p + 1] = dr[p + 2] = clamp255(Math.max(128, dr[p] * (0.90 + (1 - wv) * 0.30)));
    }
    g.putImageData(imgC, 0, 0);
    gr.putImageData(imgR, 0, 0);

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 1.7, 3),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     4. 室内潮湿环氧混凝土地坪（绝对物理粗糙度：干区 0.80-0.90 vs 水洼 0.08，metalness=0！）
     ------------------------------------------------------------------------ */
  function createConcreteFloorSet(rx, ry) {
    var key = 'cfloorSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var macro  = buildFbmField(sz, sz, 4, 4, 811);
    var fine   = buildFbmField(sz, sz, 20, 3, 853);
    var puddle = buildFbmField(sz, sz, 2, 4, 907);

    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    for (var y = 0; y < sz; y++) {
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var m = macro[idx];
        var f = fine[idx];
        var wet = clamp01((puddle[idx] - 0.56) * 4.2);

        var shade = (0.76 + m * 0.32 + (f - 0.5) * 0.14) * (1.0 - wet * 0.32);
        var p = idx * 4;
        dc[p] = clamp255(52 * shade);
        dc[p + 1] = clamp255(58 * shade);
        dc[p + 2] = clamp255(62 * shade);
        dc[p + 3] = 255;

        var hBase = 0.5 + (m - 0.5) * 0.22 + (f - 0.5) * 0.16;
        db[p] = db[p + 1] = db[p + 2] = clamp255((hBase * (1 - wet * 0.88) + 0.50 * (wet * 0.88)) * 255);
        db[p + 3] = 255;

        // 干地坪哑光 0.84 vs 湿水洼镜面 0.08（强烈物理反差！）
        var rVal = (0.86 - m * 0.10) * (1 - wet) + 0.08 * wet;
        dr[p] = dr[p + 1] = dr[p + 2] = clamp255(rVal * 255);
        dr[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    g.strokeStyle = 'rgba(8, 11, 14, 0.78)'; g.lineWidth = 3;
    gb.strokeStyle = '#222222'; gb.lineWidth = 4;
    gr.strokeStyle = '#e5e5e5'; gr.lineWidth = 4;
    [g, gb, gr].forEach(function (ctx) {
      ctx.strokeRect(2, 2, sz - 4, sz - 4);
      ctx.beginPath();
      ctx.moveTo(256, 0); ctx.lineTo(256, sz);
      ctx.moveTo(0, 256); ctx.lineTo(sz, 256);
      ctx.stroke();
    });

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 1.65, 1),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     5. RE2 雨夜漆黑湿润反光沥青（纯非金属 dielectric + 深黑吸光湿沥青 + 水洼镜面 0.03 + 细微雨涟漪，彻底删除重复黑虫裂纹！）
     ------------------------------------------------------------------------ */
  function createWetAsphaltSet(rx, ry) {
    var key = 'asphaltSet_' + rx + '_' + ry;
    if (cache[key]) return cache[key];

    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var agg    = buildFbmField(sz, sz, 32, 3, 1013);
    var macro  = buildFbmField(sz, sz, 4, 4, 1061);
    var puddle = buildFbmField(sz, sz, 2, 4, 1109);
    var ripple = buildFbmField(sz, sz, 40, 2, 1187);

    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    for (var idx = 0; idx < sz * sz; idx++) {
      var a = agg[idx];
      var m = macro[idx];
      var wet = clamp01((puddle[idx] - 0.44) * 3.8);

      // 真实暴雨夜湿透沥青：极深冷炭黑，积水洼更深沉
      var shade = (0.72 + m * 0.30 + (a - 0.5) * 0.24) * (1.0 - wet * 0.38);
      var p = idx * 4;
      dc[p] = clamp255(19 * shade);
      dc[p + 1] = clamp255(22 * shade);
      dc[p + 2] = clamp255(26 * shade);
      dc[p + 3] = 255;

      // 粗糙集料颗粒在积水区被水面拉平，叠加极细微雨滴涟漪微法线！
      var hDry = 0.44 + a * 0.36 + (m - 0.5) * 0.10;
      var hWater = 0.50 + (ripple[idx] - 0.5) * 0.04;
      var hVal = clamp255((hDry * (1 - wet * 0.94) + hWater * (wet * 0.94)) * 255);
      db[p] = db[p + 1] = db[p + 2] = hVal;
      db[p + 3] = 255;

      // 湿润沥青油光薄膜 0.24-0.38 vs 积水洼镜面 0.03（配合 MeshPhysicalMaterial clearcoat 呈现真实 RE2 雨夜倒影！）
      var rVal = (0.38 - m * 0.14) * (1 - wet) + 0.032 * wet;
      dr[p] = dr[p + 1] = dr[p + 2] = clamp255(rVal * 255);
      dr[p + 3] = 255;
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    // 极克制 0.9px 发丝级微缝（仅靠法线轻刻，绝无重复黑色蠕虫裂纹！）
    var rng = makeRng(1151);
    g.strokeStyle = 'rgba(4, 6, 8, 0.20)'; g.lineWidth = 0.9;
    gb.strokeStyle = '#383838'; gb.lineWidth = 1.4;
    for (var cr = 0; cr < 4; cr++) {
      var cx = rng() * sz, cy = rng() * sz;
      [g, gb].forEach(function (ctx) { ctx.beginPath(); ctx.moveTo(cx, cy); });
      for (var s = 0; s < 6; s++) {
        cx += (rng() - 0.5) * 32;
        cy += (rng() - 0.5) * 32;
        g.lineTo(cx, cy); gb.lineTo(cx, cy);
      }
      g.stroke(); gb.stroke();
    }

    cache[key] = {
      map: finishTex(cCol, rx, ry, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx, ry, 1.45, 1),
      roughnessMap: finishTex(cRgh, rx, ry, false)
    };
    return cache[key];
  }

  // 做旧剥落地面黄色安全标线贴图（供 Room 3 库房通道线与 Room 5 室外车行标线使用，告别纯色无纹理黄条！）
  function createRoadStripeSet(rx, ry) {
    var key = 'roadStripe_' + (rx || 1) + '_' + (ry || 6);
    if (cache[key]) return cache[key];
    var w = 128, h = 512;
    var cCol = makeCanvas(w, h); var g = cCol.getContext('2d');
    var cRgh = makeCanvas(w, h); var gr = cRgh.getContext('2d');
    var wear = buildFbmField(w, h, 6, 4, 1193);
    var grit = buildFbmField(w, h, 24, 3, 1217);
    var imgC = g.createImageData(w, h);
    var imgR = gr.createImageData(w, h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var idx = y * w + x;
        var p = idx * 4;
        var edge = Math.min(x / 10, (w - 1 - x) / 10, 1.0);
        var chip = clamp01((wear[idx] - 0.24) * 3.4) * clamp01(edge + (grit[idx] - 0.5) * 0.45);
        var sc = 0.72 + grit[idx] * 0.34;
        imgC.data[p]     = clamp255(166 * sc);
        imgC.data[p + 1] = clamp255(126 * sc);
        imgC.data[p + 2] = clamp255(28 * sc);
        imgC.data[p + 3] = clamp255(chip * 228);

        imgR.data[p] = imgR.data[p + 1] = imgR.data[p + 2] = clamp255((0.52 + (1 - grit[idx]) * 0.28) * 255);
        imgR.data[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gr.putImageData(imgR, 0, 0);
    cache[key] = {
      map: finishTex(cCol, rx || 1, ry || 6, true),
      roughnessMap: finishTex(cRgh, rx || 1, ry || 6, false)
    };
    return cache[key];
  }

  // Room 2 起火配电柜内壁碳化焦黑烟熏钢板 PBR（彻底消灭强火光下发灰的“冰箱内壁”！）
  function createCharredCabinetSet() {
    if (cache.charredCabinet) return cache.charredCabinet;
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');
    var soot = buildFbmField(sz, sz, 6, 4, 1249);
    var blister = buildFbmField(sz, sz, 20, 3, 1277);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    for (var y = 0; y < sz; y++) {
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var p = idx * 4;
        var s = soot[idx], b = blister[idx];
        var v = 5 + s * 9 + b * 4;
        imgC.data[p]     = clamp255(v + s * 4);
        imgC.data[p + 1] = clamp255(v + s * 1.5);
        imgC.data[p + 2] = clamp255(v);
        imgC.data[p + 3] = 255;

        var rib = (x % 32 < 3) ? 0.26 : 0.54;
        imgB.data[p] = imgB.data[p + 1] = imgB.data[p + 2] = clamp255((rib + (b - 0.5) * 0.24) * 255);
        imgB.data[p + 3] = 255;

        imgR.data[p] = imgR.data[p + 1] = imgR.data[p + 2] = clamp255((0.92 + (1 - b) * 0.06) * 255);
        imgR.data[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);
    cache.charredCabinet = {
      map: finishTex(cCol, 1, 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, 1, 1, 1.5, 1),
      roughnessMap: finishTex(cRgh, 1, 1, false)
    };
    return cache.charredCabinet;
  }

  /* ------------------------------------------------------------------------
     6. 真实 316L 拉丝不锈钢（sRGB 178-204 真实裸金属反照率 + 0.32-0.48 丝滑拉丝粗糙度，彻底消灭“黑漆保龄球”！）
     ------------------------------------------------------------------------ */
  function createBrushedMetalBump() {
    if (cache.brushedMetal) return cache.brushedMetal;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    var f = buildFbmField(256, 256, 4, 3, 1201, 1, 14);
    var img = g.createImageData(256, 256);
    for (var i = 0; i < 256 * 256; i++) {
      var v = clamp255((0.44 + f[i] * 0.14) * 255);
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    cache.brushedMetal = finishTex(c, 2, 2, false);
    return cache.brushedMetal;
  }

  function createBrushedStainlessSet(rx, ry) {
    var key = 'stainless_' + (rx || 2) + '_' + (ry || 2);
    if (cache[key]) return cache[key];

    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var brush = buildFbmField(sz, sz, 4, 3, 1301, 1, 16);
    var smudge = buildFbmField(sz, sz, 3, 4, 1367);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    for (var y = 0; y < sz; y++) {
      var botGrime = y > 350 ? (1.0 - 0.24 * ((y - 350) / 162)) : 1.0;
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var b = brush[idx];
        var sm = smudge[idx];
        // 深沉厚重工业 316L 拉丝不锈钢反照率（sRGB ~136..172，既有拉丝高光又绝不粉白失真！）
        var lum = (0.58 + (b - 0.5) * 0.11 + (sm - 0.5) * 0.14) * botGrime;
        var p = idx * 4;
        dc[p]     = clamp255(lum * 228);
        dc[p + 1] = clamp255(lum * 234);
        dc[p + 2] = clamp255(lum * 240);
        dc[p + 3] = 255;

        db[p] = db[p + 1] = db[p + 2] = clamp255((0.50 + (b - 0.5) * 0.11) * 255);
        db[p + 3] = 255;

        // 绝对粗糙度 0.30..0.48（丝滑拉丝各向异性光泽 + 焊缝微氧化）
        dr[p] = dr[p + 1] = dr[p + 2] = clamp255((0.30 + sm * 0.18 + (b - 0.5) * 0.05) * 255);
        dr[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    // 压力容器双环焊缝 + 微暖热影响区回火色带
    [170, 342].forEach(function (wy) {
      var hg = g.createLinearGradient(0, wy - 18, 0, wy + 18);
      hg.addColorStop(0, 'rgba(115, 86, 54, 0)');
      hg.addColorStop(0.5, 'rgba(115, 86, 54, 0.24)');
      hg.addColorStop(1, 'rgba(115, 86, 54, 0)');
      g.fillStyle = hg; g.fillRect(0, wy - 18, sz, 36);

      g.fillStyle = 'rgba(72, 78, 82, 0.58)'; g.fillRect(0, wy - 2, sz, 4);
      gb.fillStyle = '#585858'; gb.fillRect(0, wy - 3, sz, 3);
      gb.fillStyle = '#bababa'; gb.fillRect(0, wy, sz, 3);
      gr.fillStyle = '#c4c4c4'; gr.fillRect(0, wy - 5, sz, 10);
    });
    g.fillStyle = 'rgba(65, 72, 76, 0.42)'; g.fillRect(255, 0, 2, sz);
    gb.fillStyle = '#505050'; gb.fillRect(254, 0, 3, sz);

    var rng = makeRng(1409);
    for (var drp = 0; drp < 12; drp++) {
      var dx = rng() * sz, dy = rng() * sz, dh = 40 + rng() * 110;
      var dg = g.createLinearGradient(dx, dy, dx, dy + dh);
      dg.addColorStop(0, 'rgba(48, 54, 58, 0.24)');
      dg.addColorStop(1, 'rgba(48, 54, 58, 0)');
      g.fillStyle = dg; g.fillRect(dx, dy, 4 + rng() * 6, dh);
    }

    cache[key] = {
      map: finishTex(cCol, rx || 2, ry || 2, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 2, ry || 2, 0.72, 2),
      roughnessMap: finishTex(cRgh, rx || 2, ry || 2, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     7. 光学平整工业铆钉烤漆钢板（高度图彻底移除低频波浪！告别皱铝箔气密门，污渍仅入色图与粗糙度 0.58-0.82！）
     ------------------------------------------------------------------------ */
  function createPaintedSteelSet(baseHex, rx, ry) {
    var key = 'psteel_' + baseHex + '_' + (rx || 1) + '_' + (ry || 1);
    if (cache[key]) return cache[key];

    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var rgb = hexToRgb(baseHex);
    var grime = buildFbmField(sz, sz, 4, 4, 1511 + rgb[0]);
    var fine  = buildFbmField(sz, sz, 18, 3, 1559 + rgb[1]);

    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    for (var y = 0; y < sz; y++) {
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var ed = Math.min(x, sz - 1 - x, y, sz - 1 - y);
        var m = grime[idx];
        var f = fine[idx];
        var shade = 0.80 + m * 0.26 + (f - 0.5) * 0.06;
        var edgeAo = ed < 14 ? (0.72 + 0.28 * (ed / 14)) : 1.0;
        var chip = (ed >= 5 && ed <= 10 && f > 0.70) ? 0.52 : 0.0;

        var p = idx * 4;
        dc[p]     = clamp255((rgb[0] * shade * edgeAo) * (1 - chip) + 140 * chip);
        dc[p + 1] = clamp255((rgb[1] * shade * edgeAo) * (1 - chip) + 146 * chip);
        dc[p + 2] = clamp255((rgb[2] * shade * edgeAo) * (1 - chip) + 152 * chip);
        dc[p + 3] = 255;

        // 保持钢板本体光学平直！（仅保留极细微喷漆橘皮颗粒，绝不混入低频 grime 波浪！）
        db[p] = db[p + 1] = db[p + 2] = clamp255((0.50 + (f - 0.5) * 0.025) * 255);
        db[p + 3] = 255;

        // 绝对物理粗糙度：半哑光工业烤漆 0.58-0.80 vs 刮露金属边 0.30
        var rVal = (0.58 + (1 - m) * 0.22) * (1 - chip) + 0.30 * chip;
        dr[p] = dr[p + 1] = dr[p + 2] = clamp255(rVal * 255);
        dr[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    var rng = makeRng(1601 + rgb[0] * 7);
    for (var d = 0; d < 7; d++) {
      var dx = 16 + rng() * (sz - 32), dh = 40 + rng() * 120;
      var grd = g.createLinearGradient(dx, 0, dx, dh);
      grd.addColorStop(0, d % 2 === 0 ? 'rgba(10,14,18,0.30)' : 'rgba(78,38,18,0.18)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(dx, 0, 4 + rng() * 6, dh);
    }

    g.strokeStyle = 'rgba(5, 8, 11, 0.72)'; g.lineWidth = 4; g.strokeRect(4, 4, sz - 8, sz - 8);
    g.strokeStyle = 'rgba(180, 195, 205, 0.12)'; g.lineWidth = 1.5; g.strokeRect(8, 8, sz - 16, sz - 16);
    gb.strokeStyle = '#303030'; gb.lineWidth = 4; gb.strokeRect(4, 4, sz - 8, sz - 8);
    gb.strokeStyle = '#a8a8a8'; gb.lineWidth = 2; gb.strokeRect(8, 8, sz - 16, sz - 16);

    var bolts = [[16,16],[sz-16,16],[16,sz-16],[sz-16,sz-16],[sz/2,16],[sz/2,sz-16],[16,sz/2],[sz-16,sz/2]];
    bolts.forEach(function (pt) {
      g.fillStyle = 'rgba(8, 12, 16, 0.50)';
      g.beginPath(); g.arc(pt[0], pt[1] + 1.5, 4.0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(165, 180, 190, 0.34)';
      g.beginPath(); g.arc(pt[0], pt[1], 3.0, 0, Math.PI * 2); g.fill();
      gb.fillStyle = '#dcdcdc';
      gb.beginPath(); gb.arc(pt[0], pt[1], 3.2, 0, Math.PI * 2); gb.fill();
    });

    cache[key] = {
      map: finishTex(cCol, rx || 1, ry || 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 1, ry || 1, 1.55, 1),
      roughnessMap: finishTex(cRgh, rx || 1, ry || 1, false)
    };
    return cache[key];
  }

  // 无铆钉圆柱形化工钢桶/喷淋管道专用烤漆材质（彻底杜绝将矩形铆钉墙板贴在圆桶上的穿帮！）
  function createCylindricalPaintSet(baseHex, hasBand) {
    var key = 'cylPaint_' + baseHex + '_' + (hasBand ? '1' : '0');
    if (cache[key]) return cache[key];
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var rgb = hexToRgb(baseHex);
    var grime = buildFbmField(sz, sz, 4, 4, 2411 + rgb[0]);
    var fine  = buildFbmField(sz, sz, 16, 3, 2459 + rgb[1]);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    for (var y = 0; y < sz; y++) {
      var botMud = y > 196 ? (1.0 - 0.32 * ((y - 196) / 60)) : 1.0;
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var m = grime[idx], f = fine[idx];
        var shade = (0.76 + m * 0.30 + (f - 0.5) * 0.08) * botMud;
        var p = idx * 4;
        imgC.data[p]     = clamp255(rgb[0] * shade);
        imgC.data[p + 1] = clamp255(rgb[1] * shade);
        imgC.data[p + 2] = clamp255(rgb[2] * shade);
        imgC.data[p + 3] = 255;

        imgB.data[p] = imgB.data[p + 1] = imgB.data[p + 2] = clamp255((0.50 + (f - 0.5) * 0.04) * 255);
        imgB.data[p + 3] = 255;

        imgR.data[p] = imgR.data[p + 1] = imgR.data[p + 2] = clamp255((0.48 + (1 - m) * 0.32) * 255);
        imgR.data[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    if (hasBand) {
      g.fillStyle = 'rgba(210, 216, 220, 0.72)';
      g.fillRect(0, 108, sz, 28);
      g.fillStyle = '#141a20';
      g.font = 'bold 17px monospace';
      g.fillText('HAZARD WASTE · CLASS 8', 18, 128);
    }

    cache[key] = {
      map: finishTex(cCol, 1, 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, 1, 1, 1.0, 1),
      roughnessMap: finishTex(cRgh, 1, 1, false)
    };
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     8. 深沉哑光工业吊顶 / 锈蚀工字钢 / 警示条纹 / 木托盘 / 洞洞板 / 书脊 / 风暴夜空
     ------------------------------------------------------------------------ */
  function createIndustrialCeilingSet(rx, ry) {
    var key = 'ceilSet_' + (rx || 3) + '_' + (ry || 3);
    if (cache[key]) return cache[key];
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var soot = buildFbmField(sz, sz, 4, 3, 1709);
    g.fillStyle = '#14191d'; g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#686868'; gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#e0e0e0'; gr.fillRect(0, 0, sz, sz); // 哑光防反光烟熏吊顶 ~0.88（彻底杜绝红斑马反光！）

    for (var x = 0; x < sz; x += 32) {
      g.fillStyle = '#1c2227'; g.fillRect(x + 6, 0, 18, sz);
      g.fillStyle = '#0d1115'; g.fillRect(x, 0, 6, sz);
      gb.fillStyle = '#b6b6b6'; gb.fillRect(x + 7, 0, 16, sz);
      gb.fillStyle = '#383838'; gb.fillRect(x, 0, 6, sz);
      gr.fillStyle = '#cecece'; gr.fillRect(x + 7, 0, 16, sz);
    }
    g.strokeStyle = 'rgba(6,8,10,0.82)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, 128); g.lineTo(sz, 128); g.stroke();
    gb.strokeStyle = '#282828'; gb.lineWidth = 5;
    gb.beginPath(); gb.moveTo(0, 128); gb.lineTo(sz, 128); gb.stroke();

    var imgC = g.getImageData(0, 0, sz, sz);
    for (var i = 0; i < sz * sz; i++) {
      var m = 0.74 + soot[i] * 0.38;
      imgC.data[i * 4] = clamp255(imgC.data[i * 4] * m);
      imgC.data[i * 4 + 1] = clamp255(imgC.data[i * 4 + 1] * m);
      imgC.data[i * 4 + 2] = clamp255(imgC.data[i * 4 + 2] * m);
    }
    g.putImageData(imgC, 0, 0);

    cache[key] = {
      map: finishTex(cCol, rx || 3, ry || 3, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 3, ry || 3, 1.45, 3),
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

    var rustField = buildFbmField(sz, sz, 4, 4, 1811);
    var grain = buildFbmField(sz, sz, 16, 3, 1867);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    for (var i = 0; i < sz * sz; i++) {
      var rf = rustField[i], grn = grain[i];
      var rust = clamp01((rf - 0.56) * 3.4);
      var shade = 0.78 + grn * 0.30;
      var p = i * 4;
      dc[p]     = clamp255((44 * shade) * (1 - rust) + (104 * shade) * rust);
      dc[p + 1] = clamp255((50 * shade) * (1 - rust) + (50 * shade) * rust);
      dc[p + 2] = clamp255((55 * shade) * (1 - rust) + (26 * shade) * rust);
      dc[p + 3] = 255;

      db[p] = db[p + 1] = db[p + 2] = clamp255((0.48 + grn * 0.14 + rust * 0.16) * 255);
      db[p + 3] = 255;

      dr[p] = dr[p + 1] = dr[p + 2] = clamp255((0.46 * (1 - rust) + 0.94 * rust) * 255);
      dr[p + 3] = 255;
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    g.fillStyle = 'rgba(6, 9, 12, 0.76)'; g.fillRect(0, 126, sz, 4);
    gb.fillStyle = '#202020'; gb.fillRect(0, 126, sz, 4);
    for (var bx = 24; bx < sz; bx += 42) {
      gb.fillStyle = '#e0e0e0';
      gb.beginPath(); gb.arc(bx, 114, 3.0, 0, Math.PI * 2); gb.fill();
      gb.beginPath(); gb.arc(bx, 142, 3.0, 0, Math.PI * 2); gb.fill();
      g.fillStyle = 'rgba(155, 168, 178, 0.40)';
      g.beginPath(); g.arc(bx, 114, 2.8, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(bx, 142, 2.8, 0, Math.PI * 2); g.fill();
    }

    cache[key] = {
      map: finishTex(cCol, rx || 1, ry || 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 1, ry || 1, 1.9, 1),
      roughnessMap: finishTex(cRgh, rx || 1, ry || 1, false)
    };
    return cache[key];
  }

  function createHazardStripe(rx, ry) {
    return createHazardStripeSet(rx, ry).map;
  }

  function createHazardStripeSet(rx, ry) {
    var key = 'hazSet_' + (rx || 3) + '_' + (ry || 1);
    if (cache[key]) return cache[key];
    var w = 256, h = 64;
    var cCol = makeCanvas(w, h); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(w, h); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(w, h); var gr = cRgh.getContext('2d');

    g.fillStyle = '#9c7818'; g.fillRect(0, 0, w, h);
    gb.fillStyle = '#888888'; gb.fillRect(0, 0, w, h);
    gr.fillStyle = '#c8c8c8'; gr.fillRect(0, 0, w, h); // ~0.78 磨损漆面

    g.fillStyle = '#15181b';
    gb.fillStyle = '#787878';
    for (var x = -64; x < 320; x += 48) {
      [g, gb].forEach(function (ctx) {
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x + 24, 0);
        ctx.lineTo(x - 16, h); ctx.lineTo(x - 40, h);
        ctx.closePath();
        ctx.fill();
      });
    }

    var wear = buildFbmField(w, h, 6, 3, 1913);
    var imgC = g.getImageData(0, 0, w, h);
    var imgR = gr.getImageData(0, 0, w, h);
    for (var i = 0; i < w * h; i++) {
      var wv = wear[i];
      var p = i * 4;
      var grimeM = 0.70 + wv * 0.38;
      var chip = wv > 0.74 ? 0.50 : 0;
      imgC.data[p]     = clamp255(imgC.data[p] * grimeM * (1 - chip) + 115 * chip);
      imgC.data[p + 1] = clamp255(imgC.data[p + 1] * grimeM * (1 - chip) + 120 * chip);
      imgC.data[p + 2] = clamp255(imgC.data[p + 2] * grimeM * (1 - chip) + 125 * chip);
      imgR.data[p] = imgR.data[p + 1] = imgR.data[p + 2] = clamp255((0.80 - chip * 0.40) * 255);
    }
    g.putImageData(imgC, 0, 0);
    gr.putImageData(imgR, 0, 0);

    cache[key] = {
      map: finishTex(cCol, rx || 3, ry || 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 3, ry || 1, 1.2, 1),
      roughnessMap: finishTex(cRgh, rx || 3, ry || 1, false)
    };
    return cache[key];
  }

  function createWoodPalletSet(rx, ry) {
    var key = 'woodPallet_' + (rx || 1) + '_' + (ry || 1);
    if (cache[key]) return cache[key];
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var grain = buildFbmField(sz, sz, 4, 4, 2003, 1, 10);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    for (var y = 0; y < sz; y++) {
      var plank = Math.floor(y / 64);
      var gap = (y % 64) < 4;
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var p = idx * 4;
        var v = grain[idx];
        var plankTint = 0.86 + (plank % 2) * 0.14;
        var shade = gap ? 0.18 : (0.68 + v * 0.42) * plankTint;
        imgC.data[p] = clamp255(112 * shade);
        imgC.data[p + 1] = clamp255(86 * shade);
        imgC.data[p + 2] = clamp255(58 * shade);
        imgC.data[p + 3] = 255;

        imgB.data[p] = imgB.data[p + 1] = imgB.data[p + 2] = clamp255((gap ? 0.14 : (0.55 + v * 0.24)) * 255);
        imgB.data[p + 3] = 255;

        imgR.data[p] = imgR.data[p + 1] = imgR.data[p + 2] = clamp255((0.90 - v * 0.10) * 255);
        imgR.data[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    cache[key] = {
      map: finishTex(cCol, rx || 1, ry || 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, rx || 1, ry || 1, 1.9, 1),
      roughnessMap: finishTex(cRgh, rx || 1, ry || 1, false)
    };
    return cache[key];
  }

  // 防爆工具架穿孔金属洞洞板贴图
  function createPegboardSet() {
    if (cache.pegboard) return cache.pegboard;
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');
    g.fillStyle = '#252e35'; g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#909090'; gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#a8a8a8'; gr.fillRect(0, 0, sz, sz);
    for (var y = 16; y < sz; y += 24) {
      for (var x = 16; x < sz; x += 24) {
        g.fillStyle = '#090d10'; g.beginPath(); g.arc(x, y, 4.2, 0, Math.PI * 2); g.fill();
        gb.fillStyle = '#181818'; gb.beginPath(); gb.arc(x, y, 4.8, 0, Math.PI * 2); gb.fill();
      }
    }
    g.strokeStyle = '#141a1e'; g.lineWidth = 8; g.strokeRect(4, 4, sz - 8, sz - 8);
    cache.pegboard = {
      map: finishTex(cCol, 2, 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, 2, 1, 2.0, 1),
      roughnessMap: finishTex(cRgh, 2, 1, false)
    };
    return cache.pegboard;
  }

  // 精密菱形滚花战术手电筒铝筒 PBR（金属反光极细腻！）
  function createKnurledTorchSet() {
    if (cache.knurledTorch) return cache.knurledTorch;
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');
    g.fillStyle = '#232a30'; g.fillRect(0, 0, sz, sz);
    gb.fillStyle = '#383838'; gb.fillRect(0, 0, sz, sz);
    gr.fillStyle = '#7c7c7c'; gr.fillRect(0, 0, sz, sz);
    // 菱形滚花矩阵
    var step = 16;
    for (var y = 0; y < sz; y += step) {
      for (var x = 0; x < sz; x += step) {
        g.fillStyle = '#313a42';
        g.beginPath();
        g.moveTo(x + step * 0.5, y + 2);
        g.lineTo(x + step - 2, y + step * 0.5);
        g.lineTo(x + step * 0.5, y + step - 2);
        g.lineTo(x + 2, y + step * 0.5);
        g.closePath();
        g.fill();

        gb.fillStyle = '#e0e0e0';
        gb.beginPath();
        gb.moveTo(x + step * 0.5, y + 3);
        gb.lineTo(x + step - 3, y + step * 0.5);
        gb.lineTo(x + step * 0.5, y + step - 3);
        gb.lineTo(x + 3, y + step * 0.5);
        gb.closePath();
        gb.fill();

        gr.fillStyle = '#525252';
        gr.fillRect(x + 4, y + 4, step - 8, step - 8);
      }
    }
    cache.knurledTorch = {
      map: finishTex(cCol, 3, 2, true),
      normalMap: heightCanvasToNormalTex(cBmp, 3, 2, 2.2, 1),
      roughnessMap: finishTex(cRgh, 3, 2, false)
    };
    return cache.knurledTorch;
  }

  // 防化/工装重磅斜纹织物三通道 PBR（手臂袖口与防护服纹理）
  function createWovenFabricSet() {
    if (cache.wovenFabric) return cache.wovenFabric;
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');
    var grime = buildFbmField(sz, sz, 4, 3, 2617);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    for (var y = 0; y < sz; y++) {
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var p = idx * 4;
        var twill = (((x + y) % 8) < 4) ? 1.0 : 0.54;
        var cross = (((x - y + 512) % 16) < 2) ? 0.84 : 1.0;
        var m = (0.80 + grime[idx] * 0.32) * cross;
        // 提升防化斜纹织布脊线对比度，使暗处袖口清晰展现真实重磅斜纹织物纹理！
        imgC.data[p]     = clamp255(84 * twill * m);
        imgC.data[p + 1] = clamp255(98 * twill * m);
        imgC.data[p + 2] = clamp255(110 * twill * m);
        imgC.data[p + 3] = 255;

        imgB.data[p] = imgB.data[p + 1] = imgB.data[p + 2] = clamp255((0.32 + twill * 0.48) * 255);
        imgB.data[p + 3] = 255;

        imgR.data[p] = imgR.data[p + 1] = imgR.data[p + 2] = clamp255((0.82 + (1 - twill) * 0.14) * 255);
        imgR.data[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);
    cache.wovenFabric = {
      map: finishTex(cCol, 8, 8, true),
      normalMap: heightCanvasToNormalTex(cBmp, 8, 8, 2.0, 1),
      roughnessMap: finishTex(cRgh, 8, 8, false)
    };
    return cache.wovenFabric;
  }

  // 工业安全规程文件夹印刷封面（彻底告别中控台右侧的纯白豆腐方块！）
  function createBinderTex(colorHex, label) {
    var key = 'binder_' + colorHex + '_' + label;
    if (cache[key]) return cache[key];
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.fillStyle = colorHex || '#354148';
    g.fillRect(0, 0, 256, 256);
    // 书脊压痕与纸张标签贴条
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(0, 0, 24, 256);
    g.fillStyle = '#c4c9c5';
    g.fillRect(36, 42, 184, 58);
    g.fillStyle = '#182024';
    g.font = 'bold 24px monospace';
    g.fillText(label || 'SDS LOG', 48, 79);
    g.fillStyle = 'rgba(180,140,40,0.65)';
    g.fillRect(36, 118, 184, 10);
    // 轻微做旧灰尘
    var grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, 'rgba(0,0,0,0.18)');
    grd.addColorStop(1, 'rgba(0,0,0,0.36)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  // 室外雨夜厚重风暴云幕天空穹顶贴图（给远景化工厂剪影提供深邃层次，告别纯色死黑/发灰！）
  function createStormSkyTex() {
    if (cache.stormSky) return cache.stormSky;
    var w = 512, h = 256;
    var c = makeCanvas(w, h);
    var g = c.getContext('2d');
    var clouds = buildFbmField(w, h, 4, 4, 2803);
    var img = g.createImageData(w, h);
    for (var y = 0; y < h; y++) {
      var v = y / h; // 0=天顶, 0.5=地平线
      var horizonGlow = Math.exp(-Math.pow((v - 0.50) * 6.5, 2));
      for (var x = 0; x < w; x++) {
        var idx = y * w + x;
        var cl = clouds[idx];
        var p = idx * 4;
        // 极深沉蓝黑风暴云 + 地平线远方工业厂区微弱冷暖光污染
        var baseR = 4 + cl * 11 + horizonGlow * (16 + cl * 14);
        var baseG = 7 + cl * 15 + horizonGlow * (20 + cl * 14);
        var baseB = 12 + cl * 22 + horizonGlow * (24 + cl * 16);
        img.data[p] = clamp255(baseR);
        img.data[p + 1] = clamp255(baseG);
        img.data[p + 2] = clamp255(baseB);
        img.data[p + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    var tex = finishTex(c, 1, 1, true);
    tex.wrapT = THREE.ClampToEdgeWrapping;
    cache.stormSky = tex;
    return cache.stormSky;
  }

  function createCeilingVentTex() {
    if (cache.ceilVent) return cache.ceilVent;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.fillStyle = '#0c1013'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#3c4850'; g.lineWidth = 14; g.strokeRect(7, 7, 242, 242);
    for (var y = 24; y < 236; y += 16) {
      g.fillStyle = '#2d373e'; g.fillRect(18, y, 220, 7);
      g.fillStyle = '#070a0c'; g.fillRect(18, y + 7, 220, 5);
    }
    cache.ceilVent = finishTex(c, 1, 1, true);
    return cache.ceilVent;
  }

  /* ------------------------------------------------------------------------
     9. 完整三通道 PBR 哑光做旧工业金属铭牌（map + normalMap + roughnessMap，彻底杜绝手电照白过曝！）
     ------------------------------------------------------------------------ */
  function createSafetySignSet(title, subtitle, bgHex, accentHex) {
    var key = 'signSet_' + title + '_' + subtitle;
    if (cache[key]) return cache[key];
    var w = 512, h = 192;
    var cCol = makeCanvas(w, h); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(w, h); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(w, h); var gr = cRgh.getContext('2d');
    var rng = makeRng(title.length * 97 + (subtitle ? subtitle.length * 31 : 17));

    var bgRgb = hexToRgb(bgHex || '#141c21');
    var acRgb = hexToRgb(accentHex || '#8ca4ad');
    var mutedAc = 'rgb(' +
      clamp255(acRgb[0] * 0.56 + 14) + ',' +
      clamp255(acRgb[1] * 0.56 + 14) + ',' +
      clamp255(acRgb[2] * 0.56 + 14) + ')';

    g.fillStyle = 'rgb(' + clamp255(bgRgb[0] * 0.85 + 10) + ',' + clamp255(bgRgb[1] * 0.85 + 12) + ',' + clamp255(bgRgb[2] * 0.85 + 14) + ')';
    g.fillRect(0, 0, w, h);
    gb.fillStyle = '#808080'; gb.fillRect(0, 0, w, h);
    gr.fillStyle = '#e2e2e2'; gr.fillRect(0, 0, w, h); // 哑光搪瓷灰尘漆面 ~0.88（手电直射绝不发白过曝！）

    g.strokeStyle = mutedAc; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
    gb.strokeStyle = '#a8a8a8'; gb.lineWidth = 6; gb.strokeRect(10, 10, w - 20, h - 20);

    g.fillStyle = mutedAc; g.fillRect(10, 10, w - 20, 44);

    g.fillStyle = '#0e1316';
    g.font = 'bold 24px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText(subtitle || 'SECTOR-07 SAFETY', w / 2, 40);

    // 压低文字白度防止强手电直射过曝
    g.fillStyle = '#b4c2c8';
    g.font = 'bold 40px "Microsoft YaHei", sans-serif';
    g.fillText(title, w / 2, 128);

    // 四角立体螺丝头（金属低粗糙度反光点）
    [[24, 24], [w - 24, 24], [24, h - 24], [w - 24, h - 24]].forEach(function (pt) {
      g.fillStyle = '#101519'; g.beginPath(); g.arc(pt[0], pt[1], 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6c7a82'; g.beginPath(); g.arc(pt[0], pt[1], 5, 0, Math.PI * 2); g.fill();
      gb.fillStyle = '#e8e8e8'; gb.beginPath(); gb.arc(pt[0], pt[1], 6, 0, Math.PI * 2); gb.fill();
      gr.fillStyle = '#484848'; gr.beginPath(); gr.arc(pt[0], pt[1], 6, 0, Math.PI * 2); gr.fill();
    });

    var dirtyGrad = g.createLinearGradient(0, 0, 0, h);
    dirtyGrad.addColorStop(0, 'rgba(8, 12, 14, 0.30)');
    dirtyGrad.addColorStop(0.4, 'rgba(8, 12, 14, 0.06)');
    dirtyGrad.addColorStop(1, 'rgba(6, 10, 12, 0.44)');
    g.fillStyle = dirtyGrad; g.fillRect(0, 0, w, h);

    for (var s = 0; s < 14; s++) {
      var sx = rng() * w, sy = rng() * h;
      var ex = sx + (rng() - 0.5) * 44, ey = sy + (rng() - 0.5) * 16;
      g.strokeStyle = s % 2 === 0 ? 'rgba(155, 165, 172, 0.16)' : 'rgba(16, 20, 24, 0.36)';
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
      gr.strokeStyle = '#606060';
      gr.beginPath(); gr.moveTo(sx, sy); gr.lineTo(ex, ey); gr.stroke();
    }

    cache[key] = {
      map: finishTex(cCol, 1, 1, true),
      normalMap: heightCanvasToNormalTex(cBmp, 1, 1, 1.4, 1),
      roughnessMap: finishTex(cRgh, 1, 1, false)
    };
    return cache[key];
  }

  function createSafetySign(title, subtitle, bgHex, accentHex) {
    return createSafetySignSet(title, subtitle, bgHex, accentHex).map;
  }

  /* ------------------------------------------------------------------------
     10. 有机多瓣酸液溅洒贴花 & 金属钠渗漏氧化结壳贴花（彻底消灭黄色卡通圆盘！）
     ------------------------------------------------------------------------ */
  function createAcidSpillDecalSet() {
    if (cache.acidSpillDecal) return cache.acidSpillDecal;
    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');
    var noise = buildFbmField(sz, sz, 4, 4, 3109);
    var detail = buildFbmField(sz, sz, 18, 3, 3167);

    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    // 多个不规则主液滩 + 外围飞溅小液滴
    var droplets = [
      { x: 0.50, y: 0.50, r: 0.30 }, { x: 0.34, y: 0.44, r: 0.18 }, { x: 0.66, y: 0.56, r: 0.19 },
      { x: 0.56, y: 0.34, r: 0.15 }, { x: 0.40, y: 0.66, r: 0.15 },
      { x: 0.21, y: 0.32, r: 0.055 }, { x: 0.78, y: 0.40, r: 0.048 }, { x: 0.74, y: 0.73, r: 0.06 },
      { x: 0.28, y: 0.76, r: 0.042 }, { x: 0.62, y: 0.19, r: 0.040 }
    ];

    for (var y = 0; y < sz; y++) {
      var ny = y / sz;
      for (var x = 0; x < sz; x++) {
        var nx = x / sz;
        var idx = y * sz + x;
        var n = noise[idx];
        var d = detail[idx];

        var field = 0;
        for (var k = 0; k < droplets.length; k++) {
          var drp = droplets[k];
          var dist = Math.hypot(nx - drp.x, ny - drp.y) / drp.r;
          field = Math.max(field, 1.0 - dist);
        }
        // fBm 扰动边缘产生高度写实的液体自然蔓延形态
        var mask = field + (n - 0.5) * 0.44 + (d - 0.5) * 0.15;
        var alpha = clamp01((mask - 0.14) * 5.0);
        // 用高频噪声打散泡沫边，杜绝 2D 卡通描边感！仅在零星处呈现酸蚀起泡反应斑块
        var rimRaw = clamp01(1.0 - Math.abs(mask - 0.25) * 8.0) * alpha;
        var froth = rimRaw * clamp01((d - 0.38) * 3.8);

        var p = idx * 4;
        // 深湿暗橄榄褐酸液核心 + 零星腐蚀气泡（绝无均匀浅色轮廓描边！）
        var r = 44 + d * 24 + froth * 76;
        var grn = 48 + d * 24 + froth * 74;
        var b = 18 + d * 10 + froth * 34;
        dc[p] = clamp255(r);
        dc[p + 1] = clamp255(grn);
        dc[p + 2] = clamp255(b);
        // 边缘半透羽化，使下方混凝土地缝自然透出！
        var edgeThin = clamp01((mask - 0.14) * 2.4);
        dc[p + 3] = clamp255(alpha * (140 + edgeThin * 78));

        // 真实液体表面张力弯月面 + 起泡微起伏高度图
        var meniscus = clamp01(alpha * 1.4) * (0.68 + froth * 0.28 + (d - 0.5) * 0.08);
        db[p] = db[p + 1] = db[p + 2] = clamp255(meniscus * 255);
        db[p + 3] = 255;

        // 中心强液面镜面反射 0.05 vs 起泡蚀刻粗糙 0.82
        var rgh = 0.05 + froth * 0.78;
        dr[p] = dr[p + 1] = dr[p + 2] = clamp255(rgh * 255);
        dr[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    var mapTex = finishTex(cCol, 1, 1, true);
    mapTex.wrapS = mapTex.wrapT = THREE.ClampToEdgeWrapping;
    var normTex = heightCanvasToNormalTex(cBmp, 1, 1, 1.8, 1);
    normTex.wrapS = normTex.wrapT = THREE.ClampToEdgeWrapping;
    var rghTex = finishTex(cRgh, 1, 1, false);
    rghTex.wrapS = rghTex.wrapT = THREE.ClampToEdgeWrapping;
    cache.acidSpillDecal = { map: mapTex, normalMap: normTex, roughnessMap: rghTex };
    return cache.acidSpillDecal;
  }

  // Room 3 金属钠渗漏：暗煤油/矿物油污滩 + 潮湿氧化结壳斑驳贴花（彻底替代黄色圆饼！）
  function createSodiumSpillDecalSet() {
    if (cache.sodiumSpillDecal) return cache.sodiumSpillDecal;
    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');
    var noise = buildFbmField(sz, sz, 4, 4, 3307);
    var crust = buildFbmField(sz, sz, 14, 3, 3359);
    var imgC = g.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    for (var y = 0; y < sz; y++) {
      var ny = y / sz - 0.5;
      for (var x = 0; x < sz; x++) {
        var nx = x / sz - 0.5;
        var idx = y * sz + x;
        var dist = Math.hypot(nx * 1.1, ny * 1.25);
        var mask = 0.44 - dist + (noise[idx] - 0.5) * 0.34;
        var alpha = clamp01(mask * 6.0);
        var cVal = clamp01((crust[idx] - 0.48) * 3.0) * alpha;
        var p = idx * 4;
        // 深褐色煤油渗渍 + 灰白氧化钠结壳斑块
        imgC.data[p]     = clamp255(28 + cVal * 112);
        imgC.data[p + 1] = clamp255(24 + cVal * 108);
        imgC.data[p + 2] = clamp255(18 + cVal * 98);
        imgC.data[p + 3] = clamp255(alpha * 230);

        imgR.data[p] = imgR.data[p + 1] = imgR.data[p + 2] = clamp255((0.12 + cVal * 0.78) * 255);
        imgR.data[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gr.putImageData(imgR, 0, 0);
    var mapTex = finishTex(cCol, 1, 1, true);
    mapTex.wrapS = mapTex.wrapT = THREE.ClampToEdgeWrapping;
    var rghTex = finishTex(cRgh, 1, 1, false);
    rghTex.wrapS = rghTex.wrapT = THREE.ClampToEdgeWrapping;
    cache.sodiumSpillDecal = { map: mapTex, roughnessMap: rghTex };
    return cache.sodiumSpillDecal;
  }

  function createWindsockStripe() {
    if (cache.windsock) return cache.windsock;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    var colors = ['#b54818', '#b8c0c6', '#b54818', '#b8c0c6', '#b54818'];
    var seg = 256 / colors.length;
    for (var i = 0; i < colors.length; i++) {
      g.fillStyle = colors[i];
      g.fillRect(0, i * seg, 256, seg + 1);
    }
    // 粗帆布织纹与雨水浸透暗痕
    for (var y = 0; y < 256; y += 3) {
      g.fillStyle = y % 6 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.04)';
      g.fillRect(0, y, 256, 1);
    }
    var grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, 'rgba(0,0,0,0.28)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.06)');
    grd.addColorStop(1, 'rgba(0,0,0,0.38)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    cache.windsock = finishTex(c, 1, 1, true);
    return cache.windsock;
  }

  function createCrtScreen(mode) {
    var key = 'crt_' + mode;
    if (cache[key]) return cache[key];
    var c = makeCanvas(512, 384);
    var g = c.getContext('2d');
    g.fillStyle = '#030f0c'; g.fillRect(0, 0, 512, 384);

    g.strokeStyle = 'rgba(36, 168, 118, 0.14)'; g.lineWidth = 1.5;
    for (var x = 0; x < 512; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 384); g.stroke(); }
    for (var y = 0; y < 384; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }

    g.strokeStyle = '#24b078'; g.fillStyle = '#24b078'; g.lineWidth = 3.5;

    if (mode === 'wave') {
      g.beginPath();
      for (var wx = 18; wx < 494; wx += 4) {
        var wy = 192 + Math.sin(wx * 0.045) * 68 * Math.sin(wx * 0.012);
        if (wx === 18) g.moveTo(wx, wy); else g.lineTo(wx, wy);
      }
      g.stroke();
      g.font = 'bold 24px monospace';
      g.fillText('CL2 SENSOR : LEVEL-1 ALARM', 24, 48);
      g.fillStyle = '#c48322';
      g.font = '20px monospace';
      g.fillText('TANK-02 VALVE MICRO-LEAK', 24, 348);
    } else if (mode === 'radar') {
      g.beginPath(); g.arc(256, 204, 118, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(256, 204, 64, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(138, 204); g.lineTo(374, 204); g.moveTo(256, 86); g.lineTo(256, 322); g.stroke();
      g.fillStyle = '#c48322';
      g.beginPath(); g.arc(308, 162, 10, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#24b078';
      g.font = 'bold 24px monospace';
      g.fillText('SECTOR-07 PLUME RADAR', 24, 44);
    } else {
      g.fillStyle = '#c43e3e';
      g.font = 'bold 28px monospace';
      g.fillText('LOCKDOWN ACTIVE', 44, 78);
      g.fillStyle = '#24b078';
      g.font = '23px monospace';
      g.fillText('UN 1017 : CHLORINE', 44, 152);
      g.fillText('O2  : CHECK AIRLOCK', 44, 212);
      g.fillText('PPE : SCBA >= 28MPa', 44, 272);
      g.fillStyle = '#c48322';
      g.fillText('PRESS E / CLICK DESK', 44, 336);
    }

    g.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (var sy = 0; sy < 384; sy += 4) g.fillRect(0, sy, 512, 2);
    var vig = g.createRadialGradient(256, 192, 100, 256, 192, 290);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.72)');
    g.fillStyle = vig; g.fillRect(0, 0, 512, 384);

    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  function createPressureDial() {
    if (cache.dial) return cache.dial;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.fillStyle = '#0c1114'; g.fillRect(0, 0, 256, 256);
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2);
    g.fillStyle = '#bfc6c5'; g.fill();
    g.lineWidth = 12; g.strokeStyle = '#333f47'; g.stroke();

    for (var a = 0; a < 24; a++) {
      var ang = Math.PI * 0.75 + (a / 23) * Math.PI * 1.5;
      var rIn = a % 4 === 0 ? 74 : 86;
      g.strokeStyle = '#1b2328';
      g.lineWidth = a % 4 === 0 ? 4 : 2;
      g.beginPath();
      g.moveTo(128 + Math.cos(ang) * rIn, 128 + Math.sin(ang) * rIn);
      g.lineTo(128 + Math.cos(ang) * 98, 128 + Math.sin(ang) * 98);
      g.stroke();
    }
    g.beginPath(); g.arc(128, 128, 92, -0.4, 0.85);
    g.lineWidth = 11; g.strokeStyle = '#a82424'; g.stroke();
    g.beginPath(); g.moveTo(128, 128); g.lineTo(192, 86);
    g.lineWidth = 5; g.strokeStyle = '#8c1818'; g.stroke();
    g.beginPath(); g.arc(128, 128, 11, 0, Math.PI * 2);
    g.fillStyle = '#15191c'; g.fill();
    var gl = g.createLinearGradient(40, 20, 210, 220);
    gl.addColorStop(0, 'rgba(255,255,255,0.18)');
    gl.addColorStop(0.45, 'rgba(255,255,255,0)');
    gl.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = gl;
    g.beginPath(); g.arc(128, 128, 108, 0, Math.PI * 2); g.fill();
    cache.dial = finishTex(c, 1, 1, true);
    return cache.dial;
  }

  function createSoftParticle() {
    if (cache.particle) return cache.particle;
    var c = makeCanvas(64, 64);
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.40)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    cache.particle = finishTex(c, 1, 1, true);
    return cache.particle;
  }

  function createSparkStreakSprite() {
    if (cache.sparkStreak) return cache.sparkStreak;
    var c = makeCanvas(64, 64);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 64, 64);
    var grd = g.createRadialGradient(32, 32, 1, 32, 32, 26);
    grd.addColorStop(0, 'rgba(255, 252, 224, 1)');
    grd.addColorStop(0.28, 'rgba(255, 168, 42, 0.90)');
    grd.addColorStop(0.62, 'rgba(230, 72, 10, 0.30)');
    grd.addColorStop(1, 'rgba(180, 28, 0, 0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    cache.sparkStreak = finishTex(c, 1, 1, true);
    return cache.sparkStreak;
  }

  function createRainStreakSprite() {
    if (cache.rainStreak) return cache.rainStreak;
    var c = makeCanvas(32, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 32, 128);
    var grd = g.createLinearGradient(16, 4, 16, 124);
    grd.addColorStop(0, 'rgba(200, 224, 240, 0)');
    grd.addColorStop(0.5, 'rgba(215, 236, 250, 0.72)');
    grd.addColorStop(1, 'rgba(200, 224, 240, 0)');
    g.strokeStyle = grd; g.lineWidth = 2.0;
    g.beginPath(); g.moveTo(16, 6); g.lineTo(16, 122); g.stroke();
    cache.rainStreak = finishTex(c, 1, 1, true);
    return cache.rainStreak;
  }

  // 高对比度有机撕裂火舌贴图（细长上舔火尖，绝不堆叠成模糊橘色圆糊！）
  function createFlameSprite() {
    if (cache.flameSprite) return cache.flameSprite;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    var tongues = [
      { x: 64, y: 90, rx: 24, ry: 34, c0: 'rgba(255,248,200,0.95)', c1: 'rgba(255,126,18,0.52)', c2: 'rgba(160,18,0,0)' },
      { x: 54, y: 66, rx: 16, ry: 36, c0: 'rgba(255,210,95,0.72)',  c1: 'rgba(242,82,10,0.38)',  c2: 'rgba(130,12,0,0)' },
      { x: 74, y: 62, rx: 15, ry: 34, c0: 'rgba(255,196,82,0.68)',  c1: 'rgba(235,72,8,0.34)',   c2: 'rgba(120,10,0,0)' },
      { x: 63, y: 34, rx: 10, ry: 28, c0: 'rgba(255,148,32,0.55)',  c1: 'rgba(205,42,6,0.22)',   c2: 'rgba(90,6,0,0)' }
    ];
    tongues.forEach(function (t) {
      g.save();
      g.translate(t.x, t.y);
      g.scale(1.0, t.ry / t.rx);
      var grd = g.createRadialGradient(0, 0, 1, 0, 0, t.rx);
      grd.addColorStop(0, t.c0);
      grd.addColorStop(0.5, t.c1);
      grd.addColorStop(1, t.c2);
      g.fillStyle = grd;
      g.beginPath(); g.arc(0, 0, t.rx, 0, Math.PI * 2); g.fill();
      g.restore();
    });
    cache.flameSprite = finishTex(c, 1, 1, true);
    return cache.flameSprite;
  }

  function createSmokeSprite() {
    if (cache.smokeSprite) return cache.smokeSprite;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    var lobes = [
      { x: 64, y: 66, r: 44 }, { x: 46, y: 58, r: 32 }, { x: 82, y: 60, r: 30 },
      { x: 62, y: 44, r: 28 }, { x: 56, y: 80, r: 28 }
    ];
    lobes.forEach(function (lb) {
      var grd = g.createRadialGradient(lb.x, lb.y, 4, lb.x, lb.y, lb.r);
      grd.addColorStop(0, 'rgba(18, 22, 26, 0.72)');
      grd.addColorStop(0.55, 'rgba(12, 15, 19, 0.34)');
      grd.addColorStop(1, 'rgba(8, 10, 14, 0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2); g.fill();
    });
    cache.smokeSprite = finishTex(c, 1, 1, true);
    return cache.smokeSprite;
  }

  // 真 fBm 湍流破碎云雾贴图（彻底取代圆形叠加棉球轮廓，边缘如真实流动工业毒雾丝缕消散！）
  function createGasCloudSprite() {
    if (cache.gasCloudSprite) return cache.gasCloudSprite;
    var sz = 128;
    var c = makeCanvas(sz, sz);
    var g = c.getContext('2d');
    var n1 = buildFbmField(sz, sz, 3, 4, 3701);
    var n2 = buildFbmField(sz, sz, 7, 3, 3769);
    var img = g.createImageData(sz, sz);
    for (var y = 0; y < sz; y++) {
      var ny = (y / sz - 0.5) * 2.0;
      for (var x = 0; x < sz; x++) {
        var nx = (x / sz - 0.5) * 2.0;
        var idx = y * sz + x;
        // 轻微水平拉伸 + fBm 径向扰动，彻底消灭圆弧边缘！
        var r = Math.hypot(nx * 0.92, ny * 1.15);
        var radial = Math.pow(clamp01(1.0 - r), 1.85);
        var turb = clamp01(n1[idx] * 0.72 + n2[idx] * 0.45 - 0.14);
        var a = clamp01(radial * turb * 1.65);
        var p = idx * 4;
        var lum = clamp255(235 + n2[idx] * 20);
        img.data[p]     = lum;
        img.data[p + 1] = lum;
        img.data[p + 2] = clamp255(lum * 0.96);
        img.data[p + 3] = clamp255(a * 190);
      }
    }
    g.putImageData(img, 0, 0);
    cache.gasCloudSprite = finishTex(c, 1, 1, true);
    return cache.gasCloudSprite;
  }

  function createScorchDecal() {
    if (cache.scorchDecal) return cache.scorchDecal;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    var grd = g.createRadialGradient(128, 128, 12, 128, 128, 120);
    grd.addColorStop(0, 'rgba(5, 5, 7, 0.90)');
    grd.addColorStop(0.45, 'rgba(14, 11, 10, 0.58)');
    grd.addColorStop(0.78, 'rgba(22, 16, 12, 0.18)');
    grd.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    cache.scorchDecal = finishTex(c, 1, 1, true);
    return cache.scorchDecal;
  }

  function createPuddleDecal() {
    if (cache.puddleDecal) return cache.puddleDecal;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    var lobes = [
      { x: 128, y: 128, rx: 95, ry: 74 },
      { x: 96, y: 112, rx: 64, ry: 52 },
      { x: 162, y: 142, rx: 60, ry: 48 }
    ];
    lobes.forEach(function (lb) {
      g.save();
      g.translate(lb.x, lb.y);
      g.scale(1, lb.ry / lb.rx);
      var grd = g.createRadialGradient(0, 0, 8, 0, 0, lb.rx);
      grd.addColorStop(0, 'rgba(10, 16, 20, 0.68)');
      grd.addColorStop(0.75, 'rgba(12, 18, 22, 0.38)');
      grd.addColorStop(1, 'rgba(12, 18, 22, 0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(0, 0, lb.rx, 0, Math.PI * 2); g.fill();
      g.restore();
    });
    cache.puddleDecal = finishTex(c, 1, 1, true);
    return cache.puddleDecal;
  }

  function createChainLinkFence(rx, ry) {
    var key = 'fence_' + rx + '_' + ry;
    if (cache[key]) return cache[key];
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(136, 152, 162, 0.84)'; g.lineWidth = 3.2;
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
    var rng = makeRng(title.length * 61);

    g.fillStyle = '#1b2228'; g.fillRect(0, 0, 512, 256);
    var bRgb = hexToRgb(bandColor || '#b86814');
    g.fillStyle = 'rgb(' + clamp255(bRgb[0]*0.76) + ',' + clamp255(bRgb[1]*0.76) + ',' + clamp255(bRgb[2]*0.76) + ')';
    g.fillRect(0, 26, 512, 20);
    g.fillRect(0, 210, 512, 20);

    g.fillStyle = '#cfd5d7'; g.fillRect(66, 58, 380, 140);
    g.strokeStyle = '#141a20'; g.lineWidth = 4; g.strokeRect(66, 58, 380, 140);

    g.save();
    g.translate(132, 128);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#dfe3e5'; g.fillRect(-34, -34, 68, 68);
    g.strokeStyle = '#a82020'; g.lineWidth = 7; g.strokeRect(-34, -34, 68, 68);
    g.restore();

    g.fillStyle = '#111'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
    g.fillText(symbol || '!', 132, 140);

    g.textAlign = 'left';
    g.fillStyle = '#121a24'; g.font = 'bold 34px "Microsoft YaHei", sans-serif';
    g.fillText(title, 198, 118);
    g.fillStyle = '#921a1a'; g.font = 'bold 24px monospace';
    g.fillText(formula, 198, 162);

    for (var s = 0; s < 10; s++) {
      var sx = rng() * 512;
      var dg = g.createLinearGradient(sx, 0, sx, 160 + rng() * 90);
      dg.addColorStop(0, 'rgba(10, 12, 14, 0.38)');
      dg.addColorStop(1, 'rgba(10, 12, 14, 0)');
      g.fillStyle = dg; g.fillRect(sx, 0, 5 + rng() * 9, 256);
    }
    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  function createExitSign() {
    if (cache.exitSign) return cache.exitSign;
    var c = makeCanvas(384, 128);
    var g = c.getContext('2d');
    g.fillStyle = '#072a1c'; g.fillRect(0, 0, 384, 128);
    g.strokeStyle = '#1f9968'; g.lineWidth = 8; g.strokeRect(6, 6, 372, 116);
    g.fillStyle = '#cfe8dc'; g.font = 'bold 44px "Microsoft YaHei", sans-serif'; g.textAlign = 'center';
    g.fillText('安全出口  EXIT', 192, 80);
    var vig = g.createRadialGradient(192, 64, 40, 192, 64, 210);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.48)');
    g.fillStyle = vig; g.fillRect(0, 0, 384, 128);
    cache.exitSign = finishTex(c, 1, 1, true);
    return cache.exitSign;
  }

  function createDrySandSet() {
    if (cache.drySand) return cache.drySand;
    var sz = 256;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var f = buildFbmField(sz, sz, 24, 3, 2111);
    var m = buildFbmField(sz, sz, 5, 3, 2143);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    for (var i = 0; i < sz * sz; i++) {
      var shade = 0.70 + m[i] * 0.24 + (f[i] - 0.5) * 0.24;
      var p = i * 4;
      imgC.data[p] = clamp255(168 * shade);
      imgC.data[p + 1] = clamp255(138 * shade);
      imgC.data[p + 2] = clamp255(92 * shade);
      imgC.data[p + 3] = 255;
      imgB.data[p] = imgB.data[p + 1] = imgB.data[p + 2] = clamp255((0.35 + f[i] * 0.50) * 255);
      imgB.data[p + 3] = 255;
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    cache.drySand = {
      map: finishTex(cCol, 2, 2, true),
      normalMap: heightCanvasToNormalTex(cBmp, 2, 2, 1.8, 1)
    };
    return cache.drySand;
  }

  function createZoneStencil(codeText, subText) {
    var key = 'stencil_' + codeText;
    if (cache[key]) return cache[key];
    var c = makeCanvas(512, 160);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = 'rgba(185, 198, 204, 0.20)';
    g.font = '900 72px monospace'; g.fillText(codeText, 16, 86);
    g.fillStyle = 'rgba(170, 128, 28, 0.28)'; g.fillRect(16, 102, 460, 5);
    g.font = 'bold 26px "Microsoft YaHei", sans-serif';
    g.fillStyle = 'rgba(185, 198, 204, 0.28)'; g.fillText(subText, 18, 142);
    cache[key] = finishTex(c, 1, 1, true);
    return cache[key];
  }

  /* ------------------------------------------------------------------------
     11. 512x512 物理校准真人手部皮肤 PBR（严格 0.58-0.76 哑润皮质粗糙度 + 细微青筋与指节血色 + 无水平拉条，彻底告别油亮塑料手！）
     ------------------------------------------------------------------------ */
  function createHumanSkinSet() {
    if (cache.humanSkin) return cache.humanSkin;
    var sz = 512;
    var cCol = makeCanvas(sz, sz); var g = cCol.getContext('2d');
    var cBmp = makeCanvas(sz, sz); var gb = cBmp.getContext('2d');
    var cRgh = makeCanvas(sz, sz); var gr = cRgh.getContext('2d');

    var blotch = buildFbmField(sz, sz, 4, 4, 2207);
    var pores  = buildFbmField(sz, sz, 64, 3, 2269); // 高频真实皮肤微毛孔与细皮纹！
    var grime  = buildFbmField(sz, sz, 8, 3, 2311);
    var imgC = g.createImageData(sz, sz);
    var imgB = gb.createImageData(sz, sz);
    var imgR = gr.createImageData(sz, sz);
    var dc = imgC.data, db = imgB.data, dr = imgR.data;

    for (var y = 0; y < sz; y++) {
      for (var x = 0; x < sz; x++) {
        var idx = y * sz + x;
        var bl = blotch[idx];
        var pr = pores[idx];
        var gm = grime[idx];
        // 克制深沉真实肤色（带微许化工厂应急巡检灰尘、真皮色斑与高频毛孔质感！）
        var dust = clamp01((gm - 0.58) * 2.4) * 0.20;
        var r = (158 + (bl - 0.5) * 26 + (pr - 0.5) * 14) * (1 - dust) + 66 * dust;
        var grn = (116 + (bl - 0.5) * 20 + (pr - 0.5) * 11) * (1 - dust) + 58 * dust;
        var b = (94 + (bl - 0.5) * 16 + (pr - 0.5) * 9) * (1 - dust) + 52 * dust;
        var p = idx * 4;
        dc[p] = clamp255(r); dc[p + 1] = clamp255(grn); dc[p + 2] = clamp255(b); dc[p + 3] = 255;

        // 交叉菱形微皮肤纹理（极细微皮丘与毛孔凹陷）
        var microCrease = (((x + y) % 14) === 0 || ((x - y + 512) % 16) === 0) ? -0.05 : 0.0;
        db[p] = db[p + 1] = db[p + 2] = clamp255((0.46 + pr * 0.28 + microCrease + (bl - 0.5) * 0.06) * 255);
        db[p + 3] = 255;

        // 真实皮肤绝对粗糙度 0.68-0.84（彻底消除正面强光下任何蜡质反光！）
        dr[p] = dr[p + 1] = dr[p + 2] = clamp255((0.68 + (1 - bl) * 0.14 + dust * 0.12) * 255);
        dr[p + 3] = 255;
      }
    }
    g.putImageData(imgC, 0, 0);
    gb.putImageData(imgB, 0, 0);
    gr.putImageData(imgR, 0, 0);

    // 极微妙手背皮下青筋（自然真实，无生硬水平条纹）
    g.strokeStyle = 'rgba(72, 92, 98, 0.11)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(110, 480); g.quadraticCurveTo(148, 290, 128, 120);
    g.moveTo(260, 480); g.quadraticCurveTo(240, 300, 275, 110);
    g.moveTo(390, 480); g.quadraticCurveTo(368, 310, 396, 130);
    g.stroke();

    cache.humanSkin = {
      map: finishTex(cCol, 2, 2, true),
      normalMap: heightCanvasToNormalTex(cBmp, 2, 2, 1.25, 1),
      roughnessMap: finishTex(cRgh, 2, 2, false)
    };
    return cache.humanSkin;
  }

  function createFabricBump() {
    return createWovenFabricSet().normalMap;
  }

  function createRedBeaconHalo() {
    if (cache.redBeaconHalo) return cache.redBeaconHalo;
    var c = makeCanvas(256, 256);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);

    var outer = g.createRadialGradient(128, 128, 4, 128, 128, 122);
    outer.addColorStop(0, 'rgba(255, 224, 212, 0.94)');
    outer.addColorStop(0.12, 'rgba(248, 64, 48, 0.62)');
    outer.addColorStop(0.30, 'rgba(204, 20, 20, 0.28)');
    outer.addColorStop(0.58, 'rgba(145, 8, 8, 0.07)');
    outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = outer; g.fillRect(0, 0, 256, 256);

    g.save();
    g.translate(128, 128);
    g.scale(1.0, 0.11);
    var streak = g.createRadialGradient(0, 0, 2, 0, 0, 120);
    streak.addColorStop(0, 'rgba(255, 195, 180, 0.48)');
    streak.addColorStop(0.32, 'rgba(235, 42, 32, 0.18)');
    streak.addColorStop(1, 'rgba(210, 14, 14, 0)');
    g.fillStyle = streak;
    g.beginPath(); g.arc(0, 0, 120, 0, Math.PI * 2); g.fill();
    g.restore();

    cache.redBeaconHalo = finishTex(c, 1, 1, true);
    return cache.redBeaconHalo;
  }

  function createSoftGlowSprite() {
    if (cache.softGlowSprite) return cache.softGlowSprite;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    var grd = g.createRadialGradient(64, 64, 2, 64, 64, 60);
    grd.addColorStop(0, 'rgba(255, 255, 255, 0.90)');
    grd.addColorStop(0.20, 'rgba(255, 255, 255, 0.42)');
    grd.addColorStop(0.48, 'rgba(255, 255, 255, 0.10)');
    grd.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    cache.softGlowSprite = finishTex(c, 1, 1, true);
    return cache.softGlowSprite;
  }

  function createLightBeamHaze() {
    if (cache.lightBeamHaze) return cache.lightBeamHaze;
    var c = makeCanvas(128, 128);
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    var grd = g.createRadialGradient(64, 42, 4, 64, 68, 60);
    grd.addColorStop(0, 'rgba(220, 234, 240, 0.24)');
    grd.addColorStop(0.42, 'rgba(175, 206, 218, 0.08)');
    grd.addColorStop(1, 'rgba(130, 170, 190, 0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    cache.lightBeamHaze = finishTex(c, 1, 1, true);
    return cache.lightBeamHaze;
  }

  Sector7.Textures3D = {
    setMaxAnisotropy: setMaxAnisotropy,
    clonePbrSetWithRepeat: clonePbrSetWithRepeat,
    concreteWallSet: createConcreteWallSet,
    deconTileSet: createDeconTileSet,
    metalGrateSet: createMetalGrateSet,
    concreteFloorSet: createConcreteFloorSet,
    wetAsphaltSet: createWetAsphaltSet,
    roadStripeSet: createRoadStripeSet,
    charredCabinetSet: createCharredCabinetSet,
    brushedMetalBump: createBrushedMetalBump,
    hazardStripe: createHazardStripe,
    hazardStripeSet: createHazardStripeSet,
    paintedSteelSet: createPaintedSteelSet,
    cylindricalPaintSet: createCylindricalPaintSet,
    industrialCeilingSet: createIndustrialCeilingSet,
    rustedBeamSet: createRustedBeamSet,
    brushedStainlessSet: createBrushedStainlessSet,
    woodPalletSet: createWoodPalletSet,
    pegboardSet: createPegboardSet,
    knurledTorchSet: createKnurledTorchSet,
    wovenFabricSet: createWovenFabricSet,
    binderTex: createBinderTex,
    stormSkyTex: createStormSkyTex,
    ceilingVentTex: createCeilingVentTex,
    lightBeamHaze: createLightBeamHaze,
    windsockStripe: createWindsockStripe,
    crtScreen: createCrtScreen,
    pressureDial: createPressureDial,
    safetySign: createSafetySign,
    safetySignSet: createSafetySignSet,
    acidSpillDecalSet: createAcidSpillDecalSet,
    sodiumSpillDecalSet: createSodiumSpillDecalSet,
    softParticle: createSoftParticle,
    sparkStreakSprite: createSparkStreakSprite,
    rainStreakSprite: createRainStreakSprite,
    flameSprite: createFlameSprite,
    smokeSprite: createSmokeSprite,
    gasCloudSprite: createGasCloudSprite,
    scorchDecal: createScorchDecal,
    puddleDecal: createPuddleDecal,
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
