// GlassWidget — 透明毛玻璃小组件（按参考图复刻）
// 时段 + 大时间 + 存储用量条 + 绿色电量胶囊（温度/天气/城市/充电状态/电量）
// 透明：添加小组件时选 Scripting 的 Transparent Background 或 Blur Background 类型，
// 系统绘制背景、widgetBackground 会被自动跳过；普通类型则显示半透明灰玻璃底。
// 数据：定位 + 可选数据源（Open-Meteo / 中国天气 / 彩云，在 App 里切换）+ 反查城市；失败用缓存。
// 交互：点天气区域（温度/天气/城市/图标）打开 App 里的天气详情页；点其他位置（时段/时间/存储条/电量）刷新小组件。
// 存储容量：主 App（index.tsx）用 NSURL 的 volume 资源值（与系统设置同口径，含可清除空间）读真实容量后
// 写入 Storage，这里读缓存；小组件扩展不保证能用 ObjC 桥。没缓存时再试 Device 属性，最后用手填值。
// 只用小组件扩展安全视图：不用 UIGlass / gradient()。
import {
  Button,
  Canvas,
  HStack,
  Image,
  Link,
  RoundedRectangle,
  Script,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
} from "scripting"
import { RefreshGlassWidget } from "./app_intents"
import { loadCurrent, skyInfo } from "./lib/weather"
import type { CurrentWeather } from "./lib/weather"

type Data = CurrentWeather

const BATT_KEY = "glass-widget.battery.v1"
const STORAGE_KEY = "glass-widget.storage.v1"

const INK = "#FFFFFF"
const INK2 = "rgba(255,255,255,0.78)"
const YELLOW = "#FFCC00"
const GREEN = "#62D68B"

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
  // 定位 + 反向地理 + 按数据源取数 + 缓存回退都在 lib/weather 里完成
  return loadCurrent()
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
  const sky = skyInfo(d.sky)
  const iconName = sky.icon
  const iconColor = d.sky === "CLEAR_DAY" || d.sky === "PARTLY_CLOUDY_DAY" ? "#FFD21F" : INK
  const detailURL = Script.createRunURLScheme(Script.name, { page: "weather" })

  return (
    <VStack
      alignment="center"
      spacing={small ? 4 : 4}
      padding={{ top: small ? 10 : 7, leading: 16, trailing: 16, bottom: small ? 10 : 8 }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
      widgetBackground={"rgba(110,120,130,0.30)" as any}
    >
      {/* 时段 / 时间 / 存储条：点击刷新小组件 */}
      <Button intent={RefreshGlassWidget()} buttonStyle="plain" frame={{ maxWidth: "infinity" }}>
        <VStack alignment="center" spacing={4} frame={{ maxWidth: "infinity" }}>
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
        </VStack>
      </Button>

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
          {/* 天气区域：点击打开 App 里的天气详情页 */}
          <Link url={detailURL}>
            <HStack spacing={small ? 6 : 8} alignment="center">
              <Text font={small ? 24 : 27} fontWeight="bold" foregroundStyle={INK} monospacedDigit lineLimit={1}>
                {d.temp == null ? "--°C" : `${d.temp}°C`}
              </Text>
              {!small && (
                <VStack alignment="leading" spacing={1}>
                  <Text font={12} fontWeight="semibold" foregroundStyle={INK} lineLimit={1}>
                    {d.text || sky.text}
                  </Text>
                  <Text font={11} foregroundStyle={INK2} lineLimit={1}>
                    {d.city}
                  </Text>
                </VStack>
              )}
              <Image systemName={iconName} font={small ? 20 : 22} foregroundStyle={iconColor} />
            </HStack>
          </Link>
          <Spacer />
          {/* 电量区域：点击刷新小组件 */}
          <Button intent={RefreshGlassWidget()} buttonStyle="plain">
            <HStack spacing={small ? 4 : 6} alignment="center">
              <Image
                systemName={batt.charging ? "bolt.fill" : "bolt.slash.fill"}
                font={small ? 18 : 20}
                foregroundStyle={INK}
              />
              <Text font={small ? 24 : 27} fontWeight="bold" foregroundStyle={INK} monospacedDigit lineLimit={1}>
                {batt.pct == null ? "--%" : `${batt.pct}%`}
              </Text>
            </HStack>
          </Button>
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
