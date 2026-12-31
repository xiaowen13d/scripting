// lib/weather.ts —— GlassWidget 天气数据层：把三种数据源统一成同一套结构
// 数据源：caiyun（彩云，需 Token）/ china（中国天气，免 Key，9 位城市代码）/ openmeteo（免 Key，默认）
// 只依赖 fetch + Storage + Location，小组件扩展、AppIntent、主 App 都能用。
import { fetch } from "scripting"
import { chinaCityCodeForName } from "./cities"

export type WeatherSource = "caiyun" | "china" | "openmeteo"

export const WEATHER_SOURCES: { value: WeatherSource; label: string; hint: string }[] = [
  { value: "openmeteo", label: "Open-Meteo", hint: "免 Key，按定位取数，默认" },
  { value: "china", label: "中国天气", hint: "免 Key，按 9 位城市代码取数" },
  { value: "caiyun", label: "彩云天气", hint: "需填写彩云 Token" },
]

export function normalizeSource(raw: string | null | undefined): WeatherSource {
  const v = String(raw ?? "").trim()
  return WEATHER_SOURCES.some((s) => s.value === v) ? (v as WeatherSource) : "openmeteo"
}

export function sourceLabel(source: WeatherSource): string {
  return WEATHER_SOURCES.find((s) => s.value === source)?.label ?? "Open-Meteo"
}

export const KEYS = {
  source: "glass-widget.source.v1",
  token: "glass-widget.caiyunToken.v1",
  cityCode: "glass-widget.chinaCityCode.v1",
  current: "glass-widget.weather.v1",
  detail: "glass-widget.detail.v1",
  location: "glass-widget.location.v1",
  place: "glass-widget.place.v1",
}

export type WeatherSettings = {
  source: WeatherSource
  token: string
  cityCode: string
}

export function loadWeatherSettings(): WeatherSettings {
  const code = String(Storage.get<string>(KEYS.cityCode) ?? "").trim()
  return {
    source: normalizeSource(Storage.get<string>(KEYS.source)),
    token: String(Storage.get<string>(KEYS.token) ?? "").trim(),
    cityCode: /^\d{9}$/.test(code) ? code : "",
  }
}

export function saveWeatherSettings(patch: Partial<WeatherSettings>) {
  if (patch.source !== undefined) Storage.set(KEYS.source, normalizeSource(patch.source))
  if (patch.token !== undefined) Storage.set(KEYS.token, String(patch.token ?? "").trim())
  if (patch.cityCode !== undefined) Storage.set(KEYS.cityCode, String(patch.cityCode ?? "").replace(/\D/g, "").slice(0, 9))
}

// ============================================================================
// 天空状态（内部统一用彩云 skycon 枚举）
// ============================================================================

export type SkyInfo = { icon: string; text: string; tint: string; wet: boolean; snow: boolean }

const SKY_MAP: Record<string, SkyInfo> = {
  CLEAR_DAY: { icon: "sun.max.fill", text: "晴", tint: "#FF9F0A", wet: false, snow: false },
  CLEAR_NIGHT: { icon: "moon.stars.fill", text: "晴", tint: "#BF5AF2", wet: false, snow: false },
  PARTLY_CLOUDY_DAY: { icon: "cloud.sun.fill", text: "多云", tint: "#FF9F0A", wet: false, snow: false },
  PARTLY_CLOUDY_NIGHT: { icon: "cloud.moon.fill", text: "多云", tint: "#BF5AF2", wet: false, snow: false },
  CLOUDY: { icon: "cloud.fill", text: "阴", tint: "#8E8E93", wet: false, snow: false },
  LIGHT_HAZE: { icon: "sun.haze.fill", text: "轻度雾霾", tint: "#A2845E", wet: false, snow: false },
  MODERATE_HAZE: { icon: "sun.haze.fill", text: "中度雾霾", tint: "#A2845E", wet: false, snow: false },
  HEAVY_HAZE: { icon: "sun.haze.fill", text: "重度雾霾", tint: "#A2845E", wet: false, snow: false },
  LIGHT_RAIN: { icon: "cloud.drizzle.fill", text: "小雨", tint: "#0A84FF", wet: true, snow: false },
  MODERATE_RAIN: { icon: "cloud.rain.fill", text: "中雨", tint: "#0A84FF", wet: true, snow: false },
  HEAVY_RAIN: { icon: "cloud.heavyrain.fill", text: "大雨", tint: "#0A84FF", wet: true, snow: false },
  STORM_RAIN: { icon: "cloud.bolt.rain.fill", text: "暴雨", tint: "#5E5CE6", wet: true, snow: false },
  FOG: { icon: "cloud.fog.fill", text: "雾", tint: "#8E8E93", wet: false, snow: false },
  LIGHT_SNOW: { icon: "cloud.snow.fill", text: "小雪", tint: "#64D2FF", wet: true, snow: true },
  MODERATE_SNOW: { icon: "cloud.snow.fill", text: "中雪", tint: "#64D2FF", wet: true, snow: true },
  HEAVY_SNOW: { icon: "cloud.snow.fill", text: "大雪", tint: "#64D2FF", wet: true, snow: true },
  STORM_SNOW: { icon: "wind.snow", text: "暴雪", tint: "#64D2FF", wet: true, snow: true },
  DUST: { icon: "sun.dust.fill", text: "浮尘", tint: "#A2845E", wet: false, snow: false },
  SAND: { icon: "sun.dust.fill", text: "沙尘", tint: "#A2845E", wet: false, snow: false },
  WIND: { icon: "wind", text: "大风", tint: "#8E8E93", wet: false, snow: false },
  ALERT: { icon: "exclamationmark.triangle.fill", text: "恶劣天气", tint: "#FF9F0A", wet: false, snow: false },
}

export function skyInfo(sky: string | null | undefined): SkyInfo {
  return SKY_MAP[String(sky ?? "").toUpperCase()] || SKY_MAP.CLOUDY
}

export function isWetSky(sky: string | null | undefined): boolean {
  return skyInfo(sky).wet
}

export function isSnowSky(sky: string | null | undefined): boolean {
  return skyInfo(sky).snow
}

