/**
 * lib/views.tsx —— 界面层
 *
 * 两个尺寸（没有大号）：
 *  - FitnessWidget     中号（systemMedium），对齐参考设计图：
 *      左上同心圆环 + 标题、右上三个圆形快捷按钮、左侧三行指标胶囊、
 *      右侧带渐变填充的平滑折线图、底部红色时间轴。
 *  - FitnessSmallWidget 小号（systemSmall）：同一套视觉语言的竖版紧凑版。
 *
 * 图形全部由 Canvas 绘制，文字使用 SwiftUI 文本视图（可加粗、可随尺寸缩放）。
 * 注意：Scripting 的 Canvas 在 scale/translate 变换下会丢失文字，
 * 所以 Canvas 内部不使用任何 transform，坐标一律手动乘以缩放系数。
 */

import { Canvas, GeometryReader, HStack, Spacer, Text, VStack, ZStack } from "scripting"

import type { DataSource, FitnessData } from "./core"
import { axisLabels, formatDistance, formatInt } from "./core"

/* ------------------------------------------------------------------ *
 * 主题
 * ------------------------------------------------------------------ */

const COLORS: Record<string, any> = {
  background: "#161618",
  title: "#FFFFFF",
  subtitle: "#FF3B4D",
  trend: "#B6FF00", // 折线 / 数值高亮
  axis: "#E8382C", // 时间轴
  step: "#FF2D55",
  distance: "#C6FF00",
  flights: "#00E2C7",
  chip: "rgba(255,255,255,0.07)",
  chipBorder: "rgba(255,255,255,0.06)",
  muted: "rgba(255,255,255,0.85)",
  track: "rgba(255,255,255,0.22)",
}

type IconKind = "right" | "double" | "up"

type MetricConfig = {
  icon: IconKind
  label: string
  color: any
  value: string
  unit: string
}

/* ------------------------------------------------------------------ *
 * 绘图工具
 * ------------------------------------------------------------------ */

/** 圆角矩形路径（Canvas 没有 roundRect，需要自己拼） */
function roundedRectPath(ctx: any, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.arc(x + w - radius, y + radius, radius, -Math.PI / 2, 0)
  ctx.lineTo(x + w, y + h - radius)
  ctx.arc(x + w - radius, y + h - radius, radius, 0, Math.PI / 2)
  ctx.lineTo(x + radius, y + h)
  ctx.arc(x + radius, y + h - radius, radius, Math.PI / 2, Math.PI)
  ctx.lineTo(x, y + radius)
  ctx.arc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5)
  ctx.closePath()
}

/** 居中绘制文字（Canvas 支持 textAlign / textBaseline 锚点） */
function drawCenteredText(
  ctx: any,
  text: string,
  centerX: number,
  y: number,
): void {
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(text, centerX, y)
}

/* ------------------------------------------------------------------ *
 * 顶部：同心圆环 + 标题 + 操作按钮
 * ------------------------------------------------------------------ */

function drawActivityRings(ctx: any, size: any, ox = 0, oy = 0): void {
  const cx = ox + size.width / 2
  const cy = oy + size.height / 2
  const base = Math.min(size.width, size.height) / 2

  // 三层圆环，每层的起点角度略有差异，形成错落的亮点
  const rings = [
    { r: base * 0.92, color: "rgba(190, 40, 32, 0.65)", angle: -Math.PI * 0.96, dot: "#FF3B30" },
    { r: base * 0.68, color: "rgba(150, 190, 0, 0.65)", angle: -Math.PI * 0.76, dot: "#C6FF00" },
    { r: base * 0.44, color: "rgba(0, 130, 160, 0.8)", angle: -Math.PI * 0.56, dot: "#00D8E8" },
  ]

  ctx.lineCap = "round"

  rings.forEach((ring) => {
    ctx.beginPath()
    ctx.lineWidth = Math.max(1.5, base * 0.18)
    ctx.strokeStyle = ring.color
    // 上方留一个缺口，模拟活动圆环的起点
    ctx.arc(cx, cy, ring.r, ring.angle, ring.angle + Math.PI * 2 * 0.88)
    ctx.stroke()

    // 缺口起点上的高亮点
    ctx.beginPath()
    ctx.fillStyle = ring.dot
    ctx.arc(cx + Math.cos(ring.angle) * ring.r, cy + Math.sin(ring.angle) * ring.r, Math.max(1.6, base * 0.13), 0, Math.PI * 2)
    ctx.fill()
  })
}

