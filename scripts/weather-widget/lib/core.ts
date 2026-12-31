import { fetch } from "scripting";
import { chinaCityCodeForName } from "./cities";
import { KEYS } from "./keys";
import { MapStyle, normalizeMapStyle } from "./map";

export type Face = "front" | "back";

/** 天气数据源：彩云（需 Token）/ 中国天气（免 Key）/ Open-Meteo（免 Key） */
export type WeatherSource = "caiyun" | "china" | "openmeteo";

export const WEATHER_SOURCES: { value: WeatherSource; label: string; needKey: boolean }[] = [
  { value: "caiyun", label: "彩云天气", needKey: true },
  { value: "china", label: "中国天气", needKey: false },
  { value: "openmeteo", label: "Open-Meteo", needKey: false },
];

export function normalizeSource(raw: string | null | undefined): WeatherSource {
  const v = (raw ?? "").trim();
  // 旧版本的和风天气源已移除：原本选用它的用户自动切到免 Key 的 Open-Meteo
  if (v === "qweather") return "openmeteo";
  return WEATHER_SOURCES.some((s) => s.value === v) ? (v as WeatherSource) : "caiyun";
}

export function sourceLabel(source: WeatherSource): string {
  return WEATHER_SOURCES.find((s) => s.value === source)?.label ?? "彩云天气";
}

export type Settings = {
  token: string;
  name: string;
  emoji: string;
  face: Face;
  avatarPath: string | null;
  streets: boolean;
  zoom: number;
  mapStyle: MapStyle;
  source: WeatherSource;
  chinaCityCode: string;
};

export type GeoPoint = {
  latitude: number;
  longitude: number;
  timestamp?: number;
};

export type HourlyPrecip = {
  datetime: string;
  value: number;
  probability: number;
};

export type Weather = {
  temperature: number;
  apparent: number;
  skycon: string;
  aqi: number;
  aqiLabel: string;
  updatedAt: number;
  /** 本地降水强度（metric 雷达强度 0~1） */
  intensity: number;
  /** 最近降水带距离（米），仅雷达覆盖区返回 */
  nearestDistance: number | null;
  /** 未来 120 分钟逐分钟降水强度，仅企业套餐返回 */
  minutely: number[] | null;
  /** 未来逐小时降水（含概率），免费可用 */
  hourlyPrecip: HourlyPrecip[] | null;
  /** 生效的气象预警标题（如「暴雨黄色预警」），付费权限 */
  alertTitle: string | null;
  alertCode: string | null;
  /** 彩云自然语言降水描述 */
  forecastKeypoint: string | null;
};

export type RainNote = {
  text: string;
  detail: string;
  kind: "alert" | "raining" | "soon" | "tip";
  severity: "info" | "warn" | "danger";
  /** 提示胶囊的配色语义：雨（蓝）/ 提醒（琥珀）/ 警告（红）/ 中性（灰） */
  tone?: "rain" | "warn" | "danger" | "neutral";
  /** SF Symbol 图标名，供提示胶囊显示 */
  icon: string;
  /** 小号小组件用的一行短文案 */
  short: string;
};

export type Place = {
  name: string;
  coord: string;
};

export type Collected = {
  settings: Settings;
  point: GeoPoint | null;
  fromCache: boolean;
  place: Place;
  weather: Weather | null;
  rain: RainNote | null;
  weatherError: string;
};

// 默认不显示昵称：留空时小组件只显示问候语
export const DEFAULT_NAME = "";
export const DEFAULT_EMOJI = "🙂";

function migrateName(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  return v === "iPhone" ? "" : v;
}

export function loadSettings(): Settings {
  const zoom = Storage.get<number>(KEYS.zoom) ?? 1;
  const faceRaw = Storage.get<string>(KEYS.face);
  return {
    token: Storage.get<string>(KEYS.token) ?? "",
    // 旧版本默认写入过 "iPhone"，这里视为「不显示昵称」
    name: migrateName(Storage.get<string>(KEYS.name)),
    emoji: Storage.get<string>(KEYS.emoji) || DEFAULT_EMOJI,
    face: faceRaw === "back" ? "back" : "front",
    avatarPath: Storage.get<string>(KEYS.avatarPath) || null,
    streets: Storage.get<boolean>(KEYS.streets) === true,
    zoom: Number.isFinite(zoom) && zoom >= 0.5 && zoom <= 2 ? zoom : 1,
    mapStyle: normalizeMapStyle(Storage.get<string>(KEYS.mapStyle)),
    source: normalizeSource(Storage.get<string>(KEYS.source)),
    chinaCityCode: (Storage.get<string>(KEYS.chinaCityCode) ?? "101010100").trim() || "101010100",
  };
}

// ============================================================================
// 位置
// ============================================================================

