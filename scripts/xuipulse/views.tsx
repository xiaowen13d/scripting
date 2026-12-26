import {
  Button,
  Canvas,
  Circle,
  Gauge,
  GeometryReader,
  HStack,
  Image,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "scripting"
import {
  PanelConfig,
  PanelStatus,
  fmtBytes,
  fmtClock,
  fmtUptime,
  pct,
} from "./core"
import { RefreshIntent } from "./app_intents"

// iOS 27 design notes (HIG / WWDC26 refinements):
// - Liquid Glass belongs to the controls layer; content stays opaque and
//   legible on grouped cards. The system supplies glass in Clear/Tinted
//   Home Screen modes, so hierarchy is carried by size and weight, not
//   color alone (accented rendering flattens colors to white).
// - One accent color; other tints mean status. Fitness-style rings,
//   tabular figures, 16pt gutters, continuous corners, no drop shadows.
// - Only widget-extension-safe views: no UIGlass / gradient() helper,
//   which blanked the widget in v1.1-v1.3.1.
export const C = {
  // 2026-12-26 标准：主体白调默认、深色鲜活夜间；玻璃只给功能层（状态/刷新胶囊），
  // 内容卡不透明；染色只给主动作（配置页保存按钮），状态色永远带文字。
  text: { light: "#1D1D1F", dark: "#F5F5F7" } as any,
  muted: { light: "rgba(60,60,67,0.62)", dark: "rgba(235,235,245,0.62)" } as any,
  card: { light: "#FFFFFF", dark: "rgba(28,42,61,0.96)" } as any,
  track: { light: "rgba(60,60,67,0.10)", dark: "rgba(255,255,255,0.16)" } as any,
  accent: "#0A84FF",
  green: "#30D158",
  orange: "#FF9F0A",
  red: "#FF453A",
  teal: "#64D2FF",
  purple: "#BF5AF2",
}

export function levelColor(p: number): string {
  if (p >= 90) return C.red
  if (p >= 75) return C.orange
  return C.green
}

// 安静日文案：正常一句人话不出声，异常才点名。状态≠历史。
export function quietLine(s: PanelStatus): string {
  if (s.xrayState !== "running") return "Xray 已停止，点开看看"
  const mem = pct(s.memUsed, s.memTotal)
  const disk = pct(s.diskUsed, s.diskTotal)
  if (s.cpuPct >= 90) return "留意 CPU " + Math.round(s.cpuPct) + "%"
  if (mem >= 90) return "留意 内存 " + Math.round(mem) + "%"
  if (disk >= 90) return "留意 磁盘 " + Math.round(disk) + "%"
  if (s.cpuPct >= 75 || mem >= 80 || disk >= 80) return "有点忙，但还稳"
  return "一切正常"
}

// 一瞥主角：当前压力最高的指标。大数字只有一个，次指标退后。
export function heroMetric(s: PanelStatus) {
  const mem = pct(s.memUsed, s.memTotal)
  const disk = pct(s.diskUsed, s.diskTotal)
  const all = [
    { label: "CPU", value: s.cpuPct, color: "#22C55E" },
    { label: "内存", value: mem, color: C.accent },
    { label: "磁盘", value: disk, color: C.purple },
  ]
  return all.reduce((a, b) => (b.value > a.value ? b : a))
}

function HeroLine({ s, size = 34 }: { s: PanelStatus; size?: number }) {
  const h = heroMetric(s)
  return (
    <HStack spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={size} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1} frame={{ width: Math.round(size * 2.35), alignment: "leading" }}>
        {Math.round(h.value)}%
      </Text>
      <VStack spacing={0} alignment="leading" frame={{ width: 44, alignment: "leading" }}>
        <Text font={11} fontWeight="bold" foregroundStyle={h.color} lineLimit={1}>{h.label}最高</Text>
        <Text font={11} foregroundStyle={C.muted} lineLimit={1}>{quietLine(s)}</Text>
      </VStack>
    </HStack>
  )
}

const washLight = {
  gradient: [
    { color: "#FFFFFF", location: 0 },
    { color: "#F5F5F7", location: 1 },
  ],
  startPoint: { x: 0, y: 0 },
  endPoint: { x: 1, y: 1 },
}
const washDark = {
  gradient: [
    { color: "#0A1B2E", location: 0 },
    { color: "#0E2438", location: 0.55 },
    { color: "#12312E", location: 1 },
  ],
  startPoint: { x: 0, y: 0 },
  endPoint: { x: 1, y: 1 },
}

