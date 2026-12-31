import { fetch, Path } from "scripting";
import type { CanvasRenderingContext } from "scripting";
import { KEYS } from "./keys";
import type { MapStyle } from "./map";

/**
 * 矢量地图：
 * 从 OpenStreetMap（Overpass API）取当前定位周边的道路 / 水系 / 绿地几何数据，
 * 再用 Canvas 按设计稿风格自己绘制 —— 米色底、白色道路、橙黄主干道、浅绿公园、浅蓝水面，
 * 仅保留可选道路标注。
 */

export type FeatureKind = "road" | "water" | "park";

export type MapFeature = {
  n?: string;
  k: FeatureKind;
  /** 道路等级 0~4（仅道路使用）：0 最窄，4 为高速 / 快速路 */
  c: number;
  /** 扁平坐标 [lat, lon, lat, lon, ...] */
  p: number[];
  /** 包围盒 [minLat, minLon, maxLat, maxLon]，用于视口裁剪 */
  b: [number, number, number, number];
};

export type VectorMapData = {
  /** 抓取时的中心点（仅作缓存标识） */
  lat: number;
  lon: number;
  fetchedAt: number;
  f: MapFeature[];
};

/** 每个点对应的地面距离（米）：数值越小，地图越放大 */
export const METERS_PER_POINT = 2;

const ROAD_TYPES =
  "motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service|" +
  "motorway_link|trunk_link|primary_link|secondary_link|tertiary_link";

// 公共 Overpass 实例，按顺序尝试
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

/** 道路几乎不变：同一网格内 12 小时不重复拉取 */
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
/** Overpass 失败后的退避时间：这段时间内不再重试，直接用旧缓存 */
const FAIL_BACKOFF_MS = 10 * 60 * 1000;
/** 缓存网格约 300 m */
const CELL_DEG = 0.003;
/** 数据版本：查询规则变化时递增，旧缓存自动失效 */
const VECTOR_VERSION = 3;

type CacheMeta = { cell: string; path: string; fetchedAt: number; radius?: number };

/** 覆盖整个视口所需的查询半径（米） */
export function mapRadius(width: number, height: number, mpp = METERS_PER_POINT): number {
  return Math.round((Math.hypot(width, height) / 2) * mpp + 150);
}

function cellKey(lat: number, lon: number): string {
  const la = (Math.round(lat / CELL_DEG) * CELL_DEG).toFixed(4);
  const lo = (Math.round(lon / CELL_DEG) * CELL_DEG).toFixed(4);
  return `${la},${lo}|v${VECTOR_VERSION}`;
}

function cacheDir(): string {
  return Path.join(FileManager.appGroupDocumentsDirectory, "weather-map-cache");
}

function cachePath(): string {
  return Path.join(cacheDir(), "vector-map.json");
}

export function readCached(): VectorMapData | null {
  const meta = Storage.get<CacheMeta>(KEYS.vectorMap);
  if (!meta?.path || !FileManager.existsSync(meta.path)) return null;
  try {
    const data = JSON.parse(FileManager.readAsStringSync(meta.path)) as VectorMapData;
    return data && Array.isArray(data.f) ? data : null;
  } catch {
    return null;
  }
}

function writeCache(data: VectorMapData, cell: string, radius: number) {
  try {
    if (!FileManager.existsSync(cacheDir())) FileManager.createDirectorySync(cacheDir(), true);
    FileManager.writeAsStringSync(cachePath(), JSON.stringify(data));
    Storage.set(KEYS.vectorMap, { cell, path: cachePath(), fetchedAt: Date.now(), radius } as CacheMeta);
  } catch (e: any) {
    console.log("vector map cache failed:", e?.message ?? e);
  }
}