/** 中国天气图标码（d02 / n01 / 07 等）-> skycon */
export function chinaCodeToSky(code: string | null | undefined, night = false): string {
  const n = parseInt(String(code ?? "").replace(/^[a-z]/i, ""), 10)
  const clear = night ? "CLEAR_NIGHT" : "CLEAR_DAY"
  const partly = night ? "PARTLY_CLOUDY_NIGHT" : "PARTLY_CLOUDY_DAY"
  if (!Number.isFinite(n)) return "CLOUDY"
  if (n === 0) return clear
  if (n === 1) return partly
  if (n === 2) return "CLOUDY"
  if (n === 3 || n === 7 || n === 19 || n === 21) return "LIGHT_RAIN"
  if (n === 4 || n === 5 || n === 8 || n === 22) return "MODERATE_RAIN"
  if (n === 9 || n === 23) return "HEAVY_RAIN"
  if (n === 10 || n === 11 || n === 12 || n === 24 || n === 25) return "STORM_RAIN"
  if (n === 6 || n === 13 || n === 14 || n === 26) return "LIGHT_SNOW"
  if (n === 15 || n === 27) return "MODERATE_SNOW"
  if (n === 16 || n === 28) return "HEAVY_SNOW"
  if (n === 17) return "STORM_SNOW"
  if (n === 18) return "FOG"
  if (n === 20 || n === 30 || n === 31) return "SAND"
  if (n === 29) return "DUST"
  if (n === 32 || n === 53) return "MODERATE_HAZE"
  return "CLOUDY"
}

/** Open-Meteo WMO 天气码 -> skycon */
export function wmoCodeToSky(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? "CLEAR_DAY" : "CLEAR_NIGHT"
  if (code === 1 || code === 2) return isDay ? "PARTLY_CLOUDY_DAY" : "PARTLY_CLOUDY_NIGHT"
  if (code === 3) return "CLOUDY"
  if (code === 45 || code === 48) return "FOG"
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) return "LIGHT_RAIN"
  if (code === 61 || code === 80) return "LIGHT_RAIN"
  if (code === 63 || code === 66 || code === 81) return "MODERATE_RAIN"
  if (code === 65 || code === 67 || code === 82) return "HEAVY_RAIN"
  if (code === 71 || code === 77 || code === 85) return "LIGHT_SNOW"
  if (code === 73) return "MODERATE_SNOW"
  if (code === 75 || code === 86) return "HEAVY_SNOW"
  if (code === 95 || code === 96 || code === 99) return "STORM_RAIN"
  return "CLOUDY"
}

/** 中文天气现象文本（如「小雨转阴」）-> skycon，取「转」之前的那段 */
export function chinaTextToSky(text: string | null | undefined, night = false): string {
  const t = String(text ?? "").trim()
  if (!t) return "CLOUDY"
  const first = t.split(/转/)[0] || t
  const d = night ? "NIGHT" : "DAY"
  if (/大暴雨|特大暴雨|暴雨/.test(first)) return "STORM_RAIN"
  if (/雷阵雨|雷雨/.test(first)) return "STORM_RAIN"
  if (/大雨/.test(first)) return "HEAVY_RAIN"
  if (/中雨|阵雨/.test(first)) return "MODERATE_RAIN"
  if (/小雨|毛毛雨|冻雨/.test(first)) return "LIGHT_RAIN"
  if (/雨夹雪/.test(first)) return "LIGHT_SNOW"
  if (/暴雪/.test(first)) return "STORM_SNOW"
  if (/大雪/.test(first)) return "HEAVY_SNOW"
  if (/中雪/.test(first)) return "MODERATE_SNOW"
  if (/小雪|阵雪/.test(first)) return "LIGHT_SNOW"
  if (/强沙尘暴|沙尘暴/.test(first)) return "SAND"
  if (/浮尘/.test(first)) return "DUST"
  if (/扬沙|沙尘/.test(first)) return "SAND"
  if (/霾/.test(first)) return "MODERATE_HAZE"
  if (/雾/.test(first)) return "FOG"
  if (/大风|台风/.test(first)) return "WIND"
  if (/晴/.test(first)) return /云/.test(first) ? `PARTLY_CLOUDY_${d}` : `CLEAR_${d}`
  if (/多云/.test(first)) return `PARTLY_CLOUDY_${d}`
  if (/阴/.test(first)) return "CLOUDY"
  return "CLOUDY"
}

export function aqiLabelOf(aqi: number | null | undefined): string {
  if (aqi == null || !Number.isFinite(aqi) || aqi < 0) return "—"
  if (aqi <= 50) return "优"
  if (aqi <= 100) return "良"
  if (aqi <= 150) return "轻度污染"
  if (aqi <= 200) return "中度污染"
  if (aqi <= 300) return "重度污染"
  return "严重污染"
}

export function aqiColor(aqi: number | null | undefined): string {
  if (aqi == null || !Number.isFinite(aqi) || aqi < 0) return "#8E8E93"
  if (aqi <= 50) return "#34C759"
  if (aqi <= 100) return "#FFD60A"
  if (aqi <= 150) return "#FF9F0A"
  if (aqi <= 200) return "#FF453A"
  if (aqi <= 300) return "#BF5AF2"
  return "#7D1D3F"
}

export type HourItem = {
  time: number
  temp: number | null
  sky: string
  text: string
  prob: number | null
  precip: number | null
  span: number
  isDay: boolean
}

export type DayItem = {
  time: number
  label: string
  dateText: string
  sky: string
  text: string
  tmax: number | null
  tmin: number | null
  prob: number | null
  precip: number | null
}

export type DetailCurrent = {
  temp: number | null
  feels: number | null
  sky: string
  text: string
  isDay: boolean
  humidity: number | null
  wind: string | null
  pressure: number | null
  cloud: number | null
  precip: number | null
  visibility: number | null
  aqi: number | null
  aqiLabel: string | null
  uv: number | null
  uvText: string | null
  sunrise: string | null
  sunset: string | null
  alert: string | null
}

export type RainSummary = {
  kind: "raining" | "soon" | "dry" | "unknown"
  title: string
  detail: string
  icon: string
}

export type WeatherDetail = {
  source: WeatherSource
  city: string
  updatedAt: number
  current: DetailCurrent
  hourly: HourItem[]
  daily: DayItem[]
  rain: RainSummary
  note: string | null
}

export type CurrentWeather = {
  temp: number | null
  sky: string
  text: string
  isDay: boolean
  city: string
  updatedAt: number
  source: WeatherSource
  /** 仅本次拉取失败时带上，不写入缓存 */
  error?: string
}

// ============================================================================
// 通用小工具
// ============================================================================

const HOUR_MS = 3600 * 1000
const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

function pad2(n: number) {
  return String(n).padStart(2, "0")
}

export function fmtClock(ts: number): string {
  const d = new Date(ts)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function num(v: any): number | null {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""))
  return Number.isFinite(n) ? n : null
}

function roundOrNull(v: any): number | null {
  const n = num(v)
  return n == null ? null : Math.round(n)
}

