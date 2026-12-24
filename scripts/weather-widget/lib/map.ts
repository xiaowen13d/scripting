import { fetch, Path } from "scripting";
import { KEYS } from "./keys";

/** 地图样式：color = 彩色地图（苹果地图的淡彩配色，同第一张参考图）；gray = 浅色地图（淡雅浅灰底图） */
export type MapStyle = "color" | "gray";

export type MapSource = "snapshot" | "mapbox" | "online" | "none";

export type MapFiles = {
  light: string;
  dark: string;
  /** snapshot = 苹果地图快照；online = 在线底图（地图快照不可用时的替代） */
  source: MapSource;
  style: MapStyle;
};

/** 地图每隔 5 分钟重新抓取一次（与天气刷新周期一致） */
export const MAP_REFRESH_MS = 5 * 60 * 1000;

// 大号小组件的地图面积大、出图慢，超时时间放宽一些
const SNAPSHOT_TIMEOUT = 10_000;
const SNAPSHOT_TIMEOUT_LARGE = 20_000;

const ESRI_SERVICES: Record<MapStyle, { light: string; dark: string }> = {
  color: { light: "World_Street_Map", dark: "Canvas/World_Dark_Gray_Base" },
  gray: { light: "Canvas/World_Light_Gray_Base", dark: "Canvas/World_Dark_Gray_Base" },
};

const STYLE_IDS: MapStyle[] = ["color", "gray"];

export function normalizeMapStyle(value: unknown): MapStyle {
  // 设置页三个选项之外的一律按彩色地图处理
  return STYLE_IDS.includes(value as MapStyle) ? (value as MapStyle) : "color";
}

/**
 * 苹果地图快照使用的样式：关闭兴趣点标注（商店、餐饮等图标），保留系统地图的淡彩配色 —— 与第一张参考图一致。
 * 浅色地图再压低色彩饱和度（更淡雅）。
 */
function mapKitStyle(style: MapStyle): Record<string, unknown> {
  const spec: Record<string, unknown> = { style: "standard", pointsOfInterest: "excludingAll" };
  if (style === "gray") spec.emphasis = "muted";
  return spec;
}

/** 每个点显示的地面距离（米）：数值越小，地图越「放大」 */
const METERS_PER_POINT: Record<MapStyle, number> = { color: 5, gray: 5 };

function mapDirectory(): string {
  return Path.join(FileManager.appGroupDocumentsDirectory, "weather-map-cache");
}

function mapSpan(latitude: number, width: number, height: number, style: MapStyle = "color") {
  // 约 5 米/点：街道与建筑足够大、看得清
  const meters = Math.max(height * METERS_PER_POINT[style], 200);
  const latitudeDelta = meters / 111000;
  const cos = Math.max(0.2, Math.cos((latitude * Math.PI) / 180));
  const longitudeDelta = (latitudeDelta * (width / Math.max(height, 1))) / cos;
  return { latitudeDelta, longitudeDelta };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      }
    );
  });
}

/**
 * 第一步判断：当前 Scripting 是否提供 MapKit 地图快照。
 * iOS 小组件里不能放可拖动的实时地图视图，这里的「实时地图」指用 MapKit 按当前定位现场渲染的苹果地图。
 */
export function mapCapability(): "snapshot" | "image" {
  return typeof MapSnapshotter === "undefined" ? "image" : "snapshot";
}

/** 实际渲染一张很小的地图，确认 MapKit 在本机真的可用（设置页「检测地图」会调用） */
export async function probeRealtimeMap(): Promise<{ ok: boolean; styled: boolean }> {
  if (mapCapability() === "image") return { ok: false, styled: false };
  const styled = await renderSnapshot(39.9042, 116.4074, 60, 60, "light", "color", true);
  if (styled) {
    Storage.set(KEYS.mapKitStyle, true);
    return { ok: true, styled: true };
  }
  const plain = await renderSnapshot(39.9042, 116.4074, 60, 60, "light", "color", false);
  if (plain) {
    Storage.set(KEYS.mapKitStyle, false);
    return { ok: true, styled: false };
  }
  return { ok: false, styled: false };
}

function pixelWidth(data: Data): number {
  try {
    const image = UIImage.fromData(data);
    return typeof image?.width === "number" && image.width > 0 ? image.width : 0;
  } catch {
    return 0;
  }
}

