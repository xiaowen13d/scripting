// GoodWidget — 按参考图复刻：Good 问候 + 三根竖条（天气 / 最高最低 / 时间）
// + 星期日期 + 一句话天气 + 电量胶囊。中号为主，小号压缩版。
// 数据：定位 + Open-Meteo（免 Key）；失败用缓存，再不行显示 --。
// 只用小组件扩展安全视图：不用 UIGlass / gradient()，渐变走 ShapeStyle 对象。
import {
  Canvas,
  HStack,
  Image,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
  fetch,
} from "scripting"

type Data = {
  temp: number | null
  max: number | null
  min: number | null
  code: number
  isDay: boolean
  updatedAt: number
}

const CACHE_KEY = "good-widget.weather.v1"
const LOC_KEY = "good-widget.location.v1"
const BATT_KEY = "good-widget.battery.v1"
const BUDS_KEY = "good-widget.buds.v1"

const BG = {
  gradient: [
    { color: "#1D6B5A", location: 0 },
    { color: "#0E5A6E", location: 0.55 },
    { color: "#0A4A63", location: 1 },
  ],
  startPoint: { x: 0, y: 0 },
  endPoint: { x: 1, y: 1 },
}
const BLUE = {
  gradient: [
    { color: "#1E7BFF", location: 0 },
    { color: "#22C3F2", location: 1 },
  ],
  startPoint: { x: 0.5, y: 0 },
  endPoint: { x: 0.5, y: 1 },
}
const WARM = {
  gradient: [
    { color: "#FF4B3E", location: 0 },
    { color: "#FF9A2E", location: 0.55 },
    { color: "#FFD21F", location: 1 },
  ],
  startPoint: { x: 0.5, y: 0 },
  endPoint: { x: 0.5, y: 1 },
}

function iconFor(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? "sun.max.fill" : "moon.fill"
  if (code <= 2) return isDay ? "cloud.sun.fill" : "cloud.moon.fill"
  if (code === 3) return "cloud.fill"
  if (code === 45 || code === 48) return "cloud.fog.fill"
  if (code >= 71 && code <= 77) return "cloud.snow.fill"
  if (code >= 95) return "cloud.bolt.rain.fill"
  return "cloud.rain.fill"
}

function verdict(code: number, temp: number | null): string {
  if (code >= 95) return "有雷雨"
  if (code >= 51 && code <= 82) return "有雨"
  if (code >= 71 && code <= 77) return "有雪"
  if (temp != null && temp >= 33) return "很热"
  if (temp != null && temp <= 5) return "很冷"
  if (code === 0) return "很好"
  if (code <= 2) return "不错"
  return "一般"
}

function greeting(h: number): string {
  if (h >= 5 && h < 11) return "早晨"
  if (h >= 11 && h < 13) return "中午"
  if (h >= 13 && h < 18) return "下午"
  if (h >= 18 && h < 23) return "夜晚"
  return "深夜"
}