/** 旧版位图底图（MapKit 快照 / Mapbox / Esri）遗留的 Storage 键，升级时清掉 */
const LEGACY_STORAGE_KEYS = [
  "cache.mapSource",
  "cache.mapFetchedAt",
  "cache.mapLightPath",
  "cache.mapDarkPath",
  "cache.mapKitStyle",
  "cache.mapScaleOk",
  "mapbox.token",
  "mapbox.style",
];

/**
 * 清理旧版底图留下的缓存：weather-map-cache 目录里除 vector-map.json 外的旧 PNG 快照（十几 MB），
 * 以及 cache.mapKey.* 等失效 Storage 键。可在 App 启动或手动刷新地图时调用。
 */
export function cleanupLegacyMapCache(): void {
  try {
    const dir = cacheDir();
    if (FileManager.existsSync(dir)) {
      for (const p of FileManager.readDirectorySync(dir)) {
        const name = p.split("/").pop() ?? p;
        if (name !== "vector-map.json") {
          try {
            FileManager.removeSync(p);
          } catch (e) {
            // 单个文件删不掉不影响其余清理
          }
        }
      }
    }
  } catch (e: any) {
    console.log("legacy map cache cleanup failed:", e?.message ?? e);
  }
  try {
    for (const key of Storage.keys()) {
      if (key.startsWith("cache.mapKey.") || LEGACY_STORAGE_KEYS.includes(key)) {
        Storage.remove(key);
      }
    }
  } catch (e: any) {
    console.log("legacy map storage cleanup failed:", e?.message ?? e);
  }
}

function roadClass(tags: Record<string, unknown>): number {
  const h = String(tags.highway ?? "");
  if (h === "motorway" || h === "trunk" || h === "motorway_link" || h === "trunk_link") return 4;
  if (h === "primary" || h === "primary_link") return 3;
  if (h === "secondary" || h === "tertiary" || h === "secondary_link" || h === "tertiary_link") return 2;
  if (h === "service") return 0;
  return 1;
}

/** 把 Overpass 元素精简为只含坐标的轻量结构（去掉标签 / 节点列表，坐标保留 5 位小数） */
function normalize(elements: unknown[]): MapFeature[] {
  const out: MapFeature[] = [];
  for (const raw of elements) {
    const el = raw as { tags?: Record<string, unknown>; geometry?: { lat: number; lon: number }[] };
    const tags = el?.tags;
    const geom = el?.geometry;
    if (!tags || !Array.isArray(geom) || geom.length < 2) continue;

    let k: FeatureKind | null = null;
    let c = 0;
    if (tags.highway) {
      k = "road";
      c = roadClass(tags);
    } else if (tags.natural === "water" || tags.waterway === "riverbank") {
      k = "water";
    } else if (tags.leisure || tags.landuse || tags.natural) {
      k = "park";
    }
    if (!k) continue;

    const p: number[] = [];
    let minLat = Infinity;
    let minLon = Infinity;
    let maxLat = -Infinity;
    let maxLon = -Infinity;
    let lastLat = NaN;
    let lastLon = NaN;
    for (const g of geom) {
      const la = Math.round(g.lat * 1e5) / 1e5;
      const lo = Math.round(g.lon * 1e5) / 1e5;
      if (la === lastLat && lo === lastLon) continue;
      lastLat = la;
      lastLon = lo;
      p.push(la, lo);
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    }
    if (p.length < 4) continue;
    const n = k === "road" ? String(tags["name:zh-Hans"] || tags["name:zh"] || tags.name || "").trim() : undefined;
    out.push({ k, c, p, n, b: [minLat, minLon, maxLat, maxLon] });
  }
  // 道路按等级升序，低等级先画，主干道盖在上面
  out.sort((a, b) => (a.k === "road" && b.k === "road" ? a.c - b.c : 0));
  return out;
}