/** 指标行底部的圆角胶囊 */
function drawChip(ctx: any, size: any): void {
  roundedRectPath(ctx, 0, 0, size.width, size.height, size.height / 2)
  ctx.fillStyle = COLORS.chip
  ctx.fill()
}

/** 指标图标：彩色圆底 + 白色描边符号 */
function drawMetricIcon(ctx: any, size: any, kind: IconKind, color: string, ox = 0, oy = 0): void {
  const cx = ox + size.width / 2
  const cy = oy + size.height / 2
  const r = Math.min(size.width, size.height) / 2

  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()

  const s = r * 0.52 // 符号半长
  ctx.strokeStyle = "#FFFFFF"
  ctx.lineWidth = Math.max(1.4, r * 0.16)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  if (kind === "right") {
    ctx.beginPath()
    ctx.moveTo(cx - s, cy)
    ctx.lineTo(cx + s * 0.85, cy)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx + s * 0.1, cy - s * 0.72)
    ctx.lineTo(cx + s * 0.85, cy)
    ctx.lineTo(cx + s * 0.1, cy + s * 0.72)
    ctx.stroke()
  } else if (kind === "double") {
    ctx.beginPath()
    ctx.moveTo(cx - s, cy - s * 0.42)
    ctx.lineTo(cx + s * 0.45, cy - s * 0.42)
    ctx.moveTo(cx - s, cy + s * 0.42)
    ctx.lineTo(cx + s * 0.35, cy + s * 0.42)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx + s * 0.1, cy - s * 0.9)
    ctx.lineTo(cx + s * 0.85, cy)
    ctx.lineTo(cx + s * 0.1, cy + s * 0.9)
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.moveTo(cx, cy + s * 0.9)
    ctx.lineTo(cx, cy - s * 0.8)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.75, cy - s * 0.1)
    ctx.lineTo(cx, cy - s * 0.85)
    ctx.lineTo(cx + s * 0.75, cy - s * 0.1)
    ctx.stroke()
  }
}

