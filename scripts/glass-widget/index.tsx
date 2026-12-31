// index.tsx —— App 内运行：小组件后台（预览 + 存储 + 刷新间隔 + 定位授权）
// 设计：顶部结论句 + 玻璃预览卡（和主屏幕小组件同构）+ 语义色分组设置。
import {
  Button,
  Canvas,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  RoundedRectangle,
  Script,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  Widget,
  ZStack,
  useEffect,
  useState,
} from "scripting"
import { getClass, objectOut } from "UIKit"
import {
  KEYS,
  WEATHER_SOURCES,
  loadCurrent,
  loadDetail,
  loadWeatherSettings,
  saveWeatherSettings,
  sourceLabel,
  skyInfo,
  verifyWeatherSource,
} from "./lib/weather"
import type { CurrentWeather, WeatherSource } from "./lib/weather"
import { WeatherDetailPage } from "./lib/detailPage"

const STORAGE_KEY = "glass-widget.storage.v1"
const BATT_KEY = "glass-widget.battery.v1"
const REFRESH_KEY = "glass-widget.refresh.v1"

const GREEN = "#62D68B"
const YELLOW = "#FFCC00"

function readBattery(): { pct: number | null; raw: string } {
  try {
    const dev = (globalThis as any).Device
    const level = dev?.batteryLevel
    if (typeof level === "number" && level >= 0) {
      const pct = Math.round(level * 100)
      Storage.set(BATT_KEY, { pct, at: Date.now() })
      return { pct, raw: `原始 ${level} · ${dev?.batteryState ?? "?"}` }
    }
    return { pct: null, raw: `原始 ${String(level)}` }
  } catch (e: any) {
    return { pct: null, raw: `出错 ${String(e?.message ?? e)}` }
  }
}


const GB = 1e9

// 读手机内部存储：用 NSURL 的 volume 资源值，和「设置 → iPhone 储存空间」同口径。
// - NSURLVolumeTotalCapacityKey：磁盘总字节
// - NSURLVolumeAvailableCapacityForImportantUsageKey：可用量（含可清除/可回收空间），设置页显示的可用量就是它
// - NSURLVolumeAvailableCapacityKey：statvfs 口径的可用，不含可清除空间，会少十几 GB，仅作兜底
// 小组件扩展不保证能用 ObjC 桥，所以读完写进 Storage，widget.tsx 读缓存。
async function readDeviceStorage(): Promise<{ used: number; free: number; total: number; at: number } | null> {
  try {
    const grants = await Script.requestAccess(["objcRuntime"])
    if (!grants.includes("objcRuntime")) return null
    const NSURL: any = getClass("NSURL")
    const url: any = NSURL.send("fileURLWithPath:", "/")
    const error = objectOut("NSError")
    const vals: any = url.send("resourceValuesForKeys:error:", [
      "NSURLVolumeTotalCapacityKey",
      "NSURLVolumeAvailableCapacityForImportantUsageKey",
      "NSURLVolumeAvailableCapacityKey",
    ], error)
    if (!vals) return null
    const total = Number(vals.NSURLVolumeTotalCapacityKey)
    const important = Number(vals.NSURLVolumeAvailableCapacityForImportantUsageKey)
    const plain = Number(vals.NSURLVolumeAvailableCapacityKey)
    const freeBytes = Number.isFinite(important) && important > 0 ? important : plain
    if (!Number.isFinite(total) || total < GB || !Number.isFinite(freeBytes) || freeBytes < 0 || freeBytes >= total) return null
    return {
      used: Math.round((total - freeBytes) / GB),
      free: Math.round(freeBytes / GB),
      total: Math.round(total / GB),
      at: Date.now(),
    }
  } catch {
    return null
  }
}