/** 解析 "2026-12-31T17:00"（本地）/ "2026-12-31T17:00+08:00"（带时区）/ "2026-12-31" */
function parseTimeText(s: string | null | undefined): number | null {
  if (!s) return null
  const str = String(s)
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(str)
  if (!m) {
    const t = Date.parse(str)
    return Number.isFinite(t) ? t : null
  }
  if (/z|[+-]\d{2}:?\d{2}$/i.test(str)) {
    const t = Date.parse(str)
    if (Number.isFinite(t)) return t
  }
  return new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] ?? "12"),
    Number(m[5] ?? "0"),
    Number(m[6] ?? "0")
  ).getTime()
}

/** 中国天气只给「31日23时」这种：按当前年月推，明显早于现在就算跨月 */
function chinaDateTime(day: number, hour: number, now: Date): number {
  let year = now.getFullYear()
  let month = now.getMonth()
  const base = new Date(year, month, day, hour).getTime()
  if (base < now.getTime() - 15 * 86400000) {
    month += 1
    if (month > 11) {
      month = 0
      year += 1
    }
    return new Date(year, month, day, hour).getTime()
  }
  return base
}

function dayLabel(ts: number, index: number): string {
  if (index === 0) return "今天"
  if (index === 1) return "明天"
  return WEEK[new Date(ts).getDay()]
}

function windDirText(deg: any): string {
  const n = num(deg)
  if (n == null) return ""
  const dirs = ["北风", "东北风", "东风", "东南风", "南风", "西南风", "西风", "西北风"]
  const idx = Math.round((((n % 360) + 360) % 360) / 45) % 8
  return dirs[idx]
}

function withTimeout<T>(p: Promise<T>, ms: number, label = "请求超时"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms)
    p.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      }
    )
  })
}

// ============================================================================
// 定位与地名
// ============================================================================

export type GeoPoint = { latitude: number; longitude: number }

const FALLBACK_POINT: GeoPoint = { latitude: 22.54, longitude: 114.06 }

export async function getLocation(opts?: { force?: boolean; timeout?: number }): Promise<{ point: GeoPoint; fromCache: boolean }> {
  try {
    const info: any = await withTimeout(
      opts?.force ? Location.requestCurrent({ forceRequest: true }) : Location.requestCurrent(),
      opts?.timeout ?? 2500,
      "定位超时"
    )
    if (info && typeof info.latitude === "number" && typeof info.longitude === "number") {
      const point: GeoPoint = { latitude: info.latitude, longitude: info.longitude }
      Storage.set(KEYS.location, point)
      return { point, fromCache: false }
    }
  } catch {}
  const cached = Storage.get<GeoPoint>(KEYS.location)
  if (cached && typeof cached.latitude === "number" && typeof cached.longitude === "number") {
    return { point: cached, fromCache: true }
  }
  return { point: FALLBACK_POINT, fromCache: true }
}

/** 定位 -> 城市名（约 1 km 网格缓存，避免频繁反查） */
export async function resolveCity(point: GeoPoint, timeout = 2500): Promise<string> {
  const key = `${point.latitude.toFixed(2)},${point.longitude.toFixed(2)}`
  const cached = Storage.get<{ key: string; name: string }>(KEYS.place)
  if (cached && cached.key === key && cached.name) return cached.name
  try {
    const list: any = await withTimeout(
      Location.reverseGeocode({ latitude: point.latitude, longitude: point.longitude, locale: "zh_CN" }),
      timeout,
      "地名反查超时"
    )
    const p = list && list[0]
    const name = p?.locality || p?.subLocality || p?.name || ""
    if (name) {
      Storage.set(KEYS.place, { key, name: String(name) })
      return String(name)
    }
  } catch {}
  return cached?.name || "当前位置"
}

// ============================================================================
// 中国天气（免 Key，9 位城市代码）
// ============================================================================

const CHINA_HEADERS: Record<string, string> = {
  Referer: "https://www.weather.com.cn/",
  "User-Agent":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
}

async function fetchText(url: string, timeout = 8, headers?: Record<string, string>): Promise<string | null> {
  try {
    const resp = await fetch(url, { timeout, headers: headers ?? CHINA_HEADERS } as any)
    if (!resp.ok) return null
    return await resp.text()
  } catch {
    return null
  }
}

/** 从中国天气的 JS 变量文件里截取 `var name = {...}` 的 JSON 对象 */
function extractVarJson<T>(text: string | null, name: string): T | null {
  if (!text) return null
  const idx = text.indexOf(`var ${name}`)
  const start = text.indexOf("{", idx >= 0 ? idx : 0)
  if (start < 0) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inStr) {
      if (esc) esc = false
      else if (ch === "\\") esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === "{") depth++
    else if (ch === "}") {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1)) as T
        } catch {
          return null
        }
      }
    }
  }
  return null
}

function chinaCityCodeFor(settings: WeatherSettings, cityName: string | null): string | null {
  if (/^\d{9}$/.test(settings.cityCode)) return settings.cityCode
  return chinaCityCodeForName(cityName)
}

async function chinaSk(code: string): Promise<any> {
  const text = await fetchText(`https://d1.weather.com.cn/sk_2d/${code}.html`)
  const sk = extractVarJson<any>(text, "dataSK")
  if (sk && sk.temp != null) return sk
  const text2 = await fetchText(`https://d1.weather.com.cn/weather_index/${code}.html`)
  const sk2 = extractVarJson<any>(text2, "dataSK")
  if (sk2 && sk2.temp != null) return sk2
  throw new Error("未取到中国天气实况，请检查城市代码或网络")
}

function chinaAlertFrom(text: string | null): string | null {
  const rows = extractVarJson<any>(text, "alarmDZ")?.w
  if (!Array.isArray(rows)) return null
  const levels = ["蓝色", "黄色", "橙色", "红色"]
  const now = Date.now()
  const alerts = rows.flatMap((row: any) => {
    const name = typeof row?.w5 === "string" ? row.w5.trim() : ""
    if (!name || /^(Cancel|Expired)$/i.test(String(row?.w14 ?? ""))) return []
    const end = typeof row.w15 === "string" ? Date.parse(row.w15.replace(" ", "T") + "+08:00") : NaN
    if (Number.isFinite(end) && end <= now) return []
    const level = levels.indexOf(row.w7)
    return [{ title: `${name}${levels[level] ?? ""}预警`, level, priority: /台风|暴雨/.test(name) ? 1 : 0 }]
  })
  alerts.sort((a: any, b: any) => b.level - a.level || b.priority - a.priority)
  return alerts[0]?.title ?? null
}

