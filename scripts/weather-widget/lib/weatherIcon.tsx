// ============================================================================
// 琥珀天气（Amber Weather）风格的矢量天气图标
// 奶油白云朵 + 橙黄渐变太阳 / 月牙 + 浅蓝雨滴 / 雪花 / 闪电，带 45° 长投影
// 全部用 Canvas 自绘（单位坐标 0..1，按 size 等比缩放），不依赖 emoji 或图片
// ============================================================================

import { Canvas, Device, ZStack } from "scripting";
import type { CanvasRenderingContext } from "scripting";

export type IconKind =
  | "sun"
  | "moon"
  | "sunCloud"
  | "moonCloud"
  | "cloud"
  | "rain1"
  | "rain2"
  | "rain3"
  | "storm"
  | "snow1"
  | "snow2"
  | "snow3"
  | "fog"
  | "haze"
  | "dust"
  | "wind"
  | "alert";

/** 把彩云 skycon 映射为图标类型（与 lib/core.ts 的 SKY_MAP 键一致） */
export function iconKindFor(skycon?: string): IconKind {
  switch (skycon) {
    case "CLEAR_DAY":
      return "sun";
    case "CLEAR_NIGHT":
      return "moon";
    case "PARTLY_CLOUDY_DAY":
      return "sunCloud";
    case "PARTLY_CLOUDY_NIGHT":
      return "moonCloud";
    case "LIGHT_HAZE":
    case "MODERATE_HAZE":
    case "HEAVY_HAZE":
      return "haze";
    case "LIGHT_RAIN":
      return "rain1";
    case "MODERATE_RAIN":
      return "rain2";
    case "HEAVY_RAIN":
      return "rain3";
    case "STORM_RAIN":
      return "storm";
    case "FOG":
      return "fog";
    case "LIGHT_SNOW":
      return "snow1";
    case "MODERATE_SNOW":
      return "snow2";
    case "HEAVY_SNOW":
    case "STORM_SNOW":
      return "snow3";
    case "DUST":
    case "SAND":
      return "dust";
    case "WIND":
      return "wind";
    case "ALERT":
      return "alert";
    default:
      return "cloud";
  }
}

type Scheme = "light" | "dark";

type Pal = {
  cloudTop: string;
  cloudBottom: string;
  sunCore: string;
  sunEdge: string;
  ray: string;
  moonA: string;
  moonB: string;
  hazeSun: string;
  hazeSunEdge: string;
  hazeRay: string;
  dropTop: string;
  drop: string;
  flake: string;
  boltTop: string;
  bolt: string;
  line: string;
  earth: string;
  warn: string;
  /** 长投影的 RGB（不含 alpha）与起始透明度 */
  shadow: string;
  shadowAlpha: number;
};

const SUNNY = {
  sunCore: "#FFE27A",
  sunEdge: "#FFA12B",
  ray: "#FFB63B",
  moonA: "#FFDA6A",
  moonB: "#FFA43A",
  hazeSun: "#F6CF7C",
  hazeSunEdge: "#E9A850",
  hazeRay: "#F2C66E",
  dropTop: "#B5E8FB",
  drop: "#78D2F6",
  boltTop: "#FFE57A",
  bolt: "#FFAD1E",
  warn: "#FF9F0A",
};

const PAL: Record<Scheme, Pal> = {
  light: {
    ...SUNNY,
    cloudTop: "#FFFEF8",
    cloudBottom: "#E3DECE",
    flake: "#A6DEF7",
    line: "#B3BAC6",
    earth: "#D4B58A",
    shadow: "40,50,75",
    shadowAlpha: 0.14,
  },
  dark: {
    ...SUNNY,
    cloudTop: "#FFFDF6",
    cloudBottom: "#D6D1BF",
    flake: "#C6EBFB",
    line: "#8D95A5",
    earth: "#C9A877",
    shadow: "0,0,0",
    shadowAlpha: 0.5,
  },
};

const TAU = Math.PI * 2;

