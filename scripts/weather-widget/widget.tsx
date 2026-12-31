import { RefreshWeather } from "./app_intents";
import {
  Button,
  Circle,
  Device,
  HStack,
  Image,
  Rectangle,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
} from "scripting";
import type { Color } from "scripting";
import {
  Collected,
  GeoPoint,
  SkyInfo,
  collectData,
  RainNote,
  aqiShortLabel,
  dateShortText,
  formatClock,
  greetingText,
  loadSettings,
  skyInfo,
} from "./lib/core";
import { MapStyle } from "./lib/map";
import { StreetMap } from "./lib/streetLayer";
import { VectorMapData, loadVectorMap, mapRadius, readCached } from "./lib/vectorMap";
import { WeatherIcon, iconKindFor } from "./lib/weatherIcon";
import type { IconKind } from "./lib/weatherIcon";

// ============================================================================
// 配色（浅色 / 深色自动切换）
// ============================================================================

type SchemeColor = { light: Color; dark: Color };

const C: Record<string, SchemeColor> = {
  bg: { light: "#FFFFFF", dark: "#191B20" },
  ink: { light: "#0B0B0F", dark: "#ECEEF2" },
  sub: { light: "#8A8A92", dark: "#A8ADB7" },
  label: { light: "#8A8A92", dark: "#A8ADB7" },
  card: { light: "rgba(255,255,255,0.82)", dark: "rgba(255,255,255,0.07)" },
  cardBorder: { light: "rgba(0,0,0,0.06)", dark: "rgba(255,255,255,0.10)" },
  line: { light: "rgba(0,0,0,0.12)", dark: "rgba(255,255,255,0.16)" },
  chip: { light: "rgba(255,255,255,0.80)", dark: "rgba(16,16,21,0.66)" },
  chipBorder: { light: "rgba(0,0,0,0.07)", dark: "rgba(255,255,255,0.16)" },
  avatar: { light: "#DADADA", dark: "#2C2C30" },
  ring: { light: "rgba(255,255,255,0.95)", dark: "rgba(255,255,255,0.16)" },
  mapFallback: { light: "#E8EDDD", dark: "#202328" },
  mapInk: { light: "rgba(28,28,30,0.74)", dark: "rgba(255,255,255,0.80)" },
};

// ============================================================================
// 布局尺寸
// ============================================================================

type Family = "small" | "medium" | "large";

// 上层天气规格：按参考效果图（小号 158×158）逐像素测量后等比换算
type FrontSpec = {
  padTop: number;
  padLeading: number;
  padTrailing: number;
  textPad: number; // 日期/天气一行的左缩进（比头像略靠右）
  avatar: number;
  avatarGap: number;
  greetFont: number;
  nameFont: number;
  nameSpacing: number;
  statsTop: number;
  colGap: number;
  labelFont: number;
  valueFont: number;
  aqiFont: number;
  valueSpacing: number;
  /** 右侧独立天气图标（位于刷新按钮下方、昵称与统计行之间） */
  iconFont: number;
  iconGap: number;
  iconTrailing: number;
  mapH: number;
  fadeH: number;
  tagFont: number;
  rainFont: number;
  rainIcon: number;
  rainPadV: number;
  rainPadH: number;
  rainGapTop: number;
  tagInset: number;
  tagBottom: number;
  logoW: number;
  logoH: number;
};

type Layout = {
  family: Family;
  widgetW: number;
  widgetH: number;
  front: FrontSpec;
  mapW: number;
  mapH: number;
  pin: number;
  /** 每个点对应的地面距离（米）：越小地图越放大 */
  mpp: number;
};