async function renderSnapshot(
  latitude: number,
  longitude: number,
  w: number,
  h: number,
  appearance: "light" | "dark",
  style: MapStyle,
  styled: boolean
): Promise<Data | null> {
  const region = {
    center: { latitude, longitude },
    span: mapSpan(latitude, w, h, style),
  };
  const timeout = w * h > 20000 ? SNAPSHOT_TIMEOUT_LARGE : SNAPSHOT_TIMEOUT;
  const take = (options: any) =>
    withTimeout<Data | null>(
      (async () => {
        const snap = await MapSnapshotter.take(options);
        return snap?.image?.toPNGData?.() ?? null;
      })(),
      timeout
    );
  const base: any = { region, appearance };
  if (styled) base.mapStyle = mapKitStyle(style);

  const scaleKnown = Storage.get<boolean | null>(KEYS.mapScaleOk);

  // 第一优先：官方 scale = 3（出图快、体积小）。部分版本不识别 scale，出 1 倍像素会发虚。
  if (scaleKnown !== false) {
    const d1 = await take({ ...base, size: { width: w, height: h }, scale: 3 });
    if (d1) {
      const pw = pixelWidth(d1);
      if (scaleKnown === null) Storage.set(KEYS.mapScaleOk, pw >= w * 2);
      if (pw >= w * 2) return d1;
      // scale 没生效，出的是 1 倍像素 → 下面改请求 3 倍尺寸
    } else if (scaleKnown === null) {
      // 带 scale 直接失败：再试一次不带 scale
      const d1b = await take({ ...base, size: { width: w, height: h } });
      if (d1b) {
        const pw = pixelWidth(d1b);
        if (pw >= w * 2) {
          Storage.set(KEYS.mapScaleOk, true);
          return d1b;
        }
        Storage.set(KEYS.mapScaleOk, false);
      }
    }
  }

  // 第二优先：直接请求 3 倍尺寸（region 不变，像素更密）
  const d3 = await take({ ...base, size: { width: w * 3, height: h * 3 }, scale: 1 });
  return d3;
}

type SaveResult = { light: string; dark: string };

/**
 * 两张图（浅色 / 深色）统一保存为普通文件名的 3 倍像素高清图。
 * 不用 @3x 命名 —— 某些 Scripting 版本对 @3x 文件不按 frame 缩放，会按原始像素显示得过大；
 * 普通文件名配 resizable 缩放（与头像相同的显示方式）能稳定缩放到地图区域的大小，既清晰又不压字。
 */
async function saveHiRes(
  dir: string,
  slot: string,
  style: MapStyle,
  w: number,
  light: Data,
  dark: Data
): Promise<SaveResult> {
  const lightPath = Path.join(dir, `map-${slot}-${style}-light.png`);
  const darkPath = Path.join(dir, `map-${slot}-${style}-dark.png`);
  await FileManager.writeAsData(lightPath, light);
  await FileManager.writeAsData(darkPath, dark);
  return { light: lightPath, dark: darkPath };
}

/**
 * 每次刷新先判断能否显示实时地图（MapKit），不行就用在线地图图片替代，再不行才返回 null。
 * 结果缓存到 App Group 目录：位置、尺寸、样式不变且未满 5 分钟时不再联网。
 */