// ============================================================================
// 实况（小组件 / AppIntent 用）
// ============================================================================

function isNightHour(h: number): boolean {
  return h >= 19 || h < 6
}

function caiyunErrMsg(j: any, status: number): string {
  const e = j?.error
  if (typeof e === "string" && e) return e
  if (e && typeof e.message === "string" && e.message) return e.message
  if (e && typeof e.description === "string" && e.description) return e.description
  return `彩云接口返回 HTTP ${status}`
}

async function caiyunRequest(token: string, lat: number, lon: number, extra: string): Promise<any> {
  const coord = `${lon.toFixed(4)},${lat.toFixed(4)}`
  const url = `https://api.caiyunapp.com/v2.6/${encodeURIComponent(token)}/${coord}/weather?alert=true${extra}`
  const resp = await fetch(url, { timeout: 8 })
  const j: any = await resp.json().catch(() => null)
  if (!resp.ok || !j?.result?.realtime) throw new Error(caiyunErrMsg(j, resp.status))
  return j.result
}

async function fetchOpenMeteoCurrent(lat: number, lon: number): Promise<CurrentWeather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,weather_code,is_day&timezone=auto&forecast_days=1`
  const resp = await fetch(url, { timeout: 8 })
  if (!resp.ok) throw new Error(`Open-Meteo 请求失败（HTTP ${resp.status}）`)
  const j: any = await resp.json()
  const cur = j?.current
  if (!cur || typeof cur.temperature_2m !== "number") throw new Error("Open-Meteo 返回数据异常")
  const isDay = cur.is_day === 1
  const sky = wmoCodeToSky(typeof cur.weather_code === "number" ? cur.weather_code : 3, isDay)
  return {
    temp: Math.round(cur.temperature_2m),
    sky,
    text: skyInfo(sky).text,
    isDay,
    city: "",
    updatedAt: Date.now(),
    source: "openmeteo",
  }
}

async function fetchChinaCurrent(code: string, city: string): Promise<CurrentWeather> {
  const sk = await chinaSk(code)
  const now = new Date()
  const rawCode = String(sk.weathercode ?? "")
  const night = rawCode ? /^n/i.test(rawCode) : isNightHour(now.getHours())
  const sky = chinaCodeToSky(rawCode, night)
  const temp = num(sk.temp)
  if (temp == null) throw new Error("中国天气实况数据异常")
  const text = String(sk.weather ?? "").trim()
  return {
    temp: Math.round(temp),
    sky,
    text: text || skyInfo(sky).text,
    isDay: !night,
    city: city || String(sk.cityname ?? ""),
    updatedAt: Date.now(),
    source: "china",
  }
}

async function fetchCaiyunCurrent(token: string, lat: number, lon: number): Promise<CurrentWeather> {
  let result: any
  try {
    result = await caiyunRequest(token, lat, lon, "&hourlysteps=1&dailysteps=1")
  } catch {
    // 综合接口不可用时退回实况接口
    const coord = `${lon.toFixed(4)},${lat.toFixed(4)}`
    const resp = await fetch(`https://api.caiyunapp.com/v2.6/${encodeURIComponent(token)}/${coord}/realtime?alert=true`, { timeout: 6 })
    const j: any = await resp.json().catch(() => null)
    if (!resp.ok || !j?.result?.realtime) throw new Error(caiyunErrMsg(j, resp.status))
    result = j.result
  }
  const rt = result.realtime
  const temp = num(rt?.temperature)
  if (temp == null) throw new Error("彩云返回数据异常")
  const skyRaw = String(rt.skycon ?? "CLOUDY").toUpperCase()
  const sky = SKY_MAP[skyRaw] ? skyRaw : "CLOUDY"
  const isDay = sky.includes("_DAY") || (!sky.includes("_NIGHT") && !isNightHour(new Date().getHours()))
  return {
    temp: Math.round(temp),
    sky,
    text: skyInfo(sky).text,
    isDay,
    city: "",
    updatedAt: Date.now(),
    source: "caiyun",
  }
}

async function fetchCurrentBySource(settings: WeatherSettings, point: GeoPoint, city: string): Promise<CurrentWeather> {
  let current: CurrentWeather
  if (settings.source === "china") {
    const code = chinaCityCodeFor(settings, city)
    if (!code) throw new Error("定位城市没有对应的中国天气代码，请在设置里填写 9 位城市代码")
    current = await fetchChinaCurrent(code, "")
  } else if (settings.source === "caiyun") {
    if (!settings.token) throw new Error("请先在 App 里填写彩云 Token")
    current = await fetchCaiyunCurrent(settings.token, point.latitude, point.longitude)
  } else {
    current = await fetchOpenMeteoCurrent(point.latitude, point.longitude)
  }
  if (!current.city) current.city = city
  return current
}

/** 取实况：定位 -> 反查城市 -> 按数据源取数；失败自动回退缓存 */
export async function loadCurrent(opts?: { force?: boolean; timeout?: number }): Promise<CurrentWeather> {
  const settings = loadWeatherSettings()
  const cached = Storage.get<CurrentWeather>(KEYS.current)
  const loc = await getLocation({ force: opts?.force, timeout: opts?.timeout ?? 2500 })
  const city = await resolveCity(loc.point)

  // 刚取过且数据源没变：直接用缓存，省得每次都等网络
  if (!opts?.force && cached && cached.source === settings.source && Date.now() - cached.updatedAt < 45 * 1000) {
    return { ...cached, city: cached.city || city }
  }

  try {
    const fresh = await withTimeout(fetchCurrentBySource(settings, loc.point, city), 9000, "天气请求超时")
    fresh.city = fresh.city || city
    Storage.set(KEYS.current, fresh)
    return fresh
  } catch (e: any) {
    const msg = String(e?.message ?? e ?? "天气获取失败")
    if (cached && cached.temp != null) return { ...cached, city: cached.city || city, error: msg }
    return {
      temp: null,
      sky: "CLOUDY",
      text: "阴",
      isDay: true,
      city: city || cached?.city || "深圳市",
      updatedAt: 0,
      source: settings.source,
      error: msg,
    }
  }
}

// ============================================================================
// 降雨提示
// ============================================================================

function isWetHour(h: HourItem): boolean {
  if (h.precip != null && h.precip >= 0.1) return true
  if (h.prob != null && h.prob >= 50) return true
  return isWetSky(h.sky)
}

function uvLabel(uv: number): string {
  if (uv <= 2) return "弱"
  if (uv <= 5) return "中等"
  if (uv <= 7) return "强"
  if (uv <= 10) return "很强"
  return "极强"
}