async function fetchOverpass(lat: number, lon: number, radius: number): Promise<VectorMapData | null> {
  const center = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  const query =
    `[out:json][timeout:15];(` +
    `way(around:${radius},${center})[highway~"^(${ROAD_TYPES})$"];` +
    `way(around:${radius},${center})[natural=water];` +
    `way(around:${radius},${center})[waterway=riverbank];` +
    `way(around:${radius},${center})[leisure~"^(park|garden|pitch|golf_course|nature_reserve|playground)$"];` +
    `way(around:${radius},${center})[landuse~"^(grass|forest|meadow|recreation_ground|village_green|orchard)$"];` +
    `way(around:${radius},${center})[natural~"^(wood|scrub|heath|grassland)$"];` +
    `);out geom;`;

  const attempt = async (endpoint: string): Promise<VectorMapData | null> => {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "WeatherWidget/1.0 (Scripting widget)",
        },
        body: `data=${encodeURIComponent(query)}`,
        timeout: 8,
      });
      if (!response.ok) {
        console.log("overpass http", response.status, endpoint);
        return null;
      }
      const json: any = await response.json();
      if (!Array.isArray(json?.elements)) return null;
      const features = normalize(json.elements);
      if (features.length === 0) return null;
      return { lat, lon, fetchedAt: Date.now(), f: features };
    } catch (e: any) {
      console.log("overpass failed:", endpoint, e?.message ?? e);
      return null;
    }
  };

  // 主实例先发；1.5 秒内没有结果就并行请求备用实例，谁先成功用谁，避免被慢实例拖住
  return new Promise<VectorMapData | null>((resolve) => {
    let pending = 1;
    let settled = false;
    const finish = (v: VectorMapData | null) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    const run = (endpoint: string) => {
      attempt(endpoint).then((v) => {
        if (v) return finish(v);
        pending -= 1;
        if (pending === 0) finish(null);
      });
    };
    run(OVERPASS_ENDPOINTS[0]);
    setTimeout(() => {
      if (settled) return;
      for (const ep of OVERPASS_ENDPOINTS.slice(1)) {
        pending += 1;
        run(ep);
      }
    }, 1500);
  });
}

/**
 * 取当前定位周边的矢量数据：同一网格内且未过期时直接用缓存；
 * 拉取失败时退回上一次缓存（离线也能显示地图）。
 * radius > 0 时按传入的半径抓取（用于统一覆盖所有尺寸的视口）；否则按当前视口计算。
 */
export async function loadVectorMap(
  lat: number,
  lon: number,
  width: number,
  height: number,
  force = false,
  mpp = METERS_PER_POINT,
  radius = 0
): Promise<VectorMapData | null> {
  const cell = cellKey(lat, lon);
  const meta = Storage.get<CacheMeta>(KEYS.vectorMap);
  const cached = readCached();
  // 缓存有效性只看网格与 TTL：不同尺寸 / 缩放的视口大小不同，不再用半径让缓存互相失效
  if (!force && cached && meta?.cell === cell && Date.now() - (meta.fetchedAt ?? 0) < CACHE_TTL_MS) {
    return cached;
  }
  // Overpass 刚失败过：退避期内不再重试，先继续用旧缓存，避免每轮刷新都撞超时
  const lastFail = Storage.get<number>(KEYS.vectorMapFail) ?? 0;
  if (!force && cached && Date.now() - lastFail < FAIL_BACKOFF_MS) {
    return cached;
  }

  const needed = radius > 0 ? Math.round(radius) : mapRadius(width, height, mpp);
  const fresh = await fetchOverpass(lat, lon, needed);
  if (fresh) {
    Storage.remove(KEYS.vectorMapFail);
    writeCache(fresh, cell, needed);
    return fresh;
  }
  Storage.set(KEYS.vectorMapFail, Date.now());
  return force ? null : cached;
}

// ============================================================================
// 绘制
// ============================================================================

export type MapPalette = {
  bg: string;
  park: string;
  water: string;
  roadCase: string;
  road: string;
  mainCase: string;
  main: string;
};