/** 给任意 Promise 加超时：超时 reject，调用方统一走缓存回退 */
function withTimeout<T>(promise: Promise<T>, ms: number, label = "请求超时"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export async function locate(force = false): Promise<{ point: GeoPoint | null; fromCache: boolean }> {
  try {
    // 小组件扩展运行时间有限，定位最多等 2.5 秒，超时就用上次缓存的位置
    const info = await withTimeout(
      force ? Location.requestCurrent({ forceRequest: true }) : Location.requestCurrent(),
      2500,
      "定位超时"
    );

    if (info && typeof info.latitude === "number" && typeof info.longitude === "number") {
      const point: GeoPoint = {
        latitude: info.latitude,
        longitude: info.longitude,
        timestamp: typeof info.timestamp === "number" ? info.timestamp : Date.now(),
      };
      Storage.set(KEYS.location, point);
      return { point, fromCache: false };
    }
  } catch (e) {
    // 定位失败时退回上一次成功的位置
  }

  const cached = Storage.get<GeoPoint>(KEYS.location);
  return { point: cached ?? null, fromCache: true };
}

export function coordinateText(latitude: number, longitude: number): string {
  const ns = latitude >= 0 ? "N" : "S";
  const ew = longitude >= 0 ? "E" : "W";
  return `${Math.abs(latitude).toFixed(4)}°${ns}, ${Math.abs(longitude).toFixed(4)}°${ew}`;
}

type PlaceCache = {
  key: string;
  name: string;
  updatedAt: number;
};

export async function resolvePlace(latitude: number, longitude: number): Promise<Place> {
  const coord = coordinateText(latitude, longitude);
  // 约 1 km 网格：附近移动不重复反查，避免触发地理编码限流
  const key = `${latitude.toFixed(2)},${longitude.toFixed(2)}`;
  const cached = Storage.get<PlaceCache>(KEYS.place);

  if (cached && cached.key === key && cached.name) {
    return { name: cached.name, coord };
  }

  const lastAttempt = Storage.get<number>(KEYS.geocodeAt) ?? 0;
  if (Date.now() - lastAttempt < 90_000) {
    return { name: cached?.name || "当前位置", coord };
  }

  Storage.set(KEYS.geocodeAt, Date.now());

  try {
    const list = await withTimeout(
      Location.reverseGeocode({
        latitude,
        longitude,
        locale: "zh_CN",
      }),
      2000,
      "地名反查超时"
    );
    const p = list && list[0];
    const parts = [p?.locality, p?.subLocality].filter((v): v is string => !!v);
    let name = parts.join(" ");
    if (!name) name = p?.name || (p as any)?.street || "当前位置";
    Storage.set(KEYS.place, { key, name, updatedAt: Date.now() } as PlaceCache);
    return { name, coord };
  } catch (e) {
    return { name: cached?.name || "当前位置", coord };
  }
}

// ============================================================================
// 彩云天气 v2.6 实况
// ============================================================================

export async function fetchWeather(token: string, latitude: number, longitude: number): Promise<Weather> {
  const coord = `${longitude.toFixed(4)},${latitude.toFixed(4)}`;
  const base = `https://api.caiyunapp.com/v2.6/${encodeURIComponent(token)}/${coord}`;
  // 一次请求打包拿实况 + 逐小时（+ 有权限时的分钟级与预警）
  let json: any;
  try {
    const response = await fetch(`${base}/weather?alert=true&hourlysteps=24&dailysteps=1`, {
      timeout: 4,
    });
    if (!response.ok) throw new Error(`彩云接口返回 ${response.status}`);
    json = await response.json();
    if (!json?.result?.realtime) throw new Error(json?.error || "彩云返回数据异常");
  } catch (e: any) {
    // 综合接口不可用时退回实况接口
    const response = await fetch(`${base}/realtime?alert=true`, { timeout: 3 });
    if (!response.ok) throw new Error(`彩云接口返回 ${response.status}`);
    json = await response.json();
    if (!json?.result?.realtime) throw new Error(json?.error || "彩云返回数据异常");
  }

  const realtime = json.result.realtime;
  if (typeof realtime.temperature !== "number") {
    throw new Error(json?.error || "彩云返回数据异常");
  }

  const aqiRaw = realtime?.air_quality?.aqi?.chn;
  const aqi = typeof aqiRaw === "number" ? Math.round(aqiRaw) : -1;

  let aqiLabel = realtime?.air_quality?.description?.chn;
  if (typeof aqiLabel !== "string" || !aqiLabel) {
    aqiLabel = aqiLabelOf(aqi);
  }

  const minRaw = json?.result?.minutely?.precipitation_2h;
  const minutely: number[] | null =
    Array.isArray(minRaw) && minRaw.length > 0
      ? minRaw.map((v: any) => (typeof v === "number" ? v : 0))
      : null;

  const hourlyRaw = json?.result?.hourly?.precipitation;
  const hourlyPrecip: HourlyPrecip[] | null = Array.isArray(hourlyRaw)
    ? hourlyRaw
        .filter((it: any) => typeof it?.datetime === "string")
        .map((it: any) => ({
          datetime: it.datetime,
          value: typeof it.value === "number" ? it.value : 0,
          probability: typeof it.probability === "number" ? it.probability : 0,
        }))
    : null;

  const alert0 = Array.isArray(json?.result?.alert?.content)
    ? json.result.alert.content[0]
    : null;
  let alertTitle: string | null = null;
  if (alert0 && typeof alert0.title === "string" && alert0.title) {
    alertTitle = alert0.title
      .replace(/^.*?发布/, "")
      .replace(/\[[^\]]*\]/g, "")
      .trim();
    if (!alertTitle) alertTitle = "气象预警";
  }

  return {
    temperature: Math.round(realtime.temperature),
    apparent:
      typeof realtime.apparent_temperature === "number"
        ? Math.round(realtime.apparent_temperature)
        : Math.round(realtime.temperature),
    skycon: typeof realtime.skycon === "string" ? realtime.skycon : "CLOUDY",
    aqi,
    aqiLabel,
    updatedAt: Date.now(),
    intensity:
      typeof realtime?.precipitation?.local?.intensity === "number"
        ? realtime.precipitation.local.intensity
        : 0,
    nearestDistance:
      typeof realtime?.precipitation?.nearest?.distance === "number"
        ? realtime.precipitation.nearest.distance
        : null,
    minutely,
    hourlyPrecip,
    alertTitle,
    alertCode: typeof alert0?.code === "string" ? alert0.code : null,
    forecastKeypoint:
      typeof json?.result?.forecast_keypoint === "string"
        ? json.result.forecast_keypoint
        : null,
  };
}