export function buildRainSummary(current: DetailCurrent, hourly: HourItem[], now = Date.now()): RainSummary {
  const rainingNow = isWetSky(current.sky) || (current.precip != null && current.precip >= 0.1)
  const future = hourly.filter((h) => h.time > now)
  const snowNow = isSnowSky(current.sky) || (current.text || "").includes("雪")

  if (future.length === 0) {
    if (rainingNow) {
      return {
        kind: "raining",
        title: snowNow ? "正在下雪" : "正在下雨",
        detail: "当前数据源暂无逐小时预报，请稍后再看",
        icon: snowNow ? "cloud.snow.fill" : "cloud.rain.fill",
      }
    }
    return { kind: "unknown", title: "暂无逐小时降雨预报", detail: "当前数据源未提供逐小时数据", icon: "questionmark.circle" }
  }

  if (rainingNow) {
    const word = snowNow ? "雪" : "雨"
    let hours = 0
    let idx = 0
    while (idx < future.length && isWetHour(future[idx])) {
      hours += future[idx].span || 1
      idx++
    }
    if (idx === 0) {
      return {
        kind: "raining",
        title: `正在下${word}，预计很快转停`,
        detail: `预计 ${fmtClock(future[0].time)} 前后停`,
        icon: snowNow ? "cloud.snow.fill" : "cloud.rain.fill",
      }
    }
    if (idx >= future.length) {
      return {
        kind: "raining",
        title: `正在下${word}，未来 24 小时仍可能持续`,
        detail: "请留意后续更新",
        icon: snowNow ? "cloud.snow.fill" : "cloud.rain.fill",
      }
    }
    return {
      kind: "raining",
      title: `正在下${word}，预计还会持续约 ${hours} 小时`,
      detail: `预计 ${fmtClock(future[idx].time)} 前后转停`,
      icon: snowNow ? "cloud.snow.fill" : "cloud.rain.fill",
    }
  }

  const first = future.findIndex(isWetHour)
  if (first < 0) {
    let maxProb: number | null = null
    for (const h of future) if (h.prob != null && (maxProb == null || h.prob > maxProb)) maxProb = h.prob
    return {
      kind: "dry",
      title: "未来 24 小时无明显降雨",
      detail: maxProb != null ? `降水概率最高 ${maxProb}%` : "出行不用担心降雨",
      icon: "umbrella",
    }
  }

  let hours = 0
  let anySnow = snowNow
  let maxProb: number | null = null
  let i = first
  while (i < future.length && isWetHour(future[i])) {
    hours += future[i].span || 1
    if (isSnowSky(future[i].sky)) anySnow = true
    if (future[i].prob != null && (maxProb == null || (future[i].prob as number) > maxProb)) maxProb = future[i].prob
    i++
  }
  const word = anySnow ? "雪" : "雨"
  const startAt = future[first].time
  const leadH = Math.max(0, (startAt - now) / HOUR_MS)
  const leadText = leadH < 0.75 ? "不到 1 小时" : `约 ${Math.round(leadH)} 小时`
  const parts = [`${fmtClock(startAt)} 前后开始`, `预计持续约 ${hours} 小时`]
  if (maxProb != null && maxProb >= 50) parts.push(`概率 ${maxProb}%`)
  return {
    kind: "soon",
    title: `预计${leadText}后开始下${word}`,
    detail: parts.join(" · "),
    icon: "umbrella.fill",
  }
}

// ============================================================================
// 详情：Open-Meteo
// ============================================================================

function clockOfTimeText(s: any): string | null {
  const t = parseTimeText(typeof s === "string" ? s : null)
  return t == null ? null : fmtClock(t)
}

