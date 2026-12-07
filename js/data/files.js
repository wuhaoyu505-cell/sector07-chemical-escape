/* ==========================================================================
   data/files.js — 生化危机经典现场文档（FILES 系统），所有谜题线索均源于此
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  Sector7.FILES = {
    shift_log: {
      id: 'shift_log',
      code: 'FILE-01',
      title: '七号车间夜间值班日志',
      room: '中控值班室',
      content:
        '<h4>[日志编号 LOG-07-0214] 夜间巡检与封锁记录</h4>' +
        '<p>02:11 — 储罐区传感器触发一级预警，确认 <strong>2号液氯钢瓶输出阀发生微漏</strong>。</p>' +
        '<p>02:13 — 反应釜区配电柜因潮气短路迸发电弧起火，车间自动化安全联锁随即关闭全部气密门。</p>' +
        '<div class="doc-highlight">' +
        '【安全总监紧急留言】：<br/>' +
        '1. 离开中控室前，<strong>严禁佩戴普通防尘口罩</strong>！务必检查柜内正压式空气呼吸器（SCBA）气瓶压力表——<strong>低于 24 MPa 的欠压瓶绝不可使用</strong>，满压（28–30 MPa）且报警哨正常方可穿戴。<br/>' +
        '2. 门禁终端已开启「危化品认知联锁」：须核验泄漏介质（氯气）的 <strong>3 项 GHS 危险象形图</strong> 后方可开门。' +
        '</div>'
    },
    chlorine_sds: {
      id: 'chlorine_sds',
      code: 'FILE-02',
      title: '氯气（Cl₂）化学品安全技术说明书 (SDS)',
      room: '中控值班室',
      content:
        '<h4>[SDS 摘要] 氯气 · Chlorine · UN 1017 · CAS 7782-50-5</h4>' +
        '<p><strong>外观与性状：</strong>黄绿色有强烈刺激性气味的有毒气体。</p>' +
        '<p><strong>相对蒸气密度（空气=1）：</strong><strong>2.48（远重于空气）</strong>。泄漏后极易沿地面扩散并在低洼处、管沟、地下室积聚！</p>' +
        '<div class="doc-highlight">' +
        '【GHS 危险性分类与标签象形图（GB 30000.1-2024 / GB 15258-2009）】：<br/>' +
        '• <strong>高压气体</strong>（钢瓶液化加压储存）<br/>' +
        '• <strong>急性毒性</strong>（吸入剧毒，强烈刺激呼吸道）<br/>' +
        '• <strong>氧化性气体</strong>（强助燃，可加剧燃烧）<br/>' +
        '（注：氯气本身不属于易燃气体，亦无爆炸品或放射性标识）' +
        '</div>' +
        '<p><strong>泄漏应急疏散（GB 11984-2024）：</strong>立即向<strong>上风侧/侧上风向高处</strong>撤离，严禁顺风跑动或进入低洼通道。</p>'
    },
    fire_loto_sop: {
      id: 'fire_loto_sop',
      code: 'FILE-03',
      title: '反应釜区带电灭火与 LOTO 隔离卡',
      room: '反应釜与配电区',
      content:
        '<h4>[SOP-R2] 带电火灾扑救与危险能量隔离（GB 50140 / GB/T 33579）</h4>' +
        '<p><strong>一、配电柜带电火灾（E 类）提示：</strong></p>' +
        '<p>严禁使用水枪或普通泡沫灭火器。特别提醒：巡检发现架上 <strong>#03 号老旧二氧化碳灭火器装有金属喇叭喷筒</strong>，依据 GB 50140-2005 第 4.2.5 条严禁用于 E 类带电火灾！请务必通过「检查」功能甄别后再取用合规灭火器。</p>' +
        '<div class="doc-highlight">' +
        '【二、故障泵组 LOTO 五步实操顺序（GB/T 33579-2017）】：<br/>' +
        '第 1 步：通知现场并按下正常停机键；<br/>' +
        '第 2 步：断开主断路器并关闭进料隔离阀；<br/>' +
        '第 3 步：加装个人安全锁具并悬挂实名警示牌；<br/>' +
        '第 4 步：打开工艺泄压阀，将残余压力降至 0.0 MPa；<br/>' +
        '第 5 步：点动启动钮执行「零能量验证（Try It）」并复位开关。' +
        '</div>'
    },
    hazmat_ex_sop: {
      id: 'hazmat_ex_sop',
      code: 'FILE-04',
      title: '危化品配伍储存与 Ex 防爆区作业卡',
      room: '危化品分储与防爆库房',
      content:
        '<h4>[SOP-R3] 禁忌配伍分储与防爆工具规程（GB 15603-2022 / GB 50058）</h4>' +
        '<p><strong>一、危化品分储配伍红线（GB 15603-2022）：</strong></p>' +
        '<p>• <strong>浓硫酸（强酸）</strong>严禁与强碱（氢氧化钠）混存，须归入<strong>防腐强酸专用库位</strong>；<br/>' +
        '• <strong>丙酮（易燃溶剂）</strong>严禁与强氧化剂（过氧化氢）混存，须归入<strong>易燃液体防爆库位</strong>；<br/>' +
        '• <strong>金属钠（遇湿易燃）</strong>按第 5.9 条强制<strong>分离储存</strong>于干燥独立室，发生泄漏<strong>严禁用水或普通 CO₂</strong>，必须用<strong>干砂</strong>覆盖隔绝空气！</p>' +
        '<div class="doc-highlight">' +
        '【二、Ex d IIB T4 防爆区工具禁令（GB 50058）】：<br/>' +
        '本库房存在丙酮易燃蒸气！拧动卡死的防爆气密门栓时，<strong>严禁使用普通 45# 高碳钢铁扳手</strong>（摩擦撞击极易迸发机械火花引爆蒸气）；请务必通过「检查」甄别并取用<strong>铍青铜（Be-Cu）无火花防爆扳手</strong>！' +
        '</div>'
    },
    decon_gas_sop: {
      id: 'decon_gas_sop',
      code: 'FILE-05',
      title: '洗消间应急处理与气闸检测记录',
      room: '缓冲与洗消气闸',
      content:
        '<h4>[SOP-R4] 酸液灼伤洗消与受限气闸检测（GB 38144-2025 / GB 30871-2022）</h4>' +
        '<p><strong>紧急留言（前班操作工）：</strong>撤离时酸管接头滴漏，强酸溅到防护袖口！紧急洗眼喷淋站前面不知被谁堆了两只蓝色废液桶——快把桶移开！千万别用台面上的碱液中和，直接流动清水冲满 <strong>15 分钟</strong>！</p>' +
        '<div class="doc-highlight">' +
        '【气闸门气体检测合格红线（GB 30871-2022 第 6.4 条）】：<br/>' +
        '• 严格遵循「先通风、再检测、后开启」；<br/>' +
        '• 氧含量（O₂）须处于 <strong>19.5% – 21%</strong>（富氧 ≤ 23.5%）；<br/>' +
        '• 有毒气体（Cl₂）与可燃气体（LEL）须回落至安全限值内；<br/>' +
        '• 检测记录有效期为作业前 <strong>30 分钟内</strong>。' +
        '</div>'
    }
  };
})(window);