// ============================================================================
// 多数据源：中国天气 / Open-Meteo（统一归一化到 Weather）
// ============================================================================

// 中国天气接口必须带 Referer，否则返回 403
const CHINA_HEADERS: Record<string, string> = {
  Referer: "https://www.weather.com.cn/",
  "User-Agent":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};

/** 中国天气图标码 -> 彩云 skycon 枚举（复用现有图标/文字映射，界面不变） */
function chinaCodeToSkycon(code: string, night = false): string {
  const n = parseInt(String(code || "").replace(/^[dn]/, ""), 10);
  const clear = night ? "CLEAR_NIGHT" : "CLEAR_DAY";
  const partly = night ? "PARTLY_CLOUDY_NIGHT" : "PARTLY_CLOUDY_DAY";
  if (n === 0) return clear;
  if (n === 1) return partly;
  if (n === 2) return "CLOUDY";
  if (n === 3 || n === 7 || n === 19 || n === 21) return "LIGHT_RAIN";
  if (n === 4 || n === 5 || n === 8 || n === 22) return "MODERATE_RAIN";
  if (n === 9 || n === 23) return "HEAVY_RAIN";
  if (n >= 10 && n <= 12) return "STORM_RAIN";
  if (n >= 24 && n <= 25) return "STORM_RAIN";
  if (n === 6 || n === 13 || n === 14 || n === 26) return "LIGHT_SNOW";
  if (n === 15 || n === 27) return "MODERATE_SNOW";
  if (n === 16 || n === 28) return "HEAVY_SNOW";
  if (n === 17) return "STORM_SNOW";
  if (n === 18) return "FOG";
  if (n === 20 || n === 31) return "SAND";
  if (n === 29) return "DUST";
  if (n === 30) return "SAND";
  if (n === 32 || n === 53) return "MODERATE_HAZE";
  return "CLOUDY";
}

/** Open-Meteo WMO 天气码 -> 彩云 skycon 枚举 */
function wmoCodeToSkycon(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? "CLEAR_DAY" : "CLEAR_NIGHT";
  if (code === 1 || code === 2) return isDay ? "PARTLY_CLOUDY_DAY" : "PARTLY_CLOUDY_NIGHT";
  if (code === 3) return "CLOUDY";
  if (code === 45 || code === 48) return "FOG";
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) return "LIGHT_RAIN";
  if (code === 61 || code === 80) return "LIGHT_RAIN";
  if (code === 63 || code === 66 || code === 81) return "MODERATE_RAIN";
  if (code === 65 || code === 67 || code === 82) return "HEAVY_RAIN";
  if (code === 71 || code === 77 || code === 85) return "LIGHT_SNOW";
  if (code === 73) return "MODERATE_SNOW";
  if (code === 75 || code === 86) return "HEAVY_SNOW";
  if (code === 95 || code === 96 || code === 99) return "MODERATE_RAIN";
  return "CLOUDY";
}

/** 从中国天气的 JS 变量文件里截取 `var name = {...}` 的 JSON 对象 */
function extractVarJson<T>(text: string, name: string): T | null {
  const idx = text.indexOf(`var ${name}`);
  const start = text.indexOf("{", idx >= 0 ? idx : 0);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1)) as T;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchChinaText(url: string, timeout = 8): Promise<string | null> {
  try {
    const resp = await fetch(url, { timeout, headers: CHINA_HEADERS } as any);
    if (!resp.ok) return null;
    return await resp.text();
  } catch (e) {
    return null;
  }
}

function chinaAlertTitle(text: string | null, code: string): string | null {
  const rows = text ? extractVarJson<any>(text, `alarmDZ${code}`)?.w : null;
  if (!Array.isArray(rows)) return null;
  const levels = ["蓝色", "黄色", "橙色", "红色"];
  const now = Date.now();
  const alerts = rows.flatMap((row: any) => {
    const name = typeof row?.w5 === "string" ? row.w5.trim() : "";
    if (!name || /^(Cancel|Expired)$/i.test(String(row?.w14 ?? ""))) return [];
    const end = typeof row.w15 === "string" ? Date.parse(row.w15.replace(" ", "T") + "+08:00") : NaN;
    if (Number.isFinite(end) && end <= now) return [];
    const level = levels.indexOf(row.w7);
    return [{ title: `${name}${levels[level] ?? ""}预警`, level, priority: /台风|暴雨/.test(name) ? 1 : 0 }];
  });
  alerts.sort((a, b) => b.level - a.level || b.priority - a.priority);
  return alerts[0]?.title ?? null;
}