export function Bar({ value, color, height = 7 }: { value: number; color: string; height?: number }) {
  const v = Math.min(1, Math.max(0, value / 100))
  return (
    <ZStack alignment="leading" frame={{ maxWidth: "infinity", height }}>
      <RoundedRectangle fill={C.track} cornerRadius={height / 2} frame={{ maxWidth: "infinity", height }} />
      <GeometryReader>
        {(geo: any) =>
          v > 0 ? (
            <RoundedRectangle
              fill={color}
              cornerRadius={height / 2}
              frame={{ width: Math.max(height, Math.round(geo.size.width * v)), height }}
            />
          ) : (
            <VStack />
          )
        }
      </GeometryReader>
    </ZStack>
  )
}

function RefreshButton({ size = 11, color }: { size?: number; color?: string }) {
  return (
    <Button
      title=""
      systemImage="arrow.clockwise"
      intent={RefreshIntent(undefined)}
      buttonStyle="plain"
      font={{ name: "system", size, weight: "semibold" } as any}
      foregroundStyle={color ?? C.muted}
    />
  )
}

function StatusCapsule({ s, compact }: { s: PanelStatus; compact?: boolean }) {
  const running = s.xrayState === "running"
  return (
    <HStack
      spacing={compact ? 3 : 4}
      padding={{ horizontal: compact ? 6 : 7, vertical: compact ? 3 : 4 }}
      frame={{ width: compact ? 78 : 88 }}
      background={running ? "rgba(48,209,88,0.16)" : "rgba(255,69,58,0.16)"}
      clipShape={{ type: "capsule" }}
    >
      <Text font={8} foregroundStyle={running ? C.green : C.red}>●</Text>
      <Text font={compact ? 10 : 11} fontWeight="bold" foregroundStyle={running ? "#0F7A55" : C.red} lineLimit={1} frame={{ width: compact ? 26 : 30, alignment: "leading" }}>
        {running ? "在线" : "停止"}
      </Text>
      <Text font={9} foregroundStyle="rgba(120,120,128,0.35)">|</Text>
      <RefreshButton size={compact ? 10 : 11} color={running ? "#0F7A55" : C.red} />
    </HStack>
  )
}

// 小号标题行：纯文字名称 + 固定宽胶囊，名称先截断、胶囊永不挤压
function SmallHeader({ config, s }: { config: PanelConfig; s: PanelStatus }) {
  return (
    <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
      <Text font={13} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
      <Spacer />
      <StatusCapsule s={s} compact />
    </HStack>
  )
}

// 小号底部速率行：紧凑速率单行
function SmallRates({ s }: { s: PanelStatus }) {
  return (
    <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
      <Text font={11} fontWeight="bold" foregroundStyle="#0F7A55" monospacedDigit lineLimit={1}>↗{shortRate(s.netUpRate)}</Text>
      <Spacer />
      <Text font={11} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit lineLimit={1}>↙{shortRate(s.netDownRate)}</Text>
    </HStack>
  )
}