const FRONT: Record<Family, FrontSpec> = {
  small: {
    padTop: 7,
    padLeading: 14,
    padTrailing: 14,
    textPad: 17.5,
    avatar: 38,
    avatarGap: 10,
    greetFont: 9.5,
    nameFont: 16,
    nameSpacing: 1,
    statsTop: 5,
    colGap: 12,
    labelFont: 8,
    valueFont: 13.5,
    aqiFont: 12.5,
    valueSpacing: 1,
    iconFont: 22,
    iconGap: 3,
    iconTrailing: 9,
    mapH: 94,
    fadeH: 28,
    tagFont: 11,
    rainFont: 9,
    rainIcon: 9,
    rainPadV: 2,
    rainPadH: 7,
    rainGapTop: 2,
    tagInset: 14,
    tagBottom: 9,
    logoW: 10,
    logoH: 12,
  },
  medium: {
    padTop: 8,
    padLeading: 16,
    padTrailing: 16,
    textPad: 17,
    avatar: 38,
    avatarGap: 12,
    greetFont: 9,
    nameFont: 16,
    nameSpacing: 1,
    statsTop: 9,
    colGap: 18,
    labelFont: 8,
    valueFont: 14,
    aqiFont: 12.5,
    valueSpacing: 1,
    iconFont: 30,
    iconGap: 10,
    iconTrailing: 4,
    mapH: 98,
    fadeH: 26,
    tagFont: 11,
    rainFont: 10,
    rainIcon: 11,
    rainPadV: 2,
    rainPadH: 9,
    rainGapTop: 3,
    tagInset: 14,
    tagBottom: 9,
    logoW: 10,
    logoH: 12,
  },
  large: {
    padTop: 18,
    padLeading: 20,
    padTrailing: 20,
    textPad: 22,
    avatar: 60,
    avatarGap: 16,
    greetFont: 11,
    nameFont: 25,
    nameSpacing: 2,
    statsTop: 12,
    colGap: 22,
    labelFont: 9.5,
    valueFont: 18.5,
    aqiFont: 16.5,
    valueSpacing: 2,
    iconFont: 40,
    iconGap: 6,
    iconTrailing: 16,
    mapH: 214,
    fadeH: 36,
    tagFont: 12.5,
    rainFont: 12,
    rainIcon: 14,
    rainPadV: 6,
    rainPadH: 12,
    rainGapTop: 7,
    tagInset: 20,
    tagBottom: 14,
    logoW: 11,
    logoH: 13,
  },
};

function getFamily(raw: string): Family {
  if (raw === "systemLarge") return "large";
  if (raw === "systemMedium") return "medium";
  return "small";
}

function getLayout(rawFamily: string, hasRain = false): Layout {
  const family = getFamily(rawFamily);
  const fallbackWidth = family === "small" ? 158 : 329;
  const fallbackHeight = family === "large" ? 345 : 158;
  const width = Widget.displaySize?.width || fallbackWidth;
  const height = Widget.displaySize?.height || fallbackHeight;
  const baseFront = FRONT[family];
  // 有雨/预警时：统计行上移、胶囊提示占一行，底部地图相应变矮
  const rainFront: Record<Family, { statsTop: number; mapH: number; fadeH: number }> = {
    small: { statsTop: 3, mapH: 66, fadeH: 22 },
    medium: { statsTop: 1, mapH: 76, fadeH: 20 },
    large: { statsTop: 8, mapH: 190, fadeH: 26 },
  };
  const front: FrontSpec = hasRain
    ? { ...baseFront, ...rainFront[family] }
    : baseFront;
  const pin = family === "large" ? 24 : 17;
  // 地图缩放：小 / 中号视野窄，用更大的每点距离显示更多道路，接近设计图的疏密感
  const mpp = family === "small" ? 5 : family === "medium" ? 4 : 3;

  return {
    family,
    widgetW: width,
    widgetH: height,
    front,
    mapW: width,
    mapH: height,
    pin,
    mpp,
  };
}

// ============================================================================
// 小组件基础组件
// ============================================================================

type Ctx = {
  data: Collected;
  layout: Layout;
  /** 当前定位（地图视口中心） */
  center: GeoPoint | null;
  /** 周边矢量地图数据（道路 / 水系 / 绿地） */
  vector: VectorMapData | null;
  mapStyle: MapStyle;
  rain: RainNote | null;
  sky: SkyInfo;
  temp: string;
  tempC: string;
  cond: string;
  feel: string;
  aqiLabel: string;
  aqiValue: string;
  updated: string;
  dateShort: string;
  greet: string;
  name: string;
  emoji: string;
  avatarPath: string | null;
  /** 右上角矢量天气图标的类型 */
  iconKind: IconKind;
};

