import { ShowcaseStop } from '../types';

/**
 * 1:1 严格对齐 n109_city_map.html 的世界坐标系 (1800 x 1200 -> 540m x 360m)
 */
export const MAP_WORLD_W = 1800;
export const MAP_WORLD_H = 1200;
export const MAP_TO_3D_SCALE = 0.3;

export function mapToWorld(mx: number, my: number): [number, number] {
  return [(mx - 900) * MAP_TO_3D_SCALE, (my - 600) * MAP_TO_3D_SCALE];
}

export function worldToMap(wx: number, wz: number): [number, number] {
  return [wx / MAP_TO_3D_SCALE + 900, wz / MAP_TO_3D_SCALE + 600];
}

export function getWestCoastMapX(my: number): number {
  return (
    205 +
    Math.sin(my * 0.0065) * 45 +
    (my > 650 ? (my - 650) * 0.12 : 0) -
    (my < 420 ? (420 - my) * 0.25 : 0)
  );
}

export function getSouthCoastMapY(mx: number): number {
  return 1135 + Math.sin(mx * 0.005) * 28 - (mx < 600 ? (600 - mx) * 0.06 : 0);
}

export const CHARON_CANAL_MAP_PTS: Array<[number, number]> = [
  [180, 625],
  [460, 625],
  [760, 655],
  [845, 800],
  [875, 1150]
];

export const WEST_DOCK_PIERS_MAP: Array<[number, number, number, number]> = [
  [155, 745, 95, 14],
  [145, 780, 105, 16],
  [152, 818, 98, 14],
  [162, 855, 88, 14]
];

export const MAP_ROADS = {
  expressway: [
    [
      [1120, -20],
      [1095, 120],
      [1045, 235],
      [1025, 360],
      [1015, 585],
      [1035, 810],
      [1165, 960],
      [1480, 1020],
      [1820, 1005]
    ],
    [
      [1045, 235],
      [840, 290],
      [640, 335],
      [440, 415],
      [320, 520],
      [270, 680]
    ]
  ] as Array<Array<[number, number]>>,
  arterials: [
    // 乌梅尔塔街 (Umerta Street - 东西向主干道)
    [
      [255, 485],
      [520, 470],
      [740, 468],
      [910, 510],
      [1130, 475],
      [1410, 460],
      [1660, 480]
    ],
    // 中心南北迎宾大道 (穿过索隆环岛)
    [
      [910, 275],
      [910, 585],
      [945, 835],
      [965, 1100]
    ],
    // 卡戎脊线干道 (跨过运河桥连接中心区与西区码头)
    [
      [910, 585],
      [760, 710],
      [600, 775],
      [435, 805],
      [275, 805]
    ],
    // 卡戎南环路 (串联卡戎西区、竞技场、老爷车行、盖亚与废弃工厂)
    [
      [455, 735],
      [560, 875],
      [725, 900],
      [655, 1045],
      [385, 1005],
      [315, 875]
    ],
    // 东北高地盘山道 (通往老大客厅)
    [
      [1095, 120],
      [1235, 195],
      [1375, 270],
      [1490, 360],
      [1410, 460]
    ],
    // 西北高地盘山道 (通往暗点基地)
    [
      [640, 335],
      [535, 285],
      [425, 245],
      [300, 280],
      [320, 520]
    ],
    // 中心南侧夜生活与格斗场大道
    [
      [910, 585],
      [1095, 695],
      [1320, 745],
      [1540, 710]
    ]
  ] as Array<Array<[number, number]>>,
  secondary: [
    [[520, 365], [520, 595]],
    [[650, 345], [650, 610]],
    [[780, 315], [780, 635]],
    [[1130, 360], [1130, 820]],
    [[1265, 355], [1265, 845]],
    [[1470, 460], [1470, 865]],
    [[460, 560], [835, 585]],
    [[1015, 635], [1510, 620]],
    [[1030, 780], [1475, 825]],
    // 奇物工坊旁无照明暗巷
    [[590, 375], [590, 468]],
    // 卡戎内部街巷网
    [[365, 680], [365, 975]],
    [[495, 660], [495, 985]],
    [[645, 670], [645, 995]],
    [[770, 740], [770, 1040]],
    [[300, 710], [760, 710]],
    [[310, 870], [785, 875]],
    [[340, 955], [755, 965]]
  ] as Array<Array<[number, number]>>,
  rail: [
    [
      [255, 825],
      [320, 945],
      [385, 1015],
      [510, 1085],
      [740, 1110]
    ]
  ] as Array<Array<[number, number]>>
};