async function fetchOpenMeteoDetail(lat: number, lon: number, city: string): Promise<WeatherDetail> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,visibility` +
    `&hourly=temperature_2m,weather_code,is_day,precipitation_probability,precipitation` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum,precipitation_probability_max,uv_index_max` +
    `&timezone=auto&forecast_days=7`
  const resp = await fetch(url, { timeout: 12 })
  if (!resp.ok) throw new Error(`Open-Meteo 请求失败（HTTP ${resp.status}）`)
  const j: any = await resp.json()
  const cur = j?.current
  if (!cur || typeof cur.temperature_2m !== "number") throw new Error("Open-Meteo 返回数据异常")

  let aqi: number | null = null
  try {
    const airResp = await fetch(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi&timezone=auto`,
      { timeout: 8 }
    )
    if (airResp.ok) {
      const air: any = await airResp.json()
      const v = air?.current?.us_aqi
      if (typeof v === "number") aqi = Math.round(v)
    }
  } catch {}

  const now = Date.now()
  const floorHour = Math.floor(now / HOUR_MS) * HOUR_MS
  const h = j?.hourly ?? {}
  const hTimes: string[] = Array.isArray(h.time) ? h.time : []
  const hourly: HourItem[] = []
  for (let i = 0; i < hTimes.length && hourly.length < 24; i++) {
    const t = parseTimeText(hTimes[i])
    if (t == null || t <= floorHour) continue
    const isDay = h.is_day?.[i] === 1
    const code = typeof h.weather_code?.[i] === "number" ? h.weather_code[i] : 3
    const sky = wmoCodeToSky(code, isDay)
    const prob = num(h.precipitation_probability?.[i])
    hourly.push({
      time: t,
      temp: roundOrNull(h.temperature_2m?.[i]),
      sky,
      text: skyInfo(sky).text,
      prob: prob == null ? null : Math.round(prob),
      precip: num(h.precipitation?.[i]),
      span: 1,
      isDay,
    })
  }

  const d = j?.daily ?? {}
  const dTimes: string[] = Array.isArray(d.time) ? d.time : []
  const daily: DayItem[] = []
  for (let i = 0; i < dTimes.length; i++) {
    const t = parseTimeText(dTimes[i])
    if (t == null) continue
    const dt = new Date(t)
    const code = typeof d.weather_code?.[i] === "number" ? d.weather_code[i] : 3
    const sky = wmoCodeToSky(code, true)
    const prob = num(d.precipitation_probability_max?.[i])
    daily.push({
      time: t,
      label: dayLabel(t, i),
      dateText: `${dt.getMonth() + 1}/${dt.getDate()}`,
      sky,
      text: skyInfo(sky).text,
      tmax: roundOrNull(d.temperature_2m_max?.[i]),
      tmin: roundOrNull(d.temperature_2m_min?.[i]),
      prob: prob == null ? null : Math.round(prob),
      precip: num(d.precipitation_sum?.[i]),
    })
  }

  const isDay = cur.is_day === 1
  const curSky = wmoCodeToSky(typeof cur.weather_code === "number" ? cur.weather_code : 3, isDay)
  const uv = roundOrNull(d.uv_index_max?.[0])
  const windDir = windDirText(cur.wind_direction_10m)
  const windSpeed = num(cur.wind_speed_10m)
  const current: DetailCurrent = {
    temp: roundOrNull(cur.temperature_2m),
    feels: roundOrNull(cur.apparent_temperature),
    sky: curSky,
    text: skyInfo(curSky).text,
    isDay,
    humidity: roundOrNull(cur.relative_humidity_2m),
    wind: windSpeed == null ? windDir || null : `${windDir} ${Math.round(windSpeed)} km/h`.trim(),
    pressure: roundOrNull(cur.pressure_msl),
    cloud: roundOrNull(cur.cloud_cover),
    precip: num(cur.precipitation),
    visibility: num(cur.visibility) == null ? null : Math.round((num(cur.visibility) as number) / 100) / 10,
    aqi,
    aqiLabel: aqi != null ? aqiLabelOf(aqi) : null,
    uv,
    uvText: uv == null ? null : `${uv}（${uvLabel(uv)}）`,
    sunrise: clockOfTimeText(d.sunrise?.[0]),
    sunset: clockOfTimeText(d.sunset?.[0]),
    alert: null,
  }

  return {
    source: "openmeteo",
    city,
    updatedAt: now,
    current,
    hourly,
    daily,
    rain: buildRainSummary(current, hourly, now),
    note: null,
  }
}

// ============================================================================
// 详情：中国天气
// ============================================================================

function dateFromDayNum(day: number, now: Date): Date {
  let y = now.getFullYear()
  let m = now.getMonth()
  let d = new Date(y, m, day)
  const todayStart = new Date(y, m, now.getDate()).getTime()
  if (d.getTime() < todayStart - 5 * 86400000) {
    m += 1
    if (m > 11) {
      m = 0
      y += 1
    }
    d = new Date(y, m, day)
  }
  return d
}

function parseChinaDay(block: string, index: number, now: Date): DayItem | null {
  const h1 = /<h1>([^<]*)<\/h1>/.exec(block)
  const mDay = /(\d+)日/.exec(h1?.[1] ?? "")
  if (!mDay) return null
  const date = dateFromDayNum(Number(mDay[1]), now)
  const labelRaw = /（([^）]+)）/.exec(h1?.[1] ?? "")?.[1] ?? ""
  const wea = /<p[^>]*class="wea"[^>]*>([^<]*)<\/p>/.exec(block)?.[1] ?? /class="wea"[^>]*title="([^"]*)"/.exec(block)?.[1] ?? ""
  const text = wea.trim()
  const dayCode = /class="png40\s+d(\d+)"/.exec(block)?.[1] ?? /class="png40\s+([dn]\d+)"/.exec(block)?.[1]
  const sky = text ? chinaTextToSky(text, false) : chinaCodeToSky(dayCode, false)
  const temBlock = /<p[^>]*class="tem"[^>]*>([\s\S]*?)<\/p>/.exec(block)?.[1] ?? ""
  const tmax = num(/<span[^>]*>\s*(-?\d+)/.exec(temBlock)?.[1])
  const tmin = num(/<i[^>]*>\s*(-?\d+)/.exec(temBlock)?.[1])
  const label = labelRaw || dayLabel(date.getTime(), index)
  return {
    time: date.getTime(),
    label,
    dateText: `${date.getMonth() + 1}/${date.getDate()}`,
    sky,
    text: text || skyInfo(sky).text,
    tmax: tmax == null ? null : Math.round(tmax),
    tmin: tmin == null ? null : Math.round(tmin),
    prob: null,
    precip: null,
  }
}

async function fetchChinaDetail(code: string, city: string): Promise<WeatherDetail> {
  if (!/^\d{9}$/.test(code)) throw new Error("中国天气城市代码应为 9 位数字")
  const [idxText, pageText] = await Promise.all([
    fetchText(`https://d1.weather.com.cn/weather_index/${code}.html`),
    fetchText(`https://www.weather.com.cn/weather/${code}.shtml`),
  ])
  const sk = extractVarJson<any>(idxText, "dataSK")
  if (!sk || sk.temp == null) throw new Error("未加载到中国天气实况，请检查城市代码或网络")
  const nowDate = new Date()
  const now = nowDate.getTime()
  const zs = extractVarJson<any>(idxText, "dataZS")?.zs
  const rawCode = String(sk.weathercode ?? "")
  const night = rawCode ? /^n/i.test(rawCode) : isNightHour(nowDate.getHours())
  const sky = chinaCodeToSky(rawCode, night)
  const temp = num(sk.temp)
  const aqi = parseInt(String(sk.aqi ?? ""), 10)
  const sd = num(String(sk.SD ?? "").replace(/[^\d.]/g, ""))
  const qy = num(sk.qy)
  const rain = num(sk.rain)
  const vis = num(String(sk.njd ?? "").replace(/[^\d.]/g, ""))
  const windText = [String(sk.WD ?? "").trim(), String(sk.WS ?? "").trim()].filter(Boolean).join(" ") || null
  const uvHint = typeof zs?.uv_hint === "string" ? zs.uv_hint.trim() : ""
  const current: DetailCurrent = {
    temp: temp == null ? null : Math.round(temp),
    feels: null,
    sky,
    text: String(sk.weather ?? "").trim() || skyInfo(sky).text,
    isDay: !night,
    humidity: sd == null ? null : Math.round(sd),
    wind: windText,
    pressure: qy == null ? null : Math.round(qy),
    cloud: null,
    precip: rain,
    visibility: vis == null ? null : Math.round(vis),
    aqi: Number.isFinite(aqi) ? aqi : null,
    aqiLabel: Number.isFinite(aqi) ? aqiLabelOf(aqi) : null,
    uv: null,
    uvText: uvHint || null,
    sunrise: null,
    sunset: null,
    alert: chinaAlertFrom(idxText),
  }

  // 逐天：shtml 里 <li class="sky ..."> 块（7 天）
  const daily: DayItem[] = []
  if (pageText) {
    const blocks = pageText.split(/<li\s+class="sky[^"]*"/i).slice(1)
    for (let i = 0; i < blocks.length && daily.length < 7; i++) {
      const block = blocks[i].split("</li>")[0]
      const item = parseChinaDay(block, daily.length, nowDate)
      if (item) daily.push(item)
    }
  }

  // weather_index 里的 fc 补全 shtml 缺的最高/低温（今天常只给一个低温）
  const fcArr: any[] = Array.isArray(extractVarJson<any>(idxText, "fc")?.f) ? extractVarJson<any>(idxText, "fc").f : []
  const fcByDate = new Map<string, any>()
  for (const it of fcArr) {
    const k = String(it?.fi ?? "").trim()
    if (k) fcByDate.set(k, it)
  }
  for (const item of daily) {
    const hit = fcByDate.get(item.dateText)
    if (!hit) continue
    const mx = num(hit.fc)
    const mn = num(hit.fd)
    if (item.tmax == null && mx != null) item.tmax = Math.round(mx)
    if (item.tmin == null && mn != null) item.tmin = Math.round(mn)
  }
  if (daily.length === 0) {
    for (let i = 0; i < fcArr.length; i++) {
      const it = fcArr[i]
      const m = /^(\d+)\/(\d+)$/.exec(String(it?.fi ?? ""))
      if (!m) continue
      const date = dateFromDayNum(Number(m[2]), nowDate)
      const skyFc = chinaCodeToSky(String(it?.fa ?? ""), false)
      daily.push({
        time: date.getTime(),
        label: String(it?.fj ?? "") || dayLabel(date.getTime(), i),
        dateText: `${date.getMonth() + 1}/${date.getDate()}`,
        sky: skyFc,
        text: skyInfo(skyFc).text,
        tmax: roundOrNull(it?.fc),
        tmin: roundOrNull(it?.fd),
        prob: null,
        precip: null,
      })
    }
  }

  // 逐小时：hour3data（3 小时步长）
  const hourData = extractVarJson<any>(pageText, "hour3data")
  const raw: string[] = []
  const pushStr = (x: any) => {
    if (typeof x === "string") raw.push(x)
  }
  const flat = (v: any) => {
    if (!Array.isArray(v)) return
    for (const x of v) {
      if (Array.isArray(x)) {
        for (const y of x) pushStr(y)
      } else {
        pushStr(x)
      }
    }
  }
  if (hourData) {
    flat(hourData["1d"])
    flat(hourData["23d"])
  }
  const floorHour = Math.floor(now / HOUR_MS) * HOUR_MS
  const merged = new Map<number, HourItem>()
  for (const line of raw) {
    const parts = line.split(",")
    const m = /(\d+)日(\d+)时/.exec(parts[0] ?? "")
    if (!m) continue
    const t = chinaDateTime(Number(m[1]), Number(m[2]), nowDate)
    if (t <= floorHour || t > floorHour + 24 * HOUR_MS) continue
    if (merged.has(t)) continue
    const code = parts[1] ?? ""
    const text = (parts[2] ?? "").trim()
    const isDay = code ? /^d/i.test(code) : !isNightHour(new Date(t).getHours())
    const sky2 = text ? chinaTextToSky(text, !isDay) : chinaCodeToSky(code, !isDay)
    merged.set(t, {
      time: t,
      temp: roundOrNull(String(parts[3] ?? "").replace("℃", "")),
      sky: sky2,
      text: text || skyInfo(sky2).text,
      prob: null,
      precip: null,
      span: 3,
      isDay,
    })
  }
  const hourly = Array.from(merged.values()).sort((a, b) => a.time - b.time).slice(0, 8)

  const cityName = city && city !== "当前城市" ? city : String(sk.cityname ?? city ?? "")
  return {
    source: "china",
    city: cityName,
    updatedAt: now,
    current,
    hourly,
    daily,
    rain: buildRainSummary(current, hourly, now),
    note: `${String(sk.WD ?? "")}${String(sk.WS ?? "")} · 湿度 ${String(sk.SD ?? "--")} · 中国天气`,
  }
}