function Header({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  return (
    <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
      <Image
        systemName="server.rack"
        font={{ name: "system", size: 13 }}
        foregroundStyle="#FFFFFF"
        padding={7}
        background={C.accent}
        clipShape={{ type: "rect", cornerRadius: 9 }}
      />
      <VStack spacing={1} alignment="leading">
        <Text font={15} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
        <Text font={11} foregroundStyle={C.muted} lineLimit={1}>
          {quietLine(s)}
        </Text>
      </VStack>
      <Spacer />
      <VStack spacing={3} alignment="trailing">
        <StatusCapsule s={s} />
        <Text font={10} foregroundStyle={C.muted} monospacedDigit>
          {stale ? "上次 " : ""}{fmtClock(s.updatedAt)}
        </Text>
      </VStack>
    </HStack>
  )
}

function RingCard({ label, value, detail, color, size }: {
  label: string
  value: number
  detail: string
  color: string
  size: number
}) {
  return (
    <VStack
      spacing={3}
      padding={{ vertical: 9, horizontal: 4 }}
      frame={{ maxWidth: "infinity" }}
      background={C.card}
      clipShape={{ type: "rect", cornerRadius: 18 }}
    >
      <Gauge
        value={Math.min(1, Math.max(0, value / 100))}
        label={<Text font={8} foregroundStyle={C.muted}>{label}</Text>}
        currentValueLabel={
          <Text font={size > 48 ? 15 : 12} fontWeight="bold" foregroundStyle={C.text} monospacedDigit>
            {Math.round(value)}%
          </Text>
        }
        gaugeStyle="accessoryCircularCapacity"
        tint={color}
        frame={{ width: size, height: size }}
      />
      <Text font={10} fontWeight="semibold" foregroundStyle={C.text}>{label}</Text>
      <Text font={9} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>{detail}</Text>
    </VStack>
  )
}

function NetBar({ s }: { s: PanelStatus }) {
  return (
    <HStack
      spacing={10}
      padding={{ horizontal: 12, vertical: 6 }}
      frame={{ maxWidth: "infinity" }}
      background={C.card}
      clipShape={{ type: "capsule" }}
    >
      <Text font={11} fontWeight="bold" foregroundStyle="#0F7A55" monospacedDigit>
        ↗ {shortRate(s.netUpRate)}
      </Text>
      <Text font={11} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit>
        ↙ {shortRate(s.netDownRate)}
      </Text>
      <Spacer />
      <Text font={10} foregroundStyle={C.muted} monospacedDigit>
        连接 {s.tcpCount + s.udpCount}
      </Text>
    </HStack>
  )
}

function shortBytes(n: number): string {
  return fmtBytes(n).replace(" ", "")
}

// 紧凑速率：182KB/s / 44KB/s / 1.2MB/s，单行不换行不截断
function shortRate(n: number): string {
  const units = ["B", "KB", "MB", "GB"]
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  const num = v >= 100 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, "")
  return num + units[i] + "/s"
}


function ConcentricRings({ s, size }: { s: PanelStatus; size: number }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  const arcs = [
    { value: s.cpuPct, color: "#22C55E" },
    { value: memPct, color: "#0A84FF" },
    { value: diskPct, color: "#BF5AF2" },
  ]
  return (
    <Canvas
      opaque={false}
      frame={{ width: size, height: size }}
      draw={(ctx: any, sz: any) => {
        const cx = sz.width / 2
        const cy = sz.height / 2
        // Thin strokes + tight ring pitch so the inner ring leaves a clear
        // centre: at size 62 clear diameter ≈31pt, at 80 ≈43pt — enough
        // for the hero number without the inner arc crossing the glyphs.
        const line = Math.max(4, size * 0.0625)
        const gap = line + 1.5
        const r0 = Math.min(sz.width, sz.height) / 2 - line / 2 - 0.5
        ctx.lineCap = "round"
        arcs.forEach((arc, i) => {
          const r = r0 - i * gap
          ctx.beginPath()
          ctx.arc(cx, cy, r, 0, Math.PI * 2)
          ctx.strokeStyle = "rgba(140,150,170,0.22)"
          ctx.lineWidth = line
          ctx.stroke()
          const frac = Math.min(1, Math.max(0.015, arc.value / 100))
          ctx.beginPath()
          ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac)
          ctx.strokeStyle = arc.color
          ctx.lineWidth = line
          ctx.stroke()
        })
      }}
    />
  )
}

function RingLegend({ s, compact }: { s: PanelStatus; compact?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  const rows = [
    { label: "CPU", value: s.cpuPct, color: "#22C55E", detail: s.cores + "核" },
    { label: "内存", value: memPct, color: C.accent, detail: shortBytes(s.memUsed) },
    { label: "磁盘", value: diskPct, color: C.purple, detail: shortBytes(s.diskUsed) },
  ]
  return (
    <VStack spacing={compact ? 5 : 7} alignment="leading">
      {rows.map((r) => (
        <HStack spacing={5}>
          <Text font={8} foregroundStyle={r.color}>●</Text>
          <Text font={compact ? 11 : 12} foregroundStyle={C.muted} lineLimit={1} frame={{ width: compact ? 28 : 34, alignment: "leading" }}>{r.label}</Text>
          <Text font={compact ? 14 : 15} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1} frame={{ width: compact ? 38 : 48, alignment: "leading" }}>
            {Math.round(r.value)}%
          </Text>
          {compact ? null : (
            <Text font={10} foregroundStyle={C.muted} monospacedDigit lineLimit={1} frame={{ width: 58, alignment: "leading" }}>{r.detail}</Text>
          )}
        </HStack>
      ))}
    </VStack>
  )
}