export function distToSegment2D(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function distToPolyline2D(px: number, py: number, pts: Array<[number, number]>): number {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment2D(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < minD) minD = d;
  }
  return minD;
}

export function isMapWater(mx: number, my: number): boolean {
  if (mx < getWestCoastMapX(my)) return true;
  if (my > getSouthCoastMapY(mx)) return true;
  if (distToPolyline2D(mx, my, CHARON_CANAL_MAP_PTS) < 21) return true;
  return false;
}

/**
 * 计算 3D 世界坐标处的地表基准高程（含陆地基座 y=0.85 及北麓双高地、东麓山丘起伏）
 */
export function getTerrainElevation(wx: number, wz: number): number {
  const [mx, my] = worldToMap(wx, wz);
  let base = 0.85;

  // 1. 西北暗点基地高地 (cx: 425, cy: 225)
  const nwDx = (mx - 425) / 215;
  const nwDy = (my - 225) / 118;
  const nwR2 = nwDx * nwDx + nwDy * nwDy;
  if (nwR2 < 1.0) {
    const k = 1.0 - nwR2;
    base = Math.max(base, 0.85 + k * k * 13.6);
  }

  // 2. 东北老大客厅高地 (cx: 1375, cy: 245)
  const neDx = (mx - 1375) / 205;
  const neDy = (my - 245) / 112;
  const neR2 = neDx * neDx + neDy * neDy;
  if (neR2 < 1.0) {
    const k = 1.0 - neR2;
    base = Math.max(base, 0.85 + k * k * 12.6);
  }

  // 3. 正北远景山脊 (cx: 880, cy: 85)
  const nDx = (mx - 880) / 270;
  const nDy = (my - 85) / 95;
  const nR2 = nDx * nDx + nDy * nDy;
  if (nR2 < 1.0) {
    const k = 1.0 - nR2;
    base = Math.max(base, 0.85 + k * k * 9.5);
  }

  // 4. 东侧禁猎区林山缓坡 (cx: 1685, cy: 820)
  const eDx = (mx - 1685) / 185;
  const eDy = (my - 820) / 260;
  const eR2 = eDx * eDx + eDy * eDy;
  if (eR2 < 1.0) {
    const k = 1.0 - eR2;
    base = Math.max(base, 0.85 + k * k * 10.2);
  }

  return base;
}

/**
 * N109 区 2 组全景机位 + 17 处 Wiki 具名地标（与 n109_city_map.html 坐标及 Wiki 考据完全一致）
 */