function Avatar({
  size,
  avatarPath,
  emoji,
}: {
  size: number;
  avatarPath: string | null;
  emoji: string;
}) {
  return (
    <ZStack frame={{ width: size, height: size }}>
      <Circle fill={C.avatar} frame={{ width: size, height: size }} />
      {avatarPath ? (
        <Image
          filePath={avatarPath}
          resizable
          scaleToFill
          frame={{ width: size, height: size }}
          clipShape={{ type: "rect", cornerRadius: Math.round(size / 2) }}
        />
      ) : (
        <Text font={Math.round(size * 0.5)}>{emoji}</Text>
      )}
    </ZStack>
  );
}

function LiveDot({ size }: { size: number }) {
  const core = Math.round(size * 0.42);
  return (
    <ZStack frame={{ width: size, height: size }}>
      <Circle fill="rgba(50,215,75,0.22)" frame={{ width: size, height: size }} />
      <Circle fill="#32D74B" frame={{ width: core, height: core }} />
    </ZStack>
  );
}

function MapPin({ size }: { size: number }) {
  const ring = Math.round(size * 0.68);
  const core = Math.round(size * 0.38);
  return (
    <ZStack>
      <Circle fill={{ light: "rgba(10,132,255,0.22)", dark: "rgba(64,156,255,0.18)" }} frame={{ width: size, height: size }} />
      <Circle fill={{ light: "#FFFFFF", dark: "#D9E8F7" }} frame={{ width: ring, height: ring }} />
      <Circle fill="#0A84FF" frame={{ width: core, height: core }} />
    </ZStack>
  );
}

type RainStyle = {
  fg: any;
  bg: any;
  line: any;
};

// 四种配色：蓝（降雨）/ 琥珀（提醒 / 较强天气）/ 红（高等级预警）/ 灰（中性提示），浅深色各自取色保证对比度
function rainStyle(rain: RainNote): RainStyle {
  const tone = rain.tone ?? (rain.severity === "danger" ? "danger" : rain.severity === "warn" ? "warn" : "rain");
  if (tone === "danger") {
    return {
      fg: { light: "#D70015", dark: "#FF6961" },
      bg: { light: "rgba(255,235,232,0.95)", dark: "rgba(64,22,20,0.88)" },
      line: { light: "rgba(215,0,21,0.26)", dark: "rgba(255,105,97,0.42)" },
    };
  }
  if (tone === "warn") {
    return {
      fg: { light: "#B25000", dark: "#FFB340" },
      bg: { light: "rgba(255,244,224,0.96)", dark: "rgba(58,38,12,0.88)" },
      line: { light: "rgba(178,80,0,0.26)", dark: "rgba(255,179,64,0.42)" },
    };
  }
  if (tone === "neutral") {
    return {
      fg: { light: "#5E5E66", dark: "#C7C7CF" },
      bg: { light: "rgba(244,244,246,0.96)", dark: "rgba(44,44,50,0.88)" },
      line: { light: "rgba(0,0,0,0.08)", dark: "rgba(255,255,255,0.18)" },
    };
  }
  return {
    fg: { light: "#0060DF", dark: "#64B5FF" },
    bg: { light: "rgba(233,243,255,0.96)", dark: "rgba(12,30,52,0.88)" },
    line: { light: "rgba(0,96,223,0.22)", dark: "rgba(100,181,255,0.40)" },
  };
}

