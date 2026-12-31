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

// 读手机内部存储：主 App 里用内置 Python 的 os.statvfs('/') 拿数据卷总量和可用字节。
// 实测 iOS 上 '/' 和 App 容器同属数据卷，结果一致；Shell 的 df 在 iOS 上不存在。
// 小组件扩展跑不了 Python，所以这里读完后写进 Storage，widget.tsx 直接读缓存。
async function readDeviceStorage(): Promise<{ used: number; free: number; total: number; at: number } | null> {
  try {
    const grants = await Script.requestAccess(["pythonExecution"])
    if (!grants.includes("pythonExecution")) return null
    const code =
      "import os, json; s = os.statvfs('/'); " +
      "print(json.dumps({'total': s.f_frsize * s.f_blocks, 'free': s.f_frsize * s.f_bavail}))"
    const r = await Python.run(code, { timeout: 15 })
    if (r.cancelled || r.timedOut || r.exitCode !== 0) return null
    const line = r.output.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("{")).pop()
    if (!line) return null
    const j = JSON.parse(line)
    const total = Number(j.total)
    const free = Number(j.free)
    if (!Number.isFinite(total) || !Number.isFinite(free) || total < GB || free < 0 || free >= total) return null
    return {
      used: Math.round((total - free) / GB),
      free: Math.round(free / GB),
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
function Preview({ used, free, battPct }: { used: number; free: number; battPct: number | null }) {
  const now = new Date()
  const h12 = now.getHours() % 12 === 0 ? 12 : now.getHours() % 12
  const time = `${h12}:${String(now.getMinutes()).padStart(2, "0")}`
  const inner = 306
  const storageFrac = used + free > 0 ? used / (used + free) : 0
  const battFrac = battPct == null ? 0 : battPct / 100
  const cached = Storage.get<any>("glass-widget.weather.v1")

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
              {cached?.temp == null ? "--°C" : `${cached.temp}°C`}
            </Text>
            <VStack alignment="leading" spacing={1}>
              <Text font={12} fontWeight="semibold" foregroundStyle="#FFFFFF" lineLimit={1}>天气</Text>
              <Text font={11} foregroundStyle="rgba(255,255,255,0.78)" lineLimit={1}>{cached?.city || "深圳市"}</Text>
            </VStack>
            <Image systemName="cloud.sun.fill" font={22} foregroundStyle="#FFD21F" />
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
  }, [])

  return (
    <NavigationStack>
      <List navigationTitle="透明小组件" navigationBarTitleDisplayMode="large">
        <Section
          header={<Text>预览</Text>}
          footer={<Text>和主屏幕上长得一样，改下面的数值这里实时变。添加小组件时选 Blur Background（毛玻璃）或 Transparent Background（全透明）类型，中号。</Text>}
        >
          <VStack alignment="center" padding={{ top: 8, bottom: 8 }}>
            <Preview used={usedV} free={freeV} battPct={batt.pct} />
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
              主 App 用内置 Python 的 statvfs 读手机内部存储的总量和可用，已用 = 总量 − 可用（1 GB = 10 亿字节）。打开本页自动读一次，小组件用的就是这里缓存的值；读不到时可以手动填下面两个框。黄色条按已用占比走。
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

        <Section header={<Text>电量与天气</Text>} footer={<Text>天气走定位 + Open-Meteo，免 Key；没授权时用深圳兜底。城市自动反查。</Text>}>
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
              Widget.reloadAll()
            }}
          />
          <Button title="刷新主屏幕小组件" action={() => Widget.reloadAll()} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present(<ConfigPage />)
  Script.exit()
}

run()