// ============================================================================
// 详情：彩云天气
// ============================================================================

function indexByKey(list: any[], key: "date" | "datetime"): Map<string, any> {
  const m = new Map<string, any>()
  for (const it of list) {
    const k = it && typeof it[key] === "string" ? it[key] : ""
    if (k && !m.has(k)) m.set(k, it)
  }
  return m
}

function pctOf(v: any): number | null {
  const n = num(v)
  if (n == null) return null
  return Math.round(n <= 1 ? n * 100 : n)
}

function cleanAlertTitle(title: any): string | null {
  if (typeof title !== "string" || !title.trim()) return null
  const t = title.replace(/^.*?发布/, "").replace(/\[[^\]]*\]/g, "").trim()
  return t || "气象预警"
}

async function fetchCaiyunDetail(token: string, lat: number, lon: number, city: string): Promise<WeatherDetail> {
  const result = await caiyunRequest(token, lat, lon, "&hourlysteps=24&dailysteps=7")
  const rt = result.realtime ?? {}
  const hourlyRaw = result.hourly ?? {}
  const dailyRaw = result.daily ?? {}
  const now = Date.now()
  const floorHour = Math.floor(now / HOUR_MS) * HOUR_MS
  const arr = (v: any): any[] => (Array.isArray(v) ? v : [])

  const skyRaw = String(rt.skycon ?? "CLOUDY").toUpperCase()
  const sky = SKY_MAP[skyRaw] ? skyRaw : "CLOUDY"
  const isDay = sky.includes("_DAY") || (!sky.includes("_NIGHT") && !isNightHour(new Date().getHours()))
  const aqiRaw = num(rt?.air_quality?.aqi?.chn)
  const aqi = aqiRaw == null ? null : Math.round(aqiRaw)
  const aqiDesc = typeof rt?.air_quality?.description?.chn === "string" ? rt.air_quality.description.chn : null
  const uvRaw = num(rt?.life_index?.ultraviolet?.index)
  const uvDesc = typeof rt?.life_index?.ultraviolet?.desc === "string" ? rt.life_index.ultraviolet.desc : null
  const windDir = windDirText(rt?.wind?.direction)
  const windSpeed = num(rt?.wind?.speed)
  const alert0 = arr(result?.alert?.content)[0]

  const current: DetailCurrent = {
    temp: roundOrNull(rt.temperature),
    feels: roundOrNull(rt.apparent_temperature),
    sky,
    text: skyInfo(sky).text,
    isDay,
    humidity: pctOf(rt.humidity),
    wind: windSpeed == null ? windDir || null : `${windDir} ${Math.round(windSpeed)} km/h`.trim(),
    pressure: roundOrNull(rt.pressure),
    cloud: pctOf(rt.cloudrate),
    precip: num(rt?.precipitation?.local?.intensity),
    visibility: roundOrNull(rt.visibility),
    aqi,
    aqiLabel: aqiDesc || (aqi == null ? null : aqiLabelOf(aqi)),
    uv: uvRaw,
    uvText: uvRaw == null ? null : `${Math.round(uvRaw)}${uvDesc ? `（${uvDesc}）` : ""}`,
    sunrise: null,
    sunset: null,
    alert: cleanAlertTitle(alert0?.title),
  }

  // 逐小时
  const tempList = arr(hourlyRaw.temperature)
  const skyByTime = indexByKey(arr(hourlyRaw.skycon), "datetime")
  const precByTime = indexByKey(arr(hourlyRaw.precipitation), "datetime")
  const hourly: HourItem[] = []
  for (const it of tempList) {
    const dt = typeof it?.datetime === "string" ? it.datetime : ""
    const t = parseTimeText(dt)
    if (t == null || t <= floorHour) continue
    const s = String(skyByTime.get(dt)?.value ?? "CLOUDY").toUpperCase()
    const pr = precByTime.get(dt)
    const prob = pctOf(pr?.probability)
    hourly.push({
      time: t,
      temp: roundOrNull(it?.value),
      sky: SKY_MAP[s] ? s : "CLOUDY",
      text: skyInfo(s).text,
      prob,
      precip: num(pr?.value),
      span: 1,
      isDay: s.includes("_DAY") || (!s.includes("_NIGHT") && !isNightHour(new Date(t).getHours())),
    })
    if (hourly.length >= 24) break
  }

  // 逐天
  const dTemp = arr(dailyRaw.temperature)
  const skyByDate = indexByKey(arr(dailyRaw.skycon), "date")
  const dayPrec = indexByKey(arr(dailyRaw.precipitation_08h_20h), "date")
  const nightPrec = indexByKey(arr(dailyRaw.precipitation_20h_08h), "date")
  const astroByDate = indexByKey(arr(dailyRaw.astro), "date")
  const daily: DayItem[] = []
  for (let i = 0; i < dTemp.length; i++) {
    const it = dTemp[i]
    const date = typeof it?.date === "string" ? it.date : ""
    const t = parseTimeText(date)
    if (t == null) continue
    const d = new Date(t)
    const s = String(skyByDate.get(date)?.value ?? "CLOUDY").toUpperCase()
    const pick = (m: Map<string, any>) => {
      const it2 = m.get(date)
      if (!it2) return null
      return num(it2.max ?? it2.value ?? it2.avg)
    }
    const p1 = pick(dayPrec)
    const p2 = pick(nightPrec)
    daily.push({
      time: t,
      label: dayLabel(t, i),
      dateText: `${d.getMonth() + 1}/${d.getDate()}`,
      sky: SKY_MAP[s] ? s : "CLOUDY",
      text: skyInfo(s).text,
      tmax: roundOrNull(it.max),
      tmin: roundOrNull(it.min),
      prob: null,
      precip: p1 == null && p2 == null ? null : Math.round(((p1 ?? 0) + (p2 ?? 0)) * 10) / 10,
    })
  }

  // 日出日落：按今天日期匹配 astro
  const todayKey = `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}-${pad2(new Date().getDate())}`
  const astroArr = arr(dailyRaw.astro)
  const astro = astroByDate.get(todayKey) ?? astroArr[0]
  const rise = typeof astro?.sunrise?.time === "string" ? astro.sunrise.time : null
  const set = typeof astro?.sunset?.time === "string" ? astro.sunset.time : null
  current.sunrise = rise
  current.sunset = set

  const note = typeof result.forecast_keypoint === "string" ? result.forecast_keypoint : null

  return {
    source: "caiyun",
    city,
    updatedAt: now,
    current,
    hourly,
    daily,
    rain: buildRainSummary(current, hourly, now),
    note,
  }
}