// 上层：下雨 / 恶劣天气时的提前提示胶囊（平时不显示，保持参考图极简）
function RainBanner({
  rain,
  f,
  family,
  showDetail,
}: {
  rain: RainNote;
  f: FrontSpec;
  family: Family;
  showDetail: boolean;
}) {
  const compact = family === "small";
  const st = rainStyle(rain);
  return (
    <HStack padding={{ top: f.rainGapTop, leading: f.textPad - f.padLeading }}>
      <HStack
        alignment="center"
        spacing={compact ? 4 : 5}
        padding={{
          top: f.rainPadV,
          bottom: f.rainPadV,
          leading: f.rainPadH,
          trailing: f.rainPadH + (compact ? 1 : 3),
        }}
        background={st.bg}
        border={{ style: st.line, width: 1 }}
        clipShape="capsule"
      >
        <Image
          systemName={rain.icon}
          resizable
          scaleToFit
          frame={{ width: f.rainIcon, height: f.rainIcon }}
          foregroundStyle={st.fg}
        />
        <Text
          font={f.rainFont}
          fontWeight="semibold"
          foregroundStyle={st.fg}
          lineLimit={1}
          minScaleFactor={0.75}
        >
          {rain.text}
        </Text>
        {rain.detail && !(family === "small" && rain.kind === "tip") ? (
          <Text
            font={Math.max(8, f.rainFont - 2)}
            foregroundStyle={C.sub}
            lineLimit={1}
            minScaleFactor={0.75}
          >
            · {rain.detail}
          </Text>
        ) : null}
      </HStack>
    </HStack>
  );
}

// 地图快照不可用时：用矢量色块绘制一张“类地图”背景，避免只显示纯色块
function FallbackMap({ w, h }: { w: number; h: number }) {
  const road: SchemeColor = { light: "rgba(255,255,255,0.92)", dark: "#555C67" };
  const mainRoad: SchemeColor = { light: "#F2C24A", dark: "#8F8062" };
  return (
    <ZStack frame={{ width: w, height: h }}>
      <Rectangle
        fill={{ light: "#E8EDDD", dark: "#202328" }}
        frame={{ width: w, height: h }}
      />
      <HStack spacing={0} frame={{ width: w, height: h }}>
        <VStack spacing={0} frame={{ width: w * 0.34, height: h }}>
          <Rectangle
            fill={{ light: "#CFE0B8", dark: "#29382F" }}
            frame={{ width: w * 0.34, height: h * 0.46 }}
          />
          <Rectangle
            fill={{ light: "#E4E0D4", dark: "#282C31" }}
            frame={{ width: w * 0.34, height: h * 0.30 }}
          />
          <Rectangle
            fill={{ light: "#C9DDF0", dark: "#263847" }}
            frame={{ width: w * 0.34, height: h * 0.24 }}
          />
        </VStack>
        <VStack spacing={0} frame={{ width: w * 0.31, height: h }}>
          <Rectangle
            fill={{ light: "#DDD8C8", dark: "#262B30" }}
            frame={{ width: w * 0.31, height: h * 0.28 }}
          />
          <Rectangle
            fill={{ light: "#D6E5C0", dark: "#2D3C32" }}
            frame={{ width: w * 0.31, height: h * 0.44 }}
          />
          <Rectangle
            fill={{ light: "#E4E0D4", dark: "#282C31" }}
            frame={{ width: w * 0.31, height: h * 0.28 }}
          />
        </VStack>
        <VStack spacing={0} frame={{ width: w * 0.35, height: h }}>
          <Rectangle
            fill={{ light: "#E4E0D4", dark: "#282C31" }}
            frame={{ width: w * 0.35, height: h * 0.22 }}
          />
          <Rectangle
            fill={{ light: "#C9DDF0", dark: "#263847" }}
            frame={{ width: w * 0.35, height: h * 0.34 }}
          />
          <Rectangle
            fill={{ light: "#CFE0B8", dark: "#29382F" }}
            frame={{ width: w * 0.35, height: h * 0.44 }}
          />
        </VStack>
      </HStack>

      {/* 道路 */}
      <Rectangle fill={road} frame={{ width: w, height: 3 }} offset={{ x: 0, y: -h * 0.24 }} />
      <Rectangle fill={road} frame={{ width: w, height: 2.5 }} offset={{ x: 0, y: h * 0.16 }} />
      <Rectangle fill={road} frame={{ width: 3, height: h }} offset={{ x: -w * 0.22, y: 0 }} />
      <Rectangle fill={road} frame={{ width: 2.5, height: h }} offset={{ x: w * 0.27, y: 0 }} />
      <Rectangle fill={mainRoad} frame={{ width: w, height: 2.5 }} offset={{ x: 0, y: -h * 0.02 }} />
    </ZStack>
  );
}

