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
  fmtRate,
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
  text: { light: "#101828", dark: "#F4F7FC" } as any,
  muted: { light: "rgba(16,24,40,0.58)", dark: "rgba(244,247,252,0.62)" } as any,
  card: { light: "rgba(255,255,255,0.92)", dark: "rgba(44,44,46,0.92)" } as any,
  track: { light: "rgba(16,24,40,0.09)", dark: "rgba(255,255,255,0.16)" } as any,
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

const washLight = {
  gradient: [
    { color: "#DCEEFF", location: 0 },
    { color: "#EEF6FF", location: 0.55 },
    { color: "#F6EEFF", location: 1 },
  ],
  startPoint: { x: 0, y: 0 },
  endPoint: { x: 1, y: 1 },
}
const washDark = {
  gradient: [
    { color: "#0B2A4A", location: 0 },
    { color: "#12233F", location: 0.55 },
    { color: "#241A45", location: 1 },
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

function StatusCapsule({ s }: { s: PanelStatus }) {
  const running = s.xrayState === "running"
  return (
    <HStack
      spacing={4}
      padding={{ horizontal: 8, vertical: 4 }}
      background={running ? "rgba(48,209,88,0.16)" : "rgba(255,69,58,0.16)"}
      clipShape={{ type: "capsule" }}
    >
      <Text font={8} foregroundStyle={running ? C.green : C.red}>●</Text>
      <Text font={10} fontWeight="bold" foregroundStyle={running ? "#12A150" : C.red}>
        {running ? "在线" : s.xrayState}
      </Text>
      <Text font={9} foregroundStyle="rgba(120,120,128,0.35)">|</Text>
      <RefreshButton size={11} color={running ? "#12A150" : C.red} />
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
        <Text font={10} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>
          运行 {fmtUptime(s.uptimeSec)} · 负载 {s.load1.toFixed(2)}
        </Text>
      </VStack>
      <Spacer />
      <VStack spacing={3} alignment="trailing">
        <StatusCapsule s={s} />
        <Text font={9} foregroundStyle={C.muted} monospacedDigit>
          {stale ? "缓存 " : ""}{fmtClock(s.updatedAt)}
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
      padding={{ horizontal: 12, vertical: 8 }}
      frame={{ maxWidth: "infinity" }}
      background={C.card}
      clipShape={{ type: "capsule" }}
    >
      <Text font={11} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit>
        ↗ {fmtRate(s.netUpRate)}
      </Text>
      <Text font={11} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit>
        ↙ {fmtRate(s.netDownRate)}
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
        const line = Math.max(5, size * 0.085)
        const gap = line + Math.max(2, size * 0.03)
        const r0 = Math.min(sz.width, sz.height) / 2 - line / 2 - 1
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
    <VStack spacing={compact ? 5 : 8} alignment="leading">
      {rows.map((r) => (
        <HStack spacing={6}>
          <Text font={9} foregroundStyle={r.color}>●</Text>
          <Text font={compact ? 10 : 12} foregroundStyle={C.muted} lineLimit={1}>{r.label}</Text>
          <Text font={compact ? 11 : 15} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1}>
            {Math.round(r.value)}%
          </Text>
          {compact ? null : (
            <Text font={10} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>{r.detail}</Text>
          )}
        </HStack>
      ))}
    </VStack>
  )
}

function SmallDashboard({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  return (
    <VStack
      spacing={6}
      padding={11}
      alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{ light: washLight, dark: washDark } as any}
    >
      <HStack spacing={5} frame={{ maxWidth: "infinity" }}>
        <Text font={12} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
        <Spacer />
        <Text font={9} foregroundStyle={s.xrayState === "running" ? C.green : C.red}>●</Text>
        <Text font={9} foregroundStyle={C.muted} monospacedDigit>
          {stale ? "缓存 " : ""}{fmtClock(s.updatedAt)}
        </Text>
        <RefreshButton size={11} color={C.accent} />
      </HStack>
      <HStack spacing={9} frame={{ maxWidth: "infinity" }}>
        <ConcentricRings s={s} size={56} />
        <RingLegend s={s} compact />
      </HStack>
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <Text font={10} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit lineLimit={1}>↗{fmtRate(s.netUpRate)}</Text>
        <Spacer />
        <Text font={10} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit lineLimit={1}>↙{fmtRate(s.netDownRate)}</Text>
      </HStack>
    </VStack>
  )
}


function MatrixRow({ label, value, display, color }: {
  label: string
  value: number
  display: string
  color: string
}) {
  const cells = 12
  const filled = Math.round((Math.min(100, Math.max(0, value)) / 100) * cells)
  return (
    <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
      <Text font={11} fontWeight="semibold" foregroundStyle={C.text} frame={{ width: 32, alignment: "leading" }}>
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
            frame={{ maxWidth: "infinity", height: 15 }}
          />
        ))}
      </HStack>
      <Text font={11} fontWeight="bold" foregroundStyle={C.text} monospacedDigit frame={{ width: 36, alignment: "trailing" }}>
        {display}
      </Text>
    </HStack>
  )
}