/** 各等级道路宽度（pt），索引对应 MapFeature.c */
const ROAD_WIDTH = [1.3, 2.0, 2.6, 3.2, 4.0];
/** 描边比填充宽出的量 */
const CASING = 1.1;

/** 配色以 v1.2 设计稿取样为基准（底 #EAEEDF、道路 #FBFCF9、绿地 #D4E4BF、水 #CDE3F6、主干道 #F5C36A），绿地与底色略加饱和，更贴近设计图观感 */
export function mapPalette(style: MapStyle, scheme: "light" | "dark"): MapPalette {
  if (style === "gray") {
    return scheme === "dark"
      ? { bg: "#202328", park: "#292F2D", water: "#28323D", roadCase: "#191C21", road: "#555C67", mainCase: "#363C45", main: "#7A8390" }
      : { bg: "#F4F4F2", park: "#E7E9E3", water: "#E2E6EA", roadCase: "#DBDBD8", road: "#FFFFFF", mainCase: "#CFCFCA", main: "#E9E9E5" };
  }
  return scheme === "dark"
    ? { bg: "#202328", park: "#2D3C32", water: "#263847", roadCase: "#191C21", road: "#555C67", mainCase: "#514B3F", main: "#A59674" }
    : { bg: "#D9E5C3", park: "#BFD890", water: "#BFD8F2", roadCase: "#C7CFB2", road: "#FCFDF9", mainCase: "#DCAE52", main: "#F5C36A" };
}

/**
 * 以 (lat, lon) 为视口中心绘制地图。坐标按局部等距圆柱投影换算，
 * 视口外的要素直接跳过以减少绘制指令。
 */
export function drawVectorMap(
  ctx: CanvasRenderingContext,
  size: { width: number; height: number },
  lat: number,
  lon: number,
  data: VectorMapData,
  pal: MapPalette,
  metersPerPoint = METERS_PER_POINT
) {
  const cx = size.width / 2;
  const cy = size.height / 2;
  const mPerDegLat = 111132;
  const mPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
  const toX = (lo: number) => cx + ((lo - lon) * mPerDegLon) / metersPerPoint;
  const toY = (la: number) => cy - ((la - lat) * mPerDegLat) / metersPerPoint;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const visible = (f: MapFeature) => {
    const x0 = toX(f.b[1]);
    const x1 = toX(f.b[3]);
    const y0 = toY(f.b[2]);
    const y1 = toY(f.b[0]);
    const m = 8;
    return x1 > -m && x0 < size.width + m && y1 > -m && y0 < size.height + m;
  };

  const trace = (f: MapFeature) => {
    const p = f.p;
    ctx.beginPath();
    ctx.moveTo(toX(p[1]), toY(p[0]));
    for (let i = 2; i < p.length; i += 2) {
      ctx.lineTo(toX(p[i + 1]), toY(p[i]));
    }
  };

  // 1. 绿地、水面（面状填充）
  for (const f of data.f) {
    if (f.k !== "park" || !visible(f)) continue;
    trace(f);
    ctx.closePath();
    ctx.fillStyle = pal.park;
    ctx.fill();
  }
  for (const f of data.f) {
    if (f.k !== "water" || !visible(f)) continue;
    trace(f);
    ctx.closePath();
    ctx.fillStyle = pal.water;
    ctx.fill();
  }

  // 2. 道路：先画全部描边，再画全部路面，交叉口处自然衔接
  for (const f of data.f) {
    if (f.k !== "road" || !visible(f)) continue;
    trace(f);
    ctx.lineWidth = ROAD_WIDTH[f.c] + CASING;
    ctx.strokeStyle = f.c >= 3 ? pal.mainCase : pal.roadCase;
    ctx.stroke();
  }
  for (const f of data.f) {
    if (f.k !== "road" || !visible(f)) continue;
    trace(f);
    ctx.lineWidth = ROAD_WIDTH[f.c];
    ctx.strokeStyle = f.c >= 3 ? pal.main : pal.road;
    ctx.stroke();
  }
}
