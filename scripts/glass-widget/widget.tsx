// GlassWidget — 透明毛玻璃小组件（按参考图复刻）
// 时段 + 大时间 + 存储用量条 + 绿色电量胶囊（温度/天气/城市/充电状态/电量）
// 透明：添加小组件时选 Scripting 的 Transparent Background 或 Blur Background 类型，
// 系统绘制背景、widgetBackground 会被自动跳过；普通类型则显示半透明灰玻璃底。
// 数据：定位 + Open-Meteo（免 Key）+ 反查城市；失败用缓存，再不行显示 --。
// 存储容量：主 App（index.tsx）用 Python statvfs 读真实容量后写入 Storage，这里读缓存；
// 小组件扩展跑不了 Python。没缓存时再试 Device 属性，最后用手填值。
// 只用小组件扩展安全视图：不用 UIGlass / gradient()。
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
  code: number
  isDay: boolean
  city: string
  updatedAt: number
}

const CACHE_KEY = "glass-widget.weather.v1"
const LOC_KEY = "glass-widget.location.v1"
const BATT_KEY = "glass-widget.battery.v1"
const STORAGE_KEY = "glass-widget.storage.v1"

const INK = "#FFFFFF"
const INK2 = "rgba(255,255,255,0.78)"
const YELLOW = "#FFCC00"
const GREEN = "#62D68B"

function iconFor(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? "sun.max.fill" : "moon.fill"
  if (code <= 2) return isDay ? "cloud.sun.fill" : "cloud.moon.fill"
  if (code === 3) return "cloud.fill"
  if (code === 45 || code === 48) return "cloud.fog.fill"
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "cloud.snow.fill"
  if (code >= 95) return "cloud.bolt.rain.fill"
  return "cloud.rain.fill"
}

function condText(code: number): string {
  if (code === 0) return "晴"
  if (code === 1) return "晴间多云"
  if (code === 2) return "局部多云"
  if (code === 3) return "阴"
  if (code === 45 || code === 48) return "雾"
  if ([51, 53, 55, 56, 57].includes(code)) return "毛毛雨"
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "雪"
  if (code >= 95) return "雷雨"
  return "雨"
}

function period(h: number): string {
  if (h < 5) return "深夜"
  if (h < 8) return "清晨"
  if (h < 11) return "上午"
  if (h < 13) return "中午"
  if (h < 18) return "午后"
  if (h < 20) return "傍晚"
  return "夜晚"
}

