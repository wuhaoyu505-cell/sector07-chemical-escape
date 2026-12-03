/* ==========================================================================
   data/items.js — 战术装备箱道具清单与 EXAMINE 特写 SVG 图示
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  function makePressureGaugeSvg(pressureMpa, isSafe) {
    // 0 MPa -> -125 deg, 30 MPa -> +125 deg
    var angle = -125 + (pressureMpa / 30) * 250;
    var color = isSafe ? '#2ee59d' : '#ff5b5b';
    var statusText = isSafe ? '压力正常 (28-30 MPa)' : '欠压红线 (<24 MPa 禁用)';
    return (
      '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
      '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#2f4b5e" stroke-width="2"/>' +
      '  <circle cx="150" cy="96" r="64" fill="#071015" stroke="#6f93a8" stroke-width="4"/>' +
      '  <path d="M 102 128 A 56 56 0 0 1 184 52" fill="none" stroke="#e03b3b" stroke-width="7" opacity="0.75"/>' +
      '  <path d="M 184 52 A 56 56 0 0 1 205 112" fill="none" stroke="#2ee59d" stroke-width="7" opacity="0.85"/>' +
      '  <text x="103" y="138" fill="#8ea5b4" font-size="10" font-family="monospace">0</text>' +
      '  <text x="143" y="47" fill="#8ea5b4" font-size="10" font-family="monospace">15</text>' +
      '  <text x="184" y="64" fill="#f5a623" font-size="10" font-family="monospace">24</text>' +
      '  <text x="190" y="135" fill="#2ee59d" font-size="10" font-family="monospace">30</text>' +
      '  <g transform="translate(150,96) rotate(' + angle.toFixed(1) + ')">' +
      '    <line x1="0" y1="8" x2="0" y2="-48" stroke="' + color + '" stroke-width="4" stroke-linecap="round"/>' +
      '    <circle cx="0" cy="0" r="6" fill="#d9e7ef"/>' +
      '  </g>' +
      '  <text x="150" y="148" text-anchor="middle" fill="' + color + '" font-size="13" font-weight="bold" font-family="monospace">' + pressureMpa.toFixed(1) + ' MPa</text>' +
      '  <text x="150" y="176" text-anchor="middle" fill="' + color + '" font-size="11" font-family="sans-serif">' + statusText + '</text>' +
      '</svg>'
    );
  }

  function makeExtinguisherSvg(kind) {
    if (kind === 'co2_metal') {
      return (
        '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
        '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#543636" stroke-width="2"/>' +
        '  <rect x="82" y="54" width="54" height="112" rx="14" fill="#9c2222" stroke="#d9534f" stroke-width="2"/>' +
        '  <rect x="97" y="38" width="24" height="18" rx="3" fill="#b4c4ce"/>' +
        '  <path d="M 121 44 L 166 44 L 222 24 L 222 72 L 166 52 Z" fill="url(#metalGrad)" stroke="#ff6b6b" stroke-width="2"/>' +
        '  <defs><linearGradient id="metalGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#e5eef5"/><stop offset="50%" stop-color="#8b9da8"/><stop offset="100%" stop-color="#d4e0e8"/></linearGradient></defs>' +
        '  <line x1="194" y1="74" x2="194" y2="108" stroke="#ff6b6b" stroke-dasharray="4 3" stroke-width="1.5"/>' +
        '  <rect x="144" y="110" width="132" height="52" rx="6" fill="#2b1214" stroke="#e03b3b"/>' +
        '  <text x="210" y="131" text-anchor="middle" fill="#ff9e9e" font-size="11" font-weight="bold">⚠ 裸露金属喇叭喷筒</text>' +
        '  <text x="210" y="150" text-anchor="middle" fill="#f3c6c6" font-size="10">带电环境导电风险极高</text>' +
        '  <text x="109" y="115" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold" font-family="monospace">CO₂</text>' +
        '</svg>'
      );
    }
    if (kind === 'abc_powder') {
      return (
        '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
        '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#275c4b" stroke-width="2"/>' +
        '  <rect x="76" y="52" width="58" height="116" rx="14" fill="#b32424" stroke="#eb5a5a" stroke-width="2"/>' +
        '  <rect x="93" y="36" width="24" height="18" rx="3" fill="#d0dde5"/>' +
        '  <circle cx="105" cy="45" r="7" fill="#091510" stroke="#2ee59d" stroke-width="2"/>' +
        '  <path d="M 118 44 Q 160 44 172 95 T 218 118" fill="none" stroke="#252c31" stroke-width="8" stroke-linecap="round"/>' +
        '  <rect x="84" y="88" width="42" height="44" rx="3" fill="#f4f8fa"/>' +
        '  <text x="105" y="106" text-anchor="middle" fill="#111" font-size="12" font-weight="bold">ABC</text>' +
        '  <text x="105" y="122" text-anchor="middle" fill="#b32424" font-size="9" font-weight="bold">磷酸铵盐</text>' +
        '  <rect x="150" y="34" width="126" height="60" rx="6" fill="#0d261f" stroke="#2ee59d"/>' +
        '  <text x="213" y="55" text-anchor="middle" fill="#2ee59d" font-size="11" font-weight="bold">✓ 绝缘橡胶软管</text>' +
        '  <text x="213" y="73" text-anchor="middle" fill="#c2f5e2" font-size="10">适用 A/B/C/E 类火灾</text>' +
        '  <text x="213" y="87" text-anchor="middle" fill="#8ea5b4" font-size="9">压力指针位于绿色正常区</text>' +
        '</svg>'
      );
    }
    return (
      '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
      '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#455b69" stroke-width="2"/>' +
      '  <text x="150" y="92" text-anchor="middle" fill="#f5a623" font-size="16" font-weight="bold">' + (kind === 'water' ? '💧 水基消防水枪' : '🫧 普通泡沫灭火器') + '</text>' +
      '  <text x="150" y="122" text-anchor="middle" fill="#ffb3b3" font-size="12">含水导电介质 · 严禁用于带电设备火灾</text>' +
      '</svg>'
    );
  }

  Sector7.ITEMS = {
    scba_good: {
      id: 'scba_good',
      name: 'SCBA 呼吸器 (#B)',
      shortName: 'SCBA #B',
      icon: '🤿',
      equipable: true,
      brief: '经检视压力 29.0 MPa、报警哨测试合格的正压式空气呼吸器。',
      examineSvg: makePressureGaugeSvg(29.0, true),
      specs: [
        { label: '气瓶压力', val: '29.0 MPa（满压合格）', cls: 'ok' },
        { label: '余压报警测试', val: '5.5±0.5 MPa 哨响正常', cls: 'ok' },
        { label: '防护类型', val: '隔绝式正压供气（可防氯气）', cls: 'ok' }
      ]
    },
    abc_extinguisher: {
      id: 'abc_extinguisher',
      name: 'ABC 干粉灭火器',
      shortName: 'ABC干粉',
      icon: '🧯',
      usableOn: ['r2_fire'],
      brief: '磷酸铵盐干粉灭火器，绝缘橡胶软管，压力指针位于绿区，适用于 E 类带电火灾。',
      examineSvg: makeExtinguisherSvg('abc_powder'),
      specs: [
        { label: '灭火剂', val: '磷酸铵盐（ABC 干粉）', cls: 'ok' },
        { label: '适用火类', val: 'A / B / C / E（带电）', cls: 'ok' },
        { label: '喷射组件', val: '绝缘橡胶软管 + 塑料喷嘴', cls: 'ok' }
      ]
    },
    loto_kit: {
      id: 'loto_kit',
      name: 'LOTO 锁具与挂牌',
      shortName: 'LOTO锁牌',
      icon: '🔒',
      usableOn: ['r2_loto'],
      brief: '个人专用红色安全挂锁与「危险！禁止合闸，有人检修」警示标牌。',
      examineSvg:
        '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
        '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#455b69" stroke-width="2"/>' +
        '  <path d="M 80 86 V 62 A 22 22 0 0 1 124 62 V 86" fill="none" stroke="#c8d6df" stroke-width="8"/>' +
        '  <rect x="70" y="84" width="64" height="62" rx="8" fill="#c92a2a" stroke="#ff7a7a" stroke-width="2"/>' +
        '  <text x="102" y="120" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold" font-family="monospace">LOTO</text>' +
        '  <rect x="156" y="44" width="110" height="116" rx="6" fill="#f7f7f2" stroke="#e03b3b" stroke-width="3"/>' +
        '  <rect x="156" y="44" width="110" height="30" rx="3" fill="#c92a2a"/>' +
        '  <text x="211" y="64" text-anchor="middle" fill="#fff" font-size="13" font-weight="bold">危 险</text>' +
        '  <text x="211" y="96" text-anchor="middle" fill="#111" font-size="11" font-weight="bold">禁止合闸操作</text>' +
        '  <text x="211" y="116" text-anchor="middle" fill="#333" font-size="10">上锁人: 7号安全员</text>' +
        '  <text x="211" y="136" text-anchor="middle" fill="#666" font-size="9">GB/T 33579-2017</text>' +
        '</svg>',
      specs: [
        { label: '锁具规格', val: '个人唯一钥匙安全挂锁', cls: 'ok' },
        { label: '标牌内容', val: '姓名 + 禁止操作警示', cls: 'ok' },
        { label: '用途', val: '在房间2 LOTO隔离箱执行上锁挂牌', cls: 'warn' }
      ]
    },
    gas_detector: {
      id: 'gas_detector',
      name: '四合一气体检测仪',
      shortName: '气体检测仪',
      icon: '📟',
      usableOn: ['r3_sensor'],
      brief: '便携式多气体泵吸检测仪，可连续监测 O₂、Cl₂、LEL 与 CO 浓度。',
      examineSvg:
        '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
        '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#455b69" stroke-width="2"/>' +
        '  <rect x="92" y="24" width="116" height="152" rx="14" fill="#d99b0e" stroke="#f7cb4d" stroke-width="3"/>' +
        '  <rect x="106" y="42" width="88" height="68" rx="6" fill="#061410" stroke="#243d34" stroke-width="2"/>' +
        '  <text x="114" y="61" fill="#2ee59d" font-size="11" font-family="monospace">O2 : 20.9%</text>' +
        '  <text x="114" y="79" fill="#4fd1c5" font-size="11" font-family="monospace">Cl2: 0.0ppm</text>' +
        '  <text x="114" y="97" fill="#f5a623" font-size="11" font-family="monospace">LEL: 0.0%</text>' +
        '  <circle cx="130" cy="140" r="11" fill="#1e2930"/>' +
        '  <circle cx="170" cy="140" r="11" fill="#1e2930"/>' +
        '  <text x="150" y="166" text-anchor="middle" fill="#1a1400" font-size="9" font-weight="bold">CALIBRATED OK</text>' +
        '</svg>',
      specs: [
        { label: '氧含量合格线', val: '19.5% ~ 21%（富氧 ≤ 23.5%）', cls: 'ok' },
        { label: '校准状态', val: '检定有效 · 电量 94%', cls: 'ok' },
        { label: '用途', val: '房间4 洗消气闸室采样检测', cls: 'warn' }
      ]
    },
    ex_wrench: {
      id: 'ex_wrench',
      name: '铍青铜防爆扳手 (Ex)',
      shortName: 'Ex防爆扳手',
      icon: '🔧',
      usableOn: ['rh_latch'],
      brief: '铍青铜合金无火花防爆重型扳手，带 Ex 防爆钢印，撞击与摩擦不产生机械火花。',
      examineSvg:
        '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
        '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#6b5222" stroke-width="2"/>' +
        '  <defs><linearGradient id="cuGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f7c96e"/><stop offset="50%" stop-color="#c8892b"/><stop offset="100%" stop-color="#8b5a14"/></linearGradient></defs>' +
        '  <rect x="52" y="84" width="166" height="28" rx="10" fill="url(#cuGrad)" stroke="#ffe09e" stroke-width="1.5"/>' +
        '  <path d="M 206 62 A 36 36 0 1 1 206 134 L 220 112 L 246 112 L 246 84 L 220 84 Z" fill="url(#cuGrad)" stroke="#ffe09e" stroke-width="1.5"/>' +
        '  <text x="132" y="103" text-anchor="middle" fill="#231404" font-size="12" font-weight="bold" font-family="monospace">Ex · Be-Cu 无火花</text>' +
        '  <text x="150" y="164" text-anchor="middle" fill="#2ee59d" font-size="11" font-weight="bold">✓ 适用爆炸性气体环境（GB 50058）</text>' +
        '</svg>',
      specs: [
        { label: '合金材质', val: '铍青铜（Be-Cu 防爆无火花）', cls: 'ok' },
        { label: '适用区域', val: 'Ex d IIB T4 易燃蒸气防爆区', cls: 'ok' },
        { label: '用途', val: '安全开启房间3 卡死的防爆门栓', cls: 'warn' }
      ]
    }
  };

  function makeWrenchSvg(isEx) {
    if (isEx) return Sector7.ITEMS.ex_wrench.examineSvg;
    return (
      '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
      '  <rect x="10" y="10" width="280" height="180" rx="12" fill="#0b151c" stroke="#5e2a2a" stroke-width="2"/>' +
      '  <rect x="52" y="84" width="166" height="28" rx="10" fill="#7d8a94" stroke="#b6c4cf" stroke-width="1.5"/>' +
      '  <path d="M 206 62 A 36 36 0 1 1 206 134 L 220 112 L 246 112 L 246 84 L 220 84 Z" fill="#7d8a94" stroke="#b6c4cf" stroke-width="1.5"/>' +
      '  <text x="132" y="103" text-anchor="middle" fill="#182026" font-size="11" font-weight="bold" font-family="monospace">CARBON STEEL 45#</text>' +
      '  <text x="150" y="164" text-anchor="middle" fill="#ff8a8a" font-size="11" font-weight="bold">⚠ 普通碳钢工具：撞击摩擦易产生火花，防爆区禁用！</text>' +
      '</svg>'
    );
  }

  // 供子谜题内部直接复用 SVG 生成器（用于检视未拾取的干扰装备）
  Sector7.ItemSvgHelper = {
    pressureGauge: makePressureGaugeSvg,
    extinguisher: makeExtinguisherSvg,
    wrench: makeWrenchSvg
  };
})(window);
