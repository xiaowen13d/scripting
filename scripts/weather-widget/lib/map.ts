/** 地图样式：color = 彩色地图（淡彩配色）；gray = 浅色地图（淡雅浅灰底图） */
export type MapStyle = "color" | "gray";

const STYLE_IDS: MapStyle[] = ["color", "gray"];

export function normalizeMapStyle(value: unknown): MapStyle {
  // 设置页选项之外的一律按彩色地图处理
  return STYLE_IDS.includes(value as MapStyle) ? (value as MapStyle) : "color";
}