export async function prepareMap(
  latitude: number,
  longitude: number,
  width: number,
  height: number,
  style: MapStyle = "color",
  force = false
): Promise<MapFiles | null> {
  const w = Math.max(40, Math.round(width));
  const h = Math.max(30, Math.round(height));
  const slot = `${w}x${h}`;
  // 末尾 v7 为地图版本号：保存文件名从 @3x 改为普通名、改回在线高清底图，旧缓存作废
  const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}|${slot}|${style}|v7`;

  const storedKey = Storage.get<string>(KEYS.mapKeyPrefix + slot);
  const storedSource = Storage.get<MapSource>(KEYS.mapSource) ?? "none";
  const fresh = Date.now() - (Storage.get<number>(KEYS.mapFetchedAt) ?? 0) < MAP_REFRESH_MS;
  const lightPath = Storage.get<string>(KEYS.mapLightPath);
  const darkPath = Storage.get<string>(KEYS.mapDarkPath);

  if (
    storedKey === cacheKey &&
    !force &&
    fresh &&
    lightPath &&
    darkPath &&
    FileManager.existsSync(lightPath) &&
    FileManager.existsSync(darkPath)
  ) {
    return { light: lightPath, dark: darkPath, source: storedSource, style };
  }

  try {
    const dir = mapDirectory();
    if (!FileManager.existsSync(dir)) {
      await FileManager.createDirectory(dir, true);
    }

    const remember = (files: SaveResult, source: MapSource): MapFiles => {
      Storage.set(KEYS.mapKeyPrefix + slot, cacheKey);
      Storage.set(KEYS.mapSource, source);
      Storage.set(KEYS.mapFetchedAt, Date.now());
      Storage.set(KEYS.mapLightPath, files.light);
      Storage.set(KEYS.mapDarkPath, files.dark);
      return { ...files, source, style };
    };

    // 优先 Mapbox（已填 Token）：淡彩、低饱和、最接近效果图，且可在 Studio 里自定义关闭地名。
    if (mapboxConfig()) {
      let mbLight = await fetchMapboxMap(latitude, longitude, w, h, "light", style);
      let mbDark = await fetchMapboxMap(latitude, longitude, w, h, "dark", style);
      if (mbLight && mbDark) {
        const files = await saveHiRes(dir, slot, style, w, mbLight, mbDark);
        return remember(files, "mapbox");
      }
    }

    // 否则用 Esri 在线高清底图（无需 Key）：彩色 = World_Street_Map（淡彩 + 橙黄主干道 + 绿色公园）。
    let light = await fetchOnlineMap(latitude, longitude, w, h, "light", style, 3);
    let dark = await fetchOnlineMap(latitude, longitude, w, h, "dark", style, 3);
    if (!light || !dark) {
      // 3 倍像素下载失败时退回 1 倍像素
      light = (await fetchOnlineMap(latitude, longitude, w, h, "light", style, 1)) ?? light;
      dark = (await fetchOnlineMap(latitude, longitude, w, h, "dark", style, 1)) ?? dark;
    }
    if (!light || !dark) {
      throw new Error("地图图片下载失败");
    }
    const files = await saveHiRes(dir, slot, style, w, light, dark);
    return remember(files, "online");
  } catch (e: any) {
    console.log("map snapshot failed:", e?.message ?? e);
    Storage.set(KEYS.mapSource, "none");
    return null;
  }
}

/** Mapbox 配置：Token 必填，样式默认官方 light-v11（浅色淡彩） */
function mapboxConfig(): { token: string; style: string } | null {
  const token = (Storage.get<string>(KEYS.mapboxToken) ?? "").trim();
  if (!token) return null;
  const style = (Storage.get<string>(KEYS.mapboxStyle) ?? "").trim() || "mapbox/light-v11";
  return { token, style };
}

/** 由「每点地面距离」换算 Mapbox 静态图的 zoom（3 倍像素下每像素 = 每点距离 / 3） */
function mapboxZoom(latitude: number, style: MapStyle): number {
  const metersPerPixel = METERS_PER_POINT[style] / 3;
  const ground = 156543.03392 * Math.cos((latitude * Math.PI) / 180);
  const zoom = Math.log2(ground / metersPerPixel);
  return Math.round(zoom * 100) / 100;
}

/**
 * 从 Mapbox Static Images API 导出一张静态地图（无交互，正好适配小组件）。
 * 默认用官方 light-v11（浅色）/ dark-v11（深色），淡彩、低饱和、最接近效果图；
 * 在设置页填入自定义样式（如 username/styleid，可在 Mapbox Studio 关闭城市/道路/地点名称）后即可无地名。
 */
async function fetchMapboxMap(
  latitude: number,
  longitude: number,
  width: number,
  height: number,
  appearance: "light" | "dark",
  style: MapStyle
): Promise<Data | null> {
  const cfg = mapboxConfig();
  if (!cfg) return null;
  try {
    // 3 倍像素高清；Static Images API 单边上限 1280，大号 987×654 仍在范围内
    const px = Math.min(1280, Math.max(60, Math.round(width * 3)));
    const py = Math.min(1280, Math.max(60, Math.round(height * 3)));
    let styleId = cfg.style;
    // 使用官方 light-v11 时，深色模式自动换成 dark-v11；自定义样式则深浅共用
    if (styleId === "mapbox/light-v11" && appearance === "dark") styleId = "mapbox/dark-v11";
    const zoom = mapboxZoom(latitude, style);
    const url =
      `https://api.mapbox.com/styles/v1/${styleId}/static/` +
      `${longitude},${latitude},${zoom}/${px}x${py}.png` +
      `?access_token=${encodeURIComponent(cfg.token)}&logo=false&attribution=false`;
    const response = await fetch(url, { timeout: 20 } as any);
    if (!response?.ok) return null;
    const buffer = await response.arrayBuffer();
    if (!buffer || buffer.byteLength < 2000) return null;
    return Data.fromArrayBuffer(buffer) ?? null;
  } catch (e: any) {
    console.log("mapbox map failed:", e?.message ?? e);
    return null;
  }
}

/**
 * 从 Esri 在线底图服务导出一张静态地图。
 * 不需要 Key；每 5 分钟下载一次，其余时间走本地缓存。
 * scale = 3 时像素是点数的 3 倍（高清），scale = 1 时像素与点数相同。
 */
async function fetchOnlineMap(
  latitude: number,
  longitude: number,
  width: number,
  height: number,
  appearance: "light" | "dark",
  style: MapStyle,
  scale: 1 | 3
): Promise<Data | null> {
  try {
    const px = Math.min(2000, Math.max(60, Math.round(width * scale)));
    const py = Math.min(2000, Math.max(60, Math.round(height * scale)));
    const { latitudeDelta, longitudeDelta } = mapSpan(latitude, width, height, style);
    const bbox = [
      longitude - longitudeDelta / 2,
      latitude - latitudeDelta / 2,
      longitude + longitudeDelta / 2,
      latitude + latitudeDelta / 2,
    ]
      .map((v) => v.toFixed(6))
      .join(",");
    const url =
      `https://server.arcgisonline.com/ArcGIS/rest/services/${ESRI_SERVICES[style][appearance]}` +
      `/MapServer/export?bbox=${bbox}&bboxSR=4326&imageSR=3857` +
      `&size=${px},${py}&f=image&format=png24`;

    const response = await fetch(url, { timeout: 20 } as any);
    if (!response?.ok) return null;
    const buffer = await response.arrayBuffer();
    if (!buffer || buffer.byteLength < 2000) return null;
    return Data.fromArrayBuffer(buffer) ?? null;
  } catch (e: any) {
    console.log("online map failed:", e?.message ?? e);
    return null;
  }
}