/** 右上角三个快捷按钮 */
function drawActionButton(ctx: any, size: any, kind: "arrow" | "run" | "flame", color: string): void {
  const cx = size.width / 2
  const cy = size.height / 2
  const r = Math.min(size.width, size.height) / 2

  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()

  const s = r * 0.5
  ctx.strokeStyle = "#FFFFFF"
  ctx.fillStyle = "#FFFFFF"
  ctx.lineWidth = Math.max(1.2, r * 0.15)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  if (kind === "arrow") {
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.7, cy + s * 0.6)
    ctx.lineTo(cx + s * 0.65, cy - s * 0.7)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.05, cy - s * 0.7)
    ctx.lineTo(cx + s * 0.65, cy - s * 0.7)
    ctx.lineTo(cx + s * 0.65, cy - s * 0.05)
    ctx.stroke()
  } else if (kind === "run") {
    // 头
    ctx.beginPath()
    ctx.arc(cx + s * 0.3, cy - s * 0.78, s * 0.24, 0, Math.PI * 2)
    ctx.fill()
    // 躯干（略前倾）+ 前臂 + 双腿
    ctx.beginPath()
    ctx.moveTo(cx + s * 0.12, cy - s * 0.46)
    ctx.lineTo(cx - s * 0.16, cy + s * 0.02)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx + s * 0.12, cy - s * 0.4)
    ctx.lineTo(cx + s * 0.5, cy - s * 0.12)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.16, cy + s * 0.02)
    ctx.lineTo(cx - s * 0.5, cy + s * 0.78)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.16, cy + s * 0.02)
    ctx.lineTo(cx + s * 0.3, cy + s * 0.38)
    ctx.lineTo(cx + s * 0.52, cy + s * 0.82)
    ctx.stroke()
  } else {
    // 火焰：双尖连贯轮廓 + 镂空内焰
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.34, cy - s * 0.5)
    ctx.bezierCurveTo(cx - s * 0.36, cy - s * 0.72, cx - s * 0.26, cy - s * 0.92, cx - s * 0.12, cy - s)
    ctx.bezierCurveTo(cx - s * 0.1, cy - s * 0.8, cx + s * 0.02, cy - s * 0.66, cx + s * 0.08, cy - s * 0.58)
    ctx.bezierCurveTo(cx + s * 0.16, cy - s * 0.74, cx + s * 0.34, cy - s * 0.86, cx + s * 0.44, cy - s * 0.94)
    ctx.bezierCurveTo(cx + s * 0.68, cy - s * 0.56, cx + s * 0.8, cy - s * 0.1, cx + s * 0.72, cy + s * 0.38)
    ctx.bezierCurveTo(cx + s * 0.66, cy + s * 0.78, cx + s * 0.28, cy + s * 0.96, cx - s * 0.04, cy + s * 0.94)
    ctx.bezierCurveTo(cx - s * 0.44, cy + s * 0.92, cx - s * 0.74, cy + s * 0.66, cx - s * 0.66, cy + s * 0.24)
    ctx.bezierCurveTo(cx - s * 0.62, cy - s * 0.06, cx - s * 0.5, cy - s * 0.32, cx - s * 0.34, cy - s * 0.5)
    ctx.closePath()
    ctx.fill()

    // 内焰：挖空，形成 SF Symbols flame.fill 的镂空观感
    ctx.save()
    ctx.globalCompositeOperation = "destination-out"
    ctx.beginPath()
    ctx.moveTo(cx + s * 0.04, cy + s * 0.08)
    ctx.bezierCurveTo(cx + s * 0.32, cy + s * 0.3, cx + s * 0.32, cy + s * 0.6, cx + s * 0.04, cy + s * 0.8)
    ctx.bezierCurveTo(cx - s * 0.3, cy + s * 0.64, cx - s * 0.32, cy + s * 0.34, cx + s * 0.04, cy + s * 0.08)
    ctx.closePath()
    ctx.fillStyle = "#000000"
    ctx.fill()
    ctx.restore()
  }
}

/* ------------------------------------------------------------------ *
 * 折线图
 * ------------------------------------------------------------------ */

type Point = { x: number; y: number; value: number }

function buildPoints(values: number[], width: number, height: number): Point[] {
  const left = width * 0.06
  const right = width * 0.94
  const top = height * 0.3
  const bottom = height * 0.92

  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min

  return values.map((value, index) => {
    const x = values.length <= 1 ? (left + right) / 2 : left + (index * (right - left)) / (values.length - 1)
    const ratio = span > 0 ? (value - min) / span : 0.5
    return { x, y: bottom - ratio * (bottom - top), value }
  })
}

/** Catmull-Rom 转三次贝塞尔，得到平滑曲线 */
function traceSmoothPath(ctx: any, points: Point[]): void {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  const tension = 0.85

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2

    const c1x = p1.x + ((p2.x - p0.x) / 6) * tension
    const c1y = p1.y + ((p2.y - p0.y) / 6) * tension
    const c2x = p2.x - ((p3.x - p1.x) / 6) * tension
    const c2y = p2.y - ((p3.y - p1.y) / 6) * tension

    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2.x, p2.y)
  }
}