const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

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
    if (!point) point = { latitude: 22.54, longitude: 114.06 }

    let city = cached?.city || "深圳市"
    try {
      const list = await Location.reverseGeocode({
        latitude: point.latitude,
        longitude: point.longitude,
        locale: "zh_CN",
      })
      const p: any = list && list[0]
      if (p?.locality) city = p.locality
    } catch {}

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${point.latitude}&longitude=${point.longitude}` +
      `&current=temperature_2m,weather_code,is_day&timezone=auto&forecast_days=1`
    const resp = await fetch(url, { timeout: 8 })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const j = await resp.json()
    const data: Data = {
      temp: Math.round(j.current.temperature_2m),
      code: j.current.weather_code ?? 3,
      isDay: j.current.is_day === 1,
      city,
      updatedAt: Date.now(),
    }
    Storage.set(CACHE_KEY, data)
    return data
  } catch {
    return cached ?? { temp: null, code: 3, isDay: true, city: "深圳市", updatedAt: 0 }
  }
}

function readBattery(): { pct: number | null; charging: boolean } {
  // Device 是注入的全局对象，不能从 "scripting" 导入。
  let level: any = null
  let state: any = null
  try {
    level = (globalThis as any).Device?.batteryLevel
    state = (globalThis as any).Device?.batteryState
  } catch {}
  if (typeof level === "number" && level >= 0) {
    const pct = Math.round(level * 100)
    Storage.set(BATT_KEY, { pct, at: Date.now() })
    const s = String(state ?? "").toLowerCase()
    return { pct, charging: s.includes("charg") || s === "full" }
  }
  const cached = Storage.get<any>(BATT_KEY)
  if (typeof cached === "number") return { pct: cached, charging: false }
  if (cached && typeof cached.pct === "number" && Date.now() - (cached.at ?? 0) < 30 * 60 * 1000) {
    return { pct: cached.pct, charging: false }
  }
  return { pct: null, charging: false }
}

function readStorageGB(): { used: number; free: number } {
  // 1) 主 App 自动读到的真实容量（或手动填的）
  const saved = Storage.get<any>(STORAGE_KEY)
  if (
    saved &&
    typeof saved.used === "number" &&
    typeof saved.free === "number" &&
    saved.used >= 0 &&
    saved.free >= 0
  ) {
    return { used: Math.round(saved.used), free: Math.round(saved.free) }
  }
  // 2) 探测 Device 可能的容量属性（字节）
  try {
    const dev: any = (globalThis as any).Device
    const total = dev?.totalDiskCapacity ?? dev?.diskCapacity ?? dev?.totalCapacity
    const free = dev?.freeDiskCapacity ?? dev?.availableDiskCapacity ?? dev?.freeCapacity
    if (typeof total === "number" && typeof free === "number" && total > 1e9 && free >= 0 && free < total) {
      return {
        used: Math.round((total - free) / 1e9),
        free: Math.round(free / 1e9),
      }
    }
  } catch {}
  // 3) 从未读取过时的占位默认值
  return { used: 134, free: 119 }
}

function Bar({ w, frac, color }: { w: number; frac: number; color: string }) {
  const f = Math.min(1, Math.max(0, frac))
  return (
    <Canvas
      opaque={false}
      frame={{ width: w, height: 6 }}
      draw={(ctx: any, sz: any) => {
        const rr = (x: number, rw: number) => {
          ctx.beginPath()
          ctx.moveTo(x + 3, 0)
          ctx.lineTo(x + rw - 3, 0)
          ctx.arc(x + rw - 3, 3, 3, -Math.PI / 2, Math.PI / 2)
          ctx.lineTo(x + 3, 6)
          ctx.arc(x + 3, 3, 3, Math.PI / 2, Math.PI * 1.5)
          ctx.closePath()
        }
        rr(0, sz.width)
        ctx.fillStyle = "rgba(255,255,255,0.35)"
        ctx.fill()
        if (f > 0) {
          ctx.save()
          rr(0, sz.width)
          ctx.clip()
          ctx.fillStyle = color
          ctx.fillRect(0, 0, sz.width * f, 6)
          ctx.restore()
        }
      }}
    />
  )
}

function View({ d }: { d: Data }) {
  const now = new Date()
  const small = Widget.family === "systemSmall"
  const size: any = (Widget as any).displaySize
  const W = typeof size?.width === "number" ? size.width : small ? 155 : 338
  const inner = W - 32
  const h12 = now.getHours() % 12 === 0 ? 12 : now.getHours() % 12
  const time = `${h12}:${String(now.getMinutes()).padStart(2, "0")}`
  const batt = readBattery()
  const storage = readStorageGB()
  const storageFrac = storage.used + storage.free > 0 ? storage.used / (storage.used + storage.free) : 0
  const battFrac = batt.pct == null ? 0 : batt.pct / 100
  const battColor = batt.pct != null && batt.pct <= 20 ? "#FF453A" : GREEN
  const capsuleH = small ? 46 : 48

  return (
    <VStack
      alignment="center"
      spacing={small ? 4 : 4}
      padding={{ top: small ? 10 : 7, leading: 16, trailing: 16, bottom: small ? 10 : 8 }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
      widgetBackground={"rgba(110,120,130,0.30)" as any}
    >
      <Text font={small ? 13 : 14} fontWeight="semibold" foregroundStyle={INK}>
        {period(now.getHours())}
      </Text>
      <Text font={small ? 34 : 37} fontWeight="bold" foregroundStyle={INK} monospacedDigit lineLimit={1}>
        {time}
      </Text>

      {!small && (
        <HStack alignment="center" frame={{ width: inner }}>
          <Text font={13} fontWeight="semibold" foregroundStyle={INK} monospacedDigit lineLimit={1}>
            {`${storage.used} GB`}
          </Text>
          <Spacer />
          <Text font={13} foregroundStyle={INK} monospacedDigit lineLimit={1}>
            {`${now.getMonth() + 1}月${now.getDate()}日  ${WEEK[now.getDay()]}`}
          </Text>
          <Spacer />
          <Text font={13} fontWeight="semibold" foregroundStyle={INK} monospacedDigit lineLimit={1}>
            {`${storage.free} GB`}
          </Text>
        </HStack>
      )}
      {!small && <Bar w={inner} frac={storageFrac} color={YELLOW} />}

      <ZStack frame={{ width: inner, height: capsuleH }} alignment="leading">
        <RoundedRectangle
          fill="rgba(255,255,255,0.38)"
          cornerRadius={capsuleH / 2}
          frame={{ width: inner, height: capsuleH }}
        />
        <RoundedRectangle
          fill={battColor}
          cornerRadius={capsuleH / 2}
          frame={{ width: Math.max(capsuleH, inner * battFrac), height: capsuleH }}
        />
        <HStack
          spacing={small ? 6 : 8}
          alignment="center"
          padding={{ leading: small ? 12 : 14, trailing: small ? 12 : 14 }}
          frame={{ width: inner, height: capsuleH, alignment: "leading" }}
        >
          <Text font={small ? 24 : 27} fontWeight="bold" foregroundStyle={INK} monospacedDigit lineLimit={1}>
            {d.temp == null ? "--°C" : `${d.temp}°C`}
          </Text>
          {!small && (
            <VStack alignment="leading" spacing={1}>
              <Text font={12} fontWeight="semibold" foregroundStyle={INK} lineLimit={1}>
                {condText(d.code)}
              </Text>
              <Text font={11} foregroundStyle={INK2} lineLimit={1}>
                {d.city}
              </Text>
            </VStack>
          )}
          <Image
            systemName={iconFor(d.code, d.isDay)}
            font={small ? 20 : 22}
            foregroundStyle={d.code <= 2 && d.isDay ? "#FFD21F" : INK}
          />
          <Spacer />
          <Image
            systemName={batt.charging ? "bolt.fill" : "bolt.slash.fill"}
            font={small ? 18 : 20}
            foregroundStyle={INK}
          />
          <Text font={small ? 24 : 27} fontWeight="bold" foregroundStyle={INK} monospacedDigit lineLimit={1}>
            {batt.pct == null ? "--%" : `${batt.pct}%`}
          </Text>
        </HStack>
      </ZStack>
    </VStack>
  )
}

async function run() {
  const d = await loadData()
  const mins = Storage.get<number>("glass-widget.refresh.v1") || 15
  Widget.present(<View d={d} />, {
    policy: "after",
    date: new Date(Date.now() + mins * 60 * 1000),
  })
}

run().catch((e) => {
  Widget.present(
    <VStack padding={16} alignment="leading" spacing={6} widgetBackground={"rgba(110,120,130,0.30)" as any}>
      <Text font={16} fontWeight="semibold" foregroundStyle={INK}>透明小组件</Text>
      <Text font={12} foregroundStyle={INK2} lineLimit={3}>
        {`加载失败：${String(e?.message ?? e)}`}
      </Text>
    </VStack>
  )
})
