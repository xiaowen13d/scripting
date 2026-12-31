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
import { autoScanConnect, isAppleProximityPair, parseAirPodsAdv, readGenericBattery } from "./ble"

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
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "cloud.snow.fill"
  if (code >= 95) return "cloud.bolt.rain.fill"
  return "cloud.rain.fill"
}

function verdict(code: number, temp: number | null): string {
  if (code >= 95) return "有雷雨"
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "有雪"
  if ([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code)) return "有雨"
  if (temp != null && temp >= 33) return "很热"
  if (temp != null && temp <= 5) return "很冷"
  if (code === 0) return "很好"
  if (code <= 2) return "不错"
  return "一般"
}

function greeting(h: number): string {
  if (h >= 5 && h < 11) return "早安"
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
      `&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`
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



// 小组件每次刷新自动扫描连接：已绑定就只刷新已绑定的耳机/手表（绝不改绑）；
// 还没绑定过就自动扫一轮候选并绑定，不需要在 App 里手动点扫描。
async function autoScanBuds(): Promise<void> {
  const BCM = (globalThis as any).BluetoothCentralManager
  if (!BCM) return
  const budsId = Storage.get<string>("good-widget.buds-id.v1")
  const watchId = Storage.get<string>("good-widget.watch-id.v1")
  if (!budsId && !watchId) {
    await autoScanConnect(BCM, { scanMs: 3000, maxCandidates: 2, perTimeout: 7000, reload: false })
    return
  }
  await new Promise<void>((resolve) => {
    let done = false
    let busy = false
    let seenBuds = false
    let seenWatch = false
    const finish = () => {
      if (done) return
      done = true
      try { BCM.stopScan().catch(() => {}) } catch {}
      // 这轮刷新没看到已绑定的设备 → 记已断开（比上次成功读数新，界面会显示 --%）
      try {
        if (budsId && !seenBuds) Storage.set("good-widget.buds-miss.v1", Date.now())
        if (watchId && !seenWatch) Storage.set("good-widget.watch-miss.v1", Date.now())
      } catch {}
      resolve()
    }
    // 读电量有 6 秒超时，3 秒窗口到点时若正在读，延长一轮等结果
    let extended = false
    const tick = () => {
      if (busy && !extended) { extended = true; setTimeout(tick, 9500); return }
      finish()
    }
    setTimeout(tick, 3000)
    try {
      const onDiscover = async (p: any, adv: any) => {
        try {
          if (busy || done) return
          const pid = String(p?.identifier ?? p?.id ?? p?.uuid ?? "")
          if (!pid) return
          const matchBuds = !!budsId && pid === budsId
          const matchWatch = !!watchId && pid === watchId
          if (!matchBuds && !matchWatch) return
          const bytes: number[] = adv?.manufacturerData?.toIntArray?.() ?? []

          // AirPods 走近距配对广播，直接解析
          if (matchBuds && isAppleProximityPair(bytes)) {
            const parsed = parseAirPodsAdv(bytes)
            if (!parsed) return
            Storage.set(BUDS_KEY, { ...parsed, at: Date.now() })
            Storage.remove("good-widget.buds-miss.v1")
            seenBuds = true
            finish()
            return
          }

          // 通用设备：连上读标准 180F/2A19 或 sanag FAA0
          busy = true
          const gp = await readGenericBattery(BCM, p, 9000)
          busy = false
          if (gp == null || done) return
          if (matchWatch) {
            const pct = gp.left ?? gp.right ?? gp.case
            if (pct == null) return
            Storage.set("good-widget.watch.v1", pct)
            Storage.set("good-widget.watch-at.v1", Date.now())
            Storage.remove("good-widget.watch-miss.v1")
            seenWatch = true
          } else {
            Storage.set(BUDS_KEY, { left: gp.left, right: gp.right, case: gp.case, at: Date.now() })
            Storage.remove("good-widget.buds-miss.v1")
            seenBuds = true
          }
          finish()
        } catch { busy = false }
      }
      const begin = async (retry = true): Promise<void> => {
        try { await BCM.stopScan() } catch {}
        try {
          await BCM.startScan(onDiscover, { allowDuplicates: true })
        } catch {
          if (retry) {
            try { await BCM.stopScan() } catch {}
            await new Promise<void>((r) => { setTimeout(() => r(), 300) })
            await begin(false)
            return
          }
          finish()
        }
      }
      begin().catch(() => finish())
    } catch { finish() }
  })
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



function DrawnIcon({ kind, dark }: { kind: string; dark?: boolean }) {
  const w = kind === "watch" ? 13 : kind === "buds" ? 16 : 11
  const h = 16
  return (
    <Canvas
      opaque={false}
      frame={{ width: w, height: h }}
      draw={(ctx: any, sz: any) => {
        ctx.strokeStyle = dark ? "rgba(16,22,19,0.9)" : "rgba(255,255,255,0.9)"
        ctx.fillStyle = dark ? "rgba(16,22,19,0.9)" : "rgba(255,255,255,0.9)"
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
          // E5 charging case: rounded box + lid line + green dot
          rr(1, 2.5, sz.width - 2, sz.height - 4, 4.5)
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(1.4, 7)
          ctx.lineTo(sz.width - 1.4, 7)
          ctx.stroke()
          ctx.beginPath()
          ctx.fillStyle = "#30D158"
          ctx.arc(sz.width / 2, 11.4, 1.5, 0, Math.PI * 2)
          ctx.fill()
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


function BattCapsule({ pct, color, icon, dark }: any) {
  const w = 24
  const h = 50
  const frac = pct == null ? 0 : Math.min(1, Math.max(0, pct / 100))
  const c = pct != null && pct <= 20 ? "#FF453A" : color
  return (
    <VStack spacing={3} alignment="center">
      <Canvas
        opaque={false}
        frame={{ width: w, height: h }}
        draw={(ctx: any, sz: any) => {
          const rr = (x: number, y: number, rw: number, rh: number, r: number) => {
            ctx.beginPath()
            ctx.moveTo(x + r, y)
            ctx.lineTo(x + rw - r, y); ctx.arc(x + rw - r, y + r, r, -Math.PI / 2, 0)
            ctx.lineTo(x + rw, y + rh - r); ctx.arc(x + rw - r, y + rh - r, r, 0, Math.PI / 2)
            ctx.lineTo(x + r, y + rh); ctx.arc(x + r, y + rh - r, r, Math.PI / 2, Math.PI)
            ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5)
            ctx.closePath()
          }
          rr(0.7, 0.7, sz.width - 1.4, sz.height - 1.4, 11)
          ctx.fillStyle = dark ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.10)"
          ctx.fill()
          ctx.strokeStyle = dark ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.22)"
          ctx.lineWidth = 1
          ctx.stroke()
          if (frac > 0) {
            const fh = (sz.height - 4) * frac
            ctx.save()
            rr(2, 2, sz.width - 4, sz.height - 4, 10)
            ctx.clip()
            ctx.fillStyle = c
            ctx.fillRect(2, sz.height - 2 - fh, sz.width - 4, fh)
            ctx.restore()
          }
        }}
      />
      <DrawnIcon kind={icon} dark={dark} />
      <Text font={10} fontWeight="semibold" foregroundStyle={dark ? "#101613" : "#FFFFFF"} monospacedDigit>
        {pct == null ? "--%" : `${pct}%`}
      </Text>
    </VStack>
  )
}

function GlassCard({ w, h, dark, children }: any) {
  return (
    <ZStack frame={{ width: w, height: h }}>
      <RoundedRectangle
        fill={dark ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.08)"}
        cornerRadius={18}
        frame={{ width: w, height: h }}
      />
      {children}
    </ZStack>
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
  const budsRaw = Storage.get<any>(BUDS_KEY)
  const budsMissAt = Storage.get<number>("good-widget.buds-miss.v1")
  const buds =
    budsRaw &&
    typeof budsRaw.at === "number" &&
    Date.now() - budsRaw.at < 12 * 3600 * 1000 &&
    !(typeof budsMissAt === "number" && budsMissAt > budsRaw.at)
      ? budsRaw
      : null
  const budsPct = buds
    ? Math.min(...[buds.left, buds.right].filter((v: any) => typeof v === "number"), 101) <= 100
      ? Math.min(...[buds.left, buds.right].filter((v: any) => typeof v === "number"))
      : null
    : null
  const watchRaw = Storage.get<number>("good-widget.watch.v1")
  const watchAt = Storage.get<number>("good-widget.watch-at.v1")
  const watchMissAt = Storage.get<number>("good-widget.watch-miss.v1")
  const watchPct =
    typeof watchRaw === "number" &&
    (typeof watchAt !== "number" || Date.now() - watchAt < 12 * 3600 * 1000) &&
    !(typeof watchAt === "number" && typeof watchMissAt === "number" && watchMissAt > watchAt)
      ? watchRaw
      : null
  const budsText = buds
    ? `耳机 ${buds.left ?? "--"}/${buds.right ?? "--"}%${buds.case != null ? ` 盒${buds.case}%` : ""}`
    : "耳机 --%"
  const pw = small ? 38 : 52
  const ph = small ? 92 : 96
  const theme = Storage.get<string>("good-widget.theme.v1") || "auto"
  const dark = theme === "day" ? true : theme === "night" ? false : d.isDay
  const ink = dark ? "#101613" : "#FFFFFF"
  const ink2 = dark ? "rgba(16,22,19,0.55)" : "rgba(255,255,255,0.60)"
  const bg = dark
    ? { gradient: [{ color: "#7FC4F5", location: 0 }, { color: "#BFE6FB", location: 1 }], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }
    : { gradient: [{ color: "#0B2E2A", location: 0 }, { color: "#0E4A44", location: 0.55 }, { color: "#08211F", location: 1 }], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }
  const cond = d.code === 0 ? "晴" : d.code <= 2 ? "多云" : d.code === 3 ? "阴" : d.code === 45 || d.code === 48 ? "雾" : d.code >= 95 ? "雷雨" : (d.code >= 71 && d.code <= 77) || d.code === 85 || d.code === 86 ? "雪" : "雨"

  if (!small) {
    return (
      <VStack
        alignment="leading"
        spacing={7}
        padding={{ top: 9, leading: 12, trailing: 12, bottom: 9 }}
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
        widgetBackground={bg as any}
      >
        <HStack alignment="center">
          <Text font={20} fontWeight="bold" foregroundStyle={ink}>{Storage.get<string>("good-widget.name.v1") || "Good"}</Text>
          <Text font={20} fontWeight="bold" foregroundStyle={ink2}>{` ${greeting(now.getHours())}`}</Text>
          <Spacer />
          <Text font={13} fontWeight="semibold" foregroundStyle={ink}>{WEEK[now.getDay()]}</Text>
          <Text font={13} foregroundStyle={ink2} monospacedDigit>{`  ${MONTH[now.getMonth()]} ${String(now.getDate()).padStart(2, "0")}`}</Text>
        </HStack>

        <HStack spacing={7} alignment="top">
          <ZStack frame={{ width: 68, height: 82 }}>
            <RoundedRectangle fill={{ gradient: dark ? [{ color: "#2F9BF0", location: 0 }, { color: "#8FD0FA", location: 1 }] : [{ color: "#10283F", location: 0 }, { color: "#2A4A63", location: 1 }], startPoint: { x: 0.5, y: 0 }, endPoint: { x: 0.5, y: 1 } } as any} cornerRadius={16} frame={{ width: 68, height: 82 }} />
            <VStack alignment="leading" spacing={1} padding={{ leading: 10, top: 7, bottom: 6 }} frame={{ width: 68, height: 82, alignment: "leading" }}>
              <HStack><Spacer /><Image systemName={iconFor(d.code, d.isDay)} font={24} foregroundStyle={dark ? "#FFD21F" : "#FFE9A8"} /></HStack>
              <Spacer />
              <Text font={21} fontWeight="semibold" foregroundStyle={dark ? "#101613" : "#FFFFFF"} monospacedDigit>{d.temp == null ? "--°C" : `${d.temp}°C`}</Text>
              <Text font={10} foregroundStyle={dark ? "rgba(16,22,19,0.65)" : "rgba(255,255,255,0.75)"}>{`${cond} · ${dark ? "白天" : "夜间"}`}</Text>
            </VStack>
          </ZStack>

          <GlassCard w={54} h={82} dark={dark}>
            <VStack alignment="leading" spacing={0} padding={{ leading: 6, trailing: 6, top: 7, bottom: 7 }} frame={{ width: 54, height: 82, alignment: "topLeading" }}>
              <HStack spacing={3}><Text font={9} foregroundStyle="#FF9F0A">▲</Text><Text font={11} fontWeight="semibold" foregroundStyle={ink} monospacedDigit lineLimit={1}>{d.max == null ? "--°" : `${d.max}°C`}</Text></HStack>
              <Text font={9} foregroundStyle={ink2}>最高</Text>
              <Spacer />
              <RoundedRectangle fill={dark ? "rgba(16,22,19,0.15)" : "rgba(255,255,255,0.18)"} cornerRadius={1} frame={{ width: 38, height: 1 }} />
              <Spacer />
              <HStack spacing={3}><Text font={9} foregroundStyle="#64D2FF">▼</Text><Text font={11} fontWeight="semibold" foregroundStyle={ink} monospacedDigit lineLimit={1}>{d.min == null ? "--°" : `${d.min}°C`}</Text></HStack>
              <Text font={9} foregroundStyle={ink2}>最低</Text>
            </VStack>
          </GlassCard>

          <GlassCard w={76} h={82} dark={dark}>
            <VStack spacing={2} frame={{ width: 76, height: 82, alignment: "center" }}>
              <Text font={20} fontWeight="semibold" foregroundStyle={ink} monospacedDigit lineLimit={1}>{`${hh}:${mm}`}</Text>
              <Text font={9} foregroundStyle={ink2} monospacedDigit lineLimit={1}>{`${WEEK[now.getDay()]} · ${now.getMonth() + 1}月${now.getDate()}日`}</Text>
            </VStack>
          </GlassCard>

          <HStack spacing={6} alignment="top">
            <BattCapsule pct={batt} color="#2EE6A8" icon="phone" dark={dark} />
            <BattCapsule pct={budsPct} color="#2E9BFF" icon="buds" dark={dark} />
            <BattCapsule pct={watchPct} color="#C9D4D8" icon="watch" dark={dark} />
          </HStack>
        </HStack>

        <ZStack frame={{ maxWidth: "infinity", height: 28 }}>
          <RoundedRectangle fill={dark ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.08)"} cornerRadius={14} frame={{ maxWidth: "infinity", height: 28 }} />
          <HStack spacing={8} alignment="center" padding={{ leading: 12, trailing: 12 }} frame={{ maxWidth: "infinity", height: 28, alignment: "leading" }}>
            <Image systemName={iconFor(d.code, d.isDay)} font={13} foregroundStyle={ink} />
            <RoundedRectangle fill={dark ? "rgba(16,22,19,0.20)" : "rgba(255,255,255,0.25)"} cornerRadius={1} frame={{ width: 1, height: 14 }} />
            <Text font={12} foregroundStyle={ink} lineLimit={1}>{`Today's weather is ${verdict(d.code, d.temp)}`}</Text>
            <Spacer />
            <Text font={9} foregroundStyle={ink2}>›</Text>
          </HStack>
        </ZStack>
      </VStack>
    )
  }

  return (
    <VStack
      alignment="leading"
      spacing={small ? 6 : 8}
      padding={{ top: 12, leading: 16, trailing: 16, bottom: 12 }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground={BG as any}
    >
      <HStack spacing={4}>
        <Text font={small ? 17 : 20} fontWeight="bold" foregroundStyle="#FFFFFF">{Storage.get<string>("good-widget.name.v1") || "Good"}</Text>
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
              <Ring pct={budsPct} color="#64D2FF" icon="buds" label="耳机" />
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
  const [, d] = await Promise.all([autoScanBuds(), loadData()])
  Widget.present(<View d={d} small={Widget.family === "systemSmall"} />, {
    policy: "after",
    date: new Date(Date.now() + 5 * 60 * 1000),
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