function drawTrend(ctx: any, size: any, data: FitnessData): void {
  const values = data.days.map((day) => day.steps)
  if (!values.length) return

  const width = size.width
  const height = size.height
  const points = buildPoints(values, width, height)
  const dotRadius = Math.max(2.2, height * 0.055)
  const labelSize = Math.max(7, height * 0.16)

  /* 1. 曲线下方的红色渐变填充 */
  const gradient = ctx.createLinearGradient(0, height * 0.2, 0, height)
  gradient.addColorStop(0, "rgba(255, 104, 58, 0.92)")
  gradient.addColorStop(0.4, "rgba(214, 36, 28, 0.62)")
  gradient.addColorStop(1, "rgba(120, 0, 0, 0.06)")

  ctx.save()
  traceSmoothPath(ctx, points)
  ctx.lineTo(points[points.length - 1].x, height)
  ctx.lineTo(points[0].x, height)
  ctx.closePath()
  ctx.fillStyle = gradient
  ctx.fill()
  ctx.restore()

  /* 2. 折线 */
  ctx.save()
  traceSmoothPath(ctx, points)
  ctx.strokeStyle = COLORS.trend
  ctx.lineWidth = Math.max(1.4, height * 0.033)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.stroke()
  ctx.restore()

  /* 3. 数据点 */
  points.forEach((point) => {
    ctx.beginPath()
    ctx.arc(point.x, point.y, dotRadius, 0, Math.PI * 2)
    ctx.fillStyle = COLORS.trend
    ctx.fill()
    ctx.lineWidth = Math.max(1, dotRadius * 0.42)
    ctx.strokeStyle = COLORS.background
    ctx.stroke()
  })

  /* 4. 数值标签 */
  ctx.font = labelSize
  ctx.fillStyle = "#FFFFFF"

  points.forEach((point) => {
    const text = formatInt(point.value)
    const metrics = ctx.measureText(text)
    const textWidth = metrics?.width ?? text.length * labelSize * 0.6

    let x = point.x
    if (x - textWidth / 2 < 0) x = textWidth / 2
    if (x + textWidth / 2 > width) x = width - textWidth / 2

    let y = point.y - dotRadius - labelSize * 0.75
    if (y < labelSize * 0.6) y = point.y + dotRadius + labelSize * 0.85

    drawCenteredText(ctx, text, x, y)
  })
}

/* ------------------------------------------------------------------ *
 * 时间轴
 * ------------------------------------------------------------------ */