// 下层：矢量地图（以当前定位为中心、Canvas 自绘），顶部渐隐衔接上层，左下角带「地图」标志
function MapStrip({ layout, center, vector, mapStyle, updated, streets }: { streets:boolean; layout: Layout; center: GeoPoint | null; vector: VectorMapData | null; mapStyle: MapStyle; updated: string }) {
  const f = layout.front;
  const w = layout.widgetW;
  const h = f.mapH;
  const scheme: "light" | "dark" = Device.colorScheme === "dark" ? "dark" : "light";

  const mapLat = center?.latitude ?? vector?.lat ?? 0;
  const mapLon = center?.longitude ?? vector?.lon ?? 0;

  return (
    <ZStack alignment="top" frame={{ width: w, height: h }} clipShape="rect">
      {vector ? (
        <StreetMap w={w} h={h} lat={mapLat} lon={mapLon} vector={vector} style={mapStyle} streets={streets} mpp={layout.mpp} top={f.fadeH*0.68} />
      ) : (
        <FallbackMap w={w} h={h} />
      )}

      {/* 顶边渐隐：与当前外观的背景自然衔接 */}
      <Rectangle
        fill={{
          light: {
            gradient: [
              { color: "#FFFFFF", location: 0 },
              { color: "rgba(255,255,255,0.0)", location: 1 },
            ],
            startPoint: { x: 0.5, y: 0 },
            endPoint: { x: 0.5, y: 1 },
          },
          dark: {
            gradient: [
              { color: "#191B20", location: 0 },
              { color: "rgba(25,27,32,0.0)", location: 1 },
            ],
            startPoint: { x: 0.5, y: 0 },
            endPoint: { x: 0.5, y: 1 },
          },
        }}
        frame={{ width: w, height: scheme === "dark" ? Math.min(h * 0.52, f.fadeH + 14) : f.fadeH }}
      />

      {/* 实时定位点：地图始终以当前定位为中心 */}
      <HStack
        alignment="center"
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
      >
        <MapPin size={layout.pin} />
      </HStack>

      <HStack
        alignment="center"
        spacing={3}
        padding={{ leading: f.tagInset, bottom: f.tagBottom }}
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "bottomLeading" }}
      >
        <Image
          systemName="map.fill"
          resizable
          scaleToFit
          frame={{ width: f.logoW, height: f.logoH }}
          foregroundStyle={C.mapInk}
          opacity={0.75}
        />
        <Text font={f.tagFont} fontWeight="semibold" foregroundStyle={C.mapInk} lineLimit={1} opacity={0.8}>
          {layout.family === "small" ? "地图" : "地图 · OSM"}
        </Text>
      </HStack>

      {/* 大号：右下角显示数据更新时间（中号在统计行右侧显示，小号不显示） */}
      {layout.family === "large" ? (
        <HStack
          alignment="center"
          spacing={3}
          padding={{ trailing: f.tagInset, bottom: f.tagBottom }}
          frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "bottomTrailing" }}
        >
          <Image
            systemName="clock"
            resizable
            scaleToFit
            frame={{ width: f.logoW, height: f.logoH }}
            foregroundStyle={C.mapInk}
            opacity={0.6}
          />
          <Text font={f.tagFont} fontWeight="medium" foregroundStyle={C.mapInk} lineLimit={1} opacity={0.7}>
            更新 {updated}
          </Text>
        </HStack>
      ) : null}
    </ZStack>
  );
}

// ============================================================================
// 主界面：上层天气信息与提前提示，下层实时位置地图（还原参考效果图，白底、圆形头像、无卡片）
// ============================================================================

