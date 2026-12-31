// 所有持久化键都集中在这里，主 App、小组件与 AppIntent 共用同一份。
export const KEYS = {
  token: "caiyun.token",
  /** 天气数据源：caiyun / china / openmeteo */
  source: "weather.source",
  /** 中国天气城市代码（9 位，默认北京 101010100） */
  chinaCityCode: "weather.chinaCityCode",
  name: "profile.name",
  emoji: "profile.emoji",
  face: "profile.face",
  avatarPath: "profile.avatarPath",
  weather: "cache.weather",
  place: "cache.place",
  location: "cache.location",
  geocodeAt: "cache.geocodeAt",
  streets: "map.streets",
  zoom: "map.zoom",
  mapStyle: "map.style",
  /** 矢量地图缓存元信息（网格单元 / 文件路径 / 抓取时间） */
  vectorMap: "cache.vectorMap",
  /** 最近一次 Overpass 抓取失败的时间（失败后退避，避免每轮都去撞超时） */
  vectorMapFail: "cache.vectorMapFailAt",
} as const;