// ============================================================================
// 详情入口：按数据源分发 + 缓存
// ============================================================================

export async function fetchDetailBySource(settings: WeatherSettings, point: GeoPoint, city: string): Promise<WeatherDetail> {
  if (settings.source === "china") {
    const code = chinaCityCodeFor(settings, city)
    if (!code) throw new Error("定位城市没有对应的中国天气代码，请在设置里填写 9 位城市代码")
    return fetchChinaDetail(code, city)
  }
  if (settings.source === "caiyun") {
    if (!settings.token) throw new Error("请先在 App 里填写彩云 Token")
    return fetchCaiyunDetail(settings.token, point.latitude, point.longitude, city)
  }
  return fetchOpenMeteoDetail(point.latitude, point.longitude, city)
}

export type DetailResult = { detail: WeatherDetail | null; fromCache: boolean; error: string }

/** 取详情：拉新成功后同时刷新小组件的实况缓存；失败回退上次缓存的详情 */
export async function loadDetail(opts?: { force?: boolean; timeout?: number }): Promise<DetailResult> {
  const settings = loadWeatherSettings()
  const cached = Storage.get<WeatherDetail>(KEYS.detail)
  const loc = await getLocation({ force: true, timeout: opts?.timeout ?? 4000 })
  const city = await resolveCity(loc.point, opts?.timeout ?? 4000)
  try {
    const detail = await withTimeout(fetchDetailBySource(settings, loc.point, city), 12000, "天气请求超时")
    detail.city = detail.city || city
    Storage.set(KEYS.detail, detail)
    Storage.set(KEYS.current, {
      temp: detail.current.temp,
      sky: detail.current.sky,
      text: detail.current.text,
      isDay: detail.current.isDay,
      city: detail.city,
      updatedAt: detail.updatedAt,
      source: detail.source,
    } as CurrentWeather)
    return { detail, fromCache: false, error: "" }
  } catch (e: any) {
    const msg = String(e?.message ?? e ?? "天气获取失败")
    if (cached && Array.isArray(cached.daily)) return { detail: cached, fromCache: true, error: msg }
    return { detail: null, fromCache: false, error: msg }
  }
}

/** 设置页「测试数据源」：用指定设置试拉一次实况 */
export async function verifyWeatherSource(settings: WeatherSettings): Promise<{ ok: boolean; message: string }> {
  try {
    const loc = await getLocation({ timeout: 3000 })
    const city = await resolveCity(loc.point, 3000)
    const cur = await withTimeout(fetchCurrentBySource(settings, loc.point, city), 9000, "请求超时")
    return { ok: true, message: `已连接：${cur.city || city} ${cur.temp == null ? "--" : `${cur.temp}°`} ${skyInfo(cur.sky).text}` }
  } catch (e: any) {
    return { ok: false, message: String(e?.message ?? e ?? "连接失败") }
  }
}