/** 中国天气（免 Key）：按城市代码取实况 + 逐小时降水 + 预警 */
export async function fetchChinaWeather(cityCode: string): Promise<Weather> {
  const code = (cityCode || "101010100").trim();
  if (!/^\d{9}$/.test(code)) throw new Error("中国天气城市代码无效，应为 9 位数字");

  const [skText, dzText, hourText] = await Promise.all([
    fetchChinaText(`https://d1.weather.com.cn/sk_2d/${code}.html`),
    fetchChinaText(`https://d1.weather.com.cn/dingzhi/${code}.html`),
    fetchChinaText(`https://d1.weather.com.cn/weather1d/${code}.html`),
  ]);

  const sk = skText ? extractVarJson<any>(skText, "dataSK") : null;
  if (!sk || sk.temp == null) throw new Error("未加载到中国天气实况，请检查城市代码或网络");

  const now = new Date();
  const isNight = now.getHours() >= 19 || now.getHours() < 6;
  const temp = parseFloat(sk.temp);
  const aqi = parseInt(sk.aqi, 10);
  const windLevel = parseInt(String(sk.WS || "").replace(/[^\d]/g, ""), 10) || 0;
  const rain = parseFloat(sk.rain) || 0;

  const alertTitle = chinaAlertTitle(dzText, code);

  // 逐小时降水：中国天气为 3 小时步长，线性插值为 1 小时
  let hourData = hourText ? extractVarJson<any>(hourText, "hour3data") : null;
  if (!hourData) {
    const pageText = await fetchChinaText(`https://www.weather.com.cn/weather/${code}.shtml`);
    if (pageText) hourData = extractVarJson<any>(pageText, "hour3data");
  }
  const hourItems: string[] = hourData ? (Object.values(hourData).flat() as string[]) : [];
  const hourStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours());
  const anchors: { time: number; value: number }[] = [];
  for (const item of hourItems) {
    const parts = String(item).split(",");
    const m = parts[0]?.match(/(\d+)日(\d+)时/);
    if (!m) continue;
    const day = parseInt(m[1], 10);
    const hour = parseInt(m[2], 10);
    const d = new Date(now.getFullYear(), now.getMonth(), day, hour);
    if (d.getTime() < hourStart.getTime() - 12 * 3600 * 1000) d.setMonth(d.getMonth() + 1);
    if (d.getTime() <= hourStart.getTime()) continue;
    const v = parseFloat(parts[6]) || 0;
    anchors.push({ time: d.getTime(), value: v });
    if (anchors.length >= 6) break;
  }
  const hourlyPrecip: HourlyPrecip[] = [];
  for (let h = 0; h < 8; h++) {
    const ts = hourStart.getTime() + h * 3600 * 1000;
    let a = anchors[0] ?? { time: ts, value: rain };
    let b = anchors[anchors.length - 1] ?? a;
    for (let i = 0; i < anchors.length - 1; i++) {
      if (ts >= anchors[i].time && ts <= anchors[i + 1].time) {
        a = anchors[i];
        b = anchors[i + 1];
        break;
      }
    }
    const ratio = b.time > a.time ? (ts - a.time) / (b.time - a.time) : 0;
    hourlyPrecip.push({
      datetime: new Date(ts).toISOString(),
      value: a.value + (b.value - a.value) * ratio,
      probability: 0,
    });
  }

  return {
    temperature: Math.round(temp),
    apparent: Math.round(temp - windLevel * 1.2),
    skycon: chinaCodeToSkycon(sk.weathercode, isNight),
    aqi: Number.isFinite(aqi) ? aqi : -1,
    aqiLabel: Number.isFinite(aqi) ? aqiLabelOf(aqi) : "—",
    updatedAt: Date.now(),
    intensity: rain,
    nearestDistance: null,
    minutely: null,
    hourlyPrecip,
    alertTitle,
    alertCode: null,
    forecastKeypoint: `${sk.WD || ""}${sk.WS || ""} · 湿度${sk.SD || "--"} · 中国天气`,
  };
}

/** Open-Meteo（免 Key）：按经纬度取实况 + 逐小时降水，AQI 用其空气质量接口 */
export async function fetchOpenMeteoWeather(
  latitude: number,
  longitude: number
): Promise<Weather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code` +
    `&hourly=precipitation,weather_code,is_day` +
    `&timezone=Asia%2FShanghai&forecast_days=1`;
  const resp = await fetch(url, { timeout: 8 });
  if (!resp.ok) throw new Error(`Open-Meteo 请求失败（HTTP ${resp.status}）`);
  const j = await resp.json();
  const cur = j?.current;
  if (!cur || typeof cur.temperature_2m !== "number") throw new Error("Open-Meteo 返回数据异常");

  let aqi = -1;
  try {
    const airResp = await fetch(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=us_aqi&timezone=Asia%2FShanghai`,
      { timeout: 8 }
    );
    if (airResp.ok) {
      const airJ = await airResp.json();
      aqi = airJ?.current?.us_aqi;
    }
  } catch {
    // 空气质量接口失败不影响主流程
  }

  const hourlyPrecip: HourlyPrecip[] = (j?.hourly?.time ?? []).map((t: string, i: number) => ({
    datetime: t,
    value: j.hourly.precipitation?.[i] || 0,
    probability: 0,
  }));

  const roundedAqi = Number.isFinite(aqi) ? Math.round(aqi) : -1;
  return {
    temperature: Math.round(cur.temperature_2m),
    apparent: Math.round(cur.apparent_temperature ?? cur.temperature_2m),
    skycon: wmoCodeToSkycon(cur.weather_code, cur.is_day === 1),
    aqi: roundedAqi,
    aqiLabel: roundedAqi >= 0 ? aqiLabelOf(roundedAqi) : "—",
    updatedAt: Date.now(),
    intensity: cur.precipitation || 0,
    nearestDistance: null,
    minutely: null,
    hourlyPrecip,
    alertTitle: null,
    alertCode: null,
    forecastKeypoint: "Open-Meteo · ECMWF 等数值模型",
  };
}