function MatrixHeader({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const running = s.xrayState === "running"
  return (
    <HStack spacing={7} frame={{ maxWidth: "infinity" }}>
      <Image systemName="circle.dotted" font={{ name: "system", size: 20 }} foregroundStyle="#F06423" />
      <Text font={15} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
      <Text font={10} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>
        ◷ {fmtUptime(s.uptimeSec)}
      </Text>
      <Spacer />
      <HStack
        spacing={4}
        padding={{ horizontal: 8, vertical: 4 }}
        background={running ? "rgba(48,209,88,0.16)" : "rgba(255,69,58,0.16)"}
        clipShape={{ type: "capsule" }}
      >
        <Text font={8} foregroundStyle={running ? C.green : C.red}>●</Text>
        <Text font={10} fontWeight="bold" foregroundStyle={running ? "#12A150" : C.red}>
          {running ? "在线" : s.xrayState}
        </Text>
        <Text font={9} foregroundStyle="rgba(120,120,128,0.35)">|</Text>
        <RefreshButton size={11} color={running ? "#12A150" : C.red} />
      </HStack>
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
    <VStack
      spacing={7}
      padding={12}
      alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{
        light: {
          gradient: [
            { color: "#FFFFFF", location: 0 },
            { color: "#FFF7F0", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
        dark: {
          gradient: [
            { color: "#1F1F22", location: 0 },
            { color: "#121214", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
      } as any}
    >
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <Image systemName="circle.dotted" font={{ name: "system", size: 15 }} foregroundStyle="#F06423" />
        <Text font={12} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
        <Spacer />
        <HStack spacing={5} padding={{ horizontal: 7, vertical: 3 }} background="rgba(48,209,88,0.14)" clipShape={{ type: "capsule" }}>
          <Text font={8} foregroundStyle={s.xrayState === "running" ? C.green : C.red}>●</Text>
          <RefreshButton size={10} color="#12A150" />
        </HStack>
      </HStack>
      <VStack spacing={8} frame={{ maxWidth: "infinity" }}>
        {rows.map((r) => (
          <HStack spacing={7} frame={{ maxWidth: "infinity" }}>
            <Text font={10} foregroundStyle={C.text} frame={{ width: 28, alignment: "leading" }}>{r.label}</Text>
            <Bar value={r.value} color={r.color} height={5} />
            <Text font={10} fontWeight="bold" foregroundStyle={C.text} monospacedDigit frame={{ width: 32, alignment: "trailing" }}>
              {Math.round(r.value)}%
            </Text>
          </HStack>
        ))}
      </VStack>
      <RoundedRectangle fill={C.track} cornerRadius={1} frame={{ maxWidth: "infinity", height: 1 }} />
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <Text font={10} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit>↗ {fmtRate(s.netUpRate)}</Text>
        <Spacer />
        <Text font={10} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit>↙ {fmtRate(s.netDownRate)}</Text>
      </HStack>
      <Text font={8} foregroundStyle={C.muted} monospacedDigit>
        {stale ? "缓存 " : ""}{fmtClock(s.updatedAt)} · 连接 {s.tcpCount + s.udpCount}
      </Text>
    </VStack>
  )
}

function LoadTile({ label, value, bg, fg }: { label: string; value: number; bg: string; fg: string }) {
  return (
    <VStack
      spacing={2}
      padding={{ vertical: 8, horizontal: 4 }}
      frame={{ maxWidth: "infinity" }}
      background={bg}
      clipShape={{ type: "rect", cornerRadius: 14 }}
    >
      <Text font={12} fontWeight="bold" foregroundStyle={fg}>{label}</Text>
      <Text font={14} fontWeight="bold" foregroundStyle={C.text} monospacedDigit>
        {value.toFixed(2)}
      </Text>
    </VStack>
  )
}

function LoadSmall({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const running = s.xrayState === "running"
  return (
    <ZStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{
        light: {
          gradient: [
            { color: "#FFFFFF", location: 0 },
            { color: "#FFF6EE", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
        dark: {
          gradient: [
            { color: "#1F1F22", location: 0 },
            { color: "#17130F", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
      } as any}
    >
      <VStack spacing={6} padding={11} alignment="leading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <HStack spacing={5} frame={{ maxWidth: "infinity" }}>
          <Image systemName="circle.dotted" font={{ name: "system", size: 14 }} foregroundStyle="#F06423" />
          <Text font={12} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
          <Spacer />
          <HStack spacing={5} padding={{ horizontal: 7, vertical: 3 }} background="rgba(48,209,88,0.14)" clipShape={{ type: "capsule" }}>
          <Text font={8} foregroundStyle={running ? C.green : C.red}>●</Text>
          <RefreshButton size={10} color="#12A150" />
        </HStack>
        </HStack>
        <Spacer />
        <HStack frame={{ maxWidth: "infinity" }}>
          <Spacer />
          <Text font={10} foregroundStyle={C.muted}>平均负载</Text>
          <Spacer />
        </HStack>
        <HStack spacing={7}>
          <LoadTile label="1m" value={s.load1} bg="rgba(48,209,88,0.16)" fg="#12A150" />
          <LoadTile label="5m" value={s.load5} bg="rgba(10,132,255,0.14)" fg="#0A84FF" />
          <LoadTile label="15m" value={s.load15} bg="rgba(125,92,214,0.16)" fg="#7D5CD6" />
        </HStack>
        <HStack frame={{ maxWidth: "infinity" }}>
          <Text font={9} foregroundStyle={C.muted} monospacedDigit>
            CPU {Math.round(s.cpuPct)}% · 内存 {Math.round(pct(s.memUsed, s.memTotal))}%
          </Text>
          <Spacer />
          <Text font={9} foregroundStyle={C.muted} monospacedDigit>
            {stale ? "缓存 " : ""}{fmtClock(s.updatedAt)}
          </Text>
        </HStack>
      </VStack>
    </ZStack>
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
        padding={11}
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
            // gridlines at 25/50/75%
            ctx.strokeStyle = "rgba(140,150,170,0.22)"
            ctx.lineWidth = 1
            ;[0.25, 0.5, 0.75].forEach((f) => {
              const y = padT + (h - padT - padB) * (1 - f)
              ctx.beginPath()
              ctx.moveTo(0, y)
              ctx.lineTo(w, y)
              ctx.stroke()
            })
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
    <VStack
      spacing={6}
      padding={{ top: 10, bottom: 9, leading: 13, trailing: 13 }}
      alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{
        light: {
          gradient: [
            { color: "#FFFFFF", location: 0 },
            { color: "#FFF7F0", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
        dark: {
          gradient: [
            { color: "#1F1F22", location: 0 },
            { color: "#121214", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
      } as any}
    >
      <MatrixHeader config={config} s={s} stale={stale} />
      <HStack spacing={10} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <VStack spacing={5} frame={{ width: 100, alignment: "leading" }}>
          {chips.map((ch) => (
            <HStack
              spacing={6}
              padding={{ horizontal: 7, vertical: 5 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={C.card}
              clipShape={{ type: "capsule" }}
            >
              <Text font={8} foregroundStyle={ch.color}>●</Text>
              <Text font={10} foregroundStyle={C.muted} lineLimit={1}>{ch.label}</Text>
              <Spacer />
              <Text font={11} fontWeight="bold" foregroundStyle={C.text} monospacedDigit lineLimit={1}>{ch.value}</Text>
            </HStack>
          ))}
          <Text font={9} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit>
            ↗ {fmtRate(s.netUpRate)}
          </Text>
          <Text font={9} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit lineLimit={1}>
            ↙ {fmtRate(s.netDownRate)}
          </Text>
          <Text font={9} foregroundStyle={C.muted} monospacedDigit lineLimit={1}>
            连接 {s.tcpCount + s.udpCount}
          </Text>
        </VStack>
        <VStack spacing={2} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <HStack spacing={8}>
            <Text font={9} fontWeight="bold" foregroundStyle={C.muted}>{span}占用曲线</Text>
            <Spacer />
            <Text font={8} foregroundStyle={C.muted} monospacedDigit>
              {stale ? "缓存 " : ""}{fmtClock(s.updatedAt)}
            </Text>
          </HStack>
          <TrendChart s={s} />
        </VStack>
      </HStack>
    </VStack>
  )
}


const bgDyn = {
  light: {
    gradient: [
      { color: "#FFFFFF", location: 0 },
      { color: "#FFF7F0", location: 1 },
    ],
    startPoint: { x: 0.5, y: 0 },
    endPoint: { x: 0.5, y: 1 },
  },
  dark: {
    gradient: [
      { color: "#1F1F22", location: 0 },
      { color: "#121214", location: 1 },
    ],
    startPoint: { x: 0.5, y: 0 },
    endPoint: { x: 0.5, y: 1 },
  },
} as any

function SmallCurve({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  return (
    <VStack spacing={5} padding={12} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <HStack spacing={5} frame={{ maxWidth: "infinity" }}>
        <Image systemName="circle.dotted" font={{ name: "system", size: 14 }} foregroundStyle="#F06423" />
        <Text font={12} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
        <Spacer />
        <Text font={8} foregroundStyle={C.muted} monospacedDigit>{fmtClock(s.updatedAt)}</Text>
        <RefreshButton size={11} color={C.accent} />
      </HStack>
      <TrendChart s={s} />
      <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
        <Text font={8} fontWeight="bold" foregroundStyle="#22C55E" monospacedDigit lineLimit={1}>CPU {Math.round(s.cpuPct)}%</Text>
        <Spacer />
        <Text font={8} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit lineLimit={1}>内存 {Math.round(memPct)}%</Text>
        <Spacer />
        <Text font={8} fontWeight="bold" foregroundStyle={C.purple} monospacedDigit lineLimit={1}>磁盘 {Math.round(diskPct)}%</Text>
      </HStack>
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <Text font={9} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit>↗ {fmtRate(s.netUpRate)}</Text>
        <Spacer />
        <Text font={9} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit>↙ {fmtRate(s.netDownRate)}</Text>
      </HStack>
    </VStack>
  )
}

function SmallMatrix({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  const memPct = pct(s.memUsed, s.memTotal)
  const diskPct = pct(s.diskUsed, s.diskTotal)
  const conn = s.tcpCount + s.udpCount
  return (
    <VStack spacing={7} padding={12} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <HStack spacing={5} frame={{ maxWidth: "infinity" }}>
        <Image systemName="circle.dotted" font={{ name: "system", size: 14 }} foregroundStyle="#F06423" />
        <Text font={12} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{config.name}</Text>
        <Spacer />
        <HStack spacing={5} padding={{ horizontal: 7, vertical: 3 }} background="rgba(48,209,88,0.14)" clipShape={{ type: "capsule" }}>
          <Text font={8} foregroundStyle={s.xrayState === "running" ? C.green : C.red}>●</Text>
          <RefreshButton size={10} color="#12A150" />
        </HStack>
      </HStack>
      <VStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <MatrixRow label="CPU" value={s.cpuPct} display={Math.round(s.cpuPct) + "%"} color="#22C55E" />
        <MatrixRow label="内存" value={memPct} display={Math.round(memPct) + "%"} color="#22C55E" />
        <MatrixRow label="磁盘" value={diskPct} display={Math.round(diskPct) + "%"} color="#22C55E" />
        <MatrixRow label="连接" value={conn} display={String(conn)} color="#F06423" />
      </VStack>
      <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
        <Text font={9} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit>↗ {fmtRate(s.netUpRate)}</Text>
        <Spacer />
        <Text font={9} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit>↙ {fmtRate(s.netDownRate)}</Text>
      </HStack>
    </VStack>
  )
}

function MediumRings({ config, s, stale }: { config: PanelConfig; s: PanelStatus; stale?: boolean }) {
  return (
    <VStack spacing={8} padding={14} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{ light: washLight, dark: washDark } as any}>
      <Header config={config} s={s} stale={stale} />
      <HStack spacing={16} frame={{ maxWidth: "infinity" }}>
        <ConcentricRings s={s} size={92} />
        <RingLegend s={s} />
        <Spacer />
        <VStack spacing={5} alignment="trailing">
          <Text font={12} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit lineLimit={1}>
            ↗ {fmtRate(s.netUpRate)}
          </Text>
          <Text font={12} fontWeight="bold" foregroundStyle={C.accent} monospacedDigit lineLimit={1}>
            ↙ {fmtRate(s.netDownRate)}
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
    <VStack spacing={8} padding={14} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <MatrixHeader config={config} s={s} stale={stale} />
      <VStack spacing={8} frame={{ maxWidth: "infinity" }}>
        {rows.map((r) => (
          <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
            <Text font={11} fontWeight="semibold" foregroundStyle={C.text} frame={{ width: 32, alignment: "leading" }}>{r.label}</Text>
            <Bar value={r.value} color={r.color} height={7} />
            <Text font={11} fontWeight="bold" foregroundStyle={C.text} monospacedDigit frame={{ width: 38, alignment: "trailing" }}>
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
    <VStack spacing={9} padding={14} alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={bgDyn}>
      <MatrixHeader config={config} s={s} stale={stale} />
      <HStack spacing={8}>
        <LoadTile label="1分钟" value={s.load1} bg="rgba(48,209,88,0.16)" fg="#12A150" />
        <LoadTile label="5分钟" value={s.load5} bg="rgba(10,132,255,0.14)" fg="#0A84FF" />
        <LoadTile label="15分钟" value={s.load15} bg="rgba(125,92,214,0.16)" fg="#7D5CD6" />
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
      spacing={9}
      padding={14}
      alignment="leading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{
        light: {
          gradient: [
            { color: "#FFFFFF", location: 0 },
            { color: "#FFF7F0", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
        dark: {
          gradient: [
            { color: "#1F1F22", location: 0 },
            { color: "#121214", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        },
      } as any}
    >
      <MatrixHeader config={config} s={s} stale={stale} />
      <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
        <Text font={13} fontWeight="bold" foregroundStyle="#12A150" monospacedDigit>
          ↗ {fmtRate(s.netUpRate)}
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
          ↙ {fmtRate(s.netDownRate)}
        </Text>
      </HStack>
      <VStack spacing={7} frame={{ maxWidth: "infinity" }}>
        <MatrixRow label="CPU" value={s.cpuPct} display={Math.round(s.cpuPct) + "%"} color="#22C55E" />
        <MatrixRow label="内存" value={memPct} display={Math.round(memPct) + "%"} color="#22C55E" />
        <MatrixRow label="磁盘" value={diskPct} display={Math.round(diskPct) + "%"} color="#22C55E" />
        <MatrixRow label="连接" value={conn} display={String(conn)} color="#F06423" />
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
            <Text font={10} foregroundStyle={C.muted} monospacedDigit>
              累计 ↙{shortBytes(s.netRecv)} ↗{shortBytes(s.netSent)}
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
              <Text font={10} foregroundStyle={C.muted} monospacedDigit>
                ↙{shortBytes(ib.down)} ↗{shortBytes(ib.up)}
              </Text>
            </HStack>
          ))}
          <Text font={10} foregroundStyle={C.muted}>
            面板 v{s.panelVersion} · Xray {s.xrayVersion} · 负载 {s.load1.toFixed(2)}
            {s.publicIp ? " · " + s.publicIp : ""}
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