/** 单位坐标画笔：所有几何用 0..1 表示，内部乘以 size 换算成点 */
class Pen {
  S: number;
  ctx: CanvasRenderingContext;
  constructor(ctx: CanvasRenderingContext, size: number) {
    this.ctx = ctx;
    this.S = size;
  }
  circle(x: number, y: number, r: number) {
    const S = this.S;
    this.ctx.moveTo((x + r) * S, y * S);
    this.ctx.arc(x * S, y * S, r * S, 0, TAU, false);
  }
  ellipse(x: number, y: number, rx: number, ry: number) {
    const S = this.S;
    this.ctx.moveTo((x + rx) * S, y * S);
    this.ctx.ellipse(x * S, y * S, rx * S, ry * S, 0, 0, TAU, false);
  }
}

// ---- 云朵：三个圆 + 底部扁椭圆，同一方向绕行 → nonzero 规则下自动并集 ----

type Cloud = { cx: number; cy: number; s: number };

const cloudTop = (c: Cloud) => c.cy - 0.3 * c.s;
const cloudBottom = (c: Cloud) => c.cy + 0.215 * c.s;
const cloudRight = (c: Cloud) => c.cx + 0.38 * c.s;

function addCloud(p: Pen, c: Cloud, ox = 0, oy = 0) {
  const { cx, cy, s } = c;
  p.circle(cx - 0.22 * s + ox, cy + 0.02 * s + oy, 0.17 * s);
  p.circle(cx + ox, cy - 0.08 * s + oy, 0.22 * s);
  p.circle(cx + 0.23 * s + ox, cy + 0.04 * s + oy, 0.15 * s);
  p.ellipse(cx + ox, cy + 0.1 * s + oy, 0.36 * s, 0.115 * s);
}

/** 45° 长投影：把形状沿 (1,1) 方向复制多次取并集，再用线性渐变填出由深到浅 */
function longShadow(
  p: Pen,
  add: (ox: number, oy: number) => void,
  originX: number,
  originY: number,
  length: number,
  pal: Pal
) {
  const c = p.ctx;
  const S = p.S;
  c.beginPath();
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const d = (length * i) / steps;
    add(d, d);
  }
  const g = c.createLinearGradient(originX * S, originY * S, (originX + length) * S, (originY + length) * S);
  g.addColorStop(0, `rgba(${pal.shadow},${pal.shadowAlpha})`);
  g.addColorStop(1, `rgba(${pal.shadow},0)`);
  c.fillStyle = g;
  c.fill();
}

function drawCloud(p: Pen, c: Cloud, pal: Pal, shadowLength = 0.26) {
  const ctx = p.ctx;
  // 长投影不能伸出画布
  const L = Math.min(shadowLength, 0.98 - cloudBottom(c), 0.98 - cloudRight(c));
  if (L > 0.02) {
    longShadow(p, (ox, oy) => addCloud(p, c, ox, oy), c.cx - 0.25, c.cy - 0.2, L, pal);
  }
  const g = ctx.createLinearGradient(0, cloudTop(c) * p.S, 0, cloudBottom(c) * p.S);
  g.addColorStop(0, pal.cloudTop);
  g.addColorStop(0.55, pal.cloudTop);
  g.addColorStop(1, pal.cloudBottom);
  ctx.beginPath();
  addCloud(p, c);
  ctx.fillStyle = g;
  ctx.fill();
}