/** 按设置里的数据源分发获取天气，统一返回 Weather */
export async function fetchWeatherBySource(
  settings: Settings,
  latitude: number,
  longitude: number
): Promise<Weather> {
  switch (settings.source) {
    case "china":
      return fetchChinaWeather(settings.chinaCityCode);
    case "openmeteo":
      return fetchOpenMeteoWeather(latitude, longitude);
    case "caiyun":
    default:
      if (!settings.token.trim()) throw new Error("请先在 App 中填写彩云 Token");
      return fetchWeather(settings.token, latitude, longitude);
  }
}

/** 按当前数据源验证连接是否可用（用于设置页「测试数据源连接」） */
export async function verifySource(
  settings: Settings,
  latitude = 39.9042,
  longitude = 116.4074
): Promise<{ ok: boolean; message: string; minutely: boolean; alert: boolean }> {
  try {
    const w = await fetchWeatherBySource(settings, latitude, longitude);
    return {
      ok: true,
      message: `已连接${sourceLabel(settings.source)}：实况 ${w.temperature}° ${skyInfo(w.skycon).text}`,
      minutely: !!w.minutely,
      alert: !!w.alertTitle || !!w.alertCode,
    };
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    let hint = msg;
    if (/quota|exhaust|403/i.test(msg)) hint = "Key 无效或额度已用完，请检查对应平台账户";
    else if (/invalid|401/i.test(msg)) hint = "Key 无效，请重新复制";
    return { ok: false, message: hint, minutely: false, alert: false };
  }
}

// ============================================================================
// 下雨 / 恶劣天气倒计时
// ============================================================================

const RAIN_SKYCON = [
  "LIGHT_RAIN",
  "MODERATE_RAIN",
  "HEAVY_RAIN",
  "STORM_RAIN",
  "LIGHT_SNOW",
  "MODERATE_SNOW",
  "HEAVY_SNOW",
  "STORM_SNOW",
];
const SEVERE_SKYCON = ["HEAVY_RAIN", "STORM_RAIN", "HEAVY_SNOW", "STORM_SNOW", "ALERT", "DUST", "SAND", "WIND"];

const PRECIP_THRESHOLD = 0.01;

// 逐小时数据的精度只到小时，按「约 20 分钟 / 约 1 个半小时 / 约 3 小时」这种大概说法显示
function approxDuration(minutes: number): string {
  if (minutes < 55) {
    const step = minutes < 20 ? 5 : 10;
    return `${Math.max(step, Math.round(minutes / step) * step)} 分钟`;
  }
  const halves = Math.max(1, Math.round(minutes / 30));
  const hours = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  if (hours === 0) return "半小时";
  return half ? `${hours} 个半小时` : `${hours} 小时`;
}