async function loadData(): Promise<Data> {
  const cached = Storage.get<Data>(CACHE_KEY)
  try {
    let point: any = null
    try {
      point = await Location.requestCurrent()
    } catch {}
    if (!point || typeof point.latitude !== "number") {
      point = Storage.get<any>(LOC_KEY)
    } else {
      Storage.set(LOC_KEY, { latitude: point.latitude, longitude: point.longitude })
    }
    if (!point) throw new Error("no location")
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${point.latitude}&longitude=${point.longitude}` +
      `&current=temperature_2m,weather_code,is_day` +
      `&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FShanghai&forecast_days=1`
    const resp = await fetch(url, { timeout: 8 })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const j = await resp.json()
    const data: Data = {
      temp: Math.round(j.current.temperature_2m),
      max: Math.round(j.daily.temperature_2m_max[0]),
      min: Math.round(j.daily.temperature_2m_min[0]),
      code: j.current.weather_code ?? 3,
      isDay: j.current.is_day === 1,
      updatedAt: Date.now(),
    }
    Storage.set(CACHE_KEY, data)
    return data
  } catch {
    return cached ?? { temp: null, max: null, min: null, code: 3, isDay: false, updatedAt: 0 }
  }
}

const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
const MONTH = ["一月","二月","三月","四月","五月","六月","七月","八月","九月","十月","十一月","十二月"]

function Pill({ fill, w, h, children }: any) {
  return (
    <ZStack frame={{ width: w, height: h }}>
      <RoundedRectangle fill={fill} cornerRadius={16} frame={{ width: w, height: h }} />
      {children}
    </ZStack>
  )
}



function DrawnIcon({ kind }: { kind: string }) {
  const w = kind === "watch" ? 13 : kind === "buds" ? 16 : 11
  const h = 16
  return (
    <Canvas
      opaque={false}
      frame={{ width: w, height: h }}
      draw={(ctx: any, sz: any) => {
        ctx.strokeStyle = "rgba(255,255,255,0.9)"
        ctx.fillStyle = "rgba(255,255,255,0.9)"
        ctx.lineWidth = 1.3
        ctx.lineCap = "round"
        const rr = (x: number, y: number, rw: number, rh: number, r: number) => {
          ctx.beginPath()
          ctx.moveTo(x + r, y)
          ctx.lineTo(x + rw - r, y); ctx.arc(x + rw - r, y + r, r, -Math.PI / 2, 0)
          ctx.lineTo(x + rw, y + rh - r); ctx.arc(x + rw - r, y + rh - r, r, 0, Math.PI / 2)
          ctx.lineTo(x + r, y + rh); ctx.arc(x + r, y + rh - r, r, Math.PI / 2, Math.PI)
          ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5)
          ctx.closePath()
        }
        if (kind === "phone") {
          rr(1, 0.7, sz.width - 2, sz.height - 1.4, 3)
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(sz.width / 2 - 2, sz.height - 3)
          ctx.lineTo(sz.width / 2 + 2, sz.height - 3)
          ctx.stroke()
        } else if (kind === "buds") {
          // earbuds: two buds, round head + stem
          const bud = (cx: number, dir: number) => {
            ctx.beginPath()
            ctx.arc(cx, 5, 3.4, Math.PI * 0.15, Math.PI * 1.55)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(cx + dir * 2.6, 6.4)
            ctx.lineTo(cx + dir * 2.6, 14.4)
            ctx.stroke()
          }
          bud(4.6, 1)
          bud(11.4, -1)
        } else {
          // watch: straps + case + crown
          ctx.beginPath()
          ctx.moveTo(4, 0); ctx.lineTo(9, 0); ctx.lineTo(9.6, 4); ctx.lineTo(3.4, 4); ctx.closePath(); ctx.fill()
          ctx.beginPath()
          ctx.moveTo(3.4, 12); ctx.lineTo(9.6, 12); ctx.lineTo(9, 16); ctx.lineTo(4, 16); ctx.closePath(); ctx.fill()
          rr(1.2, 3.4, 9.4, 9.2, 3.2)
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(11.4, 6.4); ctx.lineTo(11.4, 9.2)
          ctx.lineWidth = 1.8
          ctx.stroke()
        }
      }}
    />
  )
}

function Ring({ pct, color, label, icon }: { pct: number | null; color: string; label: string; icon: string }) {
  const size = 38
  const frac = pct == null ? 0 : Math.min(1, Math.max(0, pct / 100))
  const c = pct != null && pct <= 20 ? "#FF453A" : color
  return (
    <VStack spacing={2} alignment="center">
      <ZStack frame={{ width: size, height: size }}>
        <Canvas
          opaque={false}
          frame={{ width: size, height: size }}
          draw={(ctx: any, sz: any) => {
            const cx = sz.width / 2
            const cy = sz.height / 2
            const r = Math.min(sz.width, sz.height) / 2 - 4
            ctx.lineCap = "round"
            ctx.beginPath()
            ctx.lineWidth = 5
            ctx.strokeStyle = "rgba(255,255,255,0.22)"
            ctx.arc(cx, cy, r, 0, Math.PI * 2)
            ctx.stroke()
            if (frac > 0) {
              ctx.beginPath()
              ctx.lineWidth = 5
              ctx.strokeStyle = c
              ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac)
              ctx.stroke()
            }
          }}
        />
        <Text font={12} fontWeight="bold" foregroundStyle="#FFFFFF" monospacedDigit>
          {pct == null ? "--%" : `${pct}%`}
        </Text>
      </ZStack>
      <HStack spacing={3} alignment="center">
        {icon === "phone" || icon === "watch" || icon === "buds" ? (
          <DrawnIcon kind={icon} />
        ) : (
          <Image systemName={icon} font={10} foregroundStyle="rgba(255,255,255,0.85)" />
        )}
        <Text font={9} foregroundStyle="rgba(255,255,255,0.75)" lineLimit={1}>{label}</Text>
      </HStack>
    </VStack>
  )
}

function View({ d, small }: { d: Data; small: boolean }) {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, "0")
  const mm = String(now.getMinutes()).padStart(2, "0")
  // Device 是注入的全局对象，不能从 "scripting" 导入（导入的那个没有 batteryLevel）。
  // 小组件扩展里读不到时退回 App 内运行时缓存的电量。
  let level: any = null
  try { level = (globalThis as any).Device?.batteryLevel } catch {}
  if (typeof level === "number" && level >= 0) {
    Storage.set(BATT_KEY, Math.round(level * 100))
  }
  const cachedBatt = Storage.get<number>(BATT_KEY)
  const batt =
    typeof level === "number" && level >= 0
      ? Math.round(level * 100)
      : typeof cachedBatt === "number"
        ? cachedBatt
        : null
  const buds = Storage.get<any>(BUDS_KEY)
  const budsPct = buds
    ? Math.min(...[buds.left, buds.right].filter((v: any) => typeof v === "number"), 101) <= 100
      ? Math.min(...[buds.left, buds.right].filter((v: any) => typeof v === "number"))
      : null
    : null
  const watchPct = Storage.get<number>("good-widget.watch.v1") ?? null
  const budsText = buds
    ? `耳机 ${buds.left ?? "--"}/${buds.right ?? "--"}%${buds.case != null ? ` 盒${buds.case}%` : ""}`
    : "耳机 --%"
  const pw = small ? 38 : 52
  const ph = small ? 92 : 96

  return (
    <VStack
      alignment="leading"
      spacing={small ? 6 : 8}
      padding={{ top: 12, leading: 16, trailing: 16, bottom: 12 }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground={BG as any}
    >
      <HStack spacing={4}>
        <Text font={small ? 17 : 20} fontWeight="bold" foregroundStyle="#FFFFFF">Good</Text>
        <Text font={small ? 17 : 20} fontWeight="bold" foregroundStyle="rgba(255,255,255,0.55)">{greeting(now.getHours())}</Text>
      </HStack>

      <HStack spacing={small ? 7 : 10} alignment="center">
        <Pill fill={BLUE} w={pw} h={ph}>
          <VStack spacing={small ? 14 : 20} frame={{ width: pw, height: ph, alignment: "center" }}>
            <Image systemName={iconFor(d.code, d.isDay)} font={small ? 20 : 24} foregroundStyle="#FFFFFF" />
            <Text font={small ? 14 : 16} fontWeight="semibold" foregroundStyle="#FFFFFF" monospacedDigit>
              {d.temp == null ? "--°C" : `${d.temp}°C`}
            </Text>
          </VStack>
        </Pill>

        <Pill fill={WARM} w={pw} h={ph}>
          <VStack spacing={2} frame={{ width: pw, height: ph, alignment: "center" }}>
            <Text font={small ? 14 : 16} fontWeight="semibold" foregroundStyle="#FFFFFF" monospacedDigit>
              {d.max == null ? "--°C" : `${d.max}°C`}
            </Text>
            <Text font={7} fontWeight="semibold" foregroundStyle="rgba(255,255,255,0.85)">TEMP MAX</Text>
            <RoundedRectangle fill="rgba(0,0,0,0.25)" cornerRadius={1} frame={{ width: pw - 18, height: 1 }} />
            <Text font={small ? 14 : 16} fontWeight="semibold" foregroundStyle="#FFFFFF" monospacedDigit>
              {d.min == null ? "--°C" : `${d.min}°C`}
            </Text>
            <Text font={7} fontWeight="semibold" foregroundStyle="rgba(255,255,255,0.85)">TEMP MIN</Text>
          </VStack>
        </Pill>

        <Pill fill="#22252A" w={pw} h={ph}>
          <VStack spacing={1} frame={{ width: pw, height: ph, alignment: "center" }}>
            <Text font={small ? 19 : 23} fontWeight="semibold" foregroundStyle="#FFFFFF" monospacedDigit>{hh}</Text>
            <Text font={small ? 19 : 23} fontWeight="semibold" foregroundStyle="#FFFFFF" monospacedDigit>{mm}</Text>
            <Text font={8} fontWeight="semibold" foregroundStyle="rgba(255,255,255,0.75)">TIME</Text>
          </VStack>
        </Pill>

        {!small && (
          <VStack alignment="leading" spacing={3}>
            <Text font={26} fontWeight="semibold" foregroundStyle="#FFFFFF">{WEEK[now.getDay()]}</Text>
            <Text font={13} foregroundStyle="rgba(255,255,255,0.60)" monospacedDigit>
              {`${MONTH[now.getMonth()]} ${String(now.getDate()).padStart(2, "0")}`}
            </Text>
            <HStack spacing={7} alignment="top">
              <Ring pct={batt} color="#30D158" icon="phone" label="手机" />
              <Ring pct={budsPct} color="#64D2FF" icon="buds" label={buds ? `${buds.left ?? "--"}/${buds.right ?? "--"}` : "耳机"} />
              <Ring pct={watchPct} color="#FF9F0A" icon="watch" label="手表" />
            </HStack>
          </VStack>
        )}
      </HStack>

      <HStack alignment="center">
        <Text font={small ? 11 : 13} foregroundStyle="#FFFFFF" lineLimit={1}>
          {`Today's weather is ${verdict(d.code, d.temp)}`}
        </Text>
        <Spacer />
        {small && (
          <Text font={11} foregroundStyle="rgba(255,255,255,0.85)" monospacedDigit>
            {`${batt == null ? "--%" : `${batt}%`} · ${budsText}`}
          </Text>
        )}
      </HStack>
    </VStack>
  )
}

async function run() {
  const d = await loadData()
  Widget.present(<View d={d} small={Widget.family === "systemSmall"} />, {
    policy: "after",
    date: new Date(Date.now() + 15 * 60 * 1000),
  })
}

run().catch((e) => {
  Widget.present(
    <VStack padding={16} alignment="leading" spacing={6} widgetBackground={BG as any}>
      <Text font={16} fontWeight="semibold" foregroundStyle="#FFFFFF">Good 小组件</Text>
      <Text font={12} foregroundStyle="rgba(255,255,255,0.8)" lineLimit={3}>
        {`加载失败：${String(e?.message ?? e)}`}
      </Text>
    </VStack>
  )
})