function drawSun(p: Pen, cx: number, cy: number, r: number, pal: Pal, dim = false, withShadow = true) {
  const ctx = p.ctx;
  const S = p.S;
  if (withShadow) {
    const L = Math.min(0.3, 0.98 - (cx + r), 0.98 - (cy + r));
    if (L > 0.02) longShadow(p, (ox, oy) => p.circle(cx + ox, cy + oy, r), cx - r * 0.5, cy - r * 0.5, L, pal);
  }
  // 八道短光芒
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const r0 = r * 1.3;
    const r1 = r * 1.62;
    ctx.moveTo((cx + Math.cos(a) * r0) * S, (cy + Math.sin(a) * r0) * S);
    ctx.lineTo((cx + Math.cos(a) * r1) * S, (cy + Math.sin(a) * r1) * S);
  }
  ctx.lineCap = "round";
  ctx.lineWidth = r * 0.22 * S;
  ctx.strokeStyle = dim ? pal.hazeRay : pal.ray;
  ctx.stroke();
  // 日轮：中心亮、边缘深的径向渐变
  ctx.beginPath();
  p.circle(cx, cy, r);
  const g = ctx.createRadialGradient(cx * S, (cy - r * 0.3) * S, r * 0.1 * S, cx * S, cy * S, r * S);
  g.addColorStop(0, dim ? pal.hazeSun : pal.sunCore);
  g.addColorStop(1, dim ? pal.hazeSunEdge : pal.sunEdge);
  ctx.fillStyle = g;
  ctx.fill();
}

// ---- 月牙：外圆顺时针 + 内圆逆时针，nonzero 规则下自动相减 ----

type Moon = { ox: number; oy: number; or: number; ix: number; iy: number; ir: number };

function moonParts(cx: number, cy: number, r: number): Moon {
  return { ox: cx, oy: cy, or: r, ix: cx - 0.08, iy: cy - 0.03, ir: r * 0.82 };
}

function addMoon(p: Pen, m: Moon, dx = 0, dy = 0) {
  const ctx = p.ctx;
  const S = p.S;
  ctx.moveTo((m.ox + m.or + dx) * S, (m.oy + dy) * S);
  ctx.arc((m.ox + dx) * S, (m.oy + dy) * S, m.or * S, 0, TAU, false);
  ctx.moveTo((m.ix + m.ir + dx) * S, (m.iy + dy) * S);
  ctx.arc((m.ix + dx) * S, (m.iy + dy) * S, m.ir * S, 0, TAU, true);
}

function drawMoon(p: Pen, cx: number, cy: number, r: number, pal: Pal, withShadow = true) {
  const ctx = p.ctx;
  const S = p.S;
  const m = moonParts(cx, cy, r);
  if (withShadow) {
    const L = Math.min(0.3, 0.98 - (cx + r), 0.98 - (cy + r));
    if (L > 0.02) longShadow(p, (dx, dy) => addMoon(p, m, dx, dy), cx - r, cy - r, L, pal);
  }
  ctx.beginPath();
  addMoon(p, m);
  const g = ctx.createLinearGradient(0, (cy - r) * S, 0, (cy + r) * S);
  g.addColorStop(0, pal.moonA);
  g.addColorStop(1, pal.moonB);
  ctx.fillStyle = g;
  ctx.fill();
}

// ---- 雨滴：上尖下圆的水滴 ----

function addDrop(p: Pen, x: number, y: number, r: number) {
  const ctx = p.ctx;
  const S = p.S;
  const X = x * S;
  const Y = y * S;
  const R = r * S;
  ctx.moveTo(X, Y - 1.75 * R);
  ctx.bezierCurveTo(X + 0.12 * R, Y - 1.2 * R, X + 0.98 * R, Y - 0.5 * R, X + 0.98 * R, Y + 0.05 * R);
  ctx.arc(X, Y + 0.05 * R, 0.98 * R, 0, Math.PI, false);
  ctx.bezierCurveTo(X - 0.98 * R, Y - 0.5 * R, X - 0.12 * R, Y - 1.2 * R, X, Y - 1.75 * R);
  ctx.closePath();
}

function drawDrops(p: Pen, xs: number[], y: number, r: number, pal: Pal) {
  const ctx = p.ctx;
  ctx.beginPath();
  for (const x of xs) addDrop(p, x, y, r);
  const g = ctx.createLinearGradient(0, (y - 1.75 * r) * p.S, 0, (y + 1.03 * r) * p.S);
  g.addColorStop(0, pal.dropTop);
  g.addColorStop(1, pal.drop);
  ctx.fillStyle = g;
  ctx.fill();
}