function durationText(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} 小时 ${rest} 分钟` : `${h} 小时`;
}

function clockAfter(minutes: number, now: Date): string {
  const d = new Date(now.getTime() + Math.max(0, minutes) * 60_000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function isRainingNow(weather: Weather | null): boolean {
  if (!weather) return false;
  return RAIN_SKYCON.includes(weather.skycon) || weather.intensity > PRECIP_THRESHOLD;
}

/**
 * 根据彩云数据计算「雨还要下多久 / 多久后下雨 / 恶劣天气预警」。
 * 有分钟级权限时用 120 分钟逐分钟数据，精度到分钟；
 * 否则降级用逐小时降水与概率，精度到小时。
 * 无雨且无预警时返回 null，保持主界面极简。
 */
export function rainNote(weather: Weather | null, now = new Date()): RainNote | null {
  if (!weather) return null;

  const raining = isRainingNow(weather);
  const snow = /SNOW/.test(weather.skycon);
  const storm = /STORM/.test(weather.skycon);
  const rainWord = snow ? "雪" : "雨";

  if (weather.alertTitle) {
    const level = Number((weather.alertCode || "").slice(-2));
    const precipitation = rainNote({ ...weather, alertTitle: null }, now);
    return {
      text: weather.alertTitle,
      detail: precipitation?.text ?? "气象部门预警生效中",
      kind: "alert",
      severity: level >= 3 ? "danger" : "warn",
      icon: "exclamationmark.triangle.fill",
      short: weather.alertTitle,
    };
  }

  // 2) 分钟级降水（企业套餐）：精确到分钟
  if (weather.minutely && weather.minutely.length > 0) {
    const arr = weather.minutely;
    if (raining) {
      let end = -1;
      for (let i = 1; i < arr.length; i++) {
        if (arr[i] <= PRECIP_THRESHOLD) {
          end = i;
          break;
        }
      }
      const label = storm ? "强对流" : `${rainWord}`;
      const text = end < 0
        ? `${label}还将持续 2 小时以上`
        : `${label}还将下 ${durationText(end)}`;
      return {
        text,
        detail: [
          end < 0 ? "未来两小时暂无停歇" : `预计 ${clockAfter(end, now)} 前后停`,
        ].filter(Boolean).join(" · "),
        kind: "raining",
        severity: SEVERE_SKYCON.includes(weather.skycon) ? "warn" : "info",
        icon: storm ? "cloud.bolt.rain.fill" : snow ? "cloud.snow.fill" : "cloud.rain.fill",
        short: end < 0 ? `持续 2 小时以上` : `${durationText(end)}后停`,
      };
    }
    let start = -1;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] > PRECIP_THRESHOLD) {
        start = i;
        break;
      }
    }
    if (start >= 0) {
      return {
        text: `${start} 分钟后下${rainWord}`,
        detail: `预计 ${clockAfter(start, now)} 开始`,
        kind: "soon",
        severity: "info",
        icon: "umbrella.fill",
        short: `${start} 分钟后下${rainWord}`,
      };
    }
    // 两小时内无雨：继续查逐小时预报，看 3-24 小时内是否有雨
  }

  // 3) 降级：逐小时降水 + 概率（免费可用）
  const hourly = weather.hourlyPrecip;
  if (hourly && hourly.length > 0) {
    const willRain = (it: HourlyPrecip) => it.value > 0.02 || it.probability >= 55;
    if (raining) {
      let stopAt: number | null = null;
      for (let i = 0; i < hourly.length; i++) {
        if (!willRain(hourly[i])) {
          const t = Date.parse(hourly[i].datetime);
          if (!isNaN(t)) stopAt = (t - now.getTime()) / 60_000;
          break;
        }
      }
      // 停雨时间落在当前小时内：只能说「即将停」
      const stoppingNow = stopAt !== null && stopAt <= 1;
      const stopText = stopAt === null ? null : stoppingNow ? "即将停" : `约 ${approxDuration(Math.max(5, stopAt))}后停`;
      const text = stopText === null ? `${rainWord}还将持续数小时` : `${rainWord}${stopText}`;
      return {
        text,
        detail: [
          stopAt === null ? "请留意后续更新" : stoppingNow ? "雨势正在减弱" : `预计 ${clockAfter(stopAt, now)} 前后停`,
        ].filter(Boolean).join(" · "),
        kind: "raining",
        severity: SEVERE_SKYCON.includes(weather.skycon) ? "warn" : "info",
        icon: storm ? "cloud.bolt.rain.fill" : snow ? "cloud.snow.fill" : "cloud.rain.fill",
        short: stopText === null ? "持续数小时" : stopText,
      };
    }
    let startT: number | null = null;
    for (let i = 0; i < hourly.length; i++) {
      if (willRain(hourly[i])) {
        const t = Date.parse(hourly[i].datetime);
        if (!isNaN(t)) {
          startT = t;
          break;
        }
      }
    }
    if (startT !== null) {
      const mins = (startT - now.getTime()) / 60_000;
      // 降水落在当前这一小时区间内：无法精确到分钟，直接提示「即将下雨」
      if (mins <= 1) {
        return {
          text: `未来 1 小时内可能下${rainWord}`,
          detail: "建议随身带伞",
          kind: "soon",
          severity: "info",
          icon: "umbrella.fill",
          short: "即将下雨",
        };
      }
      const startAt = Math.max(5, mins);
      return {
        text: `约 ${approxDuration(startAt)}后下${rainWord}`,
        detail: `预计 ${clockAfter(startAt, now)} 前后开始`,
        kind: "soon",
        severity: "info",
        icon: "umbrella.fill",
        short: `约 ${approxDuration(startAt)}后下${rainWord}`,
      };
    }
  }

  // 4) 无逐分钟与逐小时数据时，至少提示当前实况
  if (raining) {
    const skyText = `${skyInfo(weather.skycon).text}中`;
    return {
      text: skyText,
      detail: [
        weather.nearestDistance != null && weather.nearestDistance < 5000
          ? `附近 ${Math.round(weather.nearestDistance / 100) * 100} 米有降水`
          : "暂无逐分钟倒计时数据",
      ].filter(Boolean).join(" · "),
      kind: "raining",
      severity: SEVERE_SKYCON.includes(weather.skycon) ? "warn" : "info",
      icon: SEVERE_SKYCON.includes(weather.skycon)
        ? "exclamationmark.triangle.fill"
        : snow
          ? "cloud.snow.fill"
          : "cloud.rain.fill",
      short: skyText,
    };
  }

  return null;
}

/**
 * 没有降雨 / 气象预警 / 其他提醒时，若手头有逐小时降水数据，就明确告诉用户「未来无雨」，
 * 让提醒栏始终有内容（与设计稿一致）；没有逐小时数据时返回 null。
 */
export function noRainNote(weather: Weather | null): RainNote | null {
  if (!weather || !weather.hourlyPrecip || weather.hourlyPrecip.length === 0) return null;
  return {
    text: "未来 24 小时无降雨",
    detail: "出门不用担心降雨",
    kind: "tip",
    severity: "info",
    tone: "neutral",
    icon: "umbrella",
    short: "未来无雨",
  };
}

/**
 * 没有降雨 / 气象预警时，给出其他值得提醒的天气：雾霾、大风、高温、严寒、空气污染。
 * 都不满足时返回 null，保持主界面极简（同设计稿的「晴天」状态）。
 */
export function weatherTip(weather: Weather | null): RainNote | null {
  if (!weather) return null;
  const sky = weather.skycon;
  const feel = weather.apparent;

  if (/FOG/.test(sky)) {
    return {
      text: "有雾，出行注意安全",
      detail: "能见度较低，驾车请减速慢行",
      kind: "tip",
      severity: "warn",
      tone: "warn",
      icon: "cloud.fog.fill",
      short: "有雾，注意安全",
    };
  }
  if (/HAZE|DUST|SAND/.test(sky)) {
    const name = skyInfo(sky).text;
    return {
      text: `${name}，建议佩戴口罩`,
      detail: weather.aqi >= 0 ? `空气质量 ${weather.aqiLabel}` : "",
      kind: "tip",
      severity: "warn",
      tone: "warn",
      icon: "sun.haze.fill",
      short: `${name}，戴口罩`,
    };
  }
  if (sky === "WIND") {
    return {
      text: "大风天气，注意防风",
      detail: "户外请远离临时搭建物与高空坠物区域",
      kind: "tip",
      severity: "warn",
      tone: "warn",
      icon: "wind",
      short: "大风，注意防风",
    };
  }
  if (feel >= 35) {
    return {
      text: `体感 ${feel}°，高温注意防暑`,
      detail: "避免正午长时间户外活动，及时补水",
      kind: "tip",
      severity: "warn",
      tone: "warn",
      icon: "thermometer.sun.fill",
      short: `体感 ${feel}°，注意防暑`,
    };
  }
  if (feel <= 0) {
    return {
      text: `体感 ${feel}°，注意保暖`,
      detail: "外出请添衣，谨防感冒",
      kind: "tip",
      severity: "info",
      tone: "neutral",
      icon: "thermometer.snowflake",
      short: `体感 ${feel}°，注意保暖`,
    };
  }
  if (weather.aqi >= 150) {
    return {
      text: `空气${weather.aqiLabel}`,
      detail: "敏感人群请减少外出",
      kind: "tip",
      severity: "warn",
      tone: "warn",
      icon: "aqi.low",
      short: `空气${weather.aqiLabel}，少外出`,
    };
  }
  if (weather.aqi >= 100) {
    return {
      text: `空气${weather.aqiLabel}`,
      detail: "敏感人群适当减少户外活动",
      kind: "tip",
      severity: "info",
      tone: "neutral",
      icon: "aqi.medium",
      short: `空气${weather.aqiLabel}`,
    };
  }
  return null;
}

export function aqiLabelOf(aqi: number): string {
  if (aqi < 0) return "—";
  if (aqi <= 50) return "优";
  if (aqi <= 100) return "良";
  if (aqi <= 150) return "轻度污染";
  if (aqi <= 200) return "中度污染";
  if (aqi <= 300) return "重度污染";
  return "严重污染";
}

/** 小组件里用的短标签，避免「轻度污染」这类长文案把其他列挤掉 */
export function aqiShortLabel(aqi: number, label?: string | null): string {
  if (aqi < 0) return "—";
  const full = (label ?? aqiLabelOf(aqi)).trim();
  return full
    .replace("轻度污染", "轻度")
    .replace("中度污染", "中度")
    .replace("重度污染", "重度")
    .replace("严重污染", "严重");
}

export function aqiColor(aqi: number): string {
  if (aqi < 0) return "#8E8E93";
  if (aqi <= 50) return "#34C759";
  if (aqi <= 100) return "#FFD60A";
  if (aqi <= 150) return "#FF9F0A";
  if (aqi <= 200) return "#FF453A";
  if (aqi <= 300) return "#BF5AF2";
  return "#7D1D3F";
}

// ============================================================================
// 天气图标与气泡配色
// ============================================================================

export type SkyInfo = {
  icon: string;
  emoji: string;
  text: string;
  tint: string;
  bubble: { light: string; dark: string };
};

const AMBER: { light: string; dark: string } = {
  light: "rgba(255,159,10,0.16)",
  dark: "rgba(255,159,10,0.24)",
};
const GRAY: { light: string; dark: string } = {
  light: "rgba(142,142,147,0.16)",
  dark: "rgba(142,142,147,0.24)",
};
const BLUE: { light: string; dark: string } = {
  light: "rgba(10,132,255,0.15)",
  dark: "rgba(10,132,255,0.26)",
};
const CYAN: { light: string; dark: string } = {
  light: "rgba(100,210,255,0.18)",
  dark: "rgba(100,210,255,0.24)",
};
const VIOLET: { light: string; dark: string } = {
  light: "rgba(191,90,242,0.16)",
  dark: "rgba(191,90,242,0.24)",
};
const EARTH: { light: string; dark: string } = {
  light: "rgba(162,132,94,0.18)",
  dark: "rgba(162,132,94,0.26)",
};

const SKY_MAP: Record<string, SkyInfo> = {
  CLEAR_DAY: {  emoji: "☀️",icon: "sun.max.fill", text: "晴", tint: "#FF9F0A", bubble: AMBER },
  CLEAR_NIGHT: {  emoji: "🌙",icon: "moon.stars.fill", text: "晴", tint: "#BF5AF2", bubble: VIOLET },
  PARTLY_CLOUDY_DAY: {  emoji: "⛅️",icon: "cloud.sun.fill", text: "多云", tint: "#FF9F0A", bubble: AMBER },
  PARTLY_CLOUDY_NIGHT: {  emoji: "☁️",icon: "cloud.moon.fill", text: "多云", tint: "#BF5AF2", bubble: VIOLET },
  CLOUDY: {  emoji: "☁️",icon: "cloud.fill", text: "阴", tint: "#8E8E93", bubble: GRAY },
  LIGHT_HAZE: {  emoji: "🌁",icon: "sun.haze.fill", text: "轻度雾霾", tint: "#A2845E", bubble: EARTH },
  MODERATE_HAZE: {  emoji: "🌁",icon: "sun.haze.fill", text: "中度雾霾", tint: "#A2845E", bubble: EARTH },
  HEAVY_HAZE: {  emoji: "🌁",icon: "sun.haze.fill", text: "重度雾霾", tint: "#A2845E", bubble: EARTH },
  LIGHT_RAIN: {  emoji: "🌦️",icon: "cloud.drizzle.fill", text: "小雨", tint: "#0A84FF", bubble: BLUE },
  MODERATE_RAIN: {  emoji: "🌧️",icon: "cloud.rain.fill", text: "中雨", tint: "#0A84FF", bubble: BLUE },
  HEAVY_RAIN: {  emoji: "🌧️",icon: "cloud.heavyrain.fill", text: "大雨", tint: "#0A84FF", bubble: BLUE },
  STORM_RAIN: {  emoji: "⛈️",icon: "cloud.bolt.rain.fill", text: "暴雨", tint: "#5E5CE6", bubble: BLUE },
  FOG: {  emoji: "🌁",icon: "cloud.fog.fill", text: "雾", tint: "#8E8E93", bubble: GRAY },
  LIGHT_SNOW: {  emoji: "🌨️",icon: "snowflake", text: "小雪", tint: "#64D2FF", bubble: CYAN },
  MODERATE_SNOW: {  emoji: "❄️",icon: "cloud.snow.fill", text: "中雪", tint: "#64D2FF", bubble: CYAN },
  HEAVY_SNOW: {  emoji: "❄️",icon: "cloud.snow.fill", text: "大雪", tint: "#64D2FF", bubble: CYAN },
  STORM_SNOW: {  emoji: "🌨️",icon: "wind.snow", text: "暴雪", tint: "#64D2FF", bubble: CYAN },
  DUST: {  emoji: "🌪️",icon: "sun.dust.fill", text: "浮尘", tint: "#A2845E", bubble: EARTH },
  SAND: {  emoji: "🌪️",icon: "sun.dust.fill", text: "沙尘", tint: "#A2845E", bubble: EARTH },
  WIND: {  emoji: "💨",icon: "wind", text: "大风", tint: "#8E8E93", bubble: GRAY },
  ALERT: {  emoji: "⚠️",icon: "exclamationmark.triangle.fill", text: "恶劣天气", tint: "#FF9F0A", bubble: AMBER },
};

export function skyInfo(skycon?: string): SkyInfo {
  const key = skycon ?? "";
  return SKY_MAP[key] || SKY_MAP.CLOUDY;
}

// ============================================================================
// 文本与时间
// ============================================================================

export function greetingText(date = new Date()): string {
  const h = date.getHours();
  if (h >= 5 && h < 8) return "早上好，";
  if (h >= 8 && h < 11) return "上午好，";
  if (h >= 11 && h < 13) return "中午好，";
  if (h >= 13 && h < 18) return "下午好，";
  if (h >= 18 && h < 23) return "晚上好，";
  return "夜深了，";
}

const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

export function dateShortText(date = new Date()): string {
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function dateLongText(date = new Date()): string {
  return `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAYS[date.getDay()]}`;
}

export function formatClock(timestamp: number): string {
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

// ============================================================================
// 汇总：位置 + 地名 + 天气（失败自动沿用缓存）
// ============================================================================

export async function collectData(options?: {
  forceLocation?: boolean;
  forceWeather?: boolean;
}): Promise<Collected> {
  const startedAt = Date.now();
  const settings = loadSettings();
  const located = await locate(!!options?.forceLocation);
  const point = located.point;

  let weather: Weather | null = Storage.get<Weather>(KEYS.weather) ?? null;
  let weatherError = "";
  let place: Place = point
    ? { name: "当前位置", coord: coordinateText(point.latitude, point.longitude) }
    : { name: "等待定位", coord: "--" };

  if (point) {
    const weatherTask = (async (): Promise<{ fresh: Weather | null; error: string }> => {
      // 按数据源检查必要配置
      if (settings.source === "caiyun" && !settings.token.trim()) {
        return { fresh: null, error: "请先在 App 中填写彩云 Token" };
      }
      // 短时间内的重复渲染直接用刚拿到不久的实况，避免每次点击都等网络
      if (!options?.forceWeather && weather && Date.now() - weather.updatedAt < 45_000) {
        return { fresh: null, error: "" };
      }
      try {
        // 天气请求总时限 6 秒，超时就先用缓存里的实况，避免拖住小组件渲染
        const fresh = await withTimeout(
          fetchWeatherBySource(settings, point.latitude, point.longitude),
          6000,
          "天气请求超时"
        );
        Storage.set(KEYS.weather, fresh);
        return { fresh, error: "" };
      } catch (e: any) {
        return { fresh: null, error: e?.message ? String(e.message) : "天气获取失败" };
      }
    })();

    const placeTask = resolvePlace(point.latitude, point.longitude).catch(() => place);

    const [resolvedPlace, weatherResult] = await Promise.all([placeTask, weatherTask]);

    place = resolvedPlace;
    if (weatherResult.fresh) weather = weatherResult.fresh;
    weatherError = weatherResult.error;

    // 只用本次定位对应的地名补查，不能拿默认北京或旧定位匹配。
    // 预警只是补充信息：前面耗时已较多时直接跳过，查询也给 2 秒上限。
    if (
      weather &&
      !weatherError &&
      settings.source === "caiyun" &&
      !weather.alertTitle &&
      Date.now() - startedAt < 4500
    ) {
      const geo = Storage.get<PlaceCache>(KEYS.place);
      const key = `${point.latitude.toFixed(2)},${point.longitude.toFixed(2)}`;
      const code = geo?.key === key ? chinaCityCodeForName(geo.name.split(" ")[0]) : null;
      if (code) {
        try {
          const text = await withTimeout(
            fetchChinaText(`https://d1.weather.com.cn/dingzhi/${code}.html`, 3),
            2000,
            "预警查询超时"
          );
          const title = chinaAlertTitle(text, code);
          if (title) weather = { ...weather, alertTitle: title, alertCode: null };
        } catch (e) {
          // 预警查询超时或失败时忽略，不影响主天气
        }
      }
    }
  } else {
    weatherError = "无法获取定位，请先打开 Scripting 允许定位";
  }

  return {
    settings,
    point,
    fromCache: located.fromCache,
    place,
    weather,
    rain: rainNote(weather) ?? weatherTip(weather) ?? noRainNote(weather),
    weatherError,
  };
}