function SmallDashboard({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  return (
    <VStack
      spacing={5}
      padding={10}
      alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{ light: washLight, dark: washDark } as any}
    >
      <SmallHeader config={config} s={s} />
      <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
        <ZStack frame={{ width: 62, height: 62 }}>
          <ConcentricRings s={s} size={62} />
          <VStack spacing={0}>
            <Text font={heroMetric(s).value >= 100 ? 13 : 15} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1}>
              {Math.round(heroMetric(s).value)}%
            </Text>
            <Text font={8} foregroundStyle={C.muted} lineLimit={1}>{heroMetric(s).label}</Text>
          </VStack>
        </ZStack>
        <RingLegend s={s} compact />
      </HStack>
      <Text font={11} foregroundStyle={C.muted} lineLimit={1}>{quietLine(s)}</Text>
      <SmallRates s={s} />
    </VStack>
  )
}

function MatrixRow({ label, value, display, color, compact }: {
  label: string
  value: number
  display: string
  color: string
  compact?: boolean
}) {
  const cells = compact ? 8 : 12
  const filled = Math.round((Math.min(100, Math.max(0, value)) / 100) * cells)
  return (
    <HStack spacing={compact ? 5 : 6} frame={{ maxWidth: "infinity" }}>
      <Text font={compact ? 10 : 11} fontWeight="semibold" foregroundStyle={C.text} lineLimit={1} frame={{ width: compact ? 28 : 32, alignment: "leading" }}>
        {label}
      </Text>
      <HStack spacing={2.5} frame={{ maxWidth: "infinity" }}>
        {Array.from({ length: cells }, (_, i) => (
          <RoundedRectangle
            fill={
              i < filled
                ? i >= cells * 0.75
                  ? "#FF453A"
                  : i >= cells * 0.55 && color === "#22C55E"
                    ? "#F5B301"
                    : color
                : C.track
            }
            cornerRadius={4}
            frame={{ maxWidth: "infinity", height: compact ? 15 : 16 }}
          />
        ))}
      </HStack>
      <Text font={compact ? 14 : 14} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1} frame={{ width: compact ? 38 : 40, alignment: "trailing" }}>
        {display}
      </Text>
    </HStack>
  )
}

function MatrixHeader({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const running = s.xrayState === "running"
  return (
    <HStack spacing={7} frame={{ maxWidth: "infinity" }}>
      <Image
        systemName="server.rack"
        font={{ name: "system", size: 12 }}
        foregroundStyle="#FFFFFF"
        padding={6}
        background={C.accent}
        clipShape={{ type: "rect", cornerRadius: 8 }}
      />
      <Text font={15} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
      <Text font={11} foregroundStyle={C.muted} lineLimit={1} frame={{ width: 52, alignment: "leading" }}>
        {quietLine(s)}
      </Text>
      <Spacer />
      <StatusCapsule s={s} />
    </HStack>
  )
}

function SmallBars({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  const rows = [
    { label: "CPU", value: s.cpuPct, color: "#22C55E" },
    { label: "内存", value: memPct, color: C.accent },
    { label: "磁盘", value: diskPct, color: C.purple },
  ]
  return (
    <VStack spacing={5} padding={10} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDynSmall}>
      <SmallHeader config={config} s={s} />
      <HeroLine s={s} size={26} />
      <VStack spacing={5} frame={{ maxWidth: "infinity" }}>
        {rows.map((r) => (
          <HStack spacing={7} frame={{ maxWidth: "infinity" }}>
            <Text font={11} foregroundStyle={C.text} lineLimit={1} frame={{ width: 28, alignment: "leading" }}>{r.label}</Text>
            <Bar value={r.value} color={r.color} height={7} />
            <Text font={13} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1} frame={{ width: 36, alignment: "trailing" }}>
              {Math.round(r.value)}%
            </Text>
          </HStack>
        ))}
      </VStack>
      <SmallRates s={s} />
    </VStack>
  )
}

function LoadTile({ label, value, bg, fg, big }: { label: string; value: number; bg: string; fg: string; big?: boolean }) {
  return (
    <VStack
      spacing={2}
      padding={{ vertical: 5, horizontal: 2 }}
      frame={{ maxWidth: "infinity" }}
      background={bg}
      clipShape={{ type: "rect", cornerRadius: 14 }}
    >
      <Text font={11} fontWeight="bold" foregroundStyle={fg} lineLimit={1}>{label}</Text>
      <Text font={big ? 18 : 13} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1}>
        {value.toFixed(2)}
      </Text>
    </VStack>
  )
}

