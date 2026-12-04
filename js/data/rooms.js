/* ==========================================================================
   data/rooms.js — 5 个无缝互联 3D 封锁区域元数据、完成状态与对讲机提示配置
   ========================================================================== */
(function (global) {
  'use strict';

  var Sector7 = (global.Sector7 = global.Sector7 || {});

  Sector7.ROOMS = {
    room1: {
      id: 'room1',
      index: 1,
      code: 'ROOM 01 / 05',
      title: '中控值班室',
      entryNarration: '【02:14】安全联锁已封锁中控室。先查阅中控台上的值班日志与氯气 SDS，再去左侧透视玻璃装备柜检查并穿戴合格的 SCBA 呼吸防护装备。',
      guide: {
        stage: 'STAGE 01 / 05 · 本关新手引导',
        subtitle: '先查文档了解毒气 → 穿好合格呼吸防护 → 核验门禁离开中控室',
        situation: '厂区 2 号液氯储罐突发微漏，中控室重型气密门已自动封锁。不熟悉流程也不用慌，按下面 4 步依次排查就能安全过关：',
        steps: [
          { num: '01', loc: '正前方 · 中控台', title: '查阅日志与氯气 SDS', desc: '先点击前方中控台收集《值班日志》和《氯气 SDS 说明书》，里面写着通关必备的气体参数（随时可点右上角「📁 文档」回看）。' },
          { num: '02', loc: '左侧 · 玻璃装备柜', title: '检查并穿戴呼吸防护', desc: '向左转找到 PPE 装备柜。切记先点「🔍 检查」看清装备类型与气瓶压力表，按提示完成自检后再穿戴。' },
          { num: '03', loc: '大门旁 · 联锁终端', title: '核验氯气危险特性', desc: '穿好防护后，点击大门左侧的电子终端，对照《氯气 SDS》勾选对应危险象形图即可解除封锁。' },
          { num: '04', loc: '正前方 · 重型气密门', title: '穿过气密门进下一区', desc: '大门会自动液压滑开，直接走过去（或点击大门 / 顶部 R2）即可进入第二关。' }
        ]
      },
      hotspots: [
        { id: 'r1_ppe', label: 'PPE 装备柜', solvedWhen: function (s) { return s.flags.scbaEquipped; } },
        { id: 'r1_desk', label: '中控日志 / SDS', solvedWhen: function (s) { return s.files.indexOf('chlorine_sds') !== -1; } },
        { id: 'r1_keypad', label: '联锁终端', solvedWhen: function (s) { return s.flags.r1DoorUnlocked; } },
        { id: 'r1_door', label: '重型气密门 →', solvedWhen: function (s) { return s.flags.r1DoorUnlocked; } }
      ],
      getHint: function (s) {
        if (s.files.indexOf('chlorine_sds') === -1) {
          return '【安全总监对讲机】：先查看中央控制台，收集《值班日志》和《氯气 SDS 说明书》，所有关键参数都写在里面。';
        }
        if (!s.flags.scbaEquipped) {
          return '【安全总监对讲机】：转向左侧玻璃门 PPE 装备柜，仔细「检查表盘」！高于 28 MPa 的满压 SCBA #B 测完报警哨方可穿戴，19 MPa 欠压瓶和 KN95 口罩禁用。';
        }
        if (!s.flags.r1DoorUnlocked) {
          return '【安全总监对讲机】：防护已就绪！点击门旁电子联锁终端，对照《氯气 SDS》点亮氯气的 3 项 GHS 危险象形图（高压气体、急性毒性、氧化性）即可开门。';
        }
        return '【安全总监对讲机】：气密门已自动滑开，直接按 W 走过去或点击顶部 R2 进入「反应釜与配电区」。';
      }
    },

    room2: {
      id: 'room2',
      index: 2,
      code: 'ROOM 02 / 05',
      title: '反应釜与配电区',
      entryNarration: '380V 配电柜正在迸发电弧并起火！反应釜泵组仍在带电加压运行，必须先选对灭火器扑灭带电火情，再执行 LOTO 能量隔离。',
      guide: {
        stage: 'STAGE 02 / 05 · 本关新手引导',
        subtitle: '拿走检测仪与 SOP 卡 → 选对器材扑灭带电火情 → 按顺序隔离反应釜',
        situation: '左侧 380V 配电柜正在带电起火，右侧高压反应釜泵组仍在运转。必须先灭火、再断能隔离，才能解锁前方气闸门：',
        steps: [
          { num: '01', loc: '右侧 · 巡检小工作台', title: '拿取检测仪与 SOP 卡', desc: '先去右侧工作台拿走「四合一气体检测仪」（后面关卡必需）并查阅《带电灭火与 LOTO 隔离卡》。' },
          { num: '02', loc: '左侧 · 灭火器材架', title: '甄别并取用合规灭火器', desc: '配电柜起火带高压电！请先点「🔍 检查细节」看清喷嘴材质与适用火类，取对灭火器后去点起火配电柜扑灭。' },
          { num: '03', loc: '起火配电柜', title: '扑灭火情并获 LOTO 锁具', desc: '拿对灭火器点击配电柜即可灭火，并自动取得「LOTO 个人安全锁具与警示挂牌」。' },
          { num: '04', loc: '反应釜旁 · 黄色隔离箱', title: '按标准顺序完成 5 步隔离', desc: '打开黄色 LOTO 隔离箱，对照《SOP 隔离卡》依次完成停机、断能、上锁、泄压与验零，大门即解锁。' }
        ]
      },
      hotspots: [
        { id: 'r2_extinguishers', label: '灭火器材架', solvedWhen: function (s) { return s.flags.r2FireOut; } },
        { id: 'r2_fire', label: '起火配电柜', dangerWhen: function (s) { return !s.flags.r2FireOut; }, solvedWhen: function (s) { return s.flags.r2FireOut; } },
        { id: 'r2_loto', label: 'LOTO 隔离箱', solvedWhen: function (s) { return s.flags.r2LotoDone; } },
        { id: 'r2_bench', label: '检测仪/SOP', solvedWhen: function (s) { return s.flags.hasGasDetector && s.files.indexOf('fire_loto_sop') !== -1; } },
        { id: 'r2_door', label: '防爆库房门 →', solvedWhen: function (s) { return s.flags.r2LotoDone; } }
      ],
      getHint: function (s) {
        if (s.files.indexOf('fire_loto_sop') === -1) {
          return '【安全总监对讲机】：先去右侧反应釜旁小工作台拿《SOP 隔离卡》和黄色四合一气体检测仪。';
        }
        if (!s.flags.r2FireOut) {
          return '【安全总监对讲机】：配电柜着火属 E 类带电火灾！去左侧灭火器材架「检查细节」——注意 #03 号 CO₂ 装了导电的金属喷筒不能用，请取用 ABC 干粉灭火器并对准火源扑救！';
        }
        if (!s.flags.r2LotoDone) {
          return '【安全总监对讲机】：点击反应釜旁的黄色 LOTO 隔离箱，按序执行：停机 → 断电关阀 → 上锁挂牌 → 泄压至 0.0 MPa → 零能量试启动并复位。';
        }
        if (!s.flags.hasGasDetector) {
          return '【安全总监对讲机】：别忘了拿右侧工作台上的「四合一气体检测仪」，后面洗消气闸需要它！';
        }
        return '【安全总监对讲机】：气闸滑门已开启！走入前方「危化品分储与防爆库房（R3）」。';
      }
    },

    room_hazmat: {
      id: 'room_hazmat',
      index: 3,
      code: 'ROOM 03 / 05',
      title: '危化品分储与防爆库房',
      entryNarration: '进入 Ex 防爆危化品库房！货架旁有危化品桶错位堆放，围堰内有金属钠油封渗漏，且通往洗消间的防爆门栓已锈死卡住。',
      guide: {
        stage: 'STAGE 03 / 05 · 本关新手引导',
        subtitle: '归位混放危化品 → 安全处置金属钠渗漏 → 选无火花工具开门栓',
        situation: '本区是弥漫微量易燃蒸气的 Ex 防爆库房，同时存在三处隐患。按顺序逐一排险即可解锁通往洗消间的防爆门：',
        steps: [
          { num: '01', loc: '左侧 · 危化品分储架', title: '完成危化品隔离归位', desc: '点击左侧货架，可先在面板内查阅《危化品配伍 SOP 卡》，将 3 种化学品分别放到互不禁忌的隔离库位。' },
          { num: '02', loc: '地面围堰 · 冒烟泄漏点', title: '处置渗漏金属钠', desc: '点击围堰内渗漏的金属钠。金属钠属遇湿高危活泼金属，请谨慎挑选不会引发剧烈反应的覆盖隔绝方式。' },
          { num: '03', loc: '右侧 · Ex 防爆工具架', title: '检查材质选无火花工具', desc: '库房内有易燃蒸气，严防铁器撞击火花！务必先点「🔍 检查材质」，再取用防爆专用工具。' },
          { num: '04', loc: '大门旁 · 卡死防爆门栓', title: '旋开门栓解锁防爆门', desc: '前两项排险完成且拿到合适工具后，点击门旁卡死的门栓即可安全打开防爆门。' }
        ]
      },
      hotspots: [
        { id: 'rh_rack', label: '危化品分储架', solvedWhen: function (s) { return s.flags.rhCompatDone; } },
        { id: 'rh_spill', label: '金属钠围堰泄漏', dangerWhen: function (s) { return !s.flags.rhSodiumDone; }, solvedWhen: function (s) { return s.flags.rhSodiumDone; } },
        { id: 'rh_tools', label: 'Ex 防爆工具架', solvedWhen: function (s) { return s.flags.hasExWrench; } },
        { id: 'rh_latch', label: '卡死防爆门栓', solvedWhen: function (s) { return s.flags.rhDoorUnlocked; } },
        { id: 'rh_door', label: 'Ex 防爆气密门 →', solvedWhen: function (s) { return s.flags.rhDoorUnlocked; } }
      ],
      getHint: function (s) {
        if (!s.flags.rhCompatDone) {
          return '【安全总监对讲机】：先处理左侧「危化品分储架」：按 GB 15603-2022 把浓硫酸放强酸防腐位、丙酮放易燃液体位、金属钠放干燥独立分离位（严禁酸碱或氧化剂混存）。';
        }
        if (!s.flags.rhSodiumDone) {
          return '【安全总监对讲机】：点击中央围堰内的「金属钠泄漏」——金属钠遇水会剧烈放氢爆燃，也禁用普通 CO₂！请果断选用「干燥黄沙（干砂）」覆盖隔绝空气！';
        }
        if (!s.flags.hasExWrench) {
          return '【安全总监对讲机】：本区为易燃丙酮蒸气 Ex 防爆区！去右侧「Ex 防爆工具架」先检查材质——严禁拿 45# 普通碳钢扳手（会产生火花），请取用金铜色「铍青铜防爆扳手」！';
        }
        if (!s.flags.rhDoorUnlocked) {
          return '【安全总监对讲机】：手握铍青铜防爆扳手了！点击门旁的「卡死防爆门栓」即可无火花安全解锁防爆门。';
        }
        return '【安全总监对讲机】：防爆门已打开，继续前进进入「缓冲与洗消气闸（R4）」！';
      }
    },

    room3: {
      id: 'room3',
      index: 4,
      code: 'ROOM 04 / 05',
      title: '缓冲与洗消气闸',
      entryNarration: '气闸室湿度极高，地面有腐蚀性酸液滴漏，左侧应急洗眼站被蓝色废液桶挡住，右侧环境监测终端正报缺氧与氯气超标。',
      guide: {
        stage: 'STAGE 04 / 05 · 本关新手引导',
        subtitle: '先搬桶清障 → 应急喷淋洗消强酸 → 强排通风再检测气体开门',
        situation: '你的防护袖口沾染了强酸残渍，且密闭气闸内空气存在异常。请同时完成“左侧洗消”和“右侧通风检测”两件事：',
        steps: [
          { num: '01', loc: '左侧通道 · 蓝色废液桶', title: '先移开障碍桶并看记录', desc: '应急洗眼站被两只蓝色废液桶堵住了，请先点击废液桶移开障碍；也可点地面「酸液与记录」查阅规范。' },
          { num: '02', loc: '左侧 · 应急喷淋洗眼站', title: '规范冲洗强酸残渍', desc: '清障后点击喷淋站，选对处理方式并耐心等待冲洗计时达标，切勿中途提前关闭水阀。' },
          { num: '03', loc: '右侧立柱 · 强排风机', title: '启动机械强排通风', desc: '点击立柱上的强排风机开关（或在监测终端内启动），先给密闭气闸充分换气。' },
          { num: '04', loc: '门旁右侧 · 监测终端', title: '气体复测合格再开门', desc: '点击监测终端用四合一检测仪采样复测，待所有指标恢复合格区间后确认解锁，即可走出室外。' }
        ]
      },
      hotspots: [
        { id: 'r3_barrels', label: '障碍废液桶', dangerWhen: function (s) { return !s.flags.r3BarrelsCleared; }, solvedWhen: function (s) { return s.flags.r3BarrelsCleared; } },
        { id: 'r3_eyewash', label: '应急喷淋洗眼', solvedWhen: function (s) { return s.flags.r3DeconDone; } },
        { id: 'r3_spill', label: '酸液与记录', solvedWhen: function (s) { return s.files.indexOf('decon_gas_sop') !== -1; } },
        { id: 'r3_fan', label: '强排风机', solvedWhen: function (s) { return s.flags.r3FanRunning; } },
        { id: 'r3_sensor', label: '监测终端', solvedWhen: function (s) { return s.flags.r3GasPassed; } },
        { id: 'r3_door', label: '户外逃生门 →', solvedWhen: function (s) { return s.flags.r3DeconDone && s.flags.r3GasPassed; } }
      ],
      getHint: function (s) {
        if (!s.flags.r3BarrelsCleared) {
          return '【安全总监对讲机】：应急洗眼站被两只蓝色废液桶堵住了！先点击废液桶移开障碍，保持 10 秒零障碍可达。';
        }
        if (!s.flags.r3DeconDone) {
          return '【安全总监对讲机】：点击左侧应急喷淋洗眼站处理袖口强酸残渍——严禁用强碱中和或干擦，请用流动清水持续冲洗满 15 分钟！';
        }
        if (!s.flags.r3FanRunning) {
          return '【安全总监对讲机】：遵循「先通风、再检测、后开启」原则：点击立柱上的绿色「强排风机」开关或直接在监测终端内启动强排通风！';
        }
        if (!s.flags.r3GasPassed) {
          return '【安全总监对讲机】：点击门旁「监测终端」，确认 O₂ 回升至 19.5%–21%、Cl₂ 与 LEL 归零后确认合格解锁户外逃生门。';
        }
        return '【安全总监对讲机】：洗消与气体复测全部达标！穿过高压逃生门踏入雨夜室外厂区通道（R5）。';
      }
    },

    room4: {
      id: 'room4',
      index: 5,
      code: 'ROOM 05 / 05',
      title: '厂区夜间应急通道',
      entryNarration: '已冲出室内车间！暴雨夜中前方有三条通道：右侧是宽阔的东南主大门（日常通往公路），正前方是封闭避雨的地下管廊捷径，左侧是露天且需爬钢梯的高架平台。请先观测高杆风向标并结合《氯气 SDS》自主抉择！',
      guide: {
        stage: 'STAGE 05 / 05 · 最终撤离引导',
        subtitle: '先看风向标 → 回顾氯气密度特性 → 从三条撤离通道中自主抉择',
        situation: '已冲出室内进入暴雨夜厂区！前方有「西北高架平台」「地下封闭管廊」「东南主大门」三条撤离通道，现场情况复杂，请冷静判断：',
        steps: [
          { num: '01', loc: '中央高杆 · 红白风向标', title: '第一时间观测风向', desc: '先不要急着乱跑！抬头点击中央泛光灯下的「红白风向标」，看清风袋正在被风吹往哪个方向。' },
          { num: '02', loc: '顶部「📁 文档」', title: '结合氯气 SDS 自主研判', desc: '打开文档回看《氯气 SDS》中氯气相对空气的轻重特性，推理毒气会顺风飘向哪边、会在哪类地形积聚。' },
          { num: '03', loc: '左 / 中 / 右 三条通道', title: '切勿盲从，选出安全路线', desc: '不要轻信对讲杂音中的直觉说法！综合风向与地形高低，自主选择最安全的一条撤离通道前往。' },
          { num: '04', loc: '安全集合点 · 应急专线', title: '勾选完整要素报警通关', desc: '安全抵达集合点后，勾选规范应急报警必须汇报的关键信息，即可完成演练并录入排行榜！' }
        ]
      },
      hotspots: [
        { id: 'r4_windsock', label: '红白风向标', solvedWhen: function (s) { return s.flags.r4WindChecked; } },
        { id: 'r4_upwind', label: '西北高架平台', solvedWhen: function (s) { return s.flags.escaped; } },
        { id: 'r4_culvert', label: '地下封闭管廊' },
        { id: 'r4_downwind', label: '东南主大门（常规出口）' }
      ],
      getHint: function (s) {
        if (!s.flags.r4WindChecked) {
          return '【安全总监对讲机】：抬头看中央泛光灯下的红白风向标！风袋正被强劲西北风吹向右侧（东南方）。';
        }
        return '【安全总监对讲机】：氯气比空气重约 2.5 倍，会顺风贴地并在地下管廊沉积！切勿贸然走入右侧东南大门或中间地下管廊——立刻沿左侧钢梯登上「西北上风向高地平台」！';
      }
    }
  };

  Sector7.ROOM_ORDER = ['room1', 'room2', 'room_hazmat', 'room3', 'room4'];
})(window);