function fmtTime(t: number): string {
  const d = new Date(t)
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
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

function Bar({ w, frac, color, track }: { w: number; frac: number; color: string; track: string }) {
  const f = Math.min(1, Math.max(0, frac))
  return (
    <Canvas
      opaque={false}
      frame={{ width: w, height: 6 }}
      draw={(ctx: any, sz: any) => {
        const rr = (rw: number) => {
          ctx.beginPath()
          ctx.moveTo(3, 0)
          ctx.lineTo(rw - 3, 0)
          ctx.arc(rw - 3, 3, 3, -Math.PI / 2, Math.PI / 2)
          ctx.lineTo(3, 6)
          ctx.arc(3, 3, 3, Math.PI / 2, Math.PI * 1.5)
          ctx.closePath()
        }
        rr(sz.width)
        ctx.fillStyle = track
        ctx.fill()
        if (f > 0) {
          ctx.save()
          rr(sz.width)
          ctx.clip()
          ctx.fillStyle = color
          ctx.fillRect(0, 0, sz.width * f, 6)
          ctx.restore()
        }
      }}
    />
  )
}

// 与主屏幕小组件同构的预览卡：改存储/电量时实时跟着变
function Preview({ used, free, battPct, weather }: { used: number; free: number; battPct: number | null; weather: CurrentWeather | null }) {
  const now = new Date()
  const h12 = now.getHours() % 12 === 0 ? 12 : now.getHours() % 12
  const time = `${h12}:${String(now.getMinutes()).padStart(2, "0")}`
  const inner = 306
  const storageFrac = used + free > 0 ? used / (used + free) : 0
  const battFrac = battPct == null ? 0 : battPct / 100
  const sky = skyInfo(weather?.sky)
  const sunny = weather?.sky === "CLEAR_DAY" || weather?.sky === "PARTLY_CLOUDY_DAY"

  return (
    <ZStack frame={{ width: inner + 32, height: 158 }}>
      <RoundedRectangle
        fill={{
          gradient: [
            { color: "#8FA3B5", location: 0 },
            { color: "#5E7183", location: 1 },
          ],
          startPoint: { x: 0, y: 0 },
          endPoint: { x: 1, y: 1 },
        } as any}
        cornerRadius={28}
        frame={{ width: inner + 32, height: 158 }}
      />
      <VStack alignment="center" spacing={4} padding={{ top: 7, leading: 16, trailing: 16, bottom: 8 }} frame={{ width: inner + 32, height: 158, alignment: "center" }}>
        <Text font={14} fontWeight="semibold" foregroundStyle="#FFFFFF">{period(now.getHours())}</Text>
        <Text font={37} fontWeight="bold" foregroundStyle="#FFFFFF" monospacedDigit lineLimit={1}>{time}</Text>
        <HStack alignment="center" frame={{ width: inner }}>
          <Text font={13} fontWeight="semibold" foregroundStyle="#FFFFFF" monospacedDigit lineLimit={1}>{`${used} GB`}</Text>
          <Spacer />
          <Text font={13} foregroundStyle="#FFFFFF" monospacedDigit lineLimit={1}>{`${now.getMonth() + 1}月${now.getDate()}日  ${WEEK[now.getDay()]}`}</Text>
          <Spacer />
          <Text font={13} fontWeight="semibold" foregroundStyle="#FFFFFF" monospacedDigit lineLimit={1}>{`${free} GB`}</Text>
        </HStack>
        <Bar w={inner} frac={storageFrac} color={YELLOW} track="rgba(255,255,255,0.35)" />
        <ZStack frame={{ width: inner, height: 48 }} alignment="leading">
          <RoundedRectangle fill="rgba(255,255,255,0.38)" cornerRadius={24} frame={{ width: inner, height: 48 }} />
          <RoundedRectangle
            fill={battPct != null && battPct <= 20 ? "#FF453A" : GREEN}
            cornerRadius={24}
            frame={{ width: Math.max(48, inner * battFrac), height: 48 }}
          />
          <HStack spacing={8} alignment="center" padding={{ leading: 14, trailing: 14 }} frame={{ width: inner, height: 48, alignment: "leading" }}>
            <Text font={27} fontWeight="bold" foregroundStyle="#FFFFFF" monospacedDigit lineLimit={1}>
              {weather?.temp == null ? "--°C" : `${weather.temp}°C`}
            </Text>
            <VStack alignment="leading" spacing={1}>
              <Text font={12} fontWeight="semibold" foregroundStyle="#FFFFFF" lineLimit={1}>{weather?.text || sky.text}</Text>
              <Text font={11} foregroundStyle="rgba(255,255,255,0.78)" lineLimit={1}>{weather?.city || "深圳市"}</Text>
            </VStack>
            <Image systemName={sky.icon} font={22} foregroundStyle={sunny ? "#FFD21F" : "#FFFFFF"} />
            <Spacer />
            <Image systemName="bolt.slash.fill" font={20} foregroundStyle="#FFFFFF" />
            <Text font={27} fontWeight="bold" foregroundStyle="#FFFFFF" monospacedDigit lineLimit={1}>
              {battPct == null ? "--%" : `${battPct}%`}
            </Text>
          </HStack>
        </ZStack>
      </VStack>
    </ZStack>
  )
}

function Dot({ color }: { color: string }) {
  return <Text font={13} foregroundStyle={color as any}>●</Text>
}

function ConfigPage() {
  const saved = Storage.get<any>(STORAGE_KEY)
  const [used, setUsed] = useState<string>(saved?.used != null ? String(saved.used) : "")
  const [free, setFree] = useState<string>(saved?.free != null ? String(saved.free) : "")
  const [source, setSource] = useState<string>(saved?.source ?? "none")
  const [status, setStatus] = useState<string>(
    saved?.at ? `${saved.source === "auto" ? "已读取" : "手动值"} · ${fmtTime(saved.at)}` : "正在读取…"
  )
  const [mins, setMins] = useState<number>(Storage.get<number>(REFRESH_KEY) || 15)
  const batt = readBattery()
  const [weather, setWeather] = useState<CurrentWeather | null>(() => Storage.get<CurrentWeather>(KEYS.current) ?? null)
  const [wxSource, setWxSource] = useState<WeatherSource>(() => loadWeatherSettings().source)
  const [wxToken, setWxToken] = useState<string>(() => loadWeatherSettings().token)
  const [wxCode, setWxCode] = useState<string>(() => loadWeatherSettings().cityCode)
  const [wxStatus, setWxStatus] = useState<string>("")
  const [wxLoading, setWxLoading] = useState<boolean>(false)
  const [testing, setTesting] = useState<boolean>(false)

  const refreshWeather = async (quiet?: boolean) => {
    if (!quiet) setWxStatus("正在刷新天气…")
    setWxLoading(true)
    try {
      const cur = await loadCurrent({ force: true, timeout: 4000 })
      setWeather(cur)
      if (cur.error) setWxStatus(`获取失败：${cur.error}`)
      else setWxStatus(`${cur.city || ""} ${cur.temp == null ? "--" : `${cur.temp}°`} ${cur.text || skyInfo(cur.sky).text} · ${sourceLabel(cur.source)} · ${fmtTime(cur.updatedAt)}`)
      Widget.reloadAll()
    } catch (e: any) {
      setWxStatus(`获取失败：${String(e?.message ?? e)}`)
    }
    setWxLoading(false)
  }

  const pickSource = (s: WeatherSource) => {
    setWxSource(s)
    saveWeatherSettings({ source: s })
    setWxStatus("")
    refreshWeather()
  }

  const testSource = async () => {
    setTesting(true)
    setWxStatus("正在测试连接…")
    saveWeatherSettings({ source: wxSource, token: wxToken, cityCode: wxCode })
    try {
      const r = await verifyWeatherSource(loadWeatherSettings())
      setWxStatus(r.message)
    } catch (e: any) {
      setWxStatus(`测试失败：${String(e?.message ?? e)}`)
    }
    setTesting(false)
  }

  const usedN = parseFloat(used)
  const freeN = parseFloat(free)
  const usedV = isNaN(usedN) || usedN < 0 ? 0 : usedN
  const freeV = isNaN(freeN) || freeN < 0 ? 0 : freeN

  const save = (u: string, f: string) => {
    const un = parseFloat(u)
    const fn = parseFloat(f)
    Storage.set(STORAGE_KEY, {
      used: isNaN(un) || un < 0 ? 0 : un,
      free: isNaN(fn) || fn < 0 ? 0 : fn,
      source: "manual",
      at: Date.now(),
    })
    setSource("manual")
    Widget.reloadAll()
  }

  const refreshStorage = async () => {
    setStatus("正在读取…")
    const info = await readDeviceStorage()
    if (!info) {
      setStatus("自动读取失败，沿用当前数值")
      return
    }
    Storage.set(STORAGE_KEY, { used: info.used, free: info.free, total: info.total, source: "auto", at: info.at })
    setUsed(String(info.used))
    setFree(String(info.free))
    setSource("auto")
    setStatus(`已读取 · 总 ${info.total} GB · ${fmtTime(info.at)}`)
    Widget.reloadAll()
  }

  useEffect(() => {
    refreshStorage()
    const cur = Storage.get<CurrentWeather>(KEYS.current)
    if (!cur || Date.now() - (cur.updatedAt || 0) > 10 * 60 * 1000) refreshWeather(true)
  }, [])

  return (
    <NavigationStack>
      <List navigationTitle="透明小组件" navigationBarTitleDisplayMode="large">
        <Section
          header={<Text>预览</Text>}
          footer={<Text>和主屏幕上长得一样，改下面的数值这里实时变。添加小组件时选 Blur Background（毛玻璃）或 Transparent Background（全透明）类型，中号。</Text>}
        >
          <VStack alignment="center" padding={{ top: 8, bottom: 8 }}>
            <Preview used={usedV} free={freeV} battPct={batt.pct} weather={weather} />
          </VStack>
          <HStack>
            <Dot color="#0a9d6c" />
            <Text>结论</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel">
              {batt.pct == null ? "电量读不到，运行一次再看" : `电量 ${batt.pct}%，每 ${mins} 分钟刷新`}
            </Text>
          </HStack>
        </Section>

        <Section
          header={<Text>存储容量</Text>}
          footer={
            <Text>
              NSURL 的 volume 资源值读手机内部存储的总量和可用（与「设置 → iPhone 储存空间」同口径，可用量含可清除空间，已用 = 总量 − 可用）。打开本页自动读一次，小组件用的就是这里缓存的值；读不到时可以手动填下面两个框。黄色条按已用占比走。
            </Text>
          }
        >
          <HStack>
            <Dot color={source === "auto" ? GREEN : YELLOW} />
            <Text>内部存储</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel">{status}</Text>
          </HStack>
          <Button title="重新读取容量" action={refreshStorage} />
          <HStack>
            <Dot color={YELLOW} />
            <TextField
              title="已用 GB"
              prompt="自动读取"
              value={used}
              onChanged={(v: string) => { setUsed(v); save(v, free) }}
              autocorrectionDisabled={true}
            />
          </HStack>
          <HStack>
            <Dot color="#2e9bff" />
            <TextField
              title="可用 GB"
              prompt="自动读取"
              value={free}
              onChanged={(v: string) => { setFree(v); save(used, v) }}
              autocorrectionDisabled={true}
            />
          </HStack>
        </Section>

        <Section
          header={<Text>刷新间隔</Text>}
          footer={<Text>iOS 会按预算节流，实际刷新可能比设定慢。间隔越短，时间电量越跟手，也越耗刷新预算。</Text>}
        >
          {[5, 15, 30].map((m) => (
            <Button
              key={m}
              title={`${mins === m ? "✓ " : ""}每 ${m} 分钟`}
              action={() => {
                setMins(m)
                Storage.set(REFRESH_KEY, m)
                Widget.reloadAll()
              }}
            />
          ))}
        </Section>

        <Section
          header={<Text>天气</Text>}
          footer={<Text>点击小组件的天气位置（温度/天气/城市/图标）打开天气详情页；点小组件其他位置（时段/时间/存储条/电量）刷新小组件。小组件用的是这里缓存的实况。</Text>}
        >
          <HStack>
            <Dot color={weather && weather.temp != null ? GREEN : YELLOW} />
            <Text>当前实况</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel" lineLimit={1}>
              {weather && weather.temp != null
                ? `${weather.city} ${weather.temp}° ${weather.text || skyInfo(weather.sky).text}`
                : "暂无数据"}
            </Text>
          </HStack>
          {wxStatus ? <Text font={13} foregroundStyle="secondaryLabel" lineLimit={2}>{wxStatus}</Text> : null}
          <Button title={wxLoading ? "正在刷新…" : "刷新天气"} disabled={wxLoading} action={() => refreshWeather()} />
          <Button title="查看天气详情" action={() => { Navigation.present(<WeatherDetailPage />) }} />
        </Section>

        <Section
          header={<Text>天气数据源</Text>}
          footer={<Text>彩云天气：在彩云开放平台申请 Token 后粘贴。中国天气：免 Key，城市代码留空时按定位城市自动匹配（收录 375 个城市），不在表里再手填 9 位代码。Open-Meteo：免 Key，按定位经纬度取数。</Text>}
        >
          {WEATHER_SOURCES.map((s) => (
            <Button
              key={s.value}
              title={`${wxSource === s.value ? "✓ " : ""}${s.label} · ${s.hint}`}
              action={() => pickSource(s.value)}
            />
          ))}
          {wxSource === "caiyun" ? (
            <HStack>
              <Dot color={YELLOW} />
              <TextField
                title="彩云 Token"
                prompt="粘贴彩云开放平台的 Token"
                value={wxToken}
                onChanged={(v: string) => { setWxToken(v); saveWeatherSettings({ token: v }) }}
                autocorrectionDisabled={true}
              />
            </HStack>
          ) : null}
          {wxSource === "china" ? (
            <HStack>
              <Dot color={YELLOW} />
              <TextField
                title="中国天气城市代码（9 位）"
                prompt="留空按定位自动匹配"
                value={wxCode}
                onChanged={(v: string) => { const c = v.replace(/\D/g, "").slice(0, 9); setWxCode(c); saveWeatherSettings({ cityCode: c }) }}
                autocorrectionDisabled={true}
              />
            </HStack>
          ) : null}
          <Button title={testing ? "正在测试…" : "测试数据源连接"} disabled={testing} action={testSource} />
        </Section>

        <Section header={<Text>电量与刷新</Text>}>
          <HStack>
            <Dot color={GREEN} />
            <Text>手机电量</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel">{batt.pct == null ? batt.raw : `${batt.pct}%（${batt.raw}）`}</Text>
          </HStack>
          <Button
            title="授权定位并刷新"
            action={async () => {
              try {
                await Location.requestCurrent({ forceRequest: true })
              } catch {}
              readBattery()
              refreshWeather(true)
            }}
          />
          <Button title="刷新主屏幕小组件" action={() => Widget.reloadAll()} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  // 从小组件点天气区域进来时带 page=weather，直接打开天气详情页
  if (String(Script.queryParameters?.page ?? "") === "weather") {
    await Navigation.present(<WeatherDetailPage />)
  } else {
    await Navigation.present(<ConfigPage />)
  }
  Script.exit()
}

run()