export const SHOWCASE_STOPS: ShowcaseStop[] = [
  {
    id: 'aerial-overview',
    name: 'N109 全区航拍俯瞰',
    enName: 'N109 ZONE // CARTOGRAPHIC AERIAL',
    category: 'overview',
    subRegion: '临空市西北 · 永夜都会全景',
    canon: true,
    mapCoord: [910, 585],
    target: [12.0, 46.0, -16.0],
    cameraPos: [-24.0, 112.0, 262.0],
    accentColor: '#ff3358',
    elevationTag: 'ALT 360m · 1:1 地图对齐',
    description:
      '严格对齐 N109 考据地图构建的永夜三维法外之城：正中为索隆酒店环岛与中心摩天楼群，卡戎运河蜿蜒切分西南卡戎黑市与中心区，西北与东北高地分别矗立暗点基地与老大客厅，南岸跨湾斜拉大桥横卧暗黑海面。',
    highlights: [
      '左键 360° 旋转 · 右键平移 · 滚轮无级缩放',
      '1:1 还原西港四栈桥、卡戎运河、临空高架与乌梅尔塔街',
      '点击任意 3D 地标锚点或右上角制图小地图推进特写'
    ]
  },
  {
    id: 'blood-moon-vista',
    name: '临空高速关卡 · 血月天际线',
    enName: 'LINKON EXPWY // 86/99 BLOOD MOON VISTA',
    category: 'overview',
    subRegion: '东南禁猎区公路交界',
    canon: true,
    mapCoord: [1585, 1015],
    target: [10.0, 52.0, -10.0],
    cameraPos: [226.0, 24.0, 168.0],
    accentColor: '#f43f5e',
    elevationTag: 'BORDER 86/99 · 经典实机机位',
    description:
      '复刻实机开场经典远景构图：立于东南幽暗密林与蜿蜒高架公路交界处，前景耸立 86/99 乌鸦徽记全息警告关卡，跨湾斜拉大桥横卧海面，远处摩天尖塔群刺破靛紫夜雾直指暗红血月。',
    highlights: [
      '还原“血月 + 摩天楼群 + 斜拉大桥 + 高架灯带 + 86/99 全息牌”构图',
      '层叠峡谷靛紫雾气与湿润路面真实镜面反射',
      '连接临空市与 N109 区的交通咽喉'
    ]
  },
  {
    id: 'solon-hotel',
    name: '索隆酒店',
    enName: 'SOLON HOTEL // CENTRAL HEART',
    category: 'core',
    subRegion: 'CENTRAL HEART · N109 正中心环岛',
    canon: true,
    mapCoord: [910, 585],
    target: [3.0, 24.0, -4.5],
    cameraPos: [-36.0, 42.0, 44.0],
    accentColor: '#f59e0b',
    elevationTag: 'CANON · 中心环岛核心',
    description:
      'Wiki 明确记载位于“N109 区正中心 (at the heart of the N109 Zone)”。八角黑金新古典摩天塔楼坐镇中心环岛，门廊立有“Myriad of Nights”迎宾牌，外侧近乎全透明的观光电梯直通迷雾笼罩的废弃 EVER 实验天台。',
    highlights: [
      '八角黑金竖肋塔身 + 外置透明发光观光电梯井',
      '迷雾天台保留灾变前 EVER 金属天线与废弃实验装置',
      '支持切入【黑金芯核拍卖大厅】3D 室内微缩剖面'
    ],
    cutawayId: 'solon-interior'
  },
  {
    id: 'onychinus-base',
    name: '暗点基地',
    enName: 'ONYCHINUS BASE // NW RIDGE',
    category: 'onychinus',
    subRegion: 'NORTHWEST RIDGE · 西北高地防卫庄园',
    canon: true,
    mapCoord: [425, 245],
    target: [-142.5, 26.0, -106.5],
    cameraPos: [-98.0, 46.0, -56.0],
    accentColor: '#ef4444',
    elevationTag: 'CANON · 独立于老大客厅',
    description:
      '暗点组织 (Onychinus) 的核心大本营与秦彻居所，盘踞在西北高地独立盘山防御围墙内，俯瞰全城。包含基地正门、军火库、拳击馆、宝石库与秦彻悬挑私邸翼楼（Wiki 明确其与“老大客厅”并非同一地点）。',
    highlights: [
      '外围装甲防御围墙、警戒探照灯与哥特粗野主义多翼主堡',
      '悬挑观景翼楼配专属停机坪与猩红鸦徽门楼',
      '支持切入【秦彻卧室与军火展示墙】室内微缩剖面'
    ],
    cutawayId: 'onychinus-interior'
  },
  {
    id: 'bosss-parlor',
    name: '老大客厅',
    enName: '"BOSS\'S PARLOR" // NE HEIGHTS',
    category: 'onychinus',
    subRegion: 'NORTHEAST HEIGHTS · 东北高地独立厅堂',
    canon: true,
    mapCoord: [1375, 270],
    target: [142.5, 22.0, -99.0],
    cameraPos: [104.0, 38.0, -58.0],
    accentColor: '#ef4444',
    elevationTag: 'CANON · 独立会客殿堂',
    description:
      '女主与秦彻首次一对一正面交锋的会客场所。Wiki 明确考据此处不在暗点基地内部，独立坐落于东北高地。透过高耸拱窗可见厅内三级台阶王座、环行星装饰灯与黑白条纹大理石地面。',
    highlights: [
      '独立于西北基地的东北山脊新哥特暗黑殿堂',
      '三级抬高王座平台、行星环灯具与双杯酒桌细节',
      '支持切入【老大客厅王座厅堂】3D 室内微缩剖面'
    ],
    cutawayId: 'parlor-interior'
  },
  {
    id: 'umerta-street',
    name: '乌梅尔塔街',
    enName: 'UMERTA STREET // CENTRAL ARTERIAL',
    category: 'core',
    subRegion: 'CENTRAL ARTERIAL · 东西向具名主干道',
    canon: false,
    mapCoord: [710, 472],
    target: [-57.0, 8.0, -38.4],
    cameraPos: [-96.0, 22.0, -24.0],
    accentColor: '#cbd5e1',
    elevationTag: 'ARTERIAL · 核心霓虹干道',
    description:
      'Wiki 唯一具名收录的 N109 街道，作为横贯中心城区的东西向主干道，串联奇物工坊、克里斯古董奇物店、索隆酒店中心环岛与大中心，雨夜潮湿沥青路面映出两侧高楼冷蓝与绯红霓虹。',
    highlights: [
      '横贯中心城区的宽阔双向车行道与发光人行横道',
      '雨后积水柏油微表面真实反射沿街霓虹招牌',
      '北侧分支直通奇物工坊与无照明暗巷'
    ]
  },
  {
    id: 'odd-workshop',
    name: '奇物工坊',
    enName: 'ODD WORKSHOP // EVOL & PROTOCORE LAB',
    category: 'core',
    subRegion: 'WEST CENTRAL · 乌梅尔塔街北侧暗巷旁',
    canon: false,
    mapCoord: [615, 395],
    target: [-85.5, 8.5, -61.5],
    cameraPos: [-112.0, 20.0, -34.0],
    accentColor: '#38bdf8',
    elevationTag: '2F LAB · 紧邻无灯暗巷',
    description:
      '灾变前原为机器人公司，废弃后被 Philip 改造为双层流浪体与芯核研究工坊。外墙带有冷青色斜向灯带与工业高窗，西侧紧贴一条完全无照明的幽深暗巷（秦彻曾将女主留在此暗巷中）。',
    highlights: [
      '还原 Wiki 实景图的冷青白斜向 LED 灯带与重工防爆墙',
      '西侧紧邻无路灯幽暗窄巷，对比鲜明',
      '支持切入【Evol 共鸣椅与稳定器工坊】室内微缩剖面'
    ],
    cutawayId: 'workshop-interior'
  },
  {
    id: 'kris-antiques',
    name: '克里斯古董奇物店',
    enName: "KRIS'S ANTIQUES & ODDITIES",
    category: 'core',
    subRegion: 'CENTRAL MARKET · 乌梅尔塔街临街商铺',
    canon: false,
    mapCoord: [820, 420],
    target: [-24.0, 7.0, -54.0],
    cameraPos: [-46.0, 17.0, -28.0],
    accentColor: '#fbbf24',
    elevationTag: 'SHOPFRONT · 古董奇物秘铺',
    description:
      '位于乌梅尔塔街北侧临街建筑群中的特色古董与奇异物件商铺。深胡桃木与黄铜雕花橱窗在冷峻摩天楼阴影下透出神秘暖琥珀光芒，陈列着灾变前钟表与奇异藏品。',
    highlights: [
      '复古黄铜拱形展示橱窗与雕花铁艺招牌',
      '暖金橱窗灯光在门前湿润石板路投下柔和暖斑',
      '毗邻索隆中心环岛西北象限'
    ]
  },
  {
    id: 'grand-center',
    name: '大中心',
    enName: 'GRAND CENTER // OASIS & GLADE ATRIUM',
    category: 'core',
    subRegion: 'EAST CENTRAL · 核心商业综合体',
    canon: false,
    mapCoord: [1125, 515],
    target: [67.5, 14.0, -25.5],
    cameraPos: [32.0, 30.0, 18.0],
    accentColor: '#fb7185',
    elevationTag: 'COMPLEX · 商业中庭地标',
    description:
      '索隆酒店东侧的大型综合商业街区地标，包含下沉中庭广场、圆弧黑曜石玻璃幕墙转角（OASIS 旗舰店）、拱顶天幕商业长廊（GLADE）以及高耸的全息流光蝶翼巨幕。',
    highlights: [
      '圆弧黑曜石悬挑玻璃幕墙与立体发光字牌',
      '紫晶玻璃拱顶商业连廊与巨幅全息投影广告屏',
      '东侧紧贴穿城而过的临空高架快速路'
    ]
  },
  {
    id: 'concert-hall',
    name: '音乐厅',
    enName: 'CONCERT HALL // N109 PHILHARMONIC',
    category: 'core',
    subRegion: 'EAST DISTRICT · 东部文化广场',
    canon: false,
    mapCoord: [1380, 505],
    target: [144.0, 10.5, -28.5],
    cameraPos: [112.0, 21.0, 14.0],
    accentColor: '#d4a53e',
    elevationTag: 'NEO-CLASSICAL OPERA · 新古典暗黑歌剧院',
    description:
      '坐落于中心城区东部文化广场的 N109 暗黑新古典主义交响歌剧院。高耸的六柱黑曜石柱廊、重檐 Art-Deco 阶梯山墙、正门大台阶与铜肋暗锌折檐屋顶尽显法外都会的庄严奢华。',
    highlights: [
      '六柱黑石凹槽宏伟柱廊、大台阶与香槟金铜饰雨棚',
      '黑金正交石材主殿、3D 突柱扶壁与铜肋折檐屋顶',
      '后置声学舞台塔楼与克制暖金门厅光影层次'
    ]
  },
  {
    id: 'elysium',
    name: '极乐（酒吧/赌场）',
    enName: 'ELYSIUM, THE TRUE PARADISE',
    category: 'core',
    subRegion: 'SOUTH CENTRAL · 夜生活情报街区',
    canon: false,
    mapCoord: [1095, 695],
    target: [58.5, 9.0, 28.5],
    cameraPos: [28.0, 21.0, 62.0],
    accentColor: '#f59e0b',
    elevationTag: 'OPENS 10 PM · 酒吧与赌场',
    description:
      '由 Aislinn 经营的地下酒吧与赌场，每晚 10 点准时营业，付费即可购买暗网情报。外立面点缀酒桶雨棚、涂鸦墙面与昏黄琥珀霓虹；内部设有绿绒扑克桌、轮盘赌桌与巴洛克油画壁炉。',
    highlights: [
      '复古转角铜穹顶俱乐部、酒桶装饰雨棚与街头涂鸦元素',
      '昏黄暖光与紫红霓虹交织的夜生活街角氛围',
      '支持切入【绿绒牌桌、轮盘与壁炉】3D 室内微缩剖面'
    ],
    cutawayId: 'elysium-interior'
  },
  {
    id: 'fighting-arena',
    name: '格斗场',
    enName: 'FIGHTING ARENA // SOUTHEAST RING',
    category: 'core',
    subRegion: 'SOUTHEAST · 东南部地下格斗馆',
    canon: false,
    mapCoord: [1320, 745],
    target: [126.0, 11.0, 43.5],
    cameraPos: [92.0, 28.0, 82.0],
    accentColor: '#94a3b8',
    elevationTag: 'ENCLOSED OVAL · 独立格斗场',
    description:
      'Wiki 独立收录于 N109 地点列表的封闭式椭圆形地下格斗场馆（独立于西南区的卡戎竞技场）。厚重金属折板穹顶环绕暗红呼吸灯带，入口处聚集着深夜观赛人群车队。',
    highlights: [
      '封闭式椭圆形重金属肋架穹顶与下沉式入口阶梯',
      '环绕式猩红冷白双色竞技探照灯环',
      '与西南区卡戎竞技场遥相呼应'
    ]
  },
  {
    id: 'west-docks',
    name: '西区码头',
    enName: 'WEST DISTRICT DOCKS // CHARON HARBOR',
    category: 'charon',
    subRegion: 'CHARON · SW · 西侧深水港栈桥',
    canon: true,
    mapCoord: [270, 800],
    target: [-189.0, 12.0, 60.0],
    cameraPos: [-138.0, 32.0, 108.0],
    accentColor: '#06b6d4',
    elevationTag: 'CANON · 四栈桥与动态岸吊',
    description:
      'Wiki 明确归属西南区卡戎的水运集散口岸：四座货运栈桥伸入西港暗黑水域，三台参天龙门岸吊正将集装箱从靠泊货轮循环吊运至岸上堆场，重型半挂卡车双远光灯刺破海港冷雾。',
    highlights: [
      '严格对应地图的四座伸海货运栈桥与防波堤航标灯',
      '动态摇摆货轮 + 龙门吊小车自动抓箱装卸循环',
      '还原实景图中的浓雾远光半挂重卡与货运铁轨起点'
    ]
  },
  {
    id: 'charon-west',
    name: '卡戎西区',
    enName: 'CHARON WEST // ROOFTOP SIGN & BAZAAR',
    category: 'charon',
    subRegion: 'CHARON · SW · 黑市核心与巨型字牌',
    canon: true,
    mapCoord: [455, 735],
    target: [-133.5, 13.0, 40.5],
    cameraPos: [-168.0, 26.0, 78.0],
    accentColor: '#06b6d4',
    elevationTag: 'CANON · 巨型 CHARON 钢架牌',
    description:
      'N109 最大交易枢纽“卡戎”的西部分区，紧邻西区码头与运河南岸。仓储大楼屋顶耸立着 Wiki 标志性的巨型红边立体钢架【CHARON】字牌，底层错层集装箱暗巷还原 OOOO 四圆环门头与黄色盲道砖。',
    highlights: [
      '1:1 复刻 Wiki 图中的楼顶巨型红光镶边 CHARON 钢桁架字牌',
      '底层错层集装箱黑市暗巷、OOOO 四圆环灯与湿滑盲道',
      '北临卡戎运河西段水道与跨河钢桥'
    ]
  },
  {
    id: 'charon-east',
    name: '卡戎东区',
    enName: 'CHARON EAST // CANAL GATEWAY MARKET',
    category: 'charon',
    subRegion: 'CHARON · SW · 运河东侧交易门户',
    canon: true,
    mapCoord: [725, 745],
    target: [-52.5, 10.0, 43.5],
    cameraPos: [-16.0, 26.0, 78.0],
    accentColor: '#06b6d4',
    elevationTag: 'CANON · 跨运河交易集市',
    description:
      '卡戎交易枢纽的东部分区，紧贴蜿蜒的卡戎运河并借跨河大桥衔接索隆中心城区。多层铁艺连廊集市灯火通明，从机密情报到奇珍异宝皆在此暗中流转。',
    highlights: [
      '紧邻卡戎运河主航道与跨河拱桥入口门楼',
      '多层空中钢构连廊、全息黑市招贴与冷青霓虹',
      '连接中心城区与卡戎腹地的必经咽喉'
    ]
  },
  {
    id: 'charon-arena',
    name: '卡戎竞技场',
    enName: 'CHARON ARENA // ZOION HUNT STADIUM',
    category: 'charon',
    subRegion: 'CHARON · SW · 卡戎腹地核心竞技场',
    canon: true,
    mapCoord: [560, 875],
    target: [-102.0, 15.0, 82.5],
    cameraPos: [-146.0, 36.0, 124.0],
    accentColor: '#06b6d4',
    elevationTag: 'CANON · 倒锥全息巨幕',
    description:
      '位于卡戎腹地的大型椭圆形竞技场（Zoion Hunt 举办地），明确与“午夜·极速老爷车行”相邻。16 根粗野主义外倾混凝土肋柱环抱碗状看台，中央悬浮倒锥形全息巨幕与双环猩红 LED 灯带。',
    highlights: [
      '还原 Wiki 实景图的倒锥形悬浮全息投影幕与双层红光环',
      '16 肋椭圆形碗状竞技场结构与紫蓝舞台光束',
      '东侧紧邻午夜·极速老爷车行'
    ]
  },
  {
    id: 'midnight-cars',
    name: '午夜·极速老爷车行',
    enName: 'MIDNIGHT - VELOCITY VINTAGE CARS',
    category: 'charon',
    subRegion: 'CHARON · SW · 紧邻卡戎竞技场',
    canon: true,
    mapCoord: [725, 900],
    target: [-52.5, 8.0, 90.0],
    cameraPos: [-22.0, 20.0, 122.0],
    accentColor: '#a855f7',
    elevationTag: 'CANON · 店主疑似秦彻',
    description:
      'Wiki 明确记载“紧邻卡戎竞技场 (near the Charon Arena)”，店主疑似为秦彻 (Sylus?)。入口立有布满弹孔的沙漠公路主题彩绘背景墙与两盏复古暖光街灯，内部如迷宫般停放着 Sylvernos 与 Phantom Zero 等经典古董跑车。',
    highlights: [
      '还原布满弹孔的沙漠公路主题入口背景墙与成对复古街灯',
      '通透弧形工业玻璃展厅陈列多辆银黑与午夜紫复古老爷车',
      '支持切入【复古街灯吧台与古董车迷宫】3D 室内微缩剖面'
    ],
    cutawayId: 'vintage-cars-interior'
  },
  {
    id: 'abandoned-factory',
    name: '废弃工厂',
    enName: '"ABANDONED FACTORY" // RAIL TERMINUS',
    category: 'charon',
    subRegion: 'CHARON · SW · 货运铁路尽头工业区',
    canon: true,
    mapCoord: [385, 1005],
    target: [-154.5, 10.0, 121.5],
    cameraPos: [-194.0, 28.0, 158.0],
    accentColor: '#06b6d4',
    elevationTag: 'CANON · 锯齿厂房与断头轨',
    description:
      '位于卡戎西南角货运铁路尽头的废弃工业厂区。大型多跨锯齿天窗锈蚀厂房、巨型化工储罐群与红蓝旧集装箱交错耸立，高挂工矿探照灯在潮湿铁轨上投下冷白丁达尔光锥。',
    highlights: [
      '多跨锯齿采光顶钢结构旧厂房与双圆柱化工储罐',
      '自西区码头延伸而来的工业货运铁轨在此断头终结',
      '露天龙门架、红蓝锈蚀集装箱阵列与冷雾光束'
    ]
  },
  {
    id: 'gaia-research',
    name: '盖亚研究中心',
    enName: 'GAIA RESEARCH CENTER // WATERFRONT LAB',
    category: 'charon',
    subRegion: 'CHARON · SW · 南部滨水科研园区',
    canon: true,
    mapCoord: [655, 1045],
    target: [-73.5, 12.0, 133.5],
    cameraPos: [-36.0, 28.0, 172.0],
    accentColor: '#06b6d4',
    elevationTag: 'CANON · H 型对称科研群',
    description:
      '坐落于卡戎南部滨水岸线的几何对称式多翼科研建筑群。严格按地图 H 型平面打造东西双实验翼楼与中央高空玻璃连廊，围合院落内封存着泛出危险猩红光芒的实验培养舱阵列。',
    highlights: [
      '1:1 对应地图 H 型双翼科研主楼 + 中央悬空玻璃连廊',
      '院落封锁隔离带与发光猩红生化培养舱阵列',
      '南临暗黑海湾与跨湾斜拉大桥西侧水域'
    ]
  }
];