function Stat({
  label,
  value,
  aqi,
  f,
}: {
  label: string;
  value: string;
  aqi?: string;
  f: FrontSpec;
}) {
  return (
    <VStack alignment="leading" spacing={f.valueSpacing}>
      <Text font={f.labelFont} fontWeight="medium" foregroundStyle={C.sub} lineLimit={1}>
        {label}
      </Text>
      <HStack alignment="center" spacing={3}>
        <Text
          font={f.valueFont}
          fontWeight="bold"
          foregroundStyle={C.ink}
          lineLimit={1}
          minScaleFactor={0.75}
          kerning={-0.2}
        >
          {value}
        </Text>
        {aqi ? (
          <HStack alignment="center" spacing={3}>
            <Rectangle fill={C.line} frame={{ width: 1, height: Math.round(f.valueFont * 0.78) }} />
            <Text
              font={f.aqiFont}
              fontWeight="medium"
              foregroundStyle={C.ink}
              lineLimit={1}
              minScaleFactor={0.75}
            >
              {aqi}
            </Text>
          </HStack>
        ) : null}
      </HStack>
    </VStack>
  );
}

function WeatherFace({ c }: { c: Ctx }) {
  const l = c.layout;
  const f = l.front;
  const small = l.family === "small";
  const showFeel = l.family !== "small";
  const showUpdated = l.family === "medium";
  const refreshButton = (
    <Button
      intent={RefreshWeather()}
      buttonStyle="plain"
      padding={{ top: l.family === "large" ? 12 : 4, trailing: 5 }}
    >
      <Image
        systemName="arrow.clockwise"
        resizable
        scaleToFit
        foregroundStyle={C.sub}
        frame={{ width: 13, height: 13 }}
        padding={8}
      />
    </Button>
  );
  return (
    <ZStack
      alignment="topTrailing"
      frame={{ width: l.widgetW, height: l.widgetH }}
      widgetBackground={C.bg}
    >
      {/* 底部地图独立成底层：用 Spacer 把地图压到最底部，避免真机 ZStack 对齐偏差导致地图上浮 */}
      <VStack spacing={0} frame={{ width: l.widgetW, height: l.widgetH, alignment: "bottom" }}>
        <Spacer />
        <MapStrip streets={c.data.settings.streets} layout={l} center={c.center} vector={c.vector} mapStyle={c.mapStyle} updated={c.updated} />
      </VStack>

      <VStack
        alignment="leading"
        spacing={0}
        frame={{
          maxWidth: "infinity",
          maxHeight: "infinity",
          alignment: "topLeading",
        }}
      >
        <VStack
          alignment="leading"
          spacing={0}
          padding={{ top: f.padTop, leading: f.padLeading, trailing: f.padTrailing }}
        >
          <HStack alignment="center" spacing={f.avatarGap}>
            <Avatar size={f.avatar} avatarPath={c.avatarPath} emoji={c.emoji} />
            <VStack
              alignment="leading"
              spacing={f.nameSpacing}
              frame={
                small
                  ? {
                      maxWidth:
                        l.widgetW -
                        f.padLeading -
                        f.avatar -
                        f.avatarGap -
                        f.iconFont -
                        f.iconTrailing -
                        6,
                      alignment: "leading",
                    }
                  : undefined
              }
            >
              <Text font={f.greetFont} fontWeight="medium" foregroundStyle={C.sub} lineLimit={1}>
                {c.greet}
              </Text>
              {c.name.trim() ? (
                <Text
                  font={f.nameFont}
                  fontWeight="bold"
                  foregroundStyle={C.ink}
                  lineLimit={1}
                  minScaleFactor={0.7}
                  kerning={-0.3}
                >
                  {c.name}
                </Text>
              ) : null}
            </VStack>
            <Spacer />
          </HStack>

          <HStack
            alignment="top"
            spacing={f.colGap}
            padding={{ top: f.statsTop, leading: f.textPad - f.padLeading }}
          >
            <Stat label="日期" value={c.dateShort} f={f} />
            <Stat label="天气" value={c.tempC} aqi={c.aqiLabel} f={f} />
            {showFeel ? (
              <Stat label="体感" value={c.feel ? c.feel : "--°"} f={f} />
            ) : null}
            {showUpdated ? (
              <>
                <Spacer />
                <Text
                  font={9}
                  foregroundStyle={C.sub}
                  lineLimit={1}
                  padding={{ top: f.valueFont - 1, trailing: 4 }}
                >
                  更新于 {c.updated}
                </Text>
              </>
            ) : null}
          </HStack>

          {c.rain ? (
            <RainBanner rain={c.rain} f={f} family={l.family} showDetail={showFeel} />
          ) : null}
        </VStack>
      </VStack>

      {l.family === "medium" ? (
        <HStack
          alignment="top"
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topTrailing" }}
        >
          <WeatherIcon kind={c.iconKind} size={f.iconFont} padding={{ top: f.iconGap, trailing: f.iconTrailing }} />
          {refreshButton}
        </HStack>
      ) : (
        <VStack
          alignment="trailing"
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topTrailing" }}
        >
          {refreshButton}
          <WeatherIcon kind={c.iconKind} size={f.iconFont} padding={{ top: f.iconGap, trailing: f.iconTrailing }} />
        </VStack>
      )}
    </ZStack>
  );
}