// ---- 雪花：六根主枝，每根带两根小枝 ----

function drawFlake(p: Pen, x: number, y: number, R: number, color: string) {
  const ctx = p.ctx;
  const S = p.S;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    ctx.moveTo(x * S, y * S);
    ctx.lineTo((x + cs * R) * S, (y + sn * R) * S);
    const bx = x + cs * R * 0.58;
    const by = y + sn * R * 0.58;
    for (const d of [-Math.PI / 3, Math.PI / 3]) {
      ctx.moveTo(bx * S, by * S);
      ctx.lineTo((bx + Math.cos(a + d) * R * 0.36) * S, (by + Math.sin(a + d) * R * 0.36) * S);
    }
  }
  ctx.lineCap = "round";
  ctx.lineWidth = R * 0.22 * S;
  ctx.strokeStyle = color;
  ctx.stroke();
}

// ---- 闪电 ----

function drawBolt(p: Pen, pal: Pal) {
  const ctx = p.ctx;
  const S = p.S;
  const pts: [number, number][] = [
    [0.57, 0.5],
    [0.4, 0.74],
    [0.5, 0.74],
    [0.43, 0.94],
    [0.64, 0.68],
    [0.54, 0.68],
  ];
  ctx.beginPath();
  ctx.moveTo(pts[0][0] * S, pts[0][1] * S);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * S, pts[i][1] * S);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 0.5 * S, 0, 0.94 * S);
  g.addColorStop(0, pal.boltTop);
  g.addColorStop(1, pal.bolt);
  ctx.fillStyle = g;
  ctx.fill();
}

// ---- 横线（雾 / 霾 / 浮尘）与风线 ----