function drawAxis(ctx: any, size: any, count: number): void {
  if (count <= 0) return
  const width = size.width
  const cy = size.height / 2
  const left = width * 0.06
  const right = width * 0.94
  const radius = Math.max(2.2, Math.min(width, size.height) * 0.24)

  ctx.beginPath()
  ctx.moveTo(left, cy)
  ctx.lineTo(right, cy)
  ctx.strokeStyle = COLORS.axis
  ctx.lineWidth = Math.max(1.4, size.height * 0.2)
  ctx.lineCap = "round"
  ctx.stroke()

  for (let i = 0; i < count; i++) {
    const x = count <= 1 ? (left + right) / 2 : left + (i * (right - left)) / (count - 1)
    ctx.beginPath()
    ctx.arc(x, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = "rgba(255,255,255,0.30)"
    ctx.fill()
    ctx.lineWidth = Math.max(0.8, radius * 0.16)
    ctx.strokeStyle = "rgba(0,0,0,0.35)"
    ctx.stroke()
  }
}

/* ------------------------------------------------------------------ *
 * 小号：迷你趋势图（无数值标签，保留渐变填充 + 折线 + 数据点）
 * ------------------------------------------------------------------ */

function drawMiniTrend(ctx: any, size: any, data: FitnessData, ox = 0, oy = 0): void {
  const values = data.days.map((day) => day.steps)
  if (!values.length) return

  const width = size.width
  const height = size.height
  const points = buildPoints(values, width, height).map((p) => ({ x: p.x + ox, y: p.y + oy, value: p.value }))
  const dotRadius = Math.max(1.5, height * 0.055)

  const gradient = ctx.createLinearGradient(0, oy + height * 0.2, 0, oy + height)
  gradient.addColorStop(0, "rgba(255, 104, 58, 0.92)")
  gradient.addColorStop(0.4, "rgba(214, 36, 28, 0.62)")
  gradient.addColorStop(1, "rgba(120, 0, 0, 0.06)")

  ctx.save()
  traceSmoothPath(ctx, points)
  ctx.lineTo(points[points.length - 1].x, oy + height)
  ctx.lineTo(points[0].x, oy + height)
  ctx.closePath()
  ctx.fillStyle = gradient
  ctx.fill()
  ctx.restore()

  ctx.save()
  traceSmoothPath(ctx, points)
  ctx.strokeStyle = COLORS.trend
  ctx.lineWidth = Math.max(1.2, height * 0.045)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.stroke()
  ctx.restore()

  points.forEach((point, index) => {
    const isToday = index === points.length - 1
    const r = isToday ? dotRadius * 1.35 : dotRadius
    ctx.beginPath()
    ctx.arc(point.x, point.y, r, 0, Math.PI * 2)
    ctx.fillStyle = COLORS.trend
    ctx.fill()
    ctx.lineWidth = Math.max(0.8, r * 0.42)
    ctx.strokeStyle = COLORS.background
    ctx.stroke()
  })
}

/* ------------------------------------------------------------------ *
 * 中号子组件
 * ------------------------------------------------------------------ */

function MetricRow(props: { icon: IconKind; label: string; color: any; value: string; unit: string; scale: number }) {
  const scale = props.scale
  const chipWidth = 104 * scale
  // 高度预算：标签 8pt(行高约 10) + 数值 15pt(行高约 18) = 28，留 30 防止被裁
  const chipHeight = 30 * scale

  return (
    <ZStack alignment={"leading"} frame={{ width: chipWidth, height: chipHeight }}>
      <Canvas
        opaque={false}
        frame={{ width: chipWidth, height: chipHeight }}
        draw={(ctx, size) => drawChip(ctx, size)}
      />
      <HStack spacing={4 * scale} alignment={"center"} padding={{ leading: 1 * scale }}>
        <Canvas
          opaque={false}
          frame={{ width: 24 * scale, height: 24 * scale }}
          draw={(ctx, size) => drawMetricIcon(ctx, size, props.icon, props.color)}
        />
        <VStack spacing={0} alignment={"leading"}>
          <Text font={8 * scale} bold foregroundStyle={props.color} lineLimit={1}>
            {props.label}
          </Text>
          <HStack spacing={1.5 * scale} alignment={"lastTextBaseline"}>
            <Text font={15 * scale} bold foregroundStyle={COLORS.title} lineLimit={1}>
              {props.value}
            </Text>
            <Text font={8 * scale} foregroundStyle={COLORS.muted} lineLimit={1}>
              {props.unit}
            </Text>
          </HStack>
        </VStack>
      </HStack>
    </ZStack>
  )
}

function TrendChart(props: { width: number; height: number; data: FitnessData }) {
  return (
    <Canvas
      opaque={false}
      frame={{ width: props.width, height: props.height }}
      draw={(ctx, size) => drawTrend(ctx, size, props.data)}
    />
  )
}

function TimeAxis(props: { width: number; height: number; data: FitnessData; scale: number }) {
  const labels = axisLabels(props.data.days)
  const lineHeight = props.height * 0.52
  return (
    <VStack spacing={1 * props.scale}>
      <Canvas
        opaque={false}
        frame={{ width: props.width, height: lineHeight }}
        draw={(ctx, size) => drawAxis(ctx, size, labels.length)}
      />
      <HStack spacing={0}>
        {labels.map((label) => (
          <Text
            key={label}
            frame={{ width: props.width / labels.length, alignment: "center" }}
            font={7.5 * props.scale}
            bold
            foregroundStyle={COLORS.title}
          >
            {label}
          </Text>
        ))}
      </HStack>
    </VStack>
  )
}

function ActionButtons(props: { scale: number }) {
  const scale = props.scale
  const size = 22 * scale
  const buttons: { kind: "arrow" | "run" | "flame"; color: string }[] = [
    { kind: "arrow", color: "#0E6B60" },
    { kind: "run", color: "#7A1622" },
    { kind: "flame", color: "#4C5310" },
  ]

  return (
    <HStack spacing={5 * scale}>
      {buttons.map((button) => (
        <Canvas
          key={button.kind}
          opaque={false}
          frame={{ width: size, height: size }}
          draw={(ctx, canvasSize) => drawActionButton(ctx, canvasSize, button.kind, button.color)}
        />
      ))}
    </HStack>
  )
}

/* ------------------------------------------------------------------ *
 * 根组件：中号（参考设计图 1100 x 546）
 * ------------------------------------------------------------------ */

/** 参考设计稿比例：1100 x 546 */
const DESIGN_WIDTH = 338
const DESIGN_HEIGHT = 158

export function FitnessWidget(props: { data: FitnessData; source?: DataSource }) {
  const data = props.data
  const today = data.days[data.days.length - 1]
  const distance = formatDistance(today?.distance ?? 0)

  const metrics: MetricConfig[] = [
    { icon: "right", label: "今日步数", color: COLORS.step, value: formatInt(today?.steps ?? 0), unit: "步" },
    { icon: "double", label: "步行距离", color: COLORS.distance, value: distance.value, unit: distance.unit },
    { icon: "up", label: "已爬楼层", color: COLORS.flights, value: formatInt(today?.flights ?? 0), unit: "层级" },
  ]

  return (
    <GeometryReader>
      {(proxy) => {
        const width = proxy.size.width
        const height = proxy.size.height
        const scale = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT)

        return (
          <VStack
            spacing={4 * scale}
            frame={{ width: width, height: height, alignment: "center" }}
            widgetBackground={COLORS.background}
            padding={{
              top: 6 * scale,
              bottom: 5 * scale,
              leading: 12 * scale,
              trailing: 12 * scale,
            }}
          >
            {/* 顶部：圆环 + 标题 + 快捷按钮 */}
            <HStack spacing={7 * scale} alignment={"center"} frame={{ height: 40 * scale }}>
              <Canvas
                opaque={false}
                frame={{ width: 36 * scale, height: 36 * scale }}
                draw={(ctx, size) => drawActivityRings(ctx, size)}
              />
              <VStack spacing={0} alignment={"leading"}>
                <Text font={14 * scale} bold foregroundStyle={COLORS.title} lineLimit={1}>
                  健身
                </Text>
                <Text font={9.5 * scale} bold foregroundStyle={COLORS.subtitle} lineLimit={1}>
                  近一周趋势
                </Text>
              </VStack>
              <Spacer />
              <ActionButtons scale={scale} />
            </HStack>

            {/* 主体：左侧指标 + 右侧折线图 */}
            <HStack spacing={8 * scale} alignment={"center"} frame={{ height: 94 * scale }}>
              <VStack spacing={2 * scale} frame={{ width: 104 * scale, alignment: "leading" }}>
                {metrics.map((metric) => (
                  <MetricRow
                    key={metric.label}
                    icon={metric.icon}
                    label={metric.label}
                    color={metric.color}
                    value={metric.value}
                    unit={metric.unit}
                    scale={scale}
                  />
                ))}
              </VStack>

              <GeometryReader>
                {(chartProxy) => {
                  const chartWidth = chartProxy.size.width
                  const chartHeight = chartProxy.size.height
                  const axisHeight = 26 * scale

                  return (
                    <VStack spacing={2 * scale}>
                      <TrendChart width={chartWidth} height={chartHeight - axisHeight} data={data} />
                      <TimeAxis width={chartWidth} height={axisHeight} data={data} scale={scale} />
                    </VStack>
                  )
                }}
              </GeometryReader>
            </HStack>
          </VStack>
        )
      }}
    </GeometryReader>
  )
}

