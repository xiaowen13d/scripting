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
  mapKeyPrefix: "cache.mapKey.",
  mapSource: "cache.mapSource",
  streets: "map.streets",
  zoom: "map.zoom",
  mapStyle: "map.style",
  /** 当前 Scripting 版本是否支持给地图快照指定样式（true / false），未探测过时不存 */
  mapKitStyle: "cache.mapKitStyle",
  /** 快照的 scale = 3 参数是否生效（true / false），未探测过时不存 */
  mapScaleOk: "cache.mapScaleOk",
  mapFetchedAt: "cache.mapFetchedAt",
  mapLightPath: "cache.mapLightPath",
  mapDarkPath: "cache.mapDarkPath",
  /** 矢量地图缓存元信息（网格单元 / 文件路径 / 抓取时间） */
  vectorMap: "cache.vectorMap",
  /** Mapbox 访问令牌（可选，填了才启用 Mapbox 地图；留空则用 Esri 底图） */
  mapboxToken: "mapbox.token",
  /** Mapbox 样式（默认 mapbox/light-v11；可填自定义 username/styleid 以关闭地名标注） */
  mapboxStyle: "mapbox.style",
} as const;
