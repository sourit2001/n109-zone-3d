export type AtmosphereMood = 'crimson-moon' | 'cold-harbor';

export type StopCategory = 'overview' | 'core' | 'charon' | 'onychinus';

export type DioramaCutawayId =
  | 'solon-interior'
  | 'onychinus-interior'
  | 'parlor-interior'
  | 'elysium-interior'
  | 'workshop-interior'
  | 'vintage-cars-interior';

export interface ShowcaseStop {
  id: string;
  name: string;
  enName: string;
  category: StopCategory;
  subRegion: string;
  /** Wiki 明确方位考据标记 */
  canon: boolean;
  /** 3D 世界锚点坐标 [x, y, z] */
  target: [number, number, number];
  /** 最佳观赏相机坐标 [x, y, z] */
  cameraPos: [number, number, number];
  /** 对应 n109_city_map.html 的 1800x1200 原始制图坐标 [mx, my] */
  mapCoord: [number, number];
  accentColor: string;
  elevationTag: string;
  description: string;
  highlights: string[];
  cutawayId?: DioramaCutawayId;
}

export interface PinScreenPosition {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  distance: number;
}