function drawLines(p: Pen, lines: [number, number, number][], color: string, width = 0.045) {
  const ctx = p.ctx;
  const S = p.S;
  ctx.beginPath();
  for (const [x0, x1, y] of lines) {
    ctx.moveTo(x0 * S, y * S);
    ctx.lineTo(x1 * S, y * S);
  }
  ctx.lineCap = "round";
  ctx.lineWidth = width * S;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function drawWind(p: Pen, pal: Pal) {
  const ctx = p.ctx;
  const S = p.S;
  ctx.beginPath();
  // 第一条：末端向上卷
  ctx.moveTo(0.1 * S, 0.4 * S);
  ctx.lineTo(0.66 * S, 0.4 * S);
  ctx.arc(0.66 * S, 0.35 * S, 0.05 * S, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(0.6 * S, 0.3 * S);
  // 第二条：末端向上卷
  ctx.moveTo(0.1 * S, 0.56 * S);
  ctx.lineTo(0.84 * S, 0.56 * S);
  ctx.arc(0.84 * S, 0.51 * S, 0.05 * S, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(0.78 * S, 0.46 * S);
  // 第三条：短直线
  ctx.moveTo(0.1 * S, 0.72 * S);
  ctx.lineTo(0.56 * S, 0.72 * S);
  ctx.lineCap = "round";
  ctx.lineWidth = 0.05 * S;
  ctx.strokeStyle = pal.line;
  ctx.stroke();
}

function drawAlert(p: Pen, pal: Pal) {
  const ctx = p.ctx;
  const S = p.S;
  ctx.beginPath();
  ctx.moveTo(0.47 * S, 0.66 * S);
  ctx.lineTo(0.47 * S, 0.79 * S);
  ctx.lineCap = "round";
  ctx.lineWidth = 0.065 * S;
  ctx.strokeStyle = pal.warn;
  ctx.stroke();
  ctx.beginPath();
  p.circle(0.47, 0.9, 0.036);
  ctx.fillStyle = pal.warn;
  ctx.fill();
}

// ---- 组合 ----

function drawIcon(p: Pen, kind: IconKind, pal: Pal) {
  const precip: Cloud = { cx: 0.46, cy: 0.4, s: 0.9 };
  const plain: Cloud = { cx: 0.46, cy: 0.47, s: 1 };
  switch (kind) {
    case "sun":
      drawSun(p, 0.47, 0.47, 0.25, pal);
      break;
    case "moon":
      drawMoon(p, 0.5, 0.47, 0.27, pal);
      break;
    case "sunCloud":
      drawSun(p, 0.67, 0.33, 0.175, pal);
      drawCloud(p, { cx: 0.43, cy: 0.55, s: 0.9 }, pal);
      break;
    case "moonCloud":
      drawMoon(p, 0.68, 0.34, 0.19, pal);
      drawCloud(p, { cx: 0.43, cy: 0.55, s: 0.9 }, pal);
      break;
    case "rain1":
      drawCloud(p, precip, pal);
      drawDrops(p, [0.5], 0.79, 0.062, pal);
      break;
    case "rain2":
      drawCloud(p, precip, pal);
      drawDrops(p, [0.38, 0.62], 0.79, 0.06, pal);
      break;
    case "rain3":
      drawCloud(p, precip, pal);
      drawDrops(p, [0.27, 0.47, 0.67], 0.79, 0.055, pal);
      break;
    case "storm":
      drawCloud(p, { cx: 0.46, cy: 0.38, s: 0.9 }, pal);
      drawBolt(p, pal);
      break;
    case "snow1":
      drawCloud(p, precip, pal);
      drawFlake(p, 0.48, 0.79, 0.12, pal.flake);
      break;
    case "snow2":
      drawCloud(p, precip, pal);
      drawFlake(p, 0.36, 0.79, 0.095, pal.flake);
      drawFlake(p, 0.6, 0.79, 0.095, pal.flake);
      break;
    case "snow3":
      drawCloud(p, precip, pal);
      drawFlake(p, 0.26, 0.79, 0.08, pal.flake);
      drawFlake(p, 0.46, 0.79, 0.08, pal.flake);
      drawFlake(p, 0.66, 0.79, 0.08, pal.flake);
      break;
    case "fog":
      drawCloud(p, { cx: 0.46, cy: 0.36, s: 0.82 }, pal);
      drawLines(p, [
        [0.12, 0.7, 0.66],
        [0.08, 0.86, 0.76],
        [0.14, 0.58, 0.86],
      ], pal.line);
      break;
    case "haze":
      drawSun(p, 0.66, 0.32, 0.15, pal, true);
      drawCloud(p, { cx: 0.42, cy: 0.5, s: 0.78 }, pal);
      drawLines(p, [
        [0.1, 0.72, 0.76],
        [0.16, 0.6, 0.86],
      ], pal.line);
      break;
    case "dust":
      drawCloud(p, { cx: 0.46, cy: 0.36, s: 0.82 }, pal);
      drawLines(p, [
        [0.12, 0.7, 0.66],
        [0.08, 0.86, 0.76],
        [0.14, 0.58, 0.86],
      ], pal.earth);
      break;
    case "wind":
      drawWind(p, pal);
      break;
    case "alert":
      drawCloud(p, { cx: 0.46, cy: 0.36, s: 0.82 }, pal);
      drawAlert(p, pal);
      break;
    default:
      drawCloud(p, plain, pal);
  }
}

type Padding = number | { top?: number; leading?: number; bottom?: number; trailing?: number };

/** 天气图标组件：size 为正方形边长（点），配色默认跟随系统外观，可用 scheme 强制指定 */
export function WeatherIcon({
  kind,
  size,
  padding,
  scheme,
}: {
  kind: IconKind;
  size: number;
  padding?: Padding;
  scheme?: Scheme;
}) {
  const pal = PAL[scheme ?? (Device.colorScheme === "dark" ? "dark" : "light")];
  return (
    <ZStack frame={{ width: size, height: size }} clipShape="rect" padding={padding}>
      <Canvas
        frame={{ width: size, height: size }}
        opaque={false}
        draw={(ctx, sz) => drawIcon(new Pen(ctx, Math.min(sz.width, sz.height)), kind, pal)}
      />
    </ZStack>
  );
}