// ============================================================================
// 入口
// ============================================================================

function WidgetView({
  data,
  layout,
  vector,
}: {
  data: Collected;
  layout: Layout;
  vector: VectorMapData | null;
}) {
  const weather = data.weather;
  const sky = skyInfo(weather?.skycon);
  const avatarPath =
    data.settings.avatarPath && FileManager.existsSync(data.settings.avatarPath)
      ? data.settings.avatarPath
      : null;

  const stamp = Math.max(
    weather?.updatedAt ?? 0,
    data.point?.timestamp ?? 0
  );

  const ctx: Ctx = {
    data,
    layout,
    center: data.point,
    vector,
    mapStyle: data.settings.mapStyle,
    rain: data.rain,
    sky,
    temp: weather ? `${weather.temperature}°` : "--°",
    tempC: weather ? `${weather.temperature}°C` : "--°C",
    cond: weather ? sky.text : "暂无天气",
    feel: weather ? `${weather.apparent}°` : "",
    aqiLabel: weather && weather.aqi >= 0 ? aqiShortLabel(weather.aqi, weather.aqiLabel) : "—",
    aqiValue: weather && weather.aqi >= 0 ? String(weather.aqi) : "--",
    updated: formatClock(stamp || Date.now()),
    dateShort: dateShortText(),
    greet: greetingText(),
    name: data.settings.name,
    emoji: data.settings.emoji,
    avatarPath,
    iconKind: iconKindFor(weather?.skycon),
  };

  return <WeatherFace c={ctx} />;
}

async function run() {
  const data = await collectData();
  const layout = getLayout(Widget.family, !!data.rain);
  layout.mpp /= data.settings.zoom;
  // 矢量地图按当前定位取数并缓存；同一网格内 12 小时直接用缓存。
  // 需要新拉 Overpass 时最多等 3.5 秒，超时先用缓存 / 示意图呈现（present 之后扩展上下文即结束，不会再写缓存）。
  // 抓取半径按「370×100、4 m/pt」统一计算，覆盖所有尺寸，避免小号 / 中号互相让缓存失效。
  const vector = data.point
    ? await Promise.race([
        loadVectorMap(
          data.point.latitude,
          data.point.longitude,
          layout.widgetW,
          layout.front.mapH,
          false,
          layout.mpp,
          mapRadius(370, 100, 4 / data.settings.zoom)
        ),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ])
    : null;

  // 15 分钟刷新一次：5 分钟的请求频率（288 次/天）远超 WidgetKit 的每日刷新预算，
  // 用一段时间后会被系统降频，导致内容长时间不更新。
  Widget.present(<WidgetView data={data} layout={layout} vector={vector ?? (data.point ? readCached() : null)} />, {
    policy: "after",
    date: new Date(Date.now() + 15 * 60 * 1000),
  });
}

run().catch((e) => {
  console.log("widget render failed:", e?.message ?? e);
  Widget.present(
    <VStack
      padding={16}
      alignment="leading"
      spacing={6}
      widgetBackground={C.bg}
    >
      <Text font={16} fontWeight="semibold" foregroundStyle={C.ink}>
        天气小组件
      </Text>
      <Text font={12} foregroundStyle={C.sub} lineLimit={3}>
        数据加载失败：{String(e?.message ?? e)}
      </Text>
      <Text font={11} foregroundStyle={C.sub}>
        请打开 Scripting 里的本脚本检查 Token 与定位权限。
      </Text>
    </VStack>
  );
});
