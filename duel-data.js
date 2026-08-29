"use strict";

// 每局从一组中抽取 2 条较熟悉名句与 8 条中等难度名句。
// 此文件只由服务器加载，不发送诗句与作者的对应关系给浏览器。
const DUEL_SETS = [
  {
    id: "high-tang",
    title: "盛唐风骨",
    authors: ["李白", "杜甫", "王维", "孟浩然", "王昌龄", "岑参", "高适", "李商隐"],
    lines: [
      { id: "ht-01", text: "洛阳亲友如相问，一片冰心在玉壶。", author: "王昌龄", familiar: true },
      { id: "ht-02", text: "行到水穷处，坐看云起时。", author: "王维", familiar: true },
      { id: "ht-03", text: "莫愁前路无知己，天下谁人不识君。", author: "高适", familiar: true },
      { id: "ht-04", text: "山随平野尽，江入大荒流。", author: "李白" },
      { id: "ht-05", text: "星垂平野阔，月涌大江流。", author: "杜甫" },
      { id: "ht-06", text: "气蒸云梦泽，波撼岳阳城。", author: "孟浩然" },
      { id: "ht-07", text: "瀚海阑干百丈冰，愁云惨淡万里凝。", author: "岑参" },
      { id: "ht-08", text: "战士军前半死生，美人帐下犹歌舞。", author: "高适" },
      { id: "ht-09", text: "沧海月明珠有泪，蓝田日暖玉生烟。", author: "李商隐" },
      { id: "ht-10", text: "江流天地外，山色有无中。", author: "王维" },
      { id: "ht-11", text: "露从今夜白，月是故乡明。", author: "杜甫" },
      { id: "ht-12", text: "青海长云暗雪山，孤城遥望玉门关。", author: "王昌龄" }
    ]
  },
  {
    id: "middle-late-tang",
    title: "中晚唐诗阵",
    authors: ["白居易", "元稹", "刘禹锡", "柳宗元", "韩愈", "李贺", "杜牧", "温庭筠"],
    lines: [
      { id: "mlt-01", text: "沉舟侧畔千帆过，病树前头万木春。", author: "刘禹锡", familiar: true },
      { id: "mlt-02", text: "天街小雨润如酥，草色遥看近却无。", author: "韩愈", familiar: true },
      { id: "mlt-03", text: "商女不知亡国恨，隔江犹唱后庭花。", author: "杜牧", familiar: true },
      { id: "mlt-04", text: "可怜身上衣正单，心忧炭贱愿天寒。", author: "白居易" },
      { id: "mlt-05", text: "诚知此恨人人有，贫贱夫妻百事哀。", author: "元稹" },
      { id: "mlt-06", text: "回看天际下中流，岩上无心云相逐。", author: "柳宗元" },
      { id: "mlt-07", text: "女娲炼石补天处，石破天惊逗秋雨。", author: "李贺" },
      { id: "mlt-08", text: "鸡声茅店月，人迹板桥霜。", author: "温庭筠" },
      { id: "mlt-09", text: "旧时王谢堂前燕，飞入寻常百姓家。", author: "刘禹锡" },
      { id: "mlt-10", text: "黑云压城城欲摧，甲光向日金鳞开。", author: "李贺" },
      { id: "mlt-11", text: "一道残阳铺水中，半江瑟瑟半江红。", author: "白居易" },
      { id: "mlt-12", text: "山石荦确行径微，黄昏到寺蝙蝠飞。", author: "韩愈" }
    ]
  },
  {
    id: "song-ci",
    title: "两宋词心",
    authors: ["晏殊", "柳永", "苏轼", "秦观", "周邦彦", "李清照", "辛弃疾", "姜夔"],
    lines: [
      { id: "sc-01", text: "无可奈何花落去，似曾相识燕归来。", author: "晏殊", familiar: true },
      { id: "sc-02", text: "两情若是久长时，又岂在朝朝暮暮。", author: "秦观", familiar: true },
      { id: "sc-03", text: "众里寻他千百度，蓦然回首，那人却在，灯火阑珊处。", author: "辛弃疾", familiar: true },
      { id: "sc-04", text: "满目山河空念远，落花风雨更伤春。", author: "晏殊" },
      { id: "sc-05", text: "渐霜风凄紧，关河冷落，残照当楼。", author: "柳永" },
      { id: "sc-06", text: "试问岭南应不好，却道，此心安处是吾乡。", author: "苏轼" },
      { id: "sc-07", text: "郴江幸自绕郴山，为谁流下潇湘去。", author: "秦观" },
      { id: "sc-08", text: "叶上初阳干宿雨，水面清圆，一一风荷举。", author: "周邦彦" },
      { id: "sc-09", text: "染柳烟浓，吹梅笛怨，春意知几许。", author: "李清照" },
      { id: "sc-10", text: "把吴钩看了，栏杆拍遍，无人会，登临意。", author: "辛弃疾" },
      { id: "sc-11", text: "二十四桥仍在，波心荡、冷月无声。", author: "姜夔" },
      { id: "sc-12", text: "莫听穿林打叶声，何妨吟啸且徐行。", author: "苏轼" }
    ]
  },
  {
    id: "song-shi",
    title: "宋诗清议",
    authors: ["欧阳修", "王安石", "苏轼", "黄庭坚", "陆游", "杨万里", "范成大", "朱熹"],
    lines: [
      { id: "ss-01", text: "春风又绿江南岸，明月何时照我还。", author: "王安石", familiar: true },
      { id: "ss-02", text: "问渠那得清如许，为有源头活水来。", author: "朱熹", familiar: true },
      { id: "ss-03", text: "接天莲叶无穷碧，映日荷花别样红。", author: "杨万里", familiar: true },
      { id: "ss-04", text: "始知锁向金笼听，不及林间自在啼。", author: "欧阳修" },
      { id: "ss-05", text: "一水护田将绿绕，两山排闼送青来。", author: "王安石" },
      { id: "ss-06", text: "溪声便是广长舌，山色岂非清净身。", author: "苏轼" },
      { id: "ss-07", text: "桃李春风一杯酒，江湖夜雨十年灯。", author: "黄庭坚" },
      { id: "ss-08", text: "小楼一夜听春雨，深巷明朝卖杏花。", author: "陆游" },
      { id: "ss-09", text: "日长睡起无情思，闲看儿童捉柳花。", author: "杨万里" },
      { id: "ss-10", text: "新筑场泥镜面平，家家打稻趁霜晴。", author: "范成大" },
      { id: "ss-11", text: "正入万山圈子里，一山放过一山拦。", author: "杨万里" },
      { id: "ss-12", text: "横看成岭侧成峰，远近高低各不同。", author: "苏轼" }
    ]
  },
  {
    id: "wei-jin",
    title: "汉魏六朝",
    authors: ["曹操", "曹植", "阮籍", "陶渊明", "谢灵运", "鲍照", "谢朓", "庾信"],
    lines: [
      { id: "wj-01", text: "月明星稀，乌鹊南飞。绕树三匝，何枝可依。", author: "曹操", familiar: true },
      { id: "wj-02", text: "采菊东篱下，悠然见南山。", author: "陶渊明", familiar: true },
      { id: "wj-03", text: "翩若惊鸿，婉若游龙。", author: "曹植", familiar: true },
      { id: "wj-04", text: "老骥伏枥，志在千里；烈士暮年，壮心不已。", author: "曹操" },
      { id: "wj-05", text: "捐躯赴国难，视死忽如归。", author: "曹植" },
      { id: "wj-06", text: "夜中不能寐，起坐弹鸣琴。", author: "阮籍" },
      { id: "wj-07", text: "云无心以出岫，鸟倦飞而知还。", author: "陶渊明" },
      { id: "wj-08", text: "池塘生春草，园柳变鸣禽。", author: "谢灵运" },
      { id: "wj-09", text: "泻水置平地，各自东西南北流。", author: "鲍照" },
      { id: "wj-10", text: "余霞散成绮，澄江静如练。", author: "谢朓" },
      { id: "wj-11", text: "落其实者思其树，饮其流者怀其源。", author: "庾信" },
      { id: "wj-12", text: "阳关万里道，不见一人归。", author: "庾信" }
    ]
  },
  {
    id: "yuan-ming-qing",
    title: "元明清余韵",
    authors: ["马致远", "元好问", "张养浩", "高启", "唐寅", "于谦", "杨慎", "纳兰性德", "龚自珍"],
    lines: [
      { id: "ymq-01", text: "枯藤老树昏鸦，小桥流水人家，古道西风瘦马。", author: "马致远", familiar: true },
      { id: "ymq-02", text: "粉骨碎身浑不怕，要留清白在人间。", author: "于谦", familiar: true },
      { id: "ymq-03", text: "人生若只如初见，何事秋风悲画扇。", author: "纳兰性德", familiar: true },
      { id: "ymq-04", text: "问世间，情是何物，直教生死相许。", author: "元好问" },
      { id: "ymq-05", text: "兴，百姓苦；亡，百姓苦。", author: "张养浩" },
      { id: "ymq-06", text: "雪满山中高士卧，月明林下美人来。", author: "高启" },
      { id: "ymq-07", text: "别人笑我太疯癫，我笑他人看不穿。", author: "唐寅" },
      { id: "ymq-08", text: "滚滚长江东逝水，浪花淘尽英雄。", author: "杨慎" },
      { id: "ymq-09", text: "青山依旧在，几度夕阳红。", author: "杨慎" },
      { id: "ymq-10", text: "浩荡离愁白日斜，吟鞭东指即天涯。", author: "龚自珍" },
      { id: "ymq-11", text: "我劝天公重抖擞，不拘一格降人材。", author: "龚自珍" },
      { id: "ymq-12", text: "夕阳西下，断肠人在天涯。", author: "马致远" }
    ]
  }
];

module.exports = { DUEL_SETS };