function LoadSmall({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  return (
    <VStack spacing={5} padding={10} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDynSmall}>
      <SmallHeader config={config} s={s} />
      <HStack spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font={30} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1} frame={{ width: 72, alignment: "leading" }}>
          {s.load1.toFixed(2)}
        </Text>
        <VStack spacing={0} alignment="leading">
          <Text font={11} fontWeight="bold" foregroundStyle="#12A150" lineLimit={1}>1分钟负载</Text>
          <Text font={11} foregroundStyle={C.muted} lineLimit={1}>{quietLine(s)}</Text>
        </VStack>
      </HStack>
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <LoadTile big label="5分钟" value={s.load5} bg="rgba(10,132,255,0.14)" fg="#0A84FF" />
        <LoadTile big label="15分钟" value={s.load15} bg="rgba(125,92,214,0.16)" fg="#7D5CD6" />
      </HStack>
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <Text font={11} foregroundStyle={C.muted} lineLimit={1}>CPU {Math.round(s.cpuPct)}%</Text>
        <Spacer />
        <Text font={11} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>
          {stale ? "上次 " : ""}{fmtClock(s.updatedAt)}
        </Text>
      </HStack>
    </VStack>
  )
}

function EmptyView({ config, message }: { config: PanelConfig; message: string }) {
  return (
    <VStack
      spacing={8}
      padding={16}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{ light: washLight, dark: washDark } as any}
    >
      <Image
        systemName="server.rack"
        font={{ name: "system", size: 22 }}
        foregroundStyle="#FFFFFF"
        padding={16}
        background={C.accent}
        clipShape={{ type: "rect", cornerRadius: 16 }}
      />
      <Text font={15} fontWeight="bold" foregroundStyle={C.text}>{config.name}</Text>
      <Text font={11} foregroundStyle={C.muted}>{message}</Text>
    </VStack>
  )
}


function TrendChart({ s }: { s: PanelStatus }) {
  const hist = (s.history && s.history.length >= 2 ? s.history : [
    { t: s.updatedAt - 1800000, cpu: s.cpuPct, mem: pct(s.memUsed, s.memTotal), disk: pct(s.diskUsed, s.diskTotal) },
    { t: s.updatedAt, cpu: s.cpuPct, mem: pct(s.memUsed, s.memTotal), disk: pct(s.diskUsed, s.diskTotal) },
  ])
  const series = [
    { key: "mem" as const, color: "#0A84FF", fill: "rgba(10,132,255,0.16)" },
    { key: "cpu" as const, color: "#22C55E", fill: "" },
    { key: "disk" as const, color: "#BF5AF2", fill: "" },
  ]
  return (
    <GeometryReader>
      {(proxy) => (
        <Canvas
          opaque={false}
          frame={{ width: proxy.size.width, height: proxy.size.height }}
          draw={(ctx: any, size: any) => {
            const w = size.width
            const h = size.height
            const padT = 6
            const padB = 4
            const maxV = 100
            // 无坐标轴/网格：标签贴数据，曲线只给趋势
            const px = (i: number) => (hist.length <= 1 ? w / 2 : (i / (hist.length - 1)) * (w - 4) + 2)
            const py = (val: number) =>
              padT + (h - padT - padB) * (1 - Math.min(maxV, Math.max(0, val)) / maxV)
            series.forEach((sr) => {
              const pts = hist.map((p, i) => ({ x: px(i), y: py(p[sr.key]) }))
              const trace = () => {
                ctx.beginPath()
                ctx.moveTo(pts[0].x, pts[0].y)
                for (let i = 1; i < pts.length; i++) {
                  const mx = (pts[i - 1].x + pts[i].x) / 2
                  const my = (pts[i - 1].y + pts[i].y) / 2
                  ctx.quadraticCurveTo(pts[i - 1].x, pts[i - 1].y, mx, my)
                }
                ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
              }
              if (sr.fill) {
                trace()
                ctx.lineTo(pts[pts.length - 1].x, h - padB)
                ctx.lineTo(pts[0].x, h - padB)
                ctx.closePath()
                ctx.fillStyle = sr.fill
                ctx.fill()
              }
              trace()
              ctx.strokeStyle = sr.color
              ctx.lineWidth = 2
              ctx.lineCap = "round"
              ctx.lineJoin = "round"
              ctx.stroke()
              const lastPt = pts[pts.length - 1]
              ctx.beginPath()
              ctx.arc(lastPt.x, lastPt.y, 3, 0, Math.PI * 2)
              ctx.fillStyle = sr.color
              ctx.fill()
            })
          }}
        />
      )}
    </GeometryReader>
  )
}