/* ------------------------------------------------------------------ *
 * 小号组件：整块 Canvas 精确绘制
 * 设计基准 155 x 155，随实际尺寸等比缩放
 * ------------------------------------------------------------------ */

const SMALL_DESIGN = 155

/**
 * 小号组件：整块 Canvas 精确绘制。
 * 坑：Scripting 的 Canvas 在 scale/translate 变换下会丢失文字，
 * 所以所有坐标 / 字号显式乘以缩放系数 s，不用任何 transform。
 */
function drawSmallWidget(ctx: any, size: any, data: FitnessData): void {
  const s = Math.min(size.width, size.height) / SMALL_DESIGN
  const today = data.days[data.days.length - 1]
  const distance = formatDistance(today?.distance ?? 0)
  const stepsText = formatInt(today?.steps ?? 0)

  const text = (
    str: string,
    x: number,
    y: number,
    font: number,
    color: string,
    align: "left" | "center" = "left",
    baseline: "top" | "middle" | "alphabetic" = "top",
  ) => {
    ctx.font = Math.max(1, font * s)
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.textBaseline = baseline
    ctx.fillText(str, x * s, y * s)
  }

  /* 顶部：圆环 + 标题 */
  drawActivityRings(ctx, { width: 22 * s, height: 22 * s }, 12 * s, 8 * s)
  text("健身", 40, 7, 12, COLORS.title)
  text("今日概览", 40, 23, 7.5, COLORS.subtitle)

  /* 今日步数：主数值（字号随位数自适应） */
  text("今日步数", 12, 39, 8.5, COLORS.step)
  const heroFont = Math.min(26, 112 / (0.62 * Math.max(1, stepsText.length)))
  const heroY = 51
  text(stepsText, 12, heroY, heroFont, COLORS.trend)
  ctx.font = Math.max(1, heroFont * s)
  const heroWidth = ctx.measureText(stepsText)?.width ?? stepsText.length * heroFont * s * 0.62
  text("步", 12 + heroWidth / s + 3, heroY + heroFont * 0.62, 9.5, COLORS.muted, "left", "middle")

  /* 距离 + 楼层胶囊 */
  const chip = (x: number, kind: IconKind, color: string, value: string, unit: string) => {
    const y = 86
    const cw = 62
    const ch = 20
    roundedRectPath(ctx, x * s, y * s, cw * s, ch * s, (ch / 2) * s)
    ctx.fillStyle = COLORS.chip
    ctx.fill()

    drawMetricIcon(ctx, { width: 14 * s, height: 14 * s }, kind, color, (x + 3.5) * s, (y + 3) * s)

    const valueFont = Math.min(10.5, 36 / (0.62 * (value.length + 1.6)))
    ctx.font = Math.max(1, valueFont * s)
    const vw = ctx.measureText(value)?.width ?? value.length * valueFont * s * 0.62
    text(value, x + 21, y + ch / 2, valueFont, COLORS.title, "left", "middle")
    text(unit, x + 21 + vw / s + 2, y + ch / 2, 7, COLORS.muted, "left", "middle")
  }
  chip(12, "double", COLORS.distance, distance.value, distance.unit)
  chip(81, "up", COLORS.flights, formatInt(today?.flights ?? 0), "层")

  /* 近 7 天迷你趋势 */
  text("近一周步数", 12, 112, 7, COLORS.subtitle)
  drawMiniTrend(ctx, { width: 131 * s, height: 25 * s }, data, 12 * s, 122 * s)
}

export function FitnessSmallWidget(props: { data: FitnessData }) {
  const data = props.data
  return (
    <GeometryReader>
      {(proxy) => (
        <Canvas
          opaque={false}
          frame={{ width: proxy.size.width, height: proxy.size.height }}
          widgetBackground={COLORS.background}
          draw={(ctx, size) => drawSmallWidget(ctx, size, data)}
        />
      )}
    </GeometryReader>
  )
}