function MediumCurve({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  const chips = [
    { label: "CPU", value: Math.round(s.cpuPct) + "%", color: "#22C55E" },
    { label: "内存", value: Math.round(memPct) + "%", color: C.accent },
    { label: "磁盘", value: Math.round(diskPct) + "%", color: C.purple },
  ]
  const hist = s.history || []
  const span =
    hist.length >= 2
      ? "近 " + Math.max(1, Math.round((hist[hist.length - 1].t - hist[0].t) / 60000)) + " 分钟"
      : "积累数据中"
  return (
    <VStack spacing={6} padding={{ horizontal: 14, vertical: 10 }} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <SmallHeader config={config} s={s} />
      <HStack spacing={12} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <VStack spacing={4} frame={{ width: 118, alignment: "leading" }}>
          <HeroLine s={s} size={24} />
          {chips.map((ch) => (
            <HStack
              spacing={6}
              padding={{ horizontal: 7, vertical: 2 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={C.card}
              clipShape={{ type: "capsule" }}
            >
              <Text font={8} foregroundStyle={ch.color}>●</Text>
              <Text font={10} foregroundStyle={C.muted} lineLimit={1} frame={{ width: 28, alignment: "leading" }}>{ch.label}</Text>
              <Spacer />
              <Text font={13} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1} frame={{ width: 38, alignment: "trailing" }}>{ch.value}</Text>
            </HStack>
          ))}
          <Text font={10} fontWeight="bold" foregroundStyle="#0F7A55" monospacedDigit lineLimit={1}>
            ↗{shortRate(s.netUpRate)} ↙{shortRate(s.netDownRate)}
          </Text>
        </VStack>
        <VStack spacing={4} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
            <Text font={9} fontWeight="bold" foregroundStyle={C.muted} lineLimit={1}>{span}占用曲线</Text>
            <Spacer />
            <Text font={9} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>
              连接 {s.tcpCount + s.udpCount} · {stale ? "上次 " : ""}{fmtClock(s.updatedAt)}
            </Text>
          </HStack>
          <VStack frame={{ maxWidth: "infinity", height: 78 }}>
            <TrendChart s={s} />
          </VStack>
        </VStack>
      </HStack>
    </VStack>
  )
}

const bgDyn = {
  light: {
    gradient: [
      { color: "#FFFFFF", location: 0 },
      { color: "#F5F5F7", location: 1 },
    ],
    startPoint: { x: 0.5, y: 0 },
    endPoint: { x: 0.5, y: 1 },
  },
  dark: {
    gradient: [
      { color: "#0A1B2E", location: 0 },
      { color: "#0E2438", location: 1 },
    ],
    startPoint: { x: 0.5, y: 0 },
    endPoint: { x: 0.5, y: 1 },
  },
} as any

const bgDynSmall = {
  light: {
    gradient: [
      { color: "#FFFFFF", location: 0 },
      { color: "#F5F5F7", location: 1 },
    ],
    startPoint: { x: 0.5, y: 0 },
    endPoint: { x: 0.5, y: 1 },
  },
  dark: {
    gradient: [
      { color: "#0A1B2E", location: 0 },
      { color: "#12312E", location: 1 },
    ],
    startPoint: { x: 0.5, y: 0 },
    endPoint: { x: 0.5, y: 1 },
  },
} as any

function SmallCurve({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  return (
    <VStack spacing={5} padding={10} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <SmallHeader config={config} s={s} />
      <HeroLine s={s} size={26} />
      <VStack frame={{ maxWidth: "infinity", height: 36 }}>
        <TrendChart s={s} />
      </VStack>
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <Text font={11} fontWeight="bold" foregroundStyle="#22C55E" monospacedDigit lineLimit={1}>● CPU {Math.round(s.cpuPct)}%</Text>
        <Spacer />
        <Text font={11} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit lineLimit={1}>● 内存 {Math.round(memPct)}%</Text>
        <Spacer />
        <Text font={11} fontWeight="bold" foregroundStyle={C.purple} monospacedDigit lineLimit={1}>● 磁盘 {Math.round(diskPct)}%</Text>
      </HStack>
      <SmallRates s={s} />
    </VStack>
  )
}

function SmallMatrix({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  return (
    <VStack spacing={5} padding={10} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <SmallHeader config={config} s={s} />
      <HeroLine s={s} size={26} />
      <VStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <MatrixRow compact label="CPU" value={s.cpuPct} display={Math.round(s.cpuPct) + "%"} color="#22C55E" />
        <MatrixRow compact label="内存" value={memPct} display={Math.round(memPct) + "%"} color="#22C55E" />
        <MatrixRow compact label="磁盘" value={diskPct} display={Math.round(diskPct) + "%"} color="#22C55E" />
      </VStack>
      <SmallRates s={s} />
    </VStack>
  )
}

function MediumRings({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  return (
    <VStack spacing={6} padding={{ horizontal: 14, vertical: 10 }} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{ light: washLight, dark: washDark } as any}>
      <Header config={config} s={s} stale={stale} />
      <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
        <ZStack frame={{ width: 80, height: 80 }}>
          <ConcentricRings s={s} size={80} />
          <VStack spacing={0}>
            <Text font={heroMetric(s).value >= 100 ? 17 : 18} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1}>
              {Math.round(heroMetric(s).value)}%
            </Text>
            <Text font={9} foregroundStyle={C.muted} lineLimit={1}>{heroMetric(s).label}最高</Text>
          </VStack>
        </ZStack>
        <RingLegend s={s} />
        <Spacer />
        <VStack spacing={5} alignment="trailing" frame={{ width: 78, alignment: "trailing" }}>
          <Text font={11} fontWeight="bold" foregroundStyle="#0F7A55" monospacedDigit lineLimit={1}>
            ↗ {shortRate(s.netUpRate)}
          </Text>
          <Text font={11} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit lineLimit={1}>
            ↙ {shortRate(s.netDownRate)}
          </Text>
          <Text font={10} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>
            连接 {s.tcpCount + s.udpCount}
          </Text>
        </VStack>
      </HStack>
    </VStack>
  )
}

function MediumBars({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  const swapPct = pct(s.swapUsed, s.swapTotal)
  const rows = [
    { label: "CPU", value: s.cpuPct, color: levelColor(s.cpuPct), detail: s.cores + "核" },
    { label: "内存", value: memPct, color: C.accent, detail: shortBytes(s.memUsed) + "/" + shortBytes(s.memTotal) },
    { label: "交换", value: swapPct, color: C.teal, detail: shortBytes(s.swapUsed) + "/" + shortBytes(s.swapTotal) },
    { label: "磁盘", value: diskPct, color: C.purple, detail: shortBytes(s.diskUsed) + "/" + shortBytes(s.diskTotal) },
  ]
  return (
    <VStack spacing={6} padding={{ horizontal: 14, vertical: 10 }} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <MatrixHeader config={config} s={s} stale={stale} />
      <VStack spacing={4} frame={{ maxWidth: "infinity" }}>
        {rows.map((r) => (
          <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
            <Text font={11} fontWeight="semibold" foregroundStyle={C.text} frame={{ width: 32, alignment: "leading" }}>{r.label}</Text>
            <Bar value={r.value} color={r.color} height={7} />
            <Text font={14} fontWeight="bold" foregroundStyle={C.text} monospacedDigit frame={{ width: 42, alignment: "trailing" }}>
              {Math.round(r.value)}%
            </Text>
            <Text font={9} foregroundStyle={C.muted} monospacedDigit frame={{ width: 86, alignment: "leading" }}>{r.detail}</Text>
          </HStack>
        ))}
      </VStack>
      <NetBar s={s} />
    </VStack>
  )
}

function MediumLoad({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  return (
    <VStack spacing={6} padding={{ horizontal: 14, vertical: 10 }} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <MatrixHeader config={config} s={s} stale={stale} />
      <HStack spacing={8}>
        <LoadTile big label="1分钟" value={s.load1} bg="rgba(48,209,88,0.16)" fg="#12A150" />
        <LoadTile big label="5分钟" value={s.load5} bg="rgba(10,132,255,0.14)" fg="#0A84FF" />
        <LoadTile big label="15分钟" value={s.load15} bg="rgba(125,92,214,0.16)" fg="#7D5CD6" />
      </HStack>
      <NetBar s={s} />
    </VStack>
  )
}

function WidgetBody({
  config,
  s,
  family,
  stale,
  style,
}: {
  config: PanelConfig
  s: PanelStatus | null
  family: string
  stale?: boolean
  style?: string
}) {
  if (!s) return <EmptyView config={config} message="暂无数据，打开 XuiPulse 填写令牌并刷新" />

  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  const small = family === "systemSmall"
  const large =
    family === "systemLarge" ||
    family === "systemExtraLarge" ||
    family === "systemExtraLargePortrait"
  const enabledInbounds = s.inbounds.filter((i) => i.enable)

  if (small) {
    if (style === "load") return <LoadSmall config={config} s={s} stale={stale} />
    if (style === "curve") return <SmallCurve config={config} s={s} stale={stale} />
    if (style === "matrix") return <SmallMatrix config={config} s={s} stale={stale} />
    if (style === "rings") return <SmallDashboard config={config} s={s} stale={stale} />
    return <SmallBars config={config} s={s} stale={stale} />
  }
  if (!large) {
    if (style === "rings") return <MediumRings config={config} s={s} stale={stale} />
    if (style === "bars") return <MediumBars config={config} s={s} stale={stale} />
    if (style === "load") return <MediumLoad config={config} s={s} stale={stale} />
    if (style !== "matrix") return <MediumCurve config={config} s={s} stale={stale} />
  }

  const conn = s.tcpCount + s.udpCount
  return (
    <VStack
      spacing={6}
      padding={{ horizontal: 14, vertical: 10 }}
      alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{
        light: {
          gradient: [
            { color: "#FFFFFF", location: 0 },
            { color: "#F5F5F7", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
        dark: {
          gradient: [
            { color: "#0A1B2E", location: 0 },
            { color: "#0E2438", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
      } as any}
    >
      <MatrixHeader config={config} s={s} stale={stale} />
      <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
        <Text font={13} fontWeight="bold" foregroundStyle="#0F7A55" monospacedDigit>
          ↗ {shortRate(s.netUpRate)}
        </Text>
        <Spacer />
        <Text
          font={10}
          fontWeight="semibold"
          foregroundStyle={C.muted}
          padding={{ horizontal: 9, vertical: 3 }}
          background={C.track}
          clipShape={{ type: "capsule" }}
        >
          Net
        </Text>
        <Spacer />
        <Text font={13} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit>
          ↙ {shortRate(s.netDownRate)}
        </Text>
      </HStack>
      <VStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <MatrixRow label="CPU" value={s.cpuPct} display={Math.round(s.cpuPct) + "%"} color="#22C55E" />
        <MatrixRow label="内存" value={memPct} display={Math.round(memPct) + "%"} color="#22C55E" />
        <MatrixRow label="磁盘" value={diskPct} display={Math.round(diskPct) + "%"} color="#22C55E" />
        <MatrixRow label="连接" value={conn} display={String(conn)} color={C.accent} />
      </VStack>
      {large ? (
        <VStack
          spacing={7}
          padding={12}
          alignment="leading"
          frame={{ maxWidth: "infinity" }}
          background={C.card}
          clipShape={{ type: "rect", cornerRadius: 18 }}
        >
          <HStack spacing={6}>
            <Text font={11} fontWeight="bold" foregroundStyle={C.text}>
              入站 {enabledInbounds.length}/{s.inbounds.length} 启用
            </Text>
            <Spacer />
            <Text font={11} foregroundStyle={C.muted} lineLimit={1}>
              {quietLine(s)}
            </Text>
          </HStack>
          {s.inbounds.map((ib) => (
            <HStack spacing={7}>
              <Text font={8} foregroundStyle={ib.enable ? C.green : C.muted}>●</Text>
              <Text font={11} fontWeight="semibold" foregroundStyle={C.text} lineLimit={1}>
                {ib.remark || ib.protocol}
              </Text>
              <Text
                font={9}
                fontWeight="bold"
                foregroundStyle={C.accent}
                padding={{ horizontal: 6, vertical: 2 }}
                background="rgba(10,132,255,0.12)"
                clipShape={{ type: "capsule" }}
              >
                {ib.protocol}:{ib.port}
              </Text>
              <Spacer />
              <Text font={11} foregroundStyle={ib.enable ? "#0F7A55" : C.muted}>
                {ib.enable ? "已启用" : "已停用"}
              </Text>
            </HStack>
          ))}
          <Text font={10} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>
            累计 ↙{shortBytes(s.netRecv)} ↗{shortBytes(s.netSent)} · 运行 {fmtUptime(s.uptimeSec)}
          </Text>
        </VStack>
      ) : null}
      <Spacer />
    </VStack>
  )
}

export function WidgetView(props: {
  config: PanelConfig
  s: PanelStatus | null
  family: string
  stale?: boolean
  style?: string
}) {
  return <WidgetBody {...props} />
}
